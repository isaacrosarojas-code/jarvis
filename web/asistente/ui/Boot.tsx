import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useStore } from '../store'
import * as sfx from '../lib/sfx'
import { nombreUsuario } from '../lib/trato'

/**
 * El intro de JARVIS (~9,2 s), una secuencia de película sobre un solo lienzo a 60 cuadros, al compás de
 * sfx.bootSequence():
 *
 *   1. IGNICIÓN   0.0–2.2 s  un punto de luz se enciende, un destello anamórfico cruza la pantalla y miles de
 *                            partículas caen en espiral hacia el centro.
 *   2. NÚCLEO     2.2–4.6 s  golpe: el núcleo se enciende, los anillos se dibujan uno a uno y el nombre se descifra.
 *   3. ESCANEO    4.6–6.9 s  la rejilla del piso aparece, el radar barre y los módulos se verifican a los lados.
 *   4. CARGA      6.9–8.4 s  los anillos aceleran, la energía sube a 100 % y la pantalla tiembla.
 *   5. EN LÍNEA   8.4–9.2 s  destello blanco, onda expansiva, las partículas salen disparadas y el saludo.
 *
 * Con «reducir movimiento» queda un fundido simple con el nombre.
 */
const T = { nucleo: 2200, escaneo: 4600, carga: 6900, impacto: 8400, fin: 9200 }

const MODULOS = ['VOZ NATURAL', 'RECONOCIMIENTO DE VOZ', 'MEMORIA', 'VISIÓN', 'CONTROL DEL ESCRITORIO', 'JARVIS STUDIO']
const LOG = [
  'NÚCLEO PRINCIPAL ............ EN LÍNEA',
  'RED NEURONAL ................ MONTADA',
  'ENLACE CIFRADO .............. OK',
  'MEMORIA A LARGO PLAZO ....... CARGADA',
  'PROTOCOLOS DE SEGURIDAD ..... ACTIVOS',
]
const NOMBRE = 'J.A.R.V.I.S.'
const GLIFOS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&/<>'

function saludo() {
  const h = new Date().getHours()
  const quien = (nombreUsuario() || 'señor').toUpperCase()
  if (h >= 5 && h < 12) return `BUENOS DÍAS, ${quien}`
  if (h >= 12 && h < 19) return `BUENAS TARDES, ${quien}`
  return `BUENAS NOCHES, ${quien}`
}

const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3)
const entre = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)))

/** El nombre que se descifra letra por letra. */
function descifrar(p: number, semilla: number) {
  const n = Math.floor(p * NOMBRE.length * 1.15)
  return NOMBRE.split('').map((c, i) => (c === '.' || i < n ? c : GLIFOS[(semilla * 31 + i * 17) % GLIFOS.length])).join('')
}

