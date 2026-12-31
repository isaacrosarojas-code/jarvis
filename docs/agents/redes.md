# Redes: trabajar con la cola de TikTok, Instagram y YouTube Shorts

Cómo funciona está en la cabecera de `server/redes/index.ts` y en los ADR 0002 (TikTok por su página) y 0003 (Instagram
por la nube). YouTube Shorts va por la API con el canal de Opciones → YouTube, y se activa aparte en su fila de Redes
(cabecera de `server/redes/youtube.ts`; sus subidas, por `ref`, en `data/redes/youtube.json`). Esto es lo que un hilo
necesita para mirarla o moverla sin escribir scripts nuevos.

## Varias cuentas

Cada cuenta de redes (`server/redes/cuentas.ts`, «Agregar cuenta» arriba en Redes y en Mis videos) es una copia entera
de lo de abajo: su TikTok con su sesión aparte (`crearNavegador`: página `redes-<id>` en la app, o su Edge con su perfil y
su puerto sin ella), su ritmo, su cola (`data/redes/cuentas/<id>/redes.json`) y su piloto con su brief
(`data/piloto/cuentas/<id>/piloto.json`). La principal es la de siempre (`data/redes`, `data/piloto`) y es la única con
Instagram y YouTube. Las rutas `/api/redes…`, `/api/piloto…` y las marcas de `/api/videos` van a la de `?cuenta=<id>`;
la interfaz la pone sola (`web/src/cuenta-redes.ts`). Un video que ya es de una cuenta no se ofrece en las demás.

## Antes de programar

- **Nunca un video animado con imágenes quietas** (el dueño, 29 dic). `server/quieto.ts` mide el archivo de los estilos con
  `animado` en `cards.json`: con más de 30 % quieto no entra a la cola, ni a mano ni con el piloto, que lo manda rehacer.
- Se publica lo de **El Diff**. Los de `video-explicativo` llevan el cierre de su propio canal: pregunta antes de
  programar uno en las cuentas del usuario.
- «Súbelos todos» se refiere a los de El Diff. Antes de encolar varios, enseña la lista (estilo y carpeta) y espera el sí.
- El piloto automático (Redes → Piloto, `server/piloto.ts`) programa solo lo que hace, en el siguiente hueco del ritmo,
  con el texto que escribe el agente (`programarVideo`). Lo enciende el usuario; un hilo no lo enciende ni lo usa para
  programar lo de otros. Aprende de lo publicado: empareja cada turno con su video de la cuenta (por la hora y el texto)
  y guarda sus vistas en `metricas`; un video cuenta para aprender a las 12 h de salir.
- «Borrar los que ya subí» se refiere a los archivos del disco (a la Papelera), no a las publicaciones. Si no está claro,
  pregunta en una línea.

## Mirar y mover

`npm run redes` enseña la cola de cada red, de hoy en adelante, y lo que falló, con la `ref` de cada una. Las órdenes
están en la cabecera de `scripts/redes.ts`: `nube` (lo que espera en el Worker de Instagram), `quitar`, `reintentar` y
`deshacer`. Lo que cambia algo va por la API de JARVIS, que también lo quita de la red.

- Mover una ya programada es `quitar` y volver a programarla: la API no cambia la hora de una publicación. `quitar`
  vale también para una ya programada que aún no sale: en TikTok la borra de la lista de TikTok Studio (por su texto y
  su hora, `quitarDeLaLista`), queda descartada y su hueco, libre. Borrar una publicación no se deshace: pide el sí antes.
- Lo que falla al subir se reintenta solo a los 20 minutos, en el siguiente hueco, hasta 3 veces (`fallos`,
  `REINTENTOS_SOLOS`); después queda en «Falló» con su captura en `data/redes/fallos/`. Una ventana nueva de TikTok que
  tapa la página se cierra en `server/redes/tiktok.ts` con un `addLocatorHandler`, sin cambiar ajustes de la cuenta.
- Programar es `POST /api/redes/borradores` (los textos que escribe Claude) y después `POST /api/redes/programar`, con la
  `cardId` y las rutas. Cada una cae en el siguiente hueco libre del ritmo (`ritmo` en `data/redes/redes.json`). El
  texto lo escribe el agente del hilo que hizo el video, el que sea (`server/redactar.ts`), y los `#hashtags` que trae
  el texto pasan a `tags` (`sinTagsEnTexto`): escritos de corrido, TikTok se come letras y el texto no queda.
