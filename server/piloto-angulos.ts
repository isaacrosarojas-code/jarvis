import type { AnguloEnPrueba, TurnoPiloto } from '../shared/piloto.ts'

/**
 * Los ángulos de historia del piloto y cómo se elige el del siguiente video: se prueban, se mide cuánta gente los ve, el
 * que gana se repite y el que no, descansa. Hasta el 26 de diciembre el «ángulo» solo cambiaba las palabras: 28 videos
 * medidos, todos con el mismo elenco, la misma cocina y la app resolviendo el problema, y todos entre 92 y 157 vistas, sin
 * un solo comentario. Aquí un ángulo es otra historia de verdad: otra regla, otra vuelta, otra emoción. La marca no se
 * nombra: primero que lo vean, y a quien le gusta entra al perfil.
 *
 * Los moldes salen de medir, no de copiar, lo que se está viendo (`visto`): 1.227 videos de 29 cuentas del formato «en
 * este pueblo» (note.com/plattypuus, 11 dic 2026), donde cuentas que hacían 1.000 o 2.000 vistas tuvieron videos de 590
 * mil a un millón con estas cinco historias.
 */
export interface Angulo {
  id: string
  /** Cómo se cuenta, para el agente. */
  como: string
  /** Con qué estilo se hace; sin él, el del brief. */
  card?: string
  /** Lo que se midió de él fuera de la cuenta. */
  visto?: string
  /** Las palabras con que se reconoce en los títulos de lo que se está viendo (`piloto-tendencias.ts`). */
  pista?: RegExp
}

const PUEBLO = 'en-este-pueblo'

export const HISTORIAS: Angulo[] = [
  {
    id: 'Todos menos yo',
    card: PUEBLO,
    como: 'todo el pueblo hace o tiene algo y el narrador es el único que no («En este pueblo todos … menos yo»). Lo presionan con un plazo, prueba y falla de formas cómicas, y lo que hacía desde la primera escena sin darle importancia resulta ser lo que todos necesitaban',
    visto: 'el video que abrió la tendencia pasó los 100 millones de vistas en un mes',
    pista: /menos yo|excepto yo|except me|todos .* yo no/i
  },
  {
    id: 'La regla prohibida',
    card: PUEBLO,
    como: 'una regla que nadie explica y todos obedecen («En este pueblo nunca digas… / nadie abre…»). El narrador la rompe por una razón que se entiende, y descubre quién la puso y para qué. Miedo suave, nunca sangre; acaba con una pista que inquieta',
    visto: 'dos historias de este molde: 2,8 millones y 640 mil vistas',
    pista: /prohib|nunca|jam[aá]s|no puedes|nadie puede|secreto|monstruo/i
  },
  {
    id: 'El defecto que salva al pueblo',
    card: PUEBLO,
    como: 'de lo que todos se burlan del narrador (habla mucho, se olvida, es lento, todo lo apunta) es lo único que salva al pueblo el día que hace falta. Es la que emociona: que duela antes de ganar',
    visto: 'dos historias de este molde: 1,8 millones y 740 mil vistas',
    pista: /burla|in[uú]til|d[eé]bil|raro|lento|tonto|defecto/i
  },
  {
    id: 'La trampa de la regla',
    card: PUEBLO,
    como: 'una regla injusta que todos sufren y el narrador, que la lee completa, le encuentra el hueco. La gracia es entender la trampa un segundo antes que el alcalde; acaba con la regla nueva que él no vio venir',
    visto: 'una historia de este molde hizo 1,5 millones de vistas',
    pista: /trampa|truco|enga[ñn]|hueco|ley|impuesto|multa/i
  },
  {
    id: 'Cada día desaparece algo',
    card: PUEBLO,
    como: 'cada mañana falta algo en el pueblo (una letra, un color, una persona) y solo el narrador se da cuenta. Va contando lo que falta mientras a él también se le acerca. El final vuelve a la primera frase, que ahora significa otra cosa',
    visto: 'dos historias de este molde: 1 millón y 690 mil vistas, de una cuenta que hacía 1.500',
    pista: /desaparec|falta|olvid|cada (d[ií]a|noche|ma[ñn]ana)|borr/i
  },
  {
    id: 'La regla absurda',
    card: PUEBLO,
    como: 'una regla ridícula llevada hasta el final con toda seriedad (cada mentira le suma un piso a tu casa, cada palabra cuesta una moneda). Tres ejemplos que se ven, uno más exagerado que otro, y la regla se vuelve contra el que más la aprovechaba',
    visto: 'dos historias de este molde: 590 mil y 255 mil vistas, de cuentas que hacían 400 y 1.000',
    pista: /cada vez que|si (caminas|mientes|hablas|lloras)|moneda|diamante|crece/i
  },
  {
    id: 'El vecino que nadie entiende',
    card: PUEBLO,
    como: 'chisme: alguien del pueblo cambió de vida y nadie sabe cómo. Cada vecino tiene su teoría, cada una peor; el narrador lo espía y la verdad es más simple y más bonita que el chisme. Quien mira juega a adivinar',
    pista: /vecin|nuevo|lleg[oó]|misterios|nadie sab/i
  },
  {
    id: 'Novela con vuelta',
    card: 'vende-tu-app',
    como: 'una escena de familia o de amigos como de novela: alguien esconde algo, se descubre a la mitad y al final cambia de bando quien menos se esperaba. Los personajes de siempre en un sitio donde no han estado; nadie explica nada, se nota',
    pista: /novela|familia|suegra|traici/i
  }
]

