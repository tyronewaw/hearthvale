"""The seven homes, each held to its drawing in design/sheets/: a hide tent for one, a tepee, a small and a medium hut, a large house on
stilts, a longhouse and the great lodge.
"""
from __future__ import annotations

from thatching import *  # noqa: F401,F403
from thatching import A, K_CLOTH, K_GLOW, K_HIDE, K_STRAW, K_WICKER, K_WOOD, TAU, Model, Wall, math, np, rgb, seg, vnoise


def sized(m, s):
    """The whole building made smaller or bigger, and what the game knows of it with it."""
    m.parts = [(P * s, *rest) for P, *rest in m.parts]
    m.tops = [P * s for P in m.tops]
    m.meta = {k: [x * s for x in v] if isinstance(v, list) else v * s if v else v for k, v in m.meta.items()}
    return m


def bedroll(m, x, z, ry, r=0.062, L=0.27):
    """A blanket in the tribe's colour, rolled up, the roll showing at its end."""
    with m.at((x, r * 0.94, z), ry=ry):
        n = seg(m, 18, 9, 5)
        m.tube([(-L / 2, 0, 0), (-L * 0.42, 0, 0), (0, -0.003, 0), (L * 0.42, 0, 0), (L / 2, 0, 0)], A([0.90, 1.0, 0.98, 1.0, 0.90]) * r, DYE, n, K_CLOTH, 1, caps="flat", lump=0.05, seed=3)
        if m.lod == 0:
            for s in (-1, 1):  # the spiral
                k = np.linspace(0, TAU * 2.6, 34)
                q = r * (0.86 - 0.80 * k / k[-1])
                m.tube(np.stack([k * 0 + s * (L / 2 + 0.001), np.cos(k) * q, np.sin(k) * q], 1), 0.0042, "#7d8590", 4, K_CLOTH, 1, caps=None)
                lash(m, (s * L * 0.27, 0, 0), (1, 0, 0), r * 0.99, 2, s + 2, 0.0055)


def hearthstones(m, x, z, r, n, seed, size=0.036):
    for i in range(n if m.lod < 2 else 0):
        b = i / n * TAU + 0.3
        m.rock((x + math.sin(b) * r, size * 0.45, z + math.cos(b) * r), (size * 1.15, size * 0.82, size), seed + i, GREYS[i % 5], ry=b, sub=1)


def tent(lod):
    """Size 1: a hide thrown over four crossed poles, somebody's first night on new land."""
    m = Model(lod)
    H, F, RB = 0.60, (0.31, 0.28), 0.285
    ns, nt = seg(m, 60, 26, 13), seg(m, 13, 7, 3)
    p = 4.2  # how square it is

    def wide(t):
        """How far out the hide hangs, hem (0) to the rope (1): stretched over a short yoke near the top."""
        t = np.clip(t, 0, 1)
        return RB * (1 - t) * (1 - 0.05 * np.sin(t * math.pi)) + 0.036 * np.exp(-(((t - 0.78) / 0.10) ** 2)) + 0.022

    def at(b, t, off=0.0):
        """b: the way round from the back, 0 behind, ±π at the front."""
        b, t = np.broadcast_arrays(A(b, float), A(t, float))
        s, c = np.sin(b), -np.cos(b)
        r = wide(t) + off
        k = (np.abs(s) ** p + np.abs(c) ** p) ** (-1 / p) * (1 - 0.35 * np.clip(t, 0, 1)) + 0.35 * np.clip(t, 0, 1)
        sag = 1 - 0.09 * np.abs(np.sin(b * 2)) ** 0.8 * 0 - 0.07 * np.abs(np.cos(b * 2)) * np.sin(np.clip(t, 0, 1) * math.pi)
        lump = 0.006 * vnoise(np.stack([s * 0.3, t * H, c * 0.3], -1), 11, 5) * (m.lod < 2)
        y = 0.075 + (H - 0.075) * np.clip(t, -0.3, 1)
        return np.stack([s * (r * k * sag + lump) * 1.06, y, c * (r * k * sag + lump)], -1)
    # the hide stops short of the front, leaving a tall way in
    gap = lambda t: 0.74 * np.clip(1 - np.clip(t, 0, 1) / 0.86, 0, 1) ** 0.6 + 0.02
    v = np.linspace(-1, 1, ns + 1)
    t = np.concatenate([[0.0], np.linspace(0.05, 1, nt)])[:, None]
    B = v[None] * (math.pi - gap(t))
    # hem: ragged, cut up over each pole's foot
    corner = np.exp(-(((np.abs(np.abs(B[0]) - math.pi * 0.25)) / 0.11) ** 2)) + np.exp(-(((np.abs(np.abs(B[0]) - math.pi * 0.75)) / 0.11) ** 2))
    R = np.random.default_rng(4)
    rag = (0.085 * corner - 0.035 * np.abs(np.sin(v * 9)) + 0.030 * np.interp(v, np.linspace(-1, 1, 29), R.uniform(-1, 1, 29))) * (lod < 2)
    T = np.repeat(t, ns + 1, 1)
    T[0] += rag
    T[1:3] = np.maximum(T[1:3], T[0] + A([[0.03], [0.07]]))
    P = at(B, T)
    tone = 0.55 + 0.5 * vnoise(P, 5, 8) + 0.25 * vnoise(P, 14, 9)
    edge = np.clip(np.minimum(1 - np.abs(v)[None] - 0.01, (T - T[0]) * 1.0) / 0.10, 0, 1)
    C = mix("#bb8650", "#e2b57c", np.clip(tone, 0, 1)) * (0.80 + 0.20 * edge)[..., None] * (1 - 0.25 * np.clip((T - 0.9) / 0.1, 0, 1))[..., None]
    uv = np.stack([B * 0.5, T * H * 2], -1)
    m.grid(P, uv, np.clip(C, 0, 1), K_DAUB, 0, 75, flip=True)
    if lod < 2:
        m.grid(at(B, T, -0.010), uv, "#6b4a2c", K_DAUB, 0, 75)
        # fur left on along the edges
        n = seg(m, 330, 60, 0)
        q = np.sort(R.uniform(-0.99, 0.99, n))
        b = q * (math.pi - gap(0.0))
        r0 = np.interp(q, v, rag)
        p0, up = at(b, r0 + 0.012, 0.001), at(b, r0 + 0.08, 0.001)
        N = np.stack([np.sin(b), b * 0 + 0.25, -np.cos(b)], 1)
        d = p0 - up
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        fur = lambda k: mix("#a87440", "#dcae72", R.random(k))
        blades(m, p0, d + R.normal(0, 0.2, (n, 3)), N, seg(m, 0.006, 0.022, 0), R.uniform(0.022, 0.050, n), fur(n), droop=0.05, seed=1)
        for s in (-1, 1):
            n = seg(m, 80, 12, 0)
            k = R.uniform(0.04, 0.78, n)
            b = s * (math.pi - gap(k))
            p0 = at(b, k, 0.002)
            N = np.stack([np.sin(b) * 0.5, b * 0 + 0.3, -np.cos(b)], 1)
            blades(m, p0, A([-s * 0.8, -0.6, 0.1]) + R.normal(0, 0.2, (n, 3)), N, seg(m, 0.0045, 0.018, 0), R.uniform(0.012, 0.028, n), fur(n), droop=0.1, seed=2)
            # tufts at the shoulders, where it is stretched over the yoke
            n = seg(m, 50, 9, 0)
            b, k = s * R.uniform(0.9, 2.2, n), R.uniform(0.74, 0.84, n)
            blades(m, at(b, k, 0.002), A([s * 1.0, -0.15, 0]) + R.normal(0, 0.3, (n, 3)), A([[s * 0.4, 0.9, 0]]) + np.zeros((n, 3)), seg(m, 0.0055, 0.02, 0), R.uniform(0.02, 0.045, n), fur(n), droop=0.3, seed=3)
        for i in range(seg(m, 9, 0, 0)):  # scuffs and stitches
            b, k = R.uniform(-2.2, 2.2), R.uniform(0.15, 0.7)
            m.tube(at(A([b, b + 0.05]), A([k, k + 0.03]), 0.002), 0.0022, "#6b4425", 3, caps=None)
    # painted: a wide zigzag behind, a short one on either side
    f = lambda b, y, o: at(b, y, o + 0.003)
    zigzag(m, f, -0.62, 0.62, 0.36, 0.055, 0.052, 3, seed=1, phase=0.5, wob=0.02, flip=True)
    for s in (-1, 1):
        zigzag(m, f, s * 1.62 - 0.42, s * 1.62 + 0.42, 0.30, 0.055, 0.048, 2, seed=3 + s, phase=0.5, wob=0.03, flip=True)
    # the poles: four feet, crossed at the top and tied
    for i, (sx, sz) in enumerate(((1, 1), (-1, 1), (1, -1), (-1, -1))):
        foot, tie = A([sx * F[0], -0.03, sz * F[1]]), A([-sx * 0.012, H + 0.015, sz * 0.022])
        d = (tie - foot) / np.linalg.norm(tie - foot)
        m.tube([foot, foot * 0.5 + tie * 0.5 - [sx * 0.032, 0, sz * 0.032], tie + d * (0.155 if sz > 0 else 0.10)], [0.0205, 0.019, 0.0165], (TIMBER, TIMBER2)[i % 2], seg(m, 9, 6, 4), caps="rings" if lod < 2 else "flat", lump=0.12, seed=i, end="#a9794c")
        lash(m, foot + d * 0.125, d, 0.022, 2, i, 0.006)
    lash(m, (0, H + 0.010, 0), (0, 1, 0), 0.036, 4, 2, 0.0085)
    # the dark inside, with a light in it at night
    x = np.linspace(-0.15, 0.15, 5)
    m.grid(A([np.stack([x, x * 0 + 0.01, x * 0 - 0.10], -1), np.stack([x * 0.9, 0.40 * (1 - np.abs(x) / 0.19), x * 0 - 0.06], -1)]), A([np.stack([x * 3 + 0.5, x * 0], -1), np.stack([x * 3 + 0.5, x * 0 + 1], -1)]), HUTTED, K_GLOW)
    bedroll(m, -0.02, 0.17, 0.22)
    if lod < 2:
        hearthstones(m, 0.10, 0.36, 0.075, 8, 70, 0.031)
        m.lathe([(0.06, 0.0), (0.04, 0.012), (0, 0.016)], "#4a3b32", 8, K_DAUB, warp=lambda P: P + [0.10, 0, 0.36])
    pot(m, 0.10, 0.36, 0.56, CLAY, seed=2, y=0.022, pattern=1)
    m.meta = dict(smoke=[0.10, 0.14, 0.36], fire=None, r=0.38, h=0.72)
    return m


