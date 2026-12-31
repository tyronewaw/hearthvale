"""The work buildings, each held to its drawing in design/sheets/: the Hearth, the lumber camp, the granary farm, the fishers' house on
stilts and the Shrine. Made with the same straw, daub and dark timber as the homes (thatching.py).
"""
from __future__ import annotations

from thatching import *  # noqa: F401,F403
from thatching import A, K_CLOTH, K_DAUB, K_GLOW, K_PLAIN, K_RUNE, K_STONE, K_STRAW, K_WOOD, TAU, Model, Wall, math, np, rgb, seg, vnoise
import hearthside


def fishes(m, x, y, z, L=0.15, seed=0, ry=0.0):
    """A fish hung by its tail to smoke: dark along the back, pale in the belly, forked tail up."""
    with m.at((x, y, z), ry=ry + 0.35 * math.sin(seed * 2.3)):
        t = A([0, 0.07, 0.18, 0.36, 0.56, 0.74, 0.88, 0.96, 1.0] if m.lod == 0 else [0, 0.18, 0.5, 0.88, 1.0])
        r = np.interp(t, [0, 0.07, 0.18, 0.36, 0.56, 0.74, 0.88, 0.96, 1.0], [0.030, 0.038, 0.075, 0.135, 0.160, 0.145, 0.095, 0.050, 0.014]) * L * 1.12
        bend = 0.05 * L * math.sin(seed * 1.7)
        path = np.stack([bend * np.sin(t * math.pi), -t * L, 0 * t], -1)
        back, side = rgb(("#6f7466", "#7c6a4c", "#5f6c72")[seed % 3]), rgb(("#d9c79a", "#d8ad6e", "#cfd0bf")[seed % 3])

        def scales(P):
            f = np.clip(P[..., :1] / (L * 0.15) * 0.5 + 0.5, 0, 1)
            gill = 1 - 0.45 * np.exp(-((P[..., 1:2] + L * 0.80) / (L * 0.02)) ** 2)
            return (side + (back - side) * f ** 1.6) * gill
        m.tube(path, r, scales, seg(m, 10, 6, 4), K_PLAIN, caps="round", flat=0.42)
        for fl in (1, -1):
            turn = lambda q: q[::fl]
            tail = [(-0.02, -0.05, 0), (-0.16, 0.17, 0), (0, 0.075, 0), (0.16, 0.17, 0), (0.02, -0.05, 0)]
            m.add(A(tail) * L * 1.1, [turn((0, 2, 1)), turn((0, 4, 2)), turn((4, 3, 2))], np.zeros((5, 2)), back * 1.1)
            if m.lod == 0:
                fin = [(0.13, -0.42, 0), (0.24, -0.38, 0), (0.15, -0.66, 0)]
                m.add(A(fin) * L, [turn((0, 1, 2))], np.zeros((3, 2)), back)


def canoe(m, at, ry, seed=0):
    """A dugout with raised, painted prows."""
    n, k = seg(m, 22, 12, 6), seg(m, 12, 7, 4)
    t = np.linspace(-1, 1, n + 1)[None, :]
    v = np.linspace(0, 1, k + 1)[:, None]
    a = (v - 0.5) * math.pi
    wide = np.clip(1 - np.abs(t) ** 2.6, 0.012, 1)
    with m.at(at, ry=ry):
        for inner in (0, 1):
            w = (0.145 - inner * 0.022) * wide
            L = 0.68 - inner * 0.03
            keel = 0.10 * np.abs(t) ** 3.5 + inner * 0.02
            y = 0.15 + 0.13 * np.abs(t) ** 4 - np.cos(a) * (0.15 + 0.13 * np.abs(t) ** 4 - keel)
            P = np.stack(np.broadcast_arrays(t * L, y, np.sin(a) * w), -1)
            c = np.where((np.abs(t) > 0.80)[..., None], rgb(CREAM), rgb("#9a6a3e" if inner else OAK)) * np.ones((k + 1, 1, 1))
            m.grid(P, np.stack(np.broadcast_arrays(v * 0.6, t * L * 2), -1), c, K_WOOD, 0, 70, flip=not inner)
        for s in (-1, 1):  # gunwales and dyed bands at the prows
            z = s * (0.142) * np.clip(1 - np.abs(t[0]) ** 2.6, 0.012, 1)
            m.tube(np.stack([t[0] * 0.68, 0.152 + 0.13 * np.abs(t[0]) ** 4, z], 1), 0.012, ASH, seg(m, 6, 4, 3), caps="round")
        if m.lod < 2:
            for x in (-0.26, 0.20):
                m.box((0.075, 0.016, 0.25), ASH, (x, 0.128, 0), seed=3)
            m.tube([(-0.40, 0.17, 0.05), (0.32, 0.18, -0.09)], 0.011, PALE, 6, caps="round")
            m.box((0.17, 0.012, 0.075), PALE, (0.40, 0.182, -0.105), (0, 0.19, 0), seed=5, bevel=0.4)


def monolith(m, h, w, d, seed, foot=True, mossy=0.55):
    """A tall weathered stone, wider at the foot, its top broken at a slant."""
    R = np.random.default_rng(seed)
    n, k = seg(m, 16, 9, 5), seg(m, 9, 5, 2)
    a = np.linspace(0, TAU, n + 1)
    f = np.linspace(0, 1, k + 1)[:, None]
    p = 3.4  # a rounded square
    sq = (np.abs(np.sin(a)) ** p + np.abs(np.cos(a)) ** p) ** (-1 / p)
    t = 1.08 - 0.26 * f + 0.06 * np.sin(f * 5 + seed)
    slant = R.uniform(-0.28, 0.28) if foot else 0.0
    if not foot:  # laid across as a lintel: thickest in the middle
        t = 0.92 + 0.14 * np.sin(f * math.pi)
    x, z = np.sin(a) * sq * w * t, np.cos(a) * sq * d * t
    y = -0.04 + f * (h + 0.04) + f**6 * x * slant
    P = np.stack(np.broadcast_arrays(x, y, z), -1)
    q = P.reshape(-1, 3)
    e = (vnoise(q, 5, seed) * 0.022 + vnoise(q, 12, seed + 1) * 0.008).reshape(P.shape[:2])
    e[:, -1] = e[:, 0]
    P = P + np.stack([np.sin(a) * e, e * 0, np.cos(a) * e], -1)
    col = rgb(("#c2bfb1", "#b0ad9f", "#cbc7b7")[seed % 3])
    # moss creeps up from the foot
    moss = np.clip((1.1 - f * 3.2 if mossy < 0.6 else 1.25 - f * 0.9) + 0.5 * vnoise(q, 6, seed + 4).reshape(P.shape[:2]), 0, 1)[..., None] * (mossy if foot else 0)
    C = np.clip(col * (1 - moss) + rgb("#77803f") * moss, 0, 1)
    m.grid(P, np.stack(np.broadcast_arrays(a / TAU * 2, f * h * 2), -1), C, K_STONE, 0, 38)
    top = np.concatenate([P[-1][:-1] , (P[-1][:-1].mean(0) + [0, w * 0.22, 0])[None]])
    rim = (P[-1][:-1] - P[-1][:-1].mean(0)) * 0.62 + P[-1][:-1].mean(0) + [0, w * 0.15, 0]
    V = np.concatenate([P[-1][:-1], rim, top[-1:]])
    F = []
    for i in range(n):
        j = (i + 1) % n
        F += [(i, j, n + j), (i, n + j, n + i), (n + i, n + j, 2 * n)]
    m.add(V, F, V[:, [0, 2]] * 2, col, K_STONE, 0, 38)


from homes import brow, hearthstones, saddleback  # noqa: E402


def fringe(m, at, q0, q1, y0, y1, n, *, off=0.012, flip=False, col=DYE, both=False):
    """Dyed cloth hung from y1, its hem cut in `n` points reaching down to y0. `at(q, y, off)` is what it hangs on."""
    k = n * 2 * seg(m, 2, 1, 1)
    x = np.arange(k + 1) / k * n
    tri = np.abs((x % 1) - 0.5) * 2
    v = np.linspace(0, 1, seg(m, 4, 2, 1) + 1)[:, None]
    low = y0 + (y1 - y0) * 0.30 * tri
    y = low + (y1 - low) * v
    q = q0 + (q1 - q0) * x / n
    P = at(np.broadcast_to(q, y.shape), y, off + 0.006 * np.sin(x * 5.1)[None] * (1 - v) * (m.lod == 0))
    uv = np.stack(np.broadcast_arrays(x * 0.35, y * 4), -1)
    for f in (False, True) if both else (False,):
        m.grid(P, uv, A(rgb(col)) * (0.8 if f else 1), K_CLOTH, 1, 70, flip=flip ^ f)


