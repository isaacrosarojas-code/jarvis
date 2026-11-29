# Paso 8. Lanzar el test en Meta (2 días, siempre)

**Preguntas al inicio (obligatorias):**
1. Confirma idiomas y países.
2. Confirma presupuesto por conjunto (el que dijo al inicio del producto).
3. ¿Hora de inicio? (lo usual: 00:00 de su zona horaria; o "ahora")
4. Muestra la suma del gasto diario (activo + test) contra su tope; si se pasa, opciones: bajar lo que peor rinde, lanzar por tandas o bajar el monto por conjunto.

Antes de tocar Meta, lee el skill del navegador (`chrome-browser`) y trabaja en el **navegador de Meta** con la cuenta de `configuracion.md`.

## Estructura del test

- **Una campaña por idioma**, objetivo VENTAS por COMPRA, presupuesto por conjunto (ABO).
- **3 conjuntos** (uno por ángulo), cada uno con **2 anuncios: 1 video + 1 imagen del mismo ángulo** (6 creativos por campaña).
- Público amplio, ubicaciones Advantage+, botón "Más información", URL de la tienda con UTM (`utm_source=meta&utm_campaign={{campaign.name}}&utm_content={{ad.name}}`).
- Marca la casilla de contenido hecho o editado con IA.
- **Nombres:** campaña `TEST-<producto>-<XX>-<fecha>` (XX = ES, IT, PT…), conjuntos `A1 <ángulo>`, `A2 …`, `A3 …`, anuncios `V1_<ángulo>_<xx>` (video) e `I1_<ángulo>_<xx>` (imagen).
- **El test dura 2 días, ni uno más.** Se decide en la revisión del día 2 (paso 9).
- Videos nuevos de un producto que ya vende: duplica el conjunto ganador y cambia los anuncios; el ganador no se toca.

## Idiomas y países

Cada idioma lleva su página (en su moneda), sus textos escritos en ese idioma (no traducidos palabra por palabra), sus imágenes con textos en ese idioma y la presentadora hablando ese idioma (mismas tomas de manos). Se marca el país y también el idioma en el público.

| Idioma | Países |
|---|---|
| Español | Perú, Colombia, Ecuador, Bolivia, Chile, Argentina, Paraguay, Uruguay, Venezuela, Guatemala, Honduras, El Salvador, Nicaragua, Costa Rica, Panamá, Rep. Dominicana, Puerto Rico, México, EE. UU. (público hispano), España, Guinea Ecuatorial |
| Italiano | Italia, Suiza, San Marino |
| Portugués | Brasil, Portugal |
| Francés | Francia, Bélgica, Suiza, Canadá, Luxemburgo, Mónaco |
| Inglés | EE. UU., Reino Unido, Canadá, Australia, Nueva Zelanda, Irlanda (suele ser 3–4 veces más caro mostrar el anuncio) |
| Alemán | Alemania, Austria, Suiza, Liechtenstein, Luxemburgo |
| Chino tradicional | Taiwán, Hong Kong, Macao |
| Otros | Hebreo (Israel), ruso (países donde Meta muestra anuncios), polaco… |

Si el usuario no sabe cuáles: para el primer test, 2–3 idiomas (por ejemplo español + italiano + portugués); cada idioma más suma tomas de la presentadora (ver paso 4) y presupuesto.

## Publicar (con su OK)

- Arma todo en borrador y muéstrale la tabla. Con su "sí", publicas tú. "Revisar y publicar (N)" solo si TODOS los borradores son tuyos.
- Si "Corregir error" aparece porque el video aún se procesa: abre el anuncio → vista previa → publicar desde ahí.
- **Aviso de pago o de límite de gasto:** se cierra y se avisa. Nunca pagar, nunca "Aumentar el presupuesto", nunca escribir datos de tarjeta.
- Antes de prometer una hora de lanzamiento, ten los creativos terminados. Si a la hora no están, dilo claro (qué falta y por qué) y ofrece opciones.

## Trucos del Administrador de anuncios

- **Editor directo:** `adsmanager.facebook.com/adsmanager/manage/<campaigns|adsets|ads>/edit/standalone?act=<cuenta>&business_id=<negocio>&selected_<campaign|adset|ad>_ids=<id>`.
- **Duplicar rápido:** menú de acciones del árbol → "Duplicar rápido"; desmarca las recomendaciones.
- **Nombres:** clic en el campo, `cmd/ctrl+a` y escribir; si con JavaScript, `focus` + `select` + `execCommand('insertText')` y luego `blur()` (si no, vuelve a "- Copia").
- **Texto principal** (campo editable, no caja de texto): clic dentro, `cmd/ctrl+a`, Delete y escribir con teclado real, con `shift+Return` entre líneas. Si no guarda, baja un poco para que el editor se vea.
- **Ventana "Configuración de contenido":** escribe solo en los campos de esa ventana. Generación de contenido sin nada marcado, Mejoras apagadas (incluida "Mejoras en el texto"), Traducción sin idiomas.
- **Subir video o imagen:** el archivo tiene que estar en la PC del usuario (guárdalo en `creativos/<producto>/salida/`), tráelo con la herramienta de pasar archivos y súbelo con `file_upload`. Antes, anula por JavaScript el `click` del selector de archivos para que no se abra la ventana de Windows/Mac. Después, deja seleccionado **solo** el archivo nuevo.
- **Anuncios copiados** traen "Generación de contenido de Advantage+" con imágenes viejas: bórralas antes de poner las nuevas.
- **Países en bloque:** "Añadir ubicaciones en bloque" → Países → pegar la lista → Asociar → Añadir; revisa que no se cuelen territorios.
- **Presupuesto en la tabla:** clic en la celda → lápiz → escribir → "Publicar" (publica solo ese cambio).
- **Interruptor de la fila:** se publica al instante. Confírmalo siempre con captura.
- Si una dirección o botón cambió y el truco no funciona: no insistas en bucle; hazlo a mano con capturas o pídele al usuario que lo haga, y anótalo en `aprendizajes.md`.

## Entrega

Tabla de campañas (idioma · conjuntos · anuncios · presupuesto · hora de inicio · estado). Anota los IDs en `anuncios.md`.

**Pregunta al final:** ¿publico?
