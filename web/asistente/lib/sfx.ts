/**
 * Sound design.
 *
 * Every cue is synthesised in Web Audio rather than shipped as a file, so the
 * app makes the right noises the moment you clone it — nothing to download, no
 * licence to worry about, a few hundred bytes instead of a few megabytes.
 *
 * To use real recordings instead, drop matching files into `public/audio/`
 * (boot.mp3, wake.mp3, listen.mp3, tool.mp3, done.mp3, error.mp3) and they take
 * over automatically. Pixabay's sci-fi UI and HUD packs are the usual source —
 * CC0, no attribution, safe on a monetised channel. `ambient.mp3` is not one of
 * these: the looping bed is music.ts's, and the oscillator pair at the bottom of
 * this file is only the fallback for when that file isn't there.
 */

type Cue = 'boot' | 'wake' | 'listen' | 'tool' | 'done' | 'error'

let ctx: AudioContext | null = null
let master: GainNode | null = null
const samples = new Map<Cue, AudioBuffer>()
let ambient: { source: AudioBufferSourceNode; gain: GainNode } | null = null

/** Where the master sits when JARVIS isn't speaking. */
let volume = 0.5
let ducked = false
/** How far everything this module makes drops under the voice. */
const DUCK = 0.45

function audio(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = volume
    master.connect(ctx.destination)
  }
  return ctx
}

/**
 * Ramp a gain to a new value from wherever it actually is.
 *
 * The cancel-then-anchor dance is not optional: a Web Audio ramp interpolates
 * from the *previous scheduled event*, so a later automation point that hasn't
 * fired yet — the three-second fade-in of the bed, say — survives, and the
 * value climbs back to it the moment the new ramp lands. That is how ducking
 * during the first seconds of the bed used to undo itself.
 */
function rampTo(param: AudioParam, to: number, seconds: number) {
  if (!ctx) return
  const now = ctx.currentTime
  param.cancelScheduledValues(now)
  param.setValueAtTime(param.value, now)
  param.linearRampToValueAtTime(Math.max(0.0001, to), now + seconds)
}

/**
 * Browsers won't start audio until the user has interacted with the page, so
 * this has to be called from a click or keypress.
 */
export async function unlockAudio(): Promise<void> {
  const c = audio()
  if (c.state === 'suspended') {
    try {
      await c.resume()
    } catch {
      /**
       * Swallowed on purpose, now that a clap can start the assistant.
       *
       * resume() rejects when there has been no user gesture, and a clap is not
       * one — the browser has no idea a microphone heard anything. Letting that
       * reject would abort the whole power-up over a sound that may well play
       * fine anyway (any earlier interaction with the page unlocks it). Boot
       * either way: the worst case is a silent start, not a dead one.
       */
    }
  }
  void loadOverrides()
}

/** Pick up any real audio files the user has dropped into public/audio/. */
async function loadOverrides() {
  const cues: Cue[] = ['boot', 'wake', 'listen', 'tool', 'done', 'error']
  await Promise.all(
    cues.map(async (cue) => {
      if (samples.has(cue)) return
      try {
        const res = await fetch(`/asistente/audio/${cue}.mp3`)
        if (!res.ok) return
        const buf = await audio().decodeAudioData(await res.arrayBuffer())
        samples.set(cue, buf)
      } catch {
        /* no override — the synthesised cue is used */
      }
    }),
  )
}

export function setVolume(v: number) {
  volume = Math.max(0, Math.min(1, v))
  if (master) rampTo(master.gain, ducked ? volume * DUCK : volume, 0.05)
}

// ---------------------------------------------------------------------------
// Synthesis helpers
// ---------------------------------------------------------------------------

