// Las voces de JARVIS: el catálogo (voces neurales de cada país, mujer y varón, también tiernas), las voces clonadas de
// cada quien y cuál está elegida. Todo en <datos>/voz: config.json { "voz": "<id>" } y clonadas/<id>/ con su
// muestra.wav e info.json { nombre, motor: "local" | "elevenlabs", elevenlabs_id? }.
// Las neurales (edge-tts, `voz_neural.py`) suenan muy fluidas y necesitan internet; las clonadas locales usan Chatterbox
// (`voz_propia.mjs`), y las de ElevenLabs, la llave de cada quien.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { readFile, unlink, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { DATOS } from '../datos.mjs'
import { vozPropiaLista } from './voz_propia.mjs'

export const CARPETA_VOZ = join(DATOS, 'voz')
const CLONADAS = join(CARPETA_VOZ, 'clonadas')
const CONFIG = join(CARPETA_VOZ, 'config.json')

// Tierna: un poco más lenta y más aguda. Grave: más lenta y más baja (la de JARVIS de la película).
// Cambiar mucho el tono a la voz neural la vuelve metálica y menos nítida: solo un toque, el resto lo da la voz elegida.
const TIERNA_M = { rate: '-5%', pitch: '+6Hz' }
const TIERNA_V = { rate: '-5%', pitch: '+4Hz' }
const GRAVE = { rate: '-3%', pitch: '-4Hz' }
const n = (id, nombre, pais, genero, voz, extra = {}, etiquetas = []) => ({ id, nombre, pais, genero, motor: 'neural', voz, ...extra, etiquetas })

/** Las voces que vienen con JARVIS. El id no cambia aunque cambie el nombre. */
export const CATALOGO = [
  n('jarvis-grave', 'JARVIS (grave)', 'Latina neutra', 'varon', 'es-MX-JorgeNeural', GRAVE, ['JARVIS']),
  n('pe-camila', 'Camila', 'Perú', 'mujer', 'es-PE-CamilaNeural'),
  n('pe-alex', 'Alex', 'Perú', 'varon', 'es-PE-AlexNeural'),
  n('pe-camila-tierna', 'Camila tierna', 'Perú', 'mujer', 'es-PE-CamilaNeural', TIERNA_M, ['tierna']),
  n('pe-alex-tierno', 'Alex tierno', 'Perú', 'varon', 'es-PE-AlexNeural', TIERNA_V, ['tierna']),
  n('mx-dalia', 'Dalia', 'México', 'mujer', 'es-MX-DaliaNeural'),
  n('mx-jorge', 'Jorge', 'México', 'varon', 'es-MX-JorgeNeural'),
  n('mx-dalia-tierna', 'Dalia tierna', 'México', 'mujer', 'es-MX-DaliaNeural', TIERNA_M, ['tierna']),
  n('ar-elena', 'Elena', 'Argentina', 'mujer', 'es-AR-ElenaNeural'),
  n('ar-tomas', 'Tomás', 'Argentina', 'varon', 'es-AR-TomasNeural'),
  n('co-salome', 'Salomé', 'Colombia', 'mujer', 'es-CO-SalomeNeural'),
  n('co-gonzalo', 'Gonzalo', 'Colombia', 'varon', 'es-CO-GonzaloNeural'),
  n('cl-catalina', 'Catalina', 'Chile', 'mujer', 'es-CL-CatalinaNeural'),
  n('cl-lorenzo', 'Lorenzo', 'Chile', 'varon', 'es-CL-LorenzoNeural'),
  n('la-paloma', 'Paloma', 'Latina neutra', 'mujer', 'es-US-PalomaNeural'),
  n('la-alonso', 'Alonso', 'Latina neutra', 'varon', 'es-US-AlonsoNeural'),
  n('la-paloma-tierna', 'Paloma tierna', 'Latina neutra', 'mujer', 'es-US-PalomaNeural', TIERNA_M, ['tierna']),
  n('uy-valentina', 'Valentina', 'Uruguay', 'mujer', 'es-UY-ValentinaNeural'),
  n('uy-mateo', 'Mateo', 'Uruguay', 'varon', 'es-UY-MateoNeural'),
  n('ve-paola', 'Paola', 'Venezuela', 'mujer', 'es-VE-PaolaNeural'),
  n('ve-sebastian', 'Sebastián', 'Venezuela', 'varon', 'es-VE-SebastianNeural'),
  n('ec-andrea', 'Andrea', 'Ecuador', 'mujer', 'es-EC-AndreaNeural'),
  n('ec-luis', 'Luis', 'Ecuador', 'varon', 'es-EC-LuisNeural'),
  n('bo-sofia', 'Sofía', 'Bolivia', 'mujer', 'es-BO-SofiaNeural'),
  n('bo-marcelo', 'Marcelo', 'Bolivia', 'varon', 'es-BO-MarceloNeural'),
  // Las que conversan: hablan como quien le cuenta algo a un amigo. Son las más sueltas para narrar un corto.
  n('conversa-andres', 'Andrés, el que conversa', 'Latina neutra', 'varon', 'en-US-AndrewMultilingualNeural', {}, ['conversa']),
  n('conversa-bruno', 'Bruno, el que conversa', 'Latina neutra', 'varon', 'en-US-BrianMultilingualNeural', {}, ['conversa']),
  n('conversa-ava', 'Ava, la que conversa', 'Latina neutra', 'mujer', 'en-US-AvaMultilingualNeural', {}, ['conversa']),
  n('conversa-emma', 'Emma, la que conversa', 'Latina neutra', 'mujer', 'en-US-EmmaMultilingualNeural', {}, ['conversa']),
  n('es-elvira', 'Elvira', 'España', 'mujer', 'es-ES-ElviraNeural'),
  n('es-alvaro', 'Álvaro', 'España', 'varon', 'es-ES-AlvaroNeural'),
  n('es-ximena-tierna', 'Ximena tierna', 'España', 'mujer', 'es-ES-XimenaNeural', TIERNA_M, ['tierna']),
]

