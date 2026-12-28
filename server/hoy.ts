import { existsSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { VideoDeHoy, VistaHoy } from '../shared/hoy.ts'
import { agente, type Informe } from '../shared/oficina.ts'
import type { TurnoPiloto } from '../shared/piloto.ts'
import type { Pendiente } from '../shared/seguimiento.ts'
import type { Publicacion } from '../shared/types.ts'
import { servir } from './etapas.ts'
import { json } from './http.ts'
import type { AvanceVideo } from './oficina.ts'

/**
 * «Hoy»: lo que enseña el inicio de JARVIS Studio. Cada hora del ritmo de redes con su video: el que ya salió (con sus
 * vistas), el que espera su hora, el que se está haciendo o el que falta. No calcula nada nuevo ni usa ninguna IA: junta
 * la cola de redes, los turnos del piloto, los informes del equipo y los pendientes.
 */
export interface FuentesHoy {
  /** Las horas del ritmo, y si ese día (`AAAA-MM-DD`) toca publicar. */
  horas(): string[]
  toca(dia: string): boolean
  publicaciones(): Publicacion[]
  turnos(): TurnoPiloto[]
  avance(sesion: string): AvanceVideo | undefined
  piloto(): { encendido: boolean; tope: number; espera?: string }
  informes(): Informe[]
  pendientes(): Pendiente[]
  ias(): VistaHoy['ias']
  chats?(): VistaHoy['chats']
  /** El primer cuadro de un video, en pequeño. */
  cuadro(ruta: string): Promise<string>
  ahora?: () => number
}

const RED: Record<string, string> = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube' }
/** De qué va un turno, en una línea: lo que acabó contando, o lo que se le pidió. */
const titulo = (t: TurnoPiloto) => (t.usado?.tema || t.usado?.gancho || t.tema || 'Video').split('\n')[0].replace(/\*/g, '').slice(0, 90)
const minutos = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}
/** Un video cuenta para la hora del ritmo que le queda más cerca, si no se pasa de esto. */
const CERCA = 100

