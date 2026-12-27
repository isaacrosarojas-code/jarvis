"""
Una segunda opinión sobre la historia, de ChatGPT (Codex, con la cuenta del usuario), antes de dibujar nada: quien la
escribió ya no la ve como un desconocido. Dice dónde se iría la gente, qué sobra y un gancho más fuerte.

    python -B -X utf8 opinion.py <momentos.json o guion.md>

Escribe lo que contesta. Gasta un mensaje de su plan y tarda de 15 a 60 s. Sin cuenta de ChatGPT o sin respuesta, lo dice
en una línea y sale con 0: el video sigue igual.
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

PEDIDO = """Eres un espectador de TikTok que pasa videos con el pulgar, y también quien edita los cortos que llegan al millón de vistas en español.
Lee esta historia corta (es ficción, para un video de menos de un minuto) y contesta en español sencillo, directo y sin elogios:

1. En qué frase te irías, y por qué.
2. Las frases que sobran.
3. Tres primeras frases más fuertes que la que tiene, con la misma historia (de 4 a 14 palabras cada una).
4. Un final que dé más ganas de ver la parte 2.
5. Lo único que cambiarías si solo pudieras cambiar una cosa.

No propongas nombrar la app antes del final, ni cifras de ganancias, ni pedir comentarios. No corras comandos.

HISTORIA:
"""


def texto_de(archivo: Path) -> str:
    t = archivo.read_text(encoding="utf-8-sig")
    if archivo.suffix.lower() != ".json":
        return t[:9000]
    m = json.loads(t)
    filas = [f"Título: {m.get('titulo', '')}"]
    for k, e in enumerate([*(m.get("escenas") or []), *([m["cierre"]] if m.get("cierre") else [])], 1):
        filas.append(f"\nEscena {k}. Se ve: {e.get('cuadro', '')}")
        filas += [str(x).replace("*", "") for x in e.get("dice") or []]
    return "\n".join(filas)[:9000]


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        sys.exit(__doc__)
    codex = os.environ.get("JARVIS_CODEX") or shutil.which("codex")
    if not codex or not Path(codex).exists() or subprocess.run([codex, "login", "status"], capture_output=True).returncode:
        print("sin segunda opinión: no hay cuenta de ChatGPT conectada (Opciones → Agentes de IA). Sigue con tu historia.")
        return
    with tempfile.TemporaryDirectory(prefix="opinion-") as t:
        try:
            r = subprocess.run([codex, "exec", "--skip-git-repo-check", "--json", "-s", "read-only", "-C", t, "-"], input=PEDIDO + texto_de(Path(sys.argv[1])),
                               capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=180)
        except subprocess.TimeoutExpired:
            print("sin segunda opinión: ChatGPT no contestó a tiempo. Sigue con tu historia.")
            return
    dicho = ""
    for l in r.stdout.splitlines():
        try:
            e = json.loads(l)
        except ValueError:
            continue
        item = e.get("item") or {}
        if e.get("type") == "item.completed" and item.get("type") == "agent_message":
            dicho = str(item.get("text") or "") or dicho
    print(dicho.strip() or "sin segunda opinión: ChatGPT no contestó. Sigue con tu historia.")


if __name__ == "__main__":
    main()
