"""The parts Hearthvale's buildings share: roofs, walls, doors, windows, fences, pots, carved heads. Ours are put
together from them in buildings.py, the Red tribe's in clay.py.
"""
from __future__ import annotations

import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from carpentry import *  # noqa: E402,F403
from carpentry import A, TAU, icosphere, K_CLOTH, K_DAUB, K_FLAG, K_GLOW, K_HIDE, K_PATTERN, K_PLAIN, K_RUNE, K_STONE, K_STRAW, K_WICKER, K_WOOD, Model, arc, mix, outline, rgb, vnoise  # noqa: E402

GOLD, HONEY, OLD, DEEP = "#e6c579", "#c99f55", "#b69a66", "#8f7446"
FRESH, WORN = (GOLD, HONEY), ("#cdae72", "#a98955")
DAUB, DAUB2, EARTH = "#f0d8ae", "#dcbb88", "#ad8a60"
OAK, BARK, ASH, PALE, INKY = "#8a5c36", "#6a4629", "#a87c4e", "#d9b27c", "#3a2415"
ROPE, CLAY, CLAY2, CREAM = "#b08a55", "#bd6a40", "#97502f", "#ead9b4"
GREYS = ("#a39c8f", "#928b80", "#b3ab9b", "#8a8478", "#a69a86")
WHITE = "#ffffff"
HUTTED = "#1d130c"  # indoors, by day


def seg(m, a, b, c):
    return (a, b, c)[m.lod]


# ---- parts of a house ----

def roof(m, L, R, y0, H, n, seed, *, k=0.5, lean=(0.0, 0.0), pal=FRESH, dye=(1,), th=0.062, t1=1.0, hip=0.25, soffit=None, bundle=0.085, brow=0.0):
    """A thatched roof with its eave at radius R: steep at the top, easing out to a wide brim. Returns
    where a point on the slope is, for things that stand on it."""
    def bend(P):
        f = np.clip((P[:, 1] - y0) / H, 0, 1.3)
        d = np.stack([lean[0] * f**1.7, np.zeros(len(P)), lean[1] * f**1.7], 1)
        if brow:  # the brim lifts over the door like an eyebrow
            a = np.arctan2(P[:, 0], P[:, 2])
            d[:, 1] += brow * np.exp(-((a / 0.46) ** 2)) * (1 - np.clip(f, 0, 1)) ** 2.5
        w = vnoise(P, 1.7, seed)[:, None] * 0.022 + vnoise(P, 4.1, seed + 1)[:, None] * 0.008
        return P + d + w * np.stack([np.sin(np.arctan2(P[:, 0], P[:, 2])), 0.7 + 0 * f, np.cos(np.arctan2(P[:, 0], P[:, 2]))], 1) * (1 - np.clip(f, 0, 1) ** 3)[:, None]

    def surf(u, t, off):
        cx, a, _ = outline(L, R, A(u, float))
        t = A(t, float)
        rho, y = R * (1 - t), y0 + H * ((1 - k) * t + k * t * t)
        ny, nr = R, H * ((1 - k) + 2 * k * t)
        d = np.hypot(ny, nr)
        out = rho + nr / d * off
        return np.stack([cx * (1 - hip * t) + np.sin(a) * out, y + ny / d * off, np.cos(a) * out], -1)
    width = lambda t: 4 * L * (1 - hip * t) + TAU * max(R * (1 - t), 0.03)
    m.courses(surf, width, math.hypot(R, H), n, seed, pal, th=th, dye=dye, warp=bend, t1=t1, bundle=bundle)
    if soffit is not None:
        # the underside of the brim, back to the wall
        nu = seg(m, 40, 20, 9)
        cx, a, s = outline(L, R, nu)
        rows = [(soffit, y0 + 0.07 * H), (R * 0.985, y0 + 0.005)]
        P = A([np.stack([cx + np.sin(a) * r, a * 0 + y, np.cos(a) * r], -1) for r, y in rows])
        m.grid(P, np.stack(np.broadcast_arrays(s * 12, A([[0], [0.6]])), -1), "#7d6238", K_STRAW, warp=bend)
        if m.lod == 0:
            for i in range(round((4 * L + TAU * R) / 0.24)):  # rafter ends
                c, b, _ = outline(L, R, A([(i + 0.5) / round((4 * L + TAU * R) / 0.24)]))
                d = A([math.sin(b[0]), 0, math.cos(b[0])])
                p = A([c[0], 0, 0])
                m.tube([p + d * (soffit - 0.03) + [0, y0 + 0.085 * H, 0], p + d * R * 0.95 + [0, y0 - 0.012, 0]], 0.014, BARK, 5, seed=i, warp=bend)
    return lambda u, t, off=0.0: bend(surf(A([u]), A([t]), A([off])))[0]


def wall(m, L, R, h, seed, *, y0=0.0, daub=DAUB, pattern=0, band=(0.50, 0.82), wicker=0.27, posts=(), post_r=0.026):
    """A daubed wall on a woven skirt, with a painted band and timbers sunk into it."""
    nu = seg(m, 60, 22, 9)
    cx, a, s = outline(L, R, nu)
    per = 4 * L + TAU * R
    rep = max(1, round(per * 2))

    def sheet(rows, col, kind, tint=0, uv=None, lump=0.012, shade=None):
        rows = A(rows, float)
        P = np.stack(np.broadcast_arrays(cx + np.sin(a) * rows[:, :1], rows[:, 1:], np.cos(a) * rows[:, :1]), -1)
        q = P.reshape(-1, 3)
        w = (vnoise(q, 5, seed) * lump + vnoise(q, 1.6, seed + 3) * lump * 1.6).reshape(P.shape[:2])
        w[:, -1] = w[:, 0]
        P = P + np.stack([np.sin(a) * w, w * 0, np.cos(a) * w], -1)
        c = rgb(col) * (np.ones((*P.shape[:2], 1)) if shade is None else A(shade)[:, None, None])
        c = np.broadcast_to(c, P.shape) * (1 + 0.07 * vnoise(q, 3, seed + 5).reshape(P.shape[:2]))[..., None]
        if uv is None:
            uv = np.stack(np.broadcast_arrays(s * rep, rows[:, 1:] * 2), -1)
        m.grid(P, uv, np.clip(c, 0, 1), kind, tint)
    top = y0 + h
    if m.lod < 2:
        # the inside, seen while the house is still open to the sky
        P = np.stack(np.broadcast_arrays(cx + np.sin(a) * R * 0.95, A([[y0 - 0.02], [top]]), np.cos(a) * R * 0.95), -1)
        m.grid(P, np.stack(np.broadcast_arrays(s * rep, A([[0], [h * 2]])), -1), "#b28f62", K_DAUB, flip=True)
        sheet([(R * 0.985, y0 - 0.02), (R * 0.99, y0 + h * wicker + 0.02)], "#a8814e", K_WICKER, uv=np.stack(np.broadcast_arrays(s * round(per * 1.7), A([[0], [(h * wicker + 0.04) * 2.4]])), -1), lump=0.006)
        f = np.linspace(wicker, 1, seg(m, 8, 4, 2))
        rows = [(R * 0.985, y0 + h * wicker - 0.004)] + [(R * (1.012 + 0.018 * math.sin(math.pi * x)) + (0.012 if i else 0.008), y0 + h * x) for i, x in enumerate(f)]
        sheet(rows, daub, K_DAUB, shade=[0.62, 0.8] + [1.0] * (len(f) - 1))
        n = round(per / 0.58)
        f = np.linspace(*band, seg(m, 4, 3, 2))
        v0 = 1 - (pattern + 1) / 4
        sheet([(R * (1.012 + 0.018 * math.sin(math.pi * x)) + 0.0165, y0 + h * x) for x in f], daub, K_PATTERN, 1, uv=np.stack(np.broadcast_arrays(s * n, (v0 + 0.008 + 0.234 * np.linspace(0, 1, len(f)))[:, None]), -1))
    else:
        sheet([(R, y0), (R * 1.02, y0 + h * 0.5)], EARTH, K_DAUB)
        sheet([(R * 1.02, y0 + h * 0.5), (R * 1.02, y0 + h * 0.82)], "#dcdcdc", K_DAUB, 1)
        sheet([(R * 1.02, y0 + h * 0.82), (R, top)], daub, K_DAUB)
    if m.lod < 2:
        for i, (px, pa) in enumerate(posts):
            r = R * 1.02 + 0.01
            x, z = px + math.sin(pa) * r, math.cos(pa) * r
            m.tube([(x * 1.01, y0 - 0.03, z * 1.01), (x + math.sin(i * 2.1) * 0.006, y0 + h * 0.55, z), (x * 0.995, top + 0.03, z * 0.995)], [post_r * 1.12, post_r, post_r * 0.92], BARK if i % 3 else OAK, seg(m, 7, 4, 3), caps=None, lump=0.16, seed=seed + i)


