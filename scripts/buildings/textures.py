"""Paints the materials every building is made of: straw, timber, stone, daub, cloth, sawn log ends,
wicker, and the tribe's painted patterns. Each is a square that repeats; the left half of the sheet is
how light it is, the right half how high it stands (the game turns heights into relief).

usage: python scripts/buildings/textures.py     writes src/assets/surfaces.webp
"""
import math

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

S = 512
Y, X = np.mgrid[0:S, 0:S].astype(np.float64)


def fbm(seed, cells, octaves=4, gain=0.55):
    """Tileable smooth noise, about 0..1."""
    out, amp, tot = np.zeros((S, S)), 1.0, 0.0
    for o in range(octaves):
        r = np.random.default_rng(seed * 31 + o)
        cx, cy = (cells if isinstance(cells, tuple) else (cells, cells))
        cx, cy = cx * 2**o, cy * 2**o
        g = r.random((cy, cx))
        v = map_coordinates(g, [Y / S * cy, X / S * cx], order=3, mode="grid-wrap")
        out += v * amp
        tot += amp
        amp *= gain
    return np.clip(out / tot, 0, 1)


def level(a, lo=0.0, hi=1.0):
    p, q = np.percentile(a, [1, 99])
    return np.clip((a - p) / (q - p), 0, 1) * (hi - lo) + lo


class Pile:
    """Strands laid over each other: the highest one at each pixel shows."""

    def __init__(self, base=0.0, tone=0.2):
        self.h = np.full((S, S), base)
        self.v = np.full((S, S), tone)

    def strand(self, pts, w, z, tone, shine=0.35, taper=0.5):
        """A round strand along a polyline (pixels), half-width w, lying at height z."""
        pts = np.asarray(pts, float)
        n = len(pts) - 1
        for i in range(n):
            a, b = pts[i], pts[i + 1]
            lo, hi = np.floor(np.minimum(a, b) - w - 2).astype(int), np.ceil(np.maximum(a, b) + w + 2).astype(int)
            yy, xx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]
            d = b - a
            L2 = max(1e-6, d @ d)
            t = np.clip(((xx - a[0]) * d[0] + (yy - a[1]) * d[1]) / L2, 0, 1)
            nx, ny = xx - a[0] - t * d[0], yy - a[1] - t * d[1]
            dist = np.hypot(nx, ny)
            along = (i + t) / n
            ww = w * (1 - taper * np.abs(along * 2 - 1) ** 3)
            cover = dist < ww
            prof = np.sqrt(np.clip(1 - (dist / np.maximum(ww, 0.3)) ** 2, 0, 1))
            H = z + prof * w * 0.05
            iy, ix = yy % S, xx % S
            up = cover & (H > self.h[iy, ix])
            side = (nx * d[1] - ny * d[0]) / math.sqrt(L2) / max(w, 0.5)  # lit a little from one side
            V = tone * (1 - shine + shine * prof) * (1 + side * 0.10)
            self.h[iy[up], ix[up]] = H[up]
            self.v[iy[up], ix[up]] = V[up]


def straw():
    r = np.random.default_rng(3)
    P = Pile(0, 0.16)
    n = 2600
    for i in range(n):
        x, y = r.random(2) * S
        L, w = r.uniform(70, 190), r.uniform(1.5, 3.1)
        lean, bow = r.normal(0, 0.075), r.normal(0, 5)
        z = i / n
        old = r.random()
        tone = r.uniform(0.5, 0.98) if old > 0.12 else r.uniform(0.24, 0.42)
        pts = [(x + lean * L * t + bow * math.sin(t * math.pi), y + L * t) for t in (0, 0.35, 0.7, 1)]
        P.strand(pts, w, z, tone * (0.72 + 0.28 * z))
    v = P.v * (0.82 + 0.36 * fbm(5, (6, 3), 3))
    return v, level(P.h * 0.9 + 0.1 * P.v)


