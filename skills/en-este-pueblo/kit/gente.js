// Quiénes viven en el pueblo: el elenco fijo (el narrador y sus vecinos) y los que llenan la plaza. El cuerpo, la cara y los
// movimientos los hace seres.js.
(function (root) {
  const K = root.K, { Ser, HACE, GESTOS, PEINADOS } = root.SERES

  // Un video puede cambiarlos o inventar otros en `elenco`.
  const ELENCO = {
    yo: { color: '#d79c6c', pelo: '#2b1d19', ropa: '#2fa79b', abajo: '#2f3c6b', extra: ['chullo', 'capucha'], gorra: '#e5484d', zapatos: '#fff6ea' },
    abuela: { color: '#e3b087', pelo: '#e9e6ee', peinado: 'mono', ropa: '#9b82d8', abajo: '#6b4a8c', falda: true, mujer: true, mayor: true, extra: ['chal', 'lentes', 'aretes'], chal: '#e5636e', zapatos: '#7a4a34', tam: 0.92 },
    vecina: { color: '#c98a5b', pelo: '#241a18', peinado: 'trenzas', ropa: '#ec8fa6', abajo: '#b8456f', falda: true, mujer: true, extra: ['delantal', 'aretes'], zapatos: '#6b3a4a' },
    amiga: { color: '#c98a5b', pelo: '#5a2f1c', peinado: 'coleta', ropa: '#f4c04e', abajo: '#3f6fb0', mujer: true, zapatos: '#fff6ea', extra: ['overol'], overol: '#3f6fb0', tam: 0.97 },
    alcalde: { color: '#f0c49c', pelo: '#5a4a44', ropa: '#2f3c78', abajo: '#2f3c78', ancho: 1.2, extra: ['copa', 'saco', 'banda', 'bigote'], zapatos: '#2b2024', tam: 1.05 },
    panadero: { color: '#e8b182', pelo: '#3a2a22', ropa: '#8fb4d9', abajo: '#5f6a80', ancho: 1.14, extra: ['chef', 'delantal', 'bigote'], zapatos: '#4a3a3a' },
    don: { color: '#9c623c', pelo: '#ece9ee', peinado: 'calvo', ropa: '#6fae62', abajo: '#7d4a27', mayor: true, extra: ['paja', 'bigote'], bigote: '#f4ece0', zapatos: '#5a3626' },
    profe: { color: '#9c623c', pelo: '#1f1716', peinado: 'rizado', ropa: '#f2dcc0', abajo: '#7a3b52', mujer: true, extra: ['lentes', 'bufanda'], bufanda: '#d9663f' },
    nina: { color: '#c98a5b', pelo: '#2b1d19', peinado: 'trenzas', ropa: '#f07f5a', abajo: '#fff1d6', falda: true, mujer: true, pecas: true, extra: ['lazo'], zapatos: '#e5484d', tam: 0.74 },
    nino: { color: '#d79c6c', pelo: '#3a2418', peinado: 'puntas', ropa: '#f4bd4a', rayas: '#fff1d6', abajo: '#3f6fb0', pecas: true, manga: 'corta', zapatos: '#e5484d', tam: 0.74 },
    rico: { color: '#f0c49c', pelo: '#c98f3a', ropa: '#7c3fa0', abajo: '#2a2530', ancho: 1.12, extra: ['copa', 'saco', 'bigote'], corbata: '#f7c13c', zapatos: '#2b2024' },
    policia: { color: '#c98a5b', pelo: '#241a18', ropa: '#33508c', abajo: '#1f2c54', extra: ['gorra', 'bigote'], gorra: '#1f2c54', zapatos: '#1d1a24' },
    extrano: { color: '#e6d3c4', pelo: '#15131a', peinado: 'raya', ropa: '#3b3654', abajo: '#26233a', extra: ['capa', 'bigote'], capa: '#93304a', zapatos: '#17151f', tam: 1.1 }
  }
  const ROPAS = ['#ee7f62', '#4fb3a6', '#f4bd4a', '#5a8fd6', '#ec9fb2', '#7fb96b', '#a894d6', '#fdeed3', '#dd4a45', '#ef9a4a'], ABAJOS = ['#3a5ba8', '#7d4a27', '#3b3548', '#6b4a7c', '#4d7a55', '#b8456f']

  /** Un vecino cualquiera, siempre el mismo para la misma semilla. */
  function vecino(semilla) {
    const r = K.rng('vecino' + semilla), mujer = r.chance(0.5), mayor = r.chance(0.2), ropa = r.pick(ROPAS), extra = [], sobre = r()
    if (sobre < 0.16) extra.push('delantal'); else if (sobre < 0.34) extra.push('overol'); else if (sobre < 0.52) extra.push('capucha'); else if (sobre < 0.62) extra.push('bufanda')
    if (r.chance(0.2)) extra.push('lentes'); if (r.chance(mujer ? 0.2 : 0.45)) extra.push(r.pick(['paja', 'gorra', 'chullo', 'gorro'])); else if (mujer && r.chance(0.3)) extra.push('lazo')
    if (mujer && r.chance(0.5)) extra.push('aretes'); if (!mujer && r.chance(0.35)) extra.push(r.pick(['bigote', 'barba']))
    return { color: r.pick(['#f0c49c', '#e3b087', '#c98a5b', '#c98a5b', '#9c623c', '#7a4a2e']), pelo: mayor ? '#e4e1e8' : r.pick(['#241a18', '#3a2a22', '#5a3320', '#1a1416', '#8a4a22']), peinado: r.pick(mujer ? ['largo', 'mono', 'coleta', 'trenzas', 'rizado'] : mayor ? ['calvo', 'raya'] : ['corto', 'raya', 'puntas', 'rizado', 'corto']), mayor, mujer, ropa, rayas: r.chance(0.3) ? r.pick(['#fff1d6', '#f4bd4a', '#2a8a8c'].filter((c) => c !== ropa)) : undefined, abajo: r.pick(ABAJOS), falda: mujer && r.chance(0.5), manga: r.chance(0.3) ? 'corta' : undefined, extra, gorra: r.pick(['#dd4a45', '#3a5ba8', '#4fb3a6', '#f4bd4a']), tam: r.range(0.9, 1.05), ancho: r.range(0.94, 1.14), zapatos: r.pick(['#7a4a34', '#fff6ea', '#2b2024', '#e5484d']) }
  }
  root.GENTE = { ELENCO, vecino, Muneco: Ser, HACE, GESTOS, PEINADOS }
})(window)
