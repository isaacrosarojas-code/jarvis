"""
Una historia del pueblo entera en un comando, de fondo: de guion.md y momentos.json (lo único que escribe el agente) a
out/<carpeta>.mp4 con su portada y su hoja de cuadros. Sigue el motor común (video-base/MOTOR.md).

    python -B -X utf8 <skill>/scripts/hacer.py --revisa            solo revisa (un segundo): dice todo lo que falla
    python -B -X utf8 <skill>/scripts/hacer.py                     el video entero, con las voces de JARVIS
    python -B -X utf8 <skill>/scripts/hacer.py --studio <Voz>      igual, y el narrador con esa voz (la línea `Voz:`)
    python -B -X utf8 <skill>/scripts/hacer.py --fotos             un cuadro por toma en revision/fotos.png, sin render
    --mudo     sin pedir voces (silencio del largo de cada frase): para mirar las tomas sin JARVIS abierto

En orden, y para en el primer ✗ diciendo qué arreglar:
1. Comprueba guion.md y momentos.json: cada toma en su palabra, y las reglas que hacen que se vea entero.
2. Las voces, frase por frase (gratis, las de JARVIS). Como cada frase es un audio, se sabe en qué segundo cae cada
   palabra sin transcribir nada: ni memoria ni minutos de más.
3. revision/plan.json: las tomas con su segundo, lo que dibuja kit/director.js.
4. El render (render.mjs) y la música y los efectos, salidos del mismo plan.
5. La mezcla (−14 LUFS), la portada y revision/hoja.png.
"""

import hashlib
import json
import os
import re
import subprocess
import sys
import wave
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = (Path(os.environ["JARVIS_SKILLS"]) if os.environ.get("JARVIS_SKILLS") else SKILL.parent) / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
from momentos import Reloj, anclar, guardar, hoja, leer, normal, opcion, palabras_de, parar  # noqa: E402

RAIZ = Path.cwd()
VOZ = RAIZ / "fuentes" / "voz"
KIT = SKILL / "kit"
FRECUENCIA = 48000
# Palabras por segundo, ya con el ritmo de la narración (los que se ven enteros van por 3,3 a 3,6).
POR_SEGUNDO = 3.35
RITMO = 1.2

# La voz de cada uno: (voz de JARVIS, tono, ritmo). Tono 1,1 es más agudo y joven; 0,92, más grave.
VOCES = {
    "yo": ("local:pe-alex", 1.10, 1.0), "abuela": ("local:pe-camila", 0.93, 0.88), "vecina": ("local:ve-paola", 1.03, 1.05),
    "amiga": ("local:pe-camila", 1.08, 1.0), "alcalde": ("local:mx-jorge", 0.94, 0.95), "panadero": ("local:co-gonzalo", 0.97, 1.0),
    "don": ("local:ec-luis", 0.93, 0.92), "profe": ("local:cl-catalina", 1.0, 1.0), "nina": ("local:mx-dalia", 1.2, 1.0),
    "rico": ("local:ar-tomas", 1.0, 1.0), "policia": ("local:ve-sebastian", 0.95, 1.0), "extrano": ("local:jarvis-grave", 0.86, 0.85),
}
OTRAS = ["local:mx-dalia", "local:co-gonzalo", "local:ec-andrea", "local:ve-sebastian", "local:bo-sofia", "local:uy-mateo"]
# Lo que convierte una historia en un anuncio: quien mira lo huele y pasa. Va en el texto de la publicación, no aquí.
VENTA = re.compile(r"\b(link|enlace|perfil|sigueme|siguenos|comenta|comentarios|suscribete|descuento|plataforma|comision|comisiones|pasarela|checkout|upsell|order bump|conversion|ticket)\b")


def del_kit(archivo: str, patron: str, zona: str | None = None) -> list[str]:
    """Los nombres que el kit sabe hacer, leídos de su código: una sola lista, la de verdad."""
    t = (KIT / archivo).read_text(encoding="utf-8")
    if zona:
        t = t[t.index(zona):]
        t = t[:re.search(r"\n  }\n", t).end()]
    return sorted(set(re.findall(patron, t, re.M)))


