import { useEffect, useRef } from 'react'
import { avisarBurbuja } from './lib/burbuja'
import { Aislar } from './ui/Aislar'
import { ponerEstilo } from './estilos'
import { AlCostado } from './ui/AlCostado'
import { LoQueVeo } from './ui/LoQueVeo'
import { Hud } from './ui/Hud'
import { Nucleo } from './ui/Nucleo'
import { HudPlus } from './ui/HudPlus'
import { StudioWidget } from './ui/StudioWidget'
import { Escribir } from './ui/Escribir'
import { Reunion } from './ui/Reunion'
import { introElegida } from './intros'
import { Boot } from './ui/Boot'
import { Fondo } from './ui/Fondo'
import { ElegirEstilo } from './ui/ElegirEstilo'
import { ElegirIntro } from './ui/ElegirIntro'
import { Ignition } from './ui/Ignition'
import { Diagnostics } from './ui/Diagnostics'
import { useStore } from './store'
import { anotarTurno, startVoice, diceSuNombre, sinNombreInicial, type Voice, type VoiceMode } from './lib/voice'
import { createSpeaker, cycleVoice, currentVoiceName } from './lib/tts'
import * as sfx from './lib/sfx'
import * as music from './lib/music'
import * as hands from './lib/hands'
import { listenForClap } from './lib/clap'
import { vigilarAvisos } from './lib/avisos'
import * as camera from './lib/camera'
import * as screen from './lib/screen'
import * as kokoro from './lib/kokoro'
import { TTS_ENGINE } from './config'
import { attention } from './lib/fillers'
import {
  ask,
  warm,
  interrupt,
  watchServers,
  watchPanels,
  watchBlades,
  watchCapture,
  watchUi,
  watchConnection,
  connectedLabels,
  usingBridge,
  type Msg,
} from './lib/brain'
import { startAnalyser, micLevel } from './lib/audio'
import { probeCapabilities } from './lib/capabilities'
import { askLateral } from './lib/bridge'
import { env } from './config'

/**
 * The conversation.
 *
 * This used to be a sequential loop — greet, await a capture, await an answer,
 * repeat — with the microphone opened and closed around each step. That shape
 * cannot be interrupted: while it is awaiting the answer, nothing is listening,
 * so there is no way for the user to get a word in.
 *
 * It is an event machine now. The voice loop runs continuously and pushes
 * events at us; every one of them is legal in every phase. Saying anything at
 * all stops him talking, and whatever you say next becomes the new turn.
 */

/** How long to wait for someone to start speaking after he wakes. Generous:
 *  people say his name and *then* think about what they wanted. */
const AWAIT_SPEECH_MS = 14000
/** Lo más que sigue escuchando sin entender ni una palabra: el ruido de la casa no lo deja despierto para siempre. */
const SIN_PALABRAS_MS = 20000

/** After an answer, how long the mic stays open for a follow-up before he
 *  drops back to standby. Long enough that you don't have to say the name
 *  again to continue a thought. */

/** crypto.randomUUID needs a secure context, which a LAN address over plain
 *  http is not. Not worth failing a whole turn over an id. */
const newId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `id${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`

