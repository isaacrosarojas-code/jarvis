# Mapa de JARVIS

Cada módulo explica lo suyo en su comentario de cabecera, y los campos de una card están en `Card` (`shared/types.ts`).
Este es el mapa:

- `server/index.ts`: un solo servidor Node (en `$PORT`; 4848 en la app instalada) con la API en `/api/*`, el WebSocket en `/ws` y Vite como
  middleware para la interfaz.
- `server/claude.ts`: Claude con `@anthropic-ai/claude-agent-sdk`, en streaming; la sesión sigue viva entre turnos y
  carga las skills y el CLAUDE.md del usuario. Lo traduce todo a `AgentEvent`, lo único que conoce la interfaz; otro
  proveedor sería otro adaptador que cumpla `AgentRun` (`server/agent.ts`).
- `server/codex.ts`: adaptador de Codex; usa `server/codex-rpc.ts` y traduce sus mensajes al mismo `AgentEvent`. Su
  costo es a precio de la API, con la tabla que `server/precios.ts` baja de LiteLLM con cada versión de Codex.
- `server/opencode.ts`: adaptador de OpenCode 2, la versión gratis (con la cuenta de OpenCode de cada quien, que se crea
  gratis y se conecta en `server/cuenta-opencode.ts`; primero sus modelos gratis de Zen y luego los de pago), hecho
  como el de T3 Code: un solo `opencode serve` para todos los hilos, con sus datos en `data/opencode`; cada hilo es una
  sesión en su carpeta, con las instrucciones de JARVIS y su navegador (un MCP que solo él puede usar). Se prueba con un
  turno grabado (`opencode.grabacion.json`). Cada `conexion` se devuelve con `soltarConexion`: un minuto sin hilos ni
  consultas cierra el servidor, y un inicio de sesión lo conserva hasta autorizarse, cancelarse o vencer. ADR 0009 y 0010.
- `server/agentes.ts`: el programa de cada agente no viene en el instalador: se baja al elegirlo (bienvenida, Opciones o
  el primer mensaje de un hilo suyo, `conAgente`) a `%APPDATA%\jarvis\piezas\agentes`. En el repo, Claude Code, Codex y
  OpenCode ya están en node_modules. Un proveedor nuevo es una entrada más en `AGENTES` y en `PROVEEDORES`
  (`shared/providers.ts`). «Actualizar los agentes», arriba a la derecha del hilo nuevo (`AvisoAgentes`), baja la versión
  más nueva de npm de Claude Code, Codex y OpenCode a `<agente>/versiones/<versión>` (`AL_DIA`); se usa siempre la más
  nueva, la de la app o la bajada.
- JARVIS no depende de una sola IA (`server/ias.ts`): si la que toca llega a su límite, pierde la sesión o tiene un pago
  pendiente, sigue otra conectada. El piloto le pasa el hilo (`relevar`, con `Sessions.setModel`), las respuestas sueltas
  cambian solas (`redactar`) y la voz y las reuniones preguntan a `/api/ia/responder` (`asistente/bridge/otra-ia.mjs`):
  esa otra solo conversa, las manos siguen siendo de Claude.
- Seguimiento (`server/seguimiento.ts`, `shared/seguimiento.ts`, `web/src/Seguimiento.tsx`): pendientes con su hora, en
  `data/seguimiento/`. La fecha se lee por código («el viernes a las 9»), sin IA. Por voz lo atiende el puente antes que
  ningún cerebro; las «## Tareas» del resumen de una reunión entran solas; avisa la cara (`web/asistente/lib/avisos.ts`).
- «Mi equipo» (`server/oficina.ts`, `shared/oficina.ts`, `web/src/Oficina.tsx`, `#/equipo`): las partes de JARVIS vistas como
  ocho agentes con puesto, cada uno en su cuarto. Cada informe se arma por código con lo real (turnos del piloto, carpeta del
  video, competencia, cuentas de Google, cola y vistas), sin IA. Un video se propone, no se hace. Con `auto.aprobarGuion` cada video se para en su guion hasta tu sí (`turno.aprobar`; a las 2 h sigue).
  - Se mueven (`web/src/Agente.tsx`): `web/public/equipo/<id>.mp4`, atento, y `<id>-habla.mp4`, hablando. Salen de un clip
    de Gemini de 10 s desde su imagen (los 4 primeros segundos escucha y luego habla, con la cámara fija), en dos bucles sin
    sonido cuyo final se funde con el principio.
  - Hablarles (`/api/oficina/conversar`, frase por frase): una sola conversación de Claude abierta (`server/charla.ts`) hace de
    los ocho. Antes de contestar lee lo que JARVIS sabe hoy (`dossier` en `server/oficina-saber.ts`: el piloto, la cola, las
    vistas, la competencia, las reglas y productos del cerebro en `oficina-negocio.ts`) y puede pedir trabajo (`HACER`: buscar en
    TikTok, leer las vistas). Contestan `[Nombre] frase` y una línea `@@ {json}` con lo que apuntan o proponen.
  - Lo que apuntan (`server/oficina-memoria.ts`, `data/oficina/memoria.json`): órdenes, datos e ideas. Las órdenes van también al
    pedido de cada video del piloto (`ordenes`).
  - La reunión (`web/src/Sala.tsx`, enlace `/reunion/<código del día>`): una videollamada con tu cámara y tu voz, y la dirige
    quien usa JARVIS: Abril saluda en una línea y nadie habla hasta que se lo piden. Su lógica, sin pantalla y con sus pruebas, en
    `reunion-equipo.ts`: a quién le toca, interrumpir, callarse, «sigue», no oírse a sí mismos, el acta. `oido.ts` pasa tu voz a
    texto con el oído local; `pantalla.ts` toma una foto de lo que compartes con cada pregunta. Cada frase suena según se hace
    (`/api/voces/oir`, `corrido` en el puente). Las voces son las de Latinoamérica: las «que conversan» tardaban de 2 a 17 s.
  - En tu Google Meet (`web/src/equipo-en-meet.ts`): la misma reunión; el equipo entra por `electron/reunion.ts` como invitado
    («Equipo de JARVIS (IA)»), su cámara es un lienzo con todos (`reunion:camara`) y te oye por los subtítulos de Meet.
- «Hoy», el inicio de JARVIS Studio (`server/hoy.ts`, `shared/hoy.ts`, `web/src/Hoy.tsx`, `#/hoy`): cada hora del ritmo con
  su video (salió, en cola, haciéndose o por hacer), lo que hace falta de ti y la semana. Junta lo que ya saben redes, el
  piloto, el equipo y Seguimiento; sin IA. El diseño y sus reglas: `docs/agents/diseno.md`.
- «Videos de referencia» (`server/referencias.ts`, `shared/referencias.ts`, `web/src/Referencias.tsx`, `#/referencias`): un
  video que subes o enlazas se mide una vez (`skills/como-tu-referencia/scripts/estudiar.py`: cortes, cámara, letras,
  color, música) y queda en `data/referencias/<id>/`; «Hacer un video así» abre un hilo del estilo `como-tu-referencia`,
  que arma el tuyo con esa ficha y lo compara lado a lado. Se copia la edición, nunca su material. «Mi rostro»
  (`server/rostro.ts`, `web/src/Rostro.tsx`, `data/rostro/`): las fotos y el video de quien quiere salir en los suyos, con su permiso;
  van en la línea `Rostro:`.
