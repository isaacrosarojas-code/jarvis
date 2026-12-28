/**
 * La app de escritorio de JARVIS, con Electron. En la que se vende (`npm run compilar`) es JARVIS.exe: levanta el servidor
 * con su propio Node (`node\node.exe app\scripts\start.mjs`) y lo enseña en su ventana; al cerrarla pregunta si sigue de
 * fondo, junto al reloj (lo programado sigue), o se cierra todo. También pone las versiones nuevas: electron-updater pregunta al cobro de JARVIS y baja
 * el instalador completo en Windows y solo lo que cambió en Mac y Linux. En el repo, `npm start` levanta el servidor
 * y abre esta misma ventana con `JARVIS_VENTANA`, su dirección: entonces solo se pone la ventana.
 *
 * En Windows todo va junto a JARVIS.exe, como hasta la 0.2: `app\` (el servidor, la interfaz, y tus videos y tus hilos en
 * `app\trabajo` y `app\data`) y `node\`. Al actualizar, el instalador cambia lo demás y deja eso (scripts/instalador.nsh).
 * En Mac y Linux la app no se puede escribir (un .app firmado, un AppImage): el servidor viaja en resources/jarvis y pasa a
 * `DATOS` al estrenar cada versión, junto a tus videos y tus hilos (`prepararApp`); Node se queda en resources/node.
 * Lo de fuera (enlaces, el pago, autorizar cuentas) se abre en el navegador de cada quien; lo que abre el agente, en el de
 * cada hilo, dentro de esta ventana (navegador.ts). Lo compila scripts/electron.mjs.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, createWriteStream, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, type WriteStream } from 'node:fs'
import { cp } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { app, BrowserWindow, desktopCapturer, dialog, ipcMain, Menu, nativeImage, nativeTheme, net, Notification, powerMonitor, powerSaveBlocker, screen, session, shell, Tray, type WebContents } from 'electron'
import { PAGINA_DESCARGAS, SERVICIOS } from '../shared/marca.ts'
import { autoUpdater, CancellationToken } from 'electron-updater'
import { guardar } from '../server/disco.ts'
import { abrirEnElNavegador, navegadorEn } from '../server/chromium.ts'
import { anclada, anclar } from './barra.ts'
import { opcionesClicDerecho } from './clic-derecho.ts'
import { archivos, huella, huellas, nombreCopia, quitarViejos, respaldar } from '../server/originales.ts'
import { guardarAnteriores } from '../server/anteriores.ts'
import { MODELOS_VIEJOS } from './modelos-viejos.ts'
import { destinoDe, donde, junto, libre, mudar, pesadas, porCopiar, porQueNo, recuperar } from './mudanza.ts'
import { iniciarNavegador, ventanaDelNavegador } from './navegador.ts'
import { iniciarReunion } from './reunion.ts'
import { estadoBurbuja, iniciarBurbuja } from './burbuja.ts'
import type { ActualizacionJARVIS, EstadoBurbuja } from '../shared/types.ts'

/** En el repo: la dirección del servidor que ya levantó `npm start`. */
const SOLO_VENTANA = process.env.JARVIS_VENTANA
/**
 * En la nube (ADR 0026, `.devcontainer/jarvis-nube.sh`): la ventana está en una pantalla que nadie ve. Ningún aviso que
 * espere un clic: lo que diría queda en el registro, y si el servidor se cae, JARVIS sale y la nube la vuelve a abrir.
 */
const NUBE = !!process.env.JARVIS_NUBE
const URL_JARVIS = SOLO_VENTANA ?? `http://localhost:${process.env.PORT ?? '4848'}`
const WINDOWS = process.platform === 'win32'
const MAC = process.platform === 'darwin'
/** La de macOS 12, con Electron 43 y Node 22 (scripts/compilar.mjs). */
declare const __MAC12__: boolean
/** El sistema ante el cobro (`?so=`): la de Mac con Apple Silicon y la de macOS 12 tienen su propia última versión. */
const SO = MAC ? (__MAC12__ ? 'mac12' : process.arch === 'arm64' ? 'mac-arm64' : 'mac') : WINDOWS ? 'windows' : 'linux'
/** Fuera de Windows, dónde viven JARVIS y lo tuyo: la app no se puede escribir. */
const DATOS = MAC ? join(homedir(), 'Library', 'Application Support', 'JARVIS') : join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'jarvis')
/** La carpeta de JARVIS.exe. */
const RAIZ = dirname(process.execPath)
const APP = SOLO_VENTANA ? (process.env.JARVIS_APP ?? process.cwd()) : WINDOWS ? join(RAIZ, 'app') : DATOS
/** El cobro de JARVIS (`licencias/`): de ahí bajan el instalador y las actualizaciones. */
const COBRO = 'http://127.0.0.1:9'
/**
 * En Mac, electron-updater solo pone la versión nueva en una app firmada por Apple (scripts/compilar.mjs). Sin firma,
 * «Actualizar» abre en el navegador la descarga de la nueva, que se instala encima.
 */
declare const __MAC_FIRMADA__: boolean
const A_MANO = MAC && !__MAC_FIRMADA__
const REGISTRO = join(APP, 'data', 'jarvis.log')
// Para abrir los enlaces en el navegador elegido en Opciones (lo guarda el servidor en la misma carpeta).
navegadorEn(APP)
/** Dónde se dejó la ventana. */
const LUGAR = join(APP, 'data', 'ventana.json')
/** Existe si marcaste «No volver a mostrar» en el aviso al cerrar: `{ accion: 'fondo' }` sigue de fondo; si no, se cierra. */
const SIN_AVISO = join(APP, 'data', 'sin-aviso-al-cerrar.json')
/** El fondo del tema de fábrica (`web/src/temas/lima.css`), mientras carga y en la barra de título. */
const FONDO = '#0c0d0b'
/** El fondo del tema de la interfaz (`web/src/temas.ts`) y si es claro: la ventana se abre ya de ese color. */
const PINTURA = join(APP, 'data', 'tema-ventana.json')
const COLOR = /^#[0-9a-f]{6}$/i
/**
 * Cada cuánto se pregunta si hay versión nueva: es leer un archivo corto de GitHub. Con 6 h, un arreglo urgente (TikTok o
 * Flow que cambian su página) tardaba medio día en llegar a quien deja JARVIS abierto de fondo.
 */
const CADA = 3600_000
/**
 * Entre pregunta y pregunta, cada cuánto se mira solo cuál es la última (`/ultima` del cobro, en caché): si cambió, salió
 * una o se liberó para todos en un live, y se pregunta ya.
 */
const VISTAZO = 5 * 60_000
/** Cada cuánto se mira si cambió la clave de JARVIS (se escribió la de un apoyo): el servidor la da sin salir a internet. */
const CLAVE_NUEVA = 60_000
/**
 * Si la descarga pasa este tiempo sin avanzar, está muerta: al irse el internet, la de Electron no siempre falla, se
 * queda esperando para siempre. Se corta y empieza otra.
 */
