import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import type { CuentaRedes } from '../../shared/types.ts'
import { guardar } from '../disco.ts'
import { cuerpo, json } from '../http.ts'
import type { Piloto } from '../piloto.ts'
import type { OpcionesCuenta, redes } from './index.ts'

/**
 * Las cuentas de redes, para llevar varios nichos: la principal (la de siempre, en `data/redes` y `data/piloto`, con
 * TikTok, Instagram y YouTube) y las que agregas. Cada una que agregas tiene su TikTok con su sesión aparte
 * (`crearNavegador`), su ritmo y su cola (`redes`, en `data/redes/cuentas/<id>`) y su piloto con su brief
 * (`data/piloto/cuentas/<id>`): su producto, su público y sus videos al día. La lista vive en `data/redes/cuentas.json`.
 *
 * Las rutas `/api/redes…` y `/api/piloto…`, y las marcas de `/api/videos`, son de la cuenta de `?cuenta=<id>` (sin ella,
 * la principal). Un video que ya es de una cuenta (en su cola, programado o hecho por su piloto) no se ofrece en las demás.
 * Quitar una cuenta la saca de JARVIS sin borrar nada: sus datos se quedan en su carpeta.
 */

/** Cuántas cuentas se pueden agregar, además de la principal. */
export const MAX_CUENTAS = 12
/** El puerto del Edge de la primera cuenta agregada (sin la ventana de JARVIS); la principal usa el 9334. */
const PRIMER_PUERTO = 9340

interface Registro {
  id: string
  nombre: string
  puerto: number
  creada: number
}

export interface Juego {
  publicar: ReturnType<typeof redes>
  piloto: Piloto
}

const valido = (c: Partial<Registro>): c is Registro =>
  typeof c.id === 'string' && /^[a-z0-9]{4,24}$/.test(c.id) && typeof c.nombre === 'string' && typeof c.puerto === 'number'

/** Un nombre de cuenta: el nicho o el @, de 1 a 40 letras. */
function nombreDe(x: unknown): string {
  const n = String(x ?? '').replace(/\s+/g, ' ').trim()
  if (!n) throw new Error('Ponle un nombre a la cuenta (su nicho o su @).')
  return n.slice(0, 40)
}

/** `armar` crea la cola y el piloto de una cuenta (sin `cuenta`, la principal). */
export function cuentasDeRedes(app: string, armar: (o: OpcionesCuenta) => Juego) {
  const archivo = join(app, 'data', 'redes', 'cuentas.json')
  let registro: Registro[] = []
  try {
    const leidas = JSON.parse(readFileSync(archivo, 'utf8'))
    if (Array.isArray(leidas)) registro = leidas.filter(valido)
  } catch {
    // Sin cuentas agregadas todavía.
  }
  const juegos = new Map<string, Juego>()

  /** Los videos que ya son de otra cuenta que `id`: los de su cola y los que hizo su piloto. */
  const ajenasDe = (id: string) => () => {
    const s = new Set<string>()
    for (const [otra, j] of juegos)
      if (otra !== id) for (const r of [...j.publicar.propias(), ...j.piloto.rutas()]) s.add(r)
    return s
  }

  juegos.set('', armar({ ajenas: ajenasDe('') }))
  for (const c of registro) juegos.set(c.id, armar({ cuenta: { id: c.id, puerto: c.puerto }, ajenas: ajenasDe(c.id) }))

  const escribir = () => guardar(archivo, JSON.stringify(registro, null, 1))
  const principal = () => juegos.get('')!
  /** La cuenta que pide una ruta (`?cuenta=<id>`); una que no existe, la principal. */
  const de = (url: URL) => juegos.get(url.searchParams.get('cuenta') ?? '') ?? principal()

  const lista = (): CuentaRedes[] => [
    { id: '', nombre: 'Principal', tiktok: principal().publicar.conectada() },
    ...registro.map((c) => ({ id: c.id, nombre: c.nombre, tiktok: juegos.get(c.id)?.publicar.conectada() ?? null }))
  ]

  function agregar(nombre: string) {
    if (registro.length >= MAX_CUENTAS) throw new Error(`Ya tienes ${MAX_CUENTAS} cuentas además de la principal.`)
    let id = randomBytes(4).toString('hex')
    while (juegos.has(id)) id = randomBytes(4).toString('hex')
    const usados = new Set(registro.map((c) => c.puerto))
    let puerto = PRIMER_PUERTO
    while (usados.has(puerto)) puerto++
    const c: Registro = { id, nombre, puerto, creada: Date.now() }
    registro.push(c)
    escribir()
    juegos.set(id, armar({ cuenta: { id, puerto }, ajenas: ajenasDe(id) }))
    return id
  }

  /** Saca una cuenta de JARVIS (sin borrar sus datos). No con algo subiéndose o esperando en su cola. */
  function quitar(id: string) {
    const j = id ? juegos.get(id) : undefined
    if (!j) throw new Error('Esa cuenta no existe (la principal no se quita).')
    const ocupada = j.publicar.ocupado()
    if (ocupada) throw new Error(ocupada)
    if (j.publicar.rutasEnCola().length) throw new Error('Tiene videos esperando en su cola: quítalos antes en «Mis videos».')
    if (j.piloto.leer().config.auto.encendido) throw new Error('Apaga primero su piloto automático.')
    j.piloto.parar()
    juegos.delete(id)
    registro = registro.filter((c) => c.id !== id)
    escribir()
  }

  /** `/api/redes/cuentas…`, y las rutas de redes y del piloto, a la cuenta que toca. Devuelve si atendió la petición. */
  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const path = url.pathname
    const post = req.method === 'POST'
    if (path === '/api/redes/cuentas' && !post) return json(res, 200, lista())
    try {
      if (path === '/api/redes/cuentas' && post) {
        const id = agregar(nombreDe((await cuerpo<{ nombre?: string }>(req)).nombre))
        return json(res, 200, { id, cuentas: lista() })
      }
      if (path === '/api/redes/cuentas/nombre' && post) {
        const { id, nombre } = await cuerpo<{ id?: string; nombre?: string }>(req)
        const c = registro.find((x) => x.id === id)
        if (!c) return json(res, 404, { error: 'Esa cuenta no existe.' })
        c.nombre = nombreDe(nombre)
        escribir()
        return json(res, 200, lista())
      }
      if (path === '/api/redes/cuentas/quitar' && post) {
        quitar(String((await cuerpo<{ id?: string }>(req)).id ?? ''))
        return json(res, 200, lista())
      }
    } catch (e) {
      return json(res, 400, { error: e instanceof Error ? e.message : String(e) })
    }
    const j = de(url)
    if (await j.publicar.api(req, res, url)) return true
    return j.piloto.api(req, res, path)
  }

  return {
    api,
    de,
    principal,
    /** Algo de redes a medias en alguna cuenta, que un reinicio cortaría. */
    ocupado: () => [...juegos.values()].map((j) => j.publicar.ocupado()).find(Boolean) ?? null,
    rutasEnCola: () => [...juegos.values()].flatMap((j) => j.publicar.rutasEnCola())
  }
}