export function leerConfig() {
  try { return JSON.parse(readFileSync(CONFIG, 'utf8')) } catch { return {} }
}
export function guardarConfig(cambios) {
  mkdirSync(CARPETA_VOZ, { recursive: true })
  const c = { ...leerConfig(), ...cambios, cambiado: new Date().toISOString() }
  writeFileSync(CONFIG, JSON.stringify(c, null, 2))
  return c
}

/** Las voces clonadas de esta computadora. */
export function clonadas() {
  try {
    return readdirSync(CLONADAS, { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => {
      try {
        const info = JSON.parse(readFileSync(join(CLONADAS, d.name, 'info.json'), 'utf8'))
        return [{ id: `clon-${d.name}`, nombre: info.nombre || d.name, pais: 'Clonada', genero: info.genero || '', motor: info.motor === 'elevenlabs' ? 'elevenlabs' : 'clonada', base: info.base, elevenlabs_id: info.elevenlabs_id, muestra: join(CLONADAS, d.name, 'muestra.wav'), etiquetas: ['clonada'] }]
      } catch { return [] }
    })
  } catch { return [] }
}

export const todas = () => [...CATALOGO, ...clonadas()]
/** La voz de JARVIS si nadie eligió otra: la neural grave, fluida y gratis (sin internet, Piper la reemplaza). */
export const PREDETERMINADA = 'jarvis-grave'

/** La voz elegida; sin elegir, la predeterminada. null solo si se quitó a propósito: entonces la de antes (ElevenLabs o Piper). */
export function elegida() {
  const c = leerConfig()
  // Quien ya usaba su voz propia (Chatterbox) sigue con ella hasta que elija otra.
  const id = 'voz' in c ? c.voz : vozPropiaLista() ? null : PREDETERMINADA
  return id ? todas().find((v) => v.id === id) ?? null : null
}

/**
 * Crea la carpeta de una voz clonada nueva; devuelve su id, su nombre y dónde va su muestra. Se pueden tener todas las
 * que quieras: si el nombre ya lo usa otra, va con número («Mi voz 2»).
 */
export function nuevaClonada(nombre, info) {
  nombre = String(nombre || 'Mi voz').trim().slice(0, 40) || 'Mi voz'
  const usados = new Set(clonadas().map((v) => v.nombre.toLowerCase()))
  for (let k = 2, raiz = nombre; usados.has(nombre.toLowerCase()); k++) nombre = `${raiz} ${k}`
  const base = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'voz'
  let carpeta = base, i = 2
  while (existsSync(join(CLONADAS, carpeta))) carpeta = `${base}-${i++}`
  mkdirSync(join(CLONADAS, carpeta), { recursive: true })
  writeFileSync(join(CLONADAS, carpeta, 'info.json'), JSON.stringify({ nombre, creada: new Date().toISOString(), ...info }, null, 2))
  return { id: `clon-${carpeta}`, nombre, carpeta: join(CLONADAS, carpeta), muestra: join(CLONADAS, carpeta, 'muestra.wav') }
}

/** Borra una voz clonada (solo las de `clonadas/`). Devuelve si existía. */
export function borrarClonada(id) {
  const carpeta = String(id || '').replace(/^clon-/, '')
  if (!String(id).startsWith('clon-') || !/^[a-z0-9-]{1,40}$/.test(carpeta) || !existsSync(join(CLONADAS, carpeta, 'info.json'))) return false
  rmSync(join(CLONADAS, carpeta), { recursive: true, force: true })
  return true
}

// --- el proceso de las voces neurales -------------------------------------------------------------------------------
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'voz_neural.py')
/** Los pedidos en marcha, por su número: el proceso hace varios a la vez y contesta cada uno cuando acaba. */
let proc = null, buf = '', esperas = new Map(), cuenta = 0
/** Sin hablar en este tiempo, el proceso de la voz se cierra: no ocupa memoria mientras JARVIS calla. Al hablar, vuelve. */
const VOZ_OCIOSA_MS = 2 * 60_000
let reposo = null
function dormirLuego() {
  clearTimeout(reposo)
  reposo = setTimeout(() => { if (!esperas.size) { proc?.stdin.end(); proc?.kill(); proc = null } }, VOZ_OCIOSA_MS)
  reposo.unref?.()
}
function encender() {
  if (proc && proc.exitCode === null) return
  const este = proc = spawn(process.env.STUDIO_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), [SCRIPT], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, PYTHONIOENCODING: 'utf-8' } })
  buf = ''
  const suyos = esperas = new Map()
  proc.stdout.setEncoding('utf8')
  proc.stdout.on('data', (d) => {
    buf += d
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const linea = buf.slice(0, i).trim(); buf = buf.slice(i + 1)
      let j; try { j = JSON.parse(linea) } catch { continue }
      if (j.listo) continue
      const p = suyos.get(j.id)
      if (!p) continue
      if (j.trozo) { p.trozo?.(Buffer.from(j.trozo, 'base64')); continue }
      suyos.delete(j.id)
      p.fin(j)
    }
  })
  const cae = () => {
    if (proc === este) proc = null
    for (const p of suyos.values()) p.fin({ ok: false, error: 'la voz neural se cerró (¿falta Python?)' })
    suyos.clear()
  }
  proc.on('error', cae)
  proc.on('exit', cae)
  proc.stdin.on('error', () => {})
}

