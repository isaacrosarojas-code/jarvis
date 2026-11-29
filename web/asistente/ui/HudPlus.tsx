import { useEffect, useRef, useState } from 'react'
import { useStore, accentFor, type Phase } from '../store'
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
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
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
  }, [])

  if (phase === 'offline' || phase === 'boot') return null
  const activo = phase !== 'dormant'
  const pensando = phase === 'thinking' || phase === 'tooling'
  const ticks = Array.from({ length: 120 }, (_, i) => i)

  return (
    <div className={`hp ${activo ? 'hp-activo' : ''}`} style={{ ['--accent' as string]: colour }}>
      {/* pulso al cambiar de estado y barrido de radar mientras piensa */}
      {pulso > 0 && <span key={pulso} className="hp-pulse" />}
      {pensando && <span className="hp-sweep" />}

      {/* reticula alrededor del reactor */}
      <svg className="hp-ret" viewBox="-200 -200 400 400">
        <g className="hp-spin" style={{ animationDuration: activo ? '30s' : '90s' }}>
          {ticks.map((i) => {
            const a = (i / ticks.length) * Math.PI * 2
            const r1 = i % 10 === 0 ? 182 : i % 5 === 0 ? 186 : 189
            return <line key={i} x1={Math.cos(a) * r1} y1={Math.sin(a) * r1} x2={Math.cos(a) * 192} y2={Math.sin(a) * 192} />
          })}
        </g>
        <g className="hp-spin hp-rev" style={{ animationDuration: activo ? '14s' : '50s' }}>
          <circle r="172" strokeDasharray="90 30 10 30 160 40" className="hp-arc" />
        </g>
        <g className="hp-spin" style={{ animationDuration: activo ? '6s' : '24s' }}>
          <circle r="198" strokeDasharray="40 330" className="hp-arc hp-arc-strong" />
          <circle r="198" strokeDasharray="12 400" strokeDashoffset="-200" className="hp-arc hp-arc-strong" />
        </g>
        {[0, 90, 180, 270].map((d) => (
          <g key={d} transform={`rotate(${d})`}>
            <path d="M -6 -206 L 0 -198 L 6 -206" className="hp-arrow" />
          </g>
        ))}
      </svg>

      {/* reloj */}
      <div className="hp-clock">
        <span className="hp-time">{now.toLocaleTimeString('es-PE', { hour12: false })}</span>
        <span className="hp-date">
          {now.toLocaleDateString('es-PE', { weekday: 'long', day: '2-digit', month: 'long' }).toUpperCase()}
        </span>
      </div>

      {/* telemetria */}
      <div className="hp-tele">
        <div className="hp-tele-t">TELEMETRÍA</div>
        {sys ? (
          <>
            <Barra name="CPU" v={sys.cpu} extra={`${sys.cores} NÚCLEOS`} />
            <Barra name="MEMORIA" v={sys.mem} extra={`${sys.memGb} GB`} />
            <div className="hp-tele-row"><span>ENCENDIDO</span><span>{horas(sys.up)}</span></div>
          </>
        ) : (
          <div className="hp-tele-row"><span>SIN DATOS</span></div>
        )}
      </div>

      {/* estado */}
      <div className="hp-estado">
        <span className="hp-estado-dot" />
        <span>{ESTADO[phase]}</span>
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
