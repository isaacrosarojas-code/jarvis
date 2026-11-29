/**
 * Conectar Google en un clic, en tu navegador de siempre: JARVIS abre AI Studio donde ya está tu cuenta y, mientras
 * esperas (hasta 10 minutos), mira el portapapeles cada segundo y medio. Cuando copias tu llave de Gemini («Copy» en
 * AI Studio), la toma, la prueba y queda conectada, sin pegar nada. Solo mira mientras espera y solo toma algo con forma
 * de llave de Google (`AIza…`); lo demás que copies ni se guarda ni se lee dos veces.
 */
import { execFile } from 'node:child_process'

const LLAVE = /\bAIza[0-9A-Za-z_-]{35}\b/

function correr(cmd: string, args: string[]): Promise<string> {
  return new Promise((ok) => execFile(cmd, args, { windowsHide: true, timeout: 4000, maxBuffer: 256 * 1024 }, (e, salida) => ok(e ? '' : String(salida))))
}

/** Lo que hay en el portapapeles, como texto (vacío si no se puede leer). */
export async function leerPortapapeles(): Promise<string> {
  if (process.platform === 'win32') return correr('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-Clipboard -Raw'])
  if (process.platform === 'darwin') return correr('pbpaste', [])
  return (await correr('wl-paste', ['--no-newline'])) || (await correr('xclip', ['-selection', 'clipboard', '-o'])) || correr('xsel', ['-b'])
}

/** Una llave de Gemini dentro de un texto, o null. */
export const llaveEn = (texto: string) => LLAVE.exec(texto)?.[0] ?? null

/**
 * Espera a que copies una llave y llama a `usar` con ella. Si `usar` falla (llave mala), sigue esperando otra. Devuelve con
 * qué detenerla.
 */
export function esperarLlave(usar: (llave: string) => Promise<void>, alAcabar: (error?: string) => void, minutos = 10) {
  const hasta = Date.now() + minutos * 60_000
  const probadas = new Set<string>()
  let parado = false
  let reloj: ReturnType<typeof setTimeout>
  const vuelta = async () => {
    if (parado) return
    if (Date.now() > hasta) return (parado = true), alAcabar('No llegó ninguna llave en 10 minutos. Vuelve a pulsar «Conectar con Google».')
    const llave = llaveEn(await leerPortapapeles())
    if (llave && !probadas.has(llave)) {
      probadas.add(llave)
      try {
        await usar(llave)
        parado = true
        return alAcabar()
      } catch {
        // Esa no sirvió: se sigue esperando otra.
      }
    }
    reloj = setTimeout(() => void vuelta(), 1500)
  }
  void vuelta()
  return () => { parado = true; clearTimeout(reloj) }
}
