"""The villagers' hair, brows and beards: locks that grow from the scalp, lie along the head, and hang under their own
weight. Up close each lock is a ribbon that the game cuts into strands (`cards`); from afar the whole head of hair is one
smooth shape (`hull`), made round the thick, closed locks that also cast the shadows.
"""
from __future__ import annotations

import functools

import numpy as np

import cloth as C
import human as H
import people as P


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


class Scalp:
    """A head to grow hair on. Heights and widths are in head units: (0,0,0) the middle of the skull, 1 half its height."""

    def __init__(self, kind):
        self.p = p = P.person(kind)
        W, f = P.shares(), H.faces("body")
        part = W[:, P.BONES.index("head")] + W[:, P.BONES.index("neck")] + W[:, P.BONES.index("chest")] + W[:, P.BONES.index("clavL")] + W[:, P.BONES.index("clavR")] > 0.4
        self.skin = C.Around(p.v, f[part[f].all(1)], 1)
        head = H.groups()["body"]
        head = head[W[head, P.BONES.index("head")] > 0.9]
        v = p.v[head]
        self.s = np.ptp(v[:, 1]) / 2
        # the middle of the braincase, between the ears
        top = v[v[:, 1] > p.skull[1] + 0.3 * self.s]
        self.o = np.array([0, p.skull[1], (top[:, 2].max() + top[:, 2].min()) / 2])
        self.rand = np.random.default_rng(7)
        self.scalp = np.isin(f, head).all(1)

    def out(self, q):
        """Distance from the skin and the way out of it."""
        _, i = self.skin.tree.query(q, k=6, workers=-1)
        n = unit(self.skin.n[i].mean(-2))
        return ((q[..., None, :] - self.skin.v[i]) * n[..., None, :]).sum(-1).mean(-1), n

    def local(self, q):
        return (q - self.o) / self.s

    def at(self, a, y):
        """The point on the skin at a turn round the head (0 ahead, ± to the sides, π behind) and a height."""
        a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
        d = np.stack([np.sin(a), np.zeros_like(a), np.cos(a)], -1)
        q = self.o + np.stack([np.zeros_like(y), y, np.zeros_like(y)], -1) * self.s
        r = np.full(a.shape, 1.3 * self.s)
        for _ in range(24):
            D, _n = self.out(q + d * r[..., None])
            r = r - np.clip(D, -0.02, 0.05) * 0.8
        return q + d * r[..., None]

    def seeds(self, n, inside, gap=None):
        """About n points spread evenly over the part of the skin where inside(turn, height) holds."""
        v = self.skin.v
        q = self.local(v)
        ok = (inside(np.arctan2(q[:, 0], q[:, 2]), q[:, 1]) > 0) & (q[:, 1] > -1.4) & (np.linalg.norm(q, axis=1) < 1.6)
        v = v[ok]
        pick, d = [int(self.rand.integers(len(v)))], np.full(len(v), 1e9)
        for _ in range(n - 1):
            d = np.minimum(d, ((v - v[pick[-1]]) ** 2).sum(1))
            pick.append(int(d.argmax()))
        return v[pick]


def edge(S, n, line, wide=1.25, up=0.035):
    """Roots all along the hairline, so it never shows a gap."""
    a = np.linspace(-wide, wide, n) + S.rand.normal(size=n) * 0.01
    return S.at(a, np.interp(np.abs(a), line[:, 0], line[:, 1]) + up)


def parting(S, x, n, back=-0.4):
    """Roots along both sides of a parting, from the brow to `back`."""
    q = S.local(S.skin.v)
    v, q = (y[(np.abs(q[:, 0] - x) < 0.09) & (q[:, 2] > back) & (hairline(np.arctan2(q[:, 0], q[:, 2]), q[:, 1]) > 0.02) & (q[:, 1] > 0.4)] for y in (S.skin.v, q))
    turn = np.arctan2(q[:, 2], q[:, 1])
    out = []
    for m in (1, -1):
        for a in np.linspace(turn.min(), turn.max(), n):
            out.append(v[np.argmin((turn - a) ** 2 * 4 + (q[:, 0] - x - m * 0.045) ** 2)])
    return np.array(out)


HAIRLINE = np.array([[0, 0.56], [0.45, 0.56], [0.75, 0.42], [1.0, 0.18], [1.2, -0.02], [1.42, 0.02], [1.75, 0.02], [2.0, -0.3], [2.5, -0.5], [3.15, -0.55]])


# the same, cut round the ears
EARS = np.array([[0, 0.6], [0.4, 0.62], [0.7, 0.5], [0.95, 0.3], [1.15, 0.16], [1.3, 0.2], [1.5, 0.3], [1.85, 0.2], [2.1, -0.2], [2.5, -0.45], [3.15, -0.5]])


def hairline(a, y, lift=0.0, line=HAIRLINE):
    """How far above the hairline a point is (negative on the face)."""
    return y - np.interp(np.abs(a), line[:, 0], line[:, 1]) - lift


