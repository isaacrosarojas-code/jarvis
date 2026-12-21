/**
 * Las fechas que mueven al público de Perú y Latinoamérica, para que el piloto (`server/piloto.ts`) cuente cada video en
 * su momento: la cena de Navidad, los propósitos de Año Nuevo, la vuelta al colegio. Cada fecha se avisa desde unos días
 * antes (`antes`) hasta que pasa. Es un calendario fijo, sin internet: lo de cada día lo trae el estudio de la competencia.
 */

interface Fecha {
  nombre: string
  /** El día, del año que se pregunta. */
  dia: (anio: number) => Date
  /** Desde cuántos días antes se avisa. */
  antes: number
  /** Cuántos días después sigue valiendo (0: solo hasta el día). */
  despues?: number
  /** Lo que vive la gente esos días: de ahí salen las escenas. */
  idea: string
}

const fija = (mes: number, dia: number) => (anio: number) => new Date(anio, mes - 1, dia)
/** El n-ésimo `semana` (0 domingo … 6 sábado) del mes; n = -1, el último. */
const nesimo = (mes: number, semana: number, n: number) => (anio: number) => {
  if (n > 0) {
    const d = new Date(anio, mes - 1, 1)
    d.setDate(1 + ((semana - d.getDay() + 7) % 7) + (n - 1) * 7)
    return d
  }
  const d = new Date(anio, mes, 0)
  d.setDate(d.getDate() - ((d.getDay() - semana + 7) % 7))
  return d
}

const FECHAS: Fecha[] = [
  { nombre: 'Año Nuevo', dia: fija(1, 1), antes: 6, despues: 7, idea: 'los propósitos («este año sí empiezo»), el balance del año, la cena y las cábalas de medianoche' },
  { nombre: 'Reyes Magos', dia: fija(1, 6), antes: 4, idea: 'el regalo que llega tarde, la Bajada de Reyes y el último gasto de las fiestas' },
  { nombre: 'Campaña escolar', dia: fija(3, 1), antes: 21, despues: 14, idea: 'la lista de útiles, los uniformes, la plata que no alcanza y la mamá que busca un ingreso extra' },
  { nombre: 'San Valentín', dia: fija(2, 14), antes: 7, idea: 'el regalo de último minuto, la pareja y los amigos solteros' },
  { nombre: 'Día de la Mujer', dia: fija(3, 8), antes: 3, idea: 'las mujeres que emprenden y venden desde casa' },
  { nombre: 'Día de la Madre', dia: nesimo(5, 0, 2), antes: 10, idea: 'el regalo para mamá, la mamá emprendedora y el almuerzo familiar' },
  { nombre: 'Día del Padre', dia: nesimo(6, 0, 3), antes: 7, idea: 'el regalo para papá y el papá que no cree en vender por internet' },
  { nombre: 'Gratificación de julio', dia: fija(7, 15), antes: 5, idea: 'la plata extra del mes y en qué se va (o se invierte)' },
  { nombre: 'Fiestas Patrias', dia: fija(7, 28), antes: 10, despues: 1, idea: 'el feriado largo, el viaje, la parrillada y lo peruano' },
  { nombre: 'Halloween y Día de la Canción Criolla', dia: fija(10, 31), antes: 5, idea: 'los disfraces, los sustos y la jarana criolla' },
  { nombre: 'Black Friday', dia: nesimo(11, 5, 4), antes: 7, despues: 3, idea: 'las ofertas, el carrito lleno y la compra que se arrepiente' },
  { nombre: 'Gratificación de diciembre', dia: fija(12, 15), antes: 5, idea: 'la plata extra de fin de año y los regalos' },
  { nombre: 'Navidad', dia: fija(12, 25), antes: 21, idea: 'la cena familiar, el amigo secreto, el regalo de último minuto, el tío que pregunta «¿y tú a qué te dedicas?»' }
]

const DIA = 86_400_000
const soloDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** Las fechas que caen cerca de `hoy` (de su zona), la más próxima primero. */
export function temporadasDe(hoy: Date): { nombre: string; faltan: number; idea: string }[] {
  const h = soloDia(hoy)
  const halladas: { nombre: string; faltan: number; idea: string }[] = []
  for (const f of FECHAS) {
    for (const anio of [hoy.getFullYear() - 1, hoy.getFullYear(), hoy.getFullYear() + 1]) {
      const faltan = Math.round((soloDia(f.dia(anio)) - h) / DIA)
      if (faltan <= f.antes && faltan >= -(f.despues ?? 0)) halladas.push({ nombre: f.nombre, faltan, idea: f.idea })
    }
  }
  return halladas.sort((a, b) => Math.abs(a.faltan) - Math.abs(b.faltan))
}

/** Para el primer mensaje de cada video: la temporada de hoy, o nada. */
export function temporadaDeHoy(hoy: Date): string {
  const t = temporadasDe(hoy)
  if (!t.length) return ''
  const cuando = (n: number) => (n === 0 ? 'es hoy' : n === 1 ? 'es mañana' : n > 0 ? `faltan ${n} días` : n === -1 ? 'fue ayer' : `fue hace ${-n} días`)
  return [
    `Temporada (hoy es ${hoy.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })}):`,
    ...t.map((x) => `- ${x.nombre}: ${cuando(x.faltan)}. Lo que vive la gente: ${x.idea}.`),
    'Si la historia cabe, que pase en esa fecha (la escena, lo que dicen, el gancho): lo de la temporada se ve y se comparte más. Sin forzarla, y nunca con ofertas ni precios inventados.'
  ].join('\n')
}
