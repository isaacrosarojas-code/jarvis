"""
Un video «Vende tu app» entero en un comando, de fondo: de momentos.json y guion.md (lo único que escribe el agente) a
out/vende-tu-app.mp4 con su portada y su hoja de cuadros. Sigue el motor común (video-base/MOTOR.md).

    python -B -X utf8 <skill>/scripts/hacer.py --revisa            solo revisa (menos de un segundo, sin voz)
    python -B -X utf8 <skill>/scripts/hacer.py --audio <wav>       el video entero con esa voz
    python -B -X utf8 <skill>/scripts/hacer.py --studio <Voz>      el video entero, pidiendo la voz a JARVIS
    python -B -X utf8 <skill>/scripts/hacer.py --fotos             un cuadro por plano, sin render: para mirar
    --pista <audio>   la música del usuario en vez de la sintetizada
    --imagenes <con>  con qué se generan los planos `imagen` y la portada: `chatgpt` o el modelo de Flow
    --clips "<modelo>" --resolucion <r> --tope <n>   los planos `clip` (Flow, con créditos)

Desde la carpeta del video. En orden, y para en el primer ✗ diciendo qué arreglar:
1. Lee el producto (`productos/<producto>/producto.json`, en la carpeta del video o en las de arriba) y comprueba
   momentos.json contra guion.md. Escribe revision/plan.json: cada plano entra cuando la voz dice su `palabra`.
2. La voz (la manda el usuario o la genera JARVIS) y el segundo de cada palabra: de ahí salen los cortes y los
   subtítulos palabra por palabra.
3. Los efectos (avisos, filas, toques) sobre la voz, el render en Chrome, la música debajo y la portada.
"""
import difflib
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import time
import unicodedata
import wave
from array import array
from pathlib import Path

SKILL = Path(__file__).resolve().parents[1]
SKILLS = Path(os.environ["JARVIS_SKILLS"]) if os.environ.get("JARVIS_SKILLS") else SKILL.parent
BASE = SKILLS / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
from momentos import Reloj, anclar, con_imagenes, esperar_portada, guardar, hoja, normal, opcion, parar, pedir_portada  # noqa: E402
from voz import conseguir as conseguir_voz, palabras as palabras_de_la_voz  # noqa: E402

# ── El estilo (ESTILO.md) ────────────────────────────────────────────────────────────────────────────────────────
FPS = 30
TAMANO = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
TIPOS = ["demo", "leccion", "presentadora", "sketch"]
# Fondo oscuro y un acento: lo demás sale de ellos. La de serie es la medida en las referencias (azul petróleo y menta).
PALETAS = {
    "menta": ("#0A2A2C", "#5EE6B5"),
    "noche": ("#0D1626", "#FFB547"),
    "coral": ("#1C1217", "#FF6B5A"),
    "cielo": ("#081C33", "#4CC9F0"),
}
ANTES = 0.10  # s que un plano se adelanta a su palabra: lo nuevo ya está cuando se oye
# El sketch: cada clip se corta a esto de su última palabra (Veo deja de 1 a 2 s en que nadie habla), nunca dura menos
# de lo otro, y el cierre va sin voz.
MARGEN_SKETCH = 0.35
# Veo empieza cada clip con casi un segundo callado. En TikTok el primer segundo decide si se mira: cada clip entra
# ANTES_DE_HABLAR antes de su primera palabra, si calla más que eso.
ANTES_DE_HABLAR = 0.15
CLIP_MINIMO = 2.0
CIERRE_SKETCH = 3.6
MINIMO = 0.7  # s que dura como poco un plano
COLA = 1.2  # s que el cierre sigue después de la última palabra
PALABRAS_POR_SEGUNDO = 3.0  # la mediana de las referencias: para --revisa, sin voz todavía

# Cada plano: sus campos obligatorios y el tope de letras de sus textos.
PLANOS = {
    "gancho": (["texto"], {"texto": 44, "aviso": 60}),
    "pantalla": (["captura"], {"titulo": 50}),
    "avisos": (["avisos"], {"titulo": 50}),
    "cifra": (["cifra"], {"titulo": 50, "cifra": 12, "pie": 32}),
    "lista": (["filas"], {"titulo": 50}),
    "comparar": (["antes", "despues"], {"titulo": 50, "sin": 20, "con": 20}),
    "grafico": (["valores"], {"titulo": 50, "nota": 28}),
    "imagen": (["pide"], {"titulo": 50, "pide": 220}),
    "clip": (["pide"], {"titulo": 50, "pide": 220}),
    "cierre": ([], {"oferta": 32, "cta": 34, "codigo": 16}),
}
# Lo que estos planos dicen en grande: mientras están, no van subtítulos encima.
SIN_SUBTITULOS = ("gancho", "cierre")
# Lo que cuesta un clip de 8 s, de OPCIONES_CLIPS en shared/flow.ts (si cambia allá, cambia aquí).
CREDITOS = {"Veo 3.1 - Lite": 10, "Veo 3.1 - Fast": 20, "Veo 3.1 - Quality": 100,
            "Omni 1.2 Flash": 24, "Omni 1.1 Flash": 12, "Google Gemini": 0, "Google Vids · Omni": 0}
EXTENSIONES = (".png", ".jpg", ".jpeg", ".webp")


def texto_de(valor) -> str:
    return " ".join(str(valor or "").split())


# ── Colores ──────────────────────────────────────────────────────────────────────────────────────────────────────
def _rgb(h: str) -> tuple[int, int, int]:
    return int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16)


def mezclar(a: str, b: str, x: float) -> str:
    return "#" + "".join(f"{round(p + (q - p) * x):02X}" for p, q in zip(_rgb(a), _rgb(b)))


def luz(h: str) -> float:
    """Luminancia relativa (WCAG)."""
    def canal(c):
        c /= 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (canal(c) for c in _rgb(h))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contraste(a: str, b: str) -> float:
    x, y = sorted((luz(a), luz(b)), reverse=True)
    return (x + 0.05) / (y + 0.05)


def es_color(h) -> bool:
    return isinstance(h, str) and bool(re.fullmatch(r"#[0-9a-fA-F]{6}", h))


def paleta_de(fondo: str, acento: str) -> dict:
    return {"fondo": fondo.upper(), "fondo2": mezclar(fondo, acento, 0.16), "acento": acento.upper(),
            "alerta": "#FF5A5F", "texto": "#FFFFFF", "tenue": mezclar("#FFFFFF", fondo, 0.38),
            "tarjeta": mezclar(fondo, "#FFFFFF", 0.07)}


# ── El producto ──────────────────────────────────────────────────────────────────────────────────────────────────
def carpeta_del_producto(raiz: Path, slug: str) -> Path | None:
    """`productos/<slug>` en la carpeta del video o en una de las tres de arriba (la de la card)."""
    for base in [raiz, *list(raiz.parents)[:3]]:
        d = base / "productos" / slug
        if (d / "producto.json").is_file():
            return d
    return None


