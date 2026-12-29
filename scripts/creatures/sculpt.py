"""Clay for the god pets: a small signed-distance-field sculpting kit.

A creature is a list of soft shapes (tapered limbs and ellipsoids) that melt into each other like
clay, each belonging to a bone. From that one field come all the things a hand-sculpted, hand-rigged
character has:

  surface   marching cubes over the field, simplified, then pulled back exactly onto it
  normals   the field's own gradient, so muscles and creases shade smoothly
  weights   how near each bone's own shapes are, so skin stretches over every joint
  shade     ambient occlusion, measured through the field
  paint     strokes of colour, fur length, combing direction and surface kind

Axes are the game's: y up, the creature faces +z, its left side is +x. Shapes given for the left
are mirrored to the right when `sym` is set (bone names end in L and R).
"""
from __future__ import annotations

import base64
import math
import struct
from contextlib import contextmanager

import numpy as np
from skimage.measure import marching_cubes

A = np.asarray
NEAR = 0.12


def _v(p):
    return np.array(p, dtype=np.float64)


def rot(rx=0.0, ry=0.0, rz=0.0):
    """Rotation matrix, applied x then y then z."""
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Z @ Y @ X


class Shape:
    """One lump of clay: `d(p)` is the distance to it, (lo, hi) its bounds."""

    def __init__(self, fn, lo, hi, bone, k, op, tag="", seam=None):
        self.d, self.lo, self.hi, self.bone, self.k, self.op, self.tag = fn, _v(lo), _v(hi), bone, k, op, tag
        self.seam = seam  # for a limb that spans the hinge of the jaw: its ends and radii, and how far each end drops with it


