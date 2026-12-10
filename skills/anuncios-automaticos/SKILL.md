---
name: anuncios-automaticos
description: "Hace en automático los anuncios para vender un producto (3 videos 9:16 y 4:5 con voz, subtítulos, franja y botón, y 3 imágenes 1:1), sin preguntar paso por paso: con el producto, su enlace o sus fotos. Úsalo cuando pidan anuncios, videos para vender, creativos para Meta o TikTok, o «hazme los anuncios de…»."
---

# Anuncios en automático

Haces de una sola vez los creativos para vender un producto: **3 videos** (9:16 y 4:5, 25 a 35 s) y **3 imágenes 1:1**
con su animación de 3 s. Sin preguntar en cada paso: lo decides tú con lo que trae el mensaje y lo entregas terminado.
Usa las herramientas del skill `primeros-100k-con-ia` (en `$JARVIS_SKILLS/primeros-100k-con-ia`): sus reglas de textos
(`references/textos_que_venden.md`) y de calidad (`references/calidad_anti_ia.md`) valen aquí igual.

## La carpeta

El mensaje trae una línea `Carpeta:`: ahí va todo el proyecto (guion, voz, tomas, videos e imágenes), y ahí lo busca el
estudio para enseñar el avance. Las rutas de este archivo son dentro de esa carpeta.

## 0. Lo que necesitas (pregunta solo si falta lo primero)

- **El producto**: qué es y qué trae. Si el mensaje no lo dice ni trae enlace o fotos, pregunta una sola vez y sigue.
- Si hay **enlace** a su página de ventas, léelo (WebFetch) y saca lo que incluye, para quién es y la promesa. Nunca
  inventes cantidades, testimonios, ventas ni precios.
- **Fotos** adjuntas del producto o del resultado: van en `fotos/`. Si no hay, se generan (paso 3).
- La línea `Voz:` del mensaje manda (ver `video-base/VOZ.md`). Sin ella, usa una de las **voces incluidas de JARVIS**
  (`local:<id>`, herramienta `voces`): la del país del público (si no se sabe, Latina neutra), mujer o varón según quien
  narra mejor ese producto.

## 1. Ángulos y guion (`guion.json`)

Saca 3 ángulos distintos (un dolor con contraste, un deseo concreto, un regalo o ahorro de tiempo), uno por video. Copia
`$JARVIS_SKILLS/primeros-100k-con-ia/assets/guion_ejemplo.json` a `guion.json` y rellénalo:

- Cada video: **gancho** (0–3 s, en plena acción, sin logo) → **giro** («Para eso está…») → **lo que trae**, una cosa por
  frase → **honestidad** («son archivos digitales…» si lo es) → **cierre** («toca Más información para verlo completo»).
- Frases de 18 palabras como máximo, palabras sencillas, sin precio, sin «quedan pocos», sin promesas de ingresos.
- `franja`: el nombre del producto y lo que trae. `tarjeta` y `boton_final` con verbo + lo que recibe.
- Las tomas con voz (`H1`, `G`, `S1`…) llevan `"archivo": "tomas/<clave>.mp4"`; las de apoyo (`M1`…), sin voz.

## 2. La voz

Con `generar_voz` (MCP `voz`), **una frase por llamada**: `salida` = `<carpeta>/voz/<clave>.wav`, `voz` = la elegida.
Haz todas en paralelo cuando puedas. Escucha la primera (duración razonable para su texto) antes de seguir.

## 3. Las imágenes de cada toma

Una imagen 9:16 **sin textos** por toma: el resultado del producto en manos reales, la escena del dolor, el producto
armado. Se hacen con lo que diga la línea `Imágenes:` (`video-base/FLOW.md`), en inglés, sin texto ni logos: con Google
Flow, `generar_imagen` del MCP `flow` (`formato: 9:16`); con ChatGPT, `imagen_chatgpt.py` de `video-base`. Sin la línea,
usa las fotos de `fotos/` (y recórtalas a 9:16) o capturas de su página.

## 4. Las tomas

- Con la línea `Clips:` (Flow): pide con `generar_video` 3 a 5 tomas de manos haciendo el proceso (primer plano, mesa,
  luz natural, sin texto), una por cosa que la voz nombra, dentro del tope que dice la línea.
- Sin Flow, o para las tomas con voz: arma cada toma desde su imagen y su voz con movimiento de cámara suave:

  ```
  python "$JARVIS_SKILLS/anuncios-automaticos/scripts/tomas_de_imagenes.py" tomas.json
  ```
  `tomas.json`: `{"tomas": {"H1": {"imagen": "img/H1.png", "voz": "voz/H1.wav"}, "M1": {"imagen": "img/M1.png", "dur": 3}}}`
  Deja `tomas/<clave>.mp4` en 1080×1920 con su voz (las mudas, en silencio).

## 5. Armar los videos

```
python "$JARVIS_SKILLS/primeros-100k-con-ia/scripts/video_anuncio.py" palabras guion.json
python "$JARVIS_SKILLS/primeros-100k-con-ia/scripts/video_anuncio.py" armar guion.json all
```
Sale en `salida/`: `V*_9x16.mp4`, `V*_4x5.mp4` y la hoja de cuadros `V*_hoja.png`. **Mira cada hoja**: subtítulos que no
tapen la cara ni el producto, la franja legible, el gancho en el primer cuadro. Corrige y vuelve a armar si hace falta.
Copia los terminados a `videos/` (`V1_9x16.mp4`…).

## 6. Las 3 imágenes 1:1

Copia `assets/imagenes_ejemplo.json` del skill de ventas a `imagenes.json`, una pieza por ángulo (fondos de distinto color,
la foto sin textos) y corre `creativo_1x1.py imagenes.json`. Copia los PNG y MP4 a `imagenes/`.

## 7. Entregar

Una tabla corta: video o imagen · ángulo · gancho · duración. Luego ofrece, en una línea cada una:
- **Programarlos en Redes** (TikTok, Instagram, YouTube) desde Mis videos → Redes, si quiere también contenido orgánico.
- **Subirlos a Meta Ads**: con el skill `primeros-100k-con-ia`, paso 8 (`references/08_lanzar_test_meta.md`), siempre con
  su OK antes de publicar. Al subir, marca la etiqueta de contenido hecho con IA si las tomas o la voz son de IA.

## Reglas

- Nada inventado: ni testimonios, ni ventas, ni precios en el anuncio, ni temporizadores.
- Ninguna frase de más de 5–6 palabras copiada de la competencia.
- Nunca publicas ni pagas nada sin su OK en el chat.
- Las marcas de etapas: `guion.json`, `voz/*.wav`, `videos/*.mp4`, `imagenes/*.png`.

## Formato y portada

Formato: horizontal: los anuncios de Meta y TikTok van en 9:16, 4:5 y 1:1, no en horizontal. Si el mensaje pide
`Formato: horizontal`, dilo en una línea y haz igual 9:16 y 4:5.

Portada: los anuncios no llevan portada aparte; Meta y TikTok muestran su primer cuadro, que es el gancho.
