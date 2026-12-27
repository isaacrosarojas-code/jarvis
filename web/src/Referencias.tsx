import { type DragEvent, type FormEvent, useEffect, useRef, useState } from 'react'
import { enlaceDeVideo, pedidoConReferencia, VIDEO_REFERENCIA, type Referencia, type VistaReferencias } from '../../shared/referencias'
import { api } from './api'
import { Confirm } from './Confirm'
import { abrirBorrador } from './Estilos'
import { Icono } from './Iconos'
import './Referencias.css'
import { Rostro } from './Rostro'
import { Segmento } from './Segmento'
import { subir } from './web'
import { rostroListo, type VistaRostro } from '../../shared/rostro'

/**
 * Videos de referencia (`server/referencias.ts`): subes uno que te gusta o pegas su enlace, JARVIS mide cómo está editado
 * y con «Hacer un video así» empieza el tuyo con ese estilo (skill `como-tu-referencia`).
 */
const coma = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')
const imagen = (r: Referencia, cual: string) => `/api/referencias/${r.id}/${cual}?t=${r.medido ?? 0}`

/** Lo medido, dicho para quien no es editor. */
function datos(r: Referencia): { que: string; vale: string }[] {
  const f = r.ficha
  if (!f) return []
  return [
    { que: 'Dura', vale: `${Math.round(f.duracion)} s` },
    { que: 'Ritmo', vale: f.cortes ? `algo cambia cada ${coma(f.cada)} s` : 'una sola toma' },
    ...(f.habla ? [{ que: 'Voz', vale: f.habla > 175 ? 'rápida' : f.habla < 125 ? 'pausada' : 'normal' }] : []),
    ...(f.bpm ? [{ que: 'Música', vale: `${f.bpm} golpes por minuto` }] : []),
    { que: 'Letras', vale: f.letras ? 'con subtítulos' : 'sin subtítulos' }
  ]
}

function Tarjeta({ r, conRostro, onHacer, onQuitar, onOtraVez }: { r: Referencia; conRostro: boolean; onHacer(yo: boolean): void; onQuitar(): void; onOtraVez(): void }) {
  const [abierta, setAbierta] = useState(false)
  // No siempre sale una cara: por defecto, solo la referencia.
  const [quien, setQuien] = useState<'ref' | 'yo'>('ref')
  const f = r.ficha
  return (
    <li className={`ref-tarjeta ${r.estado}`}>
      <div className="ref-portada">
        {r.estado === 'lista' ? (
          <video src={imagen(r, 'video')} poster={imagen(r, 'portada')} muted loop playsInline preload="none" onPointerEnter={(e) => void e.currentTarget.play().catch(() => {})} onPointerLeave={(e) => e.currentTarget.pause()} aria-label={`Vista previa de ${r.nombre}`} />
        ) : (
          <Icono de={r.estado === 'error' ? 'alerta' : 'video'} />
        )}
      </div>
      <div className="ref-cuerpo">
        <h2>{r.nombre || 'Nueva referencia'}</h2>
        {r.estado === 'estudiando' && <p className="muted" role="status"><span className="ref-punto" aria-hidden="true" /> {r.paso ? `${r.paso[0].toUpperCase()}${r.paso.slice(1)}` : 'En la fila…'}</p>}
        {r.estado === 'error' && <p className="bad">{r.error}</p>}
        {f && (
          <>
            {f.formato && <p className="ref-formato">{f.formato}</p>}
            <dl>{datos(r).map((d) => <div key={d.que}><dt>{d.que}</dt><dd>{d.vale}</dd></div>)}</dl>
            <div className="ref-paleta" role="img" aria-label={`Sus colores: ${f.paleta.join(', ')}`}>{f.paleta.map((c, i) => <span key={i} style={{ background: c }} />)}</div>
          </>
        )}
        {r.estado === 'lista' && (
          <div className="ref-quien">
            <Segmento<'ref' | 'yo'> valor={quien} label="Quién sale en tu video" opciones={[{ id: 'ref', texto: 'Solo la referencia' }, { id: 'yo', texto: 'Con mi rostro' }]} onCambio={setQuien} />
          </div>
        )}
        <div className="ref-botones">
          {r.estado === 'lista' && <button className="primary" onClick={() => onHacer(quien === 'yo')}><Icono de="claqueta" /> {quien === 'yo' && !conRostro ? 'Primero sube tus fotos' : 'Hacer un video así'}</button>}
          {r.estado === 'lista' && <button className="ghost" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>{abierta ? 'Ocultar' : 'Ver cómo está hecho'}</button>}
          {r.estado === 'error' && <button className="ghost" onClick={onOtraVez}>Intentar otra vez</button>}
          <button className="ghost ref-quitar" aria-label={`Quitar ${r.nombre}`} title="Quitar" onClick={onQuitar}><Icono de="basura" /></button>
        </div>
      </div>
      {abierta && f && (
        <div className="ref-ficha">
          {f.gancho && <p><b>Empieza diciendo:</b> «{f.gancho}»</p>}
          <figure><figcaption>Sus planos, con el segundo en que entran y lo que duran</figcaption><img src={imagen(r, 'hoja')} alt="Un cuadro de cada plano del video" loading="lazy" /></figure>
          {f.pasos && <figure><figcaption>Cada cambio, cuadro por cuadro: cómo pasa de una toma a otra</figcaption><img src={imagen(r, 'pasos')} alt="Los cambios del video, cuadro por cuadro" loading="lazy" /></figure>}
          <figure><figcaption>Los primeros 3 segundos, cuadro por cuadro</figcaption><img src={imagen(r, 'gancho')} alt="Los primeros tres segundos del video" loading="lazy" /></figure>
          {f.letras && <figure><figcaption>Sus letras, de cerca</figcaption><img src={imagen(r, 'letra')} alt="Los subtítulos del video, ampliados" loading="lazy" /></figure>}
        </div>
      )}
    </li>
  )
}

