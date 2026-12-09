import { azar, ease, entre, texto, type Intro } from './comun'

/**
 * «Matrix» (~7,6 s), del reel del centro de operaciones (dic-2026):
 *
 *   0,2–3,4 s  lluvia de código sobre un azul que sube desde abajo.
 *   1,1–3,4 s  el nombre en letras de píxel celestes (entra con un parpadeo de líneas) y «SISTEMA OPERATIVO // v2».
 *   3,4–6,6 s  corte: código a la izquierda, memoria en hexadecimal a la derecha y al centro la «secuencia de
 *              arranque»: cada parte de JARVIS se enciende con su LISTO y la barra llega al 100 %.
 *   6,4–7,6 s  «ACCESO CONCEDIDO» y el saludo.
 */
const D = { lluvia: 200, logo: 1100, corte: 3400, pasos: 3800, listo: 6200, saludo: 6400, fin: 7600 }

const MONO = `"JetBrains Mono", ui-monospace, monospace`

/** Letras de 5 × 7 píxeles para el nombre (cualquier nombre que le ponga el usuario). */
const LETRAS: Record<string, string> = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01110 10001 10000 10000 10000 10001 01110', D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
  I: '01110 00100 00100 00100 00100 00100 01110', J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 10001 11001 10101 10011 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 10001 01010 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110',
  2: '01110 10001 00001 00010 00100 01000 11111', 3: '11111 00010 00100 00010 00001 10001 01110',
  4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
  6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000',
  8: '01110 10001 10001 01110 10001 10001 01110', 9: '01110 10001 10001 01111 00001 00010 01100',
  '.': '00000 00000 00000 00000 00000 01100 01100', '-': '00000 00000 00000 11111 00000 00000 00000',
  ' ': '00000 00000 00000 00000 00000 00000 00000',
}

const CODIGO = [
  "import { cerebro, oido, voz, memoria } from './nucleo'",
  'const sesion = await cerebro.conectar({ modelo: "claude" })',
  "await oido.cargar('whisper-base', { idioma: 'es' })",
  "memoria.leer('cerebro/perfil.json')",
  'for (const skill of skills) registrar(skill)',
  "voz.calibrar({ tono: 'grave', velocidad: 1.0 })",
  "permisos.revisar(['microfono', 'internet', 'pantalla'])",
  "socket.abrir('ws://127.0.0.1:8787')",
  'if (!gpu.webgl) usar("lienzo 2d")',
  "recordatorios.cargar('cerebro/recordatorios.json')",
  'escuchar("oye jarvis", despertar)',
  'reunion.preparar({ subtitulos: true })',
  'estudio.vigilar(cola.publicaciones)',
  'telemetria.cada(2500, enviarEstado)',
  'export default { listo: true }',
]

const PASOS = ['Conectando el cerebro', 'Activando el oído', 'Cargando la memoria', 'Calibrando la voz', 'Revisando permisos']

