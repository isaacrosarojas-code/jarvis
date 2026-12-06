/**
 * Modo reunión: JARVIS dentro de una videollamada (Google Meet, WhatsApp, Zoom… la que sea, mientras suene en esta
 * computadora). Escucha los dos lados por separado:
 * - «yo»: el micrófono del usuario;
 * - «cliente»: lo que suena en la computadora (en Windows, el audio del sistema que da Electron con la pantalla).
 * Cada frase pasa a texto con /stt; con lo del cliente le pide al puente qué responder (/reunion/sugerir) y, si se
 * deja, lo dice en la llamada con la voz elegida a través de un micrófono virtual (VB-CABLE): en la app de la llamada se
 * elige «CABLE Output» como micrófono, y por ese cable van la voz del usuario y la de JARVIS. Al terminar, el resumen
 * queda en el cerebro (/reunion/terminar).
 * Siempre se presenta como asistente de IA la primera vez que habla: no se puede apagar.
 */
import { BRIDGE_HTTP_URL } from '../config'
import { getMic } from './audio'
import { startVad, type Vad } from './vad'

export type Quien = 'yo' | 'cliente' | 'jarvis'
export type Linea = { id: number; quien: Quien; texto: string; t: number }
/** notas: solo escucha y resume · sugerir: además te dice qué responder · responder: además lo dice él si tú no hablas. */
export type ModoReunion = 'notas' | 'sugerir' | 'responder'
export type OpcionesReunion = { voz: string; producto: string; notas: string; objetivo: string; modo: ModoReunion }
export type AvisosReunion = {
  onLinea: (l: Linea) => void
  onSugerencia: (texto: string) => void
  onEstado: (texto: string) => void
  onHablando: (si: boolean) => void
}
export type Reunion = {
  decir: (texto: string) => Promise<void>
  cambiarModo: (m: ModoReunion) => void
  /** Si JARVIS puede hablar dentro de la llamada (hay micrófono virtual). */
  puedeHablar: () => boolean
  oyeAlCliente: () => boolean
  terminar: () => Promise<{ resumen: string; archivo: string }>
}