def leer_producto(raiz: Path, slug: str) -> tuple[dict | None, list[str]]:
    """El producto con sus capturas, o los ✗ de lo que le falta. Sus datos los escribe el agente una vez por producto."""
    if not slug or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,40}", slug):
        return None, ["producto: el nombre de su carpeta en productos/, en minúsculas y con guiones (p. ej. «tu-app»)"]
    d = carpeta_del_producto(raiz, slug)
    if not d:
        return None, [f"producto: no está productos/{slug}/producto.json; sácalo con capturar.mjs <url> (SKILL.md, paso 1)"]
    try:
        p = json.loads((d / "producto.json").read_text(encoding="utf-8-sig"))
    except ValueError as err:
        return None, [f"productos/{slug}/producto.json no es JSON: {err}"]
    e = []
    if not 1 <= len(texto_de(p.get("nombre"))) <= 18:
        e.append("producto.json: «nombre», de 1 a 18 letras (va en el cierre)")
    if not 3 <= len(texto_de(p.get("web"))) <= 32:
        e.append("producto.json: «web», la dirección corta que se lee (tuapp.com), hasta 32 letras")
    for campo, tope in (("oferta", 32), ("cta", 34), ("codigo", 16)):
        if len(texto_de(p.get(campo))) > tope:
            e.append(f"producto.json: «{campo}» pasa de {tope} letras")
    colores = p.get("colores") or {}
    if colores:
        fondo, acento = colores.get("fondo"), colores.get("acento")
        if not es_color(fondo) or not es_color(acento):
            e.append("producto.json: «colores» lleva «fondo» y «acento» como #RRGGBB")
        else:
            if luz(fondo) > 0.06:
                e.append(f"producto.json: el fondo {fondo} es claro; el estilo va sobre oscuro (usa el tono más oscuro de la marca)")
            if contraste(fondo, acento) < 3:
                e.append(f"producto.json: el acento {acento} casi no se ve sobre {fondo}; elige uno más vivo")
    logo = texto_de(p.get("logo"))
    if logo and not (d / logo).is_file():
        e.append(f"producto.json: el logo {logo} no está en productos/{slug}/")
    capturas = {}
    for archivo in sorted((d / "capturas").glob("*")) if (d / "capturas").is_dir() else []:
        if archivo.suffix.lower() in EXTENSIONES:
            capturas[archivo.stem] = archivo
    # Los logos de otras marcas, si el usuario los dejó (marcas/hotmart.png): el `dato` de esa marca lo lleva. Nunca se
    # dibujan ni se bajan: solo los que él puso.
    marcas = {}
    for archivo in sorted((d / "marcas").glob("*")) if (d / "marcas").is_dir() else []:
        if archivo.suffix.lower() in EXTENSIONES:
            marcas[clave_marca(archivo.stem)] = archivo
    p["_dir"], p["_slug"], p["_capturas"], p["_marcas"] = d, slug, capturas, marcas
    return p, e


def clave_marca(nombre: str) -> str:
    """«Hotmart · Perú» y «hotmart.png» dan «hotmart»: lo de antes del primer separador, sin tildes ni signos."""
    base = re.split(r"[·|,(]", nombre)[0]
    base = unicodedata.normalize("NFKD", base).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", base)


# ── El guion ─────────────────────────────────────────────────────────────────────────────────────────────────────
def fichas_de(guion: str) -> list[dict]:
    """
    Las palabras del guion como se ven en los subtítulos: su texto, la palabra normalizada (la misma lista que usa
    `anclar`) y si va entre *asteriscos* (la clave, en el color de acento). Sin títulos ni comentarios.
    """
    texto = re.sub(r"<!--.*?-->", "", guion, flags=re.S)
    lineas = [l for l in texto.splitlines() if not l.lstrip().startswith("#")]
    fichas, dentro = [], False
    for crudo in " ".join(lineas).split():
        marcas = crudo.count("*")
        acento = dentro or marcas > 0
        if marcas % 2:
            dentro = not dentro
        limpio = crudo.replace("*", "")
        n = normal(limpio)
        if not n:
            # Una raya o un signo suelto: no es palabra, pero corta el subtítulo.
            if fichas:
                fichas[-1]["corta"] = True
            continue
        fichas.append({"texto": limpio, "n": n, "acento": acento, "corta": bool(re.search(r"[.,;:?!…]$", limpio))})
    return fichas


def narracion(guion: str) -> str:
    """Lo que dice la voz: el guion sin títulos, comentarios ni asteriscos."""
    texto = re.sub(r"<!--.*?-->", "", guion, flags=re.S)
    lineas = [l for l in texto.splitlines() if not l.lstrip().startswith("#")]
    return " ".join(" ".join(lineas).replace("*", "").split())


def estimar(fichas: list[dict]) -> list[tuple[float, float]]:
    """Segundos de cada palabra sin la voz todavía (para --revisa y --fotos): 3 palabras por segundo y su pausa."""
    t, salida = 0.15, []
    for f in fichas:
        salida.append((round(t, 3), round(t + 0.33, 3)))
        t += 1 / PALABRAS_POR_SEGUNDO + (0.25 if f["corta"] else 0)
    return salida


def oidas(fichas: list[dict], dichos: list[dict]) -> list[tuple[float, float] | None]:
    """El segundo de cada palabra del guion que la voz dijo igual (WhisperX); `None` en las que no se emparejan."""
    a = [f["n"] for f in fichas]
    b = [normal(p["w"]) for p in dichos]
    t: list = [None] * len(a)
    for bloque in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for k in range(bloque.size):
            p = dichos[bloque.b + k]
            t[bloque.a + k] = (p["s"], p["e"])
    return t


def alinear(fichas: list[dict], dichos: list[dict]) -> tuple[list[tuple[float, float]], float]:
    """
    El segundo de cada palabra del guion: se empareja con lo que dijo la voz y lo que no se empareja (una cifra que la
    voz dice en letras, una palabra que entendió mal) se reparte en su hueco. Devuelve también qué parte del guion se
    emparejó: si es poca, la voz no dice este guion.
    """
    t = oidas(fichas, dichos)
    emparejadas = sum(1 for x in t if x) / max(1, len(t))
    i = 0
    while i < len(t):
        if t[i] is not None:
            i += 1
            continue
        j = i
        while j < len(t) and t[j] is None:
            j += 1
        desde = t[i - 1][1] if i else (dichos[0]["s"] if dichos else 0.0)
        hasta = t[j][0] if j < len(t) else (dichos[-1]["e"] if dichos else desde + 0.4 * (j - i))
        hasta = max(hasta, desde)
        paso = (hasta - desde) / (j - i)
        for k in range(i, j):
            t[k] = (round(desde + paso * (k - i), 3), round(desde + paso * (k - i + 1), 3))
        i = j
    return t, emparejadas


