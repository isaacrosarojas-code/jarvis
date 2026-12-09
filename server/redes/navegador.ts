import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { chromiumDelSistema, lanzarChromium, SIN_CHROMIUM } from '../chromium.ts'
import { conectarCDP } from '../playwright.ts'
import { NAVEGADOR_REDES } from '../../shared/types.ts'
import { integrado } from '../navegador-agente.ts'

/**
 * El navegador de las redes, donde viven las sesiones de TikTok y de las redes que vengan. JARVIS lo maneja por CDP,
 * como lo harías tú a mano. TikTok no tiene API abierta para publicar en público sin una auditoría (ver `docs/adr/`),
 * así que se usa su página web. Instagram sí la tiene y no lo usa.
 *
 * Con la ventana de JARVIS abierta, es su página `NAVEGADOR_REDES` del navegador integrado (`electron/navegador.ts`), con
 * su propio perfil: no abre otra ventana, y se ve en Opciones → Redes. Es una sola página: `pestana` la da y `cerrar` la
 * deja en blanco. Sin la ventana (JARVIS en Edge), un Edge con su propio perfil (`data/redes/perfil`).
 *
 * Cada cuenta de redes (`server/redes/cuentas.ts`) tiene el suyo (`crearNavegador`): la principal, el de siempre; las
 * demás, su página `redes-<id>` con su perfil y, sin la ventana, su Edge con su perfil y su puerto. Así sus sesiones de
 * TikTok no se mezclan.
 *
 * Google no deja iniciar sesión dentro de una app («el navegador no es seguro»): si la página de la app va a Google, ese
 * paso se da en Edge (`conGoogle`), y la sesión de la red pasa a la app al entrar (`pasarDeEdge`).
 */

const PUERTO = 9334

/**
 * La red cerró la sesión. No es un fallo del video: lo que espera en la cola de esa red se queda ahí hasta que se vuelva a
 * conectar, y la barra lateral lo avisa.
 */
export class SinSesion extends Error {}

/** Los navegadores que son una página de la app (no un Edge): se trabaja en su única página y no se cierran. */
const deLaVentana = new WeakSet<Browser>()

/** La cuenta de un navegador de redes: `id` vacío es la principal. */
export interface CuentaNavegador {
  id: string
  puerto: number
}

/** La página del navegador integrado de una cuenta: `redes` la principal, `redes-<id>` las demás. */
export const paginaDeRedes = (id: string) => (id ? `${NAVEGADOR_REDES}-${id}` : NAVEGADOR_REDES)

