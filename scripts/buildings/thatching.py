"""What the homes and work buildings are made of after their drawings (design/sheets/): thick thatch in one shaggy skin with a ragged
hem, smooth daub painted with bold zigzags, and dark round timbers tied with rope.
"""
from __future__ import annotations

from parts import *  # noqa: F401,F403
from parts import A, REP, K_CLOTH, K_DAUB, K_GLOW, K_STRAW, K_WOOD, TAU, math, np, outline, plan, rgb, seg, mix, vnoise

THATCH, FLEECE = ("#ffe09c", "#e6ba6a"), ("#f8efd6", "#e2d2ae")
PLASTER, TIMBER, TIMBER2, CORD, PANE = "#ffe3bb", "#a97e58", "#91694a", "#c79d5f", "#35587e"
DYE = "#ffffff"


# ---- thatch ----

def blades(m, p, d, N, w, L, col, *, droop=0.2, lift=0.0, warp=None, kind=K_STRAW, tint=0, seed=0, lit=None):
    """Pointed locks of straw or fur: roots `p`, laid along `d` on a surface facing `N`, `w` half as wide, `L` long."""
    n = len(p)
    if not n:
        return
    w, L, droop, lift = (np.broadcast_to(A(q, float), (n,))[:, None] for q in (w, L, droop, lift))
    s = np.cross(d, N)
    s /= np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-9)
    down = A([0, -1.0, 0])
    tip = p + d * L + down * L * droop + N * lift
    u = (np.random.default_rng(seed).random(n) * 7)[:, None]
    C = np.broadcast_to(A(col, float), (n, 3))
    if m.lod == 0:
        mid = p + d * L * 0.55 + down * L * droop * 0.25 + N * lift * 0.7
        V = np.stack([p - s * w, p + s * w, mid + s * w * 0.72, mid - s * w * 0.72, tip], 1)
        F = A([(0, 1, 2), (0, 2, 3), (3, 2, 4)])
        k, uv = 5, np.stack([np.concatenate([u - w * 2, u + w * 2, u + w * 1.4, u - w * 1.4, u], 1), np.concatenate([L * 0, L * 0, L * 1.1, L * 1.1, L * 2], 1)], -1)
        shade = A([0.86, 0.86, 1.0, 1.0, 1.08])
    else:
        V, F, k = np.stack([p - s * w, p + s * w, tip], 1), A([(0, 1, 2)]), 3
        uv, shade = np.stack([np.concatenate([u - w * 2, u + w * 2, u], 1), np.concatenate([L * 0, L * 0, L * 2], 1)], -1), A([0.9, 0.9, 1.05])
    F = (F[None] + np.arange(n)[:, None, None] * k).reshape(-1, 3)
    m.add(V.reshape(-1, 3), F, uv.reshape(-1, 2), np.clip(C[:, None] * shade[None, :, None], 0, 1).reshape(-1, 3), kind, tint, warp=warp, N=np.repeat(N if lit is None else lit, k, 0))


