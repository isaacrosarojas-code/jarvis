// La gente del pueblo: animales (y personas) de una sola pieza, con ropa de verdad, ojos que miran, párpados, boca que
// sigue la voz y los movimientos de un animador (movimientos.json, de KayKit, CC0). Encima, lo que cuenta cada escena: dónde
// van las manos, hacia dónde mira, qué cara pone. Todo sale del segundo que se pide: el mismo da siempre el mismo cuadro.
import * as THREE from 'three'
import { moldear, parche, frente, ruido3 } from './moldear.js'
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

// ── Las cabezas ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Cada una, en el sitio de la cabeza (su centro en y=1.64). `ojos`: [separación, altura, tamaño]; `boca`: [altura, ancho];
// `nariz`: la pieza de la punta. Lo demás son piezas que se funden y manchas que pintan.
const Y = 1.64
const oreja = (x, y, z, r, o = {}) => ({ t: 'disco', en: [x, y, z], r, g: o.g ?? 0.045, lados: true, gira: o.gira || [0, 0, 0], k: 0.05, color: o.color })
const ESPECIES = {
  capibara: { color: '#b0733f', claro: '#cf9a62', oscuro: '#5e3a20', ojos: [0.262, 1.81, 0.056], boca: [1.455, 0.36], nariz: null, cejas: 1.905, parpado: 0.26,
    piezas: (c) => [{ t: 'huevo', en: [0, 1.7, -0.08], r: [0.36, 0.31, 0.36] }, { t: 'caja', en: [0, 1.6, 0.25], medio: [0.265, 0.225, 0.33], r: 0.16, k: 0.15 }, { t: 'huevo', en: [0.21, 1.49, 0.02], r: [0.2, 0.15, 0.24], lados: true, k: 0.14 }, { t: 'disco', en: [0.27, 1.985, -0.2], r: 0.066, g: 0.034, gira: [-0.2, 0.75, -0.6], lados: true, k: 0.03, color: tono(c.color, 0.62) }, { t: 'huevo', en: [0.075, 1.735, 0.6], r: [0.024, 0.036, 0.05], gira: [0, 0, 0.5], lados: true, quita: true, k: 0.02, color: '#2c1a12' }],
    manchas: (c) => [{ t: 'caja', en: [0, 1.49, 0.6], medio: [0.3, 0.12, 0.26], r: 0.1, color: c.claro, borde: 0.08 }, { t: 'huevo', en: [0, 1.8, 0.56], r: [0.23, 0.11, 0.14], color: tono(c.color, 0.6), borde: 0.05 }, { t: 'huevo', en: [0, 2.03, -0.12], r: [0.3, 0.12, 0.36], color: tono(c.color, 0.8), borde: 0.09 }, { t: 'huevo', en: [0.075, 1.735, 0.57], r: [0.026, 0.038, 0.05], gira: [0, 0, 0.5], lados: true, color: '#24140d', borde: 0.008 }] },
  oveja: { color: '#f3e2cf', claro: '#fff4e6', oscuro: '#5b4a44', lana: '#fffaf2', ojos: [0.17, 1.66, 0.075], boca: [1.445, 0.2], nariz: { y: 1.55, w: 0.075, h: 0.05, color: '#c98b86' }, cejas: 1.8,
    piezas: () => [{ t: 'huevo', en: [0, 1.6, 0.04], r: [0.31, 0.33, 0.33] }, { t: 'huevo', en: [0, 1.5, 0.24], r: [0.19, 0.15, 0.17], k: 0.13 }, { t: 'huevo', en: [0.41, 1.64, 0.0], r: [0.17, 0.075, 0.06], gira: [0, 0, -0.35], lados: true, k: 0.05, color: '#ecc9b8' }],
    extra: (c) => ({ tipo: 'lana', color: c.lana, piezas: Array.from({ length: 34 }, (_, i) => { const a = i * 2.399, h = 1 - (i / 33) * 1.25, r = Math.sqrt(max(0, 1 - h * h)); return { t: 'bola', en: [cos(a) * r * 0.36, 1.72 + h * 0.3, sin(a) * r * 0.33 - 0.06 - (sin(a) * r > 0.2 && h < 0.35 ? 0.3 : 0)], r: 0.125, k: 0.05 } }) }) },
  oso: { color: '#8a5a3a', claro: '#d8b088', oscuro: '#4a2d1c', ojos: [0.175, 1.7, 0.062], boca: [1.475, 0.24], nariz: { y: 1.6, w: 0.1, h: 0.07, color: '#2a1d18' }, cejas: 1.83,
    piezas: (c) => [{ t: 'huevo', en: [0, Y, 0], r: [0.46, 0.41, 0.39] }, { t: 'huevo', en: [0, 1.53, 0.31], r: [0.2, 0.15, 0.16], color: c.claro, k: 0.09 }, { t: 'bola', en: [0.33, 1.98, -0.03], r: 0.135, lados: true, k: 0.05 }, { t: 'huevo', en: [0.23, 1.52, 0.1], r: [0.2, 0.17, 0.2], lados: true, k: 0.12 }],
    manchas: (c) => [{ t: 'bola', en: [0.345, 1.985, 0.085], r: 0.085, lados: true, color: c.claro, borde: 0.02 }] },
  conejo: { color: '#fbeee6', claro: '#ffffff', oscuro: '#c9a99b', ojos: [0.175, 1.66, 0.078], boca: [1.465, 0.2], nariz: { y: 1.555, w: 0.065, h: 0.045, color: '#ef8f9b' }, cejas: 1.81,
    piezas: () => [{ t: 'huevo', en: [0, 1.62, 0], r: [0.42, 0.385, 0.375] }, { t: 'huevo', en: [0.085, 1.495, 0.3], r: [0.125, 0.105, 0.11], lados: true, k: 0.05 }, { t: 'capsula', en: [0.17, 1.9, -0.05], hacia: [0.11, 0.56, -0.02], r: 0.095, r2: 0.075, lados: true, k: 0.06 }],
    manchas: () => [{ t: 'capsula', en: [0.185, 1.98, 0.05], hacia: [0.095, 0.42, -0.0], r: 0.06, r2: 0.045, lados: true, color: '#f7b8bd', borde: 0.02 }] },
  cerdo: { color: '#f3a9a4', claro: '#f9c8c1', oscuro: '#c46f74', ojos: [0.19, 1.7, 0.06], boca: [1.43, 0.26], nariz: null, cejas: 1.83,
    piezas: (c) => [{ t: 'huevo', en: [0, 1.62, 0], r: [0.45, 0.4, 0.39] }, { t: 'capsula', en: [0, 1.57, 0.3], hacia: [0, 0, 0.16], r: 0.135, r2: 0.125, k: 0.07, color: c.claro }, { t: 'cono', en: [0.29, 1.9, 0.02], r: 0.12, r2: 0.03, h: 0.2, gira: [0.75, 0, -0.35], lados: true, k: 0.05 }, { t: 'huevo', en: [0.0555, 1.58, 0.6], r: [0.026, 0.042, 0.05], lados: true, quita: true, k: 0.02, color: '#a24f55' }, { t: 'huevo', en: [0.23, 1.5, 0.1], r: [0.2, 0.16, 0.2], lados: true, k: 0.12 }] },
  zorro: { color: '#e8763a', claro: '#fff3e4', oscuro: '#5a2f22', ojos: [0.185, 1.67, 0.07], boca: [1.465, 0.2], nariz: { y: 1.55, w: 0.07, h: 0.055, color: '#2a1d1c' }, cejas: 1.82,
    piezas: () => [{ t: 'huevo', en: [0, 1.62, -0.01], r: [0.43, 0.37, 0.36] }, { t: 'cono', en: [0, 1.52, 0.22], r: 0.16, r2: 0.07, h: 0.24, gira: [PI / 2 + 0.06, 0, 0], k: 0.13 }, { t: 'cono', en: [0.27, 1.85, -0.03], r: 0.15, r2: 0.025, h: 0.31, gira: [-0.05, 0, -0.28], lados: true, k: 0.05 }, { t: 'cono', en: [0.33, 1.53, 0.08], r: 0.15, r2: 0.03, h: 0.18, gira: [0.4, 0, -1.9], lados: true, k: 0.09 }],
    manchas: (c) => [{ t: 'huevo', en: [0.2, 1.46, 0.33], r: [0.23, 0.15, 0.3], lados: true, color: c.claro, borde: 0.03 }, { t: 'bola', en: [0.36, 2.17, -0.05], r: 0.1, lados: true, color: c.oscuro, borde: 0.05 }, { t: 'cono', en: [0.285, 1.9, 0.09], r: 0.075, r2: 0.01, h: 0.2, gira: [-0.05, 0, -0.28], lados: true, color: c.claro, borde: 0.02 }] },
  gato: { color: '#f0b35c', claro: '#fff1dc', oscuro: '#c87a2e', ojos: [0.185, 1.67, 0.078], boca: [1.475, 0.2], nariz: { y: 1.56, w: 0.055, h: 0.04, color: '#e37d84' }, cejas: 1.82,
    piezas: () => [{ t: 'huevo', en: [0, 1.62, 0], r: [0.45, 0.385, 0.375] }, { t: 'huevo', en: [0.08, 1.5, 0.3], r: [0.12, 0.09, 0.1], lados: true, k: 0.05 }, { t: 'cono', en: [0.28, 1.86, -0.02], r: 0.14, r2: 0.03, h: 0.23, gira: [0, 0, -0.3], lados: true, k: 0.05 }],
    manchas: (c) => [{ t: 'huevo', en: [0, 1.47, 0.36], r: [0.2, 0.13, 0.2], color: c.claro, borde: 0.05 }, ...[0, 0.13, -0.13].map((x) => ({ t: 'capsula', en: [x, 1.9, 0.33], hacia: [x * 0.4, 0.16, -0.2], r: 0.022, color: c.oscuro, borde: 0.012 })), { t: 'capsula', en: [0.46, 1.6, 0.1], hacia: [-0.13, -0.01, 0.12], r: 0.018, lados: true, color: c.oscuro, borde: 0.01 }, { t: 'capsula', en: [0.44, 1.52, 0.1], hacia: [-0.12, 0.0, 0.12], r: 0.018, lados: true, color: c.oscuro, borde: 0.01 }, { t: 'cono', en: [0.29, 1.9, 0.09], r: 0.07, r2: 0.01, h: 0.15, gira: [0, 0, -0.3], lados: true, color: '#f3b0a8', borde: 0.02 }] },
  perro: { color: '#e9c9a0', claro: '#fff5e6', oscuro: '#7a4c2c', ojos: [0.18, 1.69, 0.066], boca: [1.45, 0.26], nariz: { y: 1.6, w: 0.095, h: 0.07, color: '#2a1f1d' }, cejas: 1.83,
    piezas: (c) => [{ t: 'huevo', en: [0, 1.64, 0], r: [0.42, 0.39, 0.38] }, { t: 'huevo', en: [0, 1.52, 0.3], r: [0.21, 0.155, 0.19], k: 0.1, color: c.claro }, { t: 'huevo', en: [0.41, 1.64, -0.02], r: [0.085, 0.25, 0.14], gira: [0, 0, 0.22], lados: true, k: 0.05, color: c.oscuro }],
    manchas: (c) => [{ t: 'huevo', en: [0.2, 1.72, 0.34], r: [0.14, 0.16, 0.14], color: c.oscuro, borde: 0.03 }] },
  llama: { color: '#f7ead6', claro: '#ffffff', oscuro: '#b98f68', lana: '#fff7ea', ojos: [0.16, 1.82, 0.066], boca: [1.6, 0.2], nariz: { y: 1.7, w: 0.06, h: 0.045, color: '#6b4a3c' }, cejas: 1.95, cuello: true,
    piezas: () => [{ t: 'capsula', en: [0, 1.25, -0.03], hacia: [0, 0.45, 0.02], r: 0.2, r2: 0.2 }, { t: 'huevo', en: [0, 1.79, 0.02], r: [0.27, 0.29, 0.29], k: 0.12 }, { t: 'huevo', en: [0, 1.66, 0.25], r: [0.145, 0.125, 0.18], k: 0.1 }, { t: 'capsula', en: [0.15, 2.0, -0.06], hacia: [0.07, 0.29, 0.03], r: 0.065, r2: 0.035, lados: true, k: 0.05 }],
    extra: (c) => ({ tipo: 'lana', color: c.lana, piezas: Array.from({ length: 15 }, (_, i) => { const a = i * 2.399, r = Math.sqrt(i / 15); return { t: 'bola', en: [cos(a) * r * 0.17, 2.06 - r * 0.05, sin(a) * r * 0.17 + 0.0], r: 0.09, k: 0.05 } }) }) },
  persona: { color: '#d79c6c', claro: '#e9b58a', oscuro: '#33241d', piel: true, ojos: [0.175, 1.665, 0.074], boca: [1.44, 0.22], nariz: null, cejas: 1.83,
    piezas: () => [{ t: 'huevo', en: [0, 1.63, 0], r: [0.41, 0.4, 0.375] }, { t: 'huevo', en: [0, 1.46, 0.04], r: [0.3, 0.2, 0.3], k: 0.14 }, { t: 'huevo', en: [0, 1.555, 0.385], r: [0.05, 0.045, 0.055], k: 0.05 }, { t: 'huevo', en: [0.41, 1.6, -0.02], r: [0.055, 0.085, 0.06], lados: true, k: 0.03 }],
    manchas: () => [{ t: 'huevo', en: [0.24, 1.53, 0.34], r: [0.1, 0.07, 0.12], lados: true, color: '#e8866f', borde: 0.06 }],
    extra: (c) => ({ tipo: 'pelo', color: c.pelo || '#33241d', piezas: PEINADOS[c.peinado || 'corto']() }) }
}
const gorroPelo = () => [{ t: 'huevo', en: [0, 1.72, -0.06], r: [0.445, 0.4, 0.4] }, { t: 'huevo', en: [0, 1.5, 0.34], r: [0.36, 0.33, 0.3], quita: true, k: 0.06 }]
const PEINADOS = {
  corto: () => [...gorroPelo(), ...Array.from({ length: 9 }, (_, i) => ({ t: 'cono', en: [-0.28 + i * 0.07, 1.93 + 0.06 * sin(i * 1.3), 0.16 + 0.05 * cos(i * 2)], r: 0.09, r2: 0.02, h: 0.2, gira: [0.7 - 0.05 * i, 0, (i - 4) * -0.18], k: 0.05 }))],
  largo: () => [...gorroPelo(), { t: 'huevo', en: [0.33, 1.45, -0.05], r: [0.13, 0.34, 0.2], lados: true, k: 0.08 }, { t: 'huevo', en: [0, 1.4, -0.27], r: [0.38, 0.42, 0.14], k: 0.08 }, { t: 'huevo', en: [0.14, 1.94, 0.24], r: [0.26, 0.09, 0.12], gira: [0.4, 0, -0.35], k: 0.06 }],
  mono: () => [...gorroPelo(), { t: 'bola', en: [0, 2.17, -0.12], r: 0.17, k: 0.05 }, { t: 'huevo', en: [0.16, 1.95, 0.22], r: [0.24, 0.08, 0.12], gira: [0.4, 0, -0.3], lados: true, k: 0.05 }]
}

