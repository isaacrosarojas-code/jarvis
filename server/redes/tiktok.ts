import type { Locator, Page } from 'playwright-core'
import { cerrar, elegirArchivo, pestana, SinSesion } from './navegador.ts'
import type { ModuloRed } from './index.ts'

/**
 * TikTok: programa un video desde TikTok Studio (tiktok.com/tiktokstudio/upload) con su texto, sus hashtags y su hora,
 * visible para todo el mundo. La API de TikTok publica en privado mientras la app no pase su auditoría.
 */

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const SESION = 'La sesión de TikTok se cerró: vuelve a conectarla en Opciones.'
const MESES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']
/** Las publicaciones de la cuenta en TikTok Studio, con su hora. */
const LISTA = 'https://www.tiktok.com/tiktokstudio/content'
/**
 * Una hora de la lista: `16 oct, 16:00`, y con el año si no es este: `1 ene 2027, 06:00`. El 31 de diciembre de 2026 JARVIS no
 * la reconoció con año, dio por fallado lo que sí quedó programado y subió el mismo video tres veces.
 */
const HORA = /(\d+) (ene|feb|mar|abr|may|jun|jul|ago|sept|oct|nov|dic)(?: (\d{4}))?, (\d\d:\d\d)/
const dos = (n: number) => String(n).padStart(2, '0')
/** El tour de las novedades de TikTok Studio («Mira la vista previa…»): tapa la página hasta que lo cierras. */
const TOUR = '.react-joyride__overlay'
/**
 * «¿Quieres activar las revisiones automáticas de contenido?» (derechos de la música y si es apto para Para ti): TikTok
 * lo pregunta al subir y tapa la página hasta que se responde (visto el 10 de diciembre de 2026). Ninguna subida pasaba.
 */
const REVISIONES = /revisiones autom[aá]ticas de contenido|automatic content checks/i
/** En la lista de publicaciones: cada fila, su botón «…» y lo que dice «Eliminar» en su menú y en la confirmación (10 de diciembre de 2026). */
const FILA = '[data-tt="components_PostTable_Absolute"]'
const MAS = 'button[data-tt="components_ActionCell_Clickable"]'
const ELIMINAR = /^(Eliminar|Delete)$/

/**
 * Cierra el tour cuando tapa lo que JARVIS va a pulsar. Sale la primera vez en un perfil nuevo (el de la app) y con cada
 * novedad. Su botón («Entendido», «Siguiente») o, si no se encuentra, Escape; y si sigue, se quita la capa.
 */
async function cerrarTour(page: Page) {
  for (let i = 0; i < 5 && (await page.locator(TOUR).isVisible().catch(() => false)); i++) {
    const boton = page.locator('.react-joyride__tooltip button, [class*=floater] button').last()
    if (await boton.isVisible().catch(() => false)) await boton.click({ timeout: 5000, force: true }).catch(() => {})
    else await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
  }
  await page.evaluate((s) => document.querySelectorAll(s).forEach((e) => e.remove()), TOUR).catch(() => {})
}

/** La ventana de las revisiones: el recuadro más chico que tiene la pregunta y sus dos botones. */
const ventanaDeRevisiones = (page: Page) =>
  page.locator('div').filter({ hasText: REVISIONES }).filter({ has: page.getByRole('button', { name: /^(Cancelar|Cancel)$/ }) }).last()

/**
 * Responde con «Cancelar», que deja la cuenta como estaba: activarlas es un ajuste de la cuenta y lo decide su dueño en
 * TikTok (Perfil → Ajustes). Si el botón no responde, la X o Escape.
 */
async function cerrarRevisiones(page: Page) {
  const v = ventanaDeRevisiones(page)
  const cancelar = v.getByRole('button', { name: /^(Cancelar|Cancel)$/ })
  if (await cancelar.isVisible().catch(() => false)) await cancelar.click({ timeout: 5000 }).catch(() => {})
  await page.waitForTimeout(500)
  if (await v.isVisible().catch(() => false)) await page.keyboard.press('Escape')
}

