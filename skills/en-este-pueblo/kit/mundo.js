// El pueblo: la plaza con su iglesia y su pileta, la calle, el mercado, la casa del narrador, el camino, el mirador del
// cerro y tres sitios por dentro (su cuarto, la tienda y el sótano). Cada lugar se arma alrededor de su punto, con la
// cámara del lado +z: el director solo pide «en la plaza» y los sitios de pararse ya están despejados.
(function (root) {
  const THREE = root.THREE, K = root.K
  const { C, Obra, letrero } = root.TALLER

  // La luz de cada hora: el cielo, el sol y la bruma. Nada de esto se elige por video, solo la hora.
  const HORAS = {
    dia: { alto: '#4fb0ee', bajo: '#fbeccd', sol: '#fff0d2', fuerza: 3.1, de: [9, 15, 10], cielo: '#cfeaff', suelo: '#d8b98a', ambiente: 1.35, bruma: '#dff0f4', cerca: 60, lejos: 230, ventana: '#5f7f96' },
    tarde: { alto: '#5b78c9', bajo: '#ffb877', sol: '#ffbe7a', fuerza: 3.3, de: [-14, 8, 9], cielo: '#ffd9c0', suelo: '#b5785a', ambiente: 1.05, bruma: '#ffcf9f', cerca: 45, lejos: 200, ventana: '#ffd36b' },
    noche: { alto: '#0d1236', bajo: '#33407e', sol: '#a9bdff', fuerza: 2.7, de: [-6, 10, 13], cielo: '#a9b7f5', suelo: '#565a90', ambiente: 1.9, bruma: '#262f63', cerca: 28, lejos: 150, ventana: '#ffcf5c', estrellas: true },
    misterio: { alto: '#1a2338', bajo: '#5a6f7c', sol: '#cfe4f0', fuerza: 2.0, de: [6, 11, 11], cielo: '#a3bccb', suelo: '#46525c', ambiente: 1.35, bruma: '#50656f', cerca: 9, lejos: 58, ventana: '#e8b84a' },
    lluvia: { alto: '#5e6e80', bajo: '#a8b5bf', sol: '#dfe8f2', fuerza: 1.2, de: [5, 15, 9], cielo: '#b9c7d6', suelo: '#6d6a66', ambiente: 1.15, bruma: '#97a6b2', cerca: 18, lejos: 110, ventana: '#ffd98a', lluvia: true }
  }

  const ventanas = [] // mallas de vidrio que se encienden de noche

  function casa(o, v, r) {
    const { x = 0, z = 0, w = 4.6, h = 3.4, d = 4.6, color, gira = 0 } = v
    const g = new THREE.Object3D(); g.position.set(x, 0, z); g.rotation.y = gira; g.updateMatrixWorld()
    const p = (a, b, c) => { const q = new THREE.Vector3(a, b, c).applyMatrix4(g.matrixWorld); return [q.x, q.y, q.z] }
    const en = (extra) => Object.assign({ rot: [0, gira, 0] }, extra)
    const fz = d / 2
    o.caja(w, h, d, color, p(0, h / 2, 0), en({ r: 0.09, ao: 0.28 }))
    o.caja(w + 0.08, 0.5, d + 0.08, v.zocalo || C.piedra2, p(0, 0.25, 0), en({ r: 0.05 }))
    o.techo(d + 1.0, 1.05 + r() * 0.5, w + 0.7, r() < 0.5 ? C.teja : C.teja2, p(0, h - 0.02, 0), { rot: [0, gira + Math.PI / 2, 0], ao: 0.25 })
    // La puerta con su marco y las ventanas con sus postigos y sus flores.
    const px = v.tienda ? 0 : (r() < 0.5 ? -1 : 1) * w * 0.22, cp = r() < 0.5 ? C.madera2 : [C.turquesa, C.azul, C.verde][Math.floor(r() * 3)]
    o.caja(1.28, 2.2, 0.16, C.crema, p(px, 1.1, fz), en({ r: 0.04 }))
    o.caja(1.0, 2.02, 0.2, v.puerta || cp, p(px, 1.01, fz + 0.02), en({ r: 0.04 }))
    o.bola(0.055, C.oro, p(px + 0.36, 1.0, fz + 0.15), { lados: 7 })
    const sitios = v.tienda ? [[-w * 0.36, 1.35], [w * 0.36, 1.35]] : [[-px * 1.15, 1.45]]
    if (h > 4.4) sitios.push([-w * 0.24, 3.55], [w * 0.24, 3.55])
    for (const [a, b] of sitios) {
      o.caja(1.06, 1.06, 0.14, C.crema, p(a, b, fz), en({ r: 0.03 }))
      v.vidrio.caja(0.8, 0.8, 0.1, '#ffffff', p(a, b, fz + 0.045), en({ r: 0 }))
      o.caja(0.06, 0.8, 0.05, C.crema, p(a, b, fz + 0.1), en({ r: 0 })).caja(0.8, 0.06, 0.05, C.crema, p(a, b, fz + 0.1), en({ r: 0 }))
      if (!v.tienda) for (const s of [-1, 1]) o.caja(0.3, 0.98, 0.07, cp, p(a + s * 0.68, b, fz + 0.05), en({ r: 0.02 }))
      if (r() < 0.75) {
        o.caja(1.0, 0.18, 0.26, C.madera, p(a, b - 0.62, fz + 0.16), en({ r: 0.03 }))
        for (let i = 0; i < 4; i++) o.bola(0.115, i % 2 ? C.pasto2 : [C.rosa, C.rojo, C.amarillo][Math.floor(r() * 3)], p(a - 0.34 + i * 0.23, b - 0.49, fz + 0.2), { lados: 7 })
      }
    }
    if (h > 4.4) { // el balcón
      o.caja(w * 0.86, 0.12, 0.8, C.madera2, p(0, 2.72, fz + 0.38), en({ r: 0.03 })).caja(w * 0.86, 0.08, 0.08, C.madera, p(0, 3.28, fz + 0.74), en({ r: 0.02 }))
      for (let i = 0; i < 7; i++) o.caja(0.06, 0.52, 0.06, C.madera, p(-w * 0.4 + (i * w * 0.8) / 6, 3.02, fz + 0.74), en({ r: 0 }))
    }
    if (v.tienda) { // el toldo a rayas
      for (let i = 0; i < 8; i++) o.caja((w * 0.94) / 8, 0.07, 1.15, i % 2 ? C.blanco : v.tienda, p(-w * 0.47 + (w * 0.94 * (i + 0.5)) / 8, 2.5, fz + 0.5), { rot: [0.34, gira, 0], r: 0.02 })
    }
    return p
  }

  function arbol(o, x, z, e = 1, r = K.rng(x * 7 + z)) {
    o.cilindro(0.13 * e, 0.2 * e, 1.5 * e, C.madera2, [x, 0.75 * e, z], { lados: 8, ao: 0.3 })
    for (const [a, b, c, s] of [[0, 1.95, 0, 0.82], [0.45, 1.65, 0.2, 0.58], [-0.42, 1.72, 0.12, 0.56], [0.05, 1.7, -0.45, 0.58], [0.1, 2.45, 0, 0.52]])
      o.bola(s * e, C.pasto2, [x + a * e, b * e, z + c * e], { lados: 9, tono: (r() - 0.4) * 0.28, ao: 0.42 })
  }
  function cactus(o, x, z, e = 1) {
    o.cilindro(0.17 * e, 0.19 * e, 1.7 * e, '#5aa469', [x, 0.85 * e, z], { lados: 9, ao: 0.3 }).bola(0.17 * e, '#5aa469', [x, 1.7 * e, z], { lados: 9 })
    for (const s of [-1, 1]) o.caja(0.42 * e, 0.17 * e, 0.17 * e, '#5aa469', [x + s * 0.3 * e, (0.9 + s * 0.12) * e, z], { r: 0.07 }).cilindro(0.09 * e, 0.09 * e, 0.5 * e, '#5aa469', [x + s * 0.46 * e, (1.14 + s * 0.12) * e, z], { lados: 8 }).bola(0.09 * e, C.rosa, [x + s * 0.46 * e, (1.42 + s * 0.12) * e, z], { lados: 7 })
  }
  const farol = (o, luz, x, z) => {
    o.cilindro(0.06, 0.09, 2.7, '#33363f', [x, 1.35, z], { lados: 8 }).caja(0.34, 0.07, 0.34, '#33363f', [x, 2.72, z], { r: 0.02 }).cono(0.28, 0.24, '#33363f', [x, 3.24, z], { lados: 4, rot: [0, Math.PI / 4, 0] })
    luz.caja(0.25, 0.36, 0.25, '#ffffff', [x, 2.94, z], { r: 0.03 })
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
    o.caja(2.5, 0.86, 0.95, C.madera, p(0, 0.43, 0), en({ r: 0.04, ao: 0.3 })).caja(2.7, 0.1, 1.15, C.crema, p(0, 0.9, 0), en({ r: 0.03 }))
    for (const [a, c] of [[-1.25, 0.5], [1.25, 0.5], [-1.25, -0.5], [1.25, -0.5]]) o.cilindro(0.05, 0.05, 2.5, C.madera2, p(a, 1.25, c), { lados: 7 })
    for (let i = 0; i < 7; i++) o.caja(0.41, 0.07, 1.75, i % 2 ? C.blanco : color, p(-1.23 + i * 0.41, 2.5, 0.1), { rot: [0.2, gira, 0], r: 0.02 })
    const frutas = [C.rojo, '#ff9d3c', C.amarillo, C.verde, C.lila]
    for (let k = 0; k < 3; k++) {
      o.caja(0.72, 0.16, 0.8, C.madera2, p(-0.84 + k * 0.84, 1.02, 0), en({ r: 0.03 }))
      const c = frutas[Math.floor(r() * 5)]
      for (let i = 0; i < 9; i++) o.bola(0.115, c, p(-1.07 + k * 0.84 + (i % 3) * 0.23, 1.16 + (i > 5 ? 0.05 : 0), -0.24 + Math.floor(i / 3) * 0.24), { lados: 7, tono: (r() - 0.5) * 0.2 })
    }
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
    const colores = [C.adobe, C.turquesa, C.coral, C.amarillo, C.azul, C.rosa, C.verde, C.lila, C.crema]
    let ic = Math.floor(r() * 9); const color = () => colores[ic++ % 9]
    // Cada lugar en su propia malla: la cámara y la sombra solo dibujan los que se ven, no el pueblo entero.
    const vidrio = Obra(), luz = Obra(), suelo = Obra(), barrios = []
    const barrio = () => (barrios.push(Obra()), barrios.at(-1))
    let grande = barrio()

    // El suelo y los cerros de alrededor.
    suelo.pon(new THREE.CircleGeometry(260, 48), C.pasto, [0, -0.03, 0], { rot: [-Math.PI / 2, 0, 0] })
    for (let i = 0; i < 46; i++) { const a = r() * 6.28, R = 20 + r() * 120; suelo.pon(new THREE.CircleGeometry(2 + r() * 7, 14), C.pasto2, [Math.cos(a) * R, -0.02 + i * 0.0002, Math.sin(a) * R], { rot: [-Math.PI / 2, 0, 0], tono: (r() - 0.5) * 0.16 }) }
    const cerros = Obra(), ruido = K.noise(7)
    for (let i = 0; i < 26; i++) {
      const lejos = i % 2, a = (i / 26) * 6.283 + r() * 0.16, R = (lejos ? 235 : 178) + r() * 22, h = (lejos ? 62 : 30) + r() * (lejos ? 34 : 20), ancho = h * (1.15 + r() * 0.5)
      const g = new THREE.CylinderGeometry(ancho * 0.025, ancho, h, 30, 12, true), v = g.attributes.position
      for (let j = 0; j < v.count; j++) {
        const y = K.clamp(v.getY(j) / h + 0.5), an = Math.atan2(v.getZ(j), v.getX(j)), k = 1 + 0.42 * ruido.fbm(Math.cos(an) * 1.7 + i * 3, Math.sin(an) * 1.7, y * 2.2, 3)
        v.setXYZ(j, v.getX(j) * k, (y < 0.02 ? 0 : (1 - Math.pow(1 - y, 1.25)) * (0.86 + 0.14 * k)) * h - h / 2, v.getZ(j) * k)
      }
      g.computeVertexNormals()
      cerros.pon(g, lejos ? C.cerro2 : C.cerro, [Math.cos(a) * R, h / 2 - 2, Math.sin(a) * R], { rot: [0, r() * 6, 0], tono: (r() - 0.5) * 0.12 })
    }

    // ---- la plaza (0, 0)
    suelo.pon(new THREE.CircleGeometry(15.9, 44), C.piedra2, [0, 0.008, -2], { rot: [-Math.PI / 2, 0, 0], tono: -0.12 })
    for (let i = 0; i < 9; i++) suelo.pon(new THREE.RingGeometry(i * 1.75, i * 1.75 + 1.68, 40), i % 2 ? C.piedra : C.piedra2, [0, 0.012, -2], { rot: [-Math.PI / 2, 0, 0], tono: i % 3 ? 0 : 0.05 })
    suelo.caja(4.4, 0.02, 60, C.tierra, [0, 0.0, 40], { r: 0 }).caja(110, 0.02, 4.2, C.tierra, [0, -0.002, 9], { r: 0 })
    // la pileta
    grande.cilindro(1.75, 1.85, 0.5, C.piedra2, [0, 0.25, -6.2], { lados: 24, ao: 0.3 }).cilindro(1.52, 1.52, 0.06, C.agua, [0, 0.49, -6.2], { lados: 24 }).cilindro(0.2, 0.3, 1.3, C.piedra, [0, 0.95, -6.2], { lados: 12 }).cilindro(0.75, 0.3, 0.26, C.piedra2, [0, 1.62, -6.2], { lados: 18 }).cilindro(0.64, 0.64, 0.04, C.agua, [0, 1.75, -6.2], { lados: 18 }).bola(0.2, C.piedra, [0, 1.95, -6.2])
    // la iglesia
    const iz = -19.5
    grande.caja(8.2, 6.2, 9, C.crema, [0, 3.1, iz - 1], { r: 0.1, ao: 0.22 }).techo(9.2, 2.3, 9.4, C.teja, [0, 6.15, iz - 1], { ao: 0.2 }).caja(8.5, 0.6, 9.3, C.coral, [0, 0.3, iz - 1], { r: 0.05 })
    for (const s of [-1, 1]) {
      grande.caja(2.5, 9.2, 2.5, C.crema, [s * 4.6, 4.6, iz + 3], { r: 0.1, ao: 0.2 }).caja(2.8, 0.34, 2.8, C.coral, [s * 4.6, 6.3, iz + 3], { r: 0.05 }).caja(2.8, 0.34, 2.8, C.coral, [s * 4.6, 9.2, iz + 3], { r: 0.05 }).cono(1.75, 2.0, C.teja, [s * 4.6, 10.35, iz + 3], { lados: 4, rot: [0, Math.PI / 4, 0] }).bola(0.2, C.oro, [s * 4.6, 11.4, iz + 3])
      grande.caja(1.1, 1.7, 0.2, '#4a3a4a', [s * 4.6, 7.75, iz + 4.2], { r: 0.08 }).bola(0.4, C.oro, [s * 4.6, 7.7, iz + 4.2], { esc: [1, 1, 0.6] })
      vidrio.caja(0.7, 1.4, 0.1, '#ffffff', [s * 2.2, 3.9, iz + 3.52], { r: 0 })
    }
    grande.caja(2.3, 3.2, 0.3, C.piedra2, [0, 1.6, iz + 3.5], { r: 0.1 }).caja(1.8, 2.8, 0.34, C.madera2, [0, 1.4, iz + 3.53], { r: 0.1 }).aro(0.85, 0.12, C.coral, [0, 4.9, iz + 3.55]).caja(5, 0.24, 1.6, C.piedra2, [0, 0.12, iz + 4.4], { r: 0.04 })
    vidrio.pon(new THREE.CircleGeometry(0.76, 20), '#ffffff', [0, 4.9, iz + 3.56])
    // las casas que la rodean; una es la tienda, con el nombre de la marca si el producto lo tiene
    const alturas = () => (r() < 0.45 ? 5.2 : 3.5)
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
      const tienda = s > 0 && i === 2 ? (marca?.color || C.coral) : s < 0 && i === 3 ? C.azul : undefined
      casa(grande, { x: s * 13, z: -15 + i * 5.2, w: 4.9, h: tienda ? 3.6 : alturas(), gira: -s * Math.PI / 2, color: color(), vidrio, tienda }, r)
    }
    for (const x of [-10.5, -5.4, 5.4, 10.5]) casa(grande, { x, z: 15.5, w: 4.7, h: alturas(), gira: Math.PI, color: color(), vidrio }, r)
    for (const [x, z] of [[-8.2, -11.5], [8.2, -11.5], [-8.6, 5.5], [8.6, 5.5], [-7.6, -4], [7.6, -4]]) { arbol(grande, x, z, 1.05); grande.cilindro(0.85, 0.9, 0.26, C.piedra2, [x, 0.13, z], { lados: 16 }) }
    for (const [x, z] of [[-4.6, -9.6], [4.6, -9.6], [-6.2, 1.4], [6.2, 1.4]]) farol(grande, luz, x, z)
    for (const [x, z, g] of [[-5.4, -7.2, 0.7], [5.4, -7.2, -0.7]]) grande.caja(1.7, 0.1, 0.5, C.madera, [x, 0.5, z], { r: 0.03, rot: [0, g, 0] }).caja(1.7, 0.42, 0.09, C.madera, [x - Math.sin(g) * 0.24, 0.82, z - Math.cos(g) * 0.24], { r: 0.03, rot: [0, g, 0] }).caja(1.3, 0.46, 0.3, '#33363f', [x, 0.23, z], { r: 0.02, rot: [0, g, 0] })
    banderines(grande, [-10.6, 5.0, -9], [10.6, 5.0, -9], 22, 1.0); banderines(grande, [-10.6, 4.9, -1], [10.6, 4.9, -4], 22, 1.0)
    lugares.plaza = { o: [0, 0, 0], corro: corro(3.6, -1.2), hondo: 9, lado: 7.5 }

    // ---- la calle (62, 0): se aleja hacia los cerros
    grande = barrio()
    const cx = 62
    suelo.caja(6.2, 0.05, 74, C.piedra, [cx, 0.0, -14], { r: 0 }).caja(1.6, 0.14, 74, C.piedra2, [cx - 3.7, 0.03, -14], { r: 0 }).caja(1.6, 0.14, 74, C.piedra2, [cx + 3.7, 0.03, -14], { r: 0 })
    for (let i = 0; i < 60; i++) suelo.caja(0.7 + r() * 0.4, 0.02, 0.4, C.piedra2, [cx + (r() - 0.5) * 5.6, 0.03, 18 - i * 1.15], { r: 0, tono: (r() - 0.5) * 0.12 })
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
      const z = 14 - i * 5.1, t = (i === 3 && s > 0) || (i === 5 && s < 0)
      casa(grande, { x: cx + s * 7.0, z, w: 4.9, h: t ? 3.6 : alturas(), gira: -s * Math.PI / 2, color: color(), vidrio, tienda: t ? (s > 0 ? marca?.color || C.verde : C.rosa) : undefined }, r)
    }
    for (let i = 0; i < 5; i++) { farol(grande, luz, cx + (i % 2 ? 3.6 : -3.6), 8 - i * 8.5); banderines(grande, [cx - 4.6, 4.9, 4 - i * 7.5], [cx + 4.6, 4.9, 2 - i * 7.5], 11, 0.75) }
    lugares.calle = { o: [cx, 0, 0], corro: lados(1.65, -0.5), hondo: 14, lado: 3.7 }

    // ---- el mercado (-62, 0)
    grande = barrio()
    const mx = -62, toldos = [C.coral, C.turquesa, C.amarillo, C.azul, C.rosa, C.verde]
    suelo.caja(16, 0.04, 44, C.tierra, [mx, 0, -8], { r: 0 })
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) puestoDe(grande, mx + s * 4.1, 3.4 - i * 4.0, -s * Math.PI / 2, toldos[(i * 2 + (s > 0 ? 1 : 0)) % 6], r)
    for (let i = 0; i < 6; i++) casa(grande, { x: mx - 13 + i * 5.2, z: -27, w: 4.9, h: alturas(), gira: 0, color: color(), vidrio }, r)
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) casa(grande, { x: mx + s * 10.5, z: 6 - i * 7, w: 5.4, h: alturas(), gira: -s * Math.PI / 2, color: color(), vidrio }, r)
    banderines(grande, [mx - 6, 4.3, -3], [mx + 6, 4.3, -5], 13, 0.8); banderines(grande, [mx - 6, 4.3, -12], [mx + 6, 4.3, -10], 13, 0.8)
    lugares.mercado = { o: [mx, 0, 0], corro: lados(1.6, -0.8, 1.3), hondo: 12, lado: 2.5 }

    // ---- la casa del narrador (0, 60)
    grande = barrio()
    const hz = 58
    suelo.caja(2, 0.05, 12, C.piedra, [0, 0, hz + 4], { r: 0 }).caja(60, 0.04, 4.5, C.tierra, [0, 0, hz + 9.5], { r: 0 })
    casa(grande, { x: 0, z: hz - 3.4, w: 6.2, h: 3.5, d: 5, color: C.turquesa, vidrio, puerta: C.coral }, () => 0.62)
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) grande.caja(0.16, 0.8, 0.09, C.blanco, [s * (1.7 + i * 0.62), 0.4, hz + 2.6], { r: 0.03 })
      grande.caja(3.6, 0.09, 0.06, C.blanco, [s * 3.25, 0.55, hz + 2.6], { r: 0.02 })
      for (let i = 0; i < 6; i++) grande.bola(0.17, [C.rosa, C.amarillo, C.rojo][i % 3], [s * (1.7 + i * 0.55), 0.32, hz + 1.9 + (i % 2) * 0.3], { lados: 8 }).cilindro(0.025, 0.025, 0.3, C.pasto2, [s * (1.7 + i * 0.55), 0.14, hz + 1.9 + (i % 2) * 0.3], { lados: 5 })
      casa(grande, { x: s * 9.6, z: hz - 4, w: 5.2, h: alturas(), color: color(), vidrio }, r); arbol(grande, s * 5.4, hz - 0.4, 1.15)
    }
    for (let i = 0; i < 7; i++) casa(grande, { x: -18 + i * 6, z: hz - 13, w: 5, h: 5.2, color: color(), vidrio }, r)
    grande.cilindro(0.05, 0.05, 1, C.madera2, [1.9, 0.5, hz + 3.3], { lados: 7 }).caja(0.34, 0.3, 0.5, C.rojo, [1.9, 1.1, hz + 3.3], { r: 0.08 })
    lugares.casa = { o: [0, 0, hz + 3.4], corro: corro(2.9, -0.4, 0.42, 1.58), hondo: 5, lado: 6 }

    // ---- el camino de las afueras (-70, 70), con su letrero de bienvenida
    grande = barrio()
    const kx = -70, kz = 70
    suelo.caja(4.6, 0.05, 90, C.tierra, [kx, 0, kz - 20], { r: 0 })
    for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1, x = kx + s * (3.6 + r() * 9), z = kz + 8 - i * 1.9; r() < 0.42 ? cactus(grande, x, z, 0.9 + r() * 0.7) : r() < 0.6 ? arbol(grande, x, z, 0.8 + r() * 0.7) : grande.bola(0.5 + r() * 0.5, C.piedra2, [x, 0.2, z], { lados: 7, esc: [1.3, 0.8, 1] }) }
    for (let i = 0; i < 9; i++) grande.caja(0.12, 0.9, 0.12, C.madera2, [kx - 2.9, 0.45, kz + 5 - i * 3.2], { r: 0.02 }).caja(0.07, 0.08, 3.2, C.madera, [kx - 2.9, 0.72, kz + 3.4 - i * 3.2], { r: 0.01 })
    lugares.camino = { o: [kx, 0, kz], corro: lados(1.55, -0.6, 1.3), hondo: 14, lado: 2.7 }

    // ---- el mirador del cerro (0, 118): el pueblo entero abajo
    grande = barrio()
    const vz = 118, vy = 15
    suelo.pon(new THREE.SphereGeometry(22, 30, 16, 0, 6.3, 0, 1.5), C.pasto2, [0, vy - 15.07, vz + 5], { esc: [1.25, 0.685, 0.95], ao: 0.3 })
    grande.caja(1.9, 0.1, 0.55, C.madera, [-1.9, vy + 0.52, vz + 0.4], { r: 0.03 }).caja(1.5, 0.5, 0.3, C.piedra2, [-1.9, vy + 0.25, vz + 0.4], { r: 0.03 })
    const alto = Obra(); arbol(alto, 0, 0, 1.4)
    const ar = alto.malla(); ar.position.set(3.6, vy - 0.25, vz - 0.6); afuera.add(ar)
    lugares.cerro = { o: [0, vy, vz], corro: corro(2.6, 0.2, 0.42, 1.58), hondo: 40, lado: 3 }

    // ---- por dentro: tres cajas abiertas del lado de la cámara
    const cuarto = (nombre, x, w, h, d, pared, piso) => {
      const g = new THREE.Group(), o = Obra(); g.position.set(x, 0, 0)
      // Las paredes y el piso siguen hacia la cámara: que nunca se vea dónde acaba el cuarto.
      const L = d + 9, z = L / 2 - d / 2
      o.caja(w, 0.12, L, piso, [0, -0.06, z], { r: 0 }).caja(w, h + 2, 0.16, pared, [0, h / 2 + 1, -d / 2], { r: 0 }).caja(0.16, h + 2, L, pared, [-w / 2, h / 2 + 1, z], { r: 0, tono: -0.06 }).caja(0.16, h + 2, L, pared, [w / 2, h / 2 + 1, z], { r: 0, tono: -0.06 })
      escena.add(g); g.visible = false
      return { g, o, cierra: (extra) => { g.add(o.malla()); (extra || []).forEach((m) => g.add(m)); lugares[nombre] = Object.assign({ o: [x, 0, 0], grupo: g, dentro: true }, lugares[nombre]) } }
    }
    { // el cuarto del narrador
      const q = cuarto('cuarto', 260, 6.4, 3.5, 5.6, '#7fc4cf', C.madera), o = q.o, v = Obra(), p = Obra()
      for (let i = 0; i < 9; i++) o.caja(0.03, 0.01, 14.6, C.madera2, [-2.8 + i * 0.7, 0.008, 4.5], { r: 0 })
      o.caja(6.4, 0.2, 0.06, C.crema, [0, 0.1, -2.7], { r: 0 }).pon(new THREE.CircleGeometry(1.35, 28), C.coral, [0, 0.014, 0.5], { rot: [-Math.PI / 2, 0, 0] }).pon(new THREE.CircleGeometry(1.0, 28), C.crema, [0, 0.018, 0.5], { rot: [-Math.PI / 2, 0, 0] })
      // la cama
      o.caja(1.55, 0.34, 2.5, C.madera2, [-2.25, 0.3, -1.35], { r: 0.05 }).caja(1.5, 0.26, 2.4, C.blanco, [-2.25, 0.56, -1.35], { r: 0.1, seg: 2 }).caja(1.55, 0.2, 1.6, C.azul, [-2.25, 0.66, -0.95], { r: 0.08, seg: 2 }).caja(1.55, 1.1, 0.14, C.madera2, [-2.25, 0.62, -2.6], { r: 0.06 }).caja(0.95, 0.2, 0.5, C.blanco, [-2.25, 0.76, -2.2], { r: 0.09, seg: 2 })
      // el escritorio con su silla y su lámpara
      // El escritorio mira a la cámara: a quien trabaja se le ve la cara, no la espalda.
      o.caja(2.0, 0.1, 0.8, C.madera2, [1.5, 0.95, -0.85], { r: 0.03 })
      for (const [a, b] of [[0.6, -1.15], [2.4, -1.15], [0.6, -0.55], [2.4, -0.55]]) o.caja(0.1, 0.95, 0.1, C.madera2, [a, 0.47, b], { r: 0.02 })
      o.cilindro(0.14, 0.18, 0.06, '#33363f', [0.72, 1.03, -0.95], { lados: 14 }).cilindro(0.02, 0.02, 0.5, '#33363f', [0.72, 1.28, -0.95], { lados: 6 }).cono(0.22, 0.26, C.amarillo, [0.72, 1.57, -0.95], { lados: 16 })
      // la ventana, los afiches y la repisa
      o.caja(1.75, 1.55, 0.1, C.crema, [0.05, 2.1, -2.68], { r: 0.03 }); v.caja(1.5, 1.3, 0.06, '#ffffff', [0.05, 2.1, -2.62], { r: 0 }); o.caja(0.07, 1.3, 0.06, C.crema, [0.05, 2.1, -2.57], { r: 0 }).caja(1.5, 0.07, 0.06, C.crema, [0.05, 2.1, -2.57], { r: 0 })
      o.caja(0.7, 0.95, 0.04, C.amarillo, [2.45, 2.55, -2.7], { r: 0.01 }).caja(0.34, 0.34, 0.05, C.rojo, [2.45, 2.62, -2.68], { r: 0.1 }).caja(1.0, 0.07, 0.3, C.madera2, [-2.2, 2.35, -2.6], { r: 0.02 })
      for (let i = 0; i < 6; i++) o.caja(0.11, 0.3 + (i % 3) * 0.06, 0.2, colores[(i * 2) % 9], [-2.6 + i * 0.14, 2.55 + (i % 3) * 0.03, -2.6], { r: 0.01 })
      o.caja(0.6, 0.16, 0.5, C.verde, [1.5, 0.76, -1.75], { r: 0.06, seg: 2 }).caja(0.6, 0.8, 0.12, C.verde, [1.5, 1.2, -2.02], { r: 0.06, seg: 2 }).caja(0.12, 0.7, 0.12, '#33363f', [1.5, 0.35, -1.75], { r: 0.02 })
      const vm = v.malla({ brillo: 1 }); ventanas.push(vm)
      lugares.cuarto = { corro: corro(1.9, 0.2, 0.44, 1.56), hondo: 2.4, tope: [2.9, 2.6], mesa: [1.18, 1.0, -0.78], silla: [1.5, 0.84, -1.72], cama: [-2.25, 0.62, -1.08] }
      q.cierra([vm])
    }
    { // la tienda del pueblo, por dentro
      const q = cuarto('tienda', 300, 6.6, 3.6, 5.6, '#f7dba0', '#c98f5a'), o = q.o
      for (let y = 0; y < 3; y++) {
        o.caja(5.8, 0.09, 0.5, C.madera2, [0, 1.15 + y * 0.72, -2.5], { r: 0.02 })
        for (let i = 0; i < 15; i++) { const c = colores[Math.floor(r() * 9)], x = -2.65 + i * 0.38; r() < 0.5 ? o.cilindro(0.11, 0.11, 0.34, c, [x, 1.37 + y * 0.72, -2.45], { lados: 10 }) : o.caja(0.25, 0.34 + r() * 0.14, 0.2, c, [x, 1.4 + y * 0.72, -2.45], { r: 0.03 }) }
      }
      o.caja(3.6, 1.0, 0.8, marca?.color || C.coral, [0, 0.5, -1.25], { r: 0.05, ao: 0.3 }).caja(3.8, 0.1, 1.0, C.crema, [0, 1.04, -1.25], { r: 0.03 })
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) o.caja(0.8, 0.55, 0.7, C.madera, [s * 2.7, 0.28 + (i === 2 ? 0.56 : 0), -1.2 + (i % 2) * 0.85], { r: 0.04 })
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

    // Las luces: el sol (o la luna) con su sombra, y el cielo que llena lo que queda a la sombra.
    const sol = new THREE.DirectionalLight('#ffffff', 3); sol.castShadow = true; sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.03; sol.shadow.radius = 3
    const hemi = new THREE.HemisphereLight('#ffffff', '#888888', 1), vela = new THREE.PointLight('#ffb45c', 0, 9, 1.6)
    escena.add(sol, sol.target, hemi, vela)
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
        sol.color.set(H.sol); hemi.color.set(H.cielo); hemi.groundColor.set(H.suelo)
        const oscuro = hora === 'noche' || hora === 'misterio', sot = lugar === 'sotano'
        sol.intensity = L.dentro ? (sot ? 0.45 : oscuro ? 0.7 : 2.0) : H.fuerza
        hemi.intensity = L.dentro ? (sot ? 0.5 : oscuro ? 0.62 : 1.45) : H.ambiente
        vela.intensity = L.dentro && (sot || oscuro) ? 16 : 0
        for (const v of ventanas) v.material.color.set(v === ml ? (oscuro || hora === 'tarde' || hora === 'lluvia' ? '#ffd97a' : '#f4ecd8') : L.dentro ? H.alto : H.ventana).multiplyScalar(oscuro && !L.dentro ? 1.25 : 1)
        mc.material.color.set('#ffffff').lerp(new THREE.Color(H.bruma), 0.45).multiplyScalar(oscuro ? 0.55 : 1)
        mn.material.color.set(H.sol).lerp(new THREE.Color(H.bruma), oscuro ? 0.85 : 0.25)
        estrellas.visible = !!H.estrellas; nubes.visible = hora !== 'noche'; lluvia.visible = !!H.lluvia && !L.dentro
      }
      const s = Math.max(7, Math.min(46, ancho)), de = L.dentro ? [3.5, 7, 7] : H.de, k = L.dentro ? 1 : Math.max(1, s / 9)
      sol.position.set(foco[0] + de[0] * k, foco[1] + de[1] * k, foco[2] + de[2] * k); sol.target.position.set(...foco); sol.target.updateMatrixWorld()
      const c = sol.shadow.camera; c.left = c.bottom = -s; c.right = c.top = s; c.near = 0.5; c.far = 20 + 34 * k; c.updateProjectionMatrix()
      vela.position.set(foco[0] + 1.1, foco[1] + 1.9 + 0.03 * Math.sin(t * 9), foco[2] + 1.2)
      nubes.rotation.y = t * 0.0035
      lluvia.position.set(foco[0], foco[1] - ((t * 13) % 9), foco[2] + 2)
    }
    return { lugares, poner, afuera }
  }
  root.MUNDO = { crear, HORAS, arbol, cactus }
})(window)
