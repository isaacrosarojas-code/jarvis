/**
 * El director de «Edita como tu referencia»: dibuja cualquier montaje con el estilo que diga el plan. Lo que en otros
 * estilos es fijo (la letra, los subtítulos, los cortes, el zoom, el color) aquí es un dato, sacado de la ficha de la
 * referencia (`scripts/estudiar.py`) y de lo que se miró en ella (`mirada`). El plan lo arma `scripts/hacer.py`.
 *
 * `montar(plan, ctx, material)` devuelve `{ duracion, dibujar(t), portada() }`: el contrato de `pagina.html`.
 */
const t01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x)
const salida = (x) => 1 - (1 - t01(x)) ** 4
const suave = (x) => t01(x) * t01(x) * (3 - 2 * t01(x))
/** Entra pasándose un poco, como los subtítulos de CapCut. */
const rebote = (x) => (x >= 1 ? 1 : x <= 0 ? 0 : 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2)
const PESO = { Montserrat: 900, Poppins: 800, Inter: 800, Oswald: 700, Anton: 400, 'Bebas Neue': 400, 'Archivo Black': 400, 'Permanent Marker': 400, 'DM Serif': 400, Playfair: 700, Caveat: 700, 'Luckiest Guy': 400, Mono: 400 }
const INCLINADA = new Set(['DM Serif', 'Playfair'])