const ATORADA = 30_000
/** Tras un fallo, cuánto se espera para volver a intentar; sin internet, se espera a que vuelva. */
const REINTENTO = 5000
/** Fallos seguidos con internet y sin avanzar nada antes de decirlo y dejar el botón otra vez. */
const INTENTOS = 5

let ventana: BrowserWindow | undefined
let servidor: ChildProcess | undefined
let registro: WriteStream | undefined
/** El servidor ya dijo «JARVIS en …»: la ventana puede cargar la interfaz. */
let listo = !!SOLO_VENTANA
let cerrando = false
/** Llevando lo pesado a otro disco (`llevar`): el servidor está parado y JARVIS no se deja cerrar. */
let mudando = false
let actualizacion: ActualizacionJARVIS = { actual: app.getVersion(), ...(A_MANO && { aMano: true }) }
/** La descarga en curso: cancelarla la da por muerta. */
let bajada: CancellationToken | undefined
/** La versión del instalador que ya está bajado, que puede no ser la última que se anunció. */
let lista: string | undefined
let avanzo = 0
let fallos = 0
/** La primera pregunta por la versión nueva: la interfaz la espera, o no la vería hasta su siguiente vuelta. */
let primera: Promise<unknown> = Promise.resolve()
/** Se cumple cuando el servidor ya escucha (`marcarListo`): antes no da la clave con que se pregunta por lo nuevo. */
let avisarListo = () => {}
const servidorListo = new Promise<void>((ok) => (avisarListo = ok))

// Su propio nombre ante Windows: la ventana se junta con el acceso anclado y los avisos salen a nombre de JARVIS.
app.setAppUserModelId(SOLO_VENTANA ? 'JARVIS.Dev' : 'JARVIS.App')
app.setPath('userData', join(APP, 'data', 'ventana'))
nativeTheme.themeSource = pintura().claro ? 'light' : 'dark'

if (!app.requestSingleInstanceLock()) app.quit()
else {
  mudarPerfil()
  app.on('second-instance', () => abrir())
  app.on('activate', () => abrir())
  // Sin ventanas, JARVIS se cierra entera, también en Mac: el servidor y lo que lanzó se detienen (`before-quit`). La que
  // queda de fondo (`alFondo`) no se cierra: solo se esconde.
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', (e) => {
    if (mudando) return e.preventDefault()
    cerrando = true
    detener()
  })
  ipcMain.on('traer', () => ventana && traer(ventana))
  ipcMain.on('pintar', (_e, fondo: unknown, claro: unknown) => pintar(fondo, claro === true))
  // Modo reunión: con la llamada delante, la ventana de JARVIS queda tapada; sin esto, Chromium la frena y deja de oír.
  ipcMain.on('despierta', (e, si: unknown) => e.sender.setBackgroundThrottling(si !== true))
  // La burbuja flotante (como Siri): con la ventana escondida, JARVIS se ve y se oye encima de todo.
  iniciarBurbuja(() => abrir())
  ipcMain.on('burbuja', (_e, est: EstadoBurbuja) => {
    if (!est || typeof est !== 'object') return
    const escondida = !ventana || ventana.isDestroyed() || !ventana.isVisible() || ventana.isMinimized()
    estadoBurbuja(est, escondida)
  })
  // JARVIS entra a Google Meet por link, como participante (reunion.ts).
  iniciarReunion()
  // «Escuchar siempre» (como Siri): arranca con el sistema, junto al reloj.
  ipcMain.handle('siempre', (_e, si?: unknown) => {
    if (typeof si === 'boolean' && (WINDOWS || MAC)) ponerSiempre(si)
    return { disponible: WINDOWS || MAC, activo: (WINDOWS || MAC) && siempre() }
  })
  ipcMain.handle('actualizacion', async () => {
    await primera
    return actualizacion
  })
  ipcMain.handle('actualizar', () => actualizar())
  ipcMain.handle('anclada', () => anclada())
  ipcMain.handle('anclar', () => anclar())
  ipcMain.handle('disco:donde', () => (SOLO_VENTANA ? null : donde(APP)))
  ipcMain.handle('disco:llevar', () => llevar())
  void app.whenReady().then(iniciar)
}

/** Si quien usa JARVIS pidió actualizar (entonces se pone al terminar de bajar); si no, se pone al cerrar JARVIS. */
let pidioActualizar = false
/** Pregunta ya por una versión nueva, sin esperar la vuelta de cada hora; la pone `actualizaciones`. */
let buscarVersion: (() => Promise<void>) | undefined

/** «Actualizar»: baja la versión nueva (o, en un Mac sin firma, abre su descarga). Lo pide la interfaz de la ventana o la web. */
function actualizar() {
  // Aún no sabe de ninguna: la busca ahora. Si hay, baja sola y sale el botón para ponerla.
  if (!actualizacion.nueva) {
    void buscarVersion?.()
    return actualizacion
  }
  pidioActualizar = true
  if (A_MANO) fuera(PAGINA_DESCARGAS)
  else if (actualizacion.avance === 1) {
    // Ya se bajó sola: se pone ahora. En silencio: con ventanas, el instalador se quedaba en «JARVIS está listo» hasta
    // que alguien pulsara Terminar, y JARVIS no volvía (16 dic, con la computadora bloqueada de noche).
    ponerVersion()
  } else if (actualizacion.nueva && actualizacion.avance === undefined) {
    actualizacion = { ...actualizacion, avance: 0, error: undefined }
    fallos = 0
    bajar()
  }
  return actualizacion
}

async function iniciar() {
  permisos()
  Menu.setApplicationMenu(menu())
  iniciarNavegador(APP, {
    actualizacion: async () => (await primera, actualizacion),
    actualizar,
    // Cuántos segundos lleva la computadora sin que nadie toque el teclado ni el ratón: el piloto espera a que no la uses.
    inactivo: () => powerMonitor.getSystemIdleTime()
  })
  abrir()
  if (SOLO_VENTANA) return
  mkdirSync(join(APP, 'data'), { recursive: true })
  // El de la vez pasada se guarda: si JARVIS se reinicia tras una falla, ahí sigue lo que pasó.
  try { renameSync(REGISTRO, REGISTRO.replace(/\.log$/, '-anterior.log')) } catch { /* la primera vez no hay */ }
  registro = createWriteStream(REGISTRO)
  // Con su marca UTF-8 al principio, el Bloc de notas y PowerShell leen bien los acentos («oído», no «oÃdo»).
  registro.write('\ufeff')
  process.on('uncaughtException', (e) => anotar(e.stack ?? e.message))
  try {
    recuperar(pesadas(APP))
    // Instalada en otro disco que el de tu usuario: la IA local y lo demás pesado nacen allí, junto a la app.
    if (WINDOWS) junto(APP, pesadas(APP))
  } catch (e) {
    anotar(`No se pudo poner lo pesado junto a JARVIS: ${e instanceof Error ? e.message : e}`)
  }
  try {
    if (!WINDOWS) await prepararApp()
    await prepararSkills()
  } catch (e) {
    anotar(`No se pudo poner esta versión de JARVIS: ${e instanceof Error ? e.message : e}`)
  }
  arrancar()
  actualizaciones()
}

