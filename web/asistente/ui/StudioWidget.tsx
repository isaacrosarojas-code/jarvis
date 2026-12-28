import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { BRIDGE_HTTP_URL } from '../config'
import { screenLive, startScreenShare, stopScreenShare } from '../lib/screen'
import { nombreUsuario, releerTrato } from '../lib/trato'
import { useNombreAsistente } from '../lib/useAsistente'
import { introElegida } from '../intros'
import { useEstilo } from '../estilos'
import { saliendoPor } from '../lib/bridge'

/**
 * El panel de la esquina del asistente: abrir JARVIS Studio (`/estudio.html`: agentes, estilos, anuncios, imágenes,
 * redes), con qué cerebro piensa y lo que puede hacer (Internet, manos, ojos, publicar). JARVIS Studio se abre en una
 * capa encima de JARVIS solo cuando se pide (botón, voz con `ui_studio` o un aviso del estudio) y «VOLVER A JARVIS» la
 * cierra; se queda cargado detrás para volver al instante.
 */

const ES_WINDOWS = /windows/i.test(navigator.userAgent)
/** Las secciones de JARVIS Studio que JARVIS abre por voz (`ui_studio`). */
const RUTAS: Record<string, string> = { equipo: '#/equipo', reunion: '#/equipo/reunion/ya', antesala: '#/equipo/reunion', hoy: '#/hoy', referencias: '#/referencias', redes: '#/redes', videos: '#/mis-videos', estilos: '#/estilos', imagenes: '#/imagenes', seguimiento: '#/seguimiento', opciones: '#/opciones' }


type Modo = { cerebro: 'claude' | 'local'; local: { encendido: boolean; modelo: string; descargado: boolean; motor?: string } }
type Permisos = {
  internet: boolean
  superpoderes: boolean
  control_pc: boolean
  publicaciones: boolean
  programacion: boolean
  edicion_video: boolean
  multimodal: boolean
  ventas: boolean
  trading_simulado: boolean
}

const ACCESOS: Array<[keyof Permisos, string, string]> = [
  ['internet', 'INTERNET', 'Buscar, leer páginas y permitir proveedores externos.'],
  ['superpoderes', 'SUPERPODERES', 'Interruptor maestro para ejecutar acciones en la laptop.'],
  ['control_pc', 'CONTROL DEL PC', 'Pantalla, ratón, teclado, programas y controles multimedia.'],
  ['publicaciones', 'PUBLICAR / ENVIAR', 'Autoriza publicaciones explícitas; nunca se hacen solas.'],
]

const ESPECIALIDADES: Array<[keyof Permisos, string, string]> = [
  ['programacion', 'PROGRAMACIÓN + CIBERSEGURIDAD', 'Código multilenguaje y seguridad defensiva en taller protegido.'],
  ['edicion_video', 'EDICIÓN DE VIDEO', 'Capas, animación, texto, transiciones, color, audio y exportación.'],
  ['multimodal', 'OJOS + AUDIOVISUAL', 'Leer pantalla, imágenes y voz con modelos locales.'],
  ['ventas', 'VENTAS', 'Oferta, copy, anuncios, embudos y seguimiento ético.'],
  ['trading_simulado', 'TRADING SIMULADO', 'Análisis, riesgo y backtesting; no opera dinero real.'],
]

