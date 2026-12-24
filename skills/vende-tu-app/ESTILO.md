# El estilo, con sus números

Lo que define «Vende tu app», medido cuadro a cuadro y palabra por palabra en nueve reels de referencia (diciembre de
2026): anuncios orgánicos de una plataforma para vender productos digitales, en español. De ellos se tomó **la
estructura, el ritmo y la forma de enseñar la app**; ningún texto, imagen, marca ni voz. **Esto no lo lee el agente que
hace un video**: lo aplican el director (`kit/venta.js`) y `scripts/hacer.py`, donde cada número de aquí es una
constante. Está escrito para quien vaya a tocarlos.

## Lo que dura y cómo se habla

| Medida | En las referencias | En el estilo |
|---|---|---|
| Duración | de 15 a 43 s; la mitad, entre 35 y 43 | el guion pide de 15 a 45 s (`hacer.py` deja de 8 a 75) |
| Palabras | de 57 a 130; la mediana, 111 | de 40 a 110 en SKILL.md |
| Ritmo de la voz | de 2,6 a 4,2 palabras por segundo; la mediana, 3,0 | `PALABRAS_POR_SEGUNDO = 3.0` para estimar sin voz |
| Frases | de 11 a 18, cortas (de 5 a 9 palabras) | una idea por plano |
| La voz | habla del primer cuadro al último, sin silencios | el plano entra `ANTES = 0,10 s` antes de su palabra |
| Después de la última palabra | de 0 a 4 s con la marca | `COLA = 1,2 s` de cierre |

No hay cortes duros en siete de los nueve (`select='gt(scene,0.28)'` no encontró ninguno): todo pasa con movimiento
continuo sobre el mismo fondo. Por eso el director cruza los planos en `CRUCE = 0,14 s` (lo de antes se desvanece y se
encoge un 4 %) y no corta.

## Lo que dicen (la forma, no las palabras)

- **El gancho (de 0 a 3 s)** es una pérdida o una orden, nunca una presentación. Cuatro de nueve abren con «si haces X,
  estás perdiendo Y»; uno con «deja de X»; uno con una promesa medible («así se hace X en N minutos»); uno con lo
  contrario a lo que se cree («lo que vas a apagar es lo que te trae ventas»); uno con una pregunta sobre un dolor que
  acaba de pasar. La marca no sale en el gancho.
- **El problema con contraste (de 3 a 10 s)**: cómo lo hace la mayoría y lo que le cuesta, en una o dos frases.
- **La app resolviéndolo (el centro)**: de tres a cinco pasos en segunda persona y en presente («le cuentas tu idea…»,
  «subes tu logo…», «pones el precio…»), cada uno con su pantalla. Uno de cada tres mete un giro («y acá viene lo
  mejor») antes de la función más fuerte.
- **La prueba que se ve**: los avisos del teléfono llegando (venta, oferta aceptada) o el cliente viendo el resultado.
  En el estilo **enseñan cómo funciona la app**, nunca resultados inventados (SKILL.md, «Lo que no se inventa»).
- **El cierre (los últimos 3 a 5 s)**: una pregunta que empuja («¿qué estás esperando?») y la oferta sin riesgo. Ocho de
  nueve cierran con la prueba gratis y «sin tarjeta».
- **La lección** (tres de nueve): enseñan algo útil del 75 al 85 % del video (anuncios, presupuesto, métricas) y giran
  en los últimos 5 a 7 s con «y si vendes X, tienes [la app]». Es el formato `leccion`: vende sin parecer anuncio.

## Los cuatro formatos de las referencias