/** La ventana, o al frente si ya está. Se enseña en cuanto se pide y carga la interfaz cuando el servidor contesta. */
function abrir() {
  if (ventana) return traer(ventana)
  const { maximizada, ...medidas } = lugar()
  const { fondo } = pintura()
  const v = new BrowserWindow({
    ...medidas,
    title: 'JARVIS',
    show: false,
    backgroundColor: fondo,
    // En Windows 11, la barra de título y el borde del color de JARVIS (Electron los vuelve a pintar al enfocarla). En
    // Windows 10 solo se oscurecen.
    accentColor: fondo,
    // La compilada lleva el logo en JARVIS.exe y en JARVIS.app; en el repo es electron.exe, con el suyo. Linux lo pide siempre.
    icon: MAC || (WINDOWS && app.isPackaged) ? undefined : app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(APP, 'assets', WINDOWS ? 'icon.ico' : 'icon.png'),
    webPreferences: { preload: join(__dirname, 'preload.cjs'), sandbox: true, autoplayPolicy: 'no-user-gesture-required' }
  })
  ventana = v
  v.setMenuBarVisibility(false)
  enlaces(v.webContents)
  ventanaDelNavegador(v)
  v.webContents.on('context-menu', (_e, p) => {
    const opciones = opcionesClicDerecho(v.webContents, p)
    if (opciones.length) Menu.buildFromTemplate(opciones).popup({ window: v })
  })
  // Si la interfaz se cae, se recarga. Si se cae una y otra vez, recargarla sin parar solo calentaba la máquina: tras la
  // tercera en un minuto se avisa, y Ctrl+R la vuelve a cargar.
  let caidas: number[] = []
  v.webContents.on('render-process-gone', (_e, d) => {
    if (d.reason === 'clean-exit') return
    caidas = [...caidas.filter((t) => Date.now() - t < 60_000), Date.now()]
    if (caidas.length <= 3) v.reload()
    else if (caidas.length === 4 && !NUBE) dialog.showErrorBox('JARVIS', 'La ventana se cerró varias veces seguidas. Recárgala con Ctrl+R: los agentes y tus archivos siguen trabajando.')
  })
  v.on('close', (e) => {
    if (mudando) {
      e.preventDefault()
      return void dialog.showMessageBox(v, { type: 'info', title: 'JARVIS', message: 'Espera a que JARVIS acabe de mover tus cosas.', detail: 'Si se cierra a medias, tus videos quedarían partidos entre los dos discos.', noLink: true })
    }
    // Solo si el servidor es de esta ventana: si no (el repo, o JARVIS ya abierta de otra forma), cerrarla no detiene nada.
    if (servidor && !cerrando && !existsSync(SIN_AVISO)) {
      e.preventDefault()
      void avisarAlCerrar(v)
    } else if (servidor && !cerrando && alCerrar() === 'fondo') {
      e.preventDefault()
      guardarLugar(v)
      void alFondo(v)
    } else guardarLugar(v)
  })
  v.on('closed', () => (ventana = undefined))
  // Que siga oyendo «Oye JARVIS» aunque esté tapada, minimizada o junto al reloj (como Siri): sin esto Chromium frena
  // sus relojes. La escena 3D se pausa mientras no se ve (`jarvis:fondo`), para no gastar la tarjeta de video.
  v.webContents.setBackgroundThrottling(false)
  const deFondo = (si: boolean) => () => { if (!v.isDestroyed()) v.webContents.send('jarvis:fondo', si) }
  v.on('hide', deFondo(true))
  v.on('minimize', deFondo(true))
  v.on('show', deFondo(false))
  v.on('restore', deFondo(false))
  if (maximizada) v.maximize()
  // Arrancó con Windows («Escuchar siempre»): directo junto al reloj, escuchando, sin enseñar la ventana.
  if (empezarDeFondo) {
    empezarDeFondo = false
    void alFondo(v)
  } else v.show()
  if (listo) void v.loadURL(URL_JARVIS)
}

let avisando = false

/** Lo elegido para siempre al cerrar: 'fondo' (junto al reloj) o 'cerrar'. Un aviso marcado antes de existir «de fondo» cierra. */
function alCerrar(): 'fondo' | 'cerrar' {
  try {
    return JSON.parse(readFileSync(SIN_AVISO, 'utf8')).accion === 'fondo' ? 'fondo' : 'cerrar'
  } catch {
    return 'cerrar'
  }
}

/** Qué pasa al cerrar la ventana, hasta que marques «No volver a mostrar». */
async function avisarAlCerrar(v: BrowserWindow) {
  if (avisando) return
  avisando = true
  const { response, checkboxChecked } = await dialog.showMessageBox(v, {
    type: 'question',
    title: 'JARVIS',
    message: '¿Dejar a JARVIS trabajando de fondo?',
    detail:
      'De fondo sigue publicando lo programado y el piloto automático hace sus videos. Para hablarle, ábrelo desde su icono junto al reloj. Si lo cierras, se detiene todo, también los videos a medias.',
    buttons: ['Seguir de fondo', 'Cerrar JARVIS', 'Cancelar'],
    defaultId: 0,
    cancelId: 2,
    // Botones normales: si no, Windows los pinta como enlaces grandes con flecha.
    noLink: true,
    checkboxLabel: 'No volver a preguntar'
  })
  avisando = false
  if (response === 2) return
  if (checkboxChecked) {
    try {
      guardar(SIN_AVISO, JSON.stringify({ accion: response === 0 ? 'fondo' : 'cerrar' }))
    } catch {
      // Se vuelve a preguntar la próxima vez.
    }
  }
  guardarLugar(v)
  if (response === 0) return void alFondo(v)
  cerrando = true
  v.close()
}

/** JARVIS se abrió solo al iniciar Windows (`--fondo`): empieza escondido, escuchando. */
let empezarDeFondo = process.argv.includes('--fondo')

/** «Escuchar siempre»: JARVIS arranca con Windows (o la sesión del Mac) junto al reloj, listo para «Oye JARVIS». */
const siempre = () => app.getLoginItemSettings({ args: ['--fondo'] }).openAtLogin
function ponerSiempre(si: boolean) {
  app.setLoginItemSettings({ openAtLogin: si, args: ['--fondo'] })
  bandeja?.setContextMenu(menuBandeja())
}

