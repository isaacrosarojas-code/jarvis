/**
 * JARVIS entra a una videollamada de Google Meet por su link, como un participante más («JARVIS (Asistente IA de …)»).
 * Meet no deja entrar como invitado desde una ventana de una app («No puedes unirte a esta videollamada»), así que entra
 * con un navegador de verdad de la computadora (Edge, o Chrome), con un perfil propio de JARVIS (invitado: nunca con la
 * cuenta de Google del usuario), fuera de la pantalla y sin sonido. Se maneja por CDP, como `google.ts`. El usuario sigue en
 * su llamada con su mouse, teclado y micrófono; JARVIS no los toca.
 *
 * Lo que pasa dentro de la página lo hace `reunion-pagina.ts` (micrófono y cámara de JARVIS, oír a todos, presentar), que se
 * pone en cada documento antes que Meet. Aquí:
 * - entrar: abre el navegador en el link, pone el nombre, pide unirse y avisa cómo va (esperando, dentro, fuera);
 * - decir: el audio de su voz (lo hace el puente con la voz elegida) va al micrófono de JARVIS en la llamada;
 * - oír: cada frase de la llamada llega como audio a la cara (`web/asistente/lib/reunion.ts`), que la pasa a texto;
 * - presentar: una página (producto, página de ventas, app) en una ventana fuera de pantalla, que se comparte en la
 *   llamada y se puede subir, bajar o cambiar;
 * - mirar: una foto de lo que alguien comparte en la llamada, para que Claude lo describa.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, ipcMain, type WebContents } from 'electron'
import { Cdp } from './cdp.ts'
import { linkDeMeet } from '../shared/reunion.ts'
import { chromiumDelSistema, comoLanzar, SIN_CHROMIUM } from '../server/chromium.ts'
import { enLaPagina, loNuevoDelSubtitulo, NO_ES_DICHO } from './reunion-pagina.ts'

/** La voz usa 9336, las redes 9334, Google 9337. */
const PUERTO = 9338
/** Fuera de la pantalla: no estorba. «Ver su ventana» la trae. */
const ESCONDIDA = { left: -3000, top: -3000, width: 1280, height: 800 }

/** El código que va en cada página de Meet. `__name`: el ayudante que algunos compiladores dejan dentro de las funciones. */
export const guionDePagina = (nombre: string, equipo = false) =>
  `var __name = (f) => f;\n(${enLaPagina.toString()})(${JSON.stringify({ nombre, equipo })}, ${loNuevoDelSubtitulo.toString()}, ${NO_ES_DICHO.toString()})`

/** Al registro de reuniones del puente (DATOS/jarvis-reunion.log). */
const registrar = (texto: string) =>
  void fetch('http://127.0.0.1:8787/reunion/registro', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ texto: `[navegador] ${texto}` }), signal: AbortSignal.timeout(3000) }).catch(() => {})

const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

type Estado = { fase: 'abriendo' | 'pidiendo' | 'esperando' | 'dentro' | 'fuera'; texto: string }

let llamada: { cdp?: Cdp; proceso?: ChildProcess; ventanaId?: number; cara: WebContents; nombre: string; reloj?: NodeJS.Timeout; fase: Estado['fase']; presentacion?: BrowserWindow; desde?: number; total?: number; soloSeguro?: boolean } | undefined
/** Lo que se presenta: una página web (http/https) o un archivo .html de esta computadora. */
export function direccionPresentable(que: unknown): string | null {
  const t = String(que ?? '').trim().replace(/^"|"$/g, '')
  if (/^https?:\/\//i.test(t)) {
    try { return new URL(t).toString() } catch { return null }
  }
  if (/\.html?$/i.test(t) && existsSync(t)) return pathToFileURL(t).toString()
  return null
}

function avisar(e: Estado) {
  if (!llamada) return
  llamada.fase = e.fase
  if (!llamada.cara.isDestroyed()) llamada.cara.send('reunion:estado', e)
}

