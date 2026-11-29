import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { jarvisDeAntes } from './asistente.ts'

test('encuentra la carpeta del JARVIS de antes solo si tiene su cerebro y sus permisos', () => {
  const casa = mkdtempSync(join(tmpdir(), 'casa-'))
  assert.equal(jarvisDeAntes(casa), '')
  const c = join(casa, 'Documents', 'jarvis')
  mkdirSync(join(c, 'cerebro'), { recursive: true })
  assert.equal(jarvisDeAntes(casa), '', 'una carpeta jarvis cualquiera no cuenta')
  writeFileSync(join(c, 'permisos.json'), '{}')
  assert.equal(jarvisDeAntes(casa), c)
})

test('también la busca en Documentos y dentro de OneDrive', () => {
  const casa = mkdtempSync(join(tmpdir(), 'casa-'))
  const c = join(casa, 'OneDrive', 'Documentos', 'jarvis')
  mkdirSync(join(c, 'cerebro'), { recursive: true })
  writeFileSync(join(c, 'modo.json'), '{}')
  assert.equal(jarvisDeAntes(casa), c)
})

test('la reconoce con sus archivos dentro de cerebro/, como la deja el JARVIS de antes', () => {
  const casa = mkdtempSync(join(tmpdir(), 'casa-'))
  const c = join(casa, 'Documents', 'jarvis')
  mkdirSync(join(c, 'cerebro'), { recursive: true })
  writeFileSync(join(c, 'cerebro', 'permisos.json'), '{}')
  assert.equal(jarvisDeAntes(casa), c)
})
