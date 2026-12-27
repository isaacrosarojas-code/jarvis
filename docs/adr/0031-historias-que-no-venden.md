# Historias que no venden, y el ángulo que gana se repite

Fecha: 2026-12-26

## Contexto

Con 28 videos del piloto medidos en TikTok, todos quedaron entre 92 y 157 vistas (uno recién salido, 24): mediana de 129, un
compartido y ningún comentario. TikTok los enseñó a su primer grupo de prueba y ahí se quedaron, con cualquier ángulo,
tema u hora. Al leer doce guiones y mirar sus cuadros:

- El «ángulo» (error común, lista de 3, mito…) solo cambiaba las palabras. Los doce contaban lo mismo: alguien tiene un
  problema, Kachin-Go lo resuelve, pregunta final. Los mismos cuatro personajes, la misma cocina, la misma luz.
- El aprendizaje elegía entre cosas iguales: el mejor (157) y el peor (92) son ruido.

Afuera, el formato «En este pueblo todos… menos yo» (muñecos de bloques en 3D, narrados en primera persona) pasó los 100
millones de vistas en un video de noviembre. En una medición de 1.227 videos de 29 cuentas, cuentas que hacían de 400 a
2.000 vistas tuvieron historias de 255 mil a un millón (note.com/plattypuus, 11 dic 2026). Se hacen con Roblox Studio o
Blender, no con IAs de video: piden de 25 a 45 cortes por video, y un clip de Gemini o Flow cuesta y dura diez segundos.

## Decisión

- **Un estilo nuevo, `en-este-pueblo`**, dibujado con three.js en la computadora: un pueblo y unos muñecos de diseño propio
  (no imitan los de ningún juego), unas 35 tomas por minuto, una voz de JARVIS por personaje. No gasta créditos.
- El ADR 0030 quitó los personajes que hablaban por código: eran un parche para salvar un video sin clips y se veían mal.
  Esto es otra cosa, un formato que de verdad se hace así; la novela con avatares sigue saliendo de las IAs de video.
- **La historia no nombra la marca ni pide nada**: `hacer.py` lo rechaza. La invitación va en el texto de la publicación.
- **Los ángulos son moldes de historia** (`server/piloto-angulos.ts`): dos videos cada uno, se comparan con la mediana de la
  cuenta, el que despega (tres veces lo normal, 400 como mínimo) se lleva dos de cada tres videos y el que no, descansa
  tres semanas. Se vende en uno de cada cinco, y solo cuando algo ya se ve.
- **Lo que se ve afuera ordena las pruebas** (`server/piloto-tendencias.ts`): lo más visto de la semana en YouTube Shorts,
  con yt-dlp. La búsqueda de TikTok pide una sesión con código QR y no se podía contar con ella.

## Consecuencias

- Sin créditos para clips, el día igual tiene sus videos.
- Nada garantiza un viral: lo que cambia es que cada video prueba algo distinto y que lo que funciona se nota y se repite.
- La moda del pueblo pasará. El molde, el motor y la medición sirven para la que siga: se cambia `HISTORIAS`.

## Cambio del 27 de diciembre de 2026

El dueño vio la primera muestra: el guion le pareció perfecto y los muñecos de bloques, feos; la voz, cortada frase por frase.
Primero pidió los avatares de los videos de antes; al ver lo que cuestan (de cinco a siete clips por historia, y las cuentas
gratis dan ocho al día para tres videos), eligió este estilo por salir gratis y completo, pero mucho mejor hecho.

- **El estilo se rehízo entero**: mallas de una pieza, pelaje y tela, movimientos capturados (KayKit, CC0), luz de cine y desenfoque.
  Se compararon personas y animales con el mismo guion: ganan los **animales** (cada uno se distingue de lejos y ninguno cae en
  lo raro de una cara humana casi bien), y son de lo más visto afuera esta semana. El capibara es la cara de la cuenta.
- **La voz se graba de corrido**: todo lo que alguien dice seguido va en un solo pedido, con el segundo de cada palabra.
- **La app se presenta al final, y solo ahí**, en unos cuatro segundos. `hacer.py` rechaza el nombre de la app, «gratis» o «link» antes
  del cierre. Ya no hay videos aparte «de venta»: cada historia invita.
- **Partes**: una historia apunta en `sigue` la pregunta que dejó abierta, y uno de cada tres videos la continúa (tres partes como
  mucho, nunca dos seguidas, y no si la anterior quedó bajo lo normal).
- Se probó contar la misma historia con clips de los avatares: funciona, pero depende de cuotas ajenas y se quitó.

## Segundo cambio del 27 de diciembre de 2026

El dueño pidió parecerse a los videos que de verdad se ven: cabezas cuadradas, nadie flotando, voces sueltas. Se midieron con
`/api/referencias` el original (15 s, 38 palabras, algo cambia cada 1,17 s, el narrador le habla a la cámara de cerca) y cuatro
historias de la semana (de 58 a 113 s, con muchas menos vistas).

- **La gente vuelve a ser de bloques, bien hecha**: cajas de cantos redondos en `seres.js`, con la cara **dibujada** (los ojos y la boca de
  volumen eran lo que se veía feo), ropa, peinados y sombreros propios. Los animales se quitaron: había dos sistemas y uno sobraba.
- **Flotaban de verdad**: en el cerro el suelo es una loma y los pies quedaban 0,46 m por encima; en el cuarto se hundían 0,12 en la
  alfombra. `director.js` mide el suelo con un rayo en cada sitio, `seres.js` planta los pies con la rodilla que haga falta, el que camina
  avanza lo que mide su paso, y bajo cada uno va su sombra de contacto.
- **El narrador te lo cuenta a ti**: la cámara `selfie`, dos veces como mínimo.
- **Más cortas**: de 60 a 175 palabras (antes, de 85 a 230); lo mejor, de 90 a 130.
- **La voz cambia ella misma** de rapidez, tono y ánimo al hablar (`como` en `/api/voz/generar`); antes se estiraba el audio después, y eso
  suena a robot. Una voz clonada ya no la inventa Chatterbox palabra por palabra: la dice la neural de su género y se pasa a su
  timbre (`voz_propia.py --convertir`), sin palabras repetidas y con el segundo exacto de cada una.
