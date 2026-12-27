// La gente del pueblo: personas de bloques, con la cara dibujada, la boca que sigue la voz y los movimientos de un animador
// (movimientos.json, de KayKit, CC0). Encima, lo que cuenta cada escena: dónde van las manos, hacia dónde mira, qué cara
// pone. Los pies van plantados en el suelo. Todo sale del segundo que se pide: el mismo da siempre el mismo cuadro.
import * as THREE from 'three'
const MOV = await (await fetch(new URL('movimientos.json', import.meta.url))).json()

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const { sin, cos, max, min, abs, PI } = Math
const clamp = (x, a = 0, b = 1) => max(a, min(b, x)), mez = (a, b, t) => a + (b - a) * t, suave = (t) => { t = clamp(t); return t * t * (3 - 2 * t) }
const tono = (c, k) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString()
const junta = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()

// ── Los movimientos ─────────────────────────────────────────────────────────────────────────────────────────────────
const HUESOS = MOV.huesos.map((h) => h.n), B = Object.fromEntries(HUESOS.map((h, i) => [h, i])), nH = HUESOS.length
const crudo = Uint8Array.from(atob(MOV.datos), (c) => c.charCodeAt(0)).buffer
const CLIPS = Object.fromEntries(Object.entries(MOV.clips).map(([k, c]) => [k, { ...c, q: new Int16Array(crudo, c.o, c.n * nH * 4), p: new Int16Array(crudo, c.o + c.n * nH * 8, c.n * 3) }]))
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion()
/** El cuerpo en el segundo `t` de un movimiento, en `pose` (un cuaternión por hueso y dónde va la cadera). */
function muestra(nombre, t, pose, una = false) {
  const c = CLIPS[nombre], f = una ? clamp(t / c.d) * (c.n - 1) : ((((t % c.d) + c.d) % c.d) / c.d) * (c.n - 1), i = Math.floor(f), j = min(c.n - 1, i + 1), u = f - i
  for (let h = 0; h < nH; h++) {
    qa.fromArray(c.q, (i * nH + h) * 4); qb.fromArray(c.q, (j * nH + h) * 4)
    qa.x /= 32767; qa.y /= 32767; qa.z /= 32767; qa.w /= 32767; qb.x /= 32767; qb.y /= 32767; qb.z /= 32767; qb.w /= 32767
    pose.q[h].copy(qa.slerp(qb, u)).normalize()
  }
  for (let e = 0; e < 3; e++) pose.p.setComponent(e, mez(c.p[i * 3 + e], c.p[j * 3 + e], u) / 4000)
  return pose
}
const poseNueva = () => ({ q: HUESOS.map(() => new THREE.Quaternion()), p: V() })

// ── Las telas y el pelo ─────────────────────────────────────────────────────────────────────────────────────────────
const RELIEVE = {
  pelo: { f: [80, 24, 80], a: 0.0032, sheen: 0.5, r: 0.88 },
  lana: { f: [34, 34, 34], a: 0.009, sheen: 0.5, r: 0.95 },
  tela: { f: [110, 110, 110], a: 0.0011, sheen: 0.25, r: 0.84 },
  cuero: { f: [40, 40, 40], a: 0.0006, sheen: 0.1, r: 0.5 },
  piel: { f: [60, 60, 60], a: 0.0012, sheen: 0.35, r: 0.62 },
  liso: { f: [1, 1, 1], a: 0, sheen: 0, r: 0.45 }
}
export function mate(tipo, o = {}) {
  const R = RELIEVE[tipo] || RELIEVE.tela, F = o.franjas || []
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: o.r ?? R.r, metalness: 0, sheen: R.sheen, sheenRoughness: 0.55, sheenColor: new THREE.Color('#ffffff'), clearcoat: o.brillo || 0, clearcoatRoughness: 0.25, side: o.doble ? THREE.DoubleSide : THREE.FrontSide })
  m.sheenColor.setScalar(0.16)
  if (R.a || F.length) {
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMio;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMio = position;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vMio;
float azarM(vec3 p){ p = fract(p * 0.3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ruidoM(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
 return mix(mix(mix(azarM(i),azarM(i+vec3(1,0,0)),f.x),mix(azarM(i+vec3(0,1,0)),azarM(i+vec3(1,1,0)),f.x),f.y),mix(mix(azarM(i+vec3(0,0,1)),azarM(i+vec3(1,0,1)),f.x),mix(azarM(i+vec3(0,1,1)),azarM(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 q = vMio * vec3(${R.f.map((x) => x.toFixed(1)).join(',')}); float h = (ruidoM(q) + 0.5 * ruidoM(q * 2.3)) * ${R.a.toFixed(4)};
 vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float de = dot(sx, r1);
 vec3 gr = sign(de) * (dFdx(h) * r1 + dFdy(h) * r2); normal = normalize(abs(de) * normal - gr); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
${F.map((f) => { const k = new THREE.Color(f.color); return `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)}), 1.0 - smoothstep(${(f.alto - 0.0015).toFixed(4)}, ${(f.alto + 0.0015).toFixed(4)}, abs(vMio.y - ${f.y.toFixed(4)})));` }).join('\n')}
diffuseColor.rgb *= 0.93 + 0.14 * ruidoM(vMio * vec3(${R.f.map((x) => (x * 0.4).toFixed(1)).join(',')}));`)
    }
    m.customProgramCacheKey = () => 'relieve-' + tipo + JSON.stringify(F)
  }
  return m
}

// ── Las piezas ──────────────────────────────────────────────────────────────────────────────────────────────────────
// La gente es de bloques: cajas de cantos redondos que giran en sus coyunturas, como un juguete de madera. La cara va
// dibujada: así se lee en un celular y cambia de gesto de un cuadro a otro. El diseño es propio (cabezón, con orejas,
// manos con pulgar y zapatos gordos): no copia el muñeco de ningún juego.
/** Una caja de cantos redondos. `r`: el canto. `arriba`/`abajo`: cuánto se angosta o se abre cada punta. `lomo`: la curva de sus caras. */
export function bloque(w, h, d, r = 0.06, o = {}) {
  r = min(r, w / 2, h / 2, d / 2)
  const n = o.n || 5, m = o.m || 4, g = new THREE.BufferGeometry(), P = [], N = [], I = [], H = [w / 2, h / 2, d / 2]
  // Los puntos se juntan en los cantos: ahí está la curva; la cara de en medio lleva pocos.
  const corte = (k) => { const L = H[k], a = []; for (let i = 0; i <= n; i++) a.push(-L + r * (1 - cos((i / n) * PI / 2))); for (let i = 1; i < m; i++) a.push(-L + r + ((2 * L - 2 * r) * i) / m); for (let i = 0; i <= n; i++) a.push(L - r + r * sin((i / n) * PI / 2)); return a }
  const cortes = [0, 1, 2].map(corte)
  for (const [u, v, k] of [[0, 1, 2], [2, 1, 0], [0, 2, 1]]) for (const s of [1, -1]) {
    const A = cortes[u], B2 = cortes[v], base = P.length / 3
    for (const b of B2) for (const a of A) {
      const p = [0, 0, 0]; p[u] = a; p[v] = b; p[k] = s * H[k]
      const c = p.map((x, i) => clamp(x, -(H[i] - r), H[i] - r)), dir = V(p[0] - c[0], p[1] - c[1], p[2] - c[2]); dir.normalize()
      const q = [c[0] + dir.x * r, c[1] + dir.y * r, c[2] + dir.z * r]
      const t = q[1] / h + 0.5, e = mez(o.abajo ?? 1, o.arriba ?? 1, t), l = o.lomo || 0
      if (l) { q[2] *= 1 + l * cos((q[0] / w) * PI) * cos((q[1] / h) * PI); q[0] *= 1 + l * cos((q[1] / h) * PI) * 0.6 }
      P.push(q[0] * e, q[1], q[2] * e); N.push(dir.x, dir.y, dir.z)
    }
    const sent = s * (k === 2 ? 1 : -1)
    for (let j = 0; j < B2.length - 1; j++) for (let i = 0; i < A.length - 1; i++) { const a = base + j * A.length + i, b = a + 1, c = a + A.length, e = c + 1; sent > 0 ? I.push(a, b, e, a, e, c) : I.push(a, e, b, a, c, e) }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I)
  if (o.lomo || (o.arriba ?? 1) !== 1 || (o.abajo ?? 1) !== 1) { g.computeVertexNormals(); suaviza(g) }
  return g
}
/** Une las normales de los puntos que coinciden: sin esto se ve la costura entre dos caras de la caja. */
function suaviza(g) {
  const p = g.attributes.position, n = g.attributes.normal, m = new Map()
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(4)}|${p.getY(i).toFixed(4)}|${p.getZ(i).toFixed(4)}`; (m.get(k) || m.set(k, []).get(k)).push(i) }
  for (const l of m.values()) if (l.length > 1) { const v = V(); for (const i of l) v.add(V(n.getX(i), n.getY(i), n.getZ(i))); v.normalize(); for (const i of l) n.setXYZ(i, v.x, v.y, v.z) }
}
const cono = (r1, r2, h, lados = 28) => new THREE.CylinderGeometry(r1, r2, h, lados), bola = (r) => new THREE.SphereGeometry(r, 22, 16)

/** Junta piezas en una sola malla con su color por punto y el hueso que mueve a cada una. */
function Junta() {
  const P = [], N = [], K = [], S = [], muestras = [], c = new THREE.Color(), m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), v = V(), nm = new THREE.Matrix3()
  return {
    muestras,
    /**
     * `g` en `en`, girada, del color dicho y pegada a `hueso`. `espejo`: otra igual del otro lado (y del otro hueso).
     * `dobla`: [eje, dónde, ancho, el otro hueso]: la pieza se dobla ahí en vez de partirse (un codo, la cintura).
     */
    pon(g, color, en, o = {}) {
      const una = (s, hueso) => {
        const [rx, ry, rz] = o.gira || [0, 0, 0], es = o.esc || [1, 1, 1], G = g.index ? g.toNonIndexed() : g, p = G.attributes.position, n = G.attributes.normal
        m.compose(v.set(en[0] * s, en[1], en[2]).clone(), q.setFromEuler(e.set(rx, ry * s, rz * s)).clone(), V(...es)); nm.getNormalMatrix(m); c.set(color)
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(v.x, v.y, v.z)
          v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); K.push(c.r, c.g, c.b)
          const D = o.dobla, k = D ? suave(((D[0] === 'x' ? abs(P[P.length - 3]) : P[P.length - 2]) - D[1]) / D[2] + 0.5) : 0; S.push(B[hueso] ?? 0, D ? B[s < 0 ? D[3].replace('.l', '.r') : D[3]] : 0, k)
        }
        if (o.toca) { G.computeBoundingBox(); const b = G.boundingBox; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) muestras.push([B[hueso], V(x, y, z).applyMatrix4(m)]) }
      }
      una(o.lado || 1, o.hueso || 'head'); if (o.espejo) una(-1, (o.hueso || 'head').replace('.l', '.r'))
      return this
    },
    malla() {
      if (!P.length) return null
      const g = new THREE.BufferGeometry(), n = P.length / 3, W = new Float32Array(n * 4), J = new Uint16Array(n * 4)
      for (let i = 0; i < n; i++) { J[i * 4] = S[i * 3]; J[i * 4 + 1] = S[i * 3 + 1]; W[i * 4] = 1 - S[i * 3 + 2]; W[i * 4 + 1] = S[i * 3 + 2] }
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3))
      g.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4))
      return g
    }
  }
}

