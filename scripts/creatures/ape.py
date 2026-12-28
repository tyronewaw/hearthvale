"""The ape: a golden mountain monkey grown to a god's size. Blue-grey mask, pale muzzle, a mantle of long
copper and gold hair over a dark coat, bare leathery chest and belly, and great dark hands and feet."""
from __future__ import annotations

import math

import numpy as np

from body import A3, Body, add, curve, face, lerp, whip
from sculpt import Paint, Sculpt, d_ball, d_rope


def unit(v):
    v = np.array(v, float)
    return v / np.linalg.norm(v)


class Hand:
    """The left hand's own space: u down the hand from the wrist, v across it towards the thumb, w out of its back."""

    def __init__(self, wrist, down, yaw, size):
        self.o, self.k = np.array(wrist, float), size
        self.u = unit(down)
        out = np.array([math.cos(yaw), 0, math.sin(yaw)])
        self.w = unit(out - self.u * (out @ self.u))
        self.v = np.cross(self.w, self.u)
        if self.v[2] < 0:
            self.v = -self.v

    def __call__(self, u, v, w):
        return tuple(self.o + (self.u * u + self.v * v + self.w * w) * self.k)

    def turn(self):
        """The rotation (for `d_ball`) that lays a ball's x, y, z along v, u, w."""
        return np.stack([self.v, self.u, self.w], 1)


def ball_in(S, H, c, r, bone, k, op="+", bend=0.0):
    """An ellipsoid in a hand's space (radii across, along, thick), on both sides. `bend` tips it towards the palm."""
    C, r = np.array(H(*c)), np.array(r, float) * H.k
    co, si = math.cos(bend), math.sin(bend)
    u, w = H.u * co - H.w * si, H.w * co + H.u * si
    for s in (1, -1):
        m = np.array([s, 1, 1])
        R = np.stack([H.v * m, u * m, w * m], 1)
        c2 = C * m
        ext = np.abs(R) @ r
        S._add(lambda p, c2=c2, R=R: d_ball(p, c2, r, R), c2 - ext, c2 + ext, S._b(bone, s, True), k, op)


def hand(S, H, *, r, long, curl, spread, knob=1.0):
    """A big leathery hand: a deep palm, four fingers of three joints each and a thumb, with knuckles, pads, nails and creases."""
    nk = 0.62  # where the knuckles are
    pal = lambda *a, **k: ball_in(S, H, *a, **k)
    pal((0.34, 0.0, 0.0), (0.40, 0.42, 0.20), "hand", 0.026)
    pal((0.52, -0.02, 0.01), (0.46, 0.22, 0.175), "hand", 0.02)
    pal((0.30, 0.27, -0.09), (0.20, 0.30, 0.17), "hand", 0.02)  # the ball of the thumb
    pal((0.34, -0.26, -0.08), (0.15, 0.32, 0.15), "hand", 0.02)  # the heel on the other side
    fans = []
    for i in range(4):
        q = i - 1.5  # -1.5 little finger to 1.5 forefinger
        ln = long * (1.0, 1.13, 1.17, 1.02)[i] * (0.86 if i == 0 else 1)
        rr = r * (0.88, 1.0, 1.04, 1.0)[i]
        v0 = q * 0.232
        base = (nk + 0.035 * (1 - (q / 1.5) ** 2), v0, 0.03)
        fan = q * spread
        S.limb(H(0.06, v0 * 0.45, 0.085), H(base[0], base[1], 0.10), 0.05 * H.k, 0.062 * H.k, "hand", 0.014, sym=True)  # the cord on the back of the hand
        a = 0.10 + curl * 0.5
        pts, at, ang = [np.array(base)], np.array(base), a
        for j, part in enumerate((0.44, 0.32, 0.26)):
            at = at + np.array([math.cos(ang), fan, -math.sin(ang)]) * ln * part
            pts.append(at.copy())
            ang += curl * (1.0, 0.8, 0)[j]
        fans.append((pts, rr, ln))
        bones = ("fing", "tips", "tips")
        ball_in(S, H, (base[0], base[1], 0.05), (rr * (1 + 0.22 * knob), rr * (1 + 0.2 * knob), rr * (1 + 0.2 * knob)), "hand", 0.012)  # knuckle
        for j in range(3):
            r0, r1 = rr * (1.0, 0.95, 0.9)[j], rr * (0.92, 0.88, 0.76)[j]
            S.limb(H(*pts[j]), H(*pts[j + 1]), r0 * H.k, r1 * H.k, bones[j], 0.012 if j == 0 else 0.009 - 0.004 * knob, sym=True)
            if j:
                S.ball(H(*pts[j]), rr * (0.93 + 0.12 * knob) * H.k, bones[j], 0.006, sym=True)  # the joint
            m = (pts[j] + pts[j + 1]) / 2 - np.array([0, 0, rr * 0.34])
            ball_in(S, H, m, (rr * 0.86, ln * (0.17, 0.13, 0.12)[j], rr * 0.78), bones[j], 0.006, bend=a + curl * (0, 1, 1.8)[j])  # the pad beneath
        with S.tagged("nail"):
            e, d = pts[3], unit(pts[3] - pts[2])
            up = np.array([-d[2], 0, d[0]])
            ball_in(S, H, e - d * 0.02 + up * rr * 0.60, (rr * 0.60, rr * 0.92, rr * 0.28), "tips", 0.0022, bend=a + curl * 1.8)
    # the thumb, set low and facing the fingers
    t0, t1, t2, t3 = np.array([0.10, 0.27, -0.05]), np.array([0.36, 0.50, -0.13]), np.array([0.60, 0.60, -0.22]), np.array([0.80, 0.60, -0.33])
    rt = r * 1.14
    S.limb(H(*t0), H(*t1), rt * 1.18 * H.k, rt * 1.05 * H.k, "thumb", 0.02, sym=True)
    S.limb(H(*t1), H(*t2), rt * H.k, rt * 0.95 * H.k, "thumb", 0.006, sym=True)
    S.limb(H(*t2), H(*t3), rt * 0.95 * H.k, rt * 0.78 * H.k, "thumb", 0.005, sym=True)
    S.ball(H(*t2), rt * 1.08 * H.k, "thumb", 0.006, sym=True)
    with S.tagged("nail"):
        d = unit(t3 - t2)
        up = unit(np.array([0.3, 0.75, 0.6]) - d * (np.array([0.3, 0.75, 0.6]) @ d))
        S.ball(H(*(t3 - d * 0.01 + up * rt * 0.58)), rt * 0.6 * H.k, "thumb", 0.0022, sym=True)
    return fans


def foot(S, an, w, ln, toe, big):
    """A broad grasping foot: heel, high instep, four stubby toes and a great toe set apart."""
    x0 = an[0] + 0.006
    S.ball((an[0], 0.034, an[2] - 0.026), (w * 0.62, 0.034, 0.036), "foot", 0.024, sym=True)
    S.ball((x0 + 0.002, 0.036, an[2] + ln * 0.30), (w * 0.88, 0.036, ln * 0.46), "foot", 0.024, sym=True, turn=(0.06, 0.14, 0))
    S.ball((x0 + 0.006, 0.030, an[2] + ln * 0.58), (w * 1.02, 0.028, ln * 0.24), "foot", 0.02, sym=True, turn=(0, 0.14, 0))
    for i in range(4):
        q = i - 1.0
        x = x0 + 0.008 + (q - 0.05) * w * 0.47
        z = an[2] + ln * (0.72 - 0.045 * i)
        r = toe * (1.06, 1.02, 0.97, 0.9)[i]
        l2 = ln * (0.30, 0.29, 0.26, 0.23)[i]
        a, m, b = (x, 0.030, z), (x + 0.004 + q * 0.003, 0.034, z + l2 * 0.52), (x + 0.007 + q * 0.005, 0.0185, z + l2)
        S.limb(a, m, r * 1.02, r * 1.03, "toes", 0.012, sym=True)
        S.limb(m, b, r * 1.0, r * 0.92, "toes", 0.005, sym=True)
        S.ball(add(b, (0, -0.002, -0.002)), (r * 1.04, r * 0.92, r * 1.05), "toes", 0.005, sym=True)
        with S.tagged("nail"):
            S.ball(add(b, (0, r * 0.52, r * 0.42)), (r * 0.66, r * 0.34, r * 0.74), "toes", 0.0022, sym=True, turn=(0.55, 0, 0))
    a, m, b = (x0 - w * 0.62, 0.032, an[2] + ln * 0.36), (x0 - w * 1.02, 0.034, an[2] + ln * 0.60), (x0 - w * 1.10, 0.022, an[2] + ln * 0.82)
    S.limb(a, m, big * 1.12, big * 1.06, "toes", 0.02, sym=True)
    S.limb(m, b, big * 1.02, big * 0.94, "toes", 0.006, sym=True)
    S.ball(b, (big * 1.05, big * 0.96, big * 1.08), "toes", 0.006, sym=True)
    with S.tagged("nail"):
        S.ball(add(b, (-0.001, big * 0.5, big * 0.44)), (big * 0.68, big * 0.36, big * 0.78), "toes", 0.0022, sym=True, turn=(0.55, 0, 0))


# proportions at each age: a toddler, a young giant, an old king
AGE = [
    dict(hs=1.42, m=0.86, w=0.86,
         J=dict(hip=(0.066, 0.285, 0), knee=(0.092, 0.168, 0.034), ankle=(0.094, 0.058, -0.008), toe=(0.102, 0.03, 0.07),
                spine=(0, 0.375, -0.004), chest=(0, 0.46, -0.008), neck=(0, 0.565, 0.0), head=(0, 0.63, 0.02),
                shoulder=(0.112, 0.525, -0.005), elbow=(0.196, 0.402, -0.015), wrist=(0.25, 0.302, 0.012)),
         hand=dict(size=0.080, r=0.128, long=0.86, curl=0.30, spread=0.13), foot=(0.043, 0.122, 0.0148, 0.0185)),
    dict(hs=1.06, m=1.0, w=1.0,
         J=dict(hip=(0.1, 0.355, -0.008), knee=(0.142, 0.208, 0.044), ankle=(0.142, 0.064, -0.016), toe=(0.156, 0.03, 0.088),
                spine=(0, 0.462, -0.002), chest=(0, 0.588, 0.0), neck=(0, 0.728, 0.026), head=(0, 0.796, 0.062),
                shoulder=(0.186, 0.69, 0.0), elbow=(0.302, 0.505, -0.024), wrist=(0.372, 0.336, 0.03)),
         hand=dict(size=0.116, r=0.119, long=0.96, curl=0.28, spread=0.105), foot=(0.058, 0.172, 0.0192, 0.0245)),
    dict(hs=1.02, m=1.17, w=1.14,
         J=dict(hip=(0.112, 0.345, -0.02), knee=(0.156, 0.202, 0.044), ankle=(0.152, 0.064, -0.016), toe=(0.168, 0.03, 0.092),
                spine=(0, 0.455, -0.006), chest=(0, 0.586, 0.006), neck=(0, 0.716, 0.056), head=(0, 0.78, 0.112),
                shoulder=(0.214, 0.69, 0.02), elbow=(0.342, 0.498, -0.008), wrist=(0.418, 0.322, 0.054)),
         hand=dict(size=0.130, r=0.124, long=0.94, curl=0.30, spread=0.10), foot=(0.064, 0.186, 0.0212, 0.027)),
]