def subtitulos_de(fichas: list[dict], t: list[tuple[float, float]], ocultar: list[tuple[float, float]]) -> list[dict]:
    """
    Los subtítulos: de una a tres palabras (14 letras como mucho), cortados donde el guion pone un signo o la voz
    respira. Mientras un plano ya dice el texto en grande (`SIN_SUBTITULOS`), no van.
    """
    def letras(grupo):
        return sum(len(fichas[k]["texto"]) for k in grupo) + len(grupo) - 1

    grupos, actual = [], []
    for i, f in enumerate(fichas):
        if actual and letras(actual + [i]) > 16:
            grupos.append(actual)
            actual = []
        actual.append(i)
        siguiente = i + 1 < len(fichas)
        respira = siguiente and t[i + 1][0] - t[i][1] > 0.3
        if f.get("corta") or len(actual) == 3 or respira or not siguiente:
            grupos.append(actual)
            actual = []
    salida = []
    for n, g in enumerate(grupos):
        s = t[g[0]][0]
        e = t[g[-1]][1] + 0.35
        if n + 1 < len(grupos):
            e = min(e, t[grupos[n + 1][0]][0])
        if any(a <= s < b for a, b in ocultar):
            continue
        palabras = [{"texto": re.sub(r"[.,;:…]+$", "", fichas[k]["texto"]), "acento": fichas[k]["acento"]} for k in g]
        salida.append({"s": round(s, 3), "e": round(e, 3), "palabras": palabras})
    return salida


# ── El plan ──────────────────────────────────────────────────────────────────────────────────────────────────────
def punto(v) -> bool:
    return isinstance(v, list) and len(v) == 2 and all(isinstance(x, (int, float)) and 0 <= x <= 1 for x in v)


def lineas_ok(texto: str, max_lineas: int, max_letras: int) -> bool:
    partes = [p.strip() for p in texto.replace("*", "").split("|")]
    return len(partes) <= max_lineas and all(len(p) <= max_letras for p in partes)


def dialogo_de(momentos: list) -> str:
    """El guion de un sketch: lo que dice cada clip, en orden."""
    return " ".join(texto_de(m.get("dice")) for m in momentos if isinstance(m, dict) and m.get("plano") == "clip")


def estimar_sketch(momentos: list) -> tuple[list[float], list[tuple[float, float]]]:
    """Sin los clips todavía: cada uno dura lo que tardan sus palabras (2,8 por segundo) y un poco, de 2 a 8 s."""
    cortes, tiempos, inicio = [], [], 0.0
    for m in momentos:
        if not isinstance(m, dict) or m.get("plano") != "clip":
            continue
        n = len(fichas_de(texto_de(m.get("dice"))))
        dura = round(min(8.0, max(CLIP_MINIMO, n / 2.8 + 0.9)) * FPS) / FPS
        tiempos += [(round(inicio + 0.4 + i / 2.8, 3), round(inicio + 0.4 + i / 2.8 + 0.3, 3)) for i in range(n)]
        cortes.append(dura)
        inicio += dura
    return cortes, tiempos


