import { idiomaDe } from '../shared/ideas.ts'
import { Captcha, SinSesionTikTok, type Hallado } from './ideas/tiktok.ts'

/**
 * Lo que le funciona a la competencia en TikTok, para el piloto: cada `CADA_ESTUDIO` busca los términos del brief (con la
 * cuenta de investigación de Ideas) y lee las cuentas que el usuario anotó (yt-dlp, sin sesión). Es código, sin gastar al
 * agente: guarda los videos con más vistas y guardados, y de cada cuenta los que más superaron a su propia mediana (los
 * que se hicieron virales para esa cuenta, `veces`), y cada video del piloto los recibe en su primer mensaje para
 * estudiar su estructura, nunca para copiarlos. Cada día: lo que funciona en TikTok cambia de un día a otro.
 */

export const CADA_ESTUDIO = 24 * 3600_000
/** Si falló todo, se vuelve a intentar antes. */
export const REINTENTO_ESTUDIO = 6 * 3600_000
const TERMINOS = 4
const CUENTAS = 8
const POR_CUENTA = 5
const GUARDA = 30
const EN_MENSAJE = 8

export interface VideoCompetencia {
  cuenta: string
  url: string
  vistas: number
  guardados?: number
  compartidos?: number
  /** La descripción del video (no el texto que se ve en pantalla). */
  texto: string
  segundos?: number
  /** Cuántas veces las vistas de la mediana de su cuenta: el video que se le hizo viral a esa cuenta. */
  veces?: number
  /** De qué búsqueda o cuenta salió. */
  de: string
}

export interface EstudioCompetencia {
  t: number
  videos: VideoCompetencia[]
  /** Lo que no se pudo leer (sin sesión, captcha, cuenta que no existe). */
  falla?: string
}

export interface FuentesCompetencia {
  buscar(termino: string, signal: AbortSignal): Promise<Hallado[]>
  cuenta(usuario: string, signal: AbortSignal): Promise<{ videos: Hallado[] }>
  /** Al acabar: cierra el navegador si lo abrió el estudio, para que no quede ocupando memoria. */
  terminar?(): Promise<void>
}

/** Guardados y compartidos pesan más que una vista: dicen que el video sirvió. */
const puntaje = (v: VideoCompetencia) => v.vistas + 20 * (v.guardados ?? 0) + 10 * (v.compartidos ?? 0)

const aVideo = (h: Hallado, de: string): VideoCompetencia | undefined => {
  const url = h.video.url || (h.autor.usuario && h.video.id ? `https://www.tiktok.com/@${h.autor.usuario}/video/${h.video.id}` : '')
  if (!url || !h.video.vistas) return
  return {
    cuenta: `@${h.autor.usuario.replace(/^@/, '')}`,
    url,
    vistas: h.video.vistas,
    ...(h.video.guardados ? { guardados: h.video.guardados } : {}),
    ...(h.video.compartidos ? { compartidos: h.video.compartidos } : {}),
    texto: (h.video.titulo || '').replace(/\s+/g, ' ').trim().slice(0, 200),
    ...(h.video.segundos ? { segundos: h.video.segundos } : {}),
    de
  }
}

/** La primera línea del error, corta: los de Playwright traen su registro entero. */
const motivo = (e: unknown) => (e instanceof Error ? e.message : String(e)).split('\n')[0].replace(/\s*Call log:.*$/, '').slice(0, 140)

/**
 * Una vuelta de estudio. `propias`: las cuentas del usuario, que no son competencia. Primero las cuentas (yt-dlp, sin
 * sesión, rápidas) y luego las búsquedas; si la cuenta de investigación no tiene sesión o pide captcha, las demás
 * búsquedas no se intentan: fallarían igual.
 */