def king(stage=2):
    S = Sculpt()
    baby, grand = stage == 0, stage == 2
    Q = AGE[stage]
    hs, m, w, J = Q["hs"], Q["m"], Q["w"], Q["J"]
    hq = Q["hand"]
    down = unit(np.array(J["wrist"]) - np.array(J["elbow"]) + np.array([-0.02, -0.12, 0.02]))
    H = Hand(J["wrist"], down, 0.75, hq["size"])
    knuckle, tip = H(0.64, 0, 0.02), H(0.64 + hq["long"], 0, -0.2)
    tl = [0.8, 1.05, 1.15][stage]
    ty, tz = J["hip"][1] + 0.01, J["hip"][2] - 0.088 * m
    tail = [(0, ty, tz), (0, ty - 0.01 * tl, tz - 0.09 * tl), (0, ty + 0.05 * tl, tz - 0.17 * tl), (0, ty + 0.16 * tl, tz - 0.20 * tl), (0, ty + 0.26 * tl, tz - 0.165 * tl)]
    Body(S, tail=tail, jaw=(0, -0.002 * hs, 0.012 * hs), pelvis=(0, J["hip"][1] + 0.02, J["hip"][2]), hand=knuckle, **J)
    S.joint("tips", H(0.64 + hq["long"] * 0.46, 0, -0.05), "fing", sym=True)
    S.joint("thumb", H(0.12, 0.28, -0.05), "hand", sym=True)
    S.joint("brow", (0.034 * hs, J["head"][1] + 0.07 * hs, J["head"][2] + 0.07 * hs), "head", sym=True)
    hp, sp, ch, nk, hd = J["hip"], J["spine"], J["chest"], J["neck"], J["head"]
    sh, el, wr = J["shoulder"], J["elbow"], J["wrist"]
    kn, an = J["knee"], J["ankle"]
    P_ = lambda x, y, z: (hd[0] + x * hs, hd[1] + y * hs, hd[2] + z * hs)
    R = lambda *r: tuple(x * hs for x in r)
    b7 = 0.8 if baby else 1.0

    # ---- trunk: pelvis, a proud round belly, a deep chest, the back sloping up to the shoulders
    S.ball((0, hp[1] + 0.012, hp[2] - 0.004), (0.126 * m, 0.086 * m, 0.1 * m), "hips", 0.05)
    S.ball((0, sp[1] - 0.012, sp[2] + 0.034), (0.134 * m, 0.108, (0.122 if baby else 0.114) * m), "spine", 0.06)
    if not baby:  # the arch of the ribs, and the belly hanging from it
        S.path([(0.022, ch[1] - 0.052, ch[2] + 0.112 * m), (0.066 * m, ch[1] - 0.088, ch[2] + 0.098 * m), (0.108 * m, ch[1] - 0.128, ch[2] + 0.050 * m)], [0.012, 0.013, 0.011], "chest", 0.045, sym=True)
    S.ball((0, ch[1] + 0.008, ch[2] + 0.004), (0.156 * m, 0.13 * b7, 0.118 * m), "chest", 0.06)
    S.ball((0, ch[1] + 0.068, ch[2] - 0.036), (0.15 * w, 0.08 * b7, 0.078 * m), "chest", 0.05)  # between the shoulders
    if not baby:
        S.ball((0.074 * m, ch[1] + 0.044, ch[2] + 0.080 * m), tuple(q * m for q in (0.106, 0.070, 0.030)), "chest", 0.055, sym=True, turn=(0.1, 0.34, -0.22))  # chest slabs
        S.ball((0.122 * m, ch[1] - 0.02, ch[2] - 0.022), (0.052 * m, 0.112, 0.066 * m), "chest", 0.035, sym=True, turn=(0, 0, 0.26))  # flanks
        S.limb((0, ch[1] + 0.09, ch[2] + 0.125 * m), (0, ch[1] - 0.008, ch[2] + 0.13 * m), 0.006, 0.009, "chest", 0.03, "-")  # the furrow of the breastbone
        S.path([(0.018, ch[1] - 0.026, ch[2] + 0.138 * m), (0.074 * m, ch[1] - 0.03, ch[2] + 0.124 * m), (0.128 * m, ch[1] + 0.004, ch[2] + 0.086 * m)], [0.0015, 0.0025, 0.0015], "chest", 0.03, "-", sym=True)  # the fold under them
        for i, (dy, r) in enumerate(((-0.055, 0.0032), (-0.073, 0.0026))):  # folds where the belly begins
            S.path([(0, ch[1] + dy, sp[2] + 0.156 * m), (0.05 * m, ch[1] + dy + 0.003, sp[2] + 0.146 * m), (0.09 * m, ch[1] + dy + 0.012, sp[2] + 0.116 * m)], [r, r, r * 0.4], "spine", 0.012, "-", sym=True)
    S.ball((0, sp[1] - 0.034, sp[2] + 0.034 + 0.128 * m), (0.0085, 0.0105, 0.012), "spine", 0.011, "-")  # navel
    # hardly any neck: thick cords rise from the shoulders to the skull
    S.limb((0, ch[1] + 0.08 * b7, ch[2] - 0.006), (0, hd[1] - 0.004, hd[2] - 0.02 * hs), 0.084 * m * (0.76 if baby else 1.1), 0.066 * hs * (0.84 if baby else 1.05), "neck", 0.045)
    S.limb((0.025, nk[1] + 0.012, nk[2] - 0.04), (sh[0] * 0.92, sh[1] + 0.024, sh[2] - 0.006), (0.045 if baby else 0.056) * m, 0.04 * m, "clav", 0.05, sym=True)
    # arms: round shoulders, a thick upper arm, a mighty forearm
    ua = 0.055 * m * (0.88 if baby else 1)
    S.ball(add(sh, (0.012, -0.014, 0)), (0.07 * m * b7, 0.077 * m * b7, 0.069 * m * b7), "arm", 0.035, sym=True, turn=(0, 0, 0.5))
    S.limb(sh, el, ua * 1.0, ua * 0.86, "arm", 0.03, sym=True)
    if not baby:
        S.ball(add(lerp(sh, el, 0.52), (-0.006, 0, 0.012)), (ua * 0.78, 0.074, ua * 0.86), "arm", 0.018, sym=True, turn=(0.15, 0, 0.54))
        S.ball(add(lerp(sh, el, 0.5), (0.004, 0.004, -0.022 * m)), (ua * 0.7, 0.078, ua * 0.74), "arm", 0.018, sym=True, turn=(0, 0, 0.54))
    S.ball(add(lerp(el, wr, 0.3), (0.004, 0, 0)), (0.058 * m, 0.088 * b7, 0.06 * m), "fore", 0.028, sym=True, turn=(-0.28, 0, 0.4))
    S.limb(el, wr, 0.047 * m, 0.036 * m * (0.9 if baby else 1), "fore", 0.025, sym=True)
    fans = hand(S, H, r=hq["r"], long=hq["long"], curl=hq["curl"], spread=hq["spread"], knob=[0.15, 0.8, 1.1][stage])
    # legs: short, bowed and strong
    S.ball(add(hp, (0.01, -0.012, -0.03)), (0.082 * m, 0.088 * m, 0.082 * m), "thigh", 0.045, sym=True)
    S.limb(add(hp, (0.01, -0.01, 0.005)), kn, 0.079 * m, 0.056 * m, "thigh", 0.035, sym=True)
    S.ball(add(kn, (0.002, 0.004, 0.014)), (0.046 * m, 0.046 * m, 0.042 * m), "shin", 0.025, sym=True)
    S.limb(kn, an, 0.052 * m, 0.039 * m, "shin", 0.025, sym=True)
    S.ball(add(lerp(kn, an, 0.34), (0.006, 0, -0.02)), (0.044 * m, 0.062 * b7, 0.042 * m), "shin", 0.025, sym=True)
    fw, fl, ft, fb = Q["foot"]
    foot(S, an, fw, fl, ft, fb)
    # tail
    rr = [q * [0.9, 1.0, 1.1][stage] for q in (0.028, 0.0235, 0.0205, 0.0185, 0.0175, 0.0185)]
    end = add(tail[-1], (0, 0.055 * tl, 0.055 * tl))
    whip(S, [(0, ty, tz + 0.04)] + tail[1:] + [end], rr, [f"tail{min(i, 4)}" for i in range(5)])

    # ---- the head: a domed skull, a heavy brow, a broad muzzle with a mouth that opens ----
    G = dict(mz=(0.049, 0.036, 0.046, -0.01, 0.079), lip=-0.0285, up=5.6, end=0.050, eye=(0.0355, 0.036, 0.0735, 0.0192), nose=(0.0135, 0.1175, 0.82)) if baby else \
        dict(mz=(0.063, 0.046, 0.060, -0.010, 0.086), lip=-0.0345, up=4.2, end=0.066, eye=(0.0345, 0.0430, 0.0775, 0.0182), nose=(0.0165, 0.1300, 1.10 if not grand else 1.3))
    mx, my, mzr, mc, mz0 = G["mz"]
    ly = lambda x: G["lip"] + G["up"] * x * x  # the line of the mouth: it turns up at the corners
    above = lambda p: (hd[1] + ly(np.clip(np.abs(p[..., 0]) / hs, 0, G["end"] * 1.15)) * hs) - p[..., 1]
    below = lambda p: -above(p)

    def lipline(a, dy=0.0, deep=0.0):
        """A point on the line of the mouth, `a` round the muzzle from its front, moved up by `dy` and in by `deep`."""
        x = 0.0
        for _ in range(4):
            r = math.sqrt(max(0.05, 1 - ((ly(x) - mc) / my) ** 2))
            x = (mx * r - deep) * math.sin(a)
        return P_(x, ly(x) + dy, mz0 + (mzr * r - deep) * math.cos(a))

    end = 1.40  # how far round the corners are
    cor = [(q - o) / hs for q, o in zip(lipline(end), hd)]
    face(S, P_(0.050, 0.008, 0.060), P_(*cor))
    if baby:
        S.ball(P_(0, 0.062, -0.012), R(0.092, 0.088, 0.098), "head", 0.03)
        S.ball(P_(0, 0.02, 0.0), R(0.086, 0.07, 0.086), "head", 0.03)
        S.ball(P_(0.05, 0.006, 0.05), R(0.036, 0.03, 0.034), "cheek", 0.03, sym=True)  # round cheeks
        S.path([P_(0.012, 0.076, 0.082), P_(0.036, 0.078, 0.077), P_(0.064, 0.06, 0.05)], [0.007 * hs, 0.008 * hs, 0.0055 * hs], "brow", 0.026, sym=True)
    else:
        S.ball(P_(0, 0.066, -0.016), R(0.088, 0.082, 0.098), "head", 0.03)
        S.ball(P_(0, 0.024, 0.0), R(0.084, 0.066, 0.084), "head", 0.03)
        S.ball(P_(0, 0.032, 0.046), R(0.068, 0.052, 0.046), "head", 0.03)  # the plate of the face
        S.ball(P_(0.057, 0.014, 0.046), R(0.032, 0.026, 0.034), "head", 0.026, sym=True)  # cheekbones
        S.ball(P_(0.053, 0.006, 0.070), R(0.019, 0.017, 0.022), "cheek", 0.022, sym=True)  # and the flesh that a smile bunches up
        br = 0.0185 if not grand else 0.0225
        S.path([P_(0.004, 0.071, 0.093), P_(0.034, 0.082, 0.087), P_(0.068, 0.068, 0.052)], [br * 0.86 * hs, br * hs, br * 0.7 * hs], "brow", 0.018, sym=True)
        S.limb(P_(0, 0.062, 0.084), P_(0, 0.028, 0.110), 0.0125 * hs, 0.013 * hs, "head", 0.022)  # a low bridge
    S.ball(P_(0, mc, mz0), R(mx, my, mzr), "head", 0.026, cut=above)
    S.ball(P_(0, -0.044, mz0 - 0.006), R(mx * 0.95, my * 0.86, mzr * 0.94), "jaw", 0.010, cut=below)
    S.ball(P_(0, -0.034, 0.026), R(0.072, 0.042, 0.062), "jaw", 0.026, cut=below)
    S.ball(P_(0, -0.066, mz0 + 0.018), R(mx * 0.42, 0.016, 0.018), "jaw", 0.02)  # chin
    S.ball(P_(cor[0] * 0.90, cor[1] - 0.002, cor[2] - 0.030), R(0.0155, 0.024, 0.031), "grin", 0.016, sym=True)  # where cheek joins cheek behind the corner of the mouth
    S.ball(P_(cor[0] * 0.86, cor[1] - 0.022, cor[2] - 0.030), R(0.018, 0.018, 0.034), "jaw", 0.022, sym=True)
    # inside: the roof and floor of the mouth, gums, teeth and tongue
    zf = mz0 + mzr  # the front of the lips
    with S.tagged("mouth"):
        S.ball(P_(0, G["lip"] + 0.002, mz0 - 0.004), R(mx * 0.78, my * 0.46, mzr * 0.84), "head", 0.005, "-")
        S.ball(P_(0, G["lip"] - 0.004, mz0 - 0.006), R(mx * 0.74, my * 0.42, mzr * 0.82), "jaw", 0.005, "-")
    arch = lambda a, back, wide: ((mx * wide) * math.sin(a), mz0 - 0.006 + (mzr - back) * math.cos(a))
    for bone, sgn, back, wide, y0 in (("head", -1, 0.0165, 0.655, 0.0098), ("jaw", 1, 0.0215, 0.59, -0.0165)):
        with S.tagged("gum"):
            ring = [arch(a, back, wide) for a in np.linspace(-1.35, 1.35, 9)]
            S.path([P_(x, G["lip"] + y0 + G["up"] * x * x * 0.6, z) for x, z in ring], [0.0062 * hs] * 9, bone, 0.006)
        with S.tagged("tooth"):
            # one smooth wall round the gum, which the shader parts into teeth (a smile shows the upper ones), and four fangs
            at = lambda a, down: (lambda x, z: P_(x, G["lip"] + y0 + G["up"] * x * x * 0.6 + sgn * down, z))(*arch(a, back, wide))
            for down in (0.003, 0.007, 0.0105) if baby else (0.003, 0.008, 0.013, 0.0165)[:4 if sgn < 0 else 3]:
                S.path([at(a, down * (1 - 0.35 * max(0, abs(a) - 0.6))) for a in np.linspace(-1.2, 1.2, 13)], [0.0036 * hs] * 13, bone, 0.0045)
            for a in (-3.5 * 0.205, 3.5 * 0.205):
                S.limb(at(a, 0.006), at(a, (0.0140 if baby else 0.0245) - (0 if sgn < 0 else 0.004)), 0.0046 * hs, (0.0030 if baby else 0.0018) * hs, bone, 0.002)
    with S.tagged("tongue"):
        S.ball(P_(0, G["lip"] - 0.0135, mz0 + 0.000), R(mx * 0.46, 0.0085, mzr * 0.66), "jaw", 0.004, turn=(0.06, 0, 0))
        S.limb(P_(0, G["lip"] - 0.0035, mz0 - 0.02), P_(0, G["lip"] - 0.0045, mz0 + mzr * 0.45), 0.0016 * hs, 0.0012 * hs, "jaw", 0.006, "-")
    # eye sockets and lower lids
    ex, ey, ez, er = G["eye"]
    S.ball(P_(ex + 0.001, ey, ez + 0.012), R(er * 1.12, er * (1.0 if baby else 0.92), er * 1.0), "head", 0.009, "-", sym=True)
    S.ball(P_(ex + 0.002, ey - er * 1.16, ez - 0.001), R(er * 1.04, er * 0.36, er * 0.62), "head", 0.008, sym=True, turn=(0.25, 0.42, 0))
    # nose: low and broad, with spreading wings, the nostrils commas
    ny, nz_, nn_ = G["nose"]
    S.ball(P_(0, ny + 0.002, nz_), R(0.0105 * nn_, 0.009 * nn_, 0.0095), "head", 0.009)
    S.ball(P_(0.0142 * nn_, ny - 0.0005, nz_ - 0.0050), R(0.0118 * nn_, 0.0088 * nn_, 0.0102), "head", 0.007, sym=True)
    nostril = [P_(0.0056 * nn_, ny - 0.0055 * nn_, nz_ + 0.0078), P_(0.0112 * nn_, ny - 0.002, nz_ + 0.0066), P_(0.0170 * nn_, ny - 0.0036 * nn_, nz_ + 0.0008)]
    S.path(nostril, [0.0032 * nn_ * hs, 0.0042 * nn_ * hs, 0.002 * nn_ * hs], "head", 0.003, "-", sym=True)
    S.limb(P_(0, ny - 0.013, zf - 0.003), P_(0, G["lip"] + 0.010, zf + 0.004), 0.0028 * hs, 0.0034 * hs, "head", 0.006, "-")  # the furrow down the lip
    if not baby:  # folds from the wings of the nose round the muzzle
        S.path([P_(0.030, ny + 0.004, nz_ - 0.010), P_(0.050, ny - 0.014, nz_ - 0.020), P_(0.061, G["lip"] + 0.028, mz0 + 0.008)], [0.0030 * hs, 0.0026 * hs, 0.0004 * hs], "head", 0.018, "-", sym=True)
    # lips: a soft roll along each edge of the mouth
    q = 0.76 if baby else 1.0
    us = np.linspace(0, 1, 9)
    part = np.clip((us - 0.55) / 0.45, 0, 1) ** 1.5 * 0.5  # how far each point has left its own jaw for the corner's half way
    S.seam([lipline(u * end, 0.0066 * q * (1 - 0.86 * u ** 2.5), 0.0036) for u in us], [q * hs * (0.0080 - 0.0040 * u ** 1.6) for u in us], part, ["head"] * 6 + ["grin"] * 2, 0.010)
    S.seam([lipline(u * end, -0.0066 * q * (1 - 0.86 * u ** 2.5), 0.0062 - 0.0026 * u) for u in us], [q * hs * (0.0074 - 0.0034 * u ** 1.6) for u in us], 1 - part, ["jaw"] * 6 + ["grin"] * 2, 0.014)
    S.limb(P_(-0.016, -0.0600, mz0 + mzr * 0.80), P_(0.016, -0.0600, mz0 + mzr * 0.80), 0.004 * hs, 0.004 * hs, "jaw", 0.016, "-")  # the dip between lip and chin
    for s in (1, -1):
        S.crisp.append((A3(lipline(0.5 * end)) * [s, 1, 1], 0.045 * hs, 0.009))
    # ears: a cupped shell
    ea = P_(0.1, 0.03, -0.012) if baby else P_(0.096, 0.040, -0.014)
    esz = [1.28, 1.12, 0.98][stage]
    S.ball(ea, R(0.014 * esz, 0.034 * esz, 0.026 * esz), "ear", 0.012, sym=True, turn=(0.15, -0.35, 0.12))
    S.ball(add(ea, R(0.011, 0.0, 0.007)), R(0.009 * esz, 0.023 * esz, 0.0165 * esz), "ear", 0.007, "-", sym=True, turn=(0.15, -0.35, 0.12))
    if grand:  # the crested crown of an old king
        S.ball(P_(0, 0.112, -0.034), R(0.05, 0.05, 0.08), "head", 0.05, turn=(-0.2, 0, 0))
    hc = H(0.75, 0.05, -0.04)
    S.focus = [(A3(P_(0, 0.004, 0.09)), 0.09 * hs, 2.3)] + [(A3((hc[0] * s, hc[1], hc[2])), 0.085 * hq["size"] / 0.118, 1.7) for s in (1, -1)] + [(A3(((an[0] + 0.01) * s, 0.02, an[2] + fl * 0.75)), 0.07 * fl / 0.172, 1.6) for s in (1, -1)]

    eyes = dict(at=P_(ex, ey, ez), r=er * hs, turn=0.1, tilt=[0.0, 0.04, 0.10][stage], iris="#8a4a14" if not grand else "#9a6a24", iris2="#eaa63c", scale=[0.94, 0.90, 0.84][stage], white="#e8d8be")

    def paint(P: Paint, p, n):
        base, dark, copper, gold = (("#a8683a", "#6e4128", "#cf8444", "#ffdca0"), ("#8f4b22", "#3d2217", "#b5622a", "#ffd488"), ("#5e3a28", "#33211b", "#94582c", "#f3d9a4"))[stage]
        mask, muzzle, skin, paw, pad = (("#b9c6d2", "#f6d2b6", "#ecc0a6", "#b08878", "#dca894"), ("#7f97ad", "#e6b894", "#cfa48c", "#8a6c60", "#c0937f"), ("#6a849b", "#d2a588", "#947469", "#70594f", "#9c7668"))[stage]
        P.colour(1, base)
        P.hair(1, [0.42, 0.28, 0.28][stage])
        P.gloss[:] = 0.16
        P.colour(P.noise(9, 1) * 0.5, dark)
        P.lie(1, (0, -0.85, -0.18))
        limbs = np.abs(p[:, 0]) > sh[0] * 1.05
        P.lie(limbs * 1.0, np.stack([np.sign(p[:, 0]) * 0.35, np.full(len(p), -0.8), np.full(len(p), -0.25)], 1))
        k = [0.62, 1.0, 1.22][stage]
        P.locks(1, 0.058 * k, copper, 0.05)
        # the dark parts: crown, spine, tail, the backs of the arms and legs
        back = P.mask(p[:, 2] + 0.045, 0.045)
        P.colour(back * 0.6, dark)
        shins = P.limb(kn, an, 0.085, 0.075, 0.03, sym=True)
        P.colour(shins * 0.85, dark)
        P.locks(shins, 0.058 * k, base, 0.03)
        fore = P.limb(lerp(el, wr, 0.05), wr, 0.10, 0.075, 0.03, sym=True)
        P.colour(fore * 0.85, dark)
        P.locks(fore, 0.084 * k, base, 0.05)
        if grand:  # worn short above the knuckles it walks on
            for t, long in ((0.62, 0.055), (0.80, 0.036), (0.96, 0.020)):
                P.locks(P.ball(lerp(el, wr, t), (0.095, 0.050, 0.095), 0.02, sym=True), long * k, base, 0.05)
        P.colour(fore * P.noise(16, 3) * 0.3, copper)
        # the mantle: long gold over the shoulders, nape and upper back
        man = np.maximum(P.ball((0, sh[1] + 0.004, sh[2] - 0.03), (sh[0] + 0.075 * m, 0.105 * m, 0.13 * m), 0.045), P.ball((0, ch[1] + 0.05, ch[2] - 0.1), (0.17 * m, 0.13, 0.1), 0.04))
        P.colour(man * 0.85, ('#dda05a', '#d98a38', '#a8794a')[stage])
        P.locks(man, 0.112 * k, gold, 0.14)
        P.lie(man, np.stack([np.sign(p[:, 0]) * np.minimum(1, np.abs(p[:, 0]) * 9) * 0.75, np.full(len(p), -0.55), np.where(p[:, 2] > sh[2] + 0.02, 0.35, -0.45)], 1))
        if grand:  # the silver saddle
            silver = P.ball((0, sp[1] + 0.06, sp[2] - 0.13), (0.19, 0.17, 0.1), 0.05)
            P.colour(silver, "#b3a48e")
            P.locks(silver, 0.09, "#f3ead8", 0.16)
            P.fine = P.fine * (1 - silver * 0.25)
        tl_ = np.clip(P.of("tail0", "tail1", "tail2", "tail3", "tail4") * 3 - 1.4, 0, 1)
        P.lie(tl_, np.stack([p[:, 0] * 6, np.full(len(p), 0.75), np.full(len(p), -0.35)], 1))
        P.locks(tl_, 0.034 * k, copper, 0.25)
        tuft = P.ball(end, 0.075 * tl, 0.03)
        P.locks(tuft, 0.06 * k, gold, 0.35)
        P.colour(tuft * 0.6, copper)
        # ---- bare skin: chest and belly, face, ears, hands and feet ----
        front = P.mask(-n[:, 2] + 0.22, 0.22)
        rag = (P.noise(38, 11) - 0.5) * 0.03
        if baby:
            cs = P.mask(d_ball(p, A3((0, sp[1] + 0.03, sp[2] + 0.12)), A3((0.066, 0.1, 0.075))) + rag * 0.4, 0.014) * front
        else:
            cs = np.maximum(P.mask(d_ball(p, A3((0, ch[1] + 0.024, ch[2] + 0.135 * m)), A3((0.136 * m, 0.096, 0.085))) + rag, 0.014), P.mask(d_ball(p, A3((0, sp[1] - 0.002, sp[2] + 0.15 * m)), A3((0.092 * m, 0.112, 0.085))) + rag, 0.014)) * front
        P.colour(cs, skin)
        P.colour(cs * P.ball((0, sp[1] - 0.02, sp[2] + 0.17 * m), (0.09 * m, 0.09, 0.07), 0.05) * 0.25, muzzle)  # a paler belly
        P.colour(cs * P.noise(22, 5) * 0.35, mask)  # a bluish bloom under the skin
        P.colour(cs * P.noise(70, 6) ** 2 * 0.3, paw)
        P.hair(cs, 0.0)
        P.locks(cs > 0.35, 0.0)
        P.sheen(cs, 0.3)
        edge = np.clip(1 - np.abs(cs - 0.18) * 6, 0, 1)
        P.locks(edge * (cs < 0.36), 0.045 * k, gold, 0.1)
        z = (p - A3(hd)) / hs
        fz = np.array([0, 0.006, 0.112]) if not baby else np.array([0, 0.012, 0.115])
        ragged = (P.noise(70 / hs, 8) - 0.5) * 0.012 + (P.noise(150 / hs, 9) - 0.5) * 0.006  # the hairline is uneven
        face = P.mask(d_ball(z, fz, np.array([0.077, 0.070, 0.082]) if not baby else np.array([0.068, 0.068, 0.075])) + ragged, 0.007)
        lobes = P.mask(d_ball(np.abs(z) * [1, 0, 0] + z * [0, 1, 1], np.array([0.034, 0.054, 0.085]), np.array([0.044, 0.036, 0.047])) + ragged, 0.007)
        corners = P.mask(d_ball(np.abs(z) * [1, 0, 0] + z * [0, 1, 1], np.array(cor) - [0.004, 0.004, 0.008], np.array([0.020, 0.024, 0.024])) + ragged, 0.007)
        face = np.maximum(np.maximum(face, lobes), corners)
        # the head's own hair: a dark cap swept back into a crest, gold ruffs down the cheeks
        hb = P.ball(P_(0, 0.03, -0.01), R(0.16, 0.15, 0.15), 0.02) * (1 - face)
        P.lie(hb, np.stack([np.sign(z[:, 0]) * np.minimum(1, np.abs(z[:, 0]) * 14) * 0.6, 0.35 - np.clip(-z[:, 1] * 12, 0, 1), np.full(len(p), -0.75)], 1))
        P.colour(hb * 0.8, copper)
        P.locks(hb, 0.062 * k * hs, gold, 0.10)
        cap = P.ball(P_(0, 0.135, -0.035), R(0.062, 0.07, 0.115), 0.03) * (1 - face)
        P.colour(cap * 0.85, dark)
        P.locks(cap, [0.055, 0.088, 0.105][stage] * hs, copper, [0.5, 0.26, 0.12][stage])
        ruff = P.ball(P_(0.088, -0.016, 0.018), R(0.04, 0.062, 0.05), 0.018, sym=True) * (1 - face)
        P.colour(ruff * 0.7, gold)
        P.locks(ruff, [0.045, 0.08, 0.11][stage] * hs, gold, 0.14)
        P.lie(ruff, np.stack([np.sign(z[:, 0]) * 0.75, np.full(len(p), -0.6), np.full(len(p), -0.25)], 1))
        P.locks(P.ball(P_(0, -0.074, 0.05), R(0.05, 0.034, 0.05), 0.014) * (0.8 if not grand else 0), 0.024 * hs)  # short under the chin, clear of the mouth when it opens
        P.locks(np.minimum(1, face * 3), 0.0)
        with P.lay():
            P.locks(P.on(S, "mouth", soft=0.002, off=0.010 * hs), 0.0)  # and none on the floor of the mouth
        # the face: a blue-grey mask, a warm pale muzzle
        P.colour(face, mask)
        mm = P.mask(d_ball(z, A3((0, mc - 0.006, mz0 + 0.012)), A3((mx * 1.10, my * 1.18, mzr * 1.05))) + (P.noise(60 / hs, 12) - 0.5) * 0.008, 0.012)
        mm = np.maximum(mm, P.mask(d_ball(np.abs(z) * [1, 0, 0] + z * [0, 1, 1], np.array(cor) + [0, 0, -0.004], np.array([0.016, 0.020, 0.018])), 0.012))  # and the corners of the mouth with it
        P.colour(mm * face, muzzle)
        P.hair(face, 0.0)
        P.colour(P.ball(P_(ex, ey, ez + 0.004), R(er * 1.8, er * 1.45, 0.03), 0.008, sym=True) * 0.24, paw)  # shadowed lids
        P.colour(P.path([P_(0.006, 0.074, 0.105), P_(0.034, 0.086, 0.1), P_(0.066, 0.07, 0.06)], 0.013 * hs, 0.01) * 0.5, muzzle)
        P.colour(P.noise(26, 5) * [0.08, 0.22, 0.28][stage] * face, paw)
        if baby:
            P.colour(P.ball(P_(0.052, 0.004, 0.075), R(0.024, 0.02, 0.03), 0.014, sym=True) * 0.35, '#f0a890')  # rosy cheeks
        P.colour(P.noise(90, 6) ** 3 * 0.3 * face, paw)
        P.colour(P.ball(P_(0, ny + 0.0005, nz_ + 0.001), R(0.028 * nn_, 0.0125 * nn_, 0.017), 0.006) * 0.55, paw)  # nose
        lips = P.path([lipline(u * end) for u in us], 0.0125 * hs * q, 0.007)
        P.colour(lips * 0.5, ("#c9786a", "#a35d50", "#7d4a42")[stage])
        P.colour(P.path(nostril, 0.0036 * nn_ * hs, 0.0014) * 0.95, "#1d0f0d")
        P.sheen(face, 0.42)
        er_ = P.ball(ea, R(0.02 * esz, 0.036 * esz, 0.028 * esz), 0.006, sym=True)
        P.colour(er_, mask)
        P.colour(er_ * P.ball(add(ea, R(0.012, 0, 0.007)), R(0.01, 0.026 * esz, 0.02 * esz), 0.006, sym=True) * 0.6, pad)
        P.hair(er_, 0.0)
        P.locks(er_, 0.0)
        # hands and feet: dark leather, paler pads, near-black nails
        hm = np.clip((P.of('hand', 'fing', 'tips', 'thumb') - 0.62) * 5 + (P.noise(60, 13) - 0.5), 0, 1)
        P.colour(hm, paw)
        P.colour(hm * P.noise(30, 4) * 0.5, pad)
        side = np.sign(p[:, 0])
        palm = np.clip(-(n[:, 0] * side * H.w[0] + n[:, 1] * H.w[1] + n[:, 2] * H.w[2]) * 1.6 - 0.2, 0, 1)
        P.colour(hm * palm * 0.8, pad)
        P.hair(hm, 0.0)
        P.locks(hm, 0.0)
        P.sheen(hm, 0.35)
        ft_ = np.clip((P.of('foot', 'toes') - 0.62) * 5 + (P.noise(60, 13) - 0.5), 0, 1)
        P.colour(ft_, paw)
        P.colour(ft_ * P.noise(30, 4) * 0.5, pad)
        P.colour(ft_ * P.mask(p[:, 1] - 0.012, 0.01) * 0.7, pad)
        P.hair(ft_, 0.0)
        P.locks(ft_, 0.0)
        if grand:  # a king's beard and white brows
            beard = np.maximum(P.path([P_(0, -0.066, 0.09), P_(0, -0.088, 0.062), P_(0, -0.09, 0.03)], 0.034 * hs, 0.012), P.path([P_(0.066, -0.026, 0.045), P_(0.056, -0.062, 0.052), P_(0.028, -0.078, 0.07)], 0.028 * hs, 0.012)) * P.mask((z[:, 1] + 0.054) * hs, 0.008)
            P.colour(beard, "#d9ccb6")
            P.hair(beard, 0.6)
            P.locks(np.clip(beard * 2.2 - 1.2, 0, 1), 0.10 * hs, "#fff6e2", 0.10)  # (rooted only where the skin is well under hair, or they come out pink)
            P.lie(beard, (0, -1, 0.25))
        if not baby:
            bw_ = P.path([P_(0.014, 0.088, 0.108), P_(0.036, 0.097, 0.1), P_(0.066, 0.081, 0.064)], 0.0085 * hs, 0.006)
            P.colour(bw_ * 0.5, dark if not grand else "#cfc4b0")
            P.hair(bw_, 0.25)
            P.locks(bw_ > 0.4, 0.024 if not grand else 0.036, copper if not grand else "#fff6e2", 0.5)
        edge_ = 0.03 if P.coat else 0.3
        P.fur[(face > edge_) | (hm > edge_) | (ft_ > edge_) | (cs > edge_)] = 0  # no stubble
        P.soft = np.where(face > 0.3, [0.55, 0.85, 0.95][stage], P.soft)
        smile = np.maximum(P.ball(P_(*cor), R(0.026, 0.024, 0.032), 0.016, sym=True), P.ball(P_(0.060, G["lip"] + 0.024, mz0 - 0.006), R(0.026, 0.024, 0.034), 0.016, sym=True))
        P.soft = P.soft * (1 - 0.6 * smile)  # the fold of a smile is no black hole
        P.made(P.fur < 0.05, "skin")
        # where the bare skin folds
        P.crease((P.fur < 0.05) & (P.long < 0.012), np.zeros(3))
        each = lambda v: np.stack([side * v[0], np.full(len(p), v[1]), np.full(len(p), v[2])], 1)
        old = [0.0, 0.42, 0.8][stage]
        P.crease(cs * P.ball((0, ch[1] - 0.055, sp[2] + 0.14 * m), (0.12 * m, 0.035, 0.08), 0.03), (0, 0.55 * old, 0.1))
        P.crease(P.ball(P_(0, 0.088, 0.09), R(0.07, 0.022, 0.05), 0.012), (0, 0.6 * old, 0))
        for s_ in (1, -1):
            e = p - A3((ex * hs * s_, hd[1] + ey * hs, hd[2] + ez * hs))
            r_ = np.linalg.norm(e, axis=1)
            ring = P.mask(np.abs(r_ - er * hs * 1.75) - er * hs * 0.55, 0.004) * np.clip(0.75 - e[:, 1] / (er * hs), 0, 1)
            P.crease(ring, (0, 0.75 * old, 0))
        P.crease(P.ball(P_(0.058, 0.0, mz0 + 0.002), R(0.02, 0.026, 0.03), 0.012, sym=True), each((0.30 * old, 0.05, 0.15 * old)))
        P.crease(lips, np.stack([np.full(len(p), 0.35), np.zeros(len(p)), np.zeros(len(p))], 1))
        hu = each(H.u)
        P.crease(P.of("hand") * hm, hu * 0.10)
        P.crease(P.of("fing", "tips", "thumb"), hu * 0.06)
        for pts, rr, _ in fans:
            for j in (1, 2):
                P.crease(P.ball(H(*pts[j]), rr * 0.95 * H.k, 0.005, sym=True), hu * 0.75)
        P.crease(P.of("toes"), (0, 0, 0.35))
        P.crease(P.of("foot") * P.ball((an[0], 0.06, an[2] + 0.03), (0.07, 0.025, 0.05), 0.02, sym=True), (0, 0.25, 0.3))
        # nails, teeth, gums, tongue
        nl = P.on(S, "nail", soft=0.0012, off=0.0006)
        P.colour(nl, ("#6b4a44", "#2a2021", "#1f1919")[stage])
        P.made(nl > 0.5, "horn")
        with P.lay():
            inner = P.on(S, "mouth", soft=0.003, off=0.0012)
            gum, tooth, tong = P.on(S, "gum", soft=0.002, off=0.001), P.on(S, "tooth", soft=0.0009, off=0.0016), P.on(S, "tongue", soft=0.002, off=0.001)
        wet = np.maximum.reduce([inner, gum, tong])
        P.hair(np.maximum(wet, tooth), 0)
        P.locks(np.maximum(wet, tooth), 0)
        hollow = P.within(S, "mouth", 0.0045 * hs)  # nothing grows in there
        P.hair(hollow, 0)
        P.locks(hollow > 0.05, 0)
        P.colour(hollow * 0.75, "#8a4a44")
        P.colour(inner, "#6d2c2c")
        P.colour(gum, "#b05a58")
        P.colour(tong, "#c4625e")
        P.colour(tooth, "#f6e6c4")
        upper = P.of("jaw") < 0.5
        ty_ = (z[:, 1] - G["lip"] - G["up"] * z[:, 0] ** 2 * 0.6) * np.where(upper, -1, 1) + np.where(upper, 0.0098, 0.0165)
        P.lie(tooth > 0.5, np.stack([np.zeros(len(p)), np.clip(ty_ / 0.006 - 1, -1, 1) * 0.5, np.zeros(len(p))], 1))  # (the shader parts them)
        P.made(wet > 0.5, "wet")
        P.made(tooth > 0.5, "tooth")
    v = H.v * (1 if H.v[2] > 0 else -1)
    return S, paint, dict(eyes=eyes, lid=("#8ea3b3", "#64798c", "#4d6274")[stage], coat=[0.05, 0.05, 0.055][stage], teeth=[round(float(q), 4) for q in (mx * 0.67 * hs, (mzr - 0.015) * hs, hd[2] + (mz0 - 0.006) * hs, 0.205)], strand=1.0, gape=0.5, head=round(hs, 3), grip=[round(float(x), 3) for x in v],
                          skin=48000, shell=7000, grain=[0.35, 1.0, 1.15][stage], tress=dict(gap=0.135, wide=0.125, least=0.0065, wild=0.10, weight=[1.0, 1.25, 1.8][stage], curl=[0.15, 0.25, 0.5][stage]))

