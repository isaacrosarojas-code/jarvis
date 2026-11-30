import { execFile } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { cpus, totalmem, tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * Qué computadora es y cómo trabaja JARVIS en ella, sin que nadie elija nada (JARVIS se vende y corre en cualquier
 * laptop o PC): si es laptop o de escritorio, si va con batería, cuánta memoria tiene su tarjeta de video y, de todo eso,
 * un nivel (básico, medio o alto). Lo usan:
 * - el lote de videos (`caben`): con batería o en un equipo básico, menos a la vez, para no calentarla ni gastarla;
 * - los scripts de las skills y los Python, por el entorno: `JARVIS_NIVEL_EQUIPO`, `JARVIS_EN_BATERIA` (1 o 0) y
 *   `JARVIS_VRAM_GB`, que heredan los procesos que se lanzan después;
 * - Opciones → Tu equipo, que lo cuenta (`Equipo.tsx`).
 * La batería se vuelve a mirar cada 2 minutos: se nota al enchufar o desenchufar.
 */

export type NivelEquipo = 'basico' | 'medio' | 'alto'
export interface PerfilEquipo {
  tipo: 'laptop' | 'escritorio' | 'desconocido'
  enBateria: boolean
  /** GB de la tarjeta NVIDIA; en un Mac con chip M, la memoria compartida. 0 sin tarjeta que sirva para IA. */
  vram: number
  appleSilicon: boolean
  nivel: NivelEquipo
}

const correr = (exe: string, args: string[]) =>
  new Promise<string>((ok) => execFile(exe, args, { encoding: 'utf8', windowsHide: true, timeout: 15_000 }, (e, s) => ok(e ? '' : String(s))))

const GB = 2 ** 30
const hilos = cpus().length
const memoria = totalmem() / GB
const appleSilicon = process.platform === 'darwin' && process.arch === 'arm64'

/** El nivel, de los hilos, la memoria y la tarjeta. Exportado para probarlo. */
export function nivelDe(o: { hilos: number; memoriaGB: number; vramGB: number; appleSilicon: boolean }): NivelEquipo {
  if (o.hilos <= 4 || o.memoriaGB < 7.5) return 'basico'
  if (o.vramGB >= 6 || (o.appleSilicon && o.memoriaGB >= 15) || (o.hilos >= 12 && o.memoriaGB >= 15)) return 'alto'
  return 'medio'
}

let perfil: PerfilEquipo = { tipo: 'desconocido', enBateria: false, vram: 0, appleSilicon, nivel: nivelDe({ hilos, memoriaGB: memoria, vramGB: 0, appleSilicon }) }

async function vramNvidia(): Promise<number> {
  const s = (await correr('nvidia-smi', ['--query-gpu=memory.total', '--format=csv,noheader,nounits'])).split(/\r?\n/)[0]
  const mib = Number(s?.trim())
  return Number.isFinite(mib) && mib > 0 ? Math.round((mib / 1024) * 10) / 10 : 0
}

async function tipoDeEquipo(): Promise<PerfilEquipo['tipo']> {
  if (process.platform === 'win32') {
    const s = await correr('powershell.exe', ['-NoProfile', '-Command', '(Get-CimInstance Win32_SystemEnclosure).ChassisTypes -join ","; @(Get-CimInstance Win32_Battery).Count'])
    const [chasis = '', baterias = '0'] = s.trim().split(/\r?\n/)
    // 8 portátil, 9 laptop, 10 notebook, 14 subnotebook, 30 tableta, 31 convertible, 32 desmontable.
    if (chasis.split(',').some((c) => [8, 9, 10, 14, 30, 31, 32].includes(Number(c))) || Number(baterias) > 0) return 'laptop'
    return chasis ? 'escritorio' : 'desconocido'
  }
  if (process.platform === 'darwin') return /book/i.test(await correr('sysctl', ['-n', 'hw.model'])) ? 'laptop' : 'escritorio'
  try {
    return readdirSync('/sys/class/power_supply').some((d) => /^BAT/i.test(d)) ? 'laptop' : 'escritorio'
  } catch {
    return 'desconocido'
  }
}

async function conBateria(): Promise<boolean> {
  if (perfil.tipo !== 'laptop') return false
  if (process.platform === 'win32') {
    // BatteryStatus 1: se está descargando (desenchufada).
    return /^\s*1\s*$/m.test(await correr('powershell.exe', ['-NoProfile', '-Command', '(Get-CimInstance Win32_Battery).BatteryStatus']))
  }
  if (process.platform === 'darwin') return /Battery Power/i.test(await correr('pmset', ['-g', 'batt']))
  try {
    return readdirSync('/sys/class/power_supply').filter((d) => /^BAT/i.test(d))
      .some((d) => /Discharging/i.test(readFileSync(join('/sys/class/power_supply', d, 'status'), 'utf8')))
  } catch {
    return false
  }
}

function alEntorno() {
  process.env.JARVIS_NIVEL_EQUIPO = perfil.nivel
  process.env.JARVIS_EN_BATERIA = perfil.enBateria ? '1' : '0'
  process.env.JARVIS_VRAM_GB = String(perfil.vram)
}

let empezado: Promise<void> | undefined
/** Mira el equipo (una vez) y empieza a vigilar la batería. */
export function vigilarPerfil(): Promise<void> {
  empezado ??= (async () => {
    alEntorno()
    const [tipo, vram] = await Promise.all([tipoDeEquipo(), vramNvidia()])
    const v = vram || (appleSilicon ? Math.round(memoria) : 0)
    perfil = { ...perfil, tipo, vram: v, nivel: nivelDe({ hilos, memoriaGB: memoria, vramGB: v, appleSilicon }) }
    perfil.enBateria = await conBateria()
    alEntorno()
    if (perfil.tipo === 'laptop') {
      setInterval(async () => {
        perfil.enBateria = await conBateria()
        alEntorno()
      }, 120_000).unref()
    }
  })()
  return empezado
}

export const perfilEquipo = (): PerfilEquipo => perfil

/**
 * Cuántos videos de un lote van a la vez: los que caben por hilos y memoria (`base`, el CABEN de sessions.ts), la mitad
 * con batería y uno solo en un equipo básico.
 */
export function caben(base: number): number {
  if (perfil.nivel === 'basico') return 1
  return Math.max(1, perfil.enBateria ? Math.floor(base / 2) : base)
}

/** Con qué codifica los videos (lo elige `codificadorH264` de video-base y lo recuerda en %TEMP%). */
export function codificadorElegido(): string | undefined {
  const f = join(tmpdir(), 'jarvis-h264.json')
  try {
    return existsSync(f) ? String(JSON.parse(readFileSync(f, 'utf8')).cod) : undefined
  } catch {
    return undefined
  }
}

/** Lo que JARVIS ajustó solo en este equipo, en palabras simples (Opciones → Tu equipo). */
export function ajustesDelEquipo(base: number): string[] {
  const p = perfil
  const cod = codificadorElegido()
  const NOMBRE: Record<string, string> = {
    h264_nvenc: 'con tu tarjeta NVIDIA', h264_qsv: 'con los gráficos Intel', h264_amf: 'con tu tarjeta AMD',
    h264_videotoolbox: 'con el chip de tu Mac', libx264: 'con el procesador (tu equipo no tiene aceleración de video que sirva)'
  }
  const a: string[] = []
  if (cod) a.push(`Los videos se codifican ${NOMBRE[cod] ?? cod}.`)
  a.push(caben(base) === 1 ? 'Hace un video a la vez.' : `Hace hasta ${caben(base)} videos a la vez.`)
  if (p.enBateria) a.push('Vas con batería: trabaja más suave (menos videos a la vez y animaciones a 30 cuadros) para no calentarla ni gastarla. Enchúfala para ir a toda velocidad.')
  if (p.nivel === 'basico') a.push('Equipo sencillo: animaciones livianas y la voz sin la música se saca de los primeros 3 minutos de cada video.')
  if (p.vram >= 4 && !appleSilicon) a.push(`Las voces y la clonación usan tu tarjeta de video (${p.vram} GB).`)
  else if (appleSilicon) a.push('Las voces y la clonación usan el chip de tu Mac.')
  else a.push('Las voces y la clonación usan el procesador: funcionan, pero más lento que con una tarjeta NVIDIA.')
  return a
}