LUGARES = del_kit("mundo.js", r"lugares\.(\w+) = ") + ["aire"]
HORAS = del_kit("mundo.js", r"^    (\w+): \{", "const HORAS = {")
CAMARAS = del_kit("director.js", r"case '(\w+)':")
HACE = del_kit("gente.js", r"^    (\w+): \(", "const HACE = {")
GESTOS = ["normal", "feliz", "rie", "triste", "llora", "enojado", "sorpresa", "miedo", "pillo", "serio", "dormido"]
COSAS = del_kit("cosas.js", r"^    (\w+): una\(", "const COSAS = {")
ELENCO = del_kit("gente.js", r"^    (\w+): \{ piel", "const ELENCO = {")
MUSICAS = del_kit("director.js", r"^    (\w+): \{ bpm", "const MUSICAS = {") + ["silencio"]


# ---------------------------------------------------------------------------------------------- el guion
def guion() -> tuple[str, list[dict]]:
    """El título y las frases en orden: {quien, texto, pausa}. Una línea sin nombre la dice el narrador (`yo`)."""
    archivo = RAIZ / "guion.md"
    if not archivo.exists():
        sys.exit(f"✗ Falta guion.md en {RAIZ}.")
    titulo, frases = "", []
    for l in archivo.read_text(encoding="utf-8-sig").splitlines():
        l = l.strip()
        if not l:
            continue
        if l.startswith("#"):
            titulo = titulo or l.lstrip("# ").strip()
            continue
        if re.fullmatch(r"\(?pausa\)?", l, re.I):
            if frases:
                frases[-1]["pausa"] = 0.55
            continue
        q = re.match(r"\*{0,2}([A-Za-zÁÉÍÓÚÑáéíóúñ ]{2,18}?)\*{0,2}:\s*(.+)$", l)
        quien, texto = (normal(q[1]), q[2]) if q else ("yo", l)
        # Una frase de una o dos palabras sola suena sin gracia: se dice junto con la que sigue («Probé cocinar. Se quemó.»).
        sueltas = [f.strip() for f in re.findall(r"[^.!?…]+[.!?…]*[»\"”)]*\s*", texto.replace("*", "")) if normal(f)]
        juntas: list[str] = []
        for f in sueltas:
            if juntas and len(palabras_de(juntas[-1])) < 3:
                juntas[-1] += " " + f
            else:
                juntas.append(f)
        if len(juntas) > 1 and len(palabras_de(juntas[-1])) < 3:
            juntas[-2:] = [" ".join(juntas[-2:])]
        frases += [{"quien": quien, "texto": f} for f in juntas]
    return titulo, frases


def lista(x) -> list:
    return x if isinstance(x, list) else [] if x is None else [x]


def tomas_de(m: dict) -> list[dict]:
    """Los momentos con sus atajos abiertos («yo:celebra» → {quien, hace}) y el lugar y la hora que siguen."""
    salida, lugar, hora = [], None, "dia"
    for mo in lista(m.get("momentos")):
        T = dict(mo)
        lugar, hora = T.get("lugar", lugar), T.get("hora", hora if T.get("lugar", lugar) == lugar else "dia")
        T["lugar"], T["hora"] = lugar, hora
        abiertos = []
        for q in lista(T.get("quienes")):
            if isinstance(q, str):
                a, _, b = q.partition(":")
                q = {"quien": a, **({"hace": b} if b else {})}
            abiertos.append({**q, "quien": normal(str(q.get("quien", "")))})
        T["quienes"] = abiertos
        if isinstance(T.get("todos"), str):
            T["todos"] = {"hace": T["todos"]}
        T["cosas"] = [{"cosa": c} if isinstance(c, str) else dict(c) for c in lista(T.get("cosas"))]
        salida.append(T)
    return salida


def cerca_de(x: str, opciones: list[str]) -> str:
    return f"«{x}» no existe; hay: {', '.join(opciones)}"


