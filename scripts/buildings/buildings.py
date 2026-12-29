"""Every building in Hearthvale, built by hand from scripts/buildings/carpentry.py: seven sizes of home, from a tiny tent to the great lodge, the
Hearth, the work buildings, the Shrine and the pet's pen, at three levels of detail. All original designs.

usage: python scripts/buildings/buildings.py [name …]     writes src/assets/buildings/<name><lod>.bin and models.json
Look at them in the game with `npm run buildshots`.
"""
from __future__ import annotations

import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from carpentry import *  # noqa: E402,F403
from carpentry import A, TAU, icosphere, K_CLOTH, K_DAUB, K_GLOW, K_PATTERN, K_PLAIN, K_RUNE, K_STONE, K_STRAW, K_WICKER, K_WOOD, Model, arc, outline, rgb, vnoise  # noqa: E402
from clay import CLAY_BUILD  # noqa: E402
from parts import *  # noqa: E402,F403


# ---- homes ----

def sized(m, s):
    """The whole building made smaller or bigger, and what the game knows of it with it."""
    m.parts = [(P * s, *rest) for P, *rest in m.parts]
    m.meta = {k: [x * s for x in v] if isinstance(v, list) else v * s if v else v for k, v in m.meta.items()}
    return m


def pup(lod):
    """Size 1: a tiny tent for one, somebody's first night on new land: a hide over a ridge pole, pegged out, a bedroll inside."""
    m = Model(lod)
    H, W, Z = 0.47, 0.27, 0.35
    nz, ns = seg(m, 24, 10, 4), seg(m, 9, 5, 2)
    v = np.linspace(-1, 1, nz + 1)  # from the back to the front
    ridge = H * (0.80 + 0.20 * (v + 1) / 2) - 0.022 * np.cos(v * math.pi / 2) + 0.02 * np.clip(v - 0.8, 0, 1)
    wide = W * (0.90 + 0.10 * (v + 1) / 2)

    def at(q, side, lift=0.0, f=None):
        """The hide on one side: q from the hem (0) up to the ridge (1)."""
        q = A(q, float)[:, None]
        r, w, z = (ridge, wide, v) if f is None else (np.interp(f, v, ridge), np.interp(f, v, wide), A(f, float))
        x = w * (1 - q) - 0.030 * np.sin(q * math.pi) * (1 + 0.25 * np.sin(z * 9))
        hem = 0.016 * (0.5 - 0.5 * np.cos((z + 1) * 3 * math.pi)) * (1 - q) ** 3  # it lifts between the pegs
        n = lift * A([r[0], w[0]]) / math.hypot(r[0], w[0])
        return np.stack(np.broadcast_arrays(side * (x + n[0]), q * r + hem + n[1], z * Z + 0.05 * np.clip(z - 0.7, 0, 1) * q), -1)
    q = np.linspace(0, 1, ns + 1)
    hides = ("#e2c793", "#cfab74", "#d9bb87")
    for side in (-1, 1):
        P = at(q, side)
        panel = ((v + 1) * 1.5).astype(int).clip(0, 2)
        C = A([rgb(hides[(k + (side > 0)) % 3]) for k in panel])[None] * np.where(q < 0.12, 0.74, 1.0)[:, None, None]
        C = C * (1 + 0.12 * vnoise(P.reshape(-1, 3), 7, 3).reshape(P.shape[:2]))[..., None]
        uv = np.stack(np.broadcast_arrays(v * 1.1, q[:, None] * 1.3), -1)
        for fl in (False, True) if lod < 2 else (False,):
            m.grid(P, uv, np.clip(C * (0.7 if fl else 1), 0, 1), K_CLOTH, 0, 70, flip=(side > 0) ^ fl)
        # one painted band in the tribe's colour
        qq = np.linspace(0.40, 0.62, seg(m, 4, 3, 2))
        vv = 1 - 1 / 4
        m.grid(at(qq, side, 0.005), np.stack(np.broadcast_arrays((v + 1) * 2.5, (vv + 0.01 + 0.23 * (qq - qq[0]) / (qq[-1] - qq[0]))[:, None]), -1), "#dcc08d" if lod < 2 else WHITE, K_PATTERN if lod < 2 else K_CLOTH, 1, flip=side > 0)
        if lod == 0:  # stitched seams, pegs along the hem
            for f in (-0.333, 0.333):
                m.tube(at(np.linspace(0.02, 0.98, 8), side, 0.004, A([f]))[:, 0], 0.0042, "#9a7646", 4, caps=None)
            for f in (-0.97, -0.33, 0.33, 0.97):
                a = at(A([0.0]), side, 0, A([f]))[0, 0]
                m.tube([a + [side * 0.045, 0.030, 0], a + [side * 0.018, -0.02, 0]], [0.010, 0.006], ASH, 5, caps="round")
                m.tube([a + [side * 0.034, 0.020, 0], a + [-side * 0.004, 0.016, 0]], 0.0035, ROPE, 4, caps=None)
    # the poles: crossed at either end, a ridge pole lashed between them
    top = lambda e: np.interp(e, v, ridge)
    for e in (-1, 1):
        z, h = e * (Z - 0.012), top(e)
        for side in (-1, 1):
            foot = A([side * (np.interp(e, v, wide) - 0.012), -0.02, z + side * 0.008])
            tip = A([-side * 0.055, h + 0.10 + 0.02 * side, z + side * 0.008])
            m.tube([foot, tip], [0.0135, 0.010], BARK if side * e > 0 else OAK, seg(m, 7, 4, 3), caps="round", lump=0.08, seed=5 + side + e)
        if lod < 2:
            m.tube([(math.sin(b) * 0.026, h + 0.010 + 0.012 * math.cos(b * 2), z + math.cos(b) * 0.026) for b in np.linspace(0, TAU, 9)], 0.007, ROPE, seg(m, 5, 3, 3), caps=None)
    m.tube([(0, top(-1) - 0.012, -Z - 0.05), (0, H * 0.88 - 0.03, 0), (0, top(1) - 0.008, Z + 0.09)], 0.012, OAK, seg(m, 7, 4, 3), caps="round", lump=0.08, seed=9)
    # the back is laced shut
    w = np.linspace(-1, 1, seg(m, 8, 4, 2) + 1)
    bw, bh = wide[0] - 0.012, ridge[0] - 0.006
    m.grid(A([np.stack([w * bw, w * 0 + 0.004, w * 0 - Z + 0.02], -1), np.stack([w * bw * 0.45, bh * (1 - np.abs(w) * 0.45), w * 0 - Z + 0.012], -1)]), np.stack(np.broadcast_arrays(w * 0.5, A([[0], [1.0]])), -1), "#c49c64", K_CLOTH, flip=True)
    if lod == 0:
        for i in range(4):
            y = 0.09 + i * 0.075
            m.tube([(-0.026, y, -Z + 0.004), (0.026, y + 0.012, -Z + 0.004)], 0.0045, ROPE, 4, caps=None)
    # inside: a mat, a bedroll with a blanket in the tribe's colour, and the dark behind it, with a light in it at night
    m.grid(A([[(-W * 0.9, 0.006, z), (W * 0.9, 0.006, z)] for z in (Z - 0.02, -Z + 0.03)]), A([[(0, 0), (1.6, 0)], [(0, 2.2), (1.6, 2.2)]]), "#c29a5c", K_WICKER)
    x = np.linspace(-0.17, 0.17, 5)
    m.grid(A([np.stack([x, 0.30 * (1 - np.abs(x) / 0.20) + 0.02, x * 0 - 0.17], -1), np.stack([x * 0.98, x * 0 + 0.008, x * 0 - 0.17], -1)]), A([np.stack([x + 0.5, x * 0 + 1], -1), np.stack([x + 0.5, x * 0], -1)]), HUTTED, K_GLOW, flip=True)
    if lod < 2:
        with m.at((0.03, 0, 0.09), ry=0.10):
            n = seg(m, 12, 6, 3)
            b = np.linspace(-0.2, math.pi + 0.2, n + 1)
            for z0, z1, r, col, t in ((-0.26, 0.10, 0.072, "#e8e8e8", 1), (0.06, 0.15, 0.076, CREAM, 0)):
                zz = np.r_[z1 + 0.022, z1 + 0.018, np.linspace(z1, z0, seg(m, 6, 3, 1) + 1)]
                rr = np.r_[0.05, 0.72, zz[2:] * 0 + 1] * r  # (rounded off where it is turned back)
                m.grid(A([np.stack([np.cos(b) * q * 1.35, np.maximum(np.sin(b) * q * (0.86 + 0.10 * math.sin(z * 40)), 0.004), b * 0 + z], -1) for z, q in zip(zz, rr)]), np.stack(np.broadcast_arrays(b * 0.12, zz[:, None] * 2.2), -1), col, K_CLOTH, t, flip=True)
            m.lathe([(0.0, -0.05), (0.034, -0.045), (0.040, 0), (0.034, 0.045), (0, 0.05)], "#eadbb8", seg(m, 10, 6, 4), K_CLOTH, warp=lambda P: P[:, [1, 0, 2]] * [1.5, 1, 1] + [0, 0.040, 0.195])
        # one flap tied back, the other hanging half across
        z, h, hw = Z + 0.012, top(1), wide[-1]
        f = np.linspace(0, 1, seg(m, 8, 4, 2) + 1)[:, None]
        for side, reach, col in ((1, 0.07, "#dcc08d"), (-1, 0.13, "#d3b27c")):
            edge = np.concatenate([side * hw * (1 - f), h * f, f * 0 + z], 1)
            g = np.linspace(0, 1, 5)
            wave = 0.014 * np.sin(g * 9)[None, :, None] * (1 - f)[:, None] * A([0, 0, 1])
            wid = reach * (1 - f) ** 0.7 * (1 - 0.55 * np.exp(-(((f - 0.40) / 0.16) ** 2)) * (side > 0))
            P = edge[:, None] + g[None, :, None] * wid[:, None] * A([-side, 0.02, 0.10]) + wave
            for fl in (False, True):
                m.grid(P, np.stack(np.broadcast_arrays(g * 0.3, f * 0.9), -1), A(rgb(col)) * (0.8 if fl else 1), K_CLOTH, flip=(side > 0) ^ fl, crease=80)
        # what they brought with them: a pack, a gourd, a staff leaning on the poles, and the smallest of fires
        with m.at((-0.36, 0, 0.16), ry=0.5):
            sack(m, 0, 0, 0.72, seed=3, col="#b98f58")
            m.tube([(-0.07, 0.155, 0), (0.07, 0.155, 0)], 0.026, "#ececec", seg(m, 9, 6, 4), K_CLOTH, 1, caps="round")
        pot(m, -0.33, 0.33, 0.52, CLAY, seed=2, pattern=1)
        with m.at((0.20, 0, 0.60)):
            for i in range(6):
                b = i / 6 * TAU
                m.rock((math.sin(b) * 0.072, 0.012, math.cos(b) * 0.072), (0.030, 0.025, 0.027), 70 + i, GREYS[i % 5], ry=b, sub=1)
            m.lathe([(0.066, 0.0), (0.04, 0.010), (0, 0.013)], "#4a3b32", 9, K_DAUB)
            for i in range(3):
                b = i * 2.1 + 0.4
                m.tube([(math.sin(b) * 0.058, 0.014, math.cos(b) * 0.058), (-math.sin(b) * 0.014, 0.045, -math.cos(b) * 0.014)], 0.0095, INKY, 5, caps="flat", seed=i)
    m.meta = dict(smoke=[0.20, 0.07, 0.60], fire=None, r=0.38, h=0.58)
    return m


