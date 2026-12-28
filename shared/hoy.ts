/**
 * «Hoy», el inicio de JARVIS Studio (`server/hoy.ts`, `web/src/Hoy.tsx`): los videos del día a sus horas, lo
 * que hace falta de ti y con qué IAs cuenta.
 */
import type { IdAgente } from './oficina.ts'

export type EstadoHoy = 'publicado' | 'en_cola' | 'haciendo' | 'por_hacer' | 'no_salio'

export interface VideoDeHoy {
  /** `HH:MM`. */
  hora: string
  estado: EstadoHoy
  tema?: string
  /** El hash de JARVIS Studio que lo abre. */
  abre?: string
  /** Sus imágenes: el primer cuadro del video, o las escenas que ya están dibujadas mientras se hace. */
  imagenes?: string[]
  /** El video, para verlo en su portada sin abrirlo. */
  video?: string
  /** Quién del equipo está con él y qué hace. */
  quien?: { id: IdAgente; dice: string }
  vistas?: number
  redes?: string[]
  /** Mientras se hace: por dónde va. */
  avance?: { que: string; van: number; de: number }
}

export interface VistaHoy {
  t: number
  /** Los videos de hoy y los de mañana, a las horas de su ritmo. */
  hoy: VideoDeHoy[]
  manana: VideoDeHoy[]
  /** Con el piloto encendido, JARVIS los hace solo. */
  piloto: boolean
  /** Por qué ahora no empieza el siguiente, si espera algo. */
  espera?: string
  /** Lo que se vio en los últimos siete días, de los videos del piloto que ya tienen métricas. */
  semana?: { videos: number; vistas: number; dias: { dia: string; vistas: number }[]; mejor?: { tema: string; vistas: number; abre: string } }
  /** Lo que necesita de ti, de lo que dice el equipo. */
  pide: { quien: string; texto: string; boton: string; ruta: string }[]
  /** Lo que toca hoy de Seguimiento. */
  pendientes: { texto: string; hora?: string }[]
  /** Las IAs y para qué se usan. `mal`: por qué no puede ahora. */
  ias: { nombre: string; para: string; mal?: string }[]
  /** Los últimos chats, con su nombre como se lee en la barra. Los enseña la pantalla del asistente. */
  chats?: { nombre: string; abre: string; trabaja: boolean }[]
}

/** El video que sale antes, de los que faltan: el de hoy y, si hoy ya no sale nada, el primero de mañana. */
export function siguienteDe(v: Pick<VistaHoy, 'hoy' | 'manana'>): { video: VideoDeHoy; manana: boolean } | undefined {
  const falta = (x: VideoDeHoy) => x.estado === 'en_cola' || x.estado === 'haciendo' || x.estado === 'por_hacer'
  const deHoy = v.hoy.find(falta)
  const video = deHoy ?? v.manana.find(falta)
  return video && { video, manana: !deHoy }
}

/** Hoy ya no sale nada más y mañana sí: la pantalla enseña en grande los de mañana. */
export const yaTermino = (v: Pick<VistaHoy, 'hoy' | 'manana'>): boolean => v.manana.length > 0 && v.hoy.every((x) => x.estado === 'publicado' || x.estado === 'no_salio')

/** El titular: cuántos van, dicho como lo diría una persona. */
export function titularDeHoy(v: Pick<VistaHoy, 'hoy' | 'manana' | 'piloto'>): string {
  const n = v.hoy.length
  const letra = (x: number) => ['Ningún', 'Un', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis'][x] ?? String(x)
  const van = v.hoy.filter((x) => x.estado === 'publicado').length
  const faltan = v.hoy.filter((x) => x.estado === 'en_cola' || x.estado === 'haciendo' || x.estado === 'por_hacer').length
  const videos = (x: number) => `${x === 1 ? 'video' : 'videos'}`
  if (yaTermino(v) && (v.piloto || v.manana.some((x) => x.estado === 'en_cola' || x.estado === 'haciendo'))) {
    const m = v.manana.length
    return `Mañana ${m === 1 ? 'sale' : 'salen'} ${letra(m).toLowerCase()} ${videos(m)}`
  }
  if (!n) return v.piloto ? 'Hoy no toca publicar' : 'Listo para crear'
  if (van === n) return `Hoy ya ${n === 1 ? 'salió tu video' : `salieron tus ${letra(n).toLowerCase()} videos`}`
  if (!faltan) return van ? `Hoy ${van === 1 ? 'salió' : 'salieron'} ${letra(van).toLowerCase()} de ${letra(n).toLowerCase()}` : 'Hoy no salió ningún video'
  if (!v.piloto && !van && v.hoy.every((x) => x.estado === 'por_hacer')) return 'Listo para crear'
  if (!van) return `Hoy ${faltan === 1 ? 'sale' : 'salen'} ${letra(faltan).toLowerCase()} ${videos(faltan)}`
  return `Hoy van ${letra(van).toLowerCase()} de ${letra(n).toLowerCase()} videos`.replace('Hoy van un de', 'Hoy va uno de')
}
