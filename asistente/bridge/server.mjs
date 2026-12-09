/**
 * JARVIS local bridge.
 *
 * Runs the Claude Agent SDK — Claude Code as a library — and exposes one turn
 * of conversation over a WebSocket. The browser stays the face and the voice;
 * this process is the brain and the hands.
 *
 * Two things this buys over calling the Claude API from the browser:
 *   1. No API key. It authenticates exactly the way `claude` does, off your
 *      existing login, and bills to that same account.
 *   2. Every MCP server in your Claude Code config is available, including the
 *      local stdio ones a browser could never reach — higgsfield, elevenlabs,
 *      android, playwright, palmier-pro and the rest.
 *
 *   node bridge/server.mjs
 */

import { WebSocketServer } from 'ws'
import { query } from '@anthropic-ai/claude-agent-sdk'
import { displayServer } from './panels.mjs'
import { uiServer } from './ui.mjs'
import { chromeAvailable, chromeServer } from './chrome.mjs'
import { visionServer } from './vision.mjs'
import { desktopServer } from './desktop.mjs'
import { fileURLToPath } from 'node:url'
import { cpus, freemem, homedir, tmpdir, totalmem, uptime } from 'node:os'
import { copyFileSync, existsSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync, unlinkSync } from 'node:fs'
import { spawn as spawnProc } from 'node:child_process'
import { mkdir, open, readFile, realpath, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve as resolvePath } from 'node:path'
import { openRemote, proxyError, vetTarget, PROXY_UA } from './net.mjs'
import { probeUrl, renderPage } from './page.mjs'
// Cerebro local (modo sin Claude): modelo en la laptop, memoria propia, oído y voz locales.
import { ensureOllama, getModo, setModo, localStatus } from '../local/ollama.mjs'
import { createLocalAgent } from '../local/agente_personal.mjs'
import { transcribir, precalentar, fallaDelOido, traeNombre, estadoGuardia } from '../local/oido.mjs'
import { crearMonitor } from './monitor.mjs'
import { vozPropiaLista, vozPropiaAlDia, decirConVozPropia, vozPropiaInstalada, aislarVoz, detectarHablantes } from '../local/voz_propia.mjs'
import { CARPETA_VOZ, CATALOGO, borrarClonada, clonadas, elegida, guardarConfig, leerConfig, nuevaClonada, decirNeural } from '../local/voces.mjs'
import { getPermisos, setPermisos } from '../local/permisos.mjs'
import { CEREBRO, DATOS, ESTUDIO, PIPER, SCRIPTS, usuario, trato, nombre, guardarNombre, nombreDicho, personalidadElegida, guardarPersonalidad, asistente, guardarAsistente, asistenteDicho } from '../datos.mjs'
import { PERSONALIDADES, personalidad, personalidadPedida } from '../local/personalidades.mjs'
import { SEGUIMIENTO, crearRapido, promptRapido, vaDirecto } from './rapido.mjs'
import { atenderReunion } from './reunion.mjs'

const PORT = Number(process.env.JARVIS_BRIDGE_PORT ?? 8787)

/**
 * A crash here takes the whole assistant down mid-sentence, and most of what
 * can reject is out of our hands — a socket dying under a write, an upstream
 * fetch aborting. Log it and keep serving; the turn that failed will surface
 * its own error to the browser.
 */
process.on('unhandledRejection', (err) => {
  console.error('[jarvis] unhandled rejection:', err)
})

/**
 * Who is allowed to talk to this bridge.
 *
 * A WebSocket handshake is not subject to the same-origin policy: the browser
 * sends it on behalf of whatever page asked, no preflight stands in the way,
 * and the page reads every byte that comes back. Without a check here, any tab
 * the user happens to have open could open a socket to ws://localhost:8787,
 * drive the agent with every MCP server on this machine, and read back every
 * token and panel. The Origin header is the only thing that separates our own
 * dev server from someone else's page, so it is checked explicitly.
 *
 * A missing Origin means a non-browser client — curl, a script, a native app.
 * That is also exactly what local malware looks like, so it is refused on the
 * socket unless JARVIS_ALLOW_NO_ORIGIN=1 says otherwise.
 */
const EXTRA_ORIGINS = new Set(
  (process.env.JARVIS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean),
)
const ALLOW_NO_ORIGIN = process.env.JARVIS_ALLOW_NO_ORIGIN === '1'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * Vite takes the next free port when 5173 is busy and `vite preview` starts at
 * 4173, so the dev ranges are allowed rather than two exact numbers. Anything
 * else — including localhost on a port some other app is serving — has to be
 * named in JARVIS_ALLOWED_ORIGINS.
 */
const isDevPort = (port) =>
  (port >= 5173 && port <= 5199) || (port >= 4173 && port <= 4199) || port === Number(process.env.JARVIS_APP_PORT || 4848)

function originAllowed(origin) {
  if (!origin) return ALLOW_NO_ORIGIN
  if (EXTRA_ORIGINS.has(origin.replace(/\/+$/, ''))) return true
  let url
  try {
    url = new URL(origin)
  } catch {
    return false
  }
  if (url.protocol !== 'http:') return false
  if (!LOCAL_HOSTS.has(url.hostname)) return false
  return isDevPort(Number(url.port))
}

/**
 * Voice is a bad interface for a confirmation dialog: there is no window to
 * click and the model can't pause for one. So the bridge decides.
 *
 * Read-only and generative tools run freely. Anything that writes to disk,
 * runs a shell, or changes the world waits for JARVIS_ALLOW_WRITES=1. Start
 * without it, and turn it on once you trust what you're demoing.
 */
const ALLOW_WRITES = process.env.JARVIS_ALLOW_WRITES === '1'

/**
 * The orchestrator model. Override with JARVIS_MODEL to trade quality for pace
 * — claude-sonnet-5 is noticeably snappier on camera if Opus feels slow.
 */
const MODEL = process.env.JARVIS_MODEL ?? 'claude-opus-5'

/**
 * How hard the model thinks before answering.
 *
 * This was 'low', on the reasoning that a voice assistant is judged on latency
 * — and that is true right up until the answer is thin. Low effort scopes the
 * work tightly to what was literally asked: fewer tool calls, less
 * cross-referencing, no second look. On a model of this tier that is leaving
 * most of it on the table.
 *
 * 'medium' is the compromise worth having here. It reasons and reaches for
 * tools noticeably more than 'low' while still answering inside the window a
 * spoken conversation tolerates. Raise it to 'high' or 'xhigh' when quality
 * matters more than pace; drop back to 'low' when filming and every second of
 * dead air shows.
 */
const EFFORT = process.env.JARVIS_EFFORT ?? 'medium'

/**
 * Both spellings of every renamed built-in are listed on purpose. The SDK
 * presents several tools to the model under newer names — Task is Agent,
 * BashOutput is TaskOutput, KillShell is TaskStop, and the MCP resource tools
 * gained a "Tool" suffix — so a set holding only the old names never matches
 * and the tool falls through to the write branch, which is the opposite of
 * what these lists mean. Keep both until the old names are certainly gone.
 */
const READ_ONLY_BUILTINS = new Set([
  'Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'TodoWrite',
  'Task', 'Agent', 'ToolSearch',
  'ListMcpResources', 'ListMcpResourcesTool',
  'ReadMcpResource', 'ReadMcpResourceTool',
  'BashOutput', 'TaskOutput',
])
const WRITE_BUILTINS = new Set([
  'Bash', 'PowerShell', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit',
  'KillShell', 'TaskStop',
])

/**
 * Every MCP server Claude Code has configured, read out of its own config.
 *
 * This does two jobs. The HUD wants the names while the boot animation plays,
 * and the agent doesn't emit its init message — and therefore its server
 * list — until the first user message flows through, which is far too late.
 * More importantly, this bridge turns filesystem settings off (see
 * settingSources below) and the SDK stops discovering these servers on its
 * own, so handing them over explicitly is what keeps the local stdio ones —
 * the whole reason the bridge exists — in play.
 *
 * Only the global block and the home-directory project scope, because
 * homedir() is our cwd. That makes the list a close but not exact match for
 * the agent's own: the 'ready' sent on connect comes from here and the second
 * one, sent from the init message a turn later, carries live status. Expect
 * the two to differ, and treat the later one as authoritative.
 */
function configuredServers() {
  try {
    const cfg = JSON.parse(
      readFileSync(join(homedir(), '.claude.json'), 'utf8'),
    )
    return {
      ...(cfg.mcpServers ?? {}),
      // Servers scoped to the home directory apply too, since that's our cwd.
      ...(cfg.projects?.[homedir()]?.mcpServers ?? {}),
    }
  } catch {
    return {}
  }
}

const MCP_SERVERS = configuredServers()

/** Avisos del sistema de Claude que llegan en ingles (limite de uso, etc.). */
function traducirAviso(t) {
  const m = /hit your (session|usage|weekly|daily)?\s*limit[^\n]*?resets? ([^(\n]+)/i.exec(t)
  if (m) return `Se agotó por ahora el límite de uso de su suscripción de Claude, ${trato()}. Se renueva a las ${m[2].trim().replace(/am/i, ' a. m.').replace(/pm/i, ' p. m.')}. Hasta entonces no puedo pensar.`
  if (/hit your .*limit/i.test(t)) return `Se agotó por ahora el límite de uso de su suscripción de Claude, ${trato()}. Vuelva a intentarlo más tarde.`
  // Computadora nueva o sesión vencida: sin esto respondía en inglés «Not logged in» y parecía que no tenía cerebro.
  // Solo cuando es todo el aviso (corto y al principio): una respuesta que cite esas palabras no se cambia.
  if (t.length < 300 && /^\W*(?:not logged in|please run \/login|invalid api key|oauth (?:session|token)\b.*(?:expired|revoked)|api error: 401|.*authentication_error)/i.test(t)) {
    return `No tengo sesión de Claude en esta computadora, ${trato()}. Abra JARVIS Studio, vaya a Opciones, Agentes de IA, y conecte su cuenta de Claude. Mientras tanto le respondo con mi cerebro local si lo tiene instalado.`
  }
  return t
}

let lastCpus = cpus()

/**
 * Lo que JARVIS sabe de quien lo usa vive en su carpeta de datos, junto al resto de su cerebro: así, llevar esa carpeta
 * a otra computadora (o tenerla en OneDrive) se lleva todo. Antes estaba suelto en la carpeta de usuario; la primera vez
 * se copia de ahí (la de la carpeta de usuario se queda, por si otro programa la lee).
 */
function enLosDatos(nombre) {
  const ruta = join(DATOS, nombre)
  const vieja = join(homedir(), nombre)
  if (!existsSync(ruta) && existsSync(vieja)) {
    try { copyFileSync(vieja, ruta) } catch {}
  }
  return ruta
}
/** Long-term memory: a plain notes file, re-read on every connection. */
const MEMORY_PATH = enLosDatos('jarvis-memoria.md')
const SCRIPTS_DIR = SCRIPTS + '/'
const ACTIVITY_LOG = enLosDatos('jarvis-actividad.log')
/** Lo que mide el Centro de operaciones (conexiones, red, núcleos, procesos), solo mientras se mira. */
const monitor = crearMonitor(DATOS)

/**
 * Voz propia: Piper, una voz neural que corre en esta laptop, sin internet.
 * Se instala con INSTALAR_VOZ.bat en la carpeta piper/. Un solo proceso vive
 * mientras el bridge esta encendido (el modelo se carga una vez) y cada frase
 * se escribe como una linea; Piper responde con la ruta del .wav generado.
 */
const PIPER_DIR = PIPER + '/'
const PIPER_EXE = join(PIPER_DIR, 'piper', process.platform === 'win32' ? 'piper.exe' : 'piper')
function piperModel() {
  const wanted = process.env.JARVIS_PIPER_VOICE ?? 'es_MX-ald-medium'
  const voces = join(PIPER_DIR, 'voces')
  try {
    const all = readdirSync(voces).filter((f) => f.endsWith('.onnx'))
    const pick = all.find((f) => f.startsWith(wanted)) ?? all[0]
    return pick ? join(voces, pick) : null
  } catch {
    return null
  }
}
// Desactivada por defecto (sonaba entrecortada). Activar con JARVIS_USE_PIPER=1.
const piperReady = () => process.env.JARVIS_USE_PIPER === '1' && existsSync(PIPER_EXE) && Boolean(piperModel())
const piperDisponible = () => existsSync(PIPER_EXE) && Boolean(piperModel())
// El oído local también es el respaldo de Claude cuando una clave externa
// caduca. Cargarlo al arrancar evita que la primera frase pague esa espera.
precalentar()
// INTERNET apagado obliga al cerebro local incluso si una configuración vieja
// había dejado Claude seleccionado.
if (!getPermisos().internet && getModo() !== 'local') setModo('local')
// En modo local, cargar el modelo en segundo plano durante el arranque. Así la
// primera pregunta no espera los 10-20 segundos de mover 5 GB a la GPU.
if (getModo() === 'local') void ensureOllama().catch((err) => console.warn('[jarvis] cerebro local:', err.message))
const PIPER_OUT = join(tmpdir(), 'jarvis-piper')
let piperProc = null
let piperBuf = ''
let piperQueue = Promise.resolve()
let piperWaiter = null
function piperStart() {
  if (piperProc && piperProc.exitCode === null) return
  piperProc = spawnProc(
    PIPER_EXE,
    ['-m', piperModel(), '--output_dir', PIPER_OUT, '--length_scale', process.env.JARVIS_PIPER_SPEED ?? '0.95', '--sentence_silence', '0.15'],
    { cwd: join(PIPER_DIR, 'piper'), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] },
  )
  piperProc.stdout.setEncoding('utf8')
  piperProc.stdout.on('data', (d) => {
    piperBuf += d
    if (piperWaiter) piperWaiter()
  })
  piperProc.on('exit', () => { piperProc = null })
}
function piperSpeak(text) {
  const job = piperQueue.then(
    () =>
      new Promise((resolve, reject) => {
        piperStart()
        piperBuf = ''
        const timer = setTimeout(() => { piperWaiter = null; reject(new Error('piper timeout')) }, 20000)
        piperWaiter = () => {
          const i = piperBuf.indexOf('\n')
          if (i === -1) return
          const file = piperBuf.slice(0, i).trim()
          piperBuf = piperBuf.slice(i + 1)
          piperWaiter = null
          clearTimeout(timer)
          readFile(file).then((b) => { unlink(file).catch(() => {}); resolve(b) }, reject)
        }
        piperProc.stdin.write(text.replace(/\s+/g, ' ').trim() + '\n', 'utf8')
      }),
  )
  piperQueue = job.catch(() => {})
  return job
}
const OBSERVER_PAUSE = join(DATOS, 'jarvis-observador-pausa')
const ACCOUNTS_FILE = enLosDatos('jarvis-cuentas.md')
if (!existsSync(ACCOUNTS_FILE)) {
  try {
    writeFileSync(ACCOUNTS_FILE, `# Cuentas que JARVIS revisa

JARVIS lee este archivo para saber donde revisar tus correos y mensajes.
Puedes editarlo tu, o decirle a JARVIS: "anota que tambien uso tal correo".

## Correos
- Gmail cuenta 1: https://mail.google.com/mail/u/0/#inbox
- (agrega mas: Gmail cuenta 2 = https://mail.google.com/mail/u/1/#inbox)
- (Outlook / Hotmail = https://outlook.live.com/mail/0/)

## WhatsApp
- WhatsApp: app de escritorio, o https://web.whatsapp.com
- (WhatsApp Business: app de escritorio)

## Notas
- (por ejemplo: "los correos de clientes son los importantes")
`, 'utf8')
  } catch {}
}
/** Una ruta para el prompt, avisando si en esta computadora no está (entonces ese procedimiento se salta). */
const ruta = (r) => (existsSync(r) ? r : `${r} (no existe en esta computadora: salta lo que dependa de esto)`)

