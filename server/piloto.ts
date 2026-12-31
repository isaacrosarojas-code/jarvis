import { randomBytes } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { freemem } from 'node:os'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, dirname, join } from 'node:path'
import { BRIEF_VACIO, CONFIG_POR_DEFECTO, faltaEnBrief, IDIOMAS_PILOTO, INACTIVA_MIN, MANUAL_MAX, REFERENCIAS_MAX, TOPE_MAX, URGENTE, type BriefPiloto, type ConfigPiloto, type LargoHistoria, type ModoPiloto, type TurnoPiloto, type VistaPiloto } from '../shared/piloto.ts'
import { fechaRitmo, horasDelRitmo, tocaElDia } from '../shared/ritmo.ts'
import type { Card, CuentaEnFlow, HorasAprendidas, Ritmo } from '../shared/types.ts'
import { guardar } from './disco.ts'
import { cuerpo, json } from './http.ts'
import { clipsDeGemini } from '../shared/flow.ts'
import { ESPERA_APROBAR } from '../shared/oficina.ts'
import { caidaDe, finDelLimite } from './ias.ts'
import { ANGULOS, aprendido, elegirAprendiendo, emparejar, freno, horasQueFuncionan, yaContado, type VideoDeLaCuenta } from './piloto-aprende.ts'
import { CARD_HISTORIAS, CARD_NOVELA, cardDeHistoria, CLIPS_NOVELA, comoVan, elegirHistoria, elegirLargo, mensajeDeHistoria, normalDeLaCuenta } from './piloto-angulos.ts'
import { calorDe, loQueSeVe, mirarTendencias, tocaMirar, type EstudioTendencias, type LeerYoutube } from './piloto-tendencias.ts'
import { temporadaDeHoy } from '../shared/temporadas.ts'
import { VideoQuieto } from './quieto.ts'
import { CADA_ESTUDIO, enSuIdioma, estudiar, loQueFunciona, REINTENTO_ESTUDIO, type EstudioCompetencia, type FuentesCompetencia } from './piloto-competencia.ts'

/**
 * El piloto (Redes → Piloto): videos verticales de una marca a partir de su brief, cada uno en su hilo (un lote de
 * `sessions.crearLote`, que arranca los que caben en la computadora). Dos modos, aparte a propósito:
 *
 * - **Manual**: «Hacer N videos ahora». Al terminar, cada video queda por revisar; se programa (o no) en Publicaciones,
 *   como cualquier otro. El manual nunca crea nada solo ni programa nada.
 * - **Automático**: apagado por defecto, y encenderlo pide decir que sí a que gasta tokens y créditos sin que nadie mire y
 *   que publica solo (`acepto`). Encendido, cada 10 minutos mira el ritmo de redes de hoy (`/api/redes/ritmo`, el mismo
 *   de la cola): pide los videos que falten hasta su tope diario para las horas del ritmo de las próximas 24 h, primero
 *   las de hoy y después las de mañana. Así, de noche deja hechos los de mañana temprano: hasta el 9 de diciembre solo
 *   miraba las de hoy, y encendido de noche no hacía nada hasta el día siguiente por la tarde. Cada uno, al terminar,
 *   entra a la cola de redes en el siguiente hueco del ritmo (`programarVideo` de `server/redes/`). Si lo apagas
 *   mientras se hacen, lo que acabe queda por revisar, como en el manual.
 *
 * Con «Historias para crecer» (de serie), cada video prueba un ángulo de historia que presenta la app solo al final
 * (`piloto-angulos.ts`): el que la gente ve se repite, el que no, descansa, la que dejó algo abierto sigue en otra parte, y
 * lo que se está viendo afuera (`piloto-tendencias.ts`) dice cuál probar primero. Sin eso, va el brief con su regla de no
 * vender de frente.
 *
 * El primer mensaje lleva el brief, la regla de no vender de frente y un gancho y un tema que rotan sin repetir los
 * últimos. Con lo publicado en TikTok, aprende (`piloto-aprende.ts`): cada `CADA_MEDIR` lee cómo les va a sus videos, elige
 * más seguido los temas y ganchos que rinden y le dice al agente qué le funciona a la cuenta. Todo vive en
 * `data/piloto/piloto.json`: la configuración, los últimos videos con sus métricas y cuándo se midió.
 */

/** Cada cuánto mira el automático. */
export const CADA = 10 * 60_000
/** Una hora del ritmo a menos de esto ya no da tiempo de hacer su video: no cuenta. */
export const ANTELACION = 60 * 60_000
/** Un hilo quieto y sin video por tanto tiempo es un video que no salió. */
const SIN_VIDEO = 10 * 60_000
/**
 * Un video que no salió (el hilo se cortó, la cuenta del agente llegó a su límite) no cuenta como hecho: su hora sigue
 * sin video y se pide otro. Tras esta espera, para no insistir contra lo mismo, y hasta `FALLOS_DIA` por día.
 */
const ESPERA_TRAS_FALLO = 30 * 60_000
const FALLOS_DIA = 3
/** La memoria libre que basta con la computadora sin usar o con la hora de publicar encima, en GB. */
const MEMORIA_SIN_USAR = 2
/** El turno falló sin dejar video. El que lo dejó y no entró a la cola sí lo hizo: se programa a mano. */
/** Sin internet no falla el video: se espera a que vuelva y sigue donde iba, sin contar el intento. */
export const SIN_RED = /ENOTFOUND|EAI_AGAIN|ENETUNREACH|getaddrinfo|INTERNET_DISCONNECTED|can't reach the api server|check your internet/i
/** Un video hecho que no entró a la cola (la red, el texto que no llegó) se intenta otras veces, cada tanto. */
const COLAS = 4
const SIN_COLA = /^No entró a la cola/
const ENTRE_COLAS = 10 * 60_000
const sinVideo = (t: TurnoPiloto) => t.estado === 'error' && !t.ruta
/**
 * Un hilo que acabó su turno sin video (se quedó «esperando» a que terminaran sus imágenes, preguntó algo) recibe este
 * mensaje, hasta `SEGUIR` veces, tras `ESPERA_SEGUIR` quieto: nadie más le va a contestar.
 */
export const SIGUE =
  'Sigue tú solo hasta dejar el video terminado y renderizado: nadie va a contestar, así que no preguntes y decide tú. ' +
  'Si algo se está generando, espéralo en este mismo turno (revisa cada minuto) y no termines el turno hasta tener el video. ' +
  'Si son los clips animados y no salen, no los cambies por imágenes quietas.'
/** Al hilo cuyo video no pasó `queSeMueva`. */
export const CON_MOVIMIENTO = `JARVIS midió el video que terminaste: casi todo son imágenes quietas con zoom, y el dueño prohibió publicar videos así. Pide los clips animados que faltan, quita del montaje cada escena quieta y vuelve a armar el video en el mismo archivo. ${SIGUE}`
/** Con el guion por aprobar, el primer turno acaba en el guion; lo demás sigue con el sí del dueño. */
const GUION_PRIMERO =
  'Antes de gastar en imágenes y clips, el dueño quiere leer el guion: escribe el guion.md (y el momentos.json), revísalo y termina este turno ahí, sin preguntar nada. Te llegará su sí, y entonces lo haces entero; o lo que quiere cambiar.'
export const GUION_SI = `El dueño aprobó el guion: haz ahora el video entero con él. ${SIGUE}`
/** Un video a medias sigue desde lo que tiene: rehacerlo gasta otra vez lo que ya costó. */
export const A_MEDIAS = `Este video se quedó a medias. Mira su carpeta (guion.md, momentos.json, cuadros, clips) y termínalo desde lo que ya está hecho, sin rehacer nada que sirva: pide solo lo que falta (los clips, con lo que alcance según estado_flow). ${SIGUE}`
/** Más viejo que esto, su tema ya pasó y se hace otro. */
const RETOMABLE = 36 * 3600_000
const SEGUIR = 2
const ESPERA_SEGUIR = 3 * 60_000

export const SIN_SESION =
  'Se venció la sesión de Claude en esta computadora. Vuelve a conectarla en Opciones → Agentes de IA («Conectar con Claude»): JARVIS lo intenta de nuevo cada hora y sigue solo.'
export const SIN_PAGO =
  'Claude dice que tu suscripción tiene un pago pendiente. Revísala en claude.ai → Ajustes → Facturación, o conecta otra IA en Opciones → Agentes de IA: JARVIS lo intenta de nuevo cada hora y sigue solo.'
