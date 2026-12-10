import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { basename, extname, isAbsolute, join } from 'node:path'
import { errorDeKie, leerTareaKie, type PrecioKie } from '../../shared/kie.ts'

/**
 * La API de Kie.ai (`shared/kie.ts`), con la llave del usuario. Lo mismo que hace su CLI oficial (kie.ai/cli), escrito
 * aquí: el catálogo, la ficha de cada modelo, la tabla de precios, el saldo, y pedir: sube los archivos del pedido (Kie
 * los pide como dirección y los borra a las 24 h), crea la tarea, pregunta por ella hasta que acaba y baja lo hecho.
 * Antes de crear la tarea nada gasta; después, lo que cobró llega con la tarea (`creditsConsumed`, 0 si falló).
 */

const API = 'https://api.kie.ai'
const SITIO = 'https://kie.ai'
/** Las subidas van a otro servidor de Kie (docs.kie.ai/file-upload-api/quickstart). */
const SUBIDAS = 'https://kieai.redpandaai.co'
/** Lo que se espera entre dos preguntas por una tarea: rápido al principio y luego más espaciado. */
const ESPERAS = [3000, 3000, 5000, 5000, 10_000]
/** Lo más que se espera una tarea: un video a veces pasa de 10 minutos. */
const MAXIMO = 30 * 60_000
/** Las preguntas seguidas que pueden fallar (la conexión, Kie ocupado) antes de rendirse. */
const FALLOS_SEGUIDOS = 10

/** Lo que no salió tras crear la tarea. `cobro`: lo que Kie cobró por ella; `null`, si no se supo. */
export class FalloKie extends Error {
  constructor(mensaje: string, readonly cobro: number | null) {
    super(mensaje)
  }
}

/** Con qué se habla con Kie y cómo se espera: las pruebas lo cambian. */
export interface RedKie {
  fetch: typeof fetch
  dormir(ms: number): Promise<void>
  ahora(): number
}
export const RED: RedKie = { fetch: (...a) => fetch(...a), dormir: (ms) => new Promise((r) => setTimeout(r, ms)), ahora: Date.now }

async function api<T>(red: RedKie, llave: string | null, url: string, cuerpo?: unknown): Promise<T> {
  const r = await red.fetch(url.startsWith('http') ? url : `${API}${url}`, {
    method: cuerpo ? 'POST' : 'GET',
    headers: { ...(llave ? { authorization: `Bearer ${llave}` } : {}), ...(cuerpo ? { 'content-type': 'application/json' } : {}) },
    ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
    signal: AbortSignal.timeout(30_000)
  })
  const j = (await r.json().catch(() => null)) as { code?: number; msg?: string; data?: T } | null
  if (!j) throw new Error(`Kie respondió ${r.status} sin datos.`)
  if (j.code !== 200) throw new Error(errorDeKie(j.code ?? r.status, j.msg))
  return j.data as T
}

/** Los créditos que le quedan a la llave. Sirve también para probarla: una llave mala da error. */
export const saldoKie = (llave: string, red = RED) => api<number>(red, llave, '/api/v1/chat/credit').then(Number)

/** Un modelo del catálogo: su id para pedirlo, su nombre, de quién es y qué hace. */
export interface ModeloKie {
  modelo: string
  titulo: string
  proveedor: string
  tareas: string[]
}

/**
 * Los modelos de Kie que encajan con `q` y `tarea`. Con llave, los de su API, con el id con que se piden; sin ella, el
 * catálogo público, por familias (su id se lee en la ficha). Los de chat no se usan aquí: JARVIS ya tiene sus agentes.
 */
