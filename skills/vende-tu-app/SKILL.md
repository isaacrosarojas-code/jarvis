---
name: vende-tu-app
description: Hace un video corto que vende una app o un producto digital, vertical (TikTok, Reels, Shorts) u horizontal (YouTube). De serie es un capítulo de una serie con avatares, personajes 3D de película animada con nombre que hablan, se mueven e interactúan en cada escena (una tiene el problema y otra lo resolvió con la app), por temporadas que avanzan una historia, con subtítulos palabra por palabra, los avisos de venta y el cierre con la oferta y qué hacer (link del perfil, código, sígueme). Si se pide, también demo de la app, lección útil que termina en la app o presentadora con la app al lado. Cada usuario guarda sus productos una vez y el piloto hace los capítulos solo. Úsala cuando pidan un video para vender su app, su SaaS, su curso o su tienda, un anuncio orgánico de su producto o videos diarios de un producto.
---

# Vende tu app

Escribes **dos archivos** y corres **un comando**: `guion.md` (lo que dice la voz) y `momentos.json` (qué se ve en cada
palabra). El director (`kit/venta.js`) pone los tamaños, los colores de la marca, las maquetas, las animaciones y los
subtítulos, y `scripts/hacer.py` hace la voz, los efectos, la música, el render y la portada. **No escribas código ni
abras el kit**: todo lo que el video necesita se dice en `momentos.json`. Si algo no cabe ahí, falta en el director:
díselo al usuario.

`<skill>` es esta carpeta. Los scripts van con el `python` del sistema (y `node`), desde la carpeta que se dice en cada
paso.

## El estilo (no se negocia)

El de los nueve reels de referencia, con sus números en [ESTILO.md](ESTILO.md): fondo oscuro de la marca con luces
desenfocadas, **la app de verdad** (sus capturas) en un celular o una ventana, un título de dos líneas con la segunda en
el color de acento, subtítulos de una a tres palabras con la clave en el acento, avisos del teléfono que llegan, y un
cierre con el logo, la oferta, la web y qué hacer. La voz habla de principio a fin; la música va debajo y cada aviso,
fila o toque suena. Nada de eso se elige por video: solo el contenido. En el sketch, la imagen y las voces son las de
los clips; el director pone encima los subtítulos, los avisos de venta y el cierre.

## Qué video haces

**De serie, el sketch con avatares** (abajo, «El sketch»), como un capítulo de su serie («La serie»): es el que pidió
el usuario, el de los reels que más se ven. Antes de escribir nada, desde la carpeta de la card: `python -B -X utf8
<skill>/scripts/que_toca.py --producto <nombre>`. Dice el formato que toca (si el producto limita los sketches del día
con `sketches_por_dia`, los demás son demo y lección, alternando), los últimos videos y cómo va la serie. Haz otro
formato solo si el usuario lo pide en su mensaje o `que_toca.py` lo dice. **Que falten créditos no es razón para una
demo**: el usuario las encontró feas y quiere sus avatares.

**En cada escena los personajes hablan y se mueven**: cada una es un clip generado, nunca una imagen fija. El usuario
vio un sketch de imágenes con voz y dijo que era «un boceto». Los clips salen del primero que alcance para **todos**
los del video, para que no cambie cómo se ven a la mitad (`estado_flow` y `estado_kie` lo dicen):

1. **Google Gemini** (`modelo` `"Google Gemini"`), que no gasta créditos: usa lo que le queda a la cuenta en Gemini, que
   vuelve cada 5 horas (con Google AI Pro, unos 14 clips cada vez). Empieza justo en tu cuadro y dura 10 s: es el que
   mejor sale.
2. **Flow** con Veo 3.1 - Lite (10 créditos por clip de 8 s; seis clips son 60), si a sus cuentas les alcanzan. Una
   cuenta con Google AI Pro trae 1.000 créditos al mes; una gratis, 50.
3. **Google Vids** (`modelo` `"Google Vids · Omni"`), que no gasta créditos de Flow: tiene su cupo aparte, que Google
   no dice (corto en una cuenta gratis, más largo con Pro). Sus clips duran hasta 15 s (`segundos`).
4. **Kie.ai** con Veo 3.1 Lite (30 créditos de Kie, unos US$ 0,15, por clip), si hay llave y lo que queda del límite del
   día alcanza ([KIE.md](../video-base/KIE.md)).

**Míralo antes de escribir nada.** Si ninguno puede, no hagas el video: dile al usuario en una línea qué falta
(uso de Gemini, créditos de Flow, otra cuenta de Google, o la llave y el saldo de Kie) y termina. Si el que elegiste se acaba a la
mitad, los clips que faltan salen del siguiente; si ya no hay siguiente, deja lo hecho y dilo: el video no se arma con
escenas fijas. El sketch de cuadros (paso 5 de «El sketch») solo si el usuario lo pide en su mensaje. Al acabar, dile
en una línea de dónde salieron los clips y lo que costaron.

## Formato

