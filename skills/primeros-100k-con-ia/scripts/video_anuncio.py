#!/usr/bin/env python3
"""Arma los videos de anuncio (9:16 y 4:5) desde las tomas de IA y un guion.json.

Uso:
  python3 video_anuncio.py palabras <guion.json>          tiempos de cada palabra de las tomas con voz (tomas/<clave>.json)
  python3 video_anuncio.py armar <guion.json> <V1|all>     arma el video: tomas + franja + subtítulos + tarjeta + botón
  python3 video_anuncio.py --prueba                       prueba completa con tomas inventadas (~1 min)

Qué sale (en <carpeta del guion>/salida/):
  <V>_9x16.mp4   1080x1920, 30 fps, audio a -14 LUFS, < 9,5 MB
  <V>_4x5.mp4    1080x1350 (para el feed de Instagram)
  <V>_hoja.png   hoja de cuadros cada 2 s para revisar

El formato del guion está en assets/guion_ejemplo.json. Requiere ffmpeg (con libass) y python3.
Para los tiempos por palabra usa faster-whisper (pip install faster-whisper); si no está, los estima.
"""
import json, os, re, shutil, subprocess, sys, tempfile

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
PRUEBA = False
FUENTES = os.path.join(ASSETS, 'fuentes')
W, H, FPS = 1080, 1920, 30


def run(cmd, quiet=True):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit('ERROR en ffmpeg:\n' + ' '.join(cmd[:8]) + ' …\n' + r.stderr[-1500:])
    return r


def dur(f):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        sys.exit(f'No pude leer la duración de {f} (¿existe y es un video?)')


def tiene_audio(f):
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', f], capture_output=True, text=True)
    return bool(r.stdout.strip())


def cargar(guion):
    if not os.path.isfile(guion):
        sys.exit(f'No encuentro el guion: {guion}')
    try:
        g = json.load(open(guion, encoding='utf-8'))
    except json.JSONDecodeError as e:
        sys.exit(f'El guion tiene un error de escritura (línea {e.lineno}, columna {e.colno}): revisa comas y comillas.')
    for clave in ('tomas', 'videos'):
        if clave not in g:
            sys.exit(f'Al guion le falta "{clave}" (mira assets/guion_ejemplo.json).')
    g['_dir'] = os.path.dirname(os.path.abspath(guion))
    for k, t in g['tomas'].items():
        if 'archivo' not in t:
            sys.exit(f'La toma {k} no tiene "archivo".')
        t['_ruta'] = os.path.join(g['_dir'], t['archivo'])
        if not os.path.isfile(t['_ruta']):
            sys.exit(f'Falta el archivo de la toma {k}: {t["_ruta"]}')
        if t.get('voz') and not t.get('frase'):
            print(f'AVISO: la toma {k} habla pero no tiene "frase": los subtítulos saldrán como los oiga whisper.')
    hay = ', '.join(g['tomas'])
    for v, items in g['videos'].items():
        for item in items:
            usadas = [item] if isinstance(item, str) else ([item.get('voz')] if item.get('voz') else []) + ([item['ver']] if isinstance(item.get('ver'), str) else list(item.get('ver') or []))
            for u in usadas:
                if u not in g['tomas']:
                    sys.exit(f'El video {v} usa la toma "{u}", que no está en "tomas" (hay: {hay}).')
            if isinstance(item, dict) and 'voz' not in item and 'ver' not in item:
                sys.exit(f'En el video {v} hay un elemento sin "voz" ni "ver": {item}')
    return g


