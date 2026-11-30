// Lo que comparten los scripts de la base: correr FFmpeg y FFprobe, leer la sonoridad y las opciones de la línea de
// comandos. Sin dependencias: solo Node y FFmpeg en el PATH.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Corre FFmpeg y devuelve su salida de errores (ahí escribe sus medidas). Falla si FFmpeg falla. */
export function ffmpeg(args) {
  // -nostdin: dentro de un ciclo de la shell, FFmpeg se come la entrada del ciclo.
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024
  })
  if (r.error) throw new Error(`No pude lanzar FFmpeg: ${r.error.message}. ¿Está en el PATH?`)
  if (r.status !== 0) throw new Error(`FFmpeg falló:\n${r.stderr.slice(-3000)}`)
  return r.stderr
}

/**
 * Los codificadores de H.264 por hardware que se prueban en cada sistema, en orden: la NVIDIA (NVENC), los gráficos
 * Intel (Quick Sync), la AMD (AMF) y el chip de un Mac (VideoToolbox). Todos varias veces más rápidos que x264 en el
 * procesador, y gastan menos batería.
 */
const ACELERADOS = process.platform === 'darwin' ? ['h264_videotoolbox'] : process.platform === 'win32' ? ['h264_nvenc', 'h264_qsv', 'h264_amf'] : ['h264_nvenc', 'h264_qsv']
const CODIFICADORES = [...ACELERADOS, 'libx264', 'h264_videotoolbox', 'h264_amf', 'h264_qsv', 'h264_nvenc']

/**
 * El codificador de H.264 para recodificar un vídeo entero: el primero de `ACELERADOS` que FFmpeg trae y de verdad
 * codifica en esta computadora, o `libx264`. Que FFmpeg lo liste no basta (sin la tarjeta o su driver falla): se prueba
 * con un cuadro, una vez, y se recuerda un día en %TEMP%/jarvis-h264.json. `JARVIS_SIN_NVENC=1` lo apaga (todos).
 */
export function codificadorH264() {
  if (process.env.JARVIS_SIN_NVENC) return 'libx264'
  const cache = join(tmpdir(), 'jarvis-h264.json')
  try {
    const c = JSON.parse(readFileSync(cache, 'utf8'))
    if (Date.now() - c.t < 86_400_000 && CODIFICADORES.includes(c.cod)) return c.cod
  } catch {}
  let cod = 'libx264'
  for (const prueba of ACELERADOS) {
    const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=640x360:r=30:d=0.2',
      '-pix_fmt', 'yuv420p', ...ajustesH264(prueba), '-f', 'null', '-'], { encoding: 'utf8', timeout: 20_000, windowsHide: true })
    if (r.status === 0) { cod = prueba; break }
  }
  try {
    writeFileSync(cache, JSON.stringify({ cod, t: Date.now() }))
  } catch {}
  return cod
}

/**
 * Los ajustes de vídeo para `cod`, con la calidad de x264 `crf`, en calidad constante para que se vea como x264 a ese
 * crf: NVENC con cq = crf + 3 en el preset p5; Quick Sync con calidad global crf + 4; AMF con qp fijos alrededor de
 * crf + 3; VideoToolbox con su escala de 0 a 100 (crf 16 ≈ 68).
 */
export function ajustesH264(cod, crf = 16) {
  if (cod === 'h264_nvenc') return ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', String(crf + 3), '-b:v', '0']
  if (cod === 'h264_qsv') return ['-c:v', 'h264_qsv', '-preset', 'slow', '-global_quality', String(crf + 4)]
  if (cod === 'h264_amf') return ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', String(crf + 2), '-qp_p', String(crf + 4), '-qp_b', String(crf + 6)]
  if (cod === 'h264_videotoolbox') return ['-c:v', 'h264_videotoolbox', '-q:v', String(Math.max(40, Math.min(80, 100 - crf * 2))), '-allow_sw', '0']
  return ['-c:v', 'libx264', '-crf', String(crf), '-preset', 'medium']
}