def tent(lod):
    """Size 2: hides stretched over poles, laced down the front, with a flap folded back."""
    m = Model(lod)
    H, R = 1.02, 0.46
    n, rows = seg(m, 64, 24, 8), seg(m, 12, 6, 2)
    poles = 8
    a = np.linspace(0, TAU, n + 1)

    def at(b, t, lift=0.0):
        b, t = np.broadcast_arrays(A(b, float), A(t, float))
        pole = np.abs(np.sin(b * poles / 2)) ** 0.7
        r = (R * (1 - t * 0.93) + lift) * (1 - (0.07 if lod < 2 else 0) * pole * (1 - t) * (0.4 + 1.2 * np.sin(np.clip(t, 0, 1) * math.pi)))
        r = r * (1 + 0.03 * np.sin(b * 2 + 1) * (1 - t))
        return np.stack([np.sin(b) * r + 0.03 * t * t, t * H, np.cos(b) * r - 0.02 * t], -1)
    hides = ("#e6cf9f", "#d3b27c", "#dcc08d", "#c9a570")
    t = np.linspace(0, 1, rows + 1)[:, None]
    P = at(a, t)
    panel = ((a / TAU * poles + 0.5).astype(int)) % poles
    C = A([rgb(hides[(k * 7 + 1) % 4]) for k in panel])[None] * np.where(t < 0.1, 0.72, np.where(t > 0.9, 0.55, 1.0))[..., None]
    C = C * (1 + 0.10 * vnoise(P.reshape(-1, 3), 5, 2).reshape(P.shape[:2]))[..., None]
    m.grid(P, np.stack(np.broadcast_arrays(a / TAU * 6, t * 2.2), -1), np.clip(C, 0, 1), K_CLOTH, 0, 70)
    # painted bands
    for t0, t1, row in ((0.30, 0.44, 0), (0.60, 0.66, 1)) if lod < 2 else ((0.3, 0.44, 0),):
        tt = np.linspace(t0, t1, seg(m, 4, 3, 2))[:, None]
        v0 = 1 - (row + 1) / 4
        k = round(TAU * R * (1 - t0) / ((t1 - t0) * H * 4))
        m.grid(at(a, tt, 0.006), np.stack(np.broadcast_arrays(a / TAU * k, v0 + 0.01 + 0.23 * (tt - t0) / (t1 - t0)), -1), "#dcc08d" if lod < 2 else WHITE, K_PATTERN if lod < 2 else K_CLOTH, 1)
    if lod < 2:
        # seams stitched along the poles, poles crossing at the top, a rope round them
        for i in range(poles):
            b = i * TAU / poles
            if i and lod == 0:
                m.tube([at(b, q, 0.004) for q in np.linspace(0.02, 0.92, 8)], 0.005, "#9a7646", 4, caps=None)
            d = A([math.sin(b), 0, math.cos(b)])
            m.tube([(0.02, H * 0.9, -0.015), A([0.045, H + 0.17 + 0.04 * (i % 3), -0.03]) - d * 0.13], [0.013, 0.010], BARK if i % 2 else OAK, seg(m, 6, 4, 3), caps="round", seed=i)
        for d in (0, 0.02, 0.04):
            if lod == 0:
                m.tube([(0.03 + math.sin(b) * 0.05, H * 0.935 + d, -0.02 + math.cos(b) * 0.05) for b in np.linspace(0, TAU, 11)], 0.011, ROPE, 5, caps=None)
        for i in range(10 if lod == 0 else 0):  # pegs
            b = (i + 0.5) * TAU / 10
            p = at(b, 0.0)
            d = A([math.sin(b), 0, math.cos(b)])
            m.tube([p + d * 0.05 + [0, 0.045, 0], p + d * 0.02 + [0, -0.02, 0]], [0.011, 0.006], ASH, 5, caps="round")
    # the way in: a tall slit with a flap folded back, lacing pins above it
    w, h = 0.30, 0.56
    b = np.linspace(-w, w, seg(m, 6, 4, 2) + 1)
    slope = h / H
    top = np.clip(slope * (1 - np.abs(b / w) ** 1.3), 0.012, 1)
    G = A([at(b, b * 0 + 0.01, 0.008), at(b, top, 0.008)])
    m.grid(G, A([np.stack([b / w * 0.5 + 0.5, b * 0], -1), np.stack([b / w * 0.5 + 0.5, b * 0 + 1], -1)]), HUTTED, K_GLOW)
    if lod < 2:
        e0, e1 = at(w, 0.01, 0.012), at(0.0, slope, 0.014)
        f = np.linspace(0, 1, 6)[:, None]
        edge = e0 * (1 - f) + e1 * f
        out = A([0.15, 0.03, 0.05]) * (1 - f) ** 0.8
        F0 = np.stack([edge, edge + out * 0.55 + [0, 0, 0.03], edge + out], 1)
        for fl in (False, True):
            m.grid(F0, np.stack(np.broadcast_arrays(A([0, 0.2, 0.4]), f * 1.2), -1), "#a98455" if not fl else "#dcc08d", K_CLOTH, flip=fl, crease=80)
        for i in range(5 if lod == 0 else 0):
            t_ = slope + 0.05 + i * 0.065
            c = at(0.0, t_, 0.012)
            m.tube([c - [0.034, 0.003, 0], c + [0.034, 0.003, 0]], 0.0055, OAK, 5, caps="round")
        # a cooking fire out front
        for i in range(7):
            b = i / 7 * TAU
            m.rock((0.44 + math.sin(b) * 0.105, 0.018, 0.46 + math.cos(b) * 0.105), (0.042, 0.034, 0.036), 70 + i, GREYS[i % 5], ry=b, sub=1)
        m.lathe([(0.10, 0.0), (0.06, 0.016), (0, 0.02)], "#4a3b32", 9, K_DAUB, warp=lambda P: P + [0.44, 0, 0.46])
        for i in range(3):
            b = i * 2.1 + 0.4
            m.tube([(0.44 + math.sin(b) * 0.085, 0.02, 0.46 + math.cos(b) * 0.085), (0.44 - math.sin(b) * 0.02, 0.06, 0.46 - math.cos(b) * 0.02)], 0.014, INKY, 6, caps="flat", seed=i)
        basket(m, -0.42, 0.30, 0.085, 0.09, "fruit", seed=3)
    m.meta = dict(smoke=[0.44, 0.1, 0.46], fire=None, r=0.52, h=1.2)
    return sized(m, 0.86)


def cottage(m, L, R, h, H, n, seed, *, over=0.17, lean=(0.03, -0.03), hood=False, windows=(), posts=8, pattern=0, dye=(1,), pal=FRESH, flag=True, doorway=True, th=0.062, daub=DAUB, sun=0.075, side=-1, pole=0.3):
    """A daubed, thatched house of any size: L > 0 makes it long. `windows` are (x, angle) round the wall."""
    skip = ([(0.0, 0.0, 0.26 if not hood else 0.3)] if doorway else []) + [(x, a, 0.17) for x, a in windows]
    footing(m, L, R, seed, skip=0.17 if doorway else 0)
    wall(m, L, R, h, seed, pattern=pattern, daub=daub, posts=spread(L, R, posts, skip))
    slope = roof(m, L, R + over, h - 0.055, H, n, seed + 1, lean=lean, dye=dye, pal=pal, th=th, soffit=R * 1.0, brow=0.12 if doorway and not hood else 0)
    if doorway:
        with m.at((0, 0, R + 0.012)):
            door(m, seed=seed, hood=hood, sun=sun if hood else 0, side=side)
    for i, (x, a) in enumerate(windows):
        with m.at((x + math.sin(a) * (R * 1.03 + 0.008), h * 0.55, math.cos(a) * (R * 1.03 + 0.008)), ry=a):
            window(m, seed=seed + i, shutter=1 if i % 2 else -1)
    if L == 0:
        top = slope(0.0, 1.0)
        crown(m, (lean[0], top[1] - 0.03, lean[1]), 0.055 + R * 0.05, flag, seed, pole=pole)
    return slope


def hut(lod):
    """Size 3: a beehive of thatch, roped down against the wind with stones."""
    m = Model(lod)
    R, y0, H = 0.44, 0.27, 0.86
    footing(m, 0, 0.42, 11, skip=0.2)
    wall(m, 0, 0.42, 0.42, 11, pattern=0, band=(0.34, 0.66), wicker=0.22, posts=spread(0, 0.42, 9, [(0, 0, 0.24)]), post_r=0.024)

    def bend(P):
        """The brim lifts over the door, and the crown leans."""
        f = np.clip((P[:, 1] - y0) / H, 0, 1.2)
        b = np.arctan2(P[:, 0], P[:, 2])
        g = np.exp(-((b / 0.44) ** 2)) * (P[:, 2] > 0)
        d = np.stack([0.05 * f**2, g * 0.34 * np.clip(1 - f * 1.25, 0, 1) ** 1.2, g * 0.17 * np.clip(1 - f * 1.5, 0, 1) - 0.03 * f**2], 1)
        w = vnoise(P, 2.1, 12)[:, None] * 0.018 * np.stack([np.sin(b), b * 0, np.cos(b)], 1)
        return P + d + w * (1 - f[:, None] ** 3)

    def surf(u, t, off):
        b, q = A(u, float) * TAU, A(t, float) * math.pi / 2
        r, y = (R + 0.10) * np.cos(np.clip(q, -0.3, math.pi / 2)) ** 0.82, H * np.sin(q) + 0.07 * np.clip(A(t, float), 0, 1) ** 6
        nr, ny = np.cos(q) * H, np.sin(q) * R
        g = np.maximum(np.hypot(nr, ny), 1e-6)
        r = r + nr / g * off
        return np.stack([np.sin(b) * r, y0 + y + ny / g * off, np.cos(b) * r], -1)
    m.courses(surf, lambda t: TAU * max(0.05, (R + 0.10) * math.cos(t * math.pi / 2) ** 0.82), 1.28, 7, 12, FRESH, th=0.055, dye=(1,), warp=bend, bundle=0.08)
    n = seg(m, 40, 20, 9)
    b = np.linspace(0, TAU, n + 1)
    m.grid(A([np.stack([np.sin(b) * r, b * 0 + y, np.cos(b) * r], -1) for r, y in ((0.41, y0 + 0.13), (R + 0.09, y0 + 0.004))]), np.stack(np.broadcast_arrays(b / TAU * 7, A([[0], [0.4]])), -1), "#7d6238", K_STRAW, flip=True, warp=bend)
    if lod < 2:
        over = lambda b, t, off=0.048: bend(surf(A([b / TAU]), A([t]), A([off])))[0]
        for i in range(10):  # ropes from the crown, each with a stone to hold it
            b = (i + 0.5) * TAU / 10
            m.tube([over(b, t) for t in np.linspace(0.0, 0.93, seg(m, 14, 6, 3))] [::-1] + [over(b, 0.0, 0.03) - [0, 0.09, 0]], 0.0085, ROPE, seg(m, 5, 3, 3), caps=None, seed=i)
            p = over(b, 0.0, 0.03) - [0, 0.125, 0]
            m.rock(tuple(p), (0.045, 0.052, 0.042), 800 + i, GREYS[i % 5], ry=b, sub=1)
        for t in (0.30, 0.56, 0.77):
            m.tube([over(b, t, 0.052) for b in np.linspace(0, TAU, seg(m, 41, 21, 9))], 0.0085, ROPE, seg(m, 5, 3, 3), caps=None)
    with m.at((0, 0, 0.45)):
        door(m, 0.26, 0.50, seed=11, sun=0, side=1)
    top = bend(surf(A([0.0]), A([1.0]), A([0.0])))[0]
    crown(m, (top[0], top[1] - 0.03, top[2]), 0.07, False, 11)
    with m.at((math.sin(-1.0) * 0.47, 0.19, math.cos(-1.0) * 0.47), ry=-1.0):
        shield(m, 0.07)
    pot(m, 0.42, 0.50, 0.95, seed=1)
    if lod < 2:
        logs(m, -0.68, -0.05, 3, 0.26, 0.036, ry=1.45, seed=3)
        stool(m, -0.40, 0.56, seed=2)
        basket(m, 0.56, 0.36, 0.075, 0.08, "bread", seed=3)
    m.meta = dict(smoke=[0.05, 1.2, -0.03], fire=None, r=0.58, h=1.4)
    return sized(m, 0.88)


def round_hut(lod):
    """Size 4: a round hut with a thatched porch, a window either side and a garden."""
    m = Model(lod)
    cottage(m, 0, 0.53, 0.68, 0.98, 7, 23, over=0.19, hood=True, windows=((0, 1.15), (0, -1.35)), posts=11, pattern=2, lean=(-0.045, -0.03), dye=(1,), flag=False)
    pot(m, 0.48, 0.64, 1.0, seed=2, pattern=3)
    if lod < 2:
        pot(m, 0.63, 0.52, 0.66, CLAY2, seed=4)
        logs(m, -0.71, -0.20, 3, 0.36, 0.045, ry=1.25, seed=5)
        bench(m, 0.71, 0.06, 1.45, 0.40, 3)
        plants(m, -0.60, 0.48, 0.11, 10, 5, bloom="#e9d28a")
        plants(m, -0.71, 0.32, 0.09, 8, 6)
    m.meta = dict(smoke=[-0.045, 1.70, -0.03], fire=None, r=0.76, h=2.0)
    return m


def washing(m, a, b, seed=0, cloths=((0.1, 0.36, 0.20, 1), (0.42, 0.62, 0.16, 0), (0.68, 0.92, 0.19, 1))):
    """A line of dyed cloth between two poles whose tops are at a and b."""
    a, b = A(a, float), A(b, float)
    if m.lod == 2:
        return
    for p in (a, b):
        m.tube([(p[0], -0.03, p[2]), (p[0] * 1.01, p[1] + 0.03, p[2] * 1.01)], [0.018, 0.014], BARK, seg(m, 6, 4, 3), caps="round", seed=3)
    m.tube(arc(a, b, 7, (0, -0.03, 0)), 0.004, ROPE, 4, caps=None)
    e = (b - a) / np.linalg.norm(b - a)
    side = A([-e[2], 0, e[0]])
    for i, (u0, u1, d, k) in enumerate(cloths):
        uu, vv = np.linspace(u0, u1, 6), np.linspace(1, 0, 4)[:, None]
        P = a + (b - a) * uu[None, :, None] + A([0, -0.03, 0]) * (4 * uu * (1 - uu))[None, :, None]
        P = np.repeat(P, 4, 0) - A([0, 1, 0]) * (vv * d)[..., None] + side * (np.sin(uu * 40 + seed) * 0.012 * vv)[..., None]
        uv = np.stack(np.broadcast_arrays(uu * 1.4, -vv * d * 2), -1)
        for fl in (False, True):
            m.grid(P, uv, "#e6e6e6" if k else CREAM, K_CLOTH, k, 80, flip=fl)


