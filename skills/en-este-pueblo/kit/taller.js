// El taller del pueblo: los colores y las piezas con que se arma todo (casas, gente y cosas). Formas de juguete de madera
// pintada: cantos redondeados, un color liso por pieza y la base un poco más oscura, como si le faltara luz al suelo.
// Es un diseño propio: ni los muñecos ni las casas son los de ningún juego.
(function (root) {
  const THREE = root.THREE, K = root.K

  const C = {
    cielo: '#6cc4f5', horizonte: '#fdeccb', pasto: '#86c564', pasto2: '#6fb255', tierra: '#d9b27c', piedra: '#d8cbb4', piedra2: '#c4b59b',
    adobe: '#f6e4c4', turquesa: '#2fb3a8', coral: '#f4765f', amarillo: '#f9c23c', azul: '#3f7fe0', rosa: '#f08fb4', verde: '#58b368', lila: '#9b82d8', crema: '#fff3da',
    teja: '#cf5b3c', teja2: '#b84c31', madera: '#a86b3c', madera2: '#7d4a27', vidrio: '#9fdcf2', blanco: '#fffaf0', negro: '#2a2530', gris: '#8d8f9c', rojo: '#e5484d',
    oro: '#ffc933', plata: '#cfd6e2', agua: '#58c1ee', nieve: '#ffffff', cerro: '#8fb873', cerro2: '#7a9d8d', noche: '#1b2350'
  }
  const PIEL = { clara: '#f8cfa8', trigo: '#e8b182', canela: '#c98a5b', morena: '#9c623c' }

  // Una obra junta muchas piezas en una sola malla con el color en sus vértices: el pueblo entero son pocas llamadas.
  function Obra() {
    const partes = []
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color()
    /** Suma una geometría con su color. `o`: pos, rot, esc, ao (cuánto oscurece abajo, 0..1), tono (variación). */
    function pon(geo, color, pos = [0, 0, 0], o = {}) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone()
      const r = o.rot || [0, 0, 0], s = o.esc == null ? [1, 1, 1] : typeof o.esc === 'number' ? [o.esc, o.esc, o.esc] : o.esc
      g.computeBoundingBox()
      const y0 = g.boundingBox.min.y, alto = Math.max(1e-3, g.boundingBox.max.y - y0)
      const n = g.attributes.position.count, col = new Float32Array(n * 3)
      c.set(color)
      if (o.tono) c.multiplyScalar(1 + o.tono)
      for (let i = 0; i < n; i++) {
        const k = o.ao ? 1 - o.ao * Math.pow(1 - (g.attributes.position.getY(i) - y0) / alto, 2.2) : 1
        col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3))
      m.compose(new THREE.Vector3(...pos), q.setFromEuler(e.set(...r)), new THREE.Vector3(...s))
      g.applyMatrix4(m)
      partes.push(g)
      return api
    }
    const api = {
      pon,
      // Un canto de tres centésimas no se ve: la caja lisa son 12 triángulos en vez de 108, y el pueblo tiene miles.
      caja: (w, h, d, color, pos, o = {}) => pon((o.r ?? Math.min(w, h, d) * 0.12) <= 0.03 && !o.seg ? new THREE.BoxGeometry(w, h, d) : K.roundedBox(w, h, d, o.r ?? Math.min(w, h, d) * 0.12, o.seg || 1), color, pos, o),
      cilindro: (r1, r2, h, color, pos, o = {}) => pon(new THREE.CylinderGeometry(r1, r2, h, o.lados || 16), color, pos, o),
      cono: (r, h, color, pos, o = {}) => pon(new THREE.ConeGeometry(r, h, o.lados || 16), color, pos, o),
      bola: (r, color, pos, o = {}) => pon(new THREE.SphereGeometry(r, o.lados || 14, o.lados ? Math.round(o.lados * 0.7) : 10), color, pos, o),
      aro: (r, t, color, pos, o = {}) => pon(new THREE.TorusGeometry(r, t, 8, o.lados || 22, o.arco || Math.PI * 2), color, pos, o),
      /** Un prisma triangular (un techo a dos aguas): `w` a lo ancho, `h` de alto, `d` de fondo. */
      techo: (w, h, d, color, pos, o = {}) => {
        const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath()
        const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1 })
        g.translate(0, 0, -d / 2)
        return pon(g, color, pos, o)
      },
      /** La malla de todo lo puesto. `o`: rugosidad, brillo (emite su propio color), sombra. */
      malla(o = {}) {
        let n = 0
        for (const g of partes) n += g.attributes.position.count
        const g = new THREE.BufferGeometry()
        for (const nombre of ['position', 'normal', 'color']) {
          const a = new Float32Array(n * 3); let d = 0
          for (const p of partes) { a.set(p.attributes[nombre].array, d); d += p.attributes[nombre].array.length }
          g.setAttribute(nombre, new THREE.BufferAttribute(a, 3))
        }
        const mat = o.brillo
          ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
          : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.rugosidad ?? 0.62, metalness: o.metal ?? 0 })
        if (o.brillo) mat.color.setScalar(o.brillo === true ? 1 : o.brillo)
        const malla = new THREE.Mesh(g, mat)
        malla.castShadow = o.sombra !== false && !o.brillo; malla.receiveShadow = !o.brillo
        return malla
      },
      vacia: () => !partes.length
    }
    return api
  }

  /** Un letrero con texto que se lee: su tabla y sus letras. `alto` es el de la letra. */
  function letrero(texto, o = {}) {
    const g = new THREE.Group()
    const lineas = String(texto).split('|')
    const t = K.textPlane(lineas.join('\n'), { font: `400 150px "Lilita One"`, color: o.letra || C.blanco, height: o.alto || 0.34, lineHeight: 1.05, pad: 24, lit: !o.brilla })
    const [w, h] = t.userData.size
    const tabla = Obra().caja(w + 0.12, h + 0.08, 0.1, o.color || C.madera2, [0, 0, 0], { r: 0.05 }).malla(o.brilla ? { brillo: 1 } : {})
    t.position.z = 0.056
    if (o.max && w > o.max) g.scale.setScalar(o.max / w)
    g.add(tabla, t)
    g.userData.ancho = Math.min(o.max || 99, w)
    return g
  }

  root.TALLER = { C, PIEL, Obra, letrero }
})(window)
