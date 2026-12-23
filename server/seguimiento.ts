import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { cuandoEs, leerFecha, leerPedido, REPITE, siguiente, tareasDelResumen, type AvisoPendiente, type Fecha, type OrigenPendiente, type Pendiente, type VistaSeguimiento } from '../shared/seguimiento.ts'
import { guardar } from './disco.ts'
import { cuerpo, json } from './http.ts'

/**
 * El seguimiento: tus pendientes y sus avisos. Se apuntan por voz («recuérdame el viernes a las 9…»), escribiendo en
 * JARVIS Studio → Seguimiento, o solos desde las tareas del resumen de una reunión. Viven en
 * `data/seguimiento/pendientes.json`.
 *
 * Quien avisa es la cara de JARVIS (`web/asistente/lib/avisos.ts`): pregunta cada medio minuto qué toca, lo dice y lo da
 * por avisado. Si la computadora estaba apagada a esa hora, lo dice al abrirla: nada se pierde. Antes, un recordatorio era
 * una tarea de Windows que creaba la IA: no se veía en ningún sitio y dependía de Claude.
 */

/** Los hechos que se guardan, para verlos un tiempo. */
const HECHOS = 100
/** Más tarde que esto ya no es «ahora»: se dice que se pasó. */
const TARDE = 15 * 60_000

