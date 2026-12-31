---
name: en-este-pueblo
description: Hace una historia corta animada en 3D contada en primera persona, de las de «En este pueblo todos… menos yo», vertical (TikTok, Reels, Shorts) u horizontal (YouTube). Un chico con chullo y sus vecinos, gente de bloques con la cara dibujada, viven una regla rara del pueblo en varios lugares y unas 45 tomas por minuto, con sus voces de corrido, subtítulos palabra por palabra, música, un final que deja una duda y un cierre de cuatro segundos que presenta tu app. Se dibuja entera en la computadora, sin gastar créditos de imágenes ni de video. Úsala cuando pidan una historia viral, un cuento con giro, muñecos cuadrados que hablan, «en este pueblo…», la segunda parte de una historia, o cuando el piloto pruebe un ángulo de historia.
---

# En este pueblo

Escribes **dos archivos** y corres **un comando**: `guion.md` (lo que se dice) y `momentos.json` (qué se ve en cada
palabra). El director (`kit/director.js`) pone el pueblo, la gente, la cámara, la luz, los subtítulos, la música y los
efectos, y `scripts/hacer.py` hace las voces y el render. **No escribas código ni abras el kit.** No pide imágenes, clips
ni llaves: si el mensaje trae `Imágenes:` o `Clips:`, no se usan.

`<skill>` es esta carpeta. Los scripts van con el `python` del sistema, desde la carpeta del video (la línea `Carpeta:`;
sin ella, `pueblo-<tema>`).

## Para qué es

Para que un desconocido **se quede hasta el final y se la mande a alguien**. La historia no vende: ni nombra la app, ni
explica una función, ni pide comentar, seguir o entrar a un enlace (`hacer.py` lo rechaza). La app se presenta **después
del remate**, en una frase: ahí, quien se quedó con ganas ya sabe a dónde ir. Antes, su marca solo sale en el letrero de una
tienda del pueblo.

## Lo que hace que se vea

Medido el 27 de diciembre de 2026 en el video que empezó todo (15 s, 701 mil vistas en una copia) y en cuatro historias de esa semana:

- **Corta.** La original dura 15 segundos y 38 palabras. Aquí, **de 90 a 130 palabras** (de 27 a 39 s): cada frase que sobra es gente
  que se va. Si el pedido dice que va **corta**, de 40 a 60 (de 12 a 18 s): la regla, un ejemplo, la vuelta y el remate; se saltan el 4 y
  el 5 de abajo, y la última frase se engancha con la primera para que se vea otra vez.
- **Se lo cuenta a alguien.** Entre escena y escena, el narrador vuelve a la cámara, muy cerca, como quien se graba con el celular:
  la cámara `selfie`. De dos a cinco por video, y siempre en «menos yo».
- **Algo cambia cada 1,2 segundos**: una toma por idea, con su lugar y su gente.
- **La frase del principio vuelve.** «Hasta mi abuela…», «Pero yo no.»: la excepción se repite y cada vez duele o da más risa.
- **Acaba con una respuesta seca** o una duda, no con una explicación.

## La historia: lo único que importa

Un video así vive o muere por el guion. Escríbelo en este orden y no pases al montaje hasta que cumpla todo.

1. **La regla, en la primera frase** (16 palabras como mucho), dicha como lo más normal del mundo: «Todos en mi pueblo
   venden algo por internet. Menos yo.» Se entiende sin haber visto nada antes, y uno ya quiere saber por qué.
   **Lo raro va en las seis primeras palabras y ya se ve pasando, de cerca.** Medido el 30 de diciembre en TikTok Studio: la mitad se va en
   el segundo 2, y ahí las nuestras seguían en «En mi pueblo, cada Año Nuevo…» con el pueblo visto de lejos. El dónde y el cuándo, después.
   Una regla buena se puede **ver** (se dibuja con gente y cosas), tiene un costo y nadie la explicó todavía.
2. **Dos o tres ejemplos que se ven**, en los primeros 10 segundos, cada uno más exagerado que el anterior. El tercero da risa o
   miedo. En uno de ellos va **la pista** de la vuelta, contada de pasada, como si no importara.
3. **Lo que está en juego.** Un plazo, un castigo o alguien a quien perder: «El domingo, quien no venda nada, se va del
   pueblo». Sin esto no hay historia, hay una lista.
4. **Prueba y falla**, una o dos veces, rápido y con ritmo («Probé cocinar. Se quemó.»). Si la historia es corta, sáltatelo.
5. **El momento bajo**, más lento, de noche o a solas: el corazón de la historia (una amistad, la vergüenza de no servir,
   alguien que sí te vio). Una sola emoción por historia.
