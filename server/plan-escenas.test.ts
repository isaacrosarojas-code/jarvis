import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { aMedioAnimar, escenasDe } from './plan-escenas.ts'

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

test('un video con escenas quietas no es el final; al llegar sus clips, sí', () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'plan-'))
  try {
    const video = join(carpeta, 'out', 'novela.mp4')
    assert.equal(aMedioAnimar(video), false)
    mkdirSync(join(carpeta, 'revision'))
    const plan = join(carpeta, 'revision', 'plan.json')
    // La última, la tarjeta de la marca, puede ser una imagen.
    const con = (segundo: string) => JSON.stringify([{ inicio: 0, dura: 5, video: '/x/clips/esc-01.mp4' }, { inicio: 5, dura: 5, video: segundo }, { inicio: 10, dura: 5, video: '/x/revision/quieta-03.mp4' }])
    writeFileSync(plan, con('/x/revision/quieta-02.mp4'))
    assert.equal(aMedioAnimar(video), true)
    writeFileSync(plan, con('/x/clips/esc-02.mp4'))
    utimesSync(plan, new Date(), new Date(Date.now() + 5000))
    assert.equal(aMedioAnimar(video), false)
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
})
