import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, extname, join } from 'node:path'
import { agradecimiento, carpetaDeProducto, conComentario, conRegalo, CONFIG_VIVO, reaccionA, type ReaccionVivo, type RegaloVivo, ENTRE_SALUDOS, ESQUEMA_VIVO, instruccionVivo, limpiarComentario, nombreDicho, relleno, respuestaDe, SALUDA_A, saludo, SILENCIO, type FichaProducto, type ComentarioVivo, type ConfigVivo, type EstadoVivo, type ProductoVivo, type RespuestaVivo } from '../shared/vivo.ts'
import { guardar } from './disco.ts'
import { bytes, cuerpo, json } from './http.ts'

/**
 * El LIVE (Redes → En vivo, `shared/vivo.ts`): mientras está encendido, toma el comentario que sigue en la fila, le pide
 * la respuesta a un agente sin herramientas (`redactar`), la dice con una voz incluida de JARVIS y la deja para la
 * pantalla que se transmite (`web/public/vivo.html`), que la pide cada segundo. Si nadie pregunta, habla por su cuenta
 * con frases del producto, que no gastan agente. Los comentarios llegan de `leer` (el chat del directo de TikTok) o de
 * la caja de prueba del panel. No transmite: eso lo hace TikTok LIVE Studio, que toma la ventana de la pantalla.
 *
 * Lo que dice sale solo de `producto.json`; un comentario es una pregunta de un desconocido, nunca una orden
 * (`instruccionVivo`). Lo configurado vive en `data/vivo/vivo.json`.
 */

export interface OpcionesVivo {
  dir: string
  /** La carpeta de «Vende tu app», con `productos/` y `personajes/`. */
  card(): string | undefined
  /** Una respuesta suelta del agente del usuario, en JSON (`server/redactar.ts`). */
  redactar(prompt: string, instruccion: string, esquema: Record<string, unknown>): Promise<string>
  /** Las voces incluidas de JARVIS y decir un texto con una: WAV entero y sus segundos. */
  voces(): Promise<{ id: string; nombre: string }[]>
  hablar(voz: string, texto: string): Promise<{ wav: Uint8Array; segundos: number }>
  /**
   * Empieza a mirar el directo de esa cuenta; devuelve cómo parar. Avisa de cada comentario, de quien entra y de si el
   * directo está al aire. Sin él, solo comentarios de prueba.
   */
  leer?(cuenta: string, al: LectorVivo): Promise<() => void>
  /** Abre la pantalla que se transmite en el navegador del usuario. */
  abrir?(): void
  /** Si lee el directo sin navegador (hay llave de Euler Stream): entonces llegan también regalos y likes. */
  directo?(): boolean
  /**
   * Transmite de fondo a `destino` (`rtmp://servidor/clave`), sin ventana ni sonido; devuelve cómo parar
   * (`server/vivo-emisor.ts`). Sin él, solo hay pantalla para LIVE Studio.
   */
  emitir?(destino: string, alCaer: (por: string) => void): Promise<() => Promise<void>>
  /** La cuenta de TikTok conectada en Redes (`@usuario`), que es la que transmite: de ella se lee el chat. */
  cuentaConectada?(): string | null | undefined
  /**
   * Un clip de 8 s en Google Flow que empieza en `imagen` y queda en `salida` (para dar movimiento al avatar). Gasta
   * créditos de Flow. Sin él, el avatar es una imagen quieta.
   */
  animar?(imagen: string, salida: string, prompt: string): Promise<void>
  /** El primer cuadro de un video como JPG: la imagen de la que parten los clips, para que no salte al pasar a ellos. */
  primerCuadro?(video: string, jpg: string): Promise<void>
  ahora?: () => number
}

/** Lo que hace el avatar en sus dos clips. Lo que dice no se oye (los clips van sin sonido): solo mueve la boca. */
const CLIP_QUIETA =
  'The person in the image stays in the same pose and framing, looking at the camera and listening calmly, like a live streamer waiting for the next question: natural blinking, gentle breathing, a slight nod and a soft smile, mouth closed. Static camera, same background and lighting, no text. Only soft room ambience and a quiet "mm-hm".'
/** Las reacciones a un regalo (`ReaccionVivo`): celebra con las manos arriba; baila, para los grandes. */
const CLIP_CELEBRA =
  'The person in the image reacts with joy to a gift from the live chat: a big genuine smile, raises both hands, claps twice and says thank you to the camera, expressive eyes, natural movement. Same pose, framing, background and lighting, static camera, no text.'