def tall_house(lod):
    """Size 5: a tall house on a deck, its gable to the street, under a steep roof that sweeps up fore and aft."""
    m = Model(lod)
    fl, w, d, h = 0.17, 0.37, 0.47, 0.50
    # stone feet and stilts, a planked deck that runs out in front as a porch
    for i, (x, z) in enumerate([(x, z) for x in (-w, w) for z in (-d, 0.0, d, d + 0.27)]):
        if lod < 2:
            m.rock((x, 0.015, z), (0.082, 0.05, 0.078), 820 + i, GREYS[i % 5], sub=1)
        m.tube([(x * 1.02, -0.02, z * 1.01), (x, fl, z)], [0.044, 0.038], OAK, seg(m, 8, 5, 3), caps=None, lump=0.14, seed=i)
    z0, z1 = -d - 0.09, d + 0.33
    nb = seg(m, 13, 7, 1)
    for i in range(nb):
        q = (z1 - z0) / nb
        m.box((2 * w + 0.20 + 0.035 * ((i * 5) % 3 - 1), 0.030, q * 0.94), ASH if i % 3 else "#94693f", (0, fl + 0.008, z0 + (i + 0.5) * q), seed=i, wob=0.005)
    for x in (-w * 0.92, w * 0.92) if lod < 2 else ():
        m.tube([(x, fl - 0.028, z0 + 0.02), (x, fl - 0.028, z1 - 0.02)], 0.024, BARK, seg(m, 7, 4, 3), caps="rings", seed=2)
    with m.at((0, fl + 0.02, 0)):
        P = [(x, z) for x in (-w - 0.004, w + 0.004) for z in (-d + 0.03, -0.16, 0.16, d - 0.03)] + [(x, -d - 0.004) for x in (-0.12, 0.12)]
        walling(m, w, d, h, 37, pattern=1, posts=P)
        with m.at((0, 0, d + 0.014)):
            door(m, 0.26, 0.47, seed=37, sun=0, side=-1, step=False)
        for s in (-1, 1):
            with m.at((s * (w + 0.016), h * 0.55, 0), ry=s * math.pi / 2):
                window(m, seed=38 + s, shutter=s)
        with m.at((0, h * 0.55, -d - 0.016), ry=math.pi):
            window(m, seed=41, shutter=1)
        with m.at((0, 0, 0), ry=-math.pi / 2):
            L, W, out, wa = d + 0.15, w + 0.17, 0.20, (w, h)
            at = saddle(m, L, W, wa, 0.98, 6, 37, up=0.24, out=out, k=0.42, dye=(1,), tips=0.26)
            gable(m, at, d + 0.005, wa, L, out, W, 37, 1, loft=0.17, sun=0.062)
            gable(m, at, -d - 0.005, wa, L, out, W, 39, -1, sun=0.075)
        # the porch: carved posts under the flying gable, a rail, and a lamp from the peak
        for s in (-1, 1):
            post(m, s * w, d + 0.27, h * 0.98, 45 + s, r=0.030, y0=0.0)
            if lod < 2:
                for y in (0.13, 0.24):
                    m.tube([(s * w, y, d + 0.03), (s * w, y - 0.006, d + 0.27)], 0.014, ASH, seg(m, 6, 4, 3), caps=None, seed=s + 4)
                    m.tube([(s * w, y, d + 0.27), (s * 0.17, y + 0.004, d + 0.275)], 0.014, ASH, seg(m, 6, 4, 3), caps="rings", seed=s + 6)
                m.tube([(s * 0.17, -0.02, d + 0.275), (s * 0.17, 0.27, d + 0.275)], 0.018, BARK, seg(m, 6, 4, 3), caps="round")
        m.tube([(-w - 0.08, h * 0.96, d + 0.27), (0, h * 0.985, d + 0.272), (w + 0.08, h * 0.96, d + 0.27)], 0.026, OAK, seg(m, 8, 5, 3), caps="rings", lump=0.1, seed=7)
    for j, (z, y) in enumerate(((d + 0.42, 0.115), (d + 0.53, 0.045))):  # steps: split logs
        m.box((0.34, 0.045, 0.115), PALE if j else ASH, (0, y, z), seed=3 + j, wob=0.006, bevel=0.3)
    pot(m, 0.52, 0.66, 1.0, seed=2)
    if lod < 2:
        # firewood along one side, drying cloth on the other
        with m.at((w + 0.15, 0, -0.12), ry=0.0):
            logs(m, 0, 0, 4, 0.42, 0.040, seed=8)
        washing(m, (-0.84, 0.50, 0.42), (-0.60, 0.50, -0.42), 2)
        basket(m, -0.24, 0.70, 0.075, 0.08, "bread", y=fl + 0.02, seed=5)
        pot(m, 0.25, 0.62, 0.66, CLAY2, seed=5, pattern=2, y=fl + 0.02)
        plants(m, 0.56, 0.42, 0.10, 9, 12, bloom="#e98f6a")
    m.meta = dict(smoke=[0.0, 1.62, -0.05], fire=None, r=0.86, h=2.05)
    return m


def longhouse(lod):
    """Size 6: a long hall for several families: one great roof swept up at the ends, and a gabled porch."""
    m = Model(lod)
    w, d, h = 0.86, 0.40, 0.62
    L, W, out, wa = w + 0.12, d + 0.18, 0.20, (d, h)
    footed(m, w, d, 53, skip=0.2)
    P = [(x, s * (d + 0.004)) for s in (-1, 1) for x in (-w + 0.03, -0.56, -0.27, 0.27, 0.56, w - 0.03)]
    walling(m, w, d, h, 53, pattern=1, posts=P, post_r=0.032)
    at = saddle(m, L, W, wa, 0.92, 6, 53, up=0.20, out=out, k=0.44, pal=WORN, dye=(1,), tips=0.30, th=0.064)
    for s in (-1, 1):
        gable(m, at, s * (w + 0.005), wa, L, out, W, 55 + s, s, loft=0.16, sun=0.07)
        for x, z, a in ((s * 0.42, d + 0.016, 0), (s * 0.42, -d - 0.016, math.pi)):
            with m.at((x, h * 0.55, z), ry=a):
                window(m, seed=int(s * 7 + z * 9), shutter=s)
        with m.at((s * (w + 0.016), h * 0.5, 0), ry=s * math.pi / 2):
            window(m, 0.16, 0.16, seed=57 + s, shutter=s)
    # the porch: a little gable of its own running out from the middle of the front
    with m.at((0, 0, 0.44), ry=-math.pi / 2):
        pw = (0.24, 0.68)
        q = saddle(m, 0.40, 0.38, pw, 0.50, 4, 63, up=0.12, out=0.12, k=0.38, pal=WORN, dye=(0,), tips=0.20, ends=(1,))
        gable(m, q, 0.30, pw, 0.40, 0.12, 0.38, 63, 1, sun=0.075, planks=seg(m, 7, 5, 3))
    for s in (-1, 1):
        totem_post(m, s * 0.235, 0.79, 0.62, "ram" if s > 0 else "ape", 0, 0.042, 31 + s) if lod < 2 else post(m, s * 0.235, 0.79, 0.66, 3)
        m.tube([(s * 0.235, 0.655, 0.36), (s * 0.235, 0.65, 0.86)], 0.026, OAK, seg(m, 8, 5, 3), caps="rings", seed=s + 3)
    with m.at((0, 0, d + 0.014)):
        door(m, 0.30, 0.52, seed=53, sun=0, side=1)
    # a raised cap over the smoke hole
    ry = float(at(0.0, 1.0)[1])
    for s in (-1, 1):
        slab(m, (-0.21 * s, ry + 0.17, 0), (0.21 * s, ry + 0.17, 0), (0, -0.13, 0.21 * s), 2, 71 + s, pal=WORN, dye=(0,), th=0.042, sag=0.004)
    if lod < 2:
        for x in (-0.16, 0.16):
            m.tube([(x, ry - 0.04, 0.05), (x, ry + 0.14, 0.0)], 0.017, BARK, seg(m, 6, 4, 3), caps=None)
            m.tube([(x, ry - 0.04, -0.05), (x, ry + 0.14, 0.0)], 0.017, BARK, seg(m, 6, 4, 3), caps=None)
    m.tube([(-0.24, ry + 0.185, 0), (0.24, ry + 0.185, 0)], 0.038, "#b8985f", seg(m, 9, 6, 4), K_STRAW, caps="flat", lump=0.1)
    pennant(m, 0, ry + 0.18, 0, 0.46, 0.28, 0.16)
    if lod < 2:
        for x in (-0.68, 0.68):
            with m.at((x, h * 0.60, d + 0.03)):
                shield(m, 0.072)
        bench(m, -0.60, 0.70, 0.06, 0.38, 2)
        basket(m, 0.50, 0.72, 0.10, 0.11, "fruit", seed=7)
        logs(m, 0.62, -0.62, 4, 0.40, 0.043, ry=1.57, seed=11)
        plants(m, -0.88, 0.62, 0.11, 9, 8, bloom="#e98f6a")
    pot(m, 0.74, 0.62, 1.1, seed=2)
    pot(m, -0.36, 0.88, 0.8, CLAY2, seed=5, pattern=2)
    m.meta = dict(smoke=[0.0, ry + 0.12, 0.0], fire=None, r=1.08, h=2.0)
    return m


def terrace(m, R, h, seed, steps=True):
    """A round platform of stacked stones, paved on top, with steps up the front."""
    n, rnd = round(TAU * R / 0.21), np.random.default_rng(seed)
    if m.lod == 2:
        m.lathe([(R * 1.02, 0), (R, h), (0, h)], GREYS[0], 12, K_STONE, crease=30)
        return
    for j in range(2):
        for i in range(n):
            a = (i + 0.5 * j + rnd.uniform(-0.1, 0.1)) / n * TAU
            if steps and abs(math.atan2(math.sin(a), math.cos(a))) < 0.26:
                continue
            r = R - j * 0.03
            s = rnd.uniform(0.9, 1.1)
            m.rock((math.sin(a) * r, h * (0.22 + 0.5 * j), math.cos(a) * r), (0.115 * s, h * 0.34, 0.09), seed * 13 + i + j * 50, GREYS[rnd.integers(5)], ry=a + rnd.uniform(-0.1, 0.1), sub=1, flat=0.2 if j else 0.0)
    m.lathe([(R * 0.97, 0.01), (R * 0.93, h * 0.96), (0, h * 0.97)], "#8f8372", seg(m, 28, 16, 9), K_STONE, crease=30)
    if m.lod == 0:
        for ring, r in ((round(TAU * R * 0.86 / 0.24), R * 0.85),):
            for i in range(ring):
                a = i / ring * TAU
                m.rock((math.sin(a) * r, h * 0.965, math.cos(a) * r), (0.112, 0.028, 0.10), seed * 5 + i, GREYS[rnd.integers(5)], ry=a, sub=1, flat=0.3)
    if steps:
        for j, (z, y) in enumerate(((0.17, 0.018), (0.075, h * 0.46), (-0.02, h * 0.88))):
            for x in (-0.13, 0.13):
                m.rock((x, y, R + z), (0.15, 0.052, 0.085), seed + 90 + j * 2 + (x > 0), GREYS[(j * 2 + (x > 0)) % 5], sub=seg(m, 2, 1, 0), flat=0.35, ry=x * 0.25)


def palisade(m, R, gap, seed):
    """Sharpened logs round a yard, lashed to two rails, with a tall carved gate."""
    rnd = np.random.default_rng(seed)
    n = round(TAU * R / (0.088 if m.lod == 0 else 0.13 if m.lod == 1 else 0.6))
    for i in range(n):
        a = (i + 0.5) / n * TAU
        if abs(math.atan2(math.sin(a), math.cos(a))) < gap:
            continue
        h, r = rnd.uniform(0.40, 0.54), rnd.uniform(0.036, 0.047) * (1 if m.lod == 0 else 1.5 if m.lod == 1 else 7)
        x, z = math.sin(a) * R, math.cos(a) * R
        if m.lod == 2:
            m.box((0.62, 0.46, 0.06), OAK, (x, 0.23, z), (0, a, 0))
            continue
        lean = rnd.uniform(-0.028, 0.028, 2)
        m.tube([(x, -0.03, z), (x + lean[0], h, z + lean[1])], [r * 1.05, r * 0.96], (BARK, OAK, "#7b5231")[rnd.integers(3)], seg(m, 7, 5, 4), caps=(None, None), lump=0.1, seed=i)
        m.tube([(x + lean[0], h - 0.002, z + lean[1]), (x + lean[0] * 1.3, h + r * 2.3, z + lean[1] * 1.3)], [r * 0.96, r * 0.08], PALE, seg(m, 7, 5, 4), caps=None, seed=i)
    if m.lod < 2:
        for y in (0.13, 0.32):
            m.tube([(math.sin(a) * (R - 0.052), y + math.sin(a * 5) * 0.012, math.cos(a) * (R - 0.052)) for a in np.linspace(gap, TAU - gap, seg(m, 60, 30, 9))], 0.02, ASH, seg(m, 6, 4, 3), caps="rings", seed=2)
    gx, gz = math.sin(gap) * R, math.cos(gap) * R
    for s in (-1, 1):
        post(m, s * gx, gz, 0.98, seed + s, r=0.052, bands=(0.45, 0.5, 0.86))
    m.tube([(-gx - 0.17, 0.95, gz), (-gx * 0.5, 0.905, gz + 0.01), (gx * 0.5, 0.905, gz + 0.01), (gx + 0.17, 0.95, gz)], [0.034, 0.046, 0.046, 0.034], ASH, seg(m, 9, 5, 3), caps="rings", lump=0.1, seed=seed)
    with m.at((0, 0.905, gz + 0.055)):
        shield(m, 0.135)
    if m.lod < 2:
        for s in (-1, 1):
            lantern(m, (s * gx * 0.62, 0.88, gz + 0.02), 1.5, 0.05)
    return gx, gz


