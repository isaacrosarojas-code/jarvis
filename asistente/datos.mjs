// Dónde guarda el asistente lo de cada quien: memoria, voz, permisos, estudio, modelos locales.
// Nunca dentro del repo. JARVIS 2.0 lo pasa en JARVIS_DATOS (Opciones → Asistente); sin eso, la carpeta de la app.
// Quien ya tenía el JARVIS de antes apunta JARVIS_DATOS a esa carpeta y sigue con todo lo suyo.
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const base = process.env.APPDATA || (process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support') : process.env.XDG_CONFIG_HOME || join(homedir(), '.config'))
export const DATOS = process.env.JARVIS_DATOS || join(base, 'jarvis', 'asistente')
export const CEREBRO = join(DATOS, 'cerebro')
export const SCRIPTS = join(DATOS, 'scripts')
export const PIPER = join(DATOS, 'piper')
export const ESTUDIO = join(DATOS, 'studio')
for (const d of [DATOS, CEREBRO, join(ESTUDIO, 'data')]) {
  try { mkdirSync(d, { recursive: true }) } catch { /* sin permiso: lo dirá quien la use */ }
}

/** Cómo se llama quien usa JARVIS: `cerebro/perfil.json` { "nombre": "…" }, o JARVIS_USUARIO. */
export function usuario() {
  if (process.env.JARVIS_USUARIO) return process.env.JARVIS_USUARIO
  try {
    const f = join(CEREBRO, 'perfil.json')
    if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8')).nombre || 'el usuario'
  } catch { /* archivo roto: el nombre genérico */ }
  return 'el usuario'
}

// Si JARVIS 2.0 lo levantó (server/asistente.ts) y JARVIS se cierra de golpe, este proceso se cierra también.
const padre = Number(process.env.JARVIS_PADRE || 0)
if (padre) {
  setInterval(() => {
    try { process.kill(padre, 0) } catch { process.exit(0) }
  }, 5000).unref()
}
