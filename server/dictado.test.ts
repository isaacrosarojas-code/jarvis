import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dictado } from './dictado.ts'

/** Una respuesta de mentira que guarda el estado y el JSON. */
async function llamar(metodo: string, cuerpo?: Buffer) {
  let status = 0, datos = ''
  const res = { writeHead(s: number) { status = s }, end(s: string) { datos = s } } as unknown as ServerResponse
  const req = Object.assign(Readable.from(cuerpo ? [cuerpo] : []), { method: metodo, headers: { 'content-type': 'audio/webm' } }) as unknown as IncomingMessage
  await dictado(req, res)
  return { status, datos: JSON.parse(datos) }
}

test('GET /api/dictado dice si el asistente responde; sin él, el botón no sale', async (t) => {
  const anterior = globalThis.fetch
  t.after(() => { globalThis.fetch = anterior })
  globalThis.fetch = (async () => new Response('{}', { status: 200 })) as typeof fetch
  assert.deepEqual(await llamar('GET'), { status: 200, datos: { disponible: true } })
  globalThis.fetch = (async () => { throw new Error('apagado') }) as typeof fetch
  assert.deepEqual(await llamar('GET'), { status: 200, datos: { disponible: false } })
})

test('POST /api/dictado manda el audio al oído local del asistente y devuelve el texto', async (t) => {
  const anterior = globalThis.fetch
  t.after(() => { globalThis.fetch = anterior })
  const pedidos: { url: string; headers: Record<string, string>; largo: number }[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    pedidos.push({ url, headers: init?.headers as Record<string, string>, largo: (init?.body as Buffer).length })
    return Response.json({ text: '  hola jarvis  ' })
  }) as typeof fetch
  assert.deepEqual(await llamar('POST', Buffer.alloc(3000)), { status: 200, datos: { texto: 'hola jarvis' } })
  assert.match(pedidos[0].url, /:8787\/stt$/)
  assert.equal(pedidos[0].headers['x-jarvis-local'], '1')
  assert.equal(pedidos[0].largo, 3000)
  globalThis.fetch = (async () => { throw new Error('apagado') }) as typeof fetch
  assert.equal((await llamar('POST', Buffer.alloc(10))).status, 502)
  assert.equal((await llamar('PUT')).status, 405)
})
