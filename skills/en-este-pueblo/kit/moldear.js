// Moldear: figuras orgánicas de una sola pieza. Se suman esferas, cápsulas y cajas que se funden entre sí (campo de
// distancias) y se saca su superficie con normales exactas: por eso un hocico sale de la cara sin costura. El color de cada
// punto es el de lo que lo formó, mezclado, y encima se pintan manchas.
import * as THREE from 'three'

const { min, max, sqrt, abs, hypot, floor } = Math
const mezcla = (a, b, t) => a + (b - a) * t
const col = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b] }

/** Una pieza: su distancia con signo, ya con giro y escala. */
function pieza(p) {
  const at = p.en || [0, 0, 0], inv = p.gira ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...p.gira)).invert() : null
  const v = new THREE.Vector3(), c = p.color ? col(p.color) : null
  const f = {
    bola: (x, y, z) => hypot(x, y, z) - p.r,
    // Elipsoide: la distancia aproximada de siempre, exacta cerca de la superficie.
    huevo: (x, y, z) => { const [a, b, d] = p.r, k0 = hypot(x / a, y / b, z / d), k1 = hypot(x / (a * a), y / (b * b), z / (d * d)); return k1 < 1e-9 ? -min(a, b, d) : (k0 * (k0 - 1)) / k1 },
    // De `en` a `a`, con un radio en cada punta.
    capsula: (x, y, z) => { const [bx, by, bz] = p.hacia, h = max(0, min(1, (x * bx + y * by + z * bz) / (bx * bx + by * by + bz * bz))); return hypot(x - bx * h, y - by * h, z - bz * h) - mezcla(p.r, p.r2 ?? p.r, h) },
    caja: (x, y, z) => { const [a, b, d] = p.medio, r = p.r || 0.02, qx = abs(x) - a + r, qy = abs(y) - b + r, qz = abs(z) - d + r; return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - r },
    // Un disco grueso de canto redondo (orejas, alas de sombrero), con el eje en z.
    disco: (x, y, z) => { const d = hypot(x, y) - p.r + p.g, h = abs(z) - p.g; return min(max(d, h), 0) + hypot(max(d, 0), max(h, 0)) - (p.canto ?? p.g * 0.9) + p.g * 0 },
    aro: (x, y, z) => hypot(hypot(x, y) - p.r, z) - p.g,
    // Un cono redondo hacia arriba (y): de radio r abajo a r2 arriba, de alto h.
    cono: (x, y, z) => { const h = max(0, min(1, y / p.h)); return hypot(x, y - p.h * h, z) - mezcla(p.r, p.r2 ?? 0.01, h) }
  }[p.t]
  return {
    k: p.k ?? 0.04, quita: !!p.quita, c, tope: p.solo,
    d: (x, y, z) => {
      x -= at[0]; y -= at[1]; z -= at[2]
      if (inv) { v.set(x, y, z).applyQuaternion(inv); x = v.x; y = v.y; z = v.z }
      return f(x, y, z)
    }
  }
}
/** Lo que se repite del otro lado: `lados: true` pone la misma pieza en -x. */
const espejo = (p) => {
  if (!p.lados) return [p]
  const q = { ...p, en: [-(p.en || [0, 0, 0])[0], (p.en || [0, 0, 0])[1], (p.en || [0, 0, 0])[2]] }
  if (p.gira) q.gira = [p.gira[0], -p.gira[1], -p.gira[2]]
  if (p.hacia) q.hacia = [-p.hacia[0], p.hacia[1], p.hacia[2]]
  return [p, q]
}

/**
 * La malla de una lista de piezas. `o`: paso (el tamaño del grano), color, manchas (`{t…, color, borde}`: pintan lo que
 * tocan sin cambiar la forma), pesos (función (x,y,z) → { hueso: peso }) y ruido (`{ amp, f }`, para lana o rizos).
 */
