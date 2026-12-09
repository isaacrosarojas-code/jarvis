import { useEffect, useState } from 'react'
import type { Estilo, IdEstilo } from './tipos'
import { sol, agujero, nebulosa, galaxia, planeta } from './espacio'
import { plasma, metal, cristal, burbuja, fuego } from './materia'
import { aurora, tormenta } from './cielo'

export type { Estilo, IdEstilo } from './tipos'

/**
 * Los estilos del núcleo: cómo se ve JARVIS en el centro de la pantalla. «Clásico» es la escena 3D de siempre
 * (scene/); los demás son sombreadores realistas que pinta `ui/Orbe.tsx`. Se eligen en «Elegir estilo»
 * (`ui/ElegirEstilo.tsx`), por voz («cambia tu estilo») o desde el panel; se guarda en `localStorage` «jarvis-estilo».
 */
const clasico: Estilo = {
  id: 'clasico',
  nombre: 'Reactor clásico',
  descripcion: 'El núcleo 3D de siempre, con sus anillos de instrumentos.',
  hud: 'completo',
}

/** Un panel de monitoreo a pantalla completa (estilos/operaciones.ts, lo pinta `ui/Operaciones.tsx`). */
const operaciones: Estilo = {
  id: 'operaciones',
  nombre: 'Centro de operaciones',
  descripcion: 'Un panel de monitoreo a pantalla completa: globo de puntos, feed en vivo, gráficos y tu conversación en una terminal.',
  hud: 'operaciones',
}

export const ESTILOS: Estilo[] = [clasico, operaciones, sol, agujero, plasma, metal, nebulosa, galaxia, planeta, cristal, burbuja, fuego, aurora, tormenta]
  .map((e) => ({ hud: 'suave' as const, ...e }))

const CLAVE = 'jarvis-estilo'
const EVENTO = 'jarvis-estilo-cambio'

export function estiloPorId(id: string | null | undefined): Estilo {
  return ESTILOS.find((e) => e.id === id) ?? ESTILOS[0]
}

let actual: Estilo = (() => { try { return estiloPorId(localStorage.getItem(CLAVE)) } catch { return ESTILOS[0] } })()

/** El estilo que se ve ahora (lo lee el reactor HUD en cada cuadro, sin React). */
export const estiloActual = () => actual

/** Lo cambia y avisa a la cara. Con `guardar: false` solo se prueba (la ventana de elegir lo pone mientras miras). */
export function ponerEstilo(id: IdEstilo, guardar = true) {
  actual = estiloPorId(id)
  if (guardar) try { localStorage.setItem(CLAVE, id) } catch { /* sin almacenamiento */ }
  window.dispatchEvent(new CustomEvent(EVENTO))
}

export function estiloGuardado(): Estilo {
  try { return estiloPorId(localStorage.getItem(CLAVE)) } catch { return ESTILOS[0] }
}

/** El estilo actual, y se actualiza solo al cambiarlo. */
export function useEstilo() {
  const [e, setE] = useState(actual)
  useEffect(() => {
    const ver = () => setE(actual)
    window.addEventListener(EVENTO, ver)
    return () => window.removeEventListener(EVENTO, ver)
  }, [])
  return e
}
