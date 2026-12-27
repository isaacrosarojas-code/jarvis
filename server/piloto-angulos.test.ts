import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { TurnoPiloto } from '../shared/piloto.ts'
import { CADA_VENTA, comoVan, DESCANSO, elegirHistoria, HISTORIAS, mensajeDeHistoria, normalDeLaCuenta, PRUEBAS } from './piloto-angulos.ts'
import { calorDe, loQueSeVe, mirarTendencias, tocaMirar } from './piloto-tendencias.ts'

const HORA = 3600_000
const ahora = new Date('2026-12-28T12:00:00').getTime()
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
let n = 0
const turno = (angulo: string, vistas?: number, hace = 48 * HORA, extra: Partial<TurnoPiloto> = {}): TurnoPiloto => ({
  id: `t${n++}`, modo: 'auto', fecha: '2026-12-26', cardId: 'en-este-pueblo', gancho: '', angulo, tema: '', sesion: 's', estado: 'programado', creado: ahora - hace,
  ...(vistas === undefined ? {} : { metricas: { url: 'https://t/1', vistas, likes: 0, comentarios: 0, compartidos: 0, guardados: 0, publicado: ahora - hace, leido: ahora } }),
  ...extra
})
const normales = () => Array.from({ length: 8 }, (_, i) => turno('Lista de 3', 120 + i * 3, 200 * HORA))

test('historias: los ángulos viejos dicen lo normal de la cuenta, y con pocos no se inventa', () => {
  assert.equal(normalDeLaCuenta(normales(), ahora), 131)
  assert.equal(normalDeLaCuenta([turno('x', 9000)], ahora), 130)
})

test('historias: prueba todos los ángulos, el más visto afuera primero y nunca dos veces seguidas el mismo', () => {
  const turnos = normales()
  const primero = elegirHistoria(turnos, ahora, { 'La regla absurda': 1, 'Todos menos yo': 0.4 })
  assert.equal(primero.angulo?.id, 'La regla absurda')
  const salieron: string[] = []
  for (let i = 0; i < HISTORIAS.length * PRUEBAS; i++) {
    const e = elegirHistoria(turnos, ahora)
    assert.notEqual(e.angulo!.id, salieron.at(-1), 'repite el anterior')
    salieron.push(e.angulo!.id)
    turnos.push(turno(e.angulo!.id, undefined, HORA))
  }
  for (const h of HISTORIAS) assert.equal(salieron.filter((x) => x === h.id).length, PRUEBAS, `${h.id} no se probó ${PRUEBAS} veces`)
  assert.equal(new Set(salieron.slice(0, HISTORIAS.length)).size, HISTORIAS.length, 'antes de repetir uno, salen todos')
})

test('historias: el que despega se repite dos de cada tres, y el otro sigue buscando', () => {
  const turnos = [...normales(), turno('La regla prohibida', 4200, 48 * HORA, { usado: { gancho: 'Nadie dice su nombre' }, ruta: '/v/out/v.mp4' })]
  const filas = comoVan(turnos, ahora)
  assert.equal(filas[0].nombre, 'La regla prohibida')
  assert.equal(filas[0].estado, 'gana')
  assert.deepEqual([filas[0].mejor?.vistas, filas[0].mejor?.gancho], [4200, 'Nadie dice su nombre'])
  const salieron: string[] = []
  for (let i = 0; i < 3; i++) {
    const e = elegirHistoria(turnos, ahora)
    assert.ok(!e.vender)
    if (e.angulo!.id === 'La regla prohibida') assert.equal(e.sigue?.mejor?.vistas, 4200, 'el que repite sabe a cuál se parece')
    salieron.push(e.angulo!.id)
    turnos.push(turno(e.angulo!.id, undefined, HORA))
  }
  assert.equal(salieron.filter((x) => x === 'La regla prohibida').length, 2)
})

test('historias: el que no funciona descansa, y a las tres semanas se vuelve a probar', () => {
  const turnos = [...normales(), turno('Todos menos yo', 140), turno('Todos menos yo', 96)]
  const fila = (t: number) => comoVan(turnos, t).find((f) => f.nombre === 'Todos menos yo')!
  assert.equal(fila(ahora).estado, 'descansa')
  assert.notEqual(elegirHistoria(turnos, ahora).angulo!.id, 'Todos menos yo')
  assert.equal(fila(ahora + DESCANSO).estado, 'nuevo')
})

test('historias: un video sin medir o que falló no juzga a su ángulo', () => {
  const turnos = [...normales(), turno('Todos menos yo', 90, 3 * HORA), turno('Todos menos yo', undefined, 40 * HORA, { estado: 'error' })]
  const f = comoVan(turnos, ahora).find((x) => x.nombre === 'Todos menos yo')!
  assert.deepEqual([f.estado, f.videos, f.medidos], ['probando', 1, 0])
})

