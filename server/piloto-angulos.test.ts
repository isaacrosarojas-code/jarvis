import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { TurnoPiloto } from '../shared/piloto.ts'
import { CARD_HISTORIAS, comoVan, DESCANSO, elegirHistoria, elegirLargo, HISTORIAS, mensajeDeHistoria, normalDeLaCuenta, PARTES, porSeguir, PRUEBAS } from './piloto-angulos.ts'
import { calorDe, loQueSeVe, mirarTendencias, tocaMirar } from './piloto-tendencias.ts'

const HORA = 3600_000
const ahora = new Date('2026-12-28T12:00:00').getTime()
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
let n = 0
const turno = (angulo: string, vistas?: number, hace = 48 * HORA, extra: Partial<TurnoPiloto> = {}): TurnoPiloto => ({
  id: `t${n++}`, modo: 'auto', fecha: '2026-12-26', cardId: CARD_HISTORIAS, gancho: '', angulo, tema: '', sesion: 's', estado: 'programado', creado: ahora - hace,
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

test('historias: lo que TikTok no enseñó a nadie no juzga a su ángulo ni baja lo normal de la cuenta', () => {
  const turnos = [...normales(), turno('Todos menos yo', 0), turno('Todos menos yo', 2), turno('Todos menos yo', 140)]
  const f = comoVan(turnos, ahora).find((x) => x.nombre === 'Todos menos yo')!
  assert.deepEqual([f.estado, f.videos, f.medidos, f.media], ['probando', 1, 1, 140])
  assert.equal(normalDeLaCuenta([...normales(), ...Array.from({ length: 12 }, () => turno('x', 1))], ahora), 131)
  assert.match(mensajeDeHistoria(HISTORIAS[0], undefined, ''), /Empieza por lo raro/)
})

test('historias: un video sin medir o que falló no juzga a su ángulo', () => {
  const turnos = [...normales(), turno('Todos menos yo', 90, 3 * HORA), turno('Todos menos yo', undefined, 40 * HORA, { estado: 'error' })]
  const f = comoVan(turnos, ahora).find((x) => x.nombre === 'Todos menos yo')!
  assert.deepEqual([f.estado, f.videos, f.medidos], ['probando', 1, 0])
})

test('historias: la que dejó una duda sigue en otra parte, una de cada tres, y nunca la de justo antes', () => {
  // Sin medir no se sigue: nadie sabe si la esperan.
  const reciente = turno('Todos menos yo', undefined, 6 * HORA, { usado: { sigue: '¿?' }, ruta: '/v/0/out/v.mp4' })
  assert.equal(porSeguir([...normales(), reciente, turno('La regla absurda', undefined, HORA)], ahora), undefined)
  const abierta = turno('Todos menos yo', 700, 20 * HORA, { usado: { gancho: 'Todos venden menos yo', sigue: '¿Quién compró el 41?' }, ruta: 'C:\\v\\lote-1\\out\\v.mp4' })
  const turnos = [...normales(), abierta]
  assert.equal(porSeguir(turnos, ahora), undefined, 'acaba de salir')
  turnos.push(turno('La regla absurda', undefined, 3 * HORA))
  const e = elegirHistoria(turnos, ahora)
  assert.deepEqual([e.angulo.id, e.parte?.n, e.parte?.de.id], ['Todos menos yo', 2, abierta.id])
  const m = mensajeDeHistoria(e.angulo, undefined, '', e.parte)
  assert.match(m, /parte 2 de una historia tuya\*\*: «Todos venden menos yo»/)
  assert.match(m, /«¿Quién compró el 41\?». Lee su guion\.md y su momentos\.json en C:\\v\\lote-1 y/)
  const dos = turno('Todos menos yo', 480, 14 * HORA, { parte: 2, sigueA: abierta.id, usado: { sigue: '¿Y ahora?' }, ruta: '/v/2/out/v.mp4' })
  turnos.push(dos)
  assert.equal(elegirHistoria(turnos, ahora).parte, undefined, 'dos partes no van pegadas')
  turnos.push(turno('La trampa de la regla', undefined, HORA), turno('La regla prohibida', undefined, HORA))
  assert.equal(elegirHistoria(turnos, ahora).parte?.n, PARTES)
  assert.match(mensajeDeHistoria(HISTORIAS[0], undefined, '', { n: PARTES, de: dos }), /Esta la cierra/)
})

test('historias: la que espera revisión no se sigue: nadie la vio', () => {
  const sinAprobar = turno('Todos menos yo', undefined, 6 * HORA, { usado: { sigue: '¿?' }, ruta: '/v/out/v.mp4', estado: 'por_revisar' })
  assert.equal(porSeguir([...normales(), sinAprobar, turno('La regla absurda', undefined, 3 * HORA)], ahora), undefined)
})

test('historias: la que no ganó no se sigue; entre varias, la más vista; y su otra parte no juzga el ángulo', () => {
  const abierta = (vistas: number) => turno('Todos menos yo', vistas, 48 * HORA, { usado: { sigue: '¿?' }, ruta: '/v/out/v.mp4' })
  const floja = abierta(200), buena = abierta(450), mejor = abierta(480)
  assert.equal(porSeguir([...normales(), floja, turno('La regla absurda', 100)], ahora), undefined)
  assert.equal(porSeguir([...normales(), floja, buena, mejor, turno('La regla absurda', 100)], ahora)?.de.id, mejor.id)
  const f = comoVan([...normales(), floja, turno('Todos menos yo', 2, 24 * HORA, { parte: 2 })], ahora).find((x) => x.nombre === 'Todos menos yo')!
  assert.deepEqual([f.estado, f.videos, f.media], ['probando', 1, 200])
})

test('historias: con todos probados y ninguno arriba, sigue con los que mejor quedaron', () => {
  const turnos = [...normales(), ...HISTORIAS.flatMap((h, i) => [turno(h.id, 100 + i), turno(h.id, 100 + i)])]
  const e = elegirHistoria(turnos, ahora)
  assert.ok(HISTORIAS.slice(-3).some((h) => h.id === e.angulo!.id))
})

test('historias: la app va solo en el cierre, y el que repite trae el guion del que ganó', () => {
  const m = mensajeDeHistoria(HISTORIAS[0], { nombre: 'x', estado: 'gana', videos: 1, medidos: 1, media: 9000, mejor: { vistas: 9000, url: '', gancho: 'Todos menos yo', ruta: '/v/out/v.mp4' } }, 'gente que quiere vender')
  assert.match(m, /no un anuncio/)
  assert.match(m, /no aparecen antes del cierre/)
  assert.match(m, /la cuenta es gratis y que el link está en el perfil/)
  assert.match(m, /«Todos menos yo» hizo 9[.,\s]?000 vistas \(su guion está en \/v: léelo/)
})

test('historias: el estilo que las hace existe, con sus instrucciones', () => {
  const cards = JSON.parse(readFileSync(join(REPO, 'cards.json'), 'utf8')) as { id: string }[]
  assert.ok(cards.some((c) => c.id === CARD_HISTORIAS))
  const skill = readFileSync(join(REPO, 'skills', CARD_HISTORIAS, 'SKILL.md'), 'utf8')
  for (const dice of [/"tipo": "historia"/, /### El cierre/, /## Partes/, /"sigue"/]) assert.match(skill, dice)
})

test('tendencias: junta lo más visto de la semana, en el idioma de la marca y sin largos, y dice qué ángulo está caliente', async () => {
  const pedidas: string[][] = []
  const e = await mirarTendencias(
    async (args) => {
      pedidas.push(args)
      if (!args.at(-1)!.includes('final%20inesperado')) return { entries: [] }
      return {
        entries: [
          { id: 'a', title: 'En este pueblo todos lloran diamantes excepto yo', channel: 'Uno', view_count: 900_000, duration: 61 },
          { id: 'b', title: 'En este pueblo está prohibido decir su nombre', channel: 'Dos', view_count: 40_000, duration: 58 },
          { id: 'c', title: 'In this town everybody sleeps except me', channel: 'Tres', view_count: 9_000_000, duration: 60 },
          { id: 'e', title: 'Canciones infantiles del pueblo', channel: 'Cinco', view_count: 7_000_000, duration: 90 },
          { id: 'd', title: 'La historia completa del pueblo que nunca duerme', channel: 'Cuatro', view_count: 5_000_000, duration: 1900 }
        ]
      }
    },
    ['vender por internet'], 'es', new AbortController().signal, ahora
  )
  assert.deepEqual(e.videos.map((v) => v.url), ['https://www.youtube.com/shorts/a', 'https://www.youtube.com/shorts/b'])
  assert.ok(pedidas.some((a) => a.at(-1)!.includes('vender%20por%20internet')), 'también busca lo del brief')
  assert.ok(pedidas.some((a) => a.at(-1)!.startsWith('ytsearch25:')), 'sin nada en la semana ni en el mes, la búsqueda simple')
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

test('historias: se prueban cortas y medias por turnos, y después gana la que más se ve sin dejar de probar la otra', () => {
  const con = (largo: 'corta' | 'media', vistas?: number) => turno('Todos menos yo', vistas, 48 * HORA, { largo })
  assert.equal(elegirLargo(normales(), ahora), 'corta')
  assert.equal(elegirLargo([con('corta')], ahora), 'media')
  const medidos = [...Array.from({ length: 4 }, () => con('corta', 400)), ...Array.from({ length: 4 }, () => con('media', 130))]
  assert.equal(elegirLargo(medidos, ahora), 'corta')
  assert.equal(elegirLargo([...medidos, con('corta', 300), con('corta', 300), con('corta', 300)], ahora), 'media', 'una de cada cuatro')
  assert.match(mensajeDeHistoria(HISTORIAS[0], undefined, '', undefined, 'corta'), /de 40 a 60 palabras/)
  assert.doesNotMatch(mensajeDeHistoria(HISTORIAS[0], undefined, ''), /va corta/)
})
