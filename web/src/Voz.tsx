import { useEffect, useRef, useState } from 'react'
import type { Card, EstadoVoz, ProveedorVoz, VozApi } from '../../shared/types'
import { lineaVoz, MOTORES, motorDe, VOZ_AUTOMATICA } from '../../shared/voz'
import { api } from './api'
import { Picker } from './Composer'
import { ElegirVoz, itemsDeVoz, type Musica } from './ElegirVoz'
import { Logo } from './Logos'
import { claveEscrita } from './Respaldo'

/**
 * La voz en la interfaz (`server/voz/`): conectar la cuenta de Google para AI Studio y poner las llaves de Fish Audio y
 * ElevenLabs (Opciones → Voz e imágenes → Google AI Studio) y, en el compositor de un video, elegir entre mandar tu voz o que el agente la genere con
 * una de ellas. Lo elegido va en la línea `Voz:` del primer mensaje (`lineaVoz`, `shared/voz.ts`).
 *
 * Las voces de JARVIS (Voices Cloning, el proveedor socio) usan la clave personal de la cuenta de JARVIS: sus voces se
 * eligen en el menú «Voz» (`ElegirVoz.tsx`), y en Opciones «Abrir sus funciones…» abre su ventana para lo demás
 * (`embed.js`, un iframe suyo encima de JARVIS) con el pase que pide el servidor; la voz que eliges o clonas ahí queda
 * en el menú (`vc:<id>`).
 */

/** El script de su ventana. Solo se carga al abrirla. */
const EMBED = 'https://www.voicescloning.art/embed.js'

/** Lo que devuelve su ventana (`embed.js`): la voz elegida, o lo que hizo una de «Otras funciones». */
interface VozElegida {
  voice_id: string
  name?: string
  provider?: string
}
interface ResultadoVc {
  kind: 'clone' | 'dialogue' | 'studio' | 'transcribe'
  voice_id?: string
  name?: string
}
interface VoiceWidget {
  open(o: { token: string; view?: 'menu' | 'voices' | 'functions'; language?: string; title?: string; onSelectVoice?(v: VozElegida): void; onResult?(r: ResultadoVc): void; onClose?(): void }): void
}
declare global {
  interface Window {
    VoiceWidget?: VoiceWidget
  }
}

let cargandoWidget: Promise<VoiceWidget> | undefined
function widget(): Promise<VoiceWidget> {
  if (window.VoiceWidget) return Promise.resolve(window.VoiceWidget)
  cargandoWidget ??= new Promise<VoiceWidget>((ok, mal) => {
    const s = document.createElement('script')
    s.src = EMBED
    s.async = true
    s.onload = () => (window.VoiceWidget ? ok(window.VoiceWidget) : mal(new Error('La ventana de voces de JARVIS no cargó.')))
    s.onerror = () => {
      cargandoWidget = undefined
      s.remove()
      mal(new Error('No se pudo abrir la ventana de voces de JARVIS: revisa tu internet.'))
    }
    document.head.append(s)
  })
  return cargandoWidget
}

/** La opción del menú que abre la ventana de Voices Cloning, que no es ninguna voz. */
const ABRIR_VC = ' voices-cloning'

/** El estado de la voz. Mientras esperas en Edge (o Chrome), se vuelve a preguntar cada 2 s. */
/** Donde se saca la llave de Gemini: AI Studio, en el navegador de siempre de cada quien. */
const LLAVES_GOOGLE = 'https://aistudio.google.com/apikey'

