"""
Una novela animada entera en un comando, de fondo: de momentos.json (lo único que escribe el agente) a out/<carpeta>.mp4
con su portada y su hoja. ChatGPT dibuja el elenco y el primer cuadro de cada escena, Google Gemini los anima con sus
voces, y aquí se cortan, se subtitulan y se mezclan con FFmpeg: sin Chrome, el montaje tarda un par de minutos.

    python -B -X utf8 <skill>/scripts/hacer.py --revisa     solo revisa momentos.json (un segundo): dice todo lo que falla
    python -B -X utf8 <skill>/scripts/hacer.py --cuadros    el elenco y los cuadros, y su hoja en revision/cuadros.jpg
    python -B -X utf8 <skill>/scripts/hacer.py              todo: lo que falte de lo anterior, los clips y el video
    --imagenes <con>   `chatgpt` o un modelo de Flow (la línea `Imágenes:`); sin ella, ChatGPT
    --clips "<modelo>" --resolucion <r> --tope <n>   con qué se animan (la línea `Clips:`); sin ella, Google Gemini

Lo hecho no se repite: un cuadro o un clip solo se pide otra vez si se borra su archivo o cambia lo que se pidió. La
novela sale completa o no sale: si a Gemini se le acabó el uso o no quiso una escena, `hacer.py` para, y dice a qué hora
repetirlo o qué cambiar (si está lleno, se le espera hasta 80 min). Si Gemini contesta «third-party content», se le pide otra vez dicho de otra forma (`_suave`).

En orden: 1) comprueba; 2) elenco y cuadros; 3) clips; 4) oye cada clip, lo empareja con su `dice` y lo corta a lo que se
habla; 5) subtítulos, efectos y música; 6) la portada de primer cuadro, comprobar y la hoja.
"""

import difflib
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = (Path(os.environ["JARVIS_SKILLS"]) if os.environ.get("JARVIS_SKILLS") else SKILL.parent) / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
import musica  # noqa: E402
from momentos import Reloj, con_imagenes, esperar_portada, guardar, hoja, leer, normal, opcion, parar, pedir_portada  # noqa: E402

RAIZ = Path.cwd()
FPS = 30
SR = 48000
TAMANO = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
GEMINI = "Google Gemini"
# Lo que contesta cuando tiene demasiada gente, cada cuánto se le vuelve a pedir y hasta cuándo.
LLENO = r"lleno|high traffic|full capacity|en este momento"
VUELVE, ESPERA_LLENO = 11 * 60, 4 * 3600
# Lo que cabe dicho con calma en un clip de 10 s, y lo menos: con menos, medio clip va callado.
PALABRAS_CLIP = (6, 18)
CIERRE = 16
# 3 y el cierre son unos 35 s. De los de 52 a 73 s, solo de 1 a 3 de cada 100 llegaron al final (TikTok Studio, 30 dic 2026).
ESCENAS = (3, 4)
CORTE = "HARD CUT"
# Cada escena entra poco antes de su primera palabra y acaba poco después de la última: ahí se pierde a quien mira.
ANTES, DESPUES, MINIMO = 0.18, 0.45, 2.2
SE_DICE = 2.9  # palabras por segundo, para estimar

ESTILO = ("High-end 3D animated film still, original characters with rounded cube-shaped heads (a soft beveled cube, clearly square face) "
          "and small sturdy bodies with real arms, hands and fingers, big expressive eyes with detailed irises and eyelids, thick eyebrows, "
          "soft skin, detailed hair strands and real fabric textures, warm cinematic lighting, shallow depth of field")
MARIONETAS = ("Photograph of a handmade stop-motion puppet film set: the characters are real physical puppets, their heads are hand-carved painted "
              "wooden cubes with soft rounded edges and visible brush strokes, glossy glass eyes, hair of thick wool yarn, clothes of real knitted wool, "
              "felt and denim with visible stitches, small hands of modelling clay, a miniature handmade set with tiny props, warm practical lights, "
              "macro lens, shallow depth of field")
ESTILOS = {"": MARIONETAS, "marionetas": MARIONETAS, "pelicula": ESTILO}
CUADRO = ("The reference sheet only shows how the characters look: do not keep its framing or its grey background. Create a completely new movie frame "
          "in the same style and materials, with the same faces, hair and clothes. Keep every face away from the left and right edges and leave the bottom "
          "fifth free of important things. SCENE: ")
ACTUAN = "Expressive faces, precise lip sync, natural weight and gestures, hair and clothes move. No music, no subtitles, no text on screen."
ACENTO = "Everybody speaks natural Latin American Spanish"
# Lo que convierte una historia en un anuncio: quien mira lo huele y pasa. Va solo en el cierre.
# Cómo abre quien todavía no ha dicho nada: ahí se fue la mitad de la gente (segundo 2).
LENTO = re.compile(r"^((en|por) (mi|este|ese|un|el) (pueblo|barrio|ciudad|casa|calle)|cada (ano|vez que|dia|noche|manana)|(todos los|este|en) anos?( nuevo)?|habia una vez|erase|hola|hoy|ayer|un dia|resulta que|les (voy a|cuento|traigo)|te (voy a|cuento)|sabias que)\b")
VENTA = re.compile(r"\b(link|enlace|perfil|sigueme|siguenos|comenta|suscribete|descuento|plataforma|comision|comisiones|checkout|gratis|crea tu (cuenta|tienda))\b")
AJENO = re.compile(r"\b(pixar|disney|dreamworks|illumination|roblox|minecraft|lego|encanto|marvel|nintendo|netflix)\b", re.I)


def palabras(texto: str) -> list[str]:
    return texto.replace("*", "").split()


def lineas(e: dict) -> list[tuple[str, str]]:
    """`dice`: ["nico: Mi abuela…", …] → [(quién, texto)]."""
    salida = []
    for x in e.get("dice") or []:
        quien, _, texto = str(x).partition(":")
        salida.append((quien.strip(), texto.strip()))
    return salida


