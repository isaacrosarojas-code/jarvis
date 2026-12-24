import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { Browser, Locator, Page } from 'playwright-core'
import { clipsDeGemini, motivoDeGemini, tipoDeArchivo, type UsoGemini, usoDeGemini } from '../../shared/flow.ts'
import { paginaNueva } from '../chromium.ts'
import { Rechazado, SinEmpezar } from './pagina.ts'

/**
 * Lo que se hace en Google Gemini (`gemini.google.com`): un video con «Crear vídeo», con la misma sesión de Google que
 * Flow (el perfil de Edge de cada cuenta). Comprobado el 23 de diciembre de 2026 con una cuenta Pro: un clip vertical
 * desde una imagen salió en menos de un minuto, de 10 s, en 720×1280, con su voz y empezando justo en esa imagen.
 *
 * No gasta créditos de Flow sino el uso de Gemini de la cuenta, que su página «Límites de uso» (`/usage`) dice en
 * porcentajes: el de ahora, que vuelve cada 5 horas, y el de la semana. Ese clip gastó un 7 % del de ahora. Se lee antes
 * y después de cada video (`leerUso`), y así se sabe cuántos quedan. «Uso adicional» (de pago) no se toca nunca.
 *
 * La página sale en el idioma de la cuenta: se busca por el nombre de sus iconos (`fonticon`) y sus etiquetas propias,
 * que no cambian con el idioma. Cada video es una conversación nueva en el historial de la cuenta.
 */

export const URL_GEMINI = 'https://gemini.google.com/app'
const URL_USO = 'https://gemini.google.com/usage'
const TERMINA = 8 * 60_000

export interface PedidoGemini {
  prompt: string
  formato: string
  /** La imagen donde empieza el video, si la hay; las referencias solo dicen cómo son los personajes y el lugar. */
  primerCuadro?: string
  referencias: string[]
}

export const paginaGemini = (b: Browser): Promise<Page> => paginaNueva(b, { ancho: 1400, alto: 1000 })

const icono = (nombre: string) => `mat-icon[fonticon="${nombre}"]`
const caja = (page: Page) => page.locator('input-container rich-textarea .ql-editor').first()
/** Un botón de la caja del pedido, por su icono. */
const boton = (page: Page, nombre: string) => page.locator(`input-container button:has(${icono(nombre)}):visible`).first()
const opcion = (page: Page, nombre: string) => page.locator(`.cdk-overlay-container :is(gem-menu-item, [role^=menuitem]):has(${icono(nombre)}):visible`).first()

/** Pulsa aunque algo tape el botón un momento: sus menús se abren con una animación. */
async function tocar(l: Locator) {
  await l.waitFor({ timeout: 10_000 })
  await l.click({ timeout: 4000 }).catch(() => l.evaluate((e) => (e as HTMLElement).click()))
}

async function ir(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  if (page.url().startsWith('https://accounts.google.com/')) await page.waitForURL((u) => u.hostname !== 'accounts.google.com', { timeout: 12_000, waitUntil: 'domcontentloaded' }).catch(() => {})
}

/** Sin sesión, Gemini abre igual, con «Iniciar sesión» arriba: ahí contestaría texto, pero no hace videos. */
const fuera = (page: Page) => page.url().startsWith('https://accounts.google.com/') || page.locator('a[href*="accounts.google.com/ServiceLogin"]:visible').count().then((n) => n > 0, () => false)
const SIN_SESION = 'Google Gemini ya no tiene la sesión de esta cuenta de Google: vuelve a conectarla (la de la voz en Opciones → Voz e imágenes → Google AI Studio; las demás, agregándola otra vez en Opciones → Voz e imágenes → Google Flow y Gemini).'

/** Los porcentajes de «Límites de uso», o `null` si la página no los enseña. No gasta. */
export async function leerUso(page: Page): Promise<UsoGemini | null> {
  await ir(page, URL_USO)
  const conPorcentaje = () => [...document.querySelectorAll('li')].map((li) => (li as HTMLElement).innerText).filter((t) => /\d\s*%/.test(t))
  await page.waitForFunction(() => [...document.querySelectorAll('li')].some((li) => /\d\s*%/.test((li as HTMLElement).innerText)), undefined, { timeout: 20_000 }).catch(() => {})
  if (await fuera(page)) throw new SinEmpezar(SIN_SESION, '', true)
  return usoDeGemini(await page.evaluate(conPorcentaje), Date.now())
}

/** Abre una conversación nueva con su caja lista. */
async function entrar(page: Page) {
  await ir(page, URL_GEMINI)
  const lista = await caja(page).waitFor({ timeout: 30_000 }).then(() => true, () => false)
  if (await fuera(page)) throw new SinEmpezar(SIN_SESION, '', true)
  if (!lista) throw new Error('Google Gemini no abrió su caja de pedidos. No se generó nada: si es la primera vez de esa cuenta, que el usuario abra gemini.google.com con ella y acepte su bienvenida.')
}

