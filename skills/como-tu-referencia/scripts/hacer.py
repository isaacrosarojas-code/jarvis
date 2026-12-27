"""
Un video editado como la referencia, en un comando: de montaje.json (lo único que escribe el agente) a out/*.mp4, con la
voz, los cortes, la cámara, las letras, el color, la música y la portada. Se corre desde la carpeta del video.

    python -B -X utf8 hacer.py --revisa                     comprueba montaje.json en un segundo y dice todo lo que falla
    python -B -X utf8 hacer.py [--studio <Voz> | --audio <archivo>] [--pista <música>] [--imagenes chatgpt]
    python -B -X utf8 hacer.py --fotos                      un cuadro de cada plano, para mirar antes del render

El estilo sale solo de la ficha de la referencia (`scripts/estudiar.py`) y de su `mirada`; montaje.json dice qué se ve y
qué se dice en cada plano. Al final lo compara con la referencia (`revision/comparado.jpg` y una tabla).
"""

import difflib
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import wave
from pathlib import Path

SKILL = Path(__file__).resolve().parents[1]
BASE = Path(os.environ["JARVIS_SKILLS"]) / "video-base" / "scripts" if os.environ.get("JARVIS_SKILLS") else SKILL.parent / "video-base" / "scripts"
sys.path[:0] = [str(BASE), str(Path(__file__).resolve().parent)]

from momentos import Reloj, con_imagenes, esperar_portada, guardar, hoja, leer, normal, opcion, parar, pedir_portada  # noqa: E402

SR = 48000
LETRAS = ["Montserrat", "Poppins", "Inter", "Oswald", "Anton", "Bebas Neue", "Archivo Black", "Luckiest Guy", "Permanent Marker", "Caveat", "DM Serif", "Playfair", "Mono"]
PASOS = ["corte", "destello", "negro", "barrido", "zoom", "fundido", "papel", "bola"]
CAMARAS = ["quieto", "acerca", "aleja", "golpe", "pasea", "mano"]
MODOS = ["palabra", "karaoke", "frase", "crece"]
MARCOS = ["lleno", "ajustado", "tarjeta", "partida", "color"]
IMAGEN = {".jpg", ".jpeg", ".png", ".webp"}
VIDEO = {".mp4", ".mov", ".webm", ".m4v", ".mkv"}
FPS = 30


def ffmpeg(*args) -> None:
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *map(str, args)], check=True)


def largo_de(archivo: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(archivo)], capture_output=True, text=True)
    return float(r.stdout.strip() or 0)


def entre(x: float, a: float, b: float) -> float:
    return max(a, min(b, x))


def mezcla(base: dict, encima: dict) -> dict:
    """`encima` manda, también por dentro."""
    d = dict(base)
    for k, v in (encima or {}).items():
        d[k] = mezcla(d[k], v) if isinstance(v, dict) and isinstance(d.get(k), dict) else v
    return d


def estilo_de(ficha: dict, suyo: dict) -> dict:
    """El estilo entero: lo medido, encima lo que se miró (`mirada`) y encima lo que pida este video."""
    r, c = ficha.get("ritmo", {}), ficha.get("camara", {})
    pasos = ficha.get("transiciones") or {}
    medido = {
        "letra": "Montserrat",
        "fondo": "#000000",
        "acento": "#ffe600",
        "subtitulos": {"donde": (ficha.get("letras") or {}).get("donde", 0.72), "tamano": 0.062, "color": "#ffffff", "resalta": "#ffe600", "borde": "#000000", "grosor": 0.14,
                       "sombra": 0.5, "modo": "karaoke", "palabras": 4, "entra": "pop", "mayusculas": False, "caja": "ninguna"},
        "titulos": {"tamano": 0.1, "color": "#ffffff", "sombra": 0.5, "entra": "pop"},
        "camara": {"tipo": c.get("usa", "quieto"), "por_segundo": entre(c.get("por_segundo") or 0.05, 0.02, 0.18)},
        "transicion": {"destello": "destello", "a negro": "negro", "barrido": "barrido"}.get(max(pasos, key=pasos.get)) if pasos else "corte",
        # Cada cuántos cortes va la transición: en la referencia no todos la llevan.
        "cada_transicion": max(1, round(max(1, r.get("cortes", 1)) / sum(pasos.values()))) if pasos else 0,
        "color": {"grano": 0, "vineta": 0},
        "efectos": True,
    }
    return mezcla(mezcla(medido, ficha.get("mirada", {}).get("estilo") or {}), suyo or {})


