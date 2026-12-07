import type { Estilo } from './tipos'

/**
 * Estilos del espacio: estrella, agujero negro, nebulosa, galaxia y planeta. Todo se dibuja con ruido en la tarjeta de
 * video (nada de imágenes), en luz lineal y con `aces` + `acabado` al final.
 */

export const sol: Estilo = {
  id: 'sol',
  nombre: 'Estrella viva',
  descripcion: 'Una estrella con su superficie hirviendo, manchas y una corona que se abre cuando hablas.',
  frag: /* glsl */ `void main() {
  vec2 p = centro();
  float t = uTiempo;
  float R = 0.22 * (1.0 + 0.04 * uVoz + 0.01 * sin(t * 1.3));
  float r = length(p);
  vec3 col = estrellas(p, 0.025) * 0.4;
  vec3 tinte = mix(vec3(1.0), normalize(uColor + 0.05) * 1.6, 0.18 * uActivo);
  float dentro = smoothstep(R + 0.0015, R - 0.0015, r);
  if (r < R + 0.003) {
    vec2 s = p / R;
    vec3 n = vec3(s, sqrt(max(0.0, 1.0 - dot(s, s))));
    vec3 q = n;
    q.xz *= rot(t * 0.03);
    float hierve = t * (0.1 + 0.25 * uPiensa);
    // granulación fina (celdas brillantes con bordes oscuros), como en las fotos del Sol
    float gran = ruido3(q * 60.0 + vec3(0.0, 0.0, hierve * 3.0)) * 0.6 + ruido3(q * 130.0 - hierve * 4.0) * 0.4;
    float grande = fbm3(q * 6.0 + vec3(hierve * 0.3));
    float manchas = smoothstep(0.66, 0.72, fbm3(q * 2.1 + 7.0));
    float penumbra = smoothstep(0.6, 0.66, fbm3(q * 2.1 + 7.0));
    float mu = n.z;
    float borde = 0.35 + 0.65 * pow(mu, 0.6);
    vec3 centroC = vec3(1.0, 0.74, 0.38), limbo = vec3(0.9, 0.26, 0.03);
    vec3 sup = mix(limbo, centroC, pow(mu, 0.8));
    sup *= 0.55 + 0.6 * gran + 0.3 * grande;
    sup *= mix(vec3(1.0), vec3(0.45, 0.2, 0.08), penumbra * 0.7);
    sup *= 1.0 - manchas * 0.9;
    float faculas = smoothstep(0.6, 0.8, fbm3(q * 9.0 + 3.0)) * (1.0 - mu) * 0.6;
    sup += vec3(1.0, 0.7, 0.4) * faculas;
    col = mix(col, sup * borde * 1.05 * mix(0.85, 1.15, uActivo) * tinte, dentro);
  }
  float d = max(r - R, 0.0);
  float a = atan(p.y, p.x);
  float rayos = fbm(vec2(a * 5.0, d * 5.0 - t * 0.25));
  float corta = exp(-d * (60.0 / (1.0 + 1.2 * uVoz * (uHabla + 0.5 * uEscucha))));
  float larga = exp(-d * 7.0) * (0.25 + 0.6 * rayos) * 0.35;
  float bucles = smoothstep(0.66, 0.95, fbm(vec2(a * 8.0 + t * 0.02, d * 40.0 - t * 0.25))) * exp(-d * 45.0);
  vec3 cal = vec3(1.0, 0.45, 0.12) * tinte;
  col += (1.0 - dentro) * (cal * (corta * 1.2 + larga) + vec3(1.0, 0.25, 0.05) * bucles * 2.5);
  gl_FragColor = vec4(acabado(aces(col)), 1.0);
}`,
}