class Screen:
    """A daub wall curved round behind something, seen from both sides. q −1..1 along it, 0 in the middle at the back."""

    def __init__(self, m, R, span, h, cz, seed):
        self.m, self.R, self.span, self.cz = m, R, span, cz
        q = np.linspace(-1, 1, seg(m, 44, 18, 8) + 1)
        f = A((0.0, 0.06, 0.2, 0.5, 0.8, 1.0) if m.lod == 0 else (0.0, 0.25, 1.0))[:, None]
        for at, flip in ((self.out, False), (self.inn, True)):
            P = at(q[None], f * h - 0.02 * (f == 0))
            t = np.clip(1 - f / 0.26 + 0.35 * vnoise(P, 6, seed + 2), 0, 1) * 0.75
            C = mix(PLASTER, "#b48f66", np.broadcast_to(t, P.shape[:2])) * (1 + 0.07 * vnoise(P, 3.2, seed + 3))[..., None]
            m.grid(P, np.stack(np.broadcast_arrays(q * span * R * 2, f * h * 2), -1), np.clip(C, 0, 1), K_DAUB, 0, 60, flip=flip)
        for e in (-1, 1):
            y = A([0.0, h])[:, None]
            P = np.concatenate([self.out(A([[e]]), y), self.inn(A([[e]]), y)], 1)
            m.grid(P, P[..., 1:] * [1, 1], "#e3c49b", K_DAUB, flip=e < 0)

    def _at(self, q, y, r):
        q, y, r = np.broadcast_arrays(A(q, float), A(y, float), A(r, float))
        a = math.pi + q * self.span
        P = np.stack([np.sin(a) * r, y, self.cz + np.cos(a) * r], -1)
        e = 0 if self.m.lod == 2 else 0.010 * vnoise(P, 4.2, 3)
        return P + np.stack([np.sin(a) * e, a * 0, np.cos(a) * e], -1)

    def out(self, q, y, off=0.0):
        return self._at(q, y, self.R + A(off))

    def inn(self, q, y, off=0.0):
        return self._at(q, y, self.R - 0.05 - A(off))


def cap(m, y, r, H, *, n=14, top=0.04):
    """A pointed cap of dyed cloth, pleated, its hem cut in tongues."""
    k = seg(m, n * 4, n * 2, 9)
    a, t = np.linspace(0, TAU, k + 1), np.linspace(0, 1, seg(m, 7, 4, 2))[:, None]
    tongue = np.abs(((a / TAU * n) % 1) - 0.5) * 2 * (m.lod < 2)
    q = (r - (r - top) * t ** 0.85) * (1 + 0.035 * np.cos(a * n) * (1 - t))
    P = np.stack(np.broadcast_arrays(np.sin(a) * q, y + H * t - 0.024 * (1 - t) ** 6 * (1 - tongue), np.cos(a) * q), -1)
    m.grid(P, np.stack(np.broadcast_arrays(a / TAU * 4, t), -1), A(rgb(DYE)) * (0.86 + 0.14 * np.cos(a * n))[None, :, None] * np.ones_like(P), K_CLOTH, 1, 75)


def boulders(m, R, n, size, seed, *, z=0.0, skip=0.0):
    """Big rounded stones set side by side in a ring, open at the front by `skip`. Returns how each was made."""
    k = n if m.lod < 2 else n // 2
    rnd = np.random.default_rng(seed)
    laid = []
    for i in range(k):
        b = skip + (i + 0.5) / k * (TAU - 2 * skip)
        s = size * rnd.uniform(0.88, 1.12)
        wide = (TAU - 2 * skip) * R / k * 0.56
        laid.append(((math.sin(b) * R, s * 0.36, z + math.cos(b) * R), (wide, s * 0.74, s), seed * 40 + i, GREYS[rnd.integers(5)], b, seg(m, 2, 1, 0)))
        pos, half, key, col, b, sub = laid[-1]
        m.rock(pos, half, key, col, ry=b, sub=sub)
    return laid


def trodden(m, r, z=0.0, col="#a8875c"):
    """Bare beaten earth."""
    m.lathe([(r, 0.004), (r * 0.7, 0.016), (0, 0.018)], lambda P: rgb(col) * (1 + 0.10 * vnoise(P, 5, 3))[..., None], seg(m, 26, 14, 9), K_DAUB, uvrep=6, warp=lambda P: P + [0, 0, z])


def hearth(lod):
    """The middle of everything: a great fire in a ring of boulders, and the stores behind it under a deep hat of straw that two
    carved gods hold up."""
    m = Model(lod)
    trodden(m, 1.0)
    stones = boulders(m, 0.985, 23, 0.125, 7)
    # the shelter: a curved wall, painted, with cloth hung along the top of it
    cz, h = -0.44, 0.80
    s = Screen(m, 0.47, 1.62, h, cz, 5)
    fringe(m, s.inn, -0.97, 0.97, 0.50, h, 11, flip=True)
    fringe(m, s.out, -1, 1, 0.52, h, 12)
    zigzag(m, s.inn, -0.97, 0.97, 0.42, 0.030, 0.034, 11, seed=3, flip=True)
    zigzag(m, s.out, -1, 1, 0.43, 0.030, 0.034, 12, seed=5)
    surf, width, slope = turned(cone(0.68, 0.765, 0.055, 1.42, 0.14))
    shift = lambda P: P * [1.08, 1, 0.92] + [0, 0, cz + 0.02]
    thatch(m, surf, width, slope, 71, th=0.09, tufts=1.0, hem=1.15, inside=0.02, warp=shift)
    crown(m, 0, 1.425, cz + 0.02, 0.105, 3)
    topknot(m, 0, 1.46, cz + 0.02, 0.05, 3, 0.09)
    pennant(m, 0, 1.38, cz + 0.02, 0.52, 0.32, 0.19, r=0.017)
    # the gods that hold it up, and plain posts behind them
    for x, k in ((-0.56, "ape"), (0.56, "ram")):
        totem_post(m, x, -0.10, 0.49, k, 0.25 * np.sign(-x), 0.088, 31)
    for i, (x, z) in enumerate(((-0.52, -0.62), (0.52, -0.62), (-0.24, -0.93), (0.24, -0.93))):
        pole(m, (x * 1.02, -0.04, z), (x, 0.80, z), 0.046, 40 + i, caps=None, ties=(0.56,), lump=0.2)
    pole(m, (-0.70, 0.785, -0.14), (0.70, 0.795, -0.14), 0.036, 47, ties=(0.10, 0.90))
    # the fire: thick logs laid with their heads together
    z = 0.40
    if lod < 2:
        hearthstones(m, 0, z, 0.30, 13, 60, 0.05)
    m.lathe([(0.27, 0.02), (0.18, 0.045), (0, 0.055)], "#3f332d", seg(m, 14, 8, 6), K_DAUB, warp=lambda P: P + [0, 0, z])
    for i in range(seg(m, 7, 6, 4)):
        a = i / seg(m, 7, 6, 4) * TAU + 0.25
        p = A([math.sin(a), 0, math.cos(a)])
        L = 0.36 if i % 2 else 0.31
        m.tube([p * L + [0, 0.052, z], p * 0.03 + [0, 0.17 + 0.03 * (i % 2), z]], [0.055, 0.044], (TIMBER, TIMBER2)[i % 2], seg(m, 10, 6, 4), caps="rings" if lod < 2 else "flat", lump=0.16, seed=i, end="#c69c68")
    # what the village has put by
    pot(m, 0.20, -0.62, 1.5, CLAY2, 1, pattern=1)
    pot(m, 0.36, -0.50, 1.25, CLAY, 2, pattern=2)
    if lod < 2:
        basket(m, -0.30, -0.56, 0.115, 0.15, "bread", seed=3)
        basket(m, -0.10, -0.70, 0.10, 0.13, "grain", seed=4)
        basket(m, -0.70, -0.12, 0.115, 0.13, "fruit", seed=5)
        sack(m, -0.68, -0.38, 1.1, 1)
        pot(m, 0.70, -0.10, 1.0, "#c98b5a", 5, pattern=3)
        sack(m, 0.72, -0.36, 1.0, 2, 1.0)
        # a pot on a hook over the back of the fire, seats, and a drum for when there is dancing
        with m.growing(hearthside.AWAY):
            drum(m, 0.66, 0.38, 0.95)
        lantern(m, (-0.34, 0.76, -0.22), 1.5, 0.04)
        lantern(m, (0.34, 0.76, -0.22), 1.5, 0.04)
    with m.growing(hearthside.AWAY):
        for i, a in enumerate((1.05, -1.05)):
            bench(m, math.sin(a) * 0.74, 0.12 + math.cos(a) * 0.62, a, 0.42, 20 + i)
    # (once there is a pool, the seats and the drum stand on its bank)
    with m.growing(0.12):
        for i, a in enumerate((0.92, -0.98)):
            bench(m, math.sin(a) * 1.30, math.cos(a) * 1.30, a, 0.44, 20 + i)
        if lod < 2:
            drum(m, 1.24, 0.42, 0.95)
    hearthside.spring(m, stones)
    hearthside.glass(m, stones)
    m.meta = dict(smoke=None, fire=[0, 0.12, z], fireSize=0.95, r=1.15, h=1.85)
    return m


