#!/usr/bin/env python3
"""
Hace hablar a los personajes de un sketch desde UNA imagen por escena y su voz, sin gastar créditos: mueve la boca con el
sonido, parpadean, mueven la cabeza y respiran, y quien escucha también. Es la fuente de clips que nunca se acaba.

  python -B -X utf8 <base>/scripts/habla.py habla.json

habla.json, en la carpeta del video:
  {"escenas": {"esc-01": {"imagen": "cuadros/esc-01.jpg", "voz": "voz/esc-01.wav", "quien": "derecha", "tono": 0.94}}}
  - quien: quién habla si hay varias caras: "izquierda", "centro", "derecha" o su número de izquierda a derecha (1, 2…).
    Sin él, la cara más grande.
  - tono: la voz más grave (0.9) o más aguda (1.08); sirve para dar edad o separar a dos personajes con la misma voz.
Deja clips/<escena>.mp4 (24 cuadros por segundo, con su voz), que entran al montaje como los de Flow.

La imagen pide: la cara de quien habla de frente o de tres cuartos, a la vista y de más de 90 px, y la **boca cerrada**
(relajada o con media sonrisa). Con la boca ya abierta se ve raro: lo dice y hay que pedir otro cuadro.

Cómo: `caras.mjs` da 68 puntos por cara. Desde la línea entre los labios, lo de abajo baja con la voz y se apaga hacia el
cuello; el hueco se pinta con dientes y lengua. El párpado baja con la piel que tiene encima. Todo son deformaciones
suaves de la misma imagen, así que el personaje es siempre el mismo.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

try:
    import cv2
    import numpy as np
except ImportError as e:
    sys.exit(f"✗ falta {e.name} en el Python de JARVIS: Opciones → Requisitos → instalar lo que falta")

FPS = 24
SR = 16000
AQUI = Path(__file__).resolve().parent
sys.stdout.reconfigure(encoding="utf-8")


def rampa(x, desde, hasta):
    """De 0 a 1 entre `desde` y `hasta`, con entrada y salida suaves."""
    t = np.clip((x - desde) / (hasta - desde), 0, 1)
    return t * t * (3 - 2 * t)


# ── la voz: cuánto se abre la boca y con qué forma ──────────────────────────────────────────────────────────────────────
def leer_voz(ruta: Path) -> np.ndarray:
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(ruta), "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"], capture_output=True)
    if r.returncode or len(r.stdout) < 2000:
        raise RuntimeError(f"no pude leer la voz {ruta}")
    return np.frombuffer(r.stdout, np.int16).astype(np.float32) / 32768


def boca_de(pcm: np.ndarray, n: int) -> tuple[np.ndarray, np.ndarray]:
    """Por cuadro: `abre` (0 a 1, del volumen de la voz) y `redonda` (de -1, «i», a 1, «o»; del brillo del sonido)."""
    vent = 800
    frec, han = np.fft.rfftfreq(vent, 1 / SR), np.hanning(vent)
    de_voz, agudo, grave = (frec > 200) & (frec < 3800), (frec > 1600) & (frec < 3400), (frec > 250) & (frec < 1000)
    db, brillo = np.zeros(n), np.zeros(n)
    larga = np.pad(pcm, (vent // 2, vent + int(n / FPS * SR)))
    for i in range(n):
        c = int((i + 0.5) * SR / FPS)
        e = np.abs(np.fft.rfft(larga[c:c + vent] * han)) ** 2
        db[i] = 10 * np.log10(e[de_voz].sum() + 1e-9)
        brillo[i] = np.log((e[agudo].sum() + 1e-9) / (e[grave].sum() + 1e-9))
    abre = np.clip((db - (np.percentile(db, 96) - 24)) / 22, 0, 1) ** 1.15
    habla = abre > 0.15
    redonda = np.clip((np.median(brillo[habla]) - brillo) / 3.5, -1, 1) * abre if habla.any() else abre * 0
    y, v = np.zeros(n), 0.0
    for i, o in enumerate(abre):  # abre rápido y cierra un poco más lento, como una mandíbula
        v += (o - v) * (0.75 if o > v else 0.5)
        y[i] = v
    return y, np.convolve(redonda, [0.25, 0.5, 0.25], "same")


# ── una cara ────────────────────────────────────────────────────────────────────────────────────────────────────────────
class Cara:
    def __init__(self, imagen: np.ndarray, puntos: list, azar: np.random.Generator):
        P = self.P = np.array(puntos, np.float32)
        izq, der, menton = P[48], P[54], P[8]
        W = self.W = float(np.linalg.norm(der - izq))
        ex = (der - izq) / W
        ey = np.array([-ex[1], ex[0]])
        C = (izq + der) / 2
        if (menton - C) @ ey < 0:
            ey = -ey
        self.ancho = float(np.linalg.norm(P[16] - P[0]))
        H = self.H = float((menton - C) @ ey)
        self.C, self.ex, self.ey, self.azar = C, ex, ey, azar
        self.cuello, self.centro = menton + ey * H * 0.5, P[:27].mean(0)
        # La línea entre los labios, como curva: una sonrisa sigue siendo sonrisa al abrirse.
        labio = P[[48, 60, 61, 62, 63, 64, 54, 65, 66, 67]] - C
        curva = np.polyfit(labio @ ex / (W / 2), labio @ ey, 2)
        self.abierta = float(((P[65:68][::-1] - P[61:64]) @ ey).mean()) / W
        r = int(self.ancho * 0.95)
        cx, cy = (P[27] * 0.4 + C * 0.6).astype(int)
        self.x0, self.y0 = max(0, cx - r), max(0, cy - r)
        self.x1, self.y1 = min(imagen.shape[1], cx + r), min(imagen.shape[0], cy + r)
        gy, gx = np.mgrid[self.y0:self.y1, self.x0:self.x1].astype(np.float32)
        self.u = ((gx - C[0]) * ex[0] + (gy - C[1]) * ex[1]) / (W / 2)
        v = (gx - C[0]) * ey[0] + (gy - C[1]) * ey[1]
        self.linea = np.polyval(curva, np.clip(self.u, -1.15, 1.15)).astype(np.float32)
        self.t = v - self.linea
        u = np.abs(self.u)
        self.hueco = (np.clip(1 - np.clip(u / 0.9, 0, 1) ** 2, 0, 1) ** 0.95).astype(np.float32)
        self.quijada = np.exp(-((u / 1.55) ** 4)).astype(np.float32)
        nariz = P[30].astype(int)
        piel = cv2.mean(imagen[max(0, nariz[1] - 8):nariz[1] + 8, max(0, nariz[0] - 8):nariz[0] + 8])[:3]
        self.luz = float(np.clip(max(piel) / 215, 0.45, 1.05))
        self.ojos = []
        for a in (36, 42):
            q = P[a:a + 6]
            w = np.linalg.norm(q[3] - q[0])
            ox = (q[3] - q[0]) / w
            oy = np.array([-ox[1], ox[0]])
            oc = q.mean(0)
            ou = ((gx - oc[0]) * ox[0] + (gy - oc[1]) * ox[1]) / (w / 2)
            ov = (gx - oc[0]) * oy[0] + (gy - oc[1]) * oy[1]
            alto = max(float(((q[4] + q[5]) / 2 - (q[1] + q[2]) / 2) @ oy), w * 0.3) * 1.12
            # Cuánto baja cada punto con el ojo cerrado: la piel de encima cubre el ojo, y arriba, en la ceja, nada.
            baja = alto * np.clip(1 - (np.abs(ou) / 1.25) ** 2.4, 0, 1) * rampa(ov, -alto * 2.1, -alto * 0.35) * (1 - rampa(ov, alto * 0.42, alto * 0.62))
            self.ojos.append(baja.astype(np.float32))
        borde = np.minimum(np.minimum(gx - self.x0, self.x1 - 1 - gx), np.minimum(gy - self.y0, self.y1 - 1 - gy))
        self.funde = np.clip(borde / (r * 0.12), 0, 1)[..., None].astype(np.float32)

    def actuar(self, n: int, abre: np.ndarray, redonda: np.ndarray, habla: bool):
        """Lo que hace en cada cuadro. Quien habla acompaña su voz con la cabeza; quien escucha asiente un poco."""
        t, az = np.arange(n) / FPS, self.azar
        lento = np.convolve(abre, np.hanning(19) / np.hanning(19).sum(), "same")[:n]
        pulso = lento - lento.mean()

        def vaiven(f, k):
            return sum(np.sin(2 * np.pi * (f * m * t + az.random())) / m**0.8 for m in (1, 1.7, 2.9)) * k

        k = self.ancho / 210
        self.abre, self.redonda = (abre, redonda) if habla else (abre * 0, abre * 0)
        self.giro = np.deg2rad(vaiven(0.16, 0.9) + pulso * (3.2 if habla else 1.2))
        self.sube = (vaiven(0.21, 1.6) - pulso * (12 if habla else -5)) * k
        self.lado = vaiven(0.13, 2.6) * k
        self.cierra = np.zeros(n)
        s = az.uniform(0.6, 1.8)
        while s * FPS < n - 5:
            for j, c in enumerate((0.45, 1, 1, 0.6, 0.2)):
                self.cierra[min(n - 1, int(s * FPS) + j)] = c
            s += az.uniform(1.8, 4.2)

    def pintar(self, lienzo: np.ndarray, imagen: np.ndarray, i: int):
        abre, redonda, cierra = float(self.abre[i]), float(self.redonda[i]), float(self.cierra[i])
        if abre < 0.02 and cierra < 0.02:
            return
        W, H, u, t = self.W, self.H, self.u, self.t
        A = abre * 0.5 * W * (1 - 0.15 * max(redonda, 0))
        baja, sube = A * self.hueco, 0.14 * A * self.hueco
        cerca = np.exp(-((np.abs(u) / 1.7) ** 4) - (t / (0.75 * H)) ** 2)
        ux = u * (1 + 0.24 * redonda * cerca)
        ts = t.copy()
        for _ in range(4):  # de dónde viene cada punto de abajo: se busca por aproximación
            q = np.maximum(ts, 0)
            ts = t - A * (self.hueco + (self.quijada - self.hueco) * rampa(q, 0, 0.55 * H)) * (1 - rampa(q, H * 1.02, H * 1.9))
        ts = np.where(t < -sube, t + sube * np.exp(-((t / (0.35 * H)) ** 2)), np.maximum(ts, 0))
        largo = ts + self.linea
        mx = self.C[0] + ux * (W / 2) * self.ex[0] + largo * self.ey[0]
        my = self.C[1] + ux * (W / 2) * self.ex[1] + largo * self.ey[1]
        for ojo in self.ojos:
            my = my - cierra * ojo
        s = cv2.remap(imagen, mx.astype(np.float32), my.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT).astype(np.float32)
        if A > 1.2:
            gap = baja + sube + 1e-3
            hondo = np.clip((t + sube) / gap, 0, 1)
            dentro = np.clip(np.minimum(t + sube, baja - t) / 1.6 + 0.5, 0, 1) * (self.hueco > 0.02) * np.clip(gap / 3, 0, 1)
            color = np.array((18, 14, 58), np.float32) * (0.75 + 0.5 * hondo)[..., None]
            diente = np.clip((min(0.13 * W, 0.41 * A) * (1 - 0.35 * u**2) - (t + sube)) / 1.8 + 0.5, 0, 1) * (1 - rampa(np.abs(u), 0.5, 0.74))
            blanco = np.array((205, 224, 238), np.float32) * (0.72 + 0.24 * (1 - np.clip(u, -1, 1) ** 2))[..., None]
            color = color * (1 - diente[..., None]) + blanco * diente[..., None]
            lengua = np.clip(1 - ((u / 0.62) ** 2 + ((t - baja * 1.06) / (gap * 0.42)) ** 2), 0, 1) ** 0.5 * np.clip((A / W - 0.16) * 9, 0, 1)
            color = color * (1 - lengua[..., None]) + np.array((84, 80, 205), np.float32) * lengua[..., None]
            s = s * (1 - dentro[..., None]) + color * self.luz * dentro[..., None]
        zona = lienzo[self.y0:self.y1, self.x0:self.x1]
        zona[:] = np.clip(s * self.funde + zona * (1 - self.funde), 0, 255).astype(np.uint8)


# ── una escena ──────────────────────────────────────────────────────────────────────────────────────────────────────────
def elegir(caras: list, quien) -> tuple[int, list[int]]:
    """El índice de quien habla y los de quienes escuchan, en la lista de caras de izquierda a derecha."""
    grande = max(c["caja"][2] for c in caras)
    # Las dudosas y las muy chicas no son personajes (una taza, un cuadro en la pared), salvo que sea la única.
    validas = [i for i, c in enumerate(caras) if c["seguro"] >= 0.5 and c["caja"][2] >= grande * 0.35]
    validas = validas or [max(range(len(caras)), key=lambda i: caras[i]["seguro"])]
    if quien in (None, ""):
        h = max(validas, key=lambda i: caras[i]["caja"][2])
    elif str(quien) in ("izquierda", "derecha", "centro"):
        h = validas[{"izquierda": 0, "derecha": -1, "centro": len(validas) // 2}[str(quien)]]
    else:
        if not str(quien).isdigit() or not 1 <= int(quien) <= len(validas):
            raise ValueError(f"«quien»: {quien}, y en la imagen hay {len(validas)} caras")
        h = validas[int(quien) - 1]
    return h, [i for i in validas if i != h]


def animar(imagen: np.ndarray, caras: list, voz: Path, salida: Path, quien=None, tono: float = 1.0, semilla: int = 1) -> list[str]:
    """Escribe el clip. Devuelve los avisos."""
    avisos = []
    caras = sorted(caras, key=lambda c: c["caja"][0])
    habla, oyen = elegir(caras, quien)
    pcm = leer_voz(voz)
    if tono != 1:  # la misma voz más lenta y grave, o más rápida y aguda, como la deja `asetrate` abajo
        pcm = np.interp(np.arange(0, len(pcm), tono), np.arange(len(pcm)), pcm).astype(np.float32)
    n = int(np.ceil(len(pcm) / SR * FPS)) + 8  # un respiro al final: el montaje corta donde acaba la voz
    abre, redonda = boca_de(pcm, n)
    azar = np.random.default_rng(semilla)
    gente = [Cara(imagen, caras[i]["puntos"], azar) for i in [habla, *oyen]]
    for i, g in enumerate(gente):
        g.actuar(n, abre, redonda, i == 0)
    if gente[0].abierta > 0.14:
        avisos.append("quien habla ya tiene la boca abierta en la imagen: pide el cuadro con la boca cerrada")
    if gente[0].ancho < 90 * imagen.shape[1] / 1080:
        avisos.append("la cara de quien habla se ve muy chica: acerca el plano")
    alto, ancho = imagen.shape[:2]
    # Los movimientos de cabeza, cuerpo y cámara son suaves: se calculan a un cuarto y se agrandan.
    oy, ox = np.mgrid[0:alto:4, 0:ancho:4].astype(np.float32)
    foco = gente[0].centro
    px, py = foco[0] * 0.35 + ancho * 0.325, foco[1] * 0.5 + alto * 0.25
    salida.parent.mkdir(parents=True, exist_ok=True)
    grave = f"asetrate={int(48000 * tono)},aresample=48000," if tono != 1 else ""
    orden = ["ffmpeg", "-hide_banner", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{ancho}x{alto}", "-r", str(FPS), "-i", "-", "-i", str(voz),
             "-map", "0:v", "-map", "1:a", "-af", f"aresample=48000,{grave}apad", "-t", f"{n / FPS:.3f}", "-c:v", "libx264", "-preset", "veryfast", "-crf", "17",
             "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ac", "2", "-movflags", "+faststart", str(salida)]
    with tempfile.TemporaryFile() as fallo:
        proc = subprocess.Popen(orden, stdin=subprocess.PIPE, stderr=fallo)
        try:
            for i in range(n):
                lienzo = imagen.copy()
                for g in gente:
                    g.pintar(lienzo, imagen, i)
                z = 1.015 + 0.045 * i / n
                X, Y = px + (ox - px) / z, py + (oy - py) / z
                MX, MY = X.copy(), Y.copy()
                for g in gente:
                    a, rad = g.ancho, g.ancho * 1.35
                    m = np.exp(-((((X - g.centro[0]) / rad) ** 2 + ((Y - g.centro[1] + a * 0.12) / (rad * 1.12)) ** 2) ** 2))
                    dx, dy = X - g.cuello[0], Y - g.cuello[1]
                    cuerpo = np.exp(-((dx / (a * 1.9)) ** 4)) * rampa(dy, -g.H, a) * (1 - rampa(dy, a * 2.5, a * 4.5))
                    aire = 0.014 * a * np.sin(2 * np.pi * 0.27 * i / FPS + g.P[0, 0])
                    MX -= m * (-dy * g.giro[i] + g.lado[i]) + cuerpo * g.lado[i] * 0.45
                    MY -= m * (dx * g.giro[i] + g.sube[i]) + cuerpo * (aire + g.sube[i] * 0.3)
                mapa = [cv2.resize(q.astype(np.float32), (ancho, alto), interpolation=cv2.INTER_LINEAR) for q in (MX, MY)]
                proc.stdin.write(cv2.remap(lienzo, *mapa, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT).tobytes())
            proc.stdin.close()
        except (BrokenPipeError, OSError):
            pass
        if proc.wait():
            fallo.seek(0)
            raise RuntimeError(f"ffmpeg falló: {fallo.read().decode(errors='replace')[-600:]}")
    return avisos


def abrir_imagen(p: Path) -> np.ndarray:
    im = cv2.imdecode(np.fromfile(str(p), np.uint8), cv2.IMREAD_COLOR)  # `imread` no abre rutas con acentos en Windows
    if im is None:
        raise RuntimeError(f"no pude abrir {p}")
    return im


def caras_de(imagenes: list[Path], carpeta: Path) -> dict:
    """Las caras de cada imagen (`caras.mjs`), guardadas junto al video: solo se buscan las de imágenes nuevas o cambiadas."""
    guarda = carpeta / "caras.json"
    sabe = json.loads(guarda.read_text(encoding="utf-8")) if guarda.is_file() else {}

    def clave(p: Path) -> str:
        return f"{p.name}:{p.stat().st_size}:{int(p.stat().st_mtime)}"

    faltan = sorted({p for p in imagenes if clave(p) not in sabe})
    if faltan:
        try:
            r = subprocess.run(["node", str(AQUI / "caras.mjs"), *map(str, faltan)], capture_output=True, text=True, encoding="utf-8", timeout=60 + 60 * len(faltan))
        except subprocess.TimeoutExpired:
            sys.exit("✗ buscar las caras tardó demasiado: vuelve a correrlo")
        if r.returncode:
            sys.exit(f"✗ no pude buscar las caras:\n{r.stderr[-800:]}")
        halladas = json.loads(r.stdout.strip().splitlines()[-1])
        sabe.update({clave(p): halladas[str(p)] for p in faltan})
        guarda.write_text(json.dumps(sabe), encoding="utf-8")
    return {p: sabe[clave(p)]["caras"] for p in imagenes}


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    ruta = Path(sys.argv[1]).resolve()
    carpeta = ruta.parent
    escenas = json.loads(ruta.read_text(encoding="utf-8")).get("escenas") or {}
    if not escenas:
        sys.exit("✗ habla.json no trae «escenas»")
    faltan = [str(p) for e in escenas.values() for p in (carpeta / e["imagen"], carpeta / e["voz"]) if not p.is_file()]
    if faltan:
        sys.exit("✗ no existen: " + ", ".join(faltan))
    halladas = caras_de([carpeta / e["imagen"] for e in escenas.values()], carpeta)
    mal = 0
    for k, (nombre, e) in enumerate(escenas.items()):
        original = carpeta / e["imagen"]
        try:
            if not halladas[original]:
                raise ValueError(f"no veo ninguna cara en {e['imagen']}. Pide el cuadro con la cara de quien habla de frente o de tres cuartos y más cerca")
            im = abrir_imagen(original)
            f = min(1.0, 1080 / min(im.shape[:2]))  # más grande que el video no se ve mejor y tarda más
            if f < 1:
                im = cv2.resize(im, None, fx=f, fy=f, interpolation=cv2.INTER_AREA)
            im = np.ascontiguousarray(im[: im.shape[0] // 2 * 2, : im.shape[1] // 2 * 2])
            caras = [{**c, "caja": [v * f for v in c["caja"]], "puntos": [[x * f, y * f] for x, y in c["puntos"]]} for c in halladas[original]]
            avisos = animar(im, caras, carpeta / e["voz"], carpeta / "clips" / f"{nombre}.mp4", e.get("quien"), float(e.get("tono", 1)), k + 1)
        except (ValueError, RuntimeError) as x:
            print(f"✗ {nombre}: {x}", flush=True)
            mal += 1
            continue
        print(f"✓ clips/{nombre}.mp4" + "".join(f"\n  ! {a}" for a in avisos), flush=True)
    sys.exit(1 if mal else 0)


if __name__ == "__main__":
    main()
