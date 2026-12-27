"""
Estudia un video de referencia y deja su ficha de edición: lo que se puede medir (cada cuánto corta, cómo se mueve la
cámara, sus colores, dónde van las letras, la voz, el compás de la música) y las imágenes para mirar lo que no se mide.

    python -B -X utf8 estudiar.py <video o enlace> <carpeta> [--nombre "Mi reel"]

Deja en <carpeta>:
  video.mp4            la referencia (una copia, o la que baja de TikTok, Instagram, YouTube…)
  ficha.json           las medidas (abajo, `ficha`)
  hoja.jpg             un cuadro por plano, con su segundo y lo que dura: la estructura de un vistazo
  gancho.jpg           los 3 primeros segundos, ocho cuadros por segundo: cómo entra la primera frase
  letra.jpg            los subtítulos de cerca, en cuadros seguidos: su letra, su color y cómo aparecen
  portada.jpg          el primer cuadro

La referencia es material de otro: se mide cómo está editada y se hace uno nuevo con lo del usuario. Sus imágenes, su
voz, su música y su marca no entran en el video nuevo.
"""

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import os

BASE = Path(os.environ["JARVIS_SKILLS"]) / "video-base" / "scripts" if os.environ.get("JARVIS_SKILLS") else Path(__file__).resolve().parents[2] / "video-base" / "scripts"
sys.path.insert(0, str(BASE))

import cv2  # noqa: E402
import numpy as np  # noqa: E402

import prioridad  # noqa: E402,F401  (prioridad baja: la computadora sigue respondiendo)

TOPE = 180  # segundos que se miden: con tres minutos se sabe cómo edita
FPS = 15  # de sobra para ver un corte
ANCHO = 160


def decir(texto: str) -> None:
    sys.stdout.write(texto + "\n")
    sys.stdout.flush()


def ffmpeg(*args) -> None:
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *map(str, args)], check=True)


def probar(video: Path) -> dict:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height,avg_frame_rate:stream_side_data=rotation:format=duration",
                        "-of", "json", str(video)], capture_output=True, text=True)
    d = json.loads(r.stdout or "{}")
    v = next((s for s in d.get("streams", []) if s.get("codec_type") == "video"), None)
    if not v:
        sys.exit("✗ ese archivo no tiene imagen: sube un video (mp4, mov, webm)")
    a, b = (v.get("avg_frame_rate") or "30/1").split("/")
    ancho, alto = v["width"], v["height"]
    if any(abs(int(x.get("rotation") or 0)) in (90, 270) for x in v.get("side_data_list") or []):
        ancho, alto = alto, ancho
    return {"ancho": ancho, "alto": alto, "fps": round(float(a) / float(b or 1), 2) if float(b or 1) else 30,
            "duracion": round(float(d.get("format", {}).get("duration") or 0), 2),
            "sonido": any(s.get("codec_type") == "audio" for s in d.get("streams", []))}


def cuadros(video: Path) -> tuple[np.ndarray, np.ndarray]:
    """
    De una sola pasada, `(n, alto, ANCHO, 3)` a FPS por segundo para los cortes, y unos noventa más grandes (270 px) para
    las letras. Se lee por la tubería, cuadro a cuadro: tres minutos enteros en memoria pasan de un giga.
    """
    m = probar(video)
    ancho, dura = 270, min(m["duracion"], TOPE)
    alto = max(2, round(m["alto"] * ancho / m["ancho"] / 2) * 2)
    bajo = max(2, round(alto * ANCHO / ancho))
    cada = max(1, round(dura * FPS / 90))
    p = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-t", str(TOPE), "-i", str(video), "-an", "-vf", f"fps={FPS},scale={ancho}:{alto}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
    chicos, grandes, pesa = [], [], ancho * alto * 3
    while len(x := p.stdout.read(pesa)) == pesa:
        x = np.frombuffer(x, np.uint8).reshape(alto, ancho, 3)
        if len(chicos) % cada == 0:
            grandes.append(x)
        chicos.append(cv2.resize(x, (ANCHO, bajo), interpolation=cv2.INTER_AREA))
    p.wait()
    if not chicos:
        sys.exit("✗ no se pudo leer la imagen de ese video")
    return np.stack(chicos), np.stack(grandes)