def correr(*comando, **kw):
    r = subprocess.run([str(c) for c in comando], capture_output=True, text=True, encoding="utf-8", errors="replace", **kw)
    if r.returncode:
        sys.exit(f"✗ falló {Path(str(comando[0])).name}: {(r.stderr or r.stdout)[-900:]}")
    return r


# ---------------------------------------------------------------------------------------------- 1. revisar
def comprobar(m: dict) -> list[str]:
    mal = []
    elenco, escenas = m.get("elenco") or {}, m.get("escenas") or []
    if not str(m.get("titulo") or "").strip():
        mal.append("falta «titulo»")
    if not 2 <= len(elenco) <= 4:
        mal.append(f"el elenco es de 2 a 4 personajes (hay {len(elenco)})")
    for k, p in elenco.items():
        if len(str(p.get("se_ve") or "").split()) < 8:
            mal.append(f"elenco.{k}: «se_ve» en inglés con edad, cara, pelo y ropa (es lo que lo hace igual en todas)")
        if not p.get("habla"):
            mal.append(f"elenco.{k}: falta «habla» en inglés (warm lively young male voice)")
        if not p.get("voz"):
            mal.append(f"elenco.{k}: falta «voz», la de JARVIS para cuando no hay clip (local:conversa-andres)")
    if not ESCENAS[0] <= len(escenas) <= ESCENAS[1]:
        mal.append(f"van de {ESCENAS[0]} a {ESCENAS[1]} escenas (hay {len(escenas)})")
    if len(palabras(str(m.get("arranque") or ""))) < 4:
        mal.append("falta «arranque»: qué cosa rara se ve ya pasando en el primer segundo (la mujer de dos palmos, parada junto a unas tijeras de su tamaño). El «cuadro» de la escena 1 la enseña")
    primera = next((" ".join(normal(p) for p in palabras(t)) for _, t in lineas(escenas[0])), "") if escenas else ""
    if l := LENTO.search(primera):
        mal.append(f"la primera frase abre con «{l.group(0)}», y en el segundo 2 ya se fue la mitad: empieza por lo raro («Me encojo con cada favor»); el dónde y el cuándo, después")
    if m.get("musica", "comedia") not in musica.GRABADAS:
        mal.append(f"no hay música «{m['musica']}»: {', '.join(musica.GRABADAS)}")
    for k, e in enumerate([*escenas, *([m["cierre"]] if m.get("cierre") else [])], 1):
        cierre = e is m.get("cierre")
        donde = "el cierre" if cierre else f"la escena {k}"
        for campo in ("cuadro", "accion", "dice"):
            if not e.get(campo):
                mal.append(f"{donde}: falta «{campo}»")
        dichas = lineas(e)
        if not cierre and e.get("accion") and not 1 <= str(e["accion"]).count(CORTE) <= 3:
            mal.append(f"{donde}: «accion» va en 2 a 4 tomas separadas por {CORTE}. (quien habla, el detalle, quien escucha); una sola toma de 10 s cansa")
        for quien, texto in dichas:
            if quien not in elenco:
                mal.append(f"{donde}: «{quien}» no está en el elenco")
            limpio = texto.replace("*", "")
            if limpio and limpio not in str(e.get("accion") or ""):
                mal.append(f"{donde}: «accion» tiene que llevar entre comillas lo que dice {quien}, igual que en «dice»: {limpio}")
        n = sum(len(palabras(t)) for _, t in dichas)
        if dichas and not PALABRAS_CLIP[0] <= n <= PALABRAS_CLIP[1]:
            mal.append(f"{donde} dice {n} palabras: en un clip de 10 s caben de {PALABRAS_CLIP[0]} a {PALABRAS_CLIP[1]}")
        if cierre and n > CIERRE:
            mal.append(f"el cierre dice {n} palabras: {CIERRE} como mucho; la gente se va cuando la historia acaba")
        todo = " ".join(normal(p) for _, t in dichas for p in palabras(t))
        if not cierre and (v := VENTA.search(todo)):
            mal.append(f"{donde}: «{v.group(0)}» es del cierre; antes solo se cuenta la historia")
        if a := AJENO.search(f"{e.get('cuadro')} {e.get('accion')}"):
            mal.append(f"{donde}: «{a.group(0)}» es de otra marca; di cómo se ve, sin nombrarla")
        for s in e.get("suena") or []:
            if s.get("como") not in SONIDOS:
                mal.append(f"{donde}: no hay sonido «{s.get('como')}»: {', '.join(SONIDOS)}")
            elif s.get("palabra") and normal(s["palabra"]) not in [normal(p) for _, t in dichas for p in palabras(t)]:
                mal.append(f"{donde}: nadie dice «{s['palabra']}» (suena)")
    if not m.get("cierre"):
        mal.append("falta «cierre»: ahí se presenta la app, y solo ahí")
    return mal


