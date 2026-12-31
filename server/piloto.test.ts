import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { Card, Ritmo } from '../shared/types.ts'
import { A_MEDIAS, ANTELACION, cardDelEstilo, datosDelVideo, elegirRotando, GUION_SI, horasPorDelante, piloto, primerMensaje, SIGUE, SIN_PAGO, SIN_SESION } from './piloto.ts'
import { finDelLimite } from './ias.ts'
import { VideoQuieto } from './quieto.ts'

/** El piloto con hilos, videos y redes falsos: nunca se crea un hilo ni se publica nada de verdad. */

// 23 nov 2026, 08:00 en la hora de esta computadora.
const OCHO = new Date(2026, 10, 23, 8, 0).getTime()
const HORA = 3600_000
/** Tres al día, de 12:00 a 14:00, todos los días. */
const RITMO: Ritmo = { porDia: 3, cadaDias: 1, inicio: '2026-10-01', desde: '12:00', cadaMin: 60 }

const CARDS = [
  { id: 'video-el-diff', title: 'El Diff', cwd: '/x', description: '', skill: 'video-el-diff', etapas: [{ fase: 'guion' }] },
  { id: 'video-explicativo', title: 'Video explicativo', cwd: '/x', description: '', skill: 'video-explicativo', etapas: [{ fase: 'guion' }] },
  { id: 'nuevo-estilo', title: 'Nuevo estilo', cwd: '/x', description: '' }
] as unknown as Card[]

const BRIEF = { marca: 'Café Brasa, tostadores de barrio', publico: 'Gente que toma café en casa', temas: ['Moler al momento', 'Agua y café'], ganchos: ['G1', 'G2', 'G3'], busquedas: [] as string[], competidores: [] as string[], cta: 'Pide tu bolsa' }