def d_limb(p, a, b, ra, rb):
    ab = b - a
    t = np.clip(((p - a) @ ab) / max(1e-9, ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)


def d_ball(p, c, r, R=None):
    q = p - c
    if R is not None:
        q = q @ R
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return np.where(k0 < 1e-6, -r.min(), k0 * (k0 - 1) / np.maximum(k1, 1e-9))


def d_rope(p, P, r):
    d = np.full(p.shape[:-1], 9.0)
    for i in range(len(P) - 1):
        d = np.minimum(d, d_limb(p, P[i], P[i + 1], r[i], r[i + 1]))
    return d


def smooth(pts, radii, fine=4):
    """A curve through points (Catmull-Rom) and the radii along it."""
    P, r = np.array(pts, float), np.array(radii, float)
    if fine < 2:
        return P, r
    E = np.concatenate([[2 * P[0] - P[1]], P, [2 * P[-1] - P[-2]]])
    out, rad = [], []
    for i in range(len(P) - 1):
        a, b, c, d = E[i:i + 4]
        for t in np.arange(fine) / fine:
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
            rad.append(r[i] + (r[i + 1] - r[i]) * t)
    return np.array([*out, P[-1]]), np.array([*rad, r[-1]])


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


class Sculpt:
    def __init__(self):
        self.shapes: list[Shape] = []
        self.bare: list[Shape] = []  # shapes the coat does not follow (horns, a collar)
        self.joints: dict[str, tuple[np.ndarray, str | None]] = {}
        self.tag = ""  # what the clay being added is, where that matters later: teeth, nails, horns
        self.angle = 0.0  # how far the arms are held out while the skin is laid
        self.gape = 0.0  # how far the jaw is dropped while the skin is laid
        self.up = None  # how far the head is held up while the skin is laid
        self.still: list[Shape] | None = None  # the clay as it was before either
        self.focus: list[tuple[np.ndarray, float, float]] = []  # where detail matters: centre, radius, gain (up to 2.5)
        self.zip = 0.0  # how far around the lips the skin goes exactly as they do, so that they meet all along when the mouth shuts
        self.lips: list[tuple] = []  # the lips as they were laid: two ends, and how far each goes with the jaw
        self.crisp: list[tuple[np.ndarray, float, float]] = []  # where skin follows its own bone closely (lips): centre, radius, softness

    # ---- skeleton ----
    def joint(self, name, at, parent=None, sym=False):
        if sym:
            for s, n in ((1, "L"), (-1, "R")):
                par = parent + n if parent and parent + n in self.joints else parent
                self.joints[name + n] = (_v((at[0] * s, at[1], at[2])), par)
        else:
            self.joints[name] = (_v(at), parent)

    def at(self, name):
        return self.joints[name][0]

    # ---- clay ----
    def _add(self, fn, lo, hi, bone, k, op):
        self.shapes.append(Shape(fn, lo, hi, bone, k, op, self.tag))

    @contextmanager
    def tagged(self, name):
        """Clay added within `with S.tagged("teeth"):` can be found again by name (`Paint.on`), and grows no coat."""
        keep, self.tag = self.tag, name
        yield
        self.tag = keep

    def limb(self, a, b, ra, rb, bone, k=0.03, op="+", sym=False):
        """A tapered limb from a to b."""
        for s in ((1, -1) if sym else (1,)):
            m = _v((s, 1, 1))
            A_, B_ = _v(a) * m, _v(b) * m
            r = max(ra, rb)
            self._add(lambda p, A_=A_, B_=B_: d_limb(p, A_, B_, ra, rb), np.minimum(A_, B_) - r, np.maximum(A_, B_) + r, self._b(bone, s, sym), k, op)

    def ball(self, c, r, bone, k=0.03, op="+", sym=False, turn=(0, 0, 0), cut=None, soft=0.006):
        """An ellipsoid with radii r (x, y, z), turned by Euler angles. `cut(p)` slices it: only where that is negative is kept."""
        r = _v((r, r, r)) if np.isscalar(r) else _v(r)
        for s in ((1, -1) if sym else (1,)):
            C = _v(c) * _v((s, 1, 1))
            R = rot(turn[0], turn[1] * s, turn[2] * s) if any(turn) else None
            ext = np.abs(R) @ r if R is not None else r
            d = lambda p, C=C, R=R: d_ball(p, C, r, R)
            self._add(d if cut is None else lambda p, d=d: smax(d(p), cut(p), soft), C - ext, C + ext, self._b(bone, s, sym), k, op)

    def path(self, pts, radii, bones, k=0.02, op="+", sym=False):
        """A chain of limbs through pts; one bone for all or one per stretch."""
        for i in range(len(pts) - 1):
            self.limb(pts[i], pts[i + 1], radii[i], radii[i + 1], bones if isinstance(bones, str) else bones[i], k if i == 0 else 0.008, op, sym)

    def rope(self, pts, radii, bone, k=0.02, op="+", sym=False, fine=4):
        """One smooth strand through pts, evenly round, with no swelling where its stretches meet."""
        P, r = smooth(pts, radii, fine)
        for s in ((1, -1) if sym else (1,)):
            Q = P * _v((s, 1, 1))
            m = r.max()
            self._add(lambda p, Q=Q: d_rope(p, Q, r), Q.min(0) - m, Q.max(0) + m, self._b(bone, s, sym), k, op)

    def _b(self, bone, s, sym):
        if not sym or bone in self.joints:
            return bone
        return bone + ("L" if s > 0 else "R")

    def seam(self, pts, radii, drops, bones, k=0.007):
        """A lip: a chain of limbs whose points drop with the jaw by their own share (0 with the skull, 1 with the jaw),
        so that upper and lower meet at the corner of the mouth however far it opens. On both sides."""
        for i in range(len(pts) - 1):
            for s in (1, -1):
                m = _v((s, 1, 1))
                A_, B_, ra, rb = _v(pts[i]) * m, _v(pts[i + 1]) * m, radii[i], radii[i + 1]
                r = max(ra, rb)
                self.shapes.append(Shape(lambda p, A_=A_, B_=B_, ra=ra, rb=rb: d_limb(p, A_, B_, ra, rb), np.minimum(A_, B_) - r, np.maximum(A_, B_) + r,
                                         self._b(bones[i], s, True), k, "+", self.tag, (A_, B_, ra, rb, drops[i], drops[i + 1])))

    # ---- arms held out while the skin is laid, so they never fuse to the flanks ----
    def lift(self, angle):
        """Hold both arms out by `angle` about the shoulder. The skin is made in this pose; `rest` brings it back."""
        self.still = self.still or self.shapes[:]
        self.angle = angle
        for i, (c, r, gain) in enumerate(self.focus):  # (a hand takes its detail with it)
            near = min((sh for sh in self.shapes if sh.op == "+" and np.all((c > sh.lo - 0.02) & (c < sh.hi + 0.02))), key=lambda sh: float(sh.d(c[None])[0]), default=None)
            side = self.on_arm(near.bone) if near else 0
            if side:
                o = self.at("arm" + ("L" if side > 0 else "R"))
                self.focus[i] = (o + rot(0, 0, angle * side) @ (c - o), r, gain)
        for i, sh in enumerate(self.shapes):
            side = self.on_arm(sh.bone)
            if side:
                c, R = self.at("arm" + ("L" if side > 0 else "R")), rot(0, 0, angle * side)
                mid, half = (sh.lo + sh.hi) / 2, (sh.hi - sh.lo) / 2
                mid, half = c + R @ (mid - c), np.abs(R) @ half
                self.shapes[i] = Shape(lambda p, d=sh.d, c=c, R=R: d((p - c) @ R + c), mid - half, mid + half, sh.bone, sh.k, sh.op, sh.tag)

    def drop_jaw(self, angle):
        """Open the mouth by `angle` while the skin is laid, so its lips, teeth and tongue are all their own; `rest` shuts it."""
        self.still = self.still or self.shapes[:]
        self.gape = angle
        c = self.at("jaw")
        for i, sh in enumerate(self.shapes):
            if sh.seam:
                A_, B_, ra, rb, da, db = sh.seam
                A_, B_, r = c + rot(angle * da) @ (A_ - c), c + rot(angle * db) @ (B_ - c), max(ra, rb)
                self.lips.append((A_, B_, ra, rb, da, db))
                self.shapes[i] = Shape(lambda p, A_=A_, B_=B_, ra=ra, rb=rb: d_limb(p, A_, B_, ra, rb), np.minimum(A_, B_) - r, np.maximum(A_, B_) + r, sh.bone, sh.k, sh.op, sh.tag)
            elif sh.bone in self.on_jaw() or sh.bone[:-1] == "grin":  # the corners of the mouth go half as far
                R = rot(angle * (0.5 if sh.bone[:-1] == "grin" else 1))
                mid, half = (sh.lo + sh.hi) / 2, (sh.hi - sh.lo) / 2
                mid, half = c + R @ (mid - c), np.abs(R) @ half
                self.shapes[i] = Shape(lambda p, d=sh.d, R=R: d((p - c) @ R + c), mid - half, mid + half, sh.bone, sh.k, sh.op, sh.tag)

    def crane(self, by):
        """Hold the head up off the chest by `by` while the skin is laid, so that there is a throat under a low chin; `rest` lets it down."""
        self.still = self.still or self.shapes[:]
        self.up = v = _v(by)
        top = self.on_head()
        for i, (c, r, gain) in enumerate(self.focus):
            near = min((sh for sh in self.shapes if sh.op == "+" and np.all((c > sh.lo - 0.02) & (c < sh.hi + 0.02))), key=lambda sh: float(sh.d(c[None])[0]), default=None)
            if near and near.bone in top:
                self.focus[i] = (c + v, r, gain)
        self.crisp = [(c + v, r, to) for c, r, to in self.crisp]
        self.lips = [(a + v, b + v, *rest) for a, b, *rest in self.lips]
        for i, sh in enumerate(self.shapes):
            if sh.bone in top:
                self.shapes[i] = Shape(lambda p, d=sh.d: d(p - v), sh.lo + v, sh.hi + v, sh.bone, sh.k, sh.op, sh.tag)

    def on_head(self):
        """The head and all it carries."""
        out = {"head"}
        for b, (_, up) in self.joints.items():
            if up in out:
                out.add(b)
        return out

    def on_jaw(self):
        """The jaw and whatever hangs from it (a cock's wattles)."""
        return [b for b, (_, up) in self.joints.items() if b == "jaw" or up == "jaw"]

    @staticmethod
    def on_arm(bone):
        return (1 if bone[-1] == "L" else -1) if bone[:-1] in ("arm", "fore", "hand", "fing", "tips", "thumb") else 0

    def lowered(self, p, w=1.0):
        """Points of the lifted pose let down to rest, each by its arm's share `w` of the weight; and the turn that did it."""
        side = np.where(p[:, 0] < 0, -1.0, 1.0)
        c = np.where(side[:, None] > 0, self.at("armL"), self.at("armR"))
        a, b = 1 - w + w * np.cos(self.angle), w * np.sin(self.angle) * side
        q, m = p - c, a * a + b * b
        out = np.stack([(a * q[:, 0] + b * q[:, 1]) / m, (-b * q[:, 0] + a * q[:, 1]) / m, q[:, 2]], 1) + c
        return out, np.arctan2(b, a)

    def as_arm(self, p):
        """Where points of the lifted pose would lie at rest if they all belonged to an arm (those that can't: far away)."""
        q = self.lowered(p)[0]
        return np.where((q[:, :1] * p[:, :1] < 0) & (np.abs(q[:, :1]) > 1e-4), 9.0, q)

    def rest(self, p, n, bi, bw):
        """The skin as it hangs at rest (the inverse of the game's own skinning)."""
        if self.up is not None:
            top = self.on_head()
            p = p - self.up * (bw * np.isin(bi, [i for i, b in enumerate(self.joints) if b in top])).sum(1)[:, None]
        share = np.isin(bi, [i for i, b in enumerate(self.joints) if self.on_arm(b)])
        q, t = self.lowered(p, (bw * share).sum(1))
        co, si = np.cos(t), np.sin(t)
        n = np.stack([co * n[:, 0] + si * n[:, 1], -si * n[:, 0] + co * n[:, 1], n[:, 2]], 1)
        if self.gape:
            names = list(self.joints)
            w = (bw * np.isin(bi, [names.index(b) for b in self.on_jaw()])).sum(1)
            half = (bw * np.isin(bi, [i for i, b in enumerate(names) if b[:-1] == "grin"])).sum(1)
            a = 1 - w - half + w * math.cos(self.gape) + half * math.cos(self.gape / 2)
            b = w * math.sin(self.gape) + half * math.sin(self.gape / 2)
            c = self.at("jaw")
            r, m = q - c, a * a + b * b
            q = np.stack([r[:, 0], (a * r[:, 1] + b * r[:, 2]) / m, (-b * r[:, 1] + a * r[:, 2]) / m], 1) + c
            t = np.arctan2(b, a)
            co, si = np.cos(t), np.sin(t)
            n = np.stack([n[:, 0], co * n[:, 1] + si * n[:, 2], -si * n[:, 1] + co * n[:, 2]], 1)
        return q, n

    # ---- the field ----
    def field(self, p, cull=None):
        """Signed distance at points p (n, 3). With `cull`, shapes further than that are skipped; with NEAR, for points
        at the surface, so are those too far off to blend into it."""
        if cull is None or len(p) < 512:
            return self._field(p, cull)
        # points in small neighbourhoods, so each shape only meets those near it
        q = ((p - p.min(0)) / max(1e-9, np.ptp(p, axis=0).max()) * 63).astype(np.int64)
        order = np.argsort((q[:, 0] // 4 * 4096 + q[:, 1] // 4 * 64 + q[:, 2] // 4) * 64 + q[:, 0] % 4 * 16 + q[:, 1] % 4 * 4 + q[:, 2] % 4, kind="stable")
        P, n, B = p[order], len(p), 128
        at = np.arange(0, n, B)
        lo, hi = np.minimum.reduceat(P, at, axis=0), np.maximum.reduceat(P, at, axis=0)
        d = np.full(n, 9.0)
        far = cull
        for sh in self.shapes:
            cull = far if far != NEAR else min(NEAR, sh.k + 0.03)
            near = np.nonzero(np.all((hi > sh.lo - cull) & (lo < sh.hi + cull), axis=1))[0]
            if not len(near):
                continue
            i = (at[near][:, None] + np.arange(B)[None]).ravel()
            i = i[i < n]
            i = i[np.all((P[i] > sh.lo - cull) & (P[i] < sh.hi + cull), axis=1)]
            if len(i):
                e = sh.d(P[i])
                d[i] = smin(d[i], e, sh.k) if sh.op == "+" else -smin(-d[i], e, sh.k)
        out = np.empty(n)
        out[order] = d
        return out

    def _field(self, p, cull=None):
        d = np.full(p.shape[:-1], 9.0)
        for sh in self.shapes:
            if cull is not None:
                m = np.all((p > sh.lo - cull) & (p < sh.hi + cull), axis=-1)
                if not m.any():
                    continue
                q = sh.d(p[m])
                d[m] = smin(d[m], q, sh.k) if sh.op == "+" else -smin(-d[m], q, sh.k)
            else:
                q = sh.d(p)
                d = smin(d, q, sh.k) if sh.op == "+" else -smin(-d, q, sh.k)
        return d

    def grad(self, p, e=0.0012):
        k = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], float)
        g = sum(s * self.field(p + s * e, NEAR)[:, None] for s in k)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

    def grid(self, res):
        add = [s for s in self.shapes if s.op == "+"]
        lo = np.min([s.lo for s in add], axis=0) - 4 * res
        hi = np.max([s.hi for s in add], axis=0) + 4 * res
        n = np.ceil((hi - lo) / res).astype(int) + 1
        ax = [lo[i] + np.arange(n[i]) * res for i in range(3)]
        D = np.full(tuple(n), 9.0)
        for sh in self.shapes:
            pad = max(0.05, res * 5)
            i0 = np.clip(np.floor((sh.lo - pad - lo) / res).astype(int), 0, n - 1)
            i1 = np.clip(np.ceil((sh.hi + pad - lo) / res).astype(int) + 1, 1, n)
            sl = tuple(slice(i0[i], i1[i]) for i in range(3))
            P = np.stack(np.meshgrid(*[ax[i][sl[i]] for i in range(3)], indexing="ij"), axis=-1)
            q = sh.d(P)
            D[sl] = smin(D[sl], q, sh.k) if sh.op == "+" else -smin(-D[sl], q, sh.k)
        return D, lo

    def swell(self, p, back=False):
        """Space blown up round each focus (or let down again)."""
        for c, r, gain in self.focus:
            q = p - c
            d = np.linalg.norm(q, axis=1)
            x = np.linspace(0, r * 8, 4000)
            y = x * (1 + (gain - 1) * np.exp(-((x / r) ** 2)))
            to = np.interp(d, y, x) if back else np.interp(d, x, y)
            far = d > x[-1]
            p = c + q * np.where(far, 1, to / np.maximum(d, 1e-9))[:, None]
        return p

    def surface(self, *sizes, res=0.0055):
        """The skin at each triangle count in `sizes`: a list of (positions, faces, normals)."""
        import fast_simplification as fs
        D, lo = self.grid(res)
        v, f, _, _ = marching_cubes(D, 0.0, spacing=(res,) * 3)
        v = v + lo
        # drop stray crumbs
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components
        g = coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), shape=(len(v),) * 2)
        _, lab = connected_components(g, directed=False)
        size = np.bincount(lab)
        f = f[size[lab[f[:, 0]]] > 60]
        idx, inv = np.unique(f, return_inverse=True)
        v, f = v[idx], inv.reshape(f.shape)
        # a face needs finer clay than a back: cut the triangles there in four, twice, and press them onto the form
        for c, r, _ in self.focus:
            for shrink in (1.0, 0.8):
                near = np.linalg.norm(v - c, axis=1) < r * shrink
                n0 = len(v)
                v, f = split(v, f, near[f].any(1))
                new = v[n0:]
                for _ in range(2):
                    new = new - self.grad(new) * np.clip(self.field(new, NEAR), -0.006, 0.006)[:, None]
                v[n0:] = new
        out = []
        for tris in sizes:
            # the simplifier sees a face larger than it is, so it spends more triangles there
            w, g = fs.simplify(self.swell(v).astype(np.float32), f.astype(np.int32), target_count=tris, agg=3 if tris > 1200 else 6) if len(f) > tris else (self.swell(v), f)
            w = self.swell(w.astype(float), back=True)
            for _ in range(3):  # back onto the exact surface
                w = w - self.grad(w) * np.clip(self.field(w, NEAR), -0.01, 0.01)[:, None]
            n = self.grad(w)
            fn = np.cross(w[g[:, 1]] - w[g[:, 0]], w[g[:, 2]] - w[g[:, 0]])
            if (np.einsum("ij,ij->i", fn, n[g[:, 0]]) < 0).mean() > 0.5:
                g = g[:, ::-1]
            out.append((w, g, n))
        return out

    def occlusion(self, p, n):
        occ = np.zeros(len(p))
        for h, w in ((0.012, 0.9), (0.03, 0.8), (0.06, 0.6), (0.11, 0.42)):
            occ += w * np.clip((h - self.field(p + n * h, 0.16)) / h, 0, 1)
        return np.clip(1 - occ * 0.42, 0, 1)

    def weights(self, p, soft=0.022, hops=2, f=None, ease=0.0):
        """Four bones a point. With the skin's triangles `f`, shares are spread about `ease` over it round the shoulders,
        so a raised arm draws up the whole flank instead of a narrow web."""
        names = list(self.joints)
        ids = {n: i for i, n in enumerate(names)}
        D = np.full((len(p), len(names)), 9.0)
        for sh in self.shapes:
            if sh.op == "+":
                i = ids[sh.bone]
                D[:, i] = np.minimum(D[:, i], sh.d(p))
        # bones only share skin with near relations
        adj = np.eye(len(names), dtype=bool)
        for n, (_, par) in self.joints.items():
            if par:
                adj[ids[n], ids[par]] = adj[ids[par], ids[n]] = True
        reach = np.linalg.matrix_power(adj.astype(int), hops) > 0
        near = D.argmin(1)
        D = np.where(reach[near], D, 9.0)
        soft = np.full(len(p), soft)
        for c, r, to in self.crisp:
            k = np.exp(-(((p - c) / r) ** 2).sum(1))
            soft = soft + (to - soft) * k
        W = np.exp(-(D - D.min(1, keepdims=True)) / soft[:, None])
        if f is not None:
            from scipy.sparse import coo_matrix, diags
            W /= W.sum(1, keepdims=True)
            e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
            G = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(len(p),) * 2).tocsr()
            G = diags(1 / np.maximum(1, np.asarray(G.sum(1)).ravel())) @ G
            step = np.linalg.norm(p[e[:, 0]] - p[e[:, 1]], axis=1).mean()
            far = np.minimum(*[np.linalg.norm(p - self.at("arm" + s), axis=1) for s in "LR"])
            near = np.clip(1.6 - far / (ease * 3), 0, 1)[:, None]
            for _ in range(int((ease / step) ** 2)):
                W += (G @ W - W) * near
        if self.zip and self.lips:
            best, go = np.full(len(p), 9.0), np.zeros(len(p))
            for a, b, ra, rb, da, db in self.lips:
                t = np.clip((p - a) @ (b - a) / max(1e-9, (b - a) @ (b - a)), 0, 1)
                d = np.linalg.norm(p - a - t[:, None] * (b - a), axis=1) - (ra + (rb - ra) * t)
                go = np.where(d < best, da + (db - da) * t, go)
                best = np.minimum(best, d)
            k = np.clip(1.5 - best / (self.zip * (1 + 0.5 * (1 - np.abs(2 * go - 1)))), 0, 1)  # (further round the corners, where cheek and jaw part ways)
            k = (k * k * (3 - 2 * k))[:, None]
            T = np.zeros_like(W)
            T[:, ids["head"]], T[:, ids["jaw"]] = np.clip(1 - 2 * go, 0, 1), np.clip(2 * go - 1, 0, 1)
            for s, g in (("L", 1), ("R", -1)):
                T[:, ids["grin" + s]] = np.where(p[:, 0] * g > 0, 1 - np.abs(2 * go - 1), 0)
            W = W / W.sum(1, keepdims=True) * (1 - k) + T * k
        order = np.argsort(-W, axis=1)[:, :4]
        W4 = np.take_along_axis(W, order, 1)
        W4[W4 < 0.02] = 0
        W4 /= W4.sum(1, keepdims=True)
        return order, W4


