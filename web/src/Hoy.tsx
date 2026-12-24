import { useEffect, useState } from 'react'
import { titularDeHoy, yaTermino, type VideoDeHoy, type VistaHoy } from '../../shared/hoy'
import { agente, type IdAgente } from '../../shared/oficina'
import { api } from './api'
import './Hoy.css'

/**
 * «Hoy», el inicio de JARVIS Studio (`server/hoy.ts`): los videos del día a sus horas como carteles, lo que hace falta de
 * ti y con qué cuentas. Todo sale de `/api/hoy`, sin IA. La pantalla del asistente es otra y no lleva este diseño.
 */
const ESTADO: Record<VideoDeHoy['estado'], string> = { publicado: 'Publicado', en_cola: 'Listo, sale solo a su hora', haciendo: 'Haciéndose', por_hacer: '', no_salio: 'No salió' }
const ir = (ruta: string) => { location.hash = ruta }

/** Un video en una línea: los de la fila de abajo. */
const enCorto = (x: VideoDeHoy, solo: boolean): string =>
  x.estado === 'haciendo' ? (x.avance ? `${x.avance.van} de ${x.avance.de} ${x.avance.que}` : 'Escribiendo el guion')
  : x.estado === 'en_cola' ? 'Listo'
  : x.estado === 'publicado' ? (x.vistas !== undefined ? `${x.vistas.toLocaleString('es-PE')} vistas` : 'Publicado')
  : x.estado === 'no_salio' ? 'No salió'
  : solo ? 'JARVIS lo hace esta noche' : 'Pídelo cuando quieras'

/** Quien espera en una portada vacía: en cada hora, uno distinto del equipo. */
const ESPERAN: IdAgente[] = ['guiones', 'imagenes', 'video', 'edita']

/**
 * La portada de una hora. Un video listo se ve ahí mismo al pasar el ratón (o con el foco); uno a medias va pasando las
 * escenas que ya están dibujadas, con la cara de quien lo tiene; una hora por hacer enseña a quien la va a hacer.
 */
function Portada({ v, i, sigue, espera, solo }: { v: VideoDeHoy; i: number; sigue: boolean; espera?: string; solo: boolean }) {
  const [viendo, setViendo] = useState(false)
  const [cual, setCual] = useState(0)
  const fotos = v.imagenes ?? []
  useEffect(() => {
    if (fotos.length < 2) return
    const t = setInterval(() => { if (!document.hidden) setCual((n) => n + 1) }, 4000)
    return () => clearInterval(t)
  }, [fotos.length])
  const dice =
    v.estado === 'publicado' ? `${v.vistas !== undefined ? `${v.vistas.toLocaleString('es-PE')} vistas` : 'Publicado'}${v.redes?.length ? ` en ${v.redes.join(' y ')}` : ''}`
    : v.estado === 'haciendo' && v.quien ? `${agente(v.quien.id).nombre} ${v.quien.dice}`
    : v.estado === 'por_hacer' ? (sigue && espera ? espera : solo ? 'El equipo lo hace antes de su hora' : 'Toca para pedirlo')
    : ESTADO[v.estado]
  const cara = v.estado === 'haciendo' ? v.quien?.id : undefined
  return (
    <button
      className={`hoy-video ${v.estado}${fotos.length ? ' con-imagen' : ''}`}
      onPointerEnter={() => setViendo(true)} onPointerLeave={() => setViendo(false)} onFocus={() => setViendo(true)} onBlur={() => setViendo(false)}
      onClick={() => ir(v.abre ?? (v.estado === 'no_salio' ? '#/redes/piloto' : '#/new/vende-tu-app'))}
    >
      {v.estado === 'por_hacer' && !fotos.length && <img className="hoy-espera" src={`/equipo/${ESPERAN[i % ESPERAN.length]}.webp`} alt="" />}
      {fotos.map((f, n) => <img key={f} src={f} alt="" className={n === cual % fotos.length ? '' : 'fuera'} />)}
      {viendo && v.video && <video src={v.video} muted autoPlay loop playsInline />}
      <span className="hoy-video-texto">
        <b>{v.hora}</b>
        <span className="hoy-tema">{v.tema ?? (v.estado === 'por_hacer' ? 'Por hacer' : 'Sin video')}</span>
        <small>{cara && <img src={`/equipo/${cara}.webp`} alt="" />}{dice}</small>
        {v.estado === 'haciendo' && v.avance && (
          <span className="hoy-avance" role="img" aria-label={`${v.avance.van} de ${v.avance.de} ${v.avance.que}`}>{Array.from({ length: v.avance.de }, (_, n) => <i key={n} className={n < v.avance!.van ? 'si' : ''} />)}</span>
        )}
      </span>
    </button>
  )
}

/** Lo que se vio en siete días: el total, una barra por día y el mejor. */
function Semana({ s }: { s: NonNullable<VistaHoy['semana']> }) {
  const tope = Math.max(...s.dias.map((d) => d.vistas), 1)
  return (
    <section className="hoy-semana">
      <h2>{s.vistas.toLocaleString('es-PE')} {s.vistas === 1 ? 'vista' : 'vistas'} esta semana</h2>
      <span className="hoy-dias" role="img" aria-label={s.dias.map((d) => `${new Date(`${d.dia}T12:00`).toLocaleDateString('es-PE', { weekday: 'long' })}: ${d.vistas}`).join(', ')}>
        {s.dias.map((d) => <i key={d.dia} className={d.vistas === tope ? 'mas' : ''} title={`${d.vistas.toLocaleString('es-PE')} vistas`} style={{ ['--h' as string]: d.vistas / tope }}>{new Date(`${d.dia}T12:00`).toLocaleDateString('es-PE', { weekday: 'narrow' })}</i>)}
      </span>
      {s.mejor && <a href={s.mejor.abre}>El más visto: {s.mejor.tema}</a>}
    </section>
  )
}

