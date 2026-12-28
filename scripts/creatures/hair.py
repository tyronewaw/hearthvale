"""Loose locks of hair: ribbons that grow out of the coat, rise a little, and fall over the body like hair does.

Each lock is one smooth curve (a cubic Bezier), found by letting a strand grow: it sets off the way the
coat is combed, sinks under its own weight and is pushed clear of the body wherever it would pass into it.
The game draws every lock as a ribbon cut into fine strands (`lockMaterial` in src/render/locks.ts)."""
from __future__ import annotations

import numpy as np
from scipy.spatial import cKDTree

from sculpt import NEAR

STEPS = 9


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def within(rgb):
    """Colours too bright to show, brought back without changing their hue (cut off at white, cream turns to lemon)."""
    return rgb / np.maximum(1, rgb.max(-1, keepdims=True))


def scatter(mesh, long, gap, rng, slim, fine, short=0.012):
    """Points spread evenly over the skin where locks grow, `gap(length)` apart: which triangle, and where in it."""
    p, f = mesh["open"], mesh["f"]
    f = f[(long[f] > short).all(1)]
    a, b, c = p[f[:, 0]], p[f[:, 1]], p[f[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    lt = long[f].mean(1)
    st = slim[f].mean(1)
    fn = fine[f].mean(1)
    want = area / (gap(lt, st) * fn) ** 2
    pick = rng.choice(len(f), int(want.sum() * 7), p=want / want.sum())
    u = np.sqrt(rng.random(len(pick)))
    v = rng.random(len(pick))
    w = np.stack([1 - u, u * (1 - v), u * v], 1)
    q = np.einsum("ij,ijk->ik", w, p[f[pick]])
    r = gap(lt[pick], st[pick]) * fn[pick]
    tree, gone, keep = cKDTree(q), np.zeros(len(q), bool), []
    for i in range(len(q)):
        if not gone[i]:
            keep.append(i)
            gone[tree.query_ball_point(q[i], r[i])] = True
    return f[pick[keep]], w[keep]


def lift(ao, long):
    """A long lock hangs out of the shade it grows in."""
    return ao + (1 - ao) * 0.7 * np.clip(long / 0.13 - 0.35, 0, 1)


def grow(S, mesh, P, gap=0.3, wide=0.34, weight=1.0, wild=0.16, curl=0.0, least=0.011, most=0.0125, seed=5, share=1.0, off=(), feather=False, short=0.012):
    """The locks for a painted skin (`P`, a Paint over `mesh`), lying over the clay `S` as it is at rest."""
    rng = np.random.default_rng(seed)
    tri, w = scatter(mesh, P.long, lambda ln, sl: np.clip(ln * gap * (1 - 0.68 * sl if feather else 1), least, most), rng, P.slim, P.fine, short)
    if share < 1:
        k = rng.random(len(tri)) < share
        tri, w = tri[k], w[k]
    at = lambda a: np.einsum("ij,ij...->i...", w, a[tri])
    n, long = unit(at(mesh["n"])), at(P.long) * rng.uniform(0.72, 1.18, len(tri))
    root = at(mesh["p"]) - n * 0.004
    m = len(root)
    comb = at(mesh["comb"])
    comb = unit(comb - n * np.einsum("ij,ij->i", comb, n)[:, None] + rng.normal(0, wild, (m, 3)))
    rise = np.clip(at(P.rise) + rng.normal(0, 0.05, m), 0.02, 1)
    lay = rng.uniform(0.35, 1.0, m)  # some lie close under the others, some ride on top
    d = unit(comb * (1 - rise * 0.8)[:, None] + n * (0.13 + rise)[:, None])
    sway = rng.normal(0, 0.10, m) + rng.choice([-1, 1], m) * 0.05  # each bends a little to one side
    slim = np.clip(at(P.slim), 0, 1) if feather else 0
    pts, q = [root], root.copy()
    ds = long / (STEPS - 1)
    for i in range(1, STEPS):
        t = i / (STEPS - 1)
        sink = weight * (0.10 + 0.30 * t) * np.clip(long / 0.07, 0.35, 1.6) * (1 - 0.75 * rise * (1 - t)) * (1 - 0.8 * np.clip(rise * 2 - 1, 0, 1))  # (what stands on end stays there)
        d = unit(d + comb * (0.22 * (1 - rise * 0.7))[:, None] + np.array([0, -1.0, 0]) * sink[:, None])
        d = unit(d + np.cross(n, d) * sway[:, None])
        q = q + d * ds[:, None]
        clear = 0.007 * min(1, t * 3) + long * (0.04 + 0.15 * t * (1 - 0.5 * t)) * lay * (0.8 + rise * 1.4)
        for _ in range(2):
            gap_ = clear - S.field(q, NEAR)
            q = q + S.grad(q) * np.clip(gap_, 0, 0.03)[:, None]
        d = unit(q - pts[-1])
        q = pts[-1] + d * ds[:, None]
        pts.append(q)
    G = np.stack(pts, 1)
    # the smooth curve nearest to what grew
    t = np.linspace(0, 1, STEPS)
    B = np.stack([(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3], 1)
    rhs = G - B[:, 0][None, :, None] * G[:, :1] - B[:, 3][None, :, None] * G[:, -1:]
    mid = np.einsum("jk,ikl->ijl", np.linalg.pinv(B[:, 1:3]), rhs)
    curve = np.concatenate([G[:, :1], mid, G[:, -1:]], 1)
    along = unit(G[:, -1] - G[:, 0])
    face = unit(S.grad(G[:, STEPS // 2]) * 0.7 + n * 0.5)
    side = np.cross(along, face)
    bad = np.linalg.norm(side, axis=1) < 0.25
    side[bad] = np.cross(along[bad], np.array([0.0, 0, 1]))
    side = unit(side + rng.normal(0, 0.04 if feather else 0.12, (m, 3)))
    side = unit(side - along * np.einsum("ij,ij->i", side, along)[:, None])
    who = tri[np.arange(m), w.argmax(1)]
    tone = np.exp(rng.normal(0, 0.07, (m, 1)))
    hue = 1 + rng.normal(0, 0.028, (m, 1)) * np.array([[1, 0.15, -1.1]])  # warmer or cooler, never pink or green
    # none hangs across an eye
    seen = np.ones(m, bool)
    for c, r in off:
        seen &= (np.linalg.norm(G - np.array(c), axis=2) > r).all(1)
    order = rng.permutation(m)  # so any first part of the list covers the whole body
    out = dict(curve=curve, side=side, width=np.maximum(0.006, long * wide * (1 - 0.74 * slim) * rng.uniform(0.8, 1.2, m) * at(P.fine) ** 0.5), n=unit(n * 0.6 + S.grad(G[:, STEPS // 2]) * 0.6), ao=lift(at(mesh["ao"]), long),
               root=within(at(mesh["rgb"]) * tone * hue), tip=within(at(P.tip) * tone * hue), seed=rng.random(m), curl=slim if feather else np.full(m, curl), bi=mesh["bi"][who], bw=mesh["bw"][who])
    return {k: v[order][seen[order]] for k, v in out.items()}
