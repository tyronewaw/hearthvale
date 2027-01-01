"""The four buildings that move how people feel (src/sim/comfort.ts): a Well and Baths that they come to love, a Spike and a Pit
that they go in dread of. Held to their drawings, design/sheets/{well,spike,baths,pit}.webp.
"""
from __future__ import annotations

import os
import sys

from hearthside import CHAR, CHARRED, HOT, LEVEL, LUSH, MOSS, MOSSY, SCORCHED, lily, shell, spine, star, tuft
from thatching import *  # noqa: F401,F403
from thatching import A, K_CLOTH, K_DAUB, K_PLAIN, K_STONE, K_WOOD, Model, TAU, math, mix, np, rgb, seg, vnoise
from carpentry import K_GLASS, K_WATER, K_WICKER
from parts import basket, bench, lantern, pot
from workplaces import Screen, trodden

#: Where the shader looks for each round of water, and for the Pit's hole (`basin` and `hole` in src/render/surfaces.ts): u is this much + x.
WELL, BATHS, HOLE = -8.0, -16.0, -31.0
STAKE = "#2b2522"


def ring(m, R, n, size, y, seed, *, skip=0.0, high=0.7, cols=GREYS):
    """A course of big cut stones laid in a ring at height y, `size` (half thickness, half height)."""
    R_ = np.random.default_rng(seed)
    k = n if m.lod < 2 else max(6, n // 2)
    laid = []
    for i in range(k):
        b = skip + (i + 0.5) / k * (TAU - 2 * skip)
        wide = (TAU - 2 * skip) * R / k * 0.545
        t, h = size
        laid.append(((math.sin(b) * R, y + h * R_.uniform(0.94, 1.06), math.cos(b) * R), (wide, h * 1.12, t * R_.uniform(0.95, 1.08)), seed * 50 + i, cols[R_.integers(len(cols))], b, seg(m, 2, 1, 0)))
        pos, half, key, col, b, sub = laid[-1]
        m.rock(pos, half, key, col, ry=b, sub=sub, flat=0.18)
    return laid


def mossy(m, stones, seed, much=0.5):
    """Moss on the tops of some stones and down their sides, there always."""
    R = np.random.default_rng(seed)
    for i, st in enumerate(stones):
        if R.random() > much:
            continue
        b, hang, side = st[4], R.uniform(-0.10, 0.18), R.uniform(-0.5, 0.5)
        P, F, k = shell(m, st, lambda h, n: 0.42 * (n[:, 1] * 0.95 - 0.52 + hang + side * (n[:, 0] * math.cos(b) - n[:, 2] * math.sin(b))), ragged=0.10 if m.lod < 2 else 0, seed=seed + i)
        if not len(F):
            continue
        if m.lod == 2:
            m.add(P, F, np.zeros((len(P), 2)), mix(MOSS, LUSH, 0.5), K_PLAIN, crease=75)
            continue
        C = np.stack([np.full(len(P), 0.55), np.full(len(P), 0.75), 0.75 * np.clip(0.5 + 2.4 * k, 0, 1)], 1)
        m.add(P, F, np.stack([MOSSY + 2 + P[:, 0] + P[:, 1] * 0.7, P[:, 2] + P[:, 1] * 0.7], 1), C, K_WATER, crease=75)


def disc(m, R, y, u, kind, col="#7fd6cb", dv=0.0):
    """A flat round whose picture is all worked out by the shader, from its own x and z."""
    a, t = np.linspace(0, TAU, seg(m, 36, 20, 12) + 1), A([[1.0], [0.0]])
    P = np.stack(np.broadcast_arrays(np.sin(a) * R * t, y, np.cos(a) * R * t), -1)
    m.grid(P, np.stack([u + P[..., 0], dv + P[..., 2]], -1), col, kind, 0, 60)


def meadow(m, R, n, seed, *, skip=0.0, h=0.11, blooms=10):
    """Grass and a few daisies at the foot of a wall."""
    rnd = np.random.default_rng(seed)
    for i in range(seg(m, n, n * 2 // 3, 0)):
        b = skip + (i + rnd.random()) / n * (TAU - 2 * skip)
        tuft(m, math.sin(b) * R, math.cos(b) * R, h * rnd.uniform(0.7, 1.25), 9, seed + i)
    for i in range(seg(m, blooms, blooms // 2, 0)):
        b, r = skip + rnd.random() * (TAU - 2 * skip), R * rnd.uniform(1.0, 1.10)
        star(m, (math.sin(b) * r, rnd.uniform(0.045, 0.085), math.cos(b) * r), rnd.uniform(0.020, 0.030), seed + 90 + i, (math.sin(b) * 0.5, 1, math.cos(b) * 0.5))


# ---- the Well ----

def bucket(m, pos, s=1.0, seed=0):
    n = seg(m, 14, 8, 5)
    with m.at(pos, ry=seed, s=s):
        m.lathe([(0.036, 0.0), (0.050, 0.082), (0.043, 0.082), (0.034, 0.02), (0, 0.02)], "#a87649", n, K_WOOD, 0)
        if m.lod == 0:
            for y, r in ((0.018, 0.0395), (0.064, 0.0485)):
                m.tube([(math.sin(b) * r, y, math.cos(b) * r) for b in np.linspace(0, TAU, 15)], 0.0038, "#5d4630", 4, caps=None)
        if m.lod < 2:
            m.tube([(math.cos(b) * 0.047, 0.078 + math.sin(b) * 0.055, 0) for b in np.linspace(0, math.pi, 8)], 0.0032, CORD, 4, caps=None)


def well(lod):
    """A ring of old mossy stones with clear water in it, a winding roller on two roped posts, and a hat of straw over it all."""
    m = Model(lod)
    R, top, level = 0.375, 0.235, 0.120
    low = ring(m, R + 0.020, 12, (0.085, 0.060), -0.005, 3)
    open_ = 0.66  # the daub at the front, half its width in radians
    high = ring(m, R, 9, (0.082, 0.066), 0.105, 4, skip=open_ - 0.02)
    mossy(m, low, 21, 0.35)
    mossy(m, high, 22, 0.85)
    # the painted front: one broad smoothed block
    face = lambda q, y, off: np.stack(np.broadcast_arrays(np.sin(q) * (R + 0.082 + off - 0.10 * np.clip((np.abs(q) - open_ + 0.10) / 0.10, 0, 1) ** 2 * 0.25 + 0.006 * np.sin(y * 24)), y, np.cos(q) * (R + 0.082 + off - 0.10 * np.clip((np.abs(q) - open_ + 0.10) / 0.10, 0, 1) ** 2 * 0.25 + 0.006 * np.sin(y * 24))), -1)
    q = np.linspace(-open_, open_, seg(m, 22, 11, 5))[None]
    y = A([0.092, 0.10, 0.16, 0.222, 0.240])[:, None]
    P = face(q, y, A([-0.02, 0, 0.004, 0, -0.016])[:, None])
    inner = np.stack([np.sin(q[0]) * (R - 0.078), np.full(q.shape[1], 0.236), np.cos(q[0]) * (R - 0.078)], -1)
    down = inner - [0, 0.09, 0]
    P = np.concatenate([P, (P[-1] * 0.5 + inner * 0.5 + [0, 0.006, 0])[None], inner[None], down[None]])
    t = np.clip(0.55 * vnoise(P, 9, 4) + 0.15, 0, 1)
    m.grid(P, np.stack(np.broadcast_arrays(q[0] * 1.0, np.arange(len(P))[:, None] * 0.11), -1), mix(PLASTER, "#cdb083", t), K_DAUB, 0, 60)
    zigzag(m, lambda qq, yy, o: face(qq, yy, o + 0.004), -open_ * 0.93, open_ * 0.93, 0.160, 0.030, 0.030, 5, seed=4)
    # its throat, and the water
    m.lathe([(0.30, 0.02), (0.304, 0.235)][::-1], "#6d6a60", seg(m, 24, 14, 8), K_STONE)
    disc(m, 0.302, level, WELL, K_WATER)
    # the posts stand on the stones, and carry the roller and the roof
    for s in (-1, 1):
        pole(m, (s * 0.352, 0.16, -0.02), (s * 0.345, 0.84, -0.02), 0.039, 5 + s, caps=None, ties=(0.19,), taper=0.92, lump=0.2, col="#74543c")
        if lod < 2:
            lash(m, (s * 0.351, 0.52, -0.02), (0, 1, 0), 0.041, 3, 9 + s)
    pole(m, (-0.42, 0.52, 0.016), (0.43, 0.52, 0.016), 0.030, 12, lump=0.14, taper=0.96, col="#8a6547")
    if lod < 2:
        pole(m, (0.43, 0.52, 0.016), (0.43, 0.60, 0.05), 0.012, 13, caps="flat")
        pole(m, (0.43, 0.60, 0.05), (0.50, 0.60, 0.05), 0.012, 14, caps="flat")
        for i in range(seg(m, 7, 3, 0)):
            lash(m, (-0.10 + i * 0.027 * (1 if lod == 0 else 2), 0.52, 0.016), (1, 0, 0), 0.030, 1, i, cord=0.0085)
        m.tube([(-0.05, 0.50, 0.05), (-0.052, 0.40, 0.05), (-0.048, 0.315, 0.05)], 0.0065, CORD, 5, caps=None)
        bucket(m, (-0.048, 0.19, 0.05), 1.0, 0.4)
        bucket(m, (0.10, 0.237, -0.37), 1.1, 1.3)
        pot(m, -0.20, -0.325, 0.62, CLAY, 1, y=0.236, pattern=2)
    surf, width, slope = turned(cone(0.50, 0.775, 0.045, 1.17, 0.12))
    thatch(m, surf, width, slope, 33, th=0.070, tufts=1.0, hem=1.1, inside=0.018)
    crown(m, 0, 1.165, 0, 0.075, 3)
    topknot(m, 0, 1.19, 0, 0.038, 3, 0.07)
    # somewhere to sit
    m.rock((0.47, 0.030, 0.30), (0.085, 0.046, 0.070), 81, GREYS[1], ry=0.5, sub=seg(m, 2, 1, 0))
    m.rock((0.48, 0.095, 0.30), (0.125, 0.036, 0.100), 82, GREYS[2], ry=0.7, sub=seg(m, 2, 1, 0), flat=0.45)
    lantern(m, (-0.30, 0.79, 0.235), 1.6, 0.06)
    meadow(m, 0.49, 22, 300, h=0.095, blooms=14)
    m.meta = dict(smoke=None, fire=None, r=0.56, h=1.28)
    return m


# ---- the Spike ----

_scowl = None


def scowl():
    """A face cut in charred wood to be afraid of, one unit high: [(points, faces, normals) per lod], paint(points) → colours, kinds."""
    global _scowl
    if _scowl:
        return _scowl
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../creatures"))
    from sculpt import Sculpt
    S = Sculpt()
    S.joint("b", (0, 0, 0))
    S.ball((0, 0.53, 0), (0.43, 0.50, 0.23), "b", 0.03)
    S.ball((0, 0.16, 0.06), (0.25, 0.19, 0.20), "b", 0.05)  # the jaw
    S.ball((0.26, 0.42, 0.13), (0.13, 0.11, 0.12), "b", 0.04, sym=True)  # hard cheeks
    S.limb((0.36, 0.86, 0.10), (0.06, 0.665, 0.265), 0.068, 0.062, "b", 0.022, sym=True)  # the brows drive down to the nose
    S.limb((0, 0.70, 0.22), (0, 0.43, 0.355), 0.052, 0.078, "b", 0.022)
    S.ball((0.075, 0.42, 0.29), (0.055, 0.045, 0.06), "b", 0.018, sym=True)
    for x, z in ((0.0, 0.30), (0.055, 0.29)):  # furrows between them
        S.limb((x, 0.93, z - 0.08), (x * 0.5, 0.77, z), 0.013, 0.016, "b", 0.012, "-", sym=x > 0)
    eye = (0.185, 0.600, 0.205)
    S.ball(eye, (0.135, 0.062, 0.10), "b", 0.014, "-", True, (0, 0.25, 0.42))
    S.ball((eye[0], eye[1], eye[2] - 0.035), (0.105, 0.060, 0.075), "b", 0.004, sym=True, turn=(0, 0.25, 0.42))
    # a mouth dragged down at its corners and full of teeth
    for a, b in (((0, 0.265, 0.27), (0.13, 0.262, 0.23)), ((0.13, 0.262, 0.23), (0.235, 0.200, 0.15))):
        S.limb(a, b, 0.056, 0.050, "b", 0.016, "-", sym=True)
    for x, z in ((0.030, 0.225), (0.090, 0.212), (0.150, 0.180), (0.203, 0.135)):
        drop = max(0.0, x - 0.10) * 0.55
        S.ball((x, 0.290 - drop, z), (0.029, 0.038, 0.035), "b", 0.003, sym=True)
        S.ball((x, 0.236 - drop, z - 0.004), (0.027, 0.034, 0.032), "b", 0.003, sym=True)
    for x0, y0, x1, y1 in ((0.10, 0.365, 0.285, 0.215),):  # creases from nose to jaw
        S.limb((x0, y0 + 0.02, 0.27), (x1, y1 - 0.02, 0.11), 0.014, 0.018, "b", 0.014, "-", sym=True)
    meshes = S.surface(5200, 900, 260, res=0.012)

    def paint(p):
        q = p.copy()
        q[:, 0] = np.abs(q[:, 0])
        grain = 1 + 0.16 * vnoise(p * [3.2, 0.7, 3.2], 7, 3) + 0.10 * vnoise(p, 15, 5)
        c = np.repeat(rgb("#5b4334")[None], len(p), 0) * np.clip(grain, 0.6, 1.5)[:, None]
        c *= np.clip(0.78 + (q[:, 2:3] - 0.10) * 1.3, 0.55, 1.18)  # soot in the hollows, worn on the ridges
        d = (q - eye) / [0.118, 0.056, 0.2]
        cs, sn = math.cos(-0.42), math.sin(-0.42)
        e = np.hypot((d[:, 0] * cs * 0.118 - d[:, 1] * sn * 0.056) / 0.104, (d[:, 0] * sn * 0.118 + d[:, 1] * cs * 0.056) / 0.050)
        eyes = (e < 1) & (q[:, 2] > 0.13)
        c[eyes] = rgb("#ffd2a0")
        drop = np.maximum(0, q[:, 0] - 0.10) * 0.55
        mouth = (np.abs(q[:, 1] + drop - 0.263) < 0.062) & (q[:, 0] < 0.232) & (q[:, 2] > 0.02)
        tooth = mouth & (np.abs((q[:, 0] - 0.030 + 0.030) % 0.060 - 0.030) < 0.0255) & (np.abs(q[:, 1] + drop - 0.263) > 0.006) & (q[:, 2] > 0.19 - q[:, 0] * 0.34)
        c[mouth] = rgb("#1a0f0b")
        c[tooth] = rgb("#e9dcc0")
        return np.clip(c, 0, 1), eyes
    _scowl = ([(*q,) for q in meshes], paint)
    return _scowl


def face(m, pos, size, ry=0.0, rx=0.0):
    meshes, paint = scowl()
    P, F, N = meshes[min(m.lod, len(meshes) - 1)]
    c, eyes = paint(P.copy())
    lit = eyes[F].sum(1) >= 2
    uv = np.stack([P[:, 0] * 2.0, P[:, 1] * 1.4], 1)
    with m.at(pos, ry=ry, rx=rx, s=size):
        m.add(P, F[~lit], uv, c, K_WOOD, N=N)
        if lit.any():
            m.add(P, F[lit], uv * [0.3, 1] + [HOT - 1.0, 0], c, K_GLASS, N=N)  # (and they are hot)


def spike(lod):
    """One great blade of black glass with fire in its veins, set in the burnt foot of a tree that has been given a face."""
    m = Model(lod)
    R = np.random.default_rng(6)
    disc(m, 0.64, 0.012, HOT + SCORCHED + 1.5, K_GLASS, CHAR, 0.40)
    # the stump: a trunk that spreads into roots
    h, n, k = 0.47, seg(m, 44, 22, 10), seg(m, 9, 5, 3)
    a, t = np.linspace(0, TAU, n + 1), np.linspace(0, 1, k + 1)[:, None]
    roots = 7
    toe = np.clip(0.5 - 0.5 * np.cos(a * roots + 0.9 * np.sin(a * 2)), 0, 1) ** 1.3
    r = 0.168 + 0.016 * np.cos(a * 11 + 1) * (lod < 2) + (1 - t) ** 2.6 * (0.060 + 0.135 * toe)
    P = np.stack(np.broadcast_arrays(np.sin(a) * r, t * h - 0.02 * (1 - t), np.cos(a) * r), -1)
    P += (vnoise(P * [2.2, 0.6, 2.2], 8, 3) * 0.012)[..., None] * np.stack([np.sin(a), a * 0, np.cos(a)], -1)
    P[:, -1] = P[:, 0]
    C = mix("#57402f", "#2a201b", np.clip(0.95 - 1.5 * t + 0.5 * vnoise(P, 7, 5) - 0.25 * toe, 0, 1))
    m.grid(P, np.stack(np.broadcast_arrays(a / TAU * 4, t * h * 2), -1), C, K_WOOD, 0, 55)
    top = np.stack([P[-1] * [0, 1, 0], P[-1]])
    m.grid(top[::-1], np.stack([np.zeros((2, n + 1)) + a / TAU * 4, np.broadcast_to([[0.3], [0.0]], (2, n + 1))], -1), "#3a2c22", K_WOOD, 0, 40)
    # the blade, and the splinters round its root
    rows = [(0.0, 1.0), (0.22, 0.80), (0.50, 0.525), (0.78, 0.24), (1.0, 0.0)] if lod < 2 else [(0.0, 1.0), (0.5, 0.52), (1.0, 0.0)]
    with m.at((0, 0.40, 0)):
        spine(m, 0.3, 0, 1.78, 0.168, 0, 402, rows=rows, hot=HOT)
        for i, (b, hh) in enumerate(((0.95, 0.46), (-1.0, 0.36), (2.1, 0.58), (-2.2, 0.34), (3.1, 0.44), (-1.6, 0.22))[: seg(m, 6, 5, 3)]):
            spine(m, b, 0.132, hh, 0.052, 0.10, 410 + i * 4, rows=rows, hot=HOT)
    # rope: one thick turn round its collar, two slung round the face
    if lod < 2:
        ring_ = lambda y, rr, dip, cord, s: m.tube([(math.sin(b) * rr, y - dip * (0.5 + 0.5 * math.cos(b)) + 0.006 * math.sin(b * 3 + s), math.cos(b) * (rr + dip * 0.9 * (0.5 + 0.5 * math.cos(b)))) for b in np.linspace(0, TAU, seg(m, 34, 17, 8))], cord, "#a98457", seg(m, 7, 5, 3), caps=None, seed=s, lump=0.10)
        ring_(0.452, 0.186, 0.0, 0.019, 1)
        ring_(0.425, 0.183, 0.0, 0.015, 2)
        for y, rr, s in ((0.300, 0.186, 3), (0.268, 0.191, 4), (0.190, 0.212, 5)):  # (these bind the face on, and end behind it)
            m.tube([(math.sin(b) * (rr + 0.022 * math.cos(b) ** 2), y + 0.008 * math.sin(b * 3 + s), math.cos(b) * (rr + 0.022)) for b in np.linspace(0.62, TAU - 0.62, seg(m, 30, 15, 8))], 0.016, "#a98457", seg(m, 7, 5, 3), caps="round", seed=s, lump=0.10)
    face(m, (0, 0.118, 0.150), 0.335)
    # torn cloth under its chin, in the tribe's colour
    x, v = np.linspace(-1, 1, seg(m, 15, 8, 4)), np.linspace(0, 1, seg(m, 6, 4, 2))[:, None]
    torn = 0.030 * np.abs(((x * 2.6 + 0.3) % 1) - 0.5) * 2 + 0.022 * np.sin(x * 9 + 1)
    for f in (False, True):
        Q = np.stack(np.broadcast_arrays(x * (0.078 + 0.016 * (1 - v)), torn * (1 - v) + 0.012 + v * 0.155, 0.262 - 0.055 * v**2 + 0.014 * np.sin(x * 6.5) * (1 - v * 0.5) + 0.020 * (1 - v)), -1)
        m.grid(Q, np.stack(np.broadcast_arrays(x * 0.5, v), -1), "#d9d9d9" if f else "#ffffff", K_CLOTH, 1, 70, flip=f)
    # stakes leaning out all round, but for the way in
    k = seg(m, 15, 15, 9)
    for i in range(k):
        b = 0.62 + (i + R.uniform(-0.22, 0.22)) / (k - 1) * (TAU - 1.24)
        d, L, out = A([math.sin(b), 0, math.cos(b)]), R.uniform(0.27, 0.43), R.uniform(0.20, 0.42)
        p0 = d * R.uniform(0.385, 0.44)
        mid, tip = p0 + d * L * out * 0.42 + [0, L * 0.5, 0], p0 + d * L * out + [0, L, 0]
        m.tube([p0 - [0, 0.03, 0], mid, tip], [0.0215, 0.0160, 0.0015], STAKE, seg(m, 6, 5, 3), caps=None, lump=0.14, seed=i)
    for i in range(seg(m, 16, 7, 0)):  # chips of glass thrown about
        b, rr = R.random() * TAU, R.uniform(0.34, 0.56)
        m.rock((math.sin(b) * rr, 0.012, math.cos(b) * rr), (R.uniform(0.012, 0.034), 0.013, R.uniform(0.010, 0.020)), 700 + i, "#221f22", ry=b * 3, sub=0)
    m.meta = dict(smoke=None, fire=None, r=0.56, h=2.18)
    return m


# ---- the Baths ----

PALE = ("#f2ead8", "#e6ddc8", "#fbf4e4", "#dcd2bd", "#eee4cf")


def curved(r0, y0, r1, y1, span, inward=False, k=0.16):
    """A strip of roof that follows an arc round the back, from its eave (r0, y0) up to its ridge (r1, y1)."""
    way = -1 if inward else 1

    def surf(u, t, off):
        u, t, off = np.broadcast_arrays(A(u, float), A(t, float), A(off, float))
        h = lambda q: y0 + (y1 - y0) * ((1 + k) * q - k * q * np.abs(q))
        r, y = r0 + (r1 - r0) * t, h(t)
        dr, dy = r1 - r0, (h(t + 1e-3) - h(t - 1e-3)) / 2e-3
        g = np.hypot(dr, dy)
        b = math.pi + (u - 0.5) * span * way
        q = r + way * dy / g * off
        return np.stack([np.sin(b) * q, y + abs(dr) / g * off, np.cos(b) * q], -1)
    return surf, (lambda t: span * (r0 + (r1 - r0) * max(t, 0))), float(math.hypot(r1 - r0, y1 - y0))


def folded(m, x, y, z, ry, n=3, seed=0):
    """A pile of folded cloths."""
    for i in range(n if m.lod < 2 else 0):
        with m.at((x, y + i * 0.027, z), ry=ry + math.pi / 2 + 0.10 * math.sin(i * 2.1 + seed)):
            m.tube([(0, 0.014, -0.085), (0, 0.014, 0.085)], 0.058, ("#e9e2d0", "#a9c3dc", "#f3eee2")[(i + seed) % 3], seg(m, 8, 5, 3), K_CLOTH, caps="flat", flat=0.25, seed=i)


def slab(m, x, y, z, w, h, d, seed, col):
    """A worn step: a broad flat stone with its corners rubbed round, its top at y."""
    n = seg(m, 40, 20, 8)
    a = np.linspace(0, TAU, n + 1)
    sq = (np.abs(np.sin(a)) ** 5 + np.abs(np.cos(a)) ** 5) ** (-1 / 5)
    rows = A([(1.00, -h), (1.02, -h * 0.5), (1.0, -0.018), (0.975, -0.004), (0.90, 0.0), (0.0, 0.0)] if m.lod < 2 else [(1.0, -h), (1.0, 0.0), (0.0, 0.0)])
    P = np.stack([np.sin(a) * sq * rows[:, :1] * w, np.broadcast_to(rows[:, 1:], (len(rows), n + 1)), np.cos(a) * sq * rows[:, :1] * d], -1) + [x, y, z]
    if m.lod < 2:
        P = P + np.stack([vnoise(P, 4, seed), 0.35 * vnoise(P, 5, seed + 1), vnoise(P, 4, seed + 2)], -1) * 0.016
        P[:, -1] = P[:, 0]
    C = np.clip(rgb(col) * (1 + 0.10 * vnoise(P, 8, seed))[..., None], 0, 1)
    m.grid(P, np.stack([P[..., 0] + P[..., 1] * 0.4, P[..., 2] - P[..., 1]], -1) * 2, C, K_STONE, 0, 42)


LAMPLIT = 28.0  # where the wall behind the Baths lies in the painting of daub


def baths(lod):
    """A round pool of warm water brimming between pale smooth stones, two broad steps down into it, and a deep roof of straw
    that curves round behind it over a painted wall, with curtains tied back."""
    m = Model(lod)
    R, level, span = 0.74, 0.142, 2.96
    trodden(m, 1.06, col="#b39a70")
    skip = 0.37
    n = seg(m, 19, 19, 11)
    rnd = np.random.default_rng(8)
    for i in range(n):
        b = skip + (i + 0.5) / n * (TAU - 2 * skip)
        front = 0.5 + 0.5 * math.cos(b)  # the big ones are at the front; they are smaller where the wall is
        t, h = 0.066 + 0.046 * front, 0.088 + 0.018 * front
        m.rock((math.sin(b) * (R + t * 0.80), 0.095 * (0.9 + 0.2 * front), math.cos(b) * (R + t * 0.80)), ((TAU - 2 * skip) * (R + t) / n * 0.56, h, t * rnd.uniform(1.0, 1.12)), 900 + i, PALE[rnd.integers(5)], ry=b, sub=seg(m, 2, 1, 0), flat=0.16, planes=8)
    slab(m, 0, 0.172, 0.845, 0.305, 0.17, 0.125, 941, PALE[2])
    slab(m, 0, 0.090, 1.010, 0.355, 0.11, 0.115, 942, PALE[0])
    # its floor: pale pebbles, seen when it stands dry
    m.lathe([(0.77, 0.145), (0.74, 0.050), (0.62, 0.032), (0.0, 0.028)], lambda P: mix("#a99f86", "#857a62", np.clip(0.5 + 0.9 * vnoise(P, 11, 4), 0, 1)), seg(m, 30, 18, 10), K_STONE, uvrep=9)
    if lod < 2:
        for i in range(seg(m, 26, 10, 0)):
            b, r = rnd.random() * TAU, math.sqrt(rnd.random()) * 0.64
            m.rock((math.sin(b) * r, 0.034, math.cos(b) * r), (rnd.uniform(0.015, 0.035), 0.012, rnd.uniform(0.012, 0.028)), 960 + i, PALE[i % 5], ry=b * 3, sub=0)
    disc(m, 0.40, 0.046, BATHS, K_WATER)  # what is left in the bottom when it runs dry
    with m.growing(0.97):
        disc(m, 0.775, level, BATHS, K_WATER)
        with m.at((0, level - LEVEL, 0)):
            for i, (x, z, r, flower) in enumerate(((-0.46, 0.30, 0.088, 1), (0.50, 0.24, 0.080, 1), (0.30, 0.50, 0.060, 0), (-0.28, 0.52, 0.055, 0), (-0.60, 0.05, 0.060, 0), (0.58, -0.06, 0.070, 1))[: seg(m, 6, 6, 2)]):
                lily(m, x, z, r, 40 + i, bool(flower))
    # the wall behind, painted on both its sides
    h = 0.80
    first = len(m.parts)
    s = Screen(m, 1.02, 1.36, h, 0.0, 6)
    inner = [first + 1, len(m.parts)]
    zigzag(m, s.inn, -0.90, 0.90, 0.47, 0.075, 0.070, 5, seed=3, flip=True, wob=0.008)
    for i in inner:  # (its inside is lit by the lanterns: `surfaces.ts` knows it by where it lies in the painting, a long way along)
        P, F, uv, *rest = m.parts[i]
        m.parts[i] = (P, F, np.stack([LAMPLIT + np.arctan2(P[:, 0], -P[:, 2]), P[:, 1]], -1), *rest)
    zigzag(m, s.out, -0.98, 0.98, 0.42, 0.060, 0.060, 7, seed=5, wob=0.008)
    # the posts: two that the curtains hang by at the open ends, and two in the wall
    at = lambda b, r, y: A([math.sin(b) * r, y, -math.cos(b) * r])  # (b from the middle of the back)
    for i, b in enumerate((-1.36, 1.36, -0.46, 0.46)):
        near = i < 2
        r = 0.965 if near else 0.955
        pole(m, at(b, r, -0.04), at(b, r - 0.02, 0.99 if near else 0.90), 0.054 if near else 0.044, 60 + i, caps=None, ties=(0.47,) if near else (0.60,), lump=0.2, col="#74543c")
        if near and lod < 2:
            with m.at(tuple(at(b * 0.91, 0.93, 0.0)), ry=-b * 0.91):
                drape(m, 0.30, 0.90, 0.0, side=-int(np.sign(b)), seed=i, tie=0.52)
    # benches against the wall, jars, and cloths to dry yourself with
    for i, b in enumerate((-0.80, 0.80)):
        p = at(b, 0.925, 0)
        bench(m, p[0], p[2], -b, 0.44, 30 + i)
        q = at(b + 0.10, 0.925, 0.155)
        folded(m, q[0], 0.150, q[2], -b, 3, i)
        for d in (-0.13, -0.24) if i == 0 else (-0.14,):
            j = at(b + d, 0.925, 0)
            pot(m, j[0], j[2], 0.62, (CLAY, "#c98b5a")[i], 3 + i, y=0.145, pattern=i)
    # gourd lanterns along it for the night, each at a height of its own
    for b, r, y in ((-1.16, 0.88, 0.86), (-0.28, 0.88, 0.83), (0.34, 0.88, 0.87), (1.18, 0.88, 0.84)):
        lantern(m, tuple(at(b, r, y)), 1.9, 0.07)
    # one deep roof of straw that follows the wall round
    for surf, width, slope, k in ((*curved(1.17, 0.735, 0.80, 1.19, span), 1), (*curved(0.56, 0.885, 0.80, 1.19, span, True), 2)):
        thatch(m, surf, width, slope, 50 + k, closed=False, th=0.085, tufts=0.9, hem=1.1, inside=0.018)
    roll = [at(b, 0.80, 1.235 + 0.008 * math.sin(b * 7)) for b in np.linspace(-span / 2 * 0.985, span / 2 * 0.985, seg(m, 25, 13, 7))]
    m.tube(roll, [0.062 + 0.008 * math.sin(i * 1.7) for i in range(len(roll))], "#f0cd86", seg(m, 12, 6, 4), K_STRAW, caps="round" if lod < 2 else "flat", lump=0.12, seed=4)
    for i in range(seg(m, 5, 5, 0)):
        k = round((i + 0.5) / 5 * (len(roll) - 1))
        lash(m, roll[k], A(roll[min(k + 1, len(roll) - 1)]) - A(roll[max(k - 1, 0)]), 0.064, 2, i, 0.008)
    meadow(m, 1.07, 30, 500, skip=0.50, h=0.095, blooms=18)
    m.meta = dict(smoke=None, fire=None, r=1.14, h=1.34)
    return m


# ---- the Pit ----

def pit(lod):
    """A hole with no bottom and a fire a long way down in it, ringed with teeth of black glass, and a crane to let a basket down."""
    m = Model(lod)
    R, rnd = 0.60, np.random.default_rng(17)
    n = seg(m, 40, 22, 14)
    a, t = np.linspace(0, TAU, n + 1), np.linspace(1, 0, seg(m, 3, 2, 1) + 1)[:, None]
    r = R * 0.97 + (1.26 - R * 0.97) * t
    P = np.stack(np.broadcast_arrays(np.sin(a) * r, 0.014 + 0.018 * (1 - t), np.cos(a) * r), -1)
    m.grid(P, np.stack([HOT + SCORCHED + 1.5 + P[..., 0], P[..., 2] + 10.40], -1), CHAR, K_GLASS, 0, 60)
    disc(m, R, 0.030, HOLE, K_GLASS, "#0c0a0a")
    # broken rock round its lip
    lip = seg(m, 24, 20, 11)
    for i in range(lip):
        b = (i + rnd.uniform(-0.2, 0.2)) / lip * TAU
        s = rnd.uniform(0.8, 1.25)
        t_ = Model(m.lod)
        t_.rock((math.sin(b) * (R + 0.045 * s), 0.022, math.cos(b) * (R + 0.045 * s)), (0.092 * s, 0.050 * s, 0.070 * s), 970 + i, "#4a4240", ry=b, sub=seg(m, 1, 1, 0))
        Q, F, C = t_.parts[0][0], t_.parts[0][1], t_.parts[0][3]
        m.add(Q, F, np.stack([HOT + CHARRED + 1.5 + Q[:, 0], Q[:, 2] + Q[:, 1]], 1), C, K_GLASS, crease=30)
    # the teeth: stout crystals shoulder to shoulder, bowed a little over the edge, and a gap at the front
    rows = [(-0.10, 0.96), (0.05, 1.0), (0.46, 0.92), (0.64, 0.62), (1.0, 0.0)] if lod < 2 else [(-0.1, 1.0), (0.5, 0.9), (1.0, 0.0)]
    k, gap = (19, 19, 13)[lod], 0.34
    for i in range(k):
        b = gap + (i + rnd.uniform(-0.18, 0.18)) / (k - 1) * (TAU - 2 * gap)
        back = 0.5 - 0.5 * math.cos(b)
        h = (0.27 + 0.20 * back) * (rnd.uniform(1.0, 1.30) if i % 2 == 0 else rnd.uniform(0.62, 0.90))
        spine(m, b, 0.775 + rnd.uniform(-0.02, 0.05), h, rnd.uniform(0.094, 0.122) * (0.95 + 0.20 * back), -rnd.uniform(0.10, 0.26), 440 + 4 * i, rnd.uniform(-0.10, 0.10), rows=rows, hot=HOT)
        if lod < 2 and i % 2:
            spine(m, b + 0.10, 0.93 + rnd.uniform(0, 0.08), h * rnd.uniform(0.35, 0.65), 0.060, rnd.uniform(-0.05, 0.25), 444 + 4 * (i + k), rnd.uniform(-0.2, 0.2), rows=rows, hot=HOT)
    for i in range(seg(m, 14, 6, 0)):  # and what has been knocked off them
        b, r_ = gap + rnd.random() * (TAU - 2 * gap), rnd.uniform(1.0, 1.18)
        m.rock((math.sin(b) * r_, 0.03, math.cos(b) * r_), (rnd.uniform(0.02, 0.05), 0.028, rnd.uniform(0.02, 0.04)), 1000 + i, "#2c2a2f", ry=b * 3, sub=0)
    # the crane, of burnt timber: a mast behind with a strut, and a long arm out over the middle
    burnt = "#4a372b"
    foot, top = A([0.66, -0.06, -0.80]), A([0.55, 1.36, -0.60])
    pole(m, foot, top + [0, 0.10, 0], 0.066, 71, taper=0.82, lump=0.24, col=burnt)
    pole(m, (1.04, -0.05, -0.74), (0.56, 0.84, -0.645), 0.046, 72, taper=0.90, lump=0.22, col=burnt)
    pole(m, (0.36, -0.05, -1.02), (0.57, 0.90, -0.70), 0.044, 73, taper=0.90, lump=0.22, col=burnt)
    arm = (A([0.80, 1.40, -0.715]), A([-0.34, 1.52, -0.02]))
    along = lambda f: arm[0] + (arm[1] - arm[0]) * f
    way = (arm[1] - arm[0]) / np.linalg.norm(arm[1] - arm[0])
    pole(m, *arm, 0.062, 74, taper=0.80, lump=0.24, col=burnt)
    hang = along(0.90)
    drop = 0.78  # where the basket hangs
    knot = A([hang[0], drop + 0.32, hang[2]])
    if lod < 2:
        lash(m, (0.585, 0.82, -0.655), (0, 1, 0), 0.082, 4, 6, 0.013)
    m.grow = -1.0  # (what hangs from the arm waits until the arm is up)
    m.tube([hang, knot], 0.012 if lod < 2 else 0.02, CORD, seg(m, 6, 4, 3), caps=None)
    if lod < 2:
        lash(m, along(0.20), way, 0.074, 5, 5, 0.014)
        lash(m, hang, way, 0.052, 3, 8, 0.012)
        lash(m, knot, (0, 1, 0), 0.016, 3, 9, 0.011)
        for i in range(4):
            b = i / 4 * TAU + 0.4
            m.tube([knot, (hang[0] + math.sin(b) * 0.155, drop + 0.14, hang[2] + math.cos(b) * 0.155)], 0.0070, CORD, 4, caps=None)
    with m.at((hang[0], drop, hang[2])):
        n_ = seg(m, 18, 9, 6)
        q = np.linspace(0, TAU, n_ + 1)
        for f in (False, True):
            m.grid(A([np.stack([np.sin(q) * rr, q * 0 + y, np.cos(q) * rr], -1) for rr, y in ((0.0, 0.0), (0.095, 0.0), (0.135, 0.06), (0.155, 0.14))]), np.stack(np.broadcast_arrays(q / TAU * 2, A([[0], [0.3], [0.8], [1.5]])), -1), "#8f6c42" if f else "#c79a58", K_WICKER, flip=f)
        m.tube([(math.sin(b) * 0.157, 0.142, math.cos(b) * 0.157) for b in q], 0.014, "#a8783e", seg(m, 6, 4, 3), caps=None)
    # a rag of the tribe's cloth tied round its arm
    for i, (f0, w, L) in enumerate(((0.60, 0.11, 0.30), (0.69, 0.10, 0.21))):
        c0 = along(f0) - [0, 0.045, 0]
        v, q = np.linspace(0, 1, seg(m, 7, 4, 2))[:, None], np.linspace(-1, 1, seg(m, 9, 5, 3))
        torn = 0.07 * np.abs(((q * 1.6 + 0.2 + i) % 1) - 0.5) * 2 + 0.02 * np.sin(q * 9)
        off = q * w / 2
        sway = 0.020 * np.sin(q * 5 + v * 3 + i) * v
        Q = np.stack(np.broadcast_arrays(c0[0] - way[0] * off + way[2] * sway, c0[1] - way[1] * off - v * (L - torn), c0[2] - way[2] * off - way[0] * sway), -1)
        for f in (False, True):
            m.grid(Q, np.stack(np.broadcast_arrays(q * 0.25, v * 0.6), -1), "#d4d4d4" if f else "#ffffff", K_CLOTH, 1, 70, flip=f)
        if lod < 2:
            lash(m, c0 + [0, 0.045, 0], way, 0.058, 2, 20 + i, 0.012)
    m.grow = 0.0
    # the boards they are walked out on
    for s in (-1, 1):
        m.tube([(s * 0.115, 0.050, 1.12), (s * 0.110, 0.070, 0.50)], 0.026, "#4d3a2c", seg(m, 6, 5, 4), caps="flat", lump=0.1, seed=s)
    for i in range(nb := seg(m, 8, 8, 4)):
        z = 1.10 - (i + 0.5) / nb * 0.66
        with m.at((rnd.uniform(-0.012, 0.012), 0.090 + (1.1 - z) * 0.03, z), ry=math.pi / 2 + rnd.uniform(-0.04, 0.04)):
            m.tube([(0, 0, -0.170), (0, 0, 0.170)], 0.66 / nb * 0.56, ("#8d6c4e", "#7a5b41", "#97765a")[i % 3], seg(m, 6, 5, 4), caps="flat", flat=0.34, lump=0.08, seed=i, crease=30)
    # boards over it, while nobody who would use it is listening
    with m.growing(-0.95):
        nb = seg(m, 9, 9, 5)
        for i in range(nb):
            x = (i + 0.5) / nb * 2 - 1
            half = math.sqrt(max(0.05, 1 - x * x)) * (R + 0.07)
            ends = rnd.uniform(-0.035, 0.035, 2)
            m.tube([(x * (R + 0.03), 0.118, -half + ends[0]), (x * (R + 0.03), 0.114, half + ends[1])], (R + 0.03) / nb * 1.02, ("#8d6c4e", "#7a5b41", "#97765a")[i % 3], seg(m, 6, 5, 4), caps="flat", flat=0.28, lump=0.06, seed=i, crease=30)
        for s in (-1, 1):
            pole(m, (-0.50, 0.146, s * 0.27), (0.50, 0.150, s * 0.25), 0.032, 90 + s, lump=0.2)
    m.meta = dict(smoke=None, fire=None, r=1.16, h=1.70)
    return m
