/**
 * El MCP `flow`: las herramientas con que un agente pide a JARVIS una imagen o un video de Google Flow, que los genera con
 * las cuentas del usuario (`index.ts`). Solo habla con la API del servidor (`JARVIS_URL`): la sesión de Google no pasa por
 * aquí. Es JavaScript sin paquetes, como el de la voz, para que el Node de JARVIS lo corra igual en el repo y en la app
 * compilada (`scripts/compilar.mjs` lo copia tal cual). Habla MCP por stdio, un JSON por renglón.
 *
 * Con un modelo «Kie · …», lo mismo se pide a Kie.ai con la llave y el saldo del usuario (`kie.ts`): es el respaldo
 * cuando Flow no puede, y cuesta dinero.
 *
 * Cada herramienta espera como mucho 40 s: Codex corta una herramienta a los 60. Si no acabó, dice el id para seguir
 * esperando con `estado_flow`.
 */
import { createInterface } from 'node:readline'

const URL_JARVIS = process.env.JARVIS_URL ?? 'http://127.0.0.1:4848'
const ESPERA = 40
const PROMPT = { type: 'string', description: 'Lo que se genera, dicho con detalle' }
/** Lo que dicen las dos herramientas de Kie.ai (`shared/kie.ts`): sus precios, de kie.ai/pricing. */
const KIE =
  ' Con un modelo «Kie · …», lo hace Kie.ai con la llave del usuario (Opciones → Llaves de API) y lo COBRA de su saldo de Kie, que es dinero (200 créditos ≈ 1 dólar): úsalo cuando el usuario lo pida o cuando Flow no pueda (sin cuentas o sin créditos), y dile al usuario cuánto gastó. Empieza al momento, sin la fila de Flow.'