# ---------- palabras ----------
def estimar_palabras(ruta, frase):
    """Sin whisper: busca dónde hay voz (silencedetect) y reparte las palabras según su largo."""
    d = dur(ruta)
    r = subprocess.run(['ffmpeg', '-i', ruta, '-af', 'silencedetect=n=-35dB:d=0.25', '-f', 'null', '-'], capture_output=True, text=True)
    ini = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', r.stderr)]
    fin = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', r.stderr)]
    a = ini[0] if ini and (not fin or fin[0] < 0.05) else 0.1
    b = fin[-1] if fin and fin[-1] > a + 0.5 else d - 0.1
    ws = frase.split()
    pesos = [len(w) + 2 for w in ws]
    total, t, out = sum(pesos), a, []
    for w, p in zip(ws, pesos):
        e = t + (b - a) * p / total
        out.append(dict(w=w, s=round(t, 2), e=round(e, 2)))
        t = e
    return out


def limpia(w):
    return re.sub(r'[^\w]', '', w.lower())


def alinear(ws, ref):
    """Siempre las palabras del guion (bien escritas) con los tiempos de whisper."""
    import difflib
    a, b = [limpia(x['w']) for x in ws], [limpia(x) for x in ref]
    out = [None] * len(ref)
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op == 'equal' or (op == 'replace' and i2 - i1 == j2 - j1):
            for k in range(j2 - j1):
                out[j1 + k] = dict(w=ref[j1 + k], s=ws[i1 + k]['s'], e=ws[i1 + k]['e'])
        elif j2 > j1:
            s0 = ws[i1]['s'] if i1 < len(ws) else (ws[-1]['e'] if ws else 0.0)
            e0 = ws[i2 - 1]['e'] if i2 > i1 else s0 + 0.3 * (j2 - j1)
            paso = max(0.05, (e0 - s0) / (j2 - j1))
            for k in range(j2 - j1):
                out[j1 + k] = dict(w=ref[j1 + k], s=round(s0 + k * paso, 2), e=round(s0 + (k + 1) * paso, 2))
    return out