JARVIS manda `Formato: vertical` o `Formato: horizontal` y va en `momentos.json` como `"formato"` (sin él, vertical).
En **vertical** (1080×1920) todo va centrado en la franja que TikTok y Reels no tapan, la maqueta es un celular y la
portada es el primer cuadro. Con **`Formato: horizontal`** (1920×1080, para YouTube) el contenido ocupa el centro, la
maqueta de serie es la ventana del navegador (`"marco": "pc"`; usa las capturas `pc-…`) y la portada es la miniatura de
1280×720, que no entra en el video. Si piden el otro formato, es otro video.

## El producto: una vez por producto

Cada producto del usuario vive en `productos/<nombre>/`, en la carpeta de la card (la de arriba de las carpetas de los
videos; `hacer.py` lo busca ahí y en las de más arriba). Lo de un usuario no es de otro: **lo dice él**, nunca tú.

1. Si no existe, desde la carpeta de la card: `node <skill>/scripts/capturar.mjs <url> --producto <nombre>`
   (`--rutas /,/precios` para más páginas; `--idioma es-MX` si su público no es de Perú). En unos 15 s deja las
   capturas en celular (`movil-inicio.png`, la página entera `movil-inicio-larga.jpg`) y en computadora (`pc-inicio.png`),
   el texto de la página (`pagina.txt`), el logo y un borrador de `producto.json`.
2. Mira las capturas y lee `pagina.txt`, y completa `producto.json`:

| Campo | Qué es |
|---|---|
| `nombre` | la marca como se lee (18 letras) |
| `web` | la dirección corta (`tuapp.com`) |
| `que_es`, `para_quien`, `beneficios` | lo que hace, a quién le sirve y lo que trae: **de la página o del usuario**, nada más |
| `oferta` | la oferta de verdad del cierre (32 letras): «Prueba gratis 7 días», «Plan gratis para siempre» |
| `codigo` | un código de descuento, solo si el usuario te lo dio |
| `cta` | qué hace quien mira (34 letras): «Link en mi perfil» de serie, «Sígueme para más», «Escríbeme INFO» |
| `colores` | `{"fondo": "#…", "acento": "#…"}`: el tono **más oscuro** de la marca y su color vivo (mira `colores_vistos` y las capturas). Sin ellos va la paleta `menta` |
| `pruebas` | resultados reales que el usuario te dio (ventas, clientes, reseñas), con su fecha. Vacío si no hay |
| `sketches_por_dia` | cuántos de los videos de un día son sketch (gastan créditos); los demás, demo y lección. Sin él, todos sketch |
| `comparar` | lo que el usuario quiere comparar con la competencia, con su fuente y su fecha (`«Hotmart: 9,9 % + US$ 0,50 por venta, hotmart.com/pe/tasa-hotmart, dic 2026»`). Solo lo que está aquí: ninguna cifra de otros de memoria |

3. Lo que no se ve sin entrar (el panel, la app por dentro) lo manda el usuario: sus capturas van a `capturas/` con un
   nombre corto (`panel.png`). Son las que más venden. Las de computadora, de unas 3 de ancho por 2 de alto: una muy
   ancha se recorta por los lados en su ventana. Nunca la pantalla de entrar ni una con las ventas o los clientes del
   usuario.

Si el usuario cambia la oferta, el código o el CTA, se cambia en `producto.json` y vale para los videos que siguen.

## Lo que no se inventa

- Ni ventas, ni clientes, ni ganancias, ni testimonios, ni reseñas, ni «miles de personas». Una cifra de resultados solo
  si está en `pruebas`.
- Los **avisos** enseñan **cómo avisa la app** («Así te llega cada venta»), con ejemplos que se ven como ejemplos (un
  producto genérico, sin nombres de personas). Las cifras de la app (comisión, segundos, países) salen de su página.
- Ni urgencia ni escasez falsas, ni precios inventados. La oferta es la de `producto.json`.
- Las referencias se midieron, no se copian: ningún texto, marca ni frase suya.
- **Lo de otra plataforma se dice con su nombre y su fuente**, nunca «otra plataforma» a secas ni una «tarifa de
  ejemplo»: solo lo que está en `comparar`, tal cual («Hotmart cobra 9,9 % más cincuenta centavos de dólar por
  venta»). No achiques a nadie: si la plataforma es de todo el mundo, no digas que es de un país; el país de donde
  salió la cifra va en la nota del `dato`, no en la frase. En pantalla va en un `dato` (su nombre escrito y la cifra),
  nunca en un `aviso`, que lleva el icono de la app y haría creer que la tarifa es suya. Comparar con otra marca o
  recomendarla está permitido, con datos verdaderos y su fuente, sin burlarse. Su logo sale solo si el usuario lo dejó en
  `productos/<p>/marcas/` (`hotmart.png`): el `dato` de esa marca lo lleva solo. Nunca lo dibujes ni lo bajes. Si `comparar`
  está vacío, el video no compara con nadie.

## El guion

En `guion.md`, solo lo que dice la voz, en el español del público (Perú: tú, no vos), de **40 a 110 palabras** (de 15 a
45 s; la voz va a unas 3 palabras por segundo). Frases cortas, una idea por frase, en segunda persona. Entre
`*asteriscos*` **una o dos palabras clave por frase**: salen en el color de acento en los subtítulos (la voz no los lee).

