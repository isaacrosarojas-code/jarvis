import { agente, EQUIPO, type IdAgente, type VistaOficina } from '../../shared/oficina'
import type { PuenteReunion } from '../../shared/types'
import { api } from './api'
import { audioDe, guardarActa, preguntarles, ReunionEquipo, subtitulos, type EstadoSala, type Linea, type Voz } from './reunion-equipo'

/**
 * La reunión de «Mi equipo» dentro de tu Google Meet: el equipo entra como un invitado más (`electron/reunion.ts`), su
 * cámara es la mesa con todos y quien habla en grande, y su micrófono, sus voces. Te oye por los subtítulos de Meet, así
 * que puedes entrar desde el celular. La reunión es la misma de `Sala.tsx` (`reunion-equipo.ts`); solo cambia por dónde sale.
 *
 * Vive fuera de las pantallas: puedes ir a otra parte de JARVIS y la reunión sigue.
 */
export const puenteReunion = (): PuenteReunion | undefined => (window as unknown as { jarvis?: { reunion?: PuenteReunion } }).jarvis?.reunion
const NOMBRE = 'Equipo de JARVIS (IA)'
const W = 1280
const H = 720

export interface EstadoMeet { fase: 'no' | 'entrando' | 'dentro' | 'fin'; texto: string; error?: string }