/**
 * La misma voz, más rápida o más aguda: `rapidez` y `tono` multiplican (1 = como es). Lo hace la propia voz al hablar, no
 * un estirado del audio después: por eso no suena a robot.
 */
export function conComo(v, como) {
  const num = (x, a, b) => (Number.isFinite(+x) && +x > 0 ? Math.max(a, Math.min(b, +x)) : 1)
  const r = num(como?.rapidez, 0.6, 1.7), t = num(como?.tono, 0.75, 1.35), signo = (x) => (x < 0 ? '' : '+') + Math.round(x)
  if (r === 1 && t === 1) return v
  return { ...v, rate: `${signo(((1 + (parseFloat(v.rate) || 0) / 100) * r - 1) * 100)}%`, pitch: `${signo((parseFloat(v.pitch) || 0) + (t - 1) * (v.genero === 'mujer' ? 205 : 125))}Hz` }
}

/** La neural que presta su habla a una clonada: la de su género (o la que diga su `base`). */
export const baseDe = (v) => CATALOGO.find((c) => c.id === v?.base) ?? CATALOGO.find((c) => c.id === (v?.genero === 'mujer' ? 'pe-camila' : 'pe-alex'))

/**
 * Dice `texto` con una voz neural del catálogo: devuelve el MP3. Con `tiempos`, trae en `palabras` el segundo de cada una.
 * `alTrozo`: cada pedazo del MP3 en cuanto llega, para que suene antes de tenerlo entero.
 */
