import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { test } from 'node:test'
import { chromium, type Browser, type Page } from 'playwright-core'
import { MODELO_GEMINI } from '../shared/flow.ts'
import type { EstadoFlow, TrabajoFlow } from '../shared/types.ts'
import { chromiumDelSistema } from './chromium.ts'
import type { CuentaFlow } from './flow/cuentas.ts'
import { claveDeClip, generarEnGemini, mirarGemini, Tarda, textoParaGemini } from './flow/gemini.ts'
import { type EnFlow, flow } from './flow/index.ts'
import { SinEmpezar } from './flow/pagina.ts'

// Google Gemini en JARVIS sin Google: la fila con una página de mentira, y la página con un Chromium de verdad que abre un
// Gemini de cartón, con los iconos y las etiquetas de la de verdad (23 de diciembre de 2026).

const CHROME = process.env.CHROME ?? chromiumDelSistema(true)
const MP4 = Buffer.from([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])

function montar(app: string, generar: EnFlow['generarEnGemini'], correos: string[]) {
  const cuentas = correos.map((correo, i): CuentaFlow => ({ correo, deLaVoz: !i, abrir: async () => {}, enEdge: (fn) => fn(correo as unknown as Browser) }))
  const servicio = flow(app, { cuenta: () => cuentas[0].correo, enEdge: cuentas[0].enEdge, abrirEnEdge: cuentas[0].abrir }, undefined, {
    paginaGemini: async (b) => ({ correo: b, screenshot: async () => {}, close: async () => {} }) as unknown as Page,
    cuentasFlow: (() => ({ lista: () => cuentas.slice(1), agregando: () => false, error: () => undefined })) as unknown as EnFlow['cuentasFlow'],
    generarEnGemini: generar
  })
  const api = async <T>(ruta: string, cuerpo?: object) => {
    const req = Object.assign(Readable.from(cuerpo ? [Buffer.from(JSON.stringify(cuerpo))] : []), { method: cuerpo ? 'POST' : 'GET', url: ruta })
    const partes: Buffer[] = []
    const res = Object.assign(new Writable({ write(trozo: Buffer, _e, listo) { partes.push(trozo); listo() } }), { writeHead() {} })
    await servicio.api(req as unknown as IncomingMessage, res as unknown as ServerResponse, ruta.split('?')[0])
    return JSON.parse(Buffer.concat(partes).toString()) as T & { error?: string }
  }
  return { api, servicio }
}

test('un clip en Gemini sale de su primer cuadro, no gasta créditos y deja apuntado para cuántos más alcanza', async (t) => {
  const app = await mkdtemp(join(tmpdir(), 'jarvis-gemini-'))
  t.after(() => rm(app, { recursive: true, force: true }))
  const pedidos: string[] = []
  const vuelve = Date.now() + 3 * 3_600_000
  const { api } = montar(app, async (_page, p, carpeta, alLeer) => {
    pedidos.push(textoParaGemini(p))
    alLeer({ usado: 7, vuelve })
    mkdirSync(carpeta, { recursive: true })
    const archivo = join(carpeta, 'gemini.mp4')
    writeFileSync(archivo, MP4)
    alLeer({ usado: 14, vuelve, video: true, porClip: 7 })
    return { creditos: 0, archivo }
  }, ['una@gmail.com'])
  await api('/api/flow/ajustes', { derechos: true })
  const cuadro = join(app, 'esc-01.jpg')
  writeFileSync(cuadro, 'x')
  const salida = join(app, 'esc-01.mp4')
  const video = { tipo: 'video', prompt: 'Lu  dice:\n"Hola"', modelo: MODELO_GEMINI, salida, primerCuadro: cuadro }
  assert.match((await api('/api/flow/generar', { ...video, segundos: 8 })).error!, /duran 10 s/)
  assert.match((await api('/api/flow/generar', { ...video, ultimoCuadro: cuadro })).error!, /quita ultimoCuadro/)
  const { id } = await api<TrabajoFlow>('/api/flow/generar', video)
  const hecho = await api<TrabajoFlow>(`/api/flow/trabajos/${id}?esperar=5`)
  assert.equal(hecho.estado, 'lista', `${hecho.error}`)
  assert.equal(hecho.creditos, 0)
  assert.deepEqual(readFileSync(salida), MP4)
  assert.match(pedidos[0], /^Animate the attached image: .*first frame.* Lu dice: "Hola" Vertical 9:16\.$/)
  const [c] = (await api<EstadoFlow>('/api/flow')).cuentas
  assert.deepEqual([c.gemini?.usado, c.gemini?.porClip, c.gemini?.video, c.descansaGemini], [14, 7, true, undefined])
})