def lodge(lod):
    """Size 7: a great hall on a stone terrace, two roofs high, in a walled yard of its own."""
    m = Model(lod)
    T, R, h, H = 0.17, 0.74, 0.70, 1.18
    terrace(m, 1.06, T, 5)
    with m.at((0, T, 0)):
        wins = ((0, 0.95), (0, -0.95), (0, 1.75), (0, -1.75), (0, 2.7), (0, -2.7))
        footing(m, 0, R, 61, size=0.085, skip=0.2)
        wall(m, 0, R, h, 61, pattern=1, posts=spread(0, R, 14, [(0, 0, 0.32)] + [(x, a, 0.18) for x, a in wins]), post_r=0.034)
        t1 = 0.60
        slope = roof(m, 0, R + 0.24, h - 0.06, H, 7, 62, dye=(1,), pal=WORN, t1=t1, soffit=R, th=0.07, bundle=0.095, k=0.42)
        rho, yd = (R + 0.24) * (1 - t1), h - 0.06 + H * (0.58 * t1 + 0.42 * t1 * t1)
        # the drum between the roofs, lit all round at night
        dr, dh = rho * 1.0, 0.24
        m.lathe([(dr * 1.10, yd - 0.10), (dr, yd - 0.02), (dr, yd + dh)], OAK, seg(m, 28, 14, 8), K_WOOD, crease=40)
        k = seg(m, 10, 8, 4)
        for i in range(k):
            a = (i + 0.5) / k * TAU
            with m.at((math.sin(a) * (dr + 0.004), yd + 0.03, math.cos(a) * (dr + 0.004)), ry=a):
                opening(m, 0.12, 0.17, 0.006, 0.4)
            b = i / k * TAU
            if lod < 2:
                m.tube([(math.sin(b) * dr * 1.04, yd - 0.06, math.cos(b) * dr * 1.04), (math.sin(b) * dr * 1.03, yd + dh + 0.03, math.cos(b) * dr * 1.03)], 0.026, BARK, seg(m, 7, 5, 3), caps=None, seed=i)
        s2 = roof(m, 0, dr + 0.17, yd + dh - 0.05, 0.62, 4, 66, dye=(1,), pal=WORN, soffit=dr, th=0.06, lean=(0.0, -0.02))
        crown(m, (0, s2(0, 1)[1] - 0.03, -0.02), 0.085, True, 3, pole=0.6)
        with m.at((0, 0, R + 0.014)):
            door(m, 0.32, 0.56, seed=63, hood=True, sun=0.10)
        for i, (x, a) in enumerate(wins):
            with m.at((math.sin(a) * (R * 1.03 + 0.008), h * 0.52, math.cos(a) * (R * 1.03 + 0.008)), ry=a):
                window(m, 0.17, 0.18, seed=i, shutter=1 if i % 2 else -1)
        # great posts carrying the brim
        for i, a in enumerate((0.62, -0.62, 1.38, -1.38, 2.25, -2.25)):
            post(m, math.sin(a) * (R + 0.165), math.cos(a) * (R + 0.165), h - 0.02, 70 + i, r=0.04)
    gx, gz = palisade(m, 1.92, 0.21, 7)
    # the yard
    if lod < 2:
        for i in range(8):
            b = i / 8 * TAU
            m.rock((-1.18 + math.sin(b) * 0.17, 0.02, 0.98 + math.cos(b) * 0.17), (0.062, 0.05, 0.05), 170 + i, GREYS[i % 5], ry=b, sub=1)
        m.lathe([(0.16, 0.0), (0.09, 0.02), (0, 0.026)], "#4a3b32", 9, K_DAUB, warp=lambda P: P + [-1.18, 0, 0.98])
        for i in range(4):
            b = i * 1.57 + 0.4
            m.tube([(-1.18 + math.sin(b) * 0.13, 0.03, 0.98 + math.cos(b) * 0.13), (-1.18 - math.sin(b) * 0.02, 0.11, 0.98 - math.cos(b) * 0.02)], 0.021, INKY, 6, seed=i)
        bench(m, -1.42, 0.76, 2.2, 0.36, 2)
        bench(m, -0.93, 1.22, 0.75 + math.pi, 0.36, 3)
        logs(m, 1.38, 0.52, 4, 0.38, 0.045, ry=0.5, seed=12)
        for x, z in ((1.02, 1.12), (1.30, 0.86)):
            m.tube([(x, -0.02, z), (x, 0.42, z)], 0.017, BARK, seg(m, 6, 4, 3), caps="round")
        m.tube([(1.0, 0.40, 1.14), (1.32, 0.40, 0.84)], 0.013, ASH, seg(m, 6, 4, 3), caps="round")
        for i in range(4):  # hides drying
            c = A([1.05 + i * 0.075, 0.39, 1.09 - i * 0.07])
            u, v = np.linspace(-0.5, 0.5, 4), np.linspace(0, 1, 4)[:, None]
            P = np.stack(np.broadcast_arrays(c[0] + 0.05 * u * 0.73, c[1] - v * 0.20, c[2] - 0.05 * u * 0.69), -1) + (np.sin(v * 3 + i) * 0.01)[..., None]
            for fl in (False, True):
                m.grid(P, np.stack(np.broadcast_arrays(u * 0.2, v * 0.4), -1), ("#d3b27c", "#b98a55", "#e6cf9f", "#a8733f")[i], K_CLOTH, flip=fl, crease=80)
        basket(m, 0.62, 1.30, 0.11, 0.12, "fruit", seed=2)
        plants(m, -0.52, 1.24, 0.12, 9, 9, bloom="#e9d28a")
    pot(m, 0.42, 1.24, 1.25, seed=2)
    pot(m, -0.42, 1.24, 1.25, seed=5, pattern=2)
    for s in (-1, 1):
        pennant(m, s * 1.12, 0, 0.62 if s > 0 else 0.30, 1.75, 0.34, 0.2, r=0.017)
    m.meta = dict(smoke=[0, T + yd + dh + 0.6, 0], fire=None, r=1.65, h=2.7)
    return m


# ---- the Hearth and the work buildings (two tiles across) ----

def hearth(lod):
    """The middle of everything: a great fire in a ring of stone, benches, drums, the stores, and three carved gods."""
    m = Model(lod)
    flagstones(m, [(7, 0.52, 0.09), (11, 0.74, 0.115), (15, 0.99, 0.115)], 3)
    # the fire bowl, two courses of stone
    rnd = np.random.default_rng(6)
    if lod < 2:
        for j, (n, r, y, s) in enumerate(((13, 0.405, 0.055, 0.092), (12, 0.375, 0.155, 0.082))):
            for i in range(n):
                a = (i + 0.5 * j) / n * TAU
                m.rock((math.sin(a) * r, y, math.cos(a) * r), (s * 1.12, s * 0.72, s * 0.92), 300 + i + j * 20, GREYS[rnd.integers(5)], ry=a, sub=seg(m, 2, 1, 0))
    else:
        m.lathe([(0.46, 0), (0.44, 0.2), (0.33, 0.2), (0.3, 0.1)], GREYS[0], 8, K_STONE, crease=30)
    m.lathe([(0.33, 0.09), (0.2, 0.12), (0, 0.13)], "#54423a", seg(m, 14, 8, 6), K_DAUB)
    for i in range(seg(m, 7, 5, 3)):
        a = i / 7 * TAU + 0.2
        p = A([math.sin(a), 0, math.cos(a)])
        m.tube([p * 0.27 + [0, 0.13, 0], p * -0.03 + [0, 0.36 + 0.02 * (i % 2), 0]], [0.045, 0.036], INKY, seg(m, 8, 5, 3), caps="round", lump=0.2, seed=i)
    for i, a in enumerate((0.55, -0.55, 1.75, -1.75)):
        bench(m, math.sin(a) * 0.80, math.cos(a) * 0.80, a, 0.46, 20 + i)
    # three gods watch over it: the ram, the ape and the cock
    totem_post(m, 0.98, -0.62, 0.86, "ram", -1.0, 0.085, 31)
    totem_post(m, -0.98, -0.62, 0.86, "cock", 1.0, 0.085, 33)
    # the store, thatched, against the north wind
    with m.at((0, 0, -1.02)):
        shed(m, 0.74, 0.92, (0.36, 0.66), (-0.36, 0.60), 0.2, seed=21, n=3, dye=(0,), r=0.034, sag=0.02)
        # woven back, a shelf, and what the village has put by
        if lod < 2:
            u = np.linspace(-0.6, 0.6, 9)
            for fl in (False, True):
                m.grid(A([np.stack([u, u * 0 + y, u * 0 - 0.2], -1) for y in (0.0, 0.42)]), A([np.stack([u * 2.4, u * 0 + v], -1) for v in (0, 0.9)]), "#a8814e", K_WICKER, flip=fl)
            for i in range(3):
                m.box((1.12, 0.018, 0.07), ASH, (0, 0.30, -0.14 + i * 0.075), seed=i, wob=0.004)
            for i, x in enumerate((-0.42, -0.24, -0.05, 0.14, 0.32, 0.47)):
                pot(m, x, -0.07, 0.62 + 0.12 * (i % 3), (CLAY, CLAY2, "#c98b5a")[i % 3], seed=i, y=0.31, pattern=i % 4)
            sack(m, -0.44, 0.02, 1.0, 1)
            sack(m, -0.24, 0.05, 0.9, 2, 1.0)
            sack(m, -0.36, 0.17, 0.8, 3, 2.0, "#b99768")
            basket(m, 0.06, 0.04, 0.10, 0.11, "bread", seed=3)
            basket(m, 0.32, 0.06, 0.11, 0.12, "fruit", seed=4)
            basket(m, 0.52, 0.12, 0.08, 0.09, "grain", seed=5)
        if lod == 0:
            for i in range(9):  # strings of onions, herbs and gourds under the eave
                x = -0.5 + i * 0.125
                m.tube([(x, 0.70, 0.235), (x, 0.60, 0.24)], 0.0035, ROPE, 3, caps=None)
                if i % 3 == 0:
                    m.lathe([(0, -0.055), (0.026, -0.04), (0.03, -0.015), (0.012, 0.012), (0.008, 0.03)], "#d9923e", 9, warp=lambda P, x=x: P + [x, 0.57, 0.24])
                elif i % 3 == 1:
                    plants(m, x, 0.24, -0.06, 7, i, 0.61, "#7f9a52")
                else:
                    for k in range(4):
                        V, F = icosphere(1)
                        with m.at((x + (k % 2) * 0.014 - 0.007, 0.60 - k * 0.022, 0.242), s=0.017):
                            m.add(V, F, V[:, :2] * 0, "#c4583a")
    drum(m, 0.62, 0.92, 1.0)
    drum(m, 0.80, 0.80, 0.8)
    for s in (-1, 1):
        pennant(m, s * 0.98, 0, 0.62, 1.42, 0.34, 0.2, r=0.017)
        if lod < 2:
            lantern(m, (s * 0.98, 0.92, 0.66), 1.6, 0.03)
    m.meta = dict(smoke=None, fire=[0, 0.14, 0], fireSize=1.45, r=1.2, h=1.45)
    return m


def granary(m, x, z, r, h, seed, tilt=0.0, pattern=0, col="#c9834f"):
    """A great clay jar of grain on stone feet, painted, with a thatched hat. `tilt` sets the hat askew."""
    fl, n = 0.15, seg(m, 30, 14, 8)
    with m.at((x, 0, z), ry=seed):
        for i in range(seg(m, 6, 5, 0)):
            b = i / seg(m, 6, 5, 1) * TAU
            m.rock((math.sin(b) * r * 0.62, 0.05, math.cos(b) * r * 0.62), (0.075, 0.085, 0.07), seed * 9 + i, GREYS[i % 5], ry=b, sub=1)
        for i in range(seg(m, 5, 3, 1)):  # sleepers
            q = (i / seg(m, 4, 2, 1) * 2 - 1) * r * 0.62
            m.tube([(q, fl - 0.02, -r * 0.92), (q, fl - 0.02, r * 0.92)], 0.026, OAK, seg(m, 7, 4, 3), caps="rings", seed=seed + i)
        prof = [(0.55, 0.0), (0.78, 0.05), (0.96, 0.22), (1.0, 0.42), (0.93, 0.62), (0.76, 0.80), (0.62, 0.90), (0.60, 1.0)]
        rows = A([(q * r, fl + y * h) for q, y in prof])
        t = np.linspace(0, 1, seg(m, 24, 9, 5))
        at = np.stack([np.interp(t, np.linspace(0, 1, len(rows)), rows[:, k]) for k in (0, 1)], 1)
        if m.lod == 0:
            at[:, 0] += 0.004 * np.sin(t * 95)  # the coils it was built from
        m.lathe(at, lambda P: rgb(col) * (0.86 + 0.18 * np.clip((P[..., 1:2] - fl) / h, 0, 1) + 0.09 * vnoise(P, 4, seed)[..., None]), n, K_DAUB, uvrep=4, lump=0.012, seed=seed, crease=70)
        # painted bands round the belly and the neck
        b = np.linspace(0, TAU, n + 1)
        for y0, y1, row, k in ((0.34, 0.56, pattern, 1), (0.66, 0.735, (pattern + 1) % 4, 0)) if m.lod < 2 else ():
            y = np.linspace(y0, y1, seg(m, 5, 3, 2))
            q = np.interp(y, [p[1] for p in prof], [p[0] for p in prof]) * r + 0.010
            P = np.stack(np.broadcast_arrays(np.sin(b) * q[:, None], fl + y[:, None] * h, np.cos(b) * q[:, None]), -1)
            v0 = 1 - (row + 1) / 4
            m.grid(P, np.stack(np.broadcast_arrays(b / TAU * round(TAU * r / ((y1 - y0) * h * 3.4)), (v0 + 0.008 + 0.234 * np.linspace(0, 1, len(y)))[:, None]), -1), "#e3b382", K_PATTERN, k, 70)
        if m.lod == 2:
            m.lathe([(r * 1.0, fl + 0.36 * h), (r * 0.99, fl + 0.52 * h)], WHITE, n, K_DAUB, 1)
        # the hatch the grain comes out of, and pegs to climb by
        with m.at((0, fl + 0.13 * h, r * 0.885), rx=0.22):
            if m.lod < 2:
                m.box((0.13, 0.13, 0.03), OAK, (0, 0.03, 0.01), seed=seed, bevel=0.25)
                m.box((0.095, 0.095, 0.03), PALE, (0, 0.03, 0.022), seed=seed + 1, bevel=0.2)
                m.tube([(-0.09, 0.03, 0.045), (0.09, 0.034, 0.045)], 0.011, BARK, 6, caps="rings")
        for i in range(5 if m.lod == 0 else 0):
            y = 0.24 + i * 0.15
            q = float(np.interp(y, [p[1] for p in prof], [p[0] for p in prof])) * r
            c = A([math.sin(0.72) * q, fl + y * h, math.cos(0.72) * q])
            m.tube([c * [0.94, 1, 0.94], c * [1.0, 1, 1.0] + A([math.sin(0.72), 0.15, math.cos(0.72)]) * 0.065], 0.012, BARK, 6, caps="rings", seed=i)
        # its hat, sitting on the rim, or pushed askew by someone in a hurry
        with m.at((0, fl + h * (0.955 if not tilt else 0.93), 0), rz=tilt):
            roof(m, 0, r * 1.02, 0, r * 1.30, seg(m, 4, 4, 3), seed + 2, k=0.35, dye=(1,), th=0.045, soffit=r * 0.55, bundle=0.07)
            m.lathe([(0.06, r * 1.20), (0.045, r * 1.30), (0.030, r * 1.38), (0.045, r * 1.48), (0.02, r * 1.54), (0, r * 1.55)], HONEY, seg(m, 12, 7, 4), K_STRAW, lump=0.008, seed=seed)
            if m.lod < 2:
                m.lathe([(0.036, r * 1.33), (0.033, r * 1.38), (0.036, r * 1.43)], WHITE, seg(m, 12, 7, 4), K_CLOTH, 1)


