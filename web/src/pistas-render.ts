import type { EscenaDelPlan } from '../../shared/types'
import { reloj } from './reloj'

/** Lo que pueden diferir el plan y el video (la portada de primer cuadro, el redondeo) sin ser de otra versión. */
const HOLGURA = 1.5

/**
 * La línea de tiempo del video ya renderizado (`Editor.tsx`, el monitor en modo render). Sus escenas son las de su plan,
 * si duran lo mismo que él; si no, una sola que lo ocupa entero, con su tira de cuadros (`TiraVideo.tsx`). El audio es el
 * del mismo MP4: su mezcla ya está hecha.
 */
export function pistasDeRender(render: { ruta: string; t: number; escenas?: EscenaDelPlan[] } | undefined, duracion: number) {
  if (!render || !Number.isFinite(duracion) || duracion <= 0) return { escenas: [], pistas: [], delPlan: false }
  const plan = render.escenas ?? []
  const delPlan = plan.length > 1 && Math.abs(plan.at(-1)!.hasta - duracion) <= HOLGURA
  return {
    delPlan,
    escenas: delPlan ? plan.map((e, i) => ({
      id: `render:${render.ruta}:${i}`, marca: String(i + 1), nombre: e.nombre || `Escena ${i + 1}`, desde: e.desde, hasta: Math.min(e.hasta, duracion),
      ...(e.quieta ? { quieta: true as const } : {}),
      title: `Escena ${i + 1}${e.nombre ? `: ${e.nombre}` : ''}\n${reloj(e.desde)} a ${reloj(e.hasta)}${e.quieta ? '\nAún es una imagen fija: falta su clip.' : ''}\n\nClic: elegirla para pedir un cambio`
    })) : [{ id: `render:${render.ruta}`, marca: '1', nombre: 'Video renderizado', desde: 0, hasta: duracion,
      title: 'Video renderizado completo · El MP4 no contiene las escenas ni las capas del proyecto original.' }],
    pistas: [{ ruta: render.ruta, t: render.t, desde: 0, hasta: duracion, recorte: 0 }],
  }
}