# ---------------------------------------------------------------------------------------------- 2. las imágenes
def dibujar(m: dict, con: str, reloj) -> None:
    """El elenco y, con él de referencia, el primer cuadro de cada escena. De tres en tres."""
    import portada_ia
    horizontal = m.get("formato") == "horizontal"
    # Uno de los nuestros por su nombre, o el que describa el agente.
    pedido = str(m.get("estilo") or "").strip()
    estilo = ESTILOS.get(pedido.lower(), pedido).rstrip(".")
    hoja_elenco = RAIZ / "personajes" / "elenco.jpg"
    # El mismo elenco sirve para otra parte: si está en la carpeta de todas las novelas, se trae de ahí.
    if m.get("elenco_de") and not hoja_elenco.is_file():
        suya = RAIZ.parent / str(m["elenco_de"]) / "personajes" / "elenco.jpg"
        if not suya.is_file():
            sys.exit(f"✗ elenco_de: no está {suya}")
        hoja_elenco.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(suya, hoja_elenco)

    def una(salida: Path, pedido: str, refs: list[Path], echado: bool) -> str:
        salida.parent.mkdir(parents=True, exist_ok=True)
        if con == "chatgpt":
            import imagen_chatgpt
            return imagen_chatgpt.una(salida, pedido, refs, echado)
        crudo = salida.with_suffix(".crudo.jpg")
        gasto = portada_ia.con_flow(con, pedido + ". No text, no logos, no watermarks, no borders.", refs, echado, crudo)
        w, h = (1920, 1080) if echado else (1080, 1920)
        portada_ia.ffmpeg("-i", str(crudo), "-frames:v", "1", "-vf", f"scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h}", "-q:v", "2", str(salida))
        crudo.unlink(missing_ok=True)
        return f"✓ {salida.name} ({gasto})"

    def con_paciencia(salida: Path, pedido: str, refs: list[Path], echado: bool) -> str | None:
        for vez in range(2):
            try:
                reloj_decir(una(salida, pedido, refs, echado))
                return None
            except Exception as err:  # se repite una vez: ChatGPT a veces no entrega
                por = str(err)
        return f"{salida.name}: {por}"

    def reloj_decir(texto: str) -> None:
        print("  " + texto, flush=True)

    if not hoja_elenco.is_file():
        reloj.paso("el elenco…")
        quienes = " ".join(f"({i}) {k.upper()}, {str(p['se_ve']).strip().rstrip('.')}." for i, (k, p) in enumerate(m["elenco"].items(), 1))
        mal = con_paciencia(hoja_elenco, f"{estilo}. CHARACTER LINEUP SHEET on a plain light grey studio background: the characters stand side by side, full body, "
                            f"front view, same scale, neutral friendly expression, well separated. From left to right: {quienes}", [], True)
        if mal:
            sys.exit(f"✗ el elenco no salió: {mal}")
    faltan = [e for e in todas(m) if not cuadro(e).is_file()]
    if faltan:
        reloj.paso(f"{len(faltan)} cuadros, con {'ChatGPT' if con == 'chatgpt' else con}…")
        with ThreadPoolExecutor(3) as grupo:
            mal = [x for x in grupo.map(lambda e: con_paciencia(cuadro(e), f"{CUADRO}{str(e['cuadro']).strip().rstrip('.')}. {estilo}", [hoja_elenco], horizontal), faltan) if x]
        if mal:
            sys.exit("✗ no salieron estos cuadros (repite el mismo comando: hace solo los que faltan):\n  " + "\n  ".join(mal))
    fotos = [cuadro(e) for e in todas(m)]
    lista = RAIZ / "revision" / "cuadros.txt"
    lista.parent.mkdir(exist_ok=True)
    lista.write_text("".join(f"file '{f.resolve().as_posix()}'\nduration 1\n" for f in fotos), encoding="utf-8", newline="\n")
    correr("ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lista, "-vf",
           f"scale={480 if horizontal else 300}:-1,tile={len(fotos)}x1:padding=4", "-frames:v", "1", "-q:v", "3", RAIZ / "revision" / "cuadros.jpg")


def todas(m: dict) -> list[dict]:
    return [*m["escenas"], m["cierre"]]


def cuadro(e: dict) -> Path:
    return RAIZ / "cuadros" / f"esc-{e['_n']:02d}.jpg"


def clip(e: dict) -> Path:
    return RAIZ / "clips" / f"esc-{e['_n']:02d}.mp4"


# ---------------------------------------------------------------------------------------------- 3. los clips
def pedido_de(m: dict, e: dict, vez: int = 0) -> str:
    accion = " ".join(str(e["accion"]).split())
    quienes = list(dict.fromkeys(q for q, _ in lineas(e)))
    voces = "; ".join(f"{str(m['elenco'][q].get('es') or q)}: {m['elenco'][q]['habla']}" for q in quienes)
    if vez:
        accion = _suave(m, accion)
        voces = _suave(m, voces)
    if CORTE in accion:
        accion = "Edited like real cinema: several different shots with hard cuts between them; the same characters, clothes, light and place in every shot. " + accion
    return f"{accion} {ACENTO}{', ' + m['acento'] if m.get('acento') else ''}. Voices: {voces}. {ACTUAN}"


def _suave(m: dict, texto: str) -> str:
    """Los nombres propios, por cómo es cada uno: con ellos, Gemini a veces cree que son personajes de alguien."""
    for k, p in m["elenco"].items():
        if p.get("es"):
            texto = re.sub(rf"\b{re.escape(k)}\b(?=[^\"“”«»]*(?:[\"“«][^\"“”«»]*[\"”»][^\"“”«»]*)*$)", str(p["es"]), texto, flags=re.I)
    return texto


def vuelve_gemini() -> float:
    """Cuándo le vuelve el uso a la primera cuenta con Gemini (segundos), o 0 si ninguna lo tiene o ya hay."""
    from voz import pedir
    hasta = [c["descansaGemini"]["hasta"] / 1000 for c in pedir("/api/flow").get("cuentas") or [] if c.get("descansaGemini") and (c.get("gemini") or {}).get("video") is not False]
    return min(hasta) if hasta else 0