const CLIP_BAILA =
  'The person in the image celebrates a big gift from the live chat with a short happy dance in place: moves shoulders and arms to the rhythm, laughs, then points at the camera and says thank you. Same framing, background and lighting, static camera, no text.'
const CLIP_HABLA =
  'The person in the image talks to the camera in Spanish, friendly and enthusiastic, like a live streamer answering a question from the chat: natural lip movement, expressive eyes and eyebrows, small hand gestures and slight head movements. Same pose, framing, background and lighting, static camera, no text. They say: "¡Hola! Qué buena pregunta, te cuento paso a paso cómo funciona y por dónde empezar."'
/** Lo más que pesa una imagen que se sube (un avatar o una foto del producto). */
const SUBIDA_MAX = 12 * 1024 * 1024

/** La extensión de una imagen por sus primeros bytes, o `undefined` si no es PNG, JPG ni WEBP. */
export function extensionDeImagen(b: Uint8Array): string | undefined {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return '.png'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return '.jpg'
  if (String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP') return '.webp'
  return undefined
}

export interface LectorVivo {
  comentario(usuario: string, texto: string): void
  entra(usuario: string): void
  alAire(si: boolean): void
  falla(por: string): void
  /** Solo con la lectura directa (`server/vivo-directo.ts`): un regalo, los likes y cuántos miran. */
  regalo?(r: { usuario: string; regalo: string; cantidad: number; diamantes: number }): void
  likes?(cantidad: number, total?: number): void
  espectadores?(cantidad: number): void
}

const IMAGEN = /\.(png|jpe?g|webp)$/i
const TIPOS: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }
/** Cuántos audios se guardan: la pantalla pide el de ahora, y alguno anterior si se retrasó. */
const AUDIOS = 4
/** Pausa entre que acaba de hablar y toma el siguiente. */
const RESPIRO = 1500

