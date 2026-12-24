import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { useEstilo } from '../estilos'
import { useNombreAsistente } from '../lib/useAsistente'
import { BRIDGE_HTTP_URL } from '../config'

/**
 * Caja para escribirle a JARVIS cuando no puedes hablar (ruido, de noche...), y para darle archivos: fotos, capturas,
 * videos, audios o documentos con el clip, pegándolos (Ctrl+V) o arrastrándolos a la ventana. Cada archivo se guarda en
 * la carpeta de datos del asistente (`/adjunto` del puente) y el mensaje lleva su ruta, «[Adjunto: …]», para que el
 * cerebro lo abra con sus herramientas. Enter envía; Shift+Enter, otra línea.
 */
type Adjunto = { id: string; archivo: File; vista?: string; estado: 'listo' | 'subiendo' | 'error'; error?: string }

/** En «Hoy», con la caja vacía: lo que más se le pregunta, a un toque. */
const PREGUNTAS = ['¿Qué tengo pendiente?', '¿Cómo van mis videos?']
const MAX = 500 * 1024 * 1024
const tipoDe = (f: File) => (f.type.startsWith('image/') ? 'imagen' : f.type.startsWith('video/') ? 'video' : f.type.startsWith('audio/') ? 'audio' : 'documento')
const peso = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`)

async function subir(f: File): Promise<string> {
  const r = await fetch(`${BRIDGE_HTTP_URL}/adjunto`, {
    method: 'POST',
    headers: { 'content-type': f.type || 'application/octet-stream', 'x-nombre': encodeURIComponent(f.name || 'archivo') },
    body: f,
  })
  const d = (await r.json().catch(() => ({}))) as { ruta?: string; error?: string }
  if (!r.ok || !d.ruta) throw new Error(d.error || 'No se pudo guardar el archivo.')
  return d.ruta
}

export function Escribir({ onSend }: { onSend: (text: string) => void }) {
  const phase = useStore((s) => s.phase)
  const deHoy = useEstilo().hud === 'hoy'
  const asistente = useNombreAsistente()
  const [texto, setTexto] = useState('')
  const [adjuntos, setAdjuntos] = useState<Adjunto[]>([])
  const [arrastrando, setArrastrando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const elegir = useRef<HTMLInputElement>(null)

  const agregar = (lista: FileList | File[]) => {
    const nuevos = [...lista].slice(0, 10).map((archivo) => ({
      id: `${Date.now()}-${Math.random()}`,
      archivo,
      vista: archivo.type.startsWith('image/') ? URL.createObjectURL(archivo) : undefined,
      estado: archivo.size > MAX ? ('error' as const) : ('listo' as const),
      error: archivo.size > MAX ? 'Pasa de 500 MB' : undefined,
    }))
    setAdjuntos((a) => [...a, ...nuevos].slice(0, 10))
  }
  const quitar = (id: string) => setAdjuntos((a) => a.filter((x) => (x.id === id && x.vista && URL.revokeObjectURL(x.vista), x.id !== id)))

  // Arrastrar archivos a cualquier parte de la ventana.
  useEffect(() => {
    const sobre = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setArrastrando(true) } }
    const fuera = (e: DragEvent) => { if (!e.relatedTarget) setArrastrando(false) }
    const soltar = (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return
      e.preventDefault()
      setArrastrando(false)
      agregar(e.dataTransfer.files)
    }
    window.addEventListener('dragover', sobre)
    window.addEventListener('dragleave', fuera)
    window.addEventListener('drop', soltar)
    return () => { window.removeEventListener('dragover', sobre); window.removeEventListener('dragleave', fuera); window.removeEventListener('drop', soltar) }
  }, [])

  if (phase === 'offline' || phase === 'boot') return null

  const mandar = async () => {
    const t = texto.trim()
    const validos = adjuntos.filter((a) => a.estado !== 'error')
    if ((!t && !validos.length) || enviando) return
    setEnviando(true)
    try {
      const lineas: string[] = []
      for (const a of validos) {
        setAdjuntos((l) => l.map((x) => (x.id === a.id ? { ...x, estado: 'subiendo' } : x)))
        try {
          const ruta = await subir(a.archivo)
          lineas.push(`[Adjunto: ${ruta} (${tipoDe(a.archivo)}, ${a.archivo.name}, ${peso(a.archivo.size)})]`)
        } catch (e) {
          setAdjuntos((l) => l.map((x) => (x.id === a.id ? { ...x, estado: 'error', error: e instanceof Error ? e.message : 'Falló' } : x)))
          return
        }
      }
      onSend([t || 'Mira lo que te adjunto y dime qué ves.', ...lineas].join('\n'))
      setTexto('')
      adjuntos.forEach((a) => a.vista && URL.revokeObjectURL(a.vista))
      setAdjuntos([])
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form
      className={`escribir${arrastrando ? ' arrastrando' : ''}${adjuntos.length ? ' con-adjuntos' : ''}`}
      onSubmit={(e) => { e.preventDefault(); void mandar() }}
    >
      {adjuntos.length > 0 && (
        <div className="escribir-adjuntos">
          {adjuntos.map((a) => (
            <span key={a.id} className={`adjunto ${a.estado}`} title={a.error ?? a.archivo.name}>
              {a.vista ? <img src={a.vista} alt="" /> : <span className="adjunto-tipo">{tipoDe(a.archivo).slice(0, 3).toUpperCase()}</span>}
              <span className="adjunto-nombre">{a.estado === 'subiendo' ? 'Subiendo…' : a.error ?? a.archivo.name}</span>
              <button type="button" aria-label={`Quitar ${a.archivo.name}`} onClick={() => quitar(a.id)}>×</button>
            </span>
          ))}
        </div>
      )}
      <div className="escribir-fila">
        <button type="button" className="escribir-clip" aria-label="Adjuntar fotos, videos o archivos" title="Adjuntar fotos, videos, audios o documentos (también puedes pegarlos con Ctrl+V o arrastrarlos)" onClick={() => elegir.current?.click()}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>
        </button>
        <input ref={elegir} type="file" multiple hidden onChange={(e) => { if (e.target.files) agregar(e.target.files); e.target.value = '' }} />
        <textarea
          value={texto}
          rows={1}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void mandar() } }}
          onPaste={(e) => {
            const archivos = [...e.clipboardData.files]
            if (archivos.length) { e.preventDefault(); agregar(archivos) }
          }}
          placeholder={arrastrando ? 'Suelta aquí tus archivos…' : deHoy ? `Di «Oye ${asistente}» o escríbeme` : 'Escríbele a JARVIS, pega una foto o arrastra un archivo…'}
          spellCheck={false}
          autoComplete="off"
        />
        {deHoy && !texto && !adjuntos.length && phase === 'dormant' && PREGUNTAS.map((q) => <button key={q} type="button" className="escribir-pregunta" onClick={() => onSend(q)}>{q}</button>)}
        <button type="submit" disabled={enviando || (!texto.trim() && !adjuntos.some((a) => a.estado !== 'error'))}>{enviando ? 'SUBIENDO' : 'ENVIAR'}</button>
      </div>
    </form>
  )
}
