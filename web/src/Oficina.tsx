import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { agente, aQuien, EQUIPO, ESTADOS, type IdAgente, type VistaOficina } from '../../shared/oficina'
import { Persona, Pide, Tarjeta } from './Agente'
import { api } from './api'
import { Dictado, useDictadoEnCampo } from './Dictado'
import { Icono } from './Iconos'
import { enMeet, llevarAMeet, puenteReunion, sacarDeMeet } from './equipo-en-meet'
import './Oficina.css'
import { altavoz, preguntarles, type Dicho } from './reunion-equipo'
import { Enlace, Sala } from './Sala'

/**
 * «Mi equipo» (`server/oficina.ts`): la oficina de los agentes de JARVIS. Cada uno en su cuarto, en el orden en que pasa el
 * trabajo, de la idea a las vistas: el cuarto de quien trabaja tiene la luz encendida. Al tocar uno se ve lo que hizo de
 * verdad, lo que necesita de ti y lo que puede hacer por ti, y le hablas. Abajo, lo que el equipo recuerda. La reunión es
 * una videollamada (`Sala.tsx`), con su enlace.
 */
/**
 * La reunión en tu Google Meet: pegas una vez el enlace de una reunión tuya y el equipo entra ahí cuando se lo pides. Tú
 * entras por el mismo enlace desde donde estés, también el celular.
 */
function EnMeet({ v, onVista }: { v: VistaOficina; onVista(v: VistaOficina): void }) {
  const e = useSyncExternalStore(enMeet.suscribir, enMeet.leer)
  const [abierto, setAbierto] = useState(false)
  const [link, setLink] = useState(v.meet ?? '')
  const [error, setError] = useState('')
  const [copiado, setCopiado] = useState(false)
  if (!puenteReunion()?.camara) return null
  const viva = e.fase === 'entrando' || e.fase === 'dentro'
  const ir = async () => {
    setError('')
    try {
      const nueva = link.trim() === v.meet ? v : await api<VistaOficina>('/api/oficina/ajustes', { meet: link })
      onVista(nueva)
      setLink(nueva.meet ?? '')
      if (nueva.meet) await llevarAMeet(nueva, nueva.meet)
      else setError('Pega el enlace de tu reunión.')
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x))
    }
  }
  const falla = error || e.error
  if (!abierto && !viva) return <button className="ghost oficina-meet-abrir" onClick={() => setAbierto(true)}>Hacerla en Google Meet</button>
  return (
    <div className="oficina-meet">
      <div>
        <h2>{viva ? e.texto : 'La reunión en tu Google Meet'}</h2>
        {viva
          ? <p>Entra tú también con tu enlace, desde esta computadora o desde tu celular. Háblales normal: te contestan ahí mismo.</p>
          : <p>Crea una vez tu reunión en Google Meet («Nueva reunión», «Crear una reunión para más tarde») y pega aquí su enlace. Sirve para todos los días.</p>}
      </div>
      {viva && v.meet
        ? (
          <div className="oficina-meet-botones">
            <a className="primary" href={v.meet} target="_blank" rel="noreferrer">Abrir mi Meet</a>
            <button className="boton" onClick={() => void navigator.clipboard.writeText(v.meet!).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1800) })}>{copiado ? 'Enlace copiado' : 'Copiar el enlace'}</button>
            <button className="ghost" onClick={sacarDeMeet}>Que salgan</button>
          </div>
        )
        : (
          <form onSubmit={(x) => (x.preventDefault(), void ir())}>
            <input value={link} onChange={(x) => setLink(x.target.value)} placeholder="meet.google.com/abc-defg-hij" aria-label="El enlace de tu reunión de Google Meet" autoComplete="off" />
            <button className="primary" disabled={!link.trim()}>Que entren</button>
            <a className="boton" href="https://meet.google.com/" target="_blank" rel="noreferrer">Abrir Google Meet</a>
            <button type="button" className="ghost" onClick={() => setAbierto(false)}>Cerrar</button>
          </form>
        )}
      {(falla || (e.fase === 'fin' && e.texto)) && <p className={falla ? 'bad' : 'muted'} role="status">{falla || e.texto}</p>}
    </div>
  )
}

