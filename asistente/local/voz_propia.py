# Voz propia de JARVIS (beta): Chatterbox Multilingual (Resemble AI, licencia MIT), en esta computadora y sin internet
# después de bajar el modelo la primera vez. Habla en español con la voz de una muestra (10 a 20 s de alguien que dio su
# permiso: el usuario o una voz libre). Corre en su propio entorno (JARVIS 2.0 lo instala en <datos>/voz_propia/venv),
# separado del Python de las skills, porque pide otras versiones de torch.
#
# Proceso persistente: lee una línea JSON por pedido {"texto": "...", "salida": "x.wav", "muestra": "voz.wav"} y responde
# una línea JSON {"ok": true, "archivo": "..."} o {"ok": false, "error": "..."}. Con argumentos, un solo pedido:
#   python voz_propia.py "texto" salida.wav [muestra.wav]
#
# `--convertir`: el mismo tubo, pero el pedido trae {"fuente": "neural.mp3", "salida", "muestra"}: lo que dijo la voz
# neural pasa al timbre de la muestra. Así la clonada habla de corrido, sin palabras de más ni silencios raros, cada
# palabra cae en el mismo segundo, y solo se carga la mitad ligera del modelo (el que habla, de 2 GB, no hace falta).
import json, os, sys

def cargar():
    import torch
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS
    if torch.cuda.is_available():
        dispositivo = 'cuda'
    elif getattr(torch.backends, 'mps', None) and torch.backends.mps.is_available():
        dispositivo = 'mps'
    else:
        dispositivo = 'cpu'
    return ChatterboxMultilingualTTS.from_pretrained(device=dispositivo)

_condicion = {'muestra': None}

def frases(texto, tope=180):
    """Parte el texto en frases cortas: Chatterbox imita mejor la voz (y no se acelera ni se traba) frase por frase."""
    import re
    trozos, actual = [], ''
    for f in re.split(r'(?<=[.!?¡¿;:])\s+', texto):
        if len(actual) + len(f) + 1 <= tope:
            actual = (actual + ' ' + f).strip()
        else:
            if actual:
                trozos.append(actual)
            while len(f) > tope:
                corte = f.rfind(' ', 0, tope)
                corte = corte if corte > 40 else tope
                trozos.append(f[:corte].strip())
                f = f[corte:].strip()
            actual = f
    if actual:
        trozos.append(actual)
    return trozos