def spread(L, R, n, skip=((0.0, 0.0, 0.42),), start=0.5):
    """n places evenly round an outline, leaving gaps (x, angle, half-width) for doors and windows."""
    cx, a, _ = outline(L, R, (np.arange(n) + start) / n)
    out = []
    for x, b in zip(cx, a):
        p = A([x + math.sin(b) * R, math.cos(b) * R])
        if all(np.hypot(*(p - [sx + math.sin(sb) * R, math.cos(sb) * R])) > w for sx, sb, w in skip):
            out.append((float(x), float(b)))
    return out


def footing(m, L, R, seed, y=0.0, size=0.075, skip=0.16):
    """A ring of fieldstones the wall stands on."""
    if m.lod == 2:
        return
    per = 4 * L + TAU * R
    n = round(per / (size * 2.05))
    rnd = np.random.default_rng(seed)
    cx, a, _ = outline(L, R, (np.arange(n) + rnd.uniform(-0.12, 0.12, n)) % n / n)
    for i in range(n):
        x, z = cx[i] + math.sin(a[i]) * (R + 0.025), math.cos(a[i]) * (R + 0.025)
        if abs(x) < skip and z > 0:
            continue
        s = size * rnd.uniform(0.78, 1.18)
        m.rock((x, y + s * 0.28, z), (s * 1.08, s * rnd.uniform(0.66, 0.95), s * 0.72), seed * 37 + i, GREYS[rnd.integers(5)], ry=a[i] + rnd.uniform(-0.2, 0.2), rx=rnd.uniform(-0.15, 0.15), sub=seg(m, 2, 1, 0) if size > 0.09 else 1)


def opening(m, w, h, z=0.012, arch=0.5, lit=1.0):
    """A dark way in, warmly lit from inside at night: `arch` is how much of the width is rounded at the top."""
    n = seg(m, 8, 4, 2)
    x = np.linspace(-1, 1, n + 1)
    top = h - (1 - np.sqrt(np.clip(1 - (np.abs(x) * 0.985) ** 2.4, 0, 1))) * w * arch
    P = A([np.stack([x * w / 2, x * 0, x * 0 + z], -1), np.stack([x * w / 2, top, x * 0 + z], -1)])
    m.grid(P, A([np.stack([x * 0.5 + 0.5, x * 0], -1), np.stack([x * 0.5 + 0.5, x * 0 + lit], -1)]), HUTTED, K_GLOW)


def curtain(m, w, h, z, side=-1, col="#e4e4e4"):
    """A dyed hanging, drawn to one side and tied."""
    nu, nv = seg(m, 14, 5, 1), seg(m, 8, 3, 1)
    u, v = np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1)[:, None]
    tie = np.exp(-(((v - 0.42) / 0.2) ** 2)) * 0.6
    wid = w * (0.62 - 0.30 * tie - 0.06 * (1 - v))
    x = side * (w / 2 - u * wid)
    fold = np.sin(u * 19 + v * 2) * (0.012 + 0.006 * (1 - v))
    P = np.stack(np.broadcast_arrays(x, 0.02 + v * (h - 0.02), z + 0.012 + fold), -1)
    m.grid(P, np.stack(np.broadcast_arrays(u * wid.max() * 2, v * h * 2), -1), col, K_CLOTH, 1, 80, flip=side > 0)
    if m.lod == 0:
        # a cream hem
        P2 = P[:2].copy()
        P2[1] = P2[0] + (P2[1] - P2[0]) * 0.3
        P2[..., 2] += 0.002
        m.grid(P2, np.stack(np.broadcast_arrays(u * wid.max() * 2, v[:2] * 0.1), -1), CREAM, K_CLOTH, 0, 80, flip=side > 0)


def shield(m, r, seed=0):
    """A round hide shield painted with the tribe's sun, hanging in the xy plane and facing +z."""
    n = seg(m, 22, 10, 6)
    a = np.linspace(0, TAU, n + 1)
    rows = [(0, 0.022), (0.5, 0.019), (0.93, 0.008)]
    P = A([np.stack([np.sin(a) * r * q, np.cos(a) * r * q, a * 0 + z], -1) for q, z in rows])
    m.grid(P, A([np.stack([0.5 + np.sin(a) * 0.5 * q, 0.5 + np.cos(a) * 0.5 * q], -1) for q, _ in rows]), "#f1e2bf", K_HIDE, 1, flip=False)
    if m.lod < 2:
        ring = [(math.sin(b) * r * 0.96, math.cos(b) * r * 0.96, 0.004) for b in a]
        m.tube(ring, r * 0.075, OAK, seg(m, 6, 4, 3), caps=None)


def lantern(m, pos, s=1.0, drop=0.07):
    """A gourd lantern on a cord."""
    if m.lod == 2:
        return
    x, y, z = pos
    if m.lod == 0:
        m.tube([(x, y, z), (x, y - drop, z)], 0.0035, ROPE, 4, caps=None)
    with m.at((x, y - drop - 0.062 * s, z)):
        m.lathe([(0.012 * s, 0), (0.030 * s, 0.014 * s), (0.034 * s, 0.03 * s), (0.024 * s, 0.05 * s), (0.011 * s, 0.06 * s)], "#d98b3c", seg(m, 10, 6, 4), K_GLOW, uvrep=1)
        m.lathe([(0.014 * s, 0.056 * s), (0.016 * s, 0.064 * s), (0, 0.07 * s)], INKY, seg(m, 8, 5, 4), K_PLAIN)


def pennant(m, x, y, z, h, w=0.24, fh=0.14, col="#f4f4f4", r=0.012):
    """A pole with the tribe's flag flying from it."""
    m.tube([(x, y, z), (x + 0.004, y + h * 0.5, z), (x, y + h, z)], [r * 1.25, r * 1.05, r * 0.8], BARK, seg(m, 6, 4, 3), caps="round" if m.lod == 0 else None, seed=3)
    if m.lod < 2:
        with m.at((x, y + h, z)):
            m.lathe([(0, 0.05), (r * 1.7, 0.028), (r * 1.4, 0.0), (r * 0.7, -0.01)][::-1], WHITE, seg(m, 8, 5, 4), K_WOOD, 1)
    n, k = seg(m, 10, 6, 3), seg(m, 4, 2, 1)
    u, v = np.linspace(0, 1, n + 1), np.linspace(0, 1, k + 1)[:, None]
    tail = 1 - 0.16 * u**2
    P = np.stack(np.broadcast_arrays(x + r * 0.6 + u * w, y + h - 0.02 - fh + (0.5 + (v - 0.5) * tail) * fh, z + u * 0), -1)
    uv = np.stack(np.broadcast_arrays(u, v), -1)
    m.grid(P, uv, col, K_FLAG, 1, 80)
    m.grid(P, uv, A(rgb(col)) * 0.9, K_FLAG, 1, 80, flip=True)


def slab(m, a, b, down, n, seed, pal=FRESH, dye=(), th=0.05, sag=0.02, bundle=0.075, shag=1.0):
    """A flat stretch of thatch hanging from the ridge a–b, `down` its slope."""
    a, b, down = A(a, float), A(b, float), A(down, float)
    N = np.cross(b - a, -down)
    N /= np.linalg.norm(N)
    W, S = float(np.linalg.norm(b - a)), float(np.linalg.norm(down))
    e = min(0.14, 0.035 / W)

    def surf(u, t, off):
        u, t = A(u, float), A(t, float)
        # rounded over at the gable ends
        k = np.clip(np.minimum(u, 1 - u) / e, 0, 1)
        off = A(off) * np.sqrt(k * (2 - k)) - (1 - k) * 0.02
        dip = -sag * 4 * u * (1 - u) + 0.006 * np.sin(u * 23 + seed)
        return a + (b - a) * u[..., None] + down * (1 - t)[..., None] + N * (off + dip)[..., None]
    m.courses(surf, lambda t: W, S, n, seed, pal, closed=False, th=th, dye=dye, bundle=bundle, shag=shag)
    # its underside and thickness
    k = seg(m, 8, 4, 1)
    u = np.linspace(0.01, 0.99, k + 1)
    P = A([surf(u, u * 0 + t, u * 0 - 0.012) for t in (0.01, 0.99)])
    m.grid(P, np.stack(np.broadcast_arrays(u * W * 2, A([[0], [S * 2]])), -1), "#7d6238", K_STRAW, flip=True)


