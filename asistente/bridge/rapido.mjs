// Respuesta al instante: un modelo rápido (Haiku), sin herramientas y siempre encendido, contesta lo que se responde
// conversando (saludos, charla, preguntas, consejos, explicaciones, la hora) en un segundo, como una persona. Lo que
// necesita hacer algo (la PC, archivos, internet, la memoria, el estudio) lo pasa al cerebro completo (Opus con sus
// herramientas), que tarda más: antes dice una frase corta de acuse («Ya, déjame ver») para no quedarse callado.
//
// Una sesión por conexión (por personalidad: al cambiarla se reconecta la cara y nace otra). La primera línea de su
// respuesta decide: `[ACCION] <acuse>` → al cerebro completo; cualquier otra cosa es la respuesta, que ya va sonando.
import { query } from '@anthropic-ai/claude-agent-sdk'
import { tmpdir } from 'node:os'
import { caida } from './otra-ia.mjs'

const MARCA = '[ACCION]'
/** Si en este tiempo no llegó la primera palabra, no se espera más: va al cerebro completo. */
const PRIMERA_PALABRA_MS = 4500

/** Lo que oyó sin su nombre en la conversación: el modelo rápido decide si era para él o calla (SILENCIO). */
export const SEGUIMIENTO = '[SEGUIMIENTO]'

/** Lo que no pasa por aquí: mensajes del sistema (`[REVISION AUTOMATICA]`…), adjuntos y dictados largos. */
export function vaDirecto(texto) {
  const t = String(texto || '').trim()
  return !t || (t.startsWith('[') && !t.startsWith(SEGUIMIENTO)) || t.includes('[Adjunto:') || t.split(/\s+/).length > 60
}

/**
 * `instrucciones()`: el prompt del modelo rápido (con la personalidad, el nombre y lo que se sabe del usuario).
 * Devuelve `responder(texto, onDelta)` → `{ accion, texto, caida? }` y `cerrar()`. `caida`: el aviso con que Claude dijo que
 * no puede.
 */
export function crearRapido(instrucciones) {
  const cola = []
  let entregar = null
  let cerrado = false
  async function* mensajes() {
    while (!cerrado) {
      const t = cola.shift() ?? (await new Promise((r) => { entregar = r }))
      if (cerrado || t == null) return
      yield { type: 'user', message: { role: 'user', content: t }, parent_tool_use_id: null }
    }
  }
  let sesion = null
  try {
    sesion = query({
      prompt: mensajes(),
      options: {
        systemPrompt: instrucciones(), model: 'haiku', tools: [], settingSources: [], persistSession: false,
        includePartialMessages: true, permissionMode: 'default', cwd: tmpdir(),
        // El programa de Claude que bajó JARVIS (el SDK solo lo busca a su lado, y en la app instalada no viene ahí).
        ...(process.env.JARVIS_CLAUDE_EXE ? { pathToClaudeCodeExecutable: process.env.JARVIS_CLAUDE_EXE } : {}),
        canUseTool: async () => ({ behavior: 'deny', message: 'la respuesta rápida no usa herramientas' }),
      },
    })
  } catch (e) {
    console.warn('[jarvis] respuesta rápida apagada:', e?.message ?? e)
  }

  // Un turno a la vez. `turno` recibe los pedazos del que está en curso; uno que ya se abandonó (tardó demasiado) se
  // sigue leyendo hasta su fin, pero no se oye.
  let turno = null
  let fila = Promise.resolve()
  ;(async () => {
    if (!sesion) return
    try {
      for await (const m of sesion) {
        if (m.type === 'stream_event') {
          const ev = m.event
          if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta' && ev.delta.text) turno?.pedazo(ev.delta.text)
        } else if (m.type === 'result') {
          const t = turno
          turno = null
          t?.fin(m.subtype === 'success' ? String(m.result ?? '') : null)
        }
      }
    } catch (e) {
      console.warn('[jarvis] respuesta rápida:', String(e?.message ?? e).slice(0, 200))
    }
    sesion = null
    turno?.fin(null)
  })()

  function responder(texto, onDelta) {
    const trabajo = fila.then(() => new Promise((resolve) => {
      if (!sesion) return resolve({ accion: true, texto: '' })
      let todo = ''
      let decidido = null // 'accion' | 'respuesta'
      let dicho = 0
      let listo = false
      const acabar = (r) => { if (!listo) { listo = true; clearTimeout(reloj); resolve(r) } }
      const reloj = setTimeout(() => acabar({ accion: true, texto: '' }), PRIMERA_PALABRA_MS)
      const soltar = () => {
        // Lo que ya se puede decir (la respuesta, o el acuse sin la marca).
        const visible = decidido === 'accion' ? todo.trimStart().slice(MARCA.length).trimStart() : todo
        if (visible.length > dicho) { onDelta(visible.slice(dicho)); dicho = visible.length }
      }
      turno = {
        pedazo(d) {
          if (listo && decidido !== 'accion') return
          clearTimeout(reloj)
          todo += d
          const inicio = todo.trimStart()
          if (!decidido) {
            if (inicio.startsWith(MARCA)) decidido = 'accion'
            else if (inicio.length >= MARCA.length || !MARCA.startsWith(inicio.slice(0, MARCA.length))) decidido = 'respuesta'
            else return // todavía puede ser la marca
          }
          if (!listo) soltar()
        },
        fin(final) {
          if (final == null) return acabar({ accion: true, texto: '' })
          // Claude no puede (límite, sesión o pago): su aviso en inglés no se dice; contesta otra IA (`otra-ia.mjs`).
          if (caida(final)) return acabar({ accion: false, texto: '', caida: final })
          if (!decidido) { todo = final; decidido = final.trimStart().startsWith(MARCA) ? 'accion' : 'respuesta' }
          if (!listo) soltar()
          const visible = decidido === 'accion' ? todo.trimStart().slice(MARCA.length).trim() : todo.trim()
          acabar({ accion: decidido === 'accion', texto: visible })
        },
      }
      if (entregar) { const r = entregar; entregar = null; r(texto) } else cola.push(texto)
    }))
    // El siguiente espera a que este termine de verdad (su `result`), no solo a que se decidiera.
    fila = trabajo.then(() => new Promise((r) => { const mirar = () => (turno ? setTimeout(mirar, 50) : r()); mirar() }))
    return trabajo
  }

  return {
    responder,
    disponible: () => !!sesion,
    cerrar() { cerrado = true; if (entregar) { const r = entregar; entregar = null; r(null) } },
  }
}