export default function App() {
  const store = useStore
  const phase = useStore((s) => s.phase)
  const history = useRef<Msg[]>([])
  const speaker = useRef<ReturnType<typeof createSpeaker> | null>(null)
  const voice = useRef<Voice | null>(null)

  /**
   * Monotonic turn counter. Every await in a turn checks it on the way out:
   * if it has moved, that turn was superseded by a barge-in and must not touch
   * the phase, the speaker, or the busy state on its way to the floor.
   */
  const turn = useRef(0)
  /** Pedido hecho mientras trabajaba: se atiende al terminar, sin cancelar la tarea. */
  const pendiente = useRef<string | null>(null)
  // true desde que llega una orden hasta que el cerebro termina TODO el trabajo (aunque ya esté hablando).
  const trabajando = useRef(false)
  const turnoTrabajo = useRef(0)
  /** true justo despues de "oye jarvis": lo siguiente que se diga es para el. */
  const explicito = useRef(false)
  const booting = useRef(false)
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const voicePoll = useRef<ReturnType<typeof setInterval> | null>(null)

  // -- helpers --------------------------------------------------------------

  const clearIdle = () => {
    if (idleTimer.current) clearTimeout(idleTimer.current)
    idleTimer.current = null
  }

  const silence = () => {
    speaker.current?.cancel()
    speaker.current = null
  }

  const goDormant = () => {
    clearIdle()
    silence()
    turn.current++
    const s = store.getState()
    s.setCaption('')
    s.setActiveTool(null)
    music.working(false)
    music.duck(false)
    sfx.duck(false)
    s.setPhase('dormant')
  }

  const ultimaPalabra = useRef(0)
  /**
   * Escuchando la orden: el plazo para volver a reposo empieza otra vez. `conPalabras`: se entendió algo; solo el ruido
   * (`onSpeechStart`) lo alarga hasta `SIN_PALABRAS_MS` desde la última palabra, para que la tele o gente hablando no
   * lo dejen en «Te escucho» sin fin.
   */
  const seguirEscuchando = (conPalabras = false) => {
    if (conPalabras) ultimaPalabra.current = Date.now()
    else if (Date.now() - ultimaPalabra.current > SIN_PALABRAS_MS) return
    clearIdle()
    idleTimer.current = setTimeout(goDormant, AWAIT_SPEECH_MS)
  }

  /**
   * Después de hablar, siempre a reposo, como Siri: para seguir, se le vuelve a llamar por su nombre («Jarvis, sí»).
   * Quedarse escuchando unos segundos tras cada respuesta, aunque fuera solo tras una pregunta, le hacía contestar la
   * conversación de al lado, una llamada o un video, una respuesta tras otra (11 dic: veinte seguidas en una llamada).
   */
  const trasHablar = () => goDormant()

  /** Open the mic and wait. `window` is how long before he gives up. */
  const listen = (window: number) => {
    clearIdle()
    const s = store.getState()
    s.setCaption('')
    s.setPhase('listening')
    ultimaPalabra.current = Date.now()
    sfx.play('listen')
    idleTimer.current = setTimeout(goDormant, window)
  }

  // -- one turn -------------------------------------------------------------

  const respond = async (said: string, filtrar = false): Promise<void> => {
    // «Modo reunión», «únete a este Meet: https://meet.google.com/…», «dónde pongo el link del Meet»: abre el panel de
    // reuniones (con el link puesto, si lo trae).
    const linkMeet = said.match(/https?:\/\/meet\.google\.com\/[^\s]+/i)?.[0]
    const pideReunion = linkMeet
      || /^\W*(?:(?:jarvis|oye)\W+)*(?:(?:activa|abre|abrir|pon|entra(?:r)?(?: a| en)?|modo)\W+)+(?:el |la |una )?(?:modo )?(?:reuni[oó]n|videollamada|llamada)\b/i.test(said)
      || (/\bmeet\b|videollamada/i.test(said) && /\b(entra|entrar|[uú]nete|unirte|unir|link|enlace|ponerte|d[oó]nde|abre|abrir)\b/i.test(said))
      || (/\breuni[oó]n\b/i.test(said) && /\b(entra a|entrar a|[uú]nete|unirte|link|enlace)\b/i.test(said))
    if (pideReunion) {
      if (linkMeet) store.getState().setReunionLink(linkMeet.replace(/[).,;]+$/, ''))
      store.getState().setReunionAbierta(true)
      const spk = createSpeaker()
      spk.say(linkMeet ? 'Listo, puse el link en el panel de reunión. Elige mi voz y pulsa Empezar.' : 'Abro el panel de reunión. Pega ahí el link del Meet y pulsa Empezar.')
      void spk.end()
      return
    }
    // «Modo centro de operaciones», «ponte el panel de operaciones»: lo pone directo.
    if (/\b(centro de operaciones|modo operaciones|panel de operaciones|modo monitoreo)\b/i.test(said)) {
      ponerEstilo('operaciones')
      const spk = createSpeaker()
      spk.say('Centro de operaciones en línea.')
      void spk.end()
      return
    }
    // «Cambia tu estilo», «otro diseño», «cómo más te puedes ver»: abre la ventana de estilos del núcleo.
    if (/\b(estilo|estilos|dise[nñ]o|apariencia|aspecto|look)\b/i.test(said) && /\b(cambia|cambiar|elige|elegir|otro|otra|muestra|mu[eé]strame|ver|abre|escoger|pon|ponte)\b/i.test(said) && !/\b(video|p[aá]gina|anuncio|imagen|logo)\b/i.test(said)) {
      window.dispatchEvent(new CustomEvent('jarvis-elegir-estilo'))
      const spk = createSpeaker()
      spk.say('Te muestro mis estilos. Elige cómo quieres verme y pulsa Guardar.')
      void spk.end()
      return
    }
    // «Cambia tu intro», «elige otra entrada», «muéstrame las intros»: abre la ventana de elegir.
    if (/\b(intro|intros|entrada|presentaci[oó]n de inicio|animaci[oó]n de (inicio|entrada))\b/i.test(said) && /\b(cambia|cambiar|elige|elegir|otra|muestra|mu[eé]strame|ver|abre|escoger)\b/i.test(said)) {
      window.dispatchEvent(new CustomEvent('jarvis-elegir-intro'))
      const spk = createSpeaker()
      spk.say('Te abro las entradas. Elige la que más te guste y pulsa Guardar.')
      void spk.end()
      return
    }
    const mine = ++turn.current
    trabajando.current = true
    turnoTrabajo.current = mine
    let callado = false
    let retenido = ''
    const stale = () => mine !== turn.current

    clearIdle()
    const s = store.getState()
    // Last turn's panels and blades go now, before the new answer starts
    // putting its own up. Anything the model marked sticky survives.
    s.clearPanels()
    s.clearBlades()
    s.setCaption('')
    // Un despertar dudoso (el nombre solo lo oyó la guardia) estando en reposo: no se ve ni suena nada hasta saber que
    // la frase era para él. Si no lo era, nadie nota que la oyó.
    let visto = !(filtrar && s.phase === 'dormant')
    const hacerseVer = () => {
      if (visto) return
      visto = true
      seVe()
    }
    const seVe = () => {
      // En pantalla, cada adjunto se ve con su nombre («📎 foto.jpg»), no con su ruta entera.
      store.getState().pushTurn({ id: newId(), role: 'user', text: said.replace(/\[Adjunto: [^\]]*?\(([^,]+), ([^,]+), [^)]+\)\]/g, '· adjunto: $2') })
      sfx.duck(true)
      music.duck(true)
    }
    if (visto) {
      seVe()
      s.setPhase('thinking')
    }

    const spk = createSpeaker()
    speaker.current = spk
    const t0 = Date.now()
    let palabraAt = 0

    const turnId = newId()
    let started = false
    let filled = false

    try {
      const { text } = await ask(filtrar ? `[SEGUIMIENTO] ${said}` : said, history.current, {
        onText: (delta) => {
          if (stale() || callado) return
          // En seguimiento la respuesta puede ser SILENCIO (no le hablaban a el):
          // se retiene el comienzo hasta saberlo, para no decir "silencio" en voz alta.
          if (filtrar && !started) {
            retenido += delta
            const cab = retenido.trim().toUpperCase()
            if (cab.startsWith('SILENCIO')) {
              callado = true
              return
            }
            if ('SILENCIO'.startsWith(cab)) return
            delta = retenido
            retenido = ''
          }
          if (!started) {
            started = true
            palabraAt = Date.now()
            hacerseVer()
            store.getState().setPhase('speaking')
            // The answer arriving is what ends the tool phase — a timer would
            // clear the readout while a slow tool was still running.
            store.getState().setActiveTool(null)
            music.working(false)
            store.getState().pushTurn({ id: turnId, role: 'jarvis', text: '' })
          }
          store.getState().appendToLastTurn(delta)
          spk.push(delta)
        },
        onTool: (name) => {
          if (stale()) return
          // Only claim the tooling phase while he has nothing to say yet.
          // Setting it unconditionally pinned the machine in 'tooling' for the
          // rest of any answer that called a tool after it started talking,
          // which also broke the reactor's lip-sync for the remainder.
          hacerseVer()
          if (!started) store.getState().setPhase('tooling')
          store.getState().setActiveTool(name)
          sfx.play('tool')
          music.working(true)
          // Say something the moment work starts — a tool can take ten seconds
          // and silence that long reads as a crash. Once per turn only; a
          // chain of five tools shouldn't produce five apologies.
          // En silencio mientras trabaja: solo habla al terminar.
          if (!filled && !started) {
            filled = true
          }
        },
      })

      if (stale()) return
      trabajando.current = false
      if (callado || (filtrar && /^\s*SILENCIO\b/i.test(text || ''))) {
        // No iba dirigido a JARVIS: vuelve a reposo sin decir nada.
        speaker.current = null
        sfx.duck(false)
        music.duck(false)
        store.getState().setActiveTool(null)
        goDormant()
        return
      }

      // Lo que llegó solo en el aviso final (un límite de uso, un mensaje del sistema) también se dice y se ve.
      if (!started && text?.trim()) {
        started = true
        palabraAt = Date.now()
        hacerseVer()
        store.getState().setPhase('speaking')
        store.getState().pushTurn({ id: turnId, role: 'jarvis', text: text.trim() })
        spk.push(text.trim())
      }

      // The bridge keeps conversation state in its own session, so history is
      // only threaded through on the direct path.
      if (!usingBridge) {
        history.current.push({ role: 'user', content: said })
        history.current.push({ role: 'assistant', content: text || '…' })
        if (history.current.length > 16) {
          history.current = history.current.slice(-16)
        }
      }

      await spk.end()
      anotarTurno(t0, palabraAt, spk.primerSonido())
      if (stale()) return
      sfx.play('done')
    } catch (err) {
      if (stale()) return
      console.error(err)
      // Un despertar dudoso que falló: nadie le habló, así que no anuncia el error.
      if (!visto) return
      sfx.play('error')
      const detalle = err instanceof Error ? err.message : ''
      store.getState().setError(detalle || 'Algo falló en esa tarea.')
      // En voz alta y en español: si solo sale en pantalla, quien le habla de lejos cree que no lo escuchó.
      const aviso = createSpeaker()
      speaker.current = aviso
      aviso.say(/[áéíóúñ¿¡]|señor|cerebro|conexión/i.test(detalle) ? detalle : 'Tuve un problema con esa tarea, señor. Pídamelo otra vez.')
      await aviso.end()
    } finally {
      // Siempre se libera al terminar ESTE turno (aunque otro lo haya reemplazado), para que
      // JARVIS nunca se quede "ocupado" para siempre y mande todo al subagente.
      if (turnoTrabajo.current === mine) trabajando.current = false
      if (!stale()) {
        speaker.current = null
        sfx.duck(false)
        music.duck(false)
        store.getState().setActiveTool(null)
        music.working(false)
        // Si le pidieron algo mientras trabajaba, lo atiende ahora.
        const cola = pendiente.current
        pendiente.current = null
        if (cola) {
          void respond(cola)
        } else {
          explicito.current = false
          trasHablar()
        }
      }
    }
  }

  // -- voice events ---------------------------------------------------------

  /** What the voice loop should do with what it hears, derived from phase. */
  const mode = (): VoiceMode => {
    // En una reunión el micrófono es de la llamada: JARVIS no atiende su nombre ni órdenes (las da el panel).
    if (store.getState().enReunion) return 'deaf'
    switch (store.getState().phase) {
      case 'offline':
      case 'boot':
        return 'deaf'
      case 'dormant':
        return 'wake'
      case 'waking':
      case 'listening':
        return 'command'
      default:
        return 'guard' // thinking, tooling, speaking
    }
  }

  const onWake = (trailing: string, dudoso = false) => {
    const phase = store.getState().phase
    if (phase === 'offline' || phase === 'boot') return

    store.getState().setError(null)

    // "Jarvis, what's happening in AI this week" in one breath. Waiting for a
    // greeting he didn't need is the most common way an assistant wastes time.
    // `dudoso` (el nombre solo lo oyó la guardia): el modelo rápido decide si la frase era para él, y si no, calla sin
    // que se note que despertó.
    if (trailing) {
      if (!dudoso) sfx.play('wake')
      void respond(trailing, dudoso)
      return
    }
    sfx.play('wake')

    store.getState().setPhase('waking')
    explicito.current = true

    // Answer to his name. Deliberately NOT awaited any more: the microphone is
    // already open and the echo filter knows his voice, so the user can talk
    // straight over the greeting instead of waiting it out.
    const greeting = createSpeaker()
    speaker.current = greeting
    greeting.say(attention())
    void greeting.end()

    listen(AWAIT_SPEECH_MS)
  }

  /**
   * Someone started talking. This is the whole point of the rewrite: he stops,
   * immediately, whatever he was doing.
   */
  const onSpeechStart = () => {
    const phase = store.getState().phase
    if (phase === 'offline' || phase === 'boot' || phase === 'dormant') return
    // Escuchando la orden: mientras habla, el plazo para volver a reposo vuelve a empezar. Si no, una frase con pausas
    // pasaba de 14 s, JARVIS se dormía y la frase llegaba cuando ya no la atendía.
    if (phase === 'listening' || phase === 'waking') {
      // Hablarle encima del saludo lo corta, para no grabarlo mezclado con la orden.
      if (phase === 'waking') {
        silence()
        store.getState().setPhase('listening')
      }
      seguirEscuchando()
      return
    }
    clearIdle()

    // Trabajando: no se cancela nada al oir voz, aunque esté diciendo un avance en voz alta.
    // Antes, una voz de fondo (TV, otra persona) mientras hablaba abortaba toda la tarea.
    // Lo decide onUtterance (solo una orden clara de "para / detente" detiene la tarea).
    if (phase === 'thinking' || phase === 'tooling' || trabajando.current) return

    const wasBusy = phase === 'speaking'
    // Mientras habla tampoco se corta con cualquier voz (videos, TV, otra persona):
    // solo se detiene si en la frase dicen su nombre (lo decide onUtterance).
    if (wasBusy) return

    silence()
    if (wasBusy) {
      // Abandon the answer in flight. The turn counter moves in respond()'s
      // replacement; bumping it here covers the case where nothing replaces it.
      turn.current++
      interrupt()
      store.getState().setActiveTool(null)
      music.working(false)
      sfx.duck(false)
      music.duck(false)
    }
    store.getState().setPhase('listening')
  }

  const onUtterance = (text: string) => {
    const phase = store.getState().phase
    if (phase === 'offline' || phase === 'boot' || phase === 'dormant') return

    // People keep using his name as a vocative once they're already talking to
    // him. Strip it rather than sending "jarvis" to the model as a question.
    const said = sinNombreInicial(text)
    if (!said) {
      listen(AWAIT_SPEECH_MS)
      return
    }

    // Mientras trabaja: "para / detente / cancela" detiene la tarea; cualquier
    // otro pedido se guarda y se atiende al terminar, sin perder el trabajo.
    if (phase === 'thinking' || phase === 'tooling' || trabajando.current) {
      // Solo una orden corta y clara detiene el trabajo ("para", "detente", "jarvis cancela").
      // Antes bastaba la palabra "para" dentro de cualquier frase de fondo ("es para mañana").
      const orden = said.toLowerCase().replace(/[.,!¡¿?]/g, ' ').replace(/\s+/g, ' ').trim()
      if (/^(?:(?:oye )?jarvis )?(?:para|párale|parale|detente|detén|deten|cancela|cancelalo|cancélalo|basta|alto|stop)(?: ya| ahora| por favor| todo| la tarea| eso)*$/.test(orden)) {
        silence()
        turn.current++
        trabajando.current = false
        interrupt()
        pendiente.current = null
        store.getState().setActiveTool(null)
        const spk = createSpeaker()
        spk.say('Detenido, señor.')
        void spk.end()
        goDormant()
        return
      }
      // Voz de fondo sin su nombre: se ignora en silencio y el trabajo sigue.
      if (!diceSuNombre(text)) return
      atenderMientrasTrabaja(said)
      return
    }

    // Solo contesta a quien lo llama: lo dicho sin su nombre no es para él, salvo la orden que sigue a un «Jarvis» dicho
    // solo (`explicito`). Lo demás (una visita, una llamada, un video) se descarta sin pasar por ningún modelo.
    const conNombre = diceSuNombre(text)
    if (!conNombre && !explicito.current) {
      if (phase === 'listening') goDormant()
      return
    }
    const filtrar = false
    explicito.current = false
    // Mientras habla, solo lo corta quien dice su nombre (no la tele ni otra persona).
    if (store.getState().phase === 'speaking') {
      if (filtrar) return
      silence(); turn.current++; interrupt()
    }
    void respond(said, filtrar)
  }

  /** El subagente de reportes contesta (avance, dudas) y anota encargos para después, sin cortar el trabajo. */
  const atenderMientrasTrabaja = (said: string) => {
    void (async () => {
      const r = (await askLateral(said)).trim()
      if (r === '[LIBRE]') {
        // No había ninguna tarea en curso: lo atiende JARVIS normal.
        trabajando.current = false
        void respond(said)
        return
      }
      store.getState().pushTurn({ id: newId(), role: 'user', text: said })
      let frase = r
      if (!r) {
        pendiente.current = said
        frase = 'Sigo con la tarea, señor. Le atiendo en cuanto termine.'
      } else if (/^\[ENCARGO\]/i.test(r)) {
        pendiente.current = said
        frase = r.replace(/^\[ENCARGO\]\s*/i, '')
      }
      store.getState().pushTurn({ id: newId(), role: 'jarvis', text: frase })
      const spk = createSpeaker()
      spk.say(frase)
      void spk.end()
    })()
  }

  const onPartial = (text: string) => {
    store.getState().setCaption(text)
    // Mientras dicta, el plazo de reposo vuelve a empezar: una orden larga no se corta. Solo las palabras cuentan: el
    // «…» del nivel de voz sale con cualquier ruido de la casa.
    const phase = store.getState().phase
    if (text && (phase === 'listening' || phase === 'waking')) seguirEscuchando(/[\p{L}\p{N}]/u.test(text))
  }

  const onVoiceError = (message: string) => {
    store.getState().setError(message)
  }

  // -- power on -------------------------------------------------------------

  const powerOn = async () => {
    // The ignition button and the space bar can both land here, and the phase
    // only moves after the first await — so without this a double press boots
    // twice, arming two voice loops and two download polls.
    if (booting.current) return
    booting.current = true

    try {
      await ignite()
    } catch (err) {
      // The guard must not outlive a failed boot. Audio unlock can be refused,
      // the microphone prompt dismissed, the bridge unreachable at the wrong
      // moment — and with the flag still latched the ignition button was dead
      // for the rest of the page, recoverable only by reloading. Reset it and
      // put the button back so the user can simply press it again.
      booting.current = false
      console.error('[jarvis] power-up failed:', err)
      store.getState().setPhase('offline')
      store
        .getState()
        .setError(
          err instanceof Error
            ? `Power-up failed: ${err.message}`
            : 'Power-up failed. Click to try again.',
        )
    }
  }

  const ignite = async () => {
    const s = store.getState()

    // Must happen inside the click handler — browsers won't start an
    // AudioContext or speech synthesis without a user gesture.
    await sfx.unlockAudio()
    // Tras una recuperacion automatica se enciende directo, sin la animacion.
    let rapido = false
    try {
      rapido = sessionStorage.getItem('jarvis-rapido') === '1'
      sessionStorage.removeItem('jarvis-rapido')
    } catch { /* nada */ }
    // Banda sonora sintetizada, sincronizada con la intro elegida (Boot.tsx, intros/).
    const intro = introElegida()
    if (!rapido) sfx.introSonido(intro.id)
    music.enable()
    music.startAmbient()

    s.setPhase('boot')

    watchServers((servers) => store.getState().setConnected(servers))
    watchPanels((panel) => store.getState().pushPanel(panel))
    watchBlades((blade) => store.getState().pushBlade(blade))

    /**
     * JARVIS asking to see something.
     *
     * Announced on screen for as long as it takes, with whatever he said he was
     * looking for. The camera's own light is on too, but a hardware light that
     * appears with no explanation is exactly the thing that makes people
     * distrust an assistant — so the interface says it before they have to ask.
     */
    watchCapture(async (req) => {
      const note =
        req.mode === 'watch'
          ? req.when === 'past'
            ? req.reason || 'reviewing the last few seconds'
            : `${req.reason || 'watching'} · ${req.seconds}s`
          : req.reason || 'taking a look'
      store.getState().setLooking(note)

      if (req.source === 'screen') {
        try {
          return screen.grabScreen()
        } catch (err) {
          return { error: `${(err as Error)?.message ?? err} Abra PERMISOS y pulse COMPARTIR PANTALLA.` }
        } finally {
          store.getState().setLooking(null)
        }
      }

      // The past is only available if something has been remembering it, and
      // that only happens while the camera is on screen. Answering plainly
      // beats opening the camera and recording the next few seconds instead,
      // which is a different question from the one that was asked.
      if (req.mode === 'watch' && req.when === 'past' && camera.bufferedSeconds() < 1) {
        store.getState().setLooking(null)
        return {
          error:
            'There is no recent footage — the camera has to be open on screen ' +
            'for me to remember what just happened. Ask me to open the camera, ' +
            'and I can watch from then on.',
        }
      }

      // Held for the whole capture. Without this the stream can be torn down by
      // whoever else was using it half way through a six-second watch.
      let held = false
      try {
        await camera.holdCamera()
        held = true
        if (req.mode === 'look') return camera.grabFrame()
        if (req.when === 'past') {
          const grid = camera.recentGrid(req.seconds, 9)
          return grid ?? { error: 'There is not enough recent footage to review.' }
        }
        return await camera.watchAhead(req.seconds, 9)
      } catch (err) {
        return {
          error:
            (err as DOMException)?.name === 'NotAllowedError'
              ? 'The camera is not permitted, so I cannot see anything.'
              : `The camera could not be read: ${(err as Error)?.message ?? err}`,
        }
      } finally {
        if (held) camera.releaseCamera()
        store.getState().setLooking(null)
      }
    })

    // The interface is JARVIS's to drive. These arrive out of band, pushed
    // mid-turn the way panels are, so a command can retint the reactor or put
    // something into orbit while he is still speaking the sentence about it.
    watchUi((op, args) => {
      const s = store.getState()
      const a = (args ?? {}) as Record<string, never>
      switch (op) {
        case 'patch':
          s.applyUi(args)
          break
        case 'orbit':
          if (a.action === 'add') s.addOrbit(args)
          else if (a.action === 'remove') s.removeOrbit(String(a.id))
          else s.clearOrbits()
          break
        case 'effect':
          s.fireEffect(a.kind)
          break
        case 'reset':
          s.resetUi()
          break
        case 'screen':
          s.clearScreen(a.what ?? 'all')
          break
        case 'vista':
          window.dispatchEvent(new CustomEvent('jarvis-vista', { detail: args }))
          break
        case 'studio':
          window.dispatchEvent(new CustomEvent('jarvis-studio', { detail: args }))
          break
        default:
          console.warn('[jarvis] unknown ui op:', op, args)
      }
    })
    // In bridge mode the conversation lives in the agent session, which is tied
    // to the socket — so a drop silently wipes his memory while the transcript
    // on screen still shows it. Better to say so than to let him quietly forget.
    watchConnection((state) => {
      const st = store.getState()
      const deConexion = (e: string | null) => !!e && /cerebro|conexi[oó]n|bridge|Conectando/i.test(e)
      if (state === 'lost') {
        st.setError('Reconectando con el cerebro…')
      } else if (state === 'reconnected') {
        st.setError('Conexión recuperada.')
        window.setTimeout(() => { if (store.getState().error === 'Conexión recuperada.') store.getState().setError(null) }, 3500)
      } else if (deConexion(st.error)) {
        st.setError(null)
      }
    })
    const warming = warm().catch((err: Error) => s.setError(err.message))

    if (!usingBridge && !env.anthropicKey) {
      s.setError(
        'No Anthropic API key — copy .env.example to .env.local and set VITE_ANTHROPIC_API_KEY.',
      )
    }

    // Pull the neural voice down during the boot sequence so the first
    // "Hey Jarvis" isn't waiting on an 86MB download. Deliberately not awaited
    // — if it's slow, JARVIS comes up on the system voice and swaps over the
    // moment the model is ready.
    if (TTS_ENGINE === 'kokoro') {
      void kokoro.load()
      voicePoll.current = setInterval(() => {
        const p = kokoro.loadProgress()
        if (kokoro.isReady() || kokoro.isUnavailable()) {
          store.getState().setBootNote('')
          if (voicePoll.current) clearInterval(voicePoll.current)
          voicePoll.current = null
        } else if (p > 0 && p < 1) {
          store.getState().setBootNote(`voice ${Math.round(p * 100)}%`)
        }
      }, 200)
    }

    // Long enough for the four-beat start-up sequence in Boot.tsx to play —
    // status bar, rings, suit schematic, reactor power-up — before the live
    // interface takes over. Kept a touch under the boot cue so the music is
    // still rising as the reactor lands.
    await new Promise((r) => setTimeout(r, rapido ? 400 : intro.duracion)) // la intro
    await warming
    store.getState().setConnected(connectedLabels())
    store.getState().setVoice(currentVoiceName())

    // The analyser is what makes the reactor pulse with your voice. It needs a
    // getUserMedia stream; speech recognition does not, and gets its own. So a
    // failure here costs the animation and nothing else — saying "voice input
    // is unavailable" was both alarming and untrue.
    try {
      await startAnalyser()
    } catch {
      console.warn(
        '[jarvis] no microphone stream — the reactor will not pulse with your ' +
          'voice. Speech recognition is unaffected.',
      )
    }

    // Ask the bridge which speech engines exist before the loop starts, so the
    // first turn already uses ElevenLabs when a key is present and the browser
    // fallback when it is not — no flag, no reload.
    await probeCapabilities()
    // La voz se puede cambiar mientras habla (JARVIS Studio → Opciones, o pidiéndoselo): se vuelve a preguntar cada 15 s.
    window.setInterval(() => void probeCapabilities(), 15_000)

    // One voice loop, started once, running until the page closes.
    voice.current = await startVoice({
      mode,
      onWake,
      onSpeechStart,
      onPartial,
      onUtterance,
      onError: onVoiceError,
    })

    store.getState().setPhase('dormant')

    // Saludo hablado al terminar el arranque.
    try {
      const h = new Date().getHours()
      const hola = h >= 5 && h < 12 ? 'Buenos días' : h >= 12 && h < 19 ? 'Buenas tardes' : 'Buenas noches'
      store.getState().setPhase('speaking')
      const spk = createSpeaker()
      speaker.current = spk
      spk.push(`${hola}, señor. Todos los sistemas en línea.`)
      await spk.end()
      speaker.current = null
    } catch {
      /* sin voz: no pasa nada */
    } finally {
      if (store.getState().phase === 'speaking') store.getState().setPhase('dormant')
    }

    // Resumen del dia: solo en el primer encendido de cada dia.
    let hoyYaHubo = true
    try {
      const hoy = new Date().toDateString()
      hoyYaHubo = localStorage.getItem('jarvis-resumen') === hoy
    } catch { /* sin almacenamiento: no repetir */ }
    if (!hoyYaHubo && !rapido && store.getState().phase === 'dormant') {
      // Se marca al darlo, no antes: si al abrir no estaba en reposo, el resumen de hoy no se perdía para siempre.
      try { localStorage.setItem('jarvis-resumen', new Date().toDateString()) } catch { /* sin almacenamiento */ }
      const mine = ++turn.current
      try {
        store.getState().setPhase('thinking')
        let texto = ''
        const r = await ask(
          '[RESUMEN DIARIO] Primer encendido del dia. Dame el resumen de la manana y preguntame si reviso mis correos y WhatsApp.',
          history.current,
          { onText: (d) => { texto += d }, onTool: () => {} },
        )
        texto = (r?.text || texto).trim()
        if (mine === turn.current && texto && !/^SILENCIO\b/i.test(texto)) {
          store.getState().pushTurn({ id: newId(), role: 'jarvis', text: texto })
          store.getState().setPhase('speaking')
          const spk = createSpeaker()
          speaker.current = spk
          spk.push(texto)
          await spk.end()
          speaker.current = null
          // A reposo: se le contesta llamándolo («Jarvis, sí»).
          if (mine === turn.current) goDormant()
        }
      } catch (err) {
        console.warn('[jarvis] resumen diario fallo', err)
      } finally {
        const ph = store.getState().phase
        if (mine === turn.current && (ph === 'thinking' || ph === 'speaking')) store.getState().setPhase('dormant')
      }
    }
  }

  // -- clap to start --------------------------------------------------------

  /**
   * A clap brings him up, as an alternative to the button.
   *
   * Only while the ignition screen is showing, and torn down the moment he
   * boots — the microphone is about to belong to the voice loop, and two
   * analysers arguing over the same stream is how you get an assistant that
   * hears half of what you say.
   *
   * Deliberately silent about failure. If the microphone is refused, or has not
   * been granted yet, the button is still right there; announcing an error
   * about a feature nobody asked for would be worse than quietly doing without.
   */
  useEffect(() => {
    if (phase !== 'offline') return
    let live: { stop: () => void } | null = null
    let gone = false
    void listenForClap(() => {
      if (!gone) void powerOn()
    }).then((l) => {
      if (gone) l.stop()
      else live = l
    })
    return () => {
      gone = true
      live?.stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  // Escondido o minimizado: sigue oyendo («Oye JARVIS»), pero la escena no se dibuja.
  useEffect(() => {
    const j = (window as unknown as { jarvis?: { alFondo?: (cb: (si: boolean) => void) => () => void } }).jarvis
    return j?.alFondo?.((si) => store.getState().setDeFondo(si))
  }, [])

  // Escondido, la burbuja flotante enseña lo que oye y contesta (como Siri).
  useEffect(() => avisarBurbuja(), [])

  // Órdenes que da el panel de la reunión (solo con el permiso marcado): van como cualquier orden escrita.
  const responderOrden = useRef(respond)
  responderOrden.current = respond
  useEffect(() => {
    const oir = (e: Event) => {
      const t = String((e as CustomEvent<string>).detail ?? '').trim()
      if (t) void responderOrden.current(t)
    }
    window.addEventListener('jarvis:orden', oir)
    return () => window.removeEventListener('jarvis:orden', oir)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // -- level pump + keys ----------------------------------------------------

  useEffect(() => {
    let raf = 0

    const pump = () => {
      const st = store.getState()
      // While speaking, follow JARVIS's own output rather than the mic, so the
      // orb lip-syncs instead of reacting to room noise.
      const lvl =
        st.phase === 'speaking' && speaker.current
          ? speaker.current.level()
          : micLevel()
      st.setLevel(lvl)
      raf = requestAnimationFrame(pump)
    }
    pump()

    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return

      // V auditions the next British voice installed on this machine. Which
      // ones exist varies per Mac, so hearing them beats trusting a ranking.
      // Bare V only — ⌘V and ⌃V are paste, and swallowing those was rude.
      if (
        e.key === 'v' &&
        !e.repeat &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        e.preventDefault()
        const name = cycleVoice()
        store.getState().setVoice(name)
        silence()
        const demo = createSpeaker()
        speaker.current = demo
        demo.say(`Voice set to ${name.replace(/\(.*?\)/g, '').trim()}. At your service, sir.`)
        void demo.end()
        return
      }

      // G puts the camera on and starts tracking hands. Off by default and
      // never implicit: a webcam that turns itself on because an interface
      // thought it might be useful is not a trade anyone agreed to.
      if (e.key === 'g' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        const on = store.getState().gestures
        if (on) {
          hands.disableHands()
          store.getState().setGestures(false)
        } else {
          store.getState().setError(null)
          void hands
            .enableHands()
            .then(() => store.getState().setGestures(true))
            .catch((err: Error) => {
              store.getState().setGestures(false)
              store
                .getState()
                .setError(
                  err?.name === 'NotAllowedError'
                    ? 'Camera access denied — gesture control is unavailable.'
                    : `Gesture control failed to start: ${err?.message ?? err}`,
                )
            })
        }
        return
      }

      // T speaks a fixed line, bypassing the wake word, the recogniser and the
      // model entirely. When "I can't hear him" is the report, this is the one
      // keypress that separates a broken voice engine from a broken voice loop
      // — and it prints the verdict rather than making you infer it.
      if (e.key === 't' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        silence()
        const t = createSpeaker()
        speaker.current = t
        t.say('Prueba de audio. Si me oye, la voz funciona, señor.')
        void t.end().then(() => {
          const d = (window as unknown as Record<string, Record<string, unknown>>).__tts
          console.info('[jarvis] audio test →', d)
          if (d && d.started === 0 && d.rescued === 0) {
            store.getState().setError(
              `No sound produced. engine=${d.engine} voice=${d.voice} error=${d.lastError || 'none'}`,
            )
          }
        })
        return
      }

      // Escape stands the whole thing down — the one thing the old build had
      // no key for at all.
      if (e.key === 'Escape') {
        e.preventDefault()
        if (store.getState().phase !== 'offline') goDormant()
        return
      }

      // Space starts a turn without the wake word. Worth using while filming so
      // a missed wake word doesn't cost a take.
      if (e.code !== 'Space' || e.repeat) return
      e.preventDefault()

      const phase = store.getState().phase
      if (phase === 'offline') {
        void powerOn()
      } else if (phase === 'boot') {
        /* ignore — the boot sequence owns the phase until it finishes */
      } else if (
        phase === 'thinking' ||
        phase === 'tooling' ||
        phase === 'speaking'
      ) {
        onSpeechStart()
        listen(AWAIT_SPEECH_MS)
      } else {
        onWake('')
      }
    }
    window.addEventListener('keydown', onKey)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKey)
      clearIdle()
      if (voicePoll.current) clearInterval(voicePoll.current)
      voice.current?.stop()
      speaker.current?.cancel()
      // The camera must not outlive the page that turned it on.
      hands.disableHands()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // -- orden escrita de un solo uso (public/orden.json) ----------------------
  // Permite dejarle a JARVIS una tarea por escrito; la ejecuta una vez al quedar listo.
  useEffect(() => {
    let hecho = false
    let espera: ReturnType<typeof setTimeout> | null = null
    // Solo cuando JARVIS lleva unos segundos en reposo (despues del saludo y del
    // resumen del dia), para no cortar nada que este haciendo.
    const unsub = store.subscribe((st) => {
      if (hecho) return
      if (st.phase !== 'dormant') {
        if (espera) clearTimeout(espera)
        espera = null
        return
      }
      if (espera) return
      espera = setTimeout(() => {
        espera = null
        if (hecho || store.getState().phase !== 'dormant') return
        hecho = true
        lanzar()
      }, 4000)
    })
    const lanzar = () =>
      void fetch('http://localhost:8787/orden.json', { cache: 'no-store' })
        .then((r) => (r.status === 200 ? r.json() : null))
        .then((o) => {
          if (!o?.id || !o?.texto) return
          try {
            if (localStorage.getItem('jarvis-orden') === o.id) return
            localStorage.setItem('jarvis-orden', o.id)
          } catch { /* nada */ }
          void respond(String(o.texto))
        })
        .catch(() => {})
    return () => {
      unsub()
      if (espera) clearTimeout(espera)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // -- tus pendientes: a su hora, los dice (`lib/avisos.ts`) --
  useEffect(
    () =>
      vigilarAvisos({
        quieto: () => store.getState().phase === 'dormant',
        enReunion: () => store.getState().reunionAbierta,
        decir: async (frase) => {
          const mine = ++turn.current
          const spk = createSpeaker()
          speaker.current = spk
          store.getState().pushTurn({ id: newId(), role: 'jarvis', text: frase })
          store.getState().setPhase('speaking')
          spk.push(frase)
          await spk.end()
          if (mine === turn.current) {
            speaker.current = null
            trasHablar()
          }
          return true
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  // -- revision automatica: aprende de tu actividad y te avisa si hace falta --
  // Cada pocos minutos, solo si JARVIS esta en reposo, le pide al cerebro que
  // revise tu actividad y su memoria. Si no hay nada util, no dice nada.
  useEffect(() => {
    const minutos = Math.max(5, Number(import.meta.env.VITE_REVISION_MIN ?? 60) || 60)
    const PROMPT =
      '[REVISION AUTOMATICA] Revision periodica del sistema. Lee tu memoria y el ' +
      'registro de actividad, actualiza PERFIL en silencio y dime solo si hay algo ' +
      'que valga la pena ahora. Si no, responde exactamente SILENCIO.'
    let ocupado = false
    const timer = setInterval(async () => {
      if (ocupado || store.getState().phase !== 'dormant') return
      ocupado = true
      const mine = ++turn.current
      const stale = () => mine !== turn.current || store.getState().phase !== 'dormant'
      try {
        let texto = ''
        const r = await ask(PROMPT, history.current, {
          onText: (d) => { texto += d },
          onTool: () => {},
        })
        texto = (r?.text || texto).trim()
        if (stale() || !texto || /^SILENCIO\b/i.test(texto)) return
        const spk = createSpeaker()
        speaker.current = spk
        store.getState().pushTurn({ id: newId(), role: 'jarvis', text: texto })
        store.getState().setPhase('speaking')
        spk.push(texto)
        await spk.end()
        if (mine === turn.current) {
          speaker.current = null
          trasHablar()
        }
      } catch (err) {
        console.warn('[jarvis] revision automatica fallo', err)
      } finally {
        ocupado = false
      }
    }, minutos * 60_000)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <>
      <Aislar nombre="Fondo"><Fondo /></Aislar>
      <Aislar nombre="Nucleo"><Nucleo /></Aislar>
      <Aislar nombre="HudPlus"><HudPlus /></Aislar>
      <Aislar nombre="StudioWidget"><StudioWidget /></Aislar>
      <Aislar nombre="AlCostado"><AlCostado /></Aislar>
      <Aislar nombre="LoQueVeo"><LoQueVeo /></Aislar>
      <Aislar nombre="Hud"><Hud /></Aislar>
      <Aislar nombre="Boot"><Boot /></Aislar>
      <Aislar nombre="ElegirIntro"><ElegirIntro /></Aislar>
      <Aislar nombre="ElegirEstilo"><ElegirEstilo /></Aislar>
      <Aislar nombre="Diagnostics"><Diagnostics /></Aislar>
      <Ignition onStart={() => void powerOn()} />
      <Aislar nombre="Reunion"><Reunion /></Aislar>
      <Escribir
        onSend={(texto) => {
          const ph = store.getState().phase
          if (ph === 'offline' || ph === 'boot') return
          // Lo ESCRITO es una orden directa del usuario (7-nov-2026): siempre corta lo que
          // estuviera haciendo (aunque esté trabado) y se atiende de inmediato.
          // Si solo escribe "para / detente / cancela", se detiene y espera.
          const orden = texto.toLowerCase().replace(/[.,!¡¿?]/g, ' ').replace(/\s+/g, ' ').trim()
          const soloParar = /^(?:(?:oye )?jarvis )?(?:para|párale|parale|detente|detén|deten|cancela|cancelalo|cancélalo|basta|alto|stop)(?: ya| ahora| por favor| todo| la tarea| eso)*$/.test(orden)
          if (trabajando.current || ph === 'speaking' || ph === 'thinking' || ph === 'tooling') {
            silence()
            turn.current++
            trabajando.current = false
            pendiente.current = null
            interrupt()
            store.getState().setActiveTool(null)
            music.working(false)
          }
          if (soloParar) {
            const spk = createSpeaker()
            spk.say('Detenido, señor.')
            void spk.end()
            goDormant()
            return
          }
          void respond(texto)
        }}
      />
    </>
  )
}
