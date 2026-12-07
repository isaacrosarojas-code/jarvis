/**
 * Cómo le habla JARVIS a quien lo usa: por su nombre si ya lo dijo («me llamo Isaac»), que el puente guarda para siempre
 * en su carpeta de datos (`cerebro/perfil.json`); si no, «señor». Lo que JARVIS dice en voz alta pasa por `conTrato`.
 */
let nombre = ''
let personalidad = 'jarvis'
/** Cómo se llama el asistente («JARVIS» de fábrica, o el que le puso el usuario): con ese nombre se le despierta. */
let asistente = 'JARVIS'
const oyentes = new Set<(n: string) => void>()

async function leer() {
  try {
    const r = await fetch('http://localhost:8787/perfil', { cache: 'no-store' })
    if (r.ok) {
      const d = (await r.json()) as { nombre?: string; personalidad?: string; asistente?: string }
      nombre = String(d.nombre || '').trim()
      personalidad = d.personalidad || 'jarvis'
      const otro = String(d.asistente || '').trim() || 'JARVIS'
      if (otro !== asistente) {
        asistente = otro
        for (const f of oyentes) f(asistente)
      }
    }
  } catch {
    // El cerebro aún no responde: se vuelve a mirar en un rato.
  }
}
void leer()
setInterval(() => void leer(), 20_000)

/** La personalidad elegida (`asistente/local/personalidades.mjs`). */
export const personalidadActual = () => personalidad
/** Vuelve a leer el perfil (al cambiar de personalidad en el panel). */
export const releerTrato = () => leer()

/** El nombre del asistente. */
export const nombreAsistente = () => asistente
/** Avisa cuando cambia el nombre del asistente (para el panel y el aviso «Di "Oye …"»). Devuelve cómo dejar de oír. */
export function alCambiarAsistente(f: (n: string) => void) {
  oyentes.add(f)
  return () => void oyentes.delete(f)
}

/** El nombre guardado, o '' si todavía no lo dijo. */
export const nombreUsuario = () => nombre

/** Cambia «señor» por su nombre, si ya lo sabe. */
export function conTrato(texto: string): string {
  if (!nombre) return texto
  return texto.replace(/\b([Ss])eñor\b/g, (_m, s: string) => (s === 'S' ? nombre : nombre)).replace(/\bSEÑOR\b/g, nombre.toUpperCase())
}
