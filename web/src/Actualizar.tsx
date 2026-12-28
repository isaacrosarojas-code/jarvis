import { useEffect, useState } from 'react'
import type { ActualizacionJARVIS, AgentesAlDia } from '../../shared/types'
import { api } from './api'
import { Confirm } from './Confirm'
import { enLaNube } from './web'
import { Icono } from './Iconos'

/**
 * Mientras baja, cada cuánto se pregunta cómo va; si no, cada cuánto se mira si la ventana ya sabe de una versión nueva
 * (pregunta solo a electron/main.ts, que la busca en el cobro: una liberada en un live se ve en minutos).
 */
const BAJANDO = 1000
const CADA = 60_000

/**
 * Abajo de la barra lateral de la app que se vende: si hay una versión nueva de JARVIS, el botón que la pone. Lo sabe la
 * ventana de JARVIS (electron/main.ts): al confirmar baja solo lo que cambió, cierra JARVIS y la vuelve a abrir actualizada.
 * En la nube (ADR 0026) esa ventana no la ve nadie: se le pregunta por el servidor (`/api/ventana/…`).
 */
const ventanaDeLaNube = enLaNube
  ? {
      actualizacion: () => api<ActualizacionJARVIS>('/api/ventana/actualizacion'),
      actualizar: () => api<ActualizacionJARVIS>('/api/ventana/actualizar', {})
    }
  : undefined

export function ActualizarJARVIS({ version }: { version: string }) {
  const jarvis = window.jarvis ?? ventanaDeLaNube
  const [a, setA] = useState<ActualizacionJARVIS>()
  const [preguntar, setPreguntar] = useState(false)
  /** «Buscar versión nueva»: pregunta ya, sin esperar la vuelta de cada hora. */
  const [buscando, setBuscando] = useState<'si' | 'nada'>()
  const bajando = a?.avance !== undefined

  useEffect(() => {
    if (!jarvis) return
    const mirar = () => void jarvis.actualizacion().then(setA, () => {})
    mirar()
    const t = setInterval(mirar, bajando ? BAJANDO : CADA)
    return () => clearInterval(t)
  }, [jarvis, bajando])

  async function buscar() {
    setBuscando('si')
    await jarvis!.actualizar().catch(() => {})
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 1500))
      const x = await jarvis!.actualizacion().catch(() => undefined)
      if (x?.nueva) return setA(x), setBuscando(undefined)
    }
    setBuscando('nada')
  }

  const esta = <span className="pie-version" title={`Tienes JARVIS ${version}`}>{version}</span>
  if (!jarvis || !a) return esta
  if (!a.nueva)
    return (
      <button className="pie-version" title={`Tienes JARVIS ${version}. Pulsa para buscar una versión nueva.`} disabled={buscando === 'si'} onClick={() => void buscar()}>
        {buscando === 'si' ? 'Buscando…' : buscando === 'nada' ? 'Es la última' : version}
      </button>
    )
  // Ya bajada sola: se pone al cerrar JARVIS, o ahora con un clic.
  if (a.avance === 1)
    return (
      <>
        {esta}
        <button className="aviso-jarvis" title="JARVIS se reinicia un momento y vuelve con la versión nueva" onClick={() => void jarvis.actualizar().then(setA)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 19V5M6 11l6-6 6 6" />
          </svg>
          Reiniciar con JARVIS {a.nueva}
        </button>
      </>
    )
  if (bajando)
    return (
      <>
        {esta}
        <span className="muted small pie-nota">
          {a.sinRed ? `Sin internet: JARVIS ${a.nueva} sigue bajando cuando vuelva` : `Bajando JARVIS ${a.nueva}, ${Math.round(a.avance! * 100)} %`}
        </span>
      </>
    )
  return (
    <>
      {esta}
      <button className="aviso-jarvis" title={a.novedad ?? `Actualizar a JARVIS ${a.nueva}`} onClick={() => setPreguntar(true)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 19V5M6 11l6-6 6 6" />
        </svg>
        Actualizar a JARVIS {a.nueva}
      </button>
      {a.error && <span className="bad small">{a.error}</span>}
      {preguntar && (
        <Confirm title={`¿Actualizar a JARVIS ${a.nueva}?`} action={a.aMano ? 'Descargar' : 'Actualizar'} onConfirm={() => jarvis.actualizar().then(setA)} onClose={() => setPreguntar(false)}>
          {a.aMano
            ? 'Se baja en tu navegador. Cierra JARVIS y arrastra la nueva a Aplicaciones, encima de esta: tus videos y tus hilos se quedan.'
            : 'Se baja solo lo que cambió desde tu versión. Después JARVIS se cierra y se vuelve a abrir ya actualizada: se detiene lo que esté haciendo, y tus videos y tus hilos se quedan.'}
        </Confirm>
      )}
    </>
  )
}

/** «Claude Code», «Claude Code y Codex», «Claude Code, Codex y OpenCode». */
const juntar = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : xs[0])

