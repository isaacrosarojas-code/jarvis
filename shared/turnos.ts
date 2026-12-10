/**
 * Cuándo habla JARVIS en una reunión, como una persona educada (lo usa web/asistente/lib/reunion.ts):
 * - habla si lo nombran (en cualquier modo menos «Solo notas») o si el dueño se lo pide;
 * - en «Vende contigo» (`responder`) participa como un vendedor del equipo: responde las preguntas y lo que dice el
 *   cliente (una objeción, una duda, lo que necesita) cuando el dueño no lo hace, y el modelo decide si hace falta decir
 *   algo (`reunion.mjs`). Hasta el 9 de diciembre solo respondía preguntas y cada 25 s: casi nunca hablaba;
 * - nunca interrumpe: espera un silencio de verdad (~1,5 s) en toda la llamada;
 * - si alguien empieza a hablar mientras él habla, se calla y deja seguir la reunión;
 * - no responde saludos ni charla, ni lo que el dueño ya respondió, ni habla muy seguido (salvo que lo nombren);
 * - «JARVIS, silencio» lo calla hasta «JARVIS, participa».
 */
import { buscarNombre } from './nombre-oido.ts'

/** Silencio que espera antes de tomar la palabra (una persona deja ~0,2 s; una IA, más, para no pisar a nadie). */
export const SILENCIO_PARA_HABLAR = 1500
/** Si alguien habla encima de JARVIS más que esto, JARVIS se calla (un «ajá» corto no lo corta). */
export const ENCIMA_PARA_CALLAR = 450
/** Entre dos intervenciones que nadie le pidió, por lo que dijo el cliente; una pregunta espera menos. */
export const PAUSA_ENTRE_INTERVENCIONES = 12_000
export const PAUSA_ANTES_DE_RESPONDER = 4000
/** Cuánto espera a que el dueño responda una pregunta antes de responderla él. */
export const ESPERA_AL_DUENO = 2500

const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Le hablan a él: su nombre (como lo escriba el oído) o «el asistente», «la IA». */
export function meNombran(texto: string, nombre = 'jarvis'): boolean {
  return buscarNombre(texto, nombre) !== null || /\b(el|tu|su|al|del) asistente\b|\bla (ia|inteligencia artificial)\b|\bassistant\b/.test(sinTildes(texto))
}

/** Una pregunta (por los signos o por cómo empieza). */
export function esPregunta(texto: string): boolean {
  const t = sinTildes(texto).trim()
  if (/[?¿]/.test(texto)) return true
  return /^(y )?(que|como|cuanto|cuantos|cuantas|cuando|donde|por que|para que|quien|cual|cuales|puedo|puede|pueden|se puede|tiene|tienen|hay|es posible|sirve|incluye|viene|me (puedes|podrias)|what|how|when|where|why|can|does|is there)\b/.test(t)
}

/** Saludos, despedidas y relleno: nada que responder. */
export function esRelleno(texto: string): boolean {
  const t = sinTildes(texto).replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!t) return true
  if (t.split(' ').length > 6) return false
  return /^(hola|buenas|buenos dias|buenas tardes|buenas noches|que tal|como estas|como estan|chau|chao|adios|hasta luego|nos vemos|gracias|muchas gracias|ok|okay|vale|ya|si|no|aja|claro|perfecto|genial|listo|bueno|mmm|eh|este|me escuchan|se escucha|me oyes|me ven)( [a-z]+){0,3}$/.test(t)
}

const INGLES = new Set('the is are was were be been i im i\'m you your it its this that and to of for with have has had what my me we they he she do does not year old help yes hello thank thanks please can will would about just'.split(' '))
const ESPANOL = new Set('de la que el en y los las se no un una por con para es lo como mas pero le ya o este esta si porque cuando muy sin sobre tambien me hay donde yo tu te mi nos eso esto algo bien quiero puedes tienes hola gracias entonces bueno pues'.split(' '))

/**
 * Si un subtítulo de Meet salió en inglés: pasa cuando Meet cree que la reunión es en inglés y escribe lo que se dice en
 * español como si fuera inglés («I'm a 22 year old. This is.», visto el 9 de diciembre). Cuenta palabras comunes de cada
 * idioma; con dos o más de inglés y más que de español, es inglés.
 */
export function pareceIngles(texto: string): boolean {
  const ps = sinTildes(texto).replace(/[^a-z'\s]/g, ' ').split(/\s+/).filter(Boolean)
  const en = ps.filter((p) => INGLES.has(p)).length
  const es = ps.filter((p) => ESPANOL.has(p)).length
  return en >= 2 && en > es
}

export type OrdenDueno = 'callar' | 'participar' | 'responder' | null
/** Lo que el dueño le ordena por voz en la reunión («JARVIS, silencio», «JARVIS, participa», «JARVIS, responde tú»). */
export function ordenDelDueno(texto: string, nombre = 'jarvis'): OrdenDueno {
  if (!meNombran(texto, nombre)) return null
  const t = sinTildes(texto)
  const m = buscarNombre(texto, nombre)
  const resto = m ? sinTildes(texto.slice(m.index + m[0].length)).replace(/[^a-z\s]/g, ' ').trim() : t
  if (/\b(silencio|callate|calla|detente|no hables|deja de hablar|basta)\b/.test(t)) return 'callar'
  // «JARVIS, para» o «JARVIS, espera» a secas (no «JARVIS, ¿para qué sirve…?»).
  if (/^(para|espera|stop|ya)( ya| por favor| un momento)?$/.test(resto)) return 'callar'
  if (/\b(participar?|vuelve|puedes hablar|habla tu|ayudame|ayudanos|sigue participando)\b/.test(t)) return 'participar'
  if (/\b(responde|contesta|explica|explicales|dile|diles|cuentales|ayuda)\b/.test(t)) return 'responder'
  return 'responder'
}

export type Situacion = {
  modo: 'notas' | 'sugerir' | 'responder'
  /** El dueño lo mandó a callar y no le dijo que vuelva. */
  silenciado: boolean
  /** Lo nombraron en la última frase (o el dueño le pidió responder). */
  nombrado: boolean
  /** La última frase es una pregunta y no es relleno. */
  pregunta: boolean
  /** Lo último lo dijo el dueño (no se le responde al dueño salvo que nombre a JARVIS). */
  delDueno: boolean
  /** ms desde la última vez que JARVIS habló sin que se lo pidieran. */
  desdeSuUltima: number
}

export type Decision = 'hablar' | 'sugerir' | 'nada'
/** ¿Toma la palabra, solo te sugiere, o nada? */
export function decidirTurno(s: Situacion): Decision {
  if (s.modo === 'notas') return 'nada'
  if (s.silenciado) return s.nombrado && !s.delDueno ? 'sugerir' : 'nada'
  // Si le hablan a él, responde (como una persona a la que llaman por su nombre), en «Te sugiere» también.
  if (s.nombrado) return 'hablar'
  if (s.delDueno) return 'nada'
  if (s.modo !== 'responder') return 'sugerir'
  return s.desdeSuUltima >= (s.pregunta ? PAUSA_ANTES_DE_RESPONDER : PAUSA_ENTRE_INTERVENCIONES) ? 'hablar' : 'sugerir'
}
