import { useEffect, useRef } from 'react'
import { accentFor, enCalma, noSeVe, useStore } from '../store'
import { esLigero } from '../lib/ligero'
import { MotorGL, hexARgb } from '../estilos/motor'
import type { Estilo } from '../estilos'

/**
 * El núcleo realista (estilos/): pinta el estilo elegido a pantalla completa en la tarjeta de video, detrás de todo,
 * en el lugar de la escena 3D clásica. Lee el estado y el volumen del store en cada cuadro (sin React) y los pasa
 * suavizados al sombreador.
 *
 * Para no calentar la computadora: dibuja a menos resolución que la pantalla y la ajusta sola según lo que tarda cada
 * cuadro (entre 35 % y 85 %); en modo ligero va a 30 cuadros; escondido junto al reloj no dibuja. Si el estilo no
 * compila en esa tarjeta, avisa con `alFallar` y la cara vuelve al clásico.
 */
export function Orbe({ estilo, alFallar }: { estilo: Estilo; alFallar: (error: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    let motor: MotorGL
    try { motor = new MotorGL(cv) } catch (e) { alFallar(String(e)); return }
    const pr = motor.programa(estilo)
    if (typeof pr === 'string') { alFallar(pr); return }
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

    let escala = esLigero() ? 0.45 : 0.65
    let raf = 0
    let prev = performance.now()
    let ultimoDibujo = 0
    let medio = 16.7
    const t0 = performance.now()
    const v = { voz: 0, activo: 0, escucha: 0, piensa: 0, habla: 0, color: [0.15, 0.82, 1] as [number, number, number] }
    const suave = (a: number, b: number, k: number) => a + (b - a) * k

    const medir = () => {
      const w = Math.max(160, Math.round(window.innerWidth * escala))
      const h = Math.max(90, Math.round(window.innerHeight * escala))
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h }
    }
    medir()
    window.addEventListener('resize', medir)

    const cuadro = (ahora: number) => {
      raf = requestAnimationFrame(cuadro)
      const st = useStore.getState()
      if (noSeVe(st) || motor.perdido()) return
      if ((esLigero() || enCalma(st)) && ahora - ultimoDibujo < 31) return
      const dt = Math.min(0.1, (ahora - prev) / 1000)
      prev = ahora
      ultimoDibujo = ahora
      const ph = st.phase
      const k = Math.min(1, dt * 3)
      v.activo = suave(v.activo, ph === 'dormant' || ph === 'offline' ? 0 : 1, k)
      v.escucha = suave(v.escucha, ph === 'listening' || ph === 'waking' ? 1 : 0, k)
      v.piensa = suave(v.piensa, ph === 'thinking' || ph === 'tooling' ? 1 : 0, k)
      v.habla = suave(v.habla, ph === 'speaking' ? 1 : 0, k)
      v.voz = suave(v.voz, st.level, Math.min(1, dt * 10))
      const c = hexARgb(accentFor(ph, st.ui))
      v.color = [suave(v.color[0], c[0], k), suave(v.color[1], c[1], k), suave(v.color[2], c[2], k)]
      motor.pintar(estilo, { tiempo: quieto ? 4 : (ahora - t0) / 1000, ...v })
      // Ajuste de resolución según el ritmo real de cuadros: si la tarjeta no llega, baja; si sobra, sube despacio.
      const meta = esLigero() ? 34 : 17.5
      medio = medio * 0.92 + dt * 1000 * 0.08
      if (medio > meta * 1.35 && escala > 0.35) { escala = Math.max(0.35, escala - 0.05); medio = meta; medir() }
      else if (medio < meta * 1.05 && escala < (esLigero() ? 0.55 : 0.85)) { escala = Math.min(0.85, escala + 0.005); medir() }
    }
    raf = requestAnimationFrame(cuadro)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', medir)
      motor.gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [estilo, alFallar])

  return <canvas ref={ref} className="orbe" aria-hidden="true" />
}