export function useVoz() {
  const [estado, setEstado] = useState<EstadoVoz>()
  const [error, setError] = useState<string>()
  const recibir = (p: Promise<EstadoVoz>) => p.then((e) => (setEstado(e), setError(undefined)), (e: Error) => setError(e.message))
  useEffect(() => void recibir(api('/api/voz')), [])
  useEffect(() => {
    if (!estado?.conectando && !estado?.esperandoLlave) return
    const t = setInterval(() => void recibir(api('/api/voz')), 2000)
    return () => clearInterval(t)
  }, [estado?.conectando, estado?.esperandoLlave])
  /** Lo de Fish Audio y ElevenLabs: devuelve la promesa y falla si falla, para que su fila diga por qué. */
  const aProveedor = (p: Promise<EstadoVoz>) => p.then((e) => void setEstado(e))
  const [errorVc, setErrorVc] = useState('')
  /**
   * Abre la ventana de Voices Cloning y da la voz que eliges en ella (`vc:<id>`), o la que clonas; nada si la cierras sin
   * elegir. La guarda antes para el menú, así ya sale con su nombre.
   */
  const abrirVc = async (view: 'voices' | 'menu' = 'voices'): Promise<string | undefined> => {
    setErrorVc('')
    try {
      const [{ token }, w] = await Promise.all([api<{ token: string }>('/api/voz/vc/sesion', {}), widget()])
      return await new Promise<string | undefined>((ok) => {
        const guardarla = (voz: VozElegida, clonada: boolean) =>
          api<EstadoVoz>('/api/voz/vc/elegida', { voz, clonada }).then(
            (e) => (setEstado(e), ok(`vc:${voz.voice_id}`)),
            (x: Error) => (setErrorVc(x.message), ok(undefined))
          )
        w.open({
          token,
          view,
          language: 'es',
          title: 'Voces de JARVIS',
          onSelectVoice: (v) => void guardarla(v, false),
          onResult: (r) => void (r.kind === 'clone' && r.voice_id ? guardarla({ voice_id: r.voice_id, name: r.name }, true) : undefined),
          onClose: () => ok(undefined)
        })
      })
    } catch (x) {
      setErrorVc(x instanceof Error ? x.message : String(x))
      return undefined
    }
  }
  return {
    estado,
    error: error ?? estado?.error,
    abrirVc,
    errorVc,
    quitarVc: (id: string) => aProveedor(api('/api/voz/vc/quitar', { id })),
    releerVc: () => aProveedor(api('/api/voz/vc', {})),
    claveJARVIS: async (clave: string) => {
      await api('/api/licencia/clave', { clave })
      claveEscrita()
      await aProveedor(api('/api/voz/vc', {}))
    },
    conectar: () => void recibir(api('/api/voz/conectar', {})),
    /** Conectar Google en un clic: abre AI Studio en tu navegador de siempre y espera a que copies tu llave. */
    conectarGoogle: () => {
      window.open(LLAVES_GOOGLE, '_blank', 'noreferrer')
      void recibir(api('/api/voz/google/esperar', {}))
    },
    pararGoogle: () => void recibir(api('/api/voz/google/parar', {})),
    /** Deja de esperar a que entres con Google y cierra esa ventana. */
    cancelar: () => void recibir(api('/api/voz/cancelar', {})),
    // Devuelve la promesa, y falla si falla, para el aviso de Google Flow; el error queda también aquí.
    desconectar: () =>
      api<EstadoVoz>('/api/voz/desconectar', {}).then(
        (e) => void (setEstado(e), setError(undefined)),
        (x: Error) => {
          setError(x.message)
          throw x
        }
      ),
    llave: (p: ProveedorVoz, llave: string | null) => aProveedor(api(`/api/voz/${p}/llave`, { llave })),
    releer: (p: ProveedorVoz) => aProveedor(api(`/api/voz/${p}/voces`, {})),
    /** Clona tu voz y devuelve el estado nuevo, con ella entre las tuyas. */
    clonar: async (p: ProveedorVoz, nombre: string, audio: File): Promise<EstadoVoz> => {
      const q = new URLSearchParams({ nombre, archivo: audio.name })
      const r = await fetch(`/api/voz/${p}/clonar?${q}`, { method: 'POST', headers: { 'content-type': audio.type || 'audio/wav' }, body: audio })
      const datos = await r.json().catch(() => ({ error: `El servidor respondió ${r.status}` }))
      if (!r.ok) throw new Error(datos.error ?? `El servidor respondió ${r.status}`)
      setEstado(datos)
      return datos
    },
    /** Una voz hallada buscando en la biblioteca de Fish Audio: queda en el menú con su nombre. */
    elegirDeBiblioteca: (p: ProveedorVoz, v: VozApi) => aProveedor(api(`/api/voz/${p}/elegir`, { voz: v })),
    /** Una voz del catálogo de Voices Cloning elegida en el menú: queda entre las suyas, con su muestra. */
    elegirVc: (v: VozApi) => aProveedor(api('/api/voz/vc/elegida', { voz: { voice_id: v.id, name: v.nombre, provider: v.de, descripcion: v.descripcion, muestra: v.muestra } })),
    /** Clona tu voz en Voices Cloning con su API (sin su ventana) y devuelve el estado nuevo, con ella primero. */
    clonarVc: async (nombre: string, audio: File): Promise<EstadoVoz> => {
      const q = new URLSearchParams({ nombre, archivo: audio.name })
      const r = await fetch(`/api/voz/vc/clonar?${q}`, { method: 'POST', headers: { 'content-type': audio.type || 'audio/webm' }, body: audio })
      const datos = await r.json().catch(() => ({ error: `El servidor respondió ${r.status}` }))
      if (!r.ok) throw new Error(datos.error ?? `El servidor respondió ${r.status}`)
      setEstado(datos)
      return datos
    },
    /** Quita una voz tuya guardada en esta computadora (`tuya-…`), con su grabación. */
    quitarTuya: (p: ProveedorVoz, id: string) => aProveedor(api(`/api/voz/${p}/quitar`, { id }))
  }
}

