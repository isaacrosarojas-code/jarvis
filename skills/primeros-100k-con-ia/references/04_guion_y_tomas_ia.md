# Paso 4. Guion y tomas de IA (presentadora que habla + manos)

**Preguntas al inicio (obligatorias):**
1. ¿Cómo es la presentadora? (edad, estilo, lugar; o una que ya usamos)
2. ¿Con qué herramienta: Gemini, Flow u otra?
3. ¿Qué 3 ganchos? (uno por ángulo aprobado)
4. ¿En qué idiomas se graba la presentadora?

## Palabras

Una **toma** es un clip de IA de ~8 s. Un **video** pega 4–8 tomas. Para 3 videos hacen falta 8–10 tomas: 3 ganchos + giro + lista + honestidad + cierre de la presentadora, y 4–6 tomas de manos. Las tomas de manos sirven para todos los idiomas; la presentadora se genera otra vez en cada idioma.

## El estándar

Videos de 30–40 s con **una presentadora constante que habla** (la misma en todas las tomas y en los 3 videos), su voz, **tomas de manos haciendo el proceso** (estilo "satisfactorio": doblar, pegar, envolver, armar), fotos reales del producto, subtítulos karaoke y música suave. Solo imágenes + rótulos, sin voz, rinde mucho menos.

## 1. Ficha del personaje (siempre igual)

Un bloque en inglés que se copia **idéntico** en cada prompt:

```
CHARACTER — <NAME>: <age>, <skin>, <hair: color, length, style>, <earrings>, <outfit with exact colors>, standing in <place related to the niche, product visible in the background>, medium shot at eye level, 9:16 vertical.
```

Presentadora o narradora: **nunca clienta falsa** ni historia en primera persona inventada; nada de niños ni bebés hechos con IA. Si el usuario da una foto, "similar overall appearance to the reference image, same outfit" (parecido general, nunca copiar la cara de una persona real).

## 2. Guion por frases (sándwich)

| Parte | Quién | Ejemplo de estructura |
|---|---|---|
| Gancho (2 tomas) | Presentadora | Dolor con contraste: "¿Te pasa que…? … pero al final…". O problema concreto: "Si te cuesta…, empieza por…". 3 ganchos distintos (H1–H3), uno por video y ángulo |
| Giro | Voz sobre manos | "Para eso está <nombre del pack>." |
| Lista | Voz sobre manos | Lo que trae, **una cosa por toma**: lo que se nombra se ve en ese segundo |
| Personalizar | Voz sobre manos | "con tu logo, tus colores y tus textos" |
| Honestidad | Presentadora o manos | "Son archivos digitales para que los imprimas y armes tú." |
| Cierre | Presentadora con el producto armado en la mano | "Si quieres dejar de <dolor>, toca el botón de abajo para ver todo." |

- Una frase exacta por toma, máximo ~18 palabras (Gemini) o ~22 (Flow).
- Densidad: 2,5–3 palabras por segundo, cero relleno, cero presentación ("hola, soy…").
- Cifras concretas y reales ("120 etiquetas", no "muchas").
- **Política de Meta:** el gancho habla de una situación ("Cuando te piden 20 regalos para mañana…"), no afirma algo personal de quien mira (nada de "¿Tienes deudas?" o "¿Sufres de…?"). Ver `textos_que_venden.md` sección 8.

## 3. Prompts

Primera toma de la presentadora:
```
Generate a realistic video. <CHARACTER block>. She looks at the camera and speaks naturally in Spanish with a neutral Latin American accent. Natural lighting, smartphone vlog style, 9:16 vertical. No subtitles, no text on screen, no music. She says exactly: "<frase>"
```
Siguientes (en el MISMO chat de Gemini):
```
Same character, same place, same lighting and camera as the previous video. <CHARACTER block>. <acción nueva opcional>. No subtitles, no text on screen, no music. She says exactly: "<frase>"
```
En otro idioma: cambia "speaks naturally in <idioma> with a <país> accent" y la frase en ese idioma.

Tomas de manos (sin cara):
```
Close-up top-down shot of a woman's hands <acción continua con el producto físico> on a <wooden / marble> table, natural window light, smooth continuous motion, 9:16 vertical, no text, no logos, no brand names.
```

## 4. Generar

**Gemini** (navegador de trabajo): + → Más herramientas → Crear vídeo; formato vertical; sin "estilo". Todas las tomas en el mismo chat. Una a la vez (1,5–3 min). Si el botón se queda en ■, recarga el chat.
- Límite diario: unas 4–5 tomas; después avisa "No puedes crear más vídeos…". En la noche suele haber "mucho tráfico": **las tomas se hacen en la tarde**; si no alcanzan, en 2 días. Avísale al usuario con esa cuenta.
**Cuántos días toma** (con ~4–5 tomas por día en Gemini): 1 idioma ≈ 2 tardes (8–10 tomas); cada idioma más ≈ +1 tarde (solo la presentadora: 5–6 tomas). 5 idiomas ≈ 6 tardes. Díselo al usuario al inicio y ofrécele empezar con 2–3 idiomas o usar también Flow. Los videos de Gemini suelen pedir un plan de pago.

**Flow** (flow.google.com): segunda opción. Mira los créditos antes (8 s ≈ 12 créditos) y díselos al usuario antes de gastar. Modelo: el que la pantalla muestre como actual.
**Otra herramienta:** la que el usuario use; mismos prompts.

## 5. Descargar (en silencio)

Pasa el mouse sobre el video → "Descargar". Con la opción de preguntar apagada (paso 0), baja a Descargas sin ventana. Vigila la carpeta, ordena por hora y renombra a `creativos/<producto>/tomas/<clave>.mp4` (claves: H1, H2, H3, G, S1, S2, CTA, M1…). Revisa cada toma: ¿es la misma presentadora?, ¿dice la frase completa?, ¿la boca va con la voz? Si no, se repite esa toma.

## 6. Voz

La voz es el audio de las tomas. Si el usuario quiere otra voz (ElevenLabs u otra), solo con su OK (gasta créditos) y con la licencia comercial al día.

## Entrega

Tabla del guion (clave · quién · frase · toma lista sí/no) + las tomas.

**Pregunta al final:** ¿alguna toma se repite o cambia?
