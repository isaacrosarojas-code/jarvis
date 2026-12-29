"""
El sonido de un capítulo: cada voz con su lugar (eco de caverna, de cielo), los efectos de cada plano, el ambiente que sigue
de un plano a otro y la banda sonora, que se aparta cuando alguien habla.
"""

import re
import subprocess
import wave
from pathlib import Path

import numpy as np
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

import banda
import efectos as E

SR = 48000

# La música grabada de cada `tipo` (orquesta sin voces, hecha para JARVIS con ACE-Step 1.5, licencia MIT) y el segundo en que ya está en lo suyo.
MUSICA = Path(__file__).resolve().parent.parent / "musica"
EMPIEZA = {"apertura": 19, "triste": 5, "tension": 8, "misterio": 5, "revelacion": 5, "despertar": 10, "final": 22}

# nombre en `sonidos` → (cómo se hace con esa duración, volumen). «viento2» es el mismo, más fuerte.
LARGOS = {
    "viento": (lambda d: E.viento(d), 0.34), "viento2": (lambda d: E.viento(d, 1.5), 0.5), "cascada": (lambda d: E.cascada(d), 0.2),
    "lluvia": (lambda d: E.lluvia(d), 0.5), "fuego": (lambda d: E.fuego(d), 0.5), "temblor": (lambda d: E.temblor(d), 0.75),
    "rayos": (lambda d: E.rayos(d), 0.3), "energia": (lambda d: E.energia(d), 0.3), "tela": (lambda d: E.tela(d), 0.7), "tela2": (lambda d: E.tela(d, 1.5), 0.9),
    "pasos": (lambda d: E.pasos(d), 0.55), "pasos2": (lambda d: E.pasos(d, 0.62, 1, False), 0.5), "carrera": (lambda d: E.pasos(d, 0.3), 0.6),
    "barre": (lambda d: E.barre(d), 0.55), "murmullo": (lambda d: E.murmullo(d), 0.28), "murmullo2": (lambda d: E.murmullo(d, 1, True), 0.7),
    "carga": (lambda d: E.carga(d), 0.34), "cueva": (lambda d: E.cueva(d), 0.5), "cosmos": (lambda d: E.cosmos(d), 0.4), "noche": (lambda d: E.noche(d), 0.4),
    "pajaros": (lambda d: E.pajaros(d), 0.25), "sombra": (lambda d: E.sombra(d), 0.5), "vivas": (lambda d: E.murmullo(d, 1, True), 0.8),
    "mar": (lambda d: E.mar(d), 0.4), "ciudad": (lambda d: E.ciudad(d), 0.3),
}
GOLPES = {
    "soplo": (lambda: E.soplo(), 0.45), "soplo2": (lambda: E.soplo(0.42, 420, 5200, 1.2), 0.8), "trueno": (lambda: E.trueno(), 0.8), "golpe": (lambda: E.golpe(), 0.85),
    "piedras": (lambda: E.piedras(), 0.7), "hielo": (lambda: E.hielo(), 0.5), "metal": (lambda: E.metal(), 0.5), "desenvaina": (lambda: E.desenvaina(), 0.6),
    "envaina": (lambda: E.desenvaina()[::-1] * 0.8, 0.45), "rugido": (lambda: E.rugido(), 0.75), "grito": (lambda: E.grito(), 0.55), "latido": (lambda: E.latido(), 0.85),
    "risas": (lambda: E.risas(1.7), 0.5), "cruje": (lambda: E.pasos(0.3) * 0.4, 0.4), "puerta": (lambda: E.puerta(), 0.6), "campana": (lambda: banda.gong(1, 4, 180), 0.4),
    "sube": (lambda: banda.sube(2.0), 0.4),
}


def flt(x, t, q, o=2):
    return sosfilt(butter(o, q, btype=t, fs=SR, output="sos"), x)


def a48(x):
    return resample_poly(x, 3, 2)


