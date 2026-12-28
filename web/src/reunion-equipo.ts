import { agente, EQUIPO, paraDecir, type EventoCharla, type IdAgente, type Informe, type NotaEquipo, type RespuestaOficina } from '../../shared/oficina'

/**
 * La reunión de «Mi equipo», sin pantalla (`Sala.tsx` la pinta). Tú la diriges: entran, Abril saluda en una frase y se
 * callan. Nadie habla si no le preguntas, y contesta a quien nombraste o el que sabe. Si hablas encima, se callan y te
 * escuchan; lo que les faltaba decir solo lo dicen si pides que sigan. Se acaba cuando te despides o cuelgas, nunca sola.
 *
 * Hasta el 27 de diciembre era al revés: cada uno leía su informe, y al interrumpirlos contestaban y volvían a su texto.
 */
export interface Linea { agente: IdAgente; dice: string; dato?: Informe['dato']; pide?: Informe['pide'] }
export interface Dicho { de: IdAgente | 'tu'; texto: string; hecho?: string; propone?: RespuestaOficina['propone']; notas?: NotaEquipo[]; /** La pantalla de JARVIS que pediste abrir. */ abre?: string }

/** Una voz sonando: se puede parar y seguir donde iba. `va`: de 0 a 1. */
export interface Locucion { fin: Promise<void>; pausar(): void; seguir(): void; callar(): void; va(): number }
export interface Voz { decir(l: Linea): Locucion; preparar(l: Linea): void }
export type Fin = Extract<EventoCharla, { t: 'fin' }>
/** Les pregunta y va entregando cada frase (`alDecir`) en cuanto está. */
export type Preguntar = (texto: string, con: IdAgente, antes: string[], alDecir: (e: { agente: IdAgente; texto: string }) => void) => Promise<Fin>

export interface EstadoSala {
  fase: 'entrando' | 'dentro' | 'fin'
  estan: IdAgente[]
  /** A quién se ve en grande: quien habla o a quien le hablas. */
  frente: IdAgente
  habla?: Linea
  suena: boolean
  pausa: boolean
  /** Quien busca qué contestarte. */
  pensando?: IdAgente
  /** Te esperan: nadie habla. */
  tuTurno: boolean
  /** Se oye tu voz ahora mismo. */
  teOye: boolean
  /** Quién levanta la mano: necesita algo de ti o volvió con lo que le pediste. */
  manos: IdAgente[]
  avisos: { id: number; texto: string; agente?: IdAgente }[]
  charla: Dicho[]
}

const ADIOS = ['Listo, nosotros seguimos. ¡Que te vaya bonito!', 'Quedó todo apuntado. ¡Nos vemos!', 'Gracias por el rato. Cualquier cosa, aquí estamos.']
/** Si en este rato no sale la primera frase, alguien dice que está mirando: callados parecería que no te oyeron. */
const PACIENCIA = 3200
const UN_MOMENTO = ['Mmm, a ver, déjame mirar.', 'Dame un segundito.', 'Espera, lo reviso.']

const llano = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim()

/** «No, gracias», «eso es todo», «chau»: con esto se cierra la reunión. Una frase larga o con una petición, no. */
export function esDespedida(texto: string): boolean {
  const t = llano(texto)
  if (!t || t.split(' ').length > 9 || /\b(quiero|haz|hagan|cambia|cambien|pon|pongan|necesito|cuant|como|que tal|por que|cual)/.test(t)) return false
  return /^(chau|chao|adios)$|\b(eso es todo|eso seria todo|nada mas|no gracias|hasta (luego|manana|la proxima)|terminamos|cerramos|podemos (terminar|cerrar)|nos vemos|(chau|chao|adios) (a todos|equipo|chicos|hasta .*)|(todos|equipo|chicos|gracias) (chau|chao|adios))\b/.test(t)
}
/** «Sigue», «continúa, te escucho»: que acabe lo que estaba diciendo. */
export const pideSeguir = (texto: string) => /^(ya |ok |si |dale |perdon )?(sigue|continua|prosigue|termina|sigan|continuen|te escucho|adelante)( .{0,24})?$/.test(llano(texto))
/** «Silencio», «para», «ya, gracias»: que se calle, sin contestar nada. */
export const pideSilencio = (texto: string) => /^(ya |ok )?(silencio|callate|callense|para|paren|basta|stop|espera|esperen|un momento|ya gracias)( .{0,16})?$/.test(llano(texto))