let bandeja: Tray | undefined
/** Mientras se busca el icono: dos cierres seguidos no ponen dos iconos. */
let poniendoBandeja = false

/** Esconde la ventana y deja a JARVIS en la bandeja, junto al reloj: el servidor y lo programado siguen. */
async function alFondo(v: BrowserWindow) {
  v.hide()
  if (bandeja || poniendoBandeja) return
  poniendoBandeja = true
  const icono = WINDOWS && app.isPackaged
    ? await app.getFileIcon(process.execPath, { size: 'small' })
    : nativeImage.createFromPath(app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(APP, 'assets', 'icon.png')).resize({ width: 16, height: 16 })
  bandeja = new Tray(icono)
  bandeja.setToolTip('JARVIS sigue trabajando y escuchando')
  bandeja.setContextMenu(menuBandeja())
  bandeja.on('click', () => abrir())
}

function menuBandeja() {
  return Menu.buildFromTemplate([
    { label: 'Abrir JARVIS', click: () => abrir() },
    ...(WINDOWS || MAC
      ? [{
          label: WINDOWS ? 'Escuchar siempre (abrir al iniciar Windows)' : 'Escuchar siempre (abrir al iniciar sesión)',
          type: 'checkbox' as const,
          checked: siempre(),
          click: (item: Electron.MenuItem) => ponerSiempre(item.checked)
        }]
      : []),
    { type: 'separator' },
    { label: 'Cerrar JARVIS', click: () => { cerrando = true; app.quit() } }
  ])
}

/** Al frente, como estaba antes de minimizarla. */
function traer(v: BrowserWindow) {
  if (v.isMinimized()) v.restore()
  v.show()
  v.focus()
}

/** Dónde se dejó la ventana; la primera vez, o en una pantalla que ya no está, centrada. */
function lugar(): { x?: number; y?: number; width: number; height: number; maximizada?: boolean } {
  try {
    const l = JSON.parse(readFileSync(LUGAR, 'utf8'))
    const visible = screen.getAllDisplays().some(({ workArea: a }) => l.x < a.x + a.width && l.x + l.width > a.x && l.y < a.y + a.height && l.y + l.height > a.y)
    if (visible) return l
  } catch {
    // La primera vez.
  }
  const { width, height } = screen.getPrimaryDisplay().workAreaSize
  return { width: Math.round((width * 4) / 5), height: Math.round((height * 5) / 6) }
}

function pintura(): { fondo: string; claro: boolean } {
  try {
    const p = JSON.parse(readFileSync(PINTURA, 'utf8'))
    if (COLOR.test(p.fondo)) return { fondo: p.fondo, claro: p.claro === true }
  } catch {
    // Con el tema de siempre.
  }
  return { fondo: FONDO, claro: false }
}

/** La interfaz cambió de tema: la barra de título, el borde y lo que se ve antes de cargar, de su color. */
function pintar(fondo: unknown, claro: boolean) {
  if (typeof fondo !== 'string' || !COLOR.test(fondo)) return
  nativeTheme.themeSource = claro ? 'light' : 'dark'
  if (ventana) {
    ventana.setBackgroundColor(fondo)
    if (WINDOWS) ventana.setAccentColor(fondo)
  }
  const antes = pintura()
  if (antes.fondo === fondo && antes.claro === claro) return
  try {
    guardar(PINTURA, JSON.stringify({ fondo, claro }))
  } catch {
    // La siguiente vez abre oscura un instante.
  }
}

function guardarLugar(v: BrowserWindow) {
  const { x, y, width, height } = v.getNormalBounds()
  try {
    guardar(LUGAR, JSON.stringify({ x, y, width, height, maximizada: v.isMaximized() }))
  } catch {
    // Se abrirá centrada.
  }
}

const propia = (url: string) => url === URL_JARVIS || url.startsWith(`${URL_JARVIS}/`)

/** En tu navegador (el elegido en Opciones → Equipo → Navegador; si no hay ninguno, el predeterminado). Solo http y https. */
function fuera(url: string) {
  try {
    const u = new URL(url)
    if ((u.protocol === 'http:' || u.protocol === 'https:') && !abrirEnElNavegador(u.href)) void shell.openExternal(u.href)
  } catch {
    // No era una dirección.
  }
}

/**
 * Lo de fuera, al navegador: un enlace que abre otra pestaña, `window.open` o uno que cambiaría esta página. Lo que abre
 * una pestaña vacía en el clic y le pone la dirección después (el pago, autorizar Codex o YouTube) recibe una ventana
 * oculta que manda esa dirección al navegador y se cierra.
 */
function enlaces(wc: WebContents) {
  wc.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank') return { action: 'allow', overrideBrowserWindowOptions: { show: false } }
    fuera(url)
    return { action: 'deny' }
  })
  wc.on('did-create-window', (hija) => {
    hija.webContents.on('will-navigate', (e, url) => {
      e.preventDefault()
      fuera(url)
      hija.close()
    })
    setTimeout(() => hija.isDestroyed() || hija.close(), 10 * 60_000)
  })
  wc.on('will-navigate', (e, url) => {
    if (propia(url)) return
    e.preventDefault()
    fuera(url)
  })
}

/** Lo que pide la interfaz (avisos, portapapeles, micrófono) se da sin preguntar: es JARVIS. A nadie más. */
function permisos() {
  session.defaultSession.setPermissionRequestHandler((_wc, _permiso, responder, d) => responder(propia(d.requestingUrl)))
  session.defaultSession.setPermissionCheckHandler((_wc, _permiso, origen) => propia(origen))
  // Modo reunión: escuchar lo que suena en la computadora (la otra persona de la videollamada). En Windows, el audio del
  // sistema sale con la pantalla («loopback»); la imagen no se usa. En Mac y Linux no hay audio del sistema así.
  session.defaultSession.setDisplayMediaRequestHandler((pedido, responder) => {
    if (!propia(pedido.frame?.url ?? pedido.securityOrigin ?? '')) return responder({})
    desktopCapturer.getSources({ types: ['screen'] })
      .then((pantallas) => responder(pantallas[0] ? { video: pantallas[0], ...(process.platform === 'win32' ? { audio: 'loopback' as const } : {}) } : {}))
      .catch(() => responder({}))
  })
}

/**
 * Editar y Ver, con sus atajos (recargar, el zoom, las herramientas de desarrollo). En Windows no se ve; en Mac es la barra
 * de arriba, con el de la app y el de la ventana.
 */
function menu() {
  const mac = process.platform === 'darwin'
  return Menu.buildFromTemplate([...(mac ? [{ role: 'appMenu' as const }] : []), { role: 'editMenu' }, { role: 'viewMenu' }, ...(mac ? [{ role: 'windowMenu' as const }] : [])])
}

