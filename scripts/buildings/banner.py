"""The prayer banner beside the Hearth: a tall oak pole with a carved sun on top, set in a collar of stones, and the
cloth that slides up and down it. Two models, because the hand pulls the cloth (src/render/banner.ts). Held to its
drawing, design/sheets/prayer-banner.jpg.
"""
from __future__ import annotations

import math

import numpy as np

from carpentry import A, TAU, K_CLOTH, K_PLAIN, K_STONE, K_WOOD, Model
from parts import ASH, BARK, GREYS, INKY, OAK, PALE, ROPE, seg

# the pole's height to the middle of the sun, its radius, and half the cloth
TALL, THICK, HALF = 3.02, 0.066, (0.275, 0.42)
FRONT = 0.092  # how far before the pole's middle the cloth hangs
DYE, LIGHT, SUN = "#2b56b4", "#f1e4c2", "#dc9434"


def around(m, y, r, thick, turns, col=ROPE, seed=0, x=0.0, z=0.0):
    """Rope wound round an upright: `turns` rings of it, a little uneven."""
    for i in range(turns):
        a = np.linspace(0, TAU, seg(m, 15, 9, 6))
        tilt = 0.10 * math.sin(seed + i * 2.1)
        P = np.stack([x + np.sin(a) * r, y + i * thick * 1.75 + np.sin(a + seed) * r * tilt, z + np.cos(a) * r], -1)
        m.tube(P, thick, col, seg(m, 6, 4, 3), caps=None, seed=seed + i)


def pole(lod):
    m = Model(lod)
    n = 11
    for i in range(n if lod < 2 else 7):
        a = (i + 0.3 * math.sin(i * 3.1)) / (n if lod < 2 else 7) * TAU
        w = 0.075 + 0.014 * math.sin(i * 5.3)
        m.rock((math.sin(a) * 0.20, 0.045, math.cos(a) * 0.20), (w, 0.085 + 0.012 * math.cos(i * 2.7), 0.068), 910 + i, GREYS[i % 5], ry=a, sub=1)
    ys = np.linspace(-0.35, TALL - 0.16, seg(m, 15, 7, 3))
    bend = lambda y: 0.010 * np.sin(y * 2.1 + 0.6)
    m.tube(np.stack([bend(ys), ys, bend(ys + 1) * 0.6], -1), np.linspace(THICK * 1.22, THICK * 0.92, len(ys)), lambda P: _bark(P), seg(m, 18, 10, 6), caps="flat", lump=0.13, seed=4)
    if lod < 2:
        for y in (0.30, 0.345):  # notched rings, burnt dark
            m.tube([(bend(y), y - 0.009, 0), (bend(y), y + 0.009, 0)], THICK * 1.20, INKY, seg(m, 18, 10, 6), caps="flat", seed=1)
        around(m, TALL - 0.42, THICK * 1.04, 0.013, 4, seed=2)
    # the sun: a slice of a log with its rings showing, and eleven rays carved to a point
    with m.at((bend(TALL), TALL, 0.0)):
        with m.at((0, 0, -0.05), rx=math.pi / 2):
            m.lathe([(0.0, 0.0), (0.142, 0.0), (0.157, 0.014), (0.157, 0.086), (0.142, 0.10), (0.118, 0.10), (0.113, 0.090), (0.096, 0.090), (0.091, 0.102), (0.055, 0.102), (0.050, 0.092), (0.036, 0.092), (0.031, 0.110), (0, 0.114)]
                    if lod == 0 else [(0, 0), (0.157, 0.0), (0.157, 0.095), (0.11, 0.10), (0, 0.108)], lambda P: _gilt(P), seg(m, 28, 14, 9), K_WOOD, crease=30)
        for i in range(11):
            a = i / 11 * TAU
            L = 0.165 if i % 2 else 0.135
            d, s = A([math.sin(a), math.cos(a), 0]), A([math.cos(a), -math.sin(a), 0])
            t = A([0, 0.35, 1.0]) if lod < 2 else A([0, 1.0])
            w = A([0.029, 0.040, 0.0]) if lod < 2 else A([0.038, 0.0])
            c = d * 0.145 + d * (t * L)[:, None]
            ridge = A([0, 0, 0.028])
            for fl in (1, -1):
                P = A([c - s * w[:, None], c + ridge * fl * (1 - t)[:, None], c + s * w[:, None]])
                m.grid(P, np.stack(np.broadcast_arrays(t * 0.3, A([[0], [0.1], [0.2]])), -1), OAK if i % 2 else "#99693f", K_WOOD, 0, 20, flip=fl > 0)
    # the hauling line: over a peg under the sun, down the pole's side, and made fast on a cleat, with its end coiled on the stones
    top, foot = TALL - 0.33, 0.50
    m.tube([(-0.02, top, -0.05), (-0.155, top + 0.006, -0.05)], 0.017, PALE, seg(m, 8, 5, 3), caps="round", seed=2)
    if lod < 2:
        for k, x in enumerate((-0.105, -0.135)):
            m.tube([(x, top + 0.02, -0.05), (x - 0.012, 1.7, -0.045 - k * 0.012), (x - 0.006 + k * 0.012, 1.0, -0.03), (-0.098, foot, -0.01)], 0.0095, ROPE, seg(m, 5, 4, 3), caps=None, seed=k)
        m.box((0.03, 0.15, 0.03), ASH, (-0.092, foot, 0), (0, 0, 0.05), bevel=0.3, seed=2)
        around(m, foot - 0.02, 0.030, 0.0095, 3, seed=5, x=-0.095)
        m.tube([(-0.10, foot - 0.03, 0.02), (-0.15, 0.30, 0.05), (-0.23, 0.15, 0.08), (-0.27, 0.055, 0.15)], 0.0095, ROPE, seg(m, 5, 4, 3), caps=None, seed=3)
        for i in range(seg(m, 3, 2, 1)):
            a = np.linspace(0, TAU, seg(m, 14, 9, 6))
            m.tube(np.stack([-0.27 + np.sin(a) * (0.085 - i * 0.012), a * 0 + 0.018 + i * 0.017, 0.24 + np.cos(a) * (0.085 - i * 0.012)], -1), 0.0095, ROPE, seg(m, 5, 4, 3), caps=None, seed=i)
    m.meta = dict(smoke=None, fire=None, r=0.28, h=TALL + 0.31)
    return m


