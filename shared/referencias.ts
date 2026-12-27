/**
 * Los videos de referencia (`server/referencias.ts`, `web/src/Referencias.tsx`): videos que al usuario le gustan, ya
 * estudiados, para editar los suyos con ese mismo estilo (skill `como-tu-referencia`).
 */
export interface Referencia {
  id: string
  nombre: string
  /** `estudiando`: en la fila o midiéndose. `lista`: con su ficha. `error`: no se pudo, y por qué. */
  estado: 'estudiando' | 'lista' | 'error'
  /** Lo que hace ahora («mirando los cortes…»), mientras se estudia. */
  paso?: string
  error?: string
  /** El enlace de donde salió; sin él, un archivo del usuario. */
  enlace?: string
  creado: number
  /** Cuándo se midió: va en las rutas de sus imágenes, para que una nueva no salga de la caché. */
  medido?: number
  ficha?: FichaReferencia
}

/** Lo que enseña la pantalla de la ficha que deja `estudiar.py`. */
export interface FichaReferencia {
  /** En una frase: «26 s, vertical · algo cambia cada 1,4 s (17 cortes) · letras abajo». */
  dice: string
  duracion: number
  vertical: boolean
  cortes: number
  /** Cada cuántos segundos cambia algo en pantalla. */
  cada: number
  paleta: string[]
  bpm?: number
  /** Palabras por minuto, si habla. */
  habla?: number
  gancho?: string
  letras: boolean
  /** Si están sus cambios cuadro por cuadro (`pasos.jpg`). */
  pasos?: boolean
  /** Cómo está hecha, si ya la miró una IA. */
  formato?: string
}

export interface VistaReferencias {
  lista: Referencia[]
}

export const VIDEO_REFERENCIA = /\.(mp4|mov|webm|m4v|mkv)$/i
/** Un enlace de una página de videos (no cualquier texto que empiece por http). */
export const enlaceDeVideo = (t: string): string | undefined => /https?:\/\/[^\s<>"']+/.exec(t.trim())?.[0]

/** El mensaje con que empieza un video: el usuario solo termina la frase. `rostro`: la carpeta de «Mi rostro», si sale él. */
export const pedidoConReferencia = (r: Pick<Referencia, 'nombre'>, carpeta: string, rostro?: string): string =>
  `Edita mi video como mi referencia «${r.nombre}»: mismo ritmo, mismas letras, mismos movimientos y mismos colores, con lo mío.${rostro ? ' El que sale soy yo, con mi cara de siempre.' : ''}\nReferencia: ${carpeta}${rostro ? `\nRostro: ${rostro}` : ''}\n\nMi video va de: `
