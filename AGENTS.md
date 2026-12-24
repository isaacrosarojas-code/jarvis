# JARVIS 2.0

Una app local donde cada skill es una card: describes el trabajo y el agente lo hace a la vista.

## Dónde buscar

Antes de explorar un área, lee su entrada en `docs/agents/mapa.md`: servidor y proveedores, sesiones, estudio de video,
galerías, redes, navegador, Ideas, radar, requisitos y React. Cada módulo amplía lo suyo en su cabecera.
Los campos de una card están en `Card` (`shared/types.ts`).
El asistente de voz («Oye JARVIS», memoria, recordatorios, voces, control de la PC) vive
en `asistente/` y su cara en `web/asistente/` (`web/index.html`, lo primero que se ve); JARVIS Studio es `web/estudio.html`, que se
abre en una capa desde su esquina. Lo levanta `server/asistente.ts`. Lo de cada quien va en su carpeta de datos
(`asistente/datos.mjs`), nunca en el repo, y en el código no va el nombre de nadie: sale de `usuario()`.

Para mirar o mover la cola de TikTok e Instagram, o decidir qué se publica, lee `docs/agents/redes.md`. Para ver cómo va
o fue un hilo (turnos, costo, errores, lo que sigue de fondo, disco libre): `npm run hilo -- <id>`.

Al compilar o publicar una versión, lee `docs/agents/publicacion.md`: los comandos y cómo verificarla. Si algo va lento o calienta: `docs/agents/rendimiento.md`.

## Al editar la app

- Lo de `web/` se ve al instante en la copia que corre (recarga de Vite).
- Lo de `server/` o `shared/` se aplica con «Reiniciar backend», que no deja si algo trabaja (agentes, redes, Ideas).
- El servidor escucha en `$PORT`: la app instalada usa 4848, y la copia donde trabajas puede usar otro.
- Comprueba con `npm run typecheck` y `npm test` antes de dar algo por hecho, y con `npm run comprobar-skills` si tocaste
  `skills/`. Un solo test: `node --import tsx --test <archivo>`.
- La app que se vende es de Electron (`electron/main.ts`, ADR 0004) y sale de `npm run compilar`, para Windows, Mac y
  Linux (ADR 0006: lo de un sistema lleva su par en los otros); lo que solo sirve aquí
  se esconde con `VENTA` (`shared/venta.ts`). No hay cobro, cuentas ni servidores propios: `SERVICIOS = false`
  (`shared/marca.ts`) esconde lo heredado de Sloth que dependía de ellos (comunidad, apoyo, nube, celular). No lo
  vuelvas a encender ni enlaces servicios de terceros como si fueran de JARVIS.
- Escribe los JSON con `guardar()` de `server/disco.ts` (temporal y reemplazo), no con `writeFileSync`.
- El Markdown se dibuja con `web/src/markdown.ts`, que no deja pasar HTML: no uses `marked` directo.

## Herramientas en esta máquina (Windows)

- Edita los archivos con Edit. Para un script de un solo uso, escríbelo con Write como `.mjs` o `.py` en `$TEMP` y
  córrelo. Los parches con heredoc o `node -e` rompen las comillas, los `\n` y las rutas `C:\`, y `/tmp` de Git Bash no
  es la misma carpeta para Node ni para Python. Los finales de línea los fija `.gitattributes` (LF).
- Lo que lances de fondo (subagentes, Monitor, servidores de prueba): termina el turno y deja que te avisen. Al acabar,
  ciérralo con TaskStop.
- Las capturas del navegador van a `data/navegador-capturas/`, la única carpeta donde su MCP puede escribir.
- Con `grep -r` en Bash, excluye `trabajo/`, `data/`, `dist/` y `node_modules/`. La herramienta Grep ya los salta.
- Lo que aprendas del proyecto va al repo (`docs/` o la skill), donde lo leen los demás hilos, no a tu memoria.

## Reglas

- Rápida y sencilla antes que completa. Antes de añadir algo, pregunta si se puede quitar otra cosa. Lo que se anima sin
  fin va con `steps()`: suave, gasta CPU siempre.
- JARVIS Studio lleva «Grafito y lima» (`web/src/temas/lima.css`, `PRINCIPAL` en `temas.ts`); lee `docs/agents/diseno.md`
  antes de tocar una pantalla. La cara del asistente (núcleo, estilos, entradas) es otra cosa: su aspecto no se cambia sin
  enseñarle antes una imagen al dueño y tener su sí. No inventes colores, salvo los logos de otras marcas
  (`web/src/Logos.tsx`). El logo es `web/public/icon.svg`. Los iconos son de trazo (`web/src/Iconos.tsx`), nunca emojis.
- La interfaz y los comentarios van en español.
- Las skills viven en `skills/`. JARVIS dev las lee de ahí (su Claude usa `data/claude`); `~/.claude/skills` es de la
  JARVIS instalada, como en la compu de cualquier cliente. En los scripts, las demás skills se buscan en `JARVIS_SKILLS`.
  Mejorar una skill es editar su carpeta y hacer commit en este repo.
- Todo estilo de video que crees nace con su card: al terminarlo, añádelo a `cards.json` en el mismo turno, sin
  preguntar, con título, icono y descripción en español, y sus `etapas` con su `fase`. Si ya tenía card, actualízala.
  Lo de cada quien (poses, huellas, modelos 3D, material de otros) no entra al repo: va en `.gitignore`.
- Los estilos de video comparten `skills/video-base`: el lote, los errores ya vistos, la portada que todo vertical lleva
  de primer cuadro (`PORTADA.md`) y los scripts (ver su `LEEME.md`). Lo que
  se repetiría en dos estilos va a la base. Un estilo se hace con `momentos.json` y `hacer.py` (`MOTOR.md`), también
  `video-el-diff`; su plantilla la afina el usuario a mano y no se toca desde la base.
- Este archivo entra en cada hilo que programa JARVIS, y un test lo para en 1.000 palabras. Lo que entra, saca otra cosa.

## Agent skills

### Issue tracker

GitHub (`isaacrosarojas-code/jarvis`, público: código, versiones y la página de descargas en gh-pages): usar la cuenta del dueño del repo para `gh`, commits y push; comprobarla antes de operar.
Nunca subas datos privados (cerebro, cuentas, ventas, clientes, llaves): `data/` y `trabajo/` no entran al repo.
Issues, sub-issues y bloqueos nativos: `docs/agents/issue-tracker.md`.

### Triage labels

Las cinco etiquetas por defecto (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), más `especificacion` y `bloqueado`. Ver `docs/agents/triage-labels.md`.

### Domain docs

Un solo contexto: `CONTEXT.md` y `docs/adr/` en la raíz. Ver `docs/agents/domain.md`.
