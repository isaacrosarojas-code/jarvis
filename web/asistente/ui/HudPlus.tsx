import { useEffect, useRef, useState } from 'react'
import { noSeVe, useStore, accentFor, type Phase } from '../store'
import { BRIDGE_HTTP_URL } from '../config'

/**
 * Capa extra del HUD, estilo pelicula: retícula giratoria alrededor del
 * reactor, reloj y fecha arriba, telemetria real de la laptop abajo a la
 * izquierda y estado del asistente abajo a la derecha. Todo sin clics
 * (pointer-events: none) para no estorbar al resto de la interfaz.
 */

const ESTADO: Record<Phase, string> = {
  offline: 'DESCONECTADO',
  boot: 'INICIANDO',
  dormant: 'EN ESPERA',
  waking: 'ACTIVADO',
  listening: 'ESCUCHANDO',
  thinking: 'PROCESANDO',
  tooling: 'TRABAJANDO',
  speaking: 'HABLANDO',
}

type Sys = { cpu: number; mem: number; memGb: number; up: number; cores: number }

function horas(s: number) {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return `${String(h).padStart(2, '0')}H ${String(m).padStart(2, '0')}M`
}

export function HudPlus() {
  const phase = useStore((s) => s.phase)
  const ui = useStore((s) => s.ui)
  const colour = accentFor(phase, ui)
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
        <span className="hp-time">{now.toLocaleTimeString('es-PE', { hour12: false })}</span>
        <span className="hp-date">
          {now.toLocaleDateString('es-PE', { weekday: 'long', day: '2-digit', month: 'long' }).toUpperCase()}
        </span>
      </div>

      {/* telemetria (solo si hay datos: un cuadro que dice «sin datos» es ruido) */}
      {sys && (
        <div className="hp-tele">
          <div className="hp-tele-t">TELEMETRÍA</div>
          <Barra name="CPU" v={sys.cpu} extra={`${sys.cores} NÚCLEOS`} />
          <Barra name="MEMORIA" v={sys.mem} extra={`${sys.memGb} GB`} />
          <div className="hp-tele-row"><span>ENCENDIDO</span><span>{horas(sys.up)}</span></div>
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

function Barra({ name, v, extra }: { name: string; v: number; extra: string }) {
  return (
    <div className="hp-bar">
      <div className="hp-tele-row">
        <span>{name}</span>
        <span>{String(v).padStart(2, '0')}% · {extra}</span>
      </div>
      <div className="hp-bar-track">
        <span style={{ width: `${v}%` }} data-alto={v > 85 ? '1' : '0'} />
      </div>
    </div>
  )
}
