import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useStore } from '../store'
import * as sfx from '../lib/sfx'

/**
 * Secuencia de arranque cinematografica (~9 s), sincronizada con
 * sfx.bootSequence(). Cuatro actos sobre capas fijas (rejilla, esquinas,
 * registro, medidores):
 *   1. ARRANQUE  0.0-2.2 s  hexagono que se dibuja y energia de 0 a 100 %
 *   2. NUCLEO    2.2-4.6 s  anillos concentricos girando y nombre que se decodifica
 *   3. ESCANEO   4.6-6.9 s  globo holografico con radar y modulos verificandose
 *   4. EN LINEA  6.9-9.2 s  carga, destello, onda expansiva y saludo
 */
const T = { core: 2200, scan: 4600, online: 6900, impact: 8400, end: 9200 }

const LOG = [
  'BIOS v7.3 · NÚCLEO PRINCIPAL ............ OK',
  'RED NEURONAL ............................ MONTADA',
  'ENLACE CIFRADO CON SERVIDORES ........... OK',
  'MEMORIA A LARGO PLAZO ................... CARGADA',
  'RECONOCIMIENTO DE VOZ [ES-PE] ........... OK',
  'CONTROL DE ESCRITORIO ................... OK',
  'MOTOR DE VIDEO .......................... OK',
  'PROTOCOLOS DE SEGURIDAD ................. ACTIVOS',
  'RELOJ DEL SISTEMA ....................... SINCRONIZADO',
  'SUBSISTEMAS ............................. NOMINALES',
]
const MODULES = ['VOZ', 'MEMORIA', 'CONTROL DEL PC', 'EDICIÓN DE VIDEO', 'OBSERVADOR', 'RED']
const GAUGES: [string, number][] = [['NÚCLEO', 100], ['MEMORIA', 64], ['RED', 98], ['ENERGÍA', 100]]

/** Particulas de fondo con posiciones fijas (sin aleatorio: nada salta entre renders). */
const MOTES = Array.from({ length: 46 }, (_, i) => ({
  x: (i * 37.7) % 100,
  y: (i * 61.3) % 100,
  s: 1 + (i % 3),
  d: 6 + (i % 7) * 1.3,
  delay: -((i * 1.7) % 9),
}))

type Stage = 'arranque' | 'nucleo' | 'escaneo' | 'enlinea'

function saludo() {
  const h = new Date().getHours()
  if (h >= 5 && h < 12) return 'BUENOS DÍAS, SEÑOR'
  if (h >= 12 && h < 19) return 'BUENAS TARDES, SEÑOR'
  return 'BUENAS NOCHES, SEÑOR'
}

