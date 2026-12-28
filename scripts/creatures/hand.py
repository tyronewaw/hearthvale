"""The god hand, sculpted: bones, tendons, pads and nails in clay, with creases, veins and fingerprints
drawn on top as a relief map.

It lies open and flat, palm down, fingers toward -z, thumb at -x (a right hand). src/render/hand.ts
gives it a skeleton from the rig written here, and poses it.

usage: python scripts/creatures/hand.py [--preview]
Writes src/assets/hand/hand.bin (the skin, then nails and bracelet, then a light copy for shadows),
hand.json (joints and rest directions) and hand.webp (relief: the back of the hand on the left half,
the palm on the right; red and green are slopes along x and z, blue is how deep a crease is).
"""
from __future__ import annotations

import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from sculpt import Paint, Sculpt, _v, d_ball, d_limb, pack  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
OUT = os.path.join(ROOT, "src", "assets", "hand")
UP = _v((0, 1, 0))


class Digit:
    """A finger or thumb: where it starts, which way it points, which way its back faces."""

    def __init__(self, at, yaw, lens, r0, r1, pitch=0.0, roll=0.0):
        self.at, self.lens, self.r0, self.r1 = _v(at), lens, r0, r1
        cy, sy, cp, sp = math.cos(yaw), math.sin(yaw), math.cos(pitch), math.sin(pitch)
        ax = _v((-sy * cp, -sp, -cy * cp))
        side = np.cross(ax, UP)
        side /= np.linalg.norm(side)
        up = np.cross(side, ax)
        # roll turns the back of the digit toward -x
        self.up = up * math.cos(roll) - side * math.sin(roll)
        self.ax, self.side = ax, np.cross(ax, self.up)
        self.R = np.stack([self.side, self.up, self.ax], 1)  # columns: the digit's own axes
        self.L = sum(lens)
        self.ends = np.cumsum([0, *lens])

    def p(self, t, u=0.0, s=0.0):
        """A point t along, u toward the back and s to the side."""
        return self.at + self.ax * t + self.up * u + self.side * s

    def r(self, t):
        return self.r0 + (self.r1 - self.r0) * min(1, max(0, t / self.L))

    def quat(self):
        """Rest turn of the first bone, whose own axes are x side, y up, -z along."""
        m = np.stack([self.side, self.up, -self.ax], 1)
        w = math.sqrt(max(0, 1 + m[0, 0] + m[1, 1] + m[2, 2])) / 2
        return [(m[2, 1] - m[1, 2]) / (4 * w), (m[0, 2] - m[2, 0]) / (4 * w), (m[1, 0] - m[0, 1]) / (4 * w), w]


FINGERS = [Digit((-0.166, 0.014, -0.205), 0.13, (0.2, 0.128, 0.104), 0.055, 0.043),
           Digit((-0.055, 0.028, -0.236), 0.035, (0.222, 0.148, 0.108), 0.057, 0.044),
           Digit((0.056, 0.02, -0.22), -0.065, (0.206, 0.138, 0.106), 0.054, 0.042),
           Digit((0.154, -0.006, -0.17), -0.19, (0.156, 0.104, 0.09), 0.046, 0.036)]
THUMB = Digit((-0.092, -0.04, 0.135), 0.66, (0.165, 0.142, 0.118), 0.066, 0.05, pitch=0.05, roll=0.72)
DIGITS = [*FINGERS, THUMB]


def ball(S, c, r, R=None, k=0.03, op="+"):
    c, r = _v(c), _v(r)
    ext = np.abs(R) @ r if R is not None else r
    S._add(lambda p: d_ball(p, c, r, R), c - ext, c + ext, "wrist", k, op)