const HERRAMIENTAS = [
  {
    name: 'generar_imagen',
    description:
      'Genera UNA imagen en Google Flow, con las cuentas de Google del usuario, y deja el JPEG en `salida` (1024×1024 en 1:1, 768×1376 en 9:16). Con `referencias`, edita esas fotos o sigue su estilo: el mismo personaje, la misma escena. Las imágenes de Flow no gastan créditos. Tarda de 20 a 90 s, más con referencias; si no acaba en 40 s, devuelve un id para esperarla con estado_flow. Si nada cambió desde el último archivo de esa ruta, sale al momento.' +
      KIE +
      ' En Kie: Nano Banana 2, 8 créditos; Nano Banana Pro, 18; Nano Banana 2 Lite, 4 (hasta 8 o 10 referencias).',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: PROMPT,
        formato: { type: 'string', enum: ['9:16', '16:9', '1:1', '4:3', '3:4'], description: 'La proporción; sin ella, 9:16' },
        modelo: { type: 'string', enum: ['Nano Banana 2.1', 'Nano Banana Pro', 'Nano Banana 2 Lite', 'Kie · Nano Banana 2', 'Kie · Nano Banana Pro', 'Kie · Nano Banana 2 Lite'], description: 'Sin él, Nano Banana 2.1 de Flow' },
        referencias: { type: 'array', items: { type: 'string' }, description: 'Las rutas absolutas de las imágenes de referencia (.png, .jpg o .webp). El usuario confirma en Opciones que tiene sus derechos' },
        salida: { type: 'string', description: 'La ruta absoluta del .jpg que deja' }
      },
      required: ['prompt', 'salida']
    }
  },
  {
    name: 'generar_video',
    description:
      'Genera UN video de 8 s con audio (y las voces que diga el prompt) en Google Flow, con las cuentas de Google del usuario, y deja el MP4 en `salida` (720p; Omni, en la `resolucion` que pidas). GASTA los créditos del usuario: Lite 10, Fast 20, Quality 100, Omni 1.2 Flash 24 en 720p u 8 en 360p, Omni 1.1 Flash 12 en 720p o 6 en 360p (Fast, Quality y Omni 1.1 se van de Flow el 5 de diciembre). Lee el costo antes de generar y, si pasa de `tope`, no genera. Con modelo "Google Vids · Omni" lo hace en Google Vids, con las mismas cuentas: no gasta créditos de Flow sino el cupo de video de Vids de cada cuenta (aparte; Google no dice cuánto queda), sale en 720p, dura `segundos` (3 a 15) y toma hasta 3 `referencias` PNG o JPEG, que en el prompt son «Imagen 1», «Imagen 2» e «Imagen 3»; no acepta primerCuadro. Con `primerCuadro`, el video empieza en esa imagen (y acaba en `ultimoCuadro`, si lo pasas): así salen iguales los personajes y el lugar. Con `referencias`, sigue a esos personajes sin partir de una imagen. Las dos cosas a la vez, no. Tarda cerca de un minuto; si no acaba en 40 s, devuelve un id para esperarlo con estado_flow. Si una cuenta se quedó sin créditos, pasa sola a otra. Si nada cambió desde el último archivo de esa ruta, sale al momento y sin gastar.' +
      KIE +
      ' En Kie: "Kie · Veo 3.1 Lite" (el mismo Veo de Flow, 8 s en 720p con audio, 30 créditos de Kie ≈ 0,15 dólares; parte de primerCuadro o de hasta 3 referencias) y "Kie · Seedance 2.0 Fast" (de 4 a 15 `segundos`, 11,7 créditos por segundo en 480p o 24,8 en 720p: un clip de 8 s, 94 o 199; hasta 9 referencias). Sin tope, Kie gasta hasta 30.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: PROMPT,
        formato: { type: 'string', enum: ['9:16', '16:9'], description: 'La proporción; sin ella, 9:16. La del primer cuadro tiene que ser la misma' },
        modelo: { type: 'string', enum: ['Veo 3.1 - Lite', 'Veo 3.1 - Fast', 'Veo 3.1 - Quality', 'Omni 1.2 Flash', 'Omni 1.1 Flash', 'Google Vids · Omni', 'Kie · Veo 3.1 Lite', 'Kie · Seedance 2.0 Fast'], description: 'Sin él, Veo 3.1 - Lite de Flow' },
        resolucion: { type: 'string', enum: ['720p', '480p', '360p'], description: 'Con Omni de Flow, 720p o 360p (sin ella, 720p; 360p cuesta mucho menos y se ve borroso). Con Seedance de Kie, 720p o 480p (sin ella, 720p)' },
        segundos: { type: 'number', minimum: 3, maximum: 15, description: 'Con Google Vids, de 3 a 15; con Seedance de Kie, de 4 a 15; sin él, 8. Los demás duran 8' },
        primerCuadro: { type: 'string', description: 'La ruta absoluta de la imagen (.png, .jpg o .webp) donde empieza el video' },
        ultimoCuadro: { type: 'string', description: 'La ruta absoluta de la imagen donde acaba; solo con primerCuadro' },
        referencias: { type: 'array', items: { type: 'string' }, description: 'Las rutas absolutas de hasta 3 imágenes de los personajes u objetos que salen; sin primerCuadro. En Google Vids, solo .png o .jpg' },
        salida: { type: 'string', description: 'La ruta absoluta del .mp4 que deja' },
        tope: { type: 'number', description: 'Lo más que puede costar, en créditos de Flow (sin él, 20) o, con un modelo de Kie, en créditos de Kie (sin él, 30). Súbelo solo si el usuario lo pidió.' }
      },
      required: ['prompt', 'salida']
    }
  },
  {
    name: 'estado_flow',
    description:
      'Con `id`, espera hasta 40 s a lo que pediste con generar_imagen o generar_video y dice si ya está (y dónde) o por qué falló. Sin `id`, dice cuántos créditos le quedan a cada cuenta de Google del usuario, cuántos videos van hoy y, si puso su llave de Kie.ai, su saldo de Kie: úsalo antes de pedir varios clips, para saber si alcanzan.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'El id que dio la herramienta; sin él, los créditos de las cuentas' } } }
  }
]

async function pedir(ruta, datos) {
  const r = await fetch(`${URL_JARVIS}${ruta}`, datos ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(datos) } : {})
  const json = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(json.error ?? `JARVIS respondió ${r.status}`)
  return json
}

/** El chat de JARVIS lee de vuelta lo de «Lista» (`hechoDeFlow` en shared/flow.ts): si cambia, cambia allá también. */
const dolares = (creditos) => `≈ ${(creditos * 0.005).toFixed(2)} dólares`

function contar(t) {
  if (t.estado === 'lista' && t.modelo.startsWith('Kie · ')) {
    const queda = t.saldoKie === undefined ? '' : ` Al saldo de Kie le quedan ${t.saldoKie} créditos (${dolares(t.saldoKie)}).`
    return `Lista: ${t.archivo} (${t.modelo}, ${t.creditos} créditos gastados, con Kie.ai, pedido ${t.id}). Son créditos de Kie (${dolares(t.creditos)}).${queda}`
  }
  if (t.estado === 'lista') return `Lista: ${t.archivo} (${t.modelo}${t.resolucion ? ` en ${t.resolucion}` : ''}, ${t.creditos} créditos gastados${t.cuenta ? `, con ${t.cuenta}` : ''}, pedido ${t.id}).${t.quedan === undefined ? '' : ` Les quedan ${t.quedan} créditos a las cuentas.`}`
  if (t.estado === 'error') throw new Error(`No salió: ${t.error}`)
  return `Sigue ${t.estado === 'en-fila' ? 'esperando su turno' : 'generándose'} (${t.modelo}).${t.aviso ? ` ${t.aviso}` : ''} Llama a estado_flow con id "${t.id}" para esperarlo; mientras, sigue con lo que no lo necesita.`
}