def comprobar(m: dict, titulo: str, frases: list[dict], T: list[dict]) -> tuple[list[int], list[str]]:
    """Todo lo que falla, de una vez. Aquí viven las reglas que hacen que el video se vea entero."""
    e = []
    dichas = [w for f in frases for w in palabras_de(f["texto"])]
    n = len(dichas)
    if m.get("formato", "vertical") not in ("vertical", "horizontal"):
        e.append("`formato` es «vertical» o «horizontal» (la línea `Formato:` del mensaje)")
    if not m.get("vende") and m.get("tipo") != "historia":
        e.append('`"tipo": "historia"`: con eso el texto de la publicación no cuenta el final ni vende')
    if not titulo:
        e.append("guion.md empieza con `# Título` (de dos a cinco palabras: va en la portada)")
    if not T:
        return [], e + ["no hay `momentos`"]
    if n < 85 or n > 260:
        e.append(f"el guion tiene {n} palabras (~{n / POR_SEGUNDO:.0f} s): van de 85 a 260 (de 25 a 75 s)")
    if frases and len(palabras_de(frases[0]["texto"])) > 16:
        e.append("la primera frase es larga: la regla del pueblo se entiende en una frase de 16 palabras como mucho")
    if frases and frases[0]["quien"] != "yo":
        e.append("abre el narrador (una línea sin nombre): la regla del pueblo va en la primera frase")
    marca = normal(str((m.get("marca") or {}).get("nombre") or ""))
    for f in frases:
        plano = " ".join(palabras_de(f["texto"]))
        if not m.get("vende") and (VENTA.search(plano) or (marca and marca in plano.replace(" ", ""))):
            e.append(f"«{f['texto'][:60]}» suena a anuncio: la historia no nombra la marca ni pide nada (eso va en el texto de la publicación)")
    indices, malos = anclar(T, dichas, "el guion")
    e += malos
    if indices and indices[0] > 2:
        e.append("la primera toma es el primer cuadro: su `palabra` va en las tres primeras del guion")
    for k, i in enumerate(indices[1:] + [n]):
        if i >= 0 and indices[k] >= 0:
            largo = i - indices[k]
            if largo > 12:
                e.append(f"momento {k + 1} («{T[k].get('palabra')}»): dura {largo} palabras (~{largo / POR_SEGUNDO:.1f} s) sin cambiar de toma; 12 como mucho")
    for k, t in enumerate(T):
        q = f"momento {k + 1} («{t.get('palabra', '')}»)"
        if t["lugar"] not in LUGARES:
            e.append(f"{q}: lugar {cerca_de(str(t['lugar']), LUGARES)}")
        if t["hora"] not in HORAS:
            e.append(f"{q}: hora {cerca_de(str(t['hora']), HORAS)}")
        if t.get("camara") and t["camara"] not in CAMARAS:
            e.append(f"{q}: cámara {cerca_de(str(t['camara']), CAMARAS)}")
        if len(t["quienes"]) > 4:
            e.append(f"{q}: cuatro personajes como mucho; los demás van en `todos`")
        for s in t["quienes"]:
            if s["quien"] not in ELENCO and s["quien"] not in (m.get("elenco") or {}):
                e.append(f"{q}: «{s['quien']}» no está en el elenco ({', '.join(ELENCO)}); si es nuevo, descríbelo en `elenco`")
            if s.get("hace") and s["hace"] not in HACE:
                e.append(f"{q}: acción {cerca_de(str(s['hace']), HACE)}")
            if s.get("cara") and s["cara"] not in GESTOS:
                e.append(f"{q}: cara {cerca_de(str(s['cara']), GESTOS)}")
        d = t.get("todos")
        if d and d.get("hace") and d["hace"] not in HACE:
            e.append(f"{q}: acción de `todos` {cerca_de(str(d['hace']), HACE)}")
        cosas = [c.get("cosa") for c in t["cosas"]]
        cosas += [s["lleva"] if isinstance(s["lleva"], str) else s["lleva"].get("cosa") for s in t["quienes"] if s.get("lleva")]
        cosas += [d["lleva"]] if d and d.get("lleva") else []
        for c in cosas:
            if c not in COSAS and not (RAIZ / "piezas" / f"{c}.js").exists():
                e.append(f"{q}: cosa {cerca_de(str(c), COSAS)}. O escríbela en piezas/{c}.js")
        if not t["quienes"] and not d and not t["cosas"] and t.get("camara") != "aire":
            e.append(f"{q}: no se ve nada: pon `quienes`, `todos` o `cosas`")
        if k > 1 and t.get("camara") and t["camara"] == T[k - 1].get("camara") == T[k - 2].get("camara"):
            e.append(f"{q}: tercera toma seguida con la cámara «{t['camara']}»: cámbiala")
        if t.get("rotulo") and len(str(t["rotulo"])) > 16:
            e.append(f"{q}: `rotulo` de 16 letras como mucho")
    if len({t["lugar"] for t in T}) < 3:
        e.append("todo pasa en uno o dos lugares: usa tres o más, que cada parte de la historia se vea distinta")
    if len({t.get("camara") for t in T}) < 4:
        e.append("usa al menos cuatro cámaras distintas (cerca, bajo, detras, zoom, dron…)")
    for x in lista(m.get("musica")):
        como = x if isinstance(x, str) else x.get("como")
        if como not in MUSICAS:
            e.append(f"música {cerca_de(str(como), MUSICAS)}")
    g = m.get("gancho")
    if g and any(len(l) > 18 for l in str(g).split("|")):
        e.append("`gancho`: dos líneas de 18 letras como mucho, separadas con una barra vertical")
    for f in frases:
        if f["quien"] not in ELENCO and f["quien"] not in (m.get("elenco") or {}):
            e.append(f"en guion.md habla «{f['quien']}» y no está en el elenco: descríbelo en `elenco` de momentos.json")
    return indices, list(dict.fromkeys(e))


