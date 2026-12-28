/**
 * «Mi equipo» (`server/oficina.ts`, `web/src/Oficina.tsx`): los agentes de JARVIS vistos como un equipo con puestos. Cada
 * uno es una parte de JARVIS que ya trabaja (la competencia, el guion, las imágenes, los clips, el montaje, la cola, las
 * vistas), y en la reunión del día dice con su voz lo que hizo de verdad, lo que sigue y lo que necesita de ti.
 */

export type IdAgente = 'coordina' | 'investiga' | 'guiones' | 'imagenes' | 'video' | 'edita' | 'publica' | 'mide'

export interface Agente {
  id: IdAgente
  nombre: string
  puesto: string
  /** Su voz, del catálogo de JARVIS (`asistente/local/voces.mjs`), y cómo la usa: cada quien, la suya. */
  voz: string
  como?: { rapidez?: number; tono?: number }
  /** Lo que hace, y con qué. */
  hace: string
  /** Lo que puede hacer por ti si se lo pides: con esto se presenta. */
  sabe: string[]
  /** Cómo habla: lo que hace que no suene igual que los demás. */
  habla: string
}

/** En el orden en que pasa el trabajo: cada uno recibe lo del anterior. */
export const EQUIPO: Agente[] = [
  {
    id: 'coordina', nombre: 'Abril', puesto: 'Coordinación', voz: 'co-salome', como: { rapidez: 1.03 },
    hace: 'Reparte el trabajo del día y te dice qué necesita tu sí.',
    sabe: ['contarte cómo va el día en dos frases', 'pasarle un pedido tuyo a quien le toca', 'apuntarte un pendiente y recordártelo', 'guardar lo que decides para que nadie lo olvide'],
    habla: 'cálida y ordenada, como una hermana mayor que tiene todo bajo control; va al grano y pregunta poco'
  },
  {
    id: 'investiga', nombre: 'Tadeo', puesto: 'Investigación', voz: 'la-alonso', como: { rapidez: 1.05 },
    hace: 'Mira qué se está viendo en TikTok y Shorts y qué le funciona a tu competencia.',
    sabe: ['decirte qué historias se están viendo esta semana y por qué', 'revisar otra vez a tu competencia ahora mismo', 'mirar una cuenta o un tema que le digas'],
    habla: 'curioso y emocionado, como el amigo que siempre te cuenta lo último; da el dato y luego lo que significa para ti'
  },
  {
    id: 'guiones', nombre: 'Renata', puesto: 'Guiones', voz: 'pe-camila-tierna', como: { rapidez: 1.05 },
    hace: 'Escribe la historia y el gancho de cada video.',
    sabe: ['proponerte tres ideas de historia', 'escribir el gancho de un tema tuyo', 'cambiar un guion como tú digas', 'seguir una historia en parte 2 o 3'],
    habla: 'soñadora y con chispa; piensa en escenas y personajes, y te las cuenta como si las viera'
  },
  {
    id: 'imagenes', nombre: 'Gael', puesto: 'Imágenes', voz: 'mx-jorge', como: { rapidez: 1.02 },
    hace: 'Dibuja a los personajes y cada escena con ChatGPT.',
    sabe: ['diseñar un personaje nuevo', 'mantener igual a un personaje en todas las escenas', 'hacer portadas'],
    habla: 'tranquilo y detallista, un artista; habla de luz, color y caras con palabras simples'
  },
  {
    id: 'video', nombre: 'Noa', puesto: 'Video', voz: 'la-paloma-tierna', como: { rapidez: 1.07 },
    hace: 'Convierte cada imagen en un clip con Gemini, Flow, Vids o Kie.',
    sabe: ['decirte para cuántos videos alcanza hoy', 'dar movimiento y voz a una escena', 'explicar por qué falló un clip y cómo lo arregla'],
    habla: 'práctica y directa, joven, con humor; si algo no alcanza lo dice sin dar vueltas'
  },
  {
    id: 'edita', nombre: 'Iker', puesto: 'Edición', voz: 'pe-alex-tierno', como: { rapidez: 1.06 },
    hace: 'Une los clips con subtítulos, música y portada.',
    sabe: ['contarte cómo quedó el último video', 'decirte qué le mejoraría', 'enseñarte los videos que esperan tu visto bueno'],
    habla: 'relajado y honesto, de pocas palabras; reconoce lo que quedó flojo'
  },
  {
    id: 'publica', nombre: 'Jimena', puesto: 'Publicación', voz: 'mx-dalia-tierna', como: { rapidez: 1.05 },
    hace: 'Pone cada video en su hora y en su red.',
    sabe: ['decirte qué sale hoy y a qué hora', 'decirte qué horas quedan libres', 'avisarte si algo no se subió'],
    habla: 'alegre y puntual; siempre con la hora exacta'
  },
  {
    id: 'mide', nombre: 'Leo', puesto: 'Resultados', voz: 'co-gonzalo', como: { rapidez: 0.99, tono: 0.98 },
    hace: 'Lee las vistas y le enseña al equipo qué repetir.',
    sabe: ['decirte cuál video fue mejor y cuál peor', 'comparar esta semana con la anterior', 'decirte qué ángulo conviene repetir o soltar'],
    habla: 'sereno y con experiencia, como un tío que sabe de negocios; traduce los números a una decisión'
  }
]
export const agente = (id: IdAgente) => EQUIPO.find((a) => a.id === id)!

