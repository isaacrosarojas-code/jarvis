/**
 * La burbuja flotante, como la de Siri: con JARVIS escondido junto al reloj (o minimizado), cuando lo llamas, piensa o
 * habla, aparece abajo a la derecha una bolita de luz con lo que le dices y lo que contesta, encima de todo. Se va sola
 * al terminar la conversación; si la tocas, abre JARVIS. La cara (`web/asistente`) le manda su estado mientras está
 * escondida (`window.jarvis.burbuja`), y esta ventana solo lo pinta: no oye ni piensa por su cuenta.
 *
 * Es una página propia y mínima (sin React, sin la interfaz de JARVIS): se carga al instante y casi no gasta. No toma el
 * foco (`focusable: false`): si estás escribiendo en otra app, sigues escribiendo.
 */
import { BrowserWindow, screen } from 'electron'
import type { EstadoBurbuja } from '../shared/types.ts'

const ANCHO = 460
const ALTO = 136
const MARGEN = 18
/** Después de quedarse dormido, cuánto se ve la última respuesta antes de irse. */
const DESPEDIDA = 4000
/** Escuchando sin oír ninguna palabra, cuánto se queda antes de irse: como Siri, si no dices nada, se quita. */
const CALLADA = 7000

let ventana: BrowserWindow | undefined
let abrirJarvis: () => void = () => {}
let irse: ReturnType<typeof setTimeout> | undefined
let lista = false
let pendiente: EstadoBurbuja | null = null
/** Desde cuándo escucha sin que se entienda ni una palabra (0: no es el caso). Pasado `CALLADA`, no se muestra. */
let calladaDesde = 0

export function iniciarBurbuja(abrir: () => void) {
  abrirJarvis = abrir
}

