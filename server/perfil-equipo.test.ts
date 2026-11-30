import assert from 'node:assert/strict'
import { test } from 'node:test'
import { caben, nivelDe } from './perfil-equipo.ts'

test('el nivel del equipo sale de los hilos, la memoria y la tarjeta', () => {
  assert.equal(nivelDe({ hilos: 4, memoriaGB: 16, vramGB: 0, appleSilicon: false }), 'basico')
  assert.equal(nivelDe({ hilos: 8, memoriaGB: 7, vramGB: 0, appleSilicon: false }), 'basico')
  assert.equal(nivelDe({ hilos: 8, memoriaGB: 16, vramGB: 0, appleSilicon: false }), 'medio')
  // La laptop de Isaac: i5-13450HX (16 hilos), 25 GB, RTX 3050 de 6 GB.
  assert.equal(nivelDe({ hilos: 16, memoriaGB: 25, vramGB: 6, appleSilicon: false }), 'alto')
  assert.equal(nivelDe({ hilos: 8, memoriaGB: 16, vramGB: 16, appleSilicon: true }), 'alto')
})

test('los videos a la vez nunca bajan de uno', () => {
  assert.ok(caben(4) >= 1)
  assert.ok(caben(0) >= 1)
})