function montar(t: { after(f: () => void): void }, o: { cards?: Card[]; conectada?: boolean; ritmo?: Ritmo; seguir?: boolean; sinClips?: string; /** Lo que ya tiene hora en la red: `AAAA-MM-DD HH:MM`, por ruta. */ puestos?: Map<string, string>; /** Las otras IAs conectadas, en el orden en que relevan. */ otras?: string[] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'piloto-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const creados: { cardId: string; videos: { title: string; text: string }[] }[] = []
  /** Cada hilo: si trabaja y cuándo se movió. */
  const hilos = new Map<string, { trabajando: boolean; t: number; error?: string }>()
  /** Lo que el piloto le escribió a cada hilo para que siga. */
  const seguidos: string[] = []
  const videos = new Map<string, string>()
  const guiones = new Map<string, string>()
  const cola: { cardId: string; ruta: string }[] = []
  const reloj = { t: OCHO }
  /** La memoria libre de la computadora falsa. */
  const memoria = { gb: 16 }
  const internet = { hay: true }
  const red: { conectada: boolean; fallo: string | Error } = { conectada: o.conectada ?? true, fallo: '' }
  let n = 0
  const p = piloto({
    dir,
    cards: () => o.cards ?? CARDS,
    hilos: {
      crear: ({ card, videos }) => {
        creados.push({ cardId: card.id, videos })
        return videos.map(() => {
          const id = `h${++n}`
          hilos.set(id, { trabajando: true, t: reloj.t })
          return id
        })
      },
      estado: (id) => hilos.get(id),
      guion: (id) => guiones.get(id),
      ...(o.seguir ? { seguir: (id: string, texto: string) => (seguidos.push(`${id}: ${texto}`), hilos.set(id, { trabajando: true, t: reloj.t }), true) } : {}),
      ...(o.otras
        ? {
            relevar: (id: string, caida: { por: string }, texto: string) => {
              const otra = o.otras!.shift()
              if (!otra) return
              seguidos.push(`${id} → ${otra} (${caida.por}): ${texto}`)
              hilos.set(id, { trabajando: true, t: reloj.t })
              return otra
            },
            hayIa: () => o.otras!.length > 0
          }
        : {})
    },
    videoDe: (_c, sesion) => videos.get(sesion),
    redes: {
      ritmo: () => ({ ritmo: o.ritmo ?? RITMO, conectada: red.conectada }),
      programar: async (cardId, ruta) => {
        if (red.fallo) throw typeof red.fallo === 'string' ? new Error(red.fallo) : red.fallo
        cola.push({ cardId, ruta })
      },
      ...(o.puestos ? { enElDia: (dia: string) => [...o.puestos!.values()].filter((x) => x.startsWith(dia)).map((x) => x.slice(11)) } : {})
    },
    ...(o.puestos ? { publicacion: (ruta: string) => (o.puestos!.has(ruta) ? { cuando: o.puestos!.get(ruta)! } : undefined) } : {}),
    aviso: (k) => (k > 2 ? 'Son muchos' : undefined),
    sinClips: async () => o.sinClips,
    memoriaLibre: () => memoria.gb * 1024 ** 3,
    hayRed: async () => internet.hay,
    ahora: () => reloj.t
  })
  p.brief(BRIEF)
  /** Todos los hilos acaban, cada uno con su video. */
  const acaban = () => hilos.forEach((h, id) => (hilos.set(id, { trabajando: false, t: reloj.t }), videos.set(id, `/v/${id}.mp4`)))
  return { p, creados, cola, hilos, videos, reloj, red, acaban, seguidos, memoria, guiones, internet, o }
}

const encender = (p: ReturnType<typeof piloto>, tope = 2) => p.auto({ encendido: true, acepto: true, tope })

test('piloto: los ganchos y temas rotan sin repetir los últimos', () => {
  assert.equal(elegirRotando(['G1', 'G2', 'G3'], []), 'G1')
  assert.equal(elegirRotando(['G1', 'G2', 'G3'], ['G1']), 'G2')
  assert.equal(elegirRotando(['G1', 'G2', 'G3'], ['G1', 'G2', 'G3']), 'G1')
  assert.equal(elegirRotando(['G1', 'G2', 'G3'], ['G2', 'G3', 'G1', 'G3']), 'G2')
  assert.equal(elegirRotando([], ['x']), '')
})

test('piloto: el estilo es una card de video que existe', () => {
  assert.equal(cardDelEstilo(CARDS, 'video-el-diff')?.id, 'video-el-diff')
  assert.equal(cardDelEstilo(CARDS, 'no-existe')?.id, 'video-explicativo')
  assert.equal(cardDelEstilo(CARDS, 'nuevo-estilo')?.id, 'video-explicativo')
})

test('piloto: el primer mensaje lleva el brief y dice quién publica', () => {
  const b = { ...BRIEF, idioma: 'es' as const, tono: '', cardId: '', notas: '', referencias: [] as string[] }
  const m = primerMensaje(b, { modo: 'manual', gancho: 'G1', tema: 'Agua y café' })
  assert.doesNotMatch(m, /Videos de referencia|Material de la marca|pide el dueño/)
  // Lo que el dueño añade: sus notas, los videos que le gustan y su carpeta de material.
  const lleno = primerMensaje({ ...b, notas: 'Enseña el panel por dentro.', referencias: ['https://www.tiktok.com/@x/video/1'] }, { modo: 'auto', gancho: '', tema: '' }, '', '', { carpeta: '/m', archivos: ['panel.png'] })
  assert.match(lleno, /pide el dueño[^]*Enseña el panel por dentro/)
  assert.match(lleno, /Videos de referencia[^]*tiktok\.com\/@x\/video\/1[^]*No copies/)
  assert.match(lleno, /Material de la marca, en \/m[^]*- panel\.png/)
  assert.match(m, /Café Brasa/)
  assert.match(m, /no vendas de frente/)
  assert.match(m, /Pide tu bolsa/)
  assert.match(m, /Idioma: español/)
  assert.match(m, /el usuario lo revisa/)
  assert.match(m, /Otros ganchos[^]*- G2/)
  assert.doesNotMatch(m.split('Otros ganchos')[1], /- G1/)
  assert.match(primerMensaje(b, { modo: 'auto', gancho: '', tema: '' }), /JARVIS mete el video a su cola/)
})

test('piloto: cada video lleva un ángulo que rota y un gancho nuevo, sin repetir los que ya salieron', async (t) => {
  const { p, creados, acaban } = montar(t)
  p.manual(2)
  const [a, b] = p.leer().turnos
  assert.ok(a.angulo && b.angulo && a.angulo !== b.angulo)
  assert.equal(a.gancho, '')
  assert.match(creados[0].videos[0].text, new RegExp(`Ángulo de este video: ${a.angulo}[^]*escríbelo tú, nuevo`))
  assert.match(creados[0].videos[0].text, /Ganchos de muestra[^]*no copies/)
  // Lo que ya dijo un video terminado entra a la lista de prohibidos del siguiente.
  acaban()
  await p.entregar()
  const turnos = p.leer().turnos
  turnos[0].usado = { gancho: 'Nadie te dice esto del *café*', tema: 'Moler al momento' }
  const { yaContado } = await import('./piloto-aprende.ts')
  const contado = yaContado(turnos)
  assert.match(contado, /Ganchos que ya salieron[^]*- Nadie te dice esto del café/)
  assert.match(contado, /Situaciones de los últimos videos[^]*Moler al momento/)
})

test('piloto: lo que le funciona a la competencia se estudia por código y va en cada video', async (t) => {
  const { loQueFunciona, estudiar } = await import('./piloto-competencia.ts')
  const hallado = (usuario: string, id: string, vistas: number, guardados = 0) => ({ video: { id, titulo: `Video ${id}`, canal: `@${usuario}`, canalId: usuario, vistas, guardados }, autor: { usuario, nombre: usuario } })
  const f = {
    buscar: async (termino: string) => {
      if (termino === 'roto') throw new Error('sin sesión')
      return [hallado('rival', '1', 1000), hallado('yo', '2', 9000), hallado('otro', '3', 500, 100)]
    },
    cuenta: async () => ({ videos: [hallado('rival', '4', 50_000), hallado('rival', '1', 1000)] })
  }
  const e = await estudiar(['vender cursos', 'roto'], ['@rival'], f, new AbortController().signal, 1, ['yo'])
  assert.deepEqual(e.videos.map((v) => v.url.split('/').pop()), ['4', '3', '1'])
  assert.match(e.falla!, /«roto»: sin sesión/)
  // Sin sesión en la cuenta de investigación no se insiste con las demás búsquedas, y el error va en una línea.
  const { SinSesionTikTok } = await import('./ideas/tiktok.ts')
  let buscadas = 0
  const sinSesion = { ...f, buscar: async () => (buscadas++, Promise.reject(new SinSesionTikTok())), cuenta: async () => Promise.reject(new Error('yt-dlp falló\nCall log: mucho texto')) }
  const s2 = await estudiar(['a', 'b', 'c'], ['@x'], sinSesion, new AbortController().signal, 1)
  assert.equal(buscadas, 1)
  assert.match(s2.falla!, /la cuenta @x: yt-dlp falló; las búsquedas: La cuenta de investigación/)
  assert.doesNotMatch(s2.falla!, /Call log/)
  const texto = loQueFunciona(e)
  assert.match(texto, /Lo que le funciona a la competencia[^]*@rival: «Video 4», 50\u00a0000 vistas|@rival: «Video 4»/)
  assert.match(texto, /nunca su texto/)
  assert.equal(loQueFunciona(undefined), '')
})

test('piloto: de cada cuenta van primero los videos que más superaron a su mediana, y la temporada va en el mensaje', async () => {
  const { loQueFunciona, estudiar } = await import('./piloto-competencia.ts')
  const hallado = (id: string, vistas: number) => ({ video: { id, titulo: `Video ${id}`, canal: '@grande', canalId: 'grande', vistas }, autor: { usuario: 'grande', nombre: 'grande' } })
  const vistas = [100_000, 90_000, 110_000, 95_000, 105_000, 900_000, 120_000]
  const f = { buscar: async () => [], cuenta: async () => ({ videos: vistas.map((v, i) => hallado(String(i), v)) }) }
  const e = await estudiar([], ['@grande'], f, new AbortController().signal, 1)
  assert.equal(e.videos[0].url.split('/').pop(), '5')
  assert.equal(e.videos[0].veces, 8.6)
  assert.match(loQueFunciona(e), /8,6 veces lo normal de su cuenta|8\.6 veces lo normal de su cuenta/)
})

test('piloto: las horas del ritmo de hoy que aún dan tiempo', () => {
  assert.deepEqual(horasPorDelante(RITMO, OCHO), ['12:00', '13:00', '14:00'])
  // A las 11:30, la de las 12:00 ya no da tiempo.
  assert.equal(ANTELACION, HORA)
  assert.deepEqual(horasPorDelante(RITMO, OCHO + 3.5 * HORA), ['13:00', '14:00'])
  // Un día que no toca (cada 2 días desde el 22 de noviembre), ninguna.
  assert.deepEqual(horasPorDelante({ ...RITMO, cadaDias: 2, inicio: '2026-11-22' }, OCHO), [])
})

/* ---------- Manual ---------- */

test('piloto manual: hace los que pides, ahora, un hilo por video', (t) => {
  const { p, creados } = montar(t)
  assert.equal(p.manual(3).length, 3)
  assert.equal(creados.length, 1)
  assert.equal(creados[0].cardId, 'video-explicativo')
  const [uno, dos] = creados[0].videos.map((v) => v.text)
  assert.match(uno, /Ángulo de este video: Error común/)
  assert.match(dos, /Ángulo de este video: Mito contra realidad/)
  assert.match(uno, /Tema de este video: Moler al momento/)
  assert.throws(() => p.manual(0), /De 1 a/)
  assert.throws(() => p.manual(7), /De 1 a/)
})

test('piloto manual: sin marca no hace nada', (t) => {
  const { p, creados } = montar(t)
  p.brief({ marca: '' })
  assert.throws(() => p.manual(1), /de qué trata la marca/)
  assert.equal(creados.length, 0)
})

test('piloto manual: nunca programa solo, ni con el automático encendido', async (t) => {
  const { p, cola, acaban, creados } = montar(t)
  p.manual(2)
  acaban()
  await p.revisar()
  assert.deepEqual(p.leer().turnos.map((x) => x.estado), ['por_revisar', 'por_revisar'])
  assert.equal(cola.length, 0)
  // Con el automático encendido, sus videos siguen sin programarse; el automático pide los suyos aparte.
  encender(p)
  await p.revisar()
  assert.equal(creados.length, 2)
  assert.equal(cola.length, 0)
  assert.deepEqual(p.leer().turnos.filter((x) => x.modo === 'manual').map((x) => x.estado), ['por_revisar', 'por_revisar'])
})

test('piloto manual: el manual no crea nada solo', async (t) => {
  const { p, creados, reloj } = montar(t)
  for (let i = 0; i < 5; i++) {
    reloj.t += 10 * 60_000
    await p.revisar()
  }
  assert.equal(creados.length, 0)
})

test('piloto manual: más de dos a la vez se confirma antes', async (t) => {
  const { p, creados } = montar(t)
  const respuesta = (status: number, datos: unknown) => ({ status, datos })
  const llamar = async (cuerpo: unknown) => {
    let salida: { status: number; datos: unknown } | undefined
    const req = Object.assign((async function* () {
      yield Buffer.from(JSON.stringify(cuerpo))
    })(), { method: 'POST' })
    const res = {
      writeHead: (s: number) => (salida = respuesta(s, undefined)),
      setHeader() {},
      end: (b: string) => salida && (salida.datos = JSON.parse(b))
    }
    await p.api(req as never, res as never, '/api/piloto/manual')
    return salida!
  }
  const r = await llamar({ n: 3 })
  assert.equal(r.status, 409)
  assert.equal(creados.length, 0)
  assert.equal((await llamar({ n: 3, masDeDos: true })).status, 200)
  assert.equal(creados.length, 1)
})

/* ---------- Automático ---------- */

test('piloto automático: apagado por defecto, y no pide nada', async (t) => {
  const { p, creados } = montar(t)
  assert.equal(p.vista().config.auto.encendido, false)
  assert.equal(p.automatico().motivo, 'apagado')
  await p.revisar()
  assert.equal(creados.length, 0)
})

test('piloto automático: encenderlo pide aceptar, marca y una red conectada', (t) => {
  const { p, red } = montar(t)
  assert.throws(() => p.auto({ encendido: true }), /aceptar/)
  assert.equal(p.vista().config.auto.encendido, false)
  red.conectada = false
  assert.throws(() => p.auto({ encendido: true, acepto: true }), /Conecta una red/)
  red.conectada = true
  p.brief({ marca: '' })
  assert.throws(() => p.auto({ encendido: true, acepto: true }), /de qué trata la marca/)
  p.brief({ marca: 'Café Brasa' })
  assert.equal(p.auto({ encendido: true, acepto: true }).config.auto.encendido, true)
  // Con él encendido, la marca no se puede vaciar.
  assert.throws(() => p.brief({ marca: '' }), /Apágalo primero/)
  assert.throws(() => p.auto({ tope: 0 }), /tope/)
})

test('piloto automático: respeta el tope del día y no apila mientras trabajan', async (t) => {
  const { p, creados, reloj, acaban } = montar(t)
  encender(p, 2)
  // De uno en uno: el segundo empieza cuando acaba el primero.
  assert.equal(p.automatico().hechos, 1)
  assert.equal(p.automatico().motivo, 'trabajando')
  acaban()
  await p.entregar()
  assert.equal(p.automatico().hechos, 1)
  acaban()
  await p.entregar()
  // Ya hizo los dos de hoy: no hace más, aunque queden horas.
  assert.equal(p.automatico().motivo, 'tope')
  reloj.t += 2 * HORA
  assert.equal(p.automatico().motivo, 'tope')
  assert.equal(creados.flatMap((c) => c.videos).length, 2)
  // Al día siguiente, otros dos.
  reloj.t = OCHO + 24 * HORA
  assert.equal(p.automatico().hechos, 1)
  assert.equal(p.vista().hoy.hechos, 1)
})

test('piloto automático: solo en las horas del ritmo que quedan hoy', async (t) => {
  // A las 12:30 solo quedan 13:00 y 14:00, y la de las 13:00 ya no da tiempo: uno, aunque el tope sea 3.
  const tarde = montar(t)
  tarde.reloj.t = OCHO + 4.5 * HORA
  encender(tarde.p, 3)
  assert.equal(tarde.p.automatico().hechos, 1)
  // La pestaña enseña solo las que aún sirven, no las que ya pasaron.
  assert.deepEqual(tarde.p.vista().hoy.horas, ['14:00'])
  // Pasadas las horas de hoy, a las 22:00 ya prepara los de mañana (caen en las próximas 24 h), con su fecha.
  const noche = montar(t)
  noche.reloj.t = OCHO + 14 * HORA
  encender(noche.p, 3)
  for (let i = 0; i < 3; i++) {
    assert.equal(noche.p.automatico().hechos, 1)
    noche.acaban()
    await noche.p.entregar()
  }
  assert.deepEqual(noche.p.vista().hoy.horas, [])
  assert.deepEqual(noche.p.vista().ultimos.map((x) => x.fecha), ['2026-11-24', '2026-11-24', '2026-11-24'])
  assert.equal(noche.p.automatico().motivo, 'sin_horas')
  assert.equal(noche.p.vista().hoy.hechos, 0)
  // Un día que no toca, ninguno.
  const libre = montar(t, { ritmo: { ...RITMO, cadaDias: 2, inicio: '2026-11-22' } })
  encender(libre.p, 3)
  assert.equal(libre.p.automatico().motivo, 'sin_horas')
  assert.equal(libre.creados.length, 0)
})

test('piloto automático: al terminar, el video entra solo a la cola de redes', async (t) => {
  const { p, cola, acaban } = montar(t)
  encender(p, 1)
  p.automatico()
  await p.entregar()
  assert.equal(cola.length, 0)
  acaban()
  await p.entregar()
  assert.deepEqual(cola, [{ cardId: 'video-explicativo', ruta: '/v/h1.mp4' }])
  assert.equal(p.leer().turnos[0].estado, 'programado')
})

test('piloto automático: apagado a medio camino, lo que acabe queda por revisar', async (t) => {
  const { p, cola, acaban, creados, reloj } = montar(t)
  encender(p, 2)
  p.automatico()
  p.auto({ encendido: false })
  acaban()
  await p.revisar()
  assert.equal(cola.length, 0)
  assert.deepEqual(p.leer().turnos.map((x) => x.estado), ['por_revisar'])
  reloj.t += 24 * HORA
  await p.revisar()
  assert.equal(creados.length, 1)
})

test('piloto automático: si la cola falla, o el hilo no deja video, se dice', async (t) => {
  const { p, hilos, videos, red, reloj } = montar(t)
  encender(p, 2)
  p.automatico()
  hilos.set('h1', { trabajando: false, t: reloj.t })
  videos.set('h1', '/v/h1.mp4')
  red.fallo = 'No hay ninguna red conectada'
  await p.entregar()
  const [a] = p.leer().turnos
  assert.equal(a.estado, 'error')
  assert.match(a.error!, /No entró a la cola/)
  // Ese sí dejó video: cuenta como hecho, y sale el segundo. Acaba de quedarse quieto: aún se espera su video. Pasado un
  // rato, se da por perdido.
  assert.equal(p.automatico().hechos, 1)
  hilos.set('h2', { trabajando: false, t: reloj.t })
  await p.entregar()
  assert.equal(p.leer().turnos[1].estado, 'haciendo')
  reloj.t += 11 * 60_000
  await p.entregar()
  assert.match(p.leer().turnos[1].error!, /Se quedó sin terminar/)
})

test('piloto automático: sin internet espera, y el video sigue donde iba sin contar como fallo', async (t) => {
  const { p, creados, hilos, reloj, seguidos, internet } = montar(t, { seguir: true })
  encender(p, 2)
  internet.hay = false
  await p.revisar()
  assert.equal(creados.length, 0)
  assert.match(p.vista().espera!, /Sin internet/)
  internet.hay = true
  await p.revisar()
  assert.equal(creados.length, 1)
  // La red se cae varias veces a media faena: siempre sigue el mismo.
  for (let i = 1; i <= 5; i++) {
    hilos.set('h1', { trabajando: false, t: reloj.t, error: "API Error: Can't reach the API server — check your internet or DNS (ENOTFOUND)" })
    reloj.t += 12 * 60_000
    await p.revisar()
    assert.equal(seguidos.length, i)
  }
  assert.deepEqual(p.leer().turnos.map((x) => [x.estado, x.seguidas]), [['haciendo', undefined]])
})

test('piloto automático: un video hecho que no entró a la cola se intenta otra vez, hasta cuatro', async (t) => {
  const { p, hilos, videos, red, reloj, cola } = montar(t)
  encender(p, 1)
  p.automatico()
  hilos.set('h1', { trabajando: false, t: reloj.t })
  videos.set('h1', '/v/h1.mp4')
  red.fallo = 'Claude no respondió a tiempo.'
  await p.entregar()
  assert.match(p.leer().turnos[0].error!, /No entró a la cola: Claude no respondió a tiempo\. Lo vuelvo a intentar en 10 minutos/)
  await p.entregar()
  assert.equal(p.leer().turnos[0].colas, 1, 'antes de diez minutos no insiste')
  for (let i = 0; i < 5; i++) (reloj.t += 11 * 60_000), await p.entregar()
  assert.equal(p.leer().turnos[0].colas, 4)
  assert.match(p.leer().turnos[0].error!, /Prográmalo desde Publicaciones/)
})

test('piloto automático: si la cola vuelve, el video hecho entra solo', async (t) => {
  const { p, hilos, videos, red, reloj, cola } = montar(t)
  encender(p, 1)
  p.automatico()
  hilos.set('h1', { trabajando: false, t: reloj.t })
  videos.set('h1', '/v/h1.mp4')
  red.fallo = 'Claude no respondió a tiempo.'
  await p.entregar()
  red.fallo = ''
  reloj.t += 11 * 60_000
  await p.entregar()
  assert.deepEqual([p.leer().turnos[0].estado, p.leer().turnos[0].error, cola.length], ['programado', undefined, 1])
})

test('piloto automático: el video que no salió se pide otra vez, tras una espera y sin insistir de más', async (t) => {
  const { p, hilos, creados, reloj } = montar(t)
  encender(p, 2)
  assert.equal(p.automatico().hechos, 1)
  /** Los hilos que trabajan se quedan quietos sin video (se cortaron), y se dan por perdidos. */
  const fallan = async () => {
    hilos.forEach((h, id) => h.trabajando && hilos.set(id, { trabajando: false, t: reloj.t }))
    reloj.t += 11 * 60_000
    await p.entregar()
  }
  await fallan()
  assert.ok(p.leer().turnos.every((x) => x.estado === 'error'))
  assert.equal(p.vista().hoy.hechos, 0)
  // Recién fallaron: espera antes de pedirlos otra vez.
  assert.equal(p.automatico().hechos, 0)
  reloj.t += 20 * 60_000
  assert.equal(p.automatico().hechos, 1)
  await fallan()
  reloj.t += 20 * 60_000
  assert.equal(p.automatico().hechos, 1)
  // Si siguen fallando, deja de insistir ese día.
  await fallan()
  reloj.t += 20 * 60_000
  assert.equal(p.automatico().hechos, 0)
  assert.equal(creados.flatMap((c) => c.videos).length, 3)
})

test('piloto: lee cuándo vuelve la cuenta que llegó a su límite de uso', () => {
  const ahora = Date.UTC(2026, 11, 15, 20, 0) // 15 dic, 15:00 en Lima
  assert.equal(finDelLimite("You've hit your weekly limit · resets 7pm (America/Lima)", ahora), Date.UTC(2026, 11, 16, 0, 0))
  assert.equal(finDelLimite("You've hit your limit · resets 2:30am (America/Lima)", ahora), Date.UTC(2026, 11, 16, 7, 30))
  assert.equal(finDelLimite("You've hit your weekly limit · resets Dec 18, 7pm (America/Lima)", ahora), Date.UTC(2026, 11, 19, 0, 0))
  assert.equal(finDelLimite('usage limit reached', ahora), ahora + 3600_000)
  assert.equal(finDelLimite('el servidor se cerró a mitad del turno.', ahora), undefined)
})

test('piloto automático: el límite de uso de la cuenta pausa hasta que vuelve, y no cuenta como fallo', async (t) => {
  const { p, hilos, creados, reloj } = montar(t)
  encender(p, 2)
  p.automatico()
  const vuelve = new Date(reloj.t + 2 * HORA)
  const error = `You've hit your weekly limit · resets ${vuelve.getHours() % 12 || 12}${vuelve.getHours() >= 12 ? 'pm' : 'am'}`
  hilos.forEach((_, id) => hilos.set(id, { trabajando: false, t: reloj.t, error }))
  await p.entregar()
  assert.ok(p.leer().turnos.every((x) => x.estado === 'error' && x.limite === vuelve.getTime()))
  reloj.t += HORA
  assert.match(p.automatico().motivo!, /límite de uso/)
  // Vuelve la cuenta: se piden otra vez, aunque ya fallaron dos (no se contaron como fallos).
  reloj.t += HORA + 60_000
  assert.equal(p.automatico().hechos, 1)
  assert.equal(creados.flatMap((c) => c.videos).length, 2)
})

test('piloto automático: con la sesión de Claude vencida no insiste, lo dice y prueba cada hora', async (t) => {
  const { p, hilos, creados, reloj, seguidos } = montar(t, { seguir: true })
  encender(p, 3)
  p.automatico()
  const error = 'Failed to authenticate: this login reached its time limit and cannot be renewed. Run `claude auth login` to sign in again.'
  hilos.forEach((_, id) => hilos.set(id, { trabajando: false, t: reloj.t, error }))
  reloj.t += 4 * 60_000
  await p.entregar()
  assert.equal(seguidos.length, 0)
  assert.ok(p.leer().turnos.every((x) => x.estado === 'error' && x.sinSesion && x.error === SIN_SESION))
  reloj.t += 10 * 60_000
  assert.equal(p.automatico().motivo, SIN_SESION)
  // Pasada la hora prueba otra vez: los vencidos no cuentan como fallos del día.
  reloj.t += HORA
  assert.equal(p.automatico().hechos, 1)
  assert.equal(creados.flatMap((c) => c.videos).length, 2)
})

test('piloto automático: si la IA del hilo cae, lo sigue otra conectada; sin otra, lo dice', async (t) => {
  const { p, hilos, reloj, seguidos, acaban, cola } = montar(t, { seguir: true, otras: ['ChatGPT'] })
  encender(p, 1)
  p.automatico()
  const pago = "Claude Code can't use your Claude subscription, usually because a payment is past due · Pay or renew at https://claude.ai/settings/billing"
  hilos.set('h1', { trabajando: false, t: reloj.t, error: pago })
  await p.entregar()
  assert.deepEqual(seguidos, [`h1 → ChatGPT (pago): ${SIGUE}`])
  assert.deepEqual(p.leer().turnos.map((x) => [x.estado, x.ia, x.relevos]), [['haciendo', 'ChatGPT', 1]])
  acaban()
  await p.entregar()
  assert.equal(cola.length, 1)

  // Sin otra IA: el turno dice que es el pago, y no cuenta como un video perdido.
  const solo = montar(t, { otras: [] })
  encender(solo.p, 1)
  solo.p.automatico()
  solo.hilos.set('h1', { trabajando: false, t: solo.reloj.t, error: pago })
  await solo.p.entregar()
  assert.deepEqual(solo.p.leer().turnos.map((x) => [x.estado, x.error, x.sinSesion]), [['error', SIN_PAGO, true]])
  assert.equal(solo.p.automatico().motivo, SIN_PAGO)
})

test('piloto: un video con imágenes quietas no se publica: se le pide con movimiento y, si no, se hace otro', async (t) => {
  const m = montar(t, { seguir: true })
  encender(m.p, 1)
  await m.p.revisar()
  m.red.fallo = new VideoQuieto(0.71)
  for (let i = 0; i < 2; i++) {
    m.acaban()
    await m.p.entregar()
    assert.match(m.seguidos[i], /imágenes quietas con zoom/)
    assert.equal(m.p.leer().turnos[0].estado, 'haciendo')
  }
  m.acaban()
  await m.p.entregar()
  const [turno] = m.p.leer().turnos
  assert.equal(turno.estado, 'error')
  assert.equal(turno.ruta, undefined)
  assert.equal(m.cola.length, 0)
})

test('piloto: un video que esperó clips sigue cuando vuelve a haber, aunque ya se le hubiera pedido seguir', async (t) => {
  const m = montar(t, { seguir: true, sinClips: 'Sin uso de Gemini.' })
  m.p.manual(1)
  m.hilos.set('h1', { trabajando: false, t: m.reloj.t })
  m.reloj.t += 4 * 60_000
  await m.p.entregar()
  m.hilos.set('h1', { trabajando: false, t: m.reloj.t })
  m.reloj.t += 4 * 60_000
  await m.p.entregar()
  m.hilos.set('h1', { trabajando: false, t: m.reloj.t })
  assert.equal(m.seguidos.length, 2)
  // Cinco horas sin clips, y vuelven.
  await m.p.revisar()
  m.reloj.t += 5 * 3_600_000
  m.o.sinClips = undefined
  await m.p.revisar()
  assert.equal(m.seguidos.length, 3)
  assert.equal(m.p.leer().turnos[0].estado, 'haciendo')
})

test('piloto automático: uno que se quedó a medias con su guion sigue desde lo que tiene, una vez, en vez de empezar otro', async (t) => {
  const { p, creados, hilos, reloj, seguidos, guiones } = montar(t, { seguir: true })
  encender(p, 1)
  await p.revisar()
  assert.equal(creados.length, 1)
  guiones.set('h1', 'Lu: Hola.')
  // Se le pide seguir dos veces y no lo acaba.
  for (let i = 0; i < 3; i++) {
    hilos.set('h1', { trabajando: false, t: reloj.t })
    reloj.t += 11 * 60_000
    await p.entregar()
  }
  assert.equal(p.leer().turnos[0].estado, 'error')
  reloj.t += 31 * 60_000
  p.automatico()
  assert.equal(creados.length, 1)
  assert.equal(seguidos.at(-1), `h1: ${A_MEDIAS}`)
  assert.deepEqual([p.leer().turnos.length, p.leer().turnos[0].estado, p.leer().turnos[0].error], [1, 'haciendo', undefined])
  // Si vuelve a quedarse, ya no se insiste: se hace otro.
  for (let i = 0; i < 3; i++) {
    hilos.set('h1', { trabajando: false, t: reloj.t })
    reloj.t += 11 * 60_000
    await p.entregar()
  }
  reloj.t += 31 * 60_000
  p.automatico()
  assert.equal(creados.length, 2)
  assert.throws(() => p.retomar('nadie'), /no está a medias/)
})

test('piloto: con «aprobar guiones», el hilo se para en el guion, tu cambio lo corrige, tu sí lo sigue y sin respuesta sigue solo', async (t) => {
  const { p, creados, hilos, reloj, seguidos, guiones } = montar(t, { seguir: true })
  p.auto({ aprobarGuion: true })
  p.manual(1, 'Regalos de última hora')
  assert.equal(p.leer().turnos[0].tema, 'Regalos de última hora')
  assert.match(creados[0].videos[0].text, /termina este turno ahí/)
  assert.doesNotMatch(creados[0].videos[0].text, /No termines el turno hasta dejar el video renderizado/)
  const id = p.leer().turnos[0].id
  assert.throws(() => p.guion(id, { si: true }), /ya no espera/)
  hilos.set('h1', { trabajando: false, t: reloj.t })
  guiones.set('h1', 'Lu: Hola.')
  await p.entregar()
  assert.equal(p.leer().turnos[0].aprobar, 'espera')
  // Mientras esperas, no se le pide seguir ni cuenta como fallo.
  reloj.t += 60 * 60_000
  await p.entregar()
  assert.deepEqual(seguidos, [])
  p.guion(id, { si: false, cambio: 'que salga la tía Rosa' })
  assert.match(seguidos[0], /«que salga la tía Rosa»/)
  assert.equal(p.leer().turnos[0].aprobar, 'pide')
  // Lo corrige y te lo vuelve a enseñar.
  hilos.set('h1', { trabajando: false, t: reloj.t })
  await p.entregar()
  assert.equal(p.leer().turnos[0].aprobar, 'espera')
  reloj.t += 2 * 60 * 60_000
  await p.entregar()
  assert.equal(seguidos[1], `h1: ${GUION_SI}`)
  assert.equal(p.leer().turnos[0].aprobar, 'si')
})

test('piloto automático: no traba la computadora (memoria, uso, horario y pausa)', async (t) => {
  const { p, memoria, reloj } = montar(t)
  encender(p, 2)
  // Poca memoria libre: espera y dice por qué.
  memoria.gb = 2.5
  assert.match(p.automatico(60).motivo!, /Esperando memoria: hay 2\.5 GB libres y empieza con 4 GB/)
  assert.match(p.vista().espera!, /Esperando memoria/)
  // Sin usarla, con 2 GB basta.
  memoria.gb = 1.5
  assert.match(p.automatico(3600).motivo!, /empieza con 2 GB/)
  memoria.gb = 16
  // Con la computadora en uso (2 min sin tocarla) espera; a los 10 min, empieza.
  assert.match(p.automatico(120).motivo!, /Esperando a que dejes la computadora 10 min/)
  p.auto({ horario: { desde: '07:00', hasta: '09:00' } })
  // Dentro de su horario (son las 8:00) trabaja aunque la uses.
  assert.equal(p.automatico(120).hechos, 1)
  assert.equal(p.vista().espera, undefined)
  // Pausado a mano, nada; al reanudar, sigue.
  p.auto({ pausar: 60, horario: null })
  assert.match(p.automatico(9999).motivo!, /Pausado hasta las/)
  p.auto({ pausar: 0 })
  // Con su hora de publicar cerca (12:00, a menos de 3 h), empieza aunque la uses.
  const tarde = montar(t)
  tarde.reloj.t = OCHO + 1.5 * HORA
  encender(tarde.p, 1)
  assert.equal(tarde.p.automatico(30).hechos, 1)
  void reloj
})

test('piloto automático: el hilo que acabó su turno sin video recibe «sigue» antes de darse por perdido', async (t) => {
  const { p, hilos, reloj, seguidos } = montar(t, { seguir: true })
  encender(p, 1)
  p.automatico()
  hilos.set('h1', { trabajando: false, t: reloj.t })
  await p.entregar()
  assert.equal(seguidos.length, 0)
  for (let i = 0; i < 2; i++) {
    reloj.t += 4 * 60_000
    hilos.set('h1', { trabajando: false, t: reloj.t - 4 * 60_000 })
    await p.entregar()
  }
  assert.deepEqual(seguidos, [`h1: ${SIGUE}`, `h1: ${SIGUE}`])
  assert.equal(p.leer().turnos[0].estado, 'haciendo')
  // Ya se le pidió dos veces: pasado el rato, se da por perdido.
  hilos.set('h1', { trabajando: false, t: reloj.t })
  reloj.t += 11 * 60_000
  await p.entregar()
  assert.match(p.leer().turnos[0].error!, /Se quedó sin terminar/)
})

test('piloto: del momentos.json de un video saca su formato y lo que de verdad usó', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'video-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, 'out'))
  const ruta = join(dir, 'out', 'video.mp4')
  assert.deepEqual(datosDelVideo(ruta), {})
  writeFileSync(join(dir, 'momentos.json'), JSON.stringify({ tipo: 'sketch', gancho: '¿Despierta a las 2 a. m.?', capitulo: 'T1 · Cap. 3', tema: 7, momentos: [] }))
  assert.deepEqual(datosDelVideo(ruta), { tipo: 'sketch', usado: { gancho: '¿Despierta a las 2 a. m.?', capitulo: 'T1 · Cap. 3' } })
  writeFileSync(join(dir, 'momentos.json'), JSON.stringify({ tipo: 'demo' }))
  assert.deepEqual(datosDelVideo(ruta), { tipo: 'demo' })
})

