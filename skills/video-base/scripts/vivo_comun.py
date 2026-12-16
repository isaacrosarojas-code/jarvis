"""
Lo que comparten los procesos que dejan un modelo cargado (voz_viva.py, vectores_vivo.py): uno solo a la vez en toda la
máquina y nunca huérfano. Cada uno ocupa varios GB (el de la voz, 5,5): dos a la vez, o uno olvidado cuando JARVIS ya se
cerró, dejaron a Windows sin memoria y cerró Chrome y otros programas (16 dic).
"""

import os
import sys
import tempfile
import threading
import time
from pathlib import Path


def un_solo(nombre: str):
    """
    Toma el candado `nombre` para este proceso. None si otro ya lo tiene: entonces este se va sin cargar nada. El
    archivo devuelto se guarda abierto mientras vive el proceso; el sistema suelta el candado al morir, aunque se caiga.
    """
    ruta = Path(tempfile.gettempdir()) / f"{nombre}.lock"
    f = open(ruta, "a+b")
    try:
        if sys.platform == "win32":
            import msvcrt

            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        f.close()
        return None
    return f


def ocupado(nombre: str) -> bool:
    """Si otro proceso tiene el candado `nombre` (está cargando o atendiendo)."""
    f = un_solo(nombre)
    if f is None:
        return True
    f.close()
    return False


def vivo(pid: int) -> bool:
    if pid <= 0:
        return False
    if sys.platform == "win32":
        import ctypes

        k = ctypes.windll.kernel32
        h = k.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
        if not h:
            return False
        codigo = ctypes.c_ulong()
        ok = k.GetExitCodeProcess(h, ctypes.byref(codigo))
        k.CloseHandle(h)
        return bool(ok) and codigo.value == 259  # STILL_ACTIVE
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def vigilar_jarvis(cada: float = 15) -> None:
    """
    Si JARVIS (el servidor que puso su pid en JARVIS_SERVIDOR_PID) se cierra, este proceso también, sin esperar: así no
    queda un modelo cargado que nadie va a usar.
    """
    try:
        pid = int(os.environ.get("JARVIS_SERVIDOR_PID") or 0)
    except ValueError:
        pid = 0
    if not pid:
        return

    def mirar():
        while True:
            time.sleep(cada)
            if not vivo(pid):
                os._exit(0)

    threading.Thread(target=mirar, daemon=True).start()
