import { useEffect, useState } from 'react'

/**
 * «Lo que veo»: lo último que JARVIS miró con sus ojos (la pantalla antes y después de cada clic o tecla, la cámara, o
 * la hoja de cuadros de un video) y qué acaba de hacer. Llega del puente como la orden de interfaz `vista`
 * (evento `jarvis-vista`). Se esconde solo tras un minuto sin novedades; el ojo lo vuelve a abrir.
 */
type Vista = { imagen: string; texto: string; hora: number }

export function LoQueVeo() {
  const [vista, setVista] = useState<Vista | null>(null)
  const [abierta, setAbierta] = useState(false)
  const [grande, setGrande] = useState(false)
  const [pasos, setPasos] = useState<string[]>([])

  useEffect(() => {
    const llega = (e: Event) => {
      const d = (e as CustomEvent).detail as { imagen?: string; texto?: string }
      if (!d?.imagen) return
      const texto = String(d.texto ?? '').slice(0, 160)
      setVista({ imagen: d.imagen, texto, hora: Date.now() })
      setPasos((p) => [texto, ...p].slice(0, 5))
      setAbierta(true)
    }
    window.addEventListener('jarvis-vista', llega)
    return () => window.removeEventListener('jarvis-vista', llega)
  }, [])

  useEffect(() => {
    if (!vista || !abierta) return
    const t = setTimeout(() => setAbierta(false), 60_000)
    return () => clearTimeout(t)
  }, [vista, abierta])

  if (!vista) return null
  if (!abierta)
    return (
      <button className="loqueveo-ojo" title="Ver lo último que miró JARVIS" onClick={() => setAbierta(true)}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
      </button>
    )
  const hace = Math.max(0, Math.round((Date.now() - vista.hora) / 1000))
  return (
    <section className={`loqueveo${grande ? ' grande' : ''}`} aria-label="Lo que ve JARVIS">
      <header>
        <span className="loqueveo-punto" /> LO QUE VEO
        <span className="loqueveo-hora">{hace < 5 ? 'ahora' : `hace ${hace} s`}</span>
        <button onClick={() => setGrande((g) => !g)} title={grande ? 'Achicar' : 'Agrandar'}>{grande ? '–' : '+'}</button>
        <button onClick={() => setAbierta(false)} title="Ocultar">×</button>
      </header>
      <img src={`data:image/jpeg;base64,${vista.imagen}`} alt="Lo último que miró JARVIS" onClick={() => setGrande((g) => !g)} />
      <ol className="loqueveo-pasos">
        {pasos.map((p, i) => <li key={i} className={i === 0 ? 'ultimo' : ''}>{p}</li>)}
      </ol>
    </section>
  )
}
