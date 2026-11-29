// Permisos persistentes del Cerebro JARVIS. Esta es la autoridad unica para
// las capacidades que pueden salir de la laptop o cambiar algo en ella.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { JARVIS_DIR } from './cerebro.mjs'

export const PERMISOS_FILE = join(JARVIS_DIR, 'cerebro', 'permisos.json')

export const DEFAULT_PERMISOS = Object.freeze({
  // JARVIS 2.0 empieza listo para trabajar: con Internet (Claude, búsquedas) y con sus manos (mouse, teclado, pantalla).
  // Se apagan desde el panel del asistente o en «Permisos». Publicar a tu nombre sigue apagado hasta que lo enciendas, y
  // borrar, pagar o enviar mensajes siempre se pregunta.
  internet: true,
  superpoderes: true,
  control_pc: true,
  publicaciones: false,
  // Especialidades disponibles para aprender y trabajar localmente.
  programacion: true,
  edicion_video: true,
  multimodal: true,
  ventas: true,
  trading_simulado: true,
})

const CLAVES = new Set(Object.keys(DEFAULT_PERMISOS))

export function getPermisos() {
  try {
    const guardados = JSON.parse(readFileSync(PERMISOS_FILE, 'utf8'))
    const limpios = {}
    for (const k of CLAVES) limpios[k] = typeof guardados[k] === 'boolean' ? guardados[k] : DEFAULT_PERMISOS[k]
    return { ...DEFAULT_PERMISOS, ...limpios }
  } catch {
    return { ...DEFAULT_PERMISOS }
  }
}

export function setPermisos(cambios = {}) {
  const actual = getPermisos()
  for (const [k, v] of Object.entries(cambios)) {
    if (CLAVES.has(k) && typeof v === 'boolean') actual[k] = v
  }
  // Al retirar el interruptor maestro se retiran tambien las manos. Las
  // especialidades de solo lectura y aprendizaje permanecen configuradas.
  if (!actual.superpoderes) {
    actual.control_pc = false
    actual.publicaciones = false
  }
  mkdirSync(dirname(PERMISOS_FILE), { recursive: true })
  const temp = `${PERMISOS_FILE}.nuevo`
  writeFileSync(temp, JSON.stringify({ ...actual, actualizado: new Date().toISOString() }, null, 2), 'utf8')
  renameSync(temp, PERMISOS_FILE)
  return actual
}

export function permitido(clave, { requiereSuperpoderes = false } = {}) {
  const p = getPermisos()
  return Boolean(p[clave]) && (!requiereSuperpoderes || p.superpoderes)
}

export function exigirPermiso(clave, descripcion, opciones) {
  if (!permitido(clave, opciones)) {
    const extra = opciones?.requiereSuperpoderes ? ' y SUPERPODERES' : ''
    throw new Error(`Permiso desactivado: active ${descripcion}${extra} en el panel de JARVIS.`)
  }
}

export function resumenPermisos() {
  const p = getPermisos()
  const estado = (v) => v ? 'activo' : 'apagado'
  return `Internet ${estado(p.internet)}; superpoderes ${estado(p.superpoderes)}; control del PC ${estado(p.control_pc)}; publicaciones ${estado(p.publicaciones)}; programación ${estado(p.programacion)}; edición de video ${estado(p.edicion_video)}; ojos y audio ${estado(p.multimodal)}; ventas ${estado(p.ventas)}; trading educativo/simulado ${estado(p.trading_simulado)}.`
}
