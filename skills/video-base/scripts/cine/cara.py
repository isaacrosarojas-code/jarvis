"""
Pone la voz en la boca de un personaje: mueve los labios con LivePortrait (MIT) según las palabras que dice, con las formas
de la boca en español (a, e, o… m y b cierran), y pega solo la zona de la boca. El resto del cuadro sigue como estaba. Funciona con
cualquier cara que se vea de frente o de tres cuartos: actor, 3D o anime con facciones.
"""

import math
import re
import wave

import comun

comun.preparar()
import cv2  # noqa: E402
import numpy as np  # noqa: E402
import torch  # noqa: E402
from imagen import entre  # noqa: E402
from onnx_torch import Red  # noqa: E402

_redes: dict = {}


def red(nombre: str) -> Red:
    if nombre not in _redes:
        d = comun.disp()
        _redes[nombre] = Red(comun.MODELOS / f"{nombre}.onnx", d, torch.float16 if d == "cuda" and nombre == "warping_spade" else torch.float32)
    return _redes[nombre]


def _corre(nombre, *xs):
    return [v.float().cpu().numpy() for v in red(nombre)(*xs).values()]


_ve = None


def puntos(im: np.ndarray):
    """Los 478 puntos de la cara más grande (la 468 a 477, los iris), en píxeles, o None."""
    global _ve
    mp, p, vision = comun.mediapipe()
    if _ve is None:
        o = vision.FaceLandmarkerOptions(base_options=p.BaseOptions(model_asset_buffer=(comun.MODELOS / "face_landmarker.task").read_bytes()), num_faces=4, min_face_detection_confidence=0.3, min_face_presence_confidence=0.3)
        _ve = vision.FaceLandmarker.create_from_options(o)
    k = max(1, round(im.shape[0] / 960))
    q = cv2.resize(im, None, fx=1 / k, fy=1 / k, interpolation=cv2.INTER_AREA) if k > 1 else im
    h, w = im.shape[:2]
    r = _ve.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(q, cv2.COLOR_BGR2RGB)))
    c = [np.array([(a.x * w, a.y * h) for a in l], "f4") for l in r.face_landmarks]
    return max(c, key=lambda a: np.ptp(a[:, 1])) if c else None


OVALO = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]


def _caja(p):
    d = (p[362] + p[263]) / 2 - (p[33] + p[133]) / 2
    a = math.atan2(d[1], d[0])
    o = p[OVALO]
    c = (o.min(0) + o.max(0)) / 2
    q = (o - c) @ np.array([[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]]).T
    return np.array([c[0], c[1], max(np.ptp(q[:, 0]), np.ptp(q[:, 1])), a])


def _matriz(b, n=512, k=2.0, vy=-0.08):
    cx, cy, t, a = b
    s, cy = n / (t * k), cy + vy * t
    co, si = math.cos(a) * s, math.sin(a) * s
    return np.array([[co, si, n / 2 - co * cx - si * cy], [-si, co, n / 2 + si * cx - co * cy]], "f4")


def _grados(x):
    x = np.exp(x - x.max(1, keepdims=True))
    return float((x / x.sum(1, keepdims=True) * np.arange(66)).sum(1)[0] * 3 - 97.5)


def _giro(p, y, r):
    p, y, r = (v * math.pi / 180 for v in (p, y, r))
    c, s = math.cos, math.sin
    X = np.array([[1, 0, 0], [0, c(p), -s(p)], [0, s(p), c(p)]])
    Y = np.array([[c(y), 0, s(y)], [0, 1, 0], [-s(y), 0, c(y)]])
    Z = np.array([[c(r), -s(r), 0], [s(r), c(r), 0], [0, 0, 1]])
    return (Z @ Y @ X).T


def _lee(x) -> dict:
    p, y, r, t, e, s, k = _corre("motion_extractor", x)
    return dict(R=_giro(_grados(p), _grados(y), _grados(r)), t=t, exp=e.reshape(21, 3).copy(), s=float(s.reshape(-1)[0]), kp=k.reshape(21, 3))


def _kps(m, e):
    x = m["s"] * (m["kp"] @ m["R"] + e)
    x[:, :2] += m["t"][0, :2]
    return x[None].astype("f4")