def split(v, f, pick):
    """Cut the picked triangles in four at the middles of their edges, and their neighbours to match."""
    if not pick.any():
        return v, f
    e = np.sort(np.stack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]], 1), axis=2)  # (faces, 3 edges, 2)
    key = e[..., 0].astype(np.int64) * (len(v) + 1) + e[..., 1]
    cut = np.unique(key[pick])
    at = np.searchsorted(cut, key)
    has = (at < len(cut)) & (cut[np.minimum(at, len(cut) - 1)] == key)
    mid = np.where(has, len(v) + at, -1)
    a, b = cut // (len(v) + 1), cut % (len(v) + 1)
    v = np.concatenate([v, (v[a] + v[b]) / 2])
    n = has.sum(1)
    out = [f[n == 0]]
    t, m = f[n == 3], mid[n == 3]
    out += [np.stack(q, 1) for q in ((t[:, 0], m[:, 0], m[:, 2]), (m[:, 0], t[:, 1], m[:, 1]), (m[:, 2], m[:, 1], t[:, 2]), (m[:, 0], m[:, 1], m[:, 2]))]
    for k in range(3):  # one edge cut: two triangles
        s = (n == 1) & has[:, k]
        A, B, C, M = f[s, k], f[s, (k + 1) % 3], f[s, (k + 2) % 3], mid[s, k]
        out += [np.stack([A, M, C], 1), np.stack([M, B, C], 1)]
        s = (n == 2) & ~has[:, k]  # two cut, edge k whole: three triangles
        A, B, C, M, N = f[s, k], f[s, (k + 1) % 3], f[s, (k + 2) % 3], mid[s, (k + 1) % 3], mid[s, (k + 2) % 3]
        out += [np.stack([A, B, M], 1), np.stack([A, M, N], 1), np.stack([N, M, C], 1)]
    return v, np.concatenate(out)


