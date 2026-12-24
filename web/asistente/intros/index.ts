import { ease, entre, cian, hielo, halo, texto, nombreConPuntos, type Intro, type IdIntro } from './comun'
import { reactor } from './reactor'
import { portal } from './portal'
import { cintas } from './cintas'
import { cometa } from './cometa'
import { matriz } from './matriz'

export type { Intro, IdIntro } from './comun'

/** «Rápida» (~1,8 s): un punto, un anillo y el nombre. Para quien no quiere esperar. */
const rapida: Intro = {
  id: 'rapida',
  nombre: 'Rápida',
  descripcion: 'Casi sin espera: un destello, un anillo y su nombre.',
  duracion: 1800,
  portada: 1300,
  crear: ({ nombre, saludo }) => (cx, ms, W, H) => {
    const S = Math.min(W, H), X = W / 2, Y = H * 0.46
    cx.globalCompositeOperation = 'source-over'
    cx.fillStyle = '#010409'; cx.fillRect(0, 0, W, H)
    cx.globalCompositeOperation = 'lighter'
    const p = ease(entre(ms, 0, 700))
    halo(cx, X, Y, S * (0.05 + 0.12 * p), hielo(0.95), cian(0.5))
    cx.strokeStyle = cian(0.7); cx.lineWidth = 2
    cx.beginPath(); cx.arc(X, Y, S * 0.16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ease(entre(ms, 150, 900))); cx.stroke()
    texto(cx, nombreConPuntos(nombre), X, Y + S * 0.27, { tam: S * 0.055, peso: 800, espacio: 0.3, color: '#eafdff', brillo: '#3ee0ff', p: entre(ms, 400, 1000) })
    texto(cx, saludo, X, Y + S * 0.34, { tam: S * 0.02, espacio: 0.25, color: '#ffd38a', p: entre(ms, 800, 1500) })
    cx.globalCompositeOperation = 'source-over'
  },
}

/** «Corta» (~1,5 s), la de fábrica: la línea de voz late, se junta en un punto y sale el nombre. */
const corta: Intro = {
  id: 'corta',
  nombre: 'Corta',
  descripcion: 'La voz late, sale su nombre y ya estás dentro.',
  duracion: 1500,
  portada: 1150,
  crear: ({ nombre, saludo }) => (cx, ms, W, H) => {
    const S = Math.min(W, H), X = W / 2, Y = H * 0.44
    cx.globalCompositeOperation = 'source-over'
    cx.fillStyle = '#0c0d0b'; cx.fillRect(0, 0, W, H)
    const p = ease(entre(ms, 0, 420)), r = S * 0.085 * p
    cx.fillStyle = '#c6ff3d'
    cx.beginPath(); cx.arc(X, Y, r, 0, Math.PI * 2); cx.fill()
    cx.strokeStyle = '#12150a'; cx.lineCap = 'round'; cx.lineWidth = S * 0.0085
    for (let i = -2; i <= 2; i++) {
      const alto = r * (0.18 + 0.36 * Math.abs(Math.sin(ms / 120 + i * 1.6))) * entre(ms, 260, 520)
      if (alto <= 0) continue
      cx.beginPath(); cx.moveTo(X + i * r * 0.27, Y - alto); cx.lineTo(X + i * r * 0.27, Y + alto); cx.stroke()
    }
    const n = ease(entre(ms, 380, 820)), h = ease(entre(ms, 640, 1050))
    cx.textAlign = 'center'; cx.textBaseline = 'alphabetic'
    cx.globalAlpha = n; cx.fillStyle = '#f3f5ee'
    cx.font = `800 ${S * 0.1}px "Bricolage Grotesque Variable", sans-serif`
    cx.fillText(nombre || 'JARVIS', X, Y + S * 0.225 + (1 - n) * S * 0.02)
    cx.globalAlpha = h; cx.fillStyle = '#9da394'
    cx.font = `500 ${Math.max(9, S * 0.024)}px "Instrument Sans Variable", sans-serif`
    cx.fillText(saludo.charAt(0) + saludo.slice(1).toLowerCase().replace(/, (\p{L})/u, (_, x: string) => `, ${x.toUpperCase()}`), X, Y + S * 0.275)
    cx.globalAlpha = 1
  },
}

export const INTROS: Intro[] = [corta, reactor, portal, cintas, cometa, matriz, rapida]

const CLAVE = 'jarvis-intro'

export function introPorId(id: string | null | undefined): Intro {
  return INTROS.find((i) => i.id === id) ?? corta
}

/** La intro que eligió el usuario (de fábrica, «Corta»). */
export function introElegida(): Intro {
  try { return introPorId(localStorage.getItem(CLAVE)) } catch { return corta }
}

/** ¿Ya eligió alguna vez? (si no, la ventana de elegir se abre sola una vez, después de actualizar). */
export function yaEligio(): boolean {
  try { return localStorage.getItem(CLAVE) !== null } catch { return true }
}

export function guardarIntro(id: IdIntro) {
  try { localStorage.setItem(CLAVE, id) } catch { /* sin almacenamiento */ }
}

export { nombreConPuntos }