def shed(m, w, ridge, front, back, post_z=0.36, *, seed=1, n=4, dye=(0,), bays=2, r=0.045, sag=0.03):
    """An open shed under a thatched ridge roof. `front` and `back` are the eaves, (z, height); posts stand at ±post_z."""
    rz, ry = 0.0, ridge
    under = lambda z: ry - (ry - (front if z > 0 else back)[1]) * abs(z) / abs((front if z > 0 else back)[0]) - 0.055
    s6 = seg(m, 9, 5, 3)
    for i in range(bays + 1):
        x = (i / bays * 2 - 1) * (w - 0.16)
        for z in (post_z, -post_z):
            y = under(z)
            m.tube([(x * 1.02, -0.03, z * 1.02), (x * 1.005, y * 0.5, z), (x, y, z)], [r * 1.12, r, r * 0.8], OAK, s6, caps="round", lump=0.14, seed=seed + i * 2 + (z > 0))
            if m.lod < 2:
                for sx in (-1, 1):
                    if abs(x + sx * 0.18) < w - 0.1:
                        m.tube([(x, y - 0.20, z), (x + sx * 0.17, y - 0.01, z)], r * 0.42, ASH, seg(m, 6, 4, 3), caps=None)
        if m.lod < 2:  # tie beam and king post
            y = under(post_z) - 0.01
            m.tube([(x, y, post_z + 0.10), (x, y - 0.006, 0), (x, y, -post_z - 0.10)], r * 0.62, ASH, seg(m, 7, 5, 3), caps="rings", seed=seed + i)
            m.tube([(x, y, 0), (x, ry - 0.05, 0)], r * 0.55, ASH, seg(m, 7, 4, 3), caps=None)
    for z in (post_z, -post_z):
        y = under(z) + 0.012
        m.tube([(-w * 0.99, y + 0.008, z), (0, y - 0.008, z), (w * 0.99, y + 0.008, z)], r * 0.68, ASH, seg(m, 8, 5, 3), caps="rings", seed=seed + 7)
    slab(m, (-w, ry, 0), (w, ry, 0), (0, front[1] - ry, front[0]), n, seed + 11, dye=dye, th=0.055, sag=sag)
    slab(m, (w, ry, 0), (-w, ry, 0), (0, back[1] - ry, back[0]), n, seed + 12, dye=dye, th=0.055, sag=sag)
    # the ridge: a fat bound roll, with crossed barge poles at each end
    y = ry + 0.018
    m.tube([(-w * 1.015, y + 0.012, 0), (-w * 0.5, y - sag * 0.7, 0), (0, y - sag, 0), (w * 0.5, y - sag * 0.7, 0), (w * 1.015, y + 0.012, 0)], [0.050, 0.056, 0.058, 0.056, 0.050], "#c9a659", seg(m, 11, 7, 4), K_STRAW, caps="flat", lump=0.06, seed=seed)
    if m.lod < 2:
        for i in range(7 if m.lod == 0 else 4):
            x = (i / (6 if m.lod == 0 else 3) * 2 - 1) * w * 0.86
            dy = -sag * (1 - (x / w) ** 2)
            m.tube([(x + math.sin(b) * 0.012, y + dy + math.cos(b) * 0.061, math.sin(b) * 0.061) for b in np.linspace(0, TAU, seg(m, 11, 7, 5))], 0.010, WHITE if i % 3 == 0 else ROPE, 5, K_CLOTH if i % 3 == 0 else K_WOOD, 1 if i % 3 == 0 else 0, caps=None)
        for sx in (-1, 1):
            for z1, y1 in (front, back):
                d = A([0, ry - y1, -z1], float)
                a0 = A([sx * w * 0.985, y1 + 0.05, z1 * 0.985])
                m.tube([a0, a0 + d * 0.98, a0 + d * 1.24], [0.020, 0.022, 0.014], ASH, seg(m, 7, 4, 3), caps="round", seed=seed + 3)


def door(m, w=0.27, h=0.53, *, seed=1, hood=False, side=-1, sun=0.075, step=True):
    """Bent-timber doorway standing proud of the wall, in the xy plane at z = 0 and facing +z."""
    opening(m, w, h, 0.016)
    if m.lod == 2:
        return
    s6 = seg(m, 9, 5, 3)
    for s in (-1, 1):
        x = s * (w / 2 + 0.022)
        m.tube([(x * 1.2, -0.03, 0.055), (x * 1.06, h * 0.45, 0.046), (x * 0.99, h + 0.06, 0.034)], [0.041, 0.034, 0.030], OAK, s6, caps="round", lump=0.14, seed=seed + s)
        if m.lod == 0:
            for f, r in ((0.32, 0.0405), (0.38, 0.040), (0.80, 0.0365)):
                c = A([x * (1.2 - 0.21 * f), h * f, 0.055 - 0.02 * f])
                m.tube([c - [0, 0.012, 0], c + [0, 0.012, 0]], r, WHITE if f != 0.38 else CREAM, 9, K_WOOD, 1 if f != 0.38 else 0, caps="flat")
    m.tube([(-w * 0.98, h + 0.045, 0.052), (-w * 0.6, h + 0.024, 0.05), (0, h + 0.034, 0.05), (w * 0.6, h + 0.024, 0.05), (w * 0.98, h + 0.045, 0.052)], [0.024, 0.033, 0.036, 0.033, 0.024], ASH, s6, caps="rings", lump=0.12, seed=seed + 5)
    curtain(m, w, h * 0.97, 0.022, side)
    if sun:
        with m.at((0, h + 0.05 + sun * 0.9, 0.05), rx=-0.12):
            shield(m, sun)
    if m.lod == 0:
        for s in (-1, 1):  # lashings where the timbers cross
            for d in (-0.014, 0, 0.014):
                x = s * (w / 2 + 0.02)
                ring = [(x + math.sin(b) * 0.042, h + 0.03 + d + math.sin(b) * s * 0.012, 0.046 + math.cos(b) * 0.042) for b in np.linspace(0, TAU, 9)]
                m.tube(ring, 0.0075, ROPE, 4, caps=None)
    lantern(m, (-side * w * 0.86, h + 0.03, 0.08), 1.0, 0.05)
    if step:
        m.rock((0, 0.012, 0.13), (0.19, 0.035, 0.085), seed + 9, GREYS[0], flat=0.45)
        if m.lod == 0:
            m.rock((0.05, 0.004, 0.27), (0.12, 0.024, 0.07), seed + 10, GREYS[2], ry=0.4, flat=0.45)
    if hood:
        d, hh = 0.36, h + 0.13
        for s in (-1, 1):
            post(m, s * (w * 0.5 + 0.13), d, hh - 0.02, seed + s * 3, lean=s * 0.03)
            m.tube([(s * (w * 0.5 + 0.13), hh, 0.0), (s * (w * 0.5 + 0.13), hh - 0.005, d + 0.09)], 0.02, OAK, s6, caps="rings", seed=seed + s)
        top = hh + 0.17
        m.tube([(0, top, -0.05), (0, top + 0.01, d + 0.12)], 0.021, OAK, s6, caps="rings", seed=seed)
        for s in (-1, 1):
            x = w * 0.5 + 0.22
            fr, bk = (0, top + 0.02, d + 0.08), (0, top + 0.02, -0.06)
            slab(m, *((fr, bk) if s > 0 else (bk, fr)), (s * x, -0.235, 0), 2, seed + 20 + s, dye=(0,), th=0.045, sag=0.006)
        if m.lod == 0:
            m.tube([(0, hh - 0.01, d + 0.045), (0, top, d + 0.045)], 0.016, OAK, 6, caps=None)
        m.tube([(-(w * 0.5 + 0.17), hh + 0.01, d + 0.045), (w * 0.5 + 0.17, hh + 0.01, d + 0.045)], 0.019, ASH, s6, caps="rings", seed=seed + 2)
        if m.lod == 0:
            for i in range(5):  # feathers and beads along the beam
                x = (i - 2) * w * 0.24
                m.tube([(x, hh, d + 0.066), (x, hh - 0.045, d + 0.068)], 0.003, ROPE, 3, caps=None)
                m.tube([(x, hh - 0.04, d + 0.068), (x + 0.004, hh - 0.075, d + 0.07), (x, hh - 0.12, d + 0.068)], [0.004, 0.013, 0.002], WHITE if i % 2 == 0 else CREAM, 5, K_CLOTH, 1 if i % 2 == 0 else 0, caps=None, flat=0.35)


