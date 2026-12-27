import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Lo que «Mi equipo» lee de los apuntes de quien usa JARVIS (`cerebro/`, en su carpeta de datos): sus reglas, sus
 * productos y lo último que aprendió. Un trozo de cada uno, para que quepa en la conversación; de lo que crece por abajo,
 * el final. Quien no tiene apuntes, nada: el equipo sabe lo que diga el piloto.
 */
const APUNTES: { archivo: string; titulo: string; letras: number; final?: boolean }[] = [
  { archivo: 'reglas.md', titulo: 'Sus reglas', letras: 4200 },
  { archivo: 'productos.md', titulo: 'Sus productos', letras: 3600 },
  { archivo: 'MEMORIA.md', titulo: 'En qué anda', letras: 2200 },
  { archivo: 'aprendizajes.md', titulo: 'Lo último que aprendió', letras: 3600, final: true }
]
let antes = { clave: '', texto: '' }

export function apuntesDelNegocio(datos: string): string {
  const cerebro = join(datos, 'cerebro')
  const clave = APUNTES.map((a) => { try { return statSync(join(cerebro, a.archivo)).mtimeMs } catch { return 0 } }).join(' ') + cerebro
  if (antes.clave === clave) return antes.texto
  const texto = APUNTES.flatMap((a) => {
    try {
      const t = readFileSync(join(cerebro, a.archivo), 'utf8').replace(/^\uFEFF/, '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim()
      if (!t) return []
      const trozo = t.length <= a.letras ? t : a.final ? t.slice(-a.letras).replace(/^[^\n]*\n/, '') : t.slice(0, a.letras).replace(/\n[^\n]*$/, '')
      return [`### ${a.titulo}\n${trozo}`]
    } catch {
      return []
    }
  }).join('\n\n')
  antes = { clave, texto }
  return texto
}
