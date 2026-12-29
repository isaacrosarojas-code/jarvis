"""
Un capítulo entero en un comando, de fondo: de `capitulo.json` (lo único que escribe el agente) al video con su portada.

    python -B -X utf8 <skill>/scripts/hacer.py --revisa      solo revisa el guion (un segundo): dice todo lo que falla y cuánto dura
    python -B -X utf8 <skill>/scripts/hacer.py --cuadros     el elenco y los cuadros, y su hoja en revision/cuadros.jpg
    python -B -X utf8 <skill>/scripts/hacer.py --hasta 02c   todo, pero solo hasta ese plano: para ver el principio ya terminado
    python -B -X utf8 <skill>/scripts/hacer.py               todo lo que falte y el capítulo
    --clips "<modelo>" --resolucion <r> --tope <n>   con qué se animan (la línea `Clips:`): con «Google Gemini», todos los planos que
                       alcancen en estas horas, y con su voz; con otro, solo los `"fuerte": true`. Lo demás, la tarjeta

Lo hecho no se repite: un cuadro, una voz, un clip o un plano solo se hace otra vez si se borra o cambia lo que se pidió.

En orden: 1) comprueba; 2) elenco y cuadros con ChatGPT; 3) las voces; 4) el movimiento, en la tarjeta de esta computadora
(`video-base/scripts/cine`); 5) la boca de quien habla, las letras, los efectos y la música (`montar.py`); 6) la portada.
"""

import hashlib
import json
import os
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = (Path(os.environ["JARVIS_SKILLS"]) if os.environ.get("JARVIS_SKILLS") else SKILL.parent) / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
sys.path.insert(1, str(SKILL / "scripts"))
import escenas  # noqa: E402

RAIZ = Path.cwd()
CINE = BASE / "cine" / "cine.py"
SE_DICE = 2.5  # palabras por segundo, para estimar

_SIN = "original characters with faces that do not resemble any known person, no text, no logos"
ESTILOS = {
    "real": f"Photorealistic live-action film still from a high-budget series, real human actors, natural skin texture with pores, cinematic lighting, shallow depth of field, 35mm film look, {_SIN}. Not anime, not a cartoon, not a video game render",
    "anime": f"Frame from a high-budget theatrical anime film, hand-drawn 2D characters with clean line art and soft cel shading, richly painted detailed background, volumetric light, {_SIN}. Not 3D, not photorealistic",
    "3d": f"Frame from a high-end 3D animated feature film, expressive stylised characters, detailed fabric and hair, global illumination, shallow depth of field, {_SIN}. Not photorealistic",
    "dibujo": f"Frame from a traditional hand-painted animated film, warm gouache backgrounds, simple expressive characters with visible brush texture, {_SIN}",
}
ACTUA = {
    "real": "Live-action cinematic drama, realistic human motion, natural skin, film look.", "anime": "High-quality 2D anime animation, fluid motion, hand-drawn look, cinematic.",
    "3d": "High-end 3D animated film, fluid expressive character animation, cinematic.", "dibujo": "Traditional hand-painted animation, fluid motion, cinematic.",
}
CALLA = " The lips stay closed, without speaking."  # la boca se pone después, con su voz
AJENO = re.compile(r"\b(pixar|disney|dreamworks|ghibli|marvel|nintendo|netflix|naruto|goku|dragon ball|one piece|pok[eé]mon|studio trigger|makoto shinkai)\b", re.I)
MUSICA = {"apertura", "gloria", "tension", "triste", "duelo", "misterio", "revelacion", "despertar", "sombra", "final"}


def leer() -> dict:
    f = RAIZ / "capitulo.json"
    if not f.is_file():
        sys.exit("✗ falta capitulo.json en esta carpeta")
    try:
        return json.loads(f.read_text("utf-8-sig"))
    except ValueError as e:
        sys.exit(f"✗ capitulo.json no se lee: {e}")


def opcion(args: list[str], n: str) -> str:
    return args[args.index(n) + 1] if n in args and args.index(n) + 1 < len(args) else ""


