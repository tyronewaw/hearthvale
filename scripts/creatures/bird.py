"""The rooster: a cockerel grown to a god's size. A cape of long hackles over a barrel of a breast, wings that end in
strong scaly hands (as the first birds' did), great clawed feet, a hooked beak that opens, a comb and wattles that swing."""
from __future__ import annotations

import math

import numpy as np

from ape import Hand, ball_in, unit
from body import A3, Body, face as face_joints, add, lerp
from sculpt import Paint, Sculpt, d_ball, d_limb


def claw_hand(S, H, r, long, curl=0.42, spread=0.11):
    """Three thick scaled fingers and a thumb, knuckled and padded, each with a hooked claw."""
    pal = lambda *a, **k: ball_in(S, H, *a, **k)
    pal((0.30, 0.0, 0.0), (0.33, 0.37, 0.20), "hand", 0.026)
    pal((0.44, 0.0, 0.02), (0.37, 0.20, 0.17), "hand", 0.02)
    pal((0.28, 0.25, -0.08), (0.18, 0.27, 0.17), "hand", 0.02)
    ways = []
    for i in range(3):
        q = i - 1
        ln, v0 = long * (0.90, 1.10, 1.0)[i], q * 0.265
        base = np.array([0.52 + 0.04 * (q == 0), v0, 0.03])
        S.limb(H(0.05, v0 * 0.4, 0.07), H(base[0], v0, 0.10), 0.05 * H.k, 0.066 * H.k, "hand", 0.014, sym=True)
        a = 0.08 + curl * 0.4
        pts, at, ang = [base], base.copy(), a
        for j, part in enumerate((0.42, 0.33, 0.25)):
            at = at + np.array([math.cos(ang), q * spread, -math.sin(ang)]) * ln * part
            pts.append(at.copy())
            ang += curl * (1.0, 0.8, 0)[j]
        ball_in(S, H, (base[0], v0, 0.05), (r * 1.2, r * 1.2, r * 1.16), "hand", 0.012)
        for j, bone in enumerate(("fing", "tips", "tips")):
            S.limb(H(*pts[j]), H(*pts[j + 1]), r * (0.98, 0.90, 0.84)[j] * H.k, r * (0.88, 0.82, 0.70)[j] * H.k, bone, 0.012 if j == 0 else 0.005, sym=True)
            if j:
                S.ball(H(*(pts[j] + [0, 0, r * 0.10])), r * 1.02 * H.k, bone, 0.006, sym=True)
            mid = (pts[j] + pts[j + 1]) / 2 - np.array([0, 0, r * 0.36])
            ball_in(S, H, mid, (r * 0.84, ln * (0.17, 0.14, 0.12)[j], r * 0.76), bone, 0.006, bend=a + curl * (0, 1, 1.8)[j])
        e, d = pts[3], unit(pts[3] - pts[2])
        dn = np.array([d[2], 0, -d[0]])
        with S.tagged("claw"):
            S.path([H(*(e - d * r * 0.1 - dn * r * 0.2)), H(*(e + d * r * 0.95 - dn * r * 0.22)), H(*(e + d * r * 1.85 + dn * r * 0.16)), H(*(e + d * r * 2.45 + dn * r * 0.85))],
                   [r * q_ * H.k for q_ in (0.58, 0.50, 0.32, 0.05)], "tips", 0.003, sym=True)
        ways.append((pts, r, ln))
    t0, t1, t2, t3 = np.array([0.10, 0.25, -0.05]), np.array([0.34, 0.47, -0.13]), np.array([0.55, 0.57, -0.22]), np.array([0.70, 0.58, -0.30])
    rt = r * 1.04
    S.limb(H(*t0), H(*t1), rt * 1.12 * H.k, rt * H.k, "thumb", 0.02, sym=True)
    S.limb(H(*t1), H(*t2), rt * 0.96 * H.k, rt * 0.88 * H.k, "thumb", 0.006, sym=True)
    S.limb(H(*t2), H(*t3), rt * 0.88 * H.k, rt * 0.70 * H.k, "thumb", 0.005, sym=True)
    S.ball(H(*t2), rt * 1.0 * H.k, "thumb", 0.006, sym=True)
    d = unit(t3 - t2)
    with S.tagged("claw"):
        S.path([H(*(t3 - d * 0.02)), H(*(t3 + d * rt * 0.95 + [0, 0.02, 0.01])), H(*(t3 + d * rt * 1.8 + [0, -0.01, -0.03])), H(*(t3 + d * rt * 2.3 + [0, -0.07, -0.08]))], [rt * q_ * H.k for q_ in (0.56, 0.46, 0.3, 0.05)], "thumb", 0.003, sym=True)
    ways.append(([t1, t2, t3], rt, 0.4))
    return ways


def claw_foot(S, an, to, sk, fl, spur=0.0):
    """A great scaly foot: a stout shank, three knuckled toes before and one behind, pads beneath, hooked claws."""
    floor = lambda p: 0.0012 - p[..., 1]
    S.ball(an, (sk * 1.26, sk * 1.45, sk * 1.36), "foot", 0.014, sym=True)
    S.limb(an, add(to, (0, sk * 1.1, -sk * 0.3)), sk * 1.0, sk * 1.06, "foot", 0.012, sym=True)
    S.ball(add(to, (0, sk * 0.95, 0)), (sk * 1.45, sk * 1.10, sk * 1.5), "foot", 0.014, sym=True)
    S.ball(add(to, (0, sk * 0.42, sk * 0.2)), (sk * 1.35, sk * 0.62, sk * 1.45), "foot", 0.012, sym=True, cut=floor)
    ways = []
    for a, ln in ((0.02, 1.0), (0.56, 0.86), (-0.46, 0.84), (math.pi - 0.22, 0.60)):
        bone = "toes" if ln > 0.7 else "foot"
        d = np.array([math.sin(a), 0, math.cos(a)])
        b = lambda t, y: tuple(A3(to) * [1, 0, 1] + d * fl * ln * t + [0, y * sk, 0])
        q = 1.0 if ln > 0.7 else 0.88
        P = [b(0.10, 1.12), b(0.40, 1.24), b(0.70, 1.10), b(0.96, 0.80)]
        for j in range(3):
            S.limb(P[j], P[j + 1], sk * q * (0.92, 0.84, 0.77)[j], sk * q * (0.80, 0.74, 0.62)[j], bone, 0.012 if j == 0 else 0.005, sym=True)
            if j:
                S.ball(add(P[j], (0, sk * 0.05, 0)), sk * q * (0, 0.95, 0.86)[j], bone, 0.006, sym=True)
            c = lerp(P[j], P[j + 1], 0.52)
            S.ball((c[0], sk * 0.42, c[2]), (sk * q * 0.86, sk * 0.52, fl * ln * 0.135), bone, 0.007, sym=True, turn=(0, a, 0), cut=floor)
        with S.tagged("claw"):
            S.path([b(0.93, 0.88), b(1.08, 1.14), b(1.24, 0.88), b(1.36, 0.14)], [sk * q * 0.58, sk * q * 0.50, sk * q * 0.33, 0.0016], bone, 0.003, sym=True)
        ways.append((d, P[0], P[3]))
    if spur:
        o = lerp(an, to, 0.42)
        with S.tagged("claw"):
            S.path([add(o, (-sk * 0.3, 0, -sk * 0.5)), add(o, (-sk * 0.5, 0.004, -sk * 1.5)), add(o, (-sk * 0.5, sk * 0.7, -sk * 2.6)), add(o, (-sk * 0.4, sk * 1.7, -sk * 3.3))], [sk * 0.66, sk * 0.5, sk * 0.3, 0.0018], "foot", 0.006, sym=True)
    return ways