def post(m, x, z, h, seed=0, r=0.032, lean=0.0, y0=-0.03, bands=(0.62, 0.7, 0.93)):
    """A carved, painted post."""
    n = seg(m, 9, 5, 3)
    p = lambda f: A([x + lean * f, y0 + (h - y0) * f, z])
    m.tube([p(0), p(0.4), p(1)], [r * 1.18, r, r * 0.9], OAK, n, caps="round", lump=0.12, seed=seed)
    if m.lod < 2:
        for i, f in enumerate(bands[:3 if m.lod == 0 else 2]):
            c, k = p(f), 1 if i != 1 else 0
            m.tube([c - [0, 0.016, 0], c + [0, 0.016, 0]], r * 1.16, WHITE if k else CREAM, n, K_WOOD, k)


def window(m, w=0.15, h=0.15, seed=1, shutter=1):
    """A small lit window in the xy plane, facing +z, its middle at the origin."""
    with m.at((0, -h / 2, 0)):
        opening(m, w, h, 0.012, 0.18)
    if m.lod == 2:
        return
    n = seg(m, 7, 4, 3)
    for s in (-1, 1):
        m.tube([(s * w / 2, -h * 0.62, 0.02), (s * w / 2 * 0.97, h * 0.62, 0.02)], 0.017, OAK, n, caps="round", lump=0.15, seed=seed + s)
        m.tube([(-w * 0.72, s * h / 2, 0.026), (0, s * h / 2 + 0.005, 0.03), (w * 0.72, s * h / 2, 0.026)], 0.017, OAK, n, caps="rings", seed=seed + s + 4)
    if m.lod == 0:
        for d in (-0.17, 0.17):
            m.tube([(d * w, -h / 2, 0.016), (d * w * 0.9, h / 2, 0.016)], 0.006, BARK, 5, caps=None)
        m.tube([(-w / 2, 0.01, 0.018), (w / 2, -0.004, 0.018)], 0.006, BARK, 5, caps=None)
    if shutter:
        with m.at((shutter * (w / 2 + 0.015), 0, 0.03), ry=-shutter * 0.5):
            for i in range(3 if m.lod == 0 else 1):
                pw = w * 0.31 if m.lod == 0 else w * 0.95
                m.box((pw, h * (0.97 + 0.04 * (i % 2)), 0.014), "#e8e8e8", (shutter * (0.03 + (i + 0.5 if m.lod == 0 else 1.5) * w * 0.32), 0, 0), kind=K_WOOD, tint=1, seed=seed + i, wob=0.003)


def crown(m, at, r=0.075, flag=True, seed=1, straw=HONEY, pole=0.42):
    """Where the thatch is gathered: a bound top knot, crossed rafter tips, a painted finial and a flag."""
    x, y, z = at
    n = seg(m, 14, 8, 5)
    with m.at((x, y, z)):
        if m.lod < 2:
            m.lathe([(r * 1.5, -0.075), (r * 1.1, -0.015), (r * 0.78, 0.045), (r * 1.02, 0.10), (r * 0.6, 0.118), (0, 0.10)], straw, n, K_STRAW, lump=0.012, seed=seed)
        if m.lod == 0:
            for d in (0.026, 0.042, 0.058):
                m.tube([(math.sin(b) * r * 0.86, d, math.cos(b) * r * 0.86) for b in np.linspace(0, TAU, 13)], 0.0105, ROPE, 5, caps=None)
            for i in range(5):
                b = i * TAU / 5 + 0.4
                m.tube([(math.sin(b) * 0.02, 0.03, math.cos(b) * 0.02), (math.sin(b) * 0.075, 0.17 + 0.03 * (i % 2), math.cos(b) * 0.075)], [0.011, 0.008], BARK, 5, caps="round", seed=i)
        m.lathe([(0.03, 0.05), (0.034, 0.10), (0.022, 0.125), (0.040, 0.155), (0.034, 0.185), (0.012, 0.205), (0.0, 0.24)], WHITE, seg(m, 10, 6, 4), K_WOOD, 1)
        if flag:
            pennant(m, 0, 0.18, 0, pole, 0.25, 0.145)



# ---- straight-walled houses and their saddle roofs ----

def plan(m, w, d, c, step=0.12, k=None):
    """Round a rectangle 2w by 2d with corners of radius c, from the middle of the front (+z) towards +x: the centres its
    outline swings round (x, z), the way it faces (angle) and the share of the way."""
    k = k or seg(m, 5, 3, 1)
    a_, b_ = w - c, d - c
    n = lambda L: 1 if m.lod == 2 else max(1, round(L / (step if m.lod == 0 else step * 2.5)))
    keys = [((0, b_), (a_, b_), 0, 0, n(a_)), ((a_, b_), (a_, b_), 0, 1, k), ((a_, b_), (a_, -b_), 1, 1, n(2 * b_)), ((a_, -b_), (a_, -b_), 1, 2, k), ((a_, -b_), (-a_, -b_), 2, 2, n(2 * a_)),
            ((-a_, -b_), (-a_, -b_), 2, 3, k), ((-a_, -b_), (-a_, b_), 3, 3, n(2 * b_)), ((-a_, b_), (-a_, b_), 3, 4, k), ((-a_, b_), (0, b_), 4, 4, n(a_))]
    C, B, S, at = [], [], [], 0.0
    for i, (p, q, b0, b1, j) in enumerate(keys):
        t = np.linspace(0, 1, j + 1)[(1 if i else 0):]
        L = math.dist(p, q) + abs(b1 - b0) * c * math.pi / 2
        C.append(A(p, float) * (1 - t[:, None]) + A(q, float) * t[:, None])
        B.append((b0 + (b1 - b0) * t) * math.pi / 2)
        S.append(at + t * L)
        at += L
    C, B, S = np.concatenate(C), np.concatenate(B), np.concatenate(S)
    return C[:, 0], C[:, 1], B, S / at, at


def ringed(m, shape, c, rows, col, kind, tint=0, uv=None, lump=0.0, seed=0, shade=None, flip=False, crease=50.0):
    """A band of wall round a `plan`, through rows of (how far out from the line, height)."""
    cx, cz, a, s, per = shape
    rows = A(rows, float)
    r = c + rows[:, :1]
    P = np.stack(np.broadcast_arrays(cx + np.sin(a) * r, rows[:, 1:], cz + np.cos(a) * r), -1)
    q = P.reshape(-1, 3)
    C = np.broadcast_to(rgb(col), P.shape) * (np.ones((len(rows), 1, 1)) if shade is None else A(shade, float)[:, None, None])
    if m.lod < 2:
        C = C * (1 + 0.07 * vnoise(q, 3, seed + 5).reshape(P.shape[:2]))[..., None]
    if lump:
        e = ((vnoise(q, 5, seed) + vnoise(q, 1.6, seed + 3) * 1.6) * lump).reshape(P.shape[:2])
        e[:, -1] = e[:, 0]
        P = P + np.stack([np.sin(a) * e, e * 0, np.cos(a) * e], -1)
    if uv is None:
        uv = np.stack(np.broadcast_arrays(s * max(1, round(per * 2)), rows[:, 1:] * 2), -1)
    m.grid(P, uv, np.clip(C, 0, 1), kind, tint, crease, flip=flip)


def walling(m, w, d, h, seed, *, c=0.05, daub=DAUB, pattern=0, band=(0.50, 0.82), wicker=0.27, posts=(), post_r=0.028):
    """Daubed walls round a rectangle, like `wall`: a woven skirt, a painted band, and timbers sunk in at `posts` (x, z)."""
    S = plan(m, w, d, c)
    s, per = S[3], S[4]
    if m.lod == 2:
        ringed(m, S, c, [(0, 0), (0.01, h * 0.5)], EARTH, K_DAUB)
        ringed(m, S, c, [(0.01, h * 0.5), (0.01, h * 0.82)], "#dcdcdc", K_DAUB, 1)
        ringed(m, S, c, [(0.01, h * 0.82), (0, h)], daub, K_DAUB)
        return
    ringed(m, S, c, [(-0.03, -0.02), (-0.03, h)], "#b28f62", K_DAUB, flip=True)
    ringed(m, S, c, [(-0.008, -0.02), (-0.005, h * wicker + 0.02)], "#a8814e", K_WICKER, uv=np.stack(np.broadcast_arrays(s * round(per * 1.7), A([[0], [(h * wicker + 0.04) * 2.4]])), -1), lump=0.004, seed=seed)
    f = np.linspace(wicker, 1, seg(m, 8, 4, 2))
    bow = lambda x: 0.012 + 0.010 * math.sin(math.pi * x)
    ringed(m, S, c, [(-0.006, h * wicker - 0.004)] + [(bow(x), h * x) for x in f], daub, K_DAUB, lump=0.008, seed=seed, shade=[0.62, 0.8] + [1.0] * (len(f) - 1))
    f = np.linspace(*band, seg(m, 4, 3, 2))
    v0 = 1 - (pattern + 1) / 4
    ringed(m, S, c, [(bow(x) + 0.005, h * x) for x in f], daub, K_PATTERN, 1, np.stack(np.broadcast_arrays(s * round(per / 0.58), (v0 + 0.008 + 0.234 * np.linspace(0, 1, len(f)))[:, None]), -1), 0.008, seed)
    for i, (x, z) in enumerate(posts):
        m.tube([(x * 1.01, -0.03, z * 1.01), (x + math.sin(i * 2.1) * 0.006, h * 0.55, z), (x, h + 0.03, z)], [post_r * 1.12, post_r, post_r * 0.92], BARK if i % 3 else OAK, seg(m, 7, 4, 3), caps=None, lump=0.16, seed=seed + i)


