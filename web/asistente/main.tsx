import { createRoot } from 'react-dom/client'
import { vigilarEquipo } from './lib/ligero'
import '@fontsource/chakra-petch/400.css'
import '@fontsource/chakra-petch/600.css'
import '@fontsource/orbitron/400.css'
import '@fontsource/orbitron/600.css'
import '@fontsource/orbitron/800.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource-variable/bricolage-grotesque/index.css'
import '@fontsource-variable/instrument-sans/index.css'
import './index.css'
import './hoy.css'
import App from './App.tsx'
import { HAY_WEBGL } from './lib/webgl'
import { anotarFalla } from './ui/Aislar'
import { saliendoPor } from './lib/bridge'

/**
 * Auto-recuperacion. Si la grafica 3D se cae (la GPU pierde el contexto WebGL,
 * por ejemplo al suspender o al cambiar de pantalla) o React se rompe, la
 * pagina quedaba en negro para siempre. Ahora se recarga sola y vuelve a
 * encenderse sin que tengas que hacer clic en INITIALISE.
 */
const AUTO = 'jarvis-autostart'
let recovering = false
function recover(reason: unknown) {
  if (recovering) return
  recovering = true
  // Como mucho 3 recargas por minuto: si algo falla siempre, recargar sin fin dejaba la pantalla parpadeando.
  try {
    const veces = JSON.parse(sessionStorage.getItem('jarvis-recargas') || '[]').filter((t: number) => Date.now() - t < 60_000)
    if (veces.length >= 3) return void console.warn('[jarvis] no se recarga otra vez:', reason)
    sessionStorage.setItem('jarvis-recargas', JSON.stringify([...veces, Date.now()]))
  } catch { /* sin almacenamiento */ }
  console.warn('[jarvis] recuperando de:', reason)
  anotarFalla('recarga', reason)
  saliendoPor(`recarga para recuperarse: ${reason instanceof Error ? reason.message : String(reason)}`)
  try {
    sessionStorage.setItem(AUTO, '1')
    // Al recuperarse se enciende directo, sin repetir la animacion de arranque.
    sessionStorage.setItem('jarvis-rapido', '1')
  } catch { /* sin almacenamiento */ }
  setTimeout(() => location.reload(), 800)
}

/**
 * Una sola ventana de JARVIS a la vez. Dos ventanas abiertas se pelean por el
 * microfono y ninguna te escucha bien. Cuando se abre una nueva, las
 * anteriores se cierran solas (o se apagan si el navegador no deja cerrarlas).
 */
try {
  const canal = new BroadcastChannel('jarvis-ventana')
  const yo = `${Date.now()}-${Math.random()}`
  canal.onmessage = (e) => {
    if (e.data?.tipo === 'nueva' && e.data.id !== yo) {
      saliendoPor(`se abrió otra ventana de JARVIS${e.data.donde ? ` (${e.data.donde})` : ''}`)
      canal.close()
      window.close()
      setTimeout(() => location.replace('about:blank'), 300)
    }
  }
  canal.postMessage({ tipo: 'nueva', id: yo, donde: `${location.pathname}${'jarvis' in window ? ', ventana de JARVIS' : ', navegador'}` })
} catch {
  /* navegador sin BroadcastChannel */
}

// Si la grafica se pierde, se le da unos segundos para volver sola antes de recargar.
let perdido: ReturnType<typeof setTimeout> | null = null
document.addEventListener('webglcontextlost', () => {
  if (perdido) return
  perdido = setTimeout(() => recover('webglcontextlost'), 4000)
}, true)
document.addEventListener('webglcontextrestored', () => {
  if (perdido) clearTimeout(perdido)
  perdido = null
}, true)

// Si despues de arrancar desaparece el lienzo 3D, tambien es pantalla negra.
const born = Date.now()
setInterval(() => {
  if (HAY_WEBGL && Date.now() - born > 20000 && !document.querySelector('canvas, .hoy')) recover('sin canvas')
}, 10000)

// Deliberately no StrictMode: its double-invoked effects would open the
// microphone and arm the wake-word engine twice, and the second subscription
// steals the audio stream from the first.
vigilarEquipo()
createRoot(document.getElementById('root')!, {
  onUncaughtError: (err) => recover(err),
  onCaughtError: (err) => console.warn('[jarvis] error aislado:', err),
}).render(<App />)

// ?auto=1 en la direccion (la app de escritorio la abre asi): se enciende sola.
// En la ventana de JARVIS 2.0 (Electron, `window.jarvis`) el sonido y el micrófono ya están permitidos: también se enciende sola.
let auto = new URLSearchParams(location.search).get('auto') === '1' || 'jarvis' in window
try { auto = auto || sessionStorage.getItem(AUTO) === '1'; sessionStorage.removeItem(AUTO) } catch { /* nada */ }
// Chrome solo deja usar el microfono y el sonido despues de un clic real en la
// pagina. Encenderse solo sin ese clic dejaba a JARVIS mudo y sordo, asi que
// solo se enciende solo si la pagina ya recibio un clic; si no, espera en la
// pantalla "INICIAR SISTEMA" (un clic o cualquier tecla).
// Se enciende solo si el sonido ya esta permitido: un clic previo, o la ventana
// propia de JARVIS (perfil de Chrome dedicado, que permite audio sin clic).
let audioLibre = false
try {
  const prueba = new AudioContext()
  audioLibre = prueba.state === 'running'
  void prueba.close()
} catch { /* sin audio */ }
if (auto && (audioLibre || (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive)) {
  setTimeout(() => {
    ;(document.querySelector('button.ignition') as HTMLButtonElement | null)?.click()
  }, 1500)
}

// Cualquier clic o tecla reactiva el sonido y el microfono si quedaron en pausa.
const desbloquear = () => {
  void import('./lib/sfx').then((m) => m.unlockAudio()).catch(() => {})
  void import('./lib/audio').then((m) => m.resumeAnalyser()).catch(() => {})
}
window.addEventListener('pointerdown', desbloquear, true)
window.addEventListener('keydown', desbloquear, true)

// Diagnostico de voz: cada 4 s manda al bridge el estado del oido (solo si cambio).
{
  let ultimo = ''
  setInterval(() => {
    try {
      const v = (window as unknown as Record<string, unknown>).__voice
      const t = (window as unknown as Record<string, unknown>).__tts
      const vv = v as Record<string, unknown> | undefined
      const tt = t as Record<string, unknown> | undefined
      const estado = JSON.stringify({
        voz: vv && { heard: vv.heard, dropped: vv.dropped, mode: vv.mode, wakes: vv.wakes, accepted: vv.accepted, lastError: vv.lastError, running: vv.running },
        habla: tt && { spoken: tt.spoken, failures: tt.failures, lastError: tt.lastError, lastText: tt.lastText },
      })
      if (estado === ultimo) return
      ultimo = estado
      void fetch('http://localhost:8787/diag', { method: 'POST', body: estado }).catch(() => {})
    } catch { /* nada */ }
  }, 4000)
}

// Orden de cierre de un solo uso (public/cerrar.json), usada para reiniciar la app.
void fetch('http://localhost:8787/cerrar.json', { cache: 'no-store' })
  .then((r) => (r.status === 200 ? r.json() : null))
  .then((c) => {
    if (!c?.id) return
    try {
      if (localStorage.getItem('jarvis-cerrado') === c.id) return
      localStorage.setItem('jarvis-cerrado', c.id)
    } catch { /* nada */ }
    window.close()
  })
  .catch(() => {})
// reconexion tras reinicio
