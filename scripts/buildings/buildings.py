"""Every building in Hearthvale, built by hand from scripts/buildings/carpentry.py: six levels of home, the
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
        m.grid(P, np.stack(np.broadcast_arrays(s * 12, A([[0], [0.6]])), -1), "#7d6238", K_STRAW, flip=True, warp=bend)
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


# ---- homes ----

def tent(lod):
    """Level 0: hides stretched over poles, laced down the front, with a flap folded back."""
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
    m.meta = dict(smoke=[0.44, 0.1, 0.46], fire=None, r=0.5, h=1.2)
    return m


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
    """Level 1: a snug round hut."""
    m = Model(lod)
    cottage(m, 0, 0.37, 0.56, 0.62, 5, 11, over=0.16, windows=((0, 1.55),), posts=7, pattern=0, lean=(0.035, -0.03))
    with m.at((math.sin(-0.86) * 0.405, 0.34, math.cos(-0.86) * 0.405), ry=-0.86):
        shield(m, 0.082)
    pot(m, 0.34, 0.42, 0.95, seed=1)
    if lod < 2:
        logs(m, -0.52, -0.02, 3, 0.26, 0.036, ry=1.45, seed=3)
        stool(m, -0.36, 0.47, seed=2)
    m.meta = dict(smoke=[0.035, 1.22, -0.03], fire=None, r=0.56, h=1.5)
    return m


def round_hut(lod):
    """Level 2: taller, with a thatched porch, a window either side and a garden."""
    m = Model(lod)
    cottage(m, 0, 0.45, 0.60, 0.74, 5, 23, over=0.18, hood=True, windows=((0, 1.15), (0, -1.35)), posts=9, pattern=2, lean=(-0.045, -0.03), dye=(1,))
    pot(m, 0.42, 0.56, 1.0, seed=2, pattern=3)
    if lod < 2:
        pot(m, 0.56, 0.45, 0.66, CLAY2, seed=4)
        logs(m, -0.62, -0.18, 3, 0.32, 0.042, ry=1.25, seed=5)
        bench(m, 0.62, 0.05, 1.45, 0.36, 3)
        plants(m, -0.52, 0.42, 0.10, 9, 5, bloom="#e9d28a")
        plants(m, -0.62, 0.28, 0.08, 7, 6)
    m.meta = dict(smoke=[-0.045, 1.38, -0.03], fire=None, r=0.66, h=1.7)
    return m


def big_hut(lod):
    """Level 3: a big hut with a second, smaller one grown against its side, and washing out to dry."""
    m = Model(lod)
    with m.at((-0.62, 0, -0.26), ry=-0.5):
        cottage(m, 0, 0.27, 0.46, 0.46, 4, 41, over=0.13, posts=6, pattern=1, lean=(-0.03, 0.0), flag=False, doorway=False, windows=((0, 0.1),))
    with m.at((0.1, 0, 0)):
        cottage(m, 0, 0.53, 0.64, 0.86, 6, 37, over=0.19, hood=True, windows=((0, 1.05), (0, -0.98), (0, 2.6)), posts=11, pattern=1, lean=(0.05, -0.04), dye=(1,))
    pot(m, 0.60, 0.62, 1.05, seed=2)
    if lod < 2:
        basket(m, -0.36, 0.62, 0.095, 0.1, "bread", seed=5)
        pot(m, 0.75, 0.48, 0.7, CLAY2, seed=5, pattern=2)
        logs(m, 0.80, -0.16, 4, 0.34, 0.042, ry=1.45, seed=8)
        # a line of dyed cloth between two poles
        for x, z in ((-0.86, 0.34), (-0.38, 0.86)):
            m.tube([(x, -0.03, z), (x * 1.02, 0.50, z * 1.01)], [0.018, 0.014], BARK, seg(m, 6, 4, 3), caps="round", seed=3)
        a, b = A([-0.875, 0.47, 0.343]), A([-0.387, 0.47, 0.868])
        m.tube(arc(a, b, 7, (0, -0.03, 0)), 0.004, ROPE, 4, caps=None)
        for i, (u0, u1, d, k) in enumerate(((0.1, 0.36, 0.20, 1), (0.42, 0.62, 0.16, 0), (0.68, 0.92, 0.19, 1))):
            uu, vv = np.linspace(u0, u1, 6), np.linspace(1, 0, 4)[:, None]
            P = a + (b - a) * uu[None, :, None] + A([0, -0.03, 0]) * (4 * uu * (1 - uu))[None, :, None]
            P = np.repeat(P, 4, 0) - A([0, 1, 0]) * (vv * d)[..., None] + A([0.7, 0, 0.7]) * (np.sin(uu * 40) * 0.012 * vv)[..., None]
            uv = np.stack(np.broadcast_arrays(uu * 1.4, -vv * d * 2), -1)
            for fl in (False, True):
                m.grid(P, uv, "#e6e6e6" if k else CREAM, K_CLOTH, k, 80, flip=fl)
    m.meta = dict(smoke=[0.15, 1.55, -0.04], fire=None, r=0.86, h=1.95)
    return m


def horns(m, x, y, s, seed=0, k=1.0):
    """Crossed, carved gable poles that curl up at the ends of a ridge."""
    for q in (-1, 1):
        m.tube([(x - s * 0.03, y - 0.17, q * 0.13), (x + s * 0.03 * k, y + 0.0, q * 0.015), (x + s * 0.10 * k, y + 0.15 * k, -q * 0.10), (x + s * 0.20 * k, y + 0.27 * k, -q * 0.15)], [0.028, 0.03, 0.025, 0.012], OAK, seg(m, 8, 5, 3), caps="round", lump=0.1, seed=seed + q)
        if m.lod < 2:
            m.tube([(x + s * 0.115 * k, y + 0.17 * k, -q * 0.108), (x + s * 0.165 * k, y + 0.235 * k, -q * 0.135)], [0.0265, 0.02], WHITE, seg(m, 8, 5, 3), K_WOOD, 1)


def longhouse(lod):
    """Level 4: a long hall under one great roof, its ridge bound with rope, horned at both ends."""
    m = Model(lod)
    L, R, h, H = 0.42, 0.50, 0.66, 0.84
    slope = cottage(m, L, R, h, H, 6, 53, over=0.19, hood=True, windows=((-0.40, 0.0), (0.40, 0.0), (L, 1.57), (-L, -1.57), (0, math.pi)), posts=16, pattern=1, lean=(0.0, 0.0), dye=(1,), pal=WORN, sun=0.085)
    ry, ends = h - 0.055 + H, L * 0.75
    n = seg(m, 12, 7, 5)
    # the ridge: a fat roll of straw with a dip in the middle
    pts = arc((-ends - 0.09, ry + 0.015, 0), (ends + 0.09, ry + 0.015, 0), 9, (0, -0.022, 0))
    m.tube(pts, [0.05, 0.066, 0.07, 0.072, 0.07, 0.072, 0.07, 0.066, 0.05], HONEY, n, K_STRAW, caps="round", lump=0.14, seed=5)
    if lod == 0:
        for i in range(7):
            x = (i - 3) * ends * 0.3
            for d in (-0.011, 0.011):
                m.tube([(x + d, ry - 0.005 + math.cos(b) * 0.078, math.sin(b) * 0.078) for b in np.linspace(0, TAU, 11)], 0.0095, ROPE, 5, caps=None)
    for s in (-1, 1):
        horns(m, s * (ends + 0.03), ry + 0.03, s, 5 + s)
    pennant(m, 0, ry + 0.03, 0, 0.46, 0.28, 0.16)
    # shields along the front, benches, stores
    if lod < 2:
        for x in (-0.64, 0.64):
            cx = max(-L, min(L, x))
            a = math.asin((x - cx) / R)
            with m.at((x, h * 0.62, math.cos(a) * (R * 1.03 + 0.02)), ry=a):
                shield(m, 0.075)
        bench(m, -0.52, 0.66, 0.06, 0.38, 2)
        basket(m, 0.50, 0.68, 0.10, 0.11, "fruit", seed=7)
        logs(m, 1.02, -0.22, 4, 0.36, 0.043, ry=0.1, seed=11)
        plants(m, -0.86, 0.52, 0.11, 9, 8, bloom="#e98f6a")
    pot(m, 0.72, 0.60, 1.1, seed=2)
    pot(m, -0.26 - 0.18, 0.86, 0.8, CLAY2, seed=5, pattern=2)
    m.meta = dict(smoke=[0.2, ry + 0.02, 0], fire=None, r=1.08, h=1.9)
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
    """Level 5: a great hall on a stone terrace, two roofs high, in a walled yard of its own."""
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


def farm(lod):
    """A fat granary on stilts, a hay rick, a handcart and a scarecrow."""
    m = Model(lod)
    with m.at((-0.16, 0, -0.2)):
        y = 0.36
        for i, a in enumerate((0.78, 2.36, 3.93, 5.5)):
            x, z = math.sin(a) * 0.33, math.cos(a) * 0.33
            m.rock((x, 0.02, z), (0.085, 0.05, 0.08), 400 + i, GREYS[i], sub=1)
            m.tube([(x * 1.04, 0.0, z * 1.04), (x, y, z)], [0.046, 0.038], OAK, seg(m, 9, 5, 3), caps=None, lump=0.14, seed=i)
            if lod < 2:
                m.lathe([(0.04, 0), (0.085, 0.006), (0.09, 0.02), (0.04, 0.032)], GREYS[1], seg(m, 12, 7, 4), K_STONE, warp=lambda P, x=x, z=z: P + [x, y - 0.035, z])
        for i in range(seg(m, 7, 5, 1)):
            w = 0.98 / seg(m, 7, 5, 1)
            x = -0.49 + (i + 0.5) * w
            half = math.sqrt(max(0.02, 0.51**2 - x * x))
            m.box((w * 0.94, 0.032, half * 2), ASH if i % 2 else "#94693f", (x, y + 0.016, 0), seed=i, wob=0.005)
        with m.at((0, y + 0.03, 0)):
            wall(m, 0, 0.36, 0.50, 71, pattern=3, posts=spread(0, 0.36, 8, [(0, 0, 0.2)]), wicker=0.36, band=(0.55, 0.86))
            sl = roof(m, 0, 0.54, 0.445, 0.60, 5, 72, lean=(0.03, 0.02), dye=(1,), soffit=0.36, brow=0.06)
            with m.at((0, 0.06, 0.372)):
                door(m, 0.19, 0.34, seed=73, sun=0, step=False)
            crown(m, (0.03, sl(0, 1)[1] - 0.03, 0.02), 0.07, False, 4)
        ladder(m, (0, 0, 0.74), (0, y + 0.06, 0.48), 0.16, 5)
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
            m.box((0.32, 0.018, 0.46), ASH, (0, 0.215, 0), seed=2)
            for i in range(7 if lod == 0 else 4):
                sheaf(m, ((i % 3 - 1) * 0.10, 0.25 + (i // 3) * 0.065, -0.19), ((i % 3 - 1) * 0.10, 0.27 + (i // 3) * 0.065, 0.17), 0.05, i)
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
        basket(m, 0.12, 0.62, 0.10, 0.10, "grain", seed=2)
        sack(m, -0.52, 0.20, 0.95, 3)
        sack(m, -0.62, 0.05, 0.85, 4, 1.2)
        # a rake against the granary
        m.tube([(0.36, 0.0, 0.30), (0.20, 0.62, 0.10)], 0.011, ASH, 6, caps="round")
        m.tube([(0.13, 0.60, 0.12), (0.27, 0.65, 0.09)], 0.011, OAK, 6, caps="round")
    m.meta = dict(smoke=None, fire=None, r=1.05, h=1.45)
    return m


def sheaf(m, a, b, r, seed=0, col="#ead07c"):
    """A bound bundle of straw from a to b, splayed at the b end."""
    a, b = A(a, float), A(b, float)
    m.tube([a, a + (b - a) * 0.45, a + (b - a) * 0.75, b], [r * 0.95, r * 0.62, r * 0.85, r * 1.15], col, seg(m, 9, 6, 4), K_STRAW, caps="flat", lump=0.35, seed=seed)
    if m.lod == 0:
        c = a + (b - a) * 0.45
        d = (b - a) / np.linalg.norm(b - a)
        m.tube([c - d * 0.012, c + d * 0.012], r * 0.70, ROPE, 9, K_WOOD, caps=None)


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
    """A split fish hung by its tail."""
    with m.at((x, y, z), ry=ry):
        k = seg(m, 8, 5, 3)
        m.tube([(0, -L, 0), (0, -L * 0.72, 0), (0, -L * 0.4, 0), (0, -L * 0.14, 0), (0, -L * 0.04, 0)], [0.006, L * 0.17, L * 0.19, L * 0.07, L * 0.035], ("#cfdde2", "#dcc2a0", "#b9cdd6")[seed % 3], k, K_PLAIN, caps="round", flat=0.36)
        for fl in (1, -1):
            m.add([(0, -L * 0.08, 0), (-L * 0.13, L * 0.09, 0), (0, L * 0.03, 0), (L * 0.13, L * 0.09, 0)], [(0, 3, 2)[::fl], (0, 2, 1)[::fl]], np.zeros((4, 2)), "#9fb4bd")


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


def fish(lod):
    """The fishing hut: a deck on stilts, racks of drying fish, nets hung up, and a dugout canoe."""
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
        with m.at((-0.18, y + 0.035, -0.08)):
            wall(m, 0, 0.36, 0.52, 81, pattern=3, posts=spread(0, 0.36, 8, [(0, 0, 0.24), (0, 1.5, 0.15)]))
            sl = roof(m, 0, 0.53, 0.465, 0.62, 5, 82, lean=(-0.04, -0.02), dye=(1,), soffit=0.36, brow=0.10, pal=WORN)
            with m.at((0, 0, 0.372)):
                door(m, 0.23, 0.47, seed=83, sun=0, step=False)
            with m.at((math.sin(1.5) * 0.38, 0.28, math.cos(1.5) * 0.38), ry=1.5):
                window(m, 0.13, 0.13, 4)
            crown(m, (-0.04, sl(0, 1)[1] - 0.03, -0.02), 0.07, True, 4, pole=0.3)
        ladder(m, (-0.18, 0.0, 0.76), (-0.18, y + 0.05, 0.60), 0.18, 3)
        if lod < 2:
            basket(m, 0.42, 0.34, 0.095, 0.10, "fish", y=y + 0.04, seed=2)
            basket(m, 0.60, 0.16, 0.085, 0.09, "fish", y=y + 0.04, seed=5)
            pot(m, 0.60, -0.26, 0.9, CLAY2, 3, y=y + 0.04, pattern=3)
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
                fishes(m, x, yy - 0.012, -0.29 + i * 0.58 / seg(m, 6, 3, 1), 0.155, i, 1.57)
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


def nursery(lod):
    """Where the village's children play: a low, droopy-hatted hut, a swing, a rocking ram, a see-saw and small clothes drying."""
    m = Model(lod)
    with m.at((-0.40, 0, -0.40), ry=0.45):
        cottage(m, 0, 0.44, 0.44, 0.60, 5, 131, over=0.27, windows=((0, 0.95), (0, -0.95)), posts=9, pattern=3, lean=(0.06, -0.05), flag=True, pole=0.26)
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