def decir(modelo, texto, salida, muestra=None):
    import torch, torchaudio as ta
    texto = ' '.join(str(texto).split())[:4000]
    if not texto:
        raise ValueError('texto vacío')
    kw = {'language_id': os.environ.get('JARVIS_VOZ_IDIOMA', 'es'), 'exaggeration': 0.5, 'cfg_weight': 0.5, 'temperature': 0.7}
    if muestra and os.path.exists(muestra):
        # La voz de la muestra se prepara una vez y se reusa en cada frase (más rápido y más parecida entre frases).
        if _condicion['muestra'] != muestra:
            try:
                modelo.prepare_conditionals(muestra, exaggeration=kw['exaggeration'])
                _condicion['muestra'] = muestra
            except Exception:
                _condicion['muestra'] = None
        if _condicion['muestra'] != muestra:
            kw['audio_prompt_path'] = muestra
    partes = []
    pausa = torch.zeros(1, int(modelo.sr * 0.16))
    for f in frases(texto):
        try:
            w = modelo.generate(f, **kw)
        except TypeError:
            # Una versión de Chatterbox sin `temperature`: con lo de siempre.
            w = modelo.generate(f, **{k: v for k, v in kw.items() if k in ('language_id', 'audio_prompt_path')})
        partes += [w, pausa]
    wav = torch.cat(partes[:-1], dim=1) if partes else torch.zeros(1, modelo.sr // 2)
    os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
    ta.save(salida, wav, modelo.sr)
    return salida

def _mejor_tramo(wav, sr, segundos=10.0):
    """Los `segundos` seguidos de la muestra con más voz y menos silencio: de ahí sale el parecido."""
    import numpy as np
    n = int(sr * segundos)
    if len(wav) <= n:
        return wav
    paso = int(sr * 0.02)
    e = np.sqrt(np.mean(wav[: len(wav) // paso * paso].reshape(-1, paso) ** 2, axis=1))
    habla = np.cumsum(np.r_[0, (e > np.percentile(e, 95) * 0.12).astype(float)])
    k = n // paso
    i = int(np.argmax(habla[k:] - habla[:-k]))
    return wav[i * paso: i * paso + n]

def _cortes(wav, sr, tope=12.0):
    """Trozos de hasta `tope` segundos, cortados en el silencio más hondo del último tercio."""
    import numpy as np
    n, paso, desde, salida = int(sr * tope), int(sr * 0.02), 0, []
    while len(wav) - desde > n:
        z = wav[desde + n * 2 // 3: desde + n]
        e = np.convolve(np.sqrt(np.mean(z[: len(z) // paso * paso].reshape(-1, paso) ** 2, axis=1)), np.ones(7) / 7, 'same')
        hasta = desde + n * 2 // 3 + int(np.argmin(e)) * paso
        salida.append((desde, hasta))
        desde = hasta
    return salida + [(desde, len(wav))]

class Conversor:
    """La mitad de Chatterbox que pone el timbre (S3Gen): escucha lo dicho y lo vuelve a decir con otra voz."""
    def __init__(self):
        import torch
        from huggingface_hub import hf_hub_download
        from chatterbox.models.s3gen import S3Gen
        self.dispositivo = 'cuda' if torch.cuda.is_available() else 'cpu'
        self.modelo = S3Gen()
        self.modelo.load_state_dict(torch.load(hf_hub_download('ResembleAI/chatterbox', 's3gen.pt'), map_location='cpu', weights_only=True), strict=False)
        self.modelo.to(self.dispositivo).eval()
        self.de, self.timbre = None, None

    def convertir(self, fuente, salida, muestra):
        import librosa, numpy as np, soundfile as sf, torch
        if self.de != muestra:
            ref, _ = librosa.load(muestra, sr=24000, mono=True)
            ref = _mejor_tramo(ref, 24000)
            ref = ref * min(6.0, 0.1 / (float(np.sqrt(np.mean(ref ** 2))) + 1e-6))
            self.timbre, self.de = self.modelo.embed_ref(np.clip(ref, -0.98, 0.98), 24000, device=self.dispositivo), muestra
        wav, _ = librosa.load(fuente, sr=16000, mono=True)
        partes = []
        with torch.inference_mode():
            for a, b in _cortes(wav, 16000):
                fichas, _ = self.modelo.tokenizer(torch.from_numpy(wav[a:b]).float().to(self.dispositivo)[None])
                x, _ = self.modelo.inference(speech_tokens=fichas, ref_dict=self.timbre)
                x = x.squeeze().detach().cpu().numpy().astype(np.float32)
                # Mismo largo que lo dicho: así el segundo de cada palabra sigue valiendo.
                n = int(round((b - a) * 1.5))
                partes.append(x[:n] if len(x) >= n else np.pad(x, (0, n - len(x))))
        os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
        sf.write(salida, np.concatenate(partes), 24000, subtype='PCM_16')
        return salida

def aislar(entrada, salida):
    """Saca solo la voz de un audio o video con música o ruido (Demucs, htdemucs): así se clona la voz y no la música."""
    import torch, torchaudio
    from demucs.pretrained import get_model
    from demucs.apply import apply_model
    dispositivo = 'cuda' if torch.cuda.is_available() else 'cpu'
    m = get_model('htdemucs')
    m.eval()
    wav, sr = torchaudio.load(entrada)
    # Sin tarjeta, Demucs va lento: con la voz de los primeros 4 minutos (3 en un equipo sencillo) basta para clonar.
    if dispositivo == 'cpu':
        tope = 180 if os.environ.get('JARVIS_NIVEL_EQUIPO') == 'basico' else 240
        wav = wav[:, : sr * tope]
    if sr != m.samplerate:
        wav = torchaudio.functional.resample(wav, sr, m.samplerate)
    if wav.shape[0] == 1:
        wav = wav.repeat(2, 1)
    wav = wav[:2]
    ref = wav.mean(0)
    media, desv = ref.mean(), ref.std() + 1e-8
    with torch.no_grad():
        fuentes = apply_model(m, ((wav - media) / desv)[None].to(dispositivo), device=dispositivo, split=True, overlap=0.25)[0]
    voz = (fuentes[m.sources.index('vocals')] * desv + media).mean(0, keepdim=True).cpu()
    torchaudio.save(salida, voz, m.samplerate)
    return salida

def _codificador():
    """El oído de voces de Chatterbox (VoiceEncoder, MIT): da una huella de 256 números por trozo de voz."""
    import torch
    from huggingface_hub import hf_hub_download
    from chatterbox.models.voice_encoder import VoiceEncoder
    ve = VoiceEncoder()
    ve.load_state_dict(torch.load(hf_hub_download('ResembleAI/chatterbox', 've.pt'), map_location='cpu', weights_only=True))
    return ve.eval()

def tramos_con_voz(wav, sr, minimo=0.6):
    """Dónde hay voz (por energía, contra el fondo de ese mismo audio): lista de (inicio, fin) en muestras."""
    import numpy as np
    paso = int(sr * 0.03)
    if len(wav) < paso * 4:
        return []
    n = len(wav) // paso
    rms = np.sqrt(np.mean(wav[: n * paso].reshape(n, paso) ** 2, axis=1) + 1e-10)
    db = 20 * np.log10(rms)
    umbral = max(np.percentile(db, 95) - 32, np.percentile(db, 3) + 6, -60)
    voz = db > umbral
    tramos, i = [], 0
    while i < n:
        if not voz[i]:
            i += 1
            continue
        j = i
        while j < n and (voz[j] or (j + 10 < n and voz[j:j + 10].any())):  # junta pausas de hasta 0,3 s
            j += 1
        if (j - i) * paso >= minimo * sr:
            tramos.append((i * paso, j * paso))
        i = j
    return tramos

def hablantes(entrada, carpeta, maximo=6):
    """Las voces distintas de un audio (ya sin música): parte la voz en trozos de 1,5 s, saca la huella de cada uno y junta
    los que suenan a la misma persona. Deja hablante_1.wav, hablante_2.wav… (de la que más habla a la que menos, con
    todo lo que dijo cada una) y devuelve [{archivo, segundos, genero}]."""
    import numpy as np, librosa, soundfile as sf
    from sklearn.cluster import AgglomerativeClustering
    sr = 16000
    wav, _ = librosa.load(entrada, sr=sr, mono=True)
    largo, paso = int(sr * 1.5), int(sr * 0.75)
    trozos, lugares = [], []
    for a, b in tramos_con_voz(wav, sr):
        if b - a < largo:
            trozos.append(wav[a:b]); lugares.append((a, b))
            continue
        for s in range(a, b - largo + 1, paso):
            trozos.append(wav[s:s + largo]); lugares.append((s, s + largo))
    os.makedirs(carpeta, exist_ok=True)
    if not trozos:
        return []
    ve = _codificador()
    huellas = ve.embeds_from_wavs([t.astype(np.float32) for t in trozos], sample_rate=sr, trim_top_db=None)
    if len(trozos) < 3:
        grupos = np.zeros(len(trozos), dtype=int)
    else:
        # La misma persona da huellas con coseno > ~0,75; dos personas distintas, mucho menos.
        grupos = AgglomerativeClustering(n_clusters=None, metric='cosine', linkage='average', distance_threshold=0.3).fit_predict(huellas)
        # Un trozo suelto entre dos del mismo grupo (una tos, un cambio de tono) se queda con sus vecinos.
        for k in range(1, len(grupos) - 1):
            if grupos[k - 1] == grupos[k + 1] != grupos[k] and lugares[k + 1][0] - lugares[k - 1][1] < sr:
                grupos[k] = grupos[k - 1]
    # Los grupos muy parecidos entre sí son la misma persona.
    centros = lambda: {g: (lambda c: c / np.linalg.norm(c))(huellas[grupos == g].mean(0)) for g in set(grupos.tolist())}
    while True:
        c = centros()
        pares = [(float(c[x] @ c[y]), x, y) for x in c for y in c if x < y]
        if not pares or max(pares)[0] < 0.82:
            break
        _, x, y = max(pares)
        grupos[grupos == y] = x
    # Cada muestra de voz va a un solo grupo (el del trozo que la cubre más cerca de su centro): sin repetir nada.
    duenio = np.full(len(wav), -1, dtype=np.int16)
    for (a, b), g in zip(lugares, grupos):
        q = (b - a) // 4
        duenio[a + q:b - q] = g  # el centro de cada trozo es suyo; las puntas, solo si nadie más las cubre
        for x, y in ((a, a + q), (b - q, b)):
            duenio[x:y][duenio[x:y] < 0] = g
    salida = []
    for g in set(grupos.tolist()):
        voz = wav[duenio == g]
        if len(voz) < sr * 3:  # menos de 3 s: ruido, una risa o alguien que casi no habla
            continue
        try:
            f0 = librosa.yin(voz[: sr * 30], fmin=60, fmax=400, sr=sr)
            tono = float(np.median(f0[(f0 > 65) & (f0 < 390)]))
        except Exception:
            tono = 0
        salida.append({'voz': voz, 'grupo': g, 'segundos': round(len(voz) / sr, 1), 'genero': 'mujer' if tono >= 165 else 'varon', 'tono': round(tono)})
    salida.sort(key=lambda h: -h['segundos'])
    salida = salida[:maximo]
    # Cada voz se guarda con la calidad del original (no a 16 kHz): de ahí sale la muestra para clonarla.
    original, sro = librosa.load(entrada, sr=None, mono=True)
    mapa = duenio[np.minimum((np.arange(len(original), dtype=np.int64) * sr // sro), len(duenio) - 1)]
    for i, h in enumerate(salida, 1):
        h['archivo'] = os.path.join(carpeta, f'hablante_{i}.wav')
        sf.write(h['archivo'], original[mapa == h.pop('grupo')], sro)
        h.pop('voz')
    return salida

def atender(hacer):
    print(json.dumps({'listo': True}), flush=True)
    for linea in sys.stdin:
        try:
            print(json.dumps({'ok': True, 'archivo': hacer(json.loads(linea))}), flush=True)
        except Exception as e:  # un pedido malo no tumba la voz
            print(json.dumps({'ok': False, 'error': str(e)[:300]}), flush=True)

def main():
    if len(sys.argv) >= 4 and sys.argv[1] == '--aislar':
        print(aislar(sys.argv[2], sys.argv[3]))
        return
    if len(sys.argv) >= 4 and sys.argv[1] == '--hablantes':
        print(json.dumps(hablantes(sys.argv[2], sys.argv[3]), ensure_ascii=False))
        return
    if len(sys.argv) >= 2 and sys.argv[1] == '--convertir':
        c = Conversor()
        if len(sys.argv) >= 5:
            print(c.convertir(*sys.argv[2:5]))
            return
        atender(lambda p: c.convertir(p['fuente'], p['salida'], p['muestra']))
        return
    modelo = cargar()
    if len(sys.argv) >= 3:
        print(decir(modelo, sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else os.environ.get('JARVIS_VOZ_MUESTRA')))
        return
    atender(lambda p: decir(modelo, p.get('texto', ''), p['salida'], p.get('muestra') or os.environ.get('JARVIS_VOZ_MUESTRA')))

if __name__ == '__main__':
    main()
