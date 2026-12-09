import { useEffect, useRef } from 'react'
import { noSeVe, useStore } from '../store'
import { BRIDGE_HTTP_URL } from '../config'
import { crearOperaciones, type LineaOps, type VivoOps } from '../estilos/operaciones'
import { nombreAsistente, nombreUsuario } from '../lib/trato'

/**
 * El estilo «Centro de operaciones» a pantalla completa (estilos/operaciones.ts). Lee la fase, la voz y la conversación
 * del store en cada cuadro (sin volver a dibujar React), y lo de la computadora del puente (`/sys/vivo`). Marca la página con
 * `data-estilo="operaciones"`: el CSS esconde el resto del HUD y lleva la barra de escribir a la línea de la terminal.
 */
export function Operaciones() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const raiz = document.documentElement
    raiz.dataset.estilo = 'operaciones'
    const cv = ref.current
    const cx = cv?.getContext('2d')
    if (!cv || !cx) return
    const panel = crearOperaciones()
    let datos: VivoOps | null = null
    let vivo = true
    const leer = async () => {
      try {
        const r = await fetch(`${BRIDGE_HTTP_URL}/sys/vivo`)
        if (r.ok && vivo) datos = await r.json()
      } catch { /* puente apagado: el panel dice «midiendo…» */ }
    }
    void leer()
    const reloj = setInterval(leer, 2500)

    let izquierda = 0
    const medirMenu = () => { izquierda = Math.round((document.querySelector('.jw-dock')?.getBoundingClientRect().right ?? 0) + 6) }
    medirMenu()
    const menu = setInterval(medirMenu, 1500)

    const t0 = performance.now()
    let raf = 0
    let ultimo = 0
    let geo = ''
    const cuadro = (ahora: number) => {
      raf = requestAnimationFrame(cuadro)
      if (document.hidden || noSeVe(useStore.getState()) || ahora - ultimo < 33) return
      ultimo = ahora
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      const W = window.innerWidth, H = window.innerHeight
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr) }
      cx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const s = useStore.getState()
      const lineas: LineaOps[] = s.turns.slice(-14).map((x) => ({ quien: x.role === 'user' ? 'yo' : 'jarvis', texto: x.text }))
      const g = panel.pintar(cx, (ahora - t0) / 1000, W, H, {
        fase: s.phase, nivel: s.level, cpu: null, mem: null, vivo: datos, lineas,
        parcial: s.caption, herramienta: s.activeTool, aviso: s.error, asistente: nombreAsistente() || 'JARVIS', usuario: nombreUsuario() || 'tu', izquierda,
      })
      const nueva = `${g.f}|${Math.round(g.promptX)}|${Math.round(g.promptY)}|${Math.round(g.derecha)}`
      if (nueva !== geo) {
        geo = nueva
        raiz.style.setProperty('--ops-f', `${g.f * 0.8}px`)
        raiz.style.setProperty('--ops-x', `${g.promptX}px`)
        raiz.style.setProperty('--ops-abajo', `${H - g.promptY - g.f * 0.35}px`)
        raiz.style.setProperty('--ops-derecha', `${g.derecha}px`)
      }
    }
    raf = requestAnimationFrame(cuadro)
    return () => {
      vivo = false
      cancelAnimationFrame(raf)
      clearInterval(reloj)
      clearInterval(menu)
      delete raiz.dataset.estilo
    }
  }, [])

  return <canvas ref={ref} className="operaciones" aria-hidden="true" />
}