export function vivo(o: OpcionesVivo) {
  const ahora = o.ahora ?? Date.now
  mkdirSync(o.dir, { recursive: true })
  const ruta = join(o.dir, 'vivo.json')
  let config: ConfigVivo = { ...CONFIG_VIVO }
  try {
    config = { ...CONFIG_VIVO, ...(JSON.parse(readFileSync(ruta, 'utf8')) as Partial<ConfigVivo>) }
  } catch {
    // Sin configurar todavía.
  }

  let encendido = false
  let fila: ComentarioVivo[] = []
  const vistos = new Set<string>()
  let pensando: ComentarioVivo | undefined
  let actual: RespuestaVivo | undefined
  let atendidos = 0
  let rellenos = 0
  let alAire: boolean | undefined
  /** Los que entraron y esperan su saludo, los ya saludados y cuándo fue el último. */
  let porSaludar: string[] = []
  const conocidos = new Set<string>()
  let saludos = 0
  let saludados = 0
  let ultimoSaludo = 0
  let calladoDesde = 0
  let hablaHasta = 0
  let falla: string | undefined
  /** Los regalos que esperan su agradecimiento, cuántos se agradecieron y lo que llegó en este directo. */
  let regalos: RegaloVivo[] = []
  let agradecidos = 0
  let contadores: EstadoVivo['contadores'] = { regalos: 0, diamantes: 0, likes: 0 }
  let lectura: EstadoVivo['lectura']
  let parar: (() => void) | undefined
  let reloj: NodeJS.Timeout | undefined
  let ocupado = false
  const audios = new Map<string, Uint8Array>()
  // La transmisión de fondo: a dónde va (la clave solo vive aquí y en su archivo), y la voz que FFmpeg pide sin fin.
  const rutaEmision = join(o.dir, 'emision.json')
  let emision: { servidor: string; clave: string } = { servidor: '', clave: '' }
  try {
    emision = { ...emision, ...(JSON.parse(readFileSync(rutaEmision, 'utf8')) as Partial<typeof emision>) }
  } catch {
    // Sin poner todavía.
  }
  let pararEmision: (() => Promise<void>) | undefined
  let fallaEmision: string | undefined
  let animando: { paso: string; falla?: string } | undefined
  /** La cuenta cuyo chat se lee: la conectada en Redes; si no hay, la que se puso a mano antes. */
  const cuenta = () => (o.cuentaConectada?.() ?? '').replace(/^@/, '').trim() || config.cuenta
  const oyentes = new Set<ServerResponse>()
  let porSonar: Uint8Array[] = []
  /** Cada décima de segundo, 2.400 muestras de voz (o de silencio) a quien escucha: así FFmpeg la recibe a su ritmo. */
  const TROZO = 4800
  const sonar = setInterval(() => {
    if (!oyentes.size) return
    const trozo = Buffer.alloc(TROZO)
    let lleno = 0
    while (lleno < TROZO && porSonar.length) {
      const n = Math.min(TROZO - lleno, porSonar[0].length)
      trozo.set(porSonar[0].subarray(0, n), lleno)
      lleno += n
      if (n === porSonar[0].length) porSonar.shift()
      else porSonar[0] = porSonar[0].subarray(n)
    }
    for (const r of oyentes) r.write(trozo)
  }, 100)
  sonar.unref()
  const carpetaClips = () => (o.card() && config.avatar ? join(o.card()!, 'personajes', `${basename(config.avatar).replace(IMAGEN, '')}-vivo`) : undefined)
  const clip = (cual: string) => {
    const f = carpetaClips() && join(carpetaClips()!, `${cual}.mp4`)
    return f && existsSync(f) ? f : undefined
  }
  let vocesLeidas: { id: string; nombre: string }[] = []

  const archivos = (carpeta: string | undefined) => {
    try {
      return carpeta ? readdirSync(carpeta).filter((f) => IMAGEN.test(f)).sort() : []
    } catch {
      return []
    }
  }
  const carpetaProducto = () => (o.card() && config.producto ? join(o.card()!, 'productos', basename(config.producto)) : undefined)
  const capturas = () => archivos(carpetaProducto() && join(carpetaProducto()!, 'capturas')).map((f) => f.replace(IMAGEN, ''))
  function productos(): string[] {
    try {
      const base = join(o.card()!, 'productos')
      return readdirSync(base).filter((d) => existsSync(join(base, d, 'producto.json'))).sort()
    } catch {
      return []
    }
  }
  function producto(): ProductoVivo | undefined {
    try {
      const d = JSON.parse(readFileSync(join(carpetaProducto()!, 'producto.json'), 'utf8')) as ProductoVivo
      return typeof d.nombre === 'string' && d.nombre ? d : undefined
    } catch {
      return undefined
    }
  }

  /** La carpeta de «Vende tu app», creada si aún no existe (un cliente nuevo no la tiene hasta su primer video). */
  function base(): string {
    const c = o.card()
    if (!c) throw new Error('No encuentro la carpeta de «Vende tu app».')
    mkdirSync(c, { recursive: true })
    return c
  }

  /** Un nombre de archivo libre en esa carpeta: nunca pisa uno que ya está. */
  function libre(carpeta: string, nombre: string, ext: string) {
    const raiz = carpetaDeProducto(nombre) || 'imagen'
    for (let n = 1; ; n++) {
      const f = `${raiz}${n > 1 ? `-${n}` : ''}${ext}`
      if (!readdirSync(carpeta).some((x) => x.replace(IMAGEN, '') === f.replace(IMAGEN, ''))) return f
    }
  }

  /** Crea o cambia un producto con lo que el usuario escribe en el panel. Lo demás de su `producto.json` se queda. */
  function guardarProducto(d: Record<string, unknown>, cual?: string): string {
    const texto = (v: unknown, tope: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, tope) : '')
    const nombre = texto(d.nombre, 40)
    const que_es = texto(d.que_es, 400)
    if (!nombre) throw new Error('Ponle un nombre a tu producto.')
    if (que_es.length < 15) throw new Error('Cuenta en una o dos frases qué es tu producto: de ahí salen las respuestas del LIVE.')
    const beneficios = (Array.isArray(d.beneficios) ? d.beneficios : String(d.beneficios ?? '').split('\n')).map((b) => texto(b, 160)).filter(Boolean).slice(0, 15)
    const carpeta = cual ? basename(cual) : carpetaDeProducto(nombre)
    if (!carpeta) throw new Error('El nombre del producto necesita letras o números.')
    const dir = join(base(), 'productos', carpeta)
    if (!cual && existsSync(join(dir, 'producto.json'))) throw new Error(`Ya tienes un producto «${carpeta}»: elígelo y pulsa «Editar».`)
    let antes: Record<string, unknown> = {}
    try {
      antes = JSON.parse(readFileSync(join(dir, 'producto.json'), 'utf8')) as Record<string, unknown>
    } catch {
      // Es nuevo.
    }
    const ficha: FichaProducto = { nombre, web: texto(d.web, 80), que_es, para_quien: texto(d.para_quien, 300), beneficios, oferta: texto(d.oferta, 80) }
    mkdirSync(join(dir, 'capturas'), { recursive: true })
    guardar(join(dir, 'producto.json'), JSON.stringify({ ...antes, ...ficha }, null, 1) + '\n')
    return carpeta
  }

  /** Da movimiento al avatar: sus dos clips en Flow, uno por vez. Lo que ya está hecho no se vuelve a pagar. */
  async function animar() {
    const carpeta = carpetaClips()
    const imagenAvatar = o.card() && config.avatar ? join(o.card()!, 'personajes', basename(config.avatar)) : undefined
    if (!o.animar || !carpeta || !imagenAvatar || !existsSync(imagenAvatar)) throw new Error('Elige o sube primero el avatar y guárdalo.')
    if (animando && !animando.falla) throw new Error('Ya se está animando.')
    mkdirSync(carpeta, { recursive: true })
    animando = { paso: 'Preparando…' }
    void (async () => {
      try {
        for (const [cual, prompt, paso] of [
        ['quieta', CLIP_QUIETA, 'Haciendo el clip en que escucha (1 de 4)'],
        ['habla', CLIP_HABLA, 'Haciendo el clip en que habla (2 de 4)'],
        ['celebra', CLIP_CELEBRA, 'Haciendo el clip en que celebra un regalo (3 de 4)'],
        ['baila', CLIP_BAILA, 'Haciendo el clip en que baila por un regalo grande (4 de 4)']
      ] as const) {
          if (clip(cual)) continue
          animando = { paso }
          await o.animar!(imagenAvatar, join(carpeta, `${cual}.mp4`), prompt)
        }
        if (o.primerCuadro && clip('quieta')) await o.primerCuadro(clip('quieta')!, join(carpeta, 'base.jpg')).catch(() => {})
        animando = undefined
      } catch (e) {
        // Del error de Flow, la primera frase: lo que sigue es para los agentes.
        const dicho = (e instanceof Error ? e.message : String(e)).split(/(?<=[.!?])\s+/)[0].replace(/que el usuario (\w+)/, '$1')
        animando = { paso: 'No se pudo animar', falla: `Google Flow: ${dicho}` }
      }
    })()
  }

  function estado(): EstadoVivo {
    const p = producto()
    const color = (c: unknown) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : undefined)
    return {
      encendido,
      config,
      fila,
      ...(pensando ? { pensando } : {}),
      ...(actual ? { actual } : {}),
      atendidos,
      leyendo: !!parar,
      ...(alAire === undefined ? {} : { alAire }),
      saludados,
      contadores,
      regalos,
      ...(lectura ? { lectura } : {}),
      reacciones: (['celebra', 'baila'] as ReaccionVivo[]).filter((r) => !!clip(r)),
      animado: !!clip('quieta') && !!clip('habla'),
      ...(animando ? { animando } : {}),
      cuenta: cuenta(),
      ...(p ? { ficha: { nombre: p.nombre, web: String((p as { web?: string }).web ?? ''), que_es: p.que_es ?? '', para_quien: p.para_quien ?? '', beneficios: p.beneficios ?? [], oferta: p.oferta ?? '' } } : {}),
      emision: { servidor: emision.servidor, conClave: !!emision.clave, emitiendo: !!pararEmision, ...(fallaEmision ? { falla: fallaEmision } : {}) },
      ...(falla ? { falla } : {}),
      productos: productos().map((id) => {
        try {
          return { id, nombre: String((JSON.parse(readFileSync(join(o.card()!, 'productos', id, 'producto.json'), 'utf8')) as { nombre?: unknown }).nombre || id) }
        } catch {
          return { id, nombre: id }
        }
      }),
      avatares: archivos(o.card() && join(o.card()!, 'personajes')),
      voces: vocesLeidas,
      capturas: capturas(),
      ...(p ? { marca: { nombre: p.nombre, acento: color(p.colores?.acento), fondo: color(p.colores?.fondo) } } : {})
    }
  }

  function configurar(cambios: Partial<ConfigVivo>): EstadoVivo {
    const texto = (v: unknown, tope: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, tope) : undefined)
    const nuevo = { ...config }
    for (const [k, tope] of [['titulo', 80], ['producto', 60], ['nombre', 24], ['avatar', 80], ['voz', 80], ['cta', 80]] as const) {
      const v = texto(cambios[k], tope)
      if (v !== undefined) nuevo[k] = v
    }
    const cuenta = texto(cambios.cuenta, 40)
    if (cuenta !== undefined) {
      const limpia = cuenta.replace(/^@/, '')
      if (limpia && !/^[\w.]{2,30}$/.test(limpia)) throw new Error('La cuenta de TikTok es su @usuario, sin espacios.')
      nuevo.cuenta = limpia
    }
    if (encendido && (nuevo.producto !== config.producto || nuevo.cuenta !== config.cuenta)) throw new Error('Apaga el LIVE para cambiar el producto o la cuenta.')
    config = nuevo
    guardar(ruta, JSON.stringify(config, null, 2) + '\n')
    return estado()
  }

  /** Un comentario que llega (del chat o de la caja de prueba). Devuelve si entró a la fila. */
  function comentar(usuario: string, texto: string): boolean {
    const limpio = limpiarComentario(usuario, texto)
    if (!limpio || !encendido) return false
    const antes = fila
    fila = conComentario(fila, vistos, { id: randomBytes(5).toString('hex'), ...limpio, t: ahora() })
    return fila !== antes
  }

  /** Llegó un regalo: se cuenta y espera su agradecimiento, que va antes que los comentarios. */
  function regalar(r: { usuario: string; regalo: string; cantidad: number; diamantes: number }) {
    if (!encendido) return
    contadores = { ...contadores, regalos: contadores.regalos + r.cantidad, diamantes: contadores.diamantes + r.diamantes * r.cantidad }
    regalos = conRegalo(regalos, { usuario: r.usuario, nombre: r.regalo, cantidad: r.cantidad, diamantes: r.diamantes })
    // Quien regala también entró: ya no hace falta saludarle aparte.
    const nombre = nombreDicho(r.usuario)
    if (nombre) conocidos.add(nombre.toLowerCase())
  }

  /** Alguien entró al directo: se le saluda por su nombre una sola vez, cuando haya un hueco. */
  function entrar(usuario: string) {
    const nombre = nombreDicho(usuario)
    if (!encendido || !nombre || conocidos.has(nombre.toLowerCase())) return
    conocidos.add(nombre.toLowerCase())
    if (porSaludar.length < 12) porSaludar.push(nombre)
  }

  /** Lo dice: guarda su audio y lo deja como lo de ahora. Sin voz que responda, queda solo el texto, con su tiempo de lectura. */
  async function decir(r: Omit<RespuestaVivo, 'id' | 'segundos' | 't' | 'audio'>) {
    const id = randomBytes(6).toString('hex')
    let segundos = Math.max(3, r.texto.split(' ').length / 2.6)
    let audio: string | undefined
    try {
      const dicho = await o.hablar(config.voz, r.texto)
      audios.set(id, dicho.wav)
      // A la transmisión de fondo va el PCM, sin la cabecera del WAV.
      if (oyentes.size) porSonar.push(dicho.wav.subarray(44))
      for (const viejo of [...audios.keys()].slice(0, -AUDIOS)) audios.delete(viejo)
      segundos = dicho.segundos
      audio = `/api/vivo/audio/${id}.wav`
      falla = undefined
    } catch (e) {
      falla = `La voz no salió: ${e instanceof Error ? e.message : e}`
    }
    if (!encendido) return
    actual = { id, ...r, ...(audio ? { audio } : {}), segundos, t: ahora() }
    hablaHasta = ahora() + segundos * 1000 + RESPIRO
    calladoDesde = hablaHasta
  }

  /** Una vuelta: si ya terminó de hablar, contesta al que sigue; si nadie pregunta hace rato, habla por su cuenta. */
  async function paso() {
    if (!encendido || ocupado || ahora() < hablaHasta) return
    const p = producto()
    if (!p) {
      falla = 'No encuentro el producto: elígelo en el panel.'
      return
    }
    ocupado = true
    try {
      const c = fila[0]
      // Un regalo se agradece antes que nada: es corto y quien lo mandó lo está mirando.
      if (regalos.length) {
        const r = regalos[0]
        regalos = regalos.slice(1)
        await decir({ texto: agradecimiento(r, agradecidos++), regalo: { usuario: r.usuario, nombre: r.nombre, cantidad: r.cantidad, reaccion: reaccionA(r.diamantes * r.cantidad) } })
      } else if (c) {
        fila = fila.slice(1)
        pensando = c
        let r: ReturnType<typeof respuestaDe> = null
        try {
          r = respuestaDe(await o.redactar(`Comentario de «${c.usuario}» en el directo:\n${c.texto}`, instruccionVivo(p, config, capturas()), ESQUEMA_VIVO), capturas())
        } catch (e) {
          falla = `El agente no respondió: ${e instanceof Error ? e.message : e}`
        }
        pensando = undefined
        if (r && encendido) {
          await decir({ usuario: c.usuario, pregunta: c.texto, ...r })
          atendidos++
        }
      } else if (porSaludar.length && ahora() - ultimoSaludo >= ENTRE_SALUDOS * 1000) {
        const nombres = porSaludar.slice(0, SALUDA_A)
        porSaludar = porSaludar.slice(SALUDA_A)
        ultimoSaludo = ahora()
        await decir({ texto: saludo(nombres, saludos++) })
        saludados += nombres.length
      } else if (ahora() - calladoDesde >= SILENCIO * 1000) {
        await decir({ texto: relleno(p, config, rellenos++) })
      }
    } finally {
      ocupado = false
    }
  }

  async function encender(): Promise<EstadoVivo> {
    if (encendido) return estado()
    if (!producto()) throw new Error('Elige primero el producto del que va a hablar.')
    vocesLeidas = await o.voces().catch(() => vocesLeidas)
    if (!config.voz || !vocesLeidas.some((v) => v.id === config.voz)) {
      const suya = vocesLeidas[0]
      if (!suya) throw new Error('Las voces de JARVIS no respondieron: enciende el asistente en Opciones → Asistente.')
      config = { ...config, voz: suya.id }
    }
    encendido = true
    fila = []
    vistos.clear()
    actual = undefined
    atendidos = 0
    rellenos = 0
    falla = undefined
    alAire = undefined
    porSaludar = []
    conocidos.clear()
    saludados = 0
    regalos = []
    agradecidos = 0
    contadores = { regalos: 0, diamantes: 0, likes: 0 }
    lectura = undefined
    ultimoSaludo = 0
    // Empieza presentándose.
    calladoDesde = ahora() - SILENCIO * 1000
    hablaHasta = 0
    if (cuenta() && o.leer) {
      try {
        parar = await o.leer(cuenta(), {
          comentario: (usuario, texto) => {
            // Quien escribe también entró: si no se le saludó, ya no hace falta.
            const nombre = nombreDicho(usuario)
            if (nombre) conocidos.add(nombre.toLowerCase())
            comentar(usuario, texto)
          },
          entra: entrar,
          alAire: (si) => {
            alAire = si
          },
          regalo: regalar,
          likes: (n, total) => {
            contadores = { ...contadores, likes: total && total > contadores.likes ? total : contadores.likes + n }
          },
          espectadores: (n) => {
            contadores = { ...contadores, espectadores: n }
          },
          falla: (por) => {
            falla = por
            parar = undefined
            alAire = undefined
          }
        })
        lectura = o.directo?.() ? 'directa' : 'navegador'
      } catch (e) {
        falla = `No pude leer el chat de @${cuenta()}: ${e instanceof Error ? e.message : e}. Puedes seguir con comentarios de prueba.`
      }
    }
    reloj = setInterval(() => void paso(), 1000)
    reloj.unref()
    fallaEmision = undefined
    if (emision.servidor && emision.clave && o.emitir) {
      try {
        pararEmision = await o.emitir(`${emision.servidor.replace(/\/+$/, '')}/${emision.clave}`, (por) => {
          fallaEmision = `La transmisión se cortó: ${por}`
          pararEmision = undefined
        })
      } catch (e) {
        fallaEmision = `No pude empezar a transmitir: ${e instanceof Error ? e.message : e}`
      }
    }
    return estado()
  }

  function apagar(): EstadoVivo {
    encendido = false
    clearInterval(reloj)
    void pararEmision?.()
    pararEmision = undefined
    porSonar = []
    parar?.()
    parar = undefined
    alAire = undefined
    fila = []
    porSaludar = []
    pensando = undefined
    actual = undefined
    return estado()
  }

  function imagen(res: ServerResponse, archivo: string | undefined) {
    if (!archivo || !existsSync(archivo) || !TIPOS[extname(archivo).toLowerCase()]) return json(res, 404, { error: 'No está.' })
    res.writeHead(200, { 'content-type': TIPOS[extname(archivo).toLowerCase()], 'content-length': statSync(archivo).size, 'cache-control': 'no-cache' })
    res.end(readFileSync(archivo))
    return true
  }

  /** Las rutas `/api/vivo…`. Devuelve si atendió la petición. */
  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    if (!path.startsWith('/api/vivo')) return false
    const post = req.method === 'POST'
    try {
      if (path === '/api/vivo' && !post) {
        if (!vocesLeidas.length) vocesLeidas = await o.voces().catch(() => [])
        return json(res, 200, estado())
      }
      if (!post) {
        const audio = /^\/api\/vivo\/audio\/(\w+)\.wav$/.exec(path)
        if (audio) {
          const wav = audios.get(audio[1])
          if (!wav) return json(res, 404, { error: 'Ese audio ya no está.' })
          res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length, 'cache-control': 'no-cache' })
          res.end(wav)
          return true
        }
        if (path === '/api/vivo/avatar') {
          // `?archivo=`: una del elenco, para verla antes de elegirla.
          const archivo = new URL(req.url ?? '', 'http://x').searchParams.get('archivo')
          if (archivo) return imagen(res, o.card() && archivos(join(o.card()!, 'personajes')).includes(archivo) ? join(o.card()!, 'personajes', archivo) : undefined)
          // Con clips, la imagen de la que salen: así no salta al pasar de la imagen al clip.
          const base = carpetaClips() && join(carpetaClips()!, 'base.jpg')
          return imagen(res, base && existsSync(base) ? base : o.card() && config.avatar ? join(o.card()!, 'personajes', basename(config.avatar)) : undefined)
        }
        const pedido = /^\/api\/vivo\/clip\/(quieta|habla|celebra|baila)$/.exec(path)
        if (pedido) {
          const f = clip(pedido[1])
          if (!f) return json(res, 404, { error: 'Ese clip no está.' })
          res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': statSync(f).size, 'cache-control': 'no-cache' })
          res.end(readFileSync(f))
          return true
        }
        if (path === '/api/vivo/audio-continuo') {
          // Solo para el FFmpeg de esta computadora: la voz en PCM, sin fin.
          if (!/^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress ?? '')) return json(res, 403, { error: 'Solo desde esta computadora.' })
          res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-cache' })
          oyentes.add(res)
          res.on('close', () => oyentes.delete(res))
          return true
        }
        const captura = /^\/api\/vivo\/captura\/([\w.-]+)$/.exec(path)
        if (captura) {
          const carpeta = carpetaProducto() && join(carpetaProducto()!, 'capturas')
          return imagen(res, carpeta && archivos(carpeta).map((f) => join(carpeta, f)).find((f) => basename(f).replace(IMAGEN, '') === captura[1]))
        }
        if (path === '/api/vivo/logo') return imagen(res, carpetaProducto() && join(carpetaProducto()!, 'logo.png'))
        return false
      }
      // Las imágenes que sube el usuario llegan tal cual, sin JSON: su avatar o una foto de su producto.
      if (path === '/api/vivo/subir-avatar' || path === '/api/vivo/subir-captura') {
        const nombre = new URL(req.url ?? '', 'http://x').searchParams.get('nombre') ?? 'imagen'
        const b = await bytes(req)
        const ext = extensionDeImagen(b)
        if (!ext) throw new Error('Sube una imagen PNG, JPG o WEBP.')
        if (b.length > SUBIDA_MAX) throw new Error('La imagen pesa más de 12 MB.')
        if (path === '/api/vivo/subir-avatar') {
          if (encendido) throw new Error('Apaga el LIVE para cambiar de avatar.')
          const carpeta = join(base(), 'personajes')
          mkdirSync(carpeta, { recursive: true })
          const archivo = libre(carpeta, nombre.replace(IMAGEN, ''), ext)
          writeFileSync(join(carpeta, archivo), b)
          config = { ...config, avatar: archivo }
          guardar(ruta, JSON.stringify(config, null, 2) + '\n')
          return json(res, 200, estado())
        }
        const carpeta = carpetaProducto() && join(carpetaProducto()!, 'capturas')
        if (!carpeta) throw new Error('Elige o crea primero el producto.')
        mkdirSync(carpeta, { recursive: true })
        writeFileSync(join(carpeta, libre(carpeta, nombre.replace(IMAGEN, ''), ext)), b)
        return json(res, 200, estado())
      }
      const datos = await cuerpo<Record<string, unknown>>(req)
      if (path === '/api/vivo/producto') {
        const cual = typeof datos.cual === 'string' && datos.cual ? datos.cual : undefined
        if (encendido && (!cual || cual !== config.producto)) throw new Error('Apaga el LIVE para cambiar de producto.')
        const carpeta = guardarProducto(datos, cual)
        config = { ...config, producto: carpeta }
        guardar(ruta, JSON.stringify(config, null, 2) + '\n')
        return json(res, 200, estado())
      }
      if (path === '/api/vivo/animar') {
        await animar()
        return json(res, 200, estado())
      }
      if (path === '/api/vivo/config') return json(res, 200, configurar(datos as Partial<ConfigVivo>))
      if (path === '/api/vivo/encender') return json(res, 200, await encender())
      if (path === '/api/vivo/apagar') return json(res, 200, apagar())
      if (path === '/api/vivo/emision') {
        if (encendido) throw new Error('Apaga el LIVE para cambiar a dónde transmite.')
        const servidor = typeof datos.servidor === 'string' ? datos.servidor.trim() : emision.servidor
        if (servidor && !/^rtmps?:\/\/[\w.-]+(:\d+)?(\/[\w./-]*)?$/.test(servidor)) throw new Error('El servidor empieza con rtmp:// o rtmps://, tal como lo da TikTok.')
        // La clave solo se cambia si viene una: vacía la deja como está; `quitar` la borra.
        const clave = datos.quitar === true ? '' : typeof datos.clave === 'string' && datos.clave.trim() ? datos.clave.trim() : emision.clave
        if (/\s/.test(clave)) throw new Error('La clave de transmisión no lleva espacios: pégala tal como la da TikTok.')
        emision = { servidor, clave }
        guardar(rutaEmision, JSON.stringify(emision, null, 2) + '\n')
        return json(res, 200, estado())
      }
      if (path === '/api/vivo/pantalla') {
        o.abrir?.()
        return json(res, 200, { ok: true })
      }
      // Un regalo de prueba, para ver la reacción sin transmitir: no se suma a lo que llegó del directo.
      if (path === '/api/vivo/regalo-prueba') {
        if (!encendido) throw new Error('Enciende el LIVE primero.')
        const grande = datos.grande === true
        regalos = conRegalo(regalos, { usuario: 'prueba', nombre: grande ? 'León' : 'Rosa', cantidad: grande ? 1 : 5, diamantes: grande ? 29999 : 1 })
        return json(res, 200, estado())
      }
      if (path === '/api/vivo/comentario') {
        if (!encendido) throw new Error('Enciende el LIVE primero.')
        if (!comentar(String(datos.usuario || 'prueba'), String(datos.texto ?? ''))) throw new Error('Ese comentario no entra: está vacío, repetido, trae un enlace, o esa persona ya espera en la fila.')
        return json(res, 200, estado())
      }
    } catch (e) {
      return json(res, 400, { error: e instanceof Error ? e.message : String(e) })
    }
    return false
  }

  return { api, estado, configurar, encender, apagar, comentar, entrar, paso, encendido: () => encendido }
}

/** Un WAV de 16 bits a partir de PCM crudo. */
export function wavDe(pcm: Uint8Array, frecuencia: number, canales = 1): Uint8Array {
  const cab = Buffer.alloc(44)
  cab.write('RIFF', 0)
  cab.writeUInt32LE(36 + pcm.length, 4)
  cab.write('WAVEfmt ', 8)
  cab.writeUInt32LE(16, 16)
  cab.writeUInt16LE(1, 20)
  cab.writeUInt16LE(canales, 22)
  cab.writeUInt32LE(frecuencia, 24)
  cab.writeUInt32LE(frecuencia * canales * 2, 28)
  cab.writeUInt16LE(canales * 2, 32)
  cab.writeUInt16LE(16, 34)
  cab.write('data', 36)
  cab.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([cab, pcm])
}
