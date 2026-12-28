/**
 * Cómo se llama en pantalla un hilo del piloto. Nace como `Piloto automático · <ángulo> · parte 2 · <tema o marca>` y, en
 * cuanto su video tiene nombre, el servidor le pone ese (`Sessions.nombrarDelPiloto`). Aquí se saca lo que importa de los
 * que aún no lo tienen: en la barra caben unas 30 letras, y todas empezaban igual.
 */
const DEL_PILOTO = /^Piloto(?: automático)? · /

/** Si el título es el de partida del piloto: aún sin el nombre de su video. */
export const tituloDelPiloto = (titulo: string) => DEL_PILOTO.test(titulo)

/** El título como se lee: sin el aviso del piloto y sin la descripción de la marca, que lleva su dirección entre paréntesis. */
export function nombreDeHilo(titulo: string): string {
  if (!tituloDelPiloto(titulo)) return titulo
  const [angulo, ...resto] = titulo.replace(DEL_PILOTO, '').split(' · ')
  const parte = resto.find((x) => /^parte \d+$/.test(x))
  const tema = resto.filter((x) => x !== parte && !/\([\w-]+(\.[\w-]+)+/.test(x)).join(' · ')
  return [tema || angulo, parte].filter(Boolean).join(', ')
}

/** El nombre de un video, de lo que apunta su `momentos.json`: su título, el de su portada o su gancho si es corto. */
export function nombreDeVideo(momentos: unknown): string | undefined {
  const m = (momentos ?? {}) as Record<string, unknown>
  for (const k of ['titulo', 'portada', 'gancho', 'tema']) {
    const crudo = typeof m[k] === 'string' ? (m[k] as string).replace(/[*|\s]+/g, ' ').trim() : ''
    if (!crudo || crudo.length > 90) continue
    // Los de la portada van en mayúsculas: en una lista se leen peor y no se distinguen.
    const minusculas = crudo === crudo.toLocaleUpperCase('es') ? crudo.toLocaleLowerCase('es') : crudo
    return minusculas.replace(/\p{L}/u, (l) => l.toLocaleUpperCase('es'))
  }
}
