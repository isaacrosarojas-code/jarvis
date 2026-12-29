import { createHash, randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { open, readFile, readdir, rm } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { moverProyectos } from '../borrar-hilo.ts'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { McpStdioServerConfig } from '@anthropic-ai/claude-agent-sdk'
import type { Browser } from 'playwright-core'
import { A_LA_VEZ, type Aparte, aparteDe, AVISO_FRENADA, CALMA, clipsDeGemini, type Descanso, descansoGemini, descansoNuevo, descansoVids, elegirCuenta, espacioEntrePedidos, FORMATOS_IMAGEN, FORMATOS_VIDEO, INGREDIENTES_VIDS, type Motivo, MODELOS_IMAGEN, MODELOS_VIDEO, motivoDeAviso, motivoDeGemini, motivoDeVids, esOmni, PAUSA_CUENTA, puede, REFERENCIAS_GEMINI, RESOLUCIONES_OMNI, type Saldo, SEGUNDOS_VIDS, tipoDeArchivo, TOPE_CREDITOS, type UsoGemini, VIDEO_MAS_BARATO } from '../../shared/flow.ts'
import type { EstadoFlow, GastoFlow, GeminiDeCuenta, SaldoFlow, TrabajoFlow } from '../../shared/types.ts'
import { VENTA } from '../../shared/venta.ts'
import { AJUSTES_EDICION_IMAGEN, areaDeContorno, ESTILOS_IMAGEN, HERRAMIENTAS_IMAGEN, LIMITE_MARCAS, LIMITE_PUNTOS_MARCA, MODELO_RECORTE, MODELO_SUBIDA, PEDIDO_RECORTE, type EstiloImagen, type ImagenEstudio, type MarcaImagen, type PasoImagen } from '../../shared/estilos-imagen.ts'
import { guardar } from '../disco.ts'
import { cuerpo, json } from '../http.ts'
import { type CuentaFlow, cuentasFlow, nombreNavegador } from './cuentas.ts'
import { bajarHechos, generarEnFlow, leerSaldo, paginaFlow, ponerAportar, Rechazado, saldoEnFlow, SinConexion, SinEmpezar, URL_FLOW } from './pagina.ts'
import type { PromptPreparado, registroDeImagen } from './hilo-imagen.ts'
import { type AMedias, generarEnGemini, mirarGemini, paginaGemini, Tarda } from './gemini.ts'
import { generarEnVids, paginaVids } from './vids.ts'

/**
 * Las imágenes (Nano Banana) y los videos (Veo) de Google Flow, en las cuentas de Google del usuario, como los generaría
 * él a mano: Flow no tiene API. Los agentes los piden con el MCP `flow` (`mcp.mjs`), que habla con la API de aquí.
 *
 * Genera con la cuenta de la voz (`server/voz/`, en su Edge y en su turno) y con las que se agreguen en Opciones
 * (`cuentas.ts`, cada una en su Edge), hasta `A_LA_VEZ` a la vez. Cada pedido va a la cuenta libre que lleva más sin
 * generar (`elegirCuenta`), para gastar parejo. Si Flow no lo empieza (sin créditos, frenada, sin sesión) no gastó: la
 * cuenta descansa (`descansos`) y el pedido pasa a otra que no lo haya probado. Si ninguna puede, falla diciendo cuándo
 * vuelven. La sesión de Google no la tiene ningún agente. Lo generado queda en un proyecto de Flow para JARVIS
 * (`proyectos`, uno por cuenta), y lo que dura cada pedido está en `pagina.ts`.
 *
 * Si Flow lo empieza y lo rechaza en su tarjeta por «actividad inusual», la cuenta descansa igual. El pedido pasa a otra
 * solo si se comprobó que no gastó (`Rechazado`); si gastó o no se supo, falla diciéndolo. Los pedidos van con ritmo
 * (`espacioEntrePedidos`, `PAUSA_CUENTA`), y tras una frenada, de uno en uno durante `CALMA`: todas las cuentas salen de
 * la misma conexión, y Google las ve juntas.
 *
 * Si la conexión no da antes de pedir nada (una subida que no entra, una página que no carga: `SinConexion`), no gastó y
 * la cuenta no tiene la culpa: el pedido vuelve al frente de la fila y se reintenta solo, cada vez más espaciado
 * (`ESPERAS_RED`). Con dos fallos de red seguidos la fila va de uno en uno —hasta que uno salga bien o pase un rato sin más
 * fallos (`CALMA_RED`)—, para no saturar la conexión. El agente solo espera; se le avisa cuándo será el siguiente intento
 * (`TrabajoFlow.aviso`).
 *
 * Gasta los créditos del usuario, y por eso: cada pedido lee el costo antes de generar y no pasa de `tope`; si no cambió
 * nada desde el último archivo de esa ruta (`.huella`), no pide nada, y uno igual que ya está en fila no se repite.
 *
 * Lo que le queda a cada cuenta (`saldos`) se lee del menú de su cuenta en Flow tras cada video, y de todas al pedirlo
 * (`/api/flow/saldos`, desde Opciones). Con menos de lo que cuesta el video más barato, la cuenta descansa hasta que se
 * renueve. Lo gastado en videos se apunta por día y por cuenta (`uso`), para verlo en Opciones.
 *
 * `aportar` es «Ayudar a mejorar Flow»: que Google use lo generado para sus productos. Sale apagado aunque en Flow venga
 * encendido, y cada quien lo cambia en Opciones. Se pone en cada cuenta antes de su primer pedido; si no se puede, no se
 * genera.
 *
 * Google Vids (`vids.ts`, `MODELO_VIDS`) es un modelo más de video, en la misma fila y con las mismas cuentas: no gasta
 * créditos de Flow sino el cupo de Vids de cada cuenta, que va aparte. Por eso su descanso también (`descansosVids`): una
 * cuenta sin cupo de Vids sigue haciendo videos en Flow, y al revés. Vids no dice cuánto le queda a una cuenta.
 *
 * Google Gemini (`gemini.ts`, `MODELO_GEMINI`) es otro igual: «Crear vídeo» de su página, con el uso de Gemini de cada
 * cuenta y su descanso (`descansosGemini`). Este sí dice lo que lleva usado, y se apunta (`gemini`) antes y después de
 * cada video; de las cuentas sin leer hoy lo lee `saberGemini`, que el piloto llama antes de decidir si empieza.
 *
 * Un pedido con `espera` no falla cuando a todas las cuentas se les acabó el uso: se queda en la fila hasta que a una le
 * vuelva, y sobrevive a un reinicio. Así una serie de 28 clips sale en dos o tres tandas de Gemini sin nadie delante.
 *
 * `derechos` es la fecha en que el usuario confirmó que tiene los derechos de las imágenes que manda (referencias y
 * fotogramas) y que cumple la política de Google. Al subir una imagen, Flow pide aceptar eso mismo, y solo con esta
 * confirmación JARVIS acepta por él (`subir` en `pagina.ts`): sin ella, un pedido con imágenes no se hace.
 *
 * El estudio de Imágenes (`/api/flow/estudio`, `web/src/EstudioImagenes.tsx`): cada quien pide una imagen sin agente, con un
 * estilo (`shared/estilos-imagen.ts`), un modelo de Flow (por la misma fila y las mismas cuentas de aquí), ChatGPT
 * (`imagen-codex.ts`) o el recorte local que quita el fondo (`recorte.ts`). Editar una de la galería la manda como
 * referencia, con las zonas que marcaste (cambiar, quitar, conservar) y los ajustes de un clic (`AJUSTES_EDICION_IMAGEN`)
 * dichos en el pedido; también una imagen tuya, subida con `/api/flow/estudio/subir`. Con un modelo de «Prompt», un
 * agente escribe antes el pedido (`preparar`) y el estudio lo guarda como un chat de la imagen (`hilo-imagen.ts`). Todo
 * queda en `data/imagenes`: la imagen, su `.huella` y sus datos en un `.json`. Hasta `LIMITE_ESTUDIO` pedidos a la vez.
 */

type Trabajo = TrabajoFlow & {
  estudio?: EncargoImagen
  prompt: string
  salida: string
  huella: string
  tope: number
  formato: string
  referencias: string[]
  cuadros: string[]
  /** Las cuentas donde Flow no lo empezó, y lo último que dijo. */
  probadas: string[]
  ultimo?: string
  /** Las veces que no salió por la conexión, y desde cuándo puede volver a probar. */
  fallosDeRed?: number
  desde?: number
  /** Las veces que Gemini tardó de más y se dejó para recogerlo luego. */
  vueltas?: number
  /** Si no hay uso, no falla: espera en la fila a que vuelva, aunque se cierre JARVIS (`en-espera.json`). */
  espera?: boolean
}
interface Ajustes {
  calmaHasta?: number
  aportar?: boolean
  derechos?: string
  proyectos?: Record<string, string>
  descansos?: Record<string, Descanso>
  /** Los de Google Vids, que tiene su propio cupo, y su archivo para JARVIS en cada cuenta. */
  descansosVids?: Record<string, Descanso>
  proyectosVids?: Record<string, string>
  /** Los de Google Gemini, y lo último que se leyó de su uso en cada cuenta. */
  descansosGemini?: Record<string, Descanso>
  gemini?: Record<string, GeminiDeCuenta>
  /** Los clips que Gemini dejó a medias (`AMedias`), por cuenta y clip: su conversación y cuándo. */
  geminiAMedias?: Record<string, { url: string; t: number }>
  saldos?: Record<string, SaldoFlow>
  /** Por día (AAAA-MM-DD, del equipo) y por cuenta, los videos hechos y sus créditos. */
  uso?: Record<string, Record<string, GastoFlow>>
}
/** Lo que Flow toma de la voz (`voz()`): su cuenta de Google y su Edge. */
export interface Google {
  cuenta(): string | null
  enEdge<T>(fn: (b: Browser) => Promise<T>): Promise<T>
  abrirEnEdge(url: string): Promise<void>
}

const ESPERA_MAXIMA = 50_000
/** Lo que espera un pedido antes de reintentar tras cada fallo de la conexión. Tras el último, falla. */
const ESPERAS_RED = [30_000, 60_000, 120_000, 240_000]
/** Tras 2 fallos de red seguidos la fila va de uno en uno; vuelve a la normalidad si pasa este rato sin más fallos. */
const CALMA_RED = 120_000
const SIN_CUENTA =
  'No hay cuenta de Google conectada: que el usuario conecte una en Opciones → Voz e imágenes → Google AI Studio o agregue una en Opciones → Voz e imágenes → Google Flow y Gemini. En cuanto la conecte, vuelve a pedirlo en este mismo hilo: JARVIS la toma al momento, sin abrir otro chat.'
/** Mientras se agrega una cuenta en Opciones → Voz e imágenes → Google Flow y Gemini: cuenta al cerrar la ventana del navegador donde se entró. */
const AGREGANDO =
  'El usuario está agregando una cuenta de Google en Opciones → Voz e imágenes → Google Flow y Gemini: cuenta en cuanto cierre la ventana del navegador donde entró (ya dentro de Flow). Pídele que la cierre y vuelve a pedirlo en este mismo hilo.'
const SIN_DERECHOS = 'Para mandar imágenes a Flow (referencias o fotogramas), el usuario debe confirmar que tiene sus derechos, en Opciones → Voz e imágenes → Google Flow y Gemini. No se generó nada.'
const IMAGEN = /\.(png|jpe?g|webp)$/i
const POR_QUE: Record<Motivo, string> = { creditos: 'sin créditos de video', frenada: 'Flow la frenó por pedir mucho', sesion: 'perdió la sesión' }
const hora = (ms: number) => new Date(ms).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
const dia = (ms: number) => new Date(ms).toLocaleDateString('sv')
/** Los días de `uso` que se guardan. */
const DIAS_DE_USO = 62
const sumar = (a: GastoFlow, b: GastoFlow): GastoFlow => ({ videos: a.videos + b.videos, creditos: a.creditos + b.creditos })
const NADA: GastoFlow = { videos: 0, creditos: 0 }

interface MotoresEstudio {
  preparar(modelo: string, prompt: string, formato: string, carpeta: string): Promise<PromptPreparado>
  chatgpt(prompt: string, formato: string, carpeta: string, referencia?: string): Promise<Uint8Array>
  quitarFondo?(referencia: string, marcas: MarcaImagen[]): Promise<Uint8Array>
  registrar?: ReturnType<typeof registroDeImagen>
}
type EncargoImagen = ImagenEstudio & { estado: 'en-fila' | 'preparando' | 'generando' | 'error'; error?: string; paso?: PasoImagen }
const LIMITE_ESTUDIO = 6
const ID_IMAGEN = /^\d{13}-[a-f0-9]{12}$/
const MAX_SUBIDA = 25 * 1024 * 1024

/** El ancho y el alto de un PNG o de un JPEG, leídos de sus cabeceras (sin decodificarlo). */
function tamanoDeImagen(b: Uint8Array): { ancho: number; alto: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (b[0] === 0x89) return b.length >= 24 ? { ancho: v.getUint32(16), alto: v.getUint32(20) } : null
  let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null
    const marca = b[i + 1]!
    if (marca === 0xff) { i++; continue }
    // Marcas sin longitud: SOI, EOI, RSTn y TEM.
    if (marca === 0x01 || marca === 0xd8 || marca === 0xd9 || (marca >= 0xd0 && marca <= 0xd7)) { i += 2; continue }
    // SOF0 a SOF15, sin DHT (c4), JPG (c8) ni DAC (cc): ahí van el alto y el ancho.
    if (marca >= 0xc0 && marca <= 0xcf && marca !== 0xc4 && marca !== 0xc8 && marca !== 0xcc)
      return { alto: v.getUint16(i + 5), ancho: v.getUint16(i + 7) }
    i += 2 + v.getUint16(i + 2)
  }
  return null
}