def plan_de(datos: dict, guion: str, producto: dict | None, tiempos: list[tuple[float, float]] | None = None,
            cortes: list[float] | None = None) -> tuple[dict, list[str]]:
    """
    Comprueba momentos.json y, si está bien, devuelve el plan que dibuja el director (kit/venta.js). Dice todos los ✗
    de una vez. Cada plano entra cuando la voz dice su `palabra`: con `tiempos` (el segundo de cada palabra del guion,
    de `alinear`) es el de verdad; sin ellos, uno estimado para revisar y mirar.

    El sketch no tiene narración: el guion es lo que dicen los clips (`dice`), y cada plano dura lo que su clip ya
    cortado (`cortes`, de `montar_sketch`; sin ellos, estimado). El cierre va después, sin voz.
    """
    e = []
    formato = datos.get("formato", "vertical")
    if formato not in TAMANO:
        e.append("formato debe ser vertical u horizontal")
        formato = "vertical"
    tipo = datos.get("tipo", "demo")
    if tipo not in TIPOS:
        e.append(f"tipo debe ser uno de {', '.join(TIPOS)}")
        tipo = "demo"
    if producto is None:
        e.append("falta el producto")
        producto = {"nombre": "", "web": "", "_capturas": {}}
    momentos = datos.get("momentos")
    sketch = tipo == "sketch"
    if not isinstance(momentos, list) or not (3 if sketch else 4) <= len(momentos) <= 14:
        return {}, e + ["momentos: de 4 a 14 planos, en el orden en que se dicen"]
    if not all(isinstance(m, dict) for m in momentos):
        return {}, e + ["cada momento debe ser un objeto"]
    if sketch:
        guion = dialogo_de(momentos)
    fichas = fichas_de(guion)
    donde_guion = "lo que dicen los clips («dice»)" if sketch else "guion.md"
    if len(fichas) < 12:
        return {}, e + [f"{donde_guion}: de 12 palabras para arriba (un video de 15 a 45 s son 40 a 110)"]
    if not any(f["acento"] for f in fichas):
        e.append(f"{donde_guion}: marca entre *asteriscos* las palabras clave (una o dos por frase): salen en el color de acento")
    if sketch:
        if cortes is None:
            cortes, tiempos = estimar_sketch(momentos)
        t = tiempos
        inicios = [round(sum(cortes[:k]), 4) for k in range(len(cortes) + 1)]
        final = round(sum(cortes) + CIERRE_SKETCH, 4)
    else:
        indices, fallos = anclar(momentos, [f["n"] for f in fichas], "el guion")
        e.extend(fallos)
        if fallos:
            return {}, e
        t = tiempos or estimar(fichas)
        # Los inicios: un poco antes de su palabra, en un cuadro entero.
        inicios = [0.0] + [math.floor(max(0.0, t[i][0] - ANTES) * FPS) / FPS for i in indices[1:]]
        final = math.ceil((t[-1][1] + COLA) * FPS) / FPS
    capturas = producto.get("_capturas", {})
    nombres_capturas = ", ".join(capturas) or "ninguna todavía (capturar.mjs)"
    escenas, titulo_antes = [], None

    for k, m in enumerate(momentos):
        donde = f"momento {k + 1}" + ("" if sketch else f" («{m.get('palabra', '')}»)")
        plano = m.get("plano")
        if plano not in PLANOS:
            e.append(f"{donde}: plano debe ser uno de {', '.join(PLANOS)}")
            continue
        if sketch and plano not in ("clip", "cierre"):
            e.append(f"{donde}: el sketch son «clip» con su diálogo y un «cierre» al final")
            continue
        obligatorios, topes = PLANOS[plano]
        if sketch and plano == "clip":
            # Los clips del sketch no se piden aquí: los hace el agente con sus personajes (SKILL.md, «El sketch»).
            obligatorios, topes = ["archivo", "dice"], {"dice": 150, "aviso": 60, "dato": 80}
            if m.get("archivo") and not re.fullmatch(r"[\w./-]+\.mp4", str(m["archivo"])):
                e.append(f"{donde} (clip): «archivo» es la ruta del clip dentro de la carpeta del video (clips/esc-01.mp4)")
            if not 2 <= len(fichas_de(texto_de(m.get("dice")))) <= 24:
                e.append(f"{donde} (clip): «dice», lo que se dice en el clip, de 2 a 24 palabras (8 s de Veo)")
            if m.get("dato") and not 2 <= len([x for x in str(m["dato"]).split("|") if x.strip()]) <= 3:
                e.append(f"{donde} (clip): «dato» es «De quién|la cifra» («Hotmart|9,9 % + US$ 0,50 por venta»), con una nota si hace falta")
            if m.get("dato") and m.get("aviso"):
                e.append(f"{donde} (clip): «dato» (lo de otra plataforma) o «aviso» (lo que hace la app), no los dos")
        for campo in obligatorios:
            if not m.get(campo):
                e.append(f"{donde} ({plano}): falta «{campo}»")
        for campo, tope in topes.items():
            if isinstance(m.get(campo), str) and len(texto_de(m[campo])) > tope:
                e.append(f"{donde} ({plano}): «{campo}» pasa de {tope} letras; en pantalla no se lee")
        desde = inicios[min(k, len(inicios) - 1)]
        hasta = inicios[k + 1] if k + 1 < len(inicios) else final
        dura = round(hasta - desde, 4)
        if dura < MINIMO:
            e.append(f"{donde}: dura {dura:.2f} s, la voz dice su palabra casi encima de la anterior; junta los dos")

        titulo = texto_de(m.get("titulo"))
        if titulo and not lineas_ok(titulo, 2, 26):
            e.append(f"{donde}: «titulo» es de una o dos líneas («primera|segunda») de 26 letras como mucho")
        if plano == "gancho" and not lineas_ok(texto_de(m.get("texto")), 3, 18):
            e.append(f"{donde} (gancho): «texto» de dos o tres líneas cortas («¿Vendes|ebooks?»), 18 letras cada una")
        captura = texto_de(m.get("captura"))
        imagen = None
        if captura:
            if captura not in capturas:
                e.append(f"{donde}: la captura «{captura}» no está en productos/{producto.get('_slug', '?')}/capturas. "
                         f"Hay: {nombres_capturas}")
            else:
                imagen = "material/producto/" + capturas[captura].name
        if plano == "pantalla":
            if m.get("marco") not in (None, "movil", "pc"):
                e.append(f"{donde} (pantalla): marco es «movil» o «pc»")
            for campo in ("foco", "toque"):
                if campo in m and not punto(m[campo]):
                    e.append(f"{donde} (pantalla): «{campo}» es [x, y] de 0 a 1 dentro de la captura")
            if "desliza" in m and not (isinstance(m["desliza"], bool) or punto(m["desliza"])):
                e.append(f"{donde} (pantalla): «desliza» es true (toda la captura) o [desde, hasta], de 0 a 1 de su alto")
        if plano == "avisos":
            avisos = m.get("avisos")
            if not isinstance(avisos, list) or not 1 <= len(avisos) <= 4 or any(len(texto_de(a)) > 60 for a in avisos):
                e.append(f"{donde} (avisos): «avisos», de 1 a 4, cada uno «Título|detalle» de 60 letras como mucho")
        if plano == "lista":
            filas = m.get("filas")
            if not isinstance(filas, list) or not 2 <= len(filas) <= 5 or any(len(texto_de(f)) > 30 for f in filas):
                e.append(f"{donde} (lista): «filas», de 2 a 5, de 30 letras como mucho")
        if plano == "comparar":
            for campo in ("antes", "despues"):
                filas = m.get(campo)
                if not isinstance(filas, list) or not 1 <= len(filas) <= 4 or any(len(texto_de(f)) > 26 for f in filas):
                    e.append(f"{donde} (comparar): «{campo}», de 1 a 4 filas de 26 letras como mucho")
        if plano == "grafico":
            valores = m.get("valores")
            if not isinstance(valores, list) or not 2 <= len(valores) <= 7 or not all(isinstance(v, (int, float)) and v >= 0 for v in valores):
                e.append(f"{donde} (grafico): «valores», de 2 a 7 números")
            elif m.get("etiquetas") is not None and (not isinstance(m["etiquetas"], list) or len(m["etiquetas"]) != len(valores)
                                                     or any(len(texto_de(x)) > 8 for x in m["etiquetas"])):
                e.append(f"{donde} (grafico): «etiquetas», una por valor y de 8 letras como mucho")
            if "limite" in m and not isinstance(m["limite"], (int, float)):
                e.append(f"{donde} (grafico): «limite» es un número")
        if plano == "clip" and dura > 8 and not sketch:
            e.append(f"{donde} (clip): dura {dura:.1f} s y un clip de Flow dura 8; ancla el plano siguiente antes")
        if plano == "cierre" and k != len(momentos) - 1:
            e.append(f"{donde}: «cierre» es el último plano")

        escena = {c: v for c, v in m.items() if c not in ("palabra", "vez", "captura", "plano", "titulo", "archivo")}
        if sketch and plano == "clip":
            escena["video"] = m.get("archivo")
        escena.update({"plano": plano, "desde": round(desde, 4), "dura": dura})
        if titulo:
            escena["titulo"] = titulo
            escena["tituloSigue"] = titulo == titulo_antes
        titulo_antes = titulo or None
        if imagen:
            escena["imagen"] = imagen
        logo_marca = producto.get("_marcas", {}).get(clave_marca(texto_de(m.get("dato")))) if m.get("dato") else None
        if logo_marca:
            escena["logo"] = "material/producto/" + logo_marca.name
        if plano == "cierre":
            for campo in ("oferta", "cta", "codigo"):
                escena[campo] = texto_de(m.get(campo) or producto.get(campo)) or None
            escena["cta"] = escena["cta"] or "Link en mi perfil"
        escenas.append(escena)

    primero = momentos[0]
    if sketch:
        if not texto_de(datos.get("portada")):
            e.append("portada: en el sketch, de 2 a 6 palabras del conflicto («¿Una tienda por idioma?»): van sobre el primer cuadro")
    elif primero.get("plano") != "gancho" and not (primero.get("plano") == "clip" and primero.get("titulo")):
        e.append("el primer plano es el «gancho» (o, con presentadora, un «clip» con «titulo»): lo que para el dedo")
    if momentos[-1].get("plano") != "cierre":
        e.append("el último momento es el «cierre»: la marca, la oferta y qué hacer")
    planos = [m.get("plano") for m in momentos]
    if tipo == "demo" and planos.count("pantalla") < 2:
        e.append("tipo demo: enseña la app con dos planos «pantalla» o más")
    if tipo == "presentadora" and "clip" not in planos:
        e.append("tipo presentadora: lleva al menos un «clip» con la presentadora")
    if not any(m.get("captura") for m in momentos) and tipo not in ("leccion", "sketch"):
        e.append("enseña la app de verdad: al menos un plano con «captura»")
    # El usuario vio que las capturas de su plataforma en medio del sketch cortaban la historia y hacían perder vistas.
    if sketch and any(m.get("captura") for m in momentos):
        e.append("el sketch no lleva «captura»: la app se nombra en la conversación y va en el cierre, no en pantallas")
    if not 8 <= final <= 75:
        e.append(f"el video dura {final:.1f} s: el guion es para 15 a 45 s (de 8 a 75 como mucho)")

    ancho, alto = TAMANO[formato]
    colores = producto.get("colores") or {}
    nombre_paleta = datos.get("paleta")
    if nombre_paleta and nombre_paleta not in PALETAS:
        e.append(f"paleta debe ser una de {', '.join(PALETAS)} (o quitarla: manda la del producto)")
        nombre_paleta = None
    if nombre_paleta or not (es_color(colores.get("fondo")) and es_color(colores.get("acento"))):
        fondo, acento = PALETAS[nombre_paleta or "menta"]
    else:
        fondo, acento = colores["fondo"], colores["acento"]
    ganchos = [s for s in escenas if s["plano"] == "gancho"]
    portada = texto_de(datos.get("portada")) or (ganchos[0]["texto"].replace("|", " ").replace("*", "") if ganchos else "")
    if len(portada) > 40:
        e.append("portada: de 2 a 6 palabras enormes, 40 letras como mucho")
    capitulo = texto_de(datos.get("capitulo"))
    if len(capitulo) > 24:
        e.append("capitulo: corto, 24 letras como mucho («T1 · Cap. 3»)")
    ocultar = [(s["desde"], s["desde"] + s["dura"]) for s in escenas if s["plano"] in SIN_SUBTITULOS]
    logo = texto_de(producto.get("logo"))
    plan = {"ancho": ancho, "alto": alto, "fps": FPS, "duracion": round(final, 4), "tipo": tipo,
            "paleta": paleta_de(fondo, acento), "marca": texto_de(producto.get("nombre")),
            "web": texto_de(producto.get("web")), "logo": f"material/producto/{Path(logo).name}" if logo else None,
            "semilla": int(hashlib.sha1(guion.encode()).hexdigest()[:6], 16), "portada": portada, "capitulo": capitulo or None,
            "escenas": escenas, "subtitulos": subtitulos_de(fichas, t, ocultar)}
    return plan, e