export async function estudiar(
  busquedas: string[],
  cuentas: string[],
  f: FuentesCompetencia,
  signal: AbortSignal,
  ahora: number,
  propias: string[] = [],
  /** El idioma de la marca: un video en otro idioma no enseña a su público (el 19 dic eran de @hotmart en portugués). */
  idioma?: string
): Promise<EstudioCompetencia> {
  const videos: VideoCompetencia[] = []
  const fallas: string[] = []
  const suyas = new Set(propias.map((c) => `@${c.replace(/^@/, '').toLowerCase()}`))
  for (const c of cuentas.slice(0, CUENTAS)) {
    try {
      const suyos = (await f.cuenta(c, signal)).videos.filter((h) => !h.video.fijado)
      if (!suyos.length) fallas.push(`la cuenta ${c}: no tiene videos públicos o no existe`)
      const deCuenta = suyos.map((h) => aVideo(h, `la cuenta ${c}`)).filter((v): v is VideoCompetencia => !!v)
      // Una cuenta que publica en otro idioma no le enseña nada al público de la marca (@hotmart publica en portugués).
      const suIdioma = masComun(deCuenta.flatMap((v) => idiomaDe(v.texto) ?? []))
      if (idioma && suIdioma && suIdioma !== idioma) {
        fallas.push(`la cuenta ${c}: publica en otro idioma (${suIdioma})`)
        continue
      }
      const med = mediana(deCuenta.map((v) => v.vistas))
      deCuenta
        .map((v) => (med > 0 && deCuenta.length >= 5 ? { ...v, veces: Math.round((v.vistas / med) * 10) / 10 } : v))
        .sort((a, b) => (b.veces ?? 0) - (a.veces ?? 0) || puntaje(b) - puntaje(a))
        .slice(0, POR_CUENTA)
        .forEach((v) => videos.push(v))
    } catch (e) {
      if (signal.aborted) throw e
      fallas.push(`la cuenta ${c}: ${motivo(e)}`)
    }
  }
  for (const termino of busquedas.slice(0, TERMINOS)) {
    try {
      for (const h of await f.buscar(termino, signal)) {
        const v = aVideo(h, `búsqueda «${termino}»`)
        if (v) videos.push(v)
      }
    } catch (e) {
      if (signal.aborted) throw e
      // Sin sesión, con captcha o sin poder abrir el navegador, la siguiente búsqueda fallaría igual: no se insiste.
      if (e instanceof SinSesionTikTok || e instanceof Captcha || /connectOverCDP|no respondió|ECONNRESET|ECONNREFUSED/.test(motivo(e))) {
        fallas.push(`las búsquedas: ${motivo(e)}`)
        break
      }
      fallas.push(`la búsqueda «${termino}»: ${motivo(e)}`)
    }
  }
  const vistos = new Set<string>()
  const unicos = enSuIdioma(videos, idioma)
    .filter((v) => !suyas.has(v.cuenta.toLowerCase()) && !vistos.has(v.url) && vistos.add(v.url))
    .sort((a, b) => puntaje(b) - puntaje(a))
    .slice(0, GUARDA)
  return { t: ahora, videos: unicos, ...(fallas.length ? { falla: `No se pudo leer ${fallas.join('; ')}`.slice(0, 600) } : {}) }
}

/** Los que están en el idioma de la marca (o no se sabe en cuál): lo leído antes de mirar el idioma también se filtra. */
export const enSuIdioma = (videos: VideoCompetencia[], idioma?: string) => videos.filter((v) => !idioma || (idiomaDe(v.texto) ?? idioma) === idioma)

const miles = (n: number) => n.toLocaleString('es-PE')

function masComun(xs: string[]): string | undefined {
  const n = new Map<string, number>()
  for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]
}

function mediana(xs: number[]): number {
  if (!xs.length) return 0
  const o = [...xs].sort((a, b) => a - b)
  const m = Math.floor(o.length / 2)
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
}

/**
 * Para el primer mensaje de cada video: los que mejor le van a la competencia, cada vez unos distintos (`vuelta`), para
 * que no todos los videos estudien los mismos. Vacío si no hay estudio.
 */
export function loQueFunciona(e: EstudioCompetencia | undefined, vuelta = 0): string {
  if (!e?.videos.length) return ''
  const xs = e.videos
  const inicio = (vuelta * 3) % xs.length
  const elegidos = [...xs.slice(0, 3), ...[...xs.slice(3), ...xs.slice(3)].slice(inicio, inicio + EN_MENSAJE - 3)].slice(0, EN_MENSAJE)
  return [
    `Lo que le funciona a la competencia en TikTok (leído el ${new Date(e.t).toLocaleDateString('es-PE')}):`,
    ...elegidos.map(
      (v) =>
        `- ${v.cuenta}: «${v.texto || 'sin descripción'}», ${miles(v.vistas)} vistas${v.veces && v.veces >= 2 ? ` (${v.veces} veces lo normal de su cuenta)` : ''}${v.guardados ? `, ${miles(v.guardados)} guardados` : ''}${v.segundos ? `, ${v.segundos} s` : ''} (${v.url})`
    ),
    'Antes de escribir el guion, mira uno o dos de estos, primero los que más superaron a su cuenta (video-base/scripts/fuente.py, una vez cada uno), y apunta qué pasa en su primer segundo (qué se ve, qué se lee, qué se oye), cuánto dura, su ritmo, cómo cierra y de qué hablan sus comentarios. Toma esa forma para una idea tuya: nunca su texto, sus imágenes, sus personajes ni su marca.'
  ].join('\n')
}
