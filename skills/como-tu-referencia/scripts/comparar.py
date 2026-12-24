"""
La referencia y el video hecho, lado a lado: una tabla de lo medido y una imagen con los cuadros de los dos.

    python -B -X utf8 comparar.py <carpeta de la referencia> <video.mp4> <carpeta de salida>

Deja `comparado.jpg` (arriba la referencia, abajo el tuyo, en los mismos momentos) y `comparado.json`.
"""

import json
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import estudiar as ojo


def cuadros_en(video: Path, cuantos: int, ancho: int) -> list[np.ndarray]:
    m = ojo.probar(video)
    dura = min(m["duracion"], ojo.TOPE)
    ts = [round(dura * (i + 0.5) / cuantos, 3) for i in range(cuantos)]
    vistos = ojo.tomar(video, ts)
    return [ojo.rotulada(cv2.resize(vistos[t], (ancho, round(vistos[t].shape[0] * ancho / vistos[t].shape[1])), interpolation=cv2.INTER_AREA), f"{t:.1f}s") for t in ts if t in vistos]


def comparar(carpeta: Path, video: Path, salida: Path) -> dict:
    ref = json.loads((carpeta / "ficha.json").read_text(encoding="utf-8-sig"))
    m = ojo.probar(video)
    f, grandes = ojo.cuadros(video)
    cortes = ojo.cortes_de(f, ojo.FPS)
    partes = ojo.parciales(f, ojo.FPS, cortes)
    dura = min(m["duracion"], ojo.TOPE)
    color, letras = ojo.color_de(f), ojo.letras(grandes)
    mio = {"cada": round(dura / (len(cortes) + len(partes) + 1), 2), "primeros": sum(1 for c in cortes + partes if c < 3), "color": color, "letras": letras}
    r = ref["ritmo"]
    filas = [
        ("cambia cada", f"{r.get('cada', r['media']):.1f} s", f"{mio['cada']:.1f} s", abs(np.log(max(0.1, mio["cada"]) / max(0.1, r.get("cada", r["media"])))) < 0.4),
        ("cambios en los 3 primeros s", r["primeros_3_s"], mio["primeros"], abs(mio["primeros"] - r["primeros_3_s"]) <= 1),
        ("contraste", ref["color"]["contraste"], color["contraste"], abs(color["contraste"] - ref["color"]["contraste"]) < 0.06),
        ("saturación", ref["color"]["saturacion"], color["saturacion"], abs(color["saturacion"] - ref["color"]["saturacion"]) < 0.12),
        ("calor", ref["color"]["calor"], color["calor"], abs(color["calor"] - ref["color"]["calor"]) < 0.06),
    ]
    if ref.get("letras") and letras:
        filas.append(("altura de las letras", ref["letras"]["donde"], letras["donde"], abs(letras["donde"] - ref["letras"]["donde"]) < 0.08))
    print("  la referencia y el tuyo:")
    for nombre, a, b, bien in filas:
        print(f"  {'✓' if bien else '≠'} {nombre}: {a} · {b}")
    vertical = m["alto"] > m["ancho"]
    n, ancho = (8, 220) if vertical else (5, 360)
    a, b = cuadros_en(carpeta / "video.mp4", n, ancho), cuadros_en(video, n, ancho)
    alto = max([x.shape[0] for x in a + b] or [2])
    en_fila = lambda xs: np.hstack([cv2.copyMakeBorder(x, 0, alto - x.shape[0], 2, 2, cv2.BORDER_CONSTANT) for x in xs])  # noqa: E731
    if a and len(a) == len(b):
        junto = np.vstack([en_fila(a), np.full((14, (ancho + 4) * len(a), 3), 255, np.uint8), en_fila(b)])
        cv2.imencode(".jpg", junto, [cv2.IMWRITE_JPEG_QUALITY, 86])[1].tofile(str(salida / "comparado.jpg"))
    datos = {"filas": [{"que": q, "referencia": x, "tuyo": y, "bien": bool(z)} for q, x, y, z in filas]}
    (salida / "comparado.json").write_text(json.dumps(datos, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return datos


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    comparar(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]))
