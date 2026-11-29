# Paso 0. Configuración y herramientas

Dos partes: la **configuración guiada** (solo la primera vez) y la **revisión de herramientas** (al empezar cada trabajo).

## A. Configuración guiada (primera vez)

1. **Carpeta del negocio.** Revisa si Claude ve una carpeta de la PC del usuario (herramientas de "dispositivo" como `device_bash` / `device_list_dir`, o el disco local si Claude corre en su PC).
   - Si tiene JARVIS (existe `Documentos/jarvis/cerebro`), sigue `si_tienes_jarvis.md`.
   - Si no hay carpeta: pide acceso a `Documentos` y crea `Documentos/mi-negocio-digital/` con la estructura de la sección 6 del SKILL.md.
   - Si no hay PC conectada: dile cómo conectarla (abrir Claude de escritorio → añadir carpeta) y mientras tanto trabaja en la nube.
2. **Preguntas** (con opciones, en 2 rondas de máximo 4):
   - Ronda 1: ¿Cómo te llamo? ¿Desde qué país vendes y en qué moneda ves tus anuncios? ¿Cuál es tu tope de gasto diario en anuncios? ¿Dónde vendes: Kachin-Go, Hotmart u otra?
   - Ronda 2: ¿Usas Utmify (u otro panel de ventas) o miramos solo Meta? ¿Con qué haces videos e imágenes de IA: Gemini, Flow u otra? ¿En qué navegador está tu cuenta publicitaria de Meta? ¿Usas ElevenLabs u otra voz?
3. **Navegadores.** Con `list_connected_browsers` (Claude in Chrome) anota el `deviceId` y el nombre de cada navegador conectado y para qué sirve:
   - **Navegador de Meta:** el que tiene la sesión con permiso de publicar en la cuenta publicitaria.
   - **Navegador de trabajo:** panel de ventas, Gemini/Flow, Biblioteca de anuncios, tienda y descargas (puede ser el mismo).
   - Si no aparece ninguno: pide al usuario abrir el panel de la extensión Claude in Chrome en ese navegador.
4. **Cuenta de Meta.** En el navegador de Meta abre el Administrador de anuncios y anota de la dirección `act=` (cuenta publicitaria) y `business_id=`. Anota el nombre del píxel.
5. **Panel de ventas.** Si usa Utmify: abre el panel y anota el código del panel (`/dashboards/<código>/`). Si pide iniciar sesión, la inicia el usuario.
6. **Crea `configuracion.md`** con `../assets/configuracion_plantilla.md` y muéstrale un resumen en tabla. Crea `reglas.md`, `aprendizajes.md`, `anuncios.md` y `edicion_video.md` vacíos (con su título).

## B. Revisión de herramientas (al empezar cada trabajo)

Comprueba solo lo que el paso va a usar y muestra la tabla "herramienta · para qué · estado". Lo que no esté listo, pregúntalo; no sigas a ciegas.

| Herramienta | Para qué | Cómo comprobar |
|---|---|---|
| Carpeta del negocio | Memoria, páginas, creativos | Listar la carpeta |
| Navegador de trabajo | Panel de ventas, IA, Biblioteca, tienda | `list_connected_browsers` + `tabs_context_mcp` |
| Navegador de Meta | Administrador de anuncios | `select_browser` + abrir el Administrador |
| Gemini | Tomas de video e imágenes | Abrir gemini.google.com: sesión iniciada y "Crear vídeo" sin aviso de límite |
| Flow | Segunda opción de tomas | Ver los créditos que quedan y decírselos |
| ElevenLabs u otra voz | Solo si el usuario lo aprueba | Ver créditos que quedan |
| Utmify u otro panel | Ventas reales | Abrir el panel; si pide sesión, entra el usuario |
| Tienda (Kachin-Go u otra) | Páginas y cobro | Abrir el panel |
| Descargas silenciosas | Bajar tomas y creativos | En Chrome: Configuración → Descargas → "Preguntar dónde guardar cada archivo" APAGADO |
| Programas del skill | Video, imágenes, páginas | `bash <carpeta_del_skill>/scripts/probar_todo.sh` (dice qué falta: ffmpeg, Pillow, faster-whisper). Claude necesita la ejecución de código activada |

**Si una herramienta no existe o falla:**
- Sin Utmify: se analiza con las compras y el ROAS de Meta, y se dice siempre que Meta puede contar de menos.
- Sin Gemini ni Flow: pregunta qué otra herramienta de video con IA usa; si no tiene ninguna, ofrece videos con fotos del producto + voz, y avisa que rinden menos que la presentadora que habla.
- Sin tienda propia: la página se publica como HTML (Cloudflare Pages o Netlify) y el cobro va por el enlace de pago que el usuario use.
- Sin navegador de Meta conectado: no se lanza nada; se le pide conectarlo.

## Reglas de navegadores

- Meta solo en el **navegador de Meta**. Nunca publiques desde otro perfil (Meta puede rechazarlo o marcar la cuenta).
- El navegador integrado de Claude es solo para mirar: nunca descargues ahí.
- Si las capturas dan "tiempo agotado", el usuario está usando la PC: sigue con JavaScript y `find`, sin reintentar en bucle.
- Antes de la primera acción en un navegador, lee el skill de ese navegador si existe (por ejemplo `chrome-browser`).
- Atajos: en Mac `cmd`, en Windows `ctrl`. Anótalo en la configuración.

## Descargas en silencio (obligatorio)

- Gemini y Flow: descarga en el **navegador de trabajo** con su botón "Descargar". Con la opción de preguntar apagada, baja directo a la carpeta de Descargas sin ventana. Vigila esa carpeta (`find <Descargas> -mmin -5`), ordena por hora y mueve cada archivo a `creativos/<producto>/tomas/<clave>.mp4`.
- Si en algún sitio se abriría una ventana de "Guardar como": no la abras. Si el usuario tiene JARVIS, prepárale el pedido (ver `si_tienes_jarvis.md`); si no, pídele que apague la opción de preguntar o que lo baje él.
- Nunca descargas por código (curl, fetch) desde sitios con sesión, ni exportaciones de Meta.
