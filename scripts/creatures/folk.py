"""The villagers: bodies (people.py), draped clothes (wardrobe.py), hair (tresses.py), belts, sandals and jewellery, painted,
baked into textures and written for the game (src/assets/folk/*.bin and *.webp; read by src/render/folk.ts).

  python folk.py [man woman elder granny child] [--quick]      `--quick`: half-size textures, coarse shadows, for a look
"""
from __future__ import annotations

import json
import os
import struct
import sys
import time

import numpy as np
from scipy.spatial import cKDTree

import bake as K
import cloth as C
import grip as GR
import human as H
import people as P
import tresses as T
import wardrobe as WD

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
OUT = os.path.join(ROOT, "src", "assets", "folk")
QUICK = "--quick" in sys.argv

# what gives a surface its colour in the game
PLAIN, SKIN, DYED, HAIR, SASH, EYE = range(6)
# what each villager may or may not have on (one bit each; see `parts` in villagers.ts)
ALWAYS, OUTFIT_A, OUTFIT_B, HAIR_A, HAIR_B, BEARD, WRAP, TRINKET = range(8)
MORPHS = ("blink", "smile", "jaw", "brow", "frown")
FACES = dict(blink=dict(eyeBlinkLeft=1, eyeBlinkRight=1), smile=dict(mouthSmileLeft=0.8, mouthSmileRight=0.8, cheekSquintLeft=0.6, cheekSquintRight=0.6, mouthDimpleLeft=0.3, mouthDimpleRight=0.3),
             jaw=dict(jawOpen=0.8), brow=dict(browInnerUp=1, browOuterUpLeft=0.8, browOuterUpRight=0.8, eyeWideLeft=0.6, eyeWideRight=0.6),
             frown=dict(mouthFrownLeft=0.9, mouthFrownRight=0.9, browInnerUp=0.7, mouthPucker=0.15))

smooth = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
rgb = lambda h: np.array([int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)])


def noise(p, freq, seed=0):
    """Smooth random values 0..1 through space."""
    q = np.asarray(p) * freq + seed * 17.3
    i = np.floor(q).astype(np.int64)
    t = q - i
    t = t * t * (3 - 2 * t)
    out = 0
    for c in range(8):
        d = np.array([(c >> k) & 1 for k in range(3)])
        j = i + d
        h = (j[..., 0] * 73856093 ^ j[..., 1] * 19349663 ^ j[..., 2] * 83492791 ^ seed * 2654435) & 0xFFFFFF
        h = (h * 1103515245 + 12345) & 0x7FFFFFFF
        out = out + (h / 0x7FFFFFFF) * np.prod(np.where(d, t, 1 - t), -1)
    return out


class Who:
    """One villager being put together."""

    def __init__(self, kind):
        self.kind, self.p, self.fit = kind, P.person(kind), WD.Fit(kind)
        self.k, self.at = self.fit.k, self.p.at
        self.pieces = []
        f = H.faces("body")
        self.skin = (self.p.v, f, C.normals(self.p.v, f))
        used = np.unique(f)
        self.body = (cKDTree(self.p.v[used]), used)
        self.faces = {m: sum(k * self.p.expression(n) for n, k in FACES[m].items()) for m in MORPHS}

    # ---- which bones move a point

    def follow(self, v, k=10, only=None):
        """The weights of the body right under each point."""
        if only is not None:
            w = np.zeros((len(v), len(P.BONES)))
            w[:, P.BONES.index(only)] = 1
            return w
        d, i = self.body[0].query(v, k=k, workers=-1)
        g = 1 / np.maximum(d, 1e-4) ** 1.5
        return (P.shares()[self.body[1][i]] * (g / g.sum(1, keepdims=True))[..., None]).sum(1)

    def hang(self, v, top, reach=0.07):
        """Weights for cloth: like the body above the belt; below it, the skirt's four quarters, and past the knee their hems."""
        w, a, ix = self.follow(v, 24), self.at, P.BONES.index
        k = self.k
        legs = [ix(b + s) for b in ("thigh", "shin", "foot", "toe") for s in "LR"]
        low = smooth(top - v[:, 1], 0.0, reach * k)
        upper = w.copy()
        lost = upper[:, legs[:8]].sum(1)
        upper[:, legs[:8]] = 0
        upper[:, ix("hips")] += lost
        left, front = smooth(v[:, 0], -0.055 * k, 0.055 * k), smooth(v[:, 2] - a["hips"][2], -0.05 * k, 0.05 * k)
        knee = smooth(a["shinL"][1] + 0.045 * k - v[:, 1], 0.0, 0.09 * k)
        out = upper * (1 - low)[:, None]
        for s, ws in (("L", left), ("R", 1 - left)):
            for q, wq in (("F", front), ("B", 1 - front)):
                out[:, ix("skirt" + q + s)] += low * ws * wq * (1 - knee)
                out[:, ix("hem" + q + s)] += low * ws * wq * knee
        return out

    # ---- adding things

    def add(self, name, v, f, kind, part, w, paint, tris, *, n=None, density=1.0, keep=None, fine=0, far=(0.28, 0.09, 0.06), sheet=None, divide=None, **a):
        """`tris`: how many triangles up close (None: as it is), `far` the share of them further off. `sheet`: the open cloth this
        rolled-edged piece was made from, and how to roll it again. `divide`: splits the simplified piece into several."""
        n = C.normals(v, f) if n is None else n
        ch = {"w": w, "tone": np.ones((len(v), 1)), "uv": np.zeros((len(v), 3)), "ao": np.ones((len(v), 1))}
        for m in MORPHS:
            ch[m] = np.zeros((len(v), 3))
        for q, x in a.items():
            ch[q] = np.asarray(x, float).reshape(len(v), -1)
        self.pieces.append(dict(name=name, v=v, f=f, n=n, a=ch, kind=kind, part=part, paint=paint, tris=len(f) if tris is None else tris, density=density, keep=keep, fine=fine, far=far, sheet=sheet, divide=divide))
        return self.pieces[-1]

    def moved(self, v, only_head=True):
        """How the face shapes move points lying on the face."""
        d, i = self.body[0].query(v, k=6, workers=-1)
        g = 1 / np.maximum(d, 1e-4) ** 2
        g /= g.sum(1, keepdims=True)
        return {m: (self.faces[m][self.body[1][i]] * g[..., None]).sum(1) for m in MORPHS}


# ---------------------------------------------------------------- shapes for belts, straps and bands

def girdle(v, f, c, n, reach, off=0.0, count=64):
    """The outline of a body cut across at `c` (at right angles to `n`), as a closed loop of points and their outward ways."""
    c, n = np.asarray(c, float), T.unit(np.asarray(n, float))
    near = (np.linalg.norm(v[f] - c, axis=2) < reach * 1.6).all(1)
    t = f[near]
    s = (v - c) @ n
    pts = []
    for a, b in ((0, 1), (1, 2), (2, 0)):
        i, j = t[:, a], t[:, b]
        x = s[i] * s[j] < 0
        i, j = i[x], j[x]
        pts.append(v[i] + (v[j] - v[i]) * (s[i] / (s[i] - s[j]))[:, None])
    pts = np.concatenate(pts)
    pts = pts[np.linalg.norm(pts - c, axis=1) < reach]
    x = T.unit(np.cross(n, [0, 0, 1.0]) if abs(n[2]) < 0.9 else np.cross(n, [0, 1.0, 0]))
    y = np.cross(n, x)
    q = np.stack([(pts - c) @ x, (pts - c) @ y], 1)
    a = np.linspace(0, 2 * np.pi, count, endpoint=False)
    # how far out the outline reaches each way (its hull, like a pulled strap)
    r = (q @ np.stack([np.cos(a), np.sin(a)])).max(0)
    dr = (np.roll(r, -1) - np.roll(r, 1)) / (4 * np.pi / count)
    X, Y = r * np.cos(a) - dr * np.sin(a), r * np.sin(a) + dr * np.cos(a)
    out = np.cos(a)[:, None] * x + np.sin(a)[:, None] * y
    return c + X[:, None] * x + Y[:, None] * y + out * off, out


