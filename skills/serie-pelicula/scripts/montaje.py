"""El montaje, con el Python de JARVIS y la tarjeta: `montaje.py <montaje.json> <salida.mp4> [hasta]` (lo llama hacer.py)."""

import json
import os
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
BASE = (Path(os.environ["JARVIS_SKILLS"]) if os.environ.get("JARVIS_SKILLS") else AQUI.parent.parent) / "video-base" / "scripts"
sys.path[:0] = [str(AQUI), str(BASE / "cine"), str(BASE)]
import comun  # noqa: E402

comun.preparar()


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    raiz = Path.cwd()
    cap = json.loads(Path(sys.argv[1]).read_text("utf8"))
    salida, hasta = Path(sys.argv[2]).resolve(), (sys.argv[3] if len(sys.argv) > 3 else None)
    import efectos
    import montar
    import motor
    from jarvis import turno_gpu

    efectos.VOCES = str(raiz / "voces" / "*.wav")
    W, H = (1920, 1080) if cap.get("formato") == "horizontal" else (1080, 1920)
    decir = lambda s: print(f"  {s}", flush=True)  # noqa: E731
    montar.tiempos(cap, raiz)
    ids = [p["id"] for p in cap["planos"]]
    with turno_gpu():
        montar.hacer_planos(cap, raiz, motor, W, H, ids[: ids.index(hasta) + 1] if hasta else None, decir)
        tmp = salida.with_name(f"_{salida.name}")
        montar.montar(cap, raiz, motor, tmp, W, H, hasta, bool(hasta), decir)
    os.replace(tmp, salida)
    if not hasta:  # la línea de tiempo del estudio
        plan = [{"id": p["id"], "video": str((raiz / p["clip"]).resolve()), "inicio": round(p["_t"], 3), "dura": round(p["_dura"], 3), "dice": (p.get("dice") or {}).get("texto", ""), "lugar": p.get("lugar") or f"Plano {p['id']}"} for p in cap["planos"]]
        (raiz / "revision" / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=1), "utf8")


if __name__ == "__main__":
    main()
