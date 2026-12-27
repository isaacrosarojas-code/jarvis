import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, extname, isAbsolute, join, resolve, sep } from 'node:path'
import { enlaceDeVideo, VIDEO_REFERENCIA, type FichaReferencia, type Referencia, type VistaReferencias } from '../shared/referencias.ts'
import { guardar } from './disco.ts'
import { servir } from './etapas.ts'
import { cuerpo, json } from './http.ts'

/**
 * Los videos de referencia: el usuario sube uno que le gusta o pega su enlace, JARVIS lo estudia (la skill
 * `como-tu-referencia`, `scripts/estudiar.py`: cortes, cámara, letras, color, voz y música) y queda guardado para editar
 * los suyos con ese estilo las veces que quiera. Cada uno vive en `data/referencias/<id>/`, con su `referencia.json`.
 *
 * Se estudian de uno en uno y con prioridad baja, que la computadora siga respondiendo. No usa ninguna IA ni gasta nada:
 * lo que solo se ve (qué letra es, cómo cuenta) lo mira el agente al hacer el primer video y se queda en la ficha.
 */

/** Lo que se sirve de cada una: nada más de su carpeta sale por la red. */
const IMAGENES: Record<string, string> = { portada: 'portada.jpg', hoja: 'hoja.jpg', gancho: 'gancho.jpg', letra: 'letra.jpg', pasos: 'pasos.jpg', video: 'video.mp4' }
const TOPE = 20 * 60_000

export interface OpcionesReferencias {
  dir: string
  /** La carpeta de las skills. */
  skills: string
  /** De dónde se aceptan archivos: donde la interfaz deja lo que sube. */
  adjuntos: string
  /** Corre el estudio; las pruebas ponen otro. Llama a `paso` con cada línea y termina con el error, si falló. */
  estudiar?(origen: string, carpeta: string, nombre: string, paso: (t: string) => void): Promise<string | undefined>
}

