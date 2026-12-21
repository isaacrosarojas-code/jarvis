/**
 * El director de «Vende tu app»: de `revision/plan.json` (lo que escribió hacer.py desde momentos.json) a un cuadro por
 * cada `t`. Todo lo que define el estilo —el fondo de luces, el título de dos líneas, las maquetas con las capturas de
 * la app, los avisos de venta, los subtítulos palabra por palabra y el cierre con la oferta— está aquí con su número
 * (ESTILO.md). El agente no abre este archivo: escribe momentos.json y guion.md.
 *
 * El mismo `t` da siempre el mismo cuadro: nada de Math.random (va `rng(semilla)`), relojes ni animaciones de CSS.
 */

// ── Las constantes del estilo (ESTILO.md) ────────────────────────────────────────────────────────────────────────
const ENTRADA = 0.32 // s que tarda un elemento en entrar y asentarse
const CRUCE = 0.14 // s en que lo del plano anterior se va mientras entra lo nuevo
const ESCALONA = 0.28 // s entre una fila (un aviso, un paso) y la siguiente
const LUCES = 11 // luces desenfocadas del fondo
const GANCHO_ARRIBA = 2.6 // s que el gancho del sketch se lee arriba al empezar

// ── Curvas ───────────────────────────────────────────────────────────────────────────────────────────────────────
const t01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x)
const salida = (x) => 1 - (1 - t01(x)) ** 4
const atras = (x) => (x >= 1 ? 1 : 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2)
const suave = (x) => t01(x) * t01(x) * (3 - 2 * t01(x))
const mezclar = (a, b, x) => a + (b - a) * x

