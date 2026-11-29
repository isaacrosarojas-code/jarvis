// Puente Node → oído local (faster-whisper). Un solo proceso: el modelo se carga una vez.
import { spawn } from 'node:child_process'
import { writeFile, unlink, mkdir } from 'node:fs/promises'
import { join, dirname, delimiter } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

import { DATOS } from '../datos.mjs'
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'oido_vivo.py')
const CUDA_DLLS = join(DATOS, 'cerebro_local', 'motor')
let proc = null, buf = '', waiters = [], queue = Promise.resolve()

function start() {
  if (proc && proc.exitCode === null) return
  proc = spawn(process.env.STUDIO_PYTHON || 'python', [SCRIPT], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
    env: {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
      // CTranslate2 busca cuBLAS al transcribir, no al crear el modelo.
      // llama.cpp ya incluye esas DLL, así que se reutilizan aquí.
      PATH: `${CUDA_DLLS}${delimiter}${process.env.PATH ?? ''}`,
    },
  })
  buf = ''; waiters = []
  proc.stdout.setEncoding('utf8')
  proc.stdout.on('data', (d) => {
    buf += d
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1)
      let j; try { j = JSON.parse(line) } catch { continue }
      if (j.listo) continue
      waiters.shift()?.(j)
    }
  })
  proc.on('exit', () => { proc = null; for (const w of waiters.splice(0)) w({ text: '', error: 'oído local se cerró' }) })
}

/** Transcribe un audio (bytes). Devuelve el texto. */
export function transcribir(bytes, ext = 'webm') {
  const job = queue.then(async () => {
    start()
    const dir = join(tmpdir(), 'jarvis-oido'); await mkdir(dir, { recursive: true })
    const f = join(dir, `voz_${Date.now()}.${ext}`); await writeFile(f, bytes)
    try {
      const r = await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('oído local tardó demasiado')), 90e3)
        waiters.push((j) => { clearTimeout(t); resolve(j) })
        proc.stdin.write(f + '\n', 'utf8')
      })
      if (r.error && !r.text) throw new Error(r.error)
      return r.text ?? ''
    } finally { unlink(f).catch(() => {}) }
  })
  queue = job.catch(() => {})
  return job
}

/** Carga el modelo por adelantado para que la primera frase no tarde. */
export function precalentar() { try { start() } catch {} }
