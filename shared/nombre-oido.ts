// Su nombre como lo escribe el oído (puro, sin navegador: lo usa web/asistente/lib/voice.ts y se prueba aquí).

/**
 * His name, and the only wake phrase.
 *
 * The optional prefix is genuinely optional: addressing him by name alone is
 * correct, and during an answer "Jarvis" on its own is the natural way to cut
 * in. The negative lookahead keeps possessives ("Jarvis's job") from waking him.
 *
 * The alternates are not padding. "Jarvis" is not in a general dictation
 * model's high-frequency vocabulary, and Chrome routinely returns Travis,
 * Jervis, Jarvys or Java's for a perfectly clear utterance — every one of which
 * used to be silently discarded, so the wake word "just didn't work" with no
 * indication why. Better a rare false wake than a name that does not answer.
 */
const NOMBRE_OIDO =
  /\b(?:hey|hi|ok|okay|yo|oye|oe|ey|ei|hei|jey|hola|ay|ah)?[\s,.!¡¿?]*(?:travis|java's|jarv|(?:j|y|ll|ch|sh|h|g|dy|zh)(?:a|e|ea|ia)(?:r|rr|l)(?:v|b)(?:i|y|ie)?(?:s|z|ss|ses)?)\b(?!'s)/i

/**
 * Lo que el oído escribe del nombre varía con el acento y el micrófono: «Jarvis», «Yervis», «Llarvis», «Charbis»,
 * «Yarbi», «Jalvis»… En español la J suena a Y o a Ch en muchos países, y la V y la B son el mismo sonido. Se compara sin
 * tildes («Yérvis»), con las mismas posiciones que el original (para cortar lo que va después del nombre).
 */
const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/**
 * Y cuando el oído lo escribe de una forma que no está arriba («Oye Yaris», «Garuis», «Yarbiz»), se compara por cómo
 * suena: la J, Y, LL, CH, G y H del inicio valen lo mismo, la B y la V también, y la Z y la S. Una palabra que suena a
 * «jarvis» con una letra de diferencia lo despierta; si va después de «oye», «hey», «hola»…, basta con dos.
 */
const LLAMADAS = new Set(['hey', 'hi', 'ok', 'okay', 'yo', 'oye', 'oe', 'ey', 'ei', 'hei', 'jey', 'hola', 'ay', 'ah', 'oiga', 'escucha'])
export function comoSuena(palabra: string): string {
  return sinTildes(palabra).toLowerCase().replace(/'s$/, '')
    .replace(/^(?:ll|ch|sh|dy|zh|y|g|h|x)/, 'j').replace(/b/g, 'v').replace(/z/g, 's')
    // La L antes de consonante suena a R («Galvis», «Jalvest»), y una T suelta al final se cae («Jarvist»).
    .replace(/l(?=[bcdfgkmnpqstvz])/g, 'r').replace(/(?<=s)t$/, '').replace(/(.)\1+/g, '$1')
}
function distancia(a: string, b: string): number {
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i]
    for (let j = 1; j <= b.length; j++) nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    fila = nueva
  }
  return fila[b.length]
}
/**
 * ¿Suena a su nombre? `objetivo`: cómo suena el nombre (comoSuena). Con «jarvis», las reglas de siempre; con otro nombre
 * («Luna», «Max»), la misma idea medida a su largo: en un nombre corto no se perdona casi nada, para que no se despierte
 * con cualquier palabra. `suelta`: la palabra es (casi) todo lo que se dijo, como al llamar a alguien: «¡Galvest!».
 */
function pareceSuNombre(palabra: string, trasLlamada: boolean, suelta = false, objetivo = 'jarvis'): boolean {
  if (/'s$/i.test(palabra)) return false
  const f = comoSuena(palabra)
  const largo = objetivo.length
  if (f.length < Math.max(2, largo - 2) || f.length > largo + 2) return false
  const d = distancia(f, objetivo)
  if (objetivo === 'jarvis') {
    if (trasLlamada) return d <= 2
    return f[0] === 'j' && f.length >= 5 && d <= (suelta ? 2 : 1)
  }
  const margen = largo <= 3 ? 0 : largo <= 5 ? 1 : 2
  if (trasLlamada) return d <= margen
  return f[0] === objetivo[0] && d <= (suelta ? margen : Math.max(0, margen - 1))
}
/** Dónde está su nombre (con el «oye» de antes, si lo hay), como lo devolvería un `exec`. `nombre`: el que le puso el
 * usuario (de fábrica «JARVIS»). */
export function buscarNombre(texto: string, nombre = 'jarvis'): RegExpExecArray | null {
  const t = sinTildes(texto.normalize('NFC'))
  const objetivo = comoSuena(String(nombre || 'jarvis').trim().split(/\s+/)[0] || 'jarvis')
  if (objetivo === 'jarvis') {
    const exacto = NOMBRE_OIDO.exec(t)
    if (exacto) return exacto
  }
  const palabras = [...t.matchAll(/[\p{L}']+/gu)]
  for (let k = 0; k < palabras.length; k++) {
    const antes = k > 0 ? palabras[k - 1] : null
    const llamada = !!antes && LLAMADAS.has(antes[0].toLowerCase()) && /^[\s,.!¡¿?]*$/.test(t.slice(antes.index! + antes[0].length, palabras[k].index))
    const suelta = k === 0 && palabras.length <= 3
    if (!pareceSuNombre(palabras[k][0], llamada, suelta, objetivo)) continue
    const inicio = llamada ? antes!.index! : palabras[k].index!
    const m = [t.slice(inicio, palabras[k].index! + palabras[k][0].length)] as unknown as RegExpExecArray
    m.index = inicio
    m.input = t
    return m
  }
  return null
}
