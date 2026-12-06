/**
 * JARVIS entra a una videollamada de Google Meet por su link, como un participante más («JARVIS (Asistente IA de …)»),
 * en una ventana propia y escondida, con su propio perfil (entra como invitado: nunca con la cuenta de Google del
 * usuario). El usuario sigue en su llamada con su mouse, teclado y micrófono; JARVIS no los toca.
 *
 * Lo que pasa dentro de esa ventana lo hace `reunion-preload.ts` (micrófono y cámara de JARVIS, oír a todos, presentar).
 * Aquí:
 * - entrar: abre el link, pone el nombre, pide unirse y avisa cómo va (esperando que lo admitan, dentro, fuera);
 * - decir: el audio de su voz (lo hace el puente con la voz elegida) va al micrófono de JARVIS en la llamada;
 * - oír: cada frase de la llamada llega como audio a la cara (`web/asistente/lib/reunion.ts`), que la pasa a texto;
 * - presentar: una página (producto, página de ventas, app) en una ventana fuera de pantalla, que se comparte en la
 *   llamada y se puede subir, bajar o cambiar;
 * - mirar: una foto de lo que alguien comparte en la llamada, para que Claude lo describa.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { BrowserWindow, ipcMain, session, type WebContents } from 'electron'
import { linkDeMeet } from '../shared/reunion.ts'

type Estado = { fase: 'abriendo' | 'pidiendo' | 'esperando' | 'dentro' | 'fuera'; texto: string }

let llamada: { ventana: BrowserWindow; cara: WebContents; nombre: string; reloj?: NodeJS.Timeout; fase: Estado['fase']; presentacion?: BrowserWindow } | undefined

const PERFIL = 'persist:jarvis-reunion'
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
  if (boton(/abandonar (la )?llamada|leave call|salir de la llamada/i)) return 'dentro'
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

async function entrar(cara: WebContents, link: unknown, nombre: unknown, dir: string): Promise<{ ok: boolean; error?: string }> {
  const url = linkDeMeet(link)
  if (!url) return { ok: false, error: 'Ese no es un link de Google Meet (https://meet.google.com/…).' }
  salir()
  const perfil = session.fromPartition(PERFIL)
  perfil.setUserAgent(perfil.getUserAgent().replace(/ Electron\/\S+/, '').replace(/ JARVIS\/\S+/i, ''))
  perfil.setPermissionRequestHandler((_wc, permiso, ok) => ok(permiso === 'media' || permiso === 'display-capture'))
  perfil.setPermissionCheckHandler((_wc, permiso) => permiso === 'media' || permiso === 'display-capture')
  const ventana = new BrowserWindow({
    show: false,
    width: 1280,
    height: 800,
    title: 'JARVIS en la reunión',
    webPreferences: {
      partition: PERFIL,
      preload: join(dir, 'reunion-preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  })
  // Lo que suena en la reunión ya lo oyes en tu propia llamada: la de JARVIS va muda (él la oye por dentro).
  ventana.webContents.setAudioMuted(true)
  ventana.setMenuBarVisibility(false)
  ventana.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  llamada = { ventana, cara, nombre: String(nombre || 'JARVIS (Asistente IA)').slice(0, 60), fase: 'abriendo' }
  ventana.on('closed', () => {
    if (llamada?.ventana === ventana) {
      avisar({ fase: 'fuera', texto: TEXTOS.fuera })
      limpiar()
    }
  })
  avisar({ fase: 'abriendo', texto: TEXTOS.abriendo })
  try {
    await ventana.loadURL(url, { extraHeaders: 'Accept-Language: es-419,es;q=0.9\n' })
  } catch {
    // Meet sigue cargando aunque la primera navegación «falle» por una redirección.
  }
  const r = llamada
  let fuera = 0
  r.reloj = setInterval(async () => {
    if (llamada !== r || ventana.isDestroyed()) return
    let fase: Estado['fase'] = 'abriendo'
    try { fase = await ventana.webContents.executeJavaScript(PASO_MEET(r.nombre), true) } catch { return }
    if (fase === 'fuera' && r.fase !== 'dentro' && r.fase !== 'esperando') fase = 'abriendo'
    if (fase === 'fuera') {
      if (++fuera < 2) return
      avisar({ fase, texto: TEXTOS.fuera })
      return salir()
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

function salir() {
  const r = llamada
  if (!r) return
  limpiar()
  if (!r.ventana.isDestroyed()) {
    // Cuelga de verdad (que no quede su cuadro colgado en la reunión) y cierra.
    void r.ventana.webContents.executeJavaScript(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /abandonar (la )?llamada|leave call/i.test(x.getAttribute('aria-label') || '')); if (b) b.click() })()`, true).catch(() => {})
    setTimeout(() => { if (!r.ventana.isDestroyed()) r.ventana.destroy() }, 1500)
  }
}

/** Comparte en la llamada la página `que` (se carga fuera de pantalla y se manda a 6 cuadros por segundo). */
async function presentar(que: unknown): Promise<{ ok: boolean; error?: string }> {
  const r = llamada
  if (!r || r.fase !== 'dentro') return { ok: false, error: 'JARVIS todavía no está dentro de la reunión.' }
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
      if (ahora - ultimo < 150 || !llamada || llamada.ventana.isDestroyed()) return
      ultimo = ahora
      llamada.ventana.webContents.send('reunion:cuadro', imagen.toJPEG(72))
    })
    r.presentacion = p
  }
  try { await p.loadURL(url) } catch { /* una página que tarda igual se ve */ }
  p.webContents.invalidate()
  // En Meet: «Presentar ahora» (si sale el menú, «Toda la pantalla»). La pantalla que recibe es la de esta página.
  await r.ventana.webContents.executeJavaScript(BOTON(/dejar de presentar|stop presenting/.source, true) + ' || ' + BOTON(/presentar ahora|present now|compartir pantalla|share screen/.source), true).catch(() => {})
  setTimeout(() => void r.ventana.webContents.executeJavaScript(BOTON(/^(toda la pantalla|tu pantalla completa|your entire screen|una ventana|a window)$/.source), true).catch(() => {}), 1200)
  return { ok: true }
}

