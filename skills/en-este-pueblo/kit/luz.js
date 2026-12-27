// La luz y la cámara de cine: el ambiente que envuelve (sale del propio cielo de cada hora), la sombra suave donde dos cosas
// se tocan (GTAO), el fondo desenfocado, un resplandor leve y el revelado. Se dibuja una vez por cuadro.
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'

const LENTE = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, cerca: { value: 0.1 }, lejos: { value: 900 }, foco: { value: 5 }, abre: { value: 0 }, tope: { value: 14 }, px: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse, tDepth; uniform float cerca, lejos, foco, abre, tope; uniform vec2 px;
    float z(vec2 u){ float d = texture2D(tDepth, u).x; return cerca * lejos / (lejos - d * (lejos - cerca)); }
    float coc(float d){ float c = abre * (d - foco) / max(d, 0.05); c = c > 0.0 ? max(0.0, c - 0.6) : min(0.0, c + 1.4) * 0.7; return clamp(c, -tope, tope); }
    void main(){
      vec4 base = texture2D(tDiffuse, vUv); if (abre <= 0.0) { gl_FragColor = base; return; }
      float d0 = z(vUv), c0 = coc(d0); vec3 s = base.rgb; float w = 1.0;
      for (int i = 1; i < 44; i++) {
        float r = sqrt(float(i) / 44.0) * tope, a = float(i) * 2.39996; vec2 u = vUv + vec2(cos(a), sin(a)) * r * px;
        float d = z(u), c = abs(coc(d)); if (d > d0) c = min(c, abs(c0) * 2.0);
        float k = smoothstep(r - 1.0, r + 1.0, c); vec3 q = texture2D(tDiffuse, u).rgb; k *= 1.0 + 1.5 * smoothstep(1.0, 3.0, max(q.r, max(q.g, q.b)));
        s += mix(s / w, q, k); w += 1.0;
      }
      gl_FragColor = vec4(s / w, 1.0); }`
}
const REVELADO = {
  uniforms: { tDiffuse: { value: null }, px: { value: new THREE.Vector2() }, vineta: { value: 0.2 }, tibio: { value: new THREE.Vector3(1.01, 1, 0.985) }, satura: { value: 1.08 } },
  vertexShader: LENTE.vertexShader,
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 px; uniform float vineta, satura; uniform vec3 tibio;
    void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec3 n = texture2D(tDiffuse, vUv + vec2(px.x, 0.)).rgb + texture2D(tDiffuse, vUv - vec2(px.x, 0.)).rgb + texture2D(tDiffuse, vUv + vec2(0., px.y)).rgb + texture2D(tDiffuse, vUv - vec2(0., px.y)).rgb;
      c = clamp(c + (c - n * 0.25) * 0.45, 0.0, 1.0); float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, satura) * tibio;
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.28); vec2 p = vUv - 0.5; c *= 1.0 - vineta * smoothstep(0.35, 0.85, length(p * vec2(0.85, 1.0))); gl_FragColor = vec4(c, 1.0); }`
}

/** Por dentro dibuja a `ESCALA` y la última pasada lo estira al cuadro: un tercio menos de trabajo para la tarjeta, y no se nota. */
const ESCALA = 0.8

export function camara(gl, escena, cam, ancho, alto, o = {}) {
  const W = Math.round(ancho * ESCALA), H = Math.round(alto * ESCALA)
  gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1
  const T = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: o.muestras ?? 4 }), cp = new EffectComposer(gl, T)
  cp.addPass(new RenderPass(escena, cam))
  const ao = new GTAOPass(escena, cam, W, H); ao.blendIntensity = 0.95
  ao.updateGtaoMaterial({ radius: 0.42, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: o.fino ? 24 : 14, distanceFallOff: 1, screenSpaceRadius: false })
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, radiusExponent: 1.4, rings: 2, samples: 12 })
  // Lo transparente (la boca pintada, los vidrios, el humo) y la cúpula del cielo no tapan luz: sin esto dejan motas y rayas.
  ao._overrideVisibility = () => {
    escena.traverseVisible((x) => { const m = x.material; if (m && (x.isPoints || x.isLine || m.transparent || m.side === THREE.BackSide)) ao._visibilityCache.push(x) })
    for (const x of ao._visibilityCache) x.visible = false
  }
  // La sombra suave no tiene detalle fino: a media resolución se ve igual y cuesta la cuarta parte.
  const medir = ao.setSize.bind(ao); ao.setSize = (w, h) => medir(Math.round(w / 2), Math.round(h / 2))
  cp.addPass(ao)
  const lente = new ShaderPass(LENTE); lente.uniforms.px.value.set(1 / W, 1 / H); cp.addPass(lente)
  const brillo = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.1, 0.5, 1.0); cp.addPass(brillo)
  cp.addPass(new OutputPass()); const rev = new ShaderPass(REVELADO); rev.uniforms.px.value.set(1 / W, 1 / H); cp.addPass(rev)
  return {
    ao, lente, brillo, rev,
    /** Un cuadro: `foco` a cuántos metros está lo que importa y `abre`, cuánto se desenfoca lo demás. */
    dibujar(foco, abre) {
      const u = lente.uniforms; u.tDepth.value = ao.depthTexture || ao.normalRenderTarget.depthTexture; u.cerca.value = cam.near; u.lejos.value = cam.far; u.foco.value = foco; u.abre.value = abre * (H / 1920); u.tope.value = 15 * (H / 1920)
      // La sombra, una vez por cuadro: cada pasada que dibuja la escena la volvería a hacer.
      gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = true; cp.render()
    }
  }
}

/** El ambiente: el cielo de la hora, el suelo que rebota y dos ventanales de luz, en un mapa que envuelve todo. */
export function ambiente(gl) {
  const pm = new THREE.PMREMGenerator(gl), hechos = new Map()
  return (clave, H, dentro) => {
    if (hechos.has(clave)) return hechos.get(clave)
    const s = new THREE.Scene(), u = { a: { value: new THREE.Color(H.alto) }, b: { value: new THREE.Color(H.bajo) }, c: { value: new THREE.Color(H.suelo) }, k: { value: dentro ? 0.75 : 1 } }
    s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: u, vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 v; uniform vec3 a, b, c; uniform float k; void main(){ float y = normalize(v).y; vec3 q = y > 0.0 ? mix(b, a, pow(y, 0.55)) : mix(b * 0.8, c, min(1.0, -y * 3.0)); gl_FragColor = vec4(q * k, 1.0); }' })))
    const luz = (x, y, z, w, h, c, f) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(f), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m) }
    luz(16, 22, 18, 16, 12, H.sol, H.fuerza * 1.6); luz(-24, 12, -10, 12, 16, H.cielo, H.fuerza * 0.55)
    const t = pm.fromScene(s, 0.02).texture; hechos.set(clave, t); return t
  }
}
