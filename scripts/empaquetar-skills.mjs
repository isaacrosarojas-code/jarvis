// Empaqueta aparte las skills que también se instalan en Claude (claude.ai → Ajustes → Capacidades → Skills, o
// ~/.claude/skills de Claude Code): un .zip por skill en `skills-para-claude/`, con la carpeta de la skill arriba, como
// lo pide Claude. Son las mismas que JARVIS 2.0 trae como card: se editan una sola vez, en `skills/`.
//   npm run empaquetar-skills
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateRawSync } from 'node:zlib'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
/** Las que se venden o se comparten sueltas. Ninguna con datos de nadie. */
const SUELTAS = ['primeros-100k-con-ia']
const FUERA = new Set(['__pycache__', 'node_modules', '.DS_Store', 'Thumbs.db'])
const SALIDA = join(REPO, 'skills-para-claude')

function archivos(dir) {
  return readdirSync(dir).flatMap((n) => {
    if (FUERA.has(n) || n.endsWith('.pyc')) return []
    const r = join(dir, n)
    return statSync(r).isDirectory() ? archivos(r) : [r]
  })
}

/** Un .zip mínimo (deflate), sin dependencias. La fecha es fija: el mismo contenido da el mismo archivo. */
function zip(entradas) {
  const partes = []
  const central = []
  let desplazamiento = 0
  const FECHA = ((2026 - 1980) << 9) | (1 << 5) | 1
  for (const { nombre, datos } of entradas) {
    const n = Buffer.from(nombre, 'utf8')
    const comprimido = deflateRawSync(datos, { level: 9 })
    const crc = crc32(datos)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6) // nombres en UTF-8
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(FECHA, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(comprimido.length, 18)
    local.writeUInt32LE(datos.length, 22)
    local.writeUInt16LE(n.length, 26)
    local.writeUInt16LE(0, 28)
    partes.push(local, n, comprimido)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0)
    c.writeUInt16LE(20, 4)
    c.writeUInt16LE(20, 6)
    c.writeUInt16LE(0x0800, 8)
    c.writeUInt16LE(8, 10)
    c.writeUInt16LE(0, 12)
    c.writeUInt16LE(FECHA, 14)
    c.writeUInt32LE(crc, 16)
    c.writeUInt32LE(comprimido.length, 20)
    c.writeUInt32LE(datos.length, 24)
    c.writeUInt16LE(n.length, 28)
    c.writeUInt32LE(desplazamiento, 42)
    central.push(c, n)
    desplazamiento += local.length + n.length + comprimido.length
  }
  const centralBuf = Buffer.concat(central)
  const fin = Buffer.alloc(22)
  fin.writeUInt32LE(0x06054b50, 0)
  fin.writeUInt16LE(entradas.length, 8)
  fin.writeUInt16LE(entradas.length, 10)
  fin.writeUInt32LE(centralBuf.length, 12)
  fin.writeUInt32LE(desplazamiento, 16)
  return Buffer.concat([...partes, centralBuf, fin])
}

mkdirSync(SALIDA, { recursive: true })
for (const s of SUELTAS) {
  const raiz = join(REPO, 'skills', s)
  const skill = readFileSync(join(raiz, 'SKILL.md'), 'utf8')
  if (!/^---\r?\n(?:[\s\S]*?\n)?name: /.test(skill)) throw new Error(`${s}: SKILL.md sin «name» en su cabecera`)
  const entradas = archivos(raiz)
    .sort()
    .map((r) => ({ nombre: `${s}/${relative(raiz, r).split(sep).join('/')}`, datos: readFileSync(r) }))
  const destino = join(SALIDA, `${s}.zip`)
  writeFileSync(destino, zip(entradas))
  console.log(`· ${relative(REPO, destino)}: ${entradas.length} archivos, ${(statSync(destino).size / 1024).toFixed(0)} KB`)
}