# proportions at each age: a ball of fluff, a gangling cockerel, a champion
AGE = [
    dict(hs=1.46, m=0.84,
         J=dict(hip=(0.056, 0.225, -0.004), knee=(0.078, 0.158, 0.034), ankle=(0.072, 0.094, -0.022), toe=(0.080, 0.022, 0.012),
                spine=(0, 0.300, 0.002), chest=(0, 0.375, 0.010), neck=(0, 0.462, 0.020), head=(0, 0.545, 0.038),
                shoulder=(0.108, 0.412, 0.004), elbow=(0.162, 0.352, -0.006), wrist=(0.196, 0.304, 0.026)),
         hand=dict(size=0.052, r=0.150, long=0.80, spread=0.19), foot=(0.0155, 0.072)),
    dict(hs=1.18, m=1.0,
         J=dict(hip=(0.092, 0.425, -0.030), knee=(0.128, 0.312, 0.056), ankle=(0.120, 0.168, -0.050), toe=(0.132, 0.030, 0.012),
                spine=(0, 0.525, -0.014), chest=(0, 0.635, 0.018), neck=(0, 0.755, 0.036), head=(0, 0.880, 0.078),
                shoulder=(0.160, 0.700, 0.004), elbow=(0.258, 0.548, -0.030), wrist=(0.312, 0.402, 0.032)),
         hand=dict(size=0.104, r=0.152, long=0.72), foot=(0.0215, 0.122)),
    dict(hs=1.26, m=1.18,
         J=dict(hip=(0.106, 0.405, -0.040), knee=(0.150, 0.292, 0.056), ankle=(0.142, 0.160, -0.058), toe=(0.156, 0.034, 0.010),
                spine=(0, 0.510, -0.020), chest=(0, 0.640, 0.020), neck=(0, 0.762, 0.056), head=(0, 0.884, 0.118),
                shoulder=(0.198, 0.712, 0.012), elbow=(0.316, 0.542, -0.018), wrist=(0.378, 0.376, 0.050)),
         hand=dict(size=0.124, r=0.158, long=0.72), foot=(0.0260, 0.146)),
]


