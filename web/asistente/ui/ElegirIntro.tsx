import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { INTROS, introElegida, guardarIntro, yaEligio, type Intro, type IdIntro } from '../intros'
import { useNombreAsistente } from '../lib/useAsistente'
import { saludo } from './Boot'

/**
 * «Elegir intro»: la ventana donde el usuario escoge cómo se presenta su asistente al encender (intros/). Cada tarjeta
 * muestra su intro en pequeño (solo se anima la que eliges o señalas; las demás muestran su mejor instante) y
 * «Ver en grande» la reproduce a pantalla completa con su sonido.
 *
 * Se abre sola una vez, después de la actualización que la trajo (cuando todavía no eligió ninguna), y siempre que se
 * pida: el botón «Entrada» del panel, la voz («cambia tu intro») o el evento `jarvis-elegir-intro`.
 */
export function ElegirIntro() {
  const phase = useStore((s) => s.phase)
  const asistente = useNombreAsistente()
  const [abierta, setAbierta] = useState(false)
  const [viendo, setViendo] = useState(false)
  const [elegida, setElegida] = useState<IdIntro>(() => introElegida().id)
  const [encima, setEncima] = useState<IdIntro | null>(null)
  const [nota, setNota] = useState('')

  useEffect(() => {
    const abrir = () => { setElegida(introElegida().id); setNota(''); setAbierta(true) }
    window.addEventListener('jarvis-elegir-intro', abrir)
    return () => window.removeEventListener('jarvis-elegir-intro', abrir)
  }, [])
  // La primera vez después de actualizar: cuando ya terminó de encender, se ofrece sola.
  useEffect(() => {
    if (phase !== 'dormant' || yaEligio()) return
    const id = setTimeout(() => { if (!yaEligio()) setAbierta(true) }, 2500)
    return () => clearTimeout(id)
  }, [phase])
  useEffect(() => {
    if (!abierta) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !viendo) cerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  const cerrar = () => {
    if (!yaEligio()) guardarIntro(introElegida().id) // «Ahora no» también cuenta: no vuelve a abrirse sola
    setAbierta(false)
  }
  const verEnGrande = (i: Intro) => {
    setViendo(true)
    window.dispatchEvent(new CustomEvent('jarvis-intro-ensayo', { detail: { id: i.id } }))
    setTimeout(() => setViendo(false), i.duracion + 1300)
  }
  const guardar = () => {
    guardarIntro(elegida)
    const i = INTROS.find((x) => x.id === elegida)
    setNota(`Listo: «${i?.nombre}» será su entrada la próxima vez que lo enciendas.`)
    setTimeout(() => setAbierta(false), 1600)
  }

  if (!abierta || phase === 'offline' || phase === 'boot') return null
  const sel = INTROS.find((i) => i.id === elegida) ?? INTROS[0]

  return (
    <div className="ei" data-viendo={viendo ? '1' : '0'} role="dialog" aria-modal="true" aria-label="Elegir la entrada">
      <div className="ei-caja">
        <header className="ei-cabeza">
          <div>
            <h2>¿Cómo quieres que se presente {asistente}?</h2>
            <p>Elige su entrada: la verás cada vez que lo enciendas. Puedes cambiarla cuando quieras desde el panel o diciendo «cambia tu intro».</p>
          </div>
          <button className="ei-cerrar" onClick={cerrar} aria-label="Cerrar">✕</button>
        </header>

        <div className="ei-grilla" role="radiogroup" aria-label="Entradas">
          {INTROS.map((i, k) => (
            <button
              key={i.id}
              role="radio"
              aria-checked={i.id === elegida}
              className={`ei-tarjeta${i.id === elegida ? ' on' : ''}`}
              style={{ animationDelay: `${0.08 + k * 0.07}s` }}
              onClick={() => setElegida(i.id)}
              onDoubleClick={() => verEnGrande(i)}
              onMouseEnter={() => setEncima(i.id)}
              onMouseLeave={() => setEncima(null)}
            >
              <Vista intro={i} viva={!viendo && (i.id === elegida || i.id === encima)} nombre={asistente} />
              <span className="ei-texto">
                <b>{i.nombre}</b>
                <small>{i.descripcion}</small>
              </span>
              <span className="ei-dura">{Math.round(i.duracion / 100) / 10} s</span>
              {i.id === introElegida().id && <span className="ei-actual">ACTUAL</span>}
            </button>
          ))}
        </div>

        <footer className="ei-pie">
          <span className="ei-nota">{nota || `Elegida: ${sel.nombre}`}</span>
          <button className="ei-sec" onClick={() => verEnGrande(sel)}>Ver en grande</button>
          <button className="ei-pri" onClick={guardar}>Guardar</button>
        </footer>
      </div>
    </div>
  )
}

/** La intro en pequeño: animada en bucle si `viva`; si no, su mejor instante (se ensayan unos cuadros hasta ahí). */
function Vista({ intro, viva, nombre }: { intro: Intro; viva: boolean; nombre: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    const cx = cv?.getContext('2d')
    if (!cv || !cx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const W = cv.clientWidth || 320, H = cv.clientHeight || 180
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr)
    cx.setTransform(dpr, 0, 0, dpr, 0, 0)
    cx.fillStyle = '#010409'; cx.fillRect(0, 0, W, H)
    const pintar = intro.crear({ nombre, saludo: saludo(), mini: true })
    if (!viva) {
      for (let ms = Math.max(0, intro.portada - 700); ms <= intro.portada; ms += 35) pintar(cx, ms, W, H)
      return
    }
    const t0 = performance.now()
    let raf = 0
    const cuadro = () => {
      pintar(cx, (performance.now() - t0) % (intro.duracion + 900), W, H)
      raf = requestAnimationFrame(cuadro)
    }
    raf = requestAnimationFrame(cuadro)
    return () => cancelAnimationFrame(raf)
  }, [intro, viva, nombre])
  return <canvas ref={ref} className="ei-vista" aria-hidden="true" />
}
