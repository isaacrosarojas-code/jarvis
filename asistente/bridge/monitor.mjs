/**
 * Lo que pasa de verdad en esta computadora, para el Centro de operaciones (`web/asistente/estilos/operaciones.ts`):
 * las conexiones abiertas (qué programa, a qué IP y país, por qué puerto) y las que se abren y se cierran, la red que
 * entra y sale, la carga de cada núcleo, los programas que más memoria usan, el disco libre y cuánto lleva encendida.
 * Nada simulado. Solo mide mientras alguien lo mira (`/sys/vivo` en los últimos 15 s): con el panel cerrado no gasta.
 *
 * Windows: `netstat -no`, `netstat -e` y `tasklist`. Linux: `ss`, `/proc/net/dev` y `ps`. Mac: `lsof`, `netstat -ib` y
 * `ps`. Si un comando falla, esa parte sale vacía y lo demás sigue.
 */
import { execFile } from 'node:child_process'
import { readFile, statfs } from 'node:fs/promises'
import { cpus, freemem, totalmem, uptime } from 'node:os'
import { CENTROS, paisDe, prepararGeoIP } from './geo-ip.mjs'

const WINDOWS = process.platform === 'win32'
const MAC = process.platform === 'darwin'

const correr = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { windowsHide: true, timeout: 8000, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8' }, (err, out) => resolve(err ? '' : out))
})

const PUERTOS = { 443: 'HTTPS', 80: 'HTTP', 53: 'DNS', 5228: 'PUSH', 993: 'IMAP', 587: 'SMTP', 465: 'SMTP', 3478: 'STUN', 8080: 'HTTP', 22: 'SSH', 5222: 'XMPP', 1935: 'RTMP' }

/** ¿Una IP de esta red (no de internet)? Esas no salen en el mapa. */
export function esLocal(ip) {
  return /^(127\.|10\.|192\.168\.|169\.254\.|0\.|::1$|::$|fe80:|fc|fd)/i.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip) || ip === '*'
}

/** La IP y el puerto de «1.2.3.4:443» o «[2800::1]:443». */
export function separar(dir) {
  const m = /^\[?(.+?)\]?:(\d+|\*)$/.exec(dir.trim())
  return m ? { ip: m[1].replace(/%.*$/, ''), puerto: Number(m[2]) || 0 } : null
}

/** Las conexiones TCP establecidas con internet: { pid, ip, puerto }. */
export function leerNetstatWindows(texto) {
  const fuera = []
  for (const l of texto.split(/\r?\n/)) {
    const c = l.trim().split(/\s+/)
    if (c[0] !== 'TCP' || c.length < 5) continue
    // El estado viene en el idioma de Windows («ESTABLISHED», «ESTABLECIDO»).
    if (!/^ESTABL/i.test(c[3])) continue
    const r = separar(c[2])
    if (r && !esLocal(r.ip)) fuera.push({ pid: Number(c[4]), ...r })
  }
  return fuera
}

/** `tasklist /fo csv /nh`: el nombre de cada proceso y su memoria (la columna «150.000 K», con el separador que sea). */
export function leerTasklist(texto) {
  const nombres = new Map()
  const memoria = new Map()
  for (const l of texto.split(/\r?\n/)) {
    const c = l.match(/"([^"]*)"/g)?.map((x) => x.slice(1, -1))
    if (!c || c.length < 5) continue
    const nombre = c[0].replace(/\.exe$/i, '')
    nombres.set(Number(c[1]), nombre)
    const kb = Number(c[4].replace(/[^\d]/g, '')) || 0
    memoria.set(nombre, (memoria.get(nombre) ?? 0) + kb)
  }
  return { nombres, memoria }
}

/** Los bytes recibidos y enviados desde que se prendió, de `netstat -e` (la fila «Bytes» va en cualquier idioma). */
export function leerNetstatE(texto) {
  const l = texto.split(/\r?\n/).find((x) => /^\s*Bytes\b/i.test(x))
  const n = l?.trim().split(/\s+/).slice(1).map(Number)
  return n && n.length >= 2 && n.every(Number.isFinite) ? { rx: n[0], tx: n[1] } : null
}

