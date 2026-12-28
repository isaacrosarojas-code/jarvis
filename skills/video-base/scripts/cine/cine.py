"""
El motor de video propio, en la tarjeta de esta computadora. Con el Python de JARVIS:

    cine.py falta               0 si está todo, 1 si no
    cine.py revisar             qué tarjeta hay, si alcanza y qué falta por instalar (JSON)
    cine.py instalar            baja lo que falte (unos 12 GB la primera vez; si se corta, sigue donde quedó)
    cine.py mover <lista.json>  da movimiento a un lote de imágenes

`lista.json`: `[{"imagen": "cuadros/01.jpg", "pedido": "lo que pasa, en inglés", "salida": "clips/01.mp4", "segundos": 4,
"formato": "vertical", "vuelve": false}]`. Deja cada clip a 1080×1920 (o 1920×1080), 24 cuadros por segundo y sin sonido.
Uno ya hecho con el mismo pedido no se repite. Las líneas `@progreso {…}` dicen en qué va.
"""

import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path[:0] = [str(AQUI), str(AQUI.parent)]
import comun  # noqa: E402

MINIMO_MB = 5500  # la de 6 GB dice unos 6144; con menos no cabe
TAMANO = {"vertical": (480, 832, 1080, 1920), "horizontal": (832, 480, 1920, 1080), "cuadrado": (640, 640, 1080, 1080)}


def progreso(**d) -> None:
    print("@progreso " + json.dumps(d, ensure_ascii=False), flush=True)


def revisar() -> dict:
    r = {"tarjeta": None, "memoria": 0, "puede": False, "listo": False, "falta": 0, "por_que": ""}
    try:
        import torch

        if torch.cuda.is_available():
            p = torch.cuda.get_device_properties(0)
            r.update(tarjeta=p.name, memoria=round(p.total_memory / 2**20))
            r["puede"] = r["memoria"] >= MINIMO_MB and torch.cuda.is_bf16_supported(including_emulation=False)
            if not r["puede"]:
                r["por_que"] = "Hace falta una NVIDIA RTX con 6 GB o más."
        else:
            r["por_que"] = "No hay una tarjeta NVIDIA con sus controladores al día."
    except ImportError:
        r["por_que"] = "Falta el Python de JARVIS con CUDA (Opciones → Programas)."
    f = comun.falta()
    r["falta"] = sum(a[2] for a in f)
    r["listo"] = r["puede"] and not f and _paquetes()
    return r


def _paquetes() -> bool:
    m = comun.PAQUETES / "listo.txt"
    return m.exists() and m.read_text("utf8") == "\n".join(comun.PIP)


def _bajar(nombre: str, url: str, peso: int, llevado: int, total: int) -> None:
    f, parte = comun.MODELOS / nombre, comun.MODELOS / f"{nombre}.parte"
    for intento in range(8):
        ya = parte.stat().st_size if parte.exists() else 0
        if ya > peso:
            parte.unlink()
            ya = 0
        if ya == peso:
            break
        try:
            q = urllib.request.Request(url, headers={"User-Agent": "JARVIS", **({"Range": f"bytes={ya}-"} if ya else {})})
            with urllib.request.urlopen(q, timeout=60) as r, open(parte, "ab" if ya and r.status == 206 else "wb") as s:
                n, t = (ya if r.status == 206 else 0), 0.0
                while b := r.read(1 << 20):
                    s.write(b)
                    n += len(b)
                    if time.time() - t > 1:
                        t = time.time()
                        progreso(hecho=llevado + n, total=total, que=nombre)
        except OSError as e:
            print(f"Se cortó la descarga ({e}); sigo donde quedó.", flush=True)
            time.sleep(min(60, 3 * 2**intento))
    if not parte.exists() or parte.stat().st_size != peso:
        raise SystemExit(f"No se pudo bajar {nombre} completo: revisa tu internet y vuelve a pulsar Instalar.")
    parte.replace(f)


