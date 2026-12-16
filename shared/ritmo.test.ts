import assert from 'node:assert/strict'
import { test } from 'node:test'
import { horasDelRitmo, huecos, MEJORES_MAX, ordenDeHoras, resumenRitmo, RITMO_VERTICAL, tocaElDia, validarRitmo } from './ritmo.ts'
import type { Ritmo } from './types.ts'

const cinco: Ritmo = { porDia: 5, cadaDias: 1, inicio: '2026-10-01', desde: '12:00', cadaMin: 60 }
const manana = new Date('2026-10-27T09:00').getTime()

test('llena el día por orden y no deja un hueco vacío por delante', () => {
  assert.deepEqual(huecos(cinco, 3, ['2026-10-27 13:00'], manana), ['2026-10-27 12:00', '2026-10-27 14:00', '2026-10-27 15:00'])
  // Lo que ya pasó de hoy no cuenta como hueco.
  assert.deepEqual(huecos(cinco, 2, [], new Date('2026-10-27T15:30').getTime()), ['2026-10-27 16:00', '2026-10-28 12:00'])
})

test('cada cuántos días cuenta desde el inicio', () => {
  const dos: Ritmo = { ...cinco, porDia: 2, cadaDias: 3, inicio: '2026-10-26' }
  assert.ok(tocaElDia(dos, '2026-10-29'))
  assert.ok(!tocaElDia(dos, '2026-10-27'))
  // Antes del inicio también: el ritmo sigue hacia atrás.
  assert.ok(tocaElDia(dos, '2026-10-23'))
  assert.deepEqual(huecos(dos, 3, [], manana), ['2026-10-29 12:00', '2026-10-29 13:00', '2026-11-01 12:00'])
})

test('un día con más de los de ahora (de un ritmo de antes) ya está lleno', () => {
  const dos: Ritmo = { ...cinco, porDia: 2 }
  // Hoy ya tiene dos a otras horas: el siguiente va mañana.
  assert.deepEqual(huecos(dos, 1, ['2026-10-27 15:00', '2026-10-27 16:00'], manana), ['2026-10-28 12:00'])
})

test('lo que se guarda se revisa', () => {
  assert.throws(() => validarRitmo({ ...cinco, porDia: 0 }, cinco), /Videos por día/)
  assert.throws(() => validarRitmo({ ...cinco, desde: '22:00', porDia: 3 }, cinco), /medianoche/)
  assert.throws(() => validarRitmo({ ...cinco, desde: '25:00' }, cinco), /hora/)
  // Sin `inicio`, se queda el de antes si no cambian los días.
  assert.equal(validarRitmo({ ...cinco, inicio: undefined, porDia: 2 }, cinco).inicio, '2026-10-01')
  assert.equal(resumenRitmo(validarRitmo({ ...cinco, porDia: 2, cadaDias: 3, cadaMin: 360 }, cinco)), '2 cada 3 días, de 12:00 a 18:00')
  assert.equal(resumenRitmo({ ...cinco, porDia: 1 }), '1 al día, a las 12:00')
})

test('las mejores horas: las noches primero, separadas por dos horas, en orden del día y sin pasar del tope', () => {
  const mejores: Ritmo = { ...cinco, porDia: 3, modo: 'mejores' }
  assert.deepEqual(horasDelRitmo(mejores), ['09:00', '19:00', '21:00'])
  // Seis al día ya no caen cinco entre las 18:00 y las 22:00: seguidos se quitan alcance.
  assert.deepEqual(horasDelRitmo({ ...mejores, porDia: 6 }), ['07:00', '09:00', '12:00', '19:00', '21:00', '23:00'])
  assert.equal(horasDelRitmo({ ...mejores, porDia: MEJORES_MAX }).length, MEJORES_MAX)
  // Los huecos salen de esas horas, como con las fijas.
  assert.deepEqual(huecos(mejores, 4, ['2026-10-27 21:00'], manana), ['2026-10-27 09:00', '2026-10-27 19:00', '2026-10-28 09:00', '2026-10-28 19:00'])
  assert.equal(resumenRitmo(mejores), '3 al día, a las mejores horas (09:00, 19:00 y 21:00)')
  // Guardarlo no pide hora del primero y conserva la de antes, por si vuelve a elegirla él.
  const guardado = validarRitmo({ porDia: 4, cadaDias: 1, modo: 'mejores' }, cinco)
  assert.equal(guardado.modo, 'mejores')
  assert.equal(guardado.desde, '12:00')
  assert.throws(() => validarRitmo({ ...mejores, porDia: MEJORES_MAX + 1 }, cinco), /Videos por día/)
  // Lo guardado antes de que existiera el modo sigue con sus horas.
  assert.equal(validarRitmo({ ...cinco, modo: undefined }, cinco).modo, 'fijo')
})

test('con lo aprendido de la cuenta, sus horas buenas van primero y las malas dejan su lugar a otras sin probar', () => {
  assert.deepEqual(ordenDeHoras().slice(0, 3), [19, 21, 20])
  const orden = ordenDeHoras({ buenas: [12, 19], malas: [21], videos: 12 })
  assert.deepEqual(orden.slice(0, 3), [12, 19, 20])
  assert.equal(orden.at(-1), 21)
  const r: Ritmo = { ...RITMO_VERTICAL, porDia: 3, modo: 'mejores' }
  assert.deepEqual(horasDelRitmo(r), ['09:00', '19:00', '21:00'])
  assert.deepEqual(horasDelRitmo({ ...r, aprendidas: { buenas: [12, 19], malas: [21], videos: 12 } }), ['12:00', '19:00', '22:00'])
  assert.match(resumenRitmo({ ...r, aprendidas: { buenas: [12], malas: [], videos: 6 } }), /mejores horas de tu cuenta/)
})

test('cambiar el ritmo a mano no borra lo aprendido', () => {
  const antes: Ritmo = { ...RITMO_VERTICAL, aprendidas: { buenas: [19], malas: [12], videos: 8 } }
  assert.deepEqual(validarRitmo({ porDia: 4, cadaDias: 1, modo: 'mejores' }, antes).aprendidas, antes.aprendidas)
})

test('ritmo: con «Mis horas», cada video a la hora elegida', () => {
  const r = validarRitmo({ modo: 'propias', horas: ['18:00', '06:00', '11:30'], cadaDias: 1 }, RITMO_VERTICAL)
  assert.deepEqual(horasDelRitmo(r), ['06:00', '11:30', '18:00'])
  assert.equal(r.porDia, 3)
  assert.equal(resumenRitmo(r), '3 al día, a las 06:00, 11:30 y 18:00')
  assert.throws(() => validarRitmo({ modo: 'propias', horas: ['25:00'], cadaDias: 1 }, RITMO_VERTICAL), /no es una hora/)
  assert.throws(() => validarRitmo({ modo: 'propias', horas: [], cadaDias: 1 }, RITMO_VERTICAL), /de 1 a 24/)
})
