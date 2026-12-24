"""
El material generado de un video «Vende tu app»: las imágenes de los planos `imagen` (una metáfora, una escena) y los
clips de los planos `clip` (la presentadora, una escena de uso). Corre de fondo mientras `hacer.py` hace el sonido y
la portada, y una sola vez por pedido.

    python -B -X utf8 material.py <raíz> [--con <chatgpt|modelo de Flow>] [--clips "<modelo>"]
                                  [--resolucion 720p] [--tope 10]

Lee `revision/plan.json` y deja en `material/`:

- `<id>.jpg` por cada plano `imagen` (Flow `generar_imagen`, que no gasta créditos, o ChatGPT con Codex).
- `<id>.mp4` por cada plano `clip` (Flow `generar_video`), y sus cuadros ya sacados en `<id>/f0001.jpg…`, que es lo
  que dibuja el director.
- `estado.json`: cómo va cada pedido y lo que gastó, que es lo que lee `hacer.py` al esperarlo.

El `<id>` es la huella de lo que se pidió (tipo, modelo, formato y texto): **si el archivo ya está, no se vuelve a
pedir**. Lo que no sale, no rompe el video: el plano se queda sin ese material y `hacer.py` lo dice.
"""
import hashlib
import json
import os
import subprocess
import sys
import time
from pathlib import Path

SKILL = Path(__file__).resolve().parents[1]
SKILLS = Path(os.environ["JARVIS_SKILLS"]) if os.environ.get("JARVIS_SKILLS") else SKILL.parent
BASE = SKILLS / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
import portada_ia  # noqa: E402  (pedir, con_chatgpt, con_flow y Falla: el mismo camino que la portada)
from momentos import guardar, opcion  # noqa: E402

# Lo que no escribe el agente: cómo se ve todo lo generado de este estilo. Va pegado a cada pedido.
ESTILO = ("Image for a short social video that sells a software product: one clear subject, realistic photo or clean "
          "3D render, soft cinematic light, uncluttered dark background, shallow depth of field, no text, no logos, "
          "no watermarks, no user interface, no readable screens, no borders, no split frames.")
# La voz del video es la narración: quien sale en un clip no habla a cámara (su boca no iría con la voz).
ESTILO_CLIP = ("Realistic smartphone-style b-roll for a social video ad, one continuous shot, no cuts, natural light, "
               "slow steady camera. Any person keeps the mouth closed and does not talk; natural gestures only. "
               "No text, no logos, no watermarks, no readable screens.")
TOPE = 10 * 60


def huella(*partes: str) -> str:
    return hashlib.sha1("\n".join(partes).encode()).hexdigest()[:12]


def pedidos_de(plan: dict, con: str, clips: str, resolucion: str) -> list[dict]:
    """Un pedido por plano con material, con su id ya calculado: lo usan `material.py` y la cuenta de `--revisa`."""
    formato = "16:9" if plan["ancho"] > plan["alto"] else "9:16"
    lista = []
    for i, e in enumerate(plan["escenas"]):
        if e["plano"] == "imagen" and e.get("pide"):
            prompt = f"{e['pide'].strip().rstrip('.')}. {ESTILO}"
            lista.append({"n": i, "tipo": "imagen", "prompt": prompt, "formato": formato,
                          "modelo": "" if con == portada_ia.CHATGPT else con,
                          "id": huella("imagen", con, formato, prompt)})
        elif e["plano"] == "clip" and e.get("pide"):
            prompt = f"{e['pide'].strip().rstrip('.')}. {ESTILO_CLIP}"
            lista.append({"n": i, "tipo": "video", "prompt": prompt, "formato": formato, "modelo": clips,
                          "resolucion": resolucion, "id": huella("video", clips, resolucion, formato, prompt)})
    return lista


