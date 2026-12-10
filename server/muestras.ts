import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { leerMuestras, MUESTRAS_URL, type MuestraEstilo } from '../shared/muestras.ts'
import type { Previa } from '../shared/types.ts'
import { guardar } from './disco.ts'
import { servir } from './etapas.ts'
import { json } from './http.ts'

/**
 * El video de muestra de cada estilo (`shared/muestras.ts`): la lista se lee de GitHub cada 12 h (sin internet, la última
 * que se bajó) y cada video se baja la primera vez que alguien lo mira, a `data/muestras`. Los nombres llevan su versión
 * (`motion-graphics-1.mp4`): una muestra rehecha se baja de nuevo y la vieja se borra. Quitarlo es borrar este archivo,
 * su línea en `server/index.ts` y las marcadas «muestras» en `web/src`.
 */

const CADA = 12 * 3600_000

export function muestras(dir: string, red: typeof fetch = fetch, ahora = Date.now) {
  const archivoLista = join(dir, 'muestras.json')
  let lista: MuestraEstilo[] = []
  try {
    lista = leerMuestras(JSON.parse(readFileSync(archivoLista, 'utf8')))
  } catch {}
  let leida = 0
  let pidiendo: Promise<void> | undefined

  function actualizar(): Promise<void> {
    if (ahora() - leida < CADA) return Promise.resolve()
    pidiendo ??= (async () => {
      try {
        const r = await red(`${MUESTRAS_URL}/muestras.json`, { signal: AbortSignal.timeout(15_000) })
        if (r.ok) {
          const texto = await r.text()
          lista = leerMuestras(JSON.parse(texto))
          mkdirSync(dir, { recursive: true })
          guardar(archivoLista, texto)
          limpiar()
        }
      } catch {
        // Sin internet o sin la versión de muestras: se queda la última lista que se bajó.
      }
      leida = ahora()
    })().finally(() => (pidiendo = undefined))
    return pidiendo
  }

  /** Borra lo que ya no está en la lista (una muestra rehecha cambia de nombre). */
  function limpiar() {
    const usados = new Set(lista.flatMap((m) => [m.video, m.portada]))
    try {
      for (const f of readdirSync(dir)) if (f !== 'muestras.json' && !usados.has(f)) rmSync(join(dir, f), { force: true })
    } catch {}
  }

  // Las que se están bajando, para que dos peticiones a la vez esperen a la misma.
  const bajando = new Map<string, Promise<boolean>>()
  function bajar(nombre: string): Promise<boolean> {
    if (existsSync(join(dir, nombre))) return Promise.resolve(true)
    let p = bajando.get(nombre)
    if (!p) {
      p = (async () => {
        try {
          const r = await red(`${MUESTRAS_URL}/${nombre}`, { signal: AbortSignal.timeout(180_000) })
          if (!r.ok) return false
          mkdirSync(dir, { recursive: true })
          guardar(join(dir, nombre), new Uint8Array(await r.arrayBuffer()))
          return true
        } catch {
          return false
        }
      })().finally(() => bajando.delete(nombre))
      bajando.set(nombre, p)
    }
    return p
  }

  /** `GET /api/muestras`: la muestra de cada estilo que la tenga. `GET /api/muestras/<archivo>`: la baja si hace falta y la sirve. */
  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    if (req.method !== 'GET') return false
    const archivo = /^\/api\/muestras\/([\w-]+\.(?:mp4|jpg))$/.exec(url.pathname)
    if (archivo) {
      await actualizar()
      if (!lista.some((m) => m.video === archivo[1] || m.portada === archivo[1])) return json(res, 404, { error: 'No hay esa muestra.' })
      if (!(await bajar(archivo[1]))) return json(res, 502, { error: 'No se pudo bajar la muestra: revisa tu internet.' })
      return servir(req, res, join(dir, archivo[1]))
    }
    if (url.pathname !== '/api/muestras') return false
    await actualizar()
    const todas: Record<string, Previa> = {}
    for (const m of lista) todas[m.card] = { video: `/api/muestras/${m.video}`, cuadro: `/api/muestras/${m.portada}`, muestra: m.tema, vertical: m.vertical }
    return json(res, 200, todas)
  }

  return { api }
}
