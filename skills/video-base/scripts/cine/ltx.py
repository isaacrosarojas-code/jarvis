"""
Da movimiento a una imagen con LTX-Video 2B destilado (Lightricks, licencia abierta: gratis para empresas de menos de 10
millones de dólares al año). Cabe en 6 GB porque nunca están dos modelos a la vez en la tarjeta: primero el texto (T5, capa
por capa), luego las imágenes, el movimiento de todos los clips y, al final, se dibujan.
"""

import json
import time
from pathlib import Path

import comun

comun.preparar()
import cv2  # noqa: E402
import numpy as np  # noqa: E402
import torch  # noqa: E402
from safetensors import safe_open  # noqa: E402

PASOS = [1.0, 0.9875, 0.975, 0.9094, 0.725, 0.0]
FPS = 24
LARGO_TEXTO = 200
BF = torch.bfloat16
VAE = json.loads((Path(__file__).parent / "ltx_vae.json").read_text())
torch.set_grad_enabled(False)


def _limpia():
    import gc

    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()


def _tope() -> float:
    """
    GB libres en la tarjeta. Y que torch no pase de ahí: en Windows el controlador, en vez de decir que no hay memoria,
    sigue en la RAM, y un clip de un minuto tarda una hora.
    """
    if not torch.cuda.is_available():
        return 1e9
    _limpia()
    libre, total = torch.cuda.mem_get_info()
    suyo = torch.cuda.memory_reserved()
    torch.cuda.set_per_process_memory_fraction(min(1.0, max(0.1, (libre + suyo - 150 * 2**20) / total)))
    return (libre + suyo) / 2**30


def _por_turnos(m, d) -> None:
    """Los 28 bloques esperan en la RAM y cada uno sube a la tarjeta cuando le toca: con 2 GB libres alcanza, y casi no se nota."""
    for n, h in m.named_children():
        if n != "transformer_blocks":
            h.to(d)
    for p in [*m._parameters.values(), *m._buffers.values()]:
        if p is not None:
            p.data = p.data.to(d)
    for b in m.transformer_blocks:
        casa = [(p, p.data.pin_memory()) for p in b.parameters()]
        for p, c in casa:
            p.data = c
        b.register_forward_pre_hook(lambda _m, _a, casa=casa: [setattr(p, "data", c.to(d, non_blocking=True)) for p, c in casa] and None)
        b.register_forward_hook(lambda _m, _a, _s, casa=casa: [setattr(p, "data", c) for p, c in casa] and None)


def _cerca(n: int, cubos=32, lejos=128) -> torch.Tensor:
    """A qué cubo de distancia cae cada par de palabras, como en T5."""
    p = torch.arange(n)
    d = p[None] - p[:, None]
    m, r = cubos // 2, (d > 0).long() * (cubos // 2)
    d = d.abs()
    e = m // 2
    g = (e + (torch.log(d.clamp(min=1).float() / e) / np.log(lejos / e) * (m - e)).long()).clamp(max=m - 1)
    return r + torch.where(d < e, d, g)