# ---- the young: modelled on their drawings (design/sheets/monkey0.webp and monkey1.webp), measured off them with a ruler.
# A baby all head and ears; and a gentle giant, shoulders like boulders and arms that all but reach the ground.
YOUNG = [
    dict(hs=1.87,
         J=dict(hip=(0.056, 0.185, -0.008), knee=(0.070, 0.116, 0.016), ankle=(0.072, 0.050, -0.012), toe=(0.080, 0.026, 0.050),
                spine=(0, 0.272, 0.0), chest=(0, 0.368, -0.004), neck=(0, 0.452, -0.008), head=(0, 0.53, -0.004),
                shoulder=(0.098, 0.412, -0.008), elbow=(0.158, 0.328, -0.020), wrist=(0.205, 0.250, 0.008)),
         hand=dict(size=0.086, r=0.136, long=0.72, curl=0.34, spread=0.13), foot=(0.043, 0.110, 0.0152, 0.0185),
         head=dict(mz=(0.048, 0.031, 0.037, -0.0020, 0.0535), lip=-0.0095, up=11.0, end=0.030, eye=(0.0338, 0.0390, 0.0632, 0.0202), nose=(0.0190, 0.0910, 0.54), inner=0.60, turn=0.80)),
    dict(hs=1.2,
         J=dict(hip=(0.094, 0.312, -0.010), knee=(0.122, 0.186, 0.034), ankle=(0.120, 0.064, -0.016), toe=(0.134, 0.032, 0.090),
                spine=(0, 0.425, -0.008), chest=(0, 0.560, -0.010), neck=(0, 0.690, 0.006), head=(0, 0.752, 0.058),
                shoulder=(0.204, 0.660, -0.014), elbow=(0.290, 0.446, -0.034), wrist=(0.322, 0.268, 0.022)),
         hand=dict(size=0.146, r=0.146, long=0.82, curl=0.46, spread=0.09), foot=(0.064, 0.150, 0.0215, 0.0262),
         head=dict(mz=(0.0700, 0.0600, 0.0610, -0.0230, 0.0790), lip=-0.0400, up=6.0, end=0.050, eye=(0.0340, 0.0590, 0.0775, 0.0200), nose=(0.0310, 0.1270, 1.12), inner=1.0, turn=1.00)),
]