def thatch(m, surf, width, slope, seed, *, pal=THATCH, closed=True, th=0.075, warp=None, t0=0.0, t1=1.0, tufts=1.0, hem=1.0, under=0.12, top=0.55, inside=0.015, ragged=1.0, dyed=None):
    """
    One thick skin of straw over a surface, its hem hanging in ragged locks. `surf(u, t, off)` gives points for u 0..1 along and t 0
    (eave) to 1 (ridge), `off` out from the slope; `width(t)` is how long it is there and `slope` how long the slope is. An open
    one (`closed` False) is rounded over and tufted at its two ends too. `inside`: how far below its underside lies, seen from under the eaves (0: none).
    `dyed` (n, share): n gores of it, each `share` of its space wide, are straw dyed in the tribe's colour.
    Returns `skin(u, t, off)`: a point `off` above the straw as it really lies.
    """
    rnd, lod = np.random.default_rng(seed), m.lod
    w0 = width(t0)

    def base(u, t):
        return surf(A(u, float), A(t, float), A(u, float) * 0)

    def thick(u, t):
        P = base(u, t) * [1, 0.45, 1]
        lump = 0 if lod == 2 else 0.20 * vnoise(P, 9, seed) + 0.16 * vnoise(P, 3.1, seed + 2)
        o = th * (1 - (1 - top) * np.clip((t - t0) / (t1 - t0), 0, 1) ** 2) * (1 + lump)
        if not closed:
            e = np.clip(np.minimum(u, 1 - u) * width(t0) / 0.07, 0, 1)
            o = o * np.sqrt(np.clip(e * (2 - e), 0, 1))
        return o

    def skin(u, t, off=0.0):
        u, t = np.broadcast_arrays(A(u, float), A(t, float))
        P = surf(u, t, thick(u, t) + off)
        return warp(P.reshape(-1, 3)).reshape(P.shape) if warp else P
    nu = max(9, round(w0 / (0.055, 0.17, 0.5)[lod]))
    L = slope * (t1 - t0)
    ns = max(2, round(L / (0.065, 0.20, 0.5)[lod]))
    # from beneath the hem, round it, then up the slope
    lip = [((under, -0.12, 0.42), (0.015, 0.0, 0.5), (-0.012, 0.45, 0.72), (0.014, 0.86, 0.94)), ((under, -0.05, 0.45), (-0.01, 0.35, 0.7)), ((0.02, 0.0, 0.6),)][lod]
    s = np.concatenate([[q[0] for q in lip], np.linspace(0.05 if lod < 2 else 0.03, L, ns + 1)])
    o = np.concatenate([[q[1] for q in lip], np.ones(ns + 1)])
    sh = np.concatenate([[q[2] for q in lip], np.ones(ns + 1)])
    u = np.arange(nu + 1) / nu
    if not closed and lod < 2:
        u = np.unique(np.concatenate([u, [0.3 / nu, 1 - 0.3 / nu]]))
    if dyed:
        u = np.unique(np.concatenate([u, [((i + e * dyed[1] / 2) / dyed[0]) % 1 for i in range(dyed[0]) for e in (-1, 1)]]))
        nu = len(u) - 1
    gore = lambda v: np.abs((A(v) * dyed[0] + 0.5) % 1 - 0.5) < dyed[1] / 2 if dyed else np.zeros(np.shape(v), bool)
    grey = lambda C: np.clip(A(C) @ A([0.3, 0.5, 0.2]) * 1.25, 0, 1)[..., None] * np.ones(3)

    def locks(uu, p, d, N, w, L, C, **kw):
        """Blades growing at `uu`: those in a dyed gore take the dye."""
        on, C = gore(uu), np.broadcast_to(A(C, float), (len(p), 3))
        pick = lambda q, g: q[g] if np.ndim(q) and len(q) == len(on) else q
        for t in (0, 1) if dyed else (0,):
            g = on == t
            blades(m, p[g], d[g], N[g], pick(w, g), pick(L, g), grey(C[g]) if t else C[g], tint=t, **{k: pick(v, g) for k, v in kw.items()})
    U, S = np.meshgrid(u, s)
    if lod < 2:  # an uneven hem
        jag = vnoise(base(u, u * 0 + t0), 7, seed + 4) * 0.022 * ragged
        S = S + jag * np.clip(1 - S / 0.25, 0, 1)
    T = t0 + S / slope
    P = surf(U, T, thick(U, T) * o[:, None])
    Q = P * [1, 0.4, 1]
    tone = 0.5 + 0.55 * vnoise(Q, 5, seed + 6) + (0.35 * vnoise(Q, 17, seed + 7) if lod == 0 else 0)
    C = mix(pal[1], pal[0], np.clip(tone, 0, 1)) * (sh[:, None] * (0.93 + 0.09 * np.clip(S / max(L, 1e-6), 0, 1)))[..., None]
    if closed:
        P[:, -1], C[:, -1] = P[:, 0], C[:, 0]
    around = round(w0 * 2) if closed else w0 * 2
    uv = np.stack([U * around + seed * 0.31 % 1, S * 2], -1)
    if dyed:
        on = gore((u[1:] + u[:-1]) / 2)
        cut = np.concatenate([[0], np.flatnonzero(np.diff(on)) + 1, [nu]])
        for a, b in zip(cut[:-1], cut[1:]):
            m.grid(P[:, a:b + 1], uv[:, a:b + 1], grey(C[:, a:b + 1]) if on[a] else np.clip(C[:, a:b + 1], 0, 1), K_STRAW, int(on[a]), 65, warp=warp)
    else:
        m.grid(P, uv, np.clip(C, 0, 1), K_STRAW, 0, 65, warp=warp)
    if inside:
        k, ti = np.linspace(0, 1, seg(m, 24, 12, 6) + 1), np.linspace(t0 + 0.01, t1, seg(m, 6, 4, 2))[:, None]
        k, ti = np.broadcast_arrays(k, ti)
        m.grid(surf(k, ti, k * 0 - inside), np.stack([k * w0 * 2, ti * slope * 2], -1), "#7d6238", K_STRAW, flip=True, warp=warp)
        for e in (0, 1) if not closed else ():  # closed off at the verges
            tv = np.linspace(t0, t1, seg(m, 14, 8, 3))[None]
            uv = A([[abs(e - 0.0)] * tv.shape[1], [abs(e - 0.012 / w0)] * tv.shape[1]])
            tv = np.broadcast_to(tv, uv.shape)
            V = surf(uv, tv, A([[-inside * 1.05], [-inside * 1.05]]) * np.ones(uv.shape))
            V[1] = surf(uv[1], tv[1], thick(uv[1], tv[1]))
            for fl in (False, True):
                m.grid(V, np.stack([tv * slope * 2, uv * 0 + A([[0], [0.1]])], -1), pal[1], K_STRAW, flip=fl, warp=warp)

    def frame(u, t, off):
        """Where a lock grows, which way is down the slope, and which way is out."""
        e = 0.004
        p, a, b, c = surf(u, t, off), surf(u, t + e, off), surf(u, np.clip(t, None, 0.999), off + 0.01), surf(u, np.clip(t, None, 0.999), off)
        d = p - a
        n = b - c
        return p, d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9), n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    if hem:
        # the ragged hem: a dark row behind, a bright one in front
        for row, (gap, w, l0, l1, off, dark) in enumerate([((0.024, 0.017, 0.05, 0.10, 0.30, 0.68), (0.019, 0.0145, 0.03, 0.085, 0.80, 0.98)), ((0.085, 0.056, 0.06, 0.11, 0.62, 0.90),), ((0.26, 0.15, 0.06, 0.12, 0.6, 0.9),)][lod]):
            n = max(6, round(w0 / gap))
            uu = (np.arange(n) + rnd.uniform(0.1, 0.9, n)) / n
            tt = t0 + (0.03 + rnd.uniform(-0.012, 0.012, n)) / slope
            p, d, N = frame(uu, tt, thick(uu, tt) * off)
            d = d + np.cross(d, N) * rnd.normal(0, 0.16, n)[:, None]
            C = mix(pal[1], pal[0], rnd.random(n)) * (dark * rnd.uniform(0.86, 1.08, n))[:, None]
            locks(uu, p, d, N, w * 0.5 * rnd.uniform(0.7, 1.25, n), rnd.uniform(l0, l1, n) * hem, C, droop=0.22, warp=warp, seed=seed + row)
    if not closed and lod < 2 and hem:  # and along the verges
        for e in (0, 1):
            n = round(L / (0.020, 0.10)[lod])
            tt = t0 + (np.arange(n) + rnd.random(n)) / n * (t1 - t0) * 0.98
            uu = np.full(n, 0.035 / w0) if e == 0 else np.full(n, 1 - 0.035 / w0)
            p, d, N = frame(uu, tt, thick(uu, tt) * 0.9)
            o = surf(uu * 0 + e, tt, uu * 0) - surf(uu, tt, uu * 0)
            o /= np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-9)
            d = d * rnd.uniform(0.35, 1.0, n)[:, None] + o * 0.75
            d /= np.linalg.norm(d, axis=1, keepdims=True)
            C = mix(pal[1], pal[0], rnd.random(n)) * rnd.uniform(0.75, 1.05, n)[:, None]
            ww, ll = (0.0085, 0.03)[lod] * rnd.uniform(0.7, 1.2, n), rnd.uniform(0.04, 0.08, n) * (1, 1.2)[lod] * hem
            for f in (1, -1):
                blades(m, p, d, N * f, ww, ll, C * (1 if f > 0 else 0.72), droop=0.12, lift=-0.012 * f, warp=warp, seed=seed + 5 + e, lit=N)
    if tufts and lod < 2:
        # loose tufts lying on the slope, each with its shadow
        per = lambda t: np.array([width(q) for q in np.atleast_1d(t)])
        g = np.linspace(t0 + 0.05 / slope, t1 - 0.03 / slope, 60)
        c = np.cumsum(per(g))
        n = round((per(g).mean() * L) * (62, 24)[lod] * tufts)
        tt = np.interp(np.sort(rnd.random(n)) * c[-1], c, g)
        uu = (np.arange(n) * 0.61803399 + rnd.random(n) * 0.05) % 1
        if not closed:
            uu = 0.02 + uu * 0.96
        th_ = thick(uu, tt)
        p, d, N = frame(uu, tt, th_ + 0.002)
        side = np.cross(d, N)
        d = d + side * rnd.normal(0, 0.20, n)[:, None]
        size = rnd.uniform(0.7, 1.35, n) * (1, 1.5)[lod]
        dark = mix(pal[1], pal[1], 0 * uu) * rnd.uniform(0.50, 0.72, n)[:, None]
        locks(uu, p + side * 0.005, d, N, 0.0055 * size, 0.080 * size, dark, droop=0, lift=0.002, warp=warp, seed=seed + 8)
        if lod == 0:
            for q in range(2):
                fan = rnd.normal((-0.12, 0.14)[q], 0.10, n)[:, None]
                C = mix(pal[1], pal[0], rnd.uniform(0.3, 1, n)) * rnd.uniform(0.95, 1.12, n)[:, None]
                locks(uu, p - side * (0.004 + q * 0.006), d + side * fan, N, 0.0062 * size, 0.075 * size * rnd.uniform(0.7, 1.1, n), C, droop=0.0, lift=0.020 * size, warp=warp, seed=seed + 9 + q)
    return skin