def finger(S, D: Digit, thumb=False):
    n = len(D.lens)
    first = 1 if thumb else 0  # the thumb's first bone is inside the palm
    for i in range(n):
        a, b = D.ends[i], D.ends[i + 1]
        ra, rb, ln = D.r(a), D.r(b), b - a
        if thumb and i == 0:
            S.limb(D.p(a), D.p(b), 0.07, 0.058, "wrist", 0.05)
            continue
        if i < n - 1:
            # shaft with a waist, and the flesh under it
            S.limb(D.p(a), D.p(a + ln * 0.5, -0.002), ra * 0.98, (ra + rb) / 2 * 0.90, "wrist", 0.02)
            S.limb(D.p(a + ln * 0.5, -0.002), D.p(b), (ra + rb) / 2 * 0.90, rb * 0.95, "wrist", 0.006)
            ball(S, D.p(a + ln * (0.62 if i == 0 else 0.5), -ra * 0.30), (ra * 0.84, ra * 0.76, ln * (0.36 if i == 0 else 0.42)), D.R, 0.022)
            # the bony knuckle at its end, broad and a little flat on top
            ball(S, D.p(b, rb * 0.14), (rb * 1.04, rb * 0.90, rb * 1.02), D.R, 0.02)
        else:
            tip = D.r1
            S.limb(D.p(a), D.p(a + ln * 0.45, -0.001), ra * 0.96, tip * 0.99, "wrist", 0.014)
            S.limb(D.p(a + ln * 0.45, -0.001), D.p(b - tip * 0.92, -0.002), tip * 0.99, tip * 0.93, "wrist", 0.006)
            ball(S, D.p(a + ln * 0.56, -tip * 0.24), (tip * 0.94, tip * 0.80, ln * 0.42), D.R, 0.02)  # the pulp
            # a flat bed for the nail, sunk into the tip
            nl = nail_frame(D)
            ball(S, nl["c"] + D.up * 0.0035, (nl["w"] * 1.10, 0.0105, nl["l"] * 1.07), nl["R"], 0.008, "-")
    if not thumb:
        b = D.ends[0]
        ball(S, D.p(b - 0.004, D.r0 * 0.20), (D.r0 * 1.0, D.r0 * 0.96, D.r0 * 1.15), D.R, 0.03)
    else:
        b = D.ends[first]
        ball(S, D.p(b, 0.014), (0.056, 0.052, 0.06), D.R, 0.025)


def nail_frame(D: Digit):
    """Where the nail lies: its middle, half width and length, and its own axes (tipped down a little)."""
    tip, tilt = D.r1, 0.10
    ax = D.ax * math.cos(tilt) - D.up * math.sin(tilt)
    up = D.up * math.cos(tilt) + D.ax * math.sin(tilt)
    return {"c": D.p(D.L - tip * 0.93, tip * 0.80), "w": tip * 0.72, "l": tip * 0.92, "R": np.stack([D.side, up, ax], 1), "up": up, "ax": ax}