/** Lo que el equipo tiene apuntado. Lo que sobra se borra, y una regla nueva se escribe aquí o se les dice. */
function Recuerdan({ notas, onCambio }: { notas: VistaOficina['notas']; onCambio(x: { id: string } | { texto: string }): void }) {
  const [texto, setTexto] = useState('')
  const [todas, setTodas] = useState(false)
  const van = todas ? notas : notas.slice(0, 6)
  return (
    <section className="oficina-recuerdan">
      <h2>Lo que el equipo recuerda</h2>
      {notas.length
        ? <ul>{van.map((n) => <li key={n.id}><p>{n.texto} <span className="muted">{agente(n.de).nombre}, {new Date(n.t).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })}</span></p><button className="ghost" aria-label={`Olvidar: ${n.texto}`} title="Olvidar" onClick={() => onCambio({ id: n.id })}><Icono de="cerrar" /></button></li>)}</ul>
        : <p className="muted">Todavía nada. Cuando les digas cómo quieres las cosas, lo apuntan aquí y los guiones lo siguen.</p>}
      {notas.length > 6 && <button className="ghost" onClick={() => setTodas(!todas)}>{todas ? 'Ver menos' : `Ver las ${notas.length}`}</button>}
      <form onSubmit={(e) => { e.preventDefault(); if (texto.trim()) (onCambio({ texto }), setTexto('')) }}>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={300} placeholder="Una regla para todos: los videos van sin música" aria-label="Una regla para todo el equipo" />
        <button className="boton" disabled={!texto.trim()}>Apuntar</button>
      </form>
    </section>
  )
}