class Locks:
    """A head of hair being grown: closed ribbons, all in one mesh."""

    def __init__(self, scalp):
        self.S, self.v, self.f, self.uv, self.tone, self.n, self.lines, self.bright = scalp, [], [], [], [], 0, [], 1.0

    def grow(self, roots, flow, length, width, *, gravity=0.35, off=0.01, rise=0.0, curl=0.0, steps=16, thick=0.36, keep=0.72, tip=0.0, flat=0.0, back=0.0, around=10, cling=0.0, clear=True):
        """One lock from each root. `flow(points, turn, height)` the way it is combed; `length`, `width` per lock or one for
        all; `off` how high above the skin it lies; `rise` how much it lifts off at the root; `curl` turns the ends."""
        S, k = self.S, len(roots)
        length, width, off = (np.broadcast_to(np.asarray(x, float), (k,)) * S.s for x in (length, width, off))
        step = length / steps
        p = roots.copy()
        # start a little way back, so the lock's broad middle lies where it was asked for
        for _ in range(6 if back else 0):
            q = S.local(p)
            w = flow(p, np.arctan2(q[:, 0], q[:, 2]), q[:, 1])
            D, n = S.out(p)
            p = p - unit(w - n * (w * n).sum(1, keepdims=True)) * (length * back / 6)[:, None]
            D, n = S.out(p)
            p = p - n * D[:, None]
        D, n = S.out(p)
        p = p + n * (off * 0.3)[:, None]
        q = S.local(p)
        d = unit(flow(p, np.arctan2(q[:, 0], q[:, 2]), q[:, 1]) + n * rise)
        turn = S.rand.normal(size=k)
        path, ups = [p], [n]
        for i in range(steps):
            q = S.local(p)
            t = i / steps
            want = flow(p, np.arctan2(q[:, 0], q[:, 2]), q[:, 1])
            D, n = S.out(p)
            want = want - n * (want * n).sum(1, keepdims=True)
            free = np.clip(D / (0.12 * S.s) - 0.5, 0, 1)[:, None] if flat == 0 and not cling else 0
            d = unit(d * keep + unit(want) * (1 - keep) * (1 - free) + np.array([0, -1.0, 0]) * gravity * (0.25 + t))
            if curl:
                side = np.cross(d, n)
                d = unit(d + side * (curl * t * turn)[:, None] * 0.3 + n * curl * t * t * 0.35)
            p = p + d * step[:, None]
            D, n = S.out(p)
            lie = off * (0.55 + 0.75 * np.sin(np.pi * min(1, t * 1.25)) * (1 if rise == 0 else 1.3)) + 0.002
            p = p + n * np.maximum(lie - D, np.minimum(0, lie - D) * cling)[:, None]
            path.append(p)
            ups.append(n)
        path, ups = np.stack(path, 1), np.stack(ups, 1)
        if clear:  # nothing hangs in front of the eyes: such a lock ends at the brow
            q = S.local(path)
            into = (np.abs(q[..., 0]) < 0.62) & (q[..., 2] > 0.45) & (q[..., 1] < 0.27)
            for i in np.nonzero(into.any(1))[0]:
                end = max(4.0, float(into[i].argmax()) + S.rand.uniform(-1.0, 0.6))
                at = np.linspace(0, end, steps + 1)
                a = np.minimum(at.astype(int), steps - 1)
                g = (at - a)[:, None]
                path[i], ups[i] = path[i][a] * (1 - g) + path[i][a + 1] * g, ups[i][a] * (1 - g) + ups[i][a + 1] * g
        return self.ribbon(path, ups, width, thick, tip, around)

    def ribbon(self, path, ups, width, thick=0.36, tip=0.0, around=10, root=0.55, tone=None):
        """Closed, lens-shaped ribbons along `path` (locks, steps, 3), their flat side to `ups`."""
        k, m, _ = path.shape
        width = np.broadcast_to(np.asarray(width, float), (k,))
        for _ in range(2):
            path[:, 1:-1] = path[:, 1:-1] * 0.5 + (path[:, :-2] + path[:, 2:]) * 0.25
        d = unit(np.gradient(path, axis=1))
        u = unit(ups - d * (ups * d).sum(-1, keepdims=True))
        for _ in range(3):
            u[:, 1:-1] = unit(u[:, 1:-1] + u[:, :-2] + u[:, 2:])
        s = np.cross(d, u)
        t = np.linspace(0, 1, m)
        tones = self.S.rand.uniform(0.93, 1.05, k) if tone is None else np.full(k, tone)
        tones = tones * self.bright
        self.lines += [(path[i], s[i], u[i], float(width[i]), float(tones[i])) for i in range(k)]
        w = np.interp(t, [0, 0.12, 0.4, 0.75, 0.93, 1], [root, 0.85, 1.0, 0.74, 0.3 + tip * 0.4, 0.02 + tip * 0.5])
        a = np.linspace(0, 2 * np.pi, around, endpoint=False)
        ca, sa = np.cos(a), np.sin(a)
        # arched across: the middle stands up, the edges turn down to the head
        X = ca[None, None, :] * (width[:, None] * w[None])[..., None]
        Y = (np.where(sa > 0, sa, sa * 0.35) * thick - 0.28 * thick * ca**2)[None, None, :] * (width[:, None] * w[None])[..., None]
        ring = path[:, :, None] + s[:, :, None] * X[..., None] + u[:, :, None] * Y[..., None]
        base = self.n
        self.v.append(ring.reshape(-1, 3))
        i, j, l = np.meshgrid(np.arange(k), np.arange(m - 1), np.arange(around), indexing="ij")
        id_ = lambda j, l: base + (i * m + j) * around + l % around
        A, B, Cc, Dd = id_(j, l), id_(j, l + 1), id_(j + 1, l + 1), id_(j + 1, l)
        self.f.append(np.concatenate([np.stack([A, Dd, Cc], -1).reshape(-1, 3), np.stack([A, Cc, B], -1).reshape(-1, 3)]))
        for j0, flip in ((0, 0), (m - 1, 1)):
            c = base + (np.arange(k) * m + j0) * around
            fan = [np.stack([c, c + b, c + b + 1][:: -1 if flip else 1], 1) for b in range(1, around - 1)]
            self.f.append(np.concatenate(fan)[:, ::-1])
        self.uv.append(np.stack(np.broadcast_arrays(t[None, :, None], (ca * np.where(sa >= -1e-9, 1, 1))[None, None, :], np.arange(k)[:, None, None] + self.S.rand.random()), -1).reshape(-1, 3))
        self.tone.append(np.broadcast_to(tones[:, None, None], (k, m, around)).reshape(-1))
        self.n += k * m * around
        return self

    def done(self):
        v, f = np.concatenate(self.v), np.concatenate(self.f)
        return dict(v=v, f=f, uv=np.concatenate(self.uv), tone=np.concatenate(self.tone), lines=self.lines, scalp=self.S)


