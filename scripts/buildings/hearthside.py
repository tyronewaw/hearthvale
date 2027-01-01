"""What comes up round our Hearth by itself, for a god who has gone far enough one way or the other (src/sim/nature.ts,
`bloom`): a lily pool that wells up between the hearthstones, or black glass that pushes through them. Both are parts of
the Hearth's own model that lie under the ground until their time (`Model.growing`), so they cost no draw call.
Held to their drawing, design/sheets/hearthside.webp.
"""
from __future__ import annotations

import math

import numpy as np

from carpentry import A, TAU, K_DAUB, K_GLASS, K_PLAIN, K_STONE, K_WATER, Model, mix, rgb, vnoise
from parts import GREYS, seg

FIRE = 0.40  # the middle of the fire, in front of the shelter
POOL, LEVEL = 0.90, 0.062  # the pool's radius, just inside the stones, and how high the water stands
MOSS, LUSH, LEAF, PETAL, YOLK = "#6f8a34", "#93ab4a", "#6f9c40", "#fbf6ea", "#f2b93a"
CHAR = "#3a3231"
#: K_WATER's u: the still pool has its own x and z there; what falls has FALL + how far across it is.
FALL = 4.0
#: ... and moss MOSSY + a place on it. How thickly it grows is told by its colour, blue against green (see `grownMoss`).
MOSSY = 16.0
#: K_GLASS's u: a spine has which of its faces and how far across it (its edges are the whole numbers); charred stone CHARRED + x, scorched ground SCORCHED + x.
CHARRED, SCORCHED = 12.0, 20.0
#: ... and the same again HOT further on, for glass and ground with a heat of their own.
HOT = -28.0
#: What stands inside the ring until the water comes (`Model.growing`).
AWAY = 0.99


def shell(m, stone, grow, *, ragged=0.0, seed=0):
    """The same stone again, a little bigger where `grow` (of height 0..1 and the way it faces up) is above nothing and
    a little smaller where it is below, so that it lies on the stone like moss."""
    pos, size, rs, _, b, sub = stone
    t = Model(m.lod)
    t.rock(pos, size, rs, GREYS[0], ry=b, sub=sub)
    P, F = t.parts[0][0], t.parts[0][1]
    c = A(pos)
    d = P - c
    k = grow((P[:, 1]) / 0.14, d / np.linalg.norm(d, axis=1, keepdims=True)) + ragged * vnoise(P, 14, seed) + ragged * vnoise(P, 31, seed + 1) * 0.5
    keep = (k[F] > (-0.09 if m.lod < 2 else 0)).any(1)
    return c + d * (1.022 + np.clip(k * 1.25, 0, 0.16))[:, None], F[keep], k


def moss(m, stones, R):
    for i, st in enumerate(stones):
        b = st[4]
        with m.growing(0.05 + 0.55 * R.random()):
            hang = R.uniform(-0.25, 0.15)
            P, F, k = shell(m, st, lambda h, n: 0.42 * (n[:, 1] * 0.55 + h * 0.55 - 0.56 + hang + 0.12 * (n[:, 0] * math.sin(b) + n[:, 2] * math.cos(b))), ragged=0.10 if m.lod < 2 else 0, seed=i)
            if not len(F):
                continue
            if m.lod == 2:
                m.add(P, F, np.zeros((len(P), 2)), mix(MOSS, LUSH, 0.5), K_PLAIN, crease=75)
                continue
            C = np.stack([np.full(len(P), 0.55), np.full(len(P), 0.75), 0.75 * np.clip(0.5 + 2.4 * k, 0, 1)], 1)
            m.add(P, F, np.stack([MOSSY + 2 + P[:, 0] + P[:, 1] * 0.7, P[:, 2] + P[:, 1] * 0.7], 1), C, K_WATER, crease=75)


def pool(m):
    """The water: a sheet from the fire's front edge of the shelter out to the stones, one flat piece (the shader does the rest)."""
    n, k = seg(m, 30, 14, 8), seg(m, 5, 3, 1)
    x = np.sin(np.linspace(-1, 1, n + 1) * math.pi / 2) * POOL
    back = np.where(np.abs(x) < 0.60, -0.15, -0.15 - 0.45 * np.clip((np.abs(x) - 0.60) / 0.14, 0, 1))
    front = np.sqrt(np.maximum(POOL**2 - x**2, 0))
    back = np.maximum(back, -front)
    v = np.linspace(0, 1, k + 1)[:, None]
    z = front + (back - front) * v
    P = np.stack(np.broadcast_arrays(x, LEVEL, z), -1)
    with m.growing(0.02):
        m.grid(P, np.stack(np.broadcast_arrays(x, z), -1), "#7fd6cb", K_WATER, 0, 50)


