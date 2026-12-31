import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { type Browser, chromium } from 'playwright-core'
import { chromiumDelSistema } from './chromium.ts'
import { buscar, horaDe, ponerFoto, quitarDeLaLista } from './redes/tiktok.ts'

const MESES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']
const dos = (n: number) => String(n).padStart(2, '0')

/**
 * Una fila como la de TikTok Studio → Publicaciones desde nov-2026: el texto del video, la hora con su zona
 * («21 nov, 12:00 (GMT-5) Lima»), la privacidad y sus números, en nodos hermanos. Con un texto largo pasa de 400
 * caracteres, el tope de antes: JARVIS solo veía el título, sin la hora, y daba por fallado lo que sí quedó programado.
 */
function fila(texto: string, etiqueta: string) {
  return `<div class="fila"><div class="titulo"><div>${texto}</div></div><div class="hora">${etiqueta} (GMT-5) Lima</div>
    <div class="privacidad">Todos pueden ver esta publicación · Programado</div><div>0 visualizaciones 0 me gusta 0 comentarios</div>
    <div>Editar · Ver estadísticas · Más opciones · Descargar · Eliminar · Configuración de privacidad</div></div>`
}

test('la hora de la lista se lee con el año y sin él', () => {
  assert.equal(horaDe('A mi vecina le crece un piso cada noche… 1 ene 2027, 06:00 (GMT-5) Lima'), '2027-01-01 06:00')
  assert.equal(horaDe('Se llevó mi canción 31 dic 2026, 21:00 (GMT-5) Lima'), '2026-12-31 21:00')
  const d = new Date()
  assert.equal(horaDe(`Hoy ${d.getDate()} ${MESES3[d.getMonth()]}, 09:30 (GMT-5) Lima`), `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} 09:30`)
  assert.equal(horaDe('sin hora'), null)
})

const exe = chromiumDelSistema(false)
test('buscar: encuentra la fila con su hora aunque TikTok le meta la zona y la privacidad', { skip: exe ? false : 'no hay Chromium en esta máquina', timeout: 60_000 }, async () => {
  const b = await chromium.launch({ executablePath: exe, headless: true })
  try {
    const page = await b.newPage()
    const d = new Date(Date.now() + 2 * 86_400_000)
    const fecha = `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`
    const etiqueta = `${d.getDate()} ${MESES3[d.getMonth()]}, 12:00`
    const otra = `${d.getDate()} ${MESES3[d.getMonth()]}, 13:00`
    const largo = `Así se cuela el agua en tu cafetera y nadie te lo dijo. ${'Muele al momento, usa agua filtrada y mide bien. '.repeat(8)}#cafe #barista #cafeteria #mexico #fyp`
    assert.ok(largo.length > 400)
    await page.setContent(`<div id="lista">${fila('Otro video que no es este, con su propio texto #otro', otra)}${fila(largo, etiqueta)}</div>`)
    const encontrada = await buscar(page, largo, fecha)
    assert.ok(encontrada, 'debe encontrar la fila del video')
    assert.ok(encontrada.includes(etiqueta), `la fila debe traer su hora: ${encontrada}`)
    assert.ok(!encontrada.includes(otra), 'no debe confundirla con la fila de otro video')
  } finally {
    await b.close()
  }
})

/**
 * La lista como la dibuja TikTok Studio (10 de diciembre de 2026): cada fila con su `data-tt`, su botón «…» que abre un
 * menú (`role="dialog"`) con «Eliminar», y una confirmación con un botón de verdad que la borra.
 */
function lista(filas: { texto: string; etiqueta: string }[]) {
  return `<div id="lista">${filas
    .map(
      (f, i) => `<div data-tt="components_PostTable_Absolute" id="f${i}"><div>${f.texto}</div><div>${f.etiqueta} (GMT-5) Lima</div>
        <button data-tt="components_PrivacyCell_TUXButton">Todo el mundo</button>
        <button data-tt="components_ActionCell_Clickable" onclick="abrir(${i})">…</button></div>`
    )
    .join('')}</div><div id="capas"></div>
    <script>
      function abrir(i) {
        capas.innerHTML = '<div role="dialog"><div data-tt="components_Popover_Container"><span>Anclar arriba</span><span>Descargar</span><span onclick="preguntar(' + i + ')">Eliminar</span></div></div>'
      }
      function preguntar(i) {
        capas.innerHTML = '<div class="modal"><p>¿Eliminar esta publicación?</p><button>Cancelar</button><button onclick="document.getElementById(\\'f' + i + '\\').remove(); capas.innerHTML = \\'\\'">Eliminar</button></div>'
      }
    </script>`
}