def cards(h, rows=5, part=1.0, fat=1.25, arch=0.3, round_=0.55, seed=5):
    """The locks as ribbons three points wide: `rows` lengths each, only a `part` of them, `fat` times as broad. `uv` is across
    and along (0..1), `own` a number for each lock, `n` a normal between the lock's own and the whole head's."""
    S, V, F, N, U, O, T, at = h["scalp"], [], [], [], [], [], [], 0
    rand = np.random.default_rng(seed)
    lines = h["lines"]
    pick = sorted(rand.permutation(len(lines))[: max(1, round(len(lines) * part))])
    x = np.array([-1.0, 0.0, 1.0])
    for i in pick:
        path, side, up, width, tone = lines[i]
        m, t = len(path), np.linspace(0, 1, rows + 1)
        at_ = t * (m - 1)
        a = np.minimum(at_.astype(int), m - 2)
        g = (at_ - a)[:, None]
        p, s, u = (y[a] * (1 - g) + y[a + 1] * g for y in (path, side, up))
        w = width * fat * np.interp(t, [0, 0.15, 0.6, 1], [0.75, 1.0, 1.0, 0.62])
        v = p[:, None] + s[:, None] * (x[None] * w[:, None])[..., None] - u[:, None] * ((x[None] ** 2 * arch * w[:, None]) - 0.12 * w[:, None])[..., None]
        head = unit(p - (S.o + np.array([0, -0.1, 0]) * S.s))
        n = unit(unit(u + 0) * (1 - round_) + head * round_)[:, None] + s[:, None] * (x[None] * 0.45)[..., None]
        V.append(v.reshape(-1, 3))
        N.append(unit(n).reshape(-1, 3))
        U.append(np.stack(np.broadcast_arrays((x[None] + 1) / 2, t[:, None]), -1).reshape(-1, 2))
        O.append(np.full(3 * (rows + 1), rand.integers(1, 255) / 255))
        T.append(np.full(3 * (rows + 1), tone))
        r, c = np.meshgrid(np.arange(rows), np.arange(2), indexing="ij")
        q = at + (r * 3 + c).ravel()
        F += [np.stack([q, q + 3, q + 4], 1), np.stack([q, q + 4, q + 1], 1)]
        at += 3 * (rows + 1)
    v, f, n = np.concatenate(V), np.concatenate(F), np.concatenate(N)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    turn = (c * n[f[:, 0]]).sum(1) < 0
    f[turn] = f[turn][:, ::-1]
    return dict(v=v, f=f, n=n, uv=np.concatenate(U), own=np.concatenate(O), tone=np.concatenate(T))


def hull(parts, res=0.011, r=0.007):
    """One smooth shape round everything in `parts` (closed locks and the cap under them), open towards the head."""
    from scipy.spatial import cKDTree
    S = next(h["scalp"] for h in parts if "scalp" in h)
    k = S.s / 0.1
    pts = np.concatenate([h["v"] for h in parts])
    tree = cKDTree(pts)
    f = lambda q: np.minimum(tree.query(q, workers=-1)[0] - r * k, np.where(np.linalg.norm(q - S.o, axis=1) < 1.7 * S.s, S.out(q)[0], 1))
    v, t = C.shell(f, pts.min(0) - 0.03 * k, pts.max(0) + 0.03 * k, res * k)
    near = tree.query(v, workers=-1)[0] < r * k * 1.25
    t = t[near[t].all(1)]
    return C.tidy(v, t)


