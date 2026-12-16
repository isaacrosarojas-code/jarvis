// Puente Node → oído local (faster-whisper). Un solo proceso: el modelo se carga una vez.
import { spawn } from 'node:child_process'
import { appendFile, writeFile, unlink, mkdir } from 'node:fs/promises'
import { join, dirname, delimiter } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

import { DATOS } from '../datos.mjs'
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'oido_vivo.py')
const CUDA_DLLS = join(DATOS, 'cerebro_local', 'motor')
let proc = null, buf = '', waiters = [], queue = Promise.resolve()
/** Por qué el oído local no sirve (no arrancó o se cerró antes de cargar el modelo); '' si sirve o aún no se probó. */
let falla = ''
/** Ya cargó el modelo alguna vez (la primera lo baja: puede tardar minutos y no se le corta). */
let cargado = false
export const fallaDelOido = () => falla

function start() {
  if (proc && proc.exitCode === null) return
  proc = spawn(process.env.STUDIO_PYTHON || 'python', [SCRIPT], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
    env: {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
      // Donde la guardia del nombre guarda su modelo de Vosk (modelos/).
      JARVIS_DATOS: DATOS,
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
      if (j.listo) { falla = ''; cargado = true; continue }
      // La guardia del nombre avisa de fondo cómo va: no es la respuesta de ningún pedido.
      if (j.aviso === 'guardia') { anotarGuardia(j.estado); continue }
      waiters.shift()?.(j)
    }
  })
  const este = proc
  let cargo = false
  este.stdout.on('data', () => { cargo = true })
  const cerrar = (error) => {
    if (proc === este) proc = null
    if (!cargo) falla = error
    for (const w of waiters.splice(0)) w({ text: '', error })
  }
  proc.on('exit', () => cerrar('oído local se cerró'))
  // Sin Python o sin el script: que el pedido falle ya, no a los 45 s.
  proc.on('error', (e) => cerrar(`no se pudo abrir el oído local: ${e.message}`))
}

/** Transcribe un audio (bytes). Devuelve el texto. */
export function transcribir(bytes, ext = 'webm') {
  return pedir(bytes, ext, (f) => f).then((r) => {
    if (r.error && !r.text) throw new Error(r.error)
    return r.text ?? ''
  })
}

/**
 * La guardia del nombre (Vosk, en `oido_vivo.py`): ¿esta frase trae el nombre del asistente? `nombre`: `true`, `false`, o
 * `null` si no se puede saber todavía (instalándose, sin internet, un nombre que no conoce): entonces se transcribe como
 * antes. `claro`: lo oyó seguro y al principio de la frase, como cuando lo llaman; si no, puede ser la tele.
 */
export async function traeNombre(bytes, ext, nombre) {
  try {
    const r = await pedir(bytes, ext, (f) => `guardia\t${String(nombre).replace(/[\t\n]/g, ' ')}\t${f}`)
    guardia = r.guardia ?? guardia
    return { nombre: typeof r.nombre === 'boolean' ? r.nombre : null, claro: r.claro === true }
  } catch {
    return { nombre: null, claro: false }
  }
}
/** Cómo va la guardia del nombre: «lista», «instalando vosk», «bajando el modelo», «sin guardia: …». */
let guardia = ''
export const estadoGuardia = () => guardia
/** Cada cambio de la guardia queda en jarvis-voz.log: si no se prepara, ahí se ve por qué (antes no se sabía). */
function anotarGuardia(estado) {
  if (!estado || estado === guardia) return
  guardia = estado
  appendFile(join(DATOS, 'jarvis-voz.log'), `${new Date().toISOString()} ${JSON.stringify({ oido: { guardia: estado } })}\n`).catch(() => {})
}

/**
 * Sin pedidos en este tiempo (la voz apagada: con ella encendida, la guardia pide cada pocos segundos), el oído se cierra
 * y no ocupa memoria. La siguiente vez que lo actives vuelve a abrirse solo.
 */
const OIDO_OCIOSO_MS = 3 * 60_000
let ocioso = null
function cerrarLuego() {
  clearTimeout(ocioso)
  ocioso = setTimeout(() => { if (!waiters.length) { proc?.stdin.end(); proc?.kill(); proc = null } }, OIDO_OCIOSO_MS)
  ocioso.unref?.()
}

function pedir(bytes, ext, linea) {
  const job = queue.then(async () => {
    start()
    cerrarLuego()
    const dir = join(tmpdir(), 'jarvis-oido'); await mkdir(dir, { recursive: true })
    const f = join(dir, `voz_${Date.now()}.${ext}`); await writeFile(f, bytes)
    try {
      const r = await new Promise((resolve, reject) => {
        // Al pasarse del tiempo se cierra este proceso: su respuesta tardía le habría llegado a la frase siguiente y
        // desde ahí todas habrían salido corridas una frase. El próximo pedido abre otro.
        const p = proc
        if (!p) return reject(new Error(falla || 'no se pudo abrir el oído local'))
        const t = setTimeout(() => { reject(new Error('oído local tardó demasiado')); p.kill() }, cargado ? 45e3 : 300e3)
        waiters.push((j) => { clearTimeout(t); resolve(j) })
        try { p.stdin.write(linea(f) + '\n', 'utf8') } catch (e) { clearTimeout(t); reject(e) }
      })
      return r
    } finally { unlink(f).catch(() => {}) }
  })
  queue = job.catch(() => {})
  return job
}

/** Carga el modelo por adelantado para que la primera frase no tarde. */
export function precalentar() { try { start() } catch {} }