export function montar(plan, ctx, material) {
  const { ancho: W, alto: H, planos, estilo: E, fps = 30 } = plan
  const letra = (px, familia = E.letra, peso) => `${INCLINADA.has(familia) ? 'italic ' : ''}${peso || PESO[familia] || 800} ${px}px "${familia}"`
  // Todo se mide contra el lado corto: el mismo estilo vale en vertical y en horizontal.
  const U = Math.min(W, H) / 1080

  // ── El grano, una vez: cuatro tramas que se turnan ─────────────────────────────────────────────────────────────
  const granos = E.color.grano > 0 ? Array.from({ length: 4 }, (_, k) => {
    const c = new OffscreenCanvas(256, 256), x = c.getContext('2d'), d = x.createImageData(256, 256)
    let s = 7 + k * 991
    for (let i = 0; i < d.data.length; i += 4) {
      s = (s * 16807) % 2147483647
      d.data[i] = d.data[i + 1] = d.data[i + 2] = (s % 256)
      d.data[i + 3] = 255
    }
    x.putImageData(d, 0, 0)
    return ctx.createPattern(c, 'repeat')
  }) : []

  // ── El material de un plano ────────────────────────────────────────────────────────────────────────────────────
  const rutaDe = (ve, t) => !ve ? null : ve.cuadros ? `${ve.cuadros}/c${String(1 + Math.max(0, Math.min(ve.n - 1, Math.floor(t * (ve.velocidad || 1) * fps + 1e-6)))).padStart(5, '0')}.jpg` : ve.imagen

  function cubrir(img, x, y, w, h, zoom, fx, fy) {
    const r = Math.max(w / img.width, h / img.height) * zoom
    const iw = img.width * r, ih = img.height * r
    ctx.drawImage(img, x + (w - iw) * t01(fx), y + (h - ih) * t01(fy), iw, ih)
  }
  function redondo(x, y, w, h, r) {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
  }

  /** El zoom y el punto de la imagen en el segundo `t` del plano: lo que hace la cámara (o el editor) en la referencia. */
  function camara(p, t) {
    const m = p.mueve || {}, v = m.por_segundo ?? 0.05, k = t01(t / Math.max(0.1, p.dura))
    const f = p.foco || { x: 0.5, y: 0.42 }
    let z = p.zoom || 1, fx = f.x, fy = f.y
    if (m.tipo === 'acerca') z *= 1 + v * t
    if (m.tipo === 'aleja') z *= 1 + v * Math.max(0, p.dura - t)
    if (m.tipo === 'golpe') z *= 1 + 0.16 * (1 - salida(t / 0.28)) + v * t
    if (m.tipo === 'pasea') {
      z *= 1.12
      const d = Math.min(0.9, v * p.dura * 4)
      const lado = { izquierda: [1, 0], derecha: [-1, 0], arriba: [0, 1], abajo: [0, -1] }[m.hacia || 'izquierda']
      fx = 0.5 + lado[0] * d * (k - 0.5)
      fy = 0.5 + lado[1] * d * (k - 0.5)
    }
    if (m.tipo === 'mano') {
      // La cámara en la mano: dos ondas que no se repiten a la vez.
      z *= 1.05
      fx += 0.12 * Math.sin(t * 2.1 + p.desde) + 0.05 * Math.sin(t * 5.3)
      fy += 0.1 * Math.sin(t * 1.7 + p.desde * 2) + 0.05 * Math.sin(t * 4.1)
    }
    return { z, fx, fy }
  }

  function filtro() {
    const c = E.color
    return `brightness(${c.brillo ?? 1}) contrast(${c.contraste ?? 1}) saturate(${c.saturacion ?? 1})${c.gris ? ` grayscale(${c.gris})` : ''}`
  }

  /** La imagen de un plano, con su color y su cámara; sin letras. */
  function imagen(p, t) {
    const a = material.listo(rutaDe(p.ve, t)), b = material.listo(rutaDe(p.ve2, t))
    const { z, fx, fy } = camara(p, t)
    ctx.fillStyle = p.fondo || E.fondo || '#000'
    if (Array.isArray(p.fondo)) {
      const g = ctx.createLinearGradient(0, 0, W * 0.3, H)
      p.fondo.forEach((c, i) => g.addColorStop(i / Math.max(1, p.fondo.length - 1), c))
      ctx.fillStyle = g
    }
    ctx.fillRect(0, 0, W, H)
    if (!a) return
    ctx.save()
    ctx.filter = filtro()
    const marco = p.marco || 'lleno'
    if (marco === 'ajustado') {
      // La imagen entera, con ella misma borrosa detrás: lo que se hace con una toma horizontal en un vertical.
      ctx.filter = `${filtro()} blur(${38 * U}px) brightness(0.6)`
      cubrir(a, -W * 0.06, -H * 0.06, W * 1.12, H * 1.12, 1, 0.5, 0.5)
      ctx.filter = filtro()
      const r = Math.min(W / a.width, H / a.height) * z
      ctx.drawImage(a, (W - a.width * r) / 2, (H - a.height * r) / 2, a.width * r, a.height * r)
    } else if (marco === 'tarjeta') {
      const w = W * (p.tarjeta?.ancho ?? 0.86), h = Math.min(H * (p.tarjeta?.alto ?? 0.5), H * 0.9), v = salida(t / 0.35)
      const x = (W - w) / 2, y = H * (p.tarjeta?.y ?? 0.45) - h / 2 + (1 - v) * 60 * U
      ctx.globalAlpha *= v
      ctx.shadowColor = 'rgba(0,0,0,.45)'
      ctx.shadowBlur = 50 * U
      ctx.shadowOffsetY = 18 * U
      redondo(x, y, w, h, (p.tarjeta?.redondo ?? 34) * U)
      ctx.fill()
      ctx.shadowColor = 'transparent'
      ctx.clip()
      cubrir(a, x, y, w, h, z, fx, fy)
    } else if (marco === 'partida' && b) {
      const mitad = H > W
      const [w, h] = mitad ? [W, H / 2] : [W / 2, H]
      for (const [img, k] of [[a, 0], [b, 1]]) {
        ctx.save()
        ctx.beginPath()
        ctx.rect(mitad ? 0 : k * w, mitad ? k * h : 0, w, h)
        ctx.clip()
        cubrir(img, mitad ? 0 : k * w, mitad ? k * h : 0, w, h, z, fx, fy)
        ctx.restore()
      }
    } else cubrir(a, 0, 0, W, H, z, fx, fy)
    ctx.restore()
    const c = E.color
    if (c.calor) {
      ctx.save()
      ctx.globalCompositeOperation = 'soft-light'
      ctx.globalAlpha = Math.min(0.5, Math.abs(c.calor))
      ctx.fillStyle = c.calor > 0 ? '#ff9a3c' : '#2f7dff'
      ctx.fillRect(0, 0, W, H)
      ctx.restore()
    }
    if (p.oscurece) {
      ctx.fillStyle = `rgba(0,0,0,${p.oscurece})`
      ctx.fillRect(0, 0, W, H)
    }
  }

  // ── Letras ─────────────────────────────────────────────────────────────────────────────────────────────────────
  /** Parte en renglones que caben en `ancho`; cada palabra, con su marca (`*así*`, en el color de acento). */
  function renglones(palabras, ancho, espacio) {
    const lineas = [[]]
    let x = 0
    for (const w of palabras) {
      const m = ctx.measureText(w.texto).width
      if (x && x + espacio + m > ancho) lineas.push([]), (x = 0)
      lineas.at(-1).push({ ...w, ancho: m })
      x += (x ? espacio : 0) + m
    }
    return lineas
  }
  function pintar(texto, x, y, px, s, color) {
    if (s.sombra) {
      ctx.shadowColor = `rgba(0,0,0,${typeof s.sombra === 'number' ? s.sombra : 0.55})`
      ctx.shadowBlur = px * 0.16
      ctx.shadowOffsetY = px * 0.05
    }
    if (s.grosor) {
      ctx.lineWidth = px * s.grosor
      ctx.lineJoin = 'round'
      ctx.strokeStyle = s.borde || '#000'
      ctx.strokeText(texto, x, y)
      ctx.shadowColor = 'transparent'
    }
    ctx.fillStyle = color
    ctx.fillText(texto, x, y)
    ctx.shadowColor = 'transparent'
  }

  function subtitulos(t) {
    const S = E.subtitulos
    const g = (plan.subtitulos || []).find((x) => t >= x.desde && t < x.hasta)
    if (!g || !S) return
    let vistas = g.palabras
    if (S.modo === 'palabra') vistas = [g.palabras.findLast((w) => w.t0 <= t) || g.palabras[0]]
    if (S.modo === 'crece') vistas = g.palabras.filter((w) => w.t0 <= t)
    if (!vistas.length) return
    const di = (x) => (S.mayusculas ? x.toUpperCase() : S.minusculas ? x.toLowerCase() : x)
    const ancho = W * (S.ancho ?? 0.84)
    let px = (S.tamano ?? 0.06) * Math.min(W, H)
    ctx.save()
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
    let lineas, espacio
    // La que no cabe en dos renglones se achica, como en los editores.
    for (let k = 0; k < 8; k++) {
      ctx.font = letra(px, S.letra || E.letra, S.peso)
      espacio = ctx.measureText(" ").width * (S.espacio ?? 1.25)
      lineas = renglones(vistas.map((w) => ({ ...w, texto: di(w.texto) })), ancho, espacio)
      if (lineas.length <= (S.renglones ?? 2) && lineas.every((l) => l.every((w) => w.ancho <= ancho))) break
      px *= 0.9
    }
    const alto = px * (S.interlineado ?? 1.16)
    const cy = H * (S.donde ?? 0.72)
    const nace = S.modo === 'palabra' ? vistas[0].t0 : g.desde
    const v = S.entra === 'nada' ? 1 : (t - nace) / (S.entra === 'fundido' ? 0.18 : 0.14)
    if (S.entra === 'pop') {
      const k = 0.72 + 0.28 * rebote(v)
      ctx.translate(W / 2, cy)
      ctx.scale(k, k)
      ctx.translate(-W / 2, -cy)
    } else if (S.entra === 'sube') ctx.translate(0, (1 - salida(v)) * px * 0.5)
    if (S.entra !== 'nada') ctx.globalAlpha = t01(v * 2.2)
    if (S.giro) ctx.translate(W / 2, cy), ctx.rotate((S.giro * Math.PI) / 180), ctx.translate(-W / 2, -cy)
    lineas.forEach((l, i) => {
      const w = l.reduce((n, x) => n + x.ancho, 0) + espacio * (l.length - 1)
      const y = cy + (i - (lineas.length - 1) / 2) * alto + px * 0.35
      let x = (W - w) / 2
      if (S.caja === 'bloque') {
        ctx.fillStyle = S.colorCaja || 'rgba(0,0,0,.7)'
        redondo(x - px * 0.35, y - px * 0.95, w + px * 0.7, px * 1.28, px * (S.redondo ?? 0.22))
        ctx.fill()
      }
      for (const p of l) {
        const dicha = t >= p.t0 && t < p.t1
        const activa = S.modo === 'karaoke' && dicha
        const resalta = activa || (p.marca && S.modo !== 'karaoke') || (S.modo === 'karaoke' && p.marca && t >= p.t0)
        ctx.save()
        if (activa && S.crece) {
          const k = 1 + (S.crece === true ? 0.08 : S.crece) * suave((t - p.t0) / 0.08)
          ctx.translate(x + p.ancho / 2, y - px * 0.35)
          ctx.scale(k, k)
          ctx.translate(-x - p.ancho / 2, -y + px * 0.35)
        }
        if (S.caja === 'palabra' && resalta) {
          ctx.fillStyle = S.colorCaja || S.resalta || '#ffe600'
          redondo(x - px * 0.14, y - px * 0.88, p.ancho + px * 0.28, px * 1.14, px * (S.redondo ?? 0.18))
          ctx.fill()
          pintar(p.texto, x, y, px, { ...S, grosor: 0, sombra: false }, S.colorEnCaja || '#111')
        } else pintar(p.texto, x, y, px, S, resalta && S.resalta ? S.resalta : S.color || '#fff')
        ctx.restore()
        x += p.ancho + espacio
      }
    })
    ctx.restore()
  }

  /** Un texto puesto a mano en un plano: titular, dato, etiqueta. `*así*`, en el acento; `|` parte el renglón. */
  function texto(T, t, dura) {
    const desde = T.desde ?? 0, hasta = desde + (T.dura ?? dura)
    if (t < desde || t > hasta) return
    const v = (t - desde) / 0.3, fin = t01((hasta - t) / 0.12)
    const familia = T.letra || E.titulos?.letra || E.letra
    const di = (x) => ((T.mayusculas ?? E.titulos?.mayusculas) ? x.toUpperCase() : x)
    const lineas = di(String(T.texto)).split('|').map((l) => l.trim()).filter(Boolean)
    let px = (T.tamano ?? E.titulos?.tamano ?? 0.1) * Math.min(W, H)
    const ancho = W * (T.ancho ?? 0.86)
    ctx.save()
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
    for (let k = 0; k < 14; k++) {
      ctx.font = letra(px, familia, T.peso)
      if (lineas.every((l) => ctx.measureText(l.replace(/\*/g, '')).width <= ancho)) break
      px *= 0.92
    }
    const alto = px * (T.interlineado ?? 1.06), cx = W * (T.x ?? 0.5), cy = H * (T.y ?? 0.2)
    const entra = T.entra || E.titulos?.entra || 'pop'
    ctx.globalAlpha = entra === 'nada' ? 1 : Math.min(t01(v * 2), fin)
    if (entra === 'pop') ctx.translate(cx, cy), ctx.scale(0.7 + 0.3 * rebote(v), 0.7 + 0.3 * rebote(v)), ctx.translate(-cx, -cy)
    if (entra === 'sube') ctx.translate(0, (1 - salida(v)) * px)
    if (entra === 'lado') ctx.translate((1 - salida(v)) * -W * 0.4, 0)
    if (T.giro) ctx.translate(cx, cy), ctx.rotate((T.giro * Math.PI) / 180), ctx.translate(-cx, -cy)
    const letras = entra === 'tecleo' ? Math.floor((t - desde) * 26) : Infinity
    let van = 0
    lineas.forEach((l, i) => {
      const limpio = l.replace(/\*/g, ''), w = ctx.measureText(limpio).width
      const y = cy + (i - (lineas.length - 1) / 2) * alto + px * 0.35
      let x = T.alinea === 'izquierda' ? cx : cx - w / 2
      if (T.caja) {
        ctx.fillStyle = T.caja
        redondo(x - px * 0.3, y - px * 0.95, w + px * 0.6, px * 1.25, px * (T.redondo ?? 0.16))
        ctx.fill()
      }
      for (const parte of l.split(/(\*[^*]+\*)/).filter(Boolean)) {
        const marca = parte.startsWith('*'), s = parte.replace(/\*/g, '')
        const corta = s.slice(0, Math.max(0, letras - van))
        van += s.length
        pintar(corta, x, y, px, { sombra: T.sombra ?? E.titulos?.sombra, grosor: T.grosor ?? E.titulos?.grosor, borde: T.borde ?? E.titulos?.borde }, marca ? T.acento || E.titulos?.acento || E.acento || '#ffe600' : T.color || E.titulos?.color || '#fff')
        x += ctx.measureText(s).width
      }
    })
    ctx.restore()
  }

  /** Una imagen encima (un logo, una foto recortada, un sticker) que entra y se queda. */
  function pegatina(s, t, dura) {
    const img = material.listo(s.imagen), desde = s.desde ?? 0
    if (!img || t < desde || t > desde + (s.dura ?? dura)) return
    const v = (t - desde) / 0.3, w = W * (s.ancho ?? 0.3), h = (w * img.height) / img.width
    const x = W * (s.x ?? 0.5), y = H * (s.y ?? 0.35) + Math.sin(t * 2.4) * (s.flota ? 8 * U : 0), k = s.entra === 'nada' ? 1 : rebote(v)
    ctx.save()
    ctx.globalAlpha = t01(v * 3)
    ctx.translate(x, y)
    ctx.rotate(((s.giro || 0) * Math.PI) / 180)
    ctx.scale(k, k)
    if (s.redondo) redondo(-w / 2, -h / 2, w, h, s.redondo * U), ctx.clip()
    ctx.drawImage(img, -w / 2, -h / 2, w, h)
    ctx.restore()
  }

  function plano(p, t) {
    imagen(p, t)
    for (const s of p.pegatinas || []) pegatina(s, t, p.dura)
    for (const x of p.textos || []) texto(x, t, p.dura)
  }

  // ── El paso de un plano a otro ─────────────────────────────────────────────────────────────────────────────────
  const D = { destello: 0.22, negro: 0.24, barrido: 0.26, zoom: 0.26, fundido: 0.36 }
  function escena(t) {
    const i = Math.max(0, planos.findLastIndex((p) => t >= p.desde - 1e-6))
    const p = planos[i]
    const sig = planos[i + 1]
    // Cada paso va a caballo del corte: su primera mitad cae en el plano que se va.
    const entra = p.transicion && D[p.transicion] && i ? { tipo: p.transicion, k: 0.5 + (t - p.desde) / D[p.transicion] } : null
    const sale = sig?.transicion && D[sig.transicion] ? { tipo: sig.transicion, k: 0.5 - (sig.desde - t) / D[sig.transicion] } : null
    const paso = entra && entra.k < 1 ? { ...entra, a: planos[i - 1], b: p } : sale && sale.k > 0 ? { ...sale, a: p, b: sig } : null
    if (!paso) return plano(p, t - p.desde)
    const { tipo, k, a, b } = paso, es = k >= 0.5 ? b : a
    if (tipo === 'fundido') {
      plano(a, t - a.desde)
      ctx.save()
      ctx.globalAlpha = suave(k)
      plano(b, Math.max(0, t - b.desde))
      ctx.restore()
    } else if (tipo === 'barrido') {
      // Un paneo violento: varias copias corridas hacen el borrón.
      const x = k < 0.5 ? -((k * 2) ** 3) : (1 - (k - 0.5) * 2) ** 3
      for (let n = 0; n < 5; n++) {
        ctx.save()
        ctx.globalAlpha = 1 / (n + 1)
        ctx.translate(x * W * 0.55 + (n - 2) * W * 0.035 * Math.abs(x), 0)
        ctx.scale(1 + Math.abs(x) * 0.12, 1)
        plano(es, Math.max(0, t - es.desde))
        ctx.restore()
      }
    } else if (tipo === 'zoom') {
      const z = k < 0.5 ? 1 + 0.5 * (k * 2) ** 3 : 1 + 0.35 * (1 - (k - 0.5) * 2) ** 3
      ctx.save()
      ctx.translate(W / 2, H / 2)
      ctx.scale(z, z)
      ctx.translate(-W / 2, -H / 2)
      plano(es, Math.max(0, t - es.desde))
      ctx.restore()
    } else {
      plano(es, Math.max(0, t - es.desde))
      const f = 1 - Math.abs(k - 0.5) * 2
      ctx.fillStyle = tipo === 'negro' ? `rgba(0,0,0,${f})` : `rgba(255,255,255,${0.95 * f})`
      ctx.fillRect(0, 0, W, H)
    }
  }

  function encima(t) {
    const c = E.color
    if (c.vineta) {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.56)
      g.addColorStop(0, 'rgba(0,0,0,0)')
      g.addColorStop(1, `rgba(0,0,0,${c.vineta})`)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
    }
    if (granos.length) {
      ctx.save()
      ctx.globalCompositeOperation = 'overlay'
      ctx.globalAlpha = c.grano
      ctx.fillStyle = granos[Math.floor(t * 12) % granos.length]
      ctx.fillRect(0, 0, W, H)
      ctx.restore()
    }
    if (E.barra) {
      const h = 10 * U
      ctx.fillStyle = 'rgba(255,255,255,.25)'
      ctx.fillRect(0, E.barra === 'arriba' ? 0 : H - h, W, h)
      ctx.fillStyle = E.acento || '#fff'
      ctx.fillRect(0, E.barra === 'arriba' ? 0 : H - h, (W * t) / plan.duracion, h)
    }
    if (E.firma) {
      ctx.save()
      ctx.font = letra(30 * U, 'Inter', 600)
      ctx.textAlign = 'center'
      ctx.globalAlpha = 0.75
      pintar(E.firma, W / 2, H * (E.firmaY ?? 0.09), 30 * U, { sombra: 0.4 }, '#fff')
      ctx.restore()
    }
  }

  const rutas = (t) => {
    const r = new Set()
    planos.forEach((p) => {
      if (t < p.desde - 0.3 || t > p.desde + p.dura + 0.3) return
      const dentro = Math.max(0, t - p.desde)
      for (const x of [rutaDe(p.ve, dentro), rutaDe(p.ve2, dentro), ...(p.pegatinas || []).map((s) => s.imagen)]) if (x) r.add(x)
    })
    return [...r]
  }
  async function dibujar(t) {
    await material.pedir(rutas(t))
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    escena(t)
    encima(t)
    subtitulos(t)
  }
  async function portada() {
    // El plano que se eligió, sin subtítulos, con su frase grande.
    const p = planos[plan.portada?.plano ?? 0], t = p.desde + p.dura * 0.6
    await material.pedir(rutas(t))
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    imagen(p, p.dura * 0.6)
    encima(t)
    if (plan.portada?.texto) texto({ texto: plan.portada.texto, y: plan.portada.y ?? 0.32, tamano: 0.13, entra: 'nada', sombra: 0.6 }, 1, 9)
  }
  return { duracion: plan.duracion, dibujar, portada }
}
