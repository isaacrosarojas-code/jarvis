/**
 * Lo que elegiste de la cara (su estilo y su entrada). Vive en `localStorage`, y una copia en la carpeta de datos
 * (`data/cara.json`, `/api/cara`): si el almacenamiento de la ventana se pierde, vuelve de ahí. Solo la
 * cambias tú: una versión nueva no pone otro estilo ni otra entrada en lugar de los que tenías.
 */
const CLAVES = { estilo: 'jarvis-estilo', intro: 'jarvis-intro' } as const
type Que = keyof typeof CLAVES

export function leida(que: Que): string | null {
  try { return localStorage.getItem(CLAVES[que]) } catch { return null }
}

const copiar = (d: Partial<Record<Que, string>>) => void fetch('/api/cara', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) }).catch(() => {})

export function guardarEleccion(que: Que, id: string) {
  try { localStorage.setItem(CLAVES[que], id) } catch { /* sin almacenamiento */ }
  copiar({ [que]: id })
}

// La 2.0.89 puso «Hoy» y la entrada «Corta» en lugar de lo que cada quien tenía. Se deshace una vez.
try {
  if (localStorage.getItem('jarvis-rediseno') !== null) {
    localStorage.removeItem('jarvis-rediseno')
    if (leida('estilo') === 'hoy') localStorage.removeItem(CLAVES.estilo)
    if (leida('intro') === 'corta') localStorage.removeItem(CLAVES.intro)
  }
  if (!leida('estilo') || !leida('intro')) {
    const d = (await fetch('/api/cara', { signal: AbortSignal.timeout(1500) }).then((r) => (r.ok ? r.json() : {}))) as Partial<Record<Que, string>>
    for (const que of Object.keys(CLAVES) as Que[]) if (d[que] && !leida(que)) localStorage.setItem(CLAVES[que], d[que])
  } else copiar({ estilo: leida('estilo')!, intro: leida('intro')! })
} catch { /* sin almacenamiento o sin servidor: lo de fábrica */ }
