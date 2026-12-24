// JARVIS no depende de una sola IA. La voz y las reuniones piensan con Claude; cuando Claude no puede (límite de uso,
// sesión vencida o pago pendiente), contesta otra IA que el usuario tenga conectada (ChatGPT, Gemini, Grok…). La elige y
// la llama la app (`/api/ia/responder`, `server/ias.ts`), que tiene las cuentas. Esa otra solo conversa: las manos de
// JARVIS (la PC, el navegador, los archivos) siguen siendo de Claude, y lo dice en vez de fingir que lo hizo.

/** Los mismos motivos que `server/ias.ts` (un test comprueba que digan lo mismo). */
const CAIDAS = [
  ['pago', /payment is past due|can.?t use your .{0,20}subscription|credit balance is too low|insufficient_quota|exceeded your current quota|billing_error/i],
  ['sesion', /reached its time limit|cannot be renewed|auth login|not logged in|login expired|please run \/login|oauth (session|token).*(expired|revoked)|invalid api key|authentication[_ ]error|^conecta tu cuenta/i],
  ['limite', /hit your .*limit|usage limit|out of (extra )?usage|rate.?limit reached|límite de (uso|tu plan)/i],
]
const POR = { pago: 'tu suscripción de Claude tiene un pago pendiente', sesion: 'la sesión de Claude se venció', limite: 'Claude llegó a su límite de uso' }

/** Por qué cayó, si el texto entero es un aviso de Claude: corto, para no confundirlo con una respuesta que cite esas palabras. */
export function caida(texto) {
  const t = String(texto ?? '').trim()
  if (!t || t.length > 400) return null
  return CAIDAS.find(([, r]) => r.test(t))?.[0] ?? null
}

/** Tras caerse, este rato va directo a la otra: probar Claude en cada frase solo haría esperar. */
const DESCANSA_MS = 10 * 60_000
let actual = null // { motivo, hasta, aviso, avisado }
export const claudeCaido = () => (actual && Date.now() < actual.hasta ? actual.motivo : null)
export function cayoClaude(motivo, aviso = '') {
  const seguido = actual && actual.motivo === motivo && Date.now() - actual.hasta < 60 * 60_000
  actual = { motivo, hasta: Date.now() + DESCANSA_MS, aviso, avisado: !!seguido && actual.avisado }
}
export const volvioClaude = () => { actual = null }

/**
 * Le pregunta a la otra IA. `{ texto, ia }`, o `null` si no hay otra conectada o tampoco pudo. `anuncio: true`: la primera
 * vez dice que cambió de IA y por qué, para que el usuario lo arregle.
 */
export async function preguntarOtra({ instruccion, texto, anuncio = false }) {
  try {
    const r = await fetch(`http://127.0.0.1:${process.env.JARVIS_APP_PORT || 4848}/api/ia/responder`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ instruccion: String(instruccion).slice(0, 24_000), texto: String(texto).slice(0, 80_000), sinClaude: actual ? { motivo: actual.motivo, aviso: actual.aviso } : undefined }),
      signal: AbortSignal.timeout(100_000),
    })
    if (!r.ok) return null
    const { respuesta, ia } = await r.json()
    if (!respuesta) return null
    const decirlo = anuncio && actual && !actual.avisado
    if (decirlo) actual.avisado = true
    return { ia, texto: decirlo ? `Te contesto con ${ia}, porque ${POR[actual.motivo]}. ${respuesta}` : respuesta }
  } catch {
    return null
  }
}

/** Lo que se le añade a las instrucciones de la voz: esta IA conversa, no hace. */
export const SIN_MANOS = `

AHORA MISMO no tienes herramientas: solo puedes conversar. Responde siempre directo, en una o dos frases, sin ninguna
marca entre corchetes. Si te piden hacer algo (abrir, buscar, escribir, publicar, mirar la pantalla), di con honestidad que
eso vuelve cuando vuelva Claude y ofrece lo que sí puedes: explicarlo, redactarlo o dejarlo pensado. Nunca digas que
hiciste algo.`

/**
 * Lo que se le pide a «Mi equipo» (`server/oficina.ts`): `reunion` («reunión con mi equipo») o `como` («¿cómo va mi
 * equipo?»); `null` si es de otra cosa. Lo contesta la app con lo que hay, sin gastar ninguna IA.
 */
export function paraElEquipo(texto) {
  const t = texto.toLowerCase()
  if (!/\b(?:mi|el|del) equipo\b/.test(t)) return null
  if (/\b(?:reuni[oó]n|re[uú]ne|junta)\b/.test(t)) return 'reunion'
  return /c[oó]mo (?:va|van|est[aá]|anda)|qu[eé] (?:dice|hizo|hace|falta|necesita|hay)|informe|resumen|novedades/.test(t) ? 'como' : null
}
/** Lo que cuenta la coordinadora ahora: `null` si la app no contesta. */
export async function deMiEquipo() {
  try {
    const r = await fetch(`http://127.0.0.1:${process.env.JARVIS_APP_PORT || 4848}/api/oficina`, { signal: AbortSignal.timeout(15000) })
    return r.ok ? ((await r.json()).informes ?? null) : null
  } catch {
    return null
  }
}

/** Los pendientes viven en la app (`server/seguimiento.ts`): `null` si no contesta. */
export async function deSeguimiento(que, datos) {
  try {
    const r = await fetch(`http://127.0.0.1:${process.env.JARVIS_APP_PORT || 4848}/api/seguimiento/${que}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(datos), signal: AbortSignal.timeout(5000),
    })
    return r.ok ? await r.json() : null
  } catch {
    return null
  }
}