# ------------------------------------------------------------------------------------------------ 1. revisar
def comprobar(c: dict) -> tuple[list[str], list[str]]:
    mal, ojo = [], []
    per, pl = c.get("personajes") or {}, c.get("planos") or []
    for k in ("titulo", "linea"):
        if not str(c.get(k) or "").strip():
            mal.append(f"falta «{k}»")
    if str(c.get("estilo", "real")) not in ESTILOS and len(str(c["estilo"]).split()) < 8:
        mal.append(f"«estilo» es {', '.join(ESTILOS)} o una descripción en inglés")
    salen = {x for p in pl for x in p.get("quienes") or []}
    for k, p in per.items():
        if k in salen and len(str(p.get("se_ve") or "").split()) < 8:
            mal.append(f"personajes.{k}: «se_ve» en inglés, con edad, cara, pelo y ropa (es lo que lo hace igual en todo el capítulo)")
    ids = [p.get("id") for p in pl]
    if len(pl) < 6:
        mal.append("un capítulo tiene al menos 6 planos o escenas")
    if len(set(ids)) != len(ids):
        mal.append(f"hay planos con el mismo id: {', '.join(sorted({str(i) for i in ids if ids.count(i) > 1}))}")
    narra = dicho = quietos = 0
    total = 0.0
    hablan = {p["dice"]["quien"] for p in pl if p.get("habla") and (p.get("dice") or {}).get("quien") in per}
    for p in pl:
        if p.get("tomas"):
            mal += escenas.revisar(p, per)
            mal += [f"escena {p.get('id')}: {x} no está en personajes" for x in p.get("quienes") or [] if x not in per]
            hablan |= {d["quien"] for d in escenas.frases(p) if d.get("quien") in per}
            dicho += sum(len(str(d.get("texto")).split()) / SE_DICE for d in escenas.frases(p))
            total += sum(b - a for a, b in p.get("usa") or [[0, escenas.LARGO]])
            continue
        q = f"plano {p.get('id')}"
        usa = p.get("clip_de")
        if usa and usa not in ids:
            mal.append(f"{q}: «clip_de» nombra un plano que no está ({usa})")
        if not usa:
            for k in ("cuadro", "pasa"):
                if len(str(p.get(k) or "").split()) < 8:
                    mal.append(f"{q}: falta «{k}» en inglés, con detalle")
        for x in p.get("quienes") or []:
            if x not in per:
                mal.append(f"{q}: {x} no está en personajes")
        d = p.get("dice")
        s = float(p.get("dura") or 0)
        if d:
            n = len(str(d.get("texto") or "").split())
            if d.get("quien") not in per:
                mal.append(f"{q}: {d.get('quien')} no está en personajes")
            elif not per[d["quien"]].get("voz"):
                mal.append(f"personajes.{d['quien']}: habla y no tiene «voz» (local:…)")
            if n > 20:
                mal.append(f"{q}: {n} palabras seguidas; pasa la mitad a otro plano (quien escucha, sus manos, el lugar)")
            s = max(s, n / SE_DICE + 0.6)
            dicho += s
            if not p.get("habla"):
                narra += s
        elif not s:
            mal.append(f"{q}: sin «dice» lleva «dura»")
        if s > 9:
            ojo.append(f"{q}: dura unos {s:.0f} s; más de 7 se siente quieto")
        if p.get("habla") and not d:
            mal.append(f"{q}: «habla» sin «dice»")
        if AJENO.search(f"{p.get('cuadro')} {p.get('pasa')}"):
            mal.append(f"{q}: nombra una marca o un personaje de otros; describe cómo se ve")
        if re.search(r"\b(still|static|nothing moves|motionless|frozen)\b", str(p.get("pasa") or ""), re.I):
            quietos += 1
        total += s
    if dicho and narra / dicho > 0.45:
        mal.append(f"el {narra / dicho:.0%} de lo que se dice va sobre imágenes, sin que se vea a quien habla: parece una narración. Que lo digan ellos, en cámara («habla»: true)")
    if quietos:
        ojo.append(f"{quietos} planos piden que no se mueva nada: di qué hace el personaje y qué hace el viento, la luz, el agua")
    if not c.get("musica"):
        mal.append("falta «musica»")
    for m in c.get("musica") or []:
        if m.get("archivo") and not (RAIZ / m["archivo"]).is_file():
            mal.append(f"musica: no está {m['archivo']}")
        if m.get("desde") not in ids or (m.get("tipo") not in MUSICA and not m.get("archivo")):
            mal.append(f"musica: «{m.get('desde')} · {m.get('tipo')}» no vale; los tipos son {', '.join(sorted(MUSICA))}")
    como = {}
    for k in sorted(hablan):
        h = " ".join(str(per[k].get("habla") or "").lower().split())
        if len(h.split()) < 5:
            mal.append(f"personajes.{k}: «habla» en inglés, con edad, tono y timbre, bien distinta de las otras: `very deep, hoarse, slow 75-year-old man`")
        elif h in como:
            mal.append(f"personajes.{k} y {como[h]}: tienen la misma «habla»; sonarían igual")
        como[h] = k
    for p in pl:
        for x in p.get("inserta") or []:
            if x.get("de") not in ids or not x.get("dura"):
                mal.append(f"plano {p.get('id')}: cada «inserta» lleva `de` (el id de un plano), `en`, `dura` y `desde`")
    c["_dura"] = total + sum(x.get("dura", 3) for x in c.get("cierre") or [])
    return mal, ojo


