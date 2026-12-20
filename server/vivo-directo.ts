import type { LectorVivo } from './vivo.ts'

/**
 * Lee el directo de TikTok sin navegador para el LIVE (`server/vivo.ts`): una conexión WebSocket al servicio de Euler
 * Stream (`wss://ws.eulerstream.com`), que se conecta a TikTok y reenvía en JSON lo que pasa en el directo: comentarios,
 * quién entra, regalos, likes y cuántos miran. Va con la llave de cada usuario (gratis en eulerstream.com, Opciones →
 * Integraciones): JARVIS no lleva su código, que es AGPL, solo habla con su servicio. Solo lee: no escribe en el chat ni
 * toca la cuenta. Si la llave no sirve, avisa por `falla` y quien lo llamó vuelve al lector por navegador
 * (`server/vivo-lector.ts`). Mientras la cuenta no transmite, vuelve a intentar cada rato.
 */

export const EULER = 'wss://ws.eulerstream.com'

/** Los cierres que manda Euler Stream (los de su SDK, MIT): cuándo volver a intentar y qué decir. */
const NO_TRANSMITE = new Set([4404, 4005])
const LLAVE_MALA = new Set([4401, 4403])
const DEMASIADAS = 4429
const ESPERA = { noTransmite: 60_000, demasiadas: 120_000, otra: 15_000 }

export interface RegaloDirecto {
  usuario: string
  regalo: string
  cantidad: number
  /** Lo que vale uno, en diamantes de TikTok. */
  diamantes: number
}

/** Lo que trae un mensaje del directo, ya entendido. */
export type EventoDirecto =
  | { tipo: 'comentario'; usuario: string; texto: string }
  | { tipo: 'entra'; usuario: string }
  | { tipo: 'regalo'; regalo: RegaloDirecto }
  | { tipo: 'likes'; usuario: string; cantidad: number; total?: number }
  | { tipo: 'espectadores'; cantidad: number }
  | { tipo: 'alAire'; si: boolean }

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})
/** Los enteros de 64 bits llegan como texto en el JSON de protobuf. */
const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
const quien = (u: unknown) => {
  const x = obj(u)
  return String(x.nickname || x.uniqueId || '').trim()
}
/** `WebcastGiftMessage` → `gift`; `gift` se queda. */
const tipoDe = (t: unknown) => String(t ?? '').replace(/^Webcast/, '').replace(/Message$/, '').toLowerCase()

/**
 * Los eventos de un mensaje de Euler Stream: `{ messages: [{ type, data }] }`, con los campos de los mensajes de TikTok
 * (`WebcastChatMessage.comment`, `WebcastGiftMessage.repeatCount`…). Lo que no se entiende se ignora. De un regalo en
 * racha (rosas seguidas) solo cuenta el último aviso, el que dice cuántas fueron.
 */
export function eventosDe(mensaje: string): EventoDirecto[] {
  let d: unknown
  try {
    d = JSON.parse(mensaje)
  } catch {
    return []
  }
  const lista = Array.isArray(obj(d).messages) ? (obj(d).messages as unknown[]) : [d]
  const eventos: EventoDirecto[] = []
  for (const m of lista) {
    const x = obj(m)
    let p: unknown = x.data ?? x.json ?? x
    if (typeof p === 'string') {
      try {
        p = JSON.parse(p)
      } catch {
        continue
      }
    }
    const data = obj(p)
    const usuario = quien(data.user)
    switch (tipoDe(x.type ?? x.event)) {
      case 'chat': {
        const texto = String(data.comment ?? '').trim()
        if (usuario && texto) eventos.push({ tipo: 'comentario', usuario, texto })
        break
      }
      case 'member':
        if (usuario) eventos.push({ tipo: 'entra', usuario })
        break
      case 'gift': {
        const detalle = obj(data.giftDetails ?? data.gift)
        // giftType 1: se puede mandar en racha; mientras la racha sigue (repeatEnd 0), espera al final.
        if (num(detalle.giftType) === 1 && !num(data.repeatEnd)) break
        const regalo = String(detalle.giftName || data.giftName || 'un regalo').trim()
        if (usuario) eventos.push({ tipo: 'regalo', regalo: { usuario, regalo, cantidad: Math.max(1, num(data.repeatCount)), diamantes: num(detalle.diamondCount) } })
        break
      }
      case 'like':
        if (num(data.likeCount) > 0) eventos.push({ tipo: 'likes', usuario, cantidad: num(data.likeCount), ...(num(data.totalLikeCount) ? { total: num(data.totalLikeCount) } : {}) })
        break
      case 'roomuserseq': {
        const n = num(data.viewerCount) || num(data.totalUser)
        if (n) eventos.push({ tipo: 'espectadores', cantidad: n })
        break
      }
      case 'roominfo':
        eventos.push({ tipo: 'alAire', si: true })
        break
      case 'control':
        // 3 (o su nombre, CONTROL_ACTION_STREAM_ENDED): el directo terminó.
        if (num(data.action) === 3 || /ENDED$/.test(String(data.action))) eventos.push({ tipo: 'alAire', si: false })
        break
    }
  }
  return eventos
}

