import { useEffect, useState } from 'react'
import type { ConfigVivo, EstadoVivo } from '../../shared/vivo'
import { api } from './api'
import { Desplegable } from './Desplegable'
import { Icono } from './Iconos'
import './Piloto.css'
import './Vivo.css'

/**
 * Redes → En vivo (`server/vivo.ts`): el LIVE con un avatar que dice que es una IA y contesta los comentarios con lo que
 * sabe de tu producto. Aquí se prepara, se enciende y se prueba; la pantalla que se transmite es `/vivo.html`, que toma
 * TikTok LIVE Studio.
 */
export function Vivo() {
  const [e, setE] = useState<EstadoVivo>()
  const [c, setC] = useState<ConfigVivo>()
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [prueba, setPrueba] = useState('')

  useEffect(() => {
    const leer = () => api<EstadoVivo>('/api/vivo').then((x) => (setE(x), setC((antes) => antes ?? x.config)), (err) => setError(err.message))
    leer()
    const t = setInterval(leer, 2000)
    return () => clearInterval(t)
  }, [])

  async function hacer(ruta: string, datos: unknown = {}) {
    setOcupado(true)
    setError('')
    try {
      const x = await api<EstadoVivo>(ruta, datos)
      if ('config' in x) {
        setE(x)
        if (ruta === '/api/vivo/config' || ruta === '/api/vivo/encender') setC(x.config)
      }
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      return false
    } finally {
      setOcupado(false)
    }
  }

  if (!e || !c) return <p className="muted">{error || 'Mirando…'}</p>
  const set = <K extends keyof ConfigVivo>(k: K, valor: ConfigVivo[K]) => setC({ ...c, [k]: valor })
  const cambiado = JSON.stringify(c) !== JSON.stringify(e.config)
  const lista = (xs: string[]) => xs.map((x) => ({ value: x, label: x.replace(/\.\w+$/, '') }))

  return (
    <section className="piloto">
      <p className="muted piloto-intro">
        Un avatar que dice que es una IA lee los comentarios de tu directo de TikTok, los pone en fila y contesta a cada uno con voz, solo con lo que sabe de tu producto. JARVIS arma la pantalla; la transmites tú con TikTok LIVE Studio.
      </p>

      <div className="piloto-brief">
        <h2>
          <Icono de="lapiz" /> Cómo es tu LIVE
        </h2>
        <label>
          Título de arriba (dos líneas, separadas con una barra |)
          <input value={c.titulo} onChange={(x) => set('titulo', x.target.value)} placeholder="Dime qué quieres vender|y te armo el plan" />
        </label>
        <div className="piloto-tres">
          <div className="piloto-label">
            Producto del que habla
            <Desplegable campo nombre="Producto" valor={c.producto} vacio="Elige un producto" opciones={lista(e.productos)} onCambio={(x) => set('producto', x)} />
          </div>
          <div className="piloto-label">
            Avatar (del elenco de «Vende tu app»)
            <Desplegable campo nombre="Avatar" valor={c.avatar} vacio="Elige una imagen" opciones={lista(e.avatares)} onCambio={(x) => set('avatar', x)} />
          </div>
          <div className="piloto-label">
            Voz
            <Desplegable campo nombre="Voz" valor={c.voz} vacio="La primera de JARVIS" opciones={e.voces.map((v) => ({ value: v.id, label: v.nombre }))} onCambio={(x) => set('voz', x)} />
          </div>
        </div>
        <div className="piloto-tres">
          <label>
            Nombre del avatar
            <input value={c.nombre} onChange={(x) => set('nombre', x.target.value)} placeholder="Vale" />
          </label>
          <label>
            Tu @usuario de TikTok (para leer el chat)
            <input value={c.cuenta} onChange={(x) => set('cuenta', x.target.value)} placeholder="@tucuenta" />
          </label>
          <label>
            Qué pide a quien mira
            <input value={c.cta} onChange={(x) => set('cta', x.target.value)} placeholder="El link está en mi perfil" />
          </label>
        </div>
        {!e.productos.length && <p className="muted small">Aún no hay productos: crea uno con la card «Vende tu app» y aparecerá aquí.</p>}
        {cambiado && (
          <div className="piloto-acciones">
            <button className="primary" disabled={ocupado} onClick={() => hacer('/api/vivo/config', c)}>
              Guardar
            </button>
          </div>
        )}
      </div>

      <div className="piloto-modos">
        <article className={`piloto-modo${e.encendido ? ' encendido' : ''}`}>
          <header>
            <Icono de="pulso" />
            <h2>El LIVE</h2>
            <span className="piloto-estado">{e.encendido ? (e.leyendo ? `Leyendo el chat de @${e.config.cuenta}` : 'Encendido, con comentarios de prueba') : 'Apagado'}</span>
          </header>
          <ol className="vivo-pasos">
            <li>Enciéndelo y abre la pantalla. Pulsa sobre ella una vez para activar el sonido.</li>
            <li>En TikTok LIVE Studio, añade como fuente esa ventana (en vertical) y el sonido de la computadora.</li>
            <li>Empieza el directo en LIVE Studio. JARVIS empieza a leer tu chat en unos segundos.</li>
          </ol>
          <p className="muted small">Cada respuesta gasta tokens de tu agente; lo que dice cuando nadie pregunta, no. No transmite solo ni escribe en tu chat.</p>
          <div className="piloto-acciones">
            {e.encendido ? (
              <button className="ghost" disabled={ocupado} onClick={() => hacer("/api/vivo/apagar")}>
                Apagar
              </button>
            ) : (
              <button className="primary" disabled={ocupado || cambiado || !e.config.producto} onClick={() => hacer('/api/vivo/encender')}>
                Encender
              </button>
            )}
            <button className="ghost" onClick={() => hacer('/api/vivo/pantalla')}>
              Abrir la pantalla del LIVE
            </button>
          </div>
        </article>

        <article className="piloto-modo">
          <header>
            <Icono de="responder" />
            <h2>Pruébalo sin transmitir</h2>
            <span className="piloto-estado">{e.atendidos} contestados</span>
          </header>
          <p>Escribe un comentario como si fueras alguien del público y mira en la pantalla cómo lo contesta.</p>
          <form
            className="vivo-prueba"
            onSubmit={async (x) => {
              x.preventDefault()
              if (await hacer('/api/vivo/comentario', { usuario: 'prueba', texto: prueba })) setPrueba('')
            }}
          >
            <input value={prueba} onChange={(x) => setPrueba(x.target.value)} placeholder="Quiero vender un recetario, ¿cómo empiezo?" disabled={!e.encendido} />
            <button className="primary" disabled={!e.encendido || ocupado || !prueba.trim()}>
              Enviar
            </button>
          </form>
          {e.pensando && <p className="muted small">Pensando la respuesta a {e.pensando.usuario}…</p>}
          {e.actual && (
            <p className="small">
              <strong>{e.actual.usuario ? `A ${e.actual.usuario}: ` : 'Por su cuenta: '}</strong>
              {e.actual.texto}
            </p>
          )}
          {e.fila.length > 0 && <p className="muted small">En fila: {e.fila.map((f) => f.usuario).join(', ')}</p>}
        </article>
      </div>

      {(error || e.falla) && <p className="bad">{error || e.falla}</p>}
    </section>
  )
}
