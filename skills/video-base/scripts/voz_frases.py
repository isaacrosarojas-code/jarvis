"""
La voz de una historia, de corrido: las frases seguidas de una misma persona se piden juntas, para que suenen como las
diría alguien y no pegadas una a una. Cada frase vuelve con su pedazo de audio y el segundo de cada palabra. La usa «En
este pueblo».

    from voz_frases import decir
    decir(carpeta, [{"texto": "En este pueblo todos venden.", "voz": "local:pe-alex", "tono": 1.05, "ritmo": 1.15}], reloj)
    # → [{"audio": <float32, 48 kHz>, "palabras": [("En", 0.02, 0.11), …]}, …]

- `junta: False` en una frase la separa de la anterior (una pausa larga, un cambio de ánimo).
- `tono` y `ritmo` los pone la propia voz al hablar (`como` de `/api/voz/generar`), si es de las de JARVIS: estirar el
  audio después la vuelve de robot. Con `animo` («triste», «sorpresa», «enojado»…) además cambia cómo lo dice.
- El segundo de cada palabra lo dice la propia voz (`<archivo>.wav.palabras.json`, las neurales de JARVIS). Si no lo
  trae, se reparte por sílabas entre los silencios del audio, que es donde acaban las frases.
- Los silencios largos se recortan a `PAUSA`: la máquina deja más de medio segundo en cada punto y en un corto eso pesa.
- Con `mudo`, silencio del largo de cada frase: para mirar un video sin JARVIS abierto.
"""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

from momentos import normal

SR = 48000
PAUSA = 0.2  # s que queda en un punto
COMA = 0.13
LETRAS = 900  # lo más largo que se pide de una vez
# Cómo cambia la voz con el ánimo: (ritmo, tono). Poco: la que exagera suena falsa.
ANIMOS = {"feliz": (1.02, 1.03), "rie": (1.04, 1.04), "sorpresa": (1.03, 1.05), "miedo": (1.06, 1.05), "enojado": (1.04, 0.97),
          "triste": (0.9, 0.97), "llora": (0.88, 1.0), "serio": (0.97, 0.98), "pillo": (0.98, 1.01), "dormido": (0.86, 0.95)}


def silabas(w: str) -> float:
    """Lo que tarda en decirse una palabra, a ojo: el español va por sílabas."""
    n = len(re.findall(r"[aeiou]+", normal(w))) + 2.0 * len(re.findall(r"[0-9]", w))
    return max(1.0, n) + 0.5 + (0.9 if re.search(r"[,;:]$", w) else 0)


def palabras_de(texto: str) -> list[str]:
    return [w for w in texto.replace("*", "").split() if normal(w)]


def _audio(wav: Path, tono: float, ritmo: float):
    """El audio a 48 kHz, con su tono y su ritmo. Estirar no mueve las palabras de sitio: todo se divide por `ritmo`."""
    import numpy as np
    paso = ritmo / tono
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(wav), "-af",
                        f"aresample={SR},asetrate={int(SR * tono)},aresample={SR},atempo={paso:.5f},highpass=f=85,equalizer=f=3200:t=q:w=1:g=2",
                        "-ac", "1", "-f", "f32le", "-"], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).copy()


