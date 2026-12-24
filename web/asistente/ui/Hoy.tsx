import { useEffect, useRef, useState } from 'react'
import { agente, type IdAgente } from '../../../shared/oficina'
import { titularDeHoy, yaTermino, type VideoDeHoy, type VistaHoy } from '../../../shared/hoy'
import { noSeVe, useStore, type Phase } from '../store'
import { nombreUsuario } from '../lib/trato'

/**
 * «Hoy», lo primero que se ve al encender JARVIS: los videos del día a sus horas, lo que hace falta de ti y dónde
 * hablarle. Es un estilo de la cara más (`estilos/index.ts`), el de fábrica desde el rediseño del 23 de diciembre de 2026:
 * marca la página con `data-estilo="hoy"`, y el CSS esconde el tablero de instrumentos de los otros estilos y pone el menú,
 * la caja de escribir y la voz en su sitio. Lo que enseña sale de `/api/hoy` (`server/hoy.ts`).
 */
const ESPERA: Partial<Record<Phase, string>> = { waking: 'Te escucho', listening: 'Te escucho', thinking: 'Pensando', tooling: 'Trabajando en eso' }
const ESTADO: Record<VideoDeHoy['estado'], string> = { publicado: 'Publicado', en_cola: 'Listo, sale solo a su hora', haciendo: 'Haciéndose', por_hacer: '', no_salio: 'No salió' }

/** Abre JARVIS Studio en esa pantalla (lo atiende `StudioWidget`). */
export const abrirEnStudio = (ruta: string) => window.dispatchEvent(new CustomEvent('jarvis-studio', { detail: { ruta } }))

/** El botón de hablarle: el logo, con sus cinco líneas. Si está hablando, lo interrumpe y te escucha. */
function Voz({ phase }: { phase: Phase }) {
  const dice = phase === 'dormant' ? 'Hablarle' : phase === 'speaking' || phase === 'thinking' || phase === 'tooling' ? 'Interrumpirlo y hablarle' : 'Te escucho'
  return (
    <button className={`hoy-voz${phase === 'dormant' ? '' : ' viva'}`} aria-label={dice} title={`${dice} (barra espaciadora)`} onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }))}>
      <i /><i /><i /><i /><i />
    </button>
  )
}

/**
 * La onda de la voz, a todo el ancho: lo que suena ahora sale del centro y se va hacia los lados. Mientras piensa, una
 * ola baja y lenta. Se dibuja a 25 cuadros por segundo y solo mientras hay voz.
 */
function Onda() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    const cx = c?.getContext('2d')
    if (!c || !cx) return
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches
    const historia: number[] = []
    let raf = 0
    let antes = 0
    const cuadro = (t: number) => {
      raf = requestAnimationFrame(cuadro)
      if (t - antes < 40 || noSeVe(useStore.getState())) return
      antes = t
      const { phase, level } = useStore.getState()
      const k = devicePixelRatio || 1
      const W = c.clientWidth, H = c.clientHeight
      if (c.width !== Math.round(W * k)) { c.width = Math.round(W * k); c.height = Math.round(H * k) }
      cx.setTransform(k, 0, 0, k, 0, 0)
      cx.clearRect(0, 0, W, H)
      const paso = 9, medio = Math.floor(W / 2 / paso)
      const piensa = phase === 'thinking' || phase === 'tooling'
      historia.unshift(quieto ? 0.25 : Math.min(1, level * 1.7))
      historia.length = Math.min(historia.length, medio + 1)
      cx.fillStyle = '#12150a'
      for (let i = -medio; i <= medio; i++) {
        const lejos = Math.abs(i) / medio
        const n = piensa && !quieto ? 0.14 + 0.13 * Math.sin(t / 260 - Math.abs(i) * 0.42) : (historia[Math.abs(i)] ?? 0) * (0.62 + 0.38 * Math.abs(Math.sin(i * 2.1))) * (1 - 0.55 * lejos)
        const h = Math.max(4, n * H)
        cx.beginPath(); cx.roundRect(W / 2 + i * paso - 2.5, (H - h) / 2, 5, h, 2.5); cx.fill()
      }
    }
    raf = requestAnimationFrame(cuadro)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={ref} className="hoy-onda" aria-hidden="true" />
}

/** Lo que se está diciendo, en grande: tuyo mientras te oye, suyo mientras contesta. Cuanto más largo, más chico. */
function Escena({ phase, dicho }: { phase: Phase; dicho: string }) {
  const caja = useRef<HTMLParagraphElement>(null)
  const oye = phase === 'listening' || phase === 'waking'
  useEffect(() => { if (oye && caja.current) caja.current.scrollTop = caja.current.scrollHeight }, [oye, dicho])
  const tam = dicho.length <= 70 ? 'corta' : dicho.length <= 260 ? 'media' : 'larga'
  return (
    <section className={`hoy-escena ${tam}`} aria-live="polite">
      <p ref={caja}>{dicho || ESPERA[phase]}</p>
      {dicho && ESPERA[phase] && !oye && <small>{ESPERA[phase]}</small>}
      <Onda />
    </section>
  )
}