test('piloto: el brief guarda las notas y los enlaces de referencia, y la carpeta de material se ve', async (t) => {
  const { p } = montar(t)
  assert.throws(() => p.brief({ referencias: ['un video de cocina'] }), /no es un enlace/)
  const v = p.brief({ notas: '  Sin precios.  ', referencias: ['https://youtu.be/abc', 'https://youtu.be/abc', ''] })
  assert.equal(v.config.brief.notas, 'Sin precios.')
  assert.deepEqual(v.config.brief.referencias, ['https://youtu.be/abc'])
  assert.deepEqual(v.material.archivos, [])
  assert.match(v.material.carpeta, /material$/)
})

test('piloto: la cuenta de competencia que publica en otro idioma no se estudia', async () => {
  const { estudiar } = await import('./piloto-competencia.ts')
  const hallado = (id: string, titulo: string) => ({ video: { id, titulo, canal: '@br', canalId: 'br', vistas: 1000 }, autor: { usuario: 'br', nombre: 'br' } })
  const f = { buscar: async () => [], cuenta: async () => ({ videos: [hallado('1', 'Quando eu digo que o trabalho tá me matando'), hallado('2', 'A pandemia mudou tudo: a vida é finita'), hallado('3', 'Não perca essa promoção')] }) }
  const e = await estudiar([], ['@br'], f, new AbortController().signal, 1, [], 'es')
  assert.equal(e.videos.length, 0)
  assert.match(e.falla!, /publica en otro idioma \(pt\)/)
})

