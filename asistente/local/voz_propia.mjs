// Puente Node → voz propia (Chatterbox Multilingual, `voz_propia.py`), en su propio entorno de Python:
// <datos>/voz_propia/venv. Se enciende en Opciones → Asistente → IA local («Voz propia»), que deja
// <datos>/voz_propia/config.json { "activa": true } y la muestra en <datos>/voz_propia/muestra.wav.
// Un solo proceso: el modelo se carga una vez; los pedidos van en fila.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { readFile, mkdir, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { DATOS } from '../datos.mjs'

const CARPETA = join(DATOS, 'voz_propia')
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'voz_propia.py')
const PYTHON = join(CARPETA, 'venv', process.platform === 'win32' ? 'Scripts\\python.exe' : 'bin/python')
let proc = null, buf = '', esperas = [], fila = Promise.resolve()
// Para conversar no se espera a la voz propia: habla cuando ya cargó y hace cada frase más rápido de lo que dura.
const RAPIDA_MS = 600
// Chatterbox ocupa varios GB de memoria (y de la tarjeta de video) mientras está abierto: tras este rato sin decir nada
// se cierra, y la próxima frase lo vuelve a cargar de fondo (mientras, contesta la voz de respaldo).
const QUIETA_MS = 20 * 60_000
let cargada = false, msPorSegundo = null, medidas = 0, fallas = 0, enFila = 0, calentando = null, soltar = null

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
      if (j.listo) { cargada = true; continue }
      esperas.shift()?.(j)
    }
  })
  proc.on('exit', () => { proc = null; cargada = false; for (const e of esperas.splice(0)) e({ ok: false, error: 'la voz propia se cerró' }) })
}

/** Tras `QUIETA_MS` sin frases, cierra el modelo y suelta su memoria. */
function soltarSiQueda() {
  clearTimeout(soltar)
  soltar = setTimeout(() => { if (enFila === 0) proc?.kill() }, QUIETA_MS)
  soltar.unref?.()
}

/** Ya se midió y en esta PC tarda más de lo que dura la frase: para conversar no sirve (contesta la de respaldo). */
const lentaParaConversar = () => medidas >= 3 && msPorSegundo !== null && msPorSegundo > RAPIDA_MS

/** Si Chatterbox está instalado (aunque no sea la voz elegida): para las voces clonadas. */
export const vozPropiaInstalada = () => existsSync(PYTHON)

/** Segundos de audio de un WAV (por su cabecera), para medir qué tan rápido habla la voz propia en esta PC. */
function segundosWav(b) {
  let porSegundo = 0
  for (let i = 12; i + 8 <= b.length;) {
    const id = b.toString('ascii', i, i + 4), n = b.readUInt32LE(i + 4)
    if (id === 'fmt ') porSegundo = b.readUInt32LE(i + 16)
    if (id === 'data') return porSegundo ? Math.min(n, b.length - i - 8) / porSegundo : 0
    i += 8 + n + (n & 1)
  }
  return 0
}

/**
 * Si la voz propia puede contestar en una conversación sin hacer esperar: ya cargó, a lo más una frase en fila (la que
 * se prepara mientras suena la anterior) y la última salió más rápido de lo que dura. Si no, la carga y la mide de fondo
 * (la primera vez baja el modelo): mientras tanto contesta la voz de respaldo y nadie se queda esperando.
 */
export function vozPropiaAlDia(muestra) {
  if (cargada && enFila < 2 && msPorSegundo !== null && msPorSegundo <= RAPIDA_MS) return true
  // Se carga para medirla (hasta tres veces) o, si ya se vio que es rápida, para volver a tenerla tras soltarla.
  const toca = medidas < 3 || (!cargada && !lentaParaConversar())
  if (toca && !calentando && fallas < 3 && existsSync(PYTHON)) {
    calentando = decirConVozPropia('Hola, aquí estoy, listo para ayudarte.', muestra).catch(() => { fallas++ }).finally(() => { calentando = null })
  }
  return false
}

/** Dice `texto` con la voz propia (con `muestra`, la de esa voz clonada): devuelve el WAV. */
export function decirConVozPropia(texto, muestraElegida) {
  enFila++
  const trabajo = fila.then(async () => {
    encender()
    const desde = Date.now(), yaCargada = cargada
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
    try {
      const wav = await readFile(salida)
      const segundos = segundosWav(wav)
      // Solo con el modelo ya cargado: la frase que lo carga (o lo baja) no dice qué tan rápida es.
      if (segundos > 0.3 && yaCargada) { msPorSegundo = Math.round((Date.now() - desde) / segundos); medidas++ }
      return wav
    } finally { unlink(salida).catch(() => {}) }
  })
  fila = trabajo.catch(() => {})
  trabajo.finally(() => { enFila--; soltarSiQueda() }).catch(() => {})
  return trabajo
}

// --- el conversor: lo que dice la voz neural, con el timbre de una clonada (`voz_propia.py --convertir`) ----------------
let conversor = null, cv = '', cvEsperas = [], cvFila = Promise.resolve(), cvReposo = null
/** Sin nada que convertir en este tiempo, se cierra y suelta su memoria. */
const CONVERSOR_OCIOSO_MS = 90_000
function encenderConversor() {
  if (conversor && conversor.exitCode === null) return
  const p = conversor = spawn(PYTHON, [SCRIPT, '--convertir'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, PYTHONIOENCODING: 'utf-8', HF_HOME: join(CARPETA, 'modelos') } })
  cv = ''; cvEsperas = []
  p.stdout.setEncoding('utf8')
  p.stdout.on('data', (d) => {
    cv += d
    let i
    while ((i = cv.indexOf('\n')) >= 0) {
      const linea = cv.slice(0, i).trim(); cv = cv.slice(i + 1)
      let j; try { j = JSON.parse(linea) } catch { continue }
      if (!j.listo) cvEsperas.shift()?.(j)
    }
  })
  const cerro = () => { if (conversor === p) conversor = null; for (const e of cvEsperas.splice(0)) e({ ok: false, error: 'el conversor de voz se cerró' }) }
  p.on('error', cerro); p.on('exit', cerro)
}
/** El audio de la voz neural (`mp3`) dicho con la voz de `muestra`: devuelve el WAV, del mismo largo. */
export function convertirVoz(mp3, muestra) {
  const trabajo = cvFila.then(async () => {
    clearTimeout(cvReposo)
    encenderConversor()
    const dir = join(tmpdir(), 'jarvis-voz-propia'); await mkdir(dir, { recursive: true })
    const id = Date.now(), fuente = join(dir, `neural_${id}.mp3`), salida = join(dir, `dicha_${id}.wav`)
    await writeFile(fuente, mp3)
    try {
      const r = await new Promise((ok, falla) => {
        // Un minuto de voz tarda unos minutos sin tarjeta de video, más lo que tarda en cargar la primera vez.
        const t = setTimeout(() => { conversor?.kill(); falla(new Error('convertir la voz tardó demasiado')) }, 15 * 60e3)
        cvEsperas.push((j) => { clearTimeout(t); ok(j) })
        conversor.stdin.write(JSON.stringify({ fuente, salida, muestra }) + '\n', 'utf8')
      })
      if (!r.ok) throw new Error(r.error || 'no se pudo convertir la voz')
      return await readFile(salida)
    } finally {
      for (const f of [fuente, salida]) unlink(f).catch(() => {})
      cvReposo = setTimeout(() => { if (!cvEsperas.length) conversor?.kill() }, CONVERSOR_OCIOSO_MS)
      cvReposo.unref?.()
    }
  })
  cvFila = trabajo.catch(() => {})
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
