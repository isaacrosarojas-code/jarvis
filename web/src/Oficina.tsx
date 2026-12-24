import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { agente, EQUIPO, ESTADOS, type IdAgente, type RespuestaOficina, type VistaOficina } from '../../shared/oficina'
import { Persona, Pide, Tarjeta } from './Agente'
import { api } from './api'
import { Dictado, useDictadoEnCampo } from './Dictado'
import { Icono } from './Iconos'
import { enMeet, llevarAMeet, puenteReunion, sacarDeMeet } from './equipo-en-meet'
import './Oficina.css'
import { vozAlta, type Dicho, type Locucion } from './reunion-equipo'
import { Enlace, Sala } from './Sala'

/**
 * «Mi equipo» (`server/oficina.ts`): la oficina de los agentes de JARVIS. Cada uno en su cuarto, en el orden en que pasa el
 * trabajo, de la idea a las vistas: el cuarto de quien trabaja tiene la luz encendida. Al tocar uno se ve lo que hizo de
 * verdad y lo que necesita de ti, y le hablas. La reunión es una videollamada (`Sala.tsx`), con su enlace.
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

/** `reunion`: se entró por el enlace. `yaEmpezada`: la pidió la voz («reunión con mi equipo»), y empieza sola. */
export function Oficina({ reunion = false, yaEmpezada = false, agente: elegido }: { reunion?: boolean; yaEmpezada?: boolean; agente?: string }) {
  const [v, setV] = useState<VistaOficina>()
  const [error, setError] = useState('')
  const [mirando, setMirando] = useState<IdAgente>('coordina')
  useEffect(() => { const a = EQUIPO.find((x) => x.id === elegido); if (a) setMirando(a.id) }, [elegido])
  const [charla, setCharla] = useState<Dicho[]>([])
  const [pensando, setPensando] = useState(false)
  const [habla, setHabla] = useState<IdAgente>()
  const voz = useRef<Locucion>(undefined)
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
    setPensando(true)
    setCharla((c) => [...c, { de: 'tu', texto }])
    try {
      const r = await api<RespuestaOficina>('/api/oficina/decir', { texto, agente: mirando, antes: charla.map((c) => `${c.de === 'tu' ? 'El usuario' : agente(c.de).nombre}: ${c.texto}`) })
      setCharla((c) => [...c, { de: r.agente, texto: r.dice, hecho: r.hecho, propone: r.propone }])
      setMirando(r.agente)
      setError('')
      voz.current?.callar()
      const s = vozAlta.decir({ agente: r.agente, dice: r.dice })
      voz.current = s
      setHabla(r.agente)
      void s.fin.then(() => voz.current === s && setHabla(undefined))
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
                  {i.pide && <span className="oficina-mano" title="Necesita algo de ti"><Icono de="mano" /></span>}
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
          {charla.length > 0 && (
            <ol className="oficina-charla">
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
          <form onSubmit={(e) => (e.preventDefault(), void decir(dictado.texto))}>
            <input value={dictado.visible} readOnly={dictado.activo} onChange={(e) => dictado.setTexto(e.target.value)} maxLength={600} placeholder={`Dile algo a ${quien.nombre}`} aria-label={`Dile algo a ${quien.nombre}`} />
            <Dictado {...dictado.eventos} />
            <button className="primary" disabled={pensando || !dictado.texto.trim() || dictado.activo}>Enviar</button>
          </form>
          {error && <p className="bad" role="alert">{error}</p>}
        </aside>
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
