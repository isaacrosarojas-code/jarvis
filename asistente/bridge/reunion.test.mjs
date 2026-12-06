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
