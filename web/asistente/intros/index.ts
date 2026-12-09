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

export const INTROS: Intro[] = [reactor, portal, cintas, cometa, matriz, rapida]

const CLAVE = 'jarvis-intro'

export function introPorId(id: string | null | undefined): Intro {
  return INTROS.find((i) => i.id === id) ?? reactor
}

/** La intro que eligió el usuario (de fábrica, «Reactor»). */
export function introElegida(): Intro {
  try { return introPorId(localStorage.getItem(CLAVE)) } catch { return reactor }
}

/** ¿Ya eligió alguna vez? (si no, la ventana de elegir se abre sola una vez, después de actualizar). */
export function yaEligio(): boolean {
  try { return localStorage.getItem(CLAVE) !== null } catch { return true }
}

export function guardarIntro(id: IdIntro) {
  try { localStorage.setItem(CLAVE, id) } catch { /* sin almacenamiento */ }
}

export { nombreConPuntos }
