import assert from 'node:assert/strict'
import test from 'node:test'
import { temporadaDeHoy, temporadasDe } from './temporadas.ts'

test('temporadas: cerca de Navidad avisa cuántos días faltan, y luego viene Año Nuevo', () => {
  assert.deepEqual(temporadasDe(new Date(2026, 11, 21)).map((t) => [t.nombre, t.faltan]), [['Navidad', 4]])
  assert.deepEqual(temporadasDe(new Date(2026, 11, 28)).map((t) => t.nombre), ['Año Nuevo'])
  // Año Nuevo sigue unos días después.
  assert.equal(temporadasDe(new Date(2027, 0, 3))[0].faltan, -2)
  assert.match(temporadaDeHoy(new Date(2026, 11, 21)), /Navidad: faltan 4 días/)
})

test('temporadas: las fechas que se mueven caen en su día, y un día cualquiera no trae nada', () => {
  // Día de la Madre 2027: segundo domingo de mayo (9). Black Friday 2026: cuarto viernes de noviembre (27).
  assert.equal(temporadasDe(new Date(2027, 4, 9)).find((t) => t.nombre === 'Día de la Madre')?.faltan, 0)
  assert.equal(temporadasDe(new Date(2026, 10, 27)).find((t) => t.nombre === 'Black Friday')?.faltan, 0)
  assert.equal(temporadaDeHoy(new Date(2026, 8, 10)), '')
})