test('Gemini lleno o sin uso en una cuenta pasa el pedido a otra, y si ninguna puede dice cuándo vuelve', async (t) => {
  const app = await mkdtemp(join(tmpdir(), 'jarvis-gemini-'))
  t.after(() => rm(app, { recursive: true, force: true }))
  const { api } = montar(app, async (page, _p, _carpeta, alLeer) => {
    if ((page as unknown as { correo: string }).correo === 'una@gmail.com') throw new SinEmpezar('Google Gemini no lo empezó: high traffic', 'unusually high traffic, full capacity')
    alLeer({ usado: 99, vuelve: Date.now() + 3_600_000 })
    throw new SinEmpezar('Google Gemini ya gastó su uso.', 'límite de uso')
  }, ['una@gmail.com', 'otra@gmail.com'])
  t.mock.method(Math, 'random', () => 0)
  const { id } = await api<TrabajoFlow>('/api/flow/generar', { tipo: 'video', prompt: 'x', modelo: MODELO_GEMINI, salida: join(app, 'c.mp4') })
  let e = await api<TrabajoFlow>(`/api/flow/trabajos/${id}?esperar=30`)
  if (e.estado === 'en-fila') e = await api<TrabajoFlow>(`/api/flow/trabajos/${id}?esperar=30`)
  assert.equal(e.estado, 'error')
  assert.match(e.error!, /una@gmail\.com \(Gemini está lleno en este momento\).*otra@gmail\.com \(sin uso de Gemini por ahora\).*Vuelven a probar desde/)
  // Solo descansan de Gemini: sus créditos de Flow siguen.
  for (const c of (await api<EstadoFlow>('/api/flow')).cuentas) assert.deepEqual([!!c.descansaGemini, c.descansa], [true, undefined])
})

test('lo que gasta un clip se aprende de una lectura a la siguiente: sin para otro, la cuenta descansa', async (t) => {
  const app = await mkdtemp(join(tmpdir(), 'jarvis-gemini-'))
  t.after(() => rm(app, { recursive: true, force: true }))
  const vuelve = Date.now() + 3 * 3_600_000
  const lecturas = [74, 88]
  const { api } = montar(app, async (_page, _p, carpeta, alLeer) => {
    alLeer({ usado: lecturas.shift()!, vuelve, video: true })
    mkdirSync(carpeta, { recursive: true })
    const archivo = join(carpeta, 'gemini.mp4')
    writeFileSync(archivo, MP4)
    return { creditos: 0, archivo }
  }, ['una@gmail.com'])
  for (let i = 0; i < 2; i++) {
    const { id } = await api<TrabajoFlow>('/api/flow/generar', { tipo: 'video', prompt: `clip ${i}`, modelo: MODELO_GEMINI, salida: join(app, `${i}.mp4`) })
    await api(`/api/flow/trabajos/${id}?esperar=60`)
  }
  const [c] = (await api<EstadoFlow>('/api/flow')).cuentas
  assert.equal(c.gemini?.porClip, 14)
  assert.equal(c.descansaGemini?.motivo, 'creditos')
})