def _suena(x):
    """Por cada 10 ms, si hay voz."""
    import numpy as np
    n = SR // 100
    e = np.sqrt(np.mean(x[: len(x) // n * n].reshape(-1, n) ** 2, axis=1)) if len(x) >= n else np.zeros(1)
    return e > max(0.004, float(np.percentile(e, 95)) * 0.06)


def _silencios(x) -> list[tuple[float, float]]:
    v, salida, desde = _suena(x), [], None
    for i, b in enumerate([*v, True]):
        if not b and desde is None:
            desde = i
        elif b and desde is not None:
            if i - desde >= 6:
                salida.append((desde / 100, i / 100))
            desde = None
    return salida


def _por_silencios(x, frases: list[str]) -> list[tuple[float, float]]:
    """Dónde va cada frase sin que la voz lo diga: los cortes son los silencios que mejor cuadran con lo que dura cada una."""
    v = _suena(x)
    vivos = [i for i, b in enumerate(v) if b]
    if not vivos:
        return [(0.0, len(x) / SR)] * len(frases)
    a, b = vivos[0] / 100, (vivos[-1] + 1) / 100
    pesos = [sum(map(silabas, palabras_de(f))) for f in frases]
    entre = [s for s in _silencios(x) if s[0] > a and s[1] < b]
    n = len(frases)
    if n == 1:
        return [(a, b)]
    if len(entre) < n - 1:
        t, salida = a, []
        for p in pesos:
            d = (b - a) * p / sum(pesos)
            salida.append((t, t + d))
            t += d
        return salida
    habla = (b - a) - sum(q - p for p, q in entre)
    espera = [habla * p / sum(pesos) for p in pesos]
    # Lo hablado hasta cada silencio; el mejor reparto, frase a frase, y a igual, el silencio más largo.
    dicho, corrido, antes = [], 0.0, a
    for p, q in entre:
        corrido += p - antes
        antes = q
        dicho.append(corrido)
    INF = 1e9
    tabla = [[INF] * len(entre) for _ in range(n - 1)]
    de = [[-1] * len(entre) for _ in range(n - 1)]
    for j in range(len(entre)):
        largo = entre[j][1] - entre[j][0]
        tabla[0][j] = abs(dicho[j] - espera[0]) - largo * 0.9
        for k in range(1, n - 1):
            for i in range(j):
                c = tabla[k - 1][i] + abs(dicho[j] - dicho[i] - espera[k]) - largo * 0.9
                if c < tabla[k][j]:
                    tabla[k][j], de[k][j] = c, i
    j = min(range(len(entre)), key=lambda q: tabla[n - 2][q] + abs(habla - dicho[q] - espera[-1]))
    cortes = []
    for k in range(n - 2, -1, -1):
        cortes.append(entre[j])
        j = de[k][j]
    cortes.reverse()
    puntas = [a] + [q for _, q in cortes]
    return [(puntas[k], cortes[k][0] if k < n - 1 else b) for k in range(n)]


def _repartir(frase: str, x, s: float, e: float) -> list[tuple[str, float, float]]:
    ws = palabras_de(frase)
    total, t, salida = sum(map(silabas, ws)) or 1, s, []
    for w in ws:
        d = (e - s) * silabas(w) / total
        salida.append((w, t, t + d * (0.8 if re.search(r"[,;:]$", w) else 1)))
        t += d
    return salida


def _de_la_voz(frases: list[str], dichas: list, corre: float, ritmo: float) -> list[list[tuple[str, float, float]]] | None:
    """Las palabras del guion con el segundo que dio la voz. Una que la voz escribe distinto («41») toma el hueco."""
    import difflib
    mias = [w for f in frases for w in palabras_de(f)]
    suyas = [(normal(w), (s + corre) / ritmo, (e + corre) / ritmo) for w, s, e in dichas if normal(w)]
    t: list = [None] * len(mias)
    for m in difflib.SequenceMatcher(None, [normal(w) for w in mias], [w for w, _, _ in suyas], autojunk=False).get_matching_blocks():
        for k in range(m.size):
            t[m.a + k] = suyas[m.b + k][1:]
    if sum(1 for x in t if x) < len(t) * 0.7:
        return None
    i = 0
    while i < len(t):
        if t[i]:
            i += 1
            continue
        j = i
        while j < len(t) and not t[j]:
            j += 1
        a = t[i - 1][1] if i else suyas[0][1]
        b = t[j][0] if j < len(t) else suyas[-1][2]
        paso = max(0.02, b - a) / (j - i)
        for k in range(i, j):
            t[k] = (a + paso * (k - i), a + paso * (k - i + 1))
        i = j
    salida, k = [], 0
    for f in frases:
        n = len(palabras_de(f))
        salida.append([(w, *t[k + q]) for q, w in enumerate(palabras_de(f))])
        k += n
    return salida


def _apretar(x, palabras: list[list[tuple[str, float, float]]]):
    """Recorta los silencios largos y corre las palabras lo mismo. Devuelve el audio y las palabras."""
    import numpy as np
    quita, trozos, desde = [], [], 0
    finales = [ps[-1][2] for ps in palabras if ps]
    for a, b in _silencios(x):
        # En un punto queda PAUSA; en una coma o entre palabras, menos.
        tope = PAUSA if any(abs(f - a) < 0.25 for f in finales) else COMA
        if b - a > tope + 0.03:
            q0, q1 = a + tope * 0.45, b - tope * 0.55
            quita.append((q0, q1))
            trozos.append(x[desde: int(q0 * SR)])
            desde = int(q1 * SR)
    trozos.append(x[desde:])
    # Cada unión, con un fundido de 4 ms: sin él, se oye un chasquido.
    n = SR // 250
    for k, p in enumerate(trozos):
        p = p.copy()
        if k and len(p) > n:
            p[:n] *= np.linspace(0, 1, n)
        if k < len(trozos) - 1 and len(p) > n:
            p[-n:] *= np.linspace(1, 0, n)
        trozos[k] = p

    def mueve(t):
        return t - sum(min(t, q1) - q0 for q0, q1 in quita if t > q0)
    return np.concatenate(trozos), [[(w, mueve(s), max(mueve(s) + 0.04, mueve(e))) for w, s, e in ps] for ps in palabras]


def decir(raiz: Path, frases: list[dict], reloj=None, mudo: bool = False) -> list[dict]:
    """Cada frase con su audio (hasta donde empieza la siguiente de su tirada) y sus palabras. Lo hecho no se repite."""
    import numpy as np
    carpeta = raiz / "fuentes" / "voz"
    carpeta.mkdir(parents=True, exist_ok=True)
    for f in frases:
        r, t = ANIMOS.get(f.get("animo") or "", (1.0, 1.0))
        f["ritmo"], f["tono"] = round(f["ritmo"] * r, 3), round(f["tono"] * t, 3)
    tiradas: list[list[dict]] = []
    for f in frases:
        u = tiradas[-1] if tiradas else None
        igual = u and all(u[-1][k] == f[k] for k in ("voz", "tono", "ritmo")) and f.get("junta", True)
        if igual and sum(len(x["texto"]) + 1 for x in u) + len(f["texto"]) < LETRAS:
            u.append(f)
        else:
            tiradas.append([f])
    trabajos = []
    if not mudo:
        from voz import pedir
        for t in tiradas:
            texto = " ".join(x["texto"].replace("*", "") for x in t)
            # Las de JARVIS hablan ya con su ritmo y su tono; a las demás se les pone después, estirando el audio.
            suya = t[0]["voz"].startswith("local:")
            como = {"rapidez": t[0]["ritmo"], "tono": min(1.3, max(0.78, t[0]["tono"]))} if suya else None
            wav = carpeta / ("t-" + hashlib.sha1(f"{t[0]['voz']}|{texto}{como or ''}".encode()).hexdigest()[:14] + ".wav")
            t[0]["_wav"] = wav
            if not wav.exists():
                trabajos.append((pedir("/api/voz/generar", {"voz": t[0]["voz"], "texto": texto, "salida": str(wav.resolve()), **({"como": como} if como else {})}), texto))
        if trabajos and reloj:
            reloj.paso(f"la voz: {len(frases)} frases en {len(tiradas)} tiradas")
        for t, texto in trabajos:
            while t["estado"] in ("en-fila", "generando"):
                t = pedir(f"/api/voz/trabajos/{t['id']}?esperar=40")
            if t["estado"] == "error":
                sys.exit(f"✗ la voz de «{texto[:40]}»: {t['error']} (VOZ.md de video-base: «Si falla»)")
    salida = []
    for t in tiradas:
        textos, suya = [x["texto"] for x in t], t[0]["voz"].startswith("local:")
        ritmo, tono = (1.0, 1.0) if suya else (t[0]["ritmo"], t[0]["tono"])
        if mudo:
            for f in textos:
                d = sum(map(silabas, palabras_de(f))) / 7.0 + PAUSA
                salida.append({"audio": np.zeros(int(d * SR), np.float32), "palabras": _repartir(f, None, 0.02, d - PAUSA)})
            continue
        wav = t[0]["_wav"]
        x = _audio(wav, tono, ritmo)
        dichas, ps = Path(f"{wav}.palabras.json"), None
        v = [i for i, b in enumerate(_suena(x)) if b]
        inicio = (v[0] / 100) if v else 0.0
        if dichas.exists():
            d = json.loads(dichas.read_text(encoding="utf-8-sig"))
            # El MP3 deja unas centésimas delante: la primera palabra se pega a donde de verdad empieza a sonar.
            corre = inicio * ritmo - d[0][1] if d else 0.0
            ps = _de_la_voz(textos, d, corre if abs(corre) < 0.25 else 0.0, ritmo) if d else None
        if ps is None:
            ps = [_repartir(f, x, a, b) for f, (a, b) in zip(textos, _por_silencios(x, textos))]
        x, ps = _apretar(x, ps)
        # Cada frase se queda con su audio hasta donde empieza la siguiente: puestas en fila suenan igual que juntas.
        v = [i for i, b in enumerate(_suena(x)) if b]
        fin = ((v[-1] + 1) / 100 + 0.06) if v else len(x) / SR
        cortes = [max(0.0, ps[0][0][1] - 0.03)] + [max(ps[k][-1][2] + 0.01, ps[k + 1][0][1] - 0.035) for k in range(len(ps) - 1)] + [min(fin, len(x) / SR)]
        for k, p in enumerate(ps):
            a, b = cortes[k], cortes[k + 1]
            salida.append({"audio": x[int(a * SR): int(b * SR)], "palabras": [(w, max(0.0, s - a), max(0.03, min(e, b) - a)) for w, s, e in p]})
    return salida


def nivel(x, meta: float = 0.11):
    """Todas las voces al mismo volumen, midan lo que midan."""
    import numpy as np
    if not len(x):
        return x
    n = SR // 20
    trozos = np.sqrt(np.mean(x[: len(x) // n * n].reshape(-1, n) ** 2, axis=1)) if len(x) >= n else np.array([np.sqrt(np.mean(x ** 2))])
    suenan = trozos[trozos > max(0.006, trozos.max() * 0.15)]
    if not len(suenan):
        return x
    return np.clip(x * min(8.0, meta / float(np.sqrt(np.mean(suenan ** 2)))), -0.98, 0.98)