/** A pitched blip with an exponential decay — the basic HUD tick. */
function blip(
  freq: number,
  {
    at = 0,
    dur = 0.12,
    type = 'sine' as OscillatorType,
    gain = 0.25,
    sweepTo = 0,
  } = {},
) {
  const c = audio()
  const t = c.currentTime + at
  const osc = c.createOscillator()
  const env = c.createGain()

  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  if (sweepTo) osc.frequency.exponentialRampToValueAtTime(sweepTo, t + dur)

  // Fast attack, exponential tail — reads as electronic rather than musical.
  env.gain.setValueAtTime(0.0001, t)
  env.gain.exponentialRampToValueAtTime(gain, t + 0.008)
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur)

  osc.connect(env).connect(master!)
  osc.start(t)
  osc.stop(t + dur + 0.02)
}

/** Filtered noise burst — air, whooshes, transients. */
function noise({ at = 0, dur = 0.4, gain = 0.12, from = 400, to = 6000 } = {}) {
  const c = audio()
  const t = c.currentTime + at
  const frames = Math.floor(c.sampleRate * dur)
  const buf = c.createBuffer(1, frames, c.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1

  const src = c.createBufferSource()
  src.buffer = buf

  const filter = c.createBiquadFilter()
  filter.type = 'bandpass'
  filter.Q.value = 1.2
  filter.frequency.setValueAtTime(from, t)
  filter.frequency.exponentialRampToValueAtTime(to, t + dur)

  const env = c.createGain()
  env.gain.setValueAtTime(0.0001, t)
  env.gain.exponentialRampToValueAtTime(gain, t + dur * 0.25)
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur)

  src.connect(filter).connect(env).connect(master!)
  src.start(t)
}

// ---------------------------------------------------------------------------

const synth: Record<Cue, () => void> = {
  /** Reactor spin-up: a rising sweep under stacked fifths. */
  boot: () => {
    noise({ dur: 2.2, gain: 0.1, from: 120, to: 5200 })
    blip(110, { dur: 2.4, type: 'sawtooth', gain: 0.1, sweepTo: 880 })
    blip(220, { at: 0.1, dur: 2.2, type: 'sine', gain: 0.09, sweepTo: 1320 })
    // The "online" confirmation — a clean rising third.
    blip(880, { at: 1.9, dur: 0.3, gain: 0.18 })
    blip(1320, { at: 2.05, dur: 0.45, gain: 0.2 })
  },

  /** Despertar: dos pips ascendentes con una cola de sala. */
  wake: () => {
    tone(1046.5, { dur: 0.1, gain: 0.16, wet: 0.35, pan: -0.15 })
    tone(1568, { at: 0.07, dur: 0.18, gain: 0.15, wet: 0.45, pan: 0.15 })
    tone(3136, { at: 0.07, dur: 0.12, gain: 0.025, wet: 0.6 })
  },

  /** Escuchando: un pip suave y grave para no tapar tu voz. */
  listen: () => tone(659.25, { dur: 0.12, gain: 0.1, wet: 0.3 }),

  /** Una herramienta empezo: tic mecanico corto. */
  tool: () => {
    tone(2200, { dur: 0.04, type: 'square', gain: 0.035, pan: 0.3 })
    hiss({ dur: 0.08, gain: 0.03, from: 3000, to: 900, pan: 0.3 })
  },

  /** Turno terminado: par descendente, lo inverso de despertar. */
  done: () => {
    tone(1318.5, { dur: 0.1, gain: 0.11, wet: 0.35, pan: 0.15 })
    tone(880, { at: 0.08, dur: 0.24, gain: 0.1, wet: 0.45, pan: -0.15 })
  },

  /** Algo fallo: plano, un poco disonante, sin alarmar. */
  error: () => {
    tone(320, { dur: 0.18, type: 'square', gain: 0.06, lp: 2200 })
    tone(226, { at: 0.13, dur: 0.32, type: 'square', gain: 0.055, lp: 1800, wet: 0.3 })
  },
}

