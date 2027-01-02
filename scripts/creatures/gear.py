"""What the villagers wear on their heads, work with and carry: hats, tools, timber, a baby. Each is made about its own place
(see `uAnchor` in src/render/folk.ts), so one model fits every body, and coloured point by point.

  python gear.py [strawhat hoe …]        writes src/assets/folk/<name>.bin

Hats are measured in heads (the whole height of the skull is 1, its middle the origin, z ahead); everything else in the
man's own units. Tools: the fist at the origin, handle along y, business end up, edge towards z.
"""
from __future__ import annotations

import os
import sys

import numpy as np

import bake as K
import cloth as C
import folk as F
import people as P
import tresses as T

HEAD, FIST, SHOULDER, BREAST = range(4)
DYED, SASH, PLAIN = F.DYED, F.SASH, F.PLAIN
rgb, noise, smooth = F.rgb, F.noise, F.smooth


class Gear:
    def __init__(self, slot):
        self.slot, self.bits = slot, []

    def add(self, v, f, col, tint=0.0, kind=PLAIN, tris=None, far=0.3):
        """`col`, `tint`: a colour and how far the wearer's own colour applies, or functions of the points."""
        v, f = np.asarray(v, float), np.asarray(f, int)
        self.bits.append(dict(v=v, f=f, col=col, tint=tint, kind=kind, tris=tris or len(f), far=far, afar=False, middle=False))
        return self

    def afar(self, v, f, col):
        """The shape seen from far off, made by hand in place of a simplified one. All gear shares one model there, so every thing carried costs what all of them cost: keep it to 40 triangles."""
        self.add(v, f, col)
        self.bits[-1]["afar"] = True
        return self

    def middle(self, v, f, col, tris=None):
        """A piece drawn only across the square: what stands in for small loose things, which simplifying would tear to shreds."""
        self.add(v, f, col, tris=tris, far=1.0)
        self.bits[-1]["middle"] = True
        return self


# ---------------------------------------------------------------- shapes

def out(v, f):
    """Turn a closed shape's faces outwards."""
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    return f if (c * (v[f[:, 0]] - v.mean(0))).sum() > 0 else f[:, ::-1]


def lathe(r, y, segs, bend=None):
    """A profile (radii, heights) spun round the y axis; `bend(points, turn, along)` shapes it further."""
    r, y = np.asarray(r, float), np.asarray(y, float)
    a = np.linspace(0, 2 * np.pi, segs, endpoint=False)
    m = len(r)
    v = np.stack([r[:, None] * np.sin(a), np.repeat(y[:, None], segs, 1), r[:, None] * np.cos(a)], -1)
    if bend:
        v = bend(v, a[None].repeat(m, 0), np.linspace(0, 1, m)[:, None].repeat(segs, 1))
    i, j = np.meshgrid(np.arange(m - 1), np.arange(segs), indexing="ij")
    g = lambda i, j: (i * segs + j % segs).ravel()
    f = np.concatenate([np.stack([g(i, j), g(i, j + 1), g(i + 1, j + 1)], 1), np.stack([g(i, j), g(i + 1, j + 1), g(i + 1, j)], 1)])
    return v.reshape(-1, 3), f