export function moldear(lista, o = {}) {
  const ps = lista.flatMap(espejo).map(pieza), manchas = (o.manchas || []).flatMap(espejo).map((m) => ({ ...pieza(m), borde: m.borde ?? 0.02 }))
  const paso = o.paso || 0.02, base = col(o.color || '#ffffff'), ruido = o.ruido
  const campo = (x, y, z) => {
    let d = 1e9
    for (const p of ps) {
      const e = p.d(x, y, z)
      if (p.quita) { const h = max(p.k - abs(d + e), 0) / p.k; d = max(d, -e) + h * h * p.k * 0.25 }
      else if (d > 1e8) d = e
      else { const h = max(p.k - abs(d - e), 0) / p.k; d = min(d, e) - h * h * p.k * 0.25 }
    }
    if (ruido) d += ruido.amp * ruido.de(x, y, z)
    return d
  }
  // La caja que ocupa: se busca a pasos grandes.
  const L = o.caja || [-1.3, -0.1, -1, 1.3, 2.6, 1]
  const n = [0, 1, 2].map((i) => Math.ceil((L[i + 3] - L[i]) / paso) + 1), B = 8, S = [n[0], n[1], n[2]]
  const idx = new Map(), pos = [], tris = [], val = new Map()
  const clave = (i, j, k) => (i * S[1] + j) * S[2] + k
  const en = (i, j, k) => { const c = clave(i, j, k); let v = val.get(c); if (v === undefined) val.set(c, (v = campo(L[0] + i * paso, L[1] + j * paso, L[2] + k * paso))); return v }
  const radio = (B * paso * sqrt(3)) / 2 + paso * 2
  const celdas = []
  for (let a = 0; a < n[0] - 1; a += B) for (let b = 0; b < n[1] - 1; b += B) for (let c = 0; c < n[2] - 1; c += B) {
    const d = campo(L[0] + (a + B / 2) * paso, L[1] + (b + B / 2) * paso, L[2] + (c + B / 2) * paso)
    if (abs(d) > radio * 1.25 + (ruido ? ruido.amp : 0)) continue
    for (let i = a; i < min(a + B, n[0] - 1); i++) for (let j = b; j < min(b + B, n[1] - 1); j++) for (let k = c; k < min(c + B, n[2] - 1); k++) celdas.push(i, j, k)
  }
  // Un vértice por celda que la superficie cruza (surface nets): el centro de los cruces.
  for (let q = 0; q < celdas.length; q += 3) {
    const i = celdas[q], j = celdas[q + 1], k = celdas[q + 2]
    const v = [en(i, j, k), en(i + 1, j, k), en(i, j + 1, k), en(i + 1, j + 1, k), en(i, j, k + 1), en(i + 1, j, k + 1), en(i, j + 1, k + 1), en(i + 1, j + 1, k + 1)]
    let m = 0; for (let e = 0; e < 8; e++) if (v[e] < 0) m |= 1 << e
    if (m === 0 || m === 255) continue
    let x = 0, y = 0, z = 0, c = 0
    for (let e = 0; e < 12; e++) {
      const [a, b] = ARISTAS[e]; if (((m >> a) & 1) === ((m >> b) & 1)) continue
      const t = v[a] / (v[a] - v[b]); x += mezcla(a & 1, b & 1, t); y += mezcla((a >> 1) & 1, (b >> 1) & 1, t); z += mezcla((a >> 2) & 1, (b >> 2) & 1, t); c++
    }
    idx.set(clave(i, j, k), pos.length / 3)
    pos.push(L[0] + (i + x / c) * paso, L[1] + (j + y / c) * paso, L[2] + (k + z / c) * paso)
  }
  for (let q = 0; q < celdas.length; q += 3) {
    const i = celdas[q], j = celdas[q + 1], k = celdas[q + 2], v0 = en(i, j, k)
    const cara = (v1, a, b, c, d) => {
      if ((v0 < 0) === (v1 < 0)) return
      const A = idx.get(a), Bb = idx.get(b), Cc = idx.get(c), D = idx.get(d)
      if (A === undefined || Bb === undefined || Cc === undefined || D === undefined) return
      v0 < 0 ? tris.push(A, Bb, Cc, A, Cc, D) : tris.push(A, Cc, Bb, A, D, Cc)
    }
    if (j > 0 && k > 0) cara(en(i + 1, j, k), clave(i, j - 1, k - 1), clave(i, j, k - 1), clave(i, j, k), clave(i, j - 1, k))
    if (i > 0 && k > 0) cara(en(i, j + 1, k), clave(i - 1, j, k - 1), clave(i - 1, j, k), clave(i, j, k), clave(i, j, k - 1))
    if (i > 0 && j > 0) cara(en(i, j, k + 1), clave(i - 1, j - 1, k), clave(i, j - 1, k), clave(i, j, k), clave(i - 1, j, k))
  }
  // Cada punto se pega a la superficie y toma su normal y su color.
  const N = pos.length / 3, nor = new Float32Array(N * 3), colr = new Float32Array(N * 3), P = new Float32Array(pos), E = 0.0015
  const huesos = o.pesos ? { i: new Uint16Array(N * 4), w: new Float32Array(N * 4) } : null
  for (let q = 0; q < N; q++) {
    let x = P[q * 3], y = P[q * 3 + 1], z = P[q * 3 + 2], gx, gy, gz
    for (let r = 0; r < 2; r++) {
      const d = campo(x, y, z); gx = campo(x + E, y, z) - campo(x - E, y, z); gy = campo(x, y + E, z) - campo(x, y - E, z); gz = campo(x, y, z + E) - campo(x, y, z - E)
      const l = hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l
      if (!r) { const s = max(-paso, min(paso, d)); x -= gx * s; y -= gy * s; z -= gz * s }
    }
    P[q * 3] = x; P[q * 3 + 1] = y; P[q * 3 + 2] = z; nor[q * 3] = gx; nor[q * 3 + 1] = gy; nor[q * 3 + 2] = gz
    let R = 0, G = 0, Bz = 0, W = 0
    for (const p of ps) { if (p.quita && !p.c) continue; const w = Math.exp(-max(0, abs(p.d(x, y, z))) / (p.k * 0.22 + 0.004)), c = p.c || base; R += c[0] * w; G += c[1] * w; Bz += c[2] * w; W += w }
    let c = W > 1e-6 ? [R / W, G / W, Bz / W] : base
    for (const m of manchas) { const w = 1 - max(0, min(1, (m.d(x, y, z) + m.borde) / (2 * m.borde))); if (w > 0) c = c.map((v, e) => mezcla(v, m.c[e], w * w * (3 - 2 * w))) }
    colr.set(c, q * 3)
    if (huesos) {
      const ws = Object.entries(o.pesos(x, y, z)).filter((e) => e[1] > 1e-3).sort((a, b) => b[1] - a[1]).slice(0, 4), s = ws.reduce((a, e) => a + e[1], 0) || 1
      ws.forEach(([b, w], e) => { huesos.i[q * 4 + e] = +b; huesos.w[q * 4 + e] = w / s })
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(colr, 3)); g.setIndex(tris)
  if (huesos) { g.setAttribute('skinIndex', new THREE.BufferAttribute(huesos.i, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(huesos.w, 4)) }
  g.userData.campo = campo
  return g
}
const ARISTAS = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]

/** Un parche pegado a la superficie (la boca, las chapas): una rejilla que cae desde `desde` en -z hasta tocar la figura. */
export function parche(campo, { x = 0, y = 0, w, h, desde = 1.2, sobra = 0.004, nx = 24, ny = 18 }) {
  const g = new THREE.PlaneGeometry(w, h, nx, ny), p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i) + x, b = p.getY(i) + y; let z = desde
    for (let k = 0; k < 60; k++) { const d = campo(a, b, z); if (d < 0.0008 || z < -0.5) break; z -= d * 0.85 }
    p.setXYZ(i, a, b, z + sobra)
  }
  g.computeVertexNormals()
  return g
}
/** Dónde está la superficie en (x, y), mirada desde el frente. */
export function frente(campo, x, y, desde = 1.4) { let z = desde; for (let k = 0; k < 80; k++) { const d = campo(x, y, z); if (d < 0.0006 || z < -1) break; z -= d * 0.85 } return z }

/** Ruido suave en 3D, siempre igual. */
export function ruido3(semilla = 1) {
  const h = (x, y, z) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(semilla, 974711); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295 }
  const s = (t) => t * t * (3 - 2 * t)
  return (x, y, z) => {
    const i = floor(x), j = floor(y), k = floor(z), u = s(x - i), v = s(y - j), w = s(z - k), L = mezcla
    return L(L(L(h(i, j, k), h(i + 1, j, k), u), L(h(i, j + 1, k), h(i + 1, j + 1, k), u), v), L(L(h(i, j, k + 1), h(i + 1, j, k + 1), u), L(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v), w) * 2 - 1
  }
}
