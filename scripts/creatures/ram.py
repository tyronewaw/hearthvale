"""The sheep: a round fellow in a short-sleeved fleece and woolly breeches, brown-armed and brown-faced, with a white
blaze, a mop between his horns and cloven hooves. Modelled on the drawings in design/sheets/ (sheep0, sheep1), and
measured off them with a ruler."""
from __future__ import annotations

import math

import numpy as np

from ape import Hand, ball_in, hand, unit
from body import A3, Body, add, face, lerp
from muzzle import Muzzle
from sculpt import NEAR, Paint, Sculpt, d_ball, d_limb


def hoof_foot(S, to, w, ln, h):
    """A great cloven hoof: two toes of horn, side by side, under a round fetlock."""
    floor = lambda p: 0.0015 - p[..., 1]
    for s in (-1, 1):
        c = (to[0] + s * w * 0.50, h * 0.50, to[2] + ln * 0.20)
        with S.tagged("hoof"):
            S.ball(c, (w * 0.54, h * 0.78, ln * 0.54), "toes", 0.0022, sym=True, turn=(0.26, s * 0.08, 0), cut=floor, soft=0.005)
            S.ball(add(c, (s * -0.05 * w, -h * 0.20, ln * 0.10)), (w * 0.50, h * 0.50, ln * 0.52), "toes", 0.010, sym=True, turn=(0.06, s * 0.08, 0), cut=floor, soft=0.004)
        S.ball(add(c, (0, h * 0.62, -ln * 0.18)), (w * 0.50, h * 0.36, ln * 0.36), "foot", 0.012, sym=True, turn=(0.30, 0, 0))  # the soft band above the horn


# a lamb all head and belly, a proud young ram, and an old one as broad as a barn
AGE = [
    dict(hs=1.50,
         J=dict(hip=(0.076, 0.168, -0.008), knee=(0.090, 0.112, 0.008), ankle=(0.092, 0.060, -0.012), toe=(0.094, 0.030, 0.012),
                spine=(0, 0.268, 0.0), chest=(0, 0.368, -0.002), neck=(0, 0.452, -0.004), head=(0, 0.5275, 0.0),
                shoulder=(0.098, 0.420, -0.004), elbow=(0.154, 0.376, -0.010), wrist=(0.200, 0.330, 0.016)),
         hand=dict(size=0.074, r=0.126, long=0.62, curl=0.26, spread=0.13), foot=(0.0480, 0.116, 0.038),
         mz=dict(mz=(0.0480, 0.0345, 0.0450, -0.0010, 0.0640), lip=-0.0085, up=6.5, end=0.036, turn=0.90, inner=0.70, mild=0.42),
         eye=(0.0420, 0.0540, 0.0560, 0.0205), nose=(0.0215, 0.1050, 0.86), hem=0.112, cuff=0.45),
    dict(hs=1.28,
         J=dict(hip=(0.088, 0.262, -0.010), knee=(0.090, 0.166, 0.010), ankle=(0.088, 0.080, -0.016), toe=(0.091, 0.038, 0.016),
                spine=(0, 0.395, 0.0), chest=(0, 0.535, -0.008), neck=(0, 0.680, -0.012), head=(0, 0.786, -0.006),
                shoulder=(0.152, 0.618, -0.012), elbow=(0.236, 0.446, -0.024), wrist=(0.270, 0.330, 0.008)),
         hand=dict(size=0.108, r=0.122, long=0.78, curl=0.26, spread=0.11), foot=(0.0560, 0.140, 0.050),
         mz=dict(mz=(0.0500, 0.0420, 0.0560, -0.0040, 0.0980), lip=-0.0170, up=5.5, end=0.038, turn=0.92, inner=0.86, mild=0.50),
         eye=(0.0365, 0.0590, 0.0730, 0.0192), nose=(0.0200, 0.1500, 0.96), hem=0.162, cuff=0.44),
    dict(hs=1.26,
         J=dict(hip=(0.120, 0.284, -0.022), knee=(0.124, 0.184, 0.008), ankle=(0.118, 0.090, -0.022), toe=(0.123, 0.041, 0.014),
                spine=(0, 0.420, -0.008), chest=(0, 0.572, -0.006), neck=(0, 0.708, 0.020), head=(0, 0.800, 0.054),
                shoulder=(0.216, 0.660, -0.006), elbow=(0.318, 0.478, -0.018), wrist=(0.352, 0.350, 0.022)),
         hand=dict(size=0.134, r=0.128, long=0.76, curl=0.34, spread=0.10), foot=(0.0700, 0.166, 0.058),
         mz=dict(mz=(0.0530, 0.0440, 0.0580, -0.0040, 0.0980), lip=-0.0180, up=4.0, end=0.040, turn=0.92, inner=0.90, mild=0.56),
         eye=(0.0365, 0.0570, 0.0740, 0.0172), nose=(0.0200, 0.1520, 1.12), hem=0.176, cuff=0.42),
]