def copiar_producto(raiz: Path, plan: dict, producto: dict) -> None:
    """Las capturas y el logo que usa el plan, a material/producto: render.mjs solo sirve la carpeta del video."""
    destino = raiz / "material" / "producto"
    destino.mkdir(parents=True, exist_ok=True)
    rutas = {s[c] for s in plan["escenas"] for c in ("imagen", "logo") if s.get(c)}
    if plan.get("logo"):
        rutas.add(plan["logo"])
    por_nombre = {p.name: p for p in [*producto["_capturas"].values(), *producto.get("_marcas", {}).values()]}
    if producto.get("logo"):
        logo = producto["_dir"] / producto["logo"]
        por_nombre[logo.name] = logo
    for ruta in rutas:
        origen = por_nombre.get(Path(ruta).name)
        final = raiz / ruta
        if origen and (not final.is_file() or final.stat().st_mtime < origen.stat().st_mtime):
            shutil.copy2(origen, final)


def pegar_material(raiz: Path, plan: dict) -> None:
    """Vuelve a enganchar con el plan lo ya generado en `material/` (el plan se rehace en cada corrida)."""
    try:
        piezas = json.loads((raiz / "material" / "estado.json").read_text(encoding="utf-8-sig")).get("piezas", {})
    except (OSError, ValueError):
        piezas = {}
    for clave, pieza in piezas.items():
        i = int(clave)
        if pieza.get("estado") != "lista" or i >= len(plan["escenas"]):
            continue
        escena = plan["escenas"][i]
        if pieza.get("plano") != escena["plano"]:
            continue
        if pieza.get("cuadros") and (raiz / pieza["cuadros"]).is_dir():
            escena["cuadros"], escena["n"] = pieza["cuadros"], pieza["n"]
        elif pieza.get("archivo") and (raiz / pieza["archivo"]).is_file():
            escena["archivo"] = pieza["archivo"]


def cuenta(plan: dict, con: str, clips: str, resolucion: str) -> str:
    """Lo que este video va a pedir y lo que cuesta, para decirlo antes de gastarlo."""
    import material
    pedidos = material.pedidos_de(plan, con, clips, resolucion)
    imagenes = [p for p in pedidos if p["tipo"] == "imagen"]
    videos = [p for p in pedidos if p["tipo"] == "video"]
    if not pedidos:
        return "no pide material generado"
    partes = []
    if imagenes:
        quien = "ChatGPT" if con == "chatgpt" else f"Flow, {con}" if con else "nadie elegido todavía (línea «Imágenes:»)"
        partes.append(f"{len(imagenes)} imagen(es) con {quien}" + (", sin créditos de Flow" if con and con != "chatgpt" else ""))
    if videos:
        cada = CREDITOS.get(clips, 20)
        partes.append(f"{len(videos)} clip(s) con {clips}: {cada} créditos cada uno, {cada * len(videos)} en total")
    return "va a pedir " + " y ".join(partes)


# ── Los efectos ──────────────────────────────────────────────────────────────────────────────────────────────────
SR = 48000


def _sonido(nombre: str) -> list[float]:
    """Los efectos del estilo, hechos con senos y ruido con semilla: siempre iguales, sin muestras de nadie."""
    import random
    azar = random.Random(7)
    if nombre == "aviso":  # dos notas que se apagan: el aviso del teléfono
        n = int(SR * 0.55)
        return [math.exp(-7 * (i / SR)) * (0.45 * math.sin(2 * math.pi * 1318.5 * i / SR)
                + (0.4 * math.sin(2 * math.pi * 1975.5 * (i / SR - 0.09)) if i / SR > 0.09 else 0)) for i in range(n)]
    if nombre == "pop":  # una fila que entra, un toque
        n = int(SR * 0.12)
        return [0.6 * math.exp(-38 * (i / SR)) * math.sin(2 * math.pi * (520 + 900 * math.exp(-35 * i / SR)) * i / SR)
                for i in range(n)]
    if nombre == "paso":  # el cruce entre planos: un soplo corto de ruido suavizado
        n = int(SR * 0.26)
        salida, a = [], 0.0
        for i in range(n):
            a += 0.18 * (azar.uniform(-1, 1) - a)
            salida.append(0.32 * math.sin(math.pi * i / n) ** 2 * a)
        return salida
    if nombre == "golpe":  # un dato que cae: un golpe grave y corto
        n = int(SR * 0.3)
        return [0.7 * math.exp(-16 * (i / SR)) * math.sin(2 * math.pi * (70 + 110 * math.exp(-30 * i / SR)) * i / SR)
                for i in range(n)]
    if nombre == "brillo":  # el logo del cierre
        n = int(SR * 0.9)
        notas = (1046.5, 1318.5, 1568.0, 2093.0)
        return [sum(0.18 * math.exp(-4 * max(0, i / SR - k * 0.06)) * math.sin(2 * math.pi * f * (i / SR - k * 0.06))
                    for k, f in enumerate(notas) if i / SR >= k * 0.06) for i in range(n)]
    raise ValueError(nombre)