export function Boot() {
  const phase = useStore((s) => s.phase)
  const reducido = !!useReducedMotion()
  const [t, setT] = useState(0)
  const lienzo = useRef<HTMLCanvasElement>(null)
  const inicio = useRef(0)

  // Reloj de la parte de texto (el lienzo lleva el suyo, a 60 cuadros)
  useEffect(() => {
    if (phase !== 'boot') return
    inicio.current = performance.now()
    setT(0)
    const id = setInterval(() => setT(performance.now() - inicio.current), 45)
    return () => clearInterval(id)
  }, [phase])

  // Sonidos de la interfaz al compás de lo que aparece
  const prev = useRef({ log: 0, ok: 0 })
  const logVisto = Math.min(LOG.length, Math.floor(entre(t, 300, T.nucleo) * LOG.length))
  const okVisto = Math.floor(entre(t, T.escaneo + 200, T.carga - 150) * MODULOS.length)
  useEffect(() => {
    if (phase !== 'boot') { prev.current = { log: 0, ok: 0 }; return }
    if (logVisto > prev.current.log) sfx.ui('type')
    if (okVisto > prev.current.ok) sfx.ui('check')
    prev.current = { log: logVisto, ok: okVisto }
  }, [phase, logVisto, okVisto])

  // ------------------------------------------------------------------ el lienzo
  useEffect(() => {
    if (phase !== 'boot' || reducido) return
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

    // Partículas: nacen en los bordes y caen en espiral al centro; en el impacto salen disparadas.
    const N = W < 700 ? 380 : 900
    const P = Array.from({ length: N }, (_, i) => {
      const a = Math.random() * Math.PI * 2
      return { a, r0: 0.55 + Math.random() * 0.6, v: 0.6 + Math.random() * 0.9, giro: (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 1.6), z: Math.random(), d: (i % 7) / 7, sal: 0.6 + Math.random() * 1.4 }
    })
    let raf = 0
    const cian = (a: number) => `rgba(62,224,255,${a})`
    const hielo = (a: number) => `rgba(200,250,255,${a})`
    const ambar = (a: number) => `rgba(255,181,71,${a})`

    const cuadro = () => {
      const ms = performance.now() - inicio.current
      const s = ms / 1000
      cx.setTransform(dpr, 0, 0, dpr, 0, 0)
      // Estela: se borra con negro translúcido, así las partículas dejan rastro
      cx.globalCompositeOperation = 'source-over'
      cx.fillStyle = ms < T.impacto ? 'rgba(1,4,9,0.32)' : 'rgba(1,4,9,0.2)'
      cx.fillRect(0, 0, W, H)

      // Temblor en la carga y el impacto
      const carga = entre(ms, T.carga, T.impacto)
      const golpe = entre(ms, T.impacto, T.impacto + 600)
      const tiembla = (carga * carga * 3 + (ms > T.impacto ? (1 - golpe) * 14 : 0))
      const X = W / 2 + (Math.random() - 0.5) * tiembla
      const Y = H / 2 - H * 0.04 + (Math.random() - 0.5) * tiembla
      const R = Math.min(W, H) * 0.3
      cx.globalCompositeOperation = 'lighter'

      // 1 · Destello anamórfico que cruza la pantalla (y vuelve en el impacto)
      const fl = ms < T.nucleo ? ease(entre(ms, 150, 1100)) * (1 - entre(ms, 1600, T.nucleo) * 0.6) : ms > T.impacto ? 1 - golpe : 0.25
      if (fl > 0.01) {
        const ancho = W * 0.5 * fl
        for (const [grosor, alfa] of [[22, 0.05], [8, 0.12], [2.2, 0.7]] as const) {
          const g = cx.createLinearGradient(X - ancho, 0, X + ancho, 0)
          g.addColorStop(0, cian(0)); g.addColorStop(0.5, hielo(alfa * fl)); g.addColorStop(1, cian(0))
          cx.fillStyle = g
          cx.fillRect(X - ancho, Y - grosor / 2, ancho * 2, grosor)
        }
      }

      // 2 · Partículas
      const imp = ms > T.impacto
      for (const p of P) {
        let r: number, a: number
        if (!imp) {
          const llega = ease(entre(ms, 300 + p.d * 900, 2200 + p.d * 500) * p.v)
          r = R * (0.35 + (p.r0 * 3.2) * (1 - llega))
          const orbita = ms > T.nucleo ? (ms - T.nucleo) / 1000 * (0.4 + carga * 3.5) * p.giro * 0.35 : 0
          a = p.a + llega * p.giro + orbita
          if (ms > T.nucleo) r = R * (0.42 + p.z * 0.75) * (1 - carga * 0.35)
        } else {
          r = R * (0.42 + p.z * 0.75) * 0.65 + golpe * Math.max(W, H) * p.sal
          a = p.a + p.giro * 1.5
        }
        const x = X + Math.cos(a) * r
        const y = Y + Math.sin(a) * r * 0.92
        const tam = 0.6 + p.z * 1.8
        cx.fillStyle = p.d > 0.85 ? ambar(0.8) : p.z > 0.7 ? hielo(0.85) : cian(0.55 + p.z * 0.4)
        cx.fillRect(x, y, tam, tam)
      }

      // 3 · El núcleo: punto que se enciende, golpe en 2,2 s y carga hasta el impacto
      const nace = ease(entre(ms, 0, 900))
      const slam = entre(ms, T.nucleo, T.nucleo + 500)
      const brillo = (ms < T.nucleo ? nace * 0.45 : 0.75 + carga * 0.6) + (ms > T.nucleo && ms < T.nucleo + 500 ? (1 - slam) * 1.2 : 0) + (imp ? (1 - golpe) * 2 : 0)
      const rn = R * (0.05 + (ms > T.nucleo ? 0.12 : 0.05 * nace) + carga * 0.08 + Math.sin(s * 9) * 0.004)
      const halo = cx.createRadialGradient(X, Y, 0, X, Y, rn * 6)
      halo.addColorStop(0, hielo(Math.min(1, brillo)))
      halo.addColorStop(0.18, cian(Math.min(1, brillo * 0.75)))
      halo.addColorStop(0.5, cian(brillo * 0.12))
      halo.addColorStop(1, cian(0))
      cx.fillStyle = halo
      cx.beginPath(); cx.arc(X, Y, rn * 6, 0, Math.PI * 2); cx.fill()
      // aberración de color en la carga
      if (carga > 0.2 && !imp) {
        const o = carga * 6
        for (const [dx, col] of [[-o, 'rgba(255,60,90,0.25)'], [o, 'rgba(60,140,255,0.25)']] as const) {
          cx.strokeStyle = col; cx.lineWidth = 2
          cx.beginPath(); cx.arc(X + dx, Y, rn * 1.6, 0, Math.PI * 2); cx.stroke()
        }
      }

      // 4 · Anillos que se dibujan uno a uno desde el golpe y aceleran con la carga
      if (ms > T.nucleo) {
        const vel = 1 + carga * carga * 9
        const anillos: [number, number, number, number, number][] = [
          // radio, grosor, guion, giro, color(0 cian · 1 hielo · 2 ámbar)
          [0.34, 3, 0, 0.5, 1], [0.48, 1, 4, -0.3, 0], [0.62, 6, 40, 0.8, 0], [0.74, 1.4, 0, -0.2, 1],
          [0.86, 2, 120, 0.35, 2], [1.0, 1, 2, -0.12, 0], [1.12, 3, 220, 0.6, 0],
        ]
        anillos.forEach(([rr, gr, guion, giro, col], i) => {
          const dib = ease(entre(ms, T.nucleo + 80 + i * 140, T.nucleo + 700 + i * 140))
          if (dib <= 0) return
          const rad = R * rr * (imp ? 1 + golpe * 1.6 : 1)
          const alfa = (imp ? 1 - golpe : 1) * (0.45 + carga * 0.4)
          cx.strokeStyle = col === 2 ? ambar(alfa) : col === 1 ? hielo(alfa) : cian(alfa)
          cx.lineWidth = gr
          cx.setLineDash(guion ? [guion, guion * 0.6] : [])
          const ang = (s - T.nucleo / 1000) * giro * vel
          cx.beginPath(); cx.arc(X, Y, rad, ang, ang + Math.PI * 2 * dib); cx.stroke()
        })
        cx.setLineDash([])
        // marcas de regla
        const marcas = ease(entre(ms, T.nucleo + 900, T.nucleo + 1600))
        if (marcas > 0 && !imp) {
          const rot = s * 0.15 * vel
          for (let i = 0; i < 120 * marcas; i++) {
            const a = (i / 120) * Math.PI * 2 + rot
            const l = i % 10 === 0 ? R * 0.05 : R * 0.02
            cx.strokeStyle = i % 10 === 0 ? hielo(0.7) : cian(0.4); cx.lineWidth = 1
            cx.beginPath()
            cx.moveTo(X + Math.cos(a) * R * 1.22, Y + Math.sin(a) * R * 1.22)
            cx.lineTo(X + Math.cos(a) * (R * 1.22 - l), Y + Math.sin(a) * (R * 1.22 - l))
            cx.stroke()
          }
        }
        // hexágono de escudo
        const hx = ease(entre(ms, T.nucleo + 300, T.nucleo + 1100))
        if (hx > 0 && !imp) {
          cx.strokeStyle = hielo(0.5 * hx); cx.lineWidth = 1.5
          cx.beginPath()
          for (let k = 0; k <= 6; k++) {
            const a = (k / 6) * Math.PI * 2 + Math.PI / 6 - s * 0.2
            const px = X + Math.cos(a) * R * 0.24 * hx, py = Y + Math.sin(a) * R * 0.24 * hx
            if (k) cx.lineTo(px, py); else cx.moveTo(px, py)
          }
          cx.stroke()
        }
      }

      // 5 · Escaneo: radar que barre y rejilla del piso en perspectiva
      const esc = entre(ms, T.escaneo, T.carga + 600)
      if (esc > 0 && !imp) {
        const a = s * 3.2
        const g = cx.createConicGradient ? cx.createConicGradient(a, X, Y) : null
        if (g) {
          g.addColorStop(0, cian(0.28)); g.addColorStop(0.08, cian(0)); g.addColorStop(1, cian(0))
          cx.fillStyle = g
          cx.beginPath(); cx.arc(X, Y, R * 1.12, 0, Math.PI * 2); cx.arc(X, Y, R * 0.36, 0, Math.PI * 2, true); cx.fill('evenodd')
        }
        const piso = ease(entre(ms, T.escaneo, T.escaneo + 900))
        const hor = H * 0.8
        cx.strokeStyle = cian(0.14 * piso); cx.lineWidth = 1
        for (let i = -12; i <= 12; i++) {
          cx.beginPath(); cx.moveTo(X + i * 18, hor); cx.lineTo(X + i * W * 0.12, H + 40); cx.stroke()
        }
        for (let j = 0; j < 8; j++) {
          const yy = hor + Math.pow(j / 8, 1.8) * (H - hor + 40) + ((s * 30) % 12)
          cx.beginPath(); cx.moveTo(0, yy); cx.lineTo(W, yy); cx.stroke()
        }
      }

      // 6 · Impacto: destello blanco y ondas expansivas
      if (imp) {
        for (let k = 0; k < 3; k++) {
          const p = entre(ms, T.impacto + k * 110, T.impacto + 900 + k * 110)
          if (p <= 0 || p >= 1) continue
          cx.strokeStyle = k === 2 ? ambar((1 - p) * 0.8) : hielo((1 - p) * 0.9)
          cx.lineWidth = 3 + (1 - p) * 10
          cx.beginPath(); cx.arc(X, Y, R * 0.3 + p * Math.max(W, H) * 0.8, 0, Math.PI * 2); cx.stroke()
        }
        cx.globalCompositeOperation = 'source-over'
        cx.fillStyle = `rgba(235,253,255,${Math.max(0, 0.9 - golpe * 1.6)})`
        cx.fillRect(0, 0, W, H)
      }

      raf = requestAnimationFrame(cuadro)
    }
    cx.fillStyle = '#010409'
    cx.fillRect(0, 0, cv.width, cv.height)
    raf = requestAnimationFrame(cuadro)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', medir) }
  }, [phase, reducido])

  // ------------------------------------------------------------------ el texto encima
  const nombreP = entre(t, T.nucleo + 500, T.nucleo + 1700)
  const enCarga = t >= T.carga && t < T.impacto
  const pct = Math.round(entre(t, T.carga, T.impacto - 80) * 100)
  const enLinea = t >= T.impacto + 120

  return (
    <AnimatePresence>
      {phase === 'boot' && (
        <motion.div
          key="intro"
          className="in"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.12, filter: 'blur(16px)' }}
          transition={{ duration: 0.8, ease: 'easeIn' }}
        >
          {reducido ? (
            <div className="in-simple"><span>J.A.R.V.I.S.</span><small>{saludo()}</small></div>
          ) : (
            <>
              <canvas ref={lienzo} className="in-lienzo" aria-hidden="true" />
              <div className="in-vineta" />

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
                  <span className="in-nombre-t">{descifrar(nombreP, Math.floor(t / 45))}</span>
                  <span className="in-nombre-s">{'JUST A RATHER VERY INTELLIGENT SYSTEM'.slice(0, Math.floor(entre(t, T.nucleo + 1200, T.nucleo + 2200) * 38))}</span>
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

            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
