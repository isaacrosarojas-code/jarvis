<p align="center">
  <img src="web/public/icon.svg" alt="JARVIS 2.0" width="120">
</p>

<h1 align="center">JARVIS 2.0</h1>

<p align="center">
  Tu equipo de IA en la computadora: hace videos y anuncios, páginas de venta e imágenes, y te ayuda a vender
  productos digitales. Con la IA que ya tengas, o con IA local y gratis.
</p>

<p align="center">
  <img alt="Windows, Mac y Linux" src="https://img.shields.io/badge/Windows%20%C2%B7%20Mac%20%C2%B7%20Linux-0b1014?logo=electron&logoColor=9ff3ff">
  <img alt="IA local con Ollama" src="https://img.shields.io/badge/IA%20local-Ollama-2fd6f2?labelColor=0b1014">
  <a href="LICENSE"><img alt="Licencia MIT" src="https://img.shields.io/badge/licencia-MIT-e8fbff?labelColor=0b1014"></a>
</p>

---

**JARVIS 2.0** es una app de escritorio (Windows, Mac y Linux). Cada trabajo es una **card**: eliges una, le dices qué
quieres y un agente de IA lo hace a la vista, paso a paso, en tu computadora. Le pides cambios con tus palabras.

No hay cobros, cuentas ni servidores de JARVIS. Lo que gasta un video es de la IA que conectes, con tu cuenta; con la
IA local (Ollama) no gasta nada.

## Lo que hace

| Qué | Cómo |
| --- | --- |
| **Videos** | Verticales para TikTok, Reels y Shorts, u horizontales para YouTube. Investiga, escribe el guion, pone la voz y edita con Remotion. |
| **Anuncios** | Videos 9:16 y 4:5 con subtítulos karaoke, franja fija, tarjeta del producto y cierre; imágenes 1:1 con su animación de 3 s. |
| **Páginas de venta** | En HTML de un archivo, para celular, en varios idiomas, sin «look de IA». |
| **Imágenes y clips** | Pide imágenes y clips a Google Flow, Gemini o ChatGPT con tus cuentas; «Quitar fondo» en tu computadora. |
| **Voz** | Tu voz, voces de IA (Google AI Studio gratis, ElevenLabs y otras con tu llave) o voz local. |
| **Subtítulos** | Gratis y en tu computadora, en el video o en `.srt`. |
| **Redes** | Sube y programa en TikTok, Instagram y YouTube con tus cuentas, con calendario y piloto automático. |
| **Ventas con IA** | La card «Tus Primeros 100K con IA»: producto, competencia, página, videos e imágenes, tienda, test en Meta, revisión cada 2 días y escalar. |
| **Asistente de voz** | Di «Oye JARVIS»: conversa contigo, recuerda lo que le cuentas, te deja recordatorios, revisa tu correo y maneja tu computadora. |
| **IA local** | Modelos de Ollama en tu computadora: sin internet y sin costo. |

## Cómo funciona

| Fase | Qué pasa |
| --- | --- |
| **Idea** | Investiga el tema o el producto: lee el enlace, busca fuentes y junta el material. |
| **Guion** | Escribe el guion con su gancho de 3 segundos y su cierre. |
| **Sonido y voz** | Tu voz o una voz de IA. |
| **Video** | Arma cada escena y la renderiza en tu computadora. |
| **Entrega** | El archivo final, listo para descargar o publicar. Si algo no te gusta, se lo dices. |

## Instalar

Descarga la última versión desde **Releases** de este repositorio y ábrela.

- **Windows 10 u 11:** si dice «Windows protegió tu PC», da clic en *Más información* y luego en *Ejecutar de todas formas*.
- **Mac:** ábrela con clic derecho → *Abrir* la primera vez.
- **Linux:** es un AppImage: dale permiso de ejecutar y ábrelo.

FFmpeg, Python y lo que pide cada card los instala la propia app.

## Tu IA

Necesitas una IA conectada; con una basta.

| IA | Qué necesitas |
| --- | --- |
| **Claude** | Claude Pro o Max, o llave de API |
| **ChatGPT** (Codex) | ChatGPT Plus o Pro, o llave de API |
| **Google Antigravity** | Cualquier cuenta de Google: cuota gratis semanal, o Google AI Pro o Ultra |
| **Gemini** | Llave de API de Google AI Studio |
| **OpenCode** | Cuenta gratis de opencode.ai, con modelos gratis |
| **Ollama (local)** | Ollama instalado y un modelo con 64k de contexto o más |
| **DeepSeek**, **OpenRouter**, **Grok** y otras | Su llave o su cuenta |

## Skills para Claude

Las skills que JARVIS trae como card también se instalan solas en Claude: están en
[`skills-para-claude/`](skills-para-claude/LEEME.md), un `.zip` por skill (`npm run empaquetar-skills`).

## Correrla desde el código

Necesitas Node 24.

```bash
git clone <este repositorio>
cd jarvis
npm ci
npm start
```

`npm start` levanta el servidor en `http://localhost:4848` y abre la ventana de JARVIS. Sus agentes leen las skills de
`skills/`, con su propia configuración de Claude en `data/claude`.

Antes de dar algo por hecho: `npm run typecheck`, `npm test` y, si tocaste `skills/`, `npm run comprobar-skills`.

## Cómo está hecha

| Pieza | Con qué |
| --- | --- |
| La ventana | [Electron](https://www.electronjs.org) |
| La interfaz | React y Vite (`web/`) |
| El servidor local | Node (`server/`): sesiones, estudio, galerías y requisitos |
| Los agentes | Claude Agent SDK, Codex, OpenCode, Ollama y otros, cada uno con tu cuenta |
| Los videos | [Remotion](https://www.remotion.dev) y Python |

```
electron/   la ventana de escritorio
server/     el servidor local que corre los agentes
web/        la interfaz
shared/     los tipos que comparten servidor e interfaz
asistente/  el asistente de voz: su puente (Claude o IA local), su memoria y sus voces
nube/       el Worker que JARVIS monta en tu Cloudflare para publicar en Instagram a su hora
skills/     las cards y sus herramientas (video-base es lo que comparten)
skills-para-claude/  las mismas skills en .zip, para instalarlas en Claude
python/     los procesos de Python de JARVIS
scripts/    compilar y comprobar
docs/       las decisiones (adr/) y las guías para agentes (agents/)
```

Las reglas del proyecto y el mapa del código están en [`AGENTS.md`](AGENTS.md) y
[`docs/agents/mapa.md`](docs/agents/mapa.md).

## Seguridad

Los agentes trabajan con todos los permisos en tu computadora. Lee [`SECURITY.md`](SECURITY.md) antes de usarla.

## Créditos y licencia

Código abierto con la [licencia MIT](LICENSE). JARVIS 2.0 está basado en Sloth, de Vancci (MIT), y en el asistente
JARVIS original de adewaskar (MIT); los avisos están en [`NOTICE`](NOTICE). JARVIS 2.0 no es un producto de Vancci.
El estilo **Documental** parte de EDITOR V1, de NextPhase AI.

Remotion tiene su [propia licencia](https://www.remotion.dev/license): gratis para personas y equipos pequeños; las
empresas grandes pagan la suya. JARVIS no está afiliada, patrocinada ni respaldada por Anthropic, OpenAI, Google ni las
demás marcas que se nombran aquí.
