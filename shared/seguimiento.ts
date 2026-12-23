/**
 * El seguimiento (`server/seguimiento.ts`, `web/src/Seguimiento.tsx`): lo que tienes pendiente, con su hora si la tiene.
 * Las fechas se leen del español de todos los días («el viernes a las 9», «en media hora», «todos los lunes») por código:
 * funciona igual con cualquier IA conectada, y sin ninguna.
 */

export type Repite = 'dia' | 'laborables' | 'semana' | 'mes'
export type OrigenPendiente = 'voz' | 'mano' | 'reunion'

export interface Pendiente {
  id: string
  texto: string
  /** Cuándo avisa (ms). Sin hora, solo está en la lista. */
  cuando?: number
  repite?: Repite
  origen: OrigenPendiente
  /** De dónde salió, si es de una reunión. */
  de?: string
  creado: number
  /** Cuándo se avisó por última vez. */
  avisado?: number
  hecho?: number
}

/** `GET /api/seguimiento`. */
export interface VistaSeguimiento {
  pendientes: Pendiente[]
}

/** Lo que hay que decir ahora. */
export interface AvisoPendiente {
  id: string
  titulo: string
  frase: string
}

const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']
const DIAS_LARGOS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const NUMEROS: Record<string, number> = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
  quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50
}
const NUM = `\\d{1,3}|${Object.keys(NUMEROS).join('|')}`
const num = (t: string) => NUMEROS[t] ?? Number(t)
const MIN = 60_000

/** Sin acentos y con el mismo largo, para que las posiciones valgan en el texto original. */
const plano = (t: string) => [...t].map((c) => c.normalize('NFD')[0]?.toLowerCase() ?? c).join('')

export interface Fecha {
  cuando?: number
  repite?: Repite
  /** El texto sin lo que decía cuándo. */
  resto: string
}

/**
 * Lee cuándo de una frase. Sin hora, un día suelto es a las 9:00 (hoy, dentro de una hora). «A las 6» sin decir de la
 * mañana o de la tarde: hoy, la próxima; otro día o si se repite, de 1 a 6 es de la tarde. Se contesta la hora leída, para corregirla.
 */