export function play(cue: Cue) {
  if (!ctx || ctx.state !== 'running') return

  const sample = samples.get(cue)
  if (sample) {
    const src = ctx.createBufferSource()
    src.buffer = sample
    src.connect(master!)
    src.start()
    return
  }
  synth[cue]()
}

// ---------------------------------------------------------------------------
// Ambient bed
// ---------------------------------------------------------------------------

/** Resting level of the synthesised bed. */
const BED = 0.05

/**
 * A quiet room tone under everything. Two detuned low oscillators through a
 * lowpass — barely audible on its own, but its absence is obvious. Keeps the
 * interface feeling powered rather than paused.
 *
 * Only a fallback: when public/audio/ambient.mp3 is present music.ts owns this
 * layer, which is why nothing calls this today.
 */
export function startAmbient() {
  if (ambient || !ctx || ctx.state !== 'running') return
  const c = ctx

  const gain = c.createGain()
  gain.gain.value = 0
  gain.connect(master!)

  const frames = c.sampleRate * 4
  const buf = c.createBuffer(1, frames, c.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < frames; i++) {
    const t = i / c.sampleRate
    data[i] =
      (Math.sin(2 * Math.PI * 55 * t) * 0.5 +
        Math.sin(2 * Math.PI * 55.6 * t) * 0.5 + // slight detune = slow beating
        (Math.random() * 2 - 1) * 0.06) *
      0.5
  }

  const source = c.createBufferSource()
  source.buffer = buf
  source.loop = true

  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 260

  source.connect(lp).connect(gain)
  source.start()
  ambient = { source, gain }
  rampTo(gain.gain, BED, 3)
}

export function stopAmbient() {
  if (!ambient || !ctx) return
  const { source, gain } = ambient
  ambient = null
  rampTo(gain.gain, 0, 0.6)
  // Stop the node itself once it's inaudible, or it keeps a buffer looping in
  // the graph for as long as the page is open.
  setTimeout(() => {
    source.stop()
    source.disconnect()
    gain.disconnect()
  }, 800)
}

/**
 * Duck everything this module makes while JARVIS speaks.
 *
 * This used to touch only the synthesised bed, and return early when there
 * wasn't one — which there never is, because the ambient layer in the shipped
 * configuration comes from music.ts and startAmbient() below is a fallback
 * nothing currently calls. So it was a permanent no-op. The interface cues and
 * the bed both hang off the master, so ducking there is honest either way: with
 * the bed running it ducks the bed, and without it it still keeps a tool tick
 * or a completion chime from landing on top of a word.
 */
export function duck(on: boolean) {
  if (ducked === on || !master) return
  ducked = on
  // Out of the way quickly, back slowly — a fast recovery is audible as a
  // swell, and there is usually another sentence right behind the first.
  rampTo(master.gain, on ? volume * DUCK : volume, on ? 0.12 : 0.5)
}

// ---------------------------------------------------------------------------
// Banda sonora del arranque cinematografico (sincronizada con Boot.tsx)
// ---------------------------------------------------------------------------

let bus: DynamicsCompressorNode | null = null
let verb: ConvolverNode | null = null

/** Bus de salida con compresor: mezcla mas limpia y sin saturar los parlantes. */
function out(): AudioNode {
  const c = audio()
  if (!bus) {
    bus = c.createDynamicsCompressor()
    bus.threshold.value = -16
    bus.knee.value = 12
    bus.ratio.value = 4
    bus.attack.value = 0.004
    bus.release.value = 0.22
    bus.connect(master!)
  }
  return bus
}

/** Reverb sintetica estereo: sensacion de sala grande. */
function reverb(): AudioNode {
  const c = audio()
  if (!verb) {
    verb = c.createConvolver()
    const len = Math.floor(c.sampleRate * 2.8)
    const buf = c.createBuffer(2, len, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch)
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4)
    }
    verb.buffer = buf
    const wet = c.createGain()
    wet.gain.value = 0.38
    verb.connect(wet).connect(out())
  }
  return verb
}