test('historias: vender, solo cuando algo ya se ve, y uno de cada tantos', () => {
  const sin = [...normales(), ...HISTORIAS.map((h) => turno(h.id, 150))]
  assert.equal(elegirHistoria(sin, ahora).vender, undefined, 'sin ganador, ninguno vende')
  const con = [...normales(), turno('La regla prohibida', 5000), ...Array.from({ length: CADA_VENTA }, () => turno('Todos menos yo', 200))]
  assert.equal(elegirHistoria(con, ahora).vender, true)
  assert.equal(elegirHistoria([...con, turno('Lista de 3', 100)], ahora).vender, undefined, 'acaba de salir uno de venta')
})

test('historias: con todos probados y ninguno arriba, sigue con los que mejor quedaron', () => {
  const turnos = [...normales(), ...HISTORIAS.flatMap((h, i) => [turno(h.id, 100 + i), turno(h.id, 100 + i)])]
  const e = elegirHistoria(turnos, ahora)
  assert.ok(HISTORIAS.slice(-3).some((h) => h.id === e.angulo!.id))
})

test('historias: el encargo no vende, y el que repite trae el guion del que ganó', () => {
  const m = mensajeDeHistoria(HISTORIAS[0], { nombre: 'x', estado: 'gana', videos: 1, medidos: 1, media: 9000, mejor: { vistas: 9000, url: '', gancho: 'Todos menos yo', ruta: '/v/out/v.mp4' } }, 'gente que quiere vender')
  assert.match(m, /no un anuncio/)
  assert.match(m, /no se nombran ni se explican/)
  assert.match(m, /«Todos menos yo» hizo 9[.,\s]?000 vistas \(su guion está en la carpeta de \/v\/out\/v\.mp4/)
})

test('historias: cada ángulo tiene un estilo que existe', () => {
  const cards = JSON.parse(readFileSync(join(REPO, 'cards.json'), 'utf8')) as { id: string }[]
  for (const h of HISTORIAS) assert.ok(cards.some((c) => c.id === h.card), `${h.id}: no hay card ${h.card}`)
})

test('tendencias: junta lo más visto de la semana, en el idioma de la marca y sin largos, y dice qué ángulo está caliente', async () => {
  const pedidas: string[][] = []
  const e = await mirarTendencias(
    async (args) => {
      pedidas.push(args)
      if (!args.at(-1)!.includes('menos%20yo')) return { entries: [] }
      return {
        entries: [
          { id: 'a', title: 'En este pueblo todos lloran diamantes excepto yo', channel: 'Uno', view_count: 900_000, duration: 61 },
          { id: 'b', title: 'En este pueblo está prohibido decir su nombre', channel: 'Dos', view_count: 40_000, duration: 58 },
          { id: 'c', title: 'In this town everybody sleeps except me', channel: 'Tres', view_count: 9_000_000, duration: 60 },
          { id: 'd', title: 'La historia completa del pueblo que nunca duerme', channel: 'Cuatro', view_count: 5_000_000, duration: 1900 }
        ]
      }
    },
    ['vender por internet'], 'es', new AbortController().signal, ahora
  )
  assert.deepEqual(e.videos.map((v) => v.url), ['https://www.youtube.com/shorts/a', 'https://www.youtube.com/shorts/b'])
  assert.ok(pedidas.some((a) => a.at(-1)!.includes('vender%20por%20internet')), 'también busca lo del brief')
  const calor = calorDe(e)
  assert.equal(calor['Todos menos yo'], 1)
  assert.ok(calor['La regla prohibida'] > 0.5 && calor['La regla prohibida'] < 1)
  assert.match(loQueSeVe(e), /900[.,\s]000 vistas, 61 s \(Uno\)/)
  assert.equal(loQueSeVe({ t: 0, videos: [] }), '')
  assert.equal(tocaMirar(e, ahora + 23 * HORA), false)
  assert.equal(tocaMirar(e, ahora + 25 * HORA), true)
  assert.equal(tocaMirar({ t: ahora, videos: [], falla: 'x' }, ahora + 5 * HORA), true, 'si no trajo nada, insiste antes')
})

test('tendencias: si YouTube pide calma, para y lo dice', async () => {
  let veces = 0
  const e = await mirarTendencias(async () => (veces++, Promise.reject(new Error('HTTP Error 429: Too Many Requests'))), [], 'es', new AbortController().signal, ahora)
  assert.equal(veces, 1)
  assert.match(e.falla!, /429/)
})