class Paint:
    """Strokes over the skin. Channels: rgb (sRGB 0..1), fur (0..1 of the coat's length), comb
    (direction the hair lies in), gloss and kind (what the skin is made of, see KIND)."""

    KIND = {"skin": 0, "hide": 1, "horn": 2, "scale": 3, "wet": 4, "cloth": 5, "metal": 6, "feather": 7, "tooth": 8}

    def __init__(self, p, n):
        self.p, self.n, self.arm = p, n, p
        self.laid = p  # where the points were while the skin was laid: arms out, mouth open
        m = len(p)
        self.rgb = np.zeros((m, 3))
        self.fur = np.zeros(m)
        self.comb = np.zeros((m, 3))
        self.gloss = np.full(m, 0.2)
        self.kind = np.zeros(m, int)
        self.soft = np.ones(m)  # how much of the baked shade to keep
        self.long = np.zeros(m)  # how long the loose locks growing here are (model units), 0 for none
        self.tip = np.zeros((m, 3))  # and the colour they fade to
        self.slim = np.zeros(m)  # for feathers: 0 a round tile, 1 a long pointed hackle
        self.rise = np.zeros(m)  # how far they stand up before they fall, 0..1
        self.fine = np.ones(m)  # below 1, more and narrower locks (a beard)

    def locks(self, w, length, tip=None, rise=None):
        """Loose locks of hair: how long, the colour of their tips, and how far they stand up from the skin."""
        w = np.broadcast_to(w, (len(self.p),)).astype(float)
        self.long = self.long * (1 - w) + length * w
        if tip is not None:
            c = np.array([int(tip[i:i + 2], 16) / 255 for i in (1, 3, 5)])
            self.tip = self.tip * (1 - w[:, None]) + c * w[:, None]
        if rise is not None:
            self.rise = self.rise * (1 - w) + rise * w

    @contextmanager
    def lay(self):
        """Within `with P.lay():` points are where they were while the skin was laid (for the inside of the mouth)."""
        keep, self.p = self.p, self.laid
        yield
        self.p = keep

    def of(self, *bones):
        """How far each point moves with these bones (both sides), 0..1."""
        ids = [i for i, b in enumerate(self.bones) if b in bones or b[:-1] in bones]
        return (self.bw * np.isin(self.bi, ids)).sum(1)

    def on(self, S, *tags, soft=0.002, off=0.0):
        """How nearly each point lies on clay tagged so."""
        d = np.full(len(self.p), 9.0)
        for sh in S.shapes:
            if sh.tag in tags:
                q = sh.d(self.laid)
                d = np.minimum(d, np.abs(q)) if sh.op == "-" else smin(d, q, sh.k)
        return self.mask(d - off, soft)

    def within(self, S, tag, pad=0.0, soft=0.002):
        """What lies inside a hollow tagged so (or up to `pad` outside it), on the skin or its coat."""
        return self.mask(np.min([sh.d(self.laid) for sh in S.whole if sh.tag == tag], axis=0) - pad, soft)

    def mask(self, d, soft=0.015):
        """1 inside a distance, easing to 0 over `soft`."""
        t = np.clip(0.5 - d / (2 * soft), 0, 1)
        return t * t * (3 - 2 * t)

    def colour(self, w, col, mix=1.0):
        c = np.array([int(col[i:i + 2], 16) / 255 for i in (1, 3, 5)])
        a = (np.broadcast_to(w, (len(self.p),)) * mix)[:, None]
        self.rgb = self.rgb * (1 - a) + c * a

    def hair(self, w, length):
        w = np.broadcast_to(w, (len(self.p),))
        self.fur = self.fur * (1 - w) + length * w

    def lie(self, w, dirs):
        w = np.broadcast_to(w, (len(self.p),))[:, None]
        self.comb = self.comb * (1 - w) + np.broadcast_to(np.asarray(dirs, float), self.p.shape) * w

    def crease(self, w, dirs):
        """Bare skin folds across `dirs`: the longer that is (up to 1), the deeper."""
        self.lie(w, dirs)

    def sheen(self, w, g):
        w = np.broadcast_to(w, (len(self.p),))
        self.gloss = self.gloss * (1 - w) + g * w

    def made(self, w, kind):
        self.kind = np.where(np.broadcast_to(w, (len(self.p),)) > 0.5, self.KIND[kind], self.kind)

    def ball(self, c, r, soft=0.015, sym=False, turn=(0, 0, 0)):
        r = _v((r, r, r)) if np.isscalar(r) else _v(r)
        w = 0
        for s in ((1, -1) if sym else (1,)):
            R = rot(turn[0], turn[1] * s, turn[2] * s) if any(turn) else None
            w = np.maximum(w, self.mask(d_ball(self.p, _v(c) * _v((s, 1, 1)), r, R), soft))
        return w

    @contextmanager
    def arms(self):
        """Within `with P.arms():` every point is taken as part of an arm, so the flank an arm hangs beside is not painted."""
        keep, self.p = self.p, self.arm
        yield
        self.p = keep

    def limb(self, a, b, ra, rb, soft=0.015, sym=False):
        w = 0
        for s in ((1, -1) if sym else (1,)):
            m = _v((s, 1, 1))
            w = np.maximum(w, self.mask(d_limb(self.p, _v(a) * m, _v(b) * m, ra, rb), soft))
        return w

    def noise(self, freq, seed=0):
        """Smooth value noise, 0..1."""
        q = self.p * freq + seed * 17.3
        i = np.floor(q).astype(np.int64)
        f = q - i
        f = f * f * (3 - 2 * f)

        def h(o):
            j = i + o
            x = np.sin(j[:, 0] * 127.1 + j[:, 1] * 311.7 + j[:, 2] * 74.7) * 43758.5453
            return x - np.floor(x)
        out = 0
        for o in np.ndindex(2, 2, 2):
            o = np.array(o)
            out = out + h(o) * np.prod(np.where(o, f, 1 - f), axis=1)
        return out