/** Se mira cada 2 s cómo va Meet; si hace falta, pone el nombre y pide unirse. Devuelve la fase. */
const PASO_MEET = (nombre: string) => `(() => {
  const texto = document.body ? document.body.innerText : ''
  const boton = (re) => [...document.querySelectorAll('button, [role="button"]')].find((b) => re.test(((b.getAttribute('aria-label') || '') + ' ' + (b.innerText || '')).trim()))
  // Su micrófono y su cámara siempre encendidos (Meet a veces lo hace entrar silenciado).
  const encender = boton(/^(activar micr[oó]fono|turn on microphone|activar c[aá]mara|turn on camera)\b/i)
  if (encender) encender.click()
  if (boton(/abandonar (la )?llamada|leave call|salir de la llamada/i)) {
    // Dentro, pero solo (todos se fueron): Meet lo dice en la pantalla.
    if (/(eres|estás) (la única persona|el único participante|la única)|nadie más (está|se ha unido|se unió)|you're the only one|no one else is here/i.test(texto)) return 'solo'
    return 'dentro'
  }
  if (/verifica el c[oó]digo de (la )?reuni[oó]n|check your meeting code|c[oó]digo de reuni[oó]n no (es )?v[aá]lido|invalid meeting code/i.test(texto)) return 'sincodigo'
  if (/no puedes unirte a esta videollamada|you can't join this video call/i.test(texto)) return 'rechazado'
  if (/te (han )?quitado de la reunión|you've been removed|nadie respondió|no one responded|has abandonado la reunión|you left the meeting|la reunión (ha )?(finalizado|terminado)|the call has ended|no puedes unirte|you can't join|no se te permite|denied your request|rechaz/i.test(texto)) return 'fuera'
  if (/esperando a que (alguien|el organizador)|asking to be let in|waiting for (the host|someone)|pidiendo unirte|solicitando unirte|alguien de la llamada te deber/i.test(texto)) return 'esperando'
  const campo = [...document.querySelectorAll('input[type="text"]')].find((i) => /nombre|name/i.test((i.getAttribute('aria-label') || '') + (i.getAttribute('placeholder') || '')))
  if (campo && campo.value !== ${JSON.stringify(nombre)}) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(campo, ${JSON.stringify(nombre)})
    campo.dispatchEvent(new Event('input', { bubbles: true }))
    return 'pidiendo'
  }
  const entrar = boton(/^(solicitar unirte|solicitar unirse|pedir unirse|pedir unirte|ask to join|unirse ahora|unirme ahora|join now|participar ahora|participar)$/i)
  if (entrar && !entrar.disabled) { entrar.click(); return 'pidiendo' }
  const cerrar = boton(/^(entendido|got it|descartar|dismiss|aceptar|ok|continuar sin micrófono ni cámara)$/i)
  if (cerrar) cerrar.click()
  return 'abriendo'
})()`

/** Pulsa en Meet el primer botón cuyo nombre encaja; `soloMirar`: solo dice si está. */
const BOTON = (re: string, soloMirar = false) => `(() => { const b = [...document.querySelectorAll('button, [role="button"], [role="menuitem"]')].find((x) => new RegExp(${JSON.stringify(re)}, 'i').test(((x.getAttribute('aria-label') || '') + ' ' + (x.innerText || '')).trim())); if (b && !${soloMirar}) b.click(); return !!b })()`

const TEXTOS: Record<Estado['fase'], string> = {
  abriendo: 'Abriendo la reunión…',
  pidiendo: 'Pidiendo unirse a la reunión…',
  esperando: 'Esperando que lo admitan: en tu Meet pulsa «Admitir» a «JARVIS».',
  dentro: 'JARVIS está dentro de la reunión.',
  fuera: 'JARVIS salió de la reunión (terminó, lo quitaron o no lo admitieron).',
}

