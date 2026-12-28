"""
Lo que el montaje de una serie (skills/serie-pelicula/scripts/montar.py) le pide al motor de la tarjeta. Agrandar y el
cuadro de en medio van también sin él; mover la boca, no (`cara.py` pide torch y sus modelos).
"""

from imagen import entre, subir  # noqa: F401


def boca(*a, **k):
    import cara

    return cara.boca(*a, **k)


def habla(*a, **k):
    import cara

    return cara.habla(*a, **k)


def puntos(im):
    try:
        import cara

        return cara.puntos(im)
    except (ImportError, OSError):  # sin el motor instalado
        return None
