/**
 * Los avisos de tus pendientes (`server/seguimiento.ts`): cada medio minuto pregunta qué toca. Lo muestra en una
 * notificación en cuanto toca, y lo dice en voz alta cuando JARVIS está quieto. En una reunión no habla: solo lo muestra.
 */
export interface Aviso {
  id: string
  titulo: string
  frase: string
}

const CADA = 30_000

export function vigilarAvisos(o: { quieto(): boolean; enReunion(): boolean; decir(frase: string): Promise<boolean> }) {
  const mostrados = new Set<string>()
  let ocupado = false
  const avisado = (id: string) => fetch('/api/seguimiento/avisado', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) }).catch(() => {})
  const mirar = async () => {
    if (ocupado) return
    ocupado = true
    try {
      const r = await fetch('/api/seguimiento/avisos', { cache: 'no-store' })
      if (!r.ok) return
      const { avisos } = (await r.json()) as { avisos: Aviso[] }
      for (const a of avisos) {
        if (!mostrados.has(a.id)) {
          mostrados.add(a.id)
          if ('Notification' in window && Notification.permission === 'granted') new Notification('Pendiente', { body: a.titulo, tag: a.id })
        }
        if (o.enReunion() || (o.quieto() && (await o.decir(a.frase)))) {
          await avisado(a.id)
          mostrados.delete(a.id)
        } else break
      }
    } catch {
      // Sin la app, se vuelve a preguntar en la siguiente vuelta.
    } finally {
      ocupado = false
    }
  }
  const reloj = setInterval(() => void mirar(), CADA)
  const primero = setTimeout(() => void mirar(), 8000)
  return () => (clearInterval(reloj), clearTimeout(primero))
}
