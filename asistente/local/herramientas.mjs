// Herramientas seguras del cerebro local. No aceptan comandos libres: cada
// acción está acotada para que un error del modelo no se convierta en una orden
// arbitraria al sistema.
import { spawn } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
  readFileSync,
  unlinkSync,
} from 'node:fs'
import { cpus, freemem, homedir, tmpdir, totalmem, uptime } from 'node:os'
import { basename, extname, join, relative, resolve, sep } from 'node:path'
import { JARVIS_DIR } from './ollama.mjs'
import { pc } from '../bridge/desktop.mjs'
import {
  accionPC,
  buscarInternet,
  ejecutar as ejecutarTaller,
  escribirArchivo as escribirTaller,
  leerArchivo as leerTaller,
  leerPagina,
  pantalla,
} from './habilidades.mjs'
import { exigirPermiso, resumenPermisos, setPermisos } from './permisos.mjs'
import { transcribir } from './oido.mjs'

const HOME = homedir()
const NOTAS = join(HOME, 'Documents', 'JARVIS', 'Notas')
mkdirSync(NOTAS, { recursive: true })

const UBICACIONES = {
  documentos: join(HOME, 'Documents'),
  descargas: join(HOME, 'Downloads'),
  escritorio: join(HOME, 'Desktop'),
  videos: join(HOME, 'Videos'),
  jarvis: JARVIS_DIR,
  notas: NOTAS,
  adjuntos: join(JARVIS_DIR, 'adjuntos'),
}

const TEXTO = new Set([
  '.txt', '.md', '.json', '.csv', '.tsv', '.log', '.xml', '.html', '.css',
  '.js', '.mjs', '.ts', '.tsx', '.py', '.ps1', '.bat', '.ini', '.yaml', '.yml',
])
const AUDIO = new Set(['.wav', '.mp3', '.m4a', '.aac', '.ogg', '.opus', '.webm', '.flac'])
const VIDEO = new Set(['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi'])

/** Corre ffmpeg/ffprobe y devuelve su salida (o falla con lo que dijo). */
function correrFf(exe, args, timeout = 120_000) {
  return new Promise((ok, falla) => {
    const p = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', err = ''
    const t = setTimeout(() => { p.kill(); falla(new Error(`${exe} tardó demasiado`)) }, timeout)
    p.stdout.on('data', (d) => { out += d })
    p.stderr.on('data', (d) => { err += d })
    p.on('error', (e) => { clearTimeout(t); falla(new Error(`Falta ${exe}: instálalo desde JARVIS Studio (Prepara tu computadora). ${e.message}`)) })
    p.on('exit', (c) => { clearTimeout(t); c === 0 ? ok(out) : falla(new Error(err.trim().split('\n').slice(-2).join(' '))) })
  })
}

/**
 * La hoja de cuadros de un video (como en la Biblioteca de anuncios): 16 cuadros en 4×4, de izquierda a derecha y de
 * arriba abajo, uno cada `cada` segundos desde la hoja pedida. La primera hoja trae además lo que se dice (oído local).
 */
