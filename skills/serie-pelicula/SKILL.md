---
name: serie-pelicula
description: Hace un capítulo de serie, una novela, una película corta o un anime, vertical (TikTok, Reels, Shorts) u horizontal (YouTube), con personajes que caminan, pelean y conversan con su propia boca, subtítulos pequeños, efectos de sonido y banda sonora. ChatGPT hace el elenco y los cuadros; Google Gemini los actúa, con la cuenta de Google del usuario, y la tarjeta de video de la computadora hace de respaldo. Úsala cuando pidan una novela, una serie, una película, un capítulo, un episodio, un drama, un anime o una historia de fantasía, o cuando peguen un guion con escenas y diálogos.
---

# Serie, película o anime

Escribes **un archivo**, `capitulo.json`, y corres **un comando**, `hacer.py`. Él pide el elenco y los cuadros a ChatGPT, los
actúa con Google Gemini (que mueve a los personajes y les da su voz) y monta el capítulo.

`<skill>` es esta carpeta; `<base>`, `video-base`. Los scripts van con el `python` del sistema, desde la carpeta del video (la de la línea
`Carpeta:`).

## Lo que hace que parezca una serie

- **Se cuenta actuando, no narrando.** Los personajes se hablan entre ellos, en cámara. Un narrador, como mucho una frase al empezar. Si el
  usuario trae un guion con narrador, pasa lo que dice a diálogos y díselo en una línea. `hacer.py` rechaza un guion que se narra.
- **En cada plano alguien hace algo**: camina, se da vuelta, aprieta el puño, lanza el golpe, baja la mirada. «Está de pie» no es un plano.
- **Se corta cada 1,5 a 3 segundos.** Es lo que más separa una película de «una imagen que habla»: una toma de 8 segundos se siente quieta aunque
  se mueva. Una frase larga se parte en dos planos, y mientras alguien habla se ve a quien escucha, sus manos o el lugar (`inserta`).
- **Cada quien suena distinto.** Si dos hombres hablan en el mismo tono, el público oye a uno solo. Reparte edades y timbres en `habla` (agudo y burlón,
  viejo y ronco, muy grave y lento, joven y claro) y haz caso cuando `hacer.py` avise que dos se confunden.
- **La escena se arma como en el cine**: plano abierto (dónde estamos), medio (quiénes), primer plano (qué sienten), detalle (el anillo, la espada).
- **Las letras son pequeñas**, abajo, y solo lo que se dice. Nada de letras gigantes, karaoke ni texto fijo encima.
- **Suena el mundo**: viento, pasos, agua, tela, fuego. Un golpe se ve y se oye en el mismo cuadro.
- **Silencios.** Después de una frase fuerte, medio segundo de cara (`despues`: 0.6) vale más que otra frase.

## Escenas con tomas: lo primero que usas

Gemini hace en un solo clip de 10 segundos **una escena entera, con 3 a 5 tomas y sus cortes**, y con las caras del elenco como referencia. Es lo
que más se parece al cine y lo que menos gasta: un capítulo de 3 minutos son unas 20 escenas. Es un elemento de `planos` con `tomas`:

```json
{ "id": "03", "quienes": ["lin", "anciano"], "lugar": "plaza",
  "tomas": [
    "medium shot: LIN walks between two rows of disciples in white who stare at him",
    "extreme close-up of his palm on the dark stone: a gray glow trembles and dies",
    { "ve": "medium shot: ANCIANO closes his scroll and shakes his head", "dice": { "quien": "anciano", "texto": "Diez años… y ningún progreso." } },
    "wide shot: LIN alone in the middle while everybody points at him and laughs" ],
  "suena_a": "silence, footsteps on wet stone, a heartbeat, whispers that grow into laughter" }
```

- Cada toma dice, en inglés, la distancia de la cámara, quién sale (su clave en mayúsculas) y qué hace. Alterna: lugar, persona, detalle, reacción.
- **Pocas palabras:** unas 12 por escena. Si no caben, Gemini se come la primera frase; `--revisa` lo avisa.
- `quienes`, hasta 3, son las imágenes de referencia; con 2 y `lugar`, también va el lugar. Quien habla sin salir en `quienes` lleva su descripción en la toma.
- Al llegar se parte sola: cada frase con sus letras y su voz. **Míralas todas** en `revision/hoja.png`. Si una toma salió mal (otra cara, una mano
  rota), no pidas otra: `"usa": [[0, 4.2], [5.9, 10]]` deja solo esos segundos. `sonidos` y `golpe` cuentan desde el segundo 0 de la escena.
