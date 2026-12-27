# Voces neurales de JARVIS: las voces de Microsoft Edge (edge-tts), muy fluidas, en español de cada país, con internet.
# Proceso persistente: una línea JSON por pedido {"texto", "voz", "salida", "rate", "pitch", "tiempos"} y responde
# {"ok": true, "archivo": ..., "palabras": [["Hola", 0.1, 0.42], ...]} (con "tiempos", el segundo de cada palabra) o {"ok": false, "error": ...}. Con argumentos, un solo pedido:
#   python voz_neural.py "texto" salida.mp3 [voz] [rate] [pitch]
import asyncio, json, sys

def instalar(actualizar=False):
    import subprocess
    subprocess.run([sys.executable, '-m', 'pip', 'install', '--disable-pip-version-check', '-q', *(['-U'] if actualizar else []), 'edge-tts'], check=True)

def cargar():
    try:
        import edge_tts  # noqa: F401
    except ImportError:
        instalar()
    import edge_tts
    return edge_tts

def es_de_version(e):
    # Microsoft cambia de vez en cuando la llave del servicio: entonces sale 403 y una edge-tts nueva lo arregla.
    t = str(e)
    return '403' in t or 'Invalid response status' in t or 'WSServerHandshakeError' in type(e).__name__

async def decir(edge_tts, texto, voz, salida, rate='+0%', pitch='+0Hz', palabras=None):
    """Con paciencia: el servicio a veces no manda audio («No audio was received») y al segundo intento sí. Al tercero va sin
    tono: hay voces que no lo aceptan, y es mejor que hable como es a que no hable."""
    for intento in range(4):
        try:
            if palabras is not None:
                palabras.clear()
            return await una_vez(edge_tts, texto, voz, salida, rate, '+0Hz' if intento >= 2 else pitch, palabras)
        except Exception as e:
            if intento == 3 or 'No audio' not in str(e):
                raise
            await asyncio.sleep(0.6 * (intento + 1))

async def una_vez(edge_tts, texto, voz, salida, rate, pitch, palabras):
    texto = ' '.join(str(texto).split())[:3000]
    if not texto:
        raise ValueError('texto vacío')
    con = dict(rate=rate or '+0%', pitch=pitch or '+0Hz')
    if palabras is None:
        await edge_tts.Communicate(texto, voz, **con).save(salida)
        return salida
    try:
        c = edge_tts.Communicate(texto, voz, boundary='WordBoundary', **con)
    except TypeError:  # las edge-tts de antes siempre dicen el tiempo de cada palabra
        c = edge_tts.Communicate(texto, voz, **con)
    with open(salida, 'wb') as f:
        async for x in c.stream():
            if x['type'] == 'audio':
                f.write(x['data'])
            elif x['type'] == 'WordBoundary':
                s = x['offset'] / 1e7
                palabras.append([x['text'], round(s, 3), round(s + x['duration'] / 1e7, 3)])
    return salida

def main():
    edge_tts = cargar()
    if len(sys.argv) >= 3:
        voz = sys.argv[3] if len(sys.argv) > 3 else 'es-MX-JorgeNeural'
        print(asyncio.run(decir(edge_tts, sys.argv[1], voz, sys.argv[2], *(sys.argv[4:6]))))
        return
    print(json.dumps({'listo': True}), flush=True)
    actualizada = False
    for linea in sys.stdin:
        try:
            p = json.loads(linea)
            pedido = (p.get('texto', ''), p.get('voz') or 'es-MX-JorgeNeural', p['salida'], p.get('rate'), p.get('pitch'))
            palabras = [] if p.get('tiempos') else None
            try:
                archivo = asyncio.run(decir(edge_tts, *pedido, palabras))
            except Exception as e:
                if actualizada or not es_de_version(e):
                    raise
                actualizada = True
                instalar(actualizar=True)
                import importlib
                edge_tts = importlib.reload(edge_tts)
                palabras = [] if p.get('tiempos') else None
                archivo = asyncio.run(decir(edge_tts, *pedido, palabras))
            print(json.dumps({'ok': True, 'archivo': archivo, **({'palabras': palabras} if palabras else {})}), flush=True)
        except Exception as e:  # un pedido malo (o sin internet) no tumba la voz
            print(json.dumps({'ok': False, 'error': str(e)[:300]}), flush=True)

if __name__ == '__main__':
    main()
