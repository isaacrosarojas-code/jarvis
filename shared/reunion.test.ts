import { test } from 'node:test'
import assert from 'node:assert/strict'
import { esEco, linkDeMeet } from './reunion.ts'

test('solo acepta links de Google Meet', () => {
  assert.equal(linkDeMeet('https://meet.google.com/abc-defg-hij'), 'https://meet.google.com/abc-defg-hij')
  assert.equal(linkDeMeet(' https://meet.google.com/abc-defg-hij?authuser=0 '), 'https://meet.google.com/abc-defg-hij?authuser=0')
  assert.equal(linkDeMeet('http://meet.google.com/abc-defg-hij'), null)
  assert.equal(linkDeMeet('https://meet.google.com.evil.com/abc-defg-hij'), null)
  assert.equal(linkDeMeet('https://zoom.us/j/123'), null)
  assert.equal(linkDeMeet('hola'), null)
})

test('una frase de la llamada encima de cuando tú hablabas es tu eco', () => {
  const mias: [number, number][] = [[1000, 3000]]
  assert.equal(esEco(1400, 3400, mias), true)
  assert.equal(esEco(5000, 7000, mias), false)
  assert.equal(esEco(2800, 6000, mias), false)
})
