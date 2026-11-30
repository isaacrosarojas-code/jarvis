// Puente Node → voz propia (Chatterbox Multilingual, `voz_propia.py`), en su propio entorno de Python:
// <datos>/voz_propia/venv. Se enciende en Opciones → Asistente → IA local («Voz propia»), que deja
// <datos>/voz_propia/config.json { "activa": true } y la muestra en <datos>/voz_propia/muestra.wav.
// Un solo proceso: el modelo se carga una vez; los pedidos van en fila.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { readFile, mkdir, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { DATOS } from '../datos.mjs'

const CARPETA = join(DATOS, 'voz_propia')
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'voz_propia.py')
const PYTHON = join(CARPETA, 'venv', process.platform === 'win32' ? 'Scripts\\python.exe' : 'bin/python')
let proc = null, buf = '', esperas = [], fila = Promise.resolve()

export function vozPropiaLista() {
  try {
    return existsSync(PYTHON) && JSON.parse(readFileSync(join(CARPETA, 'config.json'), 'utf8')).activa === true
  } catch { return false }
}

function encender() {
  if (proc && proc.exitCode === null) return
  proc = spawn(PYTHON, [SCRIPT], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', HF_HOME: join(CARPETA, 'modelos') },
  })
  buf = ''; esperas = []
  proc.stdout.setEncoding('utf8')
  proc.stdout.on('data', (d) => {
    buf += d
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const linea = buf.slice(0, i).trim(); buf = buf.slice(i + 1)
      let j; try { j = JSON.parse(linea) } catch { continue }
      if (j.listo) continue
      esperas.shift()?.(j)
    }
  })
  proc.on('exit', () => { proc = null; for (const e of esperas.splice(0)) e({ ok: false, error: 'la voz propia se cerró' }) })
}

/** Si Chatterbox está instalado (aunque no sea la voz elegida): para las voces clonadas. */
export const vozPropiaInstalada = () => existsSync(PYTHON)

/** Dice `texto` con la voz propia (con `muestra`, la de esa voz clonada): devuelve el WAV. */
export function decirConVozPropia(texto, muestraElegida) {
  const trabajo = fila.then(async () => {
    encender()
    const dir = join(tmpdir(), 'jarvis-voz-propia'); await mkdir(dir, { recursive: true })
    const salida = join(dir, `voz_${Date.now()}.wav`)
    const r = await new Promise((ok, falla) => {
      // La primera vez carga el modelo (y en CPU cada frase tarda unos segundos).
      const t = setTimeout(() => falla(new Error('la voz propia tardó demasiado')), 300e3)
      esperas.push((j) => { clearTimeout(t); ok(j) })
      const muestra = muestraElegida || join(CARPETA, 'muestra.wav')
      proc.stdin.write(JSON.stringify({ texto, salida, ...(existsSync(muestra) ? { muestra } : {}) }) + '\n', 'utf8')
    })
    if (!r.ok) throw new Error(r.error || 'la voz propia falló')
    try { return await readFile(salida) } finally { unlink(salida).catch(() => {}) }
  })
  fila = trabajo.catch(() => {})
  return trabajo
}

function correrPython(args, segundos) {
  return new Promise((ok, mal) => {
    const p = spawn(PYTHON, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PYTHONIOENCODING: 'utf-8', TORCH_HOME: join(CARPETA, 'modelos') } })
    let err = '', out = ''
    p.stdout.on('data', (d) => { out = (out + d).slice(-200_000) })
    p.stderr.on('data', (d) => { err = (err + d).slice(-1500) })
    const t = setTimeout(() => { p.kill(); mal(new Error('tardó demasiado')) }, segundos * 1000)
    p.on('error', (e) => { clearTimeout(t); mal(e) })
    p.on('exit', (c) => { clearTimeout(t); c === 0 ? ok(out) : mal(new Error(err.trim().split('\n').slice(-2).join(' ') || `salió con ${c}`)) })
  })
}

/**
 * Deja solo la voz de `entrada` (sin música, sin ruido) en `salida`, con Demucs en el Python de la voz propia. La primera
 * vez lo instala (unos MB; el modelo baja solo). Si no se puede, lanza: quien llama sigue con el audio tal cual.
 */
export async function aislarVoz(entrada, salida) {
  if (!existsSync(PYTHON)) throw new Error('sin la voz propia instalada')
  try {
    await correrPython([SCRIPT, '--aislar', entrada, salida], 900)
  } catch (e) {
    if (!/demucs|No module named/i.test(String(e?.message))) throw e
    await correrPython(['-m', 'pip', 'install', '--disable-pip-version-check', '-q', 'demucs'], 900)
    await correrPython([SCRIPT, '--aislar', entrada, salida], 900)
  }
}

/**
 * Las voces distintas que hay en `entrada` (ya sin música): deja hablante_1.wav, hablante_2.wav… en `carpeta`, de la que
 * más habla a la que menos, y devuelve [{ archivo, segundos, genero }]. Usa el oído de voces de Chatterbox.
 */
export async function detectarHablantes(entrada, carpeta) {
  if (!existsSync(PYTHON)) throw new Error('sin la voz propia instalada')
  const out = await correrPython([SCRIPT, '--hablantes', entrada, carpeta], 900)
  const linea = String(out).trim().split('\n').filter((l) => l.startsWith('[')).pop()
  return linea ? JSON.parse(linea) : []
}