def band(path, up, width, thick, closed=True, around=10, tip=1.0):
    """A strap: a soft-edged flat bar swept along `path`, its face to `up`. Returns points, triangles and (along, across)."""
    path, up = np.asarray(path, float), T.unit(np.asarray(up, float))
    m = len(path)
    d = np.roll(path, -1, 0) - np.roll(path, 1, 0) if closed else np.gradient(path, axis=0)
    d = T.unit(d)
    up = T.unit(up - d * (up * d).sum(1, keepdims=True))
    s = np.cross(d, up)
    a = np.linspace(0, 2 * np.pi, around, endpoint=False) + np.pi / around
    ca, sa = np.cos(a), np.sin(a)
    X, Y = np.sign(ca) * np.abs(ca) ** 0.45 * width / 2, np.sign(sa) * np.abs(sa) ** 0.7 * thick / 2
    w = np.ones(m) if closed else np.interp(np.linspace(0, 1, m), [0, 0.06, 0.9, 1], [0.7, 1, 1, tip])
    v = path[:, None] + s[:, None] * (X[None] * w[:, None])[..., None] + up[:, None] * (Y[None] * (0.6 + 0.4 * w[:, None]))[..., None]
    i, l = np.meshgrid(np.arange(m if closed else m - 1), np.arange(around), indexing="ij")
    g = lambda i, l: (i % m) * around + l % around
    A, B, Cc, D = g(i, l), g(i, l + 1), g(i + 1, l + 1), g(i + 1, l)
    f = [np.stack([A, D, Cc], -1).reshape(-1, 3), np.stack([A, Cc, B], -1).reshape(-1, 3)]
    if not closed:
        for j, flip in ((0, False), (m - 1, True)):
            c = j * around
            for b in range(1, around - 1):
                f.append(np.array([[c, c + b + 1, c + b][:: -1 if flip else 1]]))
    f = np.concatenate(f)
    v = v.reshape(-1, 3)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    uv = np.stack(np.broadcast_arrays(along[:, None], ca[None] * np.abs(ca[None]) ** -0.55, sa[None]), -1).reshape(-1, 3)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    mid = np.repeat(path, around, 0)
    if ((v - mid)[f[:, 0]] * c).sum() < 0:
        f = f[:, ::-1]
    return v, f, uv


