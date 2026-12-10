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
import { buscarNombre } from '../../../shared/nombre-oido'
import { decidirTurno, ESPERA_AL_DUENO, esPregunta, esRelleno, meNombran, ordenDelDueno, pareceIngles, SILENCIO_PARA_HABLAR } from '../../../shared/turnos'

export type Quien = 'yo' | 'cliente' | 'jarvis' | 'vista'
/** `nombre`: quién lo dijo según Meet (los subtítulos traen el nombre de cada uno). */
export type Linea = { id: number; quien: Quien; texto: string; t: number; nombre?: string }
/** Quiénes están en la llamada (por link). */
export type Sala = { total: number; personas: string[] }
/** notas: solo escucha y resume · sugerir: además te dice qué responder · responder: además lo dice él si tú no hablas. */
export type ModoReunion = 'notas' | 'sugerir' | 'responder'
export type OpcionesReunion = { voz: string; producto: string; notas: string; objetivo: string; modo: ModoReunion; link?: string; saludo?: string }

/** Lo que dice al entrar (se presenta como IA) y al irse. Exportado para el panel. */
export const saludoDe = (nombre: string, asistente = 'JARVIS') =>
  `Hola a todos, soy ${asistente}, el asistente de inteligencia artificial${nombre ? ` de ${nombre}` : ''}. Voy a tomar notas y puedo ayudar con sus dudas: si me necesitan, solo díganme «${asistente}».`
export const despedidaDe = (nombre: string) =>
  `Gracias a todos. Me retiro de la reunión${nombre ? `; ${nombre} les comparte el resumen` : ''}. ¡Hasta luego!`
export type AvisosReunion = {
  onLinea: (l: Linea) => void
  onSugerencia: (texto: string) => void
  onEstado: (texto: string) => void
  onHablando: (si: boolean) => void
  /** Por link: cómo va JARVIS en la llamada. */
  onFase?: (fase: string) => void
  /** El dueño lo mandó a callar (true) o a participar (false) por voz. */
  onSilencio?: (si: boolean) => void
  /** Por link: cuántos hay en la llamada y quiénes. */
  onSala?: (s: Sala) => void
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
  /** Que deje de hablar ya. */
  callar: () => void
  /** En silencio no participa (sigue tomando notas) hasta que se le quite. */
  silenciar: (si: boolean) => void
  terminar: () => Promise<{ resumen: string; archivo: string }>
}

