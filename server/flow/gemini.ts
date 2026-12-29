import { createHash, randomBytes } from 'node:crypto'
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
/** Casi siempre tarda de 1 a 3 minutos, pero de noche pasa de 8 y al final lo entrega (23 de diciembre de 2026). */
const TERMINA = 5 * 60_000

/** Lo sigue haciendo: la cuenta se suelta para otro pedido y este se recoge después, sin gastar otro (`AMedias`). */
export class Tarda extends Error {}
const TROPIEZO = /encounter(ing|ed) an error|something went wrong|had (an|a) (error|problem)|algo (ha salido|sali[oó]) mal|se ha producido un error|ocurri[oó] un error|tengo un problema|hard time fulfilling|me est[aá] costando/i

export interface PedidoGemini {
  prompt: string
  formato: string
  /** La imagen donde empieza el video, si la hay; las referencias solo dicen cómo son los personajes y el lugar. */
  primerCuadro?: string
  referencias: string[]
}

/**
 * Lo que se le pidió y aún no se ha recogido: su conversación, por clip. Si tarda más de `TERMINA`, o JARVIS se cierra a
 * medias, Gemini lo termina igual; al pedir otra vez ese clip se recoge de ahí, sin gastar otro.
 */
export interface AMedias {
  leer(clave: string): string | undefined
  poner(clave: string, url: string | undefined): void
}
/**
 * El mismo clip: mismo cuadro, misma orientación y misma frase, aunque lo demás del pedido cambie de palabras. Una escena con
 * varias tomas lleva imágenes de referencia y no un cuadro: ahí es la misma con las mismas imágenes y el mismo pedido.
 */
export function claveDeClip(p: PedidoGemini): string | undefined {
  if (!p.primerCuadro && p.referencias.length) {
    const suma = createHash('sha1')
    for (const r of p.referencias) suma.update(readFileSync(r))
    return suma.update(`|${p.formato}|${p.prompt.replace(/\s+/g, ' ').trim()}`).digest('hex').slice(0, 20)
  }
  const frase = /[«"“]([^»"”]{6,})[»"”]/.exec(p.prompt)?.[1].toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  if (!p.primerCuadro || !frase) return undefined
  return createHash('sha1').update(readFileSync(p.primerCuadro)).update(`|${p.formato}|${frase}`).digest('hex').slice(0, 20)
}
const CONVERSACION = /^https:\/\/gemini\.google\.com\/app\/[\w-]{6,}/

export const paginaGemini = (b: Browser): Promise<Page> => paginaNueva(b, { ancho: 1400, alto: 1000 })

const icono = (nombre: string) => `mat-icon[fonticon="${nombre}"]`
const caja = (page: Page) => page.locator('input-container rich-textarea .ql-editor').first()
/** Un botón de la caja del pedido, por su icono. El de vertical u horizontal salió de la caja a una fila debajo (28 de diciembre de 2026). */
const boton = (page: Page, nombre: string) => page.locator(`:is(input-container, .input-companion-container, input-companion-chip) button:has(${icono(nombre)}):visible`).first()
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

/**
 * Lo que tapa la caja del pedido: lo que dice y dónde está su botón de seguir (el último). `null` si nada la tapa. Se mira
 * qué hay encima de la caja y no cómo se llama: la presentación de Gemini no es uno de sus diálogos de siempre, y
 * buscarla por su etiqueta no la veía (23 de diciembre de 2026).
 */
const encima = (page: Page) => page.evaluate(ENCIMA) as Promise<{ dice: string; x?: number; y?: number } | null>
// En texto: con `tsx`, las funciones con nombre dentro de `evaluate` llaman a un `__name` que la página no tiene.
const ENCIMA = String.raw`(() => {
  const en = (x, y) => {
    let e = document.elementFromPoint(x, y)
    for (let d; (d = e?.shadowRoot?.elementFromPoint(x, y)) && d !== e; ) e = d
    return e
  }
  const arriba = (e) => {
    const lista = []
    for (let x = e; x; x = x.parentElement ?? x.getRootNode().host) lista.push(x)
    return lista
  }
  const botones = (raiz) => [...raiz.querySelectorAll('*')].flatMap((e) => [...(e.matches('button, [role=button]') && e.getClientRects().length && !e.disabled ? [e] : []), ...(e.shadowRoot ? botones(e.shadowRoot) : [])])
  const caja = document.querySelector('input-container')
  if (!caja) return null
  const r = caja.getBoundingClientRect()
  // Varios puntos de la caja: la ventana puede tapar solo una parte.
  const tapan = [0.15, 0.5, 0.85].flatMap((x) => [0.15, 0.5, 0.85].map((y) => en(r.x + r.width * x, r.y + r.height * y))).filter((e) => e && !arriba(e).includes(caja) && !e.contains(caja))
  if (!tapan.length) return null
  // El fondo oscuro no tiene botones: la ventana está en el centro de la página.
  for (const desde of [en(innerWidth / 2, innerHeight / 2), ...tapan]) {
    const sube = arriba(desde)
    const flota = sube.findIndex((e) => e.matches('dialog, [popover]') || getComputedStyle(e).position === 'fixed')
    const ventana = sube.slice(0, flota + 1).find((e) => botones(e).length)
    if (!ventana || ventana.contains(caja)) continue
    const b = botones(ventana).pop().getBoundingClientRect()
    return { dice: ventana.innerText.replace(/\s+/g, ' ').trim().slice(0, 300), x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }
  return { dice: '' }
})()`

