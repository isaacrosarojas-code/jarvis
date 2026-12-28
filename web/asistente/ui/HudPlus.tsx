import { useEffect, useRef, useState } from 'react'
import { noSeVe, useStore, accentFor, type Phase } from '../store'
import { BRIDGE_HTTP_URL } from '../config'

/**
 * Capa extra del HUD, estilo pelicula: retícula giratoria alrededor del
 * reactor, reloj y fecha arriba, la carga de la laptop en la esquina y el
 * estado del asistente sobre la caja donde se le escribe. Todo sin clics
 * (pointer-events: none) para no estorbar al resto de la interfaz.
 */

const ESTADO: Record<Phase, string> = {
  offline: 'Desconectado',
  boot: 'Iniciando',
  dormant: 'En espera',
  waking: 'Te escucho',
  listening: 'Escuchando',
  thinking: 'Pensando',
  tooling: 'Trabajando',
  speaking: 'Hablando',
}

type Sys = { cpu: number; mem: number; memGb: number; up: number; cores: number }

function horas(s: number) {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h} h ${m} min` : `${m} min`
}

export function HudPlus() {
  const phase = useStore((s) => s.phase)
  const ui = useStore((s) => s.ui)
  const colour = accentFor(phase, ui)
  // El menú, la caja y lo del costado llevan el color de ahora: antes cada uno iba por su lado (cian sobre verde).
  useEffect(() => document.documentElement.style.setProperty('--accent-vivo', colour), [colour])
  // Tapado por JARVIS Studio o escondido junto al reloj, ni cuenta los segundos ni pregunta cómo va la laptop.
  const oculto = useStore(noSeVe)
  const [now, setNow] = useState(() => new Date())
  const [sys, setSys] = useState<Sys | null>(null)

  // Un pulso de energia cada vez que cambia de estado (despierta, escucha, habla...).
  const [pulso, setPulso] = useState(0)
  const antes = useRef(phase)
  useEffect(() => {
    if (antes.current !== phase && phase !== 'offline' && phase !== 'boot') setPulso((n) => n + 1)
    antes.current = phase
  }, [phase])

  useEffect(() => {
    if (oculto) return
    setNow(new Date())
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [oculto])

  useEffect(() => {
    if (oculto) return
    let alive = true
    const tick = async () => {
      try {
        const r = await fetch(`${BRIDGE_HTTP_URL}/sys`)
        if (r.ok && alive) setSys(await r.json())
      } catch {
        /* bridge apagado */
      }
    }
    void tick()
    const id = setInterval(tick, 2500)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [oculto])

  if (phase === 'offline' || phase === 'boot') return null
  const activo = phase !== 'dormant'

  return (
    <div className={`hp ${activo ? 'hp-activo' : ''}`} style={{ ['--accent' as string]: colour }}>
      {/* pulso al cambiar de estado y barrido de radar mientras piensa */}
      {pulso > 0 && <span key={pulso} className="hp-pulse" />}
      {/* el reactor HUD (anillos, barras y cometa) lo dibuja ui/Nucleo.tsx */}

      {/* reloj */}
      <div className="hp-clock">
        <span className="hp-time">{now.toLocaleTimeString('es-PE', { hour12: false, hour: '2-digit', minute: '2-digit' })}</span>
        <span className="hp-date">
          {now.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })}
        </span>
      </div>

      {/* la computadora, en una línea (sin datos, nada) */}
      {sys && (
        <div className="hp-tele" title={`${sys.cores} núcleos y ${sys.memGb} GB de memoria. Encendida hace ${horas(sys.up)}.`}>
          <span data-alto={sys.cpu > 85 ? '1' : '0'}>CPU <b>{sys.cpu} %</b></span>
          <span data-alto={sys.mem > 85 ? '1' : '0'}>Memoria <b>{sys.mem} %</b></span>
        </div>
      )}

      {/* estado */}
      <div className="hp-estado" data-fase={phase}>
        <span className="hp-eq" aria-hidden="true"><i /><i /><i /><i /><i /></span>
        <span key={phase} className="hp-estado-txt">{ESTADO[phase]}</span>
      </div>
    </div>
  )
}
