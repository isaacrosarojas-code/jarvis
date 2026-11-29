// Lector de Utmify: lee las tablas de campañas, conjuntos o anuncios de varios periodos en una sola pasada.
// Cómo usar (javascript_tool de Claude in Chrome, en una pestaña con el panel de Utmify ya abierto y con sesión):
//   1) Pega TODO este archivo una vez.
//   2) __U.configurar('<código del panel>')          // el que está en /dashboards/<código>/ (configuracion.md)
//   3) Sin await (para no pasar el límite de tiempo):
//        __U.leerVarios([['campaign','7d','22/11/2026','28/11/2026'], ['ad','3d','26/11/2026','28/11/2026']])
//      y luego consulta:  __U.estado()   (cuando diga "listo")
//   4) Ver resultados en trozos cortos (las respuestas largas se cortan):
//        __U.texto('campaign_7d', 0)   -> filas 0..14     __U.texto('campaign_7d', 15) -> filas 15..29
//      Cada fila: nombre | id | estado | ventas | gasto | ingresos | ROAS | CTR
// Notas:
//  - La tabla muestra máximo 100 filas, ordenadas por ventas.
//  - El ESTADO de conjuntos y anuncios es el suyo propio: si la campaña está apagada, igual puede decir "on". El estado real se mira en Meta.
//  - Montos en la moneda del panel. No muestres nunca la sección de ventas con correos de compradores.
window.__U = (function () {
  let panel = null, trabajo = 'sin empezar';
  const D = {};
  const num = (s) => parseFloat((s || '0').replace(/[^\d.,-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0;
  async function leer(nivel, desde, hasta) {
    if (!panel) throw new Error('falta __U.configurar(codigo)');
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-3000px;top:0;width:1800px;height:1200px';
    f.src = `/dashboards/${panel}/campanhas/?level=${nivel}&dateOption=custom&customDateFrom=${desde}%2000:00&customDateTo=${hasta}%2023:59`;
    document.body.appendChild(f);
    let t = null;
    for (let i = 0; i < 50; i++) { await new Promise((r) => setTimeout(r, 500)); try { t = f.contentDocument.querySelector('table tbody tr'); } catch (e) {} if (t) break; }
    await new Promise((r) => setTimeout(r, 2500));
    const tabla = f.contentDocument && f.contentDocument.querySelector('table');
    if (!tabla) { f.remove(); return { filas: [], total: {}, error: 'no cargó la tabla (¿sesión iniciada?)' }; }
    const H = [...tabla.querySelectorAll('thead th')].map((x) => x.innerText.trim().replace(/\s+/g, ' ').toUpperCase());
    // nombres de columna en español, portugués e inglés
    const SIN = {
      nombre: /^(CAMPAÑA|CAMPANHA|CAMPAIGN|CONJUNTO|CONJUNTO DE ANUNCIOS|CONJUNTO DE ANÚNCIOS|AD SET|ANUNCIO|ANÚNCIO|AD)$/,
      ventas: /^(VENTAS|VENDAS|SALES)$/, gasto: /^(GASTOS|GASTO|INVESTIMENTO|SPEND|GASTOS CON ANUNCIOS)$/,
      ingresos: /^(INGRESOS|FATURAMENTO|RECEITA|REVENUE|FACTURACIÓN)$/, roas: /^ROAS$/, ctr: /^CTR$/, estado: /^(ESTADO|STATUS)$/,
    };
    const col = {};
    for (const k in SIN) { col[k] = H.findIndex((h) => SIN[k].test(h)); }
    const faltan = ['nombre', 'ventas', 'gasto', 'ingresos'].filter((k) => col[k] < 0);
    if (faltan.length) { f.remove(); return { filas: [], total: {}, error: 'no encontré las columnas ' + faltan.join(', ') + '. Columnas: ' + H.filter(Boolean).slice(0, 20).join(' | ') }; }
    const iNombre = col.nombre, iEstado = col.estado;
    const filas = [...tabla.querySelectorAll('tbody tr')].map((tr) => {
      const d = [...tr.querySelectorAll('td')];
      const tx = (i) => (d[i] ? d[i].innerText.trim().replace(/\s+/g, ' ') : '');
      const sw = d[iEstado] && d[iEstado].querySelector('button,[role=switch],input');
      return {
        n: tx(iNombre), id: (tr.outerHTML.match(/120\d{15}/) || [''])[0],
        on: sw ? String(sw.getAttribute('aria-checked') ?? sw.checked) : '?',
        v: num(tx(col.ventas)), g: num(tx(col.gasto)), i: num(tx(col.ingresos)), ctr: col.ctr >= 0 ? tx(col.ctr) : '',
      };
    });
    // total: se calcula sumando las filas (no depende de la forma del pie de la tabla)
    const sum = (k) => filas.reduce((a, x) => a + x[k], 0);
    const tot = { ventas: sum('v'), gasto: +sum('g').toFixed(2), ingresos: +sum('i').toFixed(2), roas: sum('g') ? +(sum('i') / sum('g')).toFixed(2) : 0, filas: filas.length, aviso: filas.length >= 100 ? 'la tabla llegó a 100 filas: puede haber más (las que faltan tienen 0 ventas)' : '' };
    if (tot.ventas === 0 && filas.some((x) => x.g > 0)) tot.aviso = (tot.aviso ? tot.aviso + ' · ' : '') + 'leí 0 ventas con gasto: compara con Meta antes de decidir nada';
    f.remove();
    return { filas, total: tot };
  }
  return {
    configurar(c) { panel = c; return 'panel ' + c; },
    leerVarios(lista) {
      trabajo = 'trabajando';
      (async () => { for (const [nivel, clave, a, b] of lista) { try { D[nivel + '_' + clave] = await leer(nivel, a, b); } catch (e) { D[nivel + '_' + clave] = { filas: [], total: {}, error: String(e) }; } } trabajo = 'listo'; })();
      return 'empezó: ' + lista.length + ' tablas. Consulta __U.estado()';
    },
    estado() { return trabajo + ' · ' + Object.keys(D).map((k) => `${k}:${D[k].filas.length}${D[k].error ? '(ERROR ' + D[k].error + ')' : ''}`).join(' '); },
    datos: D,
    texto(clave, desde = 0, cuantas = 15) {
      const x = D[clave]; if (!x) return 'no existe ' + clave;
      const r = (f) => [f.n.slice(0, 34), f.id.slice(-6), f.on, f.v, f.g.toFixed(2), f.i.toFixed(2), f.g ? (f.i / f.g).toFixed(2) : '0', f.ctr].join(' | ');
      return (desde === 0 ? 'TOTAL ' + JSON.stringify(x.total) + '\n' : '') + x.filas.slice(desde, desde + cuantas).map(r).join('\n');
    },
  };
})();
'lector de Utmify cargado: __U.configurar(codigo) y luego __U.leerVarios([...])';
