import assert from 'node:assert/strict'
import { test } from 'node:test'
import { esModeloDeImagen, hechoDeFlow, imagenPosible, lineaClips, lineaImagenes, OPCIONES_CLIPS, precioClip } from './flow.ts'
import { costoKie, cuerpoKie, dolares, errorDeKie, leerTareaKie, malPedidoKie, SEEDANCE_KIE, TOPE_KIE, VEO_KIE } from './kie.ts'

test('el costo de Kie sale de su tabla: Veo y las imágenes por pedido, Seedance por segundo', () => {
  assert.equal(costoKie(VEO_KIE), 30)
  assert.equal(costoKie('Kie · Nano Banana 2'), 8)
  assert.equal(costoKie(SEEDANCE_KIE, '480p', 8), 94)
  assert.equal(costoKie(SEEDANCE_KIE, '720p', 8), 199)
  assert.equal(costoKie(SEEDANCE_KIE), 199)
  assert.equal(costoKie('Kie · Nada'), Infinity)
  // Sin otro tope, alcanza para un clip de Veo y cualquier imagen, no para Seedance.
  assert.ok(costoKie(VEO_KIE) <= TOPE_KIE && costoKie('Kie · Nano Banana Pro') <= TOPE_KIE && costoKie(SEEDANCE_KIE, '480p', 4) > TOPE_KIE)
  assert.equal(dolares(30), '≈ US$ 0.15')
})

test('Kie no acepta lo que su modelo no hace', () => {
  const base = { formato: '9:16', referencias: [], cuadros: [] }
  assert.equal(malPedidoKie({ ...base, modelo: VEO_KIE }), null)
  assert.match(malPedidoKie({ ...base, modelo: 'Kie · Veo 9' })!, /no tiene ese modelo/)
  assert.match(malPedidoKie({ ...base, modelo: VEO_KIE, segundos: 6 })!, /Solo Seedance/)
  assert.match(malPedidoKie({ ...base, modelo: VEO_KIE, resolucion: '480p' })!, /no deja elegir/)
  assert.equal(malPedidoKie({ ...base, modelo: SEEDANCE_KIE, segundos: 15, resolucion: '480p' }), null)
  assert.match(malPedidoKie({ ...base, modelo: SEEDANCE_KIE, segundos: 16 })!, /de 4 a 15/)
  assert.match(malPedidoKie({ ...base, modelo: VEO_KIE, referencias: ['a', 'b', 'c', 'd'] })!, /hasta 3/)
  assert.match(malPedidoKie({ ...base, modelo: SEEDANCE_KIE, referencias: ['a'], cuadros: ['b'] })!, /no de las dos/)
})

test('el pedido a Kie lleva los nombres de cada modelo', () => {
  const p = { prompt: 'Una chica dice "hola"', formato: '9:16', referencias: [], cuadros: [] }
  assert.deepEqual(cuerpoKie({ ...p, modelo: VEO_KIE, cuadros: ['https://k/a.png'] }), {
    model: 'veo-3-1',
    input: { prompt: p.prompt, model: 'veo3_lite', generation_type: 'FIRST_AND_LAST_FRAMES_2_VIDEO', aspect_ratio: '9:16', resolution: '720p', duration: 8, enable_translation: false, image_urls: ['https://k/a.png'] }
  })
  assert.equal(cuerpoKie({ ...p, modelo: VEO_KIE, referencias: ['https://k/r.png'] }).input.generation_type, 'REFERENCE_2_VIDEO')
  assert.equal(cuerpoKie({ ...p, modelo: VEO_KIE }).input.generation_type, 'TEXT_2_VIDEO')
  assert.deepEqual(cuerpoKie({ ...p, modelo: SEEDANCE_KIE, resolucion: '480p', segundos: 10, cuadros: ['https://k/1.png', 'https://k/2.png'] }).input, {
    prompt: p.prompt, first_frame_url: 'https://k/1.png', last_frame_url: 'https://k/2.png', generate_audio: true, resolution: '480p', aspect_ratio: '9:16', duration: 10
  })
  assert.deepEqual(cuerpoKie({ ...p, formato: '1:1', modelo: 'Kie · Nano Banana 2', referencias: ['https://k/r.png'] }), {
    model: 'nano-banana-2', input: { prompt: p.prompt, image_input: ['https://k/r.png'], aspect_ratio: '1:1', resolution: '1K', output_format: 'jpg' }
  })
  assert.deepEqual(cuerpoKie({ ...p, modelo: 'Kie · Nano Banana 2 Lite' }).input, { prompt: p.prompt, aspect_ratio: '9:16', image_urls: [] })
})

