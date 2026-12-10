/**
 * El MCP `kie`: las herramientas con que un agente (o la voz de JARVIS) usa Kie.ai, con la llave y el saldo del usuario
 * (`index.ts`). Solo habla con la API del servidor (`JARVIS_URL`): la llave no pasa por aquí. JavaScript sin paquetes,
 * como el de Flow, para que el Node de JARVIS lo corra igual en el repo y en la app compilada. MCP por stdio, un JSON por
 * renglón.
 *
 * Cada herramienta espera como mucho 40 s: Codex corta una herramienta a los 60. Si no acabó, dice el id para seguir
 * esperando con `estado_kie`.
 */
import { createInterface } from 'node:readline'

const URL_JARVIS = process.env.JARVIS_URL ?? 'http://127.0.0.1:4848'
const ESPERA = 40
/** Lo más de una ficha que se devuelve: algunas son enormes. */
const FICHA_MAXIMA = 14_000
const dolares = (creditos) => `≈ ${(creditos * 0.005).toFixed(2)} dólares`

const HERRAMIENTAS = [
  {
    name: 'modelos_kie',
    description:
      'Busca en el catálogo de Kie.ai los modelos de imagen, video, música, voz, subtítulos, mejora de calidad y más (Veo, Seedance, Kling, Wan, Hailuo, Nano Banana, Seedream, GPT Image, Flux, Suno, ElevenLabs…), con el id con que se piden. Úsalo para elegir el modelo; luego lee su ficha con ficha_kie.',
    inputSchema: {
      type: 'object',
      properties: {
        buscar: { type: 'string', description: 'Una palabra del nombre: "veo", "seedance", "banana", "suno"…' },
        tarea: { type: 'string', description: 'Lo que hace, en inglés como lo dice Kie: "Text to Video", "Image to Video", "Text to Image", "Image to Image", "Text to Speech", "Text to Music", "Lip Sync", "Video Upscale"…' }
      }
    }
  },
  {
    name: 'ficha_kie',
    description: 'Dice cómo se pide un modelo de Kie: su id exacto y cada campo de su `input` (obligatorios, valores que acepta, por defecto). Léela siempre antes de generar_kie con un modelo que no conoces.',
    inputSchema: { type: 'object', properties: { modelo: { type: 'string', description: 'El id del modelo (de modelos_kie), por ejemplo "bytedance/seedance-2-fast" o "nano-banana-2"' } }, required: ['modelo'] }
  },
  {
    name: 'precios_kie',
    description: 'La tabla de precios de Kie para un modelo: créditos y dólares por imagen, por video, por segundo o por 1.000 letras, según la resolución y el modo. 200 créditos ≈ 1 dólar.',
    inputSchema: { type: 'object', properties: { buscar: { type: 'string', description: 'Una palabra del modelo: "veo", "seedance", "nano banana"…' } }, required: ['buscar'] }
  },
  {
    name: 'generar_kie',
    description:
      'Genera con un modelo de Kie.ai (imagen, video, música, voz…) y deja lo hecho en `salida`. Lo COBRA del saldo de Kie del usuario, que es dinero (200 créditos ≈ 1 dólar): antes de pedir, JARVIS calcula lo más que puede costar con la tabla de Kie y no lo pide si pasa del `tope` (sin él, 30 créditos ≈ 0,15 dólares) ni del límite del día que puso el usuario. Úsalo cuando el usuario lo pida o lo haya elegido, o cuando sea el mejor modelo para lo que se pide; dile al usuario lo que gastó. El `input` es el que dice ficha_kie; donde pida la dirección de una imagen, un video o un audio, pon la ruta absoluta del archivo de la computadora: JARVIS lo sube. Tarda de segundos (imagen) a varios minutos (video); si no acaba en 40 s, devuelve un id para esperarlo con estado_kie. Si nada cambió desde el último archivo de esa ruta, sale al momento y sin gastar.',
    inputSchema: {
      type: 'object',
      properties: {
        modelo: { type: 'string', description: 'El id exacto del modelo, como lo dice su ficha' },
        input: { type: 'object', description: 'Lo que pide el modelo, como dice su ficha (prompt, aspect_ratio, resolution, duration…)' },
        salida: { type: 'string', description: 'La ruta absoluta del archivo que deja, con extensión (si Kie da otra, se usa la suya). Sin ella, va a la carpeta Descargas/JARVIS Kie' },
        tope: { type: 'number', description: 'Lo más que puede costar, en créditos de Kie; sin él, 30. Súbelo solo si el usuario lo aceptó.' }
      },
      required: ['modelo', 'input']
    }
  },
  {
    name: 'estado_kie',
    description: 'Con `id`, espera hasta 40 s a lo que pediste con generar_kie y dice si ya está (y dónde) o por qué falló. Sin `id`, dice el saldo de Kie del usuario, lo gastado hoy y el límite del día: úsalo antes de pedir varias cosas, para saber si alcanzan.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'El id que dio generar_kie; sin él, el saldo' } } }
  }
]

