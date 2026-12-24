import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { useEstilo } from '../estilos'
import { useNombreAsistente } from '../lib/useAsistente'

/**
 * Pantalla de espera antes de encender. El navegador exige un clic (o un
 * aplauso) antes de poder reproducir sonido, asi que este es el "boton de
 * encendido": un nucleo holografico en reposo.
 *
 * Sin AnimatePresence a proposito: es un boton a pantalla completa y, si su
 * animacion de salida no termina, queda invisible encima de todo bloqueando
 * los clics. Un condicional simple no puede quedarse colgado.
 */
export function Ignition({ onStart }: { onStart: () => void }) {
  const phase = useStore((s) => s.phase)
  const deHoy = useEstilo().hud === 'hoy'
  const asistente = useNombreAsistente()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  // Tambien enciende con Enter o Espacio (cuenta como interaccion real para Chrome).
  useEffect(() => {
    if (phase !== 'offline') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.code === 'Space') {
        e.preventDefault()
        onStart()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, onStart])
  if (phase !== 'offline') return null
  if (deHoy)
    return (
      <button className="ignition hoy-encender" onClick={onStart}>
        <span className="hoy-voz"><i /><i /><i /><i /><i /></span>
        <strong>{asistente}</strong>
        <span>Toca la pantalla o pulsa Enter para empezar</span>
      </button>
    )

  return (
    <button className="ignition ig" onClick={onStart}>
      <span className="ig-grid" />
      <span className="ig-corner ig-tl" />
      <span className="ig-corner ig-tr" />
      <span className="ig-corner ig-bl" />
      <span className="ig-corner ig-br" />

      <span className="ig-head">
        <span>J.A.R.V.I.S. // MODO ESPERA</span>
        <span>{now.toLocaleTimeString('es-PE', { hour12: false })}</span>
      </span>

      <span className="ig-core">
        <span className="ig-ring ig-r1" />
        <span className="ig-ring ig-r2" />
        <span className="ig-ring ig-r3" />
        <span className="ig-ring ig-r4" />
        <span className="ig-hex" />
        <span className="ig-dot" />
      </span>

      <span className="ig-text">
        <span className="ig-word">INICIAR SISTEMA</span>
        <span className="ig-sub">haz clic o pulsa enter para encender · necesario para el micrófono y la voz</span>
      </span>

      <span className="ig-foot">
        <span className="ig-blink">● EN ESPERA</span>
        <span>{now.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()}</span>
      </span>
    </button>
  )
}
