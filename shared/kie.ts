/**
 * Kie.ai (`server/kie/`): sus modelos de imagen, video, música y voz por su API, con la llave y el saldo de cada quien
 * (Opciones → Integraciones → Kie.ai). Va aparte de Google Flow: tiene su MCP `kie`, que usan los agentes y la voz de
 * JARVIS. Cobra del saldo de Kie, que es dinero: 200 créditos son cerca de 1 dólar (kie.ai/pricing, 9 de diciembre de
 * 2026). Kie no dice el costo antes de generar: se calcula con su tabla de precios (`costoEstimado`), cada pedido tiene su
 * tope y el día, su límite (`LIMITE_DIARIO`, que cada quien cambia).
 */

/** Lo que vale un crédito de Kie en dólares. */
export const DOLARES_POR_CREDITO = 0.005
export const dolares = (creditos: number) => `≈ US$ ${(creditos * DOLARES_POR_CREDITO).toFixed(2)}`

/** Lo más que gasta un pedido si no se dice otro tope: un clip de Veo 3.1 Lite o casi cualquier imagen. */
export const TOPE_KIE = 30
/** Lo más que se gasta en un día, entre todos los pedidos, si el usuario no pone otro límite (≈ 2 dólares). */
export const LIMITE_DIARIO = 400

/** Una fila de la tabla de precios de Kie (`/client/v1/model-pricing/page`). */
export interface PrecioKie {
  modelDescription: string
  creditPrice: string | number
  creditUnit: string
  usdPrice?: string | number
  interfaceType?: string
}

/** Minúsculas, solo letras y números, y los números con guion juntos con punto: «veo-3-1» y «veo 3.1» dicen lo mismo. */
const palabras = (s: string) =>
  ` ${s.toLowerCase().replace(/(\d)-(?=\d)/g, '$1.').replace(/[^a-z0-9.]+/g, ' ').replace(/\.0\b/g, '').trim()} `

/** Si `pista` está en `texto` como palabra entera (no «image» dentro de «long-image»). */
const tiene = (texto: string, pista: string) => palabras(texto).includes(palabras(pista))

/** Lo que se pide en el input y cambia el precio: la resolución, el modo, la calidad y la duración. */
function pistasDe(input: Record<string, unknown>): string[] {
  const valores = [input.resolution, input.mode, input.quality, input.model, input.size]
    .filter((v): v is string => typeof v === 'string' && !!v.trim())
    .map((v) => v.replace(/^veo3_/, ''))
  return valores
}

/** Lo que dura el video o el audio pedido, en segundos; sin decirlo, 15 (lo más que suelen dar: así no se queda corto). */
const segundosDe = (input: Record<string, unknown>) => {
  const n = Number(input.duration ?? input.seconds)
  return Number.isFinite(n) && n > 0 ? n : 15
}

/** Cuántos resultados pide (imágenes en un pedido). */
const cuantosDe = (input: Record<string, unknown>) => {
  const n = Number(input.n ?? input.num_images ?? input.num_outputs ?? input.count ?? input.batch_size ?? 1)
  return Number.isFinite(n) && n >= 1 ? n : 1
}

/** Si el pedido lleva un video de entrada: en Seedance y Kling cambia el precio («with video» / «no video»). */
const conVideo = (input: Record<string, unknown>) =>
  Object.entries(input).some(([k, v]) => /video/i.test(k) && (typeof v === 'string' ? !!v : Array.isArray(v) && v.length > 0))

/** Los proveedores que van delante del modelo en su id («bytedance/seedance-2-fast») y no siempre en la tabla. */
const PROVEEDORES = new Set(['google', 'bytedance', 'black-forest-labs', 'openai', 'elevenlabs', 'qwen', 'minimax', 'ideogram', 'recraft', 'topaz', 'suno', 'wan', 'hailuo', 'alibaba'])

/** El nombre del modelo sin su proveedor: «bytedance/seedance-2-fast» → «seedance 2 fast». */
function nucleoDe(modelo: string): string {
  const [izq, ...der] = modelo.split('/')
  return palabras(der.length && PROVEEDORES.has(izq.toLowerCase()) ? der.join(' ') : modelo).trim()
}

/** Lo que se busca en la tabla de precios para un modelo: su primera palabra y, si la hay, la de su proveedor. */
export function busquedasDePrecio(modelo: string): string[] {
  const primera = nucleoDe(modelo).split(' ').find((p) => /[a-z]/.test(p)) ?? ''
  const proveedor = modelo.includes('/') ? modelo.split('/')[0].toLowerCase() : ''
  return [...new Set([primera, proveedor].filter((p) => p.length >= 2))]
}

