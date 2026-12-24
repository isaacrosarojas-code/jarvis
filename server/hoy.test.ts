import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { titularDeHoy } from '../shared/hoy.ts'
import type { TurnoPiloto } from '../shared/piloto.ts'
import type { Publicacion } from '../shared/types.ts'
import { hoy, type FuentesHoy } from './hoy.ts'

const carpeta = mkdtempSync(join(tmpdir(), 'hoy-'))
const video = join(carpeta, 'a.mp4')
writeFileSync(video, 'x')
const dia = (d: number, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime()
const publicacion = (x: Partial<Publicacion>) => ({ ruta: video, red: 'tiktok', texto: 'Un tema\nmás', estado: 'programado', ...x }) as Publicacion
const turno = (x: Partial<TurnoPiloto>) => ({ id: 't', sesion: 's1', fecha: '2026-12-24', tema: 'La *idea* en servilleta', estado: 'haciendo', creado: 1, ...x }) as TurnoPiloto
const fuentes = (x: Partial<FuentesHoy>): FuentesHoy => ({
  horas: () => ['06:00', '11:30', '18:00'], toca: () => true, publicaciones: () => [], turnos: () => [], avance: () => undefined,
  piloto: () => ({ encendido: true, tope: 3 }), informes: () => [], pendientes: () => [], ias: () => [], cuadro: async () => '', ahora: () => dia(23, 12), ...x
})

test('cada hora del ritmo lleva su video: el que salió, el que se perdió y el que falta', () => {
  const v = hoy(fuentes({ publicaciones: () => [publicacion({ cuando: '2026-12-23T06:04', estado: 'publicado' }), publicacion({ cuando: '2026-12-23T06:04', red: 'instagram', estado: 'publicado' })] })).vista()
  assert.deepEqual(v.hoy.map((x) => [x.hora, x.estado]), [['06:04', 'publicado'], ['11:30', 'no_salio'], ['18:00', 'por_hacer']])
  assert.deepEqual(v.hoy[0].redes, ['TikTok', 'Instagram'])
  assert.equal(v.hoy[0].tema, 'Un tema')
  assert.equal(titularDeHoy(v), 'Hoy va uno de tres videos')
})

test('un video programado cuya hora ya pasó cuenta como publicado: TikTok lo saca solo', () => {
  const v = hoy(fuentes({ publicaciones: () => [publicacion({ cuando: '2026-12-23T11:30' })] })).vista()
  assert.equal(v.hoy.find((x) => x.hora === '11:30')?.estado, 'publicado')
})

test('el que se está haciendo para mañana sale mañana, con su avance, y de noche manda mañana', () => {
  const v = hoy(fuentes({ ahora: () => dia(23, 21), turnos: () => [turno({})], avance: () => ({ escenas: 5, cuadros: ['1', '2', '3', '4', '5'], clips: 4 }) as never })).vista()
  assert.ok(v.hoy.every((x) => x.estado === 'no_salio'))
  assert.equal(v.manana[0].estado, 'haciendo')
  assert.equal(v.manana[0].tema, 'La idea en servilleta')
  assert.deepEqual(v.manana[0].avance, { que: 'clips', van: 4, de: 5 })
  assert.deepEqual(v.manana[0].quien, { id: 'video', dice: 'está animando el último clip' })
  assert.equal(titularDeHoy(v), 'Mañana salen tres videos')
})

test('la semana suma las vistas de los últimos siete días y dice cuál fue el mejor', () => {
  const m = (vistas: number, d: number) => ({ url: '', vistas, likes: 0, comentarios: 0, compartidos: 0, guardados: 0, leido: 1, publicado: dia(d, 6) })
  const s = hoy(fuentes({ turnos: () => [turno({ metricas: m(100, 22), estado: 'programado', usado: { tema: 'Uno' } }), turno({ metricas: m(400, 20), estado: 'programado', usado: { tema: '*Dos*' }, sesion: 's2' }), turno({ metricas: m(9000, 1), estado: 'programado' })] })).vista().semana
  assert.equal(s?.videos, 2)
  assert.equal(s?.vistas, 500)
  assert.deepEqual(s?.mejor, { tema: 'Dos', vistas: 400, abre: '#/s/s2' })
  assert.deepEqual(s?.dias.map((x) => x.vistas), [0, 0, 0, 400, 0, 100, 0])
})

test('sin piloto ni videos invita a crear, y de la carpeta solo se sirven las imágenes que enseñó', async () => {
  const h = hoy(fuentes({ toca: () => false, piloto: () => ({ encendido: false, tope: 1 }) }))
  assert.equal(titularDeHoy(h.vista()), 'Listo para crear')
  let codigo = 0
  await h.api({ method: 'GET' } as never, { writeHead: (c: number) => ((codigo = c), { end() {} }), setHeader() {}, end() {} } as never, `/api/hoy/imagen/${Buffer.from('/etc/passwd').toString('base64url')}`)
  assert.equal(codigo, 404)
})