El primer segundo decide. **El gancho** es una pérdida o una orden, nunca «hola» ni el nombre de la app:

- «Si [haces X], estás perdiendo [Y].» · «Deja de [X].» · «Así se hace [X] en [tiempo].» · «Lo que [crees] es lo que te
  [quita Y].» · «[Hiciste X] y [pasó lo malo]. ¿Por qué?»

Después, según `"tipo"`:

| `tipo` | Cómo va | Planos que más usa |
|---|---|---|
| `demo` | gancho → cómo lo hace la mayoría y lo que le cuesta → la app resolviéndolo en 3 a 5 pasos («entras…, le cuentas…, eliges…») → lo mejor → cierre | `pantalla`, `avisos`, `lista`, `comparar` |
| `leccion` | gancho → enseña algo útil y verdadero (del 75 al 85 % del video) → el giro: «y si vendes X, tienes [app]» → cierre | `cifra`, `grafico`, `comparar`, `imagen`, una `pantalla` al final |
| `presentadora` | como la demo, con una persona generada en Flow junto a la app | `clip` con `captura` (pantalla partida), `pantalla` |
| `sketch` | dos personajes 3D que conversan: una tiene el problema y la otra ya lo resolvió con la app; sin narrador | solo `clip` con su diálogo, y el `cierre` (ver «El sketch») |

**El cierre** dice la oferta sin riesgo y qué hacer, en una o dos frases: «Pruébalo gratis: el link está en mi perfil.»
Con `codigo`: «Con el código X tienes descuento.» Para crecer la cuenta: «Sígueme para más» o «Guarda este video»
(`"guarda": true` en el cierre).

**Que conteste.** Un video que pide algo concreto a quien mira gana comentarios, y los comentarios lo empujan. Cambia
de pedido de un video a otro: una pregunta que se responde en los comentarios («¿Tú en qué vendes tus cursos?»), que
escoja un bando («¿Team Lu o team Vale?»), una palabra para comentar («Comenta TIENDA»), etiquetar a alguien («Mándaselo
a tu amiga que vende por WhatsApp») o pedir la parte 2. Va en la última frase del diálogo o en el `cta` del cierre.

## momentos.json

Un momento por plano, en el orden en que se dicen, de 4 a 14. Cada uno entra cuando la voz dice su **`palabra`** (de una
a tres palabras del guion, tal cual; `vez` si se repite antes). El primero es el `gancho` (con presentadora, un `clip`
con `titulo`) y el último el `cierre`. `titulo` es «línea uno|línea dos» (26 letras cada una); la segunda sale en el
acento, o la palabra entre `*asteriscos*`. Un título igual al del plano anterior no vuelve a entrar.

```json
{
  "formato": "vertical",
  "tipo": "demo",
  "producto": "tu-app",
  "momentos": [
    { "palabra": "Vendes", "plano": "gancho", "texto": "¿Vendes ebooks|o *cursos*?", "captura": "movil-inicio" },
    { "palabra": "le cuentas", "plano": "pantalla", "titulo": "Le cuentas tu idea|y la IA la arma", "captura": "movil-inicio", "foco": [0.5, 0.62], "toque": [0.5, 0.675] },
    { "palabra": "Cuando paga", "plano": "avisos", "titulo": "Recibe su descarga|al instante", "avisos": ["Compra confirmada|Ebook de finanzas · PDF"] },
    { "palabra": "Crea", "plano": "cierre", "guarda": true }
  ]
}
```

| `plano` | Qué se ve | Qué le pones |
|---|---|---|
| `gancho` | la frase enorme en mayúsculas | **`texto`** (2 o 3 líneas de 18 letras, separadas con una barra vertical), `captura` (el celular con la app sube debajo), `aviso` («Título\|detalle») |
| `pantalla` | la app en su celular o su ventana, bajo el título | **`captura`**, `titulo`, `marco` (`movil` o `pc`), `foco` [x, y] (se acerca ahí), `toque` [x, y] (un dedo pulsa ahí), `desliza` (`true` recorre la captura larga; `[0.5, 0.6]`, ese tramo de su alto) |
| `avisos` | de 1 a 4 avisos del teléfono que llegan uno tras otro | **`avisos`** («Título\|detalle», 60 letras), `titulo` |
| `cifra` | un número que sube con su pie y una línea | **`cifra`** (12 letras, con su unidad), `pie` (32), `alerta` (rojo y bajando), `titulo` |
| `lista` | de 2 a 5 filas que entran y se prenden con su visto | **`filas`** (30 letras), `titulo` |
| `comparar` | lo de antes en rojo con equis, lo de después en el acento con vistos | **`antes`**, **`despues`** (de 1 a 4, de 26 letras), `sin`, `con` (sus títulos), `titulo` |
| `grafico` | barras que crecen y, si hay, una línea de límite | **`valores`** (de 2 a 7 números), `etiquetas`, `limite`, `nota` (28), `titulo` |
| `imagen` | una imagen generada en su tarjeta (una metáfora, una escena) | **`pide`** (en inglés), `titulo` |
| `clip` | un clip generado a pantalla completa; con `captura`, partido: la app arriba y el clip abajo | **`pide`** (en inglés), `captura`, `titulo` |
| `cierre` | el logo, la marca, la oferta, el código, la web y qué hacer | `oferta`, `codigo`, `cta` (sin ellos, los de `producto.json`), `guarda` |