LABIOS = [6, 12, 14, 17, 19, 20]
# cada letra: cuánto abre, cuánto estira, cuánto junta
FORMAS = {
    "a": (62, 3, 0), "e": (40, 9, 0), "i": (20, 13, -3), "o": (44, -4, 12), "u": (18, -6, 14), "m": (-14, 0, 2), "b": (-10, 0, 2), "p": (-14, 0, 2),
    "f": (2, 3, 1), "v": (-4, 1, 2), "s": (14, 7, 0), "z": (14, 7, 0), "c": (18, 4, 0), "t": (20, 4, 0), "d": (20, 4, 0), "n": (18, 4, 0), "l": (26, 4, 0),
    "r": (22, 3, 1), "ñ": (16, 2, 4), "y": (18, 2, 4), "x": (16, 5, 0), "k": (22, 3, 0), "q": (18, -3, 8), "g": (22, 2, 2), "j": (24, 2, 2), "w": (14, -6, 13),
}  # fmt: skip


def boca(pal: list, dura: float, voz=None, desfase=0.0, fps=24, fuerza=1.35) -> np.ndarray:
    """Las formas de la boca, una fila por cuadro. `pal`: [palabra, desde, hasta] en segundos del plano; `desfase`: qué segundo de `voz` es el 0."""
    n = int(math.ceil(dura * fps)) + 1
    T = [(-1.0, (0, 0, 0))]
    ult = 0.0
    tr = str.maketrans("áéíóúü", "aeiouu")
    for w, a, b in pal:
        w = w.lower().translate(tr)
        for x, y in (("ch", "y"), ("ll", "y"), ("rr", "r"), ("qu", "k")):
            w = w.replace(x, y)
        l = [c for c in w if c in FORMAS]
        if not l:
            continue
        if a - ult > 0.16:
            T += [(ult + 0.05, (0, 0, 0)), (a - 0.06, (0, 0, 0))]
        p = [1.7 if c in "aeiou" else 0.8 for c in l]
        k, t = (b - a) / sum(p), a
        for c, q in zip(l, p):
            T.append((t + q * k / 2, FORMAS[c]))
            t += q * k
        ult = b
    T += [(ult + 0.09, (0, 0, 0)), (dura + 9, (0, 0, 0))]
    T.sort(key=lambda z: z[0])
    x = np.arange(n * 4) / (fps * 4) + 0.03
    tt = np.array([q[0] for q in T])
    g = np.exp(-0.5 * (np.arange(-8, 9) / 2.6) ** 2)
    g /= g.sum()
    V = np.stack([np.convolve(np.interp(x, tt, [q[1][i] for q in T]), g, "same") for i in range(3)], 1)
    if voz:  # abre más donde la voz va más fuerte
        with wave.open(str(voz)) as f:
            r, c = f.getframerate(), f.getnchannels()
            s = np.frombuffer(f.readframes(f.getnframes()), "<i2").astype("f4")[::c] / 32768
        e = np.array([np.sqrt((s[int(max(0, (q - 0.03) * r)) : int(max(0, (q + 0.05) * r)) + 1] ** 2).mean() + 1e-9) if 0 <= q * r < len(s) else 0 for q in x + desfase])
        e = np.convolve(e, g, "same")
        e = np.clip(e / (np.percentile(e[e > 0.004], 80) if (e > 0.004).any() else 1), 0, 1.15)
        V[:, 0] = np.where(V[:, 0] > 0, V[:, 0] * (0.55 + 0.5 * e), V[:, 0])
    return V[::4][:n] * fuerza


def _pon(e, abre, estira, junta):
    e = e.copy()
    e[19, 1] += 0.001 * abre
    e[19, 2] += 0.0001 * abre
    e[17, 1] -= 0.0001 * abre
    e[20, 1:] -= 0.001 * estira
    e[14, 1] += 0.001 * (junta - estira)
    e[[3, 7], 1] -= 0.0005 * junta
    e[17, 2] -= 0.0005 * junta
    return e


def _abierta(p):
    return float(np.linalg.norm(p[13] - p[14]) / max(1, np.linalg.norm(p[78] - p[308])))


