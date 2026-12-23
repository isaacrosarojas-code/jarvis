import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { seguimiento } from './seguimiento.ts'

const montar = (t: TestContext) => {
  const dir = mkdtempSync(join(tmpdir(), 'seguimiento-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const reloj = { t: new Date(2026, 11, 23, 10, 0).getTime() }
  return { s: seguimiento({ dir, ahora: () => reloj.t }), reloj, otra: () => seguimiento({ dir, ahora: () => reloj.t }) }
}
const MIN = 60_000

test('seguimiento: por voz apunta, avisa a su hora una sola vez y se da por hecho', (t) => {
  const { s, reloj, otra } = montar(t)
  assert.equal(s.decir('recuérdame a las 11 llamar al proveedor'), 'Listo. Te aviso hoy a las 11:00: Llamar al proveedor.')
  assert.deepEqual(s.avisos(), [])
  reloj.t += 61 * MIN
  // Sobrevive a cerrar JARVIS.
  const [a] = otra().avisos()
  assert.equal(a.frase, 'Te recuerdo: Llamar al proveedor.')
  s.avisado(a.id)
  assert.deepEqual(s.avisos(), [])
  assert.equal(s.decir('qué pendientes tengo'), 'Tienes un pendiente. Llamar al proveedor, hoy a las 11:00.')
  assert.equal(s.decir('ya hice llamar al proveedor'), 'Hecho: Llamar al proveedor.')
  assert.equal(s.decir('qué pendientes tengo'), 'No tienes nada pendiente.')
})

test('seguimiento: con la computadora apagada a esa hora, lo dice al volver', (t) => {
  const { s, reloj } = montar(t)
  s.apuntar('en 20 minutos sacar la ropa', 'mano')
  reloj.t += 24 * 60 * MIN
  assert.equal(s.avisos()[0].frase, 'Se te pasó un recordatorio, era ayer a las 10:20: Sacar la ropa.')
  s.cambiar(s.leer()[0].id, { posponer: 30 })
  assert.deepEqual(s.avisos(), [])
  reloj.t += 31 * MIN
  assert.equal(s.avisos().length, 1)
})

test('seguimiento: lo que se repite pasa a su siguiente vez', (t) => {
  const { s, reloj } = montar(t)
  assert.equal(s.decir('recuérdame todos los días a las 11 de la mañana tomar agua'), 'Listo. Te aviso todos los días, desde hoy a las 11:00: Tomar agua.')
  reloj.t += 70 * MIN
  s.avisado(s.avisos()[0].id)
  assert.equal(new Date(s.leer()[0].cuando!).getDate(), 24)
  assert.equal(s.leer()[0].hecho, undefined)
})

test('seguimiento: las tareas de una reunión entran solas y no se repiten; lo que no entiende es de la IA', (t) => {
  const { s } = montar(t)
  const resumen = '## Tareas\n- Enviar la propuesta mañana a las 10 de la mañana\n- Probar la app\n## Siguiente paso\n- Llamar'
  assert.equal(s.deReunion(resumen, 'Reunión del 23'), 2)
  s.deReunion(resumen, 'Reunión del 23')
  assert.deepEqual(s.leer().map((p) => [p.texto, p.origen, p.cuando !== undefined]), [['Enviar la propuesta', 'reunion', true], ['Probar la app', 'reunion', false]])
  assert.equal(s.decir('avísame si responden el correo'), null)
  assert.equal(s.decir('ya hice la torta'), null)
})
