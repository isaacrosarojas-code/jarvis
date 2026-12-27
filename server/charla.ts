import { tmpdir } from 'node:os'
import { query } from '@anthropic-ai/claude-agent-sdk'
import { programaClaude, rutaAgente } from './agentes.ts'

/**
 * Una conversación seguida con Claude, sin herramientas: el proceso se queda abierto entre pregunta y pregunta. Con uno
 * nuevo cada vez (`redactar.ts`), la reunión de «Mi equipo» tardaba casi cinco segundos en contestar cada cosa, y el
 * silencio se sentía como que no te oían. Aquí cada trozo se entrega en cuanto sale (`alOir`), y puede ver una imagen.
 */
export interface Charla {
  decir(texto: string, o?: { imagen?: string; alOir?(trozo: string): void }): Promise<string>
  viva(): boolean
  cerrar(): void
}
/** Sin usarse este rato, se cierra sola. */
const OCIO = 12 * 60_000
const PLAZO = 60_000

type Mensaje = { type: 'user'; message: { role: 'user'; content: string | object[] }; parent_tool_use_id: null }

/** `undefined` si Claude no está bajado: quien llama contesta con `redactar`. */
export function abrirCharla(instruccion: string, modelo = 'sonnet'): Charla | undefined {
  if (!rutaAgente('claude')) return undefined
  const cola: Mensaje[] = []
  let entregar: ((m: Mensaje | null) => void) | undefined
  let viva = true
  let actual: { ok(t: string): void; mal(e: Error): void; oir?(t: string): void } | undefined
  let ocio: ReturnType<typeof setTimeout> | undefined
  async function* mensajes() {
    while (viva) {
      const m = cola.shift() ?? (await new Promise<Mensaje | null>((r) => { entregar = r }))
      if (!m) return
      yield m as never
    }
  }
  const q = query({
    prompt: mensajes(),
    options: { ...programaClaude(), model: modelo, systemPrompt: instruccion, tools: [], settingSources: [], persistSession: false, thinking: { type: 'disabled' }, includePartialMessages: true, cwd: tmpdir() }
  })
  function cerrar(e?: Error) {
    if (!viva) return
    viva = false
    clearTimeout(ocio)
    entregar?.(null)
    q.close()
    actual?.mal(e ?? new Error('La conversación se cerró.'))
    actual = undefined
  }
  void (async () => {
    try {
      for await (const m of q) {
        if (m.type === 'stream_event' && m.event.type === 'content_block_delta' && m.event.delta.type === 'text_delta') actual?.oir?.(m.event.delta.text)
        if (m.type !== 'result') continue
        const a = actual
        actual = undefined
        if (m.subtype === 'success' && !m.is_error) a?.ok(m.result)
        else {
          a?.mal(new Error('No pude contestar.', { cause: m.subtype === 'success' ? m.result : m.errors?.join('\n') }))
          return cerrar()
        }
      }
      cerrar()
    } catch (e) {
      cerrar(e instanceof Error ? e : new Error(String(e)))
    }
  })()

  return {
    viva: () => viva,
    cerrar: () => cerrar(),
    decir(texto, { imagen, alOir } = {}) {
      if (!viva) return Promise.reject(new Error('La conversación se cerró.'))
      if (actual) return Promise.reject(new Error('Todavía contestan lo anterior.'))
      clearTimeout(ocio)
      return new Promise<string>((ok, mal) => {
        const plazo = setTimeout(() => cerrar(new Error('Tardó demasiado en contestar.')), PLAZO)
        const fin = () => {
          clearTimeout(plazo)
          ocio = setTimeout(() => cerrar(), OCIO)
          ocio.unref?.()
        }
        actual = { ok: (t) => (fin(), ok(t)), mal: (e) => (clearTimeout(plazo), mal(e)), oir: alOir }
        const m: Mensaje = {
          type: 'user', parent_tool_use_id: null,
          message: { role: 'user', content: imagen ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imagen } }, { type: 'text', text: texto }] : texto }
        }
        if (entregar) {
          const r = entregar
          entregar = undefined
          r(m)
        } else cola.push(m)
      })
    }
  }
}
