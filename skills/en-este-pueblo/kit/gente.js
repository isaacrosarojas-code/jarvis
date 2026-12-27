// Quiénes viven en el pueblo: el elenco fijo (el narrador y sus vecinos) y los que llenan la plaza. Son animales con ropa, o
// personas si el video lo pide (`"gente": "personas"`): el cuerpo, la cara y los movimientos los hace seres.js.
(function (root) {
  const K = root.K, { Ser, HACE, GESTOS, ESPECIES } = root.SERES

  // `es`: qué animal. Un video puede cambiarlos o inventar otros en `elenco`.
  const ELENCO = {
    yo: { es: 'capibara', ropa: '#fff1d6', rayas: '#e8743b', abajo: '#2a8a8c', extra: ['overol', 'naranja'], zapatos: '#7a4a34', tam: 0.94, persona: { color: '#d79c6c', pelo: '#33241d' } },
    abuela: { es: 'oveja', ropa: '#9b82d8', abajo: '#5d3f73', falda: true, mujer: true, extra: ['chal', 'lentes'], zapatos: '#7a4a34', tam: 0.92, persona: { color: '#e3b087', pelo: '#e9e6ee', peinado: 'mono' } },
    vecina: { es: 'gato', ropa: '#ec8fa6', abajo: '#b8456f', falda: true, mujer: true, extra: ['delantal'], zapatos: '#6b3a4a', persona: { color: '#c98a5b', pelo: '#241a18', peinado: 'mono' } },
    amiga: { es: 'zorro', ropa: '#f4c04e', abajo: '#3f6fb0', mujer: true, zapatos: '#fff6ea', tam: 0.94, persona: { color: '#c98a5b', pelo: '#4a2a1a', peinado: 'largo' } },
    alcalde: { es: 'oso', ropa: '#2f3c78', abajo: '#2f3c78', ancho: 1.16, extra: ['copa', 'banda', 'bigote'], zapatos: '#2b2024', tam: 1.06, persona: { color: '#f0c49c', pelo: '#5a4a44' } },
    panadero: { es: 'cerdo', ropa: '#8fb4d9', abajo: '#7f8aa0', ancho: 1.12, extra: ['chef', 'delantal'], zapatos: '#4a3a3a', persona: { color: '#e8b182', pelo: '#3a2a22' } },
    don: { es: 'perro', ropa: '#6fae62', abajo: '#7d4a27', extra: ['paja', 'bigote'], bigote: '#f4ece0', zapatos: '#5a3626', persona: { color: '#9c623c', pelo: '#d8d5dc' } },
    profe: { es: 'gato', color: '#8d8794', claro: '#f1edf2', oscuro: '#4c4753', ropa: '#4fb3a6', abajo: '#2a2530', mujer: true, extra: ['lentes'], persona: { color: '#9c623c', pelo: '#1f1716', peinado: 'corto' } },
    nina: { es: 'conejo', ropa: '#f07f5a', abajo: '#fff1d6', falda: true, mujer: true, extra: ['lazo'], zapatos: '#e5484d', tam: 0.74, persona: { color: '#c98a5b', pelo: '#2b1d19', peinado: 'largo' } },
    rico: { es: 'cerdo', color: '#e9b1a2', ropa: '#f4bd4a', abajo: '#2a2530', ancho: 1.1, extra: ['copa', 'bigote'], zapatos: '#2b2024', persona: { color: '#f0c49c', pelo: '#c98f3a' } },
    policia: { es: 'perro', color: '#b98a5e', ropa: '#33508c', abajo: '#1f2c54', extra: ['gorra', 'bigote'], gorra: '#1f2c54', zapatos: '#1d1a24', persona: { color: '#c98a5b', pelo: '#241a18' } },
    extrano: { es: 'zorro', color: '#4a4658', claro: '#a7a2b8', oscuro: '#1d1a26', ropa: '#3b3654', abajo: '#26233a', extra: ['chal'], chal: '#93304a', zapatos: '#17151f', tam: 1.1, persona: { color: '#f0c49c', pelo: '#111111' } }
  }
  const ROPAS = ['#ee7f62', '#4fb3a6', '#f4bd4a', '#5a8fd6', '#ec9fb2', '#7fb96b', '#a894d6', '#fdeed3', '#dd4a45', '#ef9a4a'], ABAJOS = ['#3a5ba8', '#7d4a27', '#3b3548', '#6b4a7c', '#4d7a55', '#b8456f']
  const COLORES = { oso: ['#8a5a3a', '#c99a68', '#f4ece2'], conejo: ['#fbeee6', '#c9b09a', '#a5a0ad'], cerdo: ['#f3a9a4'], zorro: ['#e8763a'], gato: ['#f0b35c', '#8d8794', '#f6efe6'], perro: ['#e9c9a0', '#b98a5e'], oveja: ['#f3e2cf'], llama: ['#f7ead6', '#d8b48c'], capibara: ['#a8703f'] }

  /** Un vecino cualquiera, siempre el mismo para la misma semilla. */
  function vecino(semilla) {
    const r = K.rng('vecino' + semilla), mujer = r.chance(0.5), es = r.pick(['oso', 'conejo', 'cerdo', 'zorro', 'gato', 'perro', 'oveja', 'llama', 'gato', 'conejo']), extra = []
    if (r.chance(0.2)) extra.push('lentes'); if (r.chance(0.18)) extra.push('delantal'); if (!mujer && es !== 'llama' && r.chance(0.3)) extra.push(r.pick(['paja', 'gorra', 'chullo'])); if (mujer && r.chance(0.3)) extra.push(es === 'llama' || es === 'oveja' ? 'chal' : 'lazo')
    const ropa = r.pick(ROPAS)
    return { es, color: r.pick(COLORES[es]), ropa, rayas: r.chance(0.35) ? r.pick(['#fff1d6', '#f4bd4a', '#2a8a8c'].filter((c) => c !== ropa)) : undefined, abajo: r.pick(ABAJOS), falda: mujer && r.chance(0.6), mujer, extra, gorra: r.pick(['#dd4a45', '#3a5ba8', '#4fb3a6']), tam: r.range(0.88, 1.03), ancho: r.range(0.95, 1.12), zapatos: r.pick(['#7a4a34', '#fff6ea', '#2b2024']), persona: { color: r.pick(['#f0c49c', '#e3b087', '#c98a5b', '#c98a5b', '#9c623c']), pelo: r.pick(['#241a18', '#3a2a22', '#5a3320', '#d8d5dc']), peinado: mujer ? r.pick(['largo', 'mono']) : 'corto' } }
  }
  /** La figura de alguien del elenco. `personas`: la misma ropa y el mismo papel, con cuerpo de persona. */
  function Muneco(d, personas) {
    const { persona, ...x } = d
    if (personas) Object.assign(x, { es: 'persona', color: '#d79c6c', claro: undefined, oscuro: undefined }, persona, { extra: (x.extra || []).filter((e) => e !== 'naranja') })
    return Ser(x)
  }
  root.GENTE = { ELENCO, vecino, Muneco, HACE, GESTOS, ESPECIES }
})(window)
