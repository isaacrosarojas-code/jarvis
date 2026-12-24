"""
Una imagen del video hecha con ChatGPT (el `image_gen` de Codex, con la cuenta de ChatGPT del usuario), para cuando la
línea `Imágenes:` del mensaje dice `con ChatGPT`: la hoja de un personaje, un lugar o el primer cuadro de un clip. Hace
lo que `generar_imagen` hace con Flow, y la deja igual: en el formato del video.

    python -B -X utf8 imagen_chatgpt.py <salida.jpg> --pedido "<qué se ve, en inglés>" [--ref <imagen>]... [--horizontal]

`--pedido-en <archivo.txt>` en vez de `--pedido` si el pedido es largo. `--ref` (hasta 4): las hojas de quienes salen y
la del lugar, para que salgan iguales. Deja `<salida>` de 1080×1920 (9:16) o, con `--horizontal`, de 1920×1080 (16:9):
ChatGPT la hace en 2:3 o 3:2 y aquí se le cortan los lados (o arriba y abajo), y el pedido ya le dice que no ponga nada
importante ahí. Tarda de 30 a 85 s; se pueden lanzar varias a la vez. Gasta una imagen de la cuota de su plan.

Sale con 0 si la dejó. Si no, con 1 y el porqué en una línea (sin cuenta de ChatGPT, llegó a su límite, no la terminó).
"""

import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import portada_ia  # noqa: E402  (con_chatgpt, ffmpeg, opcion y Falla: el mismo camino que la portada)

REFERENCIAS = 4
VERTICAL = ("a vertical {tam} image. Keep every character and everything important away from the left and right edges: "
            "the sides get cropped to 9:16. ")
HORIZONTAL = ("a horizontal {tam} image. Keep every character and everything important away from the top and bottom "
              "edges: they get cropped to 16:9. ")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    pedido, archivo = portada_ia.opcion(args, "--pedido"), portada_ia.opcion(args, "--pedido-en")
    refs = [Path(r).resolve() for r in portada_ia.opcion(args, "--ref", True)]
    horizontal = "--horizontal" in args
    if horizontal:
        args.remove("--horizontal")
    if archivo:
        pedido = Path(archivo).read_text(encoding="utf-8-sig")
    if len(args) != 1 or not pedido.strip():
        sys.exit(__doc__)
    salida = Path(args[0]).resolve()
    faltan = [str(r) for r in refs if not r.is_file()]
    if faltan:
        sys.exit(f"✗ imagen con ChatGPT: no está la referencia {faltan[0]}")
    salida.parent.mkdir(parents=True, exist_ok=True)
    inicio = time.time()
    try:
        with tempfile.TemporaryDirectory(prefix="imagen-chatgpt-") as t:
            trabajo = Path(t)
            # Las referencias, en PNG de 1024 px como mucho: Codex las lee seguro así.
            listas = []
            for k, r in enumerate(refs[:REFERENCIAS]):
                destino = trabajo / f"ref-{k + 1}.png"
                portada_ia.ffmpeg("-i", str(r), "-frames:v", "1", "-vf", "scale='min(1024,iw)':-2", str(destino))
                listas.append(destino)
            cuerpo = (HORIZONTAL if horizontal else VERTICAL) + pedido.strip().rstrip('.') + ". No text, no logos, no watermarks, no borders."
            cruda, gasto = portada_ia.con_chatgpt(cuerpo, listas, horizontal, trabajo)
            w, h = (1920, 1080) if horizontal else (1080, 1920)
            portada_ia.ffmpeg("-i", str(cruda), "-frames:v", "1", "-vf", f"scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h}", "-q:v", "2", str(salida))
    except portada_ia.Falla as e:
        print(f"✗ imagen con ChatGPT: {e}")
        sys.exit(1)
    print(f"✓ imagen con ChatGPT en {time.time() - inicio:.0f} s: {salida} ({gasto})")


if __name__ == "__main__":
    main()