export async function modelosKie(llave: string | null, filtro: { q?: string; tarea?: string }, red = RED): Promise<ModeloKie[]> {
  const q = filtro.q?.trim().toLowerCase() ?? ''
  const tarea = filtro.tarea?.trim().toLowerCase() ?? ''
  let lista: ModeloKie[] | null = null
  if (llave) {
    const params = new URLSearchParams({ ...(q ? { q } : {}), ...(filtro.tarea ? { taskType: filtro.tarea } : {}) })
    // Si su API no contesta, el catálogo público sirve igual.
    const d = await api<{ models?: Record<string, unknown>[] }>(red, llave, `/api/v1/models${params.size ? `?${params}` : ''}`).catch(() => null)
    lista =
      d?.models?.map((m) => ({
        modelo: String(m.model ?? m.id ?? m.slug ?? ''),
        titulo: String(m.title ?? m.name ?? m.model ?? ''),
        proveedor: String(m.provider ?? ''),
        tareas: (Array.isArray(m.taskType) ? m.taskType : [m.taskType]).filter(Boolean).map(String)
      })) ?? null
  }
  if (!lista) {
    lista = []
    // Su catálogo público da hasta 100 por página.
    for (let pagina = 1; pagina <= 5; pagina++) {
      const d = await api<{ records?: Record<string, unknown>[] } | Record<string, unknown>[]>(red, null, '/api/v1/playground/pagePlaygroundGroup', { pageNum: pagina, pageSize: 100, groupName: '', tasks: [], provider: [] })
      const filas = Array.isArray(d) ? d : d?.records ?? []
      for (const g of filas) {
        if (/\(\s*coming\s+soon\s*\)\s*$/i.test(String(g.groupName)) || Number(g.count) === 0) continue
        lista.push({ modelo: String(g.path ?? '').replace(/^\/+/, ''), titulo: String(g.groupName ?? ''), proveedor: String(g.provider ?? ''), tareas: ((g.taskType as string[]) ?? []).map(String) })
      }
      if (filas.length < 100) break
    }
  }
  return lista.filter(
    (m) =>
      m.modelo &&
      !m.tareas.some((t) => /^chat$/i.test(t)) &&
      (!q || `${m.modelo} ${m.titulo} ${m.proveedor}`.toLowerCase().includes(q)) &&
      (!tarea || m.tareas.some((t) => t.toLowerCase().includes(tarea)))
  )
}

/** Cómo se pide un modelo: su esquema (con llave) o su página de documentación. Larga: se recorta. */
export async function fichaKie(llave: string | null, modelo: string, red = RED): Promise<string> {
  const id = modelo.replace(/^\/+/, '')
  if (llave) {
    try {
      const d = await api<{ openapi?: unknown }>(red, llave, `/api/v1/models/${id}/schema`)
      if (d?.openapi) return JSON.stringify(d)
    } catch {
      // La página de documentación sirve igual.
    }
  }
  const r = await red.fetch(`${SITIO}/model/${id}.md`, { signal: AbortSignal.timeout(20_000) })
  if (r.ok) return await r.text()
  throw new Error(`Kie no tiene ficha de «${modelo}»: búscalo con modelos_kie.`)
}

/** Las filas de su tabla de precios que dicen `q` (en créditos y en dólares). No pide llave. */
export async function preciosKie(q: string, red = RED): Promise<PrecioKie[]> {
  const d = await api<{ records?: PrecioKie[] }>(red, null, '/client/v1/model-pricing/page', { pageNum: 1, pageSize: 100, modelDescription: q.trim(), interfaceType: '' })
  return d?.records ?? []
}

/** Sube un archivo del usuario y da su dirección en Kie. */
async function subir(red: RedKie, llave: string, ruta: string): Promise<string> {
  const form = new FormData()
  form.append('file', new Blob([await readFile(ruta)]), basename(ruta))
  form.append('uploadPath', 'jarvis')
  form.append('fileName', `${randomBytes(6).toString('hex')}${extname(ruta).toLowerCase()}`)
  const r = await red.fetch(`${SUBIDAS}/api/file-stream-upload`, { method: 'POST', headers: { authorization: `Bearer ${llave}` }, body: form, signal: AbortSignal.timeout(300_000) })
  const j = (await r.json().catch(() => null)) as { code?: number; msg?: string; data?: { downloadUrl?: string } } | null
  const url = j?.data?.downloadUrl
  if (!url) throw new Error(j?.code && j.code !== 200 ? errorDeKie(j.code, j.msg) : `No se pudo subir ${basename(ruta)} a Kie (respondió ${r.status}).`)
  return url
}

/** Si un valor del pedido es un archivo de esta computadora: una ruta absoluta que existe. */
export const esArchivoLocal = (v: unknown): v is string => typeof v === 'string' && isAbsolute(v) && !/^\/\//.test(v) && existsSync(v) && statSync(v).isFile()

