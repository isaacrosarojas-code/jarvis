# transcribir.py <archivo.wav|mp4> [modelo]
# Transcribe en espanol con faster-whisper. Evita PyAV (incompatible en esta maquina):
# convierte con ffmpeg a WAV 16k mono y lo pasa como numpy.
import subprocess
import sys
import tempfile
import wave
import os
import numpy as np
from faster_whisper import WhisperModel

src = sys.argv[1]
modelo = sys.argv[2] if len(sys.argv) > 2 else "small"
tmp = os.path.join(tempfile.gettempdir(), "transcribir_tmp.wav")
subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", src, "-ac", "1", "-ar", "16000", tmp], check=True)
with wave.open(tmp, "rb") as w:
    pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
m = WhisperModel(modelo, device="cpu", compute_type="int8")
segs, _ = m.transcribe(pcm, language="es", vad_filter=True)
for s in segs:
    print(f"{s.start:6.2f}-{s.end:6.2f}  {s.text.strip()}")
