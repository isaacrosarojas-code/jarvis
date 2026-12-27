---
name: en-este-pueblo
description: Hace una historia corta animada en 3D contada en primera persona, de las de «En este pueblo todos… menos yo», vertical (TikTok, Reels, Shorts) u horizontal (YouTube). Un narrador y sus vecinos, muñecos de juguete con cara, viven una regla rara del pueblo en 7 lugares y unas 35 tomas por minuto, con sus voces, subtítulos palabra por palabra, música y un final que deja una duda. Se dibuja entera en la computadora, sin gastar créditos de imágenes ni de video. Úsala cuando pidan una historia viral, un cuento con giro, «en este pueblo…», un video para que crezca la cuenta sin vender, o cuando el piloto pruebe un ángulo de historia.
---

# En este pueblo

Escribes **dos archivos** y corres **un comando**: `guion.md` (lo que se dice) y `momentos.json` (qué se ve en cada
palabra). El director (`kit/director.js`) pone el pueblo, la gente, la cámara, la luz, los subtítulos, la música y los
efectos, y `scripts/hacer.py` hace las voces y el render. **No escribas código ni abras el kit.** No pide imágenes, clips
ni llaves: si el mensaje trae `Imágenes:` o `Clips:`, no se usan.

`<skill>` es esta carpeta. Los scripts van con el `python` del sistema, desde la carpeta del video (la línea `Carpeta:`;
sin ella, `pueblo-<tema>`).

## Para qué es

Para que un desconocido **se quede hasta el final y se la mande a alguien**. No vende: ni nombra la marca, ni explica una
función, ni pide comentar, seguir o entrar a un enlace (`hacer.py` lo rechaza). Quien se queda con ganas entra al perfil.
La marca del producto sale sola en el letrero de una tienda del pueblo. Solo con `"vende": true`, y si el usuario lo pide
en su mensaje, se puede nombrar.

## La historia: lo único que importa

Un video así vive o muere por el guion. Escríbelo en este orden y no pases al montaje hasta que cumpla todo.

1. **La regla, en la primera frase** (16 palabras como mucho), dicha como lo más normal del mundo: «En este pueblo todos
   venden algo por internet. Todos, menos yo.» Se entiende sin haber visto nada antes, y uno ya quiere saber por qué.
   Una regla buena se puede **ver** (se dibuja con gente y cosas), tiene un costo y nadie la explicó todavía.
2. **Tres ejemplos que se ven**, en los primeros 12 segundos, cada uno más exagerado que el anterior. El tercero da risa o
   miedo. En uno de ellos va **la pista** de la vuelta, contada de pasada, como si no importara.
3. **Lo que está en juego.** Un plazo, un castigo o alguien a quien perder: «El domingo, quien no venda nada, se va del
   pueblo». Sin esto no hay historia, hay una lista.
4. **Prueba y falla**, dos o tres veces, rápido y con ritmo («Probé cocinar. Se quemó.»).
5. **El momento bajo**, más lento, de noche o a solas: el corazón de la historia (una amistad, la vergüenza de no servir,
   alguien que sí te vio). Una sola emoción por historia.
6. **La vuelta**: la pista de antes era la respuesta. Quien mira dice «¡claro!», no «¿qué?».
7. **El remate**, y se corta. Una de tres: una duda que inquieta («Somos cuarenta. Y se vendieron cuarenta y uno.»), la
   primera frase otra vez con otro sentido, o la consecuencia más graciosa. **Nada después**: ni moraleja, ni
   explicación, ni una pregunta al público.

Lo que mata la retención, y no se hace: empezar saludando o explicando; una regla vaga; que un personaje explique lo que
ya se vio; frases largas; dos escenas iguales; un final feliz sin nada raro; que huela a anuncio.

**Cómo se escribe**: primera persona, pasado o presente, frases de 3 a 9 palabras. Palabras que usaría un niño de diez
años. Los demás dicen líneas de 2 a 9 palabras, para cortar la voz del narrador, de tres a seis en todo el video. De 130 a
220 palabras (de 40 a 65 s; la voz va rápida, unas 3,4 por segundo). Todo es ficción y se nota: nada de «así gané…», ni
cifras de ganancias, ni un caso que parezca real. Ni sangre, ni armas, ni nada que un papá no deje ver.