/** Cuántas veces puede pasar un mismo video a otra IA: si también caen, espera. */
const RELEVOS = 3
/** Cada cuánto vuelve a probar con la sesión vencida: un intento sin sesión acaba al momento y no gasta. */
const PROBAR_SESION = 3600_000
/** Lo que cuesta un clip en Google Flow y en Kie.ai (Veo 3.1 Lite), y cuántos pide para empezar un video. */
const FLOW_POR_CLIP = 10
const KIE_POR_CLIP = 30
export const CLIPS_PARA_EMPEZAR = 4
const horaCorta = (ms: number) => new Date(ms).toLocaleString('es-PE', { weekday: 'long', hour: '2-digit', minute: '2-digit' })
const fechaCorta = (ms: number) => new Date(ms).toLocaleDateString('es-PE', { day: 'numeric', month: 'long' })

/**
 * Por qué no hay con qué hacer `clips` clips animados, o nada si alguna fuente puede: Gemini con lo que le queda a una
 * cuenta (ya leído: no toda cuenta lo tiene), Flow con sus créditos (o sin saldo leído), Vids sin descanso, o Kie.ai con
 * los suyos. El 21 dic el agente pasó una hora sin clips; así el piloto ni
 * empieza y lo dice. Para empezar un video se piden los de un video corto: el 23 dic empezó con 10 créditos, hizo un clip
 * y se quedó a medias. Para seguir uno empezado, basta con uno.
 */
export function porQueSinClips(cuentas: CuentaEnFlow[], kie: number | undefined, ahora: number, clips = CLIPS_PARA_EMPEZAR, enFila = 0): string | undefined {
  if (!cuentas.length && kie === undefined) return undefined
  const flowSirve = cuentas.some((c) => (!c.descansa || c.descansa.hasta <= ahora) && (!c.saldo || c.saldo.creditos >= clips * FLOW_POR_CLIP))
  // Lo que ya está pedido se va a gastar: el 28 dic una novela empezó con uso para 9 y otros 9 clips delante, y salió quieta.
  const geminiSirve = cuentas.reduce((n, c) => n + (c.gemini && (!c.descansaGemini || c.descansaGemini.hasta <= ahora) && c.descansa?.motivo !== 'sesion' ? clipsDeGemini(c.gemini, ahora) : 0), 0) - enFila >= clips
  const vidsSirve = cuentas.some((c) => (!c.descansaVids || c.descansaVids.hasta <= ahora) && c.descansa?.motivo !== 'sesion')
  if (geminiSirve || flowSirve || vidsSirve || (kie ?? 0) >= clips * KIE_POR_CLIP) return undefined
  const gemini = Math.min(...cuentas.map((c) => (c.gemini?.video === false ? Infinity : (c.descansaGemini?.hasta ?? c.gemini?.vuelve ?? Infinity))))
  const vids = Math.min(...cuentas.map((c) => c.descansaVids?.hasta ?? Infinity))
  return [
    'No hay con qué hacer los clips animados:',
    Number.isFinite(gemini) ? `Google Gemini sin uso hasta ${horaCorta(gemini)},` : '',
    cuentas.length ? `Google Flow sin créditos para un video (pide ${clips * FLOW_POR_CLIP} y llegan 50 cada día),` : '',
    Number.isFinite(vids) ? `Google Vids sin cupo hasta el ${fechaCorta(vids)},` : '',
    kie !== undefined ? `Kie.ai con ${kie} créditos (un video usa unos ${5 * KIE_POR_CLIP}).` : 'Kie.ai sin conectar.',
    'El piloto empieza solo en cuanto alguno tenga.'
  ]
    .filter(Boolean)
    .join(' ')
}
/** Cuántos videos se guardan en la lista. */
const TURNOS = 200
/** Cada cuánto lee cómo les va en TikTok a sus videos. */
export const CADA_MEDIR = 3 * 3600_000

/**
 * Lo que apunta el `momentos.json` de un video terminado (en su carpeta, la de arriba de `out/`): su formato (`tipo`) y
 * lo que de verdad usó (`gancho`, `tema`, `capitulo`), que en una serie puede no ser lo que el piloto le pidió.
 */
export function datosDelVideo(ruta: string): Pick<TurnoPiloto, 'tipo' | 'usado'> {
  const carpeta = basename(dirname(ruta)) === 'out' ? dirname(dirname(ruta)) : dirname(ruta)
  try {
    const m = JSON.parse(readFileSync(join(carpeta, 'momentos.json'), 'utf8')) as Record<string, unknown>
    const texto = (k: string) => (typeof m[k] === 'string' && m[k] ? (m[k] as string).replaceAll('|', ' ').slice(0, 160) : undefined)
    const usado = Object.fromEntries((['gancho', 'tema', 'capitulo', 'sigue'] as const).flatMap((k) => (texto(k) ? [[k, texto(k)]] : [])))
    return { ...(texto('tipo') ? { tipo: texto('tipo') } : {}), ...(Object.keys(usado).length ? { usado } : {}) }
  } catch {
    return {}
  }
}

export interface HilosPiloto {
  /** Crea los hilos (un lote, un video por hilo) y devuelve sus ids en el mismo orden. */
  crear(p: { card: Card; videos: { title: string; text: string }[] }): string[]
  /**
   * Si el hilo trabaja o espera su turno, cuándo se movió por última vez y, si su último turno falló, con qué error;
   * `undefined` si ya no existe.
   */
  estado(id: string): { trabajando: boolean; t: number; error?: string } | undefined
  /** Le escribe al hilo para que siga. `false` si no se pudo. */
  seguir?(id: string, texto: string): boolean
  /**
   * Su IA no puede hasta `hasta`: pasa el hilo a otra que esté conectada, con lo ya hecho, y le escribe `texto`. Devuelve
   * el nombre de la que sigue, o nada si no hay otra (`server/ias.ts`).
   */
  relevar?(id: string, caida: { hasta: number; por: string }, texto: string): string | undefined
  /** Si alguna IA conectada puede trabajar ahora: con otra lista, no se espera a la que cayó. */
  hayIa?(): boolean
  /** El guion que ya escribió el hilo, si está (`guion.md` de su carpeta). */
  guion?(id: string): string | undefined
  /** Por dónde se quedó y qué fue lo último que no salió, en una o dos frases. */
  quedo?(id: string): string | undefined
}

export interface OpcionesPiloto {
  dir: string
  cards(): Card[]
  hilos: HilosPiloto
  /** La ruta del video vertical terminado de un hilo, si ya hay. */
  videoDe(card: Card, sesion: string): string | undefined
  /** El ritmo de redes y si hay una red conectada. Sin redes, `undefined`: el automático no enciende. */
  redes?: {
    ritmo(): { ritmo: Ritmo; conectada: boolean }
    /** Mete el video a la cola de redes, en el siguiente hueco del ritmo. Solo lo llama el automático. */
    programar(cardId: string, ruta: string): Promise<void>
    /** Las horas que le funcionan a la cuenta, para que el ritmo de «mejores horas» las prefiera. */
    aprenderHoras?(a: HorasAprendidas): void
    /** Las horas (`HH:MM`) que ya tienen video ese día, lo haya puesto quien lo haya puesto. */
    enElDia?(dia: string): string[]
  }
  /** El aviso antes de pasar de dos videos a la vez (`avisoDeVideos`), si toca. */
  aviso?(nuevos: number): string | undefined
  /** La línea `Imágenes:` de cada video (`lineaImagenes`, `shared/flow.ts`): con qué se hacen sus imágenes. */
  imagenes?(): string
  /** Los últimos videos de su cuenta de TikTok con sus números, y la publicación de un video (su hora y su texto). */
  medir?(): Promise<VideoDeLaCuenta[]>
  publicacion?(ruta: string): { cuando?: string; texto?: string; subido?: number } | undefined
  /** De dónde se lee la competencia en TikTok; sin esto, no se estudia. */
  competencia?: FuentesCompetencia
  /** Abre la ventana donde se entra a la cuenta que solo busca en TikTok (con su QR), nunca la que publica. */
  entrarACompetencia?(): Promise<void>
  /** Cómo dijo el dueño que quiere los videos, en una reunión con su equipo (`server/oficina-memoria.ts`). */
  ordenes?(): string[]
  /** Las cuentas propias, que no son competencia. */
  propias?(): string[]
  /** Segundos sin tocar la computadora (la ventana de JARVIS lo sabe); sin ventana, `undefined`. */
  inactiva?(): Promise<number | undefined>
  /** Si hay internet; sin esto, se da por hecho. */
  hayRed?(): Promise<boolean>
  /** La memoria libre, en bytes (`os.freemem`). */
  memoriaLibre?(): number
  /** Por qué ahora no hay con qué hacer los clips animados (`porQueSinClips`); sin esto, no se mira. */
  sinClips?(clips?: number): Promise<string | undefined>
  /** yt-dlp, para mirar cada día qué cortos se están viendo (`piloto-tendencias.ts`). Sin él, no se mira. */
  youtube?: LeerYoutube
  ahora?: () => number
}

