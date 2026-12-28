import type { EscenaDelPlan } from './types.ts'

/**
 * Cuántas escenas de la historia siguen quietas, a la espera de su clip. La última no cuenta: es la tarjeta donde se
 * presenta la marca, y una imagen con su voz es un cierre válido. Si contara, un video entero esperaría por ella.
 */
export const faltanAnimar = (escenas: readonly EscenaDelPlan[]): number => escenas.slice(0, -1).filter((e) => e.quieta).length
