/**
 * Kie.ai (`server/flow/kie.ts`): imágenes y videos por API, con la llave y el saldo de cada quien (Opciones → Llaves de
 * API). Es el respaldo de Google Flow: Veo 3.1 Lite y Nano Banana, los mismos de Google, y Seedance de ByteDance, pedidos
 * con las mismas herramientas del MCP `flow` y un modelo «Kie · …». No gasta créditos de Flow sino el saldo de Kie, que
 * es dinero: 200 créditos son cerca de 1 dólar (precios de kie.ai/pricing, vistos el 9 de diciembre de 2026). Kie no dice
 * el costo antes de generar: se calcula con su tabla (`costoKie`) y no se pide si pasa del tope.
 */

export const PREFIJO_KIE = 'Kie · '
export const esKie = (modelo: string) => modelo.startsWith(PREFIJO_KIE)
/** Lo que vale un crédito de Kie en dólares. */
export const DOLARES_POR_CREDITO = 0.005
export const dolares = (creditos: number) => `≈ US$ ${(creditos * DOLARES_POR_CREDITO).toFixed(2)}`

interface ModeloKie {
  /** El `model` de su API. */
  id: string
  tipo: 'imagen' | 'video'
  /** Créditos por imagen o por video; Seedance cobra por segundo, según la resolución. */
  creditos?: number
  porSegundo?: Record<string, number>
  /** Lo más de referencias que toma. */
  referencias: number
  /** Si un video puede partir de un primer cuadro (y acabar en otro). */
  cuadros?: boolean
}

export const VEO_KIE = 'Kie · Veo 3.1 Lite'
export const SEEDANCE_KIE = 'Kie · Seedance 2.0 Fast'

export const MODELOS_KIE: Record<string, ModeloKie> = {
  [VEO_KIE]: { id: 'veo-3-1', tipo: 'video', creditos: 30, referencias: 3, cuadros: true },
  [SEEDANCE_KIE]: { id: 'bytedance/seedance-2-fast', tipo: 'video', porSegundo: { '720p': 24.8, '480p': 11.7 }, referencias: 9, cuadros: true },
  'Kie · Nano Banana 2': { id: 'nano-banana-2', tipo: 'imagen', creditos: 8, referencias: 10 },
  'Kie · Nano Banana Pro': { id: 'nano-banana-pro', tipo: 'imagen', creditos: 18, referencias: 8 },
  'Kie · Nano Banana 2 Lite': { id: 'nano-banana-2-lite', tipo: 'imagen', creditos: 4, referencias: 10 }
}

export const MODELOS_KIE_VIDEO = Object.keys(MODELOS_KIE).filter((m) => MODELOS_KIE[m].tipo === 'video')
export const MODELOS_KIE_IMAGEN = Object.keys(MODELOS_KIE).filter((m) => MODELOS_KIE[m].tipo === 'imagen')
export const RESOLUCIONES_SEEDANCE = ['720p', '480p']
export const SEGUNDOS_SEEDANCE = { min: 4, max: 15, porDefecto: 8 }

/** Lo más que gasta un pedido a Kie si no se dice otro tope: un clip de Veo 3.1 Lite o cualquier imagen. Seedance pide más. */
export const TOPE_KIE = 30

/** Lo que cuesta un pedido, en créditos de Kie (de su tabla: lo cobrado de verdad llega al acabar). */
export function costoKie(modelo: string, resolucion?: string, segundos?: number): number {
  const m = MODELOS_KIE[modelo]
  if (!m) return Infinity
  if (m.creditos !== undefined) return m.creditos
  const porSegundo = m.porSegundo?.[resolucion ?? RESOLUCIONES_SEEDANCE[0]] ?? Infinity
  return Math.ceil(porSegundo * (segundos ?? SEGUNDOS_SEEDANCE.porDefecto))
}

export interface PedidoKie {
  modelo: string
  prompt: string
  formato: string
  resolucion?: string
  segundos?: number
  referencias: string[]
  cuadros: string[]
}

/** Lo que Kie no acepta de un pedido, dicho para el agente; `null` si se puede pedir. */
export function malPedidoKie(p: Omit<PedidoKie, 'prompt'>): string | null {
  const m = MODELOS_KIE[p.modelo]
  if (!m) return `Kie no tiene ese modelo. Hay: ${Object.keys(MODELOS_KIE).join(', ')}.`
  const seedance = p.modelo === SEEDANCE_KIE
  if (p.resolucion && !(seedance ? RESOLUCIONES_SEEDANCE : ['720p']).includes(p.resolucion))
    return seedance ? `Seedance sale en ${RESOLUCIONES_SEEDANCE.join(' o ')}.` : 'Ese modelo de Kie no deja elegir la resolución.'
  if (p.segundos !== undefined) {
    const { min, max } = SEGUNDOS_SEEDANCE
    if (!seedance && p.segundos !== 8) return 'Solo Seedance deja elegir la duración: Veo 3.1 Lite dura 8 s.'
    if (!Number.isInteger(p.segundos) || p.segundos < min || p.segundos > max) return `Un video de Seedance dura de ${min} a ${max} s.`
  }
  if (p.cuadros.length && !m.cuadros) return 'Los fotogramas son para generar_video.'
  if (p.cuadros.length && p.referencias.length) return 'Un video parte de fotogramas o de referencias, no de las dos.'
  if (p.referencias.length > m.referencias) return `${p.modelo} toma hasta ${m.referencias} referencias.`
  return null
}