/** El formato de la galería (`FORMATOS_IMAGEN`) cuya proporción se parece más a la de la imagen subida. */
function formatoMasCercano({ ancho, alto }: { ancho: number; alto: number }): string {
  const proporcion = Math.log(ancho / alto)
  return Object.keys(FORMATOS_IMAGEN).reduce((mejor, f) => {
      const [w, h] = f.split(':').map(Number) as [number, number]
      const distancia = Math.abs(proporcion - Math.log(w / h))
      return distancia < mejor.distancia ? { f, distancia } : mejor
    }, { f: '1:1', distancia: Infinity }).f
}
function marcaValida(m: MarcaImagen | null) {
  return !!m && [m.x, m.y, m.ancho, m.alto].every((n) => Number.isFinite(n) && n >= 0 && n <= 100)
    && m.ancho > 0 && m.alto > 0 && m.x + m.ancho <= 100.001 && m.y + m.alto <= 100.001
    && (m.herramienta === undefined || (typeof m.herramienta === 'string' && Object.hasOwn(HERRAMIENTAS_IMAGEN, m.herramienta)))
    && (m.contorno === undefined || (Array.isArray(m.contorno) && m.contorno.length >= 3 && m.contorno.length <= LIMITE_PUNTOS_MARCA
      && m.contorno.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)
        && p.x >= m.x && p.x <= Math.min(100, m.x + m.ancho + .001)
        && p.y >= m.y && p.y <= Math.min(100, m.y + m.alto + .001))
      && areaDeContorno(m.contorno) >= .5))
}

function describirMarca(m: MarcaImagen, i: number): string {
  const instruccion = m.herramienta ? HERRAMIENTAS_IMAGEN[m.herramienta].instruccion : ''
  const zona = m.contorno
    ? `Contorno cerrado, pares (x,y) en % desde la esquina superior izquierda: ${m.contorno.map(({ x, y }) => `(${x},${y})`).join(' ')}. Solo el interior delimitado por este contorno pertenece a la zona.`
    : `x=${m.x}%, y=${m.y}%, ancho=${m.ancho}%, alto=${m.alto}% desde la esquina superior izquierda.`
  return `Zona ${i + 1}: ${zona} ${instruccion}`.trimEnd()
}

/** Lo de fuera que usa la fila: la página de Flow y las cuentas agregadas. Las pruebas ponen lo suyo (`flow-red.test.ts`). */
const EN_FLOW = { cuentasFlow, generarEnFlow, generarEnGemini, leerSaldo, mirarGemini, paginaFlow, paginaGemini, ponerAportar, saldoEnFlow }
export type EnFlow = typeof EN_FLOW

