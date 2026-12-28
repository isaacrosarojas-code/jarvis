import { useEffect, useState } from 'react'
import { siguienteDe, type EstadoHoy, type VistaHoy } from '../../../shared/hoy'
import { noSeVe, useStore } from '../store'

/**
 * Al costado del núcleo, lo que pasa ahora: el siguiente video y quién está con él, cómo va el día hora por hora y tus
 * últimos chats. Es lo mismo que enseña «Hoy» en JARVIS Studio (`/api/hoy`), y cada cosa lo abre donde toca. Sin datos no
 * se ve nada: un cuadro vacío es ruido.
 */
const CADA = 45_000
const abrir = (ruta?: string) => window.dispatchEvent(new CustomEvent('jarvis-studio', { detail: { action: 'open', ruta } }))

const COMO: Record<EstadoHoy, string> = { publicado: 'publicado', en_cola: 'listo, espera su hora', haciendo: 'se está haciendo', por_hacer: 'por hacer', no_salio: 'no salió' }

export function AlCostado() {
  const phase = useStore((s) => s.phase)
  const oculto = useStore(noSeVe)
  // Lo que JARVIS enseña (una hoja, un gráfico) ocupa este sitio mientras está.
  const conHojas = useStore((s) => s.blades.length > 0)
  const [v, setV] = useState<VistaHoy>()
  useEffect(() => {
    if (oculto) return
    let vive = true
    const leer = () => void fetch('/api/hoy').then((r) => (r.ok ? r.json() : undefined)).then((x?: VistaHoy) => vive && x && setV(x)).catch(() => {})
    leer()
    const id = setInterval(leer, CADA)
    return () => { vive = false; clearInterval(id) }
  }, [oculto])

  if (!v || conHojas || phase === 'offline' || phase === 'boot') return null
  const sig = siguienteDe(v)
  const van = v.hoy.filter((x) => x.estado === 'publicado').length
  // Uno a medio hacer aún no apunta su tema: vale el nombre de su chat.
  const tema = sig && (sig.video.tema || v.chats?.find((c) => c.abre === sig.video.abre)?.nombre)
  if (!sig && !v.hoy.length && !v.chats?.length) return null
  return (
    <aside className="ac" aria-label="Lo que pasa ahora">
      {sig && (
        <button className="ac-sig" onClick={() => abrir(sig.video.abre ?? '#/hoy')}>
          {sig.video.imagenes?.[0] && <img src={sig.video.imagenes[0]} alt="" />}
          <span>
            <small>{sig.manana ? 'Mañana sale a las' : 'El siguiente sale a las'}</small>
            <b>{sig.video.hora}</b>
            {tema && <strong>{tema}</strong>}
            <em>{sig.video.quien?.dice ?? COMO[sig.video.estado]}</em>
          </span>
        </button>
      )}
      {v.hoy.length > 0 && (
        <button className="ac-dia" onClick={() => abrir('#/hoy')}>
          <h2>{van === 1 ? 'Hoy va 1' : `Hoy van ${van}`} de {v.hoy.length}</h2>
          <span className="ac-horas">
            {v.hoy.map((x) => (
              <span key={x.hora + (x.abre ?? '')} data-estado={x.estado} title={`${x.hora}, ${COMO[x.estado]}${x.tema ? `: ${x.tema}` : ''}`}>
                <i />
                {x.hora.replace(':00', '')}
              </span>
            ))}
          </span>
          {v.semana && <p>{v.semana.vistas.toLocaleString('es-PE')} vistas en los últimos 7 días</p>}
        </button>
      )}
      {!!v.chats?.length && (
        <div className="ac-chats">
          <h2>Tus últimos chats</h2>
          {v.chats.slice(0, 4).map((c) => (
            <button key={c.abre} onClick={() => abrir(c.abre)}>
              <span>{c.nombre}</span>
              {c.trabaja && <i title="Trabajando" />}
            </button>
          ))}
        </div>
      )}
      {v.pide.length > 0 && (
        <button className="ac-pide" onClick={() => abrir('#/hoy')}>
          {v.pide.length === 1 ? v.pide[0].texto : `${v.pide.length} cosas esperan por ti`}
        </button>
      )}
    </aside>
  )
}