// ── La cabeza ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Las medidas de pie: el cuello en y=1.24 y la cabeza, un dado de cantos redondos, de ahí para arriba.
const CAB = { w: 0.86, h: 0.72, d: 0.72, r: 0.2, y: 1.6 }, TECHO = CAB.y + CAB.h / 2, FRENTE = CAB.d / 2, LADO = CAB.w / 2
/** Hasta dónde llega la caja (de medidas `M`) hacia adelante en el punto (x, y) de su centro. */
const caraEn = (M, x, y) => { const dx = max(0, abs(x) - (M.w / 2 - M.r)), dy = max(0, abs(y) - (M.h / 2 - M.r)), k = M.r * M.r - dx * dx - dy * dy; return M.d / 2 - M.r + Math.sqrt(max(0, k)) }
/** Un parche pegado al frente de una caja, para dibujar encima. */
function parcheDe(M, w, h, x0 = 0, y0 = 0, aire = 0.004, fondo = 1) {
  const g = new THREE.PlaneGeometry(w, h, 30, 26), p = g.attributes.position
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + x0, y = p.getY(i) + y0; p.setXYZ(i, x, y, (caraEn(M, x, y) + aire) * fondo) }
  g.computeVertexNormals(); return g
}

// Cada peinado, en bloques alrededor de la cabeza. `J`: dónde se ponen; `c`: el color; `r`: el azar de esa persona.
const casco = (J, c, o = {}) => J.pon(bloque(CAB.w + 0.07, o.h || 0.3, CAB.d + 0.05, 0.17), c, [0, TECHO + 0.045 - (o.h || 0.3) / 2, -0.03]).pon(bloque(CAB.w + 0.075, o.nuca || 0.52, 0.34, 0.15), c, [0, TECHO + 0.03 - (o.nuca || 0.52) / 2, -FRENTE + 0.11])
const flequillo = (J, c, xs, y = TECHO - 0.1) => xs.forEach(([x, h, w, g = 0]) => J.pon(bloque(w, h, 0.12, 0.05), c, [x, y - h / 2 + 0.08, FRENTE + 0.005], { gira: [-0.08, 0, g] }))
const PEINADOS = {
  corto: (J, c) => { casco(J, c); flequillo(J, c, [[-0.3, 0.17, 0.2, 0.1], [-0.1, 0.13, 0.24], [0.14, 0.18, 0.26, -0.08], [0.33, 0.13, 0.16]]); J.pon(bloque(0.1, 0.24, 0.2, 0.045), c, [LADO + 0.005, TECHO - 0.22, 0.12], { espejo: true }) },
  raya: (J, c) => { casco(J, c); J.pon(bloque(0.6, 0.17, 0.2, 0.08), c, [0.13, TECHO + 0.05, FRENTE - 0.1], { gira: [0.1, 0, -0.1] }).pon(bloque(0.28, 0.12, 0.18, 0.055), c, [-0.27, TECHO + 0.0, FRENTE - 0.08], { gira: [0.1, 0, 0.16] }).pon(bloque(0.09, 0.26, 0.24, 0.045), c, [LADO + 0.005, TECHO - 0.24, 0.1], { espejo: true }) },
  largo: (J, c) => { casco(J, c, { nuca: 0.92 }); flequillo(J, c, [[-0.24, 0.15, 0.34, 0.12], [0.16, 0.18, 0.42, -0.14]]); J.pon(bloque(0.15, 0.78, 0.36, 0.07), c, [LADO + 0.015, TECHO - 0.42, -0.02], { espejo: true }).pon(bloque(0.14, 0.42, 0.16, 0.06), c, [LADO - 0.01, TECHO - 0.32, FRENTE - 0.09], { espejo: true }) },
  mono: (J, c) => { casco(J, c); flequillo(J, c, [[-0.22, 0.1, 0.42, 0.16], [0.22, 0.1, 0.42, -0.16]]); J.pon(bloque(0.34, 0.3, 0.32, 0.12), c, [0, TECHO + 0.2, -0.12]).pon(bloque(0.09, 0.2, 0.18, 0.04), c, [LADO + 0.005, TECHO - 0.2, 0.1], { espejo: true }) },
  coleta: (J, c) => { casco(J, c); flequillo(J, c, [[-0.2, 0.13, 0.44, 0.1], [0.24, 0.16, 0.36, -0.12]]); J.pon(bloque(0.2, 0.2, 0.2, 0.08), c, [0, TECHO - 0.08, -FRENTE - 0.12]).pon(bloque(0.26, 0.56, 0.22, 0.1), c, [0, TECHO - 0.36, -FRENTE - 0.2], { gira: [0.18, 0, 0] }) },
  trenzas: (J, c) => { casco(J, c); flequillo(J, c, [[-0.21, 0.14, 0.42, 0.05], [0.21, 0.14, 0.42, -0.05]]); for (let i = 0; i < 4; i++) J.pon(bloque(0.19 - i * 0.012, 0.17, 0.19 - i * 0.012, 0.07), c, [LADO + 0.07, TECHO - 0.36 - i * 0.145, 0.0 + i * 0.02], { espejo: true, gira: [0, i % 2 ? 0.3 : -0.3, 0.08] }) },
  rizado: (J, c, r) => { casco(J, c); for (let i = 0; i < 30; i++) { const a = i * 2.399, h = 1 - (i / 29) * 0.95, k = Math.sqrt(1 - h * h * 0.8), x = cos(a) * k * 0.47, z = sin(a) * k * 0.4 - 0.05, y = TECHO - 0.06 + h * 0.16; if (z > 0.2 && y < TECHO - 0.02) continue; J.pon(bloque(0.21, 0.2, 0.21, 0.085, { n: 3, m: 2 }), c, [x, y - (h < 0.4 ? (0.4 - h) * 0.55 : 0), z], { gira: [r() * 1.2, r() * 3, r() * 1.2] }) } },
  calvo: (J, c) => J.pon(bloque(0.13, 0.26, 0.42, 0.06), c, [LADO + 0.005, CAB.y + 0.03, -0.12], { espejo: true }).pon(bloque(CAB.w + 0.02, 0.26, 0.14, 0.06), c, [0, CAB.y + 0.03, -FRENTE + 0.0]),
  puntas: (J, c) => { casco(J, c); for (let i = 0; i < 9; i++) { const x = (i % 3) - 1, z = Math.floor(i / 3) - 1; J.pon(bloque(0.31, 0.34, 0.27, 0.09, { arriba: 0.45 }), c, [x * 0.28, TECHO + 0.11 - abs(x) * 0.03, -z * 0.22 - 0.02], { gira: [-z * 0.25 + 0.2, 0, -x * 0.32] }) } flequillo(J, c, [[-0.28, 0.17, 0.26, 0.15], [0.02, 0.13, 0.28], [0.3, 0.17, 0.24, -0.15]]) }
}
/** Lo que va en la cabeza. Todo se calza por fuera del pelo: una gorra no se hunde en la frente ni deja el pelo flotando. */
function sombreros(d, J, ex) {
  const W = CAB.w + 0.12, D = CAB.d + 0.12, y = TECHO, k = d.gorra || '#e5484d'
  if (ex.has('gorra')) J.pon(bloque(W, 0.44, D, 0.22, { arriba: 0.94, n: 8 }), k, [0, y + 0.05, -0.02]).pon(bloque(W * 0.84, 0.05, 0.34, 0.025), tono(k, 0.82), [0, y - 0.13, FRENTE + 0.18], { gira: [0.1, 0, 0] }).pon(bloque(0.1, 0.05, 0.1, 0.025), tono(k, 0.82), [0, y + 0.27, -0.02])
  if (ex.has('gorro')) J.pon(bloque(W, 0.58, D, 0.29, { arriba: 0.92, n: 9 }), k, [0, y + 0.08, -0.02]).pon(bloque(W + 0.05, 0.18, D + 0.05, 0.075, { n: 7 }), tono(k, 1.18), [0, y - 0.1, -0.02])
  if (ex.has('chullo')) {
    // Tejido por vueltas que se van cerrando, con sus orejeras y sus trenzas.
    [[1, k], [1.0, '#f9c23c'], [0.96, k], [0.87, '#2fb3a8'], [0.72, k], [0.5, '#fff2dd']].forEach(([e, c], i) => J.pon(bloque((CAB.w + 0.09) * e, 0.105, (CAB.d + 0.09) * e, 0.046, { n: 6 }), c, [0, y - 0.09 + i * 0.07, -0.01]))
    J.pon(bloque(0.09, 0.36, 0.36, 0.042), k, [LADO + 0.045, y - 0.27, -0.02], { espejo: true }).pon(bloque(0.095, 0.05, 0.37, 0.022), '#f9c23c', [LADO + 0.047, y - 0.33, -0.02], { espejo: true }).pon(bloque(0.055, 0.26, 0.055, 0.024), '#fff2dd', [LADO + 0.05, y - 0.55, -0.02], { espejo: true }).pon(bloque(0.19, 0.18, 0.19, 0.08), '#fff2dd', [0, y + 0.37, -0.01])
  }
  if (ex.has('paja')) J.pon(cono(0.4, 0.45, 0.3), '#eac67c', [0, y + 0.13, -0.02]).pon(cono(0.36, 0.4, 0.05), '#e2bb6c', [0, y + 0.3, -0.02]).pon(cono(0.462, 0.468, 0.09), d.cinta || '#c4473a', [0, y + 0.045, -0.02]).pon(cono(0.77, 0.8, 0.055, 40), '#eac67c', [0, y - 0.02, -0.02])
  if (ex.has('copa')) J.pon(cono(0.375, 0.355, 0.5), '#2b2838', [0, y + 0.24, -0.02]).pon(cono(0.366, 0.364, 0.1), '#e5383b', [0, y + 0.06, -0.02]).pon(cono(0.62, 0.64, 0.05, 40), '#2b2838', [0, y - 0.0, -0.02])
  if (ex.has('chef')) { J.pon(bloque(W - 0.06, 0.24, D - 0.02, 0.13), '#fbf6ea', [0, y + 0.06, -0.02]); for (const [x, z] of [[-0.24, 0.16], [0.24, 0.16], [-0.24, -0.2], [0.24, -0.2], [0, 0]]) J.pon(bloque(0.46, 0.34, 0.44, 0.16), '#ffffff', [x, y + 0.31, z - 0.02]) }
  if (ex.has('casco')) J.pon(bloque(W, 0.5, D, 0.25, { n: 8 }), k, [0, y + 0.06, -0.02]).pon(bloque(0.14, 0.52, D + 0.02, 0.06), tono(k, 0.8), [0, y + 0.07, -0.02]).pon(bloque(W + 0.12, 0.05, D + 0.2, 0.025), k, [0, y - 0.16, 0.02])
  if (ex.has('corona')) { J.pon(bloque(W - 0.16, 0.15, D - 0.14, 0.05), '#f7c13c', [0, y + 0.08, -0.02]); for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; J.pon(bloque(0.1, 0.2, 0.08, 0.03), '#f7c13c', [sin(a) * (W / 2 - 0.13), y + 0.2, cos(a) * (D / 2 - 0.12) - 0.02], { gira: [0, a, 0] }) } }
  if (ex.has('fiesta')) { for (let i = 0; i < 5; i++) J.pon(cono(0.2 - i * 0.043, 0.243 - i * 0.043, 0.13), i % 2 ? '#fff2dd' : k, [0, y + 0.1 + i * 0.125, -0.02], { gira: [0, 0, 0] }); J.pon(bola(0.075), '#fff2dd', [0, y + 0.73, -0.02]) }
  if (ex.has('lazo')) J.pon(bloque(0.21, 0.19, 0.12, 0.05, { arriba: 1 }), d.lazo || '#f0526e', [0.21, y + 0.11, 0.14], { gira: [0, 0.2, 0.32] }).pon(bloque(0.21, 0.19, 0.12, 0.05), d.lazo || '#f0526e', [0.43, y + 0.02, 0.14], { gira: [0, 0.2, -0.75] }).pon(bloque(0.1, 0.11, 0.14, 0.04), tono(d.lazo || '#f0526e', 0.82), [0.32, y + 0.075, 0.15], { gira: [0, 0, -0.3] })
}

