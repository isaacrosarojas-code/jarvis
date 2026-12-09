import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cuantoEsperar, esEco, normalizarOido } from './frase-oida.ts'

const corta = (t: string) => /\b(para|detente|jarvis)\b/i.test(t)

test('una frase que termina en preposición o artículo espera el resto, aunque el transcriptor le ponga punto', () => {
  assert.equal(cuantoEsperar('Ábreme el.', corta), 'sigue')
  assert.equal(cuantoEsperar('Quiero que busques el precio de', corta), 'sigue')
  assert.equal(cuantoEsperar('pon música y', corta), 'sigue')
  assert.equal(cuantoEsperar('Lo que necesito es...', corta), 'sigue')
  assert.equal(cuantoEsperar('what is the weather in', corta), 'sigue')
})

test('una frase completa sale al instante o tras un respiro', () => {
  assert.equal(cuantoEsperar('¿Qué hora es?', corta), 'ya')
  assert.equal(cuantoEsperar('Abre Chrome.', corta), 'ya')
  assert.equal(cuantoEsperar('Hola.', corta), 'ya')
  assert.equal(cuantoEsperar('ya sé dónde está', corta), 'breve')
  assert.equal(cuantoEsperar('mejor hazlo tú', corta), 'breve')
  assert.equal(cuantoEsperar('para', corta), 'breve')
  assert.equal(cuantoEsperar('abre', corta), 'sigue')
})

test('normaliza tildes y signos igual en lo oído y en lo dicho', () => {
  assert.equal(normalizarOido('¿Qué más, mañana?'), 'que mas manana')
})

test('una pregunta nueva en español no se toma por eco aunque comparta palabras comunes', () => {
  const dicho = 'La reunión de mañana es a las tres en la oficina.'
  assert.equal(esEco('¿Y la de pasado mañana?', dicho, corta), false)
  assert.equal(esEco('¿Qué tengo en la agenda para el viernes?', dicho, corta), false)
})

test('su propia voz vuelta por el micrófono sí es eco', () => {
  const dicho = 'La reunión de mañana es a las tres en la oficina.'
  assert.equal(esEco('reunión de mañana a las tres en la oficina', dicho, corta), true)
  assert.equal(esEco('Jarvis, la reunión de mañana', dicho, corta), false)
})
