import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { agente, EQUIPO, type IdAgente, type VistaOficina } from '../../shared/oficina'
import { Persona, Pide, Tarjeta } from './Agente'
import { api } from './api'
import { Icono } from './Iconos'
import { oirSeguido, type Oido } from './oido'
import { usePantalla } from './pantalla'
import { guardarActa, preguntarles, ReunionEquipo, subtitulos, vozAlta } from './reunion-equipo'
import './Sala.css'

/**
 * La reunión de «Mi equipo» como una videollamada: una antesala con tu cámara, los agentes que van entrando, quien habla o a
 * quien le hablas en grande, los demás en sus recuadros, y tú en el tuyo. Tú preguntas y ellos contestan: nadie habla si no
 * se lo pides. Se entra por su enlace (`/reunion/<código>`, lo sirve `server/oficina.ts`). La lógica está en
 * `reunion-equipo.ts` y el oído, en `oido.ts`.
 *
 * Tu cámara y tu micrófono solo se abren aquí y no salen de tu computadora: la imagen va directo a tu recuadro, y tu voz se
 * vuelve texto con el oído local. Tu pantalla, solo si la compartes: una foto de ella va con cada cosa que preguntas
 * (`pantalla.ts`), a la IA que contesta.
 */
const RECUERDA = 'jarvis-reunion-camara'
const conCamaraAntes = () => { try { return localStorage.getItem(RECUERDA) !== 'no' } catch { return true } }

/** Tu cámara y tu micrófono. Cada uno se pide aparte: sin cámara también se puede entrar. */
function useMedios() {
  const [camara, setCamara] = useState<MediaStream>()
  const [micro, setMicro] = useState<MediaStream>()
  const [falla, setFalla] = useState('')
  const suyos = useRef<MediaStream[]>([])
  const vivo = useRef(true)
  const abrir = async (que: 'camara' | 'micro') => {
    try {
      const s = await navigator.mediaDevices.getUserMedia(que === 'camara' ? { video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24 } } } : { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      if (!vivo.current) return s.getTracks().forEach((t) => t.stop())
      suyos.current.push(s)
      ;(que === 'camara' ? setCamara : setMicro)(s)
      setFalla('')
    } catch (e) {
      if (vivo.current && que === 'micro') setFalla(e instanceof DOMException && e.name === 'NotAllowedError' ? 'Sin permiso para usar tu micrófono: puedes escribirles.' : 'No encuentro tu micrófono: puedes escribirles.')
    }
  }
  const cerrar = (s: MediaStream | undefined, poner: (x?: MediaStream) => void) => { s?.getTracks().forEach((t) => t.stop()); poner(undefined) }
  useEffect(() => {
    vivo.current = true
    if (conCamaraAntes()) void abrir('camara')
    void abrir('micro')
    return () => { vivo.current = false; for (const s of suyos.current) s.getTracks().forEach((t) => t.stop()) }
  }, [])
  return {
    camara, micro, falla,
    alternarCamara: () => {
      try { localStorage.setItem(RECUERDA, camara ? 'no' : 'si') } catch { /* sin almacenamiento */ }
      if (camara) cerrar(camara, setCamara)
      else void abrir('camara')
    },
    alternarMicro: () => (micro ? cerrar(micro, setMicro) : void abrir('micro'))
  }
}

/** Para empezar cuando no se te ocurre qué preguntar. */
const SUGERENCIAS = ['¿Cómo vamos hoy?', 'Preséntense', '¿Qué necesitan de mí?', '¿Qué video funcionó mejor?']

function TuCamara({ camara, nombre }: { camara?: MediaStream; nombre: string }) {
  const v = useRef<HTMLVideoElement>(null)
  useEffect(() => { if (v.current) v.current.srcObject = camara ?? null }, [camara])
  return camara ? <video ref={v} className="sala-espejo" muted autoPlay playsInline /> : <span className="sala-letra" aria-hidden="true">{(nombre || 'Tú')[0]}</span>
}

