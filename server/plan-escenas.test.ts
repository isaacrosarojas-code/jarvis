import assert from 'node:assert/strict'
import test from 'node:test'
import { escenasDe } from './plan-escenas.ts'

test('lee las escenas de cada estilo, se llame como se llame su lista', () => {
  assert.deepEqual(escenasDe([{ dice: ['nico: Mi abuela se va a la *playa*'], inicio: 0, dura: 9, video: 'C:\\x\\clips\\esc-01.mp4' }, { dice: ['tomasa: Adiós'], inicio: 9, dura: 4, video: 'C:\\x\\revision\\quieta-02.mp4' }]), [
    { nombre: 'Mi abuela se va a la playa', desde: 0, hasta: 9 },
    { nombre: 'Adiós', desde: 9, hasta: 13, quieta: true }
  ])
  assert.deepEqual(escenasDe({ tomas: [{ lugar: 'plaza', t: 0, dura: 2 }, { lugar: 'plaza', rotulo: '¿LA OTRA?', t: 2, dura: 1 }] }).map((e) => e.nombre), ['plaza', '¿LA OTRA?'])
  assert.deepEqual(escenasDe({ escenas: [{ plano: 'clip', quien: 'Lu', dice: '¿Un día?', desde: 0, dura: 6 }] }), [{ nombre: '¿Un día?', desde: 0, hasta: 6 }])
  assert.deepEqual(escenasDe({ planos: [{ desde: 0, dura: 3.5 }] }), [{ nombre: '', desde: 0, hasta: 3.5 }])
})

test('sin tiempos, vacío o con otra forma, ninguna', () => {
  for (const p of [null, {}, [], { escenas: [{ dice: 'hola' }] }, { escenas: [{ desde: 0, dura: 2 }, { desde: 2 }] }, 'x']) assert.deepEqual(escenasDe(p), [])
})
