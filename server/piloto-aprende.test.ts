import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TurnoPiloto } from '../shared/piloto.ts'
import { aprendido, elegirAprendiendo, emparejar, freno, horasQueFuncionan, MADURO, medidos, momentoDeTikTok, type VideoDeLaCuenta } from './piloto-aprende.ts'

const HORA = 3600_000
const ahora = new Date('2026-12-10T12:00:00').getTime()

function turno(id: string, extra: Partial<TurnoPiloto> = {}): TurnoPiloto {
  return { id, modo: 'auto', fecha: '2026-12-09', cardId: 'vende-tu-app', gancho: `gancho ${id}`, tema: `tema ${id}`, sesion: id, estado: 'programado', creado: ahora - 2 * MADURO, ...extra }
}

function video(id: string, t: number, texto = '', vistas = 0): VideoDeLaCuenta {
  return { id, url: `https://www.tiktok.com/@x/video/${id}`, t, texto, vistas, likes: 0, comentarios: 0, compartidos: 0, guardados: 0 }
}

const medido = (vistas: number, extra: Partial<TurnoPiloto> = {}) => ({
  ...extra,
  metricas: { url: '', vistas, likes: 0, comentarios: 0, compartidos: 0, guardados: 0, publicado: ahora - 2 * MADURO, leido: ahora }
})

test('la fecha de un video sale de su id de TikTok', () => {
  // 1764979200 s (2025-12-06 00:00 UTC) en los 32 bits de arriba.
  const id = (BigInt(1764979200) << 32n) + 123456n
  assert.equal(momentoDeTikTok(id.toString()), 1764979200 * 1000)
  assert.equal(momentoDeTikTok('abc'), 0)
})

test('cada turno se empareja con el video que salió cerca de su hora, y si no, por su texto', () => {
  const cuando = new Date('2026-12-09T19:00:00').getTime()
  const turnos = [turno('a', { ruta: 'a.mp4' }), turno('b', { ruta: 'b.mp4' }), turno('c', { ruta: 'c.mp4', estado: 'por_revisar' })]
  const pubs: Record<string, { cuando?: string; texto?: string }> = {
    'a.mp4': { cuando: '2026-12-09 19:00', texto: 'otro' },
    'b.mp4': { cuando: '2026-12-09 23:00', texto: '¿Vendes cursos y Hotmart te cobra de más? Mira esto' }
  }
  const videos = [
    video('1', cuando + 3 * 60_000, 'cualquier cosa'),
    video('2', cuando - 6 * HORA, 'Vendes cursos y Hotmart te cobra de mas? Mira esto #kachingo')
  ]
  const pares = emparejar(turnos, (r) => pubs[r], videos)
  assert.equal(pares.get('a')?.id, '1')
  assert.equal(pares.get('b')?.id, '2', 'el de las 23:00 no tiene video a su hora: va por el texto')
  assert.equal(pares.has('c'), false, 'un turno sin publicar no se mide')
})

test('uno que se subió mientras salía otro no le quita las vistas', () => {
  // «a» salió a las 21:00; «b», a las 21:20, se subía para mañana.
  const nueve = new Date('2026-12-09T21:00:00').getTime()
  const pubs: Record<string, { cuando: string; texto: string; subido: number }> = {
    'a.mp4': { cuando: '2026-12-09 21:00', texto: 'Yo en Año Nuevo ni maleta tengo', subido: nueve - 8 * HORA },
    'b.mp4': { cuando: '2026-12-10 21:00', texto: 'Me botaron por un error al escribir', subido: nueve + 20 * 60_000 }
  }
  const turnos = [turno('a', { ruta: 'a.mp4' }), turno('b', { ruta: 'b.mp4' })]
  const a = nueve - 8 * HORA - 20_000, b = nueve + 20 * 60_000 - 20_000
  const conTexto = emparejar(turnos, (r) => pubs[r], [video('2', b, pubs['b.mp4'].texto), video('1', a, pubs['a.mp4'].texto)])
  assert.deepEqual([conTexto.get('a')?.id, conTexto.get('b')?.id], ['1', '2'])
  const sinTexto = emparejar(turnos, (r) => pubs[r], [video('2', b), video('1', a)])
  assert.deepEqual([sinTexto.get('a')?.id, sinTexto.get('b')?.id], ['1', '2'], 'sin texto, por cuándo se subió')
  assert.equal(emparejar(turnos.slice(0, 1), (r) => pubs[r], [video('1', a, pubs['a.mp4'].texto), video('2', b)]).get('a')?.id, '1')
})

test('un video de la cuenta va con un solo turno', () => {
  const cuando = new Date('2026-12-09T19:00:00').getTime()
  const turnos = [turno('a', { ruta: 'a.mp4' }), turno('b', { ruta: 'b.mp4' })]
  const pares = emparejar(turnos, () => ({ cuando: '2026-12-09 19:00' }), [video('1', cuando)])
  assert.equal(pares.get('a')?.id, '1')
  assert.equal(pares.has('b'), false)
})