def turned(prof, L=0.0, hip=0.0):
    """A roof's surface turned on a wheel from `prof(t)` → (radius, height), or drawn out to a round-ended one 2L longer."""
    def surf(u, t, off):
        u, t, off = np.broadcast_arrays(A(u, float), A(t, float), A(off, float))
        r, y = prof(t)
        r1, y1 = prof(t - np.where(t > 0.99, 1e-3, 0))
        r2, y2 = prof(t + np.where(t > 0.99, 0, 1e-3))
        g = np.maximum(np.hypot(r2 - r1, y2 - y1), 1e-9)
        q = np.maximum(r + (y2 - y1) / g * off, 0.002)
        cx, a, _ = outline(L, float(prof(A(0.0))[0]), u.reshape(-1))
        cx, a = cx.reshape(u.shape), a.reshape(u.shape)
        return np.stack([cx * (1 - hip * np.clip(t, 0, 1)) + np.sin(a) * q, y - (r2 - r1) / g * off, np.cos(a) * q], -1)
    ts = np.linspace(0, 1, 40)
    rs, ys = prof(ts)
    slope = float(np.hypot(np.diff(rs), np.diff(ys)).sum())
    return surf, (lambda t: 4 * L * (1 - hip * max(t, 0)) + TAU * max(float(prof(A(float(t)))[0]), 0.02)), slope