| Formato | En las referencias | En el estilo |
|---|---|---|
| Demo | la app de verdad en un celular o una ventana, paso a paso, con el título arriba | `demo`: planos `pantalla` con `foco`, `toque` y `desliza` |
| Lección | gráficos, comparaciones y una metáfora dibujada, y la app solo al final | `leccion`: `grafico`, `cifra`, `comparar`, `imagen` y el giro |
| Presentadora | una persona en media pantalla y la app en la otra | `presentadora`: `clip` de Flow con `captura` (pantalla partida). La persona no habla en el clip: su boca no iría con la voz |
| Diálogo animado | dos personajes 3D de película animada que conversan en un sofá, con planos de las dos y primeros planos de quien habla, un corte cada 1,5 a 2 s, avisos de venta arriba y la tarjeta de la marca al final | `sketch`: clips de Flow con su voz y sus labios (como la frutinovela); `hacer.py` corta cada uno a `MARGEN_SKETCH = 0,35 s` de su última palabra (nunca menos de `CLIP_MINIMO = 2 s`), los une con corte seco y el cierre dura `CIERRE_SKETCH = 3,6 s`, sin voz |

## La imagen

- **Fondo**: un degradado del color oscuro de la marca (arriba, un 16 % hacia el acento) con `LUCES = 11` luces
  desenfocadas del acento que flotan despacio. En las referencias, azul petróleo casi negro y verde menta; esa es la
  paleta de serie (`menta`), y la de cada producto sale de su `producto.json`.
- **Un solo acento** para lo que importa: la segunda línea del título, la palabra clave del subtítulo, la cifra, la
  píldora de la oferta. Rojo (`#FF5A5F`) solo para lo malo (lo de «sin la app», una alerta).
- **El título** va arriba, en dos líneas (Inter 800, hasta 88 px en un vertical de 1080), la segunda en el acento. Si el
  plano siguiente repite el título, no vuelve a entrar (`tituloSigue`).
- **Los subtítulos** van palabra por palabra, de una a tres por golpe (16 letras como mucho), en Inter 800 de 80 px con
  contorno negro, y cortan donde el guion pone un signo o la voz respira más de 0,3 s. No van sobre el gancho ni sobre
  el cierre, que ya dicen lo suyo en grande.
- **Las maquetas**: un celular de proporción 0,485 (con su isla) o una ventana de navegador con la dirección de la app.
  La captura se acerca un 3,5 % en todo el plano; con `foco`, hasta 1,55 veces en su segunda mitad.
- **Las tarjetas** son de vidrio oscuro: el fondo un 7 % hacia el blanco, borde de 2 px y sombra de 40 px. Las que se
  prenden (una fila con su visto, la columna «con la app») encienden el borde en el acento.
- **Las entradas** duran `ENTRADA = 0,32 s` con `1 - (1 - x)⁴`, y lo que entra en fila se escalona `ESCALONA = 0,28 s`
  (los avisos, los pasos). La marca del cierre y el gancho entran con un rebote corto.

## Dónde va cada cosa (vertical, 1080 × 1920)

Dentro de lo que TikTok y Reels no tapan (`ZONAS` de `video-base/scripts/hoja.mjs`: 220 px arriba, 480 abajo y 160 a la
derecha), y centrado:

| Qué | Dónde |
|---|---|
| Ancho de todo | 760 px como mucho |
| Título | primera línea al 15,5 % del alto |
| Contenido (maqueta, tarjetas, cifras) | del 22,5 al 72,5 % del alto |
| Subtítulos | al 74,5 % del alto |
| Gancho | centrado al 38 % (al 27 %, si lleva el celular que sube debajo) |
| Cierre | el logo al 32 % y debajo la marca, la oferta, el código, la web y qué hacer |

En horizontal (1920 × 1080), todo va un 27 % más grande (la unidad es el alto entre 850, no entre 1080), el contenido
va del 14 al 86 % del ancho y del 25 al 83 % del alto, el título al 11 % y los subtítulos al 91,5 %.

## El sonido

La voz manda; debajo va la música de `video-base` (`musica.poner`, 12 LU por debajo, se agacha cuando hablan) y cuatro
efectos hechos con senos y ruido con semilla (`_sonido` en `hacer.py`), en los mismos segundos en que el director
anima:

| Efecto | Cuándo |
|---|---|
| `aviso` (dos notas que se apagan) | cada aviso que llega |
| `pop` | cada fila de una lista, cada toque en la pantalla |
| `paso` (un soplo corto) | cada cruce de plano |
| `brillo` (cuatro notas que suben) | el logo del cierre |
