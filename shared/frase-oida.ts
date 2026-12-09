// Lo que el oído decide con las palabras (puro, sin navegador: lo usa web/asistente/lib/voice.ts y se prueba aquí):
// si la frase ya terminó o falta un pedazo, y si lo que se oyó es JARVIS escuchándose a sí mismo por el parlante.

/**
 * Palabras con las que una frase no termina: conjunciones, preposiciones, artículos y posesivos. Son clases cerradas,
 * así que la lista está completa. Sin pronombres ni «más» o «está», que sí cierran frases («hazlo tú», «ahí está»).
 */
const SIGUE = new Set(
  ('y e o u ni pero sino porque que si cuando como donde mientras aunque ' +
    'a al ante bajo con contra de del desde durante en entre hacia hasta para por según sin sobre tras ' +
    'el la los las un una unos unas mi mis tu tus su sus muy es son era ' +
    'and or but so because since if when while that which who whose to of in on at by for with from about into onto ' +
    'over under between through the an my your his her its our their is are was were be been do does did have has had ' +
    'can could would should will shall might must like than then as very really just some any all both either neither').split(' '),
)

/** Palabras tan comunes que no prueban nada: que una frase las comparta con lo que él dijo no la vuelve eco. */
const VACIAS = new Set(
  ('a an the and or but so of to in on at by for with from is are was were be it its this that these those i you he ' +
    'she we they me him her them my your our their what which who how why when where do does did can could would ' +
    'should will not no yes if then than as about now here there just very really got get have has had say said ' +
    'tell okay ok well right one two three first second third ' +
    'al algo bien bueno claro como con cual cuando de del dime donde el ella ellos en entonces era es esa ese eso ' +
    'esta este esto estoy fue gracias ha hay la las le les lo los mas me mi mis muy nos o oye para pero por pues que ' +
    'se si sin sobre son su sus te ti tu tus un una uno unos unas vale y ya yo ahora aqui alli eh mm').split(' '),
)

/** Minúsculas, sin tildes ni signos: «¿Qué más?» → «que mas». La ñ queda n, igual en lo oído y en lo dicho. */
export const normalizarOido = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim()

/**
 * Cuánto esperar antes de mandar lo oído: 'ya' (la frase está completa), 'breve' (completa, por si toma aire para una
 * cláusula más) o 'sigue' (claramente le falta algo). `corta` reconoce las órdenes que valen solas («para», su nombre).
 *
 * El transcriptor pone punto al final de cada pedazo aunque la frase siga («ábreme el.»), así que antes que el punto
 * cuenta la última palabra. La pregunta o la exclamación cerradas sí son el final.
 */
export function cuantoEsperar(texto: string, corta: (t: string) => boolean): 'ya' | 'breve' | 'sigue' {
  const t = texto.trim()
  const palabras = t.split(/\s+/).filter(Boolean)
  if (!palabras.length) return 'sigue'
  if (/[?!]$/.test(t)) return 'ya'
  // «Para», «detente»: cortan aunque «para» también sea preposición.
  if (palabras.length <= 2 && corta(t)) return 'breve'
  // Con tildes: «tu casa» sigue, «hazlo tú» terminó.
  if (SIGUE.has(palabras[palabras.length - 1].toLowerCase().replace(/[^\p{L}']/gu, ''))) return 'sigue'
  if (/(\.\.\.|…|[,;:–—-])$/.test(t)) return 'sigue'
  if (t.endsWith('.')) return 'ya'
  if (palabras.length <= 2 && !corta(t)) return 'sigue'
  return 'breve'
}

/**
 * ¿Es el micrófono oyendo los parlantes? Se compara por palabras y no por letras: el transcriptor deforma su propia voz,
 * pero las palabras sobreviven. Solo cuentan las que dicen algo; las comunes («de», «la», «que») están en casi todo.
 */
export function esEco(oido: string, dicho: string, corta: (t: string) => boolean): boolean {
  if (!dicho) return false
  if (corta(oido)) return false
  const todas = normalizarOido(oido).split(' ').filter(Boolean)
  if (!todas.length) return true
  const suyas = new Set(normalizarOido(dicho).split(' '))
  const propias = todas.filter((w) => !VACIAS.has(w))
  // Sin nada distintivo no hay prueba: se exige que coincida todo, porque perder una pregunta real cuesta más que dejar
  // pasar un eco.
  if (propias.length < 2) return todas.length >= 2 && todas.every((w) => suyas.has(w))
  let iguales = 0
  for (const w of propias) if (suyas.has(w)) iguales++
  return iguales / propias.length >= 0.6
}
