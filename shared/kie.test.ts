import assert from 'node:assert/strict'
import { test } from 'node:test'
import { busquedasDePrecio, costoEstimado, dolares, errorDeKie, hechoDeKie, HERRAMIENTA_KIE, KIE_CLIPS, KIE_IMAGENES, leerTareaKie, lineaClipsKie, lineaImagenesKie, type PrecioKie } from './kie.ts'

/** Filas como las de la tabla de precios de Kie (vistas el 9 de diciembre de 2026). */
const fila = (modelDescription: string, creditPrice: number, creditUnit: string): PrecioKie => ({ modelDescription, creditPrice: String(creditPrice), creditUnit })
const TABLA = [
  fila('Google veo 3.1, text-to-video, Lite-720p', 30, 'per video'),
  fila('Google veo 3.1, text-to-video, Lite-1080p', 35, 'per video'),
  fila('Google veo 3.1, text-to-video, Lite-4K', 150, 'per video'),
  fila('bytedance/seedance-2 fast, 720p no video input', 24.8, 'per second'),
  fila('bytedance/seedance-2 fast, 720p with video input', 15, 'per second'),
  fila('bytedance/seedance-2 fast, 480p no video input', 11.7, 'per second'),
  fila('bytedance/seedance-2, 720p no video input', 41, 'per second'),
  fila('Google nano banana 2, 4K', 18, 'per image'),
  fila('Google nano banana 2, 2K', 12, 'per image'),
  fila('Google nano banana 2, 1K', 8, 'per image'),
  fila('Google nano banana pro, 1/2K', 18, 'per image'),
  fila('Google nano banana pro, 4K', 24, 'per image'),
  fila('kling image 4.0, image, reference image or element (each)', 0.5, 'per image'),
  fila('kling image 4.0, image, 2K', 11.3, 'per image'),
  fila('Elevenlabs Text to Speech, multilingual v2', 12, 'per 1,000 characters (min 1,000, rounded up)'),
  fila('Claude opus 5.5, input', 3, 'per million tokens')
]

test('lo más que puede costar sale de la fila de ese modelo, con su resolución y su duración', () => {
  assert.equal(costoEstimado(TABLA, 'veo-3-1', { model: 'veo3_lite', resolution: '720p' }), 30)
  // Sin decir la resolución, la más cara: así nunca se queda corto.
  assert.equal(costoEstimado(TABLA, 'veo-3-1', { model: 'veo3_lite' }), 150)
  assert.equal(costoEstimado(TABLA, 'bytedance/seedance-2-fast', { resolution: '480p', duration: 8 }), 93.6)
  assert.equal(costoEstimado(TABLA, 'bytedance/seedance-2-fast', { resolution: '720p', duration: 8, reference_video_urls: ['C:\\v\\a.mp4'] }), 120)
  // «nano banana 2» no es «nano banana pro», ni su 1K su 4K.
  assert.equal(costoEstimado(TABLA, 'nano-banana-2', { resolution: '1K' }), 8)
  assert.equal(costoEstimado(TABLA, 'nano-banana-pro', { resolution: '1K' }), 18)
  // Lo que cobran aparte por cada referencia no es el precio de la imagen.
  assert.equal(costoEstimado(TABLA, 'kling-image-4-0/image', { resolution: '2K' }), 11.3)
  assert.equal(costoEstimado(TABLA, 'elevenlabs/text-to-speech-multilingual-v2', { text: 'a'.repeat(1500) }), 24)
  assert.equal(costoEstimado(TABLA, 'claude-opus-5-5', {}), null)
  assert.equal(costoEstimado(TABLA, 'suno/v6', { prompt: 'cumbia' }), null)
  assert.deepEqual(busquedasDePrecio('bytedance/seedance-2-fast'), ['seedance', 'bytedance'])
  assert.deepEqual(busquedasDePrecio('nano-banana-2'), ['nano'])
  assert.equal(dolares(30), '≈ US$ 0.15')
})

test('una tarea de Kie se lee: sigue, lista con sus archivos o fallida con su motivo', () => {
  assert.deepEqual(leerTareaKie({ state: 'generating' }), { estado: 'sigue' })
  assert.deepEqual(leerTareaKie({ state: 'success', resultJson: '{"resultUrls":["https://tempfile.kie/x.mp4"]}', creditsConsumed: 30 }), { estado: 'lista', urls: ['https://tempfile.kie/x.mp4'], creditos: 30 })
  // Cada modelo pone sus archivos en otro sitio: la música, en `data`.
  assert.deepEqual(leerTareaKie({ state: 'success', resultJson: { data: { result_urls: ['https://a/1.mp3', 'https://a/2.mp3'] } }, creditsConsumed: 12 }), { estado: 'lista', urls: ['https://a/1.mp3', 'https://a/2.mp3'], creditos: 12 })
  assert.deepEqual(leerTareaKie({ state: 'fail', failMsg: 'content policy', creditsConsumed: 0 }), { estado: 'fallo', motivo: 'content policy', creditos: 0 })
  assert.equal(leerTareaKie({ state: 'success', resultJson: '{"resultUrls":[]}' }).estado, 'fallo')
  assert.match(errorDeKie(402), /saldo/)
  assert.match(errorDeKie(401), /Opciones → Integraciones → Kie\.ai/)
})

test('lo hecho con Kie se lee en el chat, y sus opciones de los menús le dicen al agente modelo, input y tope', () => {
  assert.ok(HERRAMIENTA_KIE.test('mcp__kie__generar_kie') && HERRAMIENTA_KIE.test('mcp__jarvis_kie__estado_kie') && !HERRAMIENTA_KIE.test('mcp__kie__ficha_kie'))
  assert.deepEqual(hechoDeKie('Lista: C:\\v\\clip.mp4 (bytedance/seedance-2-fast, 93.6 créditos de Kie, pedido k1). Son ≈ 0.47 dólares.'), {
    archivo: 'C:\\v\\clip.mp4', modelo: 'bytedance/seedance-2-fast', creditos: 93.6, pedido: 'k1'
  })
  assert.equal(hechoDeKie('Lista: C:\\v\\clip.mp4 (Veo 3.1 - Lite, 10 créditos gastados, con a@gmail.com, pedido x).'), null)
  assert.match(lineaClipsKie('Kie · Veo 3.1 Lite'), /^Clips: genéralos con Kie\.ai, no con Google Flow: generar_kie con modelo "veo-3-1", "model": "veo3_lite".* y tope 30 /)
  assert.match(lineaImagenesKie('Kie · Nano Banana 2'), /generar_kie con modelo "nano-banana-2", "resolution": "1K".* y tope 8 /)
  assert.equal(lineaClipsKie('Kie · Nada'), '')
  // Lo que dicen los menús es lo que la tabla da para esos pedidos.
  for (const o of [...Object.values(KIE_CLIPS), ...Object.values(KIE_IMAGENES)]) {
    const input = JSON.parse(`{${o.input}}`)
    const c = costoEstimado(TABLA, o.modelo, input)
    if (c !== null) assert.ok(c <= o.creditos, `${o.modelo}: ${c} > ${o.creditos}`)
  }
})