const dialogos = (page: Page) => page.locator('[role=dialog]:visible, [aria-modal=true]:visible, mat-dialog-container:visible')
/**
 * Cierra las presentaciones que Gemini pone encima («Crear videos con Gemini Omni», con su botón «Probar»: la primera vez
 * de cada cuenta tapa la caja, 23 de diciembre de 2026). Una que habla de términos o condiciones no se toca: la acepta el
 * usuario.
 */
async function quitarPresentacion(page: Page) {
  if (!(await dialogos(page).first().waitFor({ timeout: 2500 }).then(() => true, () => false))) return
  for (let i = 0; i < 3 && (await dialogos(page).count()); i++) {
    const dice = (await dialogos(page).last().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)
    if (/t[eé]rminos|condiciones|terms|acept|agree|consent/i.test(dice)) throw new Error(`Google Gemini pide aceptar algo antes de seguir: «${dice}». No se generó nada: que el usuario abra gemini.google.com con esa cuenta y lo conteste.`)
    if (i === 0) await page.keyboard.press('Escape')
    else await tocar(dialogos(page).last().locator('button').last()).catch(() => {})
    await page.waitForTimeout(900)
  }
}

/** Elige «Crear vídeo» en el menú «+». `false` si la cuenta no lo tiene (su plan o su país). */
async function modoVideo(page: Page): Promise<boolean> {
  if (await boton(page, 'movie').count()) return true
  await tocar(boton(page, 'plus'))
  const crear = opcion(page, 'movie')
  if (!(await crear.waitFor({ timeout: 6000 }).then(() => true, () => false))) {
    // En algunas cuentas va dentro de «Más herramientas», la última de las que llevan a otro menú.
    const mas = page.locator(`.cdk-overlay-container gem-menu-item:has(${icono('more_horiz')}):visible`).last()
    if (await mas.count()) await tocar(mas).catch(() => {})
    if (!(await crear.waitFor({ timeout: 4000 }).then(() => true, () => false))) {
      await page.keyboard.press('Escape')
      return false
    }
  }
  await tocar(crear)
  const puesto = await boton(page, 'movie').waitFor({ timeout: 10_000 }).then(() => true, () => false)
  if (puesto) await quitarPresentacion(page)
  return puesto
}

/** Lo que tiene la cuenta en Gemini, sin gastar: su uso y si puede hacer videos. */
export async function mirarGemini(page: Page): Promise<UsoGemini> {
  const uso = await leerUso(page)
  await entrar(page)
  return { usado: 0, ...uso, video: await modoVideo(page) }
}

/** Vertical u horizontal: el botón lleva el icono de lo que está puesto. */
async function orientar(page: Page, formato: string) {
  const quiero = formato === '16:9' ? 'crop_16_9' : 'crop_9_16'
  const puesto = boton(page, quiero)
  // El botón sale un momento después de elegir «Crear vídeo»: sin esperarlo, se buscaba el de la otra orientación.
  await boton(page, 'crop_16_9').or(boton(page, 'crop_9_16')).first().waitFor({ timeout: 10_000 })
  if (await puesto.count()) return
  await tocar(boton(page, quiero === 'crop_16_9' ? 'crop_9_16' : 'crop_16_9'))
  await tocar(opcion(page, quiero))
  if (!(await puesto.waitFor({ timeout: 8000 }).then(() => true, () => false))) throw new Error(`Google Gemini no dejó poner el video en ${formato}. No se generó nada.`)
}

/**
 * Sube las imágenes. La primera vez, Gemini puede pedir aceptar que se tienen sus derechos: eso lo declaró el usuario en
 * JARVIS (`derechos`), y solo un diálogo que habla de eso se acepta. Cualquier otro se dice y no se toca.
 */
