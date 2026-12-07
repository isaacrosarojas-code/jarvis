import type { Estilo } from './tipos'

/** Estilos de cielo: aurora boreal sobre un lago y tormenta eléctrica. Llenan la pantalla en vez de un orbe. */

export const aurora: Estilo = {
  id: 'aurora',
  nombre: 'Aurora boreal',
  descripcion: 'Cortinas de aurora sobre montañas y un lago que las refleja; bailan con tu voz.',
  frag: /* glsl */ `vec3 cielo(vec2 p, float t) {
  vec3 c = mix(vec3(0.004, 0.012, 0.03), vec3(0.0, 0.004, 0.012), smoothstep(-0.2, 0.5, p.y));
  c += estrellas(p, 0.05) * 0.8;
  vec3 acum = vec3(0.0);
  for (int k = 0; k < 22; k++) {
    float fk = float(k);
    float capa = fk / 22.0;
    float grupo = floor(fk / 7.0);
    float x = p.x * (1.1 + grupo * 0.25) + capa * 0.35 + grupo * 1.7;
    float onda = fbm(vec2(x * 0.8 + t * (0.025 + 0.04 * uPiensa), 3.0 + capa * 0.6 + grupo * 4.0));
    float pliegue = sin(x * 4.0 + onda * 7.0 + t * 0.2) * 0.06;
    float base = -0.03 + grupo * 0.09 + capa * 0.03 + (onda - 0.5) * (0.35 + 0.2 * uVoz) + pliegue;
    float dy = p.y - base;
    // borde de abajo nítido y una cola que sube y se apaga (verde abajo, violeta arriba)
    float cortina = smoothstep(-0.004, 0.006, dy) * exp(-max(dy, 0.0) * (9.0 - 3.0 * uVoz));
    float rayos = pow(ruido(vec2(x * 55.0 + onda * 8.0, capa * 5.0 + t * 0.4)), 2.0) * 0.8 + 0.2;
    vec3 verde = mix(vec3(0.1, 1.0, 0.42), uColor, 0.3 * uActivo);
    vec3 tono = mix(verde, vec3(0.6, 0.2, 0.85), smoothstep(0.05, 0.3, dy));
    acum += tono * cortina * rayos * (1.0 - capa * 0.6);
  }
  c += vec3(0.02, 0.08, 0.05) * smoothstep(0.3, -0.2, p.y) * (0.5 + uActivo * 0.5);
  return c + acum * 0.09 * (0.8 + 1.2 * uVoz + 0.3 * uActivo);
}
void main() {
  vec2 p = centro();
  float t = uTiempo;
  float horizonte = -0.2;
  float monte = horizonte + 0.05 + 0.12 * fbm(vec2(p.x * 2.2, 3.0)) + 0.04 * fbm(vec2(p.x * 11.0, 1.0));
  vec3 col;
  if (p.y > horizonte) {
    col = cielo(p, t);
    if (p.y < monte) {
      float nieve = smoothstep(monte - 0.02, monte, p.y) * 0.04;
      col = vec3(0.003, 0.005, 0.008) + cielo(vec2(p.x, monte + 0.1), t) * (0.025 + nieve);
    }
  } else {
    vec2 m = vec2(p.x + 0.004 * sin(p.y * 180.0 + t * 1.4) * (1.0 + 1.5 * uVoz), 2.0 * horizonte - p.y);
    float mm = horizonte + 0.05 + 0.12 * fbm(vec2(m.x * 2.2, 3.0)) + 0.04 * fbm(vec2(m.x * 11.0, 1.0));
    col = m.y < mm ? vec3(0.002, 0.004, 0.006) : cielo(m, t) * 0.35;
    col *= 0.3 + 0.7 * smoothstep(-0.6, horizonte, p.y);
  }
  gl_FragColor = vec4(acabado(aces(col * 1.25)), 1.0);
}`,
}

export const tormenta: Estilo = {
  id: 'tormenta',
  nombre: 'Tormenta eléctrica',
  descripcion: 'Nubes de tormenta que se iluminan por dentro; cuando habla, caen rayos.',
  frag: /* glsl */ `float rayoX(float y, float semilla) {
  return (fbm(vec2(y * 2.5, semilla)) - 0.5) * 0.3 + (ruido(vec2(y * 25.0, semilla * 3.1)) - 0.5) * 0.035;
}
void main() {
  vec2 p = centro();
  float t = uTiempo;
  float ciclo = floor(t * 1.6);
  float azar = hash11(ciclo);
  float prob = 0.12 + 0.1 * uActivo + 0.7 * uVoz * (uHabla + 0.5 * uEscucha);
  float hay = step(1.0 - prob, azar);
  float fase = fract(t * 1.6);
  float destello = hay * (exp(-fase * 8.0) + 0.7 * exp(-abs(fase - 0.15) * 35.0));
  float xr = (hash11(ciclo * 3.7) - 0.5) * 0.9;
  // nubes con volumen: densidad y su luz (se compara con la densidad un poco más arriba)
  vec2 q = p * vec2(1.0, 1.5) + vec2(t * 0.02, 0.0);
  float d1 = fbm(q * 2.0) * 0.65 + fbm(q * 5.0 + 3.0) * 0.35;
  float d2 = fbm((q + vec2(0.0, 0.03)) * 2.0) * 0.65 + fbm((q + vec2(0.0, 0.03)) * 5.0 + 3.0) * 0.35;
  float espesor = smoothstep(0.3, 0.7, d1 + p.y * 0.5);
  float relieve = clamp((d1 - d2) * 8.0 + 0.5, 0.0, 1.0);
  vec3 col = mix(vec3(0.012, 0.014, 0.02), vec3(0.075, 0.085, 0.105), espesor) * (0.55 + 0.9 * relieve);
  col += vec3(0.09, 0.05, 0.02) * smoothstep(-0.1, -0.5, p.y) * (0.6 + 0.4 * espesor);
  vec3 luzRayo = mix(vec3(0.75, 0.82, 1.0), uColor, 0.35 * uActivo);
  float cerca = exp(-length((p - vec2(xr, 0.2)) * vec2(0.9, 1.4)) * 2.3);
  col += luzRayo * destello * cerca * (0.3 + espesor) * (0.6 + relieve) * 1.4;
  col += luzRayo * 0.05 * espesor * uPiensa * (0.5 + 0.5 * sin(t * 11.0 + d1 * 9.0));
  if (hay > 0.5 && p.y < 0.32) {
    float x = xr + rayoX(p.y, ciclo);
    float d = abs(p.x - x);
    float lado = sign(hash11(ciclo * 1.9) - 0.5);
    float rama = abs(p.x - (x + rayoX(p.y * 1.4, ciclo + 5.0) * 1.2 + (0.2 - p.y) * 0.35 * lado));
    float vivo = exp(-fase * 5.0) * step(-0.55, p.y);
    col += luzRayo * (0.0016 / (d + 0.001) + 0.0007 / (rama + 0.001) * step(p.y, 0.2) * step(-0.25, p.y)) * vivo * 1.3;
  }
  vec2 ll = vec2(p.x * 110.0 + p.y * 22.0, p.y * 7.0 + t * 12.0);
  float gota = step(0.95, hash21(floor(ll))) * smoothstep(0.0, 0.5, fract(ll.y)) * smoothstep(1.0, 0.6, fract(ll.y));
  col += vec3(0.35, 0.4, 0.5) * gota * 0.035 * (1.0 + destello * 5.0);
  gl_FragColor = vec4(acabado(aces(col * 1.4)), 1.0);
}`,
}
