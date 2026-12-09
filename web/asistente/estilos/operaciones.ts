import { esTierra } from './mundo'

/**
 * «Centro de operaciones»: JARVIS como un panel de monitoreo de pantalla completa, del reel de referencia (dic-2026).
 * Barra de arriba con nombre, contadores y hora; a la izquierda el feed en vivo y las fuentes principales; al centro un
 * globo de puntos que gira con arcos entre ciudades; a la derecha CPU, red, señal y un núcleo de barras; abajo la terminal,
 * que muestra la conversación real con JARVIS y donde se escribe.
 *
 * Todo es real (`vivo`, de `asistente/bridge/monitor.mjs`): el feed son las conexiones de tu computadora que se abren y
 * se cierran (programa, país de la IP, servicio), el mapa dibuja arcos de donde estás a esos países, el top son los
 * programas que más memoria usan, y a la derecha la CPU, la red, tu voz y cada núcleo. Solo la vista previa chiquita de
 * «Elegir estilo» (`mini`, sin `vivo`) se mueve con un ejemplo.
 * Es un pintor de lienzo puro: `crearOperaciones()` guarda su estado y `pintar(cx, t, W, H, datos)` dibuja el instante `t`
 * (segundos). Sirve igual a pantalla completa y en la vista previa de «Elegir estilo».
 */

export type LineaOps = { quien: 'yo' | 'jarvis'; texto: string }

export type DatosOps = {
  fase: string
  /** Volumen de la voz (0–1). */
  nivel: number
  cpu: number | null
  mem: number | null
  lineas: LineaOps[]
  /** Lo que está oyendo ahora (antes de que termine la frase). */
  parcial: string
  herramienta: string | null
  /** Un problema que mostrar (sin micrófono, sin cerebro…): sale en rojo en la terminal. */
  aviso?: string | null
  asistente: string
  usuario: string
  /** Píxeles reservados a la izquierda (el menú de iconos). */
  izquierda: number
  /** Vista previa: sin la barra de escribir (dibuja su propio cursor) y con datos de ejemplo. */
  mini?: boolean
  /** Lo de verdad de esta computadora (`/sys/vivo`); `null` mientras llega la primera medición. */
  vivo?: VivoOps | null
}

export type EventoOps = { hora: string; que: 'ABRE' | 'CIERRA'; proc: string; ip: string; puerto: number; servicio: string; pais: string | null; t: number; lat?: number; lon?: number }
export type VivoOps = {
  aqui: { lat: number; lon: number; nombre: string }
  conexiones: number
  paises: number
  procesos: number
  eventos: EventoOps[]
  top: { nombre: string; mb: number }[]
  red: { rx: number; tx: number }
  nucleos: number[]
  mem: number
  memGb: number
  up: number
  disco: { libreGb: number; totalGb: number } | null
}

/** Dónde quedó la línea de escribir, para poner encima la barra de verdad. */
export type GeometriaOps = { f: number; promptX: number; promptY: number; derecha: number }

const CIUDADES: [string, number, number][] = [
  ['AMS', 52.3, 4.8], ['NRT', 35.8, 140.4], ['LAX', 33.9, -118.4], ['LON', 51.5, -0.1], ['FRA', 50.1, 8.7],
  ['SYD', -33.9, 151.2], ['GRU', -23.4, -46.5], ['SCL', -33.4, -70.8], ['MEX', 19.4, -99.1], ['DXB', 25.2, 55.3],
  ['ICN', 37.5, 126.4], ['BOM', 19.1, 72.9], ['CAI', 30.0, 31.2], ['SIN', 1.35, 103.9], ['NBO', -1.3, 36.8],
  ['YYZ', 43.7, -79.6], ['PEK', 40.1, 116.6], ['IST', 41.3, 28.8], ['LIM', -12.0, -77.1], ['BOG', 4.7, -74.1],
  ['JNB', -26.1, 28.2], ['MAD', 40.5, -3.6], ['NYC', 40.7, -74.0], ['SFO', 37.6, -122.4], ['HKG', 22.3, 114.2],
]
const TIPOS = ['BRUTE', 'PHISH', 'DDoS', 'C2', '0-DAY', 'SQLi', 'XSS', 'RANSOM']

const C = {
  texto: '#c6cdd7',
  tenue: '#7c8696',
  blanco: '#eef2f7',
  rojo: '#ff4d4d',
  rojoFondo: '#c92f2f',
  violeta: '#8f7dff',
  naranja: '#e8994f',
  turquesa: '#8fd3df',
  celeste: '#22b5f0',
  linea: 'rgba(205, 215, 232, 0.26)',
  etiqueta: '#d9dee6',
}

