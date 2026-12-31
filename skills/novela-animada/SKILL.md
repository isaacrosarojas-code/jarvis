---
name: novela-animada
description: Hace un corto animado como de película, vertical (TikTok, Reels, Shorts) u horizontal (YouTube) - una novela, un cuento, un misterio, un dilema o un hecho real, con dos a cuatro personajes de cabeza cuadrada que hablan y actúan. ChatGPT dibuja el elenco, cada escena y la portada, Google Gemini les da movimiento y voz, y JARVIS lo edita con subtítulos, efectos, música y un cierre que presenta tu app solo al final. Úsala cuando pidan una novela, un cuento animado, una historia con personajes, un corto como los virales de muñecos cuadrados, la parte 2 de una historia, o cuando el piloto pruebe un ángulo de historia.
---

# Novela animada

Escribes **un archivo**, `momentos.json`, y corres **un comando**. `scripts/hacer.py` pide el elenco y los cuadros a ChatGPT,
los clips a Google Gemini, y monta el video. Tú decides la historia, y miras lo que sale.

`<skill>` es esta carpeta. Los scripts van con el `python` del sistema, desde la carpeta del video (la línea `Carpeta:`; sin
ella, `novela-<tema>`).

## Pasos

1. **La historia**, con lo de abajo. Listo cuando la cuentas en tres frases: quién quiere qué, qué lo tuerce y qué queda abierto.
2. **Una segunda opinión**, si hay ChatGPT: `python -B -X utf8 <base>/scripts/opinion.py momentos.json` (`<base>` es
   `video-base`, junto a esta carpeta). Te dice en qué segundo se iría la gente y qué frase sobra. Toma lo que mejora la
   historia; lo que la vuelve un anuncio, no.
3. `hacer.py --revisa`, hasta que diga «✓ bien».
4. `hacer.py --cuadros` (con `--imagenes` de la línea `Imágenes:`), de fondo. Mira `revision/cuadros.jpg`: que cada quien tenga su cara, su
   pelo y su ropa, que no sobre nadie, y que la escena se entienda sin texto. El que esté mal, borra su archivo de `cuadros/`, corrige su
   `cuadro` y repite.
5. `hacer.py` (con `--imagenes`, y `--clips`, `--resolucion` y `--tope` de la línea `Clips:`), de fondo. Tarda de 10 a 25 minutos: casi todo
   es esperar a Gemini. Termina el turno y deja que te avise.
6. Mira `revision/hoja.png` y `revision/transcripcion.txt` si dio un ⚠: si un clip dice otra cosa, salió otro personaje o se ve roto, borra
   ese `clips/esc-NN.mp4`, cambia su `accion` y repite. Entrega la ruta del video.

**La novela sale completa o no sale.** Si a Gemini se le acabó el uso o no quiso una escena, `hacer.py` para y dice a qué hora repetirlo o
qué cambiar: díselo al usuario, termina el turno y repite el mismo comando desde entonces. **Nunca** hagas planos quietos con zoom
ni entregues un video a medias, aunque haya prisa: JARVIS mide cada video terminado y no publica el que tiene imágenes quietas.

Lo que ya está hecho no se vuelve a pedir ni a gastar. Si el usuario instaló el motor de video de su tarjeta (Opciones → Herramientas de
video), a la escena que Gemini no quiso le da movimiento ella, con las voces de JARVIS.

## La historia

Un desconocido se tiene que quedar hasta el final y mandársela a alguien. **No es un anuncio**: hasta el cierre no se nombra la
app, ni un link, ni se explica nada (`hacer.py` lo rechaza).

- **Lo raro, ya pasando, en el primer segundo.** La mitad de la gente se va en el segundo 2 (TikTok Studio, 30 dic 2026). «Me estoy encogiendo»
  abría con ella de tamaño normal hablando a la cámara, y lo de encogerse llegaba después: tenía que abrir ya chiquita, junto a unas tijeras
  más grandes que ella. Se apunta en `"arranque"` y es lo que enseña el `cuadro` de la escena 1. Si lo más fuerte pasa al final, abre con eso.
- **Cómo lo hacen las que ganan** (31 dic 2026: 36 videos de la cuenta de novelas animadas en español que mejor va; la mitad pasa de 360 mil vistas y la
  mayor, de 11 millones; se toma la forma, nunca sus historias, títulos ni personajes): la premisa absurda cabe en el título; el primer segundo es una
  imagen que no debería existir, con alguien en peligro o en ridículo y otro que reacciona; antes de 10 segundos hay algo en juego que se puede contar
  (un premio, un plazo), escrito en un letrero de la escena; siempre hablan dos, de cuerpo entero y en un lugar que se reconoce; y el plano cambia cada
  5 segundos como mucho. Sus segundas partes hacen la quinta parte de vistas que la primera.
- **El conflicto en la primera frase**, dicho por alguien a quien le duele o le da gusto: «Mi abuela se va a vivir a la playa… y hoy
  repartió todo». Se entiende quién habla y qué puede perder antes de los 5 segundos.
- **Alguien pierde algo injustamente, y se ve.** A uno le toca la casa; a él, un cuaderno viejo. Quien mira ya tomó partido.
- **Cada escena cambia algo.** 3 escenas, 4 como mucho: con el cierre, de 35 a 45 segundos. Si quitas una y se entiende igual, sobra.
- **A la mitad se da vuelta**: lo que parecía basura vale, el bueno escondía algo, la regla tenía truco.
- **El remate deja una puerta abierta**: «En la última página decía… levanta la tabla del piso». Se apunta en `"sigue"`, y de ahí sale la parte 2.
- **Lo que está en juego es lo que quiere o teme el público del producto**, sin nombrarlo: que nadie valore lo que sabes hacer, empezar
  tarde, que se rían de tu idea.

