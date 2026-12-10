import { useEffect, useState } from 'react'
import { dolares } from '../../shared/kie'
import type { EstadoKie } from '../../shared/types'
import { api } from './api'

/**
 * Kie.ai en la interfaz (`server/kie/`), aparte de Google Flow. En Opciones → Integraciones: su llave (`Llave` de
 * Opciones), lo que le queda al saldo, lo cobrado hoy y el límite del día, que cada quien cambia. En el compositor, sus
 * modelos salen en los menús «Clips» e «Imágenes» (`Flow.tsx`) solo con la llave puesta.
 */

/** El estado de Kie que comparten Opciones y el compositor. */
export function useKie() {
  const [estado, setEstado] = useState<EstadoKie>()
  const [error, setError] = useState<string>()
  const recibir = (p: Promise<EstadoKie>) => p.then((e) => (setEstado(e), setError(undefined)), (x: Error) => setError(x.message))
  useEffect(() => void recibir(api('/api/kie')), [])
  return { estado, error, recibir }
}

const creditos = (n: number) => `${n} créditos (${dolares(n)})`

/** Opciones → Integraciones → Kie.ai: el saldo, lo de hoy y el límite del día. La llave va en su `Llave`, encima. */
export function KieOpciones() {
  const { estado: e, error, recibir } = useKie()
  const [limite, setLimite] = useState('')
  useEffect(() => {
    if (e) setLimite(String(e.limite))
  }, [e?.limite])
  if (!e) return error ? <p className="bad small fila-extra">{error}</p> : null
  if (!e.llave) return null
  const nuevo = Math.round(Number(limite))
  const cambiado = limite !== '' && Number.isFinite(nuevo) && nuevo >= 0 && nuevo !== e.limite
  return (
    <div className="item">
      <div className="fila">
        <div className="fila-nombre">
          <strong>{e.saldo !== undefined ? `Saldo: ${creditos(e.saldo)}` : 'Saldo sin leer'}</strong>
          <span>
            {e.error ? `${e.error} · ` : ''}Hoy: {creditos(e.hoy)} de {e.limite} por día{e.enCurso ? ` · ${e.enCurso} en curso` : ''}
          </span>
        </div>
        <button className="ghost" onClick={() => void recibir(api('/api/kie'))}>
          Actualizar
        </button>
      </div>
      <form className="fila-extra" onSubmit={(ev) => (ev.preventDefault(), cambiado && void recibir(api('/api/kie/ajustes', { limite: nuevo })))}>
        <div className="opcion-fila">
          <span className="muted small">Límite por día</span>
          <input type="number" min={0} step={50} aria-label="Límite de créditos de Kie por día" value={limite} onChange={(ev) => setLimite(ev.target.value)} />
          <button className="primary" disabled={!cambiado}>
            Guardar
          </button>
        </div>
        <p className="muted small">
          Ningún pedido pasa de este límite en un día, entre los agentes y la voz: {creditos(nuevo >= 0 ? nuevo : e.limite)}. Lo que se pide sin carpeta va a {e.carpeta}.
        </p>
      </form>
    </div>
  )
}