test('quitarDeLaLista: borra solo la publicación de ese texto y esa hora, y no falla si ya no está', { skip: exe ? false : 'no hay Chromium en esta máquina', timeout: 90_000 }, async () => {
  const b = await chromium.launch({ executablePath: exe, headless: true })
  try {
    const page = await b.newPage()
    const d = new Date(Date.now() + 86_400_000)
    const cuando = (hora: string) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${hora}`
    const etiqueta = (hora: string) => `${d.getDate()} ${MESES3[d.getMonth()]}, ${hora}`
    const texto = 'Vendes por internet y te quitan casi el 10 %: mira cuánto se queda la plataforma'
    await page.setContent(lista([{ texto, etiqueta: etiqueta('21:00') }, { texto, etiqueta: etiqueta('19:00') }, { texto: 'Otro video distinto, con su texto propio', etiqueta: etiqueta('09:00') }]))
    await quitarDeLaLista(page, texto, cuando('19:00'))
    assert.equal(await page.locator('#f1').count(), 0, 'la de las 19:00 ya no está')
    assert.equal(await page.locator('#f0').count(), 1, 'la del mismo texto a las 21:00 sigue')
    assert.equal(await page.locator('#f2').count(), 1, 'la otra sigue')
    // Con el año escrito, como lo pone TikTok en lo del año que viene; y repetida, no borra ninguna.
    const conAnio = `${d.getDate()} ${MESES3[d.getMonth()]} ${d.getFullYear()}, 06:00`
    const vecina = 'A mi vecina le crece un piso cada noche y ya me dejó sin sol'
    await page.setContent(lista([{ texto: vecina, etiqueta: conAnio }, { texto: vecina, etiqueta: conAnio }]))
    await assert.rejects(quitarDeLaLista(page, vecina, cuando('06:00')), /hay 2 publicaciones/)
    await page.setContent(lista([{ texto, etiqueta: etiqueta('21:00') }, { texto: vecina, etiqueta: conAnio }]))
    await quitarDeLaLista(page, vecina, cuando('06:00'))
    assert.equal(await page.locator('#f1').count(), 0, 'la que lleva el año se borra')
    await page.setContent(lista([{ texto, etiqueta: etiqueta('21:00') }, { texto: 'Otro video distinto, con su texto propio', etiqueta: etiqueta('09:00') }]))
    // Otra vez: ya no está, y no toca nada.
    await quitarDeLaLista(page, 'Un video que nunca estuvo en la lista de esta cuenta', cuando('19:00'))
    assert.equal(await page.locator('[data-tt="components_PostTable_Absolute"]').count(), 2)
    // El mismo texto a otra hora no se toca.
    await assert.rejects(quitarDeLaLista(page, texto, cuando('19:00')), /no lo toqué/)
    assert.equal(await page.locator('#f0').count(), 1)
  } finally {
    await b.close()
  }
})

/** Un perfil de TikTok de mentira: guardar tarda un segundo y medio en subir la foto, y la página recargada enseña la que quedó. */
async function perfil(b: Browser, guarda: boolean) {
  const page = await b.newPage()
  let foto = 'vieja'
  await page.route('http://perfil.prueba/**', async (r) => {
    const url = r.request().url()
    if (url.includes('-avt-')) return r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"/>' })
    if (url.endsWith('/guardar')) return (await new Promise((ok) => setTimeout(ok, 1500)), guarda && (foto = 'nueva'), r.fulfill({ body: foto }))
    await r.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<img id="chica" width="32" height="32" src="/x-avt-0068/chica~c5.jpeg"><img id="f" width="200" height="200" src="/x-avt-0068/${foto}~c5.jpeg?firma=${Math.random()}">
      <button onclick="v.hidden = false">Editar perfil</button>
      <div id="v" hidden><input type="file" style="display:none" onchange="r.hidden = false"><input id="nombre" value="Mi tienda">
        <button onclick="v.hidden = true; fetch('/guardar').then((x) => x.text()).then((x) => (f.src = '/x-avt-0068/' + x + '~c5.jpeg'))">Guardar</button></div>
      <div id="r" hidden><button onclick="r.hidden = true">Aplicar</button></div>`
    })
  })
  await page.goto('http://perfil.prueba/')
  return { page, foto: () => foto }
}

test('ponerFoto: espera a que la foto acabe de subir, y no dice que la puso si el perfil sigue igual', { skip: exe ? false : 'no hay Chromium en esta máquina', timeout: 60_000 }, async () => {
  const b = await chromium.launch({ executablePath: exe, headless: true })
  const icono = join(import.meta.dirname, '..', 'web', 'public', 'icon.svg')
  try {
    const bien = await perfil(b, true)
    await ponerFoto(bien.page, icono)
    assert.equal(bien.foto(), 'nueva')
    const mal = await perfil(b, false)
    await assert.rejects(ponerFoto(mal.page, icono, 3000), /no guardó la foto/)
  } finally {
    await b.close()
  }
})
