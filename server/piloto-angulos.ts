import type { LargoHistoria, AnguloEnPrueba, TurnoPiloto } from '../shared/piloto.ts'
import { MADURO, medidos as yaMedidos, noMostrados } from './piloto-aprende.ts'

/**
 * Los ángulos de historia del piloto y cómo se elige el del siguiente video: se prueban, se mide cuánta gente los ve, el
 * que gana se repite y el que no, descansa. Hasta el 26 de diciembre el «ángulo» solo cambiaba las palabras: 28 videos
 * medidos, todos con el mismo elenco, la misma cocina y la app resolviendo el problema, y todos entre 92 y 157 vistas, sin
 * un solo comentario. Aquí un ángulo es otra historia de verdad: otra regla, otra vuelta, otra emoción. La app no aparece
 * hasta el final, donde se presenta en cuatro segundos (ADR 0031). Una que dejó algo abierto puede seguir en otra parte.
 *
 * Los moldes salen de medir, no de copiar, lo que se está viendo (`visto`): 1.227 videos de 29 cuentas del formato «en
 * este pueblo» (note.com/plattypuus, 11 dic 2026), donde cuentas que hacían 1.000 o 2.000 vistas tuvieron videos de 590
 * mil a un millón con estas cinco historias.
 */
export interface Angulo {
  id: string
  /** Cómo se cuenta, para el agente. */
  como: string
  /** Lo que se midió de él fuera de la cuenta. */
  visto?: string
  /** Las palabras con que se reconoce en los títulos de lo que se está viendo (`piloto-tendencias.ts`). */
  pista?: RegExp
}

/** Con qué se hacen si no hay clips: la gente del pueblo, que se dibuja entera en la computadora (sin créditos de nadie). */
export const CARD_HISTORIAS = 'en-este-pueblo'
/**
 * Con qué se hacen si los hay: ChatGPT dibuja a los personajes y cada escena, y Gemini los mueve con sus voces. Es lo que
 * más se parece a lo que la gente se queda viendo, y desde el 27 de diciembre es lo primero que se intenta.
 */
export const CARD_NOVELA = 'novela-animada'
/** Los clips que pide una novela: sin uso para todos, ese video va con la gente del pueblo. */
export const CLIPS_NOVELA = 5
/** La card de una historia: la novela, si se puede; y una parte 2, con los mismos personajes que la 1. */
export const cardDeHistoria = (hayNovela: boolean, parte?: { de: { cardId: string } }) => (parte && (parte.de.cardId === CARD_HISTORIAS || hayNovela) ? parte.de.cardId : hayNovela ? CARD_NOVELA : CARD_HISTORIAS)

