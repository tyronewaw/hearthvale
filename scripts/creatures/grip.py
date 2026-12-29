"""How a hand closes: round the handle of a tool, and on itself as a fist. Worked out on each body's own hand, so skin meets wood.

Every finger is wound round the handle one bone at a time, from the knuckle out, each stopping where its flesh touches;
the thumb then comes across from the other side. The game (src/render/folk-rig.ts) mixes these with the open hand.
"""
from __future__ import annotations

import functools

import numpy as np
from scipy.optimize import minimize
from scipy.spatial import cKDTree

import cloth as C
import human as H
import people as P

HANDLE = 0.0092  # the usual thickness of a handle (gear.py), as a radius, for a man
unit = lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True)


def turn(axis, a):
    """The matrix of a turn about an axis."""
    x, y, z = axis / np.linalg.norm(axis)
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


def quat(R):
    w = np.sqrt(max(0, 1 + np.trace(R))) / 2
    if w > 1e-3:
        q = [(R[2, 1] - R[1, 2]) / (4 * w), (R[0, 2] - R[2, 0]) / (4 * w), (R[1, 0] - R[0, 1]) / (4 * w), w]
    else:
        v = np.linalg.eigh((R + R.T) / 2)[1][:, -1]
        q = [*v, 0]
    return np.array(q)


class Hand:
    """The right hand of one body, as it rests: its joints, its flesh bone by bone, and which way it faces."""

    def __init__(self, kind):
        p = self.p = P.person(kind)
        self.k = P.PEOPLE[kind][0]
        at = self.at = {b[:-1]: p.at[b] for b in ("handR", *(x for x in P.FINE if x[-1] == "R"))}
        for d, n in zip(P.DIGITS, (3, 2, 4, 5, 1)):  # and the fingertips
            tip, j3 = H.joint(p.v, f"r-finger-{n}-4"), H.joint(p.v, f"r-finger-{n}-3")
            at[d + "4"] = tip
        used = np.unique(H.faces("body"))
        W, n = P.shares()[used], C.normals(p.v, H.faces("body"))[used]
        own = W.argmax(1)
        self.flesh = {b[:-1]: p.v[used][own == P.BONES.index(b)] for b in ("handR", *(x for x in P.FINE if x[-1] == "R"))}
        self.face = {b[:-1]: n[own == P.BONES.index(b)] for b in ("handR", *(x for x in P.FINE if x[-1] == "R"))}
        self.F = unit(at["mid1"] - at["hand"])
        side = at["ind1"] - at["lit1"]
        self.K = unit(side - self.F * (side @ self.F))  # across the knuckles, towards the thumb
        self.N = np.cross(self.F, self.K) * 1.0
        if (at["thu3"] - at["mid1"]) @ self.N < 0:
            self.N = -self.N
        # the way the fingers fold: about the knuckles, tips towards the palm
        self.fold = self.K if np.cross(self.K, self.F) @ self.N > 0 else -self.K

    def splay(self, d):
        """The turn that lays a finger parallel to the middle one as it folds."""
        way = unit(self.at[d + "2"] - self.at[d + "1"])
        a = np.arctan2(way @ self.K, way @ self.F)
        return turn(np.cross(self.K, self.F), a) if abs((turn(np.cross(self.K, self.F), a) @ way) @ self.K) < abs((turn(np.cross(self.K, self.F), -a) @ way) @ self.K) else turn(np.cross(self.K, self.F), -a)

    def pose(self, d, R):
        """Where a finger's flesh and joints go when its three bones are turned by R[0..2], each on top of the last."""
        A, t, out, js = np.eye(3), np.zeros(3), [], []
        for j in range(3):
            b, o = d + str(j + 1), self.at[d + str(j + 1)]
            o2 = A @ o + t
            A = A @ R[j]
            t = o2 - A @ o
            js.append(o2)
            out.append((self.flesh[b] @ A.T + t, self.face[b] @ A.T))
        js.append(A @ self.at[d + "4"] + t)
        return out, js


def far_from(p, c, h):
    q = p - c
    return np.linalg.norm(q - np.outer(q @ h, h), axis=1)


