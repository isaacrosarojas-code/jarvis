import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { ALTO, ANCHO, parteQuieta, queSeMueva, VideoQuieto } from './quieto.ts'

/** Un dibujo con manchas suaves; `zoom` lo acerca y `boca` mueve una parte por su cuenta. */
const cuadro = (zoom: number, boca = 0) =>
  Uint8Array.from({ length: ANCHO * ALTO }, (_, k) => {
    const x = ((k % ANCHO) - ANCHO / 2) / zoom + ANCHO / 2
    const y = (Math.floor(k / ANCHO) - ALTO / 2) / zoom + ALTO / 2
    const cara = 70 * Math.exp(-((x - 50) ** 2 + (y - 60 - boca) ** 2) / 200)
    return 110 + 50 * Math.sin(x / 9) * Math.cos(y / 11) + cara
  })

test('imágenes quietas: un zoom sobre un dibujo no es movimiento, y una cara que se mueve sí', () => {
  const zoom = Array.from({ length: 12 }, (_, i) => cuadro(1 + i * 0.006))
  assert.equal(parteQuieta(zoom), 1)
  const vivo = Array.from({ length: 12 }, (_, i) => cuadro(1 + i * 0.006, i % 2 ? 5 : 0))
  assert.equal(parteQuieta(vivo), 0)
  assert.equal(parteQuieta([]), 0)
})

test('imágenes quietas: solo se para lo de un estilo animado, y se mide una vez por archivo', async () => {
  const v = join(mkdtempSync(join(tmpdir(), 'quieto-')), 'v.mp4')
  writeFileSync(v, 'x')
  let veces = 0
  const medir = (parte: number) => async () => (veces++, parte)
  await queSeMueva({}, v, medir(1))
  assert.equal(veces, 0)
  await assert.rejects(queSeMueva({ animado: true }, v, medir(0.71)), (e) => e instanceof VideoQuieto && /71 %.*no se publica/.test(e.message))
  await assert.rejects(queSeMueva({ animado: true }, v, medir(0)))
  assert.equal(veces, 1)
  writeFileSync(v, 'otro, ya con sus clips')
  await queSeMueva({ animado: true }, v, medir(0.14))
})