def tepee(lod):
    """Size 2: a low daub wall under a tall cone of pale fleece, its poles crossed at the top."""
    m = Model(lod)
    h = 0.41
    w = Wall(m, 0.41, 0.41, 0.41, h, lean=0.05).build(5)
    w.zigzag(0.215, 0.040, 0.042, 13, seed=2)
    w.band(h - 0.085, h + 0.01, 0.012)
    surf, width, slope = turned(cone(0.495, 0.385, 0.055, 1.02, 0.08))
    skin = thatch(m, surf, width, slope, 21, pal=FLEECE, th=0.05, tufts=0.55, hem=1.15)
    zigzag(m, lambda q, t, o: skin(q, t, o), 0, 1, 0.27, 0.055, 0.062, 11, off=0.007, seed=6, kind=K_CLOTH, wob=0.012)
    # its poles
    k = seg(m, 6, 6, 4)
    for i in range(k):
        b = (i + 0.5) / k * TAU
        d = A([math.sin(b), 0, math.cos(b)])
        pole(m, (d * 0.055 + [0, 0.96, 0]), (-d * (0.115 + 0.02 * (i % 2)) + [0.01 * i - 0.02, 1.25 + 0.03 * ((i * 2) % 3), 0]), 0.017, i, bow=0.004)
    lash(m, (0, 1.025, 0), (0, 1, 0), 0.066, 4, 3, 0.012)
    for i, q in enumerate((0.085, -0.085, 0.24, -0.24, 0.40, -0.40)):  # timbers leaning on the wall
        a, b = w.at(q, 0, 0.03), w.at(q, h + 0.02, 0.012)
        pole(m, a - [0, 0.03, 0], b, 0.021, 20 + i, caps=None)
    w.way_in(0.28, 0.40, arch=0.05)
    with m.at((0, 0, 0.47)):
        # a lintel tied on, and a cloth drawn aside
        pole(m, (-0.19, 0.400, 0.035), (0.19, 0.405, 0.035), 0.017, 7, ties=(0.12, 0.88))
        drape(m, 0.27, 0.40, 0.004, 1, "#f0e3c6", 0, seed=2)
    logs(m, 0.44, 0.34, 3, 0.22, 0.036, ry=0.5, seed=3)
    if lod < 2:
        basket(m, 0.33, 0.47, 0.055, 0.075, "bread", seed=3)
        m.tube([(-0.40, 0.032, 0.36), (-0.33, 0.032, 0.42)], 0.034, TIMBER, seg(m, 10, 6, 4), caps="rings", lump=0.1, seed=4)
    m.meta = dict(smoke=[0.0, 1.10, 0.0], fire=None, r=0.52, h=1.28)
    return sized(m, 0.95)