# ------------------------------------------------------------------------------------------------ 2. las imágenes
def dibujar(c: dict, hasta: list[str]) -> None:
    import imagen_chatgpt

    estilo = ESTILOS.get(c.get("estilo", "real"), c.get("estilo"))
    echado = c.get("formato") == "horizontal"

    def una(x) -> str | None:
        salida, pedido, refs = x
        if salida.is_file():
            return None
        por = ""
        for _ in range(2):  # ChatGPT a veces no entrega: se repite una vez
            try:
                print("  " + imagen_chatgpt.una(salida, f"{estilo}. {pedido}", refs, echado), flush=True)
                return None
            except Exception as e:
                por = str(e)
        return f"{salida.name}: {por}"

    def tanda(xs, que):
        xs = [x for x in xs if not x[0].is_file()]
        if xs:
            print(f"{len(xs)} {que} con ChatGPT…", flush=True)
            with ThreadPoolExecutor(3) as g:
                if mal := [m for m in g.map(una, xs) if m]:
                    sys.exit("✗ no salieron (repite el mismo comando: hace solo lo que falta):\n  " + "\n  ".join(mal))

    ficha = lambda k: RAIZ / "elenco" / f"{k}.jpg"  # noqa: E731
    tanda([(ficha(k), f"Character portrait, three-quarter body, facing the camera, neutral expression, simple background: {p['se_ve']}", []) for k, p in c["personajes"].items() if p.get("se_ve")], "personajes")
    lug = c.get("lugares") or {}
    tanda([(ficha(k), f"Establishing shot of an empty place, nobody in it: {v}", []) for k, v in lug.items()], "lugares")
    xs = []
    for p in c["planos"]:
        if p.get("clip_de") or p.get("tomas") or p["id"] not in hasta:
            continue
        refs = [ficha(k) for k in [*(p.get("quienes") or []), *([p["lugar"]] if p.get("lugar") in lug else [])]]
        quien = " ".join(f"The person of reference image {i} is {k}, same face, hair and clothes." for i, k in enumerate(p.get("quienes") or [], 1))
        xs.append((RAIZ / "cuadros" / f"{p['id']}.jpg", f"One single movie frame. {p['cuadro']}. {quien} Dynamic composition, action already happening, hair and clothes in motion", refs[:4]))
    tanda(xs, "cuadros")


def cuadro_de(p: dict) -> list[Path]:
    """La imagen de la que sale la portada: su cuadro o, si es una escena con tomas, las fichas de quienes salen."""
    f = RAIZ / "cuadros" / f"{p.get('clip_de') or p['id']}.jpg"
    return [f] if not p.get("tomas") else [x for k in p.get("quienes") or [] if (x := RAIZ / "elenco" / f"{k}.jpg").is_file()]


