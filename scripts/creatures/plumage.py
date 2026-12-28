"""Real feathers for the rooster: curved blades rooted in the skin, laid like tiles along the way the
plumage lies, and long quills placed by hand for the wings and tail.

A blade's `comb` channel holds where on the feather each point is (along, across, how pointed), so the
game can cut its outline and draw the barbs and the shaft."""
from __future__ import annotations

import numpy as np
from scipy.spatial import cKDTree

U = np.array([0.0, 0.3, 0.62, 0.86, 1.0])
WIDE = np.array([0.7, 1.0, 1.0, 1.0, 0.8])  # a plain strip: the game cuts the feather's outline out of it, so it stays round up close


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def blades(root, d, n, length, width, col, tip, bi, bw, ao, S=None, droop=0.0, us=U, wide=WIDE, lift=0.05, point=0.0):
    """Feathers as a mesh. Everything is per feather; `S` (a Sculpt) keeps them lying just off the body."""
    root, d, n = root.astype(float), unit(d), unit(n)
    side = unit(np.cross(d, n))
    m, k = len(root), len(us)
    point = np.broadcast_to(np.asarray(point, float), (m,))
    P, N, C, A, B = [], [], [], [], []
    for j, u in enumerate(us):
        mid = root + d * (length * u)[:, None] + n * (length * lift * (0.4 + u))[:, None]
        mid[:, 1] -= droop * length * u * u
        for v in (-1, 0, 1):
            q = mid + side * (width * wide[j] * v * 0.5)[:, None] - n * (width * 0.16 * abs(v) * wide[j])[:, None]
            P.append(q)
            N.append(unit(n + side * v * 0.45))
            t = np.clip((u - 0.45) / 0.4, 0, 1) + abs(v) * 0.25 * u
            C.append(col + (tip - col) * np.clip(t, 0, 1)[None, None] if np.isscalar(t) else col)
            A.append(ao * (0.55 + 0.45 * u))
            B.append(np.stack([np.full(m, u), np.full(m, v * 0.98), point], 1))
    P, N, C, A, B = (np.stack(x, 1) for x in (P, N, C, A, B))
    if S is not None:  # hug the body: each row a little further out than the last
        for j in range(1, k):
            q = P[:, j * 3:j * 3 + 3].reshape(-1, 3)
            g = S.grad(q)
            want = 0.005 + np.repeat(length, 3) * lift * (0.6 + 1.3 * us[j]) - np.tile([0.2, 0, 0.2], m) * np.repeat(width, 3) * 0.35
            q = q + g * np.clip(want - S.field(q, 0.12), -0.05, 0.05)[:, None]
            P[:, j * 3:j * 3 + 3] = q.reshape(-1, 3, 3)
            N[:, j * 3:j * 3 + 3] = unit(N[:, j * 3:j * 3 + 3] * 0.6 + g.reshape(-1, 3, 3) * 0.6)
    f = []
    for j in range(k - 1):
        for v in range(2):
            a, b, c, e = j * 3 + v, j * 3 + v + 1, j * 3 + v + 3, j * 3 + v + 4
            f += [(a, b, c), (b, e, c)]
    F = (np.array(f)[None] + (np.arange(m) * k * 3)[:, None, None]).reshape(-1, 3)
    kk = k * 3
    return dict(p=P.reshape(-1, 3), n=N.reshape(-1, 3), f=F, rgb=np.clip(C, 0, 1).reshape(-1, 3), ao=A.reshape(-1), fur=np.zeros(m * kk),
                comb=B.reshape(-1, 3), kind=np.full(m * kk, 7), bi=np.repeat(bi, kk, 0), bw=np.repeat(bw, kk, 0))


def cover(S, mesh, quill, tip, slim, spacing=0.33, seed=3, wide=0.66):
    """Tile the skin with feathers wherever `quill` (their length) isn't zero; `slim` ones are long and narrow."""
    rng = np.random.default_rng(seed)
    p = mesh["p"]
    order = rng.permutation(np.nonzero(quill > 0.012)[0])
    tree, taken, keep = cKDTree(p[order]), np.zeros(len(order), bool), []
    for i, v in enumerate(order):
        if not taken[i]:
            keep.append(v)
            taken[tree.query_ball_point(p[v], quill[v] * spacing * (1 - 0.5 * slim[v]))] = True
    k = np.array(keep)
    n = mesh["n"][k]
    d = mesh["comb"][k]
    d = d - n * np.einsum("ij,ij->i", d, n)[:, None] + rng.normal(0, 0.09, (len(k), 3))
    ln = quill[k] * rng.uniform(0.88, 1.12, len(k))
    tone = rng.uniform(0.9, 1.08, (len(k), 1))
    return blades(p[k] - n * 0.004, d, n, ln, ln * wide * (1 - 0.56 * slim[k]), mesh["rgb"][k] * tone, tip[k] * tone, mesh["bi"][k], mesh["bw"][k], mesh["ao"][k], S, point=slim[k])


def join(*ms):
    at, out = 0, {k: [] for k in ms[0]}
    for m in ms:
        for k in out:
            out[k].append(m[k] + at if k == "f" else m[k])
        at += len(m["p"])
    return {k: np.concatenate(v) for k, v in out.items()}
