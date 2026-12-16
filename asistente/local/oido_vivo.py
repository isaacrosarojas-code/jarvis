# Oído local de JARVIS (modo Local): transcribe lo que dice el usuario con faster-whisper, sin internet.
# Proceso persistente: lee una ruta de audio por línea en stdin y responde una línea JSON {"text": ...}.
import json, os, subprocess, sys, threading

# Una línea JSON entera por vez: la guardia avisa de fondo cómo va mientras el hilo principal contesta.
_SALIDA = threading.Lock()
def salir(obj):
    with _SALIDA:
        sys.stdout.write(json.dumps(obj) + '\n')
        sys.stdout.flush()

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

def sin_repetir(t, nombre='jarvis'):
    """Con ruido, música o varias voces, Whisper se queda pegado y escribe la misma frase tres, cuatro o cinco veces
    («¡Vamos! ¡Vamos! ¡Vamos! ¡Vamos!»). Nadie le habla así a un asistente: eso no es una orden y sale vacío, salvo que
    lo repetido sea su nombre (quien lo llama tres veces). Una frase dicha dos veces seguidas se queda una vez."""
    import re
    frases = [f.strip() for f in re.findall(r'[^.!?…]+[.!?…]*', t) if f.strip()]
    clave = lambda f: _plano(f).strip(' .!¡?¿,…')
    veces = {}
    for f in frases:
        veces[clave(f)] = veces.get(clave(f), 0) + 1
    if frases and max(veces.values()) >= 3 and not nombre_en(max(veces, key=veces.get), nombre):
        return ''
    # Lo mismo palabra por palabra: «y y y y y y», «No, no, no, no, no, no».
    palabras = [p for p in re.sub(r'[^a-zñ ]', ' ', _plano(t)).split() if p]
    if len(palabras) >= 5 and len(set(palabras)) <= 2 and not nombre_en(t, nombre):
        return ''
    unicas = [f for i, f in enumerate(frases) if i == 0 or clave(f) != clave(frases[i - 1])]
    return ' '.join(unicas)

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
# Si Vosk no se pudo preparar, decide un Whisper «base» en la CPU (145 MB, unas décimas por frase): el modelo
# grande solo transcribe lo que trae el nombre. Antes, sin Vosk, el grande transcribía todo lo que se hablaba en la casa
# (en una PC, 456 frases ajenas en un día de videos y reuniones, y la guardia nunca llegó a prepararse).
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
    'sabe pasa pasó dejar jugar temprano llega espera terminé '
    # Lo que suena parecido al nombre y Vosk, sin tenerlo a mano, oía como «jarvis» («ya avisé», «hervir», «servicio»).
    'avisé avisa avisan aviso avisar avisaron hervir hierve servicio servir sirve'
).split()

def como_suena(palabra):
    """Como `comoSuena` de shared/nombre-oido.ts: la J, Y, LL, CH, G y H del inicio valen lo mismo, la B y la V también,
    y la Z y la S; la L antes de consonante suena a R y las letras dobles cuentan una."""
    import re
    p = _plano(palabra)
    p = re.sub(r'^(ll|ch|sh|dy|zh|y|g|h|x)', 'j', p).replace('b', 'v').replace('z', 's')
    p = re.sub(r'l(?=[bcdfgkmnpqstvz])', 'r', p)
    return re.sub(r'(.)\1+', r'\1', p)


def _distancia(a, b):
    fila = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        nueva = [i]
        for j in range(1, len(b) + 1):
            nueva.append(min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] != b[j - 1])))
        fila = nueva
    return fila[-1]


def nombre_en(texto, nombre):
    """¿El texto trae el nombre, aunque esté mal escrito («Yarvis», «Charbis») o pegado a la palabra de antes
    («Ojejárbiz»)? Por cómo suena: una letra de diferencia, y ninguna en un nombre de menos de cinco letras."""
    import re
    objetivo = como_suena(re.sub(r'[^a-zñ]', '', _plano(nombre)))
    if not objetivo:
        return False
    palabras = [w for w in (re.sub(r'[^a-zñ]', '', p) for p in _plano(texto).split()) if w]
    candidatos = palabras + [a + b for a, b in zip(palabras, palabras[1:])]
    candidatos += [w[i:] for w in palabras for i in range(1, max(1, len(w) - len(objetivo) + 2))]
    tolera = 1 if len(objetivo) >= 5 else 0
    for c in candidatos:
        f = como_suena(c)
        if abs(len(f) - len(objetivo)) <= 2 and _distancia(f, objetivo) <= tolera:
            return True
    return False