/** Un video en una línea: los de la fila de abajo. */
const enCorto = (x: VideoDeHoy, solo: boolean): string =>
  x.estado === 'haciendo' ? (x.avance ? `${x.avance.van} de ${x.avance.de} ${x.avance.que}` : 'Escribiendo el guion')
  : x.estado === 'en_cola' ? 'Listo'
  : x.estado === 'publicado' ? (x.vistas !== undefined ? `${x.vistas.toLocaleString('es-PE')} vistas` : 'Publicado')
  : x.estado === 'no_salio' ? 'No salió'
  : solo ? 'JARVIS lo hace esta noche' : 'Pídelo cuando quieras'

/** Quien espera en una portada vacía: cada hora, uno distinto del equipo. */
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
    const t = setInterval(() => { if (!document.hidden && !noSeVe(useStore.getState())) setCual((n) => n + 1) }, 4000)
    return () => clearInterval(t)
  }, [fotos.length])
  const dice =
    v.estado === 'publicado' ? `${v.vistas !== undefined ? `${v.vistas.toLocaleString('es-PE')} vistas` : 'Publicado'}${v.redes?.length ? ` en ${v.redes.join(' y ')}` : ''}`
    : v.estado === 'haciendo' && v.quien ? `${agente(v.quien.id).nombre} ${v.quien.dice}`
    : v.estado === 'por_hacer' ? (sigue && espera ? espera : solo ? 'El equipo lo hace antes de su hora' : 'Toca para pedirlo')
    : ESTADO[v.estado]
  const cara = v.estado === 'haciendo' ? v.quien?.id : undefined
  const vacia = v.estado === 'por_hacer' && !fotos.length
  return (
    <button
      className={`hoy-video ${v.estado}${fotos.length ? ' con-imagen' : ''}`}
      onPointerEnter={() => setViendo(true)} onPointerLeave={() => setViendo(false)} onFocus={() => setViendo(true)} onBlur={() => setViendo(false)}
      onClick={() => abrirEnStudio(v.abre ?? (v.estado === 'no_salio' ? '#/redes/piloto' : '#/new/vende-tu-app'))}
    >
      {vacia && <img className="hoy-espera" src={`/equipo/${ESPERAN[i % ESPERAN.length]}.webp`} alt="" />}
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
      {s.mejor && <button className="hoy-enlace" onClick={() => abrirEnStudio(s.mejor!.abre)}>El más visto: {s.mejor.tema}</button>}
    </section>
  )
}

/** Entrar a una reunión con su enlace: abre la ventana de reuniones ya con él puesto. */
function Reunirse() {
  const [enlace, setEnlace] = useState('')
  return (
    <form className="hoy-reunion" onSubmit={(e) => {
      e.preventDefault()
      window.dispatchEvent(new CustomEvent('jarvis-reunion-enlace', { detail: enlace.trim() }))
      useStore.getState().setReunionAbierta(true)
      setEnlace('')
    }}>
      <label htmlFor="hoy-meet">Entrar a una reunión</label>
      <div>
        <input id="hoy-meet" value={enlace} onChange={(e) => setEnlace(e.target.value)} placeholder="Enlace de Google Meet" autoComplete="off" />
        <button type="submit">Entrar</button>
      </div>
    </form>
  )
}

