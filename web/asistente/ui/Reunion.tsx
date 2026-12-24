import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { BRIDGE_HTTP_URL } from '../config'
import { buscarCable, empezarReunion, puenteReunion, saludoDe, type Linea, type Sala, type ModoReunion, type Reunion as Llamada } from '../lib/reunion'

/**
 * Panel del Modo reunión (lib/reunion.ts): se abre con el botón «Reunión» o diciéndole «modo reunión». Antes de la
 * llamada se pega el link de Meet (JARVIS entra como participante) o se usa en tu PC, y se elige la voz, el producto
 * (fichas del cerebro), qué se busca y cuánto ayuda JARVIS. Durante la llamada se ve lo que dice cada uno y la respuesta
 * sugerida, se le dicta qué decir, presenta una página, mira lo que comparten y, solo si das permiso, recibe órdenes que
 * hace en tu PC (van a JARVIS como cualquier orden escrita). Al terminar queda el resumen.
 */
type Voz = { id: string; nombre: string; motor?: string; genero?: string }
type Producto = { id: string; nombre: string }

const MODOS: { id: ModoReunion; titulo: string; texto: string }[] = [
  { id: 'notas', titulo: 'Solo notas', texto: 'Escucha y al final te da el resumen.' },
  { id: 'sugerir', titulo: 'Te sugiere', texto: 'Te dice en pantalla qué responder; en la llamada habla solo si lo llaman.' },
  { id: 'responder', titulo: 'Vende contigo', texto: 'Participa como un vendedor del equipo: responde preguntas y objeciones, pregunta lo que falta y propone el siguiente paso. Te deja hablar primero.' },
]
/** El modo de la última reunión: así no hay que elegirlo cada vez. De inicio, «Vende contigo». */
const MODO_GUARDADO = 'jarvis-reunion-modo'
const modoGuardado = (): ModoReunion => {
  try {
    const m = localStorage.getItem(MODO_GUARDADO)
    return MODOS.some((x) => x.id === m) ? (m as ModoReunion) : 'responder'
  } catch {
    return 'responder'
  }
}
const guardarModo = (m: ModoReunion) => {
  try {
    localStorage.setItem(MODO_GUARDADO, m)
  } catch {
    /* sin almacenamiento: se elige otra vez la próxima */
  }
}
const QUIEN = { yo: 'Tú', cliente: 'Llamada', jarvis: 'JARVIS (IA)', vista: 'En pantalla' } as const
const esClon = (v: Voz) => v.id.startsWith('clon-')
const despierta = (si: boolean) => (window as unknown as { jarvis?: { despierta?: (b: boolean) => void } }).jarvis?.despierta?.(si)

/** Objetivos de un toque: le dicen a JARVIS cómo comportarse en la llamada (vendedor, profesor, soporte). */
const OBJETIVOS = [
  { nombre: 'Vender y cerrar', texto: 'Vender como un asesor consultivo: entender qué necesita el cliente, resolver sus objeciones y cerrar con un siguiente paso concreto (el enlace de compra o agendar).' },
  { nombre: 'Dar una clase', texto: 'Enseñar como profesor de marketing digital: explicar paso a paso con ejemplos, comprobar que entendieron y resolver las dudas del tema.' },
  { nombre: 'Enseñar la app', texto: 'Dar soporte y enseñar a usar el producto o la app: un paso a la vez, qué tocar y qué van a ver, y confirmar que les salió.' },
  { nombre: 'Seguimiento', texto: 'Retomar con un cliente que ya conoce el producto: resolver lo que lo frenó la última vez y acordar el siguiente paso.' },
]

