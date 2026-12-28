/**
 * El dictado de JARVIS Studio (`web/src/Dictado.tsx`), local y gratis: el micrófono graba hasta un minuto y el oído del
 * asistente (`asistente/local/oido.mjs`, faster-whisper en tu computadora) lo pasa a texto, que entra al campo para
 * revisarlo antes de mandarlo. El audio va del navegador a este servidor y de aquí al puente del asistente
 * (`/stt` en el 8787, con `x-jarvis-local` para que nunca use un servicio de pago). No se guarda en disco.
 *
 * `GET /api/dictado`: si se puede dictar (el puente del asistente responde). `POST /api/dictado`: el audio entero;
 * contesta `{ texto }`.
 */
import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { json } from './http.ts'

const PUENTE = `http://127.0.0.1:${process.env.JARVIS_BRIDGE_PORT || 8787}`
/** Un minuto de Opus pesa menos de 1 MB; más de 25 MB no es un dictado. */
const MAXIMO = 25 * 1024 * 1024

export async function dictado(req: IncomingMessage, res: ServerResponse) {
  if (req.method === 'GET') {
    try {
      const r = await fetch(`${PUENTE}/health`, { signal: AbortSignal.timeout(3000) })
      return json(res, 200, { disponible: r.ok })
    } catch {
      return json(res, 200, { disponible: false })
    }
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'El dictado se lee con GET y se manda con POST.' })
  const partes: Buffer[] = []
  let largo = 0
  for await (const parte of req) {
    largo += (parte as Buffer).length
    if (largo > MAXIMO) return json(res, 413, { error: 'El audio es demasiado largo para un dictado.' })
    partes.push(parte as Buffer)
  }
  try {
    const r = await fetch(`${PUENTE}/stt`, {
      method: 'POST',
      headers: { 'content-type': String(req.headers['content-type'] || 'audio/webm'), 'x-jarvis-local': '1' },
      body: Buffer.concat(partes),
      signal: AbortSignal.timeout(120_000)
    })
    const d = (await r.json().catch(() => ({}))) as { text?: string; error?: string }
    if (!r.ok) return json(res, 502, { error: d.error || 'El oído local no pudo pasar tu voz a texto. Revisa en Opciones → Asistente que esté encendido.' })
    return json(res, 200, { texto: (d.text ?? '').trim() })
  } catch {
    return json(res, 502, { error: 'El asistente está apagado: enciéndelo en Opciones → Asistente para dictar.' })
  }
}

/**
 * Las voces de JARVIS (`asistente/local/voces.mjs`): `/api/voces[/elegir|/probar|/clonar|/detectar|/borrar]` pasan tal cual al puente
 * (`/voces…` en el 8787), con el cuerpo y las cabeceras de la voz clonada. La lista, la prueba y la clonación las hace
 * el asistente, que es quien habla.
 */
export async function voces(req: IncomingMessage, res: ServerResponse, ruta: string) {
  // Clonar: el audio o video (puede pesar cientos de MB) pasa al puente mientras llega, sin juntarlo en memoria, y se le
  // da tiempo: sacar la voz de un video con Demucs tarda unos minutos.
  if ((ruta === '/clonar' || ruta === '/detectar') && req.method === 'POST') {
    const cab: Record<string, string> = {}
    for (const k of ['content-type', 'content-length', 'x-nombre', 'x-motor', 'x-genero', 'x-permiso', 'x-desde']) if (req.headers[k]) cab[k] = String(req.headers[k])
    try {
      const r = await fetch(`${PUENTE}/voces${ruta}`, { method: 'POST', headers: cab, body: Readable.toWeb(req) as ReadableStream, duplex: 'half', signal: AbortSignal.timeout(30 * 60_000) } as RequestInit)
      res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/json', 'cache-control': 'no-store' })
      return res.end(Buffer.from(await r.arrayBuffer()))
    } catch (e) {
      return json(res, 502, { error: e instanceof Error && e.name === 'TimeoutError' ? 'Tardó demasiado. Prueba con un audio más corto.' : 'El asistente está apagado: enciéndelo arriba para clonar la voz.' })
    }
  }
  // La voz que suena mientras se hace, para una etiqueta de audio: `/api/voces/oir?id=…&texto=…&rapidez=…&tono=…`.
  if (ruta === '/oir' && req.method === 'GET') {
    const q = new URL(req.url ?? '', 'http://x').searchParams
    const corta = new AbortController()
    res.on('close', () => corta.abort())
    try {
      const r = await fetch(`${PUENTE}/voces/probar`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: corta.signal,
        body: JSON.stringify({ id: q.get('id'), texto: (q.get('texto') ?? '').slice(0, 1200), corrido: true, como: { rapidez: Number(q.get('rapidez')) || 1, tono: Number(q.get('tono')) || 1 } })
      })
      res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'audio/mpeg', 'cache-control': 'no-store' })
      if (r.body) for await (const trozo of r.body) res.write(trozo)
      return res.end()
    } catch {
      return res.headersSent ? res.end() : json(res, 502, { error: 'La voz no contesta.' })
    }
  }
  const partes: Buffer[] = []
  let largo = 0
  if (req.method === 'POST') {
    for await (const parte of req) {
      largo += (parte as Buffer).length
      if (largo > 60 * 1024 * 1024) return json(res, 413, { error: 'El audio pasa de 60 MB.' })
      partes.push(parte as Buffer)
    }
  }
  const cabeceras: Record<string, string> = {}
  for (const k of ['content-type', 'x-nombre', 'x-motor', 'x-genero', 'x-permiso']) if (req.headers[k]) cabeceras[k] = String(req.headers[k])
  try {
    const r = await fetch(`${PUENTE}/voces${ruta}`, {
      method: req.method === 'POST' ? 'POST' : 'GET',
      headers: cabeceras,
      body: req.method === 'POST' ? Buffer.concat(partes) : undefined,
      signal: AbortSignal.timeout(ruta === '/clonar' ? 180_000 : 320_000)
    })
    res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/octet-stream', 'cache-control': 'no-store' })
    return res.end(Buffer.from(await r.arrayBuffer()))
  } catch {
    return json(res, 502, { error: 'El asistente está apagado: enciéndelo arriba para elegir su voz.' })
  }
}
