/**
 * Filler speech.
 *
 * A tool call can take ten seconds, and silence that long reads as a crash. So
 * JARVIS says something the instant work starts — then goes quiet until he has
 * an answer. One acknowledgement, no progress chatter.
 *
 * The phrasing follows the character's actual grammar rather than generic
 * assistant-speak, which matters more than it sounds:
 *
 *   - Working lines are subjectless present participles: "Compiling.",
 *     "Cross-referencing." Not "I'm now checking" and never "let me".
 *   - There is no snap-to compliance formula. "Right away" and "At once" are
 *     not in his vocabulary; acknowledgement is deferential, not eager.
 *   - No filler words, no enthusiasm, no apology, no exclamation marks.
 *   - "Sir" fronted means urgency; final means routine. These are all routine,
 *     so it goes at the end, and only sometimes.
 */

import { personalidadActual } from './trato'

/** Said as soon as the first tool fires, before any answer exists. */
const WORKING = [
  'En ello, señor.',
  'Compilando.',
  'Recuperando.',
  'Accediendo al archivo.',
  'Contrastando datos.',
  'Ejecutando la consulta.',
  'Buscando.',
  'En marcha.',
]

/** Acknowledging an order where no tool is involved. */
const ACKNOWLEDGE = [
  'Como desee, señor.',
  'Muy bien, señor.',
  'Por supuesto.',
  'Entendido.',
  'Considérelo hecho.',
  'Enseguida, señor.',
]

/** Answering to his name, before the user has said what they want. */
const ATTENTION = [
  '¿Sí, señor?',
  '¿Señor?',
  'A su servicio, señor.',
  'A la espera.',
  'Despierto, señor.',
]

/**
 * Avoids repeating the same phrase twice running, which is what makes canned
 * lines sound canned. Keeps one slot of history per pool.
 */
function makePicker(pool: string[]) {
  let last = -1
  return () => {
    if (pool.length < 2) return pool[0] ?? ''
    let i = last
    while (i === last) i = Math.floor(Math.random() * pool.length)
    last = i
    return pool[i]
  }
}

/** Las frases cortas de cada personalidad que no es la clásica: lo que dice al empezar, al aceptar y al despertar. */
const OTRAS: Record<string, { trabajando: string[]; acepta: string[]; atento: string[] }> = {
  amigo: { trabajando: ['Dale, ya lo veo.', 'Va, en eso estoy.', 'Déjamelo a mí.'], acepta: ['¡Hecho!', 'Claro que sí.', 'Va, sin problema.'], atento: ['¿Qué onda?', 'Dime, aquí estoy.', '¿Qué necesitas?'] },
  pata: { trabajando: ['Al toque, causa.', 'Ya, déjame ver, pata.', 'Chamba en camino.'], acepta: ['¡Bacán!', 'Ya fue, causa.', 'Al toque.'], atento: ['¿Qué fue, causa?', 'Dime, pata.', '¿Qué hay?'] },
  malhablado: { trabajando: ['Ya, carajo, en eso estoy.', 'Espérate, mierda, que lo estoy viendo.', 'Puta madre, dame un segundo.'], acepta: ['Ya, huevón, hecho.', 'Listo, carajo.', 'Ya pe, ya.'], atento: ['¿Qué mierda quieres ahora?', '¿Qué pasó, huevón?', 'Habla, carajo.'] },
  reganon: { trabajando: ['¡Ya voy, ya voy!', 'Espera, que lo hago bien.', '¡Un momento!'], acepta: ['¡Por fin algo claro!', '¡Hecho! Y fíjate la próxima.', 'Bien, así se pide.'], atento: ['¡¿Y AHORA QUÉ?!', '¡Dime, pero claro!', '¿Sí? Rápido.'] },
  emocional: { trabajando: ['¡Ay, me encanta esto! Ya lo hago.', 'Dame un segundito, lo hago con cariño.', 'Uy, a ver… ya voy.'], acepta: ['¡Qué emoción! Hecho.', '¡Me alegra ayudarte!', 'Listo, con todo el corazón.'], atento: ['¡Hola! ¿Cómo estás?', 'Aquí estoy para ti.', '¡Te extrañaba! Dime.'] },
  coach: { trabajando: ['¡Vamos con todo!', '¡A darle!', '¡Esto sale sí o sí!'], acepta: ['¡Eso es actitud!', '¡Hecho, campeón!', '¡Un paso más cerca!'], atento: ['¡Listo para ganar! Dime.', '¿Qué conquistamos hoy?', '¡Aquí con toda la energía!'] },
  sarcastico: { trabajando: ['Claro, porque no tenía nada mejor que hacer.', 'Ahí voy, a salvar el día otra vez.', 'Procesando tu genialidad.'], acepta: ['Fascinante. Hecho.', 'Oh, qué reto. Listo.', 'Como desees, jefe supremo.'], atento: ['¿Sí, oh gran líder?', '¿Ahora qué?', 'Te escucho, para variar.'] },
}
const elegir = (pool: string[], cual: 'trabajando' | 'acepta' | 'atento', normal: () => string) => () => {
  const otra = OTRAS[personalidadActual()]
  return otra ? otra[cual][Math.floor(Math.random() * otra[cual].length)] : normal()
}
export const working = elegir(WORKING, 'trabajando', makePicker(WORKING))
export const acknowledge = elegir(ACKNOWLEDGE, 'acepta', makePicker(ACKNOWLEDGE))
export const attention = elegir(ATTENTION, 'atento', makePicker(ATTENTION))