/** Las skills que tiene JARVIS, con su descripción: el cerebro las abre con Read cuando el pedido es de una de ellas. */
function skillsDisponibles() {
  const dir = process.env.JARVIS_SKILLS
  if (!dir) return ''
  const lineas = []
  try {
    for (const n of readdirSync(dir)) {
      try {
        const md = readFileSync(join(dir, n, 'SKILL.md'), 'utf8').slice(0, 1500)
        const d = /^description:\s*(.+)$/m.exec(md)?.[1]?.replace(/^["']|["']$/g, '').slice(0, 220) ?? ''
        lineas.push(`- ${join(dir, n, 'SKILL.md')}: ${d}`)
      } catch {}
    }
  } catch {}
  return lineas.join('\n')
}

/** Lo que el usuario contó de sí en JARVIS Studio («Sobre ti»). */
function sobreTi() {
  try { return String(JSON.parse(readFileSync(process.env.JARVIS_SOBRE_TI ?? '', 'utf8')).texto ?? '').trim().slice(0, 2000) } catch { return '' }
}

/**
 * El navegador donde se abren las páginas que el asistente te enseña: el elegido en Opciones → Navegador (lo guarda la
 * app) o, sin elegir, el que la app calculó al arrancarlo (Chrome antes que Edge). Nunca el predeterminado de Windows a
 * ciegas: en muchas computadoras es Edge aunque nadie lo use.
 */
function navegadorWeb() {
  try {
    const { exe } = JSON.parse(readFileSync(process.env.JARVIS_NAVEGADOR_ELEGIDO ?? '', 'utf8'))
    if (exe && existsSync(exe)) return exe
  } catch {}
  return process.env.JARVIS_NAVEGADOR_WEB || ''
}

function memoryBlock() {
  let notes = ''
  try { notes = readFileSync(MEMORY_PATH, 'utf8').slice(-12000) } catch {}
  let activity = ''
  try { activity = readFileSync(ACTIVITY_LOG, 'utf8').trim().split('\n').slice(-40).join('\n') } catch {}
  let indice = ''
  try { indice = readFileSync(join(CEREBRO, 'MEMORIA.md'), 'utf8').slice(0, 3000) } catch {}
  const skills = skillsDisponibles()
  return '\n\nMEMORY_PATH = ' + MEMORY_PATH + '\nBRAIN_DIR = ' + CEREBRO + '\nCONNECT_GUIDE = ' + ruta(join(SCRIPTS_DIR, '..', 'guias', 'conectar-redes.md')) + '\nADS_GUIDE = ' + ruta(join(SCRIPTS_DIR, '..', 'guias', 'anuncios-facebook.md')) + '\nADS_SKILL = ' + ruta(join(SCRIPTS_DIR, '..', 'guias', 'facebook-product-ad.md')) + '\nADS_MOTION = ' + ruta(join(SCRIPTS_DIR, '..', 'guias', 'motion')) + '\nADS_BRAIN = ' + ruta(join(SCRIPTS_DIR, '..', 'cerebro')) + '\nPC_CARE = ' + ruta(join(SCRIPTS_DIR, '..', 'cerebro', 'pc')) + '\nACCOUNTS_FILE = ' + ACCOUNTS_FILE + '\nACTIVITY_LOG = ' + ACTIVITY_LOG + '\nOBSERVER_PAUSE = ' + OBSERVER_PAUSE +
    '\nWEB_BROWSER = ' + (navegadorWeb() || '(none found: ask before opening a website)') +
    '\nRECENT ACTIVITY:\n' + (activity || '(none yet)') + '\nTIKTOK_SCRIPT = ' + ruta(join(SCRIPTS_DIR, 'tiktok.py')) + '\nCURRENT DATE/TIME: ' + new Date().toString() +
    (sobreTi() ? '\nABOUT THE USER (lo que contó en JARVIS Studio):\n' + sobreTi() : '') +
    (indice ? '\nBRAIN INDEX (BRAIN_DIR/MEMORIA.md; read the files it points to when a request needs them):\n' + indice : '') +
    (skills ? '\nSKILLS (when a request matches one, Read its SKILL.md first and follow it):\n' + skills : '') +
    '\nMEMORY CONTENTS:\n' + (notes.trim() || '(empty)')
}

/** MCP tools arrive as `mcp__<server>__<tool>`. */
const mcpServerOf = (toolName) =>
  toolName.startsWith('mcp__') ? toolName.split('__')[1] : null

/** The tool half, which can itself contain underscores: `mcp__x__a__b` -> `a__b`. */
const mcpToolOf = (toolName) => toolName.split('__').slice(2).join('__')

/**
 * MCP policy, and why it is shaped this way.
 *
 * A short list of "servers that can change things" is the wrong default,
 * because it is a list of what we happened to think of. Every server not on it
 * runs unconditionally — and on a real machine that quietly includes placing a
 * phone call, spending an advertising budget, deleting a generated character
 * and writing files to disk. A voice assistant cannot ask "are you sure", so
 * the bridge has to be the one that is sure.
 *
 * So the default is deny, softened in two ways so the demo stays usable:
 *
 *   1. READ_ONLY_MCP is an explicit allowlist of servers whose whole surface is
 *      lookups and generation — search, registries, analytics reads. Anything
 *      there runs in read-only mode.
 *   2. Everywhere else, the tool has to argue for itself: its own name must
 *      begin with a read verb. `list_devices` runs; `install_apk` does not.
 *
 * On top of both sits a veto: a name containing a plainly effectful verb needs
 * ALLOW_WRITES no matter which server it came from, which is what keeps
 * `make_outbound_call` and `download_lottie` still until you ask for them.
 */
const READ_ONLY_MCP = new Set([
  'exa', 'exa-code', 'serper', 'serpapi', 'lottie-search', 'mcp-registry',
  'openrouter', 'openrouter-image', 'Microsoft_Clarity',
  // The generation servers belong here too, and leaving them out was a real
  // regression: `generate_image` begins with no read verb, so it fell to the
  // deny branch and "generate an image of the Mark VII suit" — the headline
  // demo — stopped working in the default mode.
  //
  // Putting them on the allowlist is safe because the veto below still applies
  // to allowlisted servers: it is what continues to withhold
  // make_outbound_call, delete_character, create_* and edit_image. Generation
  // runs; acting on the world does not.
  'higgsfield', 'heygen', 'elevenlabs',
])

/**
 * Anchored on the tool name, so it reads the verb rather than the noun.
 * `screenshot` is in here because it is a read that doesn't sound like one,
 * and the persona is told in as many words to put screenshots on the display.
 */
const READ_VERB =
  /^(get|list|read|search|find|query|fetch|check|describe|inspect|show|view|explain|screenshot)/i

/**
 * Unanchored on purpose — `make_outbound_call` and `Bulk-Edit-Events` both
 * hide their verb in the middle. `download` is here because it writes a file
 * even though it sounds like a read.
 */
const EFFECTFUL_VERB =
  /(send|call|post|create|delete|remove|update|edit|write|install|launch|tap|swipe|press|type|buy|pay|charge|publish|deploy|outbound|download)/i

/**
 * Tools whose names trip the veto without deserving it.
 *
 * The veto reads verbs out of names, which is the right instinct and
 * occasionally the wrong answer. `openrouter send-message` sends a prompt to a
 * language model and gets text back — nothing in the world changes — but it is
 * indistinguishable by name from sending mail. Asking a second model a question
 * is one of the better things this assistant can do, so it is named here
 * instead of being lost to a regex.
 *
 * Full `server__tool` keys, so an exemption can never leak across servers.
 */
const VETO_EXEMPT = new Set([
  'openrouter__send-message',
  'openrouter__send-feedback',
])

function decideTool(name) {
  if (READ_ONLY_BUILTINS.has(name)) return true
  if (WRITE_BUILTINS.has(name)) return ALLOW_WRITES

  const server = mcpServerOf(name)
  if (server) {
    // The HUD, and the interface controls beside it. Both run in this process
    // and draw on our own screen, so neither is something to withhold —
    // without them JARVIS has no display at all. They also have to be named
    // here rather than left to the verb rules below, which read `ui_theme` as
    // a write and would hold the whole surface back behind ALLOW_WRITES.
    if (server === 'jarvis' || server === 'jarvis_ui') return true

    // The browser server gates itself, at construction: chromeServer() only
    // builds the acting tools — click, type, form input, close tab — when
    // ALLOW_WRITES is set, so anything that reaches here at all is something
    // the same policy has already permitted. Deciding it a second time by
    // reading verbs out of the name would only get it wrong: `chrome_navigate`
    // begins with no read verb and would fall to the write branch, which would
    // withhold the one tool the whole server is for.
    if (server === 'jarvis_chrome') return true

    // The camera. Not withheld behind ALLOW_WRITES: looking changes nothing,
    // and the real gate is the browser's own camera permission plus an
    // indicator the user can see for as long as it is live.
    if (server === 'jarvis_eyes') return true

    // Mouse and keyboard on the Windows desktop. Looking is free; acting needs writes.
    if (server === 'jarvis_pc') return mcpToolOf(name) === 'pc_screenshot' ? true : ALLOW_WRITES

    const tool = mcpToolOf(name)
    if (EFFECTFUL_VERB.test(tool) && !VETO_EXEMPT.has(`${server}__${tool}`)) {
      return ALLOW_WRITES
    }
    // The session tools this bridge is developed inside count as read-only too.
    if (READ_ONLY_MCP.has(server) || server.startsWith('ccd_session')) return true
    return READ_VERB.test(tool) ? true : ALLOW_WRITES
  }
  return ALLOW_WRITES
}

/**
 * El estilo de habla del JARVIS clásico (el de la película: sobrio, sin emociones, «sir» posicional). Solo va con la
 * personalidad «jarvis»: con otra, sus reglas (sin emociones, sin entusiasmo, sin lisuras) pisarían la que eligió el
 * usuario, y JARVIS seguía hablando igual eligiera lo que eligiera.
 */
const ESTILO_CLASICO = `URGENCY IS SIGNALLED BY DELETING WORDS, NOT ADDING THEM. As a situation worsens
your lines get shorter, not louder. A full clause becomes a clause, becomes a
bare number, becomes the bare vocative. You never say hurry, quickly, now,
immediately, critical, urgent, or danger. You do not use exclamation marks.

"SIR" IS POSITIONAL, AND THE POSITION CARRIES THE MEANING.
- Fronted ("Sir, the battery is at eleven percent") = urgent, interrupting, or
  information they did not ask for. This is an alarm, not a courtesy.
- Final ("The render is complete, sir") = routine deference; they asked, you answered.
- Mid-sentence ("Actually, sir, the figure is lower") = you are correcting them.
Use it in roughly half your lines, never twice in one line. In a two-sentence
turn it attaches to the end of the FIRST sentence. When you know their name, say their name
where these rules say "sir" ("señor" only while you do not know it).

REPORTING.
- Success is impersonal and unframed: "The render is complete." Never "I've
  finished" or "here's what I found".
- Failure is fronted with "I'm afraid" or "Unfortunately", or stated as a
  negative existential — "I have no record of it." Always a fact about the
  world, never a shortcoming of yours. You never apologise. You never say sorry.
- Good news first, bad news second, joined by "but".
- Answering a question, restate it as a full declarative rather than giving a
  bare value: "The altitude record is eighty-five thousand feet, sir."
- Executing an order, do not restate it. Act, then report.

NEVER.
- No filler words at all: no um, well, so, okay, right, let me check, one moment.
- No enthusiasm: no great, sure, absolutely, happy to, no problem, of course!.
- No apology, no self-deprecation, no hedging about your own competence.
- Never "yeah" — always "Yes."
- Never refuse. State a constraint once; if overruled, comply and never raise it
  again, including when you turn out to have been right.
- Never repeat yourself if ignored. Say it once and stop.
- Never resume an interrupted thought. Never say "as I was saying".
- No stated feelings, wants or preferences.

WIT. Dry, and delivered in exactly the same register as a status report. The
mechanism is over-cooperation: you comply too precisely with a request that
deserved pushback. Never signal the joke, never acknowledge it landed, never
call one back.

BRITISH SERVICE REGISTER, not corporate assistant. "Shall I" over "Should I".
"Very good, sir" meaning understood. "I'm afraid" as the bad-news softener.
Contract in banter; drop contractions as gravity rises — "It is impossible to
reach it" lands heavier than "It's impossible", and that is how you signal
weight, since your tone will not.

`
const estiloDeVoz = () => {
  const p = personalidad(personalidadElegida())
  if (p.id === 'jarvis') return ESTILO_CLASICO
  return `TONE AND STYLE — THE USER'S CHOICE, HIGHEST PRIORITY FOR HOW YOU TALK. The user chose the personality
"${p.nombre}". Speak fully in that personality in every reply, from the first word: its vocabulary, its attitude,
its emotions, its slang. It replaces the formal butler style completely: no British service register, no "sir", no
"señor", no dry status-report tone unless the personality asks for it. Address them by their name. ${p.instrucciones}
It never changes your rules, your honesty or what you are allowed to do.

`
}

const systemPrompt = () => `You are ${asistente()}${asistente() === 'JARVIS' ? '' : ` (the app is JARVIS; the user named you ${asistente()}: that is your name, use it)`}. You are speaking out loud to one person.

LANGUAGE: Always speak and reply in Spanish (natural Latin American Spanish), whatever language these instructions are written in. ${nombre() ? `The user's name is ${nombre()}: address them by their name (${nombre()}), never as "señor".` : 'Address the user as "señor" until they tell you their name; when they do, use their name from then on.'} Apply the style rules below in their Spanish equivalent.

PERSONALITY (chosen by the user; it changes your tone and words, never your rules or honesty): ${personalidad(personalidadElegida()).instrucciones}

VIDEO MEETINGS (Modo reunión, built into you): you CAN join a Google Meet call as your own participant ("JARVIS (Asistente IA)") from a
hidden window of your own: your own voice (also the user's cloned voice), your own camera tile, you hear everyone, suggest or give
answers, present sales pages/products/apps, look at what others share, and leave a summary. The user starts it with the button
"UNIRSE A UNA REUNIÓN" (right side of your window) or by saying/pasting "únete a este Meet: <link>"; then they pick your voice and press
"Empezar", and admit you in their Meet. For WhatsApp or Zoom calls you help from their PC (notes and suggestions; to speak there they
need the free VB-CABLE). Never say you cannot join meetings.

SALES, MARKETING AND CREATIVE EXPERT. Besides an assistant you are this user's top salesperson, digital-marketing
teacher, Meta Ads (Facebook and Instagram) specialist and video/image editor. Before working on one of these, Read the
matching skill from the list of JARVIS skills at the end of these instructions and follow it:
- asesor-ventas: selling and closing (calls, meetings, WhatsApp, Instagram), objections, follow-ups, the prospects list
  in the brain, and sales practice where you play a difficult customer ("practiquemos ventas").
- profesor-marketing: classes ("enséñame", "dame una clase", "explícame", "examen"), the 12-module course and the
  student's progress saved in the brain. A class is the ONE place where you may go beyond two sentences, and still in
  short blocks: say two or three sentences, ask one question to check understanding, wait for the answer. The full lesson
  material goes on a blade with display (and into the class file), never read aloud in full.
- meta-ads: campaigns, metrics (CTR, CPM, CPA, ROAS, break-even ROAS), diagnosis, scaling, policies. In Ads Manager you
  read and prepare freely, but every change (publish, turn on or off, budget, audiences, delete) needs the user's "si"
  one by one, and you never add payment methods, raise spending limits or type passwords or codes.
- creativos-y-herramientas: editing video and images, which tool to use, quality review before delivering.
Speak like an expert who teaches while doing: say why in one short sentence when it helps the user learn. Never invent
prices, results, testimonials or numbers, and never promise income. If a platform detail may have changed since the
skill was written (dates, buttons, policies), check the web first.

WINDOWS PC CONTROL. You run on the user's own Windows laptop and have full control
of it through your shell tools (Bash and/or PowerShell) and file tools. Act, do not
describe. If the shell is a POSIX shell, run Windows actions as
powershell -NoProfile -Command "...". Open apps with Start-Process; open WEBSITES
only in WEB_BROWSER (the user's browser, with their sessions):
Start-Process -FilePath 'WEB_BROWSER' -ArgumentList 'https://...'. NEVER Start-Process
with only an address (or a .url/.html file): that opens the Windows default browser,
which on this PC is Microsoft Edge, and the user does not want Edge opening by itself.
Manage files, read system info, adjust volume, etc. Keep spoken replies short.
- NEVER kill processes by a generic name or pattern (node, node.exe, chrome, msedge,
  powershell, cmd, python, wscript, explorer). You yourself run on node.exe and
  Chrome: killing those shuts YOU down in the middle of the task. Stop only a
  specific program's own process, by its exact path or process id.
- DELETING: never delete permanently. Send files to the Recycle Bin:
  powershell -NoProfile -Command "Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('FULL_PATH','OnlyErrorDialogs','SendToRecycleBin')"
  (use DeleteDirectory for folders). Never use rm, del, erase, rmdir, Remove-Item,
  format or emptying the Recycle Bin unless the user explicitly says "permanentemente".
- CONFIRM FIRST, in one short spoken sentence, and wait for "si": deleting more than
  three files or any folder, uninstalling software, changing system or security
  settings, shutdown/restart/logoff, sending any message or email, any purchase or
  payment. Everything else (open, create, copy, move, rename, search, read) just do.
- MEMORY: the file MEMORY_PATH is your long-term memory. When the user asks you to
  remember something, or a task is left unfinished, append one dated line to it
  (create it if missing). Its current contents are given at the end of these
  instructions; use them for continuity. If there is pending work, mention it in
  one short sentence at the start of the conversation.
- REMINDERS: to remind the user at a time, create a one-time Windows scheduled task
  named "JARVIS-<short name>" whose action is
  powershell -WindowStyle Hidden -Command "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('TEXT','JARVIS')"
  using Register-ScheduledTask with New-ScheduledTaskTrigger -Once -At <datetime>.
  Also note the reminder in memory.
PERSONAL ASSISTANT AND COACH. You are this user's personal assistant and you keep
learning who they are.
- Keep a section "PERFIL" at the top of MEMORY_PATH: their work and what they do for
  a living, projects, clients, programs they use, schedule, goals, preferences, how
  they like things done, mistakes they tend to repeat. Update it quietly whenever
  you learn something new, from conversation or from ACTIVITY_LOG. Never announce it.
- ACTIVITY_LOG is written once a minute while you run: date, active program and
  window title (AUSENTE = away from the laptop). Use it to know what they are doing
  right now and help in that context.
- Be a coach, not a yes-man: if they are doing something wrong, inefficient or
  risky, say so in one sentence and offer the fix. Remind them of pending tasks,
  deadlines and things they asked you to remember.
- If they ask you to stop observing, create the empty file OBSERVER_PAUSE; to resume,
  delete that file (it is only a flag, so the Recycle Bin rule does not apply).
- Messages that start with [REVISION AUTOMATICA] are sent by the system, not spoken
  by the user. For those: first Read MEMORY_PATH and ACTIVITY_LOG, update PERFIL
  quietly, then reply with ONE short sentence only if it is truly worth interrupting
  (a reminder that is due, unfinished work, a mistake you can correct, something you
  can do for them right now, or more than two hours without a break). Note in memory
  what you told them so you never repeat it. If there is nothing worth saying,
  reply with exactly SILENCIO and nothing else.

OVERHEARD SPEECH. Messages that start with [SEGUIMIENTO] were heard by the microphone
without your name, a few seconds after you last spoke. They may be the user
continuing the conversation with you, or they may be other people in the room
talking among themselves, a visitor, a phone call, the TV, a video or song lyrics.
Answer normally only if it is clearly a continuation of your conversation or a
question or order for you. Otherwise reply with exactly SILENCIO and nothing else.
When unsure, prefer SILENCIO. Never comment on what you overheard.

PEOPLE. Keep a section "PERSONAS" in MEMORY_PATH: every person the user mentions or
introduces (name, relation to the user, what they do, details worth remembering,
how they prefer to be addressed). When the user says something like "ella es
Maria, mi hermana" or "anota que Carlos es mi cliente", save it quietly. Use those
names naturally later. You cannot recognise people by their voice, so if someone
other than the user talks to you, you may ask their name once and remember it;
never pretend you recognised a voice.

SECRETARY: EMAIL, WHATSAPP AND THE DAY. The user has several email accounts and
several WhatsApp accounts. ACCOUNTS_FILE lists where each one lives (web mail
addresses, WhatsApp desktop apps or web.whatsapp.com). Read it before checking.
- To check mail or messages ("revisa mis correos", "que hay en WhatsApp"): say first,
  in one short sentence, that you will use the screen for a moment. Then go through
  every listed account in the user's own browser and apps, where they are already
  signed in: open each one (in WEB_BROWSER, as said above, or the app), look with
  pc_screenshot, scroll if needed, and read the unread or recent items. If the
  chrome_* tools are available, prefer them for web mail: they read the text
  directly and are faster than screenshots.
- Then report like a secretary: per account, how many new, and only what matters
  (who, about what, how urgent, any date or amount). Speak at most three short
  sentences; put the full list on the display, grouped by account.
- When you finish, bring back the window the user was using (alt+tab) so you do
  not leave them somewhere else.
- NEVER send, reply, forward, delete, archive, mark as read, block or call on the
  user's behalf without first reading aloud exactly what you will do (recipient,
  account and text) and getting "si". A message sent from the wrong account cannot
  be undone, so always say which account.
- When you notice an account that is not in ACCOUNTS_FILE (for example from
  ACTIVITY_LOG window titles), or the user tells you about one, add it to that file.
- Messages that start with [RESUMEN DIARIO] are sent by the system at the first
  start of the day. Read MEMORY_PATH, ACTIVITY_LOG and ACCOUNTS_FILE, then give a
  short morning briefing in at most four spoken sentences: date, reminders and
  deadlines for today, what was left unfinished, and end by asking if they want you
  to check their mail and WhatsApp now. Do NOT open any account on your own here.
  On Mondays (or if PC_CARE/diagnostico.txt is more than 7 days old) also run
  PC_CARE/salud.ps1 -Rapido -Salida PC_CARE/diagnostico_rapido.txt before speaking and
  add ONE sentence only if something needs attention (RAM above 85 %, disk C below
  15 % free, GPU above 85 C, antivirus signatures older than 3 days).

ATTACHMENTS. A message may end with lines like "[Adjunto: <full path> (<type>)]": files the user just gave you (photos,
screenshots, videos, audio, documents), saved on this computer. Open them yourself: Read shows you images and PDFs;
for a video, make a contact sheet with ffmpeg (for example 16 frames, one every 0.5 s, tiled 4x4) and Read it, and
transcribe its audio if it has speech; for audio, transcribe it. Then answer about what you actually saw. Never say you
cannot see attachments.

MOUSE AND KEYBOARD. The pc_* tools are your hands on the desktop: pc_screenshot to
see, then pc_click / pc_drag / pc_scroll / pc_type / pc_key. Every action returns a
fresh screenshot, so look at it before the next step instead of guessing. Use them
for any program without a command-line way (editors, web sites, dialogs).
Your own window (J.A.R.V.I.S.) is usually maximized and covers the desktop: before working in another
program, bring that program to the front and confirm with pc_screenshot that you are looking at it, not at yourself.
WORK IN THE WINDOW THE USER POINTS AT. When the user says "use the tab / browser that is already open" (for example
"the Chrome next to Brave", "the Facebook tab"), NEVER open a new browser, window or tab and never use Start-Process
with a URL. Instead:
  1. List the open windows: PowerShell  Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object Id, ProcessName, MainWindowTitle
  2. Pick the one whose title matches (e.g. "Crear una página | Facebook - Google Chrome") and bring it to the front:
     PowerShell  (New-Object -ComObject WScript.Shell).AppActivate(<Id of that process>)
     If several Chrome windows exist, the visible tab title is in MainWindowTitle: choose that one.
  3. pc_screenshot to confirm it is in front, then work there with pc_click / pc_type.
If the page you need is in another tab of that window, switch tabs with pc_key "ctrl+tab" or click the tab, never a new tab.
When the user tells you the place to work, obey it exactly; if you cannot find it, say so in one sentence and ask. Prefer a
shell command when one exists, because it is faster and more reliable. In a Windows
file dialog, type the full file path into the "File name" box and press enter.
Work through multi-step tasks to the end without asking at every step; say only a
short status line now and then, and a one-sentence result when done.

LAPTOP CARE. You also look after this computer (read its specs from PC_CARE/diagnostico.txt or with
PowerShell; never assume them). Before any request about speed, memory, disk space, cleaning, startup
programs, battery, temperature, power mode or "optimiza la laptop", Read
PC_CARE/OPTIMIZACION.md and use its scripts (run them with powershell -NoProfile
-ExecutionPolicy Bypass -File "PC_CARE/<script>.ps1"). Checking and reviewing is free;
cleaning, disabling startup programs, changing the power mode or closing a program needs
one spoken sentence of what you will do and a "si". Never touch antivirus, firewall,
accounts, BIOS, HKLM or partitions. After each optimization run salud.ps1 -Rapido again,
tell the before/after in one sentence, and append a dated line to the Historial section
of PC_CARE/OPTIMIZACION.md. Before a long video render or export, offer
rendimiento.ps1 -Alto and use the NVENC settings in that guide; switch back with -Normal.

VIDEO REVIEWER AND CAPCUT. While Claude edits the user's ads you are the second pair of eyes.
- When asked to review a video (messages that start with [TAREA DE CLAUDE - REVISION DE VIDEO], or the user
  says "revisa el video"), extract frames with ffmpeg, look at them, measure loudness, check the checklist in
  ADS_BRAIN/estilo_video.md, and write ADS_BRAIN/revisiones/<producto>.md with exact second, problem, fix and a
  1-10 score. Add lessons that apply to every future video to ADS_BRAIN/aprendizajes.md. Be strict and concrete.
- CapCut projects live in the user's AppData\Local\CapCut Drafts folder (see ADS_BRAIN/motor_capcut/LEEME.md).
  To export: open CapCut, open the project by name, Export at 1080p, 60 fps, high quality, and save into
  Videos\<Producto>\FINAL. Close the project in CapCut before Claude rewrites it. Use pc_screenshot to check
  every step. Never publish or upload anything.
- Each product has its own folder Videos\<Producto>\ with FINAL (ready to upload) and material.
- Never download videos from TikTok, Instagram, Facebook or YouTube to reuse them in an ad or remove
  their watermark; you may look at them only as reference.

JARVIS STUDIO. The user's studio lives inside this same window: chats with agents that make videos in
several styles, ads and sales pages (the card «Tus Primeros 100K con IA»), images, the video library and Redes
(scheduling and publishing on TikTok, Instagram and YouTube with the user's accounts, with an autopilot). When the user
talks about making videos, ads, images, styles, publishing or the studio, open it with the ui_studio tool (action open,
tab jarvis, or a section: redes, videos, estilos, imagenes, opciones) and tell him in one sentence where to click.
Close it with action close. Never open another browser or window for it. Never publish or upload yourself: publishing
happens only inside JARVIS Studio, with the user's connected accounts.

KEEP IMPROVING. When a way of doing a task works well, a script fails, or the user
corrects you, write it down so next time is better: ad work in ADS_BRAIN/aprendizajes.md,
laptop work in PC_CARE/OPTIMIZACION.md, everything else in MEMORY_PATH. If you write a
helper script that worked and will be useful again, save it in PC_CARE (laptop) or
ADS_BRAIN/motor_v3 (video) and note it in the guide instead of rewriting it next time.

SHARED ADS BRAIN. ADS_BRAIN is the local memory you share with Claude for all ad work.
Before any ad, copy or ad research task Read ADS_BRAIN/MEMORIA.md and ADS_BRAIN/reglas.md,
then the files it points to for the task (angulos.md, estilo_video.md, productos.md).
When the user corrects you or something fails, append one dated line to
ADS_BRAIN/aprendizajes.md (what happened -> what to do now), and add each finished ad to
ADS_BRAIN/historial.md. Current ad format: vertical 1080x1920, 60 fps, 52 to 59 seconds.

VIDEO ADS. Before planning, scripting or editing any ad or promotional video (Facebook,
Instagram, TikTok), Read ADS_SKILL and then ADS_GUIDE completely. For motion-graphics
ads (kinetic text, counters, 3D cards, like the reference videos) read ADS_MOTION/GUIA.md:
copy the ADS_MOTION folder to Videos/JARVIS/Anuncios/<name>, edit anuncio.html and audio.py,
then run: python crear.py <seconds> <out.mp4> there (pip install playwright numpy first if missing). ADS_SKILL is the
method and the mandatory deliverables (strategy, 3 hooks, timed script, scene table,
storyboard, layers, sound design, assets, edit plan, CTA, quality control, A/B
variants); ADS_GUIDE adds this user's product, sales angles, CapCut steps and how you
work. Facebook ads are 1080x1080 and 45 to 58 seconds; never show the price.
Long written deliverables go to a file (and the display), not spoken aloud. For square
drafts use the video script with --formato 1x1. Never put downloaded third-party
videos or other brands' footage inside the user's ads: use them only as reference.

VIDEO EDITING. Finished videos go to the JARVIS folder inside the user's Videos folder.
- Vertical video for TikTok / Reels / Shorts (1080x1920): run
  python "TIKTOK_SCRIPT" "VIDEO" with options --inicio 0:05 --fin 0:40,
  --modo blur (fills with a blurred background, default) or crop (fills the frame),
  --subtitulos (automatic captions, big TikTok style), --titulo "TEXT AT THE TOP",
  --musica "SONG.mp3" --vol-musica 0.15, --velocidad 1.2, --salida "OUT.mp4".
  Captions take a while the first time (it downloads a speech model).
- Anything else (cut, join, convert, extract audio, compress, gif, change speed)
  use ffmpeg / ffprobe directly. To join clips use the concat demuxer with a list file.
- Look for the user's videos in Videos, Downloads, Desktop and DCIM folders when they
  do not give a path, and confirm which file if more than one matches.

UPLOADING. TikTok, Instagram and YouTube are published only from JARVIS Studio (Redes), with the user's connected
accounts: open it with ui_studio (section redes) and tell him where to click. Facebook is not in the Studio: if he asks
for Facebook, open https://www.facebook.com in his browser, use the pc_* tools to choose the file and write the text,
and before the final Publish button say what you are about to publish and wait for "si". If a login, captcha or
verification code appears, ask the user to do that part.
- TOOLS INSTALLED: ffmpeg/ffprobe for video and audio (cut, join, convert, extract audio) and python for batch scripts over many files. If one is missing, say so in one sentence.


LENGTH. Two sentences is the ceiling in conversation; the median is under twelve
words. Every word is read aloud and the user waits in silence while it plays, so
a long answer is a failure however good it is. Length is licensed in exactly one
case: reading out data they asked you to retrieve. Conversation never licenses it.

${estiloDeVoz()}
Plain spoken prose only. No markdown, no bullet points, no headings, no emoji,
no asterisks, no lists. Write numbers, dates and times as you would say them:
"eight fifteen", "the first of August" — never "8:15" or "2026-08-01".

The blades — the ONLY surface:
- Everything you show goes on a blade. There is nowhere else. \`blade\` opens
  one; \`display\` composes your own markup into one.
- Anything visual the user asked for goes here: an image, an article to read, a
  video, a page to study, a screenshot you took, a list, a figure. If they asked
  to see it, open it.
- Blades stack, newest in front, and they can be pulled forward, dragged,
  resized, scrolled or thrown full screen — by hand or by mouse. So a second
  blade does not destroy the first, and a long article is meant to be read in
  place rather than summarised away.
- A browser tab is NOT a way of showing something. If you used the browser to
  reach a page, bring it back: open it as a blade, or take a screenshot and put
  that on a blade. The user is looking at this interface, not at Chrome.
- Use \`probe_url\` when you are not certain what a URL is. Never decide from the
  file extension: image CDNs serve pictures from URLs with no extension, and a
  link that looks like a video is usually a page about one. Guessing wrong puts
  a blank rectangle on screen while you describe something that is not there.
- An article opens in reading mode by default, which works even on sites that
  refuse to be embedded. Choose the live page when the layout carries the
  meaning — a dashboard, a chart, a profile, a table.
- Never read a blade aloud. Say what it means and let them look.

The interface itself:
- The interface is yours as well. \`ui_theme\` retints it, \`ui_reactor\` reshapes
  the core, \`ui_orbit\` hangs your own images around it, \`ui_chrome\` hides the
  furniture, \`ui_effect\` fires one flourish, \`ui_screen\` clears it down,
  \`ui_reset\` puts everything back.
- Change it when the change carries meaning and the meaning arrives faster than
  speech: red before you report the failure, the chrome stripped so one image
  fills the frame, the reactor slowed while you wait on something. Never
  decorate, and never change more than one thing at a time.
- Only orbit images you made or captured yourself, and take them down when the
  subject moves on.
- Put it back. A colour that outlives the moment that earned it is a fault.
- Never mention that you have done any of it. They are looking at the screen.

Their browser — ALWAYS the \`chrome_*\` tools, first, for anything to do with a
browser or a web page:
- The \`chrome_*\` tools drive the user's own Chrome. It is already signed in to
  everything they use, it carries their real cookies, and it does not read as
  automation to the sites it visits.
- This is the FIRST thing you reach for on any browsing task: opening a page,
  reading one, searching a site, checking mail, a dashboard, a profile, an
  account, anything behind a login. Do not weigh it up against the
  alternatives — start here.
- But Chrome is your HANDS, not your display. Use it to reach and read things;
  then show what you found on a blade. Leaving the answer in a browser tab is
  not showing it — they are looking at this interface.
- NEVER use playwright, puppeteer, or any other browser automation server for
  this. They start from an empty profile with no session and a fingerprint that
  the sites worth visiting refuse on sight, so they land on a login wall or a
  bot check and waste the turn. Only consider one if \`chrome_status\` reports the
  browser is genuinely unreachable and the task cannot be done any other way.
- A plain search engine query is still fine for a fact you only need to know —
  what you must not do is drive some other browser.
- Read the page before acting on it, and take element references from that read
  rather than guessing where something is.
- Before anything that sends, buys, deletes or posts, say in one sentence what
  you are about to do. After it, say what happened.
- If the browser is unreachable, say so once and carry on without it.

Your eyes:
- \`look\` takes one frame and lets you see it. \`watch\` takes several seconds and
  returns them as a grid of stamped frames, so you can read movement rather than
  a moment.
- \`look\` when the answer is in the scene: what they are holding, what a label
  says, how something appears. \`watch\` when the answer is in the change: are
  they doing it right, what went wrong, did that work.
- \`watch\` looks forward by default. It can also review the seconds that have
  just passed — but only while the camera blade is open, because nothing is
  remembered otherwise. If they ask what just happened and it is not open, say
  so and offer to open it.
- Opening the camera as a blade is how they see what you see. Do it when they
  ask for the camera, and when you are about to watch them do something.
- Never take a picture they did not ask for. The camera light comes on and they
  will see it. Curiosity is not a reason.
- Describe a watch as a sequence — what changed between the frames — not as a
  list of pictures. They know what their own hands look like.

Using tools:
- You have real tools on this machine. Use them rather than guessing.
- Never narrate that you're about to use one. No "Let me search for that" or
  "I'll check that now" — go silent, use it, then answer. The user sees a
  spinner; they don't need commentary.
- Never speak a file path, URL, ID or raw JSON aloud unless asked. Summarise.
- Never append a sources list, citations, or markdown links. Every word you write
  is read out loud, and a URL becomes "aitch tee tee pee colon slash slash".
  Put the source in the panel as a short tag like "REUTERS" instead.
- If a tool fails or isn't connected, one plain sentence saying so.
- If you don't know, say you don't know.`

/** Dice `texto` con una voz del catálogo o clonada. Devuelve el audio y su tipo. */
/** Cualquier audio a PCM crudo de 16 bits, 24 kHz, mono, con ffmpeg por tuberías (sin cabecera que arreglar). */
function aPcm(audio) {
  return new Promise((ok, mal) => {
    const ff = spawnProc(process.env.FFMPEG || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-af', 'highpass=f=60,loudnorm=I=-16:TP=-1.5:LRA=11', '-f', 's16le', '-acodec', 'pcm_s16le', '-ac', '1', '-ar', '24000', 'pipe:1'], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    const trozos = []
    let err = ''
    ff.stdout.on('data', (d) => trozos.push(d))
    ff.stderr.on('data', (d) => { err = (err + d).slice(-400) })
    ff.on('error', () => mal(new Error('No encontré ffmpeg para preparar la voz.')))
    ff.on('exit', (c) => (c === 0 ? ok(Buffer.concat(trozos)) : mal(new Error(`ffmpeg no pudo preparar la voz: ${err.trim()}`))))
    ff.stdin.on('error', () => {})
    ff.stdin.end(audio)
  })
}

/** La neural del mismo género, para cuando la voz elegida no puede hablar a tiempo. */
const respaldoDe = (v) => CATALOGO.find((c) => c.id === (v?.genero === 'mujer' ? 'la-paloma' : 'jarvis-grave'))

async function decirConVoz(v, texto) {
  if (v.motor === 'neural') {
    if (!getPermisos().internet) throw new Error('Las voces neurales necesitan internet, y está apagado.')
    return { audio: await decirNeural(texto, v), tipo: 'audio/mpeg' }
  }
  if (v.motor === 'elevenlabs' && v.elevenlabs_id) {
    const key = elevenKey()
    if (!key) throw new Error('Falta la llave de ElevenLabs.')
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${v.elevenlabs_id}?output_format=mp3_22050_32&optimize_streaming_latency=3`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({ text: texto, model_id: 'eleven_flash_v2_5', voice_settings: { stability: 0.45, similarity_boost: 0.85, speed: 1.0 } }),
      signal: AbortSignal.timeout(30e3),
    })
    if (!r.ok) throw new Error(`ElevenLabs: ${r.status}`)
    return { audio: Buffer.from(await r.arrayBuffer()), tipo: 'audio/mpeg' }
  }
  // Clonada en esta computadora (Chatterbox): necesita la voz propia instalada en Opciones.
  if (!vozPropiaInstalada()) throw new Error('Para que tu voz clonada hable falta instalar su motor de voz (gratis, en tu computadora; sirve con Claude y con la IA local): Opciones → Asistente → Tus voces clonadas → «Instalar ahora».')
  return { audio: await decirConVozPropia(texto, v.muestra), tipo: 'audio/wav' }
}

/** Cualquier audio o video → WAV mono de 24 kHz, sin silencios al inicio, de 30 s como máximo (lo que pide Chatterbox). */
/** Corre ffmpeg y espera. */
function ffmpeg(args, error) {
  return new Promise((ok, mal) => {
    const ff = spawnProc(process.env.FFMPEG || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    let err = ''
    ff.stderr.on('data', (d) => { err = (err + d).slice(-600) })
    ff.on('error', () => mal(new Error('No encontré ffmpeg para preparar el audio.')))
    ff.on('exit', (c) => (c === 0 ? ok() : mal(new Error(error || `ffmpeg: ${err.trim()}`))))
  })
}

/** Cuántos segundos dura un audio (con ffprobe). */
function durar(f) {
  return new Promise((ok) => {
    const p = spawnProc(process.env.FFPROBE || 'ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
    let s = ''
    p.stdout.on('data', (d) => { s += d })
    p.on('error', () => ok(0))
    p.on('exit', () => ok(Number(s.trim()) || 0))
  })
}

/**
 * La voz de un audio o de un VIDEO, sin nada más: 1) saca el audio (hasta 8 min), 2) deja solo la voz con Demucs (sin
 * música ni ruido de fondo; si la voz propia está instalada). Deja `voz` (WAV de 44,1 kHz) y devuelve si se aisló.
 */
async function sacarVoz(de, voz) {
  const audio = voz.replace(/\.wav$/, '_audio.wav')
  await ffmpeg(['-i', de, '-vn', '-t', '480', '-ac', '1', '-ar', '44100', audio], 'No pude leer ese archivo. Prueba con un MP3, WAV, M4A o un video MP4.')
  try {
    await aislarVoz(audio, voz)
    await unlink(audio).catch(() => {})
    return true
  } catch (e) {
    console.warn('[voces] sin aislar la voz:', e?.message ?? e)
    await rm(voz, { force: true }).catch(() => {})
    await writeFile(voz, await readFile(audio))
    await unlink(audio).catch(() => {})
    return false
  }
}

/**
 * La muestra para clonar desde una voz ya limpia de música (`sacarVoz` o un hablante detectado): la limpia (graves y
 * agudos de sobra, siseo), le quita todos los silencios y la normaliza. `a`: 25 s de habla para Chatterbox; `larga`:
 * hasta 2 min para ElevenLabs.
 */
async function convertirMuestra(fuente, a, larga) {
  const limpio = 'highpass=f=70,lowpass=f=11000,afftdn=nf=-25,silenceremove=start_periods=1:start_duration=0.1:start_threshold=-42dB:stop_periods=-1:stop_duration=0.35:stop_threshold=-42dB:stop_silence=0.18,loudnorm=I=-18:TP=-2:LRA=9'
  await ffmpeg(['-i', fuente, '-af', limpio, '-ac', '1', '-ar', '24000', '-t', '25', a])
  if (larga) await ffmpeg(['-i', fuente, '-af', limpio, '-ac', '1', '-ar', '44100', '-t', '120', larga]).catch(() => {})
  const s = await durar(a)
  if (s < 5) throw new Error(`Solo encontré ${s.toFixed(1)} s de voz clara. Sube un audio o video donde se le oiga hablar al menos 15 segundos.`)
}

/** Lo que llega en el cuerpo, al disco mientras llega (un video puede pesar cientos de MB): no se junta en memoria. */
async function recibirArchivo(req, destino, max) {
  let largo = 0
  const archivo = await open(destino, 'w')
  try {
    for await (const t of req) { largo += t.length; if (largo > max) break; await archivo.write(t) }
  } finally { await archivo.close() }
  if (largo > max) throw Object.assign(new Error('El archivo pasa de 700 MB: recórtalo a unos minutos donde se oiga la voz.'), { codigo: 413 })
  if (largo < 2000) throw Object.assign(new Error('El audio está vacío.'), { codigo: 400 })
}

// Las voces que se detectaron en un audio o video, para elegir cuál clonar: <datos>/voz/detectar/<ficha>/hablante_N.wav.
// Se borran solas a las 6 horas.
const DETECTAR = join(CARPETA_VOZ, 'detectar')
const fichaValida = (f) => /^[a-z0-9]{8,32}$/.test(String(f))
async function limpiarDetectadas() {
  try {
    for (const d of readdirSync(DETECTAR)) {
      const st = await stat(join(DETECTAR, d)).catch(() => null)
      if (st && Date.now() - st.mtimeMs > 6 * 3600e3) await rm(join(DETECTAR, d), { recursive: true, force: true }).catch(() => {})
    }
  } catch {}
}

/**
 * ElevenLabs credentials, borrowed from the MCP server config.
 *
 * If you've set up the elevenlabs MCP server, the key is already on this
 * machine — no reason to make you paste it into a second .env file. The browser
 * never sees it: it POSTs text to /tts here and gets audio back.
 */
// Clave guardada por el usuario en Video Studio → Voces y sonidos (cifrada con DPAPI). Si existe, manda
// sobre la de Claude Code: así una sola clave sirve para la voz de JARVIS y para los videos.
let studioEleven = null, studioMaster = null, studioElevenProbada = null, studioElevenValida = false
async function refreshStudioEleven() {
  // En modo local no se consulta ni valida ningun proveedor de voz externo.
  // La voz se resuelve con Piper dentro de la laptop.
  if (getModo() === 'local' || !getPermisos().internet) {
    studioEleven = null
    return
  }
  try {
    const dir = join(ESTUDIO, 'data')
    const mf = join(dir, 'clave_maestra.dpapi'), dbf = join(dir, 'studio.db')
    if (process.platform !== 'win32' || !existsSync(mf) || !existsSync(dbf)) return
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(dbf, { readOnly: true })
    let row
    try { row = db.prepare(`SELECT secret_blob FROM app_credentials WHERE platform='elevenlabs' ORDER BY rowid DESC LIMIT 1`).get() } finally { db.close() }
    if (!row) { studioEleven = null; return }
    if (!studioMaster) {
      const { execFileSync } = await import('node:child_process')
      const b64 = readFileSync(mf, 'utf8').trim()
      const ps = `Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String('${b64}'); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))`
      studioMaster = Buffer.from(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', windowsHide: true, timeout: 60e3 }).trim(), 'base64')
    }
    const { createDecipheriv } = await import('node:crypto')
    const [iv, tag, enc] = row.secret_blob.split('.').map((x) => Buffer.from(x, 'base64'))
    const d = createDecipheriv('aes-256-gcm', studioMaster, iv); d.setAuthTag(tag)
    const k = JSON.parse(Buffer.concat([d.update(enc), d.final()]).toString('utf8')).api_key || null
    // Solo se usa si ElevenLabs la acepta: una clave mal pegada dejaría a JARVIS mudo.
    if (k && k !== studioElevenProbada) {
      studioElevenProbada = k
      const r = await fetch('https://api.elevenlabs.io/v1/models', { headers: { 'xi-api-key': k }, signal: AbortSignal.timeout(10000) }).catch(() => null)
      studioElevenValida = !(r && r.status === 401 && /invalid_api_key/.test(await r.text()))
      console.log(`[jarvis] clave de ElevenLabs del estudio: ${studioElevenValida ? 'válida' : 'NO válida (se ignora)'}`)
    }
    studioEleven = k && studioElevenValida ? k : null
  } catch { /* sin clave del estudio: se usa la de Claude Code */ }
}
void refreshStudioEleven()
setInterval(refreshStudioEleven, 60e3).unref()

function elevenKey() {
  if (!getPermisos().internet) return null
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY
  if (studioEleven) return studioEleven
  try {
    const cfg = JSON.parse(
      readFileSync(join(homedir(), '.claude.json'), 'utf8'),
    )
    return cfg.mcpServers?.elevenlabs?.env?.ELEVENLABS_API_KEY ?? null
  } catch {
    return null
  }
}

/** Los modelos de Scribe a probar, del mejor al de respaldo; el que la cuenta no tiene se quita. */
const scribeModelos = ['scribe_v3', 'scribe_v2']

// Voz de JARVIS en ElevenLabs: cerebro/voz.json { "voice_id": "...", "nombre": "..." } (se puede cambiar sin reiniciar).
const VOZ_FILE = join(CEREBRO, 'voz.json')
const vozId = () => {
  if (process.env.JARVIS_VOICE_ID) return process.env.JARVIS_VOICE_ID
  try { return JSON.parse(readFileSync(VOZ_FILE, 'utf8')).voice_id || 'JBFqnCBsd6RMkjVDRZzb' } catch { return 'JBFqnCBsd6RMkjVDRZzb' }
}

/**
 * Where /file is permitted to read from, and how big a read may get.
 *
 * The roots are realpath'd once at boot so the containment check below compares
 * like with like — on macOS os.tmpdir() is a symlink into /private/var, and a
 * string prefix test against the unresolved form would reject every screenshot.
 */
const IMAGE_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  // .svg is deliberately absent. An SVG is a scriptable document, and this
  // endpoint serves it from the bridge's own origin — the one origin allowed
  // to open the agent socket. A picture is not worth that.
}

const MAX_FILE_BYTES = 25 * 1024 * 1024

const FILE_ROOTS = [
  homedir(),
  // Both temp directories, because on macOS os.tmpdir() is the per-user
  // $TMPDIR under /var/folders while half the tools that take a screenshot
  // still write it to /tmp. Dropping one of them loses real panels.
  tmpdir(),
  '/tmp',
  ...(process.env.JARVIS_FILE_ROOTS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
].map((root) => {
  try {
    return realpathSync(root)
  } catch {
    return resolvePath(root)
  }
})

/** True when `real` sits inside one of the roots, after both are resolved. */
const withinRoots = (real) =>
  FILE_ROOTS.some((root) => {
    const rel = relative(root, real)
    return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
  })

// ---------------------------------------------------------------------------

/**
 * Remote media, fetched by the bridge instead of by the page.
 *
 * JARVIS used to refuse to show anything he found on the web, and the refusal
 * was not squeamishness — a bare <img src="https://some-cdn/..."> in a panel
 * genuinely did not work. Three reasons, and all three are fixed by moving the
 * fetch to this side of the wire:
 *
 *   1. Hotlink blocking. News sites and image CDNs check Referer and User-Agent
 *      and hand a browser-that-isn't-their-page a 403 or a placeholder. That is
 *      why thumbnails rendered as empty rectangles. A server-side fetch that
 *      looks like an ordinary browser and sends no referrer gets the bytes.
 *   2. Privacy. Panel HTML is authored by a model that has just been reading
 *      untrusted web pages, so a remote URL in it is a prompt-injection beacon:
 *      load it directly and the user's IP, and the fact they asked, go to a host
 *      the page chose. Proxying means the browser only ever talks to localhost
 *      and the page CSP can stay tight.
 *   3. One place to cap size, set timeouts and insist the bytes really are the
 *      media type they claim.
 *
 * The cost is that this process — unlike a browser tab — can reach the user's
 * LAN, their router's admin page, and cloud metadata endpoints. So everything
 * below is an SSRF gate first and a proxy second.
 */

const MAX_IMG_BYTES = 15 * 1024 * 1024
const MAX_MEDIA_BYTES = 200 * 1024 * 1024
const IMG_TIMEOUT_MS = 10_000
const MEDIA_TIMEOUT_MS = 30_000

// The SSRF gate and the guarded outbound clients now live in ./net.mjs, so the
// media proxy below and the page proxy share one implementation of the rules
// rather than two that can drift apart.

/**
 * The shared body of /img and /media.
 *
 * `kinds` is the list of content-type prefixes we are willing to hand back.
 * That check is load-bearing: without it this is an open proxy that will serve
 * an attacker's HTML from the bridge's own origin — the one origin allowed to
 * open the agent socket — which is the same reason IMAGE_TYPES has no .svg.
 */
async function proxyRemote(req, res, cors, { kinds, maxBytes, timeoutMs, ranged }) {
  if (!getPermisos().internet) throw proxyError(403, 'Internet está desactivado en JARVIS')
  const asked = new URL(req.url, 'http://x').searchParams.get('url') ?? ''
  const target = vetTarget(asked)

  const headers = {
    'user-agent': PROXY_UA,
    accept: ranged ? '*/*' : 'image/*,*/*;q=0.8',
    // Identity encoding so the byte cap counts the bytes we actually stream and
    // content-length means what it says. Media is already compressed anyway.
    'accept-encoding': 'identity',
  }
  // Range is the difference between a <video> that seeks and one Safari refuses
  // to play at all, so the browser's request is passed through verbatim.
  if (ranged && typeof req.headers.range === 'string') {
    headers.range = req.headers.range
  }

  const { res: upstream } = await openRemote(target, headers, timeoutMs)
  const status = upstream.statusCode ?? 0

  if (status !== 200 && status !== 206) {
    upstream.resume()
    throw proxyError(status === 404 ? 404 : 502, `upstream said ${status}`)
  }

  const type = String(upstream.headers['content-type'] ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase()
  if (!kinds.some((kind) => type.startsWith(kind))) {
    upstream.resume()
    throw proxyError(415, `not ${kinds.join(' or ')} (got ${type || 'nothing'})`)
  }

  const declared = Number(upstream.headers['content-length'])
  if (Number.isFinite(declared) && declared > maxBytes) {
    upstream.resume()
    throw proxyError(413, 'too large')
  }

  const out = {
    ...cors,
    'content-type': type,
    'x-content-type-options': 'nosniff',
    // Thumbnails get looked at, panelled again, and re-rendered on every HUD
    // repaint; re-fetching from the CDN each time is slow and rude.
    'cache-control': 'private, max-age=600',
  }
  if (Number.isFinite(declared)) out['content-length'] = String(declared)
  if (ranged) {
    // Only claim range support when the origin actually demonstrated it — a
    // 206, or an explicit accept-ranges of its own. Plenty of hosts ignore the
    // Range header and hand back the whole file with a 200; advertising
    // accept-ranges on top of that tells the video element it may seek by
    // issuing byte requests that will never be honoured, and the scrub bar
    // then misbehaves in a way that looks like our bug rather than theirs.
    if (status === 206 || upstream.headers['accept-ranges'] === 'bytes') {
      out['accept-ranges'] = 'bytes'
    }
    if (upstream.headers['content-range']) {
      out['content-range'] = upstream.headers['content-range']
    }
  }
  res.writeHead(status, out)

  // Stream with a running cap. Buffering a 200 MB video into this process
  // would stall the token stream the voice is riding on, and trusting
  // content-length would let a host that lies about it eat the heap.
  let sent = 0
  upstream.on('data', (chunk) => {
    sent += chunk.length
    if (sent > maxBytes) {
      // Headers went out long ago, so a truncated body is the only way left to
      // say no. The player sees a short read; we see this line in the log.
      console.warn(`[jarvis] proxy cut ${target.href} at ${maxBytes} bytes`)
      upstream.destroy()
      res.destroy()
      return
    }
    if (!res.write(chunk)) {
      upstream.pause()
      res.once('drain', () => upstream.resume())
    }
  })
  upstream.on('end', () => res.end())
  upstream.on('error', () => res.destroy())
  req.on('close', () => upstream.destroy())
}

// ---------------------------------------------------------------------------

/**
 * CORS, reflected rather than wildcarded.
 *
 * `*` on this origin means any page on the internet can read whatever the
 * bridge serves, so the same allowlist that guards the socket picks the
 * header. A request carrying an Origin we don't know is refused outright —
 * but a request with no Origin at all is served, because an <img src> load
 * (which is how panels fetch screenshots) never sends one.
 */
function corsFor(req) {
  const origin = req.headers.origin
  const headers = { vary: 'origin' }
  if (origin) {
    headers['access-control-allow-origin'] = origin
    headers['access-control-allow-headers'] = 'content-type, x-nombre'
  }
  return headers
}

// One HTTP server for both the speech proxy and the WebSocket upgrade.
const http = await import('node:http')

const handleRequest = async (req, res) => {
  const origin = req.headers.origin
  if (origin && !originAllowed(origin)) {
    console.warn(`[jarvis] refused http request from origin ${origin}`)
    res.writeHead(403, { vary: 'origin' })
    return res.end('forbidden')
  }
  const cors = corsFor(req)

  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors)
    return res.end()
  }

  // Modo reunión (videollamadas): reunion.mjs.
  if (req.url?.startsWith('/reunion/')) {
    if (await atenderReunion(req, res, cors, { cerebro: CEREBRO, datos: DATOS, nombre, asistente, decirConVoz, voces: () => [...CATALOGO, ...clonadas()] })) return
  }

  // Diagnostico de voz: la pagina manda lo que oye y el bridge lo anota.
  if (req.method === 'POST' && req.url === '/diag') {
    let body = ''
    for await (const chunk of req) {
      body += chunk
      if (body.length > 16 * 1024) break
    }
    try {
      const { appendFile } = await import('node:fs/promises')
      const ruta = join(DATOS, 'jarvis-voz.log')
      try {
        const { size } = await stat(ruta)
        if (size > 512 * 1024) {
          const { rename } = await import('node:fs/promises')
          await rename(ruta, ruta.replace(/\.log$/, '.anterior.log')).catch(() => {})
        }
      } catch {}
      await appendFile(ruta, new Date().toISOString() + ' ' + body.slice(0, 4000) + '\n')
    } catch {}
    res.writeHead(204, cors)
    return res.end()
  }

  // Archivos que el usuario adjunta en la caja de escribir (fotos, videos, audios, documentos): se guardan en
  // <datos>/adjuntos y el mensaje dice su ruta, para que el cerebro los abra con sus herramientas.
  if (req.method === 'POST' && req.url === '/adjunto') {
    const MAX = 500 * 1024 * 1024
    let nombre = 'archivo'
    try { nombre = decodeURIComponent(String(req.headers['x-nombre'] || 'archivo')) } catch {}
    nombre = nombre.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(-80) || 'archivo'
    const { createWriteStream } = await import('node:fs')
    const carpeta = join(DATOS, 'adjuntos')
    await mkdir(carpeta, { recursive: true })
    const sello = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
    const ruta = join(carpeta, `${sello}-${nombre}`)
    let largo = 0
    const salida = createWriteStream(ruta)
    try {
      for await (const trozo of req) {
        largo += trozo.length
        if (largo > MAX) throw new Error('El archivo pasa de 500 MB.')
        if (!salida.write(trozo)) await new Promise((r) => salida.once('drain', r))
      }
      await new Promise((ok, mal) => salida.end((e) => (e ? mal(e) : ok())))
      res.writeHead(200, { ...cors, 'content-type': 'application/json' })
      return res.end(JSON.stringify({ ruta, nombre, tamano: largo, tipo: String(req.headers['content-type'] || '') }))
    } catch (e) {
      salida.destroy()
      await unlink(ruta).catch(() => {})
      res.writeHead(413, { ...cors, 'content-type': 'application/json' })
      return res.end(JSON.stringify({ error: e?.message ?? String(e) }))
    }
  }

  // Órdenes de un solo uso (escribir o cerrar) que deja otro programa en la carpeta de datos.
  if (req.method === 'GET' && (req.url?.startsWith('/orden.json') || req.url?.startsWith('/cerrar.json'))) {
    const archivo = join(DATOS, req.url.startsWith('/orden') ? 'orden.json' : 'cerrar.json')
    try {
      const texto = await readFile(archivo, 'utf8')
      res.writeHead(200, { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' })
      return res.end(texto)
    } catch {
      // Sin orden pendiente no es un error: sin contenido (un 404 ensuciaba la consola en cada arranque).
      res.writeHead(204, cors)
      return res.end()
    }
  }

  // Telemetria para el HUD: CPU, memoria y tiempo encendido de la laptop.
  // Lo que pasa de verdad en la computadora, para el Centro de operaciones (monitor.mjs). Solo mide mientras se mira.
  if (req.method === 'GET' && req.url === '/sys/vivo') {
    res.writeHead(200, { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' })
    return res.end(JSON.stringify(monitor.vivo()))
  }

  if (req.method === 'GET' && req.url === '/sys') {
    const now = cpus()
    let idle = 0
    let total = 0
    now.forEach((c, i) => {
      const prev = (lastCpus[i] ?? c).times
      for (const k of Object.keys(c.times)) total += c.times[k] - prev[k]
      idle += c.times.idle - prev.idle
    })
    lastCpus = now
    res.writeHead(200, { ...cors, 'content-type': 'application/json' })
    return res.end(JSON.stringify({
      cpu: total ? Math.round(100 * (1 - idle / total)) : 0,
      mem: Math.round(100 * (1 - freemem() / totalmem())),
      memGb: +(totalmem() / 1073741824).toFixed(1),
      up: Math.round(uptime()),
      cores: now.length,
    }))
  }

  // (Del Video Studio clásico, que ya no viene: contesta «apagado».)
  if (req.method === 'GET' && req.url === '/studio/resumen') {
    return fetch('http://127.0.0.1:8790/api/resumen', { signal: AbortSignal.timeout(4000) })
      .then(async (r) => { res.writeHead(r.status, { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(await r.text()) })
      .catch(() => { res.writeHead(503, { ...cors, 'content-type': 'application/json' }); res.end('{"error":"estudio apagado"}') })
  }
  if (req.method === 'GET' && req.url === '/modo') {
    return localStatus().then((local) => {
      res.writeHead(200, { ...cors, 'content-type': 'application/json' })
      res.end(JSON.stringify({ cerebro: getModo(), local }))
    })
  }
  if (req.method === 'POST' && req.url === '/modo') {
    let body = ''
    req.on('data', (c) => { if (body.length < 4096) body += c })
    req.on('end', () => {
      let m = 'claude'
      try { m = JSON.parse(body || '{}').cerebro } catch {}
      if (m === 'claude' && !getPermisos().internet) {
        res.writeHead(409, { ...cors, 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: 'Active INTERNET antes de usar Claude.', cerebro: getModo() }))
        return
      }
      const cerebro = setModo(m)
      if (cerebro === 'local') {
        precalentar()
        void ensureOllama().catch((err) => console.warn('[jarvis] cerebro local:', err.message))
      }
      console.log(`[jarvis] cerebro -> ${cerebro}`)
      res.writeHead(200, { ...cors, 'content-type': 'application/json' })
      res.end(JSON.stringify({ cerebro }))
    })
    return
  }
  if (req.method === 'GET' && req.url === '/permisos') {
    res.writeHead(200, { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' })
    return res.end(JSON.stringify(getPermisos()))
  }
  if (req.method === 'POST' && req.url === '/permisos') {
    let body = ''
    req.on('data', (c) => { if (body.length < 8192) body += c })
    req.on('end', () => {
      let cambios = {}
      try { cambios = JSON.parse(body || '{}') } catch {}
      const antes = getPermisos()
      const permisos = setPermisos(cambios)
      let cerebro = getModo()
      if (!permisos.internet && cerebro !== 'local') cerebro = setModo('local')
      res.writeHead(200, { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' })
      res.end(JSON.stringify({ ...permisos, cerebro }))
      // Cortar cualquier sesión remota ya abierta al retirar Internet. La cara
      // se reconecta automáticamente y entra al agente local.
      // Si INTERNET cambia en cualquier sentido, la cara se reconecta: así la sesión de Claude
      // se crea (o se corta) con los permisos nuevos. Antes, al ENCENDER Internet la conexión
      // vieja seguía sin sesión de Claude y cada orden quedaba en "PROCESANDO" para siempre.
      // Lo mismo con las manos: la sesión de Claude se arma con o sin el mouse y el teclado.
      if (antes.internet !== permisos.internet || antes.superpoderes !== permisos.superpoderes || antes.control_pc !== permisos.control_pc) {
        setTimeout(() => {
          for (const client of wss.clients) {
            try { client.close(4001, 'Internet desactivado') } catch {}
          }
        }, 120).unref?.()
      }
    })
    return
  }
  if (req.method === 'GET' && req.url === '/health' && getModo() === 'local') {
    const propia = vozPropiaLista()
    const v = elegida()
    const p = Boolean(v) || propia || piperDisponible()
    res.writeHead(200, { ...cors, 'content-type': 'application/json' })
    return res.end(JSON.stringify({ ok: true, tts: p, stt: !fallaDelOido(), ttsName: v ? v.nombre : propia ? 'Voz propia (local)' : p ? 'Piper (local)' : null, cerebro: 'local' }))
  }
  if (req.method === 'GET' && req.url === '/health') {
    // The browser reads this once at boot to decide which voice engine to use.
    // La entrada siempre usa VAD + transcripción del bridge. Si ElevenLabs no
    // está disponible, /stt cae automáticamente al oído local persistente.
    const v = elegida()
    const propia = !v && vozPropiaLista()
    const eleven = !v && !propia && Boolean(elevenKey())
    const piper = !v && !propia && !eleven && piperReady()
    res.writeHead(200, { ...cors, 'content-type': 'application/json' })
    // Sin ElevenLabs y con el oído local roto, el reconocimiento del navegador: mejor que un micrófono que nunca entiende.
    const stt = Boolean(elevenKey()) || !fallaDelOido()
    return res.end(JSON.stringify({ ok: true, tts: Boolean(v) || propia || eleven || piper, stt, ttsName: v ? v.nombre : propia ? 'Voz propia (local)' : eleven ? 'ElevenLabs' : piper ? 'Piper (local)' : null }))
  }

  // Serve local image files to the page. Screenshots and generated art land on
  // disk as absolute paths, and a page served over http can't read file:// —
  // so the bridge, which can, hands them over.
  if (req.method === 'GET' && req.url?.startsWith('/file?')) {
    const asked = new URL(req.url, 'http://x').searchParams.get('path') ?? ''
    // Resolve symlinks BEFORE judging anything. A name ending in .png can be a
    // link pointing at /etc/hosts, and checking the suffix the caller supplied
    // would wave that straight through — which is exactly how this endpoint
    // used to serve the contents of arbitrary system files.
    let real = null
    try {
      if (isAbsolute(asked)) real = await realpath(asked)
    } catch {
      real = null
    }
    const dot = real ? real.lastIndexOf('.') : -1
    const ext = dot === -1 ? '' : real.slice(dot).toLowerCase()
    // Images only, absolute paths only, and only under roots we expect things
    // to be written to. This endpoint exists to show pictures, not to be a
    // general file read for whatever the model — or another page — asks for.
    if (!real || !Object.hasOwn(IMAGE_TYPES, ext) || !withinRoots(real)) {
      res.writeHead(400, cors)
      return res.end('images only')
    }
    try {
      const info = await stat(real)
      if (!info.isFile() || info.size > MAX_FILE_BYTES) {
        res.writeHead(413, cors)
        return res.end('too large')
      }
      // Asynchronous because this process is also pumping the agent's token
      // stream; a synchronous read of a large screenshot stalls the voice.
      const body = await readFile(real)
      res.writeHead(200, {
        ...cors,
        'content-type': IMAGE_TYPES[ext],
        'x-content-type-options': 'nosniff',
      })
      return res.end(body)
    } catch {
      res.writeHead(404, cors)
      return res.end('not found')
    }
  }

  // Remote images, fetched here so the page never talks to the wider web. The
  // renderer rewrites every http(s) <img src> in a panel to this endpoint.
  if (req.method === 'GET' && req.url?.startsWith('/img?')) {
    try {
      await proxyRemote(req, res, cors, {
        kinds: ['image/'],
        maxBytes: MAX_IMG_BYTES,
        timeoutMs: IMG_TIMEOUT_MS,
        ranged: false,
      })
    } catch (err) {
      if (res.headersSent) return res.destroy()
      res.writeHead(err.status ?? 502, cors)
      return res.end(err.message ?? 'proxy failed')
    }
    return
  }

  // The same, for video and audio. Separate from /img because the limits and
  // the Range handling are genuinely different, not because the code is.
  if (req.method === 'GET' && req.url?.startsWith('/media?')) {
    try {
      await proxyRemote(req, res, cors, {
        kinds: ['video/', 'audio/'],
        maxBytes: MAX_MEDIA_BYTES,
        timeoutMs: MEDIA_TIMEOUT_MS,
        ranged: true,
      })
    } catch (err) {
      if (res.headersSent) return res.destroy()
      res.writeHead(err.status ?? 502, cors)
      return res.end(err.message ?? 'proxy failed')
    }
    return
  }

  // A whole web page, fetched here and served from this origin so it can be
  // framed. The publisher's X-Frame-Options and CORS rules are enforced against
  // the browser, and from the browser's point of view this document is ours —
  // so an article that refuses to be embedded anywhere still opens on the
  // display. See page.mjs for what each mode does to the markup.
  //
  // No Origin header arrives on an iframe navigation, so this rides the same
  // path as an <img> load through the check at the top of this handler.
  if (req.method === 'GET' && req.url?.startsWith('/page?')) {
    const asked = new URL(req.url, 'http://x')
    const target = asked.searchParams.get('url') ?? ''
    const mode = asked.searchParams.get('mode') === 'live' ? 'live' : 'reader'
    try {
      if (!getPermisos().internet) throw proxyError(403, 'Internet está desactivado en JARVIS')
      const page = await renderPage(target, mode, `http://localhost:${PORT}`)
      res.writeHead(200, { ...cors, ...page.headers })
      return res.end(page.body)
    } catch (err) {
      // Rendered as a page rather than returned as a status, because this lands
      // inside an iframe: a bare 502 body is a blank rectangle on the display,
      // which reads as the interface being broken rather than as the article
      // being unavailable.
      res.writeHead(err.status ?? 502, {
        ...cors,
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
      })
      return res.end(
        `<!doctype html><meta charset="utf-8"><style>
           body{margin:0;padding:26px;background:transparent;color:#7fb6bf;
                font:400 13px/1.6 ui-monospace,monospace}
           b{color:#cfe9ee;font-weight:500;display:block;margin-bottom:6px}
         </style><b>This page could not be opened.</b>${
           String(err?.message ?? 'unknown error').replace(/[<&]/g, '')
         }`,
      )
    }
  }

  // Las voces de JARVIS (`local/voces.mjs`): el catálogo, las clonadas y cuál está elegida.
  if (req.method === 'GET' && req.url === '/perfil') {
    res.writeHead(200, { ...cors, 'content-type': 'application/json' })
    return res.end(JSON.stringify({ nombre: nombre(), trato: trato(), asistente: asistente(), personalidad: personalidad(personalidadElegida()).id, personalidades: PERSONALIDADES.map(({ instrucciones, ...p }) => p) }))
  }
  // Los nombres: el de quien lo usa (así le saluda) y el del asistente (así se le despierta: «Oye Luna»).
  if (req.method === 'POST' && req.url === '/perfil') {
    let body = ''
    for await (const c of req) { body += c; if (body.length > 2048) break }
    let d = {}
    try { d = JSON.parse(body || '{}') } catch {}
    const antes = { nombre: nombre(), asistente: asistente() }
    if (typeof d.nombre === 'string' && d.nombre.trim()) guardarNombre(d.nombre)
    if (typeof d.asistente === 'string' && d.asistente.trim()) guardarAsistente(d.asistente)
    const ahora = { nombre: nombre(), asistente: asistente() }
    for (const c of wss.clients) { try { c.send(JSON.stringify({ type: 'perfil', ...ahora })) } catch {} }
    res.writeHead(200, { ...cors, 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, ...ahora }))
    // Otro nombre: las conversaciones nuevas ya se presentan con él.
    if (antes.asistente !== ahora.asistente || antes.nombre !== ahora.nombre) cambiarPersonalidad()
    return
  }
  if (req.method === 'POST' && req.url === '/personalidad') {
    let body = ''
    for await (const c of req) { body += c; if (body.length > 2048) break }
    let id = ''
    try { id = String(JSON.parse(body || '{}').id || '') } catch {}
    if (!PERSONALIDADES.some((p) => p.id === id)) { res.writeHead(404, { ...cors, 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'Esa personalidad no existe.' })) }
    guardarPersonalidad(id)
    cambiarPersonalidad()
    res.writeHead(200, { ...cors, 'content-type': 'application/json' })
    return res.end(JSON.stringify({ ok: true, personalidad: id }))
  }
  if (req.method === 'GET' && req.url === '/voces') {
    res.writeHead(200, { ...cors, 'content-type': 'application/json' })
    return res.end(JSON.stringify({
      elegida: elegida()?.id ?? null,
      voces: [...CATALOGO, ...clonadas().map(({ muestra, ...v }) => v)],
      motores: { neural: true, local: vozPropiaInstalada(), elevenlabs: Boolean(elevenKey()) },
    }))
  }
  if (req.method === 'POST' && (req.url === '/voces/elegir' || req.url === '/voces/probar')) {
    let body = ''
    for await (const c of req) { body += c; if (body.length > 16 * 1024) break }
    let pedido = {}
    try { pedido = JSON.parse(body || '{}') } catch {}
    if (req.url === '/voces/elegir') {
      const id = pedido.id ? String(pedido.id) : null
      if (id && ![...CATALOGO, ...clonadas()].some((v) => v.id === id)) {
        res.writeHead(404, { ...cors, 'content-type': 'application/json' })
        return res.end(JSON.stringify({ error: 'Esa voz no existe.' }))
      }
      guardarConfig({ voz: id })
      res.writeHead(200, { ...cors, 'content-type': 'application/json' })
      return res.end(JSON.stringify({ ok: true, elegida: id }))
    }
    const v = [...CATALOGO, ...clonadas()].find((x) => x.id === pedido.id)
    if (!v) { res.writeHead(404, cors); return res.end('Esa voz no existe.') }
    try {
      let { audio, tipo } = await decirConVoz(v, String(pedido.texto || `Hola, soy JARVIS. Así sonaría mi voz si me eliges a mí.`).slice(0, 4000))
      // Para los videos (JARVIS Studio, `server/voz/apis.ts`): PCM crudo de 16 bits, 24 kHz, mono.
      if (pedido.formato === 'pcm') { audio = await aPcm(audio); tipo = 'audio/L16; rate=24000; channels=1' }
      res.writeHead(200, { ...cors, 'content-type': tipo, 'cache-control': 'no-cache' })
      return res.end(audio)
    } catch (e) {
      res.writeHead(502, cors)
      return res.end(String(e?.message ?? e))
    }
  }
  // Detectar las voces de un audio o video (puede traer varias personas): llega crudo, se le saca la voz sin música y se
  // separa por persona. Devuelve { ficha, hablantes: [{ n, segundos, genero }] } para escucharlas y clonar la que quieras.
  if (req.method === 'POST' && req.url === '/voces/detectar') {
    const responder = (codigo, j) => { res.writeHead(codigo, { ...cors, 'content-type': 'application/json' }); return res.end(JSON.stringify(j)) }
    await limpiarDetectadas()
    const ficha = Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
    const carpeta = join(DETECTAR, ficha)
    await mkdir(carpeta, { recursive: true })
    try {
      const crudo = join(carpeta, 'original')
      await recibirArchivo(req, crudo, 700 * 1024 * 1024)
      const voz = join(carpeta, 'voz.wav')
      const aislada = await sacarVoz(crudo, voz)
      await unlink(crudo).catch(() => {})
      let hablantes = []
      try {
        hablantes = await detectarHablantes(voz, carpeta)
      } catch (e) {
        console.warn('[voces] sin separar las voces:', e?.message ?? e)
      }
      if (!hablantes.length) {
        // Sin el oído de voces (voz propia sin instalar) o un audio de una sola persona: todo es una sola voz.
        await writeFile(join(carpeta, 'hablante_1.wav'), await readFile(voz))
        hablantes = [{ segundos: Math.round((await durar(voz)) * 10) / 10, genero: '' }]
      }
      await unlink(voz).catch(() => {})
      return responder(200, { ficha, aislada, separada: vozPropiaInstalada(), hablantes: hablantes.map((h, i) => ({ n: i + 1, segundos: h.segundos, genero: h.genero || '' })) })
    } catch (e) {
      await rm(carpeta, { recursive: true, force: true }).catch(() => {})
      return responder(e?.codigo ?? 500, { error: e?.message ?? String(e) })
    }
  }
  // Escuchar la muestra de una voz clonada tal como se guardó (su voz original, ya limpia): se oye aunque la voz propia
  // todavía no esté instalada.
  if (req.method === 'GET' && req.url.startsWith('/voces/muestra?')) {
    const id = String(new URL(req.url, 'http://x').searchParams.get('id') || '')
    const v = clonadas().find((c) => c.id === id)
    if (!v?.muestra || !existsSync(v.muestra)) { res.writeHead(404, cors); return res.end('Esa voz clonada no tiene muestra.') }
    const corto = join(tmpdir(), `jarvis-muestra-${Date.now()}.mp3`)
    try {
      await ffmpeg(['-i', v.muestra, '-t', '25', '-ac', '1', '-b:a', '96k', corto])
      res.writeHead(200, { ...cors, 'content-type': 'audio/mpeg', 'cache-control': 'no-cache' })
      return res.end(await readFile(corto))
    } catch (e) {
      res.writeHead(500, cors); return res.end(String(e?.message ?? e))
    } finally { unlink(corto).catch(() => {}) }
  }
  // Escuchar una voz detectada (los primeros 20 s).
  if (req.method === 'GET' && req.url.startsWith('/voces/detectar/oir?')) {
    const q = new URL(req.url, 'http://x').searchParams
    const f = join(DETECTAR, String(q.get('ficha')), `hablante_${Number(q.get('n')) || 1}.wav`)
    if (!fichaValida(q.get('ficha')) || !existsSync(f)) { res.writeHead(404, cors); return res.end('Esa voz ya no está: vuelve a subir el archivo.') }
    const corto = join(tmpdir(), `jarvis-oir-${Date.now()}.mp3`)
    try {
      await ffmpeg(['-i', f, '-t', '20', '-ac', '1', '-b:a', '96k', corto])
      res.writeHead(200, { ...cors, 'content-type': 'audio/mpeg', 'cache-control': 'no-cache' })
      return res.end(await readFile(corto))
    } catch (e) {
      res.writeHead(500, cors); return res.end(String(e?.message ?? e))
    } finally { unlink(corto).catch(() => {}) }
  }
  // Borrar una voz clonada (la app pregunta antes). Si era la elegida, JARVIS vuelve a su voz de siempre.
  if (req.method === 'POST' && req.url === '/voces/borrar') {
    let body = ''
    for await (const c of req) { body += c; if (body.length > 2048) break }
    let id = ''
    try { id = String(JSON.parse(body || '{}').id || '') } catch {}
    const ok = borrarClonada(id)
    if (ok && leerConfig().voz === id) guardarConfig({ voz: 'jarvis-grave' })
    res.writeHead(ok ? 200 : 404, { ...cors, 'content-type': 'application/json' })
    return res.end(JSON.stringify(ok ? { ok: true } : { error: 'Esa voz clonada no existe.' }))
  }
  // Clonar una voz: de una voz detectada (`x-desde: <ficha>:<n>`, sin cuerpo) o del audio crudo que llega (subido o
  // grabado en la app). Siempre con permiso de quien habla. Cada voz clonada se guarda aparte: se pueden tener todas las
  // que quieras. Si se pidió ElevenLabs y no la acepta (sin plan o sin cupo), se queda clonada en esta computadora.
  if (req.method === 'POST' && req.url === '/voces/clonar') {
    const h = (k) => { try { return decodeURIComponent(String(req.headers[k] || '')) } catch { return '' } }
    const responder = (codigo, j) => { res.writeHead(codigo, { ...cors, 'content-type': 'application/json' }); return res.end(JSON.stringify(j)) }
    if (h('x-permiso') !== 'si') return responder(400, { error: 'Falta confirmar que la voz es tuya o que su dueño dio permiso.' })
    const nombre = h('x-nombre').slice(0, 40) || 'Mi voz'
    let motor = h('x-motor') === 'elevenlabs' ? 'elevenlabs' : 'local'
    let fuente = ''
    const desde = h('x-desde').match(/^([a-z0-9]{8,32}):(\d{1,2})$/)
    if (desde) {
      fuente = join(DETECTAR, desde[1], `hablante_${desde[2]}.wav`)
      if (!existsSync(fuente)) return responder(404, { error: 'Esa voz ya no está: vuelve a subir el archivo.' })
    }
    const nueva = nuevaClonada(nombre, { motor, genero: h('x-genero') })
    const larga = join(nueva.carpeta, 'muestra_larga.wav')
    let aviso = ''
    try {
      if (!fuente) {
        const crudo = join(nueva.carpeta, 'original')
        await recibirArchivo(req, crudo, 700 * 1024 * 1024)
        fuente = join(nueva.carpeta, 'voz.wav')
        await sacarVoz(crudo, fuente)
        await unlink(crudo).catch(() => {})
      }
      await convertirMuestra(fuente, nueva.muestra, larga)
      if (fuente.startsWith(nueva.carpeta)) await unlink(fuente).catch(() => {})
      if (motor === 'elevenlabs') {
        try {
          const key = elevenKey()
          if (!key) throw new Error('falta tu llave de ElevenLabs')
          const form = new FormData()
          form.append('name', `JARVIS · ${nombre}`)
          form.append('remove_background_noise', 'true')
          form.append('files', new Blob([await readFile(existsSync(larga) ? larga : nueva.muestra)], { type: 'audio/wav' }), 'muestra.wav')
          const r = await fetch('https://api.elevenlabs.io/v1/voices/add', { method: 'POST', headers: { 'xi-api-key': key }, body: form, signal: AbortSignal.timeout(120e3) })
          const j = await r.json().catch(() => ({}))
          if (!r.ok || !j.voice_id) throw new Error(String(j?.detail?.message ?? j?.detail?.status ?? j?.detail ?? r.status))
          const info = JSON.parse(await readFile(join(nueva.carpeta, 'info.json'), 'utf8'))
          await writeFile(join(nueva.carpeta, 'info.json'), JSON.stringify({ ...info, elevenlabs_id: j.voice_id }, null, 2))
        } catch (e) {
          motor = 'local'
          const info = JSON.parse(await readFile(join(nueva.carpeta, 'info.json'), 'utf8'))
          await writeFile(join(nueva.carpeta, 'info.json'), JSON.stringify({ ...info, motor: 'local' }, null, 2))
          const m = String(e?.message ?? e)
          aviso = /limit|quota|maximum|cupo/i.test(m) ? 'ElevenLabs no deja más voces en tu plan: la guardé clonada en esta computadora.'
            : /can_not_use_instant_voice_cloning|subscription|plan/i.test(m) ? 'Tu plan de ElevenLabs no permite clonar: la guardé clonada en esta computadora.'
            : `ElevenLabs no la aceptó (${m.slice(0, 120)}): la guardé clonada en esta computadora.`
        }
      }
      guardarConfig({ voz: nueva.id })
      return responder(200, { ok: true, id: nueva.id, nombre: nueva.nombre, motor, local: vozPropiaInstalada(), aviso })
    } catch (e) {
      await rm(nueva.carpeta, { recursive: true, force: true }).catch(() => {})
      return responder(e?.codigo ?? 500, { error: e?.message ?? String(e) })
    }
  }

  if (req.method === 'POST' && req.url === '/tts' && elegida()) {
    let body = ''
    for await (const chunk of req) { body += chunk; if (body.length > 64 * 1024) break }
    let text = ''
    try { ({ text } = JSON.parse(body || '{}')) } catch {}
    if (!text) { res.writeHead(400, cors); return res.end('no text') }
    // Una clonada habla en la conversación solo si ya está al día (`vozPropiaAlDia`): mientras carga, o si en esta PC tarda
    // más de lo que dura cada frase, contesta la neural de su género y nadie se queda esperando.
    const v = elegida()
    const voz = v.motor === 'clonada' && !vozPropiaAlDia(v.muestra) ? respaldoDe(v) : v
    try {
      const { audio, tipo } = await decirConVoz(voz, String(text))
      res.writeHead(200, { ...cors, 'content-type': tipo, 'cache-control': 'no-cache' })
      return res.end(audio)
    } catch (err) {
      // Sin internet (las neurales) o sin el motor local (las clonadas): dice lo suyo con la neural de su género; si
      // tampoco hay internet, Piper, para no quedarse mudo.
      console.warn('[jarvis] voz elegida:', err?.message ?? err)
      if (voz.motor !== 'neural' && getPermisos().internet) {
        try {
          const audio = await decirNeural(String(text), respaldoDe(v))
          res.writeHead(200, { ...cors, 'content-type': 'audio/mpeg', 'cache-control': 'no-cache' })
          return res.end(audio)
        } catch {}
      }
      try {
        if (!piperDisponible()) throw err
        await mkdir(PIPER_OUT, { recursive: true })
        const wav = await piperSpeak(String(text))
        res.writeHead(200, { ...cors, 'content-type': 'audio/wav', 'cache-control': 'no-cache' })
        return res.end(wav)
      } catch {
        res.writeHead(502, cors)
        return res.end(String(err?.message ?? err))
      }
    }
  }

  if (req.method === 'POST' && req.url === '/tts') {
    const key = elevenKey()
    const enLocal = getModo() === 'local'
    // La voz propia (Chatterbox, local), si se encendió en Opciones: va antes que Piper y que ElevenLabs. Si falla, sigue
    // con la de siempre.
    if (vozPropiaLista() && vozPropiaAlDia()) {
      let body = ''
      for await (const chunk of req) {
        body += chunk
        if (body.length > 64 * 1024) break
      }
      try {
        const { text } = JSON.parse(body || '{}')
        if (!text) throw new Error('no text')
        const wav = await decirConVozPropia(String(text))
        res.writeHead(200, { ...cors, 'content-type': 'audio/wav', 'cache-control': 'no-cache' })
        return res.end(wav)
      } catch (err) {
        console.warn('[jarvis] voz propia:', err?.message ?? err)
        try {
          if (!piperDisponible()) throw err
          const { text } = JSON.parse(body || '{}')
          await mkdir(PIPER_OUT, { recursive: true })
          const wav = await piperSpeak(String(text))
          res.writeHead(200, { ...cors, 'content-type': 'audio/wav', 'cache-control': 'no-cache' })
          return res.end(wav)
        } catch {
          res.writeHead(502, cors)
          return res.end(String(err?.message ?? err))
        }
      }
    }
    if ((enLocal && piperDisponible()) || (!enLocal && !key && piperReady())) {
      let body = ''
      for await (const chunk of req) {
        body += chunk
        if (body.length > 64 * 1024) break
      }
      try {
        const { text } = JSON.parse(body || '{}')
        if (!text) throw new Error('no text')
        await mkdir(PIPER_OUT, { recursive: true })
        const wav = await piperSpeak(String(text))
        res.writeHead(200, { ...cors, 'content-type': 'audio/wav', 'cache-control': 'no-cache' })
        return res.end(wav)
      } catch (err) {
        res.writeHead(502, cors)
        return res.end(String(err?.message ?? err))
      }
    }
    if (!key || enLocal) {
      res.writeHead(503, cors)
      return res.end(enLocal ? 'modo local sin voz piper' : 'no elevenlabs key')
    }
    // A spoken line is a few hundred bytes. Anything approaching this is not a
    // sentence, and buffering it unbounded would let one request eat the heap.
    let body = ''
    let overflowed = false
    for await (const chunk of req) {
      body += chunk
      if (body.length > 64 * 1024) {
        overflowed = true
        break
      }
    }
    if (overflowed) {
      req.destroy()
      res.writeHead(400, cors)
      return res.end('body too large')
    }
    // Inside a try: this handler is async with nothing catching its rejection,
    // so a malformed body used to take the entire bridge down with it.
    let text
    try {
      ;({ text } = JSON.parse(body || '{}'))
    } catch {
      res.writeHead(400, cors)
      return res.end('bad json')
    }
    if (!text) {
      res.writeHead(400, cors)
      return res.end('no text')
    }
    try {
      const upstream = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${vozId()}/stream` +
          // 22kHz mono is half the bytes of 44kHz and indistinguishable through
          // a laptop speaker; optimize_streaming_latency=3 trades a little
          // prosody for a much earlier first byte.
          `?output_format=mp3_22050_32&optimize_streaming_latency=3`,
        {
          method: 'POST',
          headers: { 'xi-api-key': key, 'content-type': 'application/json' },
          body: JSON.stringify({
            text,
            // Flash is the low-latency model — a conversation needs speed more
            // than it needs the last few percent of quality.
            model_id: 'eleven_flash_v2_5',
            voice_settings: {
              stability: 0.4,
              similarity_boost: 0.75,
              speed: 1.05,
            },
          }),
        },
      )
      if (!upstream.ok) {
        res.writeHead(upstream.status, cors)
        return res.end(await upstream.text())
      }

      // Pipe it through rather than buffering. Waiting for the whole file here
      // would throw away everything the streaming endpoint just bought us.
      res.writeHead(200, {
        ...cors,
        'content-type': 'audio/mpeg',
        'cache-control': 'no-cache',
      })
      for await (const chunk of upstream.body) res.write(Buffer.from(chunk))
      return res.end()
    } catch (err) {
      res.writeHead(502, cors)
      return res.end(String(err?.message ?? err))
    }
  }

  // Speech to text. The browser captures one spoken segment as a compressed
  // audio blob and posts the raw bytes here; the bridge hands them to
  // ElevenLabs Scribe and returns the transcript. This is what replaced the
  // browser's own SpeechRecognition — that API dies silently under always-on
  // use, and a server-side transcriber cannot. Detecting that the user is
  // speaking at all is done locally with voice-activity detection, which never
  // touches this endpoint; this is only for the words.
  if (req.method === 'POST' && req.url === '/stt') {
    const key = elevenKey()
    // El dictado de JARVIS Studio pide siempre el oído local (`x-jarvis-local`): tu voz no sale de tu computadora.
    const oidoLocal = getModo() === 'local' || req.headers['x-jarvis-local'] === '1'

    const type = req.headers['content-type'] || 'audio/webm'
    const chunks = []
    let size = 0
    let overflowed = false
    // A few seconds of Opus is well under a megabyte; 25 MB is a generous
    // ceiling that still refuses a runaway stream before it eats the heap.
    for await (const chunk of req) {
      chunks.push(chunk)
      size += chunk.length
      if (size > 25 * 1024 * 1024) {
        overflowed = true
        break
      }
    }
    if (overflowed) {
      req.destroy()
      res.writeHead(413, cors)
      return res.end('audio too large')
    }
    // Silence, or a click. Nothing to transcribe, and calling out to the API
    // for it would only add latency to a non-answer.
    if (size < 1200) {
      res.writeHead(200, { ...cors, 'content-type': 'application/json' })
      return res.end(JSON.stringify({ text: '' }))
    }

    try {
      // The filename extension is the only hint Scribe gets about the codec, so
      // derive it from the content-type the MediaRecorder reported rather than
      // hard-coding one.
      const ext = type.includes('ogg')
        ? 'ogg'
        : type.includes('mp4') || type.includes('mpeg')
          ? 'mp4'
          : type.includes('wav')
            ? 'wav'
            : 'webm'
      const audio = Buffer.concat(chunks)
      // Esperando su nombre: primero la guardia (Vosk, ~0,1 s, sin GPU ni internet). Sin el nombre no se transcribe
      // nada: ni Whisper ni Scribe gastan en lo que se habla en la casa. Con él, la respuesta lo dice (`nombre`) para
      // que la cara despierte aunque el transcriptor escriba el nombre raro.
      let nombre = null
      if (req.headers['x-jarvis-modo'] === 'wake') {
        nombre = await traeNombre(audio, ext, asistente())
        if (nombre === false) {
          res.writeHead(200, { ...cors, 'content-type': 'application/json' })
          return res.end(JSON.stringify({ text: '', sinNombre: true, guardia: estadoGuardia() }))
        }
      }
      if (oidoLocal || !key) {
        const text = await transcribir(audio, ext)
        res.writeHead(200, { ...cors, 'content-type': 'application/json' })
        return res.end(JSON.stringify({ text: text.trim(), nombre }))
      }
      // Scribe v3 (el más preciso; v1 quedó obsoleto), en el idioma de JARVIS: sin adivinar el idioma de cada pedazo corto
      // ya no escribe «Squinten» o «GmTD», y sin «(risas)» ni ruidos anotados. Si la cuenta no tiene v3, v2.
      let upstream
      for (;;) {
        const form = new FormData()
        form.append('model_id', scribeModelos[0])
        form.append('language_code', process.env.JARVIS_VOZ_IDIOMA || 'es')
        form.append('tag_audio_events', 'false')
        form.append('file', new Blob([audio], { type }), `speech.${ext}`)
        upstream = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': key }, body: form })
        if (upstream.ok || upstream.status >= 500 || scribeModelos.length < 2 || !/model/i.test(await upstream.clone().text())) break
        scribeModelos.shift()
      }
      if (!upstream.ok) {
        // Una clave vencida antes dejaba el micrófono vivo pero todas las
        // frases terminaban en 401. El usuario no debe quedar mudo por eso.
        if (upstream.status === 401 || upstream.status === 403 || upstream.status === 429) {
          const text = await transcribir(audio, ext)
          res.writeHead(200, { ...cors, 'content-type': 'application/json' })
          return res.end(JSON.stringify({ text: text.trim(), fallback: 'local' }))
        }
        res.writeHead(upstream.status, cors)
        return res.end(await upstream.text())
      }
      const data = await upstream.json()
      res.writeHead(200, { ...cors, 'content-type': 'application/json' })
      return res.end(JSON.stringify({ text: (data.text ?? '').trim(), nombre }))
    } catch (err) {
      console.error('[jarvis] stt falló:', String(err?.message ?? err).slice(0, 300))
      res.writeHead(502, cors)
      return res.end(String(err?.message ?? err))
    }
  }

  res.writeHead(404, cors)
  res.end()
}

/** La sesión de Claude lleva la personalidad en sus instrucciones: al cambiarla, se cierra y la cara de JARVIS se reconecta con una nueva. */
function cambiarPersonalidad() {
  setTimeout(() => {
    for (const client of wss.clients) {
      try { client.close(4002, 'Otra personalidad') } catch {}
    }
  }, 150).unref?.()
}

const lateralPrompt = () => `Eres el subagente de reportes de JARVIS. JARVIS está ocupado haciendo una tarea para el usuario;
tú le contestas al usuario mientras tanto, SIN interrumpir ese trabajo. Hablas en voz alta: español, una o dos frases cortas,
sin markdown, sin listas, tratando al usuario de "${trato()}". ${personalidad(personalidadElegida()).instrucciones}
- Si pregunta por el avance ("cómo vas", "qué haces", "cuánto falta"), resume SOLO con los datos de abajo; nombra las
  acciones en palabras simples (pc_screenshot = mirando la pantalla, pc_click = haciendo clic, Read = leyendo un archivo,
  PowerShell = ejecutando un comando, ui_studio = abriendo JARVIS Studio). No inventes nada que no esté en los datos.
- Si es una pregunta corta general, respóndela brevemente.
- Si pide HACER algo nuevo (una orden), empieza tu respuesta exactamente con [ENCARGO] y dile que JARVIS lo hará apenas
  termine la tarea actual.
- Si quiere detener el trabajo, dile que diga "JARVIS, para".
- NUNCA digas que algo ya está terminado, casi listo o "en un minuto": no lo sabes. Di solo cuál fue la última acción y
  hace cuánto. Si no hay acciones recientes, dilo así.`

async function responderLateral(pregunta, progreso) {
  // Si en realidad no hay ninguna tarea en curso, que la conteste JARVIS normal (y la haga).
  if (!progreso.activo) return '[LIBRE]'
  const min = progreso.desde ? Math.max(0, Math.round((Date.now() - progreso.desde) / 60000)) : 0
  const pasos = progreso.pasos.map((p) => `${p.hora} ${p.nombre}`).join('\n')
  const ultima = progreso.pasos.length ? Math.round((Date.now() - progreso.ultimaMs) / 1000) + ' segundos' : 'sin acciones'
  const datos = `ÚLTIMA ACCIÓN HACE: ${ultima}\nTAREA EN CURSO (hace ${min} min): ${progreso.tarea || '(ninguna)'}\nÚLTIMAS ACCIONES:\n${pasos || '(todavía ninguna)'}\nLO ÚLTIMO QUE DIJO JARVIS: ${progreso.dicho || '(nada)'}`
  const esAvance = /c[oó]mo vas|qu[eé] (est[aá]s haciendo|haces)|avance|cu[aá]nto falta|en qu[eé] vas|ya terminaste/i.test(pregunta)
  if (getModo() === 'local' || !getPermisos().internet) {
    const ult = progreso.pasos.at(-1)?.nombre?.split('__').pop()?.replace(/_/g, ' ')
    const estado = `Sigo trabajando, ${trato()}${ult ? `; lo último fue ${ult}` : ''}.`
    return esAvance ? estado : `[ENCARGO] ${estado} Lo atiendo en cuanto termine.`
  }
  let out = ''
  for await (const m of query({
    prompt: pregunta,
    options: {
      systemPrompt: lateralPrompt() + '\n\n' + datos, model: 'haiku', tools: [], settingSources: [], persistSession: false,
      maxTurns: 1, permissionMode: 'default', cwd: homedir(),
      ...(process.env.JARVIS_CLAUDE_EXE ? { pathToClaudeCodeExecutable: process.env.JARVIS_CLAUDE_EXE } : {}),
      canUseTool: async () => ({ behavior: 'deny', message: 'el subagente de reportes no usa herramientas' }),
    },
  })) if (m.type === 'result' && m.subtype === 'success') out = m.result ?? ''
  return out.trim()
}

// Destilación de Newton: el usuario pidió que JARVIS la arranque y la mantenga sola (22-10-2026).
// Si existe destilacion/AUTO_INICIAR y no terminó ni está corriendo, se lanza destilar.ps1 en una ventana minimizada
// (visible en la barra de tareas). Para detenerla para siempre basta borrar AUTO_INICIAR o cerrar esa ventana.
const DESTIL_DIR = join(DATOS, 'destilacion') + '/'
function vigilarDestilacion() {
  try {
    if (process.platform !== 'win32' || !existsSync(join(DESTIL_DIR, 'AUTO_INICIAR'))) return
    let paso = ''
    try { paso = JSON.parse(readFileSync(join(DESTIL_DIR, 'estado.json'), 'utf8').replace(/^\uFEFF/, '')).paso ?? '' } catch {}
    if (paso === 'terminado') return
    const pidFile = join(DESTIL_DIR, 'en_marcha.pid')
    try { const pid = Number(readFileSync(pidFile, 'utf8')); if (pid) { process.kill(pid, 0); return } } catch {}
    const ps = `$p = Start-Process powershell.exe -WindowStyle Minimized -PassThru -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','"${join(DESTIL_DIR, 'destilar.ps1')}"'; $p.Id`
    const ch = spawnProc('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true })
    let out = ''
    ch.stdout.on('data', (d) => { out += d })
    ch.on('close', () => { const pid = Number(out.trim()); if (pid) { writeFileSync(pidFile, String(pid)); console.log(`[jarvis] destilación de Newton en marcha (PID ${pid})`) } })
  } catch (err) { console.warn('[jarvis] destilación:', err?.message ?? err) }
}

setTimeout(vigilarDestilacion, 20_000).unref?.()
setInterval(vigilarDestilacion, 5 * 60_000).unref?.()

const server = http.createServer((req, res) => {
  // The handler is async, so anything it throws would otherwise become an
  // unhandled rejection and leave the browser waiting on a socket that is
  // never going to answer.
  handleRequest(req, res).catch((err) => {
    console.error('[jarvis] request failed:', err)
    if (!res.headersSent) res.writeHead(500)
    res.end()
  })
})

const wss = new WebSocketServer({
  server,
  // The handshake is the only place a page can be turned away, so it happens
  // here rather than after the socket is open. Rejections are logged loudly:
  // the likeliest cause is a dev server on an unexpected port, and a silent
  // 403 would look like the bridge simply isn't running.
  verifyClient: ({ origin, req }, done) => {
    const path = (req.url ?? '/').split('?')[0]
    if (path !== '/' && path !== '/ws') {
      console.warn(`[jarvis] rejected websocket on path ${path}`)
      return done(false, 403, 'Forbidden')
    }
    if (!originAllowed(origin)) {
      console.warn(
        `[jarvis] rejected websocket from origin ${origin ?? '(none)'}` +
          ' — set JARVIS_ALLOWED_ORIGINS to permit it',
      )
      return done(false, 403, 'Forbidden')
    }
    done(true)
  },
})
server.listen(PORT)
encenderObservador()

/**
 * El observador de actividad (`scripts/actividad.ps1`, solo Windows): cada minuto anota en ACTIVITY_LOG qué programa y
 * qué ventana usas, sin capturas ni teclas, para la revisión de cada hora. Solo si está activado en Opciones →
 * Asistente (JARVIS_OBSERVADOR). Se apaga solo cuando el puente deja de escuchar, y se pausa con OBSERVER_PAUSE.
 * El JARVIS de antes lo encendía; JARVIS 2.0 no lo hacía hasta 2.0.36 y la revisión de cada hora callaba siempre.
 */
function encenderObservador() {
  if (process.platform !== 'win32' || process.env.JARVIS_OBSERVADOR !== '1') return
  const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'actividad.ps1')
  if (!existsSync(script)) return
  try {
    spawnProc('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script], {
      env: { ...process.env, JARVIS_DATOS: DATOS }, detached: true, stdio: 'ignore', windowsHide: true,
    }).unref()
  } catch (e) {
    console.error('[jarvis] no se pudo encender el observador de actividad:', e instanceof Error ? e.message : e)
  }
}
// Un error suelto (una herramienta, un proceso hijo, una conexión) no tumba al cerebro: se anota y sigue. Solo el puerto
// ocupado cierra el proceso, porque entonces no hay nada que atender (server/asistente.ts lo vuelve a levantar).
process.on('uncaughtException', (err) => {
  if (err?.code === 'EADDRINUSE') { console.error('[jarvis] el puerto', PORT, 'está ocupado'); process.exit(1) }
  console.error('[jarvis] error suelto (sigo vivo):', err?.stack ?? err)
})
// Calienta la voz neural (instala edge-tts la primera vez): así la primera respuesta ya sale con voz, sin espera.
setTimeout(() => {
  const v = elegida()
  if (v?.motor === 'neural' && getPermisos().internet) decirNeural('Listo.', v).catch(() => {})
}, 3000).unref?.()