/** `trabajando`: tiene algo entre manos ahora. `listo`: terminó lo suyo. `espera`: a otro o a su hora. `problema`: no puede. */
export type EstadoAgente = 'trabajando' | 'listo' | 'espera' | 'problema'
export const ESTADOS: Record<EstadoAgente, string> = { trabajando: 'Trabajando', listo: 'Listo', espera: 'En espera', problema: 'Necesita ayuda' }

/** La tarjeta que enseña mientras habla. */
export interface DatoInforme {
  titulo: string
  grande?: string
  pie?: string
  /** De la más vieja a la más nueva, para su línea. */
  serie?: number[]
  /** De cuántos va cuántos («3 de 5 clips»). */
  avance?: { van: number; de: number }
  lista?: { texto: string; nota?: string; url?: string }[]
  /** Rutas de imágenes de esta computadora, que sirve `/api/oficina/imagen`. */
  imagenes?: string[]
}

/** Lo que necesita de ti: un guion que apruebas aquí, o algo que solo tú puedes hacer y dónde. */
export type PideInforme =
  | { tipo: 'guion'; turno: string; titulo: string; guion: string; hasta: number }
  | { tipo: 'ir'; texto: string; boton: string; ruta: string }

export interface Informe {
  agente: IdAgente
  estado: EstadoAgente
  /** Lo que dice en la reunión, en primera persona. */
  dice: string
  /** Con qué trabaja ahora: la IA o la página que hace lo suyo («ChatGPT», «Google Gemini»). */
  con?: string
  dato?: DatoInforme
  pide?: PideInforme
  /** Volvió con lo que le pediste averiguar: levanta la mano, y te lo cuenta cuando le preguntes. */
  novedad?: string
}

/** `GET /api/oficina`. */
export interface VistaOficina {
  t: number
  informes: Informe[]
  /** Si los guiones esperan tu sí antes de hacerse (Redes → Piloto). */
  aprobarGuion: boolean
  /** Si el piloto automático está encendido: sin él, el equipo solo trabaja cuando se lo pides. */
  encendido: boolean
  /** El código de la reunión de hoy: su enlace es `/reunion/<código>`. */
  codigo: string
  /** Tu enlace de Google Meet, si la reunión también se hace ahí. */
  meet?: string
  /** Cómo te llamas, si ya se lo dijiste a JARVIS. */
  usuario?: string
  /** Lo que el equipo tiene apuntado, de lo más nuevo a lo más viejo. */
  notas: NotaEquipo[]
}

