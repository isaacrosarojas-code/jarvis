/**
 * Lo común de los estilos del núcleo (estilos/): la cabecera GLSL que todos comparten.
 *
 * Cada estilo es un sombreador de fragmentos que pinta la pantalla entera en la tarjeta de video. Recibe:
 *   uRes     tamaño del lienzo en píxeles
 *   uTiempo  segundos desde que empezó
 *   uVoz     0–1 el volumen (tu voz al escuchar, la suya al hablar), ya suavizado
 *   uActivo  0 en espera → 1 despierto
 *   uEscucha, uPiensa, uHabla  0–1 cuánto de cada estado (pasan de uno a otro suave)
 *   uColor   el color del estado (el mismo del resto de la interfaz)
 * y escribe `gl_FragColor`. Se escriben en GLSL ES 1.0 para que funcionen en cualquier tarjeta (WebGL 1).
 */
export const CABECERA = /* glsl */ `
precision highp float;
uniform vec2 uRes;
uniform float uTiempo;
uniform float uVoz;
uniform float uActivo;
uniform float uEscucha;
uniform float uPiensa;
uniform float uHabla;
uniform vec3 uColor;

#define PI 3.14159265
#define TAU 6.2831853

float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float hash31(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }

float ruido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), u.x), u.y);
}
float ruido3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i), hash31(i + vec3(1, 0, 0)), u.x), mix(hash31(i + vec3(0, 1, 0)), hash31(i + vec3(1, 1, 0)), u.x), u.y),
    mix(mix(hash31(i + vec3(0, 0, 1)), hash31(i + vec3(1, 0, 1)), u.x), mix(hash31(i + vec3(0, 1, 1)), hash31(i + vec3(1, 1, 1)), u.x), u.y),
    u.z);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * ruido(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
float fbm3(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * ruido3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }
float fbm3r(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * ruido3(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
/** Coordenadas centradas: el lado corto va de -0.5 a 0.5 (el núcleo vive cerca del centro). */
vec2 centro() { return (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y); }
/** Estrellas finas de fondo (con un leve titilar). */
vec3 estrellas(vec2 p, float densidad) {
  vec3 c = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float esc = 90.0 + float(k) * 140.0;
    vec2 g = p * esc;
    vec2 id = floor(g);
    vec2 h = hash22(id + float(k) * 17.0);
    if (h.x > 1.0 - densidad) {
      vec2 d = fract(g) - 0.5 - (h - 0.5) * 0.6;
      float b = smoothstep(0.08, 0.0, length(d)) * (0.5 + 0.5 * sin(uTiempo * (1.0 + h.y * 3.0) + h.x * 40.0));
      c += b * mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.9, 0.75), h.y) * (0.6 + h.y);
    }
  }
  return c;
}
/** Tono de película: comprime los brillos sin quemar a blanco plano (ACES aproximado). */
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
/** Viñeta suave y un poco de grano: lo que separa «render» de «foto». (Los colores ya están pensados para la pantalla.) */
vec3 acabado(vec3 c) {
  vec2 q = gl_FragCoord.xy / uRes;
  c *= 0.55 + 0.45 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.22);
  c += (hash21(gl_FragCoord.xy + fract(uTiempo) * 100.0) - 0.5) * 0.008;
  return max(c, 0.0);
}
`