def ball(c, r, n=10, squash=(1, 1, 1)):
    u, w = np.linspace(0, np.pi, n // 2 + 2), np.linspace(0, 2 * np.pi, n, endpoint=False)
    v = [np.stack([np.sin(a) * np.cos(w), np.full(n, np.cos(a)), np.sin(a) * np.sin(w)], 1) for a in u[1:-1]]
    v = np.concatenate([[[0, 1, 0]], *v, [[0, -1, 0]]]) * np.asarray(squash) * r + c
    f, m = [], len(u) - 2
    for j in range(n):
        k = (j + 1) % n
        f.append([0, 1 + k, 1 + j])
        for i in range(m - 1):
            a, b, c_, d = 1 + i * n + j, 1 + i * n + k, 1 + (i + 1) * n + k, 1 + (i + 1) * n + j
            f += [[a, b, c_], [a, c_, d]]
        f.append([len(v) - 1, 1 + (m - 1) * n + j, 1 + (m - 1) * n + k])
    return v, np.array(f)


def merge(*meshes):
    at = np.cumsum([0] + [len(m[0]) for m in meshes])
    return [np.concatenate([m[0] for m in meshes]), np.concatenate([m[1] + o for m, o in zip(meshes, at)]), *[np.concatenate([m[i] for m in meshes]) for i in range(2, len(meshes[0]))]]


# ---------------------------------------------------------------- paint. Each takes the texels of one piece: position p, normal n and
# its named values a; returns colour, how far the villager's own colour applies, and relief (world units)

def skin_paint(q, lips=1.0):
    p, a = q["p"], q["a"]
    c = np.ones((len(p), 3))
    lip, blush, nose, lid, head = (np.clip(a["mask"][:, i], 0, 1)[:, None] for i in range(5))
    c *= 1 + 0.06 * (noise(p, 60, 1) - 0.5)[:, None] + 0.05 * (noise(p, 18, 2) - 0.5)[:, None]
    red = np.clip(noise(p, 25, 3) - 0.35, 0, 1)[:, None]
    c = c * (1 - 0.10 * red * np.array([0.1, 0.8, 1.0]))
    c *= 1 - blush * np.array([0.0, 0.16, 0.16]) * 0.6
    c *= 1 - nose * np.array([0.02, 0.16, 0.18]) * 0.8
    c *= 1 + lid * np.array([0.10, 0.07, 0.06])
    c *= 1 - lip ** 1.3 * np.array([0.05, 0.27, 0.23]) * lips
    h = 0.0004 * (noise(p, 420, 5) - 0.5) * (1 - lip[:, 0]) * (1 - 0.75 * head[:, 0]) + 0.00018 * lip[:, 0] * np.sin(p[:, 0] * 900 + 6 * noise(p, 90, 4))
    return c, np.ones(len(p)), h


CREAM, STRAW = rgb("#efe0bd"), rgb("#d2b98a")


def cloth_paint(bands=True, wear=1.0, trim=CREAM, ground="#ffffff"):
    ground = rgb(ground)

    def paint(q):
        p, a = q["p"], q["a"]
        hem, cuff, neck, turn = (a["cut"][:, i] for i in range(4))
        c = ground * np.ones((len(p), 3)) * (0.93 + 0.10 * noise(p, 30, 1) + 0.07 * noise(p, np.array([260.0, 14.0, 260.0]), 2))[:, None]
        # washed-out patches on the shoulders and where it rubs, dust along the hem
        fade = np.clip(noise(p, 11, 3) - 0.45, 0, 1) * 0.7 * wear
        c = c * (1 + 0.35 * fade[:, None])
        dust = smooth(0.05 - hem, 0, 0.05) * (0.35 + 0.65 * noise(p, 45, 6)) * wear
        c = c * (1 - 0.18 * dust[:, None])
        tint = 1 - 0.22 * fade - 0.35 * dust
        h = 0.0005 * (np.sin(turn * 1500) * np.sin(p[:, 1] * 1500)) + 0.0011 * noise(p, np.array([500.0, 40.0, 500.0]), 8)
        # stitched, turned-over edges
        for d, wide in ((hem, 0.016), (cuff, 0.012), (neck, 0.011)):
            h = h + 0.0022 * smooth(wide - d, 0, 0.0025)
            row = np.exp(-(((d - wide * 1.12) / 0.0011) ** 2))
            h = h - 0.0016 * row * (0.5 + 0.5 * np.sign(np.sin(turn * 420)))
            c = c * (1 - 0.18 * row[:, None])
        if bands:
            # embroidery: a woven border with a running wave over the hem, a narrow one at neck and cuffs
            u = turn * 2 * np.pi * 9
            z = np.abs(((turn * 26) % 1) - 0.5) * 2
            line = lambda d, at, w: smooth(w - np.abs(d - at), -0.0008, 0.0008)
            m = line(hem, 0.027, 0.0022) + line(hem, 0.062, 0.0022) + line(hem, 0.036 + z * 0.017, 0.0026) + line(neck, 0.0185, 0.0022) + line(cuff, 0.02, 0.0022)
            m = np.clip(m, 0, 1)
            thread = 0.88 + 0.14 * np.sin(p[:, 1] * 2400 + turn * 3000)
            c = c * (1 - m[:, None]) + trim * thread[:, None] * m[:, None]
            tint = tint * (1 - m)
            h = h + 0.0016 * m * thread
        return c, np.clip(tint, 0, 1), h
    return paint


def hair_paint(q):
    p, a = q["p"], q["a"]
    s, t, i = a["uv"].T
    tone = a["tone"][:, 0]
    strand = np.sin(t * 13 + i * 5 + 1.5 * np.sin(s * 5 + i * 3)) * 0.5 + 0.5 * np.sin(t * 31 + i * 11 + 2 * np.sin(s * 7 + i))
    c = np.ones((len(p), 3)) * (tone * (0.82 + 0.34 * smooth(s, 0.1, 1.0)) * (1 + 0.16 * strand))[:, None]
    return c, np.ones(len(p)), 0.0016 * strand


def plain(col, var=0.12, freq=40, relief=0.0008, tint=0.0):
    col = rgb(col) if isinstance(col, str) else col

    def paint(q):
        p = q["p"]
        c = col * (1 - var / 2 + var * noise(p, freq, 2))[:, None] * (1 + 0.08 * (noise(p, freq * 6, 3) - 0.5))[:, None]
        return c, np.full(len(p), tint), relief * noise(p, freq * 9, 4)
    return paint


def leather(col, stitch=True):
    base = plain(col, 0.22, 34, 0.0009)

    def paint(q):
        c, t, h = base(q)
        s, x, _ = q["a"]["uv"].T
        edge = smooth(np.abs(x), 0.62, 0.95)
        c = c * (1 + 0.25 * edge[:, None])
        if stitch:
            row = np.exp(-(((np.abs(x) - 0.6) / 0.09) ** 2)) * (np.sin(s * 900) > -0.2)
            c = c * (1 - row[:, None]) + rgb("#d9c08f") * row[:, None]
            h = h + 0.0009 * row
        return c, t, h
    return paint


def woven(q):
    """The sash: a braid in the trade's own colour."""
    p = q["p"]
    s, x, _ = q["a"]["uv"].T
    w = np.sin(s * 520 + x * 3.2) * np.sin(s * 520 - x * 3.2)
    c = np.ones((len(p), 3)) * (0.86 + 0.16 * w + 0.1 * (noise(p, 60, 2) - 0.5))[:, None]
    return c, np.ones(len(p)), 0.0022 * w


def fur(col, tips):
    col, tips = rgb(col), rgb(tips)

    def paint(q):
        p = q["p"]
        cut = q["a"]["cut"]
        k = noise(p, np.array([150.0, 38.0, 150.0]), 3) * 0.6 + noise(p, np.array([420.0, 80.0, 420.0]), 5) * 0.4
        patch = noise(p, 13, 7)[:, None]
        c = (col * (1 - patch) + tips * patch) * (0.62 + 0.62 * k)[:, None]
        return c, np.zeros(len(p)), 0.0065 * k
    return paint


# ---------------------------------------------------------------- the pieces

def add_skin(W: Who, covers):
    """The body itself, without what the clothes always hide. `covers`: {part: (points, triangles)} worn on it."""
    p, k = W.p, W.k
    v, f, n = W.skin
    hid = []
    for gv, gf in covers.values():
        gn, rim = C.normals(gv, gf), gv[C.rim(gf)]
        d, i = cKDTree(gv).query(v, workers=-1)
        to_rim = cKDTree(rim).query(gv, workers=-1)[0]
        # under the cloth, well away from its edges (beyond a cuff, "behind the cloth" means nothing)
        h = (((v - gv[i]) * gn[i]).sum(1) < -0.002) & (to_rim[i] > 0.012 * k) & (cKDTree(rim).query(v, workers=-1)[0] > 0.022 * k)
        hid.append(h & (v[:, 1] > gv[:, 1].min() + 0.055 * k))
    W_ = P.shares()
    mag = lambda *t: (lambda m: np.clip(m / np.quantile(m[m > 0], 0.9), 0, 1))(sum(np.linalg.norm(H.target(x), axis=1) for x in t))
    lip = smooth(mag("mouth/mouth-lowerlip-volume-incr"), 0.12, 0.95) + smooth(mag("mouth/mouth-upperlip-volume-incr"), 0.12, 0.95)
    blush = mag("cheek/l-cheek-volume-incr", "cheek/r-cheek-volume-incr") ** 1.5
    nose = smooth(mag("nose/nose-point-up"), 0.2, 1.0)
    lid = smooth(np.linalg.norm(H.target("eyeBlinkLeft") + H.target("eyeBlinkRight"), axis=1), 0.001, 0.006)
    on = lambda bones, sides="LR": sum(W_[:, P.BONES.index(b + s)] for b in bones for s in sides)
    head, hand, foot = W_[:, P.BONES.index("head")], on(("hand", *(b[:-1] for b in P.FINE[::2]))), on(("foot", "toe"))
    mask = np.stack([np.clip(lip, 0, 1), blush, nose, lid * (1 - np.clip(lip, 0, 1)), head], 1)
    face = head * smooth(v[:, 2] - p.skull[2], 0.0, 0.05 * k)
    feature = np.clip(smooth(np.linalg.norm(H.target("eyeBlinkLeft") + H.target("eyeBlinkRight"), axis=1), 0, 0.002) + lip + 0.7 * nose, 0, 1)
    keep = np.clip(0.12 + 0.35 * face + 0.55 * feature * (head > 0.5) + 0.25 * hand + 0.1 * foot, 0, 1)
    # hair covers the scalp; the rest of the crown needs no detail
    keep *= 1 - (0.0 if W.kind == "elder" else 0.8) * (head > 0.9) * smooth(v[:, 1] - p.skull[1], 0.03 * k, 0.07 * k) * (v[:, 2] < p.skull[2] + 0.05 * k)
    t = f[~np.logical_and.reduce(hid)[f].all(1)]
    u, inv = np.unique(t, return_inverse=True)
    parts = list(covers)

    def divide(m):
        """What every outfit shows, what only one of them does; and the face apart, for its finer paint."""
        g, h = m["f"], m["a"]["hid"] > 0.5
        gone = [x[g].all(1) for x in h.T]
        own = np.full(len(g), ALWAYS)
        if len(parts) == 2:
            own = np.where(gone[0], parts[1], np.where(gone[1], parts[0], ALWAYS))
        up = (m["a"]["mask"][:, 4] > 0.35)[g].all(1)
        return [(int(o), 2.4 if z else 1.0, (own == o) & (up == z)) for o in np.unique(own) for z in (True, False)]
    W.add("skin", v[u], inv.reshape(-1, 3), SKIN, ALWAYS, W_[u], (lambda q: skin_paint(q, dict(woman=1.0, granny=0.7).get(W.kind, 0.6))), 5600, n=n[u], keep=keep[u], far=(0.36, 0.1, 0.036), divide=divide,
          mask=mask[u], hid=np.stack(hid, 1)[u].astype(float), **{m: W.faces[m][u] for m in MORPHS})


def add_eyes(W: Who):
    p, only = W.p, "head"
    for e in "lr":
        c, r = p.eye(e)
        u, w = np.radians([0, 12, 24, 36, 48, 60, 74, 90]), np.linspace(0, 2 * np.pi, 16, endpoint=False)
        v = np.concatenate([[[0, 0, r]], *[np.stack([r * np.sin(a) * np.cos(w), r * np.sin(a) * np.sin(w), np.full(16, r * np.cos(a))], 1) for a in u[1:]]]) + c
        f = [[0, 1 + j, 1 + (j + 1) % 16] for j in range(16)]
        for i in range(len(u) - 2):
            for j in range(16):
                a, b = 1 + i * 16 + j, 1 + i * 16 + (j + 1) % 16
                f += [[a, a + 16, b + 16], [a, b + 16, b]]
        W.add(f"eye-{e}", v, np.array(f), EYE, ALWAYS, W.follow(v, only=only), plain("#ffffff", 0, relief=0), 150, density=0.3, far=(0.5, 0.2, 0.1))
    v, n = p.v, None
    for part, col, tris, far in ((("helper-l-eyelashes-1", "helper-l-eyelashes-2", "helper-r-eyelashes-1", "helper-r-eyelashes-2"), "#1a100c", 100, (0.0, 0, 0)),
                                 (("helper-upper-teeth", "helper-lower-teeth"), "#efe6d4", 110, (0, 0, 0)), (("helper-tongue",), "#b0524c", 60, (0, 0, 0))):
        f = H.faces(*part)
        u, inv = np.unique(f, return_inverse=True)
        W.add(part[0], v[u], inv.reshape(-1, 3), PLAIN, ALWAYS, W.follow(v[u], only=only), plain(col, 0.05, relief=0), tris, density=0.5, far=far, **{m: W.faces[m][u] for m in MORPHS})


FINE_ROLL = ((-0.0015, 0.35), (-0.0005, 0.85), (0.004, 1.1), (0.009, 1.25), (0.017, 1.35))
LIGHT_ROLL = ((-0.0008, 0.75), (0.016, 1.3))


def rolled(v, f, extra, thick=0.007, rows=FINE_ROLL):
    """Give cloth a turned-in edge: a rounded lip and a strip of lining, so it never looks paper-thin."""
    n = C.normals(v, f)
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    key = np.sort(e, axis=1)
    _, first, cnt = np.unique(key, axis=0, return_index=True, return_counts=True)
    be = e[first[cnt == 1]]  # directed boundary edges
    r = np.unique(be)
    look = {int(x): i for i, x in enumerate(r)}
    # the way in from the edge: towards the middle of the neighbouring triangles
    inn = np.zeros_like(v)
    t = f[np.isin(f, r).any(1)]
    mid = v[t].mean(1)
    for i in range(3):
        np.add.at(inn, t[:, i], mid - v[t[:, i]])
    d = np.zeros_like(v)
    np.add.at(d, be[:, 0], v[be[:, 1]] - v[be[:, 0]])
    np.add.at(d, be[:, 1], v[be[:, 1]] - v[be[:, 0]])
    d = T.unit(d[r])
    inn = np.cross(n[r], d)
    sign = np.sign((inn * T.unit(np.stack([(mid[np.isin(t, x).any(1)] - v[x]).sum(0) for x in r]))).sum(1, keepdims=True))
    inn = T.unit(inn * sign)
    V, F, E = [v], [f], {k: [x] for k, x in extra.items()}
    prev = r
    for j, (go, down) in enumerate(rows):
        nv = v[r] + inn[:] * go - n[r] * thick * down
        ids = np.arange(len(r)) + sum(map(len, V))
        V.append(nv)
        for k, x in extra.items():
            E[k].append(x[r])
        a = np.array([look[int(x)] for x in be[:, 0]])
        b = np.array([look[int(x)] for x in be[:, 1]])
        F.append(np.concatenate([np.stack([prev[b], prev[a], ids[a]], 1), np.stack([prev[b], ids[a], ids[b]], 1)]))
        prev = ids
    return np.concatenate(V), np.concatenate(F), {k: np.concatenate(x) for k, x in E.items()}


def calm(v, f, width, rounds=30):
    """Smooth the open edges of draped cloth, and the cloth within `width` of them, where it curled up on itself."""
    from scipy.sparse import coo_matrix, diags
    e, r = C.edges(f), C.rim(f)
    on = np.zeros(len(v), bool)
    on[r] = True
    d, i = cKDTree(v[r]).query(v)
    t = np.clip(1 - d / width, 0, 1)[:, None]
    er = e[on[e].all(1)]
    link = lambda e: coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(len(v),) * 2).tocsr()
    A, R = link(e), link(er)
    A, R = (diags(1 / np.maximum(1, np.asarray(M.sum(1)).ravel())) @ M for M in (A, R))
    for _ in range(rounds):
        v = v + np.where(on[:, None], R @ v - v, (A @ v - v) * t) * 0.55
    return v


