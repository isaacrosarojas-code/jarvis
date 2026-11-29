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

def decir(modelo, texto, salida, muestra=None):
    import torchaudio as ta
    texto = ' '.join(str(texto).split())[:600]
    if not texto:
        raise ValueError('texto vacío')
    kw = {'language_id': os.environ.get('JARVIS_VOZ_IDIOMA', 'es')}
    if muestra and os.path.exists(muestra):
        kw['audio_prompt_path'] = muestra
    wav = modelo.generate(texto, **kw)
    os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
    ta.save(salida, wav, modelo.sr)
    return salida

def main():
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