interface Archivo {
  config: ConfigPiloto
  turnos: TurnoPiloto[]
  medido?: number
}

export { elegirRotando } from './piloto-aprende.ts'

/** Los estilos de video (cards con fases). */
const estilosDeVideo = (cards: Card[]) => cards.filter((c) => c.etapas?.some((e) => e.fase))

/** La card de ese id si es un estilo de video; si no, la del explicativo o el primer estilo de video. */
export function cardDelEstilo(cards: Card[], id: string): Card | undefined {
  const videos = estilosDeVideo(cards)
  return videos.find((c) => c.id === id) ?? videos.find((c) => c.id === 'video-explicativo') ?? videos[0]
}

const lista = (titulo: string, xs: string[]) => (xs.length ? `${titulo}:\n${xs.map((x) => `- ${x}`).join('\n')}` : '')

/** Lo que el usuario dejó en la carpeta de material de la marca, para el primer mensaje. */
export interface MaterialPiloto {
  carpeta: string
  archivos: string[]
}

/**
 * El primer mensaje de un video del piloto. `aprendido`: lo que le funciona a la cuenta en TikTok (`piloto-aprende.ts`),
 * si ya se sabe. `material`: la carpeta con las capturas, logos y sonidos de la marca.
 */
export function primerMensaje(
  b: BriefPiloto,
  t: Pick<TurnoPiloto, 'modo' | 'gancho' | 'tema' | 'angulo' | 'aprobar'>,
  aprendido = '',
  imagenes = '',
  material?: MaterialPiloto,
  /** Lo que ya se contó y lo que le funciona a la competencia: van antes de las reglas finales. */
  extra: string[] = [],
  /** El molde de historia de este video (`piloto-angulos.ts`): cambia el encargo entero. */
  historia?: Historia
): string {
  if (historia) return mensajeDeUnaHistoria(b, t, historia, extra)
  const angulo = t.angulo && ANGULOS[t.angulo]
  return [
    `Un video vertical (9:16) del piloto de JARVIS, modo ${t.modo === 'auto' ? 'automático' : 'manual'}. Nadie lo revisa mientras lo haces: decide tú y no preguntes; si algo falta, elige lo más sensato y sigue. ${t.aprobar ? GUION_PRIMERO : 'No termines el turno hasta dejar el video renderizado: si algo se genera de fondo (imágenes, clips), espéralo en este mismo turno.'}`,
    `De qué trata la marca: ${b.marca}`,
    b.publico ? `Le habla a: ${b.publico}` : '',
    'Regla de oro: no vendas de frente. El video explica, emociona o entretiene a quien tiene ese problema; la marca sale sutil, solo al final (una línea o el logo, junto a la llamada a la acción). Nada de precios, promociones ni «contáctanos» en medio.',
    angulo
      ? `Ángulo de este video: ${t.angulo} (${angulo}). El ángulo es cómo se cuenta la historia, no el formato: el formato y los personajes son los que piden tu skill, el dueño y los videos que mejor le funcionan a la cuenta.\nGancho (los primeros 3 segundos y el texto del primer cuadro): escríbelo tú, nuevo, con este ángulo y para este tema, y apúntalo en el «gancho» de su momentos.json.`
      : `Gancho (los primeros 3 segundos y el texto del primer cuadro): ${t.gancho || 'elígelo tú a partir del tema'}`,
    `Tema de este video: ${t.tema || 'elígelo tú de lo que vive esa persona'}`,
    [`Idioma: ${IDIOMAS_PILOTO[b.idioma] ?? b.idioma}.`, b.tono ? `Tono: ${b.tono}.` : '', b.cta ? `Llamada a la acción (al final, suave): ${b.cta}` : ''].filter(Boolean).join(' '),
    lista('Otros temas (no los uses en este video)', b.temas.filter((x) => x !== t.tema)),
    angulo
      ? lista('Ganchos de muestra de la marca (enseñan el tono; no copies ninguno)', muestras(b.ganchos, t.tema))
      : lista('Otros ganchos (no uses estos en este video)', b.ganchos.filter((x) => x !== t.gancho)),
    b.notas ? `Lo que pide el dueño de la marca (manda sobre lo de arriba):\n${b.notas}` : '',
    b.referencias.length
      ? `${lista('Videos de referencia (así quiere que se sientan los suyos)', b.referencias)}\nMíralos como dice tu skill (si no lo dice: bájalos con video-base/scripts/fuente.py, una vez cada uno, y apunta lo que mides) y aprende su gancho, su ritmo, su estructura y cómo cierran. No copies ninguna frase, imagen, personaje ni marca suya.`
      : '',
    material?.archivos.length
      ? `Material de la marca, en ${material.carpeta} (úsalo antes que generar otro: las capturas de la app por dentro, sus logos, sus sonidos):\n${material.archivos.map((x) => `- ${x}`).join('\n')}`
      : '',
    aprendido,
    ...extra,
    'No inventes datos: ningún número, cliente, testimonio o resultado que no venga de aquí. Puedes nombrar otras marcas, compararte con ellas o recomendarlas, con datos verdaderos y su fuente (los de aquí) y sin burlarte. Su logo, solo si el usuario lo dejó en el material de la marca o del producto (marcas/<marca>.png): nunca lo dibujes ni lo bajes de internet.',
    imagenes,
    'Voz: genérala tú; nadie la va a mandar. Usa la que dice tu skill y, si no dice ninguna, una que vaya con el tono (cómo, en video-base/VOZ.md).',
    t.modo === 'auto' ? 'No publiques nada: al terminar el render, JARVIS mete el video a su cola de redes.' : 'No publiques nada: al terminar, el usuario lo revisa y decide si se programa.',
    // Lo que pasó el 16 dic: sin memoria, Flow no entregó los clips, el video salió con cuadros quietos y el agente cerró
    // procesos de Chrome del usuario para liberar memoria.
    'Nunca cierres programas ni procesos que no abriste tú (Chrome, otros navegadores, WSL): son del usuario, aunque falte memoria.',
    'Si tu skill hace el video con clips animados (personajes que se mueven y hablan) y los clips no salen, no lo armes con imágenes quietas: reintenta los clips; si en 60 min siguen sin salir, termina sin video y di por qué (el piloto lo vuelve a intentar).'
  ]
    .filter(Boolean)
    .join('\n\n')
}

type Historia = Pick<ReturnType<typeof elegirHistoria>, 'angulo' | 'sigue' | 'parte'> & { largo?: LargoHistoria }

/**
 * El primer mensaje de una historia. Del brief van solo el público, el tono, el idioma y lo que pide el dueño: con la
 * marca y sus funciones delante, el agente las mete en el guion y vuelve a salir un anuncio.
 */
