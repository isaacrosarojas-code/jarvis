import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, extname, join } from 'node:path'
import { conComentario, CONFIG_VIVO, ENTRE_SALUDOS, ESQUEMA_VIVO, instruccionVivo, limpiarComentario, nombreDicho, relleno, respuestaDe, SALUDA_A, saludo, SILENCIO, type ComentarioVivo, type ConfigVivo, type EstadoVivo, type ProductoVivo, type RespuestaVivo } from '../shared/vivo.ts'
import { guardar } from './disco.ts'
import { cuerpo, json } from './http.ts'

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
  /**
   * Transmite de fondo a `destino` (`rtmp://servidor/clave`), sin ventana ni sonido; devuelve cómo parar
   * (`server/vivo-emisor.ts`). Sin él, solo hay pantalla para LIVE Studio.
   */
  emitir?(destino: string, alCaer: (por: string) => void): Promise<() => Promise<void>>
  ahora?: () => number
}

export interface LectorVivo {
  comentario(usuario: string, texto: string): void
  entra(usuario: string): void
  alAire(si: boolean): void
  falla(por: string): void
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
      animado: !!clip('quieta') && !!clip('habla'),
      emision: { servidor: emision.servidor, conClave: !!emision.clave, emitiendo: !!pararEmision, ...(fallaEmision ? { falla: fallaEmision } : {}) },
      ...(falla ? { falla } : {}),
      productos: productos(),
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
      if (c) {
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
    ultimoSaludo = 0
    // Empieza presentándose.
    calladoDesde = ahora() - SILENCIO * 1000
    hablaHasta = 0
    if (config.cuenta && o.leer) {
      try {
        parar = await o.leer(config.cuenta, {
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
          falla: (por) => {
            falla = por
            parar = undefined
            alAire = undefined
          }
        })
      } catch (e) {
        falla = `No pude leer el chat de @${config.cuenta}: ${e instanceof Error ? e.message : e}. Puedes seguir con comentarios de prueba.`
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
          // Con clips, la imagen de la que salen: así no salta al pasar de la imagen al clip.
          const base = carpetaClips() && join(carpetaClips()!, 'base.jpg')
          return imagen(res, base && existsSync(base) ? base : o.card() && config.avatar ? join(o.card()!, 'personajes', basename(config.avatar)) : undefined)
        }
        const pedido = /^\/api\/vivo\/clip\/(quieta|habla)$/.exec(path)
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
      const datos = await cuerpo<Record<string, unknown>>(req)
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
