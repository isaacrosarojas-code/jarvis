// Dónde guarda el asistente lo de cada quien: memoria, voz, permisos, estudio, modelos locales.
// Nunca dentro del repo. JARVIS 2.0 lo pasa en JARVIS_DATOS (Opciones → Asistente); sin eso, la carpeta de la app.
// Quien ya tenía el JARVIS de antes apunta JARVIS_DATOS a esa carpeta y sigue con todo lo suyo.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const base = process.env.APPDATA || (process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support') : process.env.XDG_CONFIG_HOME || join(homedir(), '.config'))
export const DATOS = process.env.JARVIS_DATOS || join(base, 'jarvis', 'asistente')
export const CEREBRO = join(DATOS, 'cerebro')
export const SCRIPTS = join(DATOS, 'scripts')
export const PIPER = join(DATOS, 'piper')
export const ESTUDIO = join(DATOS, 'studio')
for (const d of [DATOS, CEREBRO, join(ESTUDIO, 'data')]) {
  try { mkdirSync(d, { recursive: true }) } catch { /* sin permiso: lo dirá quien la use */ }
}

const PERFIL = join(CEREBRO, 'perfil.json')
function leerPerfil() {
  try { return existsSync(PERFIL) ? JSON.parse(readFileSync(PERFIL, 'utf8')) : {} } catch { return {} }
}

/** El nombre de quien usa JARVIS, si ya lo dijo: `cerebro/perfil.json` { "nombre": "…" }, o JARVIS_USUARIO. Si no, ''. */
export function nombre() {
  return String(process.env.JARVIS_USUARIO || leerPerfil().nombre || '').trim()
}

/** Cómo se llama quien usa JARVIS, para los textos sobre él. */
export function usuario() {
  return nombre() || 'el usuario'
}

/** Cómo le habla JARVIS: por su nombre si ya lo sabe; si no, «señor». */
export function trato() {
  return nombre() || 'señor'
}

/** Guarda su nombre para siempre (sobrevive a cerrar JARVIS y a las actualizaciones: vive en su carpeta de datos). */
export function guardarNombre(n) {
  const limpio = String(n || '').trim().replace(/\s+/g, ' ').slice(0, 40)
  if (!limpio) return ''
  const perfil = { ...leerPerfil(), nombre: limpio, desde: new Date().toISOString() }
  try {
    const tmp = PERFIL + '.tmp'
    writeFileSync(tmp, JSON.stringify(perfil, null, 2))
    renameSync(tmp, PERFIL)
  } catch { /* sin permiso: queda para esta vez */ }
  return limpio
}

/**
 * Cómo se llama el asistente: «JARVIS» de fábrica, o el nombre que le puso quien lo usa («Luna», «Max»…). Con ese nombre
 * se le despierta («Oye Luna») y así se presenta. Vive en `cerebro/perfil.json` { "asistente": "…" }.
 */
export function asistente() {
  const n = String(leerPerfil().asistente || '').trim()
  return n || 'JARVIS'
}

/** Guarda el nombre del asistente (2 a 20 letras). Devuelve el que quedó, o '' si no sirve. */
export function guardarAsistente(n) {
  const limpio = String(n || '').normalize('NFC').trim().replace(/[^\p{L}\s-]/gu, '').replace(/\s+/g, ' ').slice(0, 20)
  if (limpio.length < 2) return ''
  const bonito = limpio.charAt(0).toUpperCase() + limpio.slice(1)
  const perfil = { ...leerPerfil(), asistente: bonito }
  try {
    const tmp = PERFIL + '.tmp'
    writeFileSync(tmp, JSON.stringify(perfil, null, 2))
    renameSync(tmp, PERFIL)
  } catch { /* sin permiso */ }
  return bonito
}

/** «Te llamas Luna», «tu nombre es Viernes», «a partir de ahora te llamas Max», «llámate Nova» → el nombre; si no, null. */
export function asistenteDicho(texto) {
  const t = String(texto || '').replace(/[«»"“”.,;!¡?¿]/g, ' ')
  const m = /\b(?:(?:desde|a partir de) (?:hoy|ahora)\s+)?(?:te llamas|tu nombre (?:es|ser[aá])|ll[aá]mate|te vas a llamar|te llamar[eé]|quiero que te llames|cambia(?:te)? (?:tu|el) nombre a)\s+([a-záéíóúñü]{2,20})\b/i.exec(t)
  if (!m || /^(el|la|un|una|como|asi|así|igual|nada|jarvis)$/i.test(m[1]) && !/^jarvis$/i.test(m[1])) return null
  return m[1]
}

/** La personalidad elegida (`asistente/local/personalidades.mjs`), o ''. */
export function personalidadElegida() {
  return String(leerPerfil().personalidad || '')
}

/** Guarda la personalidad elegida en el perfil, junto al nombre. */
export function guardarPersonalidad(id) {
  const perfil = { ...leerPerfil(), personalidad: String(id || '') }
  try {
    const tmp = PERFIL + '.tmp'
    writeFileSync(tmp, JSON.stringify(perfil, null, 2))
    renameSync(tmp, PERFIL)
  } catch { /* sin permiso */ }
}

const NO_ES_NOMBRE = /^(el|la|los|las|un|una|tu|su|mi|que|como|jarvis|señor|senor|asistente|usuario|bien|mal|nuevo|nueva|aqui|aca|yo|de|del|para|por)$/i
/**
 * Si en lo que dijo se presenta («me llamo Isaac», «mi nombre es Ana María», «llámame Isa», «dime Pepe»), su nombre con
 * mayúscula. Si no, null.
 */
export function nombreDicho(texto) {
  const t = String(texto || '').replace(/[«»"“”.,;!¡?¿]/g, ' ')
  const m = /\b(?:me llamo|mi nombre es|ll[aá]mame|puedes llamarme|quiero que me llames|dime|ll[aá]meme|mi nombre:)\s+([a-záéíóúñü]{2,20})(?:\s+([a-záéíóúñü]{2,20}))?/i.exec(t)
  if (!m || NO_ES_NOMBRE.test(m[1])) return null
  // «dime la hora» no es un nombre: con «dime» solo vale si no sigue nada más.
  if (/^dime$/i.test(/\b(dime)\b/i.exec(m[0])?.[1] ?? '') && t.trim().split(/\s+/).length > 3) return null
  const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
  const segundo = m[2] && !NO_ES_NOMBRE.test(m[2]) && /^(mar[ií]a|jos[eé]|luis|carlos|ana|antonio|miguel|juan|andr[eé]s|alberto|fernanda|alejandra|elena|isabel)$/i.test(m[2]) ? ` ${cap(m[2])}` : ''
  return cap(m[1]) + segundo
}

// Si JARVIS 2.0 lo levantó (server/asistente.ts) y JARVIS se cierra de golpe, este proceso se cierra también.
const padre = Number(process.env.JARVIS_PADRE || 0)
if (padre) {
  setInterval(() => {
    try { process.kill(padre, 0) } catch { process.exit(0) }
  }, 5000).unref()
}