// ── La ropa ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const peso = (...pares) => (x, y, z) => { const o = {}; for (const [h, a, b] of pares) { const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1e-6, t = clamp(((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / l), d = Math.hypot(x - a[0] - ab[0] * t, y - a[1] - ab[1] * t, z - a[2] - ab[2] * t); o[B[h]] = (o[B[h]] || 0) + 1 / (d + 0.02) ** 5 } return o }
const TRONCO = [['hips', [0, 0.36, 0], [0, 0.5, 0]], ['spine', [0, 0.62, 0], [0, 0.82, 0]], ['chest', [0, 0.98, 0], [0, 1.16, 0]]]
const BRAZO = (s) => { const L = s > 0 ? '.l' : '.r'; return [['chest', [0, 1.0, 0], [s * 0.13, 1.08, 0]], ['upperarm' + L, [s * 0.24, 1.107, 0], [s * 0.42, 1.107, 0]], ['lowerarm' + L, [s * 0.5, 1.107, 0], [s * 0.7, 1.107, 0]]] }
const PIERNA = (s) => { const L = s > 0 ? '.l' : '.r'; return [['hips', [s * 0.1, 0.5, 0], [s * 0.1, 0.45, 0]], ['upperleg' + L, [s * 0.171, 0.45, 0], [s * 0.171, 0.33, 0]], ['lowerleg' + L, [s * 0.171, 0.25, 0], [s * 0.171, 0.17, 0]]] }
const normaliza = (o) => { const s = Object.values(o).reduce((a, b) => a + b, 0) || 1; for (const k in o) o[k] /= s; return o }
const conLado = (f) => (x, y, z) => f(x >= 0 ? 1 : -1)(x, y, z)

