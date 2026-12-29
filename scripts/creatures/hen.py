"""The hen, from her drawing (design/sheets/chicken1.webp): a pear of a body with a big soft belly, a golden cape, wings
that hang like sleeves and end in hands of long feathers, fluffy bloomers over yellow shanks, and a face that can smile."""
from __future__ import annotations

import math

import numpy as np
from scipy.spatial import cKDTree

from ape import Hand, ball_in, unit
from body import A3, Body, face as face_joints, add, lerp
from sculpt import Paint, Sculpt, d_ball, d_limb

AGE = {1: dict(
    hs=1.34, m=1.0,
    J=dict(hip=(0.092, 0.372, -0.012), knee=(0.100, 0.262, 0.036), ankle=(0.096, 0.128, -0.030), toe=(0.102, 0.026, 0.006),
           spine=(0, 0.455, 0.000), chest=(0, 0.575, 0.012), neck=(0, 0.690, 0.012), head=(0, 0.822, 0.030),
           shoulder=(0.148, 0.640, -0.004), elbow=(0.224, 0.496, -0.030), wrist=(0.250, 0.376, 0.012)),
    hand=0.086, foot=(0.0215, 0.106))}


def c3(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def vary(i, k):
    """No two alike: -1..1."""
    return math.sin(i * 12.9898 + k * 78.233) * 43758.5453 % 1 * 2 - 1


def tinge(h, i, by=0.12):
    return "#" + "".join(f"{int(np.clip(c * 255 * (1 + by * vary(i, 9)), 0, 255)):02x}" for c in c3(h))


class Plumes:
    """The long feathers, each a ribbon of its own that bends with the bones it lies along."""

    def __init__(self, S):
        self.names, self.out = list(S.joints), []

    def add(self, s, base, d, face, L, wide, col, tip, bones, point=0.0, bow=0.0, back=0.0, rows=9, edge=None, arc=0.0):
        """`face` is the way it looks, `bow` bends it towards that and `back` sideways. `arc` curls it round
        in its own plane, by so many radians by its tip. `bones`: (how far along, bone) pairs."""
        M = np.array([s, 1, 1.0])
        d, nn = unit(d), unit(face)
        nn = unit(nn - d * (nn @ d))
        side = np.cross(d, nn)
        q, P, N, C, A_, B = np.array(base, float), [], [], [], [], []
        us = np.linspace(0, 1, rows)
        for j, u in enumerate(us):
            dd = unit(d * math.cos(arc * u ** 1.6) + side * math.sin(arc * u ** 1.6) - nn * bow * u + side * back * u)
            if j:
                q = q + dd * L / (rows - 1)
            sd = unit(np.cross(dd, nn))
            nj = np.cross(sd, dd)
            w = wide * (0.60 + 0.40 * min(1, u * 3))
            for v in (-1, 0, 1):
                P.append((q + sd * v * w * 0.5 - nj * abs(v) * w * 0.17) * M)
                N.append(unit(nj + sd * v * 0.45) * M)
                k = np.clip(u * 0.9 + abs(v) * 0.25 - 0.1, 0, 1)
                own = c3(col) * (1 - k) + c3(tip) * k
                if edge and v:
                    own = own * 0.45 + c3(edge) * 0.55
                C.append(own)
                A_.append(0.70 + 0.30 * min(1, u * 1.8))
                B.append([u, v * 0.98, point])
        f = []
        for j in range(rows - 1):
            for v in range(2):
                a, b, c, e = j * 3 + v, j * 3 + v + 1, j * 3 + v + 3, j * 3 + v + 4
                f += [(a, b, c), (b, e, c)] if s > 0 else [(a, c, b), (b, c, e)]
        n = rows * 3
        end = "" if bones[0][1].startswith("tail") else ("L" if s > 0 else "R")
        at = np.interp(np.repeat(us, 3), [b[0] for b in bones], range(len(bones)))
        ids = [self.names.index(b[1] + end) for b in bones]
        lo = np.minimum(np.floor(at).astype(int), len(ids) - 1)
        up = at - lo
        hi = np.minimum(lo + 1, len(ids) - 1)
        ids = np.array(ids)
        self.out.append(dict(p=np.array(P), n=np.array(N), f=np.array(f), rgb=np.array(C), ao=np.array(A_), fur=np.zeros(n), comb=np.array(B), kind=np.full(n, 7),
                             bi=np.stack([ids[lo], ids[hi], lo * 0, lo * 0], 1), bw=np.stack([1 - up, up, up * 0, up * 0], 1)))


def feet(S, an, to, sk, fl, spur=1.0):
    """Scaly shanks and three long toes before, a short one behind, a small spur, dark hooked claws."""
    floor = lambda p: 0.0012 - p[..., 1]
    S.limb(add(an, (0, 0.02, 0.004)), an, sk * 0.98, sk * 1.12, "foot", 0.012, sym=True)
    S.limb(an, add(to, (0, sk * 1.2, -sk * 0.5)), sk * 1.10, sk * 0.98, "foot", 0.012, sym=True)
    S.ball(add(to, (0, sk * 0.80, 0)), (sk * 1.22, sk * 0.98, sk * 1.30), "foot", 0.014, sym=True)
    ways = []
    for a, ln in ((0.04, 1.0), (0.80, 0.86), (-0.66, 0.84), (math.pi - 0.3, 0.52)):
        bone = "toes" if ln > 0.7 else "foot"
        d = np.array([math.sin(a), 0, math.cos(a)])
        b = lambda t, y: tuple(A3(to) * [1, 0, 1] + d * fl * ln * t + [0, y * sk, 0])
        q = 0.94 if ln > 0.7 else 0.80
        P = [b(0.06, 0.94), b(0.40, 0.98), b(0.70, 0.86), b(0.95, 0.70)]
        for j in range(3):
            S.limb(P[j], P[j + 1], sk * q * (0.84, 0.76, 0.70)[j], sk * q * (0.70, 0.66, 0.56)[j], bone, 0.012 if j == 0 else 0.005, sym=True)
            if j:
                S.ball(add(P[j], (0, sk * 0.03, 0)), sk * q * (0, 0.84, 0.76)[j], bone, 0.006, sym=True)
            c = lerp(P[j], P[j + 1], 0.52)
            S.ball((c[0], sk * 0.36, c[2]), (sk * q * 0.78, sk * 0.42, fl * ln * 0.14), bone, 0.007, sym=True, turn=(0, a, 0), cut=floor)
        with S.tagged("claw"):
            S.path([b(0.90, 0.78), b(1.06, 1.02), b(1.22, 0.80), b(1.34, 0.12)], [sk * q * 0.56, sk * q * 0.50, sk * q * 0.33, 0.0016], bone, 0.003, sym=True)
        ways.append((d, P[0], P[3]))
    if not spur:
        return ways
    o = lerp(an, to, 0.30)
    with S.tagged("claw"):
        S.path([add(o, (-sk * 0.4, 0, -sk * 0.4)), add(o, (-sk * 0.7, 0.002, -sk * 1.2 * spur)), add(o, (-sk * 0.7, sk * 0.5 * spur, -sk * 1.8 * spur))], [sk * 0.48, sk * 0.36, 0.0020], "foot", 0.006, sym=True)
    return ways


class Beak:
    """A broad, soft beak that can smile: lofted along its length, hinged at the jaw, its corners run up into the cheeks.
    Sizes are in heads: where it starts, its tip and its corners (from the joint, forwards), its height, how wide and how deep it is."""

    def __init__(self, hd, hs, zr, zt, zc, by, bw, deep=1.0, hook=1.0, cheek=0.0395, smile=0.0078):
        self.hd, self.hs, self.zr, self.zt, self.zc, self.by, self.bw, self.deep, self.hook, self.cheek, self.smile = hd, hs, zr, zt, zc, by, bw, deep, hook, cheek, smile
        self.bl = zt - zr
        self.nost = [self.on(0.14, 0.66), self.on(0.27, 0.58)]

    def P_(self, x, y, z):
        return tuple(h + c * self.hs for h, c in zip(self.hd, (x, y, z)))

    def ly(self, z):  # the line of the mouth: a smile that turns up into the cheeks
        zr, bl, zc = self.zr, self.bl, self.zc
        return self.by - 0.008 * self.deep + self.smile * np.clip((zr + bl * 0.55 - z) / (bl * 0.55 + zr - zc), 0, 1.5) ** 2 - 0.0035 * np.clip((z - zr - bl * 0.55) / (bl * 0.45), 0, 1.3) ** 2

    def edge(self, t):
        return self.ly(self.zr + self.bl * np.minimum(t, 0.8)) - 0.0140 * self.hook * np.clip((t - 0.62) / 0.38, 0, 1) ** 2

    def crest(self, t):
        return self.by + self.deep * np.interp(t, (-0.45, 0.0, 0.25, 0.5, 0.72, 0.88, 1.0), (0.0280, 0.0275, 0.0245, 0.0175, 0.0060, -0.0078, -0.0092 - 0.0140 * self.hook))

    def half(self, t):
        return self.bw * np.interp(t, (-0.45, 0.0, 0.25, 0.5, 0.72, 0.88, 1.0), (0.0300, 0.0275, 0.0235, 0.0175, 0.0114, 0.0066, 0.0026))

    def keel(self, t):
        return self.deep * np.interp(t, (-0.45, 0.0, 0.3, 0.55, 0.74, 0.86), (0.0180, 0.0165, 0.0130, 0.0090, 0.0050, 0.0020))

    def loft(self, p, up):
        zr, bl = self.zr, self.bl
        q = (p - A3(self.hd)) / self.hs
        t = np.clip((q[..., 2] - zr) / bl, -0.45, 1.0)
        line = self.edge(t) if up else self.ly(zr + bl * t) - 0.0006
        h = np.maximum(self.crest(t) - line, 0.0030) if up else self.keel(np.minimum(t, 0.86))
        w = self.half(t) * (1 if up else 0.90)
        x, y = np.abs(q[..., 0]), (q[..., 1] - line) * (1 if up else -1)
        u, v = x / w, np.maximum(y, 0) / h
        e = 1.8 if up else 2.0
        k = (u ** e + v ** e + 1e-9) ** (1 / e)
        a, b, r = (k - 1) * np.minimum(w, h), -y - 0.0004, 0.0026  # its edge is rounded: a knife edge comes out torn
        d = np.minimum(np.maximum(a, b), -r) + np.hypot(np.maximum(a + r, 0), np.maximum(b + r, 0))
        end = zr + bl * (1.0 if up else 0.86)
        return np.maximum(np.maximum(d, q[..., 2] - end), zr - bl * 0.42 - q[..., 2]) * self.hs

    def on(self, t, y):  # a point on its flank
        h = float(self.crest(t) - self.edge(t))
        return self.P_(float(self.half(t)) * (1 - y ** 1.8) ** (1 / 1.8), float(self.edge(t)) + h * y, self.zr + self.bl * t)

    def shape(self, S):
        P_, hs, zr, zt, zc, by, bw, bl, ly = self.P_, self.hs, self.zr, self.zt, self.zc, self.by, self.bw, self.bl, self.ly
        R = lambda *r: tuple(x * hs for x in r)
        with S.tagged("beak"):
            for up in (True, False):
                S._add(lambda p, up=up: self.loft(p, up), A3(P_(-0.034 * bw, by - 0.046, zr - bl * 0.42)), A3(P_(0.034 * bw, by + 0.036, zt + 0.002)), "head" if up else "jaw", 0.006, "+")
        cor = self.cor = P_(self.cheek, float(ly(zc)), zc)
        face_joints(S, P_(self.cheek - 0.0015, 0.004, zc - 0.006), cor)
        S.ball(P_(self.cheek - 0.0035, 0.002, zc - 0.010), R(0.024, 0.024, 0.024), "cheek", 0.020, sym=True)
        for bone, dy, d in (("head", 0.0045, 0.0), ("jaw", -0.0055, 1.0)):
            S.seam([P_(0.0268 * bw, float(ly(zr)) + dy, zr + 0.002), P_(self.cheek - 0.003, float(ly((zr + zc) / 2)) + dy * 0.6, (zr + zc) / 2), cor], [0.0052 * hs, 0.0044 * hs, 0.0034 * hs], [d, 0.25 + d * 0.5, 0.5], [bone, "grin"], 0.008)
        S.ball(tuple(A3(cor) - A3(R(0.004, 0.002, 0.012))), R(0.010, 0.014, 0.014), "grin", 0.012, sym=True)
        for s in (1, -1):
            S.crisp.append((A3(P_(0.030, float(ly(zr)), zr)) * [s, 1, 1], 0.032 * hs, 0.009))
        for t in (0.15, 0.6):  # the two halves of the beak are quite separate
            S.crisp.append((A3(P_(0, float(ly(zr + bl * t)), zr + bl * t)), 0.036 * hs, 0.003))
        k = self.deep
        with S.tagged("mouth"):
            S.ball(P_(0, by - 0.002 * k, zr + bl * 0.00), R(0.0138 * bw, 0.0088 * k, bl * 0.44), "head", 0.004, "-")
            S.ball(P_(0, by - 0.0055 * k, zr - bl * 0.02), R(0.0124 * bw, 0.0060 * k, bl * 0.46), "jaw", 0.004, "-")
        with S.tagged("tongue"):
            S.path([P_(0, by - 0.0135 * k, zr - bl * 0.34), P_(0, by - 0.0105 * k, zr + bl * 0.10), P_(0, by - 0.0085 * k, zr + bl * 0.42)], [0.0088 * hs * k, 0.0084 * hs * k, 0.0046 * hs * k], "jaw", 0.004)
        S.path(self.nost, [0.0026 * hs * k, 0.0019 * hs * k], "head", 0.002, "-", sym=True)


def paint_feet(P, S, p, n, shank, claw, toes, an, to, sk, cols):
    """Scales, plated down the front of the shank and along every toe, pale soles and claws of horn. Colours: scale, blotch, sole, claw, its grain."""
    base, blotch, sole, horn, grain = cols
    q, sx = np.abs(p) * [1, 0, 0] + p * [0, 1, 1], np.sign(p[:, 0])
    P.colour(shank, base)
    P.colour(shank * P.noise(20, 3) * 0.5, blotch)
    P.hair(shank, 0)
    P.locks(shank > 0.3, 0)
    P.made(shank > 0.5, "scale")
    P.lie(shank, np.zeros(3))
    P.lie((shank > 0.5) & (n[:, 2] > 0.1) & (p[:, 1] > to[1] + sk * 0.9), unit(A3(to) - A3(an)) * 0.95)
    near = np.full(len(p), 9.0)
    for d, a, b in toes:
        dist = d_limb(q, A3(a), A3(b), sk, sk * 0.8)
        hit = (dist < near) & (P.of("toes", "foot") > 0.5) & (p[:, 1] < to[1] + sk * 0.9)
        near = np.where(hit, dist, near)
        P.lie(hit & (n[:, 1] > 0.15), d * 0.95)
    P.colour(np.clip(-n[:, 1] * 1.5, 0, 1) * (P.of("toes", "foot") > 0.5) * shank * 0.7, sole)
    P.comb = P.comb * np.where((shank > 0.5)[:, None], np.stack([sx, np.ones(len(p)), np.ones(len(p))], 1), 1)
    P.colour(claw, horn)
    P.colour(claw * P.noise(40, 6) * 0.5, grain)
    P.made(claw > 0.5, "horn")
    P.lie(claw, np.zeros(3))
    P.hair(claw, 0)
    P.locks(claw, 0)


def paint_mouth(P, S, K, beak, hold, clear, nostril, inside, tongue):
    """What every beak has: nostrils, a wet mouth, and no feathers growing into either (`hold`: no down, `clear`: no loose ones)."""
    P.colour(P.path(K.nost, 0.0030 * K.hs * K.deep, 0.0010), nostril)
    P.hair(np.maximum(beak, hold), 0)
    P.locks(np.maximum(beak, clear) > 0.2, 0)
    P.made(beak > 0.5, "horn")
    P.lie(beak, np.zeros(3))
    with P.lay():
        inner, tong = P.on(S, "mouth", soft=0.0024, off=0.0008), P.on(S, "tongue", soft=0.002, off=0.001)
    P.colour(inner, inside)
    P.colour(tong, tongue)
    wet = np.maximum(inner, tong)
    P.hair(wet, 0)
    P.locks(wet, 0)
    P.made(wet > 0.5, "wet")


def hen(stage=1):
    S = Sculpt()
    Q = AGE[stage]
    hs, m, J = Q["hs"], Q["m"], Q["J"]
    rng = np.random.default_rng(31)
    down = unit(np.array(J["wrist"]) - np.array(J["elbow"]) + np.array([0.0, -0.08, -0.01]))
    H = Hand(J["wrist"], down, 0.70, Q["hand"])
    hp, sp, ch, nk, hd = J["hip"], J["spine"], J["chest"], J["neck"], J["head"]
    sh, el, wr, kn, an, to = J["shoulder"], J["elbow"], J["wrist"], J["knee"], J["ankle"], J["toe"]
    root = (0, 0.470, -0.150)
    tail = [root, (0, 0.500, -0.172), (0, 0.550, -0.196), (0, 0.61, -0.215), (0, 0.67, -0.232)]
    Body(S, pelvis=(0, hp[1] + 0.02, hp[2]), tail=tail, jaw=(0, -0.012 * hs, 0.018 * hs), hand=H(0.62, 0, 0.0), **J)
    S.joint("tips", H(1.25, 0, 0.0), "fing", sym=True)
    S.joint("thumb", H(0.14, 0.30, -0.02), "hand", sym=True)
    P_ = lambda x, y, z: (hd[0] + x * hs, hd[1] + y * hs, hd[2] + z * hs)
    R = lambda *r: tuple(x * hs for x in r)
    ex, ey, ez, er, turn = 0.0330, 0.0400, 0.0440, 0.0218, 0.36
    S.joint("brow", P_(ex, ey + er * 1.2, ez + 0.01), "head", sym=True)
    S.joint("comb", P_(0, 0.080, 0.006), "head")
    S.joint("watt", P_(0.0215, -0.020, 0.060), "jaw", sym=True)

    # ---- the body: an egg set on its big end
    S.ball((0, 0.450, 0.030), (0.184, 0.150, 0.184), "spine", 0.06)
    S.ball((0, 0.415, 0.070), (0.152, 0.104, 0.142), "spine", 0.06)
    S.ball((0, 0.405, -0.040), (0.150, 0.098, 0.128), "hips", 0.06)
    S.ball((0, 0.572, 0.020), (0.142, 0.108, 0.134), "chest", 0.06)
    S.ball((0.064, 0.566, 0.120), (0.078, 0.062, 0.062), "chest", 0.030, sym=True, turn=(0.15, 0.30, 0))
    S.ball((0, 0.640, -0.004), (0.146, 0.062, 0.096), "chest", 0.05)
    S.limb((0, root[1] - 0.02, root[2] + 0.06), tail[1], 0.074, 0.040, "tail0", 0.05)
    S.limb((0, 0.650, 0.008), nk, 0.112, 0.098, "chest", 0.05)
    S.limb(nk, P_(0, -0.004, -0.012), 0.096, 0.066 * hs, "neck", 0.05)
    S.limb((0.04, sh[1] + 0.006, sh[2] - 0.004), (sh[0] * 0.92, sh[1] + 0.004, sh[2] - 0.004), 0.062, 0.052, "clav", 0.05, sym=True)
    # wings, soft and round, thick to the wrist
    S.ball(add(sh, (0.006, -0.018, 0)), (0.054, 0.076, 0.064), "arm", 0.035, sym=True, turn=(0, 0, 0.44))
    S.limb(sh, el, 0.050, 0.044, "arm", 0.03, sym=True)
    S.limb(el, wr, 0.043, 0.031, "fore", 0.024, sym=True)
    S.ball(add(lerp(el, wr, 0.35), (0.002, 0, -0.012)), (0.036, 0.064, 0.050), "fore", 0.024, sym=True, turn=(-0.2, 0, 0.2))
    # a mitten of a hand under the feathers, and a thumb
    pal = lambda *a, **k: ball_in(S, H, *a, **k)
    pal((0.34, 0.0, 0.0), (0.42, 0.52, 0.25), "hand", 0.020)
    pal((0.72, -0.02, 0.0), (0.44, 0.34, 0.19), "fing", 0.018)
    for a, b, ra, rb in (((0.08, 0.26, -0.02), (0.42, 0.62, -0.05), 0.24, 0.20), ((0.42, 0.62, -0.05), (0.86, 0.74, -0.09), 0.20, 0.155)):
        S.limb(H(*a), H(*b), ra * H.k, rb * H.k, "thumb", 0.012, sym=True)
    # bloomers: round thighs, gathered at the knee
    S.ball(add(hp, (0.006, -0.020, 0.004)), (0.086, 0.092, 0.100), "thigh", 0.045, sym=True)
    S.limb(add(hp, (0.004, -0.03, 0.006)), add(kn, (0, 0.006, -0.018)), 0.078, 0.070, "thigh", 0.035, sym=True)
    hem = 0.168
    S.limb(add(kn, (0, 0.004, -0.020)), (an[0], hem + 0.048, an[2] + 0.022), 0.066, 0.056, "shin", 0.028, sym=True)
    sk, fl = Q["foot"]
    S.limb((an[0], hem + 0.04, an[2] + 0.018), an, sk * 1.0, sk * 1.0, "shin", 0.010, sym=True)
    toes = feet(S, an, to, sk, fl)
    # their fluff: tufts of down, like a cloud
    lo, hi = np.array([-0.21, hem - 0.004, -0.15]), np.array([0.21, 0.345, 0.17])
    q = rng.uniform(lo, hi, (30000, 3))
    q = q[np.abs(S.field(q, 0.05)) < 0.02]
    for _ in range(3):
        q = q - S.grad(q) * S.field(q, 0.05)[:, None]
    a = np.abs(q) * [1, 0, 0] + q * [0, 1, 1]
    q = q[(d_limb(a, A3(add(hp, (0.004, -0.02, 0))), A3((an[0], hem + 0.045, an[2] + 0.022)), 0.12, 0.07) < 0) & (q[:, 1] > hem + 0.010) & (q[:, 1] < 0.330 - 0.05 * np.clip(q[:, 2] / 0.1, 0, 1))]
    tree, gone, keep = cKDTree(q), np.zeros(len(q), bool), []
    for i in range(len(q)):
        if not gone[i]:
            keep.append(i)
            gone[tree.query_ball_point(q[i], 0.0225)] = True
    q = q[keep]
    solid = [s for s in S.shapes if s.op == "+" and not s.tag]
    near = np.stack([s.d(q) for s in solid], 1).argmin(1)
    for c, o, i in zip(q, S.grad(q), near):
        r = 0.0170 * rng.uniform(0.80, 1.2)
        S.ball(tuple(c - o * r * 0.30 - np.array([0, r * 0.15, 0])), (r, r * 1.1, r), solid[i].bone, 0.006)

    # ---- the head: round, broad in the cheek, running straight into the neck
    S.ball(P_(0, 0.036, -0.004), R(0.066, 0.062, 0.066), "head", 0.025)
    S.ball(P_(0.030, 0.004, 0.020), R(0.040, 0.036, 0.040), "head", 0.025, sym=True)
    S.ball(P_(0, -0.012, 0.010), R(0.060, 0.044, 0.056), "head", 0.03)
    K = Beak(hd, hs, 0.052, 0.112, 0.040, 0.004, 1.26)
    K.shape(S)
    zr, by, bl, ly = K.zr, K.by, K.bl, K.ly
    # wide open eyes in shallow sockets, and thick soft brows
    S.path([P_(ex - 0.020, ey + er * 1.52, ez + 0.016), P_(ex + 0.000, ey + er * 1.84, ez + 0.010), P_(ex + 0.022, ey + er * 1.38, ez - 0.012)], [0.0056 * hs, 0.0074 * hs, 0.0044 * hs], "brow", 0.010, sym=True)
    S.ball(P_(ex + 0.004, ey, ez + 0.009), R(er * 1.08, er * 1.06, er * 1.02), "head", 0.007, "-", sym=True, turn=(0, turn, 0))
    S.ball(P_(ex + 0.002, ey - er * 1.22, ez + 0.006), R(er * 1.0, er * 0.32, er * 0.6), "cheek", 0.008, sym=True, turn=(0.2, 0.5, 0))
    # the comb: five fat round lobes, splayed so it reads as a crown from the front as well
    with S.tagged("comb"):
        S.path([P_(0, 0.078, 0.044), P_(0, 0.092, 0.014), P_(0, 0.088, -0.022), P_(0, 0.072, -0.044)], [q_ * hs for q_ in (0.0160, 0.0215, 0.0205, 0.0150)], "comb", 0.010)
        for z0, y0, ln, lean, tip, fat in ((0.046, 0.074, 0.028, 0.0, 0.50, 0.0132), (0.026, 0.084, 0.040, 0.66, 0.20, 0.0140), (0.026, 0.084, 0.040, -0.66, 0.20, 0.0140), (0.004, 0.090, 0.052, 0.0, -0.04, 0.0170),
                                           (-0.022, 0.084, 0.044, 0.40, -0.45, 0.0146), (-0.022, 0.084, 0.044, -0.40, -0.45, 0.0146), (-0.044, 0.070, 0.034, 0.0, -0.95, 0.0138)):
            dr = np.array([math.sin(lean), math.cos(lean) * math.cos(tip), math.sin(tip)])
            a, b = np.array([0, y0, z0]), np.array([0, y0, z0]) + dr * ln
            S.path([P_(*a), P_(*(a + (b - a) * 0.52)), P_(*b)], [fat * 1.16 * hs, fat * 1.24 * hs, fat * 0.92 * hs], "comb", 0.0030)
    # two red drops under the beak
    with S.tagged("wattle"):
        w0, w1 = P_(0.0215, by - 0.022, 0.060), P_(0.0270, by - 0.066, 0.079)
        S.limb(w0, lerp(w0, w1, 0.7), 0.0080 * hs, 0.0130 * hs, "watt", 0.006, sym=True)
        S.ball(lerp(w0, w1, 0.80), R(0.0142, 0.0200, 0.0125), "watt", 0.006, sym=True)

    hc = H(0.6, 0.1, 0)
    S.focus = [(A3(P_(0, 0.034, 0.046)), 0.100 * hs, 2.3)] + [(A3((to[0] * s, 0.02, to[2] + fl * 0.3)), fl * 0.75, 1.5) for s in (1, -1)]
    eyes = dict(at=P_(ex, ey, ez), r=er * hs, turn=turn, tilt=0.02, iris="#a8480e", iris2="#f0922c", scale=0.86, white="#f7f0e2")
    see = P_(ex + 0.006, ey, ez + 0.020)

    TAN, GOLD, FLAME, CREAM, RUST, QUILL = "#d2924a", "#d4862a", "#f0b048", "#f0d29c", "#b8602e", "#a4441c"

    def paint(P: Paint, p, n):
        z = (p - A3(hd)) / hs
        x = np.abs(p[:, 0])
        q = np.abs(p) * [1, 0, 0] + p * [0, 1, 1]
        sx = np.sign(p[:, 0])
        full = lambda v: np.full(len(p), float(v))
        rag = (P.noise(26, 8) - 0.5) * 0.05
        shank = np.clip((hem + 0.012 - p[:, 1]) / 0.008, 0, 1) * (P.of("shin", "foot", "toes") > 0.5)
        beak = P.on(S, "beak", soft=0.0012, off=0.0004)
        claw = P.on(S, "claw", soft=0.0012, off=0.0006)
        arm = np.clip((P.of("arm", "fore", "hand", "fing", "tips", "thumb") - 0.45) * 5, 0, 1)
        with P.arms():
            qa = np.abs(P.p) * [1, 0, 0] + P.p * [0, 1, 1]
        A, B = A3(el), A3(wr)
        along = ((qa - A) @ (B - A)) / ((B - A) @ (B - A))
        # ---- tan all over
        P.made(1, "hide")
        P.colour(1, TAN)
        P.colour(P.noise(9, 1) * 0.5, "#c07a36")
        P.hair(1, 0)
        P.locks(1, 0.058, "#e8b468", 0.04)
        P.slim = full(0.10)
        P.lie(1, np.stack([sx * 0.15, full(-0.80), full(-0.45)], 1))
        # a cream front, with rusty crescents scattered on breast and belly
        front = P.mask(-p[:, 2] + 0.050 + x * 0.30 + rag, 0.022) * P.mask(p[:, 1] - 0.665, 0.03) * (1 - arm)
        under = P.mask(p[:, 1] - 0.400 + rag, 0.03) * (1 - arm)
        belly = np.maximum(front, under)
        P.colour(belly, CREAM)
        P.colour(belly * P.noise(14, 2) * 0.35, "#e8c288")
        P.locks(belly, 0.050, "#f8e2b6", 0.03)
        P.soft = P.soft * (1 - belly * 0.35)
        P.lie(belly, np.stack([sx * 0.22, full(-0.95), full(0.02)], 1))
        spots = np.clip((P.noise(34, 12) - 0.50) * 7, 0, 1) * np.clip((P.noise(9, 4) - 0.20) * 3, 0, 1)
        band = np.maximum(P.mask(np.abs(p[:, 1] - 0.590) - 0.030, 0.015) * P.mask(0.045 - x, 0.015), P.mask(np.abs(p[:, 1] - 0.450) - 0.075, 0.03) * np.clip((P.noise(60, 21) - 0.45) * 6, 0, 1))
        spot = front * spots * band
        P.colour(spot * 0.85, RUST)
        P.locks(spot > 0.4, 0.050, "#cf7f45")
        # bloomers: pure fluff
        bloom = np.maximum(P.limb(add(hp, (0.004, -0.03, 0)), (an[0], hem + 0.02, an[2] + 0.02), 0.118, 0.095, 0.004, sym=True) * P.mask(p[:, 1] - 0.325 + 0.05 * np.clip(p[:, 2] / 0.1, 0, 1) + rag * 0.4, 0.008), P.of("shin") > 0.4) * (1 - arm)
        P.colour(bloom, "#fbe8c2")
        P.soft = P.soft * (1 - bloom * 0.70)
        P.colour(bloom * P.noise(20, 6) * 0.35, "#e2c594")
        P.locks(bloom, 0)
        P.hair(bloom, 0.44)
        P.lie(bloom, np.stack([sx * 0.10, full(-0.75), full(0.0)], 1))
        ruff = bloom * P.mask(np.abs(p[:, 1] - 0.330 + 0.05 * np.clip(p[:, 2] / 0.1, 0, 1)) - 0.012, 0.006)
        # the wings: tan small feathers down to the elbow, then rows of rust
        P.locks(arm, 0.050, "#e2a85c", 0.03)
        P.lie(arm, np.stack([sx * 0.25, full(-0.90), full(-0.28)], 1))
        far = arm * np.clip((along + 0.10 + rag * 3) * 5, 0, 1)
        P.colour(far, "#b4582a")
        P.locks(far, 0.038, "#cc7236")
        P.slim = P.slim * (1 - arm) + arm * 0.10
        paw = np.clip((P.of("hand", "fing", "tips", "thumb") - 0.5) * 5, 0, 1)
        P.colour(paw, "#b8662f")
        P.locks(paw, 0.034, "#d08444", 0.02)
        P.lie(paw, np.stack([sx * H.u[0], full(H.u[1]), full(H.u[2])], 1))
        th = P.of("thumb") > 0.6
        P.locks(th, 0.022, "#d08444", 0.02)
        thumb = unit(A3(H(0.86, 0.74, -0.09)) - A3(H(0.42, 0.62, -0.05)))
        P.lie(th, np.stack([sx * thumb[0], full(thumb[1]), full(thumb[2])], 1))
        # rump: feathers run up on to the tail
        rump = P.mask(np.linalg.norm(p - A3((0, 0.480, -0.165)), axis=1) - 0.085, 0.02)
        P.lie(rump, np.stack([sx * np.minimum(1, x * 14) * 0.6, full(0.15), full(-0.9)], 1))
        P.locks(rump, 0.070, "#b86a34", 0.10)
        P.colour(rump * 0.6, "#a05a2a")
        # ---- the cape: long golden points from the back of the head, down over breast and shoulders
        cape = P.limb((0, 0.690, 0.004), P_(0, -0.01, -0.006), 0.152, 0.080 * hs, 0.018) * P.mask(np.where(p[:, 2] > 0.03, 0.640 + x * 0.20, 0.668) - p[:, 1] + rag * 0.9, 0.012) * (1 - np.clip((P.of("arm", "fore") - 0.6) * 6, 0, 1))
        P.colour(cape, GOLD)
        P.colour(cape * P.noise(13, 5) * 0.45, "#b86c22")
        P.locks(cape, 0.096, FLAME, 0.06)
        P.fine = P.fine * (1 - cape * 0.25)
        P.slim = P.slim * (1 - cape) + cape * 0.80
        P.lie(cape, np.stack([sx * np.minimum(1, x * 10) * 0.45, full(-0.85), np.where(p[:, 2] > nk[2], 0.35, -0.40)], 1))
        # ---- the head: short feathers, laid back from the beak
        head = P.ball(P_(0, 0.026, -0.004), R(0.088, 0.080, 0.086), 0.010)
        P.colour(head, "#dca04a")
        P.colour(head * P.noise(24, 5) * 0.35, "#c98636")
        P.locks(head, 0.026 * hs, "#eebc66", 0.02)
        P.slim = P.slim * (1 - head) + head * 0.35
        P.lie(head, np.stack([sx * 0.45, full(-0.50), full(-0.75)], 1))
        face = np.maximum.reduce([P.ball(P_(0.026, 0.026, 0.052), R(0.046, 0.054, 0.044), 0.008, sym=True), P.ball(P_(0, 0.050, 0.050), R(0.044, 0.040, 0.040), 0.008), P.ball(P_(0, -0.024, 0.050), R(0.036, 0.022, 0.032), 0.006)])
        fore = P.ball(P_(0, 0.074, 0.036), R(0.062, 0.030, 0.040), 0.008)
        P.locks(fore, 0.011 * hs, "#eebc66", 0.02)
        P.locks(P.mask(p[:, 1] - hd[1] + 0.022 * hs, 0.006) * head, 0.018 * hs, "#eebc66", 0.02)
        throat = P.limb(P_(0, -0.030, 0.020), (0, 0.700, 0.080), 0.050, 0.060, 0.010) * (p[:, 2] > 0.02)
        P.locks(throat, 0.036, FLAME, 0.03)
        P.slim = P.slim * (1 - throat) + throat * 0.6
        P.colour(throat, GOLD)
        P.lie(throat, np.stack([sx * 0.2, full(-0.95), full(0.1)], 1))
        P.locks(face, 0)
        P.hair(np.maximum(face, fore), 0.20)
        P.lie(face, np.stack([sx * 0.6, np.clip((z[:, 1] - 0.03) * 14, -0.7, 0.8), full(-0.45)], 1))
        P.colour(face, "#e0a855")
        # a warm blush round the eye and over the cheek
        blush = np.maximum(P.ball(P_(ex + 0.010, 0.010, 0.042), R(0.031, 0.036, 0.044), 0.012, sym=True), P.ball(P_(ex + 0.006, ey, ez), R(0.031, 0.033, 0.034), 0.008, sym=True) * 0.8)
        P.colour(blush * 0.72, "#c65a2c")
        P.colour(P.ball(P_(ex + 0.002, ey, ez + 0.004), R(er * 1.42, er * 1.38, er * 1.4), 0.005, sym=True) * 0.75, "#eec07a")  # pale round the eye itself
        lore = P.ball(P_(0.016, 0.020, 0.060), R(0.016, 0.022, 0.020), 0.006, sym=True)
        P.colour(lore * 0.6, "#ecbd72")
        brow = np.clip(P.of("brow") * 2.2 - 0.5, 0, 1) * P.path([P_(ex - 0.022, ey + er * 1.54, ez + 0.018), P_(ex + 0.000, ey + er * 1.88, ez + 0.012), P_(ex + 0.024, ey + er * 1.38, ez - 0.012)], 0.0110 * hs, 0.0035)
        P.colour(brow, "#7c4220")
        P.colour(brow * P.noise(60, 3) * 0.4, "#5e2e14")
        P.hair(brow, 0.21)
        P.lie(brow, np.stack([sx * 0.9, full(0.25), full(-0.4)], 1))
        # red comb and wattles
        red = P.on(S, "comb", "wattle", soft=0.0016, off=0.0008)
        P.colour(red, "#cf3230")
        P.colour(red * P.noise(26, 7) * 0.35, "#a8201f")
        P.locks(np.maximum(red, P.on(S, "comb", soft=0.003, off=0.010)) > 0.25, 0)
        P.hair(red, 0)
        P.made(red > 0.5, "skin")
        P.sheen(red, 0.45)
        P.lie(red, np.zeros(3))
        rim = P.ball(P_(ex + 0.002, ey, ez + 0.002), R(er * 1.22, er * 1.18, er * 1.3), 0.003, sym=True)
        P.colour(rim * 0.55, "#8a4a26")
        P.hair(rim, 0)
        P.locks(rim, 0)
        # yellow scales, plated down the front of the shank and along every toe
        paint_feet(P, S, p, n, shank, claw, toes, an, to, sk, ("#eca93c", "#c47a26", "#f0cc7e", "#4c4038", "#2a2220"))
        # the beak
        P.colour(beak, "#fbb440")
        P.colour(beak * (z[:, 1] < ly(z[:, 2])), "#ffc666")
        P.soft = P.soft * (1 - beak * 0.6)
        t = np.clip((z[:, 2] - zr) / bl, 0, 1.1)
        P.colour(beak * np.clip(t * 1.5 - 0.8, 0, 1) * 0.45, "#c07c28")
        P.colour(beak * P.mask(np.abs(z[:, 1] - ly(z[:, 2])) - 0.0025, 0.002) * 0.5, "#b06a24")
        P.colour(beak * P.noise(26, 9) * 0.2, "#c98a34")
        P.locks((z[:, 2] > zr) & (np.abs(z[:, 1]) < 0.06), 0)
        paint_mouth(P, S, K, beak, P.ball(P_(0, 0, zr), R(0.044, 0.028, 0.022), 0.006), P.ball(P_(0, 0, zr), R(0.046, 0.036, 0.030), 0.008), "#6a3a18", "#9a3f38", "#df8078")

    def plumes(S, W):
        """The long feathers: fingers, the sleeve of the wing, and the fan of the tail."""
        F = Plumes(S)
        E, Wr = A3(el), A3(wr)
        for s in (1, -1):
            for i in range(6):  # five fingers and a little one, spread like a hand
                t = i / 5
                v = 0.46 - 0.98 * t
                a = 0.24 - 0.62 * t  # which way it points: the first a little forward, the last well back
                L = (0.150, 0.180, 0.194, 0.190, 0.170, 0.142)[i]
                for back in (0, 1):  # one on each side of the hand, so it is a hand from the palm as well
                    base = H(0.30 - 0.12 * t, v * 0.80, (0.17 if back == 0 else -0.15) + 0.03 * vary(i, back))
                    F.add(s, base, H.u * math.cos(a) + H.v * math.sin(a), H.w * (1 if back == 0 else -1), L * (1 if back == 0 else 0.94), 0.044, tinge(QUILL, i + back * 7), "#8a3414", [(0, "hand"), (0.18, "hand"), (0.38, "fing"), (0.72, "tips"), (1, "tips")], 0.0, 0.05, 0.0, edge="#c4622c")
            for row, (num, L, col, tip, out_, up) in enumerate(((8, 0.215, QUILL, "#8a3414", 0.030, 0.0), (8, 0.140, "#b2522a", "#94401c", 0.041, 0.012), (7, 0.085, "#c27238", "#d99650", 0.050, 0.030))):
                for i in range(num):  # the sleeve: rows of them hung from the forearm
                    t = i / (num - 1)
                    base = E + (Wr - E) * (0.02 + 0.92 * t) + np.array([out_ * (0.55 + 0.45 * t), up, 0.030 - 0.075 * (1 - t) - 0.004 * row])
                    d = [0.02, -1.0, -0.42 + 0.34 * t]
                    F.add(s, base, d, [1.0, 0.10, 0.62 - 0.80 * (1 - t)], L * (1 + 0.06 * vary(i, row)), 0.050 - 0.004 * row, tinge(col, i + row * 11), tip, [(0, "fore"), (1, "fore")], 0.0, 0.14, 0.10, rows=8, edge="#c4622c" if row < 2 else None)
        # the tail: a fan held up behind, dark green and brown by turns, short rust ones before it
        r0 = A3(tail[0]) + [0, 0.004, -0.004]
        tb = [(0, "tail0"), (0.25, "tail1"), (0.5, "tail2"), (0.8, "tail3"), (1, "tail4")]
        G, Bn = ("#3f6a54", "#274a3c"), ("#96562e", "#6e381c")
        for row, (num, L, spread, lean) in enumerate(((9, 0.345, 0.86, -0.46), (8, 0.280, 0.74, -0.54), (5, 0.185, 0.56, -0.66), (4, 0.110, 0.5, -0.9))):
            for i in range(num):
                t = i / (num - 1) * 2 - 1
                a = t * spread
                d = np.array([math.sin(a), math.cos(a), lean])
                col, tip = (G if (i + row) % 2 == 0 else Bn) if row < 2 else (("#8e4320", "#7a3418") if row == 2 else ("#a8683a", "#c08a50"))
                F.add(1, r0 + [math.sin(a) * 0.030, 0.0, -0.004 * (3 - row) + 0.010 * row * 0.0 - 0.012 * row], d, [math.sin(a) * 0.2, -0.35, -1.0], L * (1 - 0.16 * abs(t) + 0.03 * vary(i, row)), 0.066 - 0.009 * max(0, row - 1), tinge(col, i + row * 5), tip, tb, 0.0, -0.10, 0.0, rows=11, edge="#7c4a2c" if row < 2 else "#b8662e")
        return F.out

    v = H.v * (1 if H.v[2] > 0 else -1)
    tress = dict(gap=0.29, wide=0.74, least=0.008, most=0.05, wild=0.06, weight=1.0, feather=True)
    tress["off"] = [(see, er * 1.15 * hs), ((-see[0], see[1], see[2]), er * 1.15 * hs)]
    return S, paint, dict(eyes=eyes, lid="#e0a855", coat=0.042, strand=1.65, curl=1.0, gape=0.40, crane=(0, 0.045, 0.030), head=round(hs, 3), grip=[round(float(a), 3) for a in v], skin=46000, shell=9000, grain=0.4, warm=0.25, tress=tress, spread=0.9, ease=0.03, plume=1, iris=0.15), plumes
