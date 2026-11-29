# Voces neurales de JARVIS: las voces de Microsoft Edge (edge-tts), muy fluidas, en español de cada país, con internet.
# Proceso persistente: una línea JSON por pedido {"texto", "voz", "salida", "rate", "pitch"} y responde
# {"ok": true, "archivo": ...} o {"ok": false, "error": ...}. Con argumentos, un solo pedido:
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

async def decir(edge_tts, texto, voz, salida, rate='+0%', pitch='+0Hz'):
    texto = ' '.join(str(texto).split())[:3000]
    if not texto:
        raise ValueError('texto vacío')
    await edge_tts.Communicate(texto, voz, rate=rate or '+0%', pitch=pitch or '+0Hz').save(salida)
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
            try:
                archivo = asyncio.run(decir(edge_tts, *pedido))
            except Exception as e:
                if actualizada or not es_de_version(e):
                    raise
                actualizada = True
                instalar(actualizar=True)
                import importlib
                edge_tts = importlib.reload(edge_tts)
                archivo = asyncio.run(decir(edge_tts, *pedido))
            print(json.dumps({'ok': True, 'archivo': archivo}), flush=True)
        except Exception as e:  # un pedido malo (o sin internet) no tumba la voz
            print(json.dumps({'ok': False, 'error': str(e)[:300]}), flush=True)

if __name__ == '__main__':
    main()
