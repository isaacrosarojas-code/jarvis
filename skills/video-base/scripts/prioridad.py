"""Prioridad baja para lo pesado de los videos: se importa al principio de los scripts que renderizan o transcriben."""
import os


def prioridad_baja() -> None:
    """Este proceso y lo que lance (ffmpeg, Whisper, el render) con prioridad baja: la computadora sigue respondiendo
    mientras se hace un video. En Windows los hijos la heredan."""
    try:
        if os.name == "nt":
            import ctypes
            ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x4000)  # BELOW_NORMAL
        else:
            os.nice(5)
    except (OSError, AttributeError, ValueError):
        pass


prioridad_baja()
