import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { limpiarSugerencia, productos, promptReunion } from './reunion.mjs'

test('«NADA» o vacío no se dice; lo demás se limpia de markdown', () => {
  assert.equal(limpiarSugerencia('NADA'), '')
  assert.equal(limpiarSugerencia('  nada.'), '')
  assert.equal(limpiarSugerencia(''), '')
  assert.equal(limpiarSugerencia('**Claro**, te lo envío ahora.'), 'Claro, te lo envío ahora.')
  // Lo que dijo en una llamada el 9 de diciembre: explicó por qué se callaba y lo dijo en voz alta.
  assert.equal(limpiarSugerencia('Isaac, en la llamada alguien pidió que te desplaces al final; no hay una pregunta, así que me quedo en silencio. NADA'), '')
  assert.equal(limpiarSugerencia('No hay nada que responder.\nNADA'), '')
  // «nada» como palabra de todos los días sí se dice.
  assert.equal(limpiarSugerencia('No te preocupes, no pasa nada.'), 'No te preocupes, no pasa nada.')
})

test('el prompt lleva las reglas que no se apagan y la ficha del producto', () => {
  const p = promptReunion({ nombre: 'Ana', ficha: 'Pack de 50 plantillas, US$ 9,99', notas: 'oferta hasta el domingo', objetivo: 'cerrar la venta' })
  assert.match(p, /Eres una IA/)
  assert.match(p, /Nunca inventes precios/)
  assert.match(p, /Pack de 50 plantillas/)
  assert.match(p, /oferta hasta el domingo/)
  assert.match(p, /cerrar la venta/)
  assert.match(promptReunion({ nombre: '', ficha: '', notas: '', objetivo: '' }), /no hay ficha/)
})

test('las fichas del cerebro se listan con su título, sin la plantilla', () => {
  const cerebro = mkdtempSync(join(tmpdir(), 'reunion-'))
  mkdirSync(join(cerebro, 'productos'))
  writeFileSync(join(cerebro, 'productos', 'velas.md'), '# FICHA DE PRODUCTO: Arte en velas\n- precio')
  writeFileSync(join(cerebro, 'productos', '_PLANTILLA.md'), '# plantilla')
  assert.deepEqual(productos(cerebro), [{ id: 'velas.md', nombre: 'Arte en velas' }])
  assert.deepEqual(productos(join(cerebro, 'no-existe')), [])
})

test('la fila de prospecto del resumen va a la lista de ventas, y sin prospecto no se anota nada', async () => {
  const { anotarProspecto } = await import('./reunion.mjs')
  const { mkdtempSync, readFileSync, existsSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const cerebro = mkdtempSync(join(tmpdir(), 'cerebro-'))
  const resumen = '## Resumen\nTodo bien.\n## Fila para la lista de prospectos\n| 7-dic | Rosa | Meet | Pack velas | vender en Navidad | precio | propuesta | enviar enlace el 8-dic |\n'
  assert.equal(anotarProspecto(cerebro, resumen), '| 7-dic | Rosa | Meet | Pack velas | vender en Navidad | precio | propuesta | enviar enlace el 8-dic |')
  const lista = readFileSync(join(cerebro, 'ventas', 'prospectos.md'), 'utf8')
  assert.match(lista, /\| fecha \| nombre \|/)
  assert.match(lista, /Rosa/)
  const otro = mkdtempSync(join(tmpdir(), 'cerebro-'))
  assert.equal(anotarProspecto(otro, '## Fila para la lista de prospectos\n(sin prospecto)'), '')
  assert.equal(existsSync(join(otro, 'ventas', 'prospectos.md')), false)
})