export type UsoVoz = ReturnType<typeof useVoz>

const PROVEEDORES: ProveedorVoz[] = ['gemini', 'fish', 'elevenlabs', 'vibi', 'groq']

/**
 * ¿Se puede generar con esta voz? La de AI Studio, con la cuenta; la de Fish Audio o ElevenLabs, con su llave; la de
 * Voices Cloning, si JARVIS la ofrece aquí.
 */
export function vozPosible(e: EstadoVoz | undefined, voz: string): boolean {
  if (!voz || !e || voz === ABRIR_VC) return false
  const { motor } = motorDe(voz)
  return motor === 'ai-studio' ? !!e.cuenta : motor === 'vc' ? !!e.vc?.disponible : !!e.motores?.[motor]?.llave
}

/** El nombre con que se ve una voz: el de AI Studio tal cual; el de los demás, el de su biblioteca (o el que elegiste). */
export function nombreDeVoz(e: EstadoVoz | undefined, voz: string): string {
  const { motor, id } = motorDe(voz)
  if (motor === 'ai-studio') return voz
  if (voz === VOZ_AUTOMATICA) return 'Automática'
  return (motor === 'vc' ? e?.vc?.voces : e?.motores?.[motor]?.voces)?.find((v) => v.id === id)?.nombre ?? id
}

/** «9,878 créditos», los que te quedan de Voices Cloning. */
const creditosVc = (e: EstadoVoz | undefined) => (typeof e?.vc?.creditos === 'number' ? `${e.vc.creditos.toLocaleString('es-MX')} créditos` : '')

/** «Fola · AI Studio», «Mi voz · Fish Audio». */
const etiqueta = (e: EstadoVoz | undefined, voz: string) => {
  const { motor } = motorDe(voz)
  return `${nombreDeVoz(e, voz)} · ${motor === 'ai-studio' ? 'AI Studio' : MOTORES[motor]}`
}

/**
 * El menú «Voz» del compositor de un video: mandarla tú (o la que hace el estilo, `propia`) o una voz de AI Studio,
 * Fish Audio o ElevenLabs. Sin cuenta de Google, ofrece conectarla. `valor`: la voz elegida, vacía si la mandas tú.
 * `musica`: el interruptor de la música de fondo, solo si el estilo la sabe poner (`card.musica`).
 */
export function SelectorVoz({ card, voz, valor, musica, onCambio }: { card: Card; voz: UsoVoz; valor: string; musica?: Musica; onCambio(voz: string): void }) {
  if (card.voz === false) return null
  const e = voz.estado
  const propia = card.voz?.propia ?? 'La mando yo'
  const posible = vozPosible(e, valor)
  const label = e?.conectando ? `Voz: entra con Google en ${e.navegador}…` : voz.errorVc ? `Voz: ${voz.errorVc}` : posible ? `Voz: ${etiqueta(e, valor)}` : `Voz: ${propia.toLowerCase()}`
  const conMusica = card.musica ? musica : undefined
  return <ElegirVoz voz={voz} etiqueta={conMusica?.encendida ? `${label} · con música` : label} valor={posible ? valor : ''} propia={propia} deshabilitado={!e || e.conectando} musica={conMusica} onCambio={onCambio} />
}

/** La última voz que se eligió para generar desde un hilo ya empezado. */
const ULTIMA = 'voz-hilo'

/**
 * En la etapa que espera tu voz (`Etapas.tsx`): en vez de grabarla, que el agente la genere con una voz de AI Studio,
 * Fish Audio o ElevenLabs. Sin ninguna conectada, ofrece conectar Google ahí mismo. `onGenerar` recibe el mensaje para
 * el agente, con la línea `Voz:`.
 */