export const agujero: Estilo = {
  id: 'agujero',
  nombre: 'Agujero negro',
  descripcion: 'Un agujero negro que curva la luz, con su disco de gas girando a toda velocidad.',
  frag: /* glsl */ `void main() {
  vec2 p = centro();
  float t = uTiempo;
  vec3 ro = vec3(0.0, 0.95, -15.0);
  ro.xz *= rot(sin(t * 0.04) * 0.3);
  vec3 fw = normalize(-ro);
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(fw * 1.75 + p.x * rt + p.y * up);
  vec3 pos = ro;
  vec3 col = vec3(0.0);
  float alfa = 0.0;
  float rs = 0.55;
  bool cayo = false;
  float cerca = 99.0;
  for (int i = 0; i < 150; i++) {
    float r = length(pos);
    cerca = min(cerca, r);
    float dt = clamp(0.06 * r, 0.015, 0.6);
    vec3 antes = pos;
    rd = normalize(rd - pos * (1.5 * rs * dt / (r * r * r)));
    pos += rd * dt;
    if (r < rs) { cayo = true; break; }
    if (antes.y * pos.y < 0.0) {
      vec3 h = mix(antes, pos, antes.y / (antes.y - pos.y));
      float rr = length(h.xz);
      if (rr > 1.2 && rr < 5.0) {
        float ang = atan(h.z, h.x);
        float giro = t * (0.35 + 1.2 * uPiensa + 0.5 * uVoz) * 2.6 / pow(rr, 1.5);
        vec2 uv = vec2((ang + giro) * 2.0, rr * 1.6);
        float tex = fbm(uv * vec2(2.0, 3.0)) * 0.7 + fbm(uv * vec2(6.0, 12.0)) * 0.3;
        float temp = pow(1.2 / rr, 1.8);
        vec3 c = mix(vec3(1.0, 0.36, 0.08), vec3(1.0, 0.92, 0.78), clamp(temp * 1.2, 0.0, 1.0)) * temp * 3.6;
        vec3 vel = normalize(vec3(-sin(ang), 0.0, cos(ang)));
        float dop = 1.0 + 0.6 * dot(vel, -rd);
        c *= dop * dop * dop * (0.25 + 1.1 * tex) * (1.0 + 1.3 * uVoz);
        c = mix(c, c * (uColor * 1.3 + 0.35), 0.15 * uActivo);
        float a2 = smoothstep(1.2, 1.6, rr) * smoothstep(5.0, 3.2, rr) * (0.55 + 0.4 * tex);
        col += (1.0 - alfa) * c * a2;
        alfa += (1.0 - alfa) * a2;
      }
    }
    if (alfa > 0.985 || r > 22.0) break;
  }
  if (!cayo) {
    vec2 sp = vec2(atan(rd.x, rd.z), asin(clamp(rd.y, -1.0, 1.0)));
    vec3 fondo = estrellas(sp * 1.1, 0.05) * 1.2 + vec3(0.06, 0.05, 0.1) * fbm(sp * 2.5 + 3.0) * 0.4;
    col += (1.0 - alfa) * fondo;
  }
  // anillo de fotones: la luz que roza el borde de la sombra
  col += vec3(1.0, 0.8, 0.6) * exp(-abs(cerca - rs * 1.55) * 30.0) * 0.08 * (1.0 - alfa);
  gl_FragColor = vec4(acabado(aces(col * 1.05)), 1.0);
}`,
}

