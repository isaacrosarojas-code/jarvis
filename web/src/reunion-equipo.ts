import { agente, EQUIPO, paraDecir, type IdAgente, type Informe, type RespuestaOficina } from '../../shared/oficina'

/**
 * La reunión de «Mi equipo», sin pantalla (`Sala.tsx` la pinta): quién entró, quién habla, a quién le toca y qué se dijo.
 * Va como una reunión de verdad: entran uno por uno, Abril abre, cada uno cuenta lo suyo, y en cualquier momento hablas tú:
 * quien habla se calla, contesta el que sabe y siguen donde iban. Al final te preguntan si falta algo y se despiden.
 */
export interface Linea { agente: IdAgente; dice: string; dato?: Informe['dato']; pide?: Informe['pide'] }
export interface Dicho { de: IdAgente | 'tu'; texto: string; hecho?: string; propone?: RespuestaOficina['propone'] }

/** Una voz sonando: se puede parar y seguir donde iba. `va`: de 0 a 1. */
export interface Locucion { fin: Promise<void>; pausar(): void; seguir(): void; callar(): void; va(): number }
export interface Voz { decir(l: Linea): Locucion; preparar(l: Linea): void }

export interface EstadoSala {
  fase: 'entrando' | 'dentro' | 'fin'
  estan: IdAgente[]
  /** A quién se ve en grande. */
  frente: IdAgente
  habla?: Linea
  suena: boolean
  pausa: boolean
  /** Quien busca qué contestarte. */
  pensando?: IdAgente
  /** Te preguntaron si falta algo y esperan. */
  tuTurno: boolean
  /** Se oye tu voz ahora mismo. */
  teOye: boolean
  faltan: IdAgente[]
  avisos: { id: number; texto: string; agente?: IdAgente }[]
  charla: Dicho[]
}

const CIERRE = 'Eso es todo de nuestra parte. ¿Quieres preguntar o cambiar algo?'
const ADIOS = 'Listo, seguimos trabajando y te avisamos si hace falta algo. ¡Hasta la próxima!'
/** Lo que dice mientras busca la respuesta: el silencio de una IA pensando parece una falla. */
const UN_MOMENTO = ['A ver, déjame revisar.', 'Buena pregunta, un segundo.', 'Dame un momento y te digo.']

/** «No, gracias», «eso es todo», «chau»: con esto se cierra la reunión. Una frase larga o con una petición, no. */
export function esDespedida(texto: string): boolean {
  const t = texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!t || t.split(' ').length > 9 || /\b(quiero|haz|hagan|cambia|cambien|pon|pongan|necesito|cuant|como|que tal|por que|cual)/.test(t)) return false
  return /^(no|nada|ninguna|listo|gracias|perfecto|esta bien|todo bien|ok|okay)$|\b(eso es todo|nada mas|no gracias|chau|chao|adios|hasta (luego|manana|la proxima)|terminamos|cerramos|podemos (terminar|cerrar)|nos vemos|ya esta|todo (bien|perfecto|claro))\b/.test(t)
}

/** Trozos cortos para leer de un vistazo, con la parte del audio que les toca (por letras). */
export function subtitulos(texto: string): { texto: string; hasta: number }[] {
  const trozos: string[] = []
  for (const frase of texto.split(/(?<=[.:;?!])\s+/)) {
    let actual = ''
    for (const p of frase.split(/\s+/)) {
      if (actual && (actual + ' ' + p).length > 38) (trozos.push(actual), (actual = p))
      else actual = actual ? `${actual} ${p}` : p
    }
    if (actual) trozos.push(actual)
  }
  const total = trozos.reduce((n, t) => n + t.length + 2, 0)
  let van = 0
  return trozos.map((t) => ((van += t.length + 2), { texto: t, hasta: van / total }))
}

export class ReunionEquipo {
  estado: EstadoSala
  private oyentes = new Set<() => void>()
  private lineas: Linea[]
  private i = 0
  private sonando?: Locucion
  private tuyos: string[] = []
  private despierta?: () => void
  private cerrar = false
  private acabada = false
  private n = 0

  constructor(informes: Informe[], private o: { voz: Voz; preguntar(texto: string, con: IdAgente, antes: string[]): Promise<RespuestaOficina>; nombre?: string; esperar?: (ms: number) => Promise<void>; ahora?: Date }) {
    const h = (o.ahora ?? new Date()).getHours()
    const saludo = `${h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'}${o.nombre ? `, ${o.nombre}` : ''}. Empecemos.`
    const limpio = (t: string) => t.replace(/\*/g, '')
    this.lineas = informes.map((x, k) => ({ agente: x.agente, dice: limpio(k ? x.dice : `${saludo} ${x.dice}`), dato: x.dato, pide: x.pide }))
    this.estado = { fase: 'entrando', estan: [], frente: this.lineas[0].agente, suena: false, pausa: false, tuTurno: false, teOye: false, faltan: this.lineas.map((l) => l.agente), avisos: [], charla: [] }
  }