/**
 * FFmpeg con H.264: `args(ajustes)` arma la línea con los ajustes de `ajustesH264`. Con un codificador por hardware y
 * si falla (la tarjeta ocupada por otro render, sin memoria), se repite con libx264. Devuelve el codificador que lo hizo.
 */
export function ffmpegH264(args, crf = 16) {
  const cod = codificadorH264()
  if (cod !== 'libx264') {
    try {
      ffmpeg(args(ajustesH264(cod, crf)))
      return cod
    } catch (e) {
      console.error(`${cod} no pudo (${String(e.message).split('\n').slice(-1)[0].slice(0, 200)}): sigo con libx264.`)
    }
  }
  ffmpeg(args(ajustesH264('libx264', crf)))
  return 'libx264'
}

/** Un FFmpeg que recibe por la entrada (imágenes por tubería). Devuelve el proceso y una promesa de su fin. */
export function ffmpegTubo(args) {
  const p = spawn('ffmpeg', ['-hide_banner', '-y', '-v', 'error', ...args], { stdio: ['pipe', 'inherit', 'inherit'] })
  const fin = new Promise((ok, mal) => p.on('close', (c) => (c === 0 ? ok() : mal(new Error(`FFmpeg salió con ${c}`)))))
  return { p, fin }
}

/** Escribe en la tubería respetando la contrapresión. */
export async function escribir(p, buf) {
  if (!p.stdin.write(buf)) await new Promise((r) => p.stdin.once('drain', r))
}

/** FFprobe en JSON: formato y pistas. */
export function probar(archivo, extra = []) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', ...extra, archivo], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  })
  if (r.status !== 0) throw new Error(`FFprobe no pudo leer ${archivo}:\n${r.stderr}`)
  return JSON.parse(r.stdout)
}

/**
 * Sonoridad integrada (LUFS) y true peak (dBTP) con `ebur128`, que es la medida de las plataformas. Una sola medida para
 * toda la base: antes cada script medía a su manera.
 */
export function sonoridad(archivo) {
  const err = ffmpeg(['-i', archivo, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'])
  const resumen = err.slice(err.lastIndexOf('Summary:'))
  const i = /I:\s+(-?[\d.]+|-inf) LUFS/.exec(resumen)?.[1]
  const tp = /Peak:\s+(-?[\d.]+|-inf) dBFS/.exec(resumen)?.[1]
  const num = (s) => (s === undefined || s === '-inf' ? -Infinity : Number(s))
  return { lufs: num(i), pico: num(tp) }
}

/** Ruta para `drawtext` en Windows: los dos puntos de `C:` rompen el filtro si no se escapan. */
export const rutaFiltro = (ruta) => ruta.replaceAll('\\', '/').replace(/^([A-Za-z]):/, '$1\\:')

/** Arial, la de Mac o, en Linux, la que se le parece (Liberation Sans) o DejaVu, que traen casi todos. */
export const FUENTE = rutaFiltro(
  [
    'C:/Windows/Fonts/arial.ttf',
    '/System/Library/Fonts/Supplemental/Arial.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
    '/usr/share/fonts/liberation-sans/LiberationSans-Regular.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
  ].find((f) => existsSync(f)) ?? 'C:/Windows/Fonts/arial.ttf'
)

/**
 * Opciones `--clave valor` y `--bandera`; lo demás son posicionales. `--clave=valor` también vale.
 * Devuelve `{ _: [posicionales], clave: valor | true }`.
 */
export function opciones(argv = process.argv.slice(2)) {
  const o = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) {
      o._.push(a)
      continue
    }
    const [k, v] = a.slice(2).split(/=(.*)/s)
    if (v !== undefined) o[k] = v
    else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) o[k] = argv[++i]
    else o[k] = true
  }
  return o
}

/** Sale con el texto de uso si faltan posicionales. */
export function uso(o, n, texto) {
  if (o._.length < n || o.ayuda || o.help) {
    console.error(texto.trim())
    process.exit(2)
  }
}
