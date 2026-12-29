"""From finely detailed pieces to what the game draws: fewer triangles, with the lost detail kept in painted textures.

A piece is a dict: `v` points, `f` triangles, `n` normals and `a`, named values per point (each an (n, k) array) that are
carried along whenever the mesh is simplified. Uses Blender (`bpy`) for simplifying and shadows, xatlas for unwrapping.
"""
from __future__ import annotations

import numpy as np
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree

import cloth as C


def _object(name, v, f):
    import bpy
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.asarray(v).tolist(), [], np.asarray(f).tolist())
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def _stack(a):
    keys = list(a)
    wide = [a[k].shape[1] for k in keys]
    return keys, wide, np.concatenate([a[k] for k in keys], 1) if keys else None


def simplify(m, tris, keep=None):
    """A lighter copy of a piece with about `tris` triangles. `keep` (0..1 per point): where to spend them."""
    import bpy
    if tris >= len(m["f"]):
        return m
    bpy.ops.wm.read_factory_settings(use_empty=True)
    o = _object("m", m["v"], m["f"])
    me = o.data
    keys, wide, A = _stack({**m["a"], "_n": m["n"]})
    A = np.concatenate([A, np.zeros((len(A), -A.shape[1] % 3))], 1).astype(np.float32)
    for i in range(0, A.shape[1], 3):
        me.attributes.new(f"a{i}", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", A[:, i : i + 3].ravel())
    d = o.modifiers.new("d", "DECIMATE")
    if keep is not None:
        g = o.vertex_groups.new(name="keep")
        q = np.round(np.clip(keep, 0, 1) * 20) / 20
        for x in np.unique(q):
            if x > 0:
                g.add(np.nonzero(q == x)[0].tolist(), float(x), "REPLACE")
        d.vertex_group, d.invert_vertex_group, d.vertex_group_factor = "keep", True, 1.0
    ratio = tris / len(m["f"])
    for _ in range(5 if keep is not None else 1):
        d.ratio = min(1, ratio)
        e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        e.calc_loop_triangles()
        got = len(e.loop_triangles)
        if abs(got - tris) < 0.04 * tris:
            break
        ratio *= (tris / got) ** 1.2
    n = len(e.vertices)
    v = np.empty(n * 3, np.float32)
    e.vertices.foreach_get("co", v)
    f = np.empty(got * 3, np.int32)
    e.loop_triangles.foreach_get("vertices", f)
    B = np.empty((n, A.shape[1]), np.float32)
    x = np.empty(n * 3, np.float32)
    for i in range(0, A.shape[1], 3):
        e.attributes[f"a{i}"].data.foreach_get("vector", x)
        B[:, i : i + 3] = x.reshape(-1, 3)
    out, at = {}, 0
    for k, w in zip(keys, wide):
        out[k] = B[:, at : at + w].astype(float)
        at += w
    v, f = v.reshape(-1, 3).astype(float), f.reshape(-1, 3)
    nn = out.pop("_n")
    nn = nn / np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
    return {**m, "v": v, "f": tidied(v, f, nn), "n": nn, "a": out}


def tidied(v, f, n, thin=0.12, passes=4):
    """The same surface with its needles turned: a triangle far longer than it is wide swaps its long edge for the other way across, so it
    can't open into a dark slit when the limb it lies on bends. Points stay where they are."""
    f = np.array(f)

    def look(t):
        p = v[t]
        e = p[(1, 2, 0),] - p
        x = np.cross(e[0], e[1])
        a, l = np.linalg.norm(x), np.sqrt((e * e).sum(1))
        return a / max(l.max() ** 2, 1e-18), x @ n[t].sum(0) / max(a, 1e-18), int(l.argmax())

    for _ in range(passes):
        side = {}
        for i, t in enumerate(f):
            for a in range(3):
                side[int(t[a]), int(t[(a + 1) % 3])] = i
        e = v[f[:, (1, 2, 0)]] - v[f]
        lean = np.linalg.norm(np.cross(e[:, 0], e[:, 1]), axis=1) / np.maximum((e * e).sum(2).max(1), 1e-18)
        done, turned = set(), 0
        for i in np.argsort(lean):
            if lean[i] > thin:
                break
            q, _, k = look(f[i])
            a, b, c = int(f[i][k]), int(f[i][(k + 1) % 3]), int(f[i][(k + 2) % 3])
            j = side.get((b, a))
            if j is None or i in done or j in done or (c, x := next(int(y) for y in f[j] if y not in (a, b))) in side or (x, c) in side:
                continue
            one, two = np.array([a, x, c]), np.array([x, b, c])
            (q1, up1, _), (q2, up2, _), (q3, up3, _) = look(one), look(two), look(f[j])
            if min(q1, q2) > min(q, q3) * 1.2 and min(up1, up2) > max(0, min(up3, 0.5)):
                f[i], f[j] = one, two
                done |= {i, j}
                turned += 1
        if not turned:
            break
    return f


def shadow(pieces, reach=0.12, samples=48):
    """How much sky each point of the first piece sees with all the pieces there (0..1)."""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.samples = samples
    w = bpy.data.worlds.new("w")
    s.world = w
    w.light_settings.distance = reach
    objs = [_object(f"p{i}", p["v"], p["f"]) for i, p in enumerate(pieces)]
    me = objs[0].data
    c = me.color_attributes.new("ao", "FLOAT_COLOR", "POINT")
    me.color_attributes.active_color = c
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    m = bpy.data.materials.new("m")
    me.materials.append(m)
    for o in objs:
        o.select_set(o is objs[0])
    bpy.context.view_layer.objects.active = objs[0]
    s.render.bake.target = "VERTEX_COLORS"
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    a = np.empty(len(me.vertices) * 4, np.float32)
    me.color_attributes["ao"].data.foreach_get("color", a)
    return a.reshape(-1, 4)[:, 0].astype(float)


def join(pieces):
    """Several pieces as one mesh; `who` tells which piece each point came from."""
    at = np.cumsum([0] + [len(p["v"]) for p in pieces])
    keys = list(pieces[0]["a"])
    return dict(v=np.concatenate([p["v"] for p in pieces]), n=np.concatenate([p["n"] for p in pieces]), f=np.concatenate([p["f"] + o for p, o in zip(pieces, at)]),
                who=np.concatenate([np.full(len(p["v"]), i) for i, p in enumerate(pieces)]), a={k: np.concatenate([p["a"][k] for p in pieces]) for k in keys})


def unwrap(m, density, size, pad=3):
    """Lay the triangles out flat. `density` per point: how much more room than its size it deserves. Points on seams are doubled."""
    import xatlas
    v = m["v"]
    # each triangle grows by its density, so xatlas gives it more texels
    A = xatlas.Atlas()
    parts = np.unique(m["who"])
    back = []
    fw = m["who"][m["f"][:, 0]]
    for w in parts:
        f = m["f"][fw == w]
        u, inv = np.unique(f, return_inverse=True)
        d = np.median(density[u])
        A.add_mesh((v[u] * d).astype(np.float32), inv.reshape(-1, 3).astype(np.uint32), m["n"][u].astype(np.float32))
        back.append(u)
    co = xatlas.ChartOptions()
    co.max_iterations = 3
    co.normal_deviation_weight = 1.4
    co.max_cost = 4.0
    po = xatlas.PackOptions()
    po.resolution, po.padding, po.bilinear, po.rotate_charts = size, pad, True, True
    lo, hi = 0.2, 6.0
    # find the largest scale that still fits one square
    import itertools
    best = None
    for _ in itertools.repeat(None, 1):
        A.generate(co, po)
        best = A
    src, uv, tri, at = [], [], [], 0
    W, Hh = best.width, best.height
    for i, u in enumerate(back):
        vm, idx, t = best[i]
        src.append(u[vm])
        uv.append(t * [W, Hh] / max(W, Hh))
        tri.append(idx.astype(np.int64) + at)
        at += len(vm)
    src = np.concatenate(src)
    out = {**m, "v": v[src], "n": m["n"][src], "who": m["who"][src], "f": np.concatenate(tri), "a": {k: a[src] for k, a in m["a"].items()}, "uv": np.concatenate(uv)}
    return out


def thinned(m, tris, care):
    """A lighter copy of an unwrapped mesh that can still wear its pictures: seams stay seams. `care` per point: how much its shape matters."""
    import ctypes as c
    import meshoptimizer as M
    from meshoptimizer._loader import lib
    p, z, h = c.c_void_p, c.c_size_t, c.c_float
    lib.meshopt_simplifyWithAttributes.argtypes = [p, p, z, p, z, z, p, z, p, z, p, z, h, c.c_uint, p]  # the package leaves these out
    lib.meshopt_simplifyWithAttributes.restype = z
    care = np.asarray(care, float)[:, None]
    A = np.concatenate([m["n"] * care * 0.25, m["uv"] * 0.5], 1).astype(np.float32)
    out = np.empty(m["f"].size, np.uint32)
    n = M.simplify_with_attributes(out, m["f"].astype(np.uint32).ravel(), m["v"].astype(np.float32), A, np.ones(5, np.float32), target_index_count=tris * 3, target_error=0.2, options=M.SIMPLIFY_PRUNE)
    f = tidied(m["v"], out[:n].reshape(-1, 3).astype(np.int64), m["n"])
    u, inv = np.unique(f, return_inverse=True)
    return {**{k: (x[u] if isinstance(x, np.ndarray) and len(x) == len(m["v"]) else x) for k, x in m.items()}, "f": inv.reshape(-1, 3), "a": {k: x[u] for k, x in m["a"].items()}}


def raster(uv, f, size):
    """Which triangle covers each texel, and where in it: (triangle or -1, barycentric weights)."""
    who = np.full((size, size), -1, np.int32)
    bar = np.zeros((size, size, 3), np.float32)
    P = uv[f] * size - 0.5
    lo = np.clip(np.floor(P.min(1)).astype(int), 0, size - 1)
    hi = np.clip(np.ceil(P.max(1)).astype(int), 0, size - 1)
    a, b, c = P[:, 0], P[:, 1], P[:, 2]
    area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    for i in np.nonzero(np.abs(area) > 1e-9)[0]:
        x0, y0 = lo[i]
        x1, y1 = hi[i]
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        w1 = ((X - a[i, 0]) * (c[i, 1] - a[i, 1]) - (Y - a[i, 1]) * (c[i, 0] - a[i, 0])) / area[i]
        w2 = ((b[i, 0] - a[i, 0]) * (Y - a[i, 1]) - (b[i, 1] - a[i, 1]) * (X - a[i, 0])) / area[i]
        w0 = 1 - w1 - w2
        ok = (w0 > -1e-3) & (w1 > -1e-3) & (w2 > -1e-3)
        if ok.any():
            who[Y[ok], X[ok]] = i
            bar[Y[ok], X[ok]] = np.stack([w0[ok], w1[ok], w2[ok]], 1)
    return who, bar


def frames(m, tri, n):
    """For each texel the two directions its texture coordinates grow in, across its (smooth) normal, as the game's shader works them out."""
    p, t = m["v"][m["f"][tri]], m["uv"][m["f"][tri]]
    e1, e2 = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]
    d1, d2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
    # gradients of u and v over the triangle
    fn = np.cross(e1, e2)
    A2 = np.maximum((fn * fn).sum(1, keepdims=True), 1e-20)
    g1, g2 = np.cross(e2, fn) / A2, np.cross(fn, e1) / A2
    T = g1 * d1[:, :1] + g2 * d2[:, :1]
    B = g1 * d1[:, 1:] + g2 * d2[:, 1:]
    k = np.maximum(np.maximum((T * T).sum(1), (B * B).sum(1)), 1e-20) ** -0.5
    return T * k[:, None], B * k[:, None]


