#!/usr/bin/env bash
# Prueba rápida de todos los programas del skill (≈ 1–2 min). Uso: bash scripts/probar_todo.sh
set -e
cd "$(dirname "$0")"
echo "== herramientas"; command -v ffmpeg >/dev/null && echo "ffmpeg ok" || { echo "FALTA ffmpeg"; exit 1; }
python3 -c "import PIL" && echo "python + Pillow ok" || { echo "FALTA Pillow: pip install pillow"; exit 1; }
ffmpeg -hide_banner -filters 2>/dev/null | grep -q " ass " && echo "ffmpeg con libass ok" || echo "AVISO: ffmpeg sin libass (los subtítulos no saldrán)"
python3 -c "import faster_whisper" 2>/dev/null && echo "faster-whisper ok" || echo "AVISO: sin faster-whisper (los tiempos de palabras se estiman). Instalar: pip install faster-whisper"
echo "== página";   python3 paginas_idiomas.py --prueba
echo "== imágenes"; python3 creativo_1x1.py --prueba
echo "== video";    python3 video_anuncio.py --prueba
echo "TODO OK"
