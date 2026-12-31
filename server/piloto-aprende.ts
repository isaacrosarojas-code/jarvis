import type { MetricasTurno, TurnoPiloto } from '../shared/piloto.ts'
import type { HorasAprendidas } from '../shared/types.ts'

/**
 * El piloto aprende de su cuenta: cada tanto lee cómo les va en TikTok a los videos que publicó (vistas, me gusta,
 * comentarios, compartidos y guardados, por yt-dlp y sin sesión: `cuentaTikTok` de `server/ideas/tiktok.ts`), los empareja
 * con sus turnos y con eso:
 * - elige el tema y el gancho del siguiente (`elegirAprendiendo`): la mayoría de las veces el que mejor rindió entre los
 *   que no salieron hace poco, y las demás uno que se usó menos, para seguir probando; nunca uno de los últimos;
 * - le dice al agente qué le funciona a la cuenta (`aprendido`): los mejores y los peores, y cómo va cada formato, para
 *   que haga el siguiente parecido en lo que funcionó pero con su propio tema y gancho.
 * TikTok no dice qué video trajo cada seguidor, así que se mide por lo que la gente hace con cada uno.
 */

/** Un video de la cuenta, como lo lee yt-dlp. `t`: cuándo salió (ms). */
export interface VideoDeLaCuenta {
  id: string
  url: string
  t: number
  texto: string
  vistas: number
  likes: number
  comentarios: number
  compartidos: number
  guardados: number
}

/** Cuándo salió un video de TikTok, de su id: los primeros 32 bits son los segundos desde 1970. */
export const momentoDeTikTok = (id: string) => (/^\d{15,}$/.test(id) ? Number(BigInt(id) >> 32n) * 1000 : 0)

/** Un video publicado puede salir hasta tantos minutos después de su hora (TikTok lo programa con margen). */
const MARGEN = 40 * 60_000

const normal = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * Qué video de la cuenta es cada turno publicado: el que empieza con su mismo texto; si no, el que se subió cuando él
 * (`subido`), y si no, el que salió cerca de su hora (`cuando`, la de esta computadora). En ese orden y para todos a la
 * vez: el id de un video programado dice cuándo se subió, no cuándo sale, y mirando antes la hora un video se quedaba con
 * las vistas del que se subía mientras él salía (el 29 de diciembre, uno de 162 pasó a tener 0). Un video va con un turno.
 */
export function emparejar(
  turnos: Pick<TurnoPiloto, 'id' | 'ruta' | 'estado'>[],
  publicacion: (ruta: string) => { cuando?: string; texto?: string; subido?: number } | undefined,
  videos: VideoDeLaCuenta[]
): Map<string, VideoDeLaCuenta> {
  const usados = new Set<string>()
  const pares = new Map<string, VideoDeLaCuenta>()
  const suyas = turnos.flatMap((t) => {
    const p = t.estado === 'programado' && t.ruta ? publicacion(t.ruta) : undefined
    return p ? [{ id: t.id, inicio: normal(p.texto ?? '').slice(0, 40), subido: p.subido, hora: p.cuando ? new Date(p.cuando.replace(' ', 'T')).getTime() : NaN }] : []
  })
  type Suya = (typeof suyas)[number]
  const cerca = (libres: VideoDeLaCuenta[], de: number, antes: number, despues: number) =>
    libres.filter((v) => v.t >= de - antes && v.t <= de + despues).sort((a, b) => Math.abs(a.t - de) - Math.abs(b.t - de))[0]
  const formas: ((s: Suya, libres: VideoDeLaCuenta[]) => VideoDeLaCuenta | undefined)[] = [
    (s, libres) => (s.inicio.length >= 15 ? libres.find((v) => normal(v.texto).startsWith(s.inicio)) : undefined),
    (s, libres) => (s.subido ? cerca(libres, s.subido, 5 * 60_000, 60_000) : undefined),
    (s, libres) => (Number.isFinite(s.hora) ? cerca(libres, s.hora, 5 * 60_000, MARGEN) : undefined)
  ]
  for (const forma of formas)
    for (const s of suyas) {
      if (pares.has(s.id)) continue
      const v = forma(s, videos.filter((x) => !usados.has(x.id)))
      if (!v) continue
      usados.add(v.id)
      pares.set(s.id, v)
    }
  return pares
}