/**
 * Lo que oyó el micrófono son sus propias voces saliendo por los parlantes. Sin esto se contestaban solos: uno hablaba, el
 * oído lo escribía como tuyo y otro le respondía.
 */
export function esSuVoz(texto: string, dichas: string[]): boolean {
  const mias = llano(texto).split(' ').filter((p) => p.length > 2)
  if (!mias.length) return false
  const suyas = new Set(llano(dichas.join(' ')).split(' '))
  const iguales = mias.filter((p) => suyas.has(p)).length
  return mias.length >= 3 ? iguales / mias.length >= 0.72 : iguales === mias.length && dichas.some((d) => llano(d).includes(llano(texto)))
}
/** Lo que el oído inventa con el ruido: nadie lo dijo. */
export const esRuido = (texto: string) => {
  const t = llano(texto)
  return t.length < 2 || /subtitulos|amara org|suscribete al canal|gracias por ver (el|este) video|^(musica|aplausos|risas|eh|ah|mm+|uh|hm+|y|a|o)$/.test(t) || /^(\S+)( \1){3,}$/.test(t)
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

/** Lo que dice Abril al empezar: cómo va el día y quién tiene algo para ti. Una frase o dos, y te toca. */
export function saludo(informes: Informe[], nombre: string | undefined, ahora: Date): string {
  const h = ahora.getHours()
  const hola = `${h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'}${nombre ? `, ${nombre}` : ''}.`
  const van = informes.find((i) => i.agente === 'coordina')?.dato?.avance
  const dia = van ? (van.van >= van.de ? `Los ${van.de} videos de hoy ya están.` : `Hoy van ${van.van} de ${van.de} videos.`) : ''
  const manos = informes.filter((i) => i.agente !== 'coordina' && (i.pide || i.novedad)).map((i) => agente(i.agente).nombre)
  const piden = manos.length ? `${manos.length > 1 ? `${manos.slice(0, -1).join(', ')} y ${manos.at(-1)}` : manos[0]} ${manos.length > 1 ? 'tienen' : 'tiene'} algo para ti, cuando quieras.` : ''
  return [hola, dia, piden, '¿Por dónde empezamos?'].filter(Boolean).join(' ')
}

export class ReunionEquipo {
  estado: EstadoSala
  private oyentes = new Set<() => void>()
  private sonando?: Locucion
  private tuyos: string[] = []
  /** Lo que falta decir de esta respuesta, y lo que quedó a medias cuando hablaste. */
  private cola: Linea[] = []
  private aMedias: Linea[] = []
  /** Lo que sonó hace poco: para no tomar sus voces por la tuya. */
  private dichas: { t: number; texto: string }[] = []
  private esperan = new Set<() => void>()
  private acabada = false
  private n = 0

  constructor(private informes: Informe[], private o: { voz: Voz; preguntar: Preguntar; nombre?: string; esperar?: (ms: number) => Promise<void>; ahora?: Date }) {
    this.estado = { fase: 'entrando', estan: [], frente: 'coordina', suena: false, pausa: false, tuTurno: false, teOye: false, manos: this.manos(), avisos: [], charla: [] }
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
  private manos = () => this.informes.filter((i) => i.pide || i.novedad).map((i) => i.agente)
  private reloj = () => (this.o.ahora ? 0 : Date.now())
  avisar(texto: string, de?: IdAgente) {
    const id = ++this.n
    this.pon({ avisos: [...this.estado.avisos.slice(-2), { id, texto, agente: de }] })
    void this.espera(3200).then(() => this.pon({ avisos: this.estado.avisos.filter((a) => a.id !== id) }))
  }

  /** Lo que JARVIS sabe ahora: quien volvió con algo levanta la mano, sin interrumpir. */
  poner(informes: Informe[]) {
    const antes = new Set(this.informes.filter((i) => i.novedad).map((i) => i.agente))
    this.informes = informes
    for (const i of informes) if (i.novedad && !antes.has(i.agente)) this.avisar(`${agente(i.agente).nombre} ya tiene lo que pediste`, i.agente)
    this.pon({ manos: this.manos() })
  }

  /** La reunión entera. Acaba cuando te despides o cuelgas. */
  async empezar() {
    const hola: Linea = { agente: 'coordina', dice: saludo(this.informes, this.o.nombre, this.o.ahora ?? new Date()) }
    this.o.voz.preparar(hola)
    for (const a of EQUIPO) {
      if (this.acabada) return
      this.pon({ estan: [...this.estado.estan, a.id] })
      await this.espera(110)
    }
    await this.espera(350)
    this.pon({ fase: 'dentro' })
    this.cola = [hola]
    await this.hablar()
    while (!this.acabada) {
      if (!this.tuyos.length) {
        this.pon({ tuTurno: !this.estado.teOye })
        await this.algo()
        continue
      }
      this.pon({ tuTurno: false })
      const texto = this.tuyos.splice(0).join(' ')
      if (pideSilencio(texto)) {
        this.aMedias = []
        this.pon({ charla: [...this.estado.charla, { de: 'tu', texto }] })
      } else if (this.aMedias.length && pideSeguir(texto)) {
        this.pon({ charla: [...this.estado.charla, { de: 'tu', texto }] })
        this.cola = this.aMedias.splice(0)
        await this.hablar()
      } else if (esDespedida(texto)) {
        this.pon({ charla: [...this.estado.charla, { de: 'tu', texto }] })
        break
      } else await this.contestar(texto)
    }
    if (this.acabada) return
    this.cola = [{ agente: 'coordina', dice: ADIOS[this.estado.charla.length % ADIOS.length] }]
    await this.hablar()
    this.terminar()
  }

  /** Pregunta, y cada frase suena en cuanto llega. */
  private async contestar(texto: string) {
    const antes = this.estado.charla.map((c) => `${c.de === 'tu' ? 'El jefe' : agente(c.de).nombre}: ${c.texto}`)
    const con = this.estado.frente
    this.aMedias = []
    this.cola = []
    this.pon({ charla: [...this.estado.charla, { de: 'tu', texto }], pensando: con })
    let acabo = false
    let llego = false
    let falla = ''
    let fin: Fin | undefined
    let primero: IdAgente = con
    /** Hablaste encima: lo que siga llegando de esta respuesta ya no se dice. */
    const esta = ++this.n
    this.respondiendo = esta
    const pedida = this.o.preguntar(texto, con, antes, (e) => {
      if (this.acabada) return
      if (!llego) primero = e.agente
      llego = true
      const l: Linea = { agente: e.agente, dice: e.texto }
      const ultimo = this.estado.charla.at(-1)
      // En los mensajes, lo de uno va junto aunque suene por frases.
      const charla = ultimo && ultimo.de === e.agente && this.desde <= this.estado.charla.length - 1 ? [...this.estado.charla.slice(0, -1), { ...ultimo, texto: `${ultimo.texto} ${e.texto}` }] : [...this.estado.charla, { de: e.agente, texto: e.texto }]
      this.pon({ charla })
      if (this.respondiendo !== esta) return void this.aMedias.push(l)
      this.o.voz.preparar(l)
      this.cola.push(l)
      this.despertar()
    }).then((f) => { fin = f }, (e: unknown) => { falla = e instanceof Error ? e.message : String(e) }).finally(() => { acabo = true; this.despertar() })
    this.desde = this.estado.charla.length
    // Mientras piensa: si tarda, avisa que está mirando.
    await Promise.race([this.hasta(() => llego || acabo || !!this.tuyos.length), this.espera(PACIENCIA)])
    if (!llego && !acabo && !this.tuyos.length && !this.estado.teOye) {
      this.cola.unshift({ agente: con, dice: UN_MOMENTO[esta % UN_MOMENTO.length] })
      await this.hablar()
    }
    while (!this.acabada && !this.tuyos.length && !(acabo && !this.cola.length)) {
      if (this.cola.length) await this.hablar()
      else await this.hasta(() => !!this.cola.length || acabo || !!this.tuyos.length)
    }
    if (this.tuyos.length) {
      this.respondiendo = 0
      this.pon({ pensando: undefined })
      // Te contesta lo nuevo ya; lo que esto dejó hecho se apunta cuando acabe.
      void pedida.then(() => this.apuntar(primero, fin))
      return
    }
    this.pon({ pensando: undefined })
    if (falla) return this.pon({ charla: [...this.estado.charla, { de: con, texto: falla }] })
    this.apuntar(primero, fin)
  }
  private respondiendo = 0
  private desde = 0

  private apuntar(de: IdAgente, fin?: Fin) {
    if (!fin || this.acabada || !(fin.hecho || fin.propone || fin.abre || fin.notas?.length)) return
    const charla = [...this.estado.charla]
    const k = charla.findLastIndex((c) => c.de !== 'tu')
    if (k < 0) charla.push({ de, texto: '' })
    const i = k < 0 ? charla.length - 1 : k
    charla[i] = { ...charla[i], hecho: fin.hecho, propone: fin.propone, notas: fin.notas, abre: fin.abre }
    this.pon({ charla })
    if (fin.notas?.length) this.avisar(`${agente(fin.notas[0].de).nombre} lo apuntó`, fin.notas[0].de)
  }

  /** Pasa algo: tu voz, una frase nueva, colgar. Cada quien que esperaba vuelve a mirar. */
  private algo = () => new Promise<void>((ok) => void this.esperan.add(ok))
  private despertar() {
    const todos = [...this.esperan]
    this.esperan.clear()
    for (const f of todos) f()
  }
  /** Espera a que se cumpla, mirando cada vez que pasa algo. */
  private async hasta(listo: () => boolean) {
    while (!this.acabada && !listo()) await this.algo()
  }

  /** Dice lo que hay en la cola. Si hablas y dijiste algo, lo que faltaba queda a medias. */
  private async hablar() {
    while (this.cola.length && !this.acabada && !this.tuyos.length) {
      const l = this.cola.shift()!
      const s = this.o.voz.decir(l)
      this.sonando = s
      this.dichas = [...this.dichas.filter((d) => this.reloj() - d.t < 25_000).slice(-8), { t: this.reloj(), texto: l.dice }]
      this.pon({ habla: l, frente: l.agente, suena: true, pensando: undefined, tuTurno: false })
      if (this.estado.pausa || this.estado.teOye) (s.pausar(), this.pon({ suena: false }))
      let fin = false
      const acabo = s.fin.then(() => { fin = true })
      while (!fin && !this.acabada && !this.tuyos.length) await Promise.race([acabo, this.algo()])
      if (!fin && this.tuyos.length) {
        this.aMedias = [l, ...this.cola]
        s.callar()
      }
      if (this.sonando === s) this.sonando = undefined
      this.pon({ suena: false, habla: undefined })
    }
    if (this.tuyos.length) {
      if (!this.aMedias.length) this.aMedias = this.cola
      this.cola = []
    }
  }

  /** Te oyó empezar a hablar: quien habla se calla ya. */
  teOigo() {
    if (this.estado.teOye || this.acabada) return
    this.sonando?.pausar()
    this.pon({ teOye: true, suena: false, tuTurno: false })
  }
  /** Lo que dijiste (o escribiste: `escrito`). Un ruido o sus propias voces no cuentan, y siguen. */
  dijiste(texto: string, escrito = false) {
    if (this.acabada) return
    const t = texto.trim()
    const nada = !t || (!escrito && (esRuido(t) || esSuVoz(t, this.dichas.map((d) => d.texto))))
    this.pon({ teOye: false })
    if (!nada) {
      this.tuyos.push(t)
      if (this.estado.pausa) this.pon({ pausa: false })
    } else if (this.sonando && !this.estado.pausa) (this.sonando.seguir(), this.pon({ suena: true }))
    this.despertar()
  }
  pausar(si: boolean) {
    this.pon({ pausa: si, suena: !si && !!this.sonando })
    if (si) this.sonando?.pausar()
    else this.sonando?.seguir()
    this.despertar()
  }
  /** Que se calle: lo que faltaba no se dice, salvo que pidas que siga. */
  callar() {
    this.aMedias = this.cola.splice(0)
    if (this.estado.pausa) this.pausar(false)
    this.sonando?.callar()
  }
  /** Lo miras a él: lo que digas ahora es para él. */
  mirar(id: IdAgente) {
    if (this.estado.fase === 'dentro' && !this.sonando) this.pon({ frente: id })
  }
  informe = (id: IdAgente) => this.informes.find((i) => i.agente === id)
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
    this.despertar()
  }
}

/** Les pregunta por `/api/oficina/conversar`, que contesta por renglones. `ver`: lo que compartes en este momento, en JPEG. */
export const preguntarles = (ver?: () => string | undefined): Preguntar => async (texto, con, antes, alDecir) => {
  const pantalla = ver?.()
  const r = await fetch('/api/oficina/conversar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ texto, agente: con, antes, ...(pantalla ? { pantalla } : {}) }) })
  if (!r.ok || !r.body) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'El equipo no contestó. Prueba otra vez.')
  const lee = r.body.pipeThrough(new TextDecoderStream()).getReader()
  let resto = ''
  for (;;) {
    const { done, value } = await lee.read()
    resto += value ?? ''
    const renglones = resto.split('\n')
    resto = done ? '' : renglones.pop()!
    for (const l of renglones) {
      if (!l.trim()) continue
      const e = JSON.parse(l) as EventoCharla
      if (e.t === 'frase') alDecir(e)
      else if (e.t === 'error') throw new Error(e.error)
      else return e
    }
    if (done) throw new Error('Se cortó la respuesta. Prueba otra vez.')
  }
}

/** Al colgar, lo hablado queda resumido para la próxima vez. */
export function guardarActa(r: ReunionEquipo) {
  const charla = r.leer().charla.map((c) => `${c.de === 'tu' ? 'El jefe' : agente(c.de).nombre}: ${c.texto}`)
  if (charla.length > 1) void fetch('/api/oficina/acta', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ charla }) }).catch(() => {})
}

