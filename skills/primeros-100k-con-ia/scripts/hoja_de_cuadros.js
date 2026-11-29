// Hoja de cuadros para estudiar anuncios de la Biblioteca de anuncios de Meta (videos e imágenes).
// Cómo usar (con la herramienta javascript_tool de Claude in Chrome, en la pestaña de la Biblioteca):
//   1) Pega TODO este archivo una vez.
//   2) Videos:   await __hoja({video: 0, inicio: 0, paso: 0.5, n: 16})  -> dibuja 16 cuadros (8x2) arriba de la página
//                 Toma una captura de pantalla. Repite con inicio: 8, 16, 24... hasta el final del video.
//   3) Imágenes: __hojaImagenes({desde: 0, cuantas: 8})                 -> dibuja las imágenes grandes (4 por fila)
//   4) Quitar:   __quitarHoja()
// El dibujo no descarga nada: solo pinta en pantalla lo que la página ya muestra.
// Si un llamado pasa de ~40 s, divídelo (n más chico) o córrelo sin await y consulta window.__hojaEstado.

window.__listaVideos = function () {
  return [...document.querySelectorAll('video')].map((v, i) => `${i}: ${v.videoWidth}x${v.videoHeight} ${isFinite(v.duration) ? v.duration.toFixed(1) + 's' : '?s'}`).join(' | ') || 'no hay videos visibles (abre el anuncio o baja hasta él)';
};

window.__hoja = async function ({ video = 0, inicio = 0, paso = 0.5, n = 16, cols = 8, w = 190, h = 338 } = {}) {
  const vids = [...document.querySelectorAll('video')];
  const v = vids[video];
  if (!v) return `no hay video ${video} (hay ${vids.length}). Usa __listaVideos()`;
  v.pause(); v.muted = true;
  if (v.readyState < 1) {
    await new Promise((r) => { const t = setTimeout(r, 6000); v.addEventListener('loadedmetadata', () => { clearTimeout(t); r(); }, { once: true }); v.preload = 'auto'; v.load(); });
  }
  const dur = isFinite(v.duration) ? v.duration : 0;
  const rows = Math.ceil(n / cols), dpr = window.devicePixelRatio || 1, pie = 18;
  let c = document.getElementById('__hoja');
  if (!c) { c = document.createElement('canvas'); c.id = '__hoja'; document.body.appendChild(c); }
  c.style.cssText = `position:fixed;left:0;top:0;z-index:2147483647;background:#000;width:${cols * w}px;height:${rows * (h + pie)}px;pointer-events:none`;
  c.width = cols * w * dpr; c.height = rows * (h + pie) * dpr;
  const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.fillStyle = '#000'; x.fillRect(0, 0, cols * w, rows * (h + pie));
  let hechos = 0; window.__hojaEstado = 'trabajando';
  for (let i = 0; i < n; i++) {
    const t = inicio + i * paso;
    if (dur && t > dur + 0.01) break;
    await new Promise((res) => {
      const to = setTimeout(res, 4000);
      v.addEventListener('seeked', () => { clearTimeout(to); res(); }, { once: true });
      v.currentTime = Math.min(t, Math.max(0, dur - 0.05) || t);
    });
    const cx = (i % cols) * w, cy = Math.floor(i / cols) * (h + pie);
    const vw = v.videoWidth || w, vh = v.videoHeight || h, s = Math.min(w / vw, h / vh), dw = vw * s, dh = vh * s;
    try { x.drawImage(v, cx + (w - dw) / 2, cy + (h - dh) / 2, dw, dh); } catch (e) { x.fillStyle = '#400'; x.fillRect(cx, cy, w, h); }
    x.fillStyle = '#ffd23f'; x.font = 'bold 14px sans-serif'; x.fillText(t.toFixed(1) + ' s', cx + 4, cy + h + 14);
    hechos++;
  }
  window.__hojaEstado = 'listo';
  return `listo: ${hechos} cuadros desde ${inicio}s cada ${paso}s · duración ${dur ? dur.toFixed(1) + 's' : 'desconocida'} · ahora toma la captura`;
};

window.__hojaImagenes = function ({ desde = 0, cuantas = 8, cols = 4, w = 380, minimo = 200 } = {}) {
  const imgs = [...document.querySelectorAll('img')].filter((i) => i.naturalWidth >= minimo && i.naturalHeight >= minimo).slice(desde, desde + cuantas);
  if (!imgs.length) return 'no hay imágenes grandes visibles (baja hasta los anuncios)';
  const alto = (i) => Math.round(w * i.naturalHeight / i.naturalWidth);
  const filas = []; for (let k = 0; k < imgs.length; k += cols) filas.push(imgs.slice(k, k + cols));
  const hs = filas.map((f) => Math.max(...f.map(alto)));
  const H = hs.reduce((a, b) => a + b, 0), dpr = window.devicePixelRatio || 1;
  let c = document.getElementById('__hoja');
  if (!c) { c = document.createElement('canvas'); c.id = '__hoja'; document.body.appendChild(c); }
  c.style.cssText = `position:fixed;left:0;top:0;z-index:2147483647;background:#000;width:${cols * w}px;height:${H}px;pointer-events:none`;
  c.width = cols * w * dpr; c.height = H * dpr;
  const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = '#000'; x.fillRect(0, 0, cols * w, H);
  let y = 0;
  filas.forEach((f, r) => { f.forEach((im, k) => { try { x.drawImage(im, k * w, y, w, alto(im)); } catch (e) {} }); y += hs[r]; });
  return `listo: ${imgs.length} imágenes · toma la captura · siguiente: __hojaImagenes({desde:${desde + cuantas}})`;
};

window.__quitarHoja = function () { const c = document.getElementById('__hoja'); if (c) c.remove(); return 'hoja quitada'; };
'hoja de cuadros cargada: usa __listaVideos(), __hoja({...}), __hojaImagenes({...}), __quitarHoja()';
