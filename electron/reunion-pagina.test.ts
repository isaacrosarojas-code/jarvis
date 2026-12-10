import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loNuevoDelSubtitulo, NO_ES_DICHO } from './reunion-pagina.ts'

test('de una fila de subtítulos que Meet reescribe se manda solo lo nuevo, en palabras enteras', () => {
  assert.equal(loNuevoDelSubtitulo('', 'Hola, ¿me escuchas?'), 'Hola, ¿me escuchas?')
  assert.equal(loNuevoDelSubtitulo('Hola, ¿me', 'Hola, ¿me escuchas bien?'), 'escuchas bien?')
  // Meet corrige una palabra ya mandada: no se repite la frase.
  assert.equal(loNuevoDelSubtitulo('Isaac como estas', 'Isaac, ¿cómo estás? Te quería preguntar'), 'Te quería preguntar')
  // En una frase larga borra el principio: antes salía «ome escuchas».
  assert.equal(loNuevoDelSubtitulo('quería saber si este jarvis funciona con mensajes de WhatsApp', 'funciona con mensajes de WhatsApp o solo con Meet, ¿me escuchas?'), 'o solo con Meet, ¿me escuchas?')
  // Sin nada en común, la fila ya es otra frase: va entera.
  assert.equal(loNuevoDelSubtitulo('Buenas noches a todos', 'Ahora sí se ve la pantalla'), 'Ahora sí se ve la pantalla')
  assert.equal(loNuevoDelSubtitulo('Hola', 'Hola'), '')
})

test('el botón «Ir al final» del recuadro de subtítulos no es nadie hablando', () => {
  assert.ok(NO_ES_DICHO.test('Ir al final'))
  assert.ok(NO_ES_DICHO.test('Jump to bottom'))
  assert.ok(!NO_ES_DICHO.test('Ir al final de la página de precios'))
})