def animar(m: dict, modelo: str, resolucion: str, tope: int, reloj) -> None:
    """Todos los clips que falten, pedidos seguidos: JARVIS los pone en fila con las cuentas que haya."""
    from voz import pedir
    faltan = [e for e in todas(m) if not clip(e).is_file()]
    if not faltan:
        return
    (RAIZ / "clips").mkdir(exist_ok=True)
    reloj.paso(f"{len(faltan)} clips con {modelo}…")

    def mandar(e: dict, vez: int = 0) -> dict:
        d = {"tipo": "video", "modelo": modelo, "formato": "16:9" if m.get("formato") == "horizontal" else "9:16", "primerCuadro": str(cuadro(e).resolve()),
             "salida": str(clip(e).resolve()), "prompt": pedido_de(m, e, vez), "tope": tope}
        if resolucion:
            d["resolucion"] = resolucion
        try:
            return {**pedir("/api/flow/generar", d), "vez": vez}
        except SystemExit as err:
            return {"estado": "error", "error": str(err), "vez": vez}

    vivos = {e["_n"]: (e, mandar(e)) for e in faltan}
    empezo, hasta = time.time(), time.time() + 45 * 60
    while vivos and time.time() < hasta:
        for n, (e, t) in list(vivos.items()):
            if t.get("espera"):
                if time.time() < t["espera"]:
                    continue
                t = mandar(e, t["vez"])
            if t.get("estado") in ("en-fila", "generando"):
                t = {**pedir(f"/api/flow/trabajos/{t['id']}?esperar=20"), "vez": t["vez"]}
            if t.get("estado") == "lista":
                print(f"  ✓ escena {n} animada", flush=True)
                del vivos[n]
            elif t.get("estado") == "error":
                if t["vez"] < 2 and re.search(r"third-party|terceros|sin video", str(t.get("error"))):
                    vivos[n] = (e, mandar(e, t["vez"] + 1))
                    continue
                # Lleno no es que no: pasa a ratos, y una novela quieta pierde lo que la hace buena. Se espera y se pide otra vez.
                if re.search(LLENO, str(t.get("error")), re.I) and time.time() - empezo < ESPERA_LLENO:
                    if not any(x.get("espera") for _, x in vivos.values()):
                        print(f"  Gemini está lleno: se vuelve a pedir en {VUELVE // 60} minutos", flush=True)
                    vivos[n] = (e, {**t, "estado": "lleno", "espera": time.time() + VUELVE})
                    hasta = max(hasta, time.time() + VUELVE + 40 * 60)
                    continue
                print(f"  ⚠ escena {n} sin animar: {str(t.get('error'))[:200]}", flush=True)
                del vivos[n]
            else:
                vivos[n] = (e, t)
        if vivos and all(t.get("espera") for _, t in vivos.values()):
            time.sleep(15)
    for n in vivos:
        print(f"  ⚠ escena {n}: el clip no llegó a tiempo", flush=True)


def completa(m: dict) -> None:
    """Nunca con imágenes quietas ni zooms: el dueño lo prohibió (29 dic). O va completa, o se dice qué falta y se para."""
    faltan = [e["_n"] for e in todas(m) if not clip(e).is_file() and not (RAIZ / "tarjeta" / f"esc-{e['_n']:02d}.mp4").is_file()]
    if not faltan:
        return
    v = vuelve_gemini()
    que = (f"A Gemini le vuelve el uso el {time.strftime('%d/%m a las %H:%M', time.localtime(v + 60))}: repite este mismo comando desde entonces (si es del piloto, él te avisa)." if v > time.time()
           else "Cambia la «accion» o el «cuadro» de las que Gemini no quiso y repite este mismo comando.")
    sys.exit(f"✗ Faltan {len(faltan)} escenas por animar ({', '.join(map(str, faltan))}) y el video no se arma incompleto. {que} Lo hecho queda. "
             "No las cambies por imágenes quietas ni por zooms: termina el turno y dile al usuario a qué hora sale.")


