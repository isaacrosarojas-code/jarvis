// La gente del pueblo: muñecos cabezones de juguete, con cara dibujada que cambia de gesto y mueve la boca al hablar.
// Todo es función del tiempo (nada de Math.random ni relojes): el mismo segundo da siempre el mismo cuadro.
(function (root) {
  const THREE = root.THREE, K = root.K
  const { C, PIEL, Obra } = root.TALLER

  // Los de siempre: el narrador y sus vecinos. Un video puede cambiarlos o inventar otros en `elenco`.
  const ELENCO = {
    yo: { piel: '#d79c6c', pelo: 'revuelto', colorPelo: '#33241d', ropa: '#e5484d', abajo: '#33508c', extra: ['mochila'], tam: 0.92 },
    abuela: { piel: 'trigo', pelo: 'mono', colorPelo: '#e9e6ee', ropa: '#9b82d8', abajo: '#6b4a7c', falda: true, extra: ['lentes', 'chal'], tam: 0.9, mujer: true },
    vecina: { piel: 'canela', pelo: 'trenzas', colorPelo: '#241a18', ropa: '#f08fb4', abajo: '#c2437a', falda: true, extra: ['delantal'], mujer: true },
    amiga: { piel: 'trigo', pelo: 'largo', colorPelo: '#5a3320', ropa: '#f9c23c', abajo: '#3f7fe0', tam: 0.92, mujer: true },
    alcalde: { piel: 'clara', pelo: 'calvo', colorPelo: '#6d5c52', ropa: '#2a3560', abajo: '#2a3560', extra: ['bigote', 'corbata', 'sombrero'], ancho: 1.18 },
    panadero: { piel: 'trigo', pelo: 'corto', colorPelo: '#3a2a22', ropa: '#fffaf0', abajo: '#8d8f9c', extra: ['gorro', 'bigote'], ancho: 1.15 },
    don: { piel: 'morena', pelo: 'corto', colorPelo: '#d8d5dc', ropa: '#58b368', abajo: '#7d4a27', extra: ['paja', 'bigote'] },
    profe: { piel: 'morena', pelo: 'rizos', colorPelo: '#1f1716', ropa: '#2fb3a8', abajo: '#2a2530', extra: ['lentes'], mujer: true },
    nina: { piel: 'canela', pelo: 'colitas', colorPelo: '#2b1d19', ropa: '#f4765f', abajo: '#fff3da', falda: true, tam: 0.72, mujer: true },
    rico: { piel: 'clara', pelo: 'peinado', colorPelo: '#c98f3a', ropa: '#ffc933', abajo: '#2a2530', extra: ['negros', 'cadena'] },
    policia: { piel: 'canela', pelo: 'corto', colorPelo: '#241a18', ropa: '#33508c', abajo: '#1f2c54', extra: ['kepi', 'bigote'] },
    extrano: { piel: 'clara', pelo: 'calvo', colorPelo: '#111111', ropa: '#2a2530', abajo: '#1d1a24', extra: ['capucha'], tam: 1.12 }
  }
  const PELOS = ['corto', 'largo', 'trenzas', 'mono', 'rizos', 'colitas', 'revuelto', 'peinado']
  const ROPAS = ['#f4765f', '#2fb3a8', '#f9c23c', '#3f7fe0', '#f08fb4', '#58b368', '#9b82d8', '#fff3da', '#e5484d', '#ef9a4a']
  const ABAJOS = ['#33508c', '#7d4a27', '#2a2530', '#6b4a7c', '#4d7a55', '#c2437a']

  /** Un vecino cualquiera, siempre el mismo para la misma semilla. */
  function vecino(semilla) {
    const r = K.rng('vecino' + semilla), mujer = r.chance(0.5)
    const pelo = mujer ? r.pick(['largo', 'trenzas', 'mono', 'rizos', 'colitas']) : r.pick(['corto', 'revuelto', 'peinado', 'calvo', 'rizos'])
    const extra = []
    if (r.chance(0.2)) extra.push('lentes')
    if (!mujer && r.chance(0.35)) extra.push('bigote')
    if (r.chance(0.18)) extra.push('delantal')
    if (r.chance(0.2)) extra.push(mujer ? 'chal' : r.pick(['paja', 'gorra']))
    return { piel: r.pick(['clara', 'trigo', 'canela', 'canela', 'morena']), pelo, colorPelo: r.pick(['#241a18', '#3a2a22', '#5a3320', '#1f1716', '#d8d5dc']), ropa: r.pick(ROPAS), abajo: r.pick(ABAJOS), falda: mujer && r.chance(0.6), mujer, extra, tam: r.range(0.88, 1.04), ancho: r.range(0.94, 1.14) }
  }

  // ------------------------------------------------------------------------------------------------ la cara
  const W = 300, H = 260
  function pintarCara(x, gesto, boca, q) {
    const cx = W / 2, sep = 66, oy = 112
    const linea = q.cejas || '#33241d'
    x.lineCap = 'round'; x.lineJoin = 'round'
    // Chapas.
    x.fillStyle = 'rgba(240,96,96,.30)'
    for (const s of [-1, 1]) { x.beginPath(); x.ellipse(cx + s * 98, 166, 22, 15, 0, 0, 7); x.fill() }
    // Ojos.
    const cerrado = gesto === 'dormido' || gesto === 'rie' || boca === 'pestaneo'
    for (const s of [-1, 1]) {
      const ex = cx + s * sep
      if (cerrado || (gesto === 'llora' && boca !== 'grito')) {
        x.strokeStyle = '#2a2530'; x.lineWidth = 11; x.beginPath()
        if (gesto === 'rie') x.arc(ex, oy + 14, 22, Math.PI * 1.12, Math.PI * 1.88)
        else x.arc(ex, oy - 8, 22, Math.PI * 0.14, Math.PI * 0.86)
        x.stroke(); continue
      }
      const grande = gesto === 'sorpresa' || gesto === 'miedo'
      const rx = grande ? 29 : 23, ry = grande ? 36 : 31
      x.fillStyle = '#ffffff'; x.beginPath(); x.ellipse(ex, oy, rx, ry, 0, 0, 7); x.fill()
      const mx = (q.mira || 0) * 7, pr = gesto === 'miedo' ? 10 : 17
      x.fillStyle = '#2a2530'; x.beginPath(); x.ellipse(ex + mx, oy + 3, pr, pr * 1.28, 0, 0, 7); x.fill()
      x.fillStyle = '#ffffff'; x.beginPath(); x.ellipse(ex + mx + pr * 0.35, oy - 6, pr * 0.36, pr * 0.42, 0, 0, 7); x.fill()
      if (gesto === 'enojado' || gesto === 'pillo' || gesto === 'serio') {
        // El párpado baja: con la piel, que se recorta del ojo.
        x.save(); x.globalCompositeOperation = 'source-atop'; x.fillStyle = q.piel
        x.beginPath()
        const alto = gesto === 'enojado' ? 20 : gesto === 'pillo' ? 17 : 11
        x.moveTo(ex - 40, oy - ry - 8); x.lineTo(ex + 40, oy - ry - 8)
        const dentro = gesto === 'enojado' ? 14 : 0
        x.lineTo(ex + 40, oy - ry + alto + (s < 0 ? dentro : -4)); x.lineTo(ex - 40, oy - ry + alto + (s > 0 ? dentro : -4)); x.fill(); x.restore()
      }
      if (q.mujer) {
        x.strokeStyle = '#2a2530'; x.lineWidth = 7
        x.beginPath(); x.moveTo(ex + s * (rx - 5), oy - ry * 0.62); x.lineTo(ex + s * (rx + 9), oy - ry * 0.9); x.stroke()
      }
    }
    // Cejas: lo que más cambia el gesto.
    const cejas = { normal: [0, 0], feliz: [-6, -2], rie: [-6, -4], triste: [-4, -15], llora: [-4, -17], enojado: [13, 17], sorpresa: [-17, 0], miedo: [-12, -14], pillo: [2, 8], serio: [6, 4], dormido: [4, 0] }[gesto] || [0, 0]
    x.strokeStyle = linea; x.lineWidth = 12
    for (const s of [-1, 1]) {
      const ex = cx + s * sep, sube = gesto === 'pillo' && s > 0 ? -16 : 0
      x.beginPath(); x.moveTo(ex - s * 25, 62 + cejas[0] + cejas[1] + sube); x.lineTo(ex + s * 24, 62 + cejas[0] - cejas[1] * 0.55 + sube); x.stroke()
    }
    // Boca.
    const by = 196
    const abierta = (w, h, dientes = true) => {
      x.fillStyle = '#6d1f2c'; x.beginPath(); x.ellipse(cx, by, w, h, 0, 0, 7); x.fill()
      x.save(); x.clip()
      x.fillStyle = '#f2808a'; x.beginPath(); x.ellipse(cx, by + h * 0.75, w * 0.7, h * 0.55, 0, 0, 7); x.fill()
      if (dientes) { x.fillStyle = '#ffffff'; x.fillRect(cx - w, by - h, w * 2, Math.max(6, h * 0.42)) }
      x.restore()
    }
    const curva = (w, h) => { x.strokeStyle = '#2a2530'; x.lineWidth = 10; x.beginPath(); x.moveTo(cx - w, by - h * 0.4); x.quadraticCurveTo(cx, by + h, cx + w, by - h * 0.4); x.stroke() }
    if (boca === 'a') abierta(27, 23)
    else if (boca === 'e') abierta(34, 14)
    else if (boca === 'o') abierta(16, 19, false)
    else if (boca === 'grito') abierta(40, 34)
    else if (gesto === 'rie') { x.save(); x.beginPath(); x.rect(0, by - 12, W, 80); x.clip(); x.translate(0, -12); abierta(42, 40); x.restore() }
    else if (gesto === 'feliz') { x.save(); x.beginPath(); x.rect(0, by - 8, W, 70); x.clip(); x.translate(0, -8); abierta(32, 26); x.restore() }
    else if (gesto === 'sorpresa') abierta(15, 20, false)
    else if (gesto === 'miedo') { x.strokeStyle = '#2a2530'; x.lineWidth = 9; x.beginPath(); for (let i = 0; i <= 6; i++) x.lineTo(cx - 30 + i * 10, by + (i % 2 ? 6 : -4)); x.stroke() }
    else if (gesto === 'triste' || gesto === 'llora') curva(26, -22)
    else if (gesto === 'enojado') curva(27, -14)
    else if (gesto === 'pillo') { x.strokeStyle = '#2a2530'; x.lineWidth = 10; x.beginPath(); x.moveTo(cx - 22, by + 2); x.quadraticCurveTo(cx + 12, by + 10, cx + 32, by - 14); x.stroke() }
    else if (gesto === 'dormido') { x.fillStyle = '#6d1f2c'; x.beginPath(); x.ellipse(cx, by, 9, 11, 0, 0, 7); x.fill() }
    else if (gesto === 'serio') { x.strokeStyle = '#2a2530'; x.lineWidth = 10; x.beginPath(); x.moveTo(cx - 20, by); x.lineTo(cx + 20, by); x.stroke() }
    else curva(24, 15)
    if (gesto === 'llora') {
      x.fillStyle = '#58c1ee'
      for (const s of [-1, 1]) { x.beginPath(); x.moveTo(cx + s * sep, oy + 18); x.quadraticCurveTo(cx + s * sep + 15, oy + 52, cx + s * sep, oy + 58); x.quadraticCurveTo(cx + s * sep - 15, oy + 52, cx + s * sep, oy + 18); x.fill() }
    }
  }

  // La cara va sobre una lámina apenas curva: así sigue el frente redondeado de la cabeza.
  function laminaCara(w, h) {
    const g = new THREE.PlaneGeometry(w, h, 10, 1), p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setZ(i, -Math.pow(Math.abs(p.getX(i)) / (w / 2), 4) * 0.045)
    g.computeVertexNormals()
    return g
  }

  // ------------------------------------------------------------------------------------------------ el cuerpo
  function Muneco(d) {
    const raiz = new THREE.Group(), cuerpo = new THREE.Group(), torso = new THREE.Group(), cabeza = new THREE.Group()
    raiz.add(cuerpo); cuerpo.add(torso)
    const piel = PIEL[d.piel] || d.piel || PIEL.trigo, an = d.ancho || 1, ex = new Set(d.extra || [])
    const abajo = d.falda ? piel : d.abajo
    // Piernas, con su zapato: giran en la cadera.
    const piernas = [-1, 1].map((s) => {
      const g = new THREE.Group(); g.position.set(s * 0.155 * an, 0.52, 0)
      g.add(Obra().caja(0.25 * an, 0.46, 0.27, abajo, [0, -0.22, 0], { r: 0.07, ao: 0.25 }).caja(0.27 * an, 0.13, 0.36, d.zapatos || '#3a2a26', [0, -0.455, 0.035], { r: 0.055 }).malla())
      cuerpo.add(g); return g
    })
    // Torso.
    const t = Obra().caja(0.64 * an, 0.58, 0.4, d.ropa, [0, 0.79, 0], { r: 0.12, seg: 2, ao: 0.22 })
    if (d.falda) t.cilindro(0.27 * an, 0.44 * an, 0.36, d.abajo, [0, 0.5, 0], { ao: 0.3, lados: 20 })
    else t.caja(0.6 * an, 0.14, 0.38, d.abajo, [0, 0.53, 0], { r: 0.05 })
    if (ex.has('corbata')) t.caja(0.11, 0.34, 0.05, C.rojo, [0, 0.82, 0.205], { r: 0.02 }).caja(0.26, 0.09, 0.06, C.blanco, [0, 1.03, 0.19], { r: 0.02 })
    if (ex.has('delantal')) t.caja(0.46 * an, 0.62, 0.06, C.blanco, [0, 0.68, 0.2], { r: 0.03 }).caja(0.2, 0.14, 0.07, '#f3e2c0', [0, 0.62, 0.225], { r: 0.02 })
    if (ex.has('chal')) t.caja(0.74 * an, 0.24, 0.5, d.chal || '#f4765f', [0, 1.0, 0], { r: 0.1, seg: 2 }).cono(0.2, 0.36, d.chal || '#f4765f', [0, 0.78, 0.2], { rot: [Math.PI, 0, 0], lados: 4 })
    if (ex.has('mochila')) t.caja(0.5, 0.5, 0.22, d.mochila || '#f9c23c', [0, 0.82, -0.3], { r: 0.09, seg: 2 }).caja(0.34, 0.2, 0.08, '#ef9a4a', [0, 0.72, -0.42], { r: 0.04 }).caja(0.08, 0.5, 0.05, '#ef9a4a', [-0.2, 0.84, 0.195], { r: 0.02 }).caja(0.08, 0.5, 0.05, '#ef9a4a', [0.2, 0.84, 0.195], { r: 0.02 })
    if (ex.has('cadena')) t.aro(0.17, 0.028, C.oro, [0, 0.96, 0.19], { rot: [0.25, 0, 0] }).bola(0.06, C.oro, [0, 0.79, 0.24])
    if (ex.has('capucha')) t.caja(0.72 * an, 0.2, 0.5, d.ropa, [0, 1.04, -0.02], { r: 0.09, seg: 2 })
    torso.add(t.malla())
    // Brazos: giran en el hombro. La mano es lo que lleva las cosas.
    const manos = []
    const brazos = [-1, 1].map((s) => {
      const g = new THREE.Group(); g.position.set(s * (0.32 * an + 0.09), 1.0, 0)
      g.add(Obra().caja(0.19, 0.4, 0.22, d.ropa, [0, -0.16, 0], { r: 0.08, seg: 2, ao: 0.15 }).caja(0.16, 0.2, 0.18, piel, [0, -0.4, 0], { r: 0.075, seg: 2 }).malla())
      const mano = new THREE.Group(); mano.position.set(0, -0.48, 0.04); g.add(mano); manos.push(mano)
      torso.add(g); return g
    })
    // Cabeza.
    cabeza.position.y = 1.1; torso.add(cabeza)
    const cb = Obra().caja(0.74, 0.64, 0.62, piel, [0, 0.32, 0], { r: 0.2, seg: 3 })
    cb.bola(0.075, piel, [0, 0.27, 0.32], { lados: 10 })
    for (const s of [-1, 1]) cb.bola(0.085, piel, [s * 0.37, 0.28, 0], { lados: 8, esc: [0.6, 1, 0.8] })
    cabeza.add(cb.malla({ rugosidad: 0.7 }))
    const p = Obra(), cp = d.colorPelo || '#33241d'
    if (d.pelo !== 'calvo') p.caja(0.79, 0.24, 0.68, cp, [0, 0.585, -0.02], { r: 0.11, seg: 2 }).caja(0.79, 0.42, 0.22, cp, [0, 0.4, -0.25], { r: 0.1, seg: 2 })
    else for (const s of [-1, 1]) p.caja(0.09, 0.16, 0.36, cp, [s * 0.37, 0.36, -0.1], { r: 0.04 })
    if (d.pelo === 'revuelto') for (const [x, y, z, r] of [[-0.24, 0.72, 0.18, 0.5], [0, 0.76, 0.2, 0], [0.24, 0.71, 0.16, -0.5], [-0.1, 0.77, -0.08, 0.2], [0.16, 0.77, -0.1, -0.3]]) p.cono(0.13, 0.24, cp, [x, y, z], { rot: [0.35, 0, r], lados: 7 })
    if (d.pelo === 'peinado') p.caja(0.72, 0.16, 0.42, cp, [0.06, 0.73, 0.08], { r: 0.07, seg: 2, rot: [0, 0, -0.12] })
    if (d.pelo === 'largo') p.caja(0.8, 0.66, 0.2, cp, [0, 0.2, -0.28], { r: 0.09, seg: 2 }).caja(0.14, 0.56, 0.3, cp, [-0.37, 0.27, -0.12], { r: 0.06 }).caja(0.14, 0.56, 0.3, cp, [0.37, 0.27, -0.12], { r: 0.06 }).caja(0.5, 0.12, 0.12, cp, [0.1, 0.58, 0.31], { r: 0.05, rot: [0, 0, -0.18] })
    if (d.pelo === 'trenzas') for (const s of [-1, 1]) for (let i = 0; i < 4; i++) p.bola(0.095 - i * 0.012, i === 3 ? '#e5484d' : cp, [s * 0.36, 0.2 - i * 0.14, 0.1], { lados: 9 })
    if (d.pelo === 'mono') p.bola(0.18, cp, [0, 0.82, -0.12], { lados: 12 })
    if (d.pelo === 'rizos') for (let i = 0; i < 15; i++) { const a = K.hash(i, 1) * 6.28, r = 0.16 + K.hash(i, 2) * 0.22; p.bola(0.14, cp, [Math.cos(a) * r * 1.1, 0.62 + K.hash(i, 3) * 0.16, Math.sin(a) * r - 0.07], { lados: 8 }) }
    if (d.pelo === 'colitas') for (const s of [-1, 1]) p.bola(0.17, cp, [s * 0.44, 0.56, -0.08], { lados: 11 }).bola(0.06, '#f9c23c', [s * 0.36, 0.56, -0.05], { lados: 8 })
    if (ex.has('sombrero')) p.cilindro(0.5, 0.5, 0.05, '#2a2530', [0, 0.66, 0], { lados: 24 }).cilindro(0.31, 0.34, 0.34, '#2a2530', [0, 0.84, 0], { lados: 24 }).cilindro(0.345, 0.35, 0.08, C.rojo, [0, 0.72, 0], { lados: 24 })
    if (ex.has('paja')) p.cilindro(0.58, 0.6, 0.05, '#ecc779', [0, 0.65, 0], { lados: 24 }).cilindro(0.27, 0.36, 0.24, '#ecc779', [0, 0.78, 0], { lados: 24 }).cilindro(0.36, 0.37, 0.07, '#7d4a27', [0, 0.7, 0], { lados: 24 })
    if (ex.has('gorro')) p.cilindro(0.36, 0.34, 0.2, C.blanco, [0, 0.72, 0], { lados: 20 }).bola(0.4, C.blanco, [0, 0.92, 0], { esc: [1, 0.55, 1] })
    if (ex.has('gorra') || ex.has('kepi')) { const k = ex.has('kepi') ? '#1f2c54' : '#e5484d'; p.caja(0.8, 0.22, 0.7, k, [0, 0.66, -0.01], { r: 0.1, seg: 2 }).caja(0.56, 0.05, 0.3, ex.has('kepi') ? '#111522' : k, [0, 0.575, 0.42], { r: 0.02 }); if (ex.has('kepi')) p.bola(0.07, C.oro, [0, 0.69, 0.35], { lados: 8, esc: [1, 1, 0.5] }) }
    if (ex.has('capucha')) p.caja(0.88, 0.74, 0.52, d.ropa, [0, 0.4, -0.13], { r: 0.2, seg: 2 }).caja(0.88, 0.2, 0.66, d.ropa, [0, 0.68, 0], { r: 0.09, seg: 2 })
    if (ex.has('corona')) { p.cilindro(0.34, 0.32, 0.15, C.oro, [0, 0.74, 0], { lados: 20 }); for (let i = 0; i < 6; i++) p.cono(0.075, 0.17, C.oro, [Math.sin(i * 1.047) * 0.29, 0.89, Math.cos(i * 1.047) * 0.29], { lados: 5 }) }
    if (ex.has('bigote')) for (const s of [-1, 1]) p.caja(0.17, 0.07, 0.06, ex.has('sombrero') || d.colorPelo === '#d8d5dc' ? cp : cp, [s * 0.085, 0.205, 0.325], { r: 0.03, rot: [0, 0, s * -0.22] })
    if (ex.has('lentes')) { for (const s of [-1, 1]) p.aro(0.115, 0.018, '#2a2530', [s * 0.165, 0.365, 0.345], { lados: 18 }); p.caja(0.09, 0.025, 0.025, '#2a2530', [0, 0.38, 0.35], { r: 0 }) }
    if (ex.has('negros')) p.caja(0.3, 0.17, 0.05, '#16131c', [-0.17, 0.37, 0.335], { r: 0.05 }).caja(0.3, 0.17, 0.05, '#16131c', [0.17, 0.37, 0.335], { r: 0.05 }).caja(0.12, 0.04, 0.04, '#16131c', [0, 0.41, 0.34], { r: 0 })
    if (!p.vacia()) cabeza.add(p.malla({ rugosidad: 0.8 }))
    const caras = new Map()
    const lamina = new THREE.Mesh(laminaCara(0.7, 0.607), new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.75, depthWrite: false }))
    lamina.position.set(0, 0.3, 0.318); lamina.renderOrder = 2; cabeza.add(lamina)
    const cejas = d.pelo === 'calvo' || d.colorPelo === '#e9e6ee' || d.colorPelo === '#d8d5dc' ? '#7a6d72' : d.colorPelo
    function cara(gesto, boca, mira) {
      const clave = `${gesto}/${boca}/${mira}`
      if (!caras.has(clave)) caras.set(clave, K.canvasTex(W, H, (x) => pintarCara(x, gesto, boca, { piel, cejas, mujer: d.mujer, mira })))
      if (lamina.material.map !== caras.get(clave)) { lamina.material.map = caras.get(clave); lamina.material.needsUpdate = true }
    }
    raiz.scale.setScalar(d.tam || 1)
    const yo = { raiz, cuerpo, torso, cabeza, brazos, piernas, manos, cara, alto: 1.8 * (d.tam || 1), tam: d.tam || 1, datos: d, lleva: null }
    yo.pose = (accion, t, o) => posar(yo, accion, t, o || {})
    return yo
  }

  // ------------------------------------------------------------------------------------------------ lo que hacen
  const sen = Math.sin
  /** Cada acción: ángulos de piernas (pi, pd), brazos hacia delante (bi, bd) y hacia fuera (ai, ad), torso, cabeza, salto. */
  const HACE = {
    parado: (t) => ({ bi: 0.05 * sen(t * 1.6), bd: -0.05 * sen(t * 1.6), ai: 0.1, ad: 0.1, y: 0.008 * sen(t * 2.2), cz: 0.04 * sen(t * 0.9), cy: 0.12 * sen(t * 0.7) }),
    camina: (t) => { const a = sen(t * 9.2); return { pi: a * 0.62, pd: -a * 0.62, bi: -a * 0.6, bd: a * 0.6, ai: 0.08, ad: 0.08, y: Math.abs(a) * 0.045, tz: a * 0.035, cz: -a * 0.03 } },
    corre: (t) => { const a = sen(t * 15); return { pi: a * 1.05, pd: -a * 1.05, bi: -a * 1.2, bd: a * 1.2, ai: 0.16, ad: 0.16, y: Math.abs(a) * 0.11, tx: 0.26, cx: -0.18, tz: a * 0.05 } },
    habla: (t) => ({ bi: -0.55 - 0.35 * sen(t * 5.1), bd: -0.7 - 0.4 * sen(t * 4.3 + 1.4), ai: 0.18 + 0.12 * sen(t * 3.7), ad: 0.2 + 0.12 * sen(t * 4.9), y: 0.012 * sen(t * 7), cx: 0.05 * sen(t * 6.3), cz: 0.06 * sen(t * 2.7), tz: 0.02 * sen(t * 3) }),
    vende: (t) => ({ bi: -0.9 - 0.25 * sen(t * 6), bd: -2.5 - 0.3 * sen(t * 7.5), ai: 0.2, ad: 0.25, y: Math.abs(sen(t * 6)) * 0.06, cz: 0.08 * sen(t * 6), tz: 0.05 * sen(t * 6) }),
    celebra: (t) => { const s = Math.abs(sen(t * 6.4)); return { bi: -2.85 + 0.25 * sen(t * 13), bd: -2.85 - 0.25 * sen(t * 13), ai: 0.42, ad: 0.42, y: s * 0.32, pi: -0.35 * s, pd: 0.25 * s, cx: -0.15 } },
    baila: (t) => { const a = sen(t * 7.6); return { bi: -1.5 + a * 0.9, bd: -1.5 - a * 0.9, ai: 0.5, ad: 0.5, x: a * 0.12, tz: a * 0.16, cz: -a * 0.2, pi: a * 0.3, pd: -a * 0.3, y: Math.abs(a) * 0.07, ry: a * 0.25 } },
    llora: (t) => ({ bi: -2.05, bd: -2.05, ai: -0.42, ad: -0.42, tx: 0.2, cx: 0.32, y: 0.014 * sen(t * 17), tz: 0.02 * sen(t * 15) }),
    enojado: (t) => ({ bi: -0.35, bd: -0.35, ai: 0.62, ad: 0.62, tx: 0.13, cx: 0.06, y: 0.01 * sen(t * 22), pi: -0.4 * Math.max(0, sen(t * 7)), cz: 0.05 * sen(t * 9) }),
    asustado: (t) => ({ bi: -2.35, bd: -2.35, ai: -0.28, ad: -0.28, tx: -0.12, x: 0.013 * sen(t * 44), cx: -0.05, cz: 0.03 * sen(t * 39), pi: 0.12, pd: -0.12 }),
    piensa: (t) => ({ bi: -0.2, bd: -2.1, ai: 0.1, ad: -0.38, cz: 0.17 + 0.03 * sen(t * 1.6), cx: -0.12, cy: 0.2 * sen(t * 0.8) }),
    senala: (t) => ({ bi: 0.05, bd: -1.55 + 0.05 * sen(t * 8), ai: 0.1, ad: 0.06, tx: 0.06, cx: -0.04 }),
    saluda: (t) => ({ bi: 0, bd: -2.75, ai: 0.1, ad: 0.35 + 0.35 * sen(t * 11), cz: 0.1, y: 0.01 * sen(t * 5) }),
    mira: (t) => ({ bi: 0.02, bd: 0.02, ai: 0.08, ad: 0.08, cx: -0.28 + 0.02 * sen(t), cy: 0.05 * sen(t * 0.9) }),
    celular: (t) => ({ bi: 0.05, bd: -1.42, ai: 0.1, ad: -0.24, cx: 0.26, cy: -0.1, y: 0.006 * sen(t * 2.2) }),
    carga: (t) => ({ bi: -1.3, bd: -1.3, ai: -0.14, ad: -0.14, y: 0.008 * sen(t * 2.4), tx: -0.05, cx: 0.05 }),
    trabaja: (t) => ({ sentado: 1, bi: -1.12 + 0.12 * sen(t * 17), bd: -1.12 + 0.12 * sen(t * 19 + 1), ai: -0.12, ad: -0.12, tx: 0.1, cx: 0.12, cz: 0.03 * sen(t * 2) }),
    sentado: (t) => ({ sentado: 1, bi: -0.55, bd: -0.55, ai: 0.05, ad: 0.05, cz: 0.04 * sen(t), y: 0.006 * sen(t * 2) }),
    duerme: (t) => ({ acostado: 1, bi: 0, bd: 0, ai: 0.1, ad: 0.1, y: 0.012 * sen(t * 1.8) }),
    rie: (t) => ({ bi: -0.9, bd: -0.9, ai: -0.3, ad: -0.3, tx: -0.14 + 0.06 * sen(t * 15), cx: -0.24, y: 0.02 * Math.abs(sen(t * 15)) }),
    espia: (t) => ({ agachado: 1, bi: -1.1, bd: -1.1, ai: -0.1, ad: -0.1, tx: 0.3, cx: -0.22, cy: 0.45 * sen(t * 1.9) }),
    cae: (t) => { const k = K.ease.outBounce(K.clamp(t / 0.7)); return { caida: k, bi: -2.4 * Math.min(1, t * 4), bd: -2.4 * Math.min(1, t * 4), ai: 0.7, ad: 0.7, pi: -0.5 * k, pd: -0.3 * k } },
    tira: (t) => { const u = (t * 1.6) % 1; return { bi: -0.6, bd: -2.9 + 2.2 * K.ease.inOut(u), ai: 0.15, ad: 0.1, tx: -0.08 + 0.2 * u, tz: 0.05 } },
    quieto: () => ({ ai: 0.1, ad: 0.1 })
  }
  // El gesto que trae cada acción, si no se dice otro.
  const GESTO = { celebra: 'feliz', baila: 'feliz', vende: 'feliz', saluda: 'feliz', llora: 'llora', enojado: 'enojado', asustado: 'miedo', piensa: 'serio', duerme: 'dormido', rie: 'rie', espia: 'pillo', cae: 'sorpresa', mira: 'sorpresa', corre: 'miedo' }

  function posar(m, accion, t, o) {
    const f = HACE[accion] || HACE.parado, p = f(t + (o.fase || 0))
    const [bi, bd] = m.brazos, [pi, pd] = m.piernas
    pi.rotation.set(p.pi || 0, 0, 0); pd.rotation.set(p.pd || 0, 0, 0)
    m.torso.position.set(0, 0, 0); m.cuerpo.position.set(p.x || 0, p.y || 0, 0); m.cuerpo.rotation.set(0, p.ry || 0, 0)
    // El torso y los brazos giran en la cadera: se compensa el eje para que la cintura no se separe de las piernas.
    const tx = p.tx || 0, tz = p.tz || 0
    m.torso.rotation.set(tx, 0, tz); m.torso.position.set(0.5 * sen(tz), 0.5 * (1 - Math.cos(tx)), -0.5 * sen(tx))
    m.cabeza.rotation.set(p.cx || 0, (p.cy || 0) + (o.giraCabeza || 0), p.cz || 0)
    let { bi: a = 0, bd: b = 0, ai = 0.1, ad = 0.1 } = p
    if (o.lleva === 'dos') { a = -1.28; b = -1.28; ai = ad = -0.16 } else if (o.lleva === 'una' && !['vende', 'celebra', 'saluda', 'tira', 'celular'].includes(accion)) { b = -1.25; ad = 0.02 }
    bi.rotation.set(a, 0, -ai); bd.rotation.set(b, 0, ad)
    if (p.sentado) { pi.rotation.x = pd.rotation.x = -1.5; m.cuerpo.position.y += -0.4 + (o.asiento || 0) }
    if (p.agachado) { m.cuerpo.position.y -= 0.2; pi.rotation.x = -0.85; pd.rotation.x = 0.55 }
    if (p.acostado) { m.cuerpo.rotation.x = -Math.PI / 2; m.cuerpo.position.y += (o.cama || 0) + 0.2; m.cuerpo.position.z = 0.75 }
    if (p.caida != null) { m.cuerpo.rotation.x = -Math.PI / 2 * p.caida; m.cuerpo.position.y += 0.22 * p.caida; m.cuerpo.position.z -= 0.2 * p.caida }
    const gesto = o.cara || GESTO[accion] || 'normal'
    let boca = o.boca || ''
    if (!boca && gesto !== 'dormido') { const u = (t + (o.fase || 0) * 3.7) % 3.4; if (u < 0.13) boca = 'pestaneo' }
    m.cara(gesto, boca, o.mira || 0)
  }

  root.GENTE = { ELENCO, vecino, Muneco, HACE, GESTO, PELOS }
})(window)