def flesh() -> Sculpt:
    S = Sculpt()
    S.joint("wrist", (0, 0, 0.3))
    # the slab of the palm, and a metacarpal to every knuckle
    ball(S, (0.0, -0.02, 0.04), (0.185, 0.062, 0.25), k=0.04)
    for D in FINGERS:
        x, y, z = D.at
        S.limb((x * 0.40, 0.006, 0.26), (x * 0.76, y * 0.8 - 0.002, z * 0.35 + 0.02), 0.056, 0.055, "wrist", 0.05)
        S.limb((x * 0.76, y * 0.8 - 0.002, z * 0.35 + 0.02), D.at, 0.055, D.r0 * 0.98, "wrist", 0.02)
    for D in FINGERS:
        finger(S, D)
    finger(S, THUMB, True)
    # webs between the fingers, with the pads of the palm under them
    for A, B in zip(FINGERS, FINGERS[1:]):
        m = (A.p(0.052) + B.p(0.052)) / 2
        S.limb(A.p(0.045, -0.012), B.p(0.045, -0.012), 0.026, 0.026, "wrist", 0.034)
        ball(S, (m[0], m[1] - 0.045, m[2] + 0.025), (0.04, 0.03, 0.045), k=0.035)
    # the ball of the thumb, the heel of the hand, and the muscle between thumb and finger
    a, b = _v((-0.062, -0.052, 0.20)), THUMB.p(0.13, -0.012)
    m, d = (a + b) / 2, b - a
    ax = d / np.linalg.norm(d)
    sd = np.cross(ax, UP)
    sd /= np.linalg.norm(sd)
    ball(S, m + _v((0.01, -0.012, 0)), (0.076, 0.062, np.linalg.norm(d) * 0.66), np.stack([sd, np.cross(sd, ax), ax], 1), 0.05)
    ball(S, (0.128, -0.046, 0.115), (0.062, 0.058, 0.145), k=0.05)
    S.limb(THUMB.p(0.10, 0.0), FINGERS[0].p(-0.045, -0.02), 0.032, 0.026, "wrist", 0.075)
    ball(S, (-0.168, 0.004, -0.045), (0.036, 0.042, 0.10), k=0.045)
    # the hollow of the palm, and the valleys between the knuckles
    ball(S, (0.012, -0.128, -0.03), (0.10, 0.055, 0.15), k=0.06, op="-")
    for A, B in zip(FINGERS, FINGERS[1:]):
        c = (A.at + B.at) / 2
        ball(S, (c[0], c[1] + 0.074, c[2] + 0.028), (0.017, 0.028, 0.075), k=0.032, op="-")
    # tendons fanning over the back
    for D in FINGERS:
        x, y, z = D.at
        S.limb((x, y + D.r0 * 0.93, z + 0.045), (x * 0.62, y + 0.052, 0.06), 0.0115, 0.010, "wrist", 0.034)
        S.limb((x * 0.62, y + 0.052, 0.06), (x * 0.34, 0.052, 0.21), 0.010, 0.006, "wrist", 0.034)
    # and to the thumb: the two that make the hollow at its root
    S.limb(THUMB.p(0.15, 0.058), (-0.052, 0.036, 0.27), 0.010, 0.010, "wrist", 0.03)
    # wrist and forearm, an oval that rises toward the viewer
    for s in (-1, 1):
        S.limb((s * 0.040, 0.004, 0.23), (s * 0.036, 0.018, 0.34), 0.062, 0.058, "wrist", 0.05)
        S.limb((s * 0.036, 0.018, 0.34), (s * 0.046, 0.058, 0.56), 0.058, 0.076, "wrist", 0.02)
        S.limb((s * 0.046, 0.058, 0.56), (s * 0.050, 0.115, 0.86), 0.076, 0.088, "wrist", 0.02)
        S.limb((s * 0.050, 0.115, 0.86), (s * 0.052, 0.205, 1.32), 0.088, 0.094, "wrist", 0.02)
    ball(S, (0.070, 0.052, 0.335), (0.026, 0.022, 0.034), k=0.03)  # the bone at the outer wrist
    for x in (-0.018, 0.014):
        S.limb((x, -0.052, 0.24), (x, -0.036, 0.40), 0.012, 0.012, "wrist", 0.03)
    return S


def nails() -> list[Sculpt]:
    out = []
    for D in DIGITS:
        S, nl = Sculpt(), nail_frame(D)
        S.joint("wrist", (0, 0, 0))
        # a curved plate: a flat ellipsoid with a second scooped out from under it
        c = nl["c"]
        ball(S, c - nl["up"] * 0.0125, (nl["w"] * 1.02, 0.0190, nl["l"] * 1.0), nl["R"], 0.001)
        ball(S, c - nl["up"] * 0.022, (nl["w"] * 0.96, 0.0150, nl["l"] * 1.4), nl["R"], 0.003, "-")
        out.append(S)
    return out


BAND_AT, BAND_TILT = _v((0, 0.0405, 0.445)), 0.17


def band_frame():
    c, s = math.cos(BAND_TILT), math.sin(BAND_TILT)
    ax = _v((0, s, c))  # along the forearm
    return np.stack([_v((1, 0, 0)), np.cross(ax, _v((1, 0, 0))), ax], 1)


def oval(p, a, b, t, w, z0=0.0, rnd=0.003):
    """An oval ring of thickness t and half width w round the forearm."""
    q = (p - BAND_AT) @ band_frame()
    e = np.stack([q[..., 0] / a, q[..., 1] / b], -1)
    k0 = np.linalg.norm(e, axis=-1)
    k1 = np.sqrt((q[..., 0] / a ** 2) ** 2 + (q[..., 1] / b ** 2) ** 2)
    r = k0 * (k0 - 1) / np.maximum(k1, 1e-9)
    dx, dz = np.abs(r) - t + rnd, np.abs(q[..., 2] - z0) - w + rnd
    return np.hypot(np.maximum(dx, 0), np.maximum(dz, 0)) + np.minimum(np.maximum(dx, dz), 0) - rnd