def kerbs(m, R):
    """Flat stones that keep the water from the shelter's floor and the fire's bed dry."""
    with m.growing(0.06):
        for i in range(seg(m, 9, 7, 0)):
            x = -0.52 + i / (seg(m, 9, 7, 1) - 1) * 1.04
            m.rock((x, 0.040, -0.155 + 0.02 * math.sin(i * 2.3)), (0.075, 0.058, 0.055), 500 + i, GREYS[i % 5], ry=R.uniform(-0.3, 0.3), sub=1)
        n = seg(m, 15, 10, 6)
        for i in range(n):
            b = (i + 0.3 * math.sin(i * 1.9)) / n * TAU
            m.rock((math.sin(b) * 0.365, 0.046, FIRE + math.cos(b) * 0.365), (0.090, 0.070, 0.062), 530 + i, GREYS[(i * 2) % 5], ry=b, sub=1)
        # what stands in the pool stands on a flat stone of its own: the jars, and the two gods
        for i, (x, z, w) in enumerate(((0.70, -0.10, 0.12), (-0.70, -0.12, 0.14), (0.56, -0.10, 0.15), (-0.56, -0.10, 0.15))[: 4 if m.lod < 2 else 0]):
            m.rock((x, 0.050, z), (w, 0.042, w * 0.86), 560 + i, mix(GREYS[(i * 3) % 5], "#a9a294", 0.5), ry=i * 1.3, sub=seg(m, 2, 1, 0), flat=0.5)
        # (the fire's own bed, lifted clear of the water)
        m.lathe([(0.335, 0.030), (0.31, 0.074), (0.20, 0.082), (0, 0.086)], "#4b3d34", seg(m, 18, 10, 6), K_DAUB, warp=lambda P: P + [0, 0, FIRE])


def step(m):
    """Two broad flat stones to come in over."""
    with m.growing(0.16):
        m.rock((0.01, 0.128, 0.985), (0.235, 0.040, 0.135), 571, "#a9a294", ry=0.03, sub=seg(m, 2, 1, 0), flat=0.35)
    if m.lod < 2:
        with m.growing(0.20):
            m.rock((0.03, 0.028, 1.17), (0.17, 0.036, 0.085), 572, "#9b9486", ry=-0.1, sub=1, flat=0.35)


def trickle(m, b, r0, y0, r1, seed):
    """A thread of water from between two stones, falling in a small arc."""
    n, w = seg(m, 9, 5, 2), 0.030
    t = np.linspace(0, 1, n + 1)
    d, s = A([math.sin(b), 0, math.cos(b)]), A([math.cos(b), 0, -math.sin(b)])
    c = d * (r0 + (r1 - r0) * t)[:, None] + A([0, 1, 0]) * (y0 + 0.030 * t - (y0 + 0.030 - LEVEL + 0.004) * t**2.6)[:, None]
    ws = w * (1.0 - 0.38 * t)
    across = np.linspace(-1, 1, 3 if m.lod == 0 else 2)
    # a rounded thread: it bows out towards you in its middle
    P = A([[c[j] + s * ws[j] * q - d * 0.010 * (1 - q * q) + [0, 0.006 * (1 - q * q), 0] for q in across] for j in range(n + 1)])
    uv = np.stack(np.broadcast_arrays(FALL + (across + 1) / 2 * 0.9 + 0.05, (t * (0.9 + 0.2 * math.sin(seed)) + seed * 0.31)[:, None]), -1)
    for f in (False, True):
        m.grid(P, uv, "#c9f1ec", K_WATER, 0, 80, flip=f)