def chicken(stage):
    S = Sculpt()
    baby, grand = stage == 0, stage == 2
    Q = AGE[stage]
    hs, m, J, hq = Q["hs"], Q["m"], Q["J"], Q["hand"]
    b7 = 0.8 if baby else 1.0
    down = unit(np.array(J["wrist"]) - np.array(J["elbow"]) + np.array([-0.02, -0.10, 0.02]))
    H = Hand(J["wrist"], down, 0.75, hq["size"])
    hp, sp, ch, nk, hd = J["hip"], J["spine"], J["chest"], J["neck"], J["head"]
    sh, el, wr, kn, an, to = J["shoulder"], J["elbow"], J["wrist"], J["knee"], J["ankle"], J["toe"]
    tz, tl = hp[2] - (0.112 * m if not baby else 0.088), [0.42, 0.95, 1.2][stage]
    ty = hp[1] + (0.085 * m if not baby else 0.05)
    tail = [(0, ty, tz), (0, ty + 0.035, tz - 0.040 * tl), (0, ty + 0.080, tz - 0.070 * tl), (0, ty + 0.13, tz - 0.090 * tl), (0, ty + 0.18, tz - 0.100 * tl)]
    Body(S, pelvis=(0, hp[1] + 0.02, hp[2]), tail=tail, jaw=(0, -0.004 * hs, 0.024 * hs), hand=H(0.54, 0, 0.02), **J)
    S.joint("tips", H(0.52 + hq["long"] * 0.44, 0, -0.03), "fing", sym=True)
    S.joint("thumb", H(0.12, 0.26, -0.05), "hand", sym=True)
    P_ = lambda x, y, z: (hd[0] + x * hs, hd[1] + y * hs, hd[2] + z * hs)
    R = lambda *r: tuple(x * hs for x in r)
    ex, ey, ez, er = (0.0440, 0.036, 0.0420, 0.0262) if baby else (0.0420, 0.0430, 0.0380, 0.0212)
    turn = 0.62 if baby else 0.68
    S.joint("brow", P_(ex * 0.9, ey + er * 1.1, ez), "head", sym=True)
    if not baby:
        S.joint("comb", P_(0, 0.080, 0.010), "head")
        S.joint("watt", P_(0.014, -0.022, 0.066), "jaw", sym=True)

    # ---- trunk: a great prow of a breast, the back sloping down to a lifted tail
    if baby:
        S.ball((0, 0.318, 0.006), (0.146, 0.134, 0.142), "spine", 0.05)
        S.ball((0, 0.262, -0.012), (0.128, 0.088, 0.124), "hips", 0.05)
        S.ball((0, 0.392, 0.012), (0.114, 0.084, 0.108), "chest", 0.05)
        S.ball((0, ty, tz + 0.004), (0.040, 0.036, 0.044), "tail0", 0.04, turn=(0.5, 0, 0))
        S.limb((0, 0.42, 0.012), (0, hd[1] - 0.01, hd[2] - 0.02), 0.086, 0.076, "neck", 0.04)
    else:
        S.ball((0, ch[1] - 0.026, ch[2] + 0.040 * m), (0.142 * m, 0.142 * m, 0.126 * m), "chest", 0.06)
        S.ball((0, ch[1] + 0.050 * m, ch[2] - 0.012), (0.138 * m, 0.090 * m, 0.104 * m), "chest", 0.05)
        S.ball((0.062 * m, ch[1] + 0.004, ch[2] + 0.098 * m), tuple(q * m for q in (0.080, 0.092, 0.056)), "chest", 0.05, sym=True, turn=(0.1, 0.34, -0.1))
        S.ball((0, sp[1] - 0.010, sp[2] + 0.006), (0.124 * m, 0.110 * m, 0.124 * m), "spine", 0.06)
        S.ball((0, hp[1] + 0.036 * m, hp[2] - 0.034 * m), (0.112 * m, 0.082 * m, 0.108 * m), "hips", 0.06)
        S.limb((0, ty - 0.012, tz + 0.05), tail[1], 0.070 * m, 0.032 * m, "tail0", 0.05)
        S.limb((0, ch[1] + 0.07, ch[2] + 0.004), nk, 0.098 * m, 0.082 * m, "chest", 0.05)
        S.limb(nk, P_(0, 0.004, -0.018), 0.082 * m, 0.058 * hs, "neck", 0.05)
        S.limb((0.03, sh[1] + 0.004, sh[2] - 0.012), (sh[0] * 0.90, sh[1] + 0.016, sh[2] - 0.006), 0.058 * m, 0.044 * m, "clav", 0.05, sym=True)
    # arms: a flier's shoulders, a lean strong forearm, bare scaly hands
    ua = 0.047 * m * (0.70 if baby else 1)
    S.ball(add(sh, (0.008, -0.014, 0)), tuple(q * m * (0.62 if baby else 1) for q in (0.060, 0.074, 0.064)), "arm", 0.035, sym=True, turn=(0, 0, 0.5))
    S.limb(sh, el, ua, ua * 0.80, "arm", 0.03, sym=True)
    if not baby:
        S.ball(add(lerp(sh, el, 0.5), (-0.004, 0, 0.010)), (ua * 0.78, 0.068 * m, ua * 0.86), "arm", 0.018, sym=True, turn=(0.15, 0, 0.56))
    S.ball(add(lerp(el, wr, 0.28), (0.003, 0, 0)), tuple(q * m * (0.66 if baby else 1) for q in (0.043, 0.072, 0.046)), "fore", 0.026, sym=True, turn=(-0.30, 0, 0.38))
    S.limb(el, wr, 0.037 * m * b7, 0.0245 * m * b7, "fore", 0.024, sym=True)
    S.ball(wr, tuple(q * m * (0.72 if baby else 1) for q in (0.030, 0.028, 0.031)), "fore", 0.014, sym=True)
    fans = claw_hand(S, H, hq["r"], hq["long"], spread=hq.get("spread", 0.13))
    # legs: mighty drumsticks on scaly shanks
    S.ball(add(hp, (0.012 * m, -0.014, 0.000)), (0.082 * m, 0.100 * m * b7, 0.092 * m), "thigh", 0.045, sym=True, turn=(-0.30, 0, 0))
    S.limb(add(hp, (0.006, -0.01, 0.006)), kn, 0.074 * m, 0.055 * m, "thigh", 0.035, sym=True)
    S.limb(kn, lerp(kn, an, 0.80), 0.053 * m, 0.028 * m * (0.8 if baby else 1), "shin", 0.028, sym=True)
    S.ball(add(lerp(kn, an, 0.24), (0, 0, -0.006)), (0.046 * m, 0.056 * m * b7, 0.048 * m), "shin", 0.025, sym=True, turn=(0.62, 0, 0))
    sk, fl = Q["foot"]
    toes = claw_foot(S, an, to, sk, fl, spur=1.0 if grand else 0.0)

    # ---- the head: a proud skull, a strong hooked beak that opens far back under the eye ----
    if baby:
        S.ball(P_(0, 0.034, -0.004), R(0.072, 0.068, 0.072), "head", 0.03)
        S.ball(P_(0.032, 0.006, 0.022), R(0.036, 0.034, 0.038), "head", 0.025, sym=True)
    else:
        S.ball(P_(0, 0.036, -0.004), R(0.057, 0.055, 0.066), "head", 0.025)
        S.ball(P_(0.027, 0.004, 0.016), R(0.032, 0.036, 0.042), "head", 0.022, sym=True)
        S.limb(P_(0, 0.040, 0.010), P_(0, 0.030, 0.046), 0.044 * hs, 0.030 * hs, "head", 0.02)
    zr, zt, zc, by, bw = (0.050, 0.102, 0.040, 0.004, 0.94) if baby else (0.044, 0.130, 0.026, 0.004, 1.0)  # root, tip, corner; height; width
    bl = zt - zr
    ly = lambda z: by - 0.008 + 0.0055 * np.clip((zr + bl * 0.45 - z) / (bl * 0.45 + zr - zc), 0, 1.5) ** 2 - 0.0045 * np.clip((z - zr - bl * 0.55) / (bl * 0.45), 0, 1.3) ** 2
    above = lambda p: hd[1] + ly((p[..., 2] - hd[2]) / hs) * hs - p[..., 1]
    below = lambda p: -above(p)
    hb = 0.62 if baby else 1.0  # how deep the beak is
    # the beak is lofted: at each step along it a ridged vault above the line of the mouth, and a keel below it
    long_ = lambda z: np.clip((z - zr) / bl, -0.45, 1.0)
    hook = 0.45 if baby else 1.0
    edge_ = lambda t: ly(zr + bl * np.minimum(t, 0.8)) - 0.0230 * hook * np.clip((t - 0.62) / 0.38, 0, 1) ** 2
    crest = lambda t: by + np.interp(t, (-0.45, 0.0, 0.25, 0.5, 0.72, 0.88, 1.0), np.array((0.0330, 0.0335, 0.0310, 0.0240, 0.0110, -0.0060, -0.0270 * (1 if not baby else 0.62) - 0.004)) * (hb if baby else 1))
    half = lambda t: bw * np.interp(t, (-0.45, 0.0, 0.25, 0.5, 0.72, 0.88, 1.0), (0.0310, 0.0285, 0.0245, 0.0182, 0.0118, 0.0070, 0.0036)) * (0.92 if baby else 1)
    keel = lambda t: np.interp(t, (-0.45, 0.0, 0.3, 0.55, 0.74, 0.86), (0.0240, 0.0215, 0.0165, 0.0105, 0.0055, 0.0020)) * (0.66 if baby else 1)

    def loft(p, up):
        q = (p - A3(hd)) / hs
        t = long_(q[..., 2])
        line = edge_(t) if up else ly(zr + bl * t) - 0.0006
        h = np.maximum(crest(t) - line, 0.0030) if up else keel(np.minimum(t, 0.86))
        w = half(t) * (1 if up else 0.90)
        x, y = np.abs(q[..., 0]), (q[..., 1] - line) * (1 if up else -1)
        u, v = x / w, np.maximum(y, 0) / h
        e = 1.75 if up else 2.0  # a little sharper than round, so there is a ridge along the top
        k = (u ** e + v ** e + 1e-9) ** (1 / e)
        side = (k - 1) * np.minimum(w, h)
        d = np.maximum(side, -y - 0.0004)
        end = zr + bl * (1.0 if up else 0.86)
        return np.maximum(np.maximum(d, q[..., 2] - end), zr - bl * 0.42 - q[..., 2]) * hs

    with S.tagged("beak"):
        for up in (True, False):
            S._add(lambda p, up=up: loft(p, up), A3(P_(-0.034, by - 0.050, zr - bl * 0.42)), A3(P_(0.034, by + 0.040, zt + 0.002)), "head" if up else "jaw", 0.006, "+")
    # fleshy corners of the mouth, that a pleased bird tucks up into its cheeks
    cor, fl_ = P_(0.0345, float(ly(zc)), zc), hs * (0.62 if baby else 1)
    face_joints(S, P_(0.034, 0.008, 0.026), cor)
    S.ball(P_(0.031, 0.004, 0.022), R(0.022, 0.024, 0.026), "cheek", 0.020, sym=True)
    for bone, dy, d in (("head", 0.0045, 0.0), ("jaw", -0.0055, 1.0)):
        S.seam([P_(0.0262 * bw, float(ly(zr)) + dy, zr + 0.002), P_(0.0312, float(ly((zr + zc) / 2)) + dy * 0.6, (zr + zc) / 2), cor], [0.0052 * fl_, 0.0044 * fl_, 0.0034 * fl_], [d, 0.25 + d * 0.5, 0.5], [bone, "grin"], 0.008)
    S.ball(tuple(A3(cor) - A3(R(0.004, 0.002, 0.012))), R(0.010, 0.014, 0.014), "grin", 0.012, sym=True)
    for s in (1, -1):
        S.crisp.append((A3(P_(0.024, float(ly(zr)), zr)) * [s, 1, 1], 0.030 * hs, 0.009))
    for t in (0.15, 0.6):  # and the two halves of the beak are quite separate
        S.crisp.append((A3(P_(0, float(ly(zr + bl * t)), zr + bl * t)), 0.034 * hs, 0.003))
    with S.tagged("mouth"):
        S.ball(P_(0, by - 0.002, zr + bl * 0.04), R(0.0150 * bw, 0.0095 * (0.8 if baby else 1), bl * 0.48), "head", 0.004, "-")
        S.ball(P_(0, by - 0.0055, zr + bl * 0.02), R(0.0112 * bw, 0.0062, bl * 0.44), "jaw", 0.004, "-")
    with S.tagged("tongue"):
        S.path([P_(0, by - 0.0125, zr - bl * 0.22), P_(0, by - 0.0105, zr + bl * 0.10), P_(0, by - 0.0085, zr + bl * 0.34)], [0.0068 * hs * bw, 0.0056 * hs * bw, 0.0026 * hs], "jaw", 0.004)
    def on_beak(t, y):  # a point on its flank
        h = float(crest(t) - edge_(t))
        return P_(float(half(t)) * (1 - y ** 1.75) ** (1 / 1.75), float(edge_(t)) + h * y, zr + bl * t)

    nost = [on_beak(0.17, 0.56), on_beak(0.31, 0.50)]
    S.path(nost, [0.0030 * hs, 0.0022 * hs], "head", 0.002, "-", sym=True)
    # eyes in deep sockets under a hard brow
    bg = [0.0032, 0.0084, 0.0100][stage]
    bi_ = 0.005 if baby else 0.0
    b0, b1, b2 = (1.68, 1.76, 1.40) if baby else (1.02, 1.30, 1.12) if not grand else (0.90, 1.22, 1.16)
    S.path([P_(ex - 0.021, ey + er * b0, ez + 0.022 - bi_), P_(ex - 0.002, ey + er * b1, ez + 0.012 - bi_), P_(ex + 0.012, ey + er * b2, ez - 0.014 - bi_)], [bg * hs, bg * 1.04 * hs, bg * 0.7 * hs], "brow", 0.016, sym=True)
    S.ball(P_(ex + 0.006, ey, ez + 0.008), R(er * 1.10, er * 0.99, er * 1.08), "head", 0.007, "-", sym=True, turn=(0, turn, 0))
    S.ball(P_(ex + 0.003, ey - er * 1.15, ez + 0.001), R(er * 1.05, er * 0.34, er * 0.7), "head", 0.007, sym=True, turn=(0.2, 0.8, 0))
    # comb and wattles
    watt = []
    if not baby:
        big = 1.0 if not grand else 1.42
        spikes = ((0.044, 0.026, 0.50), (0.026, 0.042, 0.30), (0.004, 0.054, 0.10), (-0.019, 0.052, -0.14), (-0.041, 0.042, -0.40), (-0.060, 0.026, -0.75))
        # a young cock's comb is too big for him and flops over; an old one's stands like a crown
        lean = 0.62 if not grand else 0.05
        with S.tagged("comb"):
            base = [P_(0, 0.064, 0.050), P_(0, 0.084, 0.031), P_(0, 0.092, 0.004), P_(0, 0.087, -0.026), P_(0, 0.072, -0.052)]
            S.path(base, [q * hs for q in (0.0080, 0.0105, 0.0112, 0.0105, 0.0075)], "comb", 0.010)
            blade = 0.030 * big
            S.ball(P_(math.sin(lean * 0.5) * blade * 0.5, 0.088 + blade * 0.45, -0.006), R(0.0082, blade, 0.054), "comb", 0.012, turn=(-0.12, 0, -lean * 0.5))  # one blade, cut into points
            for z0, ln, tip_ in spikes:
                y0, ln = 0.086 - z0 ** 2 * 8, ln * big
                x0 = math.sin(lean * 0.5) * 0.018 * big
                for at_, half_, th, dp, more in ((0.55, 0.62, 0.0078, 0.0132, 0.75), (0.98, 0.42, 0.0052, 0.0076, 1.15)):  # broad at the foot, thin at the point
                    a_ = lean * more
                    S.ball(P_(x0 + math.sin(a_) * ln * at_, y0 + math.cos(a_) * math.cos(tip_) * ln * at_, z0 + math.sin(tip_) * ln * at_ * 0.8), R(th, ln * half_, dp * (0.85 + 0.15 * big)), "comb", 0.007, turn=(tip_, 0, -a_))
        wl = 0.030 * (1.0 if not grand else 1.45)
        with S.tagged("wattle"):
            watt = [P_(0.0140, by - 0.024, 0.066), P_(0.0175, by - 0.030 - wl, 0.080)]
            S.limb(watt[0], lerp(*watt, 0.55), 0.0088 * hs, 0.0118 * hs * (0.7 + 0.3 * big), "watt", 0.006, sym=True)
            S.ball(lerp(*watt, 0.78), R(0.0105 * (0.7 + 0.3 * big), 0.0185 * (0.6 + 0.4 * big), 0.0165 * (0.6 + 0.4 * big)), "watt", 0.005, sym=True)
        with S.tagged("lobe"):
            S.ball(P_(0.0535, 0.000, -0.012), R(0.0085, 0.0180 * (0.8 + 0.2 * big), 0.0130), "head", 0.007, sym=True)
    hc = H(0.7, 0.05, -0.04)
    S.focus = [(A3(P_(0, 0.024, 0.055)), 0.080 * hs, 2.3) if baby else (A3(P_(0, 0.036, 0.046)), 0.112 * hs, 2.3)] + [(A3((hc[0] * s, hc[1], hc[2])), 0.072 * hq["size"] / 0.118, 1.6) for s in (1, -1)] + [(A3((to[0] * s, 0.02, to[2] + fl * 0.3)), fl * 0.75, 1.5) for s in (1, -1)]
    eyes = dict(at=P_(ex, ey, ez), r=er * hs, turn=turn, tilt=[-0.10, 0.05, 0.16][stage], iris=("#3c2210", "#b8480e", "#b4400c")[stage], iris2=("#8a5528", "#f6ae34", "#f7b53a")[stage], scale=[1.0, 0.80, 0.76][stage], white="#efe2c8" if baby else "#ecd9b0")
    see = P_(ex + 0.012, ey, ez + 0.018)

    def paint(P: Paint, p, n):
        z = (p - A3(hd)) / hs
        x = np.abs(p[:, 0])
        q = np.abs(p) * [1, 0, 0] + p * [0, 1, 1]
        sx = np.sign(p[:, 0])
        full = lambda v: np.full(len(p), float(v))
        rag = (P.noise(26, 8) - 0.5) * 0.05 * m
        A, B = A3(el), A3(wr)
        along = ((q - A) @ (B - A)) / ((B - A) @ (B - A))
        hand = np.clip((P.of("fore", "hand", "fing", "tips", "thumb") - 0.5) * 4, 0, 1) * np.clip((along - [0.62, 0.86, 0.88][stage]) * 14, 0, 1)
        shank = np.clip((lerp(kn, an, [0.62, 0.74, 0.80][stage])[1] - p[:, 1]) / (0.012 * m), 0, 1) * (P.of("shin", "foot", "toes") > 0.5)
        beak = P.on(S, "beak", soft=0.0012, off=0.0004)
        claw = P.on(S, "claw", soft=0.0012, off=0.0006)
        eye = lambda k: P.ball(P_(ex + 0.002, ey, ez + 0.002), R(er * 1.42 * k, er * 1.24 * k, er * 1.45 * k), 0.004, sym=True)
        P.made(1, "hide")
        if baby:
            # down: butter yellow, with a wild chick's brown stripes down its crown and back
            Y, O, C, W = "#ffc83e", "#f0a52c", "#ffe29a", "#9a6230"
            P.colour(1, Y)
            P.colour(P.noise(8, 1) * 0.5, O)
            P.colour(P.mask(-p[:, 2] + 0.03, 0.06) * P.mask(p[:, 1] - nk[1] - 0.02, 0.05) * 0.8, C)
            P.colour(P.ball(P_(0.034, -0.004, 0.030), R(0.034, 0.034, 0.036), 0.012, sym=True) * 0.8, C)
            back = P.mask(p[:, 2] + 0.01, 0.03)
            stripe = np.maximum(P.mask(x - 0.016 + rag * 0.2, 0.007), P.mask(np.abs(x - 0.052) - 0.008 + rag * 0.2, 0.006) * P.mask(p[:, 1] - nk[1], 0.02)) * back
            crown = P.mask(x - 0.013 + rag * 0.15, 0.006) * P.mask(-(z[:, 1] - 0.060), 0.02) * P.mask(z[:, 2] - 0.045, 0.02)
            P.colour(np.maximum(stripe, crown) * 0.75, W)
            line = P.path([P_(ex + 0.022, ey + 0.002, ez - 0.024), P_(0.072, 0.030, -0.020), P_(0.060, 0.020, -0.060)], 0.0075 * hs, 0.004)
            P.colour(line * 0.6, W)
            P.colour(P.ball(P_(0, 0.03, 0.050), R(0.080, 0.075, 0.060), 0.02) * 0.55, "#ffe27a")
            P.hair(1, 0.72)
            P.hair(P.ball(P_(0, 0.02, 0.05), R(0.08, 0.075, 0.07), 0.03), 0.40)
            P.colour(P.of("brow") * 0.75, "#ffe9b0")
            P.hair(P.of("brow"), 0.24)
            P.lie(1, (0, -0.55, -0.35))
            P.lie(P.ball(P_(0, 0.03, 0), R(0.09, 0.08, 0.09), 0.015), np.stack([sx * 0.3, full(-0.30), full(-0.7)], 1))
            P.locks(1, 0.046, "#ffd661", 0.55)
            P.locks(P.ball(P_(0, 0.02, 0.050), R(0.086, 0.082, 0.076), 0.02), 0.0)
            tuft = P.ball(P_(0, 0.100, 0.006), R(0.026, 0.024, 0.034), 0.010)
            P.locks(tuft, 0.058, "#ffeeb0", 0.95)
            P.lie(tuft, (0, 0.6, -0.5))
        else:
            hackle, flame, breast, lace, saddle, sad2, thigh, wing = (
                ("#c8741c", "#f3ac3c", "#f0c98e", "#86491e", "#b0521a", "#e8942e", "#d9a566", "#8e3f18"),
                ("#c4560e", "#f39c1c", "#0d1f1f", "#1f5a50", "#7e1f10", "#d8611a", "#0f2222", "#6e1a10"))[stage - 1]
            # which feathers grow where: small and round on the breast, long and pointed on neck and saddle
            P.colour(1, saddle)
            P.colour(P.noise(9, 1) * 0.45, "#5e2410" if grand else "#8a3c14")
            P.locks(1, 0.070 * m, sad2 if not grand else "#b8441a", 0.05)
            P.slim = full(0.12)
            front = P.mask(-p[:, 2] + 0.012 + x * 0.12, 0.03) * P.mask(p[:, 1] - nk[1] - 0.02, 0.05)
            belly = np.maximum(front, P.mask(p[:, 1] - sp[1] + 0.010 + p[:, 2] * 0.6, 0.04))
            P.colour(belly, breast)
            P.colour(belly * P.noise(12, 2) * (0.35 if grand else 0.15), lace)
            P.locks(belly, 0.062 * m, lace, 0.05)
            P.slim = P.slim * (1 - belly)
            drum = np.maximum(P.limb(hp, kn, 0.115 * m, 0.090 * m, 0.02, sym=True) * P.mask(p[:, 1] - hp[1] - 0.02, 0.03), P.of("shin"))
            P.colour(drum, thigh)
            P.locks(drum, 0.064 * m, lace if grand else "#fbe0b0", 0.05)
            P.lie(1, np.stack([sx * 0.15, full(-0.80), full(-0.45)], 1))
            P.lie(belly, np.stack([sx * 0.25, full(-0.9), full(0.02)], 1))
            rump = P.mask(p[:, 2] - hp[2] + 0.052 * m, 0.03) * P.mask(-(p[:, 1] - hp[1] - 0.03), 0.03) * P.mask(p[:, 1] - ch[1] - 0.02, 0.05)
            P.lie(rump, np.stack([sx * np.minimum(1, x * 14) * 0.75, full(-0.45), full(-0.75)], 1))
            P.locks(rump, 0.125 * m, "#f2a02c" if not grand else "#ff9a2c", 0.08)
            P.colour(rump, "#a84a14" if not grand else "#8e2a0c")
            P.slim = P.slim * (1 - rump) + rump * 0.92
            # wing: dark shoulder, a bright bar above the long flight feathers
            arm = np.clip((P.of("arm", "fore", "hand") - 0.45) * 5, 0, 1)
            P.colour(arm, wing)
            P.locks(arm, 0.060 * m, "#c0541c" if not grand else "#b03818", 0.04)
            P.lie(arm, np.stack([sx * 0.25, full(-0.85), full(-0.40)], 1))
            bar = arm * np.clip(1 - np.abs(along - 0.18 + rag * 2) * 3.2, 0, 1)
            P.colour(bar, "#d98a3a" if not grand else "#123f42")
            P.locks(bar > 0.4, 0.052 * m, "#f6d08a" if not grand else "#3fa58c")
            P.slim = P.slim * (1 - arm)
            # the cape: hackles from the back of the head out over the shoulders
            capeline = P.limb((0, nk[1] - 0.030, nk[2] - 0.006), P_(0, 0.0, -0.01), 0.158 * m, 0.090 * hs, 0.022) * P.mask(-(p[:, 1] - nk[1] + 0.070 * m + rag), 0.02)
            cape = capeline * (1 - np.clip((P.of("arm", "fore") - 0.75) * 6, 0, 1))
            cape = np.maximum(cape, P.ball(add(sh, (-0.012 * m, 0.036 * m, -0.004)), (0.062 * m, 0.040 * m, 0.064 * m), 0.012, sym=True))  # and right over their tops
            crook = P.limb((0.030 * m, nk[1] + 0.004, nk[2] - 0.010), add(sh, (0.0, 0.030 * m, -0.010)), 0.066 * m, 0.058 * m, 0.014, sym=True)
            cape = np.maximum(cape, crook)  # with nothing bare in the crook of the neck
            P.colour(cape, hackle)
            P.colour(cape * P.noise(13, 5) * 0.5, "#8a3a0c" if grand else "#94501a")
            P.locks(cape, 0.150 if grand else 0.118, flame, 0.08)
            P.fine = P.fine * (1 - cape * 0.32)
            P.slim = P.slim * (1 - cape) + cape
            P.lie(cape, np.stack([sx * np.minimum(1, x * 10) * np.where(p[:, 2] > nk[2], 0.28, 0.55), full(-0.8), np.where(p[:, 2] > nk[2], 0.35, -0.45)], 1))
            head = P.ball(P_(0, 0.034, -0.004), R(0.075, 0.066, 0.078), 0.012)
            P.locks(head, 0.034 * hs, flame, 0.03)
            P.slim = P.slim * (1 - head) + head * 0.75
            P.lie(head, np.stack([sx * 0.45, full(-0.45), full(-0.85)], 1))
            face = P.ball(P_(0, 0.052, 0.040), R(0.060, 0.050, 0.044), 0.010)  # over the brow they are tiny, and lie up and back
            P.locks(np.maximum(face, P.of("brow") > 0.3) > 0.4, 0)
            chin = P.ball(P_(0, -0.030, 0.030), R(0.040, 0.030, 0.040), 0.010)
            P.locks(chin, 0.022 * hs)
            P.locks(P.ball(P_(0, -0.034, 0.038), R(0.046, 0.036, 0.046), 0.008) > 0.4, 0)
            P.lie(face, np.stack([sx * 0.35, full(0.55), full(-0.75)], 1))
            back = P.ball(P_(0, 0.010, -0.060), R(0.075, 0.060, 0.045), 0.015)
            P.locks(back, 0.070 * hs, flame)
            hem = np.clip(1 - np.abs(P.mask(p[:, 1] - lerp(kn, an, 0.58)[1], 0.016) - 0.6) * 2.5, 0, 1) * P.of("shin")
            P.locks(hem, 0.070 * m, lace if grand else "#fbe0b0", 0.06)
            P.lie(P.of("shin"), (0, -0.95, -0.12))
            P.hair(1, 0)
            P.hair(np.maximum(face, P.of("brow")), 0.22)
            # the red of the face, comb and wattles
            RED, DEEP = ("#d8372a", "#a01c1c") if not grand else ("#cc2620", "#8a1218")
            mask = np.maximum.reduce([P.ball(P_(ex + 0.002, ey - 0.006, ez), R(0.030, 0.036, 0.040), 0.004, sym=True), P.ball(P_(0.026, -0.004, 0.040), R(0.024, 0.034, 0.028), 0.004, sym=True), P.ball(P_(0, -0.030, 0.040), R(0.042, 0.044, 0.042), 0.006),
                                       P.ball(P_(0, 0.056, 0.046), R(0.050, 0.030, 0.036), 0.006), np.clip(P.of("brow") * 2.5 - 0.6, 0, 1) * P.mask(-(z[:, 2] - 0.004), 0.008)])
            red = np.maximum.reduce([mask, P.on(S, "comb", "wattle", soft=0.0016, off=0.0008)])
            P.colour(red, RED)
            P.colour(red * P.noise(30, 7) * 0.5, DEEP)
            lobe = P.on(S, "lobe", soft=0.0014, off=0.0006)
            P.colour(lobe, "#f3e3d2" if not grand else "#f0d9c8")
            red = np.maximum(red, lobe)
            P.locks(red > 0.25, 0)
            P.hair(red, 0)
            P.made(red > 0.5, "skin")
            P.sheen(red, 0.5)
            P.lie(red, np.zeros(3))
        # bare parts: eye rims, scaly hands and feet, beak, claws, mouth
        rim = eye(0.93 if not baby else 0.90)
        P.colour(rim * 0.85, "#6e1a14" if not baby else "#b0742c")
        P.hair(eye(1.0), 0)
        P.locks(eye(1.05), 0)
        P.made(rim > 0.6, "skin")
        SH, SD, SP = (("#ffb552", "#f09a3c", "#ffd08a"), ("#e8b23c", "#a86a1e", "#f3d27c"), ("#dba032", "#7e4c18", "#edc66a"))[stage]
        bare = np.maximum(hand, shank)
        P.colour(bare, SH)
        P.colour(bare * P.noise(20, 3) * 0.6, SD)
        P.hair(bare, 0)
        P.locks(bare > 0.3, 0)
        P.made(bare > 0.5, "scale")
        P.lie(bare, np.zeros(3))
        # plates across the front of the shank and the top of every toe and finger; pebbles elsewhere
        ax = unit(A3(to) - A3(an))
        P.lie((shank > 0.5) & (n[:, 2] > 0.1) & (p[:, 1] > to[1] + sk * 1.2), np.array(ax) * 0.95)
        near = full(9)
        for d, a, b in toes:
            dd = np.abs(p - 0)
            dist = d_limb(q, A3(a), A3(b), sk, sk * 0.8)
            hit = (dist < near) & (P.of("toes", "foot") > 0.5) & (p[:, 1] < to[1] + sk * 1.2)
            near = np.where(hit, dist, near)
            P.lie(hit & (n[:, 1] > 0.15), d * 0.95)
        near = full(9)
        for pts, r, ln in fans:
            w3 = [A3(H(*t)) for t in pts]
            for a, b in zip(w3, w3[1:]):
                dist = d_limb(q, a, b, r * H.k, r * H.k)
                hit = (dist < near) & (P.of("fing", "tips", "thumb") > 0.5)
                near = np.where(hit, dist, near)
                nq = n * np.stack([sx, np.ones(len(p)), np.ones(len(p))], 1)
                P.lie(hit & (nq @ H.w > 0.1), unit(b - a) * 0.95)
        under = np.clip(-n[:, 1] * 1.5, 0, 1) * (P.of("toes", "foot") > 0.5) * shank
        nq = n * np.stack([sx, np.ones(len(p)), np.ones(len(p))], 1)
        P.colour(np.maximum(under, np.clip(-(nq @ H.w) * 1.4 - 0.2, 0, 1) * hand) * 0.8, SP)
        if not baby:  # a mirror to paint on: the plates count the same way on both sides
            pass
        P.comb = P.comb * np.where((bare > 0.5)[:, None], np.stack([sx, np.ones(len(p)), np.ones(len(p))], 1), 1)
        P.colour(claw, "#4a3a30" if not baby else "#c98a4a")
        P.colour(claw * P.noise(40, 6) * 0.5, "#241a16" if not baby else "#a86a34")
        P.made(claw > 0.5, "horn")
        P.lie(claw, np.zeros(3))
        P.hair(claw, 0)
        P.locks(claw, 0)
        BK, BD, BT = (("#f5973a", "#e07a22", "#fbbd72"), ("#e4a545", "#a5651f", "#f4d28a"), ("#d9b468", "#7c5222", "#f3dca0"))[stage]
        P.colour(beak, BK)
        t = np.clip((z[:, 2] - zr) / bl, 0, 1.1)
        P.colour(beak * np.clip(t * 1.6 - 0.7, 0, 1) * 0.75, BD)
        P.colour(beak * P.mask(np.abs(z[:, 1] - ly(z[:, 2])) - 0.004, 0.003) * 0.6, BT)
        P.colour(beak * P.noise(26, 9) * 0.25, BD)
        P.colour(P.path(nost, 0.0036 * hs, 0.0012), "#3a1c10")
        P.hair(np.maximum(beak, P.ball(P_(0, 0, zr), R(0.036, 0.030, 0.026), 0.008)), 0 if not baby else 0.10)
        P.hair(np.maximum(beak, P.ball(P_(0, by - 0.006, zr + 0.004), R(0.030, 0.026, 0.034), 0.004) * baby), 0)
        P.locks(np.maximum(beak, P.ball(P_(0, 0, zr), R(0.036, 0.030, 0.026), 0.008)) > 0.2, 0)
        P.made(beak > 0.5, "horn")
        P.lie(beak, np.zeros(3))
        with P.lay():
            inner, tong = P.on(S, "mouth", soft=0.0024, off=0.0008), P.on(S, "tongue", soft=0.002, off=0.001)
        P.colour(inner, "#8a3a34")
        P.colour(tong, "#d0706a")
        wet = np.maximum(inner, tong)
        P.hair(wet, 0)
        P.locks(wet, 0)
        P.made(wet > 0.5, "wet")

    def quills(S, W):
        """The long feathers: flight feathers along each wing, sickles in the tail."""
        return [] if baby else long_feathers(S, J, H, tail, m, grand)
    v = H.v * (1 if H.v[2] > 0 else -1)
    tress = dict(gap=0.20, wide=0.17, least=0.006, wild=0.22, weight=0.7, curl=0.35) if baby else dict(gap=0.34, wide=0.66, least=0.008, most=0.05, wild=0.05, weight=[1, 1.0, 1.2][stage], feather=True)
    tress["off"] = [(see, er * 1.1 * hs), ((-see[0], see[1], see[2]), er * 1.1 * hs)]
    return S, paint, dict(eyes=eyes, lid=("#eec05a", "#c43a30", "#b02a24")[stage], coat=0.042, strand=1.15, gape=0.42 if baby else 0.30, head=round(hs, 3), grip=[round(float(a), 3) for a in v], skin=46000, shell=9000 if baby else 4000, grain=[0.3, 0.8, 1.0][stage], warm=[1.0, 0.25, 0.2][stage],
                          tress=tress, spread=1.2 if baby else 0.9, ease=0.03, **({} if baby else dict(plume=1))), quills


