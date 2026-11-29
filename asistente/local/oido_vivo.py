# Oído local de JARVIS (modo Local): transcribe lo que dice el usuario con faster-whisper, sin internet.
# Proceso persistente: lee una ruta de audio por línea en stdin y responde una línea JSON {"text": ...}.
import json, os, subprocess, sys

FANTASMAS = [
    'suscribete', 'suscríbete', 'gracias por ver',
    'gracias por ver el video', 'subtitulos realizados por', 'subtítulos realizados por', 'amara.org', 'muchas gracias',
    'gracias', 'no olvides suscribirte', 'dale like', 'hasta la próxima', 'nos vemos en el próximo video',
]

def es_fantasma(t):
    n = t.lower().strip(' .!¡?¿,')
    return (not n) or n in FANTASMAS or any(n.startswith(f) and len(n) <= len(f) + 3 for f in FANTASMAS[:1] + FANTASMAS[7:9])

def main():
    from faster_whisper import WhisperModel
    import numpy as np
    nombre = os.environ.get('JARVIS_WHISPER', 'small')
    dispositivo = 'cpu'
    # La RTX transcribe una frase varias veces más rápido que la CPU. Si al
    # equipo le falta una DLL de CUDA o memoria libre, vuelve a CPU en vez de
    # dejar a JARVIS sin oído.
    try:
        model = WhisperModel(nombre, device=os.environ.get('JARVIS_WHISPER_DEVICE', 'cuda'), compute_type='int8_float16')
        dispositivo = 'cuda'
    except Exception:
        model = WhisperModel(nombre, device='cpu', compute_type='int8', cpu_threads=min(12, os.cpu_count() or 4))
    ff = os.environ.get('STUDIO_FFMPEG', 'ffmpeg')
    print(json.dumps({'listo': True, 'dispositivo': dispositivo}), flush=True)
    for line in sys.stdin:
        path = line.strip()
        if not path:
            continue
        try:
            pcm = subprocess.run([ff, '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True).stdout
            samples = np.frombuffer(pcm, dtype=np.float32)
            try:
                segs, _ = model.transcribe(samples, language='es', beam_size=1, vad_filter=True, condition_on_previous_text=False, no_speech_threshold=0.6, log_prob_threshold=-1.0)
                # La inferencia es perezosa: el error de una DLL de CUDA puede
                # aparecer al recorrer los segmentos y no en transcribe().
                segs = list(segs)
            except Exception:
                if dispositivo != 'cuda':
                    raise
                model = WhisperModel(nombre, device='cpu', compute_type='int8', cpu_threads=min(12, os.cpu_count() or 4))
                dispositivo = 'cpu'
                segs, _ = model.transcribe(samples, language='es', beam_size=1, vad_filter=True, condition_on_previous_text=False, no_speech_threshold=0.6, log_prob_threshold=-1.0)
                segs = list(segs)
            # Whisper "alucina" frases típicas de videos cuando solo hay ruido o silencio: se descartan.
            segs = [s for s in segs if getattr(s, 'no_speech_prob', 0) < 0.6 and getattr(s, 'avg_logprob', 0) > -1.0]
            text = ' '.join(s.text.strip() for s in segs).strip()
            if es_fantasma(text):
                text = ''
            print(json.dumps({'text': text}), flush=True)
        except Exception as e:
            print(json.dumps({'text': '', 'error': str(e)[:300]}), flush=True)

if __name__ == '__main__':
    main()