test('un pedido con espera aguarda a que vuelva el uso, también si JARVIS se reinicia, y no estorba al reinicio', async (t) => {
  const app = await mkdtemp(join(tmpdir(), 'jarvis-gemini-'))
  t.after(() => rm(app, { recursive: true, force: true }))
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.UTC(2026, 11, 28, 21) })
  const avanzar = async (s: number) => {
    for (let i = 0; i < s; i++) {
      t.mock.timers.tick(1000)
      for (let j = 0; j < 10; j++) await new Promise((r) => setImmediate(r))
    }
  }
  let lleno = true
  const hacer: Parameters<typeof montar>[1] = async (_page, _p, carpeta) => {
    if (lleno) throw new SinEmpezar('Google Gemini no lo empezó: high traffic', 'unusually high traffic, full capacity')
    mkdirSync(carpeta, { recursive: true })
    const archivo = join(carpeta, 'gemini.mp4')
    writeFileSync(archivo, MP4)
    return { creditos: 0, archivo }
  }
  const antes = montar(app, hacer, ['una@gmail.com'])
  const salida = join(app, 'c.mp4')
  const { id } = await antes.api<TrabajoFlow>('/api/flow/generar', { tipo: 'video', prompt: 'x', modelo: MODELO_GEMINI, salida, espera: true })
  await avanzar(60)
  const e = await antes.api<TrabajoFlow>(`/api/flow/trabajos/${id}`)
  assert.equal(e.estado, 'en-fila')
  assert.ok(e.vuelve! > Date.now())
  assert.equal((await antes.api<EstadoFlow>('/api/flow')).esperan?.cuantos, 1)
  assert.equal(antes.servicio.ocupado(), null)
  // Se cierra y se abre: sigue ahí, con su id, y sale cuando Gemini deja de estar lleno.
  lleno = false
  const luego = montar(app, hacer, ['una@gmail.com'])
  assert.equal((await antes.api<EstadoFlow>('/api/flow/espera/quitar', {})).esperan, undefined)
  assert.equal((await luego.api<TrabajoFlow>(`/api/flow/trabajos/${id}`)).estado, 'en-fila')
  await avanzar(12 * 60)
  assert.equal((await luego.api<TrabajoFlow>(`/api/flow/trabajos/${id}`)).estado, 'lista')
  assert.deepEqual(readFileSync(salida), MP4)
  assert.equal((await luego.api<EstadoFlow>('/api/flow')).esperan, undefined)
})

test('un clip que tarda deja pasar a los demás y se recoge después', async (t) => {
  const app = await mkdtemp(join(tmpdir(), 'jarvis-gemini-'))
  t.after(() => rm(app, { recursive: true, force: true }))
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.UTC(2026, 11, 28, 21) })
  const orden: string[] = []
  const { api } = montar(app, async (_page, p, carpeta) => {
    orden.push(p.prompt)
    if (p.prompt === 'lento' && orden.length === 1) throw new Tarda('Google Gemini no acabó')
    mkdirSync(carpeta, { recursive: true })
    const archivo = join(carpeta, 'gemini.mp4')
    writeFileSync(archivo, MP4)
    return { creditos: 0, archivo }
  }, ['una@gmail.com'])
  const pedir = async (prompt: string) => (await api<TrabajoFlow>('/api/flow/generar', { tipo: 'video', prompt, modelo: MODELO_GEMINI, salida: join(app, `${prompt}.mp4`) })).id
  const ids = [await pedir('lento'), await pedir('otro')]
  for (let i = 0; i < 6 * 60; i++) {
    t.mock.timers.tick(1000)
    for (let j = 0; j < 10; j++) await new Promise((r) => setImmediate(r))
  }
  assert.deepEqual(orden, ['lento', 'otro', 'lento'])
  for (const id of ids) assert.equal((await api<TrabajoFlow>(`/api/flow/trabajos/${id}`)).estado, 'lista')
})