export const tiktok: ModuloRed = {
  id: 'tiktok',
  nombre: 'TikTok',
  // Directo al código QR: se entra escaneándolo con la app de TikTok del teléfono, sin contraseñas ni Google.
  login: 'https://www.tiktok.com/login/qrcode',
  // Según su documentación, TikTok deja programar de 15 minutos a 10 días antes (blog «Introducing Video Scheduler»).
  horizonteDias: 10,

  async cuenta(nav) {
    const r = await (await nav()).request.get('https://www.tiktok.com/passport/web/account/info/?aid=1988').catch(() => null)
    const datos = await r?.json().catch(() => null)
    return { cuenta: datos?.data?.username ? `@${datos.data.username}` : null }
  },

  // Lo programado que aún no sale se borra en la lista de TikTok Studio. Lo que no llegó a programarse no tiene qué borrar.
  async quitar(_ref, p, nav) {
    if (!p?.cuando || !nav) return
    const page = await pestana(await nav())
    await page.addLocatorHandler(page.locator(TOUR), () => cerrarTour(page))
    try {
      await page.goto(LISTA, { waitUntil: 'domcontentloaded' })
      if (page.url().includes('/login')) throw new SinSesion(SESION)
      await quitarDeLaLista(page, p.texto, p.cuando)
    } catch (e) {
      if (e instanceof SinSesion) throw e
      const captura = await page.screenshot().catch(() => undefined)
      throw Object.assign(new Error(e instanceof Error ? e.message : String(e)), { captura })
    } finally {
      await page.removeLocatorHandler(page.locator(TOUR)).catch(() => {})
      await cerrar(page)
    }
  },

  async foto(nav, ruta) {
    const { cuenta } = await this.cuenta(nav)
    if (!cuenta) throw new SinSesion(SESION)
    const page = await pestana(await nav())
    try {
      await page.goto(`https://www.tiktok.com/${cuenta}`, { waitUntil: 'domcontentloaded' })
      await ponerFoto(page, ruta)
    } catch (e) {
      const captura = await page.screenshot().catch(() => undefined)
      throw Object.assign(new Error(`Al cambiar la foto: ${e instanceof Error ? e.message : e}`), { captura })
    } finally {
      await cerrar(page)
    }
  },

  async programar(nav, p) {
    const ctx = await nav()
    const page = await pestana(ctx)
    await page.addLocatorHandler(page.locator(TOUR), () => cerrarTour(page))
    await page.addLocatorHandler(ventanaDeRevisiones(page), () => cerrarRevisiones(page))
    // Cada error dice en qué paso pasó, y guarda lo que se veía: si TikTok cambia su página, se sabe dónde.
    let paso = 'Al subir el video'
    try {
      // La otra vez pudo quedar sin que JARVIS lo viera: si ya está en la lista, no se sube de nuevo, y vale su hora.
      if (p.reintento) {
        await page.goto(LISTA, { waitUntil: 'domcontentloaded' })
        if (page.url().includes('/login')) throw new SinSesion(SESION)
        const fila = await buscar(page, p.texto, diaDeHoy())
        const cuando = fila && horaDe(fila)
        if (cuando) return { cuando }
        // Está, pero su hora no se entiende: subirlo otra vez lo repetiría en la cuenta.
        if (fila) {
          paso = 'Al mirar si ya estaba'
          throw new Error('TikTok ya tiene este video en su lista, con una hora que JARVIS no reconoce: no lo subo otra vez.')
        }
      }
      await subir(page, p.ruta)
      paso = 'Al escribir el texto'
      await escribir(page, p.texto, p.tags)
      paso = 'Al poner la hora'
      await ponerHora(page, p.cuando)
      paso = 'Al confirmar'
      await confirmar(page, p.texto, p.cuando)
    } catch (e) {
      if (e instanceof SinSesion) throw e
      // Sin sesión, TikTok Studio a veces tarda en mandar al login: la subida falla esperando dónde elegir el archivo.
      if (paso === 'Al subir el video' && page.url().includes('/login')) throw new SinSesion(SESION)
      const captura = await page.screenshot().catch(() => undefined)
      throw Object.assign(new Error(`${paso}: ${e instanceof Error ? e.message : e}`), { captura })
    } finally {
      // TikTok Studio guarda en IndexedDB una copia de cada video que se sube: sin borrarla, el perfil crece sin fin.
      const cdp = await ctx.newCDPSession(page).catch(() => null)
      await cdp?.send('Storage.clearDataForOrigin', { origin: 'https://www.tiktok.com', storageTypes: 'indexeddb' }).catch(() => {})
      await page.removeLocatorHandler(page.locator(TOUR)).catch(() => {})
      await page.removeLocatorHandler(ventanaDeRevisiones(page)).catch(() => {})
      await cerrar(page)
    }
  }
}

