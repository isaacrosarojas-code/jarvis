import { useEffect, useRef, useState } from 'react'
import { BAILA_DESDE, CELEBRA_DESDE, type ConfigVivo, type EstadoVivo, type FichaProducto } from '../../shared/vivo'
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
  /** El producto que se escribe: `nuevo` o la carpeta del que se edita. */
  const [editando, setEditando] = useState<{ cual?: string; ficha: FichaProducto & { beneficiosTexto: string } }>()
  const fotoAvatar = useRef<HTMLInputElement>(null)
  const fotosProducto = useRef<HTMLInputElement>(null)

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
        // Crear un producto o subir un avatar lo elige: lo demás que se cambió y no se guardó se queda.
        if (ruta === '/api/vivo/producto') setC((antes) => antes && { ...antes, producto: x.config.producto })
      }
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      return false
    } finally {
      setOcupado(false)
    }
  }

  /** Sube imágenes tal cual (el avatar, o fotos del producto) y deja el estado que devuelve el servidor. */
  async function subir(ruta: string, archivos: FileList | null) {
    if (!archivos?.length) return
    setOcupado(true)
    setError('')
    try {
      let x: EstadoVivo | undefined
      for (const f of Array.from(archivos)) {
        const r = await fetch(`${ruta}?nombre=${encodeURIComponent(f.name)}`, { method: 'POST', body: f })
        const d = (await r.json()) as EstadoVivo & { error?: string }
        if (!r.ok) throw new Error(d.error ?? 'No se pudo subir.')
        x = d
      }
      if (x) {
        setE(x)
        if (ruta.endsWith('avatar')) setC((antes) => antes && { ...antes, avatar: x!.config.avatar })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setOcupado(false)
      if (fotoAvatar.current) fotoAvatar.current.value = ''
      if (fotosProducto.current) fotosProducto.current.value = ''
    }
  }

  if (!e || !c) return <p className="muted">{error || 'Mirando…'}</p>
  const set = <K extends keyof ConfigVivo>(k: K, valor: ConfigVivo[K]) => setC({ ...c, [k]: valor })
  const cambiado = JSON.stringify(c) !== JSON.stringify(e.config)
  const lista = (xs: string[]) => xs.map((x) => ({ value: x, label: x.replace(/\.\w+$/, '') }))
  // Lo primero que hay que saber: si de verdad se está transmitiendo, y en qué cuenta.
  const cuenta = e.cuenta
  const aire = !e.encendido
    ? { clase: '', titulo: 'Apagado', detalle: 'Nada se transmite ni se contesta.' }
    : e.emision.emitiendo && !cuenta
      ? { clase: 'aire', titulo: 'Transmitiendo de fondo', detalle: 'JARVIS manda la señal a TikTok sin ventana y sin sonido. Conecta tu TikTok en Redes → Cuentas para que además lea tu chat.' }
    : !cuenta
      ? { clase: 'prueba', titulo: 'Modo prueba: no estás transmitiendo', detalle: 'No hay una cuenta de TikTok conectada en Redes → Cuentas, así que JARVIS no mira ningún directo. Solo contesta los comentarios que escribas aquí.' }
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
          <Icono de="regalo" /> 1. Tu producto
        </h2>
        <p className="muted small">De lo que escribas aquí salen todas las respuestas del LIVE: lo que no esté, el avatar no lo dice.</p>
        {editando ? (
          <div className="vivo-ficha">
            <div className="piloto-tres">
              <label>
                Nombre
                <input value={editando.ficha.nombre} onChange={(x) => setEditando({ ...editando, ficha: { ...editando.ficha, nombre: x.target.value } })} placeholder="Recetas Fáciles" maxLength={40} />
              </label>
              <label>
                Su página (opcional)
                <input value={editando.ficha.web} onChange={(x) => setEditando({ ...editando, ficha: { ...editando.ficha, web: x.target.value } })} placeholder="recetasfaciles.com" />
              </label>
              <label>
                La oferta (opcional)
                <input value={editando.ficha.oferta} onChange={(x) => setEditando({ ...editando, ficha: { ...editando.ficha, oferta: x.target.value } })} placeholder="Descarga inmediata" />
              </label>
            </div>
            <label>
              Qué es, en una o dos frases
              <textarea rows={2} value={editando.ficha.que_es} onChange={(x) => setEditando({ ...editando, ficha: { ...editando.ficha, que_es: x.target.value } })} placeholder="Un libro digital con 120 recetas caseras, paso a paso y con fotos." />
            </label>
            <label>
              Para quién es (opcional)
              <input value={editando.ficha.para_quien} onChange={(x) => setEditando({ ...editando, ficha: { ...editando.ficha, para_quien: x.target.value } })} placeholder="Para quien quiere cocinar rico sin complicarse." />
            </label>
            <label>
              Lo que trae o lo que hace, uno por línea
              <textarea rows={4} value={editando.ficha.beneficiosTexto} onChange={(x) => setEditando({ ...editando, ficha: { ...editando.ficha, beneficiosTexto: x.target.value } })} placeholder={'120 recetas con fotos\nLista de compras de cada receta\nSe descarga al momento'} />
            </label>
            <div className="piloto-acciones">
              <button
                className="primary"
                disabled={ocupado || !editando.ficha.nombre.trim() || !editando.ficha.que_es.trim()}
                onClick={async () => {
                  const { beneficiosTexto, ...ficha } = editando.ficha
                  if (await hacer('/api/vivo/producto', { ...ficha, beneficios: beneficiosTexto.split('\n'), cual: editando.cual })) setEditando(undefined)
                }}
              >
                Guardar producto
              </button>
              {(e.productos.length > 0 || editando.cual) && (
                <button className="ghost" onClick={() => setEditando(undefined)}>
                  Cancelar
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="vivo-fila">
              <Desplegable campo nombre="Producto" valor={c.producto} vacio={e.productos.length ? 'Elige un producto' : 'Aún no tienes productos'} opciones={e.productos.map((x) => ({ value: x.id, label: x.nombre }))} onCambio={(x) => set('producto', x)} />
              <button className="primary" disabled={e.encendido} onClick={() => setEditando({ ficha: { nombre: '', web: '', que_es: '', para_quien: '', beneficios: [], oferta: '', beneficiosTexto: '' } })}>
                <Icono de="mas" /> Nuevo producto
              </button>
              {e.ficha && c.producto === e.config.producto && (
                <button className="ghost" onClick={() => setEditando({ cual: e.config.producto, ficha: { ...e.ficha!, beneficiosTexto: e.ficha!.beneficios.join('\n') } })}>
                  <Icono de="lapiz" /> Editar
                </button>
              )}
            </div>
            {e.ficha && c.producto === e.config.producto && (
              <div className="vivo-fila muted small">
                <span>
                  {e.capturas.length ? `${e.capturas.length} ${e.capturas.length === 1 ? 'foto' : 'fotos'} del producto: el avatar las enseña cuando vienen al caso.` : 'Sin fotos: súbelas y el avatar las enseña cuando vienen al caso.'}
                </span>
                <button className="ghost" disabled={ocupado} onClick={() => fotosProducto.current?.click()}>
                  <Icono de="imagen" /> Subir fotos
                </button>
                <input ref={fotosProducto} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(x) => void subir('/api/vivo/subir-captura', x.target.files)} />
              </div>
            )}
          </>
        )}
      </div>

      <div className="piloto-brief">
        <h2>
          <Icono de="personas" /> 2. Tu avatar
        </h2>
        <div className="vivo-avatar">
          <div className="vivo-foto">{c.avatar ? <img src={`/api/vivo/avatar?archivo=${encodeURIComponent(c.avatar)}`} alt="" /> : <Icono de="personas" />}</div>
          <div className="vivo-avatar-datos">
            <div className="vivo-fila">
              <Desplegable campo nombre="Avatar" valor={c.avatar} vacio={e.avatares.length ? 'Elige una imagen' : 'Aún no tienes avatares'} opciones={lista(e.avatares)} onCambio={(x) => set('avatar', x)} />
              <button className="primary" disabled={ocupado || e.encendido} onClick={() => fotoAvatar.current?.click()}>
                <Icono de="importar" /> Subir mi avatar
              </button>
              <input ref={fotoAvatar} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(x) => void subir('/api/vivo/subir-avatar', x.target.files)} />
            </div>
            <span className="muted small">Una foto vertical de una persona o un personaje, de frente y de la cintura para arriba. Usa una tuya o una que tengas derecho a usar.</span>
            {e.config.avatar && c.avatar === e.config.avatar && (
              <div className="vivo-fila small">
                {e.animado && e.reacciones.length >= 2 ? (
                  <span className="vivo-ok">Se mueve, habla y celebra los regalos en el LIVE.</span>
                ) : e.animando && !e.animando.falla ? (
                  <span className="muted">{e.animando.paso} Tarda unos minutos; puedes seguir trabajando.</span>
                ) : (
                  <>
                    <button className="ghost" disabled={ocupado} onClick={() => hacer('/api/vivo/animar')}>
                      <Icono de="video" /> {e.animado ? 'Hacer sus reacciones a regalos' : 'Darle movimiento'}
                    </button>
                    <span className={e.animando?.falla ? 'bad' : 'muted'}>
                      {e.animando?.falla ??
                        (e.animado
                          ? 'Ya se mueve y habla. Faltan 2 clips de 8 s en tu Google Flow: uno en que celebra un regalo y otro en que baila por uno grande.'
                          : 'Sin esto se ve como una foto. Hace 4 clips de 8 s en tu Google Flow: escucha, habla, celebra un regalo y baila por uno grande.')}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="piloto-tres">
          <label>
            Su nombre
            <input value={c.nombre} onChange={(x) => set('nombre', x.target.value)} placeholder="Vale" />
          </label>
          <div className="piloto-label">
            Su voz
            <Desplegable campo nombre="Voz" valor={c.voz} vacio="La primera de JARVIS" opciones={e.voces.map((v) => ({ value: v.id, label: v.nombre }))} onCambio={(x) => set('voz', x)} />
          </div>
        </div>
      </div>

      <div className="piloto-brief">
        <h2>
          <Icono de="lapiz" /> 3. Lo que se lee y lo que pide
        </h2>
        <div className="piloto-tres">
          <label>
            Título de arriba (dos líneas, separadas con una barra |)
            <input value={c.titulo} onChange={(x) => set('titulo', x.target.value)} placeholder="Pregúntame lo que quieras|te respondo en vivo" />
          </label>
          <label>
            Qué pide a quien mira
            <input value={c.cta} onChange={(x) => set('cta', x.target.value)} placeholder="El link está en mi perfil" />
          </label>
        </div>
      </div>

      {cambiado && (
        <div className="piloto-acciones vivo-guardar">
          <button className="primary" disabled={ocupado} onClick={() => hacer('/api/vivo/config', c)}>
            Guardar cambios
          </button>
          <button className="ghost" onClick={() => setC(e.config)}>
            Deshacer
          </button>
        </div>
      )}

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
            {cuenta ? `Lee el chat de @${cuenta}, tu TikTok conectado en Redes → Cuentas: transmite con esa misma cuenta.` : 'Conecta tu TikTok en Redes → Cuentas para que JARVIS lea el chat de tu directo. Sin eso, solo contesta los comentarios de prueba.'}
          </p>
          <div className="piloto-acciones">
            {e.encendido ? (
              <button className="ghost" disabled={ocupado} onClick={() => hacer('/api/vivo/apagar')}>
                Apagar
              </button>
            ) : (
              <button className="primary" disabled={ocupado || cambiado || !e.config.producto} title={!e.config.producto ? 'Primero crea o elige tu producto' : cambiado ? 'Guarda los cambios primero' : undefined} onClick={() => hacer('/api/vivo/encender')}>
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
          <div className="vivo-fondo">
            <strong>Regalos y likes</strong>
            <span className="muted small">
              {e.lectura === 'directa'
                ? 'Lee tu directo sin navegador: ve cada regalo y agradece a quien lo mandó por su nombre, antes que los comentarios.'
                : 'Para ver los regalos y los likes, pega tu llave gratis de Euler Stream en Opciones → Integraciones → TikTok LIVE. Sin ella solo lee los comentarios.'}
            </span>
            <div className="vivo-contadores">
              <span><b>{e.contadores.regalos}</b> regalos</span>
              <span><b>{e.contadores.diamantes}</b> diamantes</span>
              <span><b>{e.contadores.likes}</b> likes</span>
              {e.contadores.espectadores !== undefined && <span><b>{e.contadores.espectadores}</b> mirando</span>}
            </div>
            <table className="vivo-reacciones small">
              <tbody>
                <tr><td>Menos de {CELEBRA_DESDE} diamantes</td><td>Le da las gracias por su nombre</td></tr>
                <tr><td>De {CELEBRA_DESDE} a {BAILA_DESDE - 1}</td><td>Las gracias y {e.reacciones.includes('celebra') ? 'su clip celebrando' : 'su clip hablando (aún no tiene el de celebrar)'}</td></tr>
                <tr><td>{BAILA_DESDE} o más</td><td>Las gracias y {e.reacciones.includes('baila') ? 'su clip bailando' : 'su clip hablando (aún no tiene el de bailar)'}</td></tr>
              </tbody>
            </table>
            {e.regalos.length > 0 && <span className="muted small">Por agradecer: {e.regalos.map((r) => `${r.usuario} (${r.cantidad} ${r.nombre})`).join(', ')}</span>}
            <div className="piloto-acciones">
              <button className="ghost" disabled={!e.encendido || ocupado} onClick={() => hacer('/api/vivo/regalo-prueba', {})}>
                Probar un regalo pequeño
              </button>
              <button className="ghost" disabled={!e.encendido || ocupado} onClick={() => hacer('/api/vivo/regalo-prueba', { grande: true })}>
                Probar uno grande
              </button>
            </div>
          </div>
          <details className="vivo-guia">
            <summary>La otra forma: con TikTok LIVE Studio, paso a paso</summary>
            <ol className="vivo-pasos">
              <li>En TikTok, en tu celular, pulsa «+» y busca «LIVE». Si no aparece, tu cuenta todavía no puede transmitir: TikTok lo abre cuando la cuenta crece.</li>
              <li>Instala TikTok LIVE Studio en esta computadora (el programa oficial de TikTok para transmitir) y entra con esa cuenta.</li>
              <li>Esa cuenta tiene que ser la misma conectada en JARVIS, en Redes → Cuentas: de ahí lee el chat.</li>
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
          <p>Escribe un comentario como si fueras alguien del público y mira aquí cómo lo contesta.</p>
          {e.encendido && (
            <div className="vivo-previa">
              <iframe src="/vivo.html?emisor=1" title="La pantalla del LIVE" />
            </div>
          )}
          <form
            className="vivo-prueba"
            onSubmit={async (x) => {
              x.preventDefault()
              if (await hacer('/api/vivo/comentario', { usuario: 'prueba', texto: prueba })) setPrueba('')
            }}
          >
            <input value={prueba} onChange={(x) => setPrueba(x.target.value)} placeholder={e.encendido ? '¿Cómo funciona? ¿Cuánto cuesta?' : 'Enciende el LIVE para probarlo'} disabled={!e.encendido} />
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
