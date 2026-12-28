---
name: como-tu-referencia
description: Edita un video nuevo con el mismo estilo de un video de referencia que da el usuario (un archivo o un enlace de TikTok, Instagram o YouTube). Mide la referencia (cada cuánto corta, cómo se mueve la cámara, sus letras, sus colores, su voz y su música), la mira y arma el del usuario con sus tomas, sus fotos o material hecho con IA. Úsala cuando digan «edita como este video», «hazme uno igual a este», «copia este estilo de edición» o suban un video de ejemplo.
---

# Edita como tu referencia

Escribes **un archivo** (`montaje.json`: qué se ve y qué se dice en cada plano) y corres **un comando** (`hacer.py`), que
pone la voz, los cortes, la cámara, las letras, el color, la música y la portada, y lo compara con la referencia.
`<skill>` es esta carpeta; `<base>`, `video-base`. Los scripts van con el `python` del sistema y desde la carpeta del
video (la de la línea `Carpeta:`). **No escribas código ni cambies el kit**: si algo no cabe en `montaje.json`, dilo.

## Qué se copia y qué no

El usuario quiere que se vea **igual de editado**, y eso es: la estructura (qué pasa primero, qué después), cada cuánto
cambia la imagen, el encuadre y los movimientos, las transiciones, la letra, el tamaño, el color y la entrada de los
subtítulos, los títulos, el color de la imagen, el ritmo de la voz y el tipo de música.

De la referencia **no entra nada suyo** en el video nuevo: ni sus tomas, ni su cara, ni su voz, ni su canción, ni su
guion, ni su marca o su usuario. Lo que se dice es del usuario. Si pide usar algo de ella, dile en una línea por qué no
(las redes lo bajan y es de otra persona) y ofrécele hacer lo equivalente con lo suyo.

## Pasos

1. **La referencia.** El mensaje trae `Referencia: <carpeta>`: ya está estudiada. Si en vez de eso trae un archivo o un
   enlace, estúdiala: `python -B -X utf8 <skill>/scripts/estudiar.py <video o enlace> referencia`. Lee su `ficha.json`
   (`dice`, `ritmo`, `camara`, `transiciones`, `letras`, `voz`, `musica`, `planos`) y **mira** `hoja.jpg`, `gancho.jpg`,
   `letra.jpg` y `pasos.jpg` (cada cambio, cuadro por cuadro: ahí se ve cómo pasa de una toma a otra y cómo entra cada
   letra, tarjeta o dibujo; si falta, `estudiar.py --pasos <carpeta>`). De `pasos.jpg` sale lo que hace que se vea «igual»:
   anota de cada cambio qué se mueve, hacia dónde y en cuántos cuadros. Si la ficha no trae `mirada`, escríbela tú dentro de `ficha.json` (lo que no se mide, solo se ve):

   ```json
   "mirada": {
     "formato": "Una persona habla a cámara y cada frase se cubre con una captura o una toma",
     "estructura": ["0-3 s: pregunta que engancha, cara de cerca", "3-20 s: tres pasos, cada uno con su número", "20-26 s: resultado y pedido"],
     "tomas": "persona a cámara en la calle; pantallas de celular; manos",
     "portada": "bold white condensed headline over a close-up face, one yellow word",
     "estilo": {
       "letra": "Montserrat",
       "acento": "#ffe600",
       "subtitulos": { "modo": "karaoke", "palabras": 3, "donde": 0.7, "tamano": 0.062, "color": "#ffffff", "resalta": "#ffe600", "caja": "palabra", "borde": "#000000", "grosor": 0.14, "sombra": 0.5, "mayusculas": false, "entra": "pop" },
       "titulos": { "letra": "Anton", "tamano": 0.12, "mayusculas": true, "color": "#ffffff", "acento": "#ffe600", "entra": "sube" },
       "transicion": "destello", "cada_transicion": 3,
       "color": { "grano": 0.06, "vineta": 0.2 }
     }
   }
   ```
   Lo que la ficha ya midió (altura de las letras, cámara, transición, color) no hace falta repetirlo: escribe solo lo que
   ves distinto. Listo cuando puedes decir en dos frases cómo está hecha.
2. **Lo del usuario.** De qué va el suyo y con qué material: lo que adjuntó va primero. Si no mandó material, se hace con
   IA y con lo que diga la línea `Imágenes:` (con ChatGPT, todas juntas: `<base>/FLOW.md`), y los que piden movimiento,
   con `generar_video` y la línea `Clips:` (Gemini da 10 s por clip y no gasta créditos). Las tomas de la referencia
   dicen **qué tipo** de imagen va en cada momento, no cuál. Si falta de qué va el video, pregúntalo en una sola línea.
