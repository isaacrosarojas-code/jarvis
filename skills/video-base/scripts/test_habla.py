"""python test_habla.py: comprueba habla.py con una cara dibujada y una voz de mentira (sin Chrome ni internet)."""
import subprocess
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

from habla import FPS, Cara, animar, boca_de, elegir

# Una cara de frente de 200 px de ancho, con sus 68 puntos (jaw, cejas, nariz, ojos y boca) alrededor de (300, 400).
a = np.linspace(np.pi, 0, 17)
P = [[300 + 100 * np.cos(x), 380 + 130 * np.sin(x)] for x in a]
P += [[230 + 12 * i, 320] for i in range(5)] + [[322 + 12 * i, 320] for i in range(5)]
P += [[300, 350 + 12 * i] for i in range(4)] + [[284 + 8 * i, 396] for i in range(5)]
for cx in (255, 345):
    P += [[cx - 18, 350], [cx - 6, 343], [cx + 6, 343], [cx + 18, 350], [cx + 6, 357], [cx - 6, 357]]
P += [[262, 440], [275, 434], [290, 430], [300, 432], [310, 430], [325, 434], [338, 440], [325, 448], [310, 452], [300, 453], [290, 452], [275, 448]]
P += [[266, 440], [288, 440], [300, 441], [312, 440], [334, 440], [312, 441], [300, 442], [288, 441]]
assert len(P) == 68
cara = {"seguro": 0.99, "caja": [200, 300, 200, 210], "puntos": P}

assert elegir([cara, {**cara, "seguro": 0.3}], None) == (0, [])  # la dudosa no es un personaje
dos = [cara, {**cara, "caja": [400, 300, 150, 200]}]
assert elegir(dos, None) == (0, [1]) and elegir(dos, "derecha") == (1, [0]) and elegir(dos, "2") == (1, [0])
try:
    elegir(dos, "3")
    raise AssertionError("aceptó una cara que no hay")
except ValueError:
    pass

t = np.arange(16000 * 2) / 16000
pcm = (0.4 * np.sin(2 * np.pi * 440 * t) * (t < 1)).astype(np.float32)
abre, _ = boca_de(pcm, 2 * FPS)
assert abre[5:20].min() > 0.6 and abre[30:].max() < 0.05, "la boca sigue a la voz y se cierra al callar"

imagen = np.full((800, 600, 3), 150, np.uint8)
g = Cara(imagen, P, np.random.default_rng(1))
assert g.abierta < 0.05
g.actuar(48, abre, abre * 0, True)
lienzo = imagen.copy()
g.pintar(lienzo, imagen, 12)
assert lienzo[438:465, 290:310].min() < 90 and lienzo[300:330].min() > 140, "abre el hueco de la boca y nada más"

with tempfile.TemporaryDirectory() as d:
    voz, clip = Path(d) / "v.wav", Path(d) / "c.mp4"
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-f", "lavfi", "-i", "sine=f=300:d=1", str(voz)], check=True)
    animar(imagen, dos, voz, clip, "izquierda", 0.9)
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,duration", "-of", "csv=p=0", str(clip)], capture_output=True, text=True)
    assert "video,1.4" in r.stdout and "audio" in r.stdout, r.stdout
print("✓ habla.py")