# ---------------------------------------------------------------------------------------------- las voces
def silabas(w: str) -> float:
    """Lo que tarda en decirse una palabra, a ojo: el español va por sílabas."""
    limpio = normal(w)
    n = len(re.findall(r"[aeiou]+", limpio)) + 2.0 * len(re.findall(r"[0-9]", limpio))
    return max(1.0, n) + 0.5 + (1.2 if re.search(r"[,;:]$", w) else 0)


def voz_de(m: dict, quien: str, narrador: str | None) -> tuple[str, float, float]:
    suyo = (m.get("elenco") or {}).get(quien) or {}
    base = VOCES.get(suyo.get("como") or quien) or (OTRAS[sum(map(ord, quien)) % len(OTRAS)], 1.0, 1.0)
    voz = suyo.get("voz") or base[0]
    if quien == "yo" and narrador:
        voz = narrador
    if ":" not in voz and voz != narrador:
        voz = f"local:{voz}"
    return voz, float(suyo.get("tono") or base[1]), float(suyo.get("ritmo") or base[2])


def segundos(wav: Path) -> float:
    with wave.open(str(wav)) as w:
        return w.getnframes() / w.getframerate()


def voces(m: dict, frases: list[dict], narrador: str | None, mudo: bool, reloj: Reloj) -> list[dict]:
    """Cada frase en su audio, en fila, y cada palabra en su segundo. Deja fuentes/voz/original.wav."""
    VOZ.mkdir(parents=True, exist_ok=True)
    reloj.paso(f"voces: {len(frases)} frases de {len({f['quien'] for f in frases})} personajes…")
    hechas, trabajos = [], []
    if not mudo:
        from voz import pedir  # la API de voces de JARVIS
    for f in frases:
        voz, tono, ritmo = voz_de(m, f["quien"], narrador)
        crudo = VOZ / ("f-" + hashlib.sha1((voz + "|" + f["texto"]).encode()).hexdigest()[:14] + ".wav")
        if not mudo and not crudo.exists():
            trabajos.append((pedir("/api/voz/generar", {"voz": voz, "texto": f["texto"], "salida": str(crudo.resolve())}), crudo, f))
        hechas.append((crudo, tono, ritmo, f))
    for t, crudo, f in trabajos:
        while t["estado"] in ("en-fila", "generando"):
            t = pedir(f"/api/voz/trabajos/{t['id']}?esperar=40")
        if t["estado"] == "error":
            sys.exit(f"✗ la voz de «{f['texto'][:40]}»: {t['error']} (VOZ.md de video-base: «Si falla»)")
    t, partes, salida, n = 0.12, [("silencio", 0.12)], [], 0
    for crudo, tono, ritmo, f in hechas:
        ws = f["texto"].split()
        if mudo:
            dura = sum(map(silabas, ws)) / 7.4
            partes.append(("silencio", dura))
        else:
            lista_ = VOZ / f"{crudo.stem}-{tono:.2f}-{ritmo:.2f}.wav"
            if not lista_.exists():
                paso = RITMO * ritmo / tono
                subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(crudo), "-af",
                                f"aresample={FRECUENCIA},silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.02,areverse,"
                                f"silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.05,areverse,"
                                f"asetrate={int(FRECUENCIA * tono)},aresample={FRECUENCIA},atempo={paso:.4f},"
                                "highpass=f=90,equalizer=f=3000:t=q:w=1:g=2.5,speechnorm=e=5:r=0.0005:l=1",
                                "-ac", "1", "-c:a", "pcm_s16le", str(lista_)], check=True)
            dura = segundos(lista_)
            partes.append(("audio", lista_))
        total, a = sum(map(silabas, ws)), t
        f["s"], f["e"] = round(t, 3), round(t + dura, 3)
        for w in ws:
            d = dura * silabas(w) / total
            corta = 0.12 if re.search(r"[,;:]$", w) else 0
            if normal(w):
                salida.append({"w": w, "s": round(a, 3), "e": round(a + d - min(corta, d * 0.3), 3)})
                n += 1
            elif salida:
                salida[-1]["w"] += w
            a += d
        hueco = f.get("pausa") or (0.3 if f["texto"].endswith("…") else 0.07)
        partes.append(("silencio", hueco))
        t += dura + hueco
    with wave.open(str(VOZ / "original.wav"), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(FRECUENCIA)
        for tipo, x in partes:
            if tipo == "silencio":
                w.writeframes(b"\0\0" * int(x * FRECUENCIA))
            else:
                with wave.open(str(x)) as r:
                    w.writeframes(r.readframes(r.getnframes()))
    return salida


# ---------------------------------------------------------------------------------------------- el plan
def plan(m: dict, titulo: str, frases: list[dict], T: list[dict], indices: list[int], ps: list[dict]) -> dict:
    vertical = m.get("formato", "vertical") == "vertical"
    # Las palabras dichas y las normales van una a una: un signo suelto («—») no cuenta en ninguna de las dos.
    cual = [k for k, p in enumerate(ps) for _ in palabras_de(p["w"])]
    fin = round(ps[-1]["e"] + float(m.get("cola") or 0.55), 2)
    tomas = []
    for k, (t, i) in enumerate(zip(T, indices)):
        en = 0.0 if k == 0 else max(tomas[-1]["t"] + 0.25, ps[cual[min(i, len(cual) - 1)]]["s"] - 0.07)
        x = {c: t[c] for c in ("lugar", "hora", "camara", "quienes", "todos", "cosas", "rotulo", "tiembla", "suena") if t.get(c)}
        x["t"] = round(en, 3)
        tomas.append(x)
    for a, b in zip(tomas, tomas[1:] + [{"t": fin}]):
        a["dura"] = round(b["t"] - a["t"], 3)
        # Quien habla mientras dura la toma (y sale en ella) mueve la boca y las manos.
        habla = next((f["quien"] for f in frases if f["quien"] != "yo" and f["s"] < b["t"] - 0.15 and f["e"] > a["t"] + 0.15), None)
        if habla and any(s["quien"] == habla for s in a.get("quienes", [])):
            a["habla"] = habla
    musica = []
    for x in lista(m.get("musica")):
        x = {"como": x} if isinstance(x, str) else dict(x)
        donde = next((tomas[k]["t"] for k, t in enumerate(T) if x.get("desde") and normal(str(t.get("palabra", ""))) == normal(str(x["desde"]))), 0.0)
        musica.append({"t": donde, "como": x["como"]})
    gancho = m.get("gancho")
    return {"ancho": 1080 if vertical else 1920, "alto": 1920 if vertical else 1080, "duracion": fin, "semilla": titulo,
            "pueblo": m.get("pueblo"), "marca": m.get("marca"), "elenco": m.get("elenco") or {}, "musica": sorted(musica, key=lambda x: x["t"]),
            "gancho": {"texto": str(gancho).upper(), "hasta": round(min(2.6, frases[0]["e"]), 2)} if gancho else None,
            "tomas": tomas, "voces": [{"quien": f["quien"], "s": f["s"], "e": f["e"]} for f in frases], "palabras": ps}


def render(*args: str) -> None:
    r = subprocess.run(["node", str(SKILL / "scripts" / "render.mjs"), ".", "--plan", "revision/plan.json", *args], cwd=RAIZ, capture_output=True, text=True, encoding="utf-8", errors="replace")
    for l in r.stdout.splitlines():
        if l.startswith("⚠"):
            print(l, flush=True)
    if r.returncode:
        sys.exit("✗ render:\n" + (r.stdout + r.stderr)[-2500:])


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    opcion(args, "--imagenes"), opcion(args, "--clips"), opcion(args, "--resolucion"), opcion(args, "--tope")  # el pueblo no usa nada de fuera
    narrador, mudo = opcion(args, "--studio"), "--mudo" in args
    m = leer(RAIZ)
    # La marca sale en el letrero de una tienda del pueblo: la del producto guardado (aquí o en «Vende tu app»), si hay
    # uno solo y no se dijo otra.
    if "marca" not in m:
        for d in [RAIZ, *list(RAIZ.parents)[:3], *[x / "vende-tu-app" for x in list(RAIZ.parents)[:3]]]:
            p = sorted((d / "productos").glob("*/producto.json"))
            if len(p) == 1:
                x = json.loads(p[0].read_text(encoding="utf-8-sig"))
                m["marca"] = {"nombre": str(x.get("nombre", ""))[:18], "color": (x.get("colores") or {}).get("acento") or "#1fae6b"}
                break
    titulo, frases = guion()
    T = tomas_de(m)
    indices, errores = comprobar(m, titulo, frases, T)
    parar(errores, "guion.md y momentos.json")
    if "--revisa" in args:
        n = sum(len(palabras_de(f["texto"])) for f in frases)
        print(f"✓ bien: {n} palabras (~{n / POR_SEGUNDO:.0f} s), {len(T)} tomas (una cada {n / POR_SEGUNDO / len(T):.1f} s) en {len({t['lugar'] for t in T})} lugares.")
        return

    reloj = Reloj(RAIZ)
    ps = voces(m, frases, narrador, mudo, reloj)
    p = plan(m, titulo, frases, T, indices, ps)
    guardar(RAIZ / "revision" / "plan.json", p)
    (RAIZ / "revision" / "narracion.txt").write_text("\n".join(f"{f['quien'].capitalize()}: {f['texto']}" for f in frases) + "\n", encoding="utf-8", newline="\n")

    if "--fotos" in args:
        medios = [round(t["t"] + min(t["dura"] * 0.6, 1.4), 2) for t in p["tomas"]]
        carpeta = RAIZ / "revision" / "fotos"
        for f in carpeta.glob("*.jpg"):
            f.unlink()
        render("--fotos", ",".join(map(str, medios)), "--carpeta", "revision/fotos", "--ancho", str(p["ancho"] // 2), "--alto", str(p["alto"] // 2))
        tira(sorted(carpeta.glob("*.jpg")), -(-len(medios) // 7))
        reloj.paso(f"✓ fotos: {len(medios)} tomas en revision/fotos.png")
        return

    clave = hashlib.sha1(json.dumps(p, sort_keys=True).encode() + b"".join(f.read_bytes() for f in sorted([*KIT.glob("*.*"), *(RAIZ / "piezas").glob("*.js")]))).hexdigest()[:16]
    imagen, efectos, hecho = RAIZ / "revision" / "_imagen.mp4", RAIZ / "revision" / "_efectos.wav", RAIZ / "revision" / "_imagen.json"
    if imagen.exists() and efectos.exists() and hecho.exists() and json.loads(hecho.read_text(encoding="utf-8-sig")).get("clave") == clave:
        reloj.paso("render: el de antes (nada cambió)")
    else:
        reloj.paso(f"render de {p['duracion']:.1f} s ({round(p['duracion'] * 30)} cuadros)…")
        from jarvis import turno  # uno a la vez en la tarjeta, como los demás renders de JARVIS
        with turno("render-gpu", "Esperando: otro video está usando la tarjeta."):
            render("--salida", str(imagen.relative_to(RAIZ)), "--sonido", str(efectos.relative_to(RAIZ)))
        guardar(hecho, {"clave": clave})

    reloj.paso("mezcla y master…")
    cruda, mezcla = RAIZ / "revision" / "_mezcla-cruda.wav", RAIZ / "revision" / "_mezcla.wav"
    # La voz manda; la música y los efectos se apartan cuando alguien habla y vuelven en los huecos.
    filtro = ("[0:a]aresample=48000,loudnorm=I=-15:TP=-2:LRA=7,asplit=2[v][k];[1:a]aresample=48000,volume=0.62[e];"
              "[e][k]sidechaincompress=threshold=0.035:ratio=4:attack=6:release=180[b];[v][b]amix=inputs=2:duration=longest:normalize=0[m]")
    if mudo:
        filtro = "[1:a]aresample=48000,volume=0.8[m]"
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(VOZ / "original.wav"), "-i", str(efectos), "-filter_complex", filtro,
                    "-map", "[m]", "-ac", "2", "-ar", "48000", "-c:a", "pcm_s24le", str(cruda)], check=True)
    subprocess.run(["node", str(BASE / "masterizar.mjs"), str(cruda), str(mezcla), "--lufs", "-14"], check=True, capture_output=True)
    salida = RAIZ / "out" / f"{RAIZ.name}.mp4"
    salida.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(imagen), "-i", str(mezcla), "-map", "0:v", "-map", "1:a", "-c:v", "copy",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-t", f"{p['duracion']:.3f}", "-movflags", "+faststart", str(salida)], check=True)

    reloj.paso("portada…")
    portada, vertical = RAIZ / "portada.png", p["alto"] > p["ancho"]
    elegida = next((k for k, t in enumerate(T) if t.get("portada")), None)
    if elegida is None:
        elegida = next((k for k, t in enumerate(T) if k and t.get("camara") in ("zoom", "cerca")), min(1, len(T) - 1))
    en = p["tomas"][elegida]["t"] + min(0.9, p["tomas"][elegida]["dura"] * 0.7)
    # La dibuja el mismo kit, con la cara debajo del título: la de respaldo de la base lo pondría encima de la cara.
    foto = RAIZ / "revision" / "_portada.jpg"
    medida = ["--ancho", "1080", "--alto", "1920"] if vertical else ["--ancho", "1280", "--alto", "720"]
    render("--portada", str(foto.relative_to(RAIZ)), "--t", f"{en:.2f}", "--titulo", titulo, *medida)
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(foto), str(portada)], check=True)
    if vertical:
        subprocess.run(["node", str(BASE / "portada.mjs"), str(salida), str(portada)], check=True, capture_output=True)
    reloj.listo(salida, [hoja(salida, RAIZ / "revision" / "hoja.png"), portada])


def tira(fotos: list[Path], filas: int) -> None:
    """La hoja de fotos. Por una lista: en Windows, FFmpeg no junta archivos por patrón."""
    lista_ = RAIZ / "revision" / "fotos" / "lista.txt"
    lista_.write_text("".join(f"file '{f.name}'\nduration 1\n" for f in fotos), encoding="utf-8", newline="\n")
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lista_), "-vf",
                    f"scale=270:-1,tile=7x{filas}:padding=4", "-frames:v", "1", str(RAIZ / "revision" / "fotos.png")], check=False)


main()
