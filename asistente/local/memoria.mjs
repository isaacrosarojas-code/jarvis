// Memoria propia de JARVIS (modo local): recuerdos y conversaciones en un archivo de esta laptop.
// No depende de ningún servicio: SQLite incluido en Node.
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { JARVIS_DIR } from './cerebro.mjs'

const DIR = join(JARVIS_DIR, 'cerebro')
mkdirSync(DIR, { recursive: true })
const db = new DatabaseSync(join(DIR, 'memoria_local.db'))
db.exec(`
CREATE TABLE IF NOT EXISTS recuerdos (id INTEGER PRIMARY KEY, texto TEXT NOT NULL, tipo TEXT NOT NULL DEFAULT 'dato', creado TEXT NOT NULL, usos INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS conversacion (id INTEGER PRIMARY KEY, rol TEXT NOT NULL, texto TEXT NOT NULL, creado TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS uso_herramientas (nombre TEXT PRIMARY KEY, exitos INTEGER NOT NULL DEFAULT 0, fallos INTEGER NOT NULL DEFAULT 0, ultimo_uso TEXT, ultimo_error TEXT);
`)

const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ')
const STOP = new Set('el la los las un una unos unas de del al y o que en con por para mi mis tu tus su sus es son se lo le me te a como cual cuando donde quien ya no si muy mas pero este esta esto eso esa'.split(' '))
const words = (s) => norm(s).split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w))

export function recordar(texto, tipo = 'dato') {
  const t = String(texto).trim().slice(0, 1000)
  if (!t) return null
  const nt = norm(t).replace(/\s+/g, ' ').trim()
  const dup = db.prepare('SELECT id,texto FROM recuerdos ORDER BY id DESC LIMIT 2000').all()
    .find((r) => norm(r.texto).replace(/\s+/g, ' ').trim() === nt)
  if (dup) return dup.id
  return Number(db.prepare('INSERT INTO recuerdos (texto, tipo, creado) VALUES (?,?,?)').run(t, tipo, new Date().toISOString()).lastInsertRowid)
}

/**
 * Aprende hechos y preferencias expresados naturalmente, aunque el modelo no
 * se acuerde de llamar a la herramienta `recordar`. Todo queda en SQLite local.
 */
export function aprenderDe(texto) {
  const entrada = String(texto).trim()
  if (!entrada || entrada.includes('?')) return []
  const candidatas = entrada.split(/(?<=[.!])\s+/).map((x) => x.trim()).filter(Boolean).slice(0, 5)
  const ids = []
  for (const frase of candidatas) {
    if (frase.length < 8 || frase.length > 500) continue
    let tipo = null
    if (/\b(prefiero|me gusta|no me gusta|quiero que jarvis|mejor para mi|mi estilo)\b/i.test(frase)) tipo = 'preferencia'
    else if (/\b(no debes|debes|siempre haz|nunca hagas|la forma correcta|paso a paso)\b/i.test(frase)) tipo = 'procedimiento'
    else if (/\b(eso esta mal|eso está mal|te equivocaste|corrige|no era|en realidad)\b/i.test(frase)) tipo = 'correccion'
    else if (/\b(mi negocio|mi empresa|mi marca|trabajo en|yo uso|se llama|vivo en|tengo un|tengo una)\b/i.test(frase)) tipo = 'dato'
    if (tipo) ids.push(recordar(frase.replace(/^[,\s]+|[,\s]+$/g, ''), tipo))
  }
  return ids.filter(Boolean)
}

export function registrarHerramienta(nombre, ok, error = '') {
  const n = String(nombre || '').slice(0, 100)
  if (!n) return
  db.prepare(`INSERT INTO uso_herramientas(nombre,exitos,fallos,ultimo_uso,ultimo_error)
    VALUES(?,?,?,?,?) ON CONFLICT(nombre) DO UPDATE SET
    exitos=exitos+excluded.exitos, fallos=fallos+excluded.fallos,
    ultimo_uso=excluded.ultimo_uso, ultimo_error=excluded.ultimo_error`).run(
      n, ok ? 1 : 0, ok ? 0 : 1, new Date().toISOString(), ok ? '' : String(error).slice(0, 500),
    )
}

export function habilidadesUsadas(n = 8) {
  return db.prepare('SELECT nombre,exitos,fallos FROM uso_herramientas ORDER BY exitos DESC, ultimo_uso DESC LIMIT ?').all(n)
}

/** Los recuerdos que más palabras comparten con la consulta (y los más nuevos si empatan). */
export function buscar(consulta, n = 8) {
  const q = words(consulta)
  const rows = db.prepare('SELECT * FROM recuerdos ORDER BY id DESC LIMIT 2000').all()
  const scored = rows.map((r) => { const w = new Set(words(r.texto)); return [q.filter((x) => w.has(x)).length, r] })
    .filter(([s]) => s > 0).sort((a, b) => b[0] - a[0] || b[1].id - a[1].id).slice(0, n).map(([, r]) => r)
  for (const r of scored) db.prepare('UPDATE recuerdos SET usos=usos+1 WHERE id=?').run(r.id)
  return scored
}

export function recientes(n = 6) {
  return db.prepare('SELECT * FROM recuerdos ORDER BY id DESC LIMIT ?').all(n)
}

export function guardarTurno(rol, texto) {
  if (!String(texto).trim()) return
  db.prepare('INSERT INTO conversacion (rol, texto, creado) VALUES (?,?,?)').run(rol, String(texto).slice(0, 4000), new Date().toISOString())
}

/** Últimos mensajes de la conversación (de las últimas 6 horas), para tener contexto. */
export function historial(n = 12) {
  const desde = new Date(Date.now() - 6 * 3600e3).toISOString()
  return db.prepare('SELECT rol, texto FROM conversacion WHERE creado > ? ORDER BY id DESC LIMIT ?').all(desde, n).reverse()
    .map((r) => ({ role: r.rol === 'jarvis' ? 'assistant' : 'user', content: r.texto }))
}

/** Lo aprendido con Claude (cerebro/aprendizajes.md) también es memoria del cerebro local. */
export function aprendizajes(max = 3500) {
  try { return readFileSync(join(DIR, 'aprendizajes.md'), 'utf8').slice(-max) } catch { return '' }
}

export function contar() {
  return {
    recuerdos: db.prepare('SELECT COUNT(*) n FROM recuerdos').get().n,
    mensajes: db.prepare('SELECT COUNT(*) n FROM conversacion').get().n,
    habilidades: db.prepare('SELECT COUNT(*) n FROM uso_herramientas').get().n,
  }
}