def tomar(video: Path, tiempos: list[float]) -> dict[float, np.ndarray]:
    """El cuadro de cada segundo pedido, a tamaño entero, de una sola pasada: saltar a cada uno tardaba un minuto."""
    c, faltan, salida, ultimo = cv2.VideoCapture(str(video)), sorted(set(tiempos)), {}, None
    fps = c.get(cv2.CAP_PROP_FPS) or 30
    i = 0
    while faltan and c.grab():
        if (i + 0.5) / fps >= faltan[0]:
            ok, x = c.retrieve()
            if ok:
                ultimo = x
                while faltan and (i + 0.5) / fps >= faltan[0]:
                    salida[faltan.pop(0)] = x
        i += 1
    c.release()
    # Los que pasan del final: el último que se vio.
    for t in faltan:
        if ultimo is not None:
            salida[t] = ultimo
    return salida


def cortes_de(f: np.ndarray, fps: float) -> list[float]:
    """
    Los cortes: donde un cuadro cambia mucho más que sus vecinos y además cambia de colores. Un destello o un golpe de zoom
    también salta, pero vuelve a parecerse a lo de antes: por eso se compara con dos cuadros atrás y dos adelante.
    """
    if len(f) < 3:
        return []
    lab = np.stack([cv2.cvtColor(cv2.GaussianBlur(x, (5, 5), 0), cv2.COLOR_BGR2LAB) for x in f]).astype(np.int16)
    d = np.abs(lab[1:] - lab[:-1]).mean(axis=(1, 2, 3))
    hist = [cv2.normalize(cv2.calcHist([x], [0, 1, 2], None, [8, 8, 8], [0, 256] * 3), None).flatten() for x in f]
    salidas = []
    for i in range(len(d)):
        vecinos = np.concatenate([d[max(0, i - 6): i], d[i + 1: i + 7]])
        calma = np.median(vecinos) if len(vecinos) else 0
        color = 1 - cv2.compareHist(hist[i], hist[i + 1], cv2.HISTCMP_CORREL)
        antes, luego = max(0, i - 1), min(len(f) - 1, i + 2)
        lejos = np.abs(lab[luego] - lab[antes]).mean()
        fuerte = d[i] > max(9, calma * 3.2) and lejos > 8 and (color > 0.12 or d[i] > 22)
        if fuerte and (not salidas or (i + 1) / fps - salidas[-1] > 0.18):
            salidas.append((i + 1) / fps)
    return [round(t, 2) for t in salidas]