No siempre es «En este pueblo…». Rota la forma, según el molde que pida el mensaje:

- **Novela**: familia o amigos, un secreto, una herencia, una traición chiquita. Se hablan entre ellos.
- **Misterio**: una pregunta que nadie contesta («¿Por qué don Teo no sale los martes?») y pistas que se ven.
- **Cuento**: lo cuenta una abuela, un niño, un perro; hay algo mágico, y una regla que se cumple.
- **Dilema**: dos cosas que quiere y solo puede una. La letra pequeña aparece a la mitad.
- **Chisme**: un vecino cambió de vida y cada quien tiene su teoría.
- **Hecho real**: algo que pasó de verdad, con **dos fuentes que lo digan** apuntadas en `"fuentes"`. Sin dos fuentes, no se hace. Nadie
  vivo sale ridiculizado, y las frases que no se sabe si alguien dijo no van entre comillas.

Se escribe como habla la gente: frases de 2 a 10 palabras, palabras de niño de diez años. Humor, ternura o susto; una sola cosa. Nada de
moralejas ni de «así gané…», cifras de ganancias, sangre, armas o niños en peligro.

## momentos.json

Mira [`ejemplo/momentos.json`](ejemplo/momentos.json): una novela entera, con su cierre.

- `tipo`: `"historia"`. `titulo`, `portada` (la rareza entera, en 3 a 6 palabras que se entiendan solas: «ME ENCOJO SI NO COBRO», no «¡ME ESTOY ENCOGIENDO!»), `gancho` (la primera frase), `arranque`, `tema`, `sigue`
  y, si sigue a otra, `parte` (2 o 3).
- `elenco`: de 2 a 4. De cada uno, `se_ve` (en inglés: edad, cara, pelo, ropa con sus colores; todos **adultos**), `es` (en inglés, cómo
  reconocerlo sin su nombre: `the young man in the yellow hoodie`), `habla` (en inglés, su voz) y `voz` (una de JARVIS, para cuando no hay clip).
  Para seguir una historia con los mismos, `"elenco_de": "<carpeta de la otra>"` y el mismo `elenco`.
- `escenas`: en orden. De cada una:
  - `cuadro`: el primer fotograma, en inglés: el lugar y la luz, quién está, dónde, con qué cara y qué tiene en la mano, y la distancia de la
    cámara. Al menos una escena en `selfie` (el brazo hacia la cámara, la cara grande): es la que más retiene.
  - `accion`: lo que pasa en 10 segundos, en inglés y en presente, con cada frase en español entre comillas en su momento. Di quién lo hace
    por como es (`the grandmother winks and whispers: "…"`), qué hace con las manos y si la cámara se mueve. Va en **2 a 4 tomas separadas por
    `HARD CUT.`**, y cada una empieza por su distancia: quien habla, el detalle (la mano, el celular), quien escucha. Gemini hace los cortes dentro
    del mismo clip, sin gastar más; una sola toma de 10 segundos cansa. Un corte no parte una frase.
  - `dice`: lo mismo que se dice, para los subtítulos: `"nico: Mi abuela se va a vivir a la *playa*…"`. Una palabra con asteriscos por frase.
    De 8 a 18 palabras por escena: con más, Gemini se salta una frase. La que sostiene la historia (la regla, el deseo, la petición) va sola en
    su toma, dicha de cerca y sin comer, llorar ni desaparecer mientras la dice.
  - Si hace falta: `suena` (`[{"palabra": "justo", "como": "risa"}]`; soplo, golpe, campana, aviso, susto, magia o risa), `hasta` (el segundo
    del clip donde cortar) y `portada: true` en la escena más fuerte.
- `musica`: `chisme`, `comedia` (sin nada, esta), `ternura`, `magia`, `intriga` o `triunfo`: la que pide lo que se siente en la historia.
- `cierre`: una escena más, con los mismos personajes mirando a la cámara: «Si tú también sabes hacer algo, crea tu cuenta gratis. El link
  está en mi perfil.» 16 palabras como mucho. El nombre y el logo del producto los pone `hacer.py`.

## Formato

`Formato: vertical` (sin la línea, vertical): 1080×1920. Las caras, al centro y lejos de los bordes; abajo queda aire para los subtítulos y
los botones de TikTok. Lleva la portada de primer cuadro.

`Formato: horizontal`: `"formato": "horizontal"` en `momentos.json`, 1920×1080. Los personajes van a los tercios, frente a frente, con el lugar a lo
ancho, y el `selfie` deja ver más fondo. La portada es la miniatura, aparte.

## Para que Gemini lo haga a la primera

- **Todos son adultos, y se dice** (`two adult friends in their late twenties`). Con muñecos cabezones, en un cuarto oscuro o llorando, cree que son niños en peligro.
- **Nada que parezca de otro.** Ni marcas, ni estudios, ni personajes. Si contesta «third-party content», lo que no acepta es la imagen: vuelve a
  pedir ese cuadro con `"estilo": "marionetas"` arriba en `momentos.json` (muñecos hechos a mano, de madera y lana), que es el que más acepta y el que menos se parece a nada.
  Usa el mismo estilo en todo el video.
- **Tono de comedia o de ternura** dicho en la `accion` (`warm family comedy`). «Tira», «grita», «bota a la basura» y las lágrimas se cambian por gestos.
- En el `cuadro`, los personajes por como son, no solo por su nombre, y **quién no sale** si hay otro parecido en el elenco.