// ── La ropa ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const TORSO = { w: 0.62, h: 0.76, d: 0.42, r: 0.13, y: 0.85 }
const TINTAS = { claro: '#fff7ea', negro: '#2a2530' }
/** Viste el cuerpo: qué piezas lleva y qué se dibuja en el pecho. */
function vestir(d, J, ex, piel) {
  const an = d.ancho || 1, W = TORSO.w * an, D = TORSO.d * (1 + (an - 1) * 1.3), ropa = d.ropa || '#ee7f62', abajo = d.abajo || '#3a5ba8', manga = d.manga === 'corta', zap = d.zapatos || '#fff6ea'
  const L = { espejo: true }, gordo = 0.21, pa = d.falda ? piel : abajo, pw = 0.28 * (d.falda ? 0.8 : 1)
  J.pon(bloque(W, 0.8, D, TORSO.r, { lomo: 0.03, m: 9 }), ropa, [0, 0.84, 0], { hueso: 'spine', dobla: ['y', 0.88, 0.3, 'chest'], toca: true })
  J.pon(bloque(0.24, 0.12, 0.24, 0.05), piel, [0, 1.25, 0], { hueso: 'chest' })
  if (!d.falda) J.pon(bloque(W * 0.985, 0.25, D * 0.97, 0.09), abajo, [0, 0.5, 0], { hueso: 'hips', toca: true })
  // Los brazos: la manga, el puño y la mano con su pulgar.
  J.pon(bloque(manga ? 0.36 : 0.54, gordo + 0.01, gordo + 0.02, 0.085, { m: 9 }), ropa, [manga ? 0.36 : 0.445, 1.1, 0], { ...L, hueso: 'upperarm.l', dobla: ['x', 0.454, 0.12, 'lowerarm.l'] })
  if (manga) J.pon(bloque(0.34, gordo - 0.035, gordo - 0.035, 0.075, { m: 7 }), piel, [0.57, 1.1, 0], { ...L, hueso: 'upperarm.l', dobla: ['x', 0.454, 0.12, 'lowerarm.l'] })
  J.pon(bloque(0.065, gordo + 0.03, gordo + 0.035, 0.03), d.puno || tono(ropa, 0.84), [manga ? 0.515 : 0.69, 1.1, 0], { ...L, hueso: 'lowerarm.l' })
  J.pon(bloque(0.2, 0.19, 0.2, 0.075), d.guantes || piel, [0.8, 1.1, 0], { ...L, hueso: 'hand.l', toca: true }).pon(bloque(0.09, 0.1, 0.13, 0.04), d.guantes || piel, [0.77, 1.115, 0.12], { ...L, hueso: 'hand.l', gira: [0, -0.35, 0] })
  // Las piernas y los zapatos.
  J.pon(bloque(pw, 0.46, pw + 0.02, 0.07, { m: 9 }), pa, [0.165, 0.35, 0.002], { ...L, hueso: 'lowerleg.l', dobla: ['y', 0.292, 0.1, 'upperleg.l'] })
  J.pon(bloque(0.3, 0.17, 0.42, 0.08), zap, [0.167, 0.1, 0.05], { ...L, hueso: 'foot.l' }).pon(bloque(0.315, 0.055, 0.44, 0.024), d.suela || (new THREE.Color(zap).getHSL({}).l > 0.7 ? '#c9bba6' : junta(zap, '#ffffff', 0.32)), [0.167, 0.0275, 0.05], { ...L, hueso: 'foot.l', toca: true })
  if (d.falda) J.pon(bloque(W * 1.12, 0.4, D * 1.18, 0.09, { arriba: 0.84, abajo: 1.16 }), abajo, [0, 0.485, 0], { hueso: 'hips' }).pon(bloque(W * 1.29, 0.05, D * 1.36, 0.022), d.ribete || tono(abajo, 1.5), [0, 0.315, 0], { hueso: 'hips' })
  // Encima.
  if (ex.has('overol')) {
    const k = d.overol || abajo
    J.pon(bloque(W * 1.03, 0.36, D * 1.04, 0.12), k, [0, 0.62, 0], { hueso: 'spine' }).pon(bloque(W * 0.62, 0.34, 0.07, 0.035), k, [0, 0.93, D / 2 + 0.008], { hueso: 'chest' }).pon(bloque(0.24, 0.15, 0.03, 0.015), tono(k, 0.84), [0, 0.9, D / 2 + 0.045], { hueso: 'chest' })
    J.pon(bloque(0.09, 0.2, 0.05, 0.022), k, [W * 0.25, 1.15, D / 2 - 0.01], { espejo: true, hueso: 'chest', gira: [-0.12, 0, 0] }).pon(bloque(0.09, 0.05, D + 0.02, 0.022), k, [W * 0.25, 1.243, 0], { espejo: true, hueso: 'chest' }).pon(bloque(0.09, 0.5, 0.05, 0.022), k, [W * 0.25, 1.0, -D / 2 - 0.01], { espejo: true, hueso: 'chest' })
    J.pon(cono(0.04, 0.04, 0.03, 16), '#ffcf4a', [W * 0.25, 1.06, D / 2 + 0.05], { espejo: true, hueso: 'chest', gira: [PI / 2, 0, 0] })
  }
  if (ex.has('delantal')) { const k = d.delantal || '#fff4e2'; J.pon(bloque(W * 0.8, 0.44, 0.05, 0.024), k, [0, 0.9, D / 2 + 0.012], { hueso: 'chest' }).pon(bloque(W * 0.96, 0.42, 0.055, 0.025), k, [0, 0.58, D / 2 + 0.03], { hueso: 'hips' }).pon(bloque(W * 0.44, 0.15, 0.03, 0.014), tono(k, 0.87), [0, 0.6, D / 2 + 0.062], { hueso: 'hips' }).pon(bloque(W * 1.04, 0.075, D * 1.05, 0.03), tono(k, 0.87), [0, 0.74, 0], { hueso: 'spine' }).pon(bloque(0.07, 0.17, 0.04, 0.018), k, [W * 0.28, 1.17, D / 2 - 0.0], { espejo: true, hueso: 'chest', gira: [-0.1, 0, 0] }) }
  if (ex.has('capucha')) J.pon(bloque(W * 0.92, 0.2, 0.34, 0.09), tono(ropa, 0.88), [0, 1.2, -D / 2 + 0.02], { hueso: 'chest', gira: [-0.3, 0, 0] }).pon(bloque(W * 0.6, 0.09, 0.2, 0.04), tono(ropa, 0.88), [0, 1.22, D / 2 - 0.1], { hueso: 'chest' })
  if (ex.has('chal')) { const k = d.chal || '#e5636e'; J.pon(bloque(W * 1.2, 0.27, D * 1.22, 0.12, { arriba: 0.72, abajo: 1.06 }), k, [0, 1.13, 0], { hueso: 'chest' }).pon(bloque(0.3, 0.3, 0.07, 0.03), tono(k, 0.86), [0, 0.99, D / 2 + 0.035], { hueso: 'chest', gira: [0, 0, PI / 4] }) }
  if (ex.has('bufanda')) { const k = d.bufanda || '#e5484d'; J.pon(bloque(0.56, 0.16, 0.5, 0.075), k, [0, 1.235, 0.01], { hueso: 'chest' }).pon(bloque(0.16, 0.42, 0.08, 0.035), k, [0.15, 1.02, D / 2 + 0.03], { hueso: 'chest', gira: [0, 0, 0.08] }) }
  if (ex.has('capa')) J.pon(bloque(W * 1.2, 0.96, 0.07, 0.03, { arriba: 0.8, abajo: 1.12 }), d.capa || '#93304a', [0, 0.8, -D / 2 - 0.06], { hueso: 'chest', gira: [0.08, 0, 0] }).pon(bloque(W * 0.98, 0.12, D * 1.08, 0.05), tono(d.capa || '#93304a', 0.85), [0, 1.22, 0], { hueso: 'chest' })
  if (ex.has('mochila')) { const k = d.mochila || '#f4a93c'; J.pon(bloque(0.5, 0.56, 0.26, 0.1), k, [0, 0.94, -D / 2 - 0.13], { hueso: 'chest' }).pon(bloque(0.36, 0.22, 0.1, 0.04), tono(k, 0.85), [0, 0.83, -D / 2 - 0.27], { hueso: 'chest' }).pon(bloque(0.08, 0.46, 0.05, 0.02), tono(k, 0.85), [0.2, 1.0, D / 2 + 0.01], { espejo: true, hueso: 'chest' }).pon(bloque(0.08, 0.05, D + 0.04, 0.02), tono(k, 0.85), [0.2, 1.243, 0], { espejo: true, hueso: 'chest' }) }
  if (ex.has('saco')) J.pon(bloque(W * 1.05, 0.3, D * 1.05, 0.1, { abajo: 1.05 }), ropa, [0, 0.58, 0], { hueso: 'hips' })
}
/** El pecho dibujado: rayas, botones, cordones, bolsillo, corbata, la banda del alcalde o lo que diga la polera. */
function pintarPecho(x, d, ex) {
  const W = 512, H = 640, ropa = d.ropa || '#ee7f62', oscuro = tono(ropa, 0.72); x.clearRect(0, 0, W, H); x.lineCap = 'round'; x.lineJoin = 'round'
  const linea = (c, w, ...ps) => { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); ps.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke() }
  let hay = false
  if (ex.has('capucha')) { hay = true; for (const s of [-1, 1]) { linea(TINTAS.claro, 15, [W / 2 + s * 62, 40], [W / 2 + s * 66, 190]); x.fillStyle = TINTAS.claro; x.beginPath(); x.roundRect(W / 2 + s * 66 - 13, 180, 26, 40, 11); x.fill() } x.fillStyle = tono(ropa, 0.86); x.beginPath(); x.moveTo(120, 440); x.lineTo(392, 440); x.lineTo(430, 585); x.lineTo(82, 585); x.closePath(); x.fill() }
  else if (ex.has('saco')) { hay = true; x.fillStyle = TINTAS.claro; x.beginPath(); x.moveTo(150, 0); x.lineTo(362, 0); x.lineTo(256, 390); x.closePath(); x.fill(); x.fillStyle = d.corbata || '#c0392b'; x.beginPath(); x.moveTo(226, 30); x.lineTo(286, 30); x.lineTo(272, 78); x.lineTo(300, 270); x.lineTo(256, 330); x.lineTo(212, 270); x.lineTo(240, 78); x.closePath(); x.fill(); x.fillStyle = oscuro; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(256 + s * 106, 0); x.lineTo(256 + s * 175, 80); x.lineTo(256 + s * 130, 130); x.lineTo(256 + s * 150, 165); x.lineTo(256, 390); x.closePath(); x.fill() } x.fillStyle = '#f7c13c'; for (const y of [440, 520]) { x.beginPath(); x.arc(256, y, 13, 0, 7); x.fill() } }
  else if (!ex.has('overol') && !ex.has('delantal') && !d.dice && !d.rayas) { hay = true; x.fillStyle = tono(ropa, 0.86); x.beginPath(); x.moveTo(170, 0); x.lineTo(256, 92); x.lineTo(342, 0); x.closePath(); x.fill(); linea(oscuro, 7, [170, 0], [256, 92], [342, 0]); x.fillStyle = TINTAS.claro; for (const y of [150, 250, 350, 450]) { x.beginPath(); x.arc(256, y, 13, 0, 7); x.fill() } }
  if (d.dice) { hay = true; const ls = String(d.dice).split('|'); let px = 96; x.font = `400 ${px}px "Lilita One"`; const a = max(...ls.map((l) => x.measureText(l).width)); if (a > 380) px *= 380 / a; x.font = `400 ${px}px "Lilita One"`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = d.tinta || (new THREE.Color(ropa).getHSL({}).l > 0.6 ? '#2a2530' : '#ffd93b'); ls.forEach((l, i) => x.fillText(l, W / 2, 270 + (i - (ls.length - 1) / 2) * px * 1.02)) }
  if (ex.has('banda')) { hay = true; x.save(); x.translate(256, 300); x.rotate(-0.86); x.fillStyle = '#e5383b'; x.fillRect(-520, -48, 1040, 96); x.fillStyle = '#fff7ec'; x.fillRect(-520, -16, 1040, 32); x.restore() }
  return hay
}