def away(S, crown, down=0.0):
    """Combed away from a point on the head."""
    c = S.at(*crown) if len(crown) == 2 else np.asarray(crown)

    def flow(p, a, y):
        return unit(p - c) + np.array([0, -down, 0])
    return flow


def under(S, inside, lift=0.05):
    """A close cap of hair under the locks, so no skin shows between them. `inside(turn, height)` positive where hair grows."""
    v, f = C.subdivided(S.p.v, H.faces("body")[S.scalp], 1)
    n = C.normals(v, f)
    q = S.local(v)
    v, f = C.clip(v + n * (lift * S.s), f, lambda x: -inside(np.arctan2(S.local(x)[:, 0], S.local(x)[:, 2]), S.local(x)[:, 1]))
    return dict(v=v, f=f, uv=np.zeros((len(v), 3)), tone=np.full(len(v), 0.62))


# ---------------------------------------------------------------- styles

def crop(kind, n=120, length=0.8, width=0.17, lift=0.0, line=HAIRLINE, wild=0.22):
    """A thick, tousled crop, swept forward off the crown."""
    S = Scalp(kind)
    L = Locks(S)
    inside = lambda a, y: hairline(a, y, lift, line)
    r = np.concatenate([S.seeds(n - 20, inside), edge(S, 20, line, up=lift + 0.06)])
    q = S.local(r)
    flow = away(S, (np.pi * 0.95, 0.78), 0.2)
    jitter = S.rand.normal(size=(n, 3)) * wild
    ln = length * S.rand.uniform(0.8, 1.15, n) * np.interp(q[:, 1], [-0.5, 0.1, 0.8], [0.6, 0.85, 1.05])
    order = np.argsort(q[:, 1] + S.rand.normal(size=n) * 0.08)
    L.grow(r[order], lambda p, a, y: flow(p, a, y) + jitter[order], ln[order], width * S.rand.uniform(0.8, 1.25, n), off=np.linspace(0.07, 0.17, n), rise=0.1, gravity=0.1, curl=0.45, thick=0.3, back=0.3)
    return [under(S, inside), L.done()]


def swept(kind, n=150, length=1.0, width=0.17, line=EARS):
    """Thick wavy hair combed up and back off the brow, over the ears and down to the nape, the ends turning out."""
    S = Scalp(kind)
    L = Locks(S)
    inside = lambda a, y: hairline(a, y, 0.0, line)
    r = np.concatenate([S.seeds(n - 26, inside), edge(S, 26, line, up=0.03)])
    q = S.local(r)

    def flow(p, a, y):
        x = S.local(p)
        top = np.clip((x[:, 1] - 0.25) * 1.6, 0, 1)
        out = np.stack([0.55 * np.sign(x[:, 0]) * np.abs(x[:, 0]) ** 0.7, 0.9 * np.clip(x[:, 2] + 0.05, 0, 1) * top - 1.2 * (1 - top), -1.15 * top - 1.1 * (1 - top)], 1)
        return out
    wave = S.rand.normal(size=(n, 3)) * 0.09
    ln = length * S.rand.uniform(0.85, 1.15, n) * np.interp(q[:, 1], [-0.5, 0.1, 0.8], [0.34, 0.5, 1.0])
    order = np.argsort(-q[:, 2] * 0.5 + q[:, 1] + S.rand.normal(size=n) * 0.06)
    front = smoothstep(q[:, 2], 0.2, 0.75) * smoothstep(q[:, 1], 0.2, 0.5)
    L.grow(r[order], lambda p, a, y: flow(p, a, y) + wave[order], ln[order], width * S.rand.uniform(0.8, 1.2, n), off=(np.linspace(0.03, 0.075, n) + 0.11 * front[order]) * np.interp(q[order, 1], [0, 0.6], [0.45, 1.1]) * np.interp(q[order, 2], [-0.6, 0.2], [0.6, 1]) * np.interp(np.abs(q[order, 0]), [0.35, 0.8], [1, 0.55]), rise=0.18, gravity=0.08, curl=0.45, steps=18, thick=0.36, back=0.04, cling=0.9)
    return [under(S, inside), L.done()]


