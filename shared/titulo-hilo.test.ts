import assert from 'node:assert/strict'
import test from 'node:test'
import { nombreDeHilo, nombreDeVideo } from './titulo-hilo.ts'

test('de un hilo del piloto se ve de qué trata, no que es del piloto', () => {
  const casos: [string, string][] = [
    ['Piloto automático · El cuento que cuenta otro · Kachin-Go (kachin-go.com), mi pl', 'El cuento que cuenta otro'],
    ['Piloto · La regla prohibida · parte 2 · Kachin-Go (kachin-go.com), mi plataforma', 'La regla prohibida, parte 2'],
    ['Piloto automático · Lo que nadie te dice · De la idea a la primera venta el mism', 'De la idea a la primera venta el mism'],
    ['Piloto automático · ¿Por qué tu cliente se va sin pagar?', '¿Por qué tu cliente se va sin pagar?'],
    ['Edición de video según referencia', 'Edición de video según referencia']
  ]
  for (const [titulo, nombre] of casos) assert.equal(nombreDeHilo(titulo), nombre)
})

test('el nombre del video sale de su momentos.json, sin las mayúsculas de la portada', () => {
  assert.equal(nombreDeVideo({ titulo: 'La señora que recoge ideas', portada: '¡ESA IDEA ERA MÍA!' }), 'La señora que recoge ideas')
  assert.equal(nombreDeVideo({ gancho: 'LA OTRA CAMPANA|PARTE 2', tema: 'x' }), 'La otra campana parte 2')
  assert.equal(nombreDeVideo({ portada: '¡UN MES SIN SALIR!' }), '¡Un mes sin salir!')
  assert.equal(nombreDeVideo({ gancho: 'a'.repeat(120), tema: 'Carritos recuperados' }), 'Carritos recuperados')
  assert.equal(nombreDeVideo(null), undefined)
})
