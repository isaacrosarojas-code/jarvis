import { idiomaDe } from '../shared/ideas.ts'
import type { TendenciaVista } from '../shared/piloto.ts'
import { HISTORIAS, type Angulo } from './piloto-angulos.ts'

/**
 * Lo que la gente está viendo esta semana en videos cortos, para que el piloto se adapte solo. Una vez al día busca en
 * YouTube Shorts con yt-dlp, que no pide cuenta ni llave (la búsqueda de TikTok pide una sesión y un código QR), los más
 * vistos de la semana en el idioma de la marca. Es código: no gasta al agente. Con eso:
 * - cada ángulo de historia sabe cuánto se está viendo afuera (`calorDe`), y el piloto prueba primero los calientes;
 * - el agente recibe los títulos que más pegan (`loQueSeVe`) para saber qué tipo de regla engancha hoy, nunca para
 *   copiarla.
 * Las búsquedas de siempre van por historias; las del brief («vender por internet»…) dicen qué ve su público.
 */

export const CADA_TENDENCIA = 24 * 3600_000
const REINTENTO = 4 * 3600_000
const TERMINOS = ['en este pueblo todos menos yo', 'en este pueblo', 'historias animadas con final inesperado', 'historia corta con IA', 'cuentos cortos animados']
const TERMINOS_IDIOMA: Record<string, string[]> = {
  en: ['in this town everybody except me', 'in this town', 'animated story twist ending', 'ai short story', 'roblox story'],
  pt: ['nesta cidade todos menos eu', 'nesta cidade', 'história animada final inesperado', 'história curta com IA'],
  fr: ['dans cette ville tout le monde sauf moi', 'dans cette ville', 'histoire animée fin inattendue', 'histoire courte IA']
}
const DEL_BRIEF = 3
const POR_BUSQUEDA = 25
const GUARDA = 40
const EN_MENSAJE = 10
/** Un corto: más largo ya es otro formato. */
const LARGO = 185

export interface EstudioTendencias {
  t: number
  videos: TendenciaVista[]
  falla?: string
}
/** `yt-dlp -J` con estos argumentos (`correr` de `server/ideas/youtube.ts`). */
export type LeerYoutube = (args: string[], signal: AbortSignal) => Promise<unknown>

/** Los resultados de YouTube, cortos y por vistas, de esta semana y de este mes: el filtro `sp` de su propia página. */
const SEMANA = 'CAMSBAgDGAE%3D'
const MES = 'CAMSBAgEGAE%3D'
const pagina = (q: string, desde: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=${desde}`
/** Con menos vistas que esto, un corto no dice nada de lo que gusta. */
const MINIMO = 1000
/** Lo que ven los niños pequeños llena estas búsquedas y no es el público de nadie que venda. */
const DE_NINOS = /\b(infantil(es)?|para ni[ñn]os|beb[eé]s?|canci[oó]n(es)?|nursery|kids|rondas?|cocomelon)\b/i

type Entrada = { id?: string; title?: string; channel?: string; uploader?: string; view_count?: number; duration?: number; url?: string }
const videosDe = (d: unknown, de: string, idioma: string): TendenciaVista[] =>
  (((d as { entries?: Entrada[] })?.entries ?? []) as Entrada[]).flatMap((e) => {
    const titulo = (e?.title ?? '').replace(/\s+/g, ' ').trim()
    if (!e?.id || !titulo || (e.view_count ?? 0) < MINIMO || (e.duration ?? 0) > LARGO || DE_NINOS.test(`${titulo} ${e.channel ?? ''}`)) return []
    const suyo = idiomaDe(titulo)
    if (suyo && suyo !== idioma) return []
    return [{ titulo: titulo.slice(0, 140), canal: e.channel ?? e.uploader ?? '', vistas: e.view_count!, ...(e.duration ? { segundos: Math.round(e.duration) } : {}), url: `https://www.youtube.com/shorts/${e.id}`, de }]
  })