export const HISTORIAS: Angulo[] = [
  // Los tres primeros, de mirar en TikTok la cuenta de novelas animadas en español que mejor va (31 dic 2026): 36 videos, la mitad con más de 360 mil vistas.
  {
    id: 'El premio imposible',
    como: 'alguien sin nada entra a un reto con un premio enorme que se ve en un letrero («Un millón para quien no se caiga»), contra rivales más grandes y más preparados que se ríen de él. Gana, o casi, con algo que ya hacía todos los días sin darle importancia. Abre con esa habilidad rara ya pasando, en un lugar peligroso o ridículo; el premio se dice antes de los 10 segundos',
    visto: 'un reto así hizo 11,4 millones de vistas en TikTok y en español, con 92 segundos (31 dic 2026)',
    pista: /mill[oó]n|reto|premio|concurso|cien mil/i
  },
  {
    id: 'Se burlaron sin saber',
    como: 'se burlan de alguien por su ropa, su puesto o su oficio, delante de todos, sin saber quién es o lo que sabe hacer. Quien mira lo sabe antes que ellos y espera el momento. La verdad sale a la mitad, y lo último es lo que tienen que ir a pedirle. Abre con la burla ya pasando, y se ve lo injusto sin explicarlo',
    visto: 'una de este molde hizo 2,7 millones de vistas, y otra, 2,4 millones de me gusta (TikTok, 31 dic 2026)',
    pista: /burl|mendig|pobre|millonari|sin saber|fingi[oó]|humill/i
  },
  {
    id: 'El trabajo más raro',
    como: 'contratan a alguien para un trabajo que no existe (cuidar una nube, contestar las cartas de un rey dormido) y lo dicen como lo más normal. La primera regla del trabajo es absurda; la segunda da miedo. Descubre para qué lo querían de verdad, y se queda con algo que nadie más sabe hacer. Abre con él ya trabajando en eso',
    visto: 'dos de este molde hicieron 1 millón y 295 mil vistas (TikTok, 31 dic 2026)',
    pista: /contrat|trabajo|emple[oa]|renunci/i
  },
  {
    id: 'Todos menos yo',
    como: 'todo el pueblo hace o tiene algo y el narrador es el único que no («En este pueblo todos … menos yo»). Lo presionan con un plazo, prueba y falla de formas cómicas, y lo que hacía desde la primera escena sin darle importancia resulta ser lo que todos necesitaban',
    visto: 'el video que abrió la tendencia pasó los 100 millones de vistas en un mes',
    pista: /menos yo|excepto yo|except me|todos .* yo no/i
  },
  {
    id: 'La regla prohibida',
    como: 'una regla que nadie explica y todos obedecen («En este pueblo nunca digas… / nadie abre…»). El narrador la rompe por una razón que se entiende, y descubre quién la puso y para qué. Miedo suave, nunca sangre; acaba con una pista que inquieta',
    visto: 'dos historias de este molde: 2,8 millones y 640 mil vistas',
    pista: /prohib|nunca|jam[aá]s|no puedes|nadie puede|secreto|monstruo/i
  },
  {
    id: 'El defecto que salva al pueblo',
    como: 'de lo que todos se burlan del narrador (habla mucho, se olvida, es lento, todo lo apunta) es lo único que salva al pueblo el día que hace falta. Es la que emociona: que duela antes de ganar',
    visto: 'dos historias de este molde: 1,8 millones y 740 mil vistas',
    pista: /burla|in[uú]til|d[eé]bil|raro|lento|tonto|defecto/i
  },
  {
    id: 'La trampa de la regla',
    como: 'una regla injusta que todos sufren y el narrador, que la lee completa, le encuentra el hueco. La gracia es entender la trampa un segundo antes que el alcalde; acaba con la regla nueva que él no vio venir',
    visto: 'una historia de este molde hizo 1,5 millones de vistas',
    pista: /trampa|truco|enga[ñn]|hueco|ley|impuesto|multa/i
  },
  {
    id: 'Cada día desaparece algo',
    como: 'cada mañana falta algo en el pueblo (una letra, un color, una persona) y solo el narrador se da cuenta. Va contando lo que falta mientras a él también se le acerca. El final vuelve a la primera frase, que ahora significa otra cosa',
    visto: 'dos historias de este molde: 1 millón y 690 mil vistas, de una cuenta que hacía 1.500',
    pista: /desaparec|falta|olvid|cada (d[ií]a|noche|ma[ñn]ana)|borr/i
  },
  {
    id: 'La regla absurda',
    como: 'una regla ridícula llevada hasta el final con toda seriedad (cada mentira le suma un piso a tu casa, cada palabra cuesta una moneda). Tres ejemplos que se ven, uno más exagerado que otro, y la regla se vuelve contra el que más la aprovechaba',
    visto: 'dos historias de este molde: 590 mil y 255 mil vistas, de cuentas que hacían 400 y 1.000',
    pista: /cada vez que|si (caminas|mientes|hablas|lloras)|moneda|diamante|crece/i
  },
  {
    id: 'El vecino que nadie entiende',
    como: 'chisme: alguien del pueblo cambió de vida y nadie sabe cómo. Cada vecino tiene su teoría, cada una peor; el narrador lo espía y la verdad es más simple y más bonita que el chisme. Quien mira juega a adivinar',
    pista: /vecin|nuevo|lleg[oó]|misterios|nadie sab/i
  },
  {
    id: 'Solo puedes elegir uno',
    como: 'al narrador le ofrecen dos cosas que quiere de verdad y solo puede llevarse una («¿Tu negocio lleno, o tu familia en la mesa?»). Elige rápido, le va bien, y a la mitad aparece la letra pequeña de lo que eligió. El final vuelve a poner la pregunta, y quien mira ya no contestaría lo mismo',
    visto: 'diez cortos de este molde en una sola cuenta, entre 35 mil y 545 mil vistas (YouTube Shorts, semana del 27 dic 2026)',
    pista: /\bsolo un[ao]\b|¿[^?]+,? o [^?]+\?|elegir|letra pequeña/i
  },
  {
    id: 'La herencia injusta',
    como: 'reparten algo delante de todos y al narrador le toca lo peor («Mi abuela repartió todo: a mi primo la casa; a mí, un cuaderno»). Se ríen de él, casi lo bota, y alguien de afuera ve lo que vale. El que se burló vuelve a pedirlo, y lo último que se descubre deja la siguiente parte abierta',
    pista: /herencia|repart|testamento|me dej[oó]|le toc[oó]/i
  },
  {
    id: 'El cuento que cuenta otro',
    como: 'un cuento corto con una sola cosa mágica y una regla que se cumple siempre («Quien vende su sombra no vuelve a dormir»). Lo cuenta alguien que estuvo ahí: una abuela, un niño, un perro. Tres escenas donde la regla se cobra un poco más, y el narrador resulta ser parte del cuento',
    visto: '«Vendió su sombra», 90 segundos contados así, y una gata que cobraba, con 399 mil vistas (Shorts, semana del 27 dic 2026)',
    pista: /cuento|hab[ií]a una vez|sombra|m[aá]gic|gat[ao]|hechizo|deseo/i
  },
  {
    id: 'Pasó de verdad',
    como: 'un hecho real y poco conocido de alguien que empezó con casi nada, se equivocó en grande y encontró algo por accidente. Con dos fuentes que lo digan (búscalas y apúntalas en `fuentes`), fechas y nombres correctos, y sin inventar frases de nadie. Se abre con la parte más increíble y se cierra con el dato que lo hace creíble',
    pista: /historia real|pas[oó] de verdad|real|en (18|19)\d\d|invent[oó]/i
  },
  {
    id: 'Novela con vuelta',
    como: 'una familia o unos amigos como en una novela: alguien esconde algo, el narrador lo descubre a la mitad y al final cambia de bando quien menos se esperaba. Es la que más habla: cuatro o cinco líneas de los demás, cortas y con veneno',
    pista: /novela|familia|suegra|traici/i
  }
]