function mensajeDeUnaHistoria(b: BriefPiloto, t: Pick<TurnoPiloto, 'modo' | 'aprobar'>, h: Historia, extra: string[]): string {
  return [
    `Un video vertical (9:16) del piloto de JARVIS, modo ${t.modo === 'auto' ? 'automático' : 'manual'}. Nadie lo revisa mientras lo haces: decide tú y no preguntes; si algo falta, elige lo más sensato y sigue. ${t.aprobar ? GUION_PRIMERO : 'No termines el turno hasta dejar el video renderizado: si algo se genera de fondo (la voz, el render), espéralo en este mismo turno.'}`,
    mensajeDeHistoria(h.angulo, h.sigue, b.publico, h.parte, h.largo),
    [`Idioma: ${IDIOMAS_PILOTO[b.idioma] ?? b.idioma}.`, b.tono ? `Tono: ${b.tono}.` : ''].filter(Boolean).join(' '),
    b.notas ? `Lo que pide el dueño (vale en todo lo que no convierta la historia en un anuncio):\n${b.notas}` : '',
    `Solo para el cierre (antes no se nombra ni se explica): ${b.marca.split(/(?<=[.!?])\s/)[0]}${b.cta ? ` Lo que se invita a hacer: ${b.cta}` : ''}`,
    ...extra,
    'En momentos.json van `"tipo": "historia"`, `"gancho"` (la primera frase, corta), `"tema"` (de qué trata, en pocas palabras) y `"sigue"` (la pregunta que queda abierta, si queda): con eso el piloto no repite, aprende y sabe cuál continuar.',
    'Ficción y se nota: ninguna cifra de ganancias, ni «así gané…», ni nada que parezca un resultado real de alguien. Marcas, personajes, canciones y juegos de otros, no.',
    'Voz: genérala tú con las voces de JARVIS, como dice tu skill; nadie la va a mandar.',
    t.modo === 'auto' ? 'No publiques nada: al terminar el render, JARVIS mete el video a su cola de redes.' : 'No publiques nada: al terminar, el usuario lo revisa y decide si se programa.',
    'Nunca cierres programas ni procesos que no abriste tú (Chrome, otros navegadores, WSL): son del usuario, aunque falte memoria.'
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** Unos pocos ganchos del brief como muestra del tono, distintos según el tema: todos juntos empujan a repetirlos. */
function muestras(ganchos: string[], semilla: string, n = 5): string[] {
  if (ganchos.length <= n) return ganchos
  let h = 0
  for (const c of semilla) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return Array.from({ length: n }, (_, i) => ganchos[(h + i * 7) % ganchos.length]).filter((x, i, xs) => xs.indexOf(x) === i)
}

/** Las horas del ritmo de hoy que aún dan tiempo de hacer su video. Si hoy no toca, ninguna. */
export function horasPorDelante(r: Ritmo, ahora: number): string[] {
  return horasDelDia(r, fechaRitmo(new Date(ahora)).slice(0, 10), ahora)
}

/** Lo más adelante que el automático prepara videos: las horas del ritmo de las próximas 24 h. */
export const VENTANA = 24 * 3600_000

/** Las horas del ritmo de un día (`AAAA-MM-DD`) que aún dan tiempo de hacer su video y caen en las próximas 24 h. */
export function horasDelDia(r: Ritmo, dia: string, ahora: number): string[] {
  if (!tocaElDia(r, dia)) return []
  const [a, m, d] = dia.split('-').map(Number)
  return horasDelRitmo(r).filter((h) => {
    const [hh, mm] = h.split(':').map(Number)
    const t = new Date(a, m - 1, d, hh, mm).getTime()
    return t >= ahora + ANTELACION && t < ahora + VENTANA
  })
}

export function piloto(o: OpcionesPiloto) {
  const ahora = o.ahora ?? Date.now
  const hoy = () => fechaRitmo(new Date(ahora())).slice(0, 10)
  let ocupado = false
  /** Por qué falló la última vuelta: se enseña en la pantalla Piloto y en su aviso, no solo en el registro. */
  let falla: string | undefined
  /** Lo último que dijo `sinClips`: mientras falte con qué hacer los clips, no empieza ningún video. */
  let faltanClips: string | undefined
  /** Lo mismo para seguir uno ya empezado, que con un clip más avanza. */
  let faltanParaSeguir: string | undefined
  /** Lo que le falta a una novela entera (`CLIPS_NOVELA`); hasta mirar, se cree que falta. */
  let faltanNovela: string | undefined = 'sin mirar'
  mkdirSync(o.dir, { recursive: true })
  const ruta = join(o.dir, 'piloto.json')
  /** Lo que el usuario deja para sus videos: capturas de su app por dentro, logos, sonidos, videos. */
  const carpetaMaterial = join(o.dir, 'material')
  const LEEME = 'LEEME.txt'
  function material(): MaterialPiloto {
    try {
      const archivos = readdirSync(carpetaMaterial, { withFileTypes: true })
        .filter((d) => d.isFile() && d.name !== LEEME && !d.name.startsWith('.'))
        .map((d) => d.name)
        .sort()
        .slice(0, 60)
      return { carpeta: carpetaMaterial, archivos }
    } catch {
      return { carpeta: carpetaMaterial, archivos: [] }
    }
  }
  /** Crea la carpeta con su nota, para abrirla en el explorador. */
  function prepararMaterial(): string {
    mkdirSync(carpetaMaterial, { recursive: true })
    const nota = join(carpetaMaterial, LEEME)
    try {
      readFileSync(nota)
    } catch {
      writeFileSync(nota, 'Deja aquí lo que el piloto debe usar en tus videos: capturas de tu app por dentro (sin datos de tus clientes), tu logo, sonidos y videos tuyos.\nPonles un nombre que diga qué son: panel-ventas.png, crear-ebook.png, sonido-venta.mp3.\n')
    }
    return nota
  }

  function leer(): Archivo {
    try {
      const a = JSON.parse(readFileSync(ruta, 'utf8')) as Partial<Archivo>
      return {
        config: { brief: { ...BRIEF_VACIO, ...a.config?.brief }, auto: { ...CONFIG_POR_DEFECTO.auto, ...a.config?.auto, encendido: a.config?.auto?.encendido === true } },
        turnos: Array.isArray(a.turnos) ? a.turnos : [],
        ...(typeof a.medido === 'number' ? { medido: a.medido } : {})
      }
    } catch {
      return { config: structuredClone(CONFIG_POR_DEFECTO), turnos: [] }
    }
  }
  function escribir(a: Archivo) {
    a.turnos = a.turnos.slice(-TURNOS)
    guardar(ruta, JSON.stringify(a, null, 2) + '\n')
  }
  /** Lo que le funciona a la competencia (`piloto-competencia.ts`), en su archivo aparte. */
  const rutaEstudio = join(o.dir, 'competencia.json')
  function leerEstudio(): EstudioCompetencia | undefined {
    try {
      const e = JSON.parse(readFileSync(rutaEstudio, 'utf8')) as EstudioCompetencia
      // El 23 dic seguían dos videos en portugués de un estudio viejo, y cada video nuevo los recibía de ejemplo.
      return { ...e, videos: enSuIdioma(e.videos, leer().config.brief.idioma) }
    } catch {
      return undefined
    }
  }
  let estudiando = false
  /** Cada `CADA_ESTUDIO` (antes si falló todo), si el brief dice qué buscar o qué cuentas leer. No frena al piloto. */
  async function estudiarCompetencia(forzar = false) {
    const b = leer().config.brief
    if (!o.competencia || estudiando || (!b.busquedas.length && !b.competidores.length)) return
    const antes = leerEstudio()
    const espera = antes?.videos.length ? CADA_ESTUDIO : REINTENTO_ESTUDIO
    if (!forzar && antes && ahora() - antes.t < espera) return
    estudiando = true
    const control = new AbortController()
    const tope = setTimeout(() => control.abort(), 15 * 60_000)
    try {
      const nuevo = await estudiar(b.busquedas, b.competidores, o.competencia, control.signal, ahora(), o.propias?.() ?? [], b.idioma)
      // Si esta vez no se leyó nada, se guarda la falla sin perder lo que ya se sabía.
      guardar(rutaEstudio, JSON.stringify(nuevo.videos.length || !antes ? nuevo : { ...antes, t: nuevo.t, falla: nuevo.falla }, null, 2) + '\n')
    } catch (e) {
      console.error(`Piloto, competencia: ${e instanceof Error ? e.message : e}`)
    } finally {
      clearTimeout(tope)
      await o.competencia.terminar?.().catch(() => {})
      estudiando = false
    }
  }

  /** Lo que la gente está viendo esta semana (`piloto-tendencias.ts`), en su archivo aparte. */
  const rutaTendencias = join(o.dir, 'tendencias.json')
  function leerTendencias(): EstudioTendencias | undefined {
    try {
      return JSON.parse(readFileSync(rutaTendencias, 'utf8')) as EstudioTendencias
    } catch {
      return undefined
    }
  }
  let mirando: Promise<void> | undefined
  /** Una vez al día; `forzar`, ahora. No frena al piloto. */
  function mirar(forzar = false): Promise<void> {
    const antes = leerTendencias()
    if (mirando) return mirando
    if (!o.youtube || (!forzar && !tocaMirar(antes, ahora()))) return Promise.resolve()
    const b = leer().config.brief
    return (mirando = mirarTendencias(o.youtube, b.busquedas, b.idioma, AbortSignal.timeout(10 * 60_000), ahora())
      // Si esta vez no se leyó nada, se guarda la falla sin perder lo que ya se sabía.
      .then((n) => guardar(rutaTendencias, JSON.stringify(n.videos.length || !antes ? n : { ...antes, t: n.t, falla: n.falla }, null, 2) + '\n'))
      .catch((e) => console.error(`Piloto, tendencias: ${e instanceof Error ? e.message : e}`))
      .finally(() => (mirando = undefined)))
  }

  /** Con historias, y con la card que las hace puesta (una JARVIS sin ella sigue como antes). */
  const hayNovela = () => !faltanNovela && !leer().turnos.some((t) => t.cardId === CARD_NOVELA && t.estado === 'haciendo') && o.cards().some((x) => x.id === CARD_NOVELA && !x.bloqueada)
  const conHistorias = (c: ConfigPiloto) => c.auto.historias !== false && o.cards().some((x) => x.id === CARD_HISTORIAS && !x.bloqueada)

  const soloNovelas = (c: ConfigPiloto) => c.auto.soloNovelas === true && conHistorias(c) && o.cards().some((x) => x.id === CARD_NOVELA && !x.bloqueada)

  function cambiarTurno(id: string, cambios: Partial<TurnoPiloto>) {
    const a = leer()
    const t = a.turnos.find((x) => x.id === id)
    if (!t) return
    Object.assign(t, cambios)
    escribir(a)
  }

  /** Crea `n` videos de un modo, cada uno en su hilo. Devuelve los nuevos. */
  /** `dia`: para qué día del ritmo es (el automático también hace los de mañana); el tope cuenta por ese día. */
  function hacer(modo: ModoPiloto, n: number, dia = hoy(), pedido = ''): TurnoPiloto[] {
    const a = leer()
    const b = a.config.brief
    const falta = faltaEnBrief(b)
    if (falta) throw new Error(falta)
    const card = cardDelEstilo(o.cards(), b.cardId)
    if (!card) throw new Error('No hay ningún estilo de video para el piloto.')
    if (card.bloqueada) throw new Error(`«${card.title}» está cerrado: vuelve a apoyar a JARVIS o elige otro estilo.`)
    // El gancho ya no sale de la lista del brief (se repetían los mismos): cada video lleva un ángulo que rota y su
    // agente escribe un gancho nuevo, sin repetir ninguno de los que ya salieron.
    const usadosA = a.turnos.map((t) => t.angulo ?? '')
    const usadosT = a.turnos.map((t) => t.tema)
    const tendencias = leerTendencias()
    const historias = new Map<string, NonNullable<Parameters<typeof primerMensaje>[6]>>()
    const enCurso = [...a.turnos]
    const nuevos = Array.from({ length: n }, (): Omit<TurnoPiloto, 'sesion'> => {
      // Una historia, con el ángulo que toca probar, repetir o seguir; con un tema que tú pediste, el estilo del brief.
      if (!pedido && conHistorias(a.config)) {
        const e = elegirHistoria(enCurso, ahora(), calorDe(tendencias))
        const id = randomBytes(8).toString('hex')
        const suCard = soloNovelas(a.config) ? CARD_NOVELA : cardDeHistoria(hayNovela(), e.parte)
        // La novela dura lo que duran sus clips; el largo se prueba en las que dibuja la computadora.
        const largo = suCard === CARD_HISTORIAS && !e.parte ? elegirLargo(enCurso, ahora()) : undefined
        historias.set(id, { ...e, largo })
        const t = {
          id, modo, fecha: dia, cardId: suCard, ...(largo ? { largo } : {}), gancho: '', angulo: e.angulo.id, tema: '', estado: 'haciendo' as const, creado: ahora(),
          ...(e.parte ? { parte: e.parte.n, sigueA: e.parte.de.id } : {}),
          ...(a.config.auto.aprobarGuion && o.hilos.guion ? { aprobar: 'pide' as const } : {})
        }
        enCurso.push({ ...t, sesion: '' })
        return t
      }
      const angulo = elegirAprendiendo(Object.keys(ANGULOS), usadosA, a.turnos, 'angulo', ahora())
      const tema = pedido || elegirAprendiendo(b.temas, usadosT, a.turnos, 'tema', ahora())
      usadosA.push(angulo)
      usadosT.push(tema)
      return { id: randomBytes(8).toString('hex'), modo, fecha: dia, cardId: card.id, gancho: '', angulo, tema, estado: 'haciendo', creado: ahora(), ...(a.config.auto.aprobarGuion && o.hilos.guion ? { aprobar: 'pide' as const } : {}) }
    })
    const etiqueta = modo === 'auto' ? 'Piloto automático' : 'Piloto'
    const loAprendido = aprendido(a.turnos, ahora())
    const imagenes = o.imagenes?.() ?? ''
    const suyo = material()
    const contado = yaContado(a.turnos)
    const estudio = leerEstudio()
    const ordenes = o.ordenes?.() ?? []
    const pedidas = ordenes.length ? `Lo que el dueño ya le dijo a su equipo (manda sobre lo demás, en lo que toque a este video):\n${ordenes.slice(-20).map((x) => `- ${x}`).join('\n')}` : ''
    const videos = nuevos.map((t, i) => ({
      title: `${etiqueta} · ${t.angulo}${t.parte ? ` · parte ${t.parte}` : ''} · ${t.tema || b.marca}`.slice(0, 80),
      text: historias.has(t.id)
        ? primerMensaje(b, t, '', imagenes, undefined, [pedidas, loQueSeVe(tendencias, a.turnos.length + i), contado, temporadaDeHoy(new Date(ahora()))], historias.get(t.id))
        : primerMensaje(b, t, loAprendido, imagenes, suyo, [pedidas, contado, temporadaDeHoy(new Date(ahora())), loQueFunciona(estudio, a.turnos.length + i)])
    }))
    // Cada uno en el hilo de su estilo: una historia y un video del brief no son la misma card.
    const cards = o.cards()
    const ids: string[] = []
    for (const cardId of new Set(nuevos.map((t) => t.cardId))) {
      const suyos = nuevos.flatMap((t, i) => (t.cardId === cardId ? [i] : []))
      o.hilos.crear({ card: cards.find((c) => c.id === cardId) ?? card, videos: suyos.map((i) => videos[i]) }).forEach((id, k) => (ids[suyos[k]] = id))
    }
    const hechos = nuevos.map((t, i) => ({ ...t, sesion: ids[i] }))
    a.turnos.push(...hechos)
    escribir(a)
    return hechos
  }

  /** Manual: `n` videos ahora (`tema`: del que pediste). Quedan por revisar al terminar; nada se programa. */
  function manual(n: number, tema = ''): TurnoPiloto[] {
    if (!Number.isInteger(n) || n < 1 || n > MANUAL_MAX) throw new Error(`De 1 a ${MANUAL_MAX} videos.`)
    return hacer('manual', n, hoy(), tema.trim())
  }

  /** Tu respuesta al guion de un video: con `si`, lo hace entero; con `cambio`, lo corrige y te lo vuelve a enseñar. */
  function guion(id: string, r: { si: boolean; cambio?: string }) {
    const t = leer().turnos.find((x) => x.id === id)
    if (!t || t.estado !== 'haciendo' || t.aprobar !== 'espera') throw new Error('Ese guion ya no espera respuesta.')
    const texto = r.si ? GUION_SI : `El dueño quiere un cambio en el guion: «${r.cambio}». Corrige el guion.md (y el momentos.json) y termina el turno otra vez ahí, para que lo lea.`
    if (!o.hilos.seguir?.(t.sesion, texto)) throw new Error('No se pudo avisar al agente de ese video. Ábrelo y escríbele.')
    cambiarTurno(id, { aprobar: r.si ? 'si' : 'pide', guionDesde: undefined })
  }

  /** Sigue un video que se quedó a medias, en su mismo hilo. `dia`: para qué día cuenta ahora. */
  function retomar(id: string, dia = hoy()) {
    const t = leer().turnos.find((x) => x.id === id)
    if (!t || !sinVideo(t)) throw new Error('Ese video no está a medias.')
    if (!o.hilos.estado(t.sesion)) throw new Error('Su hilo ya no existe: pide otro video.')
    if (!o.hilos.seguir?.(t.sesion, A_MEDIAS)) throw new Error('No se pudo escribir a su hilo. Ábrelo y dile que siga.')
    cambiarTurno(id, { estado: 'haciendo', fecha: dia, retomado: ahora(), seguidas: 0, relevos: 0, error: undefined, limite: undefined, sinSesion: undefined })
  }
  /** El último del automático que se quedó a medias con su guion escrito, si aún vale la pena y no se retomó ya. */
  const aMedias = (turnos: TurnoPiloto[]) =>
    turnos.findLast((t) => t.modo === 'auto' && sinVideo(t) && !t.retomado && ahora() - t.creado < RETOMABLE && !!o.hilos.seguir && !!o.hilos.estado(t.sesion) && !!o.hilos.guion?.(t.sesion))

  /** Por qué el automático no puede encenderse ahora (vacío si puede). */
  function noEnciende(c: ConfigPiloto): string | undefined {
    if (!o.redes) return 'Esta versión no publica en redes.'
    if (!o.redes.ritmo().conectada) return 'Conecta una red en Redes → Cuentas antes de encender el automático: no tendría dónde publicar.'
    return faltaEnBrief(c.brief)
  }

  /** Por qué no empezó un video en la última vuelta (para el panel); vacío si no esperaba nada. */
  let espera: string | undefined
  const hora = (t: number) => new Date(t).toTimeString().slice(0, 5)
  const minutos = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number)
    return h * 60 + m
  }
  /** Si ahora cae en el horario elegido (puede pasar la medianoche: de 23:00 a 07:00). */
  function enHorario(h?: { desde: string; hasta: string }): boolean {
    if (!h) return false
    const d = new Date(ahora())
    const ya = d.getHours() * 60 + d.getMinutes()
    const [desde, hasta] = [minutos(h.desde), minutos(h.hasta)]
    return desde <= hasta ? ya >= desde && ya < hasta : ya >= desde || ya < hasta
  }

  /**
   * Automático: los videos que faltan hoy, si está encendido, de uno en uno. Devuelve cuántos pidió y, si ninguno, por qué.
   * `inactiva`: segundos sin tocar la computadora, si se sabe.
   */
  function automatico(inactiva?: number): { hechos: number; motivo?: string } {
    const r = automaticoSinAnotar(inactiva)
    espera = r.hechos ? undefined : r.motivo
    return r
  }
  function automaticoSinAnotar(inactiva?: number): { hechos: number; motivo?: string } {
    const a = leer()
    const c = a.config
    if (!c.auto.encendido) return { hechos: 0, motivo: 'apagado' }
    const no = noEnciende(c)
    if (no) return { hechos: 0, motivo: no }
    if ((c.auto.pausaHasta ?? 0) > ahora()) return { hechos: 0, motivo: `Pausado hasta las ${hora(c.auto.pausaHasta!)}.` }
    // Las historias se dibujan aquí mismo: sin créditos para clips, el día igual tiene sus videos.
    if (faltanClips && !conHistorias(c)) return { hechos: 0, motivo: faltanClips }
    // Uno que aún trabaja (de hoy o de antes) frena los siguientes: si los hilos no acaban, no se apilan.
    // La novela pasa casi todo su tiempo esperando a Google (lleno, puede ser más de una hora) sin usar la computadora: con
    // ella en marcha cabe además una de las que se dibujan aquí.
    const trabajan = a.turnos.filter((t) => t.modo === 'auto' && t.estado === 'haciendo' && o.hilos.estado(t.sesion)?.trabajando)
    if (trabajan.length > 1 || trabajan.some((t) => t.cardId !== CARD_NOVELA) || (trabajan.length && (!conHistorias(c) || soloNovelas(c)))) return { hechos: 0, motivo: 'trabajando' }
    const ritmo = o.redes!.ritmo().ritmo
    // La cuenta del agente llegó a su límite: nada hasta que vuelva, y esos turnos no cuentan como fallos.
    const vuelve = Math.max(0, ...a.turnos.map((t) => t.limite ?? 0))
    // Con otra IA conectada no se espera a la que cayó: el video siguiente nace en ella.
    const hayOtra = o.hilos.hayIa?.() === true
    if (vuelve > ahora() && !hayOtra) return { hechos: 0, motivo: `La cuenta del agente llegó a su límite de uso: vuelve a las ${hora(vuelve)}.` }
    // Sin sesión, nada sirve hasta que el usuario la conecte: se avisa y se prueba una vez por hora.
    const ultimo = a.turnos.filter((t) => t.modo === 'auto').sort((x, y) => y.creado - x.creado)[0]
    if (ultimo?.sinSesion && !hayOtra && ahora() - ultimo.creado < PROBAR_SESION) return { hechos: 0, motivo: ultimo.error ?? SIN_SESION }
    const porLimite = (t: TurnoPiloto) => t.limite !== undefined || !!t.sinSesion || SIN_RED.test(t.error ?? '') || !!caidaDe(t.error ?? '') || !!finDelLimite(o.hilos.estado(t.sesion)?.error ?? '', ahora())
    const delDia = (dia: string) => a.turnos.filter((t) => t.modo === 'auto' && t.fecha === dia)
    // Primero los de hoy; con hoy al día, los de mañana que ya caen en las próximas 24 h.
    for (const dia of [hoy(), fechaRitmo(new Date(ahora() + 86_400_000)).slice(0, 10)]) {
      const fallos = delDia(dia).filter((t) => sinVideo(t) && !porLimite(t))
      if (fallos.length >= FALLOS_DIA || fallos.some((t) => ahora() - t.creado < ESPERA_TRAS_FALLO)) continue
      const hay = delDiaHay(dia)
      const horas = horasDelDia(ritmo, dia, ahora()).filter((h) => !hay.horas.includes(h)).slice(hay.haciendo)
      if (Math.min(c.auto.tope - hay.hechos, horas.length) <= 0) continue
      // De uno en uno: el siguiente empieza cuando este acaba, y la computadora no hace dos videos a la vez.
      const [y, m, d] = dia.split('-').map(Number)
      const [hh, mm] = horas[0].split(':').map(Number)
      const urgente = new Date(y, m - 1, d, hh, mm).getTime() - ahora() < URGENTE
      // Con la computadora sin usar (o la hora encima) basta menos memoria: el render se ajusta a la que hay, y nadie
      // nota que va lento. Mientras la usas, la que pediste.
      const libre = (o.memoriaLibre ?? freemem)() / 1024 ** 3
      const sinUsar = inactiva !== undefined && inactiva >= INACTIVA_MIN * 60
      const minimo = urgente || sinUsar ? Math.min(c.auto.memoriaMin, MEMORIA_SIN_USAR) : c.auto.memoriaMin
      // Un cuarto de giga no cambia nada: con 3,96 libres y 4 pedidos se quedaba esperando todo el día.
      if (libre < minimo - 0.25) return { hechos: 0, motivo: `Esperando memoria: hay ${libre.toFixed(1)} GB libres y empieza con ${minimo} GB. Cierra programas que no uses.` }
      if (c.auto.soloInactiva && !urgente && !enHorario(c.auto.horario) && inactiva !== undefined && inactiva < INACTIVA_MIN * 60)
        return { hechos: 0, motivo: `Esperando a que dejes la computadora ${INACTIVA_MIN} min${c.auto.horario ? ` o a tu horario (${c.auto.horario.desde} a ${c.auto.horario.hasta})` : ''}. El de las ${horas[0]} empieza a más tardar a las ${hora(new Date(y, m - 1, d, hh, mm).getTime() - URGENTE)}.` }
      const pendiente = aMedias(a.turnos)
      if (pendiente) return retomar(pendiente.id, dia), { hechos: 1 }
      if (soloNovelas(c) && !hayNovela()) return { hechos: 0, motivo: `Solo novelas: ${faltanNovela ?? 'ya hay una haciéndose.'}` }
      return { hechos: hacer('auto', 1, dia).length }
    }
    return { hechos: 0, motivo: delDiaHay(hoy()).hechos >= c.auto.tope ? 'tope' : 'sin_horas' }
  }

  /** Lo que ya terminó: el del manual queda por revisar; el del automático entra a la cola, si sigue encendido. */
  async function entregar() {
    for (const t of leer().turnos)
      if (t.modo === 'auto' && t.estado === 'error' && t.ruta && SIN_COLA.test(t.error ?? '') && (t.colas ?? 0) < COLAS && ahora() - t.creado < RETOMABLE && ahora() - (t.colaDesde ?? 0) >= ENTRE_COLAS)
        cambiarTurno(t.id, { estado: o.publicacion?.(t.ruta) ? 'programado' : 'haciendo', error: undefined })
    for (const t of leer().turnos.filter((x) => x.estado === 'haciendo')) {
      const h = o.hilos.estado(t.sesion)
      if (!h) {
        cambiarTurno(t.id, { estado: 'error', error: 'El hilo ya no existe.' })
        continue
      }
      if (h.trabajando) continue
      const card = o.cards().find((c) => c.id === t.cardId)
      const video = card && o.videoDe(card, t.sesion)
      // El guion ya está y espera tu sí; sin respuesta a tiempo, sigue solo.
      if (!video && t.aprobar === 'espera') {
        if (ahora() - (t.guionDesde ?? 0) >= ESPERA_APROBAR) try { guion(t.id, { si: true }) } catch { /* se intenta en la siguiente vuelta */ }
        continue
      }
      if (!video && t.aprobar === 'pide' && !caidaDe(h.error ?? '') && o.hilos.guion?.(t.sesion)) {
        cambiarTurno(t.id, { aprobar: 'espera', guionDesde: ahora() })
        continue
      }
      if (!video) {
        if (SIN_RED.test(h.error ?? '') && (ahora() - h.t <= ESPERA_SEGUIR || o.hilos.seguir?.(t.sesion, SIGUE))) continue
        const caida = caidaDe(h.error ?? '')
        const limite = finDelLimite(h.error ?? '', ahora())
        const faltanSuyos = t.cardId === CARD_HISTORIAS ? undefined : faltanParaSeguir
        // La IA del hilo no puede: lo sigue otra que esté conectada, desde donde se quedó, sin perder lo ya hecho.
        // Sin con qué hacer los clips no se releva: la otra IA tampoco podría, y ese turno se gastaría.
        if (caida && faltanSuyos && o.hilos.hayIa?.()) continue
        const sigue = caida && (t.relevos ?? 0) < RELEVOS ? o.hilos.relevar?.(t.sesion, { hasta: limite ?? ahora() + PROBAR_SESION, por: caida }, SIGUE) : undefined
        if (sigue) cambiarTurno(t.id, { relevos: (t.relevos ?? 0) + 1, ia: sigue })
        else if (caida === 'pago') cambiarTurno(t.id, { estado: 'error', sinSesion: true, error: SIN_PAGO })
        else if (caida === 'sesion') cambiarTurno(t.id, { estado: 'error', sinSesion: true, error: SIN_SESION })
        else if (limite) cambiarTurno(t.id, { estado: 'error', limite, error: `La cuenta del agente llegó a su límite de uso. JARVIS lo vuelve a intentar a las ${new Date(limite).toTimeString().slice(0, 5)}.` })
        // Sin con qué hacer los clips, pedirle que siga solo gasta (el 21 dic, «sigue» volvió a pedir clips sin crédito):
        // el hilo espera con su guion y lo ya hecho, y sigue en cuanto haya.
        // Lo que esperó no cuenta: al volver a haber se le pide seguir (el 23 dic el video de Navidad se dio por perdido).
        else if (faltanSuyos) {
          if (t.seguidas) cambiarTurno(t.id, { seguidas: 0 })
          continue
        }
        else if ((t.seguidas ?? 0) < SEGUIR && ahora() - h.t > ESPERA_SEGUIR && o.hilos.seguir?.(t.sesion, SIGUE)) cambiarTurno(t.id, { seguidas: (t.seguidas ?? 0) + 1 })
        else if (ahora() - h.t > SIN_VIDEO) cambiarTurno(t.id, { estado: 'error', error: `Se quedó sin terminar${h.error ? `: ${h.error.slice(0, 200)}` : ''}. ${o.hilos.quedo?.(t.sesion) ?? 'Ábrelo para ver qué pasó.'}` })
        continue
      }
      const datos = datosDelVideo(video)
      if (Object.keys(datos).length) cambiarTurno(t.id, datos)
      // Apagado a medio camino: lo que acabe ya no se publica solo.
      if (t.modo !== 'auto' || !leer().config.auto.encendido || !o.redes) {
        cambiarTurno(t.id, { estado: 'por_revisar', ruta: video })
        continue
      }
      try {
        await o.redes.programar(t.cardId, video)
        cambiarTurno(t.id, { estado: 'programado', ruta: video, error: undefined })
      } catch (e) {
        if (e instanceof VideoQuieto) {
          // Sin con qué hacer los clips, espera a que haya. Si ni pidiéndoselo queda animado, cuenta como que no salió video y se hace otro.
          if (t.cardId !== CARD_HISTORIAS && faltanParaSeguir) continue
          if ((t.quietas ?? 0) < SEGUIR && o.hilos.seguir?.(t.sesion, CON_MOVIMIENTO)) cambiarTurno(t.id, { quietas: (t.quietas ?? 0) + 1 })
          else cambiarTurno(t.id, { estado: 'error', error: e.message })
          continue
        }
        const colas = (t.colas ?? 0) + 1
        const luego = colas < COLAS ? `Lo vuelvo a intentar en ${ENTRE_COLAS / 60_000} minutos.` : 'Prográmalo desde Publicaciones.'
        cambiarTurno(t.id, { estado: 'error', ruta: video, colas, colaDesde: ahora(), error: `No entró a la cola: ${(e instanceof Error ? e.message : String(e)).replace(/\.$/, '')}. ${luego}` })
      }
    }
  }

  /** Un video hecho a mano que ya pusiste en la cola deja de esperarte, y sus vistas también enseñan. */
  function ponerAlDia() {
    if (!o.publicacion) return
    for (const t of leer().turnos) if (t.estado === 'por_revisar' && t.ruta && o.publicacion(t.ruta)) cambiarTurno(t.id, { estado: 'programado' })
  }

  /** Los videos de ese día: los que ya tienen hora en la red (también los que pusiste tú) y los que se están haciendo. */
  function delDiaHay(dia: string): { horas: string[]; haciendo: number; hechos: number } {
    const suyos = leer().turnos.filter((t) => t.modo === 'auto' && t.fecha === dia && !sinVideo(t))
    const horas = o.redes?.enElDia?.(dia)
    if (!horas) return { horas: [], haciendo: 0, hechos: suyos.length }
    const haciendo = suyos.filter((t) => t.estado === 'haciendo').length
    return { horas, haciendo, hechos: horas.length + haciendo }
  }

  /** Lee cómo les va en TikTok a sus videos publicados y lo apunta en cada turno. No para nada si falla. */
  let fallaMedir: string | undefined
  async function medir() {
    if (!o.medir || !o.publicacion) return
    try {
      const videos = await o.medir()
      const a = leer()
      const pares = emparejar(a.turnos, o.publicacion, videos)
      for (const t of a.turnos) {
        const v = pares.get(t.id)
        // El id dice cuándo se subió; uno programado sale después, y sus vistas se cuentan desde ahí.
        const sale = new Date(o.publicacion(t.ruta ?? '')?.cuando?.replace(' ', 'T') ?? NaN).getTime() || 0
        if (v) t.metricas = { url: v.url, vistas: v.vistas, likes: v.likes, comentarios: v.comentarios, compartidos: v.compartidos, guardados: v.guardados, publicado: Math.max(v.t, sale) || undefined, leido: ahora() }
      }
      a.medido = ahora()
      escribir(a)
      fallaMedir = undefined
      const horas = horasQueFuncionan(a.turnos, ahora())
      if (horas) o.redes?.aprenderHoras?.(horas)
    } catch (e) {
      // Se vuelve a probar en la siguiente vuelta larga, no en cada una.
      const a = leer()
      a.medido = ahora()
      escribir(a)
      fallaMedir = e instanceof Error ? e.message : String(e)
    }
  }

  /** Cada vuelta: entrega lo terminado y, si el automático está encendido, pide lo que falte hoy; cada tanto, mide. */
  async function revisar() {
    if (ocupado) return
    ocupado = true
    try {
      if ((await o.hayRed?.()) === false) {
        espera = 'Sin internet: sigo en cuanto vuelva.'
        return
      }
      // Antes de entregar: decide si un hilo a medias puede seguir. Sin nada para un clip, tampoco hay para un video.
      faltanParaSeguir = await o.sinClips?.(1).catch(() => undefined)
      faltanClips = faltanParaSeguir ?? (await o.sinClips?.().catch(() => undefined))
      faltanNovela = faltanClips ?? (o.sinClips ? await o.sinClips(CLIPS_NOVELA).catch(() => 'no se pudo mirar') : 'sin clips')
      await entregar()
      ponerAlDia()
      if (o.medir && ahora() - (leer().medido ?? 0) >= CADA_MEDIR && leer().turnos.some((t) => t.estado === 'programado')) await medir()
      void estudiarCompetencia()
      if (leer().config.auto.encendido && conHistorias(leer().config)) void mirar()
      automatico(await o.inactiva?.())
      falla = undefined
    } catch (e) {
      falla = e instanceof Error ? e.message : String(e)
      console.error(`Piloto: ${falla}`)
    } finally {
      ocupado = false
    }
  }

  function vista(): VistaPiloto {
    const a = leer()
    const r = o.redes?.ritmo()
    return {
      config: a.config,
      falla,
      ultimos: a.turnos.slice(-20).reverse(),
      estilos: estilosDeVideo(o.cards()).map((c) => ({ id: c.id, title: c.title })),
      material: material(),
      hoy: {
        hechos: delDiaHay(hoy()).hechos,
        // Solo las que aún dan tiempo de hacer su video: las que ya pasaron no le sirven al automático.
        horas: r ? horasPorDelante(r.ritmo, ahora()) : [],
        conectada: !!r?.conectada
      },
      ...(a.medido ? { medido: a.medido } : {}),
      ...(() => {
        const f = freno(a.turnos, ahora())
        return f ? { freno: f } : {}
      })(),
      ...(espera && a.config.auto.encendido ? { espera } : {}),
      ...(conHistorias(a.config) ? { angulos: comoVan(a.turnos, ahora(), calorDe(leerTendencias())), normal: normalDeLaCuenta(a.turnos, ahora()) } : {}),
      ...(() => {
        const e = leerTendencias()
        return e && conHistorias(a.config) ? { tendencias: { t: e.t, videos: e.videos.slice(0, 12), ...(e.falla ? { falla: e.falla } : {}) } } : {}
      })(),
      ...(() => {
        const e = leerEstudio()
        return e ? { competencia: { t: e.t, videos: e.videos.length, ...(e.falla ? { falla: e.falla } : {}), estudiando } } : {}
      })(),
      ...(fallaMedir ? { fallaMedir } : {})
    }
  }

  /** Guarda el brief (solo lo que viene). */
  function brief(cambios: Partial<BriefPiloto>): VistaPiloto {
    const a = leer()
    const b = a.config.brief
    const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
    const lineas = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(texto).filter(Boolean))] : [])
    for (const k of ['marca', 'publico', 'cta', 'tono', 'cardId', 'notas'] as const) if (k in cambios) b[k] = texto(cambios[k])
    for (const k of ['temas', 'ganchos', 'busquedas'] as const) if (k in cambios) b[k] = lineas(cambios[k])
    if ('competidores' in cambios) {
      const cuentas = lineas(cambios.competidores).map((x) => x.replace(/^https?:\/\/(www\.)?tiktok\.com\//, '').split(/[/?]/)[0])
      const mala = cuentas.find((x) => !/^@?[\w.]{2,24}$/.test(x))
      if (mala) throw new Error(`«${mala.slice(0, 40)}» no es una cuenta de TikTok: escribe @usuario, una por línea.`)
      b.competidores = [...new Set(cuentas.map((x) => `@${x.replace(/^@/, '')}`))]
    }
    if ('referencias' in cambios) {
      const enlaces = lineas(cambios.referencias)
      const malo = enlaces.find((x) => !/^https?:\/\/\S+$/.test(x))
      if (malo) throw new Error(`«${malo.slice(0, 60)}» no es un enlace: pega la dirección del video, una por línea.`)
      if (enlaces.length > REFERENCIAS_MAX) throw new Error(`Hasta ${REFERENCIAS_MAX} videos de referencia.`)
      b.referencias = enlaces
    }
    if (cambios.idioma !== undefined) {
      if (!(cambios.idioma in IDIOMAS_PILOTO)) throw new Error('Ese idioma no está.')
      b.idioma = cambios.idioma
    }
    if (a.config.auto.encendido && faltaEnBrief(b)) throw new Error('Con el automático encendido, la marca no puede quedar vacía. Apágalo primero.')
    escribir(a)
    if ('busquedas' in cambios || 'competidores' in cambios) void estudiarCompetencia(true)
    return vista()
  }

  /**
   * Enciende o apaga el automático, o cambia su tope. Encenderlo pide `acepto`: que se dijo que sí al aviso de que gasta
   * tokens y créditos sin que nadie mire y publica solo. Apagarlo no pide nada.
   */
  function auto(cambios: { encendido?: boolean; tope?: number; acepto?: boolean; soloInactiva?: boolean; horario?: { desde: string; hasta: string } | null; memoriaMin?: number; pausar?: number; aprobarGuion?: boolean; historias?: boolean; soloNovelas?: boolean }): VistaPiloto {
    const a = leer()
    const c = a.config
    if (cambios.historias !== undefined) c.auto.historias = cambios.historias === true
    if (cambios.soloNovelas !== undefined) c.auto.soloNovelas = cambios.soloNovelas === true
    if (cambios.aprobarGuion !== undefined) c.auto.aprobarGuion = cambios.aprobarGuion === true
    if (cambios.soloInactiva !== undefined) c.auto.soloInactiva = cambios.soloInactiva === true
    if (cambios.horario !== undefined) {
      const h = cambios.horario
      if (h && !(/^\d{2}:\d{2}$/.test(h.desde) && /^\d{2}:\d{2}$/.test(h.hasta) && h.desde !== h.hasta)) throw new Error('El horario va de una hora a otra distinta, como 23:00 a 07:00.')
      c.auto.horario = h ? { desde: h.desde, hasta: h.hasta } : undefined
    }
    if (cambios.memoriaMin !== undefined) {
      if (!(cambios.memoriaMin >= 0 && cambios.memoriaMin <= 32)) throw new Error('La memoria mínima va de 0 a 32 GB.')
      c.auto.memoriaMin = cambios.memoriaMin
    }
    // Pausar unos minutos, o reanudar con 0.
    if (cambios.pausar !== undefined) c.auto.pausaHasta = cambios.pausar > 0 ? ahora() + Math.min(cambios.pausar, 24 * 60) * 60_000 : undefined
    if (cambios.tope !== undefined) {
      if (!Number.isInteger(cambios.tope) || cambios.tope < 1 || cambios.tope > TOPE_MAX) throw new Error(`El tope va de 1 a ${TOPE_MAX} videos al día.`)
      c.auto.tope = cambios.tope
    }
    if (cambios.encendido === true && !c.auto.encendido) {
      if (cambios.acepto !== true) throw new Error('Para encender el automático hay que aceptar que gasta y publica solo.')
      const no = noEnciende(c)
      if (no) throw new Error(no)
      c.auto.encendido = true
    }
    if (cambios.encendido === false) c.auto.encendido = false
    escribir(a)
    return vista()
  }

  /** Quita un video de la lista (no el hilo ni el archivo). Uno que se hace no se quita. */
  function descartar(id: string): VistaPiloto {
    const a = leer()
    if (a.turnos.find((x) => x.id === id)?.estado === 'haciendo') throw new Error('Ese video aún se está haciendo.')
    a.turnos = a.turnos.filter((x) => x.id !== id)
    escribir(a)
    return vista()
  }

  let reloj: NodeJS.Timeout | undefined
  let primera: NodeJS.Timeout | undefined
  /** Empieza a mirar: al minuto de arrancar y cada `CADA`. */
  function arrancar() {
    if (reloj) return
    primera = setTimeout(() => void revisar(), 60_000)
    primera.unref()
    reloj = setInterval(() => void revisar(), CADA)
    reloj.unref()
  }
  /** Deja de mirar (al quitar su cuenta de redes). */
  function parar() {
    clearTimeout(primera)
    clearInterval(reloj)
    reloj = undefined
  }
  /** Los videos que hizo este piloto: son de su cuenta de redes, y las demás no los ofrecen. */
  const rutas = () => leer().turnos.flatMap((t) => (t.ruta ? [t.ruta] : []))

  /** Las rutas `/api/piloto…`. Devuelve si atendió la petición. */
  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    if (!path.startsWith('/api/piloto')) return false
    const post = req.method === 'POST'
    try {
      if (path === '/api/piloto' && !post) return json(res, 200, vista())
      // Lo que la barra lateral enseña siempre: si el automático está encendido.
      if (path === '/api/piloto/encendido' && !post) return json(res, 200, { encendido: leer().config.auto.encendido, falla })
      if (!post) return false
      const datos = await cuerpo<Record<string, unknown>>(req)
      if (path === '/api/piloto/brief') return json(res, 200, brief(datos as Partial<BriefPiloto>))
      if (path === '/api/piloto/auto') {
        const v = auto(datos)
        // Recién encendido, no espera 10 minutos para empezar.
        if (datos.encendido === true) void revisar()
        return json(res, 200, v)
      }
      if (path === '/api/piloto/retomar') return retomar(String(datos.id)), json(res, 200, vista())
      if (path === '/api/piloto/descartar') return json(res, 200, descartar(String(datos.id)))
      // La carpeta de material, lista para abrirla: devuelve su nota, que el explorador señala.
      if (path === '/api/piloto/material') return json(res, 200, { ruta: prepararMaterial() })
      if (path === '/api/piloto/competencia') {
        void estudiarCompetencia(true)
        return json(res, 200, vista())
      }
      if (path === '/api/piloto/tendencias') {
        await mirar(true)
        return json(res, 200, vista())
      }
      if (path === '/api/piloto/entrar-tiktok') {
        if (!o.entrarACompetencia) throw new Error('Esta versión no busca en TikTok.')
        await o.entrarACompetencia()
        return json(res, 200, vista())
      }
      if (path === '/api/piloto/manual') {
        const n = Number(datos.n)
        const aviso = datos.masDeDos ? undefined : o.aviso?.(n)
        if (aviso) return json(res, 409, { confirmar: true, error: aviso })
        manual(n)
        return json(res, 200, vista())
      }
    } catch (e) {
      return json(res, 400, { error: e instanceof Error ? e.message : String(e) })
    }
    return false
  }

  return { revisar, entregar, automatico, manual, guion, retomar, estudio: leerEstudio, vista, brief, auto, descartar, arrancar, parar, rutas, api, leer, medir, estudiarCompetencia, mirar }
}

export type Piloto = ReturnType<typeof piloto>
