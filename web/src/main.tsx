// Primero: desde la web, lo que se guarda en el navegador sube a la computadora (web.ts), antes de que nada lo lea.
import { enLaWeb } from './web'
// Segundo: el puente de Electron dentro de la capa del asistente (marco.ts), antes de los módulos que lo leen al cargar.
import './marco'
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
import './temas/lima.css'
// Las letras de los temas, dentro de la app (sin internet). Todas con licencia OFL.
import '@fontsource-variable/bricolage-grotesque/index.css'
import '@fontsource-variable/instrument-sans/index.css'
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
