/**
 * JARVIS Studio se abre en una capa del asistente (`web/asistente/ui/StudioWidget.tsx`): un marco de la misma página.
 * El puente de Electron (`window.jarvis`) vive en la ventana; aquí se toma de ella, y el navegador integrado se corre por
 * donde empieza el marco, porque sus cajas son de la ventana entera.
 *
 * Va en su propio archivo y es lo primero que importa `main.tsx`: los módulos que leen `window.jarvis` al cargarse
 * (`Navegador.tsx`) corren antes que el cuerpo de `main.tsx`, y sin esto no veían el puente (en 2.0.27–2.0.33 el
 * navegador de las redes no salía y no se podía iniciar sesión en TikTok).
 */
if (window.parent !== window) {
  try {
    // En el estilo «Hoy» el menú de la izquierda es el de la cara (`ui/MenuHoy.tsx`): aquí se esconde el propio
    // (`Barra.css`), y se le dice en qué pantalla se está para que la marque.
    if (window.parent.document.documentElement.dataset.estilo === 'hoy') document.documentElement.dataset.dentro = ''
    const decir = () => window.parent.postMessage({ jarvisStudio: 'vista', hash: location.hash }, location.origin)
    addEventListener('hashchange', decir)
    addEventListener('load', decir)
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