**Lo que se está viendo afuera** (si el mensaje lo trae) enseña qué tipo de regla engancha hoy; la tuya es otra. Ningún
título, regla, personaje, frase ni sonido de otro. No imites a ningún juego, y no lo nombres.

Antes de seguir, escribe tres reglas distintas para el mismo molde, quédate con la que contarías a un amigo, y lee el
guion entero en voz alta. Si se puede quitar una frase y la historia se entiende igual, quítala.

## guion.md

Una línea por frase o por idea; quien no es el narrador va con su nombre. `(pausa)` sola en una línea deja medio segundo.

```
# Todos venden menos yo

En este pueblo todos venden algo por internet. Todos, menos yo.
Abuela: ¡Otra venta, mijito!
```

El título, de dos a cinco palabras, va en la portada. Un guion entero, con su montaje, en [`ejemplo/`](ejemplo/): míralo
una vez para el ritmo; su historia no se repite.

## momentos.json

Un momento por toma, en la `palabra` que la empieza (de una a tres, seguidas y tal cual en el guion; `vez` si se repite).
**Una toma cada segundo y medio**, más o menos, y ninguna pasa de 12 palabras. Lo que no dices sigue igual (`lugar`,
`hora`) o lo elige el director (`camara`).

```json
{
  "formato": "vertical", "tipo": "historia", "gancho": "TODOS VENDEN|MENOS YO", "tema": "lo que ya sabes hacer vale",
  "musica": [{ "como": "traviesa" }, { "como": "tierna", "desde": "La última noche" }],
  "elenco": { "chismosa": { "como": "vecina", "ropa": "#f9c23c", "voz": "co-salome" } },
  "momentos": [
    { "palabra": "En este pueblo", "lugar": "plaza", "camara": "dron", "quienes": [{ "quien": "yo", "cara": "triste" }], "todos": { "hace": "vende", "n": 16, "lleva": "celular" } },
    { "palabra": "menos yo", "camara": "zoom", "quienes": ["yo:piensa"] }
  ]
}
```

- **`gancho`**: dos líneas de 18 letras que se leen en los dos primeros segundos, sin sonido.
- **`musica`**: `traviesa`, `tierna`, `misterio`, `epica` o `silencio`, y en qué toma (`desde`, su `palabra`) cambia. Que
  cambie con la historia: dos a cuatro veces.
- **`lugar`**: `plaza` (con su iglesia), `calle`, `mercado`, `casa` (la del narrador, por fuera), `camino` (las afueras),
  `cerro` (se ve el pueblo abajo) y, por dentro, `cuarto`, `tienda` y `sotano`. Tres como mínimo; cinco es mejor.
- **`hora`**: `dia`, `tarde`, `noche`, `misterio` (niebla, algo va mal) o `lluvia`. Al cambiar de lugar vuelve a `dia`.
- **`camara`**: `dron` (baja del cielo a la persona: para abrir), `aire` (el pueblo entero), `abierto`, `medio`, `cerca` (la cara),
  `zoom` (golpe a la cara: sorpresa, dos o tres por video), `bajo` (alguien imponente), `lado`, `giro`, `detras` (mira
  el lugar por encima de su hombro) y `cenital`. Alterna: nunca tres iguales seguidas.
- **`quienes`**: de uno a cuatro, `"yo:corre"` o `{ "quien", "hace", "cara", "lleva", "mira", "lado", "entra", "sale", "hacia" }`.
  - Elenco: `yo`, `abuela`, `vecina`, `amiga`, `alcalde`, `panadero`, `don`, `profe`, `nina`, `rico`, `policia`, `extrano`.
    Otro se describe en `elenco`: `como` (de quién parte), `piel`, `pelo`, `colorPelo`, `ropa`, `abajo`, `extra`
    (`lentes`, `bigote`, `sombrero`, `paja`, `gorra`, `corona`, `delantal`, `chal`, `corbata`, `mochila`, `cadena`,
    `negros`, `capucha`), `tam` (0,7 un niño), `voz`, `tono`, `ritmo`. Cada historia usa de tres a cinco.
  - `hace`: `parado`, `camina`, `corre`, `habla`, `vende`, `celebra`, `baila`, `llora`, `enojado`, `asustado`, `piensa`, `senala`,
    `saluda`, `mira`, `celular`, `carga`, `trabaja`, `sentado`, `duerme`, `rie`, `espia`, `cae`, `tira`, `quieto`.
  - `cara`: `normal`, `feliz`, `rie`, `triste`, `llora`, `enojado`, `sorpresa`, `miedo`, `pillo`, `serio`, `dormido`.
  - `mira`: `camara`, `fondo`, `izquierda`, `derecha`. `hacia` (quien camina o corre): igual, menos `camara`.