def leer(f, estereo=False) -> np.ndarray:
    if Path(f).suffix != ".wav":
        r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(f), "-f", "s16le", "-ac", "2", "-ar", str(SR), "-"], capture_output=True, check=True)
        x = np.frombuffer(r.stdout, "<i2").astype("f4").reshape(-1, 2) / 32768
        return x if estereo else x.mean(1)
    with wave.open(str(f)) as w:
        r, c, n = w.getframerate(), w.getnchannels(), w.getnframes()
        x = np.frombuffer(w.readframes(n), "<i2").astype("f4") / 32768
    x = x.reshape(-1, c)
    if estereo and c == 2 and r == SR:
        return x.copy()
    x = x.mean(1)
    return resample_poly(x, SR // 1000, r // 1000) if r != SR and r % 1000 == 0 else np.interp(np.arange(int(len(x) * SR / r)) * r / SR, np.arange(len(x)), x).astype("f4") if r != SR else x


def reverb(d: float, brillo: float, semilla=3) -> np.ndarray:
    g = np.random.default_rng(semilla)
    n = int(d * SR)
    t = np.arange(n) / SR
    r = np.stack([flt(g.normal(size=n), "low", brillo) * np.exp(-t * 6.9 / d) for _ in (0, 1)], 1)
    r[: int(0.012 * SR)] *= 0.2
    return r / np.sqrt((r**2).sum(0))


ECOS = {"seco": (reverb(0.45, 5200), 0.10), "patio": (reverb(0.9, 4200), 0.13), "cueva": (reverb(2.4, 3000), 0.30), "cielo": (reverb(3.0, 3600), 0.34)}


def pistas(lista, raiz, dura: float) -> np.ndarray:
    """Música grabada: [(sección, segundo en que entra)], cada una hasta que entra la que sigue, cruzadas; a 32 kHz, como `banda.compone`."""
    R = banda.SR
    y = np.zeros((int((dura + 2) * R), 2), "f4")
    for i, (m, a) in enumerate(lista):
        b = lista[i + 1][1] if i + 1 < len(lista) else dura
        x = leer(raiz / m["archivo"], True)
        x = x if x.ndim == 2 else np.stack([x, x], 1)
        x = x[int(m.get("empieza", 0) * SR) :]
        fuerte = np.abs(x).max(1) > 0.004
        x = x[: len(x) - int(fuerte[::-1].argmax())]  # sin el silencio del final, que al repetirla se oiría
        cola = 0.9
        n = int((b - a + cola) * SR)
        if len(x) < n:  # más corta que su tramo: se repite, cruzada consigo misma
            c = min(2 * SR, len(x) // 3)
            r = np.linspace(0, 1, c)[:, None]
            while len(x) < n:
                x = np.concatenate([x[:-c], x[-c:] * (1 - r) + x[:c] * r, x[c:]])
        x = x[:n] * (0.1 / max(1e-4, np.sqrt((x[:n] ** 2).mean()))) * m.get("volumen", 1.0)
        f = np.ones(len(x), "f4")
        e, s = int((0.05 if i == 0 else 0.35) * SR), int(cola * SR)
        f[:e], f[-s:] = np.linspace(0, 1, e), np.linspace(1, 0, s) ** 1.5
        x = resample_poly(x * f[:, None], 2, 3, axis=0)
        j = int(a * R)
        k = min(len(x), len(y) - j)
        y[j : j + k] += x[:k]
    return y


class Mezcla:
    def __init__(self, dura: float):
        n = int((dura + 3) * SR)
        self.voz, self.fx = np.zeros((n, 2), "f4"), np.zeros((n, 2), "f4")
        self.habla = np.zeros(n, "f4")

    def _pon(self, a, x, t, v, pan=0.0):
        i = int(t * SR)
        if i < 0:
            x, i = x[-i:], 0
        x = x[: len(a) - i]
        if x.ndim == 1:
            x = x[:, None] * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)], "f4") * 1.414
        a[i : i + len(x)] += (x * v).astype("f4")

    def dice(self, x, t, eco="patio", v=1.0, grave=0.0):
        """La voz, a un volumen parejo y con el eco de su lugar."""
        x = flt(x, "high", 70)
        if grave:  # un ser enorme: más pecho en la voz
            x = x + grave * flt(x, "band", [75, 240])
        e = np.sqrt(np.convolve(x**2, np.ones(4800) / 4800, "same"))
        x = x * (0.105 / max(1e-4, np.percentile(e[e > e.max() * 0.15], 70)))
        x = np.tanh(x * 1.15) / 1.15 * v
        ir, k = ECOS[eco]
        n = len(x) + len(ir)
        moja = np.stack([fftconvolve(x, ir[:, c])[: n - 1] for c in (0, 1)], 1)
        self._pon(self.voz, x, t, 1.0)
        self._pon(self.voz, moja, t, k * 2.2)
        i = int(t * SR)
        m = min(len(x), len(self.habla) - i)
        self.habla[i : i + m] = np.maximum(self.habla[i : i + m], np.convolve(np.abs(x[:m]), np.ones(9600) / 9600, "same"))

    def suelto(self, x, t, v=0.9):
        """Un sonido grabado (el de un clip), a un nivel parejo de un clip a otro y con las puntas suaves para que el corte no truene."""
        n = min(len(x) // 3, 2400)
        f = np.ones(len(x), "f4")
        f[:n], f[-n:] = np.linspace(0, 1, n), np.linspace(1, 0, n)
        x = x * (f[:, None] if x.ndim == 2 else f)
        e = np.sqrt(np.convolve((x if x.ndim == 1 else x.mean(1)) ** 2, np.ones(4800) / 4800, "same"))
        x = np.tanh(x * min(8.0, 0.16 / max(1e-4, np.percentile(e, 90))))
        self._pon(self.fx, x, t, v)

    def sonidos(self, lista: str, t: float, d: float, pan=0.0, v=1.0):
        for s in lista.split():
            m = re.fullmatch(r"([a-z0-9]+)(?:@(-?[\d.]+))?(?:x([\d.]+))?", s)
            if not m:
                raise SystemExit(f"No entiendo el sonido «{s}».")
            n, cuando, veces = m[1], float(m[2] or 0), float(m[3] or 1)
            if n in LARGOS and m[2] is None:
                f, k = LARGOS[n]
                self._pon(self.fx, a48(f(d + 0.5)), t - 0.2, k * veces * v, pan)
            elif n in GOLPES or n in LARGOS:
                f, k = GOLPES.get(n) or (lambda f=LARGOS[n][0]: f(max(0.6, d - cuando)), LARGOS[n][1])
                self._pon(self.fx, a48(f()), t + cuando, k * veces * v, pan)
            else:
                raise SystemExit(f"No hay un sonido «{n}». Los que hay: {', '.join(sorted({**LARGOS, **GOLPES}))}.")

    def junta(self, musica, dura: float, nivel=0.5) -> np.ndarray:
        n = int(dura * SR)
        m = np.stack([a48(musica[:, c]) for c in (0, 1)], 1)[:n].astype("f4")
        m = np.pad(m, ((0, n - len(m)), (0, 0)))
        m *= 0.11 / max(1e-4, np.sqrt((m**2).mean()))
        q = np.convolve(np.pad(np.minimum(1, self.habla[::480] / 0.035), 40, "edge"), np.hanning(41) / np.hanning(41).sum(), "same")[40:-40]
        baja = np.interp(np.arange(n), np.arange(len(q)) * 480, q).astype("f4")[:, None]
        y = self.voz[:n] + self.fx[:n] * (1 - 0.45 * baja) + m * nivel * 2 * (1 - 0.62 * baja)
        t = np.arange(n) / SR
        y *= np.minimum(1, np.maximum(0, dura - t) / 1.2)[:, None]
        return np.tanh(y * 1.1) / 1.1


def guardar(y: np.ndarray, f) -> None:
    with wave.open(str(f), "wb") as w:
        w.setnchannels(2), w.setsampwidth(2), w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
