import { useEffect, useRef, useState } from 'react'
import { agente, type DatoInforme, type IdAgente, type PideInforme, type VistaOficina } from '../../shared/oficina'
import { api } from './api'

/**
 * Los agentes de «Mi equipo», para la oficina (`Oficina.tsx`) y la reunión (`Sala.tsx`): su imagen, su tarjeta de datos y lo
 * que piden de ti. Son de IA: la imagen es de ChatGPT, y el movimiento, de Gemini. Cada uno tiene dos bucles sin sonido en
 * `web/public/equipo`: `<id>.mp4`, atento, y `<id>-habla.mp4`, hablando; los dos parten del mismo cuadro, así que se pasa de
 * uno al otro sin que salte.
 */
const foto = (id: IdAgente) => `/equipo/${id}.webp`

/** `habla`: mueve la boca. `grande`: con sus dos bucles listos, para cambiar al momento. Escondida la ventana, se para. */
export function Persona({ id, habla = false, grande = false }: { id: IdAgente; habla?: boolean; grande?: boolean }) {
  const [sinFoto, setSinFoto] = useState(false)
  const [sinVideo, setSinVideo] = useState(false)
  const quieto = useRef<HTMLVideoElement>(null)
  const hablando = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const poner = () => {
      const [va, para] = habla && hablando.current ? [hablando.current, quieto.current] : [quieto.current, hablando.current]
      para?.pause()
      if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) va?.pause()
      else void va?.play().catch(() => {})
    }
    poner()
    document.addEventListener('visibilitychange', poner)
    return () => document.removeEventListener('visibilitychange', poner)
  }, [habla, sinVideo, grande])
  if (sinFoto) return <span className="persona-inicial" aria-hidden="true">{agente(id).nombre[0]}</span>
  if (sinVideo) return <img className="persona" src={foto(id)} alt="" loading="lazy" onError={() => setSinFoto(true)} />
  return (
    <>
      <video ref={quieto} className="persona" src={`/equipo/${id}.mp4`} poster={foto(id)} muted loop playsInline preload="auto" aria-hidden="true" onError={() => setSinVideo(true)} />
      {grande && <video ref={hablando} className={`persona persona-habla${habla ? ' si' : ''}`} src={`/equipo/${id}-habla.mp4`} muted loop playsInline preload="auto" aria-hidden="true" />}
    </>
  )
}

function Linea({ serie }: { serie: number[] }) {
  const max = Math.max(...serie, 1)
  const puntos = serie.map((n, i) => `${(i / Math.max(1, serie.length - 1)) * 200},${46 - (n / max) * 42}`)
  return (
    <svg className="oficina-linea" viewBox="0 0 200 48" preserveAspectRatio="none" role="img" aria-label={`Vistas de los últimos ${serie.length} videos: ${serie.join(', ')}`}>
      <polyline points={puntos.join(' ')} />
    </svg>
  )
}

export function Tarjeta({ dato }: { dato: DatoInforme }) {
  return (
    <div className="oficina-dato">
      <h3>{dato.titulo}</h3>
      {dato.grande && <strong className="oficina-grande">{dato.grande}</strong>}
      {dato.avance && (
        <>
          <strong className="oficina-grande">{dato.avance.van} <small>de {dato.avance.de}</small></strong>
          <progress max={Math.max(1, dato.avance.de)} value={dato.avance.van} aria-label={dato.titulo} />
        </>
      )}
      {dato.serie && dato.serie.length > 1 && <Linea serie={dato.serie} />}
      {dato.pie && <p>{dato.pie}</p>}
      {dato.imagenes && (
        <div className="oficina-escenas">
          {dato.imagenes.map((r, i) => <img key={r} src={`/api/oficina/imagen?ruta=${encodeURIComponent(r)}`} alt={`Escena ${i + 1}`} loading="lazy" />)}
        </div>
      )}
      {dato.lista && (
        <ul>
          {dato.lista.map((x) => (
            <li key={x.texto + x.nota}>
              {x.url ? <a href={x.url} target="_blank" rel="noreferrer">{x.texto}</a> : x.texto}
              {x.nota && <span className="muted">{x.nota}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Lo que necesita de ti: leer y aprobar un guion, o ir a donde solo tú puedes hacer algo. */
export function Pide({ pide, onVista, onError }: { pide: PideInforme; onVista(v: VistaOficina): void; onError(m: string): void }) {
  const [cambio, setCambio] = useState<string>()
  const [ocupado, setOcupado] = useState(false)
  async function mandar(ruta: string, datos: unknown) {
    setOcupado(true)
    try {
      const v = await api<VistaOficina>(ruta, datos)
      if ('informes' in v) onVista(v)
      setCambio(undefined)
      onError('')
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    } finally {
      setOcupado(false)
    }
  }
  if (pide.tipo === 'ir')
    return (
      <div className="oficina-pide">
        <p>{pide.texto}</p>
        {pide.ruta === 'entrar-tiktok'
          ? <button className="primary" disabled={ocupado} onClick={() => void mandar('/api/piloto/entrar-tiktok', {})}>{ocupado ? 'Abriendo la ventana…' : pide.boton}</button>
          : <a className="primary" href={pide.ruta}>{pide.boton}</a>}
      </div>
    )
  return (
    <div className="oficina-pide">
      <h3>{pide.titulo}</h3>
      <div className="oficina-guion">
        {pide.guion.split('\n').filter((l) => l.trim()).map((l, i) => {
          const m = /^([^:]{2,40}):\s*(.+)$/.exec(l.replace(/\*/g, ''))
          return m ? <p key={i}><b>{m[1]}</b> {m[2]}</p> : <p key={i}>{l.replace(/[*#]/g, '')}</p>
        })}
      </div>
      {cambio !== undefined && <textarea rows={3} autoFocus value={cambio} onChange={(e) => setCambio(e.target.value)} placeholder="Que el gancho sea una pregunta y que salga la tía Rosa" aria-label="Qué le cambiamos al guion" />}
      <div className="oficina-botones">
        {cambio === undefined ? (
          <>
            <button className="primary" disabled={ocupado} onClick={() => void mandar('/api/oficina/guion', { turno: pide.turno, si: true })}>Aprobar guion</button>
            <button className="boton" disabled={ocupado} onClick={() => setCambio('')}>Pedir un cambio</button>
          </>
        ) : (
          <>
            <button className="primary" disabled={ocupado || !cambio.trim()} onClick={() => void mandar('/api/oficina/guion', { turno: pide.turno, si: false, cambio })}>Enviar el cambio</button>
            <button className="ghost" onClick={() => setCambio(undefined)}>Cancelar</button>
          </>
        )}
      </div>
      <p className="muted small">Si no contestas, sigue solo a las {new Date(pide.hasta).toTimeString().slice(0, 5)}.</p>
    </div>
  )
}
