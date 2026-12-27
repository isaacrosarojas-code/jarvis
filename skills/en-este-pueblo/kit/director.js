// El director: de revision/plan.json (las tomas con su segundo) a cada cuadro. Decide solo lo que el guion no dice: dónde
// se para cada quien, el encuadre que cabe en el formato, el vaivén de la cámara en mano, quién mueve la boca y cuándo, y
// los sonidos. Mismo plan, mismo video.
(function (root) {
  const THREE = root.THREE, K = root.K
  const { C } = root.TALLER, { ELENCO, vecino, Muneco } = root.GENTE, COSAS = root.COSAS
  const CICLO = ['medio', 'cerca', 'abierto', 'bajo', 'medio', 'lado', 'cerca', 'giro']

  function crear(lienzo, plan) {
    const W = plan.ancho, H = plan.alto, vertical = H > W
    const gl = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
    gl.setPixelRatio(1); gl.setSize(W, H, false); gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap
    gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.06; gl.outputColorSpace = THREE.SRGBColorSpace
    const escena = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, W / H, 0.1, 900)
    const mundo = root.MUNDO.crear(escena, plan), avisos = []
    mundo.lugares.aire = { o: [0, 0, 0], corro: mundo.lugares.plaza.corro, hondo: 9 }
    const teatro = new THREE.Group(); escena.add(teatro)

    const V = (a, b, c) => new THREE.Vector3(a, b, c)
    // ---- la gente y las cosas se hacen una vez y se reparten entre las tomas
    const gente = new Map(), muchos = [], piezas = new Map()
    const persona = (id) => {
      if (!gente.has(id)) {
        const suyo = (plan.elenco || {})[id] || {}, base = ELENCO[suyo.como || id] || (ELENCO[id] ? {} : vecino(id))
        const e = Muneco(Object.assign({}, base, suyo, suyo.extra ? { extra: suyo.extra } : {})); e.id = id; e.raiz.visible = false; teatro.add(e.raiz); gente.set(id, e)
      }
      return gente.get(id)
    }
    const delMonton = (i) => { while (muchos.length <= i) { const e = Muneco(vecino((plan.semilla || 'p') + muchos.length)); e.raiz.visible = false; teatro.add(e.raiz); muchos.push(e) } return muchos[i] }
    function cosa(c, k) {
      const clave = `${c.cosa}|${c.dice || ''}|${c.color || ''}|${c.de || ''}|${c.abre || ''}|${c.cerrada || ''}|${k}`
      if (!piezas.has(clave)) {
        const f = COSAS[c.cosa] || (root.PIEZAS || {})[c.cosa]
        if (!f) { avisos.push(`no hay cosa «${c.cosa}»`); piezas.set(clave, null) }
        else { const o = f.hacer(c, { THREE, K, C, Obra: root.TALLER.Obra, letrero: root.TALLER.letrero }), g = new THREE.Group(); g.add(o); g.visible = false; teatro.add(g); piezas.set(clave, { g, o, f }) }
      }
      return piezas.get(clave)
    }

    // ---- cada toma, con sus sitios ya resueltos
    const tomas = plan.tomas.map((T, i) => {
      const L = mundo.lugares[T.lugar] || mundo.lugares.plaza, r = K.rng('toma' + i + (plan.semilla || ''))
      const n = (T.quienes || []).length, paso = n > 3 ? 0.84 : 0.94
      const quienes = (T.quienes || []).map((q, k) => {
        const e = persona(q.quien)
        let x = (k - (n - 1) / 2) * paso, z = n > 2 && k % 2 ? -0.45 : 0
        if (q.en) [x, z] = q.en
        else if (q.lado) x = { izquierda: -0.62, derecha: 0.62, centro: 0, fondo: 0.35 }[q.lado] ?? x, z = q.lado === 'fondo' ? -2.6 : z
        let y = 0, gira = n > 1 && !q.mira ? -Math.sign(x) * (Math.abs(x) > 0.05 ? 0.62 : 0) : 0
        // Los que trabajan o duermen van a su mueble, si el lugar lo tiene.
        if (L.silla && q.hace === 'trabaja' && !q.en) [x, y, z] = [L.silla[0], 0, L.silla[2]], gira = 0
        if (L.cama && q.hace === 'duerme' && !q.en) [x, y, z] = [L.cama[0], 0, L.cama[2]], gira = 0
        // De espaldas, mirando el lugar: para eso está la vista de cada sitio.
        if (T.camara === 'detras' && !q.mira) gira = Math.PI
        if (q.mira === 'camara') gira = 0; else if (q.mira === 'fondo') gira = Math.PI; else if (q.mira === 'izquierda') gira = -1.25; else if (q.mira === 'derecha') gira = 1.25
        return { e, q, x, y, z, gira, fase: K.hash(k, i) * 5 }
      })
      const todos = T.todos ? Array.from({ length: Math.min(28, T.todos.n || 12) }, (_, k) => { const [x, z] = L.corro(k, Math.min(28, T.todos.n || 12), r); return { k, x, z, fase: r() * 6, gira: Math.atan2((quienes[0]?.x || 0) - x, (quienes[0]?.z || 0) + 0.2 - z) } }) : []
      const usadas = {}
      const cosas = (T.cosas || []).map((c, k) => {
        usadas[c.cosa] = (usadas[c.cosa] || 0) + 1
        const p = cosa(c, usadas[c.cosa]); if (!p) return null
        let [x, z] = c.en || [], y = 0
        const mide = p.ancho ?? (p.ancho = new THREE.Box3().setFromObject(p.o).getSize(V()).x)
        // Un cartel ancho va detrás y algo arriba, que se lea por encima del hombro; lo demás, al lado.
        if (!c.en && n && mide > 1.35 && !p.f.suelta && !p.f.paso) { x = (k % 2 ? -1 : 1) * 0.3; z = -1.5; y = p.f.alto ? 0 : 0.85 }
        else if (!c.en) { const s = k % 2 ? -1 : 1; x = p.f.suelta ? 0 : n ? s * (0.5 + mide / 2 + 0.42 * (n - 1) + Math.floor(k / 2) * 0.7) : (k - ((T.cosas.length - 1) / 2)) * 1.15; z = p.f.suelta ? 0 : n ? -0.35 : 0 }
        if (c.sobre === 'mesa' && L.mesa) [x, y, z] = L.mesa
        return { c, p, x, y, z }
      }).filter(Boolean)
      const lleva = quienes.map((s, k) => { if (!s.q.lleva) return null; const c = typeof s.q.lleva === 'string' ? { cosa: s.q.lleva } : s.q.lleva; const p = cosa(c, 'mano' + k); return p && { p, c } })
      const tt = T.todos && T.todos.lleva ? todos.map((_, k) => cosa({ cosa: T.todos.lleva }, 'monton' + k)) : []
      return Object.assign({}, T, { i, L, quienes, todos, cosas, lleva, tt, camara: T.camara || (T.todos && !n ? 'abierto' : CICLO[i % CICLO.length]), semilla: K.hash(i, 3) })
    })
    const tomaDe = (t) => { let k = 0; for (let i = 0; i < tomas.length; i++) if (tomas[i].t <= t + 1e-4) k = i; return tomas[k] }

    // ---- la cámara: cada encuadre dice cuánto mundo entra; la distancia sale del formato
        function distancia(ancho, alto, fov) { const v = Math.tan((fov * Math.PI) / 360); return Math.max(alto / 2 / v, ancho / 2 / (v * (W / H))) }
    function encuadre(T, t) {
      const u = K.clamp((t - T.t) / T.dura), seg = t - T.t, [ox, oy, oz] = T.L.o, dentro = T.L.dentro
      const q = T.quienes, foco = q.find((s) => s.q.foco) || (T.habla && q.find((s) => s.e.id === T.habla)) || q[0]
      let xs = q.length ? q : T.cosas.length ? T.cosas : [{ x: 0, z: 0 }]
      const solo = foco && (['cerca', 'zoom', 'detras'].includes(T.camara) || (T.camara === 'bajo' && !T.cosas.length))
      if (solo) xs = [foco]
      // Las cosas que acompañan entran en el encuadre; los carteles de atrás ya caben solos.
      else if (q.length) xs = q.concat(T.cosas.filter((c) => !c.p.f.suelta && c.z > -1.2 && Math.abs(c.x) < 2.4))
      const minx = Math.min(...xs.map((s) => s.x)), maxx = Math.max(...xs.map((s) => s.x))
      let cx = (minx + maxx) / 2, cz = xs.reduce((a, s) => a + s.z, 0) / xs.length
      const mov = foco ? camino(foco, T, seg) : [0, 0]
      if (foco && mov) { cx += solo || q.length === 1 ? mov[0] : 0; cz += solo || q.length === 1 ? mov[1] : 0 }
      const tam = foco ? foco.e.alto : 1.75, base = (foco && foco.y) || 0
      const alturaCosa = Math.max(0, ...T.cosas.filter((c) => !c.p.f.suelta).map((c) => c.p.f.alto || 1.1))
      let ancho = maxx - minx + 1.32, alto = Math.max(tam, q.length ? 0 : alturaCosa) + 0.7, mira = base + tam * 0.5, fov = 36, az = (T.semilla - 0.5) * 0.5, el = 0.1, d, giro = 0
      const acostado = foco && ['duerme', 'cae'].includes(foco.q.hace)
      switch (T.camara) {
        case 'cerca': ancho = 1.32; alto = 1.5; mira = base + tam * 0.79; fov = 30; el = 0.03; break
        case 'zoom': { const z = K.ease.outExpo(K.clamp(seg / 0.32)); ancho = K.lerp(3.3, 1.22, z); alto = K.lerp(3.4, 1.35, z); mira = base + K.lerp(tam * 0.55, tam * 0.77, z); fov = 34; el = 0.03; break }
        case 'medio': alto = Math.max(1.75, alto - 0.4); mira = base + tam * 0.62; if (T.cosas.some((c) => c.z <= -1.2)) ancho = Math.max(ancho, 1.95), mira += 0.25; break
        case 'abierto': ancho = Math.max(3.3, ancho + 1.1); alto = Math.max(4.4, alto + 1.2); mira = base + 1.0; el = 0.16; fov = 42; break
        case 'bajo': ancho = Math.max(1.8, ancho + 0.3); alto = 2.5; mira = base + tam * 0.72; fov = 46; el = -0.2; break
        case 'lado': az = (T.semilla > 0.5 ? 1 : -1) * 1.0; ancho += 0.3; mira = base + tam * 0.55; break
        case 'detras': az = 0.2 * (T.semilla > 0.5 ? 1 : -1); ancho = 2.7; alto = 3.2; mira = base + tam * 0.8; el = T.lugar === 'cerro' ? 0.3 : 0.14; fov = 50; break
        case 'cenital': ancho = Math.max(3.1, ancho + 1.4); alto = 4.4; el = 1.08; mira = 0.9; giro = (u - 0.5) * 0.5; break
        case 'giro': az = K.lerp(-0.75, 0.75, u) * (T.semilla > 0.5 ? 1 : -1); alto = Math.max(2.1, alto); mira = base + tam * 0.56; break
        // Baja por el hueco de la calle, no por encima de los techos, y arranca rápido: algo se mueve desde el primer cuadro.
        case 'dron': { const z = K.ease.out(K.clamp((seg + 0.12) / Math.min(2.3, T.dura * 0.95))); ancho = K.lerp(24, Math.max(4.2, ancho + 1.4), z); alto = K.lerp(30, 4.7, z); el = K.lerp(0.82, 0.13, z); mira = K.lerp(0.5, base + 1.05, z); az = 0.05 + 0.7 * Math.pow(1 - z, 2); fov = 44; break }
        case 'aire': ancho = 30; alto = 44; el = K.lerp(0.62, 0.5, u); az = K.lerp(-0.35, 0.25, u); mira = 1; fov = 42; cz = -3; break
      }
      if (T.todos && !['cerca', 'zoom', 'detras', 'bajo', 'dron', 'aire', 'cenital'].includes(T.camara)) { ancho = Math.max(ancho, T.camara === 'medio' ? 3.2 : 4.2); alto = Math.max(alto, 4.2); el = Math.max(el, 0.2); cz -= 0.8 }
      if (acostado && !['cenital', 'aire', 'dron'].includes(T.camara)) { ancho = Math.max(2.5, ancho); alto = Math.max(2.6, alto); mira = base + 0.75; el = 0.5; az = dentro ? 0.55 : 0.8 }
      if (foco && foco.q.hace === 'trabaja' && T.L.silla) { az = 0.5; mira += 0.28; el = Math.max(el, 0.12); if (['medio', 'lado', 'giro'].includes(T.camara)) ancho = Math.max(ancho, 2.2), alto = Math.max(alto, 2.3) }
      if (dentro) { ancho = Math.min(ancho, 4.4); alto = Math.min(alto, 4.2); el = Math.min(el, 0.42) }
      // Lo que se ve va algo arriba del centro: abajo van los subtítulos y lo que tapa la red.
      d = distancia(ancho, alto, fov) * (T.camara === 'dron' ? 1 : 1 - 0.055 * K.ease.linear(u) * (T.camara === 'aire' ? 0 : 1))
      if (vertical) mira -= alto * 0.075
      let vista = dentro && Math.abs(Math.sin(az)) > 0.5 && T.L.tope ? 0.42 * Math.sign(az) : az
      // Entre casas o puestos, la cámara gira solo hasta donde hay sitio: nunca se mete en una pared.
      if (T.L.lado && !['dron', 'aire', 'cenital'].includes(T.camara)) { const k = K.clamp((T.L.lado - Math.abs(cx)) / (Math.cos(el) * d), 0.05, 1); vista = K.clamp(vista, -Math.asin(k), Math.asin(k)) }
      let px = cx + Math.sin(vista) * Math.cos(el) * d, py = mira + Math.sin(el) * d, pz = cz + Math.cos(vista) * Math.cos(el) * d
      if (dentro) { const [tx] = T.L.tope || [9]; px = K.clamp(px, -tx, tx); py = K.clamp(py, 0.35, 3.3) }
      else py = Math.max(py, 0.28)
      // La mano que tiembla apenas: sin esto parece un videojuego quieto.
      const a = T.camara === 'cerca' || T.camara === 'medio' ? 0.012 : 0.02, s = T.semilla * 40
      px += a * Math.sin(t * 1.9 + s); py += a * Math.sin(t * 2.6 + s * 2)
      if (T.tiembla) { const k = 0.075 * Math.exp(-seg * 2.2); px += k * Math.sin(t * 71); py += k * Math.sin(t * 83) }
      cam.fov = fov; cam.near = dentro ? 0.08 : 0.2; cam.updateProjectionMatrix()
      cam.position.set(ox + px, oy + py, oz + pz); cam.up.set(0, 1, 0); cam.lookAt(ox + cx, oy + mira, oz + cz); if (giro) cam.rotateZ(giro)
      return { d, foco: [ox + cx, oy + 0.6, oz + cz], ancho: Math.max(ancho, T.todos ? 9 : 0) * (T.camara === 'aire' || T.camara === 'dron' ? 1.6 : 1.5) }
    }

    /** Por dónde va quien camina o corre durante la toma: hacia la cámara, o de lado con `hacia`. */
    function camino(s, T, seg) {
      const v = s.q.hace === 'corre' ? 3.4 : s.q.hace === 'camina' || s.q.entra || s.q.sale ? 1.35 : 0
      if (!v) return [0, 0]
      if (s.q.entra) { const k = K.clamp(seg / 0.9), lado = s.x < 0 ? -1 : 1; return [lado * 2.6 * (1 - K.ease.out(k)), 0] }
      if (s.q.sale) return [(s.x < 0 ? -1 : 1) * v * 1.6 * Math.max(0, seg - 0.2), 0]
      const m = T.L.dentro ? 0.5 : 1, a = v * m * (seg - T.dura / 2)
      return s.q.hacia === 'izquierda' ? [-a, 0] : s.q.hacia === 'derecha' ? [a, 0] : s.q.hacia === 'fondo' ? [0, -a] : [0, a]
    }
    const rumbo = (s) => (s.q.hacia === 'izquierda' ? -Math.PI / 2 : s.q.hacia === 'derecha' ? Math.PI / 2 : s.q.hacia === 'fondo' ? Math.PI : 0)

    // ---- quién habla en cada momento, y cómo mueve la boca
    const bocas = ['a', 'e', 'o', 'e', 'a', 'o', 'e']
    function bocaDe(id, t) {
      for (const v of plan.voces || []) if (v.quien === id && t >= v.s - 0.02 && t <= v.e + 0.02) {
        const w = (plan.palabras || []).find((p) => t >= p.s && t < p.e); if (!w) return ''
        const k = Math.floor((t - w.s) / 0.095); return (t - w.s) % 0.19 < 0.15 ? bocas[(k + w.w.length) % 7] : ''
      }
      return ''
    }

    function cuadro(t) {
      const T = tomaDe(t), seg = t - T.t, [ox, oy, oz] = T.L.o
      for (const e of gente.values()) e.raiz.visible = false
      for (const e of muchos) e.raiz.visible = false
      for (const p of piezas.values()) if (p) p.g.visible = false
      teatro.position.set(ox, oy, oz)
      const enMano = (p, e, tipo) => {
        p.g.visible = true
        e.raiz.updateWorldMatrix(true, true)
        const inv = teatro.matrixWorld.clone().invert()
        if (tipo === 'dos') {
          const a = e.manos[0].getWorldPosition(V()), b = e.manos[1].getWorldPosition(V()), qv = new THREE.Quaternion(); a.add(b).multiplyScalar(0.5).applyMatrix4(inv); e.torso.getWorldQuaternion(qv)
          p.g.position.copy(a); p.g.quaternion.copy(qv); p.g.position.y -= 0.1; p.g.translateZ(0.13)
        } else {
          const a = e.manos[1].getWorldPosition(V()).applyMatrix4(inv), qv = new THREE.Quaternion(); e.raiz.getWorldQuaternion(qv)
          p.g.position.copy(a); p.g.quaternion.copy(qv); if (p.f.cuelga) p.g.position.y -= 0.5; else p.g.position.y -= 0.06; p.g.translateZ(0.1)
        }
        p.g.scale.setScalar(e.tam * (p.f.chico || 1)); if (p.o.userData.anima) p.o.userData.anima(seg)
      }
      T.quienes.forEach((s, k) => {
        const e = s.e, q = s.q, [mx, mz] = camino(s, T, seg)
        let hace = q.hace || (T.habla === e.id ? 'habla' : 'parado')
        if (q.entra && seg < 0.9) hace = 'camina'; if (q.sale && seg > 0.2) hace = 'camina'
        e.raiz.visible = true; e.raiz.position.set(s.x + mx, s.y, s.z + mz)
        let g = hace === 'camina' || hace === 'corre' ? (q.entra ? (s.x < 0 ? 1 : -1) * Math.PI / 2 : q.sale ? (s.x < 0 ? -1 : 1) * Math.PI / 2 : rumbo(s)) : s.gira
        e.raiz.rotation.y = g
        const boca = bocaDe(e.id, t), mano = T.lleva[k]
        const gesto = q.cara || (T.camara === 'zoom' && !q.hace ? 'sorpresa' : undefined)
        e.pose(hace, seg + s.fase * (['cae', 'duerme'].includes(hace) ? 0 : 1), { cara: gesto, boca: e.id === 'yo' && !T.hablaYo ? '' : boca, lleva: mano ? mano.p.f.lleva || 'dos' : null, asiento: T.L.silla && hace === 'trabaja' ? 0.78 : 0, cama: T.L.cama && hace === 'duerme' ? 0.42 : 0, mira: q.reojo ? (q.reojo === 'izquierda' ? -1 : 1) : 0 })
        if (mano) enMano(mano.p, e, mano.p.f.lleva || 'dos')
      })
      T.todos.forEach((s, k) => {
        const e = delMonton(k), D = T.todos_ = T.todos_ || plan.tomas[T.i].todos, hace = D.hace || 'parado'
        e.raiz.visible = true
        const v = hace === 'corre' ? 2.6 : hace === 'camina' ? 1.1 : 0
        const lado = k % 2 ? 1 : -1, d = v * (seg - T.dura / 2)
        e.raiz.position.set(s.x + (v ? lado * d : 0), 0, s.z)
        e.raiz.rotation.y = v ? (lado * Math.PI) / 2 : D.mira === 'camara' ? 0 : D.mira === 'fondo' ? Math.PI : s.gira
        e.pose(hace, seg + (D.juntos ? 0 : s.fase), { cara: D.cara, lleva: T.tt[k] ? T.tt[k].f.lleva || 'dos' : null })
        if (T.tt[k]) enMano(T.tt[k], e, T.tt[k].f.lleva || 'dos')
      })
      T.cosas.forEach(({ c, p, x, y, z }, k) => {
        const tt = Math.max(0, seg - (c.ya ? -9 : 0.06 + k * 0.1)), e = c.ya ? 1 : K.clamp(K.spring(tt, 2.6, 0.5), 0, 1.4)
        p.g.visible = e > 0.01; p.g.position.set(x, y + (p.f.flota ? 1.95 + 0.07 * Math.sin(t * 2.4) : 0), z)
        p.g.rotation.set(0, (c.gira || 0) + (p.f.gira ? t * p.f.gira : p.f.paso ? 0.5 * -Math.sign(x || 1) : 0), 0); p.g.scale.setScalar(e * (c.tam || (c.sobre === 'mesa' && c.cosa === 'laptop' ? 0.74 : 1)))
        if (p.f.paso) p.g.position.y += Math.abs(Math.sin(t * 6)) * 0.04
        if (p.o.userData.anima) p.o.userData.anima(tt)
      })
      const v = encuadre(T, t)
      mundo.poner(T.lugar in mundo.lugares ? T.lugar : 'plaza', T.hora || 'dia', v.foco, v.ancho, t, v.d)
      gl.render(escena, cam)
      return T
    }

    // ---- lo que se escribe encima: los subtítulos palabra por palabra y el gancho del arranque
    const capa = document.createElement('canvas'); capa.width = W; capa.height = H
    const x = capa.getContext('2d'), u = Math.min(W, H) / 1080
    const frases = []
    for (const p of plan.palabras || []) {
      const f = frases[frases.length - 1], largo = f ? f.reduce((a, b) => a + b.w.length + 1, 0) : 0
      if (!f || f.length >= 3 || largo + p.w.length > 17 || p.s - f[f.length - 1].e > 0.3 || /[.!?…:;]$/.test(f[f.length - 1].w) || (/,$/.test(f[f.length - 1].w) && f.length > 1)) frases.push([p]); else f.push(p)
    }
    function letras(txt, cx, cy, px, color, borde = 0.2) {
      x.font = `400 ${px}px "Lilita One"`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'
      x.strokeStyle = '#1c1626'; x.lineWidth = px * borde; x.strokeText(txt, cx, cy + px * 0.045); x.fillStyle = color; x.fillText(txt, cx, cy)
    }
    function escribir(t, T) {
      x.clearRect(0, 0, W, H)
      const f = frases.find((g, i) => t >= g[0].s - 0.03 && t < (frases[i + 1] ? Math.min(frases[i + 1][0].s - 0.03, g[g.length - 1].e + 0.6) : g[g.length - 1].e + 0.5))
      if (f) {
        const yo = !(plan.voces || []).some((v) => v.quien !== 'yo' && f[0].s >= v.s - 0.05 && f[0].s <= v.e + 0.05)
        let px = 94 * u; const limpio = f.map((p) => p.w.replace(/[.,;:…]+$/g, ''))
        x.font = `400 ${px}px "Lilita One"`; let w = x.measureText(limpio.join(' ')).width; const tope = W * (vertical ? 0.84 : 0.6)
        if (w > tope) { px *= tope / w; x.font = `400 ${px}px "Lilita One"`; w = x.measureText(limpio.join(' ')).width }
        const entra = K.clamp((t - f[0].s + 0.03) / 0.1), e = 0.86 + 0.14 * K.ease.outBack(entra), cy = H * (vertical ? 0.685 : 0.86)
        x.save(); x.translate(W / 2, cy); x.scale(e, e); x.translate(-W / 2, -cy)
        let cx = W / 2 - w / 2; const hueco = x.measureText(' ').width
        limpio.forEach((s, i) => { const a = x.measureText(s).width, ya = t >= f[i].s - 0.03 && (i === f.length - 1 || t < f[i + 1].s - 0.03); letras(s, cx + a / 2, cy, px, ya ? '#ffd93b' : yo ? '#ffffff' : '#a8ecff'); cx += a + hueco })
        x.restore()
      }
      const G = plan.gancho
      if (G && t < G.hasta) {
        const sale = 1 - K.clamp((t - G.hasta + 0.18) / 0.18), ls = G.texto.split('|')
        ls.forEach((l, i) => { let px = 124 * u; x.font = `400 ${px}px "Lilita One"`; const w = x.measureText(l).width, tope = W * (vertical ? 0.86 : 0.62); if (w > tope) px *= tope / w; x.globalAlpha = sale; letras(l, W / 2, H * (vertical ? 0.17 : 0.15) + i * 132 * u, px, i === ls.length - 1 && ls.length > 1 ? '#ffd93b' : '#ffffff', 0.22); x.globalAlpha = 1 })
      }
      if (T.rotulo) { const seg = t - T.t, e = K.ease.outBack(K.clamp(seg / 0.22)); x.save(); x.translate(W / 2, H * 0.2); x.scale(e, e); x.rotate(-0.035); letras(T.rotulo, 0, 0, Math.min(150 * u, (W * 0.84 * 150 * u) / (x.font = `400 ${150 * u}px "Lilita One"`, x.measureText(T.rotulo).width)), '#ffffff', 0.22); x.restore() }
    }
    /**
     * La portada: la toma `t` con su título arriba y la cara abajo, sin taparse. En vertical, todo en la franja que se ve en
     * la cuadrícula del perfil (de 300 a 1350 de 1920); en horizontal, el título a la izquierda.
     */
    function portada(t, titulo) {
      cam.setViewOffset(W, H, vertical ? 0 : -W * 0.2, vertical ? -H * 0.15 : 0, W, H)
      cuadro(t)
      cam.clearViewOffset()
      x.clearRect(0, 0, W, H)
      const ls = [], tope = 12
      for (const p of String(titulo).toUpperCase().split(/\s+/)) { const l = ls[ls.length - 1]; if (l && (l + ' ' + p).length <= tope) ls[ls.length - 1] = l + ' ' + p; else ls.push(p) }
      x.font = '400 100px "Lilita One"'
      const ancho = Math.max(...ls.map((l) => x.measureText(l).width)), px = Math.min(((vertical ? W * 0.84 : W * 0.44) / ancho) * 100, ((vertical ? H * 0.2 : H * 0.7) / ls.length) * 0.94), y0 = vertical ? H * 0.16 : H * 0.5 - ((ls.length - 1) * px * 1.02) / 2
      ls.forEach((l, i) => letras(l, vertical ? W / 2 : W * 0.27, y0 + (vertical ? px * 0.5 : 0) + i * px * 1.02, px, i === ls.length - 1 && ls.length > 1 ? '#ffd93b' : '#ffffff', 0.2))
    }
    return { duracion: plan.duracion, cuadro, escribir, portada, capa, avisos, tomas, gl }
  }

  // ------------------------------------------------------------------------------------------------ el sonido
  // La música sale de aquí, de unas pocas notas pulsadas: traviesa, tierna o de misterio. Y cada toma, su efecto.
  const MUSICAS = {
    traviesa: { bpm: 126, bajo: ['C3', 'G2', 'A2', 'F2'], notas: [['E4', 'G4', 'C5', 'G4'], ['D4', 'G4', 'B4', 'G4'], ['C4', 'E4', 'A4', 'E4'], ['A3', 'C4', 'F4', 'A4']] },
    tierna: { bpm: 84, bajo: ['F2', 'C3', 'D3', 'A#2'], notas: [['A3', 'C4', 'F4', 'C4'], ['G3', 'C4', 'E4', 'G4'], ['A3', 'D4', 'F4', 'A4'], ['A#3', 'D4', 'F4', 'D4']], suave: true },
    misterio: { bpm: 74, bajo: ['A2', 'A2', 'F2', 'E2'], notas: [['A4', 'E5', 'C5', 'E5'], ['A4', 'D#5', 'C5', 'D#5'], ['A4', 'F5', 'C5', 'F5'], ['G#4', 'E5', 'B4', 'D5']], suave: true, oscuro: true },
    epica: { bpm: 138, bajo: ['D3', 'A#2', 'F3', 'C3'], notas: [['D4', 'A4', 'F4', 'A4'], ['D4', 'A#4', 'F4', 'A#4'], ['C4', 'A4', 'F4', 'A4'], ['C4', 'G4', 'E4', 'G4']], fuerte: true }
  }
  function musica(k, plan) {
    const tramos = plan.musica && plan.musica.length ? plan.musica : [{ t: 0, como: 'traviesa' }]
    tramos.forEach((m, i) => {
      const M = MUSICAS[m.como]; if (!M) return // «silencio» no suena
      const t1 = tramos[i + 1] ? tramos[i + 1].t : plan.duracion, b = 60 / M.bpm, compas = b * 4
      let n = 0
      for (let t = m.t; t < t1 - 0.12; t += compas, n++) {
        const ns = M.notas[n % 4], bajo = M.bajo[n % 4]
        for (let q = 0; q < (M.suave ? 4 : 8); q++) {
          const tq = t + q * (M.suave ? b : b / 2); if (tq > t1 - 0.1) break
          k.tone(tq, { f: ns[q % 4], type: M.oscuro ? 'sine' : 'triangle', dur: M.suave ? 0.9 : 0.2, gain: (M.suave ? 0.075 : 0.085) * (q % 2 ? 0.75 : 1), a: 0.004, bus: 'music', verb: M.suave ? 0.4 : 0.12, pan: q % 2 ? 0.22 : -0.22 })
        }
        for (let q = 0; q < 4; q++) {
          const tq = t + q * b; if (tq > t1 - 0.1) break
          if (!M.suave && (q % 2 === 0 || M.fuerte)) k.tone(tq, { f: bajo, type: 'triangle', dur: 0.22, gain: 0.15, a: 0.004, bus: 'music' })
          if (!M.suave && q % 2) k.noise(tq, { dur: 0.05, filter: 'bandpass', f: 2100, q: 1.2, gain: 0.07, bus: 'music' })
          if (M.fuerte) k.tone(tq, { f: [[0, 120], [0.1, 48]], dur: 0.16, gain: 0.2, bus: 'music' })
        }
        if (M.suave) k.tone(t, { f: bajo, type: 'sine', dur: compas, gain: M.oscuro ? 0.13 : 0.1, a: 0.3, hold: compas - 0.7, bus: 'music' })
      }
    })
  }
  const SUENA = { celebra: ['success', 0.5], baila: ['pop', 0.5], corre: ['swish', 0.6], cae: ['thud', 0.9], llora: null, enojado: ['stamp', 0.45], asustado: ['error', 0.35], saluda: ['pop', 0.4], tira: ['swish', 0.6] }
  const SUENA_COSA = { monedas: ['coin', 1], billetes: ['paper', 1], moneda: ['coin', 1], celular: ['ding', 0.55], cofre: ['sparkle', 0.8], foco: ['ding', 0.7], cohete: ['riser', 0.9], campana: ['bell', 1], puerta: ['tock', 0.9], sombra: ['impact', 0.7], trofeo: ['success', 0.7], estatua: ['impact', 0.6], libro: ['paper', 0.8], carta: ['paper', 0.8], llave: ['tick', 0.9], fuego: ['whoosh', 0.7], pantalla: ['success', 0.7] }
  function sonar(k, plan) {
    musica(k, plan)
    plan.tomas.forEach((T, i) => {
      const pan = i % 2 ? 0.15 : -0.15
      if (T.camara === 'dron') k.play('whoosh', T.t, { dur: Math.min(1.6, T.dura), gain: 0.55 })
      else if (T.camara === 'zoom') { k.play('whoosh', Math.max(0, T.t - 0.05), { dur: 0.3, gain: 0.7 }); k.play('thud', T.t + 0.1, { gain: 0.55 }) }
      else if (i && T.lugar !== plan.tomas[i - 1].lugar) k.play('swish', Math.max(0, T.t - 0.06), { gain: 0.32, pan })
      if (T.tiembla) k.play('impact', T.t, { gain: 0.8 })
      if (T.rotulo) k.play('stamp', T.t + 0.05, { gain: 0.6 })
      const h = (T.quienes || []).map((q) => q.hace).concat(T.todos ? [T.todos.hace] : []).find((a) => SUENA[a])
      if (h) k.play(SUENA[h][0], T.t + (h === 'cae' ? 0.3 : 0.05), { gain: SUENA[h][1], pan })
      ;(T.cosas || []).forEach((c, n) => { if (c.ya) return; const s = SUENA_COSA[c.cosa]; k.play(s ? s[0] : 'pop', T.t + 0.08 + n * 0.1, { gain: s ? s[1] : 0.6, pan: -pan }) })
      if (T.hora === 'lluvia' && !(i && plan.tomas[i - 1].hora === 'lluvia')) { let f = T.t + T.dura; for (let j = i + 1; j < plan.tomas.length && plan.tomas[j].hora === 'lluvia'; j++) f = plan.tomas[j].t + plan.tomas[j].dura; k.bed('rain', T.t, f, { gain: 1.1 }) }
      for (const s of T.suena || []) k.play(s, T.t + 0.05, { gain: 0.8 })
    })
  }
  root.DIRECTOR = { crear, sonar, MUSICAS: Object.keys(MUSICAS) }
})(window)
