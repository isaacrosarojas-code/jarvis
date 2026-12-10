# Kie.ai: todos sus modelos, aparte de Google Flow

Si el usuario puso su llave de Kie.ai (Opciones → Integraciones → Kie.ai), el MCP `kie` (en Claude, `mcp__kie__…`) genera
con cualquier modelo de Kie: video (Veo, Seedance, Kling, Wan, Hailuo…), imagen (Nano Banana, Seedream, GPT Image,
Flux…), música (Suno), voces (ElevenLabs) y más. No usa las cuentas de Google: va aparte de Flow. **Cobra del saldo de
Kie del usuario, que es dinero** (200 créditos ≈ 1 dólar).

## Las herramientas

1. `modelos_kie` (`buscar`, `tarea`): qué modelos hay y el id con que se piden.
2. `ficha_kie` (`modelo`): qué pide su `input`. Léela antes de pedir un modelo que no conoces: cada uno llama distinto a
   sus campos.
3. `precios_kie` (`buscar`): cuánto cuesta, por imagen, por video o por segundo, según la resolución.
4. `generar_kie` (`modelo`, `input`, `salida`, `tope`): lo pide y deja el archivo en `salida` (ruta absoluta con extensión;
   si Kie da otra extensión, se usa la suya). Donde el `input` pida la dirección de una imagen, un video o un audio, pon
   la ruta absoluta del archivo: JARVIS lo sube. Si da varios (la música da dos), van al lado, con `-2`, `-3`.
5. `estado_kie`: con `id`, espera lo pedido; sin él, el saldo, lo gastado hoy y el límite del día.

Tarda de segundos (imagen) a varios minutos (video). Si no acabó en 40 s, sigue con lo que no lo necesita y espéralo con
`estado_kie`: **no lo pidas otra vez**, cobraría dos veces. Lo que no depende de lo anterior pídelo seguido.

## Lo que cuesta

- Antes de pedir, JARVIS calcula lo más que puede costar con la tabla de Kie y no lo pide si pasa del `tope` (sin él,
  30 créditos ≈ 0,15 dólares). Pasa siempre la `resolution` y la `duration`: sin ellas se calcula con la más cara.
- Si la tabla no tiene ese modelo, no se pide sin un `tope` dicho: míralo con `precios_kie`.
- Además, el día tiene un límite (400 si el usuario no puso otro). Si se llega, díselo: él lo sube en Opciones.
- No subas el tope sin que el usuario lo acepte. La línea `Clips:` o `Imágenes:` que eligió ya trae el suyo.
- Antes de un lote, `estado_kie` sin `id`: dile al usuario cuántos son, cuánto cuestan y si alcanza el saldo. Al acabar,
  dile lo que gastó.

## Cuándo

Cuando el usuario lo pida (en el chat o con la línea `Clips:` o `Imágenes:` de Kie), cuando el mejor modelo para lo que
se pide está en Kie (música, una voz, un modelo que Flow no tiene) o cuando Flow no puede (sin cuentas o sin créditos).
Lo que Flow hace gratis (sus imágenes) no se paga en Kie sin que el usuario lo pida.

## Las líneas `Clips:` e `Imágenes:` con Kie

Dicen el modelo, parte del `input` y el `tope`. Cada paso de tu skill sale igual que con Flow; cambia cómo se pide:

| Lo de Flow | Veo 3.1 Lite (`veo-3-1`) | Seedance 2.0 Fast (`bytedance/seedance-2-fast`) | Nano Banana (`nano-banana-2`, `nano-banana-pro`) |
|---|---|---|---|
| `prompt` | `prompt` | `prompt` | `prompt` |
| `formato` | `aspect_ratio`: `9:16` o `16:9` | `aspect_ratio` | `aspect_ratio` |
| `primerCuadro` (y `ultimoCuadro`) | `image_urls: [primero, último]` y `generation_type: "FIRST_AND_LAST_FRAMES_2_VIDEO"` | `first_frame_url` (y `last_frame_url`) | — |
| `referencias` | `image_urls` (hasta 3) y `generation_type: "REFERENCE_2_VIDEO"` | `reference_image_urls` (hasta 9) | `image_input` (hasta 10; Pro, 8) |
| Lo demás | `"model": "veo3_lite"` (Fast y Quality ya no están desde el 9 dic 2026), `"duration"` 4, 6 u 8, `"resolution": "720p"` y `"enable_translation": false`, para que lo dicho no se traduzca | `"generate_audio": true`; `duration` de 4 a 15 | `"output_format": "jpg"` |

Nano Banana 2 Lite (`nano-banana-2-lite`) llama `image_urls` a sus referencias y siempre da JPEG. Lo que se dice en el
clip va en el prompt entre comillas, como en Flow.

## Si falla

- **Sin llave:** que el usuario la pegue en Opciones → Integraciones → Kie.ai. Nunca en el chat.
- **Sin saldo:** que recargue en kie.ai.
- **El error dice «Kie no cobró»:** puedes pedirlo otra vez cambiando lo que no aceptó. Si dice que cobró o que no se
  supo, no lo repitas sin decírselo al usuario.
