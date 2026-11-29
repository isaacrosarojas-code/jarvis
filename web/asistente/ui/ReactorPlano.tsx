import { useStore } from '../store'

/** El reactor sin 3D (`HAY_WEBGL` falso): anillos de CSS que giran y brillan más cuando JARVIS habla o escucha. */
export function ReactorPlano() {
  const phase = useStore((s) => s.phase)
  const vivo = phase === 'speaking' || phase === 'listening' || phase === 'thinking'
  return (
    <div className={`reactor-plano${vivo ? ' vivo' : ''}`} aria-hidden="true">
      <span className="rp-anillo rp-1" />
      <span className="rp-anillo rp-2" />
      <span className="rp-anillo rp-3" />
      <span className="rp-nucleo" />
    </div>
  )
}