- Los demás agentes, como en T3 Code (ADR 0012), cada uno con su cuenta y su catálogo en `server/proveedores.ts` y su fila
  en Opciones (`CuentaAgente`): DeepSeek es Claude Code con la API de DeepSeek (`server/deepseek.ts`), y lo mismo
  OpenRouter (`openrouter.ts`, su catálogo filtrado y con buscador), FreeLLMAPI (`freellmapi.ts`, el programa gratis que
  cada quien instala; JARVIS lo busca en esta computadora) y Ollama (`ollama.ts`, los modelos que cada quien corre en su
  computadora o en la nube de Ollama; sin llave, y antes de cada mensaje comprueba que el modelo se cargó con contexto
  para un hilo, ADR 0029): los cuatro, en `server/otra-api.ts` (ADR 0021); Grok,
  Antigravity, Gemini CLI y omp hablan ACP (`server/acp.ts`, `grok.ts`, `antigravity.ts`, `gemini.ts`, `omp.ts`; Antigravity, con las cuentas de Google que conectes y un proceso por cuenta para todos sus hilos: al acabarse la cuota de una, el hilo sigue con la siguiente; la cuota es la del plan de Google de cada cuenta, gratis o Google AI Pro/Ultra, que Antigravity dice al iniciar sesión y sale en Opciones; Gemini, con llave de API, ADR 0013; omp, con lo que se conecte en su `~/.omp`, y si ya hay un omp instalado se usa ese, sin bajar el de GitHub); Cursor corre su SDK en un puente aparte
  (`cursor.ts`, `cursor-puente.mjs`); Muse Code, su MSP (`muse.ts`); Pi, su RPC con una extensión que le pasa los MCP de
  JARVIS (`pi.ts`). Lo que comparten (las instrucciones, la skill por su ruta, los MCP del hilo) está en
  `server/instrucciones.ts`; el JSON-RPC por líneas, en `server/rpc-lineas.ts`.
- «Sobre ti» (`server/sobre-ti.ts`, `web/src/SobreTi.tsx`): lo que cada quien cuenta de sí en la bienvenida o en
  Opciones, en `data/sobre-ti.json`. Va con las instrucciones de JARVIS a todos los agentes (`conSobreTi`: el `append`
  de Claude, las `developerInstructions` de Codex e `instrucciones()` de los demás), leído al empezar cada hilo.
- `server/sessions.ts`: cada hilo es `data/sessions/<id>.json` (qué es) y `<id>.jsonl` (lo que pasó). «Eliminar» quita
  solo el chat o, con «Eliminar también», sus imágenes y las carpetas de video que JARVIS le creó (`carpetasGeneradas`,
  `server/borrar-hilo.ts`): lo que comparte con otro hilo se queda, y un video en la cola de Redes o YouTube no se borra;
  lo que estaba en uso se anota en `data/por-borrar.json` y se borra al arrancar o en el siguiente borrado. Retoma la sesión
  del proveedor tras reiniciar, reparte los lotes según la máquina y cierra el proceso de un video del lote al acabar.
  Un chat de Claude, DeepSeek, Codex u OpenCode con su sesión guardada suelta el proceso a la media hora; los demás
  agentes lo conservan hasta comprobar que retoman. `npm run hilo -- <id>` (`scripts/hilo.mjs`) resume un hilo desde esos archivos.
  Una sesión de Antigravity que se desborda o se calla no se recupera, ni retomándola: el turno acaba con `relevo` y el hilo
  sigue en otra, con el resumen que JARVIS saca de su historial (`relevar`, `server/relevo.ts`). `/compact` hace lo mismo.
  Elegir un modelo de otro agente en un hilo (`setModel`) lo pasa a ese agente con el mismo resumen, la skill y la ruta
  del historial, como el traspaso de T3 Code (`vieneDe`); el aviso de un límite de uso lo ofrece con «Seguir con…»; el de Claude dice además cuánto queda y deja entrar con otra cuenta (`LimiteClaude.tsx`).
- Lo que aguanta la máquina (ADR 0011): el aviso antes de pasar de dos videos a la vez (`shared/limites.ts`,
  `web/src/AvisoVideos.tsx`), el tope de subagentes de Claude (`server/tope-agentes.ts`), el de navegadores (`turnoNavegador` en `video-base/scripts/chrome.mjs`),
  Whisper cargado solo mientras transcribe (`voz_viva.py`: uno a la vez, se va a los 3 min y si JARVIS se cierra) y la fila de
  la GPU, con la voz primero (`jarvis.py`).
- `cards.json`: las cards. `skill` es la carpeta en `SKILLS` (`server/skills.ts`): en la app que se vende,
  `~/.claude/skills`, enlazada también en `~/.codex/skills` y `~/.agents/skills` (`enlazarSkillsCodex`), para que Claude y
  Codex lean los mismos archivos; en el repo, `skills/` (su Claude usa su propia configuración, `data/claude`, y no toca la
  de la JARVIS instalada). Los scripts de las skills la reciben en `JARVIS_SKILLS`. `cwd`, donde trabaja (`{app}` es la
  carpeta de JARVIS; sin él, `<trabajo>/<id>`, de `carpetaTrabajo` en `server/trabajo.ts`: fuera del repo en desarrollo). `etapas` es el avance, leído de los archivos del hilo (`server/etapas.ts`) con los
  globs `listo`. Los videos terminados son los de la etapa «Video» (los `_*` son a medias); `server/reglas-repo.test.ts`
  comprueba que ningún glob cuente un borrador. Los estilos que cada quien hace con la card «Nuevo estilo» (skill
  `crear-estilo`) van en `data/tus-cards.json` y `skills/<id>`, que ninguna actualización toca. Si su card se pierde
  (un agente la puso en `cards.json`, que cada versión reemplaza, o no llegó a escribirla), la venta la devuelve al
  arrancar y al acabar cada turno de «Nuevo estilo», desde su hilo o rehecha con su SKILL.md
  (`server/estilos-perdidos.ts`). Son las únicas que la
  venta deja borrar (`tuya`); la skill sale a `data/skills-tuyas` (`guardarSkillTuya`), menos la de uno de la tienda, que
  se borra (`borrarSkill`). «Compartir» (en su card, junto a
  su nombre o en Comunidad → Estilos) abre `CompartirEstilo` (`web/src/Estilos.tsx`): una pantalla ya llena que lo
  empaqueta en un `.jarvis-estilo` (`server/estilos.ts`, ADR 0017) y lo publica en Estilos, donde sale al aprobarse, o lo
  guarda como archivo; «Importar» o «Instalar» lo pone entre los tuyos, con su `origen`. Todo estilo de la comunidad
  lleva lo mismo (`shared/guia.ts`): su guía (con qué de JARVIS lo hace y con qué agentes funciona, de listas fijas), un
  video entero y su prueba (agente, costo y tiempo, sacados del hilo donde se hizo: `server/prueba-estilo.ts`); sin eso
  el cobro no lo publica, y al que ya estaba su autor lo ve en rojo, con lo que le falta (`incompleto`,
  `marcarIncompletos`), hasta completarlo. La vara de todo estilo es
  `skills/video-base/ESTILO.md`, 30 requisitos; los que JARVIS comprueba solo están en `server/estilos-requisitos.ts`
  (un test los empareja y pasa por ella los estilos de JARVIS). Antes de mandarlo le dice a su autor los que no cumple, y
  el que ya compartió pone al día su misma publicación (`data/estilos-compartidos.json`). En la computadora del creador,
  su Claude lee cada estilo que llega, sin instalarlo y sin poder más que leer (`soloLeer`), y la revisión se cierra
  sola (`server/estilos-revision.ts`, ADR 0022): se aprueba el que no falla en lo que frena (ADR 0023: lo demás son
  sugerencias, y los acentos rotos y lo que su prueba demuestra los arregla JARVIS, `shared/acentos.ts`) y no añade nada
  de riesgo, a su autor se le contesta en su publicación lo que le falta, y el hilo queda como «Aprobado», «Le falta», «Decide tú» (añade algo
  que tiene que ver una persona) o «No lo aprobaría»; «Revisar», en la publicación, abre ese hilo. La app de su autor lee
  esa respuesta (`faltaDeRespuesta` en `shared/revision.ts`, `GET /api/comunidad/estilo/revisados`) y se lo dice donde lo
  ve (`web/src/EstiloRevisado.tsx`): un aviso a media pantalla, una fila en el menú y en la campana de arriba y, en la
  ficha de su estilo, la lista de lo que le falta, hasta que lo vuelve a compartir o se aprueba. El creador también lo
  pre-aprueba (ADR 0024): «Pre-aprobar» lo instala como card suya con un borrador para su agente (la prueba y los
  arreglos), y su «Compartir» lo sube a la publicación del autor como «Pre-aprobado por JARVIS» (`aprobada = 2`), que ya
  ve toda la comunidad; su autor lo deja así o manda otro. Mientras se revisa el paquete nuevo de uno que ya estaba a la
  vista, la comunidad sigue viendo el de antes (`publica`, `aLaVista`). Todo estilo
  compartido lleva su guía de uso, una plantilla igual para todos (`shared/guia.ts`, `web/src/Guia.tsx`): qué le das, qué
  te entrega, un ejemplo y qué necesita. El Worker no lo publica sin ella y queda en la card de quien lo instala (`guia`).