/**
 * Fuera de Windows, el servidor y la interfaz de esta versión (resources/jarvis) pasan a `DATOS` al estrenarla: cada cosa
 * reemplaza a la de antes, y lo tuyo (data, trabajo, skills) se queda. Los enlaces de node_modules/.bin van tal cual:
 * resueltos, apuntarían dentro de la app, que en un AppImage cambia de sitio cada vez que se abre.
 */
async function prepararApp() {
  const marca = join(APP, 'data', 'skills.txt')
  if (existsSync(marca) && readFileSync(marca, 'utf8') === app.getVersion()) return
  const de = join(process.resourcesPath, 'jarvis')
  for (const cosa of readdirSync(de)) {
    rmSync(join(APP, cosa), { recursive: true, force: true })
    await cp(join(de, cosa), join(APP, cosa), { recursive: true, verbatimSymlinks: true })
  }
  // La copia hereda la marca de «bajado de internet» del .dmg, y macOS revisaría uno a uno los programas de los paquetes
  // (Claude Code, Codex) al lanzarlos: ya se revisó JARVIS al abrirla.
  if (MAC) spawnSync('xattr', ['-dr', 'com.apple.quarantine', join(APP, 'node_modules')])
}

/**
 * Las skills viajan en resources\skills y se ponen en app\skills al estrenar cada versión, como hacía el instalador de
 * antes: lo que cada skill guarda de los tuyos (las huellas, el banco de temas, la biblioteca 3D) se queda. Los modelos
 * 3D del dueño de JARVIS que traían las versiones de antes (la moneda incluida) se van, menos los que cambiaste
 * (`MODELOS_VIEJOS`). Lo que cambiaste en las skills se pisa, pero antes se copia a `data/skills-tuyas`
 * (`respaldarCambios`). Lo que la versión de antes traía y esta ya no se va, si no lo cambiaste (`quitarViejos`). Un
 * estilo que esta versión cambia a fondo (`cambio` en su card) se guarda antes como estaba (`guardarAnteriores`).
 */
async function prepararSkills() {
  const marca = join(APP, 'data', 'skills.txt')
  if (existsSync(marca) && readFileSync(marca, 'utf8') === app.getVersion()) return
  const antes = originalesDeAntes()
  respaldarCambios(antes)
  // Lo que esta versión cambia a fondo (`cambio` en su card), antes de pisarlo: quien lo usaba puede quedarse con el de antes.
  try {
    guardarAnteriores({ cards: JSON.parse(readFileSync(join(APP, 'cards.json'), 'utf8')), skills: join(APP, 'skills'), nuevas: join(process.resourcesPath, 'skills'), datos: join(APP, 'data'), originales: antes })
  } catch (e) {
    anotar(`No se pudieron guardar los estilos de antes: ${e instanceof Error ? e.message : e}`)
  }
  await cp(join(process.resourcesPath, 'skills'), join(APP, 'skills'), { recursive: true })
  // Lo que la versión de antes traía y esta ya no, si sigue como llegó: si no, se quedaría para siempre.
  quitarViejos(antes, join(process.resourcesPath, 'skills'), join(APP, 'skills'))
  guardar(join(APP, 'data', 'skills-originales.json'), JSON.stringify(huellas(join(process.resourcesPath, 'skills'))))
  // Las skills de las versiones de antes llevaban una bitácora que ya no se usa.
  for (const s of readdirSync(join(APP, 'skills'))) rmSync(join(APP, 'skills', s, 'BITACORA.md'), { force: true })
  const modelos = join(APP, 'skills', 'modelos-3d', 'modelos')
  for (const [id, huellas] of Object.entries(MODELOS_VIEJOS)) {
    try {
      const fuente = readFileSync(join(modelos, id, `${id}.tsx`), 'utf8').replaceAll('\r\n', '\n')
      if (huellas.includes(createHash('sha256').update(fuente).digest('hex').slice(0, 16))) rmSync(join(modelos, id), { recursive: true, force: true })
    } catch {
      // No está: nunca llegó o ya se fue.
    }
  }
  writeFileSync(marca, app.getVersion())
}

/** Las huellas de las skills como las trajo la versión de antes (`data/skills-originales.json`); vacía si es de antes de la lista. */
function originalesDeAntes(): Record<string, string> {
  try {
    return JSON.parse(readFileSync(join(APP, 'data', 'skills-originales.json'), 'utf8'))
  } catch {
    return {}
  }
}

/**
 * Antes de poner las skills de esta versión, lo que cambiaste en las de antes y que esta pisaría se copia a
 * `data/skills-tuyas/<fecha> antes de la <versión>`. Es tuyo lo que no es como lo trajo su versión (`antes`); viniendo
 * de una sin esa lista, todo lo que esta pisaría con otra cosa, que puede ser tuyo. Si la copia falla, no se pisa nada
 * (`prepararSkills` lo vuelve a intentar al abrir otra vez).
 */
function respaldarCambios(antes: Record<string, string>) {
  const nuevas = join(process.resourcesPath, 'skills')
  const cambios = archivos(nuevas).flatMap((r) => {
    const f = join(APP, 'skills', r)
    if (!existsSync(f)) return []
    const h = huella(f)
    return h === huella(join(nuevas, r)) || h === antes[r] ? [] : [{ skill: r.split('/')[0], archivo: r.slice(r.indexOf('/') + 1) }]
  })
  respaldar(cambios, (s) => join(APP, 'skills', s), join(APP, 'data', 'skills-tuyas', nombreCopia(`antes de la ${app.getVersion()}`)))
}

/**
 * Hasta la 0.2.5 la ventana era WebView2, con su perfil en este mismo sitio: lo que guardó la interfaz (los borradores, lo
 * que elegiste) pasa al de Electron. Antes de abrirlo, que después ya no se puede.
 */
function mudarPerfil() {
  const perfil = app.getPath('userData')
  const viejo = join(perfil, 'EBWebView')
  if (!existsSync(viejo)) return
  const guardado = join(viejo, 'Default', 'Local Storage')
  try {
    if (existsSync(guardado) && !existsSync(join(perfil, 'Local Storage'))) cpSync(guardado, join(perfil, 'Local Storage'), { recursive: true })
    rmSync(viejo, { recursive: true, force: true })
    rmSync(join(APP, 'data', 'ventana.txt'), { force: true })
  } catch {
    // Es comodidad: sin ella, la interfaz empieza de cero.
  }
}