  suscribir = (f: () => void) => (this.oyentes.add(f), () => void this.oyentes.delete(f))
  leer = () => this.estado
  va = () => this.sonando?.va() ?? 0
  private pon(e: Partial<EstadoSala>) {
    this.estado = { ...this.estado, ...e }
    for (const f of this.oyentes) f()
  }
  private espera(ms: number) {
    return this.o.esperar ? this.o.esperar(ms) : new Promise<void>((ok) => setTimeout(ok, ms))
  }
  private avisar(texto: string, de?: IdAgente) {
    const id = ++this.n
    this.pon({ avisos: [...this.estado.avisos.slice(-2), { id, texto, agente: de }] })
    void this.espera(2600).then(() => this.pon({ avisos: this.estado.avisos.filter((a) => a.id !== id) }))
  }

  /** La reunión entera. Acaba cuando se despiden o la cortas. */
  async empezar() {
    this.o.voz.preparar(this.lineas[0])
    for (const a of EQUIPO) {
      if (this.acabada) return
      this.pon({ estan: [...this.estado.estan, a.id] })
      this.avisar(`${a.nombre} se unió`, a.id)
      await this.espera(300)
    }
    await this.espera(500)
    this.pon({ fase: 'dentro' })
    for (; this.i < this.lineas.length && !this.cerrar && !this.acabada; this.i++) {
      const l = this.lineas[this.i]
      if (this.lineas[this.i + 1]) this.o.voz.preparar(this.lineas[this.i + 1])
      this.pon({ faltan: this.estado.faltan.filter((x) => x !== l.agente) })
      await this.decir(l)
      await this.espera(450)
      await this.atender()
    }
    if (this.acabada) return
    if (!this.cerrar) await this.decir({ agente: 'coordina', dice: CIERRE })
    while (!this.cerrar && !this.acabada) {
      this.pon({ tuTurno: true })
      if (!this.tuyos.length) await Promise.race([new Promise<void>((ok) => { this.despierta = ok }), this.espera(45_000)])
      if (this.estado.teOye || this.estado.pausa) continue
      if (!this.tuyos.length) break
      await this.atender()
    }
    this.pon({ tuTurno: false })
    if (this.acabada) return
    await this.decir({ agente: 'coordina', dice: ADIOS })
    for (const a of [...EQUIPO].reverse()) {
      if (this.acabada) return
      this.pon({ estan: this.estado.estan.filter((x) => x !== a.id) })
      await this.espera(140)
    }
    this.terminar()
  }

  /** Lo dice, y si hablas tú en medio, se calla, te contestan y sigue donde iba. */
  private async decir(l: Linea) {
    if (this.acabada) return
    const s = this.o.voz.decir(l)
    this.sonando = s
    this.pon({ habla: l, frente: l.agente, suena: true })
    if (this.estado.pausa || this.estado.teOye) (s.pausar(), this.pon({ suena: false }))
    let fin = false
    const acabo = s.fin.then(() => { fin = true })
    while (!fin && !this.acabada) {
      await Promise.race([acabo, new Promise<void>((ok) => { this.despierta = ok })])
      if (fin || this.acabada || !this.tuyos.length) continue
      s.pausar()
      await this.atender()
      if (this.cerrar) s.callar()
      else {
        this.sonando = s
        this.pon({ habla: l, frente: l.agente, suena: !this.estado.pausa })
        if (!this.estado.pausa) s.seguir()
      }
    }
    if (this.sonando === s) this.sonando = undefined
    this.pon({ suena: false, habla: undefined })
  }

  /** Contesta lo que dijiste, por orden. */
  private async atender() {
    while (this.tuyos.length && !this.acabada) {
      // Sigues hablando: se espera a que acabes, y lo que llegó en trozos es una sola cosa.
      while (this.estado.teOye && !this.acabada) await new Promise<void>((ok) => { this.despierta = ok })
      const texto = this.tuyos.splice(0).join(' ')
      if (esDespedida(texto)) return void (this.cerrar = true)
      const con = this.estado.frente
      const antes = this.estado.charla.map((c) => `${c.de === 'tu' ? 'El usuario' : agente(c.de).nombre}: ${c.texto}`)
      this.pon({ charla: [...this.estado.charla, { de: 'tu', texto }], pensando: con, tuTurno: false, suena: false, habla: undefined })
      let r: RespuestaOficina | undefined
      let falla = ''
      const pedida = this.o.preguntar(texto, con, antes).then((x) => { r = x }, (e: unknown) => { falla = e instanceof Error ? e.message : String(e) })
      await Promise.race([pedida, this.espera(1300)])
      if (!r && !falla) {
        const l = { agente: con, dice: UN_MOMENTO[this.estado.charla.length % UN_MOMENTO.length] }
        const s = this.o.voz.decir(l)
        this.pon({ suena: true, habla: l })
        await s.fin
        this.pon({ suena: false, habla: undefined })
        await pedida
      }
      this.pon({ pensando: undefined })
      if (!r) {
        this.pon({ charla: [...this.estado.charla, { de: con, texto: falla || 'No pude contestar eso.' }] })
        continue
      }
      this.pon({ charla: [...this.estado.charla, { de: r.agente, texto: r.dice, hecho: r.hecho, propone: r.propone }] })
      await this.decir({ agente: r.agente, dice: r.dice })
    }
  }