- Lo que el estudio ve en vivo: `server/claude.ts` saca los borradores de lo que escribe el agente (Write y los heredocs
  de Bash), el WebSocket los lleva a `web/src/App.tsx` y `Etapas.tsx` los dibuja.
- El estudio de video (`web/src/Estudio.tsx`): toda card cuyas etapas tengan `fase` se ve igual, con las cinco fases
  arriba, la elegida al centro, la línea de tiempo abajo y el chat a la derecha. En la fase Video (`Editor.tsx`), el motor
  en vivo (`server/motor.ts`, ADR 0005) reproduce sin renderizar cualquier proyecto de Remotion y se rehace solo con cada
  cambio; un clic en el cuadro, una escena o un tramo va al chat como referencia (`Referencia.tsx`). Cada fase y el
  formato al crear un video llevan su ayuda con un ejemplo (`AyudaVideo.tsx`).
  Los motores y los vigilantes de carpetas se liberan tras cinco minutos sin uso; los hilos a la vista conservan ambos, y
  los que trabajan, sus vigilantes. Las ondas de audio se calculan de una en una y se guardan en bytes, 32 archivos como máximo.
- El motor de los estilos (`skills/video-base/MOTOR.md`): el agente escribe `momentos.json` (qué se ve en cada
  palabra) y el `hacer.py` del estilo hace lo demás; lo que comparten está en `video-base/scripts/momentos.py` y
  `render.cjs`. El Documental (`skills/video-documental`) lo sigue desde la 2.0: `components/director.py` arma la edición
  con los dispositivos medidos, `scripts/material.py` baja y trata lo que pide cada momento y `buscar.py` lo busca. Low-Poly
  (`skills/video-low-poly`) también: su director (`kit/low-poly.js`) arma un mundo de three.js desde `revision/plan.json`
  con los kits de render y de sonido de su referencia (`kit/stage.js`, `kit/sound.js`, sin tocar), y `scripts/render.mjs` lo
  dibuja cuadro por cuadro en Chrome con la tarjeta.
- En este pueblo (`skills/en-este-pueblo`): las historias cortas en 3D del piloto (ADR 0031), con gente de bloques y la app solo en
  el cierre. El kit es propio: `seres.js` arma a la gente (cajas de cantos redondos, la cara dibujada, los pies plantados en el suelo
  que mide `director.js`) y sus movimientos (`movimientos.json` y `muebles.json` son de KayKit, CC0), `gente.js` el elenco, `moldear.js` los árboles y animales de una pieza, `cosas.js`, `mundo.js` el
  pueblo y sus horas, `luz.js` la cámara de cine y `director.js` las tomas, los subtítulos y la música; three.js y el sonido, de Low-Poly.
  `scripts/hacer.py` lee del kit qué lugares, acciones y cosas hay (una sola lista), rechaza lo que huele a anuncio y pide
  la voz de corrido (`video-base/scripts/voz_frases.py`): el servicio devuelve el segundo de cada palabra, o se saca de los
  silencios. Un dibujo por cuadro: no gasta créditos.
- Serie, película o anime (`skills/serie-pelicula`): un capítulo actuado, de `capitulo.json`. Los cuadros, con ChatGPT; el
  movimiento y las bocas, en la NVIDIA de la computadora con el motor propio (`skills/video-base/scripts/cine`: LTX-Video,
  LivePortrait y Real-ESRGAN en `data/cine/`, 12 GB, que se bajan como requisito opcional `cine` de `server/requisitos.ts`);
  letras pequeñas (`letras.py`), efectos y banda sonora hechos ahí (`efectos.py`, `banda.py`) y montaje (`montar.py`).
  Rechaza un guion que se narra: ahí los personajes se hablan.
- Novela animada (`skills/novela-animada`): la primera del piloto (con una esperando a Google, el piloto hace otra de En este pueblo) cuando Gemini alcanza para sus 5 clips (`cardDeHistoria` en
  `server/piloto-angulos.ts`); si no, En este pueblo. ChatGPT hace el elenco, los cuadros y la portada; Gemini los mueve con sus voces.
  `scripts/hacer.py` arma todo desde `momentos.json`; el clip que Gemini rechaza va con su imagen y voces de JARVIS.
- La carpeta del video: un hilo de video nace con su carpeta nombrada por JARVIS, y el mensaje lleva la línea
  `Carpeta: <nombre>`, que leen las skills. Con `lote`, varios enlaces pueden ser un video cada uno
  (`lote-MMDD-HHMM-NN`, ver `skills/video-base/LOTE.md`). Cambiar la carpeta desde el estudio usa una que ya existe.
  Todo estilo de video hace vertical y horizontal: el compositor manda la línea `Formato:` (`skills/video-base/FORMATO.md`).
  La marca del canal (tono, nicho, cierre) vive en la carpeta de trabajo de la card: `marca.json`, la de siempre, y una
  más por canal en `marcas/<nombre>.json`, con el mismo formato. Con dos o más, el compositor deja elegir en «Marca»
  (`marcasDe` en `server/skills.ts`) y manda la línea `Marca: <nombre>`; la leen `marca.py` del explicativo y `nuevo.py`
  de El Diff. Nada recuerda la última: sin elegir, va la de siempre.
- El Diff (`skills/video-el-diff`) se hace con el motor común (`skills/video-base/MOTOR.md`): el agente escribe
  `momentos.json` y `scripts/hacer.py` hace lo demás; `scripts/director.py` arma las escenas (`guion.json`) para su
  plantilla. Su vara son diez Code Report (`REFERENCIAS.md`).
- `modelos` (`web/src/Modelos.tsx`): en «Optimizado», el modelo y el esfuerzo medidos para el hilo. Una card sin medir
  usa lo último que eligió el usuario a mano. En «Avanzado» se eligen; junto a cada modelo medido sale lo que cuesta y
  tarda un minuto de video (`porMinuto` de la card: al medir otro modelo, se añade ahí). Los subagentes van siempre en el modelo y el
  esfuerzo del hilo: en Claude, JARVIS los manda en la línea `Subagentes: todos = <alias> <esfuerzo>.` (las `tareas`
  medidas de la card ya no se usan). La excepción es el `guionista` del explicativo (`server/claude.ts`), que va en Opus.