- **`todos`**: el pueblo alrededor: `{ "hace", "n" (hasta 28), "lleva", "cara", "juntos", "mira" }`. Es lo que hace creer la regla: úsalo en
  cuatro tomas o más.
- **`cosas`** (y `lleva`): `celular`, `laptop`, `caja`, `regalo`, `moneda`, `monedas` (caen en montón), `billetes`
  (llueven), `bolsa`, `cartel`, `letrero`, `pizarra` y `pantalla` (con `dice`, dos líneas con una barra), `trofeo`, `corona`, `libro`, `carta`,
  `llave`, `candado`, `cofre`, `foco` (una idea), `fuego`, `vela`, `globo`, `corazon`, `estrella`, `pan`, `torta`,
  `olla`, `planta` (crece), `reloj`, `campana`, `radio`, `mesa`, `puesto`, `puerta` (se abre; `cerrada`), `estatua` (`de`: quién),
  `mototaxi`, `carro`, `pozo`, `cohete`, `sombra` (te mira), `gato`, `perro`, `llama`, `gallina`. Con `"sobre": "mesa"` va en la
  mesa del lugar; `"ya": true`, ya estaba.
- **`rotulo`**: una palabra enorme sobre la toma («¿41?»), dos como mucho. **`tiembla`**: la cámara se sacude.
  **`portada`**: esta toma va de fondo en la portada; si no, la primera de cerca.

Lo que la historia necesita y no está en la lista se escribe en `piezas/<nombre>.js`, una por cosa, con primitivas y
colores del kit, y se usa por su nombre:

```js
registrarPieza('buzon', { lleva: null, hacer: (c, { C, Obra }) => Obra().caja(0.5, 0.6, 0.4, C.rojo, [0, 1.1, 0]).cilindro(0.06, 0.06, 0.8, C.madera2, [0, 0.4, 0]).malla() })
```

## Las voces

Las de JARVIS (`local:`), gratis: cada quien trae la suya y el narrador, una joven y rápida. Con una línea `Voz:` que
nombre una, `--studio <Voz>` se la pone al narrador. Si falla, [VOZ.md](../video-base/VOZ.md).

## Formato

JARVIS manda `Formato: vertical` o `Formato: horizontal` y va en `momentos.json` como `"formato"` (sin él, vertical). En
**vertical** (1080×1920) la gente va en la franja que la red no tapa y la portada es el primer cuadro. Con
**`Formato: horizontal`** (1920×1080, para YouTube) la cámara se abre a los lados, los subtítulos van abajo y la portada es la
miniatura de 1280×720, que no entra en el video. Si piden el otro formato, es otro video.

## Los pasos

1. La historia, en `guion.md`. **Listo cuando** cumple los siete puntos y no sobra ninguna frase.
2. `momentos.json`, y `python -B -X utf8 <skill>/scripts/hacer.py --revisa` hasta que diga ✓: dice todo lo que falla de una vez.
3. `python -B -X utf8 <skill>/scripts/hacer.py --fotos` (unos 20 s con las voces) y mira `revision/fotos.png`: un cuadro por toma. **Listo
   cuando** la historia se entiende solo con las imágenes, nadie tapa a quien habla y no hay dos tomas seguidas iguales.
4. `python -B -X utf8 <skill>/scripts/hacer.py` **en segundo plano**, y termina tu mensaje: te avisa al acabar. Lo que no
   cambió no se repite.
5. Mira `revision/hoja.png` y `portada.png`. Otro render solo si algo de verdad no se ve.
6. Entrega la ruta de `out/<carpeta>.mp4`, cuánto dura, la historia en una línea, y que el audio no lo oíste.