def footed(m, w, d, seed, size=0.07, skip=0.17):
    """Fieldstones round the foot of a straight-walled house, leaving the front door clear."""
    if m.lod == 2:
        return
    rnd = np.random.default_rng(seed)
    cx, cz, a, s, per = plan(m, w, d, 0.05, 0.02, 4)
    n = round(per / (size * 2.05))
    at = (np.arange(n) + rnd.uniform(-0.12, 0.12, n)) / n
    for i, q in enumerate(at % 1):
        b = float(np.interp(q, s, a))
        x, z = float(np.interp(q, s, cx)) + math.sin(b) * 0.075, float(np.interp(q, s, cz)) + math.cos(b) * 0.075
        if abs(x) < skip and z > 0:
            continue
        k = size * rnd.uniform(0.78, 1.18)
        m.rock((x, k * 0.28, z), (k * 1.08, k * rnd.uniform(0.66, 0.95), k * 0.72), seed * 37 + i, GREYS[rnd.integers(5)], ry=b + rnd.uniform(-0.2, 0.2), rx=rnd.uniform(-0.15, 0.15), sub=1)


def saddle(m, L, W, wall_at, H, n, seed, *, up=0.18, out=0.16, k=0.35, lift=0.03, pal=FRESH, dye=(1,), th=0.06, bundle=0.085, tips=0.24, sides=(1, -1), ridge=True, ends=(1, -1)):
    """
    A steep thatched roof whose ridge runs along x and sweeps up at both ends, flying out beyond the eaves. Its eaves are
    2L long and 2W apart, and it rests on walls at `wall_at` = (half depth, height). `ends` are the gables left open to view, with
    painted barge boards that cross in horns. Returns where a point on it is: at(f, t, off, side), f −1..1 along and t 0..1 up.
    """
    tw = 1 - wall_at[0] / W
    y0 = wall_at[1] - H * ((1 - k) * tw + k * tw * tw) + 0.012

    def at(f, t, off=0.0, side=1):
        f, t, off = np.broadcast_arrays(A(f, float), A(t, float), A(off, float))
        q, af = np.clip(t, 0, None), np.abs(f)
        half = L + out * q**1.4
        nz = H * ((1 - k) + 2 * k * q)
        g = np.hypot(W, nz)
        e = np.clip((1 - af) * half / 0.05, 0, 1)
        o = off * np.sqrt(e * (2 - e)) - (1 - e) * 0.012
        sway = 0.010 * np.sin(f * 5 + seed) * (1 - q)
        return np.stack([f * half, y0 + H * ((1 - k) * t + k * t * t) + up * af**2.6 * q**1.1 + lift * af**3 + W / g * o + sway, side * (W * (1 - t) + nz / g * o)], -1)
    for s in sides:
        m.courses(lambda u, t, off: at((A(u) * 2 - 1) * s, t, off, s), lambda t: 2 * (L + out * max(t, 0) ** 1.4), math.hypot(W, H), n, seed + s, pal, closed=False, th=th, dye=dye, bundle=bundle)
        f = np.linspace(-1, 1, seg(m, 12, 6, 3)) * s
        P = A([at(f, t, -0.014, s) for t in np.linspace(0.01, 0.99, seg(m, 5, 3, 2))])
        m.grid(P, np.stack(np.broadcast_arrays(f * L * 2, np.linspace(0, math.hypot(W, H) * 2, len(P))[:, None]), -1), "#7d6238", K_STRAW, flip=True)
        if m.lod < 2:  # purlins poking out under the thatch
            for i, t in enumerate((0.10, 0.52)):
                m.tube(at(np.linspace(-0.975, 0.975, 7), t, -0.045, s), 0.019, ASH, seg(m, 6, 4, 3), caps="rings", seed=seed + i)
    if ridge:
        f = np.linspace(-1.02, 1.02, seg(m, 13, 7, 4))
        R = at(f, 1.0)
        R[:, 1] += 0.022
        m.tube(R, np.where(np.abs(f) > 1, 0.052, 0.064), HONEY if pal == FRESH else "#b8985f", seg(m, 11, 7, 4), K_STRAW, caps="flat", lump=0.10, seed=seed)
        if m.lod == 0:
            for i in range(9):
                g = (i - 4) / 4 * 0.86
                c = at(g, 1.0) + [0, 0.022, 0]
                m.tube([(c[0], c[1] + math.cos(b) * 0.071, math.sin(b) * 0.071) for b in np.linspace(0, TAU, 11)], 0.0105, WHITE if i % 4 == 0 else ROPE, 5, K_CLOTH if i % 4 == 0 else K_WOOD, 1 if i % 4 == 0 else 0, caps=None)
    for e in ends:  # barge boards up the verges, crossing at the top
        for s in sides:
            t = np.linspace(-0.03, 1.0, seg(m, 9, 5, 2))
            P = at(e, t, 0.0, s) + [e * 0.018, 0.006, 0]
            d = P[-1] - P[-2]
            d /= np.linalg.norm(d)
            q = [P[-1] + d * tips * 0.5 + [e * 0.02, tips * 0.06, 0], P[-1] + d * tips * 0.9 + [e * 0.05, tips * 0.28, 0]] if tips else []
            P = np.concatenate([P, A(q).reshape(-1, 3)])
            r = np.full(len(P), 0.030)
            if tips:
                r[-2:] = 0.026, 0.012
            m.tube(P, r, OAK, seg(m, 8, 5, 3), caps="round", lump=0.08, seed=seed + e + s, flat=0.62)
            if tips and m.lod < 2:  # dyed tips
                m.tube([P[-2] * 0.6 + P[-1] * 0.4, P[-1] * 0.93 + P[-2] * 0.07], [0.0225, 0.0150], WHITE, seg(m, 8, 5, 3), K_WOOD, 1, flat=0.66)
            if m.lod == 0:  # painted bands
                for g in (0.22, 0.27, 0.62):
                    c = at(e, g, 0.0, s) + [e * 0.018, 0.006, 0]
                    c2 = at(e, g + 0.022, 0.0, s) + [e * 0.018, 0.006, 0]
                    m.tube([c, c2], 0.0335, WHITE if g != 0.27 else CREAM, 8, K_WOOD, 1 if g != 0.27 else 0, caps=None, flat=0.64)
    return at


def gable(m, at, x, wall_at, L, out, W, seed, side=1, planks=None, sun=0.0, loft=0.0):
    """Close the end of a `saddle` roof at x: painted planks up to the thatch, a tie beam, perhaps a sun or a small loft window."""
    half = wall_at[0]

    def top(z):
        t = 1 - abs(z) / W
        return float(at(abs(x) / (L + out * t**1.4), t, -0.03)[1])
    h, e = wall_at[1], 1 if side > 0 else -1
    if m.lod == 2:
        V = A([(x, h - 0.02, half * e), (x, h - 0.02, -half * e), (x, top(0), 0)])
        m.add(V, [(0, 1, 2)], V[:, [2, 1]] * 2, ASH, K_WOOD)
        return
    n = planks or seg(m, 11, 7, 3)
    pw = 2 * half / n
    rnd = np.random.default_rng(seed)
    for i in range(n):
        z = -half + (i + 0.5) * pw
        y = min(top(abs(z) - pw * 0.3 if abs(z) > pw * 0.3 else 0), top(z)) - 0.004
        if y - h < 0.03:
            continue
        col = (PALE, "#b58a58", "#c79a63", ASH)[rnd.integers(4)]
        m.box((0.020, y - h + 0.05, pw * 0.95), col, (x + e * rnd.uniform(-0.003, 0.003), (y + h - 0.05) / 2, z), seed=seed + i, wob=0.004, bevel=0.2)
    m.tube([(x + e * 0.022, h - 0.005, -half - 0.12), (x + e * 0.026, h + 0.004, 0), (x + e * 0.022, h - 0.005, half + 0.12)], 0.032, OAK, seg(m, 8, 5, 3), caps="rings", lump=0.1, seed=seed)
    with m.at((x + e * 0.022, 0, 0), ry=e * math.pi / 2):
        if loft:
            with m.at((0, h + 0.05 + loft * 0.62, 0)):
                window(m, loft * 0.8, loft, seed=seed, shutter=0)
        if sun:
            with m.at((0, h + (0.10 if not loft else 0.14 + loft) + sun, 0.004)):
                shield(m, sun)


