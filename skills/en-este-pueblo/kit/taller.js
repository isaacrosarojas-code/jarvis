// El taller del pueblo: los colores y las piezas con que se arma todo menos la gente. Cantos redondeados, un color por
// pieza y su material (estuco, madera, piedra, teja, hoja, pasto): la malla es una sola y el relieve lo pone el dibujo.
// Es un diseño propio: ni los personajes ni las casas son los de ningún juego.
(function (root) {
  const THREE = root.THREE, K = root.K

  const C = {
    cielo: '#6cc4f5', horizonte: '#fdeccb', pasto: '#8fbf5e', pasto2: '#6fa84c', tierra: '#cfa673', piedra: '#cfc0a6', piedra2: '#b5a58c',
    adobe: '#f3d9ab', turquesa: '#4fb3a6', coral: '#ee7f62', amarillo: '#f4bd4a', azul: '#5a8fd6', rosa: '#ec9fb2', verde: '#7fb96b', lila: '#a894d6', crema: '#fdeed3',
    teja: '#c9613f', teja2: '#b24c33', madera: '#9c6238', madera2: '#6f4326', vidrio: '#9fdcf2', blanco: '#fff7ea', negro: '#2a2530', gris: '#8d8f9c', rojo: '#dd4a45',
    oro: '#f7c13c', plata: '#cfd6e2', agua: '#5cc0e4', nieve: '#ffffff', cerro: '#93b56c', cerro2: '#7f9f8c', noche: '#1b2350'
  }
  const PIEL = { clara: '#f8cfa8', trigo: '#e8b182', canela: '#c98a5b', morena: '#9c623c' }

  // Los materiales, por número: el relieve se calcula al dibujar, con el sitio de cada punto.
  const MATERIAL = { liso: 0, estuco: 1, madera: 2, piedra: 3, teja: 4, hoja: 5, pasto: 6, adoquin: 7 }
  const RELIEVE = `
attribute float tipo; varying float vTipo; varying vec3 vP; varying vec3 vNo;`
  const RUIDO = `
varying float vTipo; varying vec3 vP; varying vec3 vNo;
float aT(vec3 p){ p = fract(p * 0.3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float nT(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
 return mix(mix(mix(aT(i),aT(i+vec3(1,0,0)),f.x),mix(aT(i+vec3(0,1,0)),aT(i+vec3(1,1,0)),f.x),f.y),mix(mix(aT(i+vec3(0,0,1)),aT(i+vec3(1,0,1)),f.x),mix(aT(i+vec3(0,1,1)),aT(i+vec3(1,1,1)),f.x),f.y),f.z); }
// Piedras: la distancia al borde de su celda y un número propio de cada una.
vec2 celdas(vec2 x){ vec2 n = floor(x), f = fract(x); float a = 8.0, b = 8.0, id = 0.0;
 for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)); vec2 o = vec2(aT(vec3(n + g, 1.7)), aT(vec3(n + g, 7.3))) * 0.62 + 0.19; float d = length((g + o - f)); if (d < a) { b = a; a = d; id = aT(vec3(n + g, 3.1)); } else if (d < b) b = d; }
 return vec2(b - a, id); }
float altoDe(vec3 p, vec3 n, float t, out float claro){
 claro = 1.0; float h = 0.0;
 if (t < 0.5) return 0.0;
 if (t < 1.5) { float g = nT(p * 0.9) * 0.6 + nT(p * 3.1) * 0.4; claro = 0.9 + 0.17 * g; h = nT(p * 14.0) * 0.012 + nT(p * 42.0) * 0.004; }
 else if (t < 2.5) { float g = nT(vec3(p.x * 26.0, p.y * 3.0, p.z * 26.0)); claro = 0.8 + 0.36 * g; h = g * 0.007; }
 else if (t < 3.5) { claro = 0.84 + 0.28 * nT(p * 5.0); h = nT(p * 9.0) * 0.022 + nT(p * 31.0) * 0.006; }
 else if (t < 4.5) { claro = 0.82 + 0.34 * nT(p * 4.0); h = nT(p * 24.0) * 0.006; }
 else if (t < 5.5) { float g = nT(p * 17.0); claro = 0.72 + 0.5 * g; h = g * 0.05; }
 else if (t < 6.5) { float g = nT(p * vec3(0.22, 1.0, 0.22)); claro = 0.78 + 0.34 * g + 0.14 * nT(p * 6.0); h = nT(p * vec3(30.0, 6.0, 30.0)) * 0.02; }
 else { vec2 c = celdas(p.xz * 1.9); float b = smoothstep(0.03, 0.17, c.x); claro = mix(0.62, 0.9 + 0.22 * c.y, b) * (0.95 + 0.1 * nT(p * 11.0)); h = b * 0.035 + nT(p * 16.0) * 0.006; }
 return h; }`
  function material(o = {}) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.rugosidad ?? 0.82, metalness: o.metal ?? 0 })
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + RELIEVE).replace('#include <begin_vertex>', '#include <begin_vertex>\nvTipo = tipo; vP = position; vNo = normal;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + RUIDO)
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat claroT; float hT = altoDe(vP, vNo, vTipo, claroT); diffuseColor.rgb *= claroT;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (vTipo > 0.5) { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float de = dot(sx, r1);
 float lejosT = 1.0 - smoothstep(18.0, 45.0, vViewPosition.z); vec3 gr = sign(de) * (dFdx(hT) * r1 + dFdy(hT) * r2) * lejosT; normal = normalize(abs(de) * normal - gr); }`)
    }
    m.customProgramCacheKey = () => 'taller'
    return m
  }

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
      const n = g.attributes.position.count, col = new Float32Array(n * 3), tipo = new Float32Array(n).fill(MATERIAL[o.m] || 0)
      c.set(color || '#ffffff')
      // `suyo`: la geometría trae su color en cada punto (un mueble, la copa de un árbol) y `color` solo lo tiñe.
      const suyo = o.suyo && g.attributes.color
      if (o.tono) c.multiplyScalar(1 + o.tono)
      for (let i = 0; i < n; i++) {
        const k = o.ao ? 1 - o.ao * Math.pow(1 - (g.attributes.position.getY(i) - y0) / alto, 2.2) : 1
        col[i * 3] = c.r * k * (suyo ? suyo.getX(i) : 1); col[i * 3 + 1] = c.g * k * (suyo ? suyo.getY(i) : 1); col[i * 3 + 2] = c.b * k * (suyo ? suyo.getZ(i) : 1)
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('tipo', new THREE.BufferAttribute(tipo, 1))
      m.compose(new THREE.Vector3(...pos), q.setFromEuler(e.set(...r)), new THREE.Vector3(...s))
      g.applyMatrix4(m)
      partes.push(g)
      return api
    }
    const api = {
      pon, partes,
      /** Suma otra obra entera, puesta en su sitio y girada: una casa se arma derecha, en el origen. */
      suma(otra, pos = [0, 0, 0], giraY = 0, e = 1) {
        m.compose(new THREE.Vector3(...pos), q.setFromEuler(new THREE.Euler(0, giraY, 0)), new THREE.Vector3(e, e, e))
        for (const p of otra.partes) partes.push(p.clone().applyMatrix4(m))
        return api
      },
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
        for (const [nombre, de] of [['position', 3], ['normal', 3], ['color', 3], ['tipo', 1]]) {
          const a = new Float32Array(n * de); let d = 0
          for (const p of partes) { a.set(p.attributes[nombre].array, d); d += p.attributes[nombre].array.length }
          g.setAttribute(nombre, new THREE.BufferAttribute(a, de))
        }
        const mat = o.brillo
          ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
          : material(o)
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

  // Los muebles, la comida y las cosas de la calle (muebles.json, de KayKit, CC0), como geometrías con su color.
  const muebles = new Map()
  function mueble(nombre) {
    if (!muebles.has(nombre)) {
      const M = root.MUEBLES, p = M.piezas[nombre]
      if (!p) throw new Error(`no hay mueble «${nombre}»`)
      const u = new Uint16Array(M.crudo, p.o, p.n * 3), no = new Int8Array(M.crudo, p.o + p.n * 6, p.n * 3), co = new Uint8Array(M.crudo, p.o + p.n * 9, p.n * 3), I = new Uint16Array(M.crudo.slice(p.i, p.i + p.m * 2))
      const P = new Float32Array(p.n * 3), N = new Float32Array(p.n * 3), K3 = new Float32Array(p.n * 3), c = new THREE.Color()
      for (let i = 0; i < p.n; i++) { for (let e = 0; e < 3; e++) { P[i * 3 + e] = p.a[e] + (u[i * 3 + e] / 65535) * (p.b[e] - p.a[e]); N[i * 3 + e] = no[i * 3 + e] / 127 } c.setRGB(co[i * 3] / 255, co[i * 3 + 1] / 255, co[i * 3 + 2] / 255, THREE.SRGBColorSpace); K3.set([c.r, c.g, c.b], i * 3) }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(K3, 3)); g.setIndex(new THREE.BufferAttribute(I, 1))
      muebles.set(nombre, g)
    }
    return muebles.get(nombre)
  }

  root.TALLER = { C, PIEL, Obra, letrero, mueble, material }
})(window)
