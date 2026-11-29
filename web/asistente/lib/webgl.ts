/**
 * Si esta computadora puede dibujar en 3D (WebGL). Sin tarjeta de video compatible (o con la aceleración apagada), el
 * reactor 3D no se puede crear: en vez de quedarse en negro, el asistente enseña su reactor plano y sigue funcionando.
 */
export const HAY_WEBGL = (() => {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
})()