def habla(cuadro, V: np.ndarray, paso=2) -> list:
    """`cuadro(i)` da el cuadro BGR i; `V`, lo de `boca`. Devuelve los cuadros con esa boca (una de cada `paso` se calcula y las demás van en medio)."""
    n = len(V)
    idx = sorted({*range(0, n, paso), n - 1})
    C = [cuadro(i) for i in range(n)]
    P = [puntos(c) for c in C]
    hay = [i for i in range(n) if P[i] is not None]
    if len(hay) < n * 0.6:
        print("  no se ve bien la cara: este plano va sin mover la boca", flush=True)
        return C
    g = np.exp(-0.5 * (np.arange(-6, 7) / 2.2) ** 2)
    g /= g.sum()
    B = np.array([_caja(P[i]) for i in hay])
    B = np.stack([np.convolve(np.pad(np.interp(range(n), hay, B[:, k]), 6, "edge"), g, "valid") for k in range(4)], 1)
    yy, xx = np.mgrid[0:512, 0:512].astype("f4")
    hechos, base = {}, None
    for i in idx:
        M = _matriz(B[i])
        rec = cv2.warpAffine(C[i], M, (512, 512), flags=cv2.INTER_AREA if M[0, 0] < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        x = cv2.resize(rec, (256, 256), interpolation=cv2.INTER_AREA)[:, :, ::-1].transpose(2, 0, 1)[None].astype("f4") / 255
        f3 = red("appearance_feature_extractor")(x)["output"]
        m = _lee(x)
        base = m["exp"][LABIOS].copy() if base is None else base
        ks, e = _kps(m, m["exp"]), m["exp"].copy()
        e[LABIOS] = 0.35 * e[LABIOS] + 0.65 * base
        kd = _kps(m, _pon(e, *V[i]))
        q = P[i] if P[i] is not None else P[min(hay, key=lambda j: abs(j - i))]
        a = _abierta(q)
        if a > 0.03:  # la imagen trae la boca abierta: primero se cierra
            kd = kd + _corre("stitching_lip", np.concatenate([ks.reshape(1, 63), [[a, 0.0]]], 1).astype("f4"))[0].reshape(1, 21, 3) * min(1, a / 0.06)
        y = red("warping_spade")(f3, kd, ks)
        y = (next(iter(y.values()))[0].float().clamp(0, 1) * 255).byte().permute(1, 2, 0).cpu().numpy()[:, :, ::-1]
        q = np.c_[q, np.ones(len(q))] @ M.T
        c, w, al = (q[13] + q[14]) / 2, np.linalg.norm(q[61] - q[291]), np.linalg.norm(q[152] - q[1])
        r = ((xx - c[0]) / (w * 1.15)) ** 2 + ((yy - c[1] - al * 0.12) / (al * 0.80)) ** 2  # de la nariz a la barbilla
        ma = np.clip((1.25 - r) / 0.75, 0, 1)
        hechos[i] = (y.copy(), (ma * ma * (3 - 2 * ma)).astype("f4"))
    for i in range(n):
        if i in hechos:
            y, ma = hechos[i]
        else:
            a, b = max(j for j in idx if j < i), min(j for j in idx if j > i)
            y, _ = entre(hechos[a][0], hechos[b][0], (i - a) / (b - a))
            ma = (hechos[a][1] + hechos[b][1]) / 2
        M = _matriz(B[i])
        H, W = C[i].shape[:2]
        rec = cv2.warpAffine(C[i], M, (512, 512), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE)
        an = (ma > 0.05) & (ma < 0.5)
        y = np.clip(y + (rec[an].astype("f4").mean(0) - y[an].astype("f4").mean(0)), 0, 255) if an.any() else y  # el mismo color en la orilla
        Mi = cv2.invertAffineTransform(M)
        m2 = cv2.warpAffine(ma, Mi, (W, H))
        ys, xs = np.nonzero(m2.max(1))[0], np.nonzero(m2.max(0))[0]
        if not len(ys):
            continue
        s = np.s_[ys[0] : ys[-1] + 1, xs[0] : xs[-1] + 1]
        Y = cv2.warpAffine(y.astype("f4"), Mi, (W, H), flags=cv2.INTER_CUBIC)[s]
        k = m2[s][..., None]
        C[i][s] = np.clip(C[i][s].astype("f4") * (1 - k) + Y * k, 0, 255).astype("u1")
    return C