test('piloto: sin Flow, ni Vids, ni Kie para los clips, dice por qué; con alguno, nada', async () => {
  const { porQueSinClips } = await import('./piloto.ts')
  const ahora = Date.UTC(2026, 11, 21, 21)
  const base = { correo: 'a@b.c', deLaVoz: false, generando: false, hoy: { videos: 0, creditos: 0 } }
  const sinNada = { ...base, saldo: { creditos: 0, leido: ahora }, descansaVids: { hasta: Date.UTC(2027, 0, 1, 8), motivo: 'creditos' as const } }
  assert.match(porQueSinClips([sinNada], 80, ahora)!, /Flow sin créditos.*Vids sin cupo hasta.*Kie\.ai con 80 créditos/)
  assert.equal(porQueSinClips([{ ...sinNada, saldo: { creditos: 50, leido: ahora } }], 80, ahora), undefined)
  assert.equal(porQueSinClips([sinNada], 300, ahora), undefined)
  // El 23 dic empezó un video con 10 créditos y se quedó en el primer clip: para empezar pide los de cuatro; para seguir, uno.
  const poco = [{ ...sinNada, saldo: { creditos: 10, leido: ahora } }]
  assert.match(porQueSinClips(poco, 0, ahora)!, /pide 40 y llegan 50 cada día/)
  assert.equal(porQueSinClips(poco, 0, ahora, 1), undefined)
  assert.equal(porQueSinClips([], undefined, ahora), undefined)
  // Gemini basta si le queda para los clips; sin leer no cuenta, porque no toda cuenta hace videos ahí.
  const gemini = { usado: 7, vuelve: ahora + 3_600_000, video: true, leido: ahora }
  assert.equal(porQueSinClips([{ ...sinNada, gemini }], 0, ahora), undefined)
  // Con otros clips ya pedidos por delante, no alcanza.
  assert.match(porQueSinClips([{ ...sinNada, gemini }], 0, ahora, undefined, 99)!, /No hay con qué/)
  assert.match(porQueSinClips([{ ...sinNada, gemini: { ...gemini, usado: 90 } }], 0, ahora)!, /Gemini sin uso hasta/)
  assert.doesNotMatch(porQueSinClips([{ ...sinNada, gemini: { ...gemini, video: false } }], 0, ahora)!, /Gemini/)
})