/** El servidor, sin consola. Lo que dice queda en app\data\jarvis.log. */
function arrancar() {
  const node = WINDOWS ? join(RAIZ, 'node', 'node.exe') : join(process.resourcesPath, 'node', 'bin', 'node')
  // La ventana la pone este proceso, no start.mjs. Fuera de Windows, en su propio grupo, para cerrarlo con lo que lanzó.
  // Con las skills como las trae esta versión, para «Volver a la original» (server/originales.ts).
  // Lo que dice Python (el oído, las skills) sale en UTF-8 y no con la página de códigos de Windows.
  const env = { ...process.env, JARVIS_SKILLS_ORIGINALES: join(process.resourcesPath, 'skills'), PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }
  const s = spawn(node, ['scripts/start.mjs', '--no-open'], { cwd: APP, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' })
  servidor = s
  s.stdout!.on('data', escribir)
  s.stderr!.on('data', escribir)
  s.on('error', (e) => {
    if (NUBE) anotar(`No se pudo abrir JARVIS: ${e.message}`)
    else dialog.showErrorBox('JARVIS', `No se pudo abrir JARVIS: ${e.message}`)
    salir()
  })
  // Solo el que sigue siendo el de JARVIS: el que se paró para mudarse ya no cuenta.
  s.on('exit', (codigo) => s === servidor && termino(codigo))
}

function escribir(d: Buffer) {
  registro?.write(d)
  // Lo que escribe el servidor al quedar escuchando (server/index.ts).
  if (!listo && String(d).includes('JARVIS en ')) marcarListo()
}

function marcarListo() {
  listo = true
  avisarListo()
  void ventana?.loadURL(URL_JARVIS)
  if (!SOLO_VENTANA && !vigilando) {
    vigilando = setInterval(() => void vigilarFondo(), 60_000)
    void vigilarFondo()
  }
}

let vigilando: ReturnType<typeof setInterval> | undefined
/** El bloqueo de la suspensión mientras algo trabaja, o `null`. */
let despierto: number | null = null
/** Ya se encendió «Escuchar siempre» por el piloto: si después lo apagas en la bandeja, no se vuelve a encender. */
const ARRANQUE_POR_PILOTO = join(APP, 'data', 'arranque-por-piloto.json')

/**
 * Lo que pasa aunque nadie mire (el piloto hace sus videos de noche, Redes los sube a TikTok) necesita la computadora
 * despierta y a JARVIS abierto. Mientras algo trabaja (`/api/ocupado`) o al piloto le faltan videos, no se suspende: antes la
 * computadora se dormía a medio video y todo esperaba a que volvieras. Y con el piloto automático encendido, JARVIS
 * arranca con la computadora, de fondo (una sola vez: la bandeja lo deja apagar).
 */
async function vigilarFondo() {
  const pedir = <T>(ruta: string) => net.fetch(`${URL_JARVIS}${ruta}`).then((r) => r.json() as Promise<T>)
  const ocupado = await pedir<{ ocupado: string | null }>('/api/ocupado').then((r) => !!r.ocupado, () => false)
  // Una versión ya bajada se pone sola cuando nadie usa la computadora (10 min) y nada trabaja, y JARVIS vuelve.
  // No en los primeros minutos tras abrir: al volver de la suspensión la computadora ya lleva rato «sin usar», y el 21 dic
  // se instaló a los segundos de arrancar, con todo abriéndose, y la instalación quedó a medias (JARVIS no volvió a abrir).
  const sinUsar = powerMonitor.getSystemIdleTime() >= 10 * 60 && Date.now() - ABIERTO >= 10 * 60_000
  if (!A_MANO && !ocupado && actualizacion.avance === 1 && sinUsar) {
    anotar('Pongo la versión nueva: nadie usa la computadora y nada trabaja.')
    ponerVersion()
    return
  }
  const auto = await pedir<{ espera?: string; config?: { auto?: { encendido?: boolean } } }>('/api/piloto').catch(() => undefined)
  // Enchufada y con videos por hacer, tampoco se duerme: el piloto espera a que dejes de usarla, y dormida nunca llegaba.
  const faltan = !!auto?.config?.auto?.encendido && /^Esperando/.test(auto.espera ?? '') && !powerMonitor.isOnBatteryPower()
  if ((ocupado || faltan) && despierto === null) despierto = powerSaveBlocker.start('prevent-app-suspension')
  else if (!ocupado && !faltan && despierto !== null) {
    powerSaveBlocker.stop(despierto)
    despierto = null
  }
  if (!(WINDOWS || MAC) || !app.isPackaged || existsSync(ARRANQUE_POR_PILOTO)) return
  if (!auto?.config?.auto?.encendido) return
  if (!siempre()) {
    ponerSiempre(true)
    anotar('Piloto automático encendido: JARVIS arranca con la computadora, de fondo.')
  }
  try {
    guardar(ARRANQUE_POR_PILOTO, JSON.stringify({ desde: new Date().toISOString() }))
  } catch {
    // Se vuelve a mirar en la próxima vuelta.
  }
}

/**
 * start.mjs terminó solo. Con 0, JARVIS ya corría (abierta de otra forma): queda su ventana, y al cerrarla se sale. Si no,
 * el servidor se cayó tres veces seguidas.
 */
function termino(codigo: number | null) {
  servidor = undefined
  if (cerrando) return
  if (codigo === 0) {
    marcarListo()
    if (!ventana) app.quit()
    return
  }
  if (NUBE) return (anotar('El servidor se cayó: JARVIS sale y la nube la vuelve a abrir'), app.exit(1))
  dialog.showMessageBoxSync({ type: 'warning', title: 'JARVIS', message: 'JARVIS se cerró.', detail: `Lo que pasó está en el registro:\n${REGISTRO}` })
  salir()
}

/** El servidor y lo que lanzó (start.mjs, los agentes, el radar…). */
function detener() {
  const pid = servidor?.pid
  servidor = undefined
  if (!pid) return
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true })
  else {
    try {
      process.kill(-pid, 'SIGTERM')
    } catch {
      // Ya había salido.
    }
  }
}

/** Cuándo abrió JARVIS: la versión nueva no se pone sola antes de que lleve un rato abierto. */
const ABIERTO = Date.now()

/**
 * Pone la versión bajada: cierra el servidor y todo lo que abrió, y espera a que Windows suelte sus archivos antes de lanzar
 * el instalador, que si encuentra alguno en uso se corta a medias. Durante cerca de un minuto JARVIS.exe no está, y quien
 * abre su acceso directo ve «Se cambió o se movió el elemento "JARVIS.exe"» (28 dic): por eso se avisa antes.
 */
function ponerVersion() {
  cerrando = true
  if (Notification.isSupported()) new Notification({ title: 'JARVIS se está actualizando', body: 'Se abre solo en un minuto. No hace falta que lo abras tú.' }).show()
  detener()
  setTimeout(() => autoUpdater.quitAndInstall(true, true), 5000)
}

function salir() {
  cerrando = true
  detener()
  app.quit()
}

