import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import { spawn } from 'node:child_process'
import { readFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * Control del escritorio de Windows: ver la pantalla, mover el raton, hacer
 * clic, arrastrar, desplazar, escribir y pulsar teclas. Usa un unico proceso
 * de PowerShell que vive mientras el bridge esta encendido, para que cada
 * accion tarde milisegundos y no segundos.
 */

const INIT = String.raw`
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Drawing;
using System.Drawing.Imaging;
using System.Windows.Forms;
public static class JPC {
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
  public static void Init() { SetProcessDPIAware(); }
  public static string Shot(string path, int maxW) {
    Rectangle b = Screen.PrimaryScreen.Bounds;
    using (Bitmap bmp = new Bitmap(b.Width, b.Height)) {
      using (Graphics g = Graphics.FromImage(bmp)) {
        g.CopyFromScreen(b.X, b.Y, 0, 0, bmp.Size);
        Point c = Cursor.Position;
        g.FillEllipse(Brushes.Red, c.X - 6, c.Y - 6, 12, 12);
      }
      double s = Math.Min(1.0, (double)maxW / b.Width);
      int w = (int)(b.Width * s), h = (int)(b.Height * s);
      using (Bitmap sm = new Bitmap(bmp, w, h)) {
        ImageCodecInfo jpg = null;
        foreach (ImageCodecInfo e in ImageCodecInfo.GetImageEncoders()) if (e.MimeType == "image/jpeg") jpg = e;
        EncoderParameters p = new EncoderParameters(1);
        p.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 70L);
        sm.Save(path, jpg, p);
      }
      return b.Width + "," + b.Height + "," + w + "," + h;
    }
  }
  static void Btn(string b, out uint d, out uint u) {
    d = 2; u = 4;
    if (b == "right") { d = 8; u = 16; }
    if (b == "middle") { d = 32; u = 64; }
  }
  public static void Click(int x, int y, string b, int n) {
    uint d, u; Btn(b, out d, out u);
    SetCursorPos(x, y); System.Threading.Thread.Sleep(40);
    for (int i = 0; i < n; i++) {
      mouse_event(d, 0, 0, 0, UIntPtr.Zero); mouse_event(u, 0, 0, 0, UIntPtr.Zero);
      System.Threading.Thread.Sleep(70);
    }
  }
  public static void Move(int x, int y) { SetCursorPos(x, y); }
  public static void Drag(int x1, int y1, int x2, int y2) {
    SetCursorPos(x1, y1); System.Threading.Thread.Sleep(60);
    mouse_event(2, 0, 0, 0, UIntPtr.Zero);
    for (int i = 1; i <= 20; i++) {
      SetCursorPos(x1 + (x2 - x1) * i / 20, y1 + (y2 - y1) * i / 20);
      System.Threading.Thread.Sleep(15);
    }
    mouse_event(4, 0, 0, 0, UIntPtr.Zero);
  }
  public static void Scroll(int x, int y, int clicks) {
    SetCursorPos(x, y); mouse_event(0x0800, 0, 0, clicks * 120, UIntPtr.Zero);
  }
  public static void Keys(byte[] vks) {
    foreach (byte k in vks) keybd_event(k, 0, Ext(k), UIntPtr.Zero);
    System.Threading.Thread.Sleep(30);
    for (int i = vks.Length - 1; i >= 0; i--) keybd_event(vks[i], 0, Ext(vks[i]) | 2, UIntPtr.Zero);
  }
  static uint Ext(byte k) { return (k >= 0x21 && k <= 0x2E) ? 1u : 0u; }
}
'@
[JPC]::Init()
`

const VK = {
  ctrl: 0x11, control: 0x11, shift: 0x10, alt: 0x12, win: 0x5b, windows: 0x5b,
  enter: 0x0d, return: 0x0d, tab: 0x09, esc: 0x1b, escape: 0x1b,
  backspace: 0x08, delete: 0x2e, supr: 0x2e, insert: 0x2d, space: 0x20,
  up: 0x26, down: 0x28, left: 0x25, right: 0x27, home: 0x24, end: 0x23,
  pageup: 0x21, pagedown: 0x22, printscreen: 0x2c, capslock: 0x14,
  volumeup: 0xaf, volumedown: 0xae, mute: 0xad, playpause: 0xb3,
  nexttrack: 0xb0, prevtrack: 0xb1,
}
function vk(name) {
  const n = name.trim().toLowerCase()
  if (VK[n] !== undefined) return VK[n]
  if (/^f([1-9]|1[0-2])$/.test(n)) return 0x6f + Number(n.slice(1))
  if (/^[a-z0-9]$/.test(n)) return n.toUpperCase().charCodeAt(0)
  throw new Error(`Tecla desconocida: ${name}`)
}

let ps = null
let buf = ''
let waiter = null
let queue = Promise.resolve()
let seq = 0

function host() {
  if (ps && ps.exitCode === null) return
  ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', '-'], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  })
  ps.stdout.setEncoding('utf8')
  ps.stderr.setEncoding('utf8')
  ps.stdout.on('data', (d) => {
    buf += d
    if (waiter) waiter()
  })
  ps.stderr.on('data', (d) => { buf += 'ERR: ' + d })
  ps.on('exit', () => { ps = null })
  queue = queue.then(() => exec(INIT))
}

function exec(script) {
  return new Promise((resolve) => {
    const tag = `<<JPC-END-${++seq}>>`
    const b64 = Buffer.from(script, 'utf8').toString('base64')
    buf = ''
    const timer = setTimeout(() => { waiter = null; resolve('ERR: tiempo agotado') }, 30000)
    waiter = () => {
      const i = buf.indexOf(tag)
      if (i === -1) return
      clearTimeout(timer)
      waiter = null
      const out = buf.slice(0, i).trim()
      buf = buf.slice(i + tag.length)
      resolve(out)
    }
    ps.stdin.write(
      `try { iex ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}'))) } catch { Write-Output ('ERR: ' + $_) }; Write-Output '${tag}'\n`,
    )
  })
}

function run(script) {
  host()
  const p = queue.then(() => exec(script))
  queue = p.catch(() => {})
  return p
}

let scale = null // escala de la ultima captura (captura / pantalla real)
const MAXW = 1366
const toReal = (v) => Math.round(v / (scale ?? 1))

/** Quien quiere ver lo que JARVIS ve (la interfaz: «Lo que veo»). Se pone en `desktopServer`. */
let alVer = null

async function shot() {
  const file = join(tmpdir(), `jarvis-shot-${Date.now()}.jpg`)
  const out = await run(`[JPC]::Shot('${file}', ${MAXW})`)
  const m = /(\d+),(\d+),(\d+),(\d+)/.exec(out)
  if (!m) throw new Error(out || 'no se pudo capturar la pantalla')
  scale = Number(m[3]) / Number(m[1])
  const data = (await readFile(file)).toString('base64')
  unlink(file).catch(() => {})
  return { data, w: Number(m[3]), h: Number(m[4]) }
}

async function result(note) {
  await new Promise((r) => setTimeout(r, 450))
  const s = await shot()
  try { alVer?.(s.data, note) } catch { /* la interfaz cerrada no frena las manos */ }
  return {
    content: [
      { type: 'text', text: `${note} Captura ${s.w}x${s.h} despues de la accion (punto rojo = raton). Usa coordenadas de esta imagen.` },
      { type: 'image', data: s.data, mimeType: 'image/jpeg' },
    ],
  }
}

const err = (e) => ({ content: [{ type: 'text', text: `Error: ${e.message ?? e}` }], isError: true })
const XY = { x: z.number().describe('X en la ultima captura'), y: z.number().describe('Y en la ultima captura') }

/** `verEnVivo(imagenBase64, queHizo)`: cada captura y cada acción, para enseñarlas en la interfaz mientras trabaja. */
export function desktopServer(verEnVivo = null) {
  alVer = verEnVivo
  return createSdkMcpServer({
    name: 'jarvis_pc',
    version: '1.0.0',
    tools: [
      tool('pc_screenshot',
        'Mira la pantalla de la laptop. Devuelve una captura; las coordenadas de los demas pc_* son las de esta imagen. Toma una antes de hacer clic.',
        {}, async () => {
          try { const s = await shot(); try { alVer?.(s.data, 'Mirando la pantalla.') } catch {} return { content: [{ type: 'text', text: `Pantalla ${s.w}x${s.h} (punto rojo = raton).` }, { type: 'image', data: s.data, mimeType: 'image/jpeg' }] } } catch (e) { return err(e) }
        }),
      tool('pc_click', 'Clic del raton en (x, y). button: left|right|middle. clicks: 2 para doble clic.',
        { ...XY, button: z.enum(['left', 'right', 'middle']).optional(), clicks: z.number().int().min(1).max(3).optional() },
        async ({ x, y, button = 'left', clicks = 1 }) => {
          try { if (scale === null) await shot(); await run(`[JPC]::Click(${toReal(x)}, ${toReal(y)}, '${button}', ${clicks})`); return await result(`Clic ${button} x${clicks} en (${x},${y}).`) } catch (e) { return err(e) }
        }),
      tool('pc_move', 'Mueve el raton a (x, y) sin hacer clic (por ejemplo para ver un menu al pasar).', XY,
        async ({ x, y }) => {
          try { if (scale === null) await shot(); await run(`[JPC]::Move(${toReal(x)}, ${toReal(y)})`); return await result('Raton movido.') } catch (e) { return err(e) }
        }),
      tool('pc_drag', 'Arrastra con el boton izquierdo desde (x1,y1) hasta (x2,y2): mover archivos, ajustar barras de tiempo, seleccionar.',
        { x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() },
        async ({ x1, y1, x2, y2 }) => {
          try { if (scale === null) await shot(); await run(`[JPC]::Drag(${toReal(x1)}, ${toReal(y1)}, ${toReal(x2)}, ${toReal(y2)})`); return await result('Arrastre hecho.') } catch (e) { return err(e) }
        }),
      tool('pc_scroll', 'Desplaza la rueda en (x, y). amount positivo = arriba, negativo = abajo (cada unidad es un paso de rueda).',
        { ...XY, amount: z.number().int() },
        async ({ x, y, amount }) => {
          try { if (scale === null) await shot(); await run(`[JPC]::Scroll(${toReal(x)}, ${toReal(y)}, ${amount})`); return await result('Desplazado.') } catch (e) { return err(e) }
        }),
      tool('pc_type', 'Escribe texto donde este el cursor (pega mediante el portapapeles, admite tildes y n).',
        { text: z.string() },
        async ({ text }) => {
          try {
            const b64 = Buffer.from(text, 'utf8').toString('base64')
            await run(`Set-Clipboard -Value ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}'))); Start-Sleep -Milliseconds 80; [JPC]::Keys([byte[]](0x11,0x56))`)
            return await result('Texto escrito.')
          } catch (e) { return err(e) }
        }),
      tool('pc_key', 'Pulsa una tecla o combinacion, p. ej. "enter", "ctrl+s", "alt+tab", "win+d", "ctrl+shift+esc", "volumeup", "f5".',
        { keys: z.string() },
        async ({ keys }) => {
          try {
            const codes = keys.split('+').map(vk)
            await run(`[JPC]::Keys([byte[]](${codes.join(',')}))`)
            return await result(`Teclas ${keys} pulsadas.`)
          } catch (e) { return err(e) }
        }),
    ],
  })
}

// Mismas manos y ojos para el Cerebro JARVIS (modo local), sin pasar por el SDK de Claude.
const BOTONES = new Set(['left', 'right', 'middle'])
export const pc = {
  shot,
  async click(x, y, button = 'left', clicks = 1) { if (!BOTONES.has(button)) button = 'left'; if (scale === null) await shot(); await run(`[JPC]::Click(${toReal(Number(x))}, ${toReal(Number(y))}, '${button}', ${Math.min(3, Math.max(1, Number(clicks) | 0))})`) },
  async move(x, y) { if (scale === null) await shot(); await run(`[JPC]::Move(${toReal(Number(x))}, ${toReal(Number(y))})`) },
  async drag(x1, y1, x2, y2) { if (scale === null) await shot(); await run(`[JPC]::Drag(${toReal(Number(x1))}, ${toReal(Number(y1))}, ${toReal(Number(x2))}, ${toReal(Number(y2))})`) },
  async scroll(x, y, amount) { if (scale === null) await shot(); await run(`[JPC]::Scroll(${toReal(Number(x))}, ${toReal(Number(y))}, ${Number(amount) | 0})`) },
  async type(text) { const b64 = Buffer.from(String(text), 'utf8').toString('base64'); await run(`Set-Clipboard -Value ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}'))); Start-Sleep -Milliseconds 80; [JPC]::Keys([byte[]](0x11,0x56))`) },
  async key(keys) { const codes = String(keys).split('+').map(vk); await run(`[JPC]::Keys([byte[]](${codes.join(',')}))`) },
}