`captura` es el nombre de un archivo de `productos/<nombre>/capturas/` sin la extensión (`movil-inicio`). Las
coordenadas de `foco` y `toque` van de 0 a 1 dentro de la captura: mírala antes de ponerlas. Un video que se mira
entero cambia de plano cada 3 a 5 s y enseña la app al menos dos veces.

## Material generado

- **`imagen`**: la genera Flow (`generar_imagen`, sin créditos) o ChatGPT, según la línea `Imágenes:` del mensaje.
- **`clip`**: lo genera Flow (`generar_video`) con lo de la línea `Clips:` (`--clips "<modelo>"`, `--resolucion`,
  `--tope`). **Gasta créditos del usuario**. Dura lo que tarda la voz hasta el plano siguiente: 8 s como mucho. La
  persona del clip no habla (la voz es la narración): pide gestos, mirar el celular, sonreír, señalar.
- **`pide`** va en inglés, una frase con el sujeto y el encuadre («a young woman at a desk looks at her phone and
  smiles, medium shot»). El estilo le pega cómo se ve. Nada de marcas ajenas ni personas reales.
- `hacer.py --revisa` dice **antes de gastar** qué va a pedir y cuánto cuesta. Lo ya generado no se vuelve a pedir.

## La voz

El estilo es narrado: siempre lleva voz (menos el sketch, donde hablan los personajes de los clips). La línea `Voz:` dice de dónde sale ([VOZ.md](../video-base/VOZ.md)): si la
generas tú (una de AI Studio o una de las **voces de JARVIS**, `local:<id>`, que son gratis y del usuario), `hacer.py
--studio <Voz>` la pide y la espera (no la pidas también con `generar_voz`). Si la manda el usuario, dale
`revision/narracion.txt` para que lo grabe y, con su audio, `hacer.py --audio <archivo>`. La voz se guarda: corregir un
plano no la vuelve a pedir; cambiar el guion, sí.

## Los pasos

**Nunca empieces de cero lo que ya está.** Si la carpeta del video ya tiene guion, cuadros, voces o clips (un video que
se quedó a medias, o uno que hay que corregir), sigue desde ahí y rehaz solo lo que falla: una escena, un clip, un
texto. Cada cuadro, clip y render que se repite gasta los créditos y los tokens del usuario.

1. **El producto.** Busca `productos/<nombre>/producto.json` (paso de arriba); si no está, sácalo de su web y
   complétalo. **Listo cuando** tiene nombre, web, oferta, cta y colores, y hay capturas.
2. **El guion y el montaje.** Crea la carpeta del video (la línea `Carpeta:`; sin ella, `<producto>-<tema>`) con
   `guion.md` y `momentos.json`. Mira las capturas que vas a usar para poner `foco`, `toque` y `desliza`.
3. `python -B -X utf8 <skill>/scripts/hacer.py --revisa` desde la carpeta del video, hasta que diga ✓: dice todo lo que
   falla de una vez. **Listo cuando** dice ✓.
4. `python -B -X utf8 <skill>/scripts/hacer.py --studio <Voz>` (o `--audio <archivo>`) **en segundo plano** y termina tu
   mensaje: te avisa al acabar. Súmale `--imagenes …` y `--clips …` si hay material. Un vertical de 30 s sin material
   tarda unos 2 minutos.
5. Mira `revision/hoja.png` y `portada.png`: que cada texto se lea entero, que la captura enseñe lo que dice la voz en
   ese momento y que ningún plano quede vacío. Para mirar un encuadre sin renderizar, `hacer.py --fotos` deja un cuadro
   por plano en `revision/fotos/`. Otro render solo si algo de verdad no se ve, todo en una vuelta. **Listo cuando** la
   hoja se lee entera.
6. Entrega la ruta de `out/vende-tu-app.mp4`, cuánto dura, el formato que usaste, y que el audio no lo oíste.

## Los videos de referencia y el material de la marca

Si el mensaje trae **videos de referencia**, son lo que el usuario quiere que se sientan los suyos. Cada uno se mira
una sola vez, y lo aprendido queda para todos los videos en `productos/<nombre>/referencias/APUNTES.md`: si un enlace
ya está apuntado ahí, no lo bajes otra vez. Para uno nuevo: `python -B -X utf8 <base>/scripts/fuente.py <enlace>
productos/<nombre>/referencias/<n>` (lo baja y lo transcribe), saca una hoja con un cuadro por segundo (`ffmpeg -i
video.mp4 -vf "fps=1,scale=216:-2,tile=10x6" hoja.jpg`), mírala y apunta **lo que mides**: cuánto dura, qué pasa y qué se
dice en los 3 primeros segundos, cada cuánto corta, cuántos personajes y cómo se hablan, dónde entra el producto, cómo
cierra y qué pide. Con esos apuntes se escriben las temporadas y los guiones. Nada suyo entra al video: ni una frase, ni
un personaje, ni una imagen, ni su música.