def sheep(stage):
    S = Sculpt()
    baby, old = stage == 0, stage == 2
    Q = AGE[stage]
    pick = lambda a, b, c=None: a if baby else c if old and c is not None else b
    hs, J, hq = Q["hs"], Q["J"], Q["hand"]
    down = unit(np.array(J["wrist"]) - np.array(J["elbow"]) + np.array(pick([0.0, -0.04, 0.0], [-0.02, -0.08, 0.0])))
    H = Hand(J["wrist"], down, pick(0.45, 0.72), hq["size"])
    hp, sp, ch, nk, hd = J["hip"], J["spine"], J["chest"], J["neck"], J["head"]
    sh, el, wr, kn, an, to = J["shoulder"], J["elbow"], J["wrist"], J["knee"], J["ankle"], J["toe"]
    m = pick(0.80, 1.0, 1.22)
    ty, tz, tr = pick(0.230, 0.345, 0.372), pick(-0.150, -0.176, -0.214), pick(0.030, 0.036, 0.040)
    tail = [(0, ty, tz + 0.03), (0, ty, tz + 0.012), (0, ty, tz - tr * 0.3), (0, ty, tz - tr * 0.6), (0, ty, tz - tr)]
    M = Muzzle(hd, hs, **Q["mz"])
    Body(S, pelvis=(0, hp[1] + 0.02, hp[2]), tail=tail, jaw=(0, 0.004 * hs, 0.016 * hs), hand=H(0.64, 0, 0.02), **J)
    S.joint("tips", H(0.64 + hq["long"] * 0.46, 0, -0.05), "fing", sym=True)
    S.joint("thumb", H(0.12, 0.28, -0.05), "hand", sym=True)
    P_ = M.at
    R = lambda *r: tuple(x * hs for x in r)
    ex, ey, ez, er = Q["eye"]
    S.joint("brow", P_(ex, ey + er * 1.5, ez - 0.004), "head", sym=True)

    if old:  # his beard hangs from the head, not the jaw, or it would be laid open into his chest
        S.joint("beard", P_(0, -0.030, 0.060), "head")
        S.joint("beard1", (0, 0.680, hd[2] + 0.108), "beard")

    # ---- the trunk: a pear with a big soft belly ----
    if baby:
        S.ball((0, 0.218, -0.004), (0.112, 0.056, 0.102), "hips", 0.05)
        S.ball((0, 0.284, 0.004), (0.140, 0.104, 0.130), "spine", 0.06)
        S.ball((0, 0.368, 0.000), (0.114, 0.100, 0.104), "chest", 0.08)
        S.limb((0, 0.40, -0.004), (0, hd[1] - 0.02, -0.006), 0.092, 0.092, "neck", 0.04)
        S.limb((0.03, nk[1] - 0.022, -0.006), (sh[0] * 0.96, sh[1], sh[2]), 0.052, 0.046, "clav", 0.04, sym=True)
    else:
        w = pick(1, 1, 1.30)
        S.ball((0, hp[1] + 0.050, hp[2]), (0.146 * w, 0.070, 0.122 * w), "hips", 0.05)
        S.ball((0, sp[1] - 0.012, sp[2] + 0.006), (0.176 * w, 0.156, 0.152 * w), "spine", 0.07)
        S.ball((0, ch[1] - 0.006, ch[2]), (0.142 * w, 0.140, 0.124 * w), "chest", 0.08)
        S.limb((0, ch[1] + 0.06, ch[2] - 0.004), P_(0, 0.004, -0.014), 0.112 * w, 0.086 * hs, "neck", 0.05)
        S.limb((0.04, nk[1] - 0.010, nk[2] - 0.004), (sh[0] * 0.94, sh[1] + 0.020, sh[2]), 0.076 * w, 0.064 * w, "clav", 0.05, sym=True)
        if old:
            S.ball((0, sp[1] - 0.030, sp[2] + 0.050), (0.204, 0.142, 0.158), "spine", 0.06)
    S.ball((pick(0.044, 0.058), hp[1] + pick(0.020, 0.012), hp[2] - pick(0.050, 0.060)), (0.064 * m, 0.066 * m, 0.062 * m), "thigh", 0.045, sym=True)
    # ---- arms: bare from the short sleeve down, soft and heavy ----
    ua, fa = pick(0.036, 0.047, 0.061), pick(0.034, 0.046, 0.060)
    S.ball(add(sh, (pick(0.002, 0.006), pick(-0.004, -0.010), 0)), (ua * 1.36, ua * 1.50, ua * 1.36), "arm", 0.035, sym=True, turn=(0, 0, 0.4))
    S.limb(sh, el, ua * 1.04, ua * 0.94, "arm", 0.03, sym=True)
    S.limb(el, wr, fa * 0.98, fa * 0.80, "fore", 0.025, sym=True)
    S.ball(lerp(el, wr, 0.30), (fa * 1.06, fa * 1.40, fa * 1.06), "fore", 0.025, sym=True, turn=(-0.1, 0, pick(0.6, 0.25)))
    fans = hand(S, H, r=hq["r"], long=hq["long"], curl=hq["curl"], spread=hq["spread"], knob=pick(0.1, 0.16))
    with S.tagged("hoof"):  # each finger is shod in horn
        for pts, rr, _ in fans:
            e, d = pts[3], unit(pts[3] - pts[2])
            ball_in(S, H, e + d * rr * 0.10, (rr * 0.98, rr * 1.10, rr * 0.96), "tips", 0.0024, bend=0.6)
        ball_in(S, H, (0.83, 0.60, -0.345), (hq["r"] * 1.10, hq["r"] * 1.16, hq["r"] * 1.06), "thumb", 0.0024, bend=0.5)
    # ---- legs: woolly breeches, brown shins, a tuft over each hoof ----
    ta, sa = pick(0.050, 0.060, 0.082), pick(0.029, 0.036, 0.049)
    S.limb(add(hp, (0.004, 0, 0)), kn, ta * 1.06, ta * 0.84, "thigh", 0.035, sym=True)
    S.limb(add(kn, (0, -0.010, 0)), an, sa * 1.10, sa * 0.92, "shin", 0.022, sym=True)
    fw, fl, fh = Q["foot"]
    S.ball(add(an, (0, -0.004, 0.002)), (sa * 1.10, sa * 0.90, sa * 1.14), "foot", 0.016, sym=True)
    S.limb(an, add(to, (0, 0.012, 0)), sa * 0.98, fw * 0.74, "foot", 0.016, sym=True)
    hoof_foot(S, to, fw, fl, fh)
    S.ball((0, ty, tz - tr * 0.36), tr, "tail1", 0.006)

    # ---- the head ----
    mx, my, mzr, mc, mz0 = M.mx, M.my, M.mzr, M.mc, M.mz0
    cor, iq = M.cor, M.iq
    face(S, P_(*pick((0.052, 0.012, 0.046), (0.050, 0.022, 0.062))), P_(*cor))
    if baby:
        S.ball(P_(0, 0.066, -0.010), R(0.0820, 0.0760, 0.0820), "head", 0.03)
        S.ball(P_(0, 0.020, 0.004), R(0.0800, 0.0480, 0.0640), "head", 0.035)
        S.ball(P_(0, 0.050, 0.030), R(0.0680, 0.0480, 0.0440), "head", 0.03)
        S.ball(P_(0.044, 0.010, 0.036), R(0.0340, 0.0300, 0.0320), "cheek", 0.03, sym=True)
        S.limb(P_(0, 0.068, 0.052), P_(0, 0.030, 0.088), 0.018 * hs, 0.017 * hs, "head", 0.028)
        S.path([P_(0.018, 0.0820, 0.0600), P_(0.040, 0.0860, 0.0540), P_(0.060, 0.0740, 0.0360)], R(0.0050, 0.0060, 0.0045), "brow", 0.022, sym=True)
    else:
        S.ball(P_(0, 0.064, -0.014), R(0.0760, 0.0740, 0.0820), "head", 0.03)
        S.ball(P_(0, 0.020, 0.006), R(0.0780, 0.0540, 0.0700), "head", 0.035)
        S.ball(P_(0, 0.052, 0.044), R(0.0600, 0.0500, 0.0450), "head", 0.03)
        S.ball(P_(0.044, 0.014, 0.048), R(0.0300, 0.0300, 0.0360), "cheek", 0.028, sym=True)
        S.limb(P_(0, 0.074, 0.070), P_(0, 0.032, 0.128), 0.0190 * hs, 0.0190 * hs, "head", 0.028)  # the long straight nose
        b = pick(0, 0.0078, 0.0110)
        S.path([P_(0.014, 0.0830, 0.0820), P_(0.036, 0.0870, 0.0760), P_(0.057, 0.0750, 0.0540)], R(b, b * 1.2, b * 0.8), "brow", 0.020, sym=True)
    M.shape(S, jaw=pick(0.50, 0.52), k=0.034, chin=0.5)
    S.ball(P_(0, pick(-0.012, -0.018), pick(0.030, 0.044)), R(pick(0.056, 0.058), 0.030, pick(0.042, 0.058)), "jaw", 0.028, cut=M.below)
    S.ball(P_(cor[0] * 0.96, cor[1] - 0.003, cor[2] - 0.026), R(0.0170, 0.0220, 0.0270), "grin", 0.024, sym=True)
    S.ball(P_(cor[0] * 0.84, cor[1] - 0.020 * iq, cor[2] - 0.028 * iq), R(0.018 * iq, 0.018 * iq, 0.032 * iq), "jaw", 0.022, sym=True)
    M.inside(S)
    S.ball(P_(ex + 0.001, ey, ez + 0.012), R(er * 1.05, er * 0.98, er * 0.90), "head", 0.008, "-", sym=True)
    S.ball(P_(ex + 0.002, ey - er * 1.16, ez - 0.001), R(er * 1.04, er * 0.34, er * 0.62), "head", 0.008, sym=True, turn=(0.25, 0.42, 0))
    # the nose: a small pink heart
    ny, nz_, nn = Q["nose"]
    S.ball(P_(0.0085 * nn, ny + 0.0030 * nn, nz_), R(0.0108 * nn, 0.0072 * nn, 0.0085 * nn), "head", 0.006, sym=True, turn=(0, 0.35, 0.25))
    S.ball(P_(0, ny - 0.0050 * nn, nz_ + 0.0020 * nn), R(0.0075 * nn, 0.0070 * nn, 0.0070 * nn), "head", 0.006)
    nost = [P_(0.0085 * nn, ny - 0.0020 * nn, nz_ + 0.0084 * nn), P_(0.0140 * nn, ny + 0.0016 * nn, nz_ + 0.0062 * nn), P_(0.0178 * nn, ny + 0.0044 * nn, nz_ + 0.0020 * nn)]
    S.path(nost, R(0.0018 * nn, 0.0026 * nn, 0.0014 * nn), "head", 0.002, "-", sym=True)
    S.limb(P_(0, ny - 0.013 * nn, M.zf - 0.004), P_(0, M.lip + 0.006 * iq, M.zf + 0.002), 0.0016 * hs, 0.0022 * hs, "head", 0.005, "-")
    M.lips(S, inn=pick(0.0030, 0.0020), shut=pick(0.0058, 0.0064), zip_=pick(0.012, 0.018))
    # ears: a leaf, folded like a trumpet; a lamb's are far too big for it and hang
    if baby:
        e0, e1, e2, le, we = P_(0.076, 0.066, -0.010), P_(0.122, 0.040, -0.004), P_(0.160, 0.008, 0.004), 0.056, 0.0300
    elif old:
        e0, e1, e2, le, we = P_(0.072, 0.050, 0.002), P_(0.106, 0.046, 0.016), P_(0.150, 0.040, 0.030), 0.040, 0.0200
    else:
        e0, e1, e2, le, we = P_(0.072, 0.054, -0.006), P_(0.112, 0.044, 0.004), P_(0.166, 0.030, 0.014), 0.047, 0.0215
    ec, tilt = lerp(e0, e2, pick(0.60, 0.56)), math.atan2(e2[1] - e0[1], e2[0] - e0[0])
    S.limb(e0, lerp(e0, ec, 0.7), 0.0150 * hs, 0.0160 * hs, "ear", 0.012, sym=True)
    S.ball(ec, R(le, we, 0.0115), "ear", 0.012, sym=True, turn=(0.25, 0.10, tilt))
    if not baby:
        S.limb(lerp(ec, e2, 0.55), e2, 0.0115 * hs, 0.0035 * hs, "ear", 0.010, sym=True)
    S.ball(add(ec, R(0.004, -0.002, 0.0110)), R(le * 0.80, we * 0.66, 0.0090), "ear", 0.006, "-", sym=True, turn=(0.25, 0.10, tilt))
    # horns: two round buds, or a heavy curl beside each cheek
    with S.tagged("horn"):
        horn = []
        if baby:
            S.ball(P_(0.0800, 0.1060, 0.004), R(0.0250, 0.0265, 0.0265), "head", 0.004, sym=True)
            bud = (P_(0.0800, 0.1060, 0.004), 0.0265 * hs)
        else:
            n = 64 if not old else 96
            for i in range(n + 1):
                t = i / n
                if old:  # up from the crown, out, down past the ear and in again: the whole coil faces half forwards
                    a, rr = math.radians(150 - 350 * t), 0.0960 - 0.0400 * t
                    u = rr * math.cos(a)
                    horn.append((P_(0.1200 + u * 0.80, 0.0520 + rr * math.sin(a), -0.030 - u * 0.52 + 0.050 * t ** 1.5), (0.0385 * (1 - 0.52 * t ** 1.3) * min(1, ((1 - t) * 14 + 0.25)) ** 0.5) * hs))
                else:
                    a = math.radians(62) + t * 1.02 * 2 * math.pi
                    rr = 0.0540 * (1 - 0.26 * t)
                    x = 0.052 + 0.044 * math.sin(min(1, t * 3.2) * math.pi / 2) + 0.018 * t ** 1.6
                    horn.append((P_(x, 0.066 + rr * math.sin(a), -0.024 + rr * math.cos(a)), (0.0250 * (1 - t) ** 0.62 + 0.0030) * hs))
            for i in range(len(horn) - 1):
                S.limb(horn[i][0], horn[i + 1][0], horn[i][1], horn[i + 1][1], "head", 0.005 if i == 0 else 0.003, sym=True)
    hc = H(0.75, 0.05, -0.04)
    S.focus = [(A3(P_(0, 0.018, pick(0.056, 0.088))), pick(0.066, 0.084) * hs, 2.2)] + [(A3((hc[0] * s, hc[1], hc[2])), 0.085 * hq["size"] / 0.118, 1.6) for s in (1, -1)]

    # ---- the fleece: where it grows, and the round curls that make its outline ----
    el_, sh_ = A3(el), A3(sh)

    def grown(q, rag=0.0, arms=None, clear=0.0):
        """1 where there is fleece, 0 on the bare brown of face, arms and shins."""
        a = np.abs(q) * [1, 0, 0] + q * [0, 1, 1]
        z = (a - A3(hd)) / hs
        t = ((a - sh_) @ (el_ - sh_)) / ((el_ - sh_) @ (el_ - sh_))
        arm = np.clip((t - Q["cuff"] + rag * 2.0) * 12 + 0.5, 0, 1) 
        arm = arm * ((np.minimum(d_limb(a, sh_, el_, ua * 1.25, ua * 1.2), d_limb(a, el_, A3(H(0.6, 0, 0)), fa * 1.3, fa * 1.6)) < 0.004) if arms is None else arms)
        leg = np.clip((Q["hem"] - a[:, 1] + rag * 0.6) / 0.010 + 0.5, 0, 1)
        d = np.minimum.reduce([
            d_ball(z, A3((0, pick(0.040, 0.038, 0.050), pick(0.052, 0.060))), A3(pick((0.090, 0.058, 0.056), (0.088, 0.058, 0.064), (0.090, 0.066, 0.066)))),
            d_ball(z, A3((0, mc - 0.006, mz0)), A3((mx * 1.22, my * pick(1.60, 1.60, 1.20), mzr * 1.20))),
            d_limb(z, A3((0, 0.058, 0.060)), A3((0, 0.030, 0.140)), 0.034, 0.034),
            d_limb(z, (A3(e0) - hd) / hs, (A3(e2) - hd) / hs, pick(0.030, 0.026), 0.034)]) + rag * 0.10 - clear
        head = np.clip(0.5 - d / 0.010, 0, 1) * np.clip(0.5 - np.minimum(mc - my * pick(1.62, 1.62, 0.98) - clear - z[:, 1], mz0 - 0.006 - z[:, 2]) / 0.008, 0, 1)
        return 1 - np.maximum.reduce([arm, leg, head])

    rng = np.random.default_rng(12 + stage)
    lo, hi = np.array([-0.32 * m, Q["hem"] - 0.01, -0.30 * m]), np.array([0.32 * m, hd[1] + 0.17 * hs, 0.26 * m])
    q = rng.uniform(lo, hi, (60000, 3))
    q = q[np.abs(S.field(q, 0.05)) < 0.02]
    for _ in range(3):
        q = q - S.grad(q) * S.field(q, 0.05)[:, None]
    q = q[(grown(q, clear=pick(0.012, 0.012, 0.004)) > 0.75) & (q[:, 1] > Q["hem"] - 0.004)]
    q = q[~np.isnan(q).any(1)]
    bump = pick(0.0190, 0.0220, 0.0240)
    keep = []
    from scipy.spatial import cKDTree
    tree, gone = cKDTree(q), np.zeros(len(q), bool)
    for i in range(len(q)):
        if not gone[i]:
            keep.append(i)
            gone[tree.query_ball_point(q[i], bump * 1.26)] = True
    q = q[keep]
    q = q[(np.linalg.norm((np.abs(q) * [1, 0, 0] + q * [0, 1, 1])[:, None] - np.array([h[0] for h in horn])[None], axis=2) - np.array([h[1] for h in horn])[None]).min(1) > bump * 0.55] if horn else q
    solid = [s for s in S.shapes if s.op == "+" and not s.tag]
    near = np.stack([s.d(q) for s in solid], 1).argmin(1)
    if baby:
        far = np.linalg.norm(np.abs(q) * [1, 0, 0] + q * [0, 1, 1] - A3(bud[0]), axis=1) - bud[1] > bump * 0.75
        q, near = q[far], near[far]
    out = S.grad(q)
    for c, o, i in zip(q, out, near):
        r = bump * rng.uniform(0.82, 1.18)
        S.ball(tuple(c - o * r * 0.22), (r, r, r), solid[i].bone, 0.005)
    # a fringe of fat curls that hangs over the forehead
    for i, a in enumerate(np.linspace(-1.15, 1.15, 7) * pick(0.80, 1, 0.34)):
        r = (0.0185 + 0.0025 * (i % 2)) * hs
        S.ball(P_(0.066 * math.sin(a), pick(0.112, 0.108) - 0.008 * abs(math.sin(a)) + 0.004 * (i % 2), pick(-0.012, -0.016) + pick(0.084, 0.090) * math.cos(a)), (r, r, r), "head", 0.006)
        S.ball(P_(0.050 * math.sin(a + 0.16), pick(0.134, 0.130), pick(-0.012, -0.012) + 0.062 * math.cos(a + 0.16)), (r, r, r), "head", 0.006)
    if old:  # a beard that falls to a point on his belly: the body of it, for the locks to lie on
        with S.tagged("beard"):
            S.path([P_(0, -0.034, 0.062), (0, 0.722, hd[2] + 0.096), (0, 0.682, hd[2] + 0.112)], [0.040 * hs, 0.056, 0.052], "beard", 0.012)
            S.path([(0, 0.682, hd[2] + 0.112), (0, 0.630, hd[2] + 0.126), (0, 0.570, hd[2] + 0.134)], [0.052, 0.038, 0.013], "beard1", 0.012)
    print(f"  {len(q)} curls")

    eyes = dict(at=P_(ex, ey, ez), r=er * hs, turn=pick(0.16, 0.20), tilt=pick(-0.04, 0.02, 0.08), iris=pick("#a8641a", "#94581c", "#94581c"), iris2=pick("#eea93a", "#d99a3c", "#e0ac50"), scale=pick(0.98, 0.92, 0.82), white="#f7eedd", bar=pick(0.0, 0.12, 0.3))
    see = P_(ex + 0.006, ey, ez + 0.020)

    def paint(P: Paint, p, n):
        wool, deep, tips = pick(("#f6e8cd", "#dcbf94", "#fff4de"), ("#f7e6c4", "#e2c698", "#fff0d2"), ("#eee2ca", "#c6ae8a", "#fbf2de"))
        hide, dark, warm = pick(("#9d7852", "#654630", "#b28e68"), ("#a67a50", "#573c28", "#b98d60"), ("#8a5238", "#4c2c1e", "#a0664a"))
        cream, nose = "#f8ebd2", pick("#e39a90", "#d88f86", "#cf8a86")
        z = (p - A3(hd)) / hs
        side = np.sign(p[:, 0])
        flat = lambda v: np.full(len(p), v)
        rag = (P.noise(30, 8) - 0.5) * 0.05 + (P.noise(70, 9) - 0.5) * 0.02
        # ---- brown and smooth to begin with
        P.colour(1, hide)
        P.colour(P.noise(8, 1) * 0.45, warm)
        P.colour(P.noise(15, 4) * 0.12, dark)
        P.hair(1, 0.20)
        P.made(1, "hide")
        P.lie(1, np.stack([side * 0.15, flat(-0.9), flat(-0.1)], 1))
        P.sheen(1, 0.26)
        # ---- the fleece
        W = grown(p, rag, np.clip(P.of("arm", "fore", "hand", "fing", "tips", "thumb") * 5 - 3, 0, 1))
        W = W * (1 - np.clip(P.of("jaw") * 3 - 0.8, 0, 1))  # the underside of the chin is face, not fleece
        beard = np.zeros(len(p))
        if old:  # from before the ears, along the jaw and over the chin
            chops = P.mask(z[:, 1] - np.interp(np.abs(z[:, 0]), (0.022, 0.040, 0.052, 0.066), (mc - my * 0.70, M.lip - 0.010, M.lip + 0.002, 0.036)) + rag * 0.12, 0.004) * P.mask(z[:, 2] - np.interp(np.abs(z[:, 0]), (0.046, 0.062), (0.30, 0.058)), 0.008) * P.mask(-z[:, 2] - 0.030, 0.01)
            beard = np.maximum(chops * np.clip(P.of("head", "jaw", "cheek", "grin") * 2 - 0.4, 0, 1), P.on(S, "beard", soft=0.006, off=0.006))
            W = W * (1 - beard)
        P.colour(W, wool)
        P.colour(W * P.noise(9, 2) * 0.25, deep)
        # the wool shortens towards the face and round the horns, or its outer layers would end in square corners there
        arms_ = np.clip(P.of("arm", "fore", "hand", "fing", "tips", "thumb") * 5 - 3, 0, 1)
        edge_ = (W + grown(p, rag, arms_, clear=0.007) + grown(p, rag, arms_, clear=0.014) + grown(p, rag, arms_, clear=0.021)) / 4
        if horn:
            by = (np.linalg.norm((np.abs(p) * [1, 0, 0] + p * [0, 1, 1])[:, None] - np.array([h[0] for h in horn])[None], axis=2) - np.array([h[1] for h in horn])[None]).min(1)
            edge_ = edge_ * np.clip(by / 0.016, 0.15, 1)
        P.hair(W, 0.24 + 0.32 * edge_)
        P.lie(W, np.stack([side * 0.25, flat(-0.75), flat(-0.1)], 1))
        curl = pick(0.030, 0.036, 0.044)
        P.locks(W > 0.6, 0, tips, 0.34)
        mop = P.ball(P_(0, pick(0.128, 0.124), pick(0.022, 0.026)), R(0.060, 0.040, 0.060), 0.016) * W
        P.locks(mop, pick(0, 0, 0.055), tips, pick(0.5, 0.5, 0.30))
        if old:
            P.lie(mop, np.stack([side * 0.35, flat(-0.4), flat(0.75)], 1))
        tuft = P.mask(np.abs(p[:, 1] - an[1] + 0.004) - pick(0.014, 0.018, 0.030), 0.008) * (P.of("foot", "shin") > 0.4) * np.clip(1.2 - W, 0, 1)
        P.colour(tuft, cream)
        P.locks(tuft, pick(0.022, 0.028, 0.060), tips, 0.06)
        P.lie(tuft, (0, -1, 0.1))
        # ---- the face: brown, with a white blaze that widens over the muzzle
        F = (1 - W) * np.clip(P.of("head", "jaw", "brow", "cheek", "grin") * 2 - 0.4, 0, 1)
        P.lie(F, np.stack([side * 0.40, flat(0.30), flat(-0.70)], 1))
        w = np.interp(z[:, 1], [mc - my * 1.1, M.lip - 0.006, ny - 0.004, ny + 0.018, ey, 0.13], pick([0.060, 0.047, 0.030, 0.019, 0.0165, 0.026], [0.060, 0.049, 0.032, 0.019, 0.0150, 0.022]))
        blaze = P.mask(np.abs(z[:, 0]) - w + (P.noise(90 / hs, 7) - 0.5) * 0.004, 0.0035) * F * P.mask(pick(0.030, 0.046) - z[:, 2], 0.010)
        if baby:  # a dark ring round one eye, and a softer one round the other
            for s_, k in ((1, 0.80), (-1, 0.80)):
                P.colour(P.mask(d_ball(z, A3((s_ * (ex + 0.008), ey - 0.002, ez)), A3((0.034, 0.036, 0.060))) + rag * 0.08, 0.005) * F * k, "#6a452e")
        else:
            P.colour(P.ball(P_(ex + 0.004, ey, ez), R(er * 1.7, er * 1.6, er * 1.9), 0.012, sym=True) * F * 0.30, dark)
        P.colour(blaze, cream)
        P.colour(F * P.path([P_(ex - 0.018, ey + er * 1.42, ez + 0.012), P_(ex + 0.002, ey + er * 1.62, ez + 0.008), P_(ex + 0.019, ey + er * 1.34, ez - 0.006)], pick(0.0034, 0.0040, 0.0060) * hs, 0.003) * 0.85, "#54361f" if not old else cream)
        if old:
            tusk = np.clip(P.of("brow") * 2.2 - 0.6, 0, 1) * F * P.path([P_(ex - 0.022, 0.0830, 0.0820), P_(ex + 0.000, 0.0880, 0.0780), P_(ex + 0.022, 0.0770, 0.0560)], 0.0150 * hs, 0.004)
            P.colour(tusk, "#fbf4e4")
            P.hair(tusk, 0.3)
            P.locks(tusk, 0.034, "#ffffff", 0.05)
            P.fine = P.fine * (1 - 0.50 * tusk)
            P.lie(tusk, np.stack([side * 0.90, flat(0.12), flat(0.20)], 1))
            fall = np.clip((0.780 - p[:, 1]) / 0.16, 0, 1)
            P.colour(beard, "#f3ead6")
            P.colour(beard * P.noise(16, 6) * 0.35, "#d8c7a4")
            P.hair(beard, 0.2)
            P.locks(beard, 0.060 + 0.080 * fall, "#fffaf0", 0.10 - 0.08 * fall)
            P.fine = P.fine * (1 - beard * 0.45)
            P.lie(beard, np.stack([side * 0.30 * (1 - fall) - p[:, 0] * 2.0 * fall, flat(-0.95), 0.12 - 0.10 * fall], 1))
        # eye rims, nose, lips, the insides of the ears: bare
        rim = P.ball(P_(ex + 0.001, ey, ez + 0.001), R(er * 1.26, er * 1.20, er * 1.20), 0.004, sym=True)
        P.colour(rim * 0.75, "#5a3a26")
        P.hair(rim, 0)
        P.made(rim > 0.6, "skin")
        pad = np.maximum(P.ball(P_(0.0085 * nn, ny + 0.0030 * nn, nz_ + 0.001), R(0.0125 * nn, 0.0086 * nn, 0.0100 * nn), 0.003, sym=True, turn=(0, 0.35, 0.25)), P.ball(P_(0, ny - 0.0050 * nn, nz_ + 0.002), R(0.0088 * nn, 0.0084 * nn, 0.0090 * nn), 0.003))
        P.colour(pad, nose)
        P.hair(pad, 0)
        P.made(pad > 0.5, "wet")
        P.colour(P.path(nost, 0.0026 * nn * hs, 0.0012) * 0.9, "#6b2f2c")
        lips = P.path([M.line(u * M.end) for u in M.us], 0.0095 * hs * M.q, 0.004)
        P.colour(lips * 0.70, "#9a6250")
        P.hair(lips, 0)
        P.made(lips > 0.5, "skin")
        ears = np.clip(P.of("ear") * 1.6 - 0.3, 0, 1) * (1 - W)
        P.lie(ears, np.stack([side * 0.9, flat(-0.3), flat(0)], 1))
        inn = P.ball(add(ec, R(0.004, -0.002, 0.0100)), R(le * 0.84, we * 0.72, 0.0110), 0.005, sym=True, turn=(0.25, 0.10, tilt)) * np.clip(n[:, 2] * 3, 0, 1) * ears
        P.colour(inn, pick("#d98f7e", "#d08a78", "#a87468"))
        P.hair(inn, 0.04)
        P.made(inn > 0.6, "skin")
        # ---- hands: brown skin, dark pads, and every finger shod in horn
        hm = np.clip((P.of("hand", "fing", "tips", "thumb") - 0.55) * 5, 0, 1)
        with P.arms():
            q = (np.abs(P.p) * [1, 0, 0] + P.p * [0, 1, 1] - H.o) / H.k
        u3, v3, w3 = q @ H.u, q @ H.v, q @ H.w  # each point in the hand's own space
        nw = n[:, 0] * side * H.w[0] + n[:, 1] * H.w[1] + n[:, 2] * H.w[2]
        palm = np.clip(-nw * 2.2 - 0.3, 0, 1) * hm
        back = np.clip(nw * 2.5 + 0.2, 0, 1) * hm
        P.hair(hm, 0.17)
        P.hair(np.maximum(palm, P.of("tips") > 0.6), 0.02)
        P.made(np.maximum(palm, P.of("tips") * hm) > 0.5, "skin")
        P.lie(hm, np.stack([side * H.u[0], flat(H.u[1]), flat(H.u[2])], 1) * 0.9)
        spot = lambda u, v, ru, rv: P.mask((np.hypot((u3 - u) / ru, (v3 - v) / rv) - 1) * min(ru, rv) * H.k, 0.0022)
        pads = np.maximum.reduce([spot(0.60, 0.0, 0.14, 0.36), spot(0.26, 0.22, 0.16, 0.18), spot(0.26, -0.20, 0.16, 0.17)])
        P.colour(palm * 0.25, dark)
        P.colour(palm * pads * 0.85, "#4a3226")
        for pts, rr, _ in fans:
            e, d = pts[3], unit(pts[3] - pts[2])
            tip = np.stack([u3, v3, w3], 1) - e
            P.colour(P.mask((np.linalg.norm(np.stack([u3, v3, w3], 1) - (pts[2] * 0.55 + pts[3] * 0.45) + [0, 0, rr * 0.8], axis=1) - rr * 0.75) * H.k, 0.002) * palm * 0.85, "#4a3226")
            shod = P.mask(-(tip @ d + rr * 0.50) * H.k, 0.0016) * (np.linalg.norm(tip, axis=1) < rr * 2.0) * hm
            P.colour(shod, "#46403a")
            P.hair(shod, 0)
            P.made(shod > 0.5, "horn")
            P.colour(spot(pts[0][0] + 0.02, pts[0][1], rr * 0.50, rr * 0.50) * back * 0.85, "#4a3226")  # a dark spot over each knuckle
        # ---- horn
        hv = np.maximum(P.on(S, "hoof", soft=0.0014, off=0.0008), P.on(S, "nail", soft=0.0012, off=0.0006))
        P.colour(hv, pick("#5a524a", "#4b463f", "#38332e"))
        P.colour(hv * P.noise(24, 3) * 0.5, "#6f665b")
        P.hair(hv, 0)
        P.locks(hv, 0)
        P.made(hv > 0.5, "horn")
        P.lie(hv, (0, 0, 0))
        hw = P.on(S, "horn", soft=0.0016, off=0.0010)
        H1, H2, H3 = pick(("#c79c62", "#a77d48", "#8a6438"), ("#c8a372", "#98713f", "#6a4c2e"), ("#ab9070", "#7d6248", "#43342a"))
        P.colour(hw, H1)
        P.hair(hw, 0)
        P.locks(hw, 0)
        P.made(hw > 0.5, "horn")
        if baby:
            P.lie(hw, (0, 0, 0))
            out = (np.abs(p) * [1, 0, 0] + p * [0, 1, 1] - A3(bud[0])) @ unit(np.array([0.72, 0.62, 0.10])) / bud[1]
            P.colour(hw * (0.5 + 0.5 * np.sin(out * 11 + P.noise(40, 3) * 1.5)) ** 2 * 0.85, H3)
            P.colour(hw * np.clip(out * 1.6 - 0.8, 0, 1) * 0.6, "#dcbd8a")
        else:  # rings of growth, close together at the root and wide apart in the long middle
            q = np.abs(p) * [1, 0, 0] + p * [0, 1, 1]
            pts, rad = np.array([h[0] for h in horn]), np.array([h[1] for h in horn])
            s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
            i = np.clip(((q[:, None] - pts[None]) ** 2).sum(2).argmin(1), 1, len(pts) - 2)
            tan = pts[i + 1] - pts[i - 1]
            tan /= np.linalg.norm(tan, axis=1, keepdims=True)
            u = (s[i] + np.einsum("ij,ij->i", q - pts[i], tan)) / s[-1]
            v = np.clip(u, 0, 1) * 1.4 - 0.7  # (the shader cuts the rings; saved as bytes, so what is left over goes in the second number)
            P.lie(hw > 0.5, np.stack([np.round(v * 127) / 127, (v * 127 - np.round(v * 127)) * 0.6, flat(0.4)], 1))
            P.colour(hw * np.clip(1 - u * 5, 0, 1) * 0.5, H2)
            P.colour(hw * np.clip(u * 1.8 - 1.0, 0, 1), H3)
            P.colour(hw * P.noise(9, 7) * 0.35, H2)
        M.paint(S, P, z, p)
        bare = P.kind == 0
        P.crease(bare, np.zeros(3))
        P.crease(lips * bare, (0.15, 0, 0))
        P.soft = np.where(F > 0.3, pick(0.55, 0.65, 0.8), P.soft) * (1 - pick(0.95, 0.7) * M.smile(P))
        P.soft = P.soft * (1 - 0.6 * beard)
        # and light finds its way under it
        P.soft = P.soft * (1 - 0.55 * np.clip(P.of("jaw") * 2, 0, 1) * np.clip(-n[:, 1] * 2, 0, 1))
        P.soft = np.where(W > 0.5, np.where(P.of("jaw") > 0.5, 0.40, 0.62), P.soft)
    v = H.v * (1 if H.v[2] > 0 else -1)
    return S, paint, dict(eyes=eyes, lid=(pick("#a06c42", "#96643c", "#8a5238"),) * 4, coat=pick(0.030, 0.034, 0.038), **(dict(crane=(0, 0.040, 0.030)) if old else {}), teeth=M.teeth(0.235), strand=1.65, head=round(hs, 3), rings=pick(1, 0.9, 1.3), gape=pick(0.32, 0.38), grip=[round(float(a), 3) for a in v],
                          spread=pick(0.35, 0.40), ease=0.03, curl=1.0, clump=pick(0.6, 0.6, 0.8), root=0.80, warm=0.2, skin=48000, shell=9000, grain=pick(0.4, 0.8, 1.0),
                          tress=dict(gap=0.22, wide=0.30, least=0.0070, short=0.02, wild=0.18, weight=1.0, curl=0.35, off=[(see, er * 1.1 * hs), ((-see[0], see[1], see[2]), er * 1.1 * hs)]))
