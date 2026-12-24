import assert from 'node:assert/strict'
import { test } from 'node:test'
import { wavDesde } from './equipo-en-meet.ts'

test('una frase cortada sigue desde donde iba, en un WAV que se puede oír', () => {
  const m = Float32Array.from({ length: 1000 }, (_, i) => (i < 500 ? 0 : 2))
  const b = Buffer.from(wavDesde(m, 1000, 0.5))
  assert.equal(b.subarray(0, 4).toString(), 'RIFF')
  assert.equal(b.subarray(8, 16).toString(), 'WAVEfmt ')
  assert.equal(b.readUInt32LE(24), 1000)
  assert.equal(b.readUInt32LE(40), 1000)
  assert.equal(b.length, 44 + 1000)
  assert.equal(b.readInt16LE(44), 32767)
  assert.equal(wavDesde(m, 1000, 9).byteLength, 44)
})
