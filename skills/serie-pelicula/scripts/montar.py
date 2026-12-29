"""
Monta el capítulo: cada plano con su cámara, su voz en la boca, sus letras pequeñas, su sonido y su música.

`capitulo.json` es el guion (ver SKILL.md). Cada plano ya hecho se guarda en `revision/planos/`, así que cambiar una letra
o un sonido no vuelve a hacer las bocas. Quien llama pasa el `motor`: `entre(a, b, t)` (el cuadro de en medio) y
`habla(cuadros, visemas)` (la boca).
"""

import gc
import hashlib
import json
import math
import subprocess
from pathlib import Path

import cv2
import numpy as np

import banda
import letras
import sonido

FPS = 24


def palabras(voz: Path) -> list:
    return json.loads(Path(f"{voz}.palabras.json").read_text("utf8"))


NEXOS = {"que", "para", "a", "de", "del", "con", "cuando", "sin", "pero", "y", "o", "por", "en", "como", "porque", "si", "aunque", "donde"}
RENGLON = 10


def _corta(w: list[str], a: int, b: int) -> list[tuple[int, int]]:
    """Parte w[a:b] en trozos de hasta RENGLON palabras, parejos, y mejor tras una coma o antes de un nexo."""
    if b - a <= RENGLON:
        return [(a, b)]
    m = (a + b) / 2
    i = min(range(a + 3, b - 2), key=lambda i: abs(i - m) - (3 if w[i - 1][-1] in ",;:" else 1.6 if w[i].lower() in NEXOS else 0) + (2 if w[i - 1].lower() in NEXOS else 0))
    return _corta(w, a, i) + _corta(w, i, b)


def frases(texto: str, pal: list) -> list[tuple[str, float, float]]:
    """El texto con su puntuación, partido en subtítulos de hasta 10 palabras, con el segundo de cada uno."""
    w = [x for x in texto.replace("—", " ").split() if x]
    idx = list(range(len(w))) if len(w) == len(pal) else [min(len(pal) - 1, round(i * len(pal) / len(w))) for i in range(len(w))]
    trozos, de = [], 0
    for i, x in enumerate(w):
        if (x[-1] in ".!?…" and i - de >= 1) or i + 1 == len(w):
            trozos += _corta(w, de, i + 1)
            de = i + 1
    r = []
    for a, b in trozos:
        t = (" ".join(w[a:b]), pal[idx[a]][1], pal[idx[b - 1]][2])
        if r and len(t[0].split()) + len(r[-1][0].split()) <= 8 and t[1] - r[-1][2] < 0.55:
            r[-1] = (f"{r[-1][0]} {t[0]}", r[-1][1], t[2])
        else:
            r.append(t)
    return r


def tiempos(cap: dict, raiz: Path) -> float:
    """Pone a cada plano su `t`, su `dura` y dónde cae su voz; devuelve lo que dura todo, sin las tarjetas del final."""
    t = 0.0
    for p in cap["planos"]:
        d = p.get("dice")
        if d and d.get("en_clip"):  # la voz viene en el clip (Gemini): el plano es un trozo de él, a su velocidad
            de = p.get("desde", 0.0)
            pal = palabras(raiz / d["voz"])
            p["_voz"] = (de, de + p["dura"])
            p["_dura"] = p["dura"]
            p["lento"], p["antes"] = 1.0, 0.0
            p["_pal"] = pal
        elif d:
            pal = palabras(raiz / d["voz"])
            a, b = max(0.0, d.get("de", 0)), min(pal[-1][2] + 0.12, d.get("a", 1e9))
            p["_voz"] = (a, b)
            p["_dura"] = max(p.get("dura") or 0, p.get("antes", 0.2) + (b - a) + p.get("despues", 0.3))
        else:
            p["_dura"] = p["dura"]
        p["_dura"] = round(p["_dura"] * FPS) / FPS
        p["_t"] = t
        t += p["_dura"]
    return t


def corre(f, desde=0, cuantos=10**9):
    """Los cuadros de un video, de uno en uno: un plano entero en 1080 pesa más de 1 GB en la memoria."""
    c = cv2.VideoCapture(str(f))
    n = 0
    while n < desde + cuantos and c.grab():
        n += 1
        if n > desde:
            yield c.retrieve()[1]