/** `reunion`: se entró por el enlace. `yaEmpezada`: la pidió la voz («reunión con mi equipo»), y empieza sola. */
export function Oficina({ reunion = false, yaEmpezada = false, agente: elegido }: { reunion?: boolean; yaEmpezada?: boolean; agente?: string }) {
  const [v, setV] = useState<VistaOficina>()
  const [error, setError] = useState('')
  const [mirando, setMirando] = useState<IdAgente>('coordina')
  useEffect(() => { const a = EQUIPO.find((x) => x.id === elegido); if (a) setMirando(a.id) }, [elegido])
  const [charla, setCharla] = useState<Dicho[]>([])
  const [pensando, setPensando] = useState(false)
  const [habla, setHabla] = useState<IdAgente>()
  const voz = useRef<ReturnType<typeof altavoz>>(undefined)
  voz.current ??= altavoz(setHabla)
  const dictado = useDictadoEnCampo(600)
  const [avisa, setAvisa] = useState(false)

  const leer = useCallback(() => api<VistaOficina>('/api/oficina').then((x) => (setV(x), setError('')), (e: Error) => setError(e.message)), [])
  const enSala = reunion || yaEmpezada
  useEffect(() => {
    if (enSala) voz.current?.callar()
    void leer()
    if (enSala) return
    const t = setInterval(() => { if (!document.hidden) void leer() }, 8000)
    return () => clearInterval(t)
  }, [leer, enSala])
  useEffect(() => () => voz.current?.callar(), [])

  if (!v) return <p className="vista-cargando" role="status">{error || 'Abriendo la oficina…'}</p>
  if (enSala) return <Sala vista={v} codigo={v.codigo} directa={yaEmpezada} onVista={setV} onSalir={() => { location.hash = '/equipo' }} />

  const de = (id: IdAgente) => v.informes.find((i) => i.agente === id)!
  const suyo = de(mirando)
  const quien = agente(mirando)

  async function decir(texto: string) {
    if (!texto.trim() || pensando) return
    dictado.setTexto('')
    voz.current!.callar()
    setPensando(true)
    setCharla((c) => [...c, { de: 'tu', texto }])
    const nombrado = aQuien(texto)
    if (nombrado && nombrado !== 'todos') setMirando(nombrado)
    try {
      const antes = charla.map((c) => `${c.de === 'tu' ? 'El jefe' : agente(c.de).nombre}: ${c.texto}`)
      let nuevo = true
      const fin = await preguntarles()(texto, mirando, antes, (e) => {
        const otro = nuevo
        nuevo = false
        // Lo de uno va junto aunque llegue por frases.
        setCharla((c) => (!otro && c.at(-1)?.de === e.agente ? [...c.slice(0, -1), { ...c.at(-1)!, texto: `${c.at(-1)!.texto} ${e.texto}` }] : [...c, { de: e.agente, texto: e.texto }]))
        voz.current!.decir({ agente: e.agente, dice: e.texto })
      })
      setCharla((c) => [...c.slice(0, -1), { ...c.at(-1)!, hecho: fin.hecho, propone: fin.propone, notas: fin.notas }])
      setError('')
      if (fin.hecho || fin.notas) void leer()
      if (fin.abre) location.hash = fin.abre
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setPensando(false)
    }
  }
  const notas = (datos: { id: string } | { texto: string }) => void api<VistaOficina>('/api/oficina/nota', datos).then(setV, (e: Error) => setError(e.message))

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
    <section className="oficina">
      <header>
        <div>
          <h1>Mi equipo</h1>
          <p className="muted">Cada uno hace su parte, de la idea a la publicación. Tú decides.</p>
        </div>
        <div className="oficina-reunion">
          <a className="primary" href="#/equipo/reunion"><Icono de="camara" /> Entrar a la reunión de hoy</a>
          <Enlace codigo={v.codigo} />
        </div>
      </header>
      <EnMeet v={v} onVista={setV} />

      <div className="oficina-planta">
        <ol className="oficina-cuartos">
          {EQUIPO.map((a) => {
            const i = de(a.id)
            return (
              <li key={a.id} className={`${i.estado}${mirando === a.id ? ' activo' : ''}`}>
                <button aria-pressed={mirando === a.id} title={a.hace} onClick={() => setMirando(a.id)}>
                  <Persona id={a.id} habla={habla === a.id} grande={habla === a.id} />
                  <span className="oficina-placa"><b>{a.nombre}</b> {a.puesto}</span>
                  <span className="oficina-estado">{i.estado === 'trabajando' && i.con ? `Trabaja con ${i.con}` : ESTADOS[i.estado]}</span>
                  {(i.pide || i.novedad) && <span className="oficina-mano" title={i.novedad ?? 'Necesita algo de ti'}><Icono de="mano" /></span>}
                </button>
              </li>
            )
          })}
        </ol>

        <aside className="oficina-ficha" aria-label={`Lo de ${quien.nombre}`}>
          <h2>{quien.nombre} <small>{quien.puesto}</small></h2>
          <p>{suyo.dice.replace(/\*/g, '')}</p>
          {suyo.pide && <Pide key={mirando} pide={suyo.pide} onVista={setV} onError={setError} />}
          {suyo.dato && <Tarjeta dato={suyo.dato} />}
          {!charla.length && (
            <div className="oficina-sabe">
              <h3>Pídele, por ejemplo</h3>
              <ul>{quien.sabe.map((s) => <li key={s}>{s[0].toUpperCase() + s.slice(1)}</li>)}</ul>
              <button className="boton" onClick={() => void decir(`${quien.nombre}, preséntate y cuéntame qué puedes hacer por mí hoy.`)}>Que se presente</button>
            </div>
          )}
          {charla.length > 0 && (
            <ol className="oficina-charla">
              {charla.map((c, i) => (
                <li key={i} className={c.de === 'tu' ? 'tuyo' : ''}>
                  {c.de !== 'tu' && <b>{agente(c.de).nombre}</b>}
                  <p>{c.texto}</p>
                  {c.propone && <button className="primary" onClick={() => void hacerVideo(i, c.propone!.tema)}>Hacer este video</button>}
                  {c.hecho && <span className="muted small">{c.hecho}</span>}
                  {c.notas?.map((n) => <span key={n.id} className="sala-nota"><Icono de="palomita" /> Apuntado: {n.texto}</span>)}
                </li>
              ))}
              {pensando && charla.at(-1)?.de === 'tu' && <li><p className="muted">Pensando…</p></li>}
            </ol>
          )}
          <form onSubmit={(e) => (e.preventDefault(), void decir(dictado.texto))}>
            <input value={dictado.visible} readOnly={dictado.activo} onChange={(e) => dictado.setTexto(e.target.value)} maxLength={600} placeholder={`Dile algo a ${quien.nombre}`} aria-label={`Dile algo a ${quien.nombre}`} />
            <Dictado {...dictado.eventos} />
            <button className="primary" disabled={pensando || !dictado.texto.trim() || dictado.activo}>Enviar</button>
          </form>
          {error && <p className="bad" role="alert">{error}</p>}
        </aside>
        <Recuerdan notas={v.notas} onCambio={notas} />
      </div>

      <footer>
        <label className="oficina-aprobar">
          <button type="button" role="switch" aria-checked={v.aprobarGuion} className={`interruptor${v.aprobarGuion ? ' on' : ''}`} onClick={() => void api<VistaOficina>('/api/oficina/ajustes', { aprobarGuion: !v.aprobarGuion }).then(setV, (e: Error) => setError(e.message))}><span /></button>
          <span>Quiero leer y aprobar cada guion antes de que hagan el video. <span className="muted">Si no contesto en 2 horas, siguen solos.</span></span>
        </label>
        {avisa
          ? <p className="muted">Listo: cada día a las 8 JARVIS te avisa y te da el enlace. Lo cambias en Seguimiento.</p>
          : <button className="ghost" onClick={() => void api('/api/seguimiento/apuntar', { texto: 'todos los días a las 8 reunión con mi equipo' }).then(() => setAvisa(true), (e: Error) => setError(e.message))}>Avísame de la reunión cada día a las 8</button>}
      </footer>
    </section>
  )
}