def flow_video(p: dict, salida: Path, tope: int) -> str:
    estado = portada_ia.pedir("/api/flow")
    if not estado.get("cuentas"):
        raise portada_ia.Falla("no hay cuenta de Google en Flow (Opciones → Voz e imágenes → Google Flow y Gemini)")
    cuerpo = {"tipo": "video", "modelo": p["modelo"], "formato": p["formato"], "prompt": p["prompt"],
              "salida": str(salida), "tope": tope}
    if p.get("resolucion"):
        cuerpo["resolucion"] = p["resolucion"]
    t = portada_ia.pedir("/api/flow/generar", cuerpo)
    hasta = time.time() + TOPE
    while t.get("estado") in ("en-fila", "generando") and time.time() < hasta:
        t = portada_ia.pedir(f"/api/flow/trabajos/{t['id']}?esperar=45", espera=60)
    if t.get("estado") == "error":
        raise portada_ia.Falla(f"Flow: {t.get('error')}")
    if t.get("estado") != "lista" or not salida.exists():
        raise portada_ia.Falla("Flow no lo terminó a tiempo")
    quedan = f", quedan {t['quedan']}" if t.get("quedan") is not None else ""
    return f"Flow ({t.get('modelo', p['modelo'])}): {t.get('creditos', 0)} créditos{quedan}"


def sacar_cuadros(video: Path, carpeta: Path, ancho: int, alto: int, fps: int, dura: float, desde: float = 0.0) -> int:
    """
    Los cuadros del clip desde su segundo `desde`, ya recortados al cuadro del video: el director dibuja imágenes, no
    busca dentro de un MP4 (seguir un video cuadro a cuadro en Chrome no da siempre el mismo resultado).
    """
    carpeta.mkdir(parents=True, exist_ok=True)
    for viejo in carpeta.glob("f*.jpg"):
        viejo.unlink()
    escala = f"scale={ancho}:{alto}:force_original_aspect_ratio=increase,crop={ancho}:{alto}"
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-ss", f"{desde:.3f}", "-i", str(video), "-t", f"{dura:.3f}",
                    "-vf", f"fps={fps},{escala}", "-q:v", "4", str(carpeta / "f%04d.jpg")], check=True)
    return len(list(carpeta.glob("f*.jpg")))


def main() -> None:
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    con = opcion(args, "--con") or ""
    clips = opcion(args, "--clips") or "Veo 3.1 - Lite"
    resolucion = opcion(args, "--resolucion") or ""
    tope = int(opcion(args, "--tope") or 20)
    raiz = Path(args[0]).resolve()
    plan = json.loads((raiz / "revision" / "plan.json").read_text(encoding="utf-8-sig"))
    carpeta = raiz / "material"
    carpeta.mkdir(exist_ok=True)
    estado = {"hecho": False, "piezas": {}}

    def apuntar():
        guardar(carpeta / "estado.json", estado)

    for p in pedidos_de(plan, con, clips, resolucion):
        escena = plan["escenas"][p["n"]]
        salida = carpeta / (p["id"] + (".mp4" if p["tipo"] == "video" else ".jpg"))
        pieza = {"plano": escena["plano"], "archivo": str(salida.relative_to(raiz)).replace("\\", "/")}
        if salida.exists():
            pieza |= {"estado": "lista", "gasto": "ya estaba, no se volvió a pedir"}
        elif not con and p["tipo"] == "imagen":
            pieza |= {"estado": "fallo", "por": "el mensaje no trae la línea «Imágenes:»: nadie con quien generarla"}
        else:
            print(f"· {p['tipo']} del plano {p['n'] + 1}…", flush=True)
            desde = time.time()
            try:
                if p["tipo"] == "video":
                    pieza |= {"estado": "lista", "gasto": flow_video(p, salida, tope)}
                elif con == portada_ia.CHATGPT:
                    hecho, gasto = portada_ia.con_chatgpt(p["prompt"], [], p["formato"] == "16:9", carpeta)
                    hecho.replace(salida)
                    pieza |= {"estado": "lista", "gasto": gasto}
                else:
                    crudo = carpeta / (p["id"] + ".crudo.jpg")
                    gasto = portada_ia.con_flow(p["modelo"], p["prompt"], [], p["formato"] == "16:9", crudo)
                    crudo.replace(salida)
                    pieza |= {"estado": "lista", "gasto": gasto}
                pieza["segundos"] = round(time.time() - desde)
            except Exception as err:  # lo que falle se queda sin material, pero el video sale igual
                pieza |= {"estado": "fallo", "por": str(err)}
        if pieza["estado"] == "lista" and p["tipo"] == "video":
            pieza["cuadros"] = str((carpeta / p["id"]).relative_to(raiz)).replace("\\", "/")
            pieza["n"] = sacar_cuadros(salida, carpeta / p["id"], plan["ancho"], plan["alto"], plan["fps"], escena["dura"])
        estado["piezas"][str(p["n"])] = pieza
        apuntar()
    estado["hecho"] = True
    apuntar()


if __name__ == "__main__":
    main()