async function mover(accion: unknown): Promise<{ ok: boolean }> {
  const r = llamada
  if (!r?.presentacion || r.presentacion.isDestroyed()) return { ok: false }
  if (accion === 'parar') {
    await r.ventana.webContents.executeJavaScript(BOTON(/dejar de presentar|stop presenting/.source), true).catch(() => {})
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
  if (!r || r.ventana.isDestroyed()) return ''
  try {
    const foto: string = await r.ventana.webContents.executeJavaScript('window.__jarvisMirar ? window.__jarvisMirar() : ""', true)
    if (foto) return foto
  } catch { /* abajo */ }
  try { return (await r.ventana.webContents.capturePage()).toJPEG(70).toString('base64') } catch { return '' }
}

/** Registra lo de la reunión. `dir`: donde está reunion-preload.cjs (junto a main.cjs). */
export function iniciarReunion(dir: string) {
  ipcMain.handle('reunion:entrar', (e, link: unknown, nombre: unknown) => entrar(e.sender, link, nombre, dir))
  ipcMain.handle('reunion:salir', () => salir())
  ipcMain.on('reunion:decir', (_e, audio: unknown) => {
    if (llamada && !llamada.ventana.isDestroyed() && (audio instanceof ArrayBuffer || ArrayBuffer.isView(audio))) llamada.ventana.webContents.send('reunion:decir', audio)
  })
  ipcMain.handle('reunion:presentar', (_e, que: unknown) => presentar(que))
  ipcMain.handle('reunion:mover', (_e, accion: unknown) => mover(accion))
  ipcMain.handle('reunion:mirar', () => mirar())
  ipcMain.handle('reunion:ver', (_e, si: unknown) => {
    if (!llamada || llamada.ventana.isDestroyed()) return false
    if (si === true) llamada.ventana.show()
    else llamada.ventana.hide()
    return true
  })
  // De la ventana de la reunión (reunion-preload.ts): lo que se dice en la llamada, a la cara.
  ipcMain.on('reunion:oido', (e, audio: unknown, desde: unknown, hasta: unknown) => {
    if (!llamada || e.sender !== llamada.ventana.webContents || llamada.cara.isDestroyed()) return
    llamada.cara.send('reunion:oido', audio, Number(desde) || 0, Number(hasta) || 0)
  })
  // Alguien empezó a hablar en la llamada (para no interrumpir y para callarse si le hablan encima).
  ipcMain.on('reunion:habla', (e, t: unknown, que: unknown) => {
    if (!llamada || e.sender !== llamada.ventana.webContents || llamada.cara.isDestroyed()) return
    llamada.cara.send('reunion:habla', Number(t) || Date.now(), que === 'termina' ? 'termina' : 'empieza')
  })
  ipcMain.on('reunion:callar', () => {
    if (llamada && !llamada.ventana.isDestroyed()) llamada.ventana.webContents.send('reunion:callar')
  })
  ipcMain.on('reunion:config', (e) => {
    e.returnValue = llamada && e.sender === llamada.ventana.webContents ? { nombre: llamada.nombre } : null
  })
}
