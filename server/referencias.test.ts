import assert from 'node:assert/strict'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { test } from 'node:test'
import { pedidoConReferencia, type VistaReferencias } from '../shared/referencias.ts'
import { referencias } from './referencias.ts'

const FICHA = { dice: '26 s, vertical', duracion: 26, ancho: 1080, alto: 1920, ritmo: { cortes: 17, media: 1.5, cada: 1.4 }, color: { paleta: ['#112233'] }, letras: { donde: 0.7 }, musica: { bpm: 120, seguro: true }, voz: { hay: true, palabras_por_minuto: 180, gancho: 'Nadie te lo dice' } }

async function montar(t: { after(f: () => unknown): void }, estudiar: (origen: string, carpeta: string) => Promise<string | undefined>) {
  const raiz = await mkdtemp(join(tmpdir(), 'jarvis-ref-'))
  t.after(() => rm(raiz, { recursive: true, force: true }))
  const adjuntos = join(raiz, 'attachments')
  mkdirSync(adjuntos)
  const s = referencias({ dir: join(raiz, 'referencias'), skills: raiz, adjuntos, estudiar: (origen, carpeta, _n, paso) => (paso('mirando los cortes…'), estudiar(origen, carpeta)) })
  const api = async <T = VistaReferencias & { error?: string; nueva?: string }>(ruta: string, cuerpo?: object) => {
    const req = Object.assign(Readable.from(cuerpo ? [Buffer.from(JSON.stringify(cuerpo))] : []), { method: cuerpo ? 'POST' : 'GET', url: ruta, headers: {} })
    const partes: Buffer[] = []
    let codigo = 0
    const res = Object.assign(new Writable({ write(x: Buffer, _e, listo) { partes.push(x); listo() } }), { writeHead(c: number) { codigo = c } })
    await s.api(req as unknown as IncomingMessage, res as unknown as ServerResponse, ruta)
    return { codigo, d: JSON.parse(Buffer.concat(partes).toString() || '{}') as T }
  }
  return { raiz, adjuntos, s, api }
}
const espera = async (f: () => boolean) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 10)) }

test('un video que se sube se estudia y queda con su ficha; un archivo de otra carpeta o que no es un video, no', async (t) => {
  const { raiz, adjuntos, s, api } = await montar(t, async (_o, carpeta) => void writeFileSync(join(carpeta, 'ficha.json'), JSON.stringify(FICHA)))
  const video = join(adjuntos, '1798000000000-Mi_reel-favorito.mp4')
  writeFileSync(video, 'x')
  writeFileSync(join(raiz, 'secreto.mp4'), 'x')
  writeFileSync(join(adjuntos, 'foto.png'), 'x')
  assert.match((await api('/api/referencias', { ruta: join(raiz, 'secreto.mp4') })).d.error!, /No encuentro/)
  assert.match((await api('/api/referencias', { ruta: join(adjuntos, 'foto.png') })).d.error!, /no es un video/)
  assert.match((await api('/api/referencias', {})).d.error!, /Sube un video/)
  const { d } = await api('/api/referencias', { ruta: video })
  assert.equal(d.lista[0].nombre, 'Mi reel favorito')
  await espera(() => s.vista().lista[0].estado === 'lista')
  const [r] = s.vista().lista
  assert.deepEqual([r.estado, r.paso, r.ficha?.cortes, r.ficha?.bpm, r.ficha?.habla, r.ficha?.vertical], ['lista', undefined, 17, 120, 180, true])
  assert.ok(existsSync(join(s.carpetaDe(r.id), 'video.mp4')))
  assert.match(pedidoConReferencia(r, s.carpetaDe(r.id)), /\nReferencia: .*referencias.*\n\nMi video va de: $/)
  // Solo se sirve lo suyo.
  assert.equal((await api(`/api/referencias/${r.id}/ficha`)).codigo, 404)
  assert.equal((await api('/api/referencias/quitar', { id: r.id })).d.lista.length, 0)
  assert.ok(!existsSync(s.carpetaDe(r.id)))
})

test('un enlace que no se puede bajar dice por qué, y el mismo enlace no se estudia dos veces', async (t) => {
  let veces = 0
  const { s, api } = await montar(t, async (origen, carpeta) => {
    veces++
    if (origen.includes('privado')) return 'no se pudo bajar ese enlace'
    writeFileSync(join(carpeta, 'ficha.json'), JSON.stringify({ ...FICHA, nombre: 'Tres errores al vender' }))
  })
  await api('/api/referencias', { enlace: 'https://www.tiktok.com/@a/video/privado' })
  await espera(() => s.vista().lista[0].estado === 'error')
  assert.match(s.vista().lista[0].error!, /no se pudo bajar/)
  const uno = await api('/api/referencias', { enlace: 'mira https://www.tiktok.com/@a/video/1 qué bueno' })
  await espera(() => s.vista().lista[0].estado === 'lista')
  assert.equal(s.vista().lista[0].nombre, 'Tres errores al vender')
  const dos = await api('/api/referencias', { enlace: 'https://www.tiktok.com/@a/video/1' })
  assert.equal(uno.d.nueva, dos.d.nueva)
  assert.equal(veces, 2)
})
