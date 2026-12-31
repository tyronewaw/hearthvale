"""The ape: a tan face in a dark brown coat with russet arms and a cream ruff; a baby all head and ears, a gentle
giant, and an old one gone silver down the back with a great cream beard."""
from __future__ import annotations

import math

import numpy as np

from body import A3, Body, add, curve, face, lerp, whip
from sculpt import Paint, Sculpt, d_ball, d_rope


def unit(v):
    v = np.array(v, float)
    return v / np.linalg.norm(v)


def unit_rows(v):
    return v / np.linalg.norm(v, axis=1, keepdims=True)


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


# ---- modelled on their drawings (design/sheets/monkey0.webp to monkey2.webp), measured off them with a ruler.
# A baby all head and ears; and a gentle giant, shoulders like boulders and arms that all but reach the ground.
AGE = [
    dict(hs=1.87,
         J=dict(hip=(0.056, 0.185, -0.008), knee=(0.070, 0.116, 0.016), ankle=(0.072, 0.050, -0.012), toe=(0.080, 0.026, 0.050),
                spine=(0, 0.272, 0.0), chest=(0, 0.368, -0.004), neck=(0, 0.452, -0.008), head=(0, 0.53, -0.004),
                shoulder=(0.098, 0.412, -0.008), elbow=(0.158, 0.328, -0.020), wrist=(0.205, 0.250, 0.008)),
         tail=dict(root=(0, 0.214, -0.074), long=0.70, r=(0.0270, 0.0195, 0.0175, 0.0150), th=(1.35, 1.1, 1.35, 2.1, 3.3)),
         hand=dict(size=0.086, r=0.136, long=0.72, curl=0.34, spread=0.13), foot=(0.043, 0.110, 0.0152, 0.0185),
         head=dict(mz=(0.048, 0.031, 0.037, -0.0020, 0.0535), lip=-0.0095, up=11.0, end=0.030, eye=(0.0338, 0.0390, 0.0632, 0.0202), nose=(0.0190, 0.0910, 0.54), inner=0.60, turn=0.80)),
    dict(hs=1.2,
         J=dict(hip=(0.094, 0.312, -0.010), knee=(0.122, 0.186, 0.034), ankle=(0.120, 0.064, -0.016), toe=(0.134, 0.032, 0.090),
                spine=(0, 0.425, -0.008), chest=(0, 0.560, -0.010), neck=(0, 0.690, 0.006), head=(0, 0.752, 0.058),
                shoulder=(0.204, 0.660, -0.014), elbow=(0.290, 0.446, -0.034), wrist=(0.322, 0.268, 0.022)),
         tail=dict(root=(0, 0.318, -0.094), long=0.96, r=(0.0420, 0.0275, 0.0240, 0.0200), th=(1.25, 0.95, 1.2, 1.9, 3.0)),
         hand=dict(size=0.146, r=0.146, long=0.82, curl=0.46, spread=0.09), foot=(0.064, 0.150, 0.0215, 0.0262),
         head=dict(mz=(0.0700, 0.0600, 0.0610, -0.0230, 0.0790), lip=-0.0400, up=6.0, end=0.050, eye=(0.0340, 0.0590, 0.0775, 0.0200), nose=(0.0310, 0.1270, 1.12), inner=1.0, turn=1.00)),
    dict(hs=1.24,
         J=dict(hip=(0.108, 0.322, -0.040), knee=(0.150, 0.192, 0.030), ankle=(0.146, 0.066, -0.030), toe=(0.162, 0.033, 0.080),
                spine=(0, 0.438, -0.026), chest=(0, 0.575, -0.004), neck=(0, 0.706, 0.040), head=(0, 0.772, 0.104),
                shoulder=(0.232, 0.676, 0.012), elbow=(0.332, 0.462, -0.004), wrist=(0.378, 0.284, 0.058)),
         tail=dict(root=(0, 0.322, -0.100), long=0.96, r=(0.0490, 0.0310, 0.0265, 0.0205), th=(1.20, 0.90, 1.15, 1.8, 2.8)),
         hand=dict(size=0.156, r=0.150, long=0.82, curl=0.46, spread=0.09), foot=(0.070, 0.158, 0.0225, 0.0275),
         head=dict(mz=(0.0600, 0.0600, 0.0590, -0.0230, 0.0790), lip=-0.0420, up=1.5, end=0.046, eye=(0.0335, 0.0590, 0.0775, 0.0172), nose=(0.0290, 0.1260, 1.36), inner=1.0, turn=1.02)),
]