/** El navegador de redes de una cuenta, con su sesión aparte. */
export function crearNavegador(app: string, cuenta: CuentaNavegador = { id: '', puerto: PUERTO }) {
  const pagina = paginaDeRedes(cuenta.id)
  const perfil = cuenta.id ? join(app, 'data', 'redes', 'cuentas', cuenta.id, 'perfil') : join(app, 'data', 'redes', 'perfil')
  let conectado: Browser | null = null
  /** El de ahora es la página del navegador integrado. */
  let enLaApp = false
  /** El Edge donde inicias sesión con Google mientras conectas una red en la app, y desde cuándo. */
  let google: { edge: Browser; desde: number } | null = null

  const responde = () =>
    fetch(`http://127.0.0.1:${cuenta.puerto}/json/version`).then(
      (r) => r.ok,
      () => false
    )
  /** La ventana de JARVIS, si puede abrir la página de esta cuenta (una de antes solo tenía la de la principal). */
  const ventana = () => {
    const v = integrado()
    return v?.redes && (!cuenta.id || v.cuentas) ? v : null
  }

  /** ¿Está abierto? Para saber de la sesión sin abrir una ventana. El de la app siempre: no abre ninguna. */
  const abierto = async () => !!conectado?.isConnected() || !!ventana() || (await responde())

  /** El navegador, abriéndolo si hace falta. `url` es la página con la que se abre (por ejemplo, la de iniciar sesión). */
  async function navegador(url = 'about:blank'): Promise<BrowserContext> {
    if (conectado?.isConnected()) return conectado.contexts()[0]
    const v = ventana()
    if (v) {
      conectado = await conectarCDP(`ws://127.0.0.1:${v.puerto}/${v.secreto}/${pagina}`)
      deLaVentana.add(conectado)
      enLaApp = true
      // Playwright, al conectarse, pone la página en tema claro; se deja en el de la app, que es el que tenía.
      await Promise.all(conectado.contexts()[0].pages().map((p) => p.emulateMedia({ colorScheme: null })))
      return conectado.contexts()[0]
    }
    enLaApp = false
    conectado = await abrirEdge(url)
    return conectado.contexts()[0]
  }

  /** Edge con el perfil de esta cuenta, abriéndolo con `url` si no estaba. */
  async function abrirEdge(url: string): Promise<Browser> {
    if (!(await responde())) {
      // Edge si está y, si no (lo normal en Mac y Linux), Chrome u otro Chromium: Google deja entrar en todos.
      const edge = chromiumDelSistema(false)
      if (!edge) throw new Error(SIN_CHROMIUM)
      mkdirSync(perfil, { recursive: true })
      lanzarChromium(edge, [`--remote-debugging-port=${cuenta.puerto}`, `--user-data-dir=${perfil}`, '--no-first-run', '--no-default-browser-check', url], true)
      for (let i = 0; i < 40 && !(await responde()); i++) await new Promise((r) => setTimeout(r, 500))
    }
    return conectarCDP(`http://127.0.0.1:${cuenta.puerto}`)
  }

  /** ¿Hay un Edge de Google abierto? Pasados 15 minutos sin entrar, ya no cuenta (el servidor puede reiniciarse). */
  const enGoogle = () => !!google?.edge.isConnected() && Date.now() - google.desde < 15 * 60_000

  /** Abre en Edge la página de iniciar sesión de la red (`login`), para entrar con Google ahí. Al cerrarlo, se olvida. */
  async function conGoogle(login: string) {
    if (enGoogle()) return
    const edge = await abrirEdge(login)
    const ctx = edge.contexts()[0]
    if (!ctx.pages().some((p) => p.url().startsWith(login))) await (await ctx.newPage()).goto(login, { waitUntil: 'commit' })
    google = { edge, desde: Date.now() }
    edge.on('disconnected', () => google?.edge === edge && (google = null))
  }

  /** El contexto del Edge de Google, para mirar ahí si ya entraste. */
  const contextoDeGoogle = () => google!.edge.contexts()[0]

  /**
   * Ya entraste en Edge: las cookies de la red (las de su dominio, `login`) pasan al navegador de la app, y Edge se cierra.
   */
  async function pasarDeEdge(login: string) {
    if (!google) return
    const nombre = new URL(login).hostname.split('.').slice(-2)[0]
    const cookies = (await google.edge.contexts()[0].cookies()).filter((c) => c.domain.includes(nombre))
    const ctx = await navegador()
    await ctx.addCookies(cookies)
    const { edge } = google
    google = null
    const cdp = await edge.newBrowserCDPSession()
    await cdp.send('Browser.close').catch(() => {})
    const page = ctx.pages()[0]
    if (page) await sinAviso(page).then(() => page.reload({ waitUntil: 'commit' })).catch(() => {})
  }

  /** Va en la página del navegador integrado: lo que se abre en él se ve en la app, no en otra ventana. */
  const deLaApp = () => (conectado?.isConnected() ? enLaApp : !!ventana())

  /**
   * Cierra Edge cuando ya no hace falta, al acabar la cola: solo si le quedan pestañas en blanco. Con otra página abierta
   * (la de iniciar sesión, o una tuya) se queda. La sesión de cada red vive en el perfil y sigue al volver a abrirlo. Del
   * navegador integrado solo se desconecta: su página se cierra sola cuando nadie la ve.
   */
  async function soltar() {
    if (enLaApp && conectado) {
      const page = conectado.contexts()[0]?.pages()[0]
      if (page) await sinAviso(page).then(() => page.goto('about:blank')).catch(() => {})
      return desconectar()
    }
    if (!conectado?.isConnected() || conectado.contexts().some((c) => c.pages().some((p) => p.url() !== 'about:blank'))) return
    const cdp = await conectado.newBrowserCDPSession()
    await cdp.send('Browser.close').catch(() => {})
    conectado = null
    // Hasta que se va del todo: si algo lo pide justo ahora, abre uno nuevo en vez de conectarse al que se está cerrando.
    for (let i = 0; i < 20 && (await responde()); i++) await new Promise((r) => setTimeout(r, 250))
  }

  /**
   * Suelta el navegador de la app sin tocar su página (puedes estar iniciando sesión en ella): sin nadie conectado ni
   * mirándola, se cierra sola. Con Edge, nada.
   */
  async function desconectar() {
    if (!enLaApp || !conectado) return
    const b = conectado
    conectado = null
    await b.close().catch(() => {})
  }

  return { navegador, abierto, deLaApp, soltar, desconectar, conGoogle, enGoogle, contextoDeGoogle, pasarDeEdge }
}

export type NavegadorDeRedes = ReturnType<typeof crearNavegador>

/** La página va a iniciar sesión con Google, que no lo deja hacer dentro de la app. */
export const deGoogle = (url: string) => url.startsWith('https://accounts.google.com/')

/** Una pestaña para trabajar: en el navegador integrado, su única página. */
export async function pestana(ctx: BrowserContext) {
  const b = ctx.browser()
  if (!b || !deLaVentana.has(b)) return ctx.newPage()
  const page = ctx.pages()[0] ?? (await ctx.waitForEvent('page'))
  await sinAviso(page)
  return page
}

/**
 * Quita el «¿Salir del sitio?» de la página (TikTok Studio lo pone): en la app nadie lo contesta, y la ventana cancela
 * cualquier navegación. Va antes de llevarla a otra; las ventanas nuevas ya no lo hacen (`electron/navegador.ts`).
 */
export const sinAviso = (page: Page) =>
  page.evaluate("onbeforeunload = null; addEventListener('beforeunload', (e) => e.stopImmediatePropagation(), true)").catch(() => {})

/**
 * Cierra una pestaña sin dejar Edge vacío: si fuera la última, Edge se cerraría entero. La del navegador integrado no se
 * cierra: queda en blanco.
 */
export async function cerrar(page: Page) {
  const b = page.context().browser()
  if (b && deLaVentana.has(b)) return void (await sinAviso(page).then(() => page.goto('about:blank')).catch(() => {}))
  const ctx = page.context()
  if (ctx.pages().length < 2) await ctx.newPage()
  await page.close({ runBeforeUnload: false }).catch(() => {})
}

/**
 * Elige un archivo en un `<input type=file>` pasándole la ruta por CDP. Playwright, conectado a un navegador que no
 * lanzó él, no manda archivos de más de 50 MB.
 */
export async function elegirArchivo(page: Page, selector: string, archivo: string) {
  const cdp = await page.context().newCDPSession(page)
  const { result } = await cdp.send('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(selector)})` })
  if (!result.objectId) throw new Error('No encontré dónde elegir el archivo.')
  await cdp.send('DOM.setFileInputFiles', { files: [archivo], objectId: result.objectId })
  await cdp.detach()
}