test('a Gemini no le llegan los nombres de estudios de otros: por ellos rechaza el clip', () => {
  const dice = (prompt: string) => textoParaGemini({ prompt, formato: '9:16', referencias: [] })
  assert.match(dice('Pixar-quality 3D animation, natural lip sync'), /^Create one video\. high-end 3D animation, natural/)
  assert.match(dice('a woman, Pixar style, warm light'), /a woman, modern animated film style, warm light/)
  assert.doesNotMatch(dice('Disney/Pixar like, DreamWorks-style'), /disney|pixar|dreamworks/i)
})

/** Un Gemini de cartón: `/usage` con sus dos bloques y `/app` con el menú «+», los formatos, la subida y la respuesta. */
const CARTON = `<!doctype html><meta charset="utf-8"><body><script>
const uso = () => Number(sessionStorage.uso ?? 7)
const ic = (n) => '<mat-icon fonticon="' + n + '">·</mat-icon>'
if (location.pathname === '/usage') setTimeout(() => {
  document.body.innerHTML = '<ul><li>Uso actual<br>' + uso() + ' % usado<br>Se restablece a las 23:59</li><li>Límite semanal<br>Se restablece el 1 ene a las 20:53<br>0 % usado</li></ul>'
}, 200)
else {
  document.body.innerHTML = '<input-container style="display:block"><rich-textarea style="display:block"><div class="ql-editor" contenteditable="true" style="min-height:40px"></div></rich-textarea><div id="fichas"></div>' +
    '<button id="mas">' + ic('plus') + '</button><span id="modo"></span><button id="enviar">' + ic('arrow_upward') + '</button></input-container>' +
    '<input type="file" accept=".txt" multiple><input type="file" accept="image/*,video/*" multiple style="display:none"><div class="cdk-overlay-container"></div><div id="chat"></div>'
  const capa = document.querySelector('.cdk-overlay-container'), $ = (s) => document.querySelector(s)
  $('#mas').onclick = () => { capa.innerHTML = '<gem-menu-item>' + ic('attach_file') + '</gem-menu-item><gem-menu-item id="v">' + ic('movie') + 'Crear vídeo</gem-menu-item>'
    if (window.SIN_VIDEO) $('#v').remove()
    else $('#v').onclick = () => { capa.innerHTML = ''; if (!sessionStorage.visto) setTimeout(() => { const d = document.createElement('div'); d.innerHTML = '<div style="position:fixed;inset:0;background:#0008"></div><div style="position:fixed;left:35%;top:20%;width:30%;height:60%;background:#fff"><h2>Crear videos</h2><p style="height:55%">Con Gemini Omni</p><gem-boton></gem-boton></div>'; const s = d.querySelector('gem-boton').attachShadow({ mode: 'open' }); s.innerHTML = '<button>Probar</button>'; s.querySelector('button').onclick = () => { sessionStorage.visto = 1; d.remove() }; document.body.append(d) }, window.TARDE ?? 1200); $('#modo').innerHTML = '<button>' + ic('movie') + '</button>'; setTimeout(() => { $('#modo').insertAdjacentHTML('beforeend', '<button id="asp">' + ic('crop_16_9') + '</button>')
      $('#asp').onclick = () => { capa.innerHTML = '<div role="menuitemradio" id="ver">' + ic('crop_9_16') + '</div>'; $('#ver').onclick = () => { capa.innerHTML = ''; $('#asp').innerHTML = ic('crop_9_16') } } }, 700) } }
  if (window.BLOQUEADA) $('.ql-editor').contentEditable = 'false'
  if (location.pathname === '/app/c0nv3rsac10n') $('#chat').innerHTML = '<user-query>x</user-query><model-response><message-content>Your video is ready!</message-content><video src="https://contribution.usercontent.google.com/download?x=2"></video><message-actions></message-actions></model-response>'
  document.querySelectorAll('input')[1].onchange = (e) => { for (const f of e.target.files) { const x = document.createElement('uploader-file-preview'); x.textContent = f.type; $('#fichas').append(x) } }
  $('#enviar').onclick = () => {
    const q = document.createElement('user-query'); q.textContent = $('.ql-editor').innerText; $('#chat').append(q); history.pushState({}, '', '/app/c0nv3rsac10n')
    window.pedido = { texto: q.textContent, imagenes: document.querySelectorAll('uploader-file-preview').length, vertical: !!document.querySelector('#asp [fonticon=crop_9_16]') }; sessionStorage.pedido = window.pedido.vertical + ' ' + window.pedido.imagenes
    const r = document.createElement('model-response'); r.innerHTML = '<message-content>I am generating your video…</message-content>'; $('#chat').append(r)
    setTimeout(() => { r.innerHTML = window.pedido.texto.includes('TROPIEZO') && !sessionStorage.tropezo && (sessionStorage.tropezo = 1) ? '<message-content>I seem to be encountering an error. Can I try something else for you?</message-content><message-actions></message-actions>' : window.pedido.texto.includes('LLENO') ? "<message-content>I'm sorry, I'm experiencing unusually high traffic right now generating videos and am at full capacity.</message-content><message-actions></message-actions>"
      : '<message-content>Your video is ready!</message-content><video src="https://contribution.usercontent.google.com/download?x=1"></video><message-actions></message-actions>'; sessionStorage.uso = uso() + 7 }, 800)
  }
}
</script>`

