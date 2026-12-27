/** «Mi rostro» (`server/rostro.ts`, `web/src/Rostro.tsx`): las fotos de quien sale en sus videos, para que JARVIS no invente a nadie. */
export type QueFoto = 'frente' | 'lado' | 'cuerpo' | 'manos' | 'otra'
export interface FotoRostro {
  id: string
  archivo: string
  /** Qué se ve en ella: la IA lleva la de frente y la de lado para la cara, y la de las manos si salen. */
  que: QueFoto
}
export interface VistaRostro {
  permiso: boolean
  fotos: FotoRostro[]
  /** Si hay un video suyo: con él se ve cómo habla y, si sirve, sale tal cual. */
  video: boolean
  carpeta: string
}
export const QUE_FOTO: { id: QueFoto; nombre: string }[] = [
  { id: 'frente', nombre: 'De frente' },
  { id: 'lado', nombre: 'De lado' },
  { id: 'cuerpo', nombre: 'Cuerpo' },
  { id: 'manos', nombre: 'Manos' },
  { id: 'otra', nombre: 'Otra' }
]
export const FOTO_ROSTRO = /\.(jpe?g|png|webp)$/i
export const FOTOS_MAX = 10
/** Con esto ya se puede: una foto de frente, o un video. */
export const rostroListo = (r: VistaRostro | undefined): boolean => !!r && (r.fotos.some((f) => f.que === 'frente') || r.video)
