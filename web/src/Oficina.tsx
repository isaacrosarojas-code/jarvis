import { useCallback, useEffect, useRef, useState } from 'react'
import { agente, EQUIPO, ESTADOS, type DatoInforme, type IdAgente, type Informe, paraDecir, type PideInforme, type RespuestaOficina, type VistaOficina } from '../../shared/oficina'
import { api } from './api'
import { Dictado, useDictadoEnCampo } from './Dictado'
import { Icono } from './Iconos'
import './Oficina.css'

/**
 * «Mi equipo» (`server/oficina.ts`): los agentes de JARVIS con su puesto, lo que hicieron de verdad y lo que necesitan de
 * ti. «Empezar la reunión» los hace hablar uno por uno, cada uno con su voz, su tarjeta de datos y sus subtítulos; al final
 * quedan las cosas por decidir. En cualquier momento les escribes o les hablas, y contesta quien sabe de eso.
 *
 * Los personajes son de IA (sus imágenes, de ChatGPT, y su movimiento, de Gemini: `web/public/equipo`). Solo se mueve el que
 * habla: los demás son una imagen quieta, para no gastar la computadora.
 */

const foto = (id: IdAgente) => `/equipo/${id}.webp`
const video = (id: IdAgente) => `/equipo/${id}.mp4`

/** El personaje. Con `habla`, su video en bucle; si no, su foto; si falta el archivo, su inicial. */
function Personaje({ id, habla = false }: { id: IdAgente; habla?: boolean }) {
  const [sinFoto, setSinFoto] = useState(false)
  const [sinVideo, setSinVideo] = useState(false)
  const v = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (habla) void v.current?.play().catch(() => {})
    else v.current?.pause()
  }, [habla])
  if (sinFoto) return <span className="oficina-inicial" aria-hidden="true">{agente(id).nombre[0]}</span>
  return habla && !sinVideo
    ? <video ref={v} src={video(id)} poster={foto(id)} muted loop playsInline aria-hidden="true" onError={() => setSinVideo(true)} />
    : <img src={foto(id)} alt="" loading="lazy" onError={() => setSinFoto(true)} />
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

