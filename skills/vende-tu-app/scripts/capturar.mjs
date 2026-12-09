// Saca la app de su página: capturas en celular y en computadora, el texto que dice y su logo, en
// productos/<producto>/. Es lo que enseñan los planos `pantalla` y lo que el agente lee para escribir producto.json.
//
//   node <skill>/scripts/capturar.mjs <url> [--producto <nombre>] [--rutas /,/precios,/funciones] [--idioma es-PE]
//
// Desde la carpeta de la card (la de arriba de los videos). Deja, por cada ruta (`/` se llama «inicio»):
//   capturas/movil-<ruta>.png          la primera pantalla en un celular (390×844, a 3×)
//   capturas/movil-<ruta>-larga.jpg    la página entera en el celular, hasta 4200 px de alto: para `desliza`
//   capturas/pc-<ruta>.png             la primera pantalla en una computadora (1440×900, a 1,5×)
//   pagina.txt                         el texto de cada ruta, para sacar qué es, para quién y qué promete
//   logo.png                           el icono de la app, si la página trae uno de 120 px o más
//   producto.json                      un borrador con lo que se lee solo (solo si no existe: lo demás lo escribe el agente)
//
// Lo de dentro de la app (el panel, una cuenta) no se ve sin entrar: esas capturas las manda el usuario y van en
// capturas/ con el nombre que se quiera. Son las mejores.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const AQUI = dirname(fileURLToPath(import.meta.url))
const BASE = process.env.JARVIS_SKILLS ? join(process.env.JARVIS_SKILLS, 'video-base', 'scripts') : join(AQUI, '..', '..', 'video-base', 'scripts')
const { abrirChrome } = await import(pathToFileURL(join(BASE, 'chrome.mjs')).href)