test('la página de Gemini: elige «Crear vídeo» y vertical, sube el cuadro, espera el clip, lo baja y mide lo que gastó', { skip: !CHROME }, async (t) => {
  const carpeta = await mkdtemp(join(tmpdir(), 'jarvis-gemini-'))
  t.after(() => rm(carpeta, { recursive: true, force: true }))
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
  t.after(() => b.close())
  const abrir = async () => {
    const contexto = await b.newContext()
    await contexto.route('**/*', (r) => (r.request().url().includes('usercontent') ? r.fulfill({ contentType: 'video/mp4', body: MP4 }) : r.fulfill({ contentType: 'text/html', body: CARTON })))
    const page = await contexto.newPage()
    // El MP4 lo pide el contexto, no la página: `route` no lo intercepta.
    contexto.request.get = (async () => ({ ok: () => true, status: () => 200, body: async () => MP4 })) as unknown as typeof contexto.request.get
    return page
  }
  const cuadro = join(carpeta, 'esc-01.jpg')
  writeFileSync(cuadro, Buffer.from([0xff, 0xd8, 0xff, 0xe0]))
  const page = await abrir()
  const leidos: object[] = []
  const hecho = await generarEnGemini(page, { prompt: 'Lu dice: "Hola"', formato: '9:16', primerCuadro: cuadro, referencias: [] }, carpeta, (u) => void leidos.push(u))
  assert.deepEqual(readFileSync(hecho.archivo), MP4)
  assert.equal(leidos.length, 2)
  assert.deepEqual({ ...leidos[1], vuelve: 0, vuelveSemana: 0 }, { usado: 14, vuelve: 0, semana: 0, vuelveSemana: 0, video: true, porClip: 7 })

  // La presentación puede salir más tarde, con la imagen ya puesta: también se quita.
  const tarde = await abrir()
  await tarde.addInitScript('window.TARDE = 2800')
  await generarEnGemini(tarde, { prompt: 'x', formato: '9:16', primerCuadro: cuadro, referencias: [] }, carpeta, () => {})
  assert.deepEqual(await tarde.evaluate('[sessionStorage.pedido, sessionStorage.visto]'), ['true 1', '1'])

  // Horizontal es lo que ya está puesto, y su botón sale un momento después.
  const ancha = await abrir()
  await generarEnGemini(ancha, { prompt: 'x', formato: '16:9', referencias: [] }, carpeta, () => {})
  assert.deepEqual(await ancha.evaluate('sessionStorage.pedido'), 'false 0')

  const otra = await abrir()
  await otra.goto('https://gemini.google.com/app')
  await assert.rejects(generarEnGemini(otra, { prompt: 'LLENO', formato: '9:16', referencias: [cuadro] }, carpeta, () => {}), (e) => e instanceof SinEmpezar && /high traffic/.test(e.aviso))

  // Sin uso para otro video, su caja queda bloqueada: no es una falla, le toca descansar.
  const sinUso = await abrir()
  await sinUso.addInitScript('window.BLOQUEADA = true')
  await assert.rejects(generarEnGemini(sinUso, { prompt: 'x', formato: '16:9', referencias: [] }, carpeta, () => {}), (e) => e instanceof SinEmpezar && /límite/.test(e.aviso))

  // Un tropiezo de Gemini se pide otra vez solo.
  const tropieza = await abrir()
  await generarEnGemini(tropieza, { prompt: 'TROPIEZO', formato: '9:16', referencias: [] }, carpeta, () => {})
  assert.equal(await tropieza.evaluate('sessionStorage.tropezo'), '1')

  // Uno que se quedó a medias (tardó de más, o JARVIS se cerró) se recoge de su conversación, sin pedir otro ni gastar.
  const guardadas = new Map<string, string>()
  const puestas: (string | undefined)[] = []
  const aMedias = { leer: (c: string) => guardadas.get(c), poner: (c: string, u?: string) => void (puestas.push(u), u ? guardadas.set(c, u) : guardadas.delete(c)) }
  const clip = { prompt: 'Lu habla: «Dile que llega por correo»', formato: '9:16', primerCuadro: cuadro, referencias: [] }
  await generarEnGemini(await abrir(), clip, carpeta, () => {}, aMedias)
  assert.deepEqual(puestas, ['https://gemini.google.com/app/c0nv3rsac10n', undefined])
  guardadas.set(claveDeClip(clip)!, 'https://gemini.google.com/app/c0nv3rsac10n')
  const vuelve = await abrir()
  const recogido = await generarEnGemini(vuelve, { ...clip, prompt: 'Animate it. She says: «dile que llega, por correo». Static camera.' }, carpeta, () => assert.fail('no gasta: no hace falta leer el uso'), aMedias)
  assert.deepEqual(readFileSync(recogido.archivo), MP4)
  assert.equal(await vuelve.evaluate('sessionStorage.pedido'), undefined)
  assert.equal(guardadas.size, 0)
  assert.notEqual(claveDeClip(clip), claveDeClip({ ...clip, prompt: 'Lu habla: «Otra frase distinta»' }))

  // Una cuenta sin «Crear vídeo» se sabe sin gastar.
  const sin = await abrir()
  assert.equal((await mirarGemini(sin)).video, true)
  await sin.addInitScript('window.SIN_VIDEO = true')
  assert.equal((await mirarGemini(sin)).video, false)
})

