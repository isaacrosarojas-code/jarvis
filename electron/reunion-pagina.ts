/**
 * Lo que JARVIS le cambia a Google Meet dentro del navegador con que entra a la llamada (`reunion.ts` lo pone en cada
 * página con CDP, antes que Meet):
 * - el micrófono: lo que entra es la voz de JARVIS (`__jarvisEntra({ que: 'decir' })`);
 * - la cámara: un cuadro con el núcleo de JARVIS y «Asistente IA de …», que late cuando habla;
 * - compartir pantalla: la página que JARVIS presenta (`__jarvisEntra({ que: 'cuadro' })`);
 * y escucha a todos: lee los subtítulos de Meet (quién dijo qué) y, de respaldo, el audio de la pestaña cortado en frases
 * por volumen; cuenta quiénes están en la sala. Todo sale por el enlace `__jarvisSale` (`frase`, `oido`, `habla`, `sala`,
 * `diag`). `__jarvisMirar()` da una foto de lo que otro comparte.
 * Se copia como texto (`enLaPagina.toString()`): no puede usar nada de fuera.
 */
/** `equipo`: su cámara son los cuadros que manda JARVIS Studio (`web/src/equipo-en-meet.ts`), más grandes. */
export type ConfigPagina = { nombre: string; equipo?: boolean }

/**
 * Lo nuevo de una fila de subtítulos, sabiendo lo que ya se mandó de ella. Meet reescribe la fila mientras alguien habla:
 * corrige palabras («como» → «cómo») y, en una frase larga, borra el principio. Cortar por el largo de lo mandado daba
 * pedazos de palabra («ome escuchas»): se busca dónde acaban en el texto de ahora las últimas palabras ya mandadas y se
 * manda lo que sigue, en palabras enteras. Sin nada en común, la fila ya es otra frase: va entera. Se copia como texto
 * a la página (`guionDePagina`), así que no usa nada de fuera.
 */
export function loNuevoDelSubtitulo(enviado: string, texto: string): string {
  const palabras = texto.split(/\s+/).filter(Boolean)
  if (!enviado.trim()) return palabras.join(' ')
  const igual = (p: string) => p.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const ya = enviado.split(/\s+/).filter(Boolean).map(igual).filter(Boolean)
  const ahora = palabras.map(igual)
  for (let k = Math.min(4, ya.length); k >= Math.min(2, ya.length); k--) {
    const cola = ya.slice(-k)
    for (let i = ahora.length - k; i >= 0; i--) if (cola.every((p, j) => ahora[i + j] === p)) return palabras.slice(i + k).join(' ')
  }
  return palabras.join(' ')
}

/** Lo que Meet pone en el recuadro de subtítulos y no es nadie hablando: el botón «Ir al final» y los nombres de iconos. */
export const NO_ES_DICHO = /^(ir al final|ir abajo|volver al final|jump to (the )?bottom|scroll to (the )?bottom|desplazarse hasta abajo)$/i

