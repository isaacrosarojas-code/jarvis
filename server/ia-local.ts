/**
 * IA local y gratis para el asistente (Opciones → Asistente → IA local): el cerebro con Ollama (ollama.com), la voz con
 * Piper y el oído con faster-whisper, todo en esta computadora. JARVIS no instala Ollama (es un programa aparte, con su
 * instalador), pero sí le baja el modelo (`/api/pull`), elige cuál usa el asistente (`cerebro_local/config.json`, que lee
 * `asistente/local/cerebro.mjs`) e instala Piper con una voz en español en la carpeta de datos del asistente.
 *
 * `GET /api/asistente/ia-local`: el estado. `POST …/modelo {modelo}`: lo baja si falta y lo deja elegido.
 * `POST …/voz`: instala Piper y la voz. Voz propia (beta, Chatterbox Multilingual de Resemble AI, MIT): `POST …/voz-propia`
 * la instala en su propio entorno de Python (<datos>/voz_propia/venv, con torch 2.6) y baja su modelo; `POST …/muestra`
 * guarda la muestra de voz (10 a 20 s, de quien dio permiso); `POST …/voz-propia/activa {activa}` la enciende o apaga.
 */
import { spawn } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir, totalmem } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { guardar } from './disco.ts'
import { rutaPythonJARVIS } from './requisitos.ts'

const OLLAMA = (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/+$/, '').replace(/^(?!https?:)/, 'http://')
const WINDOWS = process.platform === 'win32'

/** Los modelos que se ofrecen, del más capaz al más liviano (lo que pesan, para decirlo antes de bajarlo). */
export const MODELOS_LOCALES = [
  // Qwen3-VL (Apache-2.0): piensa, usa herramientas y VE (imágenes, la pantalla y videos cuadro por cuadro). Ollama 0.12.7+.
  { nombre: 'qwen3-vl:8b', tamano: '6,2 GB', para: 'Recomendado: ve imágenes y videos. 16 GB de RAM o una tarjeta de video de 8 GB.' },
  { nombre: 'qwen3-vl:4b', tamano: '3,3 GB', para: 'También ve. Para computadoras de 8 GB de RAM.' },
  { nombre: 'qwen3-vl:2b', tamano: '1,9 GB', para: 'El más liviano que ve: rápido, pero entiende menos.' }
]

/** La voz en español de Piper que se instala (de rhasspy/piper-voices). */
const VOZ = { nombre: 'es_MX-ald-medium', ruta: 'es/es_MX/ald/medium' }
const PIPER_VERSION = '2023.11.14-2'