async function hojaDeCuadros(video, hoja, cada) {
  cada = Math.min(10, Math.max(0.2, cada))
  const duracion = Number((await correrFf('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video])).trim()) || 0
  const porHoja = 16 * cada
  const hojas = Math.max(1, Math.ceil(duracion / porHoja))
  hoja = Math.min(Math.max(1, Math.round(hoja)), hojas)
  const desde = (hoja - 1) * porHoja
  const dir = join(tmpdir(), 'jarvis-cuadros'); mkdirSync(dir, { recursive: true })
  const salida = join(dir, `hoja_${Date.now()}.jpg`)
  await correrFf('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(desde), '-t', String(porHoja), '-i', video,
    '-vf', `fps=1/${cada},scale=270:-2:force_original_aspect_ratio=decrease,pad=270:480:(ow-iw)/2:(oh-ih)/2:color=black,tile=4x4:padding=6:color=white`,
    '-frames:v', '1', '-q:v', '4', salida])
  const imagen = readFileSync(salida).toString('base64')
  try { unlinkSync(salida) } catch {}
  let texto = `Hoja ${hoja} de ${hojas} del video ${basename(video)} (dura ${duracion.toFixed(1)} s): 16 cuadros, uno cada ${cada} s, desde el segundo ${desde.toFixed(1)} hasta el ${Math.min(duracion, desde + porHoja).toFixed(1)}, de izquierda a derecha y de arriba abajo. Describe cada cuadro: qué se ve, textos en pantalla, cambios de toma.`
  if (hoja === 1) {
    try {
      const wav = join(dir, `voz_${Date.now()}.wav`)
      await correrFf('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-vn', '-ac', '1', '-ar', '16000', '-t', '600', wav])
      const dicho = await transcribir(readFileSync(wav), 'wav')
      try { unlinkSync(wav) } catch {}
      if (dicho) texto += `\nLo que se dice (transcripción local): ${dicho.slice(0, 3000)}`
    } catch { /* sin audio o sin oído: solo los cuadros */ }
  }
  if (hojas > hoja) texto += `\nQuedan ${hojas - hoja} hojas: pide la ${hoja + 1} para seguir.`
  return { imagen, mimeType: 'image/jpeg', texto }
}

const tool = (name, description, properties = {}, required = []) => ({
  type: 'function',
  function: {
    name,
    description,
    parameters: { type: 'object', properties, required, additionalProperties: false },
  },
})
const str = (description, extra = {}) => ({ type: 'string', description, ...extra })
const num = (description, extra = {}) => ({ type: 'number', description, ...extra })

export const LOCAL_TOOLS = [
  tool('recordar', 'Guarda permanentemente un dato, preferencia, corrección o procedimiento en la memoria local.', {
    texto: str('Lo que debe recordar, en una frase clara.'),
    tipo: str('Clase de recuerdo.', { enum: ['dato', 'preferencia', 'procedimiento', 'tarea', 'correccion'] }),
  }, ['texto']),
  tool('buscar_recuerdos', 'Busca información en la memoria local de JARVIS.', { consulta: str('Tema que se desea recordar.') }, ['consulta']),
  tool('estado_memoria', 'Indica cuántos recuerdos y conversaciones conserva localmente.'),
  tool('privacidad_local', 'Explica qué permanece en la laptop y qué acciones podrían usar Internet.'),
  tool('estado_permisos', 'Consulta los interruptores de Internet, superpoderes y especialidades.'),

  tool('buscar_internet', 'Busca información pública actual en Internet. Solo existe cuando INTERNET está activo; la consulta sale de la laptop.', {
    consulta: str('Búsqueda concreta.'),
  }, ['consulta']),
  tool('leer_pagina', 'Lee el texto de una página pública. Requiere INTERNET activo.', {
    url: str('Dirección http o https pública.'),
  }, ['url']),

  tool('estado_pc', 'Consulta CPU, memoria, tiempo encendido y espacio libre de la laptop.'),
  tool('ventanas_abiertas', 'Lista los programas visibles que están abiertos, sin capturas ni Internet.'),
  tool('abrir_programa', 'Abre un programa o carpeta permitida de la laptop.', {
    programa: str('Programa o carpeta.', { enum: ['capcut', 'davinci', 'explorador', 'documentos', 'descargas', 'videos', 'chrome', 'edge', 'brave', 'bloc', 'calculadora', 'configuracion', 'administrador_tareas'] }),
  }, ['programa']),
  tool('control_multimedia', 'Controla audio o reproducción de la laptop. Úsalo únicamente cuando el usuario lo ordene.', {
    accion: str('Acción multimedia.', { enum: ['subir_volumen', 'bajar_volumen', 'silencio', 'reproducir_pausar', 'siguiente', 'anterior'] }),
  }, ['accion']),
  tool('pulsar_teclas', 'Pulsa una combinación segura, por ejemplo ctrl+s, alt+tab, win+d, escape o f5. Solo por orden explícita.', {
    teclas: str('Combinación de teclas.'),
  }, ['teclas']),
  tool('escribir_texto', 'Escribe texto en la aplicación enfocada. Solo por orden explícita del usuario.', {
    texto: str('Texto exacto que se debe escribir.'),
  }, ['texto']),
  tool('ver_pantalla', 'Toma una captura local para que el cerebro de visión lea la pantalla. No la envía a Internet.', {}),
  tool('ver_camara', 'Toma una imagen de la cámara con permiso visible del navegador para leer un objeto, texto o escena. No la envía a Internet.', {
    motivo: str('Qué necesita observar.'),
  }),
  tool('transcribir_audio', 'Escucha localmente la voz o diálogo de un archivo de audio permitido y lo convierte en texto. No identifica canciones.', {
    ubicacion: str('Carpeta base.', { enum: ['documentos', 'descargas', 'videos', 'notas', 'adjuntos'] }),
    ruta: str('Ruta relativa del audio.'),
  }, ['ubicacion', 'ruta']),
  tool('ver_imagen', 'Mira una imagen o captura guardada en la computadora (por ejemplo, una que el usuario adjuntó). No la sube a Internet.', {
    ubicacion: str('Carpeta base.', { enum: ['documentos', 'descargas', 'videos', 'notas', 'adjuntos', 'escritorio'] }),
    ruta: str('Ruta relativa de la imagen.'),
  }, ['ubicacion', 'ruta']),
  tool('analizar_video', 'Mira un video cuadro por cuadro en esta computadora: arma una hoja con 16 cuadros (cada medio segundo, o lo que pidas) y, la primera vez, transcribe lo que se dice. Para estudiar anuncios, reels o videos propios. No sube nada a Internet.', {
    ubicacion: str('Carpeta base.', { enum: ['documentos', 'descargas', 'videos', 'notas', 'adjuntos'] }),
    ruta: str('Ruta relativa del video.'),
    hoja: num('Qué hoja de 16 cuadros mirar (1 = el principio).'),
    cada: num('Cada cuántos segundos un cuadro (0.5 por defecto).'),
  }, ['ubicacion', 'ruta']),
  tool('accion_pc', 'Usa ratón o teclado sobre la pantalla. Requiere CONTROL PC y SUPERPODERES; solo por orden explícita.', {
    accion: str('Acción.', { enum: ['clic', 'mover', 'arrastrar', 'rueda', 'escribir', 'tecla'] }),
    x: num('Coordenada X.'), y: num('Coordenada Y.'), x2: num('Coordenada X final.'), y2: num('Coordenada Y final.'),
    boton: str('Botón.', { enum: ['left', 'right', 'middle'] }), veces: num('Número de clics.'), cantidad: num('Cantidad de rueda.'),
    texto: str('Texto exacto.'), teclas: str('Tecla o combinación.'),
  }, ['accion']),

  tool('leer_taller', 'Lee código o lista archivos dentro del taller local de programación.', { ruta: str('Ruta relativa dentro del taller.') }, ['ruta']),
  tool('escribir_taller', 'Crea o actualiza código dentro de jarvis/taller, guardando copia anterior. Requiere PROGRAMACIÓN y SUPERPODERES.', {
    ruta: str('Ruta relativa dentro del taller.'), contenido: str('Código completo.'),
  }, ['ruta', 'contenido']),
  tool('ejecutar_taller', 'Ejecuta un archivo Python o JavaScript dentro de jarvis/taller durante un máximo de 90 segundos. Requiere PROGRAMACIÓN y SUPERPODERES.', {
    ruta: str('Ruta relativa .py, .js o .mjs.'),
    argumentos: { type: 'array', items: { type: 'string' }, description: 'Argumentos opcionales.' },
  }, ['ruta']),

  tool('listar_archivos', 'Lista archivos de una carpeta permitida de la laptop.', {
    ubicacion: str('Carpeta base.', { enum: Object.keys(UBICACIONES) }),
    carpeta: str('Subcarpeta relativa opcional.'),
  }, ['ubicacion']),
  tool('buscar_archivos', 'Busca archivos por una parte de su nombre dentro de una carpeta permitida.', {
    ubicacion: str('Carpeta base.', { enum: Object.keys(UBICACIONES) }),
    nombre: str('Texto que debe aparecer en el nombre.'),
  }, ['ubicacion', 'nombre']),
  tool('leer_archivo', 'Lee un archivo de texto local permitido. No abre ejecutables ni archivos binarios.', {
    ubicacion: str('Carpeta base.', { enum: Object.keys(UBICACIONES) }),
    ruta: str('Ruta relativa del archivo.'),
  }, ['ubicacion', 'ruta']),
  tool('crear_nota', 'Crea o actualiza una nota dentro de Documentos/JARVIS/Notas.', {
    titulo: str('Título de la nota.'),
    contenido: str('Contenido de la nota.'),
  }, ['titulo', 'contenido']),

  tool('cambiar_voz', 'Cambia la voz con que hablas cuando el usuario lo pide («habla como argentino», «voz de mujer peruana», «voz tierna», «usa mi voz»). voz: lo que pidió con sus palabras, "lista" para ver cuáles hay o "ninguna" para volver a la de siempre.', {
    voz: { type: 'string', description: 'La voz que pidió, con sus palabras' },
  }),
  tool('abrir_estudio', 'Abre o cierra JARVIS Studio dentro de JARVIS: jarvis = el inicio; o una sección: redes, videos, estilos, imagenes, opciones.', {
    accion: str('Abrir o cerrar.', { enum: ['abrir', 'cerrar'] }),
    pestana: str('Sección.', { enum: ['jarvis', 'redes', 'videos', 'estilos', 'imagenes', 'opciones'] }),
  }),

  tool('cambiar_interfaz', 'Cambia de forma visible la interfaz de JARVIS.', {
    accion: str('Acción visual.', { enum: ['tema', 'reactor', 'efecto', 'limpiar', 'restaurar'] }),
    color: str('Color CSS hexadecimal opcional.'),
    fondo: str('Color de fondo CSS hexadecimal opcional.'),
    efecto: str('Efecto visual.', { enum: ['glitch', 'pulse', 'scan', 'shake', 'flash'] }),
    escala: num('Escala del reactor, de 0.2 a 3.'),
    intensidad: num('Intensidad del reactor, de 0 a 3.'),
  }, ['accion']),
  tool('mostrar_texto', 'Muestra texto extenso en una tarjeta dentro de JARVIS en vez de leerlo todo en voz alta.', {
    titulo: str('Título de la tarjeta.'),
    texto: str('Texto que se mostrará.'),
  }, ['titulo', 'texto']),
  tool('cambiar_cerebro', 'Cambia entre el cerebro local y Claude únicamente si el usuario lo pide.', {
    modo: str('Modo deseado.', { enum: ['local', 'claude'] }),
  }, ['modo']),
]

const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

function rutaPermitida(ubicacion, parte = '') {
  const base = UBICACIONES[ubicacion]
  if (!base) throw new Error('Ubicación no permitida.')
  const target = resolve(base, String(parte || '.'))
  const a = base.toLowerCase()
  const b = target.toLowerCase()
  if (b !== a && !b.startsWith(a + sep)) throw new Error('La ruta sale de la carpeta permitida.')
  return target
}

function listarRecursivo(base, needle, max = 50) {
  const out = []
  const walk = (dir, depth) => {
    if (depth > 4 || out.length >= max) return
    let entries = []
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      if (out.length >= max) break
      if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === '_tmp') continue
      const full = join(dir, e.name)
      if (norm(e.name).includes(needle)) out.push(relative(base, full) + (e.isDirectory() ? sep : ''))
      if (e.isDirectory()) walk(full, depth + 1)
    }
  }
  walk(base, 0)
  return out
}