6. **La vuelta**: la pista de antes era la respuesta. Quien mira dice «¡claro!», no «¿qué?».
7. **El remate**, y se corta. Una de tres: una duda que inquieta («Somos cuarenta. Y se vendieron cuarenta y uno.»), la
   primera frase otra vez con otro sentido, o la consecuencia más graciosa. **Nada después**: ni moraleja, ni
   explicación, ni una pregunta al público. Solo el cierre.

Lo que mata la retención, y no se hace: empezar saludando o explicando; una regla vaga; que un personaje explique lo que
ya se vio; frases largas; dos escenas iguales; un final feliz sin nada raro; que huela a anuncio.

**Cómo se escribe**: primera persona, pasado o presente, frases de 3 a 9 palabras. Palabras que usaría un niño de diez
años. Los demás dicen líneas de 2 a 9 palabras, para cortar la voz del narrador, de dos a cinco en todo el video. De 90 a
130 palabras (175 como mucho; la voz va rápida, unas 3,4 por segundo). Todo es ficción y se nota: nada de «así gané…», ni
cifras de ganancias, ni un caso que parezca real. Ni sangre, ni armas, ni nada que un papá no deje ver.

**Lo que se está viendo afuera** (si el mensaje lo trae) enseña qué tipo de regla engancha hoy; la tuya es otra. Ningún
título, regla, personaje, frase ni sonido de otro. No imites a ningún juego, y no lo nombres.

Antes de seguir, escribe tres reglas distintas para el mismo molde, quédate con la que contarías a un amigo, y lee el
guion entero en voz alta. Si se puede quitar una frase y la historia se entiende igual, quítala.

## guion.md

Una línea por frase o por idea; quien no es el narrador va con su nombre. `(pausa)` sola en una línea deja medio segundo. La
última línea es el cierre.

```
# Todos venden menos yo

Todos en mi pueblo venden algo por internet. Menos yo.
Abuela: ¡Otra venta, mijito!
…
Cierre: Si tú también quieres vender, crea tu cuenta gratis. El link está en mi perfil.
```

El título, de dos a cinco palabras, va en la portada. Un guion entero, con su montaje, en [`ejemplo/`](ejemplo/): míralo
una vez para el ritmo; su historia no se repite.

### El cierre

`Cierre:` lo dice el narrador, feliz y mirando a la cámara, cuando la historia ya acabó: **16 palabras como mucho**, unos 5 segundos
(con 24 era casi un tercio de una historia corta, y ahí la gente se va). Une la historia con quien mira («Si tú también…»), dice que es gratis si lo es, y acaba en dónde está el link.
Dice las mismas palabras que el letrero («crea tu cuenta gratis»): `hacer.py` lo comprueba. La toma la pone
`hacer.py`: abajo, el pueblo celebrando; arriba, el logo, el nombre y el botón de `producto.json` (el guardado en
`productos/`, aquí o en `vende-tu-app/`; con varios, `"producto": "<su carpeta>"`). `"cierre": "Crea tu cuenta|gratis"` cambia el
letrero. Sin cifras de ganancias ni prisa inventada.

## momentos.json

Un momento por toma, en la `palabra` que la empieza (de una a tres, seguidas y tal cual en el guion; `vez` si se repite).
**Una toma cada 1,2 segundos**, más o menos, y ninguna pasa de 12 palabras. Lo que no dices sigue igual (`lugar`,
`hora`) o lo elige el director (`camara`).

```json
{
  "formato": "vertical", "tipo": "historia", "gancho": "TODOS VENDEN|MENOS YO", "tema": "lo que ya sabes hacer vale",
  "musica": [{ "como": "traviesa" }, { "como": "tierna", "desde": "La última noche" }],
  "sigue": "¿Quién compró el cuarenta y uno?",
  "elenco": { "chismosa": { "como": "vecina", "peinado": "rizado", "ropa": "#f9c23c", "voz": "co-salome" } },
  "momentos": [
    { "palabra": "Todos en", "lugar": "plaza", "camara": "medio", "quienes": [{ "quien": "yo", "cara": "triste" }], "todos": { "hace": "vende", "n": 16, "lleva": "celular" } },
    { "palabra": "menos yo", "camara": "selfie", "quienes": [{ "quien": "yo", "cara": "serio" }] }
  ]
}
```

- **`gancho`**: dos líneas de 18 letras que se leen en los dos primeros segundos, sin sonido.
- **`musica`**: grabada: `traviesa`, `chisme`, `tierna`, `magia`, `misterio`, `epica` o `silencio`, y en qué toma (`desde`, su `palabra`) cambia. Que
  cambie con la historia: dos a cuatro veces.