def monkey(stage):
    if stage == 2:
        return king()
    S = Sculpt()
    baby = stage == 0
    Q = YOUNG[stage]
    hs, J, hq, G = Q["hs"], Q["J"], Q["hand"], Q["head"]
    pick = lambda a, b: a if baby else b
    down = unit(np.array(J["wrist"]) - np.array(J["elbow"]) + np.array(pick([-0.02, -0.04, 0.02], [-0.045, -0.10, 0.0])))
    H = Hand(J["wrist"], down, 0.72, hq["size"])
    hp, sp, ch, nk, hd = J["hip"], J["spine"], J["chest"], J["neck"], J["head"]
    sh, el, wr = J["shoulder"], J["elbow"], J["wrist"]
    kn, an = J["knee"], J["ankle"]
    Body(S, tail=[], jaw=(0, 0.004 * hs, pick(0.006, 0.014) * hs), pelvis=(0, hp[1] + 0.02, hp[2]), hand=H(0.64, 0, 0.02), **J)
    S.joint("tips", H(0.64 + hq["long"] * 0.46, 0, -0.05), "fing", sym=True)
    S.joint("thumb", H(0.12, 0.28, -0.05), "hand", sym=True)
    ex, ey, ez, er = G["eye"]
    S.joint("brow", (ex * hs, hd[1] + (ey + er * 1.5) * hs, hd[2] + (ez - 0.004) * hs), "head", sym=True)
    P_ = lambda x, y, z: (hd[0] + x * hs, hd[1] + y * hs, hd[2] + z * hs)
    R = lambda *r: tuple(x * hs for x in r)

    # ---- the trunk ----
    if baby:  # a pear: narrow shoulders, a pot belly stuck out in front and a round behind
        S.ball((0, hp[1] + 0.018, -0.012), (0.098, 0.066, 0.086), "hips", 0.04)
        S.ball((0, sp[1] + 0.006, 0.026), (0.117, 0.096, 0.110), "spine", 0.04)
        S.ball((0, ch[1] + 0.006, -0.006), (0.084, 0.074, 0.074), "chest", 0.05)
        S.ball((0.044, hp[1] + 0.006, -0.060), (0.054, 0.056, 0.052), "thigh", 0.03, sym=True)
        S.limb((0, ch[1] + 0.05, -0.006), (0, hd[1] - 0.01, -0.006), 0.062, 0.066, "neck", 0.04)
        S.limb((0.03, nk[1] - 0.006, -0.012), (sh[0] * 0.9, sh[1] + 0.008, sh[2]), 0.044, 0.040, "clav", 0.04, sym=True)
    else:  # a barrel, with a hump of muscle behind the neck
        S.ball((0, hp[1] + 0.012, -0.012), (0.146, 0.086, 0.122), "hips", 0.05)
        S.ball((0, sp[1] + 0.006, 0.004), (0.156, 0.120, 0.138), "spine", 0.06)
        S.ball((0, ch[1] + 0.016, -0.006), (0.178, 0.132, 0.146), "chest", 0.06)
        S.ball((0, ch[1] + 0.128, -0.058), (0.170, 0.088, 0.098), "chest", 0.06)  # the hump
        S.ball((0.080, ch[1] + 0.042, 0.088), (0.104, 0.070, 0.050), "chest", 0.05, sym=True, turn=(0.1, 0.34, -0.2))  # the chest
        S.limb((0, ch[1] + 0.07, 0.150), (0, ch[1] - 0.01, 0.154), 0.004, 0.006, "chest", 0.03, "-")
        S.ball((0.062, hp[1] - 0.012, -0.066), (0.082, 0.080, 0.072), "thigh", 0.045, sym=True)
        S.limb((0, nk[1] - 0.02, -0.014), (0, hd[1] + 0.02, hd[2] - 0.030), 0.106, 0.092, "neck", 0.05)
        S.limb((0.046, nk[1] + 0.066, -0.030), (sh[0] * 0.94, sh[1] + 0.034, sh[2]), 0.076, 0.070, "clav", 0.05, sym=True)  # from the skull straight down to the shoulder
    # ---- arms ----
    if baby:
        S.ball(add(sh, (0.004, -0.004, 0)), 0.049, "arm", 0.03, sym=True)
        S.limb(sh, el, 0.044, 0.039, "arm", 0.03, sym=True)
        S.limb(el, wr, 0.040, 0.029, "fore", 0.025, sym=True)
        S.ball(lerp(el, wr, 0.3), (0.040, 0.044, 0.040), "fore", 0.02, sym=True)
    else:
        S.ball(add(sh, (0.014, 0.0, 0)), (0.084, 0.094, 0.084), "arm", 0.045, sym=True, turn=(0, 0, 0.35))
        S.limb(sh, el, 0.070, 0.060, "arm", 0.035, sym=True)
        S.ball(add(lerp(sh, el, 0.55), (-0.004, 0, 0.016)), (0.058, 0.082, 0.060), "arm", 0.025, sym=True, turn=(0.1, 0, 0.36))
        S.ball(add(lerp(el, wr, 0.28), (0.004, 0, 0)), (0.070, 0.092, 0.070), "fore", 0.03, sym=True, turn=(-0.2, 0, 0.18))
        S.limb(el, wr, 0.060, 0.046, "fore", 0.03, sym=True)
    fans = hand(S, H, r=hq["r"], long=hq["long"], curl=hq["curl"], spread=hq["spread"], knob=pick(0.1, 0.6))
    # ---- legs: short, thick and a little bowed ----
    if baby:
        S.limb(add(hp, (0.008, -0.004, 0)), kn, 0.056, 0.047, "thigh", 0.035, sym=True)
        S.limb(kn, an, 0.045, 0.036, "shin", 0.025, sym=True)
        S.ball(add(kn, (0, 0, 0.004)), 0.044, "shin", 0.025, sym=True)
    else:
        S.limb(add(hp, (0.012, -0.006, 0)), kn, 0.086, 0.066, "thigh", 0.04, sym=True)
        S.ball(add(kn, (0.002, 0.002, 0.008)), (0.060, 0.056, 0.054), "shin", 0.03, sym=True)
        S.limb(kn, an, 0.062, 0.047, "shin", 0.03, sym=True)
    fw, fl, ft, fb = Q["foot"]
    foot(S, an, fw, fl, ft, fb)

    # ---- the head ----
    mx, my, mzr, mc, mz0 = G["mz"]
    ly = lambda x: G["lip"] + G["up"] * x * x  # the line of the mouth: it turns up at the corners
    above = lambda p: (hd[1] + ly(np.clip(np.abs(p[..., 0]) / hs, 0, G["end"] * 1.15)) * hs) - p[..., 1]
    below = lambda p: -above(p)

    def lipline(a, dy=0.0, deep=0.0):
        """A point on the line of the mouth, `a` round the muzzle from its front, moved up by `dy` and in by `deep`."""
        x = 0.0
        for _ in range(4):
            r = math.sqrt(max(0.05, 1 - ((ly(x) - mc) / my) ** 2))
            x = (mx * r - deep) * math.sin(a)
        return P_(x, ly(x) + dy, mz0 + (mzr * r - deep) * math.cos(a))

    end = G["turn"]  # how far round the corners are
    cor = [(q - o) / hs for q, o in zip(lipline(end), hd)]
    face(S, pick(P_(0.050, 0.012, 0.058), P_(0.050, 0.030, 0.064)), P_(*cor))
    iq = G["inner"]  # teeth and tongue, and all the small lines of the face, are this much finer
    if baby:
        S.ball(P_(0, 0.066, -0.004), R(0.0915, 0.0865, 0.0865), "head", 0.03)
        S.ball(P_(0, 0.018, 0.006), R(0.078, 0.052, 0.070), "head", 0.04)
        S.ball(P_(0.044, 0.008, 0.042), R(0.034, 0.030, 0.030), "cheek", 0.03, sym=True)
        S.path([P_(0.010, 0.066, 0.0750), P_(0.030, 0.070, 0.0700), P_(0.052, 0.060, 0.0540)], [0.0045 * hs, 0.0055 * hs, 0.004 * hs], "brow", 0.024, sym=True)
    else:
        S.ball(P_(0, 0.066, -0.012), R(0.070, 0.080, 0.092), "head", 0.03)
        S.ball(P_(0, 0.018, 0.002), R(0.080, 0.070, 0.080), "head", 0.035)
        S.ball(P_(0, 0.044, 0.046), R(0.062, 0.054, 0.042), "head", 0.03)  # the plate of the face
        S.ball(P_(0.050, 0.024, 0.052), R(0.026, 0.024, 0.030), "cheek", 0.026, sym=True)
        S.path([P_(0.005, 0.083, 0.0800), P_(0.032, 0.090, 0.0775), P_(0.060, 0.078, 0.0480)], [0.0125 * hs, 0.0165 * hs, 0.0115 * hs], "brow", 0.02, sym=True)  # two round brows
        S.limb(P_(0, 0.074, 0.076), P_(0, 0.044, 0.104), 0.011 * hs, 0.013 * hs, "head", 0.024)  # a low bridge
    S.ball(P_(0, mc, mz0), R(mx, my, mzr), "head", 0.026 if not baby else 0.034, cut=above)
    S.ball(P_(0, mc - my * 0.62, mz0 - 0.006 * iq), R(mx * 0.93, my * pick(0.80, 0.74), mzr * 0.94), "jaw", 0.010, cut=below)
    if baby:
        S.ball(P_(0, -0.012, 0.026), R(0.062, 0.030, 0.044), "jaw", 0.03, cut=below)
    else:
        S.ball(P_(0, -0.036, 0.030), R(0.074, 0.046, 0.064), "jaw", 0.026, cut=below)
    S.ball(P_(0, mc - my * 1.02, mz0 + mzr * 0.28), R(mx * 0.42, 0.015 * iq, 0.018 * iq), "jaw", 0.02)  # chin
    if baby:  # one round cheek from the eye to the jaw
        S.ball(P_(cor[0] * 1.02, cor[1] - 0.004, cor[2] - 0.0225), R(0.0200, 0.0215, 0.0225), "grin", 0.03, sym=True)
    else:
        S.ball(P_(cor[0] * 0.90, cor[1] - 0.002, cor[2] - 0.030), R(0.0155, 0.024, 0.031), "grin", 0.016, sym=True)  # where cheek joins cheek behind the corner of the mouth
    if not baby:
        S.ball(P_(cor[0] * 0.86, cor[1] - 0.022 * iq, cor[2] - 0.030 * iq), R(0.018 * iq, 0.018 * iq, 0.034 * iq), "jaw", 0.022, sym=True)
    # inside: the roof and floor of the mouth, gums, teeth and tongue
    zf = mz0 + mzr  # the front of the lips
    with S.tagged("mouth"):
        S.ball(P_(0, G["lip"] + 0.002, mz0 - 0.004), R(mx * 0.64, my * 0.40, mzr * 0.78), "head", 0.005, "-")
        S.ball(P_(0, G["lip"] - 0.004, mz0 - 0.006), R(mx * 0.60, my * 0.38, mzr * 0.76), "jaw", 0.005, "-")
    arch = lambda a, back, wide: ((mx * wide) * math.sin(a), mz0 - 0.006 * iq + (mzr - back * iq) * math.cos(a))
    for bone, sgn, back, wide, y0 in (("head", -1, 0.0165, 0.575, 0.0098), ("jaw", 1, 0.0215, 0.515, -0.0165)):
        with S.tagged("gum"):
            ring = [arch(a, back, wide) for a in np.linspace(-1.35, 1.35, 9)]
            S.path([P_(x, G["lip"] + y0 * iq + G["up"] * x * x * 0.6, z) for x, z in ring], [0.0062 * iq * hs] * 9, bone, 0.006)
        with S.tagged("tooth"):
            at = lambda a, down: (lambda x, z: P_(x, G["lip"] + y0 * iq + G["up"] * x * x * 0.6 + sgn * down * iq, z))(*arch(a, back, wide))
            if baby:  # two little milk teeth above, two below
                for a in (-0.42, 0.42):
                    S.path([at(a, 0.002), at(a, 0.010), at(a, 0.0165 if sgn < 0 else 0.013)], [0.0052 * iq * hs, 0.0056 * iq * hs, 0.0042 * iq * hs], bone, 0.002)
            else:  # one smooth wall round the gum, which the shader parts into teeth, and four fangs, not long ones
                for down in (0.003, 0.008, 0.013, 0.0165)[:4 if sgn < 0 else 3]:
                    S.path([at(a, down * (1 - 0.35 * max(0, abs(a) - 0.6))) for a in np.linspace(-1.2, 1.2, 13)], [0.0036 * hs] * 13, bone, 0.0045)
                for a in (-3.5 * 0.205, 3.5 * 0.205):
                    S.limb(at(a, 0.006), at(a, 0.0200 - (0 if sgn < 0 else 0.004)), 0.0046 * hs, 0.0022 * hs, bone, 0.002)
    with S.tagged("tongue"):
        S.ball(P_(0, G["lip"] - 0.0135 * iq, mz0), R(mx * 0.46, 0.0085 * iq, mzr * 0.66), "jaw", 0.004, turn=(0.06, 0, 0))
        S.limb(P_(0, G["lip"] - 0.0035 * iq, mz0 - 0.02 * iq), P_(0, G["lip"] - 0.0045 * iq, mz0 + mzr * 0.45), 0.0016 * hs * iq, 0.0012 * hs * iq, "jaw", 0.006, "-")
    # eye sockets and lower lids
    S.ball(P_(ex + 0.001, ey, ez + 0.012), R(er * pick(1.04, 1.08), er * pick(0.96, 0.96), er * pick(0.84, 0.94)), "head", 0.008, "-", sym=True)
    S.ball(P_(ex + 0.002, ey - er * 1.16, ez - 0.001), R(er * 1.04, er * 0.34, er * 0.62), "head", 0.008, sym=True, turn=(0.25, 0.42, 0))
    # nose: low, broad and simple
    ny, nz_, nn_ = G["nose"]
    S.ball(P_(0, ny + 0.002 * nn_, nz_), R(0.0112 * nn_, 0.0092 * nn_, 0.0095 * nn_), "head", 0.009)
    S.ball(P_(0.0136 * nn_, ny - 0.0008, nz_ - 0.0050 * nn_), R(0.0112 * nn_, 0.0084 * nn_, 0.0100 * nn_), "head", 0.008, sym=True)
    nostril = [P_(0.0060 * nn_, ny - 0.0050 * nn_, nz_ + 0.0082 * nn_), P_(0.0112 * nn_, ny - 0.0018 * nn_, nz_ + 0.0066 * nn_), P_(0.0162 * nn_, ny - 0.0034 * nn_, nz_ + 0.0012 * nn_)]
    S.path(nostril, [0.0032 * nn_ * hs, 0.0042 * nn_ * hs, 0.002 * nn_ * hs], "head", 0.003, "-", sym=True)
    S.limb(P_(0, ny - 0.013 * nn_, zf - 0.003 * iq), P_(0, G["lip"] + 0.010 * iq, zf + 0.003 * iq), 0.0022 * hs * iq, 0.0030 * hs * iq, "head", 0.007, "-")  # the furrow down the lip
    # lips: a soft roll along each edge of the mouth
    q = pick(0.36, 0.86)
    inn, shut = pick(0.0042, 0.0), pick(0.0058, 0.0068)  # a baby's lips are only a line
    us = np.linspace(0, 1, 9)
    part = np.clip((us - 0.55) / 0.45, 0, 1) ** 1.5 * 0.5  # how far each point has left its own jaw for the corner's half way
    S.seam([lipline(u * end, shut * q * (1 - 0.86 * u ** 2.5), 0.0036 * q + inn) for u in us], [q * hs * (0.0078 - 0.0040 * u ** 1.6) for u in us], part, ["head"] * 6 + ["grin"] * 2, 0.010)
    S.seam([lipline(u * end, -shut * q * (1 - 0.86 * u ** 2.5), (0.0062 - 0.0026 * u) * q + inn) for u in us], [q * hs * (0.0072 - 0.0034 * u ** 1.6) for u in us], 1 - part, ["jaw"] * 6 + ["grin"] * 2, 0.014)
    if not baby:
        S.limb(P_(-0.016, G["lip"] - 0.026, mz0 + mzr * 0.86), P_(0.016, G["lip"] - 0.026, mz0 + mzr * 0.86), 0.0035 * hs, 0.0035 * hs, "jaw", 0.016, "-")  # the dip between lip and chin
    S.zip = pick(0.011, 0.022) * hs  # each lip goes wholly with its own jaw, or the mouth would never quite shut
    # ears: big cupped shells that stand out from the head
    ea, esz, eturn = pick((P_(0.1040, 0.030, -0.016), 1.38, (0.06, -0.80, 0.16)), (P_(0.0900, 0.050, -0.006), 1.14, (0.05, -0.72, 0.14)))
    S.ball(ea, R(0.0125 * esz, 0.034 * esz, 0.027 * esz), "ear", 0.012, sym=True, turn=eturn)
    S.ball(add(ea, R(0.008, 0.001, 0.0085)), R(0.0085 * esz, 0.0245 * esz, 0.0185 * esz), "ear", 0.007, "-", sym=True, turn=eturn)
    hc = H(0.75, 0.05, -0.04)
    S.focus = [(A3(P_(0, pick(0.020, 0.012), pick(0.066, 0.09))), pick(0.066, 0.09) * hs, 2.3)] + [(A3((hc[0] * s, hc[1], hc[2])), 0.085 * hq["size"] / 0.118, 1.7) for s in (1, -1)] + [(A3(((an[0] + 0.01) * s, 0.02, an[2] + fl * 0.75)), 0.07 * fl / 0.172, 1.6) for s in (1, -1)]

    eyes = dict(at=P_(ex, ey, ez), r=er * hs, turn=0.1, tilt=pick(0.0, 0.03), iris=pick("#8a4a12", "#8f4d14"), iris2=pick("#d98f2e", "#e0a040"), scale=pick(1.0, 0.92), white=pick("#f6ecd8", "#efe2c8"))

    def paint(P: Paint, p, n):
        base, dark, russet, cream, tan = pick(("#665040", "#483830", "#8f5e3e", "#fbdfc0", "#fbc8a0"), ("#503d31", "#382b23", "#8c5836", "#fbe3b6", "#e6b07a"))
        paw, line, pad = pick(("#f0ba90", "#b0744e", "#f7c9a4"), ("#bf8f61", "#7a4c30", "#d6a678"))
        z = (p - A3(hd)) / hs
        side = np.sign(p[:, 0])
        ax_ = np.abs(p[:, 0])
        flat = lambda v: np.full(len(p), v)
        P.colour(1, base)
        P.gloss[:] = 0.16
        P.hair(1, pick(0.40, 0.30))
        P.colour(P.noise(9, 1) * 0.55, dark)
        P.colour(P.noise(17, 4) * pick(0.25, 0.30), russet)
        P.lie(1, np.stack([side * 0.10, flat(-0.88), flat(-0.12)], 1))
        limbs = np.clip(P.of("arm", "fore", "hand") * 1.4 - 0.2, 0, 1)
        P.lie(limbs, np.stack([side * 0.30, flat(-0.86), flat(-0.18)], 1))
        ln = pick(0.038, 0.060)
        P.locks(1, ln, pick("#79604c", "#665141"), pick(0.10, 0.06))
        if baby:
            P.colour(P.ball((0, sp[1] + 0.01, 0.12), (0.10, 0.09, 0.07), 0.05) * 0.45, "#83614a")  # the round of its belly, worn paler
        else:
            # russet over the shoulders, down the arms and across the nape
            mantle = np.maximum(P.ball(add(sh, (0.026, 0.012, -0.004)), (0.115, 0.125, 0.120), 0.05, sym=True), P.ball((0, nk[1] + 0.055, -0.105), (0.190, 0.075, 0.085), 0.04))
            P.colour(mantle * 0.55, russet)
            P.locks(mantle, 0.092, "#99623f", 0.14)
            fore = np.clip(P.of("fore") * 1.6 - 0.25, 0, 1) + P.of("arm") * P.mask(p[:, 1] - (el[1] + 0.075), 0.05)
            fore = np.clip(fore, 0, 1)
            P.colour(fore * 0.42, russet)
            P.locks(fore, 0.098, "#955f3e", 0.15)
            P.lie(fore, np.stack([side * 0.42, flat(-0.82), flat(-0.22)], 1))
            knees = P.ball(add(kn, (0, 0.03, 0.04)), (0.075, 0.075, 0.06), 0.035, sym=True)
            P.colour(knees * 0.35, russet)
            shins = P.limb(kn, an, 0.090, 0.078, 0.03, sym=True)
            P.locks(shins, 0.062, "#6f5645", 0.12)
            P.lie(shins, np.stack([side * 0.12, flat(-0.9), flat(0.05)], 1))
            back = P.mask(p[:, 2] + 0.075, 0.05) * P.mask(p[:, 1] - 0.60, 0.06)
            P.colour(back * 0.35, dark)
        # ---- the head's own hair: short round the face, swept back over the skull ----
        hb = np.clip(P.of("head", "jaw", "brow", "cheek", "grin", "ear") * 1.6 - 0.3, 0, 1)
        P.lie(hb, np.stack([side * np.minimum(1, np.abs(z[:, 0]) * 12) * 0.42, flat(-0.35), np.where(z[:, 1] > 0.05, -0.8, -0.35)], 1))
        P.colour(hb * pick(0.75, 0.55), pick("#7b5e48", dark))
        P.locks(hb, pick(0.030, 0.036), pick("#725a49", "#5d473a"), pick(0.02, 0.08))
        if baby:  # one tuft on the very top
            up = P.ball(P_(0, 0.150, -0.004), R(0.017, 0.022, 0.021), 0.010)
            P.colour(up * 0.9, russet)
            P.locks(up, 0.092, "#a0653f", 1.0)
            P.fine = P.fine * (1 - 0.4 * up)
            P.lie(up, np.stack([p[:, 0] * 14, flat(0.5), z[:, 2] * 12], 1))
        else:  # a crest that stands up and sweeps back
            crest = P.ball(P_(0, 0.135, -0.012), R(0.050, 0.050, 0.078), 0.03)
            P.colour(crest * 0.5, russet)
            P.locks(crest, 0.098, "#9c6241", 0.72)
            P.lie(crest, np.stack([side * np.minimum(1, ax_ * 14) * 0.4, flat(0.25), flat(-0.75)], 1))
        # ---- cream: a ruff from behind the ears to a point on the chest (a baby has only the start of one) ----
        rag = (P.noise(46, 11) - 0.5) * 0.022
        if baby:
            top, low = ch[1] + 0.066, ch[1] - 0.046
            u = np.clip((p[:, 1] - low) / (top - low), 0, 1.4)
            bib = P.mask(ax_ - 0.076 * np.minimum(u, 1.15) ** 0.8 + rag, 0.010) * P.mask(-p[:, 2] + 0.02, 0.02) * P.mask(low - p[:, 1], 0.012) * (1 - hb)
            P.colour(bib, cream)
            P.locks(bib, 0.040, "#ffe9d2", 0.16)
            P.lie(bib, np.stack([p[:, 0] * -4, flat(-0.95), flat(0.1)], 1))
            whisk = np.maximum(P.ball(P_(0.074, 0.000, 0.024), R(0.026, 0.030, 0.034), 0.014, sym=True), P.path([P_(0.076, 0.004, 0.030), P_(0.066, -0.024, 0.040)], 0.017 * hs, 0.010))
            P.colour(whisk, cream)
            P.locks(whisk, 0.040, "#ffe9d2", 0.30)
            P.lie(whisk, np.stack([side * 0.75, flat(-0.55), flat(-0.15)], 1))
        else:
            ruff = P.path([(0.118, hd[1] + 0.052, 0.010), (0.112, hd[1] - 0.045, 0.062), (0.074, ch[1] + 0.100, 0.128), (0.030, ch[1] + 0.046, 0.150), (0.0, ch[1] + 0.006, 0.156)], 0.044, 0.016)
            ruff = np.maximum(ruff, P.ball((0, ch[1] + 0.105, 0.115), (0.075, 0.085, 0.075), 0.02))  # and all the throat between
            ruff = np.maximum(ruff, P.ball((0, ch[1] - 0.012, 0.150), (0.040, 0.066, 0.05), 0.02))
            ruff = ruff * (1 - np.clip(P.of("jaw") * 3 - 0.6, 0, 1))
            P.colour(ruff, cream)
            P.hair(ruff, 0.34)
            P.locks(ruff, 0.098 - 0.036 * P.mask(p[:, 1] - ch[1] - 0.05, 0.06), "#ffeecb", 0.20)
            P.fine = P.fine * (1 - 0.62 * np.clip(P.ball((0, nk[1] - 0.02, 0.09), (0.09, 0.07, 0.09), 0.03), 0, 1))  # thick on the throat, which shows when the head goes back
            P.lie(ruff, np.stack([side * np.clip(ax_ * 7 - 0.35, -0.1, 0.5), flat(-0.9), flat(0.12)], 1))
            # the blaze below it: short velvet, narrowing to a point under the belly
            lo, hi = 0.262, ch[1] + 0.00
            u = np.clip((p[:, 1] - lo) / (hi - lo), 0, 1)
            blaze = P.mask(ax_ - 0.122 * u ** 0.8 + rag * 0.8, 0.010) * P.mask(lo - p[:, 1], 0.012) * P.mask(p[:, 1] - hi, 0.03) * P.mask(-p[:, 2] + 0.02, 0.02) * (1 - ruff)
            P.colour(blaze, "#e4b57e")
            P.colour(blaze * P.noise(30, 5) * 0.35, "#f3cf9c")
            P.locks(blaze, 0.052, "#edc893", 0.0)
        # ---- the face: a heart, two round brows over one round muzzle ----
        fr = P.mask(-n[:, 2] - 0.05, 0.25) if baby else 1.0
        wob = (P.noise(80 / hs, 8) - 0.5) * 0.008 + (P.noise(170 / hs, 9) - 0.5) * 0.005
        az = np.abs(z) * [1, 0, 0] + z * [0, 1, 1]
        if baby:
            bare = np.maximum(P.mask(d_ball(az, A3((0.029, 0.052, 0.062)), A3((0.042, 0.040, 0.062))) + wob, 0.004), P.mask(d_ball(z, A3((0, 0.008, 0.070)), A3((0.066, 0.038, 0.065))) + wob, 0.004))
            bare = np.maximum(bare, P.mask(d_ball(z, A3((0, -0.018, 0.062)), A3((0.050, 0.030, 0.052))) + wob, 0.004))
            bare = np.maximum(bare, P.mask(d_ball(az, A3((0.040, -0.006, 0.056)), A3((0.032, 0.030, 0.036))) + wob, 0.004))
        else:
            bare = np.maximum(P.mask(d_ball(az, A3((0.0300, 0.0800, 0.082)), A3((0.0350, 0.0310, 0.055))) + wob, 0.004), P.mask(d_ball(z, A3((0, 0.044, 0.095)), A3((0.052, 0.040, 0.060))) + wob, 0.004))
            bare = np.maximum(bare, P.mask(d_ball(z, A3((0, mc - 0.002, mz0 + 0.012)), A3((mx * 1.03, my * 1.10, mzr * 1.02))) + wob, 0.004))
        bare = np.maximum(bare, P.mask(d_ball(az, np.array(cor) - [0.004, 0.002, 0.006], np.array([0.015, 0.018, 0.020]) * iq) + wob, 0.004))
        under = P.of("jaw") * P.mask(n[:, 1] + 0.42, 0.22) * P.mask(z[:, 1] - (mc - my * pick(1.25, 0.9)), 0.006)  # below the chin the skin is all throat when the head goes back
        bare = bare * (1 - under)
        P.locks(under, pick(0.028, 0.070), None, 0.10)
        P.colour(under * pick(0.0, P.mask(z[:, 1] - (mc - my * 1.6), 0.01)), cream)
        P.locks(np.minimum(1, bare * 8), 0.0)
        with P.lay():
            P.locks(P.on(S, "mouth", soft=0.002, off=0.010 * hs * iq), 0.0)  # and none on the floor of the mouth
        P.colour(bare, tan)
        P.hair(bare, 0.0)
        P.colour(bare * P.ball(P_(0, mc, mz0 + mzr * 0.5), R(mx, my * 0.9, mzr * 0.8), 0.03) * 0.35, pick("#ffd9b6", "#eebb86"))
        P.colour(bare * P.noise(26, 5) * 0.16, line)
        P.colour(P.ball(P_(ex, ey + er * 0.1, ez + 0.006), R(er * 1.7, er * 1.5, 0.026), 0.008, sym=True) * bare * 0.22, line)  # shadowed lids
        if baby:
            P.colour(P.ball(P_(0.044, 0.014, 0.066), R(0.017, 0.012, 0.024), 0.014, sym=True) * 0.42, "#e58a62")  # rosy cheeks
            flat2 = np.stack([np.abs(z[:, 0]), z[:, 1], np.zeros(len(p))], 1)  # brows drawn with one stroke each, wherever the forehead is
            stroke = d_rope(flat2, [A3((0.015, 0.0715, 0)), A3((0.029, 0.0775, 0)), A3((0.046, 0.0715, 0))], [0.0012, 0.0021, 0.0009])
            P.colour(P.mask(stroke, 0.0016) * np.clip(n[:, 2] * 3, 0, 1) * 0.72, "#8a5836")
        P.colour(P.ball(P_(0, ny + 0.0005, nz_ + 0.001), R(0.025 * nn_, 0.0115 * nn_, 0.017 * nn_), 0.006) * pick(0.40, 0.45), pick("#cf8460", "#a86c45"))  # nose
        lips = P.path([lipline(u * end) for u in us], 0.0115 * hs * q, 0.006)
        P.colour(lips * pick(0.16, 0.42), pick("#b9684c", "#8f5638"))
        P.colour(P.path(nostril, 0.0036 * nn_ * hs, 0.0014) * 0.95, "#2a1510")
        P.sheen(bare, 0.36)
        er_ = P.ball(ea, R(0.030 * esz, 0.038 * esz, 0.034 * esz), 0.006, sym=True) * np.clip(P.of("ear") * 3 - 0.8, 0, 1)
        P.colour(er_, tan)
        P.colour(er_ * P.ball(add(ea, R(0.010, 0.001, 0.010)), R(0.014 * esz, 0.025 * esz, 0.020 * esz), 0.008, sym=True) * 0.62, pick("#b8704e", "#8d5b3a"))
        P.hair(er_, 0.0)
        P.locks(np.minimum(1, er_ * 2), 0.0)
        # ---- hands and feet: warm leather ----
        hm = np.clip((P.of('hand', 'fing', 'tips', 'thumb') - 0.62) * 5 + (P.noise(60, 13) - 0.5), 0, 1)
        ft_ = np.clip((P.of('foot', 'toes') - 0.62) * 5 + (P.noise(60, 13) - 0.5), 0, 1)
        for w in (hm, ft_):
            P.colour(w, paw)
            P.colour(w * P.noise(30, 4) * 0.4, pad)
            P.hair(w, 0.0)
            P.locks(w, 0.0)
        palm = np.clip(-(n[:, 0] * side * H.w[0] + n[:, 1] * H.w[1] + n[:, 2] * H.w[2]) * 1.6 - 0.2, 0, 1)
        P.colour(hm * palm * 0.7, pad)
        P.colour(ft_ * P.mask(p[:, 1] - 0.012, 0.01) * 0.6, pad)
        for pts, rr, _ in fans:  # darker in the bends of the fingers
            for j in (0, 1, 2):
                P.colour(P.ball(H(*pts[j]), rr * 0.9 * H.k, 0.006, sym=True) * 0.22, line)
        P.sheen(hm, 0.32)
        edge_ = 0.03 if P.coat else 0.3
        P.fur[(bare > edge_) | (hm > edge_) | (ft_ > edge_) | (er_ > edge_)] = 0  # no stubble
        P.soft = np.where(bare > 0.3, pick(0.50, 0.75), P.soft)
        smile = np.maximum(P.ball(P_(*cor), R(0.026, 0.024, 0.032), 0.016, sym=True), P.ball(P_(cor[0], cor[1] + 0.02 * iq, cor[2]), R(0.026 * iq, 0.024 * iq, 0.034 * iq), 0.016, sym=True))
        P.soft = P.soft * (1 - pick(0.95, 0.6) * smile)  # the fold of a smile is no black hole
        P.made(P.fur < 0.05, "skin")
        # ---- where the bare skin folds ----
        P.crease((P.fur < 0.05) & (P.long < 0.012), np.zeros(3))
        each = lambda v: np.stack([side * v[0], flat(v[1]), flat(v[2])], 1)
        old = pick(0.0, 0.34)
        P.crease(P.ball(P_(0.030, 0.096, 0.09), R(0.036, 0.016, 0.05), 0.010, sym=True), (0, 0.55 * old, 0))
        for s_ in (1, -1):
            e = p - A3((ex * hs * s_, hd[1] + ey * hs, hd[2] + ez * hs))
            r_ = np.linalg.norm(e, axis=1)
            ring = P.mask(np.abs(r_ - er * hs * 1.75) - er * hs * 0.55, 0.004) * np.clip(0.75 - e[:, 1] / (er * hs), 0, 1)
            P.crease(ring, (0, 0.75 * old, 0))
        P.crease(lips, np.stack([flat(pick(0.12, 0.28)), np.zeros(len(p)), np.zeros(len(p))], 1))
        hu = each(H.u)
        P.crease(P.of("hand") * hm, hu * 0.10)
        P.crease(P.of("fing", "tips", "thumb"), hu * 0.06)
        for pts, rr, _ in fans:
            for j in (1, 2):
                P.crease(P.ball(H(*pts[j]), rr * 0.95 * H.k, 0.005, sym=True), hu * pick(0.45, 0.7))
        P.crease(P.of("toes"), (0, 0, 0.30))
        P.crease(P.of("foot") * P.ball((an[0], 0.06, an[2] + 0.03), (0.07, 0.025, 0.05), 0.02, sym=True), (0, 0.25, 0.3))
        # ---- nails, teeth, gums, tongue ----
        nl = P.on(S, "nail", soft=0.0012, off=0.0006)
        P.colour(nl, pick("#e8bd98", "#c9a27a"))
        P.made(nl > 0.5, "horn")
        with P.lay():
            inner = P.on(S, "mouth", soft=0.003, off=0.0012)
            gum, tooth, tong = P.on(S, "gum", soft=0.002, off=0.001), P.on(S, "tooth", soft=0.0009, off=0.0016), P.on(S, "tongue", soft=0.002, off=0.001)
        wet = np.maximum.reduce([inner, gum, tong])
        P.hair(np.maximum(wet, tooth), 0)
        P.locks(np.maximum(wet, tooth), 0)
        hollow = P.within(S, "mouth", 0.0045 * hs * iq)  # nothing grows in there
        P.hair(hollow, 0)
        P.locks(hollow > 0.05, 0)
        P.colour(hollow * pick(0.75 * (1 - smile), 0.75), "#8a4a44")
        P.colour(inner, "#6d2c2c")
        P.colour(gum, "#b05a58")
        P.colour(tong, "#c4625e")
        P.colour(tooth, "#fbf0d8")
        upper = P.of("jaw") < 0.5
        ty_ = (z[:, 1] - G["lip"] - G["up"] * z[:, 0] ** 2 * 0.6) * np.where(upper, -1, 1) + np.where(upper, 0.0098, 0.0165) * iq
        P.lie(tooth > 0.5, np.stack([np.zeros(len(p)), np.clip(ty_ / 0.006 - 1, -1, 1) * 0.5, np.zeros(len(p))], 1))  # (the shader parts them)
        P.made(wet > 0.5, "wet")
        P.made(tooth > 0.5, "tooth")
    v = H.v * (1 if H.v[2] > 0 else -1)
    return S, paint, dict(eyes=eyes, lid=(pick("#f0b78e", "#cf9763"),) * 4, coat=pick(0.036, 0.045), teeth=[round(float(q), 4) for q in (mx * 0.59 * hs, (mzr - 0.015 * iq) * hs, hd[2] + (mz0 - 0.006 * iq) * hs, 0.205)], strand=pick(1.25, 1.0), gape=pick(0.32, 0.40), head=round(hs, 3), grip=[round(float(x), 3) for x in v],
                          spread=pick(0.55, 0.42), ease=0.03, crane=pick((0, 0.045, 0.012), (0, 0.085, 0.02)), clump=pick(0.0, 1.0), root=pick(0.86, 0.62), warm=0.2, skin=48000, shell=7000, grain=pick(0.30, 0.85),
                          tress=pick(dict(gap=0.17, wide=0.24, least=0.0066, short=0.02, wild=0.16, weight=1.0, curl=0.10), dict(gap=0.155, wide=0.36, short=0.024, least=0.0080, most=0.0150, wild=0.12, weight=1.1, curl=0.05)))