function crear(): BrowserWindow {
  const w = new BrowserWindow({
    width: ANCHO,
    height: ALTO,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    alwaysOnTop: true,
    title: 'JARVIS',
    webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false },
  })
  w.setAlwaysOnTop(true, 'screen-saver')
  if (process.platform === 'darwin') w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  // Tocarla abre JARVIS. La página no tiene puente: avisa cambiando su título.
  w.on('page-title-updated', (e, titulo) => {
    e.preventDefault()
    if (titulo.startsWith('abrir')) {
      ocultar()
      abrirJarvis()
    }
  })
  w.on('closed', () => {
    ventana = undefined
    lista = false
  })
  lista = false
  void w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(PAGINA)}`).then(() => {
    lista = true
    if (pendiente) pintar(pendiente)
  })
  return w
}

function colocar(w: BrowserWindow) {
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  w.setBounds({ x: area.x + area.width - ANCHO - MARGEN, y: area.y + area.height - ALTO - MARGEN, width: ANCHO, height: ALTO })
}

function pintar(e: EstadoBurbuja) {
  pendiente = e
  if (!ventana || !lista) return
  void ventana.webContents.executeJavaScript(`window.pintar(${JSON.stringify(e)})`).catch(() => {})
}

function ocultar() {
  if (irse) clearTimeout(irse)
  irse = undefined
  if (ventana && !ventana.isDestroyed() && ventana.isVisible()) ventana.hide()
}

/**
 * El estado de la cara. `escondida`: la ventana de JARVIS no se ve (junto al reloj o minimizada); si se ve, la burbuja
 * no hace falta y se va.
 */
export function estadoBurbuja(e: EstadoBurbuja, escondida: boolean) {
  if (!escondida) return ocultar()
  const conversa = e.fase === 'listening' || e.fase === 'thinking' || e.fase === 'tooling' || e.fase === 'speaking'
  // Escuchando y sin una palabra: se queda `CALLADA` y se va, aunque JARVIS siga atento (el ruido de la casa lo tiene
  // escuchando un rato). Vuelve en cuanto oye algo o contesta.
  // «…» es solo el nivel de voz: sale con cualquier ruido, no con palabras.
  const callada = e.fase === 'listening' && !/[\p{L}\p{N}]/u.test(e.oye)
  if (!callada) calladaDesde = 0
  else {
    calladaDesde ||= Date.now()
    if (Date.now() - calladaDesde >= CALLADA) return ocultar()
  }
  if (conversa) {
    if (irse) clearTimeout(irse)
    irse = callada ? setTimeout(ocultar, CALLADA - (Date.now() - calladaDesde)) : undefined
    if (!ventana || ventana.isDestroyed()) ventana = crear()
    if (!ventana.isVisible()) {
      colocar(ventana)
      ventana.showInactive()
    }
    pintar(e)
    return
  }
  // Se durmió: deja ver la última respuesta un momento y se va.
  if (ventana && !ventana.isDestroyed() && ventana.isVisible()) {
    pintar(e)
    irse ??= setTimeout(ocultar, DESPEDIDA)
  }
}

/** El mismo gesto que en la app (`docs/agents/diseno.md`): la voz sube en verde lima, con lo que se dice en grande y su onda. */
const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>JARVIS</title><style>
html,body{margin:0;height:100%;background:transparent;overflow:hidden;font-family:"Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;user-select:none;cursor:pointer}
.b{position:absolute;left:10px;right:10px;bottom:10px;box-sizing:border-box;display:grid;grid-template-columns:1fr auto;align-items:end;gap:4px 18px;padding:15px 20px 14px;border-radius:24px;
background:#c6ff3d;color:#12150a;box-shadow:0 14px 34px rgba(0,0,0,.42);opacity:0;transform:translateY(16px);transition:opacity .18s ease,transform .3s cubic-bezier(.32,.72,0,1)}
.b.on{opacity:1;transform:none}
.x{grid-column:1/3;font-size:20px;font-weight:700;line-height:1.18;letter-spacing:-.02em;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.x.l{font-size:15px;font-weight:600;line-height:1.32;letter-spacing:0}
.f{font-size:13px;font-weight:600;color:#3d4d0b}
canvas{width:150px;height:24px}
</style></head><body><div class="b" id="b"><div class="x" id="x"></div><div class="f" id="f"></div><canvas id="c" width="300" height="48"></canvas></div>
<script>
const NOMBRES={listening:'Te escucho',thinking:'Pensando',tooling:'Trabajando en eso',speaking:'Hablando',dormant:''}
let e={fase:'dormant',nivel:0,oye:'',dice:'',asistente:'JARVIS'},antes=0
const c=document.getElementById('c').getContext('2d'),h=[]
document.body.onclick=()=>{document.title='abrir'+Date.now()}
window.pintar=(s)=>{e=s;document.getElementById('b').classList.add('on')
document.getElementById('f').textContent=NOMBRES[s.fase]||s.asistente
const x=document.getElementById('x'),oye=s.fase==='listening',t=(oye?s.oye:s.dice)||(oye?'Dime':s.fase==='thinking'||s.fase==='tooling'?'Un momento':'');x.textContent=t;x.className='x'+(t.length>64?' l':'')}
function cuadro(t){requestAnimationFrame(cuadro);if(t-antes<40)return;antes=t
const piensa=e.fase==='thinking'||e.fase==='tooling';h.unshift(e.fase==='dormant'?0:Math.min(1,e.nivel*1.7));h.length=Math.min(h.length,13)
c.clearRect(0,0,300,48);c.fillStyle='#12150a'
for(let i=-12;i<=12;i++){const k=Math.abs(i),n=piensa?.2+.2*Math.sin(t/260-k*.5):(h[k]||0)*(.6+.4*Math.abs(Math.sin(i*2.1))),a=Math.max(6,n*48);c.beginPath();c.roundRect(150+i*12-3,24-a/2,6,a,3);c.fill()}}
requestAnimationFrame(cuadro)
</script></body></html>`
