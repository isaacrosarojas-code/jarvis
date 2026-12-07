# Oído local de JARVIS (modo Local): transcribe lo que dice el usuario con faster-whisper, sin internet.
# Proceso persistente: lee una ruta de audio por línea en stdin y responde una línea JSON {"text": ...}.
import json, os, subprocess, sys

FANTASMAS = [
    'suscribete', 'suscríbete', 'gracias por ver',
    'gracias por ver el video', 'subtitulos realizados por', 'subtítulos realizados por', 'amara.org', 'muchas gracias',
    'gracias', 'no olvides suscribirte', 'dale like', 'hasta la próxima', 'nos vemos en el próximo video',
]

# Frases de cierre de video que Whisper inventa con ruido, aunque vengan con algo más alrededor («y nos vemos en el
# próximo vídeo, ¡hasta la próxima!»).
FANTASMAS_DENTRO = ['nos vemos en el proximo video', 'gracias por ver', 'suscribete', 'hasta la proxima', 'subtitulos realizados por', 'dale like']

def _plano(t):
    import unicodedata
    return ''.join(c for c in unicodedata.normalize('NFD', t.lower()) if unicodedata.category(c) != 'Mn')

def es_fantasma(t):
    n = t.lower().strip(' .!¡?¿,')
    if (not n) or n in FANTASMAS or any(n.startswith(f) and len(n) <= len(f) + 3 for f in FANTASMAS[:1] + FANTASMAS[7:9]):
        return True
    p = _plano(n)
    return len(p) <= 70 and any(f in p for f in FANTASMAS_DENTRO)

# Sin pistas del nombre (ni `hotwords` ni `initial_prompt`): con ruido o silencio, Whisper «oía» la pista y escribía
# «JARVIS» solo, y JARVIS se despertaba sin que nadie lo llamara (2.0.25–2.0.29). El nombre mal escrito («Galvest»,
# «Yaris») lo reconoce después shared/nombre-oido.ts, por cómo suena.
def transcribir(model, samples):
    kw = dict(language='es', beam_size=1, vad_filter=True, condition_on_previous_text=False, no_speech_threshold=0.5, log_prob_threshold=-1.0)
    return model.transcribe(samples, **kw)

def confiable(segs):
    """Lo que Whisper escribió con seguridad. Los textos cortos son donde inventa (una palabra con ruido, el nombre, un
    «gracias»): a esos se les pide más confianza."""
    buenos = [s for s in segs if getattr(s, 'no_speech_prob', 0) < 0.5 and getattr(s, 'avg_logprob', 0) > -0.9]
    texto = ' '.join(s.text.strip() for s in buenos).strip()
    if buenos and len(texto.split()) <= 3:
        peor = max(getattr(s, 'no_speech_prob', 0) for s in buenos)
        prob = min(getattr(s, 'avg_logprob', 0) for s in buenos)
        if peor > 0.3 or prob < -0.6:
            return ''
    return texto

def con_voz(samples):
    """¿Hay voz de verdad? Un audio casi mudo (micrófono abierto en un cuarto callado) no se transcribe."""
    import numpy as np
    if samples.size < 1600:
        return False
    return float(np.sqrt(np.mean(np.square(samples)))) >= 0.004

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
            if not con_voz(samples):
                print(json.dumps({'text': ''}), flush=True)
                continue
            try:
                segs, _ = transcribir(model, samples)
                # La inferencia es perezosa: el error de una DLL de CUDA puede
                # aparecer al recorrer los segmentos y no en transcribe().
                segs = list(segs)
            except Exception:
                if dispositivo != 'cuda':
                    raise
                model = WhisperModel(nombre, device='cpu', compute_type='int8', cpu_threads=min(12, os.cpu_count() or 4))
                dispositivo = 'cpu'
                segs, _ = transcribir(model, samples)
                segs = list(segs)
            # Whisper "alucina" frases típicas de videos cuando solo hay ruido o silencio: se descartan.
            text = confiable(segs)
            if es_fantasma(text):
                text = ''
            print(json.dumps({'text': text}), flush=True)
        except Exception as e:
            print(json.dumps({'text': '', 'error': str(e)[:300]}), flush=True)

if __name__ == '__main__':
    main()
