import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, resolve } from 'node:path'
import { clipsDeGemini } from '../shared/flow.ts'
import { agente, aQuien, codigoDeReunion, EQUIPO, ESPERA_APROBAR, type EventoCharla, type IdAgente, type Informe, type RespuestaOficina, type VistaOficina } from '../shared/oficina.ts'
import { linkDeMeet } from '../shared/reunion.ts'
import type { TurnoPiloto, VistaPiloto } from '../shared/piloto.ts'
import type { Pendiente } from '../shared/seguimiento.ts'
import type { CalendarioRed, CuentaEnFlow, Publicacion } from '../shared/types.ts'
import type { Charla } from './charla.ts'
import { cuerpo, json } from './http.ts'
import type { MemoriaEquipo } from './oficina-memoria.ts'
import { dossier, instruccionDeCharla, LectorDeCharla, PANTALLAS } from './oficina-saber.ts'
import type { EstudioCompetencia } from './piloto-competencia.ts'
import { soloRespuesta } from './redactar.ts'
import { servir } from './etapas.ts'

/**
 * «Mi equipo»: lo que cada agente dice en la reunión del día (`shared/oficina.ts`). No inventa ni gasta: cada informe se
 * arma por código con lo que JARVIS ya tiene (el piloto y sus turnos, la carpeta del video que se hace, el estudio de la
 * competencia, las cuentas de Google, la cola de redes y las vistas). Una IA solo entra cuando les hablas (`conversar`):
 * una conversación seguida (`charla.ts`) que tiene delante todo lo que JARVIS sabe (`oficina-saber.ts`) y lo que ya les
 * dijiste (`oficina-memoria.ts`), y que puede ver tu pantalla. Lo que gasta lo confirmas tú (`propone`).
 */

export interface FuentesOficina {
  piloto(): { vista: VistaPiloto; turnos: TurnoPiloto[]; estudio?: EstudioCompetencia }
  /** La carpeta del video de un hilo, si su agente trabaja ahora y qué IA es. */
  hilo(sesion: string): { carpeta: string; trabajando: boolean; ia?: string } | undefined
  cuentas(): CuentaEnFlow[]
  /** La IA que escribiría el siguiente guion. */
  ia(): string | undefined
  chatgpt(): boolean
  calendario(): CalendarioRed[]
  pendientes(): Pendiente[]
  /** El sí o el cambio a un guion, y un video del tema que pediste. */
  guion(turno: string, r: { si: boolean; cambio?: string }): void
  hacerVideo(tema: string): void
  aprobarGuion(si: boolean): void
  apuntar(texto: string): void
  redactar(prompt: string, instruccion: string, esquema: Record<string, unknown>): Promise<string>
  /** Una conversación abierta con Claude; `undefined` si ahora no puede, y contesta la IA que haya con `redactar`. */
  charla?(instruccion: string): Charla | undefined
  memoria: MemoriaEquipo
  publicaciones?(): Publicacion[]
  /** Las redes conectadas, con su cuenta. */
  redes?(): { red: string; cuenta: string }[]
  /** El producto, las reglas y lo aprendido, de los apuntes de quien usa JARVIS. */
  negocio?(): string
  /** Lo que se le puede pedir a uno y tarda: volver a mirar afuera, y volver a leer las vistas. */
  buscar?(): Promise<void>
  entrarTiktok?(): Promise<void>
  leerVistas?(): Promise<void>
  /** Tu enlace de Google Meet: lo lee y, con uno nuevo, lo guarda. */
  meet?(link?: string): string
  /** Cómo se llama quien usa JARVIS, si ya lo dijo. */
  usuario?(): string
  ahora?: () => number
}

const IMAGEN = /\.(png|jpe?g|webp)$/i
const archivos = (carpeta: string, patron: RegExp) => {
  try {
    return readdirSync(carpeta).filter((f) => patron.test(f) && !f.startsWith('_')).sort()
  } catch {
    return []
  }
}

/** Por dónde va un video, de los archivos de su carpeta. */
export interface AvanceVideo {
  guion?: string
  escenas: number
  cuadros: string[]
  clips: number
  final: boolean
}
export function avanceDe(carpeta: string): AvanceVideo {
  let guion: string | undefined
  let escenas = 0
  try {
    guion = readFileSync(join(carpeta, 'guion.md'), 'utf8').replace(/^﻿/, '').trim() || undefined
  } catch {
    // Aún no lo escribe.
  }
  try {
    const m = JSON.parse(readFileSync(join(carpeta, 'momentos.json'), 'utf8').replace(/^﻿/, '')) as { momentos?: { plano?: string }[] }
    escenas = (m.momentos ?? []).filter((x) => x.plano === 'clip').length
  } catch {
    // Sin plan todavía, o es de un estilo que no lo usa.
  }
  const cuadros = archivos(join(carpeta, 'cuadros'), /^esc-\d+\.(png|jpe?g|webp)$/i).map((f) => join(carpeta, 'cuadros', f))
  const clips = archivos(join(carpeta, 'clips'), /^esc-\d+\.mp4$/i).length
  return { guion, escenas: Math.max(escenas, cuadros.length, clips), cuadros, clips, final: archivos(join(carpeta, 'out'), /\.mp4$/i).length > 0 }
}