class Guardia:
    """Dice si una frase trae el nombre del asistente. `oye()` devuelve True, False o None (no se puede saber)."""

    INTENTOS = 6
    ESPERA = 600  # s entre un intento de prepararla y el siguiente (sin internet al arrancar, por ejemplo)

    def __init__(self):
        self.modelo = None
        self.respaldo = None
        self.estado = 'cargando'
        threading.Thread(target=self._preparar_con_paciencia, daemon=True).start()

    def _cambia(self, estado):
        self.estado = estado
        salir({'aviso': 'guardia', 'estado': estado})

    def _preparar_con_paciencia(self):
        import time
        for intento in range(self.INTENTOS):
            self._preparar()
            if self.modelo is not None:
                return
            time.sleep(self.ESPERA)

    def _preparar(self):
        try:
            try:
                import vosk  # noqa: F401
            except ImportError:
                self._cambia('instalando vosk')
                subprocess.run([sys.executable, '-m', 'pip', 'install', '--disable-pip-version-check', '-q', 'vosk'], check=True, capture_output=True, timeout=600)
            import vosk
            vosk.SetLogLevel(-1)
            base = os.path.join(os.environ.get('JARVIS_DATOS') or os.path.expanduser('~'), 'modelos')
            carpeta = os.path.join(base, VOSK_DIR)
            if not os.path.isdir(carpeta):
                self._cambia('bajando el modelo')
                import urllib.request, zipfile, tempfile
                os.makedirs(base, exist_ok=True)
                tmp = os.path.join(tempfile.gettempdir(), 'jarvis-vosk-es.zip')
                urllib.request.urlretrieve(VOSK_URL, tmp)
                with zipfile.ZipFile(tmp) as z:
                    z.extractall(base)
                os.remove(tmp)
            self.modelo = vosk.Model(carpeta)
            self._cambia('lista')
        except Exception as e:
            self._cambia(f'sin guardia: {type(e).__name__}: {str(e)[:160]}')

    def _oye_con_respaldo(self, samples, nombre):
        """Sin Vosk: un Whisper chico («base», 145 MB), en la CPU y con dos hilos, solo para ver si dice el nombre. El
        «tiny» no lo oye: «Oye Jarvis» le sale «O dejar dis»."""
        try:
            if self.respaldo is None:
                from faster_whisper import WhisperModel
                self.respaldo = WhisperModel('base', device='cpu', compute_type='int8', cpu_threads=2)
            segs, _ = self.respaldo.transcribe(samples, language='es', beam_size=1, vad_filter=True,
                                               condition_on_previous_text=False)
            return nombre_en(' '.join(s.text for s in segs), nombre)
        except Exception:
            return None

    # El nombre dicho de frente va al principio de la frase y Vosk lo oye seguro. En medio de una frase larga, o con
    # poca seguridad, suele ser la tele o gente conversando: eso solo despierta si el transcriptor también lo escribe.
    # Medido con tres voces, tres velocidades y ruido (diciembre de 2026): de 216 llamadas con el nombre al principio,
    # 211 salen claras; de 552 frases sin el nombre (una casa, un video narrado), 2 (antes la guardia sola creía oírlo
    # en 22 de 432, y así despertó diez veces en una tarde con la tele y la cocina).
    CLARO_CONF = 0.8
    CLARO_INICIO = 2.0  # s desde que empieza la frase («Oye… Jarvis» dicho despacio llega a 1,6)

    def oye(self, samples, nombre):
        return self.detalle(samples, nombre)[0]

    def detalle(self, samples, nombre):
        """(¿trae el nombre?, ¿lo dijo claro y al principio?). Lo segundo solo lo sabe Vosk."""
        if self.modelo is None:
            # Mientras se prepara por primera vez, decide el modelo grande, como siempre; si no se pudo, el respaldo.
            return (self._oye_con_respaldo(samples, nombre) if self.estado.startswith('sin guardia') else None), False
        import vosk, numpy as np
        palabras = [p for p in _plano(nombre).split() if p]
        if not palabras or any(self.modelo.vosk_model_find_word(p) < 0 for p in palabras):
            return None, False  # un nombre que Vosk no conoce: decide Whisper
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
        suyas = [d for d in dichas if d.get('word') == palabras[-1] and d.get('conf', 0) >= 0.5]
        claro = any(d.get('conf', 0) >= self.CLARO_CONF and d.get('start', 99) <= self.CLARO_INICIO for d in suyas)
        return bool(suyas), claro

# Sin transcribir en este tiempo, Whisper se suelta de la memoria y de la tarjeta de video: mientras nadie llama a
# JARVIS solo queda la guardia del nombre (Vosk, unos 50 MB). Al llamarlo vuelve a cargarse (uno o dos segundos).
OCIOSO = 120