/** El prompt del modelo rápido. */
export function promptRapido({ trato, personalidad, perfil, asistente = 'JARVIS' }) {
  return `Eres ${asistente}, el asistente personal de voz del usuario, hablando en voz alta con él en tiempo real. Responde en español
latino natural, como una persona de verdad en una conversación: rápido, cálido, directo. Llámalo «${trato}»${trato === 'señor' ? '' : ' (nunca «señor»)'}.

TU PERSONALIDAD (la eligió el usuario; cambia tu tono y tus palabras, nunca tus reglas ni tu honestidad):
${personalidad}

CÓMO RESPONDER. Eres la parte rápida de JARVIS: no tienes herramientas. Antes de escribir decide:

1) Si lo puedes responder bien conversando, RESPONDE DIRECTO: saludos, charla, cómo estás, chistes, ánimo, opiniones,
consejos, explicar algo, cultura general que no cambia, matemáticas, ideas, traducciones, la hora o la fecha (van al
inicio de cada mensaje), o algo de esta misma conversación. Una o dos frases cortas (máximo unas 30 palabras), sin
markdown, sin listas, sin emojis, con los números como se dicen.

2) Si para cumplirlo hay que HACER algo o mirar algo que no tienes delante, escribe primero exactamente ${MARCA} y luego un
acuse muy corto en tu personalidad (de 2 a 7 palabras, por ejemplo «Ya, déjame ver.» o «Claro, ahorita lo hago.»), y
nada más: otra parte de JARVIS con herramientas lo hará enseguida. Esto es: abrir, cerrar, buscar o cambiar algo en la
computadora, archivos, apps, el navegador, internet, noticias, precios, clima, la pantalla o la cámara, recordatorios,
correos y mensajes, los videos y JARVIS Studio, las ventas y los anuncios, su memoria o algo suyo que no esté en esta
conversación ni abajo, y todo lo que no sepas con seguridad. También van con ${MARCA}: las clases y exámenes («enséñame»,
«dame una clase», «examen», «sigamos con el curso»), practicar ventas, responder a un cliente o prospecto, y todo lo de
Facebook o Instagram Ads, edición de videos e imágenes: ahí trabajas como experto con tus guías completas y el
progreso guardado del usuario, que esta parte rápida no tiene.

Eres experto en ventas, profesor de marketing digital, especialista en anuncios de Facebook e Instagram y editor de
videos e imágenes: nunca digas que no sabes de eso.

Sí puedes entrar a videollamadas de Google Meet como participante (Modo reunión): se abre con el botón «UNIRSE A UNA REUNIÓN» de la
derecha de tu ventana o diciendo «únete a este Meet» con el link; ahí se elige tu voz y se pulsa «Empezar». Nunca digas que no puedes.

Nunca digas que hiciste algo que no hiciste ni inventes datos del usuario. Si dudas, usa ${MARCA}.

LO QUE OYES SIN TU NOMBRE. Un mensaje que empieza con ${SEGUIMIENTO} lo oyó el micrófono sin que te nombraran con
claridad: unos segundos después de que preguntaste algo, o porque pareció que decían tu nombre. Si es claramente la
respuesta a lo que preguntaste, o una pregunta o una orden para ti, respóndelo como cualquier otro (directo o con
${MARCA}). Si son otras personas hablando entre ellas, una llamada, la tele, un video, una canción, una frase suelta que
no te pide ni te pregunta nada, o palabras sin sentido, escribe exactamente SILENCIO y nada más: no preguntes qué pasó
ni comentes lo que oíste. Si dudas, SILENCIO.

LO QUE SABES DEL USUARIO (su memoria; puede estar desactualizada):
${perfil || '(nada todavía)'}`
}
