# Animaciones de la cara de JARVIS

Cómo se hicieron las entradas (intros), las cintas de luz del núcleo y los movimientos del panel en 2.0.27, y cómo se
añade otra.

## Estudiar un video de referencia, cuadro por cuadro

1. Hojas de contacto: `ffmpeg -i video.mp4 -vf "fps=4,scale=288:-1,tile=8x4" hoja_%02d.jpg` (4 cuadros por segundo).
2. Los cuadros clave, recortados y más grandes: `ffmpeg -ss <s> -i video.mp4 -frames:v 1 -vf "crop=…,scale=576:-1"`.
3. Se anota cada tiempo: qué entra, cómo se mueve, qué color, qué hace la cámara. Eso se vuelve la tabla de tiempos en
   la cabecera de la intro (ver `intros/portal.ts`).

Se copia la idea y el ritmo, nunca el material: todo se dibuja con código.

## Lo que se sacó de los dos videos del 7-dic-2026

- **Web inmersiva** (portafolio 3D): arco de piedra en un bosque con chispas azules → el arco revienta → vórtice azul con
  brazos en espiral y borde que chisporrotea → blanco → núcleo azul → hilos de luz que entran como seda → se juntan en un
  haz que sube → flor de luz con un visor (marco, líneas a etiquetas, titular grande a la izquierda) → estela de fuego
  dorada. De ahí salen «Portal», «Cintas de luz» y «Cometa dorado», y las cintas y el vórtice del núcleo.
- **Panel de administración**: la pantalla se abre en círculo desde una esquina, las tarjetas llegan en cascada
  desenfocadas, los números suben contando, barras finas de avance bajo cada número, la tarjeta señalada se levanta un
  poco. De ahí: `jvRevelaEsquina` y las tarjetas de `Indicadores` en `StudioWidget.tsx`, la capa de JARVIS Studio que se
  abre en círculo y la ventana de elegir intro.

## Añadir una intro

1. Un archivo en `web/asistente/intros/` que exporte un `Intro` (`comun.ts`): `id`, `nombre`, `descripcion`, `duracion`
   (ms hasta que aparece JARVIS), `portada` (el instante de la foto de su tarjeta) y `crear`.
2. `crear` prepara todo con `azar(semilla)` (se ve igual cada vez) y devuelve el pintor. El pintor no guarda el tamaño: lo
   recibe en cada cuadro. Si `ms` vuelve atrás (la vista previa repite), empieza de cero. Con `mini`, menos partículas.
3. Texto con `texto()` (con `p` se escribe letra por letra sin correrse) y el nombre con `nombreConPuntos(nombre)`: el
   usuario puede haberle puesto otro nombre.
4. Su sonido en `sfx.introSonido` (`lib/sfx.ts`), al compás de su tabla de tiempos.
5. Añadirla a `INTROS` (`intros/index.ts`) y a `IdIntro`.
6. Comprobar: empaquetar `intros/` con esbuild en una página suelta y sacar cuadros con Playwright en los tiempos clave
   (pantalla grande y 320×180), y luego la cara entera con «Ver en grande».

## Cuidado

- El lienzo del núcleo (`ui/Nucleo.tsx`) no se dibuja con la ventana escondida (`deFondo`).
- Nada a pantalla completa con fondo: en 2.0.13–2.0.26, `.ligero .hp` le ponía fondo a la capa entera y tapaba el
  reactor en las computadoras sencillas.
- En un `display: grid`, las columnas con números largos van con `minmax(0, 1fr)`, o empujan el panel hacia afuera.
- «Reducir movimiento»: el arranque queda en un fundido con el nombre y las cintas no se mueven.

## Los estilos del núcleo (2.0.28)

Cómo se ve el asistente en el centro: `web/asistente/estilos/`. «Clásico» es la escena 3D (`scene/`); los otros doce
(estrella, agujero negro, plasma, metal líquido, nebulosa, galaxia, planeta, cristal, burbuja, fuego, aurora,
tormenta) son sombreadores de fragmentos que pinta `ui/Orbe.tsx` a pantalla completa con `estilos/motor.ts` (WebGL 1,
GLSL ES 1.0). Todos reciben lo mismo (`glsl.ts`): voz, despierto, escucha, piensa, habla y el color del estado, y
terminan con `aces()` + `acabado()` (los colores ya van pensados para la pantalla: sin corrección de gamma, que deja
los negros grises).

- Realismo: ruido fractal en 3D sobre la esfera (no en 2D, o se ve pegado), oscurecimiento hacia el borde, Fresnel en
  vidrio y metal, dispersión por canal en el cristal, desviación de la luz paso a paso en el agujero negro, cruces de
  difracción en las estrellas de la nebulosa, película fina en la burbuja. Nada de fondos grises ni de colores planos.
- Rendimiento: `Orbe` dibuja a menos resolución y la ajusta según el ritmo de cuadros (35–85 %); en modo ligero, 30
  cuadros; escondido no dibuja. Con un estilo realista el reactor HUD queda en «suave» (`Nucleo.tsx`).
- Añadir uno: escribir su `frag` en `espacio.ts`, `materia.ts` o `cielo.ts`, sumarlo a `ESTILOS` y a `IdEstilo`, y
  sacar cuadros con Playwright (`--use-gl=angle --use-angle=swiftshader`) a 800×450 y a 1440×860 antes de darlo por
  bueno. Si no compila en una tarjeta, `Fondo.tsx` vuelve solo al clásico.
- La pantalla: barra de iconos a la izquierda (`jw-dock`), ajustes desplegables (`jw-panel`, cerrados de fábrica) e
  indicadores abajo a la izquierda; la telemetría solo aparece si hay datos.