def hoja(c: dict) -> None:
    fs = [RAIZ / "cuadros" / f"{p['id']}.jpg" for p in c["planos"] if not p.get("clip_de")]
    fs = [f for f in fs if f.is_file()]
    if not fs:
        return
    (RAIZ / "revision").mkdir(exist_ok=True)
    txt = RAIZ / "revision" / "cuadros.txt"
    txt.write_text("".join(f"file '{f.as_posix()}'\nduration 1\n" for f in fs), "utf8")
    n = min(9, len(fs))
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(txt), "-vf", f"scale=230:-2,tile={n}x{-(-len(fs) // n)}:padding=4", "-frames:v", "1", "-q:v", "3", str(RAIZ / "revision" / "cuadros.jpg")], check=True)


# ------------------------------------------------------------------------------------------------ 3. las voces
def oir(wav: Path) -> None:
    """Deja `<wav>.palabras.json`: cada palabra con su segundo, oída con el WhisperX de JARVIS."""
    from jarvis import MODELOS, proceso, wav16k

    t = wav.with_name(f"{wav.stem}.16k.wav")
    wav16k(wav, t)
    try:
        d = proceso("transcribir.py", [str(t)], {"modelos": str(MODELOS), "alineador": "voxpopuli-es", "terminos": [], "cifras_en_letra": True})
    finally:
        t.unlink(missing_ok=True)
    Path(f"{wav}.palabras.json").write_text(json.dumps([[p["text"], round(p["start"], 3), round(p["end"], 3)] for p in d["words"]], ensure_ascii=False), "utf8")


def voces(c: dict, hasta: list[str]) -> None:
    from voz import pedir

    faltan = []
    for p in c["planos"]:
        d = p.get("dice")
        if not d:
            continue
        q = c["personajes"][d["quien"]]
        d.setdefault("voz", f"voces/{p['id']}-{d['quien']}.wav")
        f, m = RAIZ / d["voz"], hashlib.sha1(f"{q['voz']}\n{d['texto']}".encode()).hexdigest()
        marca = Path(f"{f}.pedido")
        if p["id"] in hasta and not (f.is_file() and Path(f"{f}.palabras.json").is_file() and (not marca.is_file() or marca.read_text() == m)):
            faltan.append((f, q["voz"], d["texto"], m))
    if not faltan:
        return
    print(f"{len(faltan)} voces…", flush=True)
    (RAIZ / "voces").mkdir(exist_ok=True)
    ts = [(x, pedir("/api/voz/generar", {"voz": x[1], "texto": x[2], "salida": str(x[0].resolve())})) for x in faltan]
    for (f, voz, texto, m), t in ts:
        while t.get("estado") in ("en-fila", "generando"):
            time.sleep(1)
            t = pedir(f"/api/voz/trabajos/{t['id']}?esperar=20")
        if t.get("estado") == "error" or not f.is_file():
            sys.exit(f"✗ la voz de «{texto[:50]}» no salió: {t.get('error')}")
        if not Path(f"{f}.palabras.json").is_file():  # el motor no dio el segundo de cada palabra: se oye
            oir(f)
        Path(f"{f}.pedido").write_text(m)


# ------------------------------------------------------------------------------------------------ 4. el movimiento
def cine(*args) -> int:
    from jarvis import jarvis

    return jarvis(str(CINE), *map(str, args), cwd=str(RAIZ)).returncode


def motor() -> dict:
    from jarvis import jarvis

    r = jarvis(str(CINE), "revisar", capture_output=True, text=True, encoding="utf8", errors="replace")
    try:
        return json.loads(r.stdout.strip().splitlines()[-1])
    except (ValueError, IndexError):
        return {"listo": False, "por_que": (r.stderr or "").strip()[-200:]}