def smoothstep(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def flowing(kind, n=92, length=2.1, width=0.17, part=0.1):
    """Long hair from a parting, back over the ears and down between the shoulders."""
    S = Scalp(kind)
    L = Locks(S)
    r = np.concatenate([S.seeds(n - 22, lambda a, y: hairline(a, y, 0.02)), edge(S, 22, HAIRLINE), parting(S, part, 10)])
    n = len(r)
    q = S.local(r)

    def flow(p, a, y):
        x = S.local(p)
        side = np.tanh((x[:, 0] - part * np.clip(x[:, 2] + 0.5, 0, 1)) * 9)
        over, front = np.clip(x[:, 1] - 0.15, 0, 1), np.clip(x[:, 2] + 0.35, 0, 1)
        return np.stack([side * (0.25 + 1.3 * over), -0.45 - 0.9 * (1 - over), -0.35 - 1.5 * front], 1)
    ln = np.interp(q[:, 1], [-0.5, 0.2, 0.9], [length * 0.6, length * 0.8, length * 1.05]) * S.rand.uniform(0.92, 1.08, n)
    order = np.argsort(q[:, 1] + S.rand.normal(size=n) * 0.05)
    L.grow(r[order], flow, ln[order], width * S.rand.uniform(0.85, 1.2, n), off=np.linspace(0.06, 0.15, n), rise=0.05, gravity=0.3, curl=0.2, steps=24, keep=0.55, thick=0.28, back=0.06)
    return [under(S, lambda a, y: hairline(a, y)), L.done()]


def gathered(S, L, knot, inside, n, width, sleek=False):
    """Hair combed back over the head to a knot, close to the skull. `sleek`: the front lies over what is behind it, so no
    roots show but those along the brow."""
    rim = edge(S, 30 if sleek else 22, HAIRLINE, up=0.02 if sleek else 0.035)
    q = S.local(rim)
    rim = rim[inside(np.arctan2(q[:, 0], q[:, 2]), q[:, 1]) > 0]
    r = np.concatenate([S.seeds(n - len(rim), inside), rim])
    n = len(r)
    k = np.asarray(knot, float)

    def flow(p, a, y):
        d = k - S.local(p)
        return d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 0.05)
    far = np.linalg.norm(k - S.local(r), axis=1)
    order = np.argsort(far if sleek else -far)
    L.grow(r[order], flow, (far * np.interp(far, [0.3, 1.8], [1.0, 1.22]))[order], width * S.rand.uniform(0.85, 1.2, n), off=np.linspace(0.05, 0.1, n), gravity=0.0, steps=18, keep=0.35, thick=0.3, back=0.0 if sleek else 0.05, tip=0.5, cling=0.9)


def coil(S, L, c, r, turns=2.3, width=0.12, lift=0.6, axis=(0, 0.35, -1), n=1, dome=False):
    """A coiled knot of hair: a thick strand wound round on itself."""
    c, z = S.o + np.asarray(c, float) * S.s, unit(np.asarray(axis, float))
    x = unit(np.cross(z, [1.0, 0.2, 0]))
    y = np.cross(z, x)
    for j in range(3):
        t = np.linspace(0, 1, 40)
        a = t * turns * 2 * np.pi + j * 2 * np.pi / 3
        rad = r * (np.cos(t * np.pi / 2 * 0.9) if dome else 1 - 0.8 * t)
        h = lift * r * np.sin(t * np.pi / 2)
        path = c + S.s * (np.cos(a)[:, None] * x * rad[:, None] + np.sin(a)[:, None] * y * rad[:, None] + z * h[:, None])
        ups = unit(np.cos(a)[:, None] * x + np.sin(a)[:, None] * y + z * (0.4 + t[:, None]))
        L.ribbon(path[None], ups[None], width * S.s * 1.2, thick=0.75, tip=0.6, root=0.8)


def bun(kind, n=118, width=0.17, knot=(0, 0.9, -0.55), size=0.47):
    """Swept up from the brow and wound into a big knot on the crown."""
    S = Scalp(kind)
    L = Locks(S)
    inside = lambda a, y: hairline(a, y, 0.01)
    knot = np.array(knot)
    gathered(S, L, knot, inside, n, width, sleek=True)
    way = knot / np.linalg.norm(knot)
    # a few loose hairs at the temples
    root = S.at([1.12, -1.12, 1.3, -1.3], [0.12, 0.12, 0.0, 0.0])
    L.grow(root, lambda p, a, y: np.stack([0.2 * np.sign(p[:, 0]), np.full(len(p), -1.0), np.full(len(p), 0.1)], 1), [0.6, 0.5, 0.45, 0.55], 0.06, off=0.03, gravity=0.3, curl=0.5)
    return [under(S, lambda a, y: hairline(a, y, 0.01) - 0.05), L.done()], wound(S, knot + way * 0.1, size, way)