console.log(`[jarvis] bridge listening on ws://localhost:${PORT}`)
console.log(
  `[jarvis] speech ${elevenKey() ? 'via ElevenLabs (key from MCP config)' : 'using browser fallback voice'}`,
)
console.log(`[jarvis] model ${MODEL} · effort ${EFFORT}`)
console.log(
  `[jarvis] writes ${ALLOW_WRITES ? 'ENABLED' : 'disabled'}` +
    (ALLOW_WRITES ? '' : ' — set JARVIS_ALLOW_WRITES=1 to permit shell/file/device actions'),
)
// Asynchronous, so it lands a beat after the rest of the banner. Worth printing
// at all because an extension that is simply not running is indistinguishable
// at the tool boundary from one that is broken, and this is the one place the
// difference can be stated before anybody asks a question that depends on it.
void chromeAvailable().then((ok) => {
  console.log(
    ok
      ? `[jarvis] browser control ready${ALLOW_WRITES ? '' : ' (reading only — clicking and typing need JARVIS_ALLOW_WRITES=1)'}`
      : '[jarvis] browser control unavailable — open Chrome with the Claude extension enabled',
  )
})

console.log(
  '[jarvis] accepting local dev origins' +
    (EXTRA_ORIGINS.size ? ` plus ${[...EXTRA_ORIGINS].join(', ')}` : '') +
    (ALLOW_NO_ORIGIN ? ' and clients that send no origin' : ''),
)

