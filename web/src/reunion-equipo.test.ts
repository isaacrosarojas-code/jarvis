import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aQuien, codigoDeReunion, EQUIPO, type Informe } from '../../shared/oficina.ts'
import { esDespedida, esRuido, esSuVoz, pideSeguir, pideSilencio, type Preguntar, ReunionEquipo, saludo, subtitulos, type Linea, type Voz } from './reunion-equipo.ts'

/** Una voz de mentira: apunta lo que suena, y cada frase acaba cuando se le dice. */
function vozFalsa() {
  const dicho: string[] = []
  let sigue: (() => void) | undefined
  const hechos: string[] = []
  const voz: Voz = {
    preparar() {},
    decir(l: Linea) {
      dicho.push(`${l.agente}: ${l.dice}`)
      let ok!: () => void
      const fin = new Promise<void>((r) => { ok = r })
      sigue = ok
      return { fin, callar: ok, pausar: () => hechos.push('pausa'), seguir: () => { hechos.push('sigue'); sigue = ok }, va: () => 0.5 }
    }
  }
  return { voz, dicho, hechos, acaba: () => sigue?.() }
}
const informes: Informe[] = EQUIPO.slice(0, 2).map((a) => ({ agente: a.id, estado: 'listo', dice: `Lo de *${a.nombre}*.` }))
const vuelta = async () => { for (let i = 0; i < 40; i++) await Promise.resolve() }
const fueron: Preguntar = async (_t, _c, _a, alDecir) => { alDecir({ agente: 'mide', texto: 'Fueron 420 vistas.' }); alDecir({ agente: 'mide', texto: 'Yo repetiría ese.' }); return { t: 'fin' } }
// Lo que se espera a propósito (la paciencia) no llega nunca; lo demás, al momento.
const armar = (v: ReturnType<typeof vozFalsa>, preguntar: Preguntar = fueron) =>
  new ReunionEquipo(informes, { voz: v.voz, preguntar, nombre: 'Ana', ahora: new Date(2026, 0, 5, 9), esperar: (ms) => (ms > 3000 ? new Promise(() => {}) : Promise.resolve()) })

test('la reunión: entran, Abril saluda en una frase y se callan hasta que preguntas', async () => {
  const v = vozFalsa()
  const r = armar(v)
  void r.empezar()
  await vuelta()
  assert.equal(r.estado.estan.length, EQUIPO.length)
  assert.deepEqual(v.dicho, ['coordina: Buenos días, Ana. ¿Por dónde empezamos?'])
  v.acaba(); await vuelta()
  assert.equal(r.estado.tuTurno, true)
  assert.equal(v.dicho.length, 1)
  r.dijiste('¿Cuál fue el mejor?'); await vuelta()
  assert.equal(v.dicho.at(-1), 'mide: Fueron 420 vistas.')
  v.acaba(); await vuelta()
  assert.equal(v.dicho.at(-1), 'mide: Yo repetiría ese.')
  v.acaba(); await vuelta()
  // Vuelve a esperarte, con quien contestó delante, y nadie sigue por su cuenta.
  assert.deepEqual([r.estado.tuTurno, r.estado.frente, v.dicho.length], [true, 'mide', 3])
  assert.deepEqual(r.estado.charla.map((c) => [c.de, c.texto]), [['tu', '¿Cuál fue el mejor?'], ['mide', 'Fueron 420 vistas. Yo repetiría ese.']])
  r.dijiste('Eso es todo, gracias'); await vuelta()
  assert.equal(v.dicho.length, 4)
  v.acaba(); await vuelta()
  assert.equal(r.estado.fase, 'fin')
})

test('si hablas encima se callan, contestan lo nuevo, y lo que faltaba solo lo dicen si pides que sigan', async () => {
  const v = vozFalsa()
  const r = armar(v)
  void r.empezar(); await vuelta()
  v.acaba(); await vuelta()
  r.dijiste('¿Cómo va?'); await vuelta()
  r.teOigo()
  assert.equal(r.estado.suena, false)
  assert.deepEqual(v.hechos, ['pausa'])
  r.dijiste('Para'); await vuelta()
  assert.equal(r.estado.tuTurno, true)
  assert.equal(v.dicho.length, 2)
  r.terminar()

  const w = vozFalsa()
  const q = armar(w)
  void q.empezar(); await vuelta()
  w.acaba(); await vuelta()
  q.dijiste('¿Cómo va?'); await vuelta()
  q.teOigo(); q.dijiste('Sigue, te escucho'); await vuelta()
  assert.equal(w.dicho.at(-1), 'mide: Fueron 420 vistas.')
  w.acaba(); await vuelta()
  assert.equal(w.dicho.at(-1), 'mide: Yo repetiría ese.')
  q.terminar()
})

