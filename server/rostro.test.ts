import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'
import type { VistaRostro } from '../shared/rostro.ts'
import { pedidoConReferencia } from '../shared/referencias.ts'
import { rostro } from './rostro.ts'

function prueba() {
  const raiz = mkdtempSync(join(tmpdir(), 'rostro-')), adjuntos = join(raiz, 'adjuntos'), dir = join(raiz, 'rostro')
  mkdirSync(adjuntos)
  for (const n of ['yo.jpg', 'lado.png', 'hablo.mp4', 'hablo2.mov', 'notas.txt']) writeFileSync(join(adjuntos, n), 'x')
  writeFileSync(join(raiz, 'ajena.jpg'), 'x')
  const r = rostro({ dir, adjuntos })
  const pedir = async (path: string, datos: object): Promise<{ estado: number; v: VistaRostro & { error?: string } }> => {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(datos))]), { method: 'POST', headers: {} })
    let estado = 0, texto = ''
    const res = Object.assign(new EventEmitter(), { headersSent: false, writeHead(n: number) { estado = n; return this }, setHeader() {}, end(t?: string) { texto = String(t ?? '') } })
    assert.equal(await r.api(req as never, res as never, path), true)
    return { estado, v: JSON.parse(texto) }
  }
  return { raiz, adjuntos, dir, r, pedir }
}

test('sin su permiso no se guarda ninguna foto; con él, la primera es la de frente', async () => {
  const { adjuntos, dir, pedir, r } = prueba()
  const no = await pedir('/api/rostro', { ruta: join(adjuntos, 'yo.jpg'), permiso: false })
  assert.equal(no.estado, 400)
  assert.equal(existsSync(dir), false)
  const si = await pedir('/api/rostro', { ruta: join(adjuntos, 'yo.jpg'), permiso: true })
  assert.deepEqual([si.v.permiso, si.v.fotos.map((f) => f.que)], [true, ['frente']])
  // El permiso ya dado vale para las que siguen.
  assert.deepEqual((await pedir('/api/rostro', { ruta: join(adjuntos, 'lado.png') })).v.fotos.map((f) => f.que), ['frente', 'otra'])
  const lado = r.vista().fotos[1]
  assert.equal((await pedir('/api/rostro/que', { id: lado.id, que: 'lado' })).v.fotos[1].que, 'lado')
  assert.equal((await pedir('/api/rostro/que', { id: lado.id, que: 'inventado' })).estado, 404)
})

test('solo entra lo que se subió a JARVIS, y un video reemplaza al anterior', async () => {
  const { raiz, adjuntos, dir, pedir } = prueba()
  assert.equal((await pedir('/api/rostro', { ruta: join(raiz, 'ajena.jpg'), permiso: true })).estado, 400)
  assert.equal((await pedir('/api/rostro', { ruta: join(adjuntos, '..', 'ajena.jpg'), permiso: true })).estado, 400)
  assert.equal((await pedir('/api/rostro', { ruta: join(adjuntos, 'notas.txt'), permiso: true })).estado, 400)
  await pedir('/api/rostro', { ruta: join(adjuntos, 'hablo.mp4'), permiso: true })
  assert.equal((await pedir('/api/rostro', { ruta: join(adjuntos, 'hablo2.mov') })).v.video, true)
  assert.deepEqual(readdirSync(dir).sort(), ['rostro.json', 'video.mov'])
  const sin = await pedir('/api/rostro/quitar', { id: 'video' })
  assert.equal(sin.v.video, false)
  assert.deepEqual(readdirSync(dir), ['rostro.json'])
})

test('el pedido solo lleva su rostro cuando lo elige', () => {
  assert.doesNotMatch(pedidoConReferencia({ nombre: 'Reel' }, 'C:\\ref'), /Rostro/)
  assert.match(pedidoConReferencia({ nombre: 'Reel' }, 'C:\\ref', 'C:\\yo'), /soy yo[\s\S]*Referencia: C:\\ref\nRostro: C:\\yo/)
})
