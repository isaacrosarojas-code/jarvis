/**
 * El JARVIS de antes (el que corría en el navegador con `npm start`: Vite en el 5173, su puente en el 8787 y su Video
 * Studio en el 8790, con un vigilante que lo volvía a levantar) no puede convivir con JARVIS 2.0: los dos quieren el
 * puerto 8787 y el que llega primero se queda con la voz. Aquí se retira para siempre, en Windows, Mac y Linux:
 *
 * 1. Se apaga: `apagado.flag` (su vigilante se detiene solo al verlo), sus scripts de fondo y lo que ocupe sus puertos.
 * 2. Deja de arrancar con la computadora (su acceso de Inicio de Windows, su `.desktop` de Linux, su LaunchAgent de Mac).
 * 3. Su programa (el código, `node_modules`, sus .bat) se guarda en `_jarvis_antiguo/`, dentro de la misma carpeta.
 *
 * Lo de quien lo usaba (cerebro, memoria, voz, permisos, modelos, videos) se queda donde está: JARVIS 2.0 lo sigue
 * usando como su carpeta de datos. Nada se borra; si algo hiciera falta, está en `_jarvis_antiguo/`.
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** Lo que era programa del JARVIS de antes (no datos). Se mueve a `_jarvis_antiguo/`. */
export const PROGRAMA_ANTIGUO = [
  'src', 'public', 'node_modules', 'dist', 'index.html', 'package.json', 'package-lock.json', 'vite.config.ts',
  'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json', '.oxlintrc.json', '.env.example',
  'REINICIAR.bat', 'APAGAR.bat', 'VIDEO_STUDIO.bat', 'CLAUDE_TERMINAL.bat', 'CONECTAR_CLAUDE.bat',
  'JARVIS.vbs.antes_v2',
  join('scripts', 'iniciar-jarvis.ps1'), join('scripts', 'iniciar-jarvis.ps1.antes_studio'), join('scripts', 'vigilante.ps1'),
  join('scripts', 'observador.ps1'), join('scripts', 'mantener-despierto.ps1'), join('scripts', 'reiniciar.ps1'),
  join('scripts', 'start.mjs'), join('scripts', 'setup.mjs'), join('scripts', 'crear-acceso.ps1'), join('scripts', 'jarvis2.ps1')
]

/** Los puertos del JARVIS de antes: su interfaz (Vite) y su Video Studio. El 8787 lo libera quien levanta el puente. */
export const PUERTOS_ANTIGUOS = [5173, 8790]

/** ¿Esta carpeta tiene el programa del JARVIS de antes (no solo sus datos)? */
export function esProgramaAntiguo(dir: string): boolean {
  try {
    const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name?: string; scripts?: Record<string, string> }
    return p.name === 'jarvis' && !!p.scripts?.bridge && existsSync(join(dir, 'src'))
  } catch {
    return false
  }
}

function correr(cmd: string, args: string[]): Promise<void> {
  return new Promise((listo) => {
    execFile(cmd, args, { windowsHide: true, timeout: 20_000 }, () => listo())
  })
}