test('sus propias voces y los ruidos no cuentan como tuyos, y colgar termina en cualquier momento', async () => {
  const v = vozFalsa()
  const r = armar(v)
  void r.empezar(); await vuelta()
  r.teOigo(); r.dijiste('Buenos días Ana por dónde empezamos'); await vuelta()
  assert.equal(v.hechos.at(-1), 'sigue')
  r.teOigo(); r.dijiste(''); await vuelta()
  assert.equal(r.estado.charla.length, 0)
  assert.equal(esSuVoz('Leo, ¿cuántas vistas van?', ['Hoy van tres videos y Leo tiene algo para ti.']), false)
  for (const t of ['Gracias por ver el video', 'Subtítulos por la comunidad de Amara.org', 'mmm', '']) assert.equal(esRuido(t), true, t)
  assert.equal(esRuido('Sí'), false)
  r.terminar(); await vuelta()
  assert.equal(r.estado.fase, 'fin')
  assert.equal(v.dicho.length, 1)
})

test('si tardan, avisan que están mirando; si fallan, se dice por qué', async () => {
  const v = vozFalsa()
  let falla!: (e: Error) => void
  let pasa!: () => void
  const r = new ReunionEquipo(informes, { voz: v.voz, preguntar: () => new Promise((_ok, mal) => { falla = mal }), ahora: new Date(2026, 0, 5, 9), esperar: (ms) => (ms > 3000 && ms !== 3200 ? new Promise(() => {}) : ms === 3200 ? new Promise((ok) => { pasa = ok }) : Promise.resolve()) })
  void r.empezar(); await vuelta()
  v.acaba(); await vuelta()
  r.dijiste('Tadeo, ¿qué viste?'); await vuelta()
  assert.equal(v.dicho.length, 1)
  pasa(); await vuelta()
  assert.match(v.dicho.at(-1)!, /^coordina: /)
  v.acaba(); falla(new Error('Sin conexión.')); await vuelta()
  assert.equal(r.estado.charla.at(-1)!.texto, 'Sin conexión.')
  assert.equal(r.estado.tuTurno, true)
  r.terminar()
})

test('quien vuelve con lo que pediste levanta la mano, sin hablar', async () => {
  const v = vozFalsa()
  const r = armar(v)
  void r.empezar(); await vuelta()
  v.acaba(); await vuelta()
  r.poner([informes[0], { ...informes[1], novedad: 'Ya terminé de mirar afuera.' }]); await vuelta()
  assert.deepEqual(r.estado.manos, ['investiga'])
  assert.equal(v.dicho.length, 1)
  r.terminar()
  assert.equal(saludo([{ ...informes[0], dato: { titulo: '', avance: { van: 1, de: 3 } } }, { ...informes[1], novedad: 'x' }], undefined, new Date(2026, 0, 5, 20)), 'Buenas noches. Hoy van 1 de 3 videos. Tadeo tiene algo para ti, cuando quieras. ¿Por dónde empezamos?')
})

test('saben a quién le hablas, aunque el oído escriba mal su nombre', () => {
  assert.deepEqual(['Tadeo, ¿qué hay?', 'avril cómo vamos', 'Y tú, Ximena', 'Preséntense, por favor', 'que cada uno me diga lo suyo', '¿Cómo va el video?', 'dile a Leo que Noa espere'].map(aQuien), ['investiga', 'coordina', 'publica', 'todos', 'todos', undefined, 'mide'])
  for (const t of ['Sigue', 'dale, continúa', 'te escucho']) assert.equal(pideSeguir(t), true, t)
  for (const t of ['sigue la historia del cuaderno en una parte dos con la abuela', '¿sigue en pie?']) assert.equal(pideSeguir(t) && t.length > 40, false, t)
  for (const t of ['Para', 'ya, silencio', 'espera un momento']) assert.equal(pideSilencio(t), true, t)
  assert.equal(pideSilencio('para qué sirve el piloto'), false)
})

test('se despide con lo que diría cualquiera, no con una petición', () => {
  for (const t of ['No, gracias.', 'Eso es todo', 'chau, hasta mañana', 'Nada más', 'Chau']) assert.equal(esDespedida(t), true, t)
  for (const t of ['No me gusta, cambia el gancho', '¿Cuántas vistas van?', 'Quiero otro video de Navidad', 'Gracias, y cómo va el de mañana', 'Listo', 'Gracias', '']) assert.equal(esDespedida(t), false, t)
})

test('el código de la reunión cambia cada día y parece el de una llamada', () => {
  assert.match(codigoDeReunion('2026-12-24'), /^[a-z]{3}-[a-z]{3}-[a-z]{3}$/)
  assert.equal(codigoDeReunion('2026-12-24'), codigoDeReunion('2026-12-24'))
  assert.notEqual(codigoDeReunion('2026-12-24'), codigoDeReunion('2026-12-25'))
})

test('los subtítulos cubren todo lo dicho', () => {
  const s = subtitulos('Hoy llevamos 2 de 3 videos y hay uno en marcha. Necesitamos una cosa de ti.')
  assert.ok(s.every((x) => x.texto.length <= 38))
  assert.equal(s.at(-1)!.hasta, 1)
})
