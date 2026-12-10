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
  const [servidor, setServidor] = useState<string>()
  const [clave, setClave] = useState('')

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
  // Lo primero que hay que saber: si de verdad se está transmitiendo, y en qué cuenta.
  const cuenta = e.config.cuenta
  const aire = !e.encendido
    ? { clase: '', titulo: 'Apagado', detalle: 'Nada se transmite ni se contesta.' }
    : e.emision.emitiendo && !cuenta
      ? { clase: 'aire', titulo: 'Transmitiendo de fondo', detalle: 'JARVIS manda la señal a TikTok sin ventana y sin sonido en tu computadora. Pon tu @usuario para que además lea tu chat.' }
    : !cuenta
      ? { clase: 'prueba', titulo: 'Modo prueba: no estás transmitiendo', detalle: 'No pusiste tu @usuario de TikTok, así que JARVIS no mira ningún directo. Solo contesta los comentarios que escribas aquí.' }
      : e.alAire
        ? { clase: 'aire', titulo: `Al aire: @${cuenta} está transmitiendo`, detalle: 'JARVIS lee su chat, saluda a quien entra y contesta los comentarios.' }
        : e.alAire === false
          ? { clase: 'prueba', titulo: `@${cuenta} no está en directo ahora`, detalle: 'Cuando empieces el directo en TikTok LIVE Studio con esa cuenta, JARVIS lo ve solo en unos segundos.' }
          : { clase: 'prueba', titulo: `Buscando el directo de @${cuenta}…`, detalle: 'Tarda unos segundos.' }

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
            <span className="piloto-estado">{e.encendido ? 'Encendido' : 'Apagado'}</span>
          </header>
          <div className={`vivo-aire ${aire.clase}`} role="status">
            <strong>{aire.titulo}</strong>
            <span>{aire.detalle}</span>
          </div>
          <p className="muted small">
            JARVIS arma la pantalla y contesta, pero no transmite: sales al aire cuando empiezas el directo en TikTok LIVE Studio. La cuenta que transmite es la que tiene la sesión abierta en LIVE Studio; pon aquí ese mismo @usuario para que JARVIS lea su chat.
          </p>
          <div className="piloto-acciones">
            {e.encendido ? (
              <button className="ghost" disabled={ocupado} onClick={() => hacer('/api/vivo/apagar')}>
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
          <div className="vivo-fondo">
            <strong>Transmitir de fondo, sin ventana ni sonido</strong>
            <span className="muted small">
              Con la clave de transmisión de tu cuenta, JARVIS manda el LIVE a TikTok por dentro: no abre ninguna ventana, no suena nada en tu computadora y puedes seguir trabajando. La clave la da TikTok a las cuentas que ya pueden hacer LIVE (en TikTok LIVE, «Transmitir desde computadora»). Pégala tú aquí; se guarda solo en esta computadora y no se vuelve a mostrar.
            </span>
            <div className="vivo-prueba">
              <input value={servidor ?? e.emision.servidor} onChange={(x) => setServidor(x.target.value)} placeholder="Servidor: rtmp://…" disabled={e.encendido} />
              <input type="password" autoComplete="off" value={clave} onChange={(x) => setClave(x.target.value)} placeholder={e.emision.conClave ? 'Clave guardada (pega otra para cambiarla)' : 'Clave de transmisión'} disabled={e.encendido} />
              <button
                className="ghost"
                disabled={e.encendido || ocupado || (!clave.trim() && (servidor ?? e.emision.servidor) === e.emision.servidor)}
                onClick={async () => {
                  if (await hacer('/api/vivo/emision', { servidor: servidor ?? e.emision.servidor, clave })) setClave('')
                }}
              >
                Guardar
              </button>
            </div>
            <span className={`small ${e.emision.falla ? 'bad' : 'muted'}`}>
              {e.emision.falla ?? (e.emision.emitiendo ? 'Transmitiendo de fondo ahora.' : e.emision.conClave && e.emision.servidor ? 'Listo: al encender, transmite de fondo.' : 'Sin clave: al encender solo hay pantalla (para probar, o para TikTok LIVE Studio).')}
            </span>
          </div>
          <details className="vivo-guia">
            <summary>La otra forma: con TikTok LIVE Studio, paso a paso</summary>
            <ol className="vivo-pasos">
              <li>En TikTok, en tu celular, pulsa «+» y busca «LIVE». Si no aparece, tu cuenta todavía no puede transmitir: TikTok lo abre cuando la cuenta crece.</li>
              <li>Instala TikTok LIVE Studio en esta computadora (el programa oficial de TikTok para transmitir) y entra con esa cuenta.</li>
              <li>Arriba, escribe ese mismo @usuario en «Tu @usuario de TikTok» y guarda. Si el LIVE está encendido, apágalo antes.</li>
              <li>Pulsa «Encender» y «Abrir la pantalla del LIVE». Pulsa una vez sobre la pantalla para activar el sonido.</li>
              <li>En LIVE Studio, añade como fuente la ventana «JARVIS · En vivo», en vertical, y el sonido de la computadora.</li>
              <li>Empieza el directo en LIVE Studio. En unos segundos aquí dirá «Al aire».</li>
            </ol>
          </details>
          <p className="muted small">Cada respuesta gasta tokens de tu agente; los saludos y lo que dice cuando nadie pregunta, no. No escribe en tu chat ni toca tu cuenta.</p>
        </article>

        <article className="piloto-modo">
          <header>
            <Icono de="responder" />
            <h2>Pruébalo sin transmitir</h2>
            <span className="piloto-estado">{e.atendidos} contestados · {e.saludados} saludados</span>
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