/** `neutro`: apagado es lo normal, y no se pinta como un micrófono cortado. */
function Boton({ icono, nombre, activo = true, rojo = false, neutro = false, onClick }: { icono: Parameters<typeof Icono>[0]['de']; nombre: string; activo?: boolean; rojo?: boolean; neutro?: boolean; onClick(): void }) {
  return <button className={`sala-boton${activo ? (neutro ? ' puesto' : '') : neutro ? '' : ' apagado'}${rojo ? ' colgar' : ''}`} aria-label={nombre} title={nombre} aria-pressed={rojo ? undefined : activo} onClick={onClick}><Icono de={icono} /></button>
}

/** Las barras de quien habla. Se mueven a saltos (`steps`), para no gastar. */
const Suena = () => <span className="sala-suena" aria-hidden="true"><i /><i /><i /></span>

export function Enlace({ codigo, corto = false }: { codigo: string; corto?: boolean }) {
  const [copiado, setCopiado] = useState(false)
  const url = `${location.origin}/reunion/${codigo}`
  const copiar = () => void navigator.clipboard.writeText(url).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1800) }, () => {})
  return (
    <button className="sala-enlace" onClick={copiar} title="Copiar el enlace de la reunión">
      <span>{copiado ? 'Enlace copiado' : corto ? codigo : url.replace(/^https?:\/\//, '')}</span> <Icono de={copiado ? 'palomita' : 'copiar'} />
    </button>
  )
}

export function Sala({ vista, codigo, directa = false, onSalir, onVista }: { vista: VistaOficina; codigo: string; directa?: boolean; onSalir(): void; onVista(v: VistaOficina): void }) {
  const medios = useMedios()
  const [r, setR] = useState<ReunionEquipo>()
  const nombre = vista.usuario || ''
  const pantalla = usePantalla()
  const entrar = useCallback(() => {
    const reunion = new ReunionEquipo(vista.informes, { voz: vozAlta, nombre, preguntar: preguntarles(pantalla.foto) })
    setR(reunion)
    void reunion.empezar()
  }, [vista, nombre])
  useEffect(() => () => r?.terminar(), [r])
  // La pidió la voz: JARVIS acaba de decir que los reúne, y entras solo.
  const yaFue = useRef(false)
  useEffect(() => {
    if (!directa || yaFue.current) return
    yaFue.current = true
    const t = setTimeout(entrar, 3500)
    return () => clearTimeout(t)
  }, [directa])

  return (
    <div className="sala" role="dialog" aria-modal="true" aria-label="Reunión con tu equipo">
      {r
        ? <Llamada r={r} medios={medios} pantalla={pantalla} nombre={nombre} codigo={codigo} onSalir={onSalir} onVista={onVista} onOtra={() => setR(undefined)} />
        : (
          <div className="sala-antes">
            <div className="sala-previa">
              <TuCamara camara={medios.camara} nombre={nombre} />
              <div className="sala-previa-botones">
                <Boton icono="microfono" nombre={medios.micro ? 'Apagar tu micrófono' : 'Encender tu micrófono'} activo={!!medios.micro} onClick={medios.alternarMicro} />
                <Boton icono="camara" nombre={medios.camara ? 'Apagar tu cámara' : 'Encender tu cámara'} activo={!!medios.camara} onClick={medios.alternarCamara} />
              </div>
            </div>
            <div className="sala-puerta">
              <h1>{directa ? 'Reuniendo a tu equipo' : 'Tu equipo te espera'}</h1>
              <ul aria-label="Ya están">{EQUIPO.map((a) => <li key={a.id} title={`${a.nombre}, ${a.puesto}`}><img src={`/equipo/${a.id}.webp`} alt={a.nombre} /></li>)}</ul>
              <p>Tú diriges: pregúntale a quien quieras por su nombre, enséñales tu pantalla o pide que se presenten. Hablan cuando se lo pides.</p>
              <button className="primary" onClick={entrar}>Unirme ahora</button>
              <Enlace codigo={codigo} />
              <p className="muted small">{medios.falla || 'Tu cámara y tu voz no salen de esta computadora. Tu pantalla la ven solo mientras la compartes.'}</p>
              <button className="ghost" onClick={onSalir}>Ahora no</button>
            </div>
          </div>
        )}
    </div>
  )
}

function Llamada({ r, medios, pantalla, nombre, codigo, onSalir, onVista, onOtra }: { r: ReunionEquipo; medios: ReturnType<typeof useMedios>; pantalla: ReturnType<typeof usePantalla>; nombre: string; codigo: string; onSalir(): void; onVista(v: VistaOficina): void; onOtra(): void }) {
  const e = useSyncExternalStore(r.suscribir, r.leer)
  const [chat, setChat] = useState(false)
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const [va, setVa] = useState(0)
  const [hora, setHora] = useState(() => new Date())
  /** Lo que pide alguien, abierto: la reunión espera a que lo mires. */
  const [viendo, setViendo] = useState<IdAgente>()
  const barra = useRef<HTMLSpanElement>(null)
  const fondo = useRef<HTMLDivElement>(null)

  // Los subtítulos van con el audio, y la hora con el reloj.
  useEffect(() => {
    if (!e.habla) return setVa(0)
    const t = setInterval(() => setVa(r.va()), 120)
    return () => clearInterval(t)
  }, [e.habla])
  useEffect(() => { const t = setInterval(() => setHora(new Date()), 10_000); return () => clearInterval(t) }, [])
  // Quien volvió con lo que le pediste levanta la mano.
  useEffect(() => {
    const t = setInterval(() => void api<VistaOficina>('/api/oficina').then((v) => (r.poner(v.informes), onVista(v)), () => {}), 15_000)
    return () => clearInterval(t)
  }, [r])
  // Al colgar, lo hablado se resume para la próxima.
  useEffect(() => { if (e.fase === 'fin') (pantalla.dejar(), guardarActa(r)) }, [e.fase === 'fin'])
  useEffect(() => { void fondo.current?.scrollIntoView({ block: 'nearest' }) }, [e.charla, chat])

  // Tu voz: hablas y ya. En pausa o al terminar, el micrófono no oye.
  useEffect(() => {
    if (!medios.micro || e.fase !== 'dentro') return
    const oido: Oido = oirSeguido(medios.micro, { mudo: () => r.leer().pausa || r.leer().fase !== 'dentro', suena: () => r.leer().suena, alEmpezar: () => r.teOigo(), alTerminar: (t) => r.dijiste(t) })
    const t = setInterval(() => { if (barra.current) barra.current.style.setProperty('--n', String(Math.round(oido.nivel() * 10) / 10)) }, 100)
    return () => { clearInterval(t); oido.parar() }
  }, [medios.micro, e.fase === 'dentro'])

  useEffect(() => {
    const tecla = (x: KeyboardEvent) => {
      if (!(x.ctrlKey || x.metaKey) || x.altKey) return
      if (x.key === 'd') (x.preventDefault(), medios.alternarMicro())
      if (x.key === 'e') (x.preventDefault(), medios.alternarCamara())
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  })

  const alFrente = agente(e.frente)
  const linea = useMemo(() => (e.habla ? subtitulos(e.habla.dice) : []), [e.habla])
  const dice = e.teOye ? 'Te escuchamos…' : e.pensando && !e.habla ? `${agente(e.pensando).nombre} está pensando…` : e.habla ? (linea.find((s) => va <= s.hasta) ?? linea.at(-1))?.texto : e.fase === 'entrando' ? 'Entrando a la reunión…' : ''
  const mandar = () => { if (texto.trim()) (r.dijiste(texto, true), setTexto('')) }
  const suyo = r.informe(e.frente)
  const pide = (id: IdAgente) => r.informe(id)?.pide

  if (e.fase === 'fin') return <Final charla={e.charla} onSalir={onSalir} onOtra={onOtra} onVista={onVista} />

  return (
    <div className={`sala-llamada${chat ? ' con-chat' : ''}`}>
      <header>
        <img src="/icon.svg" alt="" />
        <strong>Reunión diaria del equipo</strong>
        <Enlace codigo={codigo} corto />
        <time>{hora.toLocaleTimeString('es-PE', { hour: 'numeric', minute: '2-digit' })}</time>
      </header>

      <main className="sala-frente" data-suena={e.suena || undefined}>
        {e.fase === 'entrando'
          ? <div className="sala-conecta"><TuCamara camara={medios.camara} nombre={nombre} /></div>
          : <Persona key={e.frente} id={e.frente} habla={e.suena && e.habla?.agente === e.frente} grande />}
        {pantalla.viva && <video ref={pantalla.ver} className="sala-pantalla" muted autoPlay playsInline />}
        {e.fase === 'dentro' && !pantalla.viva && !!e.charla.length && suyo?.dato && <Tarjeta key={`dato-${e.frente}`} dato={suyo.dato} />}
        <span className="sala-nombre">{e.suena && <Suena />}{e.fase === 'entrando' ? nombre || 'Tú' : <>{alFrente.nombre} <small>{alFrente.puesto}</small></>}</span>
        {e.fase === 'dentro' && suyo?.pide && !viendo && <button className="primary sala-accion" onClick={() => (r.pausar(true), setViendo(e.frente))}>{suyo.pide.tipo === 'guion' ? 'Leer el guion' : suyo.pide.boton}</button>}
      </main>

      <ul className="sala-mesa">
        <li className={`tuyo${e.teOye ? ' habla' : ''}${e.tuTurno ? ' toca' : ''}`}>
          <TuCamara camara={medios.camara} nombre={nombre} />
          <span className="sala-nombre">{nombre || 'Tú'}</span>
          <span ref={barra} className={`sala-micro${medios.micro ? '' : ' apagado'}`}><Icono de="microfono" /></span>
        </li>
        {EQUIPO.map((a) => (
          <li key={a.id} className={`${e.estan.includes(a.id) ? '' : 'falta'}${e.frente === a.id && e.fase === 'dentro' ? ' activo' : ''}`}>
            {e.estan.includes(a.id) && (
              <button onClick={() => r.mirar(a.id)} title={`Hablarle a ${a.nombre}: ${a.hace}`}>
                <Persona id={a.id} />
                <span className="sala-nombre">{e.suena && e.habla?.agente === a.id && <Suena />}{a.nombre}</span>
                {e.manos.includes(a.id) && <span className="sala-mano" title={r.informe(a.id)?.novedad ?? 'Necesita algo de ti'}><Icono de="mano" /></span>}
              </button>
            )}
          </li>
        ))}
      </ul>

      {e.tuTurno && e.fase === 'dentro'
        ? (
          <div className="sala-toca">
            <p>{pantalla.viva ? 'Ven tu pantalla. Pregúntales lo que quieras.' : `Te escuchamos. Le hablas a ${alFrente.nombre}, o di otro nombre.`}</p>
            <div>{SUGERENCIAS.map((t) => <button key={t} className="boton" onClick={() => r.dijiste(t, true)}>{t}</button>)}</div>
          </div>
        )
        : <p className={`sala-subtitulo${e.habla && !e.teOye ? '' : ' aviso'}`} aria-live="polite">{dice}</p>}

      {viendo && pide(viendo) && (
        <div className="sala-pide">
          <Pide pide={pide(viendo)!} onVista={(v) => (onVista(v), setViendo(undefined), r.pausar(false))} onError={setError} />
          <button className="ghost" onClick={() => (setViendo(undefined), r.pausar(false))}>Seguir la reunión</button>
        </div>
      )}
      {chat && (
        <aside className="sala-chat" aria-label="Mensajes de la reunión">
          <ol>
            {e.charla.length === 0 && <li className="muted">Lo que digas y lo que te contesten queda aquí.</li>}
            {e.charla.map((c, i) => (
              <li key={i} className={c.de === 'tu' ? 'tuyo' : ''}>
                {c.de !== 'tu' && <b>{agente(c.de).nombre}</b>}
                <p>{c.texto}</p>
                {c.propone && <button className="primary" onClick={() => void api<VistaOficina>('/api/oficina/video', { tema: c.propone!.tema }).then((v) => (onVista(v), r.confirmado(i, 'Ya lo empezaron.')), (x: Error) => setError(x.message))}>Hacer este video</button>}
                {c.abre && <a className="boton" href={c.abre}>Salir de la reunión y abrirlo</a>}
                {c.hecho && <span className="muted small">{c.hecho}</span>}
                {c.notas?.map((n) => <span key={n.id} className="sala-nota"><Icono de="palomita" /> Apuntado: {n.texto}</span>)}
              </li>
            ))}
          </ol>
          <div ref={fondo} />
          <form onSubmit={(x) => (x.preventDefault(), mandar())}>
            <input value={texto} onChange={(x) => setTexto(x.target.value)} maxLength={600} placeholder="Escríbele al equipo" aria-label="Escríbele al equipo" />
            <button className="primary" disabled={!texto.trim()}>Enviar</button>
          </form>
        </aside>
      )}

      <footer>
        <Boton icono="microfono" nombre={medios.micro ? 'Apagar tu micrófono (Ctrl+D)' : 'Encender tu micrófono (Ctrl+D)'} activo={!!medios.micro} onClick={medios.alternarMicro} />
        <Boton icono="camara" nombre={medios.camara ? 'Apagar tu cámara (Ctrl+E)' : 'Encender tu cámara (Ctrl+E)'} activo={!!medios.camara} onClick={medios.alternarCamara} />
        <Boton icono="pantalla" nombre={pantalla.viva ? 'Dejar de compartir tu pantalla' : 'Compartir tu pantalla: la ven cuando les preguntas'} activo={pantalla.viva} neutro onClick={() => void (pantalla.viva ? pantalla.dejar() : pantalla.compartir()).catch((x: Error) => setError(x.message))} />
        <Boton icono="silencio" nombre="Que se callen" onClick={() => r.callar()} />
        <span className="sala-cuenta"><Boton icono="hilo" nombre={chat ? 'Cerrar los mensajes' : 'Ver los mensajes y escribir'} onClick={() => setChat(!chat)} />{!chat && e.charla.some((c) => c.propone) && <i />}</span>
        <Boton icono="telefono" nombre="Salir de la reunión" rojo onClick={() => r.terminar()} />
      </footer>

      <div className="sala-avisos" aria-live="polite">{e.avisos.map((a) => <p key={a.id}>{a.agente && <img src={`/equipo/${a.agente}.webp`} alt="" />}{a.texto}</p>)}</div>
      {(error || medios.falla) && <p className="sala-error" role="alert">{error || medios.falla}</p>}
    </div>
  )
}

/** Al colgar: lo que hace falta de ti, y lo que se habló. */
function Final({ charla, onSalir, onOtra, onVista }: { charla: ReturnType<ReunionEquipo['leer']>['charla']; onSalir(): void; onOtra(): void; onVista(v: VistaOficina): void }) {
  const [v, setV] = useState<VistaOficina>()
  const [error, setError] = useState('')
  useEffect(() => { void api<VistaOficina>('/api/oficina').then((x) => (setV(x), onVista(x)), (e: Error) => setError(e.message)) }, [])
  const piden = v?.informes.filter((i) => i.pide) ?? []
  const hecho = charla.filter((c) => c.hecho)
  const notas = charla.flatMap((c) => c.notas ?? [])
  return (
    <div className="sala-final">
      <h1>Terminó la reunión</h1>
      {hecho.length > 0 && <section><h2>Lo que quedó</h2><ul>{hecho.map((c, i) => <li key={i}>{c.hecho}</li>)}</ul></section>}
      {notas.length > 0 && <section><h2>Lo que apuntaron</h2><ul className="sala-notas">{notas.map((n) => <li key={n.id}>{n.texto} <span className="muted">{agente(n.de).nombre}</span></li>)}</ul></section>}
      {piden.length > 0 && (
        <section>
          <h2>{piden.length === 1 ? 'Una cosa espera por ti' : `${piden.length} cosas esperan por ti`}</h2>
          {piden.map((i) => (
            <div key={i.agente} className="sala-pendiente">
              <img src={`/equipo/${i.agente}.webp`} alt="" />
              <div><b>{agente(i.agente).nombre}</b><Pide pide={i.pide!} onVista={(x) => (setV(x), onVista(x))} onError={setError} /></div>
            </div>
          ))}
        </section>
      )}
      {v && !piden.length && !hecho.length && !notas.length && <p>El equipo sigue trabajando. No necesita nada de ti ahora.</p>}
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="sala-final-botones">
        <button className="primary" onClick={onSalir}>Volver a la oficina</button>
        <button className="boton" onClick={onOtra}>Entrar otra vez</button>
      </div>
    </div>
  )
}