def wound(S, c, r, axis, turns=2.1, fat=0.42, long=48, around=14):
    """A knot of hair wound up on itself like a bun from the baker's: one solid, tapering twist, its strands told apart by tone."""
    c, z = S.o + np.asarray(c, float) * S.s, unit(np.asarray(axis, float))
    x = unit(np.cross(z, [1.0, 0.2, 0]))
    y, r = np.cross(z, x), r * S.s
    t = np.linspace(0, 1, long)
    a = -t ** 0.85 * turns * 2 * np.pi
    out = np.cos(a)[:, None] * x + np.sin(a)[:, None] * y
    path = c + out * (r * 0.64 * np.cos(t * np.pi / 2))[:, None] + z * (r * (0.86 * np.sin(t * np.pi / 2) - 0.1))[:, None]
    d = unit(np.gradient(path, axis=0))
    up = unit(out * np.cos(t * np.pi / 2)[:, None] + z * (0.25 + np.sin(t * np.pi / 2))[:, None])
    up = unit(up - (up * d).sum(1)[:, None] * d)
    side = np.cross(d, up)
    b = np.arange(around) / around * 2 * np.pi + (t * 2.2)[:, None]  # and twisted as it winds
    w = r * fat * np.interp(t, [0, 0.1, 0.75, 1], [0.7, 1.0, 0.92, 0.45])[:, None, None]
    ring = np.cos(b)[..., None] * up[:, None] + np.sin(b)[..., None] * side[:, None]
    tone = np.tile(S.rand.uniform(1.0, 1.35, around), (long, 1)) * (0.8 + 0.2 * (ring * up[:, None]).sum(-1))
    v = np.concatenate([(path[:, None] + ring * w).reshape(-1, 3), path[-1:]])
    i, j = np.meshgrid(np.arange(long - 1), np.arange(around), indexing="ij")
    p, q = (i * around + j).ravel(), (i * around + (j + 1) % around).ravel()
    e = (long - 1) * around + np.arange(around)
    f = np.concatenate([np.stack([p, q, q + around], 1), np.stack([p, q + around, p + around], 1), np.stack([e, (e + 1 - (long - 1) * around) % around + (long - 1) * around, np.full(around, len(v) - 1)], 1)])
    n = np.concatenate([ring.reshape(-1, 3), up[-1:]])
    g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    turn = (g * n[f[:, 0]]).sum(1) < 0
    f[turn] = f[turn][:, ::-1]
    return dict(v=v, f=f, n=n, tone=np.append(tone.ravel(), 1.0))


def plait(S, L, line, r, lobes, held=5):
    """A plait of three strands, each half its breadth `r`, along `line`, lying on whatever is under it past its first `held` points.
    Returns where its band goes, which way it runs there, and how thick it is."""
    m, k = len(line), S.p.at["armL"][1] / 0.772
    up = np.tile([0.2, 0.0, 1.0], (m, 1))
    for _ in range(30):  # it lies on the shoulder and the breast, over what is worn there
        D, nn = S.out(line)
        low = np.arange(m) > held
        line = line + nn * (np.clip(1.3 * r - D, -0.004, 0.01) * low)[:, None]
        line[1:-1] = line[1:-1] * 0.6 + (line[:-2] + line[2:]) * 0.2
        up = unit(up * 0.5 + nn * 0.5)
    for _ in range(12):
        up[1:-1] = unit(up[1:-1] + up[:-2] + up[2:])
    d = unit(np.gradient(line, axis=0))
    up = unit(up - d * (up * d).sum(1, keepdims=True))
    side = np.cross(d, up)
    fat = lambda t: r * np.interp(t, [0, 0.12, 0.7, 1], [0.85, 1.08, 1.0, 0.72])
    get = lambda x, t: np.stack([np.interp(t, np.linspace(0, 1, m), x[:, i]) for i in range(3)], -1)
    for i in range(lobes):
        a, b = max(0.0, (i - 0.9) / lobes) * 0.93, min(1.0, (i + 1.5) / lobes) * 0.93
        t, w = np.linspace(a, b, 12), 1 if i % 2 else -1
        x, z = np.interp(np.linspace(0, 1, 12), [0, 0.3, 0.65, 1], [0.35, 0.72, 0.35, -0.2]) * w, np.interp(np.linspace(0, 1, 12), [0, 0.35, 0.7, 1], [0.0, 0.42, 0.42, 0.0])
        path = get(line, t) + unit(get(side, t)) * (x * fat(t))[:, None] + unit(get(up, t)) * (z * fat(t))[:, None]
        ups = unit(get(up, t) + get(side, t) * (0.8 * x)[:, None])
        L.ribbon(path[None], ups[None], fat(t.mean()) * 0.78, thick=0.7, tip=0.5, root=0.6, tone=1.3)
        back = get(line, t) + unit(get(side, t)) * (x * fat(t))[:, None] - unit(get(up, t)) * (z * 0.9 * fat(t))[:, None]
        L.ribbon(back[None], unit(-get(up, t) + get(side, t) * (0.8 * x)[:, None])[None], fat(t.mean()) * 0.7, thick=0.6, tip=0.5, root=0.6, tone=1.3)
    tie = line[int(0.93 * (m - 1))]
    for a in np.linspace(0, 2 * np.pi, 9, endpoint=False):  # the loose end
        o = np.cos(a) * side[-1] + np.sin(a) * up[-1]
        t = np.linspace(0, 1, 10)[:, None]
        path = tie + o * 0.007 * k + d[-1] * 0.062 * k * t + o * 0.016 * k * np.sin(t * 2.4)
        L.ribbon(path[None], np.tile(o, (1, 10, 1)), 0.013 * k, thick=0.5, tip=0.2, root=0.8)
    return tie, d[-1], fat(0.93)