export function seguimiento(o: { dir: string; ahora?: () => number }) {
  const ahora = o.ahora ?? Date.now
  const ruta = join(o.dir, 'pendientes.json')

  function leer(): Pendiente[] {
    try {
      const x = JSON.parse(readFileSync(ruta, 'utf8')) as Pendiente[]
      return Array.isArray(x) ? x : []
    } catch {
      return []
    }
  }
  function escribir(lista: Pendiente[]) {
    mkdirSync(o.dir, { recursive: true })
    const hechos = lista.filter((p) => p.hecho).sort((a, b) => b.hecho! - a.hecho!).slice(0, HECHOS)
    guardar(ruta, JSON.stringify([...lista.filter((p) => !p.hecho), ...hechos], null, 2) + '\n')
  }

  /** Apunta uno: `texto` puede traer su fecha dentro («el viernes a las 9 renovar el dominio»). */
  const apuntar = (texto: string, origen: OrigenPendiente, de?: string) => anotar(leerFecha(texto, ahora()), origen, de)
  function anotar(f: Fecha, origen: OrigenPendiente, de?: string): Pendiente {
    const limpio = f.resto.slice(0, 300)
    if (!limpio) throw new Error('Escribe qué te recuerdo.')
    const lista = leer()
    const igual = lista.find((p) => !p.hecho && p.texto.toLowerCase() === limpio.toLowerCase() && p.cuando === f.cuando)
    if (igual) return igual
    const p: Pendiente = { id: randomBytes(6).toString('hex'), texto: limpio, ...(f.cuando !== undefined ? { cuando: f.cuando } : {}), ...(f.repite ? { repite: f.repite } : {}), origen, ...(de ? { de } : {}), creado: ahora() }
    escribir([...lista, p])
    return p
  }

  /** Lo da por hecho; uno que se repite pasa a su siguiente vez. */
  function hacer(id: string) {
    const lista = leer()
    const p = lista.find((x) => x.id === id)
    if (!p) throw new Error('Ese pendiente ya no existe.')
    if (p.repite && p.cuando) p.cuando = siguiente(p.cuando, p.repite, ahora())
    else p.hecho = ahora()
    escribir(lista)
    return p
  }

  function cambiar(id: string, c: { texto?: string; cuando?: number | null; posponer?: number; hecho?: false }) {
    const lista = leer()
    const p = lista.find((x) => x.id === id)
    if (!p) throw new Error('Ese pendiente ya no existe.')
    if (c.texto?.trim()) p.texto = c.texto.trim().slice(0, 300)
    if (c.hecho === false) delete p.hecho
    if (c.cuando === null) {
      delete p.cuando
      delete p.repite
    } else if (typeof c.cuando === 'number' && Number.isFinite(c.cuando)) p.cuando = c.cuando
    if (c.posponer) p.cuando = ahora() + Math.min(c.posponer, 30 * 24 * 60) * 60_000
    // Con otra hora, vuelve a avisar.
    if (c.cuando !== undefined || c.posponer) delete p.avisado
    escribir(lista)
  }

  const quitar = (id: string) => escribir(leer().filter((p) => p.id !== id))

  /** Los que tocan ahora y aún no se avisaron. */
  function avisos(): AvisoPendiente[] {
    const t = ahora()
    return leer()
      .filter((p) => !p.hecho && p.cuando !== undefined && p.cuando <= t && (p.avisado ?? 0) < p.cuando)
      .sort((a, b) => a.cuando! - b.cuando!)
      .slice(0, 5)
      .map((p) => ({ id: p.id, titulo: p.texto, frase: t - p.cuando! > TARDE ? `Se te pasó un recordatorio, era ${cuandoEs(p.cuando!, t)}: ${p.texto}.` : `Te recuerdo: ${p.texto}.` }))
  }
  function avisado(id: string) {
    const lista = leer()
    const p = lista.find((x) => x.id === id)
    if (!p?.cuando) return
    p.avisado = ahora()
    if (p.repite) p.cuando = siguiente(p.cuando, p.repite, ahora())
    escribir(lista)
  }

  const abiertos = () => leer().filter((p) => !p.hecho).sort((a, b) => (a.cuando ?? Infinity) - (b.cuando ?? Infinity) || a.creado - b.creado)
  const sinAcentos = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

  /** Lo que se dice por voz. `null` si no era de seguimiento: lo contesta la IA. */
  function decir(texto: string): string | null {
    const pedido = leerPedido(texto, ahora())
    if (!pedido) return null
    if (pedido.pide === 'apuntar') {
      const p = anotar(pedido.pendiente, 'voz')
      if (p.cuando === undefined) return `Anotado en tus pendientes: ${p.texto}.`
      return `Listo. Te aviso${p.repite ? ` ${REPITE[p.repite].toLowerCase()}, desde` : ''} ${cuandoEs(p.cuando, ahora())}: ${p.texto}.`
    }
    const lista = abiertos()
    if (pedido.pide === 'lista') {
      if (!lista.length) return 'No tienes nada pendiente.'
      const primeros = lista.slice(0, 3).map((p) => `${p.texto}${p.cuando ? `, ${cuandoEs(p.cuando, ahora())}` : ''}`)
      return `Tienes ${lista.length === 1 ? 'un pendiente' : `${lista.length} pendientes`}. ${primeros.join('. ')}.${lista.length > 3 ? ' El resto está en Seguimiento.' : ''}`
    }
    // El que más palabras comparte con lo dicho. Si ninguno se parece, no se da por hecho nada: lo mira la IA.
    const palabras = sinAcentos(pedido.cual).split(/\W+/).filter((w) => w.length > 3)
    const [mejor] = lista
      .map((p) => ({ p, n: palabras.filter((w) => sinAcentos(p.texto).includes(w)).length }))
      .filter((x) => x.n > 0 && x.n >= palabras.length / 2)
      .sort((a, b) => b.n - a.n)
    if (!mejor) return null
    hacer(mejor.p.id)
    return `Hecho: ${mejor.p.texto}.`
  }

  /** Las tareas del resumen de una reunión pasan a los pendientes. Devuelve cuántas. */
  function deReunion(resumen: string, de: string) {
    return tareasDelResumen(resumen).map((t) => apuntar(t, 'reunion', de)).length
  }

  const vista = (): VistaSeguimiento => ({ pendientes: leer() })

  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    if (!path.startsWith('/api/seguimiento')) return false
    try {
      if (path === '/api/seguimiento' && req.method === 'GET') return json(res, 200, vista())
      if (path === '/api/seguimiento/avisos' && req.method === 'GET') return json(res, 200, { avisos: avisos() })
      if (req.method !== 'POST') return json(res, 404, { error: 'No existe.' })
      const b = await cuerpo<{ id?: string; texto?: string; cuando?: number | null; posponer?: number; hecho?: false; resumen?: string; de?: string }>(req)
      if (path === '/api/seguimiento/decir') return json(res, 200, { respuesta: decir(String(b.texto ?? '')) })
      if (path === '/api/seguimiento/reunion') return json(res, 200, { nuevos: deReunion(String(b.resumen ?? ''), String(b.de ?? 'Reunión').slice(0, 80)) })
      if (path === '/api/seguimiento/avisado') avisado(String(b.id))
      else if (path === '/api/seguimiento/apuntar') apuntar(String(b.texto ?? ''), 'mano')
      else if (path === '/api/seguimiento/hecho') hacer(String(b.id))
      else if (path === '/api/seguimiento/cambiar') cambiar(String(b.id), b)
      else if (path === '/api/seguimiento/quitar') quitar(String(b.id))
      else return json(res, 404, { error: 'No existe.' })
      return json(res, 200, vista())
    } catch (e) {
      return json(res, 400, { error: e instanceof Error ? e.message : String(e) })
    }
  }

  return { api, apuntar, hacer, cambiar, quitar, avisos, avisado, decir, deReunion, leer }
}