/** Corre en el mundo de la página (se copia como texto): no puede usar nada de fuera; `loNuevo` llega como argumento. */
export function enLaPagina(cfg: ConfigPagina, loNuevo: typeof loNuevoDelSubtitulo, noEsDicho: RegExp) {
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
  cam.width = cfg.equipo ? 1280 : 640
  cam.height = cfg.equipo ? 720 : 360
  const g = cam.getContext('2d')!
  const datosNivel = new Uint8Array(256)
  let fase = 0
  let ultimaImagen = 0
  const dibujar = () => {
    if (cfg.equipo && Date.now() - ultimaImagen < 6000) return
    g.setTransform(cam.width / 640, 0, 0, cam.width / 640, 0, 0)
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
  /** Un cuadro hecho fuera: el equipo en su reunión. */
  const ponerCamara = async (jpeg: ArrayBuffer) => {
    try {
      const img = await createImageBitmap(new Blob([jpeg], { type: 'image/jpeg' }))
      ultimaImagen = Date.now()
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.drawImage(img, 0, 0, cam.width, cam.height)
      img.close()
    } catch { /* cuadro roto */ }
  }
  const camara = cam.captureStream(cfg.equipo ? 15 : 10)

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
  const pantallaOriginal = md.getDisplayMedia ? md.getDisplayMedia.bind(md) : null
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

  // Lo que suena en la pestaña (todas las voces de la llamada), capturado como lo haría «compartir pestaña con audio».
  // Es lo que funciona de verdad: en Meet, las pistas de audio que llegan por WebRTC le dan silencio a WebAudio (en la
  // reunión del 7-dic, 4 pistas con pico 0,000 durante dos horas). `suppressLocalAudioPlayback` la calla en tus parlantes
  // sin silenciarla para la captura. La pide reunion.ts con un gesto de usuario simulado (CDP) al entrar.
  let pestanaOk = false
  Object.defineProperty(window, '__jarvisOirPestana', { value: async () => {
    if (pestanaOk) return 'ya'
    if (!pantallaOriginal) return 'sin getDisplayMedia'
    try {
      const s = await pantallaOriginal({
        video: true, audio: { suppressLocalAudioPlayback: true } as MediaTrackConstraints,
        preferCurrentTab: true, selfBrowserSurface: 'include', systemAudio: 'exclude', surfaceSwitching: 'exclude',
      } as DisplayMediaStreamOptions)
      for (const v of s.getVideoTracks()) v.stop()
      const pista = s.getAudioTracks()[0]
      if (!pista) return 'sin audio'
      propias.add(pista.id)
      const fuente = ctx.createMediaStreamSource(new MediaStream([pista]))
      fuente.connect(mezcla)
      fuente.connect(oido)
      pestanaOk = true
      for (const g2 of ganancias) g2.gain.value = 1
      for (const el of document.querySelectorAll('audio, video')) { (el as HTMLMediaElement).muted = false; (el as HTMLMediaElement).volume = 1 }
      return 'ok'
    } catch (e) {
      return 'no: ' + (e instanceof Error ? e.name + ' ' + e.message : String(e))
    }
  } })

  // Que la ventana de JARVIS no suene en tus parlantes (ya oyes la reunión en tu propia llamada), sin silenciar el
  // navegador entero: eso le daba un reloj de audio falso y su voz salía entrecortada. Con la pestaña capturada no hace
  // falta (y silenciaría lo capturado).
  const mudo = new WeakMap<BaseAudioContext, GainNode>()
  const ganancias: GainNode[] = []
  const conectarOriginal = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => unknown
  AudioNode.prototype.connect = function (this: AudioNode, destino: unknown, ...resto: unknown[]) {
    if (destino instanceof AudioDestinationNode && destino.context !== ctx) {
      let g = mudo.get(destino.context)
      if (!g) {
        g = destino.context.createGain()
        g.gain.value = pestanaOk ? 1 : 0
        ganancias.push(g)
        conectarOriginal.call(g, destino)
        mudo.set(destino.context, g)
      }
      return conectarOriginal.call(this, g, ...resto)
    }
    return conectarOriginal.call(this, destino, ...resto)
  } as typeof AudioNode.prototype.connect
  const silenciar = (el: HTMLMediaElement) => { if (pestanaOk) return; el.muted = true; el.volume = 0 }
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

  // Alguien está hablando si lo dice el audio o si los subtítulos de Meet se están escribiendo. Un solo aviso a JARVIS
  // al empezar y al terminar (sus turnos: no interrumpir, callarse si le hablan encima).
  let vozAudio = false
  let ultimoSub = 0
  let hablaAntes = false
  let empezoHabla = 0
  setInterval(() => {
    const ahora = Date.now()
    const habla = vozAudio || ahora - ultimoSub < 1100
    if (habla && !hablaAntes) { empezoHabla = ahora; salir({ que: 'habla', t: ahora, fase: 'empieza' }) }
    if (!habla && hablaAntes) salir({ que: 'habla', t: ahora, fase: 'termina' })
    hablaAntes = habla
    // Nunca «hablando» más de 40 s seguidos por un subtítulo colgado.
    if (habla && ahora - empezoHabla > 40_000) { ultimoSub = 0; vozAudio = false }
  }, 100)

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
      // Alguien habla de verdad (no un «ajá» ni un golpe): cuenta ya, para que JARVIS no lo pise.
      if (!avisado && ahora - desde >= 450 && ahora - ultimoRuido < 200) {
        avisado = true
        vozAudio = true
      }
      if (ahora - ultimoRuido > 800 || ahora - desde > 25_000) {
        grabando.stop()
        grabando = null
        vozAudio = false
      }
    }
  }, 50)

  // --- subtítulos de Meet: quién dice qué ------------------------------------------------------
  // El oído principal: Meet escribe lo que dice cada persona con su nombre (su propio dictado, bueno en español). Así
  // JARVIS sabe quién habló sin adivinar por la voz. Los nombres de clases de Meet cambian: se prueban varios y, si no
  // hay ninguno, se lee el texto del recuadro (nombre en la primera línea, lo dicho después).
  const propioNombre = cfg.nombre.toLowerCase()
  const esPropio = (q: string) => { const x = q.trim().toLowerCase(); return !x || x === 'tú' || x === 'tu' || x === 'you' || x === propioNombre || propioNombre.startsWith(x) }
  const textoDe = (el: Element) => ((el as HTMLElement).innerText || el.textContent || '').trim()
  const regionSubs = () => document.querySelector('[role="region"][aria-label*="ubtítulo" i], [role="region"][aria-label*="aption" i]')
    ?? document.querySelector('div[jsname="dsyhDe"]')?.parentElement ?? null
  type Fila = { quien: string; dicho: string; enviado: string; cambio: number }
  const filas = new Map<Element, Fila>()
  let ultimoQuien = ''
  let intentosSubs = 0
  let avisoSubs = 0
  let idiomaPuesto = false
  let intentosIdioma = 0
  let ultimoIdioma = 0
  let frasesEnviadas = 0
  let formaAnotada = false
  let desdeRegion = 0
  const leerFila = (fila: Element): { quien: string; texto: string } => {
    const nombreEl = fila.querySelector('.NWpY1d, .xoMHSc, .KcIKyf, .zs7s8d, [data-self-name]')
    let quien = nombreEl ? textoDe(nombreEl) : ''
    const copia = fila.cloneNode(true) as HTMLElement
    // Fuera el nombre, las imágenes, los botones y los iconos (Meet los escribe como texto: «arrow_downward»).
    for (const q of copia.querySelectorAll('.NWpY1d, .xoMHSc, .KcIKyf, .zs7s8d, img, button, [role="button"], i, [aria-hidden="true"], .google-material-icons, .material-icons-extended')) q.remove()
    let texto = (copia.innerText || copia.textContent || '').trim()
    if (!quien) {
      const lineas = textoDe(fila).split('\n').map((l) => l.trim()).filter(Boolean)
      if (lineas.length >= 2 && lineas[0].length <= 40) { quien = lineas[0]; texto = lineas.slice(1).join(' ') }
      else texto = lineas.join(' ')
    }
    texto = texto.replace(/\s+/g, ' ').replace(/^(?:[a-z]+_[a-z_]+\s*)+/, '').trim()
    return { quien: quien || ultimoQuien || 'Alguien', texto: noEsDicho.test(texto) ? '' : texto }
  }
  setInterval(() => {
    const ahora = Date.now()
    // Subtítulos apagados: se encienden (el botón solo existe mientras están apagados; si no se ve, la tecla «c», como
    // haría una persona). Se mira cada 8 s, porque Meet a veces los apaga solo.
    if (ahora - avisoSubs > 8000) {
      avisoSubs = ahora
      const etiqueta = (b: Element) => (b.getAttribute('aria-label') || '') + ' ' + ((b as HTMLElement).innerText || '')
      const botones = [...document.querySelectorAll('button')]
      const boton = botones.find((b) => /\bactivar (los )?subtítulos|turn on captions|mostrar (los )?subtítulos|show captions/i.test(etiqueta(b)))
      // Ya encendidos (está el botón de apagarlos): la tecla «c» los apagaría. Pasa cuando alguien presenta y el recuadro
      // cambia de sitio.
      const encendidos = botones.some((b) => /desactivar (los )?subtítulos|turn off captions|ocultar (los )?subtítulos|hide captions/i.test(etiqueta(b)))
      if (boton) boton.click()
      else if (!regionSubs() && !encendidos) document.body?.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', keyCode: 67, which: 67, bubbles: true }))
      if (!regionSubs() && ++intentosSubs % 4 === 0) salir({ que: 'diag', texto: encendidos ? 'subtítulos: encendidos, pero no encuentro su recuadro' : `subtítulos: todavía apagados (botón ${boton ? 'sí' : 'no'})` })
    }
    const region = regionSubs()
    if (!region) return
    // Idioma de los subtítulos en español: si Meet cree que la reunión es en inglés, escribe lo dicho en español como
    // inglés. El selector está en el recuadro de subtítulos o, en otras versiones de Meet, fuera de él: se busca en los
    // dos sitios, hasta 3 veces, y se anota lo que se vio para ajustarlo si Meet cambia.
    if (!idiomaPuesto && ahora - ultimoIdioma > 20_000) {
      ultimoIdioma = ahora
      idiomaPuesto = ++intentosIdioma >= 3
      const rotulo = (b: Element) => `${b.getAttribute('aria-label') || ''} ${textoDe(b)}`.trim()
      const candidatos = (raiz: ParentNode) => [...raiz.querySelectorAll('button, [role="button"], [role="combobox"], [role="listbox"]')]
        .filter((b) => /idioma|language|ingl[eé]s|english/i.test(rotulo(b)) && !/traduc|translat/i.test(rotulo(b)))
      const idioma = candidatos(region)[0] ?? candidatos(document)[0]
      if (!idioma) salir({ que: 'diag', texto: `subtítulos: no encuentro dónde se elige el idioma; botones del recuadro: ${[...region.querySelectorAll('button, [role="button"]')].map(rotulo).filter(Boolean).slice(0, 8).join(' | ') || 'ninguno'}` })
      else if (/espa[nñ]ol|spanish/i.test(rotulo(idioma))) idiomaPuesto = true
      else {
        (idioma as HTMLElement).click()
        setTimeout(() => {
          const opcion = [...document.querySelectorAll('[role="option"], [role="menuitemradio"], li, [role="menuitem"]')].find((o) => /^espa[nñ]ol( \(latinoam[eé]rica\)| \(m[eé]xico\)| \(espa[nñ]a\))?$/i.test(textoDe(o).split('\n')[0].trim()))
          if (opcion) { (opcion as HTMLElement).click(); idiomaPuesto = true }
          else document.body?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }))
          salir({ que: 'diag', texto: `subtítulos: idioma ${opcion ? 'puesto en ' + textoDe(opcion).split('\n')[0] : `no encontré español (selector: ${rotulo(idioma).slice(0, 60)})`}` })
        }, 900)
      }
      if (intentosIdioma === 1) salir({ que: 'diag', texto: `subtítulos: encendidos (${region.getAttribute('aria-label') || 'recuadro'})` })
    }
    // Para ajustar si Meet cambia: si hay recuadro pero no salen frases en un minuto, se anota cómo es por dentro.
    if (!frasesEnviadas && !formaAnotada && ahora - desdeRegion > 60_000 && desdeRegion) {
      formaAnotada = true
      const forma = [...region.querySelectorAll('*')].slice(0, 25).map((e) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : ''}${e.getAttribute('jsname') ? '[' + e.getAttribute('jsname') + ']' : ''}`).join(' > ')
      salir({ que: 'diag', texto: `subtítulos: recuadro sin frases; forma: ${forma}; texto: ${textoDe(region).slice(0, 80)}` })
    }
    if (!desdeRegion) desdeRegion = ahora
    let hijos = [...region.querySelectorAll('div[jsname="dsyhDe"], div.CNusmb, div.TBMuR, div.nMcdL')]
    if (!hijos.length) hijos = [...region.children].filter((c) => textoDe(c))
    const vivas = new Set<Element>()
    for (const h of hijos) {
      if (h.matches('button, [role="button"]')) continue
      vivas.add(h)
      const { quien, texto } = leerFila(h)
      if (!texto) continue
      ultimoQuien = quien
      const f = filas.get(h)
      if (!f) { filas.set(h, { quien, dicho: texto, enviado: '', cambio: ahora }); if (!esPropio(quien)) ultimoSub = ahora; continue }
      if (f.dicho !== texto) { f.dicho = texto; f.quien = quien; f.cambio = ahora; if (!esPropio(quien)) ultimoSub = ahora }
    }
    // Una frase está lista cuando su texto no cambia en 1,3 s (o su fila desapareció): se manda lo nuevo.
    for (const [el, f] of filas) {
      const quieta = ahora - f.cambio > 1300 || !vivas.has(el)
      if (quieta && f.dicho !== f.enviado) {
        const nuevo = loNuevo(f.enviado, f.dicho)
        f.enviado = f.dicho
        if (nuevo && !esPropio(f.quien)) {
          if (!frasesEnviadas++) salir({ que: 'diag', texto: 'subtítulos: llegan frases con nombre' })
          salir({ que: 'frase', quien: f.quien, texto: nuevo, t: f.cambio })
        }
      }
      if (!vivas.has(el)) filas.delete(el)
    }
  }, 400)

  // --- la sala: cuántos hay y quiénes ---------------------------------------------------------
  let salaAntes = ''
  setInterval(() => {
    const vistos = new Map<string, string>()
    for (const t of document.querySelectorAll('[data-participant-id]')) {
      const id = t.getAttribute('data-participant-id') || ''
      if (!id || vistos.has(id)) continue
      const n = t.querySelector('[data-self-name], .zWGUib, .XEazBc, .adnwBd, .dwSJ2e')
      let nombre = n ? textoDe(n) : ''
      if (!nombre) nombre = textoDe(t).split('\n').map((l) => l.trim()).find((l) => l.length > 1 && l.length <= 40 && !/^(fijar|pin|más|more|silenciar|mute|tú|you)$/i.test(l)) || ''
      vistos.set(id, nombre)
    }
    // El número del botón «Personas» (cuenta también a los que no tienen recuadro en pantalla).
    const boton = [...document.querySelectorAll('button, [role="button"]')].find((b) => /personas|people|participantes|participants|mostrar a todos|show everyone/i.test(b.getAttribute('aria-label') || ''))
    const enBoton = boton ? Number(((boton.getAttribute('aria-label') || '') + ' ' + textoDe(boton)).match(/\d+/)?.[0] || 0) : 0
    const personas = [...new Set([...vistos.values()].filter(Boolean))]
    const total = Math.max(enBoton, vistos.size)
    const clave = total + '|' + personas.join('|')
    if (clave !== salaAntes && total > 0) { salaAntes = clave; salir({ que: 'sala', total, personas, seguro: enBoton > 0 }) }
  }, 3000)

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
      else if (d.que === 'camara' && d.b64) void ponerCamara(deB64(d.b64))
      else if (d.que === 'callar') callar()
    },
  })
}