/** Cuántos videos se le dan a un ángulo antes de juzgarlo: con uno puede ser suerte, y con tres se pierden días. */
export const PRUEBAS = 2
/** Lo que descansa un ángulo que no funcionó. Después se vuelve a probar: lo que la gente ve cambia. */
export const DESCANSO = 21 * 86_400_000
/** Un ganador hace varias veces lo normal de la cuenta, y nunca con menos de esto. */
const VECES = 3
const MINIMO_GANADOR = 400
/** Lo normal de una cuenta que aún no tiene cómo medirse. */
const NORMAL = 130
/** De cada tres videos, cuántos van por un ángulo que ya ganó: los demás siguen buscando el siguiente. */
const REPITE = 2
/** De cada tantos videos, uno sigue una historia que dejó algo abierto. Los demás son otra historia. */
export const CADA_PARTE = 3
/** Una historia no pasa de estas partes: más, y quien llega nuevo ya no entra. */
export const PARTES = 3
/** Una historia vieja no se sigue: ya nadie se acuerda de la duda que dejó. */
const FRESCA = 10 * 86_400_000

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
  const xs = yaMedidos(turnos, ahora).map((t) => t.metricas!.vistas)
  return xs.length >= 5 ? Math.round(mediana(xs)) : NORMAL
}

/** Las vistas desde las que un video ganó: su ángulo se repite, y su historia merece otra parte. */
const metaDe = (normal: number) => Math.max(MINIMO_GANADOR, normal * VECES)