def _bark(P):
    """Peeled oak: darker low down where hands and rain have been, with long streaks."""
    from carpentry import mix, vnoise
    k = 0.5 + 0.5 * vnoise(P * A([9, 0.9, 9]), 1.0, 7)
    return mix("#7d5231", "#a5744a", np.clip(k * 0.8 + P[..., 1] * 0.10, 0, 1))


def _gilt(P):
    from carpentry import mix, vnoise
    r = np.hypot(P[..., 0], P[..., 2])
    return mix("#a87344", "#7a4c2a", np.clip((np.sin(r * 150) * 0.5 + 0.5) * 0.45 + 0.2 * vnoise(P, 14, 3), 0, 1))


def cloth(lod):
    """The cloth and the bar it hangs from. The middle of the cloth is at (0, 0) and the pole runs up through x = 0, z = 0."""
    m = Model(lod)
    W, H = HALF

    def hang(x, y):
        """The cloth's surface: it falls from the bar in soft folds that open towards the hem."""
        d = (H - y) / (2 * H)
        z = FRONT + 0.004 + 0.012 * d * np.sin(x * 21 + 1.2) + 0.008 * d * np.sin(x * 43 + d * 2.0) + 0.016 * np.sin(d * 2.6)
        return np.stack(np.broadcast_arrays(x * (1 - 0.03 * np.sin(d * math.pi)), y - 0.012 * d * np.cos(x / W * 1.4) , z), -1)

    nx, ny = seg(m, 22, 12, 4), seg(m, 20, 10, 4)
    x, y = np.linspace(-W, W, nx + 1), np.linspace(-H, H, ny + 1)[:, None]
    P = hang(x, y)
    uv = np.stack(np.broadcast_arrays(x * 2, y * 2), -1)
    fold = 1 + 0.16 * np.cos(x * 21 + 1.2) * np.clip((H - y) / (2 * H), 0.15, 1)
    col = np.clip(A([rgb3(DYE)]) * np.broadcast_to(fold, (ny + 1, nx + 1))[..., None], 0, 1)
    m.grid(P, uv, col, K_CLOTH, 0, 80)
    m.grid(P - A([0, 0, 0.005]), uv, col * 0.94, K_CLOTH, 0, 80, flip=True)

    def lay(P2, F, colour, up=0.0035):
        """Something painted on the cloth, on both its sides: flat points and triangles."""
        P2 = A(P2, float)
        F = A(F, int)
        a = P2[F]
        s = (a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1]) - (a[:, 1, 1] - a[:, 0, 1]) * (a[:, 2, 0] - a[:, 0, 0])
        F = np.where(s[:, None] < 0, F[:, ::-1], F)
        Q = hang(P2[:, 0], P2[:, 1])
        m.add(Q + A([0, 0, up]), F, P2 * 2, colour, K_CLOTH, 0, 80)
        m.add(Q - A([0, 0, up + 0.005]), F[:, ::-1], P2 * 2, colour, K_CLOTH, 0, 80)

    def band(pts, w, colour=LIGHT, up=0.0035):
        """A painted line through points, mitred at its corners."""
        pts = A(pts, float)
        d = np.diff(pts, axis=0)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        nrm = np.stack([-d[:, 1], d[:, 0]], 1)
        a = np.vstack([nrm[:1], nrm[:-1] + nrm[1:], nrm[-1:]])
        a /= np.linalg.norm(a, axis=1, keepdims=True)
        a /= np.clip((a * np.vstack([nrm[:1], nrm])).sum(1), 0.45, 1)[:, None]
        V = np.stack([pts + a * w / 2, pts - a * w / 2], 1).reshape(-1, 2)
        lay(V, [f for i in range(len(pts) - 1) for f in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))], colour, up)

    def zigzag(a, b, n, amp):
        a, b = A(a, float), A(b, float)
        t = np.linspace(0, 1, 2 * n + 1)[:, None]
        d = (b - a) / np.linalg.norm(b - a)
        return a + (b - a) * t + A([-d[1], d[0]]) * (amp * (-1.0) ** np.arange(2 * n + 1))[:, None]

    q = W - 0.030
    if lod < 2:
        k = seg(m, 1, 2, 2)
        for yy in (H - 0.048, H - 0.084):
            band(zigzag((-q, yy), (q, yy), 9 // k, 0.0095), 0.0105 * k**0.5)
        for yy in (-H + 0.085, -H + 0.048):
            band(zigzag((-q, yy), (q, yy), 8 // k, 0.0125), 0.0115 * k**0.5)
        for s in (-1, 1):
            band(zigzag((s * q, H - 0.125), (s * q, -H + 0.125), 15 // k, 0.0085), 0.0105 * k**0.5)
    else:
        for yy in (H - 0.065, -H + 0.065):
            band([(-q, yy), (q, yy)], 0.028)
        for s in (-1, 1):
            band([(s * q, H - 0.1), (s * q, -H + 0.1)], 0.018)

    # the open hand, with a sun in its palm
    def blob(c, r, n=None, sx=1.0, sy=1.0, colour=LIGHT, up=0.0035, turn=0.0):
        n = n or seg(m, 22, 12, 7)
        a = np.arange(n) / n * TAU + turn
        lay(np.vstack([[c], np.stack([c[0] + np.sin(a) * r * sx, c[1] + np.cos(a) * r * sy], 1)]), [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)], colour, up)

    def finger(a, b, r0, r1):
        a, b = A(a, float), A(b, float)
        d = (b - a) / np.linalg.norm(b - a)
        s = A([-d[1], d[0]])
        n = seg(m, 7, 4, 2)
        cap = [b + (d * math.sin(t) + s * math.cos(t)) * r1 for t in np.linspace(0, math.pi, n + 1)]
        V = [a + s * r0] + cap + [a - s * r0]
        lay(V, [(0, i, i + 1) for i in range(1, len(V) - 1)], LIGHT)

    k, cy = 1.28, 0.045
    pt = lambda px, py: (px * k, cy + py * k)
    lay([pt(-0.058, 0.0), pt(-0.050, 0.052), pt(0.050, 0.052), pt(0.062, 0.0), pt(0.040, -0.060), pt(0.034, -0.095), pt(-0.034, -0.095), pt(-0.040, -0.060)], [(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 7), (7, 4, 5), (7, 5, 6)], LIGHT)
    for x0, x1, top, r in ((-0.042, -0.058, 0.112, 0.0115), (-0.0145, -0.019, 0.146, 0.0128), (0.0135, 0.017, 0.142, 0.0128), (0.040, 0.052, 0.116, 0.0120)):
        finger(pt(x0, 0.035), pt(x1, top), r * k * 1.1, r * k * 0.88)
    finger(pt(0.036, -0.045), pt(0.105, 0.046), 0.024 * k, 0.0125 * k)
    if lod < 2:
        c = pt(0.0, -0.008)
        blob(c, 0.024 * k, colour=SUN, up=0.0058)
        for i in range(8):
            a = i / 8 * TAU
            d, s = A([math.sin(a), math.cos(a)]), A([math.cos(a), -math.sin(a)])
            lay([A(c) + d * 0.029 * k - s * 0.0065 * k, A(c) + d * 0.029 * k + s * 0.0065 * k, A(c) + d * 0.044 * k], [(0, 1, 2)], SUN, 0.0058)

    # the bar, lashed to a loop that runs on the pole
    by = H + 0.022
    m.tube([(-W - 0.10, by + 0.004, FRONT), (-0.05, by, FRONT + 0.002), (0.1, by - 0.002, FRONT), (W + 0.10, by + 0.003, FRONT)], [0.021, 0.0225, 0.022, 0.020], OAK, seg(m, 10, 7, 4), caps=seg(m, "rings", "flat", "flat"), lump=0.14, seed=6)
    around(m, by - 0.018, THICK * 1.02 + 0.017, 0.0125, seg(m, 3, 2, 1), seed=1)
    if lod < 2:
        for i in range(seg(m, 9, 5, 1)):  # stitched over the bar
            x0 = -W + 0.012 + i * (2 * W - 0.024) / (seg(m, 9, 5, 1) - 1)
            a = np.linspace(0, TAU, seg(m, 9, 6, 4))
            m.tube(np.stack([x0 + 0.004 * np.sin(a), by - 0.006 + np.cos(a) * 0.031, FRONT + np.sin(a) * 0.027], -1), 0.0055, LIGHT, seg(m, 5, 3, 3), caps=None, seed=i)
        for s in (-1, 1):
            a = np.linspace(0, TAU, seg(m, 10, 7, 4))
            for j in range(seg(m, 3, 2, 1)):
                m.tube(np.stack([a * 0 + s * (W + 0.028 + j * 0.013), by + np.cos(a) * 0.027, FRONT + np.sin(a) * 0.027], -1), 0.0075, ROPE, seg(m, 5, 4, 3), caps=None, seed=j)
        # beads and tassels along the hem
        for i in range(seg(m, 8, 6, 0)):
            x0 = -W + 0.022 + i * (2 * W - 0.044) / (seg(m, 8, 6, 1) - 1)
            p = hang(A(x0), A(-H))
            with m.at((p[0], p[1], p[2] - 0.002)):
                m.tube([(0, 0.004, 0), (0, -0.028, 0)], 0.0035, ROPE, seg(m, 4, 3, 3), caps=None)
                m.lathe([(0.0, -0.046), (0.011, -0.041), (0.014, -0.034), (0.011, -0.027), (0.0, -0.023)], BARK if i % 2 else OAK, seg(m, 9, 6, 3), K_WOOD)
                m.lathe([(0.0, -0.098), (0.017, -0.097), (0.015, -0.075), (0.008, -0.052), (0.004, -0.045)], "#c99a5b", seg(m, 9, 6, 3), K_PLAIN, lump=0.002)
    m.meta = dict(smoke=None, fire=None, r=W, h=H)
    return m


def rgb3(c):
    from carpentry import rgb
    return rgb(c)