/** El navegador de la reunión con CDP en `PUERTO`: lo abre (Edge o Chrome, perfil de JARVIS) y espera a que conteste. */
async function abrirNavegador(): Promise<{ proceso: ChildProcess; ws: string } | { error: string }> {
  // El navegador elegido en Opciones → Equipo → Navegador lo apunta `main.ts` al arrancar (carpeta de la app). Aquí se apuntaba a
  // `userData/../..`, que no es esa carpeta: en Windows la reunión ignoraba tu elección y abría Edge (hasta 2.0.34).
  const exe = chromiumDelSistema(process.platform === 'darwin')
  if (!exe) return { error: SIN_CHROMIUM }
  const perfil = join(app.getPath('userData'), 'reunion-navegador')
  mkdirSync(perfil, { recursive: true })
  const [cmd, ...args] = comoLanzar(exe, [
    `--remote-debugging-port=${PUERTO}`, `--user-data-dir=${perfil}`, '--no-first-run', '--no-default-browser-check',
    '--disable-sync', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--auto-accept-this-tab-capture',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
    '--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling,msEdgeFirstRunExperience,msUndersideButton', '--lang=es-419',
    `--window-position=${ESCONDIDA.left},${ESCONDIDA.top}`, `--window-size=${ESCONDIDA.width},${ESCONDIDA.height}`, 'about:blank',
  ], true)
  const proceso = spawn(cmd, args, { stdio: 'ignore', windowsHide: true })
  for (let i = 0; i < 40; i++) {
    await esperar(500)
    try {
      const r = await fetch(`http://127.0.0.1:${PUERTO}/json/list`, { signal: AbortSignal.timeout(1500) })
      const paginas = (await r.json()) as { type: string; url: string; webSocketDebuggerUrl: string }[]
      const p = paginas.find((x) => x.type === 'page')
      if (p) return { proceso, ws: p.webSocketDebuggerUrl }
    } catch { /* todavía abriendo */ }
  }
  try { proceso.kill() } catch { /* ya */ }
  return { error: 'El navegador de la reunión no abrió. Cierra cualquier ventana de Edge que haya quedado de JARVIS y vuelve a intentarlo.' }
}

