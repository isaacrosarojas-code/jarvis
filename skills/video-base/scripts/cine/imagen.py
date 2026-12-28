"""Nitidez (Real-ESRGAN general, BSD-3) y el cuadro de en medio (flujo óptico): 480×832 → 1080×1920, 24 cuadros por segundo."""

import comun

comun.preparar()
import cv2  # noqa: E402
import numpy as np  # noqa: E402

LIMPIA = 0.45  # cuánto del modelo que conserva el grano; el resto, del que lo quita
_red = None


def _modelo():
    """La red, o False si no hay torch o no se bajó: entonces se agranda sin ella."""
    global _red
    if _red is None:
        try:
            import torch
            import torch.nn as nn
            import torch.nn.functional as F
        except ImportError:
            _red = False
            return _red
        if not (comun.MODELOS / "subir.pth").is_file():
            _red = False
            return _red

        class _Red(nn.Module):
            def __init__(self, n=32, f=64):
                super().__init__()
                b = [nn.Conv2d(3, f, 3, 1, 1), nn.PReLU(f)]
                for _ in range(n):
                    b += [nn.Conv2d(f, f, 3, 1, 1), nn.PReLU(f)]
                self.body = nn.ModuleList([*b, nn.Conv2d(f, 48, 3, 1, 1)])

            def forward(self, x):
                y = x
                for c in self.body:
                    y = c(y)
                return F.pixel_shuffle(y, 4) + F.interpolate(x, scale_factor=4, mode="nearest")

        a, b = (torch.load(comun.MODELOS / f, map_location="cpu", weights_only=True)["params"] for f in ("subir.pth", "subir_limpio.pth"))
        m = _Red()
        m.load_state_dict({k: a[k] * LIMPIA + b[k] * (1 - LIMPIA) for k in a})
        d = comun.disp()
        _red = m.eval().to(d, torch.float16 if d == "cuda" else torch.float32)
    return _red


def subir(im: np.ndarray, W: int, H: int) -> np.ndarray:
    """Un cuadro BGR, a W×H con detalle nuevo; lo que sobra, recortado por igual."""
    m = _modelo()
    if not m:
        h, w = im.shape[:2]
        s = max(W / w, H / h)
        y = cv2.resize(im, (round(w * s), round(h * s)), interpolation=cv2.INTER_LANCZOS4 if s > 1 else cv2.INTER_AREA)
        y = cv2.addWeighted(y, 1.45, cv2.GaussianBlur(y, (0, 0), 1.6), -0.45, 0) if s > 1 else y
        a, b = (y.shape[0] - H) // 2, (y.shape[1] - W) // 2
        return y[a : a + H, b : b + W].copy()
    import torch
    import torch.nn.functional as F

    with torch.inference_mode():
        return _con_red(m, im, W, H, torch, F)


def _con_red(m, im, W, H, torch, F) -> np.ndarray:
    p = next(m.parameters())
    x = torch.from_numpy(im[:, :, ::-1].copy()).to(p.device).permute(2, 0, 1)[None].to(p.dtype) / 255
    y = m(x).float().clamp(0, 1)
    h, w = im.shape[:2]
    s = max(W / w, H / h)
    y = F.interpolate(y, size=(round(h * s), round(w * s)), mode="bilinear", antialias=True, align_corners=False)
    y = (y[0].permute(1, 2, 0) * 255).round().byte().cpu().numpy()[:, :, ::-1]
    a, b = (y.shape[0] - H) // 2, (y.shape[1] - W) // 2
    return y[a : a + H, b : b + W].copy()


_dis = None


def entre(a: np.ndarray, b: np.ndarray, t: float, flujo=None):
    """El cuadro que va entre `a` y `b` en `t` (0 a 1), y el flujo, para no medirlo otra vez con el mismo par."""
    global _dis
    if _dis is None:
        _dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_FAST)
    e, (h, w) = 4, a.shape[:2]
    if flujo is None:
        g = [cv2.cvtColor(cv2.resize(i, (w // e, h // e), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY) for i in (a, b)]
        flujo = [cv2.resize(_dis.calc(*q, None), (w, h)) * e for q in (g, g[::-1])]
    X, Y = np.meshgrid(np.arange(w, dtype="f4"), np.arange(h, dtype="f4"))
    A = cv2.remap(a, X - t * flujo[0][..., 0], Y - t * flujo[0][..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    B = cv2.remap(b, X - (1 - t) * flujo[1][..., 0], Y - (1 - t) * flujo[1][..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return cv2.addWeighted(A, 1 - t, B, t, 0), flujo