Si el mensaje trae **material de la marca** (una carpeta con archivos), úsalo antes que generar otro. Sus capturas de
la app por dentro se copian a `productos/<nombre>/capturas/` con un nombre corto (míralas antes: si enseñan nombres,
correos o teléfonos de clientes, no las uses y dilo). Sus sonidos y su logo, donde toquen.

## La serie

Los sketches de un producto son una serie, como una novela corta: el mismo elenco vive una historia que avanza por
temporadas de 6 a 12 capítulos, y cada capítulo es un video que se entiende solo y deja ganas del siguiente. Así la
gente vuelve por los personajes, y ningún video se parece al anterior: cambian la situación, el lugar, quiénes salen y
lo que la app resuelve. Vive en `productos/<nombre>/serie.json`, y la lleva `que_toca.py` desde la carpeta de la card:

1. **Toma tu capítulo**: `que_toca.py --producto <nombre> --capitulo <carpeta del video>`. Dice quiénes salen, el
   lugar, qué pasa, lo que la app hace en él, el gancho, cómo termina, lo que pasó en los anteriores y las hojas del
   elenco o los lugares que aún faltan. Dos videos hechos a la vez nunca toman el mismo, y el mismo video siempre
   recibe el suyo. Lo que pasó antes no se contradice.
2. Si dice que **te toca escribir la temporada**, escríbela en `temporada.json` en la carpeta del video, guárdala con
   `--temporada temporada.json` (dice lo que le falta, si algo) y vuelve a tomar tu capítulo. Si dice que otro video la
   escribe, sigue con lo que no la necesita y vuelve a preguntar en un minuto.
3. Al acabar el video, **su resumen**: `--resumen <carpeta> "<lo que pasó, en una frase>"`. Es lo que leen los
   capítulos que vienen.

Una temporada (`"serie"` y `"premisa"` solo en la primera):

```json
{
  "serie": "Lu vende sola",
  "premisa": "Lu tiene ideas para vender por internet y nunca empieza; Vale ya vende con la app y la ayuda a su manera.",
  "titulo": "La primera venta",
  "arco": "Lu pasa de no tener producto a cobrar su primera venta en otro país.",
  "capitulos": [
    { "titulo": "Sin producto", "quienes": ["Lu", "Vale"], "lugar": "sala", "funcion": "la IA arma el ebook con su índice",
      "pasa": "Lu tiene la idea de un ebook y ninguna página; Vale le cuenta cómo lo armó ella.",
      "gancho": "Tengo la idea de un ebook, pero no tengo producto.",
      "final": "Lu acepta probar… y se pregunta quién le va a comprar." }
  ]
}
```

- **El arco** es un problema grande del público (el de `para_quien`) que se resuelve de a poco. Cada capítulo es un paso
  con su propio conflicto, una sola cosa de verdad de la app (`beneficios`) y un final que pide el siguiente: una
  pregunta, una sorpresa, alguien que llega. El último cierra el arco y deja abierta la temporada que sigue.
- **El elenco crece.** Además de los de siempre, cada temporada suma uno o dos personajes con nombre y su papel (el tío
  que no confía en internet, la clienta de otro país, la hermana que hace videos, el amigo del mercado). De 2 a 4 por
  capítulo, y todos hablan. Cada nuevo, con su hoja y su renglón en `ELENCO.md` («El sketch», paso 2).
- **Los lugares cambian**: la sala, la cocina, una cafetería, el mercado, una oficina, la calle de noche. Ninguno más de
  dos capítulos seguidos. Cada lugar nuevo, con su imagen (paso 3).
- **Cada gancho es nuevo**, y los tipos se turnan: una queja, una pregunta, una pérdida, una escena a medias, una orden,
  un secreto, un «POV». Si el mensaje trae «Cómo le va a la cuenta», la temporada se parece a los capítulos que más
  funcionaron (el tipo de gancho, de situación, quiénes salen) y se aleja de los que menos.
- **Se cuenta como una novela**, no como un anuncio. Cada capítulo abre a media escena, con algo que ya está pasando
  (alguien entra con una noticia, se le cae la venta, llega un mensaje), no con una pregunta al aire. Cada frase
  contesta a la anterior, y quien habla es quien debe: la que tiene el problema duda, se queja y pregunta; la que ya
  usa la app explica y enseña su pantalla. Lee el diálogo entero en voz alta antes de pedir un solo clip: si una frase
  podría decirla cualquiera, o alguien sabe de pronto lo que no sabía, reescríbela. Hay algo en juego que se arrastra
  de capítulo en capítulo (la primera venta, una fecha, una apuesta con el tío), una emoción por capítulo y un final
  que corta en lo mejor.
