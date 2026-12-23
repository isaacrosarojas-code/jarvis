import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cuandoEs, leerFecha, leerPedido, siguiente, tareasDelResumen } from './seguimiento.ts'

/** Miércoles 23 de diciembre de 2026, 10:00, en la hora de esta computadora. */
const AHORA = new Date(2026, 11, 23, 10, 0).getTime()
const el = (mes: number, dia: number, h: number, m = 0, a = 2026) => new Date(a, mes - 1, dia, h, m).getTime()

test('seguimiento: lee el día y la hora como se dicen', () => {
  const casos: [string, number, string][] = [
    ['el viernes a las 9 renovar el dominio', el(12, 25, 9), 'Renovar el dominio'],
    ['renovar el dominio mañana a las 9 de la mañana', el(12, 24, 9), 'Renovar el dominio'],
    ['en media hora sacar la ropa', AHORA + 30 * 60_000, 'Sacar la ropa'],
    ['en 20 minutos llamar a Rosa', AHORA + 20 * 60_000, 'Llamar a Rosa'],
    ['llamar al banco en dos horas', AHORA + 120 * 60_000, 'Llamar al banco'],
    ['a las 6 apagar los anuncios', el(12, 23, 18), 'Apagar los anuncios'],
    ['a las 9 revisar ventas', el(12, 23, 21), 'Revisar ventas'],
    ['mañana a las tres y media reunión con el proveedor', el(12, 24, 15, 30), 'Reunión con el proveedor'],
    ['pasado mañana por la tarde grabar', el(12, 25, 15), 'Grabar'],
    ['el 28 de diciembre pagar el hosting', el(12, 28, 9), 'Pagar el hosting'],
    ['el 5 de enero a las 11:15 cita con el contador', el(1, 5, 11, 15, 2027), 'Cita con el contador'],
    ['el 5 pagar la luz', el(1, 5, 9, 0, 2027), 'Pagar la luz'],
    ['esta noche subir el respaldo', el(12, 23, 20), 'Subir el respaldo'],
    ['al mediodía almorzar con mi mamá', el(12, 23, 12), 'Almorzar con mi mamá'],
    ['mañana comprar pan', el(12, 24, 9), 'Comprar pan']
  ]
  for (const [texto, cuando, resto] of casos) {
    const f = leerFecha(texto, AHORA)
    assert.equal(new Date(f.cuando!).toString(), new Date(cuando).toString(), texto)
    assert.equal(f.resto, resto, texto)
    assert.equal(f.repite, undefined, texto)
  }
})

test('seguimiento: sin fecha, solo a la lista; con «todos los…», se repite', () => {
  assert.deepEqual(leerFecha('comprar 2 cables', AHORA), { resto: 'Comprar 2 cables' })
  assert.deepEqual(leerFecha('todos los lunes a las 8 revisar anuncios', AHORA), { cuando: el(12, 28, 8), repite: 'semana', resto: 'Revisar anuncios' })
  assert.deepEqual(leerFecha('todos los días a las 7 de la mañana tomar agua', AHORA), { cuando: el(12, 24, 7), repite: 'dia', resto: 'Tomar agua' })
  assert.deepEqual(leerFecha('de lunes a viernes a las 9:00 mirar el correo', AHORA), { cuando: el(12, 24, 9), repite: 'laborables', resto: 'Mirar el correo' })
})

test('seguimiento: la vez que sigue no se queda atrás ni salta de mes', () => {
  assert.equal(siguiente(el(12, 20, 9), 'dia', AHORA), el(12, 24, 9))
  assert.equal(siguiente(el(12, 25, 9), 'laborables', el(12, 25, 9)), el(12, 28, 9))
  assert.equal(siguiente(el(1, 31, 9), 'mes', el(1, 31, 9)), el(2, 28, 9))
})

test('seguimiento: entiende el pedido, y lo que no es suyo se lo deja a la IA', () => {
  const p = leerPedido('Oye Jarvis, recuérdame el viernes a las 9 que tengo que renovar el dominio', AHORA)
  assert.deepEqual(p, { pide: 'apuntar', pendiente: { cuando: el(12, 25, 9), resto: 'Renovar el dominio' } })
  assert.equal(leerPedido('anota un pendiente: comprar cables', AHORA)?.pide, 'apuntar')
  assert.equal(leerPedido('avísame en 10 minutos', AHORA), null, 'sin decir qué, lo pregunta la IA')
  assert.equal(leerPedido('¿Qué pendientes tengo?', AHORA)?.pide, 'lista')
  assert.equal(leerPedido('qué tengo pendiente hoy', AHORA)?.pide, 'lista')
  assert.deepEqual(leerPedido('ya hice renovar el dominio', AHORA), { pide: 'hecho', cual: 'renovar el dominio' })
  for (const t of ['avísame si responden el correo', 'avísame cuando termine el video', 'hazme un video', 'qué hora es', 'recuerdas mi nombre']) assert.equal(leerPedido(t, AHORA), null, t)
})

test('seguimiento: dice el día como una persona', () => {
  assert.equal(cuandoEs(el(12, 23, 18), AHORA), 'hoy a las 18:00')
  assert.equal(cuandoEs(el(12, 24, 1), AHORA), 'mañana a la 1:00')
  assert.equal(cuandoEs(el(12, 25, 9), AHORA), 'el viernes 25 a las 9:00')
  assert.equal(cuandoEs(el(1, 5, 9, 0, 2027), AHORA), 'el 5 de enero a las 9:00')
})

test('seguimiento: las tareas salen del resumen de la reunión', () => {
  const r = '## Acuerdos\n- Precio por grupo\n## Tareas (quién, qué y para cuándo)\n- **Isaac**: enviar la propuesta el viernes\n1. Rosa: probar la app\n- Ninguna más\n## Siguiente paso\n- Llamar'
  assert.deepEqual(tareasDelResumen(r), ['Isaac: enviar la propuesta el viernes', 'Rosa: probar la app'])
  assert.deepEqual(tareasDelResumen('## Resumen\nNada'), [])
})
