import { type Choice, valido } from '../shared/modelos.ts'
import { NOMBRE_AGENTE, type Proveedor, proveedorDe } from '../shared/providers.ts'
import type { Model } from '../shared/types.ts'

/**
 * JARVIS no depende de una sola IA: cuando la de siempre no puede (su límite de uso, la sesión vencida o el pago
 * pendiente), sigue otra que ya esté conectada. Pasó el 20 y 21 dic (sesión vencida) y el 23 (pago): con ChatGPT
 * conectado al lado, el piloto y la voz se quedaban parados esperando a Claude.
 *
 * Aquí solo se sabe cuál está caída y hasta cuándo, y cuál toca. Lo usan el piloto (sus hilos pasan a la otra con
 * `Sessions.setModel`, que le lleva lo hablado), las respuestas sueltas (`server/redactar.ts`) y la voz
 * (`/api/ia/responder`). Vive en memoria: al reabrir JARVIS se vuelve a probar la de siempre.
 */

/** En qué orden se busca una de respaldo: primero las que manejan mejor las herramientas de los estilos. */
export const ORDEN: Proveedor[] = ['claude', 'codex', 'antigravity', 'gemini', 'grok', 'cursor', 'opencode', 'openrouter', 'deepseek', 'omp', 'pi', 'freellmapi', 'muse', 'ollama']

/** Llegó a su límite de uso (Claude: «hit your weekly limit · resets 7pm»; ChatGPT: «try again at 7:05 PM»). */
const ES_LIMITE = /hit your .*limit|usage limit|out of (extra )?usage|rate.?limit reached|límite de (uso|tu plan)/i
/** La sesión se venció: no se arregla volviendo a pedir. */
export const ES_SIN_SESION = /reached its time limit|cannot be renewed|auth login|not logged in|login expired|please run \/login|oauth (session|token).*(expired|revoked)|invalid api key|authentication[_ ]error|^conecta tu cuenta/i
/** La cuenta existe pero su plan no paga: «can't use your Claude subscription, usually because a payment is past due». */
export const ES_SIN_PAGO = /payment is past due|can.?t use your .{0,20}subscription|credit balance is too low|insufficient_quota|exceeded your current quota|billing_error/i

/** Por qué la IA no puede trabajar, o `undefined` si el error es de otra cosa (y cambiar de IA no lo arregla). */
export function caidaDe(error: string): 'limite' | 'sesion' | 'pago' | undefined {
  if (!error) return undefined
  if (ES_SIN_PAGO.test(error)) return 'pago'
  if (ES_SIN_SESION.test(error)) return 'sesion'
  if (ES_LIMITE.test(error)) return 'limite'
  return undefined
}

const MESES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Lo que el reloj de `zona` marca en `t`, como si fuera UTC: la diferencia con `t` es su desfase. */
function enZona(t: number, zona?: string): number {
  try {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', { timeZone: zona, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
        .formatToParts(t)
        .map((x) => [x.type, Number(x.value)])
    )
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)
  } catch {
    return zona ? enZona(t) : t - new Date(t).getTimezoneOffset() * 60_000
  }
}

/**
 * Si `error` es el límite de uso de la cuenta del agente, cuándo vuelve a poder (en ms); sin hora que leer, en una hora.
 * `undefined` si es otro error. Lee «resets 7pm (America/Lima)», «resets Dec 16, 7:30pm» y «try again at 7:05 PM».
 */
export function finDelLimite(error: string, ahora: number): number | undefined {
  if (!ES_LIMITE.test(error)) return
  const m = /(?:resets|try again at)\s+(?:([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(?:at\s+)?)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:\(([^)]+)\))?/i.exec(error)
  if (!m) return ahora + 3600_000
  const [, mes, dia, h, min, ampm, zona] = m
  let hora = Number(h) % (ampm ? 12 : 24)
  if (ampm?.toLowerCase() === 'pm') hora += 12
  const desfase = enZona(ahora, zona) - ahora
  const aqui = new Date(enZona(ahora, zona))
  const i = mes ? MESES.indexOf(mes.toLowerCase()) : -1
  let fin = Date.UTC(aqui.getUTCFullYear(), i >= 0 ? i : aqui.getUTCMonth(), i >= 0 ? Number(dia) : aqui.getUTCDate(), hora, Number(min ?? 0)) - desfase
  if (i < 0 && fin <= ahora) fin += 86_400_000
  return fin
}

export interface Ias {
  /** Esta no puede hasta `hasta` (ms). */
  cayo(p: Proveedor, hasta: number, por: string): void
  /** Por qué no puede ahora, si no puede. */
  caida(p: Proveedor): string | undefined
  /** Volvió a contestar. */
  sirve(p: Proveedor): void
  /** La que toca: la preferida si puede; si no, la primera del orden que esté conectada. */
  elegir(modelos: Model[], preferida?: Choice, sin?: Proveedor[]): Choice | undefined
  /** Si queda alguna que pueda trabajar. */
  hay(modelos: Model[]): boolean
  caidas(): { ia: string; hasta: number; por: string }[]
}

/** `conectada`: si esa cuenta está puesta. Las que no son Claude ni ChatGPT solo tienen modelos con su cuenta. */
export function ias(o: { conectada: (p: Proveedor) => boolean; ahora?: () => number }): Ias {
  const ahora = o.ahora ?? Date.now
  const abajo = new Map<Proveedor, { hasta: number; por: string }>()
  const puede = (p: Proveedor) => (abajo.get(p)?.hasta ?? 0) <= ahora() && o.conectada(p)
  const elegir: Ias['elegir'] = (modelos, preferida, sin = []) => {
    const libres = modelos.filter((m) => !sin.includes(proveedorDe(m.id)) && puede(proveedorDe(m.id)))
    const suya = preferida && valido(libres, preferida)
    if (suya) return suya
    for (const p of ORDEN) {
      const m = libres.find((x) => proveedorDe(x.id) === p)
      // «medium» es el esfuerzo medido en casi todas las cards; si no lo tiene, el suyo de siempre.
      if (m) return valido(libres, { model: m.id, effort: 'medium' })
    }
    return undefined
  }
  return {
    cayo: (p, hasta, por) => void abajo.set(p, { hasta, por }),
    caida: (p) => ((abajo.get(p)?.hasta ?? 0) > ahora() ? abajo.get(p)!.por : undefined),
    sirve: (p) => void abajo.delete(p),
    elegir,
    hay: (modelos) => !!elegir(modelos),
    caidas: () => [...abajo].filter(([, c]) => c.hasta > ahora()).map(([p, c]) => ({ ia: NOMBRE_AGENTE[p], ...c }))
  }
}