/** Cuántos videos se le dan a un ángulo antes de juzgarlo: con uno puede ser suerte, y con tres se pierden días. */
export const PRUEBAS = 2
/** Un video de un ángulo ya cuenta a las 12 h de salir (como en `piloto-aprende.ts`). */
const MADURO = 12 * 3600_000
/** Lo que descansa un ángulo que no funcionó. Después se vuelve a probar: lo que la gente ve cambia. */
export const DESCANSO = 21 * 86_400_000
/** Un ganador hace varias veces lo normal de la cuenta, y nunca con menos de esto. */
const VECES = 3
const MINIMO_GANADOR = 400
/** Lo normal de una cuenta que aún no tiene cómo medirse. */
const NORMAL = 130
/** De cada tres videos, cuántos van por un ángulo que ya ganó: los demás siguen buscando el siguiente. */
const REPITE = 2
/** Con un ganador, uno de cada tantos vende: antes, ninguno. */
export const CADA_VENTA = 5

const mediana = (xs: number[]) => {
  if (!xs.length) return 0
  const o = [...xs].sort((a, b) => a - b), m = Math.floor(o.length / 2)
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
}
const maduro = (t: TurnoPiloto, ahora: number) => !!t.metricas && ahora - (t.metricas.publicado ?? t.creado) >= MADURO
/** El que falló sin video no gastó ninguna prueba. */
const vale = (t: TurnoPiloto) => t.estado !== 'error' || !!t.ruta

/** Las vistas que hace un video cualquiera de la cuenta: con qué se compara cada ángulo. */
export function normalDeLaCuenta(turnos: TurnoPiloto[], ahora: number): number {
  const xs = turnos.filter((t) => maduro(t, ahora)).map((t) => t.metricas!.vistas)
  return xs.length >= 5 ? Math.round(mediana(xs)) : NORMAL
}

/** Cómo va cada ángulo, del que mejor le fue al que falta probar. `calor`: cuánto se está viendo afuera (0 a 1). */
export function comoVan(turnos: TurnoPiloto[], ahora: number, calor: Record<string, number> = {}, historias = HISTORIAS): AnguloEnPrueba[] {
  const normal = normalDeLaCuenta(turnos, ahora)
  const meta = Math.max(MINIMO_GANADOR, normal * VECES)
  const filas = historias.map((h): AnguloEnPrueba => {
    const suyos = turnos.filter((t) => t.angulo === h.id && vale(t))
    // Los de hace más de lo que dura el descanso ya no lo juzgan: se vuelve a probar.
    const recientes = suyos.filter((t) => ahora - t.creado < DESCANSO)
    const medidos = recientes.filter((t) => maduro(t, ahora))
    const vistas = medidos.map((t) => t.metricas!.vistas)
    const mejor = medidos.sort((a, b) => b.metricas!.vistas - a.metricas!.vistas)[0]
    const media = vistas.length ? Math.round(vistas.reduce((a, b) => a + b, 0) / vistas.length) : 0
    // Gana con un video que despega, o si todos hacen el doble de lo normal.
    const gana = (mejor?.metricas!.vistas ?? 0) >= meta || (vistas.length >= PRUEBAS && media >= Math.max(MINIMO_GANADOR / 1.5, normal * 2))
    const estado = gana ? 'gana' : medidos.length >= PRUEBAS ? 'descansa' : recientes.length ? 'probando' : 'nuevo'
    return {
      nombre: h.id,
      estado,
      videos: recientes.length,
      medidos: medidos.length,
      media,
      ...(mejor ? { mejor: { vistas: mejor.metricas!.vistas, url: mejor.metricas!.url, gancho: (mejor.usado?.gancho || mejor.gancho || mejor.tema).replace(/\*/g, ''), ...(mejor.ruta ? { ruta: mejor.ruta } : {}) } } : {}),
      ...(calor[h.id] ? { calor: Math.round(calor[h.id] * 100) / 100 } : {}),
      ...(h.visto ? { visto: h.visto } : {})
    }
  })
  const peso = { gana: 0, probando: 1, nuevo: 2, descansa: 3 }
  return filas.sort((a, b) => peso[a.estado] - peso[b.estado] || b.media - a.media)
}