def farm(lod):
    """Three painted clay jars of grain as tall as a house, a hay rick, a handcart and a scarecrow."""
    m = Model(lod)
    granary(m, -0.46, -0.44, 0.34, 0.86, 3, pattern=3)
    granary(m, 0.17, -0.60, 0.27, 0.64, 5, pattern=0, col="#d39662", tilt=0.16)
    granary(m, -0.02, -0.02, 0.22, 0.50, 8, pattern=1, col="#bd7443")
    ladder(m, (-0.36, 0, 0.12), (-0.40, 0.86, -0.17), 0.15, 7)
    # the rick: hay heaped round a pole
    with m.at((0.68, 0, -0.52)):
        def surf(u, t, off):
            r = 0.32 * np.sqrt(np.clip(1 - np.clip(t, 0, 1) ** 1.7, 0.0004, 1)) + off
            return np.stack([np.sin(A(u) * TAU) * r, 0.62 * A(t) + off * 0.3, np.cos(A(u) * TAU) * r], -1)
        m.courses(surf, lambda t: TAU * 0.32 * math.sqrt(max(0.02, 1 - t**1.7)), 0.72, 4, 9, ("#ead07c", "#cfae58"), th=0.035, bundle=0.07, shag=1.7)
        m.tube([(0, 0.55, 0), (0.01, 0.78, 0)], 0.014, BARK, seg(m, 6, 4, 3), caps="round")
    if lod < 2:
        # a handcart heaped with sheaves
        with m.at((0.60, 0, 0.42), ry=0.65):
            for s in (-1, 1):
                ring = [(s * 0.215, 0.135 + math.sin(b) * 0.128, math.cos(b) * 0.128) for b in np.linspace(0, TAU, seg(m, 21, 11, 7))]
                m.tube(ring, 0.017, OAK, seg(m, 7, 4, 3), caps=None)
                for k in range(3):
                    c, d = math.cos(k * 1.047) * 0.125, math.sin(k * 1.047) * 0.125
                    m.tube([(s * 0.215, 0.135 - d, -c), (s * 0.215, 0.135 + d, c)], 0.009, ASH, 5, caps=None)
                m.tube([(s * 0.13, 0.205, -0.24), (s * 0.12, 0.19, 0.25), (s * 0.10, 0.12, 0.52)], 0.014, ASH, seg(m, 7, 4, 3), caps="round")
                m.box((0.016, 0.12, 0.44), "#94693f", (s * 0.165, 0.275, 0), (0, 0, -s * 0.18), seed=4 + s)
            m.tube([(-0.25, 0.135, 0), (0.25, 0.135, 0)], 0.015, BARK, 6, caps="rings")
            m.box((0.32, 0.018, 0.50), ASH, (0, 0.215, 0), seed=2)
            for z, h in ((-0.232, 0.17), (0.232, 0.115)):  # head and tail boards
                for i in range(2):
                    m.box((0.335 + i * 0.03, h / 2 - 0.004, 0.015), "#94693f" if i else "#a5784a", (0, 0.228 + h * (0.25 + i * 0.5), z * (1 + i * 0.02)), (0.10 if z > 0 else -0.10, 0, 0.012 * (i - 0.5)), seed=11 + i, bevel=0.2)
            for i in range(7 if lod == 0 else 4):
                q, up = i % 3 - 1, i // 3
                sheaf(m, (q * 0.10 + up * 0.03, 0.262 + up * 0.082, -0.165 - up * 0.05), (q * 0.105 - up * 0.02, 0.272 + up * 0.082, 0.165 + up * 0.055), 0.054, i, ("#ead07c", "#dfc06a", "#f0da92")[i % 3])
        # the scarecrow, in somebody's old clothes
        with m.at((-0.74, 0, 0.62), ry=0.35):
            m.tube([(0, -0.03, 0), (0.01, 0.62, 0)], 0.017, BARK, 6, caps="round", seed=2)
            m.tube([(-0.27, 0.45, 0.012), (0.27, 0.47, 0.012)], 0.014, BARK, 6, caps="round", seed=3)
            m.lathe([(0.13, 0.20), (0.105, 0.33), (0.085, 0.46), (0.03, 0.51)], WHITE, seg(m, 12, 7, 5), K_CLOTH, 1, lump=0.02, seed=4)
            for s in (-1, 1):
                m.tube([(s * 0.05, 0.465, 0.01), (s * 0.20, 0.468, 0.012)], [0.045, 0.036], WHITE, seg(m, 9, 5, 4), K_CLOTH, 1, caps=None, lump=0.15, seed=5)
                m.tube([(s * 0.19, 0.468, 0.012), (s * 0.265, 0.455, 0.012)], [0.026, 0.045], "#e3c66e", seg(m, 9, 5, 4), K_STRAW, caps="flat")
            V, F = icosphere(2 if lod == 0 else 1)
            with m.at((0.01, 0.575, 0.0), s=1):
                m.add(V * A([0.062, 0.068, 0.06]), F, V[:, :2] * 0.3, "#d9bd84", K_CLOTH)
                for s in (-1, 1):
                    m.add(V * 0.009 + A([s * 0.022, 0.012, 0.056]), F, V[:, :2] * 0, INKY)
            m.lathe([(0.125, 0.60), (0.12, 0.612), (0.052, 0.62), (0.04, 0.68), (0.0, 0.70)], "#d9b75f", seg(m, 14, 8, 5), K_STRAW, lump=0.012, seed=2)
        rail(m, [(-0.98, 0.94), (-0.34, 1.0)], 0.24, 3)
        rail(m, [(0.30, 1.0), (0.98, 0.92)], 0.24, 5)
        rail(m, [(-1.0, -0.2), (-1.0, -0.95), (-0.35, -1.0)], 0.24, 7)
        basket(m, 0.10, 0.50, 0.10, 0.10, "grain", seed=2)
        sack(m, -0.16, 0.42, 0.95, 3)
        sack(m, -0.30, 0.36, 0.85, 4, 1.2)
        # a rake against a jar
        m.tube([(-0.92, 0.0, -0.20), (-0.80, 0.66, -0.36)], 0.011, ASH, 6, caps="round")
        m.tube([(-0.87, 0.64, -0.38), (-0.74, 0.69, -0.35)], 0.011, OAK, 6, caps="round")
    m.meta = dict(smoke=None, fire=None, r=1.05, h=1.45)
    return m


def lumber(lod):
    """A sawing shed with a trunk on the horses, planks and logs stacked, and an axe left in the block."""
    m = Model(lod)
    with m.at((0, 0, -0.42)):
        shed(m, 0.98, 1.10, (0.60, 0.70), (-0.60, 0.70), 0.38, seed=31, n=4, dye=(0,))
        # sawn planks inside
        if lod < 2:
            for j in range(4 if lod == 0 else 2):
                for i in range(3):
                    m.box((0.92 + 0.05 * ((i + j) % 2), 0.032 if lod == 0 else 0.066, 0.10), PALE if (i + j) % 2 else "#c89d66", (-0.38 + 0.02 * ((i * 3 + j) % 3), 0.05 + j * (0.044 if lod == 0 else 0.09), -0.30 + i * 0.115), seed=i + j * 3, wob=0.004)
    # a great trunk on sawhorses, half sawn, with the saw still in it
    for x in (-0.30, 0.42):
        for s in (-1, 1):
            m.tube([(x + 0.02 * s, -0.02, 0.42 - s * 0.16), (x - 0.02 * s, 0.38, 0.42 + s * 0.09)], 0.024, ASH, seg(m, 7, 4, 3), caps="rings", seed=int(x * 9) + s + 5)
    m.tube([(-0.62, 0.385, 0.42), (0.05, 0.38, 0.42), (0.78, 0.375, 0.42)], [0.120, 0.112, 0.104], BARK, seg(m, 14, 8, 5), caps="rings", lump=0.16, seed=9)
    if lod < 2:
        m.box((0.012, 0.10, 0.56), "#aeb6bb", (0.16, 0.44, 0.42), kind=K_PLAIN, bevel=0.04)
        for s in (-1, 1):
            m.tube([(0.16, 0.40, 0.42 + s * 0.29), (0.16, 0.54, 0.42 + s * 0.29)], 0.014, OAK, 6, caps="round")
        m.lathe([(0.15, 0.0), (0.09, 0.03), (0, 0.055)], "#e0bd84", seg(m, 12, 8, 5), K_DAUB, lump=0.015, seed=3, warp=lambda P: P + [0.16, 0, 0.44])
        # the block and axe
        m.tube([(-0.74, -0.02, 0.80), (-0.74, 0.19, 0.80)], 0.115, BARK, seg(m, 13, 8, 5), caps="rings", lump=0.1, seed=4)
        with m.at((-0.70, 0.20, 0.80), rz=-0.62):
            m.tube([(0, 0.0, 0), (0.012, 0.14, 0), (0, 0.30, 0)], 0.0125, ASH, 7, caps="round")
            m.box((0.10, 0.055, 0.018), "#a9b1b6", (-0.03, 0.02, 0), kind=K_PLAIN, bevel=0.3)
        for i, (x, z, r) in enumerate(((-0.52, 0.93, 0.4), (-0.95, 0.92, 1.9), (-0.60, 0.68, 2.6))):  # split wood lying about
            m.tube([(x, 0.03, z), (x + math.sin(r) * 0.17, 0.034, z + math.cos(r) * 0.17)], 0.032, PALE if i % 2 else BARK, seg(m, 6, 5, 3), caps="rings", seed=i)
    logs(m, 0.72, 0.86, 4, 0.52, 0.06, ry=1.57, seed=6)
    pennant(m, 0.98, 0, 0.10, 1.30, 0.28, 0.17, r=0.015)
    m.meta = dict(smoke=None, fire=None, r=1.08, h=1.3)
    return m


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


