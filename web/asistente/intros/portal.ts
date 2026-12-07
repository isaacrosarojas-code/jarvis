import { azar, ease, easeIn, entre, cian, hielo, azul, halo, texto, nombreConPuntos, lema, type Intro } from './comun'

/**
 * «Portal» (~7,2 s), sacada cuadro por cuadro del video de referencia (arco de piedra en un bosque de noche):
 *
 *   0,0–1,8 s  bosque oscuro, un arco de piedra y chispas azules que flotan en su base.
 *   1,8–2,9 s  las chispas giran cada vez más rápido y el arco tiembla.
 *   2,9–3,6 s  el arco revienta: las piedras salen volando y caen.
 *   3,0–5,3 s  se abre un vórtice azul con brazos en espiral y un borde que chisporrotea.
 *   5,3–5,9 s  el vórtice crece hasta llenar la pantalla y todo se vuelve blanco.
 *   5,9–7,2 s  del blanco queda el núcleo encendido, el nombre se escribe y el saludo.
 */
const D = { gira: 1800, rompe: 2900, vortice: 3000, crece: 5300, blanco: 5750, revela: 6000, fin: 7200 }

type Piedra = { pts: [number, number][]; cx: number; cy: number; vx: number; vy: number; giro: number; tono: number }

export const portal: Intro = {
  id: 'portal',
  nombre: 'Portal',
  descripcion: 'Un arco de piedra en el bosque se rompe y abre un vórtice de energía azul.',
  duracion: D.fin,
  portada: 4300,
  crear: ({ nombre, saludo, mini }) => {
    const r = azar(11)
    // Piedras del arco, en unidades de S (el lado corto): 13 dovelas en el medio arco y 4 bloques por pilar.
    const ri = 0.19, ro = 0.26, piso = 0.3
    const piedras: Piedra[] = []
    const DOV = 13
    for (let i = 0; i < DOV; i++) {
      const a0 = Math.PI + (i / DOV) * Math.PI, a1 = Math.PI + ((i + 1) / DOV) * Math.PI
      const e = 0.004
      const pts: [number, number][] = [
        [Math.cos(a0 + e) * ri, Math.sin(a0 + e) * ri], [Math.cos(a0 + e) * ro, Math.sin(a0 + e) * ro],
        [Math.cos(a1 - e) * ro, Math.sin(a1 - e) * ro], [Math.cos(a1 - e) * ri, Math.sin(a1 - e) * ri],
      ]
      const am = (a0 + a1) / 2
      piedras.push({ pts, cx: Math.cos(am) * (ri + ro) / 2, cy: Math.sin(am) * (ri + ro) / 2, vx: Math.cos(am) * (0.5 + r() * 0.6), vy: Math.sin(am) * (0.5 + r() * 0.6) - 0.3, giro: (r() - 0.5) * 8, tono: r() })
    }
    for (const lado of [-1, 1]) {
      for (let j = 0; j < 4; j++) {
        const y0 = (j / 4) * piso + 0.003, y1 = ((j + 1) / 4) * piso - 0.003
        const x0 = lado * ri, x1 = lado * ro
        piedras.push({ pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, vx: lado * (0.4 + r() * 0.7), vy: -0.2 - r() * 0.5, giro: (r() - 0.5) * 7, tono: r() })
      }
    }
    // Chispas (luciérnagas azules) y pasto
    const NC = mini ? 60 : 170
    const chispas = Array.from({ length: NC }, () => ({ a: r() * Math.PI * 2, u: Math.sqrt(r()), f: 2 + r() * 6, v: 0.6 + r() * 1.2, z: r(), sal: 0.4 + r() * 1.6 }))
    const pasto = Array.from({ length: mini ? 40 : 110 }, () => ({ x: r(), h: 0.02 + r() * 0.07, inc: (r() - 0.5) * 0.5, f: r() * 6 }))
    const BRAZOS = 7

    return (cx, ms, W, H) => {
      const s = ms / 1000
      const S = Math.min(W, H)
      const X = W / 2, Y = H * 0.47
      const G = Y + piso * S

      // Fondo: bosque de noche (o el oscuro del final)
      cx.globalCompositeOperation = 'source-over'
      const fondo = cx.createLinearGradient(0, 0, 0, H)
      fondo.addColorStop(0, '#010305'); fondo.addColorStop(0.7, '#03080a'); fondo.addColorStop(1, '#050b07')
      cx.fillStyle = fondo
      cx.fillRect(0, 0, W, H)

      const luzChispas = ease(entre(ms, 200, D.rompe)) // cuánto alumbran las chispas antes del vórtice
      const vort = ms > D.vortice ? ease(entre(ms, D.vortice, D.vortice + 900)) : 0
      const crece = easeIn(entre(ms, D.crece, D.blanco))
      const Rv = S * 0.33 * vort * (1 + Math.sin(s * 3) * 0.01) + crece * Math.hypot(W, H)
      const fin = ms > D.revela

      if (!fin) {
        // Luz del portal sobre el piso y la niebla
        const luz = Math.max(luzChispas * 0.35, vort)
        const niebla = cx.createRadialGradient(X, G, 0, X, G, S * 0.9)
        niebla.addColorStop(0, `rgba(30,70,120,${0.32 * luz})`); niebla.addColorStop(0.5, `rgba(10,30,40,${0.25 + 0.1 * luz})`); niebla.addColorStop(1, 'rgba(0,0,0,0)')
        cx.fillStyle = niebla
        cx.fillRect(0, Y - S * 0.2, W, H)

        // Pasto que se mece, iluminado de azul cuando hay luz
        cx.lineCap = 'round'
        for (const p of pasto) {
          const px = p.x * W
          const cerca = 1 - Math.min(1, Math.abs(px - X) / (S * 0.8))
          cx.strokeStyle = `rgba(${18 + 40 * luz * cerca},${40 + 60 * luz * cerca},${30 + 90 * luz * cerca},0.9)`
          cx.lineWidth = mini ? 1 : 2
          const mece = Math.sin(s * 1.3 + p.f) * 0.15 + (vort > 0 ? (px < X ? -1 : 1) * 0.25 * vort : 0)
          cx.beginPath(); cx.moveTo(px, G + S * 0.02); cx.quadraticCurveTo(px + (p.inc + mece) * S * 0.03, G - p.h * S * 0.5, px + (p.inc + mece * 2) * S * 0.05, G - p.h * S); cx.stroke()
        }

        // El arco (antes de romperse tiembla; después, las piedras vuelan y caen)
        const tiembla = mini ? 0 : entre(ms, 2200, D.rompe) * S * 0.004
        const vuela = Math.max(0, (ms - D.rompe) / 1000)
        const desvanece = 1 - entre(ms, D.rompe + 500, D.rompe + 1500)
        if (desvanece > 0) {
          for (const p of piedras) {
            const dx = (Math.random() - 0.5) * tiembla, dy = (Math.random() - 0.5) * tiembla
            const ox = p.vx * vuela * S * 0.9, oy = (p.vy * vuela + 1.6 * vuela * vuela) * S * 0.9
            const ang = p.giro * vuela
            const c = Math.cos(ang), sn = Math.sin(ang)
            cx.beginPath()
            p.pts.forEach(([px, py], k) => {
              const lx = (px - p.cx) * S, ly = (py - p.cy) * S
              const x = X + p.cx * S + lx * c - ly * sn + ox + dx
              const y = Y + p.cy * S + lx * sn + ly * c + oy + dy
              if (k) cx.lineTo(x, y); else cx.moveTo(x, y)
            })
            cx.closePath()
            const t = p.tono
            cx.globalAlpha = desvanece
            cx.fillStyle = `rgb(${24 + t * 12},${30 + t * 16},${26 + t * 8})`
            cx.fill()
            cx.strokeStyle = `rgba(${90 + 120 * luz},${150 + 90 * luz},255,${0.12 + 0.5 * luz})`
            cx.lineWidth = 1
            cx.stroke()
            cx.globalAlpha = 1
          }
        }
      }

      cx.globalCompositeOperation = 'lighter'

      // El vórtice
      if (vort > 0 && !fin) {
        halo(cx, X, Y, Rv * 1.15, 'rgba(225,245,255,0.95)', azul(0.7))
        const rot = -s * 3.6
        for (const pasada of [0, 1]) {
          for (let b = 0; b < BRAZOS; b++) {
            cx.beginPath()
            for (let k = 0; k <= 36; k++) {
              const f = k / 36
              const rr = Rv * (0.06 + 0.98 * f)
              const a = (b / BRAZOS) * Math.PI * 2 + rot + Math.log(f + 0.08) * 2.6
              const x = X + Math.cos(a) * rr, y = Y + Math.sin(a) * rr
              if (k) cx.lineTo(x, y); else cx.moveTo(x, y)
            }
            cx.strokeStyle = pasada ? hielo(0.55) : azul(0.35)
            cx.lineWidth = pasada ? (mini ? 1 : 2) : S * (mini ? 0.02 : 0.03)
            cx.stroke()
          }
        }
        // Borde que chisporrotea
        const nb = mini ? 40 : 120
        for (let j = 0; j < nb; j++) {
          const a = (j / nb) * Math.PI * 2 + s * 0.8 + Math.random() * 0.05
          const rr = Rv * (0.96 + Math.random() * 0.14)
          const x = X + Math.cos(a) * rr, y = Y + Math.sin(a) * rr
          cx.fillStyle = Math.random() < 0.3 ? hielo(0.95) : cian(0.7)
          const t = Math.random() * (mini ? 1.5 : 3) + 0.5
          cx.fillRect(x - t / 2, y - t / 2, t, t)
        }
        // Rayos cortos en el borde
        cx.strokeStyle = hielo(0.7); cx.lineWidth = 1
        for (let j = 0; j < (mini ? 3 : 8); j++) {
          let a = Math.random() * Math.PI * 2, rr = Rv * 0.98
          cx.beginPath(); cx.moveTo(X + Math.cos(a) * rr, Y + Math.sin(a) * rr)
          for (let k = 0; k < 4; k++) { a += (Math.random() - 0.5) * 0.12; rr += Rv * (Math.random() * 0.06); cx.lineTo(X + Math.cos(a) * rr, Y + Math.sin(a) * rr) }
          cx.stroke()
        }
      }

      // Las chispas: flotan en la base del arco, giran, salen disparadas al romperse y orbitan el vórtice
      if (!fin) {
        const visibles = entre(ms, 150, 2400)
        const giro = ms > D.gira ? Math.pow((ms - D.gira) / 1000, 2) * 2.2 : 0
        chispas.forEach((c, i) => {
          if (i / NC > visibles) return
          let x: number, y: number
          if (ms < D.rompe) {
            const juntar = entre(ms, D.gira, D.rompe)
            const rr = S * ri * 0.9 * (c.u * (1 - juntar) + 0.85 * juntar)
            const a = c.a + giro * c.v
            x = X + Math.cos(a) * rr * (1 - juntar * 0.1)
            y = Y + S * 0.12 * (1 - juntar) + Math.sin(a) * rr * (0.55 + juntar * 0.45) - ((s * 0.02 * c.v) % 0.08) * S * (1 - juntar)
          } else {
            const a = c.a + giro * c.v
            const rr = Math.max(Rv * (0.9 + c.z * 0.4), S * ri * 0.85 + (ms - D.rompe) / 1000 * S * c.sal * (1 - vort))
            x = X + Math.cos(a) * rr; y = Y + Math.sin(a) * rr
          }
          const brillo = 0.45 + 0.55 * Math.abs(Math.sin(s * c.f + i))
          halo(cx, x, y, S * (mini ? 0.012 : 0.009) * (1 + c.z), hielo(0.9 * brillo), cian(0.5 * brillo))
        })
      }

      // Blanco
      const blanco = ms < D.blanco ? easeIn(entre(ms, D.crece, D.blanco)) : 1 - ease(entre(ms, D.revela - 100, D.revela + 900))
      if (blanco > 0) {
        cx.globalCompositeOperation = 'source-over'
        cx.fillStyle = `rgba(240,250,255,${blanco})`
        cx.fillRect(0, 0, W, H)
      }

      // Lo que queda: el núcleo, el nombre y el saludo
      if (fin) {
        const p = entre(ms, D.revela, D.fin)
        cx.globalCompositeOperation = 'lighter'
        const rn = S * (0.07 + Math.sin(s * 5) * 0.003)
        halo(cx, X, Y - S * 0.05, rn * 4, hielo(0.95), cian(0.5))
        cx.strokeStyle = cian(0.6 * ease(p * 2)); cx.lineWidth = 1.5
        cx.beginPath(); cx.arc(X, Y - S * 0.05, rn * 2.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ease(p * 1.6)); cx.stroke()
        texto(cx, nombreConPuntos(nombre), X, Y + S * 0.2, { tam: S * 0.06, peso: 800, espacio: 0.3, color: '#eafdff', brillo: '#3ee0ff', p: entre(ms, D.revela + 200, D.revela + 900) })
        texto(cx, lema(nombre), X, Y + S * 0.26, { tam: S * 0.016, fuente: "'JetBrains Mono', monospace", espacio: 0.3, color: 'rgba(160,230,255,.8)', p: entre(ms, D.revela + 600, D.revela + 1100) })
        texto(cx, saludo, X, Y + S * 0.31, { tam: S * 0.022, espacio: 0.25, color: '#ffd38a', brillo: 'rgba(255,180,70,.7)', p: entre(ms, D.revela + 800, D.fin - 100) })
      }
      cx.globalCompositeOperation = 'source-over'
    }
  },
}
