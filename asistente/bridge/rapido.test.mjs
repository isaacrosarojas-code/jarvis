import assert from 'node:assert/strict'
import { test } from 'node:test'
import { promptRapido, vaDirecto } from './rapido.mjs'

test('los mensajes del sistema, los adjuntos y los dictados largos van directo al cerebro completo; lo oído sin su nombre lo decide el rápido', () => {
  assert.equal(vaDirecto('hola, ¿cómo estás?'), false)
  assert.equal(vaDirecto('[SEGUIMIENTO] y eso qué'), false)
  assert.equal(vaDirecto('[REVISION AUTOMATICA] mira la actividad'), true)
  assert.equal(vaDirecto('mira esto [Adjunto: C:\\a.png (imagen)]'), true)
  assert.equal(vaDirecto(Array(70).fill('palabra').join(' ')), true)
  assert.equal(vaDirecto(''), true)
})

test('el prompt rápido lleva el nombre, la personalidad y la marca de acción', () => {
  const p = promptRapido({ trato: 'Isaac', personalidad: 'Habla como un pata peruano.', perfil: '' })
  assert.match(p, /Llámalo «Isaac» \(nunca «señor»\)/)
  assert.match(p, /pata peruano/)
  assert.match(p, /\[ACCION\]/)
})