class Oido:
    """El modelo de Whisper, cargado solo cuando hay que transcribir."""

    def __init__(self):
        self.elegido = os.environ.get('JARVIS_WHISPER')
        self.model = None
        self.dispositivo = 'cpu'
        self.turbo = None  # si el grande ya cupo una vez en la tarjeta (None: no se sabe)
        self.usado = 0.0
        self._cerrojo = threading.Lock()
        threading.Thread(target=self._vigilar, daemon=True).start()

    def en_cpu(self):
        from faster_whisper import WhisperModel
        # En la CPU, la mitad de los núcleos (de 2 a 8): con todos, cada frase dejaba la computadora trabada un momento.
        return WhisperModel(self.elegido or 'small', device='cpu', compute_type='int8', cpu_threads=max(2, min(8, (os.cpu_count() or 4) // 2)))

    def cargar(self):
        import time
        with self._cerrojo:
            self.usado = time.time()
            if self.model is not None:
                return self.model
            from faster_whisper import WhisperModel
            # La tarjeta de video transcribe una frase varias veces más rápido que la CPU. En ella, el grande «turbo»
            # entiende mucho mejor el español (medio segundo por frase); si no cupo antes, el pequeño. Si falta una DLL
            # de CUDA o memoria, a la CPU en vez de dejar a JARVIS sin oído.
            dispositivo = os.environ.get('JARVIS_WHISPER_DEVICE', 'cuda')
            nombres = [self.elegido] if self.elegido else (['large-v3-turbo', 'small'] if self.turbo is not False else ['small'])
            for nombre in nombres:
                try:
                    self.model = WhisperModel(nombre, device=dispositivo, compute_type='int8_float16' if dispositivo == 'cuda' else 'int8')
                    self.dispositivo = dispositivo
                    if nombre == 'large-v3-turbo':
                        self.turbo = True
                    break
                except Exception:
                    if nombre == 'large-v3-turbo':
                        self.turbo = False
            if self.model is None:
                self.model = self.en_cpu()
                self.dispositivo = 'cpu'
            return self.model

    def a_cpu(self):
        with self._cerrojo:
            self.model = self.en_cpu()
            self.dispositivo = 'cpu'
            return self.model

    def _vigilar(self):
        import time, gc
        while True:
            time.sleep(15)
            with self._cerrojo:
                if self.model is not None and time.time() - self.usado > OCIOSO:
                    self.model = None
                    gc.collect()


def main():
    import numpy as np
    oido = Oido()
    ff = os.environ.get('STUDIO_FFMPEG', 'ffmpeg')
    guardia = Guardia()
    llamado = 'jarvis'  # el nombre del asistente, como lo trajo el último pedido a la guardia
    salir({'listo': True, 'dispositivo': 'al llamarlo'})
    for line in sys.stdin:
        path = line.strip()
        if not path:
            continue
        # «guardia<TAB>nombre<TAB>ruta»: ¿esta frase trae el nombre? Responde {"nombre": true|false|null, "guardia": estado}.
        if path.startswith('guardia\t'):
            try:
                _, nombre, ruta = path.split('\t', 2)
                llamado = nombre or llamado
                pcm = subprocess.run([ff, '-v', 'error', '-i', ruta, '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True).stdout
                samples = np.frombuffer(pcm, dtype=np.float32)
                trae, claro = guardia.detalle(samples, nombre) if con_voz(samples) else (False, False)
                # Lo llamaron: Whisper empieza a cargarse ya, mientras llega la frase que hay que transcribir.
                if trae:
                    threading.Thread(target=oido.cargar, daemon=True).start()
                salir({'nombre': trae, 'claro': claro, 'guardia': guardia.estado})
            except Exception as e:
                salir({'nombre': None, 'guardia': guardia.estado, 'error': str(e)[:200]})
            continue
        try:
            pcm = subprocess.run([ff, '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True).stdout
            samples = np.frombuffer(pcm, dtype=np.float32)
            if not con_voz(samples):
                salir({'text': ''})
                continue
            try:
                segs, _ = transcribir(oido.cargar(), samples)
                # La inferencia es perezosa: el error de una DLL de CUDA puede
                # aparecer al recorrer los segmentos y no en transcribe().
                segs = list(segs)
            except Exception:
                if oido.dispositivo != 'cuda':
                    raise
                segs, _ = transcribir(oido.a_cpu(), samples)
                segs = list(segs)
            # Whisper "alucina" frases típicas de videos cuando solo hay ruido o silencio: se descartan.
            text = sin_repetir(confiable(segs), llamado)
            if es_fantasma(text):
                text = ''
            salir({'text': text})
        except Exception as e:
            salir({'text': '', 'error': str(e)[:300]})

if __name__ == '__main__':
    main()