3. **`montaje.json`.** Con la misma estructura y el mismo ritmo de la referencia: si ella cambia cada 1,5 s, el tuyo
   también. Reparte lo que se dice en frases cortas, una por plano.
4. **Comprobar:** `python -B -X utf8 <skill>/scripts/hacer.py --revisa` dice todo lo que falla y lo que se aleja de la
   referencia; luego `--fotos` deja un cuadro por plano en `revision/fotos/`: míralos y corrige encuadres y textos.
5. **Hacerlo**, de fondo: `python -B -X utf8 <skill>/scripts/hacer.py` con `--studio <Voz>` si el mensaje trae `Voz:` de
   AI Studio, `--audio <archivo>` si la grabó él (o es la de `generar_voz`), `--imagenes chatgpt` (o el modelo de Flow) si
   trae la línea `Imágenes:`, y `--pista <archivo>` si dio su música. Termina en `✓ listo`.
6. **Comparar.** Mira `revision/comparado.jpg` (arriba la referencia, abajo el tuyo) y la tabla. Si a simple vista no
   parecen del mismo editor, cambia **lo que más se note** (letra, ritmo, encuadre, color) y repite el paso 5 una vez:
   la voz y el material no se rehacen. Entrega el video, la portada, en qué se parece y, si algo no se pudo igualar, qué.

## Si lo que pide es una serie, una novela, una película o un anime

Un guion con escenas, personajes y diálogos («Capítulo 1», «Escena 3») no se edita como un video de cortes rápidos: sale una
sucesión de fotos con letras gigantes. Trabaja con la skill `serie-pelicula` (lee su `SKILL.md` y sigue sus pasos en esta misma carpeta):
ahí los personajes se mueven, se hablan y las letras son pequeñas. De la referencia toma solo el color, la luz y el ritmo de sus
momentos de acción. Díselo al usuario en una línea.

## Con tu cara: la línea `Rostro:`

`Rostro: <carpeta>` quiere decir que quien sale es el usuario. Su `rostro.json` dice qué se ve en cada foto (`frente`, `lado`,
`cuerpo`, `manos`) y si hay un `video` suyo. Sin la línea, no sale nadie real: ni él, ni el de la referencia.

- **Primero lo suyo tal cual.** Si su video sirve para un plano (habla a cámara, sonríe), va ese, recortado y con el color de
  la ficha: ninguna IA lo iguala.
- **Las demás tomas, con ChatGPT:** en `imagen_chatgpt.py --lista`, `refs` lleva hasta 4 fotos suyas (la de frente y la de lado
  siempre; la de cuerpo o la de manos si se ven). El pedido dice: *the man/woman in the reference photos, same face, same age, same
  skin, same features, do not beautify or change the face*; y luego el lugar, la ropa, el peinado, la luz y el encuadre del plano de la
  referencia. Haz una, compárala con su foto y, si no es él, repítela antes de pedir las otras.
- **Las que hablan o se mueven, con Gemini:** la imagen aprobada va de `primerCuadro` de `generar_video`, y lo que dice, entre
  comillas en el pedido (unas 20 palabras por clip). La boca se mueve con su propia voz: si en el video narra la voz clonada del
  usuario, pide el clip sin hablar y deja la voz encima.
- **Se cambia** la ropa, el peinado, la luz, el color y el fondo. **No se cambia** su cara, su cuerpo ni su edad, y no se le pone en un
  sitio famoso, con otra persona real ni con un logro (dinero, ventas, premios) que no te contó: lo dice él, con sus datos.
- La voz es la de la línea `Voz:`: la suya clonada si la eligió. Para que vaya al ritmo de la referencia, apunta a su
  `voz.palabras_por_minuto` con frases más cortas o más largas, no acelerando el audio más de un 12 %.

## montaje.json

```json
{
  "referencia": "<la carpeta de la línea Referencia>",
  "formato": "vertical",
  "voz": "guion",
  "portada": { "texto": "Vende mientras|*duermes*", "plano": 0 },
  "estilo": {},
  "planos": [
    { "ve": "material/cara.mp4", "desde": 2.4, "dice": "Esto me hizo vender *dormida*.", "mueve": "golpe" },
    { "ve": "material/ventas.jpg", "dice": "Tres ventas antes del desayuno.", "marco": "tarjeta", "fondo": ["#101820", "#1d3557"], "textos": [{ "texto": "3 *ventas*", "y": 0.16 }] },
    { "marco": "color", "fondo": "#ffe600", "dura": 0.8, "textos": [{ "texto": "¿Cómo?", "y": 0.5, "color": "#111", "tamano": 0.2 }] }
  ]
}
```