/** Lo que vale un video para aprender: las vistas, y mucho más lo que la gente hizo con él. */
export const puntaje = (m: Pick<MetricasTurno, 'vistas' | 'likes' | 'comentarios' | 'compartidos' | 'guardados'>) =>
  m.vistas + 10 * m.likes + 30 * m.comentarios + 40 * (m.compartidos + m.guardados)

/** Un video necesita su tiempo para juntar vistas: antes de esto no cuenta para aprender. */
export const MADURO = 12 * 3600_000

const maduros = (turnos: TurnoPiloto[], ahora: number) => turnos.filter((t) => t.metricas && ahora - (t.metricas.publicado ?? t.creado) >= MADURO)

/** Con menos vistas que esto, un video pudo no haberlo enseñado TikTok a nadie. */
const SIN_MOSTRAR = 30

/**
 * Los que TikTok no enseñó: pocas vistas de por sí y ni la quinta parte de lo que hacen los buenos de la cuenta (así, una
 * cuenta nueva donde todos hacen 10 sí aprende). Cero vistas no es que no gustara: nadie lo vio. Del 29 al 30 de diciembre
 * de 2026, diez seguidos de una cuenta que hacía 130 se quedaron entre 0 y 16, y los ángulos que tocaban esos días pasaron a
 * «descansa» sin que nadie los hubiera probado.
 */
export function noMostrados(turnos: TurnoPiloto[], ahora: number): Set<string> {
  const ms = maduros(turnos, ahora)
  const vistas = ms.map((t) => t.metricas!.vistas).sort((a, b) => b - a)
  const buenos = vistas.slice(0, Math.ceil(vistas.length / 2))
  const corte = Math.min(SIN_MOSTRAR, (buenos[Math.floor((buenos.length - 1) / 2)] ?? 0) / 5)
  return new Set(ms.filter((t) => t.metricas!.vistas < corte).map((t) => t.id))
}

/** Los que ya se pueden juzgar: con su tiempo publicado y enseñados a alguien. */
export function medidos(turnos: TurnoPiloto[], ahora: number): TurnoPiloto[] {
  const fuera = noMostrados(turnos, ahora)
  return maduros(turnos, ahora).filter((t) => !fuera.has(t.id))
}

/** Con cuántos seguidos sin mostrar ya no es mala suerte. */
const FRENADA = 5

/** TikTok dejó de enseñar la cuenta: los últimos `FRENADA` videos o más, seguidos, casi sin una vista. Desde cuándo y cuántos. */
export function freno(turnos: TurnoPiloto[], ahora: number): { videos: number; desde: number } | undefined {
  const sale = (t: TurnoPiloto) => t.metricas!.publicado ?? t.creado
  const ms = maduros(turnos, ahora).sort((a, b) => sale(b) - sale(a))
  const fuera = noMostrados(turnos, ahora)
  const corte = ms.findIndex((t) => !fuera.has(t.id))
  const videos = corte < 0 ? ms.length : corte
  return videos >= FRENADA ? { videos, desde: sale(ms[videos - 1]) } : undefined
}

/** Cuántos de lo último no se repiten nunca, aunque rindan: la cuenta muere si repite. */
const RECIENTES = 6
/** De cada diez elecciones, cuántas van por lo que mejor rinde (las demás siguen probando). */
const APROVECHA = 0.6

/**
 * El tema o el gancho del siguiente video. Nunca uno de los últimos (`RECIENTES`); entre los demás, casi siempre el que
 * mejor rindió en promedio y, las otras veces o sin datos, el que hace más que no sale (como `elegirRotando`).
 */
export function elegirAprendiendo(lista: string[], usados: string[], turnos: TurnoPiloto[], campo: 'tema' | 'gancho' | 'angulo', ahora: number, azar = Math.random): string {
  const opciones = [...new Set(lista.map((x) => x.trim()).filter(Boolean))]
  if (!opciones.length) return ''
  const recientes = new Set(usados.slice(-Math.min(RECIENTES, opciones.length - 1)))
  const candidatos = opciones.filter((o) => !recientes.has(o))
  const lista2 = candidatos.length ? candidatos : opciones
  const sumas = new Map<string, { suma: number; n: number }>()
  for (const t of medidos(turnos, ahora)) {
    const k = t[campo]
    if (!k || !lista2.includes(k)) continue
    const s = sumas.get(k) ?? { suma: 0, n: 0 }
    sumas.set(k, { suma: s.suma + puntaje(t.metricas!), n: s.n + 1 })
  }
  if (sumas.size && azar() < APROVECHA) return [...sumas.entries()].sort((a, b) => b[1].suma / b[1].n - a[1].suma / a[1].n)[0][0]
  return elegirRotando(lista2, usados)
}