/** Qué foto tiene el perfil abierto: la imagen de cuenta más grande de la página, sin la firma ni el recorte, que cambian en cada visita. */
async function fotoDelPerfil(page: Page) {
  const foto = await page.waitForFunction(
    () => {
      const de = [...document.images].filter((e) => /^http.*-avt-/.test(e.currentSrc || e.src) && e.width > 80).sort((a, b) => b.width - a.width)[0]
      return de && (de.currentSrc || de.src).split(/[?~]/)[0]
    },
    undefined,
    { timeout: 20000 }
  )
  return (await foto.jsonValue()) as string
}

/**
 * «Editar perfil» → elegir la imagen → recortarla («Aplicar») → «Guardar» (la página del 31 de diciembre de 2026). El nombre y la
 * descripción no se tocan. La ventana se cierra antes de que la foto acabe de subir, y si la página se cierra ahí se
 * pierde: se espera a que cambie, y solo se da por puesta si el perfil, vuelto a abrir, enseña otra.
 */
export async function ponerFoto(page: Page, ruta: string, espera = 30_000) {
  const antes = await fotoDelPerfil(page)
  await page.getByRole('button', { name: /^(Editar perfil|Edit profile)$/ }).first().click({ timeout: 30000 })
  await page.locator('input[type=file]').first().waitFor({ state: 'attached', timeout: 15000 })
  await elegirArchivo(page, 'input[type=file]', ruta)
  const aplicar = page.getByRole('button', { name: /^(Aplicar|Apply)$/ }).last()
  await aplicar.click({ timeout: 20000 })
  await aplicar.waitFor({ state: 'hidden', timeout: 30000 })
  await page.getByRole('button', { name: /^(Guardar|Save)$/ }).last().click({ timeout: 20000 })
  for (const tope = Date.now() + espera; Date.now() < tope && (await fotoDelPerfil(page)) === antes; ) await page.waitForTimeout(1000)
  // Con la ventana aún abierta, TikTok dijo que no a algo: se ve en la captura del error.
  if (await page.getByRole('button', { name: /^(Guardar|Save)$/ }).last().isVisible().catch(() => false)) throw new Error('TikTok no cerró la ventana de editar el perfil: no guardó la foto.')
  await page.reload({ waitUntil: 'domcontentloaded' })
  if ((await fotoDelPerfil(page)) === antes) throw new Error('TikTok no guardó la foto: el perfil sigue con la de antes.')
}

async function subir(page: Page, ruta: string) {
  await page.goto('https://www.tiktok.com/tiktokstudio/upload?from=webapp', { waitUntil: 'domcontentloaded' })
  if (page.url().includes('/login')) throw new SinSesion(SESION)
  await page.locator('input[type=file]').first().waitFor({ state: 'attached', timeout: 60000 })
  await elegirArchivo(page, 'input[type=file]', ruta)
  await page.locator('[data-e2e=upload_status_container]').getByText('Cargado').waitFor({ timeout: 20 * 60000 })
}

/**
 * El texto y los hashtags. Cada hashtag se elige de las sugerencias, para que quede como enlace y no como texto suelto.
 * Al escribir «#», TikTok abre sus sugerencias y a veces se come las primeras letras (`#Diff` por `#ElDiff`): si no queda
 * igual, se borra y se vuelve a escribir.
 */
