import { azar, ease, entre, mezcla, rgba, halo, texto, nombreConPuntos, lema, type Intro } from './comun'

/**
 * «Cometa dorado» (~6,2 s), del cierre del video de referencia (la estela de fuego dorada):
 *
 *   0,3–2,6 s  un cometa de fuego cruza en diagonal desde arriba a la derecha, dejando estela y chispas.
 *   2,6–3,1 s  choca en el centro: destello dorado, ondas y brasas que salen volando.
 *   3,0–4,6 s  las brasas vuelven y giran en un anillo que se enfría de oro a azul: nace el núcleo de JARVIS.
 *   4,2–6,2 s  el nombre, el lema y el saludo.
 */
const D = { cruza: 300, choca: 2600, anillo: 3000, enfria: 3400, nombre: 4200, fin: 6200 }

type Chispa = { x: number; y: number; vx: number; vy: number; vida: number; max: number }

export const cometa: Intro = {
  id: 'cometa',
  nombre: 'Cometa dorado',
  descripcion: 'Un cometa de fuego cruza la pantalla, choca y sus brasas forman el núcleo.',
  duracion: D.fin,
  portada: 2300,
  crear: ({ nombre, saludo, mini }) => {
    const r = azar(5)
    const brasas = Array.from({ length: mini ? 90 : 260 }, () => ({ a: r() * Math.PI * 2, sal: 0.3 + r() * 1.2, z: r(), giro: 0.6 + r() * 1.2 }))
    let chispas: Chispa[] = []
    let ultimo = -1
    const MAX = mini ? 120 : 420

    // Recorrido del cometa (en unidades de pantalla 0–1)
    const cabeza = (p: number) => {
      const q = Math.min(1, Math.max(0, p))
      const a = (1 - q) * (1 - q), b = 2 * (1 - q) * q, c = q * q
      return { x: a * 1.15 + b * 0.92 + c * 0.5, y: a * -0.12 + b * 0.35 + c * 0.47 }
    }

    return (cx, ms, W, H) => {
      const s = ms / 1000
      const S = Math.min(W, H)
      if (ms < ultimo || ultimo < 0) { chispas = []; cx.globalCompositeOperation = 'source-over'; cx.fillStyle = '#030201'; cx.fillRect(0, 0, W, H) }
      const dt = Math.min(0.05, Math.max(0, (ms - Math.max(0, ultimo)) / 1000))
      ultimo = ms
      // Estela: borrar con negro cálido translúcido
      cx.globalCompositeOperation = 'source-over'
      cx.fillStyle = ms < D.choca ? 'rgba(3,2,1,0.22)' : 'rgba(2,3,6,0.3)'
      cx.fillRect(0, 0, W, H)

      const X = W / 2, Y = H * 0.47
      const enfria = ease(entre(ms, D.enfria, D.nombre + 300))
      // oro (255,170,60) → azul hielo (62,224,255)
      const col = (a: number, k = enfria) => rgba(mezcla(255, 62, k), mezcla(170, 224, k), mezcla(60, 255, k), a)
      cx.globalCompositeOperation = 'lighter'

      // Resplandor lejano antes de que aparezca
      halo(cx, W * 1.02, -H * 0.05, S * 0.5 * (1 - entre(ms, D.cruza + 600, D.choca)), rgba(255, 190, 90, 0.25), rgba(255, 120, 30, 0.08))

      // 1 · El cometa
      const p = ease(entre(ms, D.cruza, D.choca))
      if (ms < D.choca + 80 && ms > D.cruza) {
        const ESTELA = 26
        for (let pasada = 0; pasada < 2; pasada++) {
          for (let k = 0; k < ESTELA; k++) {
            const a = cabeza(p - k * 0.018), b = cabeza(p - (k + 1) * 0.018)
            const f = 1 - k / ESTELA
            cx.strokeStyle = pasada ? rgba(255, 240, 200, 0.8 * f) : rgba(255, 140 + 60 * f, 40, 0.18 * f)
            cx.lineWidth = (pasada ? S * 0.008 : S * 0.06) * f + 1
            cx.lineCap = 'round'
            cx.beginPath(); cx.moveTo(a.x * W, a.y * H); cx.lineTo(b.x * W, b.y * H); cx.stroke()
          }
        }
        const h = cabeza(p)
        halo(cx, h.x * W, h.y * H, S * 0.07, rgba(255, 250, 225, 1), rgba(255, 170, 60, 0.6))
        // chispas que se desprenden
        const nuevas = mini ? 3 : 9
        const atras = cabeza(p - 0.02)
        for (let i = 0; i < nuevas && chispas.length < MAX; i++) {
          const dx = (h.x - atras.x) * W, dy = (h.y - atras.y) * H
          chispas.push({ x: h.x * W, y: h.y * H, vx: -dx * (2 + Math.random() * 4) + (Math.random() - 0.5) * S * 0.4, vy: -dy * (2 + Math.random() * 4) + (Math.random() - 0.5) * S * 0.4, vida: 0, max: 0.4 + Math.random() * 0.7 })
        }
      }

      // 2 · El choque
      if (ms >= D.choca) {
        const g = entre(ms, D.choca, D.choca + 700)
        if (ms < D.choca + 60) {
          for (let i = 0; i < (mini ? 40 : 140) && chispas.length < MAX; i++) {
            const a = Math.random() * Math.PI * 2, v = S * (0.3 + Math.random() * 1.4)
            chispas.push({ x: X, y: Y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vida: 0, max: 0.5 + Math.random() * 0.9 })
          }
        }
        for (let k = 0; k < 3; k++) {
          const q = entre(ms, D.choca + k * 120, D.choca + 900 + k * 120)
          if (q <= 0 || q >= 1) continue
          cx.strokeStyle = rgba(255, 200, 110, (1 - q) * 0.8)
          cx.lineWidth = 2 + (1 - q) * 8
          cx.beginPath(); cx.arc(X, Y, S * 0.05 + q * Math.max(W, H) * 0.7, 0, Math.PI * 2); cx.stroke()
        }
        if (g < 1) {
          cx.globalCompositeOperation = 'source-over'
          cx.fillStyle = rgba(255, 236, 200, (1 - g) * 0.75)
          cx.fillRect(0, 0, W, H)
          cx.globalCompositeOperation = 'lighter'
        }
      }

      // Chispas (física sencilla: van frenando y caen un poco)
      chispas = chispas.filter((c) => (c.vida += dt) < c.max)
      for (const c of chispas) {
        const ox = c.x, oy = c.y
        c.vx *= 1 - dt * 1.8; c.vy = c.vy * (1 - dt * 1.8) + S * 0.6 * dt
        c.x += c.vx * dt; c.y += c.vy * dt
        const f = 1 - c.vida / c.max
        cx.strokeStyle = rgba(255, 120 + 120 * f, 40 + 80 * f * f, f)
        cx.lineWidth = 1 + f * 1.5
        cx.beginPath(); cx.moveTo(ox, oy); cx.lineTo(c.x, c.y); cx.stroke()
      }

      // 3 · Las brasas forman el anillo y se enfrían hasta el azul de JARVIS
      if (ms > D.choca) {
        const sale = ease(entre(ms, D.choca, D.choca + 500))
        const vuelve = ease(entre(ms, D.anillo, D.anillo + 1100))
        for (const b of brasas) {
          const lejos = S * (0.1 + b.sal * 0.55) * sale * (1 - vuelve)
          const anillo = S * (0.2 + b.z * 0.05) * vuelve
          const rr = lejos + anillo
          const a = b.a + (ms - D.choca) / 1000 * b.giro * (0.6 + vuelve * 1.4)
          const t = 0.8 + b.z * 1.8
          cx.fillStyle = b.z > 0.75 ? rgba(255, 250, 230, 0.9) : col(0.55 + b.z * 0.4)
          cx.fillRect(X + Math.cos(a) * rr, Y + Math.sin(a) * rr, t, t)
        }
        const nucleo = ease(entre(ms, D.anillo, D.nombre))
        halo(cx, X, Y, S * (0.05 + 0.05 * nucleo + Math.sin(s * 6) * 0.003) * 3, rgba(255, 250, 235, 0.9 * nucleo + 0.2), col(0.55))
        if (vuelve > 0.6) {
          cx.strokeStyle = col(0.5 * vuelve); cx.lineWidth = 1.5
          cx.beginPath(); cx.arc(X, Y, S * 0.27, s * 0.5, s * 0.5 + Math.PI * 2 * ease((vuelve - 0.6) / 0.4)); cx.stroke()
        }
      }

      // 4 · El nombre
      if (ms > D.nombre) {
        texto(cx, nombreConPuntos(nombre), X, Y + S * 0.36, { tam: S * 0.06, peso: 800, espacio: 0.3, color: '#f6fdff', brillo: col(0.8), p: entre(ms, D.nombre, D.nombre + 700) })
        texto(cx, lema(nombre), X, Y + S * 0.415, { tam: S * 0.016, fuente: "'JetBrains Mono', monospace", espacio: 0.3, color: 'rgba(170,230,255,.8)', p: entre(ms, D.nombre + 500, D.nombre + 1000) })
        texto(cx, saludo, X, Y + S * 0.46, { tam: S * 0.022, espacio: 0.25, color: '#ffd38a', brillo: 'rgba(255,180,70,.6)', p: entre(ms, D.nombre + 800, D.fin - 200) })
      }
      cx.globalCompositeOperation = 'source-over'
    }
  },
}