/** Con la card del pueblo puesta, el automático hace historias. */
function conHistorias(t: Parameters<typeof montar>[0], o: Parameters<typeof montar>[1] = {}) {
  CARDS.push({ id: 'en-este-pueblo', title: 'En este pueblo', cwd: '/x', description: '', skill: 'en-este-pueblo', etapas: [{ fase: 'guion' }] } as unknown as Card)
  t.after(() => void CARDS.pop())
  return montar(t, o)
}

test('piloto con historias: cada video es otra historia del pueblo, y la app va solo en el cierre', async (t) => {
  const { p, creados, acaban, cola } = conHistorias(t)
  encender(p, 3)
  for (let i = 0; i < 3; i++) (p.automatico(), acaban(), await p.entregar())
  assert.equal(cola.length, 3)
  assert.equal(creados.length, 3)
  const angulos = p.leer().turnos.map((x) => x.angulo)
  assert.equal(new Set(angulos).size, 3, 'tres historias distintas')
  const texto = creados[0].videos[0].text
  assert.equal(creados[0].cardId, 'en-este-pueblo')
  assert.match(texto, /es una \*\*historia\*\*, no un anuncio/)
  assert.match(texto, /Gente que toma café en casa/)
  assert.match(texto, /Solo para el cierre[^\n]*Café Brasa/, 'la marca llega una vez, para el cierre: con el brief delante vuelve a salir un anuncio')
  assert.equal(texto.split('Café Brasa').length, 2)
  assert.ok(p.vista().angulos!.length > 5)
})