const args = process.argv.slice(2)
const opcion = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined)
const url = args.find((a) => /^https?:\/\//.test(a))
if (!url) {
  console.error('Uso: node capturar.mjs <url> [--producto <nombre>] [--rutas /,/precios] [--idioma es-PE]')
  process.exit(1)
}
const origen = new URL(url)
const host = origen.hostname.replace(/^www\./, '')
const slug = opcion('--producto') || host.split('.')[0].toLowerCase().replace(/[^a-z0-9-]/g, '-')
const idioma = opcion('--idioma') || 'es-PE'
const rutas = (opcion('--rutas') || origen.pathname || '/').split(',').map((r) => r.trim() || '/')
const carpeta = resolve('productos', slug)
mkdirSync(join(carpeta, 'capturas'), { recursive: true })

/** Un navegador de verdad (no el headless shell, que espera a que le den cada cuadro): Edge o Chrome. */
function navegador() {
  const hay = [process.env.CHROME, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/opt/google/chrome/chrome', '/usr/bin/google-chrome',
    '/opt/microsoft/msedge/msedge', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter((p) => p && existsSync(p) && !/headless-shell/i.test(p))
  if (!hay.length) throw new Error('No encontré Edge ni Chrome. Pon la ruta en la variable CHROME.')
  return hay[0]
}

const EQUIPOS = {
  movil: { width: 390, height: 844, deviceScaleFactor: 3, mobile: true,
    agente: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Mobile Safari/537.36' },
  pc: { width: 1440, height: 900, deviceScaleFactor: 1.5, mobile: false,
    agente: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36' }
}

// Baja la página de a poco (lo que aparece al llegar, aparece) y vuelve arriba; quita los avisos de cookies fijos.
const PREPARAR = `(async () => {
  const pausa = (ms) => new Promise((r) => setTimeout(r, ms))
  for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 6000); y += innerHeight * 0.8) { scrollTo(0, y); await pausa(220) }
  scrollTo(0, 0)
  await pausa(700)
  for (const e of document.querySelectorAll('body *')) {
    const c = getComputedStyle(e)
    if ((c.position === 'fixed' || c.position === 'sticky') && /cookie|consent|privacidad|rgpd|gdpr/i.test(e.innerText || '') && e.getBoundingClientRect().height < innerHeight * 0.6) e.remove()
  }
  return true
})()`

// Los colores que más pinta la página (fondos de botones y del cuerpo), para elegir el acento y el fondo.
const COLORES = `(() => {
  const hex = (c) => { const m = c.match(/\\d+(\\.\\d+)?/g); if (!m || (m[3] !== undefined && Number(m[3]) < 0.5)) return null
    return '#' + m.slice(0, 3).map((x) => Math.round(Number(x)).toString(16).padStart(2, '0')).join('').toUpperCase() }
  const cuenta = new Map()
  const sumar = (c, peso) => { const h = c && hex(c); if (h) cuenta.set(h, (cuenta.get(h) || 0) + peso) }
  sumar(getComputedStyle(document.body).backgroundColor, 5)
  for (const e of document.querySelectorAll('button, a, [class*=btn], [class*=button]')) {
    const r = e.getBoundingClientRect()
    if (r.width * r.height > 400) sumar(getComputedStyle(e).backgroundColor, 1)
  }
  const tema = document.querySelector('meta[name=theme-color]')?.content
  return { tema: tema || null, vistos: [...cuenta].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c]) => c) }
})()`

const DATOS = `(() => ({
  titulo: document.title,
  sitio: document.querySelector('meta[property="og:site_name"]')?.content || '',
  descripcion: document.querySelector('meta[name=description]')?.content || document.querySelector('meta[property="og:description"]')?.content || '',
  iconos: [...document.querySelectorAll('link[rel~=icon], link[rel~=apple-touch-icon]')].map((l) => ({ href: l.href, sizes: l.sizes?.value || '', rel: l.rel })),
  texto: document.body.innerText.slice(0, 8000)
}))()`

process.env.CHROME = navegador()
const c = await abrirChrome({ extra: ['--disable-quic', '--disable-blink-features=AutomationControlled', `--lang=${idioma}`] })
const evaluar = async (codigo) => (await c.enviar('Runtime.evaluate', { expression: codigo, awaitPromise: true, returnByValue: true })).result.value
const nombreDe = (ruta) => (ruta === '/' ? 'inicio' : ruta.replace(/^\/+|\/+$/g, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase())
const textos = []
let datos = null
let colores = null
let salida = 0
try {
  for (const ruta of rutas) {
    const destino = new URL(ruta, origen).href
    const nombre = nombreDe(ruta)
    for (const [equipo, e] of Object.entries(EQUIPOS)) {
      await c.enviar('Emulation.setDeviceMetricsOverride', { width: e.width, height: e.height, deviceScaleFactor: e.deviceScaleFactor, mobile: e.mobile })
      // En el idioma de quien va a ver el video: la página que sale en inglés no le vende a nadie en Perú.
      await c.enviar('Emulation.setUserAgentOverride', { userAgent: e.agente, acceptLanguage: `${idioma},${idioma.split('-')[0]};q=0.9` })
      await c.enviar('Emulation.setLocaleOverride', { locale: idioma }).catch(() => {})
      const cargada = new Promise((r) => c.alEvento('Page.loadEventFired', r))
      await c.enviar('Page.navigate', { url: destino })
      await Promise.race([cargada, new Promise((r) => setTimeout(r, 40000).unref())])
      await new Promise((r) => setTimeout(r, 1500))
      await evaluar(PREPARAR)
      const primera = await c.enviar('Page.captureScreenshot', { format: 'png' })
      writeFileSync(join(carpeta, 'capturas', `${equipo}-${nombre}.png`), Buffer.from(primera.data, 'base64'))
      if (equipo === 'movil') {
        const alto = Math.min(4200, await evaluar('document.documentElement.scrollHeight'))
        const larga = await c.enviar('Page.captureScreenshot', { format: 'jpeg', quality: 85, captureBeyondViewport: true,
          clip: { x: 0, y: 0, width: e.width, height: alto, scale: 2 / 3 } })
        writeFileSync(join(carpeta, 'capturas', `movil-${nombre}-larga.jpg`), Buffer.from(larga.data, 'base64'))
        const d = await evaluar(DATOS)
        textos.push(`## ${destino}\n\n${d.texto}`)
        datos ??= d
        colores ??= await evaluar(COLORES)
      }
      console.log(`✓ ${equipo}-${nombre}`)
    }
  }
  writeFileSync(join(carpeta, 'pagina.txt'), textos.join('\n\n') + '\n')

  // El logo: el icono más grande que traiga la página, si pasa de 120 px (uno de 32 se ve borroso en el cierre).
  let logo = ''
  const lado = (i) => Math.max(0, ...String(i.sizes).split(/\s+/).map((s) => Number(s.split('x')[0]) || 0), /apple-touch/.test(i.rel) ? 180 : 0)
  const mejor = (datos?.iconos ?? []).filter((i) => !/\.ico(\?|$)/i.test(i.href)).sort((a, b) => lado(b) - lado(a))[0]
  if (mejor && (lado(mejor) >= 120 || /\.svg(\?|$)/i.test(mejor.href))) {
    const b64 = await evaluar(`fetch(${JSON.stringify(mejor.href)}).then((r) => r.ok ? r.arrayBuffer() : null).then((b) => b && btoa(String.fromCharCode(...new Uint8Array(b))))`)
    if (b64) {
      logo = /\.svg(\?|$)/i.test(mejor.href) ? 'logo.svg' : 'logo.png'
      writeFileSync(join(carpeta, logo), Buffer.from(b64, 'base64'))
    }
  }

  const ficha = join(carpeta, 'producto.json')
  if (!existsSync(ficha)) {
    const nombre = (datos?.sitio || datos?.titulo || slug).split(/\s[-|·–—:]\s/)[0].trim().slice(0, 18)
    writeFileSync(ficha, JSON.stringify({
      nombre, web: host, url,
      descripcion: datos?.descripcion || '',
      que_es: '', para_quien: '', beneficios: [], oferta: '', codigo: '', cta: 'Link en mi perfil',
      colores: {}, colores_vistos: colores?.vistos ?? [], color_tema: colores?.tema ?? null,
      logo, pruebas: []
    }, null, 1) + '\n')
    console.log(`✓ borrador de productos/${slug}/producto.json: complétalo con pagina.txt`)
  } else console.log(`· productos/${slug}/producto.json ya estaba: no se toca`)
  console.log(`✓ productos/${slug}/: ${rutas.length * 3} capturas${logo ? ', logo' : ', sin logo (va la inicial)'} y pagina.txt`)
} catch (e) {
  console.error('✗ capturar: ' + (e.message || e))
  salida = 1
} finally {
  await c.cerrar()
}
process.exit(salida)
