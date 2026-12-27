// El director: de revision/plan.json (las tomas con su segundo) a cada cuadro. Decide solo lo que el guion no dice: dónde
// se para cada quien, el encuadre que cabe en el formato, el vaivén de la cámara en mano, quién mueve la boca y cuándo, y
// los sonidos. Mismo plan, mismo video.
(function (root) {
  const THREE = root.THREE, K = root.K
  const { C } = root.TALLER, { ELENCO, vecino, Muneco } = root.GENTE, COSAS = root.COSAS
  const { camara, ambiente } = root.LUZ
  const PASO = { camina: 1.08, triston: 0.36, corre: 2.95 }, DENTRO = 0.75
  const CICLO = ['medio', 'cerca', 'abierto', 'bajo', 'medio', 'lado', 'cerca', 'giro']

  function crear(lienzo, plan) {
    const W = plan.ancho, H = plan.alto, vertical = H > W
    const gl = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
    gl.setPixelRatio(1); gl.setSize(W, H, false); gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap; gl.outputColorSpace = THREE.SRGBColorSpace
    const escena = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, W / H, 0.1, 900)
    plan.ambiente = ambiente(gl)
    const mundo = root.MUNDO.crear(escena, plan), avisos = [], lente = camara(gl, escena, cam, W, H, { muestras: plan.muestras })
    mundo.lugares.aire = { o: [0, 0, 0], corro: mundo.lugares.plaza.corro, hondo: 9 }
    const teatro = new THREE.Group(); escena.add(teatro)

    const V = (a, b, c) => new THREE.Vector3(a, b, c)
    // ---- dónde está el suelo: se mide una vez por sitio (la alfombra, la vereda, la loma del cerro) y nadie flota ni se hunde
    const rayo = new THREE.Raycaster(), pisos = new Map(), suelos = new Map()
    function suelo(L, x, z) {
      const kx = Math.round(x * 8), kz = Math.round(z * 8), k = L.o.join() + '|' + kx + '|' + kz
      if (!pisos.has(k)) {
        if (!suelos.has(L)) { const de = [], visto = L.grupo && L.grupo.visible; if (L.grupo) L.grupo.visible = true; (L.grupo || escena).updateWorldMatrix(true, true); (L.grupo || escena).traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && o.userData.piso) de.push(o) }); if (L.grupo) L.grupo.visible = visto; suelos.set(L, de) }
        rayo.set(V(L.o[0] + kx / 8, L.o[1] + 0.55, L.o[2] + kz / 8), V(0, -1, 0)); const h = rayo.intersectObjects(suelos.get(L), false)[0], y = h ? h.point.y - L.o[1] : 0
        pisos.set(k, y < -2 ? 0 : y)
      }
      return pisos.get(k)
    }
    // La sombra de los pies: un disco suave en el suelo. Es lo que dice que alguien está parado ahí.
    const manchas = [], tinta = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 6, 64, 64, 63); g.addColorStop(0, 'rgba(20,12,30,.62)'); g.addColorStop(0.45, 'rgba(20,12,30,.4)'); g.addColorStop(1, 'rgba(20,12,30,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c) })()
    const cobija = new THREE.Mesh(root.SERES.bloque(1.12, 0.56, 1.5, 0.2, { lomo: 0.03 }), new THREE.MeshPhysicalMaterial({ color: '#5a8fd6', roughness: 0.8 })); cobija.castShadow = cobija.receiveShadow = true; cobija.visible = false; teatro.add(cobija)
    let puestas = 0
    function pisa(x, y, z, ancho, giro, alza) {
      while (manchas.length <= puestas) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tinta, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.renderOrder = 1; teatro.add(m); manchas.push(m) }
      const m = manchas[puestas++], k = 1 / (1 + 3 * Math.max(0, alza)); m.visible = true; m.position.set(x, y + 0.012, z); m.rotation.y = giro; m.scale.set(ancho * 1.5, 1, ancho * 1.15); m.material.opacity = k
    }
    // ---- la gente y las cosas se hacen una vez y se reparten entre las tomas
    const gente = new Map(), muchos = [], piezas = new Map()
    const persona = (id) => {
      if (!gente.has(id)) {
        const suyo = (plan.elenco || {})[id] || {}, base = ELENCO[suyo.como || id] || (ELENCO[id] ? {} : vecino(id))
        const e = Muneco(Object.assign({}, base, suyo, suyo.extra ? { extra: suyo.extra } : {})); e.id = id; e.raiz.visible = false; teatro.add(e.raiz); gente.set(id, e)
      }
      return gente.get(id)
    }
    const delMonton = (i) => { while (muchos.length <= i) { const e = Muneco({ ...vecino((plan.semilla || 'p') + (muchos.length % 12)), fino: false }); e.raiz.visible = false; teatro.add(e.raiz); muchos.push(e) } return muchos[i] }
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
    // Con un letrero grande detrás, solo de frente y a media distancia se lee entero.
    const conLetrero = (camara, cosas, n) => (n && cosas.some((c) => c.encima) && !['cenital', 'aire', 'dron'].includes(camara) ? 'medio' : camara)
    const tomas = plan.tomas.map((T, i) => {
      const L = mundo.lugares[T.lugar] || mundo.lugares.plaza, r = K.rng('toma' + i + (plan.semilla || ''))
      const n = (T.quienes || []).length, paso = n > 3 ? 0.84 : n === 2 ? 1.08 : 0.94
      const quienes = (T.quienes || []).map((q0, k) => {
        // Sin una silla para él, nadie se sienta en el aire: se sienta en el piso, o trabaja de pie.
        const sinSilla = ['sentado', 'trabaja'].includes(q0.hace) && !(L.silla && n === 1 && !q0.en), q = sinSilla ? { ...q0, hace: q0.hace === 'sentado' ? 'piso' : 'arregla' } : q0
        const e = persona(q.quien)
        let x = (k - (n - 1) / 2) * paso, z = n > 2 && k % 2 ? -0.45 : 0
        if (q.en) [x, z] = q.en
        else if (q.lado) x = { izquierda: -0.62, derecha: 0.62, centro: 0, fondo: 0.35 }[q.lado] ?? x, z = q.lado === 'fondo' ? -2.6 : z
        let y = 0, gira = n > 1 && !q.mira ? -Math.sign(x) * (Math.abs(x) > 0.05 ? 0.62 : 0) : 0
        // Los que trabajan o duermen van a su mueble, si el lugar lo tiene.
        if (L.silla && ['trabaja', 'sentado'].includes(q.hace)) [x, y, z] = [L.silla[0], 0, L.silla[2]], gira = 0
        if (L.cama && q.hace === 'duerme' && !q.en) [x, y, z] = L.cama, gira = 0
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
        let [x, z] = c.en || [], y = 0, encima = false
        const mide = p.ancho ?? (p.ancho = new THREE.Box3().setFromObject(p.o).getSize(V()).x)
        // Lo ancho va detrás (un letrero, sobre su cabeza, que se lea entero); lo demás, al lado.
        if (!c.en && n && mide > 1.35 && !p.f.suelta && !p.f.paso) { x = 0; z = -1.5; encima = ['pizarra', 'pantalla', 'letrero', 'cartel'].includes(c.cosa); if (encima) y = Math.max(0, Math.max(...quienes.map((s) => s.e.alto + (['chef', 'copa', 'paja'].some((x) => (s.e.d.extra || []).includes(x)) ? 0.45 : 0))) + 0.6 - (p.medio ?? (p.medio = new THREE.Box3().setFromObject(p.o).getSize(V()).y - 0.64))) }
        else if (!c.en) { const s = k % 2 ? -1 : 1; x = p.f.suelta ? 0 : n ? s * (0.5 + mide / 2 + 0.42 * (n - 1) + Math.floor(k / 2) * 0.7) : (k - ((T.cosas.length - 1) / 2)) * 1.15; z = p.f.suelta ? 0 : n ? -0.35 : 0 }
        if (c.sobre === 'mesa' && L.mesa) [x, y, z] = L.mesa
        return { c, p, x, y, z, encima }
      }).filter(Boolean)
      const lleva = quienes.map((s, k) => { if (!s.q.lleva) return null; const c = typeof s.q.lleva === 'string' ? { cosa: s.q.lleva } : s.q.lleva; const p = cosa(c, 'mano' + k); return p && { p, c } })
      const tt = T.todos && T.todos.lleva ? todos.map((_, k) => cosa({ cosa: T.todos.lleva }, 'monton' + k)) : []
      return Object.assign({}, T, { i, L, quienes, todos, cosas, lleva, tt, camara: conLetrero(T.camara, cosas, n) || (todos.length && !n ? 'abierto' : CICLO[i % CICLO.length]), gentio: todos.length > 0, semilla: K.hash(i, 3) })
    })
    const tomaDe = (t) => { let k = 0; for (let i = 0; i < tomas.length; i++) if (tomas[i].t <= t + 1e-4) k = i; return tomas[k] }

    // ---- la cámara: cada encuadre dice cuánto mundo entra; la distancia sale del formato
        function distancia(ancho, alto, fov) { const v = Math.tan((fov * Math.PI) / 360); return Math.max(alto / 2 / v, ancho / 2 / (v * (W / H))) }
    function encuadre(T, t) {
      const u = K.clamp((t - T.t) / T.dura), seg = t - T.t, [ox, oy, oz] = T.L.o, dentro = T.L.dentro
      const q = T.quienes, foco = q.find((s) => s.q.foco) || (T.habla && q.find((s) => s.e.id === T.habla)) || q[0]
      let xs = q.length ? q : T.cosas.length ? T.cosas : [{ x: 0, z: 0 }]
      const solo = foco && (['cerca', 'zoom', 'detras', 'selfie'].includes(T.camara) || (T.camara === 'bajo' && !T.cosas.length))
      if (solo) xs = [foco]
      // Las cosas que acompañan entran en el encuadre; los carteles de atrás ya caben solos.
      else if (q.length) xs = q.concat(T.cosas.filter((c) => !c.p.f.suelta && c.z > -1.2 && Math.abs(c.x) < 2.4))
      const minx = Math.min(...xs.map((s) => s.x)), maxx = Math.max(...xs.map((s) => s.x))
      let cx = (minx + maxx) / 2, cz = xs.reduce((a, s) => a + s.z, 0) / xs.length
      const mov = foco ? camino(foco, T, seg) : [0, 0]
      if (foco && mov) { cx += solo || q.length === 1 ? mov[0] : 0; cz += solo || q.length === 1 ? mov[1] : 0 }
      const tam = foco ? foco.e.alto : 1.75, base = (foco && (foco.y || suelo(T.L, foco.x + mov[0], foco.z + mov[1]))) || 0
      const alturaCosa = Math.max(0, ...T.cosas.filter((c) => !c.p.f.suelta).map((c) => c.p.f.alto || 1.1))
      let ancho = maxx - minx + (xs.length > 1 ? 1.2 : 1.5), alto = Math.max(tam, q.length ? 0 : alturaCosa) + 0.55, mira = base + tam * 0.5, fov = 36, az = (T.semilla - 0.5) * 0.5, el = 0.1, d, giro = 0
      const acostado = foco && ['duerme', 'cae'].includes(foco.q.hace)
      switch (T.camara) {
        case 'cerca': ancho = 1.36; alto = 1.62; mira = base + tam * 0.72; fov = 28; el = 0.03; break
        case 'zoom': { const z = K.ease.outExpo(K.clamp(seg / 0.32)); ancho = K.lerp(3.3, 1.22, z); alto = K.lerp(3.4, 1.42, z); mira = base + K.lerp(tam * 0.55, tam * 0.71, z); fov = 34; el = 0.03; break }
        // Como quien se graba con su celular: muy cerca, desde un poco abajo, con el brazo estirado hacia la cámara.
        case 'selfie': ancho = K.lerp(1.3, 1.18, u); alto = 1.5; mira = base + tam * 0.76; fov = 50; el = -0.13; az = (T.semilla > 0.5 ? 1 : -1) * 0.14; giro = 0.045 * Math.sin(t * 1.3 + T.semilla * 9); break
        case 'medio': { alto = Math.max(1.75, alto - 0.4); ancho = Math.max(ancho, 1.62); mira = base + tam * 0.58; const l = T.cosas.find((c) => c.encima); // Con un letrero encima, entran los dos: la persona abajo y el letrero sobre su cabeza.
          if (l) { const top = l.y + l.p.medio + 0.64; ancho = Math.max(ancho, l.p.ancho * 0.84 + 0.12); alto = top + 0.35; mira = base + top * 0.5; az *= 0.3 } break }
        case 'abierto': ancho = Math.max(2.5, ancho + 0.7); alto = Math.max(3.3, alto + 0.7); mira = base + 1.1; el = 0.12; fov = 40; break
        // El cierre: él abajo, de la cintura para arriba, y arriba el sitio del logo.
        case 'cierre': ancho = 1.9; alto = K.lerp(3.45, 3.25, u); mira = base + tam * 1.1; fov = 30; el = 0.02; az = 0; break
        case 'bajo': ancho = Math.max(1.8, ancho + 0.3); alto = 2.5; mira = base + tam * 0.72; fov = 46; el = -0.2; break
        case 'lado': az = (T.semilla > 0.5 ? 1 : -1) * 1.0; ancho += 0.3; mira = base + tam * 0.55; break
        case 'detras': az = 0.2 * (T.semilla > 0.5 ? 1 : -1); ancho = 2.7; alto = 3.2; mira = base + tam * 0.8; el = T.lugar === 'cerro' ? 0.3 : 0.14; fov = 50; break
        case 'cenital': ancho = Math.max(2.5, ancho + 0.9); alto = 3.8; el = 1.02; mira = 0.9; giro = (u - 0.5) * 0.5; break
        case 'giro': az = K.lerp(-0.75, 0.75, u) * (T.semilla > 0.5 ? 1 : -1); alto = Math.max(2.1, alto); mira = base + tam * 0.56; break
        // Baja por el hueco de la calle, no por encima de los techos, y arranca rápido: algo se mueve desde el primer cuadro.
        case 'dron': { const z = K.ease.out(K.clamp((seg + 0.12) / Math.min(2.3, T.dura * 0.95))); ancho = K.lerp(12, Math.max(2.7, ancho + 0.4), z); alto = K.lerp(15, 3.3, z); el = K.lerp(0.62, 0.09, z); mira = K.lerp(0.5, base + 1.42, z); az = 0.05 + 0.7 * Math.pow(1 - z, 2); fov = 44; break }
        case 'aire': ancho = 26; alto = 38; el = K.lerp(0.62, 0.5, u); az = K.lerp(-0.35, 0.25, u); mira = 1; fov = 42; cz = -3; break
      }
      if (T.gentio && !['cerca', 'zoom', 'selfie', 'detras', 'bajo', 'dron', 'aire', 'cenital', 'cierre'].includes(T.camara)) { ancho = Math.max(ancho, T.camara === 'medio' ? 2.05 : 2.6); el = Math.max(el, 0.13); if (T.camara !== 'medio') cz -= q.length ? 0.4 : 1.2 }
      if (acostado && !['cenital', 'aire', 'dron'].includes(T.camara)) { ancho = Math.max(2.5, ancho); alto = Math.max(2.6, alto); mira = base + 0.75; el = 0.5; az = dentro ? 0.55 : 0.8 }
      if (foco && ['trabaja', 'sentado'].includes(foco.q.hace) && T.L.silla) { az = 0.5; mira += 0.28; el = Math.max(el, 0.12); if (['medio', 'lado', 'giro'].includes(T.camara)) ancho = Math.max(ancho, 2.2), alto = Math.max(alto, 2.3) }
      if (dentro) { ancho = Math.min(ancho, 4.4); alto = Math.min(alto, 4.2); el = Math.min(el, 0.42) }
      // Lo que se ve va algo arriba del centro: abajo van los subtítulos y lo que tapa la red.
      d = distancia(ancho, alto, fov) * (T.camara === 'dron' ? 1 : 1 - 0.055 * K.ease.linear(u) * (T.camara === 'aire' ? 0 : 1))
      if (vertical) mira -= alto * 0.075
      // Con una palabra enorme encima, la persona baja: nadie la lleva escrita en el sombrero.
      if (T.rotulo) mira += alto * 0.12
      let vista = dentro && Math.abs(Math.sin(az)) > 0.5 && T.L.tope ? 0.42 * Math.sign(az) : az
      // Entre casas o puestos, la cámara gira solo hasta donde hay sitio: nunca se mete en una pared.
      if (T.L.lado && !['dron', 'aire', 'cenital'].includes(T.camara)) { const k = K.clamp((T.L.lado - Math.abs(cx)) / (Math.cos(el) * d), 0.05, 1); vista = K.clamp(vista, -Math.asin(k), Math.asin(k)) }
      let px = cx + Math.sin(vista) * Math.cos(el) * d, py = mira + Math.sin(el) * d, pz = cz + Math.cos(vista) * Math.cos(el) * d
      if (dentro) { const [tx] = T.L.tope || [9]; px = K.clamp(px, -tx, tx); py = K.clamp(py, 0.35, 3.3) }
      else py = Math.max(py, 0.28)
      // La mano que tiembla apenas: sin esto parece un videojuego quieto.
      const a = T.camara === 'selfie' ? 0.026 : T.camara === 'cerca' || T.camara === 'medio' ? 0.012 : 0.02, s = T.semilla * 40
      px += a * Math.sin(t * 1.9 + s); py += a * Math.sin(t * 2.6 + s * 2)
      if (T.tiembla) { const k = 0.075 * Math.exp(-seg * 2.2); px += k * Math.sin(t * 71); py += k * Math.sin(t * 83) }
      cam.fov = fov; cam.near = dentro ? 0.08 : 0.2; cam.updateProjectionMatrix()
      cam.position.set(ox + px, oy + py, oz + pz); cam.up.set(0, 1, 0); cam.lookAt(ox + cx, oy + mira, oz + cz); if (giro) cam.rotateZ(giro)
      return { d, foco: [ox + cx, oy + 0.6, oz + cz], ancho: Math.max(ancho, T.gentio ? 9 : 0) * (T.camara === 'aire' || T.camara === 'dron' ? 1.6 : 1.5) }
    }

    /** Por dónde va quien camina o corre durante la toma: hacia la cámara, o de lado con `hacia`. */
    function camino(s, T, seg) {
      // Lo que avanza en un segundo es lo que mide su paso: los pies pisan, no patinan.
      const v = (PASO[s.q.entra || s.q.sale ? 'corre' : s.q.hace] || 0) * s.e.tam
      if (!v) return [0, 0]
      if (s.q.entra) { const k = K.clamp(seg / 0.9), lado = s.x < 0 ? -1 : 1; return [lado * 2.6 * (1 - K.ease.out(k)), 0] }
      if (s.q.sale) return [(s.x < 0 ? -1 : 1) * v * Math.max(0, seg - 0.2), 0]
      const a = v * (T.L.dentro ? DENTRO : 1) * (seg - T.dura / 2)
      return s.q.hacia === 'izquierda' ? [-a, 0] : s.q.hacia === 'derecha' ? [a, 0] : s.q.hacia === 'fondo' ? [0, -a] : [0, a]
    }
    const rumbo = (s) => (s.q.hacia === 'izquierda' ? -Math.PI / 2 : s.q.hacia === 'derecha' ? Math.PI / 2 : s.q.hacia === 'fondo' ? Math.PI : 0)

    // ---- quién habla en cada momento, y cómo mueve la boca
    // La boca sigue las sílabas de cada palabra: se abre en la vocal lo que pide (a más que i) y se cierra entre una y otra.
    const ABRE = { a: [1, 1.05], e: [0.62, 1.15], i: [0.38, 1.22], o: [0.8, 0.66], u: [0.45, 0.52] }
    const silabas = (plan.palabras || []).flatMap((p) => { const v = p.w.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').match(/[aeiou]+/g) || ['e'], d = (p.e - p.s) / v.length; return v.map((x, i) => { const k = x.includes('a') ? 'a' : x.includes('o') ? 'o' : x.includes('e') ? 'e' : x[0]; return { s: p.s + i * d, d, a: ABRE[k] } }) })
    function bocaDe(id, t) {
      if (!(plan.voces || []).some((v) => v.quien === id && t >= v.s - 0.02 && t <= v.e + 0.02)) return null
      let a = 0, w = 1
      for (const q of silabas) { if (q.s > t + 0.2) break; const u = (t - q.s + 0.03) / Math.max(0.1, q.d); if (u > 0 && u < 1.15) { const f = Math.sin(Math.min(1, u / 1.15) * Math.PI) ** 0.7 * q.a[0]; if (f > a) { a = f; w = q.a[1] } } }
      return { a: a * 0.85, w }
    }

    /** Dónde van las manos de quien lleva algo: con una, a la altura del pecho o en alto si lo vende o celebra. */
    function agarra(hace, como, t) {
      const M = (root.GENTE.HACE[hace] || root.GENTE.HACE.parado)(t, t).manos || {}
      if (como === 'dos') return { l: [0.21, 0.8, 0.5], r: [-0.21, 0.8, 0.5], cl: [0.9, -0.5, -0.4], cr: [-0.9, -0.5, -0.4] }
      if (['vende', 'celebra', 'salta', 'saluda'].includes(hace)) return { ...M, l: M.l || [0.42, 1.0, 0.36], r: [-0.44, 1.5 + 0.06 * Math.sin(t * 9), 0.3], cr: [-1, -0.2, 0] }
      return hace === 'celular' ? undefined : { ...M, r: M.r && hace !== 'habla' ? M.r : [-0.26, 1.08, 0.48], cr: [-0.9, -0.6, 0] }
    }

    function cuadro(t) {
      const T = tomaDe(t), seg = t - T.t, [ox, oy, oz] = T.L.o
      for (const e of gente.values()) e.raiz.visible = false
      for (const e of muchos) e.raiz.visible = false
      for (const p of piezas.values()) if (p) p.g.visible = false
      for (const m of manchas) m.visible = false
      cobija.visible = false
      puestas = 0
      teatro.position.set(ox, oy, oz)
      const enMano = (p, e, tipo) => {
        p.g.visible = true
        e.raiz.updateWorldMatrix(true, true)
        const inv = teatro.matrixWorld.clone().invert()
        if (tipo === 'dos') {
          const a = e.manos[0].getWorldPosition(V()), b = e.manos[1].getWorldPosition(V()), qv = new THREE.Quaternion(); a.add(b).multiplyScalar(0.5).applyMatrix4(inv); e.raiz.getWorldQuaternion(qv)
          p.g.position.copy(a); p.g.quaternion.copy(qv); p.g.position.y -= 0.12; p.g.translateZ(0.1)
        } else {
          const a = e.manos[1].getWorldPosition(V()).applyMatrix4(inv), qv = new THREE.Quaternion(); e.raiz.getWorldQuaternion(qv)
          p.g.position.copy(a); p.g.quaternion.copy(qv); if (p.f.cuelga) p.g.position.y -= 0.5; else p.g.position.y -= 0.02; p.g.translateZ(0.09)
        }
        p.g.scale.setScalar(e.tam * (p.f.chico || 1)); if (p.o.userData.anima) p.o.userData.anima(seg)
      }
      T.quienes.forEach((s, k) => {
        const e = s.e, q = s.q, [mx, mz] = camino(s, T, seg)
        let hace = q.hace || (T.camara === 'selfie' && !k ? 'selfie' : T.habla === e.id || (e.id === 'yo' && !T.habla && T.quienes.length === 1) ? 'habla' : 'parado')
        if ((q.entra && seg < 0.8) || (q.sale && seg > 0.2)) hace = 'corre'
        const px = s.x + mx, pz = s.z + mz, py = s.y || suelo(T.L, px, pz)
        e.raiz.visible = true; e.raiz.position.set(px, py, pz)
        let g = PASO[hace] ? (q.entra ? (s.x < 0 ? 1 : -1) * Math.PI / 2 : q.sale ? (s.x < 0 ? -1 : 1) * Math.PI / 2 : rumbo(s)) : s.gira
        e.raiz.rotation.y = g
        const mano = T.lleva[k]
        // El narrador mueve la boca cuando le habla a quien mira; si está en otra cosa (llora, corre, duerme), lo cuenta su voz.
        const boca = e.id !== 'yo' || T.hablaYo || T.camara === 'selfie' || ['parado', 'habla', 'piensa', 'senala', 'carga', 'ofrece', 'camina', 'saluda', 'sentado', 'piso'].includes(hace) ? bocaDe(e.id, t) : null
        const gesto = q.cara || (T.camara === 'zoom' && !q.hace ? 'sorpresa' : undefined)
        e.pose(hace, seg + s.fase * (['cae', 'duerme', 'golpe'].includes(hace) ? 0 : 1), { entra: seg, paso: T.L.dentro && PASO[hace] ? DENTRO : 1, cara: gesto, boca, manos: mano ? agarra(hace, mano.p.f.lleva || 'dos', seg + s.fase) : undefined, mira: q.reojo ? [q.reojo === 'izquierda' ? -0.9 : 0.9, 0] : undefined })
        if (mano) enMano(mano.p, e, mano.p.f.lleva || 'dos')
        // Quien duerme en su cama va tapado.
        if (hace === 'duerme' && s.y) { cobija.visible = true; cobija.position.set(px, py + 0.27 + 0.012 * Math.sin(t * 2), pz + 0.62); cobija.rotation.y = g }
        if (!s.y) pisa(px, py, pz, (hace === 'duerme' || hace === 'cae' ? 1.5 : 0.8) * e.tam, g, e.vuelo || 0)
      })
      T.todos.forEach((s, k) => {
        const e = delMonton(k), D = T.todos_ = T.todos_ || plan.tomas[T.i].todos, hace = D.hace || 'parado'
        e.raiz.visible = true
        const v = (PASO[hace] || 0) * e.tam
        const lado = k % 2 ? 1 : -1, d = v * (seg - T.dura / 2)
        const px = s.x + (v ? lado * d : 0), py = suelo(T.L, px, s.z); e.raiz.position.set(px, py, s.z)
        e.raiz.rotation.y = v ? (lado * Math.PI) / 2 : D.mira === 'camara' ? 0 : D.mira === 'fondo' ? Math.PI : s.gira
        e.pose(hace, seg + (D.juntos ? 0 : s.fase), { cara: D.cara, manos: T.tt[k] ? agarra(hace, T.tt[k].f.lleva || 'dos', seg + s.fase) : undefined })
        if (T.tt[k]) enMano(T.tt[k], e, T.tt[k].f.lleva || 'dos')
        pisa(px, py, s.z, 0.8 * e.tam, e.raiz.rotation.y, e.vuelo || 0)
      })
      T.cosas.forEach(({ c, p, x, y, z }, k) => {
        const tt = Math.max(0, seg - (c.ya ? -9 : 0.06 + k * 0.1)), e = c.ya ? 1 : K.clamp(K.spring(tt, 2.6, 0.5), 0, 1.4)
        const piso = y || p.f.flota || p.f.suelta ? 0 : suelo(T.L, x, z)
        p.g.visible = e > 0.01; p.g.position.set(x, y + piso + (p.f.flota ? 1.95 + 0.07 * Math.sin(t * 2.4) : 0), z)
        p.g.rotation.set(0, (c.gira || 0) + (p.f.gira ? t * p.f.gira : p.f.paso ? 0.5 * -Math.sign(x || 1) : 0), 0); p.g.scale.setScalar(e * (c.tam || (c.sobre === 'mesa' && c.cosa === 'laptop' ? 0.74 : 1)))
        if (p.f.paso) p.g.position.y += Math.abs(Math.sin(t * 6)) * 0.04
        if (p.o.userData.anima) p.o.userData.anima(tt)
      })
      const v = encuadre(T, t)
      mundo.relleno.position.copy(cam.position).add(V(0.6, 0.9, 0)); mundo.relleno.target.position.set(...v.foco); mundo.relleno.target.updateMatrixWorld()
      mundo.poner(T.lugar in mundo.lugares ? T.lugar : 'plaza', T.hora || 'dia', v.foco, v.ancho, t, v.d)
      // De cerca el fondo se va: la cara manda. En los planos abiertos, casi todo está nítido.
      const abre = T.L.dentro ? { cerca: 20, zoom: 20, selfie: 20, medio: 13, lado: 13 }[T.camara] ?? 7 : { cerca: 30, zoom: 30, selfie: 22, medio: 20, lado: 18, bajo: 16, giro: 16, detras: 9, dron: 0, aire: 0, cenital: 0, cierre: 26 }[T.camara] ?? 9
      lente.dibujar(v.d, abre)
      return T
    }

    // ---- lo que se escribe encima: los subtítulos palabra por palabra y el gancho del arranque
    const capa = document.createElement('canvas'); capa.width = W; capa.height = H
    const x = capa.getContext('2d'), u = Math.min(W, H) / 1080
    const logo = plan.logo, frases = []
    for (const p of plan.palabras || []) {
      const f = frases[frases.length - 1], largo = f ? f.reduce((a, b) => a + b.w.length + 1, 0) : 0
      if (!f || f.length >= 3 || largo + p.w.length > 17 || p.s - f[f.length - 1].e > 0.3 || /[.!?…:;]$/.test(f[f.length - 1].w) || (/,$/.test(f[f.length - 1].w) && f.length > 1)) frases.push([p]); else f.push(p)
    }
    function letras(txt, cx, cy, px, color, borde = 0.2) {
      x.font = `400 ${px}px "Lilita One"`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'
      x.strokeStyle = '#1c1626'; x.lineWidth = px * borde; x.strokeText(txt, cx, cy + px * 0.045); x.fillStyle = color; x.fillText(txt, cx, cy)
    }
    /** El cierre: el logo, lo que hay que hacer y dónde. Entra escalonado y el link late: es lo último que se ve. */
    function cierre(t, dura) {
      const Q = plan.cierre || {}, cx = W / 2, late = (d) => K.ease.outBack(K.clamp((t - d) / 0.32)), g = x.createLinearGradient(0, 0, 0, H * 0.62)
      g.addColorStop(0, 'rgba(18,14,30,.82)'); g.addColorStop(0.62, 'rgba(18,14,30,.62)'); g.addColorStop(1, 'rgba(18,14,30,0)')
      x.globalAlpha = K.clamp(t / 0.25); x.fillStyle = g; x.fillRect(0, 0, W, H * 0.62); x.globalAlpha = 1
      const sube = (cy, e, f) => { if (e <= 0.01) return; x.save(); x.translate(cx, cy); x.scale(e, e); x.translate(-cx, -cy); f(); x.restore() }
      const cabe = (s, px, tope) => { x.font = `400 ${px}px "Lilita One"`; const w = x.measureText(s).width; return w > tope ? (px * tope) / w : px }
      let y = H * (vertical ? 0.135 : 0.15)
      const L = 210 * u
      if (logo) { sube(y, late(0.05), () => { x.save(); x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 30 * u; x.shadowOffsetY = 10 * u; x.beginPath(); x.roundRect(cx - L / 2, y - L / 2, L, L, L * 0.24); x.fillStyle = '#ffffff'; x.fill(); x.restore(); x.save(); x.beginPath(); x.roundRect(cx - L / 2, y - L / 2, L, L, L * 0.24); x.clip(); x.drawImage(logo, cx - L / 2, y - L / 2, L, L); x.restore() }); y += L / 2 + 78 * u }
      if (Q.marca) { sube(y, late(0.16), () => letras(Q.marca, cx, y, cabe(Q.marca, 92 * u, W * 0.8), Q.acento || '#ffffff')); y += 118 * u }
      String(Q.titulo || '').split('|').forEach((l, i, ls) => { const s = l.toUpperCase(), px = cabe(s, (i ? 168 : 112) * u, W * 0.84); sube(y + (i ? 26 * u : 0), late(0.3 + i * 0.14), () => letras(s, cx, y + (i ? 26 * u : 0), px, i && i === ls.length - 1 ? '#ffd93b' : '#ffffff', 0.2)); y += (i ? 178 : 112) * u })
      const cta = Q.cta || 'Link en mi perfil', yl = y + 30 * u, e = late(0.75) * (1 + 0.035 * Math.sin(Math.max(0, t - 1.1) * 6.5))
      sube(yl, e, () => { x.font = `400 ${64 * u}px "Lilita One"`; const w = x.measureText(cta).width + 96 * u, h = 116 * u; x.save(); x.shadowColor = 'rgba(0,0,0,.4)'; x.shadowBlur = 24 * u; x.shadowOffsetY = 8 * u; x.beginPath(); x.roundRect(cx - w / 2, yl - h / 2, w, h, h / 2); x.fillStyle = Q.acento || '#1fae6b'; x.fill(); x.restore(); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffffff'; x.fillText(cta, cx, yl + 4 * u) })
    }
    function escribir(t, T) {
      x.clearRect(0, 0, W, H)
      if (T.cierre) return cierre(t - T.t, T.dura)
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
      if (T.rotulo) { const seg = t - T.t, e = K.ease.outBack(K.clamp(seg / 0.22)); x.save(); x.translate(W / 2, H * 0.15); x.scale(e, e); x.rotate(-0.035); letras(T.rotulo, 0, 0, Math.min(150 * u, (W * 0.84 * 150 * u) / (x.font = `400 ${150 * u}px "Lilita One"`, x.measureText(T.rotulo).width)), '#ffffff', 0.22); x.restore() }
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
    return { duracion: plan.duracion, cuadro, escribir, portada, capa, avisos, tomas, gl, lente, escena, cam, mundo }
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