def braided(kind, n=118, width=0.17):
    """Parted down the middle, drawn back over the ears to the nape, and plaited: the plait comes forward over the left shoulder.
    Returns the hair, and the plait's own line (points, half its breadth) for the band that ties it."""
    S = Scalp(kind)
    L = Locks(S)
    inside = lambda a, y: hairline(a, y, 0.08 * np.exp(-((a / 0.8) ** 2)))
    knot = np.array([0.42, -0.52, -0.72])
    gathered(S, L, knot, inside, n, width, sleek=True)
    rows = parting(S, 0.0, 14, -0.9)
    L.grow(rows, lambda p, a, y: np.stack([1.4 * np.sign(S.local(p)[:, 0]), 0.1 - 1.3 * np.abs(S.local(p)[:, 0]), np.full(len(p), -0.9)], 1), 1.0, width, off=0.09, gravity=0.02, steps=18, keep=0.5, thick=0.3, back=0.0, tip=0.4, cling=0.9)
    at, k = S.p.at, S.p.at["armL"][1] / 0.772
    pts = np.array([S.o + knot * S.s, at["neck"] + np.array([0.075, 0.012, -0.045]) * k, at["neck"] + np.array([0.088, -0.02, 0.02]) * k, at["neck"] + np.array([0.09, -0.075, 0.085]) * k,
                    at["neck"] + np.array([0.088, -0.135, 0.12]) * k, at["neck"] + np.array([0.084, -0.2, 0.125]) * k])
    u = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    from scipy.interpolate import CubicSpline
    m = 60
    line = CubicSpline(u, pts)(np.linspace(0, u[-1], m))
    tie = plait(S, L, line, 0.026 * k, 15, 5)
    return [under(S, inside), L.done()], tie