/** `equipo`: entra «Mi equipo» en lugar de JARVIS, con la cámara que le manda JARVIS Studio (`reunion:camara`). */
async function entrar(cara: WebContents, link: unknown, nombre: unknown, equipo = false): Promise<{ ok: boolean; error?: string }> {
  const url = linkDeMeet(link)
  if (!url) return { ok: false, error: 'Ese no es un link de Google Meet (https://meet.google.com/…).' }
  await salir()
  const r: NonNullable<typeof llamada> = { cara, nombre: String(nombre || 'JARVIS (Asistente IA)').slice(0, 60), fase: 'abriendo' }
  llamada = r
  avisar({ fase: 'abriendo', texto: TEXTOS.abriendo })
  const abierto = await abrirNavegador()
  registrar('error' in abierto ? `no abrió: ${abierto.error}` : `abierto: ${abierto.ws.replace(/\/devtools.*/, '')}`)
  if ('error' in abierto) {
    llamada = undefined
    return { ok: false, error: abierto.error }
  }
  r.proceso = abierto.proceso
  try {
    r.cdp = await Cdp.abrir(abierto.ws)
  } catch {
    await salir()
    return { ok: false, error: 'No pude manejar el navegador de la reunión.' }
  }
  const cdp = r.cdp
  try {
    const { windowId } = await cdp.mandar<{ windowId: number }>('Browser.getWindowForTarget')
    r.ventanaId = windowId
  } catch { /* sin ventana conocida: «Ver su ventana» no hará nada */ }
  await cdp.mandar('Page.enable')
  await cdp.mandar('Runtime.enable')
  await cdp.mandar('Runtime.addBinding', { name: '__jarvisSale' })
  await cdp.mandar('Page.addScriptToEvaluateOnNewDocument', { source: guionDePagina(r.nombre, equipo) })
  // Lo que sale de la página: frases oídas y quién habla.
  cdp.on('Runtime.bindingCalled', (p) => {
    if (p.name !== '__jarvisSale' || llamada !== r || r.cara.isDestroyed()) return
    let d: { que?: string; audio?: string; desde?: number; hasta?: number; t?: number; fase?: string; quien?: string; texto?: string; total?: number; personas?: string[]; seguro?: boolean }
    try { d = JSON.parse(String(p.payload)) } catch { return }
    if (d.que === 'oido' && d.audio) {
      const b = Buffer.from(d.audio, 'base64')
      r.cara.send('reunion:oido', b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), Number(d.desde) || 0, Number(d.hasta) || 0)
    } else if (d.que === 'habla') r.cara.send('reunion:habla', Number(d.t) || Date.now(), d.fase === 'termina' ? 'termina' : 'empieza')
    else if (d.que === 'frase' && d.texto) r.cara.send('reunion:frase', String(d.quien || 'Alguien').slice(0, 60), String(d.texto).slice(0, 2000), Number(d.t) || Date.now())
    else if (d.que === 'sala') {
      r.total = Number(d.total) || 0
      // Solo el número del botón «Personas» sirve para decidir que se quedó solo (los recuadros pueden no verse todos).
      r.soloSeguro = d.seguro === true && r.total === 1
      const personas = Array.isArray(d.personas) ? d.personas.map((x) => String(x).slice(0, 60)).slice(0, 50) : []
      registrar(`sala: ${r.total} en la llamada${personas.length ? ` (${personas.join(', ')})` : ''}`)
      r.cara.send('reunion:sala', { total: r.total, personas })
    } else if (d.que === 'diag') registrar(String(d.texto ?? ''))
  })
  await cdp.mandar('Network.enable').catch(() => {})
  await cdp.mandar('Network.setExtraHTTPHeaders', { headers: { 'Accept-Language': 'es-419,es;q=0.9' } }).catch(() => {})
  await cdp.mandar('Page.navigate', { url })
  let fuera = 0
  let solo = 0
  let rechazos = 0
  let sinRespuesta = 0
  r.reloj = setInterval(async () => {
    if (llamada !== r) return
    let fase: Estado['fase'] | 'rechazado' | 'solo' | 'sincodigo' = 'abriendo'
    try {
      fase = await cdp.evaluar<Estado['fase'] | 'rechazado' | 'solo' | 'sincodigo'>(PASO_MEET(r.nombre))
      sinRespuesta = 0
    } catch {
      // Se cerró su navegador (o no contesta): se da por salido.
      if (++sinRespuesta >= 4) {
        avisar({ fase: 'fuera', texto: TEXTOS.fuera })
        limpiar()
      }
      return
    }
    if (fase === 'sincodigo') {
      avisar({ fase: 'fuera', texto: 'Ese link de Meet no existe o ya venció. Copia otra vez el link de la reunión y vuelve a intentarlo.' })
      return void salir()
    }
    if (fase === 'rechazado') {
      if (++rechazos < 2) return
      avisar({ fase: 'fuera', texto: r.fase === 'esperando' || r.fase === 'dentro' ? TEXTOS.fuera : 'Meet no dejó entrar a JARVIS como invitado. Revisa que la reunión sea tuya o que el organizador deje entrar invitados, y vuelve a intentarlo.' })
      return void salir()
    }
    rechazos = 0
    // Solo en la llamada 3 minutos seguidos, o más de 4 horas dentro: la reunión terminó. Sale y deja el resumen (antes se
    // quedaba horas en una llamada vacía, oyendo el cuarto).
    if (fase === 'dentro' && r.soloSeguro) fase = 'solo'
    if (fase === 'solo') {
      solo += 2000
      if (solo >= 3 * 60_000) {
        registrar('sale: solo en la llamada 3 minutos')
        avisar({ fase: 'fuera', texto: 'Todos salieron de la reunión: JARVIS también salió y preparó el resumen.' })
        return void salir()
      }
      fase = 'dentro'
    } else solo = 0
    if (fase === 'dentro' && !r.desde) {
      r.desde = Date.now()
      // Oír la pestaña entera (las voces de todos): getDisplayMedia pide un gesto del usuario, que CDP simula.
      setTimeout(() => {
        if (llamada !== r) return
        void cdp.mandar<{ result?: { value?: string } }>('Runtime.evaluate', { expression: 'window.__jarvisOirPestana ? window.__jarvisOirPestana() : "sin función"', userGesture: true, awaitPromise: true, returnByValue: true })
          .then((x) => registrar(`oír la pestaña: ${x.result?.value ?? '?'}`))
          .catch((e) => registrar(`oír la pestaña: error ${e}`))
      }, 1500)
    }
    if (r.desde && Date.now() - r.desde > 4 * 3600_000) {
      registrar('sale: más de 4 horas en la llamada')
      avisar({ fase: 'fuera', texto: 'JARVIS salió de la reunión después de 4 horas.' })
      return void salir()
    }
    if (fase === 'fuera' && r.fase !== 'dentro' && r.fase !== 'esperando') fase = 'abriendo'
    if (fase === 'fuera') {
      if (++fuera < 2) return
      avisar({ fase, texto: TEXTOS.fuera })
      return void salir()
    }
    fuera = 0
    if (fase !== r.fase) avisar({ fase, texto: TEXTOS[fase] })
  }, 2000)
  return { ok: true }
}

