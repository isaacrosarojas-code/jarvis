# Voces neurales de JARVIS: las voces de Microsoft Edge (edge-tts), muy fluidas, en español de cada país, con internet.
# Proceso persistente: una línea JSON por pedido {"texto", "voz", "salida", "rate", "pitch"} y responde
# {"ok": true, "archivo": ...} o {"ok": false, "error": ...}. Con argumentos, un solo pedido:
#   python voz_neural.py "texto" salida.mp3 [voz] [rate] [pitch]
import asyncio, json, sys

def cargar():
    try:
        import edge_tts  # noqa: F401
    except ImportError:
        import subprocess
        subprocess.run([sys.executable, '-m', 'pip', 'install', '--disable-pip-version-check', '-q', 'edge-tts'], check=True)
    import edge_tts
    return edge_tts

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
    for linea in sys.stdin:
        try:
            p = json.loads(linea)
            archivo = asyncio.run(decir(edge_tts, p.get('texto', ''), p.get('voz') or 'es-MX-JorgeNeural', p['salida'], p.get('rate'), p.get('pitch')))
            print(json.dumps({'ok': True, 'archivo': archivo}), flush=True)
        except Exception as e:  # un pedido malo (o sin internet) no tumba la voz
            print(json.dumps({'ok': False, 'error': str(e)[:300]}), flush=True)

if __name__ == '__main__':
    main()