def con_la_tarjeta(m: dict, reloj) -> None:
    """Las escenas que Google no animó: si el motor de video de la tarjeta está instalado, les da movimiento él (`tarjeta/esc-NN.mp4`)."""
    from jarvis import jarvis
    cine = BASE / "cine" / "cine.py"
    faltan = [e for e in todas(m) if not clip(e).is_file()]
    if not faltan or not cine.is_file():
        return
    try:
        if jarvis(str(cine), "falta", capture_output=True, text=True).stdout.strip() != "0":
            return
    except SystemExit:  # sin el Python de JARVIS
        return
    reloj.paso(f"{len(faltan)} escenas, en tu tarjeta de video…")
    (RAIZ / "tarjeta").mkdir(exist_ok=True)
    # Sin lo que dicen: la voz es la de JARVIS, y escrito en el pedido el modelo pinta letras.
    lista = [{"imagen": str(cuadro(e).resolve()), "salida": str((RAIZ / "tarjeta" / f"esc-{e['_n']:02d}.mp4").resolve()), "segundos": 4,
              "formato": m.get("formato") or "vertical", "semilla": 40 + e["_n"],
              "pedido": re.sub(r"[\"“«][^\"”»]*[\"”»]", "", " ".join(str(e["accion"]).split())) + " Expressive faces and hands, hair and clothes move, high-end 3D animated film, fluid motion."} for e in faltan]
    f = RAIZ / "revision" / "tarjeta.json"
    f.parent.mkdir(exist_ok=True)
    f.write_text(json.dumps(lista, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
    if jarvis(str(cine), "mover", str(f)).returncode:
        print("  ⚠ tu tarjeta no pudo con todas", flush=True)


# ---------------------------------------------------------------------------------------------- 4. lo que se oye
def de_tarjeta(m: dict, e: dict, ancho: int, alto: int, reloj) -> tuple[Path, list]:
    """Una escena que animó la tarjeta de video, con las voces de JARVIS. Devuelve el video y sus palabras."""
    import numpy as np
    from scipy.io import wavfile
    from voz_frases import decir
    frases = [{"texto": t, "voz": m["elenco"][q]["voz"], "tono": float(m["elenco"][q].get("tono", 1)), "ritmo": 1.12, "junta": k > 0, "animo": None}
              for k, (q, t) in enumerate(lineas(e))]
    partes = decir(RAIZ, frases, reloj)
    audio, ps, t = [np.zeros(int(0.2 * SR), np.float32)], [], 0.2
    for p in partes:
        ps += [(w, t + s, t + f) for w, s, f in p["palabras"]]
        audio += [p["audio"], np.zeros(int(0.16 * SR), np.float32)]
        t += len(p["audio"]) / SR + 0.16
    audio.append(np.zeros(int(0.5 * SR), np.float32))
    x = np.concatenate(audio)
    wav, salida = RAIZ / "revision" / f"voz-{e['_n']:02d}.wav", RAIZ / "revision" / f"tarjeta-{e['_n']:02d}.mp4"
    wavfile.write(wav, SR, (np.clip(x, -1, 1) * 32767).astype(np.int16))
    n = int(len(x) / SR * FPS)
    # Si no alcanza, vuelve por donde vino.
    correr("ffmpeg", "-nostdin", "-v", "error", "-y", "-i", RAIZ / "tarjeta" / f"esc-{e['_n']:02d}.mp4", "-i", wav, "-filter_complex",
           f"[0:v]split[a][b];[b]reverse[r];[a][r]concat=n=2:v=1,loop=-1:size=400,setpts=N/FRAME_RATE/TB,fps={FPS},scale={ancho}:{alto},format=yuv420p[v]", "-map", "[v]", "-map", "1:a",
           "-c:v", "libx264", "-crf", "16", "-preset", "veryfast", "-c:a", "aac", "-b:a", "192k", "-t", f"{n / FPS:.3f}", salida)
    return salida, ps


def largo(video: Path) -> float:
    r = correr("ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration", "-of", "csv=p=0", video)
    return float(r.stdout.strip().strip(",") or 0)


def oir(videos: dict[int, Path], reloj) -> dict[int, list[tuple[str, float, float]]]:
    """Las palabras de cada clip con su segundo. Todos juntos: el oído de JARVIS se carga una sola vez."""
    from voz import palabras as oidas
    carpeta = RAIZ / "fuentes" / "voz"
    carpeta.mkdir(parents=True, exist_ok=True)
    largos = {n: largo(v) for n, v in videos.items()}
    firma = [[n, v.stat().st_size, v.stat().st_mtime_ns] for n, v in videos.items()]
    marca = carpeta / "clips.json"
    if not (carpeta / "original.wav").is_file() or not marca.is_file() or json.loads(marca.read_text(encoding="utf-8-sig")) != firma:
        filtros = [f"[{i}:a]aresample={SR},aformat=channel_layouts=mono,apad,atrim=0:{d:.4f},asetpts=PTS-STARTPTS[a{i}]" for i, d in enumerate(largos.values())]
        correr("ffmpeg", "-nostdin", "-v", "error", "-y", *[x for v in videos.values() for x in ("-i", v)], "-filter_complex",
               ";".join(filtros) + ";" + "".join(f"[a{i}]" for i in range(len(largos))) + f"concat=n={len(largos)}:v=0:a=1[a]", "-map", "[a]", "-c:a", "pcm_s16le", carpeta / "original.wav")
        guardar(marca, firma)
    todo, salida, desde = oidas(RAIZ, reloj), {}, 0.0
    for n, d in largos.items():
        salida[n] = [(p["w"], p["s"] - desde, p["e"] - desde) for p in todo if desde <= (p["s"] + p["e"]) / 2 < desde + d]
        desde += d
    return salida


def emparejar(e: dict, dichas: list[tuple[str, float, float]]) -> tuple[list[dict], list[str]]:
    """Lo escrito, con el segundo de lo que se oyó: los subtítulos llevan nuestra ortografía. Y las frases que no se oyeron."""
    fichas = [{"w": p, "quien": q, "corta": k == 0} for q, t in lineas(e) for k, p in enumerate(t.split())]
    a, b = [normal(f["w"]) for f in fichas], [normal(w) for w, _, _ in dichas]
    for i, j, n in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for k in range(n):
            fichas[i + k]["s"], fichas[i + k]["e"] = dichas[j + k][1], dichas[j + k][2]
    mudas, k = [], 0
    for _, texto in lineas(e):
        suyas = fichas[k:k + len(texto.split())]
        k += len(suyas)
        if sum("s" in f for f in suyas) < len(suyas) / 2:
            mudas.append(texto.replace("*", ""))
    # Lo que no se entendió se reparte entre sus vecinas.
    k = 0
    while k < len(fichas):
        if "s" in fichas[k]:
            k += 1
            continue
        fin = next((x for x in range(k, len(fichas)) if "s" in fichas[x]), len(fichas))
        desde = fichas[k - 1]["e"] if k else max(0.0, (fichas[fin]["s"] if fin < len(fichas) else 1.0) - 0.3 * (fin - k))
        hasta = fichas[fin]["s"] if fin < len(fichas) else desde + 0.32 * (fin - k)
        paso = max(0.05, (hasta - desde) / (fin - k))
        for x in range(k, fin):
            fichas[x]["s"], fichas[x]["e"] = desde + paso * (x - k), desde + paso * (x - k + 1)
        k = fin
    return fichas, mudas


# ---------------------------------------------------------------------------------------------- 5. montar
def reloj_ass(s: float) -> str:
    c = max(0, round(s * 100))
    return f"{c // 360000}:{c // 6000 % 60:02d}:{c // 100 % 60:02d}.{c % 100:02d}"


def subtitulos(escenas: list[dict], ancho: int, alto: int, cierre: dict) -> str:
    """De una a tres palabras que entran de golpe; la que lleva *asteriscos*, en amarillo."""
    vertical = alto > ancho
    letra = round(ancho * 0.135) if vertical else round(alto * 0.085)
    abajo = round(alto * 0.235) if vertical else round(alto * 0.08)
    estilo = lambda nombre, tam, alineado, margen, borde=0.09: (  # noqa: E731
        f"Style: {nombre},Lilita One,{tam},&H00FFFFFF,&H00FFFFFF,&H00141414,&H78000000,0,0,0,0,100,100,0,0,1,{max(2, round(tam * borde))},{max(1, round(tam * 0.045))},{alineado},50,50,{margen},1\n")
    cabeza = (f"[Script Info]\nScriptType: v4.00+\nPlayResX: {ancho}\nPlayResY: {alto}\nWrapStyle: 2\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\n"
              "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
              + estilo("Dice", letra, 2, abajo) + estilo("Parte", round(letra * 0.5), 8, round(alto * 0.075)) + estilo("Marca", round(letra * 0.8), 8, round(alto * 0.118)) + estilo("Boton", round(letra * 0.56), 8, round(alto * 0.182))
              + "\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n")
    entra = "{\\fscx72\\fscy72\\t(0,90,\\fscx104\\fscy104)\\t(90,150,\\fscx100\\fscy100)}"
    filas = []
    for e in escenas:
        grupos, actual = [], []
        for f in e["fichas"]:
            junto = " ".join(x["w"] for x in actual)
            if actual and (f["corta"] or len(junto) + len(f["w"]) > 13 or len(actual) == 3 or f["s"] - actual[-1]["e"] > 0.45 or re.search(r"[.,;:!?…]$", actual[-1]["w"].replace("*", ""))):
                grupos.append(actual)
                actual = []
            actual.append(f)
        if actual:
            grupos.append(actual)
        for k, g in enumerate(grupos):
            sigue = grupos[k + 1][0]["s"] if k + 1 < len(grupos) else e["dura"]
            fin = min(sigue, g[-1]["e"] + 0.5, e["dura"])
            texto = " ".join(re.sub(r"[{}\\]", "", x["w"]) for x in g)
            texto = re.sub(r"\*([^*]+)\*", r"{\\c&H22D4FF&}\1{\\c&HFFFFFF&}", texto).replace("*", "")
            filas.append(f"Dialogue: 1,{reloj_ass(e['inicio'] + g[0]['s'])},{reloj_ass(e['inicio'] + max(fin, g[0]['s'] + 0.12))},Dice,,0,0,0,,{entra}{texto}")
    if cierre.get("parte"):
        filas.append(f"Dialogue: 0,{reloj_ass(0.05)},{reloj_ass(min(3.2, escenas[0]['dura']))},Parte,,0,0,0,,{{\\fad(0,250)}}{cierre['parte']}")
    c = escenas[-1]
    if cierre.get("marca"):
        filas.append(f"Dialogue: 2,{reloj_ass(c['inicio'] + 0.15)},{reloj_ass(c['inicio'] + c['dura'])},Marca,,0,0,0,,{entra}{cierre['marca']}")
        filas.append(f"Dialogue: 2,{reloj_ass(c['inicio'] + 0.45)},{reloj_ass(c['inicio'] + c['dura'])},Boton,,0,0,0,,{entra}{{\\c&H22D4FF&}}{cierre['cta']}")
    return cabeza + "\n".join(filas) + "\n"


SONIDOS = ("soplo", "golpe", "campana", "aviso", "susto", "magia", "risa")


def suena(como: str):
    """Los efectos, hechos con senos y ruido con semilla: sin muestras de nadie."""
    import numpy as np
    from scipy.signal import butter, sosfilt
    azar = np.random.default_rng(5)
    t = lambda d: np.arange(int(d * SR)) / SR  # noqa: E731
    banda = lambda x, a, b: sosfilt(butter(2, [a, b], btype="band", fs=SR, output="sos"), x)  # noqa: E731
    if como == "soplo":
        x = t(0.34)
        return 0.5 * banda(azar.uniform(-1, 1, len(x)), 500, 4200) * np.sin(np.pi * x / x[-1]) ** 2
    if como == "golpe":
        x = t(0.7)
        return 0.9 * np.exp(-7 * x) * np.sin(2 * np.pi * (48 * x + 9 * (1 - np.exp(-22 * x))))
    if como == "campana":
        x = t(1.1)
        return 0.32 * np.exp(-4.2 * x) * (np.sin(2 * np.pi * 1046.5 * x) + 0.6 * np.sin(2 * np.pi * 2093 * x) + 0.3 * np.sin(2 * np.pi * 3140 * x))
    if como == "aviso":
        x = t(0.6)
        return 0.4 * np.exp(-7 * x) * np.sin(2 * np.pi * 1318.5 * x) + 0.36 * np.where(x > 0.09, np.exp(-7 * (x - 0.09)) * np.sin(2 * np.pi * 1975.5 * (x - 0.09)), 0)
    if como == "susto":
        x = t(1.2)
        return 0.28 * np.exp(-2.4 * x) * sum(np.sin(2 * np.pi * f * x + np.sin(2 * np.pi * 5.5 * x) * 1.5) for f in (196, 207.7, 293.7, 311.1)) / 2
    if como == "magia":
        x = t(1.6)
        return sum(np.where(x > k * 0.07, 0.15 * np.exp(-3 * np.maximum(0, x - k * 0.07)) * np.sin(2 * np.pi * f * (x - k * 0.07)), 0) for k, f in enumerate((783.99, 987.77, 1174.66, 1567.98, 1975.5, 2349.3)))
    x = t(0.5)  # risa: dos «wah» de trombón apagado
    return 0.35 * np.exp(-3 * x) * np.sign(np.sin(2 * np.pi * (233 - 60 * x) * x)) * 0.5


def montar(m: dict, escenas: list[dict], ancho: int, alto: int, pista: str | None, reloj) -> tuple[Path, float]:
    import numpy as np
    from scipy.io import wavfile
    from jarvis import ffmpeg_h264
    total = sum(e["dura"] for e in escenas)
    rev = RAIZ / "revision"
    (rev / "letra").mkdir(parents=True, exist_ok=True)
    shutil.copyfile(SKILL / "letra" / "LilitaOne.ttf", rev / "letra" / "LilitaOne.ttf")
    (rev / "subtitulos.ass").write_text(subtitulos(escenas, ancho, alto, m["_cierre"]), encoding="utf-8", newline="\n")

    # Los efectos: un soplo en cada cambio de escena y lo que pida cada una.
    efectos = np.zeros(int(total * SR) + SR * 2, np.float32)

    def poner(como: str, en: float, volumen: float) -> None:
        x, i = suena(como), int(max(0, en) * SR)
        efectos[i:i + len(x)] += (x * volumen)[: max(0, len(efectos) - i)]
    for k, e in enumerate(escenas):
        if k:
            poner("soplo", e["inicio"] - 0.15, 0.6)
        for s in e.get("suena") or []:
            f = next((f for f in e["fichas"] if s.get("palabra") and normal(f["w"]) == normal(s["palabra"])), None)
            poner(s["como"], e["inicio"] + (f["e"] if f else float(s.get("en", 0))), float(s.get("volumen", 0.7)))
    poner("magia", escenas[-1]["inicio"] + 0.1, 0.5)
    wavfile.write(rev / "_efectos.wav", SR, (np.clip(efectos[: int(total * SR)], -1, 1) * 32767).astype(np.int16))

    reloj.paso(f"montaje de {total:.1f} s…")
    entradas, filtros = [], []
    for i, e in enumerate(escenas):
        entradas += ["-i", str(e["video"])]
        a, d = e["entra"], e["dura"]
        # Un golpecito de cámara al entrar (un 5 % que se suelta en un cuarto de segundo): el corte se siente.
        golpe = f"scale=w='2*trunc({ancho}*(1+0.05*max(0,1-t/0.25))/2)':h=-2:eval=frame:flags=bicubic,crop={ancho}:{alto}" if i else "null"
        filtros.append(f"[{i}:v]trim=start={a:.4f}:duration={d:.4f},setpts=PTS-STARTPTS,fps={FPS},scale={ancho}:{alto}:force_original_aspect_ratio=increase:flags=lanczos,crop={ancho}:{alto},"
                       f"unsharp=5:5:0.3:3:3:0,{golpe},setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=0.2,trim=duration={d:.4f}[v{i}]")
        filtros.append(f"[{i}:a]atrim=start={a:.4f}:duration={d:.4f},asetpts=PTS-STARTPTS,aresample={SR},aformat=channel_layouts=stereo,apad=pad_dur=1,loudnorm=I=-16:TP=-2:LRA=9,aresample={SR},"
                       f"atrim=0:{d:.4f},afade=t=in:d=0.03,afade=t=out:st={max(0, d - 0.08):.3f}:d=0.08[a{i}]")
    n = len(escenas)
    logo = m["_cierre"].get("logo")
    filtros.append("".join(f"[v{i}][a{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=1[vc][ac]")
    filtros.append("[vc]ass=subtitulos.ass:fontsdir=letra[vs]")
    ultima = "vs"
    if logo:
        entradas += ["-loop", "1", "-t", f"{total:.3f}", "-i", str(logo)]
        lado, desde = round(min(ancho, alto) * 0.15), escenas[-1]["inicio"] + 0.1
        filtros.append(f"[{n}:v]scale={lado}:{lado}:force_original_aspect_ratio=decrease,format=rgba[lg];[vs][lg]overlay=x=(W-w)/2:y={round(alto * 0.03)}:enable='gte(t,{desde:.2f})':shortest=1[vl]")
        ultima = "vl"
    entradas += ["-i", "_efectos.wav"]
    k = n + (1 if logo else 0)
    filtros.append(f"[{k}:a]aresample={SR},aformat=channel_layouts=stereo,volume=0.5[ef];[ac][ef]amix=inputs=2:duration=first:normalize=0[am]")
    crudo = rev / "_crudo.mp4"
    ffmpeg_h264(lambda h264: [*entradas, "-filter_complex", ";".join(filtros), "-map", f"[{ultima}]", "-map", "[am]", *h264, "-maxrate", "14M", "-bufsize", "28M", "-pix_fmt", "yuv420p", "-r", str(FPS),
                              "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-c:a", "pcm_s16le", "-t", f"{total:.4f}", str(crudo.with_suffix(".mkv"))], crf=18, cwd=rev)
    reloj.paso("master…")
    correr("node", BASE / "masterizar.mjs", crudo.with_suffix(".mkv"), rev / "_mezcla.wav", "--lufs", "-14")
    salida = RAIZ / "out" / f"{RAIZ.name}.mp4"
    salida.parent.mkdir(exist_ok=True)
    correr("ffmpeg", "-nostdin", "-v", "error", "-y", "-i", crudo.with_suffix(".mkv"), "-i", rev / "_mezcla.wav", "-map", "0:v", "-map", "1:a", "-c:v", "copy",
           "-c:a", "aac", "-b:a", "192k", "-ar", str(SR), "-t", f"{total:.4f}", "-movflags", "+faststart", salida)
    crudo.with_suffix(".mkv").unlink(missing_ok=True)
    return salida, total


def producto(m: dict) -> None:
    """La app del cierre: el producto guardado aquí o en «Vende tu app» (`"producto"` dice cuál si hay varios)."""
    x, carpeta = {}, None
    for d in [RAIZ, *list(RAIZ.parents)[:3], *[q / "vende-tu-app" for q in list(RAIZ.parents)[:3]]]:
        hay = sorted((d / "productos").glob("*/producto.json"))
        suyo = next((p for p in hay if p.parent.name == m.get("producto")), hay[0] if len(hay) == 1 and not m.get("producto") else None)
        if suyo:
            x, carpeta = json.loads(suyo.read_text(encoding="utf-8-sig")), suyo.parent
            break
    logo = carpeta / str(x.get("logo") or "") if carpeta and x.get("logo") else None
    parte = m.get("parte")
    m["_cierre"] = {"marca": str(x.get("nombre", ""))[:18], "cta": str(m.get("cta") or x.get("cta") or "Link en mi perfil")[:34],
                    "logo": logo if logo and logo.is_file() else None, "parte": f"Parte {parte}" if isinstance(parte, int) and parte > 1 else ""}


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    con = con_imagenes(RAIZ, opcion(args, "--imagenes")) or "chatgpt"
    modelo, resolucion, tope = opcion(args, "--clips") or GEMINI, opcion(args, "--resolucion") or "", int(opcion(args, "--tope") or 20)
    pista = opcion(args, "--pista")
    m = leer(RAIZ)
    parar(comprobar(m))
    for k, e in enumerate(todas(m), 1):
        e["_n"] = k
    producto(m)
    if "--revisa" in args:
        n = sum(len(palabras(t)) for e in todas(m) for _, t in lineas(e))
        print(f"✓ bien: {len(todas(m))} escenas, {n} palabras (~{n / SE_DICE + len(todas(m)) * 0.8:.0f} s). Faltan {sum(not cuadro(e).is_file() for e in todas(m))} cuadros y {sum(not clip(e).is_file() for e in todas(m))} clips.")
        return
    reloj = Reloj(RAIZ)
    dibujar(m, con, reloj)
    if "--cuadros" in args:
        reloj.paso("✓ cuadros: míralos en revision/cuadros.jpg; el que esté mal, bórralo de cuadros/, corrige su «cuadro» y repite")
        return
    desde = time.time()
    ancho, alto = TAMANO.get(str(m.get("formato") or "vertical"), TAMANO["vertical"])
    marcado = next((e for e in m["escenas"] if e.get("portada")), m["escenas"][min(1, len(m["escenas"]) - 1)])
    portada_de_fondo = pedir_portada(RAIZ, con, str(m.get("portada") or m["titulo"]),
                                     "movie poster for an animated family short, same characters, style and materials as the references, the main character chest up and very big with a strong emotion, the others behind reacting, warm golden light, "
                                     "the title at the very top in huge chunky rounded white letters with a thick black outline and its strongest word in bright yellow",
                                     str(marcado["cuadro"]), [RAIZ / "personajes" / "elenco.jpg", cuadro(marcado)], horizontal=ancho > alto)
    animar(m, modelo, resolucion, tope, reloj)
    con_la_tarjeta(m, reloj)
    completa(m)

    escenas, oidos = [], {e["_n"]: clip(e) for e in todas(m) if clip(e).is_file()}
    dichas = oir(oidos, reloj) if oidos else {}
    for e in todas(m):
        n = e["_n"]
        if n in oidos:
            video, suyas = oidos[n], dichas[n]
        else:
            reloj.paso(f"escena {n}: la de tu tarjeta…")
            video, suyas = de_tarjeta(m, e, ancho, alto, reloj)
        fichas, mudas = emparejar(e, suyas)
        if mudas:
            print(f"  ⚠ escena {n}: no se oye «{'» ni «'.join(mudas)}». Se oyó «{' '.join(w for w, _, _ in suyas)}». Si la historia se entiende sin eso, quítalo de «dice»; "
                  f"si no, déjalo solo en su toma, borra clips/esc-{n:02d}.mp4 y repite. No lo dobles con otra voz: cada personaje tiene una sola.", flush=True)
        dura = largo(video)
        entra = max(0.0, fichas[0]["s"] - ANTES)
        sale = min(dura, float(e["hasta"]) if e.get("hasta") else max(fichas[-1]["e"] + (0.9 if e is m["cierre"] else DESPUES), entra + MINIMO))
        cuantos = max(1, round((sale - entra) * FPS))
        for f in fichas:
            f["s"], f["e"] = max(0.0, f["s"] - entra), max(0.05, f["e"] - entra)
        escenas.append({**e, "video": video.resolve(), "fichas": fichas, "entra": entra, "dura": cuantos / FPS, "inicio": sum(x["dura"] for x in escenas)})
    guardar(RAIZ / "revision" / "plan.json", [{k: str(v) if isinstance(v, Path) else v for k, v in e.items()} for e in escenas])

    salida, total = montar(m, escenas, ancho, alto, pista, reloj)
    reloj.paso("portada…")
    portada = RAIZ / "portada.png"
    ia = esperar_portada(RAIZ, portada_de_fondo, desde, "el cuadro de la escena más fuerte", tope=150)
    if ia:
        portada.write_bytes(ia.read_bytes())
    else:
        correr("ffmpeg", "-nostdin", "-v", "error", "-y", "-i", cuadro(marcado), portada)
    if alto > ancho:
        correr("node", BASE / "portada.mjs", salida, portada)
    reloj.paso("música bajo la voz…")
    musica.poner(salida, Path(pista).resolve() if pista else musica.GRABADAS[m.get("musica", "comedia")], 10)
    cuadros = round(total * FPS) + (1 if alto > ancho else 0)
    # Un cuadro de más o de menos al unir las escenas no se ve: no es motivo para rehacer nada.
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", str(salida)], capture_output=True, text=True)
    hay = int(re.sub(r"\D", "", r.stdout) or 0)
    if abs(hay - cuadros) <= 2:
        cuadros = hay
    correr("node", BASE / "comprobar.mjs", salida, "--duracion", f"{cuadros / FPS:.6f}", "--fps", FPS, "--tamano", f"{ancho}x{alto}")
    reloj.listo(salida, [hoja(salida, RAIZ / "revision" / "hoja.png", cada=1.5, columnas=8), portada])


if __name__ == "__main__":
    main()
