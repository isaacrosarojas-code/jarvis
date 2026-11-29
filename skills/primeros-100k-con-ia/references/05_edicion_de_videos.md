# Paso 5. Edición de los videos

**Preguntas al inicio (obligatorias):**
1. ¿Música? (suave, de temporada, ninguna; si hay, el archivo debe ser libre para uso comercial)
2. ¿Colores de franja, subtítulos y botón? (por defecto, los de la ficha de marca)
3. ¿Texto del botón final? (verbo + lo que recibe, sin precio)

Antes de editar, lee `edicion_video.md` de la carpeta del negocio (lo aprendido en videos anteriores).

## Cómo se arma (programa `scripts/video_anuncio.py`)

1. Copia `../assets/guion_ejemplo.json` a `creativos/<producto>/guion.json` y llénalo:
   - `tomas`: cada clip (archivo, `voz: true` si habla, `frase` exacta, `inicio` opcional para las mudas).
   - `videos`: el orden de cada video. Los 3 videos comparten giro, lista y cierre; cambia el gancho y el orden de las manos.
   - `franja`, `tarjeta`, `boton_final`, `colores`, `musica`.
2. Corre la prueba la primera vez en la sesión: `python3 <carpeta_del_skill>/scripts/video_anuncio.py --prueba` (~1 min).
3. Tiempos de cada palabra: `python3 <carpeta_del_skill>/scripts/video_anuncio.py palabras creativos/<producto>/guion.json`. Los subtítulos usan SIEMPRE las palabras del guion (bien escritas) con los tiempos de la voz; si la toma no dice la frase, avisa.
4. Arma: `python3 <carpeta_del_skill>/scripts/video_anuncio.py armar creativos/<producto>/guion.json all`.
   - Lee los AVISOS: toma más corta de lo necesario (se congela el último cuadro), franja larga, tramo que no dura lo esperado. Corrige el guion y arma otra vez.
5. Sale en `creativos/<producto>/salida/`: `<V>_9x16.mp4`, `<V>_4x5.mp4` (feed de Instagram) y `<V>_hoja.png`.
6. **Mira la hoja** de cada video (y, si hace falta, cuadros sueltos): revisión de abajo. Corrige el guion y vuelve a armar.

Franja: línea 1 ≤ 34 letras, línea 2 ≤ 48. Botón final ≤ 20 letras por línea (si es más largo, se parte en 2).

El programa ya hace: cortes y recortes de cada frase, tomas de manos debajo de la voz, franja fija arriba (desde y = 300), subtítulos karaoke de 2–3 palabras en MAYÚSCULAS con la palabra activa en color (abajo de y = 1240), tarjeta del producto, botón final, audio a −14 LUFS con pico −1,5 dB, música 21 dB debajo, versión 4:5 recortada desde y = 285 y archivos de menos de 9,5 MB.

## Reglas que sirven para TODO video

**Gancho (0–3 s)**
- Movimiento desde el cuadro 1. Nunca negro, logo, saludo ni plano quieto.
- Lo más impactante primero: puede abrir con un "tráiler" de 3–8 tomas muy rápidas del resultado.
- Una pregunta o un contraste que la clienta reconoce.
- Debe entenderse SIN SONIDO (la mayoría mira mudo): texto grande o imagen que se explica sola.
- Para crear volumen barato: mismo cuerpo, cambiar solo los primeros 3 s.

**Ritmo**
- Rápido al abrir y al cerrar; más lento al explicar.
- Cada coma de una lista = un corte.
- En anuncios, un cambio visual cada 0,6–1,5 s; nunca más de 3–4 s sin que algo cambie.

**Voz e imagen van juntas**
- Lo que se nombra se ve en ese mismo segundo.
- Los textos aparecen un poquito antes de la palabra.

**Persona**
- Sándwich: cara en el gancho y en el cierre; manos o producto en el medio.
- Presentadora de IA: se marca como contenido de IA en Meta.

**Capas (de abajo hacia arriba):** toma → franja fija arriba (producto + lo que trae) → tarjeta del producto (a mitad y al final, 2–3 s) → subtítulos → botón final.

**Zona segura 9:16 (1080×1920):** textos, subtítulos, tarjeta y producto entre y = 288 y y = 1248 px, y entre x = 120 y 888 px. Fuera de eso lo tapa la interfaz de Reels/TikTok.

**Sonido:** voz + música baja; efecto suave en los cortes si el usuario quiere; mezcla −14 LUFS.

**Color:** cálido para la solución; macro y planos cerrados del producto; luz suave. Sin emojis dentro del video (salen como cuadradito).

## Recetas por formato

| Formato | Estructura |
|---|---|
| **A. Anuncio de Meta (20–40 s), 9:16 y 4:5** | 0–3 s gancho (tráiler o pregunta) → 3–8 s dolor con contraste (presentadora) → 8–25 s giro + lo que trae, una cosa por toma, cifra grande → 25–30 s honestidad ("son archivos digitales…") → 30–35 s cierre de la presentadora + botón |
| **B. Imagen 1:1 + animación de 3 s** | Ver paso 6 |
| **C. Reel / TikTok orgánico (15–90 s)** | Gancho visual + texto en 0,5 s; lista o historia; final que invita a ver de nuevo o a comentar; sin venta dura |
| **D. Video de ventas para la página (2:00–2:15)** | Gancho 0–13 s → problema → objeción en boca de la clienta → qué incluye → variedad (planos rápidos) → facilidad → bonos → precio (planos lentos) → garantía → botón. 3 palabras por segundo |
| **F. Demostración en pantalla (20–45 s)** | Ruptura en 3 s (tirar lo viejo) → cada función que se nombra se ve en el celular → corte cada ~1 s → cierre con el producto |

## Revisión antes de entregar (todas en SÍ)

- [ ] Movimiento en el cuadro 1 y gancho en ≤ 3 s que se entiende sin sonido.
- [ ] Lo que se dice se ve en ese segundo; misma presentadora en todo.
- [ ] Nunca más de 3–4 s sin un cambio visual.
- [ ] Al menos una prueba real en pantalla (cifra, vista previa real del producto).
- [ ] Subtítulos sin errores de tildes ni ñ; nada tapado por la interfaz; nada cortado en 4:5.
- [ ] Sonido parejo; música debajo de la voz.
- [ ] 9:16 y 4:5, cada uno < 9,5 MB.
- [ ] Nada inventado, sin precio, sin material ajeno.

## Entrega

Los videos (9:16 y 4:5), copia en `creativos/<producto>/salida/`, tabla (video · ángulo · gancho · duración) y los textos del anuncio (del mismo ángulo, sin precio, sin cifras inventadas; ver `textos_que_venden.md`).

**Pregunta al final:** ¿los apruebas o qué corrijo?

Guarda en `edicion_video.md`: qué se probó y qué gustó (una línea por video).