- **Como en el cine**: el lugar y la luz cambian con la historia (de día en el mercado, de noche en el cuarto), los
  planos se alternan (todos juntos, primer plano de quien habla, por encima del hombro, el detalle de la pantalla) y en
  cada clip alguien hace algo además de hablar. **Ningún cuadro repite el fondo y el encuadre del anterior**, y un
  capítulo pasa por dos sitios o más (la sala y la cocina, la calle y la cafetería, el cuarto y la terraza): el
  usuario vio seis escenas en el mismo sofá y dijo que era «todo lo mismo». Cada cuadro se pide con su detalle: la
  hora, la luz, lo que hay en la mesa, la ropa de ese día, lo que hace cada uno con las manos.
- **La pantalla de un celular o una laptop nunca se inventa**: generada sale como una mancha. En el cuadro va de
  espaldas, apagada o fuera de foco. El sketch no enseña la app por dentro (ver «Para que lo vean entero»).
- Los personajes son ficción y se nota. Lo que ganan o venden en la historia no se presenta como un resultado real:
  nada de cifras de ganancias. Las cifras de la app, de su página.

## El sketch

Personajes 3D de película animada (personas inventadas, nunca reales ni los de otro canal) conversan en un lugar de todos
los días, el sofá de la sala, la mesa de la cocina, la oficina o una tienda. De serie son dos: una tiene el problema y
la otra ya lo resolvió con la app. Si el guion lo pide, son hasta cuatro, cada una con su papel (la amiga que no se
cree nada, la clienta que compra, el jefe que pregunta, la mamá que se entera al final), y nunca alguien que no habla.
**Ellos hablan: no hay narrador.** Cada clip es una o dos frases cortas de una sola persona, con un corte seco al
siguiente. Se mezclan planos de todos juntos con primeros planos de quien habla. Arriba cae el aviso de «Nueva venta» cuando la
app trabaja sola. Termina con un remate y el cierre: el logo, el lema en dos líneas, la oferta y qué hacer.

Se hace como la frutinovela, que ya hace personajes que hablan en Flow, con las herramientas `generar_imagen` (sin
créditos) y `generar_video` (con créditos) del MCP de Flow ([FLOW.md](../video-base/FLOW.md)):

1. **El diálogo**, el del capítulo que te tocó («La serie»). Cuatro o cinco clips (seis solo si la historia no cabe),
   cada uno con lo que se dice (de 3 a 12 palabras) y quién lo dice. El primero ya es el conflicto, con el gancho del
   capítulo. La app se nombra en la segunda mitad, dicha por quien la usa (ver «Para que lo vean entero»). Lo que hace sale en la conversación, con lo que tiene de verdad
   (`producto.json`). El último es el final del capítulo. Escríbelo en
   `guion.md`, un renglón por clip («Lu: ¿Sigues armando una tienda para cada *idioma*?»): así el usuario lo lee en el
   estudio antes de que se gasten créditos. **Listo cuando** se lee en 15 a 30 s y cada clip empuja la conversación.
2. **El elenco**, una vez y para todos los videos (cada personaje nuevo se suma igual): en la carpeta de la card, `personajes/<nombre>.jpg` (cuerpo
   entero, de frente, fondo liso: `3D animated character, modern animated film style, a young woman, <rasgos>, wearing <ropa>, full
   body, front view, standing, neutral expression, plain light background, no text`, en 9:16) y su renglón en
   `personajes/ELENCO.md`: nombre, cómo se ve, su ropa y su voz (edad, tono, acento del país del público). El mismo
   elenco en todos los sketches hace serie: la gente vuelve por ellos. Mira si ya está antes de hacer otro. Con tres o
   cuatro, que se distingan de lejos (edad, pelo, color de la ropa), porque en el celular se ven chiquitos. El piloto
   hace varios videos a la vez: el elenco y el lugar los hace uno solo. Si `ELENCO.md` ya está pero faltan sus imágenes, otro video
   las está haciendo: no las pidas otra vez (se pisarían y cada video saldría con otra cara); sigue con el guion y las
   voces, y espera a que aparezcan (mira cada minuto).
3. **El lugar**, también una vez: `lugares/<lugar>.jpg` en la carpeta de la card, el mismo 3D, con luz cálida y sin
   personas ni texto.
   **Con qué se hacen las imágenes** (elenco, lugar y cuadros): lo dice la línea `Imágenes:` del mensaje, y no se
   cambia por tu cuenta. Con ChatGPT, todas juntas: escribe `cuadros/pedidos.json` con tu herramienta de archivos y
   lanza una vez, de fondo, `python -B -X utf8 <base>/scripts/imagen_chatgpt.py --lista <ruta de pedidos.json>` (las
   hace de tres en tres, de 30 a 85 s cada una; hasta 4 `refs`: las hojas de quienes salen y la del lugar). No lances
   un proceso por imagen: PowerShell rompe las comillas. `{"comun": "<estilo, en inglés>", "refs": [], "imagenes":
   [{"salida": "esc-01.jpg", "pedido": "<qué se ve>", "refs": ["../../personajes/ruth.jpg"]}]}`, con las rutas desde la
   carpeta del JSON. Si falla alguna, repite el mismo comando: salta las que ya están. Si ChatGPT no puede (sin cuenta o llegó a su límite; el script lo dice), haz esas con Flow y dile al usuario en una
   línea cuáles y por qué. Con Flow, `generar_imagen` como dice abajo:
   va una por vez por cuenta, así que pídelas todas de una y sigue con lo demás.
