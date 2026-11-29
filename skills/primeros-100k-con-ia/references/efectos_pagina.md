# Efectos sobrios para la página (opcional)

Solo si la referencia los usa o si suman. HTML puro, sin React ni compilar. Regla: el contenido se ve aunque falle el JavaScript, y se respeta "reducir movimiento".

## Seguro anti-pantalla-vacía (en el `<head>`)

```html
<script>document.documentElement.classList.add('js');setTimeout(function(){if(!window.__efectosOk)document.documentElement.classList.remove('js')},2500);</script>
```

Al final del `<body>`, un solo script:

```html
<script>
(function(){
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var els = document.querySelectorAll('[data-reveal],[data-words],[data-count],[data-mark]');
  if (reduce || !('IntersectionObserver' in window)) { els.forEach(function(e){e.classList.add('is-in')}); window.__efectosOk = true; return; }
  document.querySelectorAll('[data-words]').forEach(function(h){ var i=0; h.innerHTML = h.textContent.trim().split(/\s+/).map(function(w){return '<span class="w" style="--i:'+(i++)+'">'+w+'</span>'}).join(' '); });
  var io = new IntersectionObserver(function(es){ es.forEach(function(e){ if(!e.isIntersecting) return; var el=e.target; el.classList.add('is-in'); io.unobserve(el);
    if (el.hasAttribute('data-count')) { var fin=+el.getAttribute('data-count'), t0=null; (function paso(t){ t0=t0||t; var k=Math.min(1,(t-t0)/1200); el.textContent=Math.round(fin*(1-Math.pow(1-k,3))).toLocaleString(); if(k<1) requestAnimationFrame(paso); })(performance.now()); }
  }); }, {threshold: 0.4});
  els.forEach(function(e){ io.observe(e) });
  window.__efectosOk = true;
})();
</script>
```

## CSS de cada efecto

| Efecto | HTML | CSS |
|---|---|---|
| Contador que sube | `<span class="sr">250</span><span data-count="250" aria-hidden="true">250</span>` (la cifra real ya está escrita) | `.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}` |
| Título palabra por palabra (solo el titular) | `<h1 data-words>…</h1>` | `.js [data-words]:not(.is-in) .w{opacity:0;transform:translateY(.35em)} [data-words] .w{display:inline-block;transition:opacity .4s,transform .4s;transition-delay:calc(var(--i)*70ms)}` |
| Bloque que aparece (1–2 bloques, no todos) | `<div data-reveal>` | `.js [data-reveal]:not(.is-in){opacity:0;transform:translateY(16px)} [data-reveal]{transition:opacity .5s,transform .5s}` |
| Resaltador de una frase | `<span class="marca" data-mark>` | `.marca{background:linear-gradient(transparent 58%,var(--accent) 58%) no-repeat;background-size:0 100%;transition:background-size .8s} .marca.is-in{background-size:100% 100%}` |
| Galería deslizable | ya viene en la plantilla (`.galeria`) | `scroll-snap-type:x mandatory` |
| Preguntas que se abren | `<details><summary>` (ya en la plantilla) | funciona sin JavaScript |
| Botón que se hunde | ya en la plantilla | `:active{transform:translateY(3px)}` |

**Evitar en páginas** (huelen a "página de IA"): bordes que giran, texto con brillo que barre, auroras, arcoíris, marquesinas de logos, texto que se "desordena", máquina de escribir, degradados morado→rosado, carruseles automáticos.

Si hace falta una animación más compleja, GSAP es gratis para uso comercial: `https://cdnjs.cloudflare.com/ajax/libs/gsap/3.15.0/gsap.min.js` (versión fija) con copia local en `js/` dentro del zip.
