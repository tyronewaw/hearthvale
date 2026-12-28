"""The ram: a mountain sheep grown to a god's size. A deep mantle of hanging, wavy wool over a strong dark
body, a bare pale belly, great curled horns, amber eyes, and hands and feet that end in heavy cloven hooves."""
from __future__ import annotations

import math

import numpy as np

from ape import Hand, ball_in, unit
from body import A3, Body, add, face, lerp, whip
from sculpt import Paint, Sculpt, d_ball, d_limb


def skin_at(S, o, way, far=0.4):
    """How far from `o` the skin lies, going `way` out through the clay (which may only begin a little way off)."""
    o, way, t, within = np.array(o, float), unit(way), 0.0, False
    for _ in range(120):
        d = float(S.field((o + way * t)[None])[0])
        if t > far or (within and d > -0.0002):
            break
        within = within or d < -0.0002
        t += max(abs(d) * 0.8, 0.0004)
    return t


def hoof_hand(S, H, r, long):
    """A cloven hand: a deep palm, two thick fingers and a thumb, each shod in horn."""
    pal = lambda *a, **k: ball_in(S, H, *a, **k)
    pal((0.30, 0.0, 0.0), (0.33, 0.36, 0.21), "hand", 0.03)
    pal((0.44, 0.0, 0.03), (0.38, 0.20, 0.18), "hand", 0.02)
    pal((0.30, 0.24, -0.08), (0.17, 0.27, 0.16), "hand", 0.02)
    ln = long
    for v in (-0.215, 0.215):
        S.limb(H(-0.10, v * 0.35, 0.075), H(0.50, v, 0.115), 0.050 * H.k, 0.072 * H.k, "hand", 0.013, sym=True)  # the tendon over the back of the hand
        a, b, c = (0.50, v, 0.02), (0.50 + ln * 0.34, v * 1.24, 0.0), (0.50 + ln * 0.60, v * 1.36, -0.05)
        ball_in(S, H, (0.51, v, 0.055), (r * 1.10, r * 1.10, r * 1.05), "hand", 0.010)
        S.limb(H(*a), H(*b), r * 0.92 * H.k, r * 0.76 * H.k, "fing", 0.010, sym=True)
        ball_in(S, H, (b[0], b[1], b[2] + 0.030), (r * 0.94, r * 1.02, r * 0.98), "fing", 0.006)  # a big square knuckle
        S.limb(H(*b), H(*c), r * 0.78 * H.k, r * 0.80 * H.k, "tips", 0.005, sym=True)
        with S.tagged("hoof"):  # a horn cap: flat where the two face each other, round outside, coming to a point
            ball_in(S, H, (0.50 + ln * 0.79, v * 1.36, -0.090), (r * 1.10, ln * 0.24, r * 1.14), "tips", 0.0024, bend=0.26)
            ball_in(S, H, (0.50 + ln * 1.02, v * 1.18, -0.170), (r * 0.66, ln * 0.24, r * 0.58), "tips", 0.020, bend=0.38)
    t0, t1, t2 = (0.12, 0.24, -0.05), (0.36, 0.45, -0.13), (0.52, 0.53, -0.20)
    S.limb(H(*t0), H(*t1), r * 0.92 * H.k, r * 0.84 * H.k, "thumb", 0.02, sym=True)
    S.limb(H(*t1), H(*t2), r * 0.84 * H.k, r * 0.80 * H.k, "thumb", 0.008, sym=True)
    with S.tagged("hoof"):
        ball_in(S, H, (0.63, 0.555, -0.245), (r * 0.86, r * 1.02, r * 0.84), "thumb", 0.003, bend=0.3)


def hoof_foot(S, to, w, ln, h):
    """A great cloven hoof: two toes of horn, splayed a little, under a round fetlock."""
    floor = lambda p: 0.0015 - p[..., 1]
    for s in (-1, 1):
        c = (to[0] + s * w * 0.52, h * 0.52, to[2] + ln * 0.20)
        with S.tagged("hoof"):
            S.ball(c, (w * 0.54, h * 0.80, ln * 0.56), "toes", 0.0022, sym=True, turn=(0.30, s * 0.10, 0), cut=floor, soft=0.005)
            S.ball(add(c, (s * -0.05 * w, -h * 0.26, ln * 0.13)), (w * 0.50, h * 0.42, ln * 0.52), "toes", 0.008, sym=True, turn=(0.06, s * 0.08, 0), cut=floor, soft=0.004)
        S.ball(add(c, (0, h * 0.50, -ln * 0.16)), (w * 0.50, h * 0.36, ln * 0.36), "foot", 0.012, sym=True, turn=(0.35, 0, 0))  # the soft band above the horn
    with S.tagged("hoof"):  # dewclaws
        S.ball((to[0] + w * 0.42, h * 1.02, to[2] - ln * 0.40), (w * 0.20, h * 0.26, w * 0.20), "foot", 0.004, sym=True, turn=(-0.4, 0, 0))
        S.ball((to[0] - w * 0.42, h * 1.02, to[2] - ln * 0.40), (w * 0.20, h * 0.26, w * 0.20), "foot", 0.004, sym=True, turn=(-0.4, 0, 0))