def add_cloth(W: Who, garment, part, paint, tris, kind=DYED, hang=True, thick=0.007, **kw):
    v, f, g = WD.draped(f"{W.kind}.{garment}")
    k, a = W.k, W.at
    rim = C.rim(f)
    # what each point was before it was draped: how far from hem, cuffs and neck, and how far round
    low = g[:, 1].min()
    arm = np.abs(g[:, 0]) > a["armL"][0] * 1.02
    necks = rim[(g[rim, 1] > a["chest"][1] + 0.06 * k) & ~arm[rim]]
    cuffs = rim[arm[rim] & (g[rim, 1] > W.fit.waist)]
    from_ = lambda r: cKDTree(g[r]).query(g)[0] if len(r) else np.ones(len(g))
    cut = np.stack([g[:, 1] - low if hang else from_(rim), from_(cuffs), from_(necks), np.arctan2(g[:, 0], g[:, 2]) / (2 * np.pi)], 1) / [k, k, k, 1]
    w = W.hang(v, W.fit.waist) if hang else W.follow(v, 20)
    if part == WRAP:
        v = calm(v, f, 0.035 * k)
        v = v + C.normals(v, f) * 0.005 * k
    else:  # no corner sticks up where a neckline or a cuff folded over itself
        v = calm(v, f, 0.02 * k, 14)
    v2, f2, e = rolled(v, f, dict(cut=cut, w=w), thick * k)
    near_rim = cKDTree(v[rim]).query(v, workers=-1)[0]
    sheet = dict(n=len(v), f=f, keep=0.05 + 0.3 * smooth(0.02 * k - near_rim, 0, 0.012 * k), thick=thick * k, k=k)
    return W.add(garment, v2, f2, kind, part, e["w"], paint, tris, cut=e["cut"], fine=1, sheet=sheet, **kw), (v, f)