function rng(semilla) {
  let s = (semilla >>> 0) || 1
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let x = Math.imul(s ^ (s >>> 15), 1 | s)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

/** `#rrggbb` con alfa. */
function rgba(hex, a) {
  const n = parseInt(String(hex).slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

/** Un rectángulo redondeado (el camino; quien llama rellena o recorta). */
function redondo(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** El tamaño de letra más grande (hasta `tope`) con el que `texto` cabe en `ancho`. */
function caber(ctx, texto, ancho, tope, peso = 800, familia = 'Inter') {
  let px = tope
  for (; px > 14; px -= 2) {
    ctx.font = `${peso} ${px}px ${familia}`
    if (ctx.measureText(texto).width <= ancho) break
  }
  return px
}

/** Reparte un texto en renglones que quepan en `ancho` con la letra ya puesta en `ctx`. */
function renglones(ctx, texto, ancho, max = 3) {
  const palabras = String(texto).split(/\s+/).filter(Boolean)
  const lineas = []
  let actual = ''
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p
    if (ctx.measureText(prueba).width <= ancho || !actual) actual = prueba
    else {
      lineas.push(actual)
      actual = p
    }
  }
  if (actual) lineas.push(actual)
  if (lineas.length > max) return [...lineas.slice(0, max - 1), lineas.slice(max - 1).join(' ')]
  return lineas
}

/** `S/ 3.731` → { antes: 'S/ ', numero: 3731, despues: '', decimales: 0, miles: '.' }: para contar subiendo. */
function partirCifra(texto) {
  const m = /^(.*?)(\d[\d.,]*)(.*)$/.exec(String(texto))
  if (!m) return null
  const crudo = m[2]
  const coma = crudo.lastIndexOf(',')
  const punto = crudo.lastIndexOf('.')
  // El separador decimal es el último que deja 1 o 2 cifras detrás; el otro es de miles.
  let decimales = 0
  let dec = ''
  const ultimo = Math.max(coma, punto)
  if (ultimo >= 0 && crudo.length - ultimo - 1 <= 2) {
    decimales = crudo.length - ultimo - 1
    dec = crudo[ultimo]
  }
  const miles = dec === ',' ? '.' : dec === '.' ? ',' : crudo.includes('.') ? '.' : crudo.includes(',') ? ',' : ''
  const numero = Number(crudo.replace(new RegExp(`\\${miles || '#'}`, 'g'), '').replace(',', '.'))
  return Number.isFinite(numero) ? { antes: m[1], numero, despues: m[3], decimales, miles, dec } : null
}

function escribirCifra(p, v) {
  const fijo = v.toFixed(p.decimales)
  let [ent, fra] = fijo.split('.')
  if (p.miles) ent = ent.replace(/\B(?=(\d{3})+(?!\d))/g, p.miles)
  return p.antes + ent + (fra ? (p.dec || ',') + fra : '') + p.despues
}

export function montar(plan, ctx, material) {
  const { ancho: W, alto: H, escenas, paleta, subtitulos = [] } = plan
  const vertical = H > W
  const duracion = plan.duracion
  // La unidad: todo se mide en px de un vertical de 1080. En horizontal va un 27 % más grande, que la pantalla es ancha
  // y a ese tamaño se veía perdido en el centro.
  const U = vertical ? W / 1080 : H / 850

  // Las zonas. En vertical, dentro de lo que TikTok y Reels no tapan (ZONAS de video-base/scripts/hoja.mjs: 220 px arriba,
  // 480 abajo y 160 a la derecha): el título arriba, la maqueta en medio y los subtítulos encima de la barra de abajo,
  // todo centrado y de 760 px de ancho como mucho para no meterse bajo los botones.
  const ANCHO = vertical ? 760 * U : W * 0.86
  const zona = vertical
    ? { titulo: H * 0.155, contenido: { x: (W - ANCHO) / 2, y: H * 0.225, w: ANCHO, h: H * 0.5 }, subtitulo: H * 0.745 }
    : { titulo: H * 0.11, contenido: { x: W * 0.14, y: H * 0.25, w: W * 0.72, h: H * 0.58 }, subtitulo: H * 0.915 }
  const C = zona.contenido

  // ── El fondo: degradado de la marca y luces desenfocadas que flotan despacio ────────────────────────────────────
  const azar = rng(plan.semilla || 7)
  const luces = Array.from({ length: LUCES }, () => ({
    x: azar(), y: azar(), r: (70 + azar() * 190) * U, a: 0.05 + azar() * 0.09, vx: (azar() - 0.5) * 0.012, vy: (azar() - 0.5) * 0.01
  }))
  function fondo(t) {
    const g = ctx.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, paleta.fondo2)
    g.addColorStop(0.55, paleta.fondo)
    g.addColorStop(1, paleta.fondo)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
    for (const l of luces) {
      const x = ((l.x + l.vx * t) % 1 + 1) % 1 * W
      const y = ((l.y + l.vy * t) % 1 + 1) % 1 * H
      const r = ctx.createRadialGradient(x, y, 0, x, y, l.r)
      r.addColorStop(0, rgba(paleta.acento, l.a))
      r.addColorStop(1, rgba(paleta.acento, 0))
      ctx.fillStyle = r
      ctx.fillRect(x - l.r, y - l.r, l.r * 2, l.r * 2)
    }
  }

  // ── Letra ──────────────────────────────────────────────────────────────────────────────────────────────────────
  /** El título de arriba: «línea uno|línea dos», la segunda (o la palabra entre *asteriscos*) en el color de acento. */
  function titulo(e, t, opciones = {}) {
    const texto = String(e.titulo || '')
    if (!texto) return opciones.y ?? zona.titulo
    const nuevo = !e.tituloSigue
    const lineas = texto.split('|').map((s) => s.trim()).filter(Boolean)
    const tope = (opciones.tope || (vertical ? 88 : 72)) * U
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    let y = opciones.y ?? zona.titulo
    lineas.forEach((linea, i) => {
      const acento = lineas.length > 1 ? i === lineas.length - 1 : false
      const limpio = linea.replace(/\*/g, '')
      const px = caber(ctx, limpio, ANCHO, tope, 800)
      const v = nuevo ? salida((t - i * 0.08) / ENTRADA) : 1
      ctx.globalAlpha = v
      ctx.font = `800 ${px}px Inter`
      const yy = y + (1 - v) * 26 * U
      if (/\*/.test(linea)) {
        // Una palabra marcada dentro de la línea.
        const partes = linea.split(/(\*[^*]+\*)/).filter(Boolean)
        const total = ctx.measureText(limpio).width
        let x = W / 2 - total / 2
        ctx.textAlign = 'left'
        for (const p of partes) {
          const marcada = p.startsWith('*')
          const s = p.replace(/\*/g, '')
          ctx.fillStyle = marcada ? paleta.acento : paleta.texto
          ctx.fillText(s, x, yy)
          x += ctx.measureText(s).width
        }
        ctx.textAlign = 'center'
      } else {
        ctx.fillStyle = acento ? paleta.acento : paleta.texto
        ctx.fillText(limpio, W / 2, yy)
      }
      y += px * 1.08
    })
    ctx.restore()
    return y
  }

  // ── Piezas ─────────────────────────────────────────────────────────────────────────────────────────────────────
  /** Una tarjeta de vidrio oscuro con borde fino. */
  function vidrio(x, y, w, h, r, { brillo = 0, alfa = 1 } = {}) {
    ctx.save()
    ctx.globalAlpha *= alfa
    ctx.shadowColor = 'rgba(0,0,0,0.45)'
    ctx.shadowBlur = 40 * U
    ctx.shadowOffsetY = 14 * U
    redondo(ctx, x, y, w, h, r)
    ctx.fillStyle = paleta.tarjeta
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.lineWidth = 2 * U
    ctx.strokeStyle = brillo ? rgba(paleta.acento, 0.35 + 0.4 * brillo) : 'rgba(255,255,255,0.09)'
    ctx.stroke()
    ctx.restore()
  }

  /** El icono de la app: su logo o su inicial en un cuadrado del color de acento. */
  function icono(x, y, s) {
    const logo = plan.logo ? material.listo(plan.logo) : null
    ctx.save()
    redondo(ctx, x, y, s, s, s * 0.24)
    ctx.fillStyle = logo ? '#ffffff' : paleta.acento
    ctx.fill()
    ctx.clip()
    if (logo) {
      const r = Math.min(s / logo.width, s / logo.height) * 0.82
      ctx.drawImage(logo, x + (s - logo.width * r) / 2, y + (s - logo.height * r) / 2, logo.width * r, logo.height * r)
    } else {
      ctx.fillStyle = paleta.fondo
      ctx.font = `900 ${s * 0.58}px Inter`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText((plan.marca || '?').slice(0, 1).toUpperCase(), x + s / 2, y + s * 0.54)
    }
    ctx.restore()
  }

  /** Dibuja `img` tapando la caja (como `object-fit: cover`), con un zoom y un punto hacia donde se acerca. */
  function cubrir(img, x, y, w, h, zoom = 1, fx = 0.5, fy = 0.5) {
    const r = Math.max(w / img.width, h / img.height) * zoom
    const iw = img.width * r
    const ih = img.height * r
    const dx = x + (w - iw) * fx
    const dy = y + (h - ih) * fy
    ctx.drawImage(img, dx, dy, iw, ih)
  }

  /**
   * La maqueta con una captura de la app: un celular o la ventana de un navegador con su dirección. `desliza` baja
   * por una captura larga; `foco` acerca la cámara a esa parte en la segunda mitad; `toque`, un dedo que pulsa ahí.
   */
  function maqueta(e, t, caja, ruta) {
    const img = ruta ? material.listo(ruta) : null
    const movil = (e.marco || (vertical ? 'movil' : 'pc')) === 'movil'
    const v = salida(t / (ENTRADA * 1.3))
    const avance = t01(t / Math.max(0.6, e.dura))
    let w, h
    if (movil) {
      h = caja.h
      w = h * 0.485
      if (w > caja.w * 0.62) (w = caja.w * 0.62), (h = w / 0.485)
    } else {
      w = caja.w
      h = w * 0.64
      if (h > caja.h) (h = caja.h), (w = h / 0.64)
    }
    const x = caja.x + (caja.w - w) / 2
    const y = caja.y + (caja.h - h) / 2 + (1 - v) * 120 * U
    // El acercamiento: suave en todo el plano y, con `foco`, de verdad en la segunda mitad.
    const foco = Array.isArray(e.foco) ? e.foco : null
    const acerca = foco ? suave((avance - 0.45) / 0.4) : 0
    const zoom = 1 + 0.035 * avance + acerca * 0.55
    ctx.save()
    ctx.globalAlpha *= v
    const r = movil ? w * 0.13 : 22 * U
    vidrio(x - (movil ? 10 * U : 0), y - (movil ? 10 * U : 0), w + (movil ? 20 * U : 0), h + (movil ? 20 * U : 0), r + (movil ? 10 * U : 0))
    // La pantalla.
    let px = x, py = y, pw = w, ph = h
    if (!movil) {
      // La barra del navegador con sus tres puntos y la dirección de la app.
      const barra = 46 * U
      redondo(ctx, x, y, w, h, r)
      ctx.save()
      ctx.clip()
      ctx.fillStyle = '#1b1f24'
      ctx.fillRect(x, y, w, barra)
      ;['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => {
        ctx.fillStyle = c
        ctx.beginPath()
        ctx.arc(x + 26 * U + i * 22 * U, y + barra / 2, 7 * U, 0, 7)
        ctx.fill()
      })
      redondo(ctx, x + w * 0.22, y + barra * 0.22, w * 0.56, barra * 0.56, barra * 0.28)
      ctx.fillStyle = '#0d1014'
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.55)'
      ctx.font = `600 ${17 * U}px Inter`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(plan.web || '', x + w / 2, y + barra / 2 + 1)
      ctx.restore()
      py = y + barra
      ph = h - barra
    } else {
      px = x + 6 * U
      py = y + 6 * U
      pw = w - 12 * U
      ph = h - 12 * U
    }
    ctx.save()
    redondo(ctx, px, py, pw, ph, movil ? r * 0.9 : 0)
    ctx.clip()
    ctx.fillStyle = '#0b0e12'
    ctx.fillRect(px, py, pw, ph)
    if (img) {
      if (e.desliza && img.height / img.width > ph / pw + 0.2) {
        // Una captura larga: se recorre entera o el tramo `[desde, hasta]` (lo alto de la captura, de 0 a 1).
        const r2 = pw / img.width
        const alto = img.height * r2
        const [a, b] = Array.isArray(e.desliza) ? e.desliza : [0, 1]
        const tope = alto - ph
        const k = suave(t01((t - 0.4) / Math.max(0.6, e.dura - 0.8)))
        const baja = Math.min(tope, Math.max(0, mezclar(a * alto, Array.isArray(e.desliza) ? b * alto : tope, k)))
        ctx.drawImage(img, px, py - baja, pw, alto)
      } else {
        const fx = foco ? mezclar(0.5, foco[0], acerca) : 0.5
        const fy = foco ? mezclar(0, foco[1], acerca) : 0
        cubrir(img, px, py, pw, ph, zoom, fx, fy)
      }
    } else {
      // Sin captura: una interfaz de muestra con renglones, para que el plano no quede vacío.
      ctx.fillStyle = rgba(paleta.acento, 0.9)
      redondo(ctx, px + pw * 0.08, py + ph * 0.07, pw * 0.4, ph * 0.04, 8 * U)
      ctx.fill()
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = 'rgba(255,255,255,0.08)'
        redondo(ctx, px + pw * 0.08, py + ph * (0.16 + i * 0.12), pw * 0.84, ph * 0.09, 12 * U)
        ctx.fill()
      }
    }
    ctx.restore()
    if (movil) {
      // La isla de arriba.
      redondo(ctx, x + w / 2 - w * 0.14, y + 18 * U, w * 0.28, 30 * U, 15 * U)
      ctx.fillStyle = '#05070a'
      ctx.fill()
    }
    ctx.restore()
    // El toque: un círculo que pulsa donde dice `toque` (de 0 a 1 dentro de la captura), a mitad del plano.
    if (Array.isArray(e.toque)) {
      const tt = t - e.dura * 0.5
      if (tt > -0.5 && tt < 0.9) {
        const cx = px + pw * e.toque[0]
        const cy = py + ph * e.toque[1]
        const llega = salida((tt + 0.5) / 0.45)
        ctx.save()
        ctx.globalAlpha = Math.min(1, llega) * (tt > 0.6 ? 1 - (tt - 0.6) / 0.3 : 1)
        ctx.fillStyle = 'rgba(255,255,255,0.9)'
        ctx.beginPath()
        ctx.arc(cx + (1 - llega) * 80 * U, cy + (1 - llega) * 120 * U, 18 * U, 0, 7)
        ctx.fill()
        if (tt > 0) {
          ctx.strokeStyle = paleta.acento
          ctx.lineWidth = 4 * U
          ctx.globalAlpha *= 1 - t01(tt / 0.6)
          ctx.beginPath()
          ctx.arc(cx, cy, (18 + 60 * salida(tt / 0.6)) * U, 0, 7)
          ctx.stroke()
        }
        ctx.restore()
      }
    }
    return { x, y, w, h }
  }

  /** Un aviso como los del teléfono: icono, «Nueva venta», el detalle y «ahora». */
  function aviso(texto, x, y, w, alfa) {
    const [cabeza, ...resto] = String(texto).split('|')
    const detalle = resto.join(' ').trim()
    const h = (detalle ? 156 : 118) * U
    vidrio(x, y, w, h, 38 * U, { alfa })
    ctx.save()
    ctx.globalAlpha *= alfa
    icono(x + 26 * U, y + (h - 86 * U) / 2, 86 * U)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = paleta.texto
    const tx = x + 136 * U
    ctx.font = `800 ${caber(ctx, cabeza.trim(), w - 250 * U, 38 * U, 800)}px Inter`
    ctx.fillText(cabeza.trim(), tx, y + (detalle ? 64 : 72) * U)
    ctx.fillStyle = paleta.tenue
    ctx.font = `600 ${26 * U}px Inter`
    ctx.textAlign = 'right'
    ctx.fillText('ahora', x + w - 30 * U, y + 56 * U)
    ctx.textAlign = 'left'
    if (detalle) {
      ctx.font = `600 ${31 * U}px Inter`
      let d = detalle
      while (ctx.measureText(d).width > w - 170 * U && d.length > 4) d = d.slice(0, -2)
      ctx.fillText(d === detalle ? d : `${d.trimEnd()}…`, tx, y + 114 * U)
    }
    ctx.restore()
    return h
  }

  /**
   * Un dato de otro (la tarifa de otra plataforma): su nombre y la cifra en rojo, con su logo en un círculo blanco si el
   * usuario lo dejó en `productos/<p>/marcas/` (`logo`), o su inicial en un círculo gris. Nunca lleva el icono de la app,
   * que haría creer que el dato es suyo.
   */
  function dato(texto, x, y, w, alfa, logo) {
    const [nombre, cifra = '', nota = ''] = String(texto).split('|').map((v) => v.trim())
    const h = (nota ? 196 : 156) * U
    vidrio(x, y, w, h, 38 * U, { alfa })
    ctx.save()
    ctx.globalAlpha *= alfa
    const r = 43 * U
    const cx = x + 26 * U + r
    const cy = y + 78 * U
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fillStyle = logo ? '#ffffff' : 'rgba(255,255,255,0.14)'
    ctx.fill()
    if (logo) {
      // Entero dentro del círculo, sin recortarlo: un logo no se deforma ni se corta.
      const lado = r * 1.3
      const k = Math.min(lado / logo.width, lado / logo.height)
      ctx.drawImage(logo, cx - (logo.width * k) / 2, cy - (logo.height * k) / 2, logo.width * k, logo.height * k)
    } else {
      ctx.fillStyle = paleta.texto
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `800 ${44 * U}px Inter`
      ctx.fillText((nombre[0] || '?').toUpperCase(), cx, cy + 3 * U)
    }
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    const tx = x + 136 * U
    ctx.fillStyle = paleta.tenue
    ctx.font = `700 ${caber(ctx, nombre, w - 170 * U, 32 * U, 700)}px Inter`
    ctx.fillText(nombre, tx, y + 58 * U)
    ctx.fillStyle = paleta.alerta
    ctx.font = `900 ${caber(ctx, cifra, w - 170 * U, 50 * U, 900)}px Inter`
    ctx.fillText(cifra, tx, y + 118 * U)
    if (nota) {
      ctx.fillStyle = paleta.tenue
      ctx.font = `600 ${caber(ctx, nota, w - 170 * U, 26 * U, 600)}px Inter`
      ctx.fillText(nota, tx, y + 162 * U)
    }
    ctx.restore()
    return h
  }

  /** La marca de una fila: un visto o una equis, de trazo (no un carácter de la letra). */
  function marca(tipo, cx, cy, r, color) {
    ctx.save()
    ctx.strokeStyle = color
    ctx.lineWidth = r * 0.34
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    if (tipo === 'si') {
      ctx.moveTo(cx - r * 0.55, cy + r * 0.02)
      ctx.lineTo(cx - r * 0.12, cy + r * 0.45)
      ctx.lineTo(cx + r * 0.6, cy - r * 0.42)
    } else {
      ctx.moveTo(cx - r * 0.45, cy - r * 0.45)
      ctx.lineTo(cx + r * 0.45, cy + r * 0.45)
      ctx.moveTo(cx + r * 0.45, cy - r * 0.45)
      ctx.lineTo(cx - r * 0.45, cy + r * 0.45)
    }
    ctx.stroke()
    ctx.restore()
  }

  // ── Los planos ─────────────────────────────────────────────────────────────────────────────────────────────────
  const planos = {
    /**
     * El gancho: la frase enorme del principio, que se lee en un segundo. Con `captura`, debajo sube el celular con la
     * app, cortado por el borde: es lo que convierte la frase en una promesa que se ve.
     */
    gancho(e, t) {
      const conApp = Boolean(e.imagen)
      if (conApp) {
        const caja = vertical ? { x: C.x, y: H * 0.42, w: ANCHO, h: H * 0.66 } : { x: W * 0.55, y: H * 0.12, w: W * 0.4, h: H * 0.95 }
        maqueta({ ...e, marco: 'movil', toque: null }, t - 0.15, caja, e.imagen)
      }
      const texto = String(e.texto || '')
      const lineas = texto.split('|').map((s) => s.trim()).filter(Boolean)
      const ancho = vertical || !conApp ? ANCHO : W * 0.46
      const tope = (vertical ? 170 : 140) * U
      let px = tope
      for (const l of lineas) px = Math.min(px, caber(ctx, l.replace(/\*/g, '').toUpperCase(), ancho, tope, 900))
      const alto = lineas.length * px * 0.98
      const centro = vertical ? (conApp ? H * 0.27 : H * 0.38) : H * 0.45
      let y = centro - alto / 2 + px * 0.82
      const cx = vertical || !conApp ? W / 2 : W * 0.05 + ancho / 2
      ctx.save()
      ctx.textAlign = 'center'
      lineas.forEach((l, i) => {
        const v = atras((t - i * 0.09) / 0.42)
        ctx.globalAlpha = t01((t - i * 0.09) / 0.18)
        ctx.font = `900 ${px * mezclar(0.86, 1, v)}px Inter`
        ctx.fillStyle = i === lineas.length - 1 && lineas.length > 1 ? paleta.acento : paleta.texto
        ctx.shadowColor = 'rgba(0,0,0,0.6)'
        ctx.shadowBlur = 34 * U
        ctx.fillText(l.replace(/\*/g, '').toUpperCase(), cx, y)
        y += px * 0.98
      })
      ctx.restore()
      if (e.aviso) {
        const w = Math.min(ANCHO, 880 * U)
        const llega = salida((t - 0.35) / ENTRADA)
        const ay = vertical ? (conApp ? H * 0.47 : H * 0.53) : H * 0.66
        aviso(e.aviso, cx - w / 2, ay + (1 - llega) * -40 * U, w, llega)
      }
    },

    /** La app por dentro: una captura en su maqueta, bajo el título. */
    pantalla(e, t) {
      titulo(e, t)
      maqueta(e, t, C, e.imagen)
    },

    /** Los avisos que van llegando, uno detrás de otro, en el centro de la zona. */
    avisos(e, t) {
      titulo(e, t)
      const lista = (e.avisos || []).slice(0, 4)
      const w = Math.min(C.w, 900 * U)
      const altos = lista.map((a) => (String(a).includes('|') ? 156 : 118) * U)
      const total = altos.reduce((a, b) => a + b, 0) + (lista.length - 1) * 26 * U
      let y = C.y + (C.h - total) * 0.4
      lista.forEach((a, i) => {
        const v = salida((t - 0.15 - i * ESCALONA) / ENTRADA)
        if (v > 0) aviso(a, (W - w) / 2, y - (1 - v) * 60 * U, w, v)
        y += altos[i] + 26 * U
      })
    },

    /** Una cifra que sube, con su pie y una línea que crece. */
    cifra(e, t) {
      titulo(e, t)
      const p = partirCifra(e.cifra)
      const v = suave(t01((t - 0.1) / Math.min(1.4, e.dura * 0.7)))
      const texto = p ? escribirCifra(p, p.numero * v) : String(e.cifra || '')
      const cy = C.y + C.h * 0.36
      ctx.save()
      ctx.textAlign = 'center'
      const px = caber(ctx, p ? escribirCifra(p, p.numero) : texto, C.w, (vertical ? 240 : 190) * U, 900)
      ctx.font = `900 ${px}px Inter`
      ctx.fillStyle = e.alerta ? paleta.alerta : paleta.acento
      ctx.shadowColor = rgba(e.alerta ? paleta.alerta : paleta.acento, 0.45)
      ctx.shadowBlur = 50 * U
      ctx.globalAlpha = t01(t / 0.2)
      ctx.fillText(texto, W / 2, cy)
      ctx.shadowColor = 'transparent'
      if (e.pie) {
        ctx.font = `800 ${caber(ctx, String(e.pie), C.w, 48 * U, 800)}px Inter`
        ctx.fillStyle = paleta.texto
        ctx.fillText(String(e.pie), W / 2, cy + 92 * U)
      }
      // La línea que sube (o baja, con `alerta`).
      const gx = C.x + C.w * 0.1
      const gw = C.w * 0.8
      const gy = cy + 170 * U
      const gh = C.h * 0.32
      ctx.strokeStyle = e.alerta ? paleta.alerta : paleta.acento
      ctx.lineWidth = 7 * U
      ctx.lineJoin = 'round'
      ctx.beginPath()
      const azarL = rng(String(e.cifra).length * 31 + 3)
      const pasos = 9
      for (let i = 0; i <= pasos * v; i++) {
        const k = i / pasos
        const sube = e.alerta ? 1 - k : k
        const yy = gy + gh - gh * (0.12 + 0.76 * sube) + (azarL() - 0.5) * gh * 0.12
        if (i === 0) ctx.moveTo(gx + gw * k, yy)
        else ctx.lineTo(gx + gw * k, yy)
      }
      ctx.stroke()
      ctx.restore()
    },

    /** Los pasos o lo que trae: filas que entran una a una y se prenden con su visto. */
    lista(e, t) {
      titulo(e, t)
      const filas = (e.filas || []).slice(0, 5)
      const w = C.w
      const sep = 26 * U
      const h = Math.min(140 * U, (C.h - (filas.length - 1) * sep) / Math.max(1, filas.length))
      const total = filas.length * h + (filas.length - 1) * sep
      let y = C.y + (C.h - total) * 0.45
      filas.forEach((f, i) => {
        const v = salida((t - 0.15 - i * ESCALONA) / ENTRADA)
        const x = (W - w) / 2 + (1 - v) * 80 * U
        const prendida = t > 0.15 + i * ESCALONA + 0.2
        vidrio(x, y, w, h, 34 * U, { alfa: v, brillo: prendida ? 0.6 : 0 })
        ctx.save()
        ctx.globalAlpha *= v
        const cx = x + 70 * U
        const cy = y + h / 2
        ctx.beginPath()
        ctx.arc(cx, cy, 32 * U, 0, 7)
        ctx.fillStyle = prendida ? paleta.acento : 'rgba(255,255,255,0.12)'
        ctx.fill()
        if (prendida) marca('si', cx, cy, 30 * U, paleta.fondo)
        ctx.fillStyle = paleta.texto
        ctx.font = `800 ${caber(ctx, String(f), w - 160 * U, 44 * U, 800)}px Inter`
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        ctx.fillText(String(f), x + 128 * U, cy + 2)
        ctx.restore()
        y += h + sep
      })
    },

    /** Antes y después: lo que cuesta sin la app (en rojo) y lo que resuelve con ella. */
    comparar(e, t) {
      titulo(e, t)
      const columnas = [
        { titulo: e.sin || 'Sin la app', filas: e.antes || [], color: paleta.alerta, tipo: 'no' },
        { titulo: e.con || `Con ${plan.marca}`, filas: e.despues || [], color: paleta.acento, tipo: 'si' }
      ]
      const hueco = 28 * U
      const w = vertical ? C.w : (C.w - hueco) / 2
      const fila = 88 * U
      const alturas = columnas.map((c) => 112 * U + Math.min(4, c.filas.length) * fila)
      const hCol = vertical ? null : Math.max(...alturas)
      let yv = C.y + (C.h - (alturas[0] + alturas[1] + hueco)) * 0.4
      columnas.forEach((col, k) => {
        const v = salida((t - 0.1 - k * 0.5) / ENTRADA)
        const x = vertical ? C.x : C.x + k * (w + hueco)
        const y = vertical ? yv : C.y + (C.h - hCol) / 2
        const h = vertical ? alturas[k] : hCol
        yv += alturas[k] + hueco
        vidrio(x, y + (1 - v) * 50 * U, w, h, 34 * U, { alfa: v, brillo: k ? 0.7 : 0 })
        ctx.save()
        ctx.globalAlpha *= v
        ctx.fillStyle = col.color
        ctx.font = `800 ${caber(ctx, String(col.titulo), w - 80 * U, 44 * U, 800)}px Inter`
        ctx.textAlign = 'left'
        ctx.textBaseline = 'alphabetic'
        ctx.fillText(String(col.titulo), x + 40 * U, y + 74 * U)
        col.filas.slice(0, 4).forEach((f, i) => {
          const fy = y + 112 * U + i * fila + fila * 0.5
          marca(col.tipo, x + 62 * U, fy, 24 * U, col.color)
          ctx.fillStyle = paleta.texto
          ctx.font = `600 ${caber(ctx, String(f), w - 140 * U, 40 * U, 600)}px Inter`
          ctx.textBaseline = 'middle'
          ctx.fillText(String(f), x + 106 * U, fy + 2)
          ctx.textBaseline = 'alphabetic'
        })
        ctx.restore()
      })
    },

    /** Barras que crecen, para una lección con números (un presupuesto, un costo por venta). */
    grafico(e, t) {
      titulo(e, t)
      const valores = (e.valores || []).map(Number).filter((n) => Number.isFinite(n)).slice(0, 7)
      if (!valores.length) return
      const max = Math.max(...valores, Number(e.limite) || 0) * 1.12
      const gx = C.x + C.w * 0.06
      const gw = C.w * 0.88
      const gy = C.y + C.h * 0.1
      const gh = C.h * 0.7
      const base = gy + gh
      vidrio(C.x, C.y, C.w, C.h, 30 * U)
      const n = valores.length
      const bw = (gw / n) * 0.56
      const letra = Math.min(34, 260 / n) * U
      ctx.save()
      ctx.textAlign = 'center'
      valores.forEach((val, i) => {
        const v = salida((t - 0.15 - i * 0.18) / 0.5)
        const bh = ((gh * 0.86 * val) / max) * v
        const x = gx + (gw / n) * i + (gw / n - bw) / 2
        const y = base - bh
        const g = ctx.createLinearGradient(0, y, 0, base)
        g.addColorStop(0, paleta.acento)
        g.addColorStop(1, rgba(paleta.acento, 0.35))
        ctx.fillStyle = g
        redondo(ctx, x, y, bw, Math.max(bh, 1), 14 * U)
        ctx.fill()
        // El valor encima de la barra y su etiqueta debajo, en el eje: así la línea del límite no las tapa.
        ctx.globalAlpha = v
        ctx.fillStyle = paleta.texto
        ctx.font = `800 ${letra}px Inter`
        ctx.fillText(String(val).replace('.', ','), x + bw / 2, y - 14 * U)
        if (e.etiquetas?.[i]) {
          ctx.fillStyle = paleta.tenue
          ctx.font = `600 ${letra * 0.85}px Inter`
          ctx.fillText(String(e.etiquetas[i]), x + bw / 2, base + letra * 1.3)
        }
        ctx.globalAlpha = 1
      })
      if (Number(e.limite)) {
        const ly = base - (gh * 0.86 * Number(e.limite)) / max
        ctx.strokeStyle = paleta.alerta
        ctx.setLineDash([16 * U, 12 * U])
        ctx.lineWidth = 4 * U
        ctx.beginPath()
        ctx.moveTo(gx, ly)
        ctx.lineTo(gx + gw * salida(t / 0.8), ly)
        ctx.stroke()
        ctx.setLineDash([])
        if (e.nota) {
          ctx.fillStyle = paleta.alerta
          ctx.font = `800 ${30 * U}px Inter`
          ctx.textAlign = 'left'
          ctx.fillText(String(e.nota), gx, ly - 16 * U)
        }
      }
      ctx.restore()
    },

    /** Una imagen generada (una escena, una metáfora), en su tarjeta bajo el título. */
    imagen(e, t) {
      titulo(e, t)
      const img = e.archivo ? material.listo(e.archivo) : null
      const v = salida(t / ENTRADA)
      const caja = { x: C.x, y: C.y + (1 - v) * 60 * U, w: C.w, h: C.h }
      vidrio(caja.x, caja.y, caja.w, caja.h, 36 * U, { alfa: v })
      if (!img) return
      ctx.save()
      ctx.globalAlpha = v
      redondo(ctx, caja.x, caja.y, caja.w, caja.h, 36 * U)
      ctx.clip()
      cubrir(img, caja.x, caja.y, caja.w, caja.h, 1 + 0.05 * t01(t / e.dura))
      ctx.restore()
    },

    /**
     * Un clip generado: la presentadora que habla o una escena de los personajes. A pantalla completa; con `imagen`
     * (una captura), partido: la app arriba y el clip abajo, como en los reels de referencia.
     */
    clip(e, t) {
      const ruta = rutaDe(e, t)
      const img = ruta ? material.listo(ruta) : null
      if (e.imagen) {
        // En vertical la app manda: ocupa más de media pantalla, casi de borde a borde, para que se lea en un celular.
        const mitad = vertical ? H * 0.55 : W * 0.5
        if (img) {
          ctx.save()
          ctx.beginPath()
          if (vertical) ctx.rect(0, mitad, W, H - mitad)
          else ctx.rect(mitad, 0, W - mitad, H)
          ctx.clip()
          if (vertical) cubrir(img, 0, mitad, W, H - mitad, 1.02, 0.5, 0.3)
          else cubrir(img, mitad, 0, W - mitad, H, 1.02)
          ctx.restore()
        }
        const caja = vertical ? { x: 40 * U, y: H * 0.185, w: W - 80 * U, h: H * 0.35 } : { x: W * 0.04, y: H * 0.2, w: W * 0.42, h: H * 0.62 }
        titulo(e, t, { y: vertical ? H * 0.135 : H * 0.12, tope: 64 })
        maqueta({ ...e, marco: 'pc' }, t, caja, e.imagen)
        return
      }
      // Como en una película: cada corte entra con un golpe de zoom que se asienta, y la cámara se acerca despacio
      // mientras se habla. El primero no golpea: es la portada.
      const golpe = e.desde > 0 ? 1 - salida(t / 0.38) : 0
      if (img) cubrir(img, 0, 0, W, H, 1 + 0.075 * golpe + 0.035 * t01(t / Math.max(e.dura, 1)), 0.5, 0.35)
      if (e.dato) {
        const w = Math.min(ANCHO, 880 * U)
        const llega = atras((t - 0.45) / 0.42)
        if (t > 0.45) dato(e.dato, (W - w) / 2, (vertical ? H * 0.125 : H * 0.07) + (1 - Math.min(1, llega)) * -70 * U, w, t01((t - 0.45) / 0.2), e.logo ? material.listo(e.logo) : null)
      }
      if (e.aviso) {
        // El aviso del teléfono cae arriba, sobre la escena (el sketch: «Nueva venta» mientras hablan).
        const w = Math.min(ANCHO, 880 * U)
        const llega = salida((t - 0.45) / ENTRADA)
        if (llega > 0) aviso(e.aviso, (W - w) / 2, (vertical ? H * 0.125 : H * 0.07) + (1 - llega) * -70 * U, w, llega)
      }
      if (e.titulo) {
        // Sobre el clip, el título va con una sombra que lo separa de la imagen.
        const g = ctx.createLinearGradient(0, 0, 0, H * 0.3)
        g.addColorStop(0, 'rgba(0,0,0,0.55)')
        g.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, W, H * 0.3)
        titulo(e, t)
      }
    },

    /**
     * El cierre: el logo que brilla, la marca, la oferta en su píldora, el código si hay, la web y lo que tiene que
     * hacer quien mira. Todo entra escalonado y en una columna.
     */
    cierre(e, t) {
      const s = (vertical ? 240 : 200) * U
      const cy = vertical ? H * 0.32 : H * 0.3
      const v = atras(t / 0.5)
      if (e.guarda) {
        const g = salida((t - 0.6) / ENTRADA)
        ctx.save()
        ctx.globalAlpha = g
        const texto = 'Guarda este video'
        ctx.font = `800 ${34 * U}px Inter`
        const w = ctx.measureText(texto).width + 80 * U
        redondo(ctx, (W - w) / 2, cy - s * 0.95 - 76 * U, w, 66 * U, 33 * U)
        ctx.strokeStyle = rgba(paleta.acento, 0.8)
        ctx.lineWidth = 2 * U
        ctx.stroke()
        ctx.fillStyle = paleta.texto
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(texto, W / 2, cy - s * 0.95 - 43 * U)
        ctx.restore()
      }
      // El halo y el logo, que entra con un rebote.
      ctx.save()
      const halo = ctx.createRadialGradient(W / 2, cy, 0, W / 2, cy, s * 1.3)
      halo.addColorStop(0, rgba(paleta.acento, 0.35 * t01(t / 0.4)))
      halo.addColorStop(1, rgba(paleta.acento, 0))
      ctx.fillStyle = halo
      ctx.fillRect(W / 2 - s * 1.4, cy - s * 1.4, s * 2.8, s * 2.8)
      ctx.translate(W / 2, cy)
      ctx.scale(mezclar(0.6, 1, v), mezclar(0.6, 1, v))
      ctx.globalAlpha = t01(t / 0.2)
      icono(-s / 2, -s / 2, s)
      ctx.restore()

      ctx.save()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      let y = cy + s * 0.5 + 110 * U
      ctx.globalAlpha = salida((t - 0.25) / ENTRADA)
      ctx.fillStyle = paleta.acento
      ctx.font = `900 ${caber(ctx, plan.marca || '', ANCHO, 108 * U, 900)}px Inter`
      ctx.fillText(plan.marca || '', W / 2, y)
      y += 46 * U
      if (e.titulo) {
        // El lema, en dos líneas: lo que hace la app dicho en corto («Arma tu tienda|una vez»).
        ctx.restore()
        y = titulo({ ...e, tituloSigue: false }, t - 0.35, { y: y + 40 * U, tope: 58 }) + 4 * U
        ctx.save()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'alphabetic'
      }
      if (e.oferta) {
        ctx.globalAlpha = salida((t - 0.5) / ENTRADA)
        ctx.font = `800 ${caber(ctx, String(e.oferta), ANCHO * 0.86, 40 * U, 800)}px Inter`
        const ow = ctx.measureText(String(e.oferta)).width + 80 * U
        redondo(ctx, (W - ow) / 2, y, ow, 84 * U, 42 * U)
        ctx.fillStyle = paleta.acento
        ctx.shadowColor = rgba(paleta.acento, 0.5)
        ctx.shadowBlur = 30 * U
        ctx.fill()
        ctx.shadowColor = 'transparent'
        ctx.fillStyle = paleta.fondo
        ctx.textBaseline = 'middle'
        ctx.fillText(String(e.oferta), W / 2, y + 44 * U)
        ctx.textBaseline = 'alphabetic'
        y += 84 * U + 30 * U
      }
      if (e.codigo) {
        // El código de descuento, en letra de máquina dentro de un cupón punteado.
        ctx.globalAlpha = salida((t - 0.62) / ENTRADA)
        const texto = `CÓDIGO  ${String(e.codigo).toUpperCase()}`
        ctx.font = `400 ${34 * U}px Mono`
        const cw = ctx.measureText(texto).width + 64 * U
        redondo(ctx, (W - cw) / 2, y, cw, 66 * U, 14 * U)
        ctx.setLineDash([10 * U, 8 * U])
        ctx.strokeStyle = paleta.acento
        ctx.lineWidth = 3 * U
        ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = paleta.texto
        ctx.textBaseline = 'middle'
        ctx.fillText(texto, W / 2, y + 34 * U)
        ctx.textBaseline = 'alphabetic'
        y += 66 * U + 30 * U
      }
      y += 34 * U
      if (plan.web) {
        ctx.globalAlpha = salida((t - 0.7) / ENTRADA)
        ctx.fillStyle = paleta.tenue
        ctx.font = `400 ${30 * U}px Mono`
        ctx.fillText(plan.web, W / 2, y)
        y += 76 * U
      }
      if (e.cta) {
        ctx.globalAlpha = salida((t - 0.85) / ENTRADA)
        ctx.fillStyle = paleta.texto
        ctx.font = `800 ${caber(ctx, String(e.cta), ANCHO, 56 * U, 800)}px Inter`
        ctx.fillText(String(e.cta), W / 2, y)
      }
      ctx.restore()
    }
  }

  /**
   * El gancho del sketch, en grande arriba durante los primeros segundos: en TikTok el primer segundo decide si se mira,
   * y quien llega con el sonido apagado lo lee antes de que hablen. Sin la píldora del capítulo: a quien no conoce la
   * serie le dice que se perdió algo.
   */
  function ganchoArriba(t) {
    if (plan.tipo !== 'sketch' || !plan.portada || t >= GANCHO_ARRIBA) return
    const alfa = 1 - t01((t - (GANCHO_ARRIBA - 0.3)) / 0.3)
    const lineas = partirEnDos(plan.portada).split('|').map((l) => l.replace(/\*/g, '').trim().toUpperCase()).filter(Boolean)
    const tope = (vertical ? 112 : 92) * U
    let px = tope
    for (const l of lineas) px = Math.min(px, caber(ctx, l, ANCHO, tope, 900))
    ctx.save()
    ctx.textAlign = 'center'
    ctx.lineJoin = 'round'
    let y = zona.titulo + px * 0.35
    lineas.forEach((l, k) => {
      const v = atras(t / 0.3)
      ctx.globalAlpha = alfa
      ctx.font = `900 ${px * mezclar(0.9, 1, v)}px Inter`
      ctx.lineWidth = 14 * U
      ctx.strokeStyle = 'rgba(0,0,0,0.85)'
      ctx.strokeText(l, W / 2, y)
      ctx.fillStyle = k === lineas.length - 1 && lineas.length > 1 ? paleta.acento : paleta.texto
      ctx.fillText(l, W / 2, y)
      y += px
    })
    ctx.restore()
  }

  // ── Los subtítulos: palabra por palabra, la clave en el color de acento ────────────────────────────────────────
  function subtitulo(t) {
    let s = null
    for (const x of subtitulos) if (t >= x.s && t < x.e) s = x
    if (!s) return
    const px = (vertical ? 80 : 64) * U
    ctx.save()
    ctx.font = `800 ${px}px Inter`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    const palabras = s.palabras
    const espacio = ctx.measureText(' ').width
    const anchos = palabras.map((p) => ctx.measureText(p.texto).width)
    const total = anchos.reduce((a, b) => a + b, 0) + espacio * (palabras.length - 1)
    const escala = Math.min(1, ANCHO / total)
    const v = salida((t - s.s) / 0.12)
    ctx.translate(W / 2, zona.subtitulo)
    ctx.scale(escala * mezclar(0.92, 1, v), escala * mezclar(0.92, 1, v))
    let x = -total / 2
    palabras.forEach((p, i) => {
      ctx.lineWidth = 11 * U
      ctx.strokeStyle = 'rgba(0,0,0,0.8)'
      ctx.lineJoin = 'round'
      ctx.shadowColor = 'rgba(0,0,0,0.55)'
      ctx.shadowBlur = 24 * U
      ctx.strokeText(p.texto, x, 0)
      ctx.shadowColor = 'transparent'
      ctx.fillStyle = p.acento ? paleta.acento : paleta.texto
      ctx.fillText(p.texto, x, 0)
      x += anchos[i] + espacio
    })
    ctx.restore()
  }

  // ── Un cuadro ──────────────────────────────────────────────────────────────────────────────────────────────────
  function rutaDe(e, t) {
    if (e.cuadros && e.n) {
      const i = Math.min(e.n, Math.max(1, Math.floor(t * plan.fps) + 1))
      return `${e.cuadros}/f${String(i).padStart(4, '0')}.jpg`
    }
    return e.archivo || null
  }

  function cual(t) {
    let i = 0
    while (i + 1 < escenas.length && t >= escenas[i + 1].desde) i++
    return i
  }

  function rutasDe(e, t) {
    return [rutaDe(e, t), e.imagen, e.logo, plan.logo].filter(Boolean)
  }

  function primerPlano(e, local) {
    ;(planos[e.plano] || planos.pantalla)(e, local)
  }

  async function dibujar(t) {
    t = Math.max(0, Math.min(t, duracion - 1e-4))
    const i = cual(t)
    const e = escenas[i]
    const local = t - e.desde
    const antes = escenas[i - 1]
    await material.pedir([...rutasDe(e, local), ...(antes && local < CRUCE ? rutasDe(antes, e.desde - antes.desde) : [])])
    fondo(t)
    // El cruce: lo del plano anterior se desvanece y se encoge un poco mientras entra lo nuevo.
    if (antes && local < CRUCE && !(antes.plano === 'clip' && e.plano === 'clip')) {
      const u = local / CRUCE
      ctx.save()
      ctx.globalAlpha = 1 - u
      ctx.translate(W / 2, H / 2)
      ctx.scale(1 - 0.04 * u, 1 - 0.04 * u)
      ctx.translate(-W / 2, -H / 2)
      primerPlano(antes, e.desde - antes.desde)
      ctx.restore()
    }
    primerPlano(e, local)
    subtitulo(t)
    if (!e.aviso) ganchoArriba(t)
  }

  /** La portada: el gancho del video ya asentado (o el primer plano), sin subtítulo. */
  async function portada() {
    const e = escenas.find((x) => x.plano === 'gancho') || escenas[0]
    await material.pedir(rutasDe(e, Math.min(1.2, e.dura)))
    fondo(0)
    primerPlano({ ...e, tituloSigue: true, aviso: e.plano === 'gancho' ? e.aviso : null }, Math.min(1.2, e.dura))
    if (e.plano !== 'gancho' && plan.portada) {
      // Sin gancho (el sketch): la frase del conflicto en grande sobre su primer cuadro.
      const g = ctx.createLinearGradient(0, 0, 0, H)
      g.addColorStop(0, 'rgba(0,0,0,0.15)')
      g.addColorStop(0.4, 'rgba(0,0,0,0.5)')
      g.addColorStop(1, 'rgba(0,0,0,0.2)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
      planos.gancho({ texto: partirEnDos(plan.portada) }, 1.2)
    }
  }

  /** «Una frase de varias palabras» en dos líneas parecidas, con la barra que separa las del gancho. */
  function partirEnDos(texto) {
    if (String(texto).includes('|')) return texto
    const p = String(texto).split(/\s+/)
    let mejor = 1
    for (let i = 1; i < p.length; i++) {
      const dif = (k) => Math.abs(p.slice(0, k).join(' ').length - p.slice(k).join(' ').length)
      if (dif(i) < dif(mejor)) mejor = i
    }
    return `${p.slice(0, mejor).join(' ')}|${p.slice(mejor).join(' ')}`
  }

  return { duracion, dibujar, portada }
}
