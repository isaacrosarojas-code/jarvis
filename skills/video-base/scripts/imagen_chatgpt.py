"""
Las imágenes del video hechas con ChatGPT (el `image_gen` de Codex, con la cuenta de ChatGPT del usuario), para cuando la
línea `Imágenes:` del mensaje dice `con ChatGPT`: la hoja de un personaje, un lugar o el primer cuadro de un clip. Hace
lo que `generar_imagen` hace con Flow, y la deja igual: en el formato del video.

    python -B -X utf8 imagen_chatgpt.py --lista <pedidos.json>
    python -B -X utf8 imagen_chatgpt.py <salida.jpg> --pedido "<qué se ve, en inglés>" [--ref <imagen>]... [--horizontal]

Más de una, siempre con `--lista`: escribe el JSON con tu herramienta de archivos y lanza un solo comando, de fondo. Lanzar
un proceso por imagen desde PowerShell rompe las comillas, los paréntesis y las rutas con espacios. Las hace de tres en
tres, dice una línea por imagen y se salta las que ya están; con las que fallen, repite el mismo comando.

    {"refs": ["../personajes/ruth.jpg"], "comun": "3D animated, same characters as the references",
     "imagenes": [{"salida": "cuadros/esc-01.jpg", "pedido": "Ruth walks in…", "refs": ["../lugares/cafe.jpg"]}]}

Las rutas van desde la carpeta del JSON. `refs` y `comun` de arriba valen para todas y son opcionales; `"horizontal": true`
también puede ir arriba.

`--pedido-en <archivo.txt>` en vez de `--pedido` si el pedido es largo. `--ref` (hasta 4): las hojas de quienes salen y
la del lugar, para que salgan iguales. Deja `<salida>` de 1080×1920 (9:16) o, con `--horizontal`, de 1920×1080 (16:9):
ChatGPT la hace en 2:3 o 3:2 y aquí se le cortan los lados (o arriba y abajo), y el pedido ya le dice que no ponga nada
importante ahí. Tarda de 30 a 85 s; se pueden lanzar varias a la vez. Gasta una imagen de la cuota de su plan.

Sale con 0 si la dejó. Si no, con 1 y el porqué en una línea (sin cuenta de ChatGPT, llegó a su límite, no la terminó).
"""

import json
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import portada_ia  # noqa: E402  (con_chatgpt, ffmpeg, opcion y Falla: el mismo camino que la portada)

REFERENCIAS = 4
# Más a la vez no va más rápido (las hace ChatGPT) y carga la computadora.
A_LA_VEZ = 3
VERTICAL = ("a vertical {tam} image. Keep every character and everything important away from the left and right edges: "
            "the sides get cropped to 9:16. ")
HORIZONTAL = ("a horizontal {tam} image. Keep every character and everything important away from the top and bottom "
              "edges: they get cropped to 16:9. ")


def una(salida: Path, pedido: str, refs: list[Path], horizontal: bool) -> str:
    """Hace una y devuelve su línea; `Falla` si no salió."""
    if not pedido.strip():
        raise portada_ia.Falla("falta el pedido")
    faltan = [str(r) for r in refs if not r.is_file()]
    if faltan:
        raise portada_ia.Falla(f"no está la referencia {faltan[0]}")
    salida.parent.mkdir(parents=True, exist_ok=True)
    inicio = time.time()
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
    return f"✓ imagen con ChatGPT en {time.time() - inicio:.0f} s: {salida} ({gasto})"


def decir(linea: str) -> None:
    """De una vez, para que dos que terminan juntas no se mezclen."""
    sys.stdout.write(linea + "\n")
    sys.stdout.flush()


def varias(archivo: Path) -> int:
    """Las de una lista. Devuelve cuántas no salieron."""
    try:
        lista = json.loads(archivo.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError) as e:
        sys.exit(f"✗ no se lee {archivo}: {e}")
    if isinstance(lista, list):
        lista = {"imagenes": lista}
    base = archivo.parent
    comun = str(lista.get("comun") or "").strip().rstrip(".")
    ruta = lambda r: (base / str(r)).resolve()  # noqa: E731  (una absoluta se queda como está)

    def hacer(i: dict) -> bool:
        salida = ruta(i.get("salida") or "")
        if salida.suffix.lower() not in (".jpg", ".jpeg", ".png"):
            decir(f"✗ «salida» tiene que ser un .jpg: {i.get('salida')}")
            return False
        if salida.is_file():
            decir(f"✓ ya estaba: {salida}")
            return True
        # Primero las suyas: si pasan de cuatro, las que sobran son las comunes.
        refs = list(dict.fromkeys(ruta(r) for r in [*(i.get("refs") or []), *(lista.get("refs") or [])]))
        pedido = str(i.get("pedido") or "").strip()
        try:
            decir(una(salida, f"{comun}. {pedido}" if comun and pedido else pedido, refs, bool(i.get("horizontal", lista.get("horizontal", False)))))
            return True
        except Exception as e:  # una que falla no corta a las demás
            decir(f"✗ {salida.name}: {e}")
            return False

    pedidas = [i for i in lista.get("imagenes") or [] if isinstance(i, dict)]
    if not pedidas:
        sys.exit(f"✗ {archivo} no trae «imagenes»")
    with ThreadPoolExecutor(A_LA_VEZ) as grupo:
        mal = list(grupo.map(hacer, pedidas)).count(False)
    decir(f"{len(pedidas) - mal} de {len(pedidas)} imágenes listas")
    return mal


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    if lista := portada_ia.opcion(args, "--lista"):
        sys.exit(1 if varias(Path(lista).resolve()) else 0)
    pedido, archivo = portada_ia.opcion(args, "--pedido"), portada_ia.opcion(args, "--pedido-en")
    refs = [Path(r).resolve() for r in portada_ia.opcion(args, "--ref", True)]
    horizontal = "--horizontal" in args
    if horizontal:
        args.remove("--horizontal")
    if archivo:
        pedido = Path(archivo).read_text(encoding="utf-8-sig")
    if len(args) != 1 or not pedido.strip():
        sys.exit(__doc__)
    try:
        print(una(Path(args[0]).resolve(), pedido, refs, horizontal))
    except portada_ia.Falla as e:
        print(f"✗ imagen con ChatGPT: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
