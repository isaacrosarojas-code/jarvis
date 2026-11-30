// Cerebro JARVIS: el modelo de lenguaje que corre en esta computadora, sin Claude y sin pagar. Dos motores:
//  - llama.cpp con un modelo propio en cerebro_local/ (el «Newton» de quien lo entrenó), si está instalado;
//  - si no, Ollama (ollama.com, gratis), con el modelo elegido en cerebro_local/config.json (`ollama_modelo`) o el mejor
//    que tenga instalado. JARVIS 2.0 ayuda a bajarlo en Opciones → Asistente → IA local.
// Motor: llama.cpp (código abierto, MIT) en cerebro_local/motor. Modelo base: Qwen3-8B (Apache-2.0) en cerebro_local/modelo.
// Sin cuentas, sin internet, sin aplicaciones instaladas: se enciende cuando JARVIS lo necesita y duerme cuando no.
// El interruptor vive en cerebro/modo.json: { "cerebro": "claude" | "local" }.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, statSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync, spawn } from 'node:child_process'

import { DATOS } from '../datos.mjs'
export const JARVIS_DIR = DATOS
export const MODO_FILE = join(JARVIS_DIR, 'cerebro', 'modo.json')
export const CEREBRO_DIR = join(JARVIS_DIR, 'cerebro_local')
const MOTOR = join(CEREBRO_DIR, 'motor', process.platform === 'win32' ? 'llama-server.exe' : 'llama-server')
const PORT = Number(process.env.JARVIS_CEREBRO_PORT || 11435)
const URL_BASE = `http://127.0.0.1:${PORT}`
const LOCK = join(CEREBRO_DIR, 'encendiendo.lock')

function config() {
  try { return JSON.parse(readFileSync(join(CEREBRO_DIR, 'config.json'), 'utf8')) } catch { return {} }
}

/** El archivo del cerebro: el elegido en config.json o el primero "cerebro-jarvis*.gguf". */
export function modeloPath() {
  const c = config()
  if (c.modelo && existsSync(join(CEREBRO_DIR, 'modelo', c.modelo))) return join(CEREBRO_DIR, 'modelo', c.modelo)
  try {
    const f = readdirSync(join(CEREBRO_DIR, 'modelo')).filter((x) => x.endsWith('.gguf') && !/mmproj/i.test(x)).sort((a, b) => (b.startsWith('cerebro-jarvis') - a.startsWith('cerebro-jarvis')))[0]
    return f ? join(CEREBRO_DIR, 'modelo', f) : null
  } catch { return null }
}
/** El nombre del cerebro que piensa ahora (se dice en sus instrucciones): «Newton» con llama.cpp, el modelo de Ollama si no. */
export let LOCAL_MODEL = 'Newton'

// --- Ollama ---------------------------------------------------------------------------------------------------------
const OLLAMA = (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/+$/, '').replace(/^(?!https?:)/, 'http://')
/** Los que mejor llevan herramientas en español en una computadora normal, del más capaz al más liviano. */
/** Los que ven (imágenes, pantalla, videos cuadro por cuadro) van primero. */
export const OLLAMA_RECOMENDADOS = ['qwen3-vl:8b', 'qwen3-vl:4b', 'qwen3:8b', 'gemma3:12b', 'gemma3:4b', 'qwen3:4b', 'qwen3-vl:2b', 'qwen2.5:7b', 'llama3.1:8b', 'qwen3:1.7b']
let ollamaVe = false
let ollamaPiensa = false

/** Los modelos que Ollama tiene en esta computadora (sin los de su nube ni los de vectores), o null si está cerrado. */
export async function modelosOllama() {
  try {
    const r = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(2500) })
    if (!r.ok) return null
    const { models = [] } = await r.json()
    return models.filter((m) => !m.remote_host && !/embed/i.test(m.name)).map((m) => ({ nombre: m.name, tamano: m.size ?? 0, capacidades: m.capabilities ?? [] }))
  } catch { return null }
}