- El ritmo lo elige el usuario en «Mis videos» → Ritmo de publicación (`/api/redes/ritmo`; el de YouTube,
  `/api/youtube/ritmo`). En los verticales hay dos modos: «Las mejores horas» (`modo: 'mejores'`, las de
  `HORAS_MEJORES` en `shared/ritmo.ts`, de serie, separadas por `SEPARACION_MEJORES` horas: seguidos se quitan alcance) o «Yo elijo la hora» (`fijo`: `desde` y `cadaMin`). Cambiarlo no
  mueve lo ya programado: eso es `POST /api/redes/reacomodar`, que solo se hace si el usuario lo pide. Mueve lo de la cola y lo de Instagram (otra vez a la nube con su `ref`, sin subir el video); lo
  que ya está en TikTok se queda a su hora.
- Una hora fuera del ritmo (p. ej. hoy a las 17:00) no tiene API: `quitar` la que aún está en `cola`, parar el servidor,
  poner en `data/redes/redes.json` su `estado: "cola"` y su `cuando`, y arrancarlo otra vez; la sube con esa hora.
- La API está en `http://127.0.0.1:$PORT`. El puerto de la copia en que trabajas está en `$PORT`, y no siempre es 4848.
  La app instalada (la de venta) no trae redes: la cola vive en el JARVIS del repo, que se arranca con
  `PORT=4849 node --import tsx server/index.ts` si la instalada ya ocupa el 4848.
- Los finales de El Diff pesan cerca de 1 GB. Varios a Instagram a la vez, o junto con una subida a TikTok, saturan la
  conexión y la nube responde «No llegué a la nube de JARVIS: fetch failed»: reintenta de uno en uno (unos 11 minutos
  cada uno; 25 de octubre).

## Dónde mirar cuando algo falla

- `data/redes/redes.json`: cada publicación, con su `estado` y su `error`.
- `data/redes/fallos/*.png`: la captura de la página de TikTok en el momento del fallo. Cuando TikTok cambia su página,
  se rompen los selectores de `server/redes/tiktok.ts`: empieza por la captura. TikTok alterna dos páginas de fecha y
  hora, y `ponerHora` usa la que le toque: `ponerEnCampos` (`14:30` y `2026-10-30`) o `ponerEnMenus` (`13:00` y
  `23 oct 2026`).
- Con la ventana de JARVIS abierta, TikTok va en la página `redes` del navegador integrado, con su perfil
  (`persist:redes`), sin otra ventana: «Conectar» en Opciones → Redes la enseña ahí para iniciar sesión. Sin la ventana,
  va en un Edge con el perfil `data/redes/perfil` y el puerto CDP 9334. Las dos sesiones son aparte: la de una no vale
  en la otra. `POST /api/redes/tiktok/conectar` abre la página de iniciar sesión en el que toque. En la app, Google
  rechaza su inicio de sesión («el navegador no es seguro»): si la página va a `accounts.google.com`, JARVIS la devuelve
  al login, abre Edge con ese perfil para ese paso y, al ver la cuenta ahí, pasa las cookies de la red a la app y cierra
  Edge (`conGoogle` y `pasarDeEdge`). TikTok Studio pone «¿Salir del sitio?», que la app no contesta y que cancela
  cada navegación: antes de mover la página va `sinAviso` (la ventana ya lo ignora sola). Su tour de novedades
  (`.react-joyride__overlay`) tapa la página la primera vez en un perfil y con cada novedad: lo cierra `cerrarTour`.
  Lo que sube se ve en Mis videos, a la derecha (`enNavegador`); en Opciones, solo mientras inicias sesión.
  JARVIS Studio va en un marco dentro de la cara: el puente con la ventana lo pone `web/src/marco.ts`, que se carga antes
  que `Navegador.tsx`. Si el panel de la derecha no sale al pulsar «Conectar», empieza por ahí (2.0.27–2.0.33 no salía).
- La nube de quien usa la app que se vende está en su cuenta de Cloudflare, y JARVIS la monta y la pone al día con su
  token (`server/redes/cloudflare.ts`, cambio del 2026-10-24 en el ADR 0003).
- La nube lee `JARVIS_NUBE` y `JARVIS_NUBE_SECRETO` de las variables del usuario, igual que el servidor
  (`leer()` de `server/opciones.ts`). Se despliega con `npm run nube -- deploy`. Borra de R2 cada video al publicarlo;
  lo que aún espera puede no tener otra copia, así que «limpiar la nube» nunca toca lo pendiente.

## El perfil de TikTok

La foto se pone con `POST /api/redes/tiktok/foto {ruta}` (`ponerFoto` en `server/redes/tiktok.ts`); comparte la página con la cola, así que con algo
subiendo contesta 409. TikTok tarda unos 5 minutos en enseñar la nueva: verla vieja al momento no es un fallo. El nombre (una vez cada 7 días), el usuario (cada 30) y la descripción (80 letras) se cambian en «Editar perfil»: enseña antes
cómo queda y pide el sí. Si se guardan juntos, TikTok puede dejar fuera la descripción: vuelve a mirarla. Al cambiar el usuario, `GET /api/redes` lo relee.
