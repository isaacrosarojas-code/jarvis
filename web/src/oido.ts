/**
 * El oído de una conversación seguida (la reunión con tu equipo): no hay que pulsar nada para hablar. Con tu voz empieza a
 * grabar, con un silencio la pasa a texto en tu computadora (`/api/dictado`) y la entrega. Guarda siempre el último medio
 * segundo, para no comerse la primera sílaba. El audio no se guarda en ningún lado.
 */
const CADA = 50
/** Seguido por encima del umbral para que cuente como voz, y el silencio que la da por terminada. */
const EMPIEZA = 200
const CALLA = 950
const MAXIMO = 40_000

export interface Oido { parar(): void; nivel(): number }

export function oirSeguido(stream: MediaStream, o: { mudo(): boolean; /** Alguien suena por tus parlantes: lo que se cuela en el micrófono no es tu voz. */ suena(): boolean; alEmpezar(): void; alTerminar(texto: string): void }): Oido {
  const cx = new AudioContext()
  void cx.resume().catch(() => {})
  const fuente = cx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()))
  const mide = cx.createAnalyser()
  mide.fftSize = 1024
  const atras = cx.createDelay(1)
  atras.delayTime.value = 0.6
  const salida = cx.createMediaStreamDestination()
  fuente.connect(mide)
  fuente.connect(atras).connect(salida)
  const muestras = new Float32Array(mide.fftSize)
  let piso = 0.004
  let nivel = 0
  let alto = 0
  let bajo = 0
  let graba: MediaRecorder | undefined
  let desde = 0
  let vivo = true

  const cortar = () => {
    const g = graba
    graba = undefined
    // Lo que suena va 0,6 s atrasado: se espera ese resto antes de cortar.
    setTimeout(() => g?.state === 'recording' && g.stop(), 620)
  }
  const reloj = setInterval(() => {
    mide.getFloatTimeDomainData(muestras)
    let s = 0
    for (const v of muestras) s += v * v
    const e = Math.sqrt(s / muestras.length)
    nivel = o.mudo() ? 0 : Math.min(1, Math.max(0, (e - 0.006) * 11))
    if (o.mudo()) {
      alto = 0
      if (graba) cortar()
      return
    }
    if (!graba) piso = Math.max(0.0025, piso + (e - piso) * (e > piso ? 0.008 : 0.06))
    const umbral = Math.max(0.014, piso * 3.2) * (!graba && o.suena() ? 1.7 : 1)
    if (!graba) {
      alto = e > umbral ? alto + CADA : 0
      if (alto < (o.suena() ? EMPIEZA + 100 : EMPIEZA)) return
      alto = bajo = 0
      desde = Date.now()
      const trozos: Blob[] = []
      const g = new MediaRecorder(salida.stream, MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? { mimeType: 'audio/webm;codecs=opus' } : undefined)
      graba = g
      g.ondataavailable = (x) => { if (x.data.size) trozos.push(x.data) }
      g.onstop = () => {
        const audio = new Blob(trozos, { type: g.mimeType || 'audio/webm' })
        void fetch('/api/dictado', { method: 'POST', headers: { 'content-type': audio.type }, body: audio })
          .then(async (r) => (r.ok ? String(((await r.json()) as { texto?: string }).texto ?? '') : ''), () => '')
          .then((t) => vivo && o.alTerminar(t))
      }
      g.start(250)
      o.alEmpezar()
      return
    }
    bajo = e > umbral * 0.6 ? 0 : bajo + CADA
    if (bajo >= CALLA || Date.now() - desde > MAXIMO) cortar()
  }, CADA)

  return {
    nivel: () => nivel,
    parar: () => {
      vivo = false
      clearInterval(reloj)
      if (graba?.state === 'recording') graba.stop()
      void cx.close().catch(() => {})
    }
  }
}