export async function decirNeural(texto, v, tiempos = false, alTrozo = undefined) {
  const dir = join(tmpdir(), 'jarvis-voz-neural'); await mkdir(dir, { recursive: true })
  encender()
  const id = ++cuenta, salida = join(dir, `voz_${process.pid}_${Date.now()}_${id}.mp3`), suyos = esperas
  const r = await new Promise((ok) => {
    const t = setTimeout(() => { suyos.delete(id); ok({ ok: false, error: 'la voz neural tardó demasiado (¿sin internet?)' }) }, 60e3)
    suyos.set(id, { trozo: alTrozo, fin: (j) => { clearTimeout(t); ok(j) } })
    proc?.stdin.write(JSON.stringify({ id, texto, voz: v.voz, salida, rate: v.rate, pitch: v.pitch, ...(tiempos ? { tiempos } : {}), ...(alTrozo ? { corrido: true } : {}) }) + '\n', 'utf8')
  })
  dormirLuego()
  if (!r.ok) throw new Error(r.error || 'la voz neural falló')
  try { return Object.assign(await readFile(salida), r.palabras ? { palabras: r.palabras } : {}) } finally { unlink(salida).catch(() => {}) }
}

const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const PAISES = { peru: 'Perú', peruana: 'Perú', peruano: 'Perú', mexico: 'México', mexicana: 'México', mexicano: 'México', argentina: 'Argentina', argentino: 'Argentina', colombia: 'Colombia', colombiana: 'Colombia', colombiano: 'Colombia', chile: 'Chile', chilena: 'Chile', chileno: 'Chile', uruguay: 'Uruguay', uruguaya: 'Uruguay', uruguayo: 'Uruguay', venezuela: 'Venezuela', venezolana: 'Venezuela', venezolano: 'Venezuela', ecuador: 'Ecuador', ecuatoriana: 'Ecuador', ecuatoriano: 'Ecuador', bolivia: 'Bolivia', boliviana: 'Bolivia', boliviano: 'Bolivia', espana: 'España', espanola: 'España', espanol: 'España', neutra: 'Latina neutra', neutro: 'Latina neutra', latina: 'Latina neutra', latino: 'Latina neutra' }

/** Busca la voz que se pidió con palabras («argentina de mujer», «Camila tierna», «la mía», «la de JARVIS»). */
export function buscarVoz(pedido) {
  const p = sinTildes(pedido)
  const lista = todas()
  const exacta = lista.find((v) => sinTildes(v.id) === p || sinTildes(v.nombre) === p) || lista.find((v) => p.includes(sinTildes(v.nombre)))
  if (exacta) return exacta
  if (/\b(mia|mi voz|clonada)\b/.test(p)) return clonadas()[0] ?? null
  if (/jarvis|pelicula|iron/.test(p)) return CATALOGO[0]
  const palabra = Object.keys(PAISES).find((k) => new RegExp(`\\b${k}\\b`).test(p))
  const pais = palabra && PAISES[palabra]
  // «mexicano» pide varón y «peruana» mujer, salvo que diga otra cosa.
  const genero = /\b(mujer|femenina|chica|senora|ella)\b/.test(p) ? 'mujer' : /\b(varon|hombre|masculina|chico|senor|el)\b/.test(p) ? 'varon'
    : palabra && palabra.endsWith('o') && palabra !== 'mexico' && palabra !== 'neutro' ? 'varon' : palabra && /(na|la|ya)$/.test(palabra) && !['argentina', 'neutra'].includes(palabra) ? 'mujer' : null
  const tierna = /tiern/.test(p)
  if (!pais && !genero && !tierna) return null
  const candidatas = CATALOGO.filter((v) => (!pais || v.pais === pais) && (!genero || v.genero === genero))
  return candidatas.find((v) => tierna === v.etiquetas.includes('tierna')) ?? candidatas[0] ?? null
}
