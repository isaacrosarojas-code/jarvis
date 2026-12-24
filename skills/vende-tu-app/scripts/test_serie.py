"""
La serie de `que_toca.py`: que cada video tome su capítulo sin pisarse, que la temporada se escriba una sola vez y que el
resumen quede en su capítulo. Sin red y en una carpeta temporal.

    python -B -X utf8 <skill>/scripts/test_serie.py
"""
import json
import subprocess
import sys
import tempfile
import time
from pathlib import Path

QUE_TOCA = Path(__file__).resolve().parent / "que_toca.py"
fallos = []


def correr(card: Path, *args: str) -> tuple[int, str]:
    r = subprocess.run([sys.executable, "-B", "-X", "utf8", str(QUE_TOCA), "--producto", "mi-app", *args],
                       cwd=card, capture_output=True, text=True, encoding="utf-8")
    return r.returncode, r.stdout + r.stderr


def dice(que, salida, texto):
    if texto not in salida:
        fallos.append(f"{que}: debería decir «{texto}»:\n{salida}")


def capitulo(i: int, quienes=("Lu", "Vale")) -> dict:
    return {"titulo": f"Capítulo {i}", "quienes": list(quienes), "lugar": "Sala", "pasa": f"Pasa lo {i}",
            "gancho": f"Gancho {i}", "final": f"Final {i}", "funcion": "cobra en cada moneda"}


with tempfile.TemporaryDirectory() as d:
    card = Path(d)
    (card / "productos" / "mi-app").mkdir(parents=True)
    (card / "productos" / "mi-app" / "producto.json").write_text("{}", encoding="utf-8")
    (card / "personajes").mkdir()
    (card / "personajes" / "lu.jpg").write_bytes(b"x")
    (card / "lugares").mkdir()
    (card / "lugares" / "sala.jpg").write_bytes(b"x")

    # Sin serie: el primero escribe la temporada 1 y el otro, a la vez, espera.
    _, s = correr(card, "--capitulo", "lote-01")
    dice("sin serie", s, "Te toca escribir la temporada 1")
    _, s = correr(card, "--capitulo", "lote-02")
    dice("otro a la vez", s, "la está escribiendo el video lote-01")

    # Una temporada mal hecha no se guarda; la buena sí, y libera la escritura.
    mala = card / "mala.json"
    mala.write_text(json.dumps({"titulo": "T", "arco": "A", "capitulos": [capitulo(1)]}), encoding="utf-8")
    codigo, s = correr(card, "--temporada", str(mala))
    if codigo == 0:
        fallos.append(f"una temporada sin serie ni capítulos suficientes no debe guardarse:\n{s}")
    dice("le falta la serie", s, "falta «serie»")
    buena = card / "t1.json"
    buena.write_text(json.dumps({"serie": "Vende sola", "premisa": "P", "titulo": "La primera venta", "arco": "De cero a vender",
                                 "capitulos": [capitulo(i) for i in range(1, 7)] + [capitulo(7, ("Lu", "Don Beto"))]}), encoding="utf-8")
    _, s = correr(card, "--temporada", str(buena))
    dice("temporada guardada", s, "Temporada 1 guardada: 7 capítulos")

    # Cada video, su capítulo; el mismo video, el mismo capítulo.
    _, s = correr(card, "--capitulo", "lote-01")
    dice("el primero", s, "Capítulo 1 de 7")
    dice("lo que va en momentos", s, '"capitulo": "T1 · Cap. 1"')
    _, s = correr(card, "--capitulo", "lote-02")
    dice("el segundo", s, "Capítulo 2 de 7")
    dice("lo de antes", s, "- Cap. 1 «Capítulo 1»: Pasa lo 1")
    _, s = correr(card, "--capitulo", "lote-01")
    dice("otra vez el primero", s, "Capítulo 1 de 7")
    dice("le falta la hoja de Vale", s, "Falta la hoja de Vale (personajes/vale.jpg)")

    # El resumen manda sobre lo planeado en lo que ven los siguientes.
    _, s = correr(card, "--resumen", "lote-01", "Lu  no tenía producto y Vale le enseñó la app.")
    dice("resumen", s, "Guardado el resumen del capítulo 1")
    _, s = correr(card, "--capitulo", "lote-03")
    dice("lo que pasó de verdad", s, "- Cap. 1 «Capítulo 1»: Lu no tenía producto y Vale le enseñó la app.")

    # Un capítulo tomado hace mucho, sin video ni resumen, vuelve a quedar libre.
    ruta = card / "productos" / "mi-app" / "serie.json"
    serie = json.loads(ruta.read_text(encoding="utf-8-sig"))
    serie["temporadas"][0]["capitulos"][1]["tomado"] = int(time.time()) - 13 * 3600
    ruta.write_text(json.dumps(serie), encoding="utf-8")
    _, s = correr(card, "--capitulo", "lote-04")
    dice("el perdido vuelve", s, "Capítulo 2 de 7")

    # Los nombres con tildes y espacios van a su archivo.
    for i in range(5, 9):
        correr(card, "--capitulo", f"lote-{i:02d}")
    _, s = correr(card, "--capitulo", "lote-08")
    dice("Don Beto", s, "personajes/don-beto.jpg")
    _, s = correr(card, "--capitulo", "lote-09")
    dice("se acabó la temporada", s, "Te toca escribir la temporada 2")

    _, s = correr(card)
    dice("el estado", s, "Serie «Vende sola»: 1 capítulos hechos de 7")

if fallos:
    print("✗ " + "\n✗ ".join(fallos))
    sys.exit(1)
print("✓ la serie: cada video su capítulo, la temporada una vez, el resumen y los capítulos perdidos")