class Texels:
    """Everything known about each covered texel: position, normal, named values, taken from the finely detailed pieces."""

    def __init__(self, low, pieces, size):
        self.size, self.low = size, low
        who, bar = raster(low["uv"], low["f"], size)
        self.mask = who >= 0
        self.tri, b = who[self.mask], bar[self.mask]
        c = low["f"][self.tri]
        mix = lambda x: (x[c] * b[..., None]).sum(1)
        self.p, n = mix(low["v"]), mix(low["n"])
        self.n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        self.piece = low["who"][c[:, 0]]
        self.hn = self.n.copy()
        self.hp = self.p.copy()
        self.a = {k: mix(v) for k, v in low["a"].items()}
        for i, pc in enumerate(pieces):
            s = self.piece == i
            if not s.any():
                continue
            v, f = C.subdivided(pc["v"], pc["f"], pc.get("fine", 0))
            k = 6
            at = {q: _lift(pc, x, pc.get("fine", 0)) for q, x in pc["a"].items()}
            nn = C.normals(v, f)
            d, j = cKDTree(v).query(self.p[s], k=k, workers=-1)
            face = np.maximum(0.02, (nn[j] * self.n[s][:, None]).sum(-1)) ** 2
            w = face / np.maximum(d, 1e-5) ** 2
            w /= w.sum(1, keepdims=True)
            q = (nn[j] * w[..., None]).sum(1)
            self.hn[s] = q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9)
            self.hp[s] = (v[j] * w[..., None]).sum(1)
            for name, x in at.items():
                if name in self.a and name not in ("w",):
                    self.a[name][s] = (x[j] * w[..., None]).sum(1)

    def image(self, x, fill=0.0):
        """Per-texel values as a picture, spread a little past the edges of the charts."""
        x = np.asarray(x, float)
        x = x[:, None] if x.ndim == 1 else x
        img = np.full((self.size, self.size, x.shape[1]), fill, float)
        img[self.mask] = x
        if not hasattr(self, "near"):
            self.near = distance_transform_edt(~self.mask, return_distances=False, return_indices=True)
        return img[self.near[0], self.near[1]]

    def normal(self, height=None, scale=1.0):
        """The detail's normals as a picture (x and y, 0..1), with a height map of finer relief laid over (in world units)."""
        T, B = frames(self.low, self.tri, self.n)
        n = self.hn
        if height is not None:
            h = self.image(height)[..., 0]
            # world size of a texel, from the texture's own scale
            p, t = self.low["v"][self.low["f"][self.tri]], self.low["uv"][self.low["f"][self.tri]]
            a3 = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
            e1, e2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
            a2 = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) * self.size**2
            texel = np.sqrt(a3 / np.maximum(a2, 1e-9))
            hx = (np.roll(h, -1, 1) - np.roll(h, 1, 1))[self.mask] / (2 * texel)
            hy = (np.roll(h, -1, 0) - np.roll(h, 1, 0))[self.mask] / (2 * texel)
            lim = 1.2
            n = n - scale * (np.clip(hx, -lim, lim)[:, None] * T + np.clip(hy, -lim, lim)[:, None] * B)
            n = n / np.linalg.norm(n, axis=1, keepdims=True)
        # solve n = x T + y B + z N
        M = np.stack([T, B, self.n], 2)
        det = np.linalg.det(M)
        ok = np.abs(det) > 1e-3
        out = np.tile([0.0, 0.0, 1.0], (len(n), 1))
        out[ok] = np.linalg.solve(M[ok], n[ok][..., None])[..., 0]
        out[:, 2] = np.maximum(out[:, 2], 0.15)
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        return self.image(out * 0.5 + 0.5, 0.5)


def _lift(pc, x, times):
    """Values per point, carried through the same subdivision as the mesh."""
    f = pc["f"]
    for _ in range(times):
        x, f = C.subdivided(x, f, 1)
    return x