def revisar(datos: dict, ficha: dict, E: dict, raiz: Path) -> tuple[list[str], list[str]]:
    """Lo que falla (no se puede hacer) y lo que se aleja de la referencia (se puede, pero no se parecerá)."""
    mal, ojo = [], []
    planos = datos.get("planos")
    if not isinstance(planos, list) or not planos:
        return ["faltan los «planos»"], []
    voz = datos.get("voz", "guion")
    if voz not in ("guion", "planos", "no"):
        mal.append("«voz» es «guion» (una voz que narra), «planos» (la de tus tomas) o «no»")
    for nombre, valor, lista in [("letra", E["letra"], LETRAS), ("subtitulos.modo", (E.get("subtitulos") or {}).get("modo", "karaoke"), MODOS), ("transicion", E["transicion"], PASOS)]:
        if valor not in lista:
            mal.append(f"estilo.{nombre}: «{valor}» no está; hay {', '.join(lista)}")
    dicen = 0
    for i, p in enumerate(planos, 1):
        que = f"plano {i}"
        if not isinstance(p, dict):
            mal.append(f"{que}: no es un objeto")
            continue
        for clave in ("ve", "ve2"):
            if p.get(clave):
                a = (raiz / p[clave]).resolve()
                if not a.is_file():
                    mal.append(f"{que}: no está {p[clave]}")
                elif a.suffix.lower() not in IMAGEN | VIDEO:
                    mal.append(f"{que}: {p[clave]} no es una imagen ni un video")
                elif a.suffix.lower() in VIDEO and (p.get("desde") or 0) >= largo_de(a):
                    mal.append(f"{que}: «desde» {p['desde']} pasa del final de {p[clave]} ({largo_de(a):.1f} s)")
        if not p.get("ve") and not p.get("textos") and not p.get("formas") and p.get("marco") != "color":
            mal.append(f"{que}: no tiene qué enseñar: «ve» (una imagen o un video) o «marco»: «color» con sus «textos»")
        if p.get("marco", "lleno") not in MARCOS:
            mal.append(f"{que}: «marco» es uno de {', '.join(MARCOS)}")
        if p.get("marco") == "partida" and not p.get("ve2"):
            mal.append(f"{que}: «partida» lleva «ve» y «ve2»")
        if p.get("transicion") and p["transicion"] not in PASOS:
            mal.append(f"{que}: «transicion» es una de {', '.join(PASOS)}")
        m = p.get("mueve")
        if m and (m if isinstance(m, str) else m.get("tipo")) not in CAMARAS:
            mal.append(f"{que}: «mueve» es uno de {', '.join(CAMARAS)}")
        for s in p.get("pegatinas") or []:
            if not (raiz / s.get("ve", "")).is_file():
                mal.append(f"{que}: no está la pegatina {s.get('ve')}")
        for x in p.get("textos") or []:
            if len(str(x.get("texto", "")).replace("*", "")) > 90:
                mal.append(f"{que}: un texto en pantalla de más de 90 letras no se lee: córtalo")
            if x.get("letra") and x["letra"] not in LETRAS:
                mal.append(f"{que}: la letra «{x['letra']}» no está; hay {', '.join(LETRAS)}")
        dicen += bool(str(p.get("dice") or "").strip())
        if voz == "no" and not p.get("dura") and i > len(ficha.get("planos") or []):
            mal.append(f"{que}: sin voz, di cuánto «dura»")
        if voz == "guion" and not p.get("dice") and not p.get("dura"):
            mal.append(f"{que}: lleva «dice» (lo que se oye mientras se ve) o «dura» (un respiro sin voz)")
        if voz == "planos" and not p.get("dura"):
            mal.append(f"{que}: con la voz de tus tomas, di cuánto «dura» (y «desde», si no empieza en 0)")
    if voz == "guion" and not dicen:
        mal.append("«voz» es «guion» y ningún plano «dice» nada")
    if not mal:
        r = ficha.get("ritmo") or {}
        dura = duracion_estimada(planos, ficha, voz)
        cada = dura / len(planos)
        suyo = r.get("cada") or r.get("media") or cada
        if cada > suyo * 1.4:
            ojo.append(f"tu video cambia cada {cada:.1f} s y la referencia cada {suyo:.1f} s: parte los planos largos (unos {max(2, round(dura / suyo))} planos en vez de {len(planos)})")
        elif cada < suyo * 0.55:
            ojo.append(f"tu video cambia cada {cada:.1f} s y la referencia cada {suyo:.1f} s: es más agitado que ella")
        if (r.get("primeros_3_s") or 0) >= 2 and len(planos) > 1 and cada > 2:
            ojo.append(f"en sus primeros 3 s la referencia cambia {r['primeros_3_s']} veces: haz cortos los primeros planos")
        if ficha.get("duracion") and dura > ficha["duracion"] * 1.5:
            ojo.append(f"el tuyo sale de unos {dura:.0f} s y la referencia dura {ficha['duracion']:.0f} s")
    return mal, ojo