  /** Te oyó empezar a hablar: quien habla se calla ya. */
  teOigo() {
    if (this.estado.teOye || this.acabada) return
    this.sonando?.pausar()
    this.pon({ teOye: true, suena: false })
  }
  /** Lo que dijiste (o escribiste). Vacío: fue un ruido, y siguen. */
  dijiste(texto: string) {
    if (this.acabada) return
    const t = texto.trim()
    this.pon({ teOye: false })
    if (t) {
      this.tuyos.push(t)
      if (this.estado.pausa) this.pon({ pausa: false })
    } else if (this.sonando && !this.estado.pausa) (this.sonando.seguir(), this.pon({ suena: true }))
    this.despierta?.()
  }
  pausar(si: boolean) {
    this.pon({ pausa: si, suena: !si && !!this.sonando })
    if (si) this.sonando?.pausar()
    else this.sonando?.seguir()
    this.despierta?.()
  }
  /** Que hable el que sigue. */
  siguiente() {
    if (this.estado.pausa) this.pausar(false)
    this.sonando?.callar()
  }
  /** Que ahora hable él: se corta al que habla y siguen desde ahí. */
  llamar(id: IdAgente) {
    const k = this.lineas.findIndex((l) => l.agente === id)
    if (k < 0 || this.estado.fase !== 'dentro') return
    if (this.estado.tuTurno || !this.sonando) return this.dijiste(`${agente(id).nombre}, cuéntame cómo va lo tuyo.`)
    this.i = k - 1
    this.siguiente()
  }
  /** Lo que ese pide de ti, si pide algo. */
  pide = (id: IdAgente) => this.lineas.find((l) => l.agente === id)?.pide
  /** Se confirmó un video que alguien propuso. */
  confirmado(k: number, hecho: string) {
    this.pon({ charla: this.estado.charla.map((c, i) => (i === k ? { ...c, propone: undefined, hecho } : c)) })
  }
  terminar() {
    if (this.acabada) return
    this.acabada = true
    this.sonando?.callar()
    this.sonando = undefined
    this.pon({ fase: 'fin', estan: [], habla: undefined, suena: false, tuTurno: false, pensando: undefined, teOye: false })
    this.despierta?.()
  }
}

/** La voz de cada uno, pedida una vez: la del siguiente se pide mientras habla el de antes. */
const audios = new Map<string, Promise<Blob | null>>()
export function audioDe(l: Linea): Promise<Blob | null> {
  const clave = `${l.agente} ${l.dice}`
  if (!audios.has(clave)) {
    if (audios.size > 40) audios.clear()
    audios.set(clave, fetch('/api/voces/probar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: agente(l.agente).voz, texto: paraDecir(l.dice) }) })
      .then(async (r) => (r.ok ? r.blob() : null), () => null))
  }
  return audios.get(clave)!
}

/** Por los parlantes. Sin voz (el puente apagado), corre el tiempo de leerlo. */
export const vozAlta: Voz = {
  preparar: (l) => void audioDe(l),
  decir(l) {
    let audio: HTMLAudioElement | undefined
    let quieto = false
    let sinVoz = 0
    let reloj: ReturnType<typeof setInterval> | undefined
    let listo!: () => void
    let acabado = false
    const largo = Math.max(1.5, l.dice.length / 15)
    const fin = new Promise<void>((ok) => { listo = () => { if (acabado) return; acabado = true; clearInterval(reloj); if (audio) { audio.pause(); URL.revokeObjectURL(audio.src) } ok() } })
    void audioDe(l).then((b) => {
      if (acabado) return
      if (b) {
        audio = new Audio(URL.createObjectURL(b))
        audio.onended = audio.onerror = () => listo()
        if (!quieto) void audio.play().catch(() => listo())
      } else reloj = setInterval(() => { if (!quieto && (sinVoz += 0.1) >= largo) listo() }, 100)
    })
    return {
      fin,
      pausar: () => { quieto = true; audio?.pause() },
      seguir: () => { quieto = false; if (audio && !acabado) void audio.play().catch(() => listo()) },
      callar: () => listo(),
      va: () => (acabado ? 1 : audio ? (audio.duration ? audio.currentTime / audio.duration : 0) : Math.min(1, sinVoz / largo))
    }
  }
}