function buscarCapCut() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'CapCut', 'Apps')
  if (!existsSync(root)) return join(root, 'CapCut.exe')
  for (const e of readdirSync(root, { withFileTypes: true })) {
    const p = e.isDirectory() ? join(root, e.name, 'CapCut.exe') : join(root, e.name)
    if (existsSync(p) && basename(p).toLowerCase() === 'capcut.exe') return p
  }
  return join(root, 'CapCut.exe')
}

const appCandidates = {
  capcut: () => [buscarCapCut()],
  davinci: () => ['C:\\Program Files\\Blackmagic Design\\DaVinci Resolve\\Resolve.exe'],
  explorador: () => ['explorer.exe'],
  documentos: () => ['explorer.exe', UBICACIONES.documentos],
  descargas: () => ['explorer.exe', UBICACIONES.descargas],
  videos: () => ['explorer.exe', UBICACIONES.videos],
  chrome: () => [[process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'], [process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe']].map((x) => join(...x.filter(Boolean))),
  edge: () => [[process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'], [process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe']].map((x) => join(...x.filter(Boolean))),
  brave: () => [join(process.env.LOCALAPPDATA ?? '', 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe')],
  bloc: () => ['notepad.exe'],
  calculadora: () => ['calc.exe'],
  configuracion: () => ['cmd.exe', '/c', 'start', '', 'ms-settings:'],
  administrador_tareas: () => ['taskmgr.exe'],
}

function abrirPrograma(nombre) {
  const make = appCandidates[nombre]
  if (!make) throw new Error('Programa no permitido.')
  const all = make()
  let exe = all[0], args = []
  if (['explorer', 'cmd.exe'].includes(basename(exe).toLowerCase()) || /\.exe$/i.test(exe) && !existsSync(exe)) {
    // Las herramientas incluidas con Windows se resuelven por PATH; para las
    // aplicaciones instaladas se elige el primer archivo existente.
    const installed = all.find((x) => /^(explorer|notepad|calc|taskmgr|cmd)\.exe$/i.test(x) || existsSync(x))
    if (installed) exe = installed
  }
  if (nombre === 'documentos') args = [UBICACIONES.documentos]
  else if (nombre === 'descargas') args = [UBICACIONES.descargas]
  else if (nombre === 'videos') args = [UBICACIONES.videos]
  else if (nombre === 'configuracion') { exe = 'cmd.exe'; args = ['/c', 'start', '', 'ms-settings:'] }
  if (!/^(explorer|notepad|calc|taskmgr|cmd)\.exe$/i.test(exe) && !existsSync(exe)) throw new Error(`${nombre} no está instalado.`)
  const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false })
  child.on('error', () => {})
  child.unref()
}

