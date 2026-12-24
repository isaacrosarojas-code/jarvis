import { useEffect, useState } from 'react'
import type { ActualizacionJARVIS } from '../../../shared/types'
import { useStore, type Phase } from '../store'
import { useNombreAsistente } from '../lib/useAsistente'

/**
 * El menú de «Hoy» (`ui/Hoy.tsx`): el único de JARVIS. Se queda a la izquierda también con JARVIS Studio abierto (que
 * entonces esconde el suyo, `data-dentro` en `web/src/temas/lima.css`), y marca en qué parte estás. Abajo, los ajustes y
 * la versión: si hay una nueva, el botón que la pone.
 */
const GRUPOS: { nombre: string; ruta: string }[][] = [
  [
    { nombre: 'Crear video', ruta: '#/new' },
    { nombre: 'Videos de referencia', ruta: '#/referencias' },
    { nombre: 'Estilos', ruta: '#/estilos' },
    { nombre: 'Imágenes', ruta: '#/imagenes' },
    { nombre: 'Modelos 3D', ruta: '#/modelos-3d' },
  ],
  [
    { nombre: 'Mis videos', ruta: '#/mis-videos' },
    { nombre: 'Redes', ruta: '#/redes' },
    { nombre: 'En vivo', ruta: '#/redes/vivo' },
  ],
  [
    { nombre: 'Mi equipo', ruta: '#/equipo' },
    { nombre: 'Seguimiento', ruta: '#/seguimiento' },
  ],
]
const FASE: Partial<Record<Phase, string>> = { waking: 'Te escucho', listening: 'Te escucho', thinking: 'Pensando', tooling: 'Trabajando', speaking: 'Hablando' }

/** En qué parte del menú cae una pantalla de JARVIS Studio: la ruta más larga que la contiene; un hilo es de «Crear video». */
export function parteDe(hash: string): string {
  if (/^(#?\/?|#\/(s|new|d)(\/.*)?)$/.test(hash)) return '#/new'
  if (/^#\/(admin|opciones)/.test(hash)) return '#/opciones'
  return GRUPOS.flat().map((x) => x.ruta).filter((r) => hash === r || hash.startsWith(`${r}/`)).sort((a, b) => b.length - a.length)[0] ?? ''
}

function Version() {
  const [a, setA] = useState<ActualizacionJARVIS>()
  const [ocupado, setOcupado] = useState('')
  const bajando = a?.avance !== undefined && a.avance < 1
  useEffect(() => {
    const mirar = () => { if (!document.hidden) void fetch('/api/ventana/actualizacion').then((r) => (r.ok ? r.json() : undefined)).then((d) => d && setA(d)).catch(() => {}) }
    mirar()
    const t = setInterval(mirar, bajando ? 2000 : 60_000)
    return () => clearInterval(t)
  }, [bajando])
  if (!a?.nueva) return null
  if (bajando) return <p className="hoy-version">Bajando la versión {a.nueva}: {Math.round(a.avance! * 100)} %</p>
  const poner = async () => {
    // Reiniciar corta lo que esté haciendo: primero se pregunta si algo trabaja.
    const o = (await fetch('/api/ocupado').then((r) => r.json()).catch(() => ({}))) as { ocupado?: string | null }
    if (o.ocupado && !ocupado) return setOcupado(o.ocupado)
    await fetch('/api/ventana/actualizar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then((r) => r.json()).then(setA).catch(() => {})
  }
  return (
    <div className="hoy-version">
      {ocupado && <p>{ocupado} Si reinicias ahora, se detiene.</p>}
      <button onClick={() => void poner()}>{ocupado ? 'Reiniciar de todos modos' : a.avance === 1 ? `Reiniciar con la ${a.nueva}` : `Actualizar a la ${a.nueva}`}</button>
    </div>
  )
}

export function MenuHoy({ vivo, ajustes, donde, ir, aHoy, alAjustes }: { vivo: boolean; ajustes: boolean; donde: string | null; ir(ruta: string): void; aHoy(): void; alAjustes(): void }) {
  const asistente = useNombreAsistente()
  const phase = useStore((s) => s.phase)
  const reunion = useStore((s) => s.reunionAbierta)
  const parte = donde === null ? 'hoy' : parteDe(donde)
  const fila = (nombre: string, esta: boolean, clic: () => void) => (
    <button key={nombre} className={esta ? 'activo' : ''} aria-current={esta ? 'page' : undefined} onClick={clic}>{nombre}</button>
  )
  return (
    <nav className="hoy-menu" aria-label="Menú de JARVIS">
      <span className={`hoy-marca${vivo ? '' : ' apagado'}`} title={vivo ? undefined : 'Sin conexión con el cerebro'}>
        <svg viewBox="0 0 512 512" width="26" height="26" aria-hidden="true"><circle cx="256" cy="256" r="240" fill="currentColor" /><path d="M136 224v64M196 168v176M256 124v264M316 184v144M376 224v64" stroke="#12150a" strokeWidth="36" strokeLinecap="round" fill="none" /></svg>
        <span>{asistente}{FASE[phase] && <small>{FASE[phase]}</small>}</span>
      </span>
      <div>{fila('Hoy', parte === 'hoy', aHoy)}</div>
      {GRUPOS.map((g, i) => (
        <div key={i}>
          {g.map((m) => fila(m.nombre, parte === m.ruta, () => ir(m.ruta)))}
          {i === GRUPOS.length - 1 && fila('Reuniones', reunion, () => useStore.getState().setReunionAbierta(!reunion))}
        </div>
      ))}
      <div className="hoy-menu-pie">
        <Version />
        <button className={ajustes ? 'activo' : ''} aria-expanded={ajustes} onClick={alAjustes}>Voz y permisos</button>
        {fila('Opciones', parte === '#/opciones', () => ir('#/opciones'))}
      </div>
    </nav>
  )
}