TAIL = 14  # how many bones it has: enough to curl right round


def tail_line(T, n=TAIL):
    """The joints of a tail as it is modelled: out behind and a little down, clear of the legs. (The game curls it.)"""
    at, out = np.array(T["root"], float), []
    for i in range(n + 1):
        out.append(at.copy())
        th = np.interp(i / (n - 1), np.linspace(0, 1, 5), T["th"])
        at = at + np.array([0, -math.cos(th), -math.sin(th)]) * T["long"] / n
    return out


def monkey(stage):
    S = Sculpt()
    baby, old = stage == 0, stage == 2
    Q = AGE[stage]
    hs, J, hq, G = Q["hs"], Q["J"], Q["hand"], Q["head"]
    pick = lambda a, b, c=None: a if baby else c if old and c is not None else b
    down = unit(np.array(J["wrist"]) - np.array(J["elbow"]) + np.array(pick([-0.02, -0.04, 0.02], [-0.045, -0.10, 0.0])))
    H = Hand(J["wrist"], down, 0.72, hq["size"])
    hp, sp, ch, nk, hd = J["hip"], J["spine"], J["chest"], J["neck"], J["head"]
    sh, el, wr = J["shoulder"], J["elbow"], J["wrist"]
    kn, an = J["knee"], J["ankle"]
    T = Q["tail"]
    tl = tail_line(T)
    Body(S, tail=tl, jaw=(0, 0.004 * hs, pick(0.006, 0.014) * hs), pelvis=(0, hp[1] + 0.02, hp[2]), hand=H(0.64, 0, 0.02), **J)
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
        if old:
            S.ball((0, sp[1] - 0.016, sp[2] + 0.088), (0.172, 0.138, 0.142), "spine", 0.06)  # a paunch
            S.ball((0, ch[1] + 0.118, -0.048), (0.206, 0.104, 0.112), "chest", 0.06)
            S.ball((0.118, ch[1] + 0.092, -0.052), (0.096, 0.082, 0.088), "chest", 0.06, sym=True)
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

    # ---- the tail that makes it a monkey ----
    trs = np.interp(np.linspace(0, 1, TAIL + 1), np.linspace(0, 1, 4), T["r"])
    for i in range(TAIL):
        S.limb(tl[i], tl[i + 1], trs[i], trs[i + 1], f"tail{i}", pick(0.030, 0.045) if i == 0 else 0.005)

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
        if old:  # the high crown of an old male, and a heavier brow
            S.ball(P_(0, 0.128, -0.030), R(0.040, 0.058, 0.074), "head", 0.04)
            S.path([P_(0.004, 0.084, 0.0850), P_(0.034, 0.090, 0.0830), P_(0.066, 0.076, 0.0510)], [0.0140 * hs, 0.0175 * hs, 0.0125 * hs], "brow", 0.02, sym=True)
            S.ball(P_(0.052, 0.018, 0.056), R(0.024, 0.030, 0.026), "cheek", 0.024, sym=True)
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
                    worn = old and a < 0 and sgn < 0
                    S.limb(at(a, 0.006), at(a, 0.0145 if worn else (0.0235 if old else 0.0200) - (0 if sgn < 0 else 0.004)), 0.0046 * hs, (0.0040 if worn else 0.0022) * hs, bone, 0.002)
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
    if old:
        S.ball(add((-ea[0], ea[1], ea[2]), R(-0.013, 0.027, -0.012)), R(0.0095, 0.0090, 0.0150), "earR", 0.002, "-")
    hc = H(0.75, 0.05, -0.04)
    S.focus = [(A3(P_(0, pick(0.020, 0.012), pick(0.066, 0.09))), pick(0.066, 0.09) * hs, 2.3)] + [(A3((hc[0] * s, hc[1], hc[2])), 0.085 * hq["size"] / 0.118, 1.7) for s in (1, -1)] + [(A3(((an[0] + 0.01) * s, 0.02, an[2] + fl * 0.75)), 0.07 * fl / 0.172, 1.6) for s in (1, -1)]

    eyes = dict(at=P_(ex, ey, ez), r=er * hs, turn=0.1, tilt=pick(0.0, 0.03), iris=pick("#8a4a12", "#8f4d14"), iris2=pick("#d98f2e", "#e0a040"), scale=pick(1.0, 0.92), white=pick("#f6ecd8", "#efe2c8"))

    def paint(P: Paint, p, n):
        base, dark, russet, cream, tan = pick(("#665040", "#483830", "#8f5e3e", "#fbdfc0", "#fbc8a0"), ("#503d31", "#382b23", "#8c5836", "#fbe3b6", "#e6b07a"), ("#5d4d40", "#43362c", "#7c4429", "#f7e8cb", "#ab8663"))
        paw, line, pad = pick(("#f0ba90", "#b0744e", "#f7c9a4"), ("#bf8f61", "#7a4c30", "#d6a678"), ("#7d7063", "#463a31", "#93867a"))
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
        P.locks(1, ln, pick("#79604c", "#665141", "#75624f"), pick(0.10, 0.06))
        if baby:
            P.colour(P.ball((0, sp[1] + 0.01, 0.12), (0.10, 0.09, 0.07), 0.05) * 0.45, "#83614a")  # the round of its belly, worn paler
        else:
            # russet over the shoulders, down the arms and across the nape
            mantle = np.maximum(P.ball(add(sh, (0.026, 0.012, -0.004)), (0.115, 0.125, 0.120), 0.05, sym=True), P.ball((0, nk[1] + 0.055, -0.105), (0.190, 0.075, 0.085), 0.04))
            P.colour(mantle * pick(0, 0.55, 0.85), russet)
            P.locks(mantle, 0.092, pick("", "#99623f", "#955532"), 0.14)
            fore = np.clip(P.of("fore") * 1.6 - 0.25, 0, 1) + P.of("arm") * P.mask(p[:, 1] - (el[1] + 0.075), 0.05)
            fore = np.clip(fore, 0, 1)
            if old:  # rust down the outside of the arm only, and gone before the wrist
                fore = fore * np.clip(1.15 - 0.9 * np.clip(-n[:, 0] * side + 0.1, 0, 1) * 2, 0, 1)
            P.colour(fore * pick(0, 0.42, 0.85), russet)
            P.locks(fore, 0.098, pick("", "#955f3e", "#955532"), 0.15)
            P.lie(fore, np.stack([side * 0.42, flat(-0.82), flat(-0.22)], 1))
            knees = P.ball(add(kn, (0, 0.03, 0.04)), (0.075, 0.075, 0.06), 0.035, sym=True)
            P.colour(knees * pick(0, 0.35, 0), russet)
            shins = P.limb(kn, an, 0.090, 0.078, 0.03, sym=True)
            P.locks(shins, 0.062, pick("", "#6f5645", "#75624f"), 0.12)
            P.lie(shins, np.stack([side * 0.12, flat(-0.9), flat(0.05)], 1))
            back = P.mask(p[:, 2] + 0.075, 0.05) * P.mask(p[:, 1] - 0.60, 0.06)
            P.colour(back * 0.35, dark)
            if old:  # silver from the nape down between the shoulders to a point on the rump
                top, low = nk[1] + 0.10, hp[1] - 0.02
                u = np.clip((p[:, 1] - low) / (top - low), 0, 1)
                ragged = (P.noise(26, 21) - 0.5) * 0.050 + (P.noise(60, 22) - 0.5) * 0.024
                sad = P.mask(ax_ - 0.190 * u ** 0.62 * (1 - 0.30 * np.clip((u - 0.78) / 0.22, 0, 1)) + ragged, 0.012) * P.mask(p[:, 2] - lerp(hp, nk, 0.5)[2] + 0.020 + ragged, 0.03) * P.mask(low - p[:, 1], 0.012) * np.clip((p[:, 2] + 0.165) / 0.03, 0, 1)  # (not on down the tail)
                P.colour(sad, "#8f877c")
                P.locks(sad, 0.076, "#d0c7b6", 0.06)
                for t, long in ((0.62, 0.074), (0.80, 0.050), (0.96, 0.030)):  # worn short above the knuckles it walks on
                    P.locks(P.ball(lerp(el, wr, t), (0.095, 0.050, 0.095), 0.02, sym=True), long, None, 0.10)
        # ---- the tail: hair laid along it, warmer and longer towards the end ----
        a_, b_ = np.array(tl[:-1]), np.array(tl[1:])
        t_ = np.clip(np.einsum("nij,ij->ni", p[:, None] - a_[None], b_ - a_) / ((b_ - a_) ** 2).sum(1), 0, 1)
        i_ = np.linalg.norm(p[:, None] - (a_ + t_[..., None] * (b_ - a_)), axis=2).argmin(1)
        ts = (i_ + t_[np.arange(len(p)), i_]) / TAIL
        way = unit_rows(b_ - a_)[i_]
        tw = np.clip((P.bw * np.isin(P.bi, [k for k, b in enumerate(P.bones) if b.startswith("tail")])).sum(1) * 1.5 - 0.25, 0, 1)
        P.lie(tw, way + np.array([0, -0.12, 0]))
        tip_ = P.mask(pick(0.80, 0.80, 0.84) - ts + (P.noise(30, 31) - 0.5) * pick(0.10, 0.10, 0.07), pick(0.09, 0.09, 0.05)) * tw
        rust_ = np.clip((ts - pick(0.25, 0.06, 0.08)) / pick(0.5, 0.40, 0.4), 0, 1) * tw
        P.locks(tw, pick(0.022, 0.030, 0.038), None, pick(0.03, 0.01))
        P.colour(rust_ * pick(0.25, 0.75, 0.8), russet)
        P.locks(rust_ * pick(0.3, 0.8, 0.7), pick(0.022, 0.028, 0.034), pick("#8a6248", "#99623f", "#955532"))
        P.colour(tip_ * pick(0.85, 0.35, 0.9), pick(russet, russet, "#b9b0a2"))
        P.locks(tip_, pick(0.032, 0.030, 0.050), pick("#a0653f", "#a86a43", "#e4dccd"), pick(0.10, 0.03, 0.02))
        P.fine = P.fine * (1 - pick(0.25, 0.25, 0.4) * tw)
        last = np.clip((n * way).sum(1) * 1.6 - 0.5, 0, 1) * (ts > 0.93) * tw  # and it ends in a point
        P.locks(last, pick(0.042, 0.046, 0.074), None, 0.6)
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
            crest = P.ball(P_(0, 0.135, -0.012), R(0.050, 0.050, 0.078), 0.03) if not old else P.mask(P_(0, 0.104 , 0)[1] - p[:, 1] - 0.4 * np.minimum(z[:, 2] + 0.02, 0) * hs, 0.016) * hb
            P.colour(crest * pick(0, 0.5, 0.9), russet)
            P.locks(crest, pick(0, 0.098, 0.066), pick("", "#9c6241", "#955532"), pick(0, 0.72, 0.30))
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
            if old:  # grown right round into a mane, and down the chest
                ruff = np.maximum(ruff, P.path([(0.128, hd[1] + 0.070, 0.052), (0.136, hd[1] - 0.030, 0.088), (0.104, ch[1] + 0.110, 0.140), (0.052, ch[1] + 0.030, 0.166), (0.0, ch[1] - 0.030, 0.170)], 0.052, 0.018))
            ruff = ruff * (1 - np.clip(P.of("jaw") * 3 - 0.6, 0, 1))
            P.colour(ruff, cream)
            P.hair(ruff, 0.34)
            P.locks(ruff, pick(0, 0.098, 0.128) - 0.036 * P.mask(p[:, 1] - ch[1] - 0.05, 0.06), pick("", "#ffeecb", "#fff3dc"), 0.20)
            P.fine = P.fine * (1 - 0.62 * np.clip(P.ball((0, nk[1] - 0.02, 0.09), (0.09, 0.07, 0.09), 0.03), 0, 1))  # thick on the throat, which shows when the head goes back
            P.lie(ruff, np.stack([side * np.clip(ax_ * 7 - 0.35, -0.1, 0.5), flat(-0.9), flat(0.12)], 1))
            # the blaze below it: short velvet, narrowing to a point under the belly
            lo, hi = 0.262, ch[1] + 0.00
            u = np.clip((p[:, 1] - lo) / (hi - lo), 0, 1)
            blaze = P.mask(ax_ - 0.122 * u ** 0.8 + rag * 0.8, 0.010) * P.mask(lo - p[:, 1], 0.012) * P.mask(p[:, 1] - hi, 0.03) * P.mask(-p[:, 2] + 0.02, 0.02) * (1 - ruff) * pick(0, 1, 0)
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
            brow_ = d_ball(az, A3((0.0300, 0.0800, 0.082)), A3((0.0350, 0.0310, 0.055))) + wob
            bare = np.maximum(P.mask(brow_, 0.004), P.mask(d_ball(z, A3((0, 0.044, 0.095)), A3((0.052, 0.040, 0.060))) + wob, 0.004))
            bare = np.maximum(bare, P.mask(d_ball(z, A3((0, mc - 0.002, mz0 + 0.012)), A3((mx * 1.03, my * 1.10, mzr * 1.02))) + wob, 0.004))
        bare = np.maximum(bare, P.mask(d_ball(az, np.array(cor) - [0.004, 0.002, 0.006], np.array([0.015, 0.018, 0.020]) * iq) + wob, 0.004))
        under = P.of("jaw") * P.mask(n[:, 1] + 0.42, 0.22) * P.mask(z[:, 1] - (mc - my * pick(1.25, 0.9)), 0.006)  # below the chin the skin is all throat when the head goes back
        bare = bare * (1 - under)
        P.locks(under, pick(0.028, 0.070), None, 0.10)
        P.colour(under * pick(0.0, P.mask(z[:, 1] - (mc - my * 1.6), 0.01)), cream)
        P.locks(np.minimum(1, bare * 8), 0.0)
        with P.lay():
            P.locks(P.on(S, "mouth", soft=0.002, off=0.010 * hs * iq), 0.0)  # and none on the floor of the mouth
        roots = 0 if baby else P.mask(-brow_ - 0.0045, 0.003) * P.mask(0.088 - z[:, 1], 0.006)  # along the brow the skin is dark where the hair starts
        P.colour(bare * (1 - roots), tan)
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
        if old:
            brow = P.path([P_(0.012, 0.0850, 0.104), P_(0.038, 0.0920, 0.098), P_(0.068, 0.0770, 0.064)], 0.0100 * hs, 0.003) * np.clip(1.4 - P.of("jaw"), 0, 1)
            P.colour(brow, cream)
            P.hair(brow, 0.3)
            P.locks(brow, 0.030, "#fff3dc", 0.05)
            P.fine = P.fine * (1 - 0.40 * brow)
            P.lie(brow, np.stack([side * 0.85, flat(-0.45), flat(0.25)], 1))
            bare = bare * (1 - np.clip(brow * 2, 0, 1))
            # a full beard: from the temples down in front of the ears, round the jaw, to a point on the chest
            jaw_ = P.of("jaw")
            chin = np.clip(jaw_ * P.mask(z[:, 1] - (mc - my * 0.98), 0.005) * P.mask(-n[:, 2] - 0.35, 0.2), 0, 1)
            beard = np.clip(P.of("head", "jaw", "cheek", "grin") * 1.6 - 0.3, 0, 1) * P.mask(z[:, 1] - 0.086 + rag / hs * 0.6, 0.006) * P.mask(-z[:, 2] - 0.004 + 0.55 * np.minimum(z[:, 1] - 0.02, 0), 0.010)
            beard = np.maximum.reduce([beard * (1 - bare), chin, under])
            fall = np.clip((0.086 - z[:, 1]) / 0.150, 0, 1)
            P.colour(beard, cream)
            P.hair(beard, 0.4)
            P.locks(beard, 0.050 + 0.085 * fall ** 1.3, "#fff3dc", 0.10 - 0.08 * fall)
            P.fine = P.fine * (1 - beard * (0.45 + 0.17 * fall))
            P.lie(beard, np.stack([side * 0.40 * (1 - fall) - p[:, 0] * 2.2 * fall, flat(-0.93), 0.05 - 0.05 * fall], 1))
            bare = bare * (1 - np.clip(beard * 2, 0, 1))
            grey = P.mask(d_ball(z, A3((0, mc + 0.004, mz0 + 0.022)), A3((mx * 1.02, my * 1.05, mzr * 1.0))) + wob * 0.6, 0.008)
            P.colour(bare * grey * 0.88, "#8e8781")  # a muzzle gone grey
            P.colour(bare * lips * 0.55, "#645b55")
            P.colour(P.ball(P_(0, ny + 0.0005, nz_ + 0.001), R(0.025 * nn_, 0.0115 * nn_, 0.017 * nn_), 0.006) * 0.55, "#6a615b")
            P.colour(P.path(nostril, 0.0036 * nn_ * hs, 0.0014) * 0.95, "#1f1411")
            P.colour(bare * P.ball(P_(0.040, 0.040, 0.075), R(0.020, 0.016, 0.03), 0.012, sym=True) * 0.45, "#7c5a43")  # the hollows under its eyes
        er_ = P.ball(ea, R(0.030 * esz, 0.038 * esz, 0.034 * esz), 0.006, sym=True) * np.clip(P.of("ear") * 3 - 0.8, 0, 1)
        P.colour(er_, tan)
        P.colour(er_, "#86705e", 0.75 if old else 0)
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
        if old:  # light hair scatters light: no black hollows between its locks
            P.soft = P.soft * (1 - 0.6 * np.clip(np.maximum.reduce([beard, brow, ruff]), 0, 1))
        P.made(P.fur < 0.05, "skin")
        # ---- where the bare skin folds ----
        P.crease((P.fur < 0.05) & (P.long < 0.012), np.zeros(3))
        each = lambda v: np.stack([side * v[0], flat(v[1]), flat(v[2])], 1)
        lined = pick(0.0, 0.34, 0.62)
        P.crease(P.ball(P_(0.030, 0.096, 0.09), R(0.036, 0.016, 0.05), 0.010, sym=True), (0, 0.55 * lined, 0))
        for s_ in (1, -1):
            e = p - A3((ex * hs * s_, hd[1] + ey * hs, hd[2] + ez * hs))
            r_ = np.linalg.norm(e, axis=1)
            ring = P.mask(np.abs(r_ - er * hs * 1.75) - er * hs * 0.55, 0.004) * np.clip(0.75 - e[:, 1] / (er * hs), 0, 1)
            P.crease(ring, (0, 0.75 * lined, 0))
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
        P.colour(nl, pick("#e8bd98", "#c9a27a", "#5a4d44"))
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
    return S, paint, dict(eyes=eyes, lid=(pick("#f0b78e", "#cf9763", "#8f6c52"),) * 4, coat=pick(0.036, 0.045), teeth=[round(float(q), 4) for q in (mx * 0.59 * hs, (mzr - 0.015 * iq) * hs, hd[2] + (mz0 - 0.006 * iq) * hs, 0.205)], strand=pick(1.25, 1.0), gape=pick(0.32, 0.40), head=round(hs, 3), grip=[round(float(x), 3) for x in v],
                          spread=pick(0.55, 0.42), ease=0.03, crane=pick((0, 0.045, 0.012), (0, 0.085, 0.02)), clump=pick(0.0, 1.0), root=pick(0.86, 0.62), warm=0.2, skin=50500, shell=7600, grain=pick(0.30, 0.85),
                          tress=pick(dict(gap=0.17, wide=0.24, least=0.0066, short=0.02, wild=0.16, weight=1.0, curl=0.10), dict(gap=0.155, wide=0.36, short=0.024, least=0.0080, most=0.0150, wild=0.12, weight=1.1, curl=0.05)))