export function GenerarVoz({ onGenerar }: { onGenerar(texto: string): Promise<void> }) {
  const voz = useVoz()
  const e = voz.estado
  const [elegida, setElegida] = useState(() => localStorage.getItem(ULTIMA) ?? '')
  const [mandando, setMandando] = useState(false)
  if (!e) return null
  const conApi = [...PROVEEDORES, 'local' as const].some((p) => e.motores?.[p]?.llave && e.motores[p].voces.length) || !!e.vc?.disponible
  // La guardada solo vale si se puede usar; si no, la primera que haya.
  const primera = itemsDeVoz(e)[0]?.valor ?? ''
  const valor = vozPosible(e, elegida) ? elegida : primera
  if (!e.cuenta && !conApi)
    return (
      <div className="generar-voz">
        <span>O que la genere el agente con una voz de AI Studio, gratis con tu cuenta de Google (o con Fish Audio o ElevenLabs, en Opciones → Voz e imágenes → Google AI Studio).</span>
        <button className="ghost small" disabled={e.conectando} onClick={voz.conectar}>
          {e.conectando ? `Entra con Google en la ventana de ${e.navegador}…` : 'Conectar con Google'}
        </button>
        {voz.error && !e.conectando && <span className="bad small">{voz.error}</span>}
      </div>
    )
  return (
    <div className="generar-voz">
      <span>O que la genere el agente con una de estas voces:</span>
      <ElegirVoz voz={voz} etiqueta={valor ? `Voz: ${etiqueta(e, valor)}` : 'Voz'} valor={valor} onCambio={(x) => (localStorage.setItem(ULTIMA, x), setElegida(x))} />
      {voz.errorVc && <span className="bad small">{voz.errorVc}</span>}
      <button
        className="primary small"
        disabled={!valor || mandando}
        onClick={() => {
          setMandando(true)
          void onGenerar(`No la voy a grabar: genérala tú.\n\n${lineaVoz({}, valor, nombreDeVoz(e, valor))}`).finally(() => setMandando(false))
        }}
      >
        {mandando ? 'Pidiéndola…' : 'Generar la voz'}
      </button>
    </div>
  )
}

/**
 * Opciones → Voz e imágenes → Google AI Studio: la cuenta de Google con que JARVIS genera las voces en AI Studio y las llaves de Fish Audio y
 * ElevenLabs. `voz` es el de Opciones, que comparte con Google Flow.
 */
export function VozOpciones({ voz, vista }: { voz: UsoVoz; vista: 'google' | 'jarvis' | 'externos' }) {
  const e = voz.estado
  if (vista === 'jarvis') return <VoicesCloningOpciones voz={voz} />
  if (vista === 'externos') return <>{PROVEEDORES.filter((p) => p !== 'gemini').map(p => <ProveedorOpciones key={p} p={p} voz={voz} />)}</>
  return (
    <>
      {/* Lo fácil primero: un clic, se abre Google en tu navegador de siempre y JARVIS se conecta solo al copiar la llave. */}
      {e?.motores?.gemini?.llave ? <ProveedorOpciones p="gemini" voz={voz} /> : <ConectarGoogle voz={voz} />}
      <details className="item voz-otra">
        <summary>Otra forma: entrar con la ventana de JARVIS</summary>
      <div className="item">
        <div className="fila">
          <Logo de="gemini" />
          <div className="fila-nombre">
            <strong>Google AI Studio con tu sesión</strong>
            <span>
              {e?.cuenta
                ? `Gemini 3.8 Flash TTS · ${e.voces.length} voces en el menú Voz${e.enFila ? ` · generando ${e.enFila}` : ''}`
                : 'Gemini 3.8 Flash TTS · Elige sus voces en el menú Voz de un video.'}
            </span>
          </div>
          {e?.conectando ? (
            <span className="acciones">
              <span className="estado moviendo">Entra con Google en la ventana de {e.navegador}…</span>
              <button className="ghost" onClick={voz.cancelar}>Cancelar</button>
            </span>
          ) : e?.cuenta ? (
            <Picker
              className="acciones"
              label={<span className="estado">{e.cuenta}</span>}
              value=""
              groups={[{ label: 'Cuenta', options: [{ value: 'conectar', label: 'Volver a conectar' }, { value: 'desconectar', label: 'Desconectar' }] }]}
              onChange={(q) => (q === 'desconectar' ? void voz.desconectar().catch(() => {}) : voz.conectar())}
            />
          ) : (
            e && (
              <button className="primary" onClick={voz.conectar}>
                Conectar con Google
              </button>
            )
          )}
        </div>
        {e?.conectando && (
          <ol className="voz-pasos fila-extra">
            <li>Se abrió <b>una ventana nueva de {e.navegador}</b>, aparte de la tuya de siempre: es la de JARVIS (Google no deja entrar dentro de una app).</li>
            <li>En <b>esa ventana</b> escribe el correo y la contraseña de la cuenta de Google que quieres usar. No copies el enlace a otro navegador: ahí no sirve.</li>
            <li>Si AI Studio te da la bienvenida o te pide aceptar sus términos, acéptalos.</li>
            <li>No la cierres: se cierra sola cuando JARVIS ya tiene tu cuenta.</li>
            <li>¿Se queda cargando? Pulsa <b>Cancelar</b> y usa arriba <b>«Sacar y pegar mi llave»</b>: es más fácil y se hace en tu navegador de siempre.</li>
          </ol>
        )}
        {voz.error && !e?.conectando && !e?.esperandoLlave && <p className="bad small fila-extra">{voz.error}</p>}
      </div>
      </details>
    </>
  )
}

