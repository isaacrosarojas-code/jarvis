import { azar, ease, entre, mezcla, cian, hielo, azul, halo, texto, nombreConPuntos, type Intro } from './comun'

/**
 * «Cintas de luz» (~7,8 s), sacada cuadro por cuadro del video de referencia (la web del lirio de luz):
 *
 *   0,4–3,0 s  decenas de hilos de luz azul y blanca entran ondulando desde la izquierda, como seda.
 *   3,0–4,3 s  los hilos se juntan en un solo haz que se curva hacia arriba en el centro.
 *   4,3–5,8 s  en la punta del haz se abre una flor de luz.
 *   5,0–7,8 s  un marco de visor encierra la flor, salen líneas hacia las etiquetas y se escribe el nombre a la
 *              izquierda (como «I RENDER THE UNSEEN»); abajo, el saludo.
 */
const D = { entra: 400, junta: 3000, haz: 4300, flor: 4300, hud: 5000, saludo: 6500, fin: 7800 }

export const cintas: Intro = {
  id: 'cintas',
  nombre: 'Cintas de luz',
  descripcion: 'Hilos de luz entran como seda, se vuelven un haz y se abre una flor con su nombre.',
  duracion: D.fin,
  portada: 6200,
  crear: ({ nombre, saludo, mini }) => {
    const r = azar(23)
    const N = mini ? 16 : 36
    const hilos = Array.from({ length: N }, (_, i) => ({
      A: 0.05 + r() * 0.17, f: 0.6 + r() * 1.3, fase: r() * 6.28, w: 0.8 + r() * 1.6, abre: (r() - 0.5) * 0.09,
      tipo: i % 6 === 0 ? 2 : i % 3 === 0 ? 1 : 0, // 2 blanco, 1 cian, 0 azul
      retraso: r() * 0.35,
    }))
    const estrellas = Array.from({ length: mini ? 30 : 90 }, () => ({ x: r(), y: r(), b: r() }))
    const PUNTOS = mini ? 50 : 90

    return (cx, ms, W, H) => {
      const s = ms / 1000
      const S = Math.min(W, H)
      cx.globalCompositeOperation = 'source-over'
      cx.fillStyle = '#010307'
      cx.fillRect(0, 0, W, H)
      for (const e of estrellas) { cx.fillStyle = `rgba(150,200,255,${0.15 + e.b * 0.3})`; cx.fillRect(e.x * W, e.y * H, 1, 1) }

      const F = { x: W * 0.62, y: H * 0.4 } // donde nace la flor
      const m = ease(entre(ms, D.junta, D.haz)) // 0 seda suelta → 1 un solo haz
      const desvanece = 1 - entre(ms, D.fin - 600, D.fin) * 0.4

      // El haz: de abajo a la izquierda, se curva y sube hasta la flor (curva cuadrática)
      const P0 = { x: -W * 0.05, y: H * 0.95 }, P1 = { x: F.x, y: H * 1.02 }, P2 = F
      const enHaz = (u: number) => {
        const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u
        const x = a * P0.x + b * P1.x + c * P2.x, y = a * P0.y + b * P1.y + c * P2.y
        const dx = 2 * (1 - u) * (P1.x - P0.x) + 2 * u * (P2.x - P1.x), dy = 2 * (1 - u) * (P1.y - P0.y) + 2 * u * (P2.y - P1.y)
        const l = Math.hypot(dx, dy) || 1
        return { x, y, nx: -dy / l, ny: dx / l }
      }

      cx.globalCompositeOperation = 'lighter'
      cx.lineCap = 'round'; cx.lineJoin = 'round'

      // Brillo ancho del haz cuando ya se juntó
      if (m > 0.3) {
        for (const [ancho, a] of [[S * 0.09, 0.05], [S * 0.035, 0.12], [S * 0.01, 0.5]] as const) {
          cx.beginPath()
          for (let k = 0; k <= 40; k++) { const p = enHaz(k / 40); if (k) cx.lineTo(p.x, p.y); else cx.moveTo(p.x, p.y) }
          cx.strokeStyle = hielo(a * (m - 0.3) / 0.7 * desvanece)
          cx.lineWidth = ancho
          cx.stroke()
        }
      }

      // Los hilos
      for (const h of hilos) {
        const cabeza = ease(entre(ms, D.entra + h.retraso * 1000, D.junta - 300 + h.retraso * 600)) * 1.15
        if (cabeza <= 0) continue
        cx.beginPath()
        for (let k = 0; k <= PUNTOS; k++) {
          const u = k / PUNTOS
          if (u > cabeza) break
          // Seda: ondas que viajan y se abren hacia la derecha
          const env = Math.sin(Math.min(1, u * 1.2) * Math.PI) * 0.8 + 0.2
          const sx = -W * 0.05 + u * W * 1.1
          const sy = H * 0.55 + S * h.A * Math.sin(u * h.f * 6.28 + h.fase + s * h.w) * env + S * 0.06 * Math.sin(u * 3 + s * 0.7) + S * h.abre * u * 4
          // Haz: todos sobre la misma curva, con una separación que se cierra
          const p = enHaz(u)
          const sep = S * h.abre * (1 - m) * 0.6 + S * h.abre * 0.06 * Math.sin(s * 3 + u * 9)
          const x = mezcla(sx, p.x + p.nx * sep, m), y = mezcla(sy, p.y + p.ny * sep, m)
          if (k) cx.lineTo(x, y); else cx.moveTo(x, y)
        }
        const a = (h.tipo === 2 ? 0.75 : h.tipo === 1 ? 0.45 : 0.32) * desvanece
        cx.strokeStyle = h.tipo === 2 ? hielo(a) : h.tipo === 1 ? cian(a) : azul(a + 0.1)
        cx.lineWidth = (h.tipo === 2 ? 1.1 : 1.6) * (mini ? 0.7 : 1)
        cx.stroke()
      }

      // La flor de luz
      const abre = ease(entre(ms, D.flor, D.flor + 1500))
      if (abre > 0) {
        const L = S * 0.2 * (0.35 + 0.65 * abre)
        halo(cx, F.x, F.y, L * 1.4, hielo(0.5 * abre), cian(0.25 * abre))
        const giro = Math.sin(s * 0.8) * 0.08
        const petalos = [
          // ángulo (desde arriba), abertura, delante (más blanco)
          [-2.0, 1, 0], [2.0, 1, 0], [0, 0.6, 0], [-1.1, 1, 1], [1.1, 1, 1], [-0.35, 0.8, 1], [0.4, 0.8, 1],
        ] as const
        for (const [ang, ab, delante] of petalos) {
          const a = -Math.PI / 2 + ang * (0.25 + 0.75 * abre) * ab * 0.55 + giro
          const l = L * (delante ? 1 : 0.85) * (0.9 + 0.1 * Math.sin(s * 1.5 + ang))
          const tx = F.x + Math.cos(a) * l, ty = F.y + Math.sin(a) * l
          const nx = -Math.sin(a), ny = Math.cos(a)
          const anchoP = l * 0.32
          const c1 = { x: F.x + Math.cos(a) * l * 0.45 + nx * anchoP, y: F.y + Math.sin(a) * l * 0.45 + ny * anchoP }
          const c2 = { x: F.x + Math.cos(a) * l * 0.45 - nx * anchoP, y: F.y + Math.sin(a) * l * 0.45 - ny * anchoP }
          cx.beginPath()
          cx.moveTo(F.x, F.y)
          cx.quadraticCurveTo(c1.x, c1.y, tx, ty)
          cx.quadraticCurveTo(c2.x, c2.y, F.x, F.y)
          const g = cx.createLinearGradient(F.x, F.y, tx, ty)
          g.addColorStop(0, delante ? hielo(0.55 * abre) : cian(0.35 * abre))
          g.addColorStop(0.6, delante ? cian(0.35 * abre) : azul(0.3 * abre))
          g.addColorStop(1, hielo((delante ? 0.6 : 0.3) * abre))
          cx.fillStyle = g
          cx.fill()
          cx.strokeStyle = hielo(0.5 * abre); cx.lineWidth = 1
          cx.stroke()
        }
        // estambres
        for (let k = 0; k < 5; k++) {
          const a = -Math.PI / 2 + (k - 2) * 0.22
          const l = L * 0.45 * abre
          cx.strokeStyle = hielo(0.7 * abre); cx.lineWidth = 1
          cx.beginPath(); cx.moveTo(F.x, F.y); cx.lineTo(F.x + Math.cos(a) * l, F.y + Math.sin(a) * l); cx.stroke()
          halo(cx, F.x + Math.cos(a) * l, F.y + Math.sin(a) * l, S * 0.008, hielo(0.9 * abre), cian(0.5 * abre))
        }
      }

      // El visor: marco, líneas a las etiquetas y el texto
      const hud = entre(ms, D.hud, D.hud + 1400)
      if (hud > 0) {
        cx.globalCompositeOperation = 'source-over'
        const fw = S * 0.34, fh = S * 0.3
        const fx = F.x - fw / 2, fy = F.y - fh * 0.62
        cx.strokeStyle = cian(0.6); cx.lineWidth = 1
        const per = 2 * (fw + fh), dib = per * ease(hud)
        cx.setLineDash([dib, per])
        cx.strokeRect(fx, fy, fw, fh)
        cx.setLineDash([])
        texto(cx, 'NÚCLEO · 01', fx, fy - 9, { tam: Math.max(8, S * 0.012), fuente: "'JetBrains Mono', monospace", color: 'rgba(160,230,255,.8)', alinear: 'left', p: hud * 2 })

        const izq = { x: W * 0.08, y: H * 0.44 }
        const etiquetas: [number, number, string][] = [
          [W * 0.1, H * 0.86, 'VOZ  ·  EN LÍNEA'], [W * 0.92, H * 0.82, 'OÍDO  ·  ACTIVO'],
          [W * 0.9, H * 0.14, 'MEMORIA  ·  LISTA'], [W * 0.06, H * 0.1, 'SISTEMA  ·  01'],
        ]
        cx.strokeStyle = 'rgba(160,220,255,.35)'
        etiquetas.forEach(([ex, ey, t], i) => {
          const p = ease(entre(ms, D.hud + 200 + i * 150, D.hud + 1000 + i * 150))
          if (p <= 0) return
          cx.beginPath(); cx.moveTo(F.x, F.y); cx.lineTo(mezcla(F.x, ex, p), mezcla(F.y, ey, p)); cx.stroke()
          if (p > 0.95) {
            cx.fillStyle = cian(0.9); cx.beginPath(); cx.arc(ex, ey, 2.5, 0, Math.PI * 2); cx.fill()
            texto(cx, t, ex + (ex > W / 2 ? -10 : 10), ey - 12, { tam: Math.max(8, S * 0.013), fuente: "'JetBrains Mono', monospace", espacio: 0.15, color: 'rgba(210,240,255,.85)', alinear: ex > W / 2 ? 'right' : 'left', p: entre(ms, D.hud + 1000 + i * 150, D.hud + 1500 + i * 150) })
          }
        })
        cx.beginPath(); cx.moveTo(F.x, F.y); cx.lineTo(mezcla(F.x, izq.x + S * 0.3, ease(hud)), mezcla(F.y, izq.y, ease(hud))); cx.stroke()

        texto(cx, nombreConPuntos(nombre), izq.x, izq.y, { tam: S * 0.055, peso: 800, espacio: 0.12, color: '#f2fbff', brillo: 'rgba(62,224,255,.5)', alinear: 'left', p: entre(ms, D.hud + 400, D.hud + 1300) })
        texto(cx, 'TU ASISTENTE PERSONAL', izq.x, izq.y + S * 0.05, { tam: S * 0.016, peso: 600, espacio: 0.25, color: '#7fe8ff', alinear: 'left', p: entre(ms, D.hud + 900, D.hud + 1500) })
        texto(cx, 'Voz, oído, memoria y manos listos para ti.', izq.x, izq.y + S * 0.09, { tam: Math.max(9, S * 0.016), peso: 400, fuente: "'JetBrains Mono', monospace", color: 'rgba(190,220,235,.75)', alinear: 'left', p: entre(ms, D.hud + 1100, D.hud + 2000) })
      }
      if (ms > D.saludo) {
        texto(cx, saludo, W / 2, H * 0.94, { tam: S * 0.024, espacio: 0.3, color: '#ffd38a', brillo: 'rgba(255,180,70,.6)', p: entre(ms, D.saludo, D.saludo + 900) })
      }
      cx.globalCompositeOperation = 'source-over'
    }
  },
}