def lily(m, x, z, r, seed, open_=True):
    """A floating leaf with its notch, and a flower on it."""
    R = np.random.default_rng(seed)
    n, turn = seg(m, 15, 8, 5), R.random() * TAU
    a = np.linspace(0.16, TAU - 0.16, n + 1) + turn
    rim = r * (1 + 0.04 * np.sin(a * 5))
    rows = [np.stack([x + np.sin(a) * rim * q, np.full(n + 1, LEVEL + h) + 0.004 * np.sin(a * 3 + seed) * q, z + np.cos(a) * rim * q], -1) for q, h in ((1.0, 0.007), (0.62, 0.005), (0.0, 0.0045))]
    C = mix("#4f8436", "#86ad4c", np.broadcast_to(A([[0.9], [0.35], [0.1]]), (3, n + 1)))
    m.grid(A(rows), np.zeros((3, n + 1, 2)), C, K_PLAIN, 0, 70)
    if not open_ or m.lod == 2:
        return
    c = A([x + math.sin(turn) * r * 0.35, LEVEL + 0.010, z + math.cos(turn) * r * 0.35])
    for ring, (np_, L, lift, w) in enumerate(((8, 0.092, 0.50, 0.0330), (7, 0.074, 1.10, 0.0270), (5, 0.050, 2.2, 0.0180))[: seg(m, 3, 2, 1)]):
        for i in range(np_):
            b = (i + 0.5 * ring) / np_ * TAU + turn
            d, s = A([math.sin(b), 0, math.cos(b)]), A([math.cos(b), 0, -math.sin(b)])
            e = d / math.hypot(1, lift) + A([0, lift / math.hypot(1, lift), 0])
            q = [c, c + e * L * 0.62, c + e * L + [0, L * 0.20, 0]]
            V = A([q[0] - s * w * 0.35, q[0] + s * w * 0.35, q[1] - s * w, q[1] + s * w, q[2]])
            col = mix("#f2b9bf", "#fffaf2", A([0, 0, 0.75, 0.75, 1.0]))
            F = [(0, 1, 3), (0, 3, 2), (2, 3, 4)]
            # (thin petals let the light through: both faces are lit as if they looked up)
            F = F + [(a_ + 5, c_ + 5, b_ + 5) for a_, b_, c_ in F]
            m.add(np.concatenate([V, V]), F, np.zeros((10, 2)), np.concatenate([col, col * 0.97]), K_PLAIN, N=np.broadcast_to(d * 0.45 + [0, 1, 0], (len(F) * 3, 3)))
    m.lathe([(0.017, 0.0), (0.021, 0.014), (0.012, 0.022), (0, 0.024)], YOLK, seg(m, 7, 5, 3), warp=lambda P: P + c + [0, 0.008, 0])