def brow(z, amount, width=0.36, y0=0.0, H=1.0, out=0.0):
    """The brim lifted over a door."""
    def f(P):
        g = np.exp(-((P[:, 0] / width) ** 2)) * np.clip(P[:, 2] / z, 0, 1) ** 2 * np.clip(1 - (P[:, 1] - y0) / H, 0, 1.2) ** 1.5
        return P + np.stack([g * 0, g * amount, g * out], 1)
    return f


def small_hut(lod):
    """Size 3: a round hut under one great cap of straw, with a bent-timber doorway."""
    m = Model(lod)
    h, R = 0.57, 0.42
    w = Wall(m, R, R, R, h, lean=0.055).build(9)
    w.zigzag(0.415, 0.036, 0.046, 13, seed=2)
    w.zigzag(0.285, 0.036, 0.046, 13, seed=4)
    w.band(h - 0.075, h + 0.02, 0.020, 9)
    surf, width, slope = turned(dome(0.600, 0.505, 0.55, 1.18, 0.95))
    thatch(m, surf, width, slope, 31, th=0.075, tufts=1.0, hem=1.15, warp=brow(0.55, 0.06, 0.30, 0.50, 0.35))
    crown(m, 0, 1.105, 0, 0.085, 3)
    topknot(m, 0, 1.13, 0, 0.05, 3, 0.09)
    for i, q in enumerate((0.115, -0.115, 0.27, -0.27, 0.42, -0.42)):
        pole(m, w.at(q, 0, 0.032) - [0, 0.03, 0], w.at(q, h, 0.022), 0.027, 40 + i, caps=None, ties=(0.48,))
    # the doorway: two crooked trunks meeting in an arch
    w.way_in(0.33, 0.50, arch=0.75)
    with m.at((0, 0, R + 0.015)):
        for s in (-1, 1):
            m.tube([(s * 0.180, -0.03, 0.075), (s * 0.172, 0.16, 0.066), (s * 0.160, 0.35, 0.060), (s * 0.108, 0.465, 0.056), (s * 0.018, 0.512, 0.054)], [0.036, 0.031, 0.029, 0.026, 0.021], (TIMBER, TIMBER2)[s > 0], seg(m, 10, 6, 4), caps="round", lump=0.18, seed=8 + s)
            m.tube([(s * 0.172, 0.24, 0.080), (s * 0.150, 0.42, 0.070), (s * 0.165, 0.55, 0.045)], [0.017, 0.016, 0.014], TIMBER, seg(m, 7, 5, 3), caps="round", lump=0.15, seed=12 + s)
            lash(m, (s * 0.170, 0.235, 0.070), (s * -0.12, 1, 0), 0.036, 3, s + 3)
        m.box((0.30, 0.03, 0.12), "#7c5636", (0, 0.0, 0.05), seed=2, wob=0.004)
    pot(m, 0.42, 0.40, 1.0, seed=1, pattern=1)
    if lod < 2:
        pot(m, -0.42, 0.42, 0.95, seed=3, pattern=2)
        pot(m, -0.53, 0.25, 0.78, CLAY2, seed=5)
    m.meta = dict(smoke=[0.0, 1.13, 0.0], fire=None, r=0.58, h=1.18)
    return m


def medium_hut(lod):
    """Size 4: a taller round hut, its straw in three tiers under a cap of blue cloth."""
    m = Model(lod)
    h, R = 0.70, 0.53
    w = Wall(m, R, R, R, h, lean=0.05).build(13)
    w.zigzag(0.53, 0.032, 0.036, 13, seed=2)
    w.zigzag(0.27, 0.042, 0.042, 13, seed=4)
    for i, (r0, y0, r1, y1, k) in enumerate(((0.70, 0.64, 0.28, 1.19, 0.15), (0.425, 1.04, 0.22, 1.32, 0.0), (0.335, 1.205, 0.13, 1.52, 0.0))):
        surf, width, slope = turned(cone(r0, y0, r1, y1, k))
        thatch(m, surf, width, slope, 41 + i, th=(0.08, 0.06, 0.055)[i], tufts=1.0, hem=(1.15, 0.85, 0.8)[i], top=0.7, warp=brow(0.70, 0.055, 0.26, 0.62, 0.4) if i == 0 else None)
    # the cap: dyed cloth, pleated, its hem cut in tongues
    n = seg(m, 56, 24, 9)
    a, t = np.linspace(0, TAU, n + 1), np.linspace(0, 1, seg(m, 7, 4, 2))[:, None]
    tongue = np.abs(((a / TAU * 14) % 1) - 0.5) * 2 * (lod < 2)
    r = (0.268 - 0.228 * t ** 0.85) * (1 + 0.035 * np.cos(a * 14) * (1 - t))
    y = 1.41 + 0.40 * t - 0.024 * (1 - t) ** 6 * (1 - tongue)
    P = np.stack(np.broadcast_arrays(np.sin(a) * r, y, np.cos(a) * r), -1)
    m.grid(P, np.stack(np.broadcast_arrays(a / TAU * 4, t), -1), A(rgb(DYE)) * (0.86 + 0.14 * np.cos(a * 14))[None, :, None] * np.ones_like(P), K_CLOTH, 1, 75)
    pole(m, (0, 1.73, 0), (0.012, 1.975, 0.005), 0.033, 5, caps="rings")
    if lod < 2:
        pole(m, (0.02, 1.75, -0.02), (-0.045, 1.92, -0.045), 0.018, 6)
        pole(m, (-0.02, 1.75, -0.02), (0.055, 1.905, -0.05), 0.017, 8)
    lash(m, (0, 1.795, 0), (0, 1, 0), 0.044, 4, 3, 0.012)
    for i, q in enumerate((0.082, -0.082, 0.225, -0.225, 0.36, -0.36, 0.5)):
        pole(m, w.at(q, 0, 0.036) - [0, 0.03, 0], w.at(q, h, 0.030), 0.030, 40 + i, caps=None, ties=(0.52,))
    with m.at((0, 0, R + 0.045), rx=-0.045):
        planked(m, 0.28, 0.56, 0.035, n=4, arch=0.25, seed=2)
        jambs(m, 0.28, 0.56, 0.050, 0.020, seed=4, lintel=False)
        with m.at((0, 0.40, 0.050)):
            pane(m, 0.115, 0.115, seed=2, round_=True, frame=0.011, bars=False)
        awning(m, 0.44, 0.17, 0.085, 3, y=0.635, z=0.035, scallops=6)
    step(m, 0.36, 0.17, 0.035, R + 0.22, 3)
    for i, q in enumerate((0.152, -0.152, 0.43, -0.29)):
        with m.at(tuple(w.at(q, 0.40, 0.006)), ry=w.face(q), rx=-0.05):
            pane(m, 0.15, 0.15, seed=i, round_=True, frame=0.014)
    pot(m, 0.56, 0.52, 1.0, seed=2, pattern=1)
    if lod < 2:
        logs(m, -0.68, 0.22, 3, 0.30, 0.042, ry=1.25 + math.pi / 2, seed=5)
        plants(m, 0.66, 0.36, 0.09, 8, 6, bloom="#e9d28a")
    m.meta = dict(smoke=[0.0, 1.90, 0.0], fire=None, r=0.74, h=2.02)
    return m