BAND_A, BAND_B = 0.115, 0.079


def on_band(a, z=0.0, out=0.0):
    R = band_frame()
    return BAND_AT + R @ _v((math.cos(a) * (BAND_A + out), math.sin(a) * (BAND_B + out), z))


def bracelet() -> list[tuple[Sculpt, str, str, int]]:
    """Gold, then its stones: (clay, colour, kind, triangles)."""
    G = Sculpt()
    G.joint("wrist", (0, 0, 0))
    lo, hi = BAND_AT - _v((0.15, 0.13, 0.08)), BAND_AT + _v((0.15, 0.13, 0.08))
    G._add(lambda p: oval(p, BAND_A, BAND_B, 0.0055, 0.036), lo, hi, "wrist", 0.002, "+")
    for z in (-0.036, 0.036):
        G._add(lambda p, z=z: oval(p, BAND_A + 0.003, BAND_B + 0.003, 0.0085, 0.0075, z, 0.007), lo, hi, "wrist", 0.004, "+")
    # a row of rays beaten up round the middle, and a raised collar for each stone
    for i in range(36):
        a = i / 36 * math.tau
        G.limb(on_band(a, -0.021, 0.0035), on_band(a, 0.021, 0.0035), 0.0034, 0.0034, "wrist", 0.003)
    for a, r in STONES:
        ball(G, on_band(a, 0, 0.004), (r * 1.42,) * 3, k=0.004)
    J = Sculpt()
    J.joint("wrist", (0, 0, 0))
    for a, r in STONES:
        ball(J, on_band(a, 0, 0.0105), (r * 1.12,) * 3, k=0.001)
    return [(G, "#d8982a", "metal", 5200), (J, "#1f5cc4", "wet", 900)]


STONES = [(math.pi / 2, 0.0175), (math.pi / 2 - 0.62, 0.0115), (math.pi / 2 + 0.62, 0.0115), (math.pi / 2 - 1.15, 0.009), (math.pi / 2 + 1.15, 0.009)]


# ---- skeleton ----
def ease(x):
    t = np.clip(x, 0, 1)
    return t * t * (3 - 2 * t)


def weigh(p, f):
    """Bone 0 is the wrist; each digit then has, for every joint, a half bone (which turns half as far, so
    a bent knuckle keeps its bulk) and a whole one. Weights follow each digit's length, then soften."""
    from scipy.sparse import coo_matrix, diags
    nb = 1 + sum(2 * len(D.lens) for D in DIGITS)
    W = np.zeros((len(p), nb))
    best, who = np.full(len(p), 9.0), np.zeros(len(p), int)
    for i, D in enumerate(DIGITS):
        d = d_limb(p, D.p(0.02 if i < 4 else 0.08), D.p(D.L), D.r0, D.r1)
        m = d < best
        best[m], who[m] = d[m], i
    base = 1
    for i, D in enumerate(DIGITS):
        q = p - D.at
        t = q @ D.ax
        m = who == i
        w = np.zeros((len(p), 1 + 2 * len(D.lens)))
        w[:, 0] = 1
        for j, a in enumerate(D.ends[:-1]):
            h = (0.075 if i == 4 else 0.058) if j == 0 else 0.026 if j == len(D.lens) - 1 else 0.036
            u = (t - a - (0.008 if j == 0 else 0)) / h
            if j == 0 and i < 4:  # on the palm side a finger's base stays with the palm a little longer
                u = u - 0.55 * ease(-(q @ D.up) / 0.05)
            into, past = ease(u + 1), ease(u)
            prev = 0 if j == 0 else 2 * j
            moving = w[:, prev] * into
            w[:, prev] -= moving
            w[:, 1 + 2 * j] = moving * (1 - past)
            w[:, 2 + 2 * j] = moving * past
        if i == 4:  # the thumb's root moves the ball of the thumb, and fades across the palm
            far = ease((np.abs(q @ D.side) - 0.05) / 0.09)
            for c in range(1, w.shape[1]):
                w[:, 0] += w[:, c] * far
                w[:, c] *= 1 - far
        W[m, 0] = w[m, 0]
        W[np.ix_(m, range(base, base + 2 * len(D.lens)))] = w[m, 1:]
        base += 2 * len(D.lens)
    # soften over the skin, so nothing tears where one digit's reach meets another's
    e = np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]
    A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(len(p),) * 2).tocsr()
    A = diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
    for _ in range(3):
        W = W * 0.4 + (A @ W) * 0.6
    order = np.argsort(-W, axis=1)[:, :4]
    top = np.take_along_axis(W, order, 1)
    top[top < 0.01] = 0
    return order, top / top.sum(1, keepdims=True)


