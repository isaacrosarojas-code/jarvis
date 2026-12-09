import { useStore as store } from '../store'
import { nombreAsistente } from './trato'
import type { EstadoBurbuja } from '../../../shared/types'

/**
 * Con la ventana escondida (junto al reloj o minimizada), le cuenta a la burbuja flotante (`electron/burbuja.ts`) qué
 * pasa: la fase, el volumen, lo que estás diciendo y lo último que contestó. A lo más ~8 veces por segundo, y solo si
 * algo cambió. Con la ventana a la vista no manda nada: la burbuja no hace falta. Devuelve cómo dejar de mirar.
 */
export function avisarBurbuja(): () => void {
  const j = (window as unknown as { jarvis?: { burbuja?: (e: EstadoBurbuja) => void } }).jarvis
  if (!j?.burbuja) return () => {}
  let ultimo = ''
  let antes = 0
  let tarde: ReturnType<typeof setTimeout> | undefined
  const mandar = () => {
    tarde = undefined
    const s = store.getState()
    if (!s.deFondo) return
    const dice = [...s.turns].reverse().find((t) => t.role === 'jarvis')?.text ?? ''
    const e: EstadoBurbuja = { fase: s.phase, nivel: Math.round(s.level * 20) / 20, oye: s.caption, dice: dice.slice(0, 280), asistente: nombreAsistente() || 'JARVIS' }
    const clave = JSON.stringify(e)
    if (clave === ultimo) return
    ultimo = clave
    antes = Date.now()
    j.burbuja!(e)
  }
  const quitar = store.subscribe(() => {
    if (tarde) return
    tarde = setTimeout(mandar, Math.max(0, 120 - (Date.now() - antes)))
  })
  return () => {
    quitar()
    if (tarde) clearTimeout(tarde)
  }
}