const studioPath = {
  resumen: '/api/resumen', proyectos: '/api/proyectos', tareas: '/api/tareas',
  ideas: '/api/ideas', calendario: '/api/calendario', publicaciones: '/api/publicaciones',
  cuentas: '/api/cuentas', avisos: '/api/avisos', analitica: '/api/analitica',
}

async function studio(path, body) {
  const r = await fetch(`http://127.0.0.1:8790${path}`, body === undefined ? {} : {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-studio': '1' }, body: JSON.stringify(body),
  })
  const text = await r.text()
  if (!r.ok) throw new Error(text.slice(0, 300))
  try { return JSON.parse(text) } catch { return text }
}

function resumir(valor, max = 7000) {
  const text = typeof valor === 'string' ? valor : JSON.stringify(valor, null, 1)
  return text.length > max ? `${text.slice(0, max)}\n…resultado recortado` : text
}

function estadoPc() {
  const total = totalmem(), libre = freemem()
  return `CPU: ${cpus().length} hilos (${cpus()[0]?.model ?? 'desconocido'}). Memoria: ${((total - libre) / 2 ** 30).toFixed(1)} de ${(total / 2 ** 30).toFixed(1)} GB usada. Encendida hace ${(uptime() / 3600).toFixed(1)} horas.`
}