def rigid(p, bone):
    bi = np.zeros((len(p), 4), int)
    bi[:, 0] = bone
    bw = np.zeros((len(p), 4))
    bw[:, 0] = 1
    return bi, bw


# ---- paint ----
def paint_skin(S, p, n, ao):
    P = Paint(p, n)
    P.colour(1, "#d99a70")
    palm = ease(-n[:, 1] * 1.6 + 0.2)
    P.colour(palm, "#eeb092", 0.9)
    P.colour(P.noise(9, 1) * (1 - palm), "#c98558", 0.35)
    P.colour(P.noise(22, 2), "#e8a986", 0.22)
    for i, D in enumerate(DIGITS):
        for j, a in enumerate(D.ends[1:-1] if i == 4 else D.ends[:-1]):
            P.colour(P.ball(D.p(a, D.r(a) * 0.7), (D.r(a) * 0.95, D.r(a) * 0.8, D.r(a) * 0.95), 0.03) * (1 - palm), "#c86a4c", 0.42)
        P.colour(P.ball(D.p(D.L - 0.012, -0.012), (D.r1 * 1.3,) * 3, 0.05), "#dc7a62", 0.55)
        nl = nail_frame(D)
        P.colour(P.ball(nl["c"], (nl["w"] * 1.3, 0.02, nl["l"] * 1.3), 0.01), "#cf7a60", 0.5)
    for c, r in (((0.128, -0.1, 0.10), (0.05, 0.05, 0.12)), ((-0.12, -0.11, 0.10), (0.06, 0.05, 0.11)), ((-0.1, -0.05, -0.22), (0.12, 0.04, 0.03)), ((0.08, -0.05, -0.21), (0.10, 0.04, 0.03))):
        P.colour(P.ball(c, r, 0.04) * palm, "#dd8068", 0.4)
    P.sheen(1, 0.3)
    return P


def paint_nail(D, p, n):
    P, nl = Paint(p, n), nail_frame(D)
    q = p - nl["c"]
    t, s = q @ nl["ax"] / nl["l"], q @ nl["R"][:, 0] / nl["w"]
    P.colour(1, "#eeb7a0")
    P.colour(ease((-0.52 - t + 0.35 * s * s * -1) / 0.12), "#f7dccd", 0.8)  # the pale moon at its root
    P.colour(ease((t - 0.74 + 0.16 * s * s) / 0.05), "#f6e6d6", 0.85)  # and the free edge
    P.made(1, "wet")
    return P


def mesh_of(p, f, n, ao, P, bi, bw):
    return dict(p=p, f=f, n=n, ao=ao, rgb=P.rgb, fur=P.fur, comb=P.comb, kind=P.kind, bi=bi, bw=bw)


def join(ms):
    out = {k: np.concatenate([m[k] for m in ms]) for k in ms[0] if k != "f"}
    at, fs = 0, []
    for m in ms:
        fs.append(m["f"] + at)
        at += len(m["p"])
    out["f"] = np.concatenate(fs)
    return out


# ---- the relief: creases, wrinkles, veins and prints, drawn flat over the hand's back and palm ----
X0, X1, Z0, Z1, PX = -0.46, 0.30, -0.78, 0.46, 0.00115