export function Hoy() {
  const phase = useStore((s) => s.phase)
  const caption = useStore((s) => s.caption)
  const turnos = useStore((s) => s.turns)
  const falla = useStore((s) => s.error)
  const tapado = useStore((s) => s.tapado)
  const [v, setV] = useState<VistaHoy>()
  const [abiertos, setAbiertos] = useState(false)
  const [callado, setCallado] = useState(false)
  const [sinDatos, setSinDatos] = useState(false)

  useEffect(() => {
    document.documentElement.dataset.estilo = 'hoy'
    // La barra de título de la ventana (electron/main.ts), del color de esta pantalla.
    ;(window as { jarvis?: { pintar?(fondo: string, claro: boolean): void } }).jarvis?.pintar?.('#0c0d0b', false)
    return () => { delete document.documentElement.dataset.estilo }
  }, [])
  const encendido = phase !== 'offline' && phase !== 'boot'
  useEffect(() => {
    if (!encendido || tapado) return
    let vivo = true
    const leer = () => { if (!document.hidden) void fetch('/api/hoy').then((r) => (r.ok ? r.json() : Promise.reject(new Error()))).then((d) => vivo && (setV(d), setSinDatos(false))).catch(() => vivo && setSinDatos(true)) }
    leer()
    const t = setInterval(leer, 20_000)
    return () => { vivo = false; clearInterval(t) }
  }, [encendido, tapado])

  // Lo último que dijo (o el fallo) se queda un minuto a la vista y luego deja el sitio a los videos.
  const ultimo = turnos.at(-1)
  useEffect(() => {
    setCallado(false)
    if (phase !== 'dormant' || abiertos) return
    const t = setTimeout(() => setCallado(true), falla && !ultimo ? 12_000 : 60_000)
    return () => clearTimeout(t)
  }, [phase, falla, ultimo, abiertos])

  if (!encendido) return null
  const viva = phase !== 'dormant'
  const dicho = phase === 'listening' ? caption : ultimo?.role === 'jarvis' ? ultimo.text : phase === 'thinking' || phase === 'tooling' ? ultimo?.text : ''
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
    <main className="hoy">
      <div className="hoy-centro">
        <header>
          <div>
            <p>{fecha[0].toUpperCase() + fecha.slice(1)}{nombreUsuario() ? `. Hola, ${nombreUsuario()}` : ''}</p>
            <h1>{v ? titularDeHoy(v) : 'Tus videos de hoy'}</h1>
          </div>
          <button className="hoy-crear" onClick={() => abrirEnStudio('#/new')}>{grandes.length ? 'Crear otro video' : 'Crear video'}</button>
        </header>
        {grandes.length > 0 && <section className="hoy-videos" aria-label={cerrado ? 'Videos de mañana' : 'Videos de hoy'}>{grandes.map((x, i) => <Portada key={x.hora} v={x} i={i} sigue={i === siguiente} espera={v?.espera} solo={!!v?.piloto} />)}</section>}
        {!v && !sinDatos && <section className="hoy-videos" aria-hidden="true">{[0, 1, 2].map((i) => <span key={i} className="hoy-video por_hacer" />)}</section>}
        {!v && sinDatos && <section className="hoy-vacio"><h2>No pude leer tus videos</h2><p className="hoy-tenue">El motor de JARVIS no contesta. Se vuelve a intentar solo cada 20 segundos; si sigue así, cierra JARVIS y ábrelo otra vez.</p></section>}
        {v && !grandes.length && (
          <section className="hoy-vacio">
            <h2>Tres formas de empezar</h2>
            <button onClick={() => abrirEnStudio('#/referencias')}><b>Copiar un estilo que te gusta</b><span>Subes un video y JARVIS edita el tuyo igual.</span></button>
            <button onClick={() => abrirEnStudio('#/redes/piloto')}><b>Que los haga solo</b><span>Un video a cada hora que elijas, publicado en tus redes.</span></button>
            <button onClick={() => abrirEnStudio('#/new')}><b>Pedir uno ahora</b><span>Dices de qué va y ves cómo lo hace.</span></button>
          </section>
        )}
        {chicos.length > 0 && (
          <section className="hoy-manana" aria-label={cerrado ? 'Videos de hoy' : 'Videos de mañana'}>
            {chicos.map((x) => (
              <button key={x.hora} onClick={() => abrirEnStudio(x.abre ?? '#/redes/piloto')}>
                <b>{cerrado ? 'Hoy' : 'Mañana'}, {x.hora}</b>
                <span>{x.tema ?? (x.estado === 'no_salio' ? 'Sin video' : 'Por hacer')}</span>
                <small>{enCorto(x, !!v?.piloto)}</small>
              </button>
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
                <button onClick={() => abrirEnStudio(p.ruta === 'entrar-tiktok' ? '#/equipo' : p.ruta)}>{p.boton}</button>
              </div>
            ))}
            {v.pide.length > 3 && <button className="hoy-pide-mas" onClick={() => abrirEnStudio('#/equipo')}>Ver las otras {v.pide.length - 2}</button>}
          </section>
        )}
        {v?.semana && <Semana s={v.semana} />}
        <Reunirse />
        <section>
          <h2>Seguimiento</h2>
          {v?.pendientes.length ? v.pendientes.slice(0, 3).map((p) => <p key={p.texto + p.hora} className="hoy-pendiente"><b>{p.hora}</b> {p.texto}</p>) : <p className="hoy-tenue">Nada para hoy. Di «recuérdame…» y yo te aviso.</p>}
          <button className="hoy-enlace" onClick={() => abrirEnStudio('#/seguimiento')}>Ver todo</button>
        </section>
        {!!v?.ias.length && (
          <section>
            <h2>Tus IAs</h2>
            {v.ias.some((x) => !x.mal) && <p className="hoy-ia"><b>{v.ias.filter((x) => !x.mal).map((x) => x.nombre).join(', ')}</b> <span>{v.ias.filter((x) => !x.mal).length === 1 ? 'lista' : 'listas'}</span></p>}
            {v.ias.filter((x) => x.mal).map((x) => <p key={x.nombre + x.para} className="hoy-ia mal"><b>{x.nombre}</b> <span>{x.mal}</span></p>)}
          </section>
        )}
      </aside>

      <div className="hoy-habla">
        {viva && <Escena phase={phase} dicho={dicho ?? ''} />}
        {!viva && (dicho || falla) && !callado && (
          <div className={`hoy-dicho${abiertos ? ' abierto' : ''}`} role="status">
            {falla && !dicho ? <p className="hoy-falla">{falla}</p> : <p>{dicho}</p>}
            {(dicho?.length ?? 0) > 180 && <button className="hoy-enlace" onClick={() => setAbiertos(!abiertos)}>{abiertos ? 'Ver menos' : 'Ver todo'}</button>}
          </div>
        )}
        <div className="hoy-barra"><Voz phase={phase} /></div>
      </div>
    </main>
  )
}