def cone(r0, y0, r1, y1, k=0.3):
    """Steep at the top, easing out to the brim."""
    return lambda t: (r0 + (r1 - r0) * t, y0 + (y1 - y0) * ((1 - k) * t + k * t * np.abs(t)))


def dome(r, y0, h, p=0.80, k=1.0):
    """A heap of straw: upright at the brim, round on top."""
    def f(t):
        q = np.clip(A(t, float), 0, 1) * math.pi / 2
        return r * np.maximum(np.cos(q), 0) ** p + np.clip(-A(t, float), 0, None) * 0.02, y0 + h * np.sin(q) ** k + np.minimum(A(t, float), 0) * h * 1.3
    return f


# ---- walls ----

class Wall:
    """A smooth daub wall standing on the ground, round (w = d = c) or straight with rounded corners, leaning in a little as it rises.
    `at(q, y, off)`: a point on it, q 0..1 round from the middle of the front, towards +x."""

    def __init__(self, m, w, d, c, h, *, lean=0.05, y0=0.0, bulge=0.012):
        m.lit = 0.4
        self.rough = 0.0 if m.lod == 2 else 1.0
        self.m, self.h, self.c, self.lean, self.y0, self.bulge = m, h, c, lean, y0, bulge
        cx, cz, a, s, self.per = plan(m, w, d, c, 0.12, seg(m, 14, 6, 3) if w == c else None)
        keep = np.concatenate([[True], np.diff(s) > 1e-6])
        self.q, self.p = s[keep], (cx[keep], cz[keep], a[keep])

    def at(self, q, y, off=0.0):
        q, y, off = np.broadcast_arrays(A(q, float) % 1.0000001, A(y, float), A(off, float))
        cx, cz, a = (np.interp(q, self.q, v) for v in self.p)
        f = np.clip(y / self.h, 0, 1)
        r = self.c + self.lean * (1 - f) + self.bulge * np.sin(f * math.pi)
        P = np.stack([cx + np.sin(a) * r, self.y0 + y, cz + np.cos(a) * r], -1)
        r = off + self.rough * (0.010 * vnoise(P, 4.2, 3) + 0.010 * vnoise(P, 1.7, 4))
        return P + np.stack([np.sin(a) * r, r * 0, np.cos(a) * r], -1)

    def face(self, q):
        """Which way it looks there."""
        return float(np.interp(q % 1, self.q, self.p[2]))

    def build(self, seed, col=PLASTER, skirt="#b48f66", part=None, close=True):
        """`part` (q0, q1): only that much of it, its two ends closed, when it stands open to the front."""
        m, h = self.m, self.h
        q = self.q if part is None else np.unique(np.concatenate([part, self.q[(self.q > part[0]) & (self.q < part[1])]]))
        f = A((0.0, 0.05, 0.16, 0.34, 0.55, 0.78, 1.0) if m.lod == 0 else (0.0, 0.14, 0.5, 1.0) if m.lod == 1 else (0.0, 0.16, 1.0))[:, None]
        P = self.at(q[None], np.where(f == 0, -0.03, f * h))
        if m.lod < 2 and part is None:
            P[:, -1] = P[:, 0]
        # splashed with earth at the foot, smoke-dark under the eave
        t = np.clip(1 - f / 0.24 + 0.35 * vnoise(P, 6, seed + 2), 0, 1) * 0.75
        C = mix(col, skirt, np.broadcast_to(t, P.shape[:2])) * (1 + 0.07 * vnoise(P, 3.2, seed + 3))[..., None]
        rep = max(1, round(self.per * 2))
        m.grid(P, np.stack(np.broadcast_arrays(q * rep, f * h * 2), -1), np.clip(C, 0, 1), K_DAUB, 0, 60)
        if close:
            self.top(self.at(np.linspace(q[0], q[-1], seg(m, 57, 29, 15)), h, -0.012))
        if part:
            for i, qe in enumerate(part):
                y = np.linspace(0, h, 4)[:, None]
                E = np.concatenate([self.at(A([[qe]]), y), self.at(A([[qe]]), y, -0.035)], 1)
                m.grid(E, E[..., 1:] * 2, PLASTER, K_DAUB, flip=i == 0)
        if m.lod < 2 or part:  # its inside, seen while the house is still open to the sky
            m.grid(self.at(q[None], A([[-0.02], [h]]), -0.035), np.stack(np.broadcast_arrays(q * rep, A([[0], [h * 2]])), -1), "#e2c194" if part else "#b28f62", K_DAUB, flip=True)
        return self

    def top(self, P):
        self.m.tops.append(P @ self.m.M.T + self.m.t)

    def way_in(self, w, h, *, q=0.0, arch=0.5, off=0.012):
        """The dark of a doorway, laid on the wall's own curve and warmly lit from inside at night."""
        n = seg(self.m, 10, 5, 2)
        x = np.linspace(-1, 1, n + 1)
        top = h - (1 - np.sqrt(np.clip(1 - (np.abs(x) * 0.985) ** 2.4, 0, 1))) * w * arch
        f = np.linspace(0, 1, seg(self.m, 5, 3, 1) + 1)[:, None]
        self.m.grid(self.at((q + x[None] * w / 2 / self.per) % 1, f * top[None], off), np.stack(np.broadcast_arrays(x * 0.5 + 0.5, f), -1), HUTTED, K_GLOW)

    def zigzag(self, y, amp, thick, n, *, q0=0.0, q1=1.0, seed=0, off=0.007, phase=0.0):
        """A bold painted zigzag, `n` peaks round, in the tribe's colour."""
        zigzag(self.m, lambda q, yy, o: self.at(q, yy, o + 0.0), q0, q1, y, amp, thick, n, off=off, seed=seed, phase=phase, wob=(seed and 0.010))

    def band(self, y0, y1, off=0.016, folds=0):
        """A strip of dyed cloth bound round the wall."""
        q = np.linspace(0, 1, seg(self.m, 72, 30, 12) + 1)
        r = A([(y0, off * 0.4), (y0 + (y1 - y0) * 0.15, off), (y1, off)])
        P = self.at(q[None], r[:, :1], r[:, 1:] + 0.004 * np.sin(q * TAU * folds)[None] * (self.m.lod == 0))
        self.m.grid(P, np.stack(np.broadcast_arrays(q * round(self.per * 4), r[:, :1] * 4), -1), DYE, K_CLOTH, 1, 70)


