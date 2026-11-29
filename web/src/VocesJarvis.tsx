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
  const paises = ['Todos', ...new Set(lista.voces.map((v) => v.pais))]
  const vista = lista.voces.filter((v) => (genero === 'todas' || v.genero === genero || v.motor !== 'neural') && (pais === 'Todos' || v.pais === pais))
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
      <ClonarVoz motores={lista.motores} onLista={() => void leer()} />
      {error && <div className="item"><span className="bad small" role="alert">{error}</span></div>}
    </>
  )
}

/** Clonar una voz: un audio de 10 a 30 s (subido o grabado aquí), solo con permiso de quien habla. */
function ClonarVoz({ motores, onLista }: { motores: Lista['motores']; onLista(): void }) {
  const [nombre, setNombre] = useState('Mi voz')
  const [genero, setGenero] = useState<'mujer' | 'varon'>('varon')
  const [motor, setMotor] = useState<'local' | 'elevenlabs'>(motores.elevenlabs ? 'elevenlabs' : 'local')
  const [permiso, setPermiso] = useState(false)
  const [audio, setAudio] = useState<Blob | null>(null)
  const [grabando, setGrabando] = useState(0)
  const [estado, setEstado] = useState('')
  const grabadora = useRef<MediaRecorder | null>(null)
  const reloj = useRef<number>(0)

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
        setAudio(new Blob(trozos, { type: g.mimeType || 'audio/webm' }))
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
  const clonar = async () => {
    if (!audio) return
    setEstado('Clonando la voz… (sacar la voz de un video puede tardar unos minutos)')
    const r = await fetch('/api/voces/clonar', {
      method: 'POST',
      headers: { 'content-type': audio.type || 'audio/wav', 'x-nombre': encodeURIComponent(nombre.trim() || 'Mi voz'), 'x-motor': motor, 'x-genero': genero, 'x-permiso': permiso ? 'si' : 'no' },
      body: audio
    })
    const d = (await r.json().catch(() => ({}))) as { error?: string; local?: boolean }
    if (!r.ok) return setEstado(d.error ?? 'No se pudo clonar.')
    setAudio(null)
    setEstado(motor === 'local' && !d.local
      ? 'Voz guardada y elegida. Para que hable con ella, instala «Voz propia» abajo, en IA local.'
      : 'Listo: JARVIS ya habla con esa voz. Escúchala en la lista de arriba.')
    onLista()
  }

  return (
    <div className="item">
      <div className="fila">
        <div className="fila-nombre">
          <strong>Clonar una voz</strong>
          <span>Graba aquí o sube un audio o un <b>video</b> (de 30 s a varios minutos) donde se oiga hablar a la persona. JARVIS saca solo la voz: le quita la música, el ruido y los silencios. Con ElevenLabs la copia queda casi idéntica; en esta computadora es gratis y muy parecida (al instante con tarjeta NVIDIA o Mac M; sin ella, unos segundos por frase). Las voces clonadas sirven para JARVIS y para tus videos.</span>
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
        <button className={`boton${grabando ? ' grabando' : ''}`} onClick={() => void grabar()}>{grabando ? `Parar (${grabando} s)` : 'Grabar mi voz'}</button>
        <label className="boton">
          Subir un audio
          <input type="file" accept="audio/*,video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) { setAudio(f); setEstado('') } }} />
        </label>
        {audio && <audio controls src={URL.createObjectURL(audio)} />}
      </div>
      {!grabando && !audio && <p className="muted small voces-texto">Si grabas, lee esto: «Hola, soy yo. Estoy grabando mi voz para que mi asistente hable igual que yo, con calma y con ganas, como cuando converso con un amigo.»</p>}
      <label className="fila voces-permiso">
        <input type="checkbox" checked={permiso} onChange={(e) => setPermiso(e.target.checked)} />
        <span>Es mi voz, o su dueño me dio permiso de clonarla.</span>
      </label>
      <div className="fila">
        <button className="boton primario" disabled={!audio || !permiso || estado.startsWith('Clonando la voz')} onClick={() => void clonar()}>Clonar y usar</button>
        {estado && <span className="muted small" role="status">{estado}</span>}
      </div>
    </div>
  )
}