4. **Los cuadros**, uno por clip: `cuadros/esc-NN.jpg` en la carpeta del video, con `generar_imagen` en el formato del
   video y en `referencias` las hojas de quienes salen y la del lugar. El pedido dice el plano (las dos en el sofá, o
   un primer plano de quien habla), hacia dónde mira cada uno y su gesto, y que todo sea igual a las referencias y sin
   texto. En un mismo cuadro, como mucho tres personas: con más, las caras salen mal. Míralos juntos: si una cambió de cara o de ropa, pídelo otra vez, que no gasta.
5. **Los clips**, todos del sitio que elegiste en «Qué video haces». Dile al usuario cuántos son y lo que cuestan, y
   pídelos todos seguidos, cada uno con su cuadro de primer cuadro y `salida` `clips/esc-NN.mp4`:
   - **Google Gemini**: `generar_video` con `primerCuadro` `cuadros/esc-NN.jpg` y `modelo` `"Google Gemini"`. Dura 10 s, y
     el montaje corta lo que sobra después de la última palabra: no alargues la frase para llenarlo.
   - **Flow**: `generar_video` con `primerCuadro` `cuadros/esc-NN.jpg` y el modelo, la resolución y el tope de la línea
     `Clips:` (sin ella, `"Veo 3.1 - Lite"` y tope 10).
   - **Kie**: `generar_kie` con `modelo` `veo-3-1`, `tope` 30 y `input` `{"model": "veo3_lite", "prompt": …,
     "image_urls": ["<ruta absoluta de cuadros/esc-NN.jpg>"], "generation_type": "FIRST_AND_LAST_FRAMES_2_VIDEO",
     "aspect_ratio": "9:16", "resolution": "720p", "duration": 8, "enable_translation": false}` (`16:9` en horizontal).
   - **Google Vids**: las hojas de quienes salen en `referencias`, y el prompt dice que el clip empieza en «Imagen 1».

   El prompt va en inglés, con la acción, y lo que se dice va en español, entre comillas, con quién lo dice y cómo suena
   su voz (la de `ELENCO.md`, igual en todos sus clips). Que se muevan y se hablen: quien escucha reacciona (asiente,
   se ríe, se cruza de brazos), quien habla gesticula y hace algo (le enseña el celular, se levanta, sirve el café).
   Para que se vea como un estudio de animación y no como un juguete: `High-end 3D animated film, expressive face and
   hands, natural lip sync, soft warm cinematic lighting, shallow depth of field`. Al final, `static camera, no music,
   no subtitles, no text on screen`.

   **El sketch de cuadros**, solo si el usuario lo pide: cada clip es su cuadro con su
   voz. La voz de cada personaje es una voz incluida de JARVIS distinta (`generar_voz` con `local:<id>`; la de
   `ELENCO.md`, o elígela y anótala ahí para los siguientes), una frase por archivo en `voz/esc-NN.wav`. Escribe
   `tomas.json` (`{"tomas": {"esc-01": {"imagen": "cuadros/esc-01.jpg", "voz": "voz/esc-01.wav"}}}`) y corre
   `python "$JARVIS_SKILLS/anuncios-automaticos/scripts/tomas_de_imagenes.py" tomas.json`: deja `tomas/esc-NN.mp4`
   con un acercamiento suave, que en el montaje van como `archivo`. Pide un cuadro por frase, con el gesto de lo que
   dice (señala el celular, se ríe, se lleva las manos a la cara): sin boca que se mueva, el gesto y el corte en cada
   frase son lo que lo hace vivo.
6. **El montaje.** `momentos.json` con `"tipo": "sketch"`, `"portada"` (de 2 a 6 palabras del conflicto, que van
   enormes sobre el primer cuadro y arriba los primeros segundos), `"capitulo"` («T1 · Cap. 3», para llevar la serie:
   no sale en el video), `"tema"` (el título del capítulo), `"gancho"` (la primera frase que se dice: el piloto aprende de
   ella) y un `clip` por escena, **sin `captura`**: la app se cuenta en el diálogo y se ve en el cierre. Lo de otra plataforma, con `dato` («Hotmart · Perú|9,9 % + US$ 0,50|por venta aprobada»: de quién, la
   cifra y una nota), que cae arriba en rojo y sin el icono de la app. El director pone lo demás: cada corte entra con
   un golpe de zoom y su soplo, la cámara se acerca despacio mientras se habla, y cada aviso, dato y pantalla suena.
   Cada clip lleva: `archivo` (`clips/esc-NN.mp4`), `dice` (lo que se dice,
   igual que en el prompt, con la clave entre `*asteriscos*`), `quien` y, si toca, `aviso` («Nueva venta|Pack de
   recetas · Perú»). Al final, el `cierre` con su `titulo` (el lema: «Arma tu tienda|*una vez*»). Sin `guion.md` y sin
   `--audio` ni `--studio`: la voz es la de los clips. `hacer.py` transcribe los clips y corta cada uno a 0,35 s de su
   última palabra (`"hasta": <s>` en un momento lo corta en ese segundo, para el gesto que viene después). Los
   subtítulos salen de lo que se oye, escrito como su `dice`.