export function referencias(o: OpcionesReferencias) {
  const carpetaDe = (id: string) => join(o.dir, id)
  const leer = (id: string): Referencia | undefined => {
    try {
      return JSON.parse(readFileSync(join(carpetaDe(id), 'referencia.json'), 'utf8')) as Referencia
    } catch {
      return undefined
    }
  }
  const escribir = (r: Referencia) => {
    mkdirSync(carpetaDe(r.id), { recursive: true })
    const { ficha: _f, ...guarda } = r
    guardar(join(carpetaDe(r.id), 'referencia.json'), JSON.stringify(guarda, null, 2) + '\n')
  }

  /** Lo que se enseña de `ficha.json`; se lee cada vez, que el agente le añade lo que mira. */
  function fichaDe(id: string): FichaReferencia | undefined {
    try {
      const f = JSON.parse(readFileSync(join(carpetaDe(id), 'ficha.json'), 'utf8').replace(/^\uFEFF/, ''))
      return {
        dice: String(f.dice ?? ''), duracion: f.duracion, vertical: f.alto > f.ancho, cortes: f.ritmo.cortes, cada: f.ritmo.cada ?? f.ritmo.media, paleta: f.color.paleta ?? [],
        letras: !!f.letras, ...(existsSync(join(carpetaDe(id), 'pasos.jpg')) ? { pasos: true } : {}), ...(f.musica?.seguro ? { bpm: f.musica.bpm } : {}), ...(f.voz?.hay ? { habla: f.voz.palabras_por_minuto, gancho: f.voz.gancho } : {}), ...(f.mirada?.formato ? { formato: String(f.mirada.formato) } : {})
      }
    } catch {
      return undefined
    }
  }

  function lista(): Referencia[] {
    let ids: string[] = []
    try {
      ids = readdirSync(o.dir).filter((x) => /^[\w-]+$/.test(x))
    } catch {
      // Aún no hay ninguna.
    }
    return ids.map(leer).filter((r): r is Referencia => !!r).map((r) => (r.estado === 'lista' ? { ...r, ficha: fichaDe(r.id) } : r)).sort((a, b) => b.creado - a.creado)
  }

  const conPython = (origen: string, carpeta: string, nombre: string, paso: (t: string) => void) =>
    new Promise<string | undefined>((ok) => {
      const guion = join(o.skills, 'como-tu-referencia', 'scripts', 'estudiar.py')
      const p = spawn(process.platform === 'win32' ? 'python' : 'python3', ['-B', '-X', 'utf8', guion, origen, carpeta, ...(nombre ? ['--nombre', nombre] : [])], { cwd: carpeta, env: { ...process.env, JARVIS_SKILLS: o.skills }, windowsHide: true, timeout: TOPE })
      let ultimo = ''
      const leerLineas = (d: Buffer) => {
        for (const l of String(d).split(/\r?\n/)) {
          const t = l.trim()
          if (!t) continue
          ultimo = t
          if (/^[a-záéíóú].*…$/.test(t)) paso(t)
        }
      }
      p.stdout.on('data', leerLineas)
      p.stderr.on('data', leerLineas)
      p.on('error', () => ok('No está Python: instálalo en Opciones → Equipo → Herramientas de video.'))
      p.on('close', (c) => ok(c === 0 ? undefined : /No module named|ModuleNotFound/.test(ultimo) ? 'Falta una pieza de Python: instala «Paquetes de Python» en Opciones → Equipo → Herramientas de video.' : ultimo.replace(/^✗\s*/, '').slice(0, 300) || 'No se pudo estudiar ese video.'))
    })
  const estudiar = o.estudiar ?? conPython

  const fila: { id: string; origen: string }[] = []
  let corriendo = false
  async function vaciar() {
    if (corriendo) return
    corriendo = true
    try {
      for (let t = fila.shift(); t; t = fila.shift()) {
        const { id, origen } = t
        const error = await estudiar(origen, carpetaDe(id), leer(id)?.nombre ?? '', (paso) => {
          const r = leer(id)
          if (r) escribir({ ...r, paso })
        })
        const r = leer(id)
        // La quitaron mientras se estudiaba.
        if (!r) {
          rmSync(carpetaDe(id), { recursive: true, force: true })
          continue
        }
        const nombre = r.nombre || nombreDeFicha(id) || 'Mi referencia'
        escribir(error ? { ...r, nombre, estado: 'error', error, paso: undefined } : { ...r, nombre, estado: 'lista', error: undefined, paso: undefined, medido: Date.now() })
      }
    } finally {
      corriendo = false
    }
  }
  const nombreDeFicha = (id: string): string | undefined => {
    try {
      return (JSON.parse(readFileSync(join(carpetaDe(id), 'ficha.json'), 'utf8')) as { nombre?: string }).nombre
    } catch {
      return undefined
    }
  }

  /** Una nueva, de un archivo que se acaba de subir o de un enlace. */
  function agregar(d: { ruta?: string; enlace?: string; nombre?: string }): Referencia {
    const id = randomBytes(6).toString('hex')
    const nombre = String(d.nombre ?? '').trim().slice(0, 80)
    const enlace = d.enlace && enlaceDeVideo(d.enlace)
    if (enlace) {
      const ya = lista().find((r) => r.enlace === enlace && r.estado !== 'error')
      if (ya) return ya
      const r: Referencia = { id, nombre, estado: 'estudiando', enlace, creado: Date.now() }
      escribir(r)
      fila.push({ id, origen: enlace })
      void vaciar()
      return r
    }
    if (!d.ruta) throw new Error('Sube un video o pega su enlace.')
    const ruta = resolve(d.ruta)
    if (!isAbsolute(d.ruta) || !ruta.startsWith(resolve(o.adjuntos) + sep) || !existsSync(ruta) || !statSync(ruta).isFile()) throw new Error('No encuentro ese video: súbelo otra vez.')
    if (!VIDEO_REFERENCIA.test(ruta)) throw new Error('Eso no es un video. Sirven MP4, MOV, WEBM y MKV.')
    const r: Referencia = { id, nombre: nombre || basename(ruta, extname(ruta)).replace(/^\d{10,}-/, '').replace(/[_-]+/g, ' ').trim().slice(0, 80), estado: 'estudiando', creado: Date.now() }
    escribir(r)
    copyFileSync(ruta, join(carpetaDe(id), 'video.mp4'))
    fila.push({ id, origen: join(carpetaDe(id), 'video.mp4') })
    void vaciar()
    return r
  }

  /** Al arrancar: lo que se quedó a medias se estudia otra vez. */
  function retomar() {
    for (const r of lista().filter((x) => x.estado === 'estudiando')) {
      const video = join(carpetaDe(r.id), 'video.mp4')
      const origen = existsSync(video) ? video : r.enlace
      if (origen) fila.push({ id: r.id, origen })
      else escribir({ ...r, estado: 'error', error: 'Se cortó al subir: súbelo otra vez.' })
    }
    void vaciar()
  }

  const vista = (): VistaReferencias => ({ lista: lista() })

  /** Las rutas `/api/referencias…`. Devuelve si atendió la petición. */
  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    if (path !== '/api/referencias' && !path.startsWith('/api/referencias/')) return false
    try {
      if (req.method === 'GET') {
        if (path === '/api/referencias') return json(res, 200, vista())
        const m = /^\/api\/referencias\/([\w-]+)\/(\w+)$/.exec(path)
        const archivo = m && IMAGENES[m[2]]
        if (!m || !archivo || !leer(m[1])) return json(res, 404, { error: 'No existe' })
        return servir(req, res, join(carpetaDe(m[1]), archivo), 'max-age=60')
      }
      const d = await cuerpo<{ ruta?: string; enlace?: string; nombre?: string; id?: string }>(req)
      if (path === '/api/referencias') {
        const nueva = agregar(d).id
        return json(res, 200, { ...vista(), nueva })
      }
      const r = d.id && /^[\w-]+$/.test(d.id) ? leer(d.id) : undefined
      if (!r) return json(res, 404, { error: 'Esa referencia ya no está.' })
      if (path === '/api/referencias/nombre') {
        const nombre = String(d.nombre ?? '').trim().slice(0, 80)
        if (!nombre) return json(res, 400, { error: 'Escribe un nombre.' })
        escribir({ ...r, nombre })
        return json(res, 200, vista())
      }
      if (path === '/api/referencias/quitar') {
        const i = fila.findIndex((x) => x.id === r.id)
        if (i >= 0) fila.splice(i, 1)
        // Con el estudio en marcha, Windows no deja borrar el video abierto: se borra su registro y lo demás al terminar.
        rmSync(join(carpetaDe(r.id), 'referencia.json'), { force: true })
        try {
          rmSync(carpetaDe(r.id), { recursive: true, force: true })
        } catch {
          // Lo termina `vaciar`.
        }
        return json(res, 200, vista())
      }
      if (path === '/api/referencias/otra-vez') {
        const video = join(carpetaDe(r.id), 'video.mp4')
        const origen = existsSync(video) ? video : r.enlace
        if (!origen) return json(res, 400, { error: 'Súbela otra vez.' })
        escribir({ ...r, estado: 'estudiando', error: undefined })
        fila.push({ id: r.id, origen })
        void vaciar()
        return json(res, 200, vista())
      }
      if (path === '/api/referencias/carpeta') return json(res, 200, { carpeta: carpetaDe(r.id) })
    } catch (e) {
      return json(res, 400, { error: e instanceof Error ? e.message : String(e) })
    }
    return false
  }

  return { api, vista, agregar, retomar, carpetaDe, ocupado: () => (corriendo ? 'Se está estudiando un video de referencia. Espera a que termine.' : null) }
}