def lumber(lod):
    """A roof on four stout posts over the timber: a great trunk on a bed of logs, stacks to either side, and an axe on the bench."""
    m = Model(lod)
    cz, X, Z, h = -0.20, 0.66, 0.44, 0.83
    surf, width, slope = turned(cone(0.62, 0.775, 0.05, 1.42, 0.16), 0.27, hip=0.62)
    shift = lambda P: P + [0, 0, cz]
    thatch(m, surf, width, slope, 81, pal=("#c9a96c", "#a08450"), th=0.09, tufts=1.0, hem=1.2, inside=0.02, warp=shift)  # old straw, gone grey
    for e in (-1, 1):
        topknot(m, e * 0.10, 1.43, cz, 0.05, 3 + e, 0.09, 16)
    m.tube([(-0.17, 1.40, cz), (0, 1.425, cz), (0.17, 1.40, cz)], [0.075, 0.095, 0.075], "#c2a267", seg(m, 10, 7, 4), K_STRAW, caps="round", lump=0.15, seed=4)
    for i, (sx, sz) in enumerate(((1, 1), (-1, 1), (1, -1), (-1, -1))):
        p = A([sx * X, 0, cz + sz * Z])
        pole(m, p * [1.05, 0, 1] + [0, -0.04, sz * 0.03], p + [0, h, 0], 0.052, 50 + i, caps=None, ties=(0.34,), lump=0.22)
        if lod < 2:
            pole(m, p + [0, 0.52, 0], p + [-sx * 0.24, 0.79, 0], 0.024, 60 + i, caps=None)
            pole(m, p + [0, 0.56, 0], p + [0, 0.79, -sz * 0.20], 0.022, 64 + i, caps=None)
    for s in (-1, 1):
        pole(m, (-X - 0.10, h - 0.015, cz + s * Z), (X + 0.10, h - 0.01, cz + s * Z), 0.034, 70 + s)
        pole(m, (s * X, h - 0.045, cz - Z - 0.08), (s * X, h - 0.045, cz + Z + 0.08), 0.032, 74 + s)
    # cloth hung along the back, with a pale zigzag painted across it
    hang = lambda q, y, off: np.stack(np.broadcast_arrays(A(q, float), y, cz - Z + 0.045 + off + 0.012 * np.sin(A(q, float) * 14)), -1)
    fringe(m, hang, -X + 0.05, X - 0.05, 0.30, h - 0.05, 8, both=True)
    zigzag(m, lambda q, y, o: hang(q, y, o + 0.012), -X + 0.07, X - 0.07, 0.555, 0.036, 0.040, 8, kind=K_CLOTH, col=CREAM, tint=0)
    zigzag(m, lambda q, y, o: hang(q, y, -o - 0.012), -X + 0.07, X - 0.07, 0.555, 0.036, 0.040, 8, kind=K_CLOTH, col=CREAM, tint=0, flip=True)
    # the trunk, on a bed of rough logs, chocked and tied
    for i, z in enumerate((-0.28, 0.02, 0.32)):
        m.tube([(-0.40, 0.055, cz + z - 0.04), (0.50, 0.055, cz + z + 0.05)], 0.058, (BARK, TIMBER2)[i % 2], seg(m, 10, 6, 4), caps="rings" if lod < 2 else "flat", lump=0.18, seed=i + 3, end="#d2a86f")
    a, b = A([-0.16, 0.285, cz + 0.55]), A([0.20, 0.270, cz - 0.24])
    m.tube([a, a * 0.5 + b * 0.5 + [0, 0.006, 0], b], [0.172, 0.160, 0.146], TIMBER2, seg(m, 20, 11, 6), caps="rings" if lod < 2 else "flat", lump=0.12, seed=9, end="#dcb47c")
    if lod < 2:
        m.tube([a * 0.6 + b * 0.4 + [0, 0.12, 0], a * 0.6 + b * 0.4 + [0.02, 0.215, -0.01]], [0.042, 0.034], TIMBER2, seg(m, 9, 6, 4), caps="rings", lump=0.12, seed=2, end="#dcb47c")
        for f in (0.22, 0.80):
            lash(m, a + (b - a) * f, b - a, 0.172 - 0.026 * f, 2, 3, 0.011)
    # stacks: round logs to the left, split cords to the right
    for j, k in enumerate((4, 3, 2) if lod < 2 else (3, 2)):
        for i in range(k):
            y, x = 0.065 + j * 0.105, -0.90 + (i + j * 0.5) * 0.122 + (0.0 if lod < 2 else 0.05)
            m.tube([(x, y, cz - 0.30 - 0.02 * (i % 2)), (x, y, cz + 0.42 + 0.025 * ((i + j) % 3))], 0.060, (TIMBER, BARK, TIMBER2)[(i + j) % 3], seg(m, 10, 6, 4), caps="rings" if lod < 2 else "flat", lump=0.14, seed=i + j * 5, end=("#dcb47c", "#cfa468")[(i + j) % 2])
    for j in range(seg(m, 4, 3, 2)):
        n = seg(m, 5, 3, 2)
        for i in range(n):
            q = 0.30 / n
            m.tube([(0.60 - 0.03 * (j % 2), 0.045 + j * q * 1.5, cz - 0.33 + (i + 0.5 * (j % 2)) * q * 1.9), (0.98, 0.045 + j * q * 1.5, cz - 0.33 + (i + 0.5 * (j % 2)) * q * 1.9 + 0.01)], q * 0.86, ("#c79a63", "#d9b27c", "#b98a55")[(i + j) % 3], seg(m, 7, 5, 4), caps="rings" if lod < 2 else "flat", lump=0.2, seed=i + j * 7, end="#e2bf8a")
    # the bench with the axe left on it, a chopping block, chips
    with m.at((0.12, 0, 0.62), ry=-0.12):
        for i in range(2 if lod < 2 else 1):
            m.box((0.40, 0.045, 0.11 if lod < 2 else 0.22), ("#c0915c", "#ad7f4e")[i], (0, 0.225, (i - 0.5) * 0.115 if lod < 2 else 0), seed=i, wob=0.005, bevel=0.2)
        for sx in (-1, 1):
            for sz in (-1, 1):
                pole(m, (sx * 0.19, -0.03, sz * 0.13), (sx * 0.14, 0.21, sz * 0.07), 0.020, 5 + sx + sz * 2, caps=None)
        if lod < 2:
            m.tube([(-0.17, 0.262, 0.06), (0.10, 0.262, -0.02), (0.19, 0.262, -0.04)], 0.012, ASH, seg(m, 7, 4, 3), caps="round")
            with m.at((-0.165, 0.262, 0.06), ry=0.25):
                m.box((0.055, 0.020, 0.13), "#8f999f", (0, 0, 0.02), kind=K_PLAIN, bevel=0.3)
                m.box((0.030, 0.012, 0.045), "#d4dadd", (0, 0, 0.10), kind=K_PLAIN, bevel=0.3)
    m.tube([(-0.44, -0.02, 0.66), (-0.44, 0.17, 0.66)], [0.13, 0.118], TIMBER2, seg(m, 14, 8, 5), caps="rings" if lod < 2 else "flat", lump=0.14, seed=4, end="#dcb47c")
    if lod < 2:
        m.tube([(-0.47, 0.165, 0.66), (-0.40, 0.30, 0.68), (-0.31, 0.42, 0.70)], 0.013, ASH, 7, caps="round")
        with m.at((-0.475, 0.19, 0.66), rz=-0.6):
            m.box((0.022, 0.11, 0.055), "#8f999f", (0, 0, 0), kind=K_PLAIN, bevel=0.3)
        R = np.random.default_rng(5)
        for i in range(seg(m, 34, 8, 0)):  # chips
            b, r = R.random() * TAU, 0.13 + 0.26 * R.random()
            m.box((0.05, 0.008, 0.022), ("#e8c891", "#d8b277")[i % 2], (-0.40 + math.sin(b) * r, 0.010 + 0.004 * (i % 3), 0.68 + math.cos(b) * r * 0.75), (0.2 * (i % 3 - 1), R.random() * 6, 0.1), seed=i, bevel=0)
        for i, (x, z, r) in enumerate(((-0.70, 0.74, 0.5), (-0.60, 0.86, 1.8), (-0.24, 0.90, 2.5))):
            m.tube([(x, 0.034, z), (x + math.sin(r) * 0.19, 0.036, z + math.cos(r) * 0.19)], 0.036, ("#d9b27c", TIMBER)[i % 2], seg(m, 7, 5, 3), caps="rings", lump=0.2, seed=i, end="#e2bf8a")
    pennant(m, 0.96, -0.03, 0.62, 1.30, 0.30, 0.18, r=0.020)
    lantern(m, (-X + 0.10, 0.74, cz + Z + 0.03), 1.5, 0.05)
    m.meta = dict(smoke=None, fire=None, r=1.08, h=1.50)
    return m


def handcart(m):
    """A handcart heaped with sheaves."""
    lod = m.lod
    for s in (-1, 1):
        ring = [(s * 0.215, 0.145 + math.sin(b) * 0.138, math.cos(b) * 0.138) for b in np.linspace(0, TAU, seg(m, 23, 13, 7))]
        m.tube(ring, 0.020, TIMBER2, seg(m, 7, 4, 3), caps=None)
        m.tube([(s * 0.195, 0.145, 0), (s * 0.235, 0.145, 0)], 0.034, TIMBER, seg(m, 8, 5, 3), caps="flat")
        for k in range(3 if lod < 2 else 0):
            c, d = math.cos(k * 1.047) * 0.13, math.sin(k * 1.047) * 0.13
            m.tube([(s * 0.215, 0.145 - d, -c), (s * 0.215, 0.145 + d, c)], 0.011, TIMBER, 5, caps=None)
        pole(m, (s * 0.13, 0.215, -0.26), (s * 0.10, 0.10, 0.56), 0.017, 3 + s)
        m.box((0.018, 0.13, 0.46), "#a47347", (s * 0.17, 0.29, 0), (0, 0, -s * 0.18), seed=4 + s, wob=0.004)
    m.tube([(-0.25, 0.145, 0), (0.25, 0.145, 0)], 0.016, BARK, seg(m, 6, 4, 3), caps="flat")
    m.box((0.33, 0.02, 0.52), "#8f6540", (0, 0.225, 0), seed=2)
    for z, h in ((-0.24, 0.17), (0.24, 0.115)):
        m.box((0.35, h, 0.017), "#97693f", (0, 0.235 + h / 2, z), (0.10 if z > 0 else -0.10, 0, 0), seed=11, bevel=0.2)
    for i in range(seg(m, 7, 5, 3)):
        q, up = i % 3 - 1, i // 3
        sheaf(m, (q * 0.10 + up * 0.03, 0.275 + up * 0.085, -0.17 - up * 0.05), (q * 0.105 - up * 0.02, 0.285 + up * 0.085, 0.17 + up * 0.055), 0.057, i, ("#ead07c", "#dfc06a", "#f0da92")[i % 3])