test('piloto con historias: sin créditos para clips, sale igual: se dibujan en la computadora', async (t) => {
  const { p, creados } = conHistorias(t, { sinClips: 'Flow sin créditos' })
  encender(p, 3)
  await p.revisar()
  assert.equal(creados[0].cardId, 'en-este-pueblo')
})

test('piloto con historias: apagadas, o con un tema tuyo, va el brief de siempre', async (t) => {
  const { p, creados } = conHistorias(t)
  p.manual(1, 'Agua y café')
  assert.match(creados[0].videos[0].text, /Café Brasa/)
  p.auto({ historias: false })
  p.manual(1)
  assert.match(creados[1].videos[0].text, /Café Brasa/)
  assert.equal(p.vista().angulos, undefined)
})

test('el día se cuenta por lo que ya tiene hora en la red, también lo que pusiste tú', async (t) => {
  // Lo hizo a mano y lo programó para hoy a las 12: el automático hace los otros dos, no tres.
  const puestos = new Map<string, string>()
  const { p, videos, hilos, creados } = montar(t, { puestos })
  p.brief(BRIEF)
  p.manual(1)
  const [mio] = p.leer().turnos
  videos.set(mio.sesion, '/v/mio.mp4')
  hilos.set(mio.sesion, { trabajando: false, t: OCHO })
  await p.revisar()
  assert.equal(p.leer().turnos[0].estado, 'por_revisar')
  puestos.set('/v/mio.mp4', '2026-11-23 12:00')
  await p.revisar()
  assert.equal(p.leer().turnos[0].estado, 'programado')
  p.auto({ encendido: true, acepto: true, tope: 3, soloInactiva: false })
  await p.revisar()
  assert.equal(p.vista().hoy.hechos, 2)
  // Ese sale a la 1; falta el de las 2.
  const auto = p.leer().turnos[1]
  puestos.set('/v/auto.mp4', '2026-11-23 13:00')
  videos.set(auto.sesion, '/v/auto.mp4')
  hilos.set(auto.sesion, { trabajando: false, t: OCHO })
  await p.revisar()
  assert.equal(p.leer().turnos.filter((x) => x.modo === 'auto' && x.fecha === '2026-11-23').length, 2)
  assert.equal(creados.length, 3)
})