async function escribir(page: Page, texto: string, tags: string[]) {
  const esperado = [texto, ...tags.map((t) => '#' + t)].join(' ').replace(/\s+/g, ' ').trim().toLowerCase()
  let quedo = ''
  for (let intento = 0; intento < 3; intento++) if ((quedo = await escribirUnaVez(page, texto, tags, intento)) === esperado) return
  // Lo que quedó, para ver en el error qué se comió TikTok.
  throw new Error(`El texto no quedó como debía en TikTok: «${quedo.slice(-120)}».`)
}

async function escribirUnaVez(page: Page, texto: string, tags: string[], intento: number) {
  const editor = page.locator('[data-e2e=caption_container] [contenteditable=true]')
  await editor.click()
  // Seleccionar todo es Cmd+A en Mac: ahí Control+A solo lleva el cursor al principio, el nombre del archivo que pone
  // TikTok se quedaba y cada intento escribía el texto otra vez delante.
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Delete')
  // El 29 dic TikTok se comió media frase con la página recién abierta: la segunda vez va despacio y la última, de un golpe.
  if (intento < 2) await page.keyboard.type(texto.trim() + ' ', { delay: intento ? 70 : 20 })
  else await page.keyboard.insertText(texto.trim() + ' ')
  for (const tag of tags) {
    await page.keyboard.type('#')
    await page.waitForTimeout(800)
    await page.keyboard.type(tag, { delay: 80 })
    let caja: { x: number; y: number } | null = null
    for (let i = 0; i < 12 && !caja; i++) {
      await page.waitForTimeout(300)
      caja = await page.evaluate((tag) => {
        const re = new RegExp(`^#${tag}\\s+[\\d.,]+\\s*[KMB]?\\s+publicaciones$`, 'i')
        const hits = [...document.querySelectorAll<HTMLElement>('div, li')].filter((e) => re.test((e.innerText || '').trim().replace(/\s+/g, ' ')) && e.getBoundingClientRect().height > 0)
        const r = hits.sort((a, b) => a.innerText.length - b.innerText.length)[0]?.getBoundingClientRect()
        return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null
      }, tag)
    }
    // Un hashtag que nadie ha usado no sale en las sugerencias: se queda escrito tal cual.
    if (caja) await page.mouse.click(caja.x, caja.y)
    await page.waitForTimeout(400)
    if (!(await editor.innerText()).endsWith(' ')) await page.keyboard.type(' ')
  }
  return (await editor.innerText()).replace(/\s+/g, ' ').trim().toLowerCase()
}

async function ponerHora(page: Page, cuando: string) {
  const [fecha, hora] = cuando.split(' ')
  const [hh, mm] = hora.padStart(5, '0').split(':')
  const cont = page.locator('[data-e2e=schedule_container]')
  await cont.scrollIntoViewIfNeeded()
  const programacion = page.locator('input[name=postSchedule][value=schedule]')
  for (let i = 0; i < 2 && !(await programacion.isChecked()); i++) {
    await cont.getByText('Programación', { exact: true }).click()
    await page.waitForTimeout(1000)
    // La primera vez, TikTok pregunta si puede guardar el video en sus servidores hasta la hora.
    const permitir = page.getByRole('button', { name: 'Permitir' })
    if (await permitir.isVisible().catch(() => false)) {
      await permitir.click()
      await page.waitForTimeout(1000)
    }
  }
  if (!(await programacion.isChecked())) throw new Error('No pude marcar «Programación».')

  // TikTok alterna dos páginas para lo mismo, sin aviso (el 30 de octubre de 2026 volvió la vieja a media tarde).
  const menus = cont.getByRole('combobox', { name: 'Select date' })
  const campos = cont.locator('input[readonly]')
  await menus.or(campos).first().waitFor({ timeout: 15000 }).catch(() => {
    throw new Error('No encontré la fecha ni la hora: TikTok cambió su página.')
  })
  await ((await menus.isVisible()) ? ponerEnMenus : ponerEnCampos)(page, cont, fecha, hh, mm)
  const visible = await page.locator('[data-e2e=video_visibility_container]').innerText()
  if (!visible.includes('Todo el mundo')) throw new Error('La visibilidad no es «Todo el mundo».')
}