def duracion_estimada(planos: list[dict], ficha: dict, voz: str) -> float:
    pal = (ficha.get("voz") or {}).get("palabras_por_minuto") or 160
    total = 0.0
    for i, p in enumerate(planos):
        dicho = len(str(p.get("dice") or "").split())
        if voz == "guion" and dicho:
            total += dicho / entre(pal, 130, 190) * 60
        else:
            suyos = ficha.get("planos") or []
            total += p.get("dura") or (suyos[i]["dura"] if i < len(suyos) else 1.5)
    return total


# ── Los tiempos ──────────────────────────────────────────────────────────────────────────────────────────────────
def limpio(t: str) -> str:
    return re.sub(r"\s+", " ", str(t or "").replace("*", "")).strip()


def fichas(planos: list[dict]) -> list[dict]:
    """Las palabras de lo que se dice, con su plano y si van marcadas (`*así*`)."""
    salida = []
    for i, p in enumerate(planos):
        marcada = False
        for w in str(p.get("dice") or "").split():
            abre, cierra = w.count("*"), False
            if w.lstrip("¿¡«\"(").startswith("*"):
                marcada = True
            cierra = abre >= 2 or (marcada and re.search(r"\*[.,;:!?»\")]*$", w) is not None)
            salida.append({"texto": w.replace("*", ""), "plano": i, "marca": marcada})
            if cierra:
                marcada = False
    return [f for f in salida if f["texto"]]


def poner_tiempos(fs: list[dict], dichas: list[dict]) -> float:
    """El segundo de cada palabra del guion, del de las que se oyeron; las que no casan se reparten. Devuelve qué parte casó."""
    a, b = [normal(f["texto"]) for f in fs], [normal(d["w"]) for d in dichas]
    casan = 0
    for i, j, n in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for k in range(n):
            fs[i + k]["t0"], fs[i + k]["t1"] = dichas[j + k]["s"], dichas[j + k]["e"]
            casan += 1
    i = 0
    while i < len(fs):
        if "t0" in fs[i]:
            i += 1
            continue
        j = i
        while j < len(fs) and "t0" not in fs[j]:
            j += 1
        ini = fs[i - 1]["t1"] if i else (dichas[0]["s"] if dichas else 0)
        fin = fs[j]["t0"] if j < len(fs) else (dichas[-1]["e"] if dichas else ini + 0.3 * (j - i))
        paso = max(0.05, (fin - ini) / (j - i))
        for k in range(i, j):
            fs[k]["t0"], fs[k]["t1"] = ini + paso * (k - i), ini + paso * (k - i + 1)
        i = j
    return casan / max(1, len(fs))


def leer_wav(archivo: Path):
    import numpy as np
    with wave.open(str(archivo), "rb") as w:
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, w.getnchannels()).astype(np.float32) / 32768
        if w.getframerate() != SR:
            raise ValueError(f"{archivo} no está a {SR} Hz")
    return x if x.shape[1] == 2 else np.repeat(x[:, :1], 2, axis=1)


def escribir_wav(archivo: Path, x) -> None:
    import numpy as np
    archivo.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(archivo), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32000).astype("<i2").tobytes())