- La galería: al elegir un estilo, sus videos terminados ocupan el sitio de las cards (`videosApi` en `etapas.ts`);
  «Mis videos» (`MisVideos.tsx`) los junta todos, con buscador, filtros, teclado y acciones con varios. Cada card enseña de
  fondo el más nuevo (`server/previas.ts`) y, si aún no hiciste ninguno, el video de muestra del estilo, que también se
  abre con sonido desde su ficha (`server/muestras.ts`, `web/src/Muestra.tsx`; los videos, en la rama `muestras`).
- `server/redes/` y `web/src/Redes.tsx`: los verticales terminados se programan al ritmo que eliges en «Mis videos» (`web/src/Ritmos.tsx`, las cuentas en `shared/ritmo.ts`; YouTube lleva el suyo).
  TikTok va por su página (ADR 0002), en la página `redes` del navegador integrado, con su propio perfil (sin la ventana
  de JARVIS, en un Edge con `data/redes/perfil`);
  Instagram, por la nube (`nube/`, un Worker de Cloudflare con R2 y un cron, ADR 0003), que publica con la computadora
  apagada. La nube se despliega con `npm run nube -- deploy`, no con «Reiniciar backend». Cuando todo un video quedó
  programado, se borra lo regenerable de su carpeta (`out/partes`, `_bundle_rev`). Para mirar o mover la cola:
  `docs/agents/redes.md`. Varias cuentas de TikTok, cada una con su ritmo, su cola y su piloto: `server/redes/cuentas.ts`
  (y «Varias cuentas» en ese archivo).
- Las historias del piloto (`server/piloto-angulos.ts`, 26 dic): cada video prueba un molde de historia (`HISTORIAS`), dos veces
  cada uno; `comoVan` lo compara con la mediana de la cuenta, `elegirHistoria` repite el que despega (dos de cada tres) y
  deja descansar tres semanas al que no. Lo que TikTok no enseñó a nadie (`noMostrados` en `piloto-aprende.ts`) no juzga nada, y con
  cinco seguidos así la pantalla del piloto avisa (`freno`). Vende uno de cada cinco, y solo cuando ya hay un ganador. Cada día
  `server/piloto-tendencias.ts` lee lo más visto en YouTube Shorts (yt-dlp, sin cuenta) y con eso ordena qué probar primero.
  Se ve en Redes → Piloto y se apaga ahí (`auto.historias`). Por qué: ADR 0031.