def efectos_de(plan: dict) -> list[tuple[float, str, float]]:
    """Cuándo suena cada efecto (segundo, cuál, volumen), con los mismos tiempos con que el director anima."""
    salida = []
    for i, s in enumerate(plan["escenas"]):
        d = s["desde"]
        # Entre dos clips del sketch el soplo va bajo, con el golpe de zoom: no tapa la primera palabra.
        if i:
            salida.append((d, "paso", 0.3 if s["plano"] == "clip" and plan["escenas"][i - 1]["plano"] == "clip" else 0.5))
        if s["plano"] == "clip" and s.get("aviso"):
            salida.append((d + 0.45, "aviso", 0.7))
        if s["plano"] == "clip" and s.get("dato"):
            salida.append((d + 0.45, "golpe", 0.7))
        if s["plano"] == "clip" and s.get("imagen"):
            salida.append((d + 0.1, "pop", 0.55))
        if s["plano"] == "gancho" and s.get("aviso"):
            salida.append((d + 0.35, "aviso", 0.7))
        if s["plano"] == "avisos":
            salida += [(d + 0.15 + k * 0.28, "aviso", 0.6) for k in range(min(4, len(s.get("avisos", []))))]
        if s["plano"] == "lista":
            salida += [(d + 0.35 + k * 0.28, "pop", 0.5) for k in range(min(5, len(s.get("filas", []))))]
        if s["plano"] == "pantalla" and s.get("toque"):
            salida.append((d + s["dura"] * 0.5, "pop", 0.6))
        if s["plano"] == "cierre":
            salida.append((d + 0.05, "brillo", 0.55))
    return [(round(t, 3), n, v) for t, n, v in salida if t < plan["duracion"]]


def escribir_efectos(plan: dict, salida: Path) -> None:
    """Una pista de efectos del largo del video, mono a 48 kHz (FFmpeg la abre a estéreo al mezclarla)."""
    largo = int(plan["duracion"] * SR) + 1
    pista = [0.0] * largo
    hechos = {}
    for t, nombre, volumen in efectos_de(plan):
        sonido = hechos.setdefault(nombre, _sonido(nombre))
        i0 = int(t * SR)
        for k, x in enumerate(sonido[: max(0, largo - i0)]):
            pista[i0 + k] += x * volumen
    salida.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(salida), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(array("h", (int(max(-1.0, min(1.0, x)) * 32000) for x in pista)).tobytes())


# ── El sketch ────────────────────────────────────────────────────────────────────────────────────────────────────
def largo_de(video: Path) -> float:
    """Lo que dura la imagen de un clip (el audio de Flow dura unas centésimas más)."""
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration",
                        "-of", "csv=p=0", str(video)], capture_output=True, text=True, check=True)
    return float(r.stdout.split()[0])


def con_sonido(video: Path) -> bool:
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0",
                        str(video)], capture_output=True, text=True)
    return bool(r.stdout.strip())


def juntar_audio(videos: list[Path], largos: list[float], salida: Path, desde: list[float] | None = None) -> None:
    """El audio de los clips, uno tras otro y cada uno de su largo desde su segundo `desde` (el que no trae audio, en silencio)."""
    entradas, partes = [], []
    for i, (v, d) in enumerate(zip(videos, largos)):
        a = desde[i] if desde else 0.0
        entradas += ["-i", str(v)]
        fuente = f"[{i}:a]" if con_sonido(v) else f"anullsrc=r=48000:cl=stereo,"
        partes.append(f"{fuente}aresample=48000,aformat=channel_layouts=stereo,atrim={a:.3f}:{a + d:.3f},asetpts=PTS-STARTPTS,"
                      f"apad=whole_dur={d:.3f}[a{i}]")
    filtro = ";".join(partes) + ";" + "".join(f"[a{i}]" for i in range(len(videos))) + f"concat=n={len(videos)}:v=0:a=1"
    salida.parent.mkdir(parents=True, exist_ok=True)
    correr("ffmpeg", "-nostdin", "-v", "error", "-y", *entradas, "-filter_complex", filtro, "-ar", "48000", "-ac", "2",
           "-c:a", "pcm_s16le", salida)