def tuft(m, x, z, h, n, seed, y=0.0, out=0.0):
    """Long rushes in a clump, each its own curve."""
    R = np.random.default_rng(seed)
    n = seg(m, n, n // 2, 4)
    P, F, C = [], [], []
    for i in range(n):
        b, L = i * 2.4 + R.random() * 0.8, h * R.uniform(0.55, 1.05)
        d, s = A([math.sin(b), 0, math.cos(b)]), A([math.cos(b), 0, -math.sin(b)])
        o, w, spread = A([x, y, z]) + d * R.uniform(0, 0.025), 0.0125 * R.uniform(0.8, 1.3) * (1.8 if m.lod == 2 else 1), R.uniform(0.25, 0.75)
        k = seg(m, 4, 2, 1)
        t = np.linspace(0, 1, k + 1)
        c = o + d * (L * spread * t**1.8)[:, None] + A([0, 1, 0]) * (L * (t - 0.22 * spread * t**2.6))[:, None]
        ws = w * (1 - t**2.2)
        at = len(P) * 1
        for j in range(k):
            P += [c[j] - s * ws[j], c[j] + s * ws[j]]
        P.append(c[k])
        idx = lambda j, e: at + (2 * j + e if j < k else 2 * k)
        for j in range(k):
            q = [(idx(j, 0), idx(j, 1), idx(j + 1, 1))] + ([(idx(j, 0), idx(j + 1, 1), idx(j + 1, 0))] if j < k - 1 else [])
            F += q + [(a_, c_, b_) for a_, b_, c_ in q]
        g = rgb(LEAF) * R.uniform(0.82, 1.15)
        C += [np.clip(g * (0.62 + 0.55 * tt) + [0.10 * tt, 0.07 * tt, 0], 0, 1) for tt in np.repeat(t[:-1], 2)] + [np.clip(g * 1.2 + [0.1, 0.07, 0], 0, 1)]
    P = A(P)
    m.add(P, F, np.zeros((len(P), 2)), A(C), K_PLAIN, N=np.broadcast_to([0.0, 1.0, 0.25], (len(F) * 3, 3)))  # (lit from above, like the grass)


def star(m, p, r, seed, up=(0, 1, 0)):
    """A small white flower with five petals."""
    if m.lod == 2:
        return
    R = np.random.default_rng(seed)
    up = A(up, float) / np.linalg.norm(up)
    X = np.cross(up, [0.3, 0.1, 1.0])
    X /= np.linalg.norm(X)
    Z = np.cross(X, up)
    p, V, F, C = A(p, float), [], [], []
    turn = R.random() * TAU
    for i in range(5):
        b = i / 5 * TAU + turn
        d, s = X * math.sin(b) + Z * math.cos(b), X * math.cos(b) - Z * math.sin(b)
        at = len(V)
        V += [p + up * 0.002, p + d * r * 0.62 + s * r * 0.36 + up * r * 0.22, p + d * r + up * r * 0.12, p + d * r * 0.62 - s * r * 0.36 + up * r * 0.22]
        F += [(at, at + 1, at + 2), (at, at + 2, at + 3), (at, at + 2, at + 1), (at, at + 3, at + 2)]
        C += [rgb("#eadfca"), rgb(PETAL), rgb("#ffffff"), rgb(PETAL)]
    m.add(A(V), F, np.zeros((len(V), 2)), A(C), K_PLAIN, crease=60)
    if m.lod == 0:
        q = [p + up * r * 0.26] + [p + up * r * 0.10 + (X * math.sin(b) + Z * math.cos(b)) * r * 0.24 for b in np.linspace(0, TAU, 6)[:-1]]
        m.add(A(q), [(0, 1 + i, 1 + (i + 1) % 5) for i in range(5)], np.zeros((6, 2)), YOLK, K_PLAIN, crease=80)


def spring(m, stones):
    """A kind god's: the pool, the threads of water that fill it, moss on the stones, lilies, rushes and small white flowers."""
    R = np.random.default_rng(12)
    moss(m, stones, R)
    kerbs(m, R)
    pool(m)
    step(m)
    for i, b in enumerate((-1.36, -0.66, 0.76, 1.44) if m.lod < 2 else ()):
        with m.growing((0.12, 0.34, 0.24, 0.46)[i]):
            trickle(m, b, 0.965, 0.128, 0.785, i)
    for i, (x, z, r, flower) in enumerate(((-0.56, 0.46, 0.092, 1), (0.60, 0.42, 0.098, 1), (0.43, 0.65, 0.070, 1), (-0.36, 0.72, 0.072, 1), (-0.70, 0.27, 0.062, 0), (0.75, 0.24, 0.058, 0), (0.55, 0.16, 0.070, 1), (-0.52, 0.15, 0.066, 1), (0.16, 0.83, 0.046, 0))[: seg(m, 9, 9, 4)]):
        with m.growing((0.40, 0.48, 0.72, 0.62, 0.36, 0.44, 0.84, 0.78, 0.56)[i]):
            lily(m, x, z, r * 1.28, 20 + i, bool(flower))
    # rushes at the sides and behind, where nobody comes in
    for i, (b, r, h) in enumerate(((1.22, 1.10, 0.25), (-1.30, 1.10, 0.27), (1.62, 1.13, 0.30), (-1.70, 1.12, 0.26), (2.25, 1.12, 0.24), (-2.35, 1.13, 0.27), (2.90, 1.14, 0.22), (-0.92, 1.12, 0.17), (0.90, 1.12, 0.16), (-2.9, 1.13, 0.2))):
        with m.growing(0.25 + 0.5 * R.random()):
            tuft(m, math.sin(b) * r, math.cos(b) * r, h * 1.45, 17, 60 + i)
    # flowers in the moss, and in the grass round the stones
    for i in range(seg(m, 44, 20, 0)):
        b = R.uniform(0.42, TAU - 0.42)
        on = R.random() < 0.55
        r = R.uniform(0.93, 1.03) if on else R.uniform(1.12, 1.24)
        with m.growing(0.40 + 0.55 * R.random()):
            star(m, (math.sin(b) * r, 0.128 if on else R.uniform(0.03, 0.07), math.cos(b) * r), R.uniform(0.017, 0.026), 100 + i, (math.sin(b) * 0.5, 1, math.cos(b) * 0.5))


# ---- a cruel god's ----

def spine(m, b, r, h, w, lean, seed, side=0.0, *, rows=None, hot=0.0):
    """One blade of black glass: few, wide, flat faces that run to a point, chipped here and there.
    `hot` (HOT) is glass that is always awake, whatever its god is like: a Spike's, or the Pit's."""
    R = np.random.default_rng(seed)
    n = seg(m, R.integers(5, 7), 4, 3)
    a = (np.arange(n) + R.uniform(-0.22, 0.22, n)) / n * TAU
    a = np.append(a, a[0] + TAU)
    q = R.uniform(0.75, 1.15, n)
    q = np.append(q, q[0])
    rows = rows or [(-0.10, 1.10), (0.05, 1.0), (0.42, 0.72), (0.80, 0.30), (1.0, 0.0)] if m.lod < 2 else [(-0.10, 1.1), (0.45, 0.66), (1.0, 0.0)]
    P = []
    for j, (t, k) in enumerate(rows):
        # each step up is a little turned and shifted, as glass breaks
        kk = k * (1 + (R.uniform(-0.10, 0.10, n) if 0 < j < len(rows) - 1 else np.zeros(n)))
        kk = np.append(kk, kk[0])
        P.append(np.stack([np.sin(a) * q * kk * w, np.full(n + 1, t * h), np.cos(a) * q * kk * w * 0.80], -1))
    if seed % 4 == 1:  # (snapped off short, on the slant)
        rows, P = rows[:-1] + [(rows[-2][0] + 0.02, 0.0)], P[:-1]
        P[-1][:, 1] += P[-1][:, 0] * 1.1
        P.append(np.broadcast_to(P[-1][:-1].mean(0), (n + 1, 3)))
    P = A(P)
    uv = np.stack(np.broadcast_arrays(np.arange(n + 1.0) + hot, (A([t for t, _ in rows]) * h)[:, None] + 0.5 + 4 * (seed % 4)), -1)  # (v tells how high up it is: see `grownGlass`)
    with m.at((math.sin(b) * r, 0, math.cos(b) * r), b, lean, side):
        m.grid(P, uv, np.clip(rgb("#17161a") * R.uniform(0.8, 1.35), 0, 1), K_GLASS, 0, 14)


def glass(m, stones):
    """Black glass through the hearthstones: thickets at both sides of the fire, and a crown of great blades behind."""
    R = np.random.default_rng(31)
    for i, st in enumerate(stones):
        with m.growing(-(0.04 + 0.7 * R.random())):
            P, F, _ = shell(m, st, lambda h, n: h * 0 + 0.030, seed=i)
            F = F[(P[F][..., 1] > 0).any(1)]
            C = mix(CHAR, "#4a4343", np.clip(0.4 + 0.8 * vnoise(P, 8, i), 0, 1))
            m.add(P, F, np.stack([CHARRED + 1.5 + P[:, 0], P[:, 2] + P[:, 1]], 1), C, K_GLASS, crease=36)
    with m.growing(-0.02):
        z = np.zeros
        k, n = seg(m, 3, 2, 1), seg(m, 30, 16, 9)
        a, t = np.linspace(0, TAU, n + 1), np.linspace(1, 0, k + 1)[:, None]
        P = np.stack(np.broadcast_arrays(np.sin(a) * 0.93 * t, 0.026 + 0.004 * (1 - t), np.cos(a) * 0.93 * t), -1)
        m.grid(P, np.stack([SCORCHED + 1.5 + P[..., 0], P[..., 2]], -1), CHAR, K_GLASS, 0, 60)
    # (angle from the front, distance, height, thickness, lean, when)
    thicket = [(1.06, 0.90, 0.24, 0.062, 0.44, 0.62), (1.22, 0.96, 0.44, 0.080, 0.34, 0.24), (1.36, 1.06, 0.26, 0.060, 0.56, 0.68), (1.44, 0.94, 0.66, 0.094, 0.26, 0.14), (1.60, 1.10, 0.38, 0.070, 0.48, 0.52), (1.70, 0.98, 0.86, 0.108, 0.26, 0.34)]
    behind = [(1.98, 1.12, 1.22, 0.128, 0.25, 0.50), (2.24, 1.14, 1.64, 0.150, 0.20, 0.78), (2.52, 1.12, 1.30, 0.128, 0.16, 0.62), (2.80, 1.14, 0.92, 0.106, 0.20, 0.42), (3.03, 1.13, 0.60, 0.086, 0.26, 0.30), (1.86, 1.22, 0.46, 0.076, 0.50, 0.58), (2.12, 1.26, 0.56, 0.080, 0.46, 0.44), (2.40, 1.24, 0.44, 0.072, 0.50, 0.70), (2.68, 1.24, 0.36, 0.066, 0.52, 0.56)]
    k = 0
    for s in (-1, 1):
        for b, r, h, w, lean, when in thicket + behind:
            k += 1
            if m.lod == 2 and h < 0.45:
                continue
            h *= R.uniform(0.86, 1.12)
            with m.growing(-min(0.86, when * R.uniform(0.85, 1.15))):
                spine(m, s * (b + R.uniform(-0.04, 0.04)), r, h, w * (1.25 if m.lod == 2 else 1), lean * R.uniform(0.85, 1.15), 200 + k, R.uniform(-0.12, 0.12))