/**
 * Baja la versión nueva. Si se cae (sin internet, o atorada y cortada), vuelve a empezar sola en cuanto hay internet: no
 * hace falta pulsar otra vez «Actualizar». Solo tras varios fallos seguidos con internet lo dice y deja el botón.
 */
function bajar() {
  const t = (bajada = new CancellationToken())
  avanzo = Date.now()
  autoUpdater.downloadUpdate(t).catch((e: Error) => {
    if (bajada !== t) return
    // Bajó entera y su firma no pasa: volver a bajarla daría lo mismo. Se pone a mano, encima, sin perder nada.
    if (/not signed by the application owner/.test(e.message)) {
      bajada = undefined
      actualizacion = { ...actualizacion, avance: undefined, sinRed: undefined, error: `Esta versión no se puede poner sola. Bájala de ${PAGINA_DESCARGAS} e instálala encima de la que tienes: tus cosas se quedan.` }
      return
    }
    const enLinea = net.isOnline()
    if (enLinea && !t.cancelled && ++fallos >= INTENTOS) {
      bajada = undefined
      actualizacion = { ...actualizacion, avance: undefined, sinRed: undefined, error: `No se pudo bajar la versión nueva: ${e.message}. Intenta otra vez.` }
      return
    }
    actualizacion = { ...actualizacion, avance: 0, sinRed: !enLinea || undefined }
    const otra = () => (net.isOnline() ? bajar() : setTimeout(otra, REINTENTO))
    setTimeout(otra, REINTENTO)
  })
}

/**
 * El instalador de la versión puesta (installer.exe, que deja ahí el instalador) es de donde salen los pedazos que no
 * cambian. Hay limpiadores de Windows (el Sensor de almacenamiento, los antivirus) que lo borran, y sin él se baja el
 * instalador entero: cientos de MB en vez de unos pocos. Se guarda un enlace duro en app\data, que no ocupa más disco,
 * y desde ahí se repone. En Mac y Linux los pedazos salen de la app misma, que nadie limpia.
 */
function guardarInstalador(cache: string) {
  const puesto = join(cache, 'installer.exe')
  const datos = join(APP, 'data')
  const copia = `instalador-${app.getVersion()}.exe`
  const mismo = (a: string, b: string) => statSync(a, { bigint: true }).ino === statSync(b, { bigint: true }).ino
  try {
    if (existsSync(puesto)) {
      if (!existsSync(join(datos, copia)) || !mismo(puesto, join(datos, copia))) {
        rmSync(join(datos, copia), { force: true })
        linkSync(puesto, join(datos, copia))
      }
    } else if (existsSync(join(datos, copia))) {
      linkSync(join(datos, copia), puesto)
      anotar('El instalador de esta versión no estaba: se repuso')
    }
    for (const f of readdirSync(datos)) if (/^instalador-.+\.exe$/.test(f) && f !== copia) rmSync(join(datos, f), { force: true })
  } catch (e) {
    anotar(`No se pudo guardar el instalador de esta versión: ${e instanceof Error ? e.message : e}`)
  }
}

const gb = (b: number) => `${(b / 1e9).toFixed(1).replace('.', ',')} GB`

/**
 * Opciones → Equipo → Espacio en disco, «Cambiar de disco…»: eliges dónde, JARVIS para el servidor, lleva lo pesado allí
 * (electron/mudanza.ts) enseñando cuánto va, y vuelve a arrancar. Solo si nada trabaja. Devuelve por qué no, o nada.
 */
async function llevar(): Promise<{ error?: string }> {
  const v = ventana
  if (SOLO_VENTANA || !v || mudando) return { error: 'Solo se puede en la app instalada.' }
  const ocupado = await net
    .fetch(`${URL_JARVIS}/api/ocupado`)
    .then((r) => r.json() as Promise<{ ocupado: string | null }>)
    .then((r) => r.ocupado, () => null)
  if (ocupado) return { error: ocupado }
  const { canceled, filePaths } = await dialog.showOpenDialog(v, {
    title: '¿En qué disco o carpeta pongo tus videos y la IA local?',
    buttonLabel: 'Elegir',
    properties: ['openDirectory', 'createDirectory']
  })
  if (canceled || !filePaths[0]) return {}
  const lista = pesadas(APP)
  const prohibidas = [RAIZ, APP, process.resourcesPath]
  // Si la carpeta «JARVIS» de ahí es la instalación (instalada en D:\JARVIS y eliges D:\), va al lado.
  const opciones = [destinoDe(filePaths[0]), join(filePaths[0], 'JARVIS datos')]
  const destino = opciones.find((d) => !porQueNo(d, lista, prohibidas))
  if (!destino) return { error: porQueNo(opciones[0], lista, prohibidas) ?? undefined }
  const total = await porCopiar(destino, lista)
  if (total + 1e9 > libre(destino)) return { error: `En ese disco no cabe: hacen falta ${gb(total + 1e9)} y quedan ${gb(libre(destino))} libres.` }
  const { response } = await dialog.showMessageBox(v, {
    type: 'question',
    title: 'JARVIS',
    message: total ? `¿Llevar ${gb(total)} a ${destino}?` : `¿Poner tus videos y la IA local en ${destino}?`,
    detail:
      'Van tus videos, la IA local (el Python de JARVIS y sus modelos), los agentes y las dependencias de los videos; tus hilos se quedan. ' +
      'JARVIS se detiene mientras tanto y vuelve sola al acabar. No apagues la computadora ni desconectes el disco.',
    buttons: ['Llevar', 'Cancelar'],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  })
  if (response !== 0) return {}
  mudando = true
  listo = false
  detener()
  let hechos = 0
  let visto = 0
  const decir = (texto: string) => void v.webContents.executeJavaScript(`document.getElementById('t').textContent = ${JSON.stringify(texto)}`).catch(() => {})
  await v.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(paginaMudanza(destino))}`).catch(() => {})
  let error: string | undefined
  try {
    await mudar(destino, lista, (bytes) => {
      hechos += bytes
      if (!total || Date.now() - visto < 500) return
      visto = Date.now()
      v.setProgressBar(Math.min(1, hechos / total))
      decir(`${gb(hechos)} de ${gb(total)}`)
    })
    anotar(`Lo pesado pasó a ${destino}`)
  } catch (e) {
    error = e instanceof Error ? e.message : String(e)
    anotar(`No se pudo llevar a ${destino}: ${error}`)
  } finally {
    mudando = false
    v.setProgressBar(-1)
  }
  decir('Volviendo a abrir JARVIS…')
  arrancar()
  if (error) void dialog.showMessageBox(v, { type: 'warning', title: 'JARVIS', message: 'No se pudo mover todo.', detail: `${error}\n\nLo que ya se movió funciona igual y lo demás sigue donde estaba: puedes volver a intentarlo.`, noLink: true })
  return {}
}

/** Lo que se ve mientras se mueve: el servidor está parado y la interfaz no carga. */
function paginaMudanza(destino: string) {
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
  return `<!doctype html><meta charset="utf-8"><title>JARVIS</title><style>