/**
 * Voices Cloning en Opciones → Voz e imágenes → Google AI Studio, si JARVIS te la ofrece: tus créditos, abrir su ventana entera (voces, clonar tu voz,
 * diálogo, texto largo, transcribir) y quitar del menú una voz que ya no usas.
 */
function VoicesCloningOpciones({ voz }: { voz: UsoVoz }) {
  const vc = voz.estado?.vc
  const [ocupado, setOcupado] = useState('')
  const [error, setError] = useState('')
  const [pegando, setPegando] = useState(false)
  const [clave, setClave] = useState('')
  const hacer = (que: string, p: Promise<unknown>) => {
    setOcupado(que)
    setError('')
    return p.then(() => true, (x: Error) => (setError(x.message), false)).finally(() => setOcupado(''))
  }
  const disponibles = typeof vc?.creditos === 'number' ? Math.max(0, vc.creditos) : undefined
  const usados = typeof vc?.usados === 'number' ? Math.max(0, vc.usados) : undefined
  const total = disponibles !== undefined && usados !== undefined ? disponibles + usados : undefined
  const consumo = total ? (usados! / total) * 100 : 0
  return (
    <div className="item" id="voces-de-jarvis">
      <div className="fila">
        <Logo de="jarvis" nombre="JARVIS" />
        <div className="fila-nombre">
          <strong>Voces de JARVIS</strong>
          <span>
            {vc?.estado === 'suspended' ? 'Tu usuario está suspendido. ' : ''}
            {vc?.disponible ? `${vc.voces.length} ${vc.voces.length === 1 ? 'voz' : 'voces'} en el menú Voz` : 'Voces listas y la tuya clonada, con créditos de JARVIS.'}
          </span>
        </div>
        {vc?.disponible ? (
          <Picker
            className="acciones"
            label={<span className="estado">{ocupado || 'JARVIS'}</span>}
            value=""
            disabled={!!ocupado}
            groups={[
              { label: 'Voces de JARVIS', options: [{ value: 'abrir', label: 'Abrir sus funciones (diálogo, texto largo, transcribir)…' }, { value: 'releer', label: 'Volver a leer tus créditos' }, { value: 'clave', label: 'Cambiar clave de JARVIS' }] },
              ...(vc.voces.length ? [{ label: 'Quitar del menú', options: vc.voces.map((v) => ({ value: `quitar:${v.id}`, label: v.nombre })) }] : [])
            ]}
            onChange={(q) => {
              if (q === 'abrir') void voz.abrirVc('menu')
              if (q === 'releer') hacer('Leyendo…', voz.releerVc())
              if (q === 'clave') setPegando(true)
              if (q.startsWith('quitar:')) hacer('Quitando…', voz.quitarVc(q.slice(7)))
            }}
          />
        ) : <button className="primary" disabled={!voz.estado || !!ocupado} onClick={() => setPegando(true)}>Añadir clave de JARVIS</button>}
      </div>
      {disponibles !== undefined && (
        <div className="fila-extra creditos-jarvis">
          <div className="limite-nombre">
            <span>Créditos disponibles</span>
            <strong>{disponibles.toLocaleString('es-MX')}</strong>
          </div>
          {total !== undefined && (
            <>
              <div className={`limite-barra${consumo >= 90 || total === 0 ? ' lleno' : consumo >= 70 ? ' alto' : ''}`} role="meter" aria-label="Créditos de JARVIS usados" aria-valuenow={usados} aria-valuemin={0} aria-valuemax={total || 1} aria-valuetext={`${usados!.toLocaleString('es-MX')} usados; ${disponibles.toLocaleString('es-MX')} disponibles`}>
                <span style={{ width: `${consumo}%` }} />
              </div>
              <div className="limite-nombre muted">
                <span>{usados!.toLocaleString('es-MX')} créditos usados</span>
                {total > 0 && <span>{Math.round(consumo)} % usado</span>}
              </div>
            </>
          )}
          {typeof vc?.hoy === 'number' && vc.hoy > 0 && <span className="muted">{vc.hoy.toLocaleString('es-MX')} usados hoy</span>}        </div>
      )}
      <p className="muted small fila-extra">Las eliges en el menú Voz, en su pestaña, o clonas la tuya grabándola ahí. Usa tu clave personal de JARVIS, la que te llegó por correo. Si ya la pusiste en Apoyo, se conecta sola. Los créditos se ganan en la rifa de la comunidad o te los da el creador de JARVIS; ya no se dan cada mes.</p>
      {pegando && (
        <form className="fila-extra" onSubmit={(ev) => {
          ev.preventDefault()
          if (clave.trim()) void hacer('Conectando…', voz.claveJARVIS(clave)).then((ok) => ok && (setPegando(false), setClave('')))
        }}>
          <div className="opcion-fila">
            <input type="password" autoFocus aria-label="Clave personal de JARVIS" placeholder="JARVIS-…" value={clave} onChange={(ev) => setClave(ev.target.value)} autoComplete="off" />
            <button className="primary" disabled={!!ocupado || !clave.trim()}>{ocupado || 'Conectar JARVIS'}</button>
            <button type="button" className="ghost" disabled={!!ocupado} onClick={() => (setPegando(false), setClave(''))}>Cancelar</button>
          </div>
          <p className="muted small">Es la misma clave de tu cuenta y apoyo en JARVIS. Al conectarla, también se usará en Apoyo y Comunidad.</p>
        </form>
      )}
      {!vc?.disponible && !pegando && <button className="ghost small fila-extra" disabled={!!ocupado} onClick={() => void hacer('Leyendo…', voz.releerVc())}>{ocupado || 'Volver a leer tus créditos'}</button>}
      {(error || voz.errorVc || vc?.error) && <p className="bad small fila-extra">{error || voz.errorVc || vc?.error}</p>}
    </div>
  )
}