function limpiar() {
  if (!llamada) return
  clearInterval(llamada.reloj)
  if (llamada.presentacion && !llamada.presentacion.isDestroyed()) llamada.presentacion.destroy()
  llamada = undefined
}

async function salir() {
  const r = llamada
  if (!r) return
  limpiar()
  // Cuelga de verdad (que no quede su cuadro colgado en la reunión) y cierra su navegador.
  await r.cdp?.evaluar(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /abandonar (la )?llamada|leave call/i.test(x.getAttribute('aria-label') || '')); if (b) b.click() })()`).catch(() => {})
  await esperar(1200)
  await r.cdp?.mandar('Browser.close').catch(() => {})
  r.cdp?.cerrar()
  setTimeout(() => { try { if (r.proceso && r.proceso.exitCode === null) r.proceso.kill() } catch { /* ya */ } }, 3000)
}

/** Comparte en la llamada la página `que` (se carga fuera de pantalla y se manda a 6 cuadros por segundo). */
async function presentar(que: unknown): Promise<{ ok: boolean; error?: string }> {
  const r = llamada
  if (!r?.cdp || r.fase !== 'dentro') return { ok: false, error: 'JARVIS todavía no está dentro de la reunión.' }
  const url = direccionPresentable(que)
  if (!url) return { ok: false, error: 'Pon una dirección web (https://…) o la ruta de un archivo .html de tu computadora.' }
  let p = r.presentacion
  if (!p || p.isDestroyed()) {
    p = new BrowserWindow({ show: false, width: 1280, height: 720, webPreferences: { offscreen: true, sandbox: true, partition: 'persist:jarvis-presenta' } })
    p.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    p.webContents.setAudioMuted(true)
    p.webContents.setFrameRate(6)
    let ultimo = 0
    p.webContents.on('paint', (_e, _sucio, imagen) => {
      const ahora = Date.now()
      if (ahora - ultimo < 160 || !llamada?.cdp) return
      ultimo = ahora
      void llamada.cdp.mandar('Runtime.evaluate', { expression: `window.__jarvisEntra({ que: 'cuadro', b64: '${imagen.toJPEG(70).toString('base64')}' })` }).catch(() => {})
    })
    r.presentacion = p
  }
  try { await p.loadURL(url) } catch { /* una página que tarda igual se ve */ }
  p.webContents.invalidate()
  // En Meet: «Presentar ahora» (si sale el menú, «Toda la pantalla»). La pantalla que recibe es la de esta página.
  await r.cdp?.evaluar(BOTON(/dejar de presentar|stop presenting/.source, true) + ' || ' + BOTON(/presentar ahora|present now|compartir pantalla|share screen/.source)).catch(() => {})
  setTimeout(() => void r.cdp?.evaluar(BOTON(/^(toda la pantalla|tu pantalla completa|your entire screen|una ventana|a window)$/.source)).catch(() => {}), 1200)
  return { ok: true }
}

async function mover(accion: unknown): Promise<{ ok: boolean }> {
  const r = llamada
  if (!r?.presentacion || r.presentacion.isDestroyed()) return { ok: false }
  if (accion === 'parar') {
    await r.cdp?.evaluar(BOTON(/dejar de presentar|stop presenting/.source)).catch(() => {})
    r.presentacion.destroy()
    r.presentacion = undefined
    return { ok: true }
  }
  const dy = accion === 'subir' ? -560 : accion === 'arriba' ? -1e7 : 560
  await r.presentacion.webContents.executeJavaScript(`window.scrollBy({ top: ${dy}, behavior: 'smooth' })`, true).catch(() => {})
  setTimeout(() => r.presentacion?.webContents.invalidate(), 600)
  return { ok: true }
}

/** Una foto (JPEG en base64) de lo que se comparte en la llamada, o de la llamada si nadie comparte. */
async function mirar(): Promise<string> {
  const r = llamada
  if (!r?.cdp) return ''
  try {
    const foto = await r.cdp.evaluar<string>('window.__jarvisMirar ? window.__jarvisMirar() : ""')
    if (foto) return foto
  } catch { /* abajo */ }
  try { return (await r.cdp.mandar<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 70 })).data } catch { return '' }
}

/** Registra lo de la reunión. */
export function iniciarReunion() {
  ipcMain.handle('reunion:entrar', (e, link: unknown, nombre: unknown, equipo: unknown) => entrar(e.sender, link, nombre, equipo === true))
  // Un cuadro de la cámara del equipo. Si el de antes no terminó de llegar, este se salta: nunca se acumulan.
  let mandando = false
  ipcMain.on('reunion:camara', (_e, jpeg: unknown) => {
    const cdp = llamada?.cdp
    if (!cdp || mandando || !(jpeg instanceof ArrayBuffer || ArrayBuffer.isView(jpeg))) return
    mandando = true
    const b64 = Buffer.from(jpeg instanceof ArrayBuffer ? new Uint8Array(jpeg) : new Uint8Array(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength)).toString('base64')
    void cdp.mandar('Runtime.evaluate', { expression: `window.__jarvisEntra({ que: 'camara', b64: '${b64}' })` }).catch(() => {}).finally(() => { mandando = false })
  })
  ipcMain.handle('reunion:salir', () => salir())
  ipcMain.on('reunion:decir', (_e, audio: unknown) => {
    const cdp = llamada?.cdp
    if (!cdp || !(audio instanceof ArrayBuffer || ArrayBuffer.isView(audio))) return
    const b64 = Buffer.from(audio instanceof ArrayBuffer ? new Uint8Array(audio) : new Uint8Array(audio.buffer, audio.byteOffset, audio.byteLength)).toString('base64')
    void cdp.mandar('Runtime.evaluate', { expression: `window.__jarvisEntra({ que: 'decir', b64: '${b64}' })` }).catch(() => {})
  })
  ipcMain.handle('reunion:presentar', (_e, que: unknown) => presentar(que))
  ipcMain.handle('reunion:mover', (_e, accion: unknown) => mover(accion))
  ipcMain.handle('reunion:mirar', () => mirar())
  ipcMain.handle('reunion:ver', async (_e, si: unknown) => {
    const r = llamada
    if (!r?.cdp || r.ventanaId === undefined) return false
    const bounds = si === true ? { left: 80, top: 60, width: ESCONDIDA.width, height: ESCONDIDA.height, windowState: 'normal' } : { ...ESCONDIDA, windowState: 'normal' }
    await r.cdp.mandar('Browser.setWindowBounds', { windowId: r.ventanaId, bounds }).catch(() => {})
    return true
  })
  ipcMain.on('reunion:callar', () => {
    void llamada?.cdp?.mandar('Runtime.evaluate', { expression: `window.__jarvisEntra({ que: 'callar' })` }).catch(() => {})
  })
}