def palabras(guion):
    g = cargar(guion)
    idioma = g.get('idioma', 'es')
    try:
        from faster_whisper import WhisperModel
        import numpy as np
        modelo = WhisperModel(g.get('whisper', 'tiny'), device='cpu', compute_type='int8')
    except Exception as e:
        print('faster-whisper no disponible (' + str(e)[:80] + '): estimo los tiempos.')
        modelo = None
    for k, t in g['tomas'].items():
        if not t.get('voz'):
            continue
        frase = t.get('frase', '').strip()
        destino = os.path.splitext(t['_ruta'])[0] + '.json'
        ws = []
        if modelo is not None and tiene_audio(t['_ruta']):
            raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', t['_ruta'], '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True).stdout
            a = np.frombuffer(raw, np.float32)
            segs, _ = modelo.transcribe(a, language=idioma, word_timestamps=True, initial_prompt=frase or None)
            ws = [dict(w=x.word.strip(), s=round(x.start, 2), e=round(x.end, 2)) for s in segs for x in s.words if x.word.strip()]
        ref = frase.split()
        if ref:
            if not ws or abs(len(ws) - len(ref)) > max(2, len(ref) // 4):
                print(f'  {k}: whisper oyó {len(ws)} palabras y el guion tiene {len(ref)}: estimo los tiempos con el guion (revisa que la toma diga la frase completa)')
                ws = estimar_palabras(t['_ruta'], frase)
            else:
                if len(ws) != len(ref):
                    print(f'  {k}: whisper oyó {len(ws)} palabras y el guion tiene {len(ref)}: uso las palabras del guion con los tiempos más cercanos (revisa la hoja)')
                ws = alinear(ws, ref)
        json.dump(ws, open(destino, 'w', encoding='utf-8'), ensure_ascii=False)
        print(f'{k}: {len(ws)} palabras -> {os.path.basename(destino)}')


# ---------- armar ----------
def norm_video(src, ss, d, out, con_audio=True):
    # si la toma es más corta que lo pedido, se congela el último cuadro (tpad) para no cortar la voz
    vf = f'scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1,fps={FPS},tpad=stop_mode=clone:stop_duration={d:.3f},trim=duration={d:.3f},format=yuv420p'
    disponible = dur(src) - ss
    if disponible < d - 0.1:
        print(f'  AVISO: {os.path.basename(src)} tiene {max(0, disponible):.1f} s desde el segundo {ss:.1f} y se necesitan {d:.1f} s: se congela el último cuadro (mejor usa una toma más larga o "inicio" más chico).')
    cmd = ['ffmpeg', '-v', 'error', '-y', '-ss', f'{ss:.3f}', '-t', f'{d:.3f}', '-i', src]
    if con_audio and tiene_audio(src):
        cmd += ['-vf', vf, '-af', 'aresample=48000,aformat=channel_layouts=stereo', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '160k', out]
    else:
        cmd += ['-f', 'lavfi', '-t', f'{d:.3f}', '-i', 'anullsrc=r=48000:cl=stereo', '-map', '0:v', '-map', '1:a', '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '160k', '-shortest', out]
    run(cmd)


def palabras_de(t):
    f = os.path.splitext(t['_ruta'])[0] + '.json'
    if os.path.isfile(f):
        return json.load(open(f, encoding='utf-8'))
    if t.get('frase'):
        return estimar_palabras(t['_ruta'], t['frase'])
    return []


def armar_fondo(g, v, tmp):
    piezas, linea, t0 = [], [], 0.0
    for n, item in enumerate(g['videos'][v]):
        if isinstance(item, str):
            item = {'voz': item}
        if 'voz' in item:
            t = g['tomas'][item['voz']]
            ws = palabras_de(t)
            d_total = dur(t['_ruta'])
            if 'recorte' in t:
                a, b = t['recorte']
            elif ws:
                a, b = max(0.0, ws[0]['s'] - 0.12), min(d_total, ws[-1]['e'] + 0.25)
            else:
                a, b = 0.0, d_total
            seg = b - a
            audio = os.path.join(tmp, f'{n}_voz.mp4')
            norm_video(t['_ruta'], a, seg, audio)
            ver = item.get('ver')
            if ver:
                ver = [ver] if isinstance(ver, str) else ver
                k = max(1, min(len(ver), int(seg // 1.2)))
                parte = seg / k
                partes = []
                for i in range(k):
                    tv = g['tomas'][ver[i]]
                    p = os.path.join(tmp, f'{n}_ver{i}.mp4')
                    norm_video(tv['_ruta'], tv.get('inicio', 0.0), parte, p, con_audio=False)
                    partes.append(p)
                lista = os.path.join(tmp, f'{n}_lista.txt')
                open(lista, 'w').write(''.join(f"file '{cq(p)}'\n" for p in partes))
                solo_v = os.path.join(tmp, f'{n}_v.mp4')
                run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', solo_v])
                pieza = os.path.join(tmp, f'{n}.mp4')
                run(['ffmpeg', '-v', 'error', '-y', '-i', solo_v, '-i', audio, '-map', '0:v', '-map', '1:a', '-c', 'copy', '-t', f'{seg:.3f}', pieza])
            else:
                pieza = audio
            for w in ws:
                if w['e'] > a and w['s'] < b:
                    linea.append(dict(w=w['w'], s=round(t0 + max(0, w['s'] - a), 2), e=round(t0 + min(seg, w['e'] - a), 2)))
        else:
            tv = g['tomas'][item['ver']]
            seg = float(item.get('dur', 2.5))
            pieza = os.path.join(tmp, f'{n}.mp4')
            norm_video(tv['_ruta'], tv.get('inicio', 0.0), seg, pieza, con_audio=False)
        dp = dur(pieza)
        if abs(dp - seg) > 0.15:
            print(f'  AVISO: el tramo {n + 1} de {v} dura {dp:.2f} s y debía durar {seg:.2f} s.')
        piezas.append(pieza)
        t0 += dp
    lista = os.path.join(tmp, 'todo.txt')
    open(lista, 'w').write(''.join(f"file '{cq(p)}'\n" for p in piezas))
    fondo = os.path.join(tmp, 'fondo.mp4')
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lista, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '160k', fondo])
    return fondo, linea, dur(fondo)


def cq(p):
    return p.replace("'", "'\\''")


def fq(p):
    """Escapa una ruta para usarla dentro de un filtro de ffmpeg."""
    return p.replace('\\', '/').replace(':', '\\:').replace("'", "\\'").replace(',', '\\,')


def color_ass(hexa, alfa=0):
    h = hexa.lstrip('#')
    return f'&H{alfa:02X}{h[4:6]}{h[2:4]}{h[0:2]}'.upper()


def ts(t):
    t = max(0.0, t)
    return f'{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}'


def esc(s):
    return s.replace('\\', '').replace('{', '(').replace('}', ')').replace('\n', '\\N')


def partir(t, maximo):
    """Parte en 2 líneas un texto largo (botón, tarjeta) por el espacio más cercano a la mitad."""
    if len(t) <= maximo or ' ' not in t:
        return t
    mitad = len(t) // 2
    i = min((k for k, ch in enumerate(t) if ch == ' '), key=lambda k: abs(k - mitad))
    return t[:i] + '\\N' + t[i + 1:]


def grupos(linea, maximo=3):
    out, actual = [], []
    for w in linea:
        actual.append(w)
        fin = re.search(r'[.,;:!?…]$', w['w'])
        if len(actual) >= maximo or fin or len(' '.join(x['w'] for x in actual)) > 18:
            out.append(actual); actual = []
    if actual:
        out.append(actual)
    return out


def ass_capas(g, linea, total, archivo):
    c = g.get('colores', {})
    texto, activa = c.get('texto', '#FFFAF2'), c.get('activa', '#FFD23F')
    franja_fondo, boton_fondo, boton_texto = c.get('franja_fondo', '#1F2A24'), c.get('boton_fondo', '#B8432F'), c.get('boton_texto', '#FFFFFF')
    fuente = g.get('fuente', 'Montserrat Black')
    cab = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Sub,{fuente},84,{color_ass(texto)},{color_ass(texto)},{color_ass('#000000')},{color_ass('#000000', 0x60)},0,0,0,0,100,100,0,0,1,7,3,2,130,202,{H - 1240},1
Style: Franja,Montserrat ExtraBold,46,{color_ass(texto)},{color_ass(texto)},{color_ass(franja_fondo)},{color_ass(franja_fondo)},0,0,0,0,100,100,0,0,3,18,0,8,130,202,310,1
Style: Tarjeta,Montserrat ExtraBold,48,{color_ass(texto)},{color_ass(texto)},{color_ass(franja_fondo, 0x20)},{color_ass(franja_fondo, 0x20)},0,0,0,0,100,100,0,0,3,26,0,5,150,222,0,1
Style: Boton,Montserrat Black,60,{color_ass(boton_texto)},{color_ass(boton_texto)},{color_ass(boton_fondo)},{color_ass(boton_fondo)},0,0,0,0,100,100,0,0,3,30,0,5,150,222,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    fr = g.get('franja')
    if fr:
        lineas = fr if isinstance(fr, list) else [fr]
        if len(lineas[0]) > 34 or (len(lineas) > 1 and len(lineas[1]) > 48):
            print('  AVISO: la franja es larga; se partirá en más líneas. Mejor: línea 1 ≤ 34 letras y línea 2 ≤ 48.')
        txt = esc(lineas[0].upper()) + (('\\N{\\fs34}' + esc(lineas[1])) if len(lineas) > 1 else '')
        ev.append(f'Dialogue: 1,{ts(0)},{ts(total)},Franja,,0,0,0,,{txt}')
    fin_subs = total - (float(g.get('boton_segundos', 2.5)) if g.get('boton_final') else 0)
    for gr in grupos(linea, int(g.get('palabras_por_grupo', 3))):
        for i, w in enumerate(gr):
            a = w['s']
            b = gr[i + 1]['s'] if i + 1 < len(gr) else w['e'] + 0.08
            if a >= fin_subs:
                continue
            b = min(b, fin_subs)
            partes = []
            for j, x in enumerate(gr):
                p = esc(x['w'].upper())
                partes.append('{\\c' + color_ass(activa) + '&\\fscx108\\fscy108}' + p + '{\\c' + color_ass(texto) + '&\\fscx100\\fscy100}' if j == i else p)
            ev.append(f'Dialogue: 2,{ts(a)},{ts(b)},Sub,,0,0,0,,' + ' '.join(partes))
    tj = g.get('tarjeta')
    if tj:
        for ini in tj.get('en', [total * 0.45]):
            ini = ini if ini >= 0 else total + ini
            fin = min(fin_subs - 0.2, ini + float(tj.get('segundos', 2.6)))
            if fin - ini < 1.2:
                continue  # no cabe antes del botón final: se omite
            txt = '{\\pos(504,1000)\\fad(200,150)}' + partir(esc(tj['titulo']), 26) + ('\\N{\\fs34\\c' + color_ass(activa) + '&}' + esc(tj['texto']) if tj.get('texto') else '')
            ev.append(f'Dialogue: 3,{ts(ini)},{ts(fin)},Tarjeta,,0,0,0,,{txt}')
    if g.get('boton_final'):
        a = max(0, total - float(g.get('boton_segundos', 2.5)))
        ev.append(f'Dialogue: 4,{ts(a)},{ts(total)},Boton,,0,0,0,,' + '{\\pos(504,1050)\\fad(150,0)\\t(0,250,\\fscx106\\fscy106)\\t(250,450,\\fscx100\\fscy100)}' + partir(esc(g['boton_final']), 20))
    open(archivo, 'w', encoding='utf-8').write(cab + '\n'.join(ev) + '\n')


def comprimir(src, out, limite_mb=9.5):
    d = dur(src)
    run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-maxrate', '4M', '-bufsize', '8M', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out])
    if os.path.getsize(out) > limite_mb * 1024 * 1024:
        kbps = int((limite_mb * 0.92 * 8192) / d) - 128
        run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-c:v', 'libx264', '-preset', 'medium', '-b:v', f'{kbps}k', '-maxrate', f'{kbps}k', '-bufsize', f'{2 * kbps}k', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out])


def armar(guion, cual):
    g = cargar(guion)
    salida = os.path.join(g['_dir'], 'salida')
    os.makedirs(salida, exist_ok=True)
    videos = list(g['videos']) if cual == 'all' else [cual]
    for v in videos:
        if v not in g['videos']:
            sys.exit(f'No existe el video {v} en el guion (hay: {", ".join(g["videos"])})')
        with tempfile.TemporaryDirectory() as tmp:
            fondo, linea, total = armar_fondo(g, v, tmp)
            ass = os.path.join(tmp, 'capas.ass')
            ass_capas(g, linea, total, ass)
            ins = ['-i', fondo]
            musica = g.get('musica')
            if musica:
                musica = os.path.join(g['_dir'], musica)
                if not os.path.isfile(musica):
                    sys.exit(f'No encuentro la música: {musica} (quita "musica" del guion o pon el archivo).')
                ins += ['-stream_loop', '-1', '-i', musica]
            fc = f"[0:v]ass='{fq(ass)}':fontsdir='{fq(FUENTES)}'[v]"
            vol = 10 ** (float(g.get('musica_db', -21)) / 20)
            if musica:
                fc += f";[1:a]aresample=48000,volume={vol:.3f}[m];[0:a][m]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]"
            else:
                fc += ";[0:a]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]"
            alto = os.path.join(tmp, 'alta.mp4')
            run(['ffmpeg', '-v', 'error', '-y'] + ins + ['-filter_complex', fc, '-map', '[v]', '-map', '[a]', '-t', f'{total:.3f}', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-c:a', 'aac', '-b:a', '160k', alto])
            v916 = os.path.join(salida, f'{v}_9x16.mp4')
            comprimir(alto, v916)
            v45a = os.path.join(tmp, '45.mp4')
            run(['ffmpeg', '-v', 'error', '-y', '-i', alto, '-vf', 'crop=1080:1350:0:285', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-c:a', 'copy', v45a])
            v45 = os.path.join(salida, f'{v}_4x5.mp4')
            comprimir(v45a, v45)
            hoja = os.path.join(salida, f'{v}_hoja.png')
            n = max(1, int(total // 2))
            run(['ffmpeg', '-v', 'error', '-y', '-i', v916, '-vf', f'fps=1/2,scale=216:384,tile={min(n, 8)}x{(n + 7) // 8}', '-frames:v', '1', hoja])
            json.dump(linea, open(os.path.join(salida, f'{v}_palabras.json'), 'w', encoding='utf-8'), ensure_ascii=False)
            print(f'{v}: {total:.1f} s · 9:16 {os.path.getsize(v916) / 1e6:.1f} MB · 4:5 {os.path.getsize(v45) / 1e6:.1f} MB · hoja {os.path.basename(hoja)}')
            if not PRUEBA and (total < 15 or total > 60):
                print(f'  AVISO: dura {total:.1f} s (lo recomendado para anuncio es 30–40 s)')


def prueba():
    global PRUEBA
    PRUEBA = True
    d = tempfile.mkdtemp(prefix='prueba_video_')
    os.makedirs(f'{d}/tomas')
    frases = {'H1': 'Esto es una prueba del gancho del video.', 'S1': 'Aquí va la lista de lo que trae el pack.', 'CTA': 'Toca el botón de abajo para verlo.'}
    for k, fr in frases.items():
        run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=30:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=4', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f'{d}/tomas/{k}.mp4'])
    for k in ('M1', 'M2'):
        run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'mandelbrot=size=720x1280:rate=30', '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', f'{d}/tomas/{k}.mp4'])
    g = json.load(open(os.path.join(ASSETS, 'guion_ejemplo.json'), encoding='utf-8'))
    g['tomas'] = {k: {'archivo': f'tomas/{k}.mp4', 'voz': True, 'frase': fr} for k, fr in frases.items()}
    g['tomas'].update({'M1': {'archivo': 'tomas/M1.mp4'}, 'M2': {'archivo': 'tomas/M2.mp4'}})
    g['videos'] = {'V1': ['H1', {'voz': 'S1', 'ver': ['M1', 'M2']}, {'ver': 'M1', 'dur': 1.5}, 'CTA']}
    g.pop('musica', None)
    json.dump(g, open(f'{d}/guion.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    for k in frases:  # sin whisper en la prueba: tiempos estimados
        t = g['tomas'][k]; t['_ruta'] = f'{d}/tomas/{k}.mp4'
        json.dump(estimar_palabras(t['_ruta'], t['frase']), open(f'{d}/tomas/{k}.json', 'w', encoding='utf-8'), ensure_ascii=False)
    armar(f'{d}/guion.json', 'V1')
    for f in ('V1_9x16.mp4', 'V1_4x5.mp4', 'V1_hoja.png'):
        assert os.path.isfile(f'{d}/salida/{f}'), f
    print('PRUEBA OK:', f'{d}/salida')


if __name__ == '__main__':
    if len(sys.argv) >= 2 and sys.argv[1] == '--prueba':
        prueba()
    elif len(sys.argv) >= 3 and sys.argv[1] == 'palabras':
        palabras(sys.argv[2])
    elif len(sys.argv) >= 4 and sys.argv[1] == 'armar':
        armar(sys.argv[2], sys.argv[3])
    else:
        print(__doc__)