# proportions at each age: a lamb new to its legs, a proud young ram, a mountain of an old one
AGE = [
    dict(hs=1.34, m=0.80,
         J=dict(hip=(0.066, 0.320, -0.010), knee=(0.094, 0.220, 0.046), ankle=(0.090, 0.112, -0.040), toe=(0.098, 0.046, 0.004),
                spine=(0, 0.400, -0.002), chest=(0, 0.478, 0.0), neck=(0, 0.566, 0.018), head=(0, 0.642, 0.050),
                shoulder=(0.106, 0.530, 0.0), elbow=(0.186, 0.420, -0.014), wrist=(0.232, 0.322, 0.020)),
         hand=dict(size=0.083, r=0.172, long=0.80), foot=(0.0315, 0.080, 0.036)),
    dict(hs=1.13, m=1.0,
         J=dict(hip=(0.098, 0.405, -0.022), knee=(0.142, 0.284, 0.060), ankle=(0.136, 0.148, -0.062), toe=(0.146, 0.056, 0.000),
                spine=(0, 0.512, -0.002), chest=(0, 0.630, 0.006), neck=(0, 0.752, 0.046), head=(0, 0.832, 0.104),
                shoulder=(0.178, 0.708, 0.012), elbow=(0.288, 0.540, -0.014), wrist=(0.350, 0.384, 0.042)),
         hand=dict(size=0.116, r=0.158, long=0.88), foot=(0.0440, 0.112, 0.048)),
    dict(hs=1.13, m=1.18,
         J=dict(hip=(0.110, 0.395, -0.032), knee=(0.160, 0.276, 0.062), ankle=(0.152, 0.146, -0.068), toe=(0.162, 0.058, -0.002),
                spine=(0, 0.508, -0.010), chest=(0, 0.634, 0.012), neck=(0, 0.748, 0.074), head=(0, 0.808, 0.150),
                shoulder=(0.206, 0.704, 0.024), elbow=(0.332, 0.528, -0.004), wrist=(0.396, 0.362, 0.060)),
         hand=dict(size=0.130, r=0.164, long=0.86), foot=(0.0500, 0.126, 0.053)),
]