- Un plano suelto, con `cuadro` y `pasa`, queda para lo que pide una imagen exacta: el título, un primer plano largo, un efecto.

## Pasos

1. **El guion.** Si el usuario lo trae, respétalo: escenas, frases, orden, nombres y letreros. Si solo trae una idea, escríbelo: quién quiere qué,
   qué lo impide, qué cambia y en qué suspenso se queda. Escribe `capitulo.json`.
2. `python -B -X utf8 <skill>/scripts/hacer.py --revisa`, hasta «✓ bien». Dice cuánto dura.
3. `… hacer.py --cuadros`, de fondo. **Mira** `revision/cuadros.jpg`: misma cara, mismo pelo y misma ropa en todos; manos bien; nada de letras. El que
   esté mal, borra su archivo de `cuadros/`, corrige su `cuadro` y repite.
4. **El principio primero:** `… hacer.py --clips "Google Gemini" --hasta <id del último plano de la primera escena>`, de fondo. Deja `out/borrador-<id>.mp4`: enséñaselo al
   usuario y sigue. Así ve cómo queda antes de esperar todo.
5. `… hacer.py --clips "Google Gemini"`, de fondo. **Gemini es el que mejor actúa: es siempre el primero.** Una cuenta Pro hace unos 14 clips
   cada 5 horas, así que un capítulo de 28 planos sale en dos tandas. Los que no alcanzan se quedan en la fila de JARVIS y salen solos cuando
   vuelve el uso, aunque se cierre y se abra; `hacer.py` dice a qué hora. Termina el turno y dile al usuario esa hora: cuando te escriba,
   corre lo mismo y se monta. Con varias cuentas de Google conectadas, se suman. No cierres el capítulo con planos de la tarjeta para no
   esperar, salvo que él tenga prisa.
6. **Revisa** `revision/hoja.png` y mira de cerca los planos con caras y manos: `ffmpeg -ss <segundo> -i out/… -frames:v 1 x.jpg`. Si una cara cambió, una
   mano se rompió o casi no hay movimiento, borra su `clips/<id>.mp4`, cambia su `pasa` (una acción más simple, o más clara) o su `semilla`, y repite.
   Entrega el video y su portada, y di que al subirlo se marca como hecho con IA.

Lo hecho no se repite.

**De respaldo, la tarjeta.** Lo que Gemini no alcance o no quiera lo hace la NVIDIA de la computadora con `hacer.py` sin `--clips`, si el usuario
instaló su motor (Opciones → Herramientas de video → «Motor de video en tu tarjeta»): es gratis y sin límite, pero se ve menos fino. Sirve
para lugares, detalles y gente de espaldas; las peleas y las caras de cerca, a Gemini.

**Cómo escribir para Gemini:** cada clip dura 10 segundos, así que un plano puede traer una acción completa (se da vuelta, gira la espada, lanza el
corte, la piedra estalla) o una frase y su reacción. Di «adult» de quien salga y no nombres a nadie real ni de otra historia. Si contesta que no puede
con figuras públicas, el cuadro se parece a alguien: rehaz ese cuadro con otra cara, no insistas.

## capitulo.json

Mira [`ejemplo/capitulo.json`](ejemplo/capitulo.json): es un capítulo de verdad.

- `titulo`; `linea` («Capítulo 1 · El discípulo sin raíz espiritual»); `portada` (de 2 a 5 palabras; sin ella, el título); `formato`: `vertical` u `horizontal`.
- `estilo`: `real` (actores), `anime`, `3d`, `dibujo`, o una descripción en inglés. Uno solo en todo el capítulo. Si no lo dice, pregunta con esos cuatro.
- `personajes`: de cada uno, `se_ve` (en inglés: edad, cara, pelo, ropa con sus colores), `habla` (en inglés, su voz para
  Gemini, igual en todo el capítulo y bien distinta de las demás, con edad, tono y timbre: `very deep, hoarse, slow 75-year-old man`), `tono` (opcional, en
  semitonos: -2 lo hace más grave, 2 más agudo; de -4 a 4), `voz` (una `local:` distinta para cada quien, para lo que no haga Gemini; míralas con `voces`) y,
  si hace falta, `eco` (`seco`, `patio`, `cueva`, `cielo`) y `grave` (0 a 1: el pecho de un ser enorme). El narrador lleva solo `voz`.