/** Lo que dice cada proveedor en Opciones: para qué, qué cuesta y dónde se saca la llave. */
const DE: Record<ProveedorVoz, { para: string; llaves: string; ayuda: string }> = {
  local: { para: 'Las voces que trae JARVIS: gratis y sin cuentas.', llaves: '', ayuda: '' },
  gemini: {
    para: 'Las 30 voces de Google (las mismas de AI Studio) con una llave gratis de tu cuenta. Es lo más fácil: sin ventanas aparte.',
    llaves: 'https://aistudio.google.com/apikey',
    ayuda: 'Pulsa «Sacar mi llave»: se abre AI Studio en tu navegador de siempre, donde ya está tu cuenta de Google. Pulsa «Create API key» (o «Crear clave de API»), cópiala y pégala aquí.'
  },
  fish: {
    para: 'Voces naturales en español y la tuya clonada. Gratis hasta el 30 de noviembre de 2026; después, unos 10 centavos de dólar por 6 minutos de voz.',
    llaves: 'https://fish.audio/app/api-keys/',
    ayuda: 'Crea una cuenta gratis en fish.audio (sin tarjeta) y una llave en «API Keys». Mientras sea gratis, Fish puede usar lo que generes para mejorar su modelo.'
  },
  elevenlabs: {
    para: 'Voces muy expresivas y la tuya clonada (clonar pide su plan de pago). Gasta los créditos de tu plan: el gratis da 10.000 letras al mes.',
    llaves: 'https://elevenlabs.io/app/settings/api-keys',
    ayuda: 'En elevenlabs.io, crea una llave en «API Keys» con permiso para Text to Speech y Voices.'
  },
  vibi: {
    para: 'Voces de ElevenLabs, MiniMax y CapCut con los créditos de tu cuenta de Vibi. No clona voces desde JARVIS.',
    llaves: 'https://vibi.pro/docs/api-keys/get-api-key',
    ayuda: 'Entra a tu cuenta de Vibi y copia la llave de API que sale en su documentación.'
  },
  groq: {
    para: 'Voces Orpheus en inglés, con la cuota gratis de la API de Groq. No clona voces.',
    llaves: 'https://console.groq.com/keys',
    ayuda: 'Crea una llave en Groq Console. Orpheus, el modelo de esta voz, está hecho para inglés.'
  }
}

