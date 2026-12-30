import assert from 'node:assert/strict'
import test from 'node:test'
import { hayRed } from './red.ts'

test('hay internet si contesta uno de los dos sitios; detrás de un proxy, se da por hecho', async () => {
  const nadie = async () => Promise.reject(new Error('ENOTFOUND'))
  assert.equal(await hayRed(async () => 1, {}), true)
  assert.equal(await hayRed(async (s) => (s.includes('tiktok') ? 1 : nadie()), {}), true)
  assert.equal(await hayRed(nadie, {}), false)
  assert.equal(await hayRed(nadie, { HTTPS_PROXY: 'http://proxy' }), true)
})