async function subir(page: Page, rutas: string[]) {
  const archivos = rutas.map((ruta) => {
    const ext = extname(ruta).toLowerCase()
    return { name: `jarvis-${randomBytes(4).toString('hex')}${ext}`, mimeType: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg', buffer: readFileSync(ruta) }
  })
  await page.locator('input[type=file][accept^="image/"]').first().setInputFiles(archivos, { timeout: 15_000 })
  const fichas = page.locator('input-container uploader-file-preview')
  const fin = Date.now() + 60_000
  while (Date.now() < fin) {
    await page.waitForTimeout(700)
    const dialogo = dialogos(page).last()
    if (await dialogo.count()) {
      const dice = (await dialogo.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)
      if (!/im[aá]gen|image/i.test(dice) || !/derecho|rights|pol[ií]tica|policy/i.test(dice)) throw new Error(`Google Gemini pide algo antes de seguir: «${dice}». No se generó nada: que el usuario abra gemini.google.com con esa cuenta y lo conteste.`)
      await tocar(dialogo.locator('button').last())
      continue
    }
    if ((await fichas.count()) >= rutas.length && !(await fichas.locator('mat-progress-spinner, mat-spinner, [role=progressbar]').count())) return void (await page.waitForTimeout(1200))
  }
  throw new Error('Google Gemini no tomó la imagen. No se generó nada.')
}

/** Lo que se le escribe: que use la imagen de primer cuadro va dicho, porque la página no tiene otra forma de pedirlo. */
export function textoParaGemini(p: PedidoGemini): string {
  const imagen = p.primerCuadro
    ? 'Animate the attached image: use it as the exact first frame, and keep the same characters, faces, clothes and place.'
    : p.referencias.length
      ? 'Create one video. The attached images show how the characters and the place look: keep them the same.'
      : 'Create one video.'
  return `${imagen} ${p.prompt.split(/\s+/).join(' ')} ${p.formato === '16:9' ? 'Horizontal 16:9.' : 'Vertical 9:16.'}`
}

/** La última respuesta: su texto, su video si ya está y si acabó de contestar (salen sus botones de abajo). */
const respuesta = (page: Page) =>
  page.evaluate(() => {
    const r = [...document.querySelectorAll('model-response')].pop() as HTMLElement | undefined
    const video = [...(r?.querySelectorAll('video') ?? [])].map((v) => v.currentSrc || v.src).find((s) => s.includes('usercontent.google.com'))
    return { hay: !!r, video, acabo: !!r?.querySelector('message-actions'), texto: (r?.querySelector('message-content') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim().slice(0, 400) ?? '' }
  })

/**
 * Manda el pedido y espera el video. Si contesta que no le queda uso o que está lleno, no empezó y no gastó
 * (`SinEmpezar`): el pedido puede ir a otra cuenta. Otra contestación sin video es `Rechazado`, con lo que dijo.
 */
async function esperar(page: Page): Promise<string> {
  const enviar = boton(page, 'arrow_upward')
  await tocar(enviar)
  if (!(await page.locator('user-query').first().waitFor({ timeout: 15_000 }).then(() => true, () => false))) await tocar(enviar)
  const fin = Date.now() + TERMINA
  while (Date.now() < fin) {
    await page.waitForTimeout(2000)
    let r = await respuesta(page)
    if (r.acabo && !r.video) {
      // Los botones a veces salen un momento antes que el video.
      await page.waitForTimeout(5000)
      r = await respuesta(page)
      if (!r.video) {
        const motivo = motivoDeGemini(r.texto)
        if (motivo) throw new SinEmpezar(`Google Gemini no lo empezó: ${r.texto}`, r.texto)
        throw new Rechazado(`Google Gemini contestó sin video: ${r.texto || '(nada)'}`, r.texto)
      }
    }
    if (r.video) return r.video
  }
  throw new Error(`Google Gemini no acabó en ${TERMINA / 60_000} minutos.`)
}

/** Genera el video en una conversación nueva y lo baja a `carpeta`. `alLeer` recibe el uso cada vez que se lee. */
export async function generarEnGemini(page: Page, p: PedidoGemini, carpeta: string, alLeer: (u: UsoGemini) => void) {
  const antes = await leerUso(page)
  if (antes) alLeer(antes)
  if (antes && !clipsDeGemini(antes, Date.now())) throw new SinEmpezar('Google Gemini ya gastó su uso de estas horas con esta cuenta.', 'límite de uso')
  await entrar(page)
  if (!(await modoVideo(page))) {
    alLeer({ usado: 0, ...antes, video: false })
    throw new SinEmpezar('Google Gemini no ofrece «Crear vídeo» en esta cuenta (depende de su plan).', 'límite: sin video')
  }
  await orientar(page, p.formato)
  const imagenes = p.primerCuadro ? [p.primerCuadro] : p.referencias
  if (imagenes.length) await subir(page, imagenes)
  await caja(page).click({ timeout: 10_000 })
  await page.keyboard.insertText(textoParaGemini(p))
  await page.waitForTimeout(600)
  const fuente = await esperar(page).catch(async (e) => {
    // Sin uso: la página dice cuándo vuelve.
    if (e instanceof SinEmpezar) await leerUso(page).then((u) => u && alLeer(u), () => {})
    throw e
  })
  const r = await page.context().request.get(fuente, { timeout: 120_000 })
  const bytes = r.ok() ? await r.body() : Buffer.alloc(0)
  if (tipoDeArchivo(bytes) !== 'video') throw new Error(`Lo que bajó de Google Gemini no es un video (respondió ${r.status()}).`)
  mkdirSync(carpeta, { recursive: true })
  const ruta = join(carpeta, 'gemini.mp4')
  writeFileSync(ruta, bytes)
  const despues = await leerUso(page).catch(() => null)
  if (despues) alLeer({ ...despues, video: true, ...(antes && despues.usado > antes.usado ? { porClip: despues.usado - antes.usado } : {}) })
  return { creditos: 0, archivo: ruta }
}