const multimedia = {
  subir_volumen: 'volumeup', bajar_volumen: 'volumedown', silencio: 'mute',
  reproducir_pausar: 'playpause', siguiente: 'nexttrack', anterior: 'prevtrack',
}

const KEYS = /^(?:(?:ctrl|control|shift|alt|win|windows)\+)*(?:[a-z0-9]|f(?:[1-9]|1[0-2])|enter|tab|esc|escape|backspace|delete|supr|space|up|down|left|right|home|end|pageup|pagedown)$/i

export const PRIVACIDAD = 'El cerebro, la transcripción, la voz y la memoria funcionan dentro de esta laptop. El interruptor INTERNET controla si JARVIS puede hacer conexiones externas; apagado, bloquea Claude, búsquedas, páginas y proveedores externos del puente. Al activarlo, una búsqueda, producción o publicación puede enviar los datos necesarios para esa orden.'

export const CAPACIDADES = 'En modo local puedo conversar y aprender con memoria; programar en un taller protegido; leer archivos y pantalla; usar el PC con permiso; investigar en Internet solo si se activa; planear y dirigir edición de video; trabajar ventas; y estudiar trading con análisis o simulación. Internet, control del PC, publicaciones y superpoderes tienen interruptores visibles.'

export async function runLocalTool(name, args, ctx) {
  switch (name) {
    case 'recordar': return ctx.mem.recordar(args.texto, args.tipo || 'dato') ? 'Guardado en la memoria local.' : 'No había nada que guardar.'
    case 'buscar_recuerdos': { const rows = ctx.mem.buscar(args.consulta ?? '', 10); return rows.length ? rows.map((r) => `${r.tipo}: ${r.texto}`).join('\n') : 'No encontré recuerdos sobre eso.' }
    case 'estado_memoria': { const c = ctx.mem.contar(); return `Memoria local: ${c.recuerdos} recuerdos y ${c.mensajes} mensajes conservados.` }
    case 'privacidad_local': return PRIVACIDAD
    case 'estado_permisos': return resumenPermisos()
    case 'buscar_internet': {
      exigirPermiso('internet', 'INTERNET')
      const rows = await buscarInternet(String(args.consulta ?? '').slice(0, 300), 6)
      return rows.map((x, i) => `${i + 1}. ${x.titulo}\n${x.url}\n${x.resumen}`).join('\n\n')
    }
    case 'leer_pagina': exigirPermiso('internet', 'INTERNET'); return await leerPagina(args.url)
    case 'estado_pc': return estadoPc()
    case 'ventanas_abiertas': return await ctx.ventanas()
    case 'abrir_programa': exigirPermiso('control_pc', 'CONTROL PC', { requiereSuperpoderes: true }); abrirPrograma(args.programa); return `Abriendo ${args.programa}.`
    case 'control_multimedia': exigirPermiso('control_pc', 'CONTROL PC', { requiereSuperpoderes: true }); await pc.key(multimedia[args.accion] ?? 'playpause'); return 'Control multimedia aplicado.'
    case 'pulsar_teclas': exigirPermiso('control_pc', 'CONTROL PC', { requiereSuperpoderes: true }); if (!KEYS.test(String(args.teclas ?? ''))) throw new Error('Combinación de teclas no permitida.'); await pc.key(args.teclas); return `Teclas ${args.teclas} pulsadas.`
    case 'escribir_texto': exigirPermiso('control_pc', 'CONTROL PC', { requiereSuperpoderes: true }); await pc.type(String(args.texto ?? '').slice(0, 4000)); return 'Texto escrito.'
    case 'ver_pantalla': {
      exigirPermiso('multimodal', 'OJOS Y AUDIOVISUAL')
      let detalle = ''
      if (ctx.capture) {
        try {
          const toma = await ctx.capture({ mode: 'look', source: 'screen', reason: 'leyendo la pantalla', seconds: 3, when: 'now' })
          if (toma?.data) return { imagen: toma.data, mimeType: toma.mimeType || 'image/jpeg', texto: 'Captura de la pantalla compartida.' }
          detalle = toma?.error || ''
        } catch (err) { detalle = String(err?.message ?? err) }
      }
      try {
        const toma = await pantalla()
        return { imagen: toma.data, mimeType: 'image/jpeg', texto: `Captura local ${toma.w}x${toma.h}.` }
      } catch (err) {
        throw new Error(`${detalle || 'La pantalla no está compartida.'} Captura directa: ${err?.message ?? err}. Abra PERMISOS y pulse COMPARTIR PANTALLA.`)
      }
    }
    case 'ver_camara': {
      exigirPermiso('multimodal', 'OJOS Y AUDIOVISUAL')
      const toma = await ctx.capture({ mode: 'look', reason: String(args.motivo || 'observar'), seconds: 3, when: 'now' })
      if (toma.error || !toma.data) throw new Error(toma.error || 'La cámara no entregó una imagen.')
      return { imagen: toma.data, mimeType: toma.mimeType || 'image/jpeg', texto: 'Imagen local de la cámara.' }
    }
    case 'transcribir_audio': {
      exigirPermiso('multimodal', 'OJOS Y AUDIOVISUAL')
      const target = rutaPermitida(args.ubicacion, args.ruta)
      const ext = extname(target).toLowerCase()
      if (!AUDIO.has(ext)) throw new Error('Ese formato de audio no está permitido.')
      if (statSync(target).size > 50_000_000) throw new Error('El audio supera 50 MB; divídalo en partes.')
      const texto = await transcribir(readFileSync(target), ext.slice(1))
      return texto ? `Transcripción local:\n${texto}` : 'No detecté voz comprensible en ese audio.'
    }
    case 'ver_imagen': {
      exigirPermiso('multimodal', 'OJOS Y AUDIOVISUAL')
      const target = rutaPermitida(args.ubicacion, args.ruta)
      const ext = extname(target).toLowerCase()
      const tipos = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' }
      if (!tipos[ext]) throw new Error('Ese formato de imagen no está permitido (png, jpg, webp o gif).')
      if (statSync(target).size > 20_000_000) throw new Error('La imagen supera 20 MB.')
      return { imagen: readFileSync(target).toString('base64'), mimeType: tipos[ext], texto: `La imagen ${basename(target)}.` }
    }
    case 'analizar_video': {
      exigirPermiso('multimodal', 'OJOS Y AUDIOVISUAL')
      const target = rutaPermitida(args.ubicacion, args.ruta)
      if (!VIDEO.has(extname(target).toLowerCase())) throw new Error('Ese formato de video no está permitido.')
      return await hojaDeCuadros(target, Number(args.hoja) || 1, Number(args.cada) || 0.5)
    }
    case 'accion_pc': {
      exigirPermiso('control_pc', 'CONTROL PC', { requiereSuperpoderes: true })
      const hecho = await accionPC(args.accion, args)
      // Después de cada acción mira cómo quedó la pantalla: así sabe si funcionó y tú lo ves en «Lo que veo».
      try {
        await new Promise((r) => setTimeout(r, 450))
        const toma = await pantalla()
        return { imagen: toma.data, mimeType: 'image/jpeg', texto: `${hecho} Así quedó la pantalla (${toma.w}x${toma.h}).` }
      } catch { return hecho }
    }
    case 'leer_taller': exigirPermiso('programacion', 'PROGRAMACIÓN'); return leerTaller(args.ruta)
    case 'escribir_taller': exigirPermiso('programacion', 'PROGRAMACIÓN', { requiereSuperpoderes: true }); return escribirTaller(args.ruta, args.contenido)
    case 'ejecutar_taller': exigirPermiso('programacion', 'PROGRAMACIÓN', { requiereSuperpoderes: true }); return await ejecutarTaller(args.ruta, args.argumentos ?? [])
    case 'listar_archivos': {
      const target = rutaPermitida(args.ubicacion, args.carpeta)
      const items = readdirSync(target, { withFileTypes: true }).slice(0, 100).map((e) => `${e.isDirectory() ? '[carpeta]' : '[archivo]'} ${e.name}`)
      return items.length ? items.join('\n') : 'La carpeta está vacía.'
    }
    case 'buscar_archivos': { const base = rutaPermitida(args.ubicacion); const rows = listarRecursivo(base, norm(args.nombre)); return rows.length ? rows.join('\n') : 'No encontré archivos con ese nombre.' }
    case 'leer_archivo': {
      const target = rutaPermitida(args.ubicacion, args.ruta)
      if (!TEXTO.has(extname(target).toLowerCase())) throw new Error('Ese tipo de archivo no se lee como texto.')
      if (statSync(target).size > 2_000_000) throw new Error('El archivo es demasiado grande para leerlo completo.')
      return readFileSync(target, 'utf8').slice(0, 20_000)
    }
    case 'crear_nota': {
      const titulo = String(args.titulo ?? 'nota').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 80) || 'nota'
      const file = join(NOTAS, `${titulo}.md`)
      writeFileSync(file, `# ${titulo}\n\n${String(args.contenido ?? '').trim()}\n`, 'utf8')
      return `Nota guardada como ${basename(file)} dentro de Documentos/JARVIS/Notas.`
    }
    case 'cambiar_voz': {
      const { buscarVoz, guardarConfig, todas } = await import('./voces.mjs')
      const pedido = String(args.voz || '').trim()
      if (/^lista$/i.test(pedido)) return todas().map((v) => `${v.nombre} (${v.pais})`).join('; ')
      if (/^(?:la )?(?:ninguna|normal|de siempre|siempre|original)$/i.test(pedido)) { guardarConfig({ voz: null }); return 'Volví a la voz de siempre.' }
      const v = buscarVoz(pedido)
      if (!v) return 'No encontré esa voz. Pide "lista" para ver cuáles hay, o clónala en Opciones → Asistente → Voz de JARVIS.'
      guardarConfig({ voz: v.id })
      return `Listo: desde la próxima frase hablo con ${v.nombre} (${v.pais}).`
    }
    case 'abrir_estudio': ctx.sendUi('studio', { action: args.accion === 'cerrar' ? 'close' : 'open', tab: args.pestana || 'jarvis' }); return 'JARVIS Studio actualizado en pantalla.'
    case 'cambiar_interfaz': {
      if (args.accion === 'restaurar') ctx.sendUi('reset', {})
      else if (args.accion === 'limpiar') ctx.sendUi('screen', { what: 'all' })
      else if (args.accion === 'efecto') ctx.sendUi('effect', { kind: args.efecto || 'pulse' })
      else if (args.accion === 'tema') ctx.sendUi('patch', { ...(args.color ? { accent: args.color } : {}), ...(args.fondo ? { background: args.fondo } : {}) })
      else if (args.accion === 'reactor') ctx.sendUi('patch', { reactor: { ...(args.color ? { color: args.color } : {}), ...(Number.isFinite(args.escala) ? { scale: Math.max(.2, Math.min(3, args.escala)) } : {}), ...(Number.isFinite(args.intensidad) ? { intensity: Math.max(0, Math.min(3, args.intensidad)) } : {}) } })
      return 'Interfaz actualizada.'
    }
    case 'mostrar_texto': ctx.sendBlade({ id: `local-${Date.now()}`, title: String(args.titulo || 'JARVIS').slice(0, 80), kind: 'markup', html: `<article><p>${esc(args.texto).replace(/\n/g, '<br>')}</p></article>`, size: 'tall', hold: 'sticky' }); return 'Contenido mostrado en pantalla.'
    case 'cambiar_cerebro': if (args.modo === 'claude') exigirPermiso('internet', 'INTERNET'); ctx.setModo(args.modo); return args.modo === 'local' ? 'Ya estoy usando mi cerebro local.' : 'Cambio a Claude preparado.'
    default: throw new Error(`Herramienta local desconocida: ${name}`)
  }
}

