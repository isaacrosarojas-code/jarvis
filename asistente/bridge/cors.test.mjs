import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const aqui = dirname(fileURLToPath(import.meta.url))
const cara = join(aqui, '..', '..', 'web', 'asistente')
const puente = readFileSync(join(aqui, 'server.mjs'), 'utf8')

/** Todo el código de la cara, sin sus tests. */
function fuentes(carpeta) {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(carpeta, e.name)
    if (e.isDirectory()) return fuentes(ruta)
    return /\.tsx?$/.test(e.name) && !e.name.includes('.test.') ? [readFileSync(ruta, 'utf8')] : []
  })
}

// La cara (puerto de JARVIS) y el puente (8787) son orígenes distintos: el navegador pregunta antes de mandar una
// cabecera propia, y si el puente no la nombra, el pedido ni sale («Failed to fetch»). Así dejó de oír JARVIS cuando la
// cara empezó a mandar `x-jarvis-modo` con el audio.
test('el puente deja pasar cada cabecera propia que la cara le manda, y deja leer las que le contesta', () => {
  const permitidas = /CABECERAS_DE_LA_CARA = '([^']+)'/.exec(puente)?.[1].split(',').map((c) => c.trim()) ?? []
  const legibles = /'access-control-expose-headers'\] = '([^']+)'/.exec(puente)?.[1].split(',').map((c) => c.trim()) ?? []
  const codigo = fuentes(cara).join('\n')
  const mandadas = [...codigo.matchAll(/'(x-[a-z-]+)':/g)].map((m) => m[1])
  const leidas = [...codigo.matchAll(/headers\.get\('(x-[a-z-]+)'\)/g)].map((m) => m[1])
  assert.ok(mandadas.includes('x-jarvis-modo'), 'la cara ya no manda x-jarvis-modo: revisa este test')
  for (const c of mandadas) assert.ok(permitidas.includes(c), `el puente no deja pasar «${c}»`)
  for (const c of leidas) assert.ok(legibles.includes(c), `el puente no deja leer «${c}»`)
})
