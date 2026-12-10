import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decidirTurno, esPregunta, esRelleno, meNombran, ordenDelDueno, PAUSA_ENTRE_INTERVENCIONES, pareceIngles, type Situacion } from './turnos.ts'

test('reconoce un subtítulo de Meet escrito en inglés cuando se habla español', () => {
  // Lo que escribió Meet el 9 de diciembre de lo que se dijo en español.
  assert.ok(pareceIngles("I'm a 22 year old. This is."))
  assert.ok(pareceIngles('This is what I has been help.'))
  assert.ok(!pareceIngles('Paso tres y después la página especial, ¿ya está?'))
  assert.ok(!pareceIngles('Quieres.'))
  assert.ok(!pareceIngles('El plan es para la tienda de Isaac'))
})

test('sabe cuándo le hablan a él', () => {
  assert.ok(meNombran('Jarvis, ¿cuánto cuesta el pack?'))
  assert.ok(meNombran('Oye Yaris, explícale'))
  assert.ok(meNombran('que el asistente nos diga cómo se descarga'))
  assert.ok(meNombran('¿la IA puede responder eso?'))
  assert.ok(!meNombran('¿cuánto cuesta el pack?'))
})

test('distingue preguntas de relleno', () => {
  assert.ok(esPregunta('¿Cómo lo recibo?'))
  assert.ok(esPregunta('cuanto cuesta con el bono'))
  assert.ok(esPregunta('se puede pagar con Yape'))
  assert.ok(!esPregunta('Perfecto, me parece bien'))
  assert.ok(esRelleno('Hola, buenas tardes'))
  assert.ok(esRelleno('ok gracias'))
  assert.ok(esRelleno('¿me escuchan?'))
  assert.ok(!esRelleno('¿Cuánto cuesta el pack completo con los bonos?'))
})

test('las órdenes del dueño', () => {
  assert.equal(ordenDelDueno('JARVIS, silencio'), 'callar')
  assert.equal(ordenDelDueno('Jarvis, para'), 'callar')
  assert.equal(ordenDelDueno('Jarvis, ¿para qué sirve el bono?'), 'responder')
  assert.equal(ordenDelDueno('Jarvis, ya puedes participar'), 'participar')
  assert.equal(ordenDelDueno('Jarvis, explícales cómo se descarga'), 'responder')
  assert.equal(ordenDelDueno('vamos con el siguiente punto'), null)
})

const base: Situacion = { modo: 'responder', silenciado: false, nombrado: false, pregunta: true, delDueno: false, desdeSuUltima: PAUSA_ENTRE_INTERVENCIONES }

test('toma la palabra solo cuando toca', () => {
  assert.equal(decidirTurno(base), 'hablar')
  assert.equal(decidirTurno({ ...base, modo: 'notas', nombrado: true }), 'nada')
  assert.equal(decidirTurno({ ...base, modo: 'sugerir' }), 'sugerir')
  assert.equal(decidirTurno({ ...base, modo: 'sugerir', nombrado: true }), 'hablar') // si lo nombran, responde
  assert.equal(decidirTurno({ ...base, desdeSuUltima: 2000 }), 'sugerir') // no habla muy seguido
  assert.equal(decidirTurno({ ...base, desdeSuUltima: 2000, nombrado: true }), 'hablar') // salvo que lo nombren
  // Lo que dice el cliente sin preguntar («está caro», «lo voy a pensar») también lo atiende, con más pausa.
  assert.equal(decidirTurno({ ...base, pregunta: false }), 'hablar')
  assert.equal(decidirTurno({ ...base, pregunta: false, desdeSuUltima: 6000 }), 'sugerir')
  assert.equal(decidirTurno({ ...base, pregunta: false, modo: 'sugerir' }), 'sugerir')
  assert.equal(decidirTurno({ ...base, delDueno: true }), 'nada') // no le responde al dueño
  assert.equal(decidirTurno({ ...base, delDueno: true, nombrado: true, modo: 'sugerir' }), 'hablar') // el dueño se lo pide
  assert.equal(decidirTurno({ ...base, silenciado: true }), 'nada')
  assert.equal(decidirTurno({ ...base, silenciado: true, nombrado: true }), 'sugerir')
})
