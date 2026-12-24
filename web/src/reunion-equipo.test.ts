import assert from 'node:assert/strict'
import { test } from 'node:test'
import { codigoDeReunion, EQUIPO, type Informe } from '../../shared/oficina.ts'
import { esDespedida, ReunionEquipo, subtitulos, type Linea, type Voz } from './reunion-equipo.ts'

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
const vuelta = async () => { for (let i = 0; i < 30; i++) await Promise.resolve() }
const armar = (v: ReturnType<typeof vozFalsa>, preguntar = async () => ({ agente: 'mide' as const, dice: 'Fueron 420 vistas.' })) =>
  new ReunionEquipo(informes, { voz: v.voz, preguntar, nombre: 'Ana', ahora: new Date(2026, 0, 5, 9), esperar: (ms) => (ms > 40_000 ? new Promise(() => {}) : Promise.resolve()) })

test('la reunión: entran todos, habla cada uno en su turno y al final te preguntan', async () => {
  const v = vozFalsa()
  const r = armar(v)
  void r.empezar()
  await vuelta()
  assert.equal(r.estado.estan.length, EQUIPO.length)
  assert.deepEqual(v.dicho, ['coordina: Buenos días, Ana. Empecemos. Lo de Abril.'])
  v.acaba(); await vuelta()
  assert.equal(r.estado.frente, 'investiga')
  v.acaba(); await vuelta()
  assert.match(v.dicho.at(-1)!, /^coordina: Eso es todo/)
  v.acaba(); await vuelta()
  assert.equal(r.estado.tuTurno, true)
  r.dijiste('No, gracias, eso es todo'); await vuelta()
  assert.match(v.dicho.at(-1)!, /seguimos trabajando/)
  v.acaba(); await vuelta()
  assert.equal(r.estado.fase, 'fin')
})

test('si hablas en medio, quien habla se calla, te contesta el que sabe y siguen donde iban', async () => {
  const v = vozFalsa()
  const r = armar(v)
  void r.empezar(); await vuelta()
  r.teOigo()
  assert.equal(r.estado.suena, false)
  assert.deepEqual(v.hechos, ['pausa'])
  r.dijiste('¿Cuál fue el mejor?'); await vuelta()
  assert.equal(v.dicho.at(-1), 'mide: Fueron 420 vistas.')
  assert.equal(r.estado.frente, 'mide')
  v.acaba(); await vuelta()
  assert.equal(v.hechos.at(-1), 'sigue')
  assert.equal(r.estado.frente, 'coordina')
  assert.deepEqual(r.estado.charla.map((c) => c.de), ['tu', 'mide'])
  r.terminar()
})

test('un ruido no corta la reunión, y colgar la termina en cualquier momento', async () => {
  const v = vozFalsa()
  const r = armar(v)
  void r.empezar(); await vuelta()
  r.teOigo(); r.dijiste(''); await vuelta()
  assert.equal(v.hechos.at(-1), 'sigue')
  assert.equal(r.estado.charla.length, 0)
  r.terminar(); await vuelta()
  assert.equal(r.estado.fase, 'fin')
  assert.equal(v.dicho.length, 1)
})

test('se despide con lo que diría cualquiera, no con una petición', () => {
  for (const t of ['No, gracias.', 'Eso es todo', 'chau, hasta mañana', 'Nada más', 'Listo']) assert.equal(esDespedida(t), true, t)
  for (const t of ['No me gusta, cambia el gancho', '¿Cuántas vistas van?', 'Quiero otro video de Navidad', 'Gracias, y cómo va el de mañana', '']) assert.equal(esDespedida(t), false, t)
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