7. **La revisión.** Si `hacer.py` dice que un clip no dice lo suyo (otra frase, otra voz), míralo y pídelo otra vez
   **una sola vez** con el prompt corregido: repetirlo gasta. Si sigue mal, déjalo y díselo al usuario.

### Para que lo vean entero

Del 16 al 21 dic los capítulos se quedaron entre 92 y 155 vistas, con 0 comentarios y 0 compartidos: TikTok los
probó con su primer grupo y la gente pasó. Se veían bien; fallaban los primeros segundos y el porqué de quedarse:
1,5 s callados al empezar, arriba «T4 · CAP. 5» en vez del gancho, la página de la app al segundo 9 y 46 a 49 s
explicando. Desde ahí:

- **El primer segundo.** El primer clip abre a media escena, con alguien haciendo algo (no parado mirando). `hacer.py`
  corta lo callado al principio de cada clip, y `portada` se lee en grande arriba los primeros 2,6 s: escríbela para
  quien no sabe nada de la serie ni de la app.
- **El gancho es de la persona, no del producto**: una situación que el público vive y le da rabia, vergüenza o risa
  (el cliente que pregunta «¿precio?» y desaparece, la plata que se fue en comisiones, el tío que no cree en
  internet). Nunca nombra la app ni dice «vender más».
- **La app, en la segunda mitad y sin capturas**: la nombra quien la usa cuando el problema ya duele, y se ve en el
  cierre. Nada de pantallas de la plataforma en medio de la historia: el 21 dic el usuario dijo que esas capturas no
  dicen nada y hacen perder vistas (`hacer.py` rechaza `captura` en el sketch). Antes de la mitad, parece anuncio y la
  gente desliza.
- **Un remate**: el penúltimo o el último clip trae un giro o un chiste que no se ve venir. Es lo que se comparte.
- **Algo para comentar**: el último clip deja una pregunta que divide o se responde con la experiencia propia («¿A ti
  también te pasó?», «¿Quién tiene razón, Lu o Vale?»). Nada de «dale like» ni «sígueme».
- **Se entiende solo**: nada de «como te conté ayer» ni lo que pasó en otros capítulos; quien llega hoy no los vio.
- **La fecha**: si el mensaje trae «Temporada», la escena pasa en esa fecha cuando cabe (la cena de Navidad, el regalo
  de último minuto, la lista de propósitos del año).
- **Lo que funciona hoy**: si el mensaje trae los videos que más se ven de la competencia o del nicho, toma su forma
  (el tipo de gancho, el ritmo, cuánto duran, cómo terminan), nunca su texto ni su historia.

```json
{
  "tipo": "sketch",
  "producto": "tu-app",
  "portada": "¿Una tienda por cada idioma?",
  "capitulo": "T1 · Cap. 2",
  "tema": "Una tienda para todos",
  "gancho": "¿Sigues armando una tienda para cada idioma?",
  "momentos": [
    { "plano": "clip", "archivo": "clips/esc-01.mp4", "quien": "Lu", "dice": "¿Sigues armando una tienda para cada *idioma*?" },
    { "plano": "clip", "archivo": "clips/esc-02.mp4", "quien": "Vale", "dice": "Yo la armo *una vez* y cobra en la moneda de cada *país*." },
    { "plano": "clip", "archivo": "clips/esc-03.mp4", "quien": "Lu", "dice": "¿Y tú qué haces?", "aviso": "Nueva venta|Pack de recetas · Perú" },
    { "plano": "cierre", "titulo": "Arma tu tienda|*una vez*", "guarda": true }
  ]
}
```

## Si viene del piloto

El mensaje trae la marca, un tema y un gancho, y nadie mira: no preguntes. La marca dice el producto (o su web): usa su
carpeta de `productos/` y, si no está, sácala de la web. Primero mira con qué se hacen los clips («Qué video haces»):
si nada alcanza para todos, termina diciendo qué falta, sin escribir nada. Haz el formato que diga `que_toca.py`; el
sketch, con el capítulo que te toque de la serie (la carpeta del video es la de la línea `Carpeta:`). El tema y el
gancho del mensaje son ideas: úsalos si caben en el capítulo, y en `momentos.json` apunta los que de verdad usaste.
Cumple la regla del piloto así: el video entretiene y enseña cómo se resuelve un problema, y la oferta va solo en el
cierre. Si el mensaje trae «Cómo le va a la cuenta», manda al escribir una temporada: se parece a los capítulos que más
funcionaron y se aleja de los que menos.

[`ejemplo/`](ejemplo/) es un video escrito así, de una app de muestra (su `producto.json`, en `ejemplo/productos/`).