/** Los archivos de la computadora que van en el pedido, en cualquier campo (una imagen, una lista, un audio). */
export function archivosDelInput(v: unknown): string[] {
  if (esArchivoLocal(v)) return [v]
  if (Array.isArray(v)) return v.flatMap(archivosDelInput)
  if (v && typeof v === 'object') return Object.values(v).flatMap(archivosDelInput)
  return []
}

/** El pedido con cada archivo de la computadora cambiado por su dirección en Kie. */
async function conDirecciones(red: RedKie, llave: string, v: unknown, subidas: Map<string, Promise<string>>): Promise<unknown> {
  if (esArchivoLocal(v)) {
    if (!subidas.has(v)) subidas.set(v, subir(red, llave, v))
    return subidas.get(v)
  }
  if (Array.isArray(v)) return Promise.all(v.map((x) => conDirecciones(red, llave, x, subidas)))
  if (v && typeof v === 'object') return Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await conDirecciones(red, llave, x, subidas)])))
  return v
}

/** La extensión de lo hecho, de su dirección; sin ella, la que se pidió. */
const extensionDe = (url: string, otra: string) => extname(new URL(url).pathname).toLowerCase() || otra

/** Baja lo hecho; la dirección dura 14 días, así que un fallo de la conexión se reintenta. */
async function bajar(red: RedKie, url: string, archivo: string) {
  for (let i = 0; ; i++) {
    try {
      const r = await red.fetch(url, { signal: AbortSignal.timeout(300_000) })
      if (!r.ok) throw new Error(`respondió ${r.status}`)
      await writeFile(archivo, new Uint8Array(await r.arrayBuffer()))
      return
    } catch (e) {
      if (i >= 2) throw e
      await red.dormir(5000 * (i + 1))
    }
  }
}

/**
 * Pide a Kie y deja lo hecho en `bajada` (`kie-1.<ext>`, `kie-2.<ext>`…). Los archivos de la computadora del `input` se
 * suben antes. Lo que falle antes de crear la tarea es un `Error` (no gastó); lo de después, un `FalloKie` con lo que
 * cobró. `alCrear` recibe el id de la tarea en cuanto existe.
 */
export async function generarEnKie(
  llave: string,
  modelo: string,
  input: Record<string, unknown>,
  bajada: string,
  red = RED,
  alCrear?: (tarea: string) => void
): Promise<{ archivos: string[]; creditos: number; tarea: string }> {
  const pedido = (await conDirecciones(red, llave, input, new Map())) as Record<string, unknown>
  const { taskId } = await api<{ taskId: string }>(red, llave, '/api/v1/jobs/createTask', { model: modelo, input: pedido })
  if (!taskId) throw new Error('Kie no dio el id de la tarea.')
  alCrear?.(taskId)
  const hasta = red.ahora() + MAXIMO
  let fallos = 0
  for (let i = 0; ; i++) {
    await red.dormir(ESPERAS[Math.min(i, ESPERAS.length - 1)])
    let tarea
    try {
      tarea = leerTareaKie(await api(red, llave, `/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`))
      fallos = 0
    } catch (e) {
      if (++fallos >= FALLOS_SEGUIDOS) throw new FalloKie(`No se pudo saber cómo va la tarea ${taskId} de Kie: ${e instanceof Error ? e.message : e}`, null)
      continue
    }
    if (tarea.estado === 'fallo') throw new FalloKie(tarea.motivo, tarea.creditos)
    if (tarea.estado === 'lista') {
      mkdirSync(bajada, { recursive: true })
      const archivos: string[] = []
      for (const [n, url] of tarea.urls.entries()) {
        const archivo = join(bajada, `kie-${n + 1}${extensionDe(url, '')}`)
        try {
          await bajar(red, url, archivo)
        } catch (e) {
          throw new FalloKie(`Kie lo hizo, pero no se pudo bajar (${e instanceof Error ? e.message : e}). Está en ${url} por 14 días.`, tarea.creditos)
        }
        archivos.push(archivo)
      }
      return { archivos, creditos: tarea.creditos, tarea: taskId }
    }
    if (red.ahora() > hasta) throw new FalloKie(`Kie no acabó en ${MAXIMO / 60_000} minutos (tarea ${taskId}).`, null)
  }
}