def sheep(stage):
    S = Sculpt()
    baby, grand = stage == 0, stage == 2
    Q = AGE[stage]
    hs, m, J, hq = Q["hs"], Q["m"], Q["J"], Q["hand"]
    b7 = 0.8 if baby else 1.0
    down = unit(np.array(J["wrist"]) - np.array(J["elbow"]) + np.array([-0.02, -0.10, 0.02]))
    H = Hand(J["wrist"], down, 0.75, hq["size"])
    hp, sp, ch, nk, hd = J["hip"], J["spine"], J["chest"], J["neck"], J["head"]
    sh, el, wr, kn, an, to = J["shoulder"], J["elbow"], J["wrist"], J["knee"], J["ankle"], J["toe"]
    tz, tl = hp[2] - 0.098 * m, [0.8, 0.95, 1.05][stage]
    tail = [(0, hp[1] + 0.05, tz), (0, hp[1] + 0.045, tz - 0.030 * tl), (0, hp[1] + 0.018 * tl, tz - 0.052 * tl), (0, hp[1] - 0.016 * tl, tz - 0.060 * tl), (0, hp[1] - 0.05 * tl, tz - 0.058 * tl)]
    Body(S, pelvis=(0, hp[1] + 0.02, hp[2]), tail=tail, jaw=(0, 0.004 * hs, 0.018 * hs), hand=H(0.54, 0, 0.02), **J)
    S.joint("tips", H(0.50 + hq["long"] * 0.34, 0, 0.0), "fing", sym=True)
    S.joint("thumb", H(0.12, 0.26, -0.05), "hand", sym=True)
    P_ = lambda x, y, z: (hd[0] + x * hs, hd[1] + y * hs, hd[2] + z * hs)
    R = lambda *r: tuple(x * hs for x in r)
    ex, ey, ez, er = (0.0500, 0.044, 0.0600, 0.0270) if baby else (0.0500, 0.056, 0.0660, 0.0215)
    S.joint("brow", P_(ex * 0.9, ey + er * 1.1, ez + 0.012), "head", sym=True)

    # ---- trunk: a barrel of a chest over a round belly and strong haunches
    S.ball((0, hp[1] + 0.014, hp[2]), (0.124 * m, 0.092 * m, 0.106 * m), "hips", 0.05)
    S.ball((0, sp[1] - 0.012, sp[2] + 0.030), (0.130 * m, 0.110 * m, 0.122 * m), "spine", 0.06)
    S.ball((0, ch[1] + 0.004, ch[2] + 0.006), (0.152 * m, 0.126 * m * b7, 0.126 * m), "chest", 0.06)
    S.ball((0, ch[1] + 0.066 * m, ch[2] - 0.040 * m), (0.140 * m, 0.080 * m * b7, 0.086 * m), "chest", 0.05)  # withers
    if not baby:
        S.ball((0.070 * m, ch[1] + 0.036, ch[2] + 0.088 * m), tuple(q * m for q in (0.088, 0.070, 0.044)), "chest", 0.045, sym=True, turn=(0.1, 0.34, -0.2))
        for i, (dy, r) in enumerate(((-0.060, 0.0034), (-0.082, 0.0028), (-0.176, 0.0026))):  # folds round the belly
            S.path([(0, ch[1] + dy, sp[2] + 0.156 * m), (0.05 * m, ch[1] + dy + 0.004, sp[2] + 0.146 * m), (0.094 * m, ch[1] + dy + 0.014, sp[2] + 0.112 * m)], [r, r, r * 0.4], "spine", 0.012, "-", sym=True)
    S.limb((0, ch[1] + 0.07 * b7, ch[2] + 0.004), P_(0, 0.020, -0.030), 0.090 * m * (0.84 if baby else 1.08), 0.066 * hs * (0.9 if baby else 1), "neck", 0.05)
    S.limb((0.025, nk[1] - 0.004, nk[2] - 0.040), (sh[0] * 0.92, sh[1] + 0.022, sh[2] - 0.008), 0.052 * m * b7, 0.042 * m, "clav", 0.05, sym=True)
    # arms: heavy shoulders, forearms like a wrestler's, knobbly wrists
    ua = 0.053 * m * (0.88 if baby else 1)
    S.ball(add(sh, (0.010, -0.014, 0)), (0.066 * m * b7, 0.076 * m * b7, 0.067 * m * b7), "arm", 0.035, sym=True, turn=(0, 0, 0.5))
    S.limb(sh, el, ua, ua * 0.84, "arm", 0.03, sym=True)
    if not baby:
        S.ball(add(lerp(sh, el, 0.52), (-0.006, 0, 0.012)), (ua * 0.78, 0.070, ua * 0.86), "arm", 0.018, sym=True, turn=(0.15, 0, 0.58))
        S.ball(add(lerp(sh, el, 0.5), (0.004, 0.004, -0.020 * m)), (ua * 0.7, 0.074, ua * 0.74), "arm", 0.018, sym=True, turn=(0, 0, 0.58))
    S.ball(add(lerp(el, wr, 0.28), (0.004, 0, 0)), (0.052 * m, 0.080 * b7, 0.054 * m), "fore", 0.028, sym=True, turn=(-0.32, 0, 0.38))
    S.limb(el, wr, 0.043 * m, 0.027 * m, "fore", 0.025, sym=True)
    S.ball(wr, (0.031 * m, 0.028 * m, 0.032 * m), "fore", 0.016, sym=True)
    S.ball(H(-0.06, -0.20, 0.10), 0.013 * m, "fore", 0.010, sym=True)  # the knob of the wrist
    hoof_hand(S, H, hq["r"], hq["long"])
    # legs: great haunches, a clear hock, stout shanks
    S.ball(add(hp, (0.012, -0.018, -0.012)), (0.080 * m, 0.098 * m, 0.092 * m), "thigh", 0.05, sym=True)
    S.limb(add(hp, (0.010, -0.01, 0.005)), kn, 0.077 * m, 0.051 * m, "thigh", 0.035, sym=True)
    S.ball(add(kn, (0.002, 0.002, 0.012)), (0.041 * m, 0.042 * m, 0.036 * m), "shin", 0.022, sym=True)
    S.limb(kn, an, 0.047 * m, 0.028 * m, "shin", 0.025, sym=True)
    S.ball(lerp(kn, an, 0.26), (0.040 * m, 0.058 * m, 0.043 * m), "shin", 0.025, sym=True, turn=(0.72, 0, 0))
    S.ball(add(an, (0, 0.006 * m, -0.010 * m)), (0.0275 * m, 0.034 * m, 0.029 * m), "foot", 0.014, sym=True)  # the point of the hock
    S.limb(an, add(to, (0, 0.012, 0)), 0.0265 * m, 0.031 * m, "foot", 0.014, sym=True)
    fw, fl, fh = Q["foot"]
    S.ball(add(to, (0, 0.012, 0.0)), (fw * 0.86, fh * 0.52, fw * 0.92), "foot", 0.014, sym=True)
    hoof_foot(S, to, fw, fl, fh)
    whip(S, [(0, hp[1] + 0.05, tz + 0.04)] + tail[1:], [q * m for q in (0.026, 0.027, 0.028, 0.026, 0.018)], [f"tail{i}" for i in range(4)])

    # ---- the head: a long wedge with a proud curved nose and a mouth that opens ----
    ml = 0.60 if baby else 1.0  # how long the face is
    Z = lambda z: 0.030 + (z - 0.030) * ml if z > 0.030 else z  # along the snout
    zn = Z(0.182)  # the front of the lips
    lipy = -0.030 if not baby else -0.031
    zc = Z(0.078)  # the corner of the mouth
    ly = lambda z: lipy + 0.020 * np.clip((zn - 0.034 * ml - z) / (zn - 0.034 * ml - zc), 0, 1.6) ** 2
    above = lambda p: hd[1] + ly((p[..., 2] - hd[2]) / hs) * hs - p[..., 1]
    below = lambda p: -above(p)
    S.ball(P_(0, 0.048, -0.016), R(0.084, 0.080, 0.088) if baby else R(0.075, 0.074, 0.086), "head", 0.03)
    S.ball(P_(0.040, 0.006, 0.030), R(0.038, 0.044, 0.048), "head", 0.026, sym=True)  # cheeks
    S.ball(P_(0.042, 0.004, Z(0.062)), R(0.021, 0.023, 0.026 * (0.8 if baby else 1)), "cheek", 0.022, sym=True)  # and the flesh a smile bunches up
    S.ball(P_(0, 0.040, 0.044), R(0.062, 0.050, 0.056), "head", 0.026)
    wd = 1.12 if baby else 1.0
    S.ball(P_(0, 0.012, Z(0.112)), R(0.0445 * wd, 0.0475, 0.070 * (0.62 if baby else 1)), "head", 0.024, cut=above, turn=(0.24, 0, 0))
    S.ball(P_(0, -0.006, Z(0.150)), R(0.0405 * wd, 0.0345, 0.037 * (0.66 if baby else 1)), "head", 0.020, cut=above)
    if not baby:  # the high bridge of the nose
        S.path([P_(0, 0.090, 0.050), P_(0, 0.076, 0.092), P_(0, 0.044, 0.138)], [0.0205 * hs, 0.0225 * hs, 0.0195 * hs], "head", 0.03)
    S.ball(P_(0, -0.030, Z(0.078)), R(0.0400 * wd, 0.036, 0.072 * (0.66 if baby else 1)), "jaw", 0.018, cut=below, turn=(0.12, 0, 0))
    S.ball(P_(0, -0.040, Z(0.144)), R(0.0300 * wd, 0.0215, 0.0340 * (0.66 if baby else 1)), "jaw", 0.016, cut=below)
    S.ball(P_(0, -0.054, Z(0.152)), R(0.0175 * wd, 0.0120, 0.0160), "jaw", 0.014)  # chin
    # lips: a soft roll along each edge of the mouth, found by feeling for the skin
    c0, lw = Z(0.118), 0.62 if baby else 1.0
    ang = np.linspace(0, 1, 7)
    up_, lo_ = [], []
    S0 = S.shapes
    for bone, dy, out in (("head", 0.0050, up_), ("jaw", -0.0075, lo_)):
        S.shapes = [s for s in S0 if s.bone == bone]
        for u in ang:
            a = u * 1.0 * math.pi * 0.5
            back = max(0.0, u - 0.62) / 0.38 * (c0 - zc)
            o = P_(0, ly(c0 - back) + dy, c0 - back)
            for _ in range(2):
                t = skin_at(S, o, (math.sin(a), 0, math.cos(a)))
                z = (o[2] - hd[2] + t * math.cos(a)) / hs
                o = (o[0], hd[1] + (ly(z) + dy) * hs, o[2])
            out.append(((o[0] + t * math.sin(a)) - 0.0030 * hs * math.sin(a), o[1], o[2] + (t - 0.0030 * hs) * math.cos(a)))
    S.shapes = S0
    # they meet at the corner, which hangs half way between skull and jaw
    cor = (A3(up_[-1]) + A3(lo_[-1])) / 2 - [0.0010 * hs, 0, 0]
    up_[-1] = lo_[-1] = tuple(cor)
    face(S, P_(0.044, 0.004, Z(0.062)), tuple(cor))
    S.ball(tuple(cor - A3(R(0.007, 0.003, 0.020))), R(0.0130, 0.021, 0.024), "grin", 0.014, sym=True)
    part = np.array([0, 0, 0, 0, 0.06, 0.24, 0.5])
    S.seam(up_, [q * hs * lw for q in (0.0064, 0.0066, 0.0066, 0.0060, 0.0052, 0.0044, 0.0036)], part, ["head"] * 4 + ["grin"] * 2, 0.009)
    S.seam(lo_, [q * hs * lw for q in (0.0066, 0.0066, 0.0062, 0.0056, 0.0050, 0.0042, 0.0036)], 1 - part, ["jaw"] * 4 + ["grin"] * 2, 0.010)
    for s in (1, -1):
        S.crisp += [(A3(up_[i]) * [s, 1, 1], 0.032 * hs, 0.008) for i in (0, 3, 4, 5)]
    # inside: roof and floor, a gum pad above, a row of teeth below, a tongue
    zi, lz = Z(0.108), (zn - zc) * 0.5
    with S.tagged("mouth"):
        S.ball(P_(0, lipy + 0.006, zi + 0.008), R(0.0290 * wd, 0.0150, lz * 1.06), "head", 0.005, "-")
        S.ball(P_(0, lipy - 0.004, zi + 0.004), R(0.0250 * wd, 0.0130, lz * 0.98), "jaw", 0.005, "-")
    arc = lambda a, r, z0: (r * wd * math.sin(a), z0 + r * math.cos(a))
    with S.tagged("gum"):
        S.path([P_(x, lipy + 0.0075, z) for x, z in (arc(a, 0.0245, zn - 0.0345) for a in np.linspace(-1.5, 1.5, 9))], [0.0066 * hs] * 9, "head", 0.006)
        S.path([P_(x, lipy - 0.0135, z) for x, z in (arc(a, 0.0195, zn - 0.0350) for a in np.linspace(-1.4, 1.4, 9))], [0.0062 * hs] * 9, "jaw", 0.006)
    with S.tagged("tooth"):
        for i in range(8):  # eight broad cutting teeth, fanned like a hand of cards
            a = (i - 3.5) * 0.27
            x, z = arc(a, 0.0205, zn - 0.0345)
            S.limb(P_(x, lipy - 0.0110, z), P_(x * 1.10, lipy + 0.0022 - 0.0030 * abs(i - 3.5) / 3.5, z + 0.0022), 0.0034 * hs, 0.0036 * hs, "jaw", 0.0007)
    with S.tagged("tongue"):
        S.ball(P_(0, lipy - 0.0090, zi + 0.002), R(0.0165 * wd, 0.0075, lz * 0.74), "jaw", 0.004, turn=(0.05, 0, 0))
        S.limb(P_(0, lipy - 0.0005, zi - lz * 0.4), P_(0, lipy - 0.0015, zi + lz * 0.6), 0.0015 * hs, 0.0011 * hs, "jaw", 0.006, "-")
    # eyes under a strong shelf of brow
    bg = [0.0036, 0.0118, 0.0150][stage]
    b0, b1, b2 = (1.50, 1.40, 0.62) if baby else (1.18, 1.32, 0.86)  # a lamb's brows are lifted in the middle: it wonders at everything
    S.path([P_(ex - 0.026, ey + er * b0, ez + (0.012 if baby else 0.026)), P_(ex + 0.002, ey + er * b1, ez + (0.010 if baby else 0.017)), P_(ex + 0.024, ey + er * b2, ez - 0.012)], [bg * hs, bg * 1.04 * hs, bg * 0.72 * hs], "brow", 0.030 if baby else 0.017, sym=True)
    S.ball(P_(ex + 0.006, ey, ez + 0.010), R(er * 1.10, er * 0.98, er * 1.08), "head", 0.009, "-", sym=True, turn=(0, 0.5, 0))
    S.ball(P_(ex + 0.003, ey - er * 1.16, ez + 0.003), R(er * 1.05, er * 0.36, er * 0.7), "head", 0.008, sym=True, turn=(0.2, 0.6, 0))
    # the nose: a dark damp wedge between two comma nostrils
    ny = 0.004
    S.ball(P_(0, ny, zn - 0.002), R(0.0190, 0.0120, 0.0100), "head", 0.010)
    S.ball(P_(0.0185, ny + 0.003, zn - 0.0065), R(0.0118, 0.0110, 0.0105), "head", 0.007, sym=True)
    nost = [P_(0.0085, ny - 0.0055, zn + 0.0072), P_(0.0165, ny + 0.0010, zn + 0.0050), P_(0.0255, ny + 0.0040, zn - 0.0035)]
    S.path(nost, [0.0028 * hs, 0.0044 * hs, 0.0026 * hs], "head", 0.003, "-", sym=True)
    S.limb(P_(0, ny - 0.006, zn + 0.008), P_(0, lipy + 0.001, zn + 0.004), 0.0020 * hs, 0.0026 * hs, "head", 0.005, "-")
    # ears: long and leaf-shaped, out to the sides under the horns
    e0, e1 = (P_(0.070, 0.044, -0.024), P_(0.176, -0.014, -0.026)) if baby else (P_(0.066, 0.034, -0.014), P_(0.150, -0.008, 0.004))
    ec, drop, es = lerp(e0, e1, 0.56), -0.48 if baby else -0.44, 1.12 if baby else 0.96
    S.limb(e0, lerp(e0, e1, 0.4), 0.014 * hs, 0.017 * hs, "ear", 0.014, sym=True)
    S.ball(ec, R(0.054 * es, 0.0255 * es, 0.012), "ear", 0.012, sym=True, turn=(0.35, 0.1, drop))
    S.ball(add(ec, R(0.006, 0.001, 0.0110)), R(0.042 * es, 0.0170 * es, 0.0088), "ear", 0.006, "-", sym=True, turn=(0.35, 0.1, drop))
    # horns: three-sided and heavy at the brow, back over the ears and round
    with S.tagged("horn"):
        horn = []
        if baby:
            horn = [(P_(0.036, 0.112, 0.000), 0.0140 * hs), (P_(0.043, 0.132, -0.005), 0.0105 * hs), (P_(0.049, 0.146, -0.016), 0.0055 * hs)]
        else:
            turns, n = (0.90, 60) if not grand else (1.40, 100)
            R0, r0 = (0.082, 0.0330) if not grand else (0.100, 0.0430)
            for i in range(n + 1):
                t = i / n
                a = math.radians(36) + t * turns * 2 * math.pi
                rr = R0 * (1 - 0.36 * t)
                x = 0.037 + 0.046 * math.sin(min(1, t * 3.2) * math.pi / 2) + (0.10 if not grand else 0.13) * t ** 1.15
                horn.append((P_(x, 0.052 + rr * math.sin(a), -0.046 + rr * math.cos(a)), (r0 * (1 - t) ** 0.78 + 0.0035) * hs))
        mid = np.array(P_(0, 0.052, -0.046))
        for i in range(len(horn) - 1):
            S.limb(horn[i][0], horn[i + 1][0], horn[i][1], horn[i + 1][1], "head", 0.007 if i == 0 else 0.004, sym=True)
        if not baby:  # the keel along the outside of the curl
            keel = []
            for q, r in horn:
                o = np.array(q) - mid
                o[0] = 0
                o = unit(o) * 0.80 + np.array([-0.60, 0, 0])
                keel.append((tuple(np.array(q) + o * r * 0.52), r * 0.60))
            for i in range(0, len(keel) - 2, 2):
                S.limb(keel[i][0], keel[i + 2][0], keel[i][1], keel[i + 2][1], "head", 0.010, sym=True)
    hc = H(0.7, 0.05, -0.04)
    S.focus = [(A3(P_(0, 0.004, Z(0.11))), 0.082 * hs, 2.3)] + [(A3((hc[0] * s, hc[1], hc[2])), 0.080 * hq["size"] / 0.118, 1.4) for s in (1, -1)]
    eyes = dict(at=P_(ex, ey, ez), r=er * hs, turn=0.5, tilt=[-0.14, 0.02, 0.12][stage], iris=("#5a3a1c", "#a8691c", "#a87a2c")[stage], iris2=("#b98a50", "#f0c050", "#ecd080")[stage], scale=[0.96, 0.84, 0.80][stage], white="#eadfcb", bar=[0.35, 0.8, 1][stage])

    see = P_(ex + 0.012, ey - 0.002, ez + 0.022)

    def paint(P: Paint, p, n):
        wool, deep, tips = (("#fff4e2", "#e6cda8", "#fffaf0"), ("#f3e4ca", "#cf9f6c", "#fff6e2"), ("#e8dac2", "#a4835e", "#fff6e4"))[stage]
        hide, dark, pale = (("#f7e4c8", "#8a6248", "#fbe8d2"), ("#6b4a38", "#38261f", "#dcb890"), ("#584740", "#2c2320", "#bda68e"))[stage]
        nose = ("#7a4a44", "#3a2628", "#2a2022")[stage]
        k = [0.56, 1.0, 1.28][stage]
        z = (p - A3(hd)) / hs
        x = np.abs(p[:, 0])
        rag = (P.noise(26, 8) - 0.5) * 0.05 * m + (P.noise(60, 9) - 0.5) * 0.02 * m
        # ---- wool: everywhere to begin with
        P.colour(1, wool)
        P.colour(P.noise(9, 1) * 0.55, deep)
        P.hair(1, 0.42)
        P.made(1, "hide")
        P.lie(1, (0, -0.85, -0.10))
        arms = x > sh[0] * 1.05
        P.lie(arms * 1.0, np.stack([np.sign(p[:, 0]) * 0.35, np.full(len(p), -0.8), np.full(len(p), -0.2)], 1))
        P.locks(1, 0.070 * k, tips, 0.10)
        man = np.maximum(P.ball((0, sh[1] + 0.004, sh[2] - 0.02), (sh[0] + 0.07 * m, 0.10 * m, 0.14 * m), 0.045), P.ball((0, ch[1] + 0.02, ch[2] + 0.10 * m), (0.13 * m, 0.13 * m, 0.09 * m), 0.04))
        P.locks(man, 0.104 * k, tips, 0.12)
        P.lie(man, np.stack([np.sign(p[:, 0]) * np.minimum(1, x * 9) * 0.6, np.full(len(p), -0.65), np.where(p[:, 2] > sh[2] + 0.02, 0.30, -0.40)], 1))
        # ---- a short smooth coat: belly, forearms, shanks, hands
        front = P.mask(-n[:, 2] + 0.18, 0.22)
        belly = P.mask(d_ball(p, A3((0, sp[1] - 0.020, sp[2] + 0.145 * m)), A3((0.092 * m, 0.108 * m, 0.09))) + rag * 0.7, 0.012) * front * (0 if baby else 1)
        low = np.clip((P.of("fore", "hand", "fing", "tips", "thumb") - 0.5) * 4 + (rag / m) * 14, 0, 1)
        A, B = A3(el), A3(wr)
        q = np.abs(p) * [1, 0, 0] + p * [0, 1, 1]
        along = ((q - A) @ (B - A)) / ((B - A) @ (B - A))
        low = low * np.clip((along + rag * 5 - [0.52, 0.50, 0.50][stage]) * 5, 0, 1)
        shank = np.clip((lerp(kn, an, [0.42, 0.22, 0.36][stage])[1] - p[:, 1] + rag * 0.9) / (0.03 * m), 0, 1) * (np.linalg.norm(p[:, [0, 2]] - [0, tz], axis=1) > 0.05)
        df = np.minimum(np.minimum(d_ball(z, np.array([0, 0.036, 0.074]), np.array([0.090, 0.066, 0.075])), d_limb(z, np.array([0, 0.016, 0.03]), np.array([0, -0.020, zn]), 0.080, 0.066)), d_ball(np.abs(z) * [1, 0, 0] + z * [0, 1, 1], np.array([0.05, -0.002, 0.036]), np.array([0.05, 0.05, 0.05]))) + rag * 0.22
        face = P.mask(df, 0.010)
        ears = P.limb(e0, e1, 0.036 * hs, 0.042 * hs, 0.008, sym=True)
        smooth = np.maximum.reduce([belly, low, shank, face, ears])
        P.locks(smooth > 0.3, 0.0)
        P.hair(smooth, 0.17)
        limbs = np.maximum(low, shank)
        if baby:  # brown stockings, and one brown eye and ear that are all its own
            P.colour(np.maximum(limbs, face), hide)
            P.colour(np.maximum(low * np.clip((along + rag * 4 - 0.62) * 6, 0, 1), P.mask(p[:, 1] - 0.105 + rag * 0.6, 0.012) * shank), dark)
            one = np.maximum(P.mask(d_ball(z, np.array([ex + 0.012, ey + 0.004, ez]), np.array([0.044, 0.046, 0.05])) + rag * 0.5, 0.008), ears * (p[:, 0] > 0))
            P.colour(one, "#a5744f")
            P.colour(one * P.noise(14, 4) * 0.5, dark)
            P.colour(ears * (p[:, 0] < 0), pale)
        else:
            P.colour(np.maximum(limbs, np.maximum(face, ears)), hide)
            P.colour(np.maximum(limbs, face) * P.noise(11, 4) * 0.8, dark)
            P.colour(low * np.clip((along + rag * 3 - 0.55) * 2, 0, 1) * 0.7, dark)
            P.colour(shank * P.mask(p[:, 1] - an[1] - 0.01, 0.03) * 0.6, dark)
            P.colour(belly, pale)
            P.colour(belly * P.noise(14, 5) * 0.4, hide)
            P.hair(belly, 0.12)
            # a crooked blaze down the nose, tan points over the eyes, a pale chin
            blaze = P.mask(np.abs(z[:, 0] + 0.004 * np.sin(z[:, 2] * 60)) - (0.012 + 0.010 * np.clip((z[:, 2] - 0.05) / 0.12, 0, 1)) + rag * 0.10, 0.005) * face * P.mask(-(z[:, 1] + 0.004), 0.008)
            P.colour(blaze * 0.92, wool)
            P.colour(P.ball(P_(0, -0.040, zn - 0.030), R(0.046, 0.026, 0.05), 0.012) * [0, 0.55, 0.9][stage] * (z[:, 1] < lipy + 0.02), pale if not grand else "#d8cfc0")
            P.colour(P.path([P_(ex - 0.022, ey + er * 1.3, ez + 0.034), P_(ex + 0.004, ey + er * 1.45, ez + 0.024)], 0.010 * hs, 0.006) * 0.8, pale if not grand else "#e6dccb")
        P.lie(limbs, (0, -0.8, 0))
        P.lie(face, np.stack([np.sign(z[:, 0]) * 0.35, np.full(len(p), 0.25), np.full(len(p), -0.75)], 1))
        # wool breaks over the edge of the smooth coat in loose locks
        hem = np.clip(1 - np.abs(low - 0.15) * 7.5, 0, 1) * (low < 0.3)
        P.locks(hem, 0.105 * k, tips, 0.08)
        hem = np.clip(1 - np.abs(shank - 0.15) * 7.5, 0, 1) * (shank < 0.3)
        P.locks(hem, 0.085 * k, tips, 0.08)
        if not baby:  # shaggy feathering at wrists and fetlocks
            cuff = np.maximum(P.mask(np.abs(along - 0.84) - 0.13, 0.05) * low, P.mask(np.abs(p[:, 1] - to[1] - 0.030 * m) - 0.020 * m, 0.012) * shank)
            P.locks(cuff > 0.4, 0.060 * k, pale if grand else "#9a7350", 0.12)
        # the poll: a mop between the horns, sideburns under the ears
        mop = P.ball(P_(0, 0.122, 0.004), R(0.040, 0.036, 0.040) if not baby else R(0.05, 0.035, 0.05), 0.012)
        P.colour(mop, wool)
        P.hair(mop, 0.6)
        P.locks(mop, [0.046, 0.054, 0.062][stage] * hs, tips, 0.45)
        P.lie(mop, np.stack([z[:, 0] * 26, np.full(len(p), 0.1), np.full(len(p), 0.7)], 1))  # parted, so it falls to either side of the eyes
        back = P.ball(P_(0, 0.040, -0.060), R(0.10, 0.10, 0.06), 0.02) * (1 - face)
        P.locks(back * (mop < 0.2), 0.050 * k * hs, tips, 0.1)
        if not baby:
            burn = P.ball(P_(0.066, -0.020, 0.008), R(0.034, 0.05, 0.034), 0.014, sym=True) * (1 - face)
            P.locks(burn, 0.085 * k, tips, 0.1)
            bd = P.path([P_(0, -0.064, zn - 0.030), P_(0, -0.064, zn - 0.060), P_(0, -0.058, zn - 0.090)], [0, 0.0160, 0.024][stage] * hs, 0.008)
            P.colour(bd, wool)
            P.hair(bd, 0.4)
            P.locks((bd > 0.3) & (n[:, 1] < 0.2), [0, 0.040, 0.120][stage] * hs, tips, 0.05)
            P.fine = np.where(bd > 0.2, 0.5, P.fine)
            P.lie(bd, (0, -1, 0.15))
        P.colour(P.path(nost, 0.0036 * hs, 0.0014) * 0.95, "#170d0d")
        # eye rims, nose, lips, the insides of the ears: bare
        rim = P.ball(P_(ex + 0.002, ey, ez + 0.002), R(er * 1.42, er * 1.24, er * 1.45), 0.005, sym=True)
        P.colour(rim * 0.8, dark if not baby else "#6e4a3a")
        P.hair(rim, 0)
        P.made(rim > 0.6, "skin")
        pad = np.maximum(P.ball(P_(0, ny - 0.001, zn), R(0.026, 0.0125, 0.014), 0.004), P.path(nost, 0.0085 * hs, 0.003))
        P.colour(pad, nose)
        P.hair(pad, 0)
        P.made(pad > 0.5, "wet")
        P.colour(P.path(nost, 0.0034 * hs, 0.0014) * 0.95, "#120a0a")
        lips = np.maximum(P.path(up_, 0.0088 * hs * lw, 0.003), P.path(lo_, 0.0145 * hs * lw, 0.004))
        P.colour(lips * [0.55, 0.85, 0.85][stage], ("#b98078", "#5a3a36", "#4a3532")[stage])
        P.hair(lips, 0)
        P.made(lips > 0.6, "skin")
        inn = P.ball(add(ec, R(0.006, 0.001, 0.0110)), R(0.043 * es, 0.0175 * es, 0.0105), 0.004, sym=True, turn=(0.35, 0.1, drop))
        P.colour(inn, ("#eab0a0", "#c08a7c", "#8e6a62")[stage])
        P.hair(inn, 0.04)
        P.made(inn > 0.6, "skin")
        P.sheen(smooth, 0.3)
        # ---- horn: the curls, and hooves on all fours
        hv = P.on(S, "hoof", soft=0.0014, off=0.0008)
        P.colour(hv, ("#dcc6a4", "#d6bd94", "#c4aa84")[stage])
        P.colour(hv * P.noise(24, 3) * 0.6, ("#a5825f", "#94714f", "#7d6148")[stage])
        tipward = np.maximum(P.mask(p[:, 1] - 0.012, 0.012) * P.of("toes", "foot"), np.clip(((np.abs(p) * [1, 0, 0] + p * [0, 1, 1] - A3(H(0.95, 0, 0))) @ H.u) / (0.25 * H.k), 0, 1) * P.of("tips"))
        P.colour(hv * tipward * 0.85, ("#6a4d3a", "#2e221c", "#241c18")[stage])
        P.hair(hv, 0)
        P.locks(hv, 0)
        P.made(hv > 0.5, "horn")
        P.lie(hv, (0, 0, 0))
        hw = P.on(S, "horn", soft=0.0016, off=0.0010)
        H1, H2, H3 = (("#dcc6a0", "#b89c74", "#8f7552"), ("#d6b581", "#946e46", "#523c29"), ("#cdb48c", "#86694a", "#43342a"))[stage]
        P.colour(hw, H1)
        P.hair(hw, 0)
        P.locks(hw, 0)
        P.made(hw > 0.5, "horn")
        if baby:
            P.lie(hw, (0, 0, 0))
        else:  # rings of growth, close together at the root and wide apart in the long middle
            pts, rad = np.array([h[0] for h in horn]), np.array([h[1] for h in horn])
            s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
            d2 = ((q[:, None] - pts[None]) ** 2).sum(2)
            i = np.clip(d2.argmin(1), 1, len(pts) - 2)
            tan = pts[i + 1] - pts[i - 1]
            tan /= np.linalg.norm(tan, axis=1, keepdims=True)
            here = s[i] + np.einsum("ij,ij->i", q - pts[i], tan)
            u = here / s[-1]
            v = np.clip(u, 0, 1) * 1.4 - 0.7  # (the shader cuts the rings; saved as bytes, so what is left over goes in the second number)
            P.lie(hw > 0.5, np.stack([np.round(v * 127) / 127, (v * 127 - np.round(v * 127)) * 0.6, np.full(len(p), 0.4)], 1))
            P.colour(hw * np.clip(1 - u * 5, 0, 1) * 0.7, H2)
            P.colour(hw * np.clip(u * 1.7 - 0.95, 0, 1), H3)
            P.colour(hw * P.noise(9, 7) * 0.4, H2)
        # ---- the mouth
        with P.lay():
            inner = P.on(S, "mouth", soft=0.003, off=0.0012)
            gum, tooth, tong = P.on(S, "gum", soft=0.002, off=0.001), P.on(S, "tooth", soft=0.0009, off=0.0016), P.on(S, "tongue", soft=0.002, off=0.001)
        wet = np.maximum.reduce([inner, gum, tong])
        P.hair(np.maximum(wet, tooth), 0)
        P.locks(np.maximum(wet, tooth), 0)
        edge = A3(up_)[np.argsort(A3(up_)[:, 2])]
        line = [np.interp(p[:, 2], edge[:, 2], edge[:, i]) for i in (0, 1)]  # the edge of the upper lip, as far forward as each point
        cheek = np.clip((line[0] - np.abs(p[:, 0])) / (0.004 * hs) - 0.5, 0, 1) * P.mask(np.abs(p[:, 1] - line[1] + 0.008 * hs) - 0.020 * hs, 0.004) * P.mask(cor[2] - 0.010 * hs - p[:, 2], 0.003)  # whatever lies inside the lips
        hollow = np.maximum(P.within(S, "mouth", 0.0045 * hs), cheek)  # nothing grows in there
        P.hair(hollow, 0)
        P.locks(hollow > 0.05, 0)
        P.colour(hollow * 0.8, "#80504a")
        P.lie(np.maximum(wet, tooth), (0, 0, 0))
        P.colour(inner, "#6a2e2e")
        P.colour(gum, "#b0625e")
        P.colour(tong, "#c4696a")
        P.colour(tooth, "#f2e8cf")
        P.lie(tooth > 0.5, np.stack([np.zeros(len(p)), np.clip((z[:, 1] - lipy + 0.006) / 0.006, -1, 1) * 0.5, np.zeros(len(p))], 1))  # (the shader parts them)
        P.made(wet > 0.5, "wet")
        P.made(tooth > 0.5, "tooth")
        bare = P.kind == 0
        old = [0.0, 0.35, 0.7][stage]
        P.crease(bare, np.zeros(3))
        P.crease(rim * bare * (z[:, 1] < ey), (0, 0.7 * old, 0))
        P.crease(lips * bare, (0.35, 0, 0.2))
        P.soft = np.where(face > 0.3, [0.6, 0.9, 1.0][stage], P.soft)
    v = H.v * (1 if H.v[2] > 0 else -1)
    return S, paint, dict(eyes=eyes, lid=("#e9cfb4", "#5d4335", "#4a3b34")[stage], coat=[0.040, 0.042, 0.046][stage], teeth=[round(float(q), 4) for q in (wd * hs, hs, hd[2] + (zn - 0.0345) * hs, 0.27)], strand=1.15, head=round(hs, 3), rings=[1, 1.0, 1.3][stage], gape=0.42, grip=[round(float(a), 3) for a in v],
                          skin=48000, shell=9000, grain=[0.4, 0.9, 1.1][stage], tress=dict(gap=0.135, wide=0.16, least=0.0075, wild=0.14, weight=[0.9, 1.3, 1.6][stage], curl=[1.0, 0.8, 0.85][stage], off=[(see, er * 1.15 * hs), ((-see[0], see[1], see[2]), er * 1.15 * hs)]))
