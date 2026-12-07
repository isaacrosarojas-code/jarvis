import { azar, ease, entre, cian, hielo, type Intro } from './comun'

/**
 * «Reactor» (~9,2 s), la entrada de siempre, al compás de sfx.bootSequence(): ignición con destello anamórfico y
 * partículas en espiral (0–2,2 s), golpe del núcleo y anillos (2,2–4,6), escaneo con radar y rejilla (4,6–6,9), carga
 * con temblor (6,9–8,4) y en línea: destello blanco y onda expansiva. El texto (registro, módulos, porcentaje, saludo)
 * lo pone Boot.tsx encima, en HTML.
 */
export const T = { nucleo: 2200, escaneo: 4600, carga: 6900, impacto: 8400, fin: 9200 }
const ambar = (a: number) => `rgba(255,181,71,${a})`

export const reactor: Intro = {
  id: 'reactor',
  nombre: 'Reactor',
  descripcion: 'El clásico: el núcleo se enciende, los anillos cargan energía y estalla en luz.',
  duracion: T.fin,
  portada: 7600,
  crear: ({ mini }) => {
    const r = azar(7)
    const N = mini ? 260 : 900
    const P = Array.from({ length: N }, (_, i) => ({
      a: r() * Math.PI * 2, r0: 0.55 + r() * 0.6, v: 0.6 + r() * 0.9, giro: (r() < 0.5 ? -1 : 1) * (1.2 + r() * 1.6), z: r(), d: (i % 7) / 7, sal: 0.6 + r() * 1.4,
    }))
    let ultimo = -1
    return (cx, ms, W, H) => {
      const s = ms / 1000
      if (ms < ultimo) { cx.globalCompositeOperation = 'source-over'; cx.fillStyle = '#010409'; cx.fillRect(0, 0, W, H) }
      ultimo = ms
      cx.globalCompositeOperation = 'source-over'
      cx.fillStyle = ms < T.impacto ? 'rgba(1,4,9,0.32)' : 'rgba(1,4,9,0.2)'
      cx.fillRect(0, 0, W, H)

      const carga = entre(ms, T.carga, T.impacto)
      const golpe = entre(ms, T.impacto, T.impacto + 600)
      const tiembla = mini ? 0 : carga * carga * 3 + (ms > T.impacto ? (1 - golpe) * 14 : 0)
      const X = W / 2 + (Math.random() - 0.5) * tiembla
      const Y = H / 2 - H * 0.04 + (Math.random() - 0.5) * tiembla
      const R = Math.min(W, H) * 0.3
      cx.globalCompositeOperation = 'lighter'

      // 1 · Destello anamórfico
      const fl = ms < T.nucleo ? ease(entre(ms, 150, 1100)) * (1 - entre(ms, 1600, T.nucleo) * 0.6) : ms > T.impacto ? 1 - golpe : 0.25
      if (fl > 0.01) {
        const ancho = W * 0.5 * fl
        for (const [grosor, alfa] of [[22, 0.05], [8, 0.12], [2.2, 0.7]] as const) {
          const g = cx.createLinearGradient(X - ancho, 0, X + ancho, 0)
          g.addColorStop(0, cian(0)); g.addColorStop(0.5, hielo(alfa * fl)); g.addColorStop(1, cian(0))
          cx.fillStyle = g
          cx.fillRect(X - ancho, Y - grosor / 2, ancho * 2, grosor)
        }
      }

      // 2 · Partículas
      const imp = ms > T.impacto
      for (const p of P) {
        let rr: number, a: number
        if (!imp) {
          const llega = ease(entre(ms, 300 + p.d * 900, 2200 + p.d * 500) * p.v)
          rr = R * (0.35 + p.r0 * 3.2 * (1 - llega))
          const orbita = ms > T.nucleo ? ((ms - T.nucleo) / 1000) * (0.4 + carga * 3.5) * p.giro * 0.35 : 0
          a = p.a + llega * p.giro + orbita
          if (ms > T.nucleo) rr = R * (0.42 + p.z * 0.75) * (1 - carga * 0.35)
        } else {
          rr = R * (0.42 + p.z * 0.75) * 0.65 + golpe * Math.max(W, H) * p.sal
          a = p.a + p.giro * 1.5
        }
        const tam = 0.6 + p.z * 1.8
        cx.fillStyle = p.d > 0.85 ? ambar(0.8) : p.z > 0.7 ? hielo(0.85) : cian(0.55 + p.z * 0.4)
        cx.fillRect(X + Math.cos(a) * rr, Y + Math.sin(a) * rr * 0.92, tam, tam)
      }

      // 3 · El núcleo
      const nace = ease(entre(ms, 0, 900))
      const slam = entre(ms, T.nucleo, T.nucleo + 500)
      const brillo = (ms < T.nucleo ? nace * 0.45 : 0.75 + carga * 0.6) + (ms > T.nucleo && ms < T.nucleo + 500 ? (1 - slam) * 1.2 : 0) + (imp ? (1 - golpe) * 2 : 0)
      const rn = R * (0.05 + (ms > T.nucleo ? 0.12 : 0.05 * nace) + carga * 0.08 + Math.sin(s * 9) * 0.004)
      const h = cx.createRadialGradient(X, Y, 0, X, Y, rn * 6)
      h.addColorStop(0, hielo(Math.min(1, brillo)))
      h.addColorStop(0.18, cian(Math.min(1, brillo * 0.75)))
      h.addColorStop(0.5, cian(brillo * 0.12))
      h.addColorStop(1, cian(0))
      cx.fillStyle = h
      cx.beginPath(); cx.arc(X, Y, rn * 6, 0, Math.PI * 2); cx.fill()
      if (carga > 0.2 && !imp) {
        const o = carga * 6
        for (const [dx, col] of [[-o, 'rgba(255,60,90,0.25)'], [o, 'rgba(60,140,255,0.25)']] as const) {
          cx.strokeStyle = col; cx.lineWidth = 2
          cx.beginPath(); cx.arc(X + dx, Y, rn * 1.6, 0, Math.PI * 2); cx.stroke()
        }
      }

      // 4 · Anillos
      if (ms > T.nucleo) {
        const vel = 1 + carga * carga * 9
        const anillos: [number, number, number, number, number][] = [
          [0.34, 3, 0, 0.5, 1], [0.48, 1, 4, -0.3, 0], [0.62, 6, 40, 0.8, 0], [0.74, 1.4, 0, -0.2, 1],
          [0.86, 2, 120, 0.35, 2], [1.0, 1, 2, -0.12, 0], [1.12, 3, 220, 0.6, 0],
        ]
        anillos.forEach(([rr, gr, guion, giro, col], i) => {
          const dib = ease(entre(ms, T.nucleo + 80 + i * 140, T.nucleo + 700 + i * 140))
          if (dib <= 0) return
          const rad = R * rr * (imp ? 1 + golpe * 1.6 : 1)
          const alfa = (imp ? 1 - golpe : 1) * (0.45 + carga * 0.4)
          cx.strokeStyle = col === 2 ? ambar(alfa) : col === 1 ? hielo(alfa) : cian(alfa)
          cx.lineWidth = gr * (mini ? 0.6 : 1)
          cx.setLineDash(guion ? [guion * (mini ? 0.4 : 1), guion * 0.6 * (mini ? 0.4 : 1)] : [])
          const ang = (s - T.nucleo / 1000) * giro * vel
          cx.beginPath(); cx.arc(X, Y, rad, ang, ang + Math.PI * 2 * dib); cx.stroke()
        })
        cx.setLineDash([])
        const marcas = ease(entre(ms, T.nucleo + 900, T.nucleo + 1600))
        if (marcas > 0 && !imp) {
          const rot = s * 0.15 * vel
          for (let i = 0; i < 120 * marcas; i++) {
            const a = (i / 120) * Math.PI * 2 + rot
            const l = i % 10 === 0 ? R * 0.05 : R * 0.02
            cx.strokeStyle = i % 10 === 0 ? hielo(0.7) : cian(0.4); cx.lineWidth = 1
            cx.beginPath()
            cx.moveTo(X + Math.cos(a) * R * 1.22, Y + Math.sin(a) * R * 1.22)
            cx.lineTo(X + Math.cos(a) * (R * 1.22 - l), Y + Math.sin(a) * (R * 1.22 - l))
            cx.stroke()
          }
        }
        const hx = ease(entre(ms, T.nucleo + 300, T.nucleo + 1100))
        if (hx > 0 && !imp) {
          cx.strokeStyle = hielo(0.5 * hx); cx.lineWidth = 1.5
          cx.beginPath()
          for (let k = 0; k <= 6; k++) {
            const a = (k / 6) * Math.PI * 2 + Math.PI / 6 - s * 0.2
            const px = X + Math.cos(a) * R * 0.24 * hx, py = Y + Math.sin(a) * R * 0.24 * hx
            if (k) cx.lineTo(px, py); else cx.moveTo(px, py)
          }
          cx.stroke()
        }
      }

      // 5 · Escaneo
      const esc = entre(ms, T.escaneo, T.carga + 600)
      if (esc > 0 && !imp) {
        const a = s * 3.2
        const g = cx.createConicGradient ? cx.createConicGradient(a, X, Y) : null
        if (g) {
          g.addColorStop(0, cian(0.28)); g.addColorStop(0.08, cian(0)); g.addColorStop(1, cian(0))
          cx.fillStyle = g
          cx.beginPath(); cx.arc(X, Y, R * 1.12, 0, Math.PI * 2); cx.arc(X, Y, R * 0.36, 0, Math.PI * 2, true); cx.fill('evenodd')
        }
        const piso = ease(entre(ms, T.escaneo, T.escaneo + 900))
        const hor = H * 0.8
        cx.strokeStyle = cian(0.14 * piso); cx.lineWidth = 1
        for (let i = -12; i <= 12; i++) { cx.beginPath(); cx.moveTo(X + i * 18, hor); cx.lineTo(X + i * W * 0.12, H + 40); cx.stroke() }
        for (let j = 0; j < 8; j++) {
          const yy = hor + Math.pow(j / 8, 1.8) * (H - hor + 40) + ((s * 30) % 12)
          cx.beginPath(); cx.moveTo(0, yy); cx.lineTo(W, yy); cx.stroke()
        }
      }

      // 6 · Impacto
      if (imp) {
        for (let k = 0; k < 3; k++) {
          const p = entre(ms, T.impacto + k * 110, T.impacto + 900 + k * 110)
          if (p <= 0 || p >= 1) continue
          cx.strokeStyle = k === 2 ? ambar((1 - p) * 0.8) : hielo((1 - p) * 0.9)
          cx.lineWidth = 3 + (1 - p) * 10
          cx.beginPath(); cx.arc(X, Y, R * 0.3 + p * Math.max(W, H) * 0.8, 0, Math.PI * 2); cx.stroke()
        }
        cx.globalCompositeOperation = 'source-over'
        cx.fillStyle = `rgba(235,253,255,${Math.max(0, 0.9 - golpe * 1.6)})`
        cx.fillRect(0, 0, W, H)
      }
      cx.globalCompositeOperation = 'source-over'
    }
  },
}
