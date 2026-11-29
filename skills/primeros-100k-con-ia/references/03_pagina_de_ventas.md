# Paso 3. Página de ventas

**Preguntas al inicio (obligatorias):**
1. ¿Confirmas la página de referencia (la de la competencia que elegimos en el paso 2)?
2. ¿Precio y planes? (uno solo o "básico + completo")
3. ¿Qué bonos reales puedes entregar? (cada bono necesita su archivo)
4. ¿Garantía? (días; solo si de verdad la cumples)

Lee también `calidad_anti_ia.md` y `textos_que_venden.md` antes de diseñar (y `efectos_pagina.md` si la referencia usa efectos).

## Regla principal: estructura de la ganadora, todo lo demás propio

Si hay una página ganadora de referencia, la página se arma **siguiendo su estructura bloque por bloque**: mismo orden de secciones, mismo tipo de bloque (fichas, línea de tiempo, galería, bonos, tarjeta de oferta, paso a paso), un estilo de la misma familia (tipo de letra, ambiente de colores, temporada, forma de botones y tarjetas, barra fija) y la misma lógica de oferta.

**Siempre propio:** textos (escritos de cero), imágenes, cifras (las reales del producto), marca, colores exactos y logo. Ninguna frase de más de 5–6 palabras igual. Lo falso de la referencia (temporizadores, "quedan 5", calificaciones sin prueba) se cambia por algo verdadero (línea de temporada, garantía, cantidades reales). Si no hay referencia, se usa la estructura base de abajo.

## Cómo se hace

1. **Captura la referencia** sección por sección en el navegador de trabajo: inyecta `<style>*{transition:none!important;animation:none!important}</style>`, pon `opacity:1` a lo que aparece al bajar y toma una captura cada ~550 px. Anota en `paginas/<producto>/referencia.md`: orden de bloques, tipo de título, ambiente de colores (`getComputedStyle`), familia de letra, decoraciones, cuántos botones y dónde, cómo es la oferta.
2. **Ficha de marca** `paginas/<producto>/DESIGN.md` con `../assets/ficha_marca_DESIGN.md`: colores (uno solo para acciones), letras (títulos + texto), tamaños en celular, radios, botón, barra fija, tono, palabras sí/no y sección "Anuncios" (franja, subtítulos, tarjeta, botón). Todas las páginas y creativos la usan.
3. **Proyecto de la página** en `paginas/<producto>/<version>/`:
   - Copia `../assets/pagina_base/` completo (plantilla.html, privacidad.html, terminos.html, datos.json, textos/es.json, img/ de ejemplo).
   - Adapta `plantilla.html` al orden y estilo de la referencia (mueve, quita o agrega bloques; los bloques opcionales desaparecen solos si su lista está vacía).
   - Pon colores y letras de la ficha en `datos.json`. En Kachin-Go el pago es `"url_pago": "/checkout"` con `data-plan` igual al nombre del plan; en otra plataforma, su enlace de pago.
   - Escribe `textos/es.json` (y uno por idioma: transcreado, con ejemplos, fechas y moneda del país; nunca traductor pegado sin revisar).
   - Imágenes WebP en `img/` (≤ 2400 px; la principal ~1080 px y < 150 KB).
   - Escribe también los textos de privacidad y términos en cada idioma (vienen de ejemplo en `es.json`: adáptalos al negocio y al país; no son asesoría legal, que el usuario los revise).
   - Arma: `python3 <carpeta_del_skill>/scripts/paginas_idiomas.py paginas/<producto>/<version> es it pt` → una carpeta por idioma con `index.html`, `privacidad.html` y `terminos.html`. Si falta un texto, el programa dice cuál y dónde; si a un idioma le faltan secciones que sí tiene `es.json`, avisa.
4. **Revisión obligatoria** (sección de abajo) antes de mostrarla.
5. **Vista previa:** mándale capturas de celular. Si quiere verla en vivo, publícala como página privada (Artifact) solo para mirar.

## Estructura base (solo si no hay referencia)

Primera pantalla (titular con el gancho + para quién + foto del resultado + botón + "Pago seguro · Acceso inmediato · Garantía") → dolor con sus palabras → qué incluye (fotos, cantidades reales) → temporada → para quién es / para quién no → galería → bonos → oferta con precio → garantía → cómo lo recibe → preguntas → cierre → barra fija abajo.

**Bloques que suelen funcionar en productos digitales baratos:** fichas de formatos (PDF, PNG, SVG…); "¿Qué vas a recibir?" por categorías con foto; línea de tiempo de la temporada (HOY → semana → fecha clave); "Este pack es para ti si…"; galería deslizable; bonos numerados con su foto; tarjeta de oferta con "menos de X por diseño" y lista de lo que recibe; paso a paso de la entrega; barra fija con precio + botón; aviso "producto digital, sin envío físico".

## Reglas

- Continúa el mismo mensaje del anuncio: mismo gancho, misma imagen, misma oferta.
- Nada inventado: ni testimonios, ni ventas, ni calificaciones, ni contadores, ni "quedan 3", ni temporizadores, ni precios "antes" que no existieron. Sin promesas de ingresos.
- Botón = verbo + lo que recibe ("Quiero mis 120 etiquetas"), la misma frase en toda la página.
- Texto de lectura ≥ 16 px (etiquetas cortas ≥ 14 px); botones ≥ 52 px de alto a todo el ancho.
- Pie: aviso de producto digital, privacidad, términos y contacto (lo pide la ley en casi todos los países).
- Píxel: en Kachin-Go lo pone la tienda. En otra plataforma, el código va en `codigo_extra` de `datos.json`; el evento de compra (`Purchase`) nunca va en la página de venta, lo manda la plataforma de pago.

## Revisión antes de entregar

1. **Técnica (Playwright, en la nube):** capturas a 390×844 y 320 px de ancho, página completa. Debe cumplir: botón visible sin bajar, nada se sale a lo ancho (`scrollWidth` = ancho), barra fija aparece al bajar y no tapa nada, 0 errores en consola.
2. **Lado a lado con la referencia:** ¿mismo orden y mismo ambiente? Si no se parece en estructura, se corrige.
3. **Calidad** (`calidad_anti_ia.md`): reglas una por una + puntaje. Cero problemas graves.
4. **Clienta escéptica:** léela como una clienta apurada, con el celular en una mano y desconfiada: ¿en 5 segundos sabe qué es, cuánto trae y cómo comprar? ¿Algo le huele a mentira?

## Entrega

Capturas de celular + puntaje + lista de lo que se corrigió.

**Pregunta al final:** ¿la apruebas o qué cambio?
