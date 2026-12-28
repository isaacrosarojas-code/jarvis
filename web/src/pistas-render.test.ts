import assert from 'node:assert/strict'
import test from 'node:test'
import { pistasDeRender } from './pistas-render'

test('un MP4 terminado ocupa toda su duración y su onda usa el audio del mismo archivo', () => {
  const resultado = pistasDeRender({ ruta: 'out/anuncio.mp4', t: 123 }, 20)
  assert.equal(resultado.escenas.length, 1)
  assert.equal(resultado.escenas[0].hasta, 20)
  assert.deepEqual(resultado.pistas, [{ ruta: 'out/anuncio.mp4', t: 123, desde: 0, hasta: 20, recorte: 0 }])
  assert.notDeepEqual(pistasDeRender({ ruta: 'out/otro.mp4', t: 456 }, 10), resultado)
})

test('sin archivo o sin metadatos todavía no se inventa una duración', () => {
  for (const duracion of [0, -1, NaN, Infinity]) assert.deepEqual(pistasDeRender({ ruta: 'out/video.mp4', t: 0 }, duracion), { escenas: [], pistas: [], delPlan: false })
  assert.deepEqual(pistasDeRender(undefined, 20), { escenas: [], pistas: [], delPlan: false })
})

test('las escenas del plan se ven solo si duran lo mismo que el video', () => {
  const escenas = [{ nombre: 'Mi abuela', desde: 0, hasta: 9 }, { nombre: '', desde: 9, hasta: 20, quieta: true as const }]
  const { escenas: vistas, delPlan } = pistasDeRender({ ruta: 'out/novela.mp4', t: 1, escenas }, 20.4)
  assert.equal(delPlan, true)
  assert.deepEqual(vistas.map((e) => [e.marca, e.nombre, e.desde, e.hasta]), [['1', 'Mi abuela', 0, 9], ['2', 'Escena 2', 9, 20]])
  // El guion ya cambió y el video es el de antes: no se le ponen escenas que no son suyas.
  assert.equal(pistasDeRender({ ruta: 'out/novela.mp4', t: 1, escenas }, 34).escenas.length, 1)
})
