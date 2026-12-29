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

test('una escena con tomas: cabe en 10 segundos o se dice', { skip: !hay }, () => {
  type Toma = string | { ve: string; dice: { quien: string; texto: string } }
  const con = (cambia: (t: Toma[]) => void) => revisa((c) => cambia((c.planos.at(-1) as unknown as { tomas: Toma[] }).tomas))
  const mucho = con((t) => void ((t[2] as { dice: { texto: string } }).dice.texto = 'palabra '.repeat(18).trim()))
  assert.match(mucho.dice, /no cabe en 10 segundos/)
  const nadie = con((t) => void ((t[2] as { dice: { quien: string } }).dice.quien = 'nadie'))
  assert.match(nadie.dice, /toma 3: «dice» lleva `quien`/)
})

test('la escena que llega se parte en una frase por trozo, con sus sonidos', { skip: !hay }, () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'escena-'))
  writeFileSync(join(carpeta, 'a.wav'), '')
  const prueba = `
import sys, json; sys.path.insert(0, sys.argv[1])
import escenas; from pathlib import Path
r = Path(sys.argv[2])
p = {"id": "03", "clip": "clips/03.mp4", "golpe": 6, "sonidos": "viento golpe@6x0.5", "tomas": [{"ve": "a", "dice": {"quien": "x", "texto": "Hola, ¿cómo estás?"}}, {"ve": "b", "dice": {"quien": "y", "texto": "Muy bien."}}]}
pal = [["Hola", 1, 1.4], ["cómo", 1.5, 1.8], ["estás", 1.8, 2.4], ["Muy", 5.6, 5.9], ["bien", 5.9, 6.4]]
print(json.dumps(escenas.partir({"personajes": {"x": {}, "y": {}}}, p, r / "a.wav", pal, lambda w, t: w, r, 10.0)))`
  writeFileSync(join(carpeta, 'p.py'), prueba)
  const r = spawnSync(PYTHON, ['-B', '-X', 'utf8', join(carpeta, 'p.py'), join(process.cwd(), 'skills/serie-pelicula/scripts'), carpeta], { encoding: 'utf8' })
  const t = JSON.parse(r.stdout || r.stderr)
  assert.deepEqual(t.map((x: { id: string; desde: number; dura: number; dice: { quien: string }; sonidos: string; golpe?: number }) => [x.id, x.desde, x.dura, x.dice.quien, x.sonidos, x.golpe]), [
    ['03', 0.05, 3.95, 'x', 'viento', undefined],
    ['03-2', 4, 5.95, 'y', 'viento golpe@2.00x0.5', 2],
  ])
})