def zigzag(m, at, q0, q1, y, amp, thick, n, *, off=0.006, seed=0, phase=0.0, wob=0.010, kind=K_DAUB, col=DYE, flip=False, tint=1):
    """A zigzag painted with a full brush on anything: `at(q, y, off)` is the surface, `n` its peaks between q0 and q1."""
    sub = seg(m, 5, 3, 1)
    k = round(n * 2 * sub)
    x = np.arange(k + 1) / k * n + phase
    tri = np.abs((x % 1) - 0.5) * 4 - 1  # 1 at whole numbers, −1 between
    q = q0 + (q1 - q0) * (x - phase) / n
    R = np.random.default_rng(seed + 3)
    peak = R.uniform(-1, 1, 2 * int(n + 3)) * wob * (m.lod < 2)
    c = y + amp * tri + np.interp(x * 2, np.arange(len(peak)), peak)
    w = thick * np.ones(k + 1) * (1 + (0.16 * np.interp(x * 2.7, np.arange(4 * int(n + 3)), R.uniform(-1, 1, 4 * int(n + 3))) if m.lod < 2 else 0)) * (1.0 if m.lod < 2 else 1.3)
    if q0 == 0 and q1 == 1:
        c[-1], w[-1] = c[0], w[0]
    P = A([at(q, c - w / 2, off), at(q, c + w / 2, off)])
    shade = 0.96 + 0.10 * vnoise(P, 9, seed)
    m.grid(P, np.stack([np.broadcast_to(x * 0.35, P.shape[:2]), A([c - w / 2, c + w / 2]) * 2], -1), np.clip(rgb(col) * shade[..., None], 0, 1), kind, tint, 60, flip=flip)


# ---- timber ----

def lash(m, c, axis, r, n=3, seed=0, cord=0.009):
    """Rope bound round a timber of radius r at c."""
    if m.lod == 2:
        return
    axis = A(axis, float) / np.linalg.norm(axis)
    X = np.cross(axis, [0.3, 0, 1.0])
    X /= np.linalg.norm(X)
    Y = np.cross(axis, X)
    if m.lod == 1:
        m.tube([A(c) - axis * cord * n * 0.9, A(c) + axis * cord * n * 0.9], r + cord, CORD, 6, caps="flat", seed=seed)
        return
    for i in range(n):
        o = (i - (n - 1) / 2) * cord * 1.75
        k = 0.12 * math.sin(i * 2.3 + seed)
        m.tube([A(c) + axis * (o + math.sin(b + seed) * r * k) + (X * math.cos(b) + Y * math.sin(b)) * (r + cord * 0.45) for b in np.linspace(0, TAU, 12)], cord, CORD, 5, caps=None, seed=seed + i)


def pole(m, a, b, r, seed=0, *, caps="rings", taper=0.86, col=None, ties=(), bow=0.0, lump=0.16):
    """A dark round timber from a to b, a little bent, roped at `ties` (0..1 along)."""
    a, b = A(a, float), A(b, float)
    R = np.random.default_rng(seed)
    k = seg(m, 5, 3, 2)
    t = np.linspace(0, 1, k)[:, None]
    side = np.cross(b - a, [0.2, 0.1, 1.0])
    side /= max(np.linalg.norm(side), 1e-9)
    P = a + (b - a) * t + side * np.sin(t * math.pi) * (bow + R.uniform(-1, 1) * r * 0.25)
    m.tube(P, r * (1 + (taper - 1) * t[:, 0]), col or (TIMBER if seed % 3 else TIMBER2), seg(m, 9, 6, 4), caps=caps if m.lod < 2 else "flat", lump=lump, seed=seed, end="#c69c68")
    for i, f in enumerate(ties):
        lash(m, a + (b - a) * f, b - a, r * (1 + (taper - 1) * f) * 1.05, 3, seed + i)


# ---- doors, windows and cloth ----