test('una cuenta que ya hizo videos no se queda sin usar porque un día no se vio «Crear vídeo»', async (t) => {
  const app = await mkdtemp(join(tmpdir(), 'flow-gemini-'))
  t.after(() => rm(app, { recursive: true, force: true }))
  const correo = 'pro@gmail.com'
  let visto = { usado: 20, vuelve: Date.now() + 3_600_000, video: true } as { usado: number; vuelve: number; video: boolean; porClip?: number }
  const voz = { correo, enEdge: (fn: (b: Browser) => Promise<unknown>) => fn({} as Browser), abrir: async () => {} }
  const servicio = flow(app, { cuenta: () => correo, enEdge: voz.enEdge as never, abrirEnEdge: voz.abrir }, undefined, {
    cuentasFlow: (() => ({ lista: () => [], agregando: () => false, error: () => undefined })) as never,
    paginaGemini: async () => ({ screenshot: async () => {}, close: async () => {} }) as unknown as Page,
    mirarGemini: async () => visto
  })
  await servicio.saberGemini(true)
  assert.equal(servicio.estado().cuentas[0].descansaGemini, undefined)
  visto = { ...visto, video: false }
  await servicio.saberGemini(true)
  const c = servicio.estado().cuentas[0]
  assert.equal(c.gemini?.video, true)
  assert.equal(c.descansaGemini?.motivo, 'frenada')
  assert.ok(c.descansaGemini!.hasta < Date.now() + 11 * 60_000)
})
