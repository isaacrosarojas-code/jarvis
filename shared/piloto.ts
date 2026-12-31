/**
 * El piloto (`server/piloto.ts`, Redes → Piloto): lo que comparten el servidor y la interfaz. Un brief de la marca y dos
 * modos aparte. El manual hace los videos que pidas al pulsar y los deja por revisar; el automático, apagado por
 * defecto, los hace solo cada día y los programa solo en la cola de redes.
 */

export const IDIOMAS_PILOTO = { es: 'español', en: 'inglés', pt: 'portugués', fr: 'francés' } as const
export type IdiomaPiloto = keyof typeof IDIOMAS_PILOTO

/** Lo que el agente sabe de la marca. Lo usan los dos modos. */
export interface BriefPiloto {
  /** De qué trata la marca. */
  marca: string
  /** A quién le habla. */
  publico: string
  /** Dolores o temas; rotan de un video a otro. */
  temas: string[]
  /** Ganchos de muestra: enseñan el tono, y el agente escribe uno nuevo para cada video. */
  ganchos: string[]
  /** Lo que se busca en TikTok para ver qué le funciona a la competencia (`server/piloto-competencia.ts`). */
  busquedas: string[]
  /** Cuentas de TikTok de la competencia, `@usuario`, para leer sus videos con más vistas. */
  competidores: string[]
  /** Llamada a la acción, suave y al final. */
  cta: string
  idioma: IdiomaPiloto
  tono: string
  /** El estilo de video (el id de su card); vacío, el explicativo. */
  cardId: string
  /** Todo lo demás que el agente deba saber: lo que hace el producto, lo que sí y lo que no se dice, cómo debe verse. */
  notas: string
  /** Enlaces de videos parecidos a lo que se quiere (TikTok, Reels, Shorts): se miden y se describen, nunca se copian. */
  referencias: string[]
}

/** El automático: apagado hasta que lo enciendes a propósito. */
export interface AutoPiloto {
  encendido: boolean
  /** Cuántos videos hace como mucho en un día. */
  tope: number
  /**
   * Empieza un video solo con la computadora sin tocar `INACTIVA_MIN` minutos o dentro de `horario`, salvo que su hora de
   * publicar ya esté cerca (`URGENTE`): así no la traba mientras la usas, y los videos del día igual salen.
   */
  soloInactiva: boolean
  /** Las horas en que puede trabajar aunque uses la computadora, `HH:MM`. */
  horario?: { desde: string; hasta: string }
  /** No empieza un video con menos memoria libre que esta, en GB. */
  memoriaMin: number
  /**
   * El agente escribe el guion y espera tu sí en «Mi equipo» antes de hacer las imágenes y los clips. Sin respuesta, sigue
   * solo a las 2 h (`ESPERA_APROBAR` de `shared/oficina.ts`).
   */
  aprobarGuion?: boolean
  /** Pausado a mano hasta esta hora (ms). */
  pausaHasta?: number
  /**
   * «Historias para crecer» (de serie): el automático prueba historias que presentan la app solo al final, mide cuál se ve,
   * repite la que gana y suelta la que no (`server/piloto-angulos.ts`). Con `false`, todos los videos van en el estilo del brief.
   */
  historias?: boolean
  /** De las historias, solo las novelas animadas: con Gemini sin uso se espera, en vez de dibujar una del pueblo. */
  soloNovelas?: boolean
}

/** Minutos sin tocar la computadora para que el piloto empiece un video. */
export const INACTIVA_MIN = 10
/** Con su hora de publicar a menos de esto, el video se empieza aunque uses la computadora. */
export const URGENTE = 3 * 3600_000

export interface ConfigPiloto {
  brief: BriefPiloto
  auto: AutoPiloto
}

export const TOPE_MAX = 12
/** `corta`: de 15 a 20 segundos, como la que abrió la tendencia. `media`: de 27 a 39. */
export type LargoHistoria = 'corta' | 'media'
/** Cuántos pide el manual de una vez, como mucho. */
export const MANUAL_MAX = 6

export const BRIEF_VACIO: BriefPiloto = { marca: '', publico: '', temas: [], ganchos: [], busquedas: [], competidores: [], cta: '', idioma: 'es', tono: '', cardId: '', notas: '', referencias: [] }
/** Cuántos videos de referencia se guardan: cada uno se baja y se mira una vez. */
export const REFERENCIAS_MAX = 12
export const CONFIG_POR_DEFECTO: ConfigPiloto = { brief: BRIEF_VACIO, auto: { encendido: false, tope: 1, soloInactiva: true, memoriaMin: 4 } }

export type ModoPiloto = 'manual' | 'auto'
/** `haciendo`: su hilo trabaja o espera turno. `por_revisar`: del manual, terminado. `programado`: del automático, en la cola. */
export type EstadoTurno = 'haciendo' | 'por_revisar' | 'programado' | 'error'

/** Cómo le va en TikTok a un video del piloto, leído de la cuenta (`server/piloto-aprende.ts`). */
export interface MetricasTurno {
  url: string
  vistas: number
  likes: number
  comentarios: number
  compartidos: number
  guardados: number
  /** Cuándo salió en TikTok y cuándo se leyó (ms). */
  publicado?: number
  leido: number
}

/** Un ángulo de historia y cómo le va en la cuenta (`server/piloto-angulos.ts`). */
export interface AnguloEnPrueba {
  nombre: string
  /** `nuevo`: falta probarlo. `probando`: tiene videos y falta medirlos. `gana`: se repite. `descansa`: no funcionó. */
  estado: 'nuevo' | 'probando' | 'gana' | 'descansa'
  videos: number
  /** Los que ya llevan 12 h publicados, y sus vistas de media. */
  medidos: number
  media: number
  mejor?: { vistas: number; url: string; gancho: string; ruta?: string }
  /** Cuánto se está viendo afuera esta semana, de 0 a 1. */
  calor?: number
  /** Lo que se midió de este molde fuera de la cuenta. */
  visto?: string
}