- **`lugar`**: `plaza` (con su iglesia), `calle`, `mercado`, `casa` (la del narrador, por fuera), `camino` (las afueras),
  `cerro` (se ve el pueblo abajo) y, por dentro, `cocina`, `cuarto`, `tienda` y `sotano`. Tres como mínimo; cinco es mejor.
- **`hora`**: `dia`, `tarde`, `noche`, `misterio` (niebla, algo va mal) o `lluvia`. Al cambiar de lugar vuelve a `dia`.
- **`camara`**: `selfie` (le habla a quien mira, con el brazo hacia la cámara: dos como mínimo), `dron` (baja del cielo a la persona: nunca para abrir), `aire` (el pueblo entero), `abierto`, `medio`, `cerca` (la cara),
  `zoom` (golpe a la cara: sorpresa, dos o tres por video), `bajo` (alguien imponente), `lado`, `giro`, `detras` (mira
  el lugar por encima de su hombro) y `cenital`. Alterna: nunca tres iguales seguidas.
- **`quienes`**: de uno a cuatro, `"yo:corre"` o `{ "quien", "hace", "cara", "lleva", "mira", "lado", "entra", "sale", "hacia" }`.
  - Elenco: `yo` (el chico del chullo rojo y la polera verde: es la cara de la cuenta, no se cambia), `abuela`, `vecina`, `amiga`, `alcalde`,
    `panadero`, `don` (un señor mayor), `profe`, `nina`, `nino`, `rico`, `policia` y `extrano` (con capa). Cada historia usa de tres a cinco, y no
    siempre los mismos.
  - Otro se describe en `elenco`: `como` (de quién parte), `color` (su piel), `pelo` (su color), `peinado` (`corto`, `raya`, `largo`, `mono`, `coleta`, `trenzas`,
    `rizado`, `calvo`, `puntas`), `ropa`, `rayas`, `abajo`, `falda`, `mujer`, `mayor`, `pecas`, `manga` (`corta`), `dice` (lo que dice su polera, dos
    líneas con una barra), `extra` (`lentes`, `bigote`, `barba`, `aretes`, `gorra`, `gorro`, `chullo`, `paja`, `copa`, `chef`, `casco`, `corona`, `fiesta`, `lazo`, `capucha`, `saco`,
    `banda`, `overol`, `delantal`, `chal`, `bufanda`, `capa`, `mochila`), `tam` (0,74 un niño), `ancho`, `voz`, `tono`, `ritmo`. Si alguien cambia de ropa
    en la historia, es otro con `como` (`"viajero": { "como": "yo", "extra": ["chullo", "capucha", "mochila"] }`).
  - `hace` (sin él, quien habla gesticula): `parado`, `camina`, `corre`, `habla`, `vende`, `celebra`, `salta`, `baila`, `canta`, `cocina`, `arregla`, `trabaja`, `ofrece`,
    `carga`, `celular`, `llora`, `triston` (camina cabizbajo), `tieso` (no le sale), `enojado`, `ordena`, `golpe`, `asustado`, `piensa`,
    `senala`, `invita`, `saluda`, `mira`, `espia`, `sentado`, `piso`, `duerme`, `rie`, `cae`, `tira`, `quieto`. `trabaja` y `sentado` piden una
    silla (`cuarto`, y solo): en otro lugar, trabaja de pie o se sienta en el piso. `duerme`, en `cuarto`, va en la cama.
  - `cara` (y con esa cara se dice la frase: triste suena triste): `normal`, `feliz`, `rie`, `triste`, `llora`, `enojado`, `sorpresa`, `miedo`, `pillo`, `serio`, `dormido`.
  - `mira`: `camara`, `fondo`, `izquierda`, `derecha`. `hacia` (quien camina o corre): igual, menos `camara`.
- **`todos`**: el pueblo alrededor: `{ "hace", "n" (hasta 28), "lleva", "cara", "juntos", "mira" }`. Es lo que hace creer la regla: úsalo en
  cuatro tomas o más.
- **`cosas`** (y `lleva`): `celular`, `laptop`, `caja`, `regalo`, `moneda`, `monedas` (caen en montón), `billetes`
  (llueven), `bolsa`, `cartel`, `letrero`, `pizarra` y `pantalla` (con `dice`, dos líneas con una barra), `trofeo`, `corona`, `libro`, `carta`,
  `llave`, `candado`, `cofre`, `foco` (una idea), `fuego`, `vela`, `globo`, `corazon`, `estrella`, `pan`, `torta`,
  `olla`, `sarten`, `comida`, `verduras`, `microfono`, `humo`, `planta` (crece), `reloj`, `campana`, `radio`, `mesa`, `puesto`, `puerta` (se abre; `cerrada`), `estatua` (`de`: quién),
  `mototaxi`, `carro`, `pozo`, `cohete`, `sombra` (te mira), `gato`, `perro`, `llama`, `gallina`. Con `"sobre": "mesa"` va en la
  mesa del lugar; `"ya": true`, ya estaba. Un letrero va sobre la cabeza de quien habla, de frente: dos líneas cortas.
