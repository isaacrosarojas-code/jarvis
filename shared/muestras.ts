/**
 * Los videos de muestra de cada estilo: un video de verdad, hecho con JARVIS sobre un tema neutro, para ver qué hace un
 * estilo antes de usarlo. No van en el instalador: viven en la rama `muestras` del repo (sin historia: se reemplaza
 * entera), con su lista `muestras.json`, y JARVIS baja cada uno la primera vez que alguien lo mira (`server/muestras.ts`).
 * Una muestra nueva se sube ahí y aparece sin sacar otra versión de la app. Cómo, en `docs/agents/publicacion.md`.
 */
export const MUESTRAS_URL = 'https://raw.githubusercontent.com/isaacrosarojas-code/jarvis/muestras'

/** Un renglón de `muestras.json`. `video` y `portada` son nombres de archivo de la misma rama. */
export interface MuestraEstilo {
  card: string
  video: string
  portada: string
  /** De qué trata, en una frase: «cómo llega el agua a tu casa». */
  tema: string
  /** Si es vertical (9:16); si no, horizontal. */
  vertical?: boolean
}

/** Un archivo de la lista que se puede servir: sin carpetas ni nada raro en el nombre. */
export const archivoDeMuestra = (nombre: string) => /^[\w-]+\.(?:mp4|jpg)$/.test(nombre)

/** Lee `muestras.json` y se queda con los renglones bien formados. */
export function leerMuestras(datos: unknown): MuestraEstilo[] {
  const lista = (datos as { muestras?: unknown })?.muestras
  if (!Array.isArray(lista)) return []
  return lista.filter(
    (m): m is MuestraEstilo =>
      typeof m?.card === 'string' && typeof m.tema === 'string' && typeof m.video === 'string' && typeof m.portada === 'string' && archivoDeMuestra(m.video) && archivoDeMuestra(m.portada)
  )
}