/** Un corto de los más vistos de la semana (`server/piloto-tendencias.ts`). */
export interface TendenciaVista {
  titulo: string
  canal: string
  vistas: number
  segundos?: number
  url: string
  /** La búsqueda de la que salió. */
  de: string
}

/** Un video del piloto: de qué modo es, su hilo y cómo acabó. */
export interface TurnoPiloto {
  id: string
  modo: ModoPiloto
  /** El día en que se pidió, `AAAA-MM-DD` en la hora de esta computadora: el tope del automático cuenta por día. */
  fecha: string
  cardId: string
  /** El gancho pedido: los del brief en los turnos de antes; ahora lo escribe el agente con su ángulo y va en `usado`. */
  gancho: string
  tema: string
  /** El ángulo con que se armó (`ANGULOS` en `server/piloto-aprende.ts`). */
  angulo?: string
  sesion: string
  /** El video terminado. */
  ruta?: string
  estado: EstadoTurno
  error?: string
  creado: number
  /** El formato del video (el `tipo` de su `momentos.json`: sketch, demo, lección…), si su estilo lo tiene. */
  tipo?: string
  /**
   * Lo que el video de verdad usó, si su `momentos.json` lo apunta: el gancho que dijo, su tema y, en una serie, su
   * capítulo. Lo que se aprende y se le cuenta al agente sale de aquí; `gancho` y `tema` siguen siendo los que se pidieron.
   */
  usado?: { gancho?: string; tema?: string; capitulo?: string; /** La pregunta que la historia dejó abierta. */ sigue?: string }
  /** Una historia por partes: cuál es esta y de qué turno sigue (`porSeguir` de `server/piloto-angulos.ts`). */
  parte?: number
  sigueA?: string
  /** Cuánto dura la historia: se prueban los dos largos y se queda el que más se ve (`elegirLargo`). */
  largo?: LargoHistoria
  metricas?: MetricasTurno
  /** Cuántas veces el piloto le pidió que siguiera a un hilo que acabó su turno sin video. */
  seguidas?: number
  /** Veces que su video salió con imágenes quietas y se le pidió hacerlo con movimiento (`server/quieto.ts`). */
  quietas?: number
  /** Veces que su video, ya hecho, no pudo entrar a la cola de redes, y cuándo fue la última. */
  colas?: number
  colaDesde?: number
  /** Falló porque la cuenta del agente llegó a su límite de uso: cuándo vuelve (ms). No cuenta como fallo. */
  limite?: number
  /** Falló porque la sesión de la cuenta del agente se venció (`SIN_SESION`). No cuenta como fallo ni se le pide seguir. */
  sinSesion?: boolean
  /** El guion con tu sí: `pide`, lo está escribiendo; `espera`, lo tienes para leer desde `guionDesde` (ms); `si`, sigue. */
  aprobar?: 'pide' | 'espera' | 'si'
  guionDesde?: number
  /** Cuándo se retomó desde lo que ya tenía, después de quedarse a medias (ms): una vez sola; si vuelve a fallar, se deja. */
  retomado?: number
  /** Cuántas veces pasó a otra IA porque la suya no podía (`server/ias.ts`), y cuál lo lleva ahora. */
  relevos?: number
  ia?: string
}

/** `GET /api/piloto`. */
export interface VistaPiloto {
  config: ConfigPiloto
  /** Por qué falló la última vuelta del automático (sin modelo, sin cuenta…); vacío si fue bien. */
  falla?: string
  ultimos: TurnoPiloto[]
  estilos: { id: string; title: string }[]
  /** La carpeta de material de la marca (capturas de la app por dentro, logos, sonidos, videos) y lo que tiene. */
  material: { carpeta: string; archivos: string[] }
  /** Lo de hoy del automático, para que se vea qué va a hacer. */
  hoy: {
    /** Los que ya pidió hoy. */
    hechos: number
    /** Las horas del ritmo de redes de hoy que aún dan tiempo de hacer su video; vacío si ya no queda ninguna o hoy no toca. */
    horas: string[]
    /** Hay una red conectada donde programar. */
    conectada: boolean
  }
  /** Cuándo leyó por última vez cómo les va en TikTok a sus videos (ms), y por qué no pudo, si falló. */
  medido?: number
  fallaMedir?: string
  /** TikTok dejó de enseñar los videos de la cuenta (`freno` de `server/piloto-aprende.ts`): cuántos seguidos y desde cuándo (ms). */
  freno?: { videos: number; desde: number }
  /** El último estudio de la competencia (`server/piloto-competencia.ts`): cuándo, cuántos videos y qué no se pudo leer. */
  competencia?: { t: number; videos: number; falla?: string; estudiando: boolean }
  /** Los ángulos de historia que se prueban, cómo van, y las vistas normales de la cuenta, con que se comparan. */
  angulos?: AnguloEnPrueba[]
  normal?: number
  /** Lo más visto de la semana afuera, y cuándo se miró. */
  tendencias?: { t: number; videos: TendenciaVista[]; falla?: string }
  /** Por qué el automático no está empezando un video ahora (espera a que no uses la computadora, poca memoria, pausado). */
  espera?: string
}

/** Lo que falta para que el piloto pueda hacer un video (vacío si nada). */
export function faltaEnBrief(b: BriefPiloto): string | undefined {
  if (!b.marca.trim()) return 'Cuenta de qué trata la marca primero.'
}
