// Arma la página de descargas y los instaladores de un comando (`instalar/`) en dist/pagina, con el repo de las
// versiones (`ACTUALIZACIONES` en shared/marca.ts) ya puesto. `.github/workflows/publicar.yml` la sube a la rama
// gh-pages de ese repo, y GitHub Pages la sirve en https://<dueño>.github.io/<repo>/:
//   Windows:     irm https://<dueño>.github.io/<repo>/instalar.ps1 | iex
//   Mac y Linux: curl -fsSL https://<dueño>.github.io/<repo>/instalar.sh | sh
//   node scripts/pagina-descargas.mjs
import { copyFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ACTUALIZACIONES, PAGINA_WEB } from '../shared/marca.ts'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const SALIDA = join(REPO, 'dist', 'pagina')
mkdirSync(SALIDA, { recursive: true })
const poner = (t) => t.replaceAll('__REPO__', `${ACTUALIZACIONES.owner}/${ACTUALIZACIONES.repo}`).replaceAll('__PAGINA__', PAGINA_WEB)
for (const f of ['index.html', 'instalar.ps1', 'instalar.sh']) {
  let t = poner(readFileSync(join(REPO, 'instalar', f), 'utf8'))
  // `irm | iex` de PowerShell 5 lee el texto sin saber que es UTF-8: el .ps1 va solo en ASCII (sin acentos) y sin BOM.
  if (f.endsWith('.ps1')) t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u00b7/g, '-').replace(/[^\x00-\x7f]/g, '').replace(/\r?\n/g, '\r\n')
  writeFileSync(join(SALIDA, f), t)
}
copyFileSync(join(REPO, 'web', 'public', 'icon.svg'), join(SALIDA, 'icon.svg'))
// Las capturas de JARVIS de la página (WebP).
cpSync(join(REPO, 'instalar', 'img'), join(SALIDA, 'img'), { recursive: true })
cpSync(join(REPO, 'instalar', 'letra'), join(SALIDA, 'letra'), { recursive: true })
// Las caras del equipo, las mismas de la app.
cpSync(join(REPO, 'web', 'public', 'equipo'), join(SALIDA, 'equipo'), { recursive: true })
// Páginas de entrega del kit que se vende (una por idioma y plan): el enlace que recibe quien compra.
cpSync(join(REPO, 'instalar', 'entrega'), join(SALIDA, 'entrega'), { recursive: true })
writeFileSync(join(SALIDA, '.nojekyll'), '')
console.log(`Página de descargas en ${SALIDA} (https://${PAGINA_WEB}/)`)
