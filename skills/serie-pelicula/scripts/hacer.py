"""
Un capítulo entero en un comando, de fondo: de `capitulo.json` (lo único que escribe el agente) al video con su portada.

    python -B -X utf8 <skill>/scripts/hacer.py --revisa      solo revisa el guion (un segundo): dice todo lo que falla y cuánto dura
    python -B -X utf8 <skill>/scripts/hacer.py --cuadros     el elenco y los cuadros, y su hoja en revision/cuadros.jpg
    python -B -X utf8 <skill>/scripts/hacer.py --hasta 02c   todo, pero solo hasta ese plano: para ver el principio ya terminado
    python -B -X utf8 <skill>/scripts/hacer.py               todo lo que falte y el capítulo
    --clips "<modelo>" --resolucion <r> --tope <n>   los planos con `"fuerte": true` se piden a ese modelo de Google (la línea `Clips:`)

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
CALLA = " The lips stay closed. The face keeps the same features. The camera is almost still, slight handheld sway."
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
        mal.append("un capítulo tiene al menos 6 planos")
    if len(set(ids)) != len(ids):
        mal.append(f"hay planos con el mismo id: {', '.join(sorted({str(i) for i in ids if ids.count(i) > 1}))}")
    narra = dicho = quietos = 0
    total = 0.0
    for p in pl:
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
        if m.get("desde") not in ids or m.get("tipo") not in MUSICA:
            mal.append(f"musica: «{m.get('desde')} · {m.get('tipo')}» no vale; los tipos son {', '.join(sorted(MUSICA))}")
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
        if p.get("clip_de") or p["id"] not in hasta:
            continue
        refs = [ficha(k) for k in [*(p.get("quienes") or []), *([p["lugar"]] if p.get("lugar") in lug else [])]]
        quien = " ".join(f"The person of reference image {i} is {k}, same face, hair and clothes." for i, k in enumerate(p.get("quienes") or [], 1))
        xs.append((RAIZ / "cuadros" / f"{p['id']}.jpg", f"One single movie frame. {p['cuadro']}. {quien} Dynamic composition, action already happening, hair and clothes in motion", refs[:4]))
    tanda(xs, "cuadros")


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
            from jarvis import transcribir, wav16k

            w = f.with_suffix(".16k.wav")
            wav16k(f, w)
            r = transcribir(w)
            w.unlink(missing_ok=True)
            ps = [[x["word"], x["start"], x["end"]] for s in r.get("segments", []) for x in s.get("words", []) if "start" in x]
            Path(f"{f}.palabras.json").write_text(json.dumps(ps, ensure_ascii=False), "utf8")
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


def de_google(c: dict, ps: list[dict], modelo: str, res: str, tope: str) -> None:
    """Los planos `fuerte`, con Gemini, Flow o Vids. El que no salga lo hace la tarjeta."""
    from voz import pedir

    ps = [p for p in ps if p.get("fuerte") and not (RAIZ / f"clips/{p['id']}.mp4").is_file()]
    vivos = []
    for p in ps:
        d = {"tipo": "video", "modelo": modelo, "formato": "16:9" if c.get("formato") == "horizontal" else "9:16", "primerCuadro": str((RAIZ / f"cuadros/{p['id']}.jpg").resolve()),
             "salida": str((RAIZ / f"clips/{p['id']}.mp4").resolve()), "prompt": f"{p['pasa']} {ACTUA.get(c.get('estilo', 'real'), '')} No music, no subtitles, no text on screen."}
        d |= {"resolucion": res} if res else {}
        d |= {"tope": int(tope)} if tope else {}
        try:
            vivos.append((p, pedir("/api/flow/generar", d)))
        except SystemExit as e:
            print(f"  {p['id']}: {e}; lo hace la tarjeta", flush=True)
    fin = time.time() + 40 * 60
    while vivos and time.time() < fin:
        for x in list(vivos):
            p, t = x
            t = pedir(f"/api/flow/trabajos/{t['id']}?esperar=15") if t.get("estado") in ("en-fila", "generando") else t
            if t.get("estado") in ("lista", "error"):
                vivos.remove(x)
                print(f"  {p['id']}: {'✓ de Google' if t['estado'] == 'lista' else str(t.get('error'))[:140] + '; lo hace la tarjeta'}", flush=True)


def mover(c: dict, ps: list[dict]) -> None:
    lista = []
    for p in ps:
        f = RAIZ / f"clips/{p['id']}.mp4"
        if f.is_file() and not Path(f"{f}.huella").is_file():
            continue  # uno de Google o puesto a mano: ese vale
        alma = ACTUA.get(c.get("estilo", "real"), "")
        s = p["_seg"]
        lista.append({"imagen": str(RAIZ / f"cuadros/{p['id']}.jpg"), "salida": str(f), "formato": c.get("formato", "vertical"), "segundos": 2.4 if p.get("habla") else min(4.0, max(1.8, s)),
                      "vuelve": bool(p.get("habla")), "semilla": p.get("semilla", int(hashlib.sha1(p["id"].encode()).hexdigest()[:6], 16)), "pedido": f"{p['pasa'].strip()}{CALLA if p.get('habla') else ''} {alma}"})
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
                                                 str(marcado.get("cuadro") or c["linea"]), [RAIZ / "cuadros" / f"{marcado.get('clip_de') or marcado['id']}.jpg"], horizontal=echado)
    reloj.paso("voces…")
    voces(c, [p["id"] for p in van])
    for p in pl:
        p["clip"] = f"clips/{p.get('clip_de') or p['id']}.mp4"
        p["_seg"] = float(p.get("dura") or 0) or len(p["dice"]["texto"].split()) / SE_DICE
    (RAIZ / "clips").mkdir(exist_ok=True)
    haz = [p for p in pl if p["id"] in usa and not p.get("clip_de")]
    if modelo := opcion(args, "--clips"):
        de_google(c, haz, modelo, opcion(args, "--resolucion"), opcion(args, "--tope"))
    reloj.paso("movimiento…")
    mover(c, haz)
    (RAIZ / "revision").mkdir(exist_ok=True)
    f = RAIZ / "revision" / "montaje.json"
    f.write_text(json.dumps({k: v for k, v in c.items() if not k.startswith("_")}, ensure_ascii=False, indent=1), "utf8")
    salida = RAIZ / "out" / (f"borrador-{corte}.mp4" if corte else f"{RAIZ.name}.mp4")
    salida.parent.mkdir(exist_ok=True)
    from jarvis import jarvis

    reloj.paso("el montaje: bocas, letras, sonido y música…")
    if jarvis(str(SKILL / "scripts" / "montaje.py"), str(f), str(salida), *([corte] if corte else []), cwd=str(RAIZ)).returncode:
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
        correr("ffmpeg", "-nostdin", "-v", "error", "-y", "-i", RAIZ / "cuadros" / f"{marcado.get('clip_de') or marcado['id']}.jpg", portada)
    if not echado:
        correr("node", BASE / "portada.mjs", salida, portada)
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", str(salida)], capture_output=True, text=True)
    correr("node", BASE / "comprobar.mjs", salida, "--duracion", f"{int(re.sub(r'[^0-9]', '', r.stdout) or 0) / 24:.6f}", "--fps", 24, "--tamano", f"{W}x{H}")
    reloj.listo(salida, [hoja_video(salida, RAIZ / "revision" / "hoja.png", cada=3, columnas=10), portada])


if __name__ == "__main__":
    main()
