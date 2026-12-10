import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { test } from 'node:test'
import type { TrabajoFlow } from '../shared/types.ts'
import { flow } from './flow/index.ts'
import { FalloKie, generarEnKie, type RedKie } from './flow/kie.ts'

/** Un MP4 mínimo: lo que mira `tipoDeArchivo`. */
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(12)])

/** Un Kie de mentira: contesta lo que le toca a cada ruta y apunta lo pedido. `estados`: lo que va diciendo la tarea. */
function kieFalso(estados: object[], creada: object = { code: 200, data: { taskId: 't1' } }) {
  const pedidos: { url: string; cuerpo?: string }[] = []
  let i = 0
  const red: RedKie = {
    ahora: () => 0,
    dormir: async () => {},
    fetch: (async (url: string, init?: RequestInit) => {
      pedidos.push({ url, cuerpo: typeof init?.body === 'string' ? init.body : undefined })
      const json = (d: object) => new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json' } })
      if (url.endsWith('/api/file-stream-upload')) return json({ code: 200, data: { downloadUrl: `https://tempfile.kie/subida${pedidos.length}.png` } })
      if (url.endsWith('/api/v1/jobs/createTask')) return json(creada)
      if (url.includes('/api/v1/jobs/recordInfo')) return json({ code: 200, data: estados[Math.min(i++, estados.length - 1)] })
      if (url.endsWith('/api/v1/chat/credit')) return json({ code: 200, data: 970 })
      if (url === 'https://tempfile.kie/clip.mp4') return new Response(MP4)
      return new Response('no', { status: 404 })
    }) as typeof fetch
  }
  return { red, pedidos }
}

test('Kie sube las imágenes, crea la tarea, espera a que acabe y baja el video', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jarvis-kie-'))
  try {
    const cuadro = join(dir, 'cuadro.png')
    await writeFile(cuadro, 'x')
    const { red, pedidos } = kieFalso([{ state: 'waiting' }, { state: 'generating' }, { state: 'success', resultJson: '{"resultUrls":["https://tempfile.kie/clip.mp4"]}', creditsConsumed: 30 }])
    const hecho = await generarEnKie('llave', { modelo: 'Kie · Veo 3.1 Lite', prompt: 'un perro', formato: '9:16', referencias: [], cuadros: [cuadro] }, join(dir, 'bajada'), red)
    assert.equal(hecho.creditos, 30)
    assert.equal(hecho.tarea, 't1')
    assert.deepEqual(await readFile(hecho.archivo), MP4)
    const creada = JSON.parse(pedidos.find((p) => p.url.endsWith('createTask'))!.cuerpo!)
    // El cuadro va como la dirección que dio la subida, no como ruta de la computadora.
    assert.deepEqual(creada.input.image_urls, ['https://tempfile.kie/subida1.png'])
    assert.equal(creada.model, 'veo-3-1')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('lo que Kie no hizo dice si cobró; lo que no empezó no es un fallo de Kie', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jarvis-kie-'))
  const pedido = { modelo: 'Kie · Nano Banana 2', prompt: 'un gato', formato: '1:1', referencias: [], cuadros: [] }
  try {
    const fallo = await generarEnKie('llave', pedido, dir, kieFalso([{ state: 'fail', failMsg: 'content policy', creditsConsumed: 0 }]).red).catch((e) => e)
    assert.ok(fallo instanceof FalloKie)
    assert.equal(fallo.message, 'content policy')
    assert.equal(fallo.cobro, 0)
    const sinSaldo = await generarEnKie('llave', pedido, dir, kieFalso([], { code: 402, msg: 'Insufficient credits' }).red).catch((e) => e)
    assert.ok(!(sinSaldo instanceof FalloKie))
    assert.match(sinSaldo.message, /No queda saldo en Kie/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('un modelo de Kie se pide por la misma API de Flow, sin cuentas de Google, y respeta su tope', async () => {
  const app = await mkdtemp(join(tmpdir(), 'jarvis-kie-'))
  let llave = ''
  const { red } = kieFalso([{ state: 'success', resultJson: '{"resultUrls":["https://tempfile.kie/clip.mp4"]}', creditsConsumed: 30 }])
  try {
    const servicio = flow(app, { cuenta: () => null, enEdge: async () => { throw new Error('No debe abrir Google') }, abrirEnEdge: async () => {} }, undefined, {
      llaveKie: () => llave,
      saldoKie: async () => 970,
      generarEnKie: (l, p, bajada) => generarEnKie(l, p, bajada, red)
    })
    const llamar = async (ruta: string, cuerpo?: object) => {
      const req = Object.assign(Readable.from(cuerpo ? [Buffer.from(JSON.stringify(cuerpo))] : []), { method: cuerpo ? 'POST' : 'GET', url: ruta })
      const partes: Buffer[] = []
      let status = 0
      const res = Object.assign(new Writable({ write: (t: Buffer, _e, listo) => (partes.push(t), listo()) }), { writeHead: (c: number) => void (status = c) })
      await servicio.api(req as unknown as IncomingMessage, res as unknown as ServerResponse, ruta.split('?')[0])
      return { status, cuerpo: JSON.parse(Buffer.concat(partes).toString()) as TrabajoFlow & { error?: string; kie?: { saldo?: number } } }
    }
    const video = { tipo: 'video', prompt: 'un perro', modelo: 'Kie · Veo 3.1 Lite', salida: join(app, 'clip.mp4') }
    // Sin llave, no se pide; sin cuentas de Google, Flow sugiere Kie solo si hay llave.
    assert.match((await llamar('/api/flow/generar', video)).cuerpo.error!, /No hay llave de Kie/)
    assert.doesNotMatch((await llamar('/api/flow/generar', { ...video, modelo: 'Veo 3.1 - Lite' })).cuerpo.error!, /Kie/)
    llave = 'llave'
    assert.match((await llamar('/api/flow/generar', { ...video, modelo: 'Veo 3.1 - Lite' })).cuerpo.error!, /Hay llave de Kie\.ai: puedes pedirlo ahí con modelo "Kie · Veo 3\.1 Lite"/)
    // Seedance a 8 s pasa del tope de siempre: no se pide.
    assert.match((await llamar('/api/flow/generar', { ...video, modelo: 'Kie · Seedance 2.0 Fast', resolucion: '480p' })).cuerpo.error!, /Cuesta 94 créditos de Kie .* el tope es 30/)
    const pedido = await llamar('/api/flow/generar', video)
    assert.equal(pedido.status, 200)
    const hecho = await llamar(`/api/flow/trabajos/${pedido.cuerpo.id}?esperar=5`)
    assert.equal(hecho.cuerpo.estado, 'lista')
    assert.equal(hecho.cuerpo.creditos, 30)
    assert.equal(hecho.cuerpo.cuenta, 'Kie.ai')
    assert.equal(hecho.cuerpo.saldoKie, 970)
    assert.deepEqual(await readFile(join(app, 'clip.mp4')), MP4)
    assert.equal((await llamar('/api/flow')).cuerpo.kie?.saldo, 970)
  } finally {
    await rm(app, { recursive: true, force: true })
  }
})
