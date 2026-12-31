"""A builder's yard: the shapes Hearthvale's buildings are put together from.

Everything is made the way a hand would make it: thatch is laid in overlapping courses of bundles, each
bundle rounded and cut a little differently; timbers bend and taper; stones are chiselled by random
planes; walls bulge. `Model.export` bakes how much sky each point sees into its colour (ambient
occlusion, by casting rays through the finished model) and packs it for the game.

Axes are the game's: y up, the front of a building faces +z, one unit is one tile. A grown villager is
0.56 tall, so a door is about that high.

Each face says what it is made of (the K_ constants, matching src/render/surfaces.ts), and texture
coordinates run 2 repeats to the unit, with straw and wood grain along v.
"""
from __future__ import annotations

import math
import gzip
import struct

import numpy as np

K_PLAIN, K_STRAW, K_WOOD, K_STONE, K_DAUB, K_FLAG, K_CLOTH, K_RINGS, K_WICKER, K_PATTERN, K_GLOW, K_HIDE, K_RUNE, K_WATER, K_GLASS = range(15)
REP = 2.0
A = np.asarray
TAU = math.tau


def rgb(c):
    """'#rrggbb' or a triple to sRGB 0..1."""
    if isinstance(c, str):
        c = c.lstrip("#")
        return np.array([int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return A(c, float)


def lin(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def mix(a, b, t):
    t = A(t, float)
    return rgb(a) * (1 - t[..., None]) + rgb(b) * t[..., None]


def vnoise(p, f=1.0, seed=0):
    """Smooth value noise at points (…, 3), −1..1."""
    p = A(p, float) * f + seed * 17.31
    i = np.floor(p).astype(np.int64)
    w = p - i
    w = w * w * (3 - 2 * w)

    def h(o):
        q = i + A(o)
        n = (q[..., 0] * 374761393 + q[..., 1] * 668265263 + q[..., 2] * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
        n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
        return ((n ^ (n >> 16)) & 0xFFFF) / 65535 * 2 - 1
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                k = (w[..., 0] if dx else 1 - w[..., 0]) * (w[..., 1] if dy else 1 - w[..., 1]) * (w[..., 2] if dz else 1 - w[..., 2])
                out = out + k * h((dx, dy, dz))
    return out


def rot(rx=0.0, ry=0.0, rz=0.0):
    """Rotation matrix, applied z then x then y (lean a thing, then turn it to face somewhere)."""
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Y @ X @ Z


def normals(P, F, crease):
    """A normal for each corner of each face: neighbours within `crease` degrees blend smoothly."""
    fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    area = np.linalg.norm(fn, axis=1, keepdims=True)
    un = fn / np.maximum(area, 1e-12)
    _, who = np.unique(np.round(P, 5), axis=0, return_inverse=True)
    corner = who.reshape(-1)[F.reshape(-1)]
    face = np.repeat(np.arange(len(F)), 3)
    order = np.argsort(corner, kind="stable")
    cs = corner[order]
    start = np.searchsorted(cs, np.arange(cs.max() + 2))
    out = np.zeros((len(corner), 3))
    size = (start[1:] - start[:-1])[corner]
    c = math.cos(math.radians(crease))
    for k in range(int(size.max())):
        has = size > k
        other = face[order[(start[:-1][corner] + k)[has]]]
        w = (un[other] * un[face[has]]).sum(1) > c
        out[np.flatnonzero(has)[w]] += fn[other][w]
    n = np.linalg.norm(out, axis=1, keepdims=True)
    return np.where(n > 1e-12, out / np.maximum(n, 1e-12), un[face])


class Model:
    def __init__(self, lod=0):
        """lod 0: close up. 1: the middle distance. 2: far away, only the shape and the tribe's colour."""
        self.lod = lod
        self.parts = []
        self.M, self.t = np.eye(3), np.zeros(3)
        self.meta = {}
        self.tops = []  # the tops of its walls, for `closed` to carry up to the roof
        self.grow = 0.0  # when what is being made now comes up out of the ground (see `growing`)
        self.lit = 1.0  # how much of the shade under the eaves daub walls take (light bounces about there)

    def growing(self, when):
        """`with m.growing(0.3):` — what is made in here is not always there. It comes up out of the ground once the village's god
        has gone this far (0 to 1) towards kindness, or below nothing towards cruelty (`bloom` in src/sim/nature.ts).
        0.99 is the other way about: there from the start, and gone once a kind god's spring wells up."""
        m = self

        class Growing:
            def __enter__(g):
                g.old, m.grow = m.grow, when
                return m

            def __exit__(g, *_):
                m.grow = g.old
        return Growing()

    # ---- placing ----
    def at(self, pos=(0, 0, 0), ry=0.0, rx=0.0, rz=0.0, s=1.0):
        """Work in a moved, turned and scaled frame: `with m.at(...):`."""
        m = self

        class Frame:
            def __enter__(f):
                f.old = (m.M, m.t)
                m.t = m.t + m.M @ A(pos, float)
                m.M = m.M @ rot(rx, ry, rz) * s
                return m

            def __exit__(f, *_):
                m.M, m.t = f.old
        return Frame()

    def add(self, P, F, uv, col, kind=K_PLAIN, tint=0, crease=50.0, warp=None, N=None):
        P, F = A(P, float).reshape(-1, 3), A(F, int).reshape(-1, 3)
        if warp is not None:
            P = warp(P)
        P = P @ self.M.T + self.t
        keep = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1) > 1e-9
        F = F[keep]
        if not len(F):
            return
        col = rgb(col) if isinstance(col, str) else A(col, float)
        C = np.broadcast_to(col, (len(P), 3)) if col.ndim == 1 else col.reshape(-1, 3)
        if N is None:
            n = normals(P, F, crease)
        else:
            n = (A(N, float) @ self.M.T)[F.reshape(-1)]
            n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        self.parts.append((P, F, A(uv, float).reshape(-1, 2), C, kind, tint, n, self.grow))

    # ---- shapes ----
    def grid(self, P, uv, col, kind=K_PLAIN, tint=0, crease=50.0, flip=False, warp=None):
        """A sheet of quads through points P[row][column]: columns run right, rows run up, front faces you."""
        P = A(P, float)
        nv, nu = P.shape[0] - 1, P.shape[1] - 1
        j, i = np.mgrid[0:nv, 0:nu]
        a = (j * (nu + 1) + i).reshape(-1)
        b, c, d = a + 1, a + nu + 2, a + nu + 1
        F = np.stack([np.stack([a, b, c], 1), np.stack([a, c, d], 1)], 1).reshape(-1, 3)
        if flip:
            F = F[:, ::-1]
        self.add(P, F, uv, col, kind, tint, crease, warp)

    def tube(self, path, r, col, seg=8, kind=K_WOOD, tint=0, caps="flat", end=None, lump=0.0, seed=0, crease=50.0, flat=1.0, twist=0.0, warp=None):
        """A round timber, rope or stalk along a path. `caps`: 'flat', 'round', 'point', 'rings' (sawn) or None."""
        path = A(path, float)
        n = len(path)
        r = np.broadcast_to(A(r, float), (n,)).copy()
        T = np.gradient(path, axis=0)
        T /= np.linalg.norm(T, axis=1, keepdims=True)
        X = np.cross(T[0], [0, 0, 1.0] if abs(T[0][2]) < 0.9 else [0, 1.0, 0])
        X /= np.linalg.norm(X)
        rows, S = [], np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
        a = np.linspace(0, TAU, seg + 1)
        for k in range(n):
            X = X - T[k] * (X @ T[k])
            X /= np.linalg.norm(X)
            Z = np.cross(X, T[k])
            aa = a + twist * S[k]
            d = np.sin(aa)[:, None] * X + np.cos(aa)[:, None] * Z * flat
            rows.append(path[k] + d * r[k])
        P = A(rows)
        if lump:
            ax = np.repeat(path[:, None], seg + 1, 1)
            P = P + (P - ax) * (vnoise(P, 1 / max(r.max() * 3, 0.02), seed) * lump)[..., None]
        P[:, -1] = P[:, 0]
        rep = max(1, round(r.mean() * TAU * REP * 1.0 * 4) / 4)
        off = (seed * 0.377) % 1
        uv = np.stack(np.broadcast_arrays(a / TAU * rep + off, S[:, None] * REP + off * 1.7), -1)
        self.grid(P, uv, self._shade(P, col), kind, tint, crease, warp=warp)
        for e, s in ((0, -1), (n - 1, 1)):
            style = caps if isinstance(caps, str) or caps is None else caps[0 if s < 0 else 1]
            if style is None or r[e] < 1e-4:
                continue
            c, ring = path[e], P[e][:-1]
            if style in ("round", "point"):
                hs = ((0.5, 0.86), (0.87, 0.5)) if style == "round" else ()
                rr = [ring] + [c + T[e] * s * r[e] * h + (ring - c) * k for h, k in hs]
                tip = c + T[e] * s * r[e] * (1.0 if style == "round" else 2.4)
            else:
                rr, tip = [ring], c
            V = np.concatenate(rr + [tip[None]])
            m, F = len(ring), []
            for q in range(len(rr) - 1):
                for i in range(m):
                    j = (i + 1) % m
                    F += [(q * m + i, q * m + j, (q + 1) * m + j), (q * m + i, (q + 1) * m + j, (q + 1) * m + i)]
            q = (len(rr) - 1) * m
            F += [(q + i, q + (i + 1) % m, len(V) - 1) for i in range(m)]
            if s < 0:
                F = [f[::-1] for f in F]
            dd = V - c
            uu = np.stack([dd @ X, dd @ np.cross(X, T[e])], 1) / max(r[e], 1e-6) * 0.46 + 0.5
            sawn = style == "rings"
            self.add(V, F, uu if sawn else uu * r[e] * REP * 2, end or ("#d9b27c" if sawn else self._shade(V, col)), K_RINGS if sawn else kind, tint, crease if style != "flat" else 40, warp)

    def _shade(self, P, col):
        """Colours can be '#hex', a triple, or a function of the points."""
        return col(P) if callable(col) else col

    def lathe(self, prof, col, seg=16, kind=K_PLAIN, tint=0, crease=50.0, uvrep=None, lump=0.0, seed=0, warp=None):
        """Turned on a wheel: (radius, height) points from the bottom up, going round the outside."""
        prof = A(prof, float)
        a = np.linspace(0, TAU, seg + 1)
        P = np.stack([np.sin(a) * prof[:, :1], np.broadcast_to(prof[:, 1:], (len(prof), seg + 1)), np.cos(a) * prof[:, :1]], -1)
        if lump:
            P = P + (vnoise(P, 6, seed) * lump)[..., None] * np.stack([np.sin(a), a * 0, np.cos(a)], -1)
            P[:, -1] = P[:, 0]
        S = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))])
        rep = uvrep or max(1, round(prof[:, 0].max() * TAU * REP))
        uv = np.stack(np.broadcast_arrays(a / TAU * rep, S[:, None] * REP), -1)
        self.grid(P, uv, self._shade(P, col), kind, tint, crease, warp=warp)

    def box(self, size, col, pos=(0, 0, 0), r=(0, 0, 0), kind=K_WOOD, tint=0, bevel=0.12, wob=0.0, seed=0, end=None):
        """A hewn block with its edges knocked off. Grain runs along the longest side."""
        size = A(size, float)
        h = size / 2
        b = min(size) * bevel
        V, idx = [], {}
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    for ax in range(3):
                        p = A([sx, sy, sz]) * (h - b)
                        p[ax] = (sx, sy, sz)[ax] * h[ax]
                        idx[sx, sy, sz, ax] = len(V)
                        V.append(p)
        V = A(V)
        F = []

        def quad(ids):
            p = V[ids]
            n = np.cross(p[1] - p[0], p[2] - p[0])
            if n @ p.mean(0) < 0:
                ids = ids[::-1]
            F.append((ids[0], ids[1], ids[2]))
            if len(ids) == 4:
                F.append((ids[0], ids[2], ids[3]))
        for ax in range(3):
            o = [k for k in range(3) if k != ax]
            for s in (-1, 1):
                q = []
                for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    c = [0, 0, 0]
                    c[ax], c[o[0]], c[o[1]] = s, u, v
                    q.append(idx[(*c, ax)])
                quad(q)
            for s1 in (-1, 1):
                for s2 in (-1, 1):  # the edge along `ax`
                    q = []
                    for e, f in ((-1, o[0]), (-1, o[1]), (1, o[1]), (1, o[0])):
                        c = [0, 0, 0]
                        c[ax], c[o[0]], c[o[1]] = e, s1, s2
                        q.append(idx[(*c, f)])
                    quad(q)
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    quad([idx[sx, sy, sz, 0], idx[sx, sy, sz, 1], idx[sx, sy, sz, 2]])
        F = A(F)
        # split faces so each is projected along its own side
        P = V[F].reshape(-1, 3)
        n = np.cross(P[1::3] - P[::3], P[2::3] - P[::3])
        dom = np.repeat(np.argmax(np.abs(n), 1), 3)
        L = int(np.argmax(size))
        uv = np.zeros((len(P), 2))
        for ax in range(3):
            o = [k for k in range(3) if k != ax]
            g = L if L != ax else o[1]
            a = [k for k in o if k != g][0]
            w = dom == ax
            uv[w] = np.stack([P[w][:, a], P[w][:, g]], 1) * REP + (seed * 0.37 + ax * 0.21) % 1
        if wob:
            P = P + np.stack([vnoise(P + 9 * k, 7, seed + k) for k in range(3)], -1) * wob
        C = np.broadcast_to(rgb(col), (len(P), 3)).copy()
        if end:
            C[dom == L] = rgb(end)
        with self.at(pos, r[1], r[0], r[2]):
            self.add(P, np.arange(len(P)).reshape(-1, 3), uv, C, kind, tint, 30)

    def rock(self, pos, size, seed, col="#9a9284", ry=0.0, rx=0.0, rz=0.0, sub=None, flat=0.0, kind=K_STONE, crease=36, planes=11):
        """A stone chiselled by random planes, half-size `size`."""
        V, F = icosphere(0 if self.lod else sub if sub is not None else 2)
        R = np.random.default_rng(seed)
        N = R.normal(size=(planes, 3))
        N /= np.linalg.norm(N, axis=1, keepdims=True)
        D = R.uniform(0.66, 0.92, planes)
        if flat:
            N = np.concatenate([N, [[0, 1, 0]]])
            D = np.append(D, 1 - flat)
        c = V @ N.T
        reach = np.where(c > 0.05, D / np.maximum(c, 0.05), 9).min(1)
        P = V * np.minimum(reach, 1.0)[:, None] * (1 + vnoise(V, 2.2, seed)[:, None] * 0.05) * A(size)
        tone = 1 + R.uniform(-0.10, 0.10)
        C = np.clip(rgb(col) * tone * (1 + R.normal(0, 0.02, 3)), 0, 1)
        # projected from whichever side each face looks to
        Q = P[F].reshape(-1, 3)
        n = np.cross(Q[1::3] - Q[::3], Q[2::3] - Q[::3])
        dom = np.repeat(np.argmax(np.abs(n), 1), 3)
        uv = np.stack([np.where(dom == 0, Q[:, 2], Q[:, 0]), np.where(dom == 1, Q[:, 2], Q[:, 1])], 1) * REP + R.random(2)
        with self.at(pos, ry, rx, rz):
            self.add(Q, np.arange(len(Q)).reshape(-1, 3), uv, C, kind, 0, crease)

    # ---- thatch ----
    def courses(self, surf, width, slope, n, seed, pal, *, closed=True, th=0.06, bundle=0.085, dye=(), warp=None, t0=0.0, t1=1.0, shag=1.0, ragged=1.0):
        """
        Lay `n` overlapping courses of thatch over a surface. `surf(u, t, off)` gives points for u 0..1 along
        a course and t 0 (eave) to 1 (ridge), standing `off` out from the slope; `width(t)` is how long a course is
        there and `slope` how long the slope is. Courses in `dye` are dyed (they take the tribe's colour).
        """
        R = np.random.default_rng(seed)
        lod = self.lod
        dt = (t1 - t0) / n
        for i in range(n):
            lo, tl = t0 + i * dt, th * (1.0 if i else 1.12)
            wl = width(lo + dt * 0.3)
            nb = max(5, round(wl / bundle))
            per = 3 if lod == 0 else 1
            nu = nb * per if lod < 2 else max(7, min(11, round(wl / 0.3)))
            # where each bundle starts, unevenly
            cut = np.arange(nb + 1) + np.concatenate([[0], R.uniform(-0.22, 0.22, nb - 1), [0]])
            u = np.interp(np.arange(nu + 1) / nu * nb, np.arange(nb + 1), cut) / nb if lod < 2 else np.arange(nu + 1) / nu
            b = np.minimum((np.arange(nu + 1) / nu * nb).astype(int), nb - 1) if lod < 2 else np.zeros(nu + 1, int)
            if closed:
                b[-1] = b[0]
            frac = (np.arange(nu + 1) / nu * nb) % 1 if lod == 0 else np.full(nu + 1, 0.5)
            roundness = np.sin(np.clip(frac, 0, 1) * math.pi) ** 0.6 if lod == 0 else np.ones(nu + 1)
            fat, cutb, tone, old = R.uniform(0.75, 1.2, nb), R.uniform(-1, 1, nb), R.uniform(-1, 1, nb), R.random(nb)
            # down the slope: under the lip, round it, then up the course until the next one covers it
            top = 1.0 + (0.30 if i < n - 1 else 0.0)
            if lod == 0:
                a = np.array([0.24, 0.03, -0.02, 0.05, 0.2, 0.5, 0.8, top])
                o = np.array([-0.10, 0.05, 0.5, 0.92, 1.0, 0.8, 0.5, 0.12])
            elif lod == 1:
                a, o = np.array([0.16, 0.0, 0.07, 0.55, top]), np.array([-0.05, 0.3, 1.0, 0.75, 0.12])
            else:
                a, o = np.array([0.02, 0.03, top]), np.array([0.0, 0.9, 0.15])
            edge = np.exp(-np.maximum(a, 0) * 5)[:, None]
            t = lo + dt * a[:, None] + edge * cutb[b] * dt * 0.07 * ragged * (lod < 2)
            off = tl * o[:, None] * (0.72 + 0.28 * roundness) * (1 + (fat[b] - 1) * edge) - tl * 0.22 * (1 - roundness) * (0.35 + 0.65 * edge)
            P = surf(np.broadcast_to(u, t.shape), t, off)
            shade = np.array([0.45, 0.55, 0.8, 1.04, 1.06, 1.0, 0.94, 0.86] if lod == 0 else [0.5, 0.75, 1.04, 1.0, 0.88] if lod == 1 else [0.6, 0.98, 0.95])[:, None, None]
            dyed = i in dye
            if dyed:
                C = np.ones((*t.shape, 3)) * (0.92 + 0.13 * tone[b])[..., None]
            else:
                C = np.broadcast_to(mix(pal[0], pal[1], np.clip(0.5 + 0.55 * tone[b], 0, 1)), (*t.shape, 3)).copy()
                C[:, old[b] > 0.9] *= 0.8
            C = np.clip(C * shade, 0, 1)
            total = max(1, round(wl * REP)) if closed else wl * REP
            uv = np.stack(np.broadcast_arrays(np.arange(nu + 1) / nu * total + i * 0.37, t * slope * REP + i * 0.61), -1)
            self.grid(P, uv, C, K_STRAW, 1 if dyed else 0, 62, warp=warp)
            if lod == 0 and shag:
                # loose straws sticking out from under each lip
                m = round(nb * 3.2 * shag)
                uu, w = (np.arange(m) + R.random(m)) / m, R.uniform(0.010, 0.021, m) / wl
                if not closed:
                    uu = np.clip(uu, 0.02, 0.98)
                L, skew, lift = R.uniform(0.25, 1.0, m) * 0.085 / slope * shag, R.normal(0, 0.028, m) / wl, R.uniform(0.15, 0.85, m)
                root = lo + dt * 0.05
                Q = np.stack([surf(uu - w, np.full(m, root), tl * lift), surf(uu + w, np.full(m, root), tl * lift), surf(uu + skew, root - L, tl * lift * 0.7 - 0.01)], 1)
                cc = np.repeat(np.ones((m, 3)) * R.uniform(0.75, 1.05, (m, 1)) if dyed else mix(pal[1], pal[0], R.random(m)) * R.uniform(0.7, 1.05, (m, 1)), 3, 0)
                self.add(Q.reshape(-1, 3), np.arange(m * 3).reshape(-1, 3), Q.reshape(-1, 3)[:, :2] * REP, np.clip(cc, 0, 1), K_STRAW, 1 if dyed else 0, 10, warp)

    # ---- baking and packing ----
    def bake(self, rays=48, reach=0.95, ground=True, strength=0.76):
        """Flatten the parts and darken colours where little sky is seen."""
        import mathutils  # noqa: F401  (comes with bpy)
        P = np.concatenate([p[0][p[1]].reshape(-1, 3) for p in self.parts])
        N = np.concatenate([p[6] for p in self.parts])
        C = np.concatenate([p[3][p[1]].reshape(-1, 3) for p in self.parts])
        UV = np.concatenate([p[2][p[1]].reshape(-1, 2) for p in self.parts])
        K = np.concatenate([np.full(len(p[1]) * 3, p[4]) for p in self.parts])
        T = np.concatenate([np.full(len(p[1]) * 3, p[5]) for p in self.parts])
        G = np.concatenate([np.full(len(p[1]) * 3, round(p[7] * 127) or np.sign(p[7])) for p in self.parts]).astype(int)
        side = np.sign(G)
        occ = np.zeros(len(P))
        for s in np.unique(side):
            # what is always there takes no shade from what may never grow, nor a spring from the glass
            own, near = side == s, (side == s) | (side == 0)
            occ[own] = self._shaded(P[near], N[near], own[near], rays, reach, ground)
        occ = occ * np.where(K == K_DAUB, self.lit, 1.0)
        sky = 1 - np.clip(occ * 1.25, 0, 1) * strength
        sky = np.clip(sky, 0.1, 1) ** 1.15
        shade = np.where((K == K_GLOW) | (K == K_RUNE), 1.0, sky)
        # light that gets into a corner has bounced off warm things
        warm = np.stack([shade ** 0.9, shade, shade ** 1.08], 1)
        self.flat = (P, N, UV, srgb(lin(C) * warm), K, T, G)
        return self

    def _shaded(self, P, N, own, rays, reach, ground):
        """How much stands in the way of the sky at the corners picked by `own`, among all the triangles in P."""
        from mathutils.bvhtree import BVHTree
        q = np.round(np.concatenate([P * 2048, N * 60], 1)).astype(int)
        _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
        inv = inv.reshape(-1)
        verts, tris = P.tolist(), np.arange(len(P)).reshape(-1, 3).tolist()
        if ground:
            g = len(verts)
            verts += [[-9, 0.002, -9], [-9, 0.002, 9], [9, 0.002, 9], [9, 0.002, -9]]
            tris += [[g, g + 1, g + 2], [g, g + 2, g + 3]]
        tree = BVHTree.FromPolygons(verts, tris, all_triangles=True, epsilon=0.0)
        # the same spread of directions everywhere, turned to each normal
        i = np.arange(rays) + 0.5
        r, ph = np.sqrt(i / rays), i * math.pi * (3 - math.sqrt(5))
        local = np.stack([r * np.cos(ph), r * np.sin(ph), np.sqrt(1 - i / rays)], 1)
        p, n = P[first], N[first]
        ref = np.where(np.abs(n[:, 1:2]) < 0.9, [[0, 1.0, 0]], [[1.0, 0, 0]])
        tx = np.cross(ref, n)
        tx /= np.linalg.norm(tx, axis=1, keepdims=True)
        ty = np.cross(n, tx)
        d = np.einsum("rk,nkj->nrj", local, np.stack([tx, ty, n], 1))
        o = p + n * 0.006
        cast, occ, gi = tree.ray_cast, np.zeros(len(p)), len(tris) - 2
        o_, d_ = o.tolist(), d.tolist()
        wanted = np.zeros(len(p), bool)
        wanted[inv[own]] = True
        for a in np.flatnonzero(wanted).tolist():
            s = 0.0
            oa = o_[a]
            for v in d_[a]:
                hit = cast(oa, v, reach)
                if hit[3] is not None:
                    s += (1 - hit[3] / reach) * (0.45 if ground and hit[2] >= gi else 1.0)
            occ[a] = s / rays
        return occ[inv][own]

    def pack(self) -> bytes:
        P, N, UV, C, K, T, G = self.flat
        rows = np.concatenate([np.round(P * 2048), np.round(N * 127), np.round(UV * 1024), np.round(C * 255), (K + 128 * T)[:, None], G[:, None]], 1).astype(int)
        if np.abs(rows[:, 6:8]).max() > 32767:
            raise SystemExit("texture coordinates out of range")
        vs, ix = np.unique(rows, axis=0, return_inverse=True)
        ix = ix.reshape(-1)
        # vertices in the order they are first used, which packs and draws better
        order = np.full(len(vs), -1)
        firsts = np.sort(np.unique(ix, return_index=True)[1])
        order[ix[firsts]] = np.arange(len(vs))
        vs, ix = vs[ix[firsts]], order[ix]
        nv = len(vs)

        def plane(a, w):
            """One column as differences, low bytes first then high ones: gzip squeezes that far better."""
            d = np.diff(a, prepend=0) & (256**w - 1)
            return d.astype("<u4").view("u1").reshape(-1, 4)[:, :w].T.tobytes()
        cols = [plane(vs[:, i], 2) for i in (0, 1, 2, 6, 7)] + [plane(vs[:, i] & 255, 1) for i in (3, 4, 5, 8, 9, 10, 11)]  # position, u, v; normal, colour, kind
        return gzip.compress(struct.pack("<II", nv, len(ix)) + b"".join(cols) + plane(ix, 3) + (plane(vs[:, 12] & 255, 1) if G.any() else b""), 9, mtime=0)

    @property
    def tris(self):
        return sum(len(p[1]) for p in self.parts)