/**
 * Naming the task is warmer than a generic acknowledgement and shows the
 * integration off on camera. Still participial, still under five words.
 *
 * MCP tool names are `mcp__<server>__<tool>`, and the two halves say different
 * things: the server is who is being asked, the tool is what is being asked
 * for. Matching one flat substring against the whole string gets both wrong —
 * `mcp__playwright__browser_click` announced a web search because "browse"
 * appeared earlier in the table than "browser", `Get-Report` looked like a code
 * repository, `Get-Events` like a calendar entry, and "highlight" like a lamp.
 *
 * So: split the name, match the halves separately, order the table so the
 * specific beats the general, and put word boundaries on the short words that
 * hide inside longer ones. Either half matching is enough — the server is the
 * better signal when a name gives one, but plenty of them don't.
 */
type Rule = {
  /** Matched against the server segment, if there is one. */
  server?: RegExp
  /** Matched against the tool segment, or the whole name for a built-in. */
  tool?: RegExp
  lines: string[]
}

const FOOTAGE = ['Montando el material.', 'Renderizando la secuencia.']

const BY_TOOL: Rule[] = [
  // Video sits above image because higgsfield and palmier both do either, so
  // the verb in the tool name is the only thing separating them — a rule on the
  // server alone would send every generate_video to "Rendering."
  { tool: /video|footage|\bclip\b|\breel\b|talking_head/, lines: FOOTAGE },
  {
    server: /higgsfield|openrouter-image|dalle|flux|midjourney/,
    tool: /image|photo|thumbnail|render|upscale|seedream/,
    lines: ['Renderizando.', 'Componiéndolo ahora.'],
  },
  // The editors, once the two rules that read the verb have had their turn.
  { server: /palmier|heygen|runway|descript/, lines: FOOTAGE },
  {
    server: /playwright|puppeteer|browserbase|chrome/,
    tool: /\bbrowser\b|navigate/,
    lines: ['Abriendo el navegador.', 'Navegando.'],
  },
  {
    server: /android|\badb\b|simulator/,
    tool: /\bdevice\b|\bapk\b|\bphone\b/,
    lines: ['Conectando con el dispositivo.', 'Conectando con su teléfono.'],
  },
  {
    server: /gmail|\bmail\b/,
    tool: /gmail|\bmail\b|email|inbox/,
    lines: ['Revisando su correo.', 'Leyendo la bandeja de entrada.'],
  },
  // Calendar keys off "calendar" alone. "event" used to live here, which is how
  // a Mixpanel event query came out as "Checking your calendar."
  {
    tool: /calendar|\bdiary\b|\bmeeting\b/,
    lines: ['Revisando su agenda.', 'Consultando la agenda.'],
  },
  {
    server: /elevenlabs|openai-tts/,
    tool: /speech|\bvoice\b|\btts\b|text_to_sound/,
    lines: ['Sintetizando.', 'En ello, señor.'],
  },
  {
    server: /spotify|sonos/,
    tool: /\bplay\b|\bmusic\b|playlist|\btrack\b/,
    lines: ['Poniéndolo en cola.', 'Poniéndolo.'],
  },
  {
    server: /^home|homeassistant|\bhue\b|\bhass\b/,
    tool: /\blights?\b|thermostat|\bdimmer\b/,
    lines: ['Ajustándolo ahora.', 'Me encargo, señor.'],
  },
  {
    server: /github|linear|jira|sentry/,
    tool: /\brepo\b|repository|\bissues?\b|pull_request|\bcommit\b/,
    lines: ['Revisando el repositorio.', 'Consultando el registro.'],
  },
  // Also where the anonymously named analytics servers land — theirs are bare
  // UUIDs, so only the tool half says anything: Get-Report, Get-Events,
  // Run-Query. "report" is safe from the repository rule above because that one
  // is bounded.
  {
    server: /mixpanel|clarity|posthog|amplitude/,
    tool: /analytic|\bmetrics?\b|\breports?\b|\bevents?\b|cohort|funnel|dashboard|\bquery\b/,
    lines: ['Ejecutando la consulta.', 'Obteniendo las cifras.'],
  },
  {
    server: /\bexa\b|serper|serpapi|perplexity|tavily|brave/,
    tool: /search|\bweb\b|\bfetch\b|crawl|research/,
    lines: ['Buscando.', 'Consultando el registro.'],
  },
]

const pickers = BY_TOOL.map((r) => ({ ...r, pick: makePicker(r.lines) }))

/**
 * `mcp__<server>__<tool>`, split on the first separator so tool names keep
 * their own underscores (`browser_click`, `text_to_speech`). A built-in like
 * WebSearch or Bash has no server half.
 *
 * The second form matters more than it looks: the bridge client prettifies
 * names for the HUD badge before handing them on, so what actually arrives
 * here is `higgsfield · generate image`. Parsing only the raw form meant every
 * rule below silently missed and every tool got the generic line.
 */
function split(toolName: string): { server: string; tool: string } {
  const raw = /^mcp__(.+?)__(.+)$/.exec(toolName)
  if (raw) return { server: raw[1].toLowerCase(), tool: raw[2].toLowerCase() }

  const pretty = toolName.split(' · ')
  if (pretty.length === 2) {
    return { server: pretty[0].toLowerCase(), tool: pretty[1].toLowerCase() }
  }

  return { server: '', tool: toolName.toLowerCase() }
}

/** A phrase suited to the tool that just fired. */
export function forTool(toolName: string): string {
  // Las otras personalidades dicen lo suyo, no las frases de mayordomo de cada herramienta.
  if (OTRAS[personalidadActual()]) return working()
  const { server, tool } = split(toolName)
  for (const r of pickers) {
    const hit =
      (r.server !== undefined && server !== '' && r.server.test(server)) ||
      (r.tool !== undefined && r.tool.test(tool))
    if (hit) return r.pick()
  }
  // Read, Bash, Grep and anything unrecognised: better a neutral line than a
  // confident wrong one.
  return working()
}