type ToneOpts = {
  at?: number
  dur?: number
  type?: OscillatorType
  gain?: number
  sweepTo?: number
  attack?: number
  wet?: number
  lp?: number
  pan?: number
  detune?: number
  vib?: [number, number] // [velocidad Hz, profundidad Hz]
}

/** Tono con envolvente, barrido, filtro, paneo estereo, vibrato y envio a reverb. */
function tone(freq: number, o: ToneOpts = {}) {
  const { at = 0, dur = 0.3, type = 'sine', gain = 0.2, sweepTo = 0, attack = 0.008, wet = 0, lp = 0, pan = 0, detune = 0, vib } = o
  const c = audio()
  const t = c.currentTime + at
  const osc = c.createOscillator()
  const env = c.createGain()
  osc.type = type
  osc.detune.value = detune
  osc.frequency.setValueAtTime(freq, t)
  if (sweepTo) osc.frequency.exponentialRampToValueAtTime(sweepTo, t + dur)
  if (vib) {
    const lfo = c.createOscillator()
    const depth = c.createGain()
    lfo.frequency.value = vib[0]
    depth.gain.value = vib[1]
    lfo.connect(depth).connect(osc.frequency)
    lfo.start(t)
    lfo.stop(t + dur + 0.05)
  }
  env.gain.setValueAtTime(0.0001, t)
  env.gain.exponentialRampToValueAtTime(gain, t + attack)
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  let node: AudioNode = osc
  if (lp) {
    const f = c.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.setValueAtTime(lp * 0.3, t)
    f.frequency.exponentialRampToValueAtTime(lp, t + dur)
    node = node.connect(f)
  }
  node.connect(env)
  let last: AudioNode = env
  if (pan) {
    const p = c.createStereoPanner()
    p.pan.value = Math.max(-1, Math.min(1, pan))
    last = env.connect(p)
  }
  last.connect(out())
  if (wet) {
    const send = c.createGain()
    send.gain.value = wet
    last.connect(send).connect(reverb())
  }
  osc.start(t)
  osc.stop(t + dur + 0.05)
}