- **`rotulo`**: una palabra enorme sobre la toma («¿41?»), dos como mucho. **`tiembla`**: la cámara se sacude.
- **`suena`**: un efecto en esa toma, además de los que ya ponen la cámara, las cosas y las acciones: `golpe`, `campana`, `magia`, `aviso`, `logro`,
  `error`, `moneda`, `papel`, `sube` (antes de la revelación), `viento`, `reloj`, `puerta`, `foto`, `bofetada`, `teclas` o `salto`. En la vuelta y en el remate, siempre uno.
- **`portada`**: esta toma va de fondo en la portada; si no, la primera de cerca.

Lo que la historia necesita y no está en la lista se escribe en `piezas/<nombre>.js`, una por cosa, con primitivas y
colores del kit, y se usa por su nombre:

```js
registrarPieza('buzon', { lleva: null, hacer: (c, { C, Obra }) => Obra().caja(0.5, 0.6, 0.4, C.rojo, [0, 1.1, 0]).cilindro(0.06, 0.06, 0.8, C.madera2, [0, 0.4, 0]).malla() })
```

## Las voces

Las de JARVIS (`local:`), gratis: cada quien trae la suya. **El narrador es un chico y suena a chico**: habla de sí
como «él», y los demás le dicen «mijito», «primo», «solo», nunca «mijita» ni «sola». Lo que una persona dice seguido se
graba **de corrido**, no frase por frase: por eso suena hablado, y por eso el guion se escribe para decirse, con frases que
se enganchan («Probé cocinar. Se quemó.»), no como una lista. Con una línea `Voz:` que nombre una, `--studio <Voz>` se la pone al
narrador. Si falla, [VOZ.md](../video-base/VOZ.md).

## Partes

Una de cada tres historias puede seguir. Si el remate deja una pregunta que la gente querría resolver, apúntala en `"sigue"`.
Cuando el mensaje pide **la parte 2 o 3**:

- Lee el `guion.md` y el `momentos.json` de la anterior: los mismos personajes, con su ropa y su voz (copia su `elenco`), y
  la misma regla.
- La primera frase cuenta la regla y la pregunta abierta a la vez, en 16 palabras: «Somos cuarenta en mi pueblo, y alguien
  compró la guía cuarenta y uno.» Quien no vio la otra la entiende igual. Nada de «en el capítulo anterior».
- Contesta la pregunta a la mitad, no al final, y que la respuesta abra algo peor. Lugares, horas y escenas nuevas: si se
  parece a la primera, la gente cree que ya la vio.
- `"capitulo": "Parte 2"`, y en la segunda línea del `gancho`, «PARTE 2». La tercera cierra: sin `"sigue"`.

## Formato

JARVIS manda `Formato: vertical` o `Formato: horizontal` y va en `momentos.json` como `"formato"` (sin él, vertical). En
**vertical** (1080×1920) la gente va en la franja que la red no tapa y la portada es el primer cuadro. Con
**`Formato: horizontal`** (1920×1080, para YouTube) la cámara se abre a los lados, los subtítulos van abajo y la portada es la
miniatura de 1280×720, que no entra en el video. Si piden el otro formato, es otro video.

## Los pasos

1. La historia, en `guion.md`. **Listo cuando** cumple los siete puntos y no sobra ninguna frase.
2. `momentos.json`, y `python -B -X utf8 <skill>/scripts/hacer.py --revisa` hasta que diga ✓: dice todo lo que falla de una vez.
3. `python -B -X utf8 <skill>/scripts/hacer.py --fotos` (unos 20 s con las voces) y mira `revision/fotos.png`: un cuadro por toma. **Listo
   cuando** la historia se entiende solo con las imágenes, nadie tapa a quien habla, no hay dos tomas seguidas iguales y el
   cierre se lee.
4. `python -B -X utf8 <skill>/scripts/hacer.py` **en segundo plano**, y termina tu mensaje: te avisa al acabar. Lo que no
   cambió no se repite.
5. Mira `revision/hoja.png` y `portada.png`. Otro render solo si algo de verdad no se ve.
6. Entrega la ruta de `out/<carpeta>.mp4`, cuánto dura, la historia en una línea, y que el audio no lo oíste.

## De dónde sale

La gente, la ropa, el pueblo, la luz y el director son propios: no copian el muñeco de ningún juego. Los movimientos (`kit/movimientos.json`) y los muebles
(`kit/muebles.json`) salen de los packs de Kay Lousberg (KayKit, licencia CC0); three.js y sus efectos (`kit/three/`), MIT.
