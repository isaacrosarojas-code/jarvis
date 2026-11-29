# Voz propia de JARVIS (beta): Chatterbox Multilingual (Resemble AI, licencia MIT), en esta computadora y sin internet
# después de bajar el modelo la primera vez. Habla en español con la voz de una muestra (10 a 20 s de alguien que dio su
# permiso: el usuario o una voz libre). Corre en su propio entorno (JARVIS 2.0 lo instala en <datos>/voz_propia/venv),
# separado del Python de las skills, porque pide otras versiones de torch.
#
# Proceso persistente: lee una línea JSON por pedido {"texto": "...", "salida": "x.wav", "muestra": "voz.wav"} y responde
# una línea JSON {"ok": true, "archivo": "..."} o {"ok": false, "error": "..."}. Con argumentos, un solo pedido:
#   python voz_propia.py "texto" salida.wav [muestra.wav]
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

def aislar(entrada, salida):
    """Saca solo la voz de un audio o video con música o ruido (Demucs, htdemucs): así se clona la voz y no la música."""
    import torch, torchaudio
    from demucs.pretrained import get_model
    from demucs.apply import apply_model
    dispositivo = 'cuda' if torch.cuda.is_available() else 'cpu'
    m = get_model('htdemucs')
    m.eval()
    wav, sr = torchaudio.load(entrada)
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

def main():
    if len(sys.argv) >= 4 and sys.argv[1] == '--aislar':
        print(aislar(sys.argv[2], sys.argv[3]))
        return
    modelo = cargar()
    if len(sys.argv) >= 3:
        print(decir(modelo, sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else os.environ.get('JARVIS_VOZ_MUESTRA')))
        return
    print(json.dumps({'listo': True}), flush=True)
    for linea in sys.stdin:
        try:
            p = json.loads(linea)
            archivo = decir(modelo, p.get('texto', ''), p['salida'], p.get('muestra') or os.environ.get('JARVIS_VOZ_MUESTRA'))
            print(json.dumps({'ok': True, 'archivo': archivo}), flush=True)
        except Exception as e:  # un pedido malo no tumba la voz
            print(json.dumps({'ok': False, 'error': str(e)[:300]}), flush=True)

if __name__ == '__main__':
    main()