/** La página del 22 de octubre de 2026: un calendario y dos ruedas, que enseñan lo elegido en `.Picker__value` (`23 oct 2026` y `13:00`). */
async function ponerEnMenus(page: Page, cont: Locator, fecha: string, hh: string, mm: string) {
  const campoFecha = cont.getByRole('combobox', { name: 'Select date' })
  const campoHora = cont.getByRole('combobox', { name: 'Select time' })
  const valor = async (campo: Locator) => (await campo.locator('.Picker__value').innerText()).trim()
  const [anio, mes, dia] = fecha.split('-').map(Number)
  await campoFecha.click()
  const cal = page.getByRole('dialog').filter({ has: page.locator('.DatePicker__panel') })
  for (let i = 0; i < 2 && (await cal.locator('.DatePicker__titleMonth').innerText()).trim() !== MESES[mes - 1]; i++) await cal.getByRole('button', { name: 'Next month' }).click()
  const boton = cal.locator('button.DatePicker__day[data-outside=false][data-disabled=false]', { hasText: new RegExp(`^${dia}$`) })
  if (!(await boton.count())) throw new Error(`TikTok todavía no deja programar para el ${fecha}.`)
  await boton.click()
  await page.waitForTimeout(500)

  // La rueda se anima: el campo cambia un momento después del clic.
  for (let i = 0; i < 3 && (await valor(campoHora)) !== `${hh}:${mm}`; i++) {
    await campoHora.click()
    const ruedas = page.getByRole('dialog').filter({ has: page.locator('.TimePicker__panel') })
    await ruedas.getByRole('option', { name: `Hours ${hh}`, exact: true }).click()
    await page.waitForTimeout(800)
    await ruedas.getByRole('option', { name: `Minutes ${mm}`, exact: true }).click()
    await page.waitForTimeout(800)
    await page.keyboard.press('Escape') // cierra las ruedas
    await page.waitForTimeout(500)
  }
  const puesto = `${await valor(campoFecha)} ${await valor(campoHora)}`
  if (puesto !== `${dia} ${MESES3[mes - 1]} ${anio} ${hh}:${mm}`) throw new Error(`La hora no quedó: ${puesto}.`)
}

/** La página de siempre: dos campos, la hora (`14:30`) y la fecha (`2026-10-30`), con un calendario y dos listas. */
async function ponerEnCampos(page: Page, cont: Locator, fecha: string, hh: string, mm: string) {
  const [campoHora, campoFecha] = [cont.locator('input[readonly]').nth(0), cont.locator('input[readonly]').nth(1)]
  const [, mes, dia] = fecha.split('-').map(Number)
  await campoFecha.click()
  const cal = page.locator('.calendar-wrapper')
  for (let i = 0; i < 2 && (await cal.locator('.month-title').innerText()).trim() !== MESES[mes - 1]; i++) await cal.locator('[class*=arrow]').last().click()
  const boton = cal.locator('span.day.valid', { hasText: new RegExp(`^${dia}$`) })
  if (!(await boton.count())) throw new Error(`TikTok todavía no deja programar para el ${fecha}.`)
  await boton.click()
  await page.waitForTimeout(500)

  // La lista se anima: el campo cambia un momento después del clic.
  for (let i = 0; i < 3 && (await campoHora.inputValue()) !== `${hh}:${mm}`; i++) {
    await campoHora.click()
    await page.waitForTimeout(500)
    await page.locator('.tiktok-timepicker-left', { hasText: new RegExp(`^${hh}$`) }).click()
    await page.waitForTimeout(800)
    await page.locator('.tiktok-timepicker-right', { hasText: new RegExp(`^${mm}$`) }).click()
    await page.waitForTimeout(800)
    await page.mouse.click(400, 20) // cierra las listas: un clic en la franja vacía de arriba
    await page.waitForTimeout(500)
  }
  const puesto = `${await campoFecha.inputValue()} ${await campoHora.inputValue()}`
  if (puesto !== `${fecha} ${hh}:${mm}`) throw new Error(`La hora no quedó: ${puesto}.`)
}

