import { WebSocket } from 'ws'

/** Una conexión CDP a una página: `mandar` y los eventos por `on`. */
export class Cdp {
  private n = 0
  private esperas = new Map<number, { ok: (v: unknown) => void; mal: (e: Error) => void }>()
  private oyentes = new Map<string, ((p: Record<string, unknown>) => void)[]>()
  constructor(private ws: WebSocket) {
    ws.on('message', (d) => {
      let m: { id?: number; result?: unknown; error?: { message: string }; method?: string; params?: Record<string, unknown> }
      try { m = JSON.parse(String(d)) } catch { return }
      if (m.id !== undefined) {
        const e = this.esperas.get(m.id)
        this.esperas.delete(m.id)
        if (m.error) e?.mal(new Error(m.error.message))
        else e?.ok(m.result)
      } else if (m.method) for (const f of this.oyentes.get(m.method) ?? []) f(m.params ?? {})
    })
    ws.on('close', () => { for (const e of this.esperas.values()) e.mal(new Error('El navegador de la reunión se cerró.')); this.esperas.clear() })
  }
  static abrir(url: string) {
    return new Promise<Cdp>((ok, mal) => {
      const ws = new WebSocket(url, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 })
      ws.once('open', () => ok(new Cdp(ws)))
      ws.once('error', mal)
    })
  }
  mandar<T = unknown>(metodo: string, params: Record<string, unknown> = {}): Promise<T> {
    if (this.ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error('sin conexión'))
    const id = ++this.n
    return new Promise<T>((ok, mal) => {
      this.esperas.set(id, { ok: ok as (v: unknown) => void, mal })
      this.ws.send(JSON.stringify({ id, method: metodo, params }))
    })
  }
  on(evento: string, f: (p: Record<string, unknown>) => void) { this.oyentes.set(evento, [...(this.oyentes.get(evento) ?? []), f]) }
  /** Corre `codigo` en la página y devuelve su valor. */
  async evaluar<T = unknown>(codigo: string): Promise<T> {
    const r = await this.mandar<{ result?: { value?: T }; exceptionDetails?: unknown }>('Runtime.evaluate', { expression: codigo, returnByValue: true, awaitPromise: true })
    return r.result?.value as T
  }
  cerrar() { try { this.ws.close() } catch { /* ya */ } }
}