/** Lo que se le pasa a cada evento entendido: el lector del LIVE, con regalos, likes y espectadores si los quiere. */
export function repartir(e: EventoDirecto, al: LectorVivo) {
  if (e.tipo === 'comentario') al.comentario(e.usuario, e.texto)
  else if (e.tipo === 'entra') al.entra(e.usuario)
  else if (e.tipo === 'regalo') al.regalo?.(e.regalo)
  else if (e.tipo === 'likes') al.likes?.(e.cantidad, e.total)
  else if (e.tipo === 'espectadores') al.espectadores?.(e.cantidad)
  else al.alAire(e.si)
}

/** Para las pruebas: una fábrica de WebSocket como la de Node. */
export type AbrirSocket = (url: string) => WebSocket

/**
 * Empieza a leer el directo de `cuenta` con la llave de Euler Stream; devuelve cómo parar. Si la llave no sirve, llama a
 * `al.falla` y no vuelve a intentar.
 */
export async function leerDirecto(cuenta: string, llave: string, al: LectorVivo, abrir: AbrirSocket = (u) => new WebSocket(u)): Promise<() => void> {
  let vivo = true
  let ws: WebSocket | undefined
  let espera: NodeJS.Timeout | undefined
  const url = `${EULER}?${new URLSearchParams({ uniqueId: cuenta.replace(/^@/, ''), apiKey: llave })}`
  const conectar = () => {
    if (!vivo) return
    const s = abrir(url)
    ws = s
    s.onopen = () => al.alAire(true)
    s.onmessage = (m) => {
      for (const e of eventosDe(typeof m.data === 'string' ? m.data : String(m.data))) repartir(e, al)
    }
    s.onclose = (c) => {
      if (!vivo || ws !== s) return
      if (LLAVE_MALA.has(c.code)) {
        vivo = false
        return al.falla('Euler Stream no aceptó tu llave: revísala en Opciones → Integraciones.')
      }
      if (NO_TRANSMITE.has(c.code)) al.alAire(false)
      espera = setTimeout(conectar, c.code === DEMASIADAS ? ESPERA.demasiadas : NO_TRANSMITE.has(c.code) ? ESPERA.noTransmite : ESPERA.otra)
      espera.unref?.()
    }
    s.onerror = () => {} // Le sigue un cierre, que decide.
  }
  conectar()
  return () => {
    vivo = false
    clearTimeout(espera)
    ws?.close(1000)
  }
}

/**
 * Prueba una llave antes de guardarla: abre una conexión a una cuenta cualquiera y mira cómo cierra. Una llave mala cierra
 * con 4401 o 4403; cualquier otra respuesta (no transmite, se abrió) es que la aceptó.
 */
export function probarLlave(llave: string, abrir: AbrirSocket = (u) => new WebSocket(u), espera = 10_000): Promise<void> {
  return new Promise((ok, mal) => {
    const s = abrir(`${EULER}?${new URLSearchParams({ uniqueId: 'tiktok', apiKey: llave })}`)
    const fin = (e?: Error) => {
      clearTimeout(t)
      s.onclose = s.onopen = s.onerror = null
      try {
        s.close(1000)
      } catch {
        // Ya cerrada.
      }
      if (e) mal(e)
      else ok()
    }
    const t = setTimeout(() => fin(new Error('Euler Stream no respondió. Revisa tu conexión y vuelve a intentarlo.')), espera)
    s.onopen = () => fin()
    s.onclose = (c) => fin(LLAVE_MALA.has(c.code) ? new Error('Euler Stream no aceptó esa llave.') : undefined)
  })
}