def textos(pedidos: list[str], d: str) -> list:
    """T5-XXL (el codificador), escrito aquí y en la tarjeta capa por capa: entero pesa más que ella."""
    from tokenizers import Tokenizer

    tk = Tokenizer.from_file(str(comun.MODELOS / "tokenizer.json"))
    tk.no_truncation(), tk.no_padding()
    ids = [tk.encode(p).ids for p in pedidos]
    ids = [(i[: LARGO_TEXTO - 1] + [1]) if len(i) > LARGO_TEXTO else i for i in ids]
    marca = torch.tensor([[1] * len(i) + [0] * (LARGO_TEXTO - len(i)) for i in ids])
    ids = torch.tensor([i + [0] * (LARGO_TEXTO - len(i)) for i in ids])
    f = safe_open(str(comun.MODELOS / "t5.safetensors"), "pt")
    h = torch.nn.functional.embedding(ids, f.get_tensor("shared.weight").to(BF)).to(d)
    tapa = ((1.0 - marca[:, None, None, :].float()) * -1e9).to(d)
    norma = lambda x, w: (x.float() * torch.rsqrt(x.float().pow(2).mean(-1, keepdim=True) + 1e-6)).to(BF) * w  # noqa: E731
    B, N, C = h.shape
    for i in range(24):
        w = lambda k: f.get_tensor(f"encoder.block.{i}.layer.{k}.weight").to(d, BF)  # noqa: B023, E731
        if i == 0:
            junto = w("0.SelfAttention.relative_attention_bias")[_cerca(N).to(d)].permute(2, 0, 1)[None].float()
        x = norma(h, w("0.layer_norm"))
        q, k, v = (torch.nn.functional.linear(x, w(f"0.SelfAttention.{c}")).view(B, N, 64, 64).transpose(1, 2) for c in "qkv")
        a = torch.softmax((q.float() @ k.float().transpose(2, 3)) + junto + tapa, -1).to(BF)
        h = h + torch.nn.functional.linear((a @ v).transpose(1, 2).reshape(B, N, C), w("0.SelfAttention.o"))
        x = norma(h, w("1.layer_norm"))
        x = torch.nn.functional.gelu(torch.nn.functional.linear(x, w("1.DenseReluDense.wi_0")), approximate="tanh") * torch.nn.functional.linear(x, w("1.DenseReluDense.wi_1"))
        h = h + torch.nn.functional.linear(x, w("1.DenseReluDense.wo"))
    h = norma(h, f.get_tensor("encoder.final_layer_norm.weight").to(d, BF)).cpu()
    _limpia()
    return [(h[i], marca[i]) for i in range(len(pedidos))]


def _pesos(prefijo: str) -> dict:
    f = safe_open(str(comun.MODELOS / "ltx.safetensors"), "pt")
    return {k: f.get_tensor(k).to(BF) for k in f.keys() if k.startswith(prefijo)}


def _vae(d):
    from diffusers import AutoencoderKLLTXVideo
    from diffusers.loaders import single_file_utils as sfu

    with torch.device("meta"):
        v = AutoencoderKLLTXVideo.from_config(VAE)
    v.load_state_dict(sfu.convert_ltx_vae_checkpoint_to_diffusers(_pesos("vae.")), assign=True, strict=False)
    v = v.eval().to(d)
    v.m, v.s = (q.view(1, -1, 1, 1, 1).float().to(d) for q in (v.latents_mean, v.latents_std))
    return v


def _mueve(d):
    from diffusers import LTXVideoTransformer3DModel
    from diffusers.loaders import single_file_utils as sfu

    with torch.device("meta"):
        m = LTXVideoTransformer3DModel(in_channels=128, out_channels=128, patch_size=1, patch_size_t=1, num_attention_heads=32, attention_head_dim=64, cross_attention_dim=2048, num_layers=28, activation_fn="gelu-approximate", qk_norm="rms_norm_across_heads", norm_elementwise_affine=False, norm_eps=1e-6, caption_channels=4096, attention_bias=True, attention_out_bias=True)
    m.load_state_dict(sfu.convert_ltx_transformer_checkpoint_to_diffusers(_pesos("model.diffusion_model.")), assign=True, strict=False)
    m = m.eval()
    if d == "cpu" or _tope() > 5.1:
        return m.to(d)
    _por_turnos(m, d)
    return m


def _lee(f, w, h, jpg) -> torch.Tensor:
    im = cv2.imdecode(np.fromfile(str(f), np.uint8), 1)
    if im is None:
        raise SystemExit(f"No pude abrir la imagen {f}.")
    H, W = im.shape[:2]
    s = max(w / W, h / H)
    im = cv2.resize(im, (round(W * s), round(H * s)), interpolation=cv2.INTER_AREA)
    y, x = (im.shape[0] - h) // 2, (im.shape[1] - w) // 2
    # un poco de compresión: sin ella el modelo cree que es una foto y la deja quieta
    im = cv2.imdecode(cv2.imencode(".jpg", im[y : y + h, x : x + w], [1, jpg])[1], 1)
    return torch.from_numpy(im[:, :, ::-1].copy()).permute(2, 0, 1).float() / 127.5 - 1