/**
 * Conectar Google en un clic, como Claude o ChatGPT: se abre AI Studio en tu navegador de siempre (donde ya está tu
 * cuenta), pulsas «Create API key» y «Copy», y JARVIS se conecta solo. El enlace también se puede copiar para abrirlo en
 * el navegador que quieras.
 */
function ConectarGoogle({ voz }: { voz: UsoVoz }) {
  const e = voz.estado
  const [copiado, setCopiado] = useState(false)
  const copiar = () => void navigator.clipboard.writeText(LLAVES_GOOGLE).then(() => (setCopiado(true), setTimeout(() => setCopiado(false), 2000)), () => {})
  return (
    <div className="item">
      <div className="fila">
        <Logo de="gemini" />
        <div className="fila-nombre">
          <strong>Google · voces de Gemini</strong>
          <span>{e?.esperandoLlave ? 'Esperando tu llave… termina en tu navegador.' : 'Las 30 voces de Google, gratis con tu cuenta. Un clic y se conecta en tu navegador de siempre.'}</span>
        </div>
        {e?.esperandoLlave ? (
          <span className="acciones">
            <span className="estado moviendo">Esperando…</span>
            <button className="ghost" onClick={voz.pararGoogle}>Cancelar</button>
          </span>
        ) : (
          e && <button className="primary" onClick={voz.conectarGoogle}>Conectar con Google</button>
        )}
      </div>
      {e?.esperandoLlave && (
        <ol className="voz-pasos fila-extra">
          <li>Se abrió Google AI Studio en tu navegador, con tu cuenta. ¿Prefieres otro navegador? <button className="link" onClick={copiar}>{copiado ? '¡Enlace copiado!' : 'Copiar el enlace'}</button> y ábrelo ahí.</li>
          <li>Pulsa <b>«Create API key»</b> (o «Crear clave de API»). La primera vez, acepta los términos.</li>
          <li>Pulsa <b>«Copy»</b> en la llave. Listo: JARVIS la toma sola y se conecta. No hace falta pegar nada.</li>
        </ol>
      )}
      {voz.error && !e?.esperandoLlave && !e?.conectando && <p className="bad small fila-extra">{voz.error}</p>}
    </div>
  )
}

