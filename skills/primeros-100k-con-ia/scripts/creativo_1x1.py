#!/usr/bin/env python3
"""Imágenes 1:1 de anuncio (PNG) y su animación de 3 s (MP4), con letras exactas.

Uso:
  python3 creativo_1x1.py <imagenes.json>        arma todas las piezas del archivo
  python3 creativo_1x1.py --prueba               prueba con una foto inventada

imagenes.json (ver assets/imagenes_ejemplo.json):
  {"salida": "salida_img", "piezas": [ {"nombre": "I1_bolsita", "foto": "fotos/jabon.png", "fondo": "#F3D9C4",
     "pregunta": "¿Lo entregas en una bolsita?", "etiqueta": "Etiquetas para tus productos",
     "cifra": "120 ETIQUETAS", "linea": "Pack digital para imprimir", "boton": "MÁS INFORMACIÓN",
     "nota": "", "colores": {"texto": "#1F2A24", "boton": "#B8432F", "boton_texto": "#FFFFFF", "etiqueta": "#1F2A24", "etiqueta_texto": "#FFFFFF"}} ]}
La foto va SIN textos (la hace Gemini u otra IA). Todos los textos los pone este programa.
"""
import json, os, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageFont, ImageFilter

AQUI = os.path.dirname(os.path.abspath(__file__))


def buscar_assets():
    """Encuentra la carpeta assets del skill (letras y plantillas)."""
    candidatos = [os.environ.get('SKILL_DIR'), os.path.join(AQUI, '..')]
    d = AQUI
    for _ in range(5):
        candidatos.append(d)
        d = os.path.dirname(d)
    for base in candidatos:
        if base and os.path.isfile(os.path.join(base, 'assets', 'fuentes', 'Montserrat_900Black.ttf')):
            return os.path.abspath(os.path.join(base, 'assets'))
    sys.exit('No encuentro la carpeta "assets" del skill (letras y plantillas). Corre el programa con su ruta completa: '
             'python3 <carpeta_del_skill>/scripts/<programa>.py …  (no copies la carpeta scripts sola) o define SKILL_DIR=<carpeta_del_skill>.')


ASSETS = buscar_assets()
FUENTES = os.path.join(ASSETS, 'fuentes')
S = 1080
NEGRA = os.path.join(FUENTES, 'Montserrat_900Black.ttf')
GRUESA = os.path.join(FUENTES, 'Montserrat_800ExtraBold.ttf')
MEDIA = os.path.join(FUENTES, 'Montserrat_700Bold.ttf')


def hexrgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def ajustar(draw, texto, fuente, max_w, max_lineas, tam, minimo=40):
    """Busca el tamaño más grande que entra en max_w y max_lineas."""
    while tam >= minimo:
        f = ImageFont.truetype(fuente, tam)
        palabras, lineas, cur = texto.split(), [], ''
        for p in palabras:
            prueba = (cur + ' ' + p).strip()
            if draw.textlength(prueba, font=f) <= max_w:
                cur = prueba
            else:
                if cur:
                    lineas.append(cur)
                cur = p
        if cur:
            lineas.append(cur)
        if len(lineas) <= max_lineas and all(draw.textlength(l, font=f) <= max_w for l in lineas):
            return f, lineas
        tam -= 4
    return None, None


class Largo(Exception):
    pass


def encajar(draw, texto, fuente, max_w, max_lineas, tam, minimo, que):
    f, lineas = ajustar(draw, texto, fuente, max_w, max_lineas, tam, minimo)
    if f is None:
        raise Largo(f'{que} no entra ({len(texto)} letras): "{texto}". Acórtalo a unas {int(max_w / (minimo * 0.62)) * max_lineas} letras.')
    return f, lineas