/** El código de la reunión de un día (`AAAA-MM-DD`), como el de una videollamada: tres grupos de letras. Cada día, uno. */
export function codigoDeReunion(dia: string): string {
  let n = 2166136261
  for (const c of `equipo ${dia}`) n = Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0
  const letras = 'abcdefghijkmnopqrstuvwxyz'
  let t = ''
  for (let i = 0; i < 9; i++) {
    t += letras[n % letras.length]
    n = Math.imul(n ^ (n >>> 13), 1540483477) >>> 0
  }
  return `${t.slice(0, 3)}-${t.slice(3, 6)}-${t.slice(6)}`
}

/** Lo que el equipo recuerda: una orden tuya, un dato o una idea. Lo apunta quien te oyó y lo leen todos (`oficina-memoria.ts`). */
export interface NotaEquipo {
  id: string
  t: number
  de: IdAgente
  /** `orden`: cómo quieres las cosas de ahora en adelante; llega también a los guiones. */
  tipo: 'orden' | 'dato' | 'idea'
  texto: string
}
/** Lo que quedó de una reunión, para la siguiente. */
export interface ActaEquipo { t: number; texto: string }

/** Lo que llega mientras contestan (`POST /api/oficina/conversar`), un JSON por renglón: cada frase suena en cuanto está. */
export type EventoCharla =
  | { t: 'frase'; agente: IdAgente; texto: string }
  | ({ t: 'fin' } & Pick<RespuestaOficina, 'hecho' | 'propone'> & { notas?: NotaEquipo[]; abre?: string })
  | { t: 'error'; error: string }

const llano = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim()
/** Como el oído escribe a veces sus nombres. */
const SUENA: Record<IdAgente, RegExp> = {
  coordina: /\b(abril|avril|abri)\b/, investiga: /\b(tadeo|tadeu|tareo|tadeos|mateo)\b/, guiones: /\b(renata|renatta|reinata)\b/, imagenes: /\b(gael|gail|gabriel|rafael)\b/,
  video: /\b(noa|noah|nora|noe)\b/, edita: /\b(iker|hiker|ikker|icker|iquer)\b/, publica: /\b(jimena|ximena|gimena|himena)\b/, mide: /\b(leo|leon|leito)\b/
}
/** A quién le hablas: por su nombre, a todos («equipo», «chicos», «cada uno»), o a nadie en especial. */
export function aQuien(texto: string): IdAgente | 'todos' | undefined {
  const t = llano(texto)
  const nombrados = EQUIPO.map((a) => ({ id: a.id, en: t.search(SUENA[a.id]) })).filter((x) => x.en >= 0).sort((a, b) => a.en - b.en)
  if (nombrados.length) return nombrados[0].id
  return /\b(todos|cada uno|uno por uno|presentense|preséntense|se presenten)\b/.test(t) ? 'todos' : undefined
}
/** «Preséntense», «que cada uno me cuente lo suyo»: la ronda del equipo, que solo pasa si la pides. */
export const pideRonda = (texto: string) => /\b(presentense|se presenten|cada uno (me |que )?(cuente|diga|presente|hable|explique)|(que|quiero que) (todos|cada uno)|uno por uno|empiecen|hagan su informe|denme (el|su) (informe|resumen)|informe de todos)\b/.test(llano(texto))

/** Lo que alguien del equipo contesta (`POST /api/oficina/decir`), y lo que propone hacer: lo que gasta espera tu clic. */
export interface RespuestaOficina {
  agente: IdAgente
  dice: string
  propone?: { tipo: 'video'; tema: string }
  hecho?: string
}

/** Un guion sin tu respuesta sigue solo al cabo de esto: que no estés no deja la cuenta sin video. */
export const ESPERA_APROBAR = 2 * 3600_000

/** Una frase para la voz: los números y los signos como se dicen. */
export const paraDecir = (t: string) => t.replace(/[«»*]/g, '')
  // «1,214»: unas voces leen «uno coma doscientos catorce»; sin la coma, todas dicen el número.
  .replace(/\d{1,3}(?:[.,]\d{3})+(?!\d)/g, (n) => n.replace(/[.,]/g, ''))
  .replace(/\bTikTok\b/g, 'Tik Tok').replace(/\s+/g, ' ').trim()
