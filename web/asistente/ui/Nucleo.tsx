import { useEffect, useRef } from 'react'
import { accentFor, enCalma, noSeVe, useStore, type Phase } from '../store'
import { esLigero } from '../lib/ligero'
import { estiloActual } from '../estilos'

/**
 * El reactor HUD que rodea al núcleo 3D: un lienzo 2D a 60 cuadros que cambia de forma con cada estado, para que se vea
 * de lejos qué está haciendo JARVIS sin leer nada.
 *
 * - En espera: respira lento, los anillos giran despacio.
 * - Al despertar: una onda sale del centro y los anillos se encienden.
 * - Escuchando: 120 barras alrededor siguen tu voz (el nivel del micrófono).
 * - Pensando: un cometa ámbar da vueltas, los arcos giran rápido y un barrido recorre el anillo.
 * - Trabajando: un anillo de avance violeta se llena y se vacía, con marcas que van y vienen.
 * - Hablando: las barras siguen su propia voz, en verde.
 *
 * Encima, las «cintas de luz» (2.0.27, de los videos de referencia): hilos de luz como seda que rodean el núcleo.
 * En espera flotan tenues; al escucharte se cierran y tiemblan con tu voz; al pensar se tuercen en un vórtice que gira
 * hacia el centro; al hablar se abren al ritmo de su voz y sueltan chispas; al despertar estalla una lluvia de chispas.
 *
 * Los colores pasan de uno a otro suavemente (no saltan). Lee el nivel del store en cada cuadro sin volver a dibujar
 * React. Respeta «reducir movimiento»: entonces queda quieto y solo cambia de color.
 */

const BARRAS = 120
const MARCAS = 180

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Ruido suave por ángulo y tiempo: las barras se mueven como una onda viva, no al azar. */
function ola(i: number, t: number) {
  return (
    Math.sin(i * 0.31 + t * 3.1) * 0.45 +
    Math.sin(i * 0.11 - t * 1.7) * 0.35 +
    Math.sin(i * 0.73 + t * 5.3) * 0.2
  )
}