def site(lod):
    """A plot pegged out with rope, and what's needed laid out round it (one unit across)."""
    m = Model(0)
    q = 0.86
    pegs = [(-q, -q), (q, -q), (q, q), (-q, q)]
    for i, (x, z) in enumerate(pegs):
        m.tube([(x, -0.04, z), (x + 0.012 * (-1) ** i, 0.19, z)], [0.026, 0.020], OAK, 7, caps="round", lump=0.14, seed=i)
        m.tube([(x, 0.12, z), (x, 0.145, z)], 0.030, ROPE, 7, caps=None)
        a, b = A([x, 0.132, z]), A([pegs[(i + 1) % 4][0], 0.132, pegs[(i + 1) % 4][1]])
        if i != 2:
            m.tube([a, (a + b) / 2 - [0, 0.028, 0], b], 0.0075, "#dcc9a0", 4, caps=None)
        for k in range(1, 3) if i != 2 else ():  # rags on the line
            c = a + (b - a) * k / 3 - [0, 0.028, 0]
            e = (b - a) / np.linalg.norm(b - a)
            for fl in (False, True):
                m.grid(A([[c - e * 0.022, c + e * 0.022], [c - e * 0.014 - [0, 0.07, 0], c + e * 0.018 - [0, 0.062, 0]]]), A([(0, 0), (0.1, 0), (0, 0.2), (0.1, 0.2)]), WHITE, K_CLOTH, 1, flip=fl)
    logs(m, 0.60, 0.56, 4, 0.50, 0.05, ry=0.9, seed=3)
    for i in range(9):
        r = np.random.default_rng(i + 40)
        m.rock((-0.62 + r.uniform(-0.15, 0.15), 0.035 + 0.06 * (i > 5), 0.54 + r.uniform(-0.13, 0.13)), (0.085, 0.055, 0.07), 700 + i, GREYS[i % 5], ry=i, sub=1)
    for i in range(5):
        m.box((0.60, 0.024, 0.085), ASH if i % 2 else PALE, (-0.52 + 0.012 * i, 0.016 + (i // 2) * 0.027, -0.60 + (i % 2) * 0.10), (0, 0.12 + 0.02 * i, 0), seed=i, wob=0.004)
    for i in range(6):  # bundled thatch
        sheaf(m, (0.50 + (i % 3) * 0.10, 0.045 + (i // 3) * 0.08, -0.72), (0.52 + (i % 3) * 0.10, 0.05 + (i // 3) * 0.08, -0.36), 0.052, i)
    basket(m, 0.12, 0.74, 0.085, 0.085, "grain", seed=4)
    # a mallet left on a peg stump
    m.tube([(-0.18, -0.02, 0.76), (-0.18, 0.13, 0.76)], 0.065, BARK, 11, caps="rings", lump=0.1, seed=6)
    m.tube([(-0.20, 0.145, 0.72), (-0.13, 0.155, 0.90)], 0.011, ASH, 6, caps="round")
    m.tube([(-0.255, 0.165, 0.735), (-0.145, 0.165, 0.705)], 0.032, OAK, 9, caps="rings", seed=2)
    m.meta = dict(smoke=None, fire=None, r=1, h=0.3)
    return m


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
    m = Model(0)
    n = 6
    P = [A([math.sin((i + 0.5) / n * TAU) * 1.03, 0, math.cos((i + 0.5) / n * TAU) * 1.03]) for i in range(n)]
    up = lambda y: A([0, y, 0])
    for i, p in enumerate(P):
        m.tube([p * 1.02 - up(0.03), p + up(0.5), p * 0.985 + up(1.05 + 0.05 * (i % 2))], [0.026, 0.023, 0.018], BARK if i % 2 else OAK, 7, caps="round", lump=0.12, seed=i)
        o = P[(i + 1) % n]
        d = (o - p) / np.linalg.norm(o - p)
        for y in (0.38, 0.74):
            if (i, y) == (5, 0.38):
                continue  # the way in
            m.tube([p - d * 0.09 + up(y), o + d * 0.09 + up(y + 0.012 * (-1) ** i)], 0.017, ASH, 6, caps="rings", seed=i)
            c = p + up(y)
            m.tube([c - up(0.016), c + up(0.016)], 0.032, ROPE, 7, caps=None)
        if i % 2 == 0:
            m.tube([p + up(0.04), o + up(0.36)], 0.014, ASH, 5, caps="rings", seed=i + 9)
        if i in (1, 3, 4):
            y = 0.38 if i != 3 else 0.74
            inn = -(p + o) / 2 / np.linalg.norm((p + o) / 2)
            for k in range(2):
                c = (p + o) / 2 + inn * (0.02 + k * 0.085) + up(y + 0.026)
                m.box((1.10, 0.016, 0.078), PALE if k else "#c89d66", c, (0, math.atan2(-d[2], d[0]), 0), seed=i * 3 + k, wob=0.003)
    a, b = P[1] * 0.6 + P[2] * 0.4, P[1] * 0.55 + P[2] * 0.45
    ladder(m, a * 1.22, b * 1.0 + up(0.46), 0.15, 6)
    m.meta = dict(smoke=None, fire=None, r=1, h=1)
    return m


BUILD = dict(home0=tent, home1=hut, home2=round_hut, home3=big_hut, home4=longhouse, home5=lodge, hearth=hearth, farm=farm, lumber=lumber, fish=fish, shrine=shrine, nursery=nursery, pen=pen, totem=totem, site=site, scaffold=scaffold, log=log, pannier=pannier)


def main():
    out = "src/assets/buildings"
    os.makedirs(out, exist_ok=True)
    meta_path = f"{out}/models.json"
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    for name in [a for a in sys.argv[1:] if not a.startswith("-")] or list(BUILD):
        tris, sizes = [], []
        for lod in range(1 if name in ("site", "scaffold", "log", "pannier") else 3):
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
