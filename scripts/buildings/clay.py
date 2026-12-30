"""The Red tribe's buildings: thick clay walls that lean in as they rise, flat roofs to live on, poles poking out
through the plaster, dyed awnings, and horns at every corner. All original designs, from the parts in parts.py.
"""
from __future__ import annotations

import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from carpentry import *  # noqa: E402,F403
from carpentry import A, TAU, icosphere, K_CLOTH, K_DAUB, K_GLOW, K_PATTERN, K_PLAIN, K_RUNE, K_STONE, K_WICKER, K_WOOD, Model, arc, rgb, vnoise  # noqa: E402
from parts import *  # noqa: E402,F403
from thatching import DYE, lash, planked  # noqa: E402

ADOBE, ADOBE2, ADOBE3 = "#e58a64", "#d5734f", "#ef9d76"  # walls: sunned, darker, paler
LIME, IVORY, DUSTY, COAL = "#f6ead0", "#fff6e2", "#ebcaa2", "#2c2422"  # whitewash, horn, trodden roofs, and black paint
SAND, OCHRE = "#e9bd8c", "#dda05c"  # other clays, for a room or a storey of its own
DARK = "#5a3a24"


# ---- how they build ----

def ridgeless(m, S, c, y, col, seed=0):
    """A flat clay floor filling a `plan` at height y."""
    cx, cz, a, _, _ = S
    P = np.stack([cx + np.sin(a) * c, a * 0 + y, cz + np.cos(a) * c], 1)
    n = len(P) - 1
    V = np.concatenate([P[:-1], P[:-1] * [0.5, 1, 0.5], [[0, y, 0]]])
    if m.lod < 2:
        V[:, 1] += vnoise(V, 4, seed) * 0.006
    F = []
    for i in range(n):
        j = (i + 1) % n
        F += [(i, j, n + j), (i, n + j, n + i), (n + i, n + j, 2 * n)]
    m.add(V, F, V[:, [0, 2]] * 2, col, K_DAUB)


def block(m, w, d, h, seed, *, y0=0.0, c=0.10, lean=0.055, col=ADOBE, band=None, row=1, lip=0.09, horn=0.13, vigas=(1, 1), foot=True, rail=None, white=0.0, gap=(), way=None, teeth=True, tusks=0.0):
    """
    A clay room 2w by 2d: walls that lean in, a rounded parapet `lip` high round a flat roof, a painted `band` (from, to) as
    shares of the height, roof poles poking out in front and behind (`vigas`), and a horn at each corner. `white` limes the
    wall up to that share of its height, `teeth` cuts the parapet like battlements (none on the right between `way`, where steps come up) and `tusks` sets a curled horn in either
    side wall at that share of its height. Returns the height of the roof.
    """
    S = plan(m, w, d, c, 0.11)
    out = lambda f: (0.034 * math.exp(-f * 11) if foot else 0.0) - lean * f + (0.008 * math.sin(f * 9 + seed) if m.lod < 2 else 0)
    f = np.linspace(0, 1, seg(m, 12, 6, 2))
    rows = [(out(0) + 0.004, y0 - 0.03)] + [(out(q), y0 + q * (h - 0.03)) for q in f]
    e = out(1)
    soot = [0.78] + [0.86 + 0.14 * min(1, q * 5) for q in f]
    ringed(m, S, c, rows, col, K_DAUB, lump=0.012 if m.lod < 2 else 0, seed=seed, shade=soot, crease=70)
    if white and m.lod < 2:
        g = np.linspace(0.0, white, 5)
        ringed(m, S, c, [(out(q) + 0.005, y0 + q * (h - 0.03)) for q in g], LIME, K_DAUB, lump=0.012, seed=seed, shade=[0.8, 0.92, 1, 1, 0.98], crease=70)
    if band:
        # a limed belt with black diamonds on it, edged in the tribe's colour
        lay = lambda f0, f1, o, col, tint, n: ringed(m, S, c, [(out(q) + o, y0 + q * (h - 0.03)) for q in np.linspace(f0, f1, n)], col, K_DAUB, tint, None, 0.012 if m.lod < 2 else 0, seed, crease=70)
        lay(*band, 0.006 if m.lod < 2 else 0.010, LIME, 0, seg(m, 4, 3, 2))
        edge = (0.020 if m.lod < 2 else 0.028) / h
        for f0 in (band[0] - edge, band[1]):
            lay(f0, f0 + edge, 0.008 if m.lod < 2 else 0.012, WHITE, 1, 2)
        s, per = S[3], S[4]
        tall = (band[1] - band[0]) * h
        keep = np.concatenate([[True], np.diff(s) > 1e-6])
        k = max(6, round(per / max(tall * 1.35, 0.13)))
        x = np.linspace(-1, 1, 5 if m.lod < 2 else 3)
        for i in range(k):
            q = ((i + 0.5 * (row % 2)) / k + x * tall * 0.40 / per) % 1
            cx, cz, a = (np.interp(q, s[keep], v[keep]) for v in S[:3])
            f = (band[0] + band[1]) / 2 + A([[-1.0], [1.0]]) * (1 - np.abs(x)) * (band[1] - band[0]) * 0.42
            r = c + np.vectorize(out)(f) + (0.011 if m.lod < 2 else 0.016)
            P = np.stack(np.broadcast_arrays(cx + np.sin(a) * r, y0 + f * (h - 0.03), cz + np.cos(a) * r), -1)
            if m.lod < 2:
                bump = (vnoise(P, 5, seed) + vnoise(P, 1.6, seed + 3) * 1.6) * 0.012
                P = P + np.stack([np.sin(a) * bump, bump * 0, np.cos(a) * bump], -1)
            m.grid(P, P[..., :2] * 2, COAL, K_DAUB, 0, 70)
    top = y0 + h
    # the parapet rolls over and drops to the roof
    ringed(m, S, c, [(e, top - 0.03), (e - 0.006, top - 0.010), (e - 0.024, top), (e - 0.046, top - 0.004), (e - 0.058, top - 0.022), (e - 0.062, top - lip - 0.01)] if m.lod < 2 else [(e, top - 0.03), (e - 0.03, top), (e - 0.06, top - lip)], col, K_DAUB, lump=0.010 if m.lod < 2 else 0, seed=seed, shade=[1, 1.05, 1.08, 1.05, 0.9, 0.7] if m.lod < 2 else [1, 1.05, 0.8], crease=70)
    ridgeless(m, S, c + e - 0.05, top - lip, DUSTY, seed)
    if horn:
        for sx in (-1, 1):
            for sz in (-1, 1):
                x, z = sx * (w + e - 0.055), sz * (d + e - 0.055)
                k = horn * (0.9 + 0.1 * ((seed + sx + 2 * sz) % 3))
                m.tube([(x, top - 0.05, z), (x + sx * 0.006, top + k * 0.35, z + sz * 0.006), (x + sx * 0.022, top + k * 0.75, z + sz * 0.022), (x + sx * 0.036, top + k, z + sz * 0.036)], [0.066, 0.052, 0.030, 0.010], col if m.lod < 2 else IVORY, seg(m, 10, 6, 4), K_DAUB, caps="round", seed=seed, crease=70)
                if m.lod < 2:
                    m.tube([(x + sx * 0.004, top + k * 0.12, z + sz * 0.004), (x + sx * 0.012, top + k * 0.50, z + sz * 0.012), (x + sx * 0.022, top + k * 0.75, z + sz * 0.022), (x + sx * 0.037, top + k * 1.02, z + sz * 0.037)], [0.0600, 0.0480, 0.0315, 0.011], IVORY, seg(m, 10, 6, 4), K_PLAIN, caps="round", crease=70)
    if teeth and m.lod < 2 and min(w, d) > 0.2:
        for turned_, L, o in ((0, w, d), (1, d, w)):
            k = max(1, round((2 * L - 0.22) / 0.165))
            for i in range(k):
                x = ((i + 0.5) / k * 2 - 1) * (L - 0.10)
                for sd in (-1, 1):
                    if not turned_ and sd > 0 and any(p <= x <= p2 for p, p2 in gap):
                        continue
                    if turned_ and sd > 0 and way and way[0] <= x <= way[1]:
                        continue
                    z = sd * (o + e - 0.034)
                    m.box((0.092, 0.075, 0.058), col, (z, top + 0.010, x) if turned_ else (x, top + 0.010, z), (0, turned_ * math.pi / 2, 0), kind=K_DAUB, seed=seed + i, wob=0.005, bevel=0.30)
    for sx in (-1, 1) if tusks else ():
        x, y = sx * (w + out(tusks) - 0.02), y0 + tusks * h
        t = np.linspace(0, 1, seg(m, 9, 6, 4))
        P = np.stack([x + sx * 0.135 * np.sin(t * 1.9), y + 0.20 * t ** 1.7 - 0.035 * np.sin(t * math.pi), t * 0.0], 1)
        m.tube(P, 0.052 * (1 - t) ** 0.7 + 0.006, IVORY, seg(m, 11, 7, 4), K_PLAIN, caps="round", crease=80)
        if m.lod < 2:
            m.tube([(x - sx * 0.02, y, 0), (x + sx * 0.022, y - 0.004, 0)], 0.070, col, seg(m, 11, 7, 4), K_DAUB, caps="round", crease=70)
    if m.lod < 2:
        y, q = top - lip - 0.045, out(1 - (lip + 0.045) / h)
        n = max(2, round(2 * w / 0.19))
        for i in range(n):
            x = ((i + 0.5) / n * 2 - 1) * (w - 0.05)
            if any(a <= x <= b for a, b in gap):
                continue
            for s, on in ((1, vigas[0]), (-1, vigas[1])):
                if on:
                    z = s * (d + q)
                    m.tube([(x, y, z - s * 0.05), (x + 0.004 * math.sin(i * 3), y - 0.004, z + s * (0.075 + 0.02 * ((i * 7) % 3)))], 0.021, OAK if i % 3 else BARK, seg(m, 8, 5, 3), caps="rings", lump=0.1, seed=seed + i)
    return top - lip