/**
 * El que toca de una lista: el que nunca se usó, o el que se usó hace más tiempo. `usados` va del más viejo al más
 * nuevo. Así no se repite ninguno de los últimos mientras haya otro.
 */
export function elegirRotando(lista: string[], usados: string[]): string {
  const opciones = [...new Set(lista.map((x) => x.trim()).filter(Boolean))]
  let mejor = ''
  let cuando = Infinity
  for (const o of opciones) {
    const i = usados.lastIndexOf(o)
    if (i < cuando) (mejor = o), (cuando = i)
  }
  return mejor
}

/** Con cuántos videos medidos de una hora ya se la juzga. */
const POR_HORA = 2

/**
 * Las horas que le funcionan a la cuenta y las que no, por las vistas de lo publicado (la hora es la de esta
 * computadora). Una hora con `POR_HORA` videos maduros cuenta; buena si su media llega a la mediana de las horas medidas,
 * mala si no llega a la mitad. Sin dos horas que comparar, nada: con una sola no se sabe si es la hora o el video.
 */
export function horasQueFuncionan(turnos: TurnoPiloto[], ahora: number): HorasAprendidas | null {
  const porHora = new Map<number, number[]>()
  let videos = 0
  for (const t of medidos(turnos, ahora)) {
    const m = t.metricas
    if (!m?.publicado) continue
    const h = new Date(m.publicado).getHours()
    porHora.set(h, [...(porHora.get(h) ?? []), puntaje(m)])
    videos++
  }
  const medias = [...porHora].filter(([, ps]) => ps.length >= POR_HORA).map(([h, ps]) => [h, ps.reduce((x, y) => x + y, 0) / ps.length] as const)
  if (medias.length < 2) return null
  const orden = [...medias].sort((a, b) => b[1] - a[1])
  const mediana = orden[Math.floor((orden.length - 1) / 2)][1]
  return { buenas: orden.filter(([, p]) => p >= mediana).map(([h]) => h), malas: orden.filter(([, p]) => p < mediana / 2).map(([h]) => h), videos }
}

const miles = (n: number) => n.toLocaleString('es-PE')
const linea = (t: TurnoPiloto) =>
  `- «${t.usado?.gancho || t.gancho || t.usado?.tema || t.tema}»${t.usado?.capitulo ? `, ${t.usado.capitulo}` : ''}${t.tipo ? ` (${t.tipo})` : ''}: ${miles(t.metricas!.vistas)} vistas, ${miles(t.metricas!.likes)} me gusta, ${miles(t.metricas!.comentarios)} comentarios, ${miles(t.metricas!.compartidos + t.metricas!.guardados)} compartidos o guardados`

/** Con menos de estos videos medidos no se saca nada: sería suerte. */
export const MINIMO = 3

/**
 * Lo que le funciona a la cuenta, para el primer mensaje de cada video: los mejores, los peores y cómo va cada formato.
 * Vacío si todavía no hay `MINIMO` videos medidos.
 */
