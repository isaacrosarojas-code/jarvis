#!/usr/bin/env python3
"""Arma la página de ventas en cada idioma desde UNA plantilla HTML y un JSON de textos por idioma.

Uso:
  python3 paginas_idiomas.py <carpeta_proyecto> es it pt     -> <carpeta>/<idioma>/index.html
  python3 paginas_idiomas.py --prueba                         -> arma la página de ejemplo en /tmp y la revisa

La carpeta del proyecto tiene:
  plantilla.html          (copia de assets/pagina_base/plantilla.html, adaptada a la referencia)
  datos.json              (lo que no cambia por idioma: colores, letras, imágenes, enlace de pago…)
  textos/<idioma>.json    (todos los textos de ese idioma)
  img/                    (imágenes WebP; se copian a cada idioma)

Marcas en la plantilla:
  {{clave}}               texto (se escapa)            {{{clave}}}  HTML tal cual (solo para código propio)
  {{#lista}}…{{/lista}}   repite el bloque por cada elemento; si la lista está vacía o no existe, el bloque no sale
                          dentro, {{.}} es el elemento (si es texto) o {{campo}} (si es un objeto)
  {{^clave}}…{{/clave}}   sale solo si la clave NO existe o está vacía
  {{?clave}}…{{/?clave}}  sale UNA vez si la clave existe y no está vacía (para envolver una sección que tiene una lista)
Las claves se buscan primero en textos/<idioma>.json y luego en datos.json.
Si falta una clave, el programa se detiene y dice cuál (nunca deja huecos en la página).
"""
import html, json, os, re, shutil, sys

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


TAG = re.compile(r"\{\{([#^])\s*([\w.]+)\s*\}\}(.*?)\{\{/\s*\2\s*\}\}", re.S)
SI = re.compile(r"\{\{\?\s*([\w.]+)\s*\}\}(.*?)\{\{/\?\s*\1\s*\}\}", re.S)
VAR3 = re.compile(r"\{\{\{\s*([\w.]+)\s*\}\}\}")
VAR2 = re.compile(r"\{\{\s*([\w.]+)\s*\}\}")


class Falta(Exception):
    pass


def buscar(ctxs, k):
    if k == '.':
        for c in ctxs:
            if not isinstance(c, dict):
                return c
        raise Falta('.')
    for c in ctxs:
        if isinstance(c, dict):
            cur, ok = c, True
            for parte in k.split('.'):
                if isinstance(cur, dict) and parte in cur:
                    cur = cur[parte]
                else:
                    ok = False
                    break
            if ok:
                return cur
    raise Falta(k)


def vacio(v):
    return v is None or v is False or v == '' or v == [] or v == {}


def render(t, ctxs, ruta=''):
    def bloque(m):
        tipo, k, dentro = m.group(1), m.group(2), m.group(3)
        try:
            v = buscar(ctxs, k)
        except Falta:
            v = None
        if tipo == '^':
            return render(dentro, ctxs) if vacio(v) else ''
        if vacio(v):
            return ''
        if isinstance(v, list):
            return ''.join(render(dentro, [x] + ctxs, f'{ruta}{k}[{i + 1}].') for i, x in enumerate(v))
        return render(dentro, ([v] if isinstance(v, dict) else []) + ctxs, ruta)
    def si(m):
        try:
            v = buscar(ctxs, m.group(1))
        except Falta:
            v = None
        return '' if vacio(v) else render(m.group(2), ctxs, ruta)
    t = SI.sub(si, t)
    t = TAG.sub(bloque, t)
    def var(m, escapar):
        try:
            v = buscar(ctxs, m.group(1))
        except Falta:
            raise Falta(ruta + m.group(1))
        return html.escape(str(v)) if escapar else str(v)
    t = VAR3.sub(lambda m: var(m, False), t)
    t = VAR2.sub(lambda m: var(m, True), t)
    return t


def leer_json(ruta):
    if not os.path.isfile(ruta):
        sys.exit(f'No encuentro {ruta}')
    try:
        return json.load(open(ruta, encoding='utf-8'))
    except json.JSONDecodeError as e:
        sys.exit(f'{ruta} tiene un error de escritura (línea {e.lineno}, columna {e.colno}): revisa comas y comillas.')


def armar(proy, idioma):
    if not os.path.isfile(os.path.join(proy, 'plantilla.html')):
        sys.exit(f'No encuentro {proy}/plantilla.html (copia assets/pagina_base a la carpeta del proyecto).')
    plantilla = open(os.path.join(proy, 'plantilla.html'), encoding='utf-8').read()
    datos = leer_json(os.path.join(proy, 'datos.json'))
    textos = leer_json(os.path.join(proy, 'textos', f'{idioma}.json'))
    ref = os.path.join(proy, 'textos', 'es.json')
    if idioma != 'es' and os.path.isfile(ref):
        base = leer_json(ref)
        faltan = [k for k in base if k not in textos and not k.startswith('_')]
        if faltan:
            print(f'AVISO {idioma}: le faltan {len(faltan)} claves que sí tiene es.json (esas secciones no saldrán): {", ".join(faltan[:8])}')
    try:
        salida = render(plantilla, [textos, datos])
    except Falta as e:
        sys.exit(f'FALTA "{e.args[0]}" en textos/{idioma}.json o datos.json (por ejemplo "incluye[2].texto" = el texto del 2.º elemento de "incluye"). Agrégalo y vuelve a correr.')
    quedan = re.findall(r'\{\{[^}]*\}\}', salida)
    if quedan:
        sys.exit(f'Quedaron marcas sin reemplazar en {idioma}: {quedan[:5]}')
    dest = os.path.join(proy, idioma)
    os.makedirs(dest, exist_ok=True)
    open(os.path.join(dest, 'index.html'), 'w', encoding='utf-8').write(salida)
    for extra in ('privacidad.html', 'terminos.html'):
        fx = os.path.join(proy, extra)
        if os.path.isfile(fx):
            try:
                hx = render(open(fx, encoding='utf-8').read(), [textos, datos])
            except Falta as e:
                sys.exit(f'FALTA "{e.args[0]}" para {extra} en textos/{idioma}.json o datos.json.')
            open(os.path.join(dest, extra), 'w', encoding='utf-8').write(hx)
    img = os.path.join(proy, 'img')
    if os.path.isdir(img):
        shutil.copytree(img, os.path.join(dest, 'img'), dirs_exist_ok=True)
    kb = os.path.getsize(os.path.join(dest, 'index.html')) / 1024
    print(f'{idioma}: {dest}/index.html ({kb:.0f} KB)' + ('  AVISO: pasa de 60 KB' if kb > 60 else ''))


def prueba():
    base = os.path.join(buscar_assets(), 'pagina_base')
    tmp = '/tmp/prueba_pagina'
    shutil.rmtree(tmp, ignore_errors=True)
    shutil.copytree(base, tmp)
    armar(tmp, 'es')
    h = open(f'{tmp}/es/index.html', encoding='utf-8').read()
    assert '{{' not in h and 'href="' in h
    print('PRUEBA OK:', f'{tmp}/es/index.html')


if __name__ == '__main__':
    if len(sys.argv) >= 2 and sys.argv[1] == '--prueba':
        prueba()
    elif len(sys.argv) >= 3:
        for lang in sys.argv[2:]:
            armar(sys.argv[1], lang)
    else:
        print(__doc__)
