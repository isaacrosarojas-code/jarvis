"""
Una escena de cine en un solo clip: Gemini hace los 10 segundos con sus 3 a 5 tomas y sus cortes, con las caras del elenco de
referencia. En `capitulo.json` es un plano con `tomas` en vez de `cuadro` y `pasa`. Aquí se revisa, se escribe su pedido y,
cuando llega, se parte en trozos: uno por frase, para que cada quien tenga sus letras y su voz.
"""

import difflib
import json
import re
from pathlib import Path

LARGO = 10.0
RITMO = 2.3  # palabras por segundo actuadas, con su respiro


def normal(t: str) -> list[str]:
    return re.sub(r"[^a-zñ0-9 ]", " ", t.lower().translate(str.maketrans("áéíóúü", "aeiouu"))).split()


def toma(t) -> tuple[str, dict | None]:
    return (t, None) if isinstance(t, str) else (str(t.get("ve") or ""), t.get("dice"))


def frases(p: dict) -> list[dict]:
    return [d for d in (toma(t)[1] for t in p["tomas"]) if d]


def duraciones(p: dict) -> list[float]:
    """Cuánto dura cada toma: la que habla, lo que tarda su frase; las demás se reparten el resto."""
    habla = [len(d["texto"].split()) / RITMO + 0.6 if d else 0 for _, d in map(toma, p["tomas"])]
    calladas = sum(not x for x in habla)
    resto = (LARGO - sum(habla)) / calladas if calladas else 0
    k = 1 if calladas else LARGO / sum(habla)
    return [x * k or resto for x in habla]


def revisar(p: dict, personajes: dict) -> list[str]:
    q, ts, mal = f"escena {p.get('id')}", p["tomas"], []
    if not 2 <= len(ts) <= 5:
        mal.append(f"{q}: lleva de 2 a 5 tomas")
    if not 1 <= len(p.get("quienes") or []) <= 3:
        mal.append(f"{q}: «quienes» lleva de 1 a 3 personajes (son sus imágenes de referencia)")
    for i, (ve, d) in enumerate(map(toma, ts), 1):
        if len(ve.split()) < 6:
            mal.append(f"{q}, toma {i}: di en inglés la distancia de la cámara, quién sale y qué hace")
        if d and (d.get("quien") not in personajes or not d.get("texto")):
            mal.append(f"{q}, toma {i}: «dice» lleva `quien` (de personajes) y `texto`")
    if not mal and min(duraciones(p)) < 1.5:
        mal.append(f"{q}: no cabe en 10 segundos; Gemini se comería una frase. Quita una toma o pasa una frase a otra escena (con 4 tomas, unas 12 palabras)")
    return mal


def pedido(c: dict, p: dict, actua: str, raiz: Path) -> tuple[list[str], str]:
    """Las imágenes de referencia (hasta 3) y el texto."""
    per, lug, quienes = c["personajes"], c.get("lugares") or {}, p.get("quienes") or []
    refs, que = [], []
    for k in [*quienes, *([p["lugar"]] if p.get("lugar") in lug else [])][:3]:
        refs.append(str((raiz / "elenco" / f"{k}.jpg").resolve()))
        que.append(f"Image {len(refs)}: " + (f"{k.upper()}, {per[k]['se_ve']}" if k in quienes else "the place and its light"))
    t, tomas = 0.0, []
    for i, ((ve, d), s) in enumerate(zip(map(toma, p["tomas"]), duraciones(p)), 1):
        dice = f' {d["quien"].upper()} says in Latin American Spanish, perfectly lip-synced, with a {per[d["quien"]].get("habla") or "natural"} voice: "{d["texto"]}"' if d else ""
        tomas.append(f"SHOT {i} ({t:.1f}-{t + s:.1f} s): {ve.strip().rstrip('.')}.{dice}")
        t += s
    donde = lug.get(p.get("lugar")) or p.get("lugar") or ""
    return refs, (f"{'. '.join(que)}. A scene of an original film, edited like real cinema with {len(tomas)} different shots and hard cuts between them. "
                  "All characters are original, fictional adults invented for this film, not based on any real person; keep each face, hair and clothes identical in every shot. "
                  f"{f'Place: {donde}. ' if donde else ''}{' '.join(tomas)} "
                  + ("Only the character named speaks, once, and nobody else moves their lips. " if frases(p) else "Nobody speaks. ")
                  + f"Sound: {p.get('suena_a') or 'the real sounds of the place and of every action'}; loud, detailed, synchronized film sound effects. "
                  f"{actua} Natural acting with blinking and breathing, dynamic camera, wind in cloth and hair. No music, no subtitles, no character names, no text on screen.")


