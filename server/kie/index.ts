import { createHash, randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { dirname, extname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { McpStdioServerConfig } from '@anthropic-ai/claude-agent-sdk'
import { busquedasDePrecio, costoEstimado, dolares, LIMITE_DIARIO, type PrecioKie, TOPE_KIE } from '../../shared/kie.ts'
import type { EstadoKie, TrabajoKie } from '../../shared/types.ts'
import { VENTA } from '../../shared/venta.ts'
import { guardar } from '../disco.ts'
import { cuerpo, json } from '../http.ts'
import { llaveKie } from '../opciones.ts'
import { archivosDelInput, FalloKie, fichaKie, generarEnKie, modelosKie, preciosKie, saldoKie } from './api.ts'

/**
 * Kie.ai en JARVIS, aparte de Google Flow: todos sus modelos de imagen, video, música y voz, con la llave del usuario
 * (`KIE_API_KEY`, en Opciones → Integraciones → Kie.ai). Los agentes y la voz de JARVIS piden con el MCP `kie`
 * (`mcp.mjs`), que habla con la API de aquí: buscan el modelo, leen su ficha (qué pide), miran su precio y piden.
 *
 * Cuesta dinero, y por eso: antes de pedir se calcula lo más que puede costar con la tabla de Kie (`costoEstimado`) y no
 * se pide si pasa del `tope` del pedido; si la tabla no lo tiene, solo con un tope dicho. Lo cobrado de verdad se apunta
 * por día (`uso`), y un pedido que haría pasar el día de `limite` no se hace. Lo mismo, si nada cambió desde el último
 * archivo de esa ruta (`.huella`), no se pide otra vez, y uno igual en curso no se repite.
 *
 * Sin `salida`, lo hecho va a Descargas/JARVIS Kie (lo pide la voz, que no tiene carpeta de trabajo).
 */

interface Ajustes {
  limite?: number
  /** Lo que cobró Kie cada día (AAAA-MM-DD, del equipo). */
  uso?: Record<string, number>
}
type Trabajo = TrabajoKie & { input: Record<string, unknown>; salida: string; huella: string; reserva: number }

const ESPERA_MAXIMA = 50_000
const DIAS_DE_USO = 62
const dia = (ms: number) => new Date(ms).toLocaleDateString('sv')
const SIN_LLAVE = 'No hay llave de Kie.ai: que el usuario la pegue en Opciones → Integraciones → Kie.ai (la crea en kie.ai/api-key). Nunca en el chat. No se pidió nada.'
const mensaje = (e: unknown) => String(e instanceof Error ? e.message : e).split('\n')[0]

const EN_KIE = { generarEnKie, saldoKie, preciosKie, modelosKie, fichaKie, llaveKie, carpetaPorDefecto: () => join(homedir(), 'Downloads', 'JARVIS Kie') }
export type EnKie = typeof EN_KIE

export function kie(app: string, deFuera: Partial<EnKie> = {}) {
  const { generarEnKie, saldoKie, preciosKie, modelosKie, fichaKie, llaveKie, carpetaPorDefecto } = { ...EN_KIE, ...deFuera }
  const carpeta = join(app, 'data', 'kie')
  const descargas = join(carpeta, 'descargas')
  const archivoAjustes = join(carpeta, 'ajustes.json')
  let ajustes: Ajustes = {}
  try {
    ajustes = JSON.parse(readFileSync(archivoAjustes, 'utf8'))
  } catch {
    // Aún no se usó.
  }
  const guardarAjustes = () => (mkdirSync(carpeta, { recursive: true }), guardar(archivoAjustes, JSON.stringify(ajustes, null, 1)))
  const limite = () => ajustes.limite ?? LIMITE_DIARIO
  const deHoy = () => ajustes.uso?.[dia(Date.now())] ?? 0

  const trabajos = new Map<string, Trabajo>()
  const enCurso = new Set<string>()
  const reservado = () => [...enCurso].reduce((n, id) => n + (trabajos.get(id)?.reserva ?? 0), 0)

  function apuntar(creditos: number) {
    if (!creditos) return
    const hoy = dia(Date.now())
    const desde = dia(Date.now() - DIAS_DE_USO * 86_400_000)
    const uso = Object.fromEntries(Object.entries(ajustes.uso ?? {}).filter(([d]) => d >= desde))
    uso[hoy] = Math.round(((uso[hoy] ?? 0) + creditos) * 10) / 10
    ajustes.uso = uso
    guardarAjustes()
  }

  /** Lo último que se supo del saldo (con qué llave), y leerlo si hace más de un minuto, sin esperar más de 5 s. */
  let saldo: { llave: string; leido: number; creditos?: number; error?: string } | undefined
  async function leerSaldo(ya = false) {
    const llave = llaveKie()
    if (!llave) return void (saldo = undefined)
    if (!ya && saldo?.llave === llave && Date.now() - saldo.leido < 60_000) return
    const lectura = saldoKie(llave).then(
      (creditos) => void (saldo = { llave, leido: Date.now(), creditos }),
      (e: unknown) => void (saldo = { llave, leido: Date.now(), error: mensaje(e) })
    )
    await Promise.race([lectura, new Promise((r) => setTimeout(r, 5000).unref())])
  }

  /** La tabla de precios cambia poco: cada búsqueda se recuerda una hora. */
  const precios = new Map<string, { cuando: number; filas: Promise<PrecioKie[]> }>()
  function filasDe(q: string) {
    const p = precios.get(q)
    if (p && Date.now() - p.cuando < 3_600_000) return p.filas
    const filas = preciosKie(q).catch(() => [] as PrecioKie[])
    precios.set(q, { cuando: Date.now(), filas })
    return filas
  }
  async function estimar(modelo: string, input: Record<string, unknown>): Promise<number | null> {
    for (const q of busquedasDePrecio(modelo)) {
      const c = costoEstimado(await filasDe(q), modelo, input)
      if (c !== null) return c
    }
    return null
  }

  const estado = (): EstadoKie => {
    const llave = llaveKie()
    const s = saldo?.llave === llave ? saldo : undefined
    return { llave: !!llave, ...(s?.creditos !== undefined ? { saldo: s.creditos } : {}), ...(s?.error ? { error: s.error } : {}), hoy: deHoy(), limite: limite(), enCurso: enCurso.size, carpeta: carpetaPorDefecto() }
  }

  /** Mueve lo hecho a su sitio: el primero a `salida` (con la extensión de lo que dio Kie), los demás al lado. */
  function poner(archivos: string[], salida: string): string[] {
    mkdirSync(dirname(salida), { recursive: true })
    const base = salida.slice(0, salida.length - extname(salida).length)
    return archivos.map((a, i) => {
      const destino = `${base}${i ? `-${i + 1}` : ''}${extname(a) || extname(salida)}`
      copyFileSync(a, destino)
      return destino
    })
  }

  async function correr(t: Trabajo) {
    const llave = llaveKie()
    t.estado = 'generando'
    enCurso.add(t.id)
    const bajada = join(descargas, t.id)
    try {
      if (!llave) throw new Error(SIN_LLAVE)
      const hecho = await generarEnKie(llave, t.modelo, t.input, bajada, undefined, (tarea) => void (t.tarea = tarea))
      t.archivos = poner(hecho.archivos, t.salida)
      for (const a of t.archivos) guardar(`${a}.huella`, t.huella)
      t.archivo = t.archivos[0]
      t.creditos = hecho.creditos
      apuntar(hecho.creditos)
      // Antes de darlo por hecho: así quien lo pidió sabe cuánto queda.
      await leerSaldo(true)
      t.saldo = estado().saldo
      t.estado = 'lista'
    } catch (e) {
      t.estado = 'error'
      if (e instanceof FalloKie && e.cobro) apuntar(e.cobro)
      if (!(e instanceof FalloKie)) t.error = `${mensaje(e)} No se gastó nada.`
      else if (e.cobro === null) t.error = `${mensaje(e)} No se supo si Kie cobró: no lo pidas otra vez sin decírselo al usuario.`
      else if (e.cobro) t.error = `${mensaje(e)} Kie cobró ${e.cobro} créditos (${dolares(e.cobro)}): no lo pidas otra vez sin decírselo al usuario.`
      else t.error = `${mensaje(e)} Kie no cobró: se puede pedir otra vez cambiando lo que no aceptó.`
    } finally {
      enCurso.delete(t.id)
      rmSync(bajada, { recursive: true, force: true })
    }
  }

  /** Un pedido: lo que no se puede o no se debe pedir vuelve como error, sin gastar. */
  async function pedir(d: { modelo?: string; input?: unknown; salida?: string; tope?: number }): Promise<{ error: string; status: number } | Trabajo> {
    const llave = llaveKie()
    if (!llave) return { status: 409, error: SIN_LLAVE }
    const modelo = d.modelo?.trim()
    if (!modelo) return { status: 400, error: 'Falta el modelo: búscalo con modelos_kie.' }
    if (!d.input || typeof d.input !== 'object' || Array.isArray(d.input)) return { status: 400, error: 'El input es un objeto, como dice la ficha del modelo (ficha_kie).' }
    const input = d.input as Record<string, unknown>
    if (d.salida && (!isAbsolute(d.salida) || !extname(d.salida))) return { status: 400, error: 'La salida es la ruta absoluta del archivo que deja, con su extensión (.mp4, .jpg, .mp3…).' }
    const tope = d.tope ?? TOPE_KIE
    if (!(tope > 0)) return { status: 400, error: 'El tope son los créditos que puede costar, más de 0.' }
    const estimado = await estimar(modelo, input)
    if (estimado !== null && estimado > tope)
      return { status: 400, error: `Puede costar hasta ${estimado} créditos de Kie (${dolares(estimado)}) y el tope es ${tope}: no se pidió nada. Sube el tope solo si el usuario lo acepta.` }
    if (estimado === null && d.tope === undefined)
      return { status: 400, error: `No encuentro el precio de «${modelo}» en la tabla de Kie: míralo con precios_kie y, si el usuario lo acepta, pídelo con tope (lo más que puede costar). No se pidió nada.` }
    const reserva = estimado ?? tope
    if (deHoy() + reservado() + reserva > limite())
      return { status: 409, error: `Hoy ya van ${deHoy()} créditos de Kie (${reservado() ? `y ${reservado()} en curso, ` : ''}límite del día: ${limite()}). Este pedido puede costar ${reserva}: no se pidió. El usuario sube el límite en Opciones → Integraciones → Kie.ai.` }
    const id = randomBytes(6).toString('hex')
    const salida = resolve(d.salida || join(carpetaPorDefecto(), `${new Date().toISOString().slice(0, 10)}-${id}${/video/i.test(modelo) ? '.mp4' : '.jpg'}`))
    // Lo que importa de un archivo es lo que tiene, no dónde está.
    const suma = createHash('sha1').update(`${modelo}\n${JSON.stringify(input)}`)
    for (const a of archivosDelInput(input)) suma.update(readFileSync(a))
    const huella = suma.digest('hex')
    const igual = [...trabajos.values()].find((o) => o.salida === salida && o.huella === huella && o.estado === 'generando')
    if (igual) return igual
    const t: Trabajo = { id, estado: 'generando', modelo, input, salida, huella, reserva, ...(estimado !== null ? { estimado } : {}) }
    trabajos.set(t.id, t)
    for (const v of [...trabajos.keys()].slice(0, -100)) trabajos.delete(v)
    if (existsSync(salida) && existsSync(`${salida}.huella`) && readFileSync(`${salida}.huella`, 'utf8') === huella) return Object.assign(t, { estado: 'lista' as const, archivo: salida, archivos: [salida], creditos: 0 })
    void correr(t)
    return t
  }

  const publico = ({ input: _i, salida: _s, huella: _h, reserva: _r, ...t }: Trabajo): TrabajoKie => t

  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    if (!path.startsWith('/api/kie')) return false
    const metodo = req.method ?? 'GET'
    const url = new URL(req.url ?? '', 'http://x')
    try {
      if (path === '/api/kie' && metodo === 'GET') {
        await leerSaldo()
        return json(res, 200, estado())
      }
      if (path === '/api/kie/ajustes' && metodo === 'POST') {
        const d = await cuerpo<{ limite?: number }>(req)
        if (d.limite !== undefined) {
          if (!Number.isFinite(d.limite) || d.limite < 0) return json(res, 400, { error: 'El límite son créditos por día, 0 o más.' })
          ajustes.limite = Math.round(d.limite)
          guardarAjustes()
        }
        return json(res, 200, estado())
      }
      if (path === '/api/kie/modelos' && metodo === 'GET')
        return json(res, 200, await modelosKie(llaveKie() || null, { q: url.searchParams.get('q') ?? '', tarea: url.searchParams.get('tarea') ?? '' }))
      if (path === '/api/kie/ficha' && metodo === 'GET') {
        const modelo = url.searchParams.get('modelo')?.trim()
        if (!modelo) return json(res, 400, { error: 'Falta el modelo.' })
        return json(res, 200, { ficha: await fichaKie(llaveKie() || null, modelo) })
      }
      if (path === '/api/kie/precios' && metodo === 'GET') {
        const q = url.searchParams.get('q')?.trim()
        if (!q) return json(res, 400, { error: 'Di qué modelo buscar.' })
        return json(res, 200, await filasDe(q))
      }
      if (path === '/api/kie/generar' && metodo === 'POST') {
        const r = await pedir(await cuerpo(req))
        return 'status' in r ? json(res, r.status, { error: r.error }) : json(res, 200, publico(r))
      }
      const t = /^\/api\/kie\/trabajos\/(\w+)$/.exec(path)
      if (t && metodo === 'GET') {
        const trabajo = trabajos.get(t[1])
        if (!trabajo) return json(res, 404, { error: 'No conozco ese pedido: JARVIS se reinició. Vuelve a pedirlo (si ya estaba hecho, sale al momento y sin gastar).' })
        const hasta = Date.now() + Math.min(ESPERA_MAXIMA, Number(url.searchParams.get('esperar') ?? 0) * 1000)
        while (trabajo.estado === 'generando' && Date.now() < hasta) await new Promise((r) => setTimeout(r, 500))
        return json(res, 200, publico(trabajo))
      }
    } catch (e) {
      return json(res, 502, { error: mensaje(e) })
    }
    return false
  }

  return {
    api,
    /** Por qué no se puede reiniciar el servidor: cortaría un pedido ya pagado. */
    ocupado: () => (enCurso.size ? 'JARVIS está generando en Kie.ai. Espera a que termine.' : null)
  }
}

/** Dónde está el MCP `kie`. Compilada, el servidor va en un solo archivo (server/index.mjs) y el MCP en `kie/`. */
export function rutaMcpKie(): string | null {
  const aqui = dirname(fileURLToPath(import.meta.url))
  const script = VENTA ? join(aqui, 'kie', 'mcp.mjs') : join(aqui, 'mcp.mjs')
  return existsSync(script) ? script : null
}

/** El MCP `kie` para los agentes: lo corre el Node de JARVIS y habla con la API de este servidor. */
export function mcpKie(): Record<string, McpStdioServerConfig> {
  const script = rutaMcpKie()
  if (!script || !process.env.JARVIS_URL) return {}
  return { kie: { type: 'stdio', command: process.execPath, args: [script], env: { JARVIS_URL: process.env.JARVIS_URL } } }
}
