# El diseño de JARVIS Studio

Lo eligió el dueño el 23 de diciembre de 2026 entre varias propuestas, **para JARVIS Studio**: el tema «Grafito y lima»
(`web/src/temas/lima.css`) y su inicio, «Hoy» (`web/src/Hoy.tsx`).

**La pantalla del asistente no lleva este diseño.** Es la de siempre: su núcleo, los estilos y las entradas que cada quien
elige. En la 2.0.89 se cambió por esta sin preguntar, y al dueño le molestó con razón: perdió su cara, su intro y su
elección. De ahí la regla: antes de cambiar cómo se ve algo que él ya usa, se le enseña una imagen y se espera su sí; y una
versión nueva nunca pisa lo que alguien eligió (`web/asistente/lib/eleccion.ts` guarda una copia en `data/cara.json`).

## La idea

Un día de estreno: los videos son **carteles** a su hora. Todo lo demás es grafito, tranquilo, y el verde lima dice qué se
hace ahora. La audacia se gasta en los carteles y en ningún otro lado.

## Los valores

| Nombre | Valor | Para qué, y nada más |
|---|---|---|
| Fondo | `#0c0d0b` | La ventana y la barra de título |
| Panel, alto | `#171914`, `#1f221b` | Campos, listas; lo elegido |
| Línea | `#2a2e24` | Separar, no adornar |
| Texto, tenue | `#f3f5ee`, `#a4aa9a` | Mínimo 4,5:1 |
| Lima | `#c6ff3d`, con tinta `#12150a` | La acción principal y lo que se está haciendo |
| Rosa | `#ff4fa3`; en letra, `#ffb3d6` | Solo lo que espera por ti o falló |

- **Letras:** títulos y horas en Bricolage Grotesque (700 u 800, apretada); todo lo demás en Instrument Sans. Van dentro
  de la app (`@fontsource-variable`), con licencia OFL.
- **Tamaños:** el texto, 15 px; nada por debajo de 12,5 px.
- **Radios:** carteles y bloques, 20 a 26 px; campos y botones del menú, 10 u 11 px; las acciones, redondas.
- **Curvas:** contestar a un clic, `cubic-bezier(0.23, 1, 0.32, 1)`; lo que sube, `cubic-bezier(0.32, 0.72, 0, 1)`.

## Las reglas

1. **Una sola barra.** Una pantalla nueva entra en la barra lateral de `App.tsx` con el mismo nombre que su título; si es
   para crear algo, dentro de «Crear».
   **La barra es para los chats** (28 dic: el menú y el pie se comían el alto y solo se veían dos): cada fila del menú
   mide 32 px, el pie es una sola línea y a 1366×740 caben al menos cinco chats. Un título dice de qué trata, nunca quién
   lo hizo («Piloto automático · …»); lo terminado no lleva etiqueta y lo que está en marcha va arriba.
2. **La primera pantalla enseña lo real:** qué sale hoy, quién lo está haciendo, qué hace falta de ti. Nada de números de
   adorno.
3. **Sin tarjetas para todo.** El texto va sobre el fondo; solo llevan bloque los carteles y lo que espera por ti.
4. **Los rótulos se escriben como se dicen:** nunca en mayúsculas con letras separadas, ni puntos medios para unir datos.
5. **Sin degradados, brillos, cristal ni signos de fondo.** El único degradado es el que deja leer el texto de un cartel.
6. **Nada se mueve porque sí:** ni entradas en cascada ni tarjetas que crecen al pasar el ratón. Un cartel se reproduce al
   pasar el ratón porque enseña el video. Lo que se anima sin fin va con `steps()` o a 25 cuadros por segundo.
7. **Lo vacío invita y lo que falla dice qué hacer.** Un error explica qué pasó y cómo seguir, sin inglés ni códigos.
8. Iconos de trazo, nunca emojis. Se respeta `prefers-reduced-motion` y el foco del teclado se ve.

## Antes de darlo por bueno

Con capturas a 1366×740 (la laptop más común), 1440, 820 y 390 px, con datos del peor caso: un tema larguísimo, cinco
horas en un día, ninguna publicación, el servidor caído. Lo que corrija el dueño se anota aquí como regla, con su porqué.