export function flow(app: string, google: Google, motores?: MotoresEstudio, deFuera: Partial<EnFlow> = {}) {
  // Con los nombres de lo importado, para que lo demás no cambie.
  const { cuentasFlow, generarEnFlow, generarEnGemini, leerSaldo, mirarGemini, paginaFlow, paginaGemini, ponerAportar, saldoEnFlow } = { ...EN_FLOW, ...deFuera }
  const carpeta = join(app, 'data', 'flow')
  const estudio = join(app, 'data', 'imagenes')
  const metadatosEstudio = new Map<string, ImagenEstudio>()
  async function leerImagenEstudio(nombre: string) {
    const cache = metadatosEstudio.get(nombre)
    if (cache) return cache
    try {
      const datos = JSON.parse(await readFile(join(estudio, nombre), 'utf8')) as ImagenEstudio
      metadatosEstudio.set(nombre, datos)
      if (metadatosEstudio.size > 120) metadatosEstudio.delete(metadatosEstudio.keys().next().value!)
      return datos
    } catch { return null }
  }
  function guardarMetadatos({ estado, error, paso, ...imagen }: EncargoImagen) {
    const nombre = `${imagen.id}.json`
    guardar(join(estudio, nombre), JSON.stringify(imagen))
    metadatosEstudio.delete(nombre)
  }

  async function imagenDePartida(actual: ImagenEstudio): Promise<ImagenEstudio> {
    let base = actual
    const visitadas = new Set<string>()
    while (base.origen) {
      visitadas.add(base.id)
      const id = base.raiz ?? base.origen
      if (!ID_IMAGEN.test(id) || visitadas.has(id)) break
      const anterior = await leerImagenEstudio(`${id}.json`)
      if (!anterior) return base.raiz ? { ...base, id } : base
      base = anterior
    }
    return base
  }
  const encargos = new Map<string, EncargoImagen>()
  let procesandoEstudio = false
  const estudioOcupado = () => procesandoEstudio || [...encargos.values()].some((p) => p.estado === 'en-fila')
  const descargas = join(carpeta, 'descargas')
  const archivoAjustes = join(carpeta, 'ajustes.json')
  let ajustes: Ajustes = {}
  try {
    ajustes = JSON.parse(readFileSync(archivoAjustes, 'utf8'))
  } catch {
    // Aún no se usó.
  }
  const archivoEspera = join(carpeta, 'en-espera.json')
  const guardarAjustes = () => (mkdirSync(carpeta, { recursive: true }), guardar(archivoAjustes, JSON.stringify(ajustes, null, 1)))
  const otras = cuentasFlow(carpeta)
  const sinCuenta = () => (otras.agregando() ? AGREGANDO : SIN_CUENTA)

  /** Todas las cuentas con que genera: primero la de la voz. */
  function cuentas(): CuentaFlow[] {
    const voz = google.cuenta()
    const suya: CuentaFlow[] = voz ? [{ correo: voz, deLaVoz: true, enEdge: google.enEdge, abrir: google.abrirEnEdge }] : []
    return [...suya, ...otras.lista().filter((c) => c.correo !== voz)]
  }

  const trabajos = new Map<string, Trabajo>()
  const fila: Trabajo[] = []
  /** Las cuentas que están generando, cuándo empezó cada una su último pedido y cuándo acabó. */
  const ocupadas = new Set<string>()
  const usada = new Map<string, number>()
  const acabo = new Map<string, number>()
  /** Las cuentas donde ya se puso `aportar` desde que arrancó el servidor, con su valor. */
  const aplicado = new Map<string, boolean>()
  /** Cuándo puede empezar el siguiente pedido, y hasta cuándo se va con calma tras una frenada. */
  let siguiente = 0
  let calmaHasta = ajustes.calmaHasta ?? 0
  /** Los fallos de red seguidos (de cualquier pedido) y cuándo fue el último: con dos recientes, la fila va de uno en uno. */
  let fallosDeRed = 0
  let ultimoFalloRed = 0
  let despertar: NodeJS.Timeout | undefined

  const descansosDe = (aparte: Aparte) => (aparte === 'vids' ? ajustes.descansosVids : ajustes.descansosGemini)

  // Una cuenta que acaba de generar cuenta como ocupada durante su pausa. Para Vids y Gemini cuenta su propio descanso, y
  // de los de Flow, el de la sesión y el de una frenada (Google ve las páginas juntas), no el de sus créditos.
  const usos = (ahora: number, aparte?: Aparte) =>
    cuentas().map((c) => {
      const flow = ajustes.descansos?.[c.correo]
      const deFlow = aparte && flow?.motivo === 'creditos' ? undefined : flow
      const d = [deFlow, aparte ? descansosDe(aparte)?.[c.correo] : undefined].filter((x): x is Descanso => !!x && x.hasta > ahora).sort((a, b) => b.hasta - a.hasta)[0]
      const ocupada = ocupadas.has(c.correo) || (acabo.get(c.correo) ?? 0) + PAUSA_CUENTA > ahora
      return { correo: c.correo, ocupada, usada: usada.get(c.correo) ?? 0, descansa: d && d.hasta > ahora ? d : undefined }
    })

  /** Sin créditos, descansa hasta que se renueven, si se sabe cuándo. Una frenada calma a todas: Google las ve juntas. */
  function descansar(correo: string, motivo: Motivo) {
    const ahora = Date.now()
    ajustes.descansos = { ...ajustes.descansos, [correo]: descansoNuevo(motivo, ahora, ajustes.descansos?.[correo], ajustes.saldos?.[correo]?.renueva) }
    if (motivo === 'frenada') ajustes.calmaHasta = calmaHasta = ahora + CALMA
    guardarAjustes()
  }

  /** Descansa solo de Vids. Su frenada no calma a Flow: es un límite de un minuto, no «actividad inusual». */
  function descansarVids(correo: string, motivo: Motivo) {
    if (motivo === 'sesion') return descansar(correo, motivo)
    ajustes.descansosVids = { ...ajustes.descansosVids, [correo]: descansoVids(motivo, Date.now()) }
    guardarAjustes()
  }

  /** Descansa solo de Gemini, hasta cuando su página dijo que vuelve lo que se acabó. */
  function descansarGemini(correo: string, motivo: Motivo) {
    if (motivo === 'sesion') return descansar(correo, motivo)
    // Una que nunca hizo un video y no enseña «Crear vídeo» no es que esté lleno: no lo tiene.
    if (motivo === 'frenada' && ajustes.gemini?.[correo]?.video === false) motivo = 'creditos'
    ajustes.descansosGemini = { ...ajustes.descansosGemini, [correo]: descansoGemini(motivo, Date.now(), ajustes.gemini?.[correo]) }
    guardarAjustes()
  }

  /** Los clips que esta cuenta tiene pedidos en Gemini y no se han recogido. Pasado un día, se olvidan. */
  const aMediasDe = (correo: string): AMedias => {
    const vivos = () => Object.fromEntries(Object.entries(ajustes.geminiAMedias ?? {}).filter(([, x]) => Date.now() - x.t < 86_400_000))
    return {
      leer: (clave) => vivos()[`${correo}|${clave}`]?.url,
      poner(clave, url) {
        const { [`${correo}|${clave}`]: _, ...resto } = vivos()
        ajustes.geminiAMedias = url ? { ...resto, [`${correo}|${clave}`]: { url, t: Date.now() } } : resto
        guardarAjustes()
      }
    }
  }

  /** Lo que se leyó de su uso en Gemini. Lo medido por clip se recuerda, y si ya le alcanza para uno, deja de descansar. */
  function apuntarGemini(correo: string, u: UsoGemini) {
    const ahora = Date.now()
    const antes = ajustes.gemini?.[correo]
    // Lo que subió desde la lectura de antes, en las mismas horas, es lo que gastó el último clip: al bajarlo, su página
    // muchas veces todavía dice lo de antes.
    const subio = antes && u.vuelve === antes.vuelve ? u.usado - antes.usado : 0
    // Una cuenta que ya hizo videos los sigue haciendo: si un día no se ve «Crear vídeo» es que la página no cargó bien (sin
    // internet, un menú lento). El 28 dic una Pro con todo su uso libre se quedó un día entero sin usar por eso.
    const tropiezo = u.video === false && !!(antes?.video || antes?.porClip)
    const nuevo: GeminiDeCuenta = { ...u, video: tropiezo ? true : (u.video ?? antes?.video), porClip: u.porClip ?? (subio >= 3 && subio <= 40 ? subio : antes?.porClip), leido: ahora }
    ajustes.gemini = { ...ajustes.gemini, [correo]: nuevo }
    if (!clipsDeGemini(nuevo, ahora)) return descansarGemini(correo, 'creditos')
    if (tropiezo) return descansarGemini(correo, 'frenada')
    if (ajustes.descansosGemini?.[correo]?.motivo === 'creditos') {
      const { [correo]: _, ...resto } = ajustes.descansosGemini
      ajustes.descansosGemini = resto
    }
    guardarAjustes()
  }

  /** Lo que se leyó que le queda: sin para un video, descansa; con, deja de descansar por créditos. */
  function apuntarSaldo(correo: string, s: Saldo | null) {
    if (!s) return
    // Leer el saldo confirma acceso real a Flow; no levanta un bloqueo temporal de Google.
    if (ajustes.descansos?.[correo]?.motivo === 'sesion') {
      const { [correo]: _, ...resto } = ajustes.descansos
      ajustes.descansos = resto
    }
    const maximo = Math.max(ajustes.saldos?.[correo]?.maximo ?? 0, s.creditos)
    ajustes.saldos = { ...ajustes.saldos, [correo]: { ...s, leido: Date.now(), maximo } }
    if (s.creditos < VIDEO_MAS_BARATO) return descansar(correo, 'creditos')
    if (ajustes.descansos?.[correo]?.motivo === 'creditos') {
      const { [correo]: _, ...resto } = ajustes.descansos
      ajustes.descansos = resto
    }
    guardarAjustes()
  }

  /** `videos`: 0 si Flow lo rechazó y aun así cobró. */
  function apuntarUso(correo: string, creditos: number, videos = 1) {
    const hoy = dia(Date.now())
    const desde = dia(Date.now() - DIAS_DE_USO * 86_400_000)
    const uso = Object.fromEntries(Object.entries(ajustes.uso ?? {}).filter(([d]) => d >= desde))
    uso[hoy] = { ...uso[hoy], [correo]: sumar(uso[hoy]?.[correo] ?? NADA, { videos, creditos }) }
    ajustes.uso = uso
    guardarAjustes()
  }

  /** Lo que queda entre las cuentas cuyo saldo sigue valiendo: leído, y sin renovarse desde entonces. */
  const quedan = (ahora: number) =>
    cuentas().reduce((n, c) => {
      const s = ajustes.saldos?.[c.correo]
      return s && !(s.renueva && s.renueva <= ahora) ? n + s.creditos : n
    }, 0)

  /** Los pedidos con `espera` que faltan, a su archivo: si JARVIS se cierra, siguen al abrirlo. */
  const guardarEspera = () => {
    const faltan = [...trabajos.values()].filter((t) => t.espera && (t.estado === 'en-fila' || t.estado === 'generando'))
    if (faltan.length || existsSync(archivoEspera)) (mkdirSync(carpeta, { recursive: true }), guardar(archivoEspera, JSON.stringify(faltan)))
  }

  /** Cuándo le vuelve el uso a la primera cuenta que descansa, si alguna va a poder con `t` sin que el usuario haga nada. */
  function cuandoVuelve(t: Trabajo): number | undefined {
    const ahora = Date.now()
    const gemini = aparteDe(t.modelo) === 'gemini'
    const hasta = usos(ahora, aparteDe(t.modelo)).flatMap((c) => (c.descansa && c.descansa.motivo !== 'sesion' && !(gemini && ajustes.gemini?.[c.correo]?.video === false) ? [c.descansa.hasta] : []))
    return hasta.length ? Math.min(...hasta) : undefined
  }

  /** Por qué ninguna cuenta puede con `t` ahora, dicho para el agente. */
  function porQueNinguna(t: Trabajo): string {
    const ahora = Date.now()
    const aparte = aparteDe(t.modelo)
    const vids = aparte === 'vids'
    const gemini = aparte === 'gemini'
    const descansan = usos(ahora, aparte).filter((c) => !puede(c, t.tipo, ahora) && c.descansa)
    const vuelve = Math.min(...descansan.map((c) => c.descansa!.hasta))
    const motivo = (m: Motivo) => (vids && m === 'creditos' ? 'sin cupo de Google Vids este mes' : vids && m === 'frenada' ? 'Google Vids pidió esperar' : gemini && m === 'creditos' ? 'sin uso de Gemini por ahora' : gemini && m === 'frenada' ? 'Gemini está lleno en este momento' : POR_QUE[m])
    const cuales = descansan.map((c) => `${c.correo} (${motivo(c.descansa!.motivo)})`).join(', ')
    const antes = t.ultimo ? `${t.ultimo} ` : ''
    // El cupo de Vids vuelve el día 1: más allá de hoy, con su fecha.
    const cuando = vuelve - ahora > 20 * 60 * 60_000 ? `el ${new Date(vuelve).toLocaleString('es-MX', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}` : `las ${hora(vuelve)}`
    return `${antes}Ninguna cuenta de Google puede generarlo ahora${cuales ? `: ${cuales}` : ''}.${descansan.length ? ` Vuelven a probar desde ${cuando}.` : ''} No se gastó nada. Para tener más, el usuario puede agregar cuentas en Opciones → Voz e imágenes → Google Flow y Gemini.`
  }

  async function generar(t: Trabajo, c: CuentaFlow) {
    t.estado = 'generando'
    t.cuenta = c.correo
    const bajada = join(descargas, t.id)
    const aparte = aparteDe(t.modelo)
    const vids = aparte === 'vids'
    /** Lo que se bajó de Vids o de Gemini, a su sitio: no gastó créditos de Flow. */
    const dejar = (archivo: string) => {
      mkdirSync(dirname(t.salida), { recursive: true })
      copyFileSync(archivo, t.salida)
      guardar(`${t.salida}.huella`, t.huella)
      t.creditos = 0
      apuntarUso(c.correo, 0)
      t.archivo = t.salida
      t.estado = 'lista'
    }
    try {
      await c.enEdge(async (b) => {
        const page = await (aparte === 'gemini' ? paginaGemini(b) : vids ? paginaVids(b) : paginaFlow(b))
        try {
          if ((t.referencias.length || t.cuadros.length) && !ajustes.derechos) throw new Error(SIN_DERECHOS)
          if (aparte === 'gemini') {
            const pedido = { prompt: t.prompt, formato: t.formato, primerCuadro: t.cuadros[0], referencias: t.referencias }
            return dejar((await generarEnGemini(page, pedido, bajada, (u) => apuntarGemini(c.correo, u), aMediasDe(c.correo))).archivo)
          }
          if (vids) {
            const pedido = { prompt: t.prompt, formato: t.formato, segundos: t.segundos ?? SEGUNDOS_VIDS.porDefecto, referencias: t.referencias }
            const hecho = await generarEnVids(page, ajustes.proyectosVids?.[c.correo], pedido, bajada, (archivo) => {
              if (ajustes.proyectosVids?.[c.correo] === archivo) return
              ajustes.proyectosVids = { ...ajustes.proyectosVids, [c.correo]: archivo }
              guardarAjustes()
            })
            return dejar(hecho.archivo)
          }
          const aportar = ajustes.aportar === true
          if (aplicado.get(c.correo) !== aportar) {
            await ponerAportar(page, aportar)
            aplicado.set(c.correo, aportar)
          }
          const pedido = { tipo: t.tipo, prompt: t.prompt, formato: t.formato, modelo: t.modelo, resolucion: t.resolucion, tope: t.tope, referencias: t.referencias, cuadros: t.cuadros }
          const hecho = await generarEnFlow(b, page, ajustes.proyectos?.[c.correo], pedido, bajada, (proyecto) => {
            if (ajustes.proyectos?.[c.correo] === proyecto) return
            ajustes.proyectos = { ...ajustes.proyectos, [c.correo]: proyecto }
            guardarAjustes()
          }, (paso) => {
            if (t.estudio) t.estudio.paso = paso
          })
          if (t.estudio) t.estudio.paso = 'guardar'
          if (tipoDeArchivo(readFileSync(hecho.archivo)) !== t.tipo) throw new Error('Lo que bajó de Flow no es lo pedido (¿se fue la sesión?).')
          mkdirSync(dirname(t.salida), { recursive: true })
          copyFileSync(hecho.archivo, t.salida)
          guardar(`${t.salida}.huella`, t.huella)
          t.creditos = hecho.creditos
          if (t.tipo === 'video') {
            apuntarUso(c.correo, hecho.creditos)
            // En la misma página y antes de darlo por hecho: así el agente sabe cuánto queda.
            apuntarSaldo(c.correo, await leerSaldo(page).catch(() => null))
            t.quedan = quedan(Date.now())
          }
          t.archivo = t.salida
          t.aviso = undefined
          t.estado = 'lista'
          fallosDeRed = 0
        } catch (e) {
          await page.screenshot({ path: join(carpeta, 'error.png') }).catch(() => {})
          // Cómo estaba hecha la página, para arreglarlo si Google la cambió. Se queda en esta computadora.
          await (async () => writeFileSync(join(carpeta, 'error.html'), await page.content()))().catch(() => {})
          throw e
        } finally {
          await page.close().catch(() => {})
        }
      })
    } catch (e) {
      if (e instanceof SinConexion) return reintentarPorRed(t, e)
      if (aparte) return fallaAparte(t, c, e, aparte)
      const frenada = e instanceof Rechazado && AVISO_FRENADA.test(e.aviso)
      if (e instanceof Rechazado) {
        if (e.saldo) apuntarSaldo(c.correo, e.saldo)
        if (e.gasto) apuntarUso(c.correo, e.gasto, 0)
        if (frenada) descansar(c.correo, 'frenada')
      }
      const motivo = e instanceof SinEmpezar ? e.sesion ? 'sesion' : motivoDeAviso(e.aviso, t.tipo) : undefined
      if (motivo) descansar(c.correo, motivo)
      if (t.estudio && (frenada || motivo === 'frenada')) {
        t.estado = 'error'
        t.error = `Google Flow limitó temporalmente la generación. Vuelve a probar después de las ${hora(ajustes.descansos?.[c.correo]?.hasta ?? Date.now() + CALMA)} o elige ChatGPT.`
      } else if (e instanceof SinEmpezar || (frenada && e.gasto === 0)) {
        // No gastó: el pedido vuelve al frente de la fila, para otra cuenta.
        t.probadas.push(c.correo)
        t.ultimo = `${c.correo}: ${mensaje(e)}`
        t.estado = 'en-fila'
        if (t.estudio) t.estudio.paso = 'turno'
        t.cuenta = undefined
        fila.unshift(t)
      } else {
        t.estado = 'error'
        t.error = e instanceof Rechazado ? `${mensaje(e)} ${cuantoGasto(e, frenada)}` : mensaje(e)
      }
    } finally {
      acabo.set(c.correo, Date.now())
      rmSync(bajada, { recursive: true, force: true })
    }
  }

  /**
   * La conexión no dio y no se gastó nada: el pedido vuelve al frente de la fila para dentro de un rato (`ESPERAS_RED`, cada
   * vez más), en la cuenta que esté libre entonces: la que falló no descansa, porque la culpa fue de la red. Tras los
   * intentos de la lista, se rinde. No se pide de nuevo: se le avisa al agente.
   */
  function reintentarPorRed(t: Trabajo, e: SinConexion) {
    const ahora = Date.now()
    // Decaimiento: un fallo de hace rato no suma, para no dejar la fila frenada después de que la conexión se recuperó.
    if (ahora - ultimoFalloRed > CALMA_RED) fallosDeRed = 0
    fallosDeRed++
    ultimoFalloRed = ahora
    const n = (t.fallosDeRed = (t.fallosDeRed ?? 0) + 1)
    t.cuenta = undefined
    if (n > ESPERAS_RED.length) {
      t.estado = 'error'
      t.aviso = undefined
      t.error = `${mensaje(e)} Lo intenté ${n} veces y la conexión con Flow no dio. Espera a que mejore y pídelo otra vez.`
      return
    }
    t.desde = ahora + ESPERAS_RED[n - 1]
    t.aviso = `${mensaje(e)} JARVIS lo reintenta solo a las ${hora(t.desde)} (intento ${n + 1} de ${ESPERAS_RED.length + 1}), sin gastar créditos: no lo pidas otra vez.`
    t.estado = 'en-fila'
    if (t.estudio) t.estudio.paso = 'turno'
    fila.unshift(t)
  }

  /**
   * Un pedido de Vids o de Gemini que no salió. Sin empezar (sin cupo, un límite corto o sin sesión) no gastó: la cuenta
   * descansa de esa página y el pedido pasa a otra. Lo demás falla diciéndolo: Vids no dice si lo cobró.
   */
  function fallaAparte(t: Trabajo, c: CuentaFlow, e: unknown, aparte: Aparte) {
    // Un clip que tarda (el 28 dic, uno paró la fila 14 minutos): pasan los demás y se vuelve por él.
    if (e instanceof Tarda && (t.vueltas ?? 0) < 6) {
      Object.assign(t, { estado: 'en-fila', cuenta: undefined, vueltas: (t.vueltas ?? 0) + 1, desde: Date.now() + 3 * 60_000 })
      fila.push(t)
      return
    }
    if (e instanceof SinEmpezar) {
      if (aparte === 'vids') descansarVids(c.correo, e.sesion ? 'sesion' : (motivoDeVids(e.aviso) ?? 'creditos'))
      else descansarGemini(c.correo, e.sesion ? 'sesion' : (motivoDeGemini(e.aviso) ?? 'creditos'))
      t.probadas.push(c.correo)
      t.ultimo = `${c.correo}: ${mensaje(e)}`
      t.estado = 'en-fila'
      t.cuenta = undefined
      fila.unshift(t)
      return
    }
    // Un tropiezo de la página (un botón que no salió) no tira un pedido que puede esperar: se vuelve a probar en unos minutos.
    if (t.espera && !(e instanceof Rechazado) && (t.vueltas ?? 0) < 6) {
      Object.assign(t, { estado: 'en-fila', cuenta: undefined, vueltas: (t.vueltas ?? 0) + 1, desde: Date.now() + 5 * 60_000 })
      fila.push(t)
      return
    }
    t.estado = 'error'
    t.error = !(e instanceof Rechazado)
      ? mensaje(e)
      : aparte === 'vids'
        ? `${mensaje(e)} No se sabe si gastó el cupo de Vids de la cuenta: no lo pidas otra vez sin decírselo al usuario.`
        : `${mensaje(e)} Cambia lo que no aceptó antes de pedirlo otra vez.`
  }

  /** Lo que se le dice al agente de un pedido rechazado: si gastó y si puede pedirlo otra vez. */
  function cuantoGasto(e: Rechazado, frenada: boolean): string {
    const descanso = frenada ? ' Flow frenó esa cuenta: descansa un rato y los pedidos siguientes van más despacio.' : ''
    if (e.gasto === 0) return `No gastó créditos: se puede pedir otra vez cambiando lo que Flow no aceptó.${descanso}`
    if (e.gasto) return `Flow cobró ${e.gasto} créditos aunque no lo hizo. No lo pidas otra vez sin decírselo al usuario.${descanso}`
    return `No se pudo comprobar si gastó créditos. No lo pidas otra vez sin decírselo al usuario.${descanso}`
  }

  let leyendo = false
  const sinLeer = () => cuentas().filter((c) => !ajustes.saldos?.[c.correo])
  /** Lee lo que le queda a cada cuenta (`faltan`: solo a las que nunca se leyeron), `A_LA_VEZ` a la vez. No gasta. */
  async function leerSaldos(faltan: boolean) {
    const pendientes = faltan ? sinLeer() : cuentas()
    if (leyendo || !pendientes.length) return
    leyendo = true
    const una = async (c: CuentaFlow) => {
      try {
        const s = await c.enEdge(async (b) => {
          const page = await paginaFlow(b)
          try {
            return await saldoEnFlow(page)
          } finally {
            await page.close().catch(() => {})
          }
        })
        apuntarSaldo(c.correo, s)
      } catch (e) {
        if (e instanceof SinEmpezar && e.sesion) descansar(c.correo, 'sesion')
      }
    }
    try {
      await Promise.all(
        Array.from({ length: A_LA_VEZ }, async () => {
          for (let c = pendientes.shift(); c; c = pendientes.shift()) await una(c)
        })
      )
    } finally {
      leyendo = false
    }
  }

  /** Cuándo se intentó leer el uso de Gemini de cada cuenta: si no se pudo, no se insiste hasta media hora después. */
  const intentoGemini = new Map<string, number>()
  /**
   * Lee el uso de Gemini, y si tiene «Crear vídeo», de las cuentas que no se leyeron hoy (`todas`: de todas). No gasta.
   * De una en una y sin estorbar a lo que genera: el Edge de cada cuenta va por turnos.
   */
  async function saberGemini(todas = false) {
    for (const c of cuentas()) {
      const ahora = Date.now()
      const sabido = ajustes.gemini?.[c.correo]
      // La que salió «sin videos» se vuelve a mirar a las 2 h: pudo ser la página.
      const alDia = !!sabido && dia(sabido.leido) === dia(ahora) && !(sabido.video === false && ahora - sabido.leido > 2 * 60 * 60_000)
      if (!todas && (alDia || (intentoGemini.get(c.correo) ?? 0) + 30 * 60_000 > ahora || ocupadas.has(c.correo))) continue
      intentoGemini.set(c.correo, ahora)
      try {
        const u = await c.enEdge(async (b) => {
          const page = await paginaGemini(b)
          try {
            return await mirarGemini(page)
          } catch (e) {
            await page.screenshot({ path: join(carpeta, 'error-gemini.png') }).catch(() => {})
            throw e
          } finally {
            await page.close().catch(() => {})
          }
        })
        apuntarGemini(c.correo, u)
      } catch (e) {
        console.warn(`Gemini de ${c.correo}: ${mensaje(e)}`)
        if (e instanceof SinEmpezar && e.sesion) descansar(c.correo, 'sesion')
      }
    }
  }

  /**
   * Cada cuenta recibe créditos cada día, pero el saldo solo se leía al gastar: el 21 dic JARVIS decía «0» con el saldo
   * del 16 y el agente no usó Flow teniendo 50. Un saldo de otro día (o anterior a su `renueva`) se vuelve a leer solo,
   * sin gastar, cuando nada genera.
   */
  const viejo = (ahora: number) => (c: CuentaFlow) => {
    const s = ajustes.saldos?.[c.correo]
    if (!s) return false
    const leido = s.leido ?? 0
    return dia(leido) !== dia(ahora) || (!!s.renueva && s.renueva <= ahora && leido < s.renueva)
  }
  const releer = setInterval(() => {
    if (leyendo || ocupadas.size || !fila.every(aguarda) || !cuentas().some(viejo(Date.now()))) return
    void leerSaldos(false)
  }, 30 * 60_000)
  releer.unref?.()

  /** Vuelve a repartir en `ms`, si hay algo en fila (una pausa o el espacio entre pedidos lo detuvo). */
  function repartirEn(ms: number) {
    clearTimeout(despertar)
    if (fila.length) despertar = setTimeout(repartir, Math.max(1000, ms)).unref()
  }

  /**
   * Reparte lo que hay en fila entre las cuentas libres, en orden y de uno en uno, con su espacio entre pedidos. Lo que
   * ninguna puede hacer, falla.
   */
  function repartir() {
    const ahora = Date.now()
    if (ahora < siguiente) return repartirEn(siguiente - ahora)
    const calma = calmaHasta > ahora || (fallosDeRed >= 2 && ahora - ultimoFalloRed < CALMA_RED)
    // Los que pueden esperar, al final: un video con hora de salida va antes que un capítulo. Entre iguales, primero el que
    // Google ya empezó y solo falta recoger: no gasta, y detrás de una fila larga se quedaría hasta el otro turno de uso.
    for (const t of [...fila].sort((a, b) => Number(!!a.espera) - Number(!!b.espera) || Number(!!b.vueltas) - Number(!!a.vueltas))) {
      if (ocupadas.size >= (calma ? 1 : A_LA_VEZ)) return
      // Un pedido que espera su reintento por la red: aún no.
      if (t.desde && t.desde > ahora) continue
      const elegida = elegirCuenta(usos(ahora, aparteDe(t.modelo)), t.tipo, ahora, t.probadas)
      if (elegida === 'esperar') continue
      const vuelve = elegida === 'ninguna' && t.espera ? cuandoVuelve(t) : undefined
      if (vuelve) {
        t.desde = vuelve + 30_000
        t.probadas = []
        continue
      }
      fila.splice(fila.indexOf(t), 1)
      if (elegida === 'ninguna') {
        t.estado = 'error'
        t.error = porQueNinguna(t)
        guardarEspera()
        continue
      }
      const c = cuentas().find((x) => x.correo === elegida)!
      ocupadas.add(c.correo)
      usada.set(c.correo, ahora)
      siguiente = ahora + espacioEntrePedidos(calma, Math.random())
      void generar(t, c).finally(() => {
        ocupadas.delete(c.correo)
        guardarEspera()
        repartir()
      })
      return repartirEn(siguiente - ahora)
    }
    // Lo que queda espera a que acabe la pausa de alguna cuenta, o a que vuelva el uso.
    repartirEn(fila.every(aguarda) ? 60_000 : 5000)
  }
  /** Espera su hora: no estorba a un reinicio ni a leer los saldos. */
  const aguarda = (t: Trabajo) => !!t.espera && !!t.desde && t.desde > Date.now()

  function pedir(d: Pick<Trabajo, 'tipo' | 'prompt' | 'formato' | 'modelo' | 'resolucion' | 'segundos' | 'salida' | 'tope' | 'referencias' | 'cuadros' | 'estudio' | 'espera'>): Trabajo {
    // Sin resolución (Veo) ni segundos (Flow), la huella de siempre: lo ya hecho no se repite.
    const suma = createHash('sha1').update(`${d.tipo}\n${d.modelo}${d.resolucion ? ` ${d.resolucion}` : ''}${d.segundos ? ` ${d.segundos} s` : ''}\n${d.formato}\n${d.prompt}`)
    // Lo que importa de una imagen es lo que tiene, no dónde está. Los fotogramas, aparte: no son referencias.
    for (const r of d.referencias) suma.update(readFileSync(r))
    if (d.cuadros.length) suma.update('\nfotogramas\n')
    for (const r of d.cuadros) suma.update(readFileSync(r))
    const huella = suma.digest('hex')
    const igual = [...trabajos.values()].find((o) => o.salida === d.salida && o.huella === huella && (o.estado === 'en-fila' || o.estado === 'generando'))
    if (igual) return igual
    const t: Trabajo = { ...d, id: randomBytes(6).toString('hex'), estado: 'en-fila', huella, probadas: [] }
    trabajos.set(t.id, t)
    // Los de hace rato ya los recogió su agente.
    for (const id of [...trabajos.keys()].slice(0, -100)) trabajos.delete(id)
    if (existsSync(d.salida) && existsSync(`${d.salida}.huella`) && readFileSync(`${d.salida}.huella`, 'utf8') === huella) return Object.assign(t, { estado: 'lista', archivo: d.salida, creditos: 0 })
    fila.push(t)
    repartir()
    guardarEspera()
    return t
  }

  /** Los que quedaron esperando de la vez pasada vuelven a la fila, con su mismo id. */
  try {
    for (const t of JSON.parse(readFileSync(archivoEspera, 'utf8')) as Trabajo[]) {
      if ([...t.referencias, ...t.cuadros].some((r) => !existsSync(r))) continue
      const suyo: Trabajo = { ...t, estado: 'en-fila', cuenta: undefined, probadas: [] }
      trabajos.set(suyo.id, suyo)
      fila.push(suyo)
    }
    repartirEn(20_000)
  } catch {
    // Nada esperaba.
  }

  const publico = ({ prompt: _p, salida: _s, huella: _h, tope: _t, formato: _f, referencias: _r, cuadros: _c, probadas: _pr, ultimo: _u, estudio: _e, fallosDeRed: _fr, desde, espera, vueltas: _v, ...t }: Trabajo): TrabajoFlow => (espera && desde && t.estado === 'en-fila' ? { ...t, vuelve: desde } : t)
  const estado = (): EstadoFlow => {
    const ahora = Date.now()
    const hoy = dia(ahora)
    const deHoy = ajustes.uso?.[hoy] ?? {}
    const delMes = Object.entries(ajustes.uso ?? {}).filter(([d]) => d.startsWith(hoy.slice(0, 7)))
    return {
      cuentas: cuentas().map((c) => {
        const d = ajustes.descansos?.[c.correo]
        const dv = ajustes.descansosVids?.[c.correo]
        const dg = ajustes.descansosGemini?.[c.correo]
        const gemini = ajustes.gemini?.[c.correo]
        const saldo = ajustes.saldos?.[c.correo]
        return {
          correo: c.correo,
          deLaVoz: c.deLaVoz,
          generando: ocupadas.has(c.correo),
          ...(d && d.hasta > ahora ? { descansa: d } : {}),
          ...(dv && dv.hasta > ahora ? { descansaVids: dv } : {}),
          ...(dg && dg.hasta > ahora ? { descansaGemini: dg } : {}),
          ...(gemini ? { gemini } : {}),
          ...(saldo ? { saldo } : {}),
          hoy: deHoy[c.correo] ?? NADA
        }
      }),
      uso: { hoy: Object.values(deHoy).reduce(sumar, NADA), mes: delMes.flatMap(([, d]) => Object.values(d)).reduce(sumar, NADA) },
      quedan: quedan(ahora),
      leyendo,
      agregando: otras.agregando(),
      navegador: nombreNavegador(),
      enFila: fila.filter((t) => !aguarda(t)).length + ocupadas.size,
      filaGemini: [...trabajos.values()].filter((t) => aparteDe(t.modelo) === 'gemini' && !t.espera && (t.estado === 'en-fila' || t.estado === 'generando')).length,
      esperan: fila.some(aguarda) ? { cuantos: fila.filter(aguarda).length, desde: Math.min(...fila.filter(aguarda).map((t) => t.desde!)) } : undefined,
      aportar: ajustes.aportar === true,
      derechos: !!ajustes.derechos,
      error: otras.error()
    }
  }

  /** Una imagen que manda el agente: ruta absoluta de un .png, .jpg o .webp que existe. */
  const imagenMala = (rutas: string[]) => rutas.find((r) => !isAbsolute(r) || !IMAGEN.test(r) || !existsSync(r))

  function pausaEstudio() {
    if (!calmaHasta || calmaHasta <= Date.now()) return undefined
    return `Google Flow limitó temporalmente la generación. Prueba después de las ${hora(calmaHasta)} o elige ChatGPT.`
  }

  function archivosDelHilo(raiz: string) {
    const ids = new Set([raiz])
    if (!ID_IMAGEN.test(raiz) || !existsSync(estudio)) return { ids, archivos: [], ocupado: false }
    const imagenes = readdirSync(estudio).flatMap((nombre) => {
      if (!nombre.endsWith('.json') || !ID_IMAGEN.test(nombre.slice(0, -5))) return []
      const archivo = join(estudio, nombre)
      if (!lstatSync(archivo, { throwIfNoEntry: false })?.isFile()) return []
      try {
        const imagen = JSON.parse(readFileSync(archivo, 'utf8')) as ImagenEstudio
        return imagen.id === nombre.slice(0, -5) ? [imagen] : []
      } catch { return [] }
    })
    for (const imagen of imagenes.sort((a, b) => a.creada - b.creada)) {
      if (imagen.raiz === raiz || (imagen.origen && ids.has(imagen.origen))) ids.add(imagen.id)
    }
    const pedidos = join(estudio, 'pedidos')
    const directorioPedidos = lstatSync(pedidos, { throwIfNoEntry: false })?.isDirectory()
    const archivos = [...ids].flatMap((id) => [
      ...['.jpg', '.jpg.huella', '.json'].map((ext) => join(estudio, id + ext)),
      ...(directorioPedidos ? [join(pedidos, id)] : [])
    ]).filter((ruta) => lstatSync(ruta, { throwIfNoEntry: false }))
    const ocupado = [...encargos.values()].some((p) => p.estado !== 'error'
      && (ids.has(p.id) || (p.origen && ids.has(p.origen)) || p.raiz === raiz))
    return { ids, archivos, ocupado }
  }

  function moverImagenesDelHilo(plan: ReturnType<typeof archivosDelHilo>) {
    if (plan.ocupado) throw new Error('Espera a que terminen las imágenes de este chat antes de eliminarlas.')
    const movidas = moverProyectos(plan.archivos)
    return {
      restaurar: movidas.restaurar,
      limpiar() {
        for (const id of plan.ids) {
          metadatosEstudio.delete(id + '.json')
          encargos.delete(id)
        }
        return movidas.limpiar()
      }
    }
  }

  async function procesarEstudio() {
    if (procesandoEstudio) return
    procesandoEstudio = true
    try {
      for (const actual of encargos.values()) {
        if (actual.estado !== 'en-fila') continue
        const { id, prompt, estilo, modelo, formato, orquestador, origen, marcas, ajustesEdicion } = actual
        const chatgpt = modelo === 'chatgpt'
        const recorte = modelo === MODELO_RECORTE
        let registro: ReturnType<NonNullable<MotoresEstudio['registrar']>>
        let referencia: string | undefined
        try {
          if (origen) {
            actual.estado = 'preparando'
            actual.paso = 'referencia'
          }
          const base = origen ? await imagenDePartida(actual) : actual
          if (origen) {
            actual.raiz = base.id
            guardarMetadatos(actual)
          }
          registro = motores?.registrar?.(base, actual)
          const pausa = !chatgpt && !recorte && pausaEstudio()
          if (pausa) throw new Error(pausa)
          if (!chatgpt && !recorte && !cuentas().length) throw new Error(sinCuenta())
          const salida = join(estudio, `${id}.jpg`)
          if (recorte) {
            actual.estado = 'generando'
            actual.paso = 'recortar'
            const bytes = await motores!.quitarFondo!(join(estudio, `${origen}.jpg`), marcas ?? [])
            if (bytes[0] !== 0x89 || tipoDeArchivo(bytes) !== 'imagen') throw new Error('El recorte no devolvió un PNG válido.')
            actual.paso = 'guardar'
            guardar(salida, bytes)
            guardar(`${salida}.huella`, MODELO_RECORTE)
            registro?.terminar()
            encargos.delete(id)
            continue
          }
          const carpetaPedido = join(estudio, 'pedidos', id)
          if (chatgpt || orquestador || origen) mkdirSync(carpetaPedido, { recursive: true })
          if (origen) {
            actual.estado = 'preparando'
            actual.paso = 'referencia'
            const bytes = await readFile(join(estudio, `${origen}.jpg`))
            if (tipoDeArchivo(bytes) !== 'imagen') throw new Error('La imagen original no está disponible.')
            referencia = join(carpetaPedido, bytes[0] === 0x89 ? 'original.png' : 'original.jpg')
            guardar(referencia, bytes)
          }
          const guia = ESTILOS_IMAGEN[estilo].guia
          const descripcion = [
            origen ? 'Edita la imagen original adjunta. Conserva el contenido, la identidad y el encuadre fuera de los cambios pedidos. No dibujes marcas ni números en el resultado.' : '',
            `Instrucción original del usuario: ${prompt}`,
            ...(ajustesEdicion ?? []).map((id) => AJUSTES_EDICION_IMAGEN[id]),
            guia && !origen ? `Dirección visual: ${guia}` : '',
            ...(marcas ?? []).map(describirMarca)
          ].filter(Boolean).join('\n\n')
          actual.estado = orquestador ? 'preparando' : 'generando'
          if (orquestador) actual.paso = 'prompt'
          const preparado = orquestador ? await motores!.preparar(orquestador, descripcion, formato, carpetaPedido) : undefined
          if (preparado) {
            actual.promptPreparado = preparado.texto
            guardarMetadatos(actual)
            registro?.promptListo(preparado)
          }
          const texto = preparado ? `${descripcion}\n\nSugerencias de composición (solo si respetan la instrucción original): ${preparado.texto}` : descripcion
          actual.estado = 'generando'
          if (chatgpt) {
            actual.paso = 'generar'
            const bytes = await motores!.chatgpt(texto, formato, carpetaPedido, referencia)
            if (tipoDeArchivo(bytes) !== 'imagen') throw new Error('ChatGPT devolvió un archivo de imagen inválido.')
            actual.paso = 'guardar'
            guardar(salida, bytes)
            guardar(`${salida}.huella`, 'chatgpt')
          } else {
            const pausa = pausaEstudio()
            if (pausa) throw new Error(pausa)
            actual.paso = 'turno'
            const trabajo = pedir({ tipo: 'imagen', prompt: texto, modelo, formato, salida, tope: 0, referencias: referencia ? [referencia] : [], cuadros: [], estudio: actual })
            while (trabajo.estado === 'en-fila' || trabajo.estado === 'generando') {
              await new Promise((r) => setTimeout(r, 600))
            }
            if (trabajo.estado !== 'lista') throw new Error(trabajo.error || 'Google Flow no terminó la imagen.')
          }
          registro?.terminar()
          encargos.delete(id)
        } catch (e) {
          actual.estado = 'error'
          actual.error = mensaje(e)
          registro?.terminar(actual.error)
          const errores = [...encargos.values()].filter((p) => p.estado === 'error')
          for (const anterior of errores.slice(0, -12)) encargos.delete(anterior.id)
        } finally {
          if (referencia) await rm(referencia, { force: true }).catch(() => {})
        }
      }
    } finally { procesandoEstudio = false }
  }

  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    if (!path.startsWith('/api/flow')) return false
    const metodo = req.method ?? 'GET'
    if (path === '/api/flow/estudio' && metodo === 'GET') {
      const pedidos = [...encargos.values()].map((p) => ({ ...p }))
      const nombres = await readdir(estudio).catch((e) => {
        if (e.code === 'ENOENT') return []
        throw e
      })
      const disponibles = new Set(nombres)
      const completa = (id: string) => disponibles.has(`${id}.jpg.huella`) && disponibles.has(`${id}.jpg`) && disponibles.has(`${id}.json`)
      const imagenId = new URL(req.url ?? path, 'http://localhost').searchParams.get('imagen')
      const seleccionada = imagenId && ID_IMAGEN.test(imagenId) && completa(imagenId)
        ? leerImagenEstudio(`${imagenId}.json`) : null
      const imagenes = await Promise.all(nombres.filter((n) => /^\d{13}-[a-f0-9]{12}\.json$/.test(n))
        .filter((n) => completa(n.slice(0, -5)))
        .sort().reverse().slice(0, 60).map((n) => n === `${imagenId}.json` ? seleccionada : leerImagenEstudio(n)))
      const terminadas = new Set(imagenes.flatMap((imagen) => imagen ? [imagen.id] : []))
      return json(res, 200, { imagenes: imagenes.filter(Boolean), pedidos: pedidos.filter((p) => !terminadas.has(p.id)), conectado: cuentas().length > 0, chatgpt: !!motores, recorte: !!motores?.quitarFondo, derechos: !!ajustes.derechos,
        ...(imagenId === null ? {} : { imagen: await seleccionada }) })
    }
    if (path === '/api/flow/estudio' && metodo === 'POST') {
      const d = await cuerpo<Partial<ImagenEstudio> | null>(req) ?? {}
      const { estilo, modelo, formato, orquestador, origen, marcas, ajustesEdicion } = d
      const chatgpt = modelo === 'chatgpt'
      const recorte = modelo === MODELO_RECORTE
      const prompt = recorte ? PEDIDO_RECORTE : typeof d.prompt === 'string' ? d.prompt.trim() : ''
      if (!prompt || prompt.length > 4000) return json(res, 400, { error: 'Escribe una descripción de hasta 4000 caracteres.' })
      if (typeof estilo !== 'string' || !Object.hasOwn(ESTILOS_IMAGEN, estilo) || !modelo || (!chatgpt && !recorte && !MODELOS_IMAGEN.includes(modelo)) ||
          typeof formato !== 'string' || !Object.hasOwn(FORMATOS_IMAGEN, formato))
        return json(res, 400, { error: 'Elige un estilo, modelo y formato disponibles.' })
      if (orquestador !== undefined && (typeof orquestador !== 'string' || orquestador.length > 160))
        return json(res, 400, { error: 'Elige un orquestador de la lista.' })
      if ((chatgpt || orquestador) && !motores) return json(res, 409, { error: 'Los agentes del estudio no están disponibles.' })
      if (origen !== undefined && (typeof origen !== 'string' || !ID_IMAGEN.test(origen) || !existsSync(join(estudio, `${origen}.jpg.huella`))))
        return json(res, 400, { error: 'Elige una imagen de la galería para editar.' })
      if (marcas !== undefined && (!origen || !Array.isArray(marcas) || marcas.length > LIMITE_MARCAS || !marcas.every(marcaValida)))
        return json(res, 400, { error: 'Las zonas marcadas no son válidas.' })
      if (ajustesEdicion !== undefined && (!origen || recorte || !Array.isArray(ajustesEdicion)
        || ajustesEdicion.length > Object.keys(AJUSTES_EDICION_IMAGEN).length
        || !ajustesEdicion.every((id) => typeof id === 'string' && Object.hasOwn(AJUSTES_EDICION_IMAGEN, id))))
        return json(res, 400, { error: 'Los ajustes de edición no son válidos.' })
      if (recorte && (!origen || orquestador || marcas?.some((m) => m.herramienta !== 'conservar')))
        return json(res, 400, { error: 'Elige una imagen y usa solo marcas de conservación para el recorte local.' })
      if (recorte && !motores?.quitarFondo) return json(res, 409, { error: 'El recorte local no está disponible.' })
      if (origen && !chatgpt && !recorte && !ajustes.derechos) return json(res, 409, { error: SIN_DERECHOS })
      if (!chatgpt && !recorte && !cuentas().length) return json(res, 409, { error: sinCuenta() })
      const pausa = !chatgpt && !recorte && pausaEstudio()
      if (pausa) return json(res, 429, { error: pausa })
      if ([...encargos.values()].filter((p) => p.estado !== 'error').length >= LIMITE_ESTUDIO)
        return json(res, 409, { error: 'La cola está llena. Espera a que termine alguna imagen.' })
      const creada = Date.now()
      const id = `${creada}-${randomBytes(6).toString('hex')}`
      const imagen = { id, prompt, estilo: estilo as EstiloImagen, modelo, formato, creada,
        ...(orquestador ? { orquestador } : {}), ...(origen ? { origen, marcas } : {}), ...(ajustesEdicion?.length ? { ajustesEdicion: [...new Set(ajustesEdicion)] } : {}) }
      mkdirSync(estudio, { recursive: true })
      guardar(join(estudio, `${id}.json`), JSON.stringify(imagen))
      const actual: EncargoImagen = { ...imagen, estado: 'en-fila' }
      encargos.set(id, actual)
      void procesarEstudio()
      return json(res, 200, actual)
      return json(res, 200, actual)
    }
    // Una imagen que el usuario sube (ya en `data/attachments` por `/api/upload`): entra a la galería como una más, lista
    // para editarla. Los archivos son los mismos que los de un pedido (`.jpg`, su `.huella` y su `.json`).
    if (path === '/api/flow/estudio/subir' && metodo === 'POST') {
      const { ruta } = await cuerpo<{ ruta?: unknown }>(req)
      const carpeta = join(app, 'data', 'attachments')
      const archivo = typeof ruta === 'string' ? resolve(ruta) : ''
      const relativo = archivo ? relative(carpeta, archivo) : '..'
      if (!archivo || relativo.startsWith('..') || isAbsolute(relativo)) return json(res, 400, { error: 'Esa imagen no está subida a JARVIS.' })
      const bytes = await readFile(archivo).catch(() => null)
      if (!bytes || bytes.length > MAX_SUBIDA) return json(res, 400, { error: 'La imagen no se pudo leer o pesa más de 25 MB.' })
      const tamano = tamanoDeImagen(bytes)
      if (tipoDeArchivo(bytes) !== 'imagen' || !tamano) return json(res, 400, { error: 'Sube una imagen PNG o JPG.' })
      const creada = Date.now()
      const id = `${creada}-${randomBytes(6).toString('hex')}`
      const imagen: ImagenEstudio = { id, prompt: 'Imagen subida', estilo: 'libre', modelo: MODELO_SUBIDA, formato: formatoMasCercano(tamano), creada }
      mkdirSync(estudio, { recursive: true })
      guardar(join(estudio, `${id}.jpg`), bytes)
      guardar(join(estudio, `${id}.jpg.huella`), MODELO_SUBIDA)
      guardar(join(estudio, `${id}.json`), JSON.stringify(imagen))
      return json(res, 200, imagen)
    }
    const borrarImagen = /^\/api\/flow\/estudio\/(\d{13}-[a-f0-9]{12})\/borrar$/.exec(path)
    if (borrarImagen && metodo === 'POST') {
      const id = borrarImagen[1]
      const encargo = encargos.get(id)
      if ([...encargos.values()].some((p) => p.origen === id && p.estado !== 'error'))
        return json(res, 409, { error: 'Esta imagen se está usando para una edición. Espera a que termine para borrarla.' })
      if (encargo && encargo.estado !== 'en-fila' && encargo.estado !== 'error')
        return json(res, 409, { error: 'Este pedido ya empezó. Podrás borrarlo cuando termine.' })
      const datos = join(estudio, `${id}.json`)
      const imagen = join(estudio, `${id}.jpg`)
      if (!encargo && !existsSync(`${imagen}.huella`))
        return json(res, 404, { error: 'El pedido ya no está en la galería.' })
      rmSync(imagen, { force: true })
      rmSync(`${imagen}.huella`, { force: true })
      rmSync(datos, { force: true })
      metadatosEstudio.delete(`${id}.json`)
      encargos.delete(id)
      return json(res, 200, { ok: true })
    }
    const foto = /^\/api\/flow\/estudio\/(\d{13}-[a-f0-9]{12})$/.exec(path)
    if (foto && metodo === 'GET') {
      const ruta = join(estudio, `${foto[1]}.jpg`)
      if (!existsSync(`${ruta}.huella`)) return json(res, 404, { error: 'No encuentro esta imagen.' })
      const archivo = await open(ruta, 'r').catch(() => null)
      if (!archivo) return json(res, 404, { error: 'No encuentro esta imagen.' })
      try {
        const { size } = await archivo.stat()
        const firma = Buffer.alloc(8)
        await archivo.read(firma, 0, firma.length, 0)
        if (tipoDeArchivo(firma) !== 'imagen') return json(res, 404, { error: 'El archivo no es una imagen válida.' })
        const png = firma[0] === 0x89
        res.writeHead(200, {
          'Content-Type': png ? 'image/png' : 'image/jpeg',
          'Content-Length': size,
          'Content-Disposition': `inline; filename="jarvis-${foto[1]}.${png ? 'png' : 'jpg'}"`,
          'Cache-Control': 'private, max-age=86400'
        })
        await pipeline(archivo.createReadStream({ start: 0, autoClose: false }), res).catch(() => {})
      } finally { await archivo.close() }
      return true
    }
    if (path === '/api/flow' && metodo === 'GET') return json(res, 200, estado())
    if (path === '/api/flow/ajustes' && metodo === 'POST') {
      const d = await cuerpo<{ aportar?: boolean; derechos?: boolean }>(req)
      if (d.aportar !== undefined) ajustes.aportar = d.aportar
      if (d.derechos !== undefined) ajustes.derechos = d.derechos ? new Date().toISOString() : undefined
      guardarAjustes()
      return json(res, 200, estado())
    }
    if (path === '/api/flow/abrir' && metodo === 'POST') {
      const { correo } = await cuerpo<{ correo?: string }>(req)
      const c = cuentas().find((x) => x.correo === correo) ?? cuentas()[0]
      if (!c) return json(res, 409, { error: sinCuenta() })
      if (ocupadas.has(c.correo)) return json(res, 409, { error: `${c.correo} está generando: ábrela cuando acabe.` })
      await c.abrir(URL_FLOW)
      return json(res, 200, estado())
    }
    // Baja a `carpeta` los últimos videos ya hechos del proyecto de la cuenta, sin gastar: lo pagado que no se bajó.
    if (path === '/api/flow/recuperar' && metodo === 'POST') {
      const { carpeta, cuantos } = await cuerpo<{ carpeta?: string; cuantos?: number }>(req)
      if (!carpeta || !isAbsolute(carpeta)) return json(res, 400, { error: 'Falta la carpeta (una ruta completa).' })
      const c = cuentas().find((x) => ajustes.proyectos?.[x.correo])
      if (!c) return json(res, 404, { error: 'Ninguna cuenta tiene proyecto en Flow.' })
      if (ocupadas.size || fila.length) return json(res, 409, { error: 'Flow está generando: espera a que termine.' })
      const hechos = await c.enEdge(async (b) => {
        const page = await paginaFlow(b)
        try {
          return await bajarHechos(b, page, ajustes.proyectos![c.correo], carpeta, Math.min(Math.max(cuantos ?? 5, 1), 20))
        } finally {
          await page.close().catch(() => {})
        }
      })
      return json(res, 200, { hechos })
    }
    if (path === '/api/flow/saldos' && metodo === 'POST') {
      const { faltan } = await cuerpo<{ faltan?: boolean }>(req)
      const habia = faltan ? sinLeer().length : cuentas().length
      void leerSaldos(faltan === true).then(() => saberGemini(faltan !== true))
      return json(res, 200, { ...estado(), leyendo: leyendo || habia > 0 })
    }
    if (path === '/api/flow/cuentas/agregar' && metodo === 'POST') {
      otras.agregar(google.cuenta(), (correo) => {
        // Volver a conectarla la deja lista aunque descansara, y se vuelve a leer lo que le queda.
        const { [correo]: _d, ...descansos } = ajustes.descansos ?? {}
        const { [correo]: _s, ...saldos } = ajustes.saldos ?? {}
        ajustes.descansos = descansos
        ajustes.saldos = saldos
        guardarAjustes()
        void leerSaldos(true).then(() => saberGemini())
      })
      return json(res, 200, estado())
    }
    if (path === '/api/flow/cuentas/quitar' && metodo === 'POST') {
      const { correo } = await cuerpo<{ correo?: string }>(req)
      if (!correo) return json(res, 400, { error: 'Falta el correo.' })
      if (ocupadas.has(correo)) return json(res, 409, { error: `${correo} está generando: quítala cuando acabe.` })
      await otras.quitar(correo)
      return json(res, 200, estado())
    }
    if (path === '/api/flow/generar' && metodo === 'POST') {
      const d = await cuerpo<{ tipo?: string; prompt?: string; formato?: string; modelo?: string; resolucion?: string; segundos?: number; salida?: string; tope?: number; referencias?: string[]; primerCuadro?: string; ultimoCuadro?: string; espera?: boolean }>(req)
      if (d.tipo !== 'imagen' && d.tipo !== 'video') return json(res, 400, { error: 'El tipo es imagen o video.' })
      const video = d.tipo === 'video'
      const modelos = video ? MODELOS_VIDEO : MODELOS_IMAGEN
      const formatos = video ? FORMATOS_VIDEO : FORMATOS_IMAGEN
      const modelo = d.modelo?.trim() || modelos[0]
      const formato = d.formato?.trim() || '9:16'
      if (!modelos.includes(modelo)) return json(res, 400, { error: `Flow no tiene ese modelo. Hay: ${modelos.join(', ')}.` })
      if (!formatos[formato]) return json(res, 400, { error: `Esa proporción no está. Hay: ${Object.keys(formatos).join(', ')}.` })
      const resolucion = esOmni(modelo) ? d.resolucion?.trim() || RESOLUCIONES_OMNI[0] : undefined
      if (resolucion && !RESOLUCIONES_OMNI.includes(resolucion)) return json(res, 400, { error: `Omni sale en ${RESOLUCIONES_OMNI.join(' o ')}.` })
      if (!resolucion && d.resolucion && d.resolucion !== '720p') return json(res, 400, { error: 'Solo Omni deja elegir la resolución: Veo sale en 720p.' })
      if (!d.prompt?.trim() || !d.salida || !isAbsolute(d.salida) || !(video ? /\.mp4$/i : /\.jpe?g$/i).test(d.salida))
        return json(res, 400, { error: `Pide el prompt y la ruta absoluta del ${video ? '.mp4' : '.jpg'} donde va.` })
      if (!cuentas().length) return json(res, 409, { error: sinCuenta() })
      const referencias = d.referencias ?? []
      const cuadros = video && d.primerCuadro ? [d.primerCuadro, ...(d.ultimoCuadro ? [d.ultimoCuadro] : [])] : []
      if (!video && (d.primerCuadro || d.ultimoCuadro)) return json(res, 400, { error: 'Los fotogramas son para generar_video.' })
      if (d.ultimoCuadro && !d.primerCuadro) return json(res, 400, { error: 'Para acabar en una imagen, pasa también primerCuadro.' })
      if (cuadros.length && referencias.length)
        return json(res, 400, { error: 'Flow hace un video desde fotogramas o con referencias, no las dos: pon a los personajes en el primer cuadro (generar_imagen con sus referencias) y anímalo.' })
      const mala = imagenMala([...referencias, ...cuadros])
      if (mala) return json(res, 400, { error: `No encuentro la imagen ${mala}: pasa la ruta absoluta de un .png, .jpg o .webp.` })
      const aparte = aparteDe(modelo)
      const vids = aparte === 'vids'
      const { min, max, porDefecto } = SEGUNDOS_VIDS
      if (aparte === 'gemini' && d.segundos !== undefined && d.segundos !== 10) return json(res, 400, { error: 'Los videos de Google Gemini duran 10 s.' })
      if (!aparte && d.segundos !== undefined && d.segundos !== 8) return json(res, 400, { error: 'Los videos de Flow duran 8 s: elegir la duración es solo de Google Vids.' })
      const segundos = vids ? (d.segundos ?? porDefecto) : undefined
      if (segundos !== undefined && (!Number.isInteger(segundos) || segundos < min || segundos > max)) return json(res, 400, { error: `Un video de Google Vids dura de ${min} a ${max} s.` })
      if (vids && cuadros.length)
        return json(res, 400, { error: 'Google Vids no parte de un primer cuadro: pasa la imagen en referencias y di en el prompt que el video empieza en «Imagen 1».' })
      if (vids && referencias.length > INGREDIENTES_VIDS) return json(res, 400, { error: `Google Vids toma hasta ${INGREDIENTES_VIDS} referencias.` })
      if (aparte === 'gemini' && cuadros.length > 1) return json(res, 400, { error: 'Google Gemini parte de un primer cuadro, pero no acaba en otro: quita ultimoCuadro.' })
      if (aparte === 'gemini' && referencias.length > REFERENCIAS_GEMINI) return json(res, 400, { error: `Google Gemini toma hasta ${REFERENCIAS_GEMINI} referencias.` })
      const webp = vids && referencias.find((r) => /\.webp$/i.test(r))
      if (webp) return json(res, 400, { error: `Google Vids solo toma PNG y JPEG: convierte ${webp}.` })
      if ((referencias.length || cuadros.length) && !ajustes.derechos) return json(res, 409, { error: SIN_DERECHOS })
      return json(res, 200, publico(pedir({ tipo: d.tipo, prompt: d.prompt.trim(), formato, modelo, resolucion, segundos, salida: resolve(d.salida), tope: d.tope ?? TOPE_CREDITOS, referencias, cuadros, espera: d.espera === true })))
    }
    // Quita lo que espera a que vuelva el uso. Lo que ya se está haciendo, termina.
    if (path === '/api/flow/espera/quitar' && metodo === 'POST') {
      for (const x of fila.filter((x) => x.espera)) {
        fila.splice(fila.indexOf(x), 1)
        Object.assign(x, { estado: 'error', error: 'Lo quitaste de la espera.' })
      }
      guardarEspera()
      return json(res, 200, estado())
    }
    const t = /^\/api\/flow\/trabajos\/(\w+)$/.exec(path)
    if (t && metodo === 'GET') {
      const trabajo = trabajos.get(t[1])
      if (!trabajo) return json(res, 404, { error: 'No conozco ese pedido: JARVIS se reinició. Vuelve a pedirlo (si ya estaba hecho, sale al momento y sin gastar).' })
      const hasta = Date.now() + Math.min(ESPERA_MAXIMA, Number(new URL(req.url ?? '', 'http://x').searchParams.get('esperar') ?? 0) * 1000)
      while ((trabajo.estado === 'en-fila' || trabajo.estado === 'generando') && Date.now() < hasta) await new Promise((r) => setTimeout(r, 500))
      return json(res, 200, publico(trabajo))
    }
    return false
  }

  return {
    api, archivosDelHilo, moverImagenesDelHilo, estado, saberGemini,
    /** Por qué no se puede reiniciar el servidor: cortaría un pedido ya pagado o en fila, o la ventana donde entras con Google. */
    /** La primera cuenta que se agregó aquí: AI Studio toma su sesión si la voz no tiene la suya (`server/voz/`). */
    primera: () => otras.lista()[0],
    ocupado: () => (estudioOcupado() ? 'Hay un pedido en curso en Imágenes.' : ocupadas.size || !fila.every(aguarda) ? 'JARVIS está generando en Google Flow. Espera a que termine.' : otras.agregando() ? 'Hay una ventana abierta para entrar con Google en Flow: termina o ciérrala.' : null)
  }
}

/** El MCP `flow` para los agentes (`mcp.mjs`): lo corre el Node de JARVIS y habla con la API de este servidor. */
export function mcpFlow(): Record<string, McpStdioServerConfig> {
  const aqui = dirname(fileURLToPath(import.meta.url))
  // Compilada (`scripts/compilar.mjs`), el servidor va en un solo archivo, server/index.mjs, y el MCP a su lado.
  const script = VENTA ? join(aqui, 'flow', 'mcp.mjs') : join(aqui, 'mcp.mjs')
  if (!existsSync(script) || !process.env.JARVIS_URL) return {}
  return { flow: { type: 'stdio', command: process.execPath, args: [script], env: { JARVIS_URL: process.env.JARVIS_URL } } }
}

const mensaje = (e: unknown) => String(e instanceof Error ? e.message : e).split('\n')[0]