const pideAlgo = (dice: string) => new Error(`Google Gemini pide algo antes de seguir: «${dice}». No se generó nada: que el usuario abra gemini.google.com con esa cuenta y lo conteste.`)
/**
 * Quita lo que Gemini pone encima de la caja: sus presentaciones («Crear videos con Gemini Omni», con «Probar») y los
 * menús que quedaron abiertos. Una que habla de términos o condiciones no se toca: la contesta el usuario. La de los
 * derechos de las imágenes ya la declaró en JARVIS (`derechos`), y se acepta.
 */
async function despejar(page: Page) {
  for (let i = 0; i < 4; i++) {
    const hay = await encima(page)
    if (!hay) return
    const derechos = /im[aá]gen|image/i.test(hay.dice) && /derecho|rights|pol[ií]tica|policy/i.test(hay.dice)
    if (!derechos && /t[eé]rminos|condiciones|terms|acept|agree|consent/i.test(hay.dice)) throw pideAlgo(hay.dice)
    if (hay.x !== undefined && hay.y !== undefined) await page.mouse.click(hay.x, hay.y)
    else await page.keyboard.press('Escape')
    await page.waitForTimeout(900)
  }
}

/** «Crear vídeo», con una segunda vuelta en una página nueva: el menú a veces abre a medias. `false` si la cuenta no lo tiene. */
async function modoVideo(page: Page): Promise<boolean> {
  if (await elegirVideo(page).catch(() => false)) return true
  await entrar(page)
  return elegirVideo(page)
}

/** Elige «Crear vídeo» en el menú «+». `false` si no está. */
async function elegirVideo(page: Page): Promise<boolean> {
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
  // La presentación sale un momento después, la primera vez de cada cuenta.
  if (puesto) await page.waitForTimeout(2000), await despejar(page)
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

/** Sube las imágenes. La primera vez, Gemini puede pedir aceptar que se tienen sus derechos (`despejar`). */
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
    await despejar(page)
    if ((await fichas.count()) >= rutas.length && !(await fichas.locator('mat-progress-spinner, mat-spinner, [role=progressbar]').count())) return void (await page.waitForTimeout(1200))
  }
  throw new Error('Google Gemini no tomó la imagen. No se generó nada.')
}

/**
 * Pone el cursor en la caja, aunque una presentación salga justo entonces. Cuando el uso no alcanza para otro video, Gemini
 * no lo dice: deja la caja gris y sin poder escribir (24 de diciembre de 2026, con 88 % usado y clips que gastaban 15 %).
 */
async function hayCaja(page: Page) {
  for (const fin = Date.now() + 12_000; (await caja(page).getAttribute('contenteditable').catch(() => null)) === 'false'; ) {
    if (Date.now() > fin) throw new SinEmpezar('Google Gemini no deja pedir otro video: lo que le queda de uso en estas horas no alcanza.', 'límite de uso')
    await page.waitForTimeout(600)
    await despejar(page)
  }
}
async function escribirEn(page: Page) {
  await hayCaja(page)
  for (let i = 0; ; i++) {
    await despejar(page)
    const si = await caja(page).click({ timeout: 4000 }).then(() => true, (e) => { if (i === 3) throw e; return false })
    if (si) return
  }
}

/**
 * Los nombres de estudios y marcas de otros, fuera: con «Pixar-quality» en el pedido, Gemini contestó «due to interests of
 * third-party content providers» y no hizo el clip (23 de diciembre de 2026). El estilo se dice con palabras.
 */
const sinMarcas = (t: string) =>
  t
    .replace(/\b(?:Pixar|Disney|DreamWorks|Illumination)(?:[\s/]+(?:Pixar|Disney))?[-\s](?:quality|level|grade)\b/gi, 'high-end')
    .replace(/\b(?:Pixar|Disney|DreamWorks|Illumination)(?:[\s/]+(?:Pixar|Disney))?(?:[-\s](?:like|style|esque))?\b/gi, 'modern animated film style')