def saddleback(W, y0, H, front, back, *, hip=0.3, c=0.12, k=0.25, arch=False):
    """A roof open at the front (+z) and hipped behind: `front` is how far forward it reaches at the eave and at the ridge, `back` its
    eave behind. `arch` rounds it over instead of bringing it to a ridge. u goes back along the +x side, round, and forward again."""
    def half(t):
        t = A(t, float)
        return W * np.maximum(np.cos(np.clip(t, 0, 1) * math.pi / 2), 0) + 0.012 * (1 - np.clip(t, 0, 1)) if arch else W * (1 - t) + 0.02

    def high(t):
        t = A(t, float)
        return y0 + H * (np.sin(np.clip(t, 0, 1) * math.pi / 2) ** 0.95 + np.minimum(t, 0) * 1.2) if arch else y0 + H * ((1 - k) * t + k * t * np.abs(t))
    side, turn, rear = front[0] - back - c, c * math.pi / 2, 2 * (W - c)
    cut = np.cumsum([0, side, turn, rear, turn, side])
    cut = cut / cut[-1]

    def surf(u, t, off):
        u, t, off = np.broadcast_arrays(A(u, float), A(t, float), A(off, float))
        w, zf, zb = half(t), front[0] + (front[1] - front[0]) * t, back + hip * t
        r = np.minimum(c, w)
        g = [np.clip((u - cut[i]) / (cut[i + 1] - cut[i]), 0, 1) for i in range(5)]
        b = (g[1] + g[3]) * math.pi / 2  # 0 along +x, π along −x
        nx, nz = np.cos(b), -np.sin(b)
        x = w - r - g[2] * 2 * (w - r)
        z = zf + (zb + r - zf) * np.where(u < 0.5, g[0], 1 - g[4])
        a, b_ = np.where(t > 0.99, t - 1e-3, t), np.where(t > 0.99, t, t + 1e-3)
        run = np.abs(half(b_) - half(a)) / 1e-3 * nx ** 2 + hip * nz ** 2
        rise = (high(b_) - high(a)) / 1e-3
        n = np.maximum(np.hypot(run, rise), 1e-9)
        o = r + rise / n * off
        return np.stack([x + nx * o, high(t) + run / n * off, z + nz * o], -1)
    ts = np.linspace(0, 1, 40)
    slope = float(np.hypot(np.diff(half(ts)), np.diff(high(ts))).sum())
    length = lambda t: 2 * (front[0] + (front[1] - front[0]) * t - back - hip * t) + 2 * float(half(t))
    return surf, length, slope, half, high