# ---- things people leave about ----

def pot(m, x, z, s=1.0, col=CLAY, seed=0, y=0.0, pattern=0):
    n = seg(m, 18, 9, 5)
    with m.at((x, y, z), ry=seed, s=s):
        prof = [(0.0, 0), (0.05, 0.0), (0.078, 0.035), (0.09, 0.08), (0.082, 0.118), (0.056, 0.146), (0.043, 0.158), (0.047, 0.172), (0.058, 0.182), (0.054, 0.188), (0.042, 0.18), (0.034, 0.15), (0.0, 0.12)]
        m.lathe(prof if m.lod == 0 else prof[1:10:2], lambda P: np.where((np.hypot(P[..., 0], P[..., 2]) < 0.045)[..., None] & (P[..., 1:2] < 0.179) & (P[..., 1:2] > 0.1), rgb(INKY), rgb(col)), n, K_DAUB, uvrep=2)
        if m.lod == 0:
            a = np.linspace(0, TAU, n + 1)
            v0 = 1 - (pattern + 1) / 4
            rows = [(0.0912, 0.078), (0.0885, 0.1), (0.0835, 0.1195)]
            m.grid(A([np.stack([np.sin(a) * r, a * 0 + y_, np.cos(a) * r], -1) for r, y_ in rows]), A([np.stack([a / TAU * 3, a * 0 + v0 + 0.01 + 0.23 * i / 2], -1) for i in range(3)]), col, K_PATTERN, 0)


def basket(m, x, z, r=0.1, h=0.1, fill=None, y=0.0, seed=0):
    """A woven basket, perhaps full of something: 'fruit', 'grain', 'fish' or 'bread'."""
    n = seg(m, 18, 9, 6)
    with m.at((x, y, z), ry=seed):
        a = np.linspace(0, TAU, n + 1)
        rows = [(0.78, 0), (0.95, 0.5), (1.04, 1.0)]
        P = A([np.stack([np.sin(a) * r * q, a * 0 + h * t, np.cos(a) * r * q], -1) for q, t in rows])
        m.grid(P, np.stack(np.broadcast_arrays(a / TAU * 2, A([[0], [0.35], [0.7]]) * h / 0.1), -1), "#c79a58", K_WICKER)
        ring = [(math.sin(b) * r * 1.04, h, math.cos(b) * r * 1.04) for b in a]
        m.tube(ring, 0.011, "#a8783e", seg(m, 6, 4, 3), caps=None)
        m.lathe([(r * 0.98, h * 0.86), (r * 0.7, h * 0.95), (0, h * 1.02)], "#d9b45a" if fill == "grain" else "#6d4c2c", n, K_STRAW if fill == "grain" else K_PLAIN)
        if fill in ("fruit", "bread", "fish") and m.lod < 2:
            R = np.random.default_rng(seed + 4)
            cols = {"fruit": ("#c8442c", "#dd7a2c", "#e4b03a", "#b03a30", "#8fa53e"), "bread": ("#d39a4e", "#c4843a", "#dba85c"), "fish": ("#9fb2ba", "#b8c6c8", "#8699a4")}[fill]
            for i in range(11 if m.lod == 0 else 5):
                b, d = i * 2.4, math.sqrt(i / 11) * r * 0.8
                q = r * 0.30 * R.uniform(0.85, 1.12)
                V, F = icosphere(2 if m.lod == 0 else 1)
                sc = {"fruit": (1, 0.93, 1), "bread": (1.5, 0.8, 1), "fish": (2.3, 0.5, 0.9)}[fill]
                with m.at((math.sin(b) * d, h * 1.02 + (1 - i / 11) * r * 0.22 + q * 0.4, math.cos(b) * d), ry=R.random() * 6):
                    m.add(V * q * A(sc), F, V[:, :2] * 0.2, cols[i % len(cols)], K_PLAIN)


def logs(m, x, z, n=3, length=0.34, r=0.045, ry=0.0, seed=0, y=0.0):
    """Firewood, stacked, its sawn ends showing at ±z before turning."""
    with m.at((x, y, z), ry=ry):
        R = np.random.default_rng(seed)
        rows = seg(m, n, n, 1)
        for j in range(rows):
            for i in range(n - j):
                q, o = r * R.uniform(0.86, 1.08), R.uniform(-0.025, 0.025)
                cx = (i - (n - j - 1) / 2) * r * 2.02
                m.tube([(cx, r + j * r * 1.76, -length / 2 + o), (cx + R.uniform(-0.006, 0.006), r + j * r * 1.76, length / 2 + o)], q, BARK if (i + j) % 3 else OAK, seg(m, 10, 6, 4), caps="rings", lump=0.12, seed=seed * 7 + i + j * 5)


def bench(m, x, z, ry=0.0, w=0.4, seed=0):
    """Half a log on two stubs."""
    with m.at((x, 0, z), ry=ry):
        m.tube([(-w / 2, 0.115, 0), (0, 0.112, 0), (w / 2, 0.115, 0)], 0.058, ASH, seg(m, 10, 6, 4), caps="rings", lump=0.08, seed=seed, flat=0.62)
        if m.lod < 2:
            for s in (-1, 1):
                m.tube([(s * w * 0.32, -0.02, 0), (s * w * 0.31, 0.09, 0)], 0.036, BARK, seg(m, 7, 5, 3), caps=None, seed=seed + s)


def stool(m, x, z, h=0.12, r=0.06, seed=0):
    m.tube([(x, -0.01, z), (x, h, z)], r, BARK, seg(m, 11, 7, 5), caps="rings", lump=0.1, seed=seed)


def ladder(m, a, b, w=0.13, n=5):
    a, b = A(a, float), A(b, float)
    for s in (-1, 1):
        o = A([s * w / 2, 0, 0])
        m.tube([a + o, b + o * 0.86], 0.014, ASH, seg(m, 6, 4, 3), caps="round", seed=s + 2)
    for i in range(n if m.lod < 2 else 0):
        c = a + (b - a) * (i + 0.7) / n
        m.tube([c - [w * 0.58, 0, 0], c + [w * 0.58, 0, 0]], 0.0105, OAK, seg(m, 6, 4, 3), caps="round", seed=i)