def con_guion(raiz: Path, planos: list[dict], args: list[str], reloj: Reloj):
    """La voz que narra: cada plano dura lo que se dice en él. Los que no dicen nada abren un silencio donde van."""
    import numpy as np
    from voz import conseguir, palabras
    guion = " ".join(limpio(p.get("dice")) for p in planos if p.get("dice"))
    archivo = raiz / "guion.md"
    if not archivo.is_file() or limpio(archivo.read_text(encoding="utf-8-sig")) != guion:
        archivo.write_text("\n".join(str(p["dice"]).strip() for p in planos if p.get("dice")) + "\n", encoding="utf-8")
    conseguir(raiz, args, guion, reloj)
    dichas = palabras(raiz, reloj)
    fs = fichas(planos)
    parte = poner_tiempos(fs, dichas)
    if parte < 0.6:
        sys.exit(f"✗ la voz no dice este guion (solo coincide el {parte:.0%}): pídela otra vez.")
    voz = leer_wav(raiz / "fuentes" / "voz" / "original.wav")
    fin_voz = len(voz) / SR
    hablan = [i for i, p in enumerate(planos) if p.get("dice")]
    ini = {i: next(f["t0"] for f in fs if f["plano"] == i) for i in hablan}
    corte = {i: 0.0 if n == 0 else max(0.0, ini[i] - 0.05) for n, i in enumerate(hablan)}
    trozos, t, tiempos = [], 0.0, []
    for i, p in enumerate(planos):
        if i not in corte:
            d = float(p["dura"])
            trozos.append(np.zeros((round(d * SR), 2), np.float32))
        else:
            sig = next((corte[k] for k in hablan if k > i), fin_voz)
            d = max(0.2, sig - corte[i])
            trozos.append(voz[round(corte[i] * SR): round(sig * SR)])
            for f in fs:
                if f["plano"] == i:
                    f["t0"], f["t1"] = f["t0"] - corte[i] + t, f["t1"] - corte[i] + t
        tiempos.append((t, d))
        t += d
    return tiempos, fs, np.concatenate(trozos)