/** Lo que se le escribe: que use la imagen de primer cuadro va dicho, porque la página no tiene otra forma de pedirlo. */
export function textoParaGemini(p: PedidoGemini): string {
  const imagen = p.primerCuadro
    ? 'Animate the attached image: use it as the exact first frame, and keep the same characters, faces, clothes and place.'
    : p.referencias.length
      ? 'Create one video. The attached images show how the characters and the place look: keep them the same.'
      : 'Create one video.'
  return `${imagen} ${sinMarcas(p.prompt.split(/\s+/).join(' '))} ${p.formato === '16:9' ? 'Horizontal 16:9.' : 'Vertical 9:16.'}`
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
async function mandar(page: Page) {
  const enviar = boton(page, 'arrow_upward')
  await despejar(page)
  await tocar(enviar)
  if (!(await page.locator('user-query').first().waitFor({ timeout: 15_000 }).then(() => true, () => false))) await tocar(enviar)
}

async function esperar(page: Page, alEmpezar: (url: string) => void = () => {}): Promise<string> {
  const fin = Date.now() + TERMINA
  let dicha = false
  while (Date.now() < fin) {
    await page.waitForTimeout(2000)
    // Su dirección sale unos segundos después de mandarlo.
    if (!dicha && CONVERSACION.test(page.url())) {
      dicha = true
      alEmpezar(page.url())
    }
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
  throw new Tarda(`Google Gemini no acabó en ${TERMINA / 60_000} minutos y lo sigue haciendo: pide este mismo clip otra vez en un rato (el mismo cuadro y la misma frase) y JARVIS recoge el que ya empezó, sin gastar otro.`)
}

/** Genera el video en una conversación nueva y lo baja a `carpeta`. `alLeer` recibe el uso cada vez que se lee. */
export async function generarEnGemini(page: Page, p: PedidoGemini, carpeta: string, alLeer: (u: UsoGemini) => void, aMedias?: AMedias) {
  const clave = aMedias && claveDeClip(p)
  const recogido = clave ? await recoger(page, aMedias.leer(clave)) : undefined
  if (recogido) {
    aMedias!.poner(clave!, undefined)
    return { creditos: 0, archivo: await bajar(page, recogido, carpeta) }
  }
  const apuntar = (url: string | undefined) => clave && aMedias.poner(clave, url)
  const antes = await leerUso(page)
  if (antes) alLeer(antes)
  if (antes && !clipsDeGemini(antes, Date.now())) throw new SinEmpezar('Google Gemini ya gastó su uso de estas horas con esta cuenta.', 'límite de uso')
  const pedir = async () => {
    await entrar(page)
    if (!(await modoVideo(page))) {
      alLeer({ usado: 0, ...antes, video: false })
      throw new SinEmpezar('Google Gemini no enseñó «Crear vídeo» en esta cuenta: si es de un plan sin videos, no lo tiene; si ya los hizo, se vuelve a probar en unos minutos.', 'sin botón de video')
    }
    await hayCaja(page)
    await orientar(page, p.formato)
    const imagenes = p.primerCuadro ? [p.primerCuadro] : p.referencias
    if (imagenes.length) await subir(page, imagenes)
    await escribirEn(page)
    await page.keyboard.insertText(textoParaGemini(p))
    await page.waitForTimeout(600)
    await mandar(page)
    return esperar(page, apuntar).catch((e) => {
      // Dijo que no: ahí no hay nada que recoger.
      if (e instanceof Rechazado || e instanceof SinEmpezar) apuntar(undefined)
      throw e
    })
  }
  // Un tropiezo suyo («I seem to be encountering an error») se quita pidiéndolo otra vez, en otra conversación.
  const fuente = await pedir().catch((e) => {
    if (e instanceof Rechazado && TROPIEZO.test(e.aviso)) return pedir()
    throw e
  }).catch(async (e) => {
    // Sin uso: la página dice cuándo vuelve.
    if (e instanceof SinEmpezar) await leerUso(page).then((u) => u && alLeer(u), () => {})
    throw e
  })
  const ruta = await bajar(page, fuente, carpeta)
  apuntar(undefined)
  const despues = await leerUso(page).catch(() => null)
  if (despues) alLeer({ ...despues, video: true, ...(antes && despues.usado > antes.usado ? { porClip: despues.usado - antes.usado } : {}) })
  return { creditos: 0, archivo: ruta }
}

/** El clip de una conversación de antes, si lo terminó (o lo que tarde en terminarlo); si dijo que no o ya no está, nada. */
async function recoger(page: Page, url: string | undefined): Promise<string | undefined> {
  if (!url) return undefined
  await ir(page, url)
  if (!(await page.locator('model-response').first().waitFor({ timeout: 20_000 }).then(() => true, () => false))) return undefined
  return esperar(page).catch((e) => {
    if (e instanceof Rechazado || e instanceof SinEmpezar) return undefined
    throw e
  })
}

async function bajar(page: Page, fuente: string, carpeta: string): Promise<string> {
  const r = await page.context().request.get(fuente, { timeout: 120_000 })
  const bytes = r.ok() ? await r.body() : Buffer.alloc(0)
  if (tipoDeArchivo(bytes) !== 'video') throw new Error(`Lo que bajó de Google Gemini no es un video (respondió ${r.status()}).`)
  mkdirSync(carpeta, { recursive: true })
  const ruta = join(carpeta, 'gemini.mp4')
  writeFileSync(ruta, bytes)
  return ruta
}
