import { useEffect, useState } from 'react'
import { NAVEGADOR_REDES } from '../../shared/types'

/**
 * La cuenta de redes que se mira en Redes y en «Mis videos» (`server/redes/cuentas.ts`): '' es la principal. Las rutas de
 * redes, del piloto y de los videos llevan `?cuenta=<id>` (lo pone `api`), y cada cuenta tiene su página del navegador
 * integrado (`redes-<id>`), con su sesión de TikTok aparte. Se recuerda entre visitas.
 */

const CLAVE = 'jarvis-cuenta-redes'
const EVENTO = 'jarvis-cuenta-redes'

let actual = (() => {
  try {
    return localStorage.getItem(CLAVE) ?? ''
  } catch {
    return ''
  }
})()

export const cuentaRedes = () => actual

export function elegirCuentaRedes(id: string) {
  if (id === actual) return
  actual = id
  try {
    if (id) localStorage.setItem(CLAVE, id)
    else localStorage.removeItem(CLAVE)
  } catch {
    // Sin almacenamiento: vale para esta visita.
  }
  window.dispatchEvent(new CustomEvent(EVENTO))
}

/** La cuenta elegida, y se vuelve a dibujar al cambiarla. */
export function useCuentaRedes() {
  const [id, setId] = useState(actual)
  useEffect(() => {
    const cambio = () => setId(actual)
    window.addEventListener(EVENTO, cambio)
    return () => window.removeEventListener(EVENTO, cambio)
  }, [])
  return id
}

/** Avisa cuando cambia la cuenta elegida (para olvidar lo leído de la otra). */
export const alCambiarCuenta = (f: () => void) => window.addEventListener(EVENTO, f)

/** Las rutas que son de una cuenta: las de redes (menos la lista de cuentas), las del piloto y la de los videos. */
const DE_CUENTA = /^\/api\/(redes(?!\/cuentas)|piloto|videos$)/

/** La ruta con la cuenta elegida, si es de una cuenta y no es la principal. */
export function conCuenta(path: string) {
  if (!actual || !DE_CUENTA.test(path.split('?')[0])) return path
  return `${path}${path.includes('?') ? '&' : '?'}cuenta=${encodeURIComponent(actual)}`
}

/** La página del navegador integrado de la cuenta elegida (o de `id`). */
export const paginaRedes = (id = actual) => (id ? `${NAVEGADOR_REDES}-${id}` : NAVEGADOR_REDES)

/** Si es la página de una cuenta de redes (la principal o una agregada). */
export const esPaginaRedes = (hilo: string) => hilo === NAVEGADOR_REDES || hilo.startsWith(`${NAVEGADOR_REDES}-`)