async function pedir(ruta, datos) {
  const r = await fetch(`${URL_JARVIS}${ruta}`, datos ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(datos) } : {})
  const json = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(json.error ?? `JARVIS respondió ${r.status}`)
  return json
}

/** El chat de JARVIS lee de vuelta lo de «Lista» (`hechoDeKie` en shared/kie.ts): si cambia, cambia allá también. */
function contar(t) {
  if (t.estado === 'lista') {
    const otros = t.archivos?.length > 1 ? ` También: ${t.archivos.slice(1).join(', ')}.` : ''
    const queda = t.saldo === undefined ? '' : ` Al saldo de Kie le quedan ${t.saldo} créditos (${dolares(t.saldo)}).`
    return `Lista: ${t.archivo} (${t.modelo}, ${t.creditos} créditos de Kie, pedido ${t.id}). Son ${dolares(t.creditos)}.${otros}${queda}`
  }
  if (t.estado === 'error') throw new Error(`No salió: ${t.error}`)
  return `Sigue generándose en Kie (${t.modelo}${t.estimado ? `, hasta ${t.estimado} créditos` : ''}). Llama a estado_kie con id "${t.id}" para esperarlo; mientras, sigue con lo que no lo necesita. No lo pidas otra vez: cobraría dos veces.`
}

function saldo(e) {
  if (!e.llave) return 'No hay llave de Kie.ai: el usuario la pega en Opciones → Integraciones → Kie.ai (nunca en el chat).'
  const cuanto = e.saldo !== undefined ? `Al saldo de Kie le quedan ${e.saldo} créditos (${dolares(e.saldo)}).` : `No se pudo leer el saldo${e.error ? ` (${e.error})` : ''}.`
  return `${cuanto} Hoy van ${e.hoy} créditos de un límite de ${e.limite} por día.${e.enCurso ? ` Hay ${e.enCurso} en curso.` : ''} Sin salida, lo hecho va a ${e.carpeta}.`
}

const LLAMADAS = {
  async modelos_kie({ buscar, tarea }) {
    const q = new URLSearchParams({ ...(buscar ? { q: buscar } : {}), ...(tarea ? { tarea } : {}) })
    const lista = await pedir(`/api/kie/modelos?${q}`)
    if (!lista.length) return 'No hay modelos que encajen: prueba con otra palabra o sin tarea.'
    return lista.slice(0, 60).map((m) => `- ${m.modelo}: ${m.titulo} (${m.proveedor}; ${m.tareas.join(', ')})`).join('\n') + (lista.length > 60 ? `\n… y ${lista.length - 60} más: busca más fino.` : '')
  },
  async ficha_kie({ modelo }) {
    const { ficha } = await pedir(`/api/kie/ficha?modelo=${encodeURIComponent(modelo ?? '')}`)
    return ficha.length > FICHA_MAXIMA ? `${ficha.slice(0, FICHA_MAXIMA)}\n… (recortada)` : ficha
  },
  async precios_kie({ buscar }) {
    const filas = await pedir(`/api/kie/precios?q=${encodeURIComponent(buscar ?? '')}`)
    if (!filas.length) return 'La tabla de Kie no tiene ese modelo: prueba con otra palabra.'
    return filas.map((f) => `- ${f.modelDescription}: ${f.creditPrice} créditos ${f.creditUnit}${f.usdPrice ? ` (${f.usdPrice} dólares)` : ''}`).join('\n')
  },
  async generar_kie(datos) {
    const t = await pedir('/api/kie/generar', datos)
    return contar(t.estado === 'generando' ? await pedir(`/api/kie/trabajos/${t.id}?esperar=${ESPERA}`) : t)
  },
  async estado_kie({ id }) {
    if (!id) return saldo(await pedir('/api/kie'))
    return contar(await pedir(`/api/kie/trabajos/${encodeURIComponent(id)}?esperar=${ESPERA}`))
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
    return responder(m.id, { result: { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'kie', version: '1.0.0' } } })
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
