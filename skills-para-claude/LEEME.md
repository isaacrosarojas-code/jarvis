# Skills para instalar en Claude

Las mismas skills que JARVIS 2.0 trae como card, empaquetadas aparte para usarlas solo con Claude, sin JARVIS.
Se arman con `npm run empaquetar-skills` desde `skills/` (no se editan aquí).

| Skill | Qué hace |
| --- | --- |
| `primeros-100k-con-ia.zip` | Tus Primeros 100K con IA: vender un producto digital con anuncios de Meta, paso a paso y preguntando. |

## Instalar

- **Claude (claude.ai o la app):** Ajustes → Capacidades → Skills → «Subir skill» y elige el `.zip`. Para actualizar,
  sube el `.zip` nuevo: reemplaza al anterior. Tu configuración y tu memoria no se tocan (viven en tu carpeta).
- **Claude Code:** descomprime el `.zip` en `~/.claude/skills/` (queda `~/.claude/skills/primeros-100k-con-ia/SKILL.md`)
  y reinicia Claude Code.
- **JARVIS 2.0:** no hace falta: ya viene como card en JARVIS Studio.
