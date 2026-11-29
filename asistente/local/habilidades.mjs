// Habilidades del Cerebro JARVIS en modo local: internet, pantalla/mouse/teclado y taller de programación.
// Todo corre en la laptop; internet solo para buscar y leer páginas (como un navegador).
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync, readdirSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { homedir } from 'node:os'
import { JARVIS_DIR } from './cerebro.mjs'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
const strip = (h) => decode(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim()

// ---------- Internet ----------
export async function buscarInternet(consulta, n = 6) {
  const r = await fetch('https://html.duckduckgo.com/html/', { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded' }, body: 'q=' + encodeURIComponent(consulta) + '&kl=xl-es', signal: AbortSignal.timeout(20000) })
  const html = await r.text()
  const out = []
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g
  let m
  while ((m = re.exec(html)) && out.length < n) {
    let url = decode(m[1]); const u = /uddg=([^&]+)/.exec(url); if (u) url = decodeURIComponent(u[1])
    if (/duckduckgo\.com\/y\.js/.test(url)) continue // anuncios
    out.push({ titulo: strip(m[2]), url, resumen: strip(m[3]) })
  }
  if (!out.length) throw new Error('El buscador no devolvió resultados (puede estar bloqueando búsquedas automáticas).')
  return out
}

function hostPermitido(url) {
  const u = new URL(url)
  if (!/^https?:$/.test(u.protocol)) return false
  return !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1)/i.test(u.hostname)
}
export async function leerPagina(url, max = 7000) {
  if (!hostPermitido(url)) throw new Error('Solo leo páginas públicas de internet.')
  const r = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'es-419,es;q=0.9' }, redirect: 'follow', signal: AbortSignal.timeout(25000) })
  const t = (r.headers.get('content-type') ?? '')
  if (!/html|text|json/.test(t)) throw new Error('Esa dirección no es una página de texto (' + t + ').')
  const body = (await r.text()).slice(0, 2_000_000)
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body)?.[1]
  return `TÍTULO: ${title ? strip(title) : '(sin título)'}\nURL: ${r.url}\n\n` + strip(body).slice(0, max)
}

// ---------- Pantalla, mouse y teclado (mismo motor que usa JARVIS con Claude) ----------
let pcMod = null
async function pc() { pcMod ??= (await import('../bridge/desktop.mjs')).pc; return pcMod }
export async function pantalla() { const p = await pc(); return p.shot() }
export async function accionPC(accion, a) {
  const p = await pc()
  switch (accion) {
    case 'clic': await p.click(a.x, a.y, a.boton ?? 'left', a.veces ?? 1); return `Clic en (${a.x},${a.y}).`
    case 'mover': await p.move(a.x, a.y); return 'Ratón movido.'
    case 'arrastrar': await p.drag(a.x, a.y, a.x2, a.y2); return 'Arrastre hecho.'
    case 'rueda': await p.scroll(a.x, a.y, a.cantidad ?? -3); return 'Desplazado.'
    case 'escribir': await p.type(String(a.texto ?? '')); return 'Texto escrito.'
    case 'tecla': await p.key(String(a.teclas ?? '')); return `Teclas ${a.teclas} pulsadas.`
    default: throw new Error('acción desconocida: ' + accion)
  }
}

// ---------- Taller de programación ----------
// Lee archivos de Documentos; escribe y ejecuta SOLO dentro de jarvis/taller (no toca nada más).
export const TALLER = join(JARVIS_DIR, 'taller')
mkdirSync(TALLER, { recursive: true })
const DOCS = join(homedir(), 'Documents')
const dentro = (p, raiz) => { const r = resolve(p); return r === raiz || r.startsWith(raiz + sep) }
// El modelo a veces escribe "jarvis/taller/x.py" o la ruta completa: todo se normaliza a una ruta dentro del taller
const enTaller = (p) => {
  let r = String(p).replace(/\\/g, '/')
  const k = r.toLowerCase().lastIndexOf('taller/'); if (k >= 0) r = r.slice(k + 7)
  return resolve(TALLER, r.replace(/^\/+/, ''))
}

export function leerArchivo(ruta) {
  const p = resolve(TALLER, ruta)
  if (!dentro(p, DOCS)) throw new Error('Solo leo archivos dentro de Documentos.')
  if (!existsSync(p)) throw new Error('No existe: ' + p)
  if (statSync(p).isDirectory()) return 'Carpeta ' + p + ':\n' + readdirSync(p).slice(0, 200).join('\n')
  if (statSync(p).size > 400_000) throw new Error('Archivo muy grande para leerlo entero.')
  return readFileSync(p, 'utf8').slice(0, 20000)
}
export function escribirArchivo(ruta, contenido) {
  const p = enTaller(ruta)
  if (!dentro(p, TALLER)) throw new Error('Solo escribo dentro de jarvis/taller.')
  mkdirSync(dirname(p), { recursive: true })
  if (existsSync(p)) writeFileSync(p + '.anterior', readFileSync(p)) // copia de seguridad, nunca se pierde nada
  writeFileSync(p, String(contenido), 'utf8')
  return 'Guardado: ' + p
}
export function ejecutar(ruta, argumentos = []) {
  const p = enTaller(ruta)
  if (!dentro(p, TALLER) || !existsSync(p)) throw new Error('Solo ejecuto archivos que existen en jarvis/taller.')
  const ext = extname(p).toLowerCase()
  const cmd = ext === '.py' ? (process.env.STUDIO_PYTHON || 'python') : ext === '.mjs' || ext === '.js' ? process.execPath : null
  if (!cmd) throw new Error('Solo ejecuto .py, .js o .mjs.')
  return new Promise((res) => {
    const ch = spawn(cmd, [p, ...argumentos.map(String)], { cwd: TALLER, windowsHide: true })
    let out = ''
    ch.stdout.on('data', (d) => { out += d }); ch.stderr.on('data', (d) => { out += d })
    const t = setTimeout(() => { ch.kill(); out += '\n[detenido: pasó 90 segundos]' }, 90e3)
    ch.on('close', (code) => { clearTimeout(t); res(`código de salida ${code}\n${out.slice(-6000)}`) })
  })
}