def pigtails(kind, n=116, width=0.17):
    """Parted down the middle and tied in two bunches."""
    S = Scalp(kind)
    L = Locks(S)
    inside = lambda a, y: hairline(a, y, 0.01)
    for m in (1, -1):
        knot = np.array([m * 0.92, 0.12, -0.42])
        gathered(S, L, knot, lambda a, y, m=m: np.where(np.sin(a) * m > -0.02, hairline(a, y, 0.01), -1), n // 2, width)
        rows = parting(S, 0.0, 16, -1.2)
        side = rows[S.local(rows)[:, 0] * m > 0]
        far = np.linalg.norm(knot - S.local(side), axis=1)
        L.grow(side, lambda p, a, y, knot=knot: knot - S.local(p), far * 1.1, width, off=0.09, gravity=0.0, steps=18, keep=0.35, thick=0.3, back=0.02, tip=0.5, cling=0.9)
        at = S.o + knot * S.s
        k = 11
        a = np.linspace(0, 2 * np.pi, k, endpoint=False)
        root = at + S.s * 0.05 * np.stack([np.zeros(k), np.cos(a), np.sin(a)], 1)
        L.grow(root, lambda p, a_, y, m=m, a=a: np.stack([np.full(len(p), m * 0.9), 0.1 + 0.45 * np.cos(a), 0.45 * np.sin(a) - 0.1], 1), 0.95 * S.rand.uniform(0.85, 1.1, k), 0.15, off=0.06, gravity=0.5, curl=0.5, steps=16, keep=0.8, thick=0.4)
        coil(S, L, knot * 1.03, 0.13, turns=1.1, width=0.09, axis=(m, 0.1, -0.2))
    return [under(S, inside), L.done()]


BALD = np.array([[0, 1.4], [0.9, 1.4], [1.15, 0.22], [1.42, 0.05], [1.75, 0.02], [2.0, -0.3], [2.5, -0.5], [3.15, -0.55]])


def fringe(kind, n=74, length=1.15, width=0.15):
    """Bald on top, long at the sides and back."""
    S = Scalp(kind)
    L = Locks(S)
    inside = lambda a, y: np.minimum(hairline(a, y, 0.0, BALD), np.interp(np.abs(a), [1.2, 1.9, 3.15], [0.42, 0.52, 0.6]) - y)
    r = S.seeds(n, inside)
    q = S.local(r)

    def flow(p, a, y):
        x = S.local(p)
        return np.stack([0.35 * np.sign(x[:, 0]) * np.clip(1 - np.abs(x[:, 0]), 0, 1), np.full(len(p), -1.0), np.where(x[:, 2] > -0.5, -0.45, -0.05)], 1)
    order = np.argsort(q[:, 1])
    ln = np.interp(q[:, 1], [-0.5, 0.5], [length * 0.6, length]) * S.rand.uniform(0.85, 1.1, n)
    L.grow(r[order], flow, ln[order], width * S.rand.uniform(0.85, 1.2, n), off=np.linspace(0.05, 0.12, n), rise=0.05, gravity=0.35, curl=0.3, steps=18, thick=0.3, back=0.05)
    return [under(S, inside), L.done()]


def brows(kind, n=12, width=0.05, length=0.2, arch=0.0):
    """Two short rows of hairs over the eyes."""
    S = Scalp(kind)
    L = Locks(S)
    p = S.p
    for side, m in (("l", 1), ("r", -1)):
        c, r = p.eye(side)
        t = np.linspace(0, 1, n)
        x = c[0] + m * r * np.interp(t, [0, 1], [-1.05, 1.25])
        y = c[1] + r * (np.interp(t, [0, 0.55, 1], [1.62, 1.9, 1.7]) + arch * np.sin(t * np.pi))
        root = np.stack([x, y, np.full(n, c[2] + r * 1.6)], 1)
        for _ in range(12):
            D, nn = S.out(root)
            root = root - nn * np.clip(D, -0.01, 0.02)[:, None]
        L.grow(root, lambda p_, a, y_, m=m, t=t: np.stack([m * np.interp(t, [0, 0.35, 1], [0.55, 0.95, 0.95]), np.interp(t, [0, 0.35, 0.7, 1], [0.35, 0.18, 0.0, -0.3]), np.full(len(p_), -0.1)], 1), length * np.interp(t, [0, 0.4, 1], [0.8, 1.1, 0.75]), width * np.interp(t, [0, 0.35, 1], [0.95, 1.1, 0.6]),
               off=0.012, gravity=0.0, steps=8, thick=0.45, flat=1, clear=False)
    return [L.done()]


def beard(kind, n=70, length=0.6, width=0.16, full=1.0, tone=1.1):
    """Beard and moustache; `full` lengthens the chin's."""
    S = Scalp(kind)
    L = Locks(S)
    L.bright = tone
    lip = H.target("mouth/mouth-upperlip-volume-incr")
    low = H.target("mouth/mouth-lowerlip-volume-incr")
    v = S.p.v
    mid = lambda t: (v * np.linalg.norm(t, axis=1)[:, None]).sum(0) / np.linalg.norm(t, axis=1).sum()
    up, dn = S.local(mid(lip)), S.local(mid(low))
    lips = np.r_[np.nonzero(np.linalg.norm(lip, axis=1) > 0.15 * np.linalg.norm(lip, axis=1).max())[0], np.nonzero(np.linalg.norm(low, axis=1) > 0.15 * np.linalg.norm(low, axis=1).max())[0]]
    from scipy.spatial import cKDTree
    near = cKDTree(S.local(v[lips]))
    q = S.local(S.skin.v)
    a, y = np.arctan2(q[:, 0], q[:, 2]), q[:, 1]
    d, _ = near.query(q)
    top = np.interp(np.abs(a), [0, 0.3, 0.6, 0.95, 1.2, 1.4], [dn[1] - 0.06, up[1] - 0.02, up[1] + 0.02, up[1] + 0.14, up[1] + 0.32, up[1] + 0.42])
    ok = (y < top) & (y > dn[1] - 0.5) & (np.abs(a) < 1.35) & (d > np.interp(np.abs(a), [0.12, 0.3], [0.03, 0.055])) & (q[:, 2] > -0.05) & (S.skin.n[:, 1] > -0.92)
    pool = S.skin.v[ok]
    pick, dd = [int(S.rand.integers(len(pool)))], np.full(len(pool), 1e9)
    for _ in range(n - 1):
        dd = np.minimum(dd, ((pool - pool[pick[-1]]) ** 2).sum(1))
        pick.append(int(dd.argmax()))
    r = pool[pick]
    q = S.local(r)
    front = np.clip(1 - np.abs(np.arctan2(q[:, 0], q[:, 2])) / 1.2, 0, 1)
    ln = length * (0.55 + 0.75 * front * full) * S.rand.uniform(0.85, 1.15, n)
    order = np.argsort(q[:, 1])
    L.grow(r[order], lambda p, a, y: np.stack([-0.25 * S.local(p)[:, 0], np.full(len(p), -1.0), np.full(len(p), 0.32)], 1), ln[order], width * S.rand.uniform(0.85, 1.15, n), off=np.linspace(0.05, 0.12, n), rise=0.1, gravity=0.3, curl=0.2, thick=0.3, steps=14, back=0.15, clear=False)
    # moustache: from under the nose, out and down round the mouth
    for m in (1, -1):
        t = np.linspace(0, 1, 5)
        root = S.o + np.stack([m * (0.03 + 0.2 * t), up[1] + 0.12 - 0.02 * t, np.full(5, up[2] + 0.1)], 1) * S.s
        for _ in range(12):
            D, nn = S.out(root)
            root = root - nn * np.clip(D, -0.01, 0.02)[:, None]
        L.grow(root, lambda p, a, y, m=m: np.tile([m * 1.0, -0.33, 0.05], (len(p), 1)), 0.42 - 0.12 * t, 0.075, off=0.03, gravity=0.2, thick=0.5, steps=10, flat=1, clear=False)
    return [L.done()]