body{margin:0;height:100vh;display:grid;place-content:center;gap:8px;text-align:center;background:${FONDO};color:#ede6d6;font:15px system-ui,sans-serif}
p{margin:0}.m{color:#9a907f;font-size:13px}</style>
<p>Llevando tus videos y la IA local a ${esc(destino)}</p><p class="m" id="t">Empezando…</p>
<p class="m">No cierres JARVIS ni apagues la computadora.</p>`
}

function anotar(texto: unknown) {
  registro?.write(`[jarvis] ${texto}\n`)
}

/**
 * Las versiones nuevas, del cobro de JARVIS (`/actualizaciones`, lo que sube `npm run publicar`). Al abrir y cada 6 horas
 * pregunta, y antes si el vistazo de cada 5 minutos ve que cambió la última (la que el creador libera en un live llega
 * así); «Actualizar» (web/src/Actualizar.tsx) la baja, entera en Windows y por diferencias en Mac y Linux.
 * Luego cierra JARVIS, el instalador la pone y la vuelve a abrir.
 */
function actualizaciones() {
  // La versión que se bajó la última vez ya está puesta: su instalador sobra. El de esta versión se queda aparte
  // (installer.exe), que es de donde salen los pedazos que no cambian.
  const cache = WINDOWS && process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'jarvis-updater') : undefined
  try {
    if (cache) rmSync(join(cache, 'pending'), { recursive: true, force: true })
  } catch {
    // Aún lo usa el instalador, que acaba de abrir esta versión: se quita la próxima vez.
  }
  if (cache) guardarInstalador(cache)
  autoUpdater.autoDownload = false
  // Las versiones nuevas se bajan solas y se ponen cuando no usas la computadora y nada trabaja (`vigilarFondo`), o al
  // pulsar «Actualizar», y JARVIS vuelve a abrirse. Al cerrarla ya no: se instalaba sin volver a abrirse, y si la abrías
  // mientras tanto no arrancaba (16 dic).
  autoUpdater.autoInstallOnAppQuit = false
  // El ZIP de Windows evita Nsis7z (scripts/instalador-config.ts) y no lleva mapa de bloques.
  autoUpdater.disableDifferentialDownload = WINDOWS
  autoUpdater.logger = { info: anotar, warn: anotar, error: anotar }
  autoUpdater.on('update-available', (i) => {
    // Lo que trae, en un renglón (novedad.txt al compilarla).
    const notas = typeof i.releaseNotes === 'string' ? i.releaseNotes : i.releaseNotes?.[0]?.note
    actualizacion = { ...actualizacion, nueva: i.version, novedad: notas?.split('\n')[0].trim() || undefined }
    // Salió otra después de la que ya estaba bajada: se baja esa. El 28 dic el botón decía «2.4.2» y puso la 2.4.0, que era
    // el instalador que había.
    const otra = actualizacion.avance === 1 && lista !== i.version
    if (!A_MANO && (actualizacion.avance === undefined || otra) && !bajada) {
      actualizacion = { ...actualizacion, avance: 0, error: undefined }
      fallos = 0
      bajar()
    }
  })
  autoUpdater.on('download-progress', (p) => {
    avanzo = Date.now()
    fallos = 0
    actualizacion = { ...actualizacion, avance: Math.min(0.99, p.percent / 100), sinRed: undefined }
  })
  autoUpdater.on('update-downloaded', (i) => {
    bajada = undefined
    lista = i.version
    // Mientras bajaba se anunció otra más nueva: se sigue con esa.
    if (actualizacion.nueva && actualizacion.nueva !== i.version) {
      actualizacion = { ...actualizacion, avance: 0 }
      return bajar()
    }
    actualizacion = { ...actualizacion, avance: 1 }
    // Bajada sola, de fondo: se pone al cerrar JARVIS, sin cortar lo que está haciendo. Si la pidió, ahora.
    if (!pidioActualizar) return
    ponerVersion()
  })
  // Sin internet al preguntar: se vuelve a preguntar en la próxima vuelta. Al bajar, los fallos los ve bajar().
  autoUpdater.on('error', (e) => bajada && anotar(`La descarga falló: ${e.message}`))
  setInterval(() => {
    if (!bajada || bajada.cancelled || Date.now() - avanzo < ATORADA) return
    anotar('La descarga no avanza: se empieza otra')
    bajada.cancel()
  }, REINTENTO)
  const credencial = () =>
    fetch(`${URL_JARVIS}/api/licencia/credencial`)
      .then((r) => r.json() as Promise<{ clave?: string; equipo?: string }>)
      .catch(() => ({}) as { clave?: string; equipo?: string })
  /** La clave con que se preguntó la última vez. */
  let conClave: string | undefined
  const revisar = async () => {
    // Quien apoya recibe lo nuevo antes: el cobro lo reconoce por su clave y esta computadora, que da el servidor. Al
    // abrir JARVIS, se espera a que arranque: sin la clave, la versión de quien apoya le llegaba 6 horas después. Si no
    // arranca en 2 minutos, se pregunta igual: una versión nueva puede ser el arreglo.
    await Promise.race([servidorListo, new Promise((ok) => setTimeout(ok, 120_000))])
    const c = await credencial()
    conClave = c.clave
    autoUpdater.requestHeaders = SERVICIOS && c.clave && c.equipo ? { 'x-jarvis-clave': c.clave, 'x-jarvis-equipo': c.equipo } : null
    await autoUpdater.checkForUpdates().catch(() => {})
  }
  primera = revisar()
  buscarVersion = revisar
  setInterval(revisar, CADA)
  // Quien escribe la clave de su apoyo con JARVIS abierta ve la versión nueva en un minuto: sin esto se preguntaba con la
  // clave de antes (o sin ninguna) hasta la siguiente vuelta, y parecía que apoyar no la daba.
  setInterval(async () => {
    await primera
    const c = await credencial()
    if (c.clave && c.clave !== conClave && !bajada) void revisar()
  }, CLAVE_NUEVA)
  // La primera vez solo se anota cómo está: la pregunta de al abrir ya la ve.
  let vista: string | undefined
  const vistazo = async () => {
    // Sin servidor propio no hay «/ultima» que mirar: basta con la pregunta de cada vuelta a GitHub.
    if (!SERVICIOS) return
    const ahora = await fetch(`${COBRO}/ultima?so=${SO}`)
      .then((r) => (r.ok ? r.text() : undefined))
      .catch(() => undefined)
    if (!ahora) return
    if (vista !== undefined && ahora !== vista && !bajada) void revisar()
    vista = ahora
  }
  void vistazo()
  setInterval(vistazo, VISTAZO)
}