def instalar() -> None:
    comun.MODELOS.mkdir(parents=True, exist_ok=True)
    marca = comun.PAQUETES / "listo.txt"
    pide = "\n".join(comun.PIP)
    if not _paquetes():
        progreso(que="Preparando los programas")
        r = subprocess.run([sys.executable, "-E", "-s", "-X", "utf8", "-m", "pip", "install", "--disable-pip-version-check", "--no-deps", "--upgrade", "--target", str(comun.PAQUETES), *comun.PIP], capture_output=True, text=True, encoding="utf8", errors="replace")
        if r.returncode:
            raise SystemExit(f"No se pudieron instalar los programas: {r.stderr.strip()[-400:]}")
        marca.write_text(pide, "utf8")
    f = comun.falta()
    total = sum(a[2] for a in comun.ARCHIVOS)
    llevado = total - sum(a[2] for a in f)
    for nombre, url, peso, _ in f:
        _bajar(nombre, url, peso, llevado, total)
        llevado += peso
    progreso(hecho=total, total=total, que="Listo")


def _huella(c: dict) -> str:
    s = hashlib.sha1(json.dumps([c.get(k) for k in ("pedido", "segundos", "formato", "vuelve", "semilla")] + [1]).encode())
    s.update(Path(c["imagen"]).read_bytes())
    return s.hexdigest()


def mover(lista: list[dict]) -> int:
    from jarvis import _soltar_voz, turno_gpu

    hacer = []
    for c in lista:
        c = {"segundos": 4, "formato": "vertical", **c}
        c["huella"] = _huella(c)
        m = Path(c["salida"] + ".huella")
        if Path(c["salida"]).exists() and m.exists() and m.read_text() == c["huella"]:
            continue
        w, h, c["W"], c["H"] = TAMANO[c["formato"]]
        n = round(min(5.0, max(1.5, c["segundos"])) * 24)
        hacer.append({**c, "ancho": w, "alto": h, "cuadros": (n + 6) // 8 * 8 + 1})
    print(f"{len(lista) - len(hacer)} ya estaban; hago {len(hacer)}.", flush=True)
    if not hacer:
        return 0
    e = revisar()
    if not e["listo"]:
        raise SystemExit(e["por_que"] or "Falta instalar el motor de video: Opciones → Tu tarjeta de video → Instalar.")
    with turno_gpu():
        _soltar_voz()  # el transcriptor, si quedó cargado, suelta la tarjeta
        import cv2
        import imagen
        import ltx
        from jarvis import ajustes_h264, codificador_h264

        cod = codificador_h264()
        N, k = 12, 0  # en tandas: si se corta, lo hecho queda
        for a in range(0, len(hacer), N):
            tanda = hacer[a : a + N]
            for i, y in ltx.clips(tanda, lambda s: print(f"  {s}", flush=True)):
                c = tanda[i]
                f = Path(c["salida"])
                f.parent.mkdir(parents=True, exist_ok=True)
                tmp = f.with_name(f"{f.stem}.tmp.mp4")
                p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{c['W']}x{c['H']}", "-r", "24", "-i", "-", *ajustes_h264(cod, 14), "-pix_fmt", "yuv420p", str(tmp)], stdin=subprocess.PIPE)
                for q in y:
                    p.stdin.write(imagen.subir(cv2.cvtColor(q, cv2.COLOR_RGB2BGR), c["W"], c["H"]).tobytes())
                p.stdin.close()
                if p.wait():
                    raise SystemExit("FFmpeg no pudo guardar el clip.")
                os.replace(tmp, f)
                Path(c["salida"] + ".huella").write_text(c["huella"])
                k += 1
                progreso(hecho=k, total=len(hacer), que=f.name)
    return len(hacer)


if __name__ == "__main__":
    q = sys.argv[1] if len(sys.argv) > 1 else ""
    comun.preparar()
    if q == "falta":  # sin cargar torch: lo pregunta la app
        print(0 if not comun.falta() and _paquetes() else 1)
    elif q == "revisar":
        print(json.dumps(revisar(), ensure_ascii=False))
    elif q == "instalar":
        instalar()
    elif q == "mover":
        mover(json.loads(Path(sys.argv[2]).read_text("utf8")))
    else:
        raise SystemExit(__doc__)