def donde_habla(p: dict, palabras: list) -> list[tuple[dict, float, float] | None]:
    """De cada frase, desde y hasta qué segundo se oye; None si no se oye."""
    w = [x for x in palabras if normal(x[0])]
    oidas, de = [y for x in w for y in normal(x[0])], [i for i, x in enumerate(w) for _ in normal(x[0])]
    pedidas = [(k, y) for k, d in enumerate(frases(p)) for y in normal(d["texto"])]
    r: dict[int, list[int]] = {}
    for a, b, n in difflib.SequenceMatcher(None, oidas, [y for _, y in pedidas], autojunk=False).get_matching_blocks():
        for j in range(n):
            r.setdefault(pedidas[b + j][0], []).append(de[a + j])
    return [(d, w[min(r[k])][1], w[max(r[k])][2]) if len(r.get(k, [])) >= max(1, len(normal(d["texto"])) * 0.4) else None for k, d in enumerate(frases(p))]


def reparte(sonidos: str, a: float, b: float) -> str:
    """Los sonidos de la escena que caen en un trozo: los que llevan segundo, solo en el suyo."""
    r = []
    for s in (sonidos or "").split():
        m = re.fullmatch(r"([a-z0-9]+)@([\d.]+)(x[\d.]+)?", s)
        if not m:
            r.append(s)
        elif a <= float(m[2]) < b:
            r.append(f"{m[1]}@{float(m[2]) - a:.2f}{m[3] or ''}")
    return " ".join(r)


def partir(c: dict, p: dict, wav: Path, palabras: list, con_tono, raiz: Path, largo: float) -> list[dict]:
    """La escena, en trozos seguidos del mismo clip: `usa` ([[0, 4.2], [5.9, 10]]) deja fuera la toma que salió mal."""
    oye = donde_habla(p, palabras)
    for d, x in zip(frases(p), oye):
        if not x:
            print(f"  ⚠ {p['id']}: no se oye «{d['texto']}». Si hace falta, borra {p['clip']}, quita una toma y repite", flush=True)
    oye = [x for x in oye if x]
    cortes = [(x[2] + y[1]) / 2 for x, y in zip(oye, oye[1:])]
    r = []
    for a, b in p.get("usa") or [[0.05, largo - 0.05]]:
        for u, v in zip([a, *(t for t in cortes if a < t < b)], [*(t for t in cortes if a < t < b), b]):
            if v - u < 0.2:
                continue
            q = {"id": p["id"] if not r else f"{p['id']}-{len(r) + 1}", "clip": p["clip"], "desde": round(u, 2), "dura": round(v - u, 2), "lento": 1.0,
                 "sonidos": reparte(p.get("sonidos", ""), u, v)}
            suya = next((x for x in oye if x[1] < v - 0.1 and x[2] > u + 0.1), None)
            if suya:
                d, i, f = suya
                w = con_tono(wav, float(c["personajes"][d["quien"]].get("tono") or 0))
                mia = w.with_name(f"{w.stem}-{len(r) + 1}.wav")
                mia.write_bytes(w.read_bytes())
                Path(f"{mia}.palabras.json").write_text(json.dumps([x for x in palabras if i - 0.01 <= x[1] and x[2] <= f + 0.01], ensure_ascii=False), "utf8")
                q["dice"] = {**d, "voz": f"voces/{mia.name}", "en_clip": True}
            else:
                q["suena"] = {"de": f"voces/{wav.name}", "volumen": 0.8}
            if p.get("golpe") is not None and u <= p["golpe"] < v:
                q["golpe"] = round(p["golpe"] - u, 2)
            r.append(q)
    for k in ("entra", "titulo"):
        if p.get(k):
            r[0][k] = p[k]
    for k in ("rotulo", "ojos"):
        if p.get(k):
            r[-1][k] = p[k]
    return r
