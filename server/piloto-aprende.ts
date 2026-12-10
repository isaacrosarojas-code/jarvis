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
 * Qué video de la cuenta es cada turno publicado: el que salió más cerca de su hora programada (`cuando`, la hora de esta
 * computadora) o, si no, el que empieza con su mismo texto. Un video de la cuenta va con un solo turno.
 */
export function emparejar(
  turnos: Pick<TurnoPiloto, 'id' | 'ruta' | 'estado'>[],
  publicacion: (ruta: string) => { cuando?: string; texto?: string } | undefined,
  videos: VideoDeLaCuenta[]
): Map<string, VideoDeLaCuenta> {
  const usados = new Set<string>()
  const pares = new Map<string, VideoDeLaCuenta>()
  for (const t of turnos) {
    if (t.estado !== 'programado' || !t.ruta) continue
    const p = publicacion(t.ruta)
    if (!p) continue
    const hora = p.cuando ? new Date(p.cuando.replace(' ', 'T')).getTime() : NaN
    const libres = videos.filter((v) => !usados.has(v.id))
    let v = Number.isFinite(hora)
      ? libres.filter((x) => x.t >= hora - 5 * 60_000 && x.t <= hora + MARGEN).sort((a, b) => Math.abs(a.t - hora) - Math.abs(b.t - hora))[0]
      : undefined
    const inicio = normal(p.texto ?? '').slice(0, 40)
    if (!v && inicio.length >= 15) v = libres.find((x) => normal(x.texto).startsWith(inicio))
    if (!v) continue
    usados.add(v.id)
    pares.set(t.id, v)
  }
  return pares
}

/** Lo que vale un video para aprender: las vistas, y mucho más lo que la gente hizo con él. */
export const puntaje = (m: Pick<MetricasTurno, 'vistas' | 'likes' | 'comentarios' | 'compartidos' | 'guardados'>) =>
  m.vistas + 10 * m.likes + 30 * m.comentarios + 40 * (m.compartidos + m.guardados)

/** Un video necesita su tiempo para juntar vistas: antes de esto no cuenta para aprender. */
export const MADURO = 12 * 3600_000

const medidos = (turnos: TurnoPiloto[], ahora: number) => turnos.filter((t) => t.metricas && ahora - (t.metricas.publicado ?? t.creado) >= MADURO)

/** Cuántos de lo último no se repiten nunca, aunque rindan: la cuenta muere si repite. */
const RECIENTES = 6
/** De cada diez elecciones, cuántas van por lo que mejor rinde (las demás siguen probando). */
const APROVECHA = 0.6

/**
 * El tema o el gancho del siguiente video. Nunca uno de los últimos (`RECIENTES`); entre los demás, casi siempre el que
 * mejor rindió en promedio y, las otras veces o sin datos, el que hace más que no sale (como `elegirRotando`).
 */
export function elegirAprendiendo(lista: string[], usados: string[], turnos: TurnoPiloto[], campo: 'tema' | 'gancho', ahora: number, azar = Math.random): string {
  const opciones = [...new Set(lista.map((x) => x.trim()).filter(Boolean))]
  if (!opciones.length) return ''
  const recientes = new Set(usados.slice(-Math.min(RECIENTES, opciones.length - 1)))
  const candidatos = opciones.filter((o) => !recientes.has(o))
  const lista2 = candidatos.length ? candidatos : opciones
  const sumas = new Map<string, { suma: number; n: number }>()
  for (const t of medidos(turnos, ahora)) {
    const k = t[campo]
    if (!lista2.includes(k)) continue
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
  for (const t of turnos) {
    const m = t.metricas
    if (!m?.publicado || ahora - m.publicado < MADURO) continue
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
    'Haz este video parecido a los que más funcionaron en lo que tienen en común (el tipo de gancho, el formato, la situación, los personajes, el ritmo) y lejos de los que menos, pero con su propio tema y su propio gancho: nunca repitas un video ni su texto.'
  ]
    .filter(Boolean)
    .join('\n')
}
