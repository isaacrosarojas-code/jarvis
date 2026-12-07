import type { Estilo } from './tipos'

/** Estilos de materia: bola de plasma, metal líquido, cristal, burbuja y fuego. */

export const plasma: Estilo = {
  id: 'plasma',
  nombre: 'Bola de plasma',
  descripcion: 'Una esfera de vidrio con rayos de plasma que buscan tu voz, como la lámpara de Tesla.',
  frag: /* glsl */ `
float rayo(vec2 p, vec2 dir, float k, float t, float R) {
  float largo = dot(p, dir);
  if (largo < 0.0) return 0.0;
  vec2 perp = vec2(-dir.y, dir.x);
  float u = largo / R;
  float vaiven = (fbm(vec2(u * 3.0 - t * 2.2, k * 7.3)) - 0.5) * 0.16 * u + (ruido(vec2(u * 18.0 - t * 9.0, k)) - 0.5) * 0.02 * u;
  float d = abs(dot(p, perp) - vaiven * R * 2.0);
  float fin = smoothstep(1.02, 0.9, u);
  return (0.0016 / (d + 0.0015)) * fin * (0.4 + 0.6 * u);
}
void main() {
  vec2 p = centro();
  float t = uTiempo;
  float R = 0.29;
  float r = length(p);
  vec3 col = vec3(0.012, 0.01, 0.03) + vec3(0.05, 0.02, 0.09) * exp(-r * 3.0);
  vec3 tono = mix(vec3(0.85, 0.32, 1.0), uColor, 0.4 * uActivo);
  if (r < R) {
    vec3 gas = tono * 0.07 * (0.6 + fbm(p * 6.0 + t * 0.3)) * smoothstep(R, 0.0, r);
    float suma = 0.0;
    for (int k = 0; k < 9; k++) {
      float fk = float(k);
      float ang = fk * 0.7 + t * (0.18 + 0.05 * fk) + sin(t * 0.37 + fk * 2.1) * 1.2;
      // al hablar o escucharte, los rayos se juntan hacia abajo (hacia ti)
      ang = mix(ang, -PI * 0.5 + sin(fk * 1.7 + t) * 0.55, (uVoz * 0.8 + 0.2) * (uHabla + uEscucha) * 0.6);
      float vivo = step(fk, 4.0 + 4.0 * uActivo + 2.0 * uVoz);
      suma += rayo(p, vec2(cos(ang), sin(ang)), fk, t + fk, R) * vivo;
    }
    col += gas + tono * suma * (0.55 + 0.9 * uVoz) + vec3(1.0) * pow(suma * 0.18, 2.0);
    col += mix(tono, vec3(1.0), 0.6) * exp(-r * 38.0) * 4.0;
    col += tono * exp(-r * 11.0) * 0.8;
    // vidrio: borde de Fresnel y reflejo de una ventana
    vec2 s = p / R;
    float z = sqrt(max(0.0, 1.0 - dot(s, s)));
    col += vec3(0.6, 0.7, 0.9) * pow(1.0 - z, 4.0) * 0.7;
    vec2 v = s - vec2(-0.42, 0.45);
    col += vec3(1.0) * smoothstep(0.2, 0.0, length(v * vec2(1.0, 1.8))) * 0.35;
    col += vec3(1.0) * smoothstep(0.035, 0.0, abs(length(s - vec2(0.12, -0.05)) - 0.82)) * smoothstep(0.3, 0.9, -s.x) * 0.18;
  }
  col += tono * 0.6 * smoothstep(0.012, 0.0, abs(r - R)) * 0.4;
  // base metálica
  vec2 b = p - vec2(0.0, -R - 0.07);
  float base = smoothstep(0.004, 0.0, max(abs(b.x) - 0.12 + b.y * 0.4, abs(b.y) - 0.06));
  col = mix(col, vec3(0.04, 0.04, 0.05) + vec3(0.25) * smoothstep(0.05, -0.06, b.y) * (0.5 + 0.5 * sin(b.x * 60.0)) * 0.1, base);
  gl_FragColor = vec4(acabado(aces(col * 1.3)), 1.0);
}`,
}

