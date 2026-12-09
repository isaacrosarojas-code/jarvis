import { type FormEvent, useEffect, useState } from 'react'
import type { CuentaRedes } from '../../shared/types'
import { api } from './api'
import { Confirm } from './Confirm'
import { Desplegable } from './Desplegable'
import { elegirCuentaRedes, useCuentaRedes } from './cuenta-redes'
import { Icono } from './Iconos'
import { rutaRedes } from './redes-ruta'
import './CuentasRedes.css'

/**
 * Qué cuenta de redes se mira (`server/redes/cuentas.ts`): la principal o una agregada, cada una con su TikTok, su ritmo,
 * su cola y su piloto. Aquí se agrega una (con su nicho de nombre, y luego se conecta su TikTok en Cuentas) o se quita.
 */
export function ElegirCuentaRedes() {
  const cuenta = useCuentaRedes()
  const [cuentas, setCuentas] = useState<CuentaRedes[] | null>(null)
  const [nueva, setNueva] = useState<string | null>(null)
  const [quitar, setQuitar] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const leer = () => api<CuentaRedes[]>('/api/redes/cuentas').then(setCuentas, () => {})
    void leer()
    addEventListener('jarvis-redes', leer)
    return () => removeEventListener('jarvis-redes', leer)
  }, [cuenta])
  // Una cuenta que ya no está (se quitó en otra ventana): la principal.
  useEffect(() => {
    if (cuentas && !cuentas.some((c) => c.id === cuenta)) elegirCuentaRedes('')
  }, [cuentas, cuenta])
  if (!cuentas) return null

  const elegida = cuentas.find((c) => c.id === cuenta) ?? cuentas[0]
  function agregar(e: FormEvent) {
    e.preventDefault()
    setError('')
    api<{ id: string; cuentas: CuentaRedes[] }>('/api/redes/cuentas', { nombre: nueva }).then(
      (r) => {
        setCuentas(r.cuentas)
        setNueva(null)
        elegirCuentaRedes(r.id)
        // Lo siguiente es conectar su TikTok.
        location.hash = rutaRedes('cuentas')
      },
      (err) => setError(err.message)
    )
  }

  return (
    <div className="cuentas-redes">
      <Desplegable
        className="cuentas-redes-elegir"
        campo
        nombre="Cuenta de redes"
        titulo="La cuenta cuyo TikTok, horario y piloto miras"
        icono={<Icono de="personas" />}
        valor={elegida.id}
        opciones={cuentas.map((c) => ({ value: c.id, label: c.nombre, detalle: c.tiktok ?? 'sin conectar' }))}
        onCambio={(id) => (setError(''), elegirCuentaRedes(id))}
      />
      {nueva === null ? (
        <button className="ghost" title="Otra cuenta de TikTok, con su propio nicho, horario y piloto" onClick={() => (setError(''), setNueva(''))}>
          <Icono de="mas" /> Agregar cuenta
        </button>
      ) : (
        <form className="cuentas-redes-nueva" onSubmit={agregar}>
          <input autoFocus maxLength={40} placeholder="Nicho o @ de la cuenta" aria-label="Nombre de la cuenta nueva" value={nueva} onChange={(e) => setNueva(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setNueva(null)} />
          <button className="primary" type="submit" disabled={!nueva.trim()}>Agregar</button>
          <button className="ghost" type="button" onClick={() => setNueva(null)}>Cancelar</button>
        </form>
      )}
      {elegida.id && nueva === null && (
        <button className="ghost" title="Sacar esta cuenta de JARVIS" onClick={() => setQuitar(true)}>
          <Icono de="basura" /> Quitar
        </button>
      )}
      {error && <p className="bad small">{error}</p>}
      {quitar && (
        <Confirm
          title={`Quitar la cuenta «${elegida.nombre}»`}
          action="Quitar cuenta"
          danger
          onConfirm={() =>
            api<CuentaRedes[]>('/api/redes/cuentas/quitar', { id: elegida.id }).then((lista) => {
              setCuentas(lista)
              elegirCuentaRedes('')
            })
          }
          onClose={() => setQuitar(false)}
        >
          Deja de publicar en ella y su piloto se detiene. No se borra nada: lo publicado sigue en TikTok y sus datos quedan en
          tu computadora.
        </Confirm>
      )}
    </div>
  )
}
