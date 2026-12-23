import { useEffect, useState } from 'react'
import { cuandoEs, leerFecha, REPITE, type Pendiente, type VistaSeguimiento } from '../../shared/seguimiento'
import { api } from './api'
import { Icono } from './Iconos'
import './Seguimiento.css'

/**
 * Seguimiento (`server/seguimiento.ts`): tus pendientes, por cuándo tocan. Se apuntan escribiendo como se habla, por voz
 * («recuérdame el viernes a las 9…») o solos, de las tareas de tus reuniones. A su hora, JARVIS lo dice en voz alta.
 */
const DIA = 86_400_000
const ORIGEN = { voz: 'Por voz', mano: '', reunion: 'De una reunión' } as const

function grupos(lista: Pendiente[], ahora: number) {
  const manana = new Date(ahora).setHours(24, 0, 0, 0)
  const vivos = lista.filter((p) => !p.hecho)
  const porHora = (a: Pendiente, b: Pendiente) => (a.cuando ?? a.creado) - (b.cuando ?? b.creado)
  const de = (f: (p: Pendiente) => boolean) => vivos.filter(f).sort(porHora)
  return [
    { titulo: 'Se pasaron', clase: 'tarde', filas: de((p) => p.cuando !== undefined && p.cuando < ahora) },
    { titulo: 'Hoy', clase: '', filas: de((p) => p.cuando !== undefined && p.cuando >= ahora && p.cuando < manana) },
    { titulo: 'Próximos 7 días', clase: '', filas: de((p) => p.cuando !== undefined && p.cuando >= manana && p.cuando < manana + 6 * DIA) },
    { titulo: 'Más adelante', clase: '', filas: de((p) => p.cuando !== undefined && p.cuando >= manana + 6 * DIA) },
    { titulo: 'Sin fecha', clase: '', filas: de((p) => p.cuando === undefined) }
  ].filter((g) => g.filas.length)
}

export function Seguimiento() {
  const [lista, setLista] = useState<Pendiente[]>()
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const [ahora, setAhora] = useState(Date.now)

  useEffect(() => {
    const leer = () => {
      setAhora(Date.now())
      api<VistaSeguimiento>('/api/seguimiento').then((v) => (setLista(v.pendientes), setError('')), (e) => setError(e.message))
    }
    leer()
    // Lo dicho por voz o lo de una reunión entra mientras la miras.
    const t = setInterval(leer, 10_000)
    return () => clearInterval(t)
  }, [])

  async function hacer(que: string, datos: unknown) {
    try {
      setLista((await api<VistaSeguimiento>(`/api/seguimiento/${que}`, datos)).pendientes)
      setError('')
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    }
  }

  const f = texto.trim() ? leerFecha(texto, ahora) : undefined
  const g = lista ? grupos(lista, ahora) : []
  const hechos = lista?.filter((p) => p.hecho).sort((a, b) => b.hecho! - a.hecho!).slice(0, 30) ?? []

  return (
    <section className="seguimiento">
      <header>
        <h1>Seguimiento</h1>
        <p className="muted">Lo que tienes pendiente. A su hora, JARVIS te lo dice en voz alta y te lo muestra.</p>
      </header>

      <form
        className="seguimiento-nuevo"
        onSubmit={async (e) => {
          e.preventDefault()
          if (texto.trim() && (await hacer('apuntar', { texto }))) setTexto('')
        }}
      >
        <label htmlFor="seguimiento-texto">Qué te recuerdo y cuándo</label>
        <div>
          <input id="seguimiento-texto" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="El viernes a las 9 renovar el dominio" autoComplete="off" autoFocus />
          <button className="primary" disabled={!f?.resto}>
            Apuntar
          </button>
        </div>
        <p className="muted small" aria-live="polite">
          {!f ? 'Escríbelo como lo dirías. También puedes decir: «recuérdame mañana a las 10 llamar al proveedor».'
            : !f.resto ? 'Ahora escribe qué te recuerdo.'
            : f.cuando ? `${f.resto}: ${f.repite ? `${REPITE[f.repite].toLowerCase()}, desde ` : ''}${cuandoEs(f.cuando, ahora)}`
            : `${f.resto}: sin fecha, solo queda en la lista`}
        </p>
      </form>
      {error && <p className="bad" role="alert">{error}</p>}

      {lista && !g.length && <p className="seguimiento-vacio">No tienes nada pendiente.</p>}
      {g.map(({ titulo, clase, filas }) => (
        <section key={titulo} className={`seguimiento-grupo ${clase}`}>
          <h2>{titulo}</h2>
          <ul>
            {filas.map((p) => (
              <li key={p.id}>
                <button className="seguimiento-check" aria-label={`Dar por hecho: ${p.texto}`} title="Dar por hecho" onClick={() => void hacer('hecho', { id: p.id })}>
                  <Icono de="palomita" />
                </button>
                <div>
                  <span>{p.texto}</span>
                  <span className="muted small">
                    {[p.cuando && cuandoEs(p.cuando, ahora), p.repite && REPITE[p.repite], ORIGEN[p.origen]].filter(Boolean).join(' · ')}
                  </span>
                </div>
                <button className="ghost small" onClick={() => void hacer('cambiar', { id: p.id, posponer: 60 })}>
                  En 1 hora
                </button>
                <button className="ghost small" onClick={() => void hacer('cambiar', { id: p.id, cuando: new Date(new Date(ahora).setHours(24 + 9, 0, 0, 0)).getTime() })}>
                  Mañana
                </button>
                <button className="ghost" aria-label={`Quitar: ${p.texto}`} title="Quitar" onClick={() => void hacer('quitar', { id: p.id })}>
                  <Icono de="basura" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {hechos.length > 0 && (
        <details className="seguimiento-grupo hechos">
          <summary>Hechos ({hechos.length})</summary>
          <ul>
            {hechos.map((p) => (
              <li key={p.id}>
                <button className="seguimiento-check hecho" aria-label={`Volver a pendiente: ${p.texto}`} title="Volver a pendiente" onClick={() => void hacer('cambiar', { id: p.id, hecho: false })}>
                  <Icono de="palomita" />
                </button>
                <div>
                  <span>{p.texto}</span>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
