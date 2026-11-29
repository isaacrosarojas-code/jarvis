// Las notas de la release de GitHub de una versión (`.github/workflows/publicar.yml`): lo que trae (novedad.txt) y cómo
// se instala.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const novedad = readFileSync(join(import.meta.dirname, '..', 'novedad.txt'), 'utf8').trim()

process.stdout.write(`${novedad}

**Instalar:** baja el archivo de tu sistema de la lista de abajo.
- **Windows:** \`JARVIS-Setup-….exe\`. Si dice «Windows protegió tu PC», da clic en *Más información* y luego en *Ejecutar de todas formas*.
- **Mac:** el \`.dmg\` (\`arm64\` para Apple Silicon, \`x64\` para Intel). La primera vez, ábrelo con clic derecho → *Abrir*.
- **Linux:** el \`.AppImage\`: dale permiso de ejecutar y ábrelo.

Si ya tienes JARVIS, se actualiza sola desde la app.
`)