export const nebulosa: Estilo = {
  id: 'nebulosa',
  nombre: 'Nebulosa',
  descripcion: 'Una nube de gas de colores con un corazón brillante, como una foto del telescopio.',
  frag: /* glsl */ `void main() {
  vec2 p = centro();
  float t = uTiempo;
  float giro = t * (0.01 + 0.06 * uPiensa);
  vec2 q = p * 1.5 * rot(giro);
  vec2 w = vec2(fbm(q * 1.3 + vec2(t * 0.015, 0.0)), fbm(q * 1.3 + vec2(5.2, -t * 0.012)));
  float n = fbm(q * 1.9 + w * 1.9);
  float cresta = 1.0 - abs(2.0 * fbm(q * 3.2 + w * 2.6 + 1.7) - 1.0);
  cresta = pow(cresta, 5.0);
  float forma = smoothstep(0.85, 0.15, length(p * vec2(0.75, 1.0) + 0.08 * (w - 0.5)));
  float dens = smoothstep(0.3, 0.8, n) * forma;
  vec3 a = vec3(0.85, 0.18, 0.42), b = vec3(0.1, 0.5, 1.0), c = vec3(1.0, 0.72, 0.4);
  vec3 gas = mix(a, b, smoothstep(0.35, 0.65, w.x + 0.2 * w.y));
  gas = mix(gas, uColor, 0.22 * uActivo);
  vec3 col = estrellas(p, 0.06) * 0.9;
  col += gas * dens * (0.9 + 1.3 * uVoz);
  col += c * cresta * dens * 1.4;
  col += vec3(1.0, 0.85, 0.75) * exp(-length(p) * 9.0) * dens * 1.2;
  float polvo = smoothstep(0.52, 0.78, fbm(q * 4.2 + w * 3.0 + 9.0)) * forma;
  col *= 1.0 - polvo * 0.85;
  // estrellas brillantes con sus rayos (cruces de difracción del telescopio)
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    vec2 e = (vec2(hash11(fi * 4.1), hash11(fi * 8.3)) - 0.5) * vec2(1.4, 0.85);
    vec2 d = p - e;
    float br = 0.4 + 0.6 * hash11(fi * 2.7);
    float cruz = exp(-abs(d.x) * 500.0) * exp(-abs(d.y) * 14.0) + exp(-abs(d.y) * 500.0) * exp(-abs(d.x) * 14.0);
    col += vec3(0.85, 0.9, 1.0) * (cruz * 0.6 + exp(-length(d) * 160.0) * 2.0) * br;
  }
  gl_FragColor = vec4(acabado(aces(col * 1.15)), 1.0);
}`,
}

export const galaxia: Estilo = {
  id: 'galaxia',
  nombre: 'Galaxia',
  descripcion: 'Una galaxia espiral inclinada, con brazos de estrellas azules y polvo oscuro, que gira al pensar.',
  frag: /* glsl */ `
void main() {
  vec2 p = centro();
  float t = uTiempo;
  vec3 col = estrellas(p, 0.04) * 0.8;
  vec2 g = p * rot(0.45);
  g.y *= 2.1;
  float r = length(g);
  float a = atan(g.y, g.x);
  float giro = t * (0.03 + 0.18 * uPiensa);
  float brazo = 0.5 + 0.5 * cos(2.0 * (a - log(r + 0.001) * 2.6 - giro));
  brazo = pow(brazo, 2.5);
  vec2 pg = g * rot(giro * 2.0);
  float grumos = fbm(pg * 9.0);
  float polvo = smoothstep(0.45, 0.75, fbm(pg * 5.5 + 4.0)) * brazo;
  float disco = exp(-r * 4.2);
  vec3 brazos = vec3(0.55, 0.7, 1.0) * brazo * disco * (0.6 + grumos) * 3.0;
  vec2 cel = pg * 55.0;
  float hii = step(0.93, hash21(floor(cel))) * smoothstep(0.35, 0.0, length(fract(cel) - 0.5)) * brazo * disco;
  vec3 bulbo = vec3(1.0, 0.78, 0.5) * (exp(-r * 18.0) * 3.5 + exp(-r * 7.0) * 0.6);
  vec3 c = brazos + bulbo + vec3(1.0, 0.35, 0.6) * hii * 3.0;
  c *= 1.0 - polvo * 0.75;
  float chispa = step(0.985, hash21(floor(pg * 160.0))) * disco * 4.0;
  c += vec3(0.8, 0.9, 1.0) * chispa;
  c = mix(c, c * (uColor * 1.3 + 0.35), 0.25 * uActivo);
  col += c * (0.85 + 0.9 * uVoz);
  gl_FragColor = vec4(acabado(aces(col)), 1.0);
}`,
}

