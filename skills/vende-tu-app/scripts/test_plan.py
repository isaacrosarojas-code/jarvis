"""
Lo que no se puede mirar en una hoja de cuadros: que el plan salga bien. Sin voz de verdad, sin red y sin render.

    python -B -X utf8 <skill>/scripts/test_plan.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from hacer import alinear, clave_marca, fichas_de, narracion, paleta_de, plan_de, subtitulos_de  # noqa: E402

fallos = []


def igual(que, a, b):
    if a != b:
        fallos.append(f"{que}: {a!r} ≠ {b!r}")


def sin_errores(que, errores):
    if errores:
        fallos.append(f"{que}: {errores}")


def avisa(que, errores, palabra):
    if not any(palabra in x for x in errores):
        fallos.append(f"{que}: debería avisar con «{palabra}»: {errores}")


PRODUCTO = {"nombre": "Mi App", "web": "miapp.com", "oferta": "7 días gratis", "colores": {"fondo": "#0B1020", "acento": "#FF6A1A"},
            "_slug": "mi-app", "_capturas": {"movil-inicio": Path("movil-inicio.png"), "pc-inicio": Path("pc-inicio.png")}}
GUION = ("¿Vendes por WhatsApp? Deja de *responder* a mano. Con Mi App el bot atiende, *cobra* y entrega solo. "
         "Te avisa cada venta al instante. Pruébalo *gratis* siete días. El link está en mi perfil.")
BASE = {"producto": "mi-app", "momentos": [
    {"palabra": "Vendes", "plano": "gancho", "texto": "¿Vendes por|*WhatsApp*?", "captura": "movil-inicio"},
    {"palabra": "Deja", "plano": "pantalla", "titulo": "El bot atiende|por ti", "captura": "movil-inicio", "desliza": [0.2, 0.4]},
    {"palabra": "Con", "plano": "pantalla", "titulo": "Cobra y entrega|solo", "captura": "pc-inicio", "marco": "pc", "toque": [0.5, 0.6]},
    {"palabra": "Te avisa", "plano": "avisos", "avisos": ["Nueva venta|Curso de Excel"]},
    {"palabra": "Pruébalo", "plano": "cierre"}]}

# ── Un plan sin voz: los planos en orden, el primero en 0 y el cierre con la oferta del producto.
plan, errores = plan_de(BASE, GUION, PRODUCTO)
sin_errores("sin voz", errores)
inicios = [e["desde"] for e in plan["escenas"]]
igual("el primero en 0", inicios[0], 0.0)
if inicios != sorted(inicios) or len(set(inicios)) != len(inicios):
    fallos.append(f"los inicios deben crecer: {inicios}")
igual("la oferta sale del producto", plan["escenas"][-1]["oferta"], "7 días gratis")
igual("el CTA de serie", plan["escenas"][-1]["cta"], "Link en mi perfil")
igual("la captura va a material/producto", plan["escenas"][1]["imagen"], "material/producto/movil-inicio.png")
igual("los colores del producto", plan["paleta"]["acento"], "#FF6A1A")
igual("la portada es el gancho", plan["portada"], "¿Vendes por WhatsApp?")
igual("la marca", plan["marca"], "Mi App")
igual("sin serie, sin capítulo", plan["capitulo"], None)
plan_cap, errores = plan_de({**BASE, "capitulo": "T1 · Cap. 3"}, GUION, PRODUCTO)
igual("el capítulo de la serie", plan_cap["capitulo"], "T1 · Cap. 3")
avisa("un capítulo largo", plan_de({**BASE, "capitulo": "Temporada uno, capítulo tres"}, GUION, PRODUCTO)[1], "capitulo")

# ── Los subtítulos: de 1 a 3 palabras, sin los asteriscos, con la clave marcada, y ninguno mientras está el gancho
#    o el cierre (ya dicen el texto en grande).
subs = plan["subtitulos"]
if any(not 1 <= len(s["palabras"]) <= 3 for s in subs):
    fallos.append("un subtítulo con más de tres palabras")
if any("*" in p["texto"] for s in subs for p in s["palabras"]):
    fallos.append("un subtítulo con asteriscos")
claves = {p["texto"] for s in subs for p in s["palabras"] if p["acento"]}
if "responder" not in claves or "cobra" not in claves:
    fallos.append(f"las palabras entre asteriscos deberían ir en acento: {claves}")
gancho, cierre = plan["escenas"][0], plan["escenas"][-1]
for s in subs:
    if gancho["desde"] <= s["s"] < gancho["desde"] + gancho["dura"] or s["s"] >= cierre["desde"]:
        fallos.append(f"un subtítulo en {s['s']} cae sobre el gancho o el cierre")

# ── La voz: lo que dice se empareja con el guion, y una cifra dicha en letras toma el hueco de su palabra.
fichas = fichas_de("Gana *44* idiomas hoy mismo.")
dichos = [{"w": "Gana", "s": 0.0, "e": 0.3}, {"w": "cuarenta", "s": 0.35, "e": 0.7}, {"w": "y", "s": 0.7, "e": 0.75},
          {"w": "cuatro", "s": 0.75, "e": 1.0}, {"w": "idiomas", "s": 1.05, "e": 1.5}, {"w": "hoy", "s": 1.55, "e": 1.7},
          {"w": "mismo", "s": 1.75, "e": 2.0}]
tiempos, parte = alinear(fichas, dichos)
igual("la cifra toma su hueco", tiempos[1], (0.3, 1.05))
igual("lo emparejado", round(parte, 2), 0.8)
igual("la narración va sin asteriscos ni títulos", narracion("# Título\n\nHola *mundo*."), "Hola mundo.")
igual("el subtítulo corta en el punto", [len(s["palabras"]) for s in subtitulos_de(fichas_de("Uno dos. Tres"), [(0, .2), (.3, .5), (.6, .8)], [])], [2, 1])

# ── Con los tiempos de la voz, cada plano entra un poco antes de su palabra, en un cuadro entero.
fichas = fichas_de(GUION)
reales = [(round(i * 0.4, 3), round(i * 0.4 + 0.3, 3)) for i in range(len(fichas))]
plan2, errores2 = plan_de(BASE, GUION, PRODUCTO, reales)
sin_errores("con voz", errores2)
for e in plan2["escenas"]:
    if abs(e["desde"] * 30 - round(e["desde"] * 30)) > 0.01:
        fallos.append(f"el plano en {e['desde']} no cae en un cuadro")
igual("el video termina después de la última palabra", plan2["duracion"] > reales[-1][1], True)

# ── Lo que falla se dice, todo de una vez.
_, e3 = plan_de({**BASE, "momentos": [{**BASE["momentos"][0], "captura": "no-existe"}, *BASE["momentos"][1:]]}, GUION, PRODUCTO)
avisa("una captura que no está", e3, "Hay: movil-inicio, pc-inicio")
_, e4 = plan_de({**BASE, "momentos": BASE["momentos"][:-1] + [{"palabra": "Pruébalo", "plano": "lista", "filas": ["a", "b"]}]}, GUION, PRODUCTO)
avisa("el último es el cierre", e4, "cierre")
_, e5 = plan_de({**BASE, "momentos": [{**BASE["momentos"][0], "palabra": "zanahoria"}, *BASE["momentos"][1:]]}, GUION, PRODUCTO)
avisa("una palabra fuera del guion", e5, "zanahoria")
_, e6 = plan_de(BASE, GUION.replace("*", ""), PRODUCTO)
avisa("sin palabras clave", e6, "asteriscos")
_, e7 = plan_de({**BASE, "momentos": [BASE["momentos"][1], BASE["momentos"][0], *BASE["momentos"][2:]]}, GUION, PRODUCTO)
avisa("el primero es el gancho", e7, "antes que el momento anterior")
_, e8 = plan_de({**BASE, "tipo": "presentadora"}, GUION, PRODUCTO)
avisa("la presentadora lleva su clip", e8, "presentadora")
_, e9 = plan_de({**BASE, "momentos": [BASE["momentos"][0], {**BASE["momentos"][1], "desliza": [2, 3]}, *BASE["momentos"][2:]]}, GUION, PRODUCTO)
avisa("un desliza fuera de 0 a 1", e9, "desliza")

# ── El sketch: el guion sale de los clips, cada plano dura su clip cortado y el cierre va después, sin voz.
SKETCH = {"tipo": "sketch", "producto": "mi-app", "portada": "¿Respondes a mano?", "momentos": [
    {"plano": "clip", "archivo": "clips/esc-01.mp4", "dice": "¿Sigues respondiendo cada mensaje *a mano*?"},
    {"plano": "clip", "archivo": "clips/esc-02.mp4", "dice": "Yo ya no: mi bot *cobra* y entrega solo.", "captura": "pc-inicio", "titulo": "El bot atiende|por ti"},
    {"plano": "clip", "archivo": "clips/esc-03.mp4", "dice": "¿Y tú qué haces?", "aviso": "Nueva venta|Curso de Excel · Perú"},
    {"plano": "clip", "archivo": "clips/esc-04.mp4", "dice": "Miro cómo *vende*."},
    {"plano": "cierre", "titulo": "Vende mientras|*duermes*"}]}
plan5, e10 = plan_de(SKETCH, "", PRODUCTO)
sin_errores("sketch sin clips todavía", e10)
igual("el sketch empieza en el clip", plan5["escenas"][0]["plano"], "clip")
igual("el clip lleva su video", plan5["escenas"][0]["video"], "clips/esc-01.mp4")
cortes = [3.5, 2.8, 2.0, 2.2]
fichas = fichas_de(" ".join(m["dice"] for m in SKETCH["momentos"][:-1]))
reales = [(round(i * 0.35, 3), round(i * 0.35 + 0.3, 3)) for i in range(len(fichas))]
plan6, e11 = plan_de(SKETCH, "", PRODUCTO, reales, cortes)
sin_errores("sketch con sus cortes", e11)
igual("cada clip dura su corte", [e["dura"] for e in plan6["escenas"][:-1]], cortes)
igual("el cierre va después de los clips", plan6["escenas"][-1]["desde"], round(sum(cortes), 4))
igual("y dura lo suyo", round(plan6["duracion"] - sum(cortes), 2), 3.6)
if not any(p["acento"] and p["texto"] == "cobra" for s in plan6["subtitulos"] for p in s["palabras"]):
    fallos.append("en el sketch, la clave del «dice» va en acento")
_, e12 = plan_de({**SKETCH, "portada": ""}, "", PRODUCTO)
avisa("el sketch pide su portada", e12, "portada")
_, e13 = plan_de({**SKETCH, "momentos": [{"plano": "lista", "filas": ["a", "b"]}, *SKETCH["momentos"]]}, "", PRODUCTO)
avisa("el sketch solo lleva clips y cierre", e13, "sketch")
sin_app = [{k: v for k, v in m.items() if k != "captura"} for m in SKETCH["momentos"]]
avisa("el sketch enseña la app", plan_de({**SKETCH, "momentos": sin_app}, "", PRODUCTO)[1], "enseña la app")
con_dato = [{**SKETCH["momentos"][0], "dato": "Otra plataforma|9,9 % + US$ 0,50 por venta"}, *SKETCH["momentos"][1:]]
plan_dato, e_dato = plan_de({**SKETCH, "momentos": con_dato}, "", PRODUCTO)
sin_errores("un dato de otra plataforma", e_dato)
igual("el dato llega al director", plan_dato["escenas"][0]["dato"], "Otra plataforma|9,9 % + US$ 0,50 por venta")
dos = [SKETCH["momentos"][0], SKETCH["momentos"][1], {**SKETCH["momentos"][2], "dato": "Otra|10 %"}, *SKETCH["momentos"][3:]]
avisa("dato y aviso no van juntos", plan_de({**SKETCH, "momentos": dos}, "", PRODUCTO)[1], "no los dos")
# El logo de otra marca, solo si el usuario lo dejó en productos/<p>/marcas/: el dato de esa marca lo lleva.
con_hotmart = [{**SKETCH["momentos"][0], "dato": "Hotmart · Perú|9,9 % + US$ 0,50|por venta"}, *SKETCH["momentos"][1:]]
con_logo = {**PRODUCTO, "_marcas": {"hotmart": Path("marcas/hotmart.png")}}
igual("el dato de una marca con logo lo lleva", plan_de({**SKETCH, "momentos": con_hotmart}, "", con_logo)[0]["escenas"][0].get("logo"), "material/producto/hotmart.png")
igual("sin su archivo, va sin logo", plan_de({**SKETCH, "momentos": con_hotmart}, "", PRODUCTO)[0]["escenas"][0].get("logo"), None)
igual("la clave de una marca", clave_marca("Hotmart · Perú"), "hotmart")
_, e14 = plan_de({**SKETCH, "momentos": [{**SKETCH["momentos"][0], "archivo": ""}, *SKETCH["momentos"][1:]]}, "", PRODUCTO)
avisa("cada clip dice su archivo", e14, "archivo")

# ── La paleta: el fondo oscuro manda, los demás tonos salen de él y del acento.
p = paleta_de("#0B1020", "#FF6A1A")
igual("el texto es blanco", p["texto"], "#FFFFFF")
if p["fondo2"] == p["fondo"] or p["tarjeta"] == p["fondo"]:
    fallos.append("el fondo2 y la tarjeta deben salir distintos del fondo")

if fallos:
    sys.exit("✗ " + "\n✗ ".join(fallos))
print("✓ el plan: planos en su palabra, subtítulos, voz emparejada, producto, el sketch y los avisos")
