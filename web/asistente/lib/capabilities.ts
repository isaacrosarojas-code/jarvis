import { BACKEND, BRIDGE_HTTP_URL } from '../config'

/**
 * Con qué oye y habla JARVIS, decidido una vez al arrancar: el puente dice si su oído local (faster-whisper) sirve y si
 * hay una voz (la elegida, la propia o Piper). Si no, la cara usa el reconocimiento y la voz del navegador, para que
 * funcione igual sin nada instalado. Todo queda en esta computadora: nada va a un servicio de pago.
 */

export type Capabilities = {
  /** El oído local del puente sirve. */
  stt: boolean
  /** El puente tiene una voz para hablar. */
  tts: boolean
  /** Cuál (la voz elegida, la propia o Piper). */
  ttsName?: string | null
}

/** Browser-only until the probe says otherwise. Safe default: the app works. */
let current: Capabilities = { stt: false, tts: false }
let probed = false

/** The last known capabilities. Read synchronously by the voice and speech
 *  layers; accurate once `probeCapabilities` has resolved during boot. */
export function caps(): Capabilities {
  return current
}

export function capabilitiesProbed(): boolean {
  return probed
}

/**
 * Ask the bridge what it can do, once. Called during the boot sequence, before
 * the voice loop starts, so the first "Hey Jarvis" already uses the right
 * engine. Never throws: a failed probe simply leaves the browser fallback in
 * place, which is the correct behaviour when the bridge is unreachable.
 */
export async function probeCapabilities(): Promise<Capabilities> {
  if (BACKEND !== 'bridge') {
    // No bridge to ask. Direct mode has no server-side speech, so browser only.
    current = { stt: false, tts: false }
    probed = true
    return current
  }
  try {
    const res = await fetch(`${BRIDGE_HTTP_URL}/health`, {
      signal: AbortSignal.timeout(3000),
    })
    if (res.ok) {
      const h = (await res.json()) as { stt?: boolean; tts?: boolean; ttsName?: string | null }
      current = { stt: Boolean(h.stt), tts: Boolean(h.tts), ttsName: h.ttsName ?? null }
    }
  } catch {
    // Bridge down or slow — stay on the browser engines rather than blocking
    // boot on a health check that is only an optimisation.
  }
  probed = true
  return current
}
