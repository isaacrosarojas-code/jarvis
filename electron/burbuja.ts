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

const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>JARVIS</title><style>
html,body{margin:0;height:100%;background:transparent;overflow:hidden;font-family:"Segoe UI",system-ui,sans-serif;user-select:none;cursor:pointer}
.b{position:absolute;inset:10px;display:flex;align-items:center;gap:14px;padding:10px 18px 10px 10px;border-radius:999px;
background:rgba(6,12,22,.86);border:1px solid rgba(140,220,255,.28);box-shadow:0 10px 34px rgba(0,0,0,.45),inset 0 0 22px rgba(80,180,255,.08);
backdrop-filter:blur(14px);opacity:0;transform:translateY(14px) scale(.96);transition:opacity .25s ease,transform .3s cubic-bezier(.2,.9,.3,1.2)}
.b.on{opacity:1;transform:none}
canvas{width:96px;height:96px;flex:none}
.t{min-width:0;flex:1}
.f{font-size:11px;letter-spacing:.22em;color:#7fe3ff;font-weight:700;margin-bottom:4px}
.x{font-size:15px;line-height:1.3;color:#eef4fb;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.x.o{color:rgba(238,244,251,.7);font-style:italic}
</style></head><body><div class="b" id="b"><canvas id="c" width="192" height="192"></canvas><div class="t"><div class="f" id="f">JARVIS</div><div class="x" id="x"></div></div></div>
<script>
const NOMBRES={listening:'TE ESCUCHO',thinking:'PENSANDO',tooling:'TRABAJANDO',speaking:'HABLANDO',dormant:'LISTO'}
const COL={listening:[[90,220,255],[120,140,255]],thinking:[[255,190,90],[190,110,255]],tooling:[[255,190,90],[190,110,255]],speaking:[[110,255,200],[80,200,255]],dormant:[[110,170,220],[90,120,200]]}
let e={fase:'dormant',nivel:0,oye:'',dice:'',asistente:'JARVIS'},n=0
const c=document.getElementById('c').getContext('2d')
document.body.onclick=()=>{document.title='abrir'+Date.now()}
window.pintar=(s)=>{e=s;document.getElementById('b').classList.add('on')
const f=NOMBRES[s.fase]||s.asistente.toUpperCase();document.getElementById('f').textContent=f
const x=document.getElementById('x');const oye=s.fase==='listening';x.textContent=(oye?s.oye:s.dice)||(oye?'Dime…':s.fase==='thinking'||s.fase==='tooling'?'Un momento…':s.dice||'');x.className='x'+(oye?' o':'')}
function cuadro(t){requestAnimationFrame(cuadro);n+=(e.nivel-n)*.2
const [a,b]=COL[e.fase]||COL.dormant,s=t/1000,r=72+n*14+(e.fase==='thinking'?3*Math.sin(s*5):0)
c.clearRect(0,0,192,192);c.save();c.beginPath();c.arc(96,96,r,0,7);c.clip()
c.fillStyle='rgb(4,10,20)';c.fillRect(0,0,192,192);c.globalCompositeOperation='lighter'
for(let i=0;i<5;i++){const ang=s*(0.7+i*.33)*(i%2?-1:1)+i*1.26,d=r*(.32+.18*Math.sin(s*1.3+i)),x=96+Math.cos(ang)*d,y=96+Math.sin(ang*1.2)*d,col=i%2?b:a,R=r*(.75+.25*n)
const g=c.createRadialGradient(x,y,1,x,y,R);g.addColorStop(0,'rgba('+col+',.9)');g.addColorStop(.5,'rgba('+col+',.32)');g.addColorStop(1,'rgba('+col+',0)');c.fillStyle=g;c.fillRect(0,0,192,192)}
c.globalCompositeOperation='source-over';const h=c.createRadialGradient(74,70,2,96,96,r);h.addColorStop(0,'rgba(255,255,255,.55)');h.addColorStop(.3,'rgba(255,255,255,.08)');h.addColorStop(.85,'rgba(255,255,255,0)');h.addColorStop(1,'rgba(255,255,255,.22)');c.fillStyle=h;c.fillRect(0,0,192,192);c.restore()
c.lineWidth=2;c.strokeStyle='rgba('+a+',.55)';c.beginPath();c.arc(96,96,r,0,7);c.stroke()
const glow=c.createRadialGradient(96,96,r,96,96,r+20);glow.addColorStop(0,'rgba('+a+','+(.28+n*.4)+')');glow.addColorStop(1,'rgba('+a+',0)');c.fillStyle=glow;c.beginPath();c.arc(96,96,r+20,0,Math.PI*2);c.moveTo(96+r,96);c.arc(96,96,r,0,Math.PI*2,true);c.fill()}
requestAnimationFrame(cuadro)
</script></body></html>`