export function Boot() {
  const phase = useStore((s) => s.phase)
  const reduced = !!useReducedMotion()
  const [t, setT] = useState(0)

  // Reloj unico por tiempo real (no rAF, que se congela si la ventana pierde el foco).
  useEffect(() => {
    if (phase !== 'boot') {
      setT(0)
      return
    }
    const start = Date.now()
    setT(0)
    const id = setInterval(() => setT(Date.now() - start), 40)
    return () => clearInterval(id)
  }, [phase])

  const stage: Stage =
    t >= T.online ? 'enlinea' : t >= T.scan ? 'escaneo' : t >= T.core ? 'nucleo' : 'arranque'
  const pct = Math.min(100, Math.round((t / T.end) * 100))
  const logShown = Math.min(LOG.length, Math.floor((t / (T.online - 300)) * LOG.length) + 1)
  const okCount =
    stage === 'escaneo' ? Math.max(0, Math.min(MODULES.length, Math.floor((t - T.scan - 250) / 320))) : stage === 'enlinea' ? MODULES.length : 0
  const shaking = t >= T.impact && t < T.impact + 550

  // Cada texto que aparece suena en el mismo instante.
  const prev = useRef({ log: 0, ok: 0, stage: 'arranque' as Stage })
  useEffect(() => {
    if (phase !== 'boot') {
      prev.current = { log: 0, ok: 0, stage: 'arranque' }
      return
    }
    const p = prev.current
    if (logShown > p.log) sfx.ui('type')
    if (okCount > p.ok) sfx.ui('check')
    if (stage !== p.stage) sfx.ui('stage')
    prev.current = { log: logShown, ok: okCount, stage }
  }, [phase, logShown, okCount, stage])

  return (
    <AnimatePresence>
      {phase === 'boot' && (
        <motion.div
          key="boot"
          className={`boot bt ${shaking ? 'bt-shake' : ''}`}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.08, filter: 'blur(14px)' }}
          transition={{ duration: 0.9, ease: 'easeIn' }}
        >
          <div className="bt-grid" />
          <div className="bt-motes">
            {MOTES.map((m, i) => (
              <span
                key={i}
                style={{ left: `${m.x}%`, top: `${m.y}%`, width: m.s, height: m.s, animationDuration: `${m.d}s`, animationDelay: `${m.delay}s` }}
              />
            ))}
          </div>
          <div className="bt-vignette" />
          {!reduced && <div className="bt-scan" />}

          {/* esquinas del visor */}
          {(['tl', 'tr', 'bl', 'br'] as const).map((c, i) => (
            <motion.span
              key={c}
              className={`bt-corner bt-${c}`}
              initial={{ opacity: 0, scale: 1.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, delay: 0.1 + i * 0.06 }}
            />
          ))}

          {/* barra superior */}
          <motion.div
            className="bt-top"
            initial={{ opacity: 0, y: -24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.15 }}
          >
            <div className="bt-top-row">
              <span className="bt-top-title">
                INICIANDO PROTOCOLO J.A.R.V.I.S.<span className="bt-cursor" />
              </span>
              <span className="bt-top-pct">{String(pct).padStart(3, '0')}%</span>
            </div>
            <div className="bt-seg">
              {Array.from({ length: 40 }, (_, i) => (
                <span key={i} data-on={i / 40 < t / T.end ? '1' : '0'} />
              ))}
            </div>
            <div className="bt-stages">
              {(['arranque', 'nucleo', 'escaneo', 'enlinea'] as Stage[]).map((s) => (
                <span key={s} data-on={s === stage ? '1' : '0'}>
                  {s === 'enlinea' ? 'EN LÍNEA' : s === 'nucleo' ? 'NÚCLEO' : s.toUpperCase()}
                </span>
              ))}
            </div>
          </motion.div>

          {/* registro a la izquierda */}
          <div className="bt-log" data-dim={stage === 'arranque' || stage === 'escaneo' ? '0' : '1'}>
            {LOG.slice(0, logShown).map((l, i) => (
              <div key={l} className="bt-log-line">
                <span className="bt-log-t">{(0.137 + i * 0.211).toFixed(3)}</span> {l}
              </div>
            ))}
          </div>

          {/* medidores a la derecha */}
          <div className="bt-gauges">
            {GAUGES.map(([name, target], i) => {
              const v = Math.round(Math.min(target, Math.max(0, (t - 300 - i * 250) / 2600) * target))
              return (
                <div key={name} className="bt-gauge">
                  <div className="bt-gauge-h">
                    <span>{name}</span>
                    <span>{v}%</span>
                  </div>
                  <div className="bt-gauge-bar">
                    <span style={{ width: `${v}%` }} />
                  </div>
                </div>
              )
            })}
            <div className="bt-hex-data">
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i}>
                  {((t * 7919 + i * 104729) % 0xffffff).toString(16).toUpperCase().padStart(6, '0')}
                </span>
              ))}
            </div>
          </div>

          {/* escenario central */}
          <div className="bt-stage">
            <AnimatePresence mode="wait">
              {stage === 'arranque' && <Arranque key="a" t={t} />}
              {stage === 'nucleo' && <Nucleo key="n" reduced={reduced} />}
              {stage === 'escaneo' && <Escaneo key="e" ok={okCount} reduced={reduced} />}
              {stage === 'enlinea' && <EnLinea key="l" t={t - T.online} />}
            </AnimatePresence>
          </div>

          {/* barra inferior */}
          <div className="bt-bottom">
            <span>LIMA · -12.0464 / -77.0428</span>
            <span>{new Date().toLocaleDateString('es-PE', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).toUpperCase()}</span>
            <span>{new Date().toLocaleTimeString('es-PE', { hour12: false })}</span>
          </div>

          {t >= T.impact && (
            <>
              <div className="bt-flash" />
              <div className="bt-streak" />
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/* ------------------------------------------------------------ texto que se decodifica */

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*<>/\\'
function Decode({ text, ms = 900, delay = 0, className }: { text: string; ms?: number; delay?: number; className?: string }) {
  const [out, setOut] = useState(() => text.replace(/[^ ]/g, ' '))
  useEffect(() => {
    const start = Date.now() + delay
    const id = setInterval(() => {
      const now = Date.now()
      if (now < start) return
      const p = Math.min(1, (now - start) / ms)
      const n = Math.floor(p * text.length)
      setOut(
        text
          .split('')
          .map((c, i) => (i < n || c === ' ' || c === '.' || c === ',' ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]))
          .join(''),
      )
      if (p >= 1) clearInterval(id)
    }, 35)
    return () => clearInterval(id)
  }, [text, ms, delay])
  return <span className={className}>{out}</span>
}

const fade = {
  className: 'bt-center bt-glitch-in',
  initial: { opacity: 0, scale: 0.85 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 1.15, filter: 'blur(6px)' },
  transition: { duration: 0.35 },
}

/* ------------------------------------------------------------ acto 1 */

function Arranque({ t }: { t: number }) {
  const energia = Math.min(100, Math.round((t / (T.core - 200)) * 100))
  const hex = (r: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i - Math.PI / 2
      return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`
    }).join(' ')
  return (
    <motion.div {...fade}>
      <svg viewBox="-160 -160 320 320" className="bt-svg">
        <motion.polygon
          points={hex(130)}
          className="bt-line"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.4, ease: 'easeInOut' }}
        />
        <motion.polygon
          points={hex(104)}
          className="bt-line bt-dim"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.2, delay: 0.3, ease: 'easeInOut' }}
        />
        <g className="bt-spin" style={{ animationDuration: '6s' }}>
          <circle r="86" className="bt-line bt-dim" strokeDasharray="4 10" />
        </g>
        <text y="-6" className="bt-big">{energia}</text>
        <text y="26" className="bt-small">ENERGÍA AUXILIAR</text>
        <text y="44" className="bt-small bt-small-dim">REACTOR · CARGANDO</text>
      </svg>
    </motion.div>
  )
}

/* ------------------------------------------------------------ acto 2 */

function Nucleo({ reduced }: { reduced: boolean }) {
  const ticks = Array.from({ length: 72 }, (_, i) => i)
  const ring = (r: number, dash: string, w: number, dur: number, rev = false, cls = '') => (
    <g className={reduced ? '' : 'bt-spin'} style={{ animationDuration: `${dur}s`, animationDirection: rev ? 'reverse' : 'normal' }}>
      <circle r={r} className={`bt-line ${cls}`} strokeDasharray={dash} strokeWidth={w} />
    </g>
  )
  return (
    <motion.div {...fade}>
      <svg viewBox="-170 -170 340 340" className="bt-svg">
        <g className={reduced ? '' : 'bt-spin'} style={{ animationDuration: '40s' }}>
          {ticks.map((i) => {
            const a = (i / ticks.length) * Math.PI * 2
            const long = i % 6 === 0
            const r1 = long ? 150 : 155
            return (
              <line key={i} x1={Math.cos(a) * r1} y1={Math.sin(a) * r1} x2={Math.cos(a) * 162} y2={Math.sin(a) * 162} className="bt-line bt-dim" />
            )
          })}
        </g>
        {ring(140, '120 20 6 20', 2, 14)}
        {ring(124, '2 5', 1, 22, true, 'bt-dim')}
        {ring(110, '60 14 200 30', 5, 9, false, 'bt-thick')}
        {ring(92, '10 6', 1.2, 12, true)}
        {ring(78, '150 40', 3, 6, false, 'bt-warm')}
        {ring(64, '1 3', 1, 30, true, 'bt-dim')}
        <g className={reduced ? '' : 'bt-spin'} style={{ animationDuration: '3.2s' }}>
          <circle cx="140" cy="0" r="4" className="bt-orb" />
          <circle cx="-140" cy="0" r="2.5" className="bt-orb" />
        </g>
        <g className={reduced ? '' : 'bt-spin'} style={{ animationDuration: '2.1s', animationDirection: 'reverse' }}>
          <circle cx="0" cy="92" r="3" className="bt-orb bt-orb-warm" />
        </g>
        <motion.circle r="48" className="bt-core" initial={{ scale: 0 }} animate={{ scale: [0, 1.2, 1] }} transition={{ duration: 0.8 }} />
      </svg>
      <div className="bt-name">
        <Decode text="J.A.R.V.I.S." ms={1100} delay={200} className="bt-name-main" />
        <Decode text="JUST A RATHER VERY INTELLIGENT SYSTEM" ms={1200} delay={700} className="bt-name-sub" />
      </div>
    </motion.div>
  )
}

/* ------------------------------------------------------------ acto 3 */

function Escaneo({ ok, reduced }: { ok: number; reduced: boolean }) {
  const R = 100
  const lats = [-75, -50, -25, 0, 25, 50, 75]
  const nodes: [number, number][] = [[-38, -42], [46, -18], [-12, 30], [58, 44], [-62, 12]]
  return (
    <motion.div {...fade} className="bt-center bt-center-row bt-glitch-in">
      <div className="bt-globe-wrap">
        <svg viewBox="-130 -130 260 260" className="bt-svg bt-globe">
          <circle r={R} className="bt-line" />
          {lats.map((y) => {
            const w = Math.sqrt(R * R - y * y)
            return <ellipse key={y} cx="0" cy={y} rx={w} ry={w * 0.12} className="bt-line bt-dim" />
          })}
          {Array.from({ length: 6 }, (_, i) => (
            <ellipse
              key={i}
              cx="0"
              cy="0"
              rx={R}
              ry={R}
              className={`bt-line bt-dim ${reduced ? '' : 'bt-meridian'}`}
              style={{ animationDelay: `${-i * 0.5}s` }}
            />
          ))}
          <circle r="118" className="bt-line bt-dim" strokeDasharray="2 6" />
          <path d={`M ${nodes.map(([x, y]) => `${x} ${y}`).join(' L ')}`} className="bt-line bt-link" />
          {nodes.map(([x, y], i) => (
            <g key={i} transform={`translate(${x} ${y})`}>
              <circle r="2.6" className="bt-node" />
              {!reduced && <circle r="3" className="bt-ping" style={{ animationDelay: `${i * 0.33}s` }} />}
            </g>
          ))}
        </svg>
        {!reduced && <div className="bt-radar" />}
        <span className="bt-target" />
      </div>
      <div className="bt-modules">
        <Decode text="ANALIZANDO ENTORNO" ms={600} className="bt-mod-title" />
        {MODULES.map((m, i) => (
          <div key={m} className="bt-mod" data-on={i < ok ? '1' : '0'}>
            <span className="bt-mod-box">{i < ok ? '✓' : ''}</span>
            <span>{m}</span>
            <span className="bt-mod-st">{i < ok ? 'EN LÍNEA' : i === ok ? 'VERIFICANDO' : '···'}</span>
          </div>
        ))}
        {ok >= MODULES.length && <Decode text="USUARIO RECONOCIDO" ms={500} className="bt-mod-user" />}
      </div>
    </motion.div>
  )
}

/* ------------------------------------------------------------ acto 4 */

function EnLinea({ t }: { t: number }) {
  const charge = Math.min(1, t / (T.impact - T.online))
  const hit = t >= T.impact - T.online
  return (
    <motion.div {...fade}>
      <div className="bt-online" style={{ ['--charge' as string]: charge }}>
        <span className="bt-online-core" />
        {hit && (
          <>
            <span className="bt-wave" />
            <span className="bt-wave bt-wave2" />
            <span className="bt-wave bt-wave3" />
          </>
        )}
      </div>
      <div className="bt-online-text">
        {hit ? (
          <>
            <Decode text="SISTEMAS EN LÍNEA" ms={450} className="bt-online-main" />
            <Decode text={saludo()} ms={600} delay={250} className="bt-online-sub" />
          </>
        ) : (
          <span className="bt-online-sub">CONCENTRANDO ENERGÍA {Math.round(charge * 100)}%</span>
        )}
      </div>
    </motion.div>
  )
}
