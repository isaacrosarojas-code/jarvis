"""
Corre un modelo ONNX con torch, en la tarjeta de video. onnxruntime no hace `GridSample` de 5 dimensiones en CUDA, y con él
en el procesador la boca de un personaje tarda segundos por cuadro; así, unas centésimas. Solo las operaciones que usan los
modelos de LivePortrait: si aparece otra, lo dice.
"""

import numpy as np
import onnx
import torch
import torch.nn.functional as F
from onnx import numpy_helper


class Red:
    def __init__(self, archivo, disp="cuda", tipo=torch.float32):
        m = onnx.load(str(archivo))
        g = m.graph
        self.disp, self.tipo = disp, tipo
        self.fijos = {}
        for i in g.initializer:
            self.fijos[i.name] = self._t(numpy_helper.to_array(i))
        self.nodos = []
        for n in g.node:
            at = {a.name: onnx.helper.get_attribute_value(a) for a in n.attribute}
            if n.op_type == "Constant":
                self.fijos[n.output[0]] = self._t(numpy_helper.to_array(at["value"]))
                continue
            if not hasattr(self, n.op_type):
                raise NotImplementedError(f"Falta la operación {n.op_type}")
            self.nodos.append((getattr(self, n.op_type), list(n.input), list(n.output), at))
        self.entra = [i.name for i in g.input if i.name not in self.fijos]
        self.sale = [o.name for o in g.output]
        # cuándo se puede soltar cada valor
        ult = {}
        for k, (_, a, _, _) in enumerate(self.nodos):
            for x in a:
                ult[x] = k
        self.suelta = [[x for x in set(a) if ult[x] == k and x not in self.fijos and x not in self.sale] for k, (_, a, _, _) in enumerate(self.nodos)]

    def _t(self, a):
        a = np.array(a)
        return torch.from_numpy(a).to(self.disp, self.tipo) if a.dtype.kind == "f" else torch.from_numpy(a)

    @torch.inference_mode()
    def __call__(self, *xs) -> dict:
        v = dict(self.fijos)
        for n, x in zip(self.entra, xs):
            v[n] = (torch.from_numpy(x) if isinstance(x, np.ndarray) else x).to(self.disp, self.tipo)
        for (f, a, s, at), s2 in zip(self.nodos, self.suelta):
            r = f([v[x] if x else None for x in a], at)
            v[s[0]] = r
            for x in s2:
                v.pop(x, None)
        return {n: v[n] for n in self.sale}

    # --- operaciones
    def Conv(self, x, a):
        n = x[0].dim() - 2
        p = a.get("pads", [0] * 2 * n)
        k = {1: F.conv1d, 2: F.conv2d, 3: F.conv3d}[n]
        e = x[0]
        if p[:n] != p[n:]:
            e, p = F.pad(e, [q for i in reversed(range(n)) for q in (p[i], p[i + n])]), [0] * 2 * n
        return k(e, x[1], x[2] if len(x) > 2 else None, a.get("strides", [1] * n), p[:n], a.get("dilations", [1] * n), a.get("group", 1))

    def Gemm(self, x, a):
        m = x[0].T if a.get("transA") else x[0]
        w = x[1].T if a.get("transB") else x[1]
        y = a.get("alpha", 1.0) * (m @ w)
        return y + a.get("beta", 1.0) * x[2] if len(x) > 2 else y

    def Relu(self, x, a): return F.relu(x[0])
    def LeakyRelu(self, x, a): return F.leaky_relu(x[0], a.get("alpha", 0.01))
    def Sigmoid(self, x, a): return torch.sigmoid(x[0])
    def Exp(self, x, a): return torch.exp(x[0])
    def Erf(self, x, a): return torch.erf(x[0])
    def Sqrt(self, x, a): return torch.sqrt(x[0])
    def Add(self, x, a): return x[0] + self._c(x[1], x[0])
    def Sub(self, x, a): return x[0] - self._c(x[1], x[0])
    def Mul(self, x, a): return x[0] * self._c(x[1], x[0])
    def Div(self, x, a): return x[0] / self._c(x[1], x[0])
    def Pow(self, x, a): return x[0] ** float(x[1]) if x[1].numel() == 1 else x[0] ** x[1]
    def MatMul(self, x, a): return x[0] @ x[1]
    def Concat(self, x, a): return torch.cat([i.to(self.disp) if i.is_floating_point() else i for i in x], a["axis"])
    def Softmax(self, x, a): return torch.softmax(x[0], a.get("axis", -1))
    def Transpose(self, x, a): return x[0].permute(a["perm"])
    def Tile(self, x, a): return x[0].repeat([int(i) for i in x[1]])
    def BatchNormalization(self, x, a): return F.batch_norm(x[0], x[3], x[4], x[1], x[2], False, 0.0, a.get("epsilon", 1e-5))
    def InstanceNormalization(self, x, a): return F.instance_norm(x[0], weight=x[1], bias=x[2], eps=a.get("epsilon", 1e-5))

    def _c(self, y, x): return y.to(x.device) if y.device != x.device else y

    def Reshape(self, x, a):
        f = [int(i) for i in x[1]]
        return x[0].reshape([x[0].shape[i] if q == 0 and not a.get("allowzero") else q for i, q in enumerate(f)])

    def Unsqueeze(self, x, a):
        y = x[0]
        for i in sorted(int(q) for q in (x[1] if len(x) > 1 else a["axes"])):
            y = y.unsqueeze(i)
        return y

    def _ejes(self, x, a):
        e = x[1] if len(x) > 1 and x[1] is not None else a.get("axes")
        return [int(i) for i in e] if e is not None else list(range(x[0].dim()))

    def ReduceSum(self, x, a): return x[0].sum(self._ejes(x, a), keepdim=bool(a.get("keepdims", 1)))
    def ReduceMean(self, x, a): return x[0].mean(self._ejes(x, a), keepdim=bool(a.get("keepdims", 1)))
    def ReduceL2(self, x, a): return x[0].pow(2).sum(self._ejes(x, a), keepdim=bool(a.get("keepdims", 1))).sqrt()

    def AveragePool(self, x, a):
        k, p = a["kernel_shape"], a.get("pads", [0] * 2 * len(a["kernel_shape"]))
        f = F.avg_pool2d if len(k) == 2 else F.avg_pool3d
        return f(x[0], k, a.get("strides", k), p[: len(k)], count_include_pad=bool(a.get("count_include_pad", 0)))

    def Resize(self, x, a):
        t = [int(i) for i in x[3]] if len(x) > 3 and x[3] is not None and x[3].numel() else [round(d * float(e)) for d, e in zip(x[0].shape, x[2])]
        modo = a.get("mode", b"nearest").decode()
        if modo == "nearest":
            return F.interpolate(x[0], size=t[2:], mode="nearest")
        return F.interpolate(x[0], size=t[2:], mode={2: "bilinear", 3: "trilinear"}[len(t) - 2], align_corners=a.get("coordinate_transformation_mode", b"") == b"align_corners")

    def GridSample(self, x, a):
        return F.grid_sample(x[0], x[1], mode={"linear": "bilinear", "bilinear": "bilinear"}.get(a.get("mode", b"bilinear").decode(), "nearest"), padding_mode=a.get("padding_mode", b"zeros").decode(), align_corners=bool(a.get("align_corners", 0)))

    def DepthToSpace(self, x, a):
        b, (n, c, h, w) = a["blocksize"], x[0].shape
        if a.get("mode", b"DCR") == b"CRD":
            return F.pixel_shuffle(x[0], b)
        return x[0].reshape(n, b, b, c // b**2, h, w).permute(0, 3, 4, 1, 5, 2).reshape(n, c // b**2, h * b, w * b)
