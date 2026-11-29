#!/usr/bin/env python3
"""Tomas de anuncio desde imágenes: cada imagen con un movimiento de cámara suave (acercar o alejar) y, si tiene, su voz.

Uso:
  python3 tomas_de_imagenes.py tomas.json
  python3 tomas_de_imagenes.py --prueba

tomas.json: {"tomas": {"H1": {"imagen": "img/H1.png", "voz": "voz/H1.wav"}, "M1": {"imagen": "img/M1.png", "dur": 3}}}
Deja tomas/<clave>.mp4 junto al json: 1080x1920, 30 fps, H.264 y AAC. Con voz dura lo que la voz más 0,25 s.
"""
import json, os, subprocess, sys, tempfile

W, H, FPS = 1080, 1920, 30


def dur_audio(f):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        sys.exit(f'No pude leer la duración de la voz {f}.')


def toma(imagen, salida, voz=None, dur=None, n=0):
    if not os.path.isfile(imagen):
        sys.exit(f'No existe la imagen {imagen}.')
    segundos = (dur_audio(voz) + 0.25) if voz else float(dur or 3)
    cuadros = max(1, round(segundos * FPS))
    # Se agranda primero (sin escalones al mover) y se alterna acercar / alejar entre tomas.
    z = "min(1.0+0.12*on/{c},1.12)".format(c=cuadros) if n % 2 == 0 else "max(1.12-0.12*on/{c},1.0)".format(c=cuadros)
    vf = (f"scale={W*2}:{H*2}:force_original_aspect_ratio=increase,crop={W*2}:{H*2},"
          f"zoompan=z='{z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={cuadros}:s={W}x{H}:fps={FPS},format=yuv420p")
    cmd = ['ffmpeg', '-nostdin', '-v', 'error', '-y', '-loop', '1', '-i', imagen]
    if voz:
        cmd += ['-i', voz]
    else:
        cmd += ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']
    cmd += ['-vf', vf, '-af', 'apad', '-t', f'{segundos:.3f}', '-r', str(FPS), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
            '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2', salida]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f'ffmpeg falló en {salida}:\n{r.stderr[-1200:]}')
    return segundos


def main(ruta):
    base = os.path.dirname(os.path.abspath(ruta))
    datos = json.load(open(ruta, encoding='utf-8'))
    os.makedirs(os.path.join(base, 'tomas'), exist_ok=True)
    for i, (clave, t) in enumerate(datos.get('tomas', {}).items()):
        img = os.path.join(base, t['imagen'])
        voz = os.path.join(base, t['voz']) if t.get('voz') else None
        s = toma(img, os.path.join(base, 'tomas', f'{clave}.mp4'), voz, t.get('dur'), i)
        print(f'{clave}: {s:.1f} s')


def prueba():
    d = tempfile.mkdtemp(prefix='tomas-')
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=800x1200', '-frames:v', '1', os.path.join(d, 'a.png')], check=True)
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=440:d=1.5', os.path.join(d, 'v.wav')], check=True)
    json.dump({'tomas': {'H1': {'imagen': 'a.png', 'voz': 'v.wav'}, 'M1': {'imagen': 'a.png', 'dur': 2}}}, open(os.path.join(d, 't.json'), 'w'))
    main(os.path.join(d, 't.json'))
    print('Prueba lista en', d)


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    prueba() if sys.argv[1] == '--prueba' else main(sys.argv[1])