/** Una vuelta: cada búsqueda por vistas de la semana y, si no hubo nada, del mes; al final, la búsqueda simple. */
export async function mirarTendencias(leer: LeerYoutube, busquedas: string[], idioma: string, signal: AbortSignal, ahora: number): Promise<EstudioTendencias> {
  const terminos = [...(TERMINOS_IDIOMA[idioma] ?? TERMINOS), ...busquedas.slice(0, DEL_BRIEF)]
  const todos = new Map<string, TendenciaVista>()
  const fallas: string[] = []
  for (const q of terminos) {
    try {
      let xs: TendenciaVista[] = []
      for (const donde of [pagina(q, SEMANA), pagina(q, MES), `ytsearch${POR_BUSQUEDA}:${q} shorts`]) {
        xs = videosDe(await leer(['--flat-playlist', '--playlist-end', String(POR_BUSQUEDA), donde], signal), q, idioma)
        if (xs.length) break
      }
      for (const v of xs) if (!todos.has(v.url)) todos.set(v.url, v)
    } catch (e) {
      if (signal.aborted) throw e
      fallas.push(`«${q}»: ${(e instanceof Error ? e.message : String(e)).split('\n')[0].slice(0, 120)}`)
      // Sin yt-dlp o con YouTube pidiendo calma, las demás fallarían igual.
      if (/Falta yt-dlp|429|Too Many/i.test(fallas.at(-1)!)) break
    }
  }
  const videos = [...todos.values()].sort((a, b) => b.vistas - a.vistas).slice(0, GUARDA)
  return { t: ahora, videos, ...(fallas.length ? { falla: `No se pudo mirar ${fallas.join('; ')}`.slice(0, 500) } : {}) }
}

/** Cuándo toca volver a mirar: cada día, o antes si la última vez no trajo nada. */
export const tocaMirar = (e: EstudioTendencias | undefined, ahora: number) => !e || ahora - e.t >= (e.videos.length ? CADA_TENDENCIA : REINTENTO)

/**
 * Cuánto se está viendo cada ángulo afuera, de 0 a 1: las vistas (en logaritmo, que uno de 10 millones no tape a los
 * demás) de los videos cuyo título lo trae. Sin estudio, nada: todos valen igual.
 */
export function calorDe(e: EstudioTendencias | undefined, historias: Angulo[] = HISTORIAS): Record<string, number> {
  if (!e?.videos.length) return {}
  const suma: Record<string, number> = {}
  for (const h of historias) if (h.pista) for (const v of e.videos) if (h.pista.test(v.titulo)) suma[h.id] = (suma[h.id] ?? 0) + Math.log10(v.vistas + 1)
  const tope = Math.max(0, ...Object.values(suma))
  return tope ? Object.fromEntries(Object.entries(suma).map(([k, v]) => [k, v / tope])) : {}
}

const miles = (n: number) => n.toLocaleString('es-PE')

/** Para el primer mensaje de una historia: lo que más se ve esta semana, unos distintos cada vez después de los tres primeros. */
export function loQueSeVe(e: EstudioTendencias | undefined, vuelta = 0): string {
  if (!e?.videos.length) return ''
  const resto = e.videos.slice(3), inicio = resto.length ? (vuelta * 4) % resto.length : 0
  const elegidos = [...e.videos.slice(0, 3), ...[...resto, ...resto].slice(inicio, inicio + Math.min(resto.length, EN_MENSAJE - 3))]
  return [
    `Lo que más está viendo la gente esta semana en videos cortos de historias (leído el ${new Date(e.t).toLocaleDateString('es-PE')} en YouTube Shorts):`,
    ...elegidos.map((v) => `- «${v.titulo}», ${miles(v.vistas)} vistas${v.segundos ? `, ${v.segundos} s` : ''} (${v.canal})`),
    'Mira qué tienen en común sus primeras frases: qué se promete, qué da curiosidad, qué da risa o miedo. Tu historia va por ahí, con una premisa que no esté en esta lista: ni su regla, ni su título, ni sus personajes.'
  ].join('\n')
}