export const matriz: Intro = {
  id: 'matriz',
  nombre: 'Matrix',
  descripcion: 'Lluvia de código, el nombre en letras de píxel y la secuencia de arranque, como un centro de operaciones.',
  duracion: D.fin,
  portada: 2500,
  crear: ({ nombre, saludo, mini }) => {
    const r = azar(11)
    const NOMBRE = (nombre || 'JARVIS').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 .-]/g, '').slice(0, 12) || 'JARVIS'
    const columnas = Array.from({ length: 160 }, () => ({ v: 0.25 + r() * 0.55, o: r() * 3, largo: 8 + Math.floor(r() * 22) }))
    const SIMBOLOS = '0123456789ABCDEF<>/*+=:;{}[]#$%アイウエオカキクケコサシスセソ'
    const hex = Array.from({ length: 120 }, (_, i) => {
      const bytes = Array.from({ length: 16 }, () => Math.floor(r() * 256).toString(16).padStart(2, '0'))
      return [`0x${(0x7ffe4a20 + i * 16).toString(16)}`, bytes.join(' ')]
    })
    const caracter = (i: number, j: number, k: number) => SIMBOLOS[Math.abs(Math.floor(Math.sin(i * 12.9898 + j * 78.233 + k * 3.17) * 43758.5453)) % SIMBOLOS.length]

    const fondoAzul = (cx: CanvasRenderingContext2D, W: number, H: number, fuerza: number) => {
      const g = cx.createLinearGradient(0, 0, 0, H)
      g.addColorStop(0, '#000000'); g.addColorStop(0.5, `rgba(10,18,36,${fuerza})`); g.addColorStop(1, `rgba(40,64,112,${fuerza})`)
      cx.fillStyle = '#000'; cx.fillRect(0, 0, W, H)
      cx.fillStyle = g; cx.fillRect(0, 0, W, H)
    }

    const pixeles = (cx: CanvasRenderingContext2D, ms: number, W: number, H: number) => {
      const p = entre(ms, D.logo, D.logo + 700)
      if (p <= 0) return
      const letras = [...NOMBRE].map((c) => (LETRAS[c] ?? LETRAS[' ']).split(' '))
      const cols = letras.length * 6 - 1
      const u = Math.min((W * 0.62) / cols, (H * 0.16) / 7)
      const x0 = W / 2 - (cols * u) / 2, y0 = H * 0.44 - 3.5 * u
      cx.save()
      for (let fila = 0; fila < 7; fila++) {
        // Al entrar, cada fila llega corrida y parpadea; a los 0,7 s queda quieta.
        const corrido = p < 1 ? (Math.sin(fila * 7.1 + ms * 0.05) * (1 - p) * u * 6) : 0
        if (p < 1 && Math.sin(fila * 3.3 + ms * 0.09) > 0.4 + p * 0.6) continue
        letras.forEach((g, n) => {
          for (let c = 0; c < 5; c++) {
            if (g[fila][c] !== '1') continue
            const x = x0 + (n * 6 + c) * u + corrido, y = y0 + fila * u
            cx.fillStyle = '#04313c'; cx.fillRect(x + u * 0.2, y + u * 0.2, u * 0.92, u * 0.92)
            const gr = cx.createLinearGradient(0, y, 0, y + u)
            gr.addColorStop(0, '#d6fdff'); gr.addColorStop(1, '#46d9f0')
            cx.fillStyle = gr; cx.fillRect(x, y, u * 0.92, u * 0.92)
          }
        })
      }
      cx.restore()
      const sub = Math.max(8, u * 0.42)
      cx.fillStyle = `rgba(0,0,0,${0.55 * entre(ms, D.logo + 500, D.logo + 900)})`
      cx.fillRect(W / 2 - sub * 15, y0 + 8.6 * u - sub, sub * 30, sub * 2)
      texto(cx, `SISTEMA OPERATIVO // v2.0`, W / 2, y0 + 8.6 * u, { tam: Math.max(8, u * 0.42), fuente: MONO, peso: 400, espacio: 0.5, color: '#9fdcec', p: entre(ms, D.logo + 600, D.logo + 1300) })
    }

    const lluvia = (cx: CanvasRenderingContext2D, ms: number, W: number, H: number) => {
      const tam = mini ? 7 : Math.max(11, Math.round(H / 62))
      const n = Math.min(columnas.length, Math.ceil(W / (tam * 1.1)))
      cx.font = `400 ${tam}px ${MONO}`
      cx.textAlign = 'center'
      cx.textBaseline = 'top'
      const s = ms / 1000
      for (let i = 0; i < n; i++) {
        const k = columnas[i]
        const filas = Math.ceil(H / tam) + k.largo
        const cabeza = Math.floor(((s * k.v * 18 + k.o * filas) % filas))
        for (let j = 0; j < k.largo; j++) {
          const fila = cabeza - j
          if (fila < 0) continue
          const a = j === 0 ? 1 : (1 - j / k.largo) * 0.75
          cx.fillStyle = j === 0 ? 'rgba(235,250,255,1)' : `rgba(180,210,230,${a})`
          cx.fillText(caracter(i, fila, Math.floor(ms / 120) + (j === 0 ? 1 : 0)), (i + 0.5) * tam * 1.1, fila * tam)
        }
      }
    }

    const secuencia = (cx: CanvasRenderingContext2D, ms: number, W: number, H: number) => {
      const f = mini ? 6.5 : Math.max(10, Math.round(H / 62))
      const s = (ms - D.corte) / 1000
      cx.textBaseline = 'alphabetic'
      // código a la izquierda
      cx.font = `400 ${f * 0.92}px ${MONO}`; cx.textAlign = 'left'
      const lh = f * 1.35
      cx.save(); cx.beginPath(); cx.rect(0, 0, W * 0.5, H); cx.clip()
      const sube = s * 3.2
      for (let i = 0; i < Math.ceil(H / lh) + 2; i++) {
        const k = i + Math.floor(sube)
        const y = (i - (sube % 1)) * lh + f
        cx.fillStyle = k % 5 === 2 ? 'rgba(160,190,215,0.75)' : 'rgba(205,215,228,0.62)'
        cx.fillText(CODIGO[k % CODIGO.length], f, y)
      }
      cx.restore()
      // hexadecimal a la derecha
      const xh = W * 0.52
      cx.fillStyle = 'rgba(205,215,228,0.7)'
      for (let i = 0; i < Math.ceil(H / lh) + 2; i++) {
        const [dir, bytes] = hex[(i + Math.floor(s * 6)) % hex.length]
        const y = (i - ((s * 6) % 1)) * lh + f
        cx.fillStyle = 'rgba(150,175,200,0.7)'; cx.fillText(dir, xh, y)
        cx.fillStyle = 'rgba(215,224,235,0.72)'; cx.fillText(bytes, xh + f * 7.2, y)
      }
      // la ventana de la secuencia
      const bw = Math.min(W * 0.46, f * 34), bh = f * 13.5
      const bx = W / 2 - bw / 2, by = H * 0.4 - bh / 2
      cx.fillStyle = 'rgba(3,6,12,0.94)'; cx.fillRect(bx, by, bw, bh)
      cx.strokeStyle = 'rgba(220,228,238,0.85)'; cx.lineWidth = 1; cx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1)
      const x = bx + f * 1.1
      let y = by + f * 1.7
      cx.font = `700 ${f}px ${MONO}`; cx.fillStyle = '#eef2f7'; cx.fillText('SECUENCIA DE ARRANQUE', x, y)
      y += f * 1.4
      cx.font = `400 ${f * 0.82}px ${MONO}`; cx.fillStyle = '#9aa4b2'; cx.fillText('OBJETIVO 127.0.0.1   MODO: SEGURO   NÚCLEOS x3', x, y)
      y += f * 1.7
      const avance = entre(ms, D.pasos, D.listo)
      PASOS.forEach((paso, i) => {
        const empieza = D.pasos + i * ((D.listo - D.pasos) / PASOS.length)
        if (ms < empieza) return
        const hecho = ms > empieza + 320
        cx.font = `400 ${f * 0.88}px ${MONO}`
        cx.fillStyle = '#d5dbe4'; cx.textAlign = 'left'
        cx.fillText(`[+] ${paso}${hecho ? '' : '.'.repeat(1 + (Math.floor(ms / 120) % 3))}`, x, y)
        if (hecho) { cx.textAlign = 'right'; cx.fillStyle = '#9dffb0'; cx.fillText('LISTO ✓', bx + bw - f * 1.1, y) }
        cx.textAlign = 'left'
        y += f * 1.25
      })
      y = by + bh - f * 2.9
      const barra = (yy: number, p: number, color: string, nombreBarra: string) => {
        cx.font = `400 ${f * 0.8}px ${MONO}`; cx.fillStyle = '#9aa4b2'; cx.textAlign = 'left'; cx.fillText(nombreBarra, x, yy)
        const x1 = x + f * 9.5, x2 = bx + bw - f * 4.2
        cx.fillStyle = 'rgba(205,215,228,0.14)'; cx.fillRect(x1, yy - f * 0.62, x2 - x1, f * 0.7)
        cx.fillStyle = color; cx.fillRect(x1, yy - f * 0.62, (x2 - x1) * p, f * 0.7)
        cx.textAlign = 'right'; cx.fillStyle = '#d5dbe4'; cx.fillText(`${Math.round(p * 100)}%`, bx + bw - f * 1.1, yy)
      }
      barra(y, ease(avance), '#46c8f0', 'CARGA')
      barra(y + f * 1.4, 0.04 + 0.03 * Math.sin(s * 3), '#e2453b', 'RASTRO')
      cx.textAlign = 'left'
    }

    return (cx, ms, W, H) => {
      cx.globalCompositeOperation = 'source-over'
      cx.globalAlpha = 1
      if (ms < D.corte) {
        fondoAzul(cx, W, H, ease(entre(ms, D.lluvia, D.logo + 600)))
        cx.globalAlpha = ease(entre(ms, D.lluvia, D.lluvia + 500))
        lluvia(cx, ms, W, H)
        cx.globalAlpha = 1
        pixeles(cx, ms, W, H)
        // un destello justo antes del corte
        const flash = entre(ms, D.corte - 160, D.corte)
        if (flash > 0) { cx.fillStyle = `rgba(225,245,255,${flash * 0.8})`; cx.fillRect(0, 0, W, H) }
      } else {
        fondoAzul(cx, W, H, 1)
        secuencia(cx, ms, W, H)
        const p = entre(ms, D.saludo, D.saludo + 700)
        if (p > 0) {
          cx.fillStyle = `rgba(1,4,9,${p * 0.82})`; cx.fillRect(0, 0, W, H)
          const tam = Math.min(W, H) * (mini ? 0.07 : 0.05)
          texto(cx, 'ACCESO CONCEDIDO', W / 2, H * 0.44, { tam, fuente: MONO, peso: 700, espacio: 0.3, color: '#eef2f7', brillo: '#46c8f0', p: entre(ms, D.saludo, D.saludo + 500) })
          texto(cx, saludo, W / 2, H * 0.44 + tam * 1.6, { tam: tam * 0.42, fuente: MONO, peso: 400, espacio: 0.3, color: '#9fdcec', p: entre(ms, D.saludo + 300, D.saludo + 900) })
        }
      }
    }
  },
}
