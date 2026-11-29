/**
 * La marca y los servicios externos de JARVIS 2.0.
 * JARVIS nace del código de Sloth (MIT, © Vancci; ver NOTICE). Los servicios de Vancci (cobro, comunidad, tienda de
 * estilos, rifa, JARVIS en la web/nube por su servidor, app de Google para YouTube) NO vienen con la licencia del
 * código: con `SERVICIOS = false` la interfaz no los muestra ni los consulta.
 */
export const MARCA = 'JARVIS'
export const SERVICIOS = false

/**
 * Dónde salen las versiones de JARVIS 2.0 (GitHub Releases): de ahí las baja la app al actualizarse
 * (`scripts/compilar.mjs`, `electron/main.ts`). Tiene que ser un repo público aunque el código sea privado: un repo aparte
 * solo con los instaladores. Se pone en el paso de publicar.
 */
export const ACTUALIZACIONES = { owner: 'isaacrosarojas-code', repo: 'jarvis-releases' }
/** La página de descargas (GitHub Pages del mismo repo, `instalar/index.html`): mira tu sistema y te da lo tuyo. */
export const PAGINA_WEB = `${ACTUALIZACIONES.owner.toLowerCase()}.github.io/${ACTUALIZACIONES.repo}`
export const PAGINA_DESCARGAS = `https://${PAGINA_WEB}/`