/**
 * El cuerpo de `createTask`. Las imágenes ya van como direcciones de Kie (`subir`). Veo, sin traducir el prompt: lo que
 * se dice en el clip va en el idioma en que se escribió.
 */
export function cuerpoKie(p: PedidoKie): { model: string; input: Record<string, unknown> } {
  const m = MODELOS_KIE[p.modelo]
  const { prompt, formato, referencias, cuadros } = p
  if (p.modelo === VEO_KIE) {
    const imagenes = cuadros.length ? cuadros : referencias
    const tipo = cuadros.length ? 'FIRST_AND_LAST_FRAMES_2_VIDEO' : referencias.length ? 'REFERENCE_2_VIDEO' : 'TEXT_2_VIDEO'
    return { model: m.id, input: { prompt, model: 'veo3_lite', generation_type: tipo, aspect_ratio: formato, resolution: '720p', duration: 8, enable_translation: false, ...(imagenes.length ? { image_urls: imagenes } : {}) } }
  }
  if (p.modelo === SEEDANCE_KIE) {
    const imagenes = cuadros.length ? { first_frame_url: cuadros[0], ...(cuadros[1] ? { last_frame_url: cuadros[1] } : {}) } : referencias.length ? { reference_image_urls: referencias } : {}
    return { model: m.id, input: { prompt, ...imagenes, generate_audio: true, resolution: p.resolucion ?? RESOLUCIONES_SEEDANCE[0], aspect_ratio: formato, duration: p.segundos ?? SEGUNDOS_SEEDANCE.porDefecto } }
  }
  // Nano Banana 2 Lite llama distinto a sus imágenes y siempre deja un JPEG.
  if (m.id === 'nano-banana-2-lite') return { model: m.id, input: { prompt, aspect_ratio: formato, image_urls: referencias } }
  return { model: m.id, input: { prompt, image_input: referencias, aspect_ratio: formato, resolution: '1K', output_format: 'jpg' } }
}

/** Una tarea de Kie (`/api/v1/jobs/recordInfo`): sigue, salió (con sus archivos) o falló; y lo que cobró. */
export type TareaKie = { estado: 'sigue' } | { estado: 'lista'; urls: string[]; creditos: number } | { estado: 'fallo'; motivo: string; creditos: number }

interface DatosTarea {
  state?: string
  resultJson?: string | null
  failMsg?: string | null
  failCode?: string | number | null
  creditsConsumed?: number | null
}

/** Las direcciones de lo hecho, de `resultJson`: `resultUrls` (y, en Veo a 1080p, `result_urls` dentro de `data`). */
function urlsDe(resultJson: string | null | undefined): string[] {
  if (!resultJson) return []
  try {
    const r = JSON.parse(resultJson) as { resultUrls?: string[]; result_urls?: string[]; data?: { result_urls?: string[] } }
    return (r.resultUrls ?? r.result_urls ?? r.data?.result_urls ?? []).filter((u) => typeof u === 'string' && /^https:\/\//.test(u))
  } catch {
    return []
  }
}

export function leerTareaKie(d: DatosTarea): TareaKie {
  const creditos = Math.round((d.creditsConsumed ?? 0) * 10) / 10
  if (d.state === 'success') {
    const urls = urlsDe(d.resultJson)
    return urls.length ? { estado: 'lista', urls, creditos } : { estado: 'fallo', motivo: 'Kie dijo que acabó, pero sin el archivo.', creditos }
  }
  if (d.state === 'fail') return { estado: 'fallo', motivo: d.failMsg?.trim() || `Kie no lo hizo${d.failCode ? ` (código ${d.failCode})` : ''}.`, creditos }
  return { estado: 'sigue' }
}

/**
 * Lo que dice una respuesta de Kie que no salió: su API contesta 200 aunque falle y pone el error en `code`. Antes de
 * empezar una tarea, nada de esto gasta.
 */
export function errorDeKie(code: number, msg?: string): string {
  if (code === 401) return 'Kie no aceptó la llave: créala otra vez en kie.ai/api-key y pégala en Opciones → Llaves de API.'
  if (code === 402) return 'No queda saldo en Kie: que el usuario recargue en kie.ai.'
  if (code === 429) return 'Kie pide ir más despacio: espera un minuto y pídelo otra vez.'
  if (code === 455 || code === 503) return 'Kie está en mantenimiento: prueba en un rato.'
  return `Kie respondió ${code}${msg ? `: ${msg}` : ''}.`
}
