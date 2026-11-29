import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { esProgramaAntiguo, guardarPrograma, quitarArranque } from './jarvis-antiguo.ts'

function viejo() {
  const d = mkdtempSync(join(tmpdir(), 'jarvis-viejo-'))
  mkdirSync(join(d, 'src'), { recursive: true })
  mkdirSync(join(d, 'cerebro'), { recursive: true })
  mkdirSync(join(d, 'scripts'), { recursive: true })
  writeFileSync(join(d, 'package.json'), JSON.stringify({ name: 'jarvis', scripts: { bridge: 'node bridge/server.mjs' } }))
  writeFileSync(join(d, 'REINICIAR.bat'), '@echo off')
  writeFileSync(join(d, 'scripts', 'vigilante.ps1'), '#')
  writeFileSync(join(d, 'scripts', 'tiktok.py'), '#')
  writeFileSync(join(d, 'cerebro', 'memoria.md'), 'lo mío')
  writeFileSync(join(d, 'permisos.json'), '{}')
  return d
}

test('reconoce el programa del JARVIS de antes, no una carpeta de datos', () => {
  const d = viejo()
  assert.equal(esProgramaAntiguo(d), true)
  assert.equal(esProgramaAntiguo(mkdtempSync(join(tmpdir(), 'datos-'))), false)
})

test('guarda su programa en _jarvis_antiguo y deja los datos donde están', () => {
  const d = viejo()
  const movidos = guardarPrograma(d)
  assert.ok(movidos.includes('src') && movidos.includes('package.json') && movidos.includes('REINICIAR.bat'))
  assert.ok(existsSync(join(d, '_jarvis_antiguo', 'src')))
  assert.ok(existsSync(join(d, '_jarvis_antiguo', 'scripts', 'vigilante.ps1')))
  assert.ok(existsSync(join(d, '_jarvis_antiguo', 'LEEME.txt')))
  assert.equal(readFileSync(join(d, 'cerebro', 'memoria.md'), 'utf8'), 'lo mío')
  assert.ok(existsSync(join(d, 'permisos.json')))
  assert.ok(existsSync(join(d, 'scripts', 'tiktok.py')), 'los scripts propios se quedan')
  assert.equal(esProgramaAntiguo(d), false, 'la segunda vez ya no hay nada que mover')
  assert.deepEqual(guardarPrograma(d), [])
})

test('quita solo los arranques que levantan el JARVIS de antes', { skip: process.platform === 'win32' || process.platform === 'darwin' }, () => {
  const casa = mkdtempSync(join(tmpdir(), 'casa-'))
  const auto = join(casa, '.config', 'autostart')
  mkdirSync(auto, { recursive: true })
  writeFileSync(join(auto, 'jarvis-viejo.desktop'), '[Desktop Entry]\nExec=sh -c "cd ~/jarvis && npm start"\n')
  writeFileSync(join(auto, 'jarvis2.desktop'), '[Desktop Entry]\nExec=/opt/JARVIS/JARVIS.AppImage\n')
  writeFileSync(join(auto, 'otro.desktop'), '[Desktop Entry]\nExec=npm start\n')
  const quitados = quitarArranque(casa)
  assert.equal(quitados.length, 1)
  assert.ok(!existsSync(join(auto, 'jarvis-viejo.desktop')))
  assert.ok(existsSync(join(auto, 'jarvis2.desktop')))
  assert.ok(existsSync(join(auto, 'otro.desktop')))
})