export function Reunion() {
  const abierta = useStore((s) => s.reunionAbierta)
  const setAbierta = useStore((s) => s.setReunionAbierta)
  const setEnReunion = useStore((s) => s.setEnReunion)
  const fase = useStore((s) => s.phase)
  const linkDicho = useStore((s) => s.reunionLink)

  const [voces, setVoces] = useState<Voz[]>([])
  const [productos, setProductos] = useState<Producto[]>([])
  const [voz, setVoz] = useState('')
  const [producto, setProducto] = useState('')
  const [objetivo, setObjetivo] = useState('')
  const [notas, setNotas] = useState('')
  const [modo, setModoActual] = useState<ModoReunion>(modoGuardado)
  const setModo = (m: ModoReunion) => (setModoActual(m), guardarModo(m))
  const [cable, setCable] = useState<boolean | null>(null)
  const [link, setLink] = useState('')
  const [faseLlamada, setFaseLlamada] = useState('')
  const [presentar, setPresentar] = useState('')
  const [presentando, setPresentando] = useState(false)
  const [mirando, setMirando] = useState(false)
  const [visible, setVisible] = useState(false)
  const [permisoPC, setPermisoPC] = useState(false)
  const [silencio, setSilencio] = useState(false)
  const [saludo, setSaludo] = useState('')
  const [probando, setProbando] = useState(false)
  const [orden, setOrden] = useState('')
  const porLinkSePuede = !!puenteReunion()

  const [llamada, setLlamada] = useState<Llamada | null>(null)
  const [empezando, setEmpezando] = useState(false)
  const [lineas, setLineas] = useState<Linea[]>([])
  const [sala, setSala] = useState<Sala | null>(null)
  const [sugerencia, setSugerencia] = useState('')
  const [estado, setEstado] = useState<string[]>([])
  const [hablando, setHablando] = useState(false)
  const [dictado, setDictado] = useState('')
  const [cerrando, setCerrando] = useState(false)
  const [final, setFinal] = useState<{ resumen: string; archivo: string } | null>(null)
  const abajo = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!abierta) return
    void fetch(`${BRIDGE_HTTP_URL}/voces`).then((r) => r.json()).then((d: { elegida?: string; voces?: Voz[]; motores?: { local?: boolean } }) => {
      const vs = d.voces ?? []
      // Las clonadas primero (suelen ser la voz del usuario), pero de inicio solo si ya pueden hablar (motor instalado).
      const ordenadas = [...vs.filter(esClon), ...vs.filter((v) => !esClon(v))]
      setVoces(ordenadas)
      const clonQueHabla = d.motores?.local ? ordenadas.find(esClon)?.id : undefined
      const elegida = vs.find((v) => v.id === d.elegida && (!esClon(v) || d.motores?.local))?.id
      setVoz((x) => x || clonQueHabla || elegida || vs.find((v) => v.id === 'jarvis-grave')?.id || ordenadas[0]?.id || '')
      if (!d.motores?.local && vs.some(esClon)) setEstado((e) => [...e, 'Tus voces clonadas todavía no pueden hablar: falta instalar su motor (Opciones → Asistente → Tus voces clonadas → «Instalar ahora»). Mientras tanto JARVIS usa una voz incluida.'].slice(-4))
    }).catch(() => {})
    void fetch(`${BRIDGE_HTTP_URL}/reunion/productos`).then((r) => r.json()).then((d: { productos?: Producto[] }) => setProductos(d.productos ?? [])).catch(() => {})
    void buscarCable().then((c) => setCable(!!c))
  }, [abierta])

  useEffect(() => { abajo.current?.scrollIntoView({ block: 'end' }) }, [lineas])
  useEffect(() => { if (linkDicho) setLink(linkDicho) }, [linkDicho])
  // El enlace escrito en «Hoy» (`ui/Hoy.tsx`).
  useEffect(() => {
    const poner = (e: Event) => { const t = String((e as CustomEvent).detail ?? ''); if (t) setLink(t) }
    window.addEventListener('jarvis-reunion-enlace', poner)
    return () => window.removeEventListener('jarvis-reunion-enlace', poner)
  }, [])

  // Si JARVIS salió de la llamada (terminó, lo quitaron o se quedó solo), se cierra la reunión aquí también: deja de oír
  // el micrófono y hace el resumen. Todos los hooks van ANTES de los return de abajo: un hook después de un return
  // rompe React (error 310) al abrir el panel y la cara se recargaba sola (2.0.30–2.0.31).
  const terminarRef = useRef<() => Promise<void>>(async () => {})
  useEffect(() => {
    if (faseLlamada !== 'fuera' || !llamada || cerrando) return
    const id = setTimeout(() => void terminarRef.current(), 2500)
    return () => clearTimeout(id)
  }, [faseLlamada, llamada, cerrando])

  if (fase === 'offline' || fase === 'boot') return null
  if (!abierta) {
    return (
      <button className="reunion-boton" onClick={() => setAbierta(true)} title="JARVIS entra a tu Google Meet (o te ayuda en cualquier videollamada)">
        UNIRSE A UNA REUNIÓN
      </button>
    )
  }

  const empezar = async () => {
    setEmpezando(true)
    setEstado([])
    setLineas([])
    setSala(null)
    setSugerencia('')
    setFinal(null)
    try {
      setEnReunion(true)
      despierta(true)
      const l = await empezarReunion({ voz, producto, notas, objetivo, modo, link: link.trim() || undefined, saludo }, {
        onLinea: (x) => setLineas((ls) => [...ls.slice(-300), x]),
        onSugerencia: setSugerencia,
        onEstado: (t) => setEstado((e) => [...e.filter((y) => y !== t), t].slice(-4)),
        onHablando: setHablando,
        onFase: setFaseLlamada,
        onSala: setSala,
        onSilencio: setSilencio,
      })
      setLlamada(l)
    } catch (e) {
      setEnReunion(false)
      despierta(false)
      setEstado([`No pude empezar: ${e instanceof Error ? e.message : e}`])
    } finally {
      setEmpezando(false)
    }
  }

  /** Así va a sonar en la llamada: el saludo (o uno corto) con la voz elegida, por tus parlantes. */
  const probarVoz = async () => {
    setProbando(true)
    try {
      const r = await fetch(`${BRIDGE_HTTP_URL}/reunion/tts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ voz, texto: saludo.trim() || 'Hola, soy JARVIS, tu asistente de inteligencia artificial. Así voy a sonar en la reunión.' }) })
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error || 'sin voz')
      const a = new Audio(URL.createObjectURL(await r.blob()))
      await new Promise<void>((ok) => { a.onended = () => ok(); a.onerror = () => ok(); void a.play() })
    } catch (e) {
      setEstado((x) => [...x, `No pude probar esa voz: ${e instanceof Error ? e.message : e}`].slice(-4))
    } finally {
      setProbando(false)
    }
  }

  const terminar = async () => {
    if (!llamada) return
    setCerrando(true)
    try {
      setFinal(await llamada.terminar())
    } catch {
      setEstado((e) => [...e, 'No pude guardar el resumen.'])
    } finally {
      setLlamada(null)
      setEnReunion(false)
      despierta(false)
      setCerrando(false)
    }
  }

  terminarRef.current = terminar

  const cerrar = () => {
    if (llamada) return
    setAbierta(false)
    setFinal(null)
  }

  return (
    <div className="reunion">
      <div className="reunion-cabeza">
        <span>Reunión{llamada ? ', en llamada' : ''}</span>
        {!llamada && <button onClick={cerrar}>Cerrar</button>}
      </div>

      {!llamada && !final && (
        <div className="reunion-preparar">
          {porLinkSePuede && (
            <label>Link de Google Meet (JARVIS entra como un participante más)
              <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://meet.google.com/abc-defg-hij · vacío: en tu PC (WhatsApp, Zoom…)" />
            </label>
          )}
          <label>Voz con la que habla JARVIS en la llamada
            <select value={voz} onChange={(e) => setVoz(e.target.value)}>
              {voces.map((v) => <option key={v.id} value={v.id}>{v.nombre}{esClon(v) ? ' · clonada' : ''}</option>)}
            </select>
          </label>
          <button className="reunion-probar" disabled={!voz || probando} onClick={() => void probarVoz()}>{probando ? 'Sonando…' : 'Probar voz'}</button>
          <label>Saludo al entrar (lo dice con esa voz)
            <textarea value={saludo} onChange={(e) => setSaludo(e.target.value)} rows={2} placeholder={saludoDe('Isaac').replace('de Isaac', 'de ti')} />
          </label>
          <label>Qué se vende o se explica
            <select value={producto} onChange={(e) => setProducto(e.target.value)}>
              <option value="">(ninguno: no da precios ni detalles)</option>
              {productos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </label>
          <label>Qué buscas en esta llamada
            <input value={objetivo} onChange={(e) => setObjetivo(e.target.value)} placeholder="Ej.: cerrar la venta del pack · enseñar cómo funciona la app" />
          </label>
          <div className="reunion-objetivos" role="group" aria-label="Objetivos rápidos">
            {OBJETIVOS.map((o) => (
              <button key={o.nombre} type="button" className={objetivo === o.texto ? 'on' : ''} onClick={() => setObjetivo(o.texto)}>{o.nombre}</button>
            ))}
          </div>
          <label>Notas para JARVIS (precio, oferta de hoy, nombre del cliente…)
            <textarea value={notas} onChange={(e) => setNotas(e.target.value)} rows={3} placeholder="Solo lo que sea verdad: JARVIS no inventa nada fuera de esto." />
          </label>
          <div className="reunion-modos">
            {MODOS.map((m) => (
              <button key={m.id} className={modo === m.id ? 'activo' : ''} onClick={() => setModo(m.id)} title={m.texto}>{m.titulo}</button>
            ))}
          </div>
          <p className="reunion-ayuda">{MODOS.find((m) => m.id === modo)?.texto}</p>
          {link.trim() ? (
            <p className="reunion-cable ok">JARVIS abre la reunión en su propia ventana, escondida, y pide unirse como «JARVIS (Asistente IA)». Tú lo admites en tu Meet. No toca tu mouse, tu teclado ni tu micrófono.</p>
          ) : <p className={`reunion-cable ${cable ? 'ok' : ''}`}>
            {cable === null ? 'Buscando el micrófono virtual…'
              : cable ? 'Micrófono virtual listo. En Meet o WhatsApp elige como micrófono «CABLE Output».'
              : 'Para que JARVIS hable en una llamada de tu PC falta el micrófono virtual VB-CABLE (gratis, vb-audio.com/Cable). Sin él igual escucha, toma notas y te sugiere. Con Google Meet no hace falta: pega el link arriba.'}
          </p>}
          <p className="reunion-ayuda">Al entrar saluda y dice que es un asistente de IA. Responde cuando alguien dice «JARVIS»; en «Responde él» también contesta las preguntas que quedan sin responder (primero te deja a ti). Nunca interrumpe y se calla si le hablan encima. «JARVIS, silencio» lo calla y «JARVIS, participa» lo suelta. Al terminar se despide y te deja el resumen.</p>
          <button className="reunion-empezar" disabled={empezando || !voz} onClick={() => void empezar()}>
            {empezando ? 'Empezando…' : 'Empezar reunión'}
          </button>
        </div>
      )}

      {llamada && (
        <div className="reunion-vivo">
          <div className="reunion-modos">
            {MODOS.map((m) => (
              <button key={m.id} className={modo === m.id ? 'activo' : ''} onClick={() => { setModo(m.id); llamada.cambiarModo(m.id) }} title={m.texto}>{m.titulo}</button>
            ))}
          </div>
          <div className="reunion-fila">
            <button disabled={!hablando} onClick={() => llamada.callar()}>Callar ahora</button>
            <button className={silencio ? 'activo' : ''} onClick={() => { llamada.silenciar(!silencio); setSilencio(!silencio) }}>{silencio ? 'En silencio · que participe' : 'Que no participe'}</button>
          </div>
          {llamada.porLink && (
            <div className="reunion-fila">
              <span className={`reunion-fase ${faseLlamada}`}>{faseLlamada === 'dentro' ? 'JARVIS en la llamada' : faseLlamada === 'esperando' ? 'Esperando que lo admitas' : faseLlamada === 'fuera' ? 'Fuera de la llamada' : 'Entrando…'}</span>
              {sala && sala.total > 0 && <span className="reunion-sala" title={sala.personas.join(', ')}>{sala.total} en la llamada{sala.personas.length ? `: ${sala.personas.slice(0, 4).join(', ')}${sala.personas.length > 4 ? '…' : ''}` : ''}</span>}
              <button onClick={() => { llamada.ver(!visible); setVisible(!visible) }}>{visible ? 'Esconder su ventana' : 'Ver su ventana'}</button>
            </div>
          )}
          <div className="reunion-lineas">
            {lineas.length === 0 && <p className="reunion-ayuda">Escuchando… lo que diga cada uno aparece aquí.</p>}
            {lineas.map((l) => (
              <p key={l.id} className={`linea ${l.quien}`}><b>{l.nombre && l.quien !== 'jarvis' ? l.nombre : QUIEN[l.quien]}:</b> {l.texto}</p>
            ))}
            <div ref={abajo} />
          </div>
          {sugerencia && (
            <div className="reunion-sugerencia">
              <span>Sugerencia</span>
              <p>{sugerencia}</p>
              {llamada.puedeHablar() && <button disabled={hablando} onClick={() => { void llamada.decir(sugerencia); setSugerencia('') }}>Que lo diga JARVIS</button>}
            </div>
          )}
          {llamada.puedeHablar() && (
            <form className="reunion-decir" onSubmit={(e) => { e.preventDefault(); if (dictado.trim()) { void llamada.decir(dictado); setDictado('') } }}>
              <input value={dictado} onChange={(e) => setDictado(e.target.value)} placeholder="Escribe algo para que JARVIS lo diga en la llamada" />
              <button disabled={!dictado.trim() || hablando}>{hablando ? 'Hablando…' : 'Decir'}</button>
            </form>
          )}
          {llamada.porLink && (
            <div className="reunion-presentar">
              <form className="reunion-decir" onSubmit={(e) => {
                e.preventDefault()
                if (!presentar.trim()) return
                void llamada.presentar(presentar).then((err) => {
                  if (err) setEstado((x) => [...x, err].slice(-4))
                  else setPresentando(true)
                })
              }}>
                <input value={presentar} onChange={(e) => setPresentar(e.target.value)} placeholder="Presentar: página de ventas, producto o app (https://… o archivo .html)" />
                <button disabled={!presentar.trim() || faseLlamada !== 'dentro'}>Presentar</button>
              </form>
              <div className="reunion-fila">
                {presentando && <>
                  <button onClick={() => void llamada.mover('subir')}>Subir</button>
                  <button onClick={() => void llamada.mover('bajar')}>Bajar</button>
                  <button onClick={() => { void llamada.mover('parar'); setPresentando(false) }}>Dejar de presentar</button>
                </>}
                <button disabled={mirando || faseLlamada !== 'dentro'} onClick={() => { setMirando(true); void llamada.mirar().finally(() => setMirando(false)) }}>{mirando ? 'Mirando…' : 'Mirar lo que comparten'}</button>
              </div>
            </div>
          )}
          <label className="reunion-permiso">
            <input type="checkbox" checked={permisoPC} onChange={(e) => setPermisoPC(e.target.checked)} />
            Permitir que JARVIS use mi PC durante la reunión (solo lo que le pidas aquí)
          </label>
          {permisoPC && (
            <form className="reunion-decir" onSubmit={(e) => {
              e.preventDefault()
              if (!orden.trim()) return
              window.dispatchEvent(new CustomEvent('jarvis:orden', { detail: orden.trim() }))
              setEstado((x) => [...x, `Orden enviada a JARVIS: ${orden.trim()}`].slice(-4))
              setOrden('')
            }}>
              <input value={orden} onChange={(e) => setOrden(e.target.value)} placeholder="Ej.: abre la página de ventas de velas · busca el precio en Kachin-Go" />
              <button disabled={!orden.trim()}>Pedir</button>
            </form>
          )}
          <button className="reunion-terminar" disabled={cerrando} onClick={() => void terminar()}>{cerrando ? 'Haciendo el resumen…' : 'Terminar y resumir'}</button>
        </div>
      )}

      {final && (
        <div className="reunion-final">
          {final.resumen ? <pre>{final.resumen}</pre> : <p className="reunion-ayuda">No hubo conversación que resumir.</p>}
          {final.archivo && <p className="reunion-ayuda">Guardado en: {final.archivo}</p>}
          <button onClick={cerrar}>Cerrar</button>
        </div>
      )}

      {estado.length > 0 && <div className="reunion-estado">{estado.map((t) => <p key={t}>{t}</p>)}</div>}
    </div>
  )
}
