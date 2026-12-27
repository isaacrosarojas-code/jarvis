import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ActaEquipo, IdAgente, NotaEquipo } from '../shared/oficina.ts'
import { guardar } from './disco.ts'

/**
 * Lo que «Mi equipo» recuerda de una reunión a otra (`data/oficina/memoria.json`): las notas que toma mientras hablas y
 * lo que quedó de cada reunión. Sin esto, cada pregunta empezaba de cero y volvían a pedir lo mismo. Las órdenes («los
 * videos sin música») no caducan y llegan también a quien escribe los guiones (`ordenes`).
 */
interface Memoria { notas: NotaEquipo[]; actas: ActaEquipo[] }
const MAXIMO = 160
const ACTAS = 12

const llano = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim()
/** Dos notas dicen lo mismo si comparten casi todas sus palabras. */
export function mismaNota(a: string, b: string): boolean {
  const [x, y] = [new Set(llano(a).split(' ')), new Set(llano(b).split(' '))]
  const comunes = [...x].filter((p) => y.has(p)).length
  return comunes / Math.max(1, Math.min(x.size, y.size)) >= 0.8 && comunes / Math.max(x.size, y.size) >= 0.55
}

export function memoriaDeEquipo(dir: string, ahora: () => number = Date.now) {
  const archivo = join(dir, 'memoria.json')
  let m: Memoria = { notas: [], actas: [] }
  try {
    const leida = JSON.parse(readFileSync(archivo, 'utf8')) as Partial<Memoria>
    m = { notas: leida.notas ?? [], actas: leida.actas ?? [] }
  } catch {
    // Aún no han apuntado nada.
  }
  const escribir = () => (mkdirSync(dir, { recursive: true }), guardar(archivo, JSON.stringify(m, null, 1)))

  return {
    notas: () => [...m.notas].sort((a, b) => b.t - a.t),
    actas: () => m.actas,
    ordenes: () => m.notas.filter((n) => n.tipo === 'orden').map((n) => n.texto),
    /** Apunta lo que no estaba. Lo repetido solo se refresca: pasa a ser lo más reciente, con las palabras nuevas. */
    apuntar(nuevas: { de: IdAgente; tipo: NotaEquipo['tipo']; texto: string }[]): NotaEquipo[] {
      const hechas: NotaEquipo[] = []
      for (const n of nuevas) {
        const texto = n.texto.replace(/\s+/g, ' ').trim().slice(0, 300)
        if (texto.length < 4) continue
        const vieja = m.notas.find((x) => mismaNota(x.texto, texto))
        const nota: NotaEquipo = { id: vieja?.id ?? randomBytes(5).toString('hex'), t: ahora(), de: n.de, tipo: n.tipo, texto }
        m.notas = [...m.notas.filter((x) => x !== vieja), nota]
        if (!vieja) hechas.push(nota)
      }
      // Las órdenes no se tiran: de lo demás, lo más viejo.
      while (m.notas.length > MAXIMO) {
        const k = m.notas.findIndex((x) => x.tipo !== 'orden')
        m.notas.splice(k < 0 ? 0 : k, 1)
      }
      if (nuevas.length) escribir()
      return hechas
    },
    borrar(id: string) {
      m.notas = m.notas.filter((n) => n.id !== id)
      escribir()
    },
    acta(texto: string) {
      if (!texto.trim()) return
      m.actas = [...m.actas, { t: ahora(), texto: texto.trim().slice(0, 1500) }].slice(-ACTAS)
      escribir()
    }
  }
}
export type MemoriaEquipo = ReturnType<typeof memoriaDeEquipo>
