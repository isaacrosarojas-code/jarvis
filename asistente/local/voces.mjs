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
        return [{ id: `clon-${d.name}`, nombre: info.nombre || d.name, pais: 'Clonada', genero: info.genero || '', motor: info.motor === 'elevenlabs' ? 'elevenlabs' : 'clonada', elevenlabs_id: info.elevenlabs_id, muestra: join(CLONADAS, d.name, 'muestra.wav'), etiquetas: ['clonada'] }]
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
let proc = null, buf = '', esperas = [], fila = Promise.resolve()
/** Sin hablar en este tiempo, el proceso de la voz se cierra: no ocupa memoria mientras JARVIS calla. Al hablar, vuelve. */
const VOZ_OCIOSA_MS = 2 * 60_000
let reposo = null
function dormirLuego() {
  clearTimeout(reposo)
  reposo = setTimeout(() => { if (!esperas.length) { proc?.stdin.end(); proc?.kill(); proc = null } }, VOZ_OCIOSA_MS)
  reposo.unref?.()
}
function encender() {
  if (proc && proc.exitCode === null) return
  proc = spawn(process.env.STUDIO_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), [SCRIPT], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, PYTHONIOENCODING: 'utf-8' } })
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
  proc.on('error', () => { proc = null })
  proc.on('exit', () => { proc = null; for (const e of esperas.splice(0)) e({ ok: false, error: 'la voz neural se cerró (¿falta Python?)' }) })
}

/** Dice `texto` con una voz neural del catálogo: devuelve el MP3. Con `tiempos`, trae en `palabras` el segundo de cada una. */
export function decirNeural(texto, v, tiempos = false) {
  const trabajo = fila.then(async () => {
    encender()
    const dir = join(tmpdir(), 'jarvis-voz-neural'); await mkdir(dir, { recursive: true })
    const salida = join(dir, `voz_${Date.now()}.mp3`)
    const r = await new Promise((ok, falla) => {
      const t = setTimeout(() => falla(new Error('la voz neural tardó demasiado (¿sin internet?)')), 60e3)
      esperas.push((j) => { clearTimeout(t); ok(j) })
      proc?.stdin.write(JSON.stringify({ texto, voz: v.voz, salida, rate: v.rate, pitch: v.pitch, ...(tiempos ? { tiempos } : {}) }) + '\n', 'utf8')
    })
    dormirLuego()
    if (!r.ok) throw new Error(r.error || 'la voz neural falló')
    try { return Object.assign(await readFile(salida), r.palabras ? { palabras: r.palabras } : {}) } finally { unlink(salida).catch(() => {}) }
  })
  fila = trabajo.catch(() => {})
  return trabajo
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