def planked(m, w, h, z=0.02, *, n=4, arch=0.0, seed=0, col=("#b07d4e", "#97693f", "#bd8b5a", "#a47347"), ring=1, split=False):
    """A plank door in the xy plane, facing +z, perhaps round-headed."""
    top = lambda x: h - (w * arch * (1 - math.sqrt(max(0, 1 - (abs(x) / (w / 2)) ** 2))) if arch else 0)
    if m.lod == 2:
        m.box((w, h, 0.03), col[0], (0, h / 2, z), seed=seed)
        return
    n = n if m.lod == 0 else 2
    for i in range(n):
        x = (i + 0.5) / n * w - w / 2
        hh = min(top(x - w / n * 0.42), top(x + w / n * 0.42)) if arch else h
        hh = (hh + top(x)) / 2
        if arch and m.lod == 0:  # each cut to its own piece of the arch
            q = np.linspace(x - w / n * 0.475, x + w / n * 0.475, 6)
            ys, zf = A([top(v) for v in q]), z + 0.014 + 0.002 * (i % 2)
            bow = 0.004 * np.sin(np.linspace(0, math.pi, 6)) ** 0.5
            f = np.linspace(0, 1, 4)[:, None]
            P = np.stack(np.broadcast_arrays(q, f * ys, zf + bow - 0.004), -1)
            m.grid(P, P[..., :2] * REP + (seed + i) * 0.37 % 1, col[(i + seed) % 4], K_WOOD, 0, 60)
            rim = np.concatenate([[(q[-1], 0)], np.stack([q, ys], 1)[::-1], [(q[0], 0)]])
            P = A([np.c_[rim, np.full(len(rim), zf - 0.004)], np.c_[rim, np.full(len(rim), zf - 0.032)]])
            m.grid(P[::-1], P[::-1][..., 1:] * REP, A(rgb(col[(i + seed) % 4])) * 0.72, K_WOOD, 0, 40)
            continue
        m.box((w / n * 0.96, hh, 0.028), col[(i + seed) % 4], (x, hh / 2, z + 0.002 * (i % 2)), seed=seed + i, wob=0.003, bevel=0.16)
    if m.lod == 0:
        for y in (0.2, 0.74):
            if not split:
                m.box((w * 0.94, 0.035, 0.014), TIMBER2, (0, h * y, z + 0.018), seed=seed + 7, wob=0.003)
        for s in ((-1, 1) if split else (ring,)):
            c = A([s * w * (0.10 if split else 0.32), h * 0.48, z + 0.028])
            m.tube([c + [math.sin(b) * 0.018, math.cos(b) * 0.018 - 0.016, 0.004] for b in np.linspace(0, TAU, 9)], 0.0045, "#3d342e", 5, K_WOOD, caps=None)


def jambs(m, w, h, z=0.03, r=0.028, *, seed=0, over=0.06, lintel=True):
    """Posts either side of a doorway and a beam across them."""
    for s in (-1, 1):
        pole(m, (s * (w / 2 + r * 0.7), -0.03, z), (s * (w / 2 + r * 0.6), h + 0.01, z), r, seed + s)
    if lintel:
        pole(m, (-w / 2 - r - over, h + r * 0.7, z + 0.008), (w / 2 + r + over, h + r * 0.6, z + 0.008), r * 1.08, seed + 4)


def pane(m, w, h, *, seed=0, round_=False, frame=0.017, bars=True):
    """A window in the xy plane facing +z, centred on the origin: a timber frame and four blue panes, lit from within at night."""
    if round_:
        n = seg(m, 20, 12, 8)
        a = np.linspace(0, TAU, n + 1)
        P = A([np.stack([np.sin(a) * w / 2 * q, np.cos(a) * w / 2 * q, a * 0 + 0.010], -1) for q in (0.0, 1.0)])
        m.grid(P, A([np.stack([0.5 + np.sin(a) * 0.5 * q, 0.5 + np.cos(a) * 0.5 * q], -1) for q in (0.0, 1.0)]), PANE, K_GLOW)
        if m.lod < 2:
            m.tube([(math.sin(b) * w / 2, math.cos(b) * w / 2, 0.016) for b in a], frame * 1.25, TIMBER, seg(m, 7, 5, 3), caps=None, lump=0.12, seed=seed)
    else:
        x = A([-w / 2, w / 2])
        m.grid(A([np.stack([x, x * 0 - h / 2, x * 0 + 0.010], -1), np.stack([x, x * 0 + h / 2, x * 0 + 0.010], -1)]), A([[(0, 0), (1, 0)], [(0, 1), (1, 1)]]), PANE, K_GLOW)
        if m.lod < 2:
            for s in (-1, 1):
                m.box((frame * 2, h + frame * 3, 0.034), TIMBER if s > 0 else TIMBER2, (s * (w / 2 + frame * 0.6), 0, 0.012), seed=seed + s, wob=0.004)
                m.box((w + frame * 5.5, frame * (2.3 if s < 0 else 1.9), 0.046), TIMBER, (0, s * (h / 2 + frame * 0.8), 0.016), seed=seed + s + 3, wob=0.004)
    if bars and m.lod == 0:
        m.box((0.011, h, 0.012), TIMBER2, (0, 0, 0.016), seed=seed)
        m.box((w, 0.011, 0.012), TIMBER2, (0, 0, 0.017), seed=seed + 1)