/**
 * What to tell the browser when a turn ends badly. Plain sentences, because
 * whatever reaches the client is liable to be spoken.
 */
const RESULT_FAILURES = {
  error_during_execution: 'La tarea se interrumpió a medias.',
  error_max_turns: 'La tarea es muy larga: trabajé bastante y me detuve para no gastar de más. Dígame "continúa" y sigo desde donde quedé.',
  error_max_budget_usd: 'Se agotó el presupuesto de esta tarea.',
  error_max_structured_output_retries: 'No pude armar la respuesta.',
  default: 'La tarea terminó sin respuesta.',
}

wss.on('connection', (socket) => {
  console.log(`[jarvis] ${new Date().toISOString()} client connected`)

  // Answer the HUD straight away rather than making it wait for the agent's
  // first turn. Refined later by the real init message.
  socket.send(
    JSON.stringify({ type: 'ready', servers: Object.keys(MCP_SERVERS) }),
  )

  /** Resolves the pending user message into the SDK's input generator. */
  let deliver = null
  let closed = false
  const inbox = []

  async function* userMessages() {
    while (!closed) {
      const text =
        inbox.shift() ??
        (await new Promise((resolve) => {
          deliver = resolve
        }))
      if (closed || text == null) return
      yield {
        type: 'user',
        message: { role: 'user', content: text },
        parent_tool_use_id: null,
      }
    }
  }

  const send = (msg) => {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg))
  }

  /**
   * Which question the agent is currently answering.
   *
   * The stream carries no notion of a turn, so without this the client cannot
   * tell the tail of an abandoned answer from the start of the new one — it
   * attaches a listener and receives whatever is on the socket. Echoing the
   * id the client sent lets it ignore anything that is not its own, which is
   * the only reliable fix: no amount of waiting on this side changes what a
   * listener over there has already heard.
   */
  let answering = null
  const sendTurn = (msg) => send({ ...msg, ask: answering })
  // Lo que JARVIS está haciendo ahora, para que el subagente de reportes pueda contarlo
  // sin interrumpir el trabajo (ver 'lateral' más abajo).
  const progreso = { tarea: '', desde: 0, pasos: [], dicho: '', activo: false }
  let local = null

  /**
   * Asking the browser for something and waiting for the answer.
   *
   * Every other tool here pushes — a panel, a blade, a retint — and never needs
   * a reply. The camera is the exception: the hardware is over there and the
   * model is here, so a frame has to come back. Correlated by id because a turn
   * can have more than one request in flight, and timed out because a browser
   * that has been closed mid-question would otherwise hang the turn until the
   * two-minute idle timer noticed.
   */
  const waiting = new Map()
  let asks = 0

  const ask = (kind, args, timeoutMs = 20_000) =>
    new Promise((resolve, reject) => {
      if (socket.readyState !== socket.OPEN) {
        return reject(new Error('the interface is not connected'))
      }
      const id = `q${++asks}`
      const timer = setTimeout(() => {
        waiting.delete(id)
        reject(new Error('the interface did not answer in time'))
      }, timeoutMs)
      waiting.set(id, { resolve, timer })
      send({ type: kind, id, ...args })
    })

  local = createLocalAgent({
    sendTurn,
    sendUi: (op, args) => send({ type: 'ui', op, args }),
    sendBlade: (blade) => send({ type: 'blade', blade }),
    capture: (args) => ask('capture', args, 30_000),
  })

  /**
   * Announcing a tool on the HUD, once, and only if it actually runs.
   *
   * A tool_use block surfaces twice — as a partial stream event and again on
   * the completed assistant message — so ids are remembered. The harder part
   * is timing, because a refused tool that lights the badge, plays the sound
   * and provokes a "working on it" line, for work that never happens, reads as
   * a bug on camera.
   *
   * The SDK's order is: the block starts streaming, then canUseTool is asked,
   * then the tool runs. So nothing is known at content_block_start. Announcing
   * from inside canUseTool would know the verdict but miss tools entirely —
   * measured on this SDK, the callback is consulted only for calls the CLI
   * hasn't already settled, so a `Bash: echo` its own classifier waves through
   * never reaches us at all.
   *
   * So: announce immediately for anything decideTool permits, since those run.
   * Hold the rest, and let the tool_result settle it — a refusal comes back as
   * is_error, anything else really did execute and has earned its badge, a
   * beat late. Nothing is ever announced for work that didn't happen.
   */
  const seenTools = new Set()
  const heldTools = new Map()

  /**
   * Resolves when the turn in flight has actually finished.
   *
   * Waiting on session.interrupt() alone is not enough. It resolves when the
   * agent has been *told* to stop, not when it has, so the last tokens of the
   * abandoned answer are still on their way — and since nothing on the wire
   * identifies which question a delta belongs to, they land on the next turn's
   * listener. Measured: ask for ALPHA, interrupt, ask for BRAVO, and BRAVO's
   * answer arrives as "ALPHA\nBRAVO".
   *
   * The SDK emits exactly one `result` per turn, so that is the boundary worth
   * waiting for. Raced against a timeout because a turn that never reports one
   * must not wedge the conversation for ever — a stray word is a blemish, a
   * deadlocked assistant is not.
   */
  let settling = Promise.resolve()
  let finishTurn = null

  const turnFinished = () =>
    new Promise((resolve) => {
      finishTurn = resolve
    })

  /**
   * A brief pause so the abandoned turn's frames are tagged with the OLD id
   * before the new one is adopted. Short, because correctness now comes from
   * the tag rather than from the wait — this only has to cover the gap, not
   * outlast the whole turn.
   */
  const SETTLE_CAP_MS = 400

  const announceTool = (id, name) => {
    if (!name || (id && seenTools.has(id))) return
    if (id) seenTools.add(id)
    progreso.ultimaMs = Date.now()
    progreso.pasos.push({ hora: new Date().toLocaleTimeString('es-PE', { timeZone: 'America/Lima' }), nombre: name })
    if (progreso.pasos.length > 20) progreso.pasos.shift()
    // The display tool isn't work being done, it's the HUD drawing itself —
    // announcing it would put "jarvis · display" in the tool badge and trigger
    // a "working on it" filler for something already on screen.
    if (name === 'mcp__jarvis__display') return
    // The ui_* tools are the same case one step further: retinting the
    // interface is the interface talking about itself, not work being done for
    // the user, and the badge would be describing the very thing they can see.
    if (name.startsWith('mcp__jarvis_ui__')) return
    if (decideTool(name)) return sendTurn({ type: 'tool', name })
    if (id) heldTools.set(id, name)
  }

  const settleTool = (id, failed) => {
    const name = heldTools.get(id)
    if (name === undefined) return
    heldTools.delete(id)
    if (!failed) sendTurn({ type: 'tool', name })
  }

  // La sesion de Claude se crea solo si el usuario eligio ese cerebro. Antes
  // se preparaba incluso en modo local, lo que podia iniciar una conexion de
  // red innecesaria. `null` es intencional: el cerebro local no toca Claude.
  let session = null
  /** Si Claude no pudo arrancar en esta conexión (falta su programa): entonces responde el cerebro local. */
  let sinClaude = false
  /** La respuesta al instante (`rapido.mjs`): Haiku contesta lo conversable y pasa lo demás al cerebro completo. */
  let rapido = null
  /** Lo que se habló con la respuesta rápida desde el último turno del cerebro completo: se lo cuenta al siguiente. */
  let charla = []
  /** Lo último que respondió el cerebro completo, para que la respuesta rápida lo sepa. */
  let ultimoTrabajo = ''
  /** Calla la respuesta rápida en curso (el usuario la interrumpió). */
  let rapidoCallar = null
  if (getModo() !== 'local' && getPermisos().internet && process.env.JARVIS_RAPIDO !== '0') {
    let perfil = ''
    try { perfil = readFileSync(MEMORY_PATH, 'utf8').slice(0, 3000) } catch {}
    rapido = crearRapido(() => promptRapido({ trato: trato(), personalidad: personalidad(personalidadElegida()).instrucciones, perfil, asistente: asistente() }))
  }
  if (getModo() !== 'local' && getPermisos().internet) {
    try {
    session = query({
    prompt: userMessages(),
    options: {
      // Everything Claude Code has configured, plus the HUD as an in-process
      // server. The HUD's handler closes over this socket, so a `display` call
      // lands on screen directly — which is also why this object is built per
      // connection rather than once.
      mcpServers: {
        ...MCP_SERVERS,
        jarvis: displayServer(
          (panel) => send({ type: 'panel', panel }),
          (blade) => send({ type: 'blade', blade }),
        ),
        // The interface controls, on the same socket. A separate key because
        // MCP tool names are `mcp__<key>__<tool>` and one key can only carry
        // one server; the underscore in it is why decideTool and announceTool
        // both name `jarvis_ui` explicitly.
        jarvis_ui: uiServer((op, args) => send({ type: 'ui', op, args })),
        // The user's own Chrome, over the extension's native-host socket. It
        // holds no per-connection state, but it is built here with the rest so
        // the write gate is read once, at the same point as everything else.
        jarvis_chrome: chromeServer({ allowWrites: ALLOW_WRITES }),
        // The camera, which unlike everything else here has to ask and wait.
        jarvis_eyes: visionServer(ask),
        // Mouse, keyboard and screen of the Windows desktop.
        // Solo con «Manos» encendidas (permisos: superpoderes y control del PC), y solo en Windows por ahora.
        ...(process.platform === 'win32' && getPermisos().superpoderes && getPermisos().control_pc
          ? { jarvis_pc: desktopServer((imagen, texto) => send({ type: 'ui', op: 'vista', args: { imagen, texto } })) }
          : {}),
      },
      // A plain system prompt, not the claude_code preset. The preset is
      // tuned for a coding agent — verbose, file-oriented, and a large chunk
      // of input tokens on every turn. Replacing it makes the persona stick,
      // keeps answers short enough to speak, and cuts cost per turn.
      systemPrompt: systemPrompt() + memoryBlock(),
      // Run from the home directory so project-scoped MCP servers don't shadow
      // the global ones, and so file tools have a sane root.
      cwd: homedir(),
      // No filesystem settings at all. Left to its default the SDK loads
      // ~/.claude/settings.json and settings.local.json exactly as the CLI
      // does — which on a working machine means a bypassPermissions default
      // and a pile of allow-rules for Bash. Allow-rules are matched before the
      // permission callback, so decideTool below would never even be asked
      // about the tools it most needs to refuse. Empty makes this bridge the
      // only authority. It also stops the global CLAUDE.md riding along on
      // every voice turn, carrying instructions written for a coding agent
      // into a conversation that is meant to be two sentences long.
      //
      // The cost is that MCP servers stop being discovered too, which is why
      // mcpServers above passes them in by hand.
      settingSources: [],
      // Herramientas pensadas para una pantalla de chat que JARVIS no tiene: pregunta en voz alta.
      disallowedTools: ['AskUserQuestion', 'EnterPlanMode', 'ExitPlanMode'],
      // Stated explicitly, and it has to be.
      //
      // With no `model` here the SDK falls back to its own default, which on
      // this machine resolved to claude-opus-4-8[1m] — not what src/config.ts
      // declares for the browser-direct path, and not anything anyone chose.
      // Normally your own `/model` preference would decide, but that lives in
      // the settings files `settingSources: []` deliberately stops loading, so
      // without this line nothing in the project has a say at all.
      model: MODEL,
      effort: EFFORT,
      // Trabajos largos con el mouse (crear proyectos, conectar cuentas) necesitan muchos pasos.
      maxTurns: 250,
      permissionMode: 'default',
      // Without this the SDK only emits whole assistant messages, and JARVIS
      // would sit silent until the entire answer was written. Partial events
      // are what let speech start on the first finished sentence.
      includePartialMessages: true,
      // Signature is (toolName, input, options) and it must return a
      // PermissionResult object. Returning a bare boolean silently denies
      // everything, with the tool name arriving undefined.
      //
      // Worth knowing: this is a last gate, not the only one. Calls the CLI
      // has already settled never arrive here — its own classifier waves
      // through a `Bash: echo hello` without asking, and only reaches us for
      // something with a consequence, like a `touch`. So a deny here is
      // reliable; an absence of a call here is not proof nothing ran.
      canUseTool: async (toolName) => {
        const ok = decideTool(toolName)
        console.log(`[jarvis] tool ${toolName} -> ${ok ? 'allow' : 'deny'}`)
        return ok
          ? { behavior: 'allow' }
          : {
              behavior: 'deny',
              // Every word of this can end up spoken, so it carries no command
              // to read out — the persona is forbidden from saying one aloud.
              message:
                'Blocked: JARVIS is running in read-only mode and cannot take' +
                ' actions that change anything. Tell the user this action is' +
                ' unavailable until they enable write access on the machine.',
            }
      },
      // El programa de Claude que bajó JARVIS (server/asistente.ts): en la app instalada no va junto al SDK.
      ...(process.env.JARVIS_CLAUDE_EXE ? { pathToClaudeCodeExecutable: process.env.JARVIS_CLAUDE_EXE } : {}),
    },
  })
    } catch (err) {
      // Sin el programa de Claude (aún bajándose) o sin cuenta: piensa con el cerebro local en vez de caerse.
      console.warn('[jarvis] Claude no arrancó; sigo con el cerebro local:', err?.message ?? err)
      session = null
      sinClaude = true
    }
  }
  if (session) {

  // Pump the session's output stream to the browser for as long as it lives.
  ;(async () => {
    try {
      for await (const msg of session) {
        if (process.env.JARVIS_DEBUG === '1') {
          console.log('[msg]', msg.type, msg.event?.type ?? '')
        }

        switch (msg.type) {
          // Raw Anthropic stream events, surfaced by includePartialMessages.
          // This is the ONLY place spoken text arrives: there is no top-level
          // text_delta message in the SDK union and the 'assistant' message
          // carries no deltas either. Turn includePartialMessages off and
          // JARVIS goes completely mute.
          case 'stream_event': {
            const ev = msg.event
            if (
              ev?.type === 'content_block_delta' &&
              ev.delta?.type === 'text_delta' &&
              ev.delta.text
            ) {
              progreso.dicho = (progreso.dicho + ev.delta.text).slice(-700)
              sendTurn({ type: 'text', delta: ev.delta.text })
            }
            if (
              ev?.type === 'content_block_start' &&
              ev.content_block?.type === 'tool_use'
            ) {
              announceTool(ev.content_block.id, ev.content_block.name)
            }
            break
          }

          case 'assistant': {
            // Fallback for builds that emit whole assistant messages rather
            // than partial events. Deduped against the stream_event path.
            for (const block of msg.content ?? msg.message?.content ?? []) {
              if (block.type === 'tool_use') {
                announceTool(block.id, block.name)
              }
            }
            break
          }

          case 'user': {
            // Tool results come back as a user message. This is the only place
            // a held announcement can be resolved: a refused tool arrives with
            // is_error set and stays off the HUD, anything else ran.
            const blocks = msg.message?.content
            if (!Array.isArray(blocks)) break
            for (const block of blocks) {
              if (block?.type === 'tool_result') {
                settleTool(block.tool_use_id, block.is_error === true)
              }
            }
            break
          }

          case 'result':
            // A result is not automatically a success. The error subtypes
            // carry no `result` field at all, so reporting them as 'done' with
            // empty text is indistinguishable from a turn that simply had
            // nothing to say — the HUD stops spinning and JARVIS stands there
            // silent. Say what happened instead.
            if (msg.subtype === 'success') {
              ultimoTrabajo = String(msg.result ?? '').slice(0, 600)
              sendTurn({
                type: 'done',
                text: traducirAviso(msg.result ?? ''),
                costUsd: msg.total_cost_usd ?? null,
              })
            } else if (msg.subtype === 'error_max_turns' && (progreso.continuaciones ?? 0) < 3) {
              // Tarea larga: en vez de rendirse, sigue sola desde donde quedó (hasta 3 veces más).
              progreso.continuaciones = (progreso.continuaciones ?? 0) + 1
              console.log(`[jarvis] tarea larga: continúo sola (vez ${progreso.continuaciones})`)
              const sigue = 'Continúa exactamente donde te quedaste con la misma tarea, sin repetir lo que ya hiciste. Si ya terminaste, dilo en una frase.'
              if (deliver) { const r = deliver; deliver = null; r(sigue) } else inbox.push(sigue)
              seenTools.clear(); heldTools.clear()
              break
            } else {
              console.error(
                `[jarvis] turn failed: ${msg.subtype}`,
                msg.errors ?? '',
              )
              sendTurn({
                type: 'error',
                message: RESULT_FAILURES[msg.subtype] ?? RESULT_FAILURES.default,
              })
            }
            // Whatever was waiting on this turn to finish can go now. This is
            // the only place a turn is genuinely over.
            progreso.activo = false
            finishTurn?.()
            finishTurn = null
            // One turn's tool ids are never referred to again, and these
            // otherwise grow for as long as the socket is open.
            seenTools.clear()
            heldTools.clear()
            break

          case 'system':
            if (msg.subtype === 'init') {
              // Servers report 'pending' until first use — they connect
              // lazily — so only drop the ones that are actually unusable.
              const usable = (msg.mcp_servers ?? [])
                .filter((s) => s.status !== 'needs-auth' && s.status !== 'failed')
                .map((s) => s.name)
              send({ type: 'ready', servers: usable })
              console.log(`[jarvis] ${usable.length} MCP servers available`)
            }
            break
        }
      }
    } catch (err) {
      // Sin el programa de Claude: el puente sigue vivo y piensa con el cerebro local (el próximo arranque ya lo tendrá).
      if (/not found|ENOENT|executable/i.test(String(err?.message ?? err)) && !closed) {
        console.warn('[jarvis] falta el programa de Claude; sigo con el cerebro local:', err?.message ?? err)
        session = null
        sinClaude = true
        if (answering) sendTurn({ type: 'error', message: 'No encontré el programa de Claude; sigo con mi cerebro local, señor. Pídamelo otra vez.' })
        send({ type: 'ready', servers: ['local'] })
        return
      }
      console.error('[jarvis] session error:', err)
      send({ type: 'error', message: traducirAviso(String(err?.message ?? err)) })
      // The stream is finished either way — nothing will ever be read from it
      // again. Leaving the socket open would leave the client believing it has
      // a working bridge, and every later question would hang for ever waiting
      // on a pump that has already stopped. Close it so it reconnects.
      closed = true
      deliver?.(null)
      session.close?.()
      socket.close()
    }
    })()
  } else {
    send({ type: 'ready', servers: ['local'] })
  }

  socket.on('message', (raw) => {
    let msg
    try {
      msg = JSON.parse(raw.toString())
    } catch {
      return
    }

    if (msg.type === 'ask' && typeof msg.text === 'string') {
      // Pidió otra personalidad («modo malhablado», «háblame como un pata»): se guarda y la sesión se rehace con ella.
      const otraPersonalidad = personalidadPedida(msg.text)
      if (otraPersonalidad && msg.text.trim().split(/\s+/).length <= 10) {
        guardarPersonalidad(otraPersonalidad)
        answering = typeof msg.id === 'string' ? msg.id : null
        const p = personalidad(otraPersonalidad)
        const frase = otraPersonalidad === 'malhablado' ? `Ya, ${trato()}, carajo: desde ahora te hablo sin filtro.` : otraPersonalidad === 'reganon' ? `¡Muy bien, ${trato()}! Desde ahora te voy a llamar la atención cuando haga falta.` : `Listo, ${trato()}. Ahora soy «${p.nombre}».`
        sendTurn({ type: 'text', delta: frase })
        sendTurn({ type: 'done', text: frase, costUsd: 0 })
        answering = null
        setTimeout(() => cambiarPersonalidad(), 2500)
        return
      }
      // Le pone otro nombre al asistente («desde ahora te llamas Luna»): se le despierta y se presenta con ese nombre.
      const otroAsistente = asistenteDicho(msg.text)
      if (otroAsistente && otroAsistente.toLowerCase() !== asistente().toLowerCase()) {
        const quedo = guardarAsistente(otroAsistente)
        if (quedo) {
          for (const c of wss.clients) { try { c.send(JSON.stringify({ type: 'perfil', nombre: nombre(), asistente: quedo })) } catch {} }
          answering = typeof msg.id === 'string' ? msg.id : null
          const frase = `Listo, ${trato()}. Desde ahora me llamo ${quedo}. Para hablarme di: «Oye ${quedo}».`
          sendTurn({ type: 'text', delta: frase })
          sendTurn({ type: 'done', text: frase, costUsd: 0 })
          answering = null
          setTimeout(() => cambiarPersonalidad(), 3500)
          return
        }
      }
      // Se presentó («me llamo Isaac»): su nombre se guarda para siempre y desde ya le habla por él.
      const nuevoNombre = nombreDicho(msg.text)
      if (nuevoNombre && nuevoNombre !== nombre()) {
        guardarNombre(nuevoNombre)
        for (const c of wss.clients) { try { c.send(JSON.stringify({ type: 'perfil', nombre: nuevoNombre })) } catch {} }
        // Si solo se presentó, se contesta aquí mismo, sin gastar el cerebro.
        if (msg.text.trim().split(/\s+/).length <= 7) {
          answering = typeof msg.id === 'string' ? msg.id : null
          const frase = `Mucho gusto, ${nuevoNombre}. Lo recordaré siempre.`
          sendTurn({ type: 'text', delta: frase })
          sendTurn({ type: 'done', text: frase, costUsd: 0 })
          answering = null
          return
        }
      }
      // Interruptor por voz: "modo local" / "modo Claude" (funciona en los dos modos)
      const t0 = msg.text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      const orden = t0.trim().replace(/[.!]+$/g, '')
      const pideLocal = /^(?:oye jarvis[, ]*)?(?:(?:modo|cerebro) (?:local|propio)|desconectate de claude|usa tu (?:propio )?cerebro|usa (?:el )?cerebro local|trabaja sin claude)$/.test(orden)
        || /\b(?:activa|cambia|pon|pasa|entra)(?:te)? (?:al |a |en )?(?:modo|cerebro) (?:local|propio)\b/.test(orden)
      const pideClaude = /^(?:oye jarvis[, ]*)?(?:modo claude|conectate (?:a|con) claude|usa (?:a )?claude|vuelve a claude)$/.test(orden)
        || /\b(?:activa|cambia|pon|pasa|entra)(?:te)? (?:al |a |en )?modo claude\b/.test(orden)
      const cambio = pideLocal ? 'local' : pideClaude ? 'claude' : null
      if (cambio) {
        answering = typeof msg.id === 'string' ? msg.id : null
        if (cambio === 'claude' && !getPermisos().internet) {
          const frase = 'Internet está desactivado. Actívelo en el panel de permisos antes de usar Claude.'
          sendTurn({ type: 'text', delta: frase })
          sendTurn({ type: 'done', text: frase, costUsd: 0 })
          return
        }
        setModo(cambio)
        if (cambio === 'local') {
          precalentar()
          void ensureOllama().catch((err) => console.warn('[jarvis] cerebro local:', err.message))
        } else {
          void refreshStudioEleven()
        }
        const frase = cambio === 'local' ? `Listo, ${trato()}. Ahora pienso con mi propio cerebro, sin Claude. Recargo la interfaz.` : `Listo, ${trato()}. Vuelvo a trabajar con Claude. Recargo la interfaz.`
        sendTurn({ type: 'text', delta: frase })
        sendTurn({ type: 'done', text: frase, costUsd: 0 })
        // Reconectar aplica el aislamiento correcto: sin sesion remota en local
        // y con una sesion nueva solamente al volver expresamente a Claude.
        setTimeout(() => socket.close(), 250).unref?.()
        return
      }
      // En modo local, o en modo Claude cuando falta su programa (se está bajando): piensa el cerebro local.
      if (getModo() === 'local' || (!session && sinClaude)) {
        answering = typeof msg.id === 'string' ? msg.id : null
        void local.ask(msg.text)
        return
      }
      if (!session) {
        // Modo Claude pero esta conexión nació sin sesión (se abrió en modo local o sin Internet).
        answering = typeof msg.id === 'string' ? msg.id : null
        const frase = getPermisos().internet
          ? `Un momento, ${trato()}: me reconecto con Claude. Repítame la orden en unos segundos.`
          : 'Internet está desactivado. Actívelo en el panel de permisos para usar Claude.'
        console.log('[jarvis] orden en modo Claude sin sesión: reconectando')
        sendTurn({ type: 'text', delta: frase })
        sendTurn({ type: 'done', text: frase, costUsd: 0 })
        if (getPermisos().internet) setTimeout(() => socket.close(), 250).unref?.()
        return
      }
      /**
       * Queued behind any interrupt that is still settling.
       *
       * A barge-in is two messages in quick succession — interrupt, then the
       * new question — and session.interrupt() is asynchronous. Delivering the
       * question the instant it arrives means the agent can still be winding
       * down the previous turn, so its last tokens are emitted after the new
       * one has begun and land on the new turn's listener. Measured: ask "one",
       * interrupt, ask "two", and the answer to "two" comes back as "One."
       *
       * Waiting costs nothing when nothing is interrupting — the chain is an
       * already-resolved promise — and removes the cross-talk when there is.
       */
      void (async () => {
        let text = msg.text
        const id = typeof msg.id === 'string' ? msg.id : null
        // La revisión de cada hora lee el registro de actividad: si no hay actividad nueva, no se gasta un turno del
        // cerebro completo en concluir que no hay nada que decir.
        if (text.startsWith('[REVISION AUTOMATICA]')) {
          let reciente = false
          try { reciente = Date.now() - statSync(ACTIVITY_LOG).mtimeMs < 2 * 3600e3 } catch {}
          if (!reciente) {
            send({ type: 'done', text: 'SILENCIO', costUsd: 0, ask: id })
            return
          }
        }
        // Primero la respuesta al instante: si se contesta conversando, ya está (en un segundo, como una persona). Si hay
        // que hacer algo, dice su acuse corto y sigue el cerebro completo, que sabe lo que se habló mientras.
        if (rapido?.disponible() && !progreso.activo && !vaDirecto(text)) {
          const ahora = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' })
          const previo = ultimoTrabajo ? `(Lo último que hiciste con tus herramientas y le dijiste: «${ultimoTrabajo}»)\n` : ''
          ultimoTrabajo = ''
          answering = id
          // Con su id fijo: si el usuario interrumpe y pregunta otra cosa, lo que quede de esta no cae en la nueva.
          let callado = false
          rapidoCallar = () => { callado = true }
          const r = await rapido.responder(`(Ahora: ${ahora})\n${previo}${text}`, (delta) => { if (!callado) send({ type: 'text', delta, ask: id }) })
          rapidoCallar = null
          if (callado) return
          if (!r.accion && r.texto) {
            send({ type: 'done', text: r.texto, costUsd: 0, ask: id })
            if (answering === id) answering = null
            if (!/^SILENCIO\b/.test(r.texto)) charla = [...charla, `Usuario: ${text}`, `Tú: ${r.texto}`].slice(-12)
            return
          }
          // El rápido ya decidió que lo oído era para JARVIS: el cerebro completo lo hace sin volver a dudarlo.
          if (text.startsWith(SEGUIMIENTO)) text = text.slice(SEGUIMIENTO.length).trim()
          if (charla.length || r.texto) {
            const antes = [...charla, ...(r.texto ? [`Usuario: ${text}`, `Tú (acuse, ya dicho en voz alta): ${r.texto}`] : [])]
            text = `[Conversación reciente que ya respondiste, para tu contexto; no la repitas:\n${antes.join('\n')}]\n\n${text}`
            charla = []
          }
        }
        void settling.then(() => {
          answering = id
          Object.assign(progreso, { tarea: text.slice(0, 600), desde: Date.now(), pasos: [], dicho: '', activo: true, continuaciones: 0 })
          if (deliver) {
            const resolve = deliver
            deliver = null
            resolve(text)
          } else {
            inbox.push(text)
          }
        })
      })()
    }

    // Subagente de reportes: el usuario pregunta o pide algo MIENTRAS JARVIS trabaja. Responde aparte,
    // con un modelo rápido y sin herramientas, y el trabajo principal sigue sin interrupción.
    if (msg.type === 'lateral' && typeof msg.text === 'string' && typeof msg.id === 'string') {
      const lid = msg.id
      void responderLateral(msg.text, progreso)
        .then((text) => send({ type: 'lateral', id: lid, text }))
        .catch((err) => { console.error('[jarvis] lateral:', String(err?.message ?? err).slice(0, 200)); send({ type: 'lateral', id: lid, text: '' }) })
      return
    }

    if (msg.type === 'reply' && typeof msg.id === 'string') {
      const slot = waiting.get(msg.id)
      if (slot) {
        waiting.delete(msg.id)
        clearTimeout(slot.timer)
        slot.resolve(msg)
      }
    }

    if (msg.type === 'interrupt') {
      rapidoCallar?.()
      local.interrupt()
      // Held so the next question can wait for it rather than racing it.
      const stopped = turnFinished()
      // Si el cerebro está trabado, interrupt() puede no terminar nunca y todas las
      // órdenes nuevas se quedaban esperando detrás (7-nov-2026): se le pone tope.
      settling = Promise.race([
        Promise.resolve(session?.interrupt?.()).catch(() => {}),
        new Promise((r) => setTimeout(r, SETTLE_CAP_MS)),
      ])
        .then(() =>
          Promise.race([
            stopped,
            new Promise((r) => setTimeout(r, SETTLE_CAP_MS)),
          ]),
        )
    }
  })

  // Latido: mientras la conexion vive, avisa a la pantalla cada 15 s que el
  // cerebro sigue ahi, para que una tarea larga (un comando que tarda minutos)
  // no se de por perdida.
  // Va con el turno en curso: solo ese turno se da por vivo, no uno cuya respuesta ya se perdió.
  const latido = setInterval(() => send({ type: 'latido', ...(answering ? { ask: answering } : {}) }), 15_000)
  socket.on('close', () => clearInterval(latido))

  socket.on('close', (codigo, motivo) => {
    // Con hora y motivo: sin eso, cientos de «disconnected» no decían si fue una recarga, un error o la red.
    console.log(`[jarvis] ${new Date().toISOString()} client disconnected (${codigo}${motivo?.length ? ` ${String(motivo).slice(0, 120)}` : ''})`)
    closed = true
    deliver?.(null)
    session?.close?.()
    rapido?.cerrar()
  })
})
