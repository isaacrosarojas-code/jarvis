# Seguridad

## Reportar un problema

Si encuentras una falla de seguridad, **no abras un issue público**: usa «Report a vulnerability» en la pestaña
*Security* del repositorio de GitHub, con los pasos para reproducirla.

## Lo que debes saber antes de usar JARVIS

**Los agentes de JARVIS trabajan con todos los permisos en tu computadora.** Para hacer un video sin pedirte permiso a
cada paso, corren con `bypassPermissions` (`server/claude.ts`): pueden leer, escribir y borrar archivos, y ejecutar
programas, con tu usuario.

- **Instala solo estilos (skills) en los que confíes.** Un estilo es un conjunto de instrucciones y scripts, y el agente
  hace lo que digan. Uno malicioso puede ejecutar lo que quiera en tu computadora. Revisa su carpeta antes de usarlo.
- **Cuidado con lo que le pides que lea.** Una página web o un archivo con instrucciones escondidas puede intentar
  desviar al agente. Revisa lo que hace en el hilo, que se ve paso a paso.
- **Tus cuentas son tuyas.** JARVIS entra con tu cuenta de Claude (y, si quieres, de ChatGPT o Gemini) en el flujo
  oficial de cada una, y no guarda tus contraseñas.

## Lo que sí cuida JARVIS

- El servidor escucha solo en tu computadora (`localhost`).
- No hay cobros, cuentas ni servidores de JARVIS: nada de lo tuyo sale de tu computadora salvo lo que mandes a la IA
  que elijas.
- Con la IA local (Ollama) todo se queda en tu computadora.