type PuenteReunion = {
  entrar: (link: string, nombre: string) => Promise<{ ok: boolean; error?: string }>
  salir: () => Promise<void>
  decir: (audio: ArrayBuffer) => void
  callar: () => void
  oirHabla: (cb: (t: number, que: 'empieza' | 'termina') => void) => () => void
  presentar: (que: string) => Promise<{ ok: boolean; error?: string }>
  mover: (accion: 'subir' | 'bajar' | 'arriba' | 'parar') => Promise<{ ok: boolean }>
  mirar: () => Promise<string>
  ver: (si: boolean) => Promise<boolean>
  oir: (cb: (audio: ArrayBuffer, desde: number, hasta: number) => void) => () => void
  frases?: (cb: (quien: string, texto: string, t: number) => void) => () => void
  sala?: (cb: (s: Sala) => void) => () => void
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

/** Al registro de reuniones del puente (DATOS/jarvis-reunion.log), para saber qué pasó sin estar ahí. */
const registrar = (texto: string) => void post('/reunion/registro', { texto }).catch(() => {})

export async function empezarReunion(o: OpcionesReunion, avisos: AvisosReunion): Promise<Reunion> {
  const av: AvisosReunion = {
    ...avisos,
    onEstado: (t) => { registrar(`estado: ${t}`); avisos.onEstado(t) },
    onFase: (f) => { registrar(`fase: ${f}`); avisos.onFase?.(f) },
  }
  registrar(`empieza: ${o.link ? 'por link ' + o.link : 'en la PC'} · voz ${o.voz} · modo ${o.modo} · producto ${o.producto || '-'}`)
  let modo = o.modo
  const puente = o.link ? puenteReunion() : null
  if (o.link && !puente) throw new Error('Entrar por link solo se puede en la app de JARVIS (no en el navegador).')

  const r = await post('/reunion/empezar', { producto: o.producto, notas: o.notas, objetivo: o.objetivo })
  const { nombre = '', asistente = 'JARVIS' } = (await r.json().catch(() => ({}))) as { nombre?: string; asistente?: string }

  const todas: Linea[] = []
  let pendientes: Linea[] = []
  let n = 0
  let ultimaVozYo = 0
  let ultimoCliente = 0
  let hablandoHasta = 0
  let presentado = false
  let avisoVoz = false
  let terminado = false
  let reloj: number | undefined
  let dentro = !puente
  const mias: [number, number][] = []
  const quitar: (() => void)[] = []
  // Por link, los subtítulos de Meet son el oído principal: traen quién dijo qué. Mientras lleguen, lo que oye tu
  // micrófono no se usa (sería tu cuarto) si tú también estás en la llamada, y el audio de la llamada no se transcribe
  // dos veces.
  let ultimaFraseSubs = 0
  let duenoEnLlamada = false
  // Si Meet escribe en inglés lo que se dice en español, sus palabras no sirven: JARVIS oye el audio de la llamada con su
  // propio oído (en español) y de los subtítulos toma solo quién está hablando.
  const enIngles: boolean[] = []
  let subsEnIngles = false
  let hablanteSubs = { nombre: '', t: 0 }
  const subsVivos = () => !subsEnIngles && Date.now() - ultimaFraseSubs < 120_000
  let sala: Sala = { total: 0, personas: [] }
  // Cuando lo llaman solo por su nombre («JARVIS…»), como una persona contesta corto y escucha lo que sigue.
  let atento: { quien: string; hasta: number } | null = null
  let ultimoAcuse = 0
  const ACUSES = ['¿Sí?', 'Dime.', 'Te escucho.', 'Sí, dime.', 'Aquí estoy.']
  const primeraPalabra = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().split(/\s+/)[0] || ''
  const esDueno = (hablante: string) => !!nombre && primeraPalabra(hablante) === primeraPalabra(nombre)

  const agregar = (quien: Quien, texto: string, hablante?: string) => {
    const l: Linea = { id: ++n, quien, texto, t: Date.now(), ...(hablante ? { nombre: hablante } : {}) }
    registrar(`${hablante ? `${quien} (${hablante})` : quien}: ${texto}`)
    todas.push(l)
    pendientes.push(l)
    av.onLinea(l)
    return l
  }

  // Por link el micrófono no es obligatorio (oye por los subtítulos de Meet): si no hay o está ocupado, sigue sin él.
  let mic: MediaStream | null = null
  try {
    mic = await getMic()
  } catch (e) {
    if (!puente) throw e
    registrar(`sin micrófono: ${e instanceof Error ? e.message : e}`)
  }
  let ctx: AudioContext | null = null
  let destino: MediaStreamAudioDestinationNode | null = null
  let salida: HTMLAudioElement | null = null

  if (puente) {
    // -- por link: JARVIS entra a Meet como participante --------------------------------------
    let saludado = false
    quitar.push(puente.estado((e) => {
      dentro = e.fase === 'dentro'
      av.onFase?.(e.fase)
      av.onEstado(e.texto)
      // Al entrar saluda, como haría una persona (y así queda dicho que es una IA).
      if (dentro && !saludado) {
        saludado = true
        setTimeout(() => {
          if (terminado) return
          presentado = true
          void decir((o.saludo ?? '').trim() || saludoDe(nombre, asistente))
        }, 2500)
      }
    }))
    quitar.push(puente.oir((audio, desde, hasta) => {
      // Por link la llamada no trae su propia voz: se oye todo, también si le hablan encima. Con subtítulos, ya está.
      if (esEco(desde, hasta, mias) || subsVivos()) return
      void transcribir('cliente', new Blob([audio], { type: 'audio/webm' }), desde)
    }))
    if (puente.frases) quitar.push(puente.frases((hablante, texto) => {
      if (terminado) return
      ultimaFraseSubs = Date.now()
      hablanteSubs = { nombre: hablante, t: Date.now() }
      const dueno = esDueno(hablante)
      if (dueno) duenoEnLlamada = true
      enIngles.push(pareceIngles(texto))
      enIngles.splice(0, Math.max(0, enIngles.length - 6))
      if (!subsEnIngles && enIngles.filter(Boolean).length >= 3) {
        subsEnIngles = true
        registrar('subtítulos: Meet los escribe en inglés; JARVIS pasa a oír el audio de la llamada en español')
        av.onEstado('Meet escribe los subtítulos en inglés: JARVIS oye el audio de la llamada directamente.')
      }
      if (subsEnIngles) return
      void procesar(dueno ? 'yo' : 'cliente', texto, hablante)
    }))
    if (puente.sala) quitar.push(puente.sala((s2) => { sala = s2; av.onSala?.(s2) }))
    const ok = await puente.entrar(o.link!, `${asistente} (Asistente IA${nombre ? ` de ${nombre}` : ''})`)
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
        if (mic) ctx.createMediaStreamSource(mic).connect(destino)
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

  // -- turnos: quién habla ahora --------------------------------------------------------------
  // Para no interrumpir: cuántos están hablando y cuándo calló el último. Por link lo cuenta la ventana de la llamada
  // (todos, también tú); en tu PC, los dos oídos.
  let hablandoAlguien = 0
  let ultimoSonido = Date.now()
  let silenciado = false
  let ultimaSuya = 0
  let tanda = 0 // sube al callarlo: lo que iba a decir se olvida
  let sonandoLocal: AudioBufferSourceNode | null = null
  let jarvisHablando = false
  const empiezaAlguien = () => {
    hablandoAlguien++
    // Le hablan encima (por link): se calla ya y deja seguir la reunión.
    if (jarvisHablando && puente) callar('Me callé: alguien empezó a hablar.')
  }
  const terminaAlguien = (t = Date.now()) => {
    hablandoAlguien = Math.max(0, hablandoAlguien - 1)
    ultimoSonido = Math.max(ultimoSonido, t)
  }
  function callar(aviso?: string) {
    tanda++
    if (puente) puente.callar()
    try { sonandoLocal?.stop() } catch { /* ya paró */ }
    sonandoLocal = null
    if (jarvisHablando && aviso) av.onEstado(aviso)
  }
  /** Espera un silencio de verdad (nadie hablando y ~1,5 s callados) o hasta `max` ms. true si lo consiguió. */
  const esperarTurno = async (max: number, mia: number) => {
    const hasta = Date.now() + max
    while (Date.now() < hasta) {
      if (mia !== tanda || terminado) return false
      if (hablandoAlguien === 0 && Date.now() - ultimoSonido >= SILENCIO_PARA_HABLAR) return true
      await new Promise((ok) => setTimeout(ok, 150))
    }
    return false
  }
  if (puente) {
    quitar.push(puente.oirHabla((t, que) => (que === 'empieza' ? empiezaAlguien() : terminaAlguien(t))))
  }

  // -- decir algo en la llamada ----------------------------------------------------------------
  let fila = Promise.resolve()
  /** `pedido`: se lo pidieron (botón, el dueño, lo nombraron): espera su turno igual, pero más tiempo. */
  const decir = (texto: string, pedido = true) => {
    const mia = tanda
    fila = fila.then(async () => {
      if (terminado || !texto.trim() || mia !== tanda) return
      if (!puedeHablar()) return av.onEstado(puente ? 'JARVIS todavía no está dentro de la reunión.' : 'Sin micrófono virtual, JARVIS no puede hablar en la llamada.')
      let t = texto.trim()
      // La primera vez, siempre: que nadie crea que habla con una persona.
      const presentarse = !presentado
      if (presentarse) t = `Hola, soy el asistente de inteligencia artificial${nombre ? ` de ${nombre}` : ''}. ${t}`
      try {
        const res = await post('/reunion/tts', { texto: t, voz: o.voz })
        if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `voz ${res.status}`)
        const aviso = res.headers.get('x-jarvis-aviso')
        if (aviso && !avisoVoz) { avisoVoz = true; av.onEstado(decodeURIComponent(aviso)) }
        const datos = await res.arrayBuffer()
        ctx ??= new AudioContext()
        const buf = await ctx.decodeAudioData(datos.slice(0))
        // Nunca interrumpe: espera que nadie hable. Si no llega el silencio, lo deja en sugerencia.
        if (!(await esperarTurno(pedido ? 12_000 : 6000, mia))) {
          if (mia === tanda && !terminado) av.onSugerencia(texto)
          return
        }
        if (presentarse) presentado = true
        hablandoHasta = Date.now() + buf.duration * 1000 + 800
        jarvisHablando = true
        av.onHablando(true)
        agregar('jarvis', t)
        if (puente) {
          // Por link lo oyes en tu propia llamada, como a cualquiera.
          puente.decir(datos)
          const fin = Date.now() + buf.duration * 1000
          while (Date.now() < fin && mia === tanda) await new Promise((ok) => setTimeout(ok, 100))
        } else {
          const src = ctx.createBufferSource()
          src.buffer = buf
          if (destino) src.connect(destino)
          src.connect(ctx.destination) // tú también lo oyes
          sonandoLocal = src
          await new Promise<void>((ok) => { src.onended = () => ok(); src.start() })
          sonandoLocal = null
        }
        registrar(`dijo (${buf.duration.toFixed(1)} s, ${puente ? 'en la llamada' : destino ? 'por el cable' : 'solo aquí'})`)
      } catch (e) {
        av.onEstado(`No pude decirlo: ${e instanceof Error ? e.message : e}`)
      } finally {
        if (jarvisHablando) ultimoSonido = Date.now()
        jarvisHablando = false
        av.onHablando(false)
      }
    })
    return fila
  }

  // -- qué responder y si le toca -------------------------------------------------------------
  const sugerir = async (sit: { nombrado: boolean; pregunta: boolean; delDueno: boolean }) => {
    if (terminado || !pendientes.length) return
    const turno = decidirTurno({ modo, silenciado, ...sit, desdeSuUltima: Date.now() - ultimaSuya })
    if (turno === 'nada') return
    const nuevas = pendientes
    pendientes = []
    const pedidoEn = Date.now()
    const mia = tanda
    const marca = sit.delDueno && sit.nombrado ? 'EL DUEÑO TE PIDE' : sit.nombrado ? 'TE NOMBRARON' : sit.pregunta ? 'PREGUNTA' : 'COMENTARIO'
    try {
      const res = await post('/reunion/sugerir', { nuevas, marca, sala })
      const { decir: d = '', error = '' } = (await res.json().catch(() => ({}))) as { decir?: string; error?: string }
      if (error) return av.onEstado(error)
      if (!d || mia !== tanda) return
      av.onSugerencia(d)
      if (turno !== 'hablar' || !puedeHablar()) return
      if (!sit.nombrado) {
        // Una pregunta al aire: primero le deja responder al dueño (como haría una persona del equipo).
        await new Promise((ok) => setTimeout(ok, ESPERA_AL_DUENO))
        if (ultimaVozYo >= pedidoEn - 300 || ultimoCliente > pedidoEn || mia !== tanda) return
        ultimaSuya = Date.now()
      }
      void decir(d, sit.nombrado)
    } catch {
      av.onEstado('No pude pedir la sugerencia al cerebro de JARVIS.')
    }
  }

  // -- oír ------------------------------------------------------------------------------------
  async function transcribir(quien: 'yo' | 'cliente', blob: Blob, empezo: number) {
    // Lo que JARVIS dijo vuelve por tus parlantes a tu micrófono (y en tu PC, al audio del sistema): no es nadie hablando.
    // Por link, lo de la llamada no trae su voz: ahí se oye todo, también si le hablan encima.
    if (empezo < hablandoHasta && (quien === 'yo' || !puente)) return
    try {
      const res = await fetch(`${BRIDGE_HTTP_URL}/stt`, { method: 'POST', headers: { 'content-type': blob.type || 'audio/webm' }, body: blob })
      if (!res.ok) return
      const { text = '' } = (await res.json()) as { text?: string }
      const t = text.trim()
      if (!t || terminado) return
      // Con subtítulos, tu micrófono no se usa si tú también estás en la llamada (ya llegas con tu nombre por ahí).
      if (puente && subsVivos() && (quien === 'cliente' || duenoEnLlamada)) return
      // Tú en la llamada: tu voz llega por el audio de la llamada, no por tu micrófono (sería dos veces).
      if (puente && quien === 'yo' && duenoEnLlamada) return
      // Del audio de la llamada, quién hablaba lo dicen los subtítulos aunque estén en otro idioma.
      if (puente && quien === 'cliente' && subsEnIngles && hablanteSubs.nombre && Math.abs(hablanteSubs.t - empezo) < 12_000) {
        const dueno = esDueno(hablanteSubs.nombre)
        return void (await procesar(dueno ? 'yo' : 'cliente', t, hablanteSubs.nombre))
      }
      await procesar(quien, t)
    } catch {
      /* sin oído un momento: la siguiente frase lo intenta de nuevo */
    }
  }

  /** Una frase oída (por subtítulos o transcrita): la anota y decide si JARVIS responde. */
  async function procesar(quien: 'yo' | 'cliente', t: string, hablante?: string) {
    try {
      agregar(quien, t, hablante)
      const nombrado0 = meNombran(t, asistente)
      // Solo su nombre («JARVIS», «oye JARVIS»): contesta corto, como una persona, y escucha lo que sigue de esa persona.
      const m = buscarNombre(t, asistente)
      const sinNombre = (m ? t.slice(0, m.index) + t.slice(m.index + m[0].length) : t).replace(/[^\p{L}\p{N}\s]/gu, ' ').trim()
      if (nombrado0 && sinNombre.split(/\s+/).filter(Boolean).length <= 1 && !silenciado && modo !== 'notas') {
        atento = { quien: hablante || quien, hasta: Date.now() + 12_000 }
        if (Date.now() - ultimoAcuse > 15_000) {
          ultimoAcuse = Date.now()
          void decir(ACUSES[Math.floor(Math.random() * ACUSES.length)])
        }
        return
      }
      // Lo que dice justo después de llamarlo es para JARVIS aunque no repita su nombre.
      const seguido = !!atento && Date.now() < atento.hasta && atento.quien === (hablante || quien)
      if (seguido) atento = null
      // «JARVIS, silencio» y «JARVIS, participa» valen de cualquiera (por link, tu voz llega por la llamada).
      const orden = ordenDelDueno(t, asistente)
      if (quien === 'cliente' && (orden === 'callar' || orden === 'participar')) {
        silenciado = orden === 'callar'
        av.onSilencio?.(silenciado)
        if (silenciado) { callar(); clearTimeout(reloj) }
        return av.onEstado(silenciado ? 'JARVIS en silencio. Dile «JARVIS, participa» para que vuelva.' : 'JARVIS vuelve a participar.')
      }
      if (quien === 'yo') {
        if (orden === 'callar') {
          silenciado = true
          av.onSilencio?.(true)
          callar()
          clearTimeout(reloj)
          return av.onEstado('JARVIS en silencio. Dile «JARVIS, participa» para que vuelva.')
        }
        if (orden === 'participar') {
          silenciado = false
          av.onSilencio?.(false)
          av.onEstado('JARVIS vuelve a participar.')
        }
        if (orden || seguido) {
          clearTimeout(reloj)
          reloj = window.setTimeout(() => void sugerir({ nombrado: true, pregunta: true, delDueno: true }), 700)
        }
        return
      }
      ultimoCliente = Date.now()
      const nombrado = nombrado0 || seguido
      if (!nombrado && esRelleno(t)) return // saludos y «ajá»: nada que responder
      // Espera un momento por si sigue hablando; luego decide si le toca.
      clearTimeout(reloj)
      reloj = window.setTimeout(() => void sugerir({ nombrado, pregunta: esPregunta(t), delDueno: false }), 900)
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
          // Por link tu voz ya la cuenta la llamada; en tu PC cuentan los dos oídos.
          if (!puente) hablandoAlguien++
        },
        onEnd: (audio) => {
          if (quien === 'yo') mias.push([empezo, Date.now()]), mias.splice(0, Math.max(0, mias.length - 40))
          if (!puente) terminaAlguien()
          void transcribir(quien, audio, empezo)
        },
        onLevel: () => {},
        onError: (m) => av.onEstado(m),
      },
      fuente,
    )
  }

  const vads: Vad[] = mic ? [await oir('yo', mic)] : []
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
    callar: () => callar(),
    silenciar: (si) => {
      silenciado = si
      if (si) callar()
    },
    terminar: async () => {
      terminado = true
      clearTimeout(reloj)
      for (const v of vads) v.stop()
      for (const t of sistema?.getTracks() ?? []) t.stop()
      // Se despide antes de colgar, si alguna vez habló en la llamada.
      if (puente && dentro && presentado) {
        terminado = false
        await decir(despedidaDe(nombre)).catch(() => {})
        terminado = true
      }
      for (const q of quitar) q()
      if (puente) await puente.salir().catch(() => {})
      salida?.pause()
      void ctx?.close().catch(() => {})
      const res = await post('/reunion/terminar', { todas })
      return ((await res.json().catch(() => ({}))) as { resumen?: string; archivo?: string }) as { resumen: string; archivo: string }
    },
  }
}