// ── La cara ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Cada gesto: el ojo (punto, arco, raya, plato o guiño), el párpado (0 abierto, 1 cerrado) y su inclinación, las cejas (alto,
// giro) y la boca (sonrisa de -1 a 1, abierta de 0 a 1, ancho).
const GESTOS = {
  normal: { ojo: 'punto', pa: 0, gi: 0, cy: 0, cg: 0, s: 0.55, a: 0, w: 1 },
  feliz: { ojo: 'punto', pa: 0, gi: 0, cy: 16, cg: 0.06, s: 1, a: 0.62, w: 1.1 },
  rie: { ojo: 'arco', pa: 0, gi: 0, cy: 20, cg: 0.12, s: 1, a: 0.95, w: 1.25 },
  triste: { ojo: 'punto', pa: 0.24, gi: -0.32, cy: 4, cg: -0.42, s: -0.85, a: 0, w: 0.8 },
  llora: { ojo: 'raya', pa: 0, gi: -0.3, cy: 6, cg: -0.5, s: -1, a: 0.6, w: 1.05, lagrima: 1 },
  enojado: { ojo: 'punto', pa: 0.34, gi: 0.42, cy: -20, cg: 0.5, s: -0.8, a: 0, w: 0.9 },
  sorpresa: { ojo: 'plato', pa: 0, gi: 0, cy: 24, cg: 0, s: 0, a: 0.72, w: 0.55 },
  miedo: { ojo: 'plato', pa: 0, gi: 0, cy: 18, cg: -0.4, s: -0.5, a: 0.42, w: 1.15, dientes: 1, sudor: 1 },
  pillo: { ojo: 'guino', pa: 0.2, gi: 0.12, cy: 6, cg: 0.16, s: 0.9, a: 0.3, w: 0.95, lado: 1 },
  serio: { ojo: 'punto', pa: 0.22, gi: 0.04, cy: -4, cg: 0.08, s: -0.05, a: 0, w: 0.72 },
  dormido: { ojo: 'raya', pa: 0, gi: 0, cy: -2, cg: -0.05, s: 0.2, a: 0.16, w: 0.4 }
}
// El lienzo de la cara: 640 × 520 para un parche de 0.8 × 0.65.
const LIENZO = { w: 640, h: 520, ancho: 0.8, alto: 0.65, y: -0.035 }
function pintarCara(x, f) {
  const { w: W, h: H } = LIENZO, cx = W / 2, TINTA = '#231a22', oy = 236, sep = f.sep || 142
  x.clearRect(0, 0, W, H); x.lineCap = 'round'; x.lineJoin = 'round'
  // Las mejillas y, en los mayores, dos arrugas que sonríen.
  x.fillStyle = f.mejilla; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(cx + s * (sep + 56), oy + 104, 46, 28, 0, 0, 7); x.fill() }
  if (f.pecas) { x.fillStyle = f.peca; for (const s of [-1, 1]) for (const [a, b] of [[-20, -6], [4, 8], [24, -8]]) { x.beginPath(); x.arc(cx + s * (sep + 44) + a, oy + 92 + b, 5.5, 0, 7); x.fill() } }
  if (f.mayor) { x.strokeStyle = f.peca; x.lineWidth = 7; for (const s of [-1, 1]) { x.beginPath(); x.arc(cx + s * 118, oy + 150, 40, s > 0 ? -0.7 : PI - 0.5, s > 0 ? 0.5 : PI + 0.7); x.stroke() } }
  for (const s of [-1, 1]) {
    const ex = cx + s * sep, guina = f.ojo === 'guino' && s > 0, tipo = guina ? 'cuna' : f.ojo === 'guino' ? 'punto' : f.ojo
    x.save(); x.translate(ex, oy)
    const cierra = f.pest
    if (tipo === 'arco') { x.strokeStyle = TINTA; x.lineWidth = 19; x.beginPath(); x.arc(0, 26, 40, PI * 1.12, PI * 1.88); x.stroke() }
    else if (tipo === 'raya') { x.strokeStyle = TINTA; x.lineWidth = 17; x.rotate(-s * f.gi * 0.7); x.beginPath(); x.arc(0, -16, 42, PI * 0.16, PI * 0.84); x.stroke() }
    else if (tipo === 'cuna') { x.strokeStyle = TINTA; x.lineWidth = 18; x.beginPath(); x.moveTo(36, -28); x.lineTo(-30, 0); x.lineTo(36, 26); x.stroke() }
    else if (cierra > 0.72) { x.strokeStyle = TINTA; x.lineWidth = 15; x.beginPath(); x.moveTo(-36, 8); x.quadraticCurveTo(0, 20, 36, 8); x.stroke() }
    else if (tipo === 'plato') {
      const k = 1 - cierra * 0.6; x.scale(1, k); x.fillStyle = '#ffffff'; x.beginPath(); x.ellipse(0, 0, 60, 66, 0, 0, 7); x.fill(); x.strokeStyle = TINTA; x.lineWidth = 10; x.stroke()
      x.fillStyle = TINTA; x.beginPath(); x.ellipse(f.mx * 22, -f.my * 22, 23, 26, 0, 0, 7); x.fill(); x.fillStyle = '#ffffff'; x.beginPath(); x.arc(f.mx * 22 + 7, -f.my * 22 - 9, 7.5, 0, 7); x.fill()
    } else {
      // El ojo de punto: un óvalo con su brillo, cortado por el párpado.
      const dx = f.mx * 24, dy = -f.my * 20, k = 1 - cierra * 0.85, y = -64 + f.pa * 118
      x.save(); x.translate(dx, dy)
      if (f.pa > 0.02) { x.rotate(-s * f.gi); x.beginPath(); x.rect(-90, y, 180, 200); x.clip(); x.rotate(s * f.gi) }
      x.scale(1.14, 1.14 * k); x.fillStyle = TINTA; x.beginPath(); x.ellipse(0, 0, 35, 52, 0, 0, 7); x.fill()
      x.fillStyle = f.iris; x.beginPath(); x.ellipse(0, 26, 21, 17, 0, 0, 7); x.fill()
      x.fillStyle = '#ffffff'; x.beginPath(); x.ellipse(11, -20, 12, 15, 0, 0, 7); x.fill(); x.beginPath(); x.arc(-12, 22, 5.5, 0, 7); x.fill(); x.restore()
      if (f.pa > 0.02) { x.save(); x.translate(dx, dy); x.rotate(-s * f.gi); x.strokeStyle = TINTA; x.lineWidth = 13; x.beginPath(); x.moveTo(-45, y); x.lineTo(45, y); x.stroke(); x.restore() }
      if (f.pestanas) { x.strokeStyle = TINTA; x.lineWidth = 10; for (const [a, b, c, e] of [[26, -36, 52, -58], [33, -20, 62, -32]]) { x.beginPath(); x.moveTo(dx + s * a, dy + b * k); x.lineTo(dx + s * c, dy + e * k); x.stroke() } }
    }
    x.restore()
    // La ceja.
    x.save(); x.translate(ex, oy - 98 - f.cy - (f.lado && s < 0 ? 22 : 0)); x.rotate(-s * f.cg); x.strokeStyle = f.ceja; x.lineWidth = f.grueso; x.beginPath(); x.moveTo(-39, 5); x.quadraticCurveTo(0, -11, 39, 5); x.stroke(); x.restore()
    if (f.lagrima) { const k = (f.t * 0.9 + (s > 0 ? 0.5 : 0)) % 1; x.fillStyle = '#7fd0f7'; x.beginPath(); x.roundRect(ex - 15, oy + 26, 30, 70 + 130 * k, 15); x.fill(); x.fillStyle = 'rgba(255,255,255,.65)'; x.beginPath(); x.roundRect(ex - 7, oy + 40, 7, 40 + 90 * k, 4); x.fill() }
  }
  if (f.sudor) { x.save(); x.translate(cx + sep + 92, oy - 78 + 18 * sin(f.t * 5)); x.fillStyle = '#7fd0f7'; x.beginPath(); x.moveTo(0, -34); x.bezierCurveTo(8, -10, 22, 0, 22, 16); x.arc(0, 16, 22, 0, PI); x.bezierCurveTo(-22, 0, -8, -10, 0, -34); x.fill(); x.fillStyle = 'rgba(255,255,255,.7)'; x.beginPath(); x.ellipse(-8, 16, 5, 9, 0, 0, 7); x.fill(); x.restore() }
  // La boca.
  const by = f.by || 392, bw = 82 * f.w, s = f.s, a = f.a, bx = cx + (f.lado || 0) * 14, sube = s * 26
  if (a < 0.07) { x.strokeStyle = TINTA; x.lineWidth = 13; x.beginPath(); x.moveTo(bx - bw, by - sube * 0.7); x.quadraticCurveTo(bx, by + sube * 1.5, bx + bw, by - sube * (f.lado ? 1.8 : 0.7)); x.stroke(); return }
  const h = 28 + a * 100, sup = by - 12 - sube * 0.7
  const forma = () => {
    x.beginPath()
    if (abs(s) < 0.12) return x.ellipse(bx, by + 6, bw * (0.55 + 0.35 * f.w), h * 0.62, 0, 0, 7)
    if (s > 0) { x.moveTo(bx - bw, sup); x.quadraticCurveTo(bx, sup + sube * 0.5, bx + bw, sup); x.bezierCurveTo(bx + bw * 0.98, sup + h * 0.8, bx + bw * 0.55, sup + h * 1.12, bx, sup + h * 1.12); x.bezierCurveTo(bx - bw * 0.55, sup + h * 1.12, bx - bw * 0.98, sup + h * 0.8, bx - bw, sup) }
    else { const y = by - 22; x.moveTo(bx, y); x.bezierCurveTo(bx + bw * 0.7, y, bx + bw, y + h * 0.4, bx + bw * 0.95, y + h * 0.95); x.quadraticCurveTo(bx, y + h * 0.7, bx - bw * 0.95, y + h * 0.95); x.bezierCurveTo(bx - bw, y + h * 0.4, bx - bw * 0.7, y, bx, y) }
    x.closePath()
  }
  forma(); x.fillStyle = '#6d1826'; x.fill(); x.save(); forma(); x.clip()
  x.fillStyle = '#f0697b'; x.beginPath(); x.ellipse(bx, by + h * (s < -0.12 ? 0.75 : 0.98), bw * 0.62, h * 0.46, 0, 0, 7); x.fill()
  if (f.dientes) { x.fillStyle = '#ffffff'; x.fillRect(bx - 200, by - 120, 400, 400); x.strokeStyle = '#c9c2c6'; x.lineWidth = 5; for (let i = -3; i <= 3; i++) { x.beginPath(); x.moveTo(bx + i * 26, by - 120); x.lineTo(bx + i * 26, by + 200); x.stroke() } x.beginPath(); x.moveTo(bx - 200, by + h * 0.24); x.lineTo(bx + 200, by + h * 0.24); x.stroke() }
  else if (a > 0.3 && s >= 0.12) { x.fillStyle = '#ffffff'; x.fillRect(bx - bw * 1.1, sup - 40, bw * 2.2, 40 + min(24, h * 0.24) + sube * 0.24) }
  x.restore(); forma(); x.strokeStyle = TINTA; x.lineWidth = 9; x.stroke()
}