export const metal: Estilo = {
  id: 'metal',
  nombre: 'Metal líquido',
  descripcion: 'Una gota de cromo líquido que refleja un estudio de luz y se ondula con tu voz.',
  frag: /* glsl */ `float forma(vec3 q) {
  float t = uTiempo;
  float d = length(q) - 1.0;
  d += 0.025 * sin(q.x * 2.6 + t * 0.8) * sin(q.y * 2.3 + t * 1.0) * sin(q.z * 2.9 + t * 0.6);
  d += (0.015 + 0.08 * uVoz) * (ruido3(q * 2.4 + vec3(t * 1.4, 0.0, t)) - 0.5);
  d += 0.025 * uPiensa * sin(atan(q.y, q.x) * 6.0 + t * 4.0) * (1.0 - abs(q.z));
  return d * 0.85;
}
vec3 normal(vec3 q) {
  vec2 e = vec2(0.002, 0.0);
  return normalize(vec3(forma(q + e.xyy) - forma(q - e.xyy), forma(q + e.yxy) - forma(q - e.yxy), forma(q + e.yyx) - forma(q - e.yyx)));
}
vec3 entorno(vec3 d) {
  // estudio fotográfico: cielo gris que sube, horizonte claro, piso oscuro y tres cajas de luz
  vec3 c = mix(vec3(0.02, 0.021, 0.024), vec3(0.32, 0.34, 0.38), smoothstep(-0.05, 0.9, d.y));
  c += vec3(0.6, 0.62, 0.66) * exp(-abs(d.y) * 14.0) * 0.9;
  c += vec3(0.03) * smoothstep(0.0, -0.5, d.y);
  c += vec3(1.0) * smoothstep(0.75, 0.8, d.y) * smoothstep(0.55, 0.3, abs(d.x)) * 2.5;
  c += vec3(0.95, 0.97, 1.0) * smoothstep(0.1, 0.03, abs(d.x + 0.72)) * smoothstep(-0.1, 0.25, d.y) * smoothstep(0.75, 0.5, d.y) * 1.8;
  c += mix(vec3(0.3, 0.8, 1.0), uColor, 0.75) * smoothstep(0.08, 0.02, abs(d.x - 0.74)) * smoothstep(-0.2, 0.2, d.y) * smoothstep(0.7, 0.4, d.y) * (1.0 + 2.2 * uActivo + 1.5 * uVoz);
  return c;
}
void main() {
  vec2 p = centro();
  vec3 ro = vec3(0.0, 0.15, -3.6);
  vec3 rd = normalize(vec3(p.x, p.y - 0.04, 1.2));
  float tt = 0.0;
  bool toca = false;
  for (int i = 0; i < 80; i++) {
    float d = forma(ro + rd * tt);
    if (d < 0.0008) { toca = true; break; }
    tt += d;
    if (tt > 7.0) break;
  }
  // fondo: degradado de estudio y su piso con reflejo suave
  vec3 col = mix(vec3(0.01, 0.011, 0.013), vec3(0.05, 0.055, 0.06), smoothstep(-0.5, 0.5, p.y));
  if (toca) {
    vec3 q = ro + rd * tt;
    vec3 n = normal(q);
    vec3 refl = reflect(rd, n);
    float fres = 0.7 + 0.3 * pow(1.0 - max(dot(-rd, n), 0.0), 5.0);
    col = entorno(refl) * fres * vec3(0.96, 0.97, 1.0);
    col *= 0.6 + 0.4 * smoothstep(-1.0, 0.2, n.y);
  } else {
    float piso = smoothstep(-0.27, -0.33, p.y);
    col *= 1.0 - 0.7 * smoothstep(0.3, 0.0, length((p - vec2(0.0, -0.33)) * vec2(1.0, 6.0)));
    col += vec3(0.02) * piso;
  }
  gl_FragColor = vec4(acabado(aces(col * 1.25)), 1.0);
}`,
}