export function aprendido(turnos: TurnoPiloto[], ahora: number): string {
  const ms = medidos(turnos, ahora).sort((a, b) => puntaje(b.metricas!) - puntaje(a.metricas!))
  if (ms.length < MINIMO) return ''
  const n = Math.min(3, Math.floor(ms.length / 2))
  const formatos = new Map<string, { vistas: number; n: number }>()
  for (const t of ms) {
    if (!t.tipo) continue
    const f = formatos.get(t.tipo) ?? { vistas: 0, n: 0 }
    formatos.set(t.tipo, { vistas: f.vistas + t.metricas!.vistas, n: f.n + 1 })
  }
  const porFormato = [...formatos.entries()]
    .sort((a, b) => b[1].vistas / b[1].n - a[1].vistas / a[1].n)
    .map(([tipo, f]) => `${tipo}, ${miles(Math.round(f.vistas / f.n))} vistas de media (${f.n})`)
  return [
    `Cómo le va a la cuenta en TikTok (${ms.length} videos del piloto medidos, con más de 12 horas publicados):`,
    'Los que más funcionaron:',
    ...ms.slice(0, n).map(linea),
    'Los que menos:',
    ...ms.slice(-n).map(linea),
    porFormato.length > 1 ? `Por formato: ${porFormato.join('; ')}.` : '',
    'De los que más funcionaron toma el ritmo, la duración y la forma de abrir; de los que menos, aléjate. La situación, el escenario, los personajes y el gancho de este video son nuevos: nunca repitas un video ni su texto.'
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * Los ángulos con que se abre y se arma un video: rotan (sin repetir los últimos) y se aprende cuál rinde, como los
 * temas. El gancho lo escribe el agente para cada video con su ángulo; los del brief son solo muestras del tono.
 */
export const ANGULOS: Record<string, string> = {
  'Error común': 'abre con el error que comete casi todo el que está en esa situación, y enseña cómo evitarlo',
  'Mito contra realidad': 'abre con una creencia que mucha gente tiene y la desmonta con un dato o una prueba',
  'Dato con cifra': 'abre con una cifra verdadera y sorprendente que salga del brief, con su fuente',
  'POV': 'una escena en primera persona («POV: …») que quien mira reconoce como suya',
  'Historia corta': 'un caso contado como historia, con inicio, giro y final; dicho como ejemplo, nunca como cliente real',
  'Comparación': 'compara dos formas u opciones (puede ser otra plataforma o marca, nombrada) con datos verdaderos y su fuente, sin burlarte',
  'Antes y después': 'cómo era antes y cómo es después, con el cambio a la vista',
  'Lista de 3': 'tres cosas, pasos o señales, numeradas en pantalla',
  'Tutorial rápido': 'enseña a hacer una cosa concreta en menos de 30 segundos, paso a paso en pantalla',
  'Pregunta al público': 'abre con una pregunta directa que quien mira quiere responder en los comentarios',
  'Lo que nadie te dice': 'un detalle poco conocido que cambia cómo se ve el tema',
  'Opinión impopular': 'una opinión que divide, defendida con razones y sin atacar a nadie',
  'Reto o prueba': 'se pone algo a prueba en cámara (un tiempo, un reto) y se ve el resultado',
  'Responder un comentario': 'responde una duda o un comentario típico de esa gente, mostrado en pantalla (sin nombres reales)',
  'Desmontar una excusa': 'toma una excusa común («no tengo tiempo», «no sé vender») y la desarma',
  'Por dentro': 'enseña cómo funciona algo por dentro, como detrás de cámara'
}

/** Cuántos ganchos ya dichos se le enseñan al agente para que no los repita. */
const YA_DICHOS = 40
/** Cuántas situaciones recientes se le enseñan para que cambie de escena. */
const SITUACIONES = 8

/**
 * Lo que ya se contó, para el primer mensaje: los ganchos que ya salieron (prohibidos, también los parecidos) y las
 * situaciones de los últimos videos, para que este cambie de escena. El formato no se toca: el de los videos que funcionan
 * (y el que pide el dueño) se queda; cambiarlo solo por variar dejó videos de solo texto que nadie pidió (15 dic).
 */
export function yaContado(turnos: TurnoPiloto[]): string {
  const hechos = turnos.filter((t) => t.estado !== 'error' || t.ruta)
  const ganchos = [...new Set(hechos.map((t) => (t.usado?.gancho || t.gancho || '').replace(/\*/g, '').trim()).filter(Boolean).reverse())].slice(0, YA_DICHOS)
  const situaciones = hechos
    .slice(-SITUACIONES)
    .reverse()
    .map((t) => [t.usado?.tema || t.tema, t.usado?.capitulo].filter(Boolean).join(' · '))
    .filter(Boolean)
  return [
    ganchos.length ? `Ganchos que ya salieron en la cuenta. No repitas ninguno, ni uno parecido (la misma idea con otras palabras, la misma pregunta, la misma escena):\n${ganchos.map((g) => `- ${g}`).join('\n')}` : '',
    situaciones.length ? `Situaciones de los últimos videos (este va en otro escenario, con otra escena y otra forma de contarlo):\n${situaciones.map((g) => `- ${g}`).join('\n')}` : ''
  ]
    .filter(Boolean)
    .join('\n\n')
}