/**
 * En Opciones: si Claude Code, Codex u OpenCode tienen una versión compatible más nueva
 * (`server/agentes.ts`), aparece el botón para instalarla. Los hilos abiertos siguen con la de antes; los
 * nuevos van con la nueva. Mientras baja, en cuál va.
 */
export function AvisoAgentes() {
  const [a, setA] = useState<AgentesAlDia>()
  const [preguntar, setPreguntar] = useState(false)
  const [falloConsulta, setFalloConsulta] = useState(false)
  const actualizando = !!a?.actualizando
  useEffect(() => {
    let vigente = true
    let espera: ReturnType<typeof setTimeout>
    async function leer() {
      try {
        const estado = await api<AgentesAlDia>('/api/agentes/al-dia')
        if (vigente) {
          setA(estado)
          setFalloConsulta(false)
        }
      } catch {
        if (vigente) setFalloConsulta(true)
      } finally {
        if (vigente) espera = setTimeout(leer, actualizando ? 2000 : CADA)
      }
    }
    void leer()
    return () => {
      vigente = false
      clearTimeout(espera)
    }
  }, [actualizando])

  const nuevos = a?.nuevos ?? []
  const nombres = nuevos.map((n) => n.nombre)
  const titulo = nombres.length === 1 ? `Actualizar ${nombres[0]}` : 'Actualizar los agentes'
  return (
    <>
      <div className="item">
        <div className="fila">
          <span className="logo" aria-hidden><Icono de="descargar" /></span>
          <div className="fila-nombre">
            <strong>Claude Code, Codex y OpenCode</strong>
            <span role="status">{a?.actualizando ?? (falloConsulta ? 'No se pudo consultar el estado.' : !a ? 'Buscando actualizaciones…' : nuevos.length ? nuevos.map((n) => `${n.nombre} ${n.de} → ${n.a}`).join(' · ') : 'Sin actualizaciones disponibles.')}</span>
          </div>
          {!actualizando && !falloConsulta && nuevos.length > 0 && (
            <button className="boton" onClick={() => setPreguntar(true)}>{titulo}</button>
          )}
        </div>
        {a?.error && <p className="bad small fila-extra">{a.error}</p>}
      </div>
      {preguntar && nuevos.length > 0 && !actualizando && (
        <Confirm title={`¿${titulo}?`} action="Actualizar" onConfirm={() => api<AgentesAlDia>('/api/agentes/actualizar', {}).then(setA)} onClose={() => setPreguntar(false)}>
          Se baja la versión nueva de {juntar(nuevos.map((n) => `${n.nombre} (${n.de} → ${n.a}, unos ${n.pesa})`))}. Puedes seguir
          trabajando: los chats abiertos siguen con la de antes, y los nuevos ya van con la nueva.
        </Confirm>
      )}
    </>
  )
}