export const cristal: Estilo = {
  id: 'cristal',
  nombre: 'Esfera de cristal',
  descripcion: 'Una esfera de vidrio pulido que dobla la luz de colores detrás de ella, con destellos de arcoíris.',
  frag: /* glsl */ `vec3 fondo(vec2 q) {
  vec3 c = mix(vec3(0.006, 0.008, 0.014), vec3(0.02, 0.025, 0.04), smoothstep(-0.6, 0.6, q.y));
  for (int i = 0; i < 18; i++) {
    float fi = float(i);
    vec2 cen = vec2(hash11(fi * 3.1) - 0.5, hash11(fi * 7.7) - 0.5) * vec2(1.9, 1.2);
    cen += 0.02 * vec2(sin(uTiempo * 0.25 + fi), cos(uTiempo * 0.2 + fi));
    float tam = 0.018 + 0.04 * hash11(fi * 1.3);
    vec3 tono = mix(mix(vec3(1.0, 0.62, 0.3), vec3(0.35, 0.6, 1.0), hash11(fi)), uColor, 0.45 * uActivo);
    float dd = length(q - cen);
    // bokeh: disco suave con el borde un poco más claro, como un lente real
    float disco = smoothstep(tam, tam * 0.7, dd) * (0.6 + 0.4 * smoothstep(tam * 0.4, tam, dd));
    c += tono * disco * (0.12 + 0.3 * hash11(fi * 9.1)) * (1.0 + 0.8 * uVoz);
  }
  return c;
}
void main() {
  vec2 p = centro();
  float R = 0.26 * (1.0 + 0.025 * uVoz);
  float r = length(p);
  vec3 col = fondo(p);
  if (r < R) {
    vec2 s = p / R;
    float z = sqrt(max(0.0, 1.0 - dot(s, s)));
    vec3 n = vec3(s, z);
    vec3 c = vec3(0.0);
    // dispersión: cada color se dobla distinto (el arcoíris del borde); dentro, el fondo se ve al revés y aumentado
    for (int k = 0; k < 3; k++) {
      float ior = 1.0 / (1.5 + float(k) * 0.03);
      vec3 rf = refract(vec3(0.0, 0.0, 1.0), n, ior);
      vec2 mira = -s * R * 0.9 + rf.xy * 0.55;
      vec3 f = fondo(mira) * 1.4;
      if (k == 0) c.r = f.r; else if (k == 1) c.g = f.g; else c.b = f.b;
    }
    c += mix(vec3(0.5, 0.7, 1.0), uColor, 0.5) * smoothstep(0.2, 1.0, -s.y) * 0.08 * (0.6 + uVoz + 0.6 * uPiensa);
    float fres = pow(1.0 - z, 3.0);
    c = mix(c, vec3(0.35, 0.4, 0.5), fres * 0.5);
    vec3 luz = normalize(vec3(-0.5, 0.6, 0.6));
    c += vec3(1.0) * pow(max(dot(reflect(-luz, n), vec3(0.0, 0.0, 1.0)), 0.0), 120.0) * 2.5;
    vec3 luz2 = normalize(vec3(0.6, -0.3, 0.7));
    c += mix(vec3(0.6, 0.8, 1.0), uColor, 0.5) * pow(max(dot(reflect(-luz2, n), vec3(0.0, 0.0, 1.0)), 0.0), 40.0) * 0.5;
    c += vec3(0.7, 0.8, 0.9) * smoothstep(0.03, 0.0, abs(r / R - 0.99)) * 0.18;
    col = mix(col, c, smoothstep(R, R - 0.002, r));
  }
  // sombra con la luz concentrada (cáustica) en el piso
  vec2 ps = (p - vec2(0.03, -R - 0.03)) * vec2(1.0, 6.0);
  col *= 1.0 - 0.6 * smoothstep(0.32, 0.0, length(ps));
  col += mix(vec3(0.9, 0.95, 1.0), uColor, 0.4) * smoothstep(0.08, 0.0, length(ps - vec2(0.02, 0.0))) * 0.25;
  gl_FragColor = vec4(acabado(aces(col * 1.3)), 1.0);
}`,
}

export const burbuja: Estilo = {
  id: 'burbuja',
  nombre: 'Burbuja de jabón',
  descripcion: 'Una burbuja que flota con los colores del arcoíris corriendo por su piel y tiembla cuando hablas.',
  frag: /* glsl */ `vec3 pelicula(float grosor) {
  // Colores de interferencia de una película fina de jabón (aproximación del espectro)
  vec3 c = 0.5 + 0.5 * cos(TAU * (grosor + vec3(0.0, 0.33, 0.67)));
  return mix(vec3(0.6), c, 0.75);
}
void main() {
  vec2 p = centro();
  float t = uTiempo;
  float a = atan(p.y, p.x);
  float R = 0.28 * (1.0 + 0.025 * sin(a * 3.0 + t * 1.6) * (0.4 + uVoz) + 0.018 * sin(a * 5.0 - t * 2.6) * uVoz);
  float r = length(p);
  vec3 col = mix(vec3(0.008, 0.012, 0.02), vec3(0.02, 0.03, 0.045), smoothstep(-0.6, 0.6, p.y));
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    vec2 c = (vec2(hash11(fi * 2.3), hash11(fi * 5.9)) - 0.5) * vec2(1.7, 1.0);
    col += mix(vec3(0.25, 0.35, 0.55), uColor, 0.4) * smoothstep(0.1, 0.0, length(p - c)) * 0.05;
  }
  if (r < R) {
    vec2 s = p / R;
    float z = sqrt(max(0.0, 1.0 - dot(s, s)));
    float fres = pow(1.0 - z, 2.5);
    vec2 flujo = s * rot(t * 0.08);
    // el jabón baja: más fino arriba (colores vivos), más grueso abajo
    float grosor = 0.3 + 0.45 * fbm(flujo * 2.4 + vec2(0.0, t * 0.22)) + 0.5 * s.y + 0.12 * uPiensa * sin(t * 3.0 + s.x * 6.0);
    vec3 iris = pelicula(grosor * 1.5 + 0.15 * uHabla * uVoz);
    vec3 c = iris * (0.025 + 0.75 * fres);
    // reflejos de dos ventanas, curvados por la esfera
    vec2 w = s / (0.6 + 0.4 * z);
    vec2 v1 = w - vec2(-0.45, 0.48);
    float ventana = smoothstep(0.09, 0.0, max(abs(v1.x) - 0.15, abs(v1.y) - 0.11) - 0.02);
    ventana *= 1.0 - smoothstep(0.01, 0.0, abs(v1.x)) * 0.7;
    ventana *= 0.6 + 0.4 * smoothstep(-0.12, 0.12, v1.y);
    c += vec3(0.9, 0.95, 1.0) * ventana * 0.28;
    vec2 v2 = w - vec2(0.5, -0.45);
    c += vec3(0.9, 0.95, 1.0) * smoothstep(0.07, 0.0, max(abs(v2.x) - 0.06, abs(v2.y) - 0.04) - 0.02) * 0.14;
    c += vec3(1.0) * pow(max(0.0, 1.0 - length(s - vec2(-0.3, 0.35)) * 6.0), 3.0) * 0.6;
    col += c * smoothstep(R, R - 0.002, r);
  }
  gl_FragColor = vec4(acabado(aces(col * 1.5)), 1.0);
}`,
}