/** Cómo va cada ángulo, del que mejor le fue al que falta probar. `calor`: cuánto se está viendo afuera (0 a 1). */
export function comoVan(turnos: TurnoPiloto[], ahora: number, calor: Record<string, number> = {}, historias = HISTORIAS): AnguloEnPrueba[] {
  const normal = normalDeLaCuenta(turnos, ahora)
  const meta = metaDe(normal)
  const fuera = noMostrados(turnos, ahora)
  const filas = historias.map((h): AnguloEnPrueba => {
    // Una segunda parte no lo juzga: la ve quien vio la primera (0, 2 y 69 vistas, con 160 en las primeras). Y uno que TikTok
    // no enseñó a nadie no gastó ninguna prueba.
    const suyos = turnos.filter((t) => t.angulo === h.id && vale(t) && (t.parte ?? 1) === 1 && !fuera.has(t.id))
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

export interface Parte {
  n: number
  de: TurnoPiloto
}

/**
 * La historia que toca seguir, si toca: una de cada `CADA_PARTE`, ya publicada y medida, que haya dejado una pregunta abierta
 * (`usado.sigue`), que haya ganado (`metaDe`) y no tenga ya su otra parte. Primero la más vista. Con llegar a lo normal de la
 * cuenta no bastaba: del 27 al 29 de diciembre las tres segundas partes hicieron 2, 0 y 69 vistas; las primeras, unas 160.
 * Nunca la del video de justo antes, para que dos seguidos no sean lo mismo.
 */
export function porSeguir(turnos: TurnoPiloto[], ahora: number): Parte | undefined {
  const hechos = turnos.filter(vale)
  if (hechos.slice(-(CADA_PARTE - 1)).some((t) => (t.parte ?? 1) > 1)) return
  const meta = metaDe(normalDeLaCuenta(turnos, ahora))
  const seguidas = new Set(hechos.map((t) => t.sigueA))
  const [de] = hechos
    .slice(0, -1)
    .filter((t) => t.usado?.sigue && t.ruta && t.estado === 'programado' && !seguidas.has(t.id) && (t.parte ?? 1) < PARTES && ahora - t.creado < FRESCA)
    .filter((t) => maduro(t, ahora) && t.metricas!.vistas >= meta)
    .sort((a, b) => (b.metricas?.vistas ?? 0) - (a.metricas?.vistas ?? 0) || a.creado - b.creado)
  return de && { n: (de.parte ?? 1) + 1, de }
}

/** Cuántos videos medidos de cada largo antes de quedarse con uno. */
const PRUEBAS_LARGO = 4
/**
 * Cuánto dura la siguiente historia. TikTok enseña un video a más gente si la primera la ve entera, y uno corto se ve entero
 * más fácil: el 27 de diciembre los siete primeros duraban de 40 a 56 s y ninguno pasó de 167 vistas. Se turnan hasta tener
 * con qué comparar; después, tres de cada cuatro van con el que más se ve, y el otro sigue a prueba.
 */
export function elegirLargo(turnos: TurnoPiloto[], ahora: number): LargoHistoria {
  const fuera = noMostrados(turnos, ahora)
  const suyos = turnos.filter((t) => t.largo && vale(t) && !fuera.has(t.id))
  const de = (l: LargoHistoria) => suyos.filter((t) => t.largo === l)
  const vistas = (l: LargoHistoria) => mediana(de(l).filter((t) => maduro(t, ahora)).slice(-12).map((t) => t.metricas!.vistas))
  const medidos = (l: LargoHistoria) => de(l).filter((t) => maduro(t, ahora)).length
  if (medidos('corta') < PRUEBAS_LARGO || medidos('media') < PRUEBAS_LARGO) return de('corta').length <= de('media').length ? 'corta' : 'media'
  const gana: LargoHistoria = vistas('corta') >= vistas('media') ? 'corta' : 'media'
  return suyos.length % 4 === 3 ? (gana === 'corta' ? 'media' : 'corta') : gana
}

/**
 * El ángulo del siguiente video. Si toca seguir una historia (`porSeguir`), el suyo. Sin ganador: el que falta probar, primero el que más se está viendo afuera, sin repetir
 * el anterior. Con ganador: dos de cada tres van por él y el otro sigue buscando. Si ya se probaron todos y ninguno ganó,
 * el que mejor quedó, y otra vuelta.
 */
export function elegirHistoria(turnos: TurnoPiloto[], ahora: number, calor: Record<string, number> = {}, historias = HISTORIAS): { angulo: Angulo; sigue?: AnguloEnPrueba; parte?: Parte } {
  const filas = comoVan(turnos, ahora, calor, historias)
  const de = (nombre: string) => historias.find((h) => h.id === nombre)!
  const parte = porSeguir(turnos, ahora)
  if (parte && de(parte.de.angulo ?? '')) return { angulo: de(parte.de.angulo!), parte }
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
export function mensajeDeHistoria(a: Angulo, sigue: AnguloEnPrueba | undefined, publico: string, parte?: Parte, largo?: LargoHistoria): string {
  const carpetaDe = (ruta: string) => ruta.replace(/[\\/]out[\\/][^\\/]+$/, '')
  return [
    `Este video es una **historia**, no un anuncio: su trabajo es que un desconocido se quede hasta el final y se la mande a alguien. Su molde: **${a.id}**. ${a.como[0].toUpperCase()}${a.como.slice(1)}.${a.visto ? ` (Lo que se midió afuera: ${a.visto}.)` : ''}`,
    '**Empieza por lo raro, y ya pasando.** Medido en TikTok Studio el 30 de diciembre: la mitad de la gente se va en el segundo 2, y solo de 1 a 4 de cada 100 llegan al final. Las primeras seis palabras dicen lo que nadie ha visto («Me encojo cada vez que hago un favor», nunca «En mi pueblo, cada Año Nuevo…»), y en la primera imagen ya se ve pasando, de cerca: el que se encoge ya es chiquito. El dónde y el quién vienen después. La portada cuenta esa misma rareza entera, en 3 a 6 palabras: quien la lee ya sabe de qué va y no se lo cree.',
    'La primera frase dice la regla o el problema entero, y quien la oye ya quiere saber cómo acaba. Tiene contexto: se entiende quién habla, dónde está y qué puede perder antes de los 10 segundos. Cada escena cambia algo. A la mitad se le da la vuelta. El final no explica ni da las gracias: remata, o deja una duda que se quiere resolver en los comentarios.',
    largo === 'corta'
      ? '**Esta va corta: de 40 a 60 palabras de historia, sin contar el cierre (de 12 a 18 segundos)**, como la que abrió la tendencia. Solo la regla, un ejemplo que se ve, la vuelta y el remate, que se engancha con la primera frase: quien acaba quiere verla otra vez. Una sola escena de más y sobra.'
      : '',
    publico ? `Lo que está en juego en la historia es lo que desea o teme esta gente, sin nombrarla: ${publico}` : '',
    'La app, sus funciones y el link **no aparecen antes del cierre**: la historia se sostiene sola. Después del remate, la misma voz presenta la app en 16 palabras como mucho (unos 5 segundos): que la cuenta es gratis y que el link está en el perfil, como dice «El cierre» de tu skill. Todas acaban así.',
    parte
      ? `**Es la parte ${parte.n} de una historia tuya**: «${(parte.de.usado?.gancho ?? parte.de.usado?.tema ?? parte.de.angulo ?? '').replace(/\*/g, '')}»${parte.de.metricas ? ` (${miles(parte.de.metricas.vistas)} vistas)` : ''}. La anterior dejó abierto: «${parte.de.usado!.sigue}». Lee su guion.md y su momentos.json en ${carpetaDe(parte.de.ruta!)} y sigue desde ahí, con los mismos personajes, como dice «Partes» de tu skill: quien no vio la anterior la entiende igual.${parte.n >= PARTES ? ' Esta la cierra.' : ''}`
      : 'Es una historia **nueva**: otra regla, otro lugar, otra emoción y otro conflicto que las que ya se contaron. Si al final queda una duda que dé para otra parte, apúntala en `"sigue"`.',
    sigue?.mejor && !parte
      ? `**Este molde ya le ganó a los demás en la cuenta**: «${sigue.mejor.gancho}» hizo ${miles(sigue.mejor.vistas)} vistas${sigue.mejor.ruta ? ` (su guion está en ${carpetaDe(sigue.mejor.ruta)}: léelo antes de escribir)` : ''}. Haz otro de la misma familia: la misma forma de abrir, el mismo tipo de vuelta y el mismo ritmo, con una regla, un giro y unas escenas nuevas.`
      : ''
  ]
    .filter(Boolean)
    .join('\n')
}
