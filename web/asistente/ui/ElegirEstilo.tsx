import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { ESTILOS, estiloGuardado, ponerEstilo, type Estilo, type IdEstilo } from '../estilos'
import { MotorGL } from '../estilos/motor'
import { crearOperaciones } from '../estilos/operaciones'
import { useNombreAsistente } from '../lib/useAsistente'

/**
 * «Elegir estilo»: cómo se ve el asistente en el centro de la pantalla (estilos/). Cada tarjeta muestra el estilo vivo
 * en pequeño, como si estuviera hablando; solo se anima la elegida o la señalada (las demás, un cuadro quieto), y todas
 * salen de un solo motor WebGL escondido, porque el navegador no deja tener muchos lienzos 3D a la vez.
 *
 * «Verlo en grande» lo pone de verdad unos segundos detrás de la ventana; «Guardar» lo deja. Se abre con el botón del
 * panel, por voz («cambia tu estilo») o con el evento `jarvis-elegir-estilo`.
 */
const ANCHO = 320, ALTO = 180

export function ElegirEstilo() {
  const phase = useStore((s) => s.phase)
  const asistente = useNombreAsistente()
  const [abierta, setAbierta] = useState(false)
  const [viendo, setViendo] = useState(false)
  const [elegido, setElegido] = useState<IdEstilo>(() => estiloGuardado().id)
  const [encima, setEncima] = useState<IdEstilo | null>(null)
  const [nota, setNota] = useState('')
  const motor = useRef<MotorGL | null>(null)
  const vistas = useRef(new Map<IdEstilo, HTMLCanvasElement>())

  useEffect(() => {
    const abrir = () => { setElegido(estiloGuardado().id); setNota(''); setAbierta(true) }
    window.addEventListener('jarvis-elegir-estilo', abrir)
    return () => window.removeEventListener('jarvis-elegir-estilo', abrir)
  }, [])

  // Un solo motor para todas las vistas previas
  useEffect(() => {
    if (!abierta) return
    const cv = document.createElement('canvas')
    cv.width = ANCHO; cv.height = ALTO
    try { motor.current = new MotorGL(cv) } catch { motor.current = null }
    return () => { motor.current?.gl.getExtension('WEBGL_lose_context')?.loseContext(); motor.current = null }
  }, [abierta])

  // Un cuadro quieto de cada estilo (se compilan de a uno para no trabar la ventana)
  useEffect(() => {
    if (!abierta) return
    let i = 0
    let id = 0
    const siguiente = () => {
      const e = ESTILOS[i++]
      if (!e) return
      pintarVista(e, 7.3)
      id = window.setTimeout(siguiente, 40)
    }
    id = window.setTimeout(siguiente, 120)
    return () => clearTimeout(id)
  }, [abierta])

  // La elegida y la señalada se animan
  useEffect(() => {
    if (!abierta || viendo) return
    const vivas = [...new Set([elegido, encima].filter(Boolean))] as IdEstilo[]
    const t0 = performance.now()
    let raf = 0
    let ultimo = 0
    const cuadro = (ahora: number) => {
      raf = requestAnimationFrame(cuadro)
      if (ahora - ultimo < 33) return
      ultimo = ahora
      for (const id of vivas) { const e = ESTILOS.find((x) => x.id === id); if (e) pintarVista(e, 7.3 + (ahora - t0) / 1000) }
    }
    raf = requestAnimationFrame(cuadro)
    return () => cancelAnimationFrame(raf)
  }, [abierta, viendo, elegido, encima])

  useEffect(() => {
    if (!abierta) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !viendo) cerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  function pintarVista(e: Estilo, t: number) {
    const destino = vistas.current.get(e.id)
    const cx = destino?.getContext('2d')
    if (!destino || !cx) return
    if (e.hud === 'hoy') { pintarHoy(cx); return }
    if (e.hud === 'operaciones') { pintarOperaciones(cx, t); return }
    if (!e.frag) { pintarClasico(cx, t); return }
    const m = motor.current
    if (!m) return
    const voz = 0.3 + 0.35 * Math.pow(Math.sin(t * 2.7), 2)
    if (!m.pintar(e, { tiempo: t, voz, activo: 1, escucha: 0, piensa: 0, habla: 1, color: [0.15, 0.85, 1] })) {
      cx.fillStyle = '#05080c'; cx.fillRect(0, 0, ANCHO, ALTO)
      cx.fillStyle = '#7fb6bf'; cx.font = '12px sans-serif'; cx.fillText('No funciona en esta computadora', 16, ALTO / 2)
      return
    }
    cx.drawImage(m.lienzo, 0, 0, ANCHO, ALTO)
  }

  const cerrar = () => {
    ponerEstilo(estiloGuardado().id, false) // vuelve al guardado si solo estaba mirando
    setAbierta(false)
  }
  const verEnGrande = (id: IdEstilo) => {
    ponerEstilo(id, false)
    setViendo(true)
    setTimeout(() => setViendo(false), 7000)
  }
  const guardar = () => {
    ponerEstilo(elegido, true)
    const e = ESTILOS.find((x) => x.id === elegido)
    setNota(`Listo: desde ahora te veo como «${e?.nombre}».`)
    setTimeout(() => setAbierta(false), 1400)
  }

  if (!abierta || phase === 'offline' || phase === 'boot') return null
  const sel = ESTILOS.find((e) => e.id === elegido) ?? ESTILOS[0]

  return (
    <div className="ei ee" data-viendo={viendo ? '1' : '0'} role="dialog" aria-modal="true" aria-label="Elegir el estilo">
      {viendo && <button className="ee-volver" onClick={() => setViendo(false)}>Volver a los estilos</button>}
      <div className="ei-caja">
        <header className="ei-cabeza">
          <div>
            <h2>¿Cómo quieres ver a {asistente}?</h2>
            <p>{ESTILOS.length} estilos: todos se mueven con tu voz, cambian de color cuando escucha, piensa o habla, y se dibujan en vivo con la tarjeta de video. Elige uno y pulsa Guardar.</p>
          </div>
          <button className="ei-cerrar" onClick={cerrar} aria-label="Cerrar">✕</button>
        </header>
        <div className="ei-grilla ee-grilla" role="radiogroup" aria-label="Estilos">
          {ESTILOS.map((e, k) => (
            <button
              key={e.id}
              role="radio"
              aria-checked={e.id === elegido}
              className={`ei-tarjeta${e.id === elegido ? ' on' : ''}`}
              style={{ animationDelay: `${0.05 + k * 0.04}s` }}
              onClick={() => setElegido(e.id)}
              onDoubleClick={() => verEnGrande(e.id)}
              onMouseEnter={() => setEncima(e.id)}
              onMouseLeave={() => setEncima(null)}
            >
              <canvas ref={(c) => { if (c) vistas.current.set(e.id, c) }} width={ANCHO} height={ALTO} className="ei-vista" aria-hidden="true" />
              <span className="ei-texto"><b>{e.nombre}</b><small>{e.descripcion}</small></span>
              {e.id === estiloGuardado().id && <span className="ei-actual">ACTUAL</span>}
            </button>
          ))}
        </div>
        <footer className="ei-pie">
          <span className="ei-nota">{nota || `Elegido: ${sel.nombre}`}</span>
          <button className="ei-sec" onClick={() => verEnGrande(sel.id)}>Verlo en grande</button>
          <button className="ei-pri" onClick={guardar}>Guardar</button>
        </footer>
      </div>
    </div>
  )
}

/** La vista previa del clásico (es 3D, no un sombreador): un reactor dibujado a mano, solo para reconocerlo. */
const vistaOps = crearOperaciones(3)
const LINEAS_VISTA = [
  { quien: 'yo' as const, texto: '¿cuánto vendimos hoy?' },
  { quien: 'jarvis' as const, texto: 'Hoy van 14 ventas, señor. La campaña de Navidad lleva la delantera.' },
]
/** La vista previa de «Hoy»: su disposición, en chico. */
function pintarHoy(cx: CanvasRenderingContext2D) {
  const caja = (x: number, y: number, w: number, h: number, r: number, color: string) => { cx.fillStyle = color; cx.beginPath(); cx.roundRect(x * ANCHO, y * ALTO, w * ANCHO, h * ALTO, r); cx.fill() }
  caja(0, 0, 1, 1, 0, '#0c0d0b')
  caja(0.05, 0.09, 0.5, 0.11, 4, '#f3f5ee')
  for (let i = 0; i < 3; i++) caja(0.05 + i * 0.215, 0.27, 0.2, 0.48, 8, i === 1 ? '#c6ff3d' : '#1f221b')
  caja(0.05, 0.82, 0.63, 0.11, 10, '#171914')
  caja(0.72, 0.09, 0.23, 0.24, 8, '#ff4fa3')
  caja(0.72, 0.38, 0.23, 0.2, 8, '#171914')
  caja(0.72, 0.63, 0.23, 0.3, 8, '#171914')
}

/** La vista previa del «Centro de operaciones»: el mismo pintor, en chico y con una conversación de ejemplo. */
function pintarOperaciones(cx: CanvasRenderingContext2D, t: number) {
  vistaOps.pintar(cx, t, ANCHO, ALTO, { fase: 'speaking', nivel: 0.3 + 0.3 * Math.abs(Math.sin(t * 3)), cpu: null, mem: null, lineas: LINEAS_VISTA, parcial: '', herramienta: null, asistente: 'JARVIS', usuario: 'tu', izquierda: 0, mini: true })
}

function pintarClasico(cx: CanvasRenderingContext2D, t: number) {
  cx.fillStyle = '#010409'; cx.fillRect(0, 0, ANCHO, ALTO)
  const X = ANCHO / 2, Y = ALTO / 2
  cx.globalCompositeOperation = 'lighter'
  const g = cx.createRadialGradient(X, Y, 0, X, Y, 46)
  g.addColorStop(0, 'rgba(235,253,255,.95)'); g.addColorStop(0.3, 'rgba(62,224,255,.6)'); g.addColorStop(1, 'rgba(62,224,255,0)')
  cx.fillStyle = g; cx.beginPath(); cx.arc(X, Y, 46, 0, Math.PI * 2); cx.fill()
  for (let i = 0; i < 4; i++) {
    cx.strokeStyle = `rgba(62,224,255,${0.7 - i * 0.12})`; cx.lineWidth = 2 - i * 0.3
    cx.setLineDash(i % 2 ? [6, 5] : [])
    const a = t * (i % 2 ? -0.6 : 0.4)
    cx.beginPath(); cx.arc(X, Y, 50 + i * 12, a, a + Math.PI * 1.7); cx.stroke()
  }
  cx.setLineDash([])
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2
    const l = 6 + 8 * Math.abs(Math.sin(i * 0.4 + t * 3))
    cx.strokeStyle = 'rgba(62,224,255,.55)'; cx.lineWidth = 1
    cx.beginPath(); cx.moveTo(X + Math.cos(a) * 40, Y + Math.sin(a) * 40); cx.lineTo(X + Math.cos(a) * (40 + l), Y + Math.sin(a) * (40 + l)); cx.stroke()
  }
  cx.globalCompositeOperation = 'source-over'
}