function vestir(d, c) {
  const an = d.ancho || 1, piel = c.color, m = []
  const mete = (tipo, piezas, o) => m.push([tipo, piezas, o])
  // Lo que se ve del cuerpo: brazos con sus manos y, sin pantalón, las piernas.
  for (const s of [1, -1]) {
    const L = s > 0 ? '.l' : '.r'
    mete(c.piel ? 'piel' : 'pelo', [{ t: 'capsula', en: [s * 0.45, 1.107, 0], hacia: [s * 0.28, 0, 0], r: 0.076, r2: 0.066 }, { t: 'huevo', en: [s * 0.815, 1.105, 0.005], r: [0.105, 0.07, 0.092], k: 0.06, color: c.mano || (c.piel ? undefined : tono(piel, 0.86)) }, { t: 'capsula', en: [s * 0.785, 1.1, 0.05], hacia: [s * 0.045, 0.005, 0.065], r: 0.036, r2: 0.03, k: 0.03, color: c.mano || (c.piel ? undefined : tono(piel, 0.86)) }],
      { color: piel, caja: [s > 0 ? 0.3 : -1.02, 0.95, -0.2, s > 0 ? 1.02 : -0.3, 1.27, 0.25], paso: 0.018, pesos: peso(['lowerarm' + L, [s * 0.5, 1.107, 0], [s * 0.68, 1.107, 0]], ['hand' + L, [s * 0.8, 1.105, 0], [s * 0.86, 1.105, 0]]) })
  }
  const pata = d.falda ? piel : d.abajo
  for (const s of [1, -1]) {
    mete(d.falda ? (c.piel ? 'piel' : 'pelo') : 'tela', [{ t: 'capsula', en: [s * 0.16, 0.48, 0], hacia: [s * 0.01, -0.3, 0.005], r: (d.falda ? 0.1 : 0.142) * an, r2: d.falda ? 0.085 : 0.12 }, ...(d.falda ? [] : [{ t: 'aro', en: [s * 0.171, 0.155, 0.005], r: 0.098, g: 0.034, gira: [PI / 2, 0, 0], k: 0.02, color: tono(pata, 0.88) }])],
      { color: pata, caja: [s > 0 ? -0.02 : -0.42, 0.05, -0.25, s > 0 ? 0.42 : 0.02, 0.72, 0.25], paso: 0.02, pesos: peso(...PIERNA(s)) })
    const zap = d.zapatos || '#fff6ea'
    mete('cuero', [{ t: 'huevo', en: [s * 0.175, 0.085, 0.045], r: [0.12, 0.092, 0.185] }, { t: 'huevo', en: [s * 0.175, 0.135, -0.04], r: [0.1, 0.09, 0.1], k: 0.05 }, { t: 'caja', en: [s * 0.175, -0.06, 0], medio: [0.3, 0.07, 0.4], quita: true, k: 0.02 }],
      { color: zap, franjas: [{ y: 0, alto: 0.042, color: d.suela || '#f3e3cf' }], caja: [s > 0 ? 0 : -0.36, -0.02, -0.22, s > 0 ? 0.36 : 0, 0.28, 0.3], paso: 0.018, pesos: peso(['foot' + (s > 0 ? '.l' : '.r'), [s * 0.171, 0.12, -0.03], [s * 0.171, 0.05, 0.06]], ['toes' + (s > 0 ? '.l' : '.r'), [s * 0.171, 0.04, 0.2], [s * 0.171, 0.04, 0.24]]) })
  }
  if (!d.falda) mete('tela', [{ t: 'huevo', en: [0, 0.5, 0], r: [0.3 * an, 0.17, 0.25 * an] }], { color: d.abajo, caja: [-0.45, 0.28, -0.4, 0.45, 0.72, 0.4], pesos: peso(TRONCO[0], TRONCO[1], ...PIERNA(1).slice(1, 2), ...PIERNA(-1).slice(1, 2)) })
  else mete('tela', [{ t: 'cono', en: [0, 0.3, 0], r: 0.36 * an, r2: 0.2, h: 0.42 }, { t: 'caja', en: [0, 0.03, 0], medio: [0.6, 0.18, 0.6], quita: true, k: 0.015 }], { color: d.abajo, franjas: [{ y: 0.25, alto: 0.02, color: d.ribete || tono(d.abajo, 1.5) }], caja: [-0.55, 0.1, -0.5, 0.55, 0.85, 0.5], paso: 0.022, pesos: peso(TRONCO[0], TRONCO[1]) })
  // La polera (o la camisa): el tronco y las mangas, de una pieza.
  const manga = d.manga ?? 0.66
  mete(d.tejido || 'tela', [{ t: 'huevo', en: [0, 0.8, 0], r: [0.3 * an, 0.33, 0.245 * an] }, { t: 'huevo', en: [0, 0.64, 0.02], r: [0.31 * an, 0.17, 0.27 * an], k: 0.12 }, { t: 'capsula', en: [0.13, 1.06, 0], hacia: [manga - 0.13, 0.045, 0], r: 0.125, r2: 0.1, lados: true, k: 0.07 }, { t: 'aro', en: [manga, 1.106, 0], r: 0.072, g: 0.03, gira: [0, PI / 2, 0], lados: true, k: 0.02, color: d.puno || tono(d.ropa, 0.86) }, ...((d.extra || []).includes('overol') ? [] : [{ t: 'aro', en: [0, 0.53, 0.015], r: 0.268 * an, g: 0.034, gira: [PI / 2, 0, 0], k: 0.03, color: d.puno || tono(d.ropa, 0.86) }]), { t: 'aro', en: [0, 1.17, 0.01], r: 0.155, g: 0.042, gira: [PI / 2 + 0.12, 0, 0], k: 0.03, color: d.cuelloColor || tono(d.ropa, 0.86) }],
    { color: d.ropa, franjas: d.rayas ? [0.6, 0.7, 0.8, 0.9].map((y) => ({ y, alto: 0.026, color: d.rayas })) : [], manchas: d.panza ? [{ t: 'huevo', en: [0, 0.78, 0.26], r: [0.17, 0.24, 0.12], color: d.panza, borde: 0.01 }] : [], caja: [-0.84, 0.38, -0.42, 0.84, 1.32, 0.42], paso: 0.021,
      pesos: (x, y, z) => {
        // Del pecho a la manga, de a poco: sin eso se marca un pliegue en la axila al bajar el brazo.
        const k = suave((abs(x) - 0.14) / 0.2) * suave((y - 0.86 + max(0, abs(x) - 0.3)) / 0.14), a = normaliza(peso(...TRONCO)(x, y, z)), b = normaliza(conLado((s) => peso(...BRAZO(s)))(x, y, z)), o = {}
        for (const h in a) o[h] = (o[h] || 0) + a[h] * (1 - k); for (const h in b) o[h] = (o[h] || 0) + b[h] * k
        return o
      } })
  const ex = new Set(d.extra || []), tr = { pesos: peso(...TRONCO) }
  if (ex.has('overol')) {
    const k = d.overol || d.abajo
    mete('tela', [{ t: 'huevo', en: [0, 0.6, 0.015], r: [0.35 * an, 0.215, 0.315 * an] }, { t: 'caja', en: [0, 0.87, 0.245 * an], medio: [0.17, 0.15, 0.03], r: 0.03, gira: [-0.16, 0, 0], k: 0.05 }, { t: 'capsula', en: [0.135, 0.98, 0.235 * an], hacia: [0.03, 0.17, -0.15], r: 0.036, lados: true, k: 0.02 }, { t: 'capsula', en: [0.165, 1.16, 0.06], hacia: [-0.02, -0.02, -0.16], r: 0.04, lados: true, k: 0.03 }, { t: 'capsula', en: [0.145, 1.12, -0.13], hacia: [-0.06, -0.4, -0.15], r: 0.042, lados: true, k: 0.03 }, { t: 'caja', en: [0, 0.8, 0.282 * an], medio: [0.085, 0.06, 0.018], r: 0.02, k: 0.012, color: tono(k, 1.18) }], { color: k, caja: [-0.46, 0.36, -0.42, 0.46, 1.25, 0.42], ...tr })
    mete('liso', [{ t: 'bola', en: [0.13, 0.965, 0.262 * an], r: 0.03, lados: true }], { color: '#ffcf4a', caja: [-0.2, 0.9, 0.15, 0.2, 1.02, 0.34], paso: 0.01, ...tr })
  }
  if (ex.has('chal')) mete('lana', [{ t: 'huevo', en: [0, 1.06, -0.01], r: [0.33 * an, 0.155, 0.27 * an] }, { t: 'cono', en: [0, 1.02, 0.18], r: 0.17, r2: 0.03, h: 0.3, gira: [PI - 0.22, 0, 0], k: 0.07 }, { t: 'huevo', en: [0, 1.26, 0], r: [0.17, 0.12, 0.17], quita: true, k: 0.05 }], { color: d.chal || '#e5636e', caja: [-0.46, 0.66, -0.42, 0.46, 1.26, 0.44], pesos: peso(TRONCO[1], TRONCO[2]) })
  if (ex.has('banda')) mete('tela', [{ t: 'huevo', en: [0, 0.8, 0], r: [0.345 * an, 0.4, 0.285 * an] }, { t: 'huevo', en: [0, 0.64, 0.02], r: [0.35 * an, 0.215, 0.31 * an], k: 0.12 }, { t: 'caja', en: [0.637, 0.236, 0], medio: [1.4, 0.8, 1], gira: [0, 0, 0.82], r: 0.01, quita: true, k: 0.012 }, { t: 'caja', en: [-0.607, 1.474, 0], medio: [1.4, 0.8, 1], gira: [0, 0, 0.82], r: 0.01, quita: true, k: 0.012 }], { color: '#e5383b', manchas: [{ t: 'caja', en: [0.02, 0.86, 0], medio: [1.4, 0.026, 1], gira: [0, 0, 0.82], r: 0.005, color: '#fff7ec', borde: 0.004 }], caja: [-0.5, 0.42, -0.42, 0.5, 1.24, 0.44], ...tr })
  if (ex.has('saco')) mete('tela', [{ t: 'capsula', en: [0.06, 1.12, 0.17], hacia: [-0.045, -0.3, 0.1], r: 0.045, lados: true, k: 0.02 }], { color: d.solapa || tono(d.ropa, 1.4), caja: [-0.2, 0.72, 0, 0.2, 1.25, 0.42], ...tr })
  // El delantal abraza la panza: es el mismo cuerpo un poco más ancho, recortado por delante, con su bolsillo y sus tiras.
  if (ex.has('delantal')) mete('tela', [{ t: 'huevo', en: [0, 0.8, 0], r: [0.325 * an, 0.36, 0.272 * an] }, { t: 'huevo', en: [0, 0.58, 0.02], r: [0.345 * an, 0.25, 0.305 * an], k: 0.12 }, { t: 'caja', en: [0, 0.7, -0.33], medio: [0.7, 0.7, 0.36], quita: true, r: 0.01, k: 0.02 }, { t: 'caja', en: [0.58, 1.02, 0.1], medio: [0.41, 0.17, 0.5], lados: true, quita: true, r: 0.05, k: 0.03 }, { t: 'caja', en: [0, 1.22, 0.1], medio: [0.6, 0.15, 0.5], quita: true, r: 0.01, k: 0.02 }, { t: 'aro', en: [0, 0.68, 0.0], r: 0.312 * an, g: 0.02, gira: [PI / 2, 0, 0], k: 0.015, color: tono(d.delantal || '#f6ead2', 0.88) }, { t: 'caja', en: [0, 0.56, 0.318 * an], medio: [0.11, 0.075, 0.022], r: 0.03, k: 0.012, color: tono(d.delantal || '#f6ead2', 0.88) }], { color: d.delantal || '#f6ead2', caja: [-0.5, 0.3, -0.42, 0.5, 1.12, 0.44], ...tr })
  if (ex.has('mochila')) mete('tela', [{ t: 'caja', en: [0, 0.84, -0.33], medio: [0.22, 0.25, 0.12], r: 0.1 }, { t: 'caja', en: [0, 0.76, -0.45], medio: [0.15, 0.11, 0.045], r: 0.04, k: 0.03, color: tono(d.mochila || '#f4a93c', 0.85) }, { t: 'capsula', en: [0.17, 1.13, 0.1], hacia: [0.02, -0.42, 0.15], r: 0.032, lados: true, k: 0.02, color: tono(d.mochila || '#f4a93c', 0.85) }, { t: 'capsula', en: [0.17, 1.14, 0.1], hacia: [0, 0.0, -0.3], r: 0.032, lados: true, k: 0.02, color: tono(d.mochila || '#f4a93c', 0.85) }], { color: d.mochila || '#f4a93c', caja: [-0.36, 0.5, -0.56, 0.36, 1.24, 0.42], pesos: peso(TRONCO[1], TRONCO[2]) })
  return m
}
/** Lo que va en la cabeza: sombreros, gorro, lentes. */
function sombreros(d, E) {
  const ex = new Set(d.extra || []), m = [], y = d.alturaSombrero ?? (E.cuello ? 2.1 : 1.95)
  if (ex.has('copa')) m.push(['tela', [{ t: 'cono', en: [0, y, -0.02], r: 0.22, r2: 0.235, h: 0.33 }, { t: 'caja', en: [0, y + 0.62, -0.02], medio: [0.5, 0.2, 0.5], quita: true, k: 0.03 }, { t: 'disco', en: [0, y - 0.02, -0.02], r: 0.42, g: 0.03, gira: [PI / 2, 0, 0], k: 0.03 }], { color: '#2b2838', franjas: [{ y: y + 0.075, alto: 0.042, color: '#e5383b' }], caja: [-0.5, y - 0.15, -0.5, 0.5, y + 0.6, 0.5] }])
  if (ex.has('chef')) m.push(['tela', [{ t: 'cono', en: [0, y - 0.03, -0.02], r: 0.24, r2: 0.25, h: 0.15 }, ...[0, 1, 2, 3, 4, 5].map((i) => ({ t: 'bola', en: [cos(i * 1.047) * 0.16, y + 0.27, sin(i * 1.047) * 0.16 - 0.02], r: 0.155, k: 0.06 })), { t: 'bola', en: [0, y + 0.33, -0.02], r: 0.18, k: 0.06 }], { color: '#f3efe6', caja: [-0.45, y - 0.3, -0.45, 0.45, y + 0.6, 0.45] }])
  if (ex.has('paja')) m.push(['lana', [{ t: 'cono', en: [0, y - 0.02, -0.02], r: 0.24, r2: 0.17, h: 0.16 }, { t: 'disco', en: [0, y - 0.05, -0.02], r: 0.52, g: 0.028, gira: [PI / 2, 0, 0], k: 0.04 }], { color: '#eac67c', franjas: [{ y: y + 0.035, alto: 0.028, color: '#c4473a' }], caja: [-0.6, y - 0.35, -0.6, 0.6, y + 0.4, 0.6] }])
  if (ex.has('gorra')) m.push(['tela', [{ t: 'huevo', en: [0, y - 0.12, -0.03], r: [0.38, 0.24, 0.36] }, { t: 'caja', en: [0, y - 0.42, 0], medio: [0.6, 0.24, 0.6], quita: true, k: 0.02 }, { t: 'huevo', en: [0, y - 0.12, 0.36], r: [0.25, 0.035, 0.2], k: 0.04 }], { color: d.gorra || '#e5484d', caja: [-0.5, y - 0.3, -0.5, 0.5, y + 0.3, 0.62] }])
  if (ex.has('chullo')) m.push(['lana', [{ t: 'huevo', en: [0, y - 0.14, -0.03], r: [0.445, 0.34, 0.415] }, { t: 'caja', en: [0, y - 0.52, 0], medio: [0.7, 0.3, 0.7], quita: true, k: 0.02 }, { t: 'aro', en: [0, y - 0.21, -0.03], r: 0.42, g: 0.045, gira: [PI / 2, 0, 0], k: 0.03, color: '#fff2dd' }, { t: 'bola', en: [0, y + 0.25, -0.03], r: 0.1, k: 0.02, color: '#fff2dd' }], { color: d.gorra || '#e5484d', franjas: [{ y: y - 0.07, alto: 0.03, color: '#f9c23c' }, { y: y + 0.02, alto: 0.016, color: '#2fb3a8' }, { y: y + 0.08, alto: 0.016, color: '#fff2dd' }], caja: [-0.56, y - 0.35, -0.56, 0.56, y + 0.42, 0.56] }])
  if (ex.has('naranja')) m.push(['cuero', [{ t: 'huevo', en: [0, y + 0.09, -0.06], r: [0.125, 0.112, 0.125] }, { t: 'huevo', en: [0.05, y + 0.21, -0.06], r: [0.075, 0.014, 0.036], gira: [0, 0.4, 0.35], k: 0.01, color: '#4f9a3d' }, { t: 'capsula', en: [0, y + 0.19, -0.06], hacia: [0, 0.035, 0], r: 0.012, color: '#6b4a2a', k: 0.01 }], { color: '#ff9a2e', paso: 0.012, caja: [-0.2, y - 0.1, -0.3, 0.2, y + 0.3, 0.2] }])
  if (ex.has('lazo')) m.push(['tela', [{ t: 'cono', en: [0.24, y + 0.02, 0.1], r: 0.02, r2: 0.085, h: 0.14, gira: [0.2, 0, 1.4], k: 0.02 }, { t: 'cono', en: [0.24, y + 0.02, 0.1], r: 0.02, r2: 0.085, h: 0.14, gira: [0.2, 0, -1.4], k: 0.02 }, { t: 'bola', en: [0.24, y + 0.02, 0.11], r: 0.045, k: 0.02 }], { color: d.lazo || '#f0526e', caja: [0, y - 0.15, -0.1, 0.5, y + 0.2, 0.3], paso: 0.014 }])
  return m
}