def clips(lista: list[dict], aviso=print, d: str | None = None):
    """
    `lista`: {imagen, pedido, cuadros (8n+1), ancho, alto (de 32 en 32), semilla, vuelve}. Va dando (i, cuadros RGB uint8).
    `vuelve`: el clip acaba en la misma imagen con que empieza; la cara vuelve a ser la suya y se puede repetir sin salto.
    """
    d = d or comun.disp()
    t0 = time.time()
    dice = textos([c["pedido"] for c in lista], d)
    aviso(f"pedidos leídos en {time.time() - t0:.0f} s")
    v = _vae(d)
    ini = []
    for c in lista:
        x = _lee(c["imagen"], c["ancho"], c["alto"], 64 if c.get("vuelve") else 44)[None, :, None].to(d, BF)
        ini.append(((v.encode(x.repeat(1, 1, 9 if c.get("vuelve") else 1, 1, 1)).latent_dist.mode().float() - v.m) / v.s).cpu())
    del v
    _limpia()
    m = _mueve(d)
    lat = []
    for i, c in enumerate(lista):
        t = time.time()
        lat.append(_uno(m, c, ini[i], dice[i], d).cpu())
        aviso(f"movimiento {i + 1}/{len(lista)} en {time.time() - t:.0f} s")
    del m
    _limpia()
    v = _vae(d)
    for i, z in enumerate(lat):
        yield i, _dibuja(v, z.to(d))
        lat[i] = None
        _limpia()


def _uno(m, c, z, dice, d):
    F, (H, W) = (c["cuadros"] - 1) // 8 + 1, z.shape[-2:]
    g = torch.Generator().manual_seed(int(c.get("semilla", 7)))
    x = torch.randn(1, 128, F, H, W, generator=g).to(d)
    fijo = torch.zeros(1, 1, F, H, W, device=d)
    x[:, :, :1], fijo[:, :, 0] = z[:, :, :1].to(d), 1
    if z.shape[2] > 1:
        x[:, :, -1:], fijo[:, :, -1] = z[:, :, 1:].to(d), 1
    fila = lambda a: a.permute(0, 2, 3, 4, 1).reshape(1, -1, a.shape[1])
    mt, (e, mk) = fila(fijo)[..., 0], dice
    e, mk = e[None].to(d, BF), mk[None].to(d)
    for a, b in zip(PASOS, PASOS[1:]):
        with torch.autocast(d, dtype=BF):
            y = m(hidden_states=fila(x).to(BF), encoder_hidden_states=e, timestep=1000 * a * (1 - mt), encoder_attention_mask=mk, num_frames=F, height=H, width=W, rope_interpolation_scale=(8 / FPS, 32, 32), return_dict=False)[0].float()
        x = x + (b - a) * y.reshape(1, F, H, W, 128).permute(0, 4, 1, 2, 3) * (1 - fijo)
    return x


def _dibuja(v, z) -> np.ndarray:
    g = torch.Generator().manual_seed(1)
    z = z.float() * v.s + v.m
    z = (z * 0.975 + torch.randn(z.shape, generator=g).to(z.device) * 0.025).to(BF)
    t = torch.tensor([0.05], dtype=BF, device=z.device)
    # De una vez si cabe (unos 80 MB por cuadro de 480×832); si no, por mosaicos cada vez más chicos.
    cuadros, area = (z.shape[2] - 1) * 8 + 1, z.shape[3] * z.shape[4] / 390
    libre = _tope() - 0.4
    ops = [(None, None, cuadros * 0.08 * area), (None, 33, 33 * 0.08 * area), (512, 33, 1.9), (320, 17, 0)]
    for lado, trozo, pide in ops:
        if pide > libre:
            continue
        try:
            if trozo:
                n, p = lado or 4096, int((lado or 4096) * 0.75) // 32 * 32
                v.enable_tiling(tile_sample_min_height=n, tile_sample_min_width=n, tile_sample_min_num_frames=trozo, tile_sample_stride_height=p, tile_sample_stride_width=p, tile_sample_stride_num_frames=trozo - 9)
            y = v.decode(z, t, return_dict=False)[0].float()[0]
            return ((y.clamp(-1, 1) + 1) * 127.5).byte().permute(1, 2, 3, 0).cpu().numpy()
        except torch.OutOfMemoryError:
            _limpia()
    raise SystemExit("La tarjeta de video no tiene memoria libre: cierra juegos u otros programas que la usen.")