def plants(m, x, z, r=0.09, n=9, seed=0, y=0.0, col="#6f9440", bloom=None):
    """A clump of broad leaves."""
    if m.lod == 2:
        return
    R = np.random.default_rng(seed)
    for i in range(n if m.lod == 0 else n // 2):
        b, L = i * 2.4 + R.random(), r * R.uniform(0.8, 1.25)
        d, up = A([math.sin(b), 0, math.cos(b)]), 0.9 if i < n / 3 else 0.45
        q, side = A([x, y, z]), A([math.cos(b), 0, -math.sin(b)])
        pts = [q, q + d * L * 0.45 + [0, L * up, 0], q + d * L + [0, L * up * 0.9, 0]]
        ws = (0.006, 0.026, 0.0)
        V = [p + side * w * s for p, w in zip(pts, ws) for s in (-1, 1)]
        F = [(0, 1, 3), (0, 3, 2), (2, 3, 5)]
        c = rgb(col) * R.uniform(0.8, 1.15)
        m.add(V + V, F + [(a + 6, c_ + 6, b_ + 6) for a, b_, c_ in F], np.zeros((12, 2)), np.clip(c, 0, 1), K_PLAIN, crease=80)
        if bloom and i % 3 == 0 and m.lod == 0:
            V2, F2 = icosphere(1)
            with m.at(tuple(pts[2] + [0, 0.01, 0]), s=0.018):
                m.add(V2, F2, V2[:, :2] * 0, bloom, K_PLAIN)


def horns(m, x, y, s, seed=0, k=1.0):
    """Crossed, carved gable poles that curl up at the ends of a ridge."""
    for q in (-1, 1):
        m.tube([(x - s * 0.03, y - 0.17, q * 0.13), (x + s * 0.03 * k, y + 0.0, q * 0.015), (x + s * 0.10 * k, y + 0.15 * k, -q * 0.10), (x + s * 0.20 * k, y + 0.27 * k, -q * 0.15)], [0.028, 0.03, 0.025, 0.012], OAK, seg(m, 8, 5, 3), caps="round", lump=0.1, seed=seed + q)
        if m.lod < 2:
            m.tube([(x + s * 0.115 * k, y + 0.17 * k, -q * 0.108), (x + s * 0.165 * k, y + 0.235 * k, -q * 0.135)], [0.0265, 0.02], WHITE, seg(m, 8, 5, 3), K_WOOD, 1)


# ---- carved heads ----

_heads = {}


def carving(kind):
    """A head carved from a log, half a unit across: 'ram', 'ape' or 'cock', after the god's three pets.
    Returns ([(points, faces, normals) per lod], paint) where paint(points) gives colours and what's dyed."""
    if kind in _heads:
        return _heads[kind]
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../creatures"))
    from sculpt import Sculpt
    S = Sculpt()
    S.joint("b", (0, 0, 0))
    S.limb((0, 0.18, 0), (0, 0.80, 0), 0.40, 0.37, "b", 0.02)
    S.ball((0, 0.0, 0), (0.6, 0.06, 0.6), "b", 0.01, "-")
    S.ball((0, 1.12, 0), (0.7, 0.10, 0.7), "b", 0.01, "-")
    eye, er = (0.165, 0.66, 0.335), 0.088
    white, dark, dyed, gold = [], [], [], []  # painted places: (centre, radii)
    if kind == "ram":
        S.limb((0, 0.50, 0.26), (0, 0.30, 0.52), 0.215, 0.165, "b", 0.03)
        for x in (0.07,):
            S.ball((x, 0.33, 0.665), (0.032, 0.022, 0.05), "b", 0.012, "-", True, (0, 0, 0.5))
            dark.append(((x, 0.33, 0.66), (0.045, 0.035, 0.06)))
        S.ball((0, 0.215, 0.60), (0.12, 0.018, 0.10), "b", 0.01, "-")
        dark.append(((0, 0.215, 0.62), (0.12, 0.026, 0.09)))
        t = np.linspace(0, 1, 15)
        a = -0.6 + t * 5.6
        r = 0.27 * (1 - 0.62 * t)
        pts = [(0.37 + 0.20 * q, 0.62 + rr * math.cos(b), -0.03 - rr * math.sin(b)) for q, b, rr in zip(t, a, r)]
        S.path(pts, [0.115 * (1 - 0.72 * q) + 0.01 for q in t], "b", 0.012, sym=True)
        for q in range(1, 12, 2):  # ridges round the horns
            S.ball(pts[q], (0.125 * (1 - 0.72 * t[q]) + 0.018,) * 3, "b", 0.008, sym=True)
        gold.append("horn")
        S.limb((0.0, 0.80, 0.33), (0.0, 0.92, 0.26), 0.10, 0.12, "b", 0.03)
        dyed.append(((0, 0.90, 0.30), (0.15, 0.12, 0.14)))
    elif kind == "ape":
        S.ball((0, 0.33, 0.33), (0.27, 0.20, 0.20), "b", 0.03)
        S.limb((-0.2, 0.775, 0.32), (0.2, 0.775, 0.32), 0.075, 0.075, "b", 0.03)
        S.ball((0, 0.30, 0.53), (0.19, 0.035, 0.09), "b", 0.012, "-")
        dark.append(((0, 0.30, 0.53), (0.185, 0.045, 0.10)))
        for i in range(4):
            S.ball(((i - 1.5) * 0.075, 0.325, 0.475), (0.032, 0.035, 0.03), "b", 0.004)
            white.append((((i - 1.5) * 0.075, 0.325, 0.49), (0.034, 0.032, 0.035)))
        for s in (0.05,):
            S.ball((s, 0.48, 0.49), (0.028, 0.02, 0.05), "b", 0.01, "-", True)
            dark.append(((s, 0.48, 0.49), (0.034, 0.026, 0.06)))
        S.ball((0.42, 0.60, 0.0), (0.085, 0.15, 0.12), "b", 0.02, sym=True)
        S.ball((0.50, 0.60, 0.035), (0.05, 0.09, 0.075), "b", 0.012, "-", True)
        dyed += [((0.50, 0.60, 0.03), (0.08, 0.10, 0.09)), ((0, 0.79, 0.36), (0.30, 0.055, 0.12))]
    else:
        eye, er = (0.19, 0.63, 0.32), 0.095
        S.limb((0, 0.52, 0.34), (0, 0.42, 0.66), 0.125, 0.018, "b", 0.02)
        S.limb((0, 0.44, 0.34), (0, 0.38, 0.55), 0.085, 0.015, "b", 0.012)
        gold.append(((0, 0.46, 0.56), (0.15, 0.13, 0.20)))
        for i, (z, h) in enumerate(((0.26, 0.15), (0.08, 0.20), (-0.11, 0.17), (-0.28, 0.11))):
            S.limb((0, 0.93, z), (0, 0.98 + h, z - 0.03), 0.085, 0.045, "b", 0.02)
        dyed.append(((0, 1.14, 0), (0.12, 0.15, 0.46)))
        S.ball((0.055, 0.27, 0.42), (0.055, 0.12, 0.05), "b", 0.015, sym=True)
        dyed.append(((0.055, 0.25, 0.44), (0.08, 0.13, 0.08)))
        for i in range(3):
            S.limb((0.36, 0.42 - i * 0.09, 0.14 - i * 0.02), (0.43, 0.34 - i * 0.09, -0.12), 0.05, 0.022, "b", 0.01, sym=True)
    # heavy lids over deep-set, almond eyes
    E = A((eye[0] * 1.04, eye[1], eye[2] + 0.012))
    S.ball(tuple(E + [0, 0, 0.035]), (er * 1.30, er * 0.92, er * 0.62), "b", 0.010, "-", True, (0, 0.42, -0.18))
    S.ball(tuple(E), (er * 1.02, er * 0.80, er * 0.66), "b", 0.003, sym=True, turn=(0, 0.42, 0))
    lid = {"ram": (0.030, -0.012), "ape": (0.004, 0.010), "cock": (0.034, -0.020)}[kind]  # outer and inner ends
    S.limb((E[0] - er * 1.15, E[1] + er * 0.62 + lid[1], E[2] + 0.085), (E[0] + er * 1.05, E[1] + er * 0.55 + lid[0], E[2] - 0.030), 0.040, 0.026, "b", 0.012, sym=True)
    ec = E
    meshes = S.surface(5600, 900, res=0.013)

    def paint(p):
        q = p * A((1, 1, 1.0))
        q[:, 0] = np.abs(q[:, 0])
        grain = 1 + 0.10 * vnoise(p, 9, 3)
        c = np.repeat(rgb(OAK)[None] * 1.08, len(p), 0) * grain[:, None]
        t = np.zeros(len(p))
        hit = lambda e: (((q - A(e[0])) / A(e[1])) ** 2).sum(1) < 1
        for e in dyed:
            w = hit(e)
            c[w], t[w] = 0.95, 1
        for e in gold:
            w = (q[:, 0] > 0.40) if e == "horn" else hit(e)
            c[w] = (rgb("#ecd6a4") if e == "horn" else rgb("#e0a83a")) * grain[w][:, None]
            t[w] = 0
        for e in dark:
            c[hit(e)] = rgb("#2a1810")
        for e in white:
            c[hit(e)] = rgb("#f2e6cb")
        lidq = (q - ec - A((0, er * 0.70, 0.03))) / A((er * 1.35, er * 0.42, er * 1.2))
        w = ((lidq**2).sum(1) < 1) & (q[:, 1] > ec[1] + er * 0.38)
        c[w], t[w] = 0.95, 1
        w = (((q - ec) / A((er * 1.06, er * 0.86, er * 1.0))) ** 2).sum(1) < 1
        w &= ~((((lidq**2).sum(1) < 1) & (q[:, 1] > ec[1] + er * 0.52)))
        c[w], t[w] = rgb("#f1e2bd"), 0
        w &= np.hypot((q[:, 0] - ec[0] - 0.012) / 0.62, q[:, 1] - ec[1] + 0.004) < er * 0.66
        c[w] = rgb("#1d120c")
        return np.clip(c, 0, 1), t
    _heads[kind] = ([(*meshes[0],), (*meshes[1],)], paint)
    return _heads[kind]


def head(m, kind, pos, size, ry=0.0):
    """Stand a carved head on `pos`, `size` across."""
    if m.lod == 2:
        with m.at(pos, ry=ry, s=size):
            m.lathe([(0.40, 0.05), (0.42, 0.5), (0.34, 1.0), (0, 1.02)], OAK, 6, K_WOOD, 0)
        return
    meshes, paint = carving(kind)
    P, F, N = meshes[m.lod]
    c, t = paint(P.copy())
    face_t = t[F].mean(1) > 0.5
    uv = np.stack([np.arctan2(P[:, 0], P[:, 2]) / TAU * 3, P[:, 1] * 1.4], 1)
    with m.at(pos, ry=ry, s=size):
        for k in (0, 1):
            f = F[face_t == bool(k)]
            if len(f):
                m.add(P, f, uv, np.where((t < 0.5)[:, None] & bool(k), 0.95, c), K_WOOD, k, N=N)


def totem_post(m, x, z, h, kind, ry, r=0.075, seed=0):
    """A stout painted post with a carved head on top."""
    n = seg(m, 12, 7, 4)
    m.tube([(x, -0.04, z), (x, h * 0.5, z), (x, h, z)], [r * 1.25, r, r * 1.06], OAK, n, caps="flat", lump=0.10, seed=seed)
    if m.lod < 2:
        for i, (f, w, k) in enumerate(((0.16, 0.035, 1), (0.26, 0.02, 0), (0.58, 0.05, 1), (0.70, 0.02, 0), (0.93, 0.03, 1))):
            m.tube([(x, h * f - w, z), (x, h * f + w, z)], r * 1.17, WHITE if k else CREAM, n, K_WOOD, k)
    head(m, kind, (x, h - 0.01, z), r * 3.3, ry)


def flagstones(m, rings, seed, y=0.0, col=GREYS):
    """A floor of fitted flat stones: rings of (count, radius, half-width)."""
    rnd = np.random.default_rng(seed)
    if m.lod == 2:
        n, r, s = rings[-1]
        m.lathe([(r + s, 0.0), (r + s, y + 0.02), (0, y + 0.022)], col[0], 12, K_STONE, crease=30)
        return
    for k, (n, r, s) in enumerate(rings):
        for i in range(n):
            a = (i + rnd.uniform(-0.08, 0.08) + 0.5 * (k % 2)) / n * TAU
            q = rnd.uniform(0.94, 1.08)
            m.rock((math.sin(a) * r, y + rnd.uniform(-0.004, 0.006), math.cos(a) * r), (max(0.06, math.pi * r / n) * 1.06 * q if r else s, 0.036, s * q), seed * 9 + k * 50 + i, col[rnd.integers(len(col))], ry=a, sub=1, flat=0.45, planes=9)


def sack(m, x, z, s=1.0, seed=0, ry=0.0, col="#c9a873"):
    with m.at((x, 0, z), ry=ry, s=s):
        m.lathe([(0.0, 0.0), (0.075, 0.004), (0.098, 0.05), (0.092, 0.11), (0.05, 0.155), (0.026, 0.17), (0.044, 0.195), (0.03, 0.2), (0, 0.18)], col, seg(m, 14, 8, 5), K_CLOTH, lump=0.012, seed=seed)
        if m.lod == 0:
            m.tube([(math.sin(b) * 0.032, 0.17, math.cos(b) * 0.032) for b in np.linspace(0, TAU, 9)], 0.007, ROPE, 4, caps=None)


def drum(m, x, z, s=1.0, seed=0):
    n = seg(m, 16, 9, 5)
    with m.at((x, 0, z), s=s):
        m.lathe([(0.055, 0), (0.05, 0.06), (0.062, 0.10), (0.10, 0.18), (0.105, 0.245)], OAK, n, K_WOOD)
        m.lathe([(0.107, 0.225), (0.107, 0.25), (0.095, 0.256), (0, 0.257)], "#ecdcb6", n, K_CLOTH)
        if m.lod < 2:
            m.tube([(math.sin(b) * 0.108, 0.222, math.cos(b) * 0.108) for b in np.linspace(0, TAU, n + 1)], 0.0075, ROPE, 4, caps=None)
            m.tube([(0, 0.055, 0), (0, 0.075, 0)], 0.060, WHITE, n, K_WOOD, 1, caps=None)


def rail(m, pts, h, seed=0, gap=0.42):
    """A rough post-and-rail fence through points (x, z)."""
    pts = [A(p, float) for p in pts]
    for i, (p, q) in enumerate(zip(pts[:-1], pts[1:])):
        L = np.linalg.norm(q - p)
        k = max(1, round(L / gap))
        for j in range(k + (1 if i == len(pts) - 2 else 0)):
            c = p + (q - p) * j / k
            m.tube([(c[0], -0.03, c[1]), (c[0] + 0.008 * math.sin(i + j * 2), h * (1.08 + 0.05 * math.sin(j * 3 + i)), c[1])], 0.022, BARK, seg(m, 7, 4, 3), caps="round", lump=0.1, seed=seed + i * 9 + j)
        d = (q - p) / L
        for f in (0.45, 0.85) if m.lod < 2 else (0.7,):
            y = h * f
            a, b = p - d * 0.05, q + d * 0.05
            m.tube([(a[0], y + 0.008, a[1]), ((a[0] + b[0]) / 2, y - 0.006, (a[1] + b[1]) / 2), (b[0], y + 0.004, b[1])], [0.014, 0.017, 0.013], ASH, seg(m, 6, 4, 3), caps="rings", seed=seed + i)


def sheaf(m, a, b, r, seed=0, col="#ead07c"):
    """A bound bundle of straw from a to b, splayed at the b end, its cut ends a ragged hollow of stalks."""
    a, b = A(a, float), A(b, float)
    m.tube([a, a + (b - a) * 0.45, a + (b - a) * 0.75, b], [r * 0.95, r * 0.62, r * 0.85, r * 1.15], col, seg(m, 11, 6, 4), K_STRAW, caps=None if m.lod == 0 else "flat", lump=0.35, seed=seed)
    if m.lod == 0:
        c = a + (b - a) * 0.45
        d = (b - a) / np.linalg.norm(b - a)
        m.tube([c - d * 0.012, c + d * 0.012], r * 0.70, ROPE, 9, K_WOOD, caps=None)
        x = np.cross(d, [0, 1.0, 0.1])
        x /= np.linalg.norm(x)
        y = np.cross(d, x)
        q = np.linspace(0, TAU, 29)
        rag = np.sin(np.arange(29) * 12.9898 + seed * 7.1) * 43758.5
        rag = (rag - np.floor(rag) - 0.5)
        rag[-1] = rag[0]
        for end, s, wide in ((a, -1, 0.98), (b, 1, 1.20)):
            rows, cols = [], []
            for rad, deep, k, lit in ((0.90, -0.30, 0, 0.9), (1.0, 0.10, 0.5, 1.12), (0.72, -0.06, 0.4, 0.86), (0.40, -0.16, 0.3, 0.6), (0.02, -0.24, 0, 0.42)):
                o = np.sin(q)[:, None] * x + np.cos(q)[:, None] * y
                rows.append(end + o * r * wide * (rad + 0.10 * np.roll(rag, 0)[:, None] * k) + d * s * r * (deep + rag[:, None] * k))
                cols.append(rgb(col) * (lit * (1 + 0.5 * rag[:, None] * (0.3 + k))))
            uv = np.stack(np.broadcast_arrays(q / TAU * 0.8 + seed * 0.13, A([0, 0.05, 0.12, 0.18, 0.24])[:, None]), -1)
            m.grid(A(rows), uv, np.clip(A(cols), 0, 1), K_STRAW, 0, 40, flip=s > 0)


def spiral(m, cy, r, z, turns=2.1, flip=1, x=0.0, seed=0):
    """A spiral cut into a stone and filled with the tribe's colour, which glows at night."""
    if m.lod == 2:
        return
    t = np.linspace(0.12, 1, seg(m, 38, 18, 6))
    b = t * TAU * turns
    P = np.stack([x + np.sin(b) * r * t * flip, cy + np.cos(b) * r * t, b * 0 + z], 1)
    tail = P[-1] + np.stack([np.linspace(0, 1, 5)[1:] * r * 0.4 * flip, -np.linspace(0, 1, 5)[1:] ** 1.4 * r * 1.6, np.zeros(4)], 1)
    P = np.concatenate([P, tail])
    m.tube(P, np.r_[np.linspace(0.005, 0.0105, len(P) - 4), 0.010, 0.009, 0.0075, 0.005], WHITE, seg(m, 6, 4, 3), K_RUNE, 1, caps="round", flat=0.45)