/** El modelo de Ollama que se usa: el de config.json si está, si no el primero recomendado que esté, si no el primero. */
export async function modeloOllama() {
  const lista = await modelosOllama()
  if (!lista?.length) return null
  const elegido = config().ollama_modelo
  const m = lista.find((x) => x.nombre === elegido)
    ?? OLLAMA_RECOMENDADOS.map((r) => lista.find((x) => x.nombre === r || x.nombre === `${r}:latest`)).find(Boolean)
    ?? lista[0]
  // Un Ollama de antes de la 0.30 no dice las capacidades: se deduce por el nombre.
  ollamaVe = m.capacidades.length ? m.capacidades.includes('vision') : /(-vl|vision|llava|gemma3|minicpm-v)/i.test(m.nombre)
  ollamaPiensa = m.capacidades.includes('thinking')
  return m.nombre
}

/** Con qué motor piensa: llama.cpp si su motor y su modelo están; si no, Ollama. */
export const motor = () => (existsSync(MOTOR) && modeloPath() ? 'llamacpp' : 'ollama')

/** Abre Ollama si está instalado y cerrado (`ollama serve`). */
async function abrirOllama() {
  if (await modelosOllama()) return true
  try {
    const p = spawn('ollama', ['serve'], { detached: true, stdio: 'ignore', windowsHide: true })
    p.on('error', () => {})
    p.unref()
  } catch { return false }
  for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 1000)); if (await modelosOllama()) return true }
  return false
}

/** Los "ojos" (proyector de imágenes) que van con el cerebro de visión, si están instalados. */
export function ojosPath() {
  const c = config(), m = modeloPath()
  if (!m || !/vision|vl/i.test(m)) return null
  const f = join(CEREBRO_DIR, 'modelo', c.mmproj ?? 'cerebro-jarvis-ojos-mmproj.gguf')
  return existsSync(f) ? f : null
}
export const puedeVer = () => (motor() === 'ollama' ? ollamaVe : !!ojosPath())

export function getModo() {
  try { return JSON.parse(readFileSync(MODO_FILE, 'utf8')).cerebro === 'local' ? 'local' : 'claude' } catch { return 'claude' }
}
export function setModo(cerebro) {
  const m = cerebro === 'local' ? 'local' : 'claude'
  mkdirSync(dirname(MODO_FILE), { recursive: true })
  writeFileSync(MODO_FILE, JSON.stringify({ cerebro: m, cambiado: new Date().toISOString() }, null, 2))
  return m
}

async function sano() {
  try { const r = await fetch(`${URL_BASE}/health`, { signal: AbortSignal.timeout(2500) }); return r.ok } catch { return false }
}

/** La memoria de la tarjeta NVIDIA en GB (0 sin ella). */
function vramGB() {
  try {
    const mib = Number(execFileSync('nvidia-smi', ['--query-gpu=memory.total', '--format=csv,noheader,nounits'], { encoding: 'utf8', timeout: 8000, windowsHide: true }).split(/\r?\n/)[0])
    return Number.isFinite(mib) ? mib / 1024 : 0
  } catch { return 0 }
}

