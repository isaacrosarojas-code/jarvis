# Clonación Pro de JARVIS: un modelo entrenado con la voz de una persona (RVC, con Applio, licencia MIT: uso comercial
# permitido con el permiso del dueño de la voz). Corre en el Python de Applio que instala JARVIS
# (<datos>/clonador/venv) con la carpeta de Applio como directorio de trabajo.
#
#   python clonador_pro.py entrenar <nombre> <audio.wav> <carpeta_salida> [epocas] [lote]
#       Prepara, extrae, entrena y crea el índice. Escribe una línea JSON por avance {"etapa": ..., "avance": 0..1}
#       y al final {"ok": true, "pth": ..., "index": ...} en la carpeta de salida (modelo.pth y modelo.index).
#
#   python clonador_pro.py servir
#       Proceso persistente: una línea JSON por pedido
#       {"texto": "...", "voz_base": "es-MX-JorgeNeural", "pth": ..., "index": ..., "salida": "x.wav"}
#       → la voz neural dice el texto (fluida) y RVC la convierte en la voz entrenada. Responde {"ok": true} o el error.
import json, os, re, shutil, subprocess, sys, tempfile, time

APPLIO = os.getcwd()
if APPLIO not in sys.path:
    sys.path.append(APPLIO)


def decir_json(**d):
    print(json.dumps(d, ensure_ascii=False), flush=True)


def correr(args, etapa, desde, hasta, epocas=None):
    """Corre un paso de Applio (core.py) y va contando su avance."""
    p = subprocess.Popen([sys.executable, os.path.join(APPLIO, 'core.py'), *args], cwd=APPLIO, stdout=subprocess.PIPE,
                         stderr=subprocess.STDOUT, text=True, encoding='utf-8', errors='replace')
    ultimas = []
    for linea in p.stdout:
        linea = linea.strip()
        if not linea:
            continue
        ultimas = (ultimas + [linea])[-12:]
        m = re.search(r'epoch=(\d+)', linea)
        if epocas and m:
            decir_json(etapa=etapa, avance=round(desde + (hasta - desde) * min(1, int(m.group(1)) / epocas), 3))
    p.wait()
    if p.returncode != 0 or any(re.search(r'(failed|error|Traceback)', l, re.I) for l in ultimas[-3:]):
        raise RuntimeError(f'{etapa}: ' + ' | '.join(ultimas[-4:]))
    decir_json(etapa=etapa, avance=hasta)


def entrenar(nombre, audio, salida, epocas=300, lote=4):
    nombre = re.sub(r'[^\w-]', '_', nombre)[:40] or 'voz'
    datos = tempfile.mkdtemp(prefix='jarvis-dataset-')
    shutil.copy(audio, os.path.join(datos, 'voz.wav'))
    sr = '40000'
    gpu = '0'
    try:
        import torch
        if not torch.cuda.is_available():
            gpu = '-'
            lote = min(lote, 2)
        else:
            # El lote, según la memoria de la tarjeta: 4 GB → 2, 6 GB → 4, 8 GB → 6, 12 GB o más → 8.
            vram = torch.cuda.get_device_properties(0).total_memory / 2 ** 30
            lote = 8 if vram >= 11.5 else 6 if vram >= 7.5 else 4 if vram >= 5.5 else 2
    except Exception:
        gpu = '-'
    decir_json(etapa='Preparando el audio', avance=0.01)
    correr(['preprocess', '--model-name', nombre, '--dataset-path', datos, '--sample-rate', sr, '--cpu-cores', str(max(1, (os.cpu_count() or 2) // 2)),
            '--cut-preprocess', 'Automatic', '--process-effects', '--normalization-mode', 'post'], 'Preparando el audio', 0.01, 0.06)
    correr(['extract', '--model-name', nombre, '--f0-method', 'rmvpe', '--sample-rate', sr, '--gpu', gpu,
            '--cpu-cores', str(max(1, (os.cpu_count() or 2) // 2)), '--embedder-model', 'contentvec'], 'Analizando la voz', 0.06, 0.15)
    correr(['train', '--model-name', nombre, '--sample-rate', sr, '--total-epoch', str(epocas), '--batch-size', str(lote),
            '--gpu', gpu, '--save-every-epoch', str(min(100, max(10, epocas // 4))), '--save-only-latest', '--save-every-weights',
            '--pretrained', '--cleanup', '--vocoder', 'HiFi-GAN'], 'Entrenando la voz', 0.15, 0.95, epocas)
    correr(['index', '--model-name', nombre, '--index-algorithm', 'Auto'], 'Creando el índice', 0.95, 0.99)
    from rvc.lib.user_config import get_logs_dir
    carpeta = os.path.join(get_logs_dir(), nombre)
    pesos = sorted((f for f in os.listdir(carpeta) if f.startswith(nombre + '_') and f.endswith('.pth')),
                   key=lambda f: os.path.getmtime(os.path.join(carpeta, f)))
    indices = [f for f in os.listdir(carpeta) if f.endswith('.index')]
    if not pesos:
        raise RuntimeError('El entrenamiento no dejó el modelo de la voz.')
    os.makedirs(salida, exist_ok=True)
    pth = os.path.join(salida, 'modelo.pth')
    shutil.copy(os.path.join(carpeta, pesos[-1]), pth)
    idx = ''
    if indices:
        idx = os.path.join(salida, 'modelo.index')
        shutil.copy(os.path.join(carpeta, indices[0]), idx)
    shutil.rmtree(datos, ignore_errors=True)
    decir_json(ok=True, pth=pth, index=idx, avance=1)


def servir():
    import asyncio
    import edge_tts
    from rvc.infer.infer import VoiceConverter
    vc = VoiceConverter()
    decir_json(listo=True)
    for linea in sys.stdin:
        try:
            p = json.loads(linea)
            texto = ' '.join(str(p.get('texto', '')).split())[:5000]
            if not texto:
                raise ValueError('texto vacío')
            base = tempfile.mktemp(suffix='.mp3', prefix='jarvis-pro-')
            asyncio.run(edge_tts.Communicate(texto, p.get('voz_base') or 'es-MX-JorgeNeural', rate=p.get('rate') or '+0%').save(base))
            vc.convert_audio(audio_input_path=base, audio_output_path=p['salida'], model_path=p['pth'], index_path=p.get('index') or '',
                             pitch=int(p.get('tono') or 0), f0_method='rmvpe', index_rate=0.75, volume_envelope=1.0, protect=0.5,
                             proposed_pitch=True, export_format='WAV', embedder_model='contentvec')
            try:
                os.remove(base)
            except OSError:
                pass
            if not os.path.exists(p['salida']):
                raise RuntimeError('la conversión no dejó audio')
            decir_json(ok=True, archivo=p['salida'])
        except Exception as e:  # un pedido malo no tumba el proceso
            decir_json(ok=False, error=str(e)[:400])


if __name__ == '__main__':
    if len(sys.argv) >= 2 and sys.argv[1] == 'servir':
        servir()
    elif len(sys.argv) >= 5 and sys.argv[1] == 'entrenar':
        try:
            entrenar(sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5]) if len(sys.argv) > 5 else 300, int(sys.argv[6]) if len(sys.argv) > 6 else 4)
        except Exception as e:
            decir_json(ok=False, error=str(e)[:600])
            sys.exit(1)
    else:
        sys.exit(__doc__ if '__doc__' in globals() else 'uso: entrenar | servir')