def capas(p):
    """Devuelve las capas fijas (cada una RGBA 1080x1080) y la foto recortada."""
    c = {'texto': '#1F2A24', 'boton': '#B8432F', 'boton_texto': '#FFFFFF', 'etiqueta': '#1F2A24', 'etiqueta_texto': '#FFFFFF'}
    c.update(p.get('colores', {}))
    base = Image.new('RGBA', (S, S), hexrgb(p.get('fondo', '#F3D9C4')) + (255,))
    d0 = ImageDraw.Draw(base)
    preg = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(preg)
    f, lineas = encajar(d0, p['pregunta'], NEGRA, 960, 3, 88, 52, 'La pregunta')
    y = 44
    for ln in lineas:
        w = d.textlength(ln, font=f)
        d.text(((S - w) / 2, y), ln, font=f, fill=hexrgb(c['texto']))
        y += int(f.size * 1.08)
    if p.get('etiqueta'):
        fe, _ = encajar(d0, p['etiqueta'], GRUESA, 900, 1, 34, 24, 'La etiqueta')
        w = d.textlength(p['etiqueta'], font=fe)
        x0 = (S - w) / 2 - 22
        d.rounded_rectangle([x0, y + 8, x0 + w + 44, y + 8 + 56], radius=28, fill=hexrgb(c['etiqueta']))
        d.text((x0 + 22, y + 16), p['etiqueta'], font=fe, fill=hexrgb(c['etiqueta_texto']))
        y += 8 + 56
    # zona de la foto: entre el encabezado y la cifra
    zona_top = int(y + 22)
    zona_w, zona_h = 900, max(380, 820 - zona_top)
    foto = Image.open(p['foto']).convert('RGBA')
    r = max(zona_w / foto.width, zona_h / foto.height)
    foto = foto.resize((int(foto.width * r), int(foto.height * r)), Image.LANCZOS)
    l, t = (foto.width - zona_w) // 2, (foto.height - zona_h) // 2
    foto = foto.crop((l, t, l + zona_w, t + zona_h))
    m = Image.new('L', (zona_w, zona_h), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, zona_w, zona_h], radius=36, fill=255)
    foto.putalpha(m)
    notacapa = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    if p.get('nota'):
        dn = ImageDraw.Draw(notacapa)
        fn, _ = encajar(dn, p['nota'], MEDIA, 820, 1, 24, 18, 'La nota')
        wn = dn.textlength(p['nota'], font=fn)
        x0, y0 = (S - zona_w) // 2 + 18, zona_top + zona_h - 52
        dn.rounded_rectangle([x0, y0, x0 + wn + 24, y0 + 38], radius=19, fill=(0, 0, 0, 140))
        dn.text((x0 + 12, y0 + 4), p['nota'], font=fn, fill=(255, 255, 255, 255))
    cifra = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(cifra)
    fc, lc = encajar(d0, p['cifra'], NEGRA, 980, 1, 76, 44, 'La cifra')
    w = d.textlength(lc[0], font=fc)
    d.text(((S - w) / 2, 836), lc[0], font=fc, fill=hexrgb(c['texto']))
    if p.get('linea'):
        fl, _ = encajar(d0, p['linea'], MEDIA, 980, 1, 34, 24, 'La línea de abajo')
        w = d.textlength(p['linea'], font=fl)
        d.text(((S - w) / 2, 836 + fc.size + 4), p['linea'], font=fl, fill=hexrgb(c['texto']))
    boton = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(boton)
    fb, _ = encajar(d0, p['boton'], NEGRA, 820, 1, 38, 26, 'El botón')
    w = d.textlength(p['boton'], font=fb)
    bw, bh = w + 90, 74
    bx, by = (S - bw) / 2, S - bh - 26
    d.rounded_rectangle([bx, by + 6, bx + bw, by + bh + 6], radius=37, fill=tuple(int(v * 0.7) for v in hexrgb(c['boton'])))
    d.rounded_rectangle([bx, by, bx + bw, by + bh], radius=37, fill=hexrgb(c['boton']))
    d.text((bx + 45, by + (bh - fb.size) / 2 - 3), p['boton'], font=fb, fill=hexrgb(c['boton_texto']))
    return base, (foto, zona_top, notacapa), preg, cifra, boton


def facil(t):  # power3.out
    t = max(0.0, min(1.0, t)); return 1 - (1 - t) ** 3


def rebote(t, s=2.5):  # back.out
    t = max(0.0, min(1.0, t)) - 1; return 1 + (s + 1) * t ** 3 + s * t ** 2


