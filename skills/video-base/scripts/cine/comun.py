"""
«Cine»: el motor de video propio de JARVIS, en la tarjeta NVIDIA de esta computadora, gratis y sin límite diario. Da
movimiento a una imagen (`ltx.py`), pone la voz en la boca de quien habla (`cara.py`) y lo lleva a Full HD (`imagen.py`).

Lo usa `cine.py`, que corre con el Python de JARVIS (el que ya trae torch con CUDA). Lo suyo va aparte, en `data/cine/`:
`paquetes/` (lo que se instala con pip sin tocar el Python de JARVIS) y `modelos/`. Se instala en Opciones → Tu tarjeta.
"""

import os
import sys
import types
from pathlib import Path

CASA = Path(os.environ.get("JARVIS_CINE") or Path(__file__).resolve().parents[4] / "data" / "cine")
PAQUETES, MODELOS = CASA / "paquetes", CASA / "modelos"

HF = "https://huggingface.co"
LP = f"{HF}/warmshao/FasterLivePortrait/resolve/main/liveportrait_onnx"
# (archivo, de dónde, cuánto pesa en bytes, qué es)
ARCHIVOS = [
    ("ltx.safetensors", f"{HF}/Lightricks/LTX-Video/resolve/main/ltxv-2b-0.9.8-distilled.safetensors", 6340744492, "el que da movimiento"),
    ("t5.safetensors", f"{HF}/comfyanonymous/flux_text_encoders/resolve/main/t5xxl_fp8_e4m3fn.safetensors", 4893934904, "el que entiende lo que se pide"),
    ("warping_spade.onnx", f"{LP}/warping_spade.onnx", 421233096, "el que mueve la boca"),
    ("motion_extractor.onnx", f"{LP}/motion_extractor.onnx", 112648514, "el que lee la cara"),
    ("appearance_feature_extractor.onnx", f"{LP}/appearance_feature_extractor.onnx", 3355896, "la cara"),
    ("stitching_lip.onnx", f"{LP}/stitching_lip.onnx", 150609, "los labios"),
    ("face_landmarker.task", "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task", 3758596, "dónde está la cara"),
    ("subir.pth", "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesr-general-x4v3.pth", 4885111, "el que da nitidez"),
    ("subir_limpio.pth", "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesr-general-wdn-x4v3.pth", 4885111, "el que da nitidez"),
    ("tokenizer.json", f"{HF}/google-t5/t5-small/resolve/main/tokenizer.json", 1389353, "las palabras"),
]
PIP = ["diffusers==0.36.0", "mediapipe==0.10.32", "opencv-python-headless==4.12.0.88", "onnx==1.19.1", "protobuf==6.33.2", "ml_dtypes==0.5.4", "absl-py==2.5.1", "flatbuffers", "importlib_metadata", "zipp", "Pillow", "tokenizers"]


def preparar() -> None:
    """Los paquetes de cine, antes que los de JARVIS solo para lo que él no trae."""
    if str(PAQUETES) not in sys.path:
        sys.path.append(str(PAQUETES))
    os.environ.setdefault("GLOG_minloglevel", "3")
    os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "3")


def mediapipe():
    """mediapipe pide matplotlib solo para dibujar, y aquí no dibuja: si no está, va uno vacío mientras se carga."""
    from importlib.machinery import ModuleSpec

    puestos = []
    try:
        import matplotlib  # noqa: F401
    except ImportError:
        for n in ("matplotlib", "matplotlib.pyplot"):
            sys.modules[n] = types.ModuleType(n)
            sys.modules[n].__spec__ = ModuleSpec(n, None)
            puestos.append(n)
        sys.modules["matplotlib"].pyplot = sys.modules["matplotlib.pyplot"]
    try:
        import mediapipe as mp
        from mediapipe.tasks import python
        from mediapipe.tasks.python import vision

        return mp, python, vision
    finally:
        for n in puestos:
            sys.modules.pop(n, None)


def falta() -> list[tuple]:
    r = []
    for a in ARCHIVOS:
        f = MODELOS / a[0]
        if not f.exists() or f.stat().st_size != a[2]:
            r.append(a)
    return r


def disp() -> str:
    import torch

    return "cuda" if torch.cuda.is_available() else "cpu"