/** Enciende el cerebro si está apagado (tarda ~20-60 s en cargar la primera vez). */
export async function ensureCerebro() {
  if (motor() === 'ollama') {
    if (!(await abrirOllama())) throw new Error('Para pensar sin Claude, instala Ollama (gratis, ollama.com) y baja un modelo en Opciones → Asistente → IA local.')
    const m = await modeloOllama()
    if (!m) throw new Error('Ollama no tiene ningún modelo. Baja uno en Opciones → Asistente → IA local (recomendado: qwen3-vl:8b, que también ve).')
    LOCAL_MODEL = m
    return true
  }
  LOCAL_MODEL = config().nombre ?? 'Newton'
  // Un motor que quedó encendido con otros ajustes (de una versión anterior) se reinicia una vez con los de ahora.
  const VERSION_AJUSTES = 'rapido-1'
  const marca = join(CEREBRO_DIR, 'motor.ajustes')
  let ajustesViejos = ''
  try { ajustesViejos = readFileSync(marca, 'utf8').trim() } catch {}
  if (ajustesViejos !== VERSION_AJUSTES && (await sano())) {
    try { process.kill(Number(readFileSync(join(CEREBRO_DIR, 'motor.pid'), 'utf8'))) } catch {}
    for (let i = 0; i < 20 && (await sano()); i++) await new Promise((r) => setTimeout(r, 500))
    try { unlinkSync(LOCK) } catch {}
  }
  try { writeFileSync(marca, VERSION_AJUSTES) } catch {}
  if (await sano()) return true
  const modelo = modeloPath()
  if (!existsSync(MOTOR)) throw new Error('Falta el motor del cerebro (cerebro_local/motor).')
  if (!modelo) throw new Error('Falta el archivo del cerebro (cerebro_local/modelo).')
  let lockFresh = false
  try { lockFresh = Date.now() - statSync(LOCK).mtimeMs < 180e3 } catch {}
  if (!lockFresh) {
    writeFileSync(LOCK, String(Date.now()))
    const c = config()
    const args = ['-m', modelo, '--host', '127.0.0.1', '--port', String(PORT), '-c', String(c.contexto ?? 16384), '-np', '1',
      '--jinja', '--reasoning-budget', String(c.pensar ?? 0), '--sleep-idle-seconds', String(c.dormir_segundos ?? 3600), '--alias', 'cerebro-jarvis',
      // La memoria de la conversación a la mitad (q8_0, casi sin perder nada): caben más capas en la tarjeta y responde antes.
      '-fa', 'on', '-ctk', 'q8_0', '-ctv', 'q8_0']
    const ojos = ojosPath()
    if (ojos) {
      args.push('--mmproj', ojos)
      // Con una tarjeta de menos de 8 GB, los ojos van en el procesador: su espacio en la tarjeta es para pensar más rápido
      // (ver una imagen tarda un poco más; conversar, mucho menos).
      const vram = vramGB()
      if (vram > 0 && vram < 7.5) args.push('--no-mmproj-offload')
    }
    const p = spawn(MOTOR, args, { cwd: dirname(MOTOR), detached: true, stdio: 'ignore', windowsHide: true })
    p.unref()
    writeFileSync(join(CEREBRO_DIR, 'motor.pid'), String(p.pid))
  }
  for (let i = 0; i < 150; i++) { await new Promise((r) => setTimeout(r, 1000)); if (await sano()) return true }
  throw new Error('El cerebro local no terminó de encender.')
}

export async function localStatus() {
  if (motor() === 'ollama') {
    const m = await modeloOllama()
    if (m) LOCAL_MODEL = m
    return { encendido: !!m, modelo: m ?? 'Ollama', descargado: !!m, archivo: m, ve: puedeVer(), motor: 'ollama' }
  }
  const m = modeloPath()
  return { encendido: await sano(), modelo: LOCAL_MODEL, descargado: !!m && existsSync(MOTOR), archivo: m ? m.split(/[\\/]/).pop() : null, ve: puedeVer(), motor: 'llamacpp' }
}

/**
 * Una llamada al cerebro (API estilo OpenAI de llama.cpp). Con onDelta recibe el texto a medida que se escribe.
 * format: esquema JSON para salida estructurada. Devuelve { content, tool_calls } (tool_calls estilo OpenAI).
 */