/** Ruido filtrado con paneo: aire, barridos, transitorios. */
function hiss({ at = 0, dur = 0.4, gain = 0.1, from = 400, to = 6000, pan = 0, wet = 0, q = 1.2 } = {}) {
  const c = audio()
  const t = c.currentTime + at
  const frames = Math.max(1, Math.floor(c.sampleRate * dur))
  const buf = c.createBuffer(1, frames, c.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1
  const src = c.createBufferSource()
  src.buffer = buf
  const f = c.createBiquadFilter()
  f.type = 'bandpass'
  f.Q.value = q
  f.frequency.setValueAtTime(from, t)
  f.frequency.exponentialRampToValueAtTime(to, t + dur)
  const env = c.createGain()
  env.gain.setValueAtTime(0.0001, t)
  env.gain.exponentialRampToValueAtTime(gain, t + dur * 0.3)
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  let last: AudioNode = src.connect(f).connect(env)
  if (pan) {
    const p = c.createStereoPanner()
    p.pan.value = pan
    last = last.connect(p)
  }
  last.connect(out())
  if (wet) {
    const send = c.createGain()
    send.gain.value = wet
    last.connect(send).connect(reverb())
  }
  src.start(t)
}

/**
 * Sonidos ligados a lo que aparece en pantalla durante el arranque. Boot.tsx
 * los dispara en el momento exacto: cada linea del registro, cada modulo
 * verificado y cada cambio de acto.
 */
export function ui(kind: 'type' | 'check' | 'stage') {
  if (!ctx || ctx.state !== 'running') return
  if (kind === 'type') {
    const p = Math.random() * 0.6 - 0.9 // el registro esta a la izquierda
    tone(2800 + Math.random() * 1400, { dur: 0.025, type: 'square', gain: 0.02, pan: p })
    tone(5200 + Math.random() * 800, { at: 0.03, dur: 0.02, type: 'square', gain: 0.012, pan: p })
  } else if (kind === 'check') {
    tone(1760, { dur: 0.07, gain: 0.07, pan: 0.45, wet: 0.3 })
    tone(2637, { at: 0.06, dur: 0.12, gain: 0.05, pan: 0.45, wet: 0.45 })
  } else {
    // transicion con "glitch" entre actos
    hiss({ dur: 0.16, gain: 0.07, from: 6000, to: 1500, q: 4 })
    tone(900, { dur: 0.14, type: 'square', gain: 0.025, sweepTo: 240, lp: 3000 })
    tone(140, { dur: 0.22, gain: 0.12, sweepTo: 70 })
  }
}

/** El arranque completo, ~9 s. Si hay public/audio/boot.mp3, se usa ese. */
export function bootSequence() {
  if (!ctx || ctx.state !== 'running') return
  if (samples.has('boot')) {
    play('boot')
    return
  }

  // Colchon de fondo durante todo el arranque: acorde suave que se va abriendo.
  ;[[110, -8], [110, 8], [164.8, -5], [220, 6]].forEach(([f, d], i) =>
    tone(f, { dur: 9.6, type: 'sawtooth', gain: 0.012, attack: 2.5, lp: 2600, detune: d, wet: 0.5, pan: i % 2 ? 0.35 : -0.35 }),
  )

  // ACTO 1 (0.0 s): energia subiendo, zumbido grave y datos dispersos
  tone(34, { dur: 2.5, gain: 0.3, sweepTo: 68, attack: 1.0 })
  tone(68, { dur: 2.4, type: 'triangle', gain: 0.06, sweepTo: 136, attack: 1.0, wet: 0.3 })
  hiss({ dur: 2.1, gain: 0.04, from: 150, to: 3200, wet: 0.2 })
  for (let i = 0; i < 16; i++) {
    tone(1900 + ((i * 937) % 2400), { at: 0.35 + i * 0.1, dur: 0.03, type: 'square', gain: 0.016, pan: ((i * 7) % 11) / 5.5 - 1 })
  }

  // ACTO 2 (2.2 s): succion previa, golpe del nucleo y tono que gira
  hiss({ at: 1.75, dur: 0.45, gain: 0.08, from: 300, to: 7000 })
  tone(62, { at: 2.2, dur: 2.0, gain: 0.5, sweepTo: 36, wet: 0.6 })
  hiss({ at: 2.2, dur: 0.7, gain: 0.1, from: 7000, to: 240, wet: 0.4 })
  tone(220, { at: 2.3, dur: 2.3, type: 'sawtooth', gain: 0.026, sweepTo: 440, wet: 0.55, lp: 1800, attack: 0.4, pan: -0.3 })
  tone(329.6, { at: 2.3, dur: 2.3, type: 'sawtooth', gain: 0.022, sweepTo: 659, wet: 0.55, lp: 1800, attack: 0.4, pan: 0.3 })
  tone(880, { at: 2.6, dur: 1.8, gain: 0.025, wet: 0.7, vib: [6, 12], attack: 0.3 })
  tone(2637, { at: 2.7, dur: 0.7, gain: 0.03, wet: 0.85, pan: -0.5 })
  tone(3136, { at: 3.1, dur: 0.7, gain: 0.026, wet: 0.85, pan: 0.5 })

  // ACTO 3 (4.6 s): radar que barre de izquierda a derecha y latido grave
  for (let i = 0; i < 4; i++) tone(1245, { at: 4.6 + i * 0.55, dur: 0.32, gain: 0.08, wet: 0.85, pan: -0.8 + i * 0.53 })
  for (let i = 0; i < 4; i++) {
    tone(58, { at: 4.75 + i * 0.55, dur: 0.18, gain: 0.22 })
    tone(52, { at: 4.9 + i * 0.55, dur: 0.16, gain: 0.14 })
  }

  // ACTO 4 (6.9 s): carga ascendente y explosion de energia (8.4 s)
  hiss({ at: 6.9, dur: 1.5, gain: 0.1, from: 200, to: 9500, wet: 0.3 })
  tone(110, { at: 6.9, dur: 1.5, type: 'sawtooth', gain: 0.04, sweepTo: 1100, lp: 4000, attack: 0.6 })
  tone(55, { at: 6.9, dur: 1.5, gain: 0.18, sweepTo: 110, attack: 0.6 })
  // un instante de silencio justo antes del golpe hace que pegue mas fuerte
  tone(44, { at: 8.4, dur: 2.6, gain: 0.6, sweepTo: 27, wet: 0.7 })
  hiss({ at: 8.4, dur: 1.1, gain: 0.16, from: 6000, to: 160, wet: 0.5 })
  ;[523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
    tone(f, { at: 8.42 + i * 0.035, dur: 3.0, gain: 0.045, wet: 0.95, attack: 0.03, detune: -6, pan: -0.4 })
    tone(f, { at: 8.44 + i * 0.035, dur: 3.0, gain: 0.045, wet: 0.95, attack: 0.03, detune: 6, pan: 0.4 })
  })
  // destellos agudos que caen despues del golpe
  ;[2093, 2637, 3136, 4186].forEach((f, i) => tone(f, { at: 8.7 + i * 0.09, dur: 0.6, gain: 0.02, wet: 0.95, pan: i % 2 ? 0.6 : -0.6 }))
}