export function Nucleo() {
  const lienzo = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const cv = lienzo.current
    if (!cv) return
    const cx = cv.getContext('2d')
    if (!cx) return
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

    let W = 0
    let H = 0
    let dpr = 1
    const medir = () => {
      dpr = Math.min(esLigero() ? 1 : 2, window.devicePixelRatio || 1)
      W = cv.clientWidth
      H = cv.clientHeight
      cv.width = Math.round(W * dpr)
      cv.height = Math.round(H * dpr)
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(cv)

    // Estado que se suaviza cuadro a cuadro
    let color = rgb('#19d8d2')
    let nivel = 0
    const barras = new Float32Array(BARRAS)
    let rotLenta = 0
    let rotArcos = 0
    let rotInterior = 0
    let cometa = 0
    let avance = 0
    let fase: Phase = useStore.getState().phase
    let ondas: { t0: number; fuerza: number }[] = []
    let energia = 0 // 0 apagado → 1 encendido (entrada después del arranque)
    // Cintas de luz: cuánto de cada forma (se mezclan suave al cambiar de estado)
    let wSeda = 0
    let wVortice = 0
    let giroVortice = 0
    const CINTAS = esLigero() ? 7 : 14
    const cintas = Array.from({ length: CINTAS }, (_, i) => ({ fase: i * 0.77, k: 2 + (i % 3), w: 0.35 + (i % 5) * 0.12, ini: (i / CINTAS) * Math.PI * 2, largo: 1.1 + (i % 4) * 0.35, dir: i % 2 ? 1 : -1, blanca: i % 4 === 0 }))
    type Chispa = { a: number; r: number; v: number; vida: number; max: number }
    let chispas: Chispa[] = []
    let prev = performance.now()
    let raf = 0

    const pintar = (ahora: number) => {
      // En modo ligero (equipo sencillo o laptop con batería) o en calma, 30 cuadros por segundo bastan.
      if ((esLigero() || enCalma(useStore.getState())) && ahora - prev < 31) {
        raf = requestAnimationFrame(pintar)
        return
      }
      const dt = Math.min(0.05, (ahora - prev) / 1000)
      prev = ahora
      const t = ahora / 1000
      const st = useStore.getState()
      const ph = st.phase
      if (ph !== fase) {
        // Cada cambio de estado lanza una onda: se nota que JARVIS reaccionó.
        if (ph !== 'boot' && ph !== 'offline') ondas.push({ t0: t, fuerza: ph === 'waking' || ph === 'listening' ? 1 : 0.6 })
        // Al despertar, una lluvia de chispas sale del núcleo.
        if (ph === 'waking' && !quieto) for (let i = 0; i < 70; i++) chispas.push({ a: Math.random() * Math.PI * 2, r: 0.75, v: 0.5 + Math.random() * 1.2, vida: 0, max: 0.6 + Math.random() * 0.8 })
        fase = ph
      }
      // Escondido junto al reloj o tapado por JARVIS Studio: no se dibuja (sigue escuchando igual).
      if (noSeVe(st)) { raf = requestAnimationFrame(pintar); return }
      ondas = ondas.filter((o) => t - o.t0 < 1.6)

      const visible = ph !== 'offline' && ph !== 'boot'
      energia += ((visible ? 1 : 0) - energia) * Math.min(1, dt * 2.2)

      // Color: hacia el del estado, sin saltos
      const meta = rgb(accentFor(ph, st.ui))
      const k = Math.min(1, dt * 4)
      color = [color[0] + (meta[0] - color[0]) * k, color[1] + (meta[1] - color[1]) * k, color[2] + (meta[2] - color[2]) * k]
      const [r, g, b] = color.map(Math.round)
      const c = (a: number) => `rgba(${r},${g},${b},${a})`
      const blanco = (a: number) => `rgba(235,253,255,${a})`

      nivel += (st.level - nivel) * Math.min(1, dt * 14)
      const pensando = ph === 'thinking'
      const trabajando = ph === 'tooling'
      const oye = ph === 'listening' || ph === 'waking'
      const habla = ph === 'speaking'

      // Velocidades por estado
      const v = quieto ? 0 : 1
      rotLenta += dt * v * (pensando ? 0.35 : trabajando ? 0.25 : 0.06)
      rotArcos -= dt * v * (pensando ? 2.2 : trabajando ? 1.2 : oye ? 0.6 : 0.18)
      rotInterior += dt * v * (pensando ? 3.4 : trabajando ? 1.6 : 0.3)
      cometa += dt * v * (pensando ? 4.2 : trabajando ? 2.4 : 0.8)
      avance = trabajando ? (avance + dt * 0.45) % 1 : avance * (1 - Math.min(1, dt * 3))

      // Barras: cada estado las mueve distinto
      for (let i = 0; i < BARRAS; i++) {
        const a = (i / BARRAS) * Math.PI * 2
        let objetivo = 0.04 + 0.02 * Math.sin(t * 1.4 + i * 0.2) // respiración en espera
        if (oye || habla) objetivo = 0.06 + Math.max(0, ola(i, t) * 0.5 + 0.55) * (0.15 + nivel * 1.6)
        else if (pensando) {
          const d = Math.abs(((a - cometa) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI)
          objetivo = 0.05 + Math.max(0, 1 - d / 1.1) ** 2 * 0.55
        } else if (trabajando) {
          const lleno = i / BARRAS < avance
          objetivo = lleno ? 0.16 + 0.06 * Math.sin(t * 8 + i) : 0.04
        }
        barras[i] += (objetivo - barras[i]) * Math.min(1, dt * (oye || habla ? 18 : 6))
      }

      // ---------------------------------------------------------------- dibujo
      cx.setTransform(dpr, 0, 0, dpr, 0, 0)
      cx.clearRect(0, 0, W, H)
      if (energia < 0.01 || ['operaciones', 'hoy'].includes(estiloActual().hud ?? '')) {
        raf = requestAnimationFrame(pintar)
        return
      }
      const R = Math.min(W * 0.5, H) * 0.4
      const X = W / 2
      const Y = H / 2
      const e = energia
      // Con un estilo realista (estilos/), el núcleo ya lo dice todo: aquí quedan solo la regla fina, las ondas, las
      // chispas y la mira.
      const suave = estiloActual().hud === 'suave'
      cx.globalCompositeOperation = 'lighter'
      cx.lineCap = 'round'

      if (!suave) {
      // Halo del estado detrás de todo
      const halo = cx.createRadialGradient(X, Y, R * 0.5, X, Y, R * 1.25)
      halo.addColorStop(0, c(0))
      halo.addColorStop(0.55, c(0.05 * e + (oye || habla ? nivel * 0.12 : 0)))
      halo.addColorStop(1, c(0))
      cx.fillStyle = halo
      cx.beginPath()
      cx.arc(X, Y, R * 1.25, 0, Math.PI * 2)
      cx.fill()

      }
      // Ondas de cambio de estado
      for (const o of ondas) {
        const p = (t - o.t0) / 1.6
        const rr = R * (0.7 + p * 0.65)
        cx.strokeStyle = c((1 - p) ** 2 * 0.55 * o.fuerza * e)
        cx.lineWidth = 2 + (1 - p) * 6
        cx.beginPath()
        cx.arc(X, Y, rr, 0, Math.PI * 2)
        cx.stroke()
      }

      if (!suave) {
      // Cintas de luz alrededor del núcleo
      const quiereSeda = pensando || trabajando ? 0 : 1
      const quiereVortice = pensando || trabajando ? 1 : 0
      wSeda += (quiereSeda - wSeda) * Math.min(1, dt * 2.5)
      wVortice += (quiereVortice - wVortice) * Math.min(1, dt * 2.5)
      giroVortice += dt * v * (pensando ? 2.6 : 1.6)
      if (!quieto && wSeda > 0.02) {
        // Seda: radio, temblor y brillo según el estado
        const radio = oye ? 0.86 - nivel * 0.06 : habla ? 0.95 + nivel * 0.12 : 0.92
        const amp = oye ? 0.025 + nivel * 0.22 : habla ? 0.03 + nivel * 0.3 : 0.018
        const brillo = (oye ? 0.42 + nivel * 0.6 : habla ? 0.48 + nivel * 0.6 : 0.16) * wSeda * e
        const vel = oye || habla ? 1.8 : 0.5
        for (const cn of cintas) {
          const ini = cn.ini + t * cn.w * 0.4 * cn.dir
          for (const pasada of [0, 1]) {
            cx.beginPath()
            for (let k = 0; k <= 64; k++) {
              const f = k / 64
              const a = ini + f * cn.largo
              const env = Math.sin(f * Math.PI)
              const rr = R * (radio + amp * env * Math.sin(a * cn.k + t * vel * 2 + cn.fase) + 0.03 * Math.sin(a * 3 - t * 0.7 + cn.fase))
              const x = X + Math.cos(a) * rr, y = Y + Math.sin(a) * rr
              if (k) cx.lineTo(x, y); else cx.moveTo(x, y)
            }
            cx.lineWidth = pasada ? (cn.blanca ? 1.2 : 1) : 5
            cx.strokeStyle = pasada ? (cn.blanca ? blanco(brillo * 1.1) : c(brillo)) : c(brillo * 0.24)
            cx.stroke()
          }
          // Al hablar, la punta de cada cinta suelta chispas al ritmo de la voz
          if (habla && nivel > 0.12 && Math.random() < nivel * 0.5 && chispas.length < 160) {
            chispas.push({ a: ini + cn.largo, r: radio, v: 0.25 + nivel * 0.9, vida: 0, max: 0.5 + Math.random() * 0.6 })
          }
        }
      }
      if (!quieto && wVortice > 0.02) {
        // Vórtice: brazos en espiral que giran hacia el centro (pensando y trabajando)
        const brazos = 6
        const brillo = (pensando ? 0.72 : 0.5) * wVortice * e
        for (let b2 = 0; b2 < brazos; b2++) {
          for (const pasada of [0, 1]) {
            cx.beginPath()
            for (let k = 0; k <= 40; k++) {
              const f = k / 40
              const rr = R * (0.28 + 0.9 * f)
              const a = (b2 / brazos) * Math.PI * 2 - giroVortice + Math.log(f + 0.12) * 1.9
              const x = X + Math.cos(a) * rr, y = Y + Math.sin(a) * rr
              if (k) cx.lineTo(x, y); else cx.moveTo(x, y)
            }
            cx.lineWidth = pasada ? 1.1 : 7
            cx.strokeStyle = pasada ? (b2 % 3 === 0 ? blanco(brillo) : c(brillo)) : c(brillo * 0.2)
            cx.stroke()
          }
        }
      }
      }
      // Chispas (salen hacia afuera y se apagan)
      chispas = chispas.filter((ch) => (ch.vida += dt) < ch.max)
      for (const ch of chispas) {
        const r0 = R * ch.r
        ch.r += ch.v * dt * 0.6
        const r1 = R * ch.r
        const f = 1 - ch.vida / ch.max
        cx.strokeStyle = f > 0.7 ? blanco(f * e) : c(f * 0.9 * e)
        cx.lineWidth = 1 + f
        cx.beginPath()
        cx.moveTo(X + Math.cos(ch.a) * r0, Y + Math.sin(ch.a) * r0)
        cx.lineTo(X + Math.cos(ch.a) * r1, Y + Math.sin(ch.a) * r1)
        cx.stroke()
      }

      if (!suave) {
      // Barras radiales (dos pasadas: brillo ancho y trazo fino)
      const base = R * 0.8
      for (const pasada of [0, 1]) {
        cx.lineWidth = pasada === 0 ? 5 : 1.8
        for (let i = 0; i < BARRAS; i++) {
          const a = (i / BARRAS) * Math.PI * 2 - Math.PI / 2 + rotLenta * 0.3
          const largo = R * barras[i] * e
          const cos = Math.cos(a)
          const sin = Math.sin(a)
          const fuerte = Math.min(1, barras[i] * 3)
          cx.strokeStyle = pasada === 0 ? c(0.08 + fuerte * 0.12) : i % 10 === 0 ? blanco(0.5 + fuerte * 0.4) : c(0.35 + fuerte * 0.6)
          cx.beginPath()
          cx.moveTo(X + cos * base, Y + sin * base)
          cx.lineTo(X + cos * (base + largo), Y + sin * (base + largo))
          cx.stroke()
        }
      }

      // Anillo fino donde nacen las barras
      cx.lineWidth = 1
      cx.strokeStyle = c(0.35 * e)
      cx.beginPath()
      cx.arc(X, Y, base - 4, 0, Math.PI * 2)
      cx.stroke()

      }
      // Marcas finas (regla) que giran despacio
      const rm = R * 1.02
      for (let i = 0; i < MARCAS; i++) {
        const a = (i / MARCAS) * Math.PI * 2 + rotLenta
        const larga = i % 15 === 0
        const l = larga ? R * 0.035 : i % 5 === 0 ? R * 0.018 : R * 0.009
        cx.strokeStyle = larga ? blanco(0.55 * e) : c(0.3 * e)
        cx.lineWidth = larga ? 1.6 : 1
        cx.beginPath()
        cx.moveTo(X + Math.cos(a) * rm, Y + Math.sin(a) * rm)
        cx.lineTo(X + Math.cos(a) * (rm - l), Y + Math.sin(a) * (rm - l))
        cx.stroke()
      }

      if (!suave) {
      // Arcos que giran en contra (rápidos al pensar)
      const ra = R * 1.09
      const arcos: [number, number, number][] = [[0, 0.9, 3], [2.3, 0.35, 2], [3.6, 1.4, 1.2], [5.3, 0.2, 3]]
      for (const [ini, largo, grosor] of arcos) {
        cx.lineWidth = grosor
        cx.strokeStyle = c((pensando || trabajando ? 0.85 : 0.5) * e)
        cx.beginPath()
        cx.arc(X, Y, ra, ini + rotArcos, ini + rotArcos + largo)
        cx.stroke()
      }

      // Cometa con estela sobre el anillo de arcos (pensando y trabajando)
      if (pensando || trabajando || oye) {
        const fuerza = pensando ? 1 : trabajando ? 0.7 : 0.35
        for (let k2 = 0; k2 < 26; k2++) {
          const a = cometa - k2 * 0.035
          cx.fillStyle = k2 === 0 ? blanco(0.95 * fuerza * e) : c((1 - k2 / 26) * 0.7 * fuerza * e)
          cx.beginPath()
          cx.arc(X + Math.cos(a) * ra, Y + Math.sin(a) * ra, k2 === 0 ? 3.5 : 2.4 * (1 - k2 / 30), 0, Math.PI * 2)
          cx.fill()
        }
      }

      // Anillo de avance (trabajando)
      if (trabajando || avance > 0.01) {
        cx.lineWidth = 3
        cx.strokeStyle = c(0.9 * e)
        cx.beginPath()
        cx.arc(X, Y, R * 0.74, -Math.PI / 2, -Math.PI / 2 + avance * Math.PI * 2)
        cx.stroke()
        cx.lineWidth = 1
        cx.strokeStyle = c(0.2 * e)
        cx.beginPath()
        cx.arc(X, Y, R * 0.74, 0, Math.PI * 2)
        cx.stroke()
      }

      // Anillo interior punteado (gira rápido al pensar)
      cx.setLineDash([2, 10])
      cx.lineWidth = 2
      cx.strokeStyle = c((pensando ? 0.7 : 0.3) * e)
      cx.beginPath()
      cx.arc(X, Y, R * 0.7, rotInterior, rotInterior + Math.PI * 2)
      cx.stroke()
      cx.setLineDash([])

      }
      // Mira: cuatro marcas en cruz que se abren al escuchar
      const abre = R * (1.16 + (oye || habla ? nivel * 0.08 : 0) + (pensando ? 0.02 * Math.sin(t * 6) : 0))
      cx.lineWidth = 2
      cx.strokeStyle = c(0.8 * e)
      for (let q = 0; q < 4; q++) {
        const a = (q * Math.PI) / 2 + Math.PI / 4
        const px = X + Math.cos(a) * abre
        const py = Y + Math.sin(a) * abre
        cx.beginPath()
        cx.arc(px, py, R * 0.035, a + Math.PI * 0.75, a + Math.PI * 1.25)
        cx.stroke()
      }

      cx.globalCompositeOperation = 'source-over'
      raf = requestAnimationFrame(pintar)
    }
    raf = requestAnimationFrame(pintar)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  return <canvas ref={lienzo} className="nucleo-hud" aria-hidden="true" />
}
