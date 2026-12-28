"""The god pets, sculpted: a ram, an ape and a rooster who walk upright, with hands, at three ages
(0 baby, 1 young, 2 grand). Original designs, in the spirit of a god's own giant creature.

usage: python scripts/creatures/creatures.py [name ...] [--preview]     e.g. monkey1 --preview
Writes src/assets/creatures/<kind><stage>.bin and rig.json; previews go to shots/creature-<name>.png.
"""
from __future__ import annotations

import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hair  # noqa: E402
import plumage as PL  # noqa: E402
from ape import monkey  # noqa: E402
from body import A3, Body, add, curve, fingers, lerp, whip  # noqa: E402
from ram import sheep  # noqa: E402
from sculpt import Paint, Sculpt, d_ball, d_limb, pack, rot  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
OUT = os.path.join(ROOT, "src", "assets", "creatures")


SPREAD = 1.2  # how far the arms are held out while a woolly or downy skin is laid (radians)


def billows(S, inside, r, gap, k, seed=1, sink=0.45, spread=0.0):
    """Heap round lumps over the clay wherever `inside(p, n)` says, about `gap` apart: a fleece's big soft masses.
    The arms are held out by `spread` meanwhile, so the flanks behind them get theirs; `inside` sees points as if on an arm."""
    from skimage.measure import marching_cubes
    at_rest = S.shapes[:]
    S.lift(spread)
    D, lo = S.grid(0.012)
    v, _, _, _ = marching_cubes(D, 0.0, spacing=(0.012,) * 3)
    v = v + lo
    n = S.grad(v)
    ok = inside(v, S.as_arm(v))
    v, n = v[ok], n[ok]
    rng = np.random.default_rng(seed)
    left = v[:, 0] < 0
    v, n = v[~left], n[~left]  # one side, then mirrored
    order, taken = rng.permutation(len(v)), []
    for i in order:
        if all(((v[i] - v[j]) ** 2).sum() > gap * gap for j in taken):
            taken.append(i)
    names, (bi, bw) = list(S.joints), S.weights(v[taken])
    v[taken], n[taken] = S.rest(v[taken], n[taken], bi, bw)
    S.shapes, S.still = at_rest, None
    for i, b in zip(taken, bi[:, 0]):
        rr = r * rng.uniform(0.78, 1.22)
        c, bone = v[i] - n[i] * rr * sink, names[b]
        mid = c[0] < rr * 0.5
        for s in ((1,) if mid else (1, -1)):
            at = (0 if mid else c[0] * s, c[1], c[2])
            bb = bone if s > 0 or not bone.endswith("L") else bone[:-1] + "R"
            S.ball(at, (rr, rr * 0.92, rr), bb, k)


# ------------------------------------------------------------------ the rooster