def relief(path):
    from PIL import Image
    from scipy.ndimage import gaussian_filter
    from scipy.spatial import cKDTree
    rng = np.random.default_rng(7)
    w, h = int(round((X1 - X0) / PX)), int(round((Z1 - Z0) / PX))
    X, Z = np.meshgrid(X0 + (np.arange(w) + 0.5) * PX, Z0 + (np.arange(h) + 0.5) * PX)

    def noise(scale, seed):
        g = np.random.default_rng(seed).normal(size=X.shape)
        a = gaussian_filter(g, scale / PX, mode="reflect")
        return a / a.std()
    warpx, warpz = noise(0.02, 1) * 0.0022, noise(0.02, 2) * 0.0022

    def line(H, pts, width, depth, taper=True, wob=1.0):
        """Draw a groove (depth > 0) or a ridge (depth < 0) along a smooth curve."""
        pts = np.asarray(pts, float)
        # a finely sampled Catmull-Rom curve through the points
        P = np.r_[[2 * pts[0] - pts[1]], pts, [2 * pts[-1] - pts[-2]]]
        out = []
        for a, b, c, d in zip(P, P[1:], P[2:], P[3:]):
            t = np.linspace(0, 1, 60, endpoint=False)[:, None]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
        C = np.concatenate([*out, [pts[-1]]])
        lo, hi = C.min(0) - width * 5, C.max(0) + width * 5
        i0, i1 = np.clip(((np.array([lo[0], hi[0]]) - X0) / PX).astype(int), 0, w)
        j0, j1 = np.clip(((np.array([lo[1], hi[1]]) - Z0) / PX).astype(int), 0, h)
        if i1 <= i0 or j1 <= j0:
            return
        s = np.s_[j0:j1, i0:i1]
        q = np.stack([X[s] + warpx[s] * wob, Z[s] + warpz[s] * wob], -1)
        d, k = cKDTree(C).query(q.reshape(-1, 2), distance_upper_bound=width * 5)
        d, k = d.reshape(q.shape[:2]), np.minimum(k.reshape(q.shape[:2]), len(C) - 1)
        t = k / (len(C) - 1)
        amp = np.clip(np.minimum(t, 1 - t) * 5, 0, 1) ** 0.7 if taper else 1.0
        H[s] -= np.where(np.isfinite(d), depth * amp * np.exp(-(np.minimum(d, 9) / width) ** 2), 0)

    def across(H, D, t, half, width, depth, bow=0.0, n=5, jitter=0.0012):
        """A crease across a digit at distance t along it, bowed toward the tip by `bow`."""
        s = np.linspace(-half, half, n)
        pts = [D.p(t + bow * (1 - (x / half) ** 2) + rng.normal() * jitter, 0, x)[[0, 2]] for x in s]
        line(H, pts, width, depth, wob=0.6)

    def cells(size, seed, squash=1.0):
        """Fine creases between little plates of skin."""
        g = np.random.default_rng(seed)
        n = int((X1 - X0) * (Z1 - Z0) / size ** 2)
        pts = np.c_[g.uniform(X0, X1, n), g.uniform(Z0, Z1, n) * squash]
        d, _ = cKDTree(pts).query(np.c_[(X + warpx).ravel(), ((Z + warpz) * squash).ravel()], k=2)
        return np.clip((d[:, 1] - d[:, 0]).reshape(X.shape) / size, 0, 1)

    # --- the back
    B = np.zeros(X.shape)
    grain = np.minimum(cells(0.0115, 3, 0.8) / 0.35, 1)
    B += (grain - 1) * 0.00030 + noise(0.0035, 5) * 0.00006
    for i, D in enumerate(DIGITS):
        joints = D.ends[1:-1]
        for j, a in enumerate(joints):
            r = D.r(a)
            last = j == len(joints) - 1
            for o in ((-0.021, -0.009, 0.004, 0.016) if last else (-0.036, -0.025, -0.014, -0.004, 0.006, 0.017, 0.029)):
                o += rng.normal() * 0.0012
                half = r * (1.0 - abs(o) / r * 0.55)
                across(B, D, a + o, half * 0.95, 0.0028, (0.0010 if last else 0.0016) * (1 - abs(o) / 0.06), bow=o * 0.35)
            # the little folds that break up the knuckle
            for _ in range(9):
                t0, s0 = a + rng.normal() * 0.014, rng.normal() * r * 0.35
                line(B, [D.p(t0, 0, s0)[[0, 2]], D.p(t0 + rng.normal() * 0.004 + 0.003, 0, s0 + 0.012)[[0, 2]], D.p(t0 + rng.normal() * 0.006, 0, s0 + 0.024)[[0, 2]]], 0.002, 0.0006)
        if i < 4:
            for o in (-0.02, -0.004, 0.013):
                across(B, D, o, D.r0 * 0.7, 0.0042, 0.0010, bow=0.006)
    # veins, soft and raised, running between the tendons
    for pts, wd in (([(-0.012, 0.27), (-0.028, 0.19), (-0.008, 0.10), (0.004, 0.02), (-0.004, -0.08), (0.0, -0.15)], 0.0085),
                    ([(-0.008, 0.10), (0.05, 0.05), (0.082, -0.03), (0.098, -0.12)], 0.0075),
                    ([(-0.028, 0.19), (-0.085, 0.10), (-0.106, 0.0), (-0.108, -0.10), (-0.112, -0.16)], 0.0085),
                    ([(0.05, 0.05), (0.052, 0.14), (0.07, 0.24), (0.062, 0.33), (0.045, 0.40)], 0.0075),
                    ([(-0.028, 0.19), (-0.045, 0.30), (-0.05, 0.40)], 0.0095)):
        line(B, pts, wd, -0.0044, wob=2.2)
    # skin gathered at the wrist
    for z, d in ((0.262, 0.0014), (0.282, 0.0011)):
        line(B, [(-0.075, z + 0.006), (-0.03, z - 0.002), (0.02, z - 0.002), (0.07, z + 0.006)], 0.004, d)

    # --- the palm
    M = np.zeros(X.shape)
    M += (np.minimum(cells(0.016, 9, 0.6) / 0.25, 1) - 1) * 0.00035 + noise(0.003, 8) * 0.00006
    # prints: ridges that whorl round each fingertip and flow over the palm
    swirl = X * 0.5 + Z + 0.35 * noise(0.05, 11) * 0.03
    near = np.zeros(X.shape)
    for i, D in enumerate(DIGITS):
        c = D.p(D.L - D.r1 * 1.15)[[0, 2]]
        a2, s2 = D.ax[[0, 2]], D.side[[0, 2]]
        u, v = (X - c[0]) * a2[0] + (Z - c[1]) * a2[1], (X - c[0]) * s2[0] + (Z - c[1]) * s2[1]
        rad = np.hypot(u * 0.8 + 0.004, v * 1.15) + 0.0016 * np.arctan2(v, u)
        k = np.exp(-((u / 0.05) ** 2 + (v / 0.045) ** 2) ** 2)
        swirl = swirl * (1 - k) + rad * k
        near = np.maximum(near, k)
    M += np.sin(swirl * math.tau / 0.0066) * 0.00019 * (0.35 + 0.65 * near)
    for i, D in enumerate(DIGITS):
        for j, a in enumerate(D.ends[1:-1]):
            r = D.r(a)
            last = j == len(D.lens) - 2
            for o, d in (((0.0, 0.0042),) if last else ((-0.007, 0.0044), (0.007, 0.0034))):
                across(M, D, a + o, r * 1.15, 0.0036, d, bow=-0.003)
            for _ in range(4):
                across(M, D, a + rng.normal() * 0.022, r * rng.uniform(0.4, 0.8), 0.002, 0.0010, bow=rng.normal() * 0.003)
        if i < 4:
            for o, d in ((0.066, 0.0042), (0.078, 0.0024)):
                across(M, D, o, D.r0 * 1.12, 0.0038, d, bow=0.004)
        for a, b in zip(D.ends, D.ends[1:]):  # fine lines along each pad
            for _ in range(5):
                s0, t0 = rng.normal() * D.r0 * 0.4, a + (b - a) * rng.uniform(0.3, 0.6)
                line(M, [D.p(t0, 0, s0)[[0, 2]], D.p(t0 + 0.016, 0, s0 + rng.normal() * 0.003)[[0, 2]], D.p(t0 + 0.034, 0, s0 + rng.normal() * 0.004)[[0, 2]]], 0.0016, 0.0008)
    # heart, head and life, and the lesser lines
    for pts, wd, d in (([(0.186, -0.075), (0.12, -0.108), (0.04, -0.118), (-0.03, -0.135), (-0.085, -0.18)], 0.0052, 0.0075),
                       ([(-0.185, -0.085), (-0.11, -0.072), (-0.02, -0.045), (0.07, 0.0), (0.135, 0.06)], 0.0050, 0.0070),
                       ([(-0.188, -0.092), (-0.10, -0.066), (-0.036, 0.0), (-0.004, 0.09), (-0.012, 0.18), (-0.032, 0.235)], 0.0055, 0.0085),
                       ([(0.02, -0.12), (0.012, -0.04), (0.022, 0.06), (0.012, 0.16)], 0.0036, 0.0028),
                       ([(0.07, -0.10), (0.082, -0.02), (0.06, 0.05)], 0.0030, 0.0018),
                       ([(-0.02, -0.16), (-0.05, -0.10), (-0.045, -0.04)], 0.0030, 0.0016)):
        line(M, pts, wd, d, wob=1.6)
    for _ in range(46):
        x, z = rng.uniform(-0.15, 0.17), rng.uniform(-0.15, 0.2)
        a, l = rng.uniform(0, math.pi), rng.uniform(0.012, 0.035)
        line(M, [(x, z), (x + math.cos(a) * l, z + math.sin(a) * l * 0.8), (x + math.cos(a + 0.3) * l * 2, z + math.sin(a + 0.3) * l * 1.6)], 0.0018, 0.0009)
    for z, d in ((0.252, 0.0046), (0.274, 0.0040), (0.296, 0.0018)):
        line(M, [(-0.09, z - 0.004), (-0.03, z + 0.004), (0.03, z + 0.004), (0.09, z - 0.006)], 0.0040, d)

    def encode(H):
        H = gaussian_filter(H, 0.7)
        gz, gx = np.gradient(H, PX)
        cav = np.clip((gaussian_filter(H, 0.010 / PX) - H) / 0.004, 0, 1)
        return np.stack([np.clip(gx * 0.5 + 0.5, 0, 1), np.clip(gz * 0.5 + 0.5, 0, 1), cav], -1)
    img = np.concatenate([encode(B), encode(M)], 1)
    im = Image.fromarray((img * 255 + 0.5).astype(np.uint8))
    im.save(path, quality=90, method=6)
    print(f"relief {im.size[0]}×{im.size[1]}, {os.path.getsize(path) // 1024} KB")


