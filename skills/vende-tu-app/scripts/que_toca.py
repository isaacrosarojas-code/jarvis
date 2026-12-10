"""
Qué video toca ahora y cuáles se hicieron, para que cada uno sea distinto. Se corre desde la carpeta de la card (o desde
la de un video, y mira la de arriba):

    python -B -X utf8 <skill>/scripts/que_toca.py [--producto <nombre>]

Dice el formato que toca: el sketch, salvo que el producto ponga `sketches_por_dia` en su `producto.json` (los sketches
gastan créditos) y hoy ya vayan esos; entonces una demo o una lección, la que no fue la última. Y lista los últimos
videos de la carpeta (fecha, formato y su gancho o su portada), para no repetir gancho, tema, lugar ni situación.
"""

from __future__ import annotations

import json
import sys
from datetime import date, datetime
from pathlib import Path

ULTIMOS = 20


def carpeta_de_la_card(aqui: Path) -> Path:
    """La carpeta con las de los videos: esta, o la de arriba si esta es la de un video."""
    return aqui.parent if (aqui / "momentos.json").is_file() else aqui


def videos_de(card: Path) -> list[dict]:
    """Los videos de la card, del más nuevo al más viejo: su fecha, su formato y lo primero que se lee de él."""
    salida = []
    for m in card.glob("*/momentos.json"):
        try:
            datos = json.loads(m.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        momentos = datos.get("momentos") or []
        primero = momentos[0] if momentos and isinstance(momentos[0], dict) else {}
        gancho = datos.get("portada") or primero.get("texto") or primero.get("dice") or primero.get("titulo") or ""
        salida.append({
            "carpeta": m.parent.name,
            "cuando": datetime.fromtimestamp(m.stat().st_mtime),
            "tipo": datos.get("tipo", "demo"),
            "producto": datos.get("producto", ""),
            "gancho": str(gancho).replace("|", " ").replace("*", "")[:90],
        })
    return sorted(salida, key=lambda v: v["cuando"], reverse=True)


def sketches_por_dia(card: Path, producto: str) -> int | None:
    """Cuántos sketches al día pide el producto; `None` si no dice (todos sketch)."""
    for p in ([card / "productos" / producto / "producto.json"] if producto else list(card.glob("productos/*/producto.json"))):
        try:
            n = json.loads(p.read_text(encoding="utf-8")).get("sketches_por_dia")
        except (OSError, ValueError):
            continue
        if isinstance(n, int) and n >= 0:
            return n
    return None


def que_toca(videos: list[dict], cupo: int | None, hoy: date) -> str:
    if cupo is None:
        return "sketch"
    de_hoy = [v for v in videos if v["cuando"].date() == hoy]
    if sum(v["tipo"] == "sketch" for v in de_hoy) < cupo:
        return "sketch"
    ultimo = next((v["tipo"] for v in videos if v["tipo"] in ("demo", "leccion")), "leccion")
    return "demo" if ultimo == "leccion" else "leccion"


def main() -> None:
    args = sys.argv[1:]
    producto = args[args.index("--producto") + 1] if "--producto" in args and args.index("--producto") + 1 < len(args) else ""
    card = carpeta_de_la_card(Path.cwd())
    videos = [v for v in videos_de(card) if not producto or v["producto"] in ("", producto)]
    cupo = sketches_por_dia(card, producto)
    hoy = date.today()
    toca = que_toca(videos, cupo, hoy)
    de_hoy = [v for v in videos if v["cuando"].date() == hoy]
    print(f"Toca: {toca}" + ("" if cupo is None else f" (hoy van {sum(v['tipo'] == 'sketch' for v in de_hoy)} de {cupo} sketches)"))
    print(f"Hoy van {len(de_hoy)} videos.")
    if videos:
        print("Los últimos (no repitas su gancho, su tema, su lugar ni su situación):")
        for v in videos[:ULTIMOS]:
            print(f"- {v['cuando']:%d/%m %H:%M} · {v['tipo']} · {v['carpeta']} · {v['gancho']}")


if __name__ == "__main__":
    main()