def wood():
    # rings cut lengthways: long, wandering bands with knots pushing them aside
    r = np.random.default_rng(8)
    warp = (fbm(11, (3, 1), 4) - 0.5) * 60 + (fbm(12, (9, 2), 3) - 0.5) * 16
    x = X + warp
    dark = np.zeros((S, S))
    for _ in range(4):
        cx, cy, rad = r.random() * S, r.random() * S, r.uniform(9, 17)
        dx, dy = (X - cx + S / 2) % S - S / 2, (Y - cy + S / 2) % S - S / 2
        q = (dx / rad) ** 2 + (dy / (rad * 2.2)) ** 2
        x += dx * 1.5 * np.exp(-q * 0.35)
        dark = np.maximum(dark, np.exp(-q * 2.2))
        dark = np.maximum(dark, 0.6 * np.exp(-((np.sqrt(q) - 1.15) ** 2) * 26))
    ring = lambda k, s: 0.5 + 0.5 * np.sin(x / S * math.tau * k + s)
    g = 0.42 * ring(11, 0) ** 2 + 0.34 * ring(23, 1.3) ** 2 + 0.24 * ring(47, 2.1)
    fine = fbm(14, (96, 3), 2)
    crack = np.clip(1 - np.abs(fbm(15, (14, 2), 3) - 0.5) * 34, 0, 1) * (fbm(16, (5, 3), 2) > 0.52)
    h = 0.35 + 0.4 * g + 0.25 * fine - 0.75 * gaussian_filter(crack, 1, mode="wrap") - dark * 0.25
    v = (0.5 + 0.34 * g + 0.22 * (fine - 0.5)) * (1 - 0.62 * crack) * (1 - 0.5 * dark) * (0.82 + 0.36 * fbm(17, (4, 2), 3))
    return v, level(h)


def cells(n, seed):
    """Distance to the nearest and next nearest of n scattered points, and which it was."""
    r = np.random.default_rng(seed)
    pts = r.random((n, 2)) * S
    d1, d2, who = np.full((S, S), 1e9), np.full((S, S), 1e9), np.zeros((S, S), int)
    for i, (px, py) in enumerate(pts):
        d = np.hypot((X - px + S / 2) % S - S / 2, (Y - py + S / 2) % S - S / 2)
        near = d < d1
        d2 = np.where(near, d1, np.minimum(d2, d))
        who = np.where(near, i, who)
        d1 = np.where(near, d, d1)
    return d1, d2, who


def stone():
    r = np.random.default_rng(4)
    # broad chisel facets, each tilted its own way, then grain, pits and a few cracks
    d1, d2, who = cells(46, 21)
    tilt = r.normal(0, 1, (46, 2))
    pts = np.random.default_rng(21).random((46, 2)) * S
    lx, ly = (X - pts[who, 0] + S / 2) % S - S / 2, (Y - pts[who, 1] + S / 2) % S - S / 2
    facet = (lx * tilt[who, 0] + ly * tilt[who, 1]) / 90
    facet = gaussian_filter(facet, 2.5, mode="wrap")
    grain, broad = fbm(31, 40, 3), fbm(32, 5, 4)
    pits = gaussian_filter((np.random.default_rng(6).random((S, S)) > 0.9965).astype(float), 1.8, mode="wrap")
    pits /= pits.max()
    crack = np.clip(1 - np.abs(fbm(33, 5, 5) - 0.5) * 60, 0, 1) * (fbm(34, 3, 2) > 0.5)
    h = 0.5 + facet * 0.35 + (grain - 0.5) * 0.35 + (broad - 0.5) * 0.4 - pits * 0.5 - crack * 0.4
    v = 0.66 + facet * 0.08 + (grain - 0.5) * 0.32 + (broad - 0.5) * 0.45 - pits * 0.28 - crack * 0.34
    return np.clip(v, 0.1, 1), level(h)


def daub():
    r = np.random.default_rng(9)
    base = fbm(41, 4, 4)
    h, v = base * 0.45, 0.72 + (base - 0.5) * 0.3
    # smoothed by hand: overlapping shallow strokes of four fingers
    for _ in range(120):
        x, y, a, L = r.random() * S, r.random() * S, r.normal(0, 0.45), r.uniform(50, 120)
        for f in range(4):
            ox, oy = -math.sin(a) * f * 8, math.cos(a) * f * 8
            t = np.linspace(0, 1, 24)
            px = (x + ox + np.cos(a) * L * t).astype(int) % S
            py = (y + oy + np.sin(a) * L * t + np.sin(t * 3) * 6).astype(int) % S
            np.add.at(h, (py, px), 0.9)
    h = gaussian_filter(h, 3.0, mode="wrap")
    # chopped straw in the mud, and cracks where it dried
    P = Pile(0, 0)
    for i in range(260):
        x, y, a, L = r.random() * S, r.random() * S, r.random() * 7, r.uniform(10, 26)
        P.strand([(x, y), (x + math.cos(a) * L, y + math.sin(a) * L)], r.uniform(1.0, 1.8), 0.5, r.uniform(0.6, 1.0))
    bits = P.v
    d1, d2, _ = cells(34, 77)
    wob = (fbm(43, 12, 3) - 0.5) * 16
    crack = np.clip(1.6 - np.abs(d2 - d1 + wob), 0, 1) * (fbm(44, 4, 2) > 0.56)
    h = level(h) * 0.7 + 0.3 * (P.h > 0) * 0.6 - gaussian_filter(crack, 0.8, mode="wrap") * 0.8 + fbm(45, 60, 2) * 0.12
    v = v + (level(gaussian_filter(h, 2, mode="wrap")) - 0.5) * 0.16 + (bits > 0) * (bits - 0.7) * 0.5 - crack * 0.38 + (fbm(45, 60, 2) - 0.5) * 0.12
    return np.clip(v, 0.1, 1), level(h)