def main():
    os.makedirs(OUT, exist_ok=True)
    S = flesh()
    fine, light = S.surface(17000, 2600, res=0.0042)
    made = []
    for (p, f, n), dark in ((fine, True), (light, False)):
        ao = S.occlusion(p, n) if dark else np.ones(len(p))
        bi, bw = weigh(p, f)
        P = paint_skin(S, p, n, ao)
        made.append(mesh_of(p, f, n, ao, P, bi, bw))
    skin, shade = made
    extras = []
    bone = 1
    for D, N in zip(DIGITS, nails()):
        (p, f, n), = N.surface(560, res=0.0016)
        P = paint_nail(D, p, n)
        extras.append(mesh_of(p, f, n, np.ones(len(p)), P, *rigid(p, bone + 2 * len(D.lens) - 1)))
        bone += 2 * len(D.lens)
    for J, col, kind, tris in bracelet():
        (p, f, n), = J.surface(tris, res=0.0021)
        P = Paint(p, n)
        P.colour(1, col)
        P.made(1, kind)
        ao = J.occlusion(p, n) if kind == "metal" else np.ones(len(p))
        extras.append(mesh_of(p, f, n, ao, P, *rigid(p, 0)))
    dress = join(extras)
    none = {k: v[:0] for k, v in shade.items()}
    data = pack(skin, dress) + pack(shade, none)
    open(os.path.join(OUT, "hand.bin"), "wb").write(data)
    r5 = lambda a: [round(float(x), 5) for x in a]
    json.dump({"chains": [{"at": r5(D.at), "rest": r5(D.quat()), "lens": list(D.lens)} for D in DIGITS],
               "map": [X0, X1, Z0, Z1]}, open(os.path.join(OUT, "hand.json"), "w"), separators=(",", ":"))
    print(f"hand: skin {len(skin['f'])}, nails and bracelet {len(dress['f'])}, shadow {len(shade['f'])} triangles, {len(data) // 1024} KB")
    relief(os.path.join(OUT, "hand.webp"))


if __name__ == "__main__":
    main()
