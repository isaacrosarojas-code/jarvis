# Voces neurales de JARVIS: las voces de Microsoft Edge (edge-tts), muy fluidas, en español de cada país, con internet.
# Proceso persistente: una línea JSON por pedido {"id", "texto", "voz", "salida", "rate", "pitch", "tiempos", "corrido"} y responde
# {"id", "ok": true, "archivo": ..., "palabras": [["Hola", 0.1, 0.42], ...]} (con "tiempos", el segundo de cada palabra) o {"id", "ok": false, "error": ...}.
# Con "corrido", antes van los trozos del MP3 según llegan: {"id", "trozo": "<base64>"}. Hace varios a la vez. Con argumentos, un solo pedido:
#   python voz_neural.py "texto" salida.mp3 [voz] [rate] [pitch]
import asyncio, base64, json, sys, threading

# Si en este rato no llega el primer sonido, se pide otra vez sin soltar la primera, y suena la que llegue antes. El
# servicio a veces se queda callado: en una laptop, la misma frase tardó 1 s o 28.
PACIENCIA = 1.6
INTENTOS = 4
A_LA_VEZ = 4
SUELTAS = set()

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

async def trozos(edge_tts, texto, voz, rate, pitch, tiempos):
    con = dict(rate=rate or '+0%', pitch=pitch or '+0Hz')
    if tiempos:
        try:
            c = edge_tts.Communicate(texto, voz, boundary='WordBoundary', **con)
        except TypeError:  # las edge-tts de antes siempre dicen el tiempo de cada palabra
            c = edge_tts.Communicate(texto, voz, **con)
    else:
        c = edge_tts.Communicate(texto, voz, **con)
    async for x in c.stream():
        yield x

async def decir(edge_tts, texto, voz, salida=None, rate='+0%', pitch='+0Hz', palabras=None, soltar=None):
    """Dice `texto`; deja el MP3 en `salida` y entrega cada trozo a `soltar`. Con paciencia: el servicio a veces no manda
    audio («No audio was received») y al segundo intento sí. Desde el tercero va sin tono: hay voces que no lo aceptan, y es
    mejor que hable como es a que no hable."""
    texto = ' '.join(str(texto).split())[:3000]
    if not texto:
        raise ValueError('texto vacío')
    llega, tareas, antes = asyncio.Queue(), {}, {}
    gana, audio, falla = None, bytearray(), None

    async def corre(n):
        try:
            async for x in trozos(edge_tts, texto, voz, rate, '+0Hz' if n >= 2 else pitch, palabras is not None):
                await llega.put((n, x))
            await llega.put((n, None))
        except asyncio.CancelledError:
            raise
        except Exception as e:
            await llega.put((n, e))

    def otra():
        n = len(tareas)
        antes[n] = []
        tareas[n] = asyncio.ensure_future(corre(n))

    def toma(x):
        if x['type'] == 'audio':
            audio.extend(x['data'])
            if soltar:
                soltar(x['data'])
        elif x['type'] == 'WordBoundary' and palabras is not None:
            s = x['offset'] / 1e7
            palabras.append([x['text'], round(s, 3), round(s + x['duration'] / 1e7, 3)])

    vivas = 1
    otra()
    try:
        while True:
            puede = gana is None and len(tareas) < INTENTOS
            try:
                n, x = await asyncio.wait_for(llega.get(), PACIENCIA if puede else 30)
            except asyncio.TimeoutError:
                if not puede:
                    raise RuntimeError('el servicio de voz no contesta')
                otra()
                vivas += 1
                continue
            if gana is not None and n != gana:
                continue
            if x is None or isinstance(x, Exception):
                if gana is not None:
                    if x is None:
                        break
                    raise x
                vivas -= 1
                falla = x or RuntimeError('No audio was received')
                if es_de_version(falla) or (len(tareas) >= INTENTOS and not vivas):
                    raise falla
                if not vivas:
                    await asyncio.sleep(0.4)
                    otra()
                    vivas = 1
                continue
            if gana is None:
                antes[n].append(x)
                if x['type'] != 'audio':
                    continue
                gana = n
                for k, t in tareas.items():
                    if k != n:
                        t.cancel()
                for y in antes[n]:
                    toma(y)
                continue
            toma(x)
    finally:
        # Las que perdieron se cierran solas: esperar a que el servicio se despida costaba hasta 10 s.
        for t in tareas.values():
            t.cancel()
            SUELTAS.add(t)
            t.add_done_callback(SUELTAS.discard)
    if salida:
        with open(salida, 'wb') as f:
            f.write(audio)
    return salida

async def atender():
    """Varios pedidos a la vez: una frase lenta no hace esperar a las demás, ni a la voz de JARVIS."""
    estado = {'edge': cargar(), 'nueva': False}
    escribir = threading.Lock()

    def di(x):
        with escribir:
            sys.stdout.write(json.dumps(x) + '\n')
            sys.stdout.flush()

    di({'listo': True})
    turnos = asyncio.Semaphore(A_LA_VEZ)

    async def uno(linea):
        ident = None
        try:
            p = json.loads(linea)
            ident = p.get('id')
            async with turnos:
                salio = []

                def suelta(b):
                    salio.append(1)
                    di({'id': ident, 'trozo': base64.b64encode(b).decode('ascii')})

                async def va():
                    palabras = [] if p.get('tiempos') else None
                    a = await decir(estado['edge'], p.get('texto', ''), p.get('voz') or 'es-MX-JorgeNeural', p.get('salida'), p.get('rate'), p.get('pitch'), palabras, suelta if p.get('corrido') else None)
                    return {'id': ident, 'ok': True, 'archivo': a, **({'palabras': palabras} if palabras else {})}

                try:
                    r = await va()
                except Exception as e:
                    if salio or estado['nueva'] or not es_de_version(e):
                        raise
                    estado['nueva'] = True
                    await asyncio.to_thread(instalar, True)
                    import importlib
                    estado['edge'] = importlib.reload(estado['edge'])
                    r = await va()
                di(r)
        except Exception as e:  # un pedido malo (o sin internet) no tumba la voz
            di({'id': ident, 'ok': False, 'error': str(e)[:300]})

    bucle, lineas = asyncio.get_running_loop(), asyncio.Queue()

    def leer():
        for linea in sys.stdin:
            bucle.call_soon_threadsafe(lineas.put_nowait, linea)
        bucle.call_soon_threadsafe(lineas.put_nowait, None)

    threading.Thread(target=leer, daemon=True).start()
    vivos = set()
    while (linea := await lineas.get()) is not None:
        t = asyncio.ensure_future(uno(linea))
        vivos.add(t)
        t.add_done_callback(vivos.discard)
    await asyncio.gather(*vivos, return_exceptions=True)

def main():
    if len(sys.argv) >= 3:
        voz = sys.argv[3] if len(sys.argv) > 3 else 'es-MX-JorgeNeural'
        print(asyncio.run(decir(cargar(), sys.argv[1], voz, sys.argv[2], *(sys.argv[4:6]))))
        return
    asyncio.run(atender())

if __name__ == '__main__':
    main()
