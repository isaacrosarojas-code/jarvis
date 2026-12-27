/**
 * El asistente de voz de JARVIS (en `asistente/`): te escucha con «Jarvis», conversa contigo, te deja recordatorios,
 * guarda su memoria y maneja tu computadora. Es un proceso hijo que este servidor levanta y vuelve a levantar si se cae:
 * el puente (`asistente/bridge/server.mjs`, puerto 8787), que piensa con Claude o con el cerebro local. Su cara es
 * `web/index.html` (la página que abre la ventana); JARVIS Studio (`web/estudio.html`) se abre en una capa desde su esquina.
 *
 * Lo de cada quien (memoria, voz, permisos, modelos) vive en la carpeta de datos (`asistente/datos.mjs`), nunca en el
 * repo. Se configura en `data/asistente.json`: { encendido, datos, escritura, observador }.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createConnection } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { asegurarAgente, rutaAgente } from './agentes.ts'
import { chromiumDelSistema } from './chromium.ts'
import { guardar } from './disco.ts'
import { carpetaDatos, iaLocal } from './ia-local.ts'
import { instalar, rutaPythonJARVIS } from './requisitos.ts'
import { liberarPuertos, retirarJarvisAntiguo } from './jarvis-antiguo.ts'
import { SKILLS } from './skills.ts'
import { rutaMcpKie } from './kie/index.ts'

export interface ConfigAsistente {
  /** Si se levanta al abrir JARVIS. */
  encendido: boolean
  /** La carpeta de sus datos; vacía, la de la app. Quien tenía el JARVIS de antes pone aquí esa carpeta. */
  datos: string
  /** Si puede hacer cambios en la computadora (abrir, crear, mover archivos) sin pedir permiso para cada uno. */
  escritura: boolean
  /**
   * Si anota cada minuto qué programa y ventana usas (solo Windows; `asistente/scripts/actividad.ps1`), para la revisión
   * de cada hora. Sin decir, encendido solo para quien venía del JARVIS de antes (lo tenía); apagado para los demás.
   */
  observador?: boolean
}

const PREDETERMINADA: ConfigAsistente = { encendido: true, datos: '', escritura: true }

/**
 * La carpeta del JARVIS de antes, si está en esta computadora: «Documentos/jarvis» (o «Documents», también dentro de
 * OneDrive) con su `cerebro/` y sus permisos. La primera vez que abre JARVIS 2.0 la usa sola, así quien actualiza sigue
 * con su memoria, su voz y sus permisos sin configurar nada.
 */
export function jarvisDeAntes(casa = homedir()): string {
  const bases = ['Documents', 'Documentos', join('OneDrive', 'Documents'), join('OneDrive', 'Documentos')]
  for (const b of bases) {
    const c = join(casa, b, 'jarvis')
    if (existsSync(join(c, 'cerebro')) && ['permisos.json', 'modo.json', 'memoria_local.db', 'perfil.json', 'MEMORIA.md', 'jarvis-memoria.md'].some((f) => existsSync(join(c, f)) || existsSync(join(c, 'cerebro', f)))) return c
  }
  return ''
}

interface Proceso {
  nombre: string
  script: string
  puerto: number
  hijo?: ChildProcess
  caidas: number[]
  /** Último error que dejó, para enseñarlo en Opciones. */
  error?: string
}

/** Si alguien ya escucha en `puerto` (por ejemplo, el JARVIS de antes abierto aparte): entonces no se levanta otro. */
function ocupado(puerto: number): Promise<boolean> {
  return new Promise((listo) => {
    const s = createConnection({ port: puerto, host: '127.0.0.1' })
    s.once('connect', () => { s.destroy(); listo(true) })
    s.once('error', () => listo(false))
    s.setTimeout(800, () => { s.destroy(); listo(false) })
  })
}