/** Lo que falta de un audio desde el segundo `t`, en WAV: para seguir una frase que se cortó. */
export function wavDesde(muestras: Float32Array, hz: number, t: number): ArrayBuffer {
  const desde = Math.min(muestras.length, Math.max(0, Math.floor(t * hz)))
  const n = muestras.length - desde
  const b = new ArrayBuffer(44 + n * 2)
  const v = new DataView(b)
  const letras = (en: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(en + i, s.charCodeAt(i)) }
  letras(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); letras(8, 'WAVEfmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, hz, true); v.setUint32(28, hz * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  letras(36, 'data'); v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, muestras[desde + i])) * 32767, true)
  return b
}

/** Las voces, por el micrófono del equipo en la llamada. */
function vozEnMeet(puente: PuenteReunion): Voz {
  let cx: AudioContext | undefined
  return {
    preparar: (l) => void audioDe(l),
    decir(l) {
      let sonido: { m: Float32Array; hz: number } | undefined
      let largo = Math.max(1.5, l.dice.length / 15)
      let van = 0
      let desde = 0
      let quieto = false
      let acabado = false
      let reloj: ReturnType<typeof setTimeout> | undefined
      let listo!: () => void
      const fin = new Promise<void>((ok) => { listo = () => { if (acabado) return; acabado = true; clearTimeout(reloj); ok() } })
      const sonar = () => {
        if (quieto || acabado) return
        // Medio segundo antes de donde se cortó: se entiende por dónde iba.
        const t = Math.max(0, van - 0.5)
        if (sonido) puente.decir(wavDesde(sonido.m, sonido.hz, t))
        van = t
        desde = performance.now()
        reloj = setTimeout(listo, (largo - t) * 1000 + 350)
      }
      const cuenta = () => (desde && !quieto ? van + (performance.now() - desde) / 1000 : van)
      void audioDe(l).then(async (b) => {
        if (b) {
          try {
            const a = await (cx ??= new AudioContext()).decodeAudioData(await b.arrayBuffer())
            sonido = { m: a.getChannelData(0), hz: a.sampleRate }
            largo = a.duration
          } catch { /* sin audio: corre el tiempo de leerlo */ }
        }
        sonar()
      })
      return {
        fin,
        pausar: () => { if (quieto || acabado) return; van = cuenta(); quieto = true; clearTimeout(reloj); puente.callar() },
        seguir: () => { if (!quieto || acabado) return; quieto = false; sonar() },
        callar: () => { if (!acabado) puente.callar(); listo() },
        va: () => (acabado ? 1 : Math.min(1, cuenta() / largo))
      }
    }
  }
}

/** Pinta la reunión en un lienzo: la cámara del equipo. */
class Camara {
  lienzo = Object.assign(document.createElement('canvas'), { width: W, height: H })
  private cx = this.lienzo.getContext('2d')!
  private videos = new Map<string, HTMLVideoElement>()
  private video(src: string, id: IdAgente) {
    let v = this.videos.get(src)
    if (!v) {
      v = Object.assign(document.createElement('video'), { src, muted: true, loop: true, playsInline: true, preload: 'auto', poster: `/equipo/${id}.webp` })
      this.videos.set(src, v)
    }
    if (v.paused) void v.play().catch(() => {})
    return v
  }
  private recorte(v: HTMLVideoElement, x: number, y: number, w: number, h: number, foco: number) {
    if (v.readyState < 2) return
    const { cx } = this
    const k = Math.max(w / v.videoWidth, h / v.videoHeight)
    const aw = w / k, ah = h / k
    cx.drawImage(v, (v.videoWidth - aw) * foco, (v.videoHeight - ah) * 0.25, aw, ah, x, y, w, h)
  }
  private caja(x: number, y: number, w: number, h: number, r: number) { this.cx.beginPath(); this.cx.roundRect(x, y, w, h, r) }
  private renglones(t: string, ancho: number, max: number): string[] {
    const salen: string[] = []
    let l = ''
    for (const p of t.split(/\s+/)) {
      if (l && this.cx.measureText(`${l} ${p}`).width > ancho) (salen.push(l), (l = p))
      else l = l ? `${l} ${p}` : p
    }
    if (l) salen.push(l)
    return salen.length > max ? [...salen.slice(0, max - 1), `${salen[max - 1]}…`] : salen
  }
  pintar(e: EstadoSala | undefined, va: number) {
    const { cx } = this
    const letra = (peso: number, tam: number, titulo = false) => { cx.font = `${peso} ${tam}px "${titulo ? 'Bricolage Grotesque Variable' : 'Instrument Sans Variable'}", system-ui, sans-serif` }
    cx.fillStyle = '#0c0d0b'
    cx.fillRect(0, 0, W, H)
    const frente = e?.frente ?? 'coordina'
    const suena = !!e?.suena && e.habla?.agente === frente
    // Quien habla.
    const [x, y, w, h] = [16, 16, 896, 520]
    cx.save()
    this.caja(x, y, w, h, 24); cx.clip()
    cx.fillStyle = '#171914'; cx.fillRect(x, y, w, h)
    this.recorte(this.video(`/equipo/${frente}${suena ? '-habla' : ''}.mp4`, frente), x, y, w, h, 0.78)
    const d = e?.habla?.dato
    if (d) this.dato(d, letra)
    cx.restore()
    if (suena) { cx.strokeStyle = '#c6ff3d'; cx.lineWidth = 5; this.caja(x + 2, y + 2, w - 4, h - 4, 23); cx.stroke() }
    const quien = agente(frente)
    letra(700, 25)
    const n = cx.measureText(quien.nombre).width
    letra(400, 22)
    const p = cx.measureText(quien.puesto).width
    cx.fillStyle = 'rgba(10, 11, 9, 0.76)'; this.caja(x + 16, y + h - 62, n + p + 44, 46, 13); cx.fill()
    cx.textBaseline = 'middle'; cx.textAlign = 'left'
    cx.fillStyle = '#f5f7f0'; letra(700, 25); cx.fillText(quien.nombre, x + 32, y + h - 38)
    cx.fillStyle = '#c3c9b8'; letra(400, 22); cx.fillText(quien.puesto, x + 42 + n, y + h - 38)
    // Los demás.
    EQUIPO.forEach((a, i) => {
      const [cw, ch] = [162, 121]
      const cxx = 928 + (i % 2) * (cw + 12)
      const cy = 16 + Math.floor(i / 2) * (ch + 12)
      cx.save(); this.caja(cxx, cy, cw, ch, 15); cx.clip()
      cx.fillStyle = '#171914'; cx.fillRect(cxx, cy, cw, ch)
      if (!e || e.estan.includes(a.id)) {
        this.recorte(this.video(`/equipo/${a.id}.mp4`, a.id), cxx, cy, cw, ch, 0.82)
        cx.fillStyle = 'rgba(10, 11, 9, 0.72)'; cx.fillRect(cxx, cy + ch - 31, cw, 31)
        cx.fillStyle = '#f5f7f0'; letra(600, 19); cx.fillText(a.nombre, cxx + 11, cy + ch - 15)
      }
      cx.restore()
      if (a.id === frente && suena) { cx.strokeStyle = '#c6ff3d'; cx.lineWidth = 4; this.caja(cxx + 1, cy + 1, cw - 2, ch - 2, 14); cx.stroke() }
    })
    // Lo que se dice, en grande.
    const s = e?.habla ? subtitulos(e.habla.dice) : []
    const t = e?.pensando ? `${agente(e.pensando).nombre} busca la respuesta…` : e?.teOye ? 'Te escuchamos…' : (s.find((z) => va <= z.hasta) ?? s.at(-1))?.texto ?? (e?.tuTurno ? 'Te escuchamos: pregúntale a quien quieras' : '')
    cx.textAlign = 'center'
    cx.fillStyle = e?.habla ? '#f3f5ee' : '#a4aa9a'
    letra(700, e?.habla ? 52 : 38, true)
    const lineas = this.renglones(t, W - 120, 2)
    lineas.forEach((l, i) => cx.fillText(l, W / 2, 628 + (i - (lineas.length - 1) / 2) * 58))
  }
  private dato(d: NonNullable<Linea['dato']>, letra: (peso: number, tam: number, titulo?: boolean) => void) {
    const { cx } = this
    const [x, ancho] = [32, 330]
    letra(400, 21)
    const lista = (d.lista ?? []).slice(0, 2).map((l) => ({ t: this.renglones(l.texto, ancho - 40, 2), n: l.nota }))
    const pie = d.pie ? this.renglones(d.pie, ancho - 40, 3) : []
    const alto = 58 + (d.grande || d.avance ? 74 : 0) + (d.avance ? 26 : 0) + pie.length * 27 + lista.reduce((n, l) => n + l.t.length * 26 + (l.n ? 26 : 0) + 12, 0) + 6
    cx.fillStyle = 'rgba(10, 11, 9, 0.82)'; this.caja(x, 32, ancho, alto, 18); cx.fill()
    cx.textAlign = 'left'; cx.textBaseline = 'middle'
    let y = 60
    cx.fillStyle = '#c3c9b8'; letra(500, 20); cx.fillText(this.renglones(d.titulo, ancho - 40, 1)[0], x + 20, y)
    y += 24
    if (d.grande || d.avance) {
      cx.fillStyle = '#f5f7f0'; letra(800, 58, true); cx.fillText(d.grande ?? `${d.avance!.van} de ${d.avance!.de}`, x + 20, y + 32)
      y += 74
    }
    if (d.avance) {
      cx.fillStyle = 'rgba(200, 210, 180, 0.25)'; this.caja(x + 20, y, ancho - 40, 9, 5); cx.fill()
      cx.fillStyle = '#c6ff3d'; this.caja(x + 20, y, Math.max(9, (ancho - 40) * Math.min(1, d.avance.van / Math.max(1, d.avance.de))), 9, 5); cx.fill()
      y += 26
    }
    y += 12
    cx.fillStyle = '#f5f7f0'; letra(400, 21)
    for (const l of pie) (cx.fillText(l, x + 20, y), (y += 27))
    for (const l of lista) {
      cx.fillStyle = '#f5f7f0'; letra(500, 20)
      for (const r of l.t) (cx.fillText(r, x + 20, y), (y += 26))
      if (l.n) { cx.fillStyle = '#c3c9b8'; letra(400, 18); cx.fillText(this.renglones(l.n, ancho - 40, 1)[0], x + 20, y); y += 26 }
      y += 12
    }
  }
  apagar() { for (const v of this.videos.values()) { v.pause(); v.removeAttribute('src'); v.load() } this.videos.clear() }
}

let estado: EstadoMeet = { fase: 'no', texto: '' }
const oyentes = new Set<() => void>()
const pon = (e: EstadoMeet) => { estado = e; for (const f of oyentes) f() }
export const enMeet = { leer: () => estado, suscribir: (f: () => void) => (oyentes.add(f), () => void oyentes.delete(f)) }
let parar: (() => void) | undefined
export const sacarDeMeet = () => parar?.()

/** El equipo entra a tu Meet, espera a que lo dejes pasar y empieza la reunión. */
export async function llevarAMeet(vista: VistaOficina, link: string): Promise<void> {
  const puente = puenteReunion()
  if (!puente?.camara) return pon({ fase: 'no', texto: '', error: 'Esto solo se puede desde la app de JARVIS en tu computadora.' })
  parar?.()
  pon({ fase: 'entrando', texto: 'Abriendo tu reunión…' })
  const despierta = (window as unknown as { jarvis?: { despierta?(si: boolean): void } }).jarvis?.despierta
  despierta?.(true)
  await Promise.all(['700 30px "Bricolage Grotesque Variable"', '500 20px "Instrument Sans Variable"'].map((f) => document.fonts.load(f).catch(() => [])))
  const camara = new Camara()
  // Lo que alguien comparte en la llamada: una foto cada pocos segundos mientras tú hablas, y la última va con tu pregunta.
  let foto: { t: number; jpeg: string } | undefined
  const mirar = () => void puente.mirar?.().then((j) => { if (j) foto = { t: Date.now(), jpeg: j.replace(/^data:[^,]*,/, '') } }, () => {})
  const r = new ReunionEquipo(vista.informes, { voz: vozEnMeet(puente), nombre: vista.usuario, preguntar: preguntarles(() => (foto && Date.now() - foto.t < 30_000 ? foto.jpeg : undefined)) })
  const alDia = setInterval(() => void api<VistaOficina>('/api/oficina').then((v) => r.poner(v.informes), () => {}), 15_000)
  let empezada = false
  let ocupado = false
  let ruido: ReturnType<typeof setTimeout> | undefined
  const reloj = setInterval(() => {
    camara.pintar(empezada ? r.leer() : undefined, r.va())
    if (ocupado) return
    ocupado = true
    camara.lienzo.toBlob((b) => void (b ? b.arrayBuffer().then((x) => puente.camara?.(x)) : Promise.resolve()).finally(() => { ocupado = false }), 'image/jpeg', 0.66)
  }, 90)
  const quitar = [
    puente.estado((e) => {
      if (e.fase === 'fuera') return cerrar(e.texto.replace(/JARVIS/g, 'el equipo'))
      if (e.fase === 'dentro' && !empezada) {
        empezada = true
        pon({ fase: 'dentro', texto: 'Tu equipo está en la reunión.' })
        setTimeout(() => void r.empezar(), 1800)
      } else if (!empezada) pon({ fase: 'entrando', texto: e.fase === 'esperando' ? 'Tu equipo está en la puerta: en tu Meet pulsa «Admitir».' : 'Entrando a tu reunión…' })
    }),
    puente.oirHabla((_t, que) => {
      if (!empezada || r.leer().fase !== 'dentro') return
      clearTimeout(ruido)
      if (que === 'empieza') (mirar(), r.teOigo())
      // Si no llega nada escrito, fue un ruido: siguen.
      else ruido = setTimeout(() => r.leer().teOye && r.dijiste(''), 3500)
    }),
    puente.frases?.((quien, texto) => { if (empezada && !quien.startsWith('Equipo de JARVIS')) (clearTimeout(ruido), r.dijiste(texto)) }) ?? (() => {}),
    r.suscribir(() => { if (empezada && r.leer().fase === 'fin') cerrar('La reunión terminó y tu equipo ya salió.') })
  ]
  let cerrada = false
  function cerrar(texto: string, error?: string) {
    if (cerrada) return
    cerrada = true
    parar = undefined
    clearInterval(reloj)
    clearInterval(alDia)
    clearTimeout(ruido)
    for (const q of quitar) q()
    guardarActa(r)
    r.terminar()
    camara.apagar()
    despierta?.(false)
    void puente!.salir()
    pon({ fase: error ? 'no' : 'fin', texto, error })
  }
  parar = () => cerrar('Tu equipo salió de la reunión.')
  const entro = await puente.entrar(link, NOMBRE, true).catch((e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : String(e) }))
  if (!entro.ok) cerrar('', entro.error || 'No pude entrar a esa reunión.')
}

/** Un cuadro de la cámara, para probar cómo se ve sin entrar a ninguna reunión. */
export const camaraDePrueba = () => new Camara()