def cuadros(f, desde=0, cuantos=10**9) -> list:
    return list(corre(f, desde, cuantos))


class Escribe:
    def __init__(self, f, W, H, crf=14, preset="veryfast", extra=()):
        self.p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", *extra, "-c:v", "libx264", "-preset", preset, "-crf", str(crf), "-pix_fmt", "yuv420p", str(f)], stdin=subprocess.PIPE)

    def pon(self, im):
        self.p.stdin.write(im.tobytes())

    def fin(self):
        self.p.stdin.close()
        if self.p.wait():
            raise SystemExit("FFmpeg no pudo escribir el video.")


def velocidad(p: dict, hay: int, n: int) -> float:
    """Cuántos cuadros salen de cada cuadro del clip: lo justo para llenar el plano, sin pasar de cámara lenta suave."""
    if p.get("lento"):
        return p["lento"]
    k = (n - 1) / max(1, hay - 1 - round(p.get("desde", 0) * FPS))
    return min(max(1.0, k), 1.6 if p.get("habla") else 1.9)


def plano(p: dict, raiz: Path, motor, W: int, H: int):
    """Los cuadros del plano, ya con la boca hablando."""
    entero = p.get("reves") or p.get("vuelve") or p.get("habla")
    salta = 0 if entero else round(p.get("desde", 0) * FPS)
    crudos = cuadros(raiz / p["clip"], salta, 10**9 if entero else round(p["_dura"] * FPS / min(1, p.get("lento") or 1)) + 2)
    if p.get("reves"):  # el movimiento, al revés: quien se iba, llega
        crudos = crudos[::-1]

    class Grandes(dict):  # se agrandan los que se usan, y se sueltan los de atrás
        def __missing__(self, i):
            im = crudos[i]
            for k in [k for k in self if abs(k - i) > 3]:
                del self[k]
            self[i] = im if im.shape[:2] == (H, W) else motor.subir(im, W, H)
            return self[i]

    q, hay = Grandes(), len(crudos)
    n = round(p["_dura"] * FPS)
    k = velocidad(p, salta + hay, n)
    ini = round(p.get("desde", 0) * FPS) - salta
    cierra = p.get("vuelve")  # el clip acaba como empieza: se repite sin que se note
    memo = {}

    def cu(j):
        x = ini + j / k
        L = hay - 1
        if cierra:
            x = x % L
        elif x > L:  # no alcanza: vuelve por donde vino
            x = x % (2 * L)
            x = 2 * L - x if x > L else x
        i = min(int(x), L - 1)
        t = x - i
        if t < 0.03:
            return q[i].copy()
        if t > 0.97:
            return q[i + 1].copy()
        if i not in memo:
            memo.clear()
            memo[i] = None
        im, memo[i] = motor.entre(q[i], q[i + 1], t, memo[i])
        return im

    if not p.get("habla"):
        return (cu(j) for j in range(n))
    a, b = p["_voz"]
    voz = raiz / p["dice"]["voz"]
    pal = [(w, x - a + p.get("antes", 0.2), y - a + p.get("antes", 0.2)) for w, x, y in palabras(voz) if x < b and y > a]
    V = motor.boca(pal, n / FPS, voz, a - p.get("antes", 0.2))[:n]
    return motor.habla(cu, V)