// ── La cara ─────────────────────────────────────────────────────────────────────────────────────────────────────────
let texOjo
function ojo() {
  if (texOjo) return texOjo
  const c = document.createElement('canvas'); c.width = 512; c.height = 256
  const x = c.getContext('2d'); x.fillStyle = '#fffdf9'; x.fillRect(0, 0, 512, 256)
  // El frente de la esfera cae en u=0.25: ahí va el iris.
  const g = x.createRadialGradient(128, 128, 4, 128, 128, 52); g.addColorStop(0, '#6b3f24'); g.addColorStop(0.62, '#4a2817'); g.addColorStop(1, '#24120b')
  x.fillStyle = g; x.beginPath(); x.ellipse(128, 128, 50, 50, 0, 0, 7); x.fill()
  x.fillStyle = '#0d0706'; x.beginPath(); x.ellipse(128, 128, 30, 30, 0, 0, 7); x.fill()
  x.fillStyle = 'rgba(255,190,120,.35)'; x.beginPath(); x.ellipse(128, 152, 26, 13, 0, 0, 7); x.fill()
  x.fillStyle = '#ffffff'; x.beginPath(); x.ellipse(144, 108, 13, 13, 0, 0, 7); x.fill(); x.beginPath(); x.ellipse(113, 142, 6, 6, 0, 0, 7); x.fill()
  texOjo = new THREE.CanvasTexture(c); texOjo.colorSpace = THREE.SRGBColorSpace; texOjo.anisotropy = 8
  return texOjo
}
// Cada gesto: párpado de arriba y de abajo (0 abierto, 1 cerrado), su inclinación, las cejas (alto, giro) y la boca
// (sonrisa de -1 a 1, abierta de 0 a 1, ancho).
const GESTOS = {
  normal: { pa: 0.1, pb: 0, gi: 0, cy: 0, cg: 0, s: 0.35, a: 0, w: 1 },
  feliz: { pa: 0.05, pb: 0.28, gi: 0, cy: 0.035, cg: 0.05, s: 1, a: 0.42, w: 1.15 },
  rie: { pa: 0.55, pb: 0.5, gi: 0, cy: 0.045, cg: 0.1, s: 1, a: 0.85, w: 1.25 },
  triste: { pa: 0.34, pb: 0.08, gi: -0.42, cy: 0.012, cg: -0.42, s: -0.7, a: 0, w: 0.9 },
  llora: { pa: 0.55, pb: 0.4, gi: -0.5, cy: 0.02, cg: -0.55, s: -1, a: 0.45, w: 1.05 },
  enojado: { pa: 0.4, pb: 0.18, gi: 0.5, cy: -0.045, cg: 0.55, s: -0.7, a: 0.12, w: 1 },
  sorpresa: { pa: -0.25, pb: -0.1, gi: 0, cy: 0.085, cg: 0, s: 0, a: 0.6, w: 0.55, o: 1.12 },
  miedo: { pa: -0.2, pb: 0, gi: -0.25, cy: 0.06, cg: -0.5, s: -0.55, a: 0.28, w: 1.15, o: 1.08 },
  pillo: { pa: 0.42, pb: 0.22, gi: 0.12, cy: 0.0, cg: 0.2, s: 0.8, a: 0, w: 1, lado: 1 },
  serio: { pa: 0.3, pb: 0.05, gi: 0.05, cy: -0.015, cg: 0.1, s: -0.12, a: 0, w: 0.85 },
  dormido: { pa: 1, pb: 0.05, gi: 0, cy: -0.01, cg: -0.05, s: 0.1, a: 0.12, w: 0.5 }
}
function pintarBoca(x, W, H, b) {
  x.clearRect(0, 0, W, H)
  const cx = W / 2 + (b.lado || 0) * 22, cy = H * 0.42, w = W * 0.3 * b.w, s = b.s, a = b.a
  x.lineCap = 'round'; x.lineJoin = 'round'
  const sube = s * H * 0.13
  if (a < 0.06) {
    x.strokeStyle = b.linea; x.lineWidth = 15; x.beginPath(); x.moveTo(cx - w, cy - sube * 0.75); x.quadraticCurveTo(cx, cy + sube * 1.35, cx + w, cy - sube * (b.lado ? 1.9 : 0.75)); x.stroke()
    return
  }
  const h = a * H * 0.5, sup = cy - sube * 0.75
  const forma = () => { x.beginPath(); x.moveTo(cx - w, sup); x.quadraticCurveTo(cx, cy + sube * 0.55 - h * 0.08, cx + w, sup); x.bezierCurveTo(cx + w * 0.92, sup + h * 1.15 + sube * 0.4, cx + w * 0.45, cy + h * 0.95 + sube * 0.8, cx, cy + h * 0.95 + sube * 0.8); x.bezierCurveTo(cx - w * 0.45, cy + h * 0.95 + sube * 0.8, cx - w * 0.92, sup + h * 1.15 + sube * 0.4, cx - w, sup); x.closePath() }
  forma(); x.fillStyle = '#5c1622'; x.fill()
  x.save(); forma(); x.clip()
  x.fillStyle = '#ee6b78'; x.beginPath(); x.ellipse(cx, cy + h * 1.02 + sube * 0.8, w * 0.66, h * 0.55, 0, 0, 7); x.fill()
  if (a > 0.2) { x.fillStyle = '#fffdf7'; x.beginPath(); x.roundRect(cx - w * 0.72, sup - H * 0.1, w * 1.44, H * 0.1 + min(H * 0.1, h * 0.36) + max(0, sube * 0.7), 18); x.fill() }
  x.restore()
  forma(); x.strokeStyle = b.linea; x.lineWidth = 9; x.stroke()
}