_ico = {}


def icosphere(sub):
    if sub not in _ico:
        g = (1 + math.sqrt(5)) / 2
        V = [(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)]
        F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
        V = [A(v) / np.linalg.norm(v) for v in V]
        for _ in range(sub):
            mid, G = {}, []

            def half(a, b):
                k = (min(a, b), max(a, b))
                if k not in mid:
                    v = V[a] + V[b]
                    mid[k] = len(V)
                    V.append(v / np.linalg.norm(v))
                return mid[k]
            for a, b, c in F:
                x, y, z = half(a, b), half(b, c), half(c, a)
                G += [(a, x, z), (b, y, x), (c, z, y), (x, y, z)]
            F = G
        _ico[sub] = (A(V), A(F))
    return _ico[sub]


def outline(L, R, n):
    """Round a building: n + 1 places as (centre x, direction angle, share of the way), for a circle or,
    with half-length L, a long round-ended one. Starts at the front (+z) and goes towards +x."""
    s = np.cumsum([0, L, math.pi * R, 2 * L, math.pi * R, L])
    at = np.linspace(0, s[-1], n + 1) if np.isscalar(n) else A(n) * s[-1]
    if L == 0:
        a = at / s[-1] * TAU
        return a * 0, a, at / s[-1]
    s = s + np.arange(6) * 1e-9
    return np.interp(at, s, [0, L, L, -L, -L, 0]), np.interp(at, s, [0, 0, math.pi, math.pi, TAU, TAU]), at / s[-1]


def arc(a, b, n=6, sag=(0, 0, 0)):
    """Points from a to b, bowed by `sag` in the middle."""
    t = np.linspace(0, 1, n)[:, None]
    return A(a, float) * (1 - t) + A(b, float) * t + A(sag, float) * 4 * t * (1 - t)