def parciales(f: np.ndarray, fps: float, cortes: list[float]) -> list[float]:
    """
    Donde cambia de golpe solo una parte del cuadro (la pantalla de una videollamada, una foto que entra sobre un fondo
    fijo): también es ritmo, aunque no sea un corte. En una rejilla de 6×4, con al menos una quinta parte que salta.
    """
    alto, ancho = f.shape[1] // 6 * 6, f.shape[2] // 4 * 4
    g = f[:, :alto, :ancho].astype(np.int16).mean(axis=3)
    d = np.abs(np.diff(g, axis=0)).reshape(len(g) - 1, 6, alto // 6, 4, ancho // 4).mean(axis=(2, 4))
    salidas: list[float] = []
    for i in range(len(d)):
        calma = np.median(np.concatenate([d[max(0, i - 6): i], d[i + 1: i + 7]]), axis=0) if len(d) > 2 else 0
        t = (i + 1) / fps
        if (d[i] > np.maximum(14, calma * 4)).mean() >= 0.2 and all(abs(t - c) > 0.35 for c in [*cortes, *salidas]):
            salidas.append(t)
    return [round(t, 2) for t in salidas]


def movimiento(a: np.ndarray, b: np.ndarray, dura: float) -> dict:
    """Cómo se movió la cámara (o el zoom del editor) del principio al final de un plano."""
    ga, gb = cv2.cvtColor(a, cv2.COLOR_BGR2GRAY), cv2.cvtColor(b, cv2.COLOR_BGR2GRAY)
    orb = cv2.ORB_create(500, fastThreshold=8)
    ka, da = orb.detectAndCompute(ga, None)
    kb, db = orb.detectAndCompute(gb, None)
    if da is None or db is None or len(ka) < 12 or len(kb) < 12:
        return {"tipo": "otro"}
    pares = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(da, db)
    if len(pares) < 10:
        return {"tipo": "otro"}
    pa = np.float32([ka[p.queryIdx].pt for p in pares])
    pb = np.float32([kb[p.trainIdx].pt for p in pares])
    m, dentro = cv2.estimateAffinePartial2D(pa, pb, method=cv2.RANSAC, ransacReprojThreshold=2.5)
    if m is None or dentro.sum() < max(8, len(pares) * 0.25):
        return {"tipo": "otro"}
    escala = float(np.hypot(m[0, 0], m[1, 0]))
    alto, ancho = ga.shape
    centro = m @ np.array([ancho / 2, alto / 2, 1])
    dx, dy = (centro[0] - ancho / 2) / ancho, (centro[1] - alto / 2) / alto
    por_s = (escala - 1) / max(dura, 0.2)
    if abs(por_s) > 0.012 and abs(escala - 1) > 0.012:
        return {"tipo": "acerca" if por_s > 0 else "aleja", "por_segundo": round(abs(por_s), 3)}
    if max(abs(dx), abs(dy)) > 0.03:
        return {"tipo": "pasea", "por_segundo": round(float(max(abs(dx), abs(dy)) / max(dura, 0.2)), 3), "hacia": ("izquierda" if dx < 0 else "derecha") if abs(dx) > abs(dy) else ("arriba" if dy < 0 else "abajo")}
    return {"tipo": "quieto"}


def color_de(f: np.ndarray) -> dict:
    muestra = f[:: max(1, len(f) // 60)]
    lab = np.concatenate([cv2.cvtColor(x, cv2.COLOR_BGR2LAB).reshape(-1, 3) for x in muestra]).astype(np.float32)
    hsv = np.concatenate([cv2.cvtColor(x, cv2.COLOR_BGR2HSV).reshape(-1, 3) for x in muestra]).astype(np.float32)
    luz, calor = lab[:, 0] / 255, (lab[:, 2] - 128) / 128
    pocos = np.concatenate([x.reshape(-1, 3) for x in muestra])[:: 37].astype(np.float32)
    _, etiqueta, centros = cv2.kmeans(pocos, 5, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 1.0), 2, cv2.KMEANS_PP_CENTERS)
    orden = np.argsort(-np.bincount(etiqueta.flatten(), minlength=5))
    return {"luz": round(float(luz.mean()), 3), "contraste": round(float(luz.std()), 3), "negros": round(float(np.percentile(luz, 2)), 3),
            "blancos": round(float(np.percentile(luz, 98)), 3), "saturacion": round(float(hsv[:, 1].mean() / 255), 3), "calor": round(float(calor.mean()), 3),
            "paleta": ["#%02x%02x%02x" % tuple(int(c) for c in centros[i][::-1]) for i in orden]}


def letras(f: np.ndarray) -> dict | None:
    """
    Dónde van los subtítulos. Se buscan trazos claros y finos, juntos y en renglón, y vale la franja que casi siempre los
    tiene y además los cambia: un subtítulo pasa de una frase a otra; un botón o un logo se quedan igual. Es una pista: la
    letra se mira en `letra.jpg`.
    """
    if len(f) < 4:
        return None
    alto, ancho = f.shape[1:3]
    pila = np.zeros((len(f), alto, ancho), np.float32)
    trazo = cv2.getStructuringElement(cv2.MORPH_RECT, (9, 9))
    for i, x in enumerate(f):
        claro = cv2.morphologyEx(cv2.cvtColor(x, cv2.COLOR_BGR2GRAY), cv2.MORPH_TOPHAT, trazo)
        b = ((claro > 70) & (x.max(axis=2) > 200)).astype(np.uint8) * 255
        b = cv2.morphologyEx(b, cv2.MORPH_CLOSE, np.ones((3, 11), np.uint8))
        n, _, cajas, _ = cv2.connectedComponentsWithStats(b)
        for k in range(1, n):
            cx, cy, w, h, area = cajas[k]
            if 0.012 * alto < h < 0.09 * alto and w > 1.3 * h and area / (w * h) > 0.35:
                pila[i, cy: cy + h, cx: cx + w] = 1
    centro = slice(int(ancho * 0.2), int(ancho * 0.8))
    esta, cambia = pila.mean(axis=0), np.abs(np.diff(pila, axis=0)).mean(axis=0)
    fila = cv2.GaussianBlur(np.minimum(esta, cambia)[:, centro].mean(axis=1).reshape(-1, 1), (1, 9), 0).flatten()
    k = int(fila.argmax())
    if fila[k] < 0.05:
        return None
    a = b = k
    while a > 0 and fila[a - 1] > fila[k] * 0.4:
        a -= 1
    while b < alto - 1 and fila[b + 1] > fila[k] * 0.4:
        b += 1
    con = float((pila[:, a: b + 1, centro].reshape(len(pila), -1).mean(axis=1) > 0.05).mean())
    return {"donde": round((a + b) / 2 / alto, 3), "alto": round((b - a + 1) / alto, 3), "presentes": round(con, 2)} if con >= 0.2 else None


def musica_de(video: Path) -> dict | None:
    """El compás, por autocorrelación de los golpes. `seguro`: si el compás se nota de verdad."""
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-t", str(TOPE), "-i", str(video), "-ac", "1", "-ar", "22050", "-f", "f32le", "-"], capture_output=True)
    s = np.frombuffer(r.stdout[: len(r.stdout) // 4 * 4], np.float32)
    if len(s) < 22050 * 4:
        return None
    salto, n = 256, 1024
    marcos = np.lib.stride_tricks.sliding_window_view(s, n)[::salto] * np.hanning(n)
    esp = np.log1p(np.abs(np.fft.rfft(marcos, axis=1)) * 10)
    golpe = np.maximum(0, np.diff(esp, axis=0)).mean(axis=1)
    golpe -= golpe.mean()
    ritmo = 22050 / salto
    ac = np.correlate(golpe, golpe, "full")[len(golpe) - 1:]
    if ac[0] <= 0:
        return None
    ac /= ac[0]
    bpms = np.arange(70, 181)
    fuerza = np.array([np.interp(60 / b * ritmo, np.arange(len(ac)), ac) + 0.5 * np.interp(120 / b * ritmo, np.arange(len(ac)), ac) for b in bpms])
    mejor = int(fuerza.argmax())
    return {"bpm": int(bpms[mejor]), "seguro": bool(fuerza[mejor] > 0.28), "fuerza": round(float(fuerza[mejor]), 2)}


def volumen_de(video: Path) -> float | None:
    r = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-t", str(TOPE), "-i", str(video), "-vn", "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace")
    m = re.findall(r"I:\s*(-?[\d.]+) LUFS", r.stderr)
    return float(m[-1]) if m else None


def voz_de(video: Path, carpeta: Path) -> dict | None:
    """Lo que dice y a qué ritmo, con el transcriptor de JARVIS. Sin él, el estudio sigue sin la voz."""
    ya = carpeta / "transcripcion.json"
    try:
        if not ya.is_file():
            from jarvis import MODELOS, proceso, wav16k
            voz = carpeta / "voz.wav"
            wav16k(video, voz)
            ya.write_text(json.dumps(proceso("transcribir-ajeno.py", [str(voz)], {"modelos": str(MODELOS)}), ensure_ascii=False), encoding="utf-8")
        d = json.loads(ya.read_text(encoding="utf-8-sig"))
    except (SystemExit, Exception) as e:  # noqa: BLE001
        decir(f"  sin transcripción ({str(e)[:140] or type(e).__name__}): se mide lo demás")
        return None
    seg = [s for s in d.get("segmentos") or [] if (s.get("text") or "").strip()]
    if not seg:
        return {"hay": False}
    palabras = sum(len(s["text"].split()) for s in seg)
    habla = sum(max(0, s["end"] - s["start"]) for s in seg)
    return {"hay": palabras >= 8, "idioma": d.get("idioma"), "palabras_por_minuto": round(palabras / max(habla, 1) * 60), "parte_hablada": round(habla / max(1, seg[-1]["end"]), 2),
            "empieza": round(seg[0]["start"], 2), "gancho": re.split(r"(?<=[.!?…])\s+", seg[0]["text"].strip())[0][:160],
            "frases": [{"t": round(s["start"], 2), "dice": s["text"].strip()} for s in seg[:80]]}


def rotulada(img: np.ndarray, texto: str) -> np.ndarray:
    x = img.copy()
    cv2.rectangle(x, (0, 0), (8 + 9 * len(texto), 20), (0, 0, 0), -1)
    cv2.putText(x, texto, (4, 15), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1, cv2.LINE_AA)
    return x


def mosaico(imagenes: list[np.ndarray], columnas: int, salida: Path) -> None:
    if not imagenes:
        return
    alto, ancho = imagenes[0].shape[:2]
    while len(imagenes) % columnas:
        imagenes.append(np.zeros((alto, ancho, 3), np.uint8))
    filas = [np.hstack([cv2.copyMakeBorder(x, 2, 2, 2, 2, cv2.BORDER_CONSTANT) for x in imagenes[i: i + columnas]]) for i in range(0, len(imagenes), columnas)]
    ok, datos = cv2.imencode(".jpg", np.vstack(filas), [cv2.IMWRITE_JPEG_QUALITY, 86])
    salida.write_bytes(datos.tobytes())


def pasos_de(video: Path, ficha: dict, carpeta: Path) -> None:
    """`pasos.jpg`: cada cambio, cuadro por cuadro (de 0,3 s antes a 0,6 después): cómo pasa de una toma a otra y cómo entra cada cosa."""
    r, cambios = ficha["planos"], []
    for t in sorted([p["t"] for p in r[1:]] + list(ficha.get("parciales") or [])):
        if t > 0.35 and (not cambios or t - cambios[-1] > 0.7):
            cambios.append(t)
    if len(cambios) > 14:
        cambios = [cambios[round(i * (len(cambios) - 1) / 13)] for i in range(14)]
    if not cambios:
        return
    alto = 300 if ficha["alto"] > ficha["ancho"] else 170
    ts = [[round(c + d, 3) for d in (-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3, 0.45, 0.6)] for c in cambios]
    vistos = tomar(video, sorted({t for fila in ts for t in fila if t < ficha["medido"]}))
    cuadros_ = []
    for fila in ts:
        for t in fila:
            x = vistos.get(t)
            x = np.zeros((alto, round(alto * ficha["ancho"] / ficha["alto"]), 3), np.uint8) if x is None else cv2.resize(x, (round(alto * ficha["ancho"] / ficha["alto"]), alto), interpolation=cv2.INTER_AREA)
            cuadros_.append(rotulada(x, f"{t:.1f}s"))
    mosaico(cuadros_, 9, carpeta / "pasos.jpg")


def traer(origen: str, carpeta: Path) -> Path:
    video = carpeta / "video.mp4"
    if re.match(r"https?://", origen):
        if not video.is_file():
            decir("bajando el video…")
            r = subprocess.run([sys.executable, "-B", "-X", "utf8", str(BASE / "fuente.py"), origen, str(carpeta)], capture_output=True, text=True, encoding="utf-8", errors="replace")
            if not video.is_file():
                sys.exit("✗ no se pudo bajar ese enlace" + (f": {(r.stderr or r.stdout).strip().splitlines()[-1][:200]}" if (r.stderr or r.stdout).strip() else "") + ". Descárgalo tú y súbelo como archivo.")
        return video
    archivo = Path(origen).resolve()
    if not archivo.is_file():
        sys.exit(f"✗ no está {archivo}")
    if archivo != video.resolve() if video.exists() else True:
        shutil.copy2(archivo, video)
    return video


def cuenta(f: dict) -> str:
    """La ficha en una frase, para quien no es editor."""
    r, partes = f["ritmo"], []
    partes.append(f"{f['duracion']:.0f} s, {'vertical' if f['alto'] > f['ancho'] else 'horizontal' if f['ancho'] > f['alto'] else 'cuadrado'}")
    partes.append(f"algo cambia cada {r['cada']:.1f} s ({r['cortes']} cortes)".replace(".", ",") if r["cambios"] else "una sola toma, sin cortes")
    if f["transiciones"]:
        partes.append("transición: " + " y ".join(f["transiciones"]))
    m = f["camara"]
    if m["usa"] != "quieto":
        partes.append({"acerca": "la imagen se va acercando", "aleja": "la imagen se va alejando", "pasea": "la cámara pasea", "mixto": "la imagen se acerca y se aleja"}[m["usa"]])
    if f.get("letras"):
        d = f["letras"]["donde"]
        partes.append("letras " + ("arriba" if d < 0.35 else "al centro" if d < 0.62 else "abajo"))
    c = f["color"]
    partes.append("colores " + ("cálidos" if c["calor"] > 0.05 else "fríos" if c["calor"] < -0.03 else "neutros") + (" y vivos" if c["saturacion"] > 0.42 else " y apagados" if c["saturacion"] < 0.2 else ""))
    v = f.get("voz") or {}
    if v.get("hay"):
        partes.append(f"voz {'rápida' if v['palabras_por_minuto'] > 175 else 'pausada' if v['palabras_por_minuto'] < 125 else 'normal'} ({v['palabras_por_minuto']} palabras por minuto)")
    if (f.get("musica") or {}).get("seguro"):
        partes.append(f"música a {f['musica']['bpm']} golpes por minuto")
    return " · ".join(partes)


def estudiar(video: Path, carpeta: Path, nombre: str, origen: str) -> dict:
    m = probar(video)
    dura = min(m["duracion"], TOPE)
    if dura < 1:
        sys.exit("✗ el video dura menos de un segundo")
    decir("mirando los cortes…")
    f, grandes = cuadros(video)
    todos = cortes_de(f, FPS)
    # Dos cortes con menos de 0,35 s en medio son uno con su transición (un destello, un barrido), no un plano.
    cortes, pasos = [], []
    for c in todos:
        if cortes and c - cortes[-1] < 0.35:
            medio = f[min(len(f) - 1, int((cortes[-1] + c) / 2 * FPS))]
            pasos.append("destello" if medio.mean() > 190 else "a negro" if medio.mean() < 30 else "barrido")
            continue
        cortes.append(c)
    partes = parciales(f, FPS, cortes)
    bordes = [0.0, *cortes, round(min(dura, len(f) / FPS), 2)]
    planos = []
    for a, b in zip(bordes, bordes[1:]):
        if b - a < 0.05:
            continue
        i, j = min(len(f) - 1, int(a * FPS) + 1), max(0, min(len(f) - 1, int(b * FPS) - 2))
        planos.append({"t": round(a, 2), "dura": round(b - a, 2), "camara": movimiento(f[i], f[j], b - a) if j > i + 2 else {"tipo": "quieto"},
                       "accion": round(float(np.abs(np.diff(f[i: j + 1].astype(np.int16), axis=0)).mean()) if j > i else 0, 1)})
    duran = np.array([p["dura"] for p in planos])
    tipos = [p["camara"]["tipo"] for p in planos]
    cuantos = {t: tipos.count(t) for t in ("acerca", "aleja", "pasea", "quieto", "otro")}
    mueve = cuantos["acerca"] + cuantos["aleja"]
    usa = "quieto"
    if mueve + cuantos["pasea"] >= len(planos) * 0.35:
        usa = "pasea" if cuantos["pasea"] > mueve else "mixto" if min(cuantos["acerca"], cuantos["aleja"]) > mueve * 0.3 else "acerca" if cuantos["acerca"] >= cuantos["aleja"] else "aleja"
    vel = [p["camara"].get("por_segundo", 0) for p in planos if p["camara"]["tipo"] in ("acerca", "aleja")]
    ficha = {"version": 1, "nombre": nombre, "origen": origen, **m, "medido": round(dura, 2),
             "ritmo": {"cortes": len(planos) - 1, "media": round(float(duran.mean()), 2), "mediana": round(float(np.median(duran)), 2), "corto": round(float(np.percentile(duran, 10)), 2),
                       "largo": round(float(np.percentile(duran, 90)), 2), "primeros_3_s": sum(1 for c in cortes + partes if c < 3),
                       "cambios": len(planos) - 1 + len(partes), "cada": round(dura / (len(planos) + len(partes)), 2)},
             "transiciones": {x: pasos.count(x) for x in dict.fromkeys(pasos)}, "parciales": partes,
             "camara": {"usa": usa, "por_segundo": round(float(np.median(vel)), 3) if vel else 0, **{k: v for k, v in cuantos.items() if v}},
             "color": color_de(f), "planos": planos}
    decir("buscando las letras…")
    ficha["letras"] = letras(grandes)
    if m["sonido"]:
        decir("escuchando la música y la voz…")
        ficha["musica"], ficha["volumen"] = musica_de(video), volumen_de(video)
        ficha["voz"] = voz_de(video, carpeta)
        bpm = ficha["musica"]
        if bpm and bpm["seguro"] and len(cortes) > 3:
            paso = 30 / bpm["bpm"]
            # Si los cortes caen en el compás: con cualquier desfase, porque la canción no empieza en cero.
            fase = max(np.linspace(0, paso, 12, endpoint=False), key=lambda x: sum(min((c - x) % paso, paso - (c - x) % paso) < 0.07 for c in cortes))
            ficha["ritmo"]["al_compas"] = round(sum(min((c - fase) % paso, paso - (c - fase) % paso) < 0.07 for c in cortes) / len(cortes), 2)

    decir("sacando las imágenes…")
    grande = 300 if m["alto"] > m["ancho"] else 420
    alto = max(2, round(m["alto"] * grande / m["ancho"] / 2) * 2)
    elegidos = planos if len(planos) <= 30 else [planos[round(i * (len(planos) - 1) / 29)] for i in range(30)]
    if len(planos) < 12 and partes:
        t = sorted({0.0, *cortes, *partes})
        elegidos = [{"t": a, "dura": b - a} for a, b in zip(t, [*t[1:], dura]) if b - a > 0.2]
        elegidos = elegidos if len(elegidos) <= 30 else [elegidos[round(i * (len(elegidos) - 1) / 29)] for i in range(30)]
    elif len(planos) < 4:
        paso = dura / 12
        elegidos = [{"t": i * paso, "dura": paso} for i in range(12)]
    de_hoja = [(round(p["t"] + p["dura"] * 0.55, 3), f"{p['t']:.1f}s  {p['dura']:.1f}s") for p in elegidos]
    de_gancho = [(round(i / 8, 3), f"{i / 8:.2f}s") for i in range(int(min(3, dura) * 8))]
    de_letra = [round(dura * parte + k / 8, 3) for parte in (0.12, 0.45, 0.75) for k in range(6)] if ficha["letras"] else []
    primero = round(min(0.4, dura / 2), 3)
    vistos = tomar(video, [t for t, _ in de_hoja + de_gancho] + de_letra + [primero])
    chico = lambda t: cv2.resize(vistos[t], (grande, alto), interpolation=cv2.INTER_AREA)  # noqa: E731
    parada = m["alto"] > m["ancho"]
    mosaico([rotulada(chico(t), r) for t, r in de_hoja if t in vistos], 6 if parada else 4, carpeta / "hoja.jpg")
    mosaico([rotulada(chico(t), r) for t, r in de_gancho if t in vistos], 8 if parada else 5, carpeta / "gancho.jpg")
    if de_letra:
        d, h = ficha["letras"]["donde"], max(0.16, ficha["letras"]["alto"] * 1.8)
        tiras = []
        for t in de_letra:
            if t in vistos:
                x = vistos[t]
                c = x[max(0, int((d - h / 2) * x.shape[0])): min(x.shape[0], int((d + h / 2) * x.shape[0]))]
                tiras.append(rotulada(cv2.resize(c, (520, max(2, round(c.shape[0] * 520 / c.shape[1])))), f"{t:.2f}s"))
        mosaico(tiras, 3, carpeta / "letra.jpg")
    if primero in vistos:
        cv2.imencode(".jpg", chico(primero))[1].tofile(str(carpeta / "portada.jpg"))
    pasos_de(video, ficha, carpeta)
    ficha["dice"] = cuenta(ficha)
    return ficha


def main() -> None:
    args = sys.argv[1:]
    nombre = ""
    if "--nombre" in args:
        i = args.index("--nombre")
        nombre = args[i + 1]
        del args[i: i + 2]
    # Una referencia estudiada antes de que hubiera `pasos.jpg`: solo eso, sin medirla otra vez.
    if len(args) == 2 and args[0] == "--pasos":
        carpeta = Path(args[1]).resolve()
        pasos_de(carpeta / "video.mp4", json.loads((carpeta / "ficha.json").read_text(encoding="utf-8-sig")), carpeta)
        return
    if len(args) != 2:
        sys.exit(__doc__)
    carpeta = Path(args[1]).resolve()
    carpeta.mkdir(parents=True, exist_ok=True)
    video = traer(args[0], carpeta)
    if not nombre:
        try:
            info = json.loads((carpeta / "video.info.json").read_text(encoding="utf-8-sig"))
            nombre = (info.get("title") or "").strip()[:60] or f"Video de {info.get('uploader') or 'referencia'}"
        except (OSError, ValueError):
            nombre = Path(args[0]).stem[:60]
    ficha = estudiar(video, carpeta, nombre, args[0])
    # Lo que ya se miró de este video (`mirada`) no se pierde al medirlo otra vez.
    try:
        ficha["mirada"] = json.loads((carpeta / "ficha.json").read_text(encoding="utf-8-sig"))["mirada"]
    except (OSError, ValueError, KeyError):
        pass
    tmp = carpeta / "ficha.json.tmp"
    tmp.write_text(json.dumps(ficha, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    os.replace(tmp, carpeta / "ficha.json")
    decir(f"✓ {ficha['dice']}")


if __name__ == "__main__":
    main()