export function leerFecha(texto: string, ahora: number): Fecha {
  const quitar: [number, number][] = []
  let p = plano(texto)
  /** Busca, apunta el trozo para quitarlo y lo tapa, para que otra regla no lo lea dos veces. */
  const tomar = (r: RegExp): RegExpExecArray | null => {
    const m = r.exec(p)
    if (!m) return null
    quitar.push([m.index, m.index + m[0].length])
    p = p.slice(0, m.index) + ' '.repeat(m[0].length) + p.slice(m.index + m[0].length)
    return m
  }
  const hoy = new Date(ahora)
  let dia: Date | undefined
  let hora: [number, number] | undefined
  let repite: Repite | undefined
  let exacto: number | undefined

  let m = tomar(new RegExp(`\\b(?:en|dentro de)\\s+(?:(media hora)|(${NUM})\\s*(minutos?|min|horas?|dias?|semanas?))(\\s+y media)?\\b`))
  if (m) {
    if (m[1]) exacto = ahora + 30 * MIN
    else {
      const n = num(m[2])
      const u = m[3]
      if (/^min/.test(u)) exacto = ahora + n * MIN
      else if (/^h/.test(u)) exacto = ahora + (n * 60 + (m[4] ? 30 : 0)) * MIN
      else dia = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + n * (/^s/.test(u) ? 7 : 1))
    }
  }

  if (tomar(/\b(?:de lunes a viernes|(?:todos los|cada) dias? (?:laborables?|de semana))\b/)) repite = 'laborables'
  else if (tomar(/\b(?:todos los dias|cada dia|diariamente|a diario)\b/)) repite = 'dia'
  else if ((m = tomar(new RegExp(`\\b(?:todos los|cada) (${DIAS.join('|')})s?\\b`)))) {
    repite = 'semana'
    dia = proximoDia(hoy, DIAS.indexOf(m[1]), true)
  } else if (tomar(/\b(?:cada mes|todos los meses|mensualmente)\b/)) repite = 'mes'
  else if (tomar(/\b(?:cada semana|todas las semanas)\b/)) repite = 'semana'

  // La hora, antes que «mañana»: en «a las 9 de la mañana» esa palabra no es el día siguiente.
  if (tomar(/\b(?:al|a) (?:mediodia|medio dia)\b/)) hora = [12, 0]
  else if (tomar(/\ba (?:la )?medianoche\b/)) hora = [23, 59]
  else {
    m = tomar(new RegExp(`\\b(?:a|para|desde) las? (${NUM})(?:[:.h](\\d{2}))?(?:\\s+(y media|y cuarto|en punto|y (?:${NUM})))?(?:\\s*(a\\.? ?m\\.?|p\\.? ?m\\.?|(?:de|por|en) la (?:manana|tarde|noche|madrugada)))?(?![\\w:])`)) ??
      tomar(/\b(\d{1,2}):(\d{2})()(?:\s*(a\.? ?m\.?|p\.? ?m\.?|(?:de|por|en) la (?:manana|tarde|noche|madrugada)))?(?![\w:])/)
    if (m) {
      let h = num(m[1])
      const extra = m[3]
      const min = m[2] ? Number(m[2]) : extra === 'y media' ? 30 : extra === 'y cuarto' ? 15 : extra?.startsWith('y ') ? num(extra.slice(2)) : 0
      const parte = m[4] ?? ''
      const tarde = /^p|tarde|noche/.test(parte)
      const manana = /^a|manana|madrugada/.test(parte)
      if (tarde && h < 12) h += 12
      else if (manana && h === 12) h = 0
      else if (!tarde && !manana && h >= 1 && h <= 12 ) hora = [h === 12 ? 12 : -h, min]
      if (h <= 23 && min <= 59) hora ??= [h, min]
    }
  }

  if (tomar(/\bpasado manana\b/)) dia ??= masDias(hoy, 2)
  else if (tomar(/\bmanana\b(?! (?:por|en) la)/) || tomar(/\bmanana(?= (?:por|en) la)/)) dia ??= masDias(hoy, 1)
  else if (tomar(/\bhoy\b/)) dia ??= masDias(hoy, 0)
  else if ((m = tomar(new RegExp(`\\b(?:(?:para )?(?:el|este|proximo|el proximo) )?(${DIAS.join('|')})(?: que viene| proximo)?\\b`)))) dia ??= proximoDia(hoy, DIAS.indexOf(m[1]))
  if (!dia && (m = tomar(new RegExp(`\\b(?:para )?(?:el )?(?:dia )?(\\d{1,2})(?: de (${MESES.join('|')})|/(\\d{1,2}))(?:(?: de(?:l)?|/) ?(\\d{4}))?\\b`)))) {
    const mes = m[2] ? MESES.indexOf(m[2]) : Number(m[3]) - 1
    dia = new Date(m[4] ? Number(m[4]) : hoy.getFullYear(), mes, Number(m[1]))
    if (!m[4] && dia.getTime() < masDias(hoy, 0).getTime()) dia.setFullYear(dia.getFullYear() + 1)
  } else if (!dia && (m = tomar(/\b(?:para )?el (?:dia )?(\d{1,2})\b(?! ?(?:%|soles|dolares|videos))/)) && Number(m[1]) <= 31) {
    dia = new Date(hoy.getFullYear(), hoy.getMonth(), Number(m[1]))
    if (dia.getTime() < masDias(hoy, 0).getTime()) dia.setMonth(dia.getMonth() + 1)
  }

  if (!hora && (m = tomar(/\b(?:por|en|de) la (manana|tarde|noche)\b/) ?? tomar(/\besta (noche|tarde|manana)\b/))) {
    hora = m[1] === 'manana' ? [9, 0] : m[1] === 'tarde' ? [15, 0] : [20, 0]
  }

  let cuando = exacto
  if (cuando === undefined && (dia || hora || repite)) {
    const base = dia ?? masDias(hoy, 0)
    const esHoy = base.getTime() === masDias(hoy, 0).getTime()
    const poner = (h: number, min: number, d = base) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, min).getTime()
    if (!hora) cuando = esHoy && !repite ? ahora + 60 * MIN : poner(9, 0)
    else if (hora[0] < 0) {
      // «A las 6» a secas.
      const h = -hora[0]
      cuando = esHoy && !repite ? ([h, h + 12].map((x) => poner(x, hora![1])).find((x) => x > ahora) ?? poner(h, hora[1], masDias(hoy, 1))) : poner(h <= 6 ? h + 12 : h, hora[1])
    } else cuando = poner(...hora)
    // Sin día y con la hora ya pasada, es mañana; si se repite, la siguiente vez.
    if (cuando <= ahora) cuando = repite ? siguiente(cuando, repite, ahora) : dia ? cuando : cuando + 86_400_000
    if (repite === 'laborables') while ([0, 6].includes(new Date(cuando).getDay())) cuando += 86_400_000
  }

  let resto = ''
  let i = 0
  for (const [a, b] of quitar.sort((x, y) => x[0] - y[0])) {
    resto += `${texto.slice(i, a)} `
    i = b
  }
  resto += texto.slice(i)
  return { ...(cuando !== undefined ? { cuando } : {}), ...(repite ? { repite } : {}), resto: limpiar(resto) }
}

const masDias = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
function proximoDia(hoy: Date, dia: number, valeHoy = false) {
  const faltan = (dia - hoy.getDay() + 7) % 7
  return masDias(hoy, faltan || (valeHoy ? 0 : 7))
}