def montar_sketch(raiz: Path, momentos: list, reloj) -> tuple[list[float], list[tuple[float, float]], list[str], list[float]]:
    """
    Corta y junta los clips del sketch. Transcribe su audio entero de una vez (el Whisper de JARVIS), empareja lo que
    oye con lo que debía decir cada clip (`dice`) y corta cada clip a `MARGEN_SKETCH` de su última palabra: Veo deja de
    1 a 2 s en que nadie habla. También al principio: entra `ANTES_DE_HABLAR` antes de su primera palabra. `hasta` en un
    momento lo corta en ese segundo (para un gesto después de la última palabra). Devuelve lo que dura cada clip ya
    cortado, el segundo de cada palabra en el video final, los avisos de los clips que no dicen lo suyo y el segundo en
    que entra cada clip. Deja la voz ya cortada en fuentes/voz/sketch.wav.
    """
    clips = [m for m in momentos if m.get("plano") == "clip"]
    videos = [raiz / m["archivo"] for m in clips]
    faltan = [m["archivo"] for m, v in zip(clips, videos) if not v.is_file()]
    if faltan:
        sys.exit(f"✗ faltan los clips {', '.join(faltan)}: pídelos en Flow (SKILL.md, «El sketch»)")
    largos = [largo_de(v) for v in videos]
    voz = raiz / "fuentes" / "voz"
    firma = [[str(m["archivo"]), v.stat().st_size, v.stat().st_mtime_ns] for m, v in zip(clips, videos)]
    marca = voz / "sketch.json"
    if not (voz / "original.wav").is_file() or not marca.is_file() or json.loads(marca.read_text(encoding="utf-8-sig")) != firma:
        reloj.paso(f"el audio de los {len(videos)} clips")
        juntar_audio(videos, largos, voz / "original.wav")
        guardar(marca, firma)
    dichos = palabras_de_la_voz(raiz, reloj)

    fichas = fichas_de(dialogo_de(momentos))
    oido = oidas(fichas, dichos)
    tiempos, _ = alinear(fichas, dichos)
    cortes, finales, avisos, entradas = [], [], [], []
    desde_ficha, offset, inicio = 0, 0.0, 0.0
    for k, (m, largo) in enumerate(zip(clips, largos)):
        n = len(fichas_de(texto_de(m.get("dice"))))
        mias = range(desde_ficha, desde_ficha + n)
        # Una palabra es del clip si su mitad cae en él: Whisper a veces la empieza unas centésimas antes del corte.
        def adentro(s, e):
            return offset <= (s + e) / 2 < offset + largo

        oidas_aqui = [oido[i] for i in mias if oido[i] and adentro(*oido[i])]
        bien = len(oidas_aqui) >= max(1, n // 2)
        if not bien:
            avisos.append(f"el clip {k + 1} ({m['archivo']}) no dice lo de su «dice»: míralo y, si está mal, pídelo otra vez")
        # Dónde acaba: la última palabra de su «dice» que se oyó (o, si no se oyó, lo último que oye Whisper en el
        # clip). Whisper estira la última palabra sobre el silencio que sigue: no cuenta más de 0,9 s por palabra.
        finales_oidos = oidas_aqui if bien else [(p["s"], p["e"]) for p in dichos if adentro(p["s"], p["e"])]
        ultima = max((min(e, s + 0.9) - offset for s, e in finales_oidos), default=largo)
        primera = min((s - offset for s, _ in finales_oidos), default=0.0)
        entra = math.floor(max(0.0, primera - ANTES_DE_HABLAR) * FPS) / FPS
        corte = min(largo, max(ultima + MARGEN_SKETCH, entra + CLIP_MINIMO))
        if isinstance(m.get("hasta"), (int, float)):
            corte = min(largo, float(m["hasta"]))
        corte = math.floor(corte * FPS) / FPS
        entra = min(entra, max(0.0, corte - CLIP_MINIMO))
        dura = corte - entra
        for i in mias:
            s, e = tiempos[i]
            s = min(max(s - offset - entra, 0.0), dura)
            e = min(max(e - offset - entra, s), dura)
            finales.append((round(inicio + s, 3), round(inicio + e, 3)))
        cortes.append(round(dura, 4))
        entradas.append(entra)
        desde_ficha += n
        offset += largo
        inicio += dura
    # La voz que va al video: cada clip desde que entra hasta su corte.
    juntar_audio(videos, cortes, voz / "sketch.wav", entradas)
    return cortes, finales, avisos, entradas


def cuadros_del_sketch(raiz: Path, plan: dict) -> None:
    """Los cuadros de cada clip del sketch hasta su corte, que es lo que dibuja el director (no el MP4)."""
    import material
    for k, e in enumerate(s for s in plan["escenas"] if s["plano"] == "clip"):
        video = raiz / e["video"]
        carpeta = raiz / "material" / f"sketch-{k + 1:02d}"
        entra = e.get("entra", 0.0)
        firma = f"{video.stat().st_size}:{video.stat().st_mtime_ns}:{entra}:{e['dura']}:{plan['ancho']}x{plan['alto']}"
        apunte = carpeta / "firma.txt"
        if not apunte.is_file() or apunte.read_text(encoding="utf-8-sig") != firma:
            material.sacar_cuadros(video, carpeta, plan["ancho"], plan["alto"], plan["fps"], e["dura"], entra)
            apunte.write_text(firma, encoding="utf-8")
        # La firma entra en el plan: si el clip cambia, cambia la huella y se vuelve a dibujar.
        e["cuadros"], e["n"], e["firma"] = str(carpeta.relative_to(raiz)).replace("\\", "/"), len(list(carpeta.glob("f*.jpg"))), firma


# ── Todo junto ───────────────────────────────────────────────────────────────────────────────────────────────────
def correr(*comando, **kw):
    r = subprocess.run([str(c) for c in comando], **kw)
    if r.returncode:
        sys.exit(f"✗ falló: {' '.join(str(c) for c in comando[:3])}…")
    return r


def huella(plan: dict, raiz: Path) -> str:
    """Lo que cambia el dibujo: el plan, el kit y las capturas. Si no cambió, el render de antes sirve."""
    h = hashlib.sha256(json.dumps(plan, sort_keys=True, ensure_ascii=False).encode())
    for archivo in sorted((SKILL / "kit").rglob("*")):
        if archivo.is_file():
            h.update(archivo.name.encode())
            h.update(archivo.read_bytes())
    for archivo in sorted((raiz / "material" / "producto").glob("*")):
        h.update(archivo.name.encode())
        h.update(str(archivo.stat().st_size).encode())
    return h.hexdigest()


def leer_todo(raiz: Path) -> tuple[dict, str, dict | None, list[str]]:
    archivo = raiz / "momentos.json"
    if not archivo.is_file():
        sys.exit("✗ falta momentos.json en la carpeta del video")
    try:
        datos = json.loads(archivo.read_text(encoding="utf-8-sig"))
    except ValueError as err:
        sys.exit(f"✗ momentos.json no es JSON válido: {err}")
    guion_md = raiz / "guion.md"
    sketch = datos.get("tipo") == "sketch"
    if not guion_md.is_file() and not sketch:
        sys.exit("✗ falta guion.md: lo que dice la voz, con las palabras clave entre *asteriscos*")
    producto, errores = leer_producto(raiz, texto_de(datos.get("producto")))
    return datos, guion_md.read_text(encoding="utf-8-sig") if guion_md.is_file() else "", producto, errores


def main() -> None:
    args = sys.argv[1:]
    pista = opcion(args, "--pista")
    imagenes = opcion(args, "--imagenes")
    clips = opcion(args, "--clips") or "Veo 3.1 - Lite"
    resolucion = opcion(args, "--resolucion") or ""
    tope = opcion(args, "--tope") or ""
    raiz = Path.cwd().resolve()

    datos, guion, producto, errores = leer_todo(raiz)
    plan, mas = plan_de(datos, guion, producto)
    parar(errores + mas)
    copiar_producto(raiz, plan, producto)
    pegar_material(raiz, plan)
    guardar(raiz / "revision" / "plan.json", plan)
    # Lo que se narra, ya sin asteriscos: es lo que se le da a la voz si se genera aparte (VOZ.md).
    (raiz / "revision" / "narracion.txt").write_text(narracion(guion) + "\n", encoding="utf-8")
    # El producto en la carpeta del video: de ahí lee quien escribe su texto para redes (textosDelVideo, server/redes).
    cierre = plan["escenas"][-1]
    (raiz / "producto.md").write_text("\n".join(x for x in [
        f"Producto: {plan['marca']} ({plan['web']})", f"Qué es: {texto_de(producto.get('que_es'))}",
        f"Oferta: {cierre.get('oferta') or ''}", f"Código de descuento: {cierre.get('codigo') or ''}",
        f"Llamada a la acción: {cierre.get('cta')}"] if not x.endswith(": ")) + "\n", encoding="utf-8")
    sketch = plan["tipo"] == "sketch"
    if "--revisa" in args:
        print(f"✓ {len(plan['escenas'])} planos, ~{plan['duracion']:.0f} s estimados "
              f"({'los clips mandan' if sketch else 'la voz manda'}), {plan['ancho']}×{plan['alto']}, "
              f"{len(plan['subtitulos'])} subtítulos")
        if sketch:
            faltan = [e["video"] for e in plan["escenas"] if e.get("video") and not (raiz / e["video"]).is_file()]
            print(f"  faltan {len(faltan)} clips: {', '.join(faltan)}" if faltan else "  están todos los clips")
        else:
            print("  " + cuenta(plan, con_imagenes(raiz, imagenes), clips, resolucion))
            print(f"  la voz lee revision/narracion.txt ({len(narracion(guion).split())} palabras)")
        return

    reloj = Reloj(raiz)
    hay_voz = (raiz / "fuentes" / "voz" / "original.wav").is_file()
    hay_clips = all((raiz / e["video"]).is_file() for e in plan["escenas"] if e.get("video"))
    if sketch and ("--fotos" not in args or hay_clips):
        cortes, tiempos, avisos, entradas = montar_sketch(raiz, datos["momentos"], reloj)
        for aviso in avisos:
            print(f"  ✗ {aviso}", flush=True)
        plan, mas = plan_de(datos, guion, producto, tiempos, cortes)
        parar(mas)
        for escena, entra in zip((x for x in plan["escenas"] if x["plano"] == "clip"), entradas):
            escena["entra"] = entra
        cuadros_del_sketch(raiz, plan)
        guardar(raiz / "revision" / "plan.json", plan)
    elif sketch or ("--fotos" in args and not ("--audio" in args or "--studio" in args or hay_voz)):
        tiempos = None  # sin voz: con los tiempos estimados, para mirar el encuadre
    else:
        # El guion que lee la voz es el de narracion.txt: conseguir() lo pide con guion.md, que JARVIS limpia igual.
        conseguir_voz(raiz, args, guion, reloj)
        dichos = palabras_de_la_voz(raiz, reloj)
        tiempos, parte = alinear(fichas_de(guion), dichos)
        if parte < 0.6:
            sys.exit(f"✗ la voz no dice este guion (solo coincide el {parte:.0%}): ¿es otro audio? Pídela otra vez.")
        plan, mas = plan_de(datos, guion, producto, tiempos)
        parar(mas)
        pegar_material(raiz, plan)
        guardar(raiz / "revision" / "plan.json", plan)

    if "--fotos" in args:
        # Las de una vuelta anterior caen en otros segundos y se mezclarían con estas.
        for vieja in (raiz / "revision" / "fotos").glob("*.jpg"):
            vieja.unlink()
        momentos = ",".join(f"{s['desde'] + s['dura'] * 0.85:.2f}" for s in plan["escenas"])
        correr("node", SKILL / "scripts" / "render.mjs", raiz, "--fotos", momentos)
        print("Mira revision/fotos/: un cuadro por plano, ya asentado.")
        return

    desde = time.time()
    con = con_imagenes(raiz, imagenes)
    vertical = plan["alto"] > plan["ancho"]
    proceso = pedir_portada(
        raiz, con, plan["portada"].replace("|", " "),
        "bold social media thumbnail for an app, huge white sans-serif headline with one word in the accent colour, "
        f"a phone showing the app, dark background {plan['paleta']['fondo']} with soft bokeh, accent {plan['paleta']['acento']}",
        plan["marca"], horizontal=not vertical)

    # ── El material generado, pedido de fondo ──────────────────────────────────────────────────────────────────
    import material as mat
    pedidos = mat.pedidos_de(plan, con, clips, resolucion)
    hilo = None
    if pedidos:
        reloj.paso("material generado: " + cuenta(plan, con, clips, resolucion))
        orden = [sys.executable, "-B", "-X", "utf8", str(SKILL / "scripts" / "material.py"), str(raiz),
                 "--con", con, "--clips", clips]
        if resolucion:
            orden += ["--resolucion", resolucion]
        if tope:
            orden += ["--tope", tope]
        (raiz / "material").mkdir(exist_ok=True)
        registro = open(raiz / "material" / "material.log", "w", encoding="utf-8")
        hilo = subprocess.Popen(orden, cwd=raiz, stdin=subprocess.DEVNULL, stdout=registro, stderr=subprocess.STDOUT)

    # ── La voz con sus efectos ─────────────────────────────────────────────────────────────────────────────────
    mezcla = raiz / "fuentes" / "audio" / "mezcla.wav"
    voz_del_video = raiz / "fuentes" / "voz" / ("sketch.wav" if sketch else "original.wav")
    seña = {"dur": plan["duracion"], "efectos": efectos_de(plan),
            "voz": hashlib.sha1(voz_del_video.read_bytes()).hexdigest()[:16]}
    apunte = raiz / "fuentes" / "audio" / "mezcla.json"
    hecha = json.loads(apunte.read_text(encoding="utf-8-sig")) if apunte.is_file() else None
    if not mezcla.is_file() or hecha != json.loads(json.dumps(seña)):
        reloj.paso("voz y efectos")
        efectos = raiz / "fuentes" / "audio" / "efectos.wav"
        escribir_efectos(plan, efectos)
        crudo = raiz / "fuentes" / "audio" / "crudo.wav"
        correr("ffmpeg", "-nostdin", "-v", "error", "-y", "-i", voz_del_video, "-i", efectos,
               "-filter_complex", f"[0:a]apad,atrim=0:{plan['duracion']:.3f}[v];"
               "[1:a]aformat=channel_layouts=stereo,volume=0.55[f];"
               "[v][f]amix=inputs=2:duration=first:normalize=0", "-ar", "48000", "-ac", "2", crudo)
        correr("node", BASE / "masterizar.mjs", crudo, mezcla)
        guardar(apunte, seña)

    if hilo:
        reloj.paso("esperando el material generado")
        hilo.wait()
        try:
            piezas = json.loads((raiz / "material" / "estado.json").read_text(encoding="utf-8-sig")).get("piezas", {})
        except (OSError, ValueError):
            piezas = {}
        for clave, pieza in piezas.items():
            escena = plan["escenas"][int(clave)]
            if pieza.get("estado") == "lista":
                print(f"  plano {int(clave) + 1} ({escena['plano']}): {pieza.get('gasto', 'listo')}", flush=True)
            else:
                print(f"  ✗ plano {int(clave) + 1} ({escena['plano']}): {pieza.get('por')}; se queda sin ese material",
                      flush=True)
        pegar_material(raiz, plan)
        guardar(raiz / "revision" / "plan.json", plan)

    # ── Los cuadros ────────────────────────────────────────────────────────────────────────────────────────────
    imagen = raiz / "revision" / "_imagen.mp4"
    marca_render = raiz / "revision" / "huella.json"
    actual = huella(plan, raiz)
    hecho = json.loads(marca_render.read_text(encoding="utf-8-sig")).get("huella") if marca_render.is_file() else None
    if not imagen.is_file() or hecho != actual:
        reloj.paso(f"render de {plan['duracion']:.1f} s a {plan['fps']} fps")
        correr("node", SKILL / "scripts" / "render.mjs", raiz, "--salida", "revision/_imagen.mp4")
        guardar(marca_render, {"huella": actual})
    else:
        reloj.paso("los cuadros de antes sirven: ni el plan ni el kit cambiaron")

    reloj.paso("imagen y sonido")
    salida = raiz / "out" / "vende-tu-app.mp4"
    salida.parent.mkdir(parents=True, exist_ok=True)
    correr("ffmpeg", "-nostdin", "-v", "error", "-y", "-i", imagen, "-i", mezcla, "-map", "0:v:0", "-map", "1:a:0",
           "-c:v", "copy", "-af", "apad", "-c:a", "aac", "-b:a", "192k", "-t", f"{plan['duracion']:.4f}",
           "-movflags", "+faststart", salida)

    reloj.paso("portada")
    portada = raiz / "portada.png"
    ia = esperar_portada(raiz, proceso, desde, "la del propio estilo")
    if ia:
        portada.write_bytes(ia.read_bytes())
    else:
        correr("node", SKILL / "scripts" / "render.mjs", raiz, "--portada", "portada.png")
    if vertical:
        correr("node", BASE / "portada.mjs", salida, portada)

    reloj.paso("música bajo la voz")
    import musica
    musica.poner(salida, Path(pista).resolve() if pista else None, 12, 100)

    reloj.paso("comprobar y hoja")
    cuadros = math.floor(plan["duracion"] * plan["fps"] + 0.5) + (1 if vertical else 0)
    correr("node", BASE / "comprobar.mjs", salida, "--duracion", f"{cuadros / plan['fps']:.6f}",
           "--fps", str(plan["fps"]), "--tamano", f"{plan['ancho']}x{plan['alto']}")
    hoja(salida, raiz / "revision" / "hoja.png", cada=1.0)
    reloj.listo(salida, [raiz / "revision" / "hoja.png", portada])


if __name__ == "__main__":
    main()
