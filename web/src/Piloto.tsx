import { useEffect, useState } from 'react'
import { IDIOMAS_PILOTO, INACTIVA_MIN, MANUAL_MAX, TOPE_MAX, type AnguloEnPrueba, type BriefPiloto, type IdiomaPiloto, type TurnoPiloto, type VistaPiloto } from '../../shared/piloto'
import { api } from './api'
import { Confirm } from './Confirm'
import { Desplegable } from './Desplegable'
import { Icono } from './Iconos'
import { rutaRedes } from './redes-ruta'
import './Piloto.css'

/**
 * Redes → Piloto (`server/piloto.ts`): el brief de la marca, arriba, y debajo los dos modos, cada uno en su tarjeta y con
 * su explicación. El manual hace los videos que pidas al pulsar y los deja por revisar; el automático, apagado por
 * defecto, se enciende tras un aviso de que gasta y publica solo, y se apaga con un clic. Encendido, la barra lateral lo
 * dice siempre (`AvisoPiloto`).
 */

const miles = (n: number) => n.toLocaleString('es-PE')
/** A cuántos al día se vuelve cuando TikTok frena la cuenta: con tres, casi todos se vieron (10–26 dic 2026). */
const CALMA = 3

/** Cómo le va en TikTok a un video del piloto, si ya se midió (`server/piloto-aprende.ts`). */
function Vistas({ t }: { t: TurnoPiloto }) {
  const m = t.metricas
  if (!m) return <span />
  const detalle = `${miles(m.likes)} me gusta · ${miles(m.comentarios)} comentarios · ${miles(m.compartidos + m.guardados)} compartidos o guardados`
  return (
    <a className="ghost small piloto-vistas" href={m.url} target="_blank" rel="noreferrer" title={detalle}>
      {miles(m.vistas)} vistas
    </a>
  )
}

const VA: Record<AnguloEnPrueba['estado'], string> = { gana: 'Gana: se repite', probando: 'Probando', nuevo: 'Por probar', descansa: 'Descansa' }

/**
 * Las historias que el piloto prueba y cómo les va (`server/piloto-angulos.ts`): cuál se ve más, cuál se repite, cuál
 * descansa, y lo que la gente está viendo afuera esta semana.
 */
