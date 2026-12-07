import { CABECERA } from './glsl'
import type { Estilo } from './tipos'

/**
 * El motor de los estilos del núcleo: un lienzo WebGL que pinta la pantalla entera con el sombreador de un estilo.
 * Compila cada estilo una sola vez y lo guarda; si la tarjeta no lo acepta, `programa()` devuelve el error en texto.
 * Lo usan el fondo de la cara (`ui/Orbe.tsx`) y las vistas previas de «Elegir estilo» (un solo motor para todas).
 */
export type Uniformes = {
  tiempo: number
  voz: number
  activo: number
  escucha: number
  piensa: number
  habla: number
  color: [number, number, number]
}

const VERTICE = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }'
const NOMBRES = ['uRes', 'uTiempo', 'uVoz', 'uActivo', 'uEscucha', 'uPiensa', 'uHabla', 'uColor'] as const

type Prog = { p: WebGLProgram; u: Record<(typeof NOMBRES)[number], WebGLUniformLocation | null> }

export class MotorGL {
  readonly gl: WebGLRenderingContext
  private progs = new Map<string, Prog | string>()
  private buf: WebGLBuffer | null

  constructor(readonly lienzo: HTMLCanvasElement) {
    const gl = lienzo.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false })
    if (!gl) throw new Error('Esta computadora no tiene WebGL.')
    this.gl = gl
    this.buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  }

  /** El programa del estilo (compilado una vez), o el error de la tarjeta en texto. */
  programa(e: Estilo): Prog | string {
    const ya = this.progs.get(e.id)
    if (ya) return ya
    const gl = this.gl
    const sombra = (tipo: number, src: string) => {
      const s = gl.createShader(tipo)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'no compila')
      return s
    }
    let res: Prog | string
    try {
      const p = gl.createProgram()!
      gl.attachShader(p, sombra(gl.VERTEX_SHADER, VERTICE))
      gl.attachShader(p, sombra(gl.FRAGMENT_SHADER, CABECERA + (e.frag ?? '')))
      gl.bindAttribLocation(p, 0, 'a')
      gl.linkProgram(p)
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'no enlaza')
      const u = Object.fromEntries(NOMBRES.map((n) => [n, gl.getUniformLocation(p, n)])) as Prog['u']
      res = { p, u }
    } catch (err) {
      res = `${e.id}: ${err instanceof Error ? err.message : err}`
    }
    this.progs.set(e.id, res)
    return res
  }

  /** Pinta un cuadro del estilo al tamaño actual del lienzo. Devuelve false si el estilo no compila. */
  pintar(e: Estilo, v: Uniformes): boolean {
    const gl = this.gl
    const pr = this.programa(e)
    if (typeof pr === 'string') return false
    gl.viewport(0, 0, this.lienzo.width, this.lienzo.height)
    gl.useProgram(pr.p)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.uniform2f(pr.u.uRes, this.lienzo.width, this.lienzo.height)
    gl.uniform1f(pr.u.uTiempo, v.tiempo)
    gl.uniform1f(pr.u.uVoz, v.voz)
    gl.uniform1f(pr.u.uActivo, v.activo)
    gl.uniform1f(pr.u.uEscucha, v.escucha)
    gl.uniform1f(pr.u.uPiensa, v.piensa)
    gl.uniform1f(pr.u.uHabla, v.habla)
    gl.uniform3f(pr.u.uColor, v.color[0], v.color[1], v.color[2])
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    return true
  }

  perdido() { return this.gl.isContextLost() }
}

export function hexARgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16)
  if (Number.isNaN(n)) return [0.15, 0.82, 1]
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
