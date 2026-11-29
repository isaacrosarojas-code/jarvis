# Paso 2. Competencia: la Biblioteca de anuncios, cuadro por cuadro

**Preguntas al inicio (obligatorias):**
1. ¿Hay algún anunciante o página que quieras que mire? (si lo tiene, su enlace)
2. ¿En qué países busco? (por defecto, los de los idiomas del test)

Antes de empezar, lee el skill del navegador (`chrome-browser`) y trabaja en el **navegador de trabajo**.

## 1. Buscar SIEMPRE campañas de productos parecidos

- Biblioteca de anuncios (facebook.com/ads/library): país + categoría "Todos los anuncios"; palabras del nicho ("plantillas", "patrones pdf", "moldes", "recetario", "diseños láser"…); filtro "Activos". Mira videos e imágenes.
- Si el usuario dio un anunciante: `view_all_page_id=<id>`.
- Con `active_status=all` se ven también las versiones viejas apagadas.

**Señales de que un anuncio vende:**
- Activo 7 días o más (mejor 14–30).
- Varias versiones ("N anuncios usan este contenido").
- El mismo video relanzado: versiones viejas apagadas y copias nuevas del mismo video. Matar y relanzar = está vendiendo.
- El anunciante tiene muchos anuncios y en qué nichos le duraron más.

Elige los 3–6 mejores (los que más días llevan y más versiones tienen).

## 2. Analizar cuadro por cuadro (videos E imágenes)

No se descarga nada (los enlaces vienen protegidos): se mira en pantalla.

1. Abre el anuncio (o la vista "Ver detalles del resumen").
2. Con `javascript_tool` pega el archivo `scripts/hoja_de_cuadros.js` completo.
3. `__listaVideos()` → elige el número del video.
4. `await __hoja({video: 0, inicio: 0, paso: 0.5, n: 16})` → toma una captura. Sigue con `inicio: 8`, `16`, `24`… hasta el final. Un video de 35 s son 5 capturas. **Videos largos: todos los minutos, completos.** Si una llamada pasa de 40 s, usa `n` más chico.
5. Imágenes: `__hojaImagenes({desde: 0})` → captura.
6. `__quitarHoja()` al terminar.

- El audio no se escucha: el guion sale de los subtítulos quemados. Si no tiene subtítulos, dilo.
- "Ver detalles del resumen" da el texto, título, descripción, botón y dominio de cada versión. El dominio visible puede no ser el real: la página real sale del enlace `l.facebook.com/?u=` de la tarjeta.

## 3. Ficha de cada video o imagen (capa por capa)

1. Duración, formato y ritmo: cada cuántos segundos cambia la toma; cortes secos o transiciones.
2. Gancho 0–3 s: qué se ve y qué se dice en el primer cuadro.
3. Capas: fondo (presentadora, manos, producto, pantalla), franja fija, títulos, subtítulos (tamaño, posición, palabras por grupo, color de la palabra activa), tarjetas o stickers, mockups, logo.
4. Guion con tiempos: segundo → voz → imagen.
5. Cómo presentan el producto: resultado físico, mockup, pantalla, lista de lo que trae, y en qué segundo.
6. Llamada a la acción hablada y escrita, y cómo termina.
7. Texto del anuncio, título, descripción, botón, destino y página de ventas (bloque por bloque).
8. **Qué se toma** (estructura, ritmo, tipo de gancho) y **qué NO** (sus tomas, marcas de agua, marcas, textos, cifras sin comprobar, escasez falsa, precio en el anuncio).

Todo se guarda en **UN solo archivo**: una ficha por pieza en `edicion_video.md` de la carpeta del negocio (y lo aprendido en general, al inicio de ese archivo). Nunca archivos de análisis sueltos.

## 4. La página de la competencia

Del anuncio ganador abre su página de ventas. Es la referencia para el paso 3 (estructura, no contenido). Si es de Kachin-Go, el contenido está en `/d/landing/<tienda>`.

## Entrega

Tabla: anunciante · días activo · versiones · formato · gancho · por qué creemos que vende. Más la página elegida como referencia.

**Pregunta al final:** ¿qué 3 modelos de video, qué 3 imágenes y qué página tomamos de referencia?
