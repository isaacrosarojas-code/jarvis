import { readFileSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { faltanAnimar } from '../shared/escenas.ts'
import type { EscenaDelPlan } from '../shared/types.ts'

/**
 * Las escenas de un video ya renderizado, para la línea de tiempo del estudio. El MP4 no las trae, pero el `hacer.py` de
 * casi todos los estilos deja en `revision/plan.json` cuándo entra cada una y cuánto dura. Cada uno le puso su nombre a la
 * lista (`escenas`, `tomas`, `planos`, o la lista sola) y al segundo en que entra (`desde`, `inicio`, `t`): aquí se leen todas.
 */
const PLAN = 'revision/plan.json'
/** Más escenas que estas no se pueden leer ni tocar en la línea de tiempo. */
const MAXIMO = 120

type Cruda = Record<string, unknown>
const numero = (...v: unknown[]) => v.find((x): x is number => typeof x === 'number' && Number.isFinite(x))
const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** Cómo se llama una escena: lo que se dice en ella, su rótulo, o dónde pasa. Sin las marcas del guion (`*énfasis*`, `nico:`). */
function nombre(e: Cruda): string {
  const dice = Array.isArray(e.dice) ? texto(e.dice[0]) : texto(e.dice)
  const crudo = dice || texto(e.rotulo) || texto(e.titulo) || texto(e.lugar) || (texto(e.plano) === 'clip' ? '' : texto(e.plano))
  return crudo.replace(/^[\p{L}\d_-]{1,20}:\s+/u, '').replace(/[*|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90)
}

export function escenasDe(plan: unknown): EscenaDelPlan[] {
  const p = plan as Cruda | Cruda[] | null
  const lista = Array.isArray(p) ? p : [p?.escenas, p?.tomas, p?.planos].find(Array.isArray)
  if (!Array.isArray(lista) || !lista.length || lista.length > MAXIMO) return []
  const escenas: EscenaDelPlan[] = []
  for (const e of lista as Cruda[]) {
    const desde = numero(e?.desde, e?.inicio, e?.t)
    const dura = numero(e?.dura)
    // Una sola sin su tiempo y no se sabe dónde cae ninguna: mejor sin escenas que mal puestas.
    if (desde === undefined || dura === undefined || dura <= 0) return []
    escenas.push({ nombre: nombre(e), desde, hasta: desde + dura, ...(/(^|[\\/])quieta-\d+\.mp4$/i.test(texto(e.video)) ? { quieta: true as const } : {}) })
  }
  return escenas
}

const leidas = new Map<string, { t: number; escenas: EscenaDelPlan[] }>()
/** Las del plan de una carpeta, releídas solo si cambió. Con un plan ilegible o a medio escribir, ninguna. */
export function escenasDelPlan(carpeta: string): EscenaDelPlan[] {
  const archivo = join(carpeta, PLAN)
  const t = statSync(archivo, { throwIfNoEntry: false })?.mtimeMs
  if (t === undefined) return []
  const antes = leidas.get(archivo)
  if (antes?.t === t) return antes.escenas
  let escenas: EscenaDelPlan[] = []
  try {
    escenas = escenasDe(JSON.parse(readFileSync(archivo, 'utf8').replace(/^\uFEFF/, '')))
  } catch {
    return []
  }
  if (leidas.size > 60) leidas.clear()
  leidas.set(archivo, { t, escenas })
  return escenas
}

/**
 * Si a un video (`<carpeta>/out/x.mp4`) aún le faltan escenas de su historia por animar (`faltanAnimar`). Su agente lo deja ahí para que se vea cómo va,
 * pero no es el final: el piloto no lo publica (el 28 de diciembre una novela estuvo una hora con seis de siete quietas).
 */
export function aMedioAnimar(video: string): boolean {
  const carpeta = dirname(video)
  return faltanAnimar(escenasDelPlan(basename(carpeta) === 'out' ? dirname(carpeta) : carpeta)) > 0
}