/**
 * La banda sonora de las otras entradas (intros/). Cada una al compás de su animación; «reactor» usa bootSequence().
 */
export function introSonido(id: string) {
  if (!ctx || ctx.state !== 'running') return
  if (id === 'reactor') return bootSequence()
  if (id === 'rapida') {
    hiss({ dur: 0.5, gain: 0.05, from: 300, to: 6000 })
    tone(60, { at: 0.35, dur: 1.4, gain: 0.35, sweepTo: 40, wet: 0.6 })
    ;[659.25, 987.77, 1318.5].forEach((f, i) => tone(f, { at: 0.45 + i * 0.05, dur: 1.4, gain: 0.04, wet: 0.9 }))
    return
  }
  if (id === 'portal') {
    // bosque: viento suave y chispas que crepitan
    hiss({ dur: 3, gain: 0.03, from: 400, to: 900, wet: 0.5 })
    for (let i = 0; i < 14; i++) tone(3000 + ((i * 1777) % 3000), { at: 0.2 + i * 0.18, dur: 0.04, gain: 0.012, wet: 0.7, pan: ((i * 5) % 9) / 4.5 - 1 })
    // el arco tiembla y revienta
    tone(40, { at: 1.8, dur: 1.1, gain: 0.25, sweepTo: 60, attack: 0.8 })
    hiss({ at: 2.9, dur: 0.6, gain: 0.14, from: 2500, to: 200 })
    tone(55, { at: 2.9, dur: 0.6, gain: 0.45, sweepTo: 30 })
    // el vórtice gira y sube
    tone(90, { at: 3.0, dur: 2.4, type: 'sawtooth', gain: 0.03, sweepTo: 360, lp: 1800, wet: 0.6, vib: [7, 20] })
    hiss({ at: 3.0, dur: 2.4, gain: 0.07, from: 300, to: 8000, wet: 0.5 })
    // blanco y aparición
    tone(44, { at: 5.6, dur: 2.2, gain: 0.55, sweepTo: 28, wet: 0.7 })
    ;[523.25, 783.99, 1046.5, 1567.98].forEach((f, i) => tone(f, { at: 5.65 + i * 0.05, dur: 2.2, gain: 0.04, wet: 0.95, pan: i % 2 ? 0.4 : -0.4 }))
    return
  }
  if (id === 'cintas') {
    // colchón de seda que se abre
    ;[220, 277.18, 329.63].forEach((f, i) => tone(f, { at: 0.3, dur: 4.2, type: 'triangle', gain: 0.02, attack: 1.8, wet: 0.8, pan: i - 1, vib: [0.3, 6] }))
    hiss({ at: 0.3, dur: 3, gain: 0.03, from: 800, to: 3000, wet: 0.6 })
    // el haz se junta
    hiss({ at: 3.0, dur: 1.2, gain: 0.07, from: 200, to: 7000, wet: 0.4 })
    tone(110, { at: 3.0, dur: 1.3, gain: 0.1, sweepTo: 220, attack: 0.6 })
    // la flor se abre: campanas
    ;[880, 1108.73, 1318.5, 1760, 2217.46].forEach((f, i) => tone(f, { at: 4.3 + i * 0.12, dur: 2.2, gain: 0.035, wet: 0.95, pan: i % 2 ? 0.5 : -0.5 }))
    tone(55, { at: 4.3, dur: 2.5, gain: 0.3, sweepTo: 40, wet: 0.6 })
    // el visor escribe
    for (let i = 0; i < 10; i++) tone(2600 + ((i * 911) % 1600), { at: 5.0 + i * 0.12, dur: 0.025, type: 'square', gain: 0.012, pan: 0.3 })
    return
  }
  if (id === 'matriz') {
    // lluvia: clics digitales que caen
    for (let i = 0; i < 26; i++) tone(1800 + ((i * 733) % 2400), { at: 0.2 + i * 0.11, dur: 0.03, type: 'square', gain: 0.01, pan: ((i * 7) % 11) / 5.5 - 1 })
    hiss({ at: 0.2, dur: 3, gain: 0.025, from: 1200, to: 4000, wet: 0.4 })
    // el nombre entra con un golpe grave y un acorde frío
    tone(46, { at: 1.1, dur: 1.8, gain: 0.4, sweepTo: 30, wet: 0.6 })
    ;[440, 659.25, 880].forEach((f, i) => tone(f, { at: 1.15 + i * 0.06, dur: 1.8, type: 'triangle', gain: 0.025, wet: 0.9 }))
    // corte y teclas de la secuencia
    hiss({ at: 3.25, dur: 0.25, gain: 0.12, from: 6000, to: 400 })
    for (let i = 0; i < 5; i++) {
      for (let k = 0; k < 4; k++) tone(2400 + ((k * 397) % 900), { at: 3.8 + i * 0.48 + k * 0.05, dur: 0.02, type: 'square', gain: 0.012 })
      tone(1318.5, { at: 4.15 + i * 0.48, dur: 0.18, gain: 0.03, wet: 0.5 })
    }
    // acceso concedido
    tone(55, { at: 6.4, dur: 1.6, gain: 0.35, sweepTo: 40, wet: 0.6 })
    ;[523.25, 783.99, 1046.5].forEach((f, i) => tone(f, { at: 6.45 + i * 0.07, dur: 1.4, gain: 0.04, wet: 0.95, pan: i % 2 ? 0.4 : -0.4 }))
    return
  }
  if (id === 'cometa') {
    // rugido que se acerca
    hiss({ at: 0.2, dur: 2.4, gain: 0.1, from: 300, to: 2200, wet: 0.3 })
    tone(70, { at: 0.2, dur: 2.4, type: 'sawtooth', gain: 0.04, sweepTo: 140, lp: 900, attack: 1.8 })
    // choque
    tone(38, { at: 2.6, dur: 2.4, gain: 0.65, sweepTo: 24, wet: 0.7 })
    hiss({ at: 2.6, dur: 1.2, gain: 0.18, from: 5000, to: 150, wet: 0.5 })
    // brasas que se enfrían en notas claras
    ;[392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, { at: 3.2 + i * 0.15, dur: 2.4, gain: 0.04, wet: 0.95, pan: i % 2 ? 0.4 : -0.4 }))
    return
  }
}
