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

# ---------------------------------------------------------------------------------------------------------------------
# Guardia del nombre (Vosk): mientras JARVIS espera que lo llamen, cada frase pasaba entera por Whisper para ver si
# decía «JARVIS». En una casa con gente y tele eran cientos de frases por hora: gastaba la tarjeta de video, hacía lento
# lo demás y, con ruido, Whisper a veces «oía» el nombre. Ahora un reconocedor pequeño de Vosk (modelo español de 40 MB,
# Apache 2.0) escucha solo el nombre, en ~0,1 s por frase y sin GPU, y Whisper transcribe solo las frases que lo traen.
# El nombre va en una gramática con un vocabulario común de relleno: sin él, Vosk forzaba «jarvis» en cualquier frase
# («ya terminé la tarea», «Charlie, ven a comer»). Probado con 52 frases (26 trampas) limpias y con ruido: 104/104.
# Si Vosk no está (sin internet al instalarlo) o el nombre no está en su vocabulario, se usa Whisper como antes.
# ---------------------------------------------------------------------------------------------------------------------
VOSK_URL = 'https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip'
VOSK_DIR = 'vosk-model-small-es-0.42'
RELLENO = (
    'de la que el en y a los se del las un por con no una su para es al lo como más pero sus le ya o este sí porque '
    'esta entre cuando muy sin sobre también me hasta hay donde quien desde todo nos durante todos uno les ni contra '
    'otros ese eso ante ellos esto mí antes algunos qué unos yo otro otras otra él tanto esa estos mucho quienes nada '
    'muchos cual poco ella estar estas algunas algo nosotros mi mis tú te ti tu tus ellas nuestro nuestra esos esas '
    'estoy estás está estamos están estaba fue era ser soy eres somos son sea tengo tienes tiene tenemos tienen hacer '
    'hago hace hacen hizo voy vas va vamos van ir ven vengo viene vino dar doy da dame dile decir digo dice dijo ver veo '
    'ves vi viste vio mira mirar comer come comida agua pan arroz carne sopa sal azúcar leche café casa calle tienda '
    'mercado trabajo escuela tarea mamá papá hermano hermana hijo hija tío tía primo prima abuelo abuela amigo amiga '
    'gato perro llaves puerta mesa silla cama tele televisión novela partido fútbol música teléfono celular hora día '
    'noche mañana tarde hoy ayer ahora ahorita luego después rato bien mal bueno buena malo grande pequeño nuevo viejo '
    'favor gracias hola adiós claro vale listo ahí allí aquí acá arriba abajo afuera adentro jardín jarabe javier jaime '
    'carlos charlie marvin carla carmen juan josé maría pedro luis jorge pablo ana rosa lima dinero plata comprar vender '
    'pagar llamar abrir cerrar apagar prender poner sacar traer llevar quiero quieres quiere puedo puedes puede sabes '
    'sabe pasa pasó dejar jugar temprano llega espera terminé'
).split()

class Guardia:
    """Dice si una frase trae el nombre del asistente. `oye()` devuelve True, False o None (no se puede saber)."""

    def __init__(self):
        self.modelo = None
        self.estado = 'cargando'
        import threading
        threading.Thread(target=self._preparar, daemon=True).start()

    def _preparar(self):
        try:
            try:
                import vosk  # noqa: F401
            except ImportError:
                self.estado = 'instalando vosk'
                subprocess.run([sys.executable, '-m', 'pip', 'install', '--disable-pip-version-check', '-q', 'vosk'], check=True, capture_output=True, timeout=600)
            import vosk
            vosk.SetLogLevel(-1)
            base = os.path.join(os.environ.get('JARVIS_DATOS') or os.path.expanduser('~'), 'modelos')
            carpeta = os.path.join(base, VOSK_DIR)
            if not os.path.isdir(carpeta):
                self.estado = 'bajando el modelo'
                import urllib.request, zipfile, tempfile
                os.makedirs(base, exist_ok=True)
                tmp = os.path.join(tempfile.gettempdir(), 'jarvis-vosk-es.zip')
                urllib.request.urlretrieve(VOSK_URL, tmp)
                with zipfile.ZipFile(tmp) as z:
                    z.extractall(base)
                os.remove(tmp)
            self.modelo = vosk.Model(carpeta)
            self.estado = 'lista'
        except Exception as e:
            self.estado = f'sin guardia: {str(e)[:120]}'

    def oye(self, samples, nombre):
        if self.modelo is None:
            return None
        import vosk, numpy as np
        palabras = [p for p in _plano(nombre).split() if p]
        if not palabras or any(self.modelo.vosk_model_find_word(p) < 0 for p in palabras):
            return None  # un nombre que Vosk no conoce: decide Whisper
        frase = ' '.join(palabras)
        gramatica = json.dumps([frase, f'oye {frase}', f'hey {frase}'] + [p for p in RELLENO if p not in palabras] + ['[unk]'], ensure_ascii=False)
        r = vosk.KaldiRecognizer(self.modelo, 16000, gramatica)
        r.SetWords(True)
        pcm = (np.clip(samples, -1, 1) * 32767).astype(np.int16).tobytes()
        dichas = []
        for i in range(0, len(pcm), 6400):
            if r.AcceptWaveform(pcm[i:i + 6400]):
                dichas += json.loads(r.Result()).get('result', [])
        dichas += json.loads(r.FinalResult()).get('result', [])
        return any(d.get('word') == palabras[-1] and d.get('conf', 0) >= 0.5 for d in dichas)