def pack(skin, coat, locks=None) -> bytes:
    """A creature's skin and its coarser furry shell as bytes (read by src/render/creature.ts): the
    four counts, then per vertex position, normal + kind, colour + shade, comb + fur, bones and
    weights, then the triangles. Then its loose locks (see hair.py), if it has any: how many, and for each
    the four points of its curve, which way is across it and how wide, the way the skin faces and its shade,
    the colours of root and tip, bones and weights."""
    i8 = lambda a: np.clip(np.round(a * 127), -127, 127).astype(np.int8)
    u8 = lambda a: np.clip(np.round(a * 255), 0, 255).astype(np.uint8)
    four = lambda a, b: np.concatenate([a, b[:, None]], axis=1).tobytes()
    out = [struct.pack("<IIII", len(skin["p"]), skin["f"].size, len(coat["p"]), coat["f"].size)]
    for m in (skin, coat):
        out.append(np.clip(np.round(m["p"] * 16384), -32767, 32767).astype("<i2").tobytes())
        if len(m["p"]) % 2:
            out.append(b"\0\0")
        out.append(four(i8(m["n"]), m["kind"].astype(np.int8)))
        out.append(four(u8(m["rgb"]), u8(m["ao"])))
        out.append(four(i8(m["comb"]), i8(m["fur"])))
        out.append(m["bi"].astype(np.uint8).tobytes())
        out.append(u8(m["bw"]).tobytes())
        out.append(m["f"].astype("<u2").tobytes())
        if m["f"].size % 2:
            out.append(b"\0\0")
    if locks is not None:
        k = locks
        out.append(struct.pack("<I", len(k["curve"])))
        out.append(np.clip(np.round(k["curve"] * 16384), -32767, 32767).astype("<i2").tobytes())
        out.append(four(i8(k["side"]), np.clip(np.round(k["width"] * 3000), 1, 127).astype(np.int8)))
        out.append(four(i8(k["n"]), np.clip(np.round(k["ao"] * 127), 0, 127).astype(np.int8)))
        out.append(four(u8(k["root"]), u8(k["seed"])))
        out.append(four(u8(k["tip"]), u8(k["curl"])))
        out.append(k["bi"].astype(np.uint8).tobytes())
        out.append(u8(k["bw"]).tobytes())
    return b"".join(out)


def join(*ms):
    """Several pieces of mesh as one."""
    at, out = 0, {k: [] for k in ms[0]}
    for m in ms:
        for k in out:
            out[k].append(m[k] + at if k == "f" else m[k])
        at += len(m["p"])
    return {k: np.concatenate(v) for k, v in out.items()}