def cloth():
    n = 56
    u, w = X / S * n + (fbm(51, 8, 3) - 0.5) * 0.5, Y / S * n + (fbm(52, 8, 3) - 0.5) * 0.5
    over = (np.floor(u) + np.floor(w)) % 2
    cu, cw = np.abs(np.sin(u * math.pi)), np.abs(np.sin(w * math.pi))
    h = np.where(over > 0, cu ** 0.6 * (0.62 + 0.38 * cw), cw ** 0.6 * (0.62 + 0.38 * cu))
    slub = fbm(53, (4, 70), 2) * 0.5 + fbm(54, (70, 4), 2) * 0.5
    v = 0.62 + 0.26 * h + (slub - 0.5) * 0.5 + (fbm(55, 4, 3) - 0.5) * 0.18
    return np.clip(v, 0, 1), level(h)


def rings():
    """A sawn log end, middle of the square (not repeated)."""
    dx, dy = (X - S / 2) / (S / 2), (Y - S / 2) / (S / 2)
    a, rad = np.arctan2(dy, dx), np.hypot(dx, dy)
    rr = rad * (1 + 0.05 * np.sin(a * 3 + 1) + 0.03 * np.sin(a * 5)) + (fbm(61, 5, 3) - 0.5) * 0.05
    g = 0.5 + 0.5 * np.sin(rr * math.tau * 9)
    v = 0.60 + 0.26 * g - 0.18 * (rr < 0.12) - 0.42 * np.clip((rr - 0.86) * 12, 0, 1) + (fbm(62, 50, 2) - 0.5) * 0.16
    crack = np.zeros((S, S))
    r = np.random.default_rng(2)
    for _ in range(6):
        c, L = r.random() * math.tau, r.uniform(0.45, 0.95)
        off = (a - c + math.pi + (fbm(63, 9, 2) - 0.5) * 0.3) % math.tau - math.pi
        crack = np.maximum(crack, np.clip(1 - np.abs(off) * rad * 60 / np.clip(rad / L, 0.05, 1), 0, 1) * (rad < L) * (rad > 0.05))
    saw = 0.5 + 0.5 * np.sin((X * 0.8 + Y * 0.35) / S * math.tau * 26 + fbm(64, 4, 2) * 5)
    return np.clip(v - crack * 0.4, 0.05, 1), level(0.5 + 0.18 * g + 0.12 * saw - crack * 0.7)


def wicker():
    """Withies woven round upright stakes."""
    rows, stakes = 14, 7
    v, h = np.full((S, S), 0.12), np.zeros((S, S))
    rnd = np.random.default_rng(12)
    st = np.abs(((X / S * stakes) % 1) - 0.5) * 2
    prof = np.sqrt(np.clip(1 - (st / 0.34) ** 2, 0, 1))
    m = prof > 0
    h[m] = 0.35 + 0.25 * prof[m]
    v[m] = 0.55 * (0.5 + 0.5 * prof[m])
    for k in range(rows):
        cy = (k + 0.5) / rows * S + (fbm(70 + k, (6, 1), 2) - 0.5) * 12
        d = (Y - cy + S / 2) % S - S / 2
        w = S / rows * (0.56 + 0.10 * math.sin(k * 2.7))
        pr = np.sqrt(np.clip(1 - (d / w) ** 2, 0, 1))
        wave = np.cos(X / S * math.tau * stakes / 2 + (k % 2) * math.pi)
        H = 0.42 + 0.34 * wave * 0.9 + 0.22 * pr
        up = (pr > 0) & (H > h)
        tone = rnd.uniform(0.62, 0.95)
        streak = fbm(90 + k, (4, 80), 2)
        h[up] = H[up]
        v[up] = (tone * (0.42 + 0.58 * pr) * (0.8 + 0.4 * streak))[up]
    ao = np.clip((gaussian_filter(h, 7, mode="wrap") - h) * 2.2, 0, 0.6)
    return np.clip(v * (1 - ao), 0, 1), level(h)