def add_hair(W: Who, name, locks, part, rows=6, bones=None, fat=1.25, far=0.55, moves=False, **kw):
    """A head of hair, a beard or a pair of brows: strands up close and at middle distance, one smooth shape from afar."""
    bones = bones or (lambda v: W.follow(v, only="head"))
    lock = locks[-1]
    near, mid = T.cards(lock, rows, 1.0, fat, **kw), T.cards(lock, max(2, rows // 2), far, fat * (0.9 + 0.35 / far), **kw)
    lods = [near, mid]
    if len(locks) > 1:  # the close cap underneath
        cap = locks[0]
        c = K.simplify(dict(v=cap["v"], f=cap["f"], n=C.normals(cap["v"], cap["f"]), a={}), 420)
        lods = [dict(v=np.concatenate([c["v"], m["v"]]), f=np.concatenate([c["f"], m["f"] + len(c["v"])]), n=np.concatenate([c["n"], m["n"]]), uv=np.concatenate([np.zeros((len(c["v"]), 2)), m["uv"]]),
                     own=np.concatenate([np.zeros(len(c["v"])), m["own"]]), tone=np.concatenate([np.full(len(c["v"]), 0.84), m["tone"]])) for m in lods]
    if not moves:
        hv, hf = T.hull(locks)
        for tris in (200, 80):
            h = K.simplify(dict(v=hv, f=hf, n=C.normals(hv, hf), a={}), tris)
            lods.append(dict(v=h["v"], f=h["f"], n=h["n"], uv=np.zeros((len(h["v"]), 2)), own=np.zeros(len(h["v"])), tone=np.full(len(h["v"]), 0.98)))
    shape = None if moves else dict(v=hv, f=hf)
    solid = lock if len(locks) == 1 else dict(zip("vf", merge(*[(x["v"], x["f"]) for x in locks])))
    for m in lods:
        m["a"] = {"w": bones(m["v"]), **(W.moved(m["v"]) if moves else {x: np.zeros((len(m["v"]), 3)) for x in MORPHS})}
    W.pieces.append(dict(name=name, v=solid["v"], f=solid["f"], kind=HAIR, part=part, lods=lods, shape=shape))


def swing(W: Who, start=0.05):
    """Long hair: held at the crown, swinging free below the ears."""
    a, k, ix = W.at, W.k, P.BONES.index

    def f(v):
        t = smooth(a["head"][1] + start * k - v[:, 1], 0, 0.09 * k) * smooth(a["head"][2] + 0.03 * k - v[:, 2], 0, 0.05 * k)
        w = np.zeros((len(v), len(P.BONES)))
        w[:, ix("head")], w[:, ix("tail")] = 1 - t, t
        return w
    return f


def belt(W: Who, garment, part, y, width=0.019, thick=0.011, kind=SASH, paint=woven, knot=True, tails=0.085, tris=340):
    """A sash round the middle, over the cloth, tied at the hip with its ends hanging."""
    v, f, _ = WD.draped(f"{W.kind}.{garment}")
    k = W.k
    c = np.array([0, y, v[np.abs(v[:, 1] - y) < 0.01 * k][:, 2].mean()])
    path, up = girdle(v, f, c, (0, 1, 0), 0.24 * k, 0.001 * k)
    path[:, 1] += 0.004 * k * np.sin(np.arctan2(path[:, 0], path[:, 2]) * 2 + 0.7)
    m = [band(path, up, width * k, thick * k)]
    if knot:
        i = int(np.argmin(np.abs(np.arctan2(path[:, 0], path[:, 2]) - 0.5)))
        at, o = path[i], up[i]
        side = T.unit(np.cross([0, 1, 0], o))
        b, bf = ball(at + o * 0.006 * k, 0.0125 * k, 12, (1.05, 0.95, 0.9))
        m.append((b, bf, np.stack([b[:, 1] * 1.0, np.zeros(len(b)), np.zeros(len(b))], 1)))
        for j, (dx, ln) in enumerate(((-0.35, 1.0), (0.3, 0.78))):
            t = np.linspace(0, 1, 9)[:, None]
            q = at + o * 0.007 * k + side * dx * 0.03 * k * t + np.array([0, -1, 0]) * tails * ln * k * t + o * 0.012 * k * np.sin(t * 2.2)
            for _ in range(8):  # lying on the cloth, not in it
                d, n = _above(v, f, q)
                q = q + n * np.maximum(0, 0.006 * k - d)[:, None]
            m.append(band(q, np.tile(o, (9, 1)), 0.0135 * k, 0.006 * k, closed=False, tip=1.25))
    bv, bf, uv = merge(*m)
    w = W.hang(bv, W.fit.waist, 0.12)
    W.add(f"belt{part}", bv, bf, kind, part, w, paint, tris, uv=uv, far=(0.3, 0.1, 0.0))
    return path


def _above(v, f, q):
    n = C.normals(v, f)
    d, i = cKDTree(v).query(q)
    return ((q - v[i]) * n[i]).sum(1), n[i]


def sandals(W: Who, part=ALWAYS):
    v, f, _ = W.skin
    k, m = W.k, []
    for s, x in (("L", 1), ("R", -1)):
        a, toe = W.at["foot" + s], W.at["toe" + s]
        foot = v[(P.shares()[:, P.BONES.index("foot" + s)] + P.shares()[:, P.BONES.index("toe" + s)] > 0.6)]
        base = foot[foot[:, 1] < 0.02 * k]
        c = base.mean(0)
        t = np.linspace(0, 2 * np.pi, 28, endpoint=False)
        d = np.stack([np.sin(t), np.cos(t)], 1)
        r = ((base[:, [0, 2]] - c[[0, 2]]) @ d.T).max(0) + 0.003 * k
        dr = (np.roll(r, -1) - np.roll(r, 1)) / (4 * np.pi / 28)
        ring = np.stack([c[0] + r * np.sin(t) + dr * np.cos(t), np.zeros(28), c[2] + r * np.cos(t) - dr * np.sin(t)], 1)
        for y in (-0.007 * k,):
            rows = [ring * [1, 0, 1] + [0, y, 0], ring * [1, 0, 1] + [0, 0.003 * k, 0]]
            top, bot = np.array([[c[0], 0.003 * k, c[2]]]), np.array([[c[0], y, c[2]]])
            sv = np.concatenate([*rows, top, bot])
            sf = []
            for j in range(28):
                n = (j + 1) % 28
                sf += [[j, n, 28 + n], [j, 28 + n, 28 + j], [28 + j, 28 + n, 56], [n, j, 57]]
            m.append((sv, np.array(sf), np.zeros((len(sv), 3))))
        mid = a * 0.3 + toe * 0.7
        for at, n, w in (((mid[0], 0.02 * k, toe[2] - 0.012 * k), (0, 0.35, 1), 0.011), ((a[0], 0.06 * k, a[2] - 0.004 * k), (0, 1, 0.25), 0.009), ((a[0], 0.085 * k, a[2] - 0.006 * k), (0, 1, -0.12), 0.008)):
            path, up = girdle(v, f, at, n, 0.075 * k, 0.0005 * k, 36)
            path[:, 1] = np.maximum(path[:, 1], 0.0)
            m.append(band(path, up, w * k, 0.006 * k, around=8))
    sv, sf, uv = merge(*m)
    W.add("sandals", sv, sf, PLAIN, part, W.follow(sv, 8), leather("#7b4f2e", False), 440, uv=uv, far=(0.25, 0.0, 0.0))


def circlet(W: Who, part, c, n, reach, width, thick, paint, bone=None, kind=PLAIN, tris=140, name="band", off=0.0):
    v, f, _ = W.skin
    path, up = girdle(v, f, c, n, reach, off, 40)
    bv, bf, uv = band(path, up, width * W.k, thick * W.k, around=8)
    W.add(name, bv, bf, kind, part, W.follow(bv, 8, bone), paint, tris, uv=uv, far=(0.35, 0.0, 0.0))


def beads(W: Who, part, drop, count, cols, size=0.0075, lie=None):
    """A string of beads round the neck, resting on whatever is worn."""
    a, k = W.at, W.k
    v, f = lie
    n = a["neck"]
    t = np.linspace(0, 2 * np.pi, count, endpoint=False)
    p = np.stack([n[0] + 0.078 * k * np.sin(t), n[1] + 0.0 * t - drop * k * (0.5 + 0.5 * np.cos(t)) + 0.01 * k, n[2] - 0.004 * k + (0.066 + 0.35 * drop * (0.5 + 0.5 * np.cos(t))) * k * np.cos(t)], 1)
    sv, sf, _ = W.skin
    solid = merge((v, f), (sv, sf))
    for _ in range(20):
        d, nn = _above(*solid, p)
        p = p + nn * np.clip(size * 0.8 * k - d, -0.01, 0.01)[:, None]
        p = p * 0.7 + 0.15 * (np.roll(p, 1, 0) + np.roll(p, -1, 0))
    m, who = [], []
    for i, q in enumerate(p):
        big = 1.5 if i == 0 else 1.0 + 0.2 * (i % 2)
        b, bf = ball(q, size * k * big, 6)
        m.append((b, bf, np.full((len(b), 3), cols[i % len(cols)] if i else cols[-1])))
    bv, bf, col = merge(*m)

    def paint(q):
        c = q["a"]["uv"]
        return c * (0.9 + 0.2 * noise(q["p"], 200, 1))[:, None], np.zeros(len(c)), np.zeros(len(c))
    W.add("beads", bv, bf, PLAIN, part, W.follow(bv, 10), paint, None, uv=col, far=(0.3, 0.0, 0.0))


def pouch(W: Who, part, garment, y, x=-0.75):
    """A little leather bag at the belt."""
    v, f, _ = WD.draped(f"{W.kind}.{garment}")
    k = W.k
    c = np.array([0, y, v[np.abs(v[:, 1] - y) < 0.01 * k][:, 2].mean()])
    path, up = girdle(v, f, c, (0, 1, 0), 0.24 * k, 0.004 * k)
    i = int(np.argmin(np.abs(np.arctan2(path[:, 0], path[:, 2]) - x)))
    at, o = path[i] + up[i] * 0.012 * k - np.array([0, 0.034 * k, 0]), up[i]
    b, bf = ball(np.zeros(3), 1, 18)
    b = b * [0.026, 0.031, 0.016]
    b[:, 0] *= 1 + 0.22 * np.clip(-b[:, 1] / 0.031, 0, 1)
    b = b * k
    yaw = np.arctan2(o[0], o[2])
    R = np.array([[np.cos(yaw), 0, np.sin(yaw)], [0, 1, 0], [-np.sin(yaw), 0, np.cos(yaw)]])
    bag = (b @ R.T + at, bf, np.stack([b[:, 1], b[:, 0] / 0.026 / k * 0.5, b[:, 2]], 1))
    flap = np.linspace(-1, 1, 9)[:, None]
    fl = band(at + (np.stack([flap[:, 0] * 0.024, 0.013 - 0.006 * (1 - flap[:, 0] ** 2), np.full(9, 0.0155) - 0.006 * flap[:, 0] ** 2], 1) * k) @ R.T, np.tile(o, (9, 1)), 0.024 * k, 0.005 * k, closed=False)
    bt, btf = ball(at + (np.array([0, -0.003, 0.021]) * k) @ R.T, 0.005 * k, 8)
    pv, pf, uv = merge(bag, fl, (bt, btf, np.zeros((len(bt), 3))))
    W.add("pouch", pv, pf, PLAIN, part, W.hang(pv, W.fit.waist + 0.05 * k, 0.03) * 0.5 + W.follow(pv, only="hips") * 0.5, leather("#8a5a33"), 260, uv=uv, far=(0.3, 0.12, 0.0))


# ---------------------------------------------------------------- everyone

def build(kind) -> Who:
    W = Who(kind)
    k, wst = W.k, W.fit.waist
    at = W.at
    arm = lambda s, t: (at["arm" + s] * (1 - t) + at["fore" + s] * t, at["fore" + s] - at["arm" + s])
    fore = lambda s, t: (at["fore" + s] * (1 - t) + at["hand" + s] * t, at["hand" + s] - at["fore" + s])
    if kind == "man":
        _, a = add_cloth(W, "tunic", OUTFIT_A, cloth_paint(), 1500)
        _, b = add_cloth(W, "singlet", OUTFIT_B, cloth_paint(trim=STRAW), 1500)
        add_cloth(W, "mantle", WRAP, fur("#7a5636", "#b08a5c"), 700, kind=PLAIN, hang=False, thick=0.016)
        belt(W, "tunic", OUTFIT_A, wst)
        belt(W, "singlet", OUTFIT_B, wst)
        pouch(W, TRINKET, "tunic", wst)
        for s in "LR":
            circlet(W, OUTFIT_B, *fore(s, 0.72), 0.06 * k, 0.034, 0.007, leather("#6d4527"), name="cuff" + s)
        add_hair(W, "crop", T.crop(kind), HAIR_A, 5)
        add_hair(W, "mane", T.flowing(kind, n=70, length=1.15, part=0.0), HAIR_B, 8, swing(W, -0.02))
        add_hair(W, "beard", T.beard(kind), BEARD, 5)
    elif kind == "woman":
        _, a = add_cloth(W, "dress", OUTFIT_A, cloth_paint(), 1700)
        _, b = add_cloth(W, "gown", OUTFIT_B, cloth_paint(trim=STRAW), 1600)
        belt(W, "dress", OUTFIT_A, wst + 0.03 * k, 0.014)
        belt(W, "gown", OUTFIT_B, wst, 0.021)
        beads(W, TRINKET, 0.05, 25, [rgb("#c8462f"), rgb("#e9d9b0"), rgb("#e0a63a")], lie=a)
        circlet(W, TRINKET, *arm("L", 0.62), 0.06 * k, 0.012, 0.007, plain("#d8a441", 0.1), name="armring")
        circlet(W, OUTFIT_B, *fore("R", 0.8), 0.05 * k, 0.012, 0.007, plain("#d8a441", 0.1), name="bangle")
        add_hair(W, "long", T.flowing(kind), HAIR_A, 10, swing(W))
        add_hair(W, "bun", T.bun(kind), HAIR_B, 7)
    elif kind == "elder":
        _, a = add_cloth(W, "robe", OUTFIT_A, cloth_paint(trim=STRAW), 1700)
        b = None
        add_cloth(W, "cloak", WRAP, cloth_paint(bands=False, wear=0.6, ground="#c9b592"), 900, kind=PLAIN, thick=0.012)
        belt(W, "robe", OUTFIT_A, wst, 0.017)
        add_hair(W, "fringe", T.fringe(kind), HAIR_A, 6, swing(W, -0.02))
        add_hair(W, "mane", T.flowing(kind, n=80, length=1.35, part=0.15), HAIR_B, 8, swing(W, -0.02))
        add_hair(W, "beard", T.beard(kind, n=80, length=0.95, full=1.5), BEARD, 6)
    elif kind == "granny":
        _, a = add_cloth(W, "dress", OUTFIT_A, cloth_paint(trim=STRAW), 1700)
        b = None
        add_cloth(W, "shawl", WRAP, cloth_paint(bands=False, wear=0.5, ground="#c2a988"), 850, kind=PLAIN, hang=False, thick=0.01)
        belt(W, "dress", OUTFIT_A, wst, 0.016)
        beads(W, TRINKET, 0.045, 21, [rgb("#6d4a2c"), rgb("#e9d9b0")], lie=a)
        add_hair(W, "bun", T.bun(kind), HAIR_A, 7)
        add_hair(W, "crop", T.flowing(kind, n=80, length=1.0, part=0.1), HAIR_B, 8, swing(W, -0.02))
    else:
        _, a = add_cloth(W, "smock", OUTFIT_A, cloth_paint(), 1400)
        b = None
        belt(W, "smock", OUTFIT_A, wst, 0.016)
        add_hair(W, "mop", T.crop(kind, n=100, length=0.75, wild=0.3), HAIR_A, 5)
        add_hair(W, "tails", T.pigtails(kind), HAIR_B, 7)
    sandals(W)
    add_hair(W, "brows", T.brows(kind, width=dict(man=0.037, elder=0.042, woman=0.027, granny=0.03, child=0.028)[kind], length=dict(man=0.17, elder=0.19, woman=0.15, granny=0.15, child=0.13)[kind]), ALWAYS, 3, fat=1.0, moves=True, round_=0.75)
    add_skin(W, {OUTFIT_A: a} if b is None else {OUTFIT_A: a, OUTFIT_B: b})
    add_eyes(W)
    # shadows: everything that is always there, or that goes with a piece, darkens it
    for i, q in enumerate(W.pieces):
        with_ = [o for o in W.pieces if o is not q and o["name"][:3] != "eye" and (o["part"] == ALWAYS or o["part"] == q["part"] or (q["part"] in (ALWAYS, WRAP, TRINKET, HAIR_A, HAIR_B, BEARD) and o["part"] == OUTFIT_A))]
        if q["kind"] == EYE:
            with_ = [o for o in W.pieces if o["name"] == "skin"]
        if "lods" not in q:
            ao = K.shadow([q, *with_], 0.11 * k, 12 if QUICK else 40)
            if q["name"] == "skin" and b is not None:  # what the other clothes leave bare isn't in the shade of these
                ao = np.maximum(ao, K.shadow([q, *[o for o in W.pieces if o is not q and "lods" not in o and o["kind"] != EYE and o["part"] in (ALWAYS, OUTFIT_B)]], 0.11 * k, 12 if QUICK else 40))
            if q["sheet"]:  # no soot spots where a fold touches what is under it
                e = C.edges(q["f"])
                for _ in range(6):
                    s_, n_ = np.zeros(len(ao)), np.zeros(len(ao))
                    for x, y in (e.T, e.T[::-1]):
                        np.add.at(s_, x, ao[y])
                        np.add.at(n_, x, 1)
                    ao = 0.5 * ao + 0.5 * s_ / np.maximum(n_, 1)
                ao = 0.12 + 0.88 * ao
            if q["name"] == "skin":  # limbs move about, so the shade a sleeve or hem painted on them is only soft and slight
                e, soft = C.edges(q["f"]), ao.copy()
                for _ in range(10):
                    s_, n_ = np.zeros(len(ao)), np.zeros(len(ao))
                    for x, y in (e.T, e.T[::-1]):
                        np.add.at(s_, x, soft[y])
                        np.add.at(n_, x, 1)
                    soft = 0.4 * soft + 0.6 * s_ / np.maximum(n_, 1)
                limb = 1 - smooth(q["v"][:, 1], W.at["neck"][1] - 0.02 * k, W.at["neck"][1] + 0.04 * k)
                ao = ao + (0.42 + 0.58 * soft - ao) * limb
                # eyes set deep need only a hint of shade round them, or everyone looks ill; and the parting of the lips stays soft
                for e_ in "lr":
                    c_, r_ = W.p.eye(e_)
                    ao = ao + (0.62 + 0.38 * soft - ao) * 0.8 * smooth(-np.linalg.norm((q["v"] - c_) * [0.8, 1, 0.7], axis=1), -2.6 * r_, -1.6 * r_)
                ao = ao + (0.45 + 0.55 * ao - ao) * np.clip(q["a"]["mask"][:, 0], 0, 1)
            q["a"]["ao"] = ao[:, None]
            if q["kind"] == EYE:
                q["a"]["ao"] = 0.5 + 0.5 * q["a"]["ao"]
            continue
        # hair is shaded as one soft mass, and darker the deeper a lock lies in it
        s = q["shape"]
        if s:
            ao, tree = K.shadow([s, *[o for o in with_ if "lods" not in o]], 0.12 * k, 12 if QUICK else 40), cKDTree(s["v"])
        for l, m in enumerate(q["lods"]):
            if not s:
                m["ao"] = np.full(len(m["v"]), 0.85)
                continue
            d, i = tree.query(m["v"], k=6, workers=-1)
            lo, hi = np.maximum(np.quantile(d[:, 0], (0.35, 0.97)), (0.007 * k, 0.026 * k))  # a beard is so thick that all of it lies deep
            m["ao"] = ao[i].mean(1) * (1 - 0.55 * smooth(d[:, 0], lo, hi) if l < 2 else 1)
    return W


# ---------------------------------------------------------------- baking and writing

def paint_points(pc, p, n, a):
    c, t, h = pc["paint"](dict(p=p, n=n, a=a))
    return np.clip(c, 0, 1.6), t, h


def shaded(ao, kind=DYED):
    least = 0.3 if kind == SKIN else 0.18  # light gets through skin
    return least + (1 - least) * np.clip(ao * 1.12, 0, 1) ** 1.15


def averaged(q, m, n):
    """Colours for a simplified piece: each point takes the mean of the detailed surface it now stands for, so no fold, crease or
    shadow that one point happened to land on spreads over a whole triangle."""
    v, nn = q["v"][:n], q["n"][:n]
    f = q["sheet"]["f"] if q["sheet"] else q["f"]
    c, t, _ = paint_points(q, v, nn, {x: y[:n] for x, y in q["a"].items()})
    if q["kind"] == EYE:
        c = np.where(nn[:, 2:] > 0.72, rgb("#2a160c"), rgb("#d8cdbd"))
    ao = q["a"]["ao"][:n, :1]
    ao = 0.3 + 0.7 * ao  # far away there is only a hint of it
    c = np.concatenate([np.clip(c * shaded(ao, q["kind"]) * 0.8, 0, 1), t[:, None]], 1)
    area = np.zeros(n)
    np.add.at(area, f.ravel(), np.repeat(np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1), 3))
    d, i = cKDTree(m["v"]).query(v, k=min(6, len(m["v"])), workers=-1)
    far = d * (1.3 - (m["n"][i] * nn[:, None]).sum(-1)) + 1e-6
    to = np.take_along_axis(i, far.argmin(1)[:, None], 1)[:, 0]
    s, w = np.zeros((len(m["v"]), 4)), np.zeros(len(m["v"]))
    np.add.at(s, to, c * area[:, None])
    np.add.at(w, to, area)
    lone = w < 1e-12
    if lone.any():
        s[lone], w[lone] = c[cKDTree(v).query(m["v"][lone])[1]], 1
    return s / w[:, None]


LOOSE = 0.007  # clothes with few corners stand off a little further, so no shoulder comes through


def lighter(q, l):
    """A piece at one level of detail, as a list of meshes ready to be joined: each with its colours unless it will be textured."""
    if "lods" in q:
        if l >= len(q["lods"]):
            return []
        m = q["lods"][l]
        shade = np.clip(m["tone"] * (0.52 + 0.48 * np.clip(m["ao"] * 1.25, 0, 1)) * 0.8, 0, 1)
        return [dict(v=m["v"], f=m["f"], n=m["n"], a=m["a"], uv=m["uv"], part=q["part"], rgbt=np.stack([shade, m["own"], (m["own"] > 0) * 1.0, np.ones(len(shade))], 1) if l < 2 else np.stack([shade] * 3 + [np.ones(len(shade))], 1))]
    tris = int(q["tris"] * (1 if l == 0 else q["far"][l - 1]))
    if tris < 6:
        return []
    if q["sheet"]:
        s = q["sheet"]
        n = s["n"]
        m = K.simplify(dict(v=q["v"][:n], f=s["f"], n=q["n"][:n], a={x: y[:n] for x, y in q["a"].items()}), tris, s["keep"] if l < 2 else 0.35 + s["keep"])
        if l == 0:
            v, f, a = rolled(m["v"], m["f"], m["a"], s["thick"], LIGHT_ROLL)
            m = dict(v=v, f=f, n=C.normals(v, f), a=a)
    else:
        # with fewer triangles to go round, the face can't take so many of them from the limbs
        n, keep = len(q["v"]), q["keep"]
        m = K.simplify(dict(v=q["v"], f=q["f"], n=q["n"], a=q["a"]), tris, None if keep is None or l > 1 else keep if l == 0 else 0.4 + 0.6 * keep)
    if l == 3:
        m["rgbt"] = averaged(q, m, n)
    if l > 1 and q["sheet"]:
        m["v"] = m["v"] + m["n"] * LOOSE * s["k"]
    out = []
    for part, density, pick in q["divide"](m) if q["divide"] else [(q["part"], q["density"], None)]:
        f = m["f"] if pick is None else m["f"][pick]
        if not len(f):
            continue
        u, inv = np.unique(f, return_inverse=True)
        out.append(dict(v=m["v"][u], f=inv.reshape(-1, 3), n=m["n"][u], a={x: m["a"][x][u] for x in ("w", *MORPHS)}, part=part, density=density, rgbt=m["rgbt"][u] if l == 3 else None))
    return out


def together(meshes):
    """Meshes from `lighter` as one, each point knowing its kind, its part and its place in the picture."""
    j = K.join([m for _, m in meshes])
    for x in ("kind", "part"):
        j[x] = np.concatenate([np.full(len(m["v"]), q[x] if x == "kind" else m[x]) for q, m in meshes])
    j["rgbt"] = np.concatenate([m["rgbt"] if m.get("rgbt") is not None else np.ones((len(m["v"]), 4)) for _, m in meshes])
    j["uv"] = np.concatenate([m["uv"] if m.get("uv") is not None else np.zeros((len(m["v"]), 2)) for _, m in meshes])
    return j


def painted_on(W, meshes, size, fine=1):
    """The pieces (all but hair) unwrapped together, and what each spot of their picture shows: colour, how far the cloth's own dye
    goes, and the finer relief. `fine`: how many times closer to look, for pictures too small to catch a thin line."""
    meshes = [(i, m) for i, m in meshes if "lods" not in W.pieces[i]]
    low = K.join([m for _, m in meshes])
    low = K.unwrap(low, np.concatenate([np.full(len(m["v"]), m["density"]) for _, m in meshes]), size)
    low["part"], low["who"] = np.array([m["part"] for _, m in meshes])[low["who"]], np.array([i for i, _ in meshes])[low["who"]]
    X = K.Texels({**low, "a": {}}, [dict(v=q["v"], f=q["f"], fine=q.get("fine", 0), a={}) for q in W.pieces], size * fine)
    N_ = len(X.p)
    col, tint, relief, dark = np.zeros((N_, 3)), np.zeros(N_), np.zeros(N_), np.ones(N_)
    for i, q in enumerate(W.pieces):
        s = X.piece == i
        if not s.any():
            continue
        v, f = C.subdivided(q["v"], q["f"], q["fine"])
        d, j = cKDTree(v).query(X.p[s], k=4, workers=-1)
        nn = C.normals(v, f)
        g = np.maximum(0.02, (nn[j] * X.n[s][:, None]).sum(-1)) ** 2 / np.maximum(d, 1e-5) ** 2
        g /= g.sum(1, keepdims=True)
        a = {x: (K._lift(q, y, q["fine"])[j] * g[..., None]).sum(1) for x, y in q["a"].items() if x not in ("w", *MORPHS)}
        c, t, h = paint_points(q, X.hp[s], X.hn[s], a)
        col[s], tint[s], relief[s], dark[s] = c, t, h, shaded(a["ao"][:, 0], q["kind"])
    img = np.concatenate([X.image(np.clip(col * dark[:, None] * 0.8, 0, 1)), X.image(tint)], 2)
    img = img.reshape(size, fine, size, fine, 4).mean((1, 3))
    mesh = dict(v=low["v"], f=low["f"], n=low["n"], a=low["a"], part=low["part"], uv=low["uv"], kind=np.array([q["kind"] for q in W.pieces])[low["who"]], rgbt=np.ones((len(low["v"]), 4)))
    return mesh, img, X, relief


def picture(name, img, **kw):
    from PIL import Image
    os.makedirs(OUT, exist_ok=True)
    Image.fromarray(np.clip(np.round(img * 255), 0, 255).astype(np.uint8), "RGBA").save(os.path.join(OUT, f"{name}.webp"), method=6, exact=True, **kw)


def make(kind):
    t0 = time.time()
    W = build(kind)
    say = lambda *x: print(f"{kind} {time.time() - t0:.0f}s", *x, flush=True)
    say("built", len(W.pieces), "pieces")
    levels = [[(i, m) for i, q in enumerate(W.pieces) for m in lighter(q, l)] for l in range(4)]
    hair = lambda l: together([(W.pieces[i], m) for i, m in levels[l] if "lods" in W.pieces[i]])

    def whole(a, b):
        return {**{x: np.concatenate([a[x], b[x]]) for x in ("v", "n", "part", "uv", "kind", "rgbt")}, "f": np.concatenate([a["f"], b["f"] + len(a["v"])]),
                "a": {x: np.concatenate([a["a"][x], b["a"][x]]) for x in ("w", *MORPHS)}}
    # close up; at middle distance the same picture on fewer triangles; then a small picture of its own; and last a colour for each point
    near, img, X, relief = painted_on(W, levels[0], 512 if QUICK else 1024)
    picture(kind, img, quality=86, alpha_quality=80)
    nm = X.normal(relief)
    picture(f"{kind}-n", np.concatenate([nm[..., :1]] * 3 + [nm[..., 1:2]], 2), quality=88, alpha_quality=88)
    say("painted")
    head = smooth(near["v"][:, 1], W.p.skull[1] - 0.16 * W.k, W.p.skull[1] - 0.1 * W.k)
    middle = K.thinned(near, int(len(near["f"]) * 0.27), 1 + 3 * head)
    far, img, *_ = painted_on(W, levels[2], 256, 2)
    picture(f"{kind}-far", img, quality=88, alpha_quality=80)
    levels = [finish(whole(near, hair(0)), True), finish(whole(middle, hair(1)), False), finish(whole(far, hair(2)), False), finish(together([(W.pieces[i], m) for i, m in levels[3]]), False)]
    say("levels", [len(m["f"]) for m in levels])
    data, scale = pack(levels)
    open(os.path.join(OUT, f"{kind}.bin"), "wb").write(data)
    say("wrote", len(data) // 1024, "KB")
    bones = [[b, P.BONES.index(P.parent(b)) if P.parent(b) else -1, *[round(float(x), 4) for x in W.at[b]]] for b in P.BONES]
    return dict(bones=bones, back=tucked(near, bones),
                head=[*[round(float(x), 4) for x in W.p.skull], round(float(T.Scalp(kind).s), 4)],
                eyes=[[*[round(float(x), 5) for x in W.p.eye(e)[0]], round(float(W.p.eye(e)[1]), 5)] for e in "lr"], morph=round(scale, 5), hand=GR.closed(kind))


def tucked(m, bones):
    """Where a tool at rest lies: from the middle of the belt at the back up over the left shoulder blade, touching both. A point its
    handle runs through at the belt, and the way it runs."""
    at = {b[0]: np.array(b[2:5]) for b in bones}
    k = at["hips"][1] / 0.509
    body = np.isin(m["part"], (ALWAYS, OUTFIT_A, OUTFIT_B)) & ~np.isin(m["kind"], (HAIR, EYE))
    f = m["f"][body[m["f"]].all(1)]
    f = f[m["v"][f].mean(1)[:, 2] < at["spine"][2]]
    r = np.random.default_rng(1).dirichlet((1, 1, 1), 40)
    p, belt = np.einsum("sc,fcx->fsx", r, m["v"][f]).reshape(-1, 3), np.repeat(m["kind"][f[:, 0]] == SASH, 40)
    y0 = np.median(p[belt][:, 1])
    a, b = np.array([-0.052 * k, y0]), np.array([0.066 * k, at["armL"][1] + 0.012 * k])
    way = (b - a) / np.linalg.norm(b - a)
    along, off = (p[:, :2] - a) @ way, np.abs((p[:, :2] - a) @ np.array([-way[1], way[0]]))
    near = off < 0.013 * k
    z0 = p[near & belt][:, 2].min() + 0.0105 * k  # the belt goes over it
    up = near & ~belt & (along > 0.06 * k) & (along < np.linalg.norm(b - a))
    lean = ((p[up][:, 2] - 0.0115 * k - z0) / along[up]).min()  # leaning on whatever sticks out furthest
    u = np.array([way[0], way[1], lean])
    return [round(float(x), 5) for x in (*a, z0, *(u / np.linalg.norm(u)))]


def finish(m, faces):
    """Bone weights down to four each; with `faces`, the points that the face's shapes move come first."""
    w = m["a"]["w"].copy()
    top = np.argsort(-w, axis=1)[:, :4]
    bw = np.take_along_axis(w, top, 1)
    bw[bw < 0.02] = 0
    bw /= np.maximum(bw.sum(1, keepdims=True), 1e-9)
    out = dict(v=m["v"], n=m["n"], f=m["f"], kind=m["kind"], part=m["part"], bi=top, bw=bw, rgbt=m["rgbt"], uv=m["uv"])
    if faces:
        out["morph"] = np.stack([m["a"][x] for x in MORPHS], 1)
        moves = np.abs(out["morph"]).max((1, 2)) > 2e-4
        order = np.argsort(~moves, kind="stable")
        back = np.empty_like(order)
        back[order] = np.arange(len(order))
        for x in ("v", "n", "kind", "part", "bi", "bw", "rgbt", "uv", "morph"):
            out[x] = out[x][order]
        out["f"], out["moves"] = back[out["f"]], int(moves.sum())
    return out


def pack(levels):
    """counts, then for each level: points, normals + kind, colours, bones, weights, texture places, triangles; and the face shapes at the end."""
    out = [struct.pack("<I", len(levels))]
    pad = lambda b: b + b"\0" * (-len(b) % 4)
    for i, m in enumerate(levels):
        n, placed = len(m["v"]), i < 3 and m["uv"] is not None
        out.append(struct.pack("<III", n, m["f"].size, int(placed)))
        out.append(np.concatenate([np.round(m["v"] * 24000), (m["kind"] + 8 * m["part"])[:, None]], 1).clip(-32767, 32767).astype("<i2").tobytes())
        out.append(np.concatenate([np.round(m["n"] * 127), np.zeros((n, 1))], 1).clip(-127, 127).astype(np.int8).tobytes())
        out.append(np.round(m["rgbt"] * 255).clip(0, 255).astype(np.uint8).tobytes())
        out.append(m["bi"].astype(np.uint8).tobytes())
        b = np.round(m["bw"] * 255)
        b[:, 0] += 255 - b.sum(1)
        out.append(b.astype(np.uint8).tobytes())
        if placed:
            out.append(np.round(m["uv"] * 65535).clip(0, 65535).astype("<u2").tobytes())
        out.append(pad(m["f"].astype("<u2").tobytes()))
    m = levels[0]
    k = m["moves"]
    s = float(np.abs(m["morph"][:k]).max(initial=0)) or 1.0
    d = np.round(m["morph"][:k] / s * 127 + 128).clip(0, 255).astype(np.uint8)
    out.append(struct.pack("<II", k, len(MORPHS)))
    out.append(np.concatenate([d, np.zeros((k, len(MORPHS), 1), np.uint8)], 2).tobytes())
    return b"".join(out), s


KINDS = ("man", "woman", "elder", "granny", "child")


def main():
    import subprocess
    args = [a for a in sys.argv[1:] if not a.startswith("--")] or list(KINDS)
    if len(args) == 1:
        r = make(args[0])
        json.dump(r, open(os.path.join(OUT, f"{args[0]}.rig.json"), "w"), separators=(",", ":"))
        return
    env = {**os.environ, "OPENBLAS_NUM_THREADS": "1"}
    run = [subprocess.Popen([sys.executable, __file__, a, *(x for x in sys.argv[1:] if x.startswith("--"))], env=env) for a in args]
    sys.exit(max(r.wait() for r in run))


if __name__ == "__main__":
    main()