/** La voz de cada uno, pedida una vez: la frase que sigue se pide mientras suena la de antes. */
const audios = new Map<string, Promise<Blob | null>>()
export function audioDe(l: Linea): Promise<Blob | null> {
  const clave = `${l.agente} ${l.dice}`
  if (!audios.has(clave)) {
    if (audios.size > 60) audios.clear()
    const { voz, como } = agente(l.agente)
    audios.set(clave, fetch('/api/voces/probar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: voz, texto: paraDecir(l.dice), como }) })
      .then(async (r) => (r.ok ? r.blob() : null), () => null))
  }
  return audios.get(clave)!
}

/** Las frases que ya se están pidiendo, listas para sonar. */
const listas = new Map<string, HTMLAudioElement>()
/** La frase, sonando desde el primer trozo: no espera a tenerla entera. */
function sonido(l: Linea): HTMLAudioElement {
  const clave = `${l.agente} ${l.dice}`
  const ya = listas.get(clave)
  if (ya) return (listas.delete(clave), ya)
  const { voz, como } = agente(l.agente)
  const a = new Audio(`/api/voces/oir?${new URLSearchParams({ id: voz, texto: paraDecir(l.dice), rapidez: String(como?.rapidez ?? 1), tono: String(como?.tono ?? 1) })}`)
  a.preload = 'auto'
  return a
}

/** Por los parlantes. Sin voz (el puente apagado), corre el tiempo de leerlo. */
export const vozAlta: Voz = {
  preparar(l) {
    const clave = `${l.agente} ${l.dice}`
    if (listas.has(clave)) return
    if (listas.size > 24) listas.clear()
    listas.set(clave, sonido(l))
  },
  decir(l) {
    const audio = sonido(l)
    const largo = Math.max(1.2, l.dice.length / 15)
    let quieto = false
    let sinVoz = 0
    let reloj: ReturnType<typeof setInterval> | undefined
    let acabado = false
    let listo!: () => void
    const fin = new Promise<void>((ok) => { listo = () => { if (acabado) return; acabado = true; clearInterval(reloj); audio.onerror = null; audio.pause(); audio.removeAttribute('src'); audio.load(); ok() } })
    const mudo = () => { if (!acabado) reloj ??= setInterval(() => { if (!quieto && (sinVoz += 0.1) >= largo) listo() }, 100) }
    const suena = () => void audio.play().catch(() => { if (!quieto) mudo() })
    audio.onended = () => listo()
    // Se cortó a media frase: lo dicho queda. Sin haber sonado nada, se deja leer.
    audio.onerror = () => (audio.currentTime > 0.3 ? listo() : mudo())
    if (audio.error) mudo()
    else suena()
    return {
      fin,
      pausar: () => { quieto = true; audio.pause() },
      seguir: () => { quieto = false; if (!acabado && !reloj) suena() },
      callar: () => listo(),
      // Mientras llega, no se sabe cuánto dura: se calcula por las letras.
      va: () => (acabado ? 1 : reloj ? Math.min(1, sinVoz / largo) : Math.min(1, audio.currentTime / (Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : largo)))
    }
  }
}

/** Dice las frases una tras otra, en la ficha de cada uno (`Oficina.tsx`). `alHablar`: quién suena ahora, o nadie. */
export function altavoz(alHablar: (a?: IdAgente) => void) {
  const cola: Linea[] = []
  let suena: Locucion | undefined
  async function seguir() {
    while (cola.length) {
      const l = cola.shift()!
      suena = vozAlta.decir(l)
      alHablar(l.agente)
      await suena.fin
    }
    suena = undefined
    alHablar(undefined)
  }
  return {
    decir(l: Linea) {
      vozAlta.preparar(l)
      cola.push(l)
      if (!suena) void seguir()
    },
    callar() {
      cola.length = 0
      suena?.callar()
    }
  }
}