def solid(r, y, segs, thick, bend=None):
    """A hat: the profile outside, and again a little inside it."""
    r, y = np.asarray(r, float), np.asarray(y, float)
    q = np.stack([r, y], 1)
    for _ in range(3):  # the way in is that of the whole hat, not of each little ridge
        q[1:-1] = (q[:-2] + q[1:-1] + q[2:]) / 3
    d = np.gradient(q, axis=0)
    n = np.stack([d[:, 1], -d[:, 0]], 1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    ri, yi = np.maximum(r + n[:, 0] * thick, 0.0), y + n[:, 1] * thick
    v, f = lathe(np.r_[r, ri[::-1]], np.r_[y, yi[::-1]], segs, bend)
    return v, out(v, f)


def tube(path, r, around=8, squash=1.0, up=(0, 0, 1)):
    """A rod along `path`, radius `r` at each point, its ends closed."""
    p, r = np.asarray(path, float), np.broadcast_to(np.asarray(r, float), (len(path),))
    d = T.unit(np.gradient(p, axis=0))
    u = T.unit(np.asarray(up, float) - d * (d @ np.asarray(up, float))[:, None])
    s = np.cross(d, u)
    a = np.linspace(0, 2 * np.pi, around, endpoint=False)
    v = p[:, None] + (s[:, None] * np.cos(a)[None, :, None] + u[:, None] * np.sin(a)[None, :, None] * squash) * r[:, None, None]
    m = len(p)
    i, j = np.meshgrid(np.arange(m - 1), np.arange(around), indexing="ij")
    g = lambda i, j: (i * around + j % around).ravel()
    f = [np.stack([g(i, j), g(i, j + 1), g(i + 1, j + 1)], 1), np.stack([g(i, j), g(i + 1, j + 1), g(i + 1, j)], 1)]
    v = np.concatenate([v.reshape(-1, 3), p[:1], p[-1:]])
    j = np.arange(around)
    f += [np.stack([np.full(around, m * around), (j + 1) % around, j], 1), np.stack([np.full(around, m * around + 1), (m - 1) * around + j, (m - 1) * around + (j + 1) % around], 1)]
    f = np.concatenate(f)
    return v, out(v, f)


def block(nx, ny, nz, shape):
    """A box of (nx, ny, nz) cells whose points (each −1..1) `shape` puts in place."""
    vs, fs, at = [], [], 0
    for ax in range(3):
        for s in (-1, 1):
            n = [nx, ny, nz]
            b, c = [k for k in range(3) if k != ax]
            B, Cc = np.meshgrid(np.linspace(-1, 1, n[b] + 1), np.linspace(-1, 1, n[c] + 1), indexing="ij")
            q = np.zeros((*B.shape, 3))
            q[..., ax], q[..., b], q[..., c] = s, B, Cc
            i, j = np.meshgrid(np.arange(n[b]), np.arange(n[c]), indexing="ij")
            g = lambda i, j: (at + i * (n[c] + 1) + j).ravel()
            f = np.concatenate([np.stack([g(i, j), g(i + 1, j), g(i + 1, j + 1)], 1), np.stack([g(i, j), g(i + 1, j + 1), g(i, j + 1)], 1)])
            vs.append(q.reshape(-1, 3))
            fs.append(f if (s > 0) ^ (ax == 1) else f[:, ::-1])
            at += q.shape[0] * q.shape[1]
    v = np.asarray(shape(np.concatenate(vs)))
    f = np.concatenate(fs)
    return v, out(v, f)


def feather(root, way, face, length, width, rows=7, curl=0.25):
    """A plume: a blade three points across, bowed along its length, both faces."""
    root, way, face = np.asarray(root, float), T.unit(np.asarray(way, float)), np.asarray(face, float)
    face = T.unit(face - way * (face @ way))
    side = np.cross(way, face)
    t = np.linspace(0, 1, rows + 1)
    w = width * np.interp(t, [0, 0.12, 0.3, 0.7, 0.9, 1], [0.12, 0.25, 0.85, 1.0, 0.72, 0.1])
    mid = root + way * (t * length)[:, None] - face * (curl * length * t**2)[:, None]
    x = np.array([-1, 0, 1])
    v = mid[:, None] + side * (x[None] * w[:, None])[..., None] + face * ((x[None] == 0) * w[:, None] * 0.28)[..., None]
    i, j = np.meshgrid(np.arange(rows), np.arange(2), indexing="ij")
    q = (i * 3 + j).ravel()
    f = np.concatenate([np.stack([q, q + 1, q + 4], 1), np.stack([q, q + 4, q + 3], 1)])
    n = len(t) * 3
    v = np.concatenate([v.reshape(-1, 3), v.reshape(-1, 3) - face * width * 0.05])
    return v, np.concatenate([f, f[:, ::-1] + n]), np.tile(np.repeat(t, 3), 2), np.tile(np.tile(np.abs(x), rows + 1), 2)


# ---------------------------------------------------------------- colours

def wood(col="#8a5c36", dark="#5a381f", axis=1):
    c, d = rgb(col), rgb(dark)

    def paint(p):
        k = np.full(3, 95.0)
        k[axis] = 9.0
        g = noise(p, k, 3) * 0.7 + noise(p, k * 2.7, 4) * 0.3
        return c * (1 - g[:, None]) + d * g[:, None]
    return paint


def flat(col, var=0.1, freq=30):
    c = rgb(col)
    return lambda p: c * (1 - var / 2 + var * noise(p, freq, 2))[:, None]


# ---------------------------------------------------------------- hats (1 = the height of the head)

def strawhat():
    """A broad hat of coiled, stitched straw, its brim gone wavy with wear."""
    g = Gear(HEAD)
    r = np.r_[0.02, 0.10, 0.18, 0.255, 0.32, 0.37, 0.40, 0.415, 0.42, 0.435, np.linspace(0.50, 0.92, 9), 0.935]
    y = np.r_[0.655, 0.65, 0.635, 0.605, 0.56, 0.50, 0.43, 0.36, 0.29, 0.245, 0.225 - 0.10 * np.linspace(0, 1, 9) ** 1.6, 0.115]
    # each round of the coil swells between its stitches
    i = np.arange(0, len(r) - 0.75, 0.5)
    r, y = np.interp(i, np.arange(len(r)), r), np.interp(i, np.arange(len(y)), y)
    dr, dy = np.gradient(r), np.gradient(y)
    k = 0.010 * (np.arange(len(r)) % 2) / np.hypot(dr, dy)
    r, y = r - dy * k, y + dr * k

    def bend(v, a, u):
        k = np.clip((np.hypot(v[..., 0], v[..., 2]) - 0.42) / 0.5, 0, 1)
        v[..., 1] += k * (0.05 * np.sin(a * 2 + 0.7) + 0.03 * np.sin(a * 3 + 2) - 0.03 * np.cos(a) + 0.008 * np.sin(a * 23))
        v[..., 2] = v[..., 2] * 1.06 - 0.02
        v[..., 1] += 0.03 * np.cos(a) * (1 - k)
        return v
    v, f = solid(r, y, 44, 0.022, bend)

    def straw(p):
        a, rr = np.arctan2(p[:, 0], p[:, 2]), np.hypot(p[:, 0], p[:, 2])
        c = rgb("#dcb662") * (0.80 + 0.34 * noise(np.stack([np.cos(a) * 9, rr * 60, np.sin(a) * 9], 1), 1.0, 3))[:, None]
        slant = (np.round(a * 22 / np.pi) + np.round(rr * 22)) % 2
        c = c * (1 - 0.20 * slant)[:, None]
        rim = smooth(rr, 0.86, 0.93)[:, None]
        return c * (1 - 0.35 * rim * np.array([0.7, 1.0, 1.2]))
    g.add(v, f, straw, tris=3000, far=0.14)
    # the band is the trade's sash colour
    a = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    path = np.stack([0.425 * np.sin(a), 0.30 + 0.03 * np.cos(a), 0.45 * np.cos(a) - 0.02], 1)
    b, bf, _ = F.band(path, np.stack([np.sin(a), 0 * a + 0.15, np.cos(a)], 1), 0.085, 0.03, around=6)
    return g.add(b, bf, flat("#c9b48a", 0.2), 1.0, SASH, far=0.2)


def cap():
    """The forester's felt cap, folded back to a soft point, with a cock's feather."""
    g = Gear(HEAD)
    r = [0.445, 0.455, 0.45, 0.435, 0.41, 0.37, 0.315, 0.25, 0.18, 0.11, 0.05, 0.01]
    y = [0.13, 0.19, 0.27, 0.36, 0.45, 0.54, 0.62, 0.69, 0.75, 0.80, 0.835, 0.85]

    def bend(v, a, u):
        k = np.clip((v[..., 1] - 0.36) / 0.5, 0, 1)
        v[..., 2] = v[..., 2] * 1.06 - 0.02 - 0.52 * k**1.7
        v[..., 1] -= 0.20 * k**2.2 + 0.05 * np.sin(a * 5) * k * (1 - k)
        v[..., 0] *= 1 + 0.05 * np.sin(a * 3 + 1) * k
        v[..., 1] += 0.05 * np.cos(a) * (1 - k)
        return v
    v, f = solid(r[::-1], y[::-1], 36, 0.02, bend)
    felt = lambda p: rgb("#54803a") * (0.72 + 0.5 * noise(p, 16, 3) * (0.6 + 0.8 * noise(p, 70, 4)))[:, None]
    g.add(v, f, felt, far=0.24)
    # the brim turned up all round, higher behind
    a = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    path = np.stack([0.475 * np.sin(a), 0.185 + 0.055 * np.cos(a) + 0.008 * np.sin(4 * a), 0.505 * np.cos(a) - 0.02], 1)
    b, bf, _ = F.band(path, np.stack([np.sin(a), 0 * a + 0.35, np.cos(a)], 1), 0.15, 0.04, around=8)
    g.add(b, bf, lambda p: rgb("#3d6329") * (0.8 + 0.4 * noise(p, 40, 5))[:, None], far=0.2)
    fv, ff, t, x = feather((0.47, 0.22, 0.10), (0.12, 0.75, -0.75), (1, 0.1, 0.1), 0.62, 0.062, 8, 0.16)
    col = np.where((t > 0.62)[:, None], rgb("#b8402a"), rgb("#ece4cf")) * (1 - 0.35 * (x == 0))[:, None]
    return g.add(fv, ff, col, far=0.5)


def reedhat():
    """The fisher's wide cone of plaited reed, dyed sea green, tied with cord."""
    g = Gear(HEAD)
    r = np.r_[0.015, np.linspace(0.07, 0.80, 13), 0.815]
    y = 0.80 - 0.74 * r + 0.18 * np.clip(r - 0.35, 0, 1) ** 1.3
    r2 = np.repeat(r, 2)[1:]
    y2 = np.repeat(y, 2)[1:]
    y2[1::2] -= 0.014

    def bend(v, a, u):
        rr = np.hypot(v[..., 0], v[..., 2])
        v[..., 1] += 0.016 * np.cos(a * 18) * np.clip(rr / 0.8, 0, 1) - 0.02 * np.cos(a) + 0.012 * np.sin(a * 3) * rr
        v[..., 2] -= 0.02
        return v
    v, f = solid(r2, y2, 36, 0.02, bend)

    def reed(p):
        a, rr = np.arctan2(p[:, 0], p[:, 2] + 0.02), np.hypot(p[:, 0], p[:, 2] + 0.02)
        c = np.where(((np.round(a * 18 / np.pi) + np.round(rr / 0.0608)) % 2 > 0.5)[:, None], rgb("#3a8f8a"), rgb("#7cc4b0"))
        rim = (rr > 0.76)[:, None]
        return np.where(rim, rgb("#e4d2a0"), c) * (0.85 + 0.3 * noise(p, 30, 2))[:, None]
    g.add(v, f, reed, tris=2600, far=0.14)
    b, bf = F.ball((0, 0.80, -0.02), 0.045, 8)
    return g.add(b, bf, flat("#e4d2a0"), far=0.0)


def headband():
    """A strip of cloth round the brow, knotted behind, its ends flying."""
    g = Gear(HEAD)
    a = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    path = np.stack([0.398 * np.sin(a), 0.27 + 0.05 * np.cos(a), 0.458 * np.cos(a) - 0.03], 1)
    b, bf, uv = F.band(path, np.stack([np.sin(a), 0 * a + 0.1, np.cos(a)], 1), 0.088, 0.024, around=8)
    s = uv[:, 0]
    cloth = lambda p: rgb("#fff4e0") * (0.66 + 0.24 * noise(p, np.array([20.0, 90.0, 20.0]), 3))[:, None]
    zig = (np.abs(((s * 5.2) % 1) - 0.5) * 2 - 0.5) * 0.7
    tint = 1 - 0.45 * (np.abs(uv[:, 1] - zig) < 0.3)
    g.add(b, bf, cloth, tint, SASH, far=0.3)
    k, kf = F.ball((0, 0.22, -0.520), 0.06, 8, (1.1, 0.9, 0.8))
    g.add(k, kf, cloth, 1.0, SASH, far=0.0)
    for dx, ln, sw in ((-0.10, 0.42, 0.10), (0.13, 0.34, -0.06)):
        t = np.linspace(0, 1, 7)[:, None]
        q = np.array([0, 0.21, -0.540]) + t * [dx, -ln, -0.10] + np.sin(t * 4) * [sw * 0.4, 0, -0.05]
        e, ef, _ = F.band(q, np.tile([0.2, 0.2, -1.0], (7, 1)), 0.10, 0.022, closed=False, tip=1.4, around=6)
        g.add(e, ef, cloth, 1.0, SASH, far=0.25)
    return g


def headdress():
    """The priest's crown: a beaded band, a gold sun over the brow, and a fan of tall feathers."""
    g = Gear(HEAD)
    a = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    path = np.stack([0.452 * np.sin(a), 0.27 + 0.05 * np.cos(a), 0.512 * np.cos(a) - 0.03], 1)
    b, bf, uv = F.band(path, np.stack([np.sin(a), 0 * a + 0.1, np.cos(a)], 1), 0.115, 0.035, around=8)
    turn = np.repeat(np.arange(40), 8)
    g.add(b, bf, np.where((turn % 4 < 2)[:, None], rgb("#f2eee2"), rgb("#3566b0")) * (1 - 0.3 * (np.abs(uv[:, 1]) > 0.7))[:, None], far=0.3)
    cols = ["#c9452f", "#f0b43a", "#3f7fd0", "#f4ead2", "#3f7fd0", "#f4ead2", "#3f7fd0", "#f0b43a", "#c9452f"]
    for back, ln in ((0.0, 1.0), (0.07, 0.72)):
        for i, col in enumerate(cols):
            if back and i % 2:
                continue
            s = (i - 4) * 0.29
            v, f, t, x = feather((np.sin(s * 1.1) * 0.42, 0.29, -0.06 - 0.10 * np.cos(s) - 0.3 * back + 0.06 * np.abs(s)), (np.sin(s) * 0.9, np.cos(s) * 1.0, -0.22 - back), (0, 0.15, 1), (0.80 - 0.05 * abs(i - 4)) * ln, 0.082, 7, 0.10)
            c = np.where((t > 0.80)[:, None], rgb("#2c2026"), np.where((t > 0.66)[:, None], rgb("#f4ead2"), rgb(col))) * (1 - 0.3 * (x == 0) * (t < 0.7))[:, None]
            g.add(v, f, c, far=0.4)
    # the sun
    d, df = lathe([0.0, 0.055, 0.085, 0.095, 0.085, 0.0], [0.028, 0.022, 0.006, -0.004, -0.014, -0.016], 16)
    sun = [(d, df)]
    for i in range(8):
        w = i * np.pi / 4
        sun.append(tube([(np.sin(w) * 0.088, 0, np.cos(w) * 0.088), (np.sin(w) * 0.15, 0, np.cos(w) * 0.15)], [0.024, 0.004], 5, 0.5, (0, 1, 0)))
    v, f = F.merge(*sun)
    v = np.stack([v[:, 0], v[:, 2] + 0.36, v[:, 1] + 0.52], 1)
    return g.add(v, out(v, f), flat("#ffc94a", 0.12), far=0.25)


def crown():
    """A crown of daisies woven on a willow ring, with broad leaves and gold berries (design/sheets/crown.webp): only those who love their god wear one."""
    g = Gear(HEAD)
    R = np.random.default_rng(5)
    a = np.linspace(0, 2 * np.pi, 48, endpoint=False)
    at = lambda w, out=1.0, up=0.0: np.stack([0.445 * out * np.sin(w), 0.33 + 0.05 * np.cos(w) + up, 0.505 * out * np.cos(w) - 0.03], -1)
    for n, ph in enumerate((0.0, 2.1, 4.2)):  # three withies wound round each other
        b, bf, _ = F.band(at(a, 1.02 + 0.045 * np.sin(a * 7 + ph), 0.036 * np.cos(a * 7 + ph)), np.stack([np.sin(a), 0 * a + 0.2, np.cos(a)], 1), 0.05, 0.044, around=6)
        g.add(b, bf, flat(("#7f9440", "#6f8238", "#8a7a48")[n], 0.3), tris=150, far=0.3)
    fan = lambda m: np.array([[0, k, k % m + 1] for k in range(1, m + 1)])
    for i in range(13):  # leaves: broad, standing up between the flowers or hanging below
        w = (i + 0.5 + R.uniform(-0.2, 0.2)) / 13 * 2 * np.pi
        o, t = np.array([np.sin(w), 0, np.cos(w)]), np.array([np.cos(w), 0, -np.sin(w)])
        down = i % 4 == 3
        d = T.unit(o * (0.55 if down else 0.3) + t * R.uniform(-0.55, 0.55) + [0, -0.7 if down else 1.0, 0])
        size, c, tone = (0.17 if down else 0.23) * R.uniform(0.9, 1.1), at(w, 1.05, -0.02 if down else 0.02), rgb("#63a83f") * (0.88 + 0.24 * R.random())
        v, f, u, x = feather(c, d, o, size, size * 0.27, 3, 0.2)
        g.add(v, f, tone * (1 - 0.22 * (x == 0))[:, None], far=0.0)
        s = T.unit(np.cross(d, o))
        v = np.array([c, c + d * size * 0.45 + s * size * 0.26, c + d * size, c + d * size * 0.45 - s * size * 0.26])
        g.middle(np.concatenate([v, v]), np.array([[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6]]), np.tile(tone, (8, 1)))
    for i in range(12):  # daisies facing out and up, and berries between them
        w = (i + R.uniform(-0.12, 0.12)) / 12 * 2 * np.pi
        o = T.unit(np.array([np.sin(w), 0.28 + R.uniform(-0.15, 0.2), np.cos(w)]))
        s = T.unit(np.cross(o, [0, 1, 0])); h = np.cross(s, o)
        if i % 3 == 2:
            for q in range(6):
                c = at(w, 1.1, 0.0) + s * 0.05 * np.cos(q * 1.26) * (q > 0) + h * 0.05 * np.sin(q * 1.26) * (q > 0) + o * 0.025 * (q == 0)
                e, ef = F.ball(c, 0.032, 6, (1, 1, 1))
                g.add(e, ef, flat("#e8ac30", 0.15), tris=14, far=0.0)
            e, ef = F.ball(at(w, 1.1, 0.0), 0.068, 6, (1, 1, 1))
            g.middle(e, ef, np.tile(rgb("#e8ac30"), (len(e), 1)), 10)
            continue
        c, r, n = at(w, 1.13, R.uniform(-0.015, 0.03)), (0.145 if i % 3 == 0 else 0.118) * R.uniform(0.95, 1.05), 10
        white = rgb("#fffaf0")
        for j in range(n):
            q = j / n * 2 * np.pi + R.uniform(-0.08, 0.08)
            d = s * np.cos(q) + h * np.sin(q)
            v, f, u, x = feather(c + o * 0.012, d + o * (0.16 + 0.1 * (j % 2)), o, r, r * 0.235, 3, 0.25)
            g.add(v[: len(v) // 2], f[: len(f) // 2], white * (0.88 + 0.12 * u)[: len(v) // 2, None], far=0.0)  # (their backs are never seen)
        e, ef = F.ball(c + o * 0.022, r * 0.33, 7, (1, 1, 1))
        g.add(e, ef, flat("#f2b322", 0.2), tris=22, far=0.0)
        for rad, lift, col, m in ((r * 0.92, 0.02, white, 8), (r * 0.38, 0.045, rgb("#f2b322"), 5)):
            q = np.linspace(0, 2 * np.pi, m, endpoint=False)
            g.middle(np.concatenate([[c + o * (lift + 0.01)], c + o * lift + rad * (s * np.cos(q)[:, None] + h * np.sin(q)[:, None])]), out_to(fan(m), o, s, h), np.tile(col, (m + 1, 1)))
    # from afar: a ring of petals, white with gold here and there
    v, f, c = [], [], []
    for i in range(12):
        w, w2 = i / 12 * 2 * np.pi, (i + 1) / 12 * 2 * np.pi
        k = len(v)
        v += [at(w, 1.16, -0.05), at(w2, 1.16, -0.05), at(w2, 1.0, 0.11), at(w, 1.0, 0.11)]
        f += [[k, k + 1, k + 2], [k, k + 2, k + 3]]
        c += [(rgb("#e8ac30"), rgb("#fffaf0"), rgb("#fffaf0"), rgb("#8fb04a"))[i % 4]] * 4
    return g.afar(np.array(v), np.array(f), np.array(c))


def out_to(f, o, s, h):
    """A fan laid out along `s` and `h`, its faces towards `o`."""
    return f if np.cross(s, h) @ o > 0 else f[:, ::-1]


# ---------------------------------------------------------------- tools

def handle(a, b, r0=0.0085, r1=0.0095, wob=0.0025, rows=8):
    t = np.linspace(0, 1, rows)
    p = np.stack([wob * np.sin(t * 7 + 1), a + (b - a) * t, wob * np.cos(t * 5)], 1)
    return tube(p, r0 + (r1 - r0) * t, 7)


def lashing(y, r=0.0125, n=4, z=0.0):
    """Turns of cord round a joint."""
    m = [F.band(np.stack([np.sin(a) * r, np.full(10, y + (i - (n - 1) / 2) * 0.0065), z + np.cos(a) * r], 1), np.stack([np.sin(a), 0 * a, np.cos(a)], 1), 0.0062, 0.0055, around=5)[:2] for i in range(n) for a in [np.linspace(0, 2 * np.pi, 10, endpoint=False)]]
    return F.merge(*m)


STEEL = lambda edge: lambda p: rgb("#77828c") * (0.72 + 0.4 * noise(p, 60, 3))[:, None] * (1 - edge(p))[:, None] + rgb("#dfe7ec") * edge(p)[:, None]


def hoe():
    g = Gear(FIST)
    g.add(*handle(-0.14, 0.53), wood())

    def blade(q):
        w = 0.034 + 0.010 * (q[:, 2] + 1) / 2
        z = 0.012 + (q[:, 2] + 1) / 2 * 0.078
        return np.stack([q[:, 0] * w, 0.522 + q[:, 1] * (0.0065 - 0.0045 * (q[:, 2] + 1) / 2) - 0.25 * z + 2.2 * z * z, z], 1)
    g.add(*block(4, 1, 5, blade), STEEL(lambda p: smooth(p[:, 2], 0.066, 0.086)), far=0.35)
    g.add(*tube([(0, 0.515, -0.014), (0, 0.52, 0.022)], [0.015, 0.0135], 8, up=(0, 1, 0)), flat("#5d666e"), far=0.4)
    return g.add(*lashing(0.435), flat("#c9ad78", 0.3), far=0.15)


def axe():
    g = Gear(FIST)
    t = np.linspace(0, 1, 10)
    p = np.stack([0 * t, -0.13 + 0.40 * t, 0.012 * np.sin(t * np.pi * 1.1) - 0.006], 1)
    g.add(*tube(p, np.interp(t, [0, 0.08, 0.2, 1], [0.0125, 0.0115, 0.009, 0.0095]), 8, 1.35), wood("#9a6a3e"))

    def head(q):
        z = (q[:, 2] + 1) / 2
        y = 0.018 + 0.036 * smooth(z, 0.25, 1.0) ** 1.2
        return np.stack([q[:, 0] * (0.0125 * (1 - 0.93 * smooth(z, 0.3, 1.0))), 0.238 + q[:, 1] * y - 0.010 * z * (q[:, 1] < 0), -0.022 + z * 0.112 + 0.012 * (1 - q[:, 1] ** 2) * smooth(z, 0.8, 1)], 1)
    g.add(*block(1, 6, 8, head), STEEL(lambda p: smooth(p[:, 2], 0.066, 0.078)), far=0.35)
    return g.add(*lashing(0.205, 0.0135, 3), flat("#c9ad78", 0.3), far=0.15)


def rod():
    """A springy pole with cord whipped round it."""
    g = Gear(FIST)
    t = np.linspace(0, 1, 14)
    p = np.stack([0.004 * np.sin(t * 9) * t, -0.16 + 1.02 * t, 0.15 * np.clip((t - 0.38) / 0.62, 0, 1) ** 2], 1)  # (straight as far up as it is held)
    pole = tube(p, 0.0095 * (1 - t) + 0.0026, 7)
    g.add(*pole, lambda q: np.where((((q[:, 1] + 0.2) * 9) % 1 < 0.22)[:, None], rgb("#e0c68c"), wood("#a5814a", "#7a5a30")(q)), far=0.35)
    # the line, down from the tip and back to be held along the pole
    tip = p[-1]
    line = np.stack([0.008 * np.ones(8), np.linspace(tip[1], -0.02, 8), np.interp(np.linspace(0, 1, 8), [0, 0.5, 1], [tip[2] + 0.004, 0.10, 0.018])], 1)
    return g.add(*tube(line, 0.0012, 3), flat("#efe9d8"), far=0.0)


def mallet():
    g = Gear(FIST)
    g.add(*handle(-0.075, 0.185, 0.0085, 0.0105, 0.001, 5), wood("#9a6a3e"))
    z = np.array([-0.062, -0.058, -0.03, 0.0, 0.03, 0.058, 0.062])
    r = np.array([0.031, 0.036, 0.0335, 0.0325, 0.0335, 0.036, 0.031])
    v, f = tube(np.stack([0 * z, 0 * z + 0.165, z], 1), r, 14, up=(0, 1, 0))
    ends = lambda p: np.where((np.abs(p[:, 2]) > 0.0595)[:, None], rgb("#d9b681") * (0.75 + 0.35 * np.sin(np.hypot(p[:, 0], p[:, 1] - 0.165) * 900))[:, None], wood("#a87748", "#744c2a", 2)(p))
    g.add(v, f, ends, far=0.4)
    for s in (-0.04, 0.04):
        a = np.linspace(0, 2 * np.pi, 16, endpoint=False)
        g.add(*F.band(np.stack([np.sin(a) * 0.0345, 0.165 + np.cos(a) * 0.0345, 0 * a + s], 1), np.stack([np.sin(a), np.cos(a), 0 * a], 1), 0.009, 0.005, around=5)[:2], flat("#6d767e"), far=0.0)
    return g


def staff():
    """The priest's staff: a sun of gold on a pole, cloth and feathers under it."""
    g = Gear(FIST)
    g.add(*handle(-0.14, 0.88, 0.0105, 0.0095, 0.004, 12), wood("#7a4f2d", "#4b2e1a"))
    c = np.array([0, 0.935, 0])
    a = np.linspace(0, 2 * np.pi, 24, endpoint=False)
    ring = tube(np.concatenate([np.stack([np.sin(a) * 0.050, np.cos(a) * 0.050, 0 * a], 1), [[0, 0.050, 0]]]) + c, 0.0082, 7)
    sun = [ring, F.ball(c, 0.022, 10)[:2]]
    for i in range(12):
        w, ln = i * np.pi / 6, 0.092 if i % 2 == 0 else 0.076
        sun.append(tube([c + np.array([np.sin(w), np.cos(w), 0]) * 0.054, c + np.array([np.sin(w), np.cos(w), 0]) * ln], [0.0075, 0.0016], 5))
    for i in range(4):
        w = i * np.pi / 2 + np.pi / 4
        sun.append(tube([c + np.array([np.sin(w), np.cos(w), 0]) * 0.02, c + np.array([np.sin(w), np.cos(w), 0]) * 0.047], 0.004, 5))
    v, f = F.merge(*sun)
    g.add(v, f, lambda p: rgb("#ffc540") * (0.85 + 0.25 * noise(p, 50, 3))[:, None], far=0.3)
    g.add(*lashing(0.855, 0.0135, 5), flat("#f2eee2"), 1.0, DYED, far=0.2)
    for s, col in ((-1, "#f4ead2"), (1, "#c9452f"), (0.2, "#3f7fd0")):
        v, f, t, x = feather((s * 0.010, 0.845, 0.010), (s * 0.35, -1, 0.10), (0, 0, 1), 0.115, 0.014, 5, 0.1)
        g.add(v, f, np.where((t > 0.7)[:, None], rgb("#2c2026"), rgb(col)), far=0.5)
    return g


def planks():
    """Fresh-cut timber on the shoulder."""
    g = Gear(SHOULDER)
    rand = np.random.default_rng(3)
    for i, (x, y, yaw, w) in enumerate(((0.0, 0.0, 0.0, 0.030), (0.004, 0.0195, 0.05, 0.027), (-0.006, 0.037, -0.04, 0.0245))):
        def plank(q, x=x, y=y, yaw=yaw, w=w):
            z = q[:, 2] * (0.30 - 0.02 * i)
            p = np.stack([x - 0.02 + q[:, 0] * w + z * (yaw - 0.05), y + q[:, 1] * 0.0088 - 0.10 * z + 0.03 * z * z, z + 0.03], 1)
            return p + [0.0, 0.058, 0.0]
        end = 0.30 - 0.02 * i
        grain = wood("#c79a62", "#94673a", 2)
        g.add(*block(3, 1, 10, plank), lambda p, e=end: np.where((np.abs(p[:, 2] - 0.03) > e - 0.004)[:, None], rgb("#e8cd9c"), grain(p)), far=0.3)
    return g


def baby():
    """A sleeping baby in a shawl of the tribe's colour, lying along the left arm."""
    g = Gear(BREAST)
    LIE = -0.012
    # along x: head at the left elbow (+x), feet to the right
    x = np.linspace(-1, 1, 15)
    r = 0.052 * np.interp(x, [-1, -0.9, -0.5, 0.1, 0.5, 0.75, 1], [0.12, 0.42, 0.72, 0.96, 0.98, 0.86, 0.62])
    path = np.stack([0.020 + x * 0.105, LIE + 0.028 * x + 0.012 * x * x, 0.135 + 0.0 * x], 1)
    v, f = tube(path, r, 16, up=(0, 1, 0))
    turns = np.arctan2(v[:, 2] - 0.135, v[:, 1] - LIE)
    # folds of the wrapping, winding round
    k = np.sin(v[:, 0] * 95 + turns * 1.5)
    v += T.unit(v - np.stack([v[:, 0], np.interp(v[:, 0], path[:, 0], path[:, 1]), 0 * v[:, 0] + 0.135], 1)) * (0.0028 * k)[:, None]
    border = np.abs(np.sin(v[:, 0] * 47.5 + turns * 0.75)) < 0.12
    g.add(v, f, lambda p: rgb("#fff6e6") * (0.86 + 0.2 * noise(p, 60, 2))[:, None], np.where(border, 0.0, 0.75), DYED, far=0.25)
    c = np.array([0.128, LIE + 0.039, 0.142])
    h, hf = F.ball(c, 0.0385, 18, (1.05, 1.0, 1.0))
    n = T.unit(h - c)
    face = n @ T.unit(np.array([0.25, 0.75, 0.75]))
    cheeks = np.exp(-((np.linalg.norm(n - T.unit(np.array([0.0, 0.55, 0.95])), axis=1) / 0.3) ** 2)) + np.exp(-((np.linalg.norm(n - T.unit(np.array([0.55, 0.75, 0.6])), axis=1) / 0.3) ** 2))
    g.add(h, hf, np.ones(3) * (1 - 0.12 * cheeks[:, None] * np.array([0.0, 1, 1])), 1.0, F.SKIN, far=0.3)
    nose, nf = F.ball(c + T.unit(np.array([0.25, 0.75, 0.75])) * 0.038, 0.0062, 6)
    g.add(nose, nf, np.ones((len(nose), 3)) * 0.96, 1.0, F.SKIN, far=0.0)
    for s in (-1, 1):  # eyes shut, two dark curves
        e = T.unit(np.array([0.25, 0.75, 0.75]))
        up = T.unit(np.cross(e, [0, -0.6, 0.6]) * 1.0)
        side = np.cross(up, e)
        a = np.linspace(-1, 1, 5)[:, None]
        q = c + T.unit(e + side * (s * 0.42 + a * 0.16) + up * (0.10 - 0.07 * (1 - a**2))) * 0.0388
        g.add(*tube(q, 0.0013, 4), flat("#3a241a"), far=0.0)
    # the shawl's hood round its head
    e = T.unit(np.array([0.25, 0.75, 0.75]))
    u1 = T.unit(np.cross(e, [0, 1.0, 0]))
    u2 = np.cross(e, u1)
    a = np.linspace(0, 2 * np.pi, 28, endpoint=False)
    # from inside the rim, over its rolled edge, and round the back of the head
    hood = np.concatenate([c - np.array([-0.002, 0.004, 0.004]) + r_ * (np.cos(t_) * e + np.sin(t_) * (np.cos(a)[:, None] * u1 + np.sin(a)[:, None] * u2)) for t_, r_ in [(1.12, 0.040), (1.02, 0.044), (0.98, 0.0475), (1.03, 0.0505), (1.13, 0.0500), (1.3, 0.0475), *((x_, 0.0462) for x_ in np.linspace(1.5, 3.05, 9))]])
    hdf = np.array([[i * 28 + j, (i + 1) * 28 + j, (i + 1) * 28 + (j + 1) % 28, i * 28 + (j + 1) % 28] for i in range(14) for j in range(28)])
    hdf = np.concatenate([hdf[:, [0, 1, 2]], hdf[:, [0, 2, 3]]])
    hdf = out(hood, hdf)
    g.add(hood, hdf, lambda p: rgb("#fff6e6") * (0.8 + 0.2 * noise(p, 60, 2))[:, None], 0.75, DYED, far=0.35)
    return g


def basket():
    """An empty harvest basket (design/sheets/food-props.webp), held in both hands: the origin is the middle of its rim, y up."""
    g = Gear(FIST)
    R0, H = 0.118, 0.082
    rows, stakes = 6, 11
    wall = lambda t: R0 * (0.66 + 0.34 * t**0.6)
    # withies laid round and round, in front of one stake and behind the next, each row the other way about
    a = np.linspace(0, 2 * np.pi, stakes * 4 + 1)
    tones = ["#dfba7c", "#b98a50", "#d2a767", "#a87843", "#e2c084", "#bd8f55"]
    for k in range(rows):
        t = (k + 0.5) / rows
        # (an odd number of stakes, so one spiral of cane would do the same)
        r = wall(t) + 0.0042 * np.sin(a * stakes + np.pi * k)
        ring = tube(np.stack([np.sin(a) * r, 0 * a - H * (1 - t), np.cos(a) * r], 1), H / rows * 0.60, 5, 1.0, (0, 1, 0))
        def cane(p, c=rgb(tones[k]), k=k):
            q = np.arctan2(p[:, 0], p[:, 2])
            deep = 0.5 - 0.5 * np.sin(q * stakes + np.pi * k) * np.sign(np.hypot(p[:, 0], p[:, 2]) - wall((k + 0.5) / rows))
            return c * (1 - 0.42 * deep)[:, None] * (0.9 + 0.2 * noise(p, 60, 3))[:, None]
        g.add(*ring, cane, far=0.22)
    # the floor: a coil
    rr = np.linspace(0.004, 0.70 * R0, 11)
    v, f = lathe(rr, -H + 0.004 + 0.0022 * (np.arange(11) % 2), 22)
    f = np.asarray(f)
    f = f if np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])[:, 1].sum() > 0 else f[:, ::-1]
    v, f = np.concatenate([v, v - [0, 0.007, 0]]), np.concatenate([f, f[:, ::-1] + len(v)])
    g.add(v, f, lambda p: rgb("#b48a52") * (0.62 + 0.5 * ((np.hypot(p[:, 0], p[:, 2]) / 0.0158) % 1 > 0.5))[:, None], far=0.2)
    # the rolled rim and its cord
    a = np.linspace(0, 2 * np.pi, 65)
    g.add(*tube(np.stack([np.sin(a) * R0, 0.004 + 0 * a, np.cos(a) * R0], 1), 0.0125, 7, up=(0, 1, 0)),
          lambda p: np.where((((np.arctan2(p[:, 0], p[:, 2]) * 8 / np.pi + p[:, 1] * 40) % 1) < 0.3)[:, None], rgb("#744a26"), rgb("#ecd19a")), far=0.2)
    for s in (-1, 1):
        w = np.linspace(-1, 1, 9)
        k = np.sqrt(np.clip(1 - w**2, 0, 1))
        g.add(*tube(np.stack([s * (R0 + 0.004 + 0.032 * k), 0.004 + 0.012 * k, w * 0.036], 1), 0.0075, 6, up=(0, 1, 0)), flat("#dcbc80", 0.3), far=0.3)
    rand = np.random.default_rng(5)
    for _ in range(6):
        q, z = rand.uniform(0, 6.28), rand.uniform(0, 0.06)
        b, bf = F.ball((np.sin(q) * z, -H + 0.012, np.cos(q) * z), 0.005, 5, (1.6, 0.8, 1.0))
        g.add(b, bf, flat("#f2c84f"), far=0.0)
    # far off: a cup, light outside and dark within
    v, f = lathe([0.076, 0.128, 0.092, 0.001], [-0.082, 0.008, 0.004, -0.060], 6)
    return g.afar(v, f, lambda p: np.where((p[:, 1] > 0)[:, None], rgb("#ecd19a"), np.where((np.hypot(p[:, 0], p[:, 2]) < 0.03)[:, None], rgb("#5a3c20"), rgb("#b98a50"))))


def ear(root, way, ln=0.075, w=0.0125):
    """One heavy ear of wheat: grains two by two, coming to a point, and a few beards."""
    way = T.unit(np.asarray(way, float))
    t = np.linspace(0, 1, 9)
    r = w * np.array([0.35, 0.95, 0.72, 1.05, 0.75, 1.0, 0.66, 0.74, 0.08])
    side = T.unit(np.cross(way, [0.3, 0.2, 1.0]))
    m = [tube(np.asarray(root) + way * (t * ln)[:, None], r, 5, 0.75, side)]
    for k in (-1, 0, 1):
        a = np.asarray(root) + way * ln * (0.62 + 0.1 * k)
        m.append(tube(np.stack([a, a + (way + side * 0.32 * k) * ln * 0.75]), [0.0022, 0.0006], 3))
    return F.merge(*m)


def bundle(at, way, ln, waist, spread, n=30, ears=40, seed=4):
    """A sheaf lying along `way`, its middle at `at`: (its heart, single stalks, band, ears)."""
    way = T.unit(np.asarray(way, float))
    a1 = T.unit(np.cross(way, [0, 1, 0.01]))
    a2 = np.cross(a1, way)
    rand = np.random.default_rng(seed)
    t = np.linspace(-1, 1, 11)
    prof = np.interp(t, [-1, -0.55, -0.1, 0.1, 0.55, 1], [waist * 1.55, waist * 1.2, waist, waist, waist * 1.3, spread])
    v, f = lathe(np.r_[0.001, prof, 0.001], np.r_[-1, t, 1.0] * ln / 2, n, lambda v, a, u: v * np.where(np.arange(n) % 2, 1.0, 0.90)[None, :, None] ** np.array([1, 0, 1]))
    put = lambda q: np.asarray(at) + q[:, :1] * a1 + q[:, 1:2] * way + q[:, 2:] * a2
    stalks = (put(v), out(put(v), f))
    # single stalks over it, each its own length and tone
    straws = []
    for i in range(46):
        q, w = i * 2.39996, rand.uniform(0.9, 1.06)
        rr = prof * w
        wob = q + 0.18 * np.sin(t * 2 + i)
        y = np.linspace(-1 - rand.uniform(0, 0.07), 0.95, 11) * ln / 2
        straws.append(tube(put(np.stack([np.sin(wob) * rr, y, np.cos(wob) * rr], 1)[::2]), rand.uniform(0.0042, 0.0062), 4))
    a = np.linspace(0, 2 * np.pi, 17)
    band = tube(put(np.stack([np.sin(a) * waist * 1.02, 0 * a, np.cos(a) * waist * 1.02], 1)), 0.0095, 6, 1.6, way)
    heads = []
    for i in range(ears):
        k, q = np.sqrt((i + 0.5) / ears), i * 2.39996
        root = np.array([np.sin(q) * k * spread, ln / 2 - 0.03 - 0.025 * k + rand.uniform(-0.012, 0.012), np.cos(q) * k * spread])
        d = np.array([np.sin(q) * k * 0.75, 1.0, np.cos(q) * k * 0.75])
        heads.append(ear(put(root[None])[0], d[0] * a1 + d[1] * way + d[2] * a2 - np.array([0, 0.18 * k, 0])))
    return stalks, straws, band, F.merge(*heads)


def sheaf():
    """Cut wheat over the shoulder, ears behind."""
    g = Gear(SHOULDER)
    s, ss, b, e = bundle((-0.092, 0.112, -0.05), (-0.42, 0.40, -1), 0.55, 0.050, 0.115)
    straw = lambda p: rgb("#dcb25a") * (0.62 + 0.62 * noise(p, np.array([110.0, 90.0, 6.0]), 3))[:, None]
    g.add(*s, lambda p: straw(p) * 0.6, tris=300, far=0.4)
    for i, q in enumerate(ss):
        g.add(*q, rgb(["#f3d489", "#d9a94c", "#e8c06a", "#c08c38"][i % 4]), far=0.3)
    g.add(*b, flat("#9a6c2c", 0.4, 90), far=0.3)
    g.add(*e, lambda p: rgb("#f0bd45") * (0.72 + 0.5 * noise(p, 80, 2))[:, None], tris=2600, far=0.22)
    way = T.unit(np.array([-0.42, 0.40, -1]))
    at = lambda u: np.array([-0.092, 0.112, -0.05]) + way * u
    v, f = tube([at(-0.29), at(0), at(0.25), at(0.37)], [0.075, 0.050, 0.115, 0.05], 5)
    return g.afar(v, f, lambda p: np.where((((p - at(0)) @ way) > 0.2)[:, None], rgb("#f0bd45"), rgb("#cfa14c")))


def sickle():
    """A curved iron blade on a short handle bound with cord."""
    g = Gear(FIST)
    g.add(*handle(-0.055, 0.082, 0.0105, 0.0120, 0.0, 4), wood("#b07a48"))
    g.add(*tube([(-0.002, 0.07, 0), (-0.011, 0.098, 0)], [0.0085, 0.0045], 6), flat("#77828c"), far=0.0)
    g.add(*lashing(0.068, 0.0135, 3), flat("#dcc08a", 0.3), far=0.0)
    n = 15
    t = np.linspace(0, 1, n)
    rout = 0.128 * (1 - 0.06 * t)
    wide = 0.040 * np.interp(t, [0, 0.12, 0.5, 0.85, 1], [0.35, 0.8, 1.0, 0.72, 0.06])
    ang = np.linspace(-2.45, 1.05, n)  # measured round the blade's middle, 0 straight up
    mid = np.array([0.193, 0.068])
    pt = lambda r: np.stack([mid[0] + np.cos(ang) * r, mid[1] + np.sin(ang) * r], 1)  # (y, z)
    o, i = pt(rout), pt(rout - wide)
    th = 0.0045
    rows = [np.c_[np.full(n, x), q] for x, q in ((-th, o), (th, o), (0.0006, i), (-0.0006, i))]
    v = np.concatenate(rows)
    f = []
    for r in range(4):
        p, q = r * n, ((r + 1) % 4) * n
        for k in range(n - 1):
            f += [[p + k, q + k, q + k + 1], [p + k, q + k + 1, p + k + 1]]
    f += [[0, n, 2 * n], [0, 2 * n, 3 * n]]
    f = np.asarray(f)
    v = v[f].reshape(-1, 3)
    inner = np.repeat(np.linalg.norm(v[:, 1:].reshape(-1, 3, 2) - mid, axis=2) < 0.104, 1, 0).reshape(-1)
    f = np.arange(len(v)).reshape(-1, 3)
    # each face looks away from the middle line of the blade
    cr = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    line = mid + (v[f].mean(1)[:, 1:] - mid) * (0.108 / np.maximum(np.linalg.norm(v[f].mean(1)[:, 1:] - mid, axis=1), 1e-6))[:, None]
    away = np.c_[v[f].mean(1)[:, 0] * 40, v[f].mean(1)[:, 1:] - line]
    f = np.where(((cr * away).sum(1) < 0)[:, None], f[:, ::-1], f)
    v = np.stack([v[:, 1 + 1], v[:, 1], -v[:, 0]], 1)  # it lies flat: the curve opens the way the sickle sweeps
    return g.add(v, f, np.where(inner[:, None], rgb("#dfe7ec"), rgb("#4d5760")), far=0.5)


def torch():
    """A raider's torch (design/sheets/torch.webp): a crooked stick, a fat bundle of scorched cloth tied on with rope, and under it a strip of
    red with two broad ends. Its fire is drawn by src/render/torches.ts, at the top of it (0.31 up)."""
    g = Gear(FIST)
    t = np.linspace(0, 1, 10)
    at = lambda y: np.array([0.006 * np.sin(y * 17 + 1), y, 0.008 * np.sin(y * 11)])
    p = np.stack([at(y) for y in -0.15 + 0.40 * t])
    g.add(*tube(p, np.interp(t, [0, 0.1, 0.45, 1], [0.0115, 0.0125, 0.0105, 0.0135]), 8), wood("#6b442a", "#3d2415"), far=0.35)
    for y, w in ((0.06, 1.1), (-0.07, -0.6)):  # where side shoots were cut off
        k = at(y)
        g.add(*tube([k, k + np.array([np.sin(w) * 0.021, 0.014, np.cos(w) * 0.021])], [0.0075, 0.0055], 6), wood("#7a5233", "#4b2e1a"), far=0.0)
    # the head: a fat bundle of cloth gathered in by rope, its top burnt open in a ragged hem
    top = at(0.25)
    n = 26
    prof = [(0.200, 0.0150), (0.210, 0.0300), (0.225, 0.0440), (0.245, 0.0530), (0.268, 0.0560), (0.292, 0.0540), (0.311, 0.0485), (0.308, 0.0410), (0.296, 0.0330), (0.288, 0.0)]
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    rows = []
    for k, (y, r) in enumerate(prof):
        pleat = 0.11 * np.cos(a * 8 + 0.7 * np.sin(a * 2)) * np.interp(y, [0.20, 0.228, 0.272], [1, 0.9, 0.0]) if k < 6 else 0
        lump = 0.05 * np.sin(a * 3 + 1) + 0.03 * np.sin(a * 5 + k * 0.4)
        torn = (0.0065 * np.sin(a * 7 + 1) + 0.0045 * np.sin(a * 13)) if k in (6, 7) else 0
        R = r * (1 + pleat + lump)
        rows.append(np.stack([top[0] + np.sin(a) * R, y + torn + 0 * a, top[2] + np.cos(a) * R], 1))
    v = np.concatenate(rows)
    f = np.array([t for k in range(len(prof) - 1) for q in range(n) for t in ([k * n + q, k * n + (q + 1) % n, (k + 1) * n + (q + 1) % n], [k * n + q, (k + 1) * n + (q + 1) % n, (k + 1) * n + q])])
    def rag(q):
        turned = np.arctan2(q[:, 0] - top[0], q[:, 2] - top[2])
        char = smooth(q[:, 1] + 0.020 * np.sin(turned * 3 + 0.5) + 0.016 * noise(q, 45, 3), 0.266, 0.306)[:, None]
        inside = (np.hypot(q[:, 0] - top[0], q[:, 2] - top[2]) < 0.043)[:, None] & (q[:, 1] > 0.28)[:, None]
        c = rgb("#b08c5c") * (1 - char) + rgb("#1b1310") * char
        return np.where(inside, rgb("#5a2410"), c) * (0.74 + 0.34 * noise(q, 60, 3))[:, None]
    g.add(v, f, rag, far=0.3)
    g.add(*lashing(0.204, 0.0190, 4), flat("#a8834f", 0.35), far=0.15)
    dyed = lambda p: rgb("#f6efe2") * (0.8 + 0.3 * noise(p, 60, 2))[:, None]
    g.add(*tube([at(0.158), at(0.172), at(0.186)], [0.0165, 0.0185, 0.0170], 12), dyed, 1.0, DYED, far=0.35)
    for s, ln in ((-1, 0.125), (1, 0.100)):  # the strip's two ends, broad and torn, hanging and curling
        q = np.linspace(0, 1, 8)
        c = np.stack([s * (0.014 + 0.036 * q + 0.006 * np.sin(q * 5)), 0.176 - ln * q, 0.010 + 0.016 * np.sin(q * 3.6 + s)], 1)
        wide = np.array([0.85, 0.25 * s, 0.55]) * 0.0165 * np.interp(q, [0, 1], [0.55, 1.15])[:, None]
        v = np.concatenate([c - wide, c + wide])
        v[7, 1] -= 0.014
        v[15, 1] += 0.008
        f = np.array([t for i in range(7) for t in ([i, i + 8, i + 9], [i, i + 9, i + 1])])
        g.add(np.concatenate([v, v]), np.concatenate([f, f[:, ::-1] + 16]), dyed, 1.0, DYED, far=0.4)
    v, f = tube([(0, -0.15, 0), (0, 0.20, 0), (top[0], 0.24, top[2]), (top[0], 0.305, top[2])], [0.011, 0.012, 0.052, 0.048], 5)
    return g.afar(v, f, lambda q: np.where((q[:, 1] > 0.28)[:, None], rgb("#2a1d16"), np.where((q[:, 1] > 0.21)[:, None], rgb("#a07e52"), rgb("#6b442a"))))


def pole():
    """For pushing a raft along."""
    g = Gear(FIST)
    return g.add(*handle(-0.62, 0.52, 0.0110, 0.0085, 0.005, 12), wood("#8f6a40", "#5e4022"))


def laden():
    """The harvest basket heaped with what the store holds: loaves, apples, ears of wheat. Held as the empty one is."""
    g = basket()
    g.bits = [b for b in g.bits if not b["afar"]]
    rand = np.random.default_rng(9)
    crust = lambda p: (rgb("#c98a45") * 0.9 + rgb("#3a2008") * 0.0) * (0.72 + 0.5 * noise(p, 45, 3))[:, None]
    v, f = F.ball((0, -0.030, 0), 0.098, 16, (1, 0.42, 1))[:2]
    g.add(v, f, flat("#c9a04e", 0.3, 50), far=0.4)
    for i, (x, z, a) in enumerate([(-0.040, 0.030, 0.5), (0.046, -0.022, 1.9), (0.006, -0.052, 3.0)]):  # loaves, slashed across
        d = np.array([np.cos(a), 0.10, np.sin(a)])
        v, f = tube([np.array([x, 0.030 + 0.007 * i, z]) + d * s for s in np.linspace(-0.047, 0.047, 9)], 0.028 * np.sqrt(np.clip(1 - np.linspace(-0.97, 0.97, 9) ** 2, 0.03, 1)), 10)
        g.add(v, f, lambda p, d=d, o=np.array([x, 0, z]): np.where((np.abs(np.sin(((p - o) @ d) * 105)) < 0.30)[:, None] & (p[:, 1] > 0.045)[:, None], rgb("#f0d29a"), crust(p)), far=0.35)
    for i in range(8):  # apples in the gaps
        q, r = i * 0.785 + 0.3, 0.066 + 0.018 * (i % 2)
        v, f = F.ball((np.sin(q) * r, 0.018 + 0.010 * (i % 3), np.cos(q) * r), 0.0185, 9, (1, 0.92, 1))[:2]
        red = rgb(("#c33a24", "#d9a032", "#a8b23e")[i % 3])
        g.add(v, f, lambda p, red=red: red * (0.75 + 0.45 * noise(p, 60, 2))[:, None], far=0.3)
    for q in (0.9, 2.7, 4.6):
        way = np.array([np.sin(q) * 0.8, 0.75, np.cos(q) * 0.8])
        g.add(*ear((np.sin(q) * 0.062, 0.022, np.cos(q) * 0.062), way, 0.085, 0.0125), flat("#e8c05c", 0.25), far=0.15)
    v, f = lathe([0.076, 0.128, 0.085, 0.001], [-0.082, 0.008, 0.045, 0.060], 6)
    return g.afar(v, f, lambda p: np.where((p[:, 1] > 0.02)[:, None], rgb("#c98a45"), rgb("#b98a50")))


ALL = dict(torch=torch, pole=pole, laden=laden, strawhat=strawhat, cap=cap, reedhat=reedhat, headband=headband, headdress=headdress, hoe=hoe, axe=axe, rod=rod, mallet=mallet, staff=staff, planks=planks, baby=baby, basket=basket, sheaf=sheaf, sickle=sickle, crown=crown)


def write(name):
    g = ALL[name]()
    occ = []
    if g.slot == HEAD:  # the head inside darkens the lining
        p = P.person("man")
        s = T.Scalp("man").s * 2
        v, f = F.H.faces and p.v, F.H.faces("body")
        head = P.shares()[:, P.BONES.index("head")] > 0.5
        f = f[head[f].all(1)]
        u, inv = np.unique(f, return_inverse=True)
        occ = [dict(v=(v[u] - p.skull) / s, f=inv.reshape(-1, 3))]
    reach = 0.35 if g.slot == HEAD else 0.05
    levels = [[], [], []]  # in the hand, across the square, and from afar
    own = any(b["afar"] for b in g.bits)
    g.bits.sort(key=lambda b: b["afar"])
    solids = [dict(v=b["v"], f=b["f"]) for b in g.bits]
    for i, b in enumerate(g.bits):
        n = C.normals(b["v"], b["f"])
        col = b["col"](b["v"]) if callable(b["col"]) else np.broadcast_to(np.asarray(b["col"], float), (len(b["v"]), 3))
        tint = np.broadcast_to(np.asarray(b["tint"], float), (len(b["v"]),))
        # (a stand-in has its own shade only: it lies among the very things it stands for)
        ao = K.shadow([solids[i], *([] if b["middle"] else occ), *[s for j, s in enumerate(solids) if j != i and not g.bits[j]["afar"] and not g.bits[j]["middle"] and not b["afar"] and not b["middle"]]], reach, 48)
        m = dict(v=b["v"], f=b["f"], n=n, a=dict(c=np.clip(col * F.shaded(ao)[:, None] * 0.8, 0, 1), t=tint[:, None]))
        for l in (0, 1, 2):
            tris = int(b["tris"] * (1, b["far"], b["far"] * 0.22)[l])
            if b["afar"]:
                tris = len(b["f"]) if l == 2 else 0
            elif (own and l == 2) or (b["middle"] and l != 1):
                tris = 0
            if tris < 4:
                continue
            q = m if b["afar"] or tris >= len(b["f"]) else K.simplify(m, tris)
            levels[l].append((b["kind"], q))
    packed = []
    for ms in levels:
        j = K.join([m for _, m in ms])
        k = len(j["v"])
        packed.append(dict(v=j["v"], n=j["n"], f=j["f"], kind=np.concatenate([np.full(len(m["v"]), kd) for kd, m in ms]), part=np.full(k, g.slot), bi=np.zeros((k, 4)), bw=np.tile([1.0, 0, 0, 0], (k, 1)),
                           rgbt=np.concatenate([j["a"]["c"], j["a"]["t"]], 1), uv=None))
    packed[0].update(moves=0, morph=np.zeros((0, 5, 3)))
    data, _ = F.pack(packed)
    open(os.path.join(F.OUT, f"{name}.bin"), "wb").write(data)
    print(name, [len(m["f"]) for m in packed], len(data) // 1024, "KB", flush=True)


if __name__ == "__main__":
    for name in [a for a in sys.argv[1:] if a in ALL] or list(ALL):
        write(name)