test('sin datos, elige el que hace más que no sale y nunca uno de los últimos', () => {
  const lista = ['uno', 'dos', 'tres', 'cuatro']
  assert.equal(elegirAprendiendo(lista, ['uno', 'dos'], [], 'tema', ahora, () => 0), 'tres')
  assert.equal(elegirAprendiendo(lista, ['tres', 'cuatro', 'uno', 'dos'], [], 'tema', ahora, () => 0), 'tres')
})

test('con datos, casi siempre va por el tema que mejor rindió, si no salió hace poco', () => {
  const lista = ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez']
  const turnos = [turno('1', medido(5000, { tema: 'uno' })), turno('2', medido(40, { tema: 'dos' })), turno('3', medido(900, { tema: 'tres' }))]
  const usados = ['uno', 'dos', 'tres', 'seis', 'siete', 'ocho', 'nueve', 'cuatro']
  assert.equal(elegirAprendiendo(lista, usados, turnos, 'tema', ahora, () => 0), 'uno')
  const conElMejorReciente = ['dos', 'tres', 'seis', 'siete', 'ocho', 'nueve', 'cuatro', 'uno']
  assert.equal(elegirAprendiendo(lista, conElMejorReciente, turnos, 'tema', ahora, () => 0), 'tres', 'el mejor salió hace poco: no se repite')
  assert.equal(elegirAprendiendo(lista, usados, turnos, 'tema', ahora, () => 0.9), 'cinco', 'las demás veces sigue probando')
})

test('un video recién publicado todavía no cuenta para aprender', () => {
  const recien = { metricas: { url: '', vistas: 99999, likes: 0, comentarios: 0, compartidos: 0, guardados: 0, publicado: ahora - HORA, leido: ahora } }
  const turnos = [turno('1', { ...recien, tema: 'uno' }), turno('2', medido(10, { tema: 'dos' }))]
  assert.equal(elegirAprendiendo(['uno', 'dos', 'tres'], [], turnos, 'tema', ahora, () => 0), 'dos')
})

test('lo aprendido dice los mejores, los peores y cómo va cada formato', () => {
  assert.equal(aprendido([turno('1', medido(10))], ahora), '', 'con uno solo sería suerte')
  const turnos = [
    turno('1', medido(3000, { gancho: 'Team Lu o team Vale', tipo: 'sketch' })),
    turno('2', medido(50, { gancho: 'Las 5 funciones', tipo: 'demo' })),
    turno('3', medido(1200, { gancho: 'Hotmart te cobra', tipo: 'sketch' })),
    turno('4', medido(80, { gancho: 'Cómo crear tu tienda', tipo: 'leccion' }))
  ]
  const texto = aprendido(turnos, ahora)
  assert.match(texto, /4 videos del piloto medidos/)
  const [mejores, peores] = texto.split('Los que menos:')
  assert.match(mejores, /Team Lu o team Vale/)
  assert.match(mejores, /Hotmart te cobra/)
  assert.match(peores, /Las 5 funciones/)
  assert.match(texto, /Por formato: sketch, 2[.,]100 vistas de media \(2\)/)
  assert.match(texto, /nunca repitas/)
})

test('aprende a qué horas le va mejor a la cuenta', () => {
  const a = (hora: number, vistas: number, i: number) =>
    turno(`${hora}-${i}`, { metricas: { url: '', vistas, likes: 0, comentarios: 0, compartidos: 0, guardados: 0, publicado: new Date(`2026-12-0${i + 1}T${String(hora).padStart(2, '0')}:00`).getTime(), leido: ahora } })
  assert.equal(horasQueFuncionan([a(19, 900, 0), a(19, 800, 1)], ahora), null, 'con una sola hora no se compara')
  const horas = horasQueFuncionan([a(19, 900, 0), a(19, 700, 1), a(12, 2000, 2), a(12, 1800, 3), a(21, 100, 4), a(21, 60, 5), a(9, 500, 6)], ahora)
  assert.deepEqual(horas, { buenas: [12, 19], malas: [21], videos: 7 })
})

test('avisa cuando TikTok deja de enseñar la cuenta, y esos videos no enseñan nada', () => {
  // Las vistas de verdad del 28 al 30 de diciembre de 2026, de la más vieja a la más nueva.
  const vistas = [130, 124, 122, 137, 137, 123, 137, 201, 153, 2, 168, 132, 12, 0, 165, 162, 129, 137, 0, 6, 158, 16, 1, 1, 1, 2, 3, 0]
  const turnos = vistas.map((v, i) => {
    const m = medido(v)
    return turno(`v${i}`, { metricas: { ...m.metricas, publicado: ahora - MADURO - (vistas.length - i) * HORA } })
  })
  assert.deepEqual(freno(turnos, ahora), { videos: 7, desde: ahora - MADURO - 7 * HORA })
  assert.equal(medidos(turnos, ahora).every((t) => t.metricas!.vistas >= 100), true)
  assert.equal(freno(turnos.slice(0, 25), ahora), undefined, 'cuatro seguidos todavía pueden ser mala suerte')
  // Una cuenta nueva donde todos hacen poco sí aprende, y no está frenada.
  const nueva = [6, 9, 4, 12, 7, 3, 8].map((v, i) => turno(`n${i}`, medido(v)))
  assert.equal(medidos(nueva, ahora).length, nueva.length)
  assert.equal(freno(nueva, ahora), undefined)
})