/** Fish Audio, ElevenLabs, Vibi o Groq en Opciones → Voz e imágenes → Google AI Studio: poner la llave (se prueba antes de guardarla), clonar tu voz y releer sus voces. */
function ProveedorOpciones({ p, voz }: { p: ProveedorVoz; voz: UsoVoz }) {
  const m = voz.estado?.motores?.[p]
  const de = DE[p]
  const [pegando, setPegando] = useState(false)
  const [llave, setLlave] = useState('')
  const [clonando, setClonando] = useState(false)
  const [nombre, setNombre] = useState('Mi voz')
  const [ocupado, setOcupado] = useState('')
  const [error, setError] = useState('')
  const archivo = useRef<HTMLInputElement>(null)

  const hacer = (que: string, promesa: Promise<unknown>) => {
    setOcupado(que)
    setError('')
    return promesa.then(
      () => true,
      (x: Error) => (setError(x.message), false)
    ).finally(() => setOcupado(''))
  }
  const tuyas = m?.voces.filter((v) => v.propia).length ?? 0
  // Con el plan gratis (ElevenLabs), qué no deja: las de su biblioteca y clonar; y cuántas letras del mes quedan.
  const dePago = m?.voces.filter((v) => v.bloqueo).length ?? 0
  const plan = m?.plan?.gratis
    ? [
        'plan gratis',
        m.plan.letras && `te quedan ${Math.max(0, m.plan.letras.limite - m.plan.letras.usadas).toLocaleString('es-MX')} de ${m.plan.letras.limite.toLocaleString('es-MX')} letras este mes`,
        dePago && `${dePago} piden plan de pago`,
        !m.plan.clonar && 'clonar pide plan de pago'
      ].filter(Boolean)
    : []

  return (
    <div className="item">
      <div className="fila">
        <Logo de={p} nombre={MOTORES[p]} />
        <div className="fila-nombre">
          <strong>{MOTORES[p]}</strong>
          <span>{m?.llave ? `${m.voces.length} voces en el menú Voz${tuyas ? `, ${tuyas === 1 ? 'una tuya' : `${tuyas} tuyas`}` : ''}` : de.para}</span>
          {plan.length > 0 && <span className="falta">{plan.join(' · ')}</span>}
        </div>
        {!voz.estado ? null : m?.llave ? (
          <Picker
            className="acciones"
            label={<span className="estado mono">{ocupado || `…${m.llave}`}</span>}
            value=""
            disabled={!!ocupado}
            groups={[
              {
                label: MOTORES[p],
                options: [
                  ...(p === 'fish' || p === 'elevenlabs' ? [{ value: 'clonar', label: 'Clonar tu voz…' }] : []),
                  { value: 'releer', label: 'Volver a leer sus voces' },
                  { value: 'cambiar', label: 'Cambiar de llave' },
                  { value: 'ver', label: 'Ver tus llaves ↗' },
                  { value: 'quitar', label: 'Quitar' }
                ]
              }
            ]}
            onChange={(q) => {
              if (q === 'clonar') setClonando(true)
              if (q === 'releer') void hacer('Leyendo…', voz.releer(p))
              if (q === 'cambiar') setPegando(true)
              if (q === 'ver') window.open(de.llaves, '_blank', 'noreferrer')
              if (q === 'quitar') void hacer('Quitando…', voz.llave(p, null))
            }}
          />
        ) : (
          !pegando && (
            <button className="primary" onClick={() => (p === 'gemini' && window.open(de.llaves, '_blank', 'noreferrer'), setPegando(true))}>
              {p === 'gemini' ? 'Sacar y pegar mi llave' : 'Añadir llave'}
            </button>
          )
        )}
      </div>
      {pegando && (
        <form
          className="fila-extra"
          onSubmit={(ev) => {
            ev.preventDefault()
            if (llave.trim()) void hacer('Probando…', voz.llave(p, llave)).then((ok) => ok && (setPegando(false), setLlave('')))
          }}
        >
          <div className="opcion-fila">
            <input type="password" autoFocus placeholder="Pega tu llave" value={llave} onChange={(ev) => setLlave(ev.target.value)} autoComplete="off" />
            <button className="primary" disabled={!!ocupado || !llave.trim()}>
              {ocupado || 'Guardar'}
            </button>
            <button type="button" className="ghost" onClick={() => (setPegando(false), setLlave(''))}>
              Cancelar
            </button>
          </div>
          <p className="muted small">
            {de.ayuda}{' '}
            <a href={de.llaves} target="_blank" rel="noreferrer">
              Sacar la llave ↗
            </a>{' '}
            Se guarda en tu usuario de esta computadora, no en la app.
          </p>
        </form>
      )}
      {clonando && (
        <form
          className="fila-extra"
          onSubmit={(ev) => {
            ev.preventDefault()
            const f = archivo.current?.files?.[0]
            if (f && nombre.trim()) void hacer('Clonando…', voz.clonar(p, nombre.trim(), f)).then((ok) => ok && setClonando(false))
          }}
        >
          <div className="opcion-fila">
            <input placeholder="Cómo se llama" value={nombre} onChange={(ev) => setNombre(ev.target.value)} />
            <input ref={archivo} type="file" accept="audio/*,.m4a,.opus" />
            <button className="primary" disabled={!!ocupado || !nombre.trim()}>
              {ocupado || 'Clonar'}
            </button>
            <button type="button" className="ghost" onClick={() => setClonando(false)}>
              Cancelar
            </button>
          </div>
          <p className="muted small">Una grabación tuya hablando, de 30 s a un minuto, sin música ni ruido de fondo. La voz queda en tu cuenta de {MOTORES[p]}, privada, y sale en el menú Voz.</p>
        </form>
      )}
      {(error || (m?.error && !ocupado)) && <p className="bad small fila-extra">{error || m?.error}</p>}
    </div>
  )
}