function Historias({ v, ocupado, hacer }: { v: VistaPiloto; ocupado: boolean; hacer: (ruta: string, datos: unknown, listo?: string) => void }) {
  const encendidas = v.config.auto.historias !== false
  const tope = Math.max(v.normal ?? 1, ...(v.angulos ?? []).map((a) => a.media))
  const gana = v.angulos?.find((a) => a.estado === 'gana')
  return (
    <div className="piloto-brief piloto-historias">
      <h2>
        <Icono de="pulso" /> Historias que hacen crecer la cuenta
      </h2>
      <p>
        {!encendidas
          ? 'Apagado: todos los videos van en el estilo de tu brief y hablan de tu producto.'
          : gana
            ? `«${gana.nombre}» es la que más se ve: dos de cada tres videos van por ahí y el otro sigue buscando. Todas acaban presentando tu app.`
            : `JARVIS prueba cada tipo de historia dos veces y mide cuántos la ven. La que pase de ${miles(Math.max(400, (v.normal ?? 130) * 3))} vistas se repite y, si dejó una duda, sigue en otra parte; la que no, descansa. Todas acaban presentando tu app. Lo normal de tu cuenta hoy son ${miles(v.normal ?? 130)}.`}
      </p>
      {encendidas && (
        <ul className="piloto-angulos">
          {(v.angulos ?? []).map((a) => (
            <li key={a.nombre} className={a.estado}>
              <span className="piloto-que">
                <span className="piloto-titulo">{a.nombre}</span>
                <span className="muted small" title={a.visto}>
                  {a.mejor ? (
                    <>
                      Su mejor: <a href={a.mejor.url} target="_blank" rel="noreferrer">{a.mejor.gancho || 'verlo'}</a>, {miles(a.mejor.vistas)} vistas
                    </>
                  ) : a.videos ? (
                    `${a.videos} ${a.videos === 1 ? 'video hecho' : 'videos hechos'}, falta medir`
                  ) : (
                    a.visto ? `Afuera: ${a.visto}` : 'Aún no se prueba'
                  )}
                </span>
              </span>
              <span className={a.medidos ? 'piloto-barra' : ''} aria-hidden="true">
                {a.medidos > 0 && <i style={{ transform: `scaleX(${Math.max(0.03, a.media / tope)})` }} />}
              </span>
              <span className="piloto-media">{a.medidos ? `${miles(a.media)} vistas` : ''}</span>
              <span className="piloto-va">{VA[a.estado]}</span>
            </li>
          ))}
        </ul>
      )}
      {encendidas && (
        <details className="piloto-afuera">
          <summary>
            Lo que la gente está viendo esta semana
            <span className="muted small">{v.tendencias ? `, leído el ${new Date(v.tendencias.t).toLocaleString()}` : ', aún sin leer'}</span>
          </summary>
          {v.tendencias?.videos.length ? (
            <ol>
              {v.tendencias.videos.map((x) => (
                <li key={x.url}>
                  <a href={x.url} target="_blank" rel="noreferrer">{x.titulo}</a>
                  <span className="muted small"> {miles(x.vistas)} vistas, de {x.canal}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted small">{v.tendencias?.falla ?? 'JARVIS lo mira solo una vez al día, en YouTube Shorts.'}</p>
          )}
          <button className="ghost small" disabled={ocupado} onClick={() => hacer('/api/piloto/tendencias', {}, 'Listo: ya miré lo de hoy.')}>
            Mirar ahora
          </button>
        </details>
      )}
      <label className="piloto-check">
        <input type="checkbox" checked={encendidas} disabled={ocupado} onChange={(e) => hacer('/api/piloto/auto', { historias: e.target.checked })} />
        Probar historias con la gente del pueblo y repetir la que más se vea
      </label>
      {encendidas && (
        <label className="piloto-check">
          <input type="checkbox" checked={v.config.auto.soloNovelas === true} disabled={ocupado} onChange={(e) => hacer('/api/piloto/auto', { soloNovelas: e.target.checked })} />
          Solo novelas animadas con Gemini, sin las que se dibujan en la computadora (unas 4 al día)
        </label>
      )}
    </div>
  )
}

const ESTADO: Record<TurnoPiloto['estado'], string> = { haciendo: 'Haciéndose', por_revisar: 'Por revisar', programado: 'En la cola de redes', error: 'Falló' }
const lineas = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)
/** Avisa a la barra lateral de que el automático cambió. */
const avisar = () => dispatchEvent(new Event('jarvis-piloto'))
const conY = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : xs[0] ?? '')

export function Piloto() {
  const [v, setV] = useState<VistaPiloto>()
  const [b, setB] = useState<BriefPiloto>()
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [cuantos, setCuantos] = useState(1)
  const [encender, setEncender] = useState(false)
  const [hecho, setHecho] = useState('')

  useEffect(() => {
    // Lo que se hace cambia de estado solo: se mira cada medio minuto mientras esta pestaña está abierta.
    const leer = () => api<VistaPiloto>('/api/piloto').then((x) => (setV(x), setB((antes) => antes ?? x.config.brief)), (e) => setError(e.message))
    leer()
    const t = setInterval(leer, 30_000)
    return () => clearInterval(t)
  }, [])

  async function hacer(ruta: string, datos: unknown, listo?: string) {
    setOcupado(true)
    setError('')
    setHecho('')
    try {
      const x = await api<VistaPiloto>(ruta, datos)
      setV(x)
      // El servidor recorta espacios y líneas vacías: el campo queda como se guardó, o «Guardar» no se iría nunca.
      if (ruta === '/api/piloto/brief') setB(x.config.brief)
      if (listo) setHecho(listo)
    } catch (e) {
      // Decir que no al aviso de más de dos videos no es un fallo: llega sin texto.
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setOcupado(false)
    }
  }

  /** Abre en el explorador la carpeta donde el usuario deja las capturas de su app, su logo y sus sonidos. */
  async function abrirMaterial() {
    setError('')
    try {
      const { ruta } = await api<{ ruta: string }>('/api/piloto/material', {})
      await api('/api/open', { path: ruta })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  if (!v || !b) return <p className="muted">{error || 'Mirando…'}</p>
  const set = <K extends keyof BriefPiloto>(k: K, valor: BriefPiloto[K]) => (setB({ ...b, [k]: valor }), setHecho(''))
  const cambiado = JSON.stringify(b) !== JSON.stringify(v.config.brief)
  const sinMarca = !v.config.brief.marca.trim()
  const auto = v.config.auto
  const estilo = v.estilos.find((e) => e.id === b.cardId)?.title ?? 'Video explicativo'

  return (
    <section className="piloto">
      <p className="muted piloto-intro">
        El piloto hace videos verticales de tu marca a partir de su brief, cada uno en su hilo. Tiene dos modos, aparte: en el manual tú pides y tú decides qué se publica; el automático los hace y los publica solo.
      </p>

      {v.freno && (
        <div className="piloto-freno">
          <p className="piloto-gasta">
            <Icono de="alerta" />
            <span>
              TikTok no enseñó tus últimos {v.freno.videos} videos, desde el {new Date(v.freno.desde).toLocaleDateString('es', { day: 'numeric', month: 'long' })}: casi nadie los vio, así que no cuentan para decidir qué historia funciona. Suele ayudar publicar
              menos unos días.
            </span>
          </p>
          {auto.encendido && auto.tope > CALMA && (
            <button className="ghost" disabled={ocupado} onClick={() => hacer('/api/piloto/auto', { tope: CALMA }, `Listo: desde ahora, ${CALMA} al día. Lo ya programado sale igual.`)}>
              Bajar a {CALMA} al día
            </button>
          )}
        </div>
      )}

      <Historias v={v} ocupado={ocupado} hacer={hacer} />

      <div className="piloto-brief">
        <h2>
          <Icono de="lapiz" /> Brief de la marca <span className="muted small">· lo usan los dos modos</span>
        </h2>
        <label>
          De qué trata la marca
          <textarea rows={3} value={b.marca} onChange={(e) => set('marca', e.target.value)} placeholder="Una cafetería de barrio que tuesta su propio café" />
        </label>
        <div className="piloto-dos">
          <label>
            A quién le habla
            <input value={b.publico} onChange={(e) => set('publico', e.target.value)} placeholder="Gente que toma café en casa" />
          </label>
          <label>
            Llamada a la acción
            <input value={b.cta} onChange={(e) => set('cta', e.target.value)} placeholder="Pide tu bolsa" />
          </label>
        </div>
        <div className="piloto-dos">
          <label>
            Temas o dolores (uno por línea; rotan)
            <textarea rows={3} value={b.temas.join('\n')} onChange={(e) => set('temas', e.target.value.split('\n'))} onBlur={() => set('temas', lineas(b.temas.join('\n')))} />
          </label>
          <label>
            Ganchos de muestra (opcional, uno por línea): enseñan el tono, y cada video escribe uno nuevo
            <textarea rows={3} value={b.ganchos.join('\n')} onChange={(e) => set('ganchos', e.target.value.split('\n'))} onBlur={() => set('ganchos', lineas(b.ganchos.join('\n')))} />
          </label>
        </div>
        <label>
          Todo lo demás que JARVIS deba saber (sin límite: lo que hace tu producto, lo que sí y lo que no se dice, cómo quieres que se vean)
          <textarea rows={5} value={b.notas} onChange={(e) => set('notas', e.target.value)} placeholder="Que cada video enseñe la app por dentro. Que sea una historia con los mismos personajes. Nunca digas precios." />
        </label>
        <label>
          Videos parecidos a lo que quieres (un enlace por línea, de TikTok, Reels o Shorts). JARVIS los mira una vez y aprende su gancho, su ritmo y su estructura, sin copiarlos
          <textarea rows={3} value={b.referencias.join('\n')} onChange={(e) => set('referencias', e.target.value.split('\n'))} onBlur={() => set('referencias', lineas(b.referencias.join('\n')))} placeholder="https://www.tiktok.com/@cuenta/video/…" />
        </label>
        <div className="piloto-dos">
          <label>
            Qué buscar en TikTok para ver a tu competencia (uno por línea)
            <textarea rows={3} value={b.busquedas.join('\n')} onChange={(e) => set('busquedas', e.target.value.split('\n'))} onBlur={() => set('busquedas', lineas(b.busquedas.join('\n')))} placeholder="vender productos digitales" />
          </label>
          <label>
            Cuentas de tu competencia en TikTok (@usuario, una por línea)
            <textarea rows={3} value={b.competidores.join('\n')} onChange={(e) => set('competidores', e.target.value.split('\n'))} onBlur={() => set('competidores', lineas(b.competidores.join('\n')))} placeholder="@cuenta" />
          </label>
        </div>
        <p className="muted small">
          {v.competencia
            ? `${v.competencia.estudiando ? 'Estudiando a la competencia ahora. ' : ''}Último estudio: ${new Date(v.competencia.t).toLocaleString()}, ${v.competencia.videos} videos que les funcionan. Cada video estudia unos distintos y toma su estructura, nunca su texto.${v.competencia.falla ? ` ${v.competencia.falla}.` : ''}`
            : 'Cada día JARVIS mira qué le funciona a tu competencia y cada video aprende de eso, sin copiar.'}
        </p>
        {v.competencia?.falla?.includes('QR') && (
          <div className="piloto-acciones">
            <button className="primary" disabled={ocupado} onClick={() => hacer('/api/piloto/entrar-tiktok', {}, 'Se abrió la ventana de TikTok: escanea el código QR con una cuenta que solo busque, y ciérrala.')}>
              Entrar a TikTok para buscar
            </button>
          </div>
        )}
        <div className="piloto-material">
          <span>
            <Icono de="carpeta" /> Material de tu marca: {v.material.archivos.length ? `${v.material.archivos.length} ${v.material.archivos.length === 1 ? 'archivo' : 'archivos'}` : 'aún nada'}
            <span className="muted small"> · capturas de tu app por dentro (sin datos de clientes), tu logo, sonidos y videos tuyos</span>
          </span>
          <button className="ghost" onClick={abrirMaterial}>
            Abrir la carpeta
          </button>
        </div>
        <div className="piloto-tres">
          <label>
            Tono
            <input value={b.tono} onChange={(e) => set('tono', e.target.value)} placeholder="Cercano y con humor" />
          </label>
          <div className="piloto-label">
            Idioma
            <Desplegable campo nombre="Idioma" valor={b.idioma} opciones={Object.entries(IDIOMAS_PILOTO).map(([value, label]) => ({ value, label }))} onCambio={(x) => set('idioma', x as IdiomaPiloto)} />
          </div>
          <div className="piloto-label">
            Estilo de video
            <Desplegable campo nombre="Estilo de video" valor={b.cardId || 'video-explicativo'} opciones={v.estilos.map((e) => ({ value: e.id, label: e.title }))} onCambio={(x) => set('cardId', x)} />
          </div>
        </div>
        {cambiado && (
          <div className="piloto-acciones">
            <button className="primary" disabled={ocupado} onClick={() => hacer('/api/piloto/brief', b, 'Brief guardado.')}>
              Guardar el brief
            </button>
          </div>
        )}
      </div>

      <div className="piloto-modos">
        <article className="piloto-modo">
          <header>
            <Icono de="claqueta" />
            <h2>Manual</h2>
            <span className="piloto-estado">Solo cuando pulsas</span>
          </header>
          <p>
            Pides cuántos y JARVIS los hace ahora, uno por hilo, {auto.historias !== false && v.angulos ? 'con la historia que toca probar' : `en «${estilo}»`}. Al terminar quedan por revisar: en <a href={rutaRedes('publicaciones')}>Publicaciones</a> decides cuál se programa y cuándo, con su texto a la vista.
          </p>
          <p className="muted small">Nunca crea nada solo ni publica nada solo.</p>
          <div className="piloto-acciones">
            <span className="piloto-campo">
              Hacer
              <input type="number" min={1} max={MANUAL_MAX} aria-label="Cuántos videos" value={cuantos} onChange={(e) => setCuantos(Math.min(MANUAL_MAX, Math.max(1, Math.round(Number(e.target.value)) || 1)))} />
              {cuantos === 1 ? 'video' : 'videos'}
            </span>
            <button
              className="primary"
              disabled={ocupado || sinMarca || cambiado}
              title={sinMarca ? 'Cuenta de qué trata la marca primero' : cambiado ? 'Guarda el brief primero' : undefined}
              onClick={() => hacer('/api/piloto/manual', { n: cuantos }, cuantos === 1 ? 'Listo: el video ya se está haciendo.' : `Listo: los ${cuantos} videos ya se están haciendo.`)}
            >
              Hacer ahora
            </button>
          </div>
        </article>

        <article className={`piloto-modo auto${auto.encendido ? ' on' : ''}`}>
          <header>
            <Icono de="calendario" />
            <h2>Automático</h2>
            <span className="piloto-estado">{auto.encendido ? 'Encendido' : 'Apagado'}</span>
          </header>
          <p>
            Cada día que toca en tu <a href={rutaRedes('calendario')}>ritmo de publicación</a>, hace hasta {auto.tope} {auto.tope === 1 ? 'video' : 'videos'} solo y {auto.tope === 1 ? 'lo programa' : 'los programa'} sin
            preguntarte en la cola de redes, en sus horas{v.hoy.horas.length ? ` (hoy le quedan ${conY(v.hoy.horas)})` : ''}. Trabaja mientras JARVIS está abierto.
          </p>
          <p className="piloto-gasta small">
            <Icono de="alerta" /> Gasta tokens de tu agente y créditos (voz, imágenes) sin que nadie mire, y publica en tus cuentas sin que lo revises.
          </p>
          <div className="piloto-acciones">
            <span className="piloto-campo">
              Tope:
              <input
                type="number"
                min={1}
                max={TOPE_MAX}
                aria-label="Tope de videos al día"
                value={auto.tope}
                disabled={ocupado}
                onChange={(e) => hacer('/api/piloto/auto', { tope: Math.min(TOPE_MAX, Math.max(1, Math.round(Number(e.target.value)) || 1)) })}
              />
              al día
            </span>
            {auto.encendido ? (
              <button className="primary danger" disabled={ocupado} onClick={() => hacer('/api/piloto/auto', { encendido: false }, 'Automático apagado. Lo que aún se hace quedará por revisar.').then(avisar)}>
                Apagar
              </button>
            ) : (
              <button className="primary" disabled={ocupado || sinMarca || cambiado || !v.hoy.conectada} title={!v.hoy.conectada ? 'Conecta una red en Cuentas primero' : sinMarca ? 'Cuenta de qué trata la marca primero' : cambiado ? 'Guarda el brief primero' : undefined} onClick={() => setEncender(true)}>
                Encender…
              </button>
            )}
          </div>
          {auto.encendido && (
            <p className="muted small">
              Hoy lleva {v.hoy.hechos} de {auto.tope}.{v.hoy.horas.length ? '' : ' Hoy ya no le quedan horas en tu ritmo: va dejando hechos los del día siguiente (los de las próximas 24 h).'}{' '}
              No hace falta que abras JARVIS: arranca con la computadora, trabaja de fondo y no la deja dormir mientras hace o sube un video. Lo que ya subió a TikTok sale a su hora aunque la apagues.
            </p>
          )}
          {!auto.encendido && !v.hoy.conectada && (
            <p className="muted small">
              Para encenderlo, conecta una red en <a href={rutaRedes('cuentas')}>Cuentas</a>.
            </p>
          )}
          <div className="piloto-cuando">
            <label className="piloto-check">
              <input type="checkbox" checked={auto.soloInactiva} disabled={ocupado} onChange={(e) => hacer('/api/piloto/auto', { soloInactiva: e.target.checked })} />
              Empezar un video solo cuando no uso la computadora ({INACTIVA_MIN} min sin tocarla)
            </label>
            <span className="piloto-campo">
              o en mi horario:
              <input type="time" aria-label="Desde" value={auto.horario?.desde ?? ''} disabled={ocupado} onChange={(e) => e.target.value && hacer('/api/piloto/auto', { horario: { desde: e.target.value, hasta: auto.horario?.hasta ?? '07:00' } })} />
              a
              <input type="time" aria-label="Hasta" value={auto.horario?.hasta ?? ''} disabled={ocupado} onChange={(e) => e.target.value && hacer('/api/piloto/auto', { horario: { desde: auto.horario?.desde ?? '23:00', hasta: e.target.value } })} />
              {auto.horario && (
                <button className="ghost small" disabled={ocupado} onClick={() => hacer('/api/piloto/auto', { horario: null })}>
                  Quitar
                </button>
              )}
            </span>
            <span className="piloto-campo">
              Espera si hay menos de
              <input type="number" min={0} max={32} step={1} aria-label="Memoria libre mínima en GB" value={auto.memoriaMin} disabled={ocupado} onChange={(e) => hacer('/api/piloto/auto', { memoriaMin: Math.max(0, Math.min(32, Number(e.target.value) || 0)) })} />
              GB de memoria libre
            </span>
            <p className="muted small">
              Hace un video a la vez y con prioridad baja. Si su hora de publicar ya está a menos de 3 horas, lo empieza aunque estés usando la computadora, para que el video salga.
            </p>
            {auto.encendido && (
              <div className="piloto-acciones">
                {(auto.pausaHasta ?? 0) > Date.now() ? (
                  <button className="primary" disabled={ocupado} onClick={() => hacer('/api/piloto/auto', { pausar: 0 }, 'Piloto reanudado.')}>
                    Reanudar (pausado hasta las {new Date(auto.pausaHasta!).toTimeString().slice(0, 5)})
                  </button>
                ) : (
                  <button className="ghost" disabled={ocupado} onClick={() => hacer('/api/piloto/auto', { pausar: 120 }, 'Pausado 2 horas: no empieza ningún video nuevo.')}>
                    Pausar 2 horas
                  </button>
                )}
              </div>
            )}
            {auto.encendido && v.espera && v.espera !== 'trabajando' && v.espera !== 'tope' && v.espera !== 'sin_horas' && <p className="small">Ahora: {v.espera}</p>}
            {auto.encendido && v.espera === 'trabajando' && <p className="small">Ahora: haciendo un video.</p>}
          </div>
        </article>
      </div>

      {v?.falla && v.config.auto.encendido && <p className="bad small">El automático no pudo hacer su último video: {v.falla}</p>}
      {error && <p className="bad small">{error}</p>}
      {hecho && <p className="piloto-hecho small">{hecho}</p>}

      {v.ultimos.length > 0 && (
        <div className="piloto-lista">
          <h2>Lo último del piloto</h2>
          <p className="muted small">
            {v.fallaMedir
              ? `No pude leer cómo les va en TikTok: ${v.fallaMedir}. Lo vuelvo a intentar en unas horas.`
              : 'Cada 6 horas leo cómo les va en TikTok a los publicados, y el siguiente video aprende de los que más funcionan, con otro ángulo y sin repetir ningún gancho.'}
          </p>
          {v.ultimos.map((t) => (
            <div key={t.id} className="piloto-turno">
              <div className="piloto-que">
                <span className="piloto-titulo">{(t.usado?.gancho || t.gancho || t.tema || t.angulo || 'Video').replace(/\*/g, '')}</span>
                <span className="muted small">
                  {t.modo === 'auto' ? 'Automático' : 'Manual'}
                  {t.angulo ? ` · ${t.angulo}` : ''}
                  {t.usado?.capitulo ? ` · ${t.usado.capitulo}` : ''}
                  {t.estado === 'error' && t.error ? ` · ${t.error}` : ''}
                </span>
              </div>
              <span className={`small ${t.estado === 'error' ? 'bad' : 'muted'}`} title={t.error}>
                {t.metricas ? 'Publicado' : ESTADO[t.estado]}
                {t.ia && t.estado === 'haciendo' ? ` con ${t.ia}` : ''}
              </span>
              <Vistas t={t} />
              {t.estado === 'error' && !t.ruta && (
                <button className="ghost small" title="Termina este video desde lo que ya tiene hecho" disabled={ocupado} onClick={() => hacer('/api/piloto/retomar', { id: t.id }, 'El video sigue desde donde se quedó.')}>
                  Terminarlo
                </button>
              )}
              <a className="ghost small" href={`#/s/${t.sesion}`}>
                Abrir hilo
              </a>
              {t.estado !== 'haciendo' && (
                <button className="ghost" aria-label="Quitar de la lista" title="Quitar de la lista (el hilo y el video se quedan)" disabled={ocupado} onClick={() => hacer('/api/piloto/descartar', { id: t.id })}>
                  <Icono de="cerrar" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {encender && (
        <Confirm
          title="¿Encender el piloto automático?"
          action="Sí, encenderlo"
          danger
          enfocarCancelar
          onConfirm={async () => {
            setV(await api<VistaPiloto>('/api/piloto/auto', { encendido: true, acepto: true }))
            avisar()
          }}
          onClose={() => setEncender(false)}
        >
          <p>Mientras esté encendido, cada día que toca JARVIS hace hasta {auto.tope} {auto.tope === 1 ? 'video' : 'videos'} de «{estilo}» sin preguntarte:</p>
          <ul>
            <li>Gasta tokens de tu agente y créditos de voz e imágenes sin que nadie mire.</li>
            <li>Publica solo en tus redes conectadas, con el texto que escriba tu agente, sin que lo revises.</li>
          </ul>
          <p className="muted">Se apaga con un clic, aquí o desde la barra lateral. Lo que se esté haciendo al apagarlo queda por revisar.</p>
        </Confirm>
      )}
    </section>
  )
}

/** En la barra lateral, mientras el automático está encendido: siempre a la vista, y lleva a donde se apaga. */
export function AvisoPiloto({ connected }: { connected: boolean }) {
  const [encendido, setEncendido] = useState(false)
  const [falla, setFalla] = useState<string>()
  useEffect(() => {
    const leer = () => api<{ encendido: boolean; falla?: string }>('/api/piloto/encendido').then((r) => (setEncendido(r.encendido), setFalla(r.falla)), () => {})
    if (connected) leer()
    addEventListener('jarvis-piloto', leer)
    // Una falla llega con la vuelta del automático (cada 10 min), no con un clic: se vuelve a mirar cada 2 min.
    const reloj = connected ? setInterval(leer, 120_000) : undefined
    return () => (removeEventListener('jarvis-piloto', leer), clearInterval(reloj))
  }, [connected])
  if (!encendido) return null
  return (
    <button className={`aviso-piloto${falla ? ' falla' : ''}`} title={falla ? `El piloto automático no pudo hacer su último video: ${falla}` : 'El piloto automático está encendido: hace y publica videos solo. Pulsa para verlo o apagarlo.'} onClick={() => (location.hash = rutaRedes('piloto'))}>
      {falla ? 'Piloto: falló' : 'Piloto'}
    </button>
  )
}