def awning(m, w, out, drop, seed=0, *, scallops=5, y=0.0, z=0.02):
    """A dyed cloth hung out over a door or a window: along the wall at the origin, falling towards +z, its hem cut in tongues."""
    nu, nv = seg(m, scallops * 4, scallops * 2, 2), seg(m, 4, 2, 1)
    u, v = np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1)[:, None]
    tongue = np.abs(((u * scallops) % 1) - 0.5) * 2 if m.lod < 2 else u * 0
    sag = np.sin(u * math.pi * 3 + seed) * 0.008
    P = np.stack(np.broadcast_arrays((u - 0.5) * w * (1 + 0.05 * v), y - drop * v ** 1.5 - np.where(v > 0.99, (1 - tongue) * 0.028, 0) + sag * v, z + out * np.sin(v * 1.35) + 0.007 * np.sin(u * 21 + seed) * v), -1)
    uv = np.stack(np.broadcast_arrays(u * w * 4, -v * (out + drop) * 4), -1)
    m.grid(P[::-1], uv[::-1], DYE, K_CLOTH, 1, 75)
    m.grid(P[::-1], uv[::-1], "#9a9a9a", K_CLOTH, 1, 75, flip=True)


def drape(m, w, h, z=0.03, side=1, col=DYE, tint=1, seed=0, tie=0.62):
    """A curtain gathered to one side and tied with cord, hanging from y = h."""
    nu, nv = seg(m, 14, 6, 2), seg(m, 10, 4, 2)
    u, v = np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1)[:, None]
    y = 1 - v
    pinch = np.exp(-(((v - tie) / 0.13) ** 2))
    wide = w * np.where(v < tie, 1 - 0.72 * np.clip(v / tie, 0, 1) ** 1.6, 0.28 + 0.24 * np.clip((v - tie) / (1 - tie), 0, 1) ** 0.7)
    x = side * (w / 2 - u * wide)
    fold = np.sin(u * 17 + v * 3 + seed) * (0.011 + 0.007 * v) * (1 - 0.6 * pinch)
    hem = np.where(v > 0.99, 0.012 * np.sin(u * 23 + seed), 0)
    P = np.stack(np.broadcast_arrays(x, y * h + hem, z + 0.014 + fold), -1)[::-1]
    uv = np.stack(np.broadcast_arrays(u * w * 4, y * h * 4), -1)[::-1]
    for fl in (False, True):
        m.grid(P, uv, A(rgb(col)) * (0.7 if fl ^ (side > 0) ^ True else 1), K_CLOTH, tint, 80, flip=(side > 0) ^ fl)
    if m.lod == 0:
        c = A([side * (w / 2 - w * 0.14), h * (1 - tie), z + 0.018])
        lash(m, c, (0, 1, 0), w * 0.115, 2, seed, 0.006)
        m.tube([c + [0, -0.01, w * 0.13], c + [0.004, -0.07, w * 0.14]], [0.006, 0.013], CORD, 6, K_STRAW, caps="round")


def step(m, w, d, y, z, seed=0, n=3):
    """A low step of split planks."""
    k = n if m.lod == 0 else 1
    for i in range(k):
        m.box((w * (1 + 0.03 * (i % 2)), 0.032, d / k * 0.95), ("#8f6540", "#7c5636", "#9d7249")[i % 3], (0, y, z + (i + 0.5) / k * d - d / 2), seed=seed + i, wob=0.004)
    if m.lod == 0:
        for s in (-1, 1):
            m.box((0.03, max(y, 0.03), d * 0.9), TIMBER2, (s * w * 0.42, y / 2 - 0.01, z), seed=seed + 5)


def crown(m, x, y, z, r, seed=0, col="#e6ba6a"):
    """Straw gathered to a rounded point over the hole at the top of a roof."""
    m.lathe([(r * 1.15, -0.035), (r * 1.18, 0.0), (r * 0.95, 0.032), (r * 0.55, 0.055), (0, 0.066)], col, seg(m, 16, 9, 6), K_STRAW, lump=0.012, seed=seed, warp=lambda P: P + [x, y, z])