/** La carpeta de datos del asistente: la que se eligió en Opciones, o la misma que da `asistente/datos.mjs`. */
export function carpetaDatos(elegida: string) {
  if (elegida) return elegida
  const base = process.env.APPDATA || (process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support') : process.env.XDG_CONFIG_HOME || join(homedir(), '.config'))
  return join(base, 'jarvis', 'asistente')
}

interface Tarea {
  que: string
  hecho: number
  total: number
  estado: 'trabajando' | 'listo' | 'error'
  error?: string
}

export function iaLocal(app: string, datos: () => string) {
  let tarea: Tarea | null = null
  const configArchivo = () => join(datos(), 'cerebro_local', 'config.json')
  const leerConfig = (): Record<string, unknown> => {
    try {
      return JSON.parse(readFileSync(configArchivo(), 'utf8'))
    } catch {
      return {}
    }
  }
  const piper = () => join(datos(), 'piper', 'piper', WINDOWS ? 'piper.exe' : 'piper')
  const vozPropia = () => join(datos(), 'voz_propia')
  const pythonVozPropia = () => join(vozPropia(), 'venv', WINDOWS ? 'Scripts\\python.exe' : 'bin/python')
  const leerVozPropia = (): { activa?: boolean } => {
    try {
      return JSON.parse(readFileSync(join(vozPropia(), 'config.json'), 'utf8'))
    } catch {
      return {}
    }
  }

  async function ollama() {
    try {
      const [v, t] = await Promise.all([
        fetch(`${OLLAMA}/api/version`, { signal: AbortSignal.timeout(2500) }).then((r) => r.json() as Promise<{ version?: string }>),
        fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(2500) }).then((r) => r.json() as Promise<{ models?: { name: string; size?: number; remote_host?: string }[] }>)
      ])
      const modelos = (t.models ?? []).filter((m) => !m.remote_host && !/embed/i.test(m.name)).map((m) => ({ nombre: m.name, tamano: m.size ?? 0 }))
      return { abierto: true, version: v.version ?? '', modelos }
    } catch {
      return { abierto: false, version: '', modelos: [] as { nombre: string; tamano: number }[] }
    }
  }

  /** Dónde queda Ollama instalado, en cada sistema (null si no está). */
  function exeOllama(): string | null {
    const sitios = WINDOWS
      ? [join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'Programs', 'Ollama', 'ollama.exe'), join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Ollama', 'ollama.exe')]
      : process.platform === 'darwin'
        ? ['/Applications/Ollama.app/Contents/Resources/ollama', join(homedir(), 'Applications', 'Ollama.app', 'Contents', 'Resources', 'ollama'), '/usr/local/bin/ollama', '/opt/homebrew/bin/ollama']
        : ['/usr/local/bin/ollama', '/usr/bin/ollama']
    return sitios.find((s) => existsSync(s)) ?? null
  }

  /**
   * Deja Ollama abierto: si ya está instalado lo enciende (`ollama serve`) y, si no, lo instala solo (Windows: su instalador
   * sin preguntas; Mac: la app en Aplicaciones). En Linux pide permiso de administrador: se dice cómo.
   */
  async function asegurarOllama() {
    if ((await ollama()).abierto) return
    let exe = exeOllama()
    if (!exe) {
      tarea = { que: 'Instalando Ollama (el motor del cerebro local)', hecho: 0, total: 0, estado: 'trabajando' }
      if (WINDOWS) {
        const instalador = join(tmpdir(), `OllamaSetup-${Date.now()}.exe`)
        try {
          await bajar('https://ollama.com/download/OllamaSetup.exe', instalador)
          await ejecutar(instalador, ['/VERYSILENT', '/NORESTART', '/SUPPRESSMSGBOXES'], tmpdir())
        } finally {
          rmSync(instalador, { force: true })
        }
      } else if (process.platform === 'darwin') {
        const zip = join(tmpdir(), `Ollama-${Date.now()}.zip`)
        try {
          await bajar('https://ollama.com/download/Ollama-darwin.zip', zip)
          await ejecutar('ditto', ['-x', '-k', zip, '/Applications'], tmpdir())
        } finally {
          rmSync(zip, { force: true })
        }
      } else {
        throw new Error('En Linux, instala Ollama con: curl -fsSL https://ollama.com/install.sh | sh (pide tu contraseña) y vuelve a pulsar.')
      }
      exe = exeOllama()
      if (!exe) throw new Error('Ollama no quedó instalado. Instálalo desde ollama.com y vuelve a pulsar.')
    }
    spawn(exe, ['serve'], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 1000))
      if ((await ollama()).abierto) return
    }
    throw new Error('Ollama no abrió. Ábrelo una vez desde el menú de inicio y vuelve a pulsar.')
  }

  async function bajarModelo(modelo: string) {
    await asegurarOllama()
    tarea = { que: `Bajando ${modelo}`, hecho: 0, total: 0, estado: 'trabajando' }
    const r = await fetch(`${OLLAMA}/api/pull`, { method: 'POST', body: JSON.stringify({ model: modelo, stream: true }) })
    if (!r.ok || !r.body) throw new Error(`Ollama no pudo bajar ${modelo} (${r.status}).`)
    let resto = ''
    for await (const trozo of r.body as unknown as AsyncIterable<Uint8Array>) {
      resto += Buffer.from(trozo).toString('utf8')
      let i
      while ((i = resto.indexOf('\n')) >= 0) {
        const linea = resto.slice(0, i).trim()
        resto = resto.slice(i + 1)
        if (!linea) continue
        const d = JSON.parse(linea) as { status?: string; completed?: number; total?: number; error?: string }
        if (d.error) throw new Error(`Ollama: ${d.error}`)
        if (d.total) tarea = { ...tarea!, hecho: d.completed ?? 0, total: d.total }
      }
    }
  }

  function ejecutar(exe: string, args: string[], cwd: string, env?: NodeJS.ProcessEnv) {
    return new Promise<void>((ok, falla) => {
      const p = spawn(exe, args, { cwd, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: env ?? process.env })
      let error = ''
      p.stderr?.on('data', (d: Buffer) => { error = (error + d.toString()).slice(-600) })
      p.on('error', falla)
      p.on('exit', (c) => (c === 0 ? ok() : falla(new Error(`${exe} salió con ${c}: ${error.trim().split('\n').slice(-2).join(' ')}`))))
    })
  }

  /** Si hay una tarjeta NVIDIA (entonces torch va con CUDA y la voz sale casi al instante). */
  const conNvidia = () => new Promise<boolean>((ok) => {
    const p = spawn('nvidia-smi', ['-L'], { windowsHide: true, stdio: 'ignore' })
    p.on('error', () => ok(false))
    p.on('exit', (c) => ok(c === 0))
  })

  async function instalarVozPropia() {
    tarea = { que: 'Instalando la voz propia (unos 3 GB la primera vez)', hecho: 0, total: 4, estado: 'trabajando' }
    const carpeta = vozPropia()
    mkdirSync(carpeta, { recursive: true })
    const base = rutaPythonJARVIS() ?? (WINDOWS ? 'python' : 'python3')
    if (!existsSync(pythonVozPropia())) await ejecutar(base, ['-m', 'venv', join(carpeta, 'venv')], carpeta)
    const py = pythonVozPropia()
    const pip = (...a: string[]) => ejecutar(py, ['-m', 'pip', 'install', '--disable-pip-version-check', ...a], carpeta)
    await pip('--upgrade', 'pip')
    tarea = { ...tarea, hecho: 1 }
    // torch 2.6, como pide Chatterbox: con CUDA si hay NVIDIA; si no, la de CPU (en Mac, la de siempre, que usa MPS).
    const indice = process.platform === 'darwin' ? [] : ['--index-url', `https://download.pytorch.org/whl/${(await conNvidia()) ? 'cu124' : 'cpu'}`]
    await pip('torch==2.6.0', 'torchaudio==2.6.0', ...indice)
    tarea = { ...tarea, hecho: 2 }
    await pip('chatterbox-tts')
    tarea = { ...tarea, hecho: 3 }
    // Una frase de prueba: baja el modelo (a <datos>/voz_propia/modelos) y comprueba que habla.
    const prueba = join(carpeta, 'prueba.wav')
    const script = join(app, 'asistente', 'local', 'voz_propia.py')
    const decir = () => ejecutar(py, [script, 'Hola. Ya tengo mi voz propia.', prueba], carpeta, { ...process.env, HF_HOME: join(carpeta, 'modelos'), PYTHONIOENCODING: 'utf-8' })
    // La primera vez baja el modelo y lo carga a la vez: si la memoria no alcanzó, con el modelo ya bajado suele bastar.
    await decir().catch(() => decir())
    if (!existsSync(prueba)) throw new Error('La voz propia no generó la frase de prueba.')
    guardar(join(carpeta, 'config.json'), JSON.stringify({ ...leerVozPropia(), activa: true }, null, 2))
    tarea = { ...tarea, hecho: 4 }
  }

  /** La muestra de voz: cualquier audio, pasado a WAV mono de 24 kHz y como mucho 30 s. */
  async function guardarMuestra(audio: Buffer, tipo: string) {
    if (audio.length < 20_000) throw new Error('La muestra es muy corta: graba o sube de 10 a 20 segundos hablando.')
    const carpeta = vozPropia()
    mkdirSync(carpeta, { recursive: true })
    const ext = tipo.includes('wav') ? 'wav' : tipo.includes('mpeg') || tipo.includes('mp3') ? 'mp3' : tipo.includes('ogg') ? 'ogg' : tipo.includes('mp4') || tipo.includes('m4a') ? 'm4a' : 'webm'
    const temporal = join(tmpdir(), `jarvis-muestra-${Date.now()}.${ext}`)
    writeFileSync(temporal, audio)
    try {
      await ejecutar('ffmpeg', ['-y', '-loglevel', 'error', '-i', temporal, '-ac', '1', '-ar', '24000', '-t', '30', join(carpeta, 'muestra.wav')], carpeta)
    } finally {
      rmSync(temporal, { force: true })
    }
  }

  async function bajar(url: string, destino: string) {
    const r = await fetch(url, { signal: AbortSignal.timeout(15 * 60_000) })
    if (!r.ok || !r.body) throw new Error(`No se pudo bajar ${url} (${r.status})`)
    await pipeline(Readable.fromWeb(r.body as never), createWriteStream(destino))
  }

  async function instalarVoz() {
    tarea = { que: 'Instalando la voz local', hecho: 0, total: 3, estado: 'trabajando' }
    const raiz = join(datos(), 'piper')
    const voces = join(raiz, 'voces')
    mkdirSync(voces, { recursive: true })
    if (!existsSync(piper())) {
      const arq = process.arch === 'arm64' ? 'aarch64' : 'x64'
      const archivo = WINDOWS ? 'piper_windows_amd64.zip' : process.platform === 'darwin' ? `piper_macos_${arq}.tar.gz` : `piper_linux_${arq === 'x64' ? 'x86_64' : 'aarch64'}.tar.gz`
      const temporal = join(tmpdir(), `jarvis-${Date.now()}-${archivo}`)
      try {
        await bajar(`https://github.com/rhasspy/piper/releases/download/${PIPER_VERSION}/${archivo}`, temporal)
        // El `tar` de Windows abre zips.
        await ejecutar(WINDOWS ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xf', temporal, '-C', raiz], raiz)
      } finally {
        rmSync(temporal, { force: true })
      }
    }
    tarea = { ...tarea, hecho: 1 }
    const base = `https://huggingface.co/rhasspy/piper-voices/resolve/main/${VOZ.ruta}/${VOZ.nombre}`
    const modelo = join(voces, `${VOZ.nombre}.onnx`)
    if (!existsSync(modelo)) await bajar(`${base}.onnx?download=true`, modelo)
    tarea = { ...tarea, hecho: 2 }
    if (!existsSync(`${modelo}.json`)) {
      await bajar(`${base}.onnx.json?download=true`, `${modelo}.json`)
      // Las fichas nuevas de piper-voices (piper 1.5) traen fonemas de dos letras («aɪ») que el Piper de 2023 no lee y
      // lo cierran: se quitan, la voz no los usa con espeak.
      const ficha = JSON.parse(readFileSync(`${modelo}.json`, 'utf8')) as { phoneme_id_map?: Record<string, number[]> }
      if (ficha.phoneme_id_map) ficha.phoneme_id_map = Object.fromEntries(Object.entries(ficha.phoneme_id_map).filter(([k]) => [...k].length === 1))
      guardar(`${modelo}.json`, JSON.stringify(ficha))
    }
    tarea = { ...tarea, hecho: 3 }
  }

  function trabajar(que: () => Promise<void>) {
    if (tarea?.estado === 'trabajando') throw new Error('Ya hay algo bajándose: espera a que termine.')
    void que().then(
      () => { tarea = { ...tarea!, estado: 'listo' } },
      (e: unknown) => { tarea = { ...(tarea ?? { que: '', hecho: 0, total: 0 }), estado: 'error', error: e instanceof Error ? e.message : String(e) } }
    )
  }

  return {
    async estado() {
      return {
        ollama: await ollama(),
        recomendados: MODELOS_LOCALES,
        elegido: (leerConfig().ollama_modelo as string | undefined) ?? '',
        voz: existsSync(piper()) && existsSync(join(datos(), 'piper', 'voces', `${VOZ.nombre}.onnx.json`)),
        vozPropia: { instalada: existsSync(pythonVozPropia()) && existsSync(join(vozPropia(), 'prueba.wav')), activa: leerVozPropia().activa === true, muestra: existsSync(join(vozPropia(), 'muestra.wav')) },
        tarea
      }
    },
    /** Lo deja elegido y, si Ollama no lo tiene, lo baja. */
    async modelo(modelo: string) {
      // «auto»: el que mejor anda con la memoria de esta computadora.
      if (modelo === 'auto') modelo = totalmem() >= 15e9 ? 'qwen3-vl:8b' : totalmem() >= 7e9 ? 'qwen3-vl:4b' : 'qwen3-vl:2b'
      if (!/^[\w.:/-]{1,80}$/.test(modelo)) throw new Error('Ese nombre de modelo no es válido.')
      mkdirSync(join(datos(), 'cerebro_local'), { recursive: true })
      guardar(configArchivo(), JSON.stringify({ ...leerConfig(), ollama_modelo: modelo }, null, 2))
      // Si falta Ollama, lo instala y lo abre; luego baja el modelo si no lo tiene.
      const o = await ollama()
      if (!o.abierto || !o.modelos.some((m) => m.nombre === modelo || m.nombre === `${modelo}:latest`)) trabajar(() => bajarModelo(modelo))
      return this.estado()
    },
    async voz() {
      trabajar(instalarVoz)
      return this.estado()
    },
    async vozPropia() {
      trabajar(instalarVozPropia)
      return this.estado()
    },
    async activarVozPropia(activa: boolean) {
      if (activa && !existsSync(pythonVozPropia())) throw new Error('Primero instala la voz propia.')
      mkdirSync(vozPropia(), { recursive: true })
      guardar(join(vozPropia(), 'config.json'), JSON.stringify({ ...leerVozPropia(), activa }, null, 2))
      return this.estado()
    },
    async muestra(audio: Buffer, tipo: string) {
      await guardarMuestra(audio, tipo)
      return this.estado()
    }
  }
}
