import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { test } from 'node:test'
import type { PrecioKie } from '../shared/kie.ts'
import type { EstadoKie, TrabajoKie } from '../shared/types.ts'
import { FalloKie, generarEnKie, type RedKie } from './kie/api.ts'
import { kie } from './kie/index.ts'

/** Un MP4 mínimo. */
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
      const json = (d: object) => new Response(JSON.stringify(d))
      if (url.endsWith('/api/file-stream-upload')) return json({ code: 200, data: { downloadUrl: `https://tempfile.kie/subida${pedidos.length}.png` } })
      if (url.endsWith('/api/v1/jobs/createTask')) return json(creada)
      if (url.includes('/api/v1/jobs/recordInfo')) return json({ code: 200, data: estados[Math.min(i++, estados.length - 1)] })
      if (url.startsWith('https://tempfile.kie/clip')) return new Response(MP4)
      return new Response('no', { status: 404 })
    }) as typeof fetch
  }
  return { red, pedidos }
}

test('Kie sube los archivos del pedido, crea la tarea, espera a que acabe y baja todo lo que dio', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jarvis-kie-'))
  try {
    const cuadro = join(dir, 'cuadro.png')
    await writeFile(cuadro, 'x')
    const { red, pedidos } = kieFalso([{ state: 'waiting' }, { state: 'success', resultJson: '{"resultUrls":["https://tempfile.kie/clip1.mp4","https://tempfile.kie/clip2.mp4"]}', creditsConsumed: 30 }])
    let tarea = ''
    const hecho = await generarEnKie('llave', 'veo-3-1', { prompt: 'un perro', image_urls: [cuadro], aspect_ratio: '9:16' }, join(dir, 'bajada'), red, (t) => (tarea = t))
    assert.equal(tarea, 't1')
    assert.equal(hecho.creditos, 30)
    assert.equal(hecho.archivos.length, 2)
    assert.deepEqual(await readFile(hecho.archivos[0]), MP4)
    const creada = JSON.parse(pedidos.find((p) => p.url.endsWith('createTask'))!.cuerpo!)
    // El archivo va como la dirección que dio la subida, no como ruta de la computadora; lo demás, tal cual.
    assert.deepEqual(creada, { model: 'veo-3-1', input: { prompt: 'un perro', image_urls: ['https://tempfile.kie/subida1.png'], aspect_ratio: '9:16' } })
    const fallo = await generarEnKie('llave', 'nano-banana-2', { prompt: 'un gato' }, dir, kieFalso([{ state: 'fail', failMsg: 'content policy', creditsConsumed: 0 }]).red).catch((e) => e)
    assert.ok(fallo instanceof FalloKie && fallo.cobro === 0 && fallo.message === 'content policy')
    const sinSaldo = await generarEnKie('llave', 'nano-banana-2', { prompt: 'un gato' }, dir, kieFalso([], { code: 402, msg: 'Insufficient' }).red).catch((e) => e)
    assert.ok(!(sinSaldo instanceof FalloKie) && /No queda saldo/.test(sinSaldo.message))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Kie va aparte de Flow: pide con su llave, respeta el tope y el límite del día, y no repite lo ya hecho', async () => {
  const app = await mkdtemp(join(tmpdir(), 'jarvis-kie-'))
  let llave = ''
  let pedidosAKie = 0
  const { red } = kieFalso([{ state: 'success', resultJson: '{"resultUrls":["https://tempfile.kie/clip.mp4"]}', creditsConsumed: 30 }])
  const tabla: PrecioKie[] = [
    { modelDescription: 'Google veo 3.1, text-to-video, Lite-720p', creditPrice: '30', creditUnit: 'per video' },
    { modelDescription: 'bytedance/seedance-2 fast, 720p no video input', creditPrice: '24.8', creditUnit: 'per second' }
  ]
  try {
    const servicio = kie(app, {
      llaveKie: () => llave,
      saldoKie: async () => 970,
      preciosKie: async () => tabla,
      carpetaPorDefecto: () => join(app, 'Descargas'),
      generarEnKie: (l, m, input, bajada) => (pedidosAKie++, generarEnKie(l, m, input, bajada, red))
    })
    const llamar = async <T,>(ruta: string, cuerpo?: object) => {
      const req = Object.assign(Readable.from(cuerpo ? [Buffer.from(JSON.stringify(cuerpo))] : []), { method: cuerpo ? 'POST' : 'GET', url: ruta })
      const partes: Buffer[] = []
      let status = 0
      const res = Object.assign(new Writable({ write: (t: Buffer, _e, listo) => (partes.push(t), listo()) }), { writeHead: (c: number) => void (status = c) })
      await servicio.api(req as unknown as IncomingMessage, res as unknown as ServerResponse, ruta.split('?')[0])
      return { status, cuerpo: JSON.parse(Buffer.concat(partes).toString()) as T & { error?: string } }
    }
    const veo = { modelo: 'veo-3-1', input: { prompt: 'un perro', model: 'veo3_lite', resolution: '720p' }, salida: join(app, 'clip.mp4') }
    assert.match((await llamar<TrabajoKie>('/api/kie/generar', veo)).cuerpo.error!, /No hay llave de Kie/)
    llave = 'llave'
    // Seedance a 8 s puede costar 199: pasa del tope de siempre.
    assert.match((await llamar<TrabajoKie>('/api/kie/generar', { modelo: 'bytedance/seedance-2-fast', input: { prompt: 'x', resolution: '720p', duration: 8 } })).cuerpo.error!, /hasta 198\.4 créditos .* el tope es 30/)
    // Un modelo que la tabla no tiene, solo con un tope dicho.
    assert.match((await llamar<TrabajoKie>('/api/kie/generar', { modelo: 'suno/v6', input: { prompt: 'cumbia' } })).cuerpo.error!, /No encuentro el precio/)
    const pedido = await llamar<TrabajoKie>('/api/kie/generar', veo)
    assert.equal(pedido.status, 200)
    assert.equal(pedido.cuerpo.estimado, 30)
    const hecho = await llamar<TrabajoKie>(`/api/kie/trabajos/${pedido.cuerpo.id}?esperar=5`)
    assert.equal(hecho.cuerpo.estado, 'lista')
    assert.equal(hecho.cuerpo.creditos, 30)
    assert.equal(hecho.cuerpo.saldo, 970)
    assert.equal(hecho.cuerpo.archivo, join(app, 'clip.mp4'))
    assert.deepEqual(await readFile(join(app, 'clip.mp4')), MP4)
    // Lo mismo otra vez: sale al momento y sin gastar.
    const otraVez = await llamar<TrabajoKie>('/api/kie/generar', veo)
    assert.equal(otraVez.cuerpo.estado, 'lista')
    assert.equal(otraVez.cuerpo.creditos, 0)
    assert.equal(pedidosAKie, 1)
    // El límite del día: con 30 ya gastados y un límite de 50, otro clip no cabe.
    const estado = await llamar<EstadoKie>('/api/kie/ajustes', { limite: 50 })
    assert.equal(estado.cuerpo.hoy, 30)
    const sinLimite = await llamar<TrabajoKie>('/api/kie/generar', { ...veo, salida: join(app, 'otro.mp4') })
    assert.equal(sinLimite.status, 409)
    assert.match(sinLimite.cuerpo.error!, /Hoy ya van 30 créditos/)
    const e = (await llamar<EstadoKie>('/api/kie')).cuerpo
    assert.deepEqual({ llave: e.llave, saldo: e.saldo, hoy: e.hoy, limite: e.limite }, { llave: true, saldo: 970, hoy: 30, limite: 50 })
  } finally {
    await rm(app, { recursive: true, force: true })
  }
})
