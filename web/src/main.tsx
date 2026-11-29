// Primero: desde la web, lo que se guarda en el navegador sube a la computadora (web.ts), antes de que nada lo lea.
import { enLaWeb } from './web'
import { createRoot } from 'react-dom/client'
import { VENTA } from '../../shared/venta'
import { SERVICIOS } from '../../shared/marca'
import { App } from './App'
import { AvisoPaypal } from './AvisoPaypal'
import { ConexionWeb } from './ConexionWeb'
import { Recordatorio } from './Licencia'
import { TraerJARVIS } from './Respaldo'
import { VentanasRemotas } from './VentanasRemotas'
import './styles.css'
// Los temas (`temas.ts`): cada uno cambia la interfaz solo bajo su atributo en la raíz, que se pone antes de dibujar.
import './temas/cristal.css'
import './temas/claro.css'
import './temas/stark.css'
import './temas/oro.css'
import './temas/artico.css'
// Las letras de los temas, dentro de la app (sin internet). Todas con licencia OFL.
import '@fontsource/chakra-petch/400.css'
import '@fontsource/chakra-petch/600.css'
import '@fontsource/orbitron/600.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/rajdhani/600.css'
import '@fontsource/rajdhani/700.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/600.css'
import '@fontsource/sora/400.css'
import '@fontsource/sora/600.css'
import { aplicarTema } from './temas'
import { Movimiento } from './Movimiento'
// JARVIS Studio se abre en una capa del asistente (`web/asistente/ui/StudioWidget.tsx`): un marco de la misma página.
// El puente de Electron (`window.jarvis`) vive en la ventana; aquí se toma de ella, y el navegador integrado se corre por
// donde empieza el marco, porque sus cajas son de la ventana entera.
if (window.parent !== window) {
  try {
    const arriba = (window.parent as unknown as { jarvis?: Window['jarvis'] }).jarvis
    const marco = window.frameElement
    if (arriba && marco) {
      const corrida = <T extends { x: number; y: number }>(c?: T) => {
        if (!c) return c
        const r = marco.getBoundingClientRect()
        return { ...c, x: c.x + r.left, y: c.y + r.top }
      }
      ;(window as unknown as { jarvis: Window['jarvis'] }).jarvis = { ...arriba, traer: () => { window.parent.postMessage({ jarvisStudio: 'abrir' }, location.origin); arriba.traer() }, navegador: arriba.navegador && { ...arriba.navegador, ver: (hilo, caja, pantalla) => arriba.navegador?.ver(hilo, corrida(caja), pantalla) } } as Window['jarvis']
    }
  } catch {
    /* otro origen: sin puente */
  }
}

aplicarTema()

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <Movimiento />
    {VENTA && SERVICIOS && <Recordatorio />}
    {/* A quien apoyó con PayPal, que JARVIS ya no cobra: que cancele su suscripción allá. */}
    {VENTA && SERVICIOS && <AvisoPaypal />}
    {/* Con la misma clave en otra computadora, ofrece traer lo de allá. */}
    {SERVICIOS && <TraerJARVIS />}
    {/* Desde la web, si se pierde la conexión con la computadora. */}
    {enLaWeb && <ConexionWeb />}
    {/* Desde la web, los inicios de sesión que se abren en la pantalla de la computadora. */}
    {enLaWeb && <VentanasRemotas />}
  </>
)
