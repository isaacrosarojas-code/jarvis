import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useStore } from '../store'
import * as sfx from '../lib/sfx'
import { nombreUsuario } from '../lib/trato'
import { useNombreAsistente } from '../lib/useAsistente'
import { introElegida, introPorId, type Intro } from '../intros'
import { T } from '../intros/reactor'
import { nombreConPuntos, lema } from '../intros/comun'

/**
 * La entrada de JARVIS: la intro que eligió el usuario (intros/, «Elegir intro»), pintada en un solo lienzo a 60
 * cuadros. «Reactor» (la de siempre, ~9,2 s) lleva además su texto en HTML encima: registro, módulos, porcentaje y
 * saludo. Las demás escriben su texto en el lienzo.
 *
 * Se ve al encender (fase «boot») y también «en ensayo»: la ventana de elegir la reproduce en grande con el evento
 * `jarvis-intro-ensayo` (un clic o Escape la corta). Con «reducir movimiento» queda un fundido simple con el nombre.
 */
const MODULOS = ['VOZ NATURAL', 'RECONOCIMIENTO DE VOZ', 'MEMORIA', 'VISIÓN', 'CONTROL DEL ESCRITORIO', 'JARVIS STUDIO']
const LOG = [
  'NÚCLEO PRINCIPAL ............ EN LÍNEA',
  'RED NEURONAL ................ MONTADA',
  'ENLACE CIFRADO .............. OK',
  'MEMORIA A LARGO PLAZO ....... CARGADA',
  'PROTOCOLOS DE SEGURIDAD ..... ACTIVOS',
]
const GLIFOS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&/<>'

export function saludo() {
  const h = new Date().getHours()
  const quien = (nombreUsuario() || 'señor').toUpperCase()
  if (h >= 5 && h < 12) return `BUENOS DÍAS, ${quien}`
  if (h >= 12 && h < 19) return `BUENAS TARDES, ${quien}`
  return `BUENAS NOCHES, ${quien}`
}

const entre = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)))

/** El nombre que se descifra letra por letra. */
function descifrar(NOMBRE: string, p: number, semilla: number) {
  const n = Math.floor(p * NOMBRE.length * 1.15)
  return NOMBRE.split('').map((c, i) => (c === '.' || i < n ? c : GLIFOS[(semilla * 31 + i * 17) % GLIFOS.length])).join('')
}