const post = (ruta: string, datos: unknown) =>
  fetch(`${BRIDGE_HTTP_URL}${ruta}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(datos) })

/** El micrófono virtual (VB-CABLE: la salida se llama «CABLE Input»). */
export async function buscarCable(): Promise<MediaDeviceInfo | null> {
  try {
    const ds = await navigator.mediaDevices.enumerateDevices()
    return ds.find((d) => d.kind === 'audiooutput' && /cable input|vb-audio|virtual cable/i.test(d.label)) ?? null
  } catch {
    return null
  }
}

/** El audio de lo que suena en la computadora (la otra persona). null si este sistema no lo da. */
async function audioDelSistema(): Promise<MediaStream | null> {
  try {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
    for (const t of s.getVideoTracks()) t.stop()
    const a = s.getAudioTracks()
    return a.length ? new MediaStream(a) : null
  } catch {
    return null
  }
}

export async function empezarReunion(o: OpcionesReunion, av: AvisosReunion): Promise<Reunion> {
  let modo = o.modo
  const r = await post('/reunion/empezar', { producto: o.producto, notas: o.notas, objetivo: o.objetivo })
  const { nombre = '' } = (await r.json().catch(() => ({}))) as { nombre?: string }

  const todas: Linea[] = []
  let pendientes: Linea[] = []
  let n = 0
  let ultimaVozYo = 0
  let ultimoCliente = 0
  let hablandoHasta = 0
  let presentado = false
  let terminado = false
  let reloj: number | undefined

  const agregar = (quien: Quien, texto: string) => {
    const l = { id: ++n, quien, texto, t: Date.now() }
    todas.push(l)
    pendientes.push(l)
    av.onLinea(l)
    return l
  }

  // -- salida: el micrófono virtual ------------------------------------------------------------
  const mic = await getMic()
  const cable = await buscarCable()
  let ctx: AudioContext | null = null
  let destino: MediaStreamAudioDestinationNode | null = null
  let salida: HTMLAudioElement | null = null
  if (cable) {
    try {
      ctx = new AudioContext()
      await ctx.resume()
      destino = ctx.createMediaStreamDestination()
      // Tu voz también va por el cable: en la llamada el micrófono es «CABLE Output».
      ctx.createMediaStreamSource(mic).connect(destino)
      salida = new Audio()
      salida.srcObject = destino.stream
      await (salida as HTMLAudioElement & { setSinkId: (id: string) => Promise<void> }).setSinkId(cable.deviceId)
      await salida.play()
    } catch {
      destino = null
    }
  }
  if (!destino) av.onEstado('JARVIS no puede hablar dentro de la llamada: falta el micrófono virtual VB-CABLE (gratis, vb-audio.com/Cable). Igual escucha, toma notas y te sugiere qué decir.')

  // -- decir algo en la llamada ----------------------------------------------------------------
  let fila = Promise.resolve()
  const decir = (texto: string) => {
    fila = fila.then(async () => {
      if (terminado || !texto.trim()) return
      let t = texto.trim()
      // La primera vez, siempre: que nadie crea que habla con una persona.
      if (!presentado) {
        t = `Hola, soy el asistente de inteligencia artificial${nombre ? ` de ${nombre}` : ''}. ${t}`
        presentado = true
      }
      try {
        const res = await post('/reunion/tts', { texto: t, voz: o.voz })
        if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `voz ${res.status}`)
        const datos = await res.arrayBuffer()
        ctx ??= new AudioContext()
        const buf = await ctx.decodeAudioData(datos)
        const src = ctx.createBufferSource()
        src.buffer = buf
        if (destino) src.connect(destino)
        src.connect(ctx.destination) // tú también lo oyes
        hablandoHasta = Date.now() + buf.duration * 1000 + 800
        av.onHablando(true)
        agregar('jarvis', t)
        await new Promise<void>((ok) => { src.onended = () => ok(); src.start() })
      } catch (e) {
        av.onEstado(`No pude decirlo: ${e instanceof Error ? e.message : e}`)
      } finally {
        av.onHablando(false)
      }
    })
    return fila
  }

  // -- qué responder --------------------------------------------------------------------------
  const sugerir = async () => {
    if (terminado || modo === 'notas' || !pendientes.length) return
    const nuevas = pendientes
    pendientes = []
    const pedidoEn = Date.now()
    try {
      const res = await post('/reunion/sugerir', { nuevas })
      const { decir: d = '', error = '' } = (await res.json().catch(() => ({}))) as { decir?: string; error?: string }
      if (error) return av.onEstado(error)
      if (!d) return
      av.onSugerencia(d)
      // Responde solo si tú no hablaste desde que el cliente terminó, y el cliente no siguió hablando.
      if (modo === 'responder' && destino && ultimaVozYo < pedidoEn - 300 && ultimoCliente <= pedidoEn) void decir(d)
    } catch {
      av.onEstado('No pude pedir la sugerencia al cerebro de JARVIS.')
    }
  }

  // -- oír los dos lados ----------------------------------------------------------------------
  const transcribir = async (quien: 'yo' | 'cliente', blob: Blob, empezo: number) => {
    // Lo que JARVIS dijo vuelve por los parlantes (y a veces por tu micrófono): no es nadie hablando.
    if (empezo < hablandoHasta) return
    try {
      const res = await fetch(`${BRIDGE_HTTP_URL}/stt`, { method: 'POST', headers: { 'content-type': blob.type || 'audio/webm' }, body: blob })
      if (!res.ok) return
      const { text = '' } = (await res.json()) as { text?: string }
      const t = text.trim()
      if (!t || terminado) return
      agregar(quien, t)
      if (quien === 'cliente') {
        ultimoCliente = Date.now()
        // Espera un momento por si sigue hablando; luego pregunta qué responder.
        clearTimeout(reloj)
        reloj = window.setTimeout(() => void sugerir(), 900)
      }
    } catch {
      /* sin oído un momento: la siguiente frase lo intenta de nuevo */
    }
  }

  const oir = (quien: 'yo' | 'cliente', fuente: MediaStream): Promise<Vad> => {
    let empezo = 0
    return startVad(
      {
        onStart: () => {
          empezo = Date.now()
          if (quien === 'yo') ultimaVozYo = empezo
          else ultimoCliente = empezo
        },
        onEnd: (audio) => void transcribir(quien, audio, empezo),
        onLevel: () => {},
        onError: (m) => av.onEstado(m),
      },
      fuente,
    )
  }

  const sistema = await audioDelSistema()
  const vads: Vad[] = [await oir('yo', mic)]
  if (sistema) vads.push(await oir('cliente', sistema))
  else av.onEstado('No pude escuchar el audio de la computadora (lo que dice la otra persona). En Windows funciona solo; en Mac o Linux, por ahora JARVIS solo oye tu micrófono.')

  return {
    decir,
    cambiarModo: (m) => { modo = m },
    puedeHablar: () => !!destino,
    oyeAlCliente: () => !!sistema,
    terminar: async () => {
      terminado = true
      clearTimeout(reloj)
      for (const v of vads) v.stop()
      for (const t of sistema?.getTracks() ?? []) t.stop()
      salida?.pause()
      void ctx?.close().catch(() => {})
      const res = await post('/reunion/terminar', { todas })
      return ((await res.json().catch(() => ({}))) as { resumen?: string; archivo?: string }) as { resumen: string; archivo: string }
    },
  }
}
