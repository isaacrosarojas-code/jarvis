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