- `lugares` (opcional): `{"plaza": "…"}` en inglés; el plano lo nombra en `lugar` y sale siempre igual.
- `planos`, en orden (las escenas con `tomas`, arriba; lo que sigue es de un plano suelto):
  - `id`; `quienes` (los que se ven, hasta 3); `cuadro` (el primer fotograma, en inglés: lugar, luz, quién, con qué gesto, distancia de la cámara).
  - `pasa` (en inglés): lo que se mueve, en orden: primero el personaje, luego la ropa, el pelo, el aire y la luz, y al final la cámara.
    `He turns his body and thrusts his palm forward, a dragon of golden fire shoots out, his robe whips around. The camera shakes.`
  - `dice`: `{"quien": "lin", "texto": "…"}`, hasta 20 palabras, con sus signos. `habla: true` si se le ve la boca: la mueve él. Ese cuadro va de frente
    o de tres cuartos, del pecho para arriba, con la boca cerrada y sin nada delante. Sin `habla`, se oye y no se ve (está de espaldas, lejos).
  - `antes` y `despues`: el aire alrededor de su frase, en segundos. `dura`: solo si nadie habla.
  - `sonidos`: `"viento cascada pasos golpe@1.2"`. Sin `@`, dura todo el plano; con `@`, cae en ese segundo; `x0.5` le baja el volumen. De largo: viento, viento2,
    cascada, lluvia, mar, fuego, temblor, noche, pajaros, ciudad, cueva, cosmos, sombra, murmullo, murmullo2, vivas, pasos, pasos2 (tierra), carrera, barre, tela, tela2,
    rayos, energia, carga. De golpe: soplo, soplo2, metal, desenvaina, envaina, golpe, trueno, piedras, hielo, rugido, grito, latido, risas, puerta, campana, sube.
  - `inserta`: cortes a otro plano mientras este sigue sonando: `[{"de": "03b", "en": 1.4, "dura": 0.9, "desde": 6}]` (a los 1,4 s se ve 0,9 s del clip de
    03b, desde su segundo 6). Cada clip de Gemini trae 10 segundos y se usan 3 o 4: de lo que sobra salen las reacciones, sin pedir otro.
  - `acerca`: `[1.3, 0.5, 0.35]` reencuadra (cuánto, y el centro a lo ancho y a lo alto); un cuarto número, `0.02`, va acercando. Del mismo clip salen
    así el plano medio y el primer plano.
  - `golpe`: el segundo en que la cámara recibe el impacto. `entra`: `destello` o `negro` (cambio de lugar o de tiempo). `empuje`: 0.01 acerca despacio.
  - `rotulo`: lo que la historia escribe en el aire («Primer sello — Liberado»). `titulo: true`: ahí sale el nombre de la serie. `ojos: 1.5`: se le encienden los
    ojos en el último segundo y medio. `portada: true` en el más fuerte. `clip_de`: usa el clip de otro plano (volver a quien hablaba).
- `musica`: `[{"desde": "<id>", "tipo": "…"}]`: apertura, gloria, tension, triste, duelo, misterio, revelacion, despertar, sombra, final. Es
  música de orquesta grabada (`musica/`). Cambia cuando cambia lo que se siente. Con `"archivo"` en vez de `tipo`, una pista del usuario, y `empieza`, desde qué segundo.
- `cierre`: `[{"texto": "Continuará…", "dura": 2.6}, {"texto": "Capítulo 2", "abajo": "…", "dura": 3.4}]`.

## Formato

`Formato: vertical` (o sin la línea): 1080×1920; las caras al centro y el quinto de abajo libre para las letras y los botones de TikTok.
`Formato: horizontal`: `"formato": "horizontal"` y 1920×1080, para YouTube: dos personajes caben frente a frente, a los tercios, y el lugar
se ve a lo ancho. La portada es la miniatura, aparte.

## Reglas

- Personajes y mundo **propios**: el género se toma, los personajes de otros no. Ninguna cara de alguien conocido.
- Violencia de aventura: el golpe se ve en la luz, el polvo y la reacción; sin sangre ni heridas. Todos los que pelean o se enamoran son adultos.
- El capítulo no vende nada. Si el usuario quiere nombrar su producto, va en el `cierre`.
- Guarda en `serie.md`, en la carpeta de al lado de los capítulos, quién es quién, sus voces, qué pasó y qué quedó abierto: el siguiente capítulo empieza leyéndolo, y copia
  `elenco/` para que todos sigan iguales.