export const planeta: Estilo = {
  id: 'planeta',
  nombre: 'Planeta Tierra',
  descripcion: 'La Tierra vista desde el espacio: océanos que brillan, nubes que se mueven y luces de ciudades.',
  frag: /* glsl */ `
void main() {
  vec2 p = centro() - vec2(0.0, 0.0);
  float t = uTiempo;
  float R = 0.27;
  float r = length(p);
  vec3 col = estrellas(p, 0.04) * 0.7;
  vec3 sol = normalize(vec3(-0.75, 0.35, 0.6));
  if (r < R) {
    vec2 s = p / R;
    vec3 n = vec3(s, sqrt(max(0.0, 1.0 - dot(s, s))));
    vec3 q = n;
    q.xy *= rot(0.4);
    q.xz *= rot(t * 0.035);
    float tierra = fbm3(q * 2.3 + 11.0) + 0.12 * fbm3(q * 9.0);
    float esTierra = smoothstep(0.53, 0.56, tierra);
    float lat = abs(q.y);
    vec3 suelo = mix(vec3(0.07, 0.17, 0.05), vec3(0.42, 0.33, 0.18), smoothstep(0.64, 0.8, tierra + 0.08 * (1.0 - lat)));
    suelo = mix(suelo, vec3(0.9), smoothstep(0.78, 0.9, lat + 0.06 * fbm3(q * 8.0)));
    vec3 mar = mix(vec3(0.01, 0.06, 0.18), vec3(0.02, 0.12, 0.28), smoothstep(0.4, 0.53, tierra));
    float luz = max(dot(n, sol), 0.0);
    vec3 superficie = mix(mar, suelo, esTierra) * luz * 1.6;
    vec3 h = normalize(sol + vec3(0.0, 0.0, 1.0));
    superficie += vec3(1.0, 0.9, 0.7) * pow(max(dot(n, h), 0.0), 60.0) * (1.0 - esTierra) * 1.2;
    vec3 qn = q;
    qn.xz *= rot(t * 0.012);
    float nubes = smoothstep(0.5, 0.75, fbm3(qn * 4.0 + vec3(t * 0.01, 0.0, 0.0)));
    superficie = mix(superficie, vec3(1.0) * (luz * 1.5 + 0.02), nubes * 0.85);
    float noche = smoothstep(0.12, -0.1, dot(n, sol));
    // luces de ciudades: puntitos finos agrupados donde hay tierra (no cuadros)
    vec3 cel = q * 220.0;
    float punto = step(0.7, hash31(floor(cel))) * smoothstep(0.45, 0.1, length(fract(cel) - 0.5));
    float ciudades = punto * smoothstep(0.45, 0.65, fbm3(q * 7.0 + 2.0)) * esTierra * (1.0 - nubes) * smoothstep(0.85, 0.5, lat);
    superficie += vec3(1.0, 0.7, 0.35) * ciudades * noche * (1.2 + 1.5 * uActivo);
    float rim = pow(1.0 - n.z, 3.0);
    superficie += mix(vec3(0.25, 0.55, 1.0), uColor, 0.4 * uActivo) * rim * (0.4 + 1.2 * luz);
    col = mix(col, superficie, smoothstep(R, R - 0.003, r));
  }
  float d = max(r - R, 0.0);
  float lado = max(dot(normalize(vec3(p, 0.2)), sol), 0.0);
  vec3 atm = mix(vec3(0.3, 0.6, 1.0), uColor, 0.35 * uActivo);
  col += atm * exp(-d * 60.0) * (0.25 + 1.2 * lado) * step(R, r) * (1.0 + 1.5 * uVoz);
  gl_FragColor = vec4(acabado(aces(col)), 1.0);
}`,
}
