# Programación de YouTube en JARVIS

## Dirección

Una revisión de publicaciones dentro de «Mis videos»: seleccionar los videos largos disponibles, revisar el título
con su miniatura, editar sus datos y asignar fechas antes de programar el lote. Reutilizar el patrón de «Programar los
que faltan», con una lista amplia de publicaciones y una acción final que indique cuántas se confirmaron.

Referencias: `references/pinterest/youtube-programacion/moodboard.html` y `references.json`. Los patrones principales
son la lista editorial (01 y 02), el calendario con previas (03 y 04) y las filas oscuras de contenidos (05). El catálogo
visual (07 y 08) sirve para valorar el título junto a la miniatura, sin copiar otra aplicación.

## Paleta

La instrucción del proyecto prevalece sobre los colores de las referencias. Usar las variables actuales de JARVIS:
fondo `--bg` #0f0e0c, superficie `--panel` #171512 y `--panel-2` #221f1b, texto `--text` #ede6d6, secundario `--muted`
#9a907f, bordes `--line` #2e2a24, acción `--amber` #e8a33d, hover `--amber-2` #f4b04a, éxito `--ok` #8fc177 y error
`--bad` #e06c55. Mantener el tema oscuro existente; no introducir un tema nuevo.

## Tipografía

Inter / Segoe UI / system-ui, la fuente actual. Encabezado 20–24 px y 650–700; título de publicación 15–16 px y 600;
campos 13–14 px; etiquetas y estados 12–13 px. El título completo debe poder leerse y editarse.

## Forma y espacio

Bordes de un píxel y radios actuales de 8–14 px; separaciones de 8, 12, 16 y 24 px. Miniaturas horizontales 16:9,
sin recortarlas. Un cuadro de revisión ancho, con cabecera y confirmación fijas y contenido desplazable. En pantallas
estrechas, las columnas de cada publicación se apilan; controles y estado siguen visibles.

## Patrones

- En Mis videos, barra «YouTube» con pendientes y «Revisar y programar». Respeta el filtro de estilo y admite todos.
- Junto a TikTok e Instagram, calendario de YouTube del canal completo con los días ocupados, títulos y horas al
  pasar el cursor, y el próximo día libre desde mañana. Solo las fechas confirmadas llevan puntos verdes; las subidas
  pendientes se cuentan aparte. Las fechas permanecen al limpiar los archivos locales.
- Cada fila contiene selección, miniatura con vista ampliada, título editable, descripción, fecha local, estado y una
  confirmación «Título y miniatura revisados». Los videos sin miniatura explican lo que falta y permiten importar una.
- Fechas en lote con inicio, hora e intervalo editables; cada publicación permite ajustes. Indicar la zona horaria.
- Guardar borradores para continuar la revisión; no marcar como revisado automáticamente un título o miniatura.
- Un selector en la cabecera permite elegir Claude o Codex, modelo y esfuerzo para los tres botones de IA. Recuerda
  la elección de YouTube; cada petición usa esa elección y explica los límites de uso sin pedir reconectar la cuenta.
- Las recomendaciones de varios videos se aceptan juntas, con dos análisis simultáneos y una cola que sobrevive al
  cierre de JARVIS. Cada video muestra su avance o posición y conserva el modelo y esfuerzo solicitados.
- La barra de YouTube permite «Eliminar subidos del disco» por estilo, y la revisión ofrece limpieza individual.
  La confirmación manda solo los archivos de video a la Papelera; conserva proyectos, registros y publicaciones.
  Las subidas incompletas, versiones cambiadas y archivos en uso se quedan. La galería se actualiza tras limpiar.
- Un video programado muestra la fecha, el avance de subida o su error y un enlace a YouTube Studio. La selección y la
  confirmación no incluyen videos que ya quedaron programados. Los reintentos conservan el video remoto para no repetirlo.

## Evitar

La revisión incorpora «Recomendar título» y «Recomendar miniatura» en cada video. Debajo se muestran la propuesta,
su motivo y referencias con miniaturas reales, título, canal y vistas. Elegir un título vuelve a pedir revisión.
Un concepto o prompt de miniatura se distingue de la imagen importada; las referencias no sustituyen la portada.

Gráficas de analítica, contadores decorativos, nuevas paletas, métricas inventadas y confundir un cuadro del video con
una miniatura elegida. No programar publicaciones cuyos títulos o miniaturas todavía no fueron revisados.

---