def portal(m, w, h, seed=1, *, drape=False, side=-1, roll=0.036, col=LIME, step=True, lamp=True):
    """An arched doorway in a fat limed surround, in the xy plane at z = 0 and facing +z."""
    opening(m, w, h, 0.014 if m.lod < 2 else 0.040, 1.0)
    a = np.linspace(-math.pi / 2, math.pi / 2, seg(m, 11, 6, 4))
    r = w / 2 + roll * 0.55
    path = [(-r * 1.05, -0.02, 0.008), (-r, h * 0.4, 0.010)] + [(math.sin(b) * r, h - w / 2 + math.cos(b) * (w / 2 + roll * 0.55), 0.010) for b in a] + [(r, h * 0.4, 0.010), (r * 1.05, -0.02, 0.008)]
    m.tube(path, roll, col, seg(m, 9, 5, 3), K_DAUB, caps=None, lump=0.12, seed=seed, crease=70)
    if m.lod == 2:
        if step and not drape:
            x, y = A([[-w / 2, w / 2]] * 2), A([[0.0] * 2, [h * 0.74] * 2])  # the door, and the light over it
            m.grid(np.stack([x, y, x * 0 + 0.044], -1), np.stack([x * 2, y * 2], -1), "#8e4c30", K_WOOD)
            yy = h + roll + 0.075
            awning(m, (-w * 0.86, yy, 0.03), (w * 0.86, yy, 0.03), (w * 0.92, yy - 0.085, 0.22), (-w * 0.92, yy - 0.085, 0.22), 7, seed, 0, poles=False, fringe=False)
        return
    if step and not drape:  # a studded door
        planked(m, w * 0.98, h * 0.985, 0.032, n=4, arch=1.0, seed=seed, col=("#b0643f", "#9c5534", "#bb6e47", "#a55c39"), split=True)
        if m.lod == 0:
            V, F = icosphere(1)
            for x in (-0.36, -0.12, 0.12, 0.36):
                for y in (0.16, 0.44, 0.66):
                    m.add(V * 0.0085 + A([x * w, y * h, 0.056]), F, V[:, :2] * 0, COAL, K_PLAIN)
        # and a striped cloth over it on two brackets
        yy, z = h + roll + 0.075, 0.02
        awning(m, (-w * 0.86, yy, z), (w * 0.86, yy, z), (w * 0.92, yy - 0.085, z + 0.20), (-w * 0.92, yy - 0.085, z + 0.20), 7, seed, 0.010, poles=False)
        for s in (-1, 1):
            m.tube([(s * w * 0.84, yy - 0.17, z - 0.02), (s * w * 0.88, yy - 0.088, z + 0.185)], 0.010, BARK, 6, caps="round")
    if m.lod == 0:  # dabs of paint round the arch
        for i, b in enumerate(np.linspace(-1.35, 1.35, 7)):
            c = A([math.sin(b) * r, h - w / 2 + math.cos(b) * (w / 2 + roll * 0.55), 0.010 + roll * 0.86])
            V, F = icosphere(1)
            with m.at(tuple(c), rz=-b):
                m.add(V * A([0.012, 0.020, 0.010]), F, V[:, :2] * 0.1, WHITE, K_PLAIN, 1)
    if drape:
        curtain(m, w, h * 0.93, 0.018, side)
    if lamp:
        lantern(m, (side * -(w / 2 + 0.10), h * 0.98, 0.06), 1.0, 0.04)
        m.tube([(side * -(w / 2 + 0.10), h * 1.0, -0.02), (side * -(w / 2 + 0.10), h * 1.0, 0.075)], 0.010, BARK, 6, caps="round")
    if step:
        m.rock((0, 0.012, 0.12), (0.18, 0.035, 0.085), seed + 9, "#c49a78", flat=0.45)


def eye(m, w=0.10, h=0.15, seed=0, bars=True):
    """A small arched window, limed round its edge, in the xy plane, facing +z, its middle at the origin."""
    with m.at((0, -h / 2, 0)):
        opening(m, w, h, 0.012, 1.0)
        a = np.linspace(-math.pi / 2, math.pi / 2, seg(m, 7, 4, 3))
        r = w / 2 + 0.012
        if m.lod < 2:
            m.tube([(-r, -0.012, 0.006)] + [(math.sin(b) * r, h - w / 2 + math.cos(b) * r, 0.008) for b in a] + [(r, -0.012, 0.006)], 0.018, LIME, seg(m, 7, 4, 3), K_DAUB, caps="round", crease=70, seed=seed)
            m.box((w + 0.09, 0.026, 0.05), OAK, (0, -0.012, 0.018), seed=seed, wob=0.003, bevel=0.25)
    if m.lod == 0 and bars:
        for x in (-0.18, 0.18):
            m.tube([(x * w, -h / 2, 0.015), (x * w, h * 0.42, 0.015)], 0.0065, BARK, 5, caps=None)


