import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { MUESTRAS_URL } from '../shared/muestras.ts'
import { muestras } from './muestras.ts'

async function conServidor(red: typeof fetch, prueba: (url: string, dir: string, red: { pedidos: string[] }) => Promise<void>, antes?: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'muestras-'))
  antes?.(dir)
  const pedidos: string[] = []
  const espia = ((u: string, o?: RequestInit) => (pedidos.push(String(u)), red(u, o))) as typeof fetch
  const m = muestras(dir, espia)
  const servidor = createServer(async (req, res) => {
    if (!(await m.api(req, res, new URL(req.url!, 'http://x')))) res.writeHead(404).end()
  })
  await new Promise<void>((r) => servidor.listen(0, '127.0.0.1', r))
  try {
    await prueba(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}`, dir, { pedidos })
  } finally {
    servidor.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const LISTA = {
  muestras: [
    { card: 'video-low-poly', video: 'video-low-poly-1.mp4', portada: 'video-low-poly-1.jpg', tema: 'cómo llega el agua a tu casa', vertical: true },
    { card: 'malo', video: '../fuera.mp4', portada: 'x.jpg', tema: 'no' }
  ]
}

const github = (async (u: string) => {
  if (u === `${MUESTRAS_URL}/muestras.json`) return new Response(JSON.stringify(LISTA))
  if (u === `${MUESTRAS_URL}/video-low-poly-1.mp4`) return new Response('mp4 de prueba')
  return new Response('no', { status: 404 })
}) as typeof fetch

test('lista las muestras bien formadas y baja cada video una sola vez', async () => {
  await conServidor(github, async (url, dir, { pedidos }) => {
    const todas = await (await fetch(`${url}/api/muestras`)).json()
    assert.deepEqual(Object.keys(todas), ['video-low-poly'], 'un nombre con carpetas no entra')
    assert.equal(todas['video-low-poly'].video, '/api/muestras/video-low-poly-1.mp4')
    assert.equal(todas['video-low-poly'].muestra, 'cómo llega el agua a tu casa')
    assert.equal(await (await fetch(`${url}${todas['video-low-poly'].video}`)).text(), 'mp4 de prueba')
    assert.equal(await (await fetch(`${url}${todas['video-low-poly'].video}`)).text(), 'mp4 de prueba')
    assert.equal(pedidos.filter((p) => p.endsWith('.mp4')).length, 1, 'la segunda vez sale del disco')
    assert.equal(pedidos.filter((p) => p.endsWith('muestras.json')).length, 1, 'la lista se lee cada 12 h, no en cada petición')
    assert.ok(existsSync(join(dir, 'muestras.json')))
    assert.equal((await fetch(`${url}/api/muestras/otro-1.mp4`)).status, 404, 'solo se baja lo de la lista')
  })
})

test('sin internet, usa la última lista que se bajó', async () => {
  const sinRed = (async () => {
    throw new Error('sin internet')
  }) as typeof fetch
  await conServidor(
    sinRed,
    async (url) => {
      const todas = await (await fetch(`${url}/api/muestras`)).json()
      assert.deepEqual(Object.keys(todas), ['video-low-poly'])
      assert.equal((await fetch(`${url}${todas['video-low-poly'].video}`)).status, 502, 'el video no estaba bajado')
    },
    (dir) => writeFileSync(join(dir, 'muestras.json'), JSON.stringify(LISTA))
  )
})

test('al leer la lista, borra las muestras que ya no están en ella', async () => {
  await conServidor(
    github,
    async (_url, dir) => {
      await fetch(`${_url}/api/muestras`)
      assert.equal(existsSync(join(dir, 'video-low-poly-0.mp4')), false)
    },
    (dir) => writeFileSync(join(dir, 'video-low-poly-0.mp4'), 'la de antes')
  )
})