function Tarjeta({ dato }: { dato: DatoInforme }) {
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
function Pide({ pide, onVista, onError }: { pide: PideInforme; onVista(v: VistaOficina): void; onError(m: string): void }) {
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

/** Trozos cortos para leer de un vistazo, con la parte del audio que les toca (por letras). */
export function subtitulos(texto: string): { texto: string; hasta: number }[] {
  const trozos: string[] = []
  for (const frase of texto.split(/(?<=[.:;?!])\s+/)) {
    let actual = ''
    for (const p of frase.split(/\s+/)) {
      if (actual && (actual + ' ' + p).length > 38) (trozos.push(actual), (actual = p))
      else actual = actual ? `${actual} ${p}` : p
    }
    if (actual) trozos.push(actual)
  }
  const total = trozos.reduce((n, t) => n + t.length + 2, 0)
  let van = 0
  return trozos.map((t) => ((van += t.length + 2), { texto: t, hasta: van / total }))
}

/** La voz de cada uno, pedida una vez: la del siguiente se pide mientras habla el de antes. */
const audios = new Map<string, Promise<string | null>>()
function audioDe(i: { agente: IdAgente; dice: string }): Promise<string | null> {
  const clave = `${i.agente} ${i.dice}`
  if (!audios.has(clave)) {
    if (audios.size > 40) audios.clear()
    audios.set(clave, fetch('/api/voces/probar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: agente(i.agente).voz, texto: paraDecir(i.dice) }) })
      .then(async (r) => (r.ok ? URL.createObjectURL(await r.blob()) : null), () => null))
  }
  return audios.get(clave)!
}

/** Habla un informe: suena su voz (o, sin ella, corre el tiempo de leerlo) y va diciendo por qué parte va. */
function useHablar(que: { agente: IdAgente; dice: string } | undefined, pausa: boolean, onFin: () => void) {
  const [va, setVa] = useState(0)
  const [suena, setSuena] = useState(false)
  const fin = useRef(onFin)
  fin.current = onFin
  const enPausa = useRef(pausa)
  enPausa.current = pausa
  const audio = useRef<HTMLAudioElement | null>(null)
  useEffect(() => {
    if (!que) return
    let vivo = true
    let reloj: ReturnType<typeof setInterval> | undefined
    setVa(0)
    void audioDe(que).then((url) => {
      if (!vivo) return
      const a = url ? new Audio(url) : null
      audio.current = a
      const segundos = Math.max(2, que.dice.length / 15)
      let sinVoz = 0
      const acabar = () => {
        if (!vivo) return
        clearInterval(reloj)
        setVa(1)
        setSuena(false)
        fin.current()
      }
      if (a) {
        a.onended = acabar
        a.onerror = acabar
        if (!enPausa.current) void a.play().catch(acabar)
      }
      setSuena(!enPausa.current)
      reloj = setInterval(() => {
        if (enPausa.current) return
        if (a) return void (a.duration && setVa(a.currentTime / a.duration))
        sinVoz += 0.1
        setVa(sinVoz / segundos)
        if (sinVoz >= segundos) acabar()
      }, 100)
    })
    return () => {
      vivo = false
      clearInterval(reloj)
      audio.current?.pause()
      audio.current = null
      setSuena(false)
    }
  }, [que?.agente, que?.dice])
  useEffect(() => {
    const a = audio.current
    if (pausa) a?.pause()
    else if (a && !a.ended) void a.play().catch(() => {})
    setSuena((s) => (pausa ? false : a ? !a.ended : s))
  }, [pausa])
  return { va, suena }
}

type Dicho = { de: IdAgente | 'tu'; texto: string; hecho?: string; propone?: RespuestaOficina['propone'] }

/** `yaEmpezada`: la abrió la voz («reunión con mi equipo»), y empieza en cuanto se sabe qué dicen. */
export function Oficina({ yaEmpezada = false }: { yaEmpezada?: boolean }) {
  const [v, setV] = useState<VistaOficina>()
  const [error, setError] = useState('')
  /** En la reunión, por cuál informe va; `undefined`, fuera de ella. */
  const [turno, setTurno] = useState<number>()
  const [pausa, setPausa] = useState(false)
  /** Lo que se dice en la reunión queda como estaba al empezarla: que no cambie a media frase. */
  const [orden, setOrden] = useState<Informe[]>([])
  const [mirando, setMirando] = useState<IdAgente>('coordina')
  const [charla, setCharla] = useState<Dicho[]>([])
  const [pensando, setPensando] = useState(false)
  /** La respuesta de alguien, que se dice en voz alta y para la reunión mientras tanto. */
  const [responde, setResponde] = useState<{ agente: IdAgente; dice: string }>()
  const dictado = useDictadoEnCampo(600)
  const [avisa, setAvisa] = useState(false)
  const fondo = useRef<HTMLDivElement>(null)

  const leer = useCallback(() => api<VistaOficina>('/api/oficina').then((x) => (setV(x), setError('')), (e: Error) => setError(e.message)), [])
  useEffect(() => {
    void leer()
    const t = setInterval(() => { if (!document.hidden) void leer() }, 8000)
    return () => clearInterval(t)
  }, [leer])
  useEffect(() => fondo.current?.scrollIntoView({ block: 'nearest' }), [charla])

  const enReunion = turno !== undefined
  const informe = enReunion ? orden[turno] : undefined
  const seguir = () => setTurno((t) => (t === undefined ? t : t + 1 < orden.length ? t + 1 : undefined))
  const habla = responde ?? informe
  const { va, suena } = useHablar(habla, pausa, () => {
    if (responde) return setResponde(undefined)
    // Un respiro entre uno y otro, como en una reunión de verdad.
    setTimeout(seguir, 500)
  })
  useEffect(() => {
    if (turno !== undefined && orden[turno + 1]) void audioDe(orden[turno + 1])
    if (turno !== undefined) setMirando(orden[turno].agente)
  }, [turno, orden])

  const porVoz = useRef(yaEmpezada)
  useEffect(() => void (porVoz.current ||= yaEmpezada), [yaEmpezada])
  useEffect(() => {
    if (!v || !porVoz.current) return
    porVoz.current = false
    // La próxima vez que lo pidas vuelve a empezar: el hash queda sin «reunion».
    history.replaceState(null, '', '#/equipo')
    // Deja que JARVIS termine de decir que los reúne.
    const t = setTimeout(() => (setOrden(v.informes), setPausa(false), setTurno(0)), 3500)
    return () => clearTimeout(t)
  }, [!v, yaEmpezada])

  if (!v) return <p className="vista-cargando" role="status">{error || 'Reuniendo al equipo…'}</p>

  const de = (id: IdAgente) => v.informes.find((i) => i.agente === id)!
  const alFrente = responde?.agente ?? informe?.agente ?? mirando
  const suyo = responde && responde.agente !== informe?.agente ? de(responde.agente) : (informe ?? de(alFrente))
  const linea = habla && subtitulos(habla.dice).find((s) => va <= s.hasta)
  const piden = v.informes.filter((i) => i.pide)

  function empezar() {
    setOrden(v!.informes)
    setPausa(false)
    setResponde(undefined)
    setTurno(0)
  }

  async function decir(texto: string) {
    if (!texto.trim() || pensando) return
    dictado.setTexto('')
    setPensando(true)
    setCharla((c) => [...c, { de: 'tu', texto }])
    try {
      const r = await api<RespuestaOficina>('/api/oficina/decir', { texto, agente: alFrente, antes: charla.map((c) => `${c.de === 'tu' ? 'El usuario' : agente(c.de).nombre}: ${c.texto}`) })
      setCharla((c) => [...c, { de: r.agente, texto: r.dice, hecho: r.hecho, propone: r.propone }])
      setMirando(r.agente)
      setPausa(false)
      setResponde({ agente: r.agente, dice: r.dice })
      setError('')
      if (r.hecho) void leer()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setPensando(false)
    }
  }

  async function hacerVideo(i: number, tema: string) {
    try {
      setV(await api<VistaOficina>('/api/oficina/video', { tema }))
      setCharla((c) => c.map((x, k) => (k === i ? { ...x, propone: undefined, hecho: 'Ya lo empezaron. Lo ves avanzar aquí mismo.' } : x)))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <section className={`oficina${enReunion ? ' en-reunion' : ''}`}>
      <header>
        <div>
          <h1>Mi equipo</h1>
          <p className="muted">{enReunion ? `Reunión de hoy · ${Math.min(turno + 1, orden.length)} de ${orden.length}` : 'Tus agentes de IA hacen el contenido, de la idea a la publicación. Tú decides.'}</p>
        </div>
        {!enReunion && <button className="primary" onClick={empezar}><Icono de="play" /> Empezar la reunión</button>}
      </header>

      <div className="oficina-sala">
        <div className="oficina-frente" data-estado={suyo.estado}>
          <div className="oficina-escena">
            <Personaje key={`cara-${alFrente}`} id={alFrente} habla={suena && habla?.agente === alFrente} />
            <div className="oficina-quien">
              <strong>{agente(alFrente).nombre}</strong>
              <span>{agente(alFrente).puesto}{suyo.con ? ` · con ${suyo.con}` : ''}</span>
              <span className={`oficina-estado ${suyo.estado}`}>{ESTADOS[suyo.estado]}</span>
            </div>
            {suyo.dato && <Tarjeta key={`dato-${alFrente}`} dato={suyo.dato} />}
          </div>
          {habla
            ? <p className="oficina-subtitulo" aria-live="polite">{linea?.texto ?? ''}</p>
            : <p className="oficina-dice">{suyo.dice}</p>}
          {enReunion && (
            <div className="oficina-controles" role="toolbar" aria-label="La reunión">
              <button className="boton" onClick={() => setPausa(!pausa)}><Icono de={pausa ? 'play' : 'pausa'} /> {pausa ? 'Seguir' : 'Pausa'}</button>
              <button className="boton" onClick={() => (setPausa(false), responde ? setResponde(undefined) : seguir())}>Siguiente <Icono de="flecha" /></button>
              <button className="boton oficina-terminar" onClick={() => (setTurno(undefined), setResponde(undefined))}>Terminar</button>
            </div>
          )}
          {!enReunion && suyo.pide && <Pide pide={suyo.pide} onVista={setV} onError={setError} />}
        </div>

        <ul className="oficina-mesa">
          {EQUIPO.map((a) => {
            const i = de(a.id)
            return (
              <li key={a.id}>
                <button className={a.id === alFrente ? 'activo' : ''} aria-pressed={a.id === alFrente} title={a.hace} onClick={() => (setMirando(a.id), enReunion && setTurno(orden.findIndex((x) => x.agente === a.id)))}>
                  <Personaje id={a.id} />
                  <span className="oficina-nombre">{a.nombre}<small>{a.puesto}</small></span>
                  <span className={`oficina-punto ${i.estado}`} title={ESTADOS[i.estado]} />
                  {i.pide && <span className="oficina-mano" title="Necesita algo de ti"><Icono de="mano" /></span>}
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      {!enReunion && piden.length > 0 && (
        <section className="oficina-piden">
          <h2>Necesitan de ti</h2>
          <ul>
            {piden.map((i) => (
              <li key={i.agente}>
                <button onClick={() => setMirando(i.agente)}>
                  <b>{agente(i.agente).nombre}</b> {i.pide!.tipo === 'guion' ? 'Leer y aprobar el guion del siguiente video' : i.pide!.texto}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="oficina-charla">
        {charla.length > 0 && (
          <ol>
            {charla.map((c, i) => (
              <li key={i} className={c.de === 'tu' ? 'tuyo' : ''}>
                {c.de !== 'tu' && <b>{agente(c.de).nombre}</b>}
                <p>{c.texto}</p>
                {c.propone && <button className="primary" onClick={() => void hacerVideo(i, c.propone!.tema)}>Hacer este video</button>}
                {c.hecho && <span className="muted small">{c.hecho}</span>}
              </li>
            ))}
            {pensando && <li><p className="muted">Pensando…</p></li>}
          </ol>
        )}
        <div ref={fondo} />
        <form onSubmit={(e) => (e.preventDefault(), void decir(dictado.texto))}>
          <input value={dictado.visible} readOnly={dictado.activo} onChange={(e) => dictado.setTexto(e.target.value)} maxLength={600} placeholder={`Dile algo a ${agente(alFrente).nombre} o a todo el equipo`} aria-label="Dile algo a tu equipo" />
          <Dictado {...dictado.eventos} />
          <button className="primary" disabled={pensando || !dictado.texto.trim() || dictado.activo}>Enviar</button>
        </form>
      </section>
      {error && <p className="bad" role="alert">{error}</p>}

      <label className="oficina-aprobar">
        <button type="button" role="switch" aria-checked={v.aprobarGuion} className={`interruptor${v.aprobarGuion ? ' on' : ''}`} onClick={() => void api<VistaOficina>('/api/oficina/ajustes', { aprobarGuion: !v.aprobarGuion }).then(setV, (e: Error) => setError(e.message))}><span /></button>
        <span>Quiero leer y aprobar cada guion antes de que hagan el video. <span className="muted">Si no contesto en 2 horas, siguen solos.</span></span>
      </label>
      {avisa
        ? <p className="muted">Listo: cada día a las 8 JARVIS te avisa. Lo cambias en Seguimiento.</p>
        : <button className="ghost oficina-avisa" onClick={() => void api('/api/seguimiento/apuntar', { texto: 'todos los días a las 8 reunión con mi equipo' }).then(() => setAvisa(true), (e: Error) => setError(e.message))}>Avísame de la reunión cada día a las 8</button>}
    </section>
  )
}