/**
 * Pulsa «Programar». Si TikTok no ha terminado de revisar el video, pregunta «¿Seguir con la publicación?» con un botón
 * «Publicar ahora» que respeta la hora (probado el 2026-10-08): la revisión termina sola. Luego comprueba en la lista de
 * publicaciones que salga con su hora y no como ya publicado.
 */
async function confirmar(page: Page, texto: string, cuando: string) {
  const boton = page.locator('[data-e2e=post_video_button]')
  await page.waitForFunction(() => document.querySelector('[data-e2e=post_video_button]')?.getAttribute('aria-disabled') !== 'true', null, { timeout: 120000 })
  await boton.click()
  const seguir = page.getByRole('button', { name: 'Publicar ahora' })
  await Promise.race([page.waitForURL((u) => !u.href.includes('/upload'), { timeout: 30000 }), seguir.waitFor({ timeout: 30000 })]).catch(() => {})
  if (await seguir.isVisible().catch(() => false)) await seguir.click()
  await page.waitForURL((u) => !u.href.includes('/upload'), { timeout: 60000 }).catch(() => {
    throw new Error('TikTok no confirmó la programación.')
  })

  const fecha = cuando.slice(0, 10)
  const etiqueta = etiquetaDe(cuando)
  const inicio = texto.trim().replace(/\s+/g, ' ').slice(0, 40)
  const yaSale = async () => {
    let fila = await buscar(page, texto, fecha)
    if (fila && horaDe(fila) === cuando) return true
    // TikTok a veces pone la hora en un nodo hermano del título: la página ya muestra gancho + etiqueta.
    const cuerpo = (await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '))).slice(0, 20000)
    return cuerpo.includes(inicio) && conEtiqueta(cuando).test(cuerpo)
  }
  if (await yaSale()) return
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  if (!(await yaSale())) throw new Error(`En la lista de TikTok no sale programado para el ${etiqueta}.`)
}

/**
 * Busca un video en la lista de publicaciones por el principio de su texto y devuelve su fila, con su hora, o `null`. La
 * lista va de lo que sale más tarde a lo que salió antes y solo dibuja lo que se ve: se baja poco a poco, y se deja de
 * buscar al ver filas de antes del día `hasta` (`'2026-10-16'`) o al llegar al final. Antes solo se miraba lo de arriba,
 * y un video que llenaba un hueco de días antes salía como fallado aunque estuviera programado.
 */
export async function buscar(page: Page, texto: string, hasta: string): Promise<string | null> {
  const inicio = texto.trim().replace(/\s+/g, ' ').slice(0, 40)
  await page.waitForFunction((re) => new RegExp(re).test(document.body.innerText), HORA.source, { timeout: 30000 }).catch(() => {})
  let ultima = ''
  for (let i = 0, quieto = 0; i < 150 && quieto < 4; i++) {
    const { fila, horas } = await page.evaluate(
      ({ inicio, re }) => {
        // Antes el tope era 400 y TikTok ya mete «21 nov, 12:00 (GMT-5) Lima» + privacidad: la fila real
        // pasaba de 400 y JARVIS solo veía el título, sin la hora, y fallaba al confirmar.
        const filas = [...document.querySelectorAll<HTMLElement>('div')].filter(
          (d) => d.innerText?.includes(inicio) && d.innerText.length < 1200 && d.innerText.length > inicio.length + 5
        )
        const conHora = filas.filter((d) => new RegExp(re).test(d.innerText))
        const candidatas = conHora.length ? conHora : filas
        const fila = candidatas.sort((a, b) => a.innerText.length - b.innerText.length)[0]?.innerText.replace(/\s+/g, ' ') ?? null
        return { fila, horas: [...document.body.innerText.matchAll(new RegExp(re, 'g'))].map((m) => m[0]) }
      },
      { inicio, re: HORA.source }
    )
    if (fila) return fila
    if (horas.some((h) => (horaDe(h) ?? hasta) < hasta)) return null
    // Si lo último que se ve no cambia al bajar, ya es el final.
    quieto = horas.at(-1) === ultima ? quieto + 1 : 0
    ultima = horas.at(-1) ?? ''
    await page.mouse.move(600, 600)
    await page.mouse.wheel(0, 400)
    await page.waitForTimeout(900)
  }
  return null
}

/** La hora como la escribe la lista: `2026-10-16 16:00` es `16 oct, 16:00`. */
const etiquetaDe = (cuando: string) => {
  const [fecha, hora] = cuando.split(' ')
  return `${Number(fecha.slice(8))} ${MESES3[Number(fecha.slice(5, 7)) - 1]}, ${hora.padStart(5, '0')}`
}

/** Esa hora en la lista, con el año o sin él. */
const conEtiqueta = (cuando: string) => {
  const [dia, hora] = etiquetaDe(cuando).split(', ')
  return new RegExp(`(?<!\\d)${dia}(?: ${cuando.slice(0, 4)})?, ${hora}`)
}

/**
 * Borra de la lista de publicaciones la que tiene ese texto y esa hora, y solo esa: su «…», «Eliminar» y la confirmación.
 * Si ya no está, no hace nada. Si hay otra con el mismo texto a otra hora, o la lista no cargó, no toca nada y lo dice.
 * Se da por borrada cuando su fila deja de salir, no cuando se pulsó el botón.
 */
export async function quitarDeLaLista(page: Page, texto: string, cuando: string) {
  const etiqueta = etiquetaDe(cuando)
  const inicio = texto.trim().replace(/\s+/g, ' ').slice(0, 40)
  const suyas = page.locator(FILA).filter({ hasText: inicio }).filter({ hasText: conEtiqueta(cuando) })
  const sigue = async () => !!(await buscar(page, texto, cuando.slice(0, 10))) && (await suyas.count()) > 0
  if (!(await buscar(page, texto, cuando.slice(0, 10)))) {
    const cargo = await page.evaluate((re) => new RegExp(re).test(document.body.innerText), HORA.source)
    if (!cargo) throw new Error('La lista de publicaciones de TikTok no cargó: no se sabe si el video sigue ahí.')
    return
  }
  const n = await suyas.count()
  if (n !== 1) throw new Error(n ? `En TikTok hay ${n} publicaciones con ese texto para el ${etiqueta}: no toqué ninguna.` : `En TikTok hay un video con ese texto, pero no para el ${etiqueta}: no lo toqué.`)
  const fila = suyas.first()
  await fila.scrollIntoViewIfNeeded()
  await fila.locator(MAS).last().click({ timeout: 10000 })
  await page.locator('[role=dialog]').getByText(ELIMINAR).last().click({ timeout: 10000 })
  // La confirmación es un botón de verdad con el mismo nombre; lo del menú no lo es.
  await page.getByRole('button', { name: ELIMINAR }).last().click({ timeout: 10000 }).catch(() => {})
  const sefue = await fila.waitFor({ state: 'detached', timeout: 20000 }).then(() => true, () => false)
  if (sefue) return
  await page.reload({ waitUntil: 'domcontentloaded' })
  if (await sigue()) throw new Error(`TikTok no borró la publicación del ${etiqueta}.`)
}

/** La hora de una fila de la lista (`16 oct, 16:00`) como la guarda JARVIS (`2026-10-16 16:00`). Si la lista no dice el año, el que la deja más cerca de hoy. */
export function horaDe(fila: string): string | null {
  const m = HORA.exec(fila)
  if (!m) return null
  const mes = MESES3.indexOf(m[2]) + 1
  const hoy = new Date()
  const anio = m[3] ?? hoy.getFullYear() + (mes - (hoy.getMonth() + 1) > 6 ? -1 : mes - (hoy.getMonth() + 1) < -6 ? 1 : 0)
  return `${anio}-${dos(mes)}-${dos(Number(m[1]))} ${m[4]}`
}

/** Hoy, como `'2026-10-11'`. */
const diaDeHoy = () => {
  const d = new Date()
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`
}