export function Hoy() {
  const [v, setV] = useState<VistaHoy>()
  const [falla, setFalla] = useState(false)
  useEffect(() => {
    let vivo = true
    const leer = () => { if (!document.hidden) void api<VistaHoy>('/api/hoy').then((d) => vivo && (setV(d), setFalla(false)), () => vivo && setFalla(true)) }
    leer()
    const t = setInterval(leer, 20_000)
    return () => { vivo = false; clearInterval(t) }
  }, [])

  // De noche, cuando ya no queda ninguno hoy, los grandes son los de mañana y los de hoy pasan abajo.
  const cerrado = !!v && yaTermino(v)
  const delDia = (cerrado ? v?.manana : v?.hoy) ?? []
  // Caben cuatro: si el día tiene más, los que siguen y el último que ya pasó.
  const desde = Math.max(0, Math.min(delDia.length - 4, delDia.findIndex((x) => x.estado !== 'publicado' && x.estado !== 'no_salio') - 1))
  const grandes = delDia.slice(desde, desde + 4)
  const chicos = (cerrado ? v?.hoy : v?.manana)?.slice(0, 4) ?? []
  const siguiente = grandes.findIndex((x) => x.estado === 'por_hacer')
  const fecha = new Date().toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div className="hoy">
      <div className="hoy-centro">
        <header>
          <div>
            <p>{fecha[0].toUpperCase() + fecha.slice(1)}</p>
            <h1>{v ? titularDeHoy(v) : 'Tus videos de hoy'}</h1>
          </div>
          <button className="primary" onClick={() => ir('#/new')}>{grandes.length ? 'Crear otro video' : 'Crear video'}</button>
        </header>
        {grandes.length > 0 && <section className="hoy-videos" aria-label={cerrado ? 'Videos de mañana' : 'Videos de hoy'}>{grandes.map((x, i) => <Portada key={x.hora} v={x} i={i} sigue={i === siguiente} espera={v?.espera} solo={!!v?.piloto} />)}</section>}
        {!v && !falla && <section className="hoy-videos" aria-hidden="true">{[0, 1, 2].map((i) => <span key={i} className="hoy-video por_hacer" />)}</section>}
        {!v && falla && <section className="hoy-vacio"><h2>No pude leer tus videos</h2><p>El motor de JARVIS no contesta. Se vuelve a intentar solo cada 20 segundos; si sigue así, cierra JARVIS y ábrelo otra vez.</p></section>}
        {v && !grandes.length && (
          <section className="hoy-vacio">
            <h2>Tres formas de empezar</h2>
            <a href="#/referencias"><b>Copiar un estilo que te gusta</b><span>Subes un video y JARVIS edita el tuyo igual.</span></a>
            <a href="#/redes/piloto"><b>Que los haga solo</b><span>Un video a cada hora que elijas, publicado en tus redes.</span></a>
            <a href="#/new"><b>Pedir uno ahora</b><span>Dices de qué va y ves cómo lo hace.</span></a>
          </section>
        )}
        {chicos.length > 0 && (
          <section className="hoy-manana" aria-label={cerrado ? 'Videos de hoy' : 'Videos de mañana'}>
            {chicos.map((x) => (
              <a key={x.hora} href={x.abre ?? '#/redes/piloto'}>
                <b>{cerrado ? 'Hoy' : 'Mañana'}, {x.hora}</b>
                <span>{x.tema ?? (x.estado === 'no_salio' ? 'Sin video' : 'Por hacer')}</span>
                <small>{enCorto(x, !!v?.piloto)}</small>
              </a>
            ))}
          </section>
        )}
      </div>

      <aside className="hoy-lado" aria-label="Lo demás">
        {!!v?.pide.length && (
          <section className="hoy-pide">
            <h2>{v.pide.length === 1 ? 'Una cosa espera por ti' : `${v.pide.length} cosas esperan por ti`}</h2>
            {v.pide.slice(0, v.pide.length > 3 ? 2 : 3).map((p) => (
              <div key={p.texto}>
                <p>{p.texto}</p>
                <button onClick={() => ir(p.ruta === 'entrar-tiktok' ? '#/equipo/investiga' : p.ruta)}>{p.boton}</button>
              </div>
            ))}
            {v.pide.length > 3 && <a href="#/equipo">Ver las otras {v.pide.length - 2}</a>}
          </section>
        )}
        {v?.semana && <Semana s={v.semana} />}
        <section>
          <h2>Seguimiento</h2>
          {v?.pendientes.length ? v.pendientes.slice(0, 3).map((p) => <p key={p.texto + p.hora}><b>{p.hora}</b> {p.texto}</p>) : <p className="hoy-tenue">Nada para hoy. Di «recuérdame…» y yo te aviso.</p>}
          <a href="#/seguimiento">Ver todo</a>
        </section>
        {!!v?.ias.length && (
          <section>
            <h2>Tus IAs</h2>
            {v.ias.some((x) => !x.mal) && <p><b>{v.ias.filter((x) => !x.mal).map((x) => x.nombre).join(', ')}</b> <span className="hoy-tenue">{v.ias.filter((x) => !x.mal).length === 1 ? 'lista' : 'listas'}</span></p>}
            {v.ias.filter((x) => x.mal).map((x) => <p key={x.nombre + x.para}><b>{x.nombre}</b> <span className="hoy-mal">{x.mal}</span></p>)}
          </section>
        )}
      </aside>
    </div>
  )
}
