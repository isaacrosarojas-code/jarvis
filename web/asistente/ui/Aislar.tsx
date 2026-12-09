import { Component, type ReactNode } from 'react'

/** Anota un error de la cara en jarvis-voz.log (Documentos\jarvis), para poder ver qué pasó en la PC del usuario. */
export function anotarFalla(donde: string, err: unknown) {
  try {
    const e = err instanceof Error ? err : new Error(String(err))
    const cuerpo = JSON.stringify({ falla: donde, error: e.message.slice(0, 300), pila: (e.stack || '').split('\n').slice(0, 6).join(' | ').slice(0, 900) })
    void fetch('http://localhost:8787/diag', { method: 'POST', body: cuerpo }).catch(() => {})
  } catch { /* nada */ }
}

/**
 * Aísla una parte de la cara: si se rompe, se esconde solo esa parte y vuelve a intentarlo a los 4 s, en vez de
 * recargar toda la página (antes un error en el panel de reunión reiniciaba JARVIS entero).
 */
export class Aislar extends Component<{ nombre: string; children: ReactNode }, { roto: number }> {
  state = { roto: 0 }
  private veces: number[] = []
  private reintento: ReturnType<typeof setTimeout> | null = null

  static getDerivedStateFromError() {
    return { roto: Date.now() }
  }

  componentDidCatch(err: unknown) {
    console.warn(`[jarvis] se rompió «${this.props.nombre}»:`, err)
    anotarFalla(this.props.nombre, err)
    // Si se rompe más de 3 veces en un minuto, se queda escondido: mejor sin ese panel que parpadeando.
    const ahora = Date.now()
    this.veces = [...this.veces.filter((t) => ahora - t < 60_000), ahora]
    if (this.veces.length > 3) return
    this.reintento = setTimeout(() => this.setState({ roto: 0 }), 4000)
  }

  componentWillUnmount() {
    if (this.reintento) clearTimeout(this.reintento)
  }

  render() {
    return this.state.roto ? null : this.props.children
  }
}
