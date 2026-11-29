import assert from 'node:assert/strict'
import { test } from 'node:test'
import { llaveEn } from './portapapeles.ts'

test('toma solo algo con forma de llave de Google', () => {
  assert.equal(llaveEn('AIzaSyD-abcdefghijklmnopqrstuvwxyz01234'), 'AIzaSyD-abcdefghijklmnopqrstuvwxyz01234')
  assert.equal(llaveEn('  mi llave: AIzaSyD_abcdefghijklmnopqrstuvwxyz01234\n'), 'AIzaSyD_abcdefghijklmnopqrstuvwxyz01234')
  assert.equal(llaveEn('hola, esto es un texto cualquiera'), null)
  assert.equal(llaveEn('AIzaCorta'), null)
})