/** «Tiene el guion, 5 de 5 imágenes y 0 de 5 clips. Lo que no salió: …», para quien ve que un video falló. */
export function quedoDe(v: AvanceVideo, falla?: string): string {
  const partes = [v.guion ? 'el guion' : '', v.escenas ? `${v.cuadros.length} de ${v.escenas} imágenes` : '', v.escenas ? `${v.clips} de ${v.escenas} clips` : ''].filter(Boolean)
  const tiene = partes.length ? `Tiene ${partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}` : partes[0]}.` : 'No llegó a escribir su guion.'
  // Lo que dice Playwright cuando un botón no responde no le sirve a nadie.
  const dicho = falla?.replace(/^No salió:?\s*/, '').replace(/^\s*(locator|page)\..*/s, 'la página de Google no respondió como siempre.').replace(/\s+/g, ' ').trim().slice(0, 180)
  return `${tiene}${dicho ? ` Lo que no salió: ${dicho}` : ''}`
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
const miles = (n: number) => n.toLocaleString('es-PE')
/** «las 6:00 de la tarde»: como se dice, no como se escribe. */
export function horaDicha(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  const doce = h % 12 || 12
  return `${doce === 1 ? 'la' : 'las'} ${doce}${m ? ` y ${m === 30 ? 'media' : m}` : ''} de la ${h < 12 ? (h < 5 ? 'madrugada' : 'mañana') : h < 19 ? 'tarde' : 'noche'}`
}
const horaDe = (ms: number) => new Date(ms).toTimeString().slice(0, 5)
const corto = (t: string, n = 90) => (t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, '')}…` : t)

const ENTRAR_INVESTIGACION = 'Tu cuenta que publica está bien. Para buscar uso otra aparte, así la tuya no se arriesga: abre la ventana y escanea el código QR con una cuenta que solo mire.'