def topknot(m, x, y, z, r, seed=0, L=0.10, n=26, pal=THATCH):
    """Loose ends of straw standing up where the thatch is gathered."""
    n = seg(m, n, n // 2, 0)
    if not n:
        return
    R = np.random.default_rng(seed)
    a, e = R.uniform(0, TAU, n), R.uniform(0.15, 1.1, n)
    d = np.stack([np.sin(a) * np.sin(e), np.cos(e), np.cos(a) * np.sin(e)], 1)
    N = np.stack([np.sin(a) * np.cos(e), np.sin(e) * 0.6 + 0.2, np.cos(a) * np.cos(e)], 1)
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    p = A([x, y, z]) + np.stack([np.sin(a) * r, a * 0, np.cos(a) * r], 1) * R.uniform(0.2, 1, n)[:, None]
    for f in (1, -1):
        blades(m, p, d, N * f, 0.009 if m.lod == 0 else 0.02, L * R.uniform(0.6, 1.2, n), mix(pal[1], pal[0], R.random(n)), droop=0.1, seed=seed, lit=N * 0.5 + A([0, 0.6, 0]))


# ---- what is under the straw ----

def straw(m):
    """Everything thatched in a model, for a ray to be cast at."""
    from mathutils.bvhtree import BVHTree
    V, F, at = [], [], 0
    for p in m.parts:
        if p[4] == K_STRAW:
            V.append(p[0])
            F.append(p[1] + at)
            at += len(p[0])
    V, F = np.concatenate(V), np.concatenate(F)
    return V, BVHTree.FromPolygons(V.tolist(), F.tolist())


def closed(m):
    """Carry the walls on up to the straw above them, or from low down you look in under the eaves and out at the sky behind."""
    if not m.tops:
        return m
    tree = straw(m)[1]
    for P in m.tops:
        up = np.zeros(len(P))
        for i, p in enumerate(P):
            hit = tree.ray_cast((float(p[0]), float(p[1]) - 0.01, float(p[2])), (0.0, 1.0, 0.0), 0.6)[0]
            up[i] = 0 if hit is None else max(0.0, hit[1] - p[1])
        near = np.stack([np.roll(up, k) for k in (-1, 0, 1)])
        up = np.where(up == 0, np.median(near, 0), up) + 0.008
        t = A([0.0, 0.5, 1.0] if m.lod < 2 else [0.0, 1.0])[:, None]
        Q = P[None] + np.stack([up * 0, up, up * 0], -1)[None] * t[..., None] - A([0, 0.03, 0]) * (1 - t[..., None])
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
        uv = np.stack(np.broadcast_arrays(L * 2, t * up * 2), -1)
        m.grid(Q, uv, "#a48c68", K_DAUB, 0, 60)
        if np.linalg.norm(P[0] - P[-1]) > 0.1:  # a wall that stops short leaves the front open, so its inside shows too
            into = np.stack([-np.gradient(P[:, 2]), P[:, 0] * 0, np.gradient(P[:, 0])], -1)
            into /= np.maximum(np.linalg.norm(into, axis=1), 1e-6)[:, None]
            side = -np.sign(np.sum(into * (P - P.mean(0)))) or 1.0
            m.grid(Q + into[None] * side * 0.022, uv, "#a08053", K_DAUB, 0, 60, flip=True)
    return m


def rafters(src, lod, ridge=None):
    """The poles that carry the thatch of `src`, for the game to show before the straw goes on and after it comes off.
    They follow the roof just under its straw: out from the middle all round, or, where there is a ridge along `ridge`
    ('x' or 'z'), over it from side to side. Laths tie them together."""
    V, tree = straw(src)

    def top(x, z):
        hit = tree.ray_cast((float(x), 9.0, float(z)), (0.0, -1.0, 0.0))[0]
        return None if hit is None else hit[1]
    crown = V[V[:, 1] > V[:, 1].max() - 0.5]
    cx, cz = (crown[:, 0].min() + crown[:, 0].max()) / 2, (crown[:, 2].min() + crown[:, 2].max()) / 2
    reach = max(np.ptp(V[:, 0]), np.ptp(V[:, 2])) / 2 + 0.2
    m = Model(lod)

    def run(x, z, dx, dz):
        """From (x, z) down the roof to its eave: points under the straw, evenly spaced."""
        P, last = [], None
        for r in np.arange(0.0, reach, 0.02):
            y = top(x + dx * r, z + dz * r)
            if last is not None and r < 0.3 and (y is None or y < last - 0.2):
                P, last = [], None  # that was only a knot or a collar on the very top
            if y is None or (last is not None and y < last - 0.30):
                if P:
                    break
                continue
            last = y if last is None else min(last, y)
            P.append((x + dx * r, last - 0.075, z + dz * r))
        if len(P) < 5:
            return None
        P = A(P)
        for _ in range(12):
            P[1:-1, 1] = (P[:-2, 1] + 2 * P[1:-1, 1] + P[2:, 1]) / 4
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
        t = np.linspace(0, L[-1] * 0.97, 9 if lod < 2 else 5)
        return np.stack([np.interp(t, L, P[:, i]) for i in range(3)], 1)
    rows = []
    if ridge is None:
        n = 14 if lod < 2 else 8
        rows.append([run(cx, cz, math.sin(a), math.cos(a)) for a in np.linspace(0, TAU, n + 1)])
    else:
        along = 2 if ridge == "z" else 0
        mid = V[:, along]
        n = max(5, round(np.ptp(mid) / (0.24 if lod < 2 else 0.45)))
        for s in (-1, 1):
            at_ = np.linspace(mid.min() + 0.08, mid.max() - 0.08, n)
            rows.append([run(cx, q, s, 0) if ridge == "z" else run(q, cz, 0, s) for q in at_])
    for row in rows:
        for i, P in enumerate(row[:-1] if ridge is None else row):
            if P is not None:
                m.tube(P, 0.021, "#b48a55" if i % 3 else "#a1763f", seg(m, 6, 5, 3), caps="flat", lump=0.10, seed=i)
        for j in ((1, 3, 5, 7) if lod < 2 else (2, 4)):
            for p, q in zip(row[:-1], row[1:]):
                if p is not None and q is not None and np.linalg.norm(p[j] - q[j]) < 1.0:
                    m.tube([p[j] + [0, 0.02, 0], q[j] + [0, 0.02, 0]], 0.013, "#c79c63", seg(m, 5, 4, 3), caps=None)
    m.meta = dict(smoke=None, fire=None, r=src.meta["r"], h=src.meta["h"], low=round(float(min(p[0][:, 1].min() for p in m.parts)), 3))
    return m
