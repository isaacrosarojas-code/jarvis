import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { cuerpoKie, errorDeKie, leerTareaKie, MODELOS_KIE, type PedidoKie } from '../../shared/kie.ts'

/**
 * Kie.ai por su API (`shared/kie.ts`), con la llave del usuario (`KIE_API_KEY`, en Opciones → Llaves de API). Sube las
 * imágenes que se mandan (Kie las pide como dirección y las borra a las 24 h), crea la tarea, pregunta por ella hasta que
 * acaba y baja lo hecho. Antes de crear la tarea nada gasta; después, lo que cobró Kie llega con la tarea
 * (`creditsConsumed`, 0 si falló). Lo pide `index.ts`, por la misma fila de trabajos de Flow pero sin sus cuentas.
 */

const API = 'https://api.kie.ai'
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
const RED: RedKie = { fetch: (...a) => fetch(...a), dormir: (ms) => new Promise((r) => setTimeout(r, ms)), ahora: Date.now }

async function api<T>(red: RedKie, llave: string, ruta: string, cuerpo?: unknown): Promise<T> {
  const r = await red.fetch(`${API}${ruta}`, {
    method: cuerpo ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${llave}`, ...(cuerpo ? { 'content-type': 'application/json' } : {}) },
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

/** Sube una imagen del usuario y da su dirección en Kie. */
async function subir(red: RedKie, llave: string, ruta: string): Promise<string> {
  const form = new FormData()
  form.append('file', new Blob([await readFile(ruta)]), basename(ruta))
  form.append('uploadPath', 'jarvis')
  form.append('fileName', `${randomBytes(6).toString('hex')}${extname(ruta).toLowerCase()}`)
  const r = await red.fetch(`${SUBIDAS}/api/file-stream-upload`, { method: 'POST', headers: { authorization: `Bearer ${llave}` }, body: form, signal: AbortSignal.timeout(120_000) })
  const j = (await r.json().catch(() => null)) as { code?: number; msg?: string; data?: { downloadUrl?: string } } | null
  const url = j?.data?.downloadUrl
  if (!url) throw new Error(j?.code && j.code !== 200 ? errorDeKie(j.code, j.msg) : `No se pudo subir ${basename(ruta)} a Kie (respondió ${r.status}).`)
  return url
}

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
 * Genera en Kie y deja lo hecho en `bajada`. Con rutas locales en `referencias` y `cuadros`, que se suben antes. Lo que
 * falle antes de crear la tarea es un `Error` (no gastó); lo de después, un `FalloKie` con lo que cobró.
 */
export async function generarEnKie(llave: string, p: PedidoKie, bajada: string, red = RED): Promise<{ archivo: string; creditos: number; tarea: string }> {
  const referencias = await Promise.all(p.referencias.map((r) => subir(red, llave, r)))
  const cuadros = await Promise.all(p.cuadros.map((r) => subir(red, llave, r)))
  const { taskId } = await api<{ taskId: string }>(red, llave, '/api/v1/jobs/createTask', cuerpoKie({ ...p, referencias, cuadros }))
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
      const archivo = join(bajada, MODELOS_KIE[p.modelo].tipo === 'video' ? 'kie.mp4' : 'kie.jpg')
      try {
        await bajar(red, tarea.urls[0], archivo)
      } catch (e) {
        throw new FalloKie(`Kie lo hizo, pero no se pudo bajar (${e instanceof Error ? e.message : e}). Está en ${tarea.urls[0]} por 14 días.`, tarea.creditos)
      }
      return { archivo, creditos: tarea.creditos, tarea: taskId }
    }
    if (red.ahora() > hasta) throw new FalloKie(`Kie no acabó en ${MAXIMO / 60_000} minutos (tarea ${taskId}).`, null)
  }
}