def boat_house(m):
    """A cabin of driftwood planks with an old boat upturned for its roof, prows curling up fore and aft."""
    w, d, h = 0.42, 0.27, 0.40
    rnd = np.random.default_rng(81)
    if m.lod == 2:
        ringed(m, plan(m, w, d, 0.03), 0.03, [(0, 0), (0, h + 0.12)], ASH, K_WOOD)
    else:
        for (x0, z0), (x1, z1) in (((-w, d), (w, d)), ((w, d), (w, -d)), ((w, -d), (-w, -d)), ((-w, -d), (-w, d))):
            L = math.dist((x0, z0), (x1, z1))
            n = round(L / (0.078 if m.lod == 0 else 0.2))
            for i in range(n):
                f = (i + 0.5) / n
                x, z = x0 + (x1 - x0) * f, z0 + (z1 - z0) * f
                if z0 == z1 == d and abs(x) < 0.125:
                    continue
                q = h + 0.10
                m.box((L / n * 0.95, q, 0.022), ("#a08a6c", ASH, "#8d7a62", "#b59a74", "#94693f")[rnd.integers(5)], (x, q / 2 - 0.02, z + rnd.uniform(-0.003, 0.003)), (0, math.atan2(-(z1 - z0), x1 - x0), 0), seed=i, wob=0.005, bevel=0.2)
            for y in (0.09, h * 0.86):
                if y < 0.2 and z0 == z1 == d:
                    continue
                k = A([0, 0, 0.02 if z0 == z1 == d else -0.02 if z0 == z1 else 0]) + A([0.02 if x0 == x1 == w else -0.02 if x0 == x1 else 0, 0, 0])
                m.tube([A([x0, y, z0]) + k, A([x1, y, z1]) + k], 0.015, BARK, seg(m, 6, 4, 3), caps="rings", seed=3)
        for x in (-w, w):
            for z in (-d, d):
                m.tube([(x, -0.02, z), (x, h + 0.06, z)], 0.032, OAK, seg(m, 8, 5, 3), caps=None, lump=0.14, seed=int(x * 9 + z * 5) + 4)
    with m.at((0, 0, d + 0.008)):
        door(m, 0.23, 0.40, seed=83, sun=0, step=False)
    with m.at((w + 0.012, 0.24, 0), ry=math.pi / 2):
        window(m, 0.13, 0.13, 4)
    # the hull: strakes lapped like slates from the gunwale up to the keel
    L, W, H, n = 0.80, 0.43, 0.46, seg(m, 6, 4, 2)
    nu = seg(m, 26, 13, 6)
    t = np.linspace(-1, 1, nu + 1)

    def hull(t, q, off=0.0):
        """q 0 at the gunwale to 1 at the keel."""
        wide = np.clip(1 - np.abs(t) ** 2.3, 0.0, 1) ** 0.8
        b = q * math.pi / 2
        rise = 0.26 * np.abs(t) ** 3.2
        gun = h + 0.015 + 0.30 * np.abs(t) ** 3.0
        y = gun + (H + rise * 0.55 - (gun - h) * 0.55) * np.sin(b) ** 0.92 + off * np.sin(b)
        return np.stack(np.broadcast_arrays(t * (L + 0.05 * q), y, (W * wide + 0.012) * np.cos(b) ** 0.85 + off * np.cos(b)), -1)
    for s in (-1, 1):
        for i in range(n):
            q0, q1 = i / n, min(1.0, (i + 1.12) / n)
            P = A([hull(t, q0 + 0.02 / n, 0.004), hull(t, q0, 0.021), hull(t, (q0 + q1) / 2, 0.016), hull(t, q1, 0.004)]) * [1, 1, s]
            if s < 0:
                P = P[:, ::-1]
            dyed = i == 1 if n > 2 else i == 0
            col = WHITE if dyed else ("#7a4c2c", "#6d4327", "#835533", "#74492b", "#7e5030", "#6a4026")[i]
            shade = A([0.5, 0.85, 1.05, 0.95])[:, None, None]
            C = np.broadcast_to(rgb(col), P.shape) * shade * (1 + 0.10 * vnoise(P.reshape(-1, 3) * [1.5, 6, 6], 2, i).reshape(P.shape[:2]))[..., None]
            m.grid(P, np.stack(np.broadcast_arrays(A([[0], [0.03], [0.12], [0.22]]) + i * 0.27, (t if s > 0 else t[::-1]) * L * 2), -1), np.clip(C, 0, 1), K_WOOD, 1 if dyed else 0, 60)
        P = A([hull(t, q, -0.012) for q in np.linspace(0, 1, seg(m, 7, 4, 2))]) * [1, 1, s]
        m.grid(P[:, ::-1] if s < 0 else P, np.stack(np.broadcast_arrays(np.linspace(0, 1, len(P))[:, None], t * L * 2), -1), "#5b3a22", K_WOOD, flip=True)
        m.tube(hull(t, 0.0, 0.014) * [1, 1, s], 0.020, ASH, seg(m, 7, 4, 3), caps="round", seed=s)
    K = hull(t, 1.0, 0.020)
    m.tube(K, 0.026, OAK, seg(m, 8, 5, 3), caps=None, lump=0.08, seed=4)
    for e in (-1, 1):  # curled prows
        p = K[0 if e < 0 else -1]
        c = [p + A([e * x, y, 0]) for x, y in ((0, -0.30), (0.02, -0.08), (0.045, 0.05), (0.085, 0.13), (0.14, 0.155), (0.175, 0.12), (0.16, 0.085))]
        m.tube(c[:seg(m, 7, 7, 4)], [0.030, 0.034, 0.034, 0.030, 0.025, 0.020, 0.013][:seg(m, 7, 7, 4)], OAK, seg(m, 9, 6, 3), caps="round", seed=6 + e)
        if m.lod < 2:
            m.tube([c[1] * 0.6 + c[2] * 0.4, c[2] * 0.6 + c[3] * 0.4], 0.0375, WHITE, seg(m, 9, 6, 3), K_WOOD, 1, caps="flat")
    # props under the overhanging ends, an oar and a net thrown over the hull, and a flag at the prow
    for e in (-1, 1):
        for s in (-1, 1) if m.lod < 2 else ():
            m.tube([(e * 0.56, -0.02, s * 0.20), (e * 0.60, h + 0.10, s * 0.17)], 0.022, BARK, seg(m, 7, 4, 3), caps=None, seed=e + s * 2)
    pennant(m, -0.30, h + H - 0.02, 0, 0.46, 0.26, 0.15)
    if m.lod == 0:
        for i in range(11):
            m.tube([hull(A([0.10 + i * 0.050 + 0.02 * math.sin(q * 5 + i)]), A([q]), 0.027)[0] for q in np.linspace(0.02, 0.98, 9)], 0.0034, ROPE, 3, caps=None)
        for j in range(12):
            m.tube([hull(A([x]), A([0.02 + j * 0.087 + 0.012 * math.sin(x * 40)]), 0.029)[0] for x in np.linspace(0.09, 0.62, 9)], 0.0034, ROPE, 3, caps=None)
        for i in range(5):
            V, F = icosphere(1)
            with m.at(tuple(hull(A([0.11 + i * 0.12]), A([0.0]), 0.03)[0]), s=0.021):
                m.add(V, F, V[:, :2] * 0, WHITE if i % 2 else CREAM, K_WOOD, i % 2)


def fish(lod):
    """The fishers' cabin, roofed with a boat, on a deck of stilts, with racks of drying fish, nets and a dugout canoe."""
    m = Model(lod)
    y = 0.24
    nx = seg(m, 11, 6, 2)
    with m.at((-0.12, 0, -0.30)):
        for x in (-0.62, 0.0, 0.62):
            for z in (-0.52, 0.50):
                m.tube([(x * 1.03, -0.06, z * 1.03), (x, y, z)], [0.044, 0.038], BARK, seg(m, 8, 5, 3), caps=None, lump=0.16, seed=int(x * 7 + z * 3) + 9)
        for z in (-0.5, 0.0, 0.5):
            m.tube([(-0.72, y - 0.012, z), (0.72, y - 0.012, z)], 0.024, OAK, seg(m, 7, 4, 3), caps="rings", seed=2)
        for i in range(nx):
            w = 1.46 / nx
            m.box((w * 0.93, 0.03, 1.16 + 0.05 * ((i * 7) % 3 - 1)), ASH if i % 3 else "#94693f", (-0.73 + (i + 0.5) * w, y + 0.026, 0.0), seed=i, wob=0.006)
        with m.at((-0.10, y + 0.035, -0.12)):
            boat_house(m)
        ladder(m, (-0.18, 0.0, 0.76), (-0.18, y + 0.05, 0.60), 0.18, 3)
        if lod < 2:
            basket(m, 0.44, 0.38, 0.095, 0.10, "fish", y=y + 0.04, seed=2)
            basket(m, 0.60, 0.24, 0.085, 0.09, "fish", y=y + 0.04, seed=5)
            pot(m, 0.60, 0.05, 0.9, CLAY2, 3, y=y + 0.04, pattern=3)
            for x, z in ((0.72, 0.53), (-0.72, 0.53), (0.72, -0.55)):  # mooring posts
                m.tube([(x, -0.05, z), (x, y + 0.24, z)], [0.034, 0.028], BARK, seg(m, 8, 5, 3), caps="round", lump=0.15, seed=4)
                m.tube([(x, y + 0.13, z), (x, y + 0.17, z)], 0.040, ROPE, seg(m, 8, 5, 3), caps=None)
    # drying racks
    with m.at((0.60, 0, 0.72), ry=1.42):
        for z in (-0.34, 0.34):
            for s in (-1, 1):
                m.tube([(s * 0.15, -0.03, z), (-s * 0.035, 0.66, z)], [0.020, 0.015], BARK, seg(m, 6, 4, 3), caps="round", seed=s + 3)
        for yy, x in ((0.575, 0.0), (0.36, 0.085), (0.36, -0.085)):
            m.tube([(x, yy, -0.44), (x, yy - 0.012, 0), (x, yy, 0.44)], 0.012, ASH, seg(m, 6, 4, 3), caps="round", seed=4)
            for i in range(seg(m, 7, 4, 0)):
                fishes(m, x, yy - 0.030, -0.29 + i * 0.58 / seg(m, 6, 3, 1), 0.165, i + round(x * 40), 1.57)
    canoe(m, (-0.42, 0.0, 0.76), 0.22)
    if lod == 0:
        # a net drying between two poles, with cork floats
        a, b = A([-0.98, 0.56, -0.20]), A([-0.98, 0.56, 0.52])
        for p in (a, b):
            m.tube([(p[0], -0.03, p[2]), (p[0], 0.60, p[2])], 0.016, BARK, 6, caps="round")
        n = 9
        G = [[a + (b - a) * i / n + A([0.03 * math.sin(i * 0.9 + j), -0.05 * 4 * i / n * (1 - i / n) - j * 0.062, 0]) for i in range(n + 1)] for j in range(7)]
        for j in range(7):
            m.tube(G[j], 0.0036 if j else 0.006, ROPE, 3, caps=None)
        for i in range(n + 1):
            m.tube([G[j][i] for j in range(7)], 0.0036, ROPE, 3, caps=None)
        for i in range(0, n + 1, 2):
            V, F = icosphere(1)
            with m.at(tuple(G[0][i]), s=0.020):
                m.add(V, F, V[:, :2] * 0, WHITE if i % 4 else CREAM, K_WOOD, 1 if i % 4 else 0)
    m.meta = dict(smoke=[-0.34, 1.3, -0.4], fire=None, r=1.05, h=1.5)
    return m


def shrine(lod):
    """A half circle of standing stones climbing to a great stone gate, with a crystal floating over the altar."""
    m = Model(lod)
    pale = ("#bcb9ab", "#aaa79a", "#c8c4b4", "#a19f94", "#b4b19f")
    flagstones(m, [(9, 0.50, 0.10), (14, 0.74, 0.115), (18, 0.99, 0.105)], 11, col=pale)
    # the gate at the back: two tall stones and a lintel
    for s in (-1, 1):
        with m.at((s * 0.36, 0, -0.80), rz=s * 0.035):
            monolith(m, 1.16, 0.165, 0.125, 520 + s)
            spiral(m, 0.80, 0.075, 0.118, 2.1, s)
            spiral(m, 0.46, 0.055, 0.128, 1.6, -s)
            spiral(m, 0.74, 0.075, -0.118, 2.1, s)
    with m.at((-0.63, 1.225, -0.80), rz=-math.pi / 2, ry=0):
        monolith(m, 1.24, 0.105, 0.15, 531, foot=False)
    with m.at((0, 1.225, -0.632)):
        shield(m, 0.125)
    for i, (a, h) in enumerate(((0.92, 0.42), (1.45, 0.60), (2.00, 0.78))):
        for s in (-1, 1):
            hh = h * (1.05 if (i + (s > 0)) % 2 else 0.97)
            with m.at((math.sin(a) * 0.94 * s, 0, math.cos(a) * 0.94), ry=a * s, rx=0.04 * (-1) ** i, rz=0.03 * s):
                monolith(m, hh, 0.14 + 0.01 * i, 0.10, 540 + i * 2 + (s > 0))
                spiral(m, hh * 0.66, 0.05 + 0.007 * i, -0.094, 1.9, s)
                spiral(m, hh * 0.64, 0.05 + 0.007 * i, 0.094, 1.9, -s)
    # three cut steps, and a carved pillar with a cup for the light
    n = seg(m, 10, 10, 6)
    for r, y0, y1 in ((0.40, -0.02, 0.075), (0.30, 0.07, 0.150), (0.205, 0.145, 0.225)):
        m.lathe([(r * 1.02, y0), (r * 1.02, y1 - 0.018), (r * 0.985, y1), (r * 0.6, y1 + 0.001), (0, y1 + 0.001)], pale[2] if r != 0.30 else pale[0], n, K_STONE, crease=28, uvrep=4)
    m.lathe([(0.115, 0.21), (0.125, 0.24), (0.092, 0.29), (0.080, 0.46), (0.098, 0.60), (0.155, 0.66), (0.168, 0.71), (0.155, 0.725), (0.11, 0.700), (0, 0.68)], "#cfcaba", seg(m, 18, 10, 6), K_STONE, crease=40, lump=0.006, seed=2)
    if lod < 2:
        for y, r in ((0.335, 0.0895), (0.385, 0.0855), (0.54, 0.0920)):
            m.tube([(0, y - 0.011, 0), (0, y + 0.011, 0)], r, WHITE, seg(m, 18, 10, 6), K_RUNE, 1, caps="flat")
        # candles and small offerings on the steps
        for i in range(10 if lod == 0 else 5):
            a = i * 2.4 + 0.3
            r, y, h = (0.35, 0.075, 0.055) if i % 2 else (0.25, 0.15, 0.042)
            x, z = math.sin(a) * r, math.cos(a) * r
            m.tube([(x, y - 0.01, z), (x, y + h, z)], 0.0145, "#f1e6c8", seg(m, 7, 5, 3), K_PLAIN, caps="round", seed=i)
            m.lathe([(0.001, y + h + 0.006), (0.0115, y + h + 0.02), (0.0065, y + h + 0.038), (0, y + h + 0.056)], "#ffb648", 6, K_GLOW, uvrep=1, warp=lambda P, x=x, z=z: P + [x, 0, z])
        basket(m, 0.30, 0.56, 0.085, 0.075, "fruit", seed=3)
        pot(m, -0.32, 0.55, 0.7, "#c98b5a", 2, pattern=1)
        for i, (x, z, c) in enumerate(((-0.80, 0.72, "#f3eef7"), (0.80, 0.70, "#e98f6a"), (-0.62, -0.60, "#e98f6a"), (0.64, -0.60, "#f3eef7"))):
            plants(m, x, z, 0.08, 10, 5 + i, bloom=c)
    for s in (-1, 1):
        pennant(m, s * 0.86, 0, -0.86, 1.55, 0.32, 0.19, r=0.017)
    m.meta = dict(smoke=None, fire=None, crystal=[0, 1.02, 0], crystalSize=1.5, r=1.1, h=1.5)
    return m


def monolith(m, h, w, d, seed, foot=True):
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
    moss = np.clip(1.1 - f * 3.2 + 0.5 * vnoise(q, 6, seed + 4).reshape(P.shape[:2]), 0, 1)[..., None] * (0.55 if foot else 0)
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


