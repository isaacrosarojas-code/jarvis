"""
Las letras de una serie: subtítulos pequeños abajo (una o dos líneas, blancos, sin karaoke), el título del capítulo y los
rótulos de la historia. Cada una se dibuja una vez y sale como una capa BGRA con su sitio.
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

LETRA = Path(__file__).resolve().parent.parent / "letra"


def fuente(cual: str, px: int, peso: int):
    f = ImageFont.truetype(str(LETRA / f"{cual}.ttf"), px)
    f.set_variation_by_axes([peso])
    return f


def ancho(f, t: str, sep: float = 0) -> float:
    return f.getlength(t) + sep * max(0, len(t) - 1)


def partir(f, texto: str, tope: float) -> list[str]:
    """En una línea si cabe; si no, en dos parecidas (la de arriba, más corta)."""
    if ancho(f, texto) <= tope:
        return [texto]
    p = texto.split()
    ops = [(" ".join(p[:i]), " ".join(p[i:])) for i in range(1, len(p))]
    ops = [o for o in ops if max(ancho(f, o[0]), ancho(f, o[1])) <= tope]
    if not ops:
        return partir_varias(f, p, tope)
    return list(min(ops, key=lambda o: abs(ancho(f, o[0]) - ancho(f, o[1])) + (8 if ancho(f, o[0]) > ancho(f, o[1]) else 0)))


def partir_varias(f, p: list[str], tope: float) -> list[str]:
    r = [p[0]]
    for w in p[1:]:
        r[-1:] = [f"{r[-1]} {w}"] if ancho(f, f"{r[-1]} {w}") <= tope else [r[-1], w]
    return r


def escribir(d, xy, t, f, color, sep=0.0):
    x, y = xy
    if not sep:
        d.text((x, y), t, font=f, fill=color)
        return
    for c in t:
        d.text((x, y), c, font=f, fill=color)
        x += f.getlength(c) + sep


def capa(W: int, H: int, renglones, sombra=0.0, brillo=None):
    """renglones: [(texto, fuente, color, y del centro, separación)]. Devuelve (BGRA, y0) recortada a lo que ocupa."""
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for t, f, color, y, sep in renglones:
        a, b = f.getmetrics()
        escribir(d, ((W - ancho(f, t, sep)) / 2, y - (a + b) / 2), t, f, color, sep)
    base = im
    if brillo:
        for r, k in ((26, 0.9), (9, 0.8)):
            g = im.split()[3].filter(ImageFilter.GaussianBlur(r)).point(lambda v, k=k: min(255, int(v * k * 1.6)))
            q = Image.new("RGBA", (W, H), (*brillo, 0))
            q.putalpha(g)
            base = Image.alpha_composite(q, base)
    if sombra:
        alfa = im.split()[3]
        borde = alfa.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.1)).point(lambda v: int(v * 0.85))
        halo = alfa.filter(ImageFilter.GaussianBlur(9)).point(lambda v: min(255, int(v * sombra * 1.5)))
        n = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for m in (halo, borde):
            q = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            q.putalpha(m)
            n = Image.alpha_composite(n, q)
        base = Image.alpha_composite(n, base)
    a = np.asarray(base)
    ys = np.nonzero(a[..., 3].max(1))[0]
    if not len(ys):
        return None
    y0, y1 = int(ys[0]), int(ys[-1]) + 1
    return a[y0:y1, :, [2, 1, 0, 3]].copy(), y0


def subtitulo(texto: str, W: int, H: int):
    """El de una serie: 2,3 % del alto en vertical, blanco, con sombra; por encima de los botones de TikTok."""
    vertical = H > W
    px = round(W * 0.0435) if vertical else round(H * 0.044)
    f = fuente("SourceSans3", px, 560)
    ls = partir(f, texto, W * (0.80 if vertical else 0.62))
    y = H * (0.775 if vertical else 0.905) - (len(ls) - 1) * px * 1.22 / 2
    return capa(W, H, [(t, f, (255, 255, 255, 255), y + i * px * 1.22, 0) for i, t in enumerate(ls)], sombra=0.75)


ORO = (255, 226, 160, 255)


def titulo(serie: str, linea: str, W: int, H: int, y=0.5):
    p = min(W, H * 0.9)
    for px in range(round(p * 0.105), 20, -2):
        f = fuente("Cinzel", px, 620)
        ls = partir(f, serie.upper(), W * 0.86)
        if len(ls) <= 3 and max(ancho(f, t, px * 0.03) for t in ls) <= W * 0.88:
            break
    g = fuente("SourceSans3", round(p * 0.040), 420)
    alto = px * 1.18
    y0 = H * y - (len(ls) - 1) * alto / 2 - px * 0.3
    r = [(t, f, ORO, y0 + i * alto, px * 0.03) for i, t in enumerate(ls)]
    r += [(t, g, (245, 240, 230, 255), y0 + len(ls) * alto + px * 0.12 + i * p * 0.052, p * 0.004) for i, t in enumerate(partir(g, linea, W * 0.8))]
    return capa(W, H, r, sombra=0.8, brillo=(255, 170, 60))


def rotulo(texto: str, W: int, H: int, y=0.24):
    """Lo que la historia escribe en el aire («Primer sello — Liberado»): dorado, sin tapar la cara."""
    arriba, _, abajo = texto.partition("—")
    px = round(min(W, H) * 0.062)
    f = fuente("Cinzel", px, 640)
    while ancho(f, arriba.strip().upper(), px * 0.06) > W * 0.86:
        px -= 2
        f = fuente("Cinzel", px, 640)
    r = [(arriba.strip().upper(), f, ORO, H * y, px * 0.06)]
    if abajo.strip():
        g = fuente("Cinzel", round(px * 0.70), 500)
        r.append((abajo.strip().upper(), g, (255, 244, 220, 255), H * y + px * 1.2, px * 0.12))
    return capa(W, H, r, sombra=0.6, brillo=(255, 150, 30))


def pegar(im: np.ndarray, c, op=1.0, dy=0) -> None:
    """Pone la capa sobre el cuadro BGR, en su sitio."""
    if c is None or op <= 0:
        return
    a, y0 = c
    y0 += int(dy)
    h = min(a.shape[0], im.shape[0] - y0)
    z = im[y0 : y0 + h]
    m = a[:h, :, 3:].astype(np.uint16) * int(op * 256) >> 8
    z[:] = ((z.astype(np.uint16) * (255 - m) + a[:h, :, :3].astype(np.uint16) * m) // 255).astype(np.uint8)