export function Referencias() {
  const [v, setV] = useState<VistaReferencias>()
  const [enlace, setEnlace] = useState('')
  const [subiendo, setSubiendo] = useState('')
  const [error, setError] = useState('')
  const [encima, setEncima] = useState(false)
  const elegir = useRef<HTMLInputElement>(null)
  const [quitando, setQuitando] = useState<Referencia>()
  const [rostro, setRostro] = useState<VistaRostro>()
  useEffect(() => void api<VistaRostro>('/api/rostro').then(setRostro, () => {}), [])

  const estudia = v?.lista.some((r) => r.estado === 'estudiando')
  useEffect(() => {
    const leer = () => api<VistaReferencias>('/api/referencias').then(setV, (e) => setError(e.message))
    void leer()
    const t = setInterval(leer, estudia ? 1500 : 15_000)
    return () => clearInterval(t)
  }, [estudia])

  async function pedir(ruta: string, cuerpo: object) {
    setError('')
    try {
      setV(await api<VistaReferencias>(ruta, cuerpo))
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    }
  }

  async function archivos(lista: Iterable<File>) {
    for (const a of lista) {
      if (!VIDEO_REFERENCIA.test(a.name)) {
        setError(`«${a.name}» no es un video. Sirven MP4, MOV, WEBM y MKV.`)
        continue
      }
      setSubiendo(a.name)
      setError('')
      try {
        const res = await subir(`/api/upload?name=${encodeURIComponent(a.name)}`, a)
        const d = (await res.json()) as { path?: string; error?: string }
        if (!res.ok || !d.path) throw new Error(d.error ?? 'No se pudo subir ese video.')
        await pedir('/api/referencias', { ruta: d.path })
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      }
    }
    setSubiendo('')
  }

  async function conEnlace(e?: FormEvent) {
    e?.preventDefault()
    if (!enlaceDeVideo(enlace)) return setError('Pega el enlace completo del video, con https://')
    if (await pedir('/api/referencias', { enlace })) setEnlace('')
  }

  const soltar = (e: DragEvent) => {
    e.preventDefault()
    setEncima(false)
    if (e.dataTransfer.files.length) return void archivos([...e.dataTransfer.files])
    const url = enlaceDeVideo(e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'))
    if (url) void pedir('/api/referencias', { enlace: url })
  }

  async function hacer(r: Referencia, yo: boolean) {
    if (yo && !rostroListo(rostro)) return document.getElementById('mi-rostro')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    try {
      const { carpeta } = await api<{ carpeta: string }>('/api/referencias/carpeta', { id: r.id })
      abrirBorrador('como-tu-referencia', pedidoConReferencia(r, carpeta, yo ? rostro!.carpeta : undefined))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="referencias">
      <header>
        <h1>Videos de referencia</h1>
        <p className="muted">Sube un video que te guste y JARVIS edita los tuyos igual: el mismo ritmo, los mismos movimientos, las letras y los colores, con lo tuyo.</p>
      </header>
      <section
        className={`ref-subir${encima ? ' encima' : ''}`}
        aria-label="Agregar un video de referencia"
        onDragOver={(e) => { e.preventDefault(); setEncima(true) }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setEncima(false)}
        onDrop={soltar}
      >
        <Icono de="importar" />
        <div>
          <b>{subiendo ? `Subiendo ${subiendo}…` : encima ? 'Suéltalo aquí' : 'Suelta aquí tu video'}</b>
          <span className="muted small">MP4, MOV o WEBM. Mejor de menos de 3 minutos.</span>
        </div>
        <button className="primary" disabled={!!subiendo} onClick={() => elegir.current?.click()}>Elegir un video</button>
        <input ref={elegir} type="file" accept="video/*,.mkv" multiple hidden onChange={(e) => { void archivos([...(e.target.files ?? [])]); e.target.value = '' }} />
        <form onSubmit={conEnlace}>
          <input value={enlace} onChange={(e) => setEnlace(e.target.value)} placeholder="O pega un enlace de TikTok, Instagram o YouTube" aria-label="Enlace del video de referencia" />
          <button className="ghost" disabled={!enlace.trim()}>Estudiar</button>
        </form>
      </section>
      {error && <p className="bad" role="alert">{error}</p>}
      <Rostro v={rostro} onCambia={setRostro} />
      {v && !v.lista.length && (
        <ol className="ref-pasos">
          <li><b>1. Subes la referencia.</b> Un reel, un anuncio o un TikTok que quieras igualar.</li>
          <li><b>2. JARVIS la estudia.</b> Mide cada cuánto corta, cómo se mueve, sus letras, sus colores y su música. No gasta nada.</li>
          <li><b>3. Dices de qué va el tuyo.</b> Con tus tomas y fotos, o con imágenes de ChatGPT y clips de Gemini. Al final ves los dos lado a lado.</li>
        </ol>
      )}
      {!!v?.lista.length && <ul className="ref-lista">{v.lista.map((r) => <Tarjeta key={r.id} r={r} conRostro={rostroListo(rostro)} onHacer={(yo) => void hacer(r, yo)} onQuitar={() => setQuitando(r)} onOtraVez={() => void pedir('/api/referencias/otra-vez', { id: r.id })} />)}</ul>}
      {!!v?.lista.length && <p className="muted small">Se copia la forma de editar. Las tomas, la voz, la canción y la marca de la referencia no entran en tu video.</p>}
      {quitando && (
        <Confirm title={`¿Quitar «${quitando.nombre || 'esta referencia'}»?`} action="Quitar" danger onClose={() => setQuitando(undefined)} onConfirm={async () => setV(await api<VistaReferencias>('/api/referencias/quitar', { id: quitando.id }))}>
          <p>Se borra de JARVIS. Los videos que ya hiciste con ella se quedan.</p>
        </Confirm>
      )}
    </div>
  )
}