test('una tarea de Kie se lee: sigue, lista con sus archivos o fallida con su motivo', () => {
  assert.deepEqual(leerTareaKie({ state: 'generating' }), { estado: 'sigue' })
  assert.deepEqual(leerTareaKie({ state: 'queuing' }), { estado: 'sigue' })
  assert.deepEqual(leerTareaKie({ state: 'success', resultJson: '{"resultUrls":["https://tempfile.kie/x.mp4"]}', creditsConsumed: 30 }), { estado: 'lista', urls: ['https://tempfile.kie/x.mp4'], creditos: 30 })
  assert.deepEqual(leerTareaKie({ state: 'success', resultJson: '{"resultUrls":[]}', creditsConsumed: 30 }), { estado: 'fallo', motivo: 'Kie dijo que acabó, pero sin el archivo.', creditos: 30 })
  assert.deepEqual(leerTareaKie({ state: 'fail', failMsg: 'content policy', creditsConsumed: 0 }), { estado: 'fallo', motivo: 'content policy', creditos: 0 })
  assert.equal(leerTareaKie({ state: 'success', resultJson: 'no es json' }).estado, 'fallo')
  assert.equal(leerTareaKie({ state: 'success', resultJson: '{"resultUrls":["x"]}', creditsConsumed: 93.64 }).estado, 'fallo')
  assert.match(errorDeKie(402), /saldo/)
  assert.match(errorDeKie(401), /llave/)
  assert.equal(errorDeKie(422, 'bad ratio'), 'Kie respondió 422: bad ratio.')
})

test('Kie sale en los menús Clips e Imágenes con su precio en dólares, y su pedido hecho se lee', () => {
  assert.match(lineaClips(VEO_KIE), /^Clips: genéralos con Kie\.ai, 30 créditos de Kie .*≈ US\$ 0\.15.*modelo "Kie · Veo 3\.1 Lite" y tope 30/)
  assert.match(lineaClips(`${SEEDANCE_KIE} · 480p`), /en 480p, 94 créditos .*resolucion "480p" y tope 94/)
  assert.equal(precioClip(OPCIONES_CLIPS[VEO_KIE]), '30 créditos de Kie, ≈ US$ 0.15')
  assert.match(lineaImagenes('Kie · Nano Banana 2'), /^Imágenes: genéralas con Kie\.ai, en generar_imagen con modelo "Kie · Nano Banana 2" y tope 8/)
  // Kie solo si se eligió y hay llave: se paga.
  assert.equal(imagenPosible('Kie · Nano Banana 2', { chatgpt: false, google: true, kie: true }), 'Kie · Nano Banana 2')
  assert.equal(imagenPosible('Kie · Nano Banana 2', { chatgpt: false, google: true, kie: false }), 'Nano Banana 2.1')
  assert.equal(imagenPosible('', { chatgpt: false, google: false, kie: true }), '')
  assert.ok(esModeloDeImagen('Kie · Nano Banana Pro') && esModeloDeImagen('Nano Banana 2.1') && !esModeloDeImagen(VEO_KIE))
  assert.deepEqual(hechoDeFlow('Lista: C:\\v\\clip.mp4 (Kie · Seedance 2.0 Fast, 93.6 créditos gastados, con Kie.ai, pedido k1).'), {
    archivo: 'C:\\v\\clip.mp4', modelo: 'Kie · Seedance 2.0 Fast', creditos: 93.6, cuenta: 'Kie.ai', pedido: 'k1'
  })
})
