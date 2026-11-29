# Si el usuario tiene JARVIS

JARVIS es un asistente de escritorio. Hay dos versiones:

- **JARVIS 2.0** (Windows, Mac y Linux): este skill ya viene adentro como la card «Tus Primeros 100K con IA», dentro de
  JARVIS Studio (se abre desde la esquina del asistente). Si te abrió esa card, sigue la sección 8 de `SKILL.md`. Para
  actualizarlo basta actualizar JARVIS 2.0.
- **JARVIS de antes** (Windows), instalado en `Documentos\jarvis`. Si existe, este skill lo usa y lo actualiza como dice
  abajo. Para pasarse a JARVIS 2.0 sin perder nada: Opciones → Asistente → Carpeta de datos = `Documentos\jarvis`.

Si no tiene ninguno, ignora este archivo.

## Cómo reconocerlo

En la carpeta conectada existe `Documentos/jarvis/cerebro/` (y `JARVIS.vbs`).

## Qué cambia

1. **Carpeta del negocio = `Documentos/jarvis/cerebro/`.** No se crea `mi-negocio-digital`. Equivalencias:
   - `configuracion.md` → crea `cerebro/configuracion.md` si no existe (la configuración guiada del paso 0 igual se hace).
   - `reglas.md`, `aprendizajes.md` → los mismos de `cerebro/`.
   - `anuncios.md` → `cerebro/meta_ads.md` si existe; si no, `cerebro/anuncios.md`.
   - `edicion_video.md` → `cerebro/EDICION_VIDEO.md` si existe.
   - `productos/`, `paginas/` → `cerebro/productos/` y `jarvis/paginas/`.
   Si un archivo viejo de JARVIS contradice este skill, gana este skill, salvo una regla de `reglas.md` más nueva.
2. **Actualizar JARVIS con este skill:** copia la carpeta completa del skill a `Documentos/jarvis/skills_para_claude/primeros-100k-con-ia/` (si ya existe una versión, reemplázala y anota la versión nueva en `cerebro/aprendizajes.md`). Así Claude en la terminal de su PC también lo usa.
3. **Descargas que abrirían ventana:** JARVIS las puede hacer en silencio. Escribe el pedido para que el usuario lo pegue en la ventana de JARVIS (JARVIS solo acepta órdenes del usuario):
   ```
   JARVIS, descarga en silencio <qué> desde <sitio permitido> y guárdalo en Documentos\jarvis\<carpeta>. No inicies sesión, no compres nada, no abras ventanas. Responde solo LISTO.
   ```
   JARVIS no tiene las sesiones del usuario (Gemini, Facebook): sirve para stock libre, la Biblioteca de anuncios y mover archivos.
4. Nunca cierres ni reinicies JARVIS ni procesos de su PC sin permiso.
