/**
 * Dentro de la ventana con que JARVIS entra a Google Meet (`reunion.ts`). Antes que la página, le cambia a Meet:
 * - el micrófono: lo que entra es la voz de JARVIS (el audio que manda la cara con `reunion:decir`);
 * - la cámara: un cuadro con el núcleo de JARVIS y «Asistente IA de …», que late cuando habla;
 * - compartir pantalla: la página que JARVIS presenta (cuadros de `reunion:cuadro`);
 * y escucha a todos: el audio que llega de la llamada se corta en frases (por volumen) y cada frase va a la cara
 * (`reunion:oido`) para pasarla a texto. `window.__jarvisMirar()` da una foto de lo que otro comparte.
 */
import { contextBridge, ipcRenderer } from 'electron'

type Config = { nombre: string }

/** Corre en el mundo de la página (se copia como texto): no puede usar nada de fuera. */
function enLaPagina(cfg: Config) {
  const ctx = new AudioContext()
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
    g.fillText('JARVIS', 320, 300)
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
    return s
  }
  md.getDisplayMedia = async () => new MediaStream([presentacion.getVideoTracks()[0].clone()])

  // --- oír la llamada ------------------------------------------------------------------------
  const mezcla = ctx.createMediaStreamDestination()
  const oido = ctx.createAnalyser()
  oido.fftSize = 1024
  const conectadas = new Set<string>()
  const conectar = (pista: MediaStreamTrack) => {
    if (pista.kind !== 'audio' || conectadas.has(pista.id)) return
    conectadas.add(pista.id)
    const fuente = ctx.createMediaStreamSource(new MediaStream([pista]))
    fuente.connect(mezcla)
    fuente.connect(oido)
  }
  const PC = window.RTCPeerConnection
  const Envuelta = function (this: unknown, ...a: ConstructorParameters<typeof RTCPeerConnection>) {
    const pc = new PC(...a)
    pc.addEventListener('track', (e) => conectar(e.track))
    return pc
  } as unknown as typeof RTCPeerConnection
  Envuelta.prototype = PC.prototype
  Object.setPrototypeOf(Envuelta, PC)
  window.RTCPeerConnection = Envuelta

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
        window.postMessage({ jarvisSale: 'oido', audio, desde: inicio, hasta: fin }, '*', [audio])
      }
      grabando.start(250)
    } else if (grabando) {
      if (e > umbral * 0.6) ultimoRuido = ahora
      // Alguien habla de verdad (no un «ajá» ni un golpe): se avisa ya, para que JARVIS no lo pise.
      if (!avisado && ahora - desde >= 450 && ahora - ultimoRuido < 200) {
        avisado = true
        window.postMessage({ jarvisSale: 'habla', t: desde, que: 'empieza' }, '*')
      }
      if (ahora - ultimoRuido > 800 || ahora - desde > 25_000) {
        grabando.stop()
        grabando = null
        if (avisado) window.postMessage({ jarvisSale: 'habla', t: ahora, que: 'termina' }, '*')
      }
    }
  }, 50)

  // --- mirar lo que otro comparte ---------------------------------------------------------
  ;(window as unknown as { __jarvisMirar: () => string }).__jarvisMirar = () => {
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
  }

  // --- lo que llega de JARVIS ----------------------------------------------------------------
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || typeof e.data !== 'object') return
    const d = e.data as { jarvisEntra?: string; audio?: ArrayBuffer }
    if (d.jarvisEntra === 'decir' && d.audio) decir(d.audio)
    else if (d.jarvisEntra === 'callar') callar()
    else if (d.jarvisEntra === 'cuadro' && d.audio) void pintarCuadro(d.audio)
  })
}

const cfg = ipcRenderer.sendSync('reunion:config') as Config | null
if (cfg) {
  contextBridge.executeInMainWorld({ func: enLaPagina, args: [cfg] })
  const aBuffer = (x: unknown): ArrayBuffer | null => {
    if (x instanceof ArrayBuffer) return x
    if (ArrayBuffer.isView(x)) return x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) as ArrayBuffer
    return null
  }
  ipcRenderer.on('reunion:decir', (_e, audio: unknown) => {
    const b = aBuffer(audio)
    if (b) window.postMessage({ jarvisEntra: 'decir', audio: b }, '*', [b])
  })
  ipcRenderer.on('reunion:cuadro', (_e, jpeg: unknown) => {
    const b = aBuffer(jpeg)
    if (b) window.postMessage({ jarvisEntra: 'cuadro', audio: b }, '*', [b])
  })
  ipcRenderer.on('reunion:callar', () => window.postMessage({ jarvisEntra: 'callar' }, '*'))
  window.addEventListener('message', (e) => {
    const d = e.data as { jarvisSale?: string; audio?: ArrayBuffer; desde?: number; hasta?: number; t?: number; que?: string } | null
    if (e.source !== window || !d) return
    if (d.jarvisSale === 'habla') ipcRenderer.send('reunion:habla', d.t, d.que === 'termina' ? 'termina' : 'empieza')
    else if (d.jarvisSale === 'oido' && d.audio instanceof ArrayBuffer) ipcRenderer.send('reunion:oido', d.audio, d.desde, d.hasta)
  })
}
