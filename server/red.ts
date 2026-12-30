import { lookup } from 'node:dns/promises'

/** Dos sitios distintos: si uno solo no contesta, el problema es suyo. */
const SITIOS = ['api.anthropic.com', 'www.tiktok.com']

/** Si hay internet. Detrás de un proxy los nombres los resuelve él: ahí se da por hecho. */
export async function hayRed(busca: (sitio: string) => Promise<unknown> = lookup, env = process.env): Promise<boolean> {
  if (env.HTTPS_PROXY || env.https_proxy) return true
  const espera = new Promise<never>((_, no) => setTimeout(no, 8000, new Error('tarda')).unref())
  return Promise.any(SITIOS.map((s) => Promise.race([busca(s), espera]))).then(
    () => true,
    () => false
  )
}
