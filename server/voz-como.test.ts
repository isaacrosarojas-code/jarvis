/** La voz del catálogo más rápida o más aguda (`conComo`) y la neural que presta su habla a una clonada (`baseDe`). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
// @ts-expect-error: el asistente es JavaScript sin tipos.
import { CATALOGO, baseDe, conComo } from '../asistente/local/voces.mjs'

const voz = (id: string) => CATALOGO.find((v: { id: string }) => v.id === id)

test('conComo suma la rapidez y el tono a los que la voz ya trae, sin salirse de lo que suena natural', () => {
  const alex = voz('pe-alex'), grave = voz('jarvis-grave')
  assert.equal(conComo(alex, null), alex)
  assert.equal(conComo(alex, { rapidez: 1 }), alex)
  assert.deepEqual([conComo(alex, { rapidez: 1.16, tono: 1.06 })].map((v) => [v.rate, v.pitch]), [['+16%', '+8Hz']])
  assert.deepEqual([conComo(grave, { rapidez: 1.1, tono: 0.9 })].map((v) => [v.rate, v.pitch]), [['+7%', '-16Hz']])
  assert.equal(conComo(alex, { rapidez: 9 }).rate, '+70%')
  assert.equal(conComo(alex, { rapidez: 'x', tono: -3 }), alex)
})

test('una clonada habla con la neural de su género, o con la que diga su ficha', () => {
  assert.equal(baseDe({ genero: 'mujer' }).id, 'pe-camila')
  assert.equal(baseDe({ genero: 'varon' }).id, 'pe-alex')
  assert.equal(baseDe({ genero: 'varon', base: 'mx-jorge' }).id, 'mx-jorge')
})