def chicken(stage):
    S = Sculpt()
    baby, grand = stage == 0, stage == 2
    hs = [1.5, 1.06, 1.08][stage]
    m = [0.9, 1.0, 1.12][stage]
    if baby:  # a ball of fluff on two twigs
        J = dict(hip=(0.05, 0.235, -0.008), knee=(0.066, 0.17, 0.032), ankle=(0.062, 0.1, -0.026), toe=(0.066, 0.02, 0.014),
                 spine=(0, 0.3, 0.004), chest=(0, 0.365, 0.014), neck=(0, 0.45, 0.024), head=(0, 0.52, 0.046),
                 shoulder=(0.104, 0.415, 0.0), elbow=(0.142, 0.352, -0.026), wrist=(0.158, 0.292, -0.014), hand=(0.162, 0.268, -0.008))
        tip = (0.166, 0.23, 0.0)
    else:  # breast carried high and forward, the back running down to a lifted tail, all of it over the feet
        J = dict(hip=(0.078 * m, 0.4, -0.03), knee=(0.104 * m, 0.296, 0.05), ankle=(0.094 * m, 0.165, -0.044), toe=(0.1 * m, 0.026, 0.012),
                 spine=(0, 0.49, -0.018), chest=(0, 0.6, 0.02), neck=(0, 0.72, 0.03), head=(0, 0.852, 0.07),
                 shoulder=(0.128 * m, 0.652, 0.004), elbow=(0.19 * m, 0.525, -0.066), wrist=(0.226 * m, 0.405, -0.004), hand=(0.234 * m, 0.362, 0.012))
        tip = (0.242 * m, 0.3, 0.03)
    hp, sp, ch, nk, hd = J["hip"], J["spine"], J["chest"], J["neck"], J["head"]
    sh, el, wr, ha = J["shoulder"], J["elbow"], J["wrist"], J["hand"]
    kn, an, to = J["knee"], J["ankle"], J["toe"]
    tz, tl = (-0.145 * m if not baby else -0.1), [0.45, 0.9, 1.2][stage]
    ty = hp[1] + (0.085 if not baby else 0.055)
    tail = [(0, ty, tz), (0, ty + 0.035, tz - 0.035 * tl), (0, ty + 0.08, tz - 0.06 * tl), (0, ty + 0.13, tz - 0.08 * tl), (0, ty + 0.18, tz - 0.09 * tl)]
    Body(S, pelvis=(0, hp[1] + 0.02, hp[2]), tail=tail, jaw=(0, -0.012 * hs, 0.03 * hs), **J)
    H = lambda x, y, z: (hd[0] + x * hs, hd[1] + y * hs, hd[2] + z * hs)
    R = lambda *r: tuple(x * hs for x in r)

    if baby:
        S.ball((0, 0.31, 0.0), (0.124, 0.118, 0.124), "spine", 0.05)
        S.ball((0, 0.268, -0.02), (0.108, 0.082, 0.11), "hips", 0.05)
        S.ball((0, 0.372, 0.014), (0.106, 0.085, 0.102), "chest", 0.05)
        S.ball((0, ty - 0.004, tz - 0.006), (0.04, 0.034, 0.042), "tail0", 0.04, turn=(0.5, 0, 0))
        S.limb((0, 0.41, 0.014), (0, hd[1] - 0.01, hd[2] - 0.02), 0.082, 0.074, "neck", 0.04)
        # stubs of wings: little flat paddles held a bit away from the sides
        S.ball(lerp(sh, el, 0.5), (0.02, 0.05, 0.04), "arm", 0.03, sym=True, turn=(0.35, 0, 0.5))
        S.ball(lerp(el, wr, 0.5), (0.0165, 0.046, 0.035), "fore", 0.022, sym=True, turn=(-0.15, 0, 0.26))
        S.ball(lerp(ha, tip, 0.2), (0.0125, 0.034, 0.024), "hand", 0.018, sym=True, turn=(-0.2, 0, 0.12))
    else:
        # one long egg from breast to tail, its keel forward
        S.ball((0, sp[1] + 0.052, 0.026), (0.126 * m, 0.13, 0.132 * m), "chest", 0.06)
        S.ball((0, ch[1] + 0.03, 0.02), (0.118 * m, 0.095, 0.108 * m), "chest", 0.05)
        S.ball((0, sp[1] - 0.02, -0.026), (0.12 * m, 0.1, 0.128 * m), "spine", 0.06)
        S.ball((0, hp[1] + 0.045, -0.085 * m), (0.098 * m, 0.076 * m, 0.098 * m), "hips", 0.06)
        S.limb((0, hp[1] + 0.07, -0.1 * m), tail[1], 0.07 * m, 0.03 * m, "tail0", 0.05)
        # an S of a neck, thick with hackles where it meets the shoulders
        S.limb((0, ch[1] + 0.05, 0.012), nk, 0.088 * m, 0.068 * m, "chest", 0.05)
        S.limb(nk, (0, hd[1] - 0.012 * hs, hd[2] - 0.016 * hs), 0.068 * m, 0.05 * hs, "neck", 0.05)
        S.limb((0.03, sh[1] - 0.02, -0.01), (sh[0] * 0.86, sh[1] - 0.006, -0.008), 0.05 * m, 0.04 * m, "clav", 0.05, sym=True)
        # wings: lean bone and muscle, all their size is feathers
        S.limb(sh, el, 0.04 * m, 0.026 * m, "arm", 0.04, sym=True)
        S.limb(el, wr, 0.0275 * m, 0.019 * m, "fore", 0.02, sym=True)
        S.limb(wr, ha, 0.019 * m, 0.016 * m, "hand", 0.014, sym=True)
        S.limb(ha, lerp(ha, tip, 0.55), 0.0155 * m, 0.008 * m, "fing", 0.01, sym=True)
    # drumsticks, scaly shanks, three toes before and one behind, all clawed
    lm = m if not baby else 0.66
    S.ball(add(hp, (0.012 * lm, -0.008, 0.002)), (0.07 * lm, 0.084 * lm, 0.084 * lm), "thigh", 0.045, sym=True, turn=(-0.35, 0, 0))
    S.limb(add(hp, (0.004, -0.01, 0.006)), kn, 0.066 * lm, 0.046 * lm, "thigh", 0.035, sym=True)
    S.limb(kn, lerp(kn, an, 0.84), 0.045 * lm, 0.021 * lm, "shin", 0.026, sym=True)
    sk = (0.0148 if not baby else 0.0118) * (m if not baby else 1)
    S.ball(an, (sk * 1.3, sk * 1.5, sk * 1.4), "foot", 0.012, sym=True)
    S.limb(an, add(to, (0, 0.01, -0.004)), sk, sk * 1.02, "foot", 0.01, sym=True)
    S.ball(add(to, (0, -0.002, 0)), (sk * 1.35, sk * 0.95, sk * 1.45), "foot", 0.01, sym=True)
    fl = 0.084 * m * (0.66 if baby else 1)
    claws = []
    for a, ln in ((0.0, 1.0), (0.52, 0.86), (-0.42, 0.86), (math.pi - 0.18, 0.62)):
        b = lambda t, y: (to[0] + math.sin(a) * fl * ln * t, y, to[2] + math.cos(a) * fl * ln * t)
        bone = "toes" if ln > 0.7 else "foot"
        S.limb(b(0.1, 0.0175), b(0.5, 0.0205 * m), sk * 0.86, sk * 0.82, bone, 0.01, sym=True)
        S.limb(b(0.5, 0.0205 * m), b(0.92, 0.0125), sk * 0.8, sk * 0.68, bone, 0.006, sym=True)
        S.path([b(0.94, 0.0135), b(1.1, 0.015), b(1.27, 0.0055)], [sk * 0.5, sk * 0.38, 0.0018], bone, 0.004, sym=True)
        claws.append((b(0.99, 0.013), b(1.3, 0.008)))
    if grand:
        spur = (add(lerp(an, to, 0.62), (0, 0, -sk * 0.6)), add(lerp(an, to, 0.5), (0, 0.012, -0.052)))
        S.limb(spur[0], spur[1], sk * 0.55, 0.002, "foot", 0.006, sym=True)

    # ---- the head: small and quick, a round eye at the side, and a hard keeled beak ----
    if baby:
        S.ball(H(0, 0.03, -0.002), R(0.07, 0.066, 0.07), "head", 0.03)
        S.ball(H(0.03, 0.008, 0.02), R(0.036, 0.034, 0.038), "head", 0.025, sym=True)  # round cheeks
    else:
        S.ball(H(0, 0.03, -0.004), R(0.053, 0.054, 0.064), "head", 0.025)
        S.limb(H(0, 0.028, 0.0), H(0, 0.018, 0.044), 0.044 * hs, 0.03 * hs, "head", 0.02)
        S.ball(H(0.026, 0.008, 0.012), R(0.03, 0.032, 0.04), "head", 0.02, sym=True)
    # the beak: a ridge above, two sharp cutting edges, a hooked tip, and the lower half tucked inside
    bz, bl, bw = (0.056, 0.62, 0.86) if baby else (0.046, 1.0, 1.0)
    by = 0.012 if baby else 0.014
    if baby:
        ridge = [H(0, by + 0.014, bz - 0.01), H(0, by + 0.0085, bz + 0.014), H(0, by - 0.0005, bz + 0.034), H(0, by - 0.0035, bz + 0.041)]
        rr, er_, lr = (0.0125, 0.0092, 0.0036, 0.0012), (0.0036, 0.0032, 0.0016), (0.0112, 0.0078, 0.0022)
        edge = [H(0.0165, by - 0.0035, bz - 0.006), H(0.0088, by - 0.0035, bz + 0.016), H(0.0024, by - 0.0035, bz + 0.034)]
        low = [H(0, by - 0.0085, bz - 0.01), H(0, by - 0.0078, bz + 0.012), H(0, by - 0.0066, bz + 0.03)]
        gape = [H(0, by - 0.0062, bz + 0.042), H(0.0092, by - 0.006, bz + 0.018), H(0.0185, by - 0.0045, bz - 0.002), H(0.0225, by - 0.0005, bz - 0.01)]
    else:
        ridge = [H(0, by + 0.024, bz - 0.006), H(0, by + 0.0185, bz + 0.03), H(0, by + 0.006, bz + 0.058), H(0, by - 0.0125, bz + 0.0735)]
        rr, er_, lr = (0.0118, 0.0088, 0.0056, 0.0013), (0.005, 0.0042, 0.0022), (0.0132, 0.0092, 0.0024)
        edge = [H(0.0215, by - 0.004, bz - 0.008), H(0.0155, by - 0.0035, bz + 0.026), H(0.0062, by - 0.0045, bz + 0.054)]
        low = [H(0, by - 0.0145, bz - 0.012), H(0, by - 0.0145, bz + 0.02), H(0, by - 0.012, bz + 0.048)]
        gape = [H(0, by - 0.0082, bz + 0.064), H(0.0125, by - 0.0082, bz + 0.034), H(0.0235, by - 0.0068, bz - 0.002), H(0.031, by - 0.0095, bz - 0.016)]
    S.path(ridge, [q * hs for q in rr], "head", 0.004)
    S.path(edge, [q * hs for q in er_], "head", 0.007, sym=True)
    S.limb(H(0, by + 0.007 * bw, bz - 0.01), H(0, by + 0.001, bz + (0.05 if not baby else 0.026)), (0.0185 if not baby else 0.0135) * hs, 0.006 * hs * bw, "head", 0.008)
    S.path(low, [q * hs for q in lr], "jaw", 0.004)
    S.path(gape, [0.0016 * hs, 0.0018 * hs, 0.0018 * hs, 0.0008 * hs], "head", 0.0015, "-", sym=True)
    S.ball(H(0.0118 * bw, by + 0.0115 * bw, bz + 0.015 * bl), R(0.0028, 0.0028, 0.0072 * bl), "head", 0.002, "-", sym=True, turn=(0.3, -0.15, 0))
    ex, ey, ez, er = (0.0445, 0.034, 0.034, 0.0218) if baby else (0.0395, 0.0395, 0.0305, 0.0178)
    if not baby:  # a hard straight brow makes the stare
        S.path([H(ex - 0.012, ey + er * 1.02, ez + 0.024), H(ex + 0.003, ey + er * 1.2, ez + 0.006), H(ex + 0.004, ey + er * 1.0, ez - 0.02)], [0.0036 * hs, 0.0046 * hs, 0.0034 * hs], "head", 0.013, sym=True)
    S.ball(H(ex + 0.007, ey, ez + 0.005), R(er * 1.1, er * 1.02, er * 1.1), "head", 0.007, "-", sym=True, turn=(0, 0.95, 0))
    S.ball(H(ex + 0.001, ey - er * 1.14, ez - 0.001), R(er * 1.05, er * 0.32, er * 0.66), "head", 0.007, sym=True, turn=(0.1, 1.0, 0))
    # comb and wattles: a thin blade cut into points, a lobe behind
    combs, wat = [], []
    if not baby:
        big = 1.0 if not grand else 1.6
        base = [H(0, by + 0.034, bz - 0.002), H(0, 0.076, 0.03), H(0, 0.086, -0.004), H(0, 0.076, -0.038)]
        S.path(base, [0.0085 * hs, 0.0115 * hs, 0.012 * hs, 0.01 * hs], "head", 0.008)
        up_ = lambda a, h: add(a, (0, h * big * hs, -0.004 * big * hs))
        S.path([up_(base[1], 0.004), up_(base[2], 0.012), up_(base[3], 0.006)], [0.0095 * hs] * 3, "head", 0.008)  # the blade the points stand on
        S.path([up_(base[1], 0.014), up_(base[2], 0.026), up_(base[3], 0.014)], [0.0075 * hs, 0.009 * hs, 0.0075 * hs], "head", 0.008)
        combs += list(zip(base, base[1:]))
        for z0, ln, back in ((0.034, 0.03, -0.004), (0.016, 0.044, 0.002), (-0.004, 0.05, 0.008), (-0.024, 0.043, 0.014), (-0.044, 0.03, 0.024)):
            a = H(0, 0.082 - abs(z0 + 0.004) * 0.25, z0)
            b_ = add(a, (0, ln * big * hs, -back * big * hs))
            S.limb(a, lerp(a, b_, 0.45), 0.0125 * hs, 0.0105 * hs * (0.8 + 0.2 * big), "head", 0.008)
            S.limb(lerp(a, b_, 0.45), b_, 0.0105 * hs * (0.8 + 0.2 * big), 0.0056 * hs * (0.6 + 0.4 * big), "head", 0.01)
            combs.append((a, b_))
        S.limb(H(0, 0.076, -0.038), H(0, 0.062 + 0.004 * big, -0.066 - 0.012 * big), 0.0105 * hs, 0.0085 * hs, "head", 0.008)
        combs.append((H(0, 0.076, -0.038), H(0, 0.064, -0.076)))
        wl = 0.036 * big
        S.limb(H(0.014, by - 0.026, bz - 0.004), H(0.0175, by - 0.034 - wl, bz + 0.004), 0.0085 * hs, 0.0142 * (0.75 + 0.25 * big) * hs, "jaw", 0.008, sym=True)
        wat = [H(0.014, by - 0.026, bz - 0.004), H(0.0175, by - 0.034 - wl, bz + 0.004)]
        S.ball(H(0.042, 0.006, -0.012), R(0.0085, 0.017, 0.012), "head", 0.008, sym=True)  # ear lobe
    S.focus = [(A3(H(0, 0.018, 0.06)), 0.075 * hs, 2.0)]
    eyes = dict(at=H(ex, ey, ez), r=er * hs, turn=0.98 if not baby else 0.86, tilt=0.0, iris="#c0511a" if not baby else "#3c2210", iris2="#f0a93a" if not baby else "#7a4a24", scale=1.02 if baby else 0.82, white="#e9d2a8" if not baby else "#efe2c8")

    def paint(P: Paint, p, n):
        A1, A2, BR, HK, SH = (("#f7cc56", "#e5a636", "#f8d987", "#f7cc56", "#e49730"), ("#c06a28", "#863c16", "#e9bd84", "#e8a23c", "#e2a83e"), ("#8e2f18", "#4f1a14", "#22343a", "#e98a1f", "#d9a339"))[stage]
        P.colour(1, A1)
        P.colour(P.noise(8, 1) * 0.5, A2)
        breast = P.mask(-p[:, 2] + 0.03, 0.05) * P.mask(p[:, 1] - nk[1], 0.05)
        P.colour(breast * (0.9 if not baby else 0.6), BR)
        P.lie(1, (0, -0.75, -0.5) if not baby else (0, -0.5, -0.3))
        with P.arms():
            out = np.maximum(P.limb(sh, el, 0.05 * m, 0.04 * m, 0.012, sym=True), P.limb(el, ha, 0.04 * m, 0.035 * m, 0.012, sym=True))
        P.lie(out, np.stack([np.sign(p[:, 0]) * 0.25, np.full(len(p), -0.8), np.full(len(p), -0.55)], 1))
        rump = P.mask(p[:, 2] + 0.1 * m, 0.03) * P.mask(-(p[:, 1] - hp[1] - 0.02), 0.03)
        P.lie(rump, (0, 0.1, -0.95))
        P.made(1, "hide")
        hack = P.limb((0, nk[1] - 0.02, 0.02), hd, 0.125 * m, 0.075 * hs, 0.02)
        P.colour(hack, HK)
        P.colour(out * 0.6, A2)
        thigh = P.limb(hp, kn, 0.1 * lm, 0.075 * lm, 0.02, sym=True) * P.mask(p[:, 1] - hp[1], 0.03)
        P.colour(thigh * 0.8, BR)
        z = (p - A3(hd)) / hs
        P.lie(P.ball(H(0, 0.03, 0), R(0.09, 0.08, 0.09), 0.015), np.stack([np.sign(z[:, 0]) * 0.3, np.full(len(p), -0.35), np.full(len(p), -0.8)], 1))
        # scales, claws, beak
        shank = P.mask(p[:, 1] - an[1] * 0.96, 0.006)
        P.colour(shank, SH)
        P.colour(shank * P.noise(30, 3) * 0.35, A2 if not baby else "#d98a2a")
        for a, b in claws:
            P.colour(P.limb(a, b, sk * 0.62, sk * 0.5, 0.003, sym=True), "#4a3a30")
        if grand:
            P.colour(P.limb(spur[0], spur[1], sk * 0.6, 0.004, 0.003, sym=True) * 0.9, "#5a4636")
        front = P.mask(-(z[:, 2] - bz + (0.004 + np.abs(z[:, 0]) * 0.3 if not baby else -0.002 + np.abs(z[:, 0]) * 0.35)), 0.002)
        beak = P.ball(H(0, by, bz + 0.03 * bl), R(0.03 * bw, (0.042 if not baby else 0.024), 0.056 * bl), 0.003) * front
        P.colour(beak, "#e3a03a" if stage == 1 else "#f08a28" if baby else "#d9b064")
        P.colour(beak * P.mask(-(z[:, 1] - by - 0.012), 0.01) * 0.45, "#a4611f" if not baby else "#ffb45a")
        P.colour(beak * P.mask(-(z[:, 2] - bz - 0.045 * bl), 0.02) * 0.55, "#6e4420" if not baby else "#e87a20")
        P.colour(P.path(gape, 0.0019 * hs, 0.0014) * 0.85, "#3a1a10")
        P.colour(P.ball(H(0.0125 * bw, by + 0.0115 * bw, bz + 0.015 * bl), R(0.0036, 0.0032, 0.0078 * bl), 0.0012, sym=True) * 0.8, "#4a2614")
        # a red mask, comb and wattles
        RED = "#cf2a22"
        red = P.ball(H(ex, ey - 0.01, ez + 0.002), R(0.027, 0.031, 0.036), 0.004, sym=True) if not baby else np.zeros(len(p))
        for a, b in combs:
            red = np.maximum(red, P.limb(a, b, 0.0165 * hs, 0.013 * hs, 0.003))
        if not baby:
            red = np.maximum(red, P.limb(*wat, 0.0125 * hs, 0.021 * hs, 0.003, sym=True))
            red = np.maximum(red, P.ball(H(0.044, 0.006, -0.012), R(0.012, 0.02, 0.0145), 0.002, sym=True))
        red = red * (1 - beak)
        P.colour(red, RED)
        P.colour(red * P.noise(24, 7) * 0.4, "#8e1a1c")
        if not baby:
            P.colour(P.ball(H(0.044, 0.006, -0.012), R(0.0115, 0.0195, 0.014), 0.003, sym=True) * 0.55, "#f0c4b0")
        P.colour(P.ball(H(ex, ey, ez), R(er * 1.3, er * 1.18, er * 1.35), 0.004, sym=True) * 0.55, "#5e1a14" if not baby else "#c98c30")
        bare = np.maximum.reduce([shank, beak, red])
        P.made(shank, "scale")
        P.made(beak, "horn")
        P.made(red, "skin")
        P.sheen(red, 0.5)
        for a, b in claws:
            P.made(P.limb(a, b, sk * 0.62, sk * 0.5, 0.003, sym=True), "horn")
        if baby:  # down
            P.hair(1, 0.95)
            P.hair(P.ball(H(0, 0.02, 0.04), R(0.08, 0.075, 0.07), 0.03), 0.42)
            P.hair(P.ball(H(0, 0.1, 0.0), R(0.02, 0.024, 0.03), 0.012), 1.25)
            P.lie(P.ball(H(0, 0.1, 0.0), R(0.024, 0.03, 0.035), 0.012), (0, 0.5, -0.5))
            P.hair(P.limb(sh, tip, 0.045, 0.03, 0.02, sym=True) * (np.abs(p[:, 0]) > sh[0] * 0.98), 0.75)
            P.hair(np.maximum(bare, P.ball(H(ex, ey, ez), R(er * 1.4, er * 1.25, er * 1.4), 0.004, sym=True)), 0)
            return
        # feathers: small and tight on head and breast, long pointed hackles round the neck
        q = np.full(len(p), 0.072 * (1 + 0.1 * grand))
        q = q + (0.026 - q) * P.ball(H(0, 0.03, 0), R(0.068, 0.066, 0.075), 0.016)
        q = q + ((0.1 if not grand else 0.13) - q) * hack * P.mask(p[:, 1] - hd[1] + 0.02, 0.025)
        q = q + (0.085 * m - q) * P.limb(sh, el, 0.06 * m, 0.05 * m, 0.02, sym=True) * (1 - hack)
        q = q + (0.066 * m - q) * P.limb(el, wr, 0.05 * m, 0.04 * m, 0.015, sym=True)
        q = q + (0.05 * m - q) * P.limb(wr, tip, 0.035 * m, 0.03 * m, 0.01, sym=True)
        q = q * (bare < 0.4) * (P.ball(H(ex, ey, ez), R(er * 1.8, er * 1.6, er * 1.8), 0.002, sym=True) < 0.4) * (P.ball(H(ex, ey + er * 1.15, ez), R(er * 1.6, er * 0.75, er * 2.1), 0.002, sym=True) < 0.4)
        P.quill = q
        P.slim = hack
        P.tip = P.rgb.copy()
        T = Paint(p, n)
        T.rgb = P.rgb * 0.62
        T.colour(hack, "#ffc765" if not grand else "#ffb02e")
        T.colour(breast * (1 - hack) * 0.8, "#f6dcae" if not grand else "#2f6b66")
        T.colour(out * 0.7, "#5a2a14" if not grand else "#1f5a52")
        P.tip = T.rgb

    def quills(S, W):
        """The long feathers: flight feathers along each wing, spread like fingers at its end, sickles in the tail."""
        out = []
        c = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
        us = np.array([0, 0.14, 0.3, 0.46, 0.62, 0.78, 0.9, 1.0])
        wd = np.array([0.5, 0.85, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0])
        if baby:
            return out
        names = list(S.joints)
        E, W_, HA, T = A3(el), A3(wr), A3(ha), A3(tip)

        def feather(s, base, d, nn, L, wide, col, tip_, bone, point=0.0, droop=0.0):
            M = np.array([s, 1, 1.0])
            bi, bw = np.array([[names.index(bone + ("L" if s > 0 else "R")), 0, 0, 0]]), np.array([[1.0, 0, 0, 0]])
            out.append(PL.blades((base * M)[None], (unit3(d) * M)[None], (unit3(nn) * M)[None], np.array([L]), np.array([wide]), c(col)[None], c(tip_)[None], bi, bw, np.array([0.92]), None, droop, us, wd, 0.02, point))

        g = 1.0 if not grand else 1.24
        flight, ftip = ("#5a2c16", "#2a140c") if not grand else ("#17403d", "#0b1a22")
        cov, ctip = ("#b0601f", "#e8b06a") if not grand else ("#8a2a14", "#e8922c")
        for s in (1, -1):
            # secondaries: a long fan hung from the forearm, folded back along the flank
            for i in range(10):
                t = i / 9
                base = E + (W_ - E) * (0.04 + 0.94 * t) + np.array([0.004 + 0.0012 * i, -0.004, -0.012 * m])
                feather(s, base, [0.05 + 0.08 * t, -1.0, -0.9 + 0.62 * t], [1.0, 0.1, -0.18], (0.17 + 0.05 * math.sin(math.pi * t)) * g, 0.046 * m, flight, ftip, "fore")
            # primaries: seven stiff feathers from the hand, the last ones spread as fingers
            for i in range(7):
                t = i / 6
                base = W_ + (T - W_) * (0.1 + 0.72 * t) + np.array([0.016 + 0.001 * i, 0, -0.006 + 0.004 * t])
                d = unit3(T - W_) * 1.0 + np.array([0.02, -0.1, -0.42 + 0.72 * t])
                feather(s, base, d, [1.0, 0.1, -0.1], (0.17 + 0.03 * math.sin(math.pi * (0.2 + 0.7 * t))) * (0.98 if t < 0.9 else 0.72) * g, 0.036 * m, flight, ftip, "hand" if t < 0.4 else "fing", 0.12)
            # two rows of coverts laid over the roots
            for row, (n, L, off) in enumerate(((10, 0.095, 0.012), (9, 0.066, 0.02))):
                for i in range(n):
                    t = i / (n - 1)
                    base = (E + (W_ - E) * (t * 1.35) if t < 0.74 else W_ + (T - W_) * ((t - 0.74) * 2.1)) + np.array([off, 0.004, -0.004 * m])
                    feather(s, base, [0.04, -1.0, -0.8 + 0.7 * t], [1.0, 0.12, -0.15], L * g * (1.05 - 0.25 * t), 0.042 * m, cov if row == 0 else "#8a4318" if not grand else "#5e1c14", ctip, "fore" if t < 0.74 else "hand", 0.05)
        n = 11 if not grand else 23
        us, wd = np.array([0, 0.08, 0.17, 0.27, 0.37, 0.47, 0.57, 0.66, 0.74, 0.81, 0.87, 0.92, 0.965, 1.0]), np.array([0.5, 0.7, 0.88] + [1.0] * 11)
        root = np.array(tail[0]) + [0, 0.012, -0.012]
        for i in range(n):
            t = i / (n - 1) * 2 - 1
            up = 1 - abs(t)
            L = (0.2 + 0.11 * up) if not grand else (0.3 + 0.4 * up ** 0.8) * (1 if i % 2 else 0.78)
            d = unit3(np.array([t * 0.75, 0.85 + 0.4 * up, -0.66] if not grand else [t * 0.7, 1.15 + 0.5 * up, -0.42]))
            nn = unit3(np.cross(np.cross(d, [0, 0.4, 1.0]), d) * -1 + np.array([t * 0.6, 0, 0]))
            col, tip_ = (("#7a3a18", "#36180e") if not grand else (("#0f4a44", "#0a2230") if i % 3 else ("#1c6a54", "#123a4a")))
            seg = []
            # curl over like a sickle: a blade bent along an arc
            K = len(us)
            ang = (0.5 if not grand else 1.75) * (0.7 + 0.5 * up)
            q = root + np.array([t * 0.03, 0, 0])
            P_, N_, C_, A_, B_ = [], [], [], [], []
            side = unit3(np.cross(d, nn))
            for j, u in enumerate(us):
                if j:
                    du = us[j] - us[j - 1]
                    a = ang * ((us[j] + us[j - 1]) / 2) ** (1.0 if not grand else 1.7)
                    dd = d * math.cos(a) + unit3(np.array([t * 0.2, -0.9, -0.55]) - d * np.dot([t * 0.2, -0.9, -0.55], d)) * math.sin(a)
                    dd = unit3(dd)
                    q = q + dd * L * du
                    side = unit3(np.cross(dd, np.array([0, 0.25, 1.0]) if abs(t) < 2 else nn))
                    nj = unit3(np.cross(side, dd))
                else:
                    nj = nn
                for v in (-1, 0, 1):
                    W_ = (0.05 if not grand else 0.056) * wd[j]
                    # each vane tilts back so the tail reads from the side as well as from behind
                    P_.append(q + side * v * W_ * 0.5 + nj * abs(v) * W_ * 0.28)
                    N_.append(unit3(nj * -1 + side * v * 0.6))
                    k_ = min(1, u * 0.9 + abs(v) * 0.15)
                    C_.append(c(col) * (1 - k_) + c(tip_) * k_)
                    A_.append(0.7 + 0.3 * u)
                    B_.append([u, v * 0.98, 0.3])
            f = []
            for j in range(K - 1):
                for v in range(2):
                    a, b, e, g = j * 3 + v, j * 3 + v + 1, j * 3 + v + 3, j * 3 + v + 4
                    f += [(a, b, e), (b, g, e)]
            tb = [min(4, int(u * 4.4)) for u in us for _ in range(3)]
            out.append(dict(p=np.array(P_), n=np.array(N_), f=np.array(f), rgb=np.array(C_), ao=np.array(A_), fur=np.zeros(K * 3), comb=np.array(B_), kind=np.full(K * 3, 7),
                            bi=np.array([[names.index(f"tail{b}"), 0, 0, 0] for b in tb]), bw=np.tile([1.0, 0, 0, 0], (K * 3, 1))))
        return out
    return S, paint, dict(eyes=eyes, lid=("#e8b84a", "#b8463a", "#a8342c")[stage], coat=0.046, strand=1.15 if baby else 1.05, curl=0, **(dict(spread=SPREAD, ease=0.03) if baby else dict(plume=1))), quills