- **`voz`**: `guion` (una voz narra lo que dicen los planos; cada plano dura lo que se dice en él), `planos` (se oye la de
  las tomas del usuario; cada plano lleva `desde` y `dura`) o `no` (música y letras; `dura`, o lo que dura ese plano en la
  referencia, y los cortes caen en el compás).
- **Un plano**: `ve` (imagen o video, desde la carpeta del video), `desde` (segundo donde empieza la toma), `dice`
  (`*así*` va en el color de acento), `dura` (solo sin voz o como respiro), `velocidad`, `zoom`, `foco` (`{x, y}` de 0 a 1:
  hacia dónde mira; la cara, nunca cortada), `oscurece` (0 a 1).
- **`mueve`**: `quieto`, `acerca`, `aleja`, `golpe` (entra de un golpe de zoom), `pasea`, `mano`, o `{ "tipo", "por_segundo",
  "hacia" }`. Sin él, el de la referencia.
- **`marco`**: `lleno`, `ajustado` (entera, con ella misma borrosa detrás: una toma horizontal en un vertical), `tarjeta`
  (redondeada sobre un `fondo`), `partida` (`ve` y `ve2`, dos a la vez) o `color` (solo `fondo` y `textos`).
- **`transicion`** (la que lo trae): `corte`, `destello`, `negro`, `barrido`, `zoom`, `fundido`, `papel` (la hoja se rasga)
  o `bola` (una bola de papel se abre). Sin ella, las de la
  referencia, con su frecuencia.
- **`textos`**: `texto` (`|` parte el renglón, `*así*` el acento), `x`, `y`, `tamano`, `letra`, `color`, `acento`, `caja`,
  `mayusculas`, `cursiva`, `peso`, `entra` (`pop`, `sube`, `lado`, `tecleo`, `nada`), `giro`, `desde`, `dura`. Con `caja`, su
  `forma`: `pildora` o `circulo`.
- **`formas`**: `tipo` (`tarjeta`, `circulo`, `linea`), `x`, `y` (su centro), `ancho`, `alto`, `color`, `redondo`, `borde`,
  `grosor`, `sombra`, `entra` (`sube`, `baja`, `nada`), `desde`, `dura`: la tarjeta blanca donde va un dato, el círculo de un
  número. Van debajo de las pegatinas y los textos.
- **`grupo`** (`sube`, `baja`, `pop`, `lado`): formas, pegatinas y textos del plano entran juntos, como una sola pieza.
- **`fondo`**: un color, dos (degradado) o una cuadrícula con luz: `{ "cuadricula": "#d8d8d8", "color": "#8d8d8d", "luz": "#fff" }`.
- **`subtitulos: false`** los quita en un plano que ya trae su letra.
- **`pegatinas`**: `ve` (PNG o JPG del usuario), `x`, `y`, `ancho`, `giro`, `flota`, `redondo`, `entra`, `desde`, `dura`. El
  logo de otra marca es el suyo de verdad (de su página o de la tienda de apps), nunca uno dibujado, y solo para compararla
  con datos ciertos o recomendarla.
- **`estilo`** cambia lo de la ficha solo en este video. Letras: Montserrat, Poppins, Inter, Oswald, Anton, Bebas Neue,
  Archivo Black, Luckiest Guy, Permanent Marker, Caveat (a mano), DM Serif y Playfair (cursiva elegante), Mono: elige la
  más parecida. `subtitulos.modo`: `palabra` (una a una), `karaoke` (la frase, y se enciende la que se dice), `frase`,
  `crece` (se van sumando) o `no`; `caja`: `ninguna`, `palabra`, `bloque`. Además `barra` (`arriba` o `abajo`), `firma`
  (el usuario de quien publica), `musica` (`{ "bpm" }` o `false`) y `efectos` (`false` los quita).

## Formato

JARVIS manda `Formato: vertical` (1080×1920) o `Formato: horizontal` (1920×1080, para YouTube) y va en `formato`; sin
la línea, el de la referencia. Si no coincide con ella, el estilo es el mismo y cambia el encuadre: en horizontal, las letras van más abajo
(`donde: 0.86`) y dos cosas pueden ir lado a lado (`partida`); en vertical, nada importante en el 15 % de arriba ni en el
25 % de abajo, que los tapa la app.
