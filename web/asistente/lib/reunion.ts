/**
 * Modo reunión: JARVIS en una videollamada. Dos formas:
 * - Por link (Google Meet, en la app de JARVIS): JARVIS entra como un participante más, con su nombre, su cámara y su
 *   voz, desde una ventana propia y escondida (electron/reunion.ts). Tú sigues en tu llamada con tu mouse, teclado y
 *   micrófono; él oye la llamada por dentro. Además puede presentar una página y mirar lo que otro comparte.
 * - En tu PC (cualquier app: WhatsApp, Zoom…): oye lo que suena en la computadora (en Windows, el audio del sistema) y
 *   habla por el micrófono virtual VB-CABLE, que en la llamada se elige como micrófono.
 * En las dos, tu micrófono se oye aparte («Tú»), cada frase pasa a texto con /stt, el puente sugiere qué responder
 * (/reunion/sugerir) con la ficha del producto y, si se deja, lo dice con la voz elegida. Al terminar, el resumen queda
 * en el cerebro (/reunion/terminar). Siempre se presenta como asistente de IA la primera vez que habla.
 */
import { BRIDGE_HTTP_URL } from '../config'
import { getMic } from './audio'
import { startVad, type Vad } from './vad'
import { esEco } from '../../../shared/reunion'

export type Quien = 'yo' | 'cliente' | 'jarvis' | 'vista'
export type Linea = { id: number; quien: Quien; texto: string; t: number }
/** notas: solo escucha y resume · sugerir: además te dice qué responder · responder: además lo dice él si tú no hablas. */
export type ModoReunion = 'notas' | 'sugerir' | 'responder'
export type OpcionesReunion = { voz: string; producto: string; notas: string; objetivo: string; modo: ModoReunion; link?: string }
export type AvisosReunion = {
  onLinea: (l: Linea) => void
  onSugerencia: (texto: string) => void
  onEstado: (texto: string) => void
  onHablando: (si: boolean) => void
  /** Por link: cómo va JARVIS en la llamada. */
  onFase?: (fase: string) => void
}
export type Reunion = {
  decir: (texto: string) => Promise<void>
  cambiarModo: (m: ModoReunion) => void
  /** Si JARVIS puede hablar dentro de la llamada. */
  puedeHablar: () => boolean
  porLink: boolean
  presentar: (que: string) => Promise<string>
  mover: (accion: 'subir' | 'bajar' | 'arriba' | 'parar') => Promise<void>
  /** Mira lo que se comparte en la llamada y lo deja en las notas. */
  mirar: () => Promise<void>
  ver: (si: boolean) => void
  terminar: () => Promise<{ resumen: string; archivo: string }>
}