def scarecrow(m):
    """In somebody's old clothes."""
    m.tube([(0, -0.03, 0), (0.01, 0.62, 0)], 0.017, TIMBER2, seg(m, 6, 5, 3), caps="round", seed=2)
    m.tube([(-0.27, 0.45, 0.012), (0.27, 0.47, 0.012)], 0.014, TIMBER2, seg(m, 6, 5, 3), caps="round", seed=3)
    m.lathe([(0.13, 0.20), (0.105, 0.33), (0.085, 0.46), (0.03, 0.51)], WHITE, seg(m, 14, 8, 5), K_CLOTH, 1, lump=0.02, seed=4)
    for s in (-1, 1):
        m.tube([(s * 0.05, 0.465, 0.01), (s * 0.20, 0.468, 0.012)], [0.045, 0.036], WHITE, seg(m, 9, 6, 4), K_CLOTH, 1, caps=None, lump=0.15, seed=5)
        m.tube([(s * 0.19, 0.468, 0.012), (s * 0.265, 0.455, 0.012)], [0.026, 0.045], "#e3c66e", seg(m, 9, 5, 4), K_STRAW, caps="flat")
    V, F = icosphere(2 if m.lod == 0 else 1)
    with m.at((0.01, 0.575, 0.0)):
        m.add(V * A([0.062, 0.068, 0.06]), F, V[:, :2] * 0.3, "#d9bd84", K_CLOTH)
        for s in (-1, 1):
            m.add(V * 0.009 + A([s * 0.022, 0.012, 0.056]), F, V[:, :2] * 0, INKY)
    m.lathe([(0.125, 0.60), (0.12, 0.612), (0.052, 0.62), (0.04, 0.68), (0.0, 0.70)], "#d9b75f", seg(m, 14, 8, 5), K_STRAW, lump=0.012, seed=2)


def farm(lod):
    """The granary: a fat jar of a house up on boulders, out of the mice's reach, with a hay rick, a handcart and a scarecrow."""
    m = Model(lod)
    cx, cz, R, fl, h = -0.20, -0.24, 0.55, 0.13, 0.70
    with m.at((cx, 0, cz)):
        w = Wall(m, R, R, R, h, lean=-0.10, y0=fl, bulge=0.085).build(23, skirt="#d0a67a")
        m.lathe([(0.02, fl - 0.025), (R * 0.6, fl - 0.03), (R - 0.10, fl - 0.02), (R - 0.085, fl + 0.03)][::-1], "#a98560", seg(m, 26, 14, 8), K_DAUB)
        w.zigzag(0.43, 0.042, 0.046, 13, seed=2)
        for i in range(5):  # what it stands on
            b = i / 5 * TAU + 0.63
            m.rock((math.sin(b) * 0.47, 0.085, math.cos(b) * 0.47), (0.155, 0.145, 0.135), 210 + i, GREYS[i % 5], ry=b, sub=seg(m, 2, 1, 0))
            r = R + 0.045
            pole(m, (math.sin(b) * (r - 0.02), 0.17, math.cos(b) * (r - 0.02)), (math.sin(b) * (r - 0.005), fl + h + 0.02, math.cos(b) * (r - 0.005)), 0.040, 30 + i, caps=None, ties=(0.62,), lump=0.2)
        if lod < 2:  # a rope drawn round its middle
            q = np.linspace(0, 1, seg(m, 60, 26, 9) + 1)
            for j in range(seg(m, 2, 1, 0)):
                m.tube(w.at(q, 0.27 + j * 0.022 + 0.006 * np.sin(q * TAU * 5), 0.012), 0.0095, CORD, seg(m, 5, 4, 3), caps=None)
        surf, width, slope = turned(cone(0.755, 0.765, 0.17, 1.60, -0.34))
        thatch(m, surf, width, slope, 91, th=0.09, tufts=1.0, hem=1.2)
        surf, width, slope = turned(cone(0.36, 1.42, 0.10, 1.72, 0.0))
        thatch(m, surf, width, slope, 93, th=0.05, tufts=0.6, hem=0.8, top=0.7)
        cap(m, 1.55, 0.245, 0.36)
        m.lathe([(0.045, 1.89), (0.052, 1.92), (0.030, 1.96), (0, 1.975)], "#e0a83a", seg(m, 10, 7, 4), K_WOOD)
        # a window under an awning, and the door in front with planks up to it
        for i, q in enumerate((0.80, 0.20)):
            with m.at(tuple(w.at(q, 0.47, 0.012)), ry=w.face(q)):
                pane(m, 0.24, 0.17, seed=4 + i)
                awning(m, 0.33, 0.13, 0.075, 2 + i, y=0.135, z=0.012, scallops=5)
        with m.at(tuple(w.at(0.0, 0.02, 0.085)), ry=w.face(0.0), rx=0.13):
            m.box((0.33, 0.52, 0.13), PLASTER, (0, 0.25, -0.068), kind=K_DAUB, bevel=0.1, seed=3)
            planked(m, 0.27, 0.50, 0.030, n=4, arch=0.25, seed=6)
            jambs(m, 0.27, 0.50, 0.034, 0.024, seed=7)
            for i in range(3 if lod < 2 else 1):
                m.box((0.075, 0.022, 0.40), ("#a87950", "#97693f")[i % 2], ((i - 1) * 0.082, -0.045, 0.21), (0.30, 0, 0), seed=i, wob=0.004)
    # the rick
    with m.at((0.70, 0, -0.60)):
        surf, width, slope = turned(dome(0.30, 0.03, 0.66, 0.85, 1.0))
        thatch(m, surf, width, slope, 95, pal=("#f2dc8c", "#d3b45e"), th=0.05, tufts=1.6, hem=1.0, top=0.9)
        pole(m, (0, 0.62, 0), (0.012, 0.86, 0.004), 0.017, 4)
    with m.at((0.55, 0, 0.36), ry=0.42):
        handcart(m)
    if lod < 2:
        with m.at((-0.76, 0, 0.66), ry=0.35):
            scarecrow(m)
        rail(m, [(-0.98, 0.98), (-0.40, 1.02)], 0.24, 3)
        rail(m, [(0.30, 1.02), (0.98, 0.94)], 0.24, 5)
        rail(m, [(-1.02, -0.3), (-1.0, -0.98), (-0.45, -1.04)], 0.24, 7)
        basket(m, 0.10, 0.52, 0.10, 0.10, "grain", seed=2)
        sack(m, -0.46, 0.46, 1.05, 3)
        sack(m, -0.60, 0.38, 0.95, 4, 1.2)
        lantern(m, (0.02, 0.74, 0.40), 1.5, 0.05)
        pot(m, 0.42, -0.86, 1.2, CLAY2, 3, pattern=2)
        m.tube([(-0.98, 0.0, 0.10), (-0.83, 0.72, -0.02)], 0.012, ASH, seg(m, 6, 4, 3), caps="round")
    m.meta = dict(smoke=None, fire=None, r=1.05, h=1.98)
    return m