/** Lo que dice cada uno ahora. `f`: de dónde sale; se prueba con datos de mentira. */
export function informes(f: FuentesOficina): Informe[] {
  const ahora = (f.ahora ?? Date.now)()
  const { vista, turnos, estudio } = f.piloto()
  const fecha = new Date(ahora).toLocaleDateString('sv')
  const enCurso = turnos.filter((t) => t.estado === 'haciendo').sort((a, b) => b.creado - a.creado)[0]
  const hilo = enCurso && f.hilo(enCurso.sesion)
  const va = hilo ? avanceDe(hilo.carpeta) : undefined
  const porAprobar = enCurso?.aprobar === 'espera' && va?.guion ? enCurso : undefined
  const trabaja = !!hilo?.trabajando
  const salida: Informe[] = []

  // Investigación: lo último que se leyó de la competencia.
  const top = [...(estudio?.videos ?? [])].sort((a, b) => b.vistas - a.vistas)
  const sinSesion = /no tiene sesi[oó]n|QR/i.test(estudio?.falla ?? '')
  const horasEstudio = estudio ? Math.round((ahora - estudio.t) / 3600_000) : 0
  const afuera = [...(vista.tendencias?.videos ?? [])].sort((a, b) => b.vistas - a.vistas)
  const nadaQueMirar = !vista.config.brief.busquedas.length && !vista.config.brief.competidores.length
  salida.push({
    agente: 'investiga',
    estado: vista.competencia?.estudiando ? 'trabajando' : top.length || afuera.length ? 'listo' : 'problema',
    dice: [
      afuera.length ? `Esta semana lo que más se ve afuera es «${corto(afuera[0].titulo, 70)}», con ${miles(afuera[0].vistas)} vistas.` : '',
      top.length
        ? `De tu competencia, lo que más jala es de ${top[0].cuenta.replace('@', '')}, con ${miles(top[0].vistas)} vistas${top[0].veces && top[0].veces >= 2 ? `, ${String(top[0].veces).replace('.', ',')} veces lo normal de esa cuenta` : ''}.${horasEstudio > 1 ? ` Lo miré hace ${plural(horasEstudio, 'hora', 'horas')}.` : ''}`
        : afuera.length ? '' : 'Todavía no tengo videos para estudiar.',
      sinSesion ? 'Para buscar también dentro de TikTok me falta una cuenta que solo mire; la tuya que publica está bien.' : ''
    ].filter(Boolean).join(' '),
    ...(top.length || afuera.length
      ? { dato: { titulo: top.length ? 'Lo que le funciona a la competencia' : 'Lo más visto esta semana', lista: top.length ? top.slice(0, 3).map((v) => ({ texto: corto(v.texto || v.cuenta, 70), nota: `${v.cuenta} · ${miles(v.vistas)} vistas`, url: v.url })) : afuera.slice(0, 3).map((v) => ({ texto: corto(v.titulo, 70), nota: `${v.canal} · ${miles(v.vistas)} vistas`, url: v.url })) } }
      : {}),
    ...(sinSesion ? { pide: { tipo: 'ir' as const, texto: ENTRAR_INVESTIGACION, boton: 'Entrar a TikTok para buscar', ruta: 'entrar-tiktok' } } : nadaQueMirar && !top.length ? { pide: { tipo: 'ir' as const, texto: 'Dile al piloto qué buscar en TikTok o qué cuentas de tu competencia mirar.', boton: 'Abrir el piloto', ruta: '#/redes/piloto' } } : {})
  })

  // Guiones.
  const tema = enCurso?.usado?.tema || enCurso?.tema
  const primera = va?.guion?.split('\n').find((l) => l.trim())?.replace(/\*/g, '')
  const escribe = enCurso?.ia ?? hilo?.ia ?? f.ia()
  salida.push({
    agente: 'guiones',
    ...(escribe ? { con: escribe } : {}),
    estado: porAprobar ? 'espera' : enCurso && !va?.guion ? (trabaja ? 'trabajando' : 'espera') : 'listo',
    dice: porAprobar
      ? `Ya tengo listo el guion del siguiente video, sobre ${corto(tema || 'tu producto', 80).replace(/[.:]$/, '')}. Léelo y dime si lo hacemos o qué le cambio.`
      : enCurso
        ? va?.guion
          ? `El guion de hoy está escrito y va sobre ${corto(tema || 'tu producto', 80).replace(/[.:]$/, '')}. Tiene ${plural(va.guion.split('\n').filter((l) => /^[^:]{2,40}:/.test(l)).length, 'frase', 'frases')} y ya lo tiene Gael para las imágenes.`
          : `Estoy escribiendo el guion de hoy, sobre ${corto(tema || 'tu producto', 80).replace(/[.:]$/, '')}.`
        : 'No tengo un guion en la mesa ahora. Dime un tema y empiezo, o espero al siguiente del día.',
    ...(va?.guion ? { dato: { titulo: porAprobar ? 'Guion por aprobar' : 'Guion de hoy', pie: corto(primera ?? '', 120) } } : {}),
    ...(porAprobar ? { pide: { tipo: 'guion' as const, turno: porAprobar.id, titulo: tema || 'Guion', guion: va!.guion!, hasta: (porAprobar.guionDesde ?? ahora) + ESPERA_APROBAR } } : {})
  })

  // Imágenes: los cuadros del video que se hace.
  const deChatgpt = f.chatgpt()
  salida.push({
    agente: 'imagenes',
    con: deChatgpt ? 'ChatGPT' : 'Google Flow',
    estado: !enCurso || porAprobar ? 'espera' : va && va.escenas && va.cuadros.length >= va.escenas ? 'listo' : trabaja && va?.guion ? 'trabajando' : 'espera',
    dice: !enCurso
      ? `Estoy libre. Las imágenes las hago con ${deChatgpt ? 'ChatGPT' : 'Google Flow'}, sin gastar créditos de video.`
      : porAprobar
        ? 'Espero tu sí al guion para dibujar las escenas.'
        : va?.cuadros.length
          ? `Llevo ${va.cuadros.length} de ${va.escenas} escenas dibujadas con ${deChatgpt ? 'ChatGPT' : 'Google Flow'}, con los mismos personajes de la serie.${va.cuadros.length >= va.escenas ? ' Ya se las pasé a Noa.' : ''}`
          : 'En cuanto Renata termine el guion, dibujo las escenas.',
    ...(va?.cuadros.length ? { dato: { titulo: 'Escenas de hoy', avance: { van: va.cuadros.length, de: va.escenas }, imagenes: va.cuadros.slice(0, 6) } } : {})
  })

  // Video: los clips, y para cuántos más alcanza.
  const cuentas = f.cuentas()
  const enGemini = cuentas.reduce((n, c) => n + (c.gemini && !c.descansaGemini ? clipsDeGemini(c.gemini, ahora) : 0), 0)
  const enFlow = cuentas.reduce((n, c) => n + (!c.descansa && c.saldo ? Math.floor(c.saldo.creditos / 10) : 0), 0)
  const vuelve = Math.min(...cuentas.map((c) => c.descansaGemini?.hasta ?? Infinity))
  const alcanza = enGemini + enFlow
  const paraMas = alcanza
    ? `Me alcanza para unos ${alcanza} clips más${enGemini ? ' con Gemini' : ' con Flow'}.`
    : Number.isFinite(vuelve)
      ? `Se me acabó el uso de Gemini y vuelve a ${horaDicha(horaDe(vuelve))}.`
      : 'No me queda con qué hacer clips: hace falta otra cuenta de Google con Gemini.'
  const faltanClips = !!va && va.escenas > va.clips
  salida.push({
    agente: 'video',
    con: enGemini ? 'Google Gemini' : enFlow ? 'Google Flow' : undefined,
    estado: !alcanza && (faltanClips || !enCurso) ? 'problema' : enCurso && !porAprobar && va?.cuadros.length && faltanClips ? (trabaja ? 'trabajando' : 'espera') : va?.clips && !faltanClips ? 'listo' : 'espera',
    dice: `${va?.clips ? `Llevo ${va.clips} de ${va.escenas} clips, con los personajes hablando.${faltanClips ? '' : ' Están todos y los tiene Iker.'}` : enCurso ? 'Espero las escenas de Gael para darles movimiento y voz.' : 'Estoy lista para el siguiente video.'} ${paraMas}`,
    dato: { titulo: va?.escenas ? 'Clips de hoy' : 'Clips que alcanzan', ...(va?.escenas ? { avance: { van: va.clips, de: va.escenas } } : { grande: String(alcanza) }), pie: enGemini ? `Gemini: unos ${enGemini} · Flow: ${enFlow}` : `Flow: ${enFlow}` },
    ...(!alcanza && !Number.isFinite(vuelve) ? { pide: { tipo: 'ir' as const, texto: 'Agrega otra cuenta de Google (mejor con Google AI Pro) para tener más videos al día.', boton: 'Agregar cuenta', ruta: '#/opciones/creacion/flow' } } : {})
  })

  // Edición.
  const terminados = turnos.filter((t) => t.ruta && (t.estado === 'programado' || t.estado === 'por_revisar'))
  const ultimo = [...terminados].sort((a, b) => b.creado - a.creado)[0]
  const revisar = turnos.filter((t) => t.estado === 'por_revisar')
  salida.push({
    agente: 'edita',
    estado: va?.clips && !faltanClips && !va.final ? (trabaja ? 'trabajando' : 'espera') : terminados.length ? 'listo' : 'espera',
    dice: va?.clips && !faltanClips && !va.final
      ? 'Tengo todos los clips: los estoy uniendo con subtítulos, música y portada.'
      : `${ultimo ? `El último que terminé es «${corto(ultimo.usado?.gancho || ultimo.usado?.tema || ultimo.tema, 90)}».` : 'Todavía no termino ningún video.'}${revisar.length ? ` ${revisar.length === 1 ? 'Hay uno que espera' : `Hay ${revisar.length} que esperan`} que lo mires antes de publicarse.` : enCurso ? ' Espero los clips del de hoy.' : ''}`,
    ...(ultimo ? { dato: { titulo: 'Último video', pie: corto(ultimo.usado?.gancho || ultimo.tema, 120) } } : {}),
    ...(revisar.length ? { pide: { tipo: 'ir' as const, texto: `${plural(revisar.length, 'video espera', 'videos esperan')} que lo revises.`, boton: 'Ver los videos', ruta: '#/mis-videos' } } : {})
  })

  // Publicación.
  const cola = f.calendario().flatMap((c) => c.dias.flatMap((d) => d.videos.map((v) => ({ red: c.red, ...v })))).filter((v) => v.cuando > `${fecha} ${horaDe(ahora)}`).sort((a, b) => a.cuando.localeCompare(b.cuando))
  // Lo que sale hoy de verdad, lo haya hecho el piloto o lo hayas puesto tú: lo cuenta la red con más.
  const deHoy = Math.max(turnos.filter((t) => t.fecha === fecha && t.estado === 'programado').length, 0, ...f.calendario().map((c) => c.dias.flatMap((d) => d.videos).filter((v) => v.cuando.startsWith(fecha) && v.estado !== 'error').length))
  const saldran = Math.max(deHoy, vista.config.auto.tope)
  const conectada = vista.hoy.conectada
  const redes = [...new Set(f.calendario().map((c) => c.red as string))].map((r) => ({ tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube' })[r] ?? r)
  salida.push({
    agente: 'publica',
    ...(redes.length ? { con: redes.join(' y ') } : {}),
    estado: !conectada ? 'problema' : cola.length ? 'listo' : 'espera',
    dice: !conectada
      ? 'No tengo ninguna red conectada: sin eso no puedo publicar.'
      : `${cola.length ? `El siguiente sale ${cola[0].cuando.startsWith(fecha) ? 'hoy' : 'el ' + new Date(cola[0].cuando.replace(' ', 'T')).toLocaleDateString('es-PE', { weekday: 'long' })} a ${horaDicha(cola[0].cuando.slice(11))}.` : 'No tengo ningún video en la cola.'} Hoy van ${deHoy} de ${saldran}.${!cola.length && vista.hoy.horas.length ? ` Me queda libre ${vista.hoy.horas.map(horaDicha).join(' y ')}.` : ''}`,
    ...(conectada ? { dato: { titulo: 'Hoy en tus redes', avance: { van: deHoy, de: saldran }, lista: cola.slice(0, 3).map((v) => ({ texto: v.cuando.replace(' ', ' · '), nota: v.red })) } } : { pide: { tipo: 'ir' as const, texto: 'Conecta tu TikTok, Instagram o YouTube.', boton: 'Conectar una red', ruta: '#/redes' } })
  })

  // Resultados.
  const medidos = turnos.filter((t) => t.metricas).sort((a, b) => (a.metricas!.publicado ?? a.creado) - (b.metricas!.publicado ?? b.creado))
  const semana = medidos.filter((t) => ahora - (t.metricas!.publicado ?? t.creado) < 7 * 86_400_000)
  const suma = semana.reduce((n, t) => n + t.metricas!.vistas, 0)
  const mejor = [...semana].sort((a, b) => b.metricas!.vistas - a.metricas!.vistas)[0]
  const mitad = medidos.slice(-10)
  const media = (xs: TurnoPiloto[]) => (xs.length ? xs.reduce((n, t) => n + t.metricas!.vistas, 0) / xs.length : 0)
  const [antes, ultimos] = [media(mitad.slice(0, -5)), media(mitad.slice(-5))]
  salida.push({
    agente: 'mide',
    estado: semana.length ? 'listo' : 'espera',
    dice: semana.length
      ? `En los últimos 7 días sumamos ${miles(suma)} vistas con ${plural(semana.length, 'video', 'videos')}. El mejor fue «${corto(mejor.usado?.gancho || mejor.tema, 80)}», con ${miles(mejor.metricas!.vistas)}.${mitad.length === 10 && antes ? ` ${ultimos >= antes * 1.15 ? 'Vamos subiendo.' : ultimos <= antes * 0.85 ? 'Vamos bajando: el siguiente prueba otro ángulo.' : 'Seguimos parejos: toca probar algo distinto.'}` : ''}`
      : 'Esta semana aún no tengo vistas que contarte: en cuanto salgan videos, las leo.',
    ...(medidos.length ? { dato: { titulo: 'Vistas de tus videos', grande: miles(suma), pie: 'en los últimos 7 días', serie: medidos.slice(-14).map((t) => t.metricas!.vistas) } } : {})
  })

  // Coordinación: abre la reunión, con lo que hace falta de ti.
  const piden = salida.filter((i) => i.pide)
  const hoyPend = f.pendientes().filter((p) => !p.hecho && p.cuando && new Date(p.cuando).toLocaleDateString('sv') <= fecha)
  // `espera` es una frase, salvo cuando ya se hizo lo del día («tope»): eso ya lo dice la cuenta.
  const espera = vista.espera && vista.espera.includes(' ') && vista.config.auto.encendido && !enCurso ? ` ${vista.espera}` : ''
  salida.unshift({
    agente: 'coordina',
    estado: vista.falla ? 'problema' : enCurso ? 'trabajando' : vista.config.auto.encendido ? 'espera' : 'listo',
    dice: [
      vista.config.auto.encendido ? `Hoy llevamos ${deHoy} de ${saldran} videos${enCurso ? ' y hay uno en marcha' : ''}.${espera}` : 'El piloto automático está apagado: el equipo trabaja cuando nos lo pides.',
      hoyPend.length ? `Tienes ${plural(hoyPend.length, 'pendiente', 'pendientes')} para hoy.` : '',
      piden.length ? `Necesitamos ${piden.length === 1 ? 'una cosa' : `${piden.length} cosas`} de ti: ${piden.map((i) => `${agente(i.agente).nombre}, ${i.pide!.tipo === 'guion' ? 'tu sí al guion' : i.agente === 'investiga' ? 'entrar a TikTok' : i.agente === 'video' ? 'otra cuenta de Google' : i.agente === 'publica' ? 'conectar una red' : 'que mires un video'}`).join('; ')}.` : 'No necesitamos nada de ti ahora.'
    ].filter(Boolean).join(' '),
    dato: { titulo: 'Videos de hoy', avance: { van: deHoy, de: saldran }, ...(hoyPend.length ? { lista: hoyPend.slice(0, 3).map((p) => ({ texto: p.texto, nota: horaDe(p.cuando!) })) } : {}) },
    ...(!vista.config.auto.encendido ? { pide: { tipo: 'ir' as const, texto: 'Enciende el piloto automático para que el equipo haga los videos del día solo.', boton: 'Abrir el piloto', ruta: '#/redes/piloto' } } : {})
  })
  return salida
}

/** Que pidió abrir algo, o contestó que sí. */
const QUIERE = /(^|[^\p{L}])(s[ií]|dale|claro|ok|okey|hazlo|listo|abr\p{L}*|ábre\p{L}*|entr\p{L}*|conect\p{L}*|ventana|qr|escane\p{L}*)(?!\p{L})/iu

export function oficina(f: FuentesOficina) {
  const vista = (): VistaOficina => {
    const { vista: v } = f.piloto()
    const t = (f.ahora ?? Date.now)()
    const usuario = f.usuario?.()
    const meet = f.meet?.()
    // Quien fue a averiguar algo y ya lo tiene lo dice primero.
    const suyos = informes(f).map((i) => { const n = novedades.get(i.agente); return n ? { ...i, novedad: n.texto } : i })
    return { t, informes: suyos, notas: f.memoria.notas(), aprobarGuion: v.config.auto.aprobarGuion === true, encendido: v.config.auto.encendido, codigo: codigoDeReunion(new Date(t).toLocaleDateString('sv')), ...(usuario ? { usuario } : {}), ...(meet ? { meet } : {}) }
  }

  /** Lo que alguien fue a averiguar y ya tiene: levanta la mano, y lo cuenta cuando le preguntes. */
  const novedades = new Map<IdAgente, { t: number; texto: string }>()
  const averiguar = (quien: IdAgente, tarea: Promise<void> | undefined, texto: string) => {
    void tarea?.then(() => novedades.set(quien, { t: (f.ahora ?? Date.now)(), texto }), (e) => novedades.set(quien, { t: (f.ahora ?? Date.now)(), texto: `No pude terminar: ${e instanceof Error ? e.message : e}` }))
  }
  const loQueSaben = () => {
    const { vista: v, turnos, estudio } = f.piloto()
    return dossier({
      ahora: (f.ahora ?? Date.now)(), usuario: f.usuario?.(), vista: v, turnos, estudio, informes: informes(f), calendario: f.calendario(), publicaciones: f.publicaciones?.(),
      redes: f.redes?.(), pendientes: f.pendientes(), negocio: f.negocio?.(), notas: f.memoria.notas(), actas: f.memoria.actas()
    })
  }

  /** La conversación de ahora: la misma mientras siguen hablando. Los datos van otra vez solo si cambiaron. */
  let charla: Charla | undefined
  let mandado = ''
  let turno: Promise<unknown> = Promise.resolve()

  /**
   * Les hablas y contestan, frase por frase (`alDecir`). `con`: a quien tenías delante, si no nombras a otro. `pantalla`: lo
   * que compartes, en JPEG (base64). Un pendiente, una búsqueda o tu sí a un guion se hacen; un video, que gasta, se propone.
   */
  function conversar(texto: string, con: IdAgente | undefined, antes: string[], alDecir: (e: Extract<EventoCharla, { t: 'frase' }>) => void, pantalla?: string): Promise<Extract<EventoCharla, { t: 'fin' }>> {
    const va = turno.then(() => contestar(texto, con, antes, alDecir, pantalla))
    turno = va.catch(() => {})
    return va
  }
  async function contestar(texto: string, con: IdAgente | undefined, antes: string[], alDecir: (e: Extract<EventoCharla, { t: 'frase' }>) => void, pantalla?: string) {
    const nombrado = aQuien(texto)
    const quien = nombrado && nombrado !== 'todos' ? nombrado : (con ?? 'coordina')
    const saben = loQueSaben()
    const datos = saben.replace(/^Ahora: .*\n/, '')
    const dice = [
      nombrado === 'todos' ? '(Les habla a todos.)' : nombrado ? `(Le habla a ${agente(nombrado).nombre}.)` : con ? `(Tiene delante a ${agente(con).nombre}, pero no nombró a nadie.)` : '',
      pantalla ? '(Comparte su pantalla: es la imagen.)' : '',
      `El jefe: ${texto.slice(0, 2000)}`
    ].filter(Boolean).join('\n')
    const lector = new LectorDeCharla(quien, alDecir)
    const nueva = !charla?.viva()
    if (nueva) charla = f.charla?.(instruccionDeCharla())
    const hablado = antes.length ? `Lo que se dijo antes en esta reunión:\n${antes.slice(-14).join('\n')}` : ''
    let hecho = false
    if (charla) {
      try {
        const lleva = nueva || datos !== mandado ? `<datos>\n${saben}\n</datos>` : ''
        await charla.decir([lleva, nueva ? hablado : '', dice].filter(Boolean).join('\n\n'), { imagen: pantalla, alOir: (t) => lector.oir(t) })
        mandado = datos
        hecho = true
      } catch (e) {
        charla = undefined
        // Se cayó a media frase: lo dicho queda; si no alcanzó a decir nada, contesta la otra IA.
        if (lector.fin().frases) hecho = true
        else console.error(`[oficina] ${e instanceof Error ? `${e.message} ${e.cause ?? ''}` : e}`)
      }
    }
    let l = lector
    if (!hecho) {
      l = new LectorDeCharla(quien, alDecir)
      const r = await f.redactar([`<datos>\n${saben}\n</datos>`, hablado, dice, 'Pon toda tu respuesta, tal como se te pidió escribirla, en el campo `respuesta`.'].filter(Boolean).join('\n\n'), instruccionDeCharla(), { type: 'object', properties: { respuesta: { type: 'string' } }, required: ['respuesta'], additionalProperties: false })
      l.oir(soloRespuesta(r))
    }
    const { frases, hacer, notas } = l.fin()
    if (!frases) throw new Error('No te entendí bien. Dímelo de otra forma.')
    novedades.delete(quien)
    const fin: Extract<EventoCharla, { t: 'fin' }> = { t: 'fin' }
    const hechos: string[] = []
    const guion = informes(f).find((i) => i.pide?.tipo === 'guion')?.pide
    for (const { que, detalle } of hacer) {
      if (que === 'video' && detalle) fin.propone = { tipo: 'video', tema: detalle }
      else if (que === 'pendiente' && detalle) (f.apuntar(detalle), hechos.push(`Pendiente: ${detalle}`))
      else if (guion?.tipo === 'guion' && (que === 'aprobar_guion' || (que === 'cambiar_guion' && detalle))) {
        f.guion(guion.turno, que === 'aprobar_guion' ? { si: true } : { si: false, cambio: detalle })
        hechos.push(que === 'aprobar_guion' ? 'Guion aprobado' : `Cambio pedido: ${detalle}`)
      } else if (que === 'buscar_tiktok' && f.buscar) (averiguar('investiga', f.buscar(), 'Ya terminé de mirar afuera.'), hechos.push('Tadeo está mirando afuera; levanta la mano al terminar'))
      else if (que === 'leer_vistas' && f.leerVistas) (averiguar('mide', f.leerVistas(), 'Ya leí las vistas otra vez.'), hechos.push('Leo está leyendo las vistas; levanta la mano al terminar'))
      // Una ventana que se abre sola asusta: solo si la pidió o dijo que sí.
      else if (que === 'entrar_tiktok' && f.entrarTiktok && QUIERE.test(texto)) (void f.entrarTiktok().catch(() => {}), hechos.push('Se abrió la ventana de TikTok'))
      else if (que === 'abrir' && PANTALLAS[detalle]) fin.abre = PANTALLAS[detalle]
    }
    if (hechos.length) fin.hecho = hechos.join('. ')
    const apuntadas = f.memoria.apuntar(notas)
    if (apuntadas.length) fin.notas = apuntadas
    return fin
  }

  /** Lo mismo de una sola vez, para la voz de JARVIS y quien no lee por trozos. */
  async function decir(texto: string, con: IdAgente | undefined, antes: string[]): Promise<RespuestaOficina> {
    const frases: Extract<EventoCharla, { t: 'frase' }>[] = []
    const { t: _t, abre: _a, notas: _n, ...lo } = await conversar(texto, con, antes, (x) => void frases.push(x))
    return { agente: frases[0].agente, dice: frases.map((x) => x.texto).join(' '), ...lo }
  }

  /** Lo que quedó de una reunión, para la siguiente: se resume al colgar, y sale entre sus notas. */
  async function acta(charlado: string[]) {
    if (charlado.filter((l) => l.startsWith('El jefe:')).length < 2) return
    const r = await f.redactar(charlado.slice(-60).join('\n').slice(-9000), 'Resume esta reunión de trabajo en tres frases como mucho, en español sencillo: qué decidió o pidió el jefe, y qué quedó por hacer. Si no decidió nada, di de qué se habló. Sin saludos ni títulos.', { type: 'object', properties: { respuesta: { type: 'string' } }, required: ['respuesta'], additionalProperties: false })
    f.memoria.acta(soloRespuesta(r))
  }

  /** Las rutas `/api/oficina…`. Devuelve si atendió la petición. */
  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    if (!path.startsWith('/api/oficina')) return false
    try {
      if (req.method === 'GET') {
        if (path === '/api/oficina') return json(res, 200, vista())
        // Solo los cuadros que un informe enseña ahora: la ruta viene del navegador.
        if (path === '/api/oficina/imagen') {
          const ruta = resolve(new URL(req.url ?? '', 'http://x').searchParams.get('ruta') ?? '')
          const suyas = informes(f).flatMap((i) => i.dato?.imagenes ?? [])
          if (!suyas.some((x) => resolve(x) === ruta) || !IMAGEN.test(extname(ruta)) || !existsSync(ruta) || !statSync(ruta).isFile()) return json(res, 404, { error: 'No está esa imagen.' })
          return servir(req, res, ruta, 'max-age=60')
        }
        return false
      }
      const d = await cuerpo<{ texto?: string; agente?: IdAgente; antes?: string[]; pantalla?: string; id?: string; charla?: string[]; turno?: string; si?: boolean; cambio?: string; tema?: string; aprobarGuion?: boolean; meet?: string }>(req)
      if (path === '/api/oficina/decir') {
        if (!d.texto?.trim()) return json(res, 400, { error: 'Escribe qué le dices al equipo.' })
        return json(res, 200, await decir(d.texto.trim(), EQUIPO.some((a) => a.id === d.agente) ? d.agente : undefined, Array.isArray(d.antes) ? d.antes.map(String) : []))
      }
      // Cada frase, en su renglón, en cuanto está: la primera suena mientras piensan la segunda.
      if (path === '/api/oficina/conversar') {
        if (!d.texto?.trim()) return json(res, 400, { error: 'Dile algo al equipo.' })
        res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' })
        const manda = (e: EventoCharla) => void (res.writableEnded || res.write(`${JSON.stringify(e)}\n`))
        const pantalla = typeof d.pantalla === 'string' && /^[A-Za-z0-9+/=]+$/.test(d.pantalla) ? d.pantalla : undefined
        try {
          manda(await conversar(d.texto.trim(), EQUIPO.some((a) => a.id === d.agente) ? d.agente : undefined, Array.isArray(d.antes) ? d.antes.map(String) : [], manda, pantalla))
        } catch (e) {
          manda({ t: 'error', error: e instanceof Error ? e.message : String(e) })
        }
        return void res.end(), true
      }
      if (path === '/api/oficina/acta') {
        await acta(Array.isArray(d.charla) ? d.charla.map(String) : [])
        return json(res, 200, vista())
      }
      if (path === '/api/oficina/nota') {
        if (d.id) f.memoria.borrar(String(d.id))
        else if (d.texto?.trim()) f.memoria.apuntar([{ de: 'coordina', tipo: 'orden', texto: d.texto.trim() }])
        return json(res, 200, vista())
      }
      if (path === '/api/oficina/guion') {
        const cambio = d.cambio?.trim()
        if (!d.si && !cambio) return json(res, 400, { error: 'Di qué le cambiamos al guion.' })
        f.guion(String(d.turno), { si: d.si === true, ...(cambio ? { cambio: cambio.slice(0, 1500) } : {}) })
        return json(res, 200, vista())
      }
      if (path === '/api/oficina/video') {
        if (!d.tema?.trim()) return json(res, 400, { error: 'Di de qué va el video.' })
        f.hacerVideo(d.tema.trim().slice(0, 400))
        return json(res, 200, vista())
      }
      if (path === '/api/oficina/ajustes') {
        if (typeof d.meet === 'string') {
          const link = d.meet.trim() && linkDeMeet(/^https?:/i.test(d.meet.trim()) ? d.meet : `https://${d.meet.trim()}`)
          if (link === null) return json(res, 400, { error: 'Ese no es un enlace de Google Meet. Se ve así: meet.google.com/abc-defg-hij' })
          f.meet?.(link)
        }
        if (typeof d.aprobarGuion === 'boolean') f.aprobarGuion(d.aprobarGuion)
        return json(res, 200, vista())
      }
    } catch (e) {
      return json(res, 400, { error: e instanceof Error ? e.message : String(e) })
    }
    return false
  }

  /** Para la voz de JARVIS: el resumen de cada uno, en texto. */
  const resumen = () => informes(f).map((i) => `${agente(i.agente).nombre} (${agente(i.agente).puesto}): ${i.dice}`).join('\n')
  return { api, vista, resumen, decir, conversar }
}
