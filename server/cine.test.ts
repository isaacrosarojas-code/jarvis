import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pasoDeCine } from './requisitos.ts'

test('la descarga del motor de video dice cuánto lleva', () => {
  assert.equal(pasoDeCine('@progreso {"hecho": 3400000000, "total": 11800000000, "que": "ltx.safetensors"}'), 'Bajando 3,4 de 11,8 GB')
  assert.equal(pasoDeCine('@progreso {"que": "Preparando los programas"}'), 'Preparando los programas')
  assert.equal(pasoDeCine('Se cortó la descarga'), undefined)
})

const PYTHON = process.platform === 'win32' ? 'python' : 'python3'
const hay = spawnSync(PYTHON, ['--version']).status === 0
const revisa = (cambia: (c: { planos: { id: string; habla?: boolean; dice?: { texto: string }; pasa?: string }[] }) => void) => {
  const carpeta = mkdtempSync(join(tmpdir(), 'serie-'))
  copyFileSync('skills/serie-pelicula/ejemplo/capitulo.json', join(carpeta, 'capitulo.json'))
  const c = JSON.parse(readFileSync(join(carpeta, 'capitulo.json'), 'utf8'))
  cambia(c)
  writeFileSync(join(carpeta, 'capitulo.json'), JSON.stringify(c))
  const r = spawnSync(PYTHON, ['-B', '-X', 'utf8', join(process.cwd(), 'skills/serie-pelicula/scripts/hacer.py'), '--revisa'], { cwd: carpeta, encoding: 'utf8' })
  return { bien: r.status === 0, dice: r.stdout + r.stderr }
}

test('un capítulo actuado pasa, y uno narrado no', { skip: !hay }, () => {
  const bien = revisa(() => {})
  assert.ok(bien.bien, bien.dice)
  const narrado = revisa((c) => c.planos.forEach((p) => delete p.habla))
  assert.ok(!narrado.bien)
  assert.match(narrado.dice, /parece una narración/)
  const largo = revisa((c) => void (c.planos[2].dice!.texto = 'palabra '.repeat(30).trim()))
  assert.match(largo.dice, /30 palabras seguidas/)
})
