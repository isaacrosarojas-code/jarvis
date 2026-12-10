import type { Page } from 'playwright-core'
import { navegador } from './ideas/navegador-investigacion.ts'
import type { LectorVivo } from './vivo.ts'

/**
 * Mira el directo de una cuenta de TikTok para el LIVE (`server/vivo.ts`): abre `tiktok.com/@cuenta/live` en el navegador
 * de investigación (sin sonido y sin hacer falta sesión: un directo es público) y cada dos segundos avisa de lo que hay
 * en su chat: los comentarios, quién entra y si el directo está al aire. Quien lo recibe descarta lo repetido.
 * Comprobado el 10 de diciembre de 2026: el chat es `[data-e2e="live-chat-container"]`; cada mensaje, un
 * `[data-e2e="chat-message"]` con el nombre en `[data-e2e="message-owner-name"]` y el texto en el último bloque de su
 * segunda columna; quien entra, un `[data-e2e="enter-message"]` («Ana se ha unido»). Solo lee: no escribe en el chat
 * ni toca la cuenta. Mientras la cuenta no transmite, vuelve a cargar la página cada rato: se enciende antes de salir
 * al aire.
 */

const CADA = 2000
/** Vueltas sin chat tras las que recarga la página, por si el directo ya empezó. */
const RECARGA = 10
const UNIDO = /\s*(se ha unido|se unió|joined|entrou|a rejoint).*$/i

/** Lo que hay a la vista. Va sin funciones con nombre: tsx les pone `__name`, que en la página no existe. */
const leer = (page: Page) =>
  page.evaluate(() => ({
    hay: !!document.querySelector('[data-e2e="live-chat-container"]'),
    mensajes: [...document.querySelectorAll('[data-e2e="chat-message"]')].map((m) => ({
      usuario: m.querySelector('[data-e2e="message-owner-name"]')?.textContent?.trim() ?? '',
      texto: (m.children[1]?.lastElementChild as HTMLElement | null)?.innerText?.trim() ?? ''
    })),
    entran: [...document.querySelectorAll('[data-e2e="enter-message"]')].map((m) => (m as HTMLElement).innerText?.trim() ?? '')
  }))

export async function leerChatDeTikTok(app: string, cuenta: string, al: LectorVivo): Promise<() => void> {
  const ctx = await navegador(app)
  const page = await ctx.newPage()
  const url = `https://www.tiktok.com/@${encodeURIComponent(cuenta)}/live`
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  let vivo = true
  let sinChat = 0
  const vuelta = async () => {
    while (vivo) {
      await new Promise((r) => setTimeout(r, CADA))
      if (!vivo) break
      try {
        const visto = await leer(page)
        al.alAire(visto.hay)
        if (!visto.hay) {
          if (++sinChat % RECARGA === 0) await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {})
          continue
        }
        sinChat = 0
        for (const m of visto.mensajes) if (m.usuario && m.texto) al.comentario(m.usuario, m.texto)
        for (const e of visto.entran) if (UNIDO.test(e)) al.entra(e.replace(UNIDO, ''))
      } catch (e) {
        if (page.isClosed()) {
          vivo = false
          al.falla('Se cerró la pestaña que miraba tu directo. Apaga y vuelve a encender.')
        }
      }
    }
    await page.close().catch(() => {})
  }
  void vuelta()
  return () => {
    vivo = false
  }
}