export function StudioWidget() {
  const asistente = useNombreAsistente()
  const phase = useStore((s) => s.phase)
  // Interruptor de cerebro: Claude o Local (modelo en la laptop, sin Claude)
  const [modo, setModo] = useState<Modo | null>(null)
  const [permisos, setPermisos] = useState<Permisos | null>(null)
  const [permisosAbiertos, setPermisosAbiertos] = useState(false)
  const [permisoError, setPermisoError] = useState('')
  const [pantallaCompartida, setPantallaCompartida] = useState(false)
  const modoInicial = useRef<string | null>(null)
  const cambiarCerebro = async (cerebro: 'claude' | 'local') => {
    try {
      if (cerebro === 'claude' && !permisos?.internet) {
        setPermisoError('Active INTERNET antes de seleccionar Claude.')
        setPermisosAbiertos(true)
        return
      }
      const res = await fetch(`${BRIDGE_HTTP_URL}/modo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cerebro }) })
      if (!res.ok) throw new Error((await res.json()).error || 'No se pudo cambiar el cerebro.')
      setTimeout(() => (saliendoPor('cambio de cerebro'), window.location.reload()), 400) // la voz y el oído cambian de motor al recargar
    } catch (err) { setPermisoError(err instanceof Error ? err.message : 'Bridge apagado.') }
  }
  const cambiarPermiso = async (clave: keyof Permisos, valor: boolean) => {
    if (valor && clave === 'superpoderes' && !window.confirm('¿Activar SUPERPODERES? JARVIS podrá ejecutar las acciones que usted ordene en los accesos habilitados.')) return
    if (valor && clave === 'internet' && !window.confirm('¿Activar INTERNET para JARVIS? Las búsquedas y servicios externos podrán recibir los datos necesarios de cada orden.')) return
    if (valor && clave === 'publicaciones' && !window.confirm('¿Permitir PUBLICAR / ENVIAR cuando usted lo ordene expresamente?')) return
    setPermisoError('')
    try {
      const res = await fetch(`${BRIDGE_HTTP_URL}/permisos`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ [clave]: valor }) })
      if (!res.ok) throw new Error('No se pudo guardar el permiso.')
      setPermisos((await res.json()) as Permisos)
    } catch (err) { setPermisoError(err instanceof Error ? err.message : 'No se pudo guardar el permiso.') }
  }
  const cambiarPantalla = async () => {
    setPermisoError('')
    try {
      if (screenLive()) stopScreenShare()
      else await startScreenShare()
      setPantallaCompartida(screenLive())
    } catch (err) { setPermisoError(`Pantalla: ${err instanceof Error ? err.message : err}`) }
  }
  useEffect(() => {
    const id = setInterval(() => setPantallaCompartida(screenLive()), 700)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    let alive = true
    const tick = async () => {
      try {
        const [m, p] = await Promise.all([
          fetch(`${BRIDGE_HTTP_URL}/modo`).then((x) => x.json()) as Promise<Modo>,
          fetch(`${BRIDGE_HTTP_URL}/permisos`).then((x) => x.json()) as Promise<Permisos>,
        ])
        if (!alive) return
        setModo(m)
        setPermisos(p)
        if (modoInicial.current === null) modoInicial.current = m.cerebro
        // Cambiado por voz ("modo local" / "modo Claude"): recargar tras terminar la frase
        else if (m.cerebro !== modoInicial.current) { modoInicial.current = m.cerebro; setTimeout(() => (saliendoPor('cambio de cerebro por voz'), window.location.reload()), 4500) }
      } catch { /* sin bridge */ }
    }
    void tick()
    const id = setInterval(tick, 3000)
    return () => { alive = false; clearInterval(id) }
  }, [])
  const [vivo, setVivo] = useState(true)
  // El panel de ajustes se abre desde la barra de iconos (cerrado de fábrica: el núcleo es lo principal)
  const [ajustes, setAjustes] = useState(false)
  // JARVIS Studio: `visto` lo monta la primera vez y ya no se desmonta; `estudio` lo muestra encima de JARVIS.
  const [estudio, setEstudio] = useState(false)
  // Con Studio encima, la cara no se ve: que no se dibuje debajo (seguía a 60 cuadros por segundo, tapada).
  useEffect(() => {
    useStore.getState().setTapado(estudio)
    // Debajo no se ve nada: sus animaciones se paran (index.css), que si no la tarjeta sigue trabajando.
    document.documentElement.classList.toggle('tapado', estudio)
  }, [estudio])
  const [visto, setVisto] = useState(false)
  const [rutaEstudio, setRutaEstudio] = useState('')
  /** Abre JARVIS Studio encima; con `ruta` (un hash como «#/opciones/asistente»), en esa pantalla. */
  const marco = useRef<HTMLIFrameElement>(null)
  // El estudio sigue cargado detrás: al volver a JARVIS, lo que sonaba en él se para (se oía sin verse).
  useEffect(() => {
    if (!estudio) marco.current?.contentDocument?.querySelectorAll<HTMLMediaElement>('video, audio').forEach((m) => m.pause())
  }, [estudio])
  const abrirEstudio = (ruta?: string) => {
    // Ya cargado, se le cambia el hash: con el mismo `src` de antes, el marco no se movería.
    if (ruta && marco.current?.contentWindow) marco.current.contentWindow.location.hash = ruta
    else if (ruta) setRutaEstudio(ruta)
    setVisto(true)
    setEstudio(true)
  }
  /** «Manos»: el interruptor maestro y el control del PC van juntos. */
  const cambiarManos = async (valor: boolean) => {
    setPermisoError('')
    try {
      const res = await fetch(`${BRIDGE_HTTP_URL}/permisos`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(valor ? { superpoderes: true, control_pc: true } : { superpoderes: false, control_pc: false }) })
      if (!res.ok) throw new Error('No se pudo guardar el permiso.')
      setPermisos((await res.json()) as Permisos)
    } catch (err) { setPermisoError(err instanceof Error ? err.message : 'No se pudo guardar el permiso.') }
  }

  useEffect(() => {
    let alive = true
    const tick = async () => {
      try {
        const res = await fetch(`${BRIDGE_HTTP_URL}/health`)
        if (alive) setVivo(res.ok)
      } catch {
        if (alive) setVivo(false)
      }
    }
    void tick()
    const id = setInterval(tick, 8000)
    return () => { alive = false; clearInterval(id) }
  }, [])

  // JARVIS puede abrir/cerrar el estudio por voz
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail ?? {}
      if (d.action === 'close') setEstudio(false)
      else abrirEstudio(RUTAS[String(d.tab ?? 'jarvis')] ?? undefined)
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setEstudio(false); setAjustes(false) } }
    // El estudio pide salir al frente (un aviso, una tarea que te espera): se abre su capa.
    const mensaje = (e: MessageEvent) => { if (e.origin === location.origin && e.data?.jarvisStudio === 'abrir') abrirEstudio() }
    window.addEventListener('jarvis-studio', on)
    window.addEventListener('keydown', esc)
    window.addEventListener('message', mensaje)
    return () => { window.removeEventListener('jarvis-studio', on); window.removeEventListener('keydown', esc); window.removeEventListener('message', mensaje) }
  }, [])

  if (phase === 'offline' || phase === 'boot') return null

  const filaPermiso = ([clave, titulo, detalle]: [keyof Permisos, string, string]) => {
    const on = Boolean(permisos?.[clave])
    const bloqueado = (clave === 'control_pc' || clave === 'publicaciones') && !permisos?.superpoderes
    return (
      <div key={clave} style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '10px 0', borderBottom: '1px solid rgba(37,208,255,.16)' }}>
        <div style={{ flex: 1 }}>
          <div style={{ color: '#e8fdff', fontSize: 11, letterSpacing: '.14em', marginBottom: 4 }}>{titulo}</div>
          <div style={{ color: '#7fb6bf', fontSize: 10, lineHeight: 1.45, letterSpacing: '.04em' }}>{detalle}</div>
        </div>
        <button disabled={bloqueado} onClick={() => void cambiarPermiso(clave, !on)}
          style={{ width: 92, padding: '7px 6px', borderRadius: 12, cursor: bloqueado ? 'not-allowed' : 'pointer', fontFamily: 'inherit', fontSize: 9, letterSpacing: '.12em',
            opacity: bloqueado ? .4 : 1, color: on ? '#dffff2' : '#9ab6bb', background: on ? 'rgba(46,229,157,.22)' : 'rgba(120,140,145,.10)', border: `1px solid ${on ? '#2ee59d' : 'rgba(120,160,170,.35)'}` }}>
          {on ? 'ACTIVO' : 'APAGADO'}
        </button>
      </div>
    )
  }

  return (
    <>
      <nav className="jw-dock" aria-label="Menú de JARVIS">
        <span className={`jw-dock-logo${vivo ? '' : ' apagado'}`} title={vivo ? `${asistente} en línea` : 'Sin conexión con el cerebro'}>{asistente.slice(0, 1).toUpperCase()}</span>
        <BotonDock tip="Abrir JARVIS Studio" onClick={() => abrirEstudio()}><rect x="3" y="4" width="18" height="14" rx="2" /><path d="m10 9 5 3-5 3z" /></BotonDock>
        <BotonDock tip="Estilo del núcleo" onClick={() => window.dispatchEvent(new CustomEvent('jarvis-elegir-estilo'))}><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></BotonDock>
        <BotonDock tip="Entrada al encender" onClick={() => window.dispatchEvent(new CustomEvent('jarvis-elegir-intro'))}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 9h18M7 5l2 4M12 5l2 4M17 5l2 4" /></BotonDock>
        <BotonDock tip="Unirse a una reunión" onClick={() => useStore.getState().setReunionAbierta(true)}><rect x="2" y="6" width="14" height="12" rx="2" /><path d="m16 10 6-3v10l-6-3" /></BotonDock>
        <span className="jw-dock-sep" />
        <BotonDock tip="Ajustes" activo={ajustes} onClick={() => setAjustes((x) => !x)}><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></BotonDock>
        <BotonDock tip="Permisos" onClick={() => setPermisosAbiertos(true)}><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" /><path d="m9 12 2 2 4-4" /></BotonDock>
      </nav>

      <div className="jw-kpis-flota"><Indicadores /></div>

      {ajustes && <aside className="jw-panel" aria-label="Ajustes de JARVIS">
        <div className="jw-cabeza">
          <span className={`jw-punto${vivo ? '' : ' apagado'}`} />
          <span className="jw-titulo">{asistente.toUpperCase()}</span>
          <span className="jw-estado">{phase === 'dormant' ? 'en espera' : phase === 'listening' ? 'escuchando' : phase === 'thinking' || phase === 'tooling' ? 'trabajando' : phase === 'speaking' ? 'hablando' : 'en línea'}</span>
          <button className="jw-cerrar" onClick={() => setAjustes(false)} aria-label="Cerrar ajustes">✕</button>
        </div>

        <button className="jw-principal" onClick={() => abrirEstudio()}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="4" width="18" height="14" rx="2" /><path d="m10 9 5 3-5 3z" /></svg>
          Abrir JARVIS Studio
        </button>

        <div className="jw-bloque">
          <div className="jw-etiqueta">Cerebro</div>
          <div className="jw-segmento" role="radiogroup" aria-label="Cerebro">
            {(['claude', 'local'] as const).map((c) => (
              <button key={c} role="radio" aria-checked={modo?.cerebro === c} className={modo?.cerebro === c ? 'on' : ''} onClick={() => modo?.cerebro !== c && void cambiarCerebro(c)}>
                {c === 'claude' ? 'Claude' : 'Local (gratis)'}
              </button>
            ))}
          </div>
          <div className={`jw-nota${modo?.cerebro === 'local' && !modo.local.descargado ? ' aviso' : ''}`}>
            {modo?.cerebro === 'local'
              ? modo.local.descargado
                ? `Piensa en tu computadora con ${modo.local.modelo}${modo.local.encendido ? '' : ' · encendiendo…'}`
                : <>Falta el modelo local. <button className="jw-enlace" onClick={() => { void fetch('/api/asistente/ia-local/modelo', { method: 'POST', body: JSON.stringify({ modelo: 'auto' }) }).catch(() => {}); abrirEstudio('#/opciones/asistente') }}>Instalarlo ahora</button></>
              : permisos?.internet ? 'Piensa con tu cuenta de Claude.' : 'Enciende Internet para usar Claude.'}
          </div>
        </div>

        <Nombres />
        <Apariencia />
        <Personalidad />

        <div className="jw-bloque">
          <div className="jw-etiqueta">Lo que puede hacer</div>
          {([
            ['internet', 'Internet', 'Buscar, leer páginas y usar Claude', !!permisos?.internet, false],
            ['manos', 'Manos', 'Mouse y teclado de esta computadora', !!(permisos?.superpoderes && permisos?.control_pc), !ES_WINDOWS],
            ['multimodal', 'Ojos', 'Ver la pantalla, la cámara, fotos y videos', !!permisos?.multimodal, false],
            ['publicaciones', 'Publicar', 'Publicar o enviar solo cuando tú lo ordenes', !!permisos?.publicaciones, false],
          ] as const).map(([clave, nombre, detalle, on, sinSoporte]) => (
            <label key={clave} className={`jw-capacidad${sinSoporte ? ' sin' : ''}`} title={sinSoporte ? 'Por ahora solo en Windows' : detalle}>
              <span className="jw-cap-texto"><b>{nombre}</b><small>{sinSoporte ? 'Por ahora solo en Windows' : detalle}</small></span>
              <input type="checkbox" role="switch" checked={on && !sinSoporte} disabled={sinSoporte} onChange={(e) => void (clave === 'manos'
                ? cambiarManos(e.target.checked)
                : cambiarPermiso(clave as keyof Permisos, e.target.checked))} />
              <span className="jw-switch" aria-hidden="true" />
            </label>
          ))}
          {permisoError && <div className="jw-nota aviso">{permisoError}</div>}
          <button className="jw-enlace" onClick={() => setPermisosAbiertos(true)}>Todos los permisos y especialidades</button>
        </div>

      </aside>}

      {permisosAbiertos && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(1,5,9,.88)', display: 'grid', placeItems: 'center', padding: 20, pointerEvents: 'auto' }}>
          <div style={{ width: 'min(640px, 94vw)', maxHeight: '90vh', overflowY: 'auto', color: '#25d0ff', fontFamily: "'JetBrains Mono', monospace", background: 'rgba(4,14,22,.98)', border: '1px solid rgba(37,208,255,.55)', borderRadius: 10, boxShadow: '0 0 40px rgba(0,180,220,.18)' }}>
            <div style={{ position: 'sticky', top: 0, zIndex: 1, display: 'flex', alignItems: 'center', padding: '13px 16px', background: 'rgba(4,14,22,.98)', borderBottom: '1px solid rgba(37,208,255,.3)' }}>
              <div>
                <div style={{ color: '#e8fdff', fontFamily: "'Orbitron', sans-serif", fontSize: 13, letterSpacing: '.22em' }}>PERMISOS Y SUPERPODERES</div>
                <div style={{ marginTop: 5, color: '#7fb6bf', fontSize: 9.5, letterSpacing: '.06em' }}>Todo se guarda en esta laptop y puede apagarse de inmediato.</div>
              </div>
              <span style={{ flex: 1 }} />
              <button onClick={() => setPermisosAbiertos(false)} style={{ background: 'transparent', border: '1px solid rgba(37,208,255,.5)', color: '#e8fdff', borderRadius: 4, padding: '6px 10px', cursor: 'pointer' }}>CERRAR ✕</button>
            </div>
            <div style={{ padding: '12px 18px 18px' }}>
              <div style={{ color: '#ffc24b', fontSize: 9.5, lineHeight: 1.55, marginBottom: 8 }}>
                INTERNET controla las conexiones hechas por JARVIS, no apaga el Wi-Fi de toda la laptop. Con Internet apagado, Claude y las herramientas web quedan bloqueados.
              </div>
              <div style={{ color: '#e8fdff', fontSize: 10, letterSpacing: '.2em', marginTop: 12 }}>ACCESOS</div>
              {ACCESOS.map(filaPermiso)}
              <div style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '10px 0', borderBottom: '1px solid rgba(37,208,255,.16)' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ color: '#e8fdff', fontSize: 11, letterSpacing: '.14em', marginBottom: 4 }}>COMPARTIR PANTALLA</div>
                  <div style={{ color: '#7fb6bf', fontSize: 10, lineHeight: 1.45, letterSpacing: '.04em' }}>Permite que los ojos locales lean la pantalla. El navegador muestra un aviso mientras está activa.</div>
                </div>
                <button disabled={!permisos?.multimodal} onClick={() => void cambiarPantalla()}
                  style={{ width: 92, padding: '7px 6px', borderRadius: 12, cursor: permisos?.multimodal ? 'pointer' : 'not-allowed', fontFamily: 'inherit', fontSize: 9, letterSpacing: '.1em', opacity: permisos?.multimodal ? 1 : .4,
                    color: pantallaCompartida ? '#dffff2' : '#9ab6bb', background: pantallaCompartida ? 'rgba(46,229,157,.22)' : 'rgba(120,140,145,.10)', border: `1px solid ${pantallaCompartida ? '#2ee59d' : 'rgba(120,160,170,.35)'}` }}>
                  {pantallaCompartida ? 'DETENER' : 'COMPARTIR'}
                </button>
              </div>
              <div style={{ color: '#e8fdff', fontSize: 10, letterSpacing: '.2em', marginTop: 18 }}>ESPECIALIDADES DE APRENDIZAJE</div>
              {ESPECIALIDADES.map(filaPermiso)}
              <div style={{ marginTop: 14, color: '#7fb6bf', fontSize: 9.5, lineHeight: 1.55 }}>
                TRADING es análisis, práctica y simulación. No se habilitan compras, ventas ni transferencias reales. Ciberseguridad se limita a defensa y sistemas propios o autorizados.
              </div>
              {permisoError && <div style={{ marginTop: 12, color: '#ff7188', fontSize: 10 }}>{permisoError}</div>}
            </div>
          </div>
        </div>
      )}

      {visto && (
        <div className={estudio ? 'jw-estudio abierto' : 'jw-estudio'} style={{ display: estudio ? 'flex' : 'none' }}>
          {/* Con los colores del estudio, no los del asistente: es el marco de lo que hay debajo. */}
          <div className="jw-estudio-barra">
            <span>JARVIS Studio</span>
            <button onClick={() => setEstudio(false)} title="Volver a JARVIS (Esc)">
              Volver a JARVIS
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
          <iframe ref={marco} title="JARVIS Studio" src={`/estudio.html${rutaEstudio}`} allow="microphone; camera; autoplay; clipboard-read; clipboard-write; display-capture; fullscreen" style={{ flex: 1, border: 0, width: '100%', background: '#0c0d0b' }} />
        </div>
      )}

    </>
  )
}

/**
 * Los nombres: el tuyo (así te saluda y te llama) y el del asistente (con ese lo despiertas: «Oye Luna», como «Oye
 * Siri»). También se cambian hablando: «me llamo Ana», «desde ahora te llamas Luna».
 */
function Nombres() {
  const asistente = useNombreAsistente()
  const [tu, setTu] = useState(nombreUsuario())
  const [suyo, setSuyo] = useState(asistente)
  const [nota, setNota] = useState('')
  useEffect(() => setSuyo(asistente), [asistente])
  useEffect(() => { const t = setTimeout(() => setTu((x) => x || nombreUsuario()), 1500); return () => clearTimeout(t) }, [])
  const guardar = async () => {
    setNota('')
    try {
      const r = await fetch(`${BRIDGE_HTTP_URL}/perfil`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nombre: tu, asistente: suyo }) })
      const d = (await r.json()) as { asistente?: string; nombre?: string }
      await releerTrato()
      setNota(`Listo. Despiértalo con «Oye ${d.asistente ?? suyo}».`)
    } catch { setNota('No se pudo guardar.') }
  }
  const cambio = tu.trim() !== nombreUsuario() || suyo.trim() !== asistente
  return (
    <div className="jw-bloque">
      <div className="jw-etiqueta">Nombres</div>
      <div className="jw-nombres">
        <label>Tu nombre<input value={tu} onChange={(e) => setTu(e.target.value)} placeholder="¿Cómo te llamas?" maxLength={40} /></label>
        <label>Se llama<input value={suyo} onChange={(e) => setSuyo(e.target.value)} placeholder="JARVIS" maxLength={20} /></label>
      </div>
      {cambio && <button className="jw-guardar" onClick={() => void guardar()}>Guardar</button>}
      <div className="jw-nota">{nota || `Para hablarle di «Oye ${asistente}».`}</div>
      <Siempre asistente={asistente} />
    </div>
  )
}

/** «Escuchar siempre», como Siri: arranca con la computadora, junto al reloj, y responde a su nombre sin abrir nada. */
function Siempre({ asistente }: { asistente: string }) {
  type J = { siempre?: (si?: boolean) => Promise<{ disponible: boolean; activo: boolean }> }
  const j = (window as unknown as { jarvis?: J }).jarvis
  const [estado, setEstado] = useState<{ disponible: boolean; activo: boolean } | null>(null)
  useEffect(() => { void j?.siempre?.().then(setEstado).catch(() => {}) }, [j])
  if (!estado?.disponible) return null
  return (
    <label className="jw-siempre" title={`Arranca con la computadora, junto al reloj, sin abrir la ventana: dices «Oye ${asistente}» y te responde.`}>
      <input type="checkbox" checked={estado.activo} onChange={(e) => void j?.siempre?.(e.target.checked).then(setEstado)} />
      Escuchar siempre, como Siri (arranca con la computadora)
    </label>
  )
}

/** Cómo te habla JARVIS: el clásico, amigo, pata peruano, malhablado, regañón, con sentimientos, coach o sarcástico. */
function Personalidad() {
  type P = { id: string; nombre: string; descripcion: string; adultos?: boolean }
  const [lista, setLista] = useState<P[]>([])
  const [actual, setActual] = useState('jarvis')
  const [error, setError] = useState('')
  useEffect(() => {
    fetch(`${BRIDGE_HTTP_URL}/perfil`).then((r) => r.json()).then((d: { personalidad?: string; personalidades?: P[] }) => {
      setLista(d.personalidades ?? [])
      setActual(d.personalidad ?? 'jarvis')
    }).catch(() => {})
  }, [])
  if (!lista.length) return null
  const elegida = lista.find((p) => p.id === actual)
  const cambiar = async (id: string) => {
    setError('')
    try {
      const r = await fetch(`${BRIDGE_HTTP_URL}/personalidad`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) })
      if (!r.ok) throw new Error('No se pudo cambiar.')
      setActual(id)
      void releerTrato()
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cambiar.') }
  }
  return (
    <div className="jw-bloque">
      <div className="jw-etiqueta">Cómo te habla</div>
      <div className="jw-personalidades" role="radiogroup" aria-label="Personalidad de JARVIS">
        {lista.map((p) => (
          <button key={p.id} role="radio" aria-checked={p.id === actual} className={p.id === actual ? 'on' : ''} title={p.descripcion} onClick={() => p.id !== actual && void cambiar(p.id)}>
            {p.nombre}{p.adultos ? ' +18' : ''}
          </button>
        ))}
      </div>
      <div className="jw-nota">{error || elegida?.descripcion}</div>
    </div>
  )
}

/**
 * Indicadores de la sesión, como las tarjetas de un panel: cuánto lleva encendido, cuántas órdenes le diste y cuántas
 * veces respondió. Los números suben contando (no saltan) cuando cambian.
 */
function Indicadores() {
  const turns = useStore((s) => s.turns)
  const phase = useStore((s) => s.phase)
  const desde = useRef(0)
  const vistos = useRef(new Set<string>())
  const [cuenta, setCuenta] = useState({ ordenes: 0, respuestas: 0 })
  const [min, setMin] = useState(0)
  useEffect(() => {
    if (phase === 'offline' || phase === 'boot' || desde.current) return
    desde.current = Date.now()
  }, [phase])
  useEffect(() => {
    const id = setInterval(() => desde.current && setMin(Math.floor((Date.now() - desde.current) / 60000)), 5000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    let o = 0, r = 0
    for (const t of turns) {
      if (vistos.current.has(t.id)) continue
      vistos.current.add(t.id)
      if (t.role === 'user') o++
      else r++
    }
    if (o || r) setCuenta((c) => ({ ordenes: c.ordenes + o, respuestas: c.respuestas + r }))
  }, [turns])
  const tiempo = min < 60 ? { n: min, u: 'min' } : { n: Math.floor(min / 60), u: 'h' }
  return (
    <div className="jw-kpis">
      <div className="jw-kpi"><small>Encendido</small><b><Cuenta n={tiempo.n} /><i>{tiempo.u}</i></b><span style={{ ['--p' as string]: Math.min(1, (min % 60) / 60) }} /></div>
      <div className="jw-kpi"><small>Órdenes</small><b><Cuenta n={cuenta.ordenes} /></b><span style={{ ['--p' as string]: Math.min(1, cuenta.ordenes / 20) }} /></div>
      <div className="jw-kpi"><small>Respuestas</small><b><Cuenta n={cuenta.respuestas} /></b><span style={{ ['--p' as string]: Math.min(1, cuenta.respuestas / 20) }} /></div>
    </div>
  )
}

/** Un número que sube contando hasta su valor (~0,7 s), como los paneles de la referencia. */
function Cuenta({ n }: { n: number }) {
  const [v, setV] = useState(0)
  const desde = useRef(0)
  useEffect(() => {
    const a = desde.current, t0 = performance.now()
    let raf = 0
    const paso = () => {
      const p = Math.min(1, (performance.now() - t0) / 700)
      const x = Math.round(a + (n - a) * (1 - Math.pow(1 - p, 3)))
      setV(x)
      desde.current = x
      if (p < 1) raf = requestAnimationFrame(paso)
    }
    raf = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(raf)
  }, [n])
  return <>{String(v).padStart(2, '0')}</>
}

/** Botón de la barra de iconos, con su nombre al pasar el mouse. */
function BotonDock({ tip, onClick, activo, children }: { tip: string; onClick: () => void; activo?: boolean; children: React.ReactNode }) {
  return (
    <button className={`jw-dock-b${activo ? ' on' : ''}`} onClick={onClick} aria-label={tip} data-tip={tip}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
    </button>
  )
}

/** Cómo se ve: el estilo del núcleo y la entrada al encender, con sus botones para elegir. */
function Apariencia() {
  const estilo = useEstilo()
  const [intro, setIntro] = useState(() => introElegida().nombre)
  useEffect(() => {
    const id = setInterval(() => setIntro(introElegida().nombre), 2000)
    return () => clearInterval(id)
  }, [])
  return (
    <div className="jw-bloque">
      <div className="jw-etiqueta">Apariencia</div>
      <div className="jw-entrada">
        <span><small>Estilo</small>{estilo.nombre}</span>
        <button className="jw-secundario" onClick={() => window.dispatchEvent(new CustomEvent('jarvis-elegir-estilo'))}>Cambiar</button>
      </div>
      <div className="jw-entrada">
        <span><small>Entrada</small>{intro}</span>
        <button className="jw-secundario" onClick={() => window.dispatchEvent(new CustomEvent('jarvis-elegir-intro'))}>Cambiar</button>
      </div>
    </div>
  )
}
