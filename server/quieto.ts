/**
 * Cuánto de un video es una imagen quieta con zoom. El 28 de diciembre salió una novela con sus 8 escenas dibujadas y nada
 * más que un acercamiento, y el dueño prohibió publicar otra así. Aquí se mide el video terminado, no lo que diga su
 * agente: de cada cuarto de segundo al siguiente se quita lo que hizo la cámara (acercarse, alejarse, correrse) y se mira
 * si algo se movió por su cuenta: una boca, una mano, el pelo. La franja de los subtítulos no cuenta.
 *
 * Medido el 29 de diciembre con los videos hechos hasta entonces: los animados (`animado` en su card), de 0 a 14 % quietos;
 * los que salieron con imágenes quietas, de 67 a 79 %.
 */
import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import type { Card } from '../shared/types.ts'

export const ANCHO = 108
export const ALTO = 192
const POR_SEGUNDO = 4
/** El lado de cada cuadrito: con menos, el ruido del video parece movimiento; con más, una boca se pierde. */
const LADO = 8
/** Lo que cambia un cuadrito (de 0 a 255) para decir que se movió. */
const CAMBIA = 2.5
/** Los renglones donde van los subtítulos y las letras de casi todos los estilos. */
const LETRAS = [0.6, 0.88]

const esLetra = (y: number) => y >= LETRAS[0] * ALTO && y < LETRAS[1] * ALTO

/** `b`, con la cámara de `a`: el mejor acercamiento y corrimiento (mínimos cuadrados, sin hacer caso a lo que se mueve solo). */
function camara(a: Uint8Array, b: Uint8Array): (x: number, y: number) => number {
  let [s, dx, dy] = [0, 0, 0]
  const punto = (x: number, y: number) => {
    const u = Math.min(ANCHO - 1.001, Math.max(0, x + dx + s * (x - ANCHO / 2)))
    const v = Math.min(ALTO - 1.001, Math.max(0, y + dy + s * (y - ALTO / 2)))
    const [i, j] = [Math.floor(u), Math.floor(v)]
    const [p, q] = [u - i, v - j]
    const k = j * ANCHO + i
    return (b[k] * (1 - p) + b[k + 1] * p) * (1 - q) + (b[k + ANCHO] * (1 - p) + b[k + ANCHO + 1] * p) * q
  }
  for (let vuelta = 0; vuelta < 8; vuelta++) {
    const m = [0, 0, 0, 0, 0, 0]
    const r = [0, 0, 0]
    for (let y = 2; y < ALTO - 2; y += 2) {
      if (esLetra(y)) continue
      for (let x = 2; x < ANCHO - 2; x += 2) {
        const gx = (punto(x + 1, y) - punto(x - 1, y)) / 2
        const gy = (punto(x, y + 1) - punto(x, y - 1)) / 2
        const e = a[y * ANCHO + x] - punto(x, y)
        const w = 1 / (1 + (e / 6) ** 2)
        const gs = gx * (x - ANCHO / 2) + gy * (y - ALTO / 2)
        m[0] += w * gs * gs; m[1] += w * gs * gx; m[2] += w * gs * gy
        m[3] += w * gx * gx; m[4] += w * gx * gy; m[5] += w * gy * gy
        r[0] += w * gs * e; r[1] += w * gx * e; r[2] += w * gy * e
      }
    }
    const [A, B, C, D, E, F] = m
    const det = A * (D * F - E * E) - B * (B * F - E * C) + C * (B * E - D * C)
    if (Math.abs(det) < 1e-6) break
    const ds = (r[0] * (D * F - E * E) - B * (r[1] * F - E * r[2]) + C * (r[1] * E - D * r[2])) / det
    const ux = (A * (r[1] * F - E * r[2]) - r[0] * (B * F - E * C) + C * (B * r[2] - r[1] * C)) / det
    const uy = (A * (D * r[2] - r[1] * E) - B * (B * r[2] - r[1] * C) + r[0] * (B * E - D * C)) / det
    s += ds; dx += ux; dy += uy
    if (Math.abs(ds) * ANCHO + Math.abs(ux) + Math.abs(uy) < 0.02) break
  }
  return punto
}

/** Qué parte del cuadro se movió por su cuenta entre dos cuadros, de 0 a 1. */
function movido(a: Uint8Array, b: Uint8Array): number {
  const en = camara(a, b)
  let [hay, mueve] = [0, 0]
  for (let y0 = 4; y0 + LADO <= ALTO - 4; y0 += LADO) {
    if (esLetra(y0 + LADO / 2)) continue
    for (let x0 = 4; x0 + LADO <= ANCHO - 4; x0 += LADO) {
      let suma = 0
      for (let y = y0; y < y0 + LADO; y++) for (let x = x0; x < x0 + LADO; x++) suma += Math.abs(a[y * ANCHO + x] - en(x, y))
      hay++
      if (suma / LADO ** 2 > CAMBIA) mueve++
    }
  }
  return mueve / hay
}

/** De 0 a 1, la parte del video en que nada se mueve por su cuenta. */
export function parteQuieta(cuadros: Uint8Array[]): number {
  const pasos = cuadros.slice(1).filter((c, i) => movido(cuadros[i], c) < 0.02).length
  return cuadros.length > 1 ? pasos / (cuadros.length - 1) : 0
}

/** Con más de esto quieto, un video animado no se publica. */
export const DEMASIADO = 0.3

export class VideoQuieto extends Error {
  constructor(parte: number) {
    super(`El ${Math.round(parte * 100)} % de este video son imágenes quietas, sin nadie que se mueva: no se publica. Faltan sus clips animados.`)
  }
}

const medidos = new Map<string, Promise<number>>()
/** Falla con `VideoQuieto` si un video de un estilo animado tiene imágenes quietas. El que no se puede medir pasa: ya lo dirá la red. */
export async function queSeMueva(card: Pick<Card, 'animado'>, ruta: string, medir = async (r: string) => parteQuieta(await cuadrosDe(r))) {
  if (!card.animado) return
  let clave = ruta
  try {
    const { size, mtimeMs } = statSync(ruta)
    clave = `${ruta}|${size}|${mtimeMs}`
  } catch {
    return
  }
  if (!medidos.has(clave)) medidos.set(clave, medir(ruta).catch(() => 0))
  const parte = await medidos.get(clave)!
  if (parte > DEMASIADO) throw new VideoQuieto(parte)
}

function cuadrosDe(ruta: string): Promise<Uint8Array[]> {
  return new Promise((bien, mal) => {
    const p = spawn('ffmpeg', ['-nostdin', '-v', 'error', '-i', ruta, '-an', '-vf', `fps=${POR_SEGUNDO},scale=${ANCHO}:${ALTO}:flags=area,format=gray,gblur=sigma=2`, '-f', 'rawvideo', '-'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
    const trozos: Buffer[] = []
    p.stdout.on('data', (d: Buffer) => trozos.push(d))
    p.on('error', mal)
    p.on('close', (c) => {
      const t = Buffer.concat(trozos)
      const uno = ANCHO * ALTO
      if (c || t.length < uno) return mal(new Error('No se pudo leer el video'))
      bien(Array.from({ length: Math.floor(t.length / uno) }, (_, i) => t.subarray(i * uno, (i + 1) * uno)))
    })
  })
}
