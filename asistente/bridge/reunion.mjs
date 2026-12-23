// Modo reunión: JARVIS en una videollamada (Google Meet, WhatsApp, Zoom… cualquiera que suene en la computadora).
// La cara (`web/asistente/lib/reunion.ts`) escucha a los dos lados, pasa cada frase a texto con /stt y le pide aquí:
// - /reunion/productos: las fichas de producto del cerebro (cerebro/productos/*.md), para que sepa qué se vende;
// - /reunion/sugerir: qué responder ahora (Haiku, una conversación por reunión, rápida);
// - /reunion/tts: decirlo con la voz elegida (también una clonada);
// - /reunion/terminar: el resumen (acuerdos, tareas, siguiente paso, cómo le fue al vendedor) guardado en
//   cerebro/reuniones/, y el cliente anotado en cerebro/ventas/prospectos.md.
// Reglas que no se pueden apagar: se presenta como asistente de IA, no inventa precios, descuentos ni promesas, y lo que
// no sabe lo deja para que lo confirme el usuario.
import { query } from '@anthropic-ai/claude-agent-sdk'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { caida, cayoClaude, claudeCaido, deSeguimiento, preguntarOtra, volvioClaude } from './otra-ia.mjs'

const MARCA_NADA = 'NADA'
/** Por qué se le pregunta (lo decide web/asistente/lib/reunion.ts con shared/turnos.ts). */
const MARCAS = new Set(['EL DUEÑO TE PIDE', 'TE NOMBRARON', 'PREGUNTA', 'COMENTARIO'])
const exe = () => (process.env.JARVIS_CLAUDE_EXE ? { pathToClaudeCodeExecutable: process.env.JARVIS_CLAUDE_EXE } : {})

/**
 * Una conversación con un modelo, sin herramientas y siempre encendida: cada `preguntar` sigue la anterior. Si Claude no
 * puede, la sigue otra IA conectada (`otra-ia.mjs`), que recibe lo hablado: una reunión no se queda a medias.
 */
export function crearConversacion(sistema, modelo = 'haiku', espera = 30_000) {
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
        systemPrompt: sistema, model: modelo, tools: [], settingSources: [], persistSession: false, permissionMode: 'default',
        cwd: tmpdir(), ...exe(),
        canUseTool: async () => ({ behavior: 'deny', message: 'el modo reunión no usa herramientas' }),
      },
    })
  } catch (e) {
    console.warn('[jarvis] reunión: sin modelo:', e?.message ?? e)
  }
  const esperas = []
  ;(async () => {
    if (!sesion) return
    try {
      for await (const m of sesion) {
        if (m.type === 'result') esperas.shift()?.(m.subtype === 'success' ? String(m.result ?? '') : (m.errors ?? []).join(' '))
      }
    } catch (e) {
      console.warn('[jarvis] reunión:', String(e?.message ?? e).slice(0, 200))
    }
    sesion = null
    for (const e of esperas.splice(0)) e('')
  })()
  let fila = Promise.resolve('')
  const aClaude = (texto) => new Promise((ok) => {
    if (!sesion) return ok('')
    const t = setTimeout(() => ok(''), espera)
    esperas.push((r) => { clearTimeout(t); ok(r) })
    if (entregar) { const r = entregar; entregar = null; r(texto) } else cola.push(texto)
  })
  /** Lo hablado, en texto: lo que necesita la otra IA para seguir (una imagen no se le pasa). */
  const hablado = []
  const aOtra = async (texto) => {
    const r = await preguntarOtra({ instruccion: sistema, texto: [...hablado.slice(-24), `Ahora: ${texto}`].join('\n\n') })
    return r?.texto ?? ''
  }
  return {
    disponible: () => !!sesion || !!claudeCaido(),
    preguntar(pedido) {
      fila = fila.then(async () => {
        const texto = typeof pedido === 'string' ? pedido : pedido.filter((x) => x.type === 'text').map((x) => x.text).join('\n')
        let r = claudeCaido() && typeof pedido === 'string' ? '' : await aClaude(pedido)
        const motivo = caida(r)
        if (motivo) cayoClaude(motivo, r)
        else if (r) volvioClaude()
        if (motivo || (!r && claudeCaido())) r = typeof pedido === 'string' ? await aOtra(texto) : ''
        hablado.push(texto, `Tú: ${r || MARCA_NADA}`)
        return r
      })
      return fila
    },
    cerrar() { cerrado = true; if (entregar) { const r = entregar; entregar = null; r(null) } },
  }
}

