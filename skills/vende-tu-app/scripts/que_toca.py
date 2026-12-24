"""
Qué video toca ahora y cuáles se hicieron, para que cada uno sea distinto. Se corre desde la carpeta de la card (o desde
la de un video, y mira la de arriba):

    python -B -X utf8 <skill>/scripts/que_toca.py [--producto <nombre>]

Dice el formato que toca: el sketch, salvo que el producto ponga `sketches_por_dia` en su `producto.json` (los sketches
gastan créditos) y hoy ya vayan esos; entonces una demo o una lección, la que no fue la última. Y lista los últimos
videos de la carpeta (fecha, formato y su gancho o su portada), para no repetir gancho, tema, lugar ni situación.

La serie del producto (`productos/<nombre>/serie.json`: temporadas de capítulos con su historia), sin que dos videos
hechos a la vez se pisen:

    que_toca.py --producto <nombre> --capitulo <carpeta>        el capítulo de ese video (lo toma, si no tenía)
    que_toca.py --producto <nombre> --temporada <archivo.json>  suma la temporada que escribiste
    que_toca.py --producto <nombre> --resumen <carpeta> "<texto>"  lo que pasó en el capítulo de ese video, al acabarlo
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
import unicodedata
from contextlib import contextmanager
from datetime import date, datetime
from pathlib import Path

ULTIMOS = 20
# Un capítulo tomado hace tanto, sin video ni resumen, vuelve a quedar libre: el video que lo tomó no salió.
TOMADO_VIEJO = 12 * 3600
# Quien escribe la temporada siguiente tiene este tiempo; pasado, otro puede escribirla.
ESCRIBE_VIEJO = 40 * 60
CAPITULOS = (6, 12)
QUIENES = (1, 4)


def carpeta_de_la_card(aqui: Path) -> Path:
    """La carpeta con las de los videos: esta, o la de arriba si esta es la de un video."""
    return aqui.parent if (aqui / "momentos.json").is_file() else aqui


def videos_de(card: Path) -> list[dict]:
    """Los videos de la card, del más nuevo al más viejo: su fecha, su formato y lo primero que se lee de él."""
    salida = []
    for m in card.glob("*/momentos.json"):
        try:
            datos = json.loads(m.read_text(encoding="utf-8-sig"))
        except (OSError, ValueError):
            continue
        momentos = datos.get("momentos") or []
        primero = momentos[0] if momentos and isinstance(momentos[0], dict) else {}
        gancho = datos.get("portada") or primero.get("texto") or primero.get("dice") or primero.get("titulo") or ""
        salida.append({
            "carpeta": m.parent.name,
            "cuando": datetime.fromtimestamp(m.stat().st_mtime),
            "tipo": datos.get("tipo", "demo"),
            "producto": datos.get("producto", ""),
            "gancho": str(gancho).replace("|", " ").replace("*", "")[:90],
        })
    return sorted(salida, key=lambda v: v["cuando"], reverse=True)


def sketches_por_dia(card: Path, producto: str) -> int | None:
    """Cuántos sketches al día pide el producto; `None` si no dice (todos sketch)."""
    for p in ([card / "productos" / producto / "producto.json"] if producto else list(card.glob("productos/*/producto.json"))):
        try:
            n = json.loads(p.read_text(encoding="utf-8-sig")).get("sketches_por_dia")
        except (OSError, ValueError):
            continue
        if isinstance(n, int) and n >= 0:
            return n
    return None


def que_toca(videos: list[dict], cupo: int | None, hoy: date) -> str:
    if cupo is None:
        return "sketch"
    de_hoy = [v for v in videos if v["cuando"].date() == hoy]
    if sum(v["tipo"] == "sketch" for v in de_hoy) < cupo:
        return "sketch"
    ultimo = next((v["tipo"] for v in videos if v["tipo"] in ("demo", "leccion")), "leccion")
    return "demo" if ultimo == "leccion" else "leccion"


# ── La serie ────────────────────────────────────────────────────────────────────────────────────────────────────
def nombre_de_archivo(nombre: str) -> str:
    """«Don Beto» → «don-beto»: como se llaman su hoja en `personajes/` y su imagen en `lugares/`."""
    sin_tildes = unicodedata.normalize("NFKD", nombre).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", sin_tildes.lower()).strip("-")


def ruta_serie(card: Path, producto: str) -> Path:
    if producto:
        return card / "productos" / producto / "serie.json"
    productos = sorted(p.parent for p in card.glob("productos/*/producto.json"))
    if len(productos) != 1:
        raise SystemExit("Di de qué producto es la serie: --producto <nombre>.")
    return productos[0] / "serie.json"


@contextmanager
def candado(ruta: Path):
    """Uno a la vez con `serie.json`: el piloto hace varios videos a la vez y cada uno toma su capítulo."""
    cerrojo = ruta.with_name(ruta.name + ".lock")
    fin = time.time() + 30
    while True:
        try:
            os.close(os.open(cerrojo, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
            break
        except FileExistsError:
            try:
                if time.time() - cerrojo.stat().st_mtime > 60:
                    cerrojo.unlink(missing_ok=True)
                    continue
            except OSError:
                pass
            if time.time() > fin:
                raise SystemExit("serie.json está ocupado: vuelve a correrlo en un minuto.")
            time.sleep(0.3)
    try:
        yield
    finally:
        cerrojo.unlink(missing_ok=True)


def leer_serie(ruta: Path) -> dict:
    try:
        datos = json.loads(ruta.read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return {"temporadas": []}
    except ValueError as e:
        raise SystemExit(f"{ruta.name} está roto ({e}): arréglalo a mano.")
    datos.setdefault("temporadas", [])
    return datos


def guardar_serie(ruta: Path, datos: dict) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    temporal = ruta.with_name(ruta.name + ".tmp")
    temporal.write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temporal, ruta)


def tiene_video(carpeta: Path) -> bool:
    return any(carpeta.glob("out/*.mp4"))


def tomar(serie: dict, carpeta: str, card: Path, ahora: float) -> tuple[dict, dict] | None:
    """El capítulo de esa carpeta; si no tiene, el primero libre, que queda suyo."""
    for t in serie["temporadas"]:
        for c in t["capitulos"]:
            if c.get("carpeta") == carpeta:
                return t, c
    for t in serie["temporadas"]:
        for c in t["capitulos"]:
            otra = c.get("carpeta")
            perdido = otra and not c.get("resumen") and ahora - c.get("tomado", 0) > TOMADO_VIEJO and not tiene_video(card / otra)
            if not otra or perdido:
                c.update(carpeta=carpeta, tomado=int(ahora))
                return t, c
    return None


def faltan(card: Path, c: dict) -> list[str]:
    """Las hojas del elenco y los lugares del capítulo que aún no existen."""
    salida = [f"Falta la hoja de {q} (personajes/{nombre_de_archivo(q)}.jpg): hazla antes de sus cuadros («El elenco»)."
              for q in c["quienes"] if not (card / "personajes" / f"{nombre_de_archivo(q)}.jpg").is_file()]
    lugar = nombre_de_archivo(c["lugar"])
    if not (card / "lugares" / f"{lugar}.jpg").is_file():
        salida.append(f"Falta el lugar «{c['lugar']}» (lugares/{lugar}.jpg): hazlo antes de los cuadros («El lugar»).")
    return salida


def contar(serie: dict, t: dict, c: dict, card: Path) -> str:
    caps = t["capitulos"]
    i = caps.index(c)
    lineas = [
        f"Serie «{serie.get('serie', '')}» · Temporada {t['n']} («{t['titulo']}») · Capítulo {c['n']} de {len(caps)}: «{c['titulo']}»",
        f"El arco de la temporada: {t['arco']}",
        f"Salen: {', '.join(c['quienes'])} · Lugar: {c['lugar']}",
        f"Qué pasa: {c['pasa']}",
    ]
    if c.get("funcion"):
        lineas.append(f"Lo que la app hace en este capítulo: {c['funcion']}")
    lineas += [
        f"El gancho (la primera frase): {c['gancho']}",
        f"Cómo termina: {c['final']}",
        f'En momentos.json: "capitulo": "T{t["n"]} · Cap. {c["n"]}", "tema": "{c["titulo"]}" y "gancho" con la primera frase que se dice.',
    ]
    antes = [x for tt in serie["temporadas"] for x in tt["capitulos"] if (tt["n"], x["n"]) < (t["n"], c["n"])][-8:]
    if antes:
        lineas.append("Lo que pasó antes (que este capítulo lo continúe, sin contradecirlo):")
        lineas += [f"- Cap. {x['n']} «{x['titulo']}»: {x.get('resumen') or x['pasa']}" for x in antes]
    if i + 1 < len(caps):
        lineas.append(f"El que sigue: Cap. {caps[i + 1]['n']} «{caps[i + 1]['titulo']}». El final de este deja ganas de verlo.")
    else:
        lineas.append("Es el último de la temporada: cierra su arco y deja abierta la siguiente.")
    lineas += faltan(card, c)
    lineas.append(f'Al acabar el video: que_toca.py --resumen {c["carpeta"]} "<lo que pasó, en una frase>".')
    return "\n".join(lineas)


def capitulo(card: Path, ruta: Path, carpeta: str) -> None:
    ahora = time.time()
    with candado(ruta):
        serie = leer_serie(ruta)
        hallado = tomar(serie, carpeta, card, ahora)
        if hallado:
            guardar_serie(ruta, serie)
            print(contar(serie, *hallado, card))
            return
        n = len(serie["temporadas"]) + 1
        quien = serie.get("escribiendo") or {}
        if quien.get("carpeta") not in (None, carpeta) and ahora - quien.get("desde", 0) < ESCRIBE_VIEJO:
            print(f"La temporada {n} la está escribiendo el video {quien['carpeta']}: sigue con lo que no la necesita "
                  "(las voces del elenco, el producto) y vuelve a correr --capitulo en un minuto.")
            return
        serie["escribiendo"] = {"carpeta": carpeta, "desde": int(ahora)}
        guardar_serie(ruta, serie)
    print(f"Te toca escribir la temporada {n}" + (" (y la serie: no hay ninguna)" if n == 1 else "") +
          f": de {CAPITULOS[0]} a {CAPITULOS[1]} capítulos, como dice «La serie» de la skill. Guárdala con --temporada <archivo.json> "
          "y vuelve a correr --capitulo.")


def validar_temporada(nueva: dict, primera: bool) -> list[str]:
    e = []
    if primera:
        e += [f"falta «{k}» (es la primera temporada: va la serie)" for k in ("serie", "premisa") if not str(nueva.get(k, "")).strip()]
    e += [f"falta «{k}» de la temporada" for k in ("titulo", "arco") if not str(nueva.get(k, "")).strip()]
    caps = nueva.get("capitulos")
    if not isinstance(caps, list) or not CAPITULOS[0] <= len(caps) <= CAPITULOS[1]:
        return e + [f"capitulos: de {CAPITULOS[0]} a {CAPITULOS[1]}"]
    for i, c in enumerate(caps, 1):
        if not isinstance(c, dict):
            e.append(f"capítulo {i}: debe ser un objeto")
            continue
        e += [f"capítulo {i}: falta «{k}»" for k in ("titulo", "lugar", "pasa", "gancho", "final") if not str(c.get(k, "")).strip()]
        q = c.get("quienes")
        if not isinstance(q, list) or not QUIENES[0] <= len(q) <= QUIENES[1] or not all(isinstance(x, str) and x.strip() for x in q):
            e.append(f"capítulo {i}: «quienes», de {QUIENES[0]} a {QUIENES[1]} nombres del elenco")
    return e


def temporada(ruta: Path, archivo: Path) -> None:
    try:
        nueva = json.loads(archivo.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError) as e:
        raise SystemExit(f"No pude leer {archivo}: {e}")
    with candado(ruta):
        serie = leer_serie(ruta)
        errores = validar_temporada(nueva, not serie["temporadas"])
        if errores:
            raise SystemExit("La temporada no se guardó:\n" + "\n".join(f"- {x}" for x in errores))
        for k in ("serie", "premisa"):
            if nueva.get(k) and not serie.get(k):
                serie[k] = nueva[k]
        n = len(serie["temporadas"]) + 1
        campos = ("titulo", "quienes", "lugar", "pasa", "funcion", "gancho", "final")
        serie["temporadas"].append({"n": n, "titulo": nueva["titulo"], "arco": nueva["arco"], "capitulos": [
            {"n": i, **{k: c[k] for k in campos if k in c}} for i, c in enumerate(nueva["capitulos"], 1)]})
        serie.pop("escribiendo", None)
        guardar_serie(ruta, serie)
    print(f"Temporada {n} guardada: {len(nueva['capitulos'])} capítulos. Ahora toma el tuyo con --capitulo <carpeta>.")


def resumen(ruta: Path, carpeta: str, texto: str) -> None:
    with candado(ruta):
        serie = leer_serie(ruta)
        for t in serie["temporadas"]:
            for c in t["capitulos"]:
                if c.get("carpeta") == carpeta:
                    c["resumen"] = " ".join(texto.split())[:300]
                    guardar_serie(ruta, serie)
                    print(f"Guardado el resumen del capítulo {c['n']} de la temporada {t['n']}.")
                    return
    raise SystemExit(f"Ningún capítulo es de la carpeta {carpeta}: tómalo antes con --capitulo.")


def estado_serie(ruta: Path) -> str:
    serie = leer_serie(ruta)
    caps = [(t["n"], c) for t in serie["temporadas"] for c in t["capitulos"]]
    if not caps:
        return "Serie: aún no hay. El primer sketch que la necesite la escribe (--capitulo)."
    libres = [f"T{n} · Cap. {c['n']}" for n, c in caps if not c.get("carpeta")]
    hechos = sum(1 for _, c in caps if c.get("resumen"))
    return f"Serie «{serie.get('serie', '')}»: {hechos} capítulos hechos de {len(caps)}; el siguiente libre: {libres[0] if libres else 'ninguno (toca otra temporada)'}."


def opcion(args: list[str], nombre: str, n: int = 1) -> list[str] | None:
    if nombre not in args:
        return None
    i = args.index(nombre)
    valores = args[i + 1:i + 1 + n]
    if len(valores) < n:
        raise SystemExit(f"{nombre} necesita {n} valor{'es' if n > 1 else ''}.")
    return valores


def main() -> None:
    args = sys.argv[1:]
    producto = (opcion(args, "--producto") or [""])[0]
    card = carpeta_de_la_card(Path.cwd())
    if (v := opcion(args, "--capitulo")) is not None:
        return capitulo(card, ruta_serie(card, producto), v[0])
    if (v := opcion(args, "--temporada")) is not None:
        return temporada(ruta_serie(card, producto), Path(v[0]))
    if (v := opcion(args, "--resumen", 2)) is not None:
        return resumen(ruta_serie(card, producto), v[0], v[1])
    videos = [v for v in videos_de(card) if not producto or v["producto"] in ("", producto)]
    cupo = sketches_por_dia(card, producto)
    hoy = date.today()
    toca = que_toca(videos, cupo, hoy)
    de_hoy = [v for v in videos if v["cuando"].date() == hoy]
    print(f"Toca: {toca}" + ("" if cupo is None else f" (hoy van {sum(v['tipo'] == 'sketch' for v in de_hoy)} de {cupo} sketches)"))
    print(f"Hoy van {len(de_hoy)} videos.")
    if videos:
        print("Los últimos (no repitas su gancho, su tema, su lugar ni su situación):")
        for v in videos[:ULTIMOS]:
            print(f"- {v['cuando']:%d/%m %H:%M} · {v['tipo']} · {v['carpeta']} · {v['gancho']}")
    if toca == "sketch":
        try:
            print(estado_serie(ruta_serie(card, producto)))
        except SystemExit as e:
            print(e)


if __name__ == "__main__":
    main()