def pen(lod):
    """The pet's own yard: a stout fence, a gate with its paw print, a deep bed of straw, a trough and a ball."""
    m = Model(lod)
    R = 1.02
    gap = 0.36
    k = 13
    ang = np.linspace(gap, TAU - gap, k)
    rail(m, [(math.sin(a) * R, math.cos(a) * R) for a in ang], 0.42, 5, gap=0.6)
    # the gate: two carved posts and a beam with the paw
    gx, gz = math.sin(gap) * R, math.cos(gap) * R
    for s in (-1, 1):
        post(m, s * gx, gz, 1.02, 90 + s, r=0.055, bands=(0.34, 0.42, 0.86))
    m.tube([(-gx - 0.16, 1.00, gz), (-gx * 0.5, 0.955, gz), (gx * 0.5, 0.955, gz), (gx + 0.16, 1.00, gz)], [0.034, 0.048, 0.048, 0.034], ASH, seg(m, 9, 5, 3), caps="rings", lump=0.1, seed=3)
    if lod < 2:
        with m.at((0, 0.80, gz + 0.02)):
            m.box((0.30, 0.25, 0.03), PALE, seed=3, wob=0.006, bevel=0.25)
            V, F = icosphere(2 if lod == 0 else 1)
            for x, y, a, b in ((0, -0.03, 0.055, 0.045), (-0.07, 0.025, 0.021, 0.028), (-0.026, 0.062, 0.021, 0.029), (0.026, 0.062, 0.021, 0.029), (0.07, 0.025, 0.021, 0.028)):
                m.add(V * A([a, b, 0.010]) + A([x, y, 0.016]), F, V[:, :2] * 0.1, WHITE, K_WOOD, 1)
            for s in (-1, 1):
                m.tube([(s * 0.11, 0.12, 0), (s * 0.115, 0.17, -0.01)], 0.006, ROPE, 4, caps=None)
        for s in (-1, 1):
            lantern(m, (s * (gx + 0.11), 0.95, gz + 0.02), 1.5, 0.04)
    # its shelter
    with m.at((0, 0, -0.52)):
        shed(m, 0.82, 1.24, (0.60, 0.84), (-0.52, 0.76), 0.37, seed=41, n=4, dye=(0,), bays=1, r=0.05)
        u = np.linspace(-0.58, 0.58, 9)
        for fl in (False, True):
            m.grid(A([np.stack([u, u * 0 + yy, u * 0 - 0.36], -1) for yy in (0.0, 0.58)]), A([np.stack([u * 2.2, u * 0 + v], -1) for v in (0, 1.1)]), "#a8814e", K_WICKER, flip=fl)
    # the bed, trodden into a nest

    def bed(P):  # the grain winds round like a nest
        d = np.hypot(P[..., 0], P[..., 2])
        b = np.arctan2(P[..., 0], P[..., 2]) + 2.2 * (1 - d / 0.55)
        return np.stack([np.sin(b) * d, P[..., 1] + 0.012 * np.sin(b * 5 + d * 30) * (d > 0.1), np.cos(b) * d - 0.38], -1)
    m.lathe([(0.54, 0.0), (0.55, 0.05), (0.47, 0.13), (0.36, 0.10), (0.20, 0.06), (0, 0.05)], "#e6cb78", seg(m, 34, 16, 9), K_STRAW, uvrep=8, lump=0.05, seed=4, crease=70, warp=bed)
    if lod == 0:
        R0 = np.random.default_rng(8)
        a, d, w = R0.random(420) * TAU, R0.uniform(0.10, 0.60, 420), 1.25 + R0.normal(0, 0.5, 420)
        L = R0.uniform(0.07, 0.16, 420)
        base = np.stack([np.sin(a) * d, np.where(d > 0.54, 0.015, np.interp(d, [0, 0.2, 0.36, 0.47, 0.54], [0.052, 0.062, 0.102, 0.132, 0.07])), np.cos(a) * d - 0.38], 1)
        tip = base + np.stack([np.sin(a + w) * L, R0.uniform(0.008, 0.045, 420), np.cos(a + w) * L], 1)
        side = np.stack([np.cos(a + w), a * 0, -np.sin(a + w)], 1) * 0.008
        V = np.stack([base - side, base + side, tip], 1).reshape(-1, 3)
        F = np.arange(1260).reshape(-1, 3)
        up = np.cross(V[1::3] - V[::3], V[2::3] - V[::3])[:, 1] < 0
        F[up] = F[up][:, ::-1]
        m.add(V, F, V[:, [0, 2]] * 2, "#ecd487", K_STRAW, crease=10)
    # a trough hollowed from a log, and a ball of rags
    with m.at((0.58, 0, 0.30), ry=0.75):
        n = seg(m, 10, 6, 4)
        a = np.linspace(-math.pi / 2, math.pi / 2, n + 1)
        for r, fl, col in ((0.115, True, BARK), (0.09, False, PALE)):
            P = A([np.stack([a * 0 + x, 0.15 - np.cos(a) * r, np.sin(a) * r], -1) for x in (-0.28, 0.28)]).transpose(1, 0, 2)
            m.grid(P, np.stack(np.broadcast_arrays(a[:, None] * 0.3, A([[-0.56, 0.56]])), -1), col, K_WOOD, flip=fl)
        for s in (-1, 1):
            m.tube([(s * 0.265, 0.13, 0), (s * 0.295, 0.13, 0)], 0.118, BARK, n * 2 if lod < 2 else 6, caps="rings", seed=s + 2)
            m.tube([(s * 0.2, -0.01, 0), (s * 0.2, 0.05, 0)], 0.055, OAK, 7, caps=None)
        m.grid(A([[(-0.27, 0.125, 0.082), (0.27, 0.125, 0.082)], [(-0.27, 0.125, -0.082), (0.27, 0.125, -0.082)]]), np.zeros((4, 2)), "#5d8fa0", K_PLAIN)
    V, F = icosphere(3 if lod == 0 else 2 if lod == 1 else 0)
    stripe = np.floor((np.arctan2(V[F].mean(1)[:, 0], V[F].mean(1)[:, 2]) / TAU + 0.5) * 6).astype(int) % 2
    with m.at((-0.56, 0.10, 0.34), rz=0.4, rx=0.3):
        for s in (0, 1):
            m.add(V * 0.105, F[stripe == s], V[:, :2] * 0.4, WHITE if s else CREAM, K_CLOTH, s, N=V)
    logs(m, -0.86, -0.72, 3, 0.3, 0.04, ry=0.8, seed=4)
    m.meta = dict(smoke=None, fire=None, r=1.1, h=1.2)
    return m