export function hoy(f: FuentesHoy) {
  const ahora = f.ahora ?? Date.now
  /** Las imágenes que la última vista enseñó: solo esas se sirven. */
  const imagenes = new Map<string, { ruta: string; video: boolean }>()
  const conImagen = (ruta: string | undefined, video: boolean): string | undefined => {
    if (!ruta || !existsSync(ruta)) return undefined
    const clave = Buffer.from(ruta).toString('base64url')
    imagenes.set(clave, { ruta, video })
    return `/api/hoy/imagen/${clave}?t=${Math.floor(statSync(ruta).mtimeMs)}`
  }
  const enVideo = (ruta: string): Pick<VideoDeHoy, 'imagenes' | 'video'> => {
    const imagen = conImagen(ruta, true)
    return imagen ? { imagenes: [imagen], video: imagen.replace('/imagen/', '/video/') } : {}
  }
  /** Quién está con un video a medias, por lo que ya hay en su carpeta. */
  const conQuien = (a?: AvanceVideo): NonNullable<VideoDeHoy['quien']> => {
    if (!a?.escenas) return { id: 'guiones', dice: a?.guion ? 'está armando las escenas' : 'está escribiendo el guion' }
    if (a.cuadros.length < a.escenas) return { id: 'imagenes', dice: `está dibujando la escena ${a.cuadros.length + 1} de ${a.escenas}` }
    if (a.clips < a.escenas) return { id: 'video', dice: `está animando ${a.escenas - a.clips === 1 ? 'el último clip' : `el clip ${a.clips + 1} de ${a.escenas}`}` }
    return { id: 'edita', dice: 'está uniendo los clips' }
  }

  function aMedias(t: TurnoPiloto, hora: string): VideoDeHoy {
    const a = f.avance(t.sesion)
    const avance = !a?.escenas ? undefined : a.cuadros.length < a.escenas ? { que: 'escenas dibujadas', van: a.cuadros.length, de: a.escenas } : { que: 'clips', van: a.clips, de: a.escenas }
    return { hora, estado: 'haciendo', tema: (t.usado?.tema || t.tema).replace(/\*/g, ''), abre: `#/s/${t.sesion}`, quien: conQuien(a), imagenes: (a?.cuadros ?? []).flatMap((c) => conImagen(c, false) ?? []), ...(avance ? { avance } : {}) }
  }

  function delDia(dia: string, haciendo: TurnoPiloto[]): VideoDeHoy[] {
    const deHoy = dia === new Date(ahora()).toLocaleDateString('sv')
    const min = deHoy ? minutos(new Date(ahora()).toTimeString().slice(0, 5)) : -1
    const turnos = f.turnos()
    // Cada video, una vez, con todas sus redes.
    const suyas = new Map<string, Publicacion[]>()
    for (const p of f.publicaciones()) if (p.cuando?.startsWith(dia) && !['error', 'descartado'].includes(p.estado)) suyas.set(p.ruta, [...(suyas.get(p.ruta) ?? []), p])
    const puestas = [...suyas].map(([ruta, ps]) => ({ ruta, ps, hora: ps.map((p) => p.cuando!.slice(11, 16)).sort()[0] })).sort((a, b) => a.hora.localeCompare(b.hora))
    // Con el piloto apagado no hay horas que cumplir: solo cuenta lo que ya está puesto o haciéndose.
    const horas = f.piloto().encendido && f.toca(dia) ? f.horas() : []
    const libres = new Set(horas)
    const salida: VideoDeHoy[] = puestas.map(({ ruta, ps, hora }) => {
      const cerca = [...libres].filter((h) => Math.abs(minutos(h) - minutos(hora)) <= CERCA).sort((a, b) => Math.abs(minutos(a) - minutos(hora)) - Math.abs(minutos(b) - minutos(hora)))[0]
      if (cerca) libres.delete(cerca)
      const t = turnos.find((x) => x.ruta === ruta)
      const salio = ps.some((p) => p.estado === 'publicado') || !!t?.metricas || (deHoy && minutos(hora) <= min && ps.some((p) => p.estado === 'programado'))
      return {
        hora, estado: salio ? 'publicado' : 'en_cola', tema: t ? titulo(t) : (ps[0].texto || 'Video').split('\n')[0].slice(0, 90),
        abre: t ? `#/s/${t.sesion}` : '#/mis-videos', ...enVideo(ruta), redes: [...new Set(ps.map((p) => RED[p.red] ?? p.red))], ...(t?.metricas ? { vistas: t.metricas.vistas } : {})
      }
    })
    for (const hora of [...libres].sort()) {
      const pasada = minutos(hora) <= min
      const t = pasada ? undefined : haciendo.shift()
      if (!t) {
        salida.push({ hora, estado: pasada ? 'no_salio' : 'por_hacer' })
        continue
      }
      salida.push(aMedias(t, hora))
    }
    // Lo que se hace a mano, sin hora: va al final, en su día.
    if (deHoy && !horas.length) for (const t of haciendo.splice(0)) salida.push(aMedias(t, 'Ahora'))
    return salida.sort((a, b) => a.hora.localeCompare(b.hora))
  }

  function semana(): VistaHoy['semana'] {
    const t = ahora()
    const dias = Array.from({ length: 7 }, (_, i) => new Date(new Date(t).setHours(12, 0, 0, 0) - (6 - i) * 86_400_000).toLocaleDateString('sv'))
    const suyos = f.turnos().filter((x) => x.metricas && dias.includes(new Date(x.metricas.publicado ?? `${x.fecha}T12:00`).toLocaleDateString('sv')))
    if (!suyos.length) return undefined
    const mejor = suyos.reduce((a, b) => (b.metricas!.vistas > a.metricas!.vistas ? b : a))
    return {
      videos: suyos.length, vistas: suyos.reduce((n, x) => n + x.metricas!.vistas, 0),
      dias: dias.map((dia) => ({ dia, vistas: suyos.filter((x) => new Date(x.metricas!.publicado ?? `${x.fecha}T12:00`).toLocaleDateString('sv') === dia).reduce((n, x) => n + x.metricas!.vistas, 0) })),
      ...(mejor.metricas!.vistas ? { mejor: { tema: titulo(mejor), vistas: mejor.metricas!.vistas, abre: `#/s/${mejor.sesion}` } } : {})
    }
  }

  function vista(): VistaHoy {
    // Una vista más vieja aún puede pedir las suyas: se olvidan solo cuando son muchas.
    if (imagenes.size > 200) imagenes.clear()
    const t = ahora()
    const dia = new Date(t).toLocaleDateString('sv')
    const manana = new Date(new Date(t).setHours(24, 0, 0, 0)).toLocaleDateString('sv')
    const haciendo = f.turnos().filter((x) => x.estado === 'haciendo').sort((a, b) => a.fecha.localeCompare(b.fecha) || a.creado - b.creado)
    const p = f.piloto()
    const deHoy = delDia(dia, haciendo.filter((x) => x.fecha <= dia))
    const usados = new Set(deHoy.map((x) => x.abre))
    const deManana = delDia(manana, haciendo.filter((x) => !usados.has(`#/s/${x.sesion}`)))
    return {
      t, hoy: deHoy, manana: deManana, piloto: p.encendido, ...(p.encendido && p.espera && !haciendo.length ? { espera: p.espera } : {}),
      semana: semana(),
      pide: f.informes().filter((i) => i.pide).map((i) => ({ quien: agente(i.agente).nombre, ...(i.pide!.tipo === 'guion' ? { texto: `Tiene listo un guion: ${i.pide!.titulo}`, boton: 'Leer y aprobar', ruta: '#/equipo/guiones' } : { texto: i.pide!.texto, boton: i.pide!.boton, ruta: i.pide!.ruta }) })),
      pendientes: f.pendientes().filter((x) => !x.hecho && x.cuando !== undefined && new Date(x.cuando).toLocaleDateString('sv') <= dia).sort((a, b) => a.cuando! - b.cuando!).slice(0, 5).map((x) => ({ texto: x.texto, hora: new Date(x.cuando!).toTimeString().slice(0, 5) })),
      ias: f.ias(),
      ...(f.chats ? { chats: f.chats() } : {})
    }
  }

  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    if (path !== '/api/hoy' && !path.startsWith('/api/hoy/')) return false
    if (req.method !== 'GET') return false
    if (path === '/api/hoy') return json(res, 200, vista())
    const [, que, clave] = /^\/api\/hoy\/(imagen|video)\/([\w-]+)$/.exec(path) ?? []
    const i = clave ? imagenes.get(clave) : undefined
    if (!i || (que === 'video' && !i.video)) return json(res, 404, { error: 'No está esa imagen.' })
    if (que === 'video') return servir(req, res, i.ruta, 'max-age=300')
    return servir(req, res, i.video ? await f.cuadro(i.ruta).catch(() => '') : i.ruta, 'max-age=300')
  }
  return { api, vista }
}