const FASES: Record<string, [string, string]> = {
  dormant: ['EN ESPERA', C.tenue],
  listening: ['ESCUCHANDO', '#7fe3ff'],
  thinking: ['PENSANDO', '#ffcf6b'],
  tooling: ['TRABAJANDO', '#ffcf6b'],
  speaking: ['HABLANDO', '#9dffb0'],
}

function azar(semilla: number) {
  let s = semilla >>> 0 || 1
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5
    return ((s >>> 0) % 100000) / 100000
  }
}

const dos = (n: number) => String(n).padStart(2, '0')
const hora = (d = new Date()) => `${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`
const miles = (n: number) => Math.floor(n).toLocaleString('es-PE')

type Fila = { hora: string; c2: string; c3: string; res: string; rojo: boolean; nace: number }
type Arco = { de: [number, number]; a: [number, number]; cod: string; rojo: boolean; nace: number }
/** Velocidad de red legible: «840 KB/s», «1,2 MB/s». */
const velocidad = (kb: number) => (kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB/s` : `${Math.round(kb)} KB/s`)
type Punto = { lat: number; tierra: boolean; par: boolean; cl: number; sl: number; clo: number; slo: number }

export function crearOperaciones(semilla = 7) {
  const r = azar(semilla)
  const filas: Fila[] = []
  const arcos: Arco[] = []
  const fuentes = new Map<string, number>()
  for (const k of ['MEX', 'DXB', 'ICN', 'BOM', 'CAI', 'SIN', 'NBO']) fuentes.set(k, 600 + Math.floor(r() * 200))
  const cpuH: number[] = []
  const rxH: number[] = []
  const txH: number[] = []
  const senal: number[] = []
  const cripto = Array.from({ length: 18 }, () => 0.3 + r() * 0.6)
  let rx = 32, tx = 14
  let proxima = 0, ultimoMuestreo = -1, ultimaSenal = -1, ultimoCripto = -1, ultimo = -1
  let clave = 'c3d1f7a918e2'
  let puntos: Punto[] = []
  let paso = 0
  const estrellas = Array.from({ length: 90 }, () => [r(), r(), 0.15 + r() * 0.4] as const)

  const armarGlobo = (grados: number) => {
    if (paso === grados) return
    paso = grados
    puntos = []
    let i = 0
    for (let lat = -84; lat <= 84; lat += grados) {
      const n = Math.max(1, Math.round((360 * Math.cos((lat * Math.PI) / 180)) / grados))
      for (let k = 0; k < n; k++) {
        const lon = -180 + (k * 360) / n
        const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180
        puntos.push({ lat, tierra: esTierra(lat, lon), par: i++ % 3 === 0, cl: Math.cos(la), sl: Math.sin(la), clo: Math.cos(lo), slo: Math.sin(lo) })
      }
    }
  }

  const nuevaFila = (t: number, cuando = new Date()) => {
    const a = Math.floor(r() * CIUDADES.length)
    // El destino, a menos de ~110° (un arco entre ciudades casi opuestas se ve como una raya recta).
    let b = a
    for (let k = 0; k < 12 && (b === a || angulo(a, b) > 1.9); k++) b = Math.floor(r() * CIUDADES.length)
    if (b === a) b = (a + 1) % CIUDADES.length
    const hit = r() < 0.36
    filas.unshift({ hora: hora(cuando), c2: `${CIUDADES[a][0]}>${CIUDADES[b][0]}`, c3: TIPOS[Math.floor(r() * TIPOS.length)], res: hit ? 'HIT' : 'BLK', rojo: hit, nace: t })
    if (filas.length > 70) filas.pop()
    arcos.push({ de: [CIUDADES[a][1], CIUDADES[a][2]], a: [CIUDADES[b][1], CIUDADES[b][2]], cod: CIUDADES[b][0], rojo: hit, nace: t })
    if (arcos.length > 14) arcos.shift()
    const cod = CIUDADES[a][0]
    if (fuentes.has(cod)) fuentes.set(cod, (fuentes.get(cod) ?? 0) + 1 + Math.floor(r() * 3))
    else if (r() < 0.25) {
      // Una ciudad nueva entra a la lista si supera a la última.
      const menor = [...fuentes.entries()].sort((x, y) => x[1] - y[1])[0]
      if (menor) { fuentes.delete(menor[0]); fuentes.set(cod, menor[1] + 1) }
    }
  }

  /** Las conexiones nuevas de `vivo` entran al feed (y, si se sabe su país, como arco desde donde estás). */
  const vistos = new Set<string>()
  const ingerir = (v: VivoOps, t: number) => {
    const nuevos = v.eventos.filter((e) => !vistos.has(`${e.t}|${e.ip}|${e.puerto}|${e.que}|${e.proc}`)).reverse()
    nuevos.forEach((e, i) => {
      vistos.add(`${e.t}|${e.ip}|${e.puerto}|${e.que}|${e.proc}`)
      // Escalonadas: las de una misma medición entran de a poco, como llegan.
      const nace = t + i * 0.18
      filas.unshift({ hora: e.hora, c2: e.proc.length > 12 ? `${e.proc.slice(0, 11)}…` : e.proc, c3: `${e.pais ?? '··'} ${e.servicio}`, res: e.que, rojo: e.que === 'CIERRA', nace })
      if (e.lat != null && e.lon != null && e.que === 'ABRE') arcos.push({ de: [v.aqui.lat, v.aqui.lon], a: [e.lat, e.lon], cod: e.pais ?? '', rojo: false, nace })
    })
    if (filas.length > 70) filas.splice(70)
    if (arcos.length > 16) arcos.splice(0, arcos.length - 16)
    if (vistos.size > 2000) vistos.clear()
  }

  function pintar(cx: CanvasRenderingContext2D, t: number, W: number, H: number, d: DatosOps): GeometriaOps {
    if (t < ultimo) { filas.length = 0; arcos.length = 0; proxima = 0 }
    ultimo = t
    const mini = !!d.mini
    const f = mini ? Math.max(6, H / 34) : Math.max(9, Math.min(15, Math.round(H / 60)))
    const MONO = `"JetBrains Mono", ui-monospace, monospace`
    const fuente = (k = 0.82, peso = 400) => { cx.font = `${peso} ${f * k}px ${MONO}` }
    const habla = d.fase === 'speaking'
    const oye = d.fase === 'listening'
    const piensa = d.fase === 'thinking' || d.fase === 'tooling'

    // ------------------------------------------------------------------ datos que se mueven
    const v = mini ? null : d.vivo ?? null
    if (v) {
      ingerir(v, t)
      if (t - ultimoMuestreo > 0.5) {
        ultimoMuestreo = t
        const prom = v.nucleos.length ? v.nucleos.reduce((a, b) => a + b, 0) / v.nucleos.length : (d.cpu ?? 0)
        const llenar = !cpuH.length
        for (let i = 0; i < (llenar ? 64 : 1); i++) { cpuH.push(prom); rxH.push(v.red.rx); txH.push(v.red.tx) }
        for (const h of [cpuH, rxH, txH]) if (h.length > 64) h.splice(0, h.length - 64)
      }
    } else if (mini && !filas.length) {
      // La vista previa arranca con el feed lleno y los gráficos con historia, como si llevara rato encendido.
      for (let i = 24; i > 0; i--) nuevaFila(t - 3 - i, new Date(Date.now() - i * 900))
      for (let i = 0; i < 64; i++) {
        cpuH.push(d.cpu ?? 30 + r() * 30)
        rx = Math.max(4, Math.min(95, rx + (r() - 0.5) * 9)); tx = Math.max(2, Math.min(60, tx + (r() - 0.5) * 6))
        rxH.push(rx); txH.push(tx)
      }
    }
    if (mini && t >= proxima) {
      nuevaFila(t)
      proxima = t + (0.35 + r() * 0.85) * (habla || piensa ? 0.6 : 1)
    }
    if (mini && t - ultimoMuestreo > 0.5) {
      ultimoMuestreo = t
      cpuH.push(d.cpu ?? 38 + 18 * Math.sin(t * 0.7) + r() * 14)
      rx = Math.max(4, Math.min(95, rx + (r() - 0.5) * 9)); tx = Math.max(2, Math.min(60, tx + (r() - 0.5) * 6))
      rxH.push(rx); txH.push(tx)
      for (const h of [cpuH, rxH, txH]) if (h.length > 64) h.shift()
      if (r() < 0.3) clave = Array.from({ length: 12 }, () => '0123456789abcdef'[Math.floor(r() * 16)]).join('')
    }
    if (t - ultimaSenal > 0.05) {
      ultimaSenal = t
      senal.push(Math.min(1, d.nivel * 1.6 + 0.05 + r() * 0.05))
      if (senal.length > 90) senal.shift()
    }
    if (mini && t - ultimoCripto > 0.12) {
      ultimoCripto = t
      for (let i = 0; i < cripto.length; i++) cripto[i] = Math.max(0.12, Math.min(1, cripto[i] + (r() - 0.5) * 0.28))
    }

    // ------------------------------------------------------------------ medidas
    const L = d.izquierda
    const pad = f * 0.7
    const arriba = f * 2
    const termH = mini ? H * 0.25 : Math.max(f * 9, H * 0.22)
    const termTop = H - termH
    const aW = W - L
    const izW = aW * 0.2
    const deW = aW * 0.19
    const xIz = L + pad
    const xCen0 = L + izW
    const xCen1 = W - deW
    const xDe = xCen1 + pad * 0.6
    const deAncho = deW - pad * 1.6

    // ------------------------------------------------------------------ fondo
    const g = cx.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, '#020409'); g.addColorStop(0.45, '#060a13'); g.addColorStop(1, '#17243f')
    cx.fillStyle = g; cx.fillRect(0, 0, W, H)
    cx.textBaseline = 'alphabetic'

    const etiqueta = (x: number, y: number, s: string, fondo = C.etiqueta, color = '#0a0d12') => {
      fuente(0.74, 700)
      const w = cx.measureText(s).width
      cx.fillStyle = fondo; cx.fillRect(x - 2, y - f * 0.78, w + 5, f * 1.02)
      cx.fillStyle = color; cx.textAlign = 'left'; cx.fillText(s, x, y)
      return w + 5
    }
    const txt = (x: number, y: number, s: string, color = C.texto, k = 0.8, alin: CanvasTextAlign = 'left', peso = 400) => {
      fuente(k, peso); cx.fillStyle = color; cx.textAlign = alin; cx.fillText(s, x, y)
    }
    const raya = (x1: number, y1: number, x2: number, y2: number, color = C.linea) => {
      cx.strokeStyle = color; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x1, y1); cx.lineTo(x2, y2); cx.stroke()
    }

    // ------------------------------------------------------------------ barra de arriba
    const yTop = arriba * 0.66
    let x = xIz + etiqueta(xIz, yTop, d.asistente.toUpperCase()) + f * 0.8
    txt(x, yTop, 'CENTRO DE OPERACIONES', C.tenue, 0.74)
    fuente(0.74); x += cx.measureText('CENTRO DE OPERACIONES').width + f * 1.6
    const [nomFase, colFase] = FASES[d.fase] ?? FASES.dormant
    cx.fillStyle = colFase; cx.beginPath(); cx.arc(x, yTop - f * 0.27, f * 0.22 * (oye || habla ? 1 + d.nivel : 1), 0, Math.PI * 2); cx.fill()
    txt(x + f * 0.6, yTop, nomFase, colFase, 0.74, 'left', 700)
    // derecha: contadores y hora
    const piezas: [string, string][] = v
      ? [['CONEXIONES', miles(v.conexiones)], ['PAÍSES', miles(v.paises)], ['PROCESOS', miles(v.procesos)], ['', hora()]]
      : mini ? [['EVENTOS', miles(1294475 + t * 37)], ['NODOS', '4.096'], ['', hora()]] : [['', 'MIDIENDO…'], ['', hora()]]
    let xd = W - pad
    for (let i = piezas.length - 1; i >= 0; i--) {
      const [k, v] = piezas[i]
      txt(xd, yTop, v, C.blanco, 0.78, 'right', 700)
      fuente(0.78, 700); xd -= cx.measureText(v).width + f * 0.5
      if (k) { txt(xd, yTop, k, C.tenue, 0.7, 'right'); fuente(0.7); xd -= cx.measureText(k).width + f * 1.4 }
    }
    raya(L, arriba, W, arriba)

    // ------------------------------------------------------------------ izquierda: feed y fuentes
    const fuentesTop = termTop - f * 9.4
    etiqueta(xIz, arriba + pad + f * 0.6, mini ? 'FEED EN VIVO' : 'CONEXIONES EN VIVO')
    const lh = f * 1.06
    let y = arriba + pad + f * 2.05
    const xRuta = xIz + f * 4.6, xTipo = xIz + f * (mini ? 8.9 : 11.2), xRes = xCen0 - pad * 1.4
    for (const fi of filas) {
      if (y > fuentesTop - pad) break
      if (fi.nace > t) continue
      const nueva = t - fi.nace < 1.1
      if (nueva) { cx.fillStyle = C.rojoFondo; cx.fillRect(xIz - 2, y - f * 0.8, xRes - xIz + 4, lh) }
      const col = nueva ? C.blanco : C.texto
      txt(xIz, y, fi.hora, col, 0.74)
      txt(xRuta, y, fi.c2, col, 0.74)
      txt(xTipo, y, fi.c3, nueva ? C.blanco : fi.rojo ? '#ff8a8a' : C.texto, 0.74)
      txt(xRes, y, fi.res, nueva ? C.blanco : fi.rojo ? C.rojo : C.tenue, 0.74, 'right', 700)
      y += lh
    }
    raya(xCen0 - pad * 0.5, arriba + pad, xCen0 - pad * 0.5, termTop - pad)
    raya(L, fuentesTop, xCen0 - pad * 0.5, fuentesTop)
    etiqueta(xIz, fuentesTop + f * 1.25, v ? 'TOP PROCESOS · MEMORIA' : 'TOP FUENTES')
    const lista: [string, number, string][] = v
      ? v.top.slice(0, 7).map((x) => [x.nombre.slice(0, 10), x.mb, `${miles(x.mb)} MB`])
      : mini ? [...fuentes.entries()].sort((p, q) => q[1] - p[1]).slice(0, 7).map(([c, n]) => [c, n, String(n)]) : []
    const maximo = lista[0]?.[1] || 1
    const xBarra = xIz + f * (v ? 5.2 : 2.7), anchoBarra = xRes - f * (v ? 4.2 : 3) - xBarra
    lista.forEach(([cod, n, texto], i) => {
      const yy = fuentesTop + f * 2.55 + i * f * 0.98
      txt(xIz, yy, cod, C.texto, 0.72)
      cx.fillStyle = i === 0 ? '#e23b3b' : C.celeste
      cx.fillRect(xBarra, yy - f * 0.62, Math.max(2, (anchoBarra * n) / maximo), f * 0.66)
      txt(xRes, yy, texto, C.texto, 0.72, 'right')
    })

    // ------------------------------------------------------------------ centro: el globo
    etiqueta(xCen0 + pad * 0.4, arriba + pad + f * 0.6, 'MAPA GLOBAL')
    const gx = (xCen0 + xCen1) / 2
    const gy = (arriba + termTop) / 2 + f * 0.6
    const R = Math.min((xCen1 - xCen0) * 0.43, (termTop - arriba) * 0.45)
    cx.fillStyle = 'rgba(220,230,245,1)'
    for (const [ex, ey, a] of estrellas) {
      const sx = xCen0 + ex * (xCen1 - xCen0), sy = arriba + f * 2 + ey * (termTop - arriba - f * 2)
      if (Math.hypot(sx - gx, sy - gy) < R * 1.04) continue
      cx.globalAlpha = a * (0.6 + 0.4 * Math.sin(t * 1.3 + ex * 40)); cx.fillRect(sx, sy, 1, 1)
    }
    cx.globalAlpha = 1
    armarGlobo(mini ? 3.6 : R > 240 ? 1.3 : 1.7)
    const giro = t * (piensa ? 0.32 : 0.11) + 0.9
    const cg = Math.cos(giro), sg = Math.sin(giro)
    const incl = 0.32, ci = Math.cos(incl), si = Math.sin(incl)
    const brillo = 1 + (oye ? d.nivel * 1.3 : 0) + (habla ? d.nivel * 1.1 : 0)
    const banda = Math.sin(t * 1.5) * 70
    const tam = mini ? 1 : Math.max(1.3, R / 190)
    const capas: number[][] = Array.from({ length: 8 }, () => [])
    const capasBanda: number[] = []
    for (const p of puntos) {
      if (!p.tierra && !p.par) continue
      const s1 = p.slo * cg + p.clo * sg, c1 = p.clo * cg - p.slo * sg
      const X = p.cl * s1, Y = p.sl, Z = p.cl * c1
      const y2 = Y * ci - Z * si, z2 = Y * si + Z * ci
      if (z2 < 0) continue
      const sx = gx + X * R, sy = gy - y2 * R
      if (piensa && Math.abs(p.lat - banda) < 6) { capasBanda.push(sx, sy); continue }
      const a = p.tierra ? (0.45 + 0.55 * z2) * brillo : 0.08 + 0.16 * z2
      capas[Math.min(7, Math.floor(a * 7.99))].push(sx, sy)
    }
    const tinte = habla ? '175,232,255' : '226,233,243'
    capas.forEach((c, i) => {
      if (!c.length) return
      cx.fillStyle = `rgba(${tinte},${(i + 0.5) / 8})`
      for (let k = 0; k < c.length; k += 2) cx.fillRect(c[k], c[k + 1], tam, tam)
    })
    if (capasBanda.length) {
      cx.fillStyle = 'rgba(255,214,130,0.95)'
      for (let k = 0; k < capasBanda.length; k += 2) cx.fillRect(capasBanda[k], capasBanda[k + 1], tam * 1.3, tam * 1.3)
    }
    // borde de puntos
    cx.fillStyle = `rgba(${tinte},0.55)`
    const nBorde = Math.round(R * 1.2)
    for (let i = 0; i < nBorde; i++) {
      const a = (i / nBorde) * Math.PI * 2
      cx.fillRect(gx + Math.cos(a) * R, gy + Math.sin(a) * R, tam, tam)
    }
    // arcos entre ciudades
    const proyectar = (lat: number, lon: number, alto: number) => {
      const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180 + giro
      const X = Math.cos(la) * Math.sin(lo), Y = Math.sin(la), Z = Math.cos(la) * Math.cos(lo)
      return { x: gx + X * R * alto, y: gy - (Y * ci - Z * si) * R * alto, z: Y * si + Z * ci }
    }
    for (const a of arcos) {
      const edad = t - a.nace
      if (edad > 2.8 || edad < 0) continue
      const [la1, lo1] = a.de, [la2, lo2] = a.a, codB = a.cod
      const v1 = aVector(la1, lo1), v2 = aVector(la2, lo2)
      const hasta = Math.min(1, edad / 0.8)
      const alfa = edad < 1.9 ? 1 : 1 - (edad - 1.9) / 0.9
      cx.strokeStyle = a.rojo ? `rgba(255,77,77,${0.9 * alfa})` : `rgba(235,240,248,${0.75 * alfa})`
      cx.lineWidth = Math.max(1, tam * 0.9)
      cx.beginPath()
      let dentro = false
      for (let s = 0; s <= 24; s++) {
        const u = (s / 24) * hasta
        const [la, lo] = intermedio(v1, v2, u)
        const p = proyectar(la, lo, 1 + 0.03 * Math.sin(Math.PI * u))
        if (p.z < 0.03) { dentro = false; continue }
        if (dentro) cx.lineTo(p.x, p.y); else cx.moveTo(p.x, p.y)
        dentro = true
      }
      cx.stroke()
      const pb = proyectar(la2, lo2, 1)
      if (pb.z > 0 && hasta >= 1) {
        const pul = Math.min(1, (edad - 0.8) / 0.6)
        cx.strokeStyle = a.rojo ? `rgba(255,77,77,${(1 - pul) * alfa})` : `rgba(235,240,248,${(1 - pul) * alfa})`
        cx.beginPath(); cx.arc(pb.x, pb.y, tam * 2 + pul * f * 1.2, 0, Math.PI * 2); cx.stroke()
        if (codB) txt(pb.x + f * 0.5, pb.y - f * 0.4, `[${codB}]`, a.rojo ? `rgba(255,120,120,${alfa})` : `rgba(238,242,247,${alfa})`, 0.68)
      }
    }
    // dónde estás: un punto que late, con el nombre de la ciudad
    if (v) {
      const pa = proyectar(v.aqui.lat, v.aqui.lon, 1)
      if (pa.z > 0) {
        const lat = (t * 0.8) % 1
        cx.fillStyle = '#7fe3ff'; cx.beginPath(); cx.arc(pa.x, pa.y, tam * 2.2, 0, Math.PI * 2); cx.fill()
        cx.strokeStyle = `rgba(127,227,255,${1 - lat})`; cx.lineWidth = 1.2
        cx.beginPath(); cx.arc(pa.x, pa.y, tam * 2.2 + lat * f * 1.4, 0, Math.PI * 2); cx.stroke()
        txt(pa.x + f * 0.6, pa.y + f * 1.1, v.aqui.nombre, '#7fe3ff', 0.66, 'left', 700)
      }
    }

    // ------------------------------------------------------------------ derecha: CPU, red, señal y núcleo
    raya(xCen1 - pad * 0.4, arriba + pad, xCen1 - pad * 0.4, termTop - pad)
    const alto = (termTop - arriba - pad * 2) / 4
    const panel = (i: number, nombre: string, valor: string, dibujo: (x0: number, y0: number, w: number, h: number) => void) => {
      const y0 = arriba + pad + i * alto
      etiqueta(xDe, y0 + f * 0.6, nombre)
      txt(xDe + deAncho, y0 + f * 0.6, valor, C.tenue, 0.68, 'right')
      const top = y0 + f * 1.4, h = alto - f * 2.1
      dibujo(xDe, top, deAncho, h)
      raya(xDe, top + h + f * 0.35, xDe + deAncho, top + h + f * 0.35, 'rgba(205,215,232,0.14)')
    }
    const curva = (h: number[], x0: number, y0: number, w: number, alto: number, max: number, color: string) => {
      if (h.length < 2) return
      cx.strokeStyle = color; cx.lineWidth = 1.2; cx.beginPath()
      h.forEach((v, i) => {
        const px = x0 + (i / 63) * w, py = y0 + alto - (Math.min(max, v) / max) * alto
        if (i) cx.lineTo(px, py); else cx.moveTo(px, py)
      })
      cx.stroke()
    }
    const cpuAhora = cpuH[cpuH.length - 1] ?? 0
    panel(0, 'CARGA CPU', `${Math.round(cpuAhora)}%`, (x0, y0, w, h) => curva(cpuH, x0, y0, w, h, 100, C.blanco))
    const maxRed = v ? Math.max(16, ...rxH, ...txH) * 1.15 : 100
    panel(1, 'RED', v ? `↓ ${velocidad(v.red.rx)}  ↑ ${velocidad(v.red.tx)}` : `RX ${rx.toFixed(1)}  TX ${tx.toFixed(1)}`, (x0, y0, w, h) => {
      curva(rxH, x0, y0, w, h, maxRed, C.blanco)
      curva(txH, x0, y0, w, h, maxRed, C.violeta)
    })
    panel(2, 'ESPECTRO DE SEÑAL', oye || habla ? 'VOZ' : '0-2048Hz', (x0, y0, w, h) => {
      const mid = y0 + h / 2
      for (const [color, fase, k] of [[C.blanco, 0, 1], [C.violeta, 1.7, 0.6]] as const) {
        cx.strokeStyle = color; cx.lineWidth = 1.1; cx.beginPath()
        for (let i = 0; i <= 80; i++) {
          const v = senal[Math.floor((i / 80) * (senal.length - 1))] ?? 0.05
          const py = mid + Math.sin(i * 0.55 + t * 9 + fase) * v * h * 0.48 * k
          const px = x0 + (i / 80) * w
          if (i) cx.lineTo(px, py); else cx.moveTo(px, py)
        }
        cx.stroke()
      }
    })
    const barras = v ? v.nucleos.map((x) => Math.max(0.03, x / 100)) : mini ? cripto : []
    panel(3, v ? 'NÚCLEOS' : 'NÚCLEO CRIPTO', v ? `${v.nucleos.length} HILOS` : mini ? 'AES-256' : '', (x0, y0, w, h) => {
      const n = barras.length, bw = w / Math.max(1, n)
      barras.forEach((b, i) => {
        cx.fillStyle = i % 3 === 1 ? C.turquesa : C.naranja
        const bh = b * h * (mini && habla ? 0.6 + d.nivel : 1)
        cx.fillRect(x0 + i * bw + bw * 0.18, y0 + h - Math.min(h, bh), bw * 0.64, Math.min(h, bh))
      })
    })

    // ------------------------------------------------------------------ terminal
    raya(L, termTop, W, termTop)
    etiqueta(xIz, termTop + f * 1.15, 'TERMINAL')
    txt(xIz, termTop + f * 2.35, `${d.asistente.toUpperCase()} shell 2.0  [voz]`, C.tenue, 0.74)
    const prompt = `${(d.usuario || 'tu').toLowerCase()}@${d.asistente.toLowerCase()}:~$`
    const promptY = H - f * 1.85
    const xTexto1 = xDe - pad
    fuente(0.8)
    const ancho = xTexto1 - xIz
    const renglones: [string, string][] = []
    const partir = (s: string, pre: string, color: string) => {
      const palabras = s.replace(/\s+/g, ' ').trim().split(' ')
      let linea = pre
      for (const p of palabras) {
        const prueba = linea + (linea.trim() && linea !== pre ? ' ' : '') + p
        if (cx.measureText(prueba).width > ancho && linea.trim()) { renglones.push([linea, color]); linea = ' '.repeat(pre.length) + p }
        else linea = prueba
      }
      if (linea.trim()) renglones.push([linea, color])
    }
    for (const l of d.lineas) {
      if (l.quien === 'yo') partir(l.texto, `${prompt} `, C.blanco)
      else partir(l.texto, '[+] ', C.texto)
    }
    const giros = '|/-\\'
    if (d.herramienta) renglones.push([`[*] trabajando: ${d.herramienta.replace(/[_-]/g, ' ')} ${giros[Math.floor(t * 8) % 4]}`, '#ffcf6b'])
    else if (piensa) renglones.push([`[*] pensando ${giros[Math.floor(t * 8) % 4]}`, '#ffcf6b'])
    if (d.aviso) partir(d.aviso, '[!] ', C.rojo)
    if (d.parcial) partir(`${d.parcial}${Math.floor(t * 2) % 2 ? '▌' : ' '}`, `${prompt} `, 'rgba(238,242,247,0.75)')
    const lhT = f * 1.08
    const caben = Math.max(1, Math.floor((promptY - lhT - (termTop + f * 3.2)) / lhT))
    renglones.slice(-caben).forEach(([s, color], i) => txt(xIz, termTop + f * 3.45 + i * lhT, s, color, 0.8))
    txt(xIz, promptY, prompt, C.blanco, 0.8, 'left', 700)
    fuente(0.8, 700)
    const promptX = xIz + cx.measureText(prompt + ' ').width
    if (mini) { cx.fillStyle = Math.floor(t * 2) % 2 ? C.blanco : 'transparent'; cx.fillRect(promptX, promptY - f * 0.7, f * 0.5, f * 0.85) }
    txt(xIz, H - f * 0.5, `di «oye ${d.asistente.toLowerCase()}» o escribe  |  ${mini ? 'vista de ejemplo' : 'todo en vivo de esta computadora · países de las IP: DB-IP (CC BY 4.0)'}`, C.tenue, 0.62)

    // medidor de memoria, abajo a la derecha
    const mx = xDe + f * 2.3, my = termTop + f * 4.4, mr = f * 2
    etiqueta(xDe, termTop + f * 1.15, 'MEMORIA')
    const mem = v?.mem ?? d.mem ?? (mini ? 62 + 6 * Math.sin(t * 0.3) : 0)
    cx.strokeStyle = 'rgba(205,215,232,0.2)'; cx.lineWidth = f * 0.28
    cx.beginPath(); cx.arc(mx, my, mr, 0, Math.PI * 2); cx.stroke()
    cx.strokeStyle = C.blanco
    cx.beginPath(); cx.arc(mx, my, mr, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * mem) / 100); cx.stroke()
    txt(mx, my + f * 0.3, mem.toFixed(1), C.blanco, 0.82, 'center', 700)
    const xm = mx + mr + f * 0.9
    const lineasMem = v
      ? [`DE ${v.memGb} GB`, v.disco ? `DISCO ${v.disco.libreGb} GB LIBRES` : 'DISCO —', `ENCENDIDA ${Math.floor(v.up / 3600)} h ${Math.floor((v.up % 3600) / 60)} min`]
      : mini ? [`CLAVE ${clave}`, 'ENTROPÍA 7.99  RONDAS 14', 'TÚNEL wg0 · 5 SALTOS'] : ['', '', '']
    lineasMem.forEach((l, i) => txt(xm, my + (i - 1) * f * 1.1, l, C.tenue, 0.62))

    return { f, promptX, promptY, derecha: W - xTexto1 }
  }

  return { pintar }
}

type V3 = [number, number, number]
const angulo = (a: number, b: number) => {
  const p = aVector(CIUDADES[a][1], CIUDADES[a][2]), q = aVector(CIUDADES[b][1], CIUDADES[b][2])
  return Math.acos(Math.min(1, Math.max(-1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])))
}
const aVector = (lat: number, lon: number): V3 => {
  const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180
  return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]
}
/** Punto del camino más corto sobre la esfera entre dos ciudades (u de 0 a 1), en latitud y longitud. */
function intermedio(a: V3, b: V3, u: number): [number, number] {
  const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))
  const om = Math.acos(dot)
  const s = Math.sin(om) || 1
  const k1 = Math.sin((1 - u) * om) / s, k2 = Math.sin(u * om) / s
  const x = a[0] * k1 + b[0] * k2, y = a[1] * k1 + b[1] * k2, z = a[2] * k1 + b[2] * k2
  return [(Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI, (Math.atan2(y, x) * 180) / Math.PI]
}