def big_top(m):
    """A round tent of dyed and cream stripes, scalloped at the eaves, with bunting run down from its peak."""
    R, h, H, k = 0.50, 0.42, 0.72, 12
    n = k * seg(m, 6, 2, 1)
    b = np.linspace(0, TAU, n + 1)
    ply = np.cos(b * k) * (0.5 if m.lod < 2 else 0)  # cloth bows out between its poles

    def sheet(rows, two, shade, flip=False, hem=None):
        P = A([np.stack([np.sin(b) * (r - 0.012 * two * ply * q), b * 0 + y + (hem if hem is not None and i == 0 else 0), np.cos(b) * (r - 0.012 * two * ply * q)], -1) for i, (r, y, q) in enumerate(rows)])
        for dyed in (0, 1):
            for j in range(k):
                if j % 2 != dyed:
                    continue
                c = slice(j * n // k, (j + 1) * n // k + 1)
                m.grid(P[:, c], np.stack(np.broadcast_arrays(b[c] / TAU * 7, np.arange(len(rows))[:, None] * 0.35), -1), np.broadcast_to(rgb("#f4f4f4" if dyed else "#f0e0bd"), P[:, c].shape) * A(shade)[:, None, None], K_CLOTH, dyed, 75, flip=flip)
    # walls, then the sweep up to the peak, then the scallops hanging over the join
    sheet([(R * 1.03, 0.0, 1), (R * 1.0, h * 0.5, 1), (R * 0.97, h, 1)], 1.4, (0.74, 0.95, 0.8))
    t = np.linspace(0, 1, seg(m, 11, 6, 3))
    top = [(0.03 + (R + 0.07) * (1 - q) ** 1.45, h + 0.01 + H * (0.62 * q + 0.38 * q**2.2), (1 - q)) for q in t]
    sheet(top, 2.2, np.linspace(1.0, 0.92, len(top)))
    if m.lod < 2:
        scal = -0.085 * np.abs(np.sin(b * k / 2)) ** 0.7
        rows = [(R + 0.080, h - 0.012, 1), (R + 0.074, h + 0.012, 1)]
        for fl in (False, True):
            sheet(rows, 2.2, (0.92, 1.0) if not fl else (0.5, 0.45), fl, scal)
        for i in range(k):  # poles, and a rope round the eave
            a = (i + 0.5) / k * TAU
            if i not in (0, k - 1):
                m.tube([(math.sin(a) * R * 1.05, -0.02, math.cos(a) * R * 1.05), (math.sin(a) * (R * 1.01 + 0.01), h, math.cos(a) * (R * 1.01 + 0.01))], 0.015, ASH, seg(m, 6, 4, 3), caps="round", seed=i)
        m.tube([(math.sin(q) * (R + 0.082), h + 0.012, math.cos(q) * (R + 0.082)) for q in np.linspace(0, TAU, seg(m, 49, 25, 9))], 0.011, ROPE, seg(m, 6, 4, 3), caps=None)
    # the way in, its flaps tied back
    with m.at((0, 0, R * 1.045)):
        opening(m, 0.24, 0.37, 0.012, 0.9)
        if m.lod < 2:
            f = np.linspace(0, 1, seg(m, 8, 4, 2))[:, None]
            for s in (-1, 1):
                u = np.linspace(0, 1, seg(m, 6, 3, 2))
                x = s * (0.012 * (1 - f) + 0.10 * np.sin(np.clip(1.25 - f, 0, 1) * math.pi / 2) + 0.055 * u + 0.012)
                P = np.stack(np.broadcast_arrays(x, 0.015 + f * 0.37, 0.022 + 0.018 * np.sin(u * 9 + f * 3)), -1)
                for fl in (False, True):
                    m.grid(P, np.stack(np.broadcast_arrays(u * 0.2, f * 0.7), -1), "#e9e9e9", K_CLOTH, 1, 80, flip=fl != (s < 0))
    y = h + 0.01 + H
    m.lathe([(0.045, y - 0.06), (0.05, y - 0.02), (0.03, y + 0.02), (0.045, y + 0.06), (0.036, y + 0.095), (0.0, y + 0.13)], "#e0a83a", seg(m, 12, 7, 4), K_WOOD)
    pennant(m, 0, y + 0.08, 0, 0.26, 0.24, 0.14)
    # bunting from the peak out to three poles
    for j, a in enumerate((0.95, 2.6, -1.25)) if m.lod < 2 else ():
        e = A([math.sin(a) * 0.92, 0.56, math.cos(a) * 0.92])
        m.tube([(e[0], -0.03, e[2]), (e[0], 0.59, e[2])], [0.018, 0.013], BARK, seg(m, 6, 4, 3), caps="round", seed=j)
        L = arc((0, y - 0.03, 0), e, 13, (0, -0.10, 0))
        m.tube(L, 0.0042, ROPE, 4, caps=None)
        for i in range(1, 12):
            d = L[i] - L[i - 1]
            d /= np.linalg.norm(d)
            q = L[i]
            if math.hypot(q[0], q[2]) < R + 0.1 and q[1] < h + H * 0.45:
                continue
            for fl in (1, -1):
                m.add(A([q - d * 0.032, q + d * 0.032, q - [0, 0.075, 0]]), [(0, 2, 1)[::fl]], A([(0, 0), (0.1, 0), (0.05, 0.15)]), (WHITE, CREAM, "#e0a83a")[i % 3], K_CLOTH, 1 if i % 3 == 0 else 0)


def nursery(lod):
    """Where the village's children play: a gay striped tent, a swing, a rocking ram, a see-saw and small clothes drying."""
    m = Model(lod)
    with m.at((-0.36, 0, -0.38), ry=0.40):
        big_top(m)
    if lod < 2:
        flagstones(m, ((1, 0.0, 0.10), (5, 0.17, 0.08)), 133, y=0.004)
    # the swing: two lashed A-frames, a branch across, a plank on ropes
    with m.at((0.50, 0, -0.42), ry=-0.62):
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
    with m.at((0.42, 0, 0.42), ry=0.55):
        for s in (-1, 1):
            m.tube([(s * 0.085, 0.085, -0.25), (s * 0.085, 0.022, -0.10), (s * 0.085, 0.022, 0.10), (s * 0.085, 0.085, 0.25)], 0.017, OAK, seg(m, 7, 5, 3), caps="round")
            for z in (-0.105, 0.105):
                m.tube([(s * 0.085, 0.035, z * 1.05), (s * 0.052, 0.21, z)], [0.017, 0.021], PALE, seg(m, 7, 5, 3), caps=None)
        m.tube([(0, 0.225, -0.175), (0, 0.250, -0.06), (0, 0.248, 0.07), (0, 0.262, 0.16)], [0.054, 0.080, 0.078, 0.058], PALE, seg(m, 13, 8, 5), caps="round")
        m.lathe([(0.0865, -0.07), (0.0905, -0.055), (0.0905, 0.055), (0.0865, 0.07)], WHITE, seg(m, 14, 8, 5), K_CLOTH, 1, warp=lambda P: np.stack([P[..., 0], P[..., 2] * 0.97 + 0.250, P[..., 1]], -1))
        head(m, "ram", (0, 0.255, 0.175), 0.18)
        m.tube([(-0.105, 0.36, 0.165), (0.105, 0.36, 0.165)], 0.010, OAK, 6, caps="round")
    # a see-saw over a log
    with m.at((-0.34, 0, 0.66), ry=-0.35):
        m.tube([(0, 0.07, -0.15), (0, 0.07, 0.15)], 0.078, BARK, seg(m, 12, 7, 4), caps="rings", lump=0.12, seed=4)
        m.box((0.92, 0.028, 0.115), ASH, (0, 0.166, 0), (0, 0, 0.17), seed=9, wob=0.005)
        for s in (-1, 1):
            m.tube([(s * 0.325 , 0.18 + s * 0.055, -0.05), (s * 0.325, 0.27 + s * 0.055, -0.05), (s * 0.325, 0.27 + s * 0.055, 0.05), (s * 0.325, 0.18 + s * 0.055, 0.05)], 0.009, OAK, 5, caps=None)
    if lod < 2:
        # little shirts on a line
        a, b = A([-0.98, 0.50, 0.02]), A([-0.86, 0.50, 0.74])
        for p in (a, b):
            m.tube([(p[0], -0.03, p[2]), (p[0] * 1.01, 0.53, p[2])], [0.017, 0.013], BARK, seg(m, 6, 4, 3), caps="round", seed=3)
        m.tube(arc(a, b, 7, (0, -0.03, 0)), 0.004, ROPE, 4, caps=None)
        d = (b - a) / np.linalg.norm(b - a)
        for i, (t, k) in enumerate(((0.22, 1), (0.50, 0), (0.77, 1))):
            c = a + (b - a) * t - [0, 0.03 * 4 * t * (1 - t) + 0.004, 0]
            q = A([(-0.055, 0), (-0.115, 0.045), (-0.092, 0.085), (-0.056, 0.055), (-0.064, 0.165), (0.064, 0.165), (0.056, 0.055), (0.092, 0.085), (0.115, 0.045), (0.055, 0)])
            P = c + d * q[:, :1] - A([0, 1, 0]) * q[:, 1:] + A([-d[2], 0, d[0]]) * (np.sin(q[:, 1:] * 22 + i) * 0.010)
            F = A([(0, 1, 2), (0, 2, 3), (0, 3, 6), (0, 6, 9), (9, 6, 7), (9, 7, 8), (3, 4, 5), (3, 5, 6)]).astype(int)
            for f in (F, F[:, ::-1]):
                m.add(P, f, q * 2, WHITE if k else CREAM, K_CLOTH, k)
        plants(m, 0.02, 0.02 - 0.12, 0.08, 7, 6, bloom="#e9d28a")
        plants(m, 0.86, -0.02, 0.10, 9, 8, bloom="#e88a7a")
        pot(m, -0.78, -0.86 + 1.02, 0.55, CLAY2, seed=5, pattern=2)
        drum(m, 0.02, 0.86, 0.62, seed=2)
        stool(m, -0.02, 0.40, h=0.085, r=0.055, seed=3)
        stool(m, 0.80, 0.30, h=0.10, r=0.06, seed=5)
        # a ball, and hoops against the wall
        V, F = icosphere(3 if lod == 0 else 1)
        stripe = np.floor((np.arctan2(V[F].mean(1)[:, 0], V[F].mean(1)[:, 2]) / TAU + 0.5) * 6).astype(int) % 2
        with m.at((0.12, 0.062, 0.62), rz=0.5, rx=0.4):
            for s in (0, 1):
                m.add(V * 0.062, F[stripe == s], V[:, :2] * 0.4, WHITE if s else CREAM, K_CLOTH, s, N=V)
        rail(m, [(-0.98, -0.30), (-0.96, -0.94), (-0.30, -1.0)], 0.20, 4, gap=0.34)
        rail(m, [(0.50, -0.99), (0.98, -0.92), (1.0, -0.34)], 0.20, 6, gap=0.34)
    m.meta = dict(smoke=None, fire=None, r=1.0, h=1.45)
    return m


def totem(lod):
    """The totem wanderers gather round: the ape, the ram and the cock, one on another, spreading painted wings."""
    m = Model(lod)
    if lod < 2:
        for i in range(9):
            a = i / 9 * TAU
            m.rock((math.sin(a) * 0.22, 0.03, math.cos(a) * 0.22), (0.085, 0.07, 0.07), 600 + i, GREYS[i % 5], ry=a, sub=1)
    m.tube([(0, -0.03, 0), (0, 0.14, 0)], 0.17, OAK, seg(m, 14, 8, 5), caps="flat", lump=0.1)
    s = 0.44
    for i, k in enumerate(("ape", "ram", "cock")):
        q = s * (1 - i * 0.08)
        y = 0.12 + i * 0.425
        head(m, k, (0, y, 0), q)
        if lod < 2 and i < 2:
            m.tube([(0, y + q * 0.93, 0), (0, y + q * 1.03, 0)], q * 0.44, WHITE if i else CREAM, seg(m, 18, 9, 5), K_WOOD, 1 if i else 0, caps="flat")
    # wings behind the top head
    for sd in (-1, 1):
        for i in range(seg(m, 6, 6, 3)):
            a = 0.35 + i * 0.26
            L = 0.46 - abs(i - 1.5) * 0.045
            d, up = A([math.sin(a + 0.35) * sd, math.cos(a + 0.35), 0]), A([0, 0, -1.0])
            side = np.cross(d, up)
            c = A([sd * 0.09, 1.16 - i * 0.032, -0.10 - i * 0.004])
            t = np.linspace(0, 1, seg(m, 7, 4, 3))
            w = 0.052 * np.sin(np.clip(0.18 + t * 0.92, 0, 1) * math.pi) ** 0.6 + 0.004
            mid = c + d * (t * L)[:, None] + A([0, -0.05, 0]) * (t**2)[:, None]
            col, k = ((WHITE, 1), (CREAM, 0), (WHITE, 1), ("#e0a83a", 0), (WHITE, 1), (CREAM, 0))[i]
            P = A([mid - side * w[:, None], mid + A([0, 0, 0.012]), mid + side * w[:, None]])
            for fl in (False, True):
                m.grid(P, np.stack(np.broadcast_arrays(t * L * 2, A([[0], [0.1], [0.2]])), -1), col, K_WOOD, k, 80, flip=fl)
    m.meta = dict(smoke=None, fire=None, r=0.35, h=1.6)
    return m


def described(m, **size):
    m.meta = dict(smoke=None, fire=None, **size)
    return m


def site(lod):
    """A plot pegged out with rope, and some of what's needed laid out round it (one unit across). The timber is
    drawn log by log as it is carried there (goods.ts), on the clear corner at (0.6, 0.56)."""
    m = Model(lod)
    q = 0.86
    pegs = [(-q, -q), (q, -q), (q, q), (-q, q)]
    for i, (x, z) in enumerate(pegs):
        m.tube([(x, -0.04, z), (x + 0.012 * (-1) ** i, 0.19, z)], [0.026, 0.020], OAK, seg(m, 7, 5, 3), caps=seg(m, "round", "flat", None), lump=0.14, seed=i)
        if lod == 0:
            m.tube([(x, 0.12, z), (x, 0.145, z)], 0.030, ROPE, 7, caps=None)
        a, b = A([x, 0.132, z]), A([pegs[(i + 1) % 4][0], 0.132, pegs[(i + 1) % 4][1]])
        if i != 2 and lod < 2:
            m.tube([a, (a + b) / 2 - [0, 0.028, 0], b], 0.0075, "#dcc9a0", seg(m, 4, 3, 3), caps=None)
        for k in range(1, 3) if i != 2 else ():  # rags on the line
            c = a + (b - a) * k / 3 - [0, 0.028, 0]
            e = (b - a) / np.linalg.norm(b - a)
            for fl in (False, True):
                m.grid(A([[c - e * 0.022, c + e * 0.022], [c - e * 0.014 - [0, 0.07, 0], c + e * 0.018 - [0, 0.062, 0]]]), A([(0, 0), (0.1, 0), (0, 0.2), (0.1, 0.2)]), WHITE, K_CLOTH, 1, flip=fl)
    for i in range(9) if lod < 2 else (0, 4, 7):
        r = np.random.default_rng(i + 40)
        m.rock((-0.62 + r.uniform(-0.15, 0.15), 0.035 + 0.06 * (i > 5), 0.54 + r.uniform(-0.13, 0.13)), (0.085, 0.055, 0.07), 700 + i, GREYS[i % 5], ry=i, sub=1)
    for i in range(5) if lod < 2 else (4, 3):
        m.box((0.60, 0.024, 0.085), ASH if i % 2 else PALE, (-0.52 + 0.012 * i, 0.016 + (i // 2) * 0.027, -0.60 + (i % 2) * 0.10), (0, 0.12 + 0.02 * i, 0), seed=i, wob=0.004)
    for i in range(6):  # bundled thatch
        sheaf(m, (0.50 + (i % 3) * 0.10, 0.045 + (i // 3) * 0.08, -0.72), (0.52 + (i % 3) * 0.10, 0.05 + (i // 3) * 0.08, -0.36), 0.052, i)
    if lod == 2:
        return described(m, r=1, h=0.3)
    basket(m, 0.12, 0.74, 0.085, 0.085, "grain", seed=4)
    # a mallet left on a peg stump
    m.tube([(-0.18, -0.02, 0.76), (-0.18, 0.13, 0.76)], 0.065, BARK, seg(m, 11, 6, 4), caps="rings", lump=0.1, seed=6)
    m.tube([(-0.20, 0.145, 0.72), (-0.13, 0.155, 0.90)], 0.011, ASH, seg(m, 6, 4, 3), caps=None)
    m.tube([(-0.255, 0.165, 0.735), (-0.145, 0.165, 0.705)], 0.032, OAK, seg(m, 9, 5, 4), caps="rings", seed=2)
    return described(m, r=1, h=0.3)


def log(lod):
    """One log from the store's pile, lying along x."""
    m = Model(0)
    m.tube([(-0.33, 0, 0), (-0.1, 0.004, 0.002), (0.12, -0.002, 0), (0.33, 0, 0)], [0.067, 0.063, 0.064, 0.060], BARK, 11, caps="rings", lump=0.12, seed=3)
    m.tube([(0.12, 0.05, 0.01), (0.135, 0.085, 0.02)], [0.018, 0.013], BARK, 6, caps="rings", seed=1)
    m.meta = dict(smoke=None, fire=None, r=0.33, h=0.12)
    return m


def pannier(lod):
    """A basket heaped with the harvest."""
    m = Model(0)
    basket(m, 0, 0, 0.15, 0.16, "fruit", seed=6)
    m.meta = dict(smoke=None, fire=None, r=0.15, h=0.25)
    return m


def scaffold(lod):
    """Lashed poles, two lifts of planks and a ladder: one unit in radius and one high, stretched to fit."""
    m = Model(lod)
    n = 6
    P = [A([math.sin((i + 0.5) / n * TAU) * 1.03, 0, math.cos((i + 0.5) / n * TAU) * 1.03]) for i in range(n)]
    up = lambda y: A([0, y, 0])
    for i, p in enumerate(P):
        m.tube([p * 1.02 - up(0.03), p + up(0.5), p * 0.985 + up(1.05 + 0.05 * (i % 2))], [0.026, 0.023, 0.018], BARK if i % 2 else OAK, seg(m, 7, 5, 3), caps=seg(m, "round", "flat", None), lump=0.12, seed=i)
        o = P[(i + 1) % n]
        d = (o - p) / np.linalg.norm(o - p)
        for y in (0.38, 0.74):
            if (i, y) == (5, 0.38):
                continue  # the way in
            m.tube([p - d * 0.09 + up(y), o + d * 0.09 + up(y + 0.012 * (-1) ** i)], 0.017, ASH, seg(m, 6, 4, 3), caps=seg(m, "rings", None, None), seed=i)
            if lod == 0:
                c = p + up(y)
                m.tube([c - up(0.016), c + up(0.016)], 0.032, ROPE, 7, caps=None)
        if i % 2 == 0:
            m.tube([p + up(0.04), o + up(0.36)], 0.014, ASH, seg(m, 5, 4, 3), caps=seg(m, "rings", None, None), seed=i + 9)
        if i in (1, 3, 4):
            y = 0.38 if i != 3 else 0.74
            inn = -(p + o) / 2 / np.linalg.norm((p + o) / 2)
            for k in range(2):
                c = (p + o) / 2 + inn * (0.02 + k * 0.085) + up(y + 0.026)
                m.box((1.10, 0.016, 0.078), PALE if k else "#c89d66", c, (0, math.atan2(-d[2], d[0]), 0), seed=i * 3 + k, wob=0.003)
    a, b = P[1] * 0.6 + P[2] * 0.4, P[1] * 0.55 + P[2] * 0.45
    ladder(m, a * 1.22, b * 1.0 + up(0.46), 0.15, 6)
    return described(m, r=1, h=1)


BUILD = dict(home0=pup, home1=tent, home2=hut, home3=round_hut, home4=tall_house, home5=longhouse, home6=lodge, hearth=hearth, farm=farm, lumber=lumber, fish=fish, shrine=shrine, nursery=nursery, pen=pen, totem=totem, site=site, scaffold=scaffold, log=log, pannier=pannier, **CLAY_BUILD)


def main():
    out = "src/assets/buildings"
    os.makedirs(out, exist_ok=True)
    meta_path = f"{out}/models.json"
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    for name in [a for a in sys.argv[1:] if not a.startswith("-")] or list(BUILD):
        tris, sizes = [], []
        for lod in range(1 if name in ("log", "pannier") else 3):
            m = BUILD[name](lod)
            tris.append(m.tris)
            data = m.bake(rays=(48, 32, 24)[lod]).pack()
            with open(f"{out}/{name}{lod}.bin", "wb") as f:
                f.write(data)
            sizes.append(len(data) // 1024)
            if lod == 0:
                meta[name] = m.meta
        print(name, tris, sizes, "KB", flush=True)
    with open(meta_path, "w") as f:
        json.dump(meta, f, separators=(",", ":"))


if __name__ == "__main__":
    import bpy  # noqa: F401  (provides mathutils)
    main()
