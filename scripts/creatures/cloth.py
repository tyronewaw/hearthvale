"""Clothes for the villagers: each garment is cut as a loose shell round the body, then dropped onto it by a cloth
simulation (Blender's, through `bpy`), so its folds are the ones real cloth makes over a belt and a pair of shoulders.
"""
from __future__ import annotations

import numpy as np
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

import human as H


def subdivided(v, f, times):
    for _ in range(times):
        e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), axis=1)
        u, inv = np.unique(e, axis=0, return_inverse=True)
        n, m = len(v), inv.reshape(3, -1).T + len(v)
        v = np.concatenate([v, (v[u[:, 0]] + v[u[:, 1]]) / 2])
        f = np.concatenate([np.stack([f[:, 0], m[:, 0], m[:, 2]], 1), np.stack([m[:, 0], f[:, 1], m[:, 1]], 1), np.stack([m[:, 2], m[:, 1], f[:, 2]], 1), m])
        assert m.max() < len(v) and n
    return v, f


def normals(v, f):
    n = np.zeros_like(v)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for i in range(3):
        np.add.at(n, f[:, i], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


class Around:
    """Signed distance to part of a body, from a cloud of points on its skin."""

    def __init__(self, v, f, times=2):
        self.v, self.f = subdivided(v, f, times)
        self.n = normals(self.v, self.f)
        used = np.unique(self.f)
        self.v, self.n = self.v[used], self.n[used]
        self.tree = cKDTree(self.v)

    def __call__(self, q):
        d, i = self.tree.query(q, workers=-1)
        return np.where(((q - self.v[i]) * self.n[i]).sum(1) < 0, -d, d)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def shell(fn, lo, hi, res):
    """The surface where fn(points) crosses zero."""
    ax = [np.arange(l, h + res, res) for l, h in zip(lo, hi)]
    G = np.stack(np.meshgrid(*ax, indexing="ij"), -1)
    D = fn(G.reshape(-1, 3)).reshape(G.shape[:3])
    v, f, _, _ = marching_cubes(D, 0.0, spacing=(res,) * 3)
    return v + lo, f[:, ::-1] if _outward(v + lo, f) else f


def _outward(v, f):
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    return (c * (v[f[:, 0]] - v.mean(0))).sum() < 0


def clip(v, f, g):
    """Cut a mesh along g = 0, keeping where g(points) is negative; the edge follows the cut exactly."""
    s = g(v)
    keep, out, new, made = s < 0, [], [], {}

    def cut(a, b):
        k = (min(a, b), max(a, b))
        if k not in made:
            t = s[a] / (s[a] - s[b])
            made[k] = len(v) + len(new)
            new.append(v[a] + (v[b] - v[a]) * t)
        return made[k]
    n = keep[f].sum(1)
    for t in f[(n > 0) & (n < 3)]:
        i = int(np.argmax(keep[t])) if keep[t].sum() == 1 else int(np.argmin(keep[t]))
        a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]
        if keep[t].sum() == 1:
            out.append((a, cut(a, b), cut(a, c)))
        else:
            p, q = cut(a, b), cut(a, c)
            out += [(p, b, c), (p, c, q)]
    f = np.concatenate([f[n == 3], np.array(out, int).reshape(-1, 3)])
    v = np.concatenate([v, np.array(new).reshape(-1, 3)])
    return tidy(v, f)


def tidy(v, f):
    """Largest piece only, with unused points gone."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    g = coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), shape=(len(v),) * 2)
    _, lab = connected_components(g, directed=False)
    big = np.bincount(lab[f[:, 0]]).argmax()
    f = f[lab[f[:, 0]] == big]
    u, inv = np.unique(f, return_inverse=True)
    return v[u], inv.reshape(-1, 3)


def edges(f):
    return np.unique(np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), axis=1), axis=0)


def rim(f):
    """Points on the open edges of a mesh."""
    e, n = np.unique(np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), axis=1), axis=0, return_counts=True)
    return np.unique(e[n == 1])


def even(v, f, rounds=12):
    """Slide points about until the triangles are about the same size (edges stay on their edge)."""
    from scipy.sparse import coo_matrix, diags
    e, r = edges(f), rim(f)
    fixed = np.zeros(len(v), bool)
    fixed[r] = True
    A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(len(v),) * 2).tocsr()
    er = e[fixed[e].all(1)]
    R = coo_matrix((np.ones(len(er) * 2), (np.r_[er[:, 0], er[:, 1]], np.r_[er[:, 1], er[:, 0]])), shape=(len(v),) * 2).tocsr()
    inv = lambda M: diags(1 / np.maximum(1, np.asarray(M.sum(1)).ravel()))
    A, R = inv(A) @ A, inv(R) @ R
    for _ in range(rounds):
        n = normals(v, f)
        d = A @ v - v
        d -= n * (d * n).sum(1, keepdims=True)
        d[fixed] = (R @ v - v)[fixed] * 0.5
        v = v + d * 0.6
    return v


def drape(garment, body, *, grow=0.0, cinch=None, frames=70, mass=0.3, stiff=12.0, bend=0.25, gap=0.004, scale=1.7, drag=1.0, hold=None, friction=30.0, wind=None, self_hit=False):
    """Drop cloth on a body and let it settle. `garment` and `body` are (points, triangles); `grow` how much more cloth there is
    than the shell it was cut from; `cinch` per point how far a belt draws it in (0..1); `hold` points pinned where they are."""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    turn = lambda p: np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1) * scale

    def make(name, v, f):
        me = bpy.data.meshes.new(name)
        me.from_pydata(turn(v).tolist(), [], f.tolist())
        o = bpy.data.objects.new(name, me)
        sc.collection.objects.link(o)
        return o
    b = make("body", *body)
    b.modifiers.new("hit", "COLLISION")
    b.collision.thickness_outer = gap * scale
    b.collision.thickness_inner = 0.03
    b.collision.cloth_friction = friction
    b.collision.damping = 0.6
    g = make("cloth", *garment)
    m = g.modifiers.new("cloth", "CLOTH")
    s, c = m.settings, m.collision_settings
    s.quality, s.mass, s.air_damping = 7, mass, drag
    s.tension_stiffness = s.compression_stiffness = stiff
    s.shear_stiffness, s.bending_stiffness = stiff * 0.35, bend
    s.tension_damping = s.compression_damping = s.shear_damping = 5
    s.bending_damping = 0.5
    c.collision_quality, c.distance_min = 4, gap * scale
    c.use_self_collision = self_hit
    if self_hit:
        c.self_distance_min = gap * scale * 0.8
    if cinch is not None:
        vg = g.vertex_groups.new(name="belt")
        for i in np.nonzero(cinch > 0.01)[0]:
            vg.add([int(i)], float(cinch[i]), "REPLACE")
        s.vertex_group_shrink = "belt"
        s.shrink_min, s.shrink_max = -grow, 0.9
    else:
        s.shrink_min = -grow
    if hold is not None:
        vg = g.vertex_groups.new(name="pin")
        vg.add([int(i) for i in hold], 1.0, "REPLACE")
        s.vertex_group_mass = "pin"
    m.point_cache.frame_end = frames
    sc.frame_end = frames
    for k in range(1, frames + 1):
        sc.frame_set(k)
    dg = bpy.context.evaluated_depsgraph_get()
    me = g.evaluated_get(dg).to_mesh()
    q = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", q)
    q = q.reshape(-1, 3) / scale
    return np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1)