/** El motor de manos (MediaPipe) se sirve desde nuestra propia página: se copia de node_modules la primera vez. */
export function prepararManos(app: string) {
  const de = join(app, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm')
  const a = join(app, 'web', 'public', 'asistente', 'mediapipe')
  if (!existsSync(de) || existsSync(join(a, 'vision_wasm_internal.wasm'))) return
  try {
    mkdirSync(a, { recursive: true })
    cpSync(de, a, { recursive: true })
  } catch (error) {
    console.warn(`[asistente] no se pudo copiar el motor de manos: ${error instanceof Error ? error.message : error}`)
  }
}

export function asistente(app: string, puertoApp: number) {
  const archivo = join(app, 'data', 'asistente.json')
  let config = leer()
  let apagando = false
  const procesos: Proceso[] = [
    { nombre: 'puente', script: join(app, 'asistente', 'bridge', 'server.mjs'), puerto: 8787, caidas: [] }
  ]

  function leer(): ConfigAsistente {
    try {
      return { ...PREDETERMINADA, ...JSON.parse(readFileSync(archivo, 'utf8')) }
    } catch {
      // Primera vez: si estaba el JARVIS de antes, se sigue con su carpeta (y queda escrita para verla en Opciones).
      const antes = existsSync(archivo) ? '' : jarvisDeAntes()
      if (!antes) return { ...PREDETERMINADA }
      const c = { ...PREDETERMINADA, datos: antes }
      try { mkdirSync(join(app, 'data'), { recursive: true }); guardar(archivo, JSON.stringify(c, null, 2)) } catch {}
      console.log(`[asistente] encontré el JARVIS de antes en ${antes}: sigo con su memoria y su voz`)
      return c
    }
  }

  function entorno(): NodeJS.ProcessEnv {
    const origenes = [`http://localhost:${puertoApp}`, `http://127.0.0.1:${puertoApp}`]
    return {
      ...process.env,
      ...(config.datos ? { JARVIS_DATOS: config.datos } : {}),
      JARVIS_APP_PORT: String(puertoApp),
      JARVIS_PADRE: String(process.pid),
      JARVIS_ALLOWED_ORIGINS: [process.env.JARVIS_ALLOWED_ORIGINS, ...origenes].filter(Boolean).join(','),
      JARVIS_ALLOW_WRITES: config.escritura ? '1' : '0',
      JARVIS_OBSERVADOR: (config.observador ?? !!config.datos) ? '1' : '0',
      // El programa de Claude que bajó JARVIS (el SDK solo lo busca a su lado, y en la app no va): sin él, el puente piensa
      // con el cerebro local en vez de caerse.
      JARVIS_CLAUDE_EXE: rutaAgente('claude') ?? '',
      // Las skills y «Sobre ti» de JARVIS Studio: el asistente las lee para saber lo mismo que los agentes del Studio.
      JARVIS_SKILLS: SKILLS,
      JARVIS_SOBRE_TI: join(app, 'data', 'sobre-ti.json'),
      // Dónde abre las páginas que te enseña: tu navegador elegido, no el predeterminado de Windows (que suele ser Edge).
      JARVIS_NAVEGADOR_WEB: chromiumDelSistema(true) ?? '',
      JARVIS_NAVEGADOR_ELEGIDO: join(app, 'data', 'navegador-elegido.json'),
      // El MCP de Kie.ai, para que la voz también genere con él (habla con este servidor, que tiene la llave).
      JARVIS_MCP_KIE: rutaMcpKie() ?? '',
      ...(process.env.STUDIO_PYTHON ? {} : rutaPythonJARVIS() ? { STUDIO_PYTHON: rutaPythonJARVIS()! } : {})
    }
  }

  async function levantar(p: Proceso) {
    if (apagando || p.hijo || !existsSync(p.script)) return
    // Si alguien más tiene el puerto (el JARVIS de antes, o un puente que quedó suelto), se le cierra: si no, la cara
    // de JARVIS hablaría con un cerebro viejo o con ninguno. Solo si no se deja, se usa ese.
    if (await ocupado(p.puerto)) {
      await liberarPuertos([p.puerto])
      await new Promise((r) => setTimeout(r, 900))
      if (await ocupado(p.puerto)) {
        p.error = `El puerto ${p.puerto} lo tiene otro programa y no se deja cerrar.`
        return
      }
    }
    // Sin el programa de Claude todavía: se baja de fondo y, al tenerlo, el puente se vuelve a levantar para usarlo.
    if (!rutaAgente('claude')) {
      void asegurarAgente('claude').then(() => {
        if (apagando || !config.encendido) return
        console.log('[asistente] ya está el programa de Claude: reinicio el puente para usarlo')
        p.hijo?.kill()
      }).catch((e) => console.warn(`[asistente] no se pudo bajar el programa de Claude: ${e instanceof Error ? e.message : e}`))
    }
    const hijo = spawn(process.execPath, [p.script], { cwd: join(p.script, '..'), env: entorno(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    p.hijo = hijo
    p.error = undefined
    let ultimo = ''
    const anotar = (d: Buffer) => {
      const t = d.toString()
      ultimo = (ultimo + t).slice(-2000)
      for (const l of t.split('\n')) if (l.trim()) console.log(`[asistente:${p.nombre}] ${l}`)
    }
    hijo.stdout?.on('data', anotar)
    hijo.stderr?.on('data', anotar)
    hijo.on('exit', (codigo) => {
      p.hijo = undefined
      if (apagando || !config.encendido) return
      if (codigo !== 0) p.error = ultimo.trim().split('\n').slice(-3).join('\n')
      // Se vuelve a levantar; si se cae 5 veces en 2 minutos, se espera a que lo enciendan de nuevo.
      const ahora = Date.now()
      p.caidas = [...p.caidas.filter((t) => ahora - t < 120_000), ahora]
      if (p.caidas.length >= 5) {
        p.error = `Se cayó 5 veces seguidas. ${p.error ?? ''}`.trim()
        return
      }
      setTimeout(() => void levantar(p), 2000).unref()
    })
  }

  function detener() {
    for (const p of procesos) p.hijo?.kill()
  }

  return {
    /** IA local (Ollama, Piper): `server/ia-local.ts`, en la misma carpeta de datos. */
    local: iaLocal(app, () => carpetaDatos(config.datos)),
    iniciar() {
      prepararManos(app)
      // Todo lo que JARVIS necesita se instala solo de fondo al abrirlo, sin esperar a que alguien abra Requisitos: FFmpeg,
      // Python y sus paquetes (las voces neurales, la clonación, los estilos) y el Python de JARVIS (oído y transcriptor).
      // Lo que ya está se salta; lo opcional (ChatGPT) no.
      void instalar(app, ['ffmpeg', 'python', 'paquetes', 'python-jarvis']).catch(() => {})
      // El JARVIS de antes se retira primero (se apaga, deja de arrancar solo y su programa se guarda aparte), así no se
      // pelea con este por el puerto ni por la voz. Sus datos se quedan: son los de este.
      const antiguo = config.datos || jarvisDeAntes()
      const exe = [join(app, '..', 'JARVIS.exe')].find((e) => existsSync(e)) ?? ''
      void (antiguo ? retirarJarvisAntiguo(antiguo, exe).catch(() => ({})) : Promise.resolve()).then(() => {
        if (config.encendido) for (const p of procesos) void levantar(p)
      })
    },
    apagar() {
      apagando = true
      detener()
    },
    estado() {
      return {
        config: { ...config, observador: config.observador ?? !!config.datos },
        procesos: procesos.map((p) => ({ nombre: p.nombre, puerto: p.puerto, vivo: !!p.hijo, error: p.error }))
      }
    },
    /** Su carpeta de datos: ahí están sus apuntes (`cerebro/`). */
    datos: () => carpetaDatos(config.datos),
    /** Cómo se llama quien lo usa, si ya lo dijo (`nombre()` de `asistente/datos.mjs`, que vive en el proceso del puente). */
    usuario(): string {
      try {
        return String(process.env.JARVIS_USUARIO || (JSON.parse(readFileSync(join(carpetaDatos(config.datos), 'cerebro', 'perfil.json'), 'utf8')) as { nombre?: string }).nombre || '').trim()
      } catch {
        return ''
      }
    },
    async configurar(cambios: Partial<ConfigAsistente>) {
      config = { ...config, ...cambios }
      mkdirSync(join(app, 'data'), { recursive: true })
      guardar(archivo, JSON.stringify(config, null, 2))
      detener()
      for (const p of procesos) p.caidas = []
      if (config.encendido) setTimeout(() => { for (const p of procesos) void levantar(p) }, 1500).unref()
      return this.estado()
    }
  }
}