def main():
    from faster_whisper import WhisperModel
    import numpy as np
    elegido = os.environ.get('JARVIS_WHISPER')
    en_cpu = lambda: WhisperModel(elegido or 'small', device='cpu', compute_type='int8', cpu_threads=min(12, os.cpu_count() or 4))
    dispositivo = 'cpu'
    # La tarjeta de video transcribe una frase varias veces más rápido que la CPU. Si al equipo le falta una DLL de CUDA
    # o memoria libre, vuelve a CPU en vez de dejar a JARVIS sin oído.
    try:
        actual = {'model': WhisperModel(elegido or 'small', device=os.environ.get('JARVIS_WHISPER_DEVICE', 'cuda'), compute_type='int8_float16')}
        dispositivo = 'cuda'
    except Exception:
        actual = {'model': en_cpu()}
    if not elegido and dispositivo == 'cuda':
        # En la tarjeta de video, el modelo grande «turbo» entiende mucho mejor el español y sigue rápido (medio segundo
        # por frase). Se carga de fondo (la primera vez lo baja, 1,6 GB) y entra cuando ya transcribe: mientras tanto
        # oye el pequeño, y si no cabe en la tarjeta se queda el pequeño.
        import threading
        def mejorar():
            try:
                grande = WhisperModel('large-v3-turbo', device='cuda', compute_type='int8_float16')
                list(grande.transcribe(np.zeros(16000, dtype=np.float32), language='es', beam_size=1)[0])
                actual['model'] = grande
            except Exception:
                pass
        threading.Thread(target=mejorar, daemon=True).start()
    ff = os.environ.get('STUDIO_FFMPEG', 'ffmpeg')
    guardia = Guardia()
    print(json.dumps({'listo': True, 'dispositivo': dispositivo}), flush=True)
    for line in sys.stdin:
        path = line.strip()
        if not path:
            continue
        # «guardia<TAB>nombre<TAB>ruta»: ¿esta frase trae el nombre? Responde {"nombre": true|false|null, "guardia": estado}.
        if path.startswith('guardia\t'):
            try:
                _, nombre, ruta = path.split('\t', 2)
                pcm = subprocess.run([ff, '-v', 'error', '-i', ruta, '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True).stdout
                samples = np.frombuffer(pcm, dtype=np.float32)
                print(json.dumps({'nombre': guardia.oye(samples, nombre) if con_voz(samples) else False, 'guardia': guardia.estado}), flush=True)
            except Exception as e:
                print(json.dumps({'nombre': None, 'guardia': guardia.estado, 'error': str(e)[:200]}), flush=True)
            continue
        try:
            pcm = subprocess.run([ff, '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True).stdout
            samples = np.frombuffer(pcm, dtype=np.float32)
            if not con_voz(samples):
                print(json.dumps({'text': ''}), flush=True)
                continue
            try:
                segs, _ = transcribir(actual['model'], samples)
                # La inferencia es perezosa: el error de una DLL de CUDA puede
                # aparecer al recorrer los segmentos y no en transcribe().
                segs = list(segs)
            except Exception:
                if dispositivo != 'cuda':
                    raise
                actual['model'] = en_cpu()
                dispositivo = 'cpu'
                segs, _ = transcribir(actual['model'], samples)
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