/**
 * Lo más que puede costar un pedido, en créditos, de la tabla de precios de Kie: las filas de ese modelo (su nombre al
 * principio de la descripción), las que encajan con la resolución, el modo y la duración pedidos, y de esas la más cara.
 * `null` si la tabla no lo tiene: entonces no se sabe.
 */
export function costoEstimado(filas: PrecioKie[], modelo: string, input: Record<string, unknown>): number | null {
  const nucleo = nucleoDe(modelo)
  const cabeza = (f: PrecioKie) => palabras(String(f.modelDescription).split(',')[0])
  let lista = filas.filter((f) => !/million tokens/i.test(f.creditUnit) && Number(f.creditPrice) > 0)
  // Primero las que se llaman igual («nano banana 2», no «nano banana pro»); si no, las que lo contienen en el nombre, y
  // si tampoco, en toda la fila («Elevenlabs Text to Speech, multilingual v2»).
  const contiene = (texto: string) => nucleo.split(' ').every((p) => texto.includes(` ${p} `))
  const iguales = lista.filter((f) => cabeza(f).trimEnd().endsWith(` ${nucleo}`))
  const enNombre = lista.filter((f) => contiene(cabeza(f)))
  lista = iguales.length ? iguales : enNombre.length ? enNombre : lista.filter((f) => contiene(palabras(f.modelDescription)))
  if (!lista.length) return null
  // Lo que cobran aparte por cada imagen de referencia no es el precio del pedido.
  const base = lista.filter((f) => !/\(each\)/i.test(f.modelDescription))
  if (base.length) lista = base
  const video = lista.filter((f) => /(with|no) video/i.test(f.modelDescription))
  if (video.length) lista = video.filter((f) => /with video/i.test(f.modelDescription) === conVideo(input))
  const duracion = `${segundosDe(input)}s`
  for (const pista of [...pistasDe(input), duracion]) {
    const encajan = lista.filter((f) => tiene(String(f.modelDescription).replace(/(\d)\/(\d)k/i, '$1k $2k'), pista))
    if (encajan.length) lista = encajan
  }
  const texto = String(input.text ?? input.prompt ?? '')
  const costos = lista.map((f) => {
    const precio = Number(f.creditPrice)
    const unidad = f.creditUnit.toLowerCase()
    if (unidad.includes('per second')) return precio * segundosDe(input)
    if (/1,?000 characters/.test(unidad)) return precio * Math.max(1, Math.ceil(texto.length / 1000))
    return precio * cuantosDe(input)
  })
  return Math.ceil(Math.max(...costos) * 10) / 10
}

/** Una tarea de Kie (`/api/v1/jobs/recordInfo`): sigue, salió (con sus archivos) o falló; y lo que cobró. */
export type TareaKie = { estado: 'sigue' } | { estado: 'lista'; urls: string[]; creditos: number } | { estado: 'fallo'; motivo: string; creditos: number }

interface DatosTarea {
  state?: string
  resultJson?: string | Record<string, unknown> | null
  failMsg?: string | null
  failCode?: string | number | null
  creditsConsumed?: number | null
}