def wrapped(kind, r):
    """The hand closed round a rod of radius `r` (0: a fist)."""
    G = Hand(kind)
    k, F, K, N, at = G.k, G.F, G.K, G.N, G.at
    # the rod lies from the root of the first finger to the heel of the hand
    slant = 0.42 if r else 0.0
    h = unit(K * np.cos(slant) + F * np.sin(slant))
    palm = np.concatenate([G.flesh["hand"], *(G.flesh[d + "1"] for d in P.DIGITS[:4])])
    c = at["mid1"] - F * 0.019 * k + N * 0.05 * k
    rr = max(r, 0.004) * k
    near = palm[(np.abs((palm - c) @ K) < 0.030 * k)]
    lo, hi = 0.0, 0.05 * k
    for _ in range(30):  # laid down on the palm
        m = (lo + hi) / 2
        lo, hi = (m, hi) if np.quantile(far_from(near, c - N * m, h), 0.004) > rr - 0.0018 * k else (lo, m)
    c = c - N * lo
    out, solid = {}, [G.flesh["hand"]]
    limits = ((1.32, 1.75, 1.15) if r else (1.5, 1.72, 1.2))
    for d in ("ind", "mid", "rin", "lit"):
        S = G.splay(d)
        fold = lambda a: [turn(G.fold, a[0]) @ S, S.T @ turn(G.fold, a[1]) @ S, S.T @ turn(G.fold, a[2]) @ S]
        a = [0.0, 0.0, 0.0]
        for j in range(3):
            for x in np.arange(0, limits[j], 0.02):
                a[j] = x
                bits, js = G.pose(d, fold(a))
                b, l = bits[j][0], js[j + 1] - js[j]
                b = b[((b - js[j]) @ l) / (l @ l) > 0.4]  # (its root is never clear of the palm)
                if r and x > 0.1 and far_from(b, c, h).min() < rr - 0.0018 * k:
                    break
                if not r and j == 2 and x > 0.2:  # fingertips meet the palm
                    tip, tn = bits[2]
                    t_ = cKDTree(G.flesh["hand"])
                    if t_.query(tip)[0].min() < 0.004 * k:
                        break
        out[d] = R = fold(a)
        out.setdefault("bends", {})[d] = [round(x, 2) for x in a]
        solid += [q for q, _ in G.pose(d, R)[0]]
    # the thumb: over the first two fingers from the other side
    S = np.concatenate(solid)
    n_ = np.concatenate([G.face["hand"], *(n for d in ("ind", "mid", "rin", "lit") for _, n in G.pose(d, out[d])[0])])
    tree = cKDTree(S)
    mids = [G.pose(d, out[d])[1] for d in ("ind", "mid")]
    goal = (mids[0][1] + mids[0][2] + mids[1][1] + mids[1][2]) / 4  # on the backs of their middle bones
    way = unit(np.cross(mids[0][2] - mids[0][1], K))
    way = way if way @ (goal - (at["hand"] + F * 0.05 * k)) > 0 else -way
    goal = goal + way * (0.017 if r else 0.011) * k
    base = unit(at["thu2"] - at["thu1"])
    ax = [np.cross(base, N), F, base]
    ax[0] = unit(ax[0])
    # which way the thumb's own joints fold: across the palm towards the little finger
    f2 = unit(np.cross(unit(at["thu3"] - at["thu2"]), -K))

    def build(x):
        return [turn(ax[0], x[0]) @ turn(ax[1], x[1]) @ turn(ax[2], x[2]), turn(f2, x[3]), turn(f2, x[4])]

    def cost(x):
        bits, js = G.pose("thu", build(x))
        e = 0.0
        pad = bits[2][0]
        e += 7 * (np.linalg.norm(js[3] * 0.5 + js[2] * 0.5 - goal) / (0.02 * k)) ** 2
        for j, (q, _) in enumerate(bits):
            d_, i = tree.query(q)
            deep = -((q - S[i]) * n_[i]).sum(1)
            w = 1.0 if j else 0.15  # (the ball of the thumb is part of the palm)
            e += w * 60 * (np.clip(deep, 0, 0.012 * k) * (d_ < 0.012 * k) / (0.01 * k)).clip(0).mean() * 4
            if r:
                e += w * 120 * (np.clip(rr - far_from(q, c, h), 0, None) / (0.01 * k)).mean()
        e += 0.25 * (x[0] ** 2 + x[1] ** 2) + 0.6 * x[2] ** 2 + 0.1 * (x[3] ** 2 + x[4] ** 2) + 30 * (np.clip(-0.05 - x[3], 0, None) + np.clip(-0.05 - x[4], 0, None) + np.clip(x[3] - 1.0, 0, None) + np.clip(x[4] - 1.3, 0, None)) ** 2
        e += 20 * np.clip(np.abs(x[:3]) - [0.9, 0.9, 0.7], 0, None).sum() ** 2
        return e
    best = min((minimize(cost, x0, method="Nelder-Mead", options=dict(maxiter=900, xatol=1e-3, fatol=1e-3)) for x0 in ([0, 0, 0, 0.3, 0.3], [0.4, 0.3, 0, 0.3, 0.3], [-0.4, 0.3, 0, 0.3, 0.3], [0.4, -0.3, 0, 0.3, 0.3], [-0.4, -0.3, 0, 0.3, 0.3])), key=lambda m: m.fun)
    out["thu"] = build(best.x)
    out["thumb"] = dict(goal=goal, tip=G.pose("thu", out["thu"])[1])
    return G, out, c, h, best


@functools.cache
def closed(kind):
    """For rig.json: the bones' turns (right hand, in the order of people.FINE) round a handle and in a fist, and where the handle runs."""
    G, grip, c, h, _ = wrapped(kind, HANDLE)
    _, fist, *_ = wrapped(kind, 0)
    row = lambda o: [[round(float(x), 4) for x in quat(o[d][j])] for d in P.DIGITS for j in range(3)]
    return dict(grip=row(grip), fist=row(fist), rod=[round(float(x), 5) for x in (*c, *h)], palm=[round(float(x), 5) for x in (*G.F, *G.N)])


if __name__ == "__main__":
    import sys
    for kind in sys.argv[1:] or P.PEOPLE:
        G, o, c, h, best = wrapped(kind, HANDLE)
        print(kind, "thumb", best.x.round(2), "cost", round(best.fun, 3), closed(kind)["rod"])
