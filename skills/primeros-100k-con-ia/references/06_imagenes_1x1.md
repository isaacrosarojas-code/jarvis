# Paso 6. Las 3 imágenes 1:1 (y su animación de 3 s)

**Preguntas al inicio (obligatorias):**
1. ¿Qué dolor o pregunta va en cada imagen? (una por ángulo, los mismos 3 de los videos)
2. ¿Colores de fondo? (uno distinto por imagen; por defecto, tonos de la ficha de marca)
3. ¿Hacemos también la animación de 3 s para Reels e Historias? (recomendado: sí)

## Por qué imágenes

En productos digitales, el anuncio que más dura muchas veces es una **imagen 1:1**: pregunta-dolor grande arriba → foto del RESULTADO al centro → número grande → botón dibujado abajo. Una imagen por dolor, cada una con fondo liso de distinto color.

## Plantilla (1080×1080)

- Arriba (~20 %): pregunta-dolor en 2 líneas, letras negras gruesas enormes. Debajo, opcional, una etiqueta de color ("Para tus pedidos de diciembre").
- Centro (~55 %): foto del **resultado físico** (producto terminado y en uso), luz cálida, fondo liso. Si se ven nombres personalizados, la nota "Ejemplos de personalización".
- Abajo (~25 %): cifra real grande ("120 ETIQUETAS LISTAS") + una línea de qué es ("Pack digital para imprimir") + botón dibujado ("MÁS INFORMACIÓN").
- **Sin precio.** "COMENTA <PALABRA>" en el botón solo en una imagen de prueba y con el OK del usuario (Meta puede castigarlo).
- **Política de Meta:** la pregunta habla de una situación ("¿Te piden 20 regalos para mañana?"), no afirma algo personal de quien mira (nada de "¿Tienes deudas?").

## Cómo se hace

1. **La foto** con Gemini ("Crear imagen") u otra IA del usuario: SOLO la foto, **sin textos**. Prompt: `Photorealistic close-up of <producto terminado en uso> on a <superficie>, warm soft light, plain <color> background, no text, no logos, 1:1.` Descarga en silencio a `creativos/<producto>/fotos/I1.png`.
2. **Los textos los pone el programa** (cero faltas, tildes y ñ exactas, cambio de idioma con solo cambiar el texto):
   - Copia `../assets/imagenes_ejemplo.json` a `creativos/<producto>/imagenes.json` y llénalo.
   - Primera vez en la sesión: `python3 <carpeta_del_skill>/scripts/creativo_1x1.py --prueba`.
   - Arma: `python3 <carpeta_del_skill>/scripts/creativo_1x1.py creativos/<producto>/imagenes.json` → `salida_img/I1_<angulo>.png` y `I1_<angulo>_3s.mp4`.
   - Si un texto no entra (la pregunta en 3 líneas; etiqueta, cifra, línea y botón en 1), el programa se detiene y dice cuál acortar: nunca corta letras en silencio.
   - La animación: zoom lento de la foto (100 → 108 %), la pregunta entra a 0,15 s, la cifra a 0,5 s y el botón salta antes de 0,9 s (queda visible más de 2 s).
3. **Otros idiomas:** un `imagenes_<idioma>.json` con los textos transcreados (no palabra por palabra). Francés y portugués son más largos: el programa achica la letra hasta un mínimo y, si aun así no entra, avisa para acortar.

## Revisión

Hoja con las 3 imágenes juntas: ¿se lee la pregunta en el celular? ¿la cifra es real? ¿se parecen demasiado entre sí? ¿alguna falta? ¿la foto muestra el resultado y no un archivo?

## Entrega

Las 3 imágenes + animaciones y una línea por pieza con lo que dice.

**Pregunta al final:** ¿las apruebas o qué cambio?