/** La vez que sigue de algo que se repite, después de `ahora`. */
export function siguiente(cuando: number, repite: Repite, ahora: number): number {
  const d = new Date(cuando)
  const diaDelMes = d.getDate()
  do {
    if (repite === 'mes') {
      // El 31 en un mes de 30 cae el último: no salta al mes que sigue.
      d.setDate(1)
      d.setMonth(d.getMonth() + 1)
      d.setDate(Math.min(diaDelMes, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
    } else d.setDate(d.getDate() + (repite === 'semana' ? 7 : 1))
  } while (d.getTime() <= ahora || (repite === 'laborables' && [0, 6].includes(d.getDay())))
  return d.getTime()
}

/** Quita los conectores que quedan sueltos al sacar la fecha («que», «de», comas) y pone mayúscula. */
function limpiar(t: string) {
  const s = t
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/^[\s,.;:]*(?:(?:que|de|para|a|y)\s+)+(?=\S)/i, '')
    // «…que tengo que renovar el dominio» → «Renovar el dominio».
    .replace(/^(?:tengo|debo|hay|tenemos|debemos)\s+(?:que\s+)?(?=\S)/i, '')
    .replace(/[\s,;:]+(?:(?:que|de|para|a|y|el|la)\s*)*[\s,.;:]*$/i, '')
    .replace(/^[\s,.;:]+/, '')
    .trim()
  return s ? s[0].toUpperCase() + s.slice(1) : ''
}

const PIDE = /^(?:(?:oye|hey|ok)\s+[\wáéíóúñ]+[,.]?\s+)?(?:por favor[,]?\s+)?(?:recu[eé]rda(?:me|nos|lo)|recordarme|hazme acordar|hazme recordar|acu[eé]rdame|av[ií]same|(?:an[oó]ta(?:me)?|agr[eé]ga(?:me)?|a[nñ][aá]de(?:me)?|pon(?:me)?|cr[eé]a(?:me)?)\s+(?:(?:un|una|el|la|como|a|en|mis?|los)\s+)*(?:recordatorio|pendientes?|tareas?))\b[:,]?\s*/i

/**
 * Lo que se le pide de seguimiento, dicho o escrito: apuntar algo, saber qué hay o dar algo por hecho. `null` si es de
 * otra cosa. «Avísame si responden» no es una hora: eso lo piensa la IA.
 */
export function leerPedido(texto: string, ahora: number): { pide: 'apuntar'; pendiente: Fecha } | { pide: 'lista' } | { pide: 'hecho'; cual: string } | null {
  const t = texto.trim().replace(/[¿?¡!]/g, '').trim()
  const p = plano(t).replace(/^(?:oye|hey|ok) \w+[,.]? /, '')
  if (/^(?:dime )?(?:que|cuales?) (?:(?:cosas )?(?:tengo|hay|son|es) )?(?:(?:mis|los|de|lo) )*pendientes?(?: tengo| hay)?(?: (?:para )?(?:hoy|manana|esta semana))?\.?$/.test(p) || /^(?:mis pendientes|que tengo (?:que hacer|pendiente)(?: (?:hoy|manana))?|que me falta(?: hacer)?(?: hoy)?|que recordatorios tengo)\.?$/.test(p)) return { pide: 'lista' }
  const hecho = /^(?:marca(?:r)?(?: como)? (?:hecho|hecha|listo|lista|terminado)|da por hecho|ya hice|ya esta(?: hecho)?|ya termine(?: de)?)\s+(.{3,})$/.exec(p)
  if (hecho) return { pide: 'hecho', cual: t.slice(-hecho[1].length) }
  const m = PIDE.exec(t)
  if (!m) return null
  const resto = t.slice(m[0].length)
  if (/^(?:si|cuando|en cuanto)\b/i.test(resto)) return null
  const pendiente = leerFecha(resto, ahora)
  return pendiente.resto ? { pide: 'apuntar', pendiente } : null
}

const hhmm = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`

/** «hoy a las 18:00», «mañana a las 9:00», «el viernes 25 a las 9:00», «el 5 de enero a las 9:00». */
export function cuandoEs(cuando: number, ahora: number): string {
  const d = new Date(cuando)
  const dias = Math.round((masDias(d, 0).getTime() - masDias(new Date(ahora), 0).getTime()) / 86_400_000)
  const dia =
    dias === 0 ? 'hoy'
    : dias === 1 ? 'mañana'
    : dias === -1 ? 'ayer'
    : dias > 0 && dias < 7 ? `el ${DIAS_LARGOS[d.getDay()]} ${d.getDate()}`
    : `el ${d.getDate()} de ${MESES[d.getMonth()]}`
  return `${dia} a ${d.getHours() === 1 ? 'la' : 'las'} ${hhmm(d)}`
}

export const REPITE: Record<Repite, string> = { dia: 'Todos los días', laborables: 'De lunes a viernes', semana: 'Cada semana', mes: 'Cada mes' }

/** Las tareas que trae el resumen de una reunión, en su apartado «## Tareas»: una por línea, sin los «ninguna». */
export function tareasDelResumen(resumen: string): string[] {
  const parte = resumen.split(/^## Tareas[^\n]*$/m)[1]?.split(/^## /m)[0] ?? ''
  return parte
    .split('\n')
    .map((l) => /^\s*(?:[-*]|\d+[.)])\s+(?:\[[ x]\]\s*)?(.+)$/.exec(l)?.[1] ?? '')
    .map((l) => l.replace(/\*\*|__/g, '').trim())
    .filter((l) => l.length > 3 && !/^(?:\(?\s*)?(?:ningun|no (?:hay|se)|sin tareas|nada)/i.test(plano(l)))
    .slice(0, 20)
}