/** Las direcciones de lo hecho, de `resultJson`: cada modelo las pone en un sitio. */
function urlsDe(resultJson: DatosTarea['resultJson']): string[] {
  if (!resultJson) return []
  let r: Record<string, unknown>
  try {
    r = typeof resultJson === 'string' ? JSON.parse(resultJson) : resultJson
  } catch {
    return []
  }
  const d = (r.data ?? {}) as Record<string, unknown>
  const lista = [r.resultUrls, r.result_urls, d.resultUrls, d.result_urls, d.origin_urls, r.resultUrl, r.video_url, r.audio_url, r.image_url].find(
    (x) => (Array.isArray(x) && x.length) || typeof x === 'string'
  )
  return (Array.isArray(lista) ? lista : lista ? [lista] : []).filter((u): u is string => typeof u === 'string' && /^https:\/\//.test(u))
}

export function leerTareaKie(d: DatosTarea): TareaKie {
  const creditos = Math.round((d.creditsConsumed ?? 0) * 10) / 10
  const estado = String(d.state ?? '').toLowerCase()
  if (estado === 'success') {
    const urls = urlsDe(d.resultJson)
    return urls.length ? { estado: 'lista', urls, creditos } : { estado: 'fallo', motivo: 'Kie dijo que acabó, pero sin el archivo.', creditos }
  }
  if (estado === 'fail' || estado === 'failed') return { estado: 'fallo', motivo: d.failMsg?.trim() || `Kie no lo hizo${d.failCode ? ` (código ${d.failCode})` : ''}.`, creditos }
  return { estado: 'sigue' }
}

/**
 * Lo que dice una respuesta de Kie que no salió: su API contesta 200 aunque falle y pone el error en `code`. Antes de
 * empezar una tarea, nada de esto gasta.
 */
export function errorDeKie(code: number, msg?: string): string {
  if (code === 401) return 'Kie no aceptó la llave: créala otra vez en kie.ai/api-key y pégala en Opciones → Integraciones → Kie.ai.'
  if (code === 402) return 'No queda saldo en Kie: que el usuario recargue en kie.ai.'
  if (code === 429) return 'Kie pide ir más despacio: espera un minuto y pídelo otra vez.'
  if (code === 455 || code === 503) return 'Kie está en mantenimiento: prueba en un rato.'
  return `Kie respondió ${code}${msg ? `: ${msg}` : ''}.`
}

/** Las herramientas del MCP `kie` (`server/kie/mcp.mjs`) que dejan algo hecho, como salen en los hilos. */
export const HERRAMIENTA_KIE = /^mcp__(?:jarvis_)?kie__(generar_kie|estado_kie)$/

/** Un pedido ya hecho, leído de lo que respondió el MCP: «Lista: <archivo> (<modelo>, 30 créditos de Kie, pedido <id>).» */
export interface HechoKie {
  archivo: string
  modelo: string
  creditos: number
  pedido?: string
}

export function hechoDeKie(salida: string): HechoKie | null {
  let texto = salida.trim()
  if (texto.startsWith('{')) {
    try {
      texto = (JSON.parse(texto) as { content?: { text?: string }[] }).content?.map((c) => c.text ?? '').join('\n') ?? ''
    } catch {
      return null
    }
  }
  const m = /^Lista: (.+?) \(([^,()]+), (\d+(?:\.\d+)?) créditos de Kie(?:, pedido (\w+))?\)/.exec(texto)
  return m ? { archivo: m[1], modelo: m[2], creditos: Number(m[3]), ...(m[4] ? { pedido: m[4] } : {}) } : null
}

/**
 * Lo que se elige de Kie en los menús «Clips» e «Imágenes» del compositor, y la línea que le dice al agente con qué
 * modelo e input pedirlo (`video-base/KIE.md`). El costo, de la tabla de Kie: un clip de 8 s.
 */
export const KIE_CLIPS: Record<string, { modelo: string; creditos: number; input: string }> = {
  'Kie · Veo 3.1 Lite': { modelo: 'veo-3-1', creditos: 30, input: '"model": "veo3_lite", "resolution": "720p", "duration": 8' },
  'Kie · Seedance 2.0 Fast · 480p': { modelo: 'bytedance/seedance-2-fast', creditos: 94, input: '"resolution": "480p", "duration": 8, "generate_audio": true' },
  'Kie · Seedance 2.0 Fast · 720p': { modelo: 'bytedance/seedance-2-fast', creditos: 199, input: '"resolution": "720p", "duration": 8, "generate_audio": true' }
}
export const KIE_IMAGENES: Record<string, { modelo: string; creditos: number; input: string }> = {
  'Kie · Nano Banana 2': { modelo: 'nano-banana-2', creditos: 8, input: '"resolution": "1K", "output_format": "jpg"' },
  'Kie · Nano Banana Pro': { modelo: 'nano-banana-pro', creditos: 18, input: '"resolution": "1K", "output_format": "jpg"' },
  'Kie · Nano Banana 2 Lite': { modelo: 'nano-banana-2-lite', creditos: 4, input: '' }
}

export function lineaClipsKie(opcion: string): string {
  const o = KIE_CLIPS[opcion]
  if (!o) return ''
  return `Clips: genéralos con Kie.ai, no con Google Flow: generar_kie con modelo "${o.modelo}", ${o.input} y tope ${o.creditos} (${o.creditos} créditos de Kie cada uno, ${dolares(o.creditos)}, del saldo del usuario; cómo, en video-base/KIE.md).`
}

export function lineaImagenesKie(opcion: string): string {
  const o = KIE_IMAGENES[opcion]
  if (!o) return ''
  return `Imágenes: genéralas con Kie.ai, no con Google Flow ni ChatGPT: generar_kie con modelo "${o.modelo}"${o.input ? `, ${o.input}` : ''} y tope ${o.creditos} (${o.creditos} créditos de Kie cada una, ${dolares(o.creditos)}; cómo, en video-base/KIE.md).`
}