def acercar(im, a: list, t: float, W: int, H: int):
    """Otro encuadre del mismo cuadro: [cuánto, x, y] (el centro, de 0 a 1), y un cuarto número si además se va acercando por segundo."""
    z = a[0] + (a[3] * t if len(a) > 3 else 0)
    w, h = W / z, H / z
    x, y = min(max(a[1] * W - w / 2, 0), W - w), min(max(a[2] * H - h / 2, 0), H - h)
    im = cv2.warpAffine(im, np.float32([[z, 0, -x * z], [0, z, -y * z]]), (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    return cv2.addWeighted(im, 1.25, cv2.GaussianBlur(im, (0, 0), 2), -0.25, 0) if z > 1.15 else im


def con_insertos(ims, p: dict, raiz: Path, motor, W: int, H: int):
    """
    Lo que hace que parezca cine y no una toma larga: mientras alguien habla se ve a quien escucha, una mano, el lugar. La
    voz y la boca siguen en su plano; el inserto solo tapa la imagen de `en` a `en + dura`. Van de uno en uno: un plano
    entero en la memoria pesa más de 1 GB.
    """
    tapa = {}
    for x in p.get("inserta", []):
        q = cuadros(raiz / x["clip"], round(x.get("desde", 0) * FPS), round(x["dura"] * FPS))
        tapa.update({round(x["en"] * FPS) + j: (im, x.get("acerca"), j / FPS) for j, im in enumerate(q)})
    for j, im in enumerate(ims):
        a, t = p.get("acerca"), j / FPS
        if j in tapa:
            im, a, t = tapa.pop(j)
            im = im if im.shape[:2] == (H, W) else motor.subir(im, W, H)
        yield acercar(im, a, t, W, H) if a else im


def huella(p: dict, raiz: Path) -> str:
    s = hashlib.sha1(json.dumps([p.get(k) for k in ("clip", "desde", "lento", "habla", "antes", "dice", "vuelve", *(k for k in ("reves", "acerca", "inserta") if p.get(k)))] + [p["_dura"], 3], sort_keys=True).encode())
    for f in [raiz / p["clip"]] + [raiz / x["clip"] for x in p.get("inserta", [])] + ([raiz / p["dice"]["voz"]] if p.get("habla") else []):
        s.update(f.read_bytes())
    return s.hexdigest()[:16]


def hacer_planos(cap, raiz, motor, W, H, solo=None, aviso=print):
    (raiz / "revision/planos").mkdir(parents=True, exist_ok=True)
    for i, p in enumerate(cap["planos"]):
        if solo and p["id"] not in solo:
            continue
        if not (raiz / p["clip"]).exists():
            continue
        f = raiz / f"revision/planos/{i:02d}-{p['id']}-{huella(p, raiz)}.mp4"
        p["_hecho"] = f
        if f.exists():
            continue
        import time

        t = time.time()
        e = Escribe(f.with_suffix(".tmp.mp4"), W, H)
        for im in con_insertos(plano(p, raiz, motor, W, H), p, raiz, motor, W, H):
            e.pon(im)
        e.fin()
        f.with_suffix(".tmp.mp4").replace(f)
        gc.collect()  # los cuadros del clip quedan en un ciclo y no se sueltan solos: 60 planos llenaban la memoria
        aviso(f"plano {i + 1}/{len(cap['planos'])} {p['id']} ({p['_dura']:.1f} s) en {time.time() - t:.0f} s")


def ojos_de_luz(im, puntos, k):
    """Los ojos se encienden (iris dorado con su resplandor)."""
    if puntos is None or k <= 0:
        return im
    H, W = im.shape[:2]
    capa = np.zeros((H // 2, W // 2, 3), "f4")
    for c, borde in ((468, 469), (473, 474)):
        x, y = puntos[c] / 2
        r = max(3.0, float(np.linalg.norm(puntos[borde] - puntos[c])) / 2)
        yy, xx = np.ogrid[: H // 2, : W // 2]
        d = np.sqrt((xx - x) ** 2 + (yy - y) ** 2)
        capa += (np.exp(-((d / (r * 0.95)) ** 4)) * 0.95 + np.exp(-((d / (r * 3.4)) ** 2)) * 0.42)[..., None] * np.array([40, 170, 255], "f4")
    capa = cv2.resize(capa, (W, H)) * k
    return np.clip(255 - (255 - im.astype("f4")) * (1 - np.minimum(1, capa / 255)), 0, 255).astype("u1")


def montar(cap: dict, raiz: Path, motor, salida: Path, W: int, H: int, hasta: str | None = None, borrador=False, aviso=print):
    total = tiempos(cap, raiz)
    pl = cap["planos"]
    if hasta:
        n = next(i for i, p in enumerate(pl) if p["id"] == hasta) + 1
        pl = pl[:n]
        total = pl[-1]["_t"] + pl[-1]["_dura"]
    faltan = [p["id"] for p in pl if not p.get("_hecho")]
    if faltan:
        raise SystemExit(f"Faltan planos por hacer: {', '.join(faltan)}")
    cierre = [] if hasta else cap.get("cierre", [])
    fin = total + sum(c.get("dura", 3.0) for c in cierre)

    # --- sonido
    mez = sonido.Mezcla(fin)
    for p in pl:
        if p.get("sonidos"):
            mez.sonidos(p["sonidos"], p["_t"], p["_dura"])
        if s := p.get("suena"):  # el sonido que trae el clip
            x = sonido.leer(raiz / s["de"], True)[int(p.get("desde", 0) * sonido.SR) :][: int((p["_dura"] / (p.get("lento") or 1.0) + 0.25) * sonido.SR)].copy()
            mez.suelto(x, p["_t"], s.get("volumen", 0.9))
        for x in p.get("fondo_voces", []):  # voces del gentío, lejos
            mez.dice(sonido.leer(raiz / x["voz"]), p["_t"] + x.get("en", 0.3), "patio", x.get("volumen", 0.4))
        if p.get("dice"):
            a, b = p["_voz"]
            x = sonido.leer(raiz / p["dice"]["voz"])[int(a * sonido.SR) : int((b + 0.15) * sonido.SR)].copy()
            q = cap["personajes"].get(p["dice"]["quien"], {})
            if p["dice"].get("en_clip"):
                q = {"eco": "seco"}  # ya trae su lugar
            m = min(len(x), 480)
            x[:m] *= np.linspace(0, 1, m)
            x[-m:] *= np.linspace(1, 0, m)
            mez.dice(x, p["_t"] + p.get("antes", 0.2), p["dice"].get("eco") or q.get("eco", "patio"), p["dice"].get("volumen", 1.0), q.get("grave", 0))
    for c, t in zip(cierre, np.cumsum([total] + [c.get("dura", 3.0) for c in cierre])):
        if c.get("sonidos"):
            mez.sonidos(c["sonidos"], float(t), c.get("dura", 3.0))
    ini = {p["id"]: p["_t"] for p in reversed(pl)}
    sec = [m for m in cap["musica"] if m["desde"] in ini]
    for m in sec:
        f = sonido.MUSICA / f"{m.get('tipo')}.opus"
        if not m.get("archivo") and f.is_file():
            m.update(archivo=str(f), empieza=m.get("empieza", sonido.EMPIEZA.get(m["tipo"], 0)))
    pistas = [(m, ini[m["desde"]]) for m in sec if m.get("archivo")]
    sec = [dict(tipo=m.get("tipo"), a=ini[m["desde"]], b=ini[sec[i + 1]["desde"]] if i + 1 < len(sec) else fin) for i, m in enumerate(sec)]
    # vecinas del mismo tipo, juntas; y un poco encimadas para que no se corte
    mus = sonido.pistas(pistas, raiz, fin) if pistas else banda.compone([dict(s, b=s["b"] + 0.4) for s in sec], fin)
    y = mez.junta(mus, fin, cap.get("volumen_musica", 0.5))
    wav = salida.with_suffix(".wav")
    sonido.guardar(y, wav)

    # --- imagen
    cv2.setNumThreads(0)
    yy, xx = np.mgrid[0:H, 0:W].astype("f4")
    r2 = ((xx - W / 2) / (W * 0.72)) ** 2 + ((yy - H / 2) / (H * 0.66)) ** 2
    vin = np.repeat((255 * np.clip(1.06 - 0.30 * r2, 0.62, 1)).astype("u1")[..., None], 3, 2)
    g = np.random.default_rng(1)
    granos = [cv2.resize(g.normal(0, 3.0, (H // 2 + 8, W // 2 + 8)).astype("f4"), (W + 16, H + 16)) for _ in range(5)]
    granos = [np.repeat(np.clip(x[:H, :W] + 128, 0, 255).astype("u1")[..., None], 3, 2) for x in granos]
    x = np.arange(256, dtype="f4") / 255
    curva = (255 * np.clip(x - 0.022 * np.sin(2 * np.pi * x), 0, 1)).astype("u1")
    aud = ["-i", str(wav), "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-shortest", "-maxrate", "9M", "-bufsize", "18M", "-movflags", "+faststart"]
    e = Escribe(salida, W, H, 23 if borrador else 21, "veryfast" if borrador else "medium", aud)
    j = 0

    def acaba(im):
        nonlocal j
        im = cv2.multiply(im, vin, scale=1 / 255)
        im = cv2.LUT(im, curva)
        im = cv2.addWeighted(im, 1, granos[j % 5], 1, -128)
        j += 1
        return im

    for i, p in enumerate(pl):
        subs = []
        if p.get("dice"):
            a, b = p["_voz"]
            for t, u, v in frases(p["dice"]["texto"], palabras(raiz / p["dice"]["voz"])):
                if v > a + 0.05 and u < b - 0.05:
                    subs.append((letras.subtitulo(t, W, H), u - a + p.get("antes", 0.2) - 0.06, v - a + p.get("antes", 0.2) + 0.22))
            subs = [(c, u, min(v, subs[k + 1][1]) if k + 1 < len(subs) else v) for k, (c, u, v) in enumerate(subs)]  # nunca dos a la vez
        rot = None
        if p.get("titulo"):
            rot = letras.titulo(cap["titulo"], cap["linea"], W, H, p["titulo"] if isinstance(p["titulo"], float) else 0.48)
        elif p.get("rotulo"):
            rot = letras.rotulo(p["rotulo"], W, H)
        n = round(p["_dura"] * FPS)
        otra = i + 1 < len(pl) and pl[i + 1].get("entra") == "negro"
        for f, im in enumerate(corre(p["_hecho"], 0, n)):
            t = f / FPS
            if p.get("ojos"):
                im = ojos_de_luz(im, motor.puntos(im), min(1, max(0, (t - p["_dura"] + p["ojos"]) / 0.5)) * (0.88 + 0.12 * math.sin(t * 22)))
            z = 1.0 + (p.get("empuje", 0) * t)
            dx = dy = 0.0
            if p.get("golpe") is not None and t >= p["golpe"]:
                s = math.exp(-(t - p["golpe"]) * 4.2) * W * 0.014
                dx, dy = s * math.sin(t * 61), s * math.cos(t * 47 + 1)
                z = max(z, 1.03)
            if z != 1.0 or dx or dy:
                M = np.float32([[z, 0, W / 2 * (1 - z) + dx], [0, z, H / 2 * (1 - z) + dy]])
                im = cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
            im = acaba(im)
            if p.get("entra") == "destello" and t < 0.25:
                im = cv2.addWeighted(im, 1, np.full_like(im, 255), 0.75 * (1 - t / 0.25) ** 2, 0)
            if p.get("entra") == "negro" or i == 0:
                k = min(1, t / 0.45)
                im = im if k >= 1 else cv2.convertScaleAbs(im, alpha=k)
            if (otra or (i + 1 == len(pl) and cierre)) and p["_dura"] - t < 0.4:
                im = cv2.convertScaleAbs(im, alpha=max(0, (p["_dura"] - t) / 0.4))
            if rot is not None:
                letras.pegar(im, rot, min(1, max(0, t - 0.35) / 0.5) * min(1, max(0, min(p["_dura"], 4.4) - 0.1 - t) / 0.35))
            for c, u, v in subs:
                if u <= t < v:
                    letras.pegar(im, c, min(1, (p["_dura"] - t) / 0.4) if otra or (i + 1 == len(pl) and cierre) else 1)
            e.pon(im)
    for c in cierre:
        cp = letras.titulo(c["texto"], c.get("abajo", ""), W, H, 0.48) if c.get("grande", True) else letras.rotulo(c["texto"], W, H, 0.48)
        n = round(c.get("dura", 3.0) * FPS)
        for f in range(n):
            t = f / FPS
            im = np.zeros((H, W, 3), "u1")
            letras.pegar(im, cp, min(1, t / 0.6) * min(1, (n - f) / FPS / 0.6))
            e.pon(im)
    e.fin()
    wav.unlink(missing_ok=True)
    aviso(f"{salida.name}: {fin:.1f} s, {len(pl)} planos")
    return fin
