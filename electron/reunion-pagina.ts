/**
 * Lo que JARVIS le cambia a Google Meet dentro del navegador con que entra a la llamada (`reunion.ts` lo pone en cada
 * página con CDP, antes que Meet):
 * - el micrófono: lo que entra es la voz de JARVIS (`__jarvisEntra({ que: 'decir' })`);
 * - la cámara: un cuadro con el núcleo de JARVIS y «Asistente IA de …», que late cuando habla;
 * - compartir pantalla: la página que JARVIS presenta (`__jarvisEntra({ que: 'cuadro' })`);
 * y escucha a todos: el audio que llega de la llamada se corta en frases (por volumen) y cada frase sale por el enlace
 * `__jarvisSale` para pasarla a texto. `__jarvisMirar()` da una foto de lo que otro comparte.
 * Se copia como texto (`enLaPagina.toString()`): no puede usar nada de fuera.
 */
export type ConfigPagina = { nombre: string }

/** Corre en el mundo de la página (se copia como texto): no puede usar nada de fuera. */
export function enLaPagina(cfg: ConfigPagina) {
  // Hacia JARVIS: el enlace `__jarvisSale` que pone reunion.ts (CDP); de JARVIS: `__jarvisEntra`.
  const aB64 = (b: ArrayBuffer) => {
    const u = new Uint8Array(b)
    let s = ''
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000))
    return btoa(s)
  }
  const deB64 = (t: string) => {
    const s = atob(t)
    const u = new Uint8Array(s.length)
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i)
    return u.buffer
  }
  const salir = (d: Record<string, unknown>) => {
    const f = (window as unknown as { __jarvisSale?: (t: string) => void }).__jarvisSale
    if (f) f(JSON.stringify(d))
  }
  // «playback»: búferes más grandes, para que su voz no salga entrecortada aunque la máquina esté ocupada.
  const ctx = new AudioContext({ latencyHint: 'playback' })
  const propias = new Set<string>()
  const resumir = () => { if (ctx.state !== 'running') void ctx.resume() }
  setInterval(resumir, 1000)

  // --- micrófono de JARVIS ---------------------------------------------------------------
  const mic = ctx.createMediaStreamDestination()
  const nivelVoz = ctx.createAnalyser()
  nivelVoz.fftSize = 512
  const silencio = ctx.createConstantSource() // que la pista nunca quede «muerta»
  const casiNada = ctx.createGain()
  casiNada.gain.value = 0
  silencio.connect(casiNada).connect(mic)
  silencio.start()
  let cola = Promise.resolve()
  let tanda = 0
  const sonando = new Set<AudioBufferSourceNode>()
  const decir = (datos: ArrayBuffer) => {
    const mia = tanda
    cola = cola.then(async () => {
      if (mia !== tanda) return
      try {
        const buf = await ctx.decodeAudioData(datos)
        if (mia !== tanda) return
        const src = ctx.createBufferSource()
        src.buffer = buf
        src.connect(mic)
        src.connect(nivelVoz)
        sonando.add(src)
        await new Promise<void>((ok) => { src.onended = () => { sonando.delete(src); ok() }; src.start() })
      } catch { /* un audio malo no detiene la fila */ }
    })
  }
  /** Alguien habló encima: JARVIS se calla ya y olvida lo que iba a decir. */
  const callar = () => {
    tanda++
    for (const s of sonando) { try { s.stop() } catch { /* ya paró */ } }
    sonando.clear()
  }

  // --- cámara de JARVIS -----------------------------------------------------------------
  const cam = document.createElement('canvas')
  cam.width = 640
  cam.height = 360
  const g = cam.getContext('2d')!
  const datosNivel = new Uint8Array(256)
  let fase = 0
  const dibujar = () => {
    nivelVoz.getByteTimeDomainData(datosNivel)
    let s = 0
    for (const v of datosNivel) s += ((v - 128) / 128) ** 2
    const nivel = Math.min(1, Math.sqrt(s / datosNivel.length) * 6)
    fase += 0.08
    g.fillStyle = '#02141c'
    g.fillRect(0, 0, 640, 360)
    const r = 70 + nivel * 26 + Math.sin(fase) * 3
    const halo = g.createRadialGradient(320, 160, r * 0.2, 320, 160, r * 1.9)
    halo.addColorStop(0, 'rgba(94, 234, 255, 0.85)')
    halo.addColorStop(0.45, 'rgba(0, 170, 220, 0.35)')
    halo.addColorStop(1, 'rgba(0, 40, 60, 0)')
    g.fillStyle = halo
    g.beginPath(); g.arc(320, 160, r * 1.9, 0, Math.PI * 2); g.fill()
    g.strokeStyle = 'rgba(180, 250, 255, 0.9)'
    g.lineWidth = 3
    g.beginPath(); g.arc(320, 160, r, 0, Math.PI * 2); g.stroke()
    g.fillStyle = '#e8fdff'
    g.font = '600 30px sans-serif'
    g.textAlign = 'center'
    g.fillText(cfg.nombre.split(' (')[0].toUpperCase(), 320, 300)
    g.fillStyle = 'rgba(190, 245, 255, 0.75)'
    g.font = '18px sans-serif'
    g.fillText(cfg.nombre, 320, 330)
  }
  setInterval(dibujar, 100)
  dibujar()
  const camara = cam.captureStream(10)

  // --- lo que presenta -----------------------------------------------------------------------
  const pres = document.createElement('canvas')
  pres.width = 1280
  pres.height = 720
  const gp = pres.getContext('2d')!
  gp.fillStyle = '#02141c'
  gp.fillRect(0, 0, 1280, 720)
  const presentacion = pres.captureStream(6)
  const pintarCuadro = async (jpeg: ArrayBuffer) => {
    try {
      const img = await createImageBitmap(new Blob([jpeg], { type: 'image/jpeg' }))
      gp.drawImage(img, 0, 0, 1280, 720)
      img.close()
    } catch { /* cuadro roto */ }
  }

  // --- lo que Meet pide ----------------------------------------------------------------------
  const md = navigator.mediaDevices
  const dispositivos = [
    { deviceId: 'jarvis-mic', kind: 'audioinput', label: 'Micrófono de JARVIS', groupId: 'jarvis' },
    { deviceId: 'jarvis-cam', kind: 'videoinput', label: 'Cámara de JARVIS', groupId: 'jarvis' },
    { deviceId: 'default', kind: 'audiooutput', label: 'Altavoz', groupId: 'jarvis' },
  ].map((d) => ({ ...d, toJSON() { return { ...d } } }))
  md.enumerateDevices = async () => dispositivos as unknown as MediaDeviceInfo[]
  md.getUserMedia = async (c?: MediaStreamConstraints) => {
    resumir()
    const s = new MediaStream()
    if (c?.audio) s.addTrack(mic.stream.getAudioTracks()[0].clone())
    if (c?.video) s.addTrack(camara.getVideoTracks()[0].clone())
    for (const t of s.getTracks()) propias.add(t.id)
    return s
  }
  md.getDisplayMedia = async () => new MediaStream([presentacion.getVideoTracks()[0].clone()])

  // --- oír la llamada ------------------------------------------------------------------------
  const mezcla = ctx.createMediaStreamDestination()
  const oido = ctx.createAnalyser()
  oido.fftSize = 1024
  const conectadas = new Set<string>()
  const anclas: HTMLAudioElement[] = []
  const conectar = (pista: MediaStreamTrack) => {
    if (pista.kind !== 'audio' || pista.readyState !== 'live' || conectadas.has(pista.id) || propias.has(pista.id)) return
    conectadas.add(pista.id)
    const flujo = new MediaStream([pista])
    // Chromium entrega en silencio el audio remoto a WebAudio si la pista no suena también en un <audio> (aunque mudo).
    const ancla = new Audio()
    ancla.muted = true
    ancla.srcObject = flujo
    void ancla.play().catch(() => {})
    anclas.push(ancla)
    const fuente = ctx.createMediaStreamSource(flujo)
    fuente.connect(mezcla)
    fuente.connect(oido)
  }
  const pcs: RTCPeerConnection[] = []
  const PC = window.RTCPeerConnection
  const Envuelta = function (this: unknown, ...a: ConstructorParameters<typeof RTCPeerConnection>) {
    const pc = new PC(...a)
    pcs.push(pc)
    pc.addEventListener('track', (e) => conectar(e.track))
    return pc
  } as unknown as typeof RTCPeerConnection
  Envuelta.prototype = PC.prototype
  Object.setPrototypeOf(Envuelta, PC)
  window.RTCPeerConnection = Envuelta
  // Por si Meet recibe el audio por otro camino: cada 2 s mira lo que reciben las conexiones y lo que suena en la página.
  setInterval(() => {
    resumir()
    for (const pc of pcs) {
      if (pc.connectionState === 'closed') continue
      try { for (const r of pc.getReceivers()) if (r.track) conectar(r.track) } catch { /* cerrada */ }
    }
    for (const el of document.querySelectorAll('audio, video')) {
      const so = (el as HTMLMediaElement).srcObject
      if (so instanceof MediaStream) for (const t of so.getAudioTracks()) conectar(t)
    }
  }, 2000)

  // Que la ventana de JARVIS no suene en tus parlantes (ya oyes la reunión en tu propia llamada), sin silenciar el
  // navegador entero: eso le daba un reloj de audio falso y su voz salía entrecortada.
  const mudo = new WeakMap<BaseAudioContext, GainNode>()
  const conectarOriginal = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => unknown
  AudioNode.prototype.connect = function (this: AudioNode, destino: unknown, ...resto: unknown[]) {
    if (destino instanceof AudioDestinationNode && destino.context !== ctx) {
      let g = mudo.get(destino.context)
      if (!g) {
        g = destino.context.createGain()
        g.gain.value = 0
        conectarOriginal.call(g, destino)
        mudo.set(destino.context, g)
      }
      return conectarOriginal.call(this, g, ...resto)
    }
    return conectarOriginal.call(this, destino, ...resto)
  } as typeof AudioNode.prototype.connect
  const silenciar = (el: HTMLMediaElement) => { el.muted = true; el.volume = 0 }
  const reproducir = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    silenciar(this)
    return reproducir.call(this)
  }
  setInterval(() => { for (const el of document.querySelectorAll('audio, video')) silenciar(el as HTMLMediaElement) }, 1000)

  // Cada 10 s, cómo va el oído (para el registro de la reunión): cuántas pistas oye y qué tan fuerte.
  let pico = 0
  setInterval(() => {
    salir({ que: 'diag', texto: `oído: ${conectadas.size} pista(s) de la llamada, pico ${pico.toFixed(3)}, umbral ${(piso * 3).toFixed(3)}, audio ${ctx.state}` })
    pico = 0
  }, 10_000)

  // Frases por volumen: empieza al pasar el umbral, termina con 0,8 s de silencio (o a los 25 s).
  const muestra = new Float32Array(1024)
  let piso = 0.004
  let grabando: MediaRecorder | null = null
  let trozos: Blob[] = []
  let desde = 0
  let ultimoRuido = 0
  let avisado = false
  const tipo = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm'
  setInterval(() => {
    oido.getFloatTimeDomainData(muestra)
    let s = 0
    for (const v of muestra) s += v * v
    const e = Math.sqrt(s / muestra.length)
    if (e > pico) pico = e
    const ahora = Date.now()
    if (!grabando) {
      piso += (e - piso) * (e > piso ? 0.01 : 0.05)
      piso = Math.max(piso, 0.002)
    }
    const umbral = piso * 3
    if (!grabando && e > umbral) {
      trozos = []
      desde = ahora
      ultimoRuido = ahora
      avisado = false
      grabando = new MediaRecorder(mezcla.stream, { mimeType: tipo })
      grabando.ondataavailable = (x) => { if (x.data.size) trozos.push(x.data) }
      const inicio = desde
      grabando.onstop = async () => {
        const fin = Date.now()
        if (fin - inicio < 500) return
        const audio = await new Blob(trozos, { type: 'audio/webm' }).arrayBuffer()
        salir({ que: 'oido', audio: aB64(audio), desde: inicio, hasta: fin })
      }
      grabando.start(250)
    } else if (grabando) {
      if (e > umbral * 0.6) ultimoRuido = ahora
      // Alguien habla de verdad (no un «ajá» ni un golpe): se avisa ya, para que JARVIS no lo pise.
      if (!avisado && ahora - desde >= 450 && ahora - ultimoRuido < 200) {
        avisado = true
        salir({ que: 'habla', t: desde, fase: 'empieza' })
      }
      if (ahora - ultimoRuido > 800 || ahora - desde > 25_000) {
        grabando.stop()
        grabando = null
        if (avisado) salir({ que: 'habla', t: ahora, fase: 'termina' })
      }
    }
  }, 50)

  // --- mirar lo que otro comparte ---------------------------------------------------------
  Object.defineProperty(window, '__jarvisMirar', { value: () => {
    const videos = [...document.querySelectorAll('video')].filter((v) => v.videoWidth > 0 && v.readyState >= 2)
    const propias = new Set([camara.id, presentacion.id])
    const ajenas = videos.filter((v) => !(v.srcObject instanceof MediaStream && propias.has(v.srcObject.id)))
    const mejor = ajenas.sort((a, b) => b.videoWidth * b.videoHeight - a.videoWidth * a.videoHeight)[0]
    if (!mejor) return ''
    const c = document.createElement('canvas')
    const k = Math.min(1, 1280 / mejor.videoWidth)
    c.width = Math.round(mejor.videoWidth * k)
    c.height = Math.round(mejor.videoHeight * k)
    c.getContext('2d')!.drawImage(mejor, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.72).split(',')[1] ?? ''
  } })

  // --- lo que llega de JARVIS ----------------------------------------------------------------
  Object.defineProperty(window, '__jarvisEntra', {
    value: (d: { que: string; b64?: string }) => {
      if (d.que === 'decir' && d.b64) decir(deB64(d.b64))
      else if (d.que === 'cuadro' && d.b64) void pintarCuadro(deB64(d.b64))
      else if (d.que === 'callar') callar()
    },
  })
}
