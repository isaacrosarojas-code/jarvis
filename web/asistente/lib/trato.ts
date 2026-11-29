/**
 * Cómo le habla JARVIS a quien lo usa: por su nombre si ya lo dijo («me llamo Isaac»), que el puente guarda para siempre
 * en su carpeta de datos (`cerebro/perfil.json`); si no, «señor». Lo que JARVIS dice en voz alta pasa por `conTrato`.
 */
let nombre = ''

async function leer() {
  try {
    const r = await fetch('http://localhost:8787/perfil', { cache: 'no-store' })
    if (r.ok) nombre = String(((await r.json()) as { nombre?: string }).nombre || '').trim()
  } catch {
    // El cerebro aún no responde: se vuelve a mirar en un rato.
  }
}
void leer()
setInterval(() => void leer(), 20_000)

/** El nombre guardado, o '' si todavía no lo dijo. */
export const nombreUsuario = () => nombre

/** Cambia «señor» por su nombre, si ya lo sabe. */
export function conTrato(texto: string): string {
  if (!nombre) return texto
  return texto.replace(/\b([Ss])eñor\b/g, (_m, s: string) => (s === 'S' ? nombre : nombre)).replace(/\bSEÑOR\b/g, nombre.toUpperCase())
}