export function Boot() {
  const phase = useStore((s) => s.phase)
  const asistente = useNombreAsistente()
  const reducido = !!useReducedMotion()
  const [t, setT] = useState(0)
  // En ensayo (la ventana de elegir la muestra en grande): qué intro y desde cuándo.
  const [ensayo, setEnsayo] = useState<Intro | null>(null)
  const [intro, setIntro] = useState<Intro>(() => introElegida())
  const lienzo = useRef<HTMLCanvasElement>(null)
  const inicio = useRef(0)
  const visible = phase === 'boot' || !!ensayo
  const NOMBRE = nombreConPuntos(asistente)

  // Al encender se lee la elegida (pudo cambiar desde la última vez).
  useEffect(() => { if (phase === 'boot') setIntro(introElegida()) }, [phase])

  // Ensayo: la ventana de elegir pide verla en grande.
  useEffect(() => {
    const ver = (e: Event) => {
      const i = introPorId((e as CustomEvent).detail?.id)
      setIntro(i)
      setEnsayo(i)
      sfx.introSonido(i.id)
    }
    window.addEventListener('jarvis-intro-ensayo', ver)
    return () => window.removeEventListener('jarvis-intro-ensayo', ver)
  }, [])
  useEffect(() => {
    if (!ensayo) return
    const corta = () => setEnsayo(null)
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') corta() }
    const id = setTimeout(corta, ensayo.duracion + 400)
    window.addEventListener('keydown', tecla)
    return () => { clearTimeout(id); window.removeEventListener('keydown', tecla) }
  }, [ensayo])

  // Reloj de la parte de texto (el lienzo lleva el suyo, a 60 cuadros)
  useEffect(() => {
    if (!visible) return
    inicio.current = performance.now()
    setT(0)
    const id = setInterval(() => setT(performance.now() - inicio.current), 45)
    return () => clearInterval(id)
  }, [visible, ensayo])

  // Sonidos de la interfaz al compás de lo que aparece (solo «Reactor», que tiene registro y módulos)
  const prev = useRef({ log: 0, ok: 0 })
  const esReactor = intro.id === 'reactor'
  const logVisto = Math.min(LOG.length, Math.floor(entre(t, 300, T.nucleo) * LOG.length))
  const okVisto = Math.floor(entre(t, T.escaneo + 200, T.carga - 150) * MODULOS.length)
  useEffect(() => {
    if (!visible || !esReactor) { prev.current = { log: 0, ok: 0 }; return }
    if (logVisto > prev.current.log) sfx.ui('type')
    if (okVisto > prev.current.ok) sfx.ui('check')
    prev.current = { log: logVisto, ok: okVisto }
  }, [visible, esReactor, logVisto, okVisto])

  // ------------------------------------------------------------------ el lienzo
  useEffect(() => {
    if (!visible || reducido) return
    const cv = lienzo.current
    const cx = cv?.getContext('2d')
    if (!cv || !cx) return
    let W = 0, H = 0, dpr = 1
    const medir = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1)
      W = window.innerWidth; H = window.innerHeight
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr)
    }
    medir()
    window.addEventListener('resize', medir)
    const pintar = intro.crear({ nombre: asistente, saludo: saludo(), mini: W < 700 })
    let raf = 0
    const cuadro = () => {
      cx.setTransform(dpr, 0, 0, dpr, 0, 0)
      pintar(cx, performance.now() - inicio.current, W, H)
      raf = requestAnimationFrame(cuadro)
    }
    cx.fillStyle = '#010409'
    cx.fillRect(0, 0, cv.width, cv.height)
    raf = requestAnimationFrame(cuadro)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', medir) }
  }, [visible, reducido, intro, asistente])

  // ------------------------------------------------------------------ el texto encima
  const nombreP = entre(t, T.nucleo + 500, T.nucleo + 1700)
  const enCarga = t >= T.carga && t < T.impacto
  const pct = Math.round(entre(t, T.carga, T.impacto - 80) * 100)
  const enLinea = t >= T.impacto + 120

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="intro"
          className="in"
          onClick={() => setEnsayo(null)}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.12, filter: 'blur(16px)' }}
          transition={{ duration: 0.8, ease: 'easeIn' }}
        >
          {reducido ? (
            <div className="in-simple"><span>{NOMBRE}</span><small>{saludo()}</small></div>
          ) : (
            <>
              <canvas ref={lienzo} className="in-lienzo" aria-hidden="true" />
              <div className="in-vineta" />
              {ensayo && <div className="in-ensayo">VISTA PREVIA · {ensayo.nombre.toUpperCase()} · clic o Esc para cerrar</div>}
              {esReactor && (<>

              {/* Esquinas del visor que se cierran sobre la pantalla */}
              {(['tl', 'tr', 'bl', 'br'] as const).map((c, i) => (
                <motion.span key={c} className={`in-esquina in-${c}`} initial={{ opacity: 0, scale: 2.2 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.7, delay: 0.5 + i * 0.07, ease: [0.2, 0.8, 0.2, 1] }} />
              ))}

              {/* Registro de arranque, abajo a la izquierda */}
              <div className="in-log" data-apagado={t > T.escaneo ? '1' : '0'}>
                {LOG.slice(0, logVisto).map((l, i) => (
                  <div key={l}><b>{(0.137 + i * 0.311).toFixed(3)}</b> {l}</div>
                ))}
              </div>

              {/* El nombre que se descifra bajo el núcleo */}
              {t > T.nucleo + 400 && t < T.carga && (
                <div className="in-nombre" style={{ ['--p' as string]: nombreP }}>
                  <span className="in-nombre-t">{descifrar(NOMBRE, nombreP, Math.floor(t / 45))}</span>
                  <span className="in-nombre-s">{lema(asistente).slice(0, Math.floor(entre(t, T.nucleo + 1200, T.nucleo + 2200) * 38))}</span>
                </div>
              )}

              {/* Módulos que se verifican durante el escaneo */}
              {t > T.escaneo && t < T.impacto && (
                <div className="in-modulos">
                  <div className="in-titulo">VERIFICANDO MÓDULOS</div>
                  {MODULOS.map((m, i) => (
                    <div key={m} className={`in-modulo${i < okVisto ? ' ok' : ''}`} style={{ animationDelay: `${i * 0.08}s` }}>
                      <span>{m}</span>
                      <i>{i < okVisto ? 'OK' : '···'}</i>
                    </div>
                  ))}
                </div>
              )}

              {/* Energía subiendo en la carga */}
              {enCarga && (
                <div className="in-carga">
                  <span className="in-pct">{String(pct).padStart(3, '0')}<small>%</small></span>
                  <span className="in-carga-t">CONCENTRANDO ENERGÍA</span>
                </div>
              )}

              {/* En línea */}
              {enLinea && (
                <div className="in-linea">
                  <span className="in-linea-t">SISTEMAS EN LÍNEA</span>
                  <span className="in-linea-s">{saludo()}</span>
                </div>
              )}
              </>)}
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
