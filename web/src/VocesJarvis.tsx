/**
 * Opciones → Asistente → «Voz de JARVIS»: elige con qué voz habla (neurales de cada país, de mujer y de varón, también
 * tiernas, y las que clones), escúchala antes y clona una nueva desde un audio o grabándote aquí mismo. Todo lo hace el
 * asistente (`asistente/local/voces.mjs`) por `/api/voces` (`server/dictado.ts`).
 */
import { useEffect, useRef, useState } from 'react'
import { Desplegable } from './Desplegable'
import { Segmento } from './Segmento'
import './VocesJarvis.css'

interface Voz { id: string; nombre: string; pais: string; genero: string; motor: 'neural' | 'clonada' | 'elevenlabs'; etiquetas: string[] }
interface Lista { elegida: string | null; voces: Voz[]; motores: { neural: boolean; local: boolean; elevenlabs: boolean } }

const FRASE = 'Buenas tardes. Ya revisé tus pendientes y todo está en orden. ¿Quieres que empiece con lo de hoy?'

export function VocesJarvis() {
  const [lista, setLista] = useState<Lista | null>(null)
  const [error, setError] = useState('')
  const [genero, setGenero] = useState<'todas' | 'mujer' | 'varon'>('todas')
  const [pais, setPais] = useState('Todos')
  const [sonando, setSonando] = useState('')
  const audio = useRef<HTMLAudioElement | null>(null)

  // La voz propia (Chatterbox) es la que hace hablar a las voces clonadas en esta computadora: si falta, se instala aquí
  // mismo (Opciones → IA local hace lo mismo) y mientras tanto se oye la muestra original.
  const [instalacion, setInstalacion] = useState<{ que: string; hecho: number; total: number; estado: string; error?: string } | null>(null)
  const mirarInstalacion = async () => {
    const d = (await fetch('/api/asistente/ia-local').then((r) => r.json()).catch(() => null)) as { tarea?: typeof instalacion; vozPropia?: { instalada: boolean } } | null
    const t = d?.tarea && /voz propia/i.test(d.tarea.que) ? d.tarea : null
    setInstalacion(t)
    if (t?.estado === 'trabajando') window.setTimeout(() => void mirarInstalacion(), 4000)
    else if (t?.estado === 'listo' || d?.vozPropia?.instalada) void leer()
  }
  const instalarVozPropia = async () => {
    setError('')
    const r = await fetch('/api/asistente/ia-local/voz-propia', { method: 'POST' })
    if (!r.ok) return setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'No se pudo empezar a instalar el motor de voz.')
    void mirarInstalacion()
  }
  useEffect(() => { void mirarInstalacion() }, [])
  /** La muestra con la que se clonó: su voz original, ya limpia. */
  const original = async (v: Voz) => {
    audio.current?.pause()
    const clave = `orig-${v.id}`
    if (sonando === clave) return setSonando('')
    setSonando(clave); setError('')
    const a = new Audio(`/api/voces/muestra?id=${encodeURIComponent(v.id)}`)
    audio.current = a
    a.onended = () => setSonando('')
    a.onerror = () => { setSonando(''); setError('No encontré la muestra de esa voz.') }
    await a.play().catch(() => setSonando(''))
  }

  const leer = () => fetch('/api/voces').then(async (r) => {
    const d = (await r.json()) as Lista & { error?: string }
    if (!r.ok) throw new Error(d.error)
    setLista(d)
  }).catch((e: Error) => setError(e.message || 'El asistente está apagado: enciéndelo arriba para elegir su voz.'))
  useEffect(() => { void leer() }, [])

  const probar = async (v: Voz) => {
    audio.current?.pause()
    setSonando(v.id); setError('')
    try {
      const r = await fetch('/api/voces/probar', { method: 'POST', body: JSON.stringify({ id: v.id, texto: FRASE }) })
      if (!r.ok) throw new Error(await r.text())
      const a = new Audio(URL.createObjectURL(await r.blob()))
      audio.current = a
      a.onended = () => setSonando('')
      await a.play()
    } catch (e) {
      setSonando('')
      setError(e instanceof Error ? e.message : 'No se pudo probar esa voz.')
    }
  }
  const usar = async (id: string | null) => {
    setError('')
    const r = await fetch('/api/voces/elegir', { method: 'POST', body: JSON.stringify({ id }) })
    if (!r.ok) setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'No se pudo elegir.')
    else void leer()
  }

  if (!lista) return <div className="item">{error ? <span className="bad small">{error}</span> : <span className="muted">Cargando las voces…</span>}</div>
  const paises = ['Todos', ...new Set(lista.voces.filter((v) => v.motor === 'neural').map((v) => v.pais))]
  const vista = lista.voces.filter((v) => v.motor === 'neural' && (genero === 'todas' || v.genero === genero) && (pais === 'Todos' || v.pais === pais))
  const clones = lista.voces.filter((v) => v.motor !== 'neural')
  const borrar = async (v: Voz) => {
    if (!window.confirm(`¿Borrar la voz clonada «${v.nombre}»? No se puede deshacer.`)) return
    setError('')
    const r = await fetch('/api/voces/borrar', { method: 'POST', body: JSON.stringify({ id: v.id }) })
    if (!r.ok) setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'No se pudo borrar.')
    void leer()
  }
  const actual = lista.voces.find((v) => v.id === lista.elegida)
  return (
    <>
      <div className="item">
        <div className="fila">
          <div className="fila-nombre">
            <strong>Voz de JARVIS · {actual ? actual.nombre : 'la de siempre'}</strong>
            <span>{lista.voces.filter((v) => v.motor === 'neural').length} voces neurales muy fluidas (necesitan internet; sin él, habla con la voz local). Se escuchan antes de elegir.</span>
          </div>
          {actual && <button className="boton" onClick={() => void usar(null)} title="Vuelve a ElevenLabs o a la voz local">Quitar</button>}
        </div>
        <div className="fila voces-filtros">
          <Segmento<'todas' | 'mujer' | 'varon'> label="Mujer o varón" valor={genero} onCambio={setGenero} opciones={[{ id: 'todas', texto: 'Todas' }, { id: 'mujer', texto: 'Mujer' }, { id: 'varon', texto: 'Varón' }]} />
          <Desplegable nombre="País" valor={pais} opciones={paises.map((p) => ({ value: p, label: p }))} onCambio={setPais} />
        </div>
        <ul className="voces-lista">
          {vista.map((v) => (
            <li key={v.id} className={v.id === lista.elegida ? 'on' : ''}>
              <div>
                <strong>{v.nombre}</strong>
                <span>{v.pais}{v.genero ? ` · ${v.genero === 'mujer' ? 'mujer' : 'varón'}` : ''}{v.etiquetas.length ? ` · ${v.etiquetas.join(', ')}` : ''}</span>
              </div>
              <button className="boton" disabled={!!sonando && sonando !== v.id} onClick={() => sonando === v.id ? (audio.current?.pause(), setSonando('')) : void probar(v)}>
                {sonando === v.id ? 'Parar' : 'Escuchar'}
              </button>
              <button className="boton" disabled={v.id === lista.elegida} onClick={() => void usar(v.id)}>{v.id === lista.elegida ? 'En uso' : 'Usar'}</button>
            </li>
          ))}
        </ul>
      </div>
      <div className="item">
        <div className="fila">
          <div className="fila-nombre">
            <strong>Tus voces clonadas ({clones.length})</strong>
            <span>{clones.length ? '«Escuchar»: cómo dice una frase nueva. «Original»: la voz con la que la clonaste, para comparar. Sirven para JARVIS y para tus videos (en el menú de voces, «Voces de JARVIS»).' : 'Todavía no clonas ninguna. Clona abajo todas las que quieras: cada una se guarda aparte.'}</span>
          </div>
        </div>
        {clones.some((v) => v.motor !== 'elevenlabs') && !lista.motores.local && (
          <div className="fila voces-aviso">
            {instalacion?.estado === 'trabajando'
              ? <span className="small">Instalando el motor de voz para que tus voces clonadas hablen: paso {instalacion.hecho + 1} de {instalacion.total} (unos 3 GB, solo la primera vez; puede tardar 10 a 20 minutos). Mientras, con «Original» oyes la voz que clonaste.</span>
              : <>
                  <span className="small">{instalacion?.estado === 'error' ? `No se pudo instalar el motor de voz: ${instalacion.error ?? ''}` : 'Para que tus voces clonadas hablen falta su motor de voz: gratis, en tu computadora, unos 3 GB una sola vez. Es solo la voz: sirve igual si JARVIS piensa con Claude o con la IA local, y también para tus videos.'}</span>
                  <button className="boton primario" onClick={() => void instalarVozPropia()}>{instalacion?.estado === 'error' ? 'Reintentar' : 'Instalar ahora'}</button>
                </>}
          </div>
        )}
        {clones.length > 0 && (
          <ul className="voces-lista anchas">
            {clones.map((v) => (
              <li key={v.id} className={v.id === lista.elegida ? 'on' : ''}>
                <div>
                  <strong>{v.nombre}</strong>
                  <span>{v.motor === 'elevenlabs' ? 'ElevenLabs' : 'En esta computadora'}{v.genero ? ` · ${v.genero === 'mujer' ? 'mujer' : 'varón'}` : ''}</span>
                </div>
                <button className="boton" disabled={(!!sonando && sonando !== v.id) || (v.motor !== 'elevenlabs' && !lista.motores.local)} title={v.motor !== 'elevenlabs' && !lista.motores.local ? 'Falta instalar el motor de voz (arriba)' : ''} onClick={() => sonando === v.id ? (audio.current?.pause(), setSonando('')) : void probar(v)}>
                  {sonando === v.id ? 'Parar' : 'Escuchar'}
                </button>
                <button className="boton" disabled={!!sonando && sonando !== `orig-${v.id}`} onClick={() => void original(v)}>{sonando === `orig-${v.id}` ? 'Parar' : 'Original'}</button>
                <button className="boton" disabled={v.id === lista.elegida} onClick={() => void usar(v.id)}>{v.id === lista.elegida ? 'En uso' : 'Usar'}</button>
                <button className="boton" title="Borrar esta voz clonada" onClick={() => void borrar(v)}>Borrar</button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <ClonarVoz motores={lista.motores} cuantas={clones.length} onLista={() => void leer()} onFaltaVozPropia={() => { if (instalacion?.estado !== 'trabajando') void instalarVozPropia() }} />
      {error && <div className="item"><span className="bad small" role="alert">{error}</span></div>}
    </>
  )
}

interface Hablante { n: number; segundos: number; genero: string }
interface Detectadas { ficha: string; aislada: boolean; separada: boolean; hablantes: Hablante[] }

/**
 * Clonar voces: sube un audio o un video (o grábate). JARVIS le quita la música y separa cada persona que habla; eliges
 * cuál clonar (o varias, una tras otra). Cada voz clonada se guarda aparte. Solo con permiso de quien habla.
 */
function ClonarVoz({ motores, cuantas, onLista, onFaltaVozPropia }: { motores: Lista['motores']; cuantas: number; onLista(): void; onFaltaVozPropia(): void }) {
  const [nombre, setNombre] = useState(`Voz ${cuantas + 1}`)
  const [genero, setGenero] = useState<'mujer' | 'varon'>('varon')
  const [motor, setMotor] = useState<'local' | 'elevenlabs'>(motores.elevenlabs ? 'elevenlabs' : 'local')
  const [permiso, setPermiso] = useState(false)
  const [audio, setAudio] = useState<Blob | null>(null)
  const [grabando, setGrabando] = useState(0)
  const [estado, setEstado] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [detectadas, setDetectadas] = useState<Detectadas | null>(null)
  const [hechas, setHechas] = useState<Record<number, string>>({})
  const [oyendo, setOyendo] = useState(0)
  const [entrada, setEntrada] = useState(0)
  const grabadora = useRef<MediaRecorder | null>(null)
  const reloj = useRef<number>(0)
  const reproductor = useRef<HTMLAudioElement | null>(null)
  // El nombre que se propone sigue la cuenta («Voz 3» si ya tienes dos), salvo que hayas escrito otro.
  useEffect(() => { setNombre((n) => (/^Voz \d+$/.test(n) ? `Voz ${cuantas + 1}` : n)) }, [cuantas])

  const nuevoArchivo = (b: Blob | null) => { setAudio(b); setDetectadas(null); setHechas({}); setEstado('') }
  const grabar = async () => {
    if (grabadora.current) return grabadora.current.stop()
    try {
      const flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      const g = new MediaRecorder(flujo)
      const trozos: Blob[] = []
      g.ondataavailable = (e) => trozos.push(e.data)
      g.onstop = () => {
        flujo.getTracks().forEach((t) => t.stop())
        clearInterval(reloj.current)
        grabadora.current = null
        setGrabando(0)
        nuevoArchivo(new Blob(trozos, { type: g.mimeType || 'audio/webm' }))
      }
      grabadora.current = g
      g.start()
      const inicio = Date.now()
      setGrabando(1)
      reloj.current = window.setInterval(() => {
        const s = Math.round((Date.now() - inicio) / 1000)
        setGrabando(Math.max(1, s))
        if (s >= 60) g.stop()
      }, 500)
    } catch {
      setEstado('No pude usar el micrófono. Revisa el permiso del micrófono o sube un audio.')
    }
  }

  /** Clona la voz `n` de las detectadas. */
  const clonarDetectada = async (d: Detectadas, h: Hablante, nombreVoz: string) => {
    setOcupado(true)
    setEstado(`Clonando «${nombreVoz}»…`)
    try {
      const r = await fetch('/api/voces/clonar', {
        method: 'POST',
        headers: { 'x-desde': `${d.ficha}:${h.n}`, 'x-nombre': encodeURIComponent(nombreVoz), 'x-motor': motor, 'x-genero': h.genero || genero, 'x-permiso': permiso ? 'si' : 'no' }
      })
      const j = (await r.json().catch(() => ({}))) as { error?: string; local?: boolean; nombre?: string; motor?: string; aviso?: string }
      if (!r.ok) return setEstado(j.error ?? 'No se pudo clonar.')
      setHechas((x) => ({ ...x, [h.n]: j.nombre ?? nombreVoz }))
      setEstado([
        `Listo: «${j.nombre ?? nombreVoz}» quedó guardada y JARVIS ya habla con ella.`,
        j.aviso ?? '',
        j.motor === 'local' && !j.local ? 'Ya empecé a instalar su motor de voz para que la escuches diciendo cualquier frase, con Claude o con la IA local (una sola vez, unos minutos); mientras, pulsa «Original» arriba.' : '',
        d.hablantes.length > 1 ? 'Puedes clonar también las otras voces.' : 'Sube otro audio o video para clonar otra voz.'
      ].filter(Boolean).join(' '))
      onLista()
      if (j.motor === 'local' && !j.local) onFaltaVozPropia()
    } finally { setOcupado(false) }
  }

  /** Sube el audio o video, separa las voces y, si hay una sola, la clona de una vez. */
  const buscar = async () => {
    if (!audio) return
    setOcupado(true)
    setEstado('Buscando las voces… (quitar la música de un video y separar a cada persona puede tardar unos minutos)')
    let d: Detectadas
    try {
      const r = await fetch('/api/voces/detectar', { method: 'POST', headers: { 'content-type': audio.type || 'application/octet-stream' }, body: audio })
      const j = (await r.json().catch(() => ({}))) as Detectadas & { error?: string }
      if (!r.ok) { setOcupado(false); return setEstado(j.error ?? 'No pude leer ese archivo.') }
      d = j
    } catch {
      setOcupado(false)
      return setEstado('El asistente está apagado: enciéndelo arriba para clonar la voz.')
    }
    setDetectadas(d)
    setHechas({})
    setOcupado(false)
    if (d.hablantes.length === 1) return clonarDetectada(d, d.hablantes[0], nombre.trim() || `Voz ${cuantas + 1}`)
    setEstado(`Encontré ${d.hablantes.length} personas hablando. Escucha cada voz y clona la que quieras (o todas): cada una se guarda con el nombre de arriba.`)
  }

  const oir = async (d: Detectadas, n: number) => {
    reproductor.current?.pause()
    if (oyendo === n) return setOyendo(0)
    setOyendo(n)
    const a = new Audio(`/api/voces/detectar/oir?ficha=${d.ficha}&n=${n}`)
    reproductor.current = a
    a.onended = () => setOyendo(0)
    a.onerror = () => { setOyendo(0); setEstado('Esa voz ya no está: vuelve a subir el archivo.') }
    await a.play().catch(() => setOyendo(0))
  }

  return (
    <div className="item">
      <div className="fila">
        <div className="fila-nombre">
          <strong>Clonar una voz</strong>
          <span>Graba aquí o sube un audio o un <b>video</b> (de 30 s a varios minutos). JARVIS le quita la música, el ruido y los silencios, y si hablan <b>varias personas</b> te muestra cada voz por separado para que clones la que quieras, o todas. En esta computadora es gratis (al instante con tarjeta NVIDIA o Mac M; sin ella, unos segundos por frase); con ElevenLabs, casi idéntica.</span>
        </div>
      </div>
      <div className="fila voces-filtros">
        <input className="campo" aria-label="Nombre de la voz" value={nombre} maxLength={40} onChange={(e) => setNombre(e.target.value)} />
        <Segmento<'mujer' | 'varon'> label="Mujer o varón" valor={genero} onCambio={setGenero} opciones={[{ id: 'mujer', texto: 'Mujer' }, { id: 'varon', texto: 'Varón' }]} />
        <Segmento<'local' | 'elevenlabs'> label="Dónde se clona" valor={motor} onCambio={setMotor} opciones={[
          { id: 'local', texto: 'En esta computadora' },
          { id: 'elevenlabs', texto: 'ElevenLabs', disabled: !motores.elevenlabs, title: motores.elevenlabs ? 'Usa tu cuenta de ElevenLabs' : 'Pon tu llave de ElevenLabs para usarlo' }
        ]} />
      </div>
      <div className="fila voces-filtros">
        <button className={`boton${grabando ? ' grabando' : ''}`} disabled={ocupado} onClick={() => void grabar()}>{grabando ? `Parar (${grabando} s)` : 'Grabar mi voz'}</button>
        <label className="boton">
          Subir audio o video
          <input key={entrada} type="file" accept="audio/*,video/*" hidden disabled={ocupado} onChange={(e) => { const f = e.target.files?.[0]; if (f) nuevoArchivo(f); setEntrada((k) => k + 1) }} />
        </label>
        {audio && <audio controls src={URL.createObjectURL(audio)} />}
      </div>
      {!grabando && !audio && <p className="muted small voces-texto">Si grabas, lee esto: «Hola, soy yo. Estoy grabando mi voz para que mi asistente hable igual que yo, con calma y con ganas, como cuando converso con un amigo.»</p>}
      <label className="fila voces-permiso">
        <input type="checkbox" checked={permiso} onChange={(e) => setPermiso(e.target.checked)} />
        <span>Son mis voces, o sus dueños me dieron permiso de clonarlas.</span>
      </label>
      {detectadas && detectadas.hablantes.length > 1 && (
        <ul className="voces-lista anchas">
          {detectadas.hablantes.map((h) => (
            <li key={h.n} className={hechas[h.n] ? 'on' : ''}>
              <div>
                <strong>Persona {h.n}{hechas[h.n] ? ` → «${hechas[h.n]}»` : ''}</strong>
                <span>{h.genero ? (h.genero === 'mujer' ? 'mujer · ' : 'varón · ') : ''}{Math.round(h.segundos)} s de voz{h.segundos < 15 ? ' (poca: mejor un audio más largo)' : ''}</span>
              </div>
              <button className="boton" onClick={() => void oir(detectadas, h.n)}>{oyendo === h.n ? 'Parar' : 'Escuchar'}</button>
              <button className="boton" disabled={ocupado || !permiso || !!hechas[h.n]} title={permiso ? '' : 'Primero marca el permiso'} onClick={() => void clonarDetectada(detectadas, h, nombre.trim() || `Voz ${cuantas + 1}`)}>{hechas[h.n] ? 'Clonada' : 'Clonar'}</button>
            </li>
          ))}
        </ul>
      )}
      <div className="fila">
        <button className="boton primario" disabled={!audio || !permiso || ocupado || !!detectadas} onClick={() => void buscar()}>{detectadas ? 'Voces encontradas' : 'Buscar voces y clonar'}</button>
        {estado && <span className="muted small" role="status">{estado}</span>}
      </div>
    </div>
  )
}