async function conexiones() {
  if (WINDOWS) return leerNetstatWindows(await correr('netstat', ['-no']))
  if (MAC) {
    const t = await correr('lsof', ['-i', 'TCP', '-sTCP:ESTABLISHED', '-nP', '-F', 'pn'])
    const fuera = []
    let pid = 0
    for (const l of t.split('\n')) {
      if (l[0] === 'p') pid = Number(l.slice(1))
      if (l[0] === 'n' && l.includes('->')) {
        const r = separar(l.slice(1).split('->')[1])
        if (r && !esLocal(r.ip)) fuera.push({ pid, ...r })
      }
    }
    return fuera
  }
  const t = await correr('ss', ['-tnpH', 'state', 'established'])
  const fuera = []
  for (const l of t.split('\n')) {
    const c = l.trim().split(/\s+/)
    if (c.length < 4) continue
    const r = separar(c[3])
    const pid = Number(/pid=(\d+)/.exec(l)?.[1] ?? 0)
    if (r && !esLocal(r.ip)) fuera.push({ pid, ...r, nombre: /\(\("([^"]+)"/.exec(l)?.[1] })
  }
  return fuera
}

async function procesos() {
  if (WINDOWS) return leerTasklist(await correr('tasklist', ['/fo', 'csv', '/nh']))
  const t = await correr('ps', ['-axo', 'pid=,rss=,comm='])
  const nombres = new Map()
  const memoria = new Map()
  for (const l of t.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(l)
    if (!m) continue
    const nombre = m[3].split('/').pop()
    nombres.set(Number(m[1]), nombre)
    memoria.set(nombre, (memoria.get(nombre) ?? 0) + Number(m[2]))
  }
  return { nombres, memoria }
}

async function bytesRed() {
  if (WINDOWS) return leerNetstatE(await correr('netstat', ['-e']))
  if (MAC) {
    let rx = 0, tx = 0
    for (const l of (await correr('netstat', ['-ib'])).split('\n')) {
      const c = l.trim().split(/\s+/)
      if (c.length >= 10 && /<Link#/.test(c[2]) && !/^lo/.test(c[0])) { rx += Number(c[6]) || 0; tx += Number(c[9]) || 0 }
    }
    return { rx, tx }
  }
  let rx = 0, tx = 0
  for (const l of (await readFile('/proc/net/dev', 'utf8').catch(() => '')).split('\n').slice(2)) {
    const [nombre, resto] = l.split(':')
    if (!resto || nombre.trim() === 'lo') continue
    const c = resto.trim().split(/\s+/).map(Number)
    rx += c[0] || 0
    tx += c[8] || 0
  }
  return { rx, tx }
}

/** Dónde estás, más o menos, por tu zona horaria: de ahí salen los arcos del mapa. */
const ZONAS = {
  'America/Lima': [-12.05, -77.04, 'LIMA'], 'America/Bogota': [4.71, -74.07, 'BOGOTÁ'], 'America/Mexico_City': [19.43, -99.13, 'CDMX'],
  'America/Santiago': [-33.45, -70.67, 'SANTIAGO'], 'America/Argentina/Buenos_Aires': [-34.6, -58.38, 'BUENOS AIRES'], 'America/Buenos_Aires': [-34.6, -58.38, 'BUENOS AIRES'],
  'America/Caracas': [10.48, -66.9, 'CARACAS'], 'America/Guayaquil': [-2.19, -79.89, 'GUAYAQUIL'], 'America/La_Paz': [-16.5, -68.15, 'LA PAZ'],
  'America/Asuncion': [-25.26, -57.58, 'ASUNCIÓN'], 'America/Montevideo': [-34.9, -56.16, 'MONTEVIDEO'], 'America/Sao_Paulo': [-23.55, -46.63, 'SÃO PAULO'],
  'America/Panama': [8.98, -79.52, 'PANAMÁ'], 'America/Costa_Rica': [9.93, -84.08, 'SAN JOSÉ'], 'America/Guatemala': [14.63, -90.51, 'GUATEMALA'],
  'America/El_Salvador': [13.69, -89.22, 'SAN SALVADOR'], 'America/Tegucigalpa': [14.07, -87.19, 'TEGUCIGALPA'], 'America/Managua': [12.11, -86.24, 'MANAGUA'],
  'America/Santo_Domingo': [18.49, -69.93, 'SANTO DOMINGO'], 'America/Havana': [23.11, -82.37, 'LA HABANA'], 'America/Puerto_Rico': [18.47, -66.11, 'SAN JUAN'],
  'America/New_York': [40.71, -74.0, 'NUEVA YORK'], 'America/Chicago': [41.88, -87.63, 'CHICAGO'], 'America/Denver': [39.74, -104.99, 'DENVER'],
  'America/Los_Angeles': [34.05, -118.24, 'LOS ÁNGELES'], 'America/Phoenix': [33.45, -112.07, 'PHOENIX'], 'America/Toronto': [43.65, -79.38, 'TORONTO'],
  'America/Monterrey': [25.67, -100.31, 'MONTERREY'], 'America/Cancun': [21.16, -86.85, 'CANCÚN'], 'America/Tijuana': [32.51, -117.04, 'TIJUANA'],
  'Europe/Madrid': [40.42, -3.7, 'MADRID'], 'Europe/London': [51.51, -0.13, 'LONDRES'], 'Europe/Paris': [48.86, 2.35, 'PARÍS'], 'Europe/Berlin': [52.52, 13.4, 'BERLÍN'],
  'Europe/Rome': [41.9, 12.5, 'ROMA'], 'Europe/Lisbon': [38.72, -9.14, 'LISBOA'], 'Atlantic/Canary': [28.1, -15.41, 'CANARIAS'],
}
export function aqui(zona = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const z = ZONAS[zona]
  if (z) return { lat: z[0], lon: z[1], nombre: z[2] }
  // Sin la zona en la tabla: la longitud por la hora, en el ecuador.
  return { lat: 0, lon: Math.max(-180, Math.min(180, -new Date().getTimezoneOffset() / 4)), nombre: zona?.split('/').pop()?.toUpperCase() ?? '' }
}

export function crearMonitor(datos) {
  let mirado = 0
  let corriendo = false
  let antesCpu = cpus()
  let antesRed = null
  let red = { rx: 0, tx: 0 }
  let abiertas = new Map()
  let primera = true
  const eventos = []
  let top = []
  let nombres = new Map()
  let totalProcesos = 0
  let disco = null
  let ultimoProc = 0
  let ultimoDisco = 0

  const nucleos = () => {
    const ahora = cpus()
    const carga = ahora.map((c, i) => {
      const p = (antesCpu[i] ?? c).times
      let total = 0
      for (const k of Object.keys(c.times)) total += c.times[k] - p[k]
      return total ? Math.round(100 * (1 - (c.times.idle - p.idle) / total)) : 0
    })
    antesCpu = ahora
    return carga
  }

  async function medir() {
    const t = Date.now()
    if (t - ultimoProc > 5000) {
      ultimoProc = t
      const p = await procesos()
      nombres = p.nombres
      totalProcesos = p.nombres.size
      top = [...p.memoria.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([nombre, kb]) => ({ nombre, mb: Math.round(kb / 1024) }))
    }
    const b = await bytesRed()
    if (b) {
      if (antesRed) {
        const s = (t - antesRed.t) / 1000
        if (s > 0) red = { rx: Math.max(0, (b.rx - antesRed.rx) / s / 1024), tx: Math.max(0, (b.tx - antesRed.tx) / s / 1024) }
      }
      antesRed = { ...b, t }
    }
    const lista = await conexiones()
    const ahora = new Map()
    for (const c of lista) {
      const clave = `${c.pid}|${c.ip}|${c.puerto}`
      if (ahora.has(clave)) continue
      const pais = paisDe(c.ip)
      ahora.set(clave, { proc: (c.nombre ?? nombres.get(c.pid) ?? (c.pid ? `pid ${c.pid}` : '?')).slice(0, 14), ip: c.ip, puerto: c.puerto, servicio: PUERTOS[c.puerto] ?? String(c.puerto), pais })
    }
    const hora = new Date(t).toTimeString().slice(0, 8)
    const nuevas = [...ahora.entries()].filter(([k]) => !abiertas.has(k))
    // La primera vez no se anuncian todas como nuevas: solo unas pocas, para que el feed arranque con algo real.
    for (const [, c] of primera ? nuevas.slice(0, 18) : nuevas) eventos.unshift({ hora, que: 'ABRE', ...c, t })
    if (!primera) for (const [k, c] of abiertas) if (!ahora.has(k)) eventos.unshift({ hora, que: 'CIERRA', ...c, t })
    eventos.splice(60)
    abiertas = ahora
    primera = false
    if (t - ultimoDisco > 30_000) {
      ultimoDisco = t
      const s = await statfs(WINDOWS ? `${process.env.SystemDrive ?? 'C:'}\\` : '/').catch(() => null)
      disco = s ? { libreGb: Math.round((s.bavail * s.bsize) / 1073741824), totalGb: Math.round((s.blocks * s.bsize) / 1073741824) } : null
    }
  }

  async function bucle() {
    if (corriendo) return
    corriendo = true
    try {
      while (Date.now() - mirado < 15_000) {
        await medir().catch(() => {})
        await new Promise((r) => setTimeout(r, 2500))
      }
    } finally {
      corriendo = false
      primera = true
      abiertas = new Map()
    }
  }

  return {
    /** Lo de este momento. Arranca la medición si estaba quieta. */
    vivo() {
      mirado = Date.now()
      void prepararGeoIP(datos)
      void bucle()
      const paises = new Set([...abiertas.values()].map((c) => c.pais).filter(Boolean))
      const conCentro = (c) => (c.pais && CENTROS[c.pais] ? { lat: CENTROS[c.pais][0], lon: CENTROS[c.pais][1] } : {})
      return {
        aqui: aqui(),
        conexiones: abiertas.size,
        paises: paises.size,
        procesos: totalProcesos,
        eventos: eventos.slice(0, 40).map((e) => ({ ...e, ...conCentro(e) })),
        top,
        red,
        nucleos: nucleos(),
        mem: Math.round(100 * (1 - freemem() / totalmem())),
        memGb: +(totalmem() / 1073741824).toFixed(1),
        up: Math.round(uptime()),
        disco,
      }
    },
  }
}