- El piloto (`server/piloto.ts`, `shared/piloto.ts`, `web/src/Piloto.tsx`, Redes → Piloto; idea de tazkore, #36): videos
  verticales de una marca con su brief (`data/piloto/piloto.json`), un hilo por video (`crearLote`). Dos modos aparte:
  el manual los hace al pulsar y quedan por revisar (se programan en Publicaciones, como cualquiera); el automático,
  apagado por defecto y encendido solo tras aceptar que gasta y publica solo (`acepto`), pide cada 10 minutos los del
  día, hasta su tope y en las horas que quedan del ritmo de redes, y al terminar los mete a la cola
  (`programarVideo`, el siguiente hueco). Encendido, la barra lateral lo dice (`AvisoPiloto`). Cada 6 h lee las vistas
  y lo que hace la gente con sus videos en TikTok (`server/piloto-aprende.ts`, con `cuentaTikTok` sin sesión), y con eso
  elige el tema y el ángulo del siguiente (`ANGULOS`: el gancho lo escribe el agente, sin repetir los ya dichos, que van
  en `yaContado`) y le dice qué le funciona a la cuenta. Cada día estudia la competencia por código
  (`server/piloto-competencia.ts`: las `busquedas` del brief con `buscarTikTok`, sus `competidores` con `cuentaTikTok`,
  de cada cuenta primero lo que superó a su mediana, `veces`) y cada video recibe unos de esos videos para estudiar su
  forma, y la temporada del día (`shared/temporadas.ts`). Un hilo que acaba sin video recibe `SIGUE` dos
  veces; el límite de uso de la cuenta del agente (`finDelLimite`) pausa hasta que vuelve y no cuenta como fallo, y la
  sesión vencida (`ES_SIN_SESION`) avisa y prueba cada hora.
  Uno que se quedó a medias con su guion se retoma una vez en su hilo (`retomar`, `A_MEDIAS`) antes de hacer otro.
  No traba la computadora: un video a la vez, no empieza con menos de `memoriaMin` GB libres y, con `soloInactiva`,
  espera a que lleve `INACTIVA_MIN` min sin tocarla (lo dice la ventana: `ventana/inactivo`, `segundosInactiva`) o a su
  `horario`, salvo que su hora de publicar esté a menos de `URGENTE`. Lo pesado de los videos corre con prioridad baja
  (`video-base/scripts/prioridad.py`, `equipo.prioridadBaja`).
- `server/voz/` y `web/src/Voz.tsx`: la voz de los videos con Google AI Studio (Gemini 3.8 Flash TTS), en la cuenta de
  Google de cada quien (Opciones → Voz). La genera el servidor en la página `voz` del navegador integrado, con su propio
  perfil; los agentes la piden con el MCP `voz` (`mcp.mjs`), y el menú «Voz» del compositor manda la línea `Voz:` que
  siguen las skills (`skills/video-base/VOZ.md`). ADR 0011. Sin cuenta propia, usa la primera de Flow (`usarLaDe`). Fish Audio y ElevenLabs van por su API con la llave de cada
  quien (`server/voz/apis.ts`, voces `fish:<id>` y `elevenlabs:<id>`), también clonando la voz del usuario. Voices
  Cloning (voces `vc:<id>`, `server/voz/voices-cloning.ts`, ADR 0018) dependía del cobro de Sloth: sin servicios
  (`SERVICIOS = false`) no sale. El menú
  «Voz» es `web/src/ElegirVoz.tsx`: buscar en español, oír la muestra (`server/voz/muestras.ts` la guarda) o tu frase
  (`/api/voz/probar`) y clonar grabando ahí. En los estilos con `musica` en su card (el explicativo), su pie enciende la
  música de fondo: la línea `Música: de fondo` (`lineaMusica`), que pone `skills/video-base/scripts/musica.py`.
- `server/flow/` y `web/src/Flow.tsx`: imágenes (Nano Banana) y videos (Veo) de Google Flow, con la cuenta de la voz (en
  su Edge y su turno, `voz().google`) y las que se agregan en Opciones (`cuentas.ts`, cada una en su Edge), hasta dos a la
  vez y con ritmo. `elegirCuenta`, el ritmo y los descansos están en `shared/flow.ts`. `pagina.ts` maneja la página, por sus iconos: texto,
  referencias («Ingredientes») o fotogramas. Los agentes piden con el MCP `flow` (`mcp.mjs`, `skills/video-base/FLOW.md`).
  Lee el costo antes de generar y no pasa del tope. «Ayudar a mejorar Flow» se apaga para todos y se cambia en Opciones →
  Google Flow. El menú «Imágenes» del compositor manda la línea `Imágenes:` (ChatGPT o un modelo de Flow). ADR 0014, 0015 y 0016.
  Google Vids es un modelo más de video (`vids.ts`, «Google Vids · Omni»): misma fila y cuentas, su propio cupo y descanso
  (`descansosVids`). ADR 0027. Google Gemini es otro igual (`gemini.ts`, «Crear vídeo», 10 s): lee «Límites de uso» y dice
  para cuántos clips alcanza (`clipsDeGemini`); el piloto lo prefiere. ADR 0030.
- `server/kie/` y `web/src/Kie.tsx`: Kie.ai, aparte de Flow: todos sus modelos (video, imagen, música, voz) por su API, con la
  llave `KIE_API_KEY` y el saldo del usuario (Opciones → Integraciones → Kie.ai). `api.ts` habla con Kie (catálogo, ficha,
  precios, subir, pedir); `index.ts` pone el tope de cada pedido con su tabla de precios (`costoEstimado` de `shared/kie.ts`)
  y el límite del día. Los agentes y la voz (`jarvis_kie` en `asistente/bridge/server.mjs`) piden con el MCP `kie`
  (`mcp.mjs`, `skills/video-base/KIE.md`); sus modelos salen también en los menús «Clips» e «Imágenes».
- `server/meta/` y `web/src/Meta.tsx`: imágenes y videos de 10 s de Meta Muse (muse.ai), con las cuentas de Meta que se
  agregan en Opciones → Meta Muse, cada una en su Edge (`edgeDe` de `flow/cuentas.ts`). El reparto (a la de menos uso de
  la semana) está en `shared/meta.ts`. `pagina.ts` le pide en un chat nuevo y saca el archivo de la página; lee el uso
  de la semana antes y después. Los agentes piden con el MCP `meta`
  (`mcp.mjs`, `skills/video-base/FLOW.md`). ADR 0028.
- Imágenes (`web/src/EstudioImagenes.tsx`, `EditorImagen.tsx`, `/api/flow/estudio` en `server/flow/index.ts`): pedir una
  imagen sin chat, con un estilo (`shared/estilos-imagen.ts`), un modelo de Flow (la misma fila y cuentas), ChatGPT
  (`server/imagen-codex.ts`) o «Quitar fondo» en tu computadora (`server/flow/recorte.ts`, `video-base/scripts/recorte.py`).
  El editor marca zonas a mano alzada (cambiar, quitar, conservar; `LienzoZonas.tsx`) y trae ajustes de un clic
  (`AJUSTES_EDICION_IMAGEN`, cada uno con su ejemplo en `EjemploEdicionImagen.tsx`); «Subir imagen» mete una tuya a la
  galería para editarla (`/api/flow/estudio/subir`). Con «Prompt» y un modelo, `redactar` escribe el pedido
  y queda un chat de solo lectura de la imagen (`server/flow/hilo-imagen.ts`, `SessionMeta.imagenEstudio`). En `data/imagenes`.
- El navegador de cada hilo (`electron/navegador.ts`, el globo de `web/src/Navegador.tsx`): el Playwright MCP del agente
  (`server/navegador-agente.ts`, lanzado a demanda por `server/navegador-mcp.mjs`) entra en él por CDP. Sin ventana, un Chrome con `data/navegador`; en lotes, uno limpio.
  Sus capturas y los logs de consola quedan en `data/navegador-capturas/`. Copia lo mejor del de T3 Code (`C:\dev\t3code`):
  pestañas (el agente solo usa la primera), tamaños fijos (`navegador-medidas.ts`) y bordes que se arrastran. T3 usa
  `<webview>` y JARVIS una vista nativa: el tamaño fijo es `enableDeviceEmulation`, y por eso el relevo reescala los clics.
  Google no deja iniciar sesión dentro de la app: ese paso se da en Edge (Chrome en Mac; en Windows sin Edge, tu predeterminado si es Chrome, Brave o Vivaldi, o el que haya; o el que elijas en Opciones → Navegador, también Opera: `server/chromium.ts`) y la sesión pasa a sus páginas (`electron/google.ts`).
- `server/ideas/` y `web/src/Ideas.tsx`: Ideas, qué video hacer: largo en YouTube o vertical en TikTok e Instagram
  (`formato: 'vertical'`), en `trabajo/ideas/<id>/`. Investigar mide cada video contra su canal (outlier: 3× o más),
  transcribe lo dicho (`transcribir.ts`) y agrupa temas con vectores locales (`vectores.ts`); en vertical busca con
  cuentas desechables (`data/investigacion/perfil`, nunca las que publican) y mide Instagram con la API de Meta.
  «Proponer» abre `ideas-youtube` o `ideas-vertical` (con
  `mcp.ts`); «Hacer con…», un borrador de un estilo con la línea `Idea: <canal>/<idea>`.
- `server/radar/`: buscador propio de noticias tech, cada 5 minutos (`POST /api/radar/buscar`).
- `server/modelos3d.ts` y `web/src/Modelos3D.tsx`: «Modelos 3D» enseña la biblioteca `skills/modelos-3d` que usan los
  agentes (la de `SKILLS`), que llenan los videos. Empieza vacía; la moneda de la plantilla
  va en `modelos-3d/plantilla`, sin enseñarse. Sus botones (`server/modelos3d-acciones.ts`, `web/src/Modelos3DAcciones.tsx`):
  «Importar .glb» corre `modelos.py importar` sin agente, en una carpeta temporal que se borra (Draco y Meshopt se
  abren; el decodificador de Draco va con el modelo); «Nuevo modelo» abre un hilo de `MODELO3D_CARD` (`shared/modelos3d.ts`,
  no sale en el inicio) en su propia carpeta, `<trabajo>/modelos-3d/<nombre>` (skill `modelos-3d`, §6). Cada modelo tiene
  su editor (`#/modelos-3d/editar/<id>`): el visor con su chat (el de sus variantes, junto), las operaciones para pedirle al
  agente (`OPERACIONES_3D`, con su ayuda), el formulario de `BorradorModelo3D.tsx` y mover, girar o escalar sus piezas a
  mano, que se guarda aparte (`server/modelos3d-ediciones.ts`, `data/modelos3d-ediciones/<id>.json`) y solo lo aplica el
  visor: los videos usan el modelo como está en la skill. Los de la comunidad (`server/modelos3d-comunidad.ts`,
  `web/src/Modelos3DComunidad.tsx`, ADR 0031): «Compartir» en la ficha de uno tuyo lo publica en la sección Modelos 3D
  (paquete `.jarvis-modelo` con los que usa, su foto y su vuelta), donde espera a que el creador lo apruebe a mano; quien
  apoya los instala uno a uno o todos, en «De la comunidad», bajo su biblioteca. Su código vive en la memoria de JARVIS,
  nunca en el disco (al disco va solo la lista con lo público, `data/modelos3d-comunidad.json`): al acabarse el apoyo sale
  de ella y el cobro ya no da su paquete. Para no gastar el tope del plan gratis, instalar y abrir JARVIS no bajan nada:
  los paquetes se bajan la primera vez que un agente usa uno, de 40 en 40 por petición (`/comunidad/modelos/paquetes`,
  `shared/paquetes.ts`), y la sección se arma una vez para todos cada 10 minutos (`guardado`). `modelos.py` los pide por
  `JARVIS_URL`; la copia que `usar` deja en un proyecto se queda, y `guardar` no lo mete a la biblioteca. Sin editor; su
  código no puede usar red ni lo guardado del navegador (`RIESGO`).
- Los subtítulos (`server/subtitulos.ts`, `web/src/Subtitulos.tsx`): en la Entrega de un hilo (`Final.tsx`), gratis y sin
  agente. `video-base/scripts/subtitulos.py` transcribe el video terminado con el transcriptor local; el servidor arma los
  renglones, el .srt y un .ass, y FFmpeg graba una copia en `<carpeta del video>/subtitulos/<video>/`, fuera de `out/`
  para que no cuente como otro video. Corregir el texto o cambiar el estilo solo vuelve a grabar.
- `server/originales.ts` y `web/src/TusCambios.tsx`: en la app que se vende, «Con tus cambios (N)» bajo la card dice qué
  archivos de su skill (y de video-base) ya no son como los trae la versión, y vuelve a la original, entera o uno a uno.
  Lo que se pisa, también al actualizar (`prepararSkills`), se copia antes a `data/skills-tuyas`.
- `server/anteriores.ts` y `web/src/EstiloCambio.tsx`: cuando una versión cambia a fondo un estilo de JARVIS, su card en
  `cards.json` lleva `cambio` (la fecha, qué cambió para quien hace videos, el enlace a los dos lado a lado y lo de la
  card de antes que ya no es igual). Al actualizar se guarda el de antes. Al abrir JARVIS, todos ven un aviso a pantalla
  completa hasta pulsar «Leí toda la especificación»; quien tenía el de antes elige luego «Guardar también el de antes»,
  que lo pone entre sus estilos como `<skill>-<fecha>`, o «Usar solo el nuevo». El de JARVIS se actualiza siempre.
  Cada estilo lleva su `version`, a la vista en su card: el segundo número sube con un cambio que se nota, el primero
  con uno a fondo (el del `cambio`, que dice en `antes.version` la de antes; lo comprueba `reglas-repo.test.ts`).
  El aviso enseña el mismo video con los dos (`cambio.comparacion`), con los archivos en `web/public/cambios/<card>/`. Al rehacer un estilo, pon el
  `cambio` y deja la comparación lista antes de publicar.
- `server/requisitos.ts`: lo que las skills necesitan fuera de JARVIS. Cada card pide solo los paquetes de su skill
  (`PAQUETES` dice cuáles), siempre ya compilados; si tu Python de Windows no los tiene (uno recién salido), baja el suyo. Instala automáticamente el Python de JARVIS en `%APPDATA%\youtube\piezas\python`,
  sus paquetes y los modelos; elige CUDA y Whisper si hay una NVIDIA que lo aguante (`aguantaCuda`) y, si no, CPU y
  Parakeet (`MotorVoz`, ADR 0007). Una instalación interrumpida se puede reanudar. Si hay varios, JARVIS y `jarvis.py`
  usan el mismo (`elegirPython`).
- `server/equipo.ts` y `web/src/Equipo.tsx`: Opciones → Tu equipo. Qué eligió JARVIS para esta computadora y cuánto
  tarda aquí la voz y el render, de lo que midió (`equipo.json`, junto a los modelos). Si puede ir más rápido (Parakeet
  sin NVIDIA), el hilo nuevo lo ofrece arriba.
- `server/perfil-equipo.ts`: laptop o de escritorio, con batería o enchufada, memoria de la tarjeta y un nivel (básico,
  medio, alto). Baja los videos a la vez con batería o en uno básico (`caben`) y lo pasa a los scripts y los Python por
  el entorno (`JARVIS_NIVEL_EQUIPO`, `JARVIS_EN_BATERIA`, `JARVIS_VRAM_GB`). La cara de JARVIS tiene su modo ligero
  aparte (`web/asistente/lib/ligero.ts`). El codificador de video por hardware (NVIDIA, Intel, AMD o Mac) lo eligen
  `codificadorH264` (video-base/scripts/ffmpeg.mjs) y `codificador_h264` (jarvis.py).
- `server/actividad-agentes.ts` y `web/src/ActividadAgente.tsx`: Opciones → Actividad de los agentes. Turnos y tokens de
  cada agente y modelo por día, de los últimos 91 días, leídos de los cierres de turno de cada hilo (`turn_end.model`).
- `server/espacio.ts` y `web/src/Espacio.tsx`: Opciones → Espacio en disco. Lo que dejan los videos y no hace falta
  (temporales de Remotion, pedazos de render, `node_modules` repetidos, cachés viejas); lo seguro lo borra solo cada
  6 horas si nada trabaja. Las skills evitan dejarlo con `espacio.py` y `remotion.cjs` de video-base. «Cambiar de disco…»
  (`electron/mudanza.ts`) lleva los videos, la IA local, los agentes y `jarvis-modulos` a otra carpeta y deja enlaces en
  su sitio, con las mismas rutas; el instalador de Windows deja elegir la carpeta (`scripts/instalador.nsh`).
- `python/procesos/`: lo que las skills corren con el Python de JARVIS (transcribir la voz o un video ajeno), lanzado por
  `proceso()` de `jarvis.py` o `comun.py`. Con NVIDIA transcribe Whisper, ya cargado en `video-base/scripts/voz_viva.py`
  (ADR 0008); sin ella, Parakeet y `alineador.py` (`parakeet.py` dice cuál y por qué).
- `server/cuenta.ts`, `server/version.ts` y `server/opciones.ts`: la cuenta de Claude, la versión de Claude y de Codex
  (la que trae JARVIS: se ponen al día al subirlas en package.json y publicar) y las credenciales de YouTube e Instagram (en las variables de entorno del usuario).
  `server/acceso.ts`: si Claude y Codex pagan con la suscripción o con una llave de API (Opciones → Agentes), guardada en
  `data/agentes.json`.
  Varias cuentas de Claude y de ChatGPT (`server/perfiles-agentes.ts`): la original sigue donde estaba y las agregadas viven en
  `data/cuentas-<agente>/<id>`; la activa es la de los hilos nuevos y cada hilo se queda con la suya (`perfilClaude`,
  `perfilCodex`). Al llegar al límite, el hilo sigue con otra con el resumen (`cambiarCuentaClaude`, `LimiteClaude.tsx`).
- Los temas (`web/src/temas.ts`, Opciones → Apariencia): «JARVIS», el de siempre, «Claro», de día, y «Cristal», grises y
  cristal. Cada uno es `data-tema` en la raíz y su archivo `web/src/temas/<id>.css`, que cambia variables y estilos solo
  bajo su atributo; los colores de los demás .css van en variables. Un tema puede encender los fondos de signos
  (`CampoAscii.tsx`) y el movimiento (`Movimiento.tsx`), quietos con «reducir movimiento». Se guarda en el navegador, y
  la ventana de Electron pinta su barra de título con el fondo del tema (`pintar`, `electron/main.ts`).
- La barra lateral (`App.tsx`, `Barra.tsx`): en marcha, por fechas, y «Todos, Míos, Piloto». Los videos del piloto llevan
  `piloto` en su hilo y toman el nombre de su `momentos.json` (`Sessions.nombrarDelPiloto`, `shared/titulo-hilo.ts`).
- El video ya renderizado (`Monitor.tsx`): si el agente lo guarda otra vez, sigue en el mismo segundo (`quiere`). Sus
  escenas salen de `revision/plan.json` (`server/plan-escenas.ts`), también las que aún son imagen fija (`quieta`).
- Los proyectos de la barra lateral (`web/src/Proyectos.tsx`): carpetas que se arman a mano con `proyecto` de cada hilo
  (`POST /api/sessions/<id>/proyecto`). Van arriba de las fechas; lo de dentro se agrupa igual (los lotes juntos).
- `web/src`: React. `api.ts` habla con el servidor; `eventos.ts` guarda los eventos fuera de `App`, `items.ts` los junta
  en bloques y `Timeline.tsx` los dibuja; `Composer.tsx` es el campo de texto. Un desplegable es siempre `Desplegable`
  (`Desplegable.tsx`, sobre el `Picker` del compositor), nunca un `<select>`: un test lo para.
- «Nuevo chat» (`NewSession` en `App.tsx`): los carteles de los estilos caben enteros en cualquier ventana
  (`encajar.ts`), `/` en el campo cambia de estilo (`menu-estilos.ts`), Alt+N (Cmd+N en Mac) o Ctrl+Mayús+O abren uno
  desde cualquier parte, y lo que llega del servidor arranca con lo último sabido (`recordado.ts`) para que nada salte.
  «Afinar», junto a enviar (`server/afinar.ts`, `POST /api/afinar`): el agente elegido reescribe el pedido con la card, su
  SKILL.md, la marca y «Sobre ti»; lo que solo decide el usuario queda como hueco en el campo (`huecoChip` en
  `Composer.tsx`), con sus opciones. Un hueco sin llenar le llega al agente como «Decídelo tú».
- El LIVE (`server/vivo.ts`, `server/vivo-lector.ts`, `shared/vivo.ts`, `web/src/Vivo.tsx`, Redes → En vivo): un avatar
  que dice que es una IA contesta con voz los comentarios de un directo de TikTok, con lo que sabe de un producto de
  «Vende tu app» (`producto.json`). El servidor lleva la fila, pide cada respuesta con `redactar` y la dice con una voz
  incluida; la pantalla que se transmite es `web/public/vivo.html` (sin React: pide `/api/vivo` cada segundo), que toma
  TikTok LIVE Studio. Con la llave de Euler Stream del usuario (Opciones → Integraciones, `EULER_API_KEY`) el directo se
  lee sin navegador por su WebSocket (`server/vivo-directo.ts`): comentarios, entradas, regalos, likes y espectadores.
  Las librerías de TikTok LIVE son AGPL y no entran a JARVIS (MIT): solo se habla con ese servicio. Sin llave, o si la
  rechaza, el chat se lee del directo público en el navegador de investigación. Un regalo pasa delante de los
  comentarios: se agradece por su nombre sin agente (`agradecimiento`) y, según lo que vale (`reaccionA`), con el clip
  `celebra` o `baila` del avatar. Un comentario es una
  pregunta de un desconocido, nunca una orden (`instruccionVivo`), y todo lo que llega de fuera se pinta como texto.
  Con la clave de transmisión de TikTok (`data/vivo/emision.json`, que nunca sale por la API), `server/vivo-emisor.ts`
  transmite de fondo: la pantalla en un Chromium sin ventana (`/vivo.html?emisor=1`), sus cuadros por CDP a FFmpeg y la
  voz en PCM por `/api/vivo/audio-continuo`, a RTMP; nada suena ni se ve en la computadora. El avatar se mueve si en
  `personajes/<avatar>-vivo/` están `quieta.mp4` y `habla.mp4` (clips de Flow desde `base.jpg`); `celebra.mp4` y `baila.mp4` son sus reacciones a regalos. Desde el panel, cada
  cliente crea o edita su producto (`/api/vivo/producto`), sube su avatar y fotos (`/api/vivo/subir-avatar`,
  `subir-captura`) y le da movimiento (`/api/vivo/animar`, cuatro clips con su Flow). El chat que lee es el de la cuenta de
  TikTok conectada en Redes (`cuentaConectada`).
- El asistente de voz (`server/asistente.ts`, `asistente/`, `web/asistente/`, `web/index.html`): el JARVIS de antes, y la
  página que abre la ventana. JARVIS Studio (todo lo demás de este mapa) es `web/estudio.html` y se abre en una capa
  desde la esquina del asistente (`web/asistente/ui/StudioWidget.tsx`), que le presta `window.jarvis` (`web/src/main.tsx`).
  `server/asistente.ts` levanta su puente (`asistente/bridge/server.mjs`, 8787: Claude Agent SDK o el cerebro local de
  `asistente/local/`, oído con faster-whisper), lo vuelve a levantar si se cae y se configura en Opciones → Asistente
  (`data/asistente.json`). Sus datos van en `JARVIS_DATOS` (`asistente/datos.mjs`); la primera vez, si encuentra el
  JARVIS de antes en Documentos (`jarvisDeAntes`), sigue con esa carpeta y lo retira (`server/jarvis-antiguo.ts`: lo apaga,
  quita sus arranques y guarda su programa en `_jarvis_antiguo/`); si otro tiene el 8787, se le cierra. La cara: el
  reactor de estados lo dibuja `web/asistente/ui/Nucleo.tsx` (lienzo 2D sobre el núcleo 3D); el puente se re-dialea sin fin.
  Cada parte de la cara va dentro de `<Aislar>` (`ui/Aislar.tsx`): si se rompe, se esconde solo esa parte y el error se
  anota en `jarvis-voz.log` (`{"falla": …}`); un error fuera de eso recarga la página (`recover()` en `main.tsx`, también
  anotado como `recarga`). En un componente, todos los hooks van antes del primer `return`: uno después rompe React (error
  310) — así se reiniciaba JARVIS al pulsar «Unirse a una reunión» en 2.0.30–2.0.31.
  El nombre de quien lo usa va en `cerebro/perfil.json` (`asistente/datos.mjs`: `nombre`, `trato`, `nombreDicho`): se guarda
  al presentarse y la voz cambia «señor» por él (`web/asistente/lib/trato.ts`). Su personalidad (clásico, amigo, pata, malhablado,
  regañón, emocional, coach, sarcástico) está en `asistente/local/personalidades.mjs`, se elige en el panel o por voz («modo …»)
  y entra en las instrucciones de los dos cerebros y en las frases cortas (`lib/fillers.ts`). Las voces incluidas también sirven para los
  videos: proveedor `local` de `server/voz/apis.ts`, que las pide al puente (`/voces/probar`, `formato: 'pcm'`).
  Con Claude, cada orden pasa primero por la respuesta al instante (`asistente/bridge/rapido.mjs`): un Haiku sin herramientas,
  siempre encendido, contesta lo conversable en ~1 s; lo que hay que hacer lo marca `[ACCION]`, dice un acuse corto y sigue
  Opus con sus herramientas, que recibe lo charlado mientras. `JARVIS_RAPIDO=0` lo apaga. Con el estilo clásico solo va
  la personalidad «jarvis» (`estiloDeVoz` en el puente): con otra, sus reglas la taparían.
- Las voces (`asistente/local/voces.mjs`, Opciones → Asistente → Voz de JARVIS, `web/src/VocesJarvis.tsx`): el catálogo
  de voces neurales por país (edge-tts, `voz_neural.py`, necesitan internet), las clonadas en `<datos>/voz/clonadas`
  (Chatterbox local o ElevenLabs) y la elegida en `<datos>/voz/config.json`. El puente las sirve en `/voces…` y `/tts`
  (elegida → si falla, Piper); el estudio llega por `/api/voces` (`server/dictado.ts`). Sin voz elegida, la de antes:
  voz propia, ElevenLabs o Piper.
- Los nombres: el del usuario (`cerebro/perfil.json` «nombre», así saluda) y el del asistente («asistente», de fábrica
  «JARVIS»: con él se despierta, `buscarNombre(texto, nombre)` en `shared/nombre-oido.ts`, y así se presenta en los
  prompts y en las reuniones). Se cambian en el panel («Nombres») o hablando («desde ahora te llamas Luna»). «Escuchar
  siempre»: arranca con el sistema con `--fondo`, junto al reloj; la ventana no frena sus relojes y la escena se pausa
  escondida (`jarvis:fondo`).
- Las entradas (intros) y las animaciones de la cara: `web/asistente/intros/` (cada intro es un pintor de lienzo 2D puro,
  `crear(opciones) → cuadro(cx, ms, W, H)`, que sirve igual a pantalla completa y en la vista previa), las pinta
  `ui/Boot.tsx`, se eligen en `ui/ElegirIntro.tsx` (se guarda con `lib/eleccion.ts`, con copia en `data/cara.json`; se abre sola una vez) y
  suenan con `sfx.introSonido(id)`. Cómo se estudia un video de referencia y cómo se añade una: `docs/agents/animaciones.md`.
- El asistente como experto (2.0.29): las skills `asesor-ventas`, `profesor-marketing`, `meta-ads` y
  `creativos-y-herramientas` (cada una con su card en el Studio). El prompt de voz (`systemPrompt` en
  `asistente/bridge/server.mjs`, «SALES, MARKETING AND CREATIVE EXPERT») le dice cuándo leer cada una; la parte rápida
  (`rapido.mjs`) pasa esos pedidos al cerebro completo. En una reunión, `promptReunion` lleva el método de venta y el
  resumen anota al cliente en `cerebro/ventas/prospectos.md` (`anotarProspecto`); el curso se guarda en `cerebro/curso/`.
- Los estilos del núcleo: `web/asistente/estilos/` (14: el clásico 3D, doce sombreadores realistas que pinta
  `ui/Orbe.tsx`, y el «Centro de operaciones»), los elige `ui/Fondo.tsx` y se eligen en `ui/ElegirEstilo.tsx`
  («jarvis-estilo»). El Centro de operaciones (`estilos/operaciones.ts`, lienzo 2D, sin WebGL; tierra del globo en
  `estilos/mundo.ts`) es un panel entero: `ui/Operaciones.tsx` marca `html[data-estilo=operaciones]`, el CSS esconde el
  HUD de siempre y lleva la barra de escribir a la línea de la terminal (`--ops-*`). Todo lo que muestra es de esta PC:
  `GET /sys/vivo` del puente (`asistente/bridge/monitor.mjs`: netstat, tasklist, red y memoria; país de cada IP con
  `geo-ip.mjs`, DB-IP lite bajado a `datos/modelos`); sin datos dice «MIDIENDO…», nunca inventa. La pantalla lleva una
  barra de iconos a la izquierda y los ajustes desplegables (`ui/StudioWidget.tsx`).
- El Modo reunión (`web/asistente/ui/Reunion.tsx`, `lib/reunion.ts`, puente `asistente/bridge/reunion.mjs`): JARVIS en
  una videollamada. Oye tu micrófono y, en Windows, el audio del sistema (Electron lo da con la pantalla, `loopback`), cada
  lado con su `startVad`; sugiere qué responder (Haiku, una conversación por reunión, con la ficha de `cerebro/productos/`)
  y lo dice con la voz elegida por el micrófono virtual VB-CABLE («CABLE Input»; en la llamada, «CABLE Output»), por donde
  también pasa tu voz. Se presenta siempre como IA y no inventa precios. El resumen va a `cerebro/reuniones/`.
  Con un link de Google Meet entra él solo como participante (`electron/reunion.ts`): Meet no admite invitados desde una
  ventana de Electron, así que abre Edge o Chrome (`server/chromium.ts`) con perfil propio, fuera de pantalla y mudo, y lo
  maneja por CDP (`electron/cdp.ts`, puerto 9338). En cada página pone `reunion-pagina.ts` (micrófono = su voz, cámara = su
  núcleo, compartir pantalla = una página fuera de pantalla que presenta). Oye por los subtítulos de Meet, que traen quién
  dijo qué (los enciende y los pone en español; `frase` → `reunion:frase`), y de respaldo el audio de la pestaña (la
  captura con `__jarvisOirPestana`; las pistas de `RTCPeerConnection` le dan silencio a WebAudio en Meet). Cuenta la
  sala (`sala`: el número del botón «Personas» y los nombres de los recuadros). Todo sale por `__jarvisSale`. Pide unirse,
  espera que lo admitan, sale solo si se queda solo 3 minutos y cuelga al terminar. Sin VB-CABLE. Si los subtítulos no
  llegan, el registro (`jarvis-reunion.log`) anota «subtítulos: …» con la forma del recuadro, para ajustar los selectores.
  Cuándo habla lo decide `shared/turnos.ts`: si lo nombran, si el dueño se lo pide o si una pregunta queda sin
  responder (deja ~2,5 s al dueño); nunca interrumpe (espera ~1,5 s de silencio en toda la llamada), se calla si alguien
  le habla encima (la ventana de la llamada avisa `reunion:habla`) y «JARVIS, silencio / participa» lo apaga y lo suelta.
- La página de descargas y los instaladores de un comando (`instalar/`, `scripts/pagina-descargas.mjs`): detectan el
  sistema, instalan o actualizan; `publicar.yml` los sube a la rama gh-pages del repo de versiones.
- La IA local (`server/ia-local.ts`, Opciones → Asistente → IA local): el cerebro del asistente piensa con llama.cpp si
  hay un modelo propio en `cerebro_local/`, y si no con Ollama (`asistente/local/cerebro.mjs`, por `/api/chat` con
  `num_ctx`); JARVIS baja el modelo (`/api/pull`) y lo deja en `cerebro_local/config.json` (`ollama_modelo`). La voz
  local es Piper con `es_MX-ald-medium` (a su ficha se le quitan los fonemas de dos letras, que el Piper de 2023 no lee),
  y el oído, faster-whisper (`asistente/local/oido.mjs`) con el Python de JARVIS (`STUDIO_PYTHON`). El dictado de JARVIS
  Studio (`server/dictado.ts`, `web/src/Dictado.tsx`) usa ese oído por el puente (`/stt` con `x-jarvis-local`).
  Esperando su nombre, la cara manda `x-jarvis-modo: wake` y el puente pasa la frase primero por la guardia de Vosk
  (`Guardia` en `oido_vivo.py`, modelo español en `<datos>/modelos/`, se instala solo): sin el nombre no se transcribe.
  Despierta si lo escrito trae el nombre, o si la guardia lo oyó claro y al principio (`claro`); esto último va al
  modelo como `[SEGUIMIENTO]` y no se ve ni suena hasta que contesta. Tras contestar vuelve siempre a reposo
  (`trasHablar`, `web/asistente/App.tsx`): sin su nombre no contesta nada, salvo la orden que sigue a un «Jarvis» solo.
  Con la ventana escondida, la burbuja flotante (`electron/burbuja.ts`, alimentada por `web/asistente/lib/burbuja.ts`)
  enseña lo que oye y contesta, como Siri. El oído y la voz del asistente nunca usan servicios de pago (ElevenLabs
  solo si alguien clona una voz allá a propósito): `/stt` es faster-whisper (en la tarjeta de video pasa de `small` a
  `large-v3-turbo` de fondo); cuándo
  termina una frase y qué es eco lo decide `shared/frase-oida.ts`. Cada turno anota en `<datos>/jarvis-voz.log` cuánto
  tardó (`turno`: oído, primera palabra, primer sonido): ahí se mide la lentitud en la PC de cada quien. Una voz clonada
  conversa solo si ya cargó y hace cada frase más rápido de lo que dura (`vozPropiaAlDia`); si no, la neural de su género.
  El cerebro local recomendado es `qwen3-vl` (ve): con él, la herramienta local `analizar_video`
  (`asistente/local/herramientas.mjs`) arma hojas de 16 cuadros con ffmpeg (uno cada 0,5 s) y transcribe el audio con el
  oído local. La voz propia (beta) es Chatterbox Multilingual (MIT) en su propio entorno, `<datos>/voz_propia/venv` con
  torch 2.6 (CUDA si hay NVIDIA): `asistente/local/voz_propia.py` (también por línea de comandos:
  `python voz_propia.py "texto" salida.wav [muestra.wav]`) y `voz_propia.mjs`; el puente la usa antes que Piper y
  ElevenLabs cuando está activa.