// ── El ser ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const hechos = new Map(), azar = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296 } }
const juguete = (o = {}) => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.56, metalness: 0, clearcoat: 0.22, clearcoatRoughness: 0.42, ...o })
const conDibujo = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return { x: c.getContext('2d'), t } }
/** Alguien del pueblo, con su ropa. Las piezas se guardan: dos iguales comparten su malla. */
export function Ser(d) {
  const piel = d.color || '#d79c6c', pelo = d.pelo || '#33241d', ex = new Set(d.extra || []), clave = JSON.stringify(d), sombrero = ['gorra', 'gorro', 'chullo', 'paja', 'copa', 'chef', 'casco'].some((x) => ex.has(x))
  if (!hechos.has(clave)) {
    const J = Junta(), an = d.ancho || 1
    J.pon(bloque(CAB.w, CAB.h, CAB.d, CAB.r, { n: 8 }), piel, [0, CAB.y, 0], { toca: true })
    J.pon(bloque(0.09, 0.2, 0.17, 0.045), piel, [LADO + 0.03, CAB.y - 0.045, -0.01], { espejo: true })
    if (ex.has('aretes')) J.pon(bola(0.04), '#f7c13c', [LADO + 0.05, CAB.y - 0.17, 0], { espejo: true })
    // Con sombrero, el pelo se recorta por debajo: solo asoma por los lados y atrás.
    const pe = d.peinado || 'corto'
    if (sombrero) { if (pe !== 'calvo') { J.pon(bloque(0.07, 0.3, 0.34, 0.034), pelo, [LADO - 0.002, TECHO - 0.28, -0.2], { espejo: true }).pon(bloque(CAB.w + 0.05, pe === 'largo' ? 0.8 : 0.34, 0.2, 0.08), pelo, [0, TECHO - (pe === 'largo' ? 0.54 : 0.3), -FRENTE + 0.05]); if (pe === 'largo') J.pon(bloque(0.13, 0.62, 0.3, 0.06), pelo, [LADO + 0.02, TECHO - 0.46, -0.04], { espejo: true }); if (pe === 'trenzas') for (let i = 0; i < 4; i++) J.pon(bloque(0.18, 0.17, 0.18, 0.07), pelo, [LADO + 0.07, TECHO - 0.4 - i * 0.145, 0.02], { espejo: true }) } }
    else (PEINADOS[pe] || PEINADOS.corto)(J, pelo, azar(clave))
    sombreros(d, J, ex)
    if (ex.has('lentes')) { const k = d.lentes || '#2b2530', z = FRENTE + 0.035; for (const s of [1, -1]) { const x = s * 0.1775; for (const [a, b, w, h] of [[0, 0.115, 0.27, 0.035], [0, -0.115, 0.27, 0.035], [0.122, 0, 0.035, 0.25], [-0.122, 0, 0.035, 0.25]]) J.pon(bloque(w, h, 0.035, 0.015), k, [x + a, CAB.y - 0.005 + b, z]) } J.pon(bloque(0.1, 0.035, 0.035, 0.015), k, [0, CAB.y + 0.03, z]).pon(bloque(0.03, 0.035, 0.34, 0.012), k, [LADO - 0.06, CAB.y + 0.03, z - 0.16], { espejo: true, gira: [0, 0.32, 0] }) }
    if (ex.has('bigote')) { const k = d.bigote || pelo; J.pon(bloque(0.2, 0.085, 0.09, 0.038), k, [0.092, CAB.y - 0.145, FRENTE + 0.03], { espejo: true, gira: [0, 0.1, -0.22] }) }
    if (ex.has('barba')) { const k = d.barba || pelo; J.pon(bloque(CAB.w * 0.82, 0.2, 0.2, 0.08), k, [0, CAB.y - 0.345, FRENTE - 0.06]).pon(bloque(0.13, 0.36, 0.3, 0.055), k, [LADO - 0.01, CAB.y - 0.2, 0.1], { espejo: true }).pon(bloque(0.34, 0.16, 0.16, 0.06), k, [0, CAB.y - 0.45, FRENTE - 0.07]) }
    vestir(d, J, ex, piel)
    let pecho = null
    if (d.fino !== false || ex.has('banda') || ex.has('saco')) { const c = conDibujo(512, 640); if (pintarPecho(c.x, d, ex)) pecho = c.t }
    // Las rayas dan toda la vuelta: un aro de tela por raya, apenas por fuera de la polera.
    if (d.rayas) { const D = TORSO.d * (1 + (an - 1) * 1.3); [0.63, 0.77, 0.91, 1.05].forEach((y) => J.pon(bloque(TORSO.w * an * 1.05, 0.066, D * 1.06, 0.032), d.rayas, [0, y, 0], { hueso: y > 0.85 ? 'chest' : 'spine' })); J.pon(bloque(0.05, 0.213, 0.215, 0.02), d.rayas, [0.6, 1.1, 0], { espejo: true, hueso: 'lowerarm.l' }).pon(bloque(0.05, 0.233, 0.243, 0.02), d.rayas, [0.42, 1.1, 0], { espejo: true, hueso: 'upperarm.l' }) }
    hechos.set(clave, { g: J.malla(), muestras: J.muestras, pecho })
  }
  const H = hechos.get(clave)
  const raiz = new THREE.Group(), cuerpo = new THREE.Group(), huesos = MOV.huesos.map((h) => { const b = new THREE.Bone(); b.name = h.n; b.position.fromArray(h.t); b.quaternion.fromArray(h.q); return b })
  raiz.add(cuerpo); MOV.huesos.forEach((h, i) => (h.p < 0 ? cuerpo : huesos[h.p]).add(huesos[i]))
  raiz.updateMatrixWorld(true)
  const esqueleto = new THREE.Skeleton(huesos), reposo = huesos.map((b) => b.getWorldQuaternion(new THREE.Quaternion())), alReves = huesos.map((b) => b.matrixWorld.clone().invert())
  const malla = new THREE.SkinnedMesh(H.g, juguete()); malla.bind(esqueleto, new THREE.Matrix4()); malla.castShadow = malla.receiveShadow = true; malla.frustumCulled = false; cuerpo.add(malla)
  const cuelga = (hueso, m, en) => { const g = new THREE.Group(), h = huesos[B[hueso]]; g.matrixAutoUpdate = false; g.matrix.copy(alReves[B[hueso]]).multiply(new THREE.Matrix4().makeTranslation(...en)); h.add(g); g.add(m); m.receiveShadow = true; return g }
  // El dibujo va pegado a la pieza y recibe su misma luz.
  const encima = (t) => new THREE.MeshPhysicalMaterial({ map: t, transparent: true, roughness: 0.56, clearcoat: 0.22, clearcoatRoughness: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
  if (H.pecho) { const an = d.ancho || 1, M = { w: TORSO.w * an, h: 0.52, d: TORSO.d * (1 + (an - 1) * 1.3), r: TORSO.r }, g = parcheDe({ ...M, h: 2 }, M.w * 0.94, 0.7, 0, 0, 0.01, 1.03); const m = new THREE.Mesh(g, encima(H.pecho)); m.renderOrder = 2; cuelga('chest', m, [0, 0.875, 0]) }
  const F = conDibujo(LIENZO.w, LIENZO.h), cara = new THREE.Mesh(parcheDe(CAB, LIENZO.ancho, LIENZO.alto, 0, LIENZO.y, 0.004), encima(F.t)); cara.renderOrder = 3; cuelga('head', cara, [0, CAB.y, 0])
  let dibujada = ''
  const col = new THREE.Color(piel), osc = col.getHSL({}).l < 0.45

  const yo = { raiz, huesos, d, alto: (TECHO + (['chef', 'copa', 'fiesta'].some((x) => ex.has(x)) ? 0.45 : ex.has('chullo') ? 0.28 : 0.08)) * (d.tam || 1), tam: d.tam || 1, manos: [huesos[B['hand.l']], huesos[B['hand.r']]] }
  raiz.scale.setScalar(d.tam || 1)
  const p1 = poseNueva(), p0 = poseNueva(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler()
  const enMundo = (i, q) => { q.identity(); for (let b = huesos[i]; b !== cuerpo; b = b.parent) q.premultiply(b.quaternion); return q }
  /** Gira un hueso en los ejes del cuerpo (x adelante-atrás, y a los lados, z ladear). */
  function gira(nombre, x, y, z) { const i = B[nombre], b = huesos[i]; enMundo(i, q1); const p = q1.clone().multiply(b.quaternion.clone().invert()); q2.setFromEuler(e1.set(x, y, z, 'YXZ')); b.quaternion.copy(p.clone().invert().multiply(q2).multiply(q1)) }
  const matriz = (i) => { const m = new THREE.Matrix4(); let b = huesos[i]; m.compose(b.position, b.quaternion, b.scale); for (b = b.parent; b !== cuerpo; b = b.parent) m.premultiply(new THREE.Matrix4().compose(b.position, b.quaternion, b.scale)); return m }
  const dondeEsta = (i) => V().setFromMatrixPosition(matriz(i))
  const base3 = (x, z) => { const X = x.clone().normalize(), Yv = z.clone().cross(X).normalize(), Z = X.clone().cross(Yv); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Yv, Z)) }
  /** Lleva una mano a un punto del cuerpo, con el codo hacia `codo`. */
  function mano(s, punto, codo, cuanto = 1, muneca) {
    const L = s > 0 ? '.l' : '.r', ia = B['upperarm' + L], ib = B['lowerarm' + L], S = dondeEsta(ia), T = V(...punto), a = 0.242, b = 0.36
    const dir = T.clone().sub(S); let D = dir.length(); D = clamp(D, 0.14, a + b - 0.004); dir.normalize()
    const p = V(...codo); p.addScaledVector(dir, -p.dot(dir)).normalize()
    const x = (a * a - b * b + D * D) / (2 * D), h = Math.sqrt(max(0, a * a - x * x)), C = S.clone().addScaledVector(dir, x).addScaledVector(p, h), F2 = S.clone().addScaledVector(dir, D)
    const d0 = V(s, 0, 0), z0 = V(0, 0, 1), M0 = base3(d0, z0).invert()
    const u = C.clone().sub(S).normalize(), f = F2.clone().sub(C).normalize(), dobla = f.clone().addScaledVector(u, -f.dot(u)); if (dobla.lengthSq() < 1e-6) dobla.copy(p).negate(); dobla.normalize()
    const Ra = base3(u, dobla).multiply(M0), nn = dobla.clone(), fd = nn.addScaledVector(f, -nn.dot(f)); if (fd.lengthSq() < 1e-6) fd.copy(u).negate()
    const otro = u.clone().addScaledVector(f, -u.dot(f)).negate(), Rb = base3(f, otro.lengthSq() > 1e-6 ? otro.normalize() : fd.normalize()).multiply(M0)
    for (const [i, R] of [[ia, Ra], [ib, Rb]]) { const W = R.clone().multiply(reposo[i]); enMundo(MOV.huesos[i].p, q1); huesos[i].quaternion.slerp(q1.invert().multiply(W), cuanto) }
    huesos[B['hand' + L]].quaternion.fromArray(MOV.huesos[B['hand' + L]].q); huesos[B['wrist' + L]].quaternion.fromArray(MOV.huesos[B['wrist' + L]].q)
    if (muneca) gira('hand' + L, ...muneca)
  }
  /** Planta un pie en su sitio del suelo: la cadera sube, baja o gira, y la rodilla se dobla lo que haga falta. */
  function pie(s, dx = 0, dy = 0, dz = 0, abre = 0) {
    const L = s > 0 ? '.l' : '.r', ia = B['upperleg' + L], ib = B['lowerleg' + L], ic = B['foot' + L], S = dondeEsta(ia), T = V(s * 0.171 + dx, 0.145 + dy, -0.019 + dz), a = 0.2271, b = 0.1494
    const dir = T.clone().sub(S), D = clamp(dir.length(), 0.09, a + b - 0.001); dir.normalize()
    const p = V(s * 0.18, 0, 1); p.addScaledVector(dir, -p.dot(dir)).normalize()
    const x = (a * a - b * b + D * D) / (2 * D), h = Math.sqrt(max(0, a * a - x * x)), C = S.clone().addScaledVector(dir, x).addScaledVector(p, h), F2 = S.clone().addScaledVector(dir, D)
    const M0 = base3(V(0, -1, 0), V(0, 0, 1)).invert()
    for (const [i, u] of [[ia, C.clone().sub(S)], [ib, F2.clone().sub(C)]]) { u.normalize(); const z = V(s * 0.1, 0, 1).addScaledVector(u, -u.z).normalize(), W = base3(u, z).multiply(M0).multiply(reposo[i]); enMundo(MOV.huesos[i].p, q1); huesos[i].quaternion.copy(q1.invert().multiply(W)) }
    enMundo(MOV.huesos[ic].p, q1); huesos[ic].quaternion.copy(q1.invert().multiply(q2.setFromEuler(e1.set(0, s * abre, 0)).multiply(reposo[ic])))
    const it = B['toes' + L]; huesos[it].quaternion.fromArray(MOV.huesos[it].q)
  }
  /** La parte más baja del cuerpo en esta pose: lo que tiene que tocar el suelo. */
  function bajo(sinCabeza) {
    const ms = new Map(); let y = 9
    for (const [i, p] of H.muestras) {
      if (sinCabeza && i === B.head) continue
      if (!ms.has(i)) ms.set(i, matriz(i).multiply(alReves[i])); const v = p.clone().applyMatrix4(ms.get(i)); if (v.y < y) y = v.y
    }
    return y
  }
  const bases = {}
  /** Lo que un salto o una carrera levanta por su cuenta se respeta; lo que el movimiento trae de más, no. */
  function baseDe(clip) {
    if (bases[clip] == null) { let y = 9; for (let i = 0; i < 12; i++) { muestra(clip, (i / 12) * CLIPS[clip].d, p0); huesos.forEach((b, k) => b.quaternion.copy(p0.q[k])); huesos[B.hips].position.copy(p0.p); y = min(y, bajo()) } bases[clip] = y }
    return bases[clip]
  }

  /** La pose del segundo `t`. `o`: cara, boca ({a, w} de la voz), mira ([x, y] de -1 a 1), cabeza (giro extra), fase, manos, entra (segundos desde que empezó la toma). */
  yo.pose = (accion, t, o = {}) => {
    const A = HACE[accion] || HACE.parado, tt = t + (o.fase || 0), P = A(tt, t), clip = P.clip || 'Idle', vuela = ['Jump_Full_Short', 'Cheer', 'Running_A'].includes(clip), base = vuela ? baseDe(clip) : 0
    muestra(clip, tt * (P.vel || 1) * (o.paso || 1) + (P.desde || 0), p1, P.una)
    huesos.forEach((b, i) => { b.quaternion.copy(p1.q[i]) }); huesos[B.hips].position.copy(p1.p)
    const echado = ['Lie_Idle', 'Death_A'].includes(clip), echa = clip === 'Lie_Idle' ? 1 : suave((t - 0.35) / 0.4)
    const planta = ['Idle', 'Unarmed_Idle', 'Throw', 'Use_Item', 'Interact'].includes(clip) && !P.libre, v = o.boca, habla = v ? v.a : 0
    // Al entrar en la toma el cuerpo rebota un poco, y al hablar acompaña cada sílaba: nadie se queda tieso.
    const r = o.entra == null ? 9 : o.entra, rebote = r < 0.6 ? Math.exp(-r * 7) * cos(r * 21) : 0
    if (planta) { const c = P.cadera || [0, 0, 0]; huesos[B.hips].position.set(c[0], 0.392 + min(0, c[1]) - max(0, rebote) * 0.035 - habla * 0.006 - 0.004 * (1 + sin(tt * 2.4)), c[2]) } else if (P.cadera) huesos[B.hips].position.add(V(...P.cadera))
    if (P.gira) gira('hips', ...P.gira)
    if (P.torso || habla) { const [a, b, c] = P.torso || [0, 0, 0]; gira('spine', a * 0.5, b * 0.5, c * 0.5); gira('chest', a * 0.5 - habla * 0.035, b * 0.5, c * 0.5) }
    const m = o.manos || P.manos || {}
    if (m.l) mano(1, m.l, m.cl || [0.6, -0.5, -0.45], 1, m.ml)
    if (m.r) mano(-1, m.r, m.cr || [-0.6, -0.5, -0.45], 1, m.mr)
    const cb = P.cabeza || [0, 0, 0], g = o.cabeza || [0, 0, 0]
    gira('head', cb[0] + g[0] - habla * 0.07 + rebote * 0.1, cb[1] + g[1], cb[2] + g[2])
    if (planta) { const pp = P.pies || {}; pie(1, ...(pp.l || [0.012, 0, 0, 0.12])); pie(-1, ...(pp.r || [-0.012, 0, 0, 0.12])); cuerpo.position.y = 0 }
    // Echado, es la espalda la que toca: la cabeza, más gorda, se levanta como en una almohada.
    else if (echado) { gira('head', 0.34 * echa, 0, 0); cuerpo.position.y = -mez(bajo(), bajo(true), echa) } else cuerpo.position.y = vuela ? -base : -bajo()
    yo.vuelo = vuela ? bajo() - base : 0
    cuerpo.scale.set(1 + rebote * 0.03, 1 - rebote * 0.045, 1 + rebote * 0.03)
    // La cara: se vuelve a dibujar solo cuando cambia.
    const G = GESTOS[o.cara || P.cara] || GESTOS.normal, u = (t + (o.fase || 0) * 3.7 + 1.3) % 3.4, pest = u < 0.15 ? sin((u / 0.15) * PI) : 0
    const [mx, my] = o.mira || P.mira || [0.35 * Math.round(sin(tt * 0.9 + (o.fase || 0)) * 1.2), 0]
    const f = { ojo: G.ojo, pa: G.pa, gi: G.gi, pest: Math.round(pest * 4) / 4, cy: G.cy + (habla > 0.5 ? 8 : 0), cg: G.cg, lado: G.lado, mx: Math.round(mx * 12) / 12, my: Math.round(my * 12) / 12, s: G.s, a: G.a, w: G.w, dientes: G.dientes, lagrima: G.lagrima, sudor: G.sudor }
    if (v) { f.a = v.a > 0.04 ? max(0.12, v.a) : 0; f.w = clamp(0.62 * (v.w || 1) + 0.38 * G.w, 0.42, 1.3); f.s = v.w < 0.75 && v.a > 0.04 ? 0 : G.s * (G.s < 0 ? 0.8 : 0.75); f.dientes = 0; f.lado = 0 }
    f.a = Math.round(f.a * 12) / 12; f.w = Math.round(f.w * 12) / 12
    const k = JSON.stringify(f) + (f.lagrima || f.sudor ? Math.round(t * 12) : '')
    if (k !== dibujada) { dibujada = k; pintarCara(F.x, { ...f, t, piel, iris: d.ojos || '#7a4a2c', ceja: d.cejas || (ex.has('canas') ? '#d8d5dc' : tono(pelo, 0.95)), grueso: d.mujer ? 13 : 19, pestanas: d.mujer, mayor: d.mayor, pecas: d.pecas, peca: tono(piel, 0.74), mejilla: osc ? 'rgba(214,88,72,.34)' : 'rgba(238,110,96,.38)', by: ex.has('bigote') ? 404 : 0 }); F.t.needsUpdate = true }
  }
  return yo
}

// ── Lo que hacen ────────────────────────────────────────────────────────────────────────────────────────────────────
// Un movimiento del animador y, encima, dónde van las manos (en las medidas del cuerpo: x a su izquierda, y arriba, z al
// frente), la cabeza y el torso.
const oci = (t, v, a, f = 0) => a * sin(t * v + f)
export const HACE = {
  parado: (t) => ({ clip: 'Idle', cabeza: [0.02 + oci(t, 1.1, 0.03), oci(t, 0.6, 0.12), oci(t, 0.8, 0.04)] }),
  quieto: () => ({ clip: 'Idle', vel: 0 }),
  camina: (t) => ({ clip: 'Walking_A', vel: 1.25, cabeza: [0, 0, oci(t, 6, 0.03)] }),
  triston: (t) => ({ clip: 'Walking_C', vel: 1.05, torso: [0.22, 0, 0], cabeza: [0.38, 0, 0], cara: 'triste' }),
  corre: () => ({ clip: 'Running_A', vel: 1.25, cara: 'miedo' }),
  habla: (t) => ({ clip: 'Idle', manos: { l: [0.4 + oci(t, 3.1, 0.06), 0.93 + oci(t, 4.7, 0.11), 0.36 + oci(t, 3.7, 0.05)], r: [-0.42 + oci(t, 2.7, 0.06, 1), 0.98 + oci(t, 5.3, 0.13, 2), 0.36 + oci(t, 4.1, 0.05, 1)] }, torso: [0.04, oci(t, 1.7, 0.08), 0], cabeza: [oci(t, 5.2, 0.05), oci(t, 2.1, 0.12), oci(t, 2.9, 0.07)] }),
  // Se graba con el celular: un brazo va a la cámara y el otro cuenta.
  selfie: (t) => ({ clip: 'Idle', manos: { r: [-0.5, 1.06 + oci(t, 1.3, 0.015), 0.62], l: [0.42 + oci(t, 3.1, 0.07), 0.98 + oci(t, 4.7, 0.13), 0.36], cr: [-1, -0.5, 0.1] }, torso: [0.03, 0.1 + oci(t, 1.7, 0.05), 0], cabeza: [oci(t, 4.6, 0.05), oci(t, 1.9, 0.07), 0.05 + oci(t, 2.7, 0.06)] }),
  vende: (t) => ({ clip: 'Idle', cadera: [0, abs(sin(t * 6)) * 0.05, 0], manos: { r: [-0.42, 1.55 + oci(t, 9, 0.06), 0.3], l: [0.42, 0.95 + oci(t, 7, 0.1), 0.38], cr: [-1, -0.2, 0] }, torso: [0, oci(t, 6, 0.1), oci(t, 6, 0.05)], cabeza: [-0.05, 0, oci(t, 6, 0.08)], cara: 'feliz' }),
  celebra: () => ({ clip: 'Cheer', vel: 1.35, cara: 'feliz' }),
  salta: () => ({ clip: 'Jump_Full_Short', vel: 1.1, manos: { l: [0.42, 1.72, 0.1], r: [-0.42, 1.72, 0.1], cl: [1, 0, 0], cr: [-1, 0, 0] }, cara: 'rie' }),
  baila: (t) => { const a = sin(t * 7.4), b = sin(t * 3.7); return { clip: 'Idle', cadera: [a * 0.07, abs(a) * 0.05, 0], gira: [0, a * 0.28, a * 0.1], torso: [0, -a * 0.3, -a * 0.18], manos: { l: [0.42 + a * 0.08, 1.2 + a * 0.38, 0.3], r: [-0.42 + a * 0.08, 1.2 - a * 0.38, 0.3], cl: [1, -0.4, 0], cr: [-1, -0.4, 0] }, cabeza: [0, b * 0.2, a * 0.2], cara: 'feliz' } },
  tieso: (t) => { const a = Math.sign(sin(t * 5)) * min(1, abs(sin(t * 5)) * 3); return { clip: 'Idle', cadera: [a * 0.05, 0, 0], gira: [0, 0, a * 0.07], manos: { l: [0.5, 1.05 + a * 0.18, 0.3], r: [-0.5, 1.05 - a * 0.18, 0.3], cl: [1, 0, 0], cr: [-1, 0, 0] }, cabeza: [0, 0, -a * 0.16], cara: 'miedo' } },
  llora: (t) => ({ clip: 'Idle', torso: [0.16 + oci(t, 14, 0.02), 0, 0], manos: { l: [0.31, 1.34 + oci(t, 9, 0.025), 0.5], r: [-0.31, 1.34 - oci(t, 9, 0.025), 0.5], cl: [1, -0.6, 0], cr: [-1, -0.6, 0] }, cabeza: [0.12 + oci(t, 14, 0.03), 0, oci(t, 4, 0.05)], cara: 'llora' }),
  enojado: (t) => ({ clip: 'Unarmed_Idle', manos: { l: [0.4, 0.66, 0.12], r: [-0.4, 0.66, 0.12], cl: [1, 0, -0.4], cr: [-1, 0, -0.4] }, torso: [0.12, 0, 0], cabeza: [0.06, oci(t, 7, 0.05), 0], cara: 'enojado' }),
  asustado: (t) => ({ clip: 'Idle', cadera: [oci(t, 46, 0.006), 0, -0.05], torso: [-0.12, 0, 0], manos: { l: [0.24, 1.36, 0.4], r: [-0.24, 1.36, 0.4], cl: [1, -0.6, 0], cr: [-1, -0.6, 0] }, cabeza: [-0.04, 0, oci(t, 40, 0.012)], cara: 'miedo' }),
  piensa: (t) => ({ clip: 'Idle', manos: { r: [-0.1, 1.27, 0.42], l: [0.1, 0.88, 0.33], cr: [-0.7, -0.7, 0], cl: [0.8, -0.6, 0] }, cabeza: [-0.1, 0.18 + oci(t, 0.9, 0.08), 0.14], mira: [0.5, 0.7], cara: 'serio' }),
  senala: (t) => ({ clip: 'Idle', manos: { r: [-0.22, 1.18 + oci(t, 7, 0.015), 0.72], l: [0.36, 0.66, 0.1], cr: [-0.8, -0.5, 0], cl: [1, 0, -0.5] }, torso: [0.1, 0.12, 0], cabeza: [0.02, 0, 0] }),
  invita: (t) => ({ clip: 'Idle', manos: { r: [-0.72, 1.42 + 0.12 * abs(sin(t * 5)), 0.16], l: [0.42, 0.98 + oci(t, 4, 0.09), 0.4], cr: [-1, -0.1, 0], cl: [0.9, -0.5, -0.2] }, torso: [-0.05, oci(t, 1.8, 0.05), 0], cabeza: [-0.08, 0, 0.07 + oci(t, 2.4, 0.05)], cara: 'feliz' }),
  ordena: (t) => ({ clip: 'Idle', manos: { r: [-0.4, 1.66 + oci(t, 8, 0.03), 0.22], l: [0.36, 0.68, 0.1], cr: [-1, -0.1, 0], cl: [1, 0, -0.5] }, torso: [-0.06, 0, 0], cabeza: [-0.08, 0, 0], cara: 'enojado' }),
  saluda: (t) => ({ clip: 'Idle', manos: { r: [-0.5 + oci(t, 10, 0.1), 1.58, 0.22], cr: [-1, -0.3, 0] }, cabeza: [0, 0, 0.1], cara: 'feliz' }),
  mira: (t) => ({ clip: 'Idle', cabeza: [-0.32, oci(t, 0.8, 0.08), 0], mira: [0, 0.6], cara: 'sorpresa' }),
  // Escribe, y cada tanto levanta la vista, contento con lo que lee.
  celular: (t) => { const a = Math.pow(max(0, sin(t * 2.3 - 0.9)), 2); return { clip: 'Idle', cadera: [0, abs(sin(t * 4.6)) * 0.018, 0], manos: { r: [-0.13, 0.82 + a * 0.05, 0.47], l: [0.1 + oci(t, 6, 0.02), 0.84 + abs(oci(t, 11, 0.05)), 0.46], cr: [-0.9, -0.6, 0], cl: [0.9, -0.6, 0] }, torso: [0.05 - a * 0.1, oci(t, 1.4, 0.06), 0], cabeza: [0.24 - a * 0.3, oci(t, 1.7, 0.08), a * 0.12], mira: [0, -0.55 + a * 0.6] } },
  carga: (t) => ({ clip: 'Idle', manos: { l: [0.2, 0.86, 0.46], r: [-0.2, 0.86, 0.46], cl: [0.9, -0.5, -0.4], cr: [-0.9, -0.5, -0.4] }, torso: [-0.06, 0, 0] }),
  ofrece: (t) => ({ clip: 'Idle', manos: { l: [0.17, 1.0, 0.56], r: [-0.17, 1.0, 0.56], cl: [0.9, -0.6, -0.3], cr: [-0.9, -0.6, -0.3] }, torso: [0.1, 0, 0], cabeza: [0.03, 0, 0.05] }),
  trabaja: (t) => ({ clip: 'Sit_Chair_Idle', manos: { l: [0.17 + oci(t, 13, 0.02), 0.9 + abs(oci(t, 17, 0.03)), 0.52], r: [-0.17 + oci(t, 11, 0.02), 0.9 + abs(oci(t, 19, 0.03)), 0.52], cl: [0.9, -0.5, -0.4], cr: [-0.9, -0.5, -0.4] }, cabeza: [0.16, oci(t, 1.3, 0.06), 0], mira: [0, -0.35] }),
  sentado: (t) => ({ clip: 'Sit_Chair_Idle', cabeza: [0.02, oci(t, 0.7, 0.1), 0] }),
  piso: (t) => ({ clip: 'Sit_Floor_Idle', cabeza: [0.05, oci(t, 0.7, 0.1), 0] }),
  duerme: () => ({ clip: 'Lie_Idle', cara: 'dormido' }),
  rie: (t) => ({ clip: 'Idle', torso: [-0.12 + oci(t, 14, 0.06), 0, 0], manos: { l: [0.13, 0.8, 0.34], r: [-0.13, 0.8, 0.34], cl: [1, -0.4, 0], cr: [-1, -0.4, 0] }, cabeza: [-0.2 + oci(t, 14, 0.05), 0, 0], cara: 'rie' }),
  espia: (t) => ({ clip: 'Idle', cadera: [0, -0.08, 0], torso: [0.32, 0, 0], manos: { l: [0.26, 1.02, 0.42], r: [-0.26, 1.02, 0.42] }, cabeza: [-0.2, oci(t, 1.8, 0.4), 0], cara: 'pillo' }),
  cae: (t, s) => ({ clip: 'Death_A', una: true, desde: -(t - s), cara: 'sorpresa' }),
  golpe: (t, s) => ({ clip: 'Hit_A', una: true, desde: -(t - s), cara: 'sorpresa' }),
  tira: () => ({ clip: 'Throw' }),
  arregla: (t) => ({ clip: 'Idle', torso: [0.24, 0, 0], manos: { r: [-0.12 + oci(t, 12, 0.05), 0.95 + oci(t, 12, 0.04, 1.5), 0.5], l: [0.16, 0.92, 0.5], cr: [-0.9, -0.5, -0.3], cl: [0.9, -0.5, -0.3] }, cabeza: [0.2, 0, 0.08], mira: [0, -0.5] }),
  cocina: (t) => ({ clip: 'Idle', manos: { r: [-0.16 + 0.07 * sin(t * 6), 1.02, 0.5 + 0.06 * cos(t * 6)], l: [0.3, 0.86, 0.36], cr: [-0.9, -0.4, -0.3] }, cabeza: [0.12, 0, 0] }),
  canta: (t) => ({ clip: 'Idle', manos: { r: [-0.06, 1.26, 0.46], l: [0.5, 1.3 + oci(t, 3, 0.12), 0.3], cr: [-0.9, -0.6, 0], cl: [1, -0.2, 0] }, torso: [-0.1, 0, oci(t, 3, 0.07)], cabeza: [-0.2, 0, oci(t, 3, 0.1)], cara: 'rie' })
}
export { GESTOS, PEINADOS }