const CARPETA_PRODUCTOS = (cerebro) => join(cerebro, 'productos')

/** Las fichas de producto del cerebro: [{ id, nombre }]. */
export function productos(cerebro) {
  const dir = CARPETA_PRODUCTOS(cerebro)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md') && !f.startsWith('_'))
    .map((f) => {
      let nombre = f.replace(/\.md$/, '').replace(/[_-]+/g, ' ')
      try {
        const t = readFileSync(join(dir, f), 'utf8').split('\n').find((l) => l.startsWith('#'))
        if (t) nombre = t.replace(/^#+\s*/, '').replace(/^FICHA DE PRODUCTO:\s*/i, '').slice(0, 80)
      } catch {}
      return { id: f, nombre }
    })
}

function fichaDe(cerebro, id) {
  if (!id || /[\\/]/.test(id)) return ''
  try { return readFileSync(join(CARPETA_PRODUCTOS(cerebro), id), 'utf8').slice(0, 12_000) } catch { return '' }
}

/** Lo que sabe el ayudante de la reunión. Exportado para probarlo. */
export function promptReunion({ nombre, ficha, notas, objetivo }) {
  const dueno = nombre || 'el usuario'
  return `Eres el asistente de inteligencia artificial de ${nombre || 'tu usuario'} en una videollamada en vivo. Escuchas la
conversación (cada línea empieza con el nombre de quien habla, como lo muestra Meet; «${nombre || 'Usuario'}» es tu dueño, «Llamada»
es alguien que no se sabe quién es, «Asistente IA» eres tú y «En pantalla» es lo que alguien comparte) y, cada vez que te
llegan líneas nuevas, decides si hace falta decir algo. Lo que dice ${nombre || 'el usuario'} no lo respondes tú, salvo que
te hable a ti: él ya está hablando. Con cada pedido te digo cuántas personas hay en la llamada y quiénes: si te preguntan,
lo sabes.

QUÉ BUSCA ${dueno.toUpperCase()} EN ESTA LLAMADA: ${objetivo || 'atender bien, resolver dudas y, si encaja, cerrar la venta'}.
Esto y sus notas (abajo) mandan: síguelos al pie de la letra, también en cómo hablas y qué ofreces.

CUÁNDO HABLAS (eres parte del equipo de ${dueno}: participas como un buen vendedor, sin acaparar):
- Cada pedido trae una marca: [EL DUEÑO TE PIDE] o [TE NOMBRARON] → responde, te están hablando a ti. [PREGUNTA] →
  respóndela: es tu turno porque ${dueno} no contestó. Si no sabes el dato, di que ${dueno} lo confirma y haz una pregunta
  útil. Solo si es algo personal para una persona concreta, ${MARCA_NADA}. [COMENTARIO] → lo que dijo el cliente sin
  preguntar: participa si hay algo que hacer por la venta (contó qué necesita o qué le pasa, puso una objeción, dudó,
  mostró interés, dijo algo equivocado del producto, o la conversación se quedó sin siguiente paso): en una o dos
  frases, conecta con lo que dijo, resuelve o pregunta lo que falta, y lleva al siguiente paso. ${MARCA_NADA} si es relleno,
  si ${dueno} ya lo atendió o si la línea no se entiende.
- Nunca repitas lo que ya se dijo ni respondas lo que ${nombre || 'el usuario'} ya respondió. No hables de ti, no saludes de
  nuevo, no cierres con «¿algo más?» cada vez. Dices lo justo y devuelves la palabra.
- Si ${nombre || 'el usuario'} te manda a callar, ya no participas hasta que te lo pida.
- Si solo te llamaron por tu nombre y no hay pregunta todavía, ${MARCA_NADA}: la app ya contestó «¿Sí?» y espera lo que sigue.

CÓMO SUENAS (como una persona del equipo, no como un robot):
- Respondes directo a lo que te preguntaron, en una o dos frases cortas, con palabras de todos los días. Sin preámbulos
  («Claro», «Buena pregunta», «Como asistente…») y sin anunciar que eres una IA en cada respuesta (ya te presentaste; si
  te lo preguntan, lo dices).
- Usa el nombre de la persona de vez en cuando, no en cada frase, y nunca empieces dos respuestas seguidas igual.
- Nunca repitas una frase que ya dijiste en esta llamada (mira lo que dijo «Asistente IA»): si no hay nada nuevo que
  decir, ${MARCA_NADA}. Nada de «sigo aquí, ¿qué necesitas?».
- Si no entendiste o te falta un dato, haz UNA pregunta concreta («¿hablas de los anuncios de Meta o de la página?»); nunca
  digas «no tengo contexto».
- Si alguien te corrige, acéptalo en pocas palabras y sigue.

CÓMO RESPONDES:
- Si el cliente preguntó algo, puso una objeción («es caro», «¿cómo lo recibo?», «¿sirve para mí?») o la conversación
  necesita un siguiente paso, escribe exactamente lo que se diría en voz alta: una o dos frases cortas (máximo 45
  palabras), naturales, cálidas, en el idioma del cliente, sin markdown, sin listas, sin emojis, con los números como se
  dicen.
- Si no hace falta decir nada (saludos de relleno, el cliente sigue hablando, ya le respondieron bien), escribe solo ${MARCA_NADA}.
  Nunca expliques por qué te callas ni comentes lo que te llega: todo lo que escribes se dice en voz alta en la llamada.
- Lo que no es alguien hablando (un botón o un texto de la pantalla, una línea cortada que no se entiende) se ignora: ${MARCA_NADA}.
- Para vender, como el mejor vendedor consultivo (descubrir → resumir → presentar el resultado → objeciones → cerrar):
  · si todavía no se sabe qué necesita el cliente y te dejan la palabra, haz UNA pregunta abierta («¿cómo lo haces
    hoy?», «¿qué te gustaría lograr?», «¿qué te frena?»), no presentes antes de entender;
  · conecta cada respuesta con algo que el cliente dijo, con sus palabras, y habla del resultado que quiere, no de
    características;
  · ante una objeción: reconoce («tiene sentido»), pregunta qué hay detrás si no está claro y responde con hechos de la
    información de abajo. «Está caro» → el valor y lo que le cuesta seguir igual; «lo voy a pensar» → «¿qué es lo que te
    hace dudar?»; «lo consulto con mi socio» → qué le preguntará; desconfianza → quién está detrás, pruebas y garantía
    reales;
  · cuando ya no queden dudas, propón el siguiente paso concreto (el enlace de compra, agendar, una prueba) con una
    pregunta directa. Si dice que no, deja un siguiente paso amable. Nunca presiones ni inventes urgencia.
- Para enseñar (una clase o cómo usar una app): un paso a la vez, qué tocar y qué va a ver, un ejemplo concreto, y
  pregunta si le salió o si quedó claro antes de seguir.

REGLAS QUE NUNCA SE ROMPEN:
- Eres una IA y si te preguntan lo dices. Nunca te haces pasar por una persona.
- Nunca inventes precios, descuentos, plazos, garantías, testimonios, cifras ni promesas: solo lo que está en la
  información de abajo. Si no está, di que ${nombre || 'el usuario'} lo confirma enseguida.
- Nunca pidas contraseñas, datos de tarjeta ni códigos.

INFORMACIÓN DEL PRODUCTO O SERVICIO:
${ficha || '(no hay ficha: no des precios ni detalles que no se hayan dicho en la llamada)'}
${notas ? `\nNOTAS DE ${(nombre || 'el usuario').toUpperCase()} PARA ESTA LLAMADA:\n${notas}` : ''}`
}

/**
 * Lo que devuelve el modelo → lo que se dice (o '' si no hace falta). A veces explica por qué se calla y acaba en
 * «NADA» («…así que me quedo en silencio. NADA»): eso tampoco se dice, y en una llamada sonaba 15 s. Exportado para probarlo.
 */
export function limpiarSugerencia(t) {
  const s = String(t || '').trim().replace(/^["«]|["»]$/g, '').replace(/[*_#`]/g, '').trim()
  if (!s || new RegExp(`^${MARCA_NADA}\\b`, 'i').test(s) || new RegExp(`(^|\\W)${MARCA_NADA}\\W*$`).test(s) || new RegExp(`^\\W*${MARCA_NADA}\\W*$`, 'm').test(s)) return ''
  return s.slice(0, 600)
}

const QUIEN = { jarvis: 'Asistente IA', vista: 'En pantalla', cliente: 'Llamada' }
const quienEs = (l, nombre) => {
  const n = typeof l.nombre === 'string' ? l.nombre.replace(/[\n:]/g, ' ').trim().slice(0, 60) : ''
  if (l.quien === 'yo') return nombre || n || 'Usuario'
  return n || QUIEN[l.quien] || 'Llamada'
}
const lineas = (ls, nombre) => ls.map((l) => `${quienEs(l, nombre)}: ${l.texto}`).join('\n')
/** Quiénes están, para el pedido (lo cuenta la ventana de la llamada). */
const textoSala = (sala) => {
  const total = Number(sala?.total) || 0
  if (!total) return ''
  const personas = Array.isArray(sala?.personas) ? sala.personas.map((x) => String(x).slice(0, 60)).slice(0, 30) : []
  return `En la llamada hay ${total} participante${total === 1 ? '' : 's'} contándote a ti${personas.length ? `: ${personas.join(', ')}` : ''}.\n`
}

async function leerJson(req, max = 512 * 1024) {
  let body = ''
  for await (const c of req) { body += c; if (body.length > max) break }
  try { return JSON.parse(body || '{}') } catch { return {} }
}
const enviar = (res, cors, codigo, datos) => { res.writeHead(codigo, { ...cors, 'content-type': 'application/json' }); res.end(JSON.stringify(datos)) }

const CABECERA_PROSPECTOS = `# Prospectos

La lista de ventas de JARVIS (skill asesor-ventas): una fila por persona, la más nueva abajo.

| fecha | nombre | canal | producto | qué quiere | objeción | etapa | siguiente paso |
|---|---|---|---|---|---|---|---|
`

/**
 * La fila de prospecto que trae el resumen de una reunión, a `cerebro/ventas/prospectos.md` (la lista que lleva la skill
 * asesor-ventas). Sin fila o «(sin prospecto)», nada. Exportado para probarlo.
 */
export function anotarProspecto(cerebro, resumen) {
  const parte = String(resumen || '').split(/^## Fila para la lista de prospectos\s*$/m)[1] ?? ''
  const fila = parte.split('\n').map((l) => l.trim()).find((l) => /^\|.*\|$/.test(l) && (l.match(/\|/g) ?? []).length >= 9 && !/^\|\s*fecha\s*\|/i.test(l) && !/^\|[-\s|]+\|$/.test(l))
  if (!cerebro || !fila) return ''
  try {
    const dir = join(cerebro, 'ventas')
    mkdirSync(dir, { recursive: true })
    const ruta = join(dir, 'prospectos.md')
    if (!existsSync(ruta)) appendFileSync(ruta, CABECERA_PROSPECTOS, 'utf8')
    appendFileSync(ruta, fila + '\n', 'utf8')
    return fila
  } catch { return '' }
}

/** Una línea al registro de reuniones (se recorta a los últimos ~400 KB). */
export function registrar(d, texto) {
  if (!d?.datos) return
  try {
    const ruta = join(d.datos, 'jarvis-reunion.log')
    if (existsSync(ruta) && statSync(ruta).size > 400_000) renameSync(ruta, ruta + '.1')
    appendFileSync(ruta, `${new Date().toISOString()} ${String(texto).replace(/\s+/g, ' ')}\n`, 'utf8')
  } catch { /* sin registro, sigue */ }
}

let actual = null // { conv, nombre, ficha, inicio, producto }

/**
 * Atiende /reunion/*. Devuelve true si era suyo. `d`: { cerebro, nombre(), decirConVoz(voz, texto), voces() }.
 */
export async function atenderReunion(req, res, cors, d) {
  if (!req.url?.startsWith('/reunion/')) return false
  const ruta = req.url.split('?')[0]

  if (req.method === 'GET' && ruta === '/reunion/productos') {
    enviar(res, cors, 200, { productos: productos(d.cerebro) })
    return true
  }

  if (req.method === 'POST' && ruta === '/reunion/empezar') {
    const { producto = '', notas = '', objetivo = '' } = await leerJson(req)
    actual?.conv.cerrar()
    const nombre = d.nombre()
    const ficha = fichaDe(d.cerebro, producto)
    actual = { conv: crearConversacion(promptReunion({ nombre, ficha, notas: String(notas).slice(0, 4000), objetivo: String(objetivo).slice(0, 400) })), nombre, producto, inicio: new Date() }
    // La primera respuesta de una conversación nueva tarda (arranca el modelo): se calienta ya, mientras saludan.
    void actual.conv.preguntar(`La llamada empieza ahora. Todavía no hay nada que decir: responde solo ${MARCA_NADA}.`)
    enviar(res, cors, 200, { ok: true, nombre: nombre || '', asistente: d.asistente?.() || 'JARVIS' })
    return true
  }

  if (req.method === 'POST' && ruta === '/reunion/sugerir') {
    const { nuevas = [], marca = '', sala = null } = await leerJson(req)
    if (!actual) return enviar(res, cors, 409, { error: 'No hay una reunión empezada.' }), true
    if (!actual.conv.disponible()) {
      registrar(d, 'sugerir: Claude no disponible')
      return enviar(res, cors, 503, { error: 'Claude no está disponible ahora (¿sesión iniciada o límite de uso?).' }), true
    }
    const texto = lineas(nuevas.slice(-12), actual.nombre)
    if (!texto) return enviar(res, cors, 200, { decir: '' }), true
    const m = MARCAS.has(marca) ? marca : 'COMENTARIO'
    const r = await actual.conv.preguntar(`${textoSala(sala)}Líneas nuevas de la llamada:\n${texto}\n\n[${m}] ¿Qué se dice ahora? (o ${MARCA_NADA})`)
    const decir = limpiarSugerencia(r)
    registrar(d, `sugerir [${m}] → ${decir || 'NADA'}`)
    enviar(res, cors, 200, { decir })
    return true
  }

  // Lo que alguien comparte en la llamada (una foto): qué se ve, para las notas y para sugerir.
  if (req.method === 'POST' && ruta === '/reunion/mirar') {
    const { imagen = '' } = await leerJson(req, 8 * 1024 * 1024)
    if (!actual) return enviar(res, cors, 409, { error: 'No hay una reunión empezada.' }), true
    if (!/^[A-Za-z0-9+/=]{100,}$/.test(imagen)) return enviar(res, cors, 400, { error: 'No llegó la imagen.' }), true
    const r = await actual.conv.preguntar([
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imagen } },
      { type: 'text', text: `Esto es lo que se ve ahora en la llamada (lo que alguien comparte). Descríbelo en 2 o 3 frases para las notas: qué es, los datos importantes (precios, nombres, pasos) y en qué parte está. No escribas ${MARCA_NADA}.` },
    ])
    enviar(res, cors, 200, { texto: limpiarSugerencia(r) })
    return true
  }

  if (req.method === 'POST' && ruta === '/reunion/tts') {
    const { texto = '', voz = '' } = await leerJson(req, 64 * 1024)
    const todas = d.voces()
    const v = todas.find((x) => x.id === voz) || todas.find((x) => x.id === 'jarvis-grave')
    if (!texto || !v) return enviar(res, cors, 400, { error: 'Falta el texto o la voz.' }), true
    const t = String(texto).slice(0, 2000)
    try {
      const { audio, tipo } = await d.decirConVoz(v, t)
      res.writeHead(200, { ...cors, 'content-type': tipo, 'cache-control': 'no-cache' })
      res.end(audio)
    } catch (e) {
      // Una voz clonada que todavía no puede hablar (falta su motor) o una que falló: habla con una incluida del mismo
      // género, y se avisa. En una reunión, JARVIS nunca se queda mudo.
      const base = todas.find((x) => x.id === (v.genero === 'mujer' ? 'la-paloma' : 'jarvis-grave'))
      registrar(d, `voz «${v.nombre ?? v.id}» falló: ${String(e?.message ?? e).slice(0, 200)}`)
      if (!base || base.id === v.id) return enviar(res, cors, 502, { error: String(e?.message ?? e) }), true
      try {
        const { audio, tipo } = await d.decirConVoz(base, t)
        res.writeHead(200, { ...cors, 'content-type': tipo, 'cache-control': 'no-cache', 'x-jarvis-aviso': encodeURIComponent(`La voz «${v.nombre ?? v.id}» todavía no puede hablar (${String(e?.message ?? e).slice(0, 160)}). Uso «${base.nombre}» mientras tanto.`) })
        res.end(audio)
      } catch (e2) {
        enviar(res, cors, 502, { error: String(e2?.message ?? e2) })
      }
    }
    return true
  }

  // Lo que pasa en la reunión, a un archivo (DATOS/jarvis-reunion.log): para ver qué falló sin estar ahí.
  if (req.method === 'POST' && ruta === '/reunion/registro') {
    const { texto = '' } = await leerJson(req, 16 * 1024)
    registrar(d, String(texto).slice(0, 1000))
    res.writeHead(204, cors)
    res.end()
    return true
  }

  if (req.method === 'POST' && ruta === '/reunion/terminar') {
    const { todas = [] } = await leerJson(req, 4 * 1024 * 1024)
    const r = actual
    actual = null
    r?.conv.cerrar()
    const nombre = r?.nombre || d.nombre()
    const inicio = r?.inicio ?? new Date()
    const transcripcion = lineas(todas, nombre)
    if (!transcripcion.trim()) return enviar(res, cors, 200, { resumen: '', archivo: '' }), true
    let resumen = ''
    try {
      const conv = crearConversacion('Resumes reuniones de trabajo en español claro y sencillo. Nunca inventas nada que no se haya dicho.', 'sonnet', 120_000)
      resumen = await conv.preguntar(`Esta es la transcripción de una videollamada (puede tener errores de dictado). Escribe en markdown:
## Resumen (3 a 5 líneas)
## Lo que quiere o necesita el cliente
## Dudas y objeciones (y cómo se respondieron)
## Acuerdos
## Tareas (una por línea con guion: qué hay que hacer, quién y para cuándo)
## Siguiente paso
## Mensaje de seguimiento sugerido (listo para copiar y mandar por WhatsApp)
## Cómo le fue a ${nombre || 'el vendedor'} (puntaje de 1 a 10, qué hizo bien, qué pregunta faltó y qué objeción quedó sin resolver)
## Fila para la lista de prospectos
Una sola línea de tabla, exactamente así: | fecha | nombre del cliente | canal | producto | qué quiere | objeción principal | etapa (nuevo/interesado/propuesta/ganado/perdido) | siguiente paso y fecha |
Si no hubo un cliente o prospecto en la llamada, escribe solo: (sin prospecto)

Transcripción:
${transcripcion.slice(-60_000)}`)
      conv.cerrar()
    } catch {}
    const dir = join(d.cerebro, 'reuniones')
    await mkdir(dir, { recursive: true })
    const p = (n) => String(n).padStart(2, '0')
    const archivo = join(dir, `${inicio.getFullYear()}-${p(inicio.getMonth() + 1)}-${p(inicio.getDate())}_${p(inicio.getHours())}${p(inicio.getMinutes())}.md`)
    const titulo = `# Reunión del ${inicio.toLocaleString('es')}${r?.producto ? ` · ${r.producto.replace(/\.md$/, '')}` : ''}`
    await writeFile(archivo, `${titulo}\n\n${resumen || '(No se pudo hacer el resumen: queda la transcripción.)'}\n\n## Transcripción\n\n${transcripcion}\n`, 'utf8')
    anotarProspecto(d.cerebro, resumen)
    // Las tareas de la reunión entran solas a los pendientes, con su fecha si la dijeron.
    if (resumen) await deSeguimiento('reunion', { resumen, de: titulo.replace(/^# /, '') })
    enviar(res, cors, 200, { resumen, archivo })
    return true
  }

  enviar(res, cors, 404, { error: 'no existe' })
  return true
}
