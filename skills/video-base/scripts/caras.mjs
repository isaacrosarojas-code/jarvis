// Las caras de una imagen y sus 68 puntos (cejas, ojos, nariz, boca y mandíbula), para mover la boca por código
// (habla.py). Corre en el Chrome de la skill, sin internet, con face-api de Vladimir Mandic (MIT, `../caras/`).
//
//   node caras.mjs <imagen>…   → JSON: { "<imagen>": { ancho, alto, caras: [{ seguro, caja: [x, y, ancho, alto], puntos }] } }
import { existsSync, readFileSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { abrirChrome } from './chrome.mjs'

const CARAS = join(dirname(fileURLToPath(import.meta.url)), '..', 'caras')
const imagenes = process.argv.slice(2)
for (const f of imagenes) if (!existsSync(f)) throw new Error(`No existe la imagen ${f}`)

const chrome = await abrirChrome({ ancho: 400, alto: 400 })
try {
  // Los modelos van dentro de la página: así no hace falta un servidor ni leer archivos desde Chrome.
  const archivos = Object.fromEntries(
    ['ssd_mobilenetv1_model', 'face_landmark_68_model'].flatMap((m) => [`${m}-weights_manifest.json`, `${m}.bin`]).map((n) => [n, readFileSync(join(CARAS, n)).toString('base64')])
  )
  // `fetch` se cambia antes de cargar face-api, que se lo queda al empezar (con su `monkeyPatch`, buscar caras no acaba nunca).
  await chrome.evaluar(`{
    const archivos = ${JSON.stringify(archivos)}
    const deBase64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0))
    window.fetch = async (u) => new Response(deBase64(archivos[String(u.url ?? u).split('/').pop()]))
  }`)
  await chrome.evaluar(readFileSync(join(CARAS, 'face-api.js'), 'utf8') + ';0')
  await chrome.evaluar(`Promise.all([faceapi.nets.ssdMobilenetv1.loadFromUri('/m'), faceapi.nets.faceLandmark68Net.loadFromUri('/m')]).then(() => 0)`)
  const salida = {}
  for (const f of imagenes) {
    const tipo = extname(f).toLowerCase() === '.png' ? 'png' : extname(f).toLowerCase() === '.webp' ? 'webp' : 'jpeg'
    salida[f] = await chrome.evaluar(`(async () => {
      const i = new Image()
      i.src = 'data:image/${tipo};base64,${readFileSync(resolve(f)).toString('base64')}'
      await i.decode()
      const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height })
      c.getContext('2d').drawImage(i, 0, 0)
      const r = await faceapi.detectAllFaces(c, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.25 })).withFaceLandmarks()
      return { ancho: i.width, alto: i.height, caras: r.map((x) => ({
        seguro: Math.round(x.detection.score * 100) / 100,
        caja: [x.detection.box.x, x.detection.box.y, x.detection.box.width, x.detection.box.height].map(Math.round),
        puntos: x.landmarks.positions.map((p) => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10])
      })) }
    })()`)
  }
  console.log(JSON.stringify(salida))
} finally {
  await chrome.cerrar()
}
