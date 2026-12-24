/**
 * Lo que comparten las entradas de JARVIS (las intros que se eligen en «Elegir intro»).
 *
 * Cada intro es un pintor de lienzo 2D puro: `crear(opciones)` prepara sus partículas y devuelve `cuadro(cx, ms, W, H)`,
 * que dibuja el instante `ms` desde el comienzo. No guarda nada del tamaño, así el mismo pintor sirve para la pantalla
 * completa y para la vista previa pequeña de la ventana de elegir. Si `ms` vuelve atrás (la vista previa repite),
 * empieza de cero.
 */

export type IdIntro = 'reactor' | 'portal' | 'cintas' | 'cometa' | 'matriz' | 'rapida' | 'corta'

export type OpcionesIntro = {
  /** El nombre del asistente tal como lo puso el usuario («JARVIS», «Luna»…). */
  nombre: string
  /** «BUENAS NOCHES, ISAAC». */
  saludo: string
  /** Vista previa: menos partículas y sin temblor. */
  mini?: boolean
}

export type Pintor = (cx: CanvasRenderingContext2D, ms: number, W: number, H: number) => void

export type Intro = {
  id: IdIntro
  nombre: string
  descripcion: string
  /** Cuánto dura (ms) hasta que aparece JARVIS. */
  duracion: number
  /** El instante que mejor la representa (la foto de la tarjeta). */
  portada: number
  crear: (o: OpcionesIntro) => Pintor
}

export const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3)
export const easeIn = (x: number) => Math.pow(Math.min(1, Math.max(0, x)), 3)
export const entre = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)))
export const mezcla = (a: number, b: number, p: number) => a + (b - a) * p

/** Azar con semilla: la misma intro se ve igual cada vez (y en la vista previa). */
export function azar(semilla: number) {
  let s = semilla >>> 0 || 1
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5
    return ((s >>> 0) % 100000) / 100000
  }
}

export const rgba = (r: number, g: number, b: number, a: number) => `rgba(${r | 0},${g | 0},${b | 0},${Math.max(0, Math.min(1, a))})`
export const cian = (a: number) => rgba(62, 224, 255, a)
export const hielo = (a: number) => rgba(210, 250, 255, a)
export const azul = (a: number) => rgba(40, 110, 255, a)

/** «JARVIS» → «J.A.R.V.I.S.»; un nombre largo o de dos palabras queda tal cual, en mayúsculas. */
export function nombreConPuntos(nombre: string) {
  const n = (nombre || 'JARVIS').trim().toUpperCase()
  return /^\p{L}{2,7}$/u.test(n) ? n.split('').join('.') + '.' : n
}

/** El subtítulo bajo el nombre: el de la película solo si se llama JARVIS. */
export function lema(nombre: string) {
  return /^jarvis$/i.test((nombre || '').trim()) ? 'JUST A RATHER VERY INTELLIGENT SYSTEM' : 'TU ASISTENTE PERSONAL'
}

/** Texto con espaciado y brillo; `p` (0–1) lo va escribiendo letra por letra. */
export function texto(cx: CanvasRenderingContext2D, t: string, x: number, y: number, o: { tam: number; peso?: number; fuente?: string; espacio?: number; color: string; brillo?: string; p?: number; alinear?: CanvasTextAlign }) {
  const visible = o.p === undefined ? t : t.slice(0, Math.ceil(t.length * Math.min(1, Math.max(0, o.p))))
  if (!visible) return
  cx.save()
  cx.globalCompositeOperation = 'source-over'
  cx.font = `${o.peso ?? 600} ${o.tam}px ${o.fuente ?? "'Orbitron', sans-serif"}`
  cx.textAlign = o.alinear ?? 'center'
  cx.textBaseline = 'middle'
  try { (cx as unknown as { letterSpacing: string }).letterSpacing = `${(o.espacio ?? 0) * o.tam}px` } catch { /* navegador viejo */ }
  if (o.brillo) { cx.shadowColor = o.brillo; cx.shadowBlur = o.tam * 0.9 }
  cx.fillStyle = o.color
  // Centrado y escribiéndose: se mide el texto entero y se escribe desde su borde izquierdo, así las letras no se
  // corren mientras aparecen (con estela, el corrimiento dejaba letras fantasma).
  if ((o.alinear ?? 'center') === 'center') {
    const ancho = cx.measureText(t).width - (o.espacio ?? 0) * o.tam
    cx.textAlign = 'left'
    cx.fillText(visible, x - ancho / 2, y)
  } else cx.fillText(visible, x, y)
  cx.restore()
}

/** Borra con negro translúcido: lo que se mueve deja estela. `a` = 1 borra del todo. */
export function velo(cx: CanvasRenderingContext2D, W: number, H: number, a: number, color = '1,4,9') {
  cx.globalCompositeOperation = 'source-over'
  cx.fillStyle = `rgba(${color},${a})`
  cx.fillRect(0, 0, W, H)
}

/** Un brillo redondo (halo) con centro blanco. */
export function halo(cx: CanvasRenderingContext2D, x: number, y: number, r: number, centro: string, borde: string) {
  if (r <= 0.5) return
  const g = cx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, centro)
  g.addColorStop(0.25, borde)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  cx.fillStyle = g
  cx.beginPath(); cx.arc(x, y, r, 0, Math.PI * 2); cx.fill()
}