def awning(m, a, b, c, d, stripes=5, seed=0, sag=0.05, poles=True, fringe=True):
    """A striped cloth stretched between four corners, a–b along the wall and d–c out in front, on poles at c and d."""
    a, b, c, d = (A(p, float) for p in (a, b, c, d))
    n, k = stripes * seg(m, 3, 1, 1), seg(m, 7, 4, 2)
    u, v = np.linspace(0, 1, n + 1), np.linspace(0, 1, k + 1)[:, None]
    P = (a + (b - a) * u[None, :, None]) * (1 - v)[..., None] + (d + (c - d) * u[None, :, None]) * v[..., None]
    P = P - A([0, 1, 0]) * (sag * 4 * v * (1 - v) + sag * 0.7 * 4 * u * (1 - u) * v + 0.006 * np.sin(u * 40) * v)[..., None]
    W = np.linalg.norm(b - a)
    for i in range(stripes):
        g = slice(i * n // stripes, (i + 1) * n // stripes + 1)
        t = 1 - i % 2
        uv = np.stack(np.broadcast_arrays(u[g] * W * 2, v * 1.0), -1)
        for fl in (False, True):
            m.grid(P[::-1][:, g], uv, "#efefef" if t else CREAM, K_CLOTH, t, 80, flip=fl)
        if fringe and m.lod == 0:
            e = P[-1][g]
            for q in np.linspace(0.12, 0.88, 4):
                p = e[0] * (1 - q) + e[-1] * q
                m.tube([p, p - [0, 0.042, 0]], [0.005, 0.0075], WHITE if t else CREAM, 4, K_CLOTH, t, caps=None)
    if poles:
        for j, p in enumerate((c, d)):
            o = (p - (a + b) / 2) * [1, 0, 1]
            o /= np.linalg.norm(o)
            m.tube([(p[0] + o[0] * 0.03, -0.03, p[2] + o[2] * 0.03), p + [0, 0.04, 0]], [0.021, 0.016], BARK, seg(m, 7, 4, 3), caps="round", lump=0.12, seed=seed + j)
            if m.lod < 2:
                m.tube([p - [0, 0.035, 0], p + [0, 0.004, 0]], 0.0235, WHITE, seg(m, 7, 4, 3), K_WOOD, 1, caps=None)
        m.tube([d * 1.0, (c + d) / 2 - [0, sag * 0.7, 0], c * 1.0], 0.012, ASH, seg(m, 6, 4, 3), caps="round")


def peppers(m, x, y, z, L=0.16, seed=0, col="#b8321f"):
    """A string of dried peppers hung on the wall."""
    if m.lod:
        return
    R = np.random.default_rng(seed)
    for i in range(12):
        b, q = i * 2.4, y - 0.02 - i / 12 * L
        p = A([x + math.sin(b) * 0.012, q, z + 0.012 + math.cos(b) * 0.008])
        m.tube([p, p + [math.sin(b) * 0.016, -0.018, 0.010], p + [math.sin(b) * 0.020, -0.040, 0.008]], [0.008, 0.009, 0.002], A(rgb(col)) * R.uniform(0.75, 1.2), 5, K_PLAIN, caps="round")


def rug(m, x, y, z, w=0.20, L=0.24, row=0, over=0.05):
    """A woven rug hung over a parapet, facing +z."""
    v = np.linspace(0, 1, seg(m, 6, 3, 2))[:, None]
    u = np.linspace(-0.5, 0.5, seg(m, 6, 3, 2))
    P = np.stack(np.broadcast_arrays(x + u * w, y - (1 - v) * L, z + 0.012 + 0.006 * np.sin(u * 14 + 1)), -1)
    m.grid(P, np.stack(np.broadcast_arrays(u * w * 2, v * L * 2), -1), "#e8e8e8", K_CLOTH, 1, 80)
    if m.lod < 2:
        for f0, f1, col in ((0.0, 0.10, CREAM), (0.32, 0.38, "#e0a83a"), (0.44, 0.62, CREAM), (0.68, 0.74, "#e0a83a")):
            Q = A([np.stack([x + u * w, u * 0 + y - (1 - f) * L, z + 0.0155 + 0.006 * np.sin(u * 14 + 1)], -1) for f in (f0, f1)])
            m.grid(Q, np.stack(np.broadcast_arrays(u * w * 2, A([[0], [0.1]])), -1), col, K_CLOTH, 0, 80)
    m.grid(A([np.stack([x + u * w, u * 0 + y, u * 0 + z + 0.012], -1), np.stack([x + u * w, u * 0 + y + 0.012, u * 0 + z - over], -1)]), np.stack(np.broadcast_arrays(u * w * 2, A([[0], [0.1]])), -1), "#e8e8e8", K_CLOTH, 1, 80)


def oven(m, x, z, s=1.0, seed=0, ry=0.0):
    """A beehive oven with a fire in it."""
    n = seg(m, 20, 10, 6)
    with m.at((x, 0, z), ry=ry, s=s):
        m.lathe([(0.20, -0.01), (0.205, 0.06), (0.17, 0.075), (0.168, 0.12), (0.145, 0.20), (0.095, 0.26), (0.04, 0.285), (0, 0.29)], ADOBE2, n, K_DAUB, lump=0.012, seed=seed, crease=70)
        with m.at((0, 0.075, 0.150), rx=-0.12):
            opening(m, 0.11, 0.10, 0.014, 1.0)
            if m.lod < 2:
                m.tube([(math.sin(b) * 0.066, 0.045 + math.cos(b) * 0.066, 0.008) for b in np.linspace(-1.9, 1.9, seg(m, 9, 5, 3))], 0.016, LIME, seg(m, 7, 4, 3), K_DAUB, caps="round")


def steps(m, x, z, w, n, rise, run, seed=0, col=ADOBE2, ry=0.0, wall=False):
    """A flight of clay steps climbing towards −z, its foot at (x, z)."""
    with m.at((x, 0, z), ry=ry):
        for i in range(n):
            h = rise * (i + 1)
            m.box((w, h, run * 1.04), col if i % 2 else "#dc9c70", (0, h / 2, -run * (i + 0.5)), kind=K_DAUB, bevel=0.10 if h > 0.06 else 0.2, seed=seed + i, wob=0.004 if m.lod < 2 else 0)
        if wall and m.lod < 2:
            for s in (-1, 1):
                m.tube([(s * (w / 2 + 0.02), 0.03, 0.02), (s * (w / 2 + 0.02), rise * n + 0.02, -run * n + 0.02)], 0.030, col, seg(m, 8, 5, 3), K_DAUB, caps="round", lump=0.1, crease=70)


def bull(m, pos, s=1.0, seed=0, col=LIME):
    """A pair of great curved horns, their tips dyed."""
    with m.at(pos, s=s):
        for q in (-1, 1):
            t = np.linspace(0, 1, seg(m, 11, 6, 4))
            b = t * 2.0
            P = np.stack([q * (0.02 + 0.30 * np.sin(b) ** 0.9), 0.36 * (1 - np.cos(b)) * 0.75 + 0.02 * t, 0.06 * np.sin(b * 1.3)], 1)
            r = 0.055 * (1 - t) ** 0.7 + 0.008
            m.tube(P, r, col, seg(m, 10, 6, 4), K_PLAIN, caps="round", lump=0.05, seed=seed, crease=80)
            if m.lod < 2:
                k = max(2, len(P) * 2 // 3)
                m.tube(P[k:] * [1, 1, 1], r[k:] * 1.08, WHITE, seg(m, 10, 6, 4), K_WOOD, 1, caps="round")
        m.lathe([(0.075, -0.05), (0.085, 0.0), (0.05, 0.05), (0, 0.06)], DARK, seg(m, 12, 7, 5), K_WOOD, crease=60)


# ---- their homes ----

def red0(lod):
    """Size 1: a windbreak for one: a dyed cloth propped on two poles and pegged down behind, a mat under it."""
    m = Model(lod)
    L, D, H = 0.33, 0.52, 0.45
    n, k = seg(m, 18, 8, 3), seg(m, 12, 6, 3)
    u, t = np.linspace(-1, 1, n + 1), np.linspace(0, 1, k + 1)[:, None]  # along the cloth, and from the pegs behind up over the poles

    def at(t, u, lift=0.0):
        sag = 0.035 * np.cos(u * math.pi / 2) * np.sin(np.clip(t / 0.82, 0, 1) * math.pi) + 0.030 * np.cos(u * math.pi / 2) * t ** 3
        y = np.where(t < 0.82, H * (t / 0.82) ** 0.86, H - 0.10 * (np.clip(t - 0.82, 0, 1) / 0.18) ** 1.5) - sag + 0.012 * (1 - t) ** 3 * (0.5 - 0.5 * np.cos((u + 1) * 2 * math.pi))
        return np.stack(np.broadcast_arrays(u * L * (1.10 - 0.10 * t), y + lift, -0.30 + D * t ** 0.94), -1)
    P = at(t, u)
    for a, b, col, tint in ((0, 1 / 3, "#7a5236", 0), (1 / 3, 2 / 3, "#ededed", 1), (2 / 3, 1, "#e4c795", 0)):
        g = slice(round(a * n), round(b * n) + 1)
        for fl in (False, True):
            m.grid(P[:, g], np.stack(np.broadcast_arrays(u[g] * L * 2, t * 1.2), -1), A(rgb(col)) * (0.72 if fl else 1), K_CLOTH, tint, 75, flip=not fl)
    # a fringe along the front, side walls of matting
    if lod < 2:
        for i in range(seg(m, 23, 11, 1)):
            x = -1 + 2 * (i + 0.5) / seg(m, 23, 11, 1)
            p = at(A([[1.0]]), A([x]))[0, 0]
            m.tube([p, p + [0, -0.035, 0.002]], [0.006, 0.003], "#e4c795" if i % 2 else DARK, 4, K_CLOTH, caps=None)
        for s in (-1, 1):
            q = np.linspace(0.02, 0.62, 6)
            top = at(q[:, None], A([s * 0.97]))[:, 0]
            Q = A([top * [1, 0, 1], top - [0, 0.012, 0]])
            for fl in (False, True):
                m.grid(Q, np.stack(np.broadcast_arrays(q * 1.4, A([[0], [0.7]])), -1), "#b98a55", K_WICKER, flip=fl)
    for s in (-1, 1):
        p = at(A([[0.82]]), A([s * 0.94]))[0, 0]
        m.tube([(p[0] * 1.02, -0.02, p[2] + 0.03), p + [0, 0.10, 0]], [0.015, 0.011], BARK, seg(m, 7, 4, 3), caps="round", seed=s + 2, lump=0.1)
        if lod < 2:
            m.lathe([(0.0, 0.135), (0.016, 0.108), (0.012, 0.085)][::-1], WHITE, seg(m, 8, 5, 4), K_WOOD, 1, warp=lambda P, p=p: P + p)
            m.tube([p + [0, 0.05, 0], (p[0] * 1.18, 0.0, p[2] + 0.20)], 0.0036, ROPE, 4, caps=None)
            m.tube([(p[0] * 1.21, 0.030, p[2] + 0.225), (p[0] * 1.16, -0.02, p[2] + 0.185)], [0.010, 0.006], BARK, 5, caps="round")
            b = at(A([[0.0]]), A([s * 0.94]))[0, 0]
            m.tube([b + [0, 0.03, -0.04], b + [0, -0.02, -0.01]], [0.010, 0.006], BARK, 5, caps="round")
    if lod < 2:
        # a mat, a rolled blanket for a pillow, a water jar and a handful of fire
        with m.at((0.0, 0.010, -0.02), ry=0.06):
            uu = np.linspace(-0.5, 0.5, 5)
            for j, (z0, z1, c) in enumerate(((-0.13, -0.09, 0), (-0.09, 0.09, 1), (0.09, 0.13, 0))):
                m.grid(A([np.stack([uu * 0.50, uu * 0 + 0.002 * j, uu * 0 + z], -1) for z in (z1, z0)]), np.stack(np.broadcast_arrays(uu * 0.9, A([[0], [abs(z1 - z0) * 2]])), -1), "#e8e8e8" if c else CREAM, K_CLOTH, c)
            m.tube([(-0.19, 0.035, -0.10), (-0.19, 0.035, 0.10)], 0.036, "#efe2c4", seg(m, 10, 6, 4), K_CLOTH, caps="round")
        pot(m, 0.36, 0.05, 0.72, CLAY2, seed=4, pattern=2)
        basket(m, -0.37, 0.10, 0.06, 0.06, "fruit", seed=3)
        with m.at((0.02, 0, 0.46)):
            for i in range(6):
                b = i / 6 * TAU
                m.rock((math.sin(b) * 0.072, 0.012, math.cos(b) * 0.072), (0.030, 0.025, 0.027), 70 + i, "#b08a70", ry=b, sub=1)
            m.lathe([(0.066, 0.0), (0.04, 0.010), (0, 0.013)], "#4a3b32", 9, K_DAUB)
            for i in range(3):
                b = i * 2.1 + 0.4
                m.tube([(math.sin(b) * 0.058, 0.014, math.cos(b) * 0.058), (-math.sin(b) * 0.014, 0.045, -math.cos(b) * 0.014)], 0.0095, INKY, 5, caps="flat", seed=i)
    m.meta = dict(smoke=[0.02, 0.07, 0.46], fire=None, r=0.40, h=0.56)
    return m


def red1(lod):
    """Size 2: a low, wide tent of dyed and dark cloth slung over poles."""
    m = Model(lod)
    L, W, H, k = 0.54, 0.44, 0.62, 9
    n = k * seg(m, 5, 2, 1)
    u = np.linspace(-1, 1, n + 1)
    dip = 0.075 * np.sin(np.clip((u + 1) * 1.5 % 1, 0, 1) * math.pi) * (lod < 2)  # it sags between the poles
    ridge = H - dip + 0.10 * np.abs(u) ** 2 * 0

    def at(v, lift=0.0):
        """v −1 (back hem) to 0 (ridge) to 1 (the front, propped up like an awning)."""
        g = abs(v)
        z = (W + 0.02 + (0.20 if v > 0 else 0.06)) * v
        y = ridge * (1 - g) ** 1.25 + (0.40 if v > 0 else 0.03) * g - 0.05 * math.sin(g * math.pi)
        y = y + 0.02 * np.sin((u + 1) * 1.5 * TAU) * g
        x = u * (L + 0.05 + 0.10 * g)
        return np.stack([x, y + lift, u * 0 + z], -1)
    vs = np.r_[np.linspace(-1, 0, seg(m, 9, 5, 3)), np.linspace(0, 1, seg(m, 9, 5, 3))[1:]]
    P = A([at(v) for v in vs])[::-1]
    for i in range(k):
        g = slice(i * n // k, (i + 1) * n // k + 1)
        t = i % 3 == 1
        col = "#ededed" if t else ("#7a5236" if i % 3 else "#e4c795")
        for fl in (False, True):
            m.grid(P[:, g], np.stack(np.broadcast_arrays(u[g] * L * 2, np.arange(len(P))[:, None] * 0.12), -1), A(rgb(col)) * (0.72 if fl else 1.0), K_CLOTH, int(t), 75, flip=fl)
    # end walls and a back wall of matting
    for s in (-1, 1) if lod < 2 else ():
        z = np.linspace(-W, W * 0.75, 7)
        y = np.interp(z, [-W, -W * 0.5, 0, W * 0.5, W], [0.02, 0.20, H - 0.10, 0.33, 0.30])
        Q = A([np.stack([z * 0 + s * (L + 0.01), z * 0 + 0.0, z], -1), np.stack([z * 0 + s * (L - 0.01), y, z], -1)])
        for fl in (False, True):
            m.grid(Q, np.stack(np.broadcast_arrays(z * 2, A([[0], [1.0]])), -1), "#b98a55", K_WICKER, flip=fl)
    # poles, guy ropes and pegs
    for i, x in enumerate((-1.0, -0.333, 0.333, 1.0)):
        X = x * (L + 0.05)
        m.tube([(X, -0.02, 0), (X, H + 0.09, 0)], [0.020, 0.015], BARK, seg(m, 7, 4, 3), caps="round", seed=i, lump=0.1)
        X2, z = x * (L + 0.15), W + 0.22
        m.tube([(X2 * 1.02, -0.02, z + 0.02), (X2, 0.445, z)], [0.022, 0.017], BARK, seg(m, 7, 4, 3), caps="round", seed=i + 5, lump=0.1)
        if lod < 2:
            lash(m, (X2, 0.400, z), (0, 1, 0), 0.0205, 3, i, 0.006)
            for a, b in (((X2, 0.41, z), (X2 * 1.08, 0.0, z + 0.22)), ((X, 0.06, -W - 0.06), (X * 1.05, 0.0, -W - 0.20))):  # guy ropes, each to its peg
                m.tube([a, b], 0.006, ROPE, 5, caps=None)
                m.tube([A(b) - [0, 0.03, 0.02], A(b) + [0, 0.055, 0.035]], [0.010, 0.014], ASH, 6, caps="flat", seed=i)
            m.lathe([(0.0, H + 0.13), (0.018, H + 0.10), (0.014, H + 0.075)][::-1], WHITE, seg(m, 8, 5, 4), K_WOOD, 1, warp=lambda P, X=X: P + [X, 0, 0])
    if lod < 2:
        # inside: rugs, a pot, cushions; a fire outside
        for x, z, r in ((-0.385, 0.02, 0.04), (0.0, 0.10, -0.03), (0.39, 0.06, 0.05)):
            with m.at((x, 0.012, z), ry=r):
                uu = np.linspace(-0.5, 0.5, 5)
                for j, (z0, z1, t) in enumerate(((-0.24, -0.17, 0), (-0.17, 0.17, 1), (0.17, 0.24, 0))):
                    m.grid(A([np.stack([uu * 0.31, uu * 0 + 0.002 * j, uu * 0 + q], -1) for q in (z1, z0)]), np.stack(np.broadcast_arrays(uu * 0.7, A([[0], [abs(z1 - z0) * 2]])), -1), "#e8e8e8" if t else CREAM, K_CLOTH, t)
        for i in range(7):
            b = i / 7 * TAU
            m.rock((0.02 + math.sin(b) * 0.105, 0.018, 0.92 + math.cos(b) * 0.105), (0.042, 0.034, 0.036), 70 + i, "#b08a70", ry=b, sub=1)
        m.lathe([(0.10, 0.0), (0.06, 0.016), (0, 0.02)], "#4a3b32", 9, K_DAUB, warp=lambda P: P + [0.02, 0, 0.92])
        pot(m, 0.02, 0.92, 0.8, INKY, seed=3, y=0.03)
        basket(m, -0.44, 0.40, 0.085, 0.09, "bread", seed=3)
        pot(m, 0.46, 0.44, 0.8, CLAY2, seed=4, pattern=2)
    m.meta = dict(smoke=[0.02, 0.15, 0.92], fire=None, r=0.62, h=0.75)
    return m


def red2(lod):
    """Size 3: one clay room, with a ladder to the roof where everybody sleeps in summer."""
    m = Model(lod)
    w, d, h = 0.40, 0.36, 0.70
    r = block(m, w, d, h, 3, band=(0.66, 0.80), row=0, tusks=0.80)
    with m.at((-0.06, 0, d - 0.012), rx=-0.075):
        portal(m, 0.25, 0.46, 5)
    with m.at((w - 0.026, 0.36, -0.04), ry=math.pi / 2, rx=0.0):
        eye(m, seed=2)
    with m.at((-w + 0.026, 0.36, 0.02), ry=-math.pi / 2):
        eye(m, seed=3)
    ladder(m, (0.27, 0, d + 0.17), (0.27, h + 0.12, d - 0.05), 0.14, 6)
    rug(m, -0.24, h + 0.002, d - 0.048, 0.17, 0.10, over=0.06)
    if lod < 2:
        pot(m, -0.20, -0.14, 0.8, CLAY2, 2, y=r, pattern=1)
        pot(m, -0.05, -0.20, 0.6, CLAY, 3, y=r)
        basket(m, 0.16, 0.02, 0.09, 0.06, "fruit", y=r, seed=4)
        peppers(m, 0.12, 0.52, d - 0.022, seed=2)
        logs(m, -0.58, -0.06, 3, 0.28, 0.036, ry=0.05, seed=4)
        stool(m, -0.40, 0.56, seed=2)
    pot(m, 0.48, 0.50, 1.05, CLAY2, seed=1, pattern=3)
    m.meta = dict(smoke=[0.2, h + 0.05, -0.15], fire=None, r=0.56, h=0.95)
    return m


def red3(lod):
    """Size 4: a tall room and a low one side by side, with a striped awning."""
    m = Model(lod)
    with m.at((-0.19, 0, -0.06)):
        w, d, h = 0.36, 0.38, 0.86
        r = block(m, w, d, h, 7, band=(0.82, 0.915), row=1, vigas=(0, 1))
        with m.at((0.02, 0, d - 0.012), rx=-0.064):
            portal(m, 0.26, 0.44, 6, side=1)
        with m.at((-w + 0.032, 0.48, 0.05), ry=-math.pi / 2):
            eye(m, seed=5)
        for x in (-0.12, 0.16) if lod < 2 else ():
            with m.at((x, 0.625, d - 0.040)):
                eye(m, 0.055, 0.075, seed=4, bars=False)
        rug(m, -0.20, h + 0.002, d - 0.055, 0.18, 0.11, over=0.06)
        if lod < 2:
            pot(m, 0.12, -0.10, 0.85, CLAY2, 2, y=r, pattern=1)
            basket(m, -0.12, 0.02, 0.10, 0.06, "grain", y=r, seed=4)
    with m.at((0.40, 0, 0.0)):
        w, d, h = 0.25, 0.30, 0.52
        r = block(m, w, d, h, 9, col=SAND, horn=0, band=(0.66, 0.80), row=2, vigas=(0, 1))
        with m.at((-0.02, 0.27, d - 0.030)):
            eye(m, 0.12, 0.16, seed=6)
        if lod < 2:
            for i in range(9):  # squash drying on the roof
                V, F = icosphere(1)
                m.add(V * A([0.030, 0.022, 0.030]) + A([-0.12 + (i % 3) * 0.10, r + 0.02, -0.12 + (i // 3) * 0.10]), F, V[:, :2] * 0, ("#dd8a2c", "#c8552c", "#e0b03a")[i % 3])
        awning(m, (-0.24, 0.42, d - 0.01), (0.27, 0.42, d - 0.01), (0.30, 0.36, d + 0.40), (-0.22, 0.36, d + 0.40), 5, 3)
        if lod < 2:
            bench(m, 0.03, d + 0.14, 0.05, 0.34, 3)
            basket(m, 0.20, d + 0.26, 0.075, 0.08, "bread", seed=5)
    peppers(m, 0.115, 0.52, 0.315, 0.18, seed=4)
    ladder(m, (-0.40, 0, -0.62), (-0.36, 0.94, -0.40), 0.14, 7)
    pot(m, -0.58, 0.46, 1.1, CLAY2, seed=1, pattern=3)
    if lod < 2:
        pot(m, -0.68, 0.30, 0.7, CLAY, seed=5)
        plants(m, -0.60, 0.0, 0.10, 9, 5, col="#7d9450", bloom="#e2583a")
    m.meta = dict(smoke=[-0.3, 0.92, -0.2], fire=None, r=0.68, h=1.1)
    return m


def red4(lod):
    """Size 5: two storeys, the upper set back behind a shaded terrace, with steps up the side."""
    m = Model(lod)
    w, d, h = 0.58, 0.44, 0.62
    with m.at((0.03, 0, -0.04)):
        r = block(m, w, d, h, 13, band=(0.68, 0.82), row=3, horn=0, gap=((0.30, 0.6),), way=(-0.34, -0.02))
        with m.at((-0.12, 0, d - 0.012), rx=-0.088):
            portal(m, 0.28, 0.47, 7)
        for x in (-0.42, 0.19):
            with m.at((x, 0.33, d - 0.032)):
                eye(m, seed=int(x * 10))
        with m.at((-w + 0.03, 0.34, 0.0), ry=-math.pi / 2):
            eye(m, seed=9)
        with m.at((-0.22, r - 0.03, -0.08)):
            w2, d2, h2 = 0.32, 0.31, 0.62
            r2 = block(m, w2, d2, h2, 15, col=SAND, band=(0.74, 0.86), row=1, foot=False, horn=0.15)
            with m.at((0.03, 0, d2 - 0.012), rx=-0.08):
                portal(m, 0.20, 0.42, 8, side=1, step=False, lamp=False)
            with m.at((w2 - 0.03, 0.33, -0.02), ry=math.pi / 2):
                eye(m, seed=8)
            pennant(m, -0.22, r2 - 0.05, -0.20, 0.62, 0.26, 0.15)
            awning(m, (w2 - 0.03, 0.45, 0.24), (w2 - 0.03, 0.45, -0.22), (w2 + 0.40, 0.38, -0.22), (w2 + 0.40, 0.38, 0.24), 5, 5, 0.03, poles=False)
            for z in (-0.22, 0.24):
                m.tube([(w2 + 0.40, 0.0, z), (w2 + 0.40, 0.42, z)], [0.017, 0.014], BARK, seg(m, 7, 4, 3), caps="round", seed=4)
            if lod < 2:
                pot(m, -0.08, -0.05, 0.8, CLAY2, 2, y=r2, pattern=1)
        rug(m, 0.36, h + 0.002, d - 0.052, 0.20, 0.17, over=0.06)
        if lod < 2:
            pot(m, 0.42, 0.12, 0.8, CLAY, 3, y=r, pattern=2)
            basket(m, 0.24, 0.16, 0.09, 0.06, "fruit", y=r, seed=4)
        peppers(m, 0.05, 0.50, d - 0.036, 0.2, seed=6)
    # steps up the right-hand side
    steps(m, w + 0.115, 0.46, 0.30, 7, 0.086, 0.105, 21, wall=False)
    m.box((0.33, 0.05, 0.21), "#dc9c70", (w - 0.02, h + 0.005, -0.225), kind=K_DAUB, bevel=0.3, seed=5, wob=0.004 if lod < 2 else 0)  # the sill they step over
    oven(m, -0.60, 0.60, 0.95, 4, ry=0.5)
    pot(m, 0.34, 0.66, 1.1, CLAY2, seed=1, pattern=3)
    if lod < 2:
        pot(m, 0.50, 0.74, 0.7, CLAY, seed=5)
        logs(m, -0.78, 0.26, 3, 0.28, 0.036, ry=0.1, seed=4)
        plants(m, -0.70, -0.10, 0.11, 9, 5, col="#7d9450", bloom="#e2583a")
    m.meta = dict(smoke=[-0.60, 0.32, 0.55], fire=None, r=0.86, h=1.45)
    return m


def red5(lod):
    """Size 6: a row of rooms round a tower, with a pillared walk along the front and life going on on every roof."""
    m = Model(lod)
    with m.at((-0.62, 0, -0.08)):
        w, d, h = 0.42, 0.42, 0.64
        r = block(m, w, d, h, 23, col=SAND, band=(0.70, 0.83), row=2, horn=0)
        with m.at((-w + 0.03, 0.34, 0.0), ry=-math.pi / 2):
            eye(m, seed=9)
        for x in (-0.20, 0.14):
            with m.at((x, 0.33, d - 0.030)):
                eye(m, 0.11, 0.17, seed=int(x * 10))
        rug(m, -0.10, h + 0.002, d - 0.052, 0.22, 0.17, over=0.06)
        if lod < 2:
            basket(m, 0.10, 0.04, 0.10, 0.06, "grain", y=r, seed=4)
            pot(m, -0.22, -0.12, 0.85, CLAY2, 3, y=r, pattern=2)
            pot(m, -0.10, -0.22, 0.65, CLAY, 5, y=r)
    with m.at((0.60, 0, -0.10)):
        w, d, h = 0.46, 0.40, 0.80
        r = block(m, w, d, h, 27, col=OCHRE, band=(0.76, 0.87), row=3, horn=0)
        with m.at((w - 0.03, 0.44, 0.0), ry=math.pi / 2):
            eye(m, seed=9)
        for x in (-0.12, 0.20):
            with m.at((x, 0.52, d - 0.034)):
                eye(m, 0.10, 0.15, seed=int(x * 10))
        awning(m, (-0.26, r + 0.46, -0.26), (0.30, r + 0.46, -0.26), (0.30, r + 0.38, 0.22), (-0.26, r + 0.38, 0.22), 7, 6, 0.05, poles=False)
        for x in (-0.26, 0.30):
            for z, y in ((-0.26, 0.46), (0.22, 0.38)):
                m.tube([(x, r, z), (x, r + y + 0.03, z)], [0.017, 0.014], BARK, seg(m, 7, 4, 3), caps="round", seed=4)
        if lod < 2:
            pot(m, 0.12, -0.10, 0.8, CLAY2, 2, y=r, pattern=1)
            basket(m, -0.08, 0.02, 0.09, 0.07, "fruit", y=r, seed=6)
    with m.at((-0.02, 0, -0.04)):
        w, d, h = 0.30, 0.45, 1.30
        r = block(m, w, d, h, 29, col=ADOBE3, band=(0.80, 0.88), row=1, horn=0.22, lean=0.07)
        with m.at((0, 0, d - 0.010), rx=-0.054):
            portal(m, 0.30, 0.54, 9, roll=0.044)
        with m.at((0, 0.80, d - 0.048), rx=-0.05):
            shield(m, 0.115)
        for x in (-0.12, 0.12):
            with m.at((x, 0.97, d - 0.052)):
                eye(m, 0.06, 0.10, seed=6, bars=False)
        with m.at((0, h + 0.02, d - 0.10)):
            bull(m, (0, 0, 0), 0.62, 3)
        pennant(m, 0, r - 0.03, -0.12, 0.74, 0.30, 0.17)
    # the walk along the front of the left-hand rooms: fat clay pillars and a roof of poles
    for i, x in enumerate((-0.98, -0.66, -0.36)):
        m.lathe([(0.075, -0.02), (0.058, 0.05), (0.050, 0.25), (0.056, 0.38), (0.075, 0.42), (0.075, 0.45)], ADOBE3, seg(m, 14, 8, 5), K_DAUB, lump=0.008, seed=i, crease=70, warp=lambda P, x=x: P + [x, 0, 0.62])
        if lod < 2:
            m.lathe([(0.0555, 0.27), (0.058, 0.33)], WHITE, seg(m, 14, 8, 5), K_DAUB, 1, warp=lambda P, x=x: P + [x, 0, 0.62])
    m.tube([(-1.07, 0.47, 0.62), (-0.66, 0.462, 0.62), (-0.28, 0.47, 0.62)], 0.032, OAK, seg(m, 8, 5, 3), caps="rings", lump=0.1, seed=3)
    for i in range(seg(m, 11, 6, 1)):
        x = -1.03 + i * 0.71 / seg(m, 10, 5, 1)
        m.tube([(x, 0.525, 0.30), (x + 0.006 * math.sin(i * 4), 0.505, 0.72)], 0.018 if lod < 2 else 0.05, ASH if i % 3 else BARK, seg(m, 6, 4, 3), caps="rings", seed=i)
    if lod < 2:
        m.grid(A([[(-1.02, 0.540, 0.66), (-0.62, 0.533, 0.66), (-0.33, 0.540, 0.66)], [(-1.02, 0.555, 0.34), (-0.62, 0.548, 0.34), (-0.33, 0.555, 0.34)]]), A([[(0, 0), (0.8, 0), (1.4, 0)], [(0, 0.7), (0.8, 0.7), (1.4, 0.7)]]), "#c79a58", K_WICKER)
        bench(m, -0.66, 0.50, 0.0, 0.40, 2)
        pot(m, -0.98, 0.46, 0.9, CLAY2, seed=6, pattern=2)
        for x in (-0.80, -0.50):
            peppers(m, x, 0.46, 0.625, 0.14, seed=int(x * 10) + 20)
        ladder(m, (0.42, 0, 0.56), (0.42, 0.90, 0.24), 0.15, 7)
        basket(m, 0.24, 0.70, 0.10, 0.11, "fruit", seed=7)
        logs(m, 0.92, 0.48, 4, 0.36, 0.043, ry=1.57, seed=11)
        plants(m, 1.12, 0.18, 0.12, 9, 8, col="#7d9450", bloom="#e2583a")
    pot(m, 0.62, 0.52, 1.25, CLAY2, seed=2, pattern=3)
    m.meta = dict(smoke=[-0.8, 0.72, -0.2], fire=None, r=1.08, h=1.85)
    return m


def red6(lod):
    """Size 7: a stepped great house of clay in a walled court, horned like a bull."""
    m = Model(lod)
    # the court wall, with a gate between two horned pillars
    R, gap = 1.86, 0.24
    a = np.linspace(gap, TAU - gap, seg(m, 73, 37, 17))
    rows = [(0.085, -0.03), (0.072, 0.06), (0.058, 0.24), (0.050, 0.34), (0.030, 0.375), (0.0, 0.385), (-0.030, 0.375), (-0.050, 0.34), (-0.058, 0.24), (-0.075, 0.0)]
    if lod == 2:
        rows = [rows[i] for i in (0, 3, 5, 7, 9)]
    sq = (np.abs(np.sin(a)) ** 4 + np.abs(np.cos(a)) ** 4) ** (-1 / 4) * 0.93  # squarish, with rounded corners
    wav = 0.035 * np.maximum(0, np.sin(a * 24)) ** 0.5 if lod < 2 else 0 * a  # scalloped along the top
    P = A([np.stack([np.sin(a) * (R * sq + r), y + (wav if 3 <= i <= 6 or lod == 2 else 0 * a), np.cos(a) * (R * sq + r)], -1) for i, (r, y) in enumerate(rows)])
    q = P.reshape(-1, 3)
    C = np.broadcast_to(rgb(ADOBE2), P.shape) * (1 + 0.08 * vnoise(q, 3, 5).reshape(P.shape[:2]))[..., None]
    m.grid(P, np.stack(np.broadcast_arrays(a * R * 2, np.arange(len(rows))[:, None] * 0.2), -1), np.clip(C, 0, 1), K_DAUB, 0, 70)
    y = np.linspace(0.15, 0.27, 3)
    on = lambda b, h, o: np.stack(np.broadcast_arrays(np.sin(b) * (R * np.interp(b, a, sq) + 0.070 - 0.05 * (h - 0.12) + o), h, np.cos(b) * (R * np.interp(b, a, sq) + 0.070 - 0.05 * (h - 0.12) + o)), -1)
    m.grid(on(a[None], y[:, None], 0.0), np.stack(np.broadcast_arrays(a * R, y[:, None]), -1), LIME, K_DAUB, 0, 70)
    for y1 in (0.132, 0.27):
        m.grid(on(a[None], A([[y1], [y1 + 0.018]]), 0.003), np.stack(np.broadcast_arrays(a * R, A([[0], [0.03]])), -1), WHITE, K_DAUB, 1, 70)
    for b in np.linspace(gap + 0.08, TAU - gap - 0.08, 54 if lod < 2 else 27):
        x = np.linspace(-1, 1, 3)
        P = on(b + x * 0.028 * (1 if lod < 2 else 1.6), 0.21 + A([[-1.0], [1.0]]) * (1 - np.abs(x)) * 0.052, 0.006 if lod < 2 else 0.014)
        m.grid(P, P[..., :2] * 2, COAL, K_DAUB, 0, 70)
    if lod < 2:
        for b in np.linspace(gap + 0.07, TAU - gap - 0.07, 58):
            k = R * float(np.interp(b, a, sq))
            m.box((0.105, 0.085, 0.066), ADOBE2, (math.sin(b) * k, 0.405, math.cos(b) * k), (0, b, 0), kind=K_DAUB, bevel=0.3, seed=int(b * 20), wob=0.005)
    g = float(np.interp(gap, a, sq)) * R
    gx, gz = math.sin(gap) * g, math.cos(gap) * g
    for s in (-1, 1):
        with m.at((s * (gx + 0.03), 0, gz)):
            block(m, 0.13, 0.13, 0.92, 31 + s, c=0.05, lean=0.035, col=ADOBE3, horn=0, band=(0.62, 0.78), row=0, lip=0.03, vigas=(0, 0))
            m.lathe([(0.085, 0.90), (0.06, 0.95), (0.075, 1.0), (0.05, 1.07), (0, 1.09)], LIME, seg(m, 12, 7, 5), K_DAUB, crease=60)
    for s in (-1, 1):  # tusks either side of the way in
        t = np.linspace(0, 1, seg(m, 12, 7, 4))
        P = np.stack([s * (gx + 0.24 - 0.13 * np.sin(t * 2.6) ), -0.02 + 0.52 * t ** 1.1, gz + 0.13 + 0.05 * np.sin(t * 3)], 1)
        m.tube(P, 0.082 * (1 - t) ** 0.62 + 0.008, IVORY, seg(m, 13, 8, 5), K_PLAIN, caps="round", crease=80, lump=0.04, seed=4)
    m.tube([(-gx - 0.10, 0.80, gz), (0, 0.775, gz), (gx + 0.10, 0.80, gz)], 0.042, OAK, seg(m, 9, 5, 3), caps="rings", lump=0.1, seed=3)
    bull(m, (0, 0.84, gz), 0.82, 5)
    # three storeys, each smaller than the last
    with m.at((0, 0, -0.18)):
        w, d, h = 0.98, 0.82, 0.66
        r = block(m, w, d, h, 33, band=(0.70, 0.84), row=3, horn=0.18, c=0.14, gap=((-0.3, 0.3),))
        for x in (-0.70, -0.42, 0.42, 0.70):
            with m.at((x, 0.34, d - 0.030)):
                eye(m, 0.11, 0.18, seed=int(x * 10))
        for s in (-1, 1):
            for z in (-0.35, 0.25):
                with m.at((s * (w - 0.030), 0.34, z), ry=s * math.pi / 2):
                    eye(m, 0.11, 0.18, seed=int(z * 10))
        with m.at((0, r - 0.03, -0.10)):
            w2, d2, h2 = 0.64, 0.54, 0.62
            r2 = block(m, w2, d2, h2, 35, col=ADOBE3, band=(0.72, 0.85), row=1, foot=False, horn=0.17, c=0.12)
            with m.at((0, 0, d2 - 0.010), rx=-0.085):
                portal(m, 0.32, 0.46, 11, roll=0.042)
            for x in (-0.40, 0.40):
                with m.at((x, 0.33, d2 - 0.032)):
                    eye(m, seed=int(x * 10))
            for s in (-1, 1):
                with m.at((s * (w2 - 0.03), 0.33, 0.0), ry=s * math.pi / 2):
                    eye(m, seed=8)
            with m.at((0, r2 - 0.03, -0.06)):
                w3, d3, h3 = 0.36, 0.32, 0.66
                r3 = block(m, w3, d3, h3, 37, col=ADOBE, band=(0.74, 0.86), row=0, foot=False, horn=0.26, c=0.09)
                with m.at((0, 0.34, d3 - 0.030), rx=-0.08):
                    shield(m, 0.15)
                for x in (-0.24, 0.24):
                    with m.at((x, 0.30, d3 - 0.030)):
                        eye(m, 0.06, 0.12, seed=3, bars=False)
                pennant(m, 0, r3 - 0.03, 0, 0.78, 0.36, 0.21, r=0.016)
                bull(m, (0, h3 + 0.02, d3 - 0.11), 0.70, 7)
            rug(m, -0.32, h2 + 0.002, d2 - 0.055, 0.20, 0.17, over=0.06)
            rug(m, 0.32, h2 + 0.002, d2 - 0.055, 0.20, 0.17, over=0.06)
            if lod < 2:
                pot(m, 0.46, 0.24, 0.8, CLAY2, 2, y=r2, pattern=1)
        # life on the first terrace
        for s in (-1, 1):
            pennant(m, s * 0.84, r - 0.02, d - 0.18, 0.86, 0.28, 0.17)
            if lod < 2:
                pot(m, s * 0.62, d - 0.20, 1.0, CLAY2, 2 + s, y=r, pattern=2)
        # the great stair up the front
        steps(m, 0, d + 0.66, 0.44, 8, r / 8, 0.092, 41, ADOBE3, wall=True)
        for s in (-1, 1):
            firebowl(m, s * 0.35, d + 0.74, k=1.15)
    if lod < 2:
        oven(m, 1.22, 1.02, 1.15, 6, ry=-0.7)
        bench(m, 0.90, 1.32, -0.6, 0.36, 3)
        logs(m, 1.42, 0.62, 4, 0.36, 0.043, ry=0.1, seed=12)
        awning(m, (-1.52, 0.52, 0.52), (-1.52, 0.52, 1.18), (-1.0, 0.50, 1.24), (-1.0, 0.50, 0.50), 7, 8, 0.05)
        for z in (0.52, 1.18):
            m.tube([(-1.52, -0.02, z), (-1.52, 0.56, z)], 0.018, BARK, seg(m, 7, 4, 3), caps="round")
        basket(m, -1.22, 0.74, 0.11, 0.12, "fruit", seed=2)
        basket(m, -1.30, 1.02, 0.10, 0.11, "grain", seed=5)
        pot(m, -1.10, 1.0, 1.0, CLAY2, seed=5, pattern=2)
        plants(m, 0.62, 1.42, 0.13, 9, 9, col="#7d9450", bloom="#e2583a")
        plants(m, -0.66, 1.44, 0.13, 9, 4, col="#7d9450", bloom="#e2583a")
    m.meta = dict(smoke=[1.22, 0.42, 1.0], fire=None, r=1.65, h=2.5)
    return m


# ---- their hearth and their shrine ----

def redhearth(lod):
    """The Red hearth: a round stage of painted clay, a fire in a bowl on it, and behind the fire their store, a squat round keep."""
    m = Model(lod)
    n = seg(m, 64, 32, 16)
    R, H = 1.10, 0.17
    m.lathe([(R + 0.02, -0.03), (R + 0.015, 0.03), (R, 0.04), (R - 0.004, H - 0.035), (R + 0.012, H - 0.028), (R + 0.012, H - 0.008), (R - 0.010, H + 0.004), (R - 0.09, H + 0.006), (R - 0.10, H - 0.004), (0, H - 0.004)], ADOBE2, n, K_DAUB, crease=40)
    ring = lambda r0, r1, y, col, kind=K_DAUB, tint=0: m.grid(A([np.stack([np.sin(q) * r, q * 0 + y, np.cos(q) * r], -1) for r in (r1, r0) for q in [np.linspace(0, TAU, n + 1)]]), np.stack(np.broadcast_arrays(np.linspace(0, TAU, n + 1)[None] * r1, A([[r1], [r0]])), -1), col, kind, tint)
    ring(0.0, R - 0.10, H, LIME)
    side = np.linspace(0, TAU, n + 1)
    m.grid(A([np.stack([np.sin(side) * (R + 0.004), side * 0 + y, np.cos(side) * (R + 0.004)], -1) for y in (0.045, H - 0.036)]), np.stack(np.broadcast_arrays(side * R, A([[0], [0.1]])), -1), LIME, K_DAUB)
    teeth = 34 if lod < 2 else 17
    for i in range(teeth):  # black points hang round the edge
        q = (i + A([-0.46, 0, 0.46])) / teeth * TAU
        f = A([[H - 0.037] * 3, [H - 0.040, 0.052, H - 0.040]])[::-1]
        m.grid(np.stack(np.broadcast_arrays(np.sin(q) * (R + 0.009), f, np.cos(q) * (R + 0.009)), -1), np.stack(np.broadcast_arrays(q, f), -1), COAL, K_DAUB)
    if lod < 2:  # the floor: rings and rays, and a mark in every field
        for r in (0.34, 0.62, 0.985):
            ring(r - 0.011, r + 0.011, H + 0.003, COAL)
        ring(0.355, 0.40, H + 0.002, WHITE, K_DAUB, 1)

        def mark(P, col, tint=0):
            P = A(P, float)
            V = np.stack([np.sin(P[:, 0]) * P[:, 1], P[:, 0] * 0 + H + 0.004, np.cos(P[:, 0]) * P[:, 1]], -1)
            F = [(0, k, k + 1) for k in range(1, len(P) - 1)]
            up = np.cross(V[1] - V[0], V[2] - V[0])[1]
            m.add(V, [f if up > 0 else f[::-1] for f in F], V[:, [0, 2]] * 2, col, K_DAUB, tint)
        for ring_, r0, r1 in ((14, 0.63, 0.975), (10, 0.41, 0.61)):
            for i in range(ring_):
                q, w = i / ring_ * TAU, TAU / ring_
                mark([(q - 0.012 / r1, r1), (q + 0.012 / r1, r1), (q + 0.012 / r0, r0), (q - 0.012 / r0, r0)], COAL)
                q, k = q + w / 2, i % 4
                mid, h = (r0 + r1) / 2, (r1 - r0) * 0.30
                col, tint = ((WHITE, 1), (COAL, 0))[i % 2]
                if k in (0, 1):
                    mark([(q - w * 0.27, mid - h), (q + w * 0.27, mid - h), (q, mid + h)], col, tint)
                elif k == 2:
                    mark([(q, mid - h), (q + w * 0.20, mid), (q, mid + h), (q - w * 0.20, mid)], col, tint)
                else:
                    for g in (-0.7, 0.1, 0.9):
                        mark([(q - w * 0.26, mid + h * g), (q + w * 0.26, mid + h * g), (q + w * 0.26, mid + h * (g - 0.45)), (q - w * 0.26, mid + h * (g - 0.45))], col, tint)
    # the bowl, and fire in it
    zf = 0.50
    with m.at((0, H, zf)):
        m.lathe([(0.20, 0.0), (0.15, 0.04), (0.17, 0.07), (0.29, 0.13), (0.345, 0.21), (0.350, 0.245), (0.318, 0.250), (0.29, 0.20), (0.18, 0.16), (0, 0.15)], ADOBE2, seg(m, 34, 18, 9), K_DAUB, lump=0.008 if lod < 2 else 0, seed=3, crease=60)
        if lod < 2:
            m.lathe([(0.300, 0.190), (0.2, 0.215), (0, 0.225)], "#4a3b32", 18, K_DAUB)
            k = 16
            for i in range(k):
                q = (i + A([-0.40, 0, 0.40])) / k * TAU
                f, r = A([[0.180, 0.222, 0.180], [0.180, 0.138, 0.180]]), A([[0.332, 0.352, 0.332], [0.332, 0.306, 0.332]])
                m.grid(np.stack(np.broadcast_arrays(np.sin(q) * r, f, np.cos(q) * r), -1), np.stack(np.broadcast_arrays(q, f), -1), LIME if i % 2 else COAL, K_DAUB)
        for i in range(seg(m, 6, 4, 3)):
            a = i / 6 * TAU + 0.2
            p = A([math.sin(a), 0, math.cos(a)])
            m.tube([p * 0.20 + [0, 0.215, 0], p * -0.03 + [0, 0.37 + 0.02 * (i % 2), 0]], [0.036, 0.028], INKY, seg(m, 8, 5, 3), caps="round", lump=0.2, seed=i)
    # the keep at the back
    with m.at((0, H - 0.01, -0.54)):
        w, h = 0.50, 0.78
        r = block(m, w, w, h, 43, c=0.44, lean=0.055, band=(0.66, 0.79), row=1, horn=0, lip=0.16, vigas=(0, 0))
        for i in range(6):  # ivory points round the top
            a = (i + 0.5) / 6 * TAU
            x, z = math.sin(a) * (w - 0.10), math.cos(a) * (w - 0.10)
            m.tube([(x, h - 0.03, z), (x * 1.02, h + 0.07, z * 1.02), (x * 1.07, h + 0.19, z * 1.07)], [0.070, 0.052, 0.008], IVORY, seg(m, 11, 7, 4), K_PLAIN, caps="round", crease=80)
        with m.at((0, 0, w - 0.026), rx=-0.055):
            portal(m, 0.27, 0.44, 5, roll=0.036)
        for s in (-1, 1):
            with m.at((s * 0.355, 0.36, 0.375), ry=s * 0.80, rx=0):
                eye(m, 0.10, 0.16, seed=4 + s)
        with m.at((0, 0.34, -w + 0.028), ry=math.pi):
            eye(m, 0.13, 0.16, seed=7)
        awning(m, (0.26, 0.60, -w + 0.02), (-0.26, 0.60, -w + 0.02), (-0.28, 0.49, -w - 0.17), (0.28, 0.49, -w - 0.17), 7, 6, 0.01, poles=False)
        if lod < 2:
            basket(m, -0.18, 0.06, 0.13, 0.13, "bread", seed=3, y=r)
            pot(m, 0.20, 0.0, 1.2, CLAY2, seed=2, y=r, pattern=1)
            pot(m, 0.02, -0.20, 1.0, CLAY, seed=5, y=r, pattern=2)
    # a clay bench and a banner on each side
    for s in (-1, 1):
        with m.at((s * 0.80, H, 0.08), ry=-s * 0.35):
            m.box((0.17, 0.055, 0.52), ADOBE3, (0, 0.135, 0), kind=K_DAUB, bevel=0.35, seed=8 + s, wob=0.004)
            for z in (-0.17, 0.17):
                m.box((0.13, 0.13, 0.10), ADOBE, (0, 0.055, z), kind=K_DAUB, bevel=0.2, seed=9, wob=0.004)
        with m.at((s * 0.86, H, -0.36)):
            m.lathe([(0.105, -0.01), (0.10, 0.05), (0.082, 0.15), (0.088, 0.175), (0.070, 0.20), (0, 0.205)], ADOBE, seg(m, 14, 8, 5), K_DAUB, crease=60, lump=0.004 if lod < 2 else 0, seed=4)
            pennant(m, 0, 0.17, 0, 1.18, 0.34, 0.2, r=0.019)
            if lod < 2:
                lantern(m, (0, 0.72, 0.05), 1.5, 0.03)
    if lod < 2:
        basket(m, 0.52, -0.02, 0.10, 0.11, "fruit", seed=4, y=H)
        drum(m, 1.24, 0.42, 1.0)
        drum(m, 1.30, 0.16, 0.75)
        oven(m, -1.22, -0.62, 0.95, 3, ry=1.0)
        plants(m, 1.12, -0.72, 0.10, 9, 5, col="#7d9450", bloom="#e2583a")
        plants(m, -1.20, 0.62, 0.10, 9, 8, col="#7d9450", bloom="#e2583a")
    m.meta = dict(smoke=None, fire=[0, H + 0.20, zf], fireSize=0.85, r=1.2, h=1.45)
    return m


def horned(m, x, y, z, reach, up, thick, seed=0, lift=0.0):
    """One great horn growing out of a wall at (x, y, z): out to the side by `reach`, then `up`, ringed, with a dyed tip."""
    s = 1 if x > 0 else -1
    t = np.linspace(0, 1, seg(m, 17, 9, 5))
    P = np.stack([x + s * reach * (np.sin(t * 2.25) - 0.10 * t), y + up * (1 - np.cos(t * 1.9)) / 1.323 + lift * t, z + 0.05 * np.sin(t * 2)], 1)
    r = thick * (1 - t) ** 0.62 + 0.010
    m.tube(P, r, IVORY, seg(m, 14, 8, 5), K_PLAIN, caps="round", lump=0.05, seed=seed, crease=80)
    if m.lod < 2:
        for f0, f1, tip in ((0.12, 0.17, 0), (0.27, 0.31, 0), (0.42, 0.45, 0), (0.80, 1.0, 1)):
            i0 = int(f0 * (len(P) - 1))
            i1 = max(i0 + 1, round(f1 * (len(P) - 1)))
            m.tube(P[i0:i1 + 1], r[i0:i1 + 1] * 1.05, WHITE if tip else "#c08a52", seg(m, 14, 8, 5), K_WOOD, tip, caps="round" if tip else None)
        m.tube([(x - s * 0.05, y - 0.004, z), (x + s * 0.035, y + 0.004, z)], thick * 1.32, ADOBE2, seg(m, 14, 8, 5), K_DAUB, caps="round", lump=0.05, crease=70)


def firebowl(m, x, z, y=0.0, k=1.0):
    """A clay bowl on a foot with a small fire in it."""
    with m.at((x, y, z), s=k):
        m.lathe([(0.075, -0.01), (0.055, 0.03), (0.040, 0.07), (0.060, 0.11), (0.110, 0.17), (0.125, 0.23), (0.118, 0.245), (0.100, 0.232), (0, 0.205)], ADOBE2, seg(m, 16, 9, 6), K_DAUB, crease=60)
        if m.lod < 2:
            b = np.linspace(0, TAU, seg(m, 17, 10, 6))
            m.tube([(math.sin(q) * 0.119, 0.205, math.cos(q) * 0.119) for q in b], 0.011, LIME, seg(m, 6, 4, 3), K_DAUB, caps=None)
            for i in range(6):  # tongues of flame, the tallest in the middle, all drawn a little one way
                q, h = i * 1.35 + 0.4, (0.27, 0.19, 0.15, 0.21, 0.13, 0.17)[i]
                o = 0.050 * min(i, 1)
                P = A([[math.sin(q) * o * (1 - 0.35 * t) + 0.030 * t * t * math.sin(i + 1.0), 0.195 + h * t, math.cos(q) * o * (1 - 0.35 * t) + 0.020 * math.sin(t * 5 + i) * t] for t in np.linspace(0, 1, 6)])
                m.tube(P, [0.024, 0.038, 0.033, 0.021, 0.010, 0.001], ("#ffc561", "#ff9a34", "#ff8428")[i % 3], 7, K_GLOW, caps="round", crease=90)


def sash(m, P, wide, s=1, tail=False):
    """A strip of dyed cloth through the points of P, on edge; a `tail` hangs loose and is cut on the slant."""
    P = A(P, float)
    t, n = np.linspace(0, 1, len(P)), seg(m, 13, 5, 3)
    u = np.linspace(0, 1, n)
    k = np.stack([np.interp(u, t, P[:, i]) for i in range(3)], 1)
    for _ in range(3):
        k[1:-1] = (k[:-2] + 2 * k[1:-1] + k[2:]) / 4
    d = np.gradient(k, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    side = np.cross(d, A([s * 0.75, 0.0, 0.66]))
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    f = np.linspace(-0.5, 0.5, 5 if m.lod == 0 else 3)[:, None, None]
    w = wide * (0.55 + 0.45 * np.clip(u * 5, 0, 1)) * (1 if tail else 0.55 + 0.45 * np.clip((1 - u) * 5, 0, 1))
    Q = k[None] + side[None] * f * w[None, :, None] + A([s * 0.75, 0.0, 0.66]) * (0.008 * np.cos(f * 13 + u[None, :, None] * 9))
    if tail:
        Q[:, -1] += d[-1] * (f[:, 0] * wide * 0.7)
    L = np.linalg.norm(np.diff(k, axis=0), axis=1).sum()
    uv = np.stack(np.broadcast_arrays(u[None] * L * 4, f[..., 0] * wide * 4), -1)
    for fl in (False, True):
        m.grid(Q, uv, DYE, K_CLOTH, 1, 80, flip=fl)


def redshrine(lod):
    """The Red shrine: a steep horned mound of clay that opens like a mouth, with a crystal glowing on its crown."""
    m = Model(lod)
    top = 1.30
    with m.at((0, 0, -0.18)):
        # the skirt of the mound, battlemented, and the mound going up through it
        w, d, h = 0.84, 0.72, 0.62
        r = block(m, w, d, h, 51, c=0.16, lean=0.13, col=ADOBE2, horn=0.20, lip=0.03, vigas=(0, 0), band=(0.60, 0.80), row=1, gap=((-0.45, 0.45),))
        with m.at((0, 0.30, -0.04)):
            block(m, 0.66, 0.56, top - 0.30, 52, c=0.36, lean=0.26, col=ADOBE, horn=0, lip=0.02, vigas=(0, 0), foot=False, teeth=False)
        for s in (-1, 1):
            horned(m, s * 0.42, top - 0.19, -0.04, 0.33, 0.66, 0.105, 3 + s)
        # the seat of the crystal
        with m.at((0, top, -0.04)):
            m.lathe([(0.235, -0.05), (0.225, 0.015), (0.17, 0.04), (0.125, 0.085), (0.155, 0.125), (0.205, 0.150), (0.200, 0.178), (0.12, 0.172), (0, 0.165)], LIME, seg(m, 20, 10, 6), K_DAUB, crease=50)
            if lod < 2:
                m.tube([(0, 0.075, 0), (0, 0.098, 0)], 0.137, WHITE, seg(m, 20, 10, 6), K_WOOD, 1, caps="flat")
        # the eye over the door: a three-cornered frame with a black diamond in it
        with m.at((0, 0.80, 0.440), rx=-math.atan(0.26 / (top - 0.30))):
            T = A([[0, 0.25, 0], [0.165, 0, 0], [-0.165, 0, 0]])
            m.grid(A([[T[2], T[1]], [T[0], T[0]]]) + [0, 0, 0.012], A([[[0, 0], [1, 0]], [[0.5, 1], [0.5, 1]]]), LIME, K_DAUB)
            m.tube([T[0], T[1], T[2], T[0]], 0.026, ADOBE3 if lod < 2 else WHITE, seg(m, 8, 5, 3), K_DAUB if lod < 2 else K_WOOD, 0 if lod < 2 else 1, caps="round", crease=70)
            m.grid(A([[[x, 0.095 + q * 0.070 * (1 - abs(x) / 0.045), 0.020] for x in (-0.045, 0, 0.045)] for q in (-1, 1)]), A([[[0, 0], [0.5, 1], [1, 0]]] * 2), COAL, K_DAUB)
    # the mouth: a dark door between two shoulders, up a stair, under a striped cloth
    z = 0.66
    for s in (-1, 1):
        with m.at((s * 0.40, 0, z - 0.14)):
            block(m, 0.115, 0.24, 0.56, 55 + s, c=0.05, lean=0.05, col=ADOBE, horn=0, lip=0.012, vigas=(0, 0), teeth=False)
    m.box((0.62, 0.24, 0.40), ADOBE3, (0, 0.11, z - 0.20), kind=K_DAUB, bevel=0.06, seed=3)
    with m.at((0, 0.225, z - 0.155)):
        portal(m, 0.36, 0.37, 5, step=False, lamp=False, roll=0.040)
    steps(m, 0, z + 0.26, 0.54, 3, 0.075, 0.105, 61, LIME)
    awning(m, (-0.50, 0.735, z - 0.16), (0.50, 0.735, z - 0.16), (0.53, 0.60, z + 0.20), (-0.53, 0.60, z + 0.20), 9, 5, 0.012, poles=False)
    if lod < 2:
        for s in (-1, 1):
            m.tube([(s * 0.42, 0.50, z + 0.06), (s * 0.49, 0.600, z + 0.17)], 0.013, BARK, 6, caps="round")
            # a red sash from the cloth round the corner, tied in a knot
            knot = A([s * 0.815, 0.50, z - 0.19])
            sash(m, [(s * 0.50, 0.60, z + 0.03), (s * 0.64, 0.47, z - 0.05), knot], 0.075, s)
            sash(m, [knot, (s * 0.885, 0.41, 0.14), (s * 0.875, 0.42, -0.20), (s * 0.835, 0.52, -0.52)], 0.075, s)
            sash(m, [knot, knot + [s * 0.035, -0.12, 0.03], knot + [s * 0.070, -0.27, 0.035]], 0.062, s, tail=True)
            sash(m, [knot, knot + [-s * 0.030, -0.11, 0.045], knot + [-s * 0.045, -0.21, 0.065]], 0.055, s, tail=True)
            with m.at(tuple(knot)):
                m.lathe([(0, 0.044), (0.034, 0.028), (0.046, 0), (0.034, -0.028), (0, -0.044)], DYE, 9, K_CLOTH, tint=1)
    for s in (-1, 1):
        firebowl(m, s * 0.52, z + 0.24)
        firebowl(m, s * 0.98, 0.10, k=0.9)
        firebowl(m, s * 0.80, -1.02, k=0.9)
    if lod < 2:
        basket(m, 0.24, z + 0.42, 0.085, 0.075, "fruit", seed=3)
        pot(m, -0.80, 0.80, 0.85, CLAY2, 2, pattern=1)
        pot(m, -0.94, 0.70, 0.6, CLAY, 4)
        for i, (x, y) in enumerate(((-1.0, 0.44), (1.0, 0.62), (-0.98, -0.60), (1.0, -0.62))):
            plants(m, x, y, 0.09, 10, 5 + i, col="#7d9450", bloom="#e2583a")
    m.meta = dict(smoke=None, fire=None, crystals=[[0, top + 0.42, -0.22, 1.6]], r=1.1, h=1.9)
    return m


CLAY_BUILD = dict(red0=red0, red1=red1, red2=red2, red3=red3, red4=red4, red5=red5, red6=red6, redhearth=redhearth, redshrine=redshrine)