/** Cierra lo que escuche en esos puertos. Sirve para sacar del medio al JARVIS de antes (o a un puente huérfano). */
export async function liberarPuertos(puertos: number[]): Promise<void> {
  if (!puertos.length) return
  if (process.platform === 'win32') {
    await correr('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `Get-NetTCPConnection -LocalPort ${puertos.join(',')} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { if ($_.OwningProcess -ne ${process.pid}) { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue } }`])
  } else {
    await correr('sh', ['-c', puertos.map((p) => `lsof -ti tcp:${p} -sTCP:LISTEN 2>/dev/null | grep -v '^${process.pid}$' | xargs kill -9 2>/dev/null`).join('; ') + '; true'])
  }
}

/** Los scripts de fondo del JARVIS de antes (su vigilante lo volvía a levantar cada 10 s). */
async function apagarFondo(): Promise<void> {
  if (process.platform === 'win32') {
    await correr('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessId -ne ${process.pid} -and ($_.CommandLine -match 'vigilante\\.ps1|observador\\.ps1|mantener-despierto\\.ps1|iniciar-studio\\.ps1|iniciar-jarvis\\.ps1|reiniciar\\.ps1' -or ($_.CommandLine -match 'vite' -and $_.CommandLine -match 'jarvis')) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`])
  } else {
    await correr('sh', ['-c', "pkill -f 'jarvis/node_modules/.bin/vite' 2>/dev/null; pkill -f 'jarvis/node_modules/vite' 2>/dev/null; true"])
  }
}

/** Sus accesos de arranque: el de Inicio de Windows («JARVIS (segundo plano).lnk»), y los de Linux y Mac si apuntan a él. */
export function quitarArranque(casa = homedir()): string[] {
  const quitados: string[] = []
  const carpetas = process.platform === 'win32'
    ? [join(process.env.APPDATA ?? join(casa, 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')]
    : process.platform === 'darwin' ? [join(casa, 'Library', 'LaunchAgents')] : [join(casa, '.config', 'autostart')]
  for (const c of carpetas) {
    let nombres: string[] = []
    try { nombres = readdirSync(c) } catch { continue }
    for (const n of nombres) {
      const ruta = join(c, n)
      let contenido = ''
      try { contenido = readFileSync(ruta, 'latin1') } catch { continue }
      // Un .lnk guarda la ruta de destino como texto (ANSI o UTF-16): se busca la carpeta del JARVIS de antes.
      const plano = contenido.replace(/\0/g, '')
      // `JARVIS.vbs` no cuenta: se reescribe para abrir JARVIS 2.0 (así sigue arrancando con la computadora).
      const apuntaAlViejo = /iniciar-jarvis|vigilante\.ps1|observador\.ps1|scripts[\\/]start\.mjs|npm(\.cmd)? (run )?(start|dev)/i.test(plano) && plano.toLowerCase().includes('jarvis')
      if (apuntaAlViejo) {
        try { rmSync(ruta); quitados.push(ruta) } catch {}
      }
    }
  }
  return quitados
}

/**
 * El icono del Escritorio y el arranque de Windows del JARVIS de antes abrían `JARVIS.vbs`: se reescribe para que abra
 * JARVIS 2.0, así el icono de siempre sigue sirviendo y ya no levanta el viejo.
 */
export function redirigirLanzador(dir: string, exe: string): boolean {
  const vbs = join(dir, 'JARVIS.vbs')
  if (process.platform !== 'win32' || !existsSync(vbs) || !exe) return false
  try {
    const antes = readFileSync(vbs, 'latin1')
    if (antes.includes('JARVIS 2.0 directo')) return false
    writeFileSync(vbs, [
      "' JARVIS 2.0 directo: el JARVIS de antes ya se retiro (su programa esta en _jarvis_antiguo).",
      'Set sh = CreateObject("WScript.Shell")',
      `sh.Run ${exe}, 1, False`,
      ''
    ].join('\r\n'), 'latin1')
    return true
  } catch {
    return false
  }
}

/** Guarda el programa del JARVIS de antes en `_jarvis_antiguo/` (mover dentro de la misma carpeta es instantáneo). */
export function guardarPrograma(dir: string): string[] {
  const destino = join(dir, '_jarvis_antiguo')
  const movidos: string[] = []
  for (const r of PROGRAMA_ANTIGUO) {
    const de = join(dir, r)
    if (!existsSync(de)) continue
    const a = join(destino, r)
    try {
      mkdirSync(join(a, '..'), { recursive: true })
      if (existsSync(a)) rmSync(a, { recursive: true, force: true })
      renameSync(de, a)
      movidos.push(r)
    } catch (e) {
      console.warn(`[jarvis-antiguo] no pude mover ${r}: ${e instanceof Error ? e.message : e}`)
    }
  }
  if (movidos.length) {
    writeFileSync(join(destino, 'LEEME.txt'), [
      'Aqui esta el programa del JARVIS de antes (el que corria en el navegador). JARVIS 2.0 lo retiro para que',
      'no se peleen por el mismo puerto. Tu cerebro, tu memoria, tu voz y tus permisos siguen en la carpeta de arriba',
      'y JARVIS 2.0 los usa. Si ya no lo necesitas, puedes borrar esta carpeta.',
      '',
      `Movido el ${new Date().toLocaleString()}:`,
      ...movidos.map((m) => ` - ${m}`)
    ].join('\r\n'))
  }
  return movidos
}

/**
 * Retira el JARVIS de antes de la carpeta `dir` (la de sus datos). Lo hace una sola vez: si ya no está su programa,
 * solo lo apaga por si quedó algo corriendo de antes.
 */
export async function retirarJarvisAntiguo(dir: string, exe = ''): Promise<{ movidos: string[]; arranque: string[] }> {
  if (!dir || !existsSync(dir)) return { movidos: [], arranque: [] }
  try { writeFileSync(join(dir, 'apagado.flag'), 'apagado') } catch {}
  await apagarFondo()
  await liberarPuertos(PUERTOS_ANTIGUOS)
  const arranque = quitarArranque()
  redirigirLanzador(dir, exe)
  const movidos = esProgramaAntiguo(dir) ? guardarPrograma(dir) : []
  if (movidos.length || arranque.length) console.log(`[asistente] retiré el JARVIS de antes: ${movidos.length} partes guardadas en _jarvis_antiguo, ${arranque.length} arranques quitados`)
  return { movidos, arranque }
}