const hora = (ms) => new Date(ms).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
const fecha = (ms) => new Date(ms).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Los créditos de cada cuenta, de lo último que se leyó en su Flow. */
function saldos(e) {
  const kie = !e.kie ? '' : e.kie.saldo !== undefined ? `\nKie.ai: le quedan ${e.kie.saldo} créditos (${dolares(e.kie.saldo)}).` : `\nKie.ai: hay llave, pero no se pudo leer su saldo${e.kie.error ? ` (${e.kie.error})` : ''}.`
  return `${saldosDeFlow(e)}${kie}`
}

function saldosDeFlow(e) {
  if (!e.cuentas.length) return 'No hay cuentas de Google en Flow: el usuario las conecta en Opciones → Google Flow. En cuanto la conecte, vuelve a llamar aquí mismo: JARVIS la toma al momento, sin abrir otro chat.'
  const ahora = Date.now()
  const renglones = e.cuentas.map((c) => {
    const s = c.saldo
    // Una cuenta de pago: los 50 de cada día y los de su plan van en un solo número, y Flow solo dice cuándo vuelven los del plan.
    const delMes = s?.delMes > ahora ? ` (los de su plan se renuevan el ${fecha(s.delMes)}; además le llegan 50 cada día)` : ''
    const cuanto = !s ? 'aún no se sabe cuánto le queda' : s.renueva && s.renueva <= ahora ? `ya se le renovaron los créditos (a las ${hora(s.renueva)})` : `${s.creditos} créditos${s.renueva ? `, se renuevan a las ${hora(s.renueva)}` : delMes}`
    const descansa = `${c.descansa ? `; no genera videos hasta las ${hora(c.descansa.hasta)}` : ''}${c.descansaVids ? `; en Google Vids, no hasta el ${fecha(c.descansaVids.hasta)}` : ''}`
    return `- ${c.correo}: ${cuanto}${descansa}. Hoy, ${c.hoy.videos} ${c.hoy.videos === 1 ? 'video' : 'videos'}.`
  })
  return `${renglones.join('\n')}\nEntre las que se saben, quedan ${e.quedan} créditos. Hoy van ${e.uso.hoy.videos} videos (${e.uso.hoy.creditos} créditos); este mes, ${e.uso.mes.videos} (${e.uso.mes.creditos}).`
}

async function generar(tipo, datos) {
  const t = await pedir('/api/flow/generar', { ...datos, tipo })
  return contar(t.estado === 'lista' || t.estado === 'error' ? t : await pedir(`/api/flow/trabajos/${t.id}?esperar=${ESPERA}`))
}

const LLAMADAS = {
  generar_imagen: (datos) => generar('imagen', datos),
  generar_video: (datos) => generar('video', datos),
  async estado_flow({ id }) {
    if (!id) return saldos(await pedir('/api/flow'))
    return contar(await pedir(`/api/flow/trabajos/${encodeURIComponent(id)}?esperar=${ESPERA}`))
  }
}

const responder = (id, cosa) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, ...cosa })}\n`)

createInterface({ input: process.stdin }).on('line', async (renglon) => {
  let m
  try {
    m = JSON.parse(renglon)
  } catch {
    return
  }
  if (m.id === undefined) return // las notificaciones no se contestan
  if (m.method === 'initialize')
    return responder(m.id, { result: { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'flow', version: '1.0.0' } } })
  if (m.method === 'ping') return responder(m.id, { result: {} })
  if (m.method === 'tools/list') return responder(m.id, { result: { tools: HERRAMIENTAS } })
  if (m.method === 'tools/call') {
    const llamada = LLAMADAS[m.params?.name]
    if (!llamada) return responder(m.id, { error: { code: -32602, message: `No hay herramienta ${m.params?.name}` } })
    try {
      responder(m.id, { result: { content: [{ type: 'text', text: await llamada(m.params.arguments ?? {}) }] } })
    } catch (e) {
      responder(m.id, { result: { content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }], isError: true } })
    }
    return
  }
  responder(m.id, { error: { code: -32601, message: `No sé hacer ${m.method}` } })
})
