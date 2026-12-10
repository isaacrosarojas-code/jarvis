import { spawn, type ChildProcess } from 'node:child_process'
import type { Page } from 'playwright-core'

/**
 * Transmite el LIVE sin ventana y sin sonido en la computadora (`server/vivo.ts`): dibuja la pantalla del directo
 * (`/vivo.html?emisor=1`) en un navegador que no se ve, toma sus cuadros por CDP y se los da a FFmpeg, que los junta con
 * la voz (PCM que el servidor le sirve en tiempo real, `/api/vivo/audio-continuo`) y los manda por RTMP al servidor de
 * TikTok con la clave de transmisión del usuario. Nada toca su pantalla ni sus parlantes: puede seguir trabajando.
 *
 * El navegador solo avisa de un cuadro cuando algo cambia; FFmpeg quiere uno cada `1 / FPS`: se le repite el último.
 */

export const FPS = 20
export const ANCHO = 720
export const ALTO = 1280

export interface OpcionesEmisor {
  /** Abre la página sin ventana, de `ANCHO`×`ALTO`, y dice cómo cerrarla. */
  abrir(url: string): Promise<{ page: Page; cerrar(): Promise<void> }>
  /** La pantalla del directo y de dónde sale la voz (PCM de 16 bits, 24 kHz, mono, sin fin). */
  pantalla: string
  audio: string
  /** A dónde va: `rtmp://servidor/clave` (o un archivo, en las pruebas). Nunca se escribe en un registro. */
  destino: string
  ffmpeg?: string
  /** Se llama si la transmisión se cae sola, con el motivo sin la clave. */
  alCaer(por: string): void
}

/** Los argumentos de FFmpeg: cuadros JPEG por su entrada y la voz por HTTP, a H.264 y AAC en FLV. */
export function argumentosFfmpeg(audio: string, destino: string): string[] {
  return [
    '-hide_banner', '-loglevel', 'error', '-nostats',
    '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', 'pipe:0',
    '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', audio,
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-g', String(FPS * 2),
    '-b:v', '2500k', '-maxrate', '2500k', '-bufsize', '5000k',
    '-c:a', 'aac', '-ar', '44100', '-b:a', '128k',
    '-f', 'flv', destino
  ]
}

/** Lo que dijo FFmpeg al caerse, sin la dirección (lleva la clave). */
export const sinClave = (texto: string, destino: string) => texto.split(destino).join('[destino]').replace(/rtmps?:\/\/\S+/g, '[destino]').trim().slice(-300)

/** Empieza a transmitir. Devuelve cómo parar. */
export async function emitir(o: OpcionesEmisor): Promise<() => Promise<void>> {
  const { page, cerrar } = await o.abrir(o.pantalla)
  let ffmpeg: ChildProcess | undefined
  let reloj: NodeJS.Timeout | undefined
  let parado = false
  const parar = async () => {
    if (parado) return
    parado = true
    clearInterval(reloj)
    ffmpeg?.stdin?.end()
    setTimeout(() => ffmpeg?.kill(), 3000).unref()
    await cerrar().catch(() => {})
  }
  try {
    const cdp = await page.context().newCDPSession(page)
    let ultimo: Buffer | undefined
    cdp.on('Page.screencastFrame', (f) => {
      ultimo = Buffer.from(f.data, 'base64')
      void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
    })
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: ANCHO, maxHeight: ALTO, everyNthFrame: 1 })
    // El primer cuadro, antes de arrancar FFmpeg: sin él no sabría el tamaño.
    for (let i = 0; i < 100 && !ultimo; i++) await new Promise((r) => setTimeout(r, 100))
    if (!ultimo) throw new Error('La pantalla del directo no dibujó nada.')
    ffmpeg = spawn(o.ffmpeg ?? 'ffmpeg', argumentosFfmpeg(o.audio, o.destino), { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] })
    let dicho = ''
    ffmpeg.stderr?.on('data', (d: Buffer) => (dicho = (dicho + d.toString()).slice(-2000)))
    ffmpeg.stdin?.on('error', () => {})
    ffmpeg.on('error', (e) => {
      if (!parado) o.alCaer(`No pude abrir FFmpeg: ${e.message}`)
      void parar()
    })
    ffmpeg.on('exit', (codigo) => {
      if (!parado) o.alCaer(sinClave(dicho, o.destino) || `FFmpeg se cerró (${codigo}).`)
      void parar()
    })
    reloj = setInterval(() => {
      // Si FFmpeg va atrasado, este cuadro se salta: mejor uno menos que una cola que crece.
      if (ultimo && ffmpeg?.stdin?.writable && ffmpeg.stdin.writableLength < 4_000_000) ffmpeg.stdin.write(ultimo)
    }, 1000 / FPS)
  } catch (e) {
    await parar()
    throw e
  }
  return parar
}

/** Un puerto libre de esta computadora, para el CDP del navegador sin ventana. */
async function puertoLibre(): Promise<number> {
  const { createServer } = await import('node:net')
  return new Promise((ok, mal) => {
    const s = createServer()
    s.once('error', mal)
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number }
      s.close(() => ok(port))
    })
  })
}

/**
 * Abre `url` en un Chromium sin ventana y sin sonido, con su propio perfil, de `ANCHO`×`ALTO`. Los videos del avatar
 * corren sin que nadie pulse. `extra`: argumentos de más (las pruebas, en Linux).
 */
export function abrirSinVentana(exe: string, perfil: string, extra: string[] = []) {
  return async (url: string) => {
    const { mkdirSync } = await import('node:fs')
    const { chromium } = await import('playwright-core')
    mkdirSync(perfil, { recursive: true })
    const puerto = await puertoLibre()
    const hijo = spawn(exe, [`--remote-debugging-port=${puerto}`, `--user-data-dir=${perfil}`, '--headless=new', '--mute-audio', '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', `--window-size=${ANCHO},${ALTO}`, ...extra, 'about:blank'], { stdio: 'ignore', windowsHide: true })
    const cerrar = async () => void hijo.kill()
    try {
      const direccion = `http://127.0.0.1:${puerto}`
      for (let i = 0; i < 60; i++) {
        if (await fetch(`${direccion}/json/version`).then((r) => r.ok, () => false)) break
        await new Promise((r) => setTimeout(r, 250))
      }
      const b = await chromium.connectOverCDP(direccion)
      const page = await b.contexts()[0].newPage()
      await page.setViewportSize({ width: ANCHO, height: ALTO })
      await page.goto(url, { waitUntil: 'load', timeout: 30_000 })
      return { page, cerrar: async () => (await b.close().catch(() => {}), void hijo.kill()) }
    } catch (e) {
      await cerrar()
      throw e
    }
  }
}