def infill(m, z, y0, y1, half, *, col=PLASTER, kind=K_DAUB, tint=0, n=6, rows=8):
    """The wall that closes a gable: from height y0 to y1, `half(y)` wide either side."""
    ys = y0 + (y1 - y0) * np.sin(np.linspace(0, 1, seg(m, rows, rows * 5 // 8, 3)) * math.pi / 2) if rows > 8 else np.linspace(y0, y1, seg(m, rows, 5, 3))
    x = np.linspace(-1, 1, seg(m, n, 3, 1) + 1)
    P = A([np.stack([x * max(half(y), 0.004), x * 0 + y, x * 0 + z], -1) for y in ys])
    m.grid(P, P[..., :2] * 2, A(rgb(col)) * (1 + 0.06 * vnoise(P, 4, 2))[..., None], kind, tint)


def large_house(lod):
    """Size 5: a tall house on stilts, its steep straw coming down like two hands, with a timbered gable and a balcony."""
    m = Model(lod)
    fl, h, w, d = 0.20, 0.50, 0.43, 0.40
    # the floor, on short thick legs, ringed with beams
    for i, (x, z) in enumerate([(x, z) for z in (-d, d + 0.10) for x in (-w, w)]):
        top = fl + h + 0.03
        pole(m, (x * 1.03, -0.04, z * 1.03), (x * 1.01, top, z), 0.040, 60 + i, caps=None, ties=(0.34, 0.90), lump=0.2)
    for i, x in enumerate((-w * 0.98, w * 0.98) if lod < 2 else ()):
        pole(m, (x, -0.04, -0.02), (x, fl, 0.0), 0.034, 71 + i, caps=None)
    for s in (-1, 1):
        pole(m, (-w - 0.11, fl - 0.012, s * d + (0.10 if s > 0 else 0)), (w + 0.11, fl - 0.012, s * d + (0.10 if s > 0 else 0)), 0.034, 66 + s)
        pole(m, (s * w, fl + 0.018, -d - 0.12), (s * w, fl + 0.018, d + 0.20), 0.032, 64 + s)
    m.box((2 * w + 0.06, 0.04, 2 * d + 0.14), "#97693f", (0, fl + 0.005, 0.05), seed=4)
    wl = Wall(m, w, d, 0.06, h, lean=0.02, y0=fl + 0.02, bulge=0.008).build(17, close=False)
    wl.zigzag(0.27, 0.044, 0.046, 15, seed=3)
    # the front door, a blue curtain drawn aside from it, and the steps up
    with m.at((0, fl + 0.02, d + 0.03)):
        planked(m, 0.27, 0.42, 0.012, n=4, seed=3, split=True)
        jambs(m, 0.27, 0.42, 0.022, 0.022, seed=5)
        with m.at((0.10, 0.0, 0.035)):
            drape(m, 0.22, 0.42, 0.0, 1, seed=3, tie=0.60)
    with m.at((-0.295, fl + 0.31, d + 0.028)):
        pane(m, 0.14, 0.17, seed=9)
    lantern(m, (0.36, fl + h - 0.02, d + 0.13), 1.5, 0.05)
    for j in range(4 if lod < 2 else 2):
        y = fl * (1 - (j + 1) / 4.6)
        m.box((0.36, 0.030, 0.085), ("#a87950", "#97693f")[j % 2], (0, y, d + 0.19 + j * 0.072), seed=3 + j, wob=0.004)
    if lod < 2:
        for s in (-1, 1):
            pole(m, (s * 0.165, fl - 0.03, d + 0.13), (s * 0.165, 0.0, d + 0.46), 0.020, 8 + s)
    for s in (-1, 1):
        q = 0.235 if s > 0 else 0.765
        with m.at(tuple(wl.at(q, 0.29, 0.004)), ry=wl.face(q)):
            pane(m, 0.15, 0.18, seed=s)
            if lod < 2:
                with m.at((0.13 * -s, -0.16, 0.012)):
                    drape(m, 0.12, 0.31, 0.0, -s, seed=5 + s, tie=0.55)
    # the roof
    y0, H = fl + h - 0.06, 1.02
    surf, width, slope, half, high = saddleback(0.655, y0, H, (d + 0.20, d + 0.30), -d - 0.21, hip=0.36, c=0.14, k=0.22)
    thatch(m, surf, width, slope, 51, closed=False, th=0.085, tufts=1.0, hem=1.15, inside=0.02, top=0.8)
    zr = (d + 0.30, -d - 0.21 + 0.36)
    yr = float(high(A(1.0)))
    k = np.linspace(0, 1, seg(m, 9, 5, 3))
    m.tube(np.stack([k * 0, yr + 0.055 - 0.05 * np.sin(k * math.pi), zr[0] - 0.06 + (zr[1] - zr[0] + 0.02) * k], 1), 0.062, "#e6ba6a", seg(m, 11, 7, 5), K_STRAW, caps="flat", lump=0.14, seed=6)
    for i, f in enumerate((0.2, 0.5, 0.8) if lod < 2 else ()):
        lash(m, (0, yr + 0.055 - 0.05 * math.sin(f * math.pi), zr[0] - 0.06 + (zr[1] - zr[0] + 0.02) * f), (0, 0, 1), 0.064, 2, i, 0.008)
    # crossed poles fore and aft, the ridge pole nosing out between them
    for e, z, low in ((1, zr[0] - 0.045, 0.60), (-1, zr[1] - 0.02, 0.86)):
        for s in (-1, 1):
            a = A([s * (float(half(A(low))) + 0.01), float(high(A(low))) - 0.02, z + s * 0.022 - (0.045 if e > 0 else 0)])
            b = A([-s * 0.125, yr + 0.20, z + s * 0.022 + e * 0.03])
            pole(m, a, b, 0.029, 80 + s + e * 3)
        lash(m, (0, yr + 0.055, z), (0, 1, 0.1), 0.055, 3, e + 2, 0.009)
    pole(m, (0, yr - 0.03, d + 0.08), (0, yr + 0.05, d + 0.40), 0.036, 91)
    # the gable: daub between timbers, a balcony with a door of its own
    yb, z = fl + h + 0.03, d + 0.035
    inv = lambda y: float(half(A(np.interp(y, high(np.linspace(0, 1, 50)), np.linspace(0, 1, 50))))) - 0.015
    infill(m, z, yb - 0.04, yr - 0.02, inv)
    if lod < 2:
        T = lambda a, b, r, s: pole(m, (a[0], a[1], z + 0.012), (b[0], b[1], z + 0.012), r, s, caps=None)
        yc = yb + 0.36
        T((-inv(yc), yc), (inv(yc), yc), 0.021, 1)
        T((0, yc), (0, yr - 0.05), 0.019, 2)
        yd = yc + 0.22
        T((-inv(yd), yd), (inv(yd), yd), 0.015, 5)
        for s in (-1, 1):
            T((s * 0.135, yb), (s * 0.135, yc), 0.018, 3 + s)
            T((s * (inv(yb) - 0.02), yb + 0.02), (s * 0.15, yc - 0.02), 0.016, 6 + s)
            T((s * 0.02, yd), (s * (inv(yc) - 0.03), yc), 0.014, 10 + s)
    with m.at((0, yb - 0.01, z)):
        planked(m, 0.17, 0.32, 0.014, n=3, seed=5)
        if lod < 2:
            with m.at((0.12, 0.0, 0.02)):
                drape(m, 0.12, 0.32, 0.0, 1, seed=8, tie=0.6)
    zb = d + 0.17
    m.box((2 * w + 0.02, 0.030, 0.20), "#a47347", (0, yb - 0.022, d + 0.10), seed=9)
    pole(m, (-w - 0.10, yb - 0.02, zb + 0.02), (w + 0.10, yb - 0.02, zb + 0.02), 0.030, 12)
    if lod < 2:
        wide = inv(yb + 0.16) + 0.02
        pole(m, (-wide, yb + 0.155, zb), (wide, yb + 0.155, zb), 0.018, 14)
        n = seg(m, 11, 5, 0)
        for i in range(n):
            x = (i / (n - 1) * 2 - 1) * wide * 0.92
            pole(m, (x, yb - 0.01, zb), (x + 0.004 * (i % 3 - 1), yb + 0.16, zb), 0.011, 16 + i, caps=None)
    pot(m, 0.62, 0.62, 1.0, seed=2, pattern=1)
    if lod < 2:
        logs(m, 0.0, -0.04, 3, 0.40, 0.038, seed=8, ry=0.3)
        plants(m, 0.70, 0.42, 0.09, 8, 12, bloom="#e98f6a")
        basket(m, -0.56, 0.62, 0.085, 0.09, "fruit", seed=5)
    m.meta = dict(smoke=[0.0, yr + 0.06, -0.05], fire=None, r=0.86, h=yr + 0.20)
    return m


def eyebrow(m, w, h, seed=0, deep=0.17):
    """A small window peeping from the thatch under a raised brow, in the xy plane at the origin and facing +z."""
    n = seg(m, 10, 5, 3)
    b = np.linspace(0, math.pi, n + 1)
    x, y = np.cos(b) * (w * 0.5 + 0.035), np.sin(b) * (h * 0.62 + 0.035)
    pane(m, w, h * 0.9, seed=seed, frame=0.011)
    if m.lod == 2:
        return
    P = A([np.stack([x * k, y * k2 - 0.01, b * 0 + zz], -1) for zz, k, k2 in ((-0.01, 0.92, 0.92), (0.045, 0.98, 0.98), (0.050, 1.16, 1.18), (0.0, 1.30, 1.34), (-deep, 1.75, 1.42))])
    C = A(rgb(THATCH[0])) * A([0.45, 0.6, 1.0, 1.0, 0.95])[:, None, None] * np.ones_like(P)
    m.grid(P, np.stack(np.broadcast_arrays(b * 0.12, A([0, 0.1, 0.2, 0.3, 0.6])[:, None]), -1), C, K_STRAW, 0, 70)
    if m.lod == 0:
        R = np.random.default_rng(seed)
        k = 26
        c = R.uniform(0.05, math.pi - 0.05, k)
        p = np.stack([np.cos(c) * (w * 0.5 + 0.035) * 1.1, np.sin(c) * (h * 0.62 + 0.035) * 1.12 - 0.01, c * 0 + 0.048], 1)
        N = np.stack([np.cos(c) * 0.5, np.sin(c) * 0.6, c * 0 + 0.6], 1)
        blades(m, p, A([[0, -0.8, 0.45]]) + R.normal(0, 0.15, (k, 3)), N / np.linalg.norm(N, axis=1, keepdims=True), 0.006, R.uniform(0.02, 0.045, k), mix(THATCH[1], THATCH[0], R.random(k)), seed=seed)


def longhouse(lod):
    """Size 6: a long, low house for several families under one great loaf of straw, a rounded porch thrown forward on two posts."""
    m = Model(lod)
    w, d, h = 0.94, 0.44, 0.56
    wl = Wall(m, w, d, 0.15, h, lean=0.04).build(19)
    wl.zigzag(0.235, 0.034, 0.038, 30, seed=3)
    L = 0.50
    surf, width, slope = turned(dome(0.620, 0.475, 0.80, 1.28, 0.98), L, hip=0.10)
    skin = thatch(m, surf, width, slope, 61, th=0.09, tufts=0.9, hem=1.15, top=0.75)
    # its long back, rounded over
    k = np.linspace(-1, 1, seg(m, 12, 7, 4))
    m.tube(np.stack([k * L * 0.98, 1.275 + 0.012 * np.sin(k * 4), k * 0], 1), 0.075, "#f0cb80", seg(m, 12, 8, 5), K_STRAW, caps="round", lump=0.16, seed=5)
    # the porch: an arch of thatch from the ridge out over the door
    px, pz = -0.30, 0.78
    with m.at((px, 0, 0)):
        s2, w2, l2, half, high = saddleback(0.43, 0.475, 0.79, (pz, pz - 0.05), -0.10, hip=0.08, c=0.05, arch=True)
        thatch(m, s2, w2, l2, 63, closed=False, th=0.085, tufts=0.9, hem=1.0, inside=0.02, top=1.0)
        t = np.linspace(0, 1, 50)
        inv = lambda y: float(half(A(np.interp(y, high(t), t)))) - 0.02
        infill(m, pz - 0.095, 0.52, 1.268, lambda y: inv(y) + 0.045 * math.sqrt(max(0, 1 - ((y - 0.5) / 0.78) ** 2)), col=THATCH[1], kind=K_STRAW, n=9, rows=16)
        if lod < 2:
            with m.at((0.0, 0.88, pz - 0.095)):
                pane(m, 0.14, 0.15, seed=4)
        m.box((0.80, 0.05, 0.06), TIMBER2, (0, 0.515, pz - 0.09), seed=5, wob=0.006)
        for s in (-1, 1):
            pole(m, (s * 0.31, -0.04, pz - 0.06), (s * 0.30, 0.56, pz - 0.06), 0.040, 30 + s, caps=None, ties=(0.16, 0.26), lump=0.22)
            if lod < 2:
                pole(m, (s * 0.30, 0.36, pz - 0.06), (s * 0.13, 0.535, pz - 0.07), 0.020, 33 + s, caps=None)
            pole(m, (s * 0.30, 0.545, d - 0.02), (s * 0.30, 0.545, pz - 0.06), 0.028, 36 + s)
        with m.at((0, 0, d + 0.045)):
            planked(m, 0.28, 0.46, 0.012, n=4, seed=7)
            jambs(m, 0.28, 0.46, 0.022, 0.024, seed=8)
            # a cloth with two tails over the door
            x = np.linspace(-1, 1, 9)
            P = A([np.stack([x * 0.13, 0.33 - 0.07 * np.abs(np.abs(x) - 0.5) * -2 * (lod < 2) - 0.07, 0.058 + 0.006 * np.sin(x * 9)], -1), np.stack([x * 0.13, x * 0 + 0.485, x * 0 + 0.055], -1)])
            m.grid(P, P[..., :2] * 4, DYE, K_CLOTH, 1, 70)
        step(m, 0.40, 0.16, 0.022, d + 0.15, 3)
    for i, (x, z, a) in enumerate(((0.33, d, 0), (0.70, d, 0), (-0.80, d, 0), (0.62, -d, math.pi), (0.0, -d, math.pi), (-0.62, -d, math.pi))):
        with m.at((x, 0.325, z + (0.030 if z > 0 else -0.030)), ry=a):
            pane(m, 0.135, 0.17, seed=i)
            awning(m, 0.21, 0.085, 0.055, i, y=0.125, z=0.012, scallops=3)
    for s in (-1, 1):
        with m.at((s * (w + 0.030), 0.325, 0), ry=s * math.pi / 2):
            pane(m, 0.135, 0.17, seed=7 + s)
            awning(m, 0.21, 0.085, 0.055, s, y=0.125, z=0.012, scallops=3)
        for z in (-1, 1):
            c = A([s * (w - 0.015), 0, z * (d - 0.015)])
            pole(m, c * [1.03, 0, 1.05] - [0, 0.04, 0], c + [0, h + 0.02, 0], 0.040, 50 + s + z * 3, caps=None, ties=(0.13, 0.22), lump=0.22)
    for i, u in enumerate((0.045, 0.13, 0.41, 0.50, 0.59) if lod < 2 else ()):  # windows peeping from the roof
        p = skin(A([u]), A([0.36]), 0.004)[0] + [0, 0.045, 0]
        q = skin(A([u]), A([0.40]), 0.2)[0] - p
        with m.at(tuple(p), ry=math.atan2(q[0], q[2])):
            eyebrow(m, 0.095, 0.10, i)
    # a chimney of daubed stone behind
    cx, cz = 0.50, -0.26
    with m.at((cx, 0.80, cz)):
        m.lathe([(0.088, 0), (0.080, 0.40), (0.074, 0.60), (0.092, 0.61), (0.092, 0.66), (0.062, 0.665), (0.055, 0.60), (0.0, 0.58)], lambda P: np.where((np.hypot(P[..., 0], P[..., 2]) < 0.06)[..., None], rgb(INKY), rgb("#dcc4a2")), seg(m, 14, 9, 6), K_DAUB, lump=0.012)
    pot(m, 0.52, 0.66, 1.05, seed=2, pattern=1)
    if lod < 2:
        pot(m, 0.68, 0.64, 0.8, CLAY2, seed=5, pattern=2)
        logs(m, 0.98, -0.30, 3, 0.36, 0.042, seed=11)
        bench(m, 0.10, 0.62, 0.0, 0.34, 2)
        plants(m, -0.98, 0.60, 0.11, 9, 8, bloom="#e98f6a")
        plants(m, 0.98, 0.52, 0.09, 8, 9, bloom="#e9d28a")
    m.meta = dict(smoke=[cx, 1.47, cz], fire=None, r=1.10, h=1.45)
    return m


def carved_sun(m, r):
    """The sun with a sleeping face, carved from one round of oak, facing +z."""
    n = seg(m, 22, 12, 8)
    a = np.linspace(0, TAU, n + 1)
    rows = ((0.0, 0.055), (0.30, 0.052), (0.46, 0.040), (0.50, 0.028), (0.56, 0.040), (0.62, 0.028), (0.64, 0.0)) if m.lod < 2 else ((0, 0.05), (0.62, 0.03))
    P = A([np.stack([np.sin(a) * r * q, np.cos(a) * r * q, a * 0 + z], -1) for q, z in rows])
    m.grid(P, P[..., :2] * 2.2, "#b27c4a", K_WOOD, 0, 40)
    k = seg(m, 16, 10, 6)
    for i in range(k):
        b = i / k * TAU
        L = r * (1.0 if i % 2 == 0 else 0.86)
        m.tube([(math.sin(b) * r * 0.60, math.cos(b) * r * 0.60, 0.018), (math.sin(b) * r * 0.8, math.cos(b) * r * 0.8, 0.020), (math.sin(b) * L, math.cos(b) * L, 0.012)], [r * 0.105, r * 0.085, r * 0.012], ("#a06c3e", "#8c5c34")[i % 2], seg(m, 6, 4, 3), caps="flat", flat=0.6, seed=i)
    if m.lod == 0:
        f = lambda pts, w, c="#6d4527": m.tube(A(pts) * [r, r, 1] + [0, 0, 0.052], w * r, c, 6, caps="round")
        for s in (-1, 1):
            f([(s * 0.29, 0.07, -0.006), (s * 0.19, 0.03, 0.0), (s * 0.09, 0.07, 0.0)], 0.026)
            f([(s * 0.31, 0.17, -0.008), (s * 0.18, 0.22, -0.002), (s * 0.07, 0.15, 0.0)], 0.034, "#c08a56")
        f([(0, 0.16, 0.002), (0, 0.0, 0.010), (0, -0.08, 0.012)], 0.045, "#c08a56")
        f([(-0.17, -0.18, -0.002), (0, -0.25, 0.002), (0.17, -0.18, -0.002)], 0.028)


def pickets(m, R, h, gap, seed):
    """A low fence of pointed stakes tied to two rails, open at the front."""
    rnd = np.random.default_rng(seed)
    arcs = lambda y, r: [(math.sin(b) * r, y + 0.008 * math.sin(b * 6), math.cos(b) * r) for b in np.linspace(gap, TAU - gap, seg(m, 64, 30, 14))]
    if m.lod == 2:
        for y0, y1 in ((0.03, 0.10), (0.15, 0.24)):
            b = np.linspace(gap, TAU - gap, 15)
            for fl in (False, True):
                m.grid(A([np.stack([np.sin(b) * R, b * 0 + y, np.cos(b) * R], -1) for y in (y0, y1)]), np.stack(np.broadcast_arrays(b, A([[y0], [y1]])), -1), TIMBER, K_WOOD, flip=fl)
        return
    for i, y in enumerate((h * 0.32, h * 0.68)):
        m.tube(arcs(y, R - 0.022), 0.0145, TIMBER2, seg(m, 6, 4, 3), caps="rings", lump=0.1, seed=i)
    n = round((TAU - 2 * gap) * R / seg(m, 0.112, 0.15, 1))
    for i in range(n + 1):
        b = gap + (TAU - 2 * gap) * i / n
        hh, r = h * rnd.uniform(0.88, 1.10), rnd.uniform(0.019, 0.025) * seg(m, 1, 1.25, 1)
        x, z = math.sin(b) * R, math.cos(b) * R
        lx, lz = rnd.uniform(-0.014, 0.014, 2)
        m.tube([(x, -0.03, z), (x + lx, hh, z + lz), (x + lx * 1.1, hh + 0.055, z + lz * 1.1)], [r * 1.05, r, r * 0.12], (TIMBER, TIMBER2, "#b48a62")[rnd.integers(3)], seg(m, 7, 4, 3), caps=None, lump=0.1, seed=i, crease=40)


def great_lodge(lod):
    """Size 7: the great round hall, its straw in three tiers, a carved sun over a carved porch, in a yard fenced with stakes."""
    m = Model(lod)
    h, R = 0.84, 0.93
    w = Wall(m, R, R, R, h, lean=0.05).build(23)
    w.zigzag(0.60, 0.056, 0.066, 19, seed=3)
    tiers = ((1.215, 0.765, 0.70, 1.11, -0.30), (1.010, 1.090, 0.48, 1.45, -0.30), (0.770, 1.435, 0.10, 1.83, -0.40))
    skins = []
    for i, (r0, y0, r1, y1, k) in enumerate(tiers):
        surf, width, slope = turned(cone(r0, y0, r1, y1, k))
        lift = brow(1.2, 0.27, 0.40, 0.76, 0.55, 0.06) if i == 0 else None
        skins.append(thatch(m, surf, width, slope, 71 + i, th=(0.10, 0.095, 0.09)[i], tufts=0.9, hem=1.15, top=0.8, warp=lift))
    # straw between one tier and the next, or daylight shows through
    a = np.linspace(0, TAU, seg(m, 41, 25, 13))
    for r, y in ((0.70, 1.08), (0.48, 1.42)):
        m.tops.append(np.stack([np.sin(a) * r, a * 0 + y, np.cos(a) * r], -1))
    # a ribbed wooden cap, and the flag
    n = seg(m, 40, 20, 9)
    a = np.linspace(0, TAU, n + 1)
    ys = A([(0.285, 1.765), (0.270, 1.815), (0.150, 1.905), (0.040, 1.945)])
    P = np.stack(np.broadcast_arrays(np.sin(a) * ys[:, :1] * (1 + 0.03 * np.cos(a * 20)), ys[:, 1:], np.cos(a) * ys[:, :1] * (1 + 0.03 * np.cos(a * 20))), -1)
    m.grid(P, np.stack(np.broadcast_arrays(a / TAU * 3, A([[0], [0.1], [0.3], [0.5]])), -1), A(rgb("#a97b50")) * (0.85 + 0.15 * np.cos(a * 20))[None, :, None] * np.ones_like(P), K_WOOD, 0, 60)
    pennant(m, 0, 1.91, 0, 0.62, 0.36, 0.21, r=0.021)
    lash(m, (0, 1.97, 0), (0, 1, 0), 0.028, 3, 1)
    with m.at(tuple(skins[1](A([0.0]), A([0.36]), 0.030)[0]), rx=-0.42):
        carved_sun(m, 0.21)
        if lod < 2:  # held up on two crossed poles, bedded in the straw
            for s in (-1, 1):
                pole(m, (s * 0.17, -0.27, -0.015), (-s * 0.17, 0.27, -0.045), 0.020, 80 + s)
            for s in (-1, 1):
                pole(m, (s * 0.12, 0.10, -0.03), (s * 0.12, 0.02, -0.34), 0.018, 84 + s, caps=None)
    # the porch: carved trunks and a carved arch, double doors behind
    with m.at((0, 0, R + 0.055)):
        planked(m, 0.46, 0.66, 0.012, n=6, arch=0.42, seed=3, split=True)
        for s in (-1, 1):
            x = s * 0.315
            m.tube([(x * 1.02, -0.04, 0.13), (x, 0.10, 0.13), (x, 0.16, 0.13), (x, 0.52, 0.13), (x, 0.66, 0.13)], [0.082, 0.072, 0.058, 0.056, 0.064], (TIMBER, "#a0744c")[s > 0], seg(m, 14, 8, 5), caps="flat", lump=0.10, seed=3 + s)
            for y, t, c in ((0.44, 0.042, DYE), (0.225, 0.020, DYE), (0.505, 0.012, CREAM), (0.375, 0.012, CREAM), (0.61, 0.018, "#c08a56")) if lod < 2 else ((0.44, 0.05, DYE),):
                m.tube([(x, y - t, 0.13), (x, y + t, 0.13)], 0.0655, c, seg(m, 14, 8, 5), K_WOOD, 1 if c == DYE else 0, caps="flat")
            if lod == 0:  # chevrons cut round the foot
                b = np.linspace(-1.3, 1.3, 13)
                m.tube([(x + math.sin(q) * 0.064, 0.30 + 0.022 * (abs((i % 4) - 2) - 1), 0.13 + math.cos(q) * 0.064) for i, q in enumerate(b)], 0.0065, "#5a3a22", 5, caps=None)
        b = np.linspace(-1, 1, seg(m, 17, 9, 5))
        arc_ = np.stack([b * 0.375, 0.655 + 0.135 * np.sqrt(np.clip(1 - (b * 0.96) ** 2, 0, 1)), b * 0 + 0.13], 1)
        m.tube(arc_, 0.058 + 0.016 * (1 - b ** 2), "#a87a4e", seg(m, 12, 7, 4), caps="round", lump=0.05, seed=9, flat=0.8)
        infill(m, 0.10, 0.60, 0.785, lambda y: 0.30 * math.sqrt(max(0.02, 1 - ((y - 0.60) / 0.20) ** 2)), col="#97693f", kind=K_WOOD)
        if lod == 0:  # a spiral in the middle of the arch, waves running out to either side
            for s in (-1, 1):
                k = np.linspace(0.4, TAU * 1.5, 26)
                m.tube(np.stack([s * np.sin(k) * 0.0052 * k, 0.792 + np.cos(k) * 0.0052 * k, k * 0 + 0.193], 1), 0.0062, "#5f3d24", 5, caps="round")
                q = np.linspace(0.18, 0.86, 22)
                m.tube(np.stack([s * q * 0.375, 0.655 + 0.135 * np.sqrt(1 - (q * 0.96) ** 2) + 0.018 * np.sin(q * 26), 0.13 + (0.058 + 0.016 * (1 - q ** 2)) * 0.8 + q * 0 + 0.003], 1), 0.0058, "#5f3d24", 5, caps="round")
        for s in (-1, 1):
            pole(m, (s * 0.315, 0.665, -0.06), (s * 0.315, 0.665, 0.19), 0.032, 12 + s)
            if lod < 2:
                lantern(m, (s * 0.315, 0.64, 0.215), 1.35, 0.05)
    step(m, 0.56, 0.26, 0.03, R + 0.24, 3, 4)
    for i, q in enumerate((0.105, -0.105, 0.21, -0.21, 0.335, -0.335, 0.5)):
        with m.at(tuple(w.at(q, 0.42, 0.004)), ry=w.face(q), rx=-0.05):
            pane(m, 0.17, 0.20, seed=i)
    for i, q in enumerate((0.155, -0.155, 0.27, -0.27, 0.42, -0.42) if lod < 2 else ()):
        pole(m, w.at(q, 0, 0.040) - [0, 0.03, 0], w.at(q, h, 0.030), 0.034, 40 + i, caps=None, ties=(0.12, 0.88))
    pickets(m, 1.58, 0.33, 0.24, 7)
    for s in (-1, 1):  # the gateposts
        x, z = s * math.sin(0.24) * 1.58, math.cos(0.24) * 1.58
        pole(m, (x, -0.04, z), (x * 1.02, 0.50, z), 0.042, 15 + s, ties=(0.72,))
        if lod < 2:
            m.tube([(x * 1.02, 0.50, z), (x * 1.02, 0.545, z)], [0.050, 0.026], DYE, seg(m, 10, 6, 4), K_WOOD, 1, caps="round")
    pot(m, 0.56, 1.24, 1.2, seed=2, pattern=1)
    pot(m, -0.56, 1.24, 1.1, seed=5, pattern=2)
    if lod < 2:
        hearthstones(m, 1.10, 0.92, 0.12, 8, 170, 0.045)
        m.lathe([(0.10, 0.0), (0.06, 0.02), (0, 0.026)], "#4a3b32", 9, K_DAUB, warp=lambda P: P + [1.10, 0, 0.92])
        bench(m, 1.30, 0.66, 2.0, 0.34, 2)
        logs(m, -1.24, 0.40, 3, 0.36, 0.043, ry=1.2, seed=12)
        basket(m, -0.74, 1.20, 0.09, 0.10, "fruit", seed=2)
        plants(m, -1.02, 0.98, 0.12, 9, 9, bloom="#e9d28a")
        plants(m, -0.90, 1.12, 0.10, 8, 10, bloom="#e98f6a")
        plants(m, 0.82, 1.18, 0.10, 8, 11, bloom="#e9d28a")
    m.meta = dict(smoke=[0.0, 1.95, -0.05], fire=None, r=1.65, h=2.51)
    return m


BUILD = dict(home0=tent, home1=tepee, home2=small_hut, home3=medium_hut, home4=large_house, home5=longhouse, home6=great_lodge)