export async function chat({ messages, tools, format, options = {}, onDelta, signal, toolChoice }) {
  await ensureCerebro()
  if (motor() === 'ollama') return chatOllama({ messages, tools, format, options, onDelta, signal })
  // Siempre en streaming: así los trabajos largos (guiones en JSON) no se cortan por el límite de 5 min de espera de Node.
  onDelta ??= () => {}
  const body = { model: 'cerebro-jarvis', messages, stream: true, temperature: options.temperature ?? 0.6 }
  if (toolChoice && tools?.length) body.tool_choice = toolChoice
  if (options.max_tokens) body.max_tokens = options.max_tokens
  if (tools?.length) body.tools = tools
  if (format) body.response_format = { type: 'json_schema', json_schema: { name: 'respuesta', schema: format, strict: true } }
  const r = await fetch(`${URL_BASE}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })
  if (!r.ok) throw new Error(`cerebro local respondió ${r.status}: ${(await r.text()).slice(0, 300)}`)
  if (!onDelta) {
    const j = await r.json()
    const m = j.choices?.[0]?.message ?? {}
    return { content: stripThink(m.content ?? ''), tool_calls: m.tool_calls ?? [] }
  }
  let content = '', buf = ''
  const calls = []
  const dec = new TextDecoder()
  for await (const chunk of r.body) {
    buf += dec.decode(chunk, { stream: true })
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1)
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') continue
      let j; try { j = JSON.parse(data) } catch { continue }
      const d = j.choices?.[0]?.delta ?? {}
      if (d.content) { content += d.content; onDelta(d.content) }
      for (const tc of d.tool_calls ?? []) {
        const k = tc.index ?? 0
        calls[k] ??= { id: tc.id ?? `call_${k}`, type: 'function', function: { name: '', arguments: '' } }
        if (tc.id) calls[k].id = tc.id
        if (tc.function?.name) calls[k].function.name += tc.function.name
        if (tc.function?.arguments) calls[k].function.arguments += tc.function.arguments
      }
    }
  }
  return { content: stripThink(content), tool_calls: calls.filter(Boolean) }
}

export const stripThink = (t) => String(t).replace(/<think>[\s\S]*?<\/think>/g, '').trim()

/**
 * La misma llamada con Ollama, por su API propia (`/api/chat`), que deja pedir el contexto (`num_ctx`): la de estilo
 * OpenAI lo deja en 4 096 y recortaría las instrucciones. Entra y sale en el formato de OpenAI que usan los agentes.
 */
async function chatOllama({ messages, tools, format, options = {}, onDelta, signal }) {
  const c = config()
  const aOllama = (m) => {
    const out = { role: m.role, content: '' }
    if (Array.isArray(m.content)) {
      out.content = m.content.filter((p) => p.type === 'text').map((p) => p.text).join('\n')
      const imgs = m.content.filter((p) => p.type === 'image_url').map((p) => String(p.image_url?.url ?? p.image_url ?? '').replace(/^data:[^,]+,/, ''))
      if (imgs.length) out.images = imgs
    } else out.content = m.content ?? ''
    if (m.tool_calls?.length) out.tool_calls = m.tool_calls.map((t) => ({ function: { name: t.function.name, arguments: (() => { try { return JSON.parse(t.function.arguments || '{}') } catch { return {} } })() } }))
    if (m.role === 'tool' && m.name) out.tool_name = m.name
    return out
  }
  const body = {
    model: LOCAL_MODEL, messages: messages.map(aOllama), stream: true, keep_alive: '2h', ...(ollamaPiensa ? { think: false } : {}),
    options: { temperature: options.temperature ?? 0.6, num_ctx: c.contexto ?? 16384, ...(options.max_tokens ? { num_predict: options.max_tokens } : {}) },
  }
  if (tools?.length) body.tools = tools
  if (format) body.format = format
  const r = await fetch(`${OLLAMA}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })
  if (!r.ok) throw new Error(`Ollama respondió ${r.status}: ${(await r.text()).slice(0, 300)}`)
  let content = '', buf = ''
  const calls = []
  const dec = new TextDecoder()
  for await (const chunk of r.body) {
    buf += dec.decode(chunk, { stream: true })
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1)
      if (!line) continue
      let j; try { j = JSON.parse(line) } catch { continue }
      if (j.error) throw new Error(`Ollama: ${j.error}`)
      const m = j.message ?? {}
      if (m.content) { content += m.content; onDelta?.(m.content) }
      for (const t of m.tool_calls ?? []) {
        calls.push({ id: `call_${calls.length}`, type: 'function', function: { name: t.function?.name ?? '', arguments: JSON.stringify(t.function?.arguments ?? {}) } })
      }
    }
  }
  return { content: stripThink(content), tool_calls: calls }
}