def cuadro(base, foto, preg, cifra, boton, t, total=3.0):
    im = base.copy()
    z = 1 + 0.08 * (t / total)
    foto, top, notacapa = foto
    fw, fh = int(foto.width * z), int(foto.height * z)
    fz = foto.resize((fw, fh), Image.BICUBIC)
    l, t2 = (fw - foto.width) // 2, (fh - foto.height) // 2
    fz = fz.crop((l, t2, l + foto.width, t2 + foto.height))
    fz.putalpha(foto.getchannel('A'))  # el zoom queda dentro del marco redondeado
    im.alpha_composite(fz, ((S - foto.width) // 2, top))
    im.alpha_composite(notacapa)
    for capa, ini, dur, dy, tipo in ((preg, 0.15, 0.5, 60, 'facil'), (cifra, 0.5, 0.4, 40, 'facil'), (boton, 0.55, 0.35, 0, 'rebote')):
        k = (t - ini) / dur
        if k <= 0:
            continue
        if tipo == 'facil':
            a = facil(k); capa2 = capa.copy()
            capa2.putalpha(capa2.getchannel('A').point(lambda v: int(v * min(1, a))))
            im.alpha_composite(capa2, (0, int(dy * (1 - a))))
        else:
            e = max(0.4, rebote(k)) if k < 1 else 1.0
            w, h = int(S * e), int(S * e)
            cz = capa.resize((w, h), Image.BICUBIC)
            # el botón escala desde su centro (abajo al medio)
            cx, cy = S / 2, S - 26 - 37
            im.alpha_composite(cz, (int(cx - cx * e), int(cy - cy * e)))
    return im.convert('RGB')


def armar(cfg_path):
    if not os.path.isfile(cfg_path):
        sys.exit(f'No encuentro {cfg_path}')
    try:
        cfg = json.load(open(cfg_path, encoding='utf-8'))
    except json.JSONDecodeError as e:
        sys.exit(f'{cfg_path} tiene un error de escritura (línea {e.lineno}): revisa comas y comillas.')
    base_dir = os.path.dirname(os.path.abspath(cfg_path))
    out = os.path.join(base_dir, cfg.get('salida', 'salida_img'))
    os.makedirs(out, exist_ok=True)
    obligatorias = ('nombre', 'foto', 'pregunta', 'cifra', 'boton')
    for i, p in enumerate(cfg.get('piezas', [])):
        faltan = [k for k in obligatorias if not p.get(k)]
        if faltan:
            sys.exit(f'A la pieza {i + 1} ({p.get("nombre", "sin nombre")}) le falta: {", ".join(faltan)}.')
    if not cfg.get('piezas'):
        sys.exit('El archivo no tiene "piezas".')
    for p in cfg['piezas']:
        p = dict(p)
        p['foto'] = os.path.join(base_dir, p['foto'])
        if not os.path.isfile(p['foto']):
            sys.exit(f'Falta la foto de {p["nombre"]}: {p["foto"]}')
        try:
            capas_ = capas(p)
        except Largo as e:
            sys.exit(f'{p["nombre"]}: {e}')
        png = os.path.join(out, f'{p["nombre"]}.png')
        cuadro(*capas_, 3.0).save(png, optimize=True)
        mp4 = os.path.join(out, f'{p["nombre"]}_3s.mp4')
        ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{S}x{S}', '-r', '30', '-i', '-',
                               '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20',
                               '-c:a', 'aac', '-movflags', '+faststart', mp4], stdin=subprocess.PIPE)
        for i in range(90):
            ff.stdin.write(cuadro(*capas_, i / 30).tobytes())
        ff.stdin.close(); ff.wait()
        print(f'{p["nombre"]}: {os.path.basename(png)} + {os.path.basename(mp4)}')
    print('Listo en', out)


def prueba():
    d = tempfile.mkdtemp(prefix='prueba_img_')
    os.makedirs(f'{d}/fotos')
    im = Image.new('RGB', (1200, 900), (214, 170, 110)); dr = ImageDraw.Draw(im)
    dr.ellipse([400, 250, 800, 650], fill=(250, 240, 225)); im = im.filter(ImageFilter.GaussianBlur(2)); im.save(f'{d}/fotos/foto.png')
    cfg = json.load(open(os.path.join(ASSETS, 'imagenes_ejemplo.json'), encoding='utf-8'))
    for p in cfg['piezas']:
        p['foto'] = 'fotos/foto.png'
    json.dump(cfg, open(f'{d}/imagenes.json', 'w', encoding='utf-8'), ensure_ascii=False)
    armar(f'{d}/imagenes.json')
    print('PRUEBA OK:', d)


if __name__ == '__main__':
    if len(sys.argv) >= 2 and sys.argv[1] == '--prueba':
        prueba()
    elif len(sys.argv) >= 2:
        armar(sys.argv[1])
    else:
        print(__doc__)
