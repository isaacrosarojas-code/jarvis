import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Previa } from '../../shared/types'
import { api } from './api'
import { Icono } from './Iconos'
import './Muestra.css'

/**
 * El video de muestra de cada estilo (`server/muestras.ts`): en su card, cuando todavía no hiciste ninguno, y bajo su
 * nombre, «Ver un video de muestra», que lo abre con sonido. La lista se pide una vez por sesión de la app.
 */

let pedida: Promise<Record<string, Previa>> | undefined

export function useMuestras(): Record<string, Previa> {
  const [muestras, setMuestras] = useState<Record<string, Previa>>({})
  useEffect(() => {
    let vivo = true
    pedida ??= api<Record<string, Previa>>('/api/muestras').catch(() => ((pedida = undefined), {}))
    void pedida.then((m) => vivo && setMuestras(m))
    return () => {
      vivo = false
    }
  }, [])
  return muestras
}

export function VerMuestra({ muestra, estilo }: { muestra: Previa; estilo: string }) {
  const [abierta, setAbierta] = useState(false)
  useEffect(() => {
    if (!abierta) return
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && setAbierta(false)
    addEventListener('keydown', alTeclear)
    return () => removeEventListener('keydown', alTeclear)
  }, [abierta])
  return (
    <>
      <button className="estilo-ver-videos" onClick={() => setAbierta(true)}>
        <Icono de="video" /> Ver un video de muestra
      </button>
      {/* Fuera de la ficha: su cristal (backdrop-filter) encerraría a la capa en su caja. */}
      {abierta && createPortal(
        <div className="modal-backdrop" onClick={() => setAbierta(false)}>
          <div className={`modal muestra-estilo ${muestra.vertical === false ? 'horizontal' : ''}`} role="dialog" aria-modal aria-label={`Muestra de ${estilo}`} onClick={(e) => e.stopPropagation()}>
            <video src={muestra.video} poster={muestra.cuadro} controls autoPlay playsInline />
            <p>
              <b>{estilo}</b>
              {muestra.muestra && `: ${muestra.muestra}.`} Hecho con JARVIS de principio a fin, sin tocarlo a mano.
            </p>
            <div className="modal-actions">
              <button className="primary" onClick={() => setAbierta(false)}>
                Cerrar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
