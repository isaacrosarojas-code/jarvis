// El pueblo: la plaza con su iglesia y su pileta, la calle, el mercado, la casa del narrador, el camino, el mirador del
// cerro y cuatro sitios por dentro (su cuarto, la cocina, la tienda y el sótano). Cada lugar se arma alrededor de su punto, con la
// cámara del lado +z: el director solo pide «en la plaza» y los sitios de pararse ya están despejados.
(function (root) {
  const THREE = root.THREE, K = root.K
  const { C, Obra, letrero, mueble } = root.TALLER
  const PI = Math.PI

  // La luz de cada hora: el cielo, el sol, el contraluz y la bruma. Nada de esto se elige por video, solo la hora.
  const HORAS = {
    dia: { alto: '#3f9fe6', bajo: '#d9f0fb', sol: '#fff0d8', fuerza: 3.3, de: [8, 13, 10], cielo: '#cfeaff', suelo: '#c9a878', ambiente: 0.62, borde: 1.5, contra: '#fff1d6', bruma: '#d8ecf2', cerca: 45, lejos: 260, ventana: '#7fa6b8' },
    tarde: { alto: '#5a7cc6', bajo: '#ffd3a6', sol: '#ffd9b4', fuerza: 2.7, de: [-14, 7, 9], cielo: '#ffe8da', suelo: '#c0a094', ambiente: 0.75, borde: 2.0, contra: '#ffae80', bruma: '#ffd6b4', cerca: 35, lejos: 210, ventana: '#ffd36b' },
    noche: { alto: '#0b1238', bajo: '#2c3f86', sol: '#a9c0ff', fuerza: 1.5, de: [-6, 10, 11], cielo: '#7d92e6', suelo: '#434b8c', ambiente: 1.0, borde: 2.4, contra: '#7ea2ff', bruma: '#1f2a5e', cerca: 24, lejos: 150, ventana: '#ffcf5c', estrellas: true },
    misterio: { alto: '#16203a', bajo: '#55707e', sol: '#c4dcea', fuerza: 1.5, de: [6, 11, 9], cielo: '#93b0c2', suelo: '#46545f', ambiente: 1.1, borde: 2.2, contra: '#9fe0e0', bruma: '#4a616b', cerca: 7, lejos: 52, ventana: '#e8b84a' },
    lluvia: { alto: '#56677a', bajo: '#a5b3be', sol: '#dbe6f2', fuerza: 1.1, de: [5, 15, 9], cielo: '#b4c4d4', suelo: '#66645f', ambiente: 0.8, borde: 0.9, bruma: '#94a4b1', cerca: 16, lejos: 110, ventana: '#ffd98a', lluvia: true }
  }

  const ventanas = [] // mallas de vidrio que se encienden de noche

  /** Un arco (una puerta, una ventana): `w` de ancho, `h` de alto hasta la clave, `d` de grueso. */
  const arco = (w, h, d, bisel = 0.02) => { const f = new THREE.Shape(), R = w / 2; f.moveTo(-R, 0); f.lineTo(R, 0); f.lineTo(R, h - R); f.absarc(0, h - R, R, 0, PI, false); f.lineTo(-R, 0); const g = new THREE.ExtrudeGeometry(f, { depth: d, bevelEnabled: true, bevelThickness: bisel, bevelSize: bisel, bevelSegments: 2, curveSegments: 14 }); g.translate(0, 0, -d / 2); return g }
  const teja = (() => { const g = new THREE.CylinderGeometry(0.15, 0.125, 0.52, 7, 1, true, -PI / 2, PI); g.rotateX(PI / 2); return g })()
  /** Un tejado a dos aguas, teja por teja: `w` a lo largo de la cumbrera (x), `d` de alero a alero (z), `h` de alto. */
  function tejado(o, w, d, h, y, color, r) {
    const largo = Math.hypot(d / 2, h), incl = Math.atan2(h, d / 2), nx = Math.round(w / 0.27), nz = Math.max(3, Math.round(largo / 0.42))
    for (const s of [-1, 1]) {
      const m = new THREE.Matrix4().makeRotationY(s > 0 ? 0 : PI).multiply(new THREE.Matrix4().makeTranslation(0, h, 0)).multiply(new THREE.Matrix4().makeRotationX(incl))
      const capa = Obra()
      capa.caja(w, 0.1, largo, C.madera2, [0, -0.09, largo / 2], { r: 0, m: 'madera' })
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) capa.pon(teja, color, [-w / 2 + (a + 0.5) * (w / nx), 0.012 + b * 0.006, (b + 0.5) * (largo / nz) + 0.05], { m: 'teja', tono: (r() - 0.5) * 0.34, rot: [-0.05, 0, 0] })
      for (const p of capa.partes) { const g = p.clone().applyMatrix4(m); g.translate(0, y, 0); o.partes.push(g) }
    }
    for (let a = 0; a < Math.round(w / 0.42); a++) o.cilindro(0.16, 0.145, 0.46, color, [-w / 2 + 0.21 + a * 0.42, y + h + 0.0, 0], { rot: [0, 0, PI / 2], lados: 9, m: 'teja', tono: (r() - 0.5) * 0.24 })
    for (let a = 0; a < Math.round(w / 0.7); a++) for (const s of [-1, 1]) o.caja(0.11, 0.12, 0.42, C.madera2, [-w / 2 + 0.35 + a * 0.7, y - 0.12, s * (d / 2 - 0.24)], { r: 0.02, m: 'madera' })
  }
  const flores = (o, x, y, z, ancho, r, n = 9) => { for (let i = 0; i < n; i++) { const a = x + (r() - 0.5) * ancho, b = y + r() * 0.1, c = z + (r() - 0.5) * 0.14; o.bola(0.07 + r() * 0.03, C.pasto2, [a, b - 0.03, c], { lados: 6, m: 'hoja', tono: (r() - 0.5) * 0.3 }); if (i % 3 !== 2) o.bola(0.05 + r() * 0.02, [C.rosa, C.rojo, C.amarillo, C.blanco][Math.floor(r() * 4)], [a + 0.02, b + 0.06, c + 0.06], { lados: 6 }) } }
  const maceta = (o, x, z, e, r) => { o.cilindro(0.2 * e, 0.14 * e, 0.3 * e, C.teja, [x, 0.15 * e, z], { lados: 14, m: 'estuco', ao: 0.3 }).cilindro(0.225 * e, 0.225 * e, 0.06 * e, C.teja, [x, 0.3 * e, z], { lados: 14, m: 'estuco' }); for (let i = 0; i < 7; i++) { const a = i * 0.9; o.bola(0.13 * e, i % 2 ? C.pasto2 : C.verde, [x + Math.cos(a) * 0.13 * e, (0.44 + 0.12 * r()) * e, z + Math.sin(a) * 0.13 * e], { lados: 7, m: 'hoja', tono: (r() - 0.5) * 0.3 }) } for (let i = 0; i < 4; i++) o.bola(0.055 * e, [C.rosa, C.amarillo, C.rojo][i % 3], [x + (r() - 0.5) * 0.36 * e, 0.6 * e, z + (r() - 0.2) * 0.3 * e], { lados: 6 }) }
  function ventana(o, vidrio, x, y, z, w, h, cp, r, conFlores = true) {
    o.caja(w + 0.3, h + 0.3, 0.12, C.crema, [x, y, z], { r: 0.035, m: 'estuco' }).caja(w + 0.42, 0.1, 0.24, C.crema, [x, y - h / 2 - 0.13, z + 0.06], { r: 0.03, m: 'estuco' })
    vidrio.caja(w, h, 0.05, '#ffffff', [x, y, z + 0.055], { r: 0 })
    o.caja(0.055, h, 0.06, C.madera, [x, y, z + 0.09], { r: 0.01, m: 'madera' }).caja(w, 0.055, 0.06, C.madera, [x, y + h * 0.12, z + 0.09], { r: 0.01, m: 'madera' })
    for (const s of [-1, 1]) { // el postigo, con sus tablillas
      const px = x + s * (w / 2 + 0.31)
      o.caja(0.4, h + 0.16, 0.06, cp, [px, y, z + 0.06], { r: 0.02, m: 'madera', tono: -0.14 })
      for (let i = 0; i < 6; i++) o.caja(0.29, h / 8.4, 0.05, cp, [px, y - h / 2 + 0.08 + (i + 0.35) * (h / 6.1), z + 0.09], { r: 0.012, rot: [0.42, 0, 0], m: 'madera' })
    }
    if (conFlores) { o.caja(w + 0.2, 0.2, 0.26, C.madera, [x, y - h / 2 - 0.14, z + 0.24], { r: 0.03, m: 'madera' }); flores(o, x, y - h / 2 + 0.02, z + 0.26, w + 0.05, r, 11) }
  }
  function puerta(o, x, z, color, r, alto = 2.15) {
    o.pon(arco(1.42, alto + 0.24, 0.16), C.crema, [x, 0, z], { m: 'estuco' }).pon(arco(1.08, alto, 0.2), color, [x, 0, z + 0.02], { m: 'madera', tono: -0.12 })
    for (let i = 0; i < 4; i++) o.caja(0.24, alto - 0.42 - Math.abs(i - 1.5) * 0.05, 0.05, color, [x - 0.39 + i * 0.26, (alto - 0.42) / 2 + 0.05, z + 0.135], { r: 0.015, m: 'madera', tono: (r() - 0.5) * 0.12 })
    for (const y of [0.45, 1.45]) o.caja(1.02, 0.09, 0.04, '#3b3540', [x, y, z + 0.17], { r: 0.015 })
    o.bola(0.06, C.oro, [x + 0.36, 1.0, z + 0.2], { lados: 10 }).caja(1.6, 0.14, 0.5, C.piedra2, [x, 0.07, z + 0.24], { r: 0.04, m: 'piedra' })
  }
  const lampara = (o, luz, x, y, z) => { o.caja(0.05, 0.05, 0.26, '#33303a', [x, y + 0.2, z + 0.1], { r: 0.01 }).cono(0.13, 0.12, '#33303a', [x, y + 0.13, z + 0.22], { lados: 6 }).cilindro(0.09, 0.07, 0.04, '#33303a', [x, y - 0.14, z + 0.22], { lados: 6 }); luz.cilindro(0.085, 0.065, 0.22, '#ffffff', [x, y - 0.02, z + 0.22], { lados: 6 }) }

  /** Una casa del pueblo, armada derecha en el origen (el frente mira a +z) y puesta en su sitio. */
  function casa(grande, v, r) {
    const { x = 0, z = 0, w = 4.6, h = 3.4, d = 4.6, color, gira = 0 } = v, o = Obra(), vi = Obra(), lu = Obra(), fz = d / 2
    const cp = v.postigo || [C.madera2, '#3f8f88', '#4a74b5', '#5a8f4e', '#b5523e'][Math.floor(r() * 5)], alta = h > 4.4
    o.caja(w, h, d, color, [0, h / 2, 0], { r: 0.09, ao: 0.16, m: 'estuco' })
    // El zócalo de piedra y las esquinas.
    for (let i = 0; i < Math.round(w / 0.55); i++) for (const f of [0, 1]) o.caja(0.5 + r() * 0.1, 0.24 + r() * 0.05, 0.14, C.piedra, [-w / 2 + 0.3 + i * 0.55 + f * 0.12, 0.13 + f * 0.26, fz], { r: 0.05, m: 'piedra', tono: (r() - 0.5) * 0.26 })
    o.caja(w + 0.06, 0.5, d + 0.04, C.piedra2, [0, 0.25, -0.02], { r: 0.05, m: 'piedra' })
    if (r() < 0.6 || v.tienda) for (const s of [-1, 1]) for (let i = 0; i < Math.floor((h - 0.7) / 0.4); i++) o.caja(i % 2 ? 0.34 : 0.48, 0.32, 0.14, C.crema, [s * (w / 2 - (i % 2 ? 0.13 : 0.2)), 0.78 + i * 0.4, fz + 0.0], { r: 0.04, m: 'piedra', tono: (r() - 0.5) * 0.1 })
    o.caja(w + 0.14, 0.16, d + 0.14, C.crema, [0, h - 0.1, 0], { r: 0.04, m: 'estuco' })
    const rh = 1.15 + r() * 0.45
    { // los triángulos del techo, a los lados
      const t = new THREE.Shape(); t.moveTo(-d / 2, 0); t.lineTo(d / 2, 0); t.lineTo(0, rh * (d / (d + 1.1))); t.closePath(); const g = new THREE.ExtrudeGeometry(t, { depth: w - 0.02, bevelEnabled: false }); g.rotateY(PI / 2); g.translate(-(w - 0.02) / 2, 0, 0); o.pon(g, color, [0, h - 0.04, 0], { m: 'estuco' })
    }
    tejado(o, w + 0.6, d + 1.1, rh, h + 0.08, v.techo || (r() < 0.55 ? C.teja : C.teja2), r)
    if (r() < 0.55) { const cx = (r() < 0.5 ? -1 : 1) * w * 0.27; o.caja(0.5, 1.2, 0.5, C.crema, [cx, h + rh * 0.75, -0.6], { r: 0.04, m: 'estuco' }).caja(0.62, 0.12, 0.62, C.teja2, [cx, h + rh * 0.75 + 0.62, -0.6], { r: 0.03, m: 'teja' }) }
    if (v.tienda) {
      puerta(o, 0, fz, v.puerta || cp, r)
      for (const s of [-1, 1]) { ventana(o, vi, s * w * 0.345, 1.42, fz, 0.72, 1.05, cp, r, true) }
      // El toldo a rayas, con su onda.
      const n = 11, aw = w * 0.98
      for (let i = 0; i < n; i++) { const c = i % 2 ? C.blanco : v.tienda, px = -aw / 2 + (aw * (i + 0.5)) / n; o.caja(aw / n + 0.004, 0.05, 1.25, c, [px, 2.62, fz + 0.52], { rot: [0.4, 0, 0], r: 0.015 }).cilindro(aw / n / 2, aw / n / 2, 0.05, c, [px, 2.37, fz + 1.1], { rot: [PI / 2, 0, 0], lados: 14 }) }
      for (const s of [-1, 1]) { maceta(o, s * 0.98, fz + 0.45, 0.95, r); lampara(o, lu, s * 0.86, 2.02, fz + 0.05) }
    } else {
      const px = (v.lado || (r() < 0.5 ? -1 : 1)) * w * 0.23; puerta(o, px, fz, v.puerta || cp, r); lampara(o, lu, px - Math.sign(px) * 0.92, 1.95, fz + 0.05)
      ventana(o, vi, -px * 1.06, 1.52, fz, 0.86, 1.02, cp, r, r() < 0.85); if (r() < 0.7) maceta(o, px + Math.sign(px) * 0.0 + (px > 0 ? -1 : 1) * 1.02, fz + 0.36, 0.9, r)
    }
    if (alta) {
      if (r() < 0.62) { // el balcón de madera
        const bw = w * 0.84
        o.caja(bw, 0.13, 0.95, C.madera2, [0, 2.78, fz + 0.46], { r: 0.03, m: 'madera' }).caja(bw, 0.09, 0.1, C.madera, [0, 3.6, fz + 0.88], { r: 0.03, m: 'madera' })
        for (let i = 0; i <= 13; i++) o.cilindro(0.032, 0.045, 0.74, C.madera, [-bw / 2 + 0.05 + (i * (bw - 0.1)) / 13, 3.21, fz + 0.88], { lados: 7, m: 'madera' })
        for (const s of [-1, 1]) o.caja(0.1, 0.95, 0.1, C.madera2, [s * (bw / 2 - 0.05), 3.28, fz + 0.88], { r: 0.02, m: 'madera' }).caja(0.1, 0.1, 0.95, C.madera2, [s * (bw / 2 - 0.05), 3.6, fz + 0.46], { r: 0.02, m: 'madera' }).caja(0.12, 0.5, 0.12, C.madera2, [s * (bw / 2 - 0.3), 2.52, fz + 0.22], { r: 0.02, rot: [0.75, 0, 0], m: 'madera' })
        flores(o, 0, 3.02, fz + 1.0, bw * 0.92, r, 24); ventana(o, vi, 0, 3.92, fz, 1.0, 1.24, cp, r, false); if (w > 4.6) for (const s of [-1, 1]) lampara(o, lu, s * 1.55, 3.95, fz)
      } else for (const s of [-1, 1]) ventana(o, vi, s * w * 0.24, 3.72, fz, 0.8, 1.02, cp, r, r() < 0.8)
    }
    grande.suma(o, [x, 0, z], gira); v.vidrio.suma(vi, [x, 0, z], gira); if (v.luz) v.luz.suma(lu, [x, 0, z], gira)
  }

  // Tres copas de árbol y un arbusto, moldeados una vez y repetidos con otro tono y otro giro.
  let copas
  const hacerCopas = () => (copas ||= [0, 1, 2, 3].map((k) => {
    const r = K.rng('copa' + k), ru = root.SERES.ruido3(k + 3), n = k === 3 ? 6 : 11, de = k === 3 ? 0.42 : 0.62
    const g = root.SERES.moldear([{ t: 'bola', en: [0, 0, 0], r: k === 3 ? 0.4 : 0.72 }, ...Array.from({ length: n }, (_, i) => { const a = i * 2.4 + r(), h = 0.75 - (i / n) * 1.25, R = Math.sqrt(Math.max(0.1, 1 - h * h)); return { t: 'bola', en: [Math.cos(a) * R * de, h * de * 0.95, Math.sin(a) * R * de], r: (k === 3 ? 0.24 : 0.4) + r() * 0.12, k: 0.1 } })],
      { color: '#ffffff', paso: 0.075, caja: [-1.5, -1.2, -1.5, 1.5, 1.6, 1.5], ruido: { amp: 0.055, de: (x, y, z) => ru(x * 5, y * 5, z * 5) } })
    // Más clara arriba, como si le diera el sol.
    const p = g.attributes.position, c = g.attributes.color; for (let i = 0; i < p.count; i++) { const l = 0.62 + 0.5 * K.clamp((p.getY(i) + 0.9) / 1.9); c.setXYZ(i, l * 1.06, l, l * 0.82) }
    return g
  }))
  function arbol(o, x, z, e = 1, r = K.rng(x * 7 + z)) {
    const co = hacerCopas(), verde = ['#7fb04c', '#93bd52', '#6b9f4a', '#a9bb4f'][Math.floor(r() * 4)]
    o.cilindro(0.12 * e, 0.24 * e, 1.7 * e, C.madera2, [x, 0.8 * e, z], { lados: 10, ao: 0.3, m: 'madera' })
    for (const s of [-1, 1]) o.cilindro(0.05 * e, 0.09 * e, 0.8 * e, C.madera2, [x + s * 0.24 * e, 1.65 * e, z], { lados: 7, rot: [0.2 * s, 0, -s * 0.7], m: 'madera' })
    o.pon(co[Math.floor(r() * 3)], verde, [x, 2.45 * e, z], { suyo: true, m: 'hoja', rot: [0, r() * 6, 0], esc: 1.12 * e, tono: (r() - 0.5) * 0.12 })
  }
  const arbusto = (o, x, z, e, r) => { o.pon(hacerCopas()[3], ['#7fb04c', '#93bd52', '#6b9f4a'][Math.floor(r() * 3)], [x, 0.3 * e, z], { suyo: true, m: 'hoja', rot: [0, r() * 6, 0], esc: e }); for (let i = 0; i < 6; i++) o.bola(0.055 * e, [C.rosa, C.blanco, C.amarillo][Math.floor(r() * 3)], [x + (r() - 0.5) * 0.9 * e, (0.42 + r() * 0.3) * e, z + 0.35 * e + r() * 0.16], { lados: 6 }) }
  /** Matas de pasto y florcitas: rompen la línea donde el piso toca lo demás. */
  function matas(o, sitios, r) { for (const [x, z] of sitios) { for (let i = 0; i < 6; i++) o.cono(0.028, 0.2 + r() * 0.16, C.pasto2, [x + (r() - 0.5) * 0.26, 0.1, z + (r() - 0.5) * 0.26], { lados: 4, rot: [(r() - 0.5) * 0.7, 0, (r() - 0.5) * 0.7], tono: (r() - 0.4) * 0.3 }); if (r() < 0.35) o.bola(0.045, [C.blanco, C.amarillo, C.rosa][Math.floor(r() * 3)], [x, 0.26, z], { lados: 6 }) } }
  function cactus(o, x, z, e = 1) {
    const v = '#6a9f62'
    o.cilindro(0.18 * e, 0.2 * e, 1.7 * e, v, [x, 0.85 * e, z], { lados: 11, ao: 0.3, m: 'hoja' }).bola(0.18 * e, v, [x, 1.7 * e, z], { lados: 11, m: 'hoja' })
    for (const s of [-1, 1]) o.cilindro(0.09 * e, 0.09 * e, 0.4 * e, v, [x + s * 0.3 * e, (0.9 + s * 0.12) * e, z], { rot: [0, 0, PI / 2], lados: 9, m: 'hoja' }).cilindro(0.1 * e, 0.1 * e, 0.5 * e, v, [x + s * 0.48 * e, (1.14 + s * 0.12) * e, z], { lados: 9, m: 'hoja' }).bola(0.1 * e, v, [x + s * 0.48 * e, (0.9 + s * 0.12) * e, z], { lados: 9, m: 'hoja' }).bola(0.12 * e, C.rosa, [x + s * 0.48 * e, (1.42 + s * 0.12) * e, z], { lados: 8 })
  }
  const farol = (o, luz, x, z) => {
    const f = '#35323d'
    o.cilindro(0.15, 0.19, 0.3, f, [x, 0.15, z], { lados: 12 }).cilindro(0.05, 0.075, 2.5, f, [x, 1.5, z], { lados: 10 }).aro(0.08, 0.025, f, [x, 1.1, z], { rot: [PI / 2, 0, 0], lados: 12 }).caja(0.7, 0.05, 0.05, f, [x, 2.55, z], { r: 0.02 }).cilindro(0.17, 0.11, 0.06, f, [x, 2.78, z], { lados: 6 }).cono(0.26, 0.2, f, [x, 3.32, z], { lados: 6 }).bola(0.045, f, [x, 3.45, z], { lados: 8 })
    for (let i = 0; i < 6; i++) o.cilindro(0.012, 0.012, 0.42, f, [x + Math.cos(i * 1.047) * 0.165, 3.01, z + Math.sin(i * 1.047) * 0.165], { lados: 4 })
    luz.cilindro(0.15, 0.1, 0.4, '#ffffff', [x, 3.0, z], { lados: 6 })
  }
  /** Los banderines de fiesta, de lado a lado. */
  function banderines(o, a, b, n = 13, cae = 0.9) {
    const cols = [C.coral, C.amarillo, C.turquesa, C.rosa, C.azul]
    let antes = null
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = K.lerp(a[0], b[0], u), z = K.lerp(a[2], b[2], u), y = K.lerp(a[1], b[1], u) - Math.sin(u * Math.PI) * cae
      if (antes) {
        const [px, py, pz] = antes, largo = Math.hypot(x - px, y - py, z - pz), giro = Math.atan2(-(z - pz), x - px)
        o.caja(largo, 0.03, 0.03, '#5a4a42', [(x + px) / 2, (y + py) / 2, (z + pz) / 2], { r: 0, rot: [0, giro, Math.asin((y - py) / largo)] })
        o.cono(0.22, 0.4, cols[i % 5], [(x + px) / 2, (y + py) / 2 - 0.2, (z + pz) / 2], { lados: 3, rot: [Math.PI, giro + Math.PI / 6, 0], esc: [1, 1, 0.25] })
      }
      antes = [x, y, z]
    }
  }
  function puestoDe(o, x, z, gira, color, r) {
    const g = new THREE.Object3D(); g.position.set(x, 0, z); g.rotation.y = gira; g.updateMatrixWorld()
    const p = (a, b, c) => { const q = new THREE.Vector3(a, b, c).applyMatrix4(g.matrixWorld); return [q.x, q.y, q.z] }, en = (e) => Object.assign({ rot: [0, gira, 0] }, e)
    o.caja(2.5, 0.86, 0.95, C.madera, p(0, 0.43, 0), en({ r: 0.04, ao: 0.3, m: 'madera' })).caja(2.7, 0.1, 1.15, C.crema, p(0, 0.9, 0), en({ r: 0.03 }))
    for (const [a, c] of [[-1.25, 0.5], [1.25, 0.5], [-1.25, -0.5], [1.25, -0.5]]) o.cilindro(0.05, 0.05, 2.5, C.madera2, p(a, 1.25, c), { lados: 7 })
    for (let i = 0; i < 7; i++) o.caja(0.41, 0.07, 1.75, i % 2 ? C.blanco : color, p(-1.23 + i * 0.41, 2.5, 0.1), { rot: [0.2, gira, 0], r: 0.02 })
    const cajones = ['crate_tomatoes', 'crate_carrots', 'crate_buns', 'crate_potatoes', 'crate_lettuce', 'crate_cheese']
    for (let k = 0; k < 3; k++) o.pon(mueble(cajones[Math.floor(r() * 6)]), '#ffffff', p(-0.84 + k * 0.84, 0.95, 0.02), { suyo: true, esc: 0.4, rot: [0.0, gira, 0] })
    for (let i = 0; i < 7; i++) o.cilindro(0.2, 0.2, 0.05, i % 2 ? C.blanco : color, p(-1.23 + i * 0.41, 2.24, 0.95), { rot: [PI / 2, gira, 0], lados: 12 })
  }

  /** Un círculo de sitios alrededor (para la gente), sin tapar el centro ni la vista de la cámara. */
  const corro = (radio, z0, desde = 0.36, hasta = 1.64) => (i, n, r) => {
    const fila = Math.floor(i / 9), en = Math.min(9, n - fila * 9), a = Math.PI * K.lerp(desde, hasta, en === 1 ? 0.5 : (i % 9) / (en - 1)) + (r() - 0.5) * 0.12
    const R = radio + fila * 1.25 + r() * 0.35
    return [Math.sin(a) * R, z0 + Math.cos(a) * R]
  }
  /** Dos filas a los lados de una calle, que se alejan. */
  const lados = (x, z0, paso = 1.25) => (i, n, r) => [(i % 2 ? 1 : -1) * (x + r() * 0.5), z0 - Math.floor(i / 2) * paso - r() * 0.3]

  function crear(escena, plan) {
    const r = K.rng(plan.semilla || 'pueblo'), afuera = new THREE.Group(), lugares = {}
    escena.add(afuera)
    const marca = plan.marca || null
    const colores = ['#f3d9ab', '#7cc2b4', '#f0a083', '#f6cd76', '#92b6e0', '#efb3bf', '#acd09a', '#c5b2e2', '#fdeed3']
    let ic = Math.floor(r() * 9); const color = () => colores[ic++ % 9]
    // Cada lugar en su propia malla: la cámara y la sombra solo dibujan los que se ven, no el pueblo entero.
    const vidrio = Obra(), luz = Obra(), suelo = Obra(), barrios = []
    const barrio = () => (barrios.push(Obra()), barrios.at(-1))
    let grande = barrio()

    // El suelo y los cerros de alrededor.
    suelo.pon(new THREE.CircleGeometry(260, 48), C.pasto, [0, -0.03, 0], { rot: [-Math.PI / 2, 0, 0], m: 'pasto' })
    for (let i = 0; i < 46; i++) { const a = r() * 6.28, R = 20 + r() * 120; suelo.pon(new THREE.CircleGeometry(2 + r() * 7, 14), C.pasto2, [Math.cos(a) * R, -0.02 + i * 0.0002, Math.sin(a) * R], { rot: [-Math.PI / 2, 0, 0], tono: (r() - 0.5) * 0.16, m: 'pasto' }) }
    const cerros = Obra(), ruido = K.noise(7)
    for (let i = 0; i < 26; i++) {
      const lejos = i % 2, a = (i / 26) * 6.283 + r() * 0.16, R = (lejos ? 235 : 178) + r() * 22, h = (lejos ? 62 : 30) + r() * (lejos ? 34 : 20), ancho = h * (1.15 + r() * 0.5)
      const g = new THREE.CylinderGeometry(ancho * 0.025, ancho, h, 30, 12, true), v = g.attributes.position
      for (let j = 0; j < v.count; j++) {
        const y = K.clamp(v.getY(j) / h + 0.5), an = Math.atan2(v.getZ(j), v.getX(j)), k = 1 + 0.42 * ruido.fbm(Math.cos(an) * 1.7 + i * 3, Math.sin(an) * 1.7, y * 2.2, 3)
        v.setXYZ(j, v.getX(j) * k, (y < 0.02 ? 0 : (1 - Math.pow(1 - y, 1.25)) * (0.86 + 0.14 * k)) * h - h / 2, v.getZ(j) * k)
      }
      g.computeVertexNormals()
      cerros.pon(g, lejos ? C.cerro2 : C.cerro, [Math.cos(a) * R, h / 2 - 2, Math.sin(a) * R], { rot: [0, r() * 6, 0], tono: (r() - 0.5) * 0.12, m: 'pasto' })
    }

    // ---- la plaza (0, 0)
    suelo.pon(new THREE.CircleGeometry(16.4, 56), C.piedra, [0, 0.008, -2], { rot: [-PI / 2, 0, 0], m: 'adoquin' })
    for (const [a, b] of [[4.6, 4.95], [9.6, 9.95]]) suelo.pon(new THREE.RingGeometry(a, b, 72), '#a99677', [0, 0.013, -6.2], { rot: [-PI / 2, 0, 0], m: 'piedra' })
    suelo.caja(4.4, 0.02, 60, C.tierra, [0, 0.0, 40], { r: 0, m: 'pasto' }).caja(110, 0.02, 4.2, C.tierra, [0, -0.002, 9], { r: 0, m: 'pasto' })
    // la pileta, con sus tazas y el agua que cae
    const pz = -6.2
    for (let i = 0; i < 18; i++) { const a = (i / 18) * PI * 2; grande.caja(0.66, 0.5, 0.34, C.piedra, [Math.sin(a) * 1.78, 0.25, pz + Math.cos(a) * 1.78], { r: 0.07, rot: [0, a, 0], m: 'piedra', tono: (r() - 0.5) * 0.2 }).caja(0.68, 0.12, 0.44, C.crema, [Math.sin(a) * 1.78, 0.54, pz + Math.cos(a) * 1.78], { r: 0.04, rot: [0, a, 0], m: 'piedra', tono: (r() - 0.5) * 0.1 }) }
    grande.cilindro(1.7, 1.7, 0.05, C.agua, [0, 0.42, pz], { lados: 32 }).cilindro(0.2, 0.34, 1.1, C.piedra, [0, 0.95, pz], { lados: 14, m: 'piedra' }).cilindro(0.95, 0.3, 0.3, C.piedra, [0, 1.5, pz], { lados: 24, m: 'piedra' }).cilindro(0.84, 0.84, 0.05, C.agua, [0, 1.63, pz], { lados: 24 }).cilindro(0.11, 0.18, 0.7, C.piedra, [0, 1.95, pz], { lados: 12, m: 'piedra' }).cilindro(0.5, 0.16, 0.2, C.piedra, [0, 2.3, pz], { lados: 20, m: 'piedra' }).bola(0.17, C.crema, [0, 2.52, pz], { m: 'piedra' })
    for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; grande.caja(0.05, 1.12, 0.02, '#d5f1fb', [Math.sin(a) * 0.94, 1.08, pz + Math.cos(a) * 0.94], { r: 0, rot: [0, a, 0] }).caja(0.035, 0.7, 0.02, '#d5f1fb', [Math.sin(a + 0.4) * 0.5, 1.98, pz + Math.cos(a + 0.4) * 0.5], { r: 0, rot: [0, a + 0.4, 0] }) }
    // la iglesia
    const iz = -20.5
    grande.caja(8.2, 6.2, 9, '#fbe9c8', [0, 3.1, iz - 1], { r: 0.1, ao: 0.16, m: 'estuco' }).caja(8.5, 0.7, 9.3, C.piedra2, [0, 0.35, iz - 1], { r: 0.05, m: 'piedra' })
    { const t = Obra(); tejado(t, 9.4, 9.6, 2.5, 0, C.teja, r); grande.suma(t, [0, 6.2, iz - 1], PI / 2); const f = new THREE.Shape(); f.moveTo(-4.1, 0); f.lineTo(4.1, 0); f.lineTo(0, 2.2); f.closePath(); const g = new THREE.ExtrudeGeometry(f, { depth: 0.3, bevelEnabled: false }); grande.pon(g, '#fbe9c8', [0, 6.15, iz + 3.25], { m: 'estuco' }) }
    for (const s of [-1, 1]) {
      const x = s * 4.6, z = iz + 3
      grande.caja(2.5, 9.2, 2.5, '#fdf0d6', [x, 4.6, z], { r: 0.08, ao: 0.14, m: 'estuco' }).caja(2.7, 0.9, 2.7, C.piedra2, [x, 0.45, z], { r: 0.05, m: 'piedra' })
      for (const y of [3.1, 6.2, 9.2]) grande.caja(2.8, 0.2, 2.8, C.coral, [x, y, z], { r: 0.05, m: 'estuco' }).caja(2.95, 0.1, 2.95, C.crema, [x, y + 0.14, z], { r: 0.03, m: 'estuco' })
      for (let i = 0; i < 4; i++) for (let k = 0; k < 7; k++) { const a = i * PI / 2, l = 1.55 * (1 - k / 7.4); for (let q = 0; q < Math.max(1, Math.round((l * 2) / 0.3)); q++) { const n = Math.max(1, Math.round((l * 2) / 0.3)), u = -l + (q + 0.5) * ((l * 2) / n); const g = teja.clone(); g.rotateX(0.98); g.translate(u, 9.42 + k * 0.33, 1.5 - k * 0.215); g.rotateY(a); grande.pon(g, C.teja, [x, 0, z], { m: 'teja', tono: (r() - 0.5) * 0.3 }) } }
      grande.cono(2.05, 2.35, C.teja2, [x, 10.45, z], { lados: 4, rot: [0, PI / 4, 0], m: 'teja' }).cilindro(0.04, 0.04, 0.9, C.oro, [x, 12.0, z], { lados: 8 }).caja(0.4, 0.06, 0.06, C.oro, [x, 12.15, z], { r: 0.02 }).bola(0.12, C.oro, [x, 11.6, z])
      grande.pon(arco(1.3, 2.05, 0.2), C.piedra2, [x, 6.65, z + 1.24], { m: 'piedra' }).pon(arco(1.0, 1.8, 0.22), '#4a3a4a', [x, 6.72, z + 1.26]).cilindro(0.16, 0.4, 0.5, C.oro, [x, 7.55, z + 1.34], { lados: 16 }).cilindro(0.43, 0.43, 0.07, C.oro, [x, 7.3, z + 1.34], { lados: 16 })
      grande.pon(arco(0.9, 1.6, 0.16), C.piedra2, [x, 3.9, z + 1.24], { m: 'piedra' }); vidrio.pon(arco(0.66, 1.36, 0.1), '#ffffff', [x, 3.98, z + 1.31])
    }
    puerta(grande, 0, iz + 3.55, C.madera2, r, 3.2); grande.pon(arco(2.6, 4.3, 0.24), C.piedra2, [0, 0, iz + 3.46], { m: 'piedra' }).aro(0.95, 0.15, C.piedra2, [0, 5.35, iz + 3.56], { lados: 30, m: 'piedra' })
    for (let i = 0; i < 6; i++) grande.caja(0.07, 1.75, 0.08, C.piedra2, [0, 5.35, iz + 3.6], { r: 0.02, rot: [0, 0, (i * PI) / 6], m: 'piedra' })
    for (let i = 0; i < 3; i++) grande.caja(5.4 - i * 0.7, 0.16, 1.9 - i * 0.5, C.piedra, [0, 0.08 + i * 0.16, iz + 4.4 - i * 0.2], { r: 0.04, m: 'piedra' })
    vidrio.pon(new THREE.CircleGeometry(0.85, 28), '#ffffff', [0, 5.35, iz + 3.56])
    // las casas que la rodean; una es la tienda, con el nombre de la marca si el producto lo tiene
    const alturas = () => (r() < 0.45 ? 5.2 : 3.5)
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
      const tienda = s > 0 && i === 2 ? (marca?.color || C.coral) : s < 0 && i === 3 ? C.azul : undefined
      casa(grande, { x: s * 13, z: -15 + i * 5.2, w: 4.9, h: tienda ? 3.6 : alturas(), gira: -s * Math.PI / 2, color: color(), vidrio, luz, tienda }, r)
    }
    for (const x of [-10.5, -5.4, 5.4, 10.5]) casa(grande, { x, z: 15.5, w: 4.7, h: alturas(), gira: Math.PI, color: color(), vidrio, luz }, r)
    for (const [x, z] of [[-8.2, -11.5], [8.2, -11.5], [-8.6, 5.5], [8.6, 5.5], [-7.8, -4.4], [7.8, -4.4]]) { arbol(grande, x, z, 1.1); for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; grande.caja(0.5, 0.34, 0.24, C.piedra, [x + Math.sin(a) * 0.92, 0.17, z + Math.cos(a) * 0.92], { r: 0.06, rot: [0, a, 0], m: 'piedra', tono: (r() - 0.5) * 0.24 }) } grande.cilindro(0.9, 0.9, 0.22, C.madera2, [x, 0.13, z], { lados: 18, m: 'piedra' }); flores(grande, x, 0.32, z + 0.35, 1.3, r, 14); arbusto(grande, x - 0.45, z + 0.2, 0.62, r) }
    for (const [x, z] of [[-3.0, -10.4], [3.0, -10.4], [-9.9, -7.4], [9.9, -7.4], [-10, 1.4], [10, 1.4]]) maceta(grande, x, z, 1.5, r)
    matas(suelo, Array.from({ length: 46 }, () => { const a = r() * 6.28; return [Math.cos(a) * (10.2 + r() * 0.6), -2 + Math.sin(a) * (10 + r() * 4)] }), r)
    for (const [x, z] of [[-4.6, -9.6], [4.6, -9.6], [-6.2, 1.4], [6.2, 1.4]]) farol(grande, luz, x, z)
    for (const [x, z, g] of [[-5.4, -7.2, 0.7], [5.4, -7.2, -0.7]]) grande.caja(1.7, 0.1, 0.5, C.madera, [x, 0.5, z], { r: 0.03, rot: [0, g, 0], m: 'madera' }).caja(1.7, 0.42, 0.09, C.madera, [x - Math.sin(g) * 0.24, 0.82, z - Math.cos(g) * 0.24], { r: 0.03, rot: [0, g, 0] }).caja(1.3, 0.46, 0.3, '#33363f', [x, 0.23, z], { r: 0.02, rot: [0, g, 0] })
    banderines(grande, [-10.6, 5.0, -9], [10.6, 5.0, -9], 22, 1.0); banderines(grande, [-10.6, 4.9, -1], [10.6, 4.9, -4], 22, 1.0)
    lugares.plaza = { o: [0, 0, 0], corro: corro(3.6, -1.2), hondo: 9, lado: 7.5 }

    // ---- la calle (62, 0): se aleja hacia los cerros
    grande = barrio()
    const cx = 62
    suelo.caja(6.2, 0.05, 74, C.piedra, [cx, 0.0, -14], { r: 0, m: 'adoquin' })
    for (const s of [-1, 1]) for (let i = 0; i < 74; i++) suelo.caja(0.96, 0.2, 0.34, C.piedra, [cx + s * 3.1, 0.06, 22 - i * 1.0], { r: 0.05, rot: [0, PI / 2, 0], m: 'piedra', tono: (r() - 0.5) * 0.2 })
    for (const s of [-1, 1]) suelo.caja(1.5, 0.14, 74, '#d8c7a8', [cx + s * 3.95, 0.03, -14], { r: 0, m: 'piedra' })
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { if (r() < 0.7) maceta(grande, cx + s * 4.2, 11.4 - i * 5.1, 1.05, r) }
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
      const z = 14 - i * 5.1, t = (i === 3 && s > 0) || (i === 5 && s < 0)
      casa(grande, { x: cx + s * 7.0, z, w: 4.9, h: t ? 3.6 : alturas(), gira: -s * Math.PI / 2, color: color(), vidrio, luz, tienda: t ? (s > 0 ? marca?.color || C.verde : C.rosa) : undefined }, r)
    }
    for (let i = 0; i < 5; i++) { farol(grande, luz, cx + (i % 2 ? 3.6 : -3.6), 8 - i * 8.5); banderines(grande, [cx - 4.6, 4.9, 4 - i * 7.5], [cx + 4.6, 4.9, 2 - i * 7.5], 11, 0.75) }
    lugares.calle = { o: [cx, 0, 0], corro: lados(1.65, -0.5), hondo: 14, lado: 3.7 }

    // ---- el mercado (-62, 0)
    grande = barrio()
    const mx = -62, toldos = [C.coral, C.turquesa, C.amarillo, C.azul, C.rosa, C.verde]
    suelo.caja(16, 0.04, 44, C.tierra, [mx, 0, -8], { r: 0, m: 'adoquin' })
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) puestoDe(grande, mx + s * 4.1, 3.4 - i * 4.0, -s * Math.PI / 2, toldos[(i * 2 + (s > 0 ? 1 : 0)) % 6], r)
    for (let i = 0; i < 6; i++) casa(grande, { x: mx - 13 + i * 5.2, z: -27, w: 4.9, h: alturas(), gira: 0, color: color(), vidrio, luz }, r)
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) casa(grande, { x: mx + s * 10.5, z: 6 - i * 7, w: 5.4, h: alturas(), gira: -s * Math.PI / 2, color: color(), vidrio, luz }, r)
    banderines(grande, [mx - 6, 4.3, -3], [mx + 6, 4.3, -5], 13, 0.8); banderines(grande, [mx - 6, 4.3, -12], [mx + 6, 4.3, -10], 13, 0.8)
    lugares.mercado = { o: [mx, 0, 0], corro: lados(1.6, -0.8, 1.3), hondo: 12, lado: 2.5 }

    // ---- la casa del narrador (0, 60)
    grande = barrio()
    const hz = 58
    suelo.caja(2, 0.05, 12, C.piedra, [0, 0, hz + 4], { r: 0, m: 'adoquin' }).caja(60, 0.04, 4.5, C.tierra, [0, 0, hz + 9.5], { r: 0, m: 'pasto' })
    matas(suelo, Array.from({ length: 60 }, () => { const s = r() < 0.5 ? -1 : 1; return [s * (1.3 + r() * 5.4), hz + 0.4 + r() * 6] }), r); for (const s of [-1, 1]) { arbusto(grande, s * 2.7, hz - 0.35, 1.0, r); arbusto(grande, s * 3.7, hz - 0.3, 0.8, r) }
    casa(grande, { x: 0, z: hz - 3.4, w: 6.2, h: 3.5, d: 5, color: C.turquesa, vidrio, luz, puerta: C.coral }, () => 0.62)
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) grande.caja(0.16, 0.8, 0.09, C.blanco, [s * (1.7 + i * 0.62), 0.4, hz + 2.6], { r: 0.03 })
      grande.caja(3.6, 0.09, 0.06, C.blanco, [s * 3.25, 0.55, hz + 2.6], { r: 0.02 })
      for (let i = 0; i < 6; i++) grande.bola(0.17, [C.rosa, C.amarillo, C.rojo][i % 3], [s * (1.7 + i * 0.55), 0.32, hz + 1.9 + (i % 2) * 0.3], { lados: 8 }).cilindro(0.025, 0.025, 0.3, C.pasto2, [s * (1.7 + i * 0.55), 0.14, hz + 1.9 + (i % 2) * 0.3], { lados: 5 })
      casa(grande, { x: s * 9.6, z: hz - 4, w: 5.2, h: alturas(), color: color(), vidrio, luz }, r); arbol(grande, s * 5.4, hz - 0.4, 1.15)
    }
    for (let i = 0; i < 7; i++) casa(grande, { x: -18 + i * 6, z: hz - 13, w: 5, h: 5.2, color: color(), vidrio, luz }, r)
    grande.cilindro(0.05, 0.05, 1, C.madera2, [1.9, 0.5, hz + 3.3], { lados: 7 }).caja(0.34, 0.3, 0.5, C.rojo, [1.9, 1.1, hz + 3.3], { r: 0.08 })
    lugares.casa = { o: [0, 0, hz + 3.4], corro: corro(2.9, -0.4, 0.42, 1.58), hondo: 5, lado: 6 }

    // ---- el camino de las afueras (-70, 70), con su letrero de bienvenida
    grande = barrio()
    const kx = -70, kz = 70
    suelo.caja(4.6, 0.05, 90, C.tierra, [kx, 0, kz - 20], { r: 0, m: 'pasto' }); matas(suelo, Array.from({ length: 120 }, (_, i) => [kx + (i % 2 ? 1 : -1) * (2.3 + r() * 1.6), kz + 7 - i * 0.3]), r)
    for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1, x = kx + s * (3.6 + r() * 9), z = kz + 8 - i * 1.9; r() < 0.42 ? cactus(grande, x, z, 0.9 + r() * 0.7) : r() < 0.6 ? arbol(grande, x, z, 0.8 + r() * 0.7) : (grande.bola(0.5 + r() * 0.5, C.piedra2, [x, 0.2, z], { lados: 9, esc: [1.3, 0.8, 1], m: 'piedra' }), arbusto(grande, x + 0.8, z + 0.4, 0.8, r)) }
    for (let i = 0; i < 9; i++) grande.caja(0.12, 0.9, 0.12, C.madera2, [kx - 2.9, 0.45, kz + 5 - i * 3.2], { r: 0.02 }).caja(0.07, 0.08, 3.2, C.madera, [kx - 2.9, 0.72, kz + 3.4 - i * 3.2], { r: 0.01 })
    lugares.camino = { o: [kx, 0, kz], corro: lados(1.55, -0.6, 1.3), hondo: 14, lado: 2.7 }

    // ---- el mirador del cerro (0, 118): el pueblo entero abajo
    grande = barrio()
    const vz = 118, vy = 15
    suelo.pon(new THREE.SphereGeometry(22, 30, 16, 0, 6.3, 0, 1.5), C.pasto, [0, vy - 15.07, vz + 5], { esc: [1.25, 0.685, 0.95], m: 'pasto' }); matas(suelo, [], r)
    grande.caja(1.9, 0.1, 0.55, C.madera, [-1.9, vy + 0.52, vz + 0.4], { r: 0.03 }).caja(1.5, 0.5, 0.3, C.piedra2, [-1.9, vy + 0.25, vz + 0.4], { r: 0.03 })
    const alto = Obra(); arbol(alto, 0, 0, 1.4)
    const ar = alto.malla(); ar.position.set(3.6, vy - 0.25, vz - 0.6); afuera.add(ar)
    lugares.cerro = { o: [0, vy, vz], corro: corro(2.6, 0.2, 0.42, 1.58), hondo: 40, lado: 3 }

    // ---- por dentro: tres cajas abiertas del lado de la cámara
    const cuarto = (nombre, x, w, h, d, pared, piso) => {
      const g = new THREE.Group(), o = Obra(); g.position.set(x, 0, 0)
      // Las paredes y el piso siguen hacia la cámara: que nunca se vea dónde acaba el cuarto.
      const L = d + 9, z = L / 2 - d / 2
      // Sin sombra propia: la del borde de una pared le cruzaba la cara a quien está en medio.
      const muros = Obra(); o.caja(w, 0.12, L, piso, [0, -0.06, z], { r: 0, m: 'madera' }); muros.caja(w, h + 2, 0.16, pared, [0, h / 2 + 1, -d / 2], { r: 0, m: 'estuco' }).caja(0.16, h + 2, L, pared, [-w / 2, h / 2 + 1, z], { r: 0, tono: -0.06, m: 'estuco' }).caja(0.16, h + 2, L, pared, [w / 2, h / 2 + 1, z], { r: 0, tono: -0.06, m: 'estuco' })
      // Las tablas del piso, el zócalo y las vigas.
      for (let i = 0; i < Math.round(w / 0.42); i++) o.caja(0.4, 0.02, L, piso, [-w / 2 + 0.21 + i * 0.42, 0.005, z], { r: 0, tono: (r() - 0.5) * 0.16, m: 'madera' })
      o.caja(w, 0.22, 0.05, C.crema, [0, 0.12, -d / 2 + 0.1], { r: 0.01, m: 'madera' })
      const vigas = Obra(); for (let i = 0; i < 4; i++) vigas.caja(0.2, 0.24, L, C.madera2, [-w / 2 + 0.7 + i * ((w - 1.4) / 3), h + 0.3, z], { r: 0.03, m: 'madera' })
      g.add(vigas.malla({ sombra: false }), muros.malla({ sombra: false }))
      escena.add(g); g.visible = false
      return { g, o, cierra: (extra) => { const m = o.malla(); m.userData.piso = true; g.add(m); (extra || []).forEach((m) => g.add(m)); lugares[nombre] = Object.assign({ o: [x, 0, 0], grupo: g, dentro: true }, lugares[nombre]) } }
    }
    const pon = (o, n, x, y, z, giro = 0, e = 1, tinte = '#ffffff') => o.pon(mueble(n), tinte, [x, y, z], { suyo: true, rot: [0, giro, 0], esc: e })
    // Lo que se ve por la ventana: dos cerros y una nube, recortados al vidrio.
    const vista = (w, h) => {
      const curva = (alto, fase) => { const s = new THREE.Shape(); s.moveTo(-w / 2, -h / 2); for (let i = 0; i <= 14; i++) s.lineTo(-w / 2 + (w * i) / 14, -h / 2 + h * (alto + 0.12 * Math.sin(i * 0.42 + fase))); s.lineTo(w / 2, -h / 2); return new THREE.ShapeGeometry(s) }
      return [curva(0.4, 0.2), curva(0.24, 2.6)]
    }
    const ventanal = (o, v, x, y, z, w, h) => { const [lejos, cerca] = vista(w, h); o.pon(lejos, '#a9d08a', [x, y, z + 0.083]).pon(cerca, '#7dbb63', [x, y, z + 0.086]); for (const [dx, r] of [[-0.12, 0.1], [0, 0.14], [0.14, 0.1]]) o.cilindro(r, r, 0.004, '#ffffff', [x + w * 0.22 + dx, y + h * 0.26, z + 0.083], { rot: [PI / 2, 0, 0] }); o.caja(w + 0.3, h + 0.3, 0.12, C.crema, [x, y, z], { r: 0.03, m: 'madera' }); v.caja(w, h, 0.04, '#ffffff', [x, y, z + 0.06], { r: 0 }); o.caja(0.06, h, 0.06, C.crema, [x, y, z + 0.09], { r: 0.01 }).caja(w, 0.06, 0.06, C.crema, [x, y, z + 0.09], { r: 0.01 }).caja(w + 0.5, 0.09, 0.3, C.crema, [x, y - h / 2 - 0.16, z + 0.1], { r: 0.03 }); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) o.cilindro(0.05, 0.075, h + 0.34, '#e8806a', [x + s * (w / 2 + 0.02 + i * 0.09), y - 0.02, z + 0.2 + (i % 2) * 0.04], { lados: 8, m: 'estuco' }); o.cilindro(0.03, 0.03, w + 1.3, C.madera2, [x, y + h / 2 + 0.24, z + 0.22], { rot: [0, 0, PI / 2], lados: 8 }) }
    { // el cuarto del narrador
      const q = cuarto('cuarto', 260, 6.4, 3.5, 5.6, '#8fc7c4', '#b98250'), o = q.o, v = Obra()
      pon(o, 'rug_oval_A', 0, 0.02, 0.5, 0, 1.1); pon(o, 'bed_single_A', -2.25, 0, -1.2, 0, 1); pon(o, 'shelf_B_large_decorated', -2.1, 2.25, -2.55, 0, 0.9); pon(o, 'cabinet_medium_decorated', 2.55, 0, -2.2, 0, 0.62); pon(o, 'cactus_medium_A', 2.75, 0, 0.6, 0, 0.8); pon(o, 'pictureframe_large_A', 2.35, 2.45, -2.66, 0, 0.8)
      // El escritorio mira a la cámara: a quien trabaja se le ve la cara, no la espalda.
      o.caja(2.0, 0.1, 0.85, C.madera, [1.5, 0.86, -0.75], { r: 0.03, m: 'madera' }).caja(0.55, 0.78, 0.7, C.madera2, [2.15, 0.42, -0.78], { r: 0.03, m: 'madera' }).caja(0.1, 0.84, 0.1, C.madera2, [0.6, 0.42, -0.45], { r: 0.02, m: 'madera' }).caja(0.1, 0.84, 0.1, C.madera2, [0.6, 0.42, -1.05], { r: 0.02, m: 'madera' })
      pon(o, 'lamp_table', 0.72, 0.9, -0.9, 0, 0.62); pon(o, 'book_set', 2.2, 0.9, -0.95, 0.2, 0.62); pon(o, 'chair_C', 1.5, 0, -1.55, 0, 0.92)
      ventanal(o, v, 0.1, 2.05, -2.72, 1.5, 1.35)
      const vm = v.malla({ brillo: 1 }); ventanas.push(vm)
      lugares.cuarto = { corro: corro(1.9, 0.2, 0.44, 1.56), hondo: 2.4, tope: [2.9, 2.6], mesa: [1.4, 0.92, -0.7], silla: [1.5, 0, -1.5], cama: [-2.25, 0.62, -1.08] }
      q.cierra([vm])
    }
    { // una cocina de verdad: hornilla, lavadero, frutas y cacharros
      const q = cuarto('cocina', 220, 7.2, 3.5, 6, '#f4d9a0', '#c98f5a'), o = q.o, v = Obra(), z = -2.05
      pon(o, 'kitchencounter_straight_A', -2.45, 0, z, 0, 0.94); pon(o, 'kitchencounter_sink', -0.57, 0, z, 0, 0.94); pon(o, 'stove_multi', 1.31, 0, z, 0, 0.94); pon(o, 'fridge_A', 2.85, 0, z - 0.1, 0, 0.72)
      pon(o, 'extractorhood', 1.31, 2.05, -2.5, 0, 0.85); pon(o, 'kitchencabinet_half', -2.45, 2.35, -2.75, 0, 0.94); pon(o, 'pot_A_stew', 1.65, 1.1, z - 0.3, 0, 0.62); pon(o, 'pan_A', 0.95, 1.1, z + 0.1, 0.4, 0.62); pon(o, 'cuttingboard', -2.5, 0.96, z + 0.1, 0.1, 0.6); pon(o, 'food_ingredient_carrot', -2.35, 1.05, z + 0.15, 1.2, 0.4)
      for (const [n, x, e] of [['jar_A_medium', -3.05, 0.6], ['jar_B_medium', -2.72, 0.6], ['jar_C_small', -1.9, 0.6]]) pon(o, n, x, 0.95, z - 0.5, 0, e)
      pon(o, 'food_ingredient_tomato', -2.1, 1.05, z + 0.2, 0, 0.36); pon(o, 'food_ingredient_onion', -1.85, 1.0, z - 0.05, 0, 0.36); pon(o, 'crate_potatoes', -2.9, 0, -0.75, 0.2, 0.42); pon(o, 'crate_lettuce', -2.95, 0.36, -0.75, 0.1, 0.42); pon(o, 'rug_rectangle_stripes_A', 0.2, 0.02, 0.6, 0, 1.0); pon(o, 'pictureframe_small_A', 3.4, 2.3, -2.86, 0, 0.8); pon(o, 'cactus_small_A', -0.1, 1.55, -2.7, 0, 0.6)
      for (let i = 0; i < 24; i++) for (let k = 0; k < 3; k++) o.caja(0.285, 0.285, 0.05, (i + k) % 2 ? '#fff7ea' : '#8fc7c4', [-3.45 + i * 0.3, 1.18 + k * 0.3, -2.9], { r: 0.02 })
      ventanal(o, v, -0.57, 2.35, -2.88, 1.3, 1.0)
      const vm = v.malla({ brillo: 1 }); ventanas.push(vm)
      lugares.cocina = { corro: corro(1.8, 0.4, 0.44, 1.56), hondo: 2.4, tope: [3.2, 2.9], mesa: [1.2, 1.12, -1.9] }
      q.cierra([vm])
    }
    { // la tienda del pueblo, por dentro
      const q = cuarto('tienda', 300, 6.6, 3.6, 5.6, '#f7dba0', '#c98f5a'), o = q.o
      for (let y = 0; y < 3; y++) {
        o.caja(5.8, 0.09, 0.5, C.madera2, [0, 1.15 + y * 0.72, -2.5], { r: 0.02 })
        for (let i = 0; i < 15; i++) { const c = colores[Math.floor(r() * 9)], x = -2.65 + i * 0.38; r() < 0.5 ? o.cilindro(0.11, 0.11, 0.34, c, [x, 1.37 + y * 0.72, -2.45], { lados: 10 }) : o.caja(0.25, 0.34 + r() * 0.14, 0.2, c, [x, 1.4 + y * 0.72, -2.45], { r: 0.03 }) }
      }
      o.caja(3.6, 1.0, 0.8, marca?.color || C.coral, [0, 0.5, -1.25], { r: 0.05, ao: 0.3, m: 'madera' }).caja(3.8, 0.1, 1.0, C.crema, [0, 1.04, -1.25], { r: 0.03 })
      ;['crate_tomatoes', 'crate_carrots', 'crate_buns', 'crate_lettuce', 'crate_potatoes', 'crate_cheese'].forEach((n, i) => pon(o, n, (i % 2 ? 1 : -1) * 2.7, i > 3 ? 0.36 : 0, -1.2 + (Math.floor(i / 2) % 2) * 0.9, 0.1 * i, 0.42))
      lugares.tienda = { corro: corro(1.7, 0.7, 0.42, 1.58), hondo: 2.2, tope: [2.9, 2.6], mesa: [0, 1.09, -1.2] }
      const l = letrero(marca?.nombre || 'LA TIENDITA', { alto: 0.36, color: marca?.color || C.coral, max: 3.4 }); l.position.set(0, 3.28, -2.38)
      q.cierra([l])
    }
    { // el sótano: piedra, cajas viejas y una sola luz
      const q = cuarto('sotano', 340, 6.6, 3.6, 6, '#5d5a6e', '#4b485a'), o = q.o
      for (let i = 0; i < 40; i++) o.caja(0.6 + r() * 0.4, 0.3, 0.06, '#6b6880', [-3 + r() * 6, 0.3 + r() * 3, -2.92], { r: 0.03, tono: (r() - 0.5) * 0.3 })
      for (const [x, z, s] of [[-2.5, -2.1, 0.9], [-1.6, -2.3, 0.7], [-2.4, -1.1, 0.6], [2.5, -2.2, 0.95], [2.4, -1.2, 0.6]]) o.caja(s, s, s, C.madera, [x, s / 2, z], { r: 0.03, rot: [0, r(), 0], ao: 0.3 })
      for (let i = 0; i < 5; i++) o.caja(1.5, 0.3, 0.5, '#6b6880', [2.35, 0.15 + i * 0.3, 1.6 - i * 0.45], { r: 0.03 })
      lugares.sotano = { corro: corro(1.9, 0.2, 0.44, 1.56), hondo: 2.6, tope: [2.9, 2.9], mesa: [-1.6, 0.72, -2.2] }
      q.cierra()
    }

    const ms = suelo.malla({ sombra: false, rugosidad: 0.95 }), mg = barrios.filter((b) => !b.vacia()).map((b) => b.malla()), mv = vidrio.malla({ brillo: 1 }), ml = luz.malla({ brillo: 1 })
    ventanas.push(mv, ml)
    ms.userData.piso = true
    const mc = cerros.malla({ sombra: false, rugosidad: 1 }); mc.receiveShadow = false; mc.material.fog = false
    afuera.add(ms, ...mg, mv, ml, mc)
    // Los letreros de las tiendas de la plaza y de la calle: la marca, como una tienda más del pueblo.
    const nombre = marca?.nombre || 'LA TIENDITA'
    for (const [x, z, g, t, c] of [[13 - 2.52, -4.6, -Math.PI / 2, nombre, marca?.color || C.coral], [-13 + 2.52, 0.6, Math.PI / 2, 'BODEGA', C.azul], [cx + 7 - 2.52, 14 - 15.3, -Math.PI / 2, nombre, marca?.color || C.verde], [cx - 7 + 2.52, 14 - 25.5, Math.PI / 2, 'PANADERÍA', C.rosa]]) {
      const l = letrero(t, { alto: 0.5, color: c, max: 4 }); l.position.set(x, 3.12, z); l.rotation.y = g; afuera.add(l)
    }
    const bien = letrero(plan.pueblo ? `BIENVENIDOS A|${plan.pueblo.toUpperCase()}` : 'BIENVENIDOS|AL PUEBLO', { alto: 0.4, color: C.madera2 }); bien.position.set(kx + 3.2, 2.0, kz - 3.4); bien.rotation.y = -0.35; afuera.add(bien)
    const palos = Obra(); for (const s of [-1, 1]) palos.cilindro(0.07, 0.08, 2.1, C.madera2, [kx + 3.2 + s * 1.2 * Math.cos(0.35), 0.95, kz - 3.5 + s * 1.2 * Math.sin(0.35)], { lados: 8 }); afuera.add(palos.malla())

    // El cielo: un domo con su degradado, nubes que se corren despacio, estrellas y luna.
    const uC = { alto: { value: new THREE.Color() }, bajo: { value: new THREE.Color() } }
    const domo = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 18), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: uC,
      vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 v; uniform vec3 alto, bajo; void main(){ float y = clamp(normalize(v).y * 1.5, 0.0, 1.0); gl_FragColor = vec4(mix(bajo, alto, pow(y, 0.62)), 1.0); }' }))
    domo.renderOrder = -2; escena.add(domo)
    const nubes = new THREE.Group(), no = Obra()
    for (let i = 0; i < 15; i++) { const a = r() * 6.28, R = 105 + r() * 70, x = Math.cos(a) * R, z = Math.sin(a) * R, y = 44 + r() * 26, e = 3.5 + r() * 4.5; for (let k = 0; k < 5; k++) no.bola(e * (0.6 + r() * 0.5), '#ffffff', [x + (k - 2) * e * 0.85, y + r() * e * 0.4, z + r() * e], { lados: 9, esc: [1, 0.66, 1] }) }
    const mn = no.malla({ sombra: false, rugosidad: 1 }); mn.material.fog = false; mn.receiveShadow = false; nubes.add(mn); escena.add(nubes)
    const est = Obra(); for (let i = 0; i < 190; i++) { const a = r() * 6.28, e = 0.12 + r() * 1.25, R = 330; est.bola(0.42 + r() * 0.62, '#ffffff', [Math.cos(a) * Math.cos(e) * R, Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R], { lados: 5 }) }
    est.bola(15, '#fff4d6', [-70, 170, -270], { lados: 24 })
    const estrellas = est.malla({ brillo: 1 }); estrellas.material.fog = false; escena.add(estrellas)
    // La lluvia: trazos que caen alrededor de la cámara.
    const gotas = Obra(); for (let i = 0; i < 420; i++) gotas.caja(0.014, 0.42, 0.014, '#dcecf7', [(r() - 0.5) * 14, r() * 9, (r() - 0.5) * 14], { r: 0 })
    const g1 = gotas.malla({ brillo: 1 }), lluvia = new THREE.Group(), g2 = g1.clone(); g2.position.y = 9; lluvia.add(g1, g2); g1.material.transparent = true; g1.material.opacity = 0.55; escena.add(lluvia)

    // Las luces: el sol (o la luna) con su sombra, el contraluz que recorta a la gente y el ambiente que sale del cielo.
    const sol = new THREE.DirectionalLight('#ffffff', 3); sol.castShadow = true; sol.shadow.mapSize.set(4096, 4096); sol.shadow.bias = -0.0009; sol.shadow.normalBias = 0.06; sol.shadow.radius = 4
    const contra = new THREE.DirectionalLight('#ffffff', 1), relleno = new THREE.DirectionalLight('#ffffff', 0), vela = new THREE.PointLight('#ffb45c', 0, 9, 1.6)
    escena.add(sol, sol.target, contra, contra.target, relleno, relleno.target, vela)
    escena.fog = new THREE.Fog('#ffffff', 50, 200)
    let antesHora = '', antesLugar = ''

    /** Pone el lugar y la hora, y centra la sombra en `foco` con el tamaño de lo que se ve. */
    function poner(lugar, hora, foco, ancho, t, lejos = 6) {
      const L = lugares[lugar], H = HORAS[hora] || HORAS.dia, mas = Math.max(0, lejos - 9)
      // La bruma empieza detrás de lo que se mira: desde el aire o el cerro, el pueblo no se borra.
      escena.fog.near = L.dentro ? 40 : Math.max(H.cerca, lugar === 'cerro' ? 50 : 0) + mas; escena.fog.far = L.dentro ? 90 : Math.max(H.lejos, lugar === 'cerro' ? 170 : 0) + mas * 1.8
      if (antesLugar !== lugar) { afuera.visible = !L.dentro; for (const l of Object.values(lugares)) if (l.grupo) l.grupo.visible = l === L; antesLugar = lugar }
      if (antesHora !== hora + lugar) {
        antesHora = hora + lugar
        uC.alto.value.set(H.alto); uC.bajo.value.set(H.bajo)
        escena.fog.color.set(H.bruma)
        sol.color.set(H.sol); contra.color.set(H.contra || H.cielo)
        const oscuro = hora === 'noche' || hora === 'misterio', sot = lugar === 'sotano'
        sol.intensity = L.dentro ? (sot ? 0.45 : oscuro ? 0.7 : 2.0) : H.fuerza
        if (plan.ambiente) { escena.environment = plan.ambiente(hora + (L.dentro ? '-d' : ''), H, L.dentro); escena.environmentIntensity = L.dentro ? (sot ? 0.32 : oscuro ? 0.62 : 0.85) : H.ambiente }
        contra.intensity = L.dentro ? 0.5 : H.borde
        // La luz del lado de la cámara: que la cara se lea siempre, también de noche.
        relleno.color.set(oscuro ? '#c3d2ff' : '#fff3e2'); relleno.intensity = L.dentro ? 0.5 : oscuro ? 1.05 : 0.5
        vela.intensity = L.dentro && (sot || oscuro) ? 8 : 0
        for (const v of ventanas) v.material.color.set(v === ml ? (oscuro || hora === 'tarde' || hora === 'lluvia' ? '#ffd97a' : '#f4ecd8') : L.dentro ? H.alto : H.ventana).multiplyScalar(oscuro && !L.dentro ? 1.25 : 1)
        mc.material.color.set('#ffffff').lerp(new THREE.Color(H.bruma), 0.45).multiplyScalar(oscuro ? 0.55 : 1)
        mn.material.color.set(H.sol).lerp(new THREE.Color(H.bruma), oscuro ? 0.85 : 0.25)
        estrellas.visible = !!H.estrellas; nubes.visible = hora !== 'noche'; lluvia.visible = !!H.lluvia && !L.dentro
      }
      const s = Math.max(7, Math.min(46, ancho)), de = L.dentro ? [3.2, 5.2, 7] : H.de, k = L.dentro ? 1 : Math.max(1, s / 9)
      sol.position.set(foco[0] + de[0] * k, foco[1] + de[1] * k, foco[2] + de[2] * k); sol.target.position.set(...foco); sol.target.updateMatrixWorld()
      contra.position.set(foco[0] - de[0] * 0.9, foco[1] + 6, foco[2] - 8); contra.target.position.set(...foco); contra.target.updateMatrixWorld()
      const c = sol.shadow.camera; c.left = c.bottom = -s; c.right = c.top = s; c.near = 0.5; c.far = 20 + 34 * k; c.updateProjectionMatrix()
      vela.position.set(foco[0] + 1.1, foco[1] + 1.9 + 0.03 * Math.sin(t * 9), foco[2] + 1.2)
      nubes.rotation.y = t * 0.0035
      lluvia.position.set(foco[0], foco[1] - ((t * 13) % 9), foco[2] + 2)
    }
    return { lugares, poner, afuera, relleno }
  }
  root.MUNDO = { crear, HORAS, arbol, cactus }
})(window)