def con_tomas(raiz: Path, planos: list[dict], reloj: Reloj):
    """La voz de las tomas del usuario: el sonido de cada plano, pegado en su orden, y las letras de lo que se oye."""
    import numpy as np
    from voz import palabras
    trozos, tiempos, t = [], [], 0.0
    tmp = raiz / "revision" / "_toma.wav"
    tmp.parent.mkdir(parents=True, exist_ok=True)
    for p in planos:
        d = float(p["dura"])
        n = round(d * SR)
        x = np.zeros((n, 2), np.float32)
        a = (raiz / p["ve"]).resolve() if p.get("ve") else None
        if a and a.suffix.lower() in VIDEO and p.get("suena", True):
            r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-ss", str(p.get("desde") or 0), "-t", f"{d:.3f}", "-i", str(a), "-vn", "-ac", "2", "-ar", str(SR), "-c:a", "pcm_s16le", str(tmp)], capture_output=True)
            if r.returncode == 0 and tmp.is_file():
                y = leer_wav(tmp)[:n]
                # Unos milisegundos de entrada y salida, para que el corte no chasquee.
                f = min(len(y) // 2, 240)
                if f:
                    y[:f] *= np.linspace(0, 1, f)[:, None]
                    y[-f:] *= np.linspace(1, 0, f)[:, None]
                x[: len(y)] = y
        trozos.append(x)
        tiempos.append((t, d))
        t += d
    tmp.unlink(missing_ok=True)
    voz = np.concatenate(trozos)
    escribir_wav(raiz / "fuentes" / "voz" / "original.wav", voz)
    fs = fichas(planos)
    try:
        dichas = palabras(raiz, reloj) if np.abs(voz).max() > 0.01 else []
    except (SystemExit, Exception) as e:  # noqa: BLE001
        print(f"  no pude transcribir tus tomas ({str(e)[:120]}): las letras salen de «dice», repartidas", flush=True)
        dichas = []
    if fs and dichas:
        poner_tiempos(fs, dichas)
    elif fs:
        for i, (ini, d) in enumerate(tiempos):
            suyas = [f for f in fs if f["plano"] == i]
            for k, f in enumerate(suyas):
                f["t0"], f["t1"] = ini + d * k / len(suyas), ini + d * (k + 1) / len(suyas)
    else:
        fs = [{"texto": x["w"], "t0": x["s"], "t1": x["e"], "marca": False, "plano": 0} for x in dichas]
    return tiempos, fs, voz


def sin_voz(planos: list[dict], ficha: dict, E: dict):
    """Solo música y letras: los planos duran lo de la referencia y los cortes caen en el compás."""
    suyos, bpm = ficha.get("planos") or [], (E.get("musica") or {}).get("bpm") or (ficha.get("musica") or {}).get("bpm") or 120
    golpe, t, tiempos = 30 / bpm, 0.0, []
    for i, p in enumerate(planos):
        d = float(p.get("dura") or suyos[i]["dura"])
        fin = max(t + golpe, round((t + d) / golpe) * golpe)
        tiempos.append((t, fin - t))
        t = fin
    fs = fichas(planos)
    for i, (ini, d) in enumerate(tiempos):
        suyas = [f for f in fs if f["plano"] == i]
        for k, f in enumerate(suyas):
            f["t0"], f["t1"] = ini + d * k / len(suyas), ini + d * (k + 1) / len(suyas)
    return tiempos, fs


def subtitulos(fs: list[dict], S: dict, fin: float, bordes: list[float]) -> list[dict]:
    """Grupos de pocas palabras, como en la referencia: se cortan en los signos, en las pausas y donde dicen los planos."""
    if not S or S.get("modo") == "no":
        return []
    tope = int(S.get("palabras") or 4)
    grupos, g = [], []
    for k, f in enumerate(fs):
        g.append(f)
        sig = fs[k + 1] if k + 1 < len(fs) else None
        pausa = sig and sig["t0"] - f["t1"] > 0.45
        if not sig or len(g) >= tope or pausa or re.search(r"[.!?…:]$", f["texto"]) or (len(g) >= 2 and re.search(r"[,;]$", f["texto"])):
            grupos.append(g)
            g = []
    salida = []
    for k, g in enumerate(grupos):
        sig = grupos[k + 1][0]["t0"] if k + 1 < len(grupos) else fin
        hasta = sig if sig - g[-1]["t1"] < 0.5 else g[-1]["t1"] + 0.25
        # Un plano que no dice nada no hereda el subtítulo del anterior.
        plano = g[-1]["plano"]
        if len(bordes) > 2 and (k + 1 == len(grupos) or grupos[k + 1][0]["plano"] > plano + 1):
            hasta = min(hasta, bordes[plano + 1])
        quita = S.get("signos") is False
        palabras = [{"texto": re.sub(r"[.,;:…]+$", "", f["texto"]) if quita else f["texto"], "t0": round(f["t0"], 3), "t1": round(max(f["t1"], f["t0"] + 0.06), 3), "marca": f["marca"]} for f in g]
        salida.append({"desde": round(g[0]["t0"] - 0.03, 3), "hasta": round(min(hasta, fin), 3), "palabras": palabras})
    return salida


# ── El material ──────────────────────────────────────────────────────────────────────────────────────────────────
def preparar(raiz: Path, ruta: str, p: dict, dura: float, ancho: int, alto: int) -> dict:
    """Una imagen a su tamaño, o los cuadros del tramo de un video. Lo ya preparado no se repite."""
    a = (raiz / ruta).resolve()
    velocidad = float(p.get("velocidad") or 1)
    lado = round(max(ancho, alto) * 1.15 * min(1.5, float(p.get("zoom") or 1)))
    clave = hashlib.sha1(f"{a}|{a.stat().st_size}|{a.stat().st_mtime_ns}|{p.get('desde')}|{dura:.3f}|{velocidad}|{lado}".encode()).hexdigest()[:14]
    destino = raiz / "revision" / "material"
    destino.mkdir(parents=True, exist_ok=True)
    escala = f"scale='if(gt(a,1),min({lado},iw),-2)':'if(gt(a,1),-2,min({lado},ih))'"
    if a.suffix.lower() in IMAGEN:
        # Un PNG sigue siendo PNG: puede traer transparencia.
        sale = destino / f"{clave}{'.png' if a.suffix.lower() in ('.png', '.webp') else '.jpg'}"
        if not sale.is_file():
            ffmpeg("-i", a, "-frames:v", 1, "-vf", escala, "-q:v", 2, sale)
        return {"imagen": sale.relative_to(raiz).as_posix()}
    carpeta = destino / clave
    listo = carpeta / "listo"
    if not listo.is_file():
        shutil.rmtree(carpeta, ignore_errors=True)
        carpeta.mkdir(parents=True)
        ffmpeg("-ss", p.get("desde") or 0, "-t", f"{dura * velocidad + 0.4:.3f}", "-i", a, "-vf", f"fps={FPS},{escala}", "-q:v", 3, carpeta / "c%05d.jpg")
        n = len(list(carpeta.glob("c*.jpg")))
        if not n:
            sys.exit(f"✗ {ruta} no dio ningún cuadro desde el segundo {p.get('desde') or 0}")
        listo.write_text(str(n), encoding="utf-8")
    return {"cuadros": carpeta.relative_to(raiz).as_posix(), "n": int(listo.read_text()), "velocidad": velocidad}


def color_hacia(raiz: Path, planos: list[dict], ficha: dict, E: dict) -> dict:
    """Cuánto hay que mover el color de lo tuyo para que se vea como la referencia; a medias, que no se note el filtro."""
    suyo = ficha.get("color")
    if not suyo or E["color"].get("auto") is False:
        return E["color"]
    import cv2
    import numpy as np
    from estudiar import color_de
    muestras = []
    for p in planos:
        v = p.get("ve")
        if not v:
            continue
        a = raiz / (v.get("imagen") or f"{v['cuadros']}/c{max(1, v['n'] // 2):05d}.jpg")
        x = cv2.imdecode(np.fromfile(str(a), np.uint8), cv2.IMREAD_COLOR)
        if x is not None:
            muestras.append(cv2.resize(x, (90, 160)))
    if not muestras:
        return E["color"]
    m = color_de(np.stack(muestras))
    calculado = {
        "brillo": round(entre((suyo["luz"] / max(0.05, m["luz"])) ** 0.4, 0.85, 1.18), 3),
        "contraste": round(entre((suyo["contraste"] / max(0.05, m["contraste"])) ** 0.6, 0.86, 1.3), 3),
        "saturacion": round(entre((suyo["saturacion"] / max(0.05, m["saturacion"])) ** 0.6, 0.6, 1.5), 3),
        "calor": round(entre((suyo["calor"] - m["calor"]) * 1.4, -0.3, 0.3), 3),
    }
    return {**calculado, **{k: v for k, v in E["color"].items() if v is not None}}


# ── El sonido ────────────────────────────────────────────────────────────────────────────────────────────────────
def efectos(plan: dict, voz, volumen: float):
    """Los sonidos de los cortes, los textos y las pegatinas, hechos aquí: un soplo, un golpe y un toque."""
    import numpy as np
    azar = np.random.default_rng(7)
    t = lambda d: np.arange(int(d * SR)) / SR  # noqa: E731
    ruido = azar.uniform(-1, 1, int(0.34 * SR))
    suave = np.convolve(ruido, np.ones(24) / 24, "same")
    soplo = suave * np.sin(np.pi * np.arange(len(suave)) / len(suave)) ** 2 * 1.1
    x = t(0.12)
    toque = 0.5 * np.exp(-38 * x) * np.sin(2 * np.pi * (520 + 900 * np.exp(-35 * x)) * x)
    x = t(0.3)
    golpe = 0.7 * np.exp(-15 * x) * np.sin(2 * np.pi * np.cumsum(55 + 120 * np.exp(-30 * x)) / SR)
    # El papel que se rasga: crujidos sueltos, no un soplo.
    cruje = azar.uniform(-1, 1, int(0.6 * SR)) * np.repeat(azar.random(60) ** 3, int(0.01 * SR)) * np.linspace(1, 0.2, int(0.6 * SR))
    pista = voz.copy()

    def pon(cuando: float, s, v: float) -> None:
        i = max(0, round(cuando * SR))
        n = min(len(s), len(pista) - i)
        if n > 0:
            pista[i: i + n] += (s[:n] * v * volumen)[:, None]

    for k, p in enumerate(plan["planos"]):
        if k and p.get("transicion") in ("barrido", "zoom", "destello"):
            pon(p["desde"] - 0.17, soplo, 0.6)
        if k and p.get("transicion") in ("papel", "bola"):
            pon(p["desde"] - 0.35, cruje, 0.8)
        if (p.get("mueve") or {}).get("tipo") == "golpe":
            pon(p["desde"], golpe, 0.5)
        for s in (p.get("pegatinas") or []) + [x for x in p.get("textos") or [] if x.get("entra") != "nada" and not (p.get("grupo") and not x.get("entra"))]:
            pon(p["desde"] + (s.get("desde") or 0), toque, 0.35)
    return pista


def main() -> None:
    args = sys.argv[1:]
    raiz = Path.cwd().resolve()
    pista, imagenes = opcion(args, "--pista"), opcion(args, "--imagenes")
    datos = leer(raiz, "montaje.json")
    ref = datos.get("referencia")
    carpeta = Path(ref) if ref else None
    if carpeta and not carpeta.is_absolute():
        carpeta = (raiz / carpeta).resolve()
    if not carpeta or not (carpeta / "ficha.json").is_file():
        sys.exit("✗ montaje.json lleva en «referencia» la carpeta donde estudiar.py dejó ficha.json")
    ficha = json.loads((carpeta / "ficha.json").read_text(encoding="utf-8-sig"))
    E = estilo_de(ficha, datos.get("estilo"))
    voz = datos.get("voz", "guion")
    mal, ojo = revisar(datos, ficha, E, raiz)
    parar(mal, "montaje.json")
    for x in ojo:
        print(f"  ojo: {x}")
    planos = datos["planos"]
    vertical = datos.get("formato", "vertical" if ficha.get("alto", 2) >= ficha.get("ancho", 1) else "horizontal") != "horizontal"
    ancho, alto = (1080, 1920) if vertical else (1920, 1080)
    if "--revisa" in args:
        print(f"✓ {len(planos)} planos, ~{duracion_estimada(planos, ficha, voz):.0f} s, {ancho}×{alto}; la referencia: {ficha.get('dice')}")
        if "mirada" not in ficha:
            print("  ojo: falta mirar la referencia: escribe su «mirada» en ficha.json (paso 1 de SKILL.md); sin ella, la letra es la de siempre")
        return

    reloj = Reloj(raiz)
    fotos = "--fotos" in args
    if fotos and voz == "guion" and not (raiz / "fuentes" / "voz" / "original.wav").is_file() and "--studio" not in args and "--audio" not in args:
        fs = fichas(planos)
        t, tiempos = 0.0, []
        for i, p in enumerate(planos):
            d = p.get("dura") or max(0.5, len(str(p.get("dice") or "").split()) / 160 * 60)
            suyas = [f for f in fs if f["plano"] == i]
            for k, f in enumerate(suyas):
                f["t0"], f["t1"] = t + d * k / len(suyas), t + d * (k + 1) / len(suyas)
            tiempos.append((t, d))
            t += d
        sonido = None
    elif voz == "guion":
        tiempos, fs, sonido = con_guion(raiz, planos, args, reloj)
    elif voz == "planos":
        tiempos, fs, sonido = con_tomas(raiz, planos, reloj)
    else:
        tiempos, fs = sin_voz(planos, ficha, E)
        sonido = None
    # Los cortes caen en un cuadro entero.
    bordes = [round(a * FPS) / FPS for a, _ in tiempos] + [math.ceil((tiempos[-1][0] + tiempos[-1][1]) * FPS) / FPS]
    dura = bordes[-1]

    reloj.paso("material")
    hechos, turno = [], 0
    for i, p in enumerate(planos):
        d = bordes[i + 1] - bordes[i]
        camara = p.get("mueve") or E["camara"]["tipo"]
        camara = {"tipo": camara} if isinstance(camara, str) else dict(camara)
        if camara["tipo"] in ("mixto", "acerca", "aleja") and not p.get("mueve"):
            camara["tipo"] = ("acerca" if i % 2 == 0 else "aleja") if camara["tipo"] == "mixto" else camara["tipo"]
        camara.setdefault("por_segundo", E["camara"]["por_segundo"])
        paso = p.get("transicion")
        if not paso and i:
            turno += 1
            paso = E["transicion"] if E["transicion"] != "corte" and turno % max(1, E.get("cada_transicion") or 1) == 0 else "corte"
        nuevo = {k: p[k] for k in ("marco", "foco", "zoom", "textos", "formas", "grupo", "subtitulos", "fondo", "tarjeta", "oscurece") if k in p}
        nuevo.update(desde=round(bordes[i], 4), dura=round(d, 4), mueve=camara, transicion=paso or "corte",
                     ve=preparar(raiz, p["ve"], p, d, ancho, alto) if p.get("ve") else None)
        if p.get("ve2"):
            nuevo["ve2"] = preparar(raiz, p["ve2"], {**p, "desde": p.get("desde2")}, d, ancho, alto)
        if p.get("pegatinas"):
            nuevo["pegatinas"] = [{**s, "imagen": preparar(raiz, s["ve"], {}, d, ancho, alto)["imagen"]} for s in p["pegatinas"]]
        hechos.append(nuevo)
    E["color"] = color_hacia(raiz, hechos, ficha, E)
    portada = datos.get("portada") or {}
    portada = {"texto": portada} if isinstance(portada, str) else portada
    plan = {"ancho": ancho, "alto": alto, "fps": FPS, "duracion": round(dura, 4), "estilo": E, "planos": hechos, "portada": portada,
            "subtitulos": subtitulos(fs, E.get("subtitulos"), dura, bordes)}
    guardar(raiz / "revision" / "plan.json", plan)
    render = SKILL / "scripts" / "render.mjs"

    if fotos:
        for vieja in (raiz / "revision" / "fotos").glob("*.jpg"):
            vieja.unlink()
        subprocess.run(["node", str(render), str(raiz), "--fotos", ",".join(f"{p['desde'] + p['dura'] * 0.6:.2f}" for p in hechos)], check=True)
        print("Mira revision/fotos/: un cuadro por plano.")
        return

    import time
    desde = time.time()
    con = con_imagenes(raiz, imagenes)
    mirada = ficha.get("mirada") or {}
    proceso = pedir_portada(raiz, con, (portada.get("texto") or "").replace("*", "").replace("|", " "),
                            mirada.get("portada") or "bold social media thumbnail, big readable headline, one accent colour, strong subject, clean background",
                            portada.get("que") or limpio(planos[0].get("dice")) or "the topic of the video", horizontal=not vertical)

    reloj.paso("sonido")
    import numpy as np
    import musica
    n = round(dura * SR)
    musical = E.get("musica") if isinstance(E.get("musica"), dict) else {}
    bpm = musical.get("bpm") or (ficha.get("musica") or {}).get("bpm") or 100
    suena = E.get("musica") is not False and (pista or voz == "no" or musical or (ficha.get("musica") or {}).get("seguro"))
    crudo = raiz / "fuentes" / "audio" / "crudo.wav"
    if sonido is None:
        crudo.parent.mkdir(parents=True, exist_ok=True)
        if pista:
            ffmpeg("-stream_loop", -1, "-i", Path(pista).resolve(), "-t", f"{dura:.3f}", "-ac", 2, "-ar", SR, "-af", f"afade=t=out:st={max(0, dura - 1.2):.2f}:d=1.2", "-c:a", "pcm_s16le", crudo)
        else:
            musica.sintetizar(dura, crudo, 11, bpm)
        sonido = leer_wav(crudo) * 0.8
    base = np.zeros((n, 2), np.float32)
    base[: min(n, len(sonido))] = sonido[:n]
    escribir_wav(crudo, efectos(plan, base, 0.5 if E.get("efectos") is True else float(E.get("efectos") or 0)))
    mezclado = raiz / "fuentes" / "audio" / "mezcla.wav"
    subprocess.run(["node", str(BASE / "masterizar.mjs"), str(crudo), str(mezclado)], check=True)

    reloj.paso(f"render de {dura:.1f} s")
    imagen = raiz / "revision" / "_imagen.mp4"
    subprocess.run(["node", str(render), str(raiz), "--salida", "revision/_imagen.mp4"], check=True)
    salida = raiz / "out" / "como-tu-referencia.mp4"
    salida.parent.mkdir(parents=True, exist_ok=True)
    ffmpeg("-i", imagen, "-i", mezclado, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-af", "apad", "-c:a", "aac", "-b:a", "192k", "-t", f"{dura:.4f}", "-movflags", "+faststart", salida)

    reloj.paso("portada")
    archivo = raiz / "portada.png"
    ia = esperar_portada(raiz, proceso, desde, "la de un plano del video")
    if ia:
        archivo.write_bytes(ia.read_bytes())
    else:
        subprocess.run(["node", str(render), str(raiz), "--portada", "portada.png"], check=True)
    if vertical:
        subprocess.run(["node", str(BASE / "portada.mjs"), str(salida), str(archivo)], check=True)
    if suena and voz != "no":
        reloj.paso("música bajo la voz")
        musica.poner(salida, Path(pista).resolve() if pista else None, float(musical.get("bajo") or 12), bpm)

    reloj.paso("comprobar y comparar con la referencia")
    cuadros = math.floor(dura * FPS + 0.5) + (1 if vertical else 0)
    subprocess.run(["node", str(BASE / "comprobar.mjs"), str(salida), "--duracion", f"{cuadros / FPS:.6f}", "--fps", str(FPS), "--tamano", f"{ancho}x{alto}"], check=True)
    hoja(salida, raiz / "revision" / "hoja.png", cada=max(0.5, dura / 24))
    import comparar
    comparar.comparar(carpeta, salida, raiz / "revision")
    shutil.rmtree(raiz / "revision" / "material", ignore_errors=True)
    reloj.listo(salida, [raiz / "revision" / "comparado.jpg", archivo])


if __name__ == "__main__":
    main()