export const fuego: Estilo = {
  id: 'fuego',
  nombre: 'Orbe de fuego',
  descripcion: 'Una bola de fuego viva, con llamas que suben y brasas que salen volando cuando habla.',
  frag: /* glsl */ `void main() {
  vec2 p = centro();
  float t = uTiempo;
  float vel = 1.3 + 1.2 * uPiensa + 1.0 * uVoz;
  float R = 0.25 * (1.0 + 0.1 * uVoz);
  vec2 w = vec2(fbm(p * 3.0 + vec2(0.0, -t * vel)), fbm(p * 3.0 + vec2(5.2, -t * vel * 1.3)));
  float n = fbm(p * 6.0 + w * 1.6 + vec2(0.0, -t * vel * 1.7));
  float m = fbm(p * 14.0 + w * 2.0 + vec2(0.0, -t * vel * 2.6));
  float base = 1.0 - length(p * vec2(1.0, 0.85) + vec2(0.0, 0.04)) / R;
  float alto = clamp(p.y * 2.2 + 0.5, 0.0, 2.0);
  float f = base + (n - 0.5) * (0.9 + alto * 0.9) + (m - 0.5) * 0.35 + 0.25 * alto * (n - 0.3);
  float calor = clamp(f * 1.5, 0.0, 1.6);
  // color de cuerpo negro: rojo oscuro → naranja → amarillo → casi blanco
  vec3 c = vec3(0.9, 0.12, 0.02) * smoothstep(0.0, 0.3, calor)
         + vec3(0.6, 0.38, 0.05) * smoothstep(0.25, 0.75, calor)
         + vec3(0.3, 0.45, 0.35) * smoothstep(0.75, 1.3, calor);
  c = mix(c, c * (uColor * 1.2 + 0.4), 0.15 * uActivo);
  vec3 col = vec3(0.006, 0.004, 0.003) + c * (1.2 + 1.6 * calor);
  col += vec3(1.0, 0.3, 0.06) * exp(-max(length(p) - R, 0.0) * 10.0) * 0.12;
  // humo apenas visible sobre la llama
  col += vec3(0.04, 0.035, 0.03) * smoothstep(0.55, 0.8, fbm(p * 4.0 + vec2(0.0, -t * 0.4))) * smoothstep(0.0, 0.35, p.y) * (1.0 - smoothstep(0.0, 0.4, calor));
  for (int i = 0; i < 30; i++) {
    float fi = float(i);
    float vida = fract(t * (0.2 + 0.2 * hash11(fi)) + hash11(fi * 3.3));
    vec2 b = vec2((hash11(fi * 7.1) - 0.5) * 0.4 + 0.05 * sin(t * 2.0 + fi) * vida, -0.1 + vida * 0.7);
    float br = smoothstep(0.004, 0.0, length(p - b)) * (1.0 - vida) * (0.4 + 1.5 * (uVoz + uActivo * 0.3));
    col += vec3(1.0, 0.55, 0.15) * br * 3.0;
  }
  gl_FragColor = vec4(acabado(aces(col)), 1.0);
}`,
}
