import assert from 'node:assert/strict'
import test from 'node:test'
import { valido } from './modelos.ts'
import { programaDe, proveedorDe } from './providers.ts'

test('proveedorDe: el prefijo dice el agente; sin prefijo, o con uno que no es de un agente, es Claude', () => {
  assert.equal(proveedorDe('claude-opus-5-5'), 'claude')
  assert.equal(proveedorDe('codex:gpt-6.1-terra'), 'codex')
  assert.equal(proveedorDe('deepseek:deepseek-flash'), 'deepseek')
  // Los modelos de Pi llevan su proveedor y pueden llevar `/` y `:` dentro.
  assert.equal(proveedorDe('pi:openrouter/deepseek/deepseek-v4-flash:free'), 'pi')
  // Los de omp, con el proveedor y el modelo (`proveedor/modelo`, que puede llevar más `/`).
  assert.equal(proveedorDe('omp:opencode-go/deepseek-v4-flash'), 'omp')
  // Los de OpenRouter también: el prefijo es solo lo de antes del primer `:`.
  assert.equal(proveedorDe('openrouter:thinkingmachines/inkling-2-small:free'), 'openrouter')
  assert.equal(proveedorDe('freellmapi:auto:coding'), 'freellmapi')
  // Los de Ollama llevan su etiqueta tras otro `:`.
  assert.equal(proveedorDe('ollama:llama3.2:1b'), 'ollama')
  assert.equal(proveedorDe('otro:modelo'), 'claude')
})

test('DeepSeek, OpenRouter, FreeLLMAPI y Ollama corren en Claude Code', () => {
  assert.equal(programaDe('deepseek'), 'claude')
  assert.equal(programaDe('openrouter'), 'claude')
  assert.equal(programaDe('freellmapi'), 'claude')
  assert.equal(programaDe('ollama'), 'claude')
  assert.equal(programaDe('grok'), 'grok')
})

test('quien pidió un Opus de antes va con el Opus que haya, no con otro agente', () => {
  const m = (id: string) => ({ id, label: id, efforts: ['medium', 'high'], defaultEffort: 'high' })
  const hay = [m('codex:gpt-6.1-terra'), m('claude-opus-5-6'), m('claude-sonnet-5-6')]
  assert.equal(valido(hay, { model: 'claude-opus-5-5[1m]', effort: 'medium' })?.model, 'claude-opus-5-6')
  assert.equal(valido(hay, { model: 'claude-opus-5-6' })?.model, 'claude-opus-5-6')
  assert.equal(valido([m('claude-opus-5-5')], { model: 'claude-opus-5-6' })?.model, 'claude-opus-5-5')
  assert.equal(valido(hay, { model: 'claude-haiku-5-5' }), undefined)
})
