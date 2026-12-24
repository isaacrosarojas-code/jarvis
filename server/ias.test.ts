import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Model } from '../shared/types.ts'
import { caidaDe, finDelLimite, ias } from './ias.ts'
import { soloRespuesta } from './redactar.ts'
// @ts-expect-error: el puente de voz es JavaScript, sin tipos.
import { caida } from '../asistente/bridge/otra-ia.mjs'

const m = (id: string, efforts = ['low', 'medium', 'high']): Model => ({ id, label: id, efforts, defaultEffort: 'high' })
const MODELOS = [m('claude-opus-5-5'), m('codex:gpt-6.1-terra'), m('ollama:qwen3:8b', [])]

const AVISOS: [string, string | undefined][] = [
  ["Claude Code can't use your Claude subscription, usually because a payment is past due · Pay or renew at https://claude.ai/settings/billing", 'pago'],
  ["You've hit your weekly limit · resets 7pm (America/Lima)", 'limite'],
  ['Llegaste al límite de tu plan de ChatGPT. Escríbelo tú, o vuelve a intentarlo cuando se reinicie.', 'limite'],
  ['Authentication error · This may be a temporary network issue, please try again', 'sesion'],
  ['Login expired · Please run /login', 'sesion'],
  ['Conecta tu cuenta de ChatGPT en Opciones → Agentes de IA → Codex.', 'sesion'],
  ['El servidor se cerró a mitad del turno.', undefined],
  ['', undefined]
]

test('reconoce límite, sesión y pago, igual en el servidor y en la voz', () => {
  for (const [texto, motivo] of AVISOS) {
    assert.equal(caidaDe(texto), motivo, texto)
    assert.equal(caida(texto) ?? undefined, motivo, texto)
  }
  // Una respuesta larga que cita esas palabras no es una caída.
  assert.equal(caida(`${'Te explico cómo funciona. '.repeat(30)} usage limit`), null)
})

test('sigue la preferida mientras puede; caída, la siguiente conectada; al pasar la hora, vuelve', () => {
  let t = 1000
  const i = ias({ conectada: (p) => p !== 'ollama', ahora: () => t })
  const deSiempre = { model: 'claude-opus-5-5', effort: 'high' }
  assert.deepEqual(i.elegir(MODELOS, deSiempre), deSiempre)
  i.cayo('claude', 5000, 'pago')
  assert.deepEqual(i.elegir(MODELOS, deSiempre), { model: 'codex:gpt-6.1-terra', effort: 'medium' })
  assert.equal(i.caida('claude'), 'pago')
  assert.equal(i.hay(MODELOS), true)
  i.cayo('codex', 4000, 'limite')
  assert.equal(i.hay(MODELOS), false, 'Ollama no está conectado')
  assert.equal(i.caidas().length, 2)
  t = 6000
  assert.deepEqual(i.elegir(MODELOS, deSiempre), deSiempre)
})

test('«sirve» la devuelve antes de tiempo, y `sin` la salta', () => {
  const i = ias({ conectada: () => true, ahora: () => 0 })
  i.cayo('claude', 9999, 'limite')
  i.sirve('claude')
  assert.equal(i.elegir(MODELOS)?.model, 'claude-opus-5-5')
  assert.equal(i.elegir(MODELOS, undefined, ['claude'])?.model, 'codex:gpt-6.1-terra')
})

test('el fin del límite sale de la hora que dice', () => {
  assert.equal(finDelLimite('usage limit reached', 0), 3600_000)
  assert.equal(finDelLimite('otra cosa', 0), undefined)
})

test('la respuesta suelta se lee con o sin JSON', () => {
  assert.equal(soloRespuesta('{"respuesta":" Hola. "}'), 'Hola.')
  assert.equal(soloRespuesta('Hola.'), 'Hola.')
})
