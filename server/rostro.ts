import { randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, isAbsolute, join, resolve, sep } from 'node:path'
import { FOTO_ROSTRO, FOTOS_MAX, QUE_FOTO, type FotoRostro, type QueFoto, type VistaRostro } from '../shared/rostro.ts'
import { VIDEO_REFERENCIA } from '../shared/referencias.ts'
import { guardar } from './disco.ts'
import { servir } from './etapas.ts'
import { cuerpo, json } from './http.ts'

/**
 * «Mi rostro»: las fotos y el video de quien usa JARVIS, para los videos donde sale él. Viven en `data/rostro/` y de ahí no
 * salen solas: la skill (`como-tu-referencia`, «Con tu cara») las manda de referencia a ChatGPT y a Gemini, que le cambian la
 * ropa, el peinado, la luz o el fondo sin cambiarle la cara. Solo con su permiso, y solo de mayores de edad.
 */
export function rostro(o: { dir: string; adjuntos: string }) {
  type Guardado = { permiso: boolean; fotos: FotoRostro[]; video?: string }
  const leer = (): Guardado => {
    try {
      const d = JSON.parse(readFileSync(join(o.dir, 'rostro.json'), 'utf8')) as Guardado
      return { permiso: d.permiso === true, fotos: (d.fotos ?? []).filter((f) => existsSync(join(o.dir, f.archivo))), ...(d.video && existsSync(join(o.dir, d.video)) ? { video: d.video } : {}) }
    } catch {
      return { permiso: false, fotos: [] }
    }
  }
  const escribir = (d: Guardado) => {
    mkdirSync(o.dir, { recursive: true })
    guardar(join(o.dir, 'rostro.json'), JSON.stringify(d, null, 2) + '\n')
  }
  const vista = (): VistaRostro => {
    const d = leer()
    return { permiso: d.permiso, fotos: d.fotos, video: !!d.video, carpeta: o.dir }
  }

  function agregar(ruta: string, permiso: boolean, que?: string): void {
    const d = leer()
    if (!permiso && !d.permiso) throw new Error('Marca que eres tú (o que tienes su permiso) y que es mayor de edad.')
    const de = resolve(ruta)
    if (!isAbsolute(ruta) || !de.startsWith(resolve(o.adjuntos) + sep) || !existsSync(de) || !statSync(de).isFile()) throw new Error('No encuentro ese archivo: súbelo otra vez.')
    mkdirSync(o.dir, { recursive: true })
    if (VIDEO_REFERENCIA.test(de)) {
      if (d.video) rmSync(join(o.dir, d.video), { force: true })
      d.video = `video${extname(de).toLowerCase()}`
      copyFileSync(de, join(o.dir, d.video))
    } else if (FOTO_ROSTRO.test(de)) {
      if (d.fotos.length >= FOTOS_MAX) throw new Error(`Con ${FOTOS_MAX} fotos basta: quita una para subir otra.`)
      const id = randomBytes(5).toString('hex'), archivo = `foto-${id}${extname(de).toLowerCase()}`
      copyFileSync(de, join(o.dir, archivo))
      // La primera casi siempre es de frente; las demás se marcan con un clic.
      d.fotos.push({ id, archivo, que: QUE_FOTO.some((q) => q.id === que) ? (que as QueFoto) : d.fotos.some((f) => f.que === 'frente') ? 'otra' : 'frente' })
    } else throw new Error('Sirven fotos JPG, PNG o WEBP, y videos MP4, MOV o WEBM.')
    escribir({ ...d, permiso: true })
  }

  /** Las rutas `/api/rostro…`. Devuelve si atendió la petición. */
  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    if (path !== '/api/rostro' && !path.startsWith('/api/rostro/')) return false
    try {
      if (req.method === 'GET') {
        if (path === '/api/rostro') return json(res, 200, vista())
        const d = leer(), id = path.slice('/api/rostro/'.length), archivo = id === 'video' ? d.video : d.fotos.find((f) => f.id === id)?.archivo
        return archivo ? servir(req, res, join(o.dir, archivo), 'max-age=60') : json(res, 404, { error: 'No existe' })
      }
      const c = await cuerpo<{ ruta?: string; permiso?: boolean; id?: string; que?: string }>(req)
      if (path === '/api/rostro') agregar(String(c.ruta ?? ''), c.permiso === true, c.que)
      else {
        const d = leer(), f = d.fotos.find((x) => x.id === c.id)
        if (path === '/api/rostro/que' && f && QUE_FOTO.some((q) => q.id === c.que)) f.que = c.que as QueFoto
        else if (path === '/api/rostro/quitar' && (f || (c.id === 'video' && d.video))) {
          rmSync(join(o.dir, f ? f.archivo : d.video!), { force: true })
          if (f) d.fotos = d.fotos.filter((x) => x !== f)
          else delete d.video
        } else return json(res, 404, { error: 'Esa foto ya no está.' })
        escribir(d)
      }
      return json(res, 200, vista())
    } catch (e) {
      return json(res, 400, { error: e instanceof Error ? e.message : String(e) })
    }
  }
  return { api, vista }
}