def de_google(c: dict, ps: list[dict], modelo: str, res: str, tope: str) -> str:
    """
    Con Gemini, todos los planos (primero los `fuerte`): es el que mejor actúa. Los que no alcanzan en estas horas se quedan
    en la fila de JARVIS y salen solos cuando le vuelve el uso; devuelve a qué hora. Con Flow o Vids, que gastan créditos,
    solo los `fuerte`. Quien habla dice su frase en el clip, con su boca.
    """
    from voz import pedir

    gemini = "gemini" in modelo.lower()
    ps = [p for p in ps if (gemini or p.get("fuerte")) and not (RAIZ / f"clips/{p['id']}.mp4").is_file()]
    ps.sort(key=lambda p: not p.get("fuerte"))
    vivos = {}
    for p in ps:
        d = p.get("dice") if p.get("habla") else None
        q = c["personajes"].get((d or {}).get("quien"), {})
        dice = (f' Then says, in Latin American Spanish with perfect lip sync, only this line and only once, with a {q.get("habla") or "natural"} voice: "{d["texto"]}". Clean voice, very quiet background.' if d
                else " Natural sound effects only, no dialogue.")
        x = {"tipo": "video", "modelo": modelo, "formato": "16:9" if c.get("formato") == "horizontal" else "9:16", "primerCuadro": str((RAIZ / f"cuadros/{p['id']}.jpg").resolve()),
             "salida": str((RAIZ / f"clips/{p['id']}.mp4").resolve()), "prompt": f"{str(p.get('pasa') or '').strip()}{dice} Original characters, all adults. {ACTUA.get(c.get('estilo', 'real'), '')} No music, no subtitles, no text on screen."}
        if p.get("tomas"):
            x.pop("primerCuadro")
            x["referencias"], x["prompt"] = escenas.pedido(c, p, ACTUA.get(c.get("estilo", "real"), ""), RAIZ)
        x |= {"espera": True} if gemini else {}
        x |= {"resolucion": res} if res else {}
        x |= {"tope": int(tope)} if tope else {}
        try:
            vivos[p["id"]] = pedir("/api/flow/generar", x)
        except SystemExit as e:
            print(f"  {p['id']}: {e}", flush=True)
    luego = lambda t: t.get("vuelve", 0) / 1000 > time.time() + 600  # noqa: E731  (menos es un clip que tarda: se recoge enseguida)
    while vivos and not all(map(luego, vivos.values())):
        time.sleep(2)
        for i, t in list(vivos.items()):
            vivos[i] = t = pedir(f"/api/flow/trabajos/{t['id']}?esperar={15 if t.get('estado') == 'generando' else 0}")
            if t["estado"] in ("lista", "error"):
                del vivos[i]
                print(f"  {i}: {'✓' if t['estado'] == 'lista' else str(t.get('error'))[:200]}", flush=True)
    return time.strftime("%H:%M", time.localtime(min(t["vuelve"] for t in vivos.values()) / 1000)) if vivos else ""