def runner(m, skin, x0, x1, *, low=-0.05, tails=0, seed=0):
    """A long strip of dyed cloth, striped, thrown right over a roof whose long sides face ±z."""
    q = np.linspace(-0.5, 0.5, 241)
    P0 = skin(q % 1, q * 0 + 0.02)
    lift = (0.030, 0.034, 0.050)[m.lod]
    n, k = seg(m, 10, 5, 1), seg(m, 12, 6, 2)
    x, t = np.linspace(x0, x1, n + 1), np.linspace(0, 1, k + 1)
    front = np.abs(q) < 0.25
    i = np.argsort(P0[front][:, 0])
    uf = np.interp(x, P0[front][i, 0], q[front][i])
    q2 = np.linspace(0.25, 0.75, 241)
    P1 = skin(q2, q2 * 0 + 0.02)
    i = np.argsort(P1[:, 0])
    ub = np.interp(x, P1[i, 0], q2[i])
    ply = 0.006 * np.sin(np.linspace(0, 1, n + 1) * 14 + seed) * (m.lod == 0)
    rows = [skin(uf % 1, x * 0 + low + (1 - low) * f + (0.04 * np.abs(x - x.mean()) / (x1 - x0) if f == 0 else 0), lift + ply * (1 - f)) for f in t]
    rows += [skin(ub, x * 0 + 1 - (1 - low) * f, lift + ply * f) for f in t]
    P = A(rows)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P.mean(1), axis=0), axis=1))])
    stripes = 1 if m.lod == 2 else 5
    for j in range(stripes):
        c = slice(j * n // stripes, (j + 1) * n // stripes + 1)
        for fl in (False, True):
            m.grid(P[:, c], np.stack(np.broadcast_arrays(x[c] * 4, s[:, None] * 4), -1), A(rgb(DYE if j % 2 == 0 else "#8d9cab")) * (0.7 if fl else 1), K_CLOTH, 1, 75, flip=fl)


def fish(lod):
    """The fishers' house: on stilts over the shallows, striped cloth thrown over its straw, the catch hung out to dry, a boat below."""
    m = Model(lod)
    fl, w, d, h = 0.36, 0.47, 0.35, 0.50
    cx, cz = -0.10, -0.22
    X, Z = 0.64, 0.52
    with m.at((cx, 0, cz)):
        # stilts, each with a pair of braces, and the deck
        for i, (sx, sz) in enumerate(((1, 1), (-1, 1), (1, -1), (-1, -1))):
            p = A([sx * X, 0, sz * Z])
            pole(m, p * [1.08, 0, 1.08] - [0, 0.08, 0], p + [0, fl, 0], 0.050, 10 + i, caps=None, ties=(0.86,), lump=0.22)
            if lod < 2:
                pole(m, p * 1.05 + [0, 0.10, 0], p * [0.60, 0, 1] + [0, fl - 0.03, 0], 0.026, 20 + i, caps=None)
                pole(m, p * 1.05 + [0, 0.10, 0], p * [1, 0, 0.52] + [0, fl - 0.03, 0], 0.026, 24 + i, caps=None)
        for s in (-1, 1):
            pole(m, (-X - 0.13, fl - 0.025, s * Z), (X + 0.13, fl - 0.02, s * Z), 0.036, 30 + s)
            pole(m, (s * X, fl - 0.055, -Z - 0.12), (s * X, fl - 0.055, Z + 0.13), 0.034, 33 + s)
        n = seg(m, 15, 7, 2)
        for i in range(n):
            q = (2 * X + 0.16) / n
            m.box((q * 0.94, 0.034, 2 * Z + 0.12 + 0.05 * ((i * 7) % 3 - 1)), ("#a87950", "#97693f", "#b38658")[i % 3], (-X - 0.08 + (i + 0.5) * q, fl + 0.022, 0), seed=i, wob=0.005, bevel=0.15)
        y = fl + 0.038
        with m.at((0, 0, -0.10)):
            wl = Wall(m, w, d, 0.13, h, lean=0.02, y0=y).build(29)
            wl.zigzag(0.20, 0.036, 0.042, 17, seed=3)
            if lod < 2:
                wl.zigzag(0.315, 0.018, 0.018, 5, q0=0.10, q1=0.30, seed=5)
            surf, width, slope = turned(cone(0.525, y + h - 0.055, 0.035, y + h + 0.60, 0.22), 0.225, hip=0.0)
            skin = thatch(m, surf, width, slope, 101, th=0.085, tufts=1.0, hem=1.15, top=0.7)
            top = y + h + 0.60
            m.tube([(-0.25, top + 0.02, 0), (0, top + 0.006, 0), (0.25, top + 0.02, 0)], 0.050, "#e6ba6a", seg(m, 10, 7, 4), K_STRAW, caps="flat", lump=0.15, seed=3)
            for s in (-1, 1):  # crossed poles nosing out at the ends
                for e in (-1, 1):
                    pole(m, (s * 0.265, top - 0.20, e * 0.15), (s * 0.335, top + 0.20, -e * 0.075), 0.026, 40 + s + e * 3)
                lash(m, (s * 0.305, top + 0.055, 0), (s * 0.15, 1, 0), 0.046, 3, s + 2, 0.010)
            runner(m, skin, -0.215, -0.055, seed=1)
            runner(m, skin, 0.075, 0.215, low=0.16, seed=4)
            for i, q in enumerate((0.145, 0.855, 0.355, 0.645)):
                pole(m, wl.at(q, 0, 0.030), wl.at(q, h, 0.030), 0.038, 46 + i, caps=None, ties=(0.45,), lump=0.2)
            zf = d + 0.022
            with m.at((-0.04, y, zf)):
                planked(m, 0.23, 0.41, 0.012, n=4, seed=8)
                jambs(m, 0.23, 0.41, 0.020, 0.021, seed=9)
                lantern(m, (0.135, 0.44, 0.075), 1.4, 0.05)
            with m.at((0.24, y + 0.31, zf)):
                pane(m, 0.12, 0.13, seed=3)
            flat = lambda q, yy, off: np.stack(np.broadcast_arrays(A(q, float), yy, zf + 0.03 + off), -1)
            fringe(m, flat, -0.42, -0.20, y + 0.28, y + 0.46, 3, both=True)
            back = lambda q, yy, off: np.stack(np.broadcast_arrays(-A(q, float), yy, -zf - 0.03 - off), -1)
            fringe(m, back, -0.34, 0.30, y + 0.24, y + 0.47, 7, both=True)
            for s in (-1, 1):
                with m.at((s * (w + 0.018), y + 0.30, 0), ry=s * math.pi / 2):
                    pane(m, 0.18, 0.14, seed=5 + s)
            # the frame with a net on it, against the side wall
            if lod == 0:
                with m.at((w + 0.12, y, -0.02), ry=math.pi / 2):
                    for s in (-1, 1):
                        pole(m, (s * 0.15, 0, 0.02), (s * 0.15, 0.29, -0.02), 0.013, 3 + s)
                    for yy in (0.06, 0.26):
                        pole(m, (-0.18, yy, 0), (0.18, yy, 0), 0.011, 7)
                    for i in range(8):
                        q = -0.14 + i * 0.04
                        m.tube([(q, 0.25, 0.0), (q + 0.05 * (1 - 2 * (i % 2)) * 0, 0.07, 0.01)], 0.0032, ROPE, 3, caps=None)
                    for i in range(5):
                        m.tube([(-0.15, 0.09 + i * 0.036, 0.006), (0, 0.080 + i * 0.036, 0.016), (0.15, 0.09 + i * 0.036, 0.006)], 0.0032, ROPE, 3, caps=None)
        # on the deck and hung from its edge
        ladder(m, (-0.05, 0.0, Z + 0.32), (-0.05, fl + 0.03, Z + 0.06), 0.20, 4)
        if lod < 2:
            basket(m, 0.25, Z - 0.09, 0.10, 0.12, "fish", y=y, seed=2)
            basket(m, 0.45, Z - 0.13, 0.085, 0.09, "fish", y=y, seed=5)
            pot(m, -0.48, Z - 0.12, 0.9, CLAY2, 3, y=y, pattern=3)
            for i, x in enumerate((-0.44, -0.36, 0.30, 0.39, 0.48) if lod == 0 else (-0.40, 0.40)):
                fishes(m, x, fl - 0.035, Z + 0.05, 0.17, i)
    # the rack of drying fish, and the boat
    if lod < 2:
        basket(m, 0.46, 0.74, 0.11, 0.12, "fish", seed=7)
    with m.at((0.88, 0, -0.10), ry=-0.12):
        for z in (-0.34, 0.34):
            for s in (-1, 1):
                pole(m, (s * 0.15, -0.03, z), (-s * 0.035, 0.68, z), 0.021, s + 3)
            lash(m, (0, 0.585, z), (0, 1, 0), 0.030, 3, 2, 0.007)
        for yy, x in ((0.595, 0.0), (0.37, 0.085), (0.37, -0.085)):
            pole(m, (x, yy, -0.44), (x, yy, 0.44), 0.013, 4)
            for i in range(seg(m, 6, 4, 0)):
                fishes(m, x, yy - 0.030, -0.27 + i * 0.54 / seg(m, 5, 3, 1), 0.17, i + round(x * 40), 1.57)
    canoe(m, (-0.42, 0.0, 0.76), 0.18)
    m.meta = dict(smoke=[cx, fl + h + 0.75, cz - 0.1], fire=None, r=1.05, h=1.68)
    return m


def shrine(lod):
    """A round house of the spirit: a crystal on an altar in a glowing arch, a greater one over the roof, old carved stones about it."""
    m = Model(lod)
    pale = ("#bcb9ab", "#aaa79a", "#c8c4b4", "#a19f94", "#b4b19f")
    cz, R, fl, h = -0.20, 0.50, 0.13, 0.66
    n = seg(m, 30, 16, 9)

    def slab_round(r, y0, y1, z, col, sx=1.0):
        m.lathe([(r * 1.02, y0), (r * 1.02, y1 - 0.020), (r * 0.985, y1), (r * 0.6, y1 + 0.001), (0, y1 + 0.001)], lambda P: rgb(col) * (1 + 0.10 * vnoise(P, 6, 4))[..., None], n, K_STONE, crease=28, uvrep=6, warp=lambda P: P * [sx, 1, 1] + [0, 0, z])
    slab_round(0.80, -0.03, 0.065, 0.02, pale[1])
    slab_round(0.70, 0.05, fl, -0.05, pale[2])
    slab_round(0.27, 0.12, 0.195, 0.42, pale[0], 1.15)
    if lod == 0:  # joints between the paving stones
        for i in range(11):
            a = -1.75 + i * 0.35
            p = A([math.sin(a), 0, math.cos(a)])
            m.tube([p * 0.805 + [0, 0.062, 0.02], p * 0.72 + [0, 0.066, 0.02]], 0.006, "#6f6c62", 3, K_PLAIN, caps=None)
            m.tube([p * 0.818 + [0, -0.02, 0.02], p * 0.818 + [0, 0.05, 0.02]], 0.006, "#6f6c62", 3, K_PLAIN, caps=None)
    with m.at((0, 0, cz)):
        w = Wall(m, R, R, R, h, lean=0.03, y0=fl).build(31)
        for i, y in enumerate((0.14, 0.30, 0.46)):
            w.zigzag(y, 0.038, 0.050, 11, q0=0.115, q1=0.885, seed=2 + i)
        w.band(h - 0.10, h, 0.012)
        surf, width, slope = turned(cone(0.72, 0.735, 0.10, 1.42, 0.08))
        thatch(m, surf, width, slope, 111, th=0.095, tufts=1.0, hem=1.2, warp=brow(0.70, 0.12, 0.34, 0.70, 0.45))
        topknot(m, 0, 1.42, 0, 0.10, 3, 0.07, 34)
        for i, q in enumerate((0.125, -0.125, 0.31, -0.31, 0.5)):
            pole(m, w.at(q, 0, 0.055) - [0, 0.06, 0], w.at(q, h, 0.040), 0.050, 50 + i, caps=None, ties=(0.62,), lump=0.22)
            if lod < 2:  # ribbons tied on by the faithful
                with m.at(tuple(w.at(q, h * 0.56, 0.112)), ry=w.face(q)):
                    for s in (-1, 1):
                        x = A([[-0.012, 0.012], [-0.016 + s * 0.02, 0.012 + s * 0.02], [-0.014 + s * 0.028, 0.016 + s * 0.030]])
                        P = np.stack([x, A([[0, 0], [-0.09, -0.09], [-0.17, -0.185]]), A([[0, 0], [0.012, 0.012], [0.004, 0.006]])], -1)
                        for f in (False, True):
                            m.grid(P, P[..., :2] * 4, DYE, K_CLOTH, 1, 80, flip=f)
        # the arch: a deep blue-green hollow with a rim of cut stone and rays of wood in its head
        k = seg(m, 12, 6, 4)
        x = np.linspace(-1, 1, k + 1)
        W, H0, Hh = 0.200, 0.31, 0.20
        top = H0 + Hh * np.sqrt(np.clip(1 - x * x, 0, 1))
        f = np.linspace(0, 1, 5)[:, None]
        P = w.at((x[None] * W / w.per) % 1, f * top[None], 0.012)
        glow = np.exp(-((x[None] * 0.9) ** 2 + ((f * top[None] - 0.24) / 0.28) ** 2))
        m.grid(P, P[..., :2], mix("#1f4a55", "#8be6e0", np.clip(glow, 0, 1)), K_PLAIN, 0, 80)
        b = np.linspace(0, math.pi, seg(m, 11, 7, 4))
        path = np.concatenate([[(1, 0.0)], [(1, 0.16)], np.stack([np.cos(b), H0 / 1.0 + Hh * np.sin(b)], 1), [(-1, 0.16)], [(-1, 0.0)]])
        Q = w.at((path[:, 0] * W / w.per) % 1, path[:, 1], 0.030)
        for i in range(len(Q) - 1):
            a, c = Q[i], Q[i + 1]
            m.tube([a + (c - a) * 0.03, c - (c - a) * 0.03], 0.036, pale[i % 5], seg(m, 8, 5, 4), K_STONE, caps="flat" if lod else "round", lump=0.12, seed=i)
        if lod == 0:
            c = w.at(A([0.0]), A([H0 + 0.01]), 0.020)[0]
            for i in range(7):
                a = (i + 0.5) / 7 * math.pi
                e = w.at(A([math.cos(a) * W * 0.90 / w.per]) % 1, A([H0 + Hh * 0.88 * math.sin(a)]), 0.020)[0]
                m.tube([c + (e - c) * 0.30, e], [0.010, 0.016], TIMBER, 5, caps="round", seed=i)
    # the altar and what is left on the steps
    az = 0.44
    m.lathe([(0.120, 0.19), (0.128, 0.215), (0.112, 0.235), (0.112, 0.275), (0.135, 0.300), (0.138, 0.322), (0.118, 0.325), (0.10, 0.305), (0, 0.300)], "#cbc6b6", seg(m, 20, 11, 6), K_STONE, crease=40, lump=0.005, seed=2, warp=lambda P: P + [0, 0, az])
    if lod < 2:
        m.tube([(0, 0.243, az), (0, 0.268, az)], 0.1165, WHITE, seg(m, 20, 11, 6), K_RUNE, 1, caps="flat")
        for i in range(9 if lod == 0 else 4):
            a = (-1.35, 1.35, -1.0, 1.05, -0.62, 0.66, -1.7, 1.75, 0.3)[i]
            r, y = (0.68, 0.065) if i % 2 == 0 else (0.62, 0.065)
            x, z, hh = math.sin(a) * r, 0.02 + math.cos(a) * r, 0.05 + 0.02 * (i % 3)
            y = fl if math.hypot(x, z + 0.05) < 0.66 else y
            m.tube([(x, y - 0.01, z), (x, y + hh, z)], 0.016, "#f1e6c8", seg(m, 7, 5, 3), K_PLAIN, caps="round", seed=i)
            m.lathe([(0.001, y + hh + 0.006), (0.0125, y + hh + 0.02), (0.007, y + hh + 0.04), (0, y + hh + 0.060)], "#ffb648", 6, K_GLOW, uvrep=1, warp=lambda P, x=x, z=z: P + [x, 0, z])
        basket(m, 0.42, 0.50, 0.085, 0.075, "fruit", y=fl - 0.065, seed=3)
        pot(m, -0.44, 0.46, 0.75, "#c98b5a", 2, y=fl - 0.065, pattern=1)
    # a stone cup on the roof for the greater crystal
    m.lathe([(0.095, 1.40), (0.135, 1.445), (0.150, 1.50), (0.138, 1.515), (0.11, 1.49), (0, 1.48)], "#b9b5a6", seg(m, 9, 9, 6), K_STONE, crease=30, lump=0.01, seed=4, warp=lambda P: P + [0, 0, cz])
    # the old stones, green with age, a spiral cut in each
    for i, a in enumerate((0.55, 1.18, 1.95, 2.72, -2.72, -1.95, -1.18, -0.55)):
        r, hh = 0.93, (0.30, 0.38, 0.34, 0.42)[i % 4]
        with m.at((math.sin(a) * r, 0, math.cos(a) * r), ry=a, rx=0.05 * (-1) ** i, rz=0.05 * math.sin(i * 2.2)):
            monolith(m, hh, 0.105, 0.085, 640 + i, mossy=0.80)
            spiral(m, hh * 0.56, 0.058, 0.090, 2.0, (-1) ** i)
    if lod < 2:
        for i, (x, z, c) in enumerate(((-0.80, 0.62, "#f3eef7"), (0.80, 0.62, "#e98f6a"), (-0.98, -0.10, "#e98f6a"), (0.99, -0.06, "#f3eef7"), (0.2, -1.0, "#f3eef7"))):
            plants(m, x, z, 0.08, 10, 5 + i, bloom=c)
    m.meta = dict(smoke=None, fire=None, crystals=[[0, 0.50, az, 1.15], [0, 1.68, cz, 1.4]], r=1.08, h=1.75)
    return m


def ball(m, r):
    """A ball of rags, sewn from six gores."""
    n, k = seg(m, 5, 3, 2), seg(m, 14, 8, 5)
    v = np.linspace(-math.pi / 2, math.pi / 2, k + 1)[:, None]
    for i in range(6):
        b = np.linspace(i / 6, (i + 1) / 6, n + 1)[None] * TAU
        fat = 1 - 0.035 * (np.abs(np.linspace(-1, 1, n + 1))[None] ** 4) * (m.lod == 0)
        P = np.stack(np.broadcast_arrays(np.sin(b) * np.cos(v) * r * fat, np.sin(v) * r * fat, np.cos(b) * np.cos(v) * r * fat), -1)
        m.grid(P, np.stack(np.broadcast_arrays(b * 0.3, v * 0.3), -1), CREAM if i % 2 else WHITE, K_CLOTH, 1 - i % 2, 80)


def bunting(m, path, size=0.07, every=1):
    """Little flags of all colours along a line."""
    path = A(path)
    m.tube(path, 0.0045, ROPE, seg(m, 4, 3, 3), caps=None)
    for i in range(1, len(path) - 1, every) if m.lod < 2 else ():
        d = path[i + 1] - path[i - 1]
        d /= np.linalg.norm(d)
        q = path[i]
        for fl in (1, -1):
            m.add(A([q - d * size * 0.45, q + d * size * 0.45, q - [0, size, 0]]), [(0, 2, 1)[::fl]], A([(0, 0), (0.1, 0), (0.05, 0.15)]), (WHITE, CREAM, "#e0a83a", WHITE, "#d8674a")[i // every % 5], K_CLOTH, 1 if i // every % 5 in (0, 3) else 0)


def toy(m, x, z, ry, s=1.0, seed=0):
    """A little beast whittled from a stick."""
    with m.at((x, 0, z), ry=ry, s=s):
        c = "#b07a48" if seed % 2 else "#9a6438"
        m.tube([(0, 0.105, -0.075), (0, 0.110, 0.0), (0, 0.112, 0.065)], [0.034, 0.038, 0.033], c, seg(m, 9, 6, 4), caps="round")
        m.tube([(0, 0.125, 0.06), (0, 0.165, 0.095)], [0.024, 0.021], c, seg(m, 7, 5, 3), caps="round")
        m.tube([(0, 0.178, 0.085), (0, 0.168, 0.145)], [0.026, 0.017], c, seg(m, 7, 5, 3), caps="round")
        for sx in (-1, 1):
            for sz in (-1, 1):
                m.tube([(sx * 0.020, 0.095, sz * 0.055), (sx * 0.026, -0.005, sz * 0.066)], [0.013, 0.011], c, seg(m, 6, 4, 3), caps="round")
            if m.lod == 0:
                m.tube([(sx * 0.012, 0.195, 0.08), (sx * 0.030, 0.225, 0.065)], [0.009, 0.004], c, 5, caps="round")


def nursery(lod):
    """Where the village's children play: a round house with a roof striped like a great top, a swing, a see-saw and whittled beasts."""
    m = Model(lod)
    cx, cz, R, h = -0.24, -0.28, 0.49, 0.58
    with m.at((cx, 0, cz), ry=0.30):
        w = Wall(m, R, R, R, h, lean=0.045).build(37)
        w.zigzag(0.33, 0.034, 0.050, 13, seed=2)
        surf, width, slope = turned(cone(0.71, 0.60, 0.035, 1.50, 0.26))
        thatch(m, surf, width, slope, 121, th=0.085, tufts=0.8, hem=1.2, dyed=(7, 0.48))
        pole(m, (0, 1.42, 0), (0.008, 1.66, 0), 0.036, 5)
        lash(m, (0, 1.525, 0), (0, 1, 0), 0.046, 4, 3, 0.012)
        for i, q in enumerate((0.105, -0.105, 0.26, -0.26, 0.42, -0.42)):
            pole(m, w.at(q, 0, 0.055) - [0, 0.04, 0], w.at(q, h + 0.03, 0.050), 0.040, 50 + i, caps=None, ties=(0.55,), lump=0.2)
        # the way in, a curtain drawn aside, and a ramp for small feet
        w.way_in(0.30, 0.47, arch=0.45)
        with m.at((0, 0, R + 0.035)):
            jambs(m, 0.30, 0.45, 0.02, 0.025, seed=6)
            with m.at((0.05, 0, 0.012)):
                drape(m, 0.22, 0.44, 0.0, 1, seed=4, tie=0.58)
            for i in range(4 if lod < 2 else 1):
                m.box((0.33 if lod < 2 else 0.33, 0.022, 0.082 if lod < 2 else 0.34), ("#b07d4e", "#97693f", "#bd8b5a")[i % 3], (0.006 * (i % 2), 0.030 - i * 0.008, 0.10 + i * 0.088), (0.08, 0, 0), seed=i, wob=0.004)
        for i, q in enumerate((0.185, -0.185, 0.5)):
            with m.at(tuple(w.at(q, 0.36, 0.010)), ry=w.face(q)):
                pane(m, 0.17, 0.15, seed=3 + i)
        b = np.linspace(-1.75, 1.75, seg(m, 40, 20, 6))
        bunting(m, np.stack([np.sin(b) * 0.665, 0.555 - 0.022 * np.abs(np.sin(b * 6)), np.cos(b) * 0.665], 1), 0.075, 2)
        a = 0.93
        e = A([math.sin(a) * 1.18, 0.62, math.cos(a) * 1.18])
        pole(m, e * [1, 0, 1] - [0, 0.03, 0], e + [0, 0.03, 0], 0.018, 4)
        s0 = A([math.sin(a) * 0.66, 0.70, math.cos(a) * 0.66])
        bunting(m, arc(s0, e, 9, (0, -0.05, 0)), 0.075)
    # the swing: two lashed A-frames, a branch across, a plank on ropes
    with m.at((0.70, 0, -0.34), ry=-0.70):
        for s in (-1, 1):
            for z in (-1, 1):
                m.tube([(s * 0.44, -0.03, z * 0.25), (s * 0.375, 0.42, z * 0.115), (s * 0.33, 0.90, -z * 0.045)], [0.030, 0.026, 0.021], BARK if z > 0 else OAK, seg(m, 8, 5, 3), caps="round", lump=0.13, seed=s * 3 + z)
            m.tube([(s * 0.335, 0.835, 0), (s * 0.332, 0.885, 0)], 0.044, ROPE, seg(m, 8, 5, 3), caps=None)
        m.tube([(-0.50, 0.835, 0), (-0.1, 0.862, 0.004), (0.2, 0.858, 0), (0.52, 0.845, 0)], [0.024, 0.031, 0.030, 0.022], ASH, seg(m, 9, 5, 3), caps="rings", lump=0.12, seed=6)
        tilt = 0.20
        seat = A([0, 0.30, tilt])
        for s in (-1, 1):
            m.tube([(s * 0.135, 0.845, 0.0), (s * 0.13, 0.31, tilt)], 0.0075, "#d8c08c", seg(m, 5, 4, 3), caps=None)
        m.box((0.32, 0.024, 0.115), PALE, seat, (0.35, 0, 0), seed=7, wob=0.004)
        # rags tied along the branch
        for i, x in enumerate((-0.27, -0.21, 0.24, 0.29)):
            for fl in (False, True):
                m.grid(A([[(x - 0.02, 0.835, 0.03), (x + 0.02, 0.835, 0.03)], [(x - 0.026, 0.76, 0.045), (x + 0.012, 0.755, 0.036)], [(x - 0.012, 0.69, 0.034), (x + 0.018, 0.70, 0.044)]]), A([[(0, 0), (0.1, 0)], [(0, 0.2), (0.1, 0.2)], [(0, 0.4), (0.1, 0.4)]]), WHITE if i % 2 else CREAM, K_CLOTH, i % 2, flip=fl)
    # a carved ram on rockers
    with m.at((0.52, 0, 0.42), ry=0.55):
        for s in (-1, 1):
            m.tube([(s * 0.085, 0.085, -0.25), (s * 0.085, 0.022, -0.10), (s * 0.085, 0.022, 0.10), (s * 0.085, 0.085, 0.25)], 0.017, OAK, seg(m, 7, 5, 3), caps="round")
            for z in (-0.105, 0.105):
                m.tube([(s * 0.085, 0.035, z * 1.05), (s * 0.052, 0.21, z)], [0.017, 0.021], PALE, seg(m, 7, 5, 3), caps=None)
        m.tube([(0, 0.225, -0.175), (0, 0.250, -0.06), (0, 0.248, 0.07), (0, 0.262, 0.16)], [0.054, 0.080, 0.078, 0.058], PALE, seg(m, 13, 8, 5), caps="round")
        m.lathe([(0.0865, -0.07), (0.0905, -0.055), (0.0905, 0.055), (0.0865, 0.07)], WHITE, seg(m, 14, 8, 5), K_CLOTH, 1, warp=lambda P: np.stack([P[..., 0], P[..., 2] * 0.97 + 0.250, P[..., 1]], -1))
        head(m, "ram", (0, 0.255, 0.175), 0.18)
        m.tube([(-0.105, 0.36, 0.165), (0.105, 0.36, 0.165)], 0.010, OAK, 6, caps="round")
    # a see-saw over a log
    with m.at((-0.50, 0, 0.76), ry=-0.25):
        m.tube([(0, 0.07, -0.15), (0, 0.07, 0.15)], 0.078, BARK, seg(m, 12, 7, 4), caps="rings", lump=0.12, seed=4)
        m.box((0.92, 0.028, 0.115), ASH, (0, 0.166, 0), (0, 0, 0.17), seed=9, wob=0.005)
        for s in (-1, 1):
            m.tube([(s * 0.325 , 0.18 + s * 0.055, -0.05), (s * 0.325, 0.27 + s * 0.055, -0.05), (s * 0.325, 0.27 + s * 0.055, 0.05), (s * 0.325, 0.18 + s * 0.055, 0.05)], 0.009, OAK, 5, caps=None)
    toy(m, -0.94, 0.26, 0.7, 1.15, 1)
    toy(m, 0.10, 0.76, -0.9, 0.95, 2)
    if lod < 2:
        toy(m, -0.86, 0.46, 2.2, 0.85, 3)
        with m.at((0.26, 0.068, 0.86), rz=0.5, rx=0.4):
            ball(m, 0.068)
        rail(m, [(-1.0, -0.20), (-0.98, -0.94), (-0.30, -1.02)], 0.22, 4, gap=0.34)
        rail(m, [(0.42, -1.02), (0.98, -0.96), (1.04, -0.44)], 0.22, 6, gap=0.34)
        stool(m, 0.86, 0.12, h=0.10, r=0.06, seed=5)
        plants(m, 0.93, 0.62, 0.10, 9, 8, bloom="#e88a7a")
        plants(m, -0.98, 0.02, 0.09, 8, 6, bloom="#e9d28a")
    m.meta = dict(smoke=None, fire=None, r=1.0, h=1.66)
    return m


def fruit(m, x0, x1, z0, z1, y, seed=0, r=0.034):
    """A heap of apples and gourds filling a box."""
    R = np.random.default_rng(seed)
    n = seg(m, 46, 16, 0)
    V, F = icosphere(1)
    for i in range(n):
        u, v = R.random(), R.random()
        up = 0.05 * (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 2) * 2
        s = r * R.uniform(0.85, 1.25) * (1 if m.lod == 0 else 1.5)
        with m.at((x0 + (x1 - x0) * u, y + up, z0 + (z1 - z0) * v), s=s):
            m.add(V, F, V[:, :2] * 0, ("#a83c2b", "#b5702f", "#758f39", "#ad8e33", "#952f26")[i % 5], K_PLAIN, 0, 80, N=V)
    if not n:
        m.box((x1 - x0, 0.05, z1 - z0), "#c8683a", ((x0 + x1) / 2, y, (z0 + z1) / 2), kind=K_PLAIN)


def pen(lod):
    """The creature's own place: a tall barn open to the front with a deep bed of straw, a trough of fruit, and a bell at the gate."""
    m = Model(lod)
    # the barn: a wall round three sides, painted inside and out
    w, d, h, cz = 0.66, 0.50, 0.80, -0.50
    with m.at((0, 0, cz)):
        wl = Wall(m, w, d, 0.16, h, lean=0.02)
        q = 0.158
        wl.build(41, part=(q, 1 - q))
        inn = lambda u, y, o: wl.at(u, y, -0.052 - o)
        for i, y in enumerate((0.40, 0.58)):
            wl.zigzag(y, 0.036, 0.044, 14, q0=q + 0.01, q1=0.99 - q, seed=3 + i)
            zigzag(m, inn, q + 0.01, 0.99 - q, y, 0.036, 0.044, 14, seed=5 + i, flip=True)
        y0, H = 0.765, 0.80
        surf, width, slope, half, high = saddleback(0.90, y0, H, (d + 0.13, d + 0.24), -d - 0.20, hip=0.42, c=0.20, k=0.14)
        thatch(m, surf, width, slope, 131, closed=False, th=0.085, tufts=0.9, hem=1.15, inside=0.02, top=0.85)
        over = lambda u, t, off: surf(u, t, A(off) + 0.045)
        thatch(m, over, width, slope, 133, closed=False, th=0.06, tufts=0.9, hem=1.0, top=0.8, t0=0.44)
        yr = float(high(A(1.0)))
        k = np.linspace(0, 1, seg(m, 8, 5, 3))
        zf, zb = d + 0.20, -d - 0.20 + 0.42
        m.tube(np.stack([k * 0, yr + 0.058 - 0.03 * np.sin(k * math.pi), zf + 0.075 + (zb - zf - 0.075) * k], 1), 0.088, "#e6ba6a", seg(m, 11, 7, 5), K_STRAW, caps="round", lump=0.14, seed=6)
        # the front: two great carved posts, a tie beam, and a forked king post under the ridge
        zp = d + 0.045
        inv = lambda y: float(half(A(np.interp(y, high(np.linspace(0, 1, 50)), np.linspace(0, 1, 50)))))
        for s in (-1, 1):
            pole(m, (s * 0.70, -0.05, zp), (s * 0.685, 0.88, zp), 0.068, 60 + s, caps=None, ties=(0.40, 0.62), lump=0.2)
            if lod < 2:
                pole(m, (s * 0.685, 0.60, zp), (s * 0.42, 0.87, zp), 0.030, 64 + s, caps=None)
                pole(m, (s * 0.02, 1.12, zp - 0.01), (s * 0.20, 1.12 + 0.22, zp - 0.01), 0.026, 66 + s, caps=None)
            a, b = A([s * (inv(0.80) - 0.02), 0.775, zp + 0.02]), A([s * 0.02, yr - 0.045, zp + 0.08])
            pole(m, a, b, 0.040, 68 + s)
            pole(m, (s * w * 0.97, 0.80, -d), (s * w * 0.97, 0.80, zp + 0.10), 0.034, 71 + s)
        pole(m, (-0.84, 0.875, zp + 0.01), (0.84, 0.885, zp + 0.01), 0.050, 74, ties=(0.095, 0.905))
        pole(m, (0, 0.89, zp), (0, yr - 0.05, zp), 0.040, 75, caps=None)
        if lod < 2:
            # its sign: a paw, in the tribe's colour
            with m.at((0, 0.685, zp + 0.055), rz=0.03):
                m.box((0.33, 0.27, 0.032), "#d2a56c", seed=3, wob=0.006, bevel=0.25)
                V, F = icosphere(2 if lod == 0 else 1)
                for x, y, a, b in ((0, -0.035, 0.060, 0.050), (-0.076, 0.026, 0.023, 0.031), (-0.028, 0.068, 0.023, 0.032), (0.028, 0.068, 0.023, 0.032), (0.076, 0.026, 0.023, 0.031)):
                    m.add(V * A([a, b, 0.011]) + A([x, y, 0.017]), F, V[:, :2] * 0.1, WHITE, K_WOOD, 1)
                for s in (-1, 1):
                    m.tube([(s * 0.12, 0.13, 0), (s * 0.12, 0.20, -0.02)], 0.0075, ROPE, 5, caps=None)
            for s in (-1, 1):
                lantern(m, (s * 0.52, 0.84, zp + 0.05), 1.5, 0.05)
    # the bed, trodden into a nest

    def bed(P):  # the grain winds round like a nest
        d = np.hypot(P[..., 0], P[..., 2])
        b = np.arctan2(P[..., 0], P[..., 2]) + 2.2 * (1 - d / 0.55)
        return np.stack([np.sin(b) * d, P[..., 1] + 0.012 * np.sin(b * 5 + d * 30) * (d > 0.1), np.cos(b) * d - 0.34], -1)
    m.lathe([(0.54, 0.0), (0.56, 0.06), (0.48, 0.165), (0.36, 0.135), (0.20, 0.09), (0, 0.08)], "#e6cb78", seg(m, 34, 16, 9), K_STRAW, uvrep=8, lump=0.05, seed=4, crease=70, warp=bed)
    if lod == 0:
        R0 = np.random.default_rng(8)
        a, d, w = R0.random(420) * TAU, R0.uniform(0.10, 0.60, 420), 1.25 + R0.normal(0, 0.5, 420)
        L = R0.uniform(0.07, 0.16, 420)
        base = np.stack([np.sin(a) * d, np.where(d > 0.54, 0.015, np.interp(d, [0, 0.2, 0.36, 0.47, 0.54], [0.082, 0.092, 0.137, 0.167, 0.08])), np.cos(a) * d - 0.34], 1)
        tip = base + np.stack([np.sin(a + w) * L, R0.uniform(0.008, 0.045, 420), np.cos(a + w) * L], 1)
        side = np.stack([np.cos(a + w), a * 0, -np.sin(a + w)], 1) * 0.008
        V = np.stack([base - side, base + side, tip], 1).reshape(-1, 3)
        F = np.arange(1260).reshape(-1, 3)
        up = np.cross(V[1::3] - V[::3], V[2::3] - V[::3])[:, 1] < 0
        F[up] = F[up][:, ::-1]
        m.add(V, F, V[:, [0, 2]] * 2, "#ecd487", K_STRAW, crease=10)
    # the yard's fence, open in front, and a bell on its post
    R, gap = 1.06, 0.62
    for s in (-1, 1):
        a = np.linspace(gap if s < 0 else 1.02, 1.62, 4 if s < 0 else 3)
        rail(m, [(s * math.sin(q) * R, math.cos(q) * R) for q in a], 0.34, 5 + s, gap=0.5)
    gx, gz = -math.sin(gap) * R, math.cos(gap) * R
    pole(m, (gx, -0.04, gz), (gx + 0.01, 0.70, gz), 0.040, 81, ties=(0.42,))
    pole(m, (gx - 0.05, 0.63, gz), (gx + 0.24, 0.655, gz + 0.03), 0.024, 82, ties=(0.17,))
    bx, bz = gx + 0.18, gz + 0.022
    m.tube([(bx, 0.645, bz), (bx, 0.575, bz)], 0.008, ROPE, seg(m, 5, 4, 3), caps=None)
    m.lathe([(0.088, 0.405), (0.092, 0.415), (0.070, 0.45), (0.058, 0.515), (0.046, 0.555), (0.018, 0.575), (0, 0.578)], lambda P: rgb("#8f662a") * (0.92 + 0.10 * vnoise(P, 9, 2) + 0.16 * (np.abs(P[..., 1] - 0.452) < 0.006) - 0.18 * (P[..., 1] < 0.418))[..., None], seg(m, 16, 9, 6), K_PLAIN, warp=lambda P: P + [bx, 0, bz])
    m.lathe([(0.0, 0.42), (0.076, 0.41), (0.088, 0.405)], "#6b4a1c", seg(m, 16, 9, 6), K_PLAIN, warp=lambda P: P + [bx, 0, bz])
    if lod == 0:
        m.tube([(bx, 0.45, bz), (bx, 0.385, bz)], [0.007, 0.016], "#8a6428", 6, K_PLAIN, caps="round")
    # a trough of fruit
    with m.at((0.58, 0, 0.60), ry=-0.50):
        for s in (-1, 1):
            m.box((0.56, 0.17, 0.028), ("#a47347", "#97693f")[s > 0], (0, 0.185, s * 0.115), (s * 0.30, 0, 0), seed=3 + s, wob=0.005, bevel=0.15)
            m.box((0.030, 0.19, 0.25), "#8f6540", (s * 0.275, 0.175, 0), seed=6 + s, wob=0.004)
            for e in (-1, 1):
                pole(m, (s * 0.245, -0.03, e * 0.155), (s * 0.245, 0.27, e * 0.085 + e * 0.07), 0.021, 8 + s + e * 2, caps="rings")
        m.box((0.54, 0.02, 0.19), "#7c5636", (0, 0.12, 0), seed=9)
        fruit(m, -0.24, 0.24, -0.095, 0.095, 0.225, 4)
    if lod < 2:
        with m.at((-0.52, 0.108, 0.38), rz=0.4, rx=0.3):
            ball(m, 0.108)
        logs(m, -0.92, -0.62, 3, 0.3, 0.045, ry=1.4, seed=4)
        plants(m, 0.98, -0.72, 0.10, 9, 8, bloom="#e9d28a")
    m.meta = dict(smoke=None, fire=None, r=1.1, h=1.70)
    return m
