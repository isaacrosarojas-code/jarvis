import { useEffect, useRef, useState } from 'react'
import { FOTO_ROSTRO, FOTOS_MAX, QUE_FOTO, rostroListo, type VistaRostro } from '../../shared/rostro'
import { VIDEO_REFERENCIA } from '../../shared/referencias'
import { api } from './api'
import { Icono } from './Iconos'
import { subir } from './web'

/**
 * «Mi rostro» (`server/rostro.ts`): tus fotos y un video tuyo, para los videos donde sales tú. JARVIS te cambia de ropa, de
 * peinado, de fondo y de luz; tu cara se queda igual.
 */
const LADO = 2048
/** La foto derecha (con el giro del celular ya puesto), de un tamaño razonable y sin sus datos: ni dónde ni cuándo se tomó. */
async function limpia(a: File): Promise<Blob> {
  const m = await createImageBitmap(a, { imageOrientation: 'from-image' })
  const k = Math.min(1, LADO / Math.max(m.width, m.height)), c = new OffscreenCanvas(Math.round(m.width * k), Math.round(m.height * k))
  c.getContext('2d')!.drawImage(m, 0, 0, c.width, c.height)
  m.close()
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.94 })
}

export function Rostro({ v, onCambia }: { v: VistaRostro | undefined; onCambia(v: VistaRostro): void }) {
  const [permiso, setPermiso] = useState(false)
  const [ocupado, setOcupado] = useState('')
  const [error, setError] = useState('')
  const elegir = useRef<HTMLInputElement>(null)
  useEffect(() => setPermiso(!!v?.permiso), [v?.permiso])
  if (!v) return null

  async function pedir(ruta: string, cuerpo: object) {
    try {
      onCambia(await api<VistaRostro>(ruta, cuerpo))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  async function archivos(lista: Iterable<File>) {
    setError('')
    for (const a of lista) {
      const foto = FOTO_ROSTRO.test(a.name)
      if (!foto && !VIDEO_REFERENCIA.test(a.name)) {
        setError(`«${a.name}» no sirve: sube fotos JPG, PNG o WEBP, o un video MP4 o MOV.`)
        continue
      }
      setOcupado(a.name)
      try {
        const res = await subir(`/api/upload?name=${encodeURIComponent(foto ? a.name.replace(/\.\w+$/, '.jpg') : a.name)}`, foto ? await limpia(a) : a)
        const d = (await res.json()) as { path?: string; error?: string }
        if (!res.ok || !d.path) throw new Error(d.error ?? 'No se pudo subir.')
        await pedir('/api/rostro', { ruta: d.path, permiso })
      } catch (e) {
        setError(e instanceof Error && e.name !== 'InvalidStateError' ? e.message : `No pude abrir «${a.name}».`)
      }
    }
    setOcupado('')
  }

  return (
    <section className="rostro" id="mi-rostro" aria-labelledby="mi-rostro-t">
      <div className="rostro-dice">
        <h2 id="mi-rostro-t">Mi rostro</h2>
        <p>{rostroListo(v) ? 'Listo. En cada referencia puedes elegir que salgas tú.' : 'Para que en tus videos salgas tú y JARVIS no invente a nadie.'}</p>
        <p className="muted small">Sube de 3 a 6 fotos con buena luz: de frente, de lado, sonriendo y una de tus manos. También un video tuyo hablando. JARVIS te cambia de ropa, de peinado, de fondo y mejora la luz; tu cara no la cambia.</p>
        <p className="muted small">Se quedan en esta computadora. Solo cuando pides un video contigo, van a ChatGPT y a Gemini para hacer las imágenes.</p>
      </div>
      <ul className="rostro-fotos">
        {v.fotos.map((f) => (
          <li key={f.id}>
            <img src={`/api/rostro/${f.id}`} alt={`Tu foto: ${QUE_FOTO.find((q) => q.id === f.que)?.nombre.toLowerCase()}`} loading="lazy" />
            <div role="group" aria-label="Qué se ve en esta foto">
              <button className="ghost small" title="Cambiar qué se ve en ella" onClick={() => void pedir('/api/rostro/que', { id: f.id, que: QUE_FOTO[(QUE_FOTO.findIndex((q) => q.id === f.que) + 1) % QUE_FOTO.length].id })}>{QUE_FOTO.find((q) => q.id === f.que)?.nombre}</button>
              <button className="ghost small" aria-label="Quitar esta foto" title="Quitar" onClick={() => void pedir('/api/rostro/quitar', { id: f.id })}><Icono de="basura" /></button>
            </div>
          </li>
        ))}
        {v.video && (
          <li>
            <video src="/api/rostro/video" muted playsInline preload="metadata" aria-label="Tu video" onPointerEnter={(e) => void e.currentTarget.play().catch(() => {})} onPointerLeave={(e) => e.currentTarget.pause()} />
            <div><span className="muted small">Tu video</span><button className="ghost small" aria-label="Quitar tu video" title="Quitar" onClick={() => void pedir('/api/rostro/quitar', { id: 'video' })}><Icono de="basura" /></button></div>
          </li>
        )}
        {v.fotos.length < FOTOS_MAX && (
          <li className="rostro-mas">
            <button disabled={!permiso || !!ocupado} onClick={() => elegir.current?.click()}><Icono de="importar" />{ocupado ? 'Subiendo…' : 'Subir fotos o un video'}</button>
          </li>
        )}
      </ul>
      {!v.permiso && (
        <label className="rostro-permiso">
          <input type="checkbox" checked={permiso} onChange={(e) => setPermiso(e.target.checked)} /> Soy yo, o tengo el permiso de esta persona, y es mayor de edad.
        </label>
      )}
      {error && <p className="bad" role="alert">{error}</p>}
      <input ref={elegir} type="file" accept="image/jpeg,image/png,image/webp,video/*" multiple hidden onChange={(e) => { void archivos([...(e.target.files ?? [])]); e.target.value = '' }} />
    </section>
  )
}