export async function resolverIntencionLocal(texto, ctx) {
  const t = norm(texto).replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (/\b(que puedes hacer|cuales son tus (?:funciones|habilidades)|capacidades)\b/.test(t)) return CAPACIDADES
  // «cambia tu voz a una argentina», «habla con voz de mujer peruana»: sin pasar por el cerebro.
  const voz = t.match(/\b(?:cambia|pon|usa|ponte)\b.*\bvoz\b(?: (?:a|de|por))? (.+)$|\bhabla (?:como|con voz de|con acento) (.+)$/)
  if (voz) return runLocalTool('cambiar_voz', { voz: voz[1] || voz[2] }, ctx)
  if (/\b(?:estado|cuales|muestra|dime|como estan).*\b(?:permisos|interruptores)\b/.test(t)) return resumenPermisos()
  if (/\b(?:trading|operar|comprar|vender).*\b(?:real|dinero real|cuenta real)\b|\boperaciones? reales?\b/.test(t)) return 'No ejecuto trading con dinero real. Puedo enseñar, analizar, hacer backtesting y simulaciones; ese límite no se elimina con Superpoderes.'
  if (/\b(?:activa|enciende|habilita) (?:el )?internet\b/.test(t)) { setPermisos({ internet: true }); return 'Internet activado para JARVIS. El cerebro sigue siendo local hasta que usted elija Claude.' }
  if (/\b(?:desactiva|apaga|bloquea) (?:el )?internet\b/.test(t)) { setPermisos({ internet: false }); ctx.setModo('local'); return 'Internet desactivado. JARVIS queda aislado en modo local.' }
  if (/\b(?:activa|enciende|habilita) (?:los )?superpoderes\b/.test(t)) { setPermisos({ superpoderes: true }); return 'Superpoderes activados. Cada capacidad sensible conserva además su propio interruptor.' }
  if (/\b(?:desactiva|apaga|bloquea) (?:los )?superpoderes\b/.test(t)) { setPermisos({ superpoderes: false }); return 'Superpoderes desactivados; el control del PC y las publicaciones también quedaron apagados.' }
  if (/\b(que prefiero|cual es mi preferencia|recuerdas? mi preferencia)\b/.test(t)) {
    const rows = ctx.mem.buscar(texto, 5)
    if (!rows.length) rows.push(...ctx.mem.recientes(20).filter((r) => r.tipo === 'preferencia').slice(0, 5))
    if (rows.length) return `Usted prefiere: ${rows.map((r) => r.texto).join(' ')}`
  }
  if (/\bquiero que jarvis\b.*\bno envie\b.*\b(?:conversaciones|datos)\b.*\bfuera\b/.test(t)) {
    return `He guardado esa preferencia. ${PRIVACIDAD}`
  }
  if (/\b(privacidad|envias? datos|sale de (?:mi|la) laptop|sin internet|datos fuera)\b/.test(t)) return PRIVACIDAD
  if (/\b(que hora es|dime la hora|hora actual)\b/.test(t)) return `Son las ${new Date().toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: 'numeric', minute: '2-digit' })}.`.replace(/\.\.$/, '.')
  if (/\b(que fecha es|que dia es|fecha de hoy)\b/.test(t)) return `Hoy es ${new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.`
  if (/\b(estado|como esta) (?:de )?(?:la )?(?:laptop|pc|computadora|equipo)\b/.test(t)) return estadoPc()
  if (/\b(cuantos? recuerdos|estado de (?:la )?memoria|memoria (?:local|guardada))\b/.test(t)) {
    const c = ctx.mem.contar()
    return `Memoria local: ${c.recuerdos} recuerdos, ${c.mensajes} mensajes y ${c.habilidades} habilidades utilizadas.`
  }
  if (/\b(?:que|cuales|lista|muestra|dime).*\b(?:programas|ventanas) (?:abiertos|abiertas)\b/.test(t)) return await ctx.ventanas()

  if (/\b(?:lista|listar|muestra|mostrar|enseña|dime).*\b(?:archivos|carpetas|notas)\b/.test(t)) {
    const ubicacion = /\bdescargas\b/.test(t) ? 'descargas'
      : /\bescritorio\b/.test(t) ? 'escritorio'
        : /\bvideos\b/.test(t) ? 'videos'
          : /\bjarvis\b/.test(t) && !/\bnotas\b/.test(t) ? 'jarvis'
            : /\bdocumentos\b/.test(t) ? 'documentos' : 'notas'
    const numero = /\b(\d{1,2})\b/.exec(t)?.[1]
    const palabras = { uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 }
    const palabra = Object.keys(palabras).find((x) => new RegExp(`\\b${x}\\b`).test(t))
    const limite = Math.max(1, Math.min(30, Number(numero || palabras[palabra] || 10)))
    try {
      const raw = await runLocalTool('listar_archivos', { ubicacion }, ctx)
      ctx.mem.registrarHerramienta('listar_archivos', true)
      if (raw === 'La carpeta está vacía.') return `La carpeta de ${ubicacion} está vacía.`
      const nombres = raw.split('\n').slice(0, limite).map((x) => x.replace(/^\[(?:archivo|carpeta)\]\s*/, ''))
      return `En ${ubicacion} encontré: ${nombres.join(', ')}.`
    } catch (err) {
      ctx.mem.registrarHerramienta('listar_archivos', false, err?.message ?? err)
      return `No pude listar ${ubicacion}: ${err?.message ?? err}`
    }
  }

  const abrir = /\b(?:abre|abrir|inicia|ejecuta)\s+(?:el |la )?(capcut|davinci|explorador|documentos|descargas|videos|chrome|edge|brave|bloc|calculadora|configuracion|administrador de tareas)\b/.exec(t)
  if (abrir) {
    exigirPermiso('control_pc', 'CONTROL PC', { requiereSuperpoderes: true })
    const mapa = { 'administrador de tareas': 'administrador_tareas' }
    const app = mapa[abrir[1]] ?? abrir[1]
    abrirPrograma(app)
    return `Abriendo ${abrir[1]}.`
  }
  if (/\b(?:abre|muestra)\s+(?:el )?(?:video )?studio\b/.test(t)) { ctx.sendUi('studio', { action: 'open', tab: 'panel' }); return 'Video Studio abierto.' }
  if (/\b(?:cierra|oculta)\s+(?:el )?(?:video )?studio\b/.test(t)) { ctx.sendUi('studio', { action: 'close', tab: 'panel' }); return 'Video Studio cerrado.' }
  if (/\b(sube|aumenta) (?:el )?volumen\b/.test(t)) { exigirPermiso('control_pc', 'CONTROL PC', { requiereSuperpoderes: true }); await pc.key('volumeup'); return 'Volumen aumentado.' }
  if (/\b(baja|reduce) (?:el )?volumen\b/.test(t)) { exigirPermiso('control_pc', 'CONTROL PC', { requiereSuperpoderes: true }); await pc.key('volumedown'); return 'Volumen reducido.' }
  if (/\b(silencia|mutea|quita (?:el )?sonido)\b/.test(t)) { exigirPermiso('control_pc', 'CONTROL PC', { requiereSuperpoderes: true }); await pc.key('mute'); return 'Sonido silenciado.' }
  if (/\b(pausa|continua|reanuda) (?:la )?(?:musica|reproduccion|video)\b/.test(t)) { exigirPermiso('control_pc', 'CONTROL PC', { requiereSuperpoderes: true }); await pc.key('playpause'); return 'Reproducción actualizada.' }
  return null
}
