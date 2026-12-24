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
  /** Su voz, del catálogo de JARVIS (`asistente/local/voces.mjs`). */
  voz: string
  /** Lo que hace, y con qué. */
  hace: string
}

/** En el orden en que hablan: cada uno recibe el trabajo del anterior. */
export const EQUIPO: Agente[] = [
  { id: 'coordina', nombre: 'Abril', puesto: 'Coordinación', voz: 'pe-camila', hace: 'Reparte el trabajo del día y te dice qué necesita tu sí.' },
  { id: 'investiga', nombre: 'Tadeo', puesto: 'Investigación', voz: 'co-gonzalo', hace: 'Mira qué le funciona a tu competencia en TikTok.' },
  { id: 'guiones', nombre: 'Renata', puesto: 'Guiones', voz: 'co-salome', hace: 'Escribe la historia y el gancho de cada video.' },
  { id: 'imagenes', nombre: 'Gael', puesto: 'Imágenes', voz: 'mx-jorge', hace: 'Dibuja a los personajes y cada escena con ChatGPT.' },
  { id: 'video', nombre: 'Noa', puesto: 'Video', voz: 'la-paloma', hace: 'Convierte cada imagen en un clip con Gemini, Flow, Vids o Kie.' },
  { id: 'edita', nombre: 'Iker', puesto: 'Edición', voz: 'la-alonso', hace: 'Une los clips con subtítulos, música y portada.' },
  { id: 'publica', nombre: 'Jimena', puesto: 'Publicación', voz: 'mx-dalia', hace: 'Pone cada video en su hora y en su red.' },
  { id: 'mide', nombre: 'Leo', puesto: 'Resultados', voz: 'pe-alex', hace: 'Lee las vistas y le enseña al equipo qué repetir.' }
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
export const paraDecir = (t: string) => t.replace(/[«»*]/g, '').replace(/\bTikTok\b/g, 'Tik Tok').replace(/\s+/g, ' ').trim()