def pattern():
    """Four bands of brushwork, one above another, each repeating along x: 1 where there's paint."""
    q = S // 4
    m = np.zeros((S, S))
    soft = lambda d, e=1.6: np.clip(0.5 - d / e, 0, 1)
    wob = (fbm(81, 7, 3) - 0.5) * 7
    for row in range(4):
        y = Y - row * q - q / 2 + wob
        a = np.zeros((S, S))
        edge = np.minimum(np.abs(np.abs(y) - q * 0.41) - q * 0.045, 99)
        a = np.maximum(a, soft(edge))
        if row == 0:  # zigzags, one inside the other
            p = S / 8
            tri = np.abs(((X + wob * 0.6) / p % 1) - 0.5) * 2
            for off, th in ((0.0, 0.10), (0.22, 0.05)):
                a = np.maximum(a, soft((np.abs(y / (q * 0.33) - (tri * 1.5 - 0.86) + off) - th * 1.6) * q * 0.2) * (np.abs(y) < q * 0.34))
        elif row == 1:  # suns
            p = S / 4
            lx = ((X + wob * 0.5) % p) - p / 2
            r0, an = np.hypot(lx, y), np.arctan2(y, lx)
            a = np.maximum(a, soft(r0 - q * 0.11))
            a = np.maximum(a, soft(np.abs(r0 - q * 0.17) - q * 0.018))
            ray = np.abs(np.sin(an * 5)) * r0 / 5
            a = np.maximum(a, soft(ray - q * 0.035 * np.clip((q * 0.34 - r0) / (q * 0.13), 0, 1)) * (r0 > q * 0.2) * (r0 < q * 0.34))
            mx = np.abs(np.abs(lx) - p / 2)
            a = np.maximum(a, soft(mx + np.abs(y) - q * 0.10))
        elif row == 2:  # diamonds with an eye
            p = S / 6
            lx = np.abs(((X + wob * 0.5) % p) - p / 2)
            d = lx / (p * 0.46) + np.abs(y) / (q * 0.31)
            a = np.maximum(a, soft((np.abs(d - 0.86) - 0.13) * p * 0.3))
            a = np.maximum(a, soft((d - 0.32) * p * 0.3))
        else:  # rolling waves
            p = S / 6
            for off in (-0.55, 0.0, 0.55):
                a = np.maximum(a, soft(np.abs(y - q * 0.12 * np.sin((X + wob) / p * math.tau) - off * q * 0.36) - q * 0.035) * (np.abs(y) < q * 0.36))
        inside = (Y >= row * q) & (Y < (row + 1) * q)
        m[inside] = a[inside]
    # the brush skips over the rough wall, and old paint flakes
    worn = fbm(82, 26, 3) * 0.6 + fbm(83, 90, 2) * 0.4
    m = m * np.clip((worn - 0.27) * 9, 0, 1) * (0.84 + 0.16 * fbm(84, (5, 60), 2))
    return m, daub()[1]


def main():
    out = []
    for f in (straw, wood, stone, daub, cloth, rings, wicker, pattern):
        v, h = f()
        # every material averages the same lightness, so the model's own colour is what you see
        if f is not pattern:
            v = np.clip(v * 0.56 / v.mean(), 0, 1)
        out.append(np.hstack([v, h]))
        print(f.__name__, round(float(v.mean()), 3), round(float(v.std()), 3))
    a = np.vstack(out)
    # v runs up the texture in the game
    a = np.vstack([a[i * S:(i + 1) * S][::-1] for i in range(len(out))])
    im = Image.fromarray((np.clip(a, 0, 1) * 255).round().astype(np.uint8), "L").convert("RGB")
    im.save("src/assets/surfaces.webp", quality=86, method=6)
    im.save("/tmp/surfaces.png")


if __name__ == "__main__":
    main()