def unit3(a):
    return np.asarray(a, float) / max(1e-9, np.linalg.norm(a))


KINDS = {"sheep": sheep, "monkey": monkey, "chicken": chicken}


def make(kind, stage, skin=28000, coat=9000):
    S, paint, info, *more = KINDS[kind](stage)
    ease = info.pop("ease", 0)
    for s in S.bare:
        s.tag = s.tag or "bare"
    if "spread" in info:
        S.lift(info["spread"])
    if "gape" in info:
        S.drop_jaw(info.pop("gape"))
    tress, skin, coat = info.pop("tress", None), info.pop("skin", skin), info.pop("shell", coat)
    plume = "plume" in info
    meshes, locks = [], None
    body = S.shapes
    for i, tris in enumerate((22000 if plume else skin, coat)):
        S.shapes = body if i == 0 else [s for s in body if not s.tag]
        p, f, n = S.surface(tris)[0]
        bi, bw = S.weights(p, f=f if ease else None, ease=ease)
        ao = S.occlusion(p, n)
        arm = p
        laid = p
        if S.angle:
            arm = S.as_arm(p)
        if S.angle or S.gape:
            p, n = S.rest(p, n, bi, bw)
        P = Paint(p, n)
        P.arm, P.laid, P.bones, P.bi, P.bw = arm, laid, list(S.joints), bi, bw
        P.coat = i == 1
        paint(P, p, n)
        P.comb /= np.maximum(1, np.linalg.norm(P.comb, axis=1, keepdims=True))
        fur = np.clip(P.fur / 2, 0, 1)
        m = dict(p=p, n=n, f=f, bi=bi, bw=bw, rgb=np.clip(P.rgb, 0, 1), ao=1 - (1 - ao) * P.soft, fur=fur, comb=P.comb, kind=P.kind)
        if meshes:  # the shell only covers what grows hair
            f = f[(fur[f] > 0.02).any(1)]
            idx, inv = np.unique(f, return_inverse=True)
            m = {k: (inv.reshape(f.shape) if k == "f" else a[idx]) for k, a in m.items()}
        elif plume:
            tone = m["rgb"].copy()
            m["comb"] = P.comb
            down = PL.cover(S, m, P.quill, P.tip, P.slim)
            m["rgb"] = np.where((P.quill > 0.012)[:, None], m["rgb"] * 0.55, tone)
            m = PL.join(m, down, *more[0](S, None))
            print(f"  {len(down['f']) // 16} body feathers")
        if i == 0 and tress is not None:
            S.shapes = S.still or body
            locks = hair.grow(S, m, P, **tress)
            print(f"  {len(locks['curve'])} locks")
        meshes.append(m)
    S.shapes = body
    mesh = meshes[0]
    p = mesh["p"]
    names = list(S.joints)
    rig = dict(bones=[[b, names.index(par) if par else -1, *[round(float(x), 4) for x in at]] for b, (at, par) in S.joints.items()],
               top=round(float(p[:, 1].max() if not plume else S.joints['head'][0][1] + 0.12), 3), **{k: v for k, v in info.items()})
    rig["eyes"]["at"] = [round(float(x), 4) for x in rig["eyes"]["at"]]
    return meshes, locks, rig


def build(name):
    (mesh, coat), locks, rig = make(name[:-1], int(name[-1]))
    data = pack(mesh, coat, locks)
    open(os.path.join(OUT, name + ".bin"), "wb").write(data)
    print(f"{name}: {len(mesh['p'])} points, {len(mesh['f'])} triangles, {len(data) // 1024} KB", flush=True)
    if "--preview" in sys.argv:
        from preview import preview
        preview(mesh, rig, os.path.join(ROOT, "shots", f"creature-{name}.png"))
    return name, rig


def main():
    from multiprocessing import Pool
    os.makedirs(OUT, exist_ok=True)
    args = [a for a in sys.argv[1:] if not a.startswith("--")] or [f"{k}{s}" for k in KINDS for s in range(3)]
    with Pool(min(4, len(args), os.cpu_count() or 1)) as pool:
        made = pool.map(build, args, chunksize=1)
    path = os.path.join(OUT, "rig.json")
    rigs = json.load(open(path)) if os.path.exists(path) else {}
    rigs.update(made)
    json.dump(dict(sorted(rigs.items())), open(path, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main()