// ── El ser ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const hechos = new Map()
/** Una figura con su ropa. Lo que se moldea se guarda: dos iguales comparten su malla. */
export function Ser(d) {
  const E = ESPECIES[d.es] || ESPECIES.oso, c = { ...E, color: d.color || E.color, claro: d.claro || E.claro, oscuro: d.oscuro || E.oscuro, lana: d.lana || E.lana, pelo: d.pelo, peinado: d.peinado, mano: d.mano }
  const clave = JSON.stringify(d)
  if (!hechos.has(clave)) {
    // `fino: false`: los que llenan la plaza, de lejos y desenfocados, con la mitad de puntos.
    const G = d.fino === false ? 1.45 : 1, m = (piezas, o = {}) => moldear(piezas, { ...o, paso: (o.paso || 0.02) * G })
    const ropa = vestir(d, c).map(([tipo, piezas, o]) => ({ tipo, o, g: m(piezas, o) }))
    const cab = m([...E.piezas(c), ...(E.cuello ? [] : [{ t: 'capsula', en: [0, 1.2, -0.01], hacia: [0, 0.2, 0], r: 0.135, k: 0.05 }])], { color: c.color, manchas: E.manchas ? E.manchas(c) : [], paso: 0.019, caja: [-0.75, 1.1, -0.6, 0.75, 2.65, 0.75] })
    const encima = []
    if (E.extra) { const x = E.extra(c); encima.push({ tipo: x.tipo, g: m(x.piezas, { color: x.color, paso: 0.024, caja: [-0.75, 0.95, -0.7, 0.75, 2.5, 0.7] }) }) }
    for (const [tipo, piezas, o] of sombreros(d, E)) encima.push({ tipo, o, g: m(piezas, { paso: 0.02, ...o }) })
    hechos.set(clave, { ropa, cab, encima })
  }
  const H = hechos.get(clave)
  const raiz = new THREE.Group(), huesos = MOV.huesos.map((h) => { const b = new THREE.Bone(); b.name = h.n; b.position.fromArray(h.t); b.quaternion.fromArray(h.q); return b })
  MOV.huesos.forEach((h, i) => (h.p < 0 ? raiz : huesos[h.p]).add(huesos[i]))
  raiz.updateMatrixWorld(true)
  const esqueleto = new THREE.Skeleton(huesos), reposo = huesos.map((b) => b.getWorldQuaternion(new THREE.Quaternion()))
  for (const { tipo, o, g } of H.ropa) { const m = new THREE.SkinnedMesh(g, mate(tipo, { franjas: o.franjas })); m.bind(esqueleto, new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; raiz.add(m) }
  // La cabeza cuelga de su hueso; todo lo suyo va en las medidas de pie.
  const cabeza = new THREE.Group(), hc = huesos[B.head]; hc.add(cabeza)
  cabeza.matrixAutoUpdate = false; cabeza.matrix.copy(hc.matrixWorld).invert().multiply(new THREE.Matrix4().makeTranslation(0, E.cuello ? 0 : -0.085, 0))
  const pon = (g, m) => { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; cabeza.add(x); return x }
  pon(H.cab, mate(E.piel ? 'piel' : 'pelo'))
  for (const { tipo, o, g } of H.encima) pon(g, mate(tipo, { franjas: o && o.franjas }))
  const campo = H.cab.userData.campo, liso = (color, o) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2, ...o })
  if (E.nariz) { const n = E.nariz, z = frente(campo, 0, n.y), m = pon(new THREE.SphereGeometry(1, 28, 20), liso(n.color, { roughness: 0.28, clearcoat: 1 })); m.scale.set(n.w, n.h, 0.05); m.position.set(0, n.y, z - 0.008); m.rotation.x = -0.2 }
  // Los ojos: una bola que gira dentro de sus párpados.
  const [ox, oy, or] = E.ojos, pelo = c.color, ojos = [1, -1].map((s) => {
    const g = new THREE.Group(), z = frente(campo, s * ox, oy), n = V(campo(s * ox + 0.03, oy, z) - campo(s * ox - 0.03, oy, z), 0, campo(s * ox, oy, z + 0.03) - campo(s * ox, oy, z - 0.03)).normalize()
    g.position.set(s * ox, oy, z - or * 0.32); g.rotation.y = Math.atan2(n.x, n.z) * 0.62; g.scale.set(or * 1.12, or * 1.32, or * 0.92); cabeza.add(g)
    const bola = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), new THREE.MeshPhysicalMaterial({ map: ojo(), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 })); bola.rotation.y = 0; g.add(bola)
    const mp = new THREE.MeshPhysicalMaterial({ color: E.piel ? pelo : tono(pelo, 0.9), roughness: 0.85, sheen: 0.5, side: THREE.DoubleSide })
    const arriba = new THREE.Mesh(new THREE.SphereGeometry(1.09, 32, 16, 0, PI * 2, 0, PI / 2), mp), abajo = new THREE.Mesh(new THREE.SphereGeometry(1.085, 32, 16, 0, PI * 2, PI / 2, PI / 2), mp)
    arriba.rotation.order = abajo.rotation.order = 'ZXY'; g.add(arriba, abajo)
    return { g, bola, arriba, abajo, s, base: g.scale.clone() }
  })
  const mc = new THREE.MeshPhysicalMaterial({ color: E.piel ? c.pelo || '#33241d' : c.oscuro, roughness: 0.9 }), cejas = [1, -1].map((s) => { const m = pon(new THREE.CapsuleGeometry(0.021, 0.085, 6, 12), mc); m.userData = { s, y: E.cejas, x: ox * 1.02 }; return m })
  if (d.mujer) for (const e of ojos) for (const k of [0, 1]) { const p = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.42, 4, 8), liso('#1d1414')); p.position.set(e.s * (0.86 + k * 0.1), 0.52 - k * 0.32, 0.5); p.rotation.set(0.3, 0, -e.s * (0.95 + k * 0.25)); e.arriba.add(p) }
  // La boca, pintada sobre el hocico: se vuelve a dibujar solo cuando cambia.
  const [by, bw] = E.boca, tela = document.createElement('canvas'); tela.width = 512; tela.height = 384
  const pincel = tela.getContext('2d'), tex = new THREE.CanvasTexture(tela); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8
  const bocaM = new THREE.Mesh(parche(campo, { x: 0, y: by - 0.035, w: bw * 1.55, h: bw * 1.16, desde: 1.2 }), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))
  bocaM.renderOrder = 3; cabeza.add(bocaM)
  let dibujada = ''
  const ex = new Set(d.extra || [])
  if (ex.has('lentes')) { const ml = liso(d.lentes || '#3a2a30', { roughness: 0.3 }), z = frente(campo, ox, oy) + 0.055; for (const s of [1, -1]) { const m = pon(new THREE.TorusGeometry(or * 1.95, 0.0145, 12, 40), ml); m.position.set(s * (ox + 0.012), oy - 0.01, z); m.rotation.y = s * 0.2; const v = pon(new THREE.CircleGeometry(or * 1.9, 32), new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.1, roughness: 0.12, envMapIntensity: 0.5, color: '#ffffff', depthWrite: false })); v.castShadow = false; v.position.copy(m.position); v.rotation.copy(m.rotation) } const p = pon(new THREE.CapsuleGeometry(0.012, max(0.01, (ox - or * 1.9) * 2), 4, 8), ml); p.rotation.z = PI / 2; p.position.set(0, oy + 0.01, z + 0.03) }
  if (ex.has('bigote')) { const z = frente(campo, 0.07, by + 0.075); const g = moldear([{ t: 'capsula', en: [0.02, by + 0.07, z + 0.02], hacia: [0.17, -0.025, -0.05], r: 0.05, r2: 0.012, lados: true, k: 0.04 }, { t: 'capsula', en: [0.17, by + 0.047, z - 0.025], hacia: [0.055, 0.06, -0.03], r: 0.018, r2: 0.01, lados: true, k: 0.03 }], { color: d.bigote || '#3a2a26', paso: 0.012, caja: [-0.4, by - 0.1, z - 0.2, 0.4, by + 0.25, z + 0.15] }); pon(g, mate('pelo')) }

  const yo = { raiz, cabeza, huesos, d, alto: (E.cuello ? 2.35 : 2.15) * (d.tam || 1), tam: d.tam || 1, manos: [huesos[B['hand.l']], huesos[B['hand.r']]] }
  raiz.scale.setScalar(d.tam || 1)
  const p1 = poseNueva(), mw = new THREE.Matrix4(), inv = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler()
  const enMundo = (i, q) => { q.identity(); for (let b = huesos[i]; b !== raiz; b = b.parent) q.premultiply(b.quaternion); return q }
  /** Gira un hueso en los ejes del cuerpo (x adelante-atrás, y a los lados, z ladear). */
  function gira(nombre, x, y, z) { const i = B[nombre], b = huesos[i]; enMundo(i, q1); const p = q1.clone().multiply(b.quaternion.clone().invert()); q2.setFromEuler(e1.set(x, y, z, 'YXZ')); b.quaternion.copy(p.clone().invert().multiply(q2).multiply(q1)) }
  const dondeEsta = (i) => { const v = V(0, 0, 0), m = new THREE.Matrix4(); let b = huesos[i]; m.compose(b.position, b.quaternion, b.scale); for (b = b.parent; b !== raiz; b = b.parent) m.premultiply(new THREE.Matrix4().compose(b.position, b.quaternion, b.scale)); return v.applyMatrix4(m) }
  const base3 = (x, z) => { const X = x.clone().normalize(), Yv = z.clone().cross(X).normalize(), Z = X.clone().cross(Yv); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Yv, Z)) }
  /** Lleva una mano a un punto del cuerpo, con el codo hacia `codo`. */
  function mano(s, punto, codo, cuanto = 1, muneca) {
    const L = s > 0 ? '.l' : '.r', ia = B['upperarm' + L], ib = B['lowerarm' + L], S = dondeEsta(ia), T = V(...punto), a = 0.242, b = 0.36
    const dir = T.clone().sub(S); let D = dir.length(); D = clamp(D, 0.14, a + b - 0.004); dir.normalize()
    const p = V(...codo); p.addScaledVector(dir, -p.dot(dir)).normalize()
    const x = (a * a - b * b + D * D) / (2 * D), h = Math.sqrt(max(0, a * a - x * x)), C = S.clone().addScaledVector(dir, x).addScaledVector(p, h), F = S.clone().addScaledVector(dir, D)
    const d0 = V(s, 0, 0), z0 = V(0, 0, 1), M0 = base3(d0, z0).invert()
    const u = C.clone().sub(S).normalize(), f = F.clone().sub(C).normalize(), dobla = f.clone().addScaledVector(u, -f.dot(u)); if (dobla.lengthSq() < 1e-6) dobla.copy(p).negate(); dobla.normalize()
    const Ra = base3(u, dobla).multiply(M0), nn = dobla.clone(), fd = nn.addScaledVector(f, -nn.dot(f)); if (fd.lengthSq() < 1e-6) fd.copy(u).negate(); const Rb = base3(f, u.clone().addScaledVector(f, -u.dot(f)).negate().normalize().lengthSq() > 0.5 ? u.clone().addScaledVector(f, -u.dot(f)).negate().normalize() : fd.normalize()).multiply(M0)
    for (const [i, R] of [[ia, Ra], [ib, Rb]]) { const W = R.clone().multiply(reposo[i]); enMundo(MOV.huesos[i].p, q1); huesos[i].quaternion.slerp(q1.invert().multiply(W), cuanto) }
    huesos[B['hand' + L]].quaternion.fromArray(MOV.huesos[B['hand' + L]].q); huesos[B['wrist' + L]].quaternion.fromArray(MOV.huesos[B['wrist' + L]].q)
    if (muneca) gira('hand' + L, ...muneca)
  }

  /** La pose del segundo `t`. `o`: cara, boca ({a, w} de la voz), mira ([x, y] de -1 a 1), cabeza (giro extra), fase, manos. */
  yo.pose = (accion, t, o = {}) => {
    const A = HACE[accion] || HACE.parado, tt = t + (o.fase || 0), P = A(tt, t)
    muestra(P.clip || 'Idle', tt * (P.vel || 1) + (P.desde || 0), p1, P.una)
    huesos.forEach((b, i) => { b.quaternion.copy(p1.q[i]) }); huesos[B.hips].position.copy(p1.p)
    if (P.cadera) huesos[B.hips].position.add(V(...P.cadera))
    if (P.gira) gira('hips', ...P.gira)
    if (P.torso) { gira('spine', P.torso[0] * 0.5, P.torso[1] * 0.5, P.torso[2] * 0.5); gira('chest', P.torso[0] * 0.5, P.torso[1] * 0.5, P.torso[2] * 0.5) }
    const m = o.manos || P.manos || {}
    if (m.l) mano(1, m.l, m.cl || [0.6, -0.5, -0.45], 1, m.ml)
    if (m.r) mano(-1, m.r, m.cr || [-0.6, -0.5, -0.45], 1, m.mr)
    const cb = P.cabeza || [0, 0, 0], g = o.cabeza || [0, 0, 0]
    gira('head', cb[0] + g[0], cb[1] + g[1], cb[2] + g[2])
    // La cara.
    const G = GESTOS[o.cara || P.cara] || GESTOS.normal, v = o.boca, u = (t + (o.fase || 0) * 3.7 + 1.3) % 3.7, pest = u < 0.16 ? sin((u / 0.16) * PI) : 0
    const [mx, my] = o.mira || P.mira || [0.12 * sin(tt * 0.7), 0.05 * sin(tt * 0.9)]
    for (const e of ojos) {
      const k = G.o || 1; e.g.scale.copy(e.base).multiplyScalar(k)
      e.bola.rotation.set(-my * 0.42, mx * 0.5 - e.g.rotation.y * 0.75, 0, 'YXZ')
      const pa = mez(clamp(G.pa + (G.pa > -0.1 && G.pa < 0.5 ? E.parpado || 0 : 0), -0.3, 1), 1, pest), pb = mez(G.pb, 0.12, pest)
      e.arriba.rotation.set(mez(-0.95, 0.42, pa), 0, e.s * G.gi * (1 - pest)); e.abajo.rotation.set(mez(0.98, 0.12, pb), 0, 0)
    }
    for (const c of cejas) { const { s, x, y } = c.userData; let yy = y + G.cy + (G.lado && s < 0 ? 0.06 : 0), xx = s * x, z = frente(campo, xx, yy)
      // En una cabeza angosta la ceja podría caer fuera: se mete hasta apoyarse.
      for (let k = 0; k < 8 && z < 0.02; k++) { xx *= 0.93; yy -= 0.012; z = frente(campo, xx, yy) }
      c.position.set(xx, yy, z + 0.012); c.rotation.set(0, s * 0.3, PI / 2 + s * (G.cg - 0.1)) }
    const b = { s: G.s, a: G.a, w: G.w, lado: G.lado, linea: c.piel ? '#5a2620' : junta(c.oscuro, '#2a1614', 0.55) }
    if (v) { b.a = max(v.a, v.a > 0.05 ? 0.12 : G.a * 0.35); b.w = G.w * (v.w || 1); b.s = G.s * 0.7 }
    b.a = Math.round(b.a * 14) / 14; b.w = Math.round(b.w * 12) / 12
    const k = `${b.s}/${b.a}/${b.w}/${b.lado}`
    if (k !== dibujada) { dibujada = k; pintarBoca(pincel, 512, 384, b); tex.needsUpdate = true }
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
  vende: (t) => ({ clip: 'Idle', cadera: [0, abs(sin(t * 6)) * 0.05, 0], manos: { r: [-0.42, 1.55 + oci(t, 9, 0.06), 0.3], l: [0.42, 0.95 + oci(t, 7, 0.1), 0.38], cr: [-1, -0.2, 0] }, torso: [0, oci(t, 6, 0.1), oci(t, 6, 0.05)], cabeza: [-0.05, 0, oci(t, 6, 0.08)], cara: 'feliz' }),
  celebra: () => ({ clip: 'Cheer', vel: 1.35, cara: 'feliz' }),
  salta: () => ({ clip: 'Jump_Full_Short', vel: 1.1, manos: { l: [0.42, 1.72, 0.1], r: [-0.42, 1.72, 0.1], cl: [1, 0, 0], cr: [-1, 0, 0] }, cara: 'rie' }),
  baila: (t) => { const a = sin(t * 7.4), b = sin(t * 3.7); return { clip: 'Idle', cadera: [a * 0.07, abs(a) * 0.05, 0], gira: [0, a * 0.28, a * 0.1], torso: [0, -a * 0.3, -a * 0.18], manos: { l: [0.42 + a * 0.08, 1.2 + a * 0.38, 0.3], r: [-0.42 + a * 0.08, 1.2 - a * 0.38, 0.3], cl: [1, -0.4, 0], cr: [-1, -0.4, 0] }, cabeza: [0, b * 0.2, a * 0.2], cara: 'feliz' } },
  tieso: (t) => { const a = Math.sign(sin(t * 5)) * min(1, abs(sin(t * 5)) * 3); return { clip: 'Idle', cadera: [a * 0.05, 0, 0], gira: [0, 0, a * 0.07], manos: { l: [0.5, 1.05 + a * 0.18, 0.3], r: [-0.5, 1.05 - a * 0.18, 0.3], cl: [1, 0, 0], cr: [-1, 0, 0] }, cabeza: [0, 0, -a * 0.16], cara: 'miedo' } },
  llora: (t) => ({ clip: 'Idle', torso: [0.3 + oci(t, 14, 0.015), 0, 0], manos: { l: [0.13, 1.42, 0.46], r: [-0.13, 1.42, 0.46], cl: [1, -0.5, 0.1], cr: [-1, -0.5, 0.1] }, cabeza: [0.3, 0, oci(t, 9, 0.02)], cara: 'llora' }),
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
export { ESPECIES, GESTOS }