type PuenteReunion = {
  entrar: (link: string, nombre: string) => Promise<{ ok: boolean; error?: string }>
  salir: () => Promise<void>
  decir: (audio: ArrayBuffer) => void
  presentar: (que: string) => Promise<{ ok: boolean; error?: string }>
  mover: (accion: 'subir' | 'bajar' | 'arriba' | 'parar') => Promise<{ ok: boolean }>
  mirar: () => Promise<string>
  ver: (si: boolean) => Promise<boolean>
  oir: (cb: (audio: ArrayBuffer, desde: number, hasta: number) => void) => () => void
  estado: (cb: (e: { fase: string; texto: string }) => void) => () => void
}
/** Lo de la app de JARVIS (Electron) para entrar por link; en el navegador no está. */
export const puenteReunion = () => (window as unknown as { jarvis?: { reunion?: PuenteReunion } }).jarvis?.reunion ?? null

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
  const puente = o.link ? puenteReunion() : null
  if (o.link && !puente) throw new Error('Entrar por link solo se puede en la app de JARVIS (no en el navegador).')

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
  let dentro = !puente
  const mias: [number, number][] = []
  const quitar: (() => void)[] = []

  const agregar = (quien: Quien, texto: string) => {
    const l = { id: ++n, quien, texto, t: Date.now() }
    todas.push(l)
    pendientes.push(l)
    av.onLinea(l)
    return l
  }

  const mic = await getMic()
  let ctx: AudioContext | null = null
  let destino: MediaStreamAudioDestinationNode | null = null
  let salida: HTMLAudioElement | null = null

  if (puente) {
    // -- por link: JARVIS entra a Meet como participante --------------------------------------
    quitar.push(puente.estado((e) => {
      dentro = e.fase === 'dentro'
      av.onFase?.(e.fase)
      av.onEstado(e.texto)
    }))
    quitar.push(puente.oir((audio, desde, hasta) => {
      if (desde < hablandoHasta || esEco(desde, hasta, mias)) return
      void transcribir('cliente', new Blob([audio], { type: 'audio/webm' }), desde)
    }))
    const ok = await puente.entrar(o.link!, `JARVIS (Asistente IA${nombre ? ` de ${nombre}` : ''})`)
    if (!ok.ok) {
      for (const q of quitar) q()
      throw new Error(ok.error || 'No pude abrir la reunión.')
    }
  } else {
    // -- en tu PC: el micrófono virtual -------------------------------------------------------
    const cable = await buscarCable()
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
    if (!destino) av.onEstado('JARVIS no puede hablar dentro de esta llamada: falta el micrófono virtual VB-CABLE (gratis, vb-audio.com/Cable). Igual escucha, toma notas y te sugiere. Con Google Meet, mejor pega el link: así entra él solo.')
  }
  const puedeHablar = () => (puente ? dentro : !!destino)

  // -- decir algo en la llamada ----------------------------------------------------------------
  let fila = Promise.resolve()
  const decir = (texto: string) => {
    fila = fila.then(async () => {
      if (terminado || !texto.trim()) return
      if (!puedeHablar()) return av.onEstado(puente ? 'JARVIS todavía no está dentro de la reunión.' : 'Sin micrófono virtual, JARVIS no puede hablar en la llamada.')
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
        const buf = await ctx.decodeAudioData(datos.slice(0))
        hablandoHasta = Date.now() + buf.duration * 1000 + 800
        av.onHablando(true)
        agregar('jarvis', t)
        if (puente) {
          // Por link lo oyes en tu propia llamada, como a cualquiera.
          puente.decir(datos)
          await new Promise((ok) => setTimeout(ok, buf.duration * 1000))
        } else {
          const src = ctx.createBufferSource()
          src.buffer = buf
          if (destino) src.connect(destino)
          src.connect(ctx.destination) // tú también lo oyes
          await new Promise<void>((ok) => { src.onended = () => ok(); src.start() })
        }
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
      if (modo === 'responder' && puedeHablar() && ultimaVozYo < pedidoEn - 300 && ultimoCliente <= pedidoEn) void decir(d)
    } catch {
      av.onEstado('No pude pedir la sugerencia al cerebro de JARVIS.')
    }
  }

  // -- oír ------------------------------------------------------------------------------------
  async function transcribir(quien: 'yo' | 'cliente', blob: Blob, empezo: number) {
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
        onEnd: (audio) => {
          if (quien === 'yo') mias.push([empezo, Date.now()]), mias.splice(0, Math.max(0, mias.length - 40))
          void transcribir(quien, audio, empezo)
        },
        onLevel: () => {},
        onError: (m) => av.onEstado(m),
      },
      fuente,
    )
  }

  const vads: Vad[] = [await oir('yo', mic)]
  let sistema: MediaStream | null = null
  if (!puente) {
    sistema = await audioDelSistema()
    if (sistema) vads.push(await oir('cliente', sistema))
    else av.onEstado('No pude escuchar el audio de la computadora (lo que dice la otra persona). En Windows funciona solo; en Mac o Linux, por ahora JARVIS solo oye tu micrófono.')
  }

  return {
    decir,
    cambiarModo: (m) => { modo = m },
    puedeHablar,
    porLink: !!puente,
    presentar: async (que) => {
      if (!puente) return 'Presentar solo se puede cuando JARVIS entra por link.'
      const r2 = await puente.presentar(que)
      if (r2.ok) agregar('vista', `(JARVIS presenta: ${que})`)
      return r2.ok ? '' : r2.error || 'No pude presentarla.'
    },
    mover: async (accion) => { await puente?.mover(accion) },
    mirar: async () => {
      if (!puente) return av.onEstado('Mirar lo que comparten solo se puede cuando JARVIS entra por link.')
      const foto = await puente.mirar()
      if (!foto) return av.onEstado('No veo nada compartido en la llamada.')
      try {
        const res = await post('/reunion/mirar', { imagen: foto })
        const { texto = '', error = '' } = (await res.json().catch(() => ({}))) as { texto?: string; error?: string }
        if (error) return av.onEstado(error)
        if (texto) agregar('vista', texto)
      } catch {
        av.onEstado('No pude mirar la pantalla compartida.')
      }
    },
    ver: (si) => void puente?.ver(si),
    terminar: async () => {
      terminado = true
      clearTimeout(reloj)
      for (const v of vads) v.stop()
      for (const t of sistema?.getTracks() ?? []) t.stop()
      for (const q of quitar) q()
      if (puente) await puente.salir().catch(() => {})
      salida?.pause()
      void ctx?.close().catch(() => {})
      const res = await post('/reunion/terminar', { todas })
      return ((await res.json().catch(() => ({}))) as { resumen?: string; archivo?: string }) as { resumen: string; archivo: string }
    },
  }
}