test('mientras una novela espera a Google se dibuja otra historia, y nunca van tres', async (t) => {
  const card = (id: string) => ({ id, title: id, cwd: '/x', description: '', skill: id, etapas: [{ fase: 'guion' }] }) as unknown as Card
  const { p, creados, hilos, videos } = montar(t, { cards: [...CARDS, card('en-este-pueblo'), card('novela-animada')] })
  p.brief(BRIEF)
  p.auto({ encendido: true, acepto: true, tope: 3, soloInactiva: false })
  await p.revisar()
  assert.deepEqual(creados.map((c) => c.cardId), ['novela-animada'])
  await p.revisar()
  assert.deepEqual(creados.map((c) => c.cardId), ['novela-animada', 'en-este-pueblo'])
  await p.revisar()
  assert.equal(creados.length, 2, 'dos a la vez y no más')
  // Acaba la que se dibuja aquí y la novela sigue esperando: cabe otra de aquí, no otra novela.
  const suya = p.leer().turnos[1]
  videos.set(suya.sesion, '/v/2.mp4')
  hilos.set(suya.sesion, { trabajando: false, t: OCHO })
  await p.revisar()
  assert.deepEqual(creados.map((c) => c.cardId), ['novela-animada', 'en-este-pueblo', 'en-este-pueblo'])
})

test('solo novelas: ninguna del pueblo, y sin uso de Gemini espera', async (t) => {
  const card = (id: string) => ({ id, title: id, cwd: '/x', description: '', skill: id, etapas: [{ fase: 'guion' }] }) as unknown as Card
  const m = montar(t, { cards: [...CARDS, card('en-este-pueblo'), card('novela-animada')], sinClips: 'Gemini se quedó sin uso.' })
  m.p.auto({ encendido: true, acepto: true, tope: 3, soloInactiva: false, soloNovelas: true })
  await m.p.revisar()
  assert.equal(m.creados.length, 0)
  assert.match(m.p.vista().espera!, /Solo novelas: Gemini se quedó sin uso/)
  m.o.sinClips = undefined
  await m.p.revisar()
  await m.p.revisar()
  assert.deepEqual(m.creados.map((c) => c.cardId), ['novela-animada'], 'de una en una')
  m.p.auto({ soloNovelas: false })
  await m.p.revisar()
  assert.deepEqual(m.creados.map((c) => c.cardId), ['novela-animada', 'en-este-pueblo'])
})
