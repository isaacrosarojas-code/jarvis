import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buscarNombre } from './nombre-oido.ts'

const dice = (t: string) => buscarNombre(t) !== null
const resto = (t: string) => { const m = buscarNombre(t)!; return t.slice(m.index + m[0].length).replace(/^[\s,.:;!?¡¿-]+/, '') }

test('lo despiertan las formas en que el oído escribe su nombre', () => {
  for (const t of ['Oye Jarvis', 'Oye Yaris, ¿puedes escucharme?', '¡Garuis!', 'Oye Yarbis, ¿puedes escucharme?', 'Oye, Yervis, ¿puedes escucharme?', 'hey Travis', 'Llarvis abre Chrome', 'Charbis', 'Jarviz', '¡Galvest!', 'Jalvis, ¿me escuchas?']) {
    assert.ok(dice(t), t)
  }
})

test('no lo despierta la charla de fondo', () => {
  for (const t of ['y nos vemos en el próximo vídeo.', 'primero voy a terminar este de WhatsApp.', 'se dijo que jugaban a las escondidas', 'el jardín de mi casa', 'oye mira esto', "Jarvis's job", 'vamos a París mañana', 'Javier ya llegó']) {
    assert.ok(!dice(t), t)
  }
})

test('lo que va después del nombre mal escrito es la orden', () => {
  assert.equal(resto('Oye Yaris, abre Chrome'), 'abre Chrome')
  assert.equal(resto('Garuis, ¿qué hora es?'), 'qué hora es?')
})

test('con otro nombre se despierta con ese nombre y no con JARVIS', () => {
  const dice = (t: string, n: string) => buscarNombre(t, n) !== null
  assert.ok(dice('Oye Luna, ¿qué hora es?', 'Luna'))
  assert.ok(dice('Luna abre Chrome', 'Luna'))
  assert.ok(dice('Oye Viernes', 'Viernes'))
  assert.ok(dice('oye bierne, abre el correo', 'Viernes'))
  assert.ok(dice('Oye Max', 'Max'))
  assert.ok(!dice('Oye Jarvis', 'Luna'))
  assert.ok(!dice('la luz de la sala', 'Luna'))
  assert.ok(!dice('el máximo es diez', 'Max'))
  assert.ok(!dice('una lona grande', 'Luna'))
})