def c3(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def long_feathers(S, J, H, tail, m, grand):
    out, names = [], list(S.joints)
    E, W_ = A3(J["elbow"]), A3(J["wrist"])
    g = 1.0 if not grand else 1.22

    def quill(s, base, d, nn, L, wide, col, tip, bone, point=0.0, bow=0.0, back=0.0, rows=9, turn=None, vane=None):
        """One long feather, bowed along its length: `bow` towards its face, `back` sideways."""
        M = np.array([s, 1, 1.0])
        us = np.linspace(0, 1, rows)
        d, nn = unit(d), unit(nn)
        nn = unit(nn - d * (nn @ d))
        side = np.cross(d, nn)
        q, P, N, C, A_, B = np.array(base, float), [], [], [], [], []
        for j, u in enumerate(us):
            dd = unit(d - nn * bow * u + side * back * u) if turn is None else unit(d + np.array(turn[0]) * u + np.array(turn[1]) * u * u)
            if j:
                q = q + dd * L / (rows - 1)
            sd = unit(np.cross(dd, nn))
            nj = np.cross(sd, dd)
            w = wide * (0.55 + 0.45 * min(1, u * 4))
            for v in (-1, 0, 1):
                P.append((q + sd * v * w * 0.5 - nj * abs(v) * w * 0.15) * M)
                N.append(unit(nj + sd * v * 0.4) * M)
                k = np.clip(u * 0.9 + abs(v) * 0.25 - 0.1, 0, 1)
                own = c3(col) * (1 - k) + c3(tip) * k
                if vane is not None and v == vane[0]:
                    own = own * 0.1 + c3(vane[1]) * 0.9 * (1 - 0.45 * u)
                C.append(own)
                A_.append(0.6 + 0.4 * min(1, u * 2))
                B.append([u, v * 0.98, point])
        f = []
        for j in range(rows - 1):
            for v in range(2):
                a, b, c, e = j * 3 + v, j * 3 + v + 1, j * 3 + v + 3, j * 3 + v + 4
                f += [(a, b, c), (b, e, c)] if s > 0 else [(a, c, b), (b, c, e)]
        n = rows * 3
        if isinstance(bone, list):  # along the tail, eased from each bone to the next
            at = np.repeat(bone, 3)
            ids, up = np.floor(at).astype(int), at - np.floor(at)
            nxt = np.minimum(ids + 1, 4)
            ids, nxt = [np.array([names.index(f"tail{k}") for k in i]) for i in (ids, nxt)]
        else:
            ids = np.full(n, names.index(bone + ("L" if s > 0 else "R")))
            nxt, up = ids * 0, np.zeros(n)
        out.append(dict(p=np.array(P), n=np.array(N), f=np.array(f), rgb=np.array(C), ao=np.array(A_), fur=np.zeros(n), comb=np.array(B), kind=np.full(n, 7),
                        bi=np.stack([ids, nxt, ids * 0, ids * 0], 1), bw=np.stack([1 - up, up, up * 0, up * 0], 1)))

    vary = lambda i, k: math.sin(i * 12.9898 + k * 78.233) * 43758.5453 % 1 * 2 - 1  # no two alike

    def tinge(h, i):
        return "#" + "".join(f"{int(np.clip(c * 255 * (1 + 0.16 * vary(i, 9)), 0, 255)):02x}" for c in c3(h))

    flight, ftip = ("#5a2a14", "#24110b") if not grand else ("#173a3a", "#0a1a22")
    edge = "#c8762c" if not grand else "#b8541c"
    inner, itip = ("#a85a22", "#4a2010") if not grand else ("#a8481a", "#3a140c")
    cov, ctip = ("#c87a34", "#f2cd90") if not grand else ("#164a48", "#0a2028")
    for s in (1, -1):
        for i in range(11):  # secondaries: a long fan hung from the forearm, folded back along the flank
            t = i / 10
            base = E + (W_ - E) * (0.02 + 0.96 * t) + np.array([0.010 + 0.0014 * i, -0.004, -0.022 * m])
            quill(s, base, [-0.10 + 0.22 * t, -1.0, -1.0 + 0.55 * t], [1.0, 0.12, -0.55 + 0.8 * t], (0.180 + 0.060 * math.sin(math.pi * (0.15 + t * 0.8)) + 0.010 * vary(i, 1)) * g, 0.050 * m, tinge(inner if i < 7 else flight, i), itip if i < 7 else ftip, "fore", 0.0, 0.22 + 0.10 * vary(i, 2), 0.28, vane=(1, edge))
        for i in range(8):  # primaries: stiff, from the back edge of the hand
            t = i / 7
            base = A3(H(0.02 + 0.46 * t, -0.30, 0.10 - 0.002 * i))
            d = H.u * (0.55 + 0.60 * t) - H.v * (1.05 - 0.62 * t) + H.w * (0.16 - 0.10 * t)
            # (the fan is cupped: each faces a little further round than the last, so it is never just a row of edges)
            quill(s, base, d, H.w * 1.0 + np.array([0.25, 0, 0]) + H.u * (0.55 - 1.1 * t), (0.165 + 0.070 * math.sin(math.pi * (0.10 + 0.72 * t)) + 0.008 * vary(i, 3)) * g, 0.046 * m, tinge(flight, i + 5), ftip, "hand", 0.10, 0.32 + 0.12 * vary(i, 4), 0.24, vane=(1, edge))
        for row, (n, L, off) in enumerate(((11, 0.100, 0.020), (10, 0.070, 0.028))):  # coverts over the roots
            for i in range(n):
                t = i / (n - 1)
                on_hand = t > 0.76
                base = (E + (W_ - E) * (t * 1.30) + np.array([off, 0.006, -0.014 * m])) if not on_hand else A3(H((t - 0.76) * 1.5, -0.20, 0.13 + row * 0.05))
                d = [0.06, -1.0, -0.85 + 0.6 * t] if not on_hand else H.u - H.v * 0.7
                quill(s, base, d, [1.0, 0.14, -0.12] if not on_hand else H.w + np.array([0.25, 0, 0]), L * g * (1.05 - 0.2 * t), 0.042 * m, cov if row == 0 else ("#93461a" if not grand else "#1f6a5e"), ctip, "fore" if not on_hand else "hand", 0.0, 0.25, rows=6)
    # the tail: stiff feathers in a fan, and for a grown cock long sickles curling over them
    root = np.array(tail[0]) + [0, 0.016, -0.004]
    tb = lambda rows, k=4.4: [min(4.0, max(0.0, u * k - 0.5)) for u in np.linspace(0, 1, rows)]
    # (they stand like a tent, a wall of feathers to each side, so the tail is broad from the flank and from behind)
    n = 16
    for i in range(n):
        t = i / (n - 1) * 2 - 1
        up, s_ = 1 - abs(t), 1 if t > 0 else -1
        L = (0.25 + 0.13 * up) if not grand else (0.34 + 0.16 * up)
        d = np.array([t * 0.42, 0.35 + 0.95 * up, -0.95])
        quill(1, root + [t * 0.040, -0.012 * abs(t), 0], d, [s_ * 1.0, 0.25, 0.55 * up], L, 0.064 * m, "#6a3014" if not grand else "#10302e", "#1c0f0c" if not grand else "#061014", tb(9), 0.0, turn=([0, 0.25, -0.10], [t * 0.2, 0, 0]))
    sick = [(t, k) for k in range(3) for t in np.linspace(-1, 1, (6, 8, 8)[k])] if grand else [(t, 0) for t in np.linspace(-1, 1, 6)]
    for t, k in sick:
        s_, up = 1 if t > 0 else -1, 1 - abs(t)
        if grand:  # they climb, sweep back and pour down almost to the ground
            L = (0.88, 0.68, 0.46)[k] * (0.80 + 0.28 * up)
            d = np.array([t * (0.16 + 0.10 * k), 1.0 - 0.18 * k, -0.42 - 0.22 * k])
            quill(1, root + [t * 0.030, 0.012 - 0.010 * k, 0.010 - 0.006 * k], d, [s_ * 1.0, 0.2, 0.35], L, (0.080, 0.068, 0.052)[k], ("#1a6258", "#1f7060", "#257458")[k], ("#0e3040", "#123a48", "#154046")[k], tb(18, 5.0), 0.30,
                  rows=18, turn=([t * 0.35, 0.35 - 0.2 * k, -1.7], [t * 0.35, -3.6 + 0.5 * k, -0.2]))
        else:
            quill(1, root + [t * 0.024, 0.010, 0.006], [t * 0.2, 1.0, -0.55], [s_ * 1.0, 0.2, 0.35], 0.40 * (0.8 + 0.25 * up), 0.052, "#24463a", "#0e1a1c", tb(14, 5.0), 0.25, rows=14, turn=([t * 0.3, 0.2, -1.1], [t * 0.2, -1.3, -0.2]))
    return out


def join(*ms):
    at, out = 0, {k: [] for k in ms[0]}
    for m in ms:
        for k in out:
            out[k].append(m[k] + at if k == "f" else m[k])
        at += len(m["p"])
    return {k: np.concatenate(v) for k, v in out.items()}
