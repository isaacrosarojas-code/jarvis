import type { Page } from 'playwright-core'
import { navegador } from './ideas/navegador-investigacion.ts'

/**
 * Lee el chat de un directo de TikTok para el LIVE (`server/vivo.ts`): abre `tiktok.com/@cuenta/live` en el navegador de
 * investigación (sin sonido y sin hacer falta sesión: el chat de un directo es público) y cada dos segundos pasa lo que
 * hay en pantalla. Quien lo recibe descarta lo repetido. Comprobado el 10 de diciembre de 2026: cada mensaje es un
 * `[data-e2e="chat-message"]` con el nombre en `[data-e2e="message-owner-name"]` y el texto en el último bloque de su
 * segunda columna. Solo lee: no escribe en el chat ni toca la cuenta.
 */

const CADA = 2000
/** Vueltas seguidas sin página de directo tras las que se da por caído. */
const FALLOS = 15

/** Los mensajes a la vista. Va sin funciones con nombre: tsx les pone `__name`, que en la página no existe. */
const mensajes = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-e2e="chat-message"]')].map((m) => ({
      usuario: m.querySelector('[data-e2e="message-owner-name"]')?.textContent?.trim() ?? '',
      texto: (m.children[1]?.lastElementChild as HTMLElement | null)?.innerText?.trim() ?? ''
    }))
  )

export async function leerChatDeTikTok(app: string, cuenta: string, alLlegar: (usuario: string, texto: string) => void, alFallar: (por: string) => void): Promise<() => void> {
  const ctx = await navegador(app)
  const page = await ctx.newPage()
  await page.goto(`https://www.tiktok.com/@${encodeURIComponent(cuenta)}/live`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  let vivo = true
  let fallos = 0
  const vuelta = async () => {
    while (vivo) {
      await new Promise((r) => setTimeout(r, CADA))
      if (!vivo) break
      try {
        const hay = await page.locator('[data-e2e="live-chat-container"]').count()
        fallos = hay ? 0 : fallos + 1
        if (fallos >= FALLOS) {
          vivo = false
          alFallar(`@${cuenta} no está en directo ahora, o TikTok no enseña su chat. Empieza el directo y vuelve a encender.`)
          break
        }
        for (const m of await mensajes(page)) if (m.usuario && m.texto) alLlegar(m.usuario, m.texto)
      } catch (e) {
        if (page.isClosed()) {
          vivo = false
          alFallar('Se cerró la pestaña que leía el chat del directo.')
        } else if (++fallos >= FALLOS) {
          vivo = false
          alFallar(`No pude leer el chat: ${e instanceof Error ? e.message.split('\n')[0] : e}`)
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