def lo_que_trae(c: dict, pl: list[dict]) -> None:
    """Un clip de Google viene con su sonido y, si alguien habla, con su voz: se usa eso, cortado a donde habla."""
    from jarvis import ffmpeg

    for p in pl:
        f = RAIZ / p["clip"]
        if not f.is_file() or Path(f"{f}.huella").is_file():
            continue
        w = RAIZ / "voces" / f"clip-{f.stem}.wav"
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type:format=duration", "-of", "json", str(f)], capture_output=True, text=True)
        info = json.loads(r.stdout or "{}")
        largo = float(info.get("format", {}).get("duration", 0))
        if not any(x.get("codec_type") == "audio" for x in info.get("streams", [])):
            continue
        w.parent.mkdir(exist_ok=True)
        if not w.is_file():
            ffmpeg("-i", str(f), "-vn", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", str(w))
        d = p.get("dice")
        if p.get("tomas"):
            ps = Path(f"{w}.palabras.json")
            if not ps.is_file():
                oir(w)
            p["_trozos"] = escenas.partir(c, p, w, json.loads(ps.read_text("utf8")), con_tono, RAIZ, largo)
            continue
        if not (d and p.get("habla")):
            p.setdefault("lento", 1.0)
            p["suena"] = {"de": f"voces/{w.name}", "volumen": 0.8}
            p.pop("sonidos", None)
            continue
        ps = Path(f"{w}.palabras.json")
        if not ps.is_file():
            oir(w)
        o = json.loads(ps.read_text("utf8"))
        n = lambda t: re.sub(r"[^a-zñ ]", "", t.lower().translate(str.maketrans("áéíóúü", "aeiouu"))).split()  # noqa: E731
        dichas, suyas = set(n(d["texto"])), [x for x in o if n(x[0])]
        if len(dichas & {y for x in suyas for y in n(x[0])}) < len(dichas) * 0.55:
            print(f"  ⚠ {p['id']}: en el clip no se oye su frase; va con la voz de JARVIS en su boca. Si se ve mal, borra {p['clip']} y repite", flush=True)
            continue
        p["desde"] = max(0.0, round(suyas[0][1] - p.get("antes", 0.35), 2))
        p["dura"] = round(min(largo - 0.05, suyas[-1][2] + p.get("despues", 0.45)) - p["desde"], 2)
        d.update(voz=f"voces/{con_tono(w, float(c['personajes'][d['quien']].get('tono') or 0)).name}", en_clip=True)
        p["habla"] = False


def con_tono(w: Path, tono: float) -> Path:
    """La voz del clip, más aguda o más grave (en semitonos, con el tamaño de la garganta) y a la misma velocidad, para que la boca case."""
    from jarvis import ffmpeg

    if not tono:
        return w
    f, k = w.with_name(f"{w.stem}-t{tono:g}.wav"), 2 ** (tono / 12)
    if not f.is_file():
        ffmpeg("-i", str(w), "-af", f"asetrate={round(48000 * k)},aresample=48000,atempo={1 / k:.6f}", "-c:a", "pcm_s16le", str(f))
        Path(f"{f}.palabras.json").write_bytes(Path(f"{w}.palabras.json").read_bytes())
    return f


def hz(wavs: list[tuple[Path, float, float]]) -> float:
    """El tono de una voz: la mitad de sus sílabas suena por encima y la mitad por debajo."""
    try:
        import numpy as np
        import sonido
    except ImportError:  # sin esos programas en el sistema no se mide; el montaje sigue
        return 0.0

    r = []
    for f, a, b in wavs:
        x = sonido.leer(f)[int(a * sonido.SR) : int(b * sonido.SR)][::6]  # a 8 kHz
        for i in range(0, len(x) - 400, 160):
            y = x[i : i + 400] - x[i : i + 400].mean()
            if np.sqrt((y**2).mean()) < 0.02:
                continue
            q = np.correlate(y, y, "full")[399:]
            j = 22 + int(q[22:130].argmax())
            if q[j] > 0.5 * q[0] and q[j] > q[j - 1]:  # un pico de verdad, no el borde de un ruido
                r.append(8000 / j)
    return float(np.median(r)) if len(r) > 8 else 0.0


def voces_parecidas(c: dict, pl: list[dict]) -> None:
    """Dos personajes que suenan igual parecen uno: se mide el tono de cada quien en sus clips y se dice cuáles se confunden."""
    de = {}
    for p in pl:
        if (p.get("dice") or {}).get("en_clip"):
            f, a, b = RAIZ / p["dice"]["voz"], p["desde"], p["desde"] + p["dura"]
            de.setdefault(p["dice"]["quien"], []).extend((f, u, v) for _, u, v in json.loads(Path(f"{f}.palabras.json").read_text("utf8")) if a <= u and v <= b)
    t = sorted((v, k) for k, x in de.items() if (v := hz(x)))
    if t:
        print("  voces: " + " · ".join(f"{k} {v:.0f} Hz" for v, k in t), flush=True)
    for (a, x), (b, y) in zip(t, t[1:]):
        if b / a < 1.12:
            print(f"  ⚠ {x} y {y} suenan casi igual: pon en `personajes` \"tono\": -2 a {x} o \"tono\": 2 a {y} (semitonos, hasta 4) y repite", flush=True)


def mover(c: dict, ps: list[dict]) -> None:
    lista = []
    for p in ps:
        f = RAIZ / f"clips/{p['id']}.mp4"
        if p.get("tomas") and not f.is_file():
            sys.exit(f"✗ {p['id']} es una escena con «tomas»: la hace Google Gemini. Repite con --clips \"Google Gemini\"")
        if f.is_file() and not Path(f"{f}.huella").is_file():
            continue  # uno de Google o puesto a mano: ese vale
        alma = ACTUA.get(c.get("estilo", "real"), "")
        s = p["_seg"]
        lista.append({"imagen": str(RAIZ / f"cuadros/{p['id']}.jpg"), "salida": str(f), "formato": c.get("formato", "vertical"), "segundos": min(4.0, max(1.8, s)),
                      "vuelve": bool(p.get("vuelve")), "semilla": p.get("semilla", int(hashlib.sha1(p["id"].encode()).hexdigest()[:6], 16)), "pedido": f"{p['pasa'].strip()}{CALLA if p.get('habla') else ''} {alma}"})
    if not lista:
        return
    m = motor()
    if not m.get("listo"):
        sys.exit(f"✗ El motor de video de tu tarjeta no está listo: {m.get('por_que') or 'instálalo en Opciones → Tu tarjeta de video'}. Sin él, pide los clips con la línea Clips: (Gemini, Flow o Kie) y déjalos en clips/<id>.mp4.")
    (RAIZ / "revision").mkdir(exist_ok=True)
    f = RAIZ / "revision" / "mover.json"
    f.write_text(json.dumps(lista, ensure_ascii=False, indent=1), "utf8")
    print(f"El movimiento de {len(lista)} planos, en tu {m.get('tarjeta')}…", flush=True)
    if cine("mover", f):
        sys.exit("✗ se cortó el movimiento; repite el mismo comando y sigue donde quedó")


# ------------------------------------------------------------------------------------------------ todo
def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    c = leer()
    mal, ojo = comprobar(c)
    for o in ojo:
        print(f"⚠ {o}")
    if mal:
        sys.exit("✗ capitulo.json:\n  " + "\n  ".join(mal))
    pl = c["planos"]
    print(f"✓ bien: {len(pl)} planos, unos {int(c['_dura'] // 60)}:{int(c['_dura'] % 60):02d}")
    if "--revisa" in args:
        return
    ids = [p["id"] for p in pl]
    corte = opcion(args, "--hasta")
    if corte and corte not in ids:
        sys.exit(f"✗ no hay un plano {corte}")
    van = pl[: ids.index(corte) + 1] if corte else pl
    from momentos import Reloj, esperar_portada, hoja as hoja_video, pedir_portada

    reloj, desde = Reloj(RAIZ), time.time()
    echado = c.get("formato") == "horizontal"
    W, H = (1920, 1080) if echado else (1080, 1920)
    usa = {p.get("clip_de") or p["id"] for p in van}
    reloj.paso("elenco y cuadros…")
    dibujar(c, list(usa))
    hoja(c)
    if "--cuadros" in args:
        print("✓ cuadros: míralos en revision/cuadros.jpg; el que esté mal, bórralo de cuadros/, corrige su «cuadro» y repite")
        return
    marcado = next((p for p in pl if p.get("portada")), pl[0])
    de_fondo = None if corte else pedir_portada(RAIZ, "chatgpt", str(c.get("portada") or c["titulo"]),
                                                 "movie poster of an epic series, same characters, clothes and style as the references, dramatic cinematic light, the title at the top in elegant serif capitals",
                                                 str(marcado.get("cuadro") or " ".join(escenas.toma(t)[0] for t in marcado.get("tomas") or []) or c["linea"]), cuadro_de(marcado), horizontal=echado)
    reloj.paso("voces…")
    voces(c, [p["id"] for p in van])
    for p in pl:
        p["clip"] = f"clips/{p.get('clip_de') or p['id']}.mp4"
        p["_seg"] = escenas.LARGO if p.get("tomas") else float(p.get("dura") or 0) or len(p["dice"]["texto"].split()) / SE_DICE
    (RAIZ / "clips").mkdir(exist_ok=True)
    haz = [p for p in pl if p["id"] in usa and not p.get("clip_de")]
    modelo, vuelve = opcion(args, "--clips"), ""
    if modelo:
        reloj.paso(f"{modelo} actúa los planos…")
        vuelve = de_google(c, haz, modelo, opcion(args, "--resolucion"), opcion(args, "--tope"))
    if "gemini" in modelo.lower():
        if faltan := [p["id"] for p in haz if not (RAIZ / f"clips/{p['id']}.mp4").is_file()]:
            print(f"{len(haz) - len(faltan)} de {len(haz)} planos listos. Faltan: {', '.join(faltan)}.")
            if not vuelve:
                sys.exit("✗ Corrige el `cuadro` o el `pasa` de los que Gemini no aceptó y repite el mismo comando.")
            print(f"A Gemini se le acabó el uso de estas horas. JARVIS pide los que faltan solo, desde las {vuelve}, mientras esté abierto. Cuando estén, repite el mismo comando y se monta.")
            return
    else:
        reloj.paso("movimiento…")
        mover(c, haz)
    lo_que_trae(c, van)
    van = [q for p in van for q in p.pop("_trozos", [p])]
    c["planos"] = van + pl[len(pl) if not corte else ids.index(corte) + 1 :]
    corte = van[-1]["id"] if corte else ""
    voces_parecidas(c, van)
    for p in van:
        p["inserta"] = [{**x, "clip": f"clips/{x['de']}.mp4"} for x in p.get("inserta") or [] if (RAIZ / f"clips/{x['de']}.mp4").is_file()]
    con_motor = motor().get("listo", False)
    if not con_motor:
        for p in van:
            if p.pop("habla", None):
                print(f"  ⚠ {p['id']}: sin el motor de la tarjeta no se le mueve la boca; va con su voz encima", flush=True)
    (RAIZ / "revision").mkdir(exist_ok=True)
    f = RAIZ / "revision" / "montaje.json"
    f.write_text(json.dumps({k: v for k, v in c.items() if not k.startswith("_")}, ensure_ascii=False, indent=1), "utf8")
    salida = RAIZ / "out" / (f"borrador-{corte}.mp4" if corte else f"{RAIZ.name}.mp4")
    salida.parent.mkdir(exist_ok=True)
    from jarvis import jarvis

    reloj.paso("el montaje: bocas, letras, sonido y música…")
    orden = [str(SKILL / "scripts" / "montaje.py"), str(f), str(salida), *([corte] if corte else [])]
    r = jarvis(*orden, cwd=str(RAIZ)) if con_motor else subprocess.run([sys.executable, "-B", "-X", "utf8", *orden], cwd=str(RAIZ))
    if r.returncode:
        sys.exit("✗ no se pudo montar")
    if corte:
        print(f"✓ borrador: {salida}")
        return
    correr = lambda *x: subprocess.run([str(y) for y in x], check=True)  # noqa: E731
    reloj.paso("portada…")
    portada = RAIZ / "portada.png"
    ia = esperar_portada(RAIZ, de_fondo, desde, "el cuadro más fuerte", tope=150)
    if ia:
        portada.write_bytes(ia.read_bytes())
    else:
        f = RAIZ / "cuadros" / f"{marcado.get('clip_de') or marcado['id']}.jpg"
        correr("ffmpeg", "-nostdin", "-v", "error", "-y", *(["-i", f] if f.is_file() else ["-ss", 1, "-i", RAIZ / marcado["clip"], "-frames:v", 1]), portada)
    if not echado:
        correr("node", BASE / "portada.mjs", salida, portada)
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", str(salida)], capture_output=True, text=True)
    correr("node", BASE / "comprobar.mjs", salida, "--duracion", f"{int(re.sub(r'[^0-9]', '', r.stdout) or 0) / 24:.6f}", "--fps", 24, "--tamano", f"{W}x{H}")
    reloj.listo(salida, [hoja_video(salida, RAIZ / "revision" / "hoja.png", cada=3, columnas=10), portada])


if __name__ == "__main__":
    main()
