// Lo puro del Modo reunión (electron/reunion.ts y web/asistente/lib/reunion.ts), aparte para probarlo.

/** Solo Google Meet, por ahora. */
export function linkDeMeet(link: unknown): string | null {
  try {
    const u = new URL(String(link).trim())
    if (u.protocol !== 'https:' || u.hostname !== 'meet.google.com' || !/^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$|^\/lookup\/|^\/[a-z0-9-]{6,}\/?$/i.test(u.pathname)) return null
    return u.toString()
  } catch {
    return null
  }
}

/**
 * Por link, tu voz también llega por la llamada (eres un participante más): una frase de la llamada que va casi toda
 * encima de cuando tú hablabas se toma por tuya y no se repite. Exportado para probarlo.
 */
export function esEco(desde: number, hasta: number, mias: [number, number][], retraso = 400): boolean {
  const largo = Math.max(1, hasta - desde)
  let junto = 0
  for (const [a, b] of mias) junto += Math.max(0, Math.min(hasta, b + retraso) - Math.max(desde, a + retraso))
  return junto / largo > 0.5
}