/**
 * El ángulo del siguiente video. Sin ganador: el que falta probar, primero el que más se está viendo afuera, sin repetir
 * el anterior. Con ganador: dos de cada tres van por él y el otro sigue buscando. Si ya se probaron todos y ninguno ganó,
 * el que mejor quedó, y otra vuelta. `vender`: toca uno de venta (solo con un ganador, uno de cada `CADA_VENTA`).
 */
export function elegirHistoria(turnos: TurnoPiloto[], ahora: number, calor: Record<string, number> = {}, historias = HISTORIAS): { angulo?: Angulo; vender?: true; sigue?: AnguloEnPrueba } {
  const filas = comoVan(turnos, ahora, calor, historias)
  const de = (nombre: string) => historias.find((h) => h.id === nombre)!
  const hechos = turnos.filter(vale)
  const anterior = hechos.at(-1)?.angulo
  const ganan = filas.filter((f) => f.estado === 'gana')
  const uso = (nombre: string) => hechos.findLastIndex((t) => t.angulo === nombre)
  // Por probar: el que menos videos lleva; a igual, el que más se ve afuera; y siempre otro que el de antes, si hay.
  const faltan = filas
    .filter((f) => f.estado === 'nuevo' || (f.estado === 'probando' && f.videos < PRUEBAS))
    .sort((a, b) => Number(a.nombre === anterior) - Number(b.nombre === anterior) || a.videos - b.videos || (b.calor ?? 0) - (a.calor ?? 0) || historias.indexOf(de(a.nombre)) - historias.indexOf(de(b.nombre)))
  if (ganan.length) {
    const nombres = new Set(ganan.map((f) => f.nombre))
    if (hechos.slice(-(CADA_VENTA - 1)).every((t) => historias.some((h) => h.id === t.angulo)) && hechos.length >= CADA_VENTA) return { vender: true }
    const ultimos = hechos.slice(-REPITE)
    const yaRepitio = ultimos.length === REPITE && ultimos.every((t) => nombres.has(t.angulo ?? ''))
    if (!yaRepitio || !faltan.length) {
      // Entre varios ganadores, el que hace más que no sale.
      const g = [...ganan].sort((a, b) => uso(a.nombre) - uso(b.nombre))[0]
      return { angulo: de(g.nombre), sigue: g }
    }
  }
  if (faltan.length) return { angulo: de(faltan[0].nombre) }
  // Todos probados y ninguno despegó: los que mejor quedaron, turnándose, mientras vuelven los que descansan.
  const mejores = filas.filter((f) => f.estado !== 'gana').sort((a, b) => b.media - a.media).slice(0, 3).sort((a, b) => uso(a.nombre) - uso(b.nombre))
  return { angulo: de((mejores[0] ?? filas[0]).nombre) }
}

const miles = (n: number) => n.toLocaleString('es-PE')

/** Lo que el agente lee de su ángulo: cómo se cuenta y, si es el que gana, en qué se parece al que despegó. */
export function mensajeDeHistoria(a: Angulo, sigue: AnguloEnPrueba | undefined, publico: string): string {
  return [
    `Este video es una **historia**, no un anuncio: su trabajo es que un desconocido se quede hasta el final y se la mande a alguien. Su molde: **${a.id}**. ${a.como[0].toUpperCase()}${a.como.slice(1)}.${a.visto ? ` (Lo que se midió afuera: ${a.visto}.)` : ''}`,
    'La primera frase dice la regla o el problema entero, y quien la oye ya quiere saber cómo acaba. Tiene contexto: se entiende quién habla, dónde está y qué puede perder antes de los 10 segundos. Cada escena cambia algo. A la mitad se le da la vuelta. El final no explica ni da las gracias: remata, o deja una duda que se quiere resolver en los comentarios.',
    publico ? `Lo que está en juego en la historia es lo que desea o teme esta gente, sin nombrarla: ${publico}` : '',
    'La marca, el producto y sus funciones **no se nombran ni se explican** en el video, y nadie pide seguir, comentar ni entrar a un enlace: eso va en el texto de la publicación.',
    sigue?.mejor
      ? `**Este molde ya le ganó a los demás en la cuenta**: «${sigue.mejor.gancho}» hizo ${miles(sigue.mejor.vistas)} vistas${sigue.mejor.ruta ? ` (su guion está en la carpeta de ${sigue.mejor.ruta}: léelo antes de escribir)` : ''}. Haz otro de la misma familia: la misma forma de abrir, el mismo tipo de vuelta y el mismo ritmo, con una regla, un giro y unas escenas nuevas. Si aquel dejó algo abierto, este puede ser su parte 2, y se entiende solo.`
      : ''
  ]
    .filter(Boolean)
    .join('\n')
}
