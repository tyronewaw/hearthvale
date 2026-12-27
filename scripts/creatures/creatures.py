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
import plumage as PL  # noqa: E402
from sculpt import Paint, Sculpt, d_ball, d_limb, pack, rot  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
OUT = os.path.join(ROOT, "src", "assets", "creatures")


def lerp(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def add(a, b):
    return tuple(x + y for x, y in zip(a, b))


class Body:
    """Proportions shared by all three: a skeleton to hang the clay on."""

    def __init__(self, S: Sculpt, *, hip, knee, ankle, toe, spine, chest, neck, head, shoulder, elbow, wrist, hand, tail, pelvis=None, jaw=(0, -0.02, 0.02)):
        S.joint("hips", pelvis or (0, hip[1] + 0.02, 0))
        S.joint("spine", spine, "hips")
        S.joint("chest", chest, "spine")
        S.joint("neck", neck, "chest")
        S.joint("head", head, "neck")
        S.joint("jaw", add(head, jaw), "head")
        S.joint("clav", (shoulder[0] * 0.35, shoulder[1], shoulder[2]), "chest", sym=True)
        S.joint("arm", shoulder, "clav", sym=True)
        S.joint("fore", elbow, "arm", sym=True)
        S.joint("hand", wrist, "fore", sym=True)
        S.joint("fing", hand, "hand", sym=True)
        S.joint("thigh", hip, "hips", sym=True)
        S.joint("shin", knee, "thigh", sym=True)
        S.joint("foot", ankle, "shin", sym=True)
        S.joint("toes", toe, "foot", sym=True)
        par = "hips"
        for i, t in enumerate(tail):
            S.joint(f"tail{i}", t, par)
            par = f"tail{i}"
        S.joint("ear", add(head, (0.05, 0.05, 0)), "head", sym=True)


def fingers(S, wrist, hand, tip, r, n, spread, thumb, k=0.012):
    """n fingers fanning from the hand joint towards `tip`, and a thumb."""
    w, h, t = map(np.array, (wrist, hand, tip))
    d = t - h
    fwd = np.array([0.12, 0, 1.0])  # across the knuckles: front to back of the hand
    fwd /= np.linalg.norm(fwd)
    out = np.cross(fwd, d / np.linalg.norm(d))
    for i in range(n):
        u = (i - (n - 1) / 2)
        ln = 1 - 0.10 * abs(u - 0.2)
        a = h + fwd * u * spread
        m = a + d * 0.52 * ln + fwd * u * spread * 0.18 + out * 0.004
        b = a + d * 1.0 * ln + fwd * u * spread * 0.2 - out * 0.35 * np.linalg.norm(d) * 0.35
        S.limb(a, m, r, r * 0.94, "fing", k, sym=True)
        S.limb(m, b, r * 0.96, r * 0.78, "fing", 0.006, sym=True)
    a = w * 0.55 + h * 0.45 + fwd * spread * 1.0
    m = a + np.array(thumb) * 0.55
    b = a + np.array(thumb)
    S.limb(a, m, r * 1.15, r * 1.05, "hand", k, sym=True)
    S.limb(m, b, r * 1.05, r * 0.82, "hand", 0.006, sym=True)


def curve(pts, t):
    """A smooth (Catmull-Rom) curve through pts, t from 0 to len(pts) - 1."""
    q = [np.array(p, float) for p in pts]
    q = [2 * q[0] - q[1]] + q + [2 * q[-1] - q[-2]]
    i = min(int(t), len(pts) - 2)
    u = t - i
    a, b, c, d = q[i:i + 4]
    return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3)


def whip(S, pts, radii, bones, k=0.03, step=0.25):
    """A smooth tail through pts."""
    for j in range(int((len(pts) - 1) / step)):
        a, b = j * step, (j + 1) * step
        S.limb(curve(pts, a), curve(pts, b), np.interp(a, range(len(radii)), radii), np.interp(b, range(len(radii)), radii), bones[int(a)], k if j == 0 else 0.006)


# ------------------------------------------------------------------ the ape

def monkey(stage):
    S = Sculpt()
    baby, grand = stage == 0, stage == 2
    hs = [1.42, 1.0, 0.98][stage]      # head
    m = [0.86, 1.0, 1.17][stage]       # muscle
    w = [0.86, 1.0, 1.14][stage]       # breadth of the shoulders
    if baby:
        J = dict(hip=(0.062, 0.285, 0), knee=(0.088, 0.165, 0.032), ankle=(0.092, 0.05, -0.008), toe=(0.1, 0.02, 0.075),
                 spine=(0, 0.375, -0.004), chest=(0, 0.46, -0.008), neck=(0, 0.565, 0.0), head=(0, 0.63, 0.02),
                 shoulder=(0.105, 0.525, -0.005), elbow=(0.185, 0.4, -0.015), wrist=(0.245, 0.29, 0.012), hand=(0.262, 0.245, 0.024))
        tip = (0.274, 0.192, 0.04)
    else:
        sx = 0.142 * w
        J = dict(hip=(0.076, 0.37, 0), knee=(0.112, 0.21, 0.04), ankle=(0.112, 0.055, -0.012), toe=(0.124, 0.022, 0.085),
                 spine=(0, 0.475, -0.004), chest=(0, 0.585, -0.014), neck=(0, 0.712, 0.0), head=(0, 0.77, 0.035),
                 shoulder=(sx, 0.665, -0.012), elbow=(sx + 0.105, 0.492, -0.03), wrist=(sx + 0.178, 0.335, 0.006), hand=(sx + 0.197, 0.278, 0.022))
        tip = (sx + 0.208, 0.205, 0.044)
    tl = [0.8, 1.0, 1.1][stage]
    ty, tz = J["hip"][1], -0.085 * m
    tail = [(0, ty, tz), (0, ty + 0.02 * tl, tz - 0.09 * tl), (0, ty + 0.09 * tl, tz - 0.16 * tl), (0, ty + 0.19 * tl, tz - 0.18 * tl), (0, ty + 0.28 * tl, tz - 0.14 * tl)]
    B = Body(S, tail=tail, jaw=(0, -0.012 * hs, 0.03 * hs), **J)
    hp, sp, ch, nk, hd = J["hip"], J["spine"], J["chest"], J["neck"], J["head"]
    sh, el, wr, ha = J["shoulder"], J["elbow"], J["wrist"], J["hand"]
    kn, an, to = J["knee"], J["ankle"], J["toe"]
    H = lambda x, y, z: (hd[0] + x * hs, hd[1] + y * hs, hd[2] + z * hs)
    R = lambda *r: tuple(x * hs for x in r)

    # trunk: pelvis, a soft belly, a deep barrel chest
    S.ball((0, hp[1] + 0.02, -0.005), (0.108 * m, 0.08 * m, 0.09 * m), "hips", 0.05)
    bz = 0.022 if not grand else 0.03
    S.ball((0, sp[1] - 0.01, bz), ((0.118 if baby else 0.112) * m, 0.105, 0.105 * m), "spine", 0.06)
    S.ball((0, ch[1] + 0.005, -0.004), (0.138 * m * (0.93 if baby else 1), 0.125 * (0.8 if baby else 1), 0.108 * m), "chest", 0.06)
    S.ball((0, ch[1] + 0.045, -0.045), (0.12 * w, 0.085, 0.065 * m), "chest", 0.05)  # upper back
    if not baby:
        for y, x, r in ((0.046, 0.066, (0.08, 0.056, 0.03)),):  # chest slabs, with a groove between
            S.ball((x * m, ch[1] + y, 0.076 * m), tuple(q * m for q in r), "chest", 0.045, sym=True, turn=(0.1, 0.32, -0.25))
        S.ball((0.1 * m, ch[1] - 0.03, -0.03), (0.05 * m, 0.1, 0.055 * m), "chest", 0.035, sym=True, turn=(0, 0, 0.22))  # flanks
    # neck and the slope of the shoulders
    S.limb((0, ch[1] + 0.07, -0.02), (0, hd[1] - 0.005, hd[2] - 0.012 * hs), 0.075 * m * (0.8 if baby else 1), 0.062 * hs * (0.85 if baby else 1), "neck", 0.045)
    S.limb((0.025, nk[1] + 0.02, -0.03), (sh[0] * 0.92, sh[1] + 0.022, -0.02), 0.045 * m, 0.036 * m, "clav", 0.05, sym=True)
    # arms: round shoulders, upper arm, a heavy forearm tapering to the wrist
    ua = 0.047 * m * (0.92 if baby else 1)
    S.ball(add(sh, (0.012, -0.012, 0)), (0.06 * m * (0.86 if baby else 1), 0.066 * m * (0.86 if baby else 1), 0.06 * m * (0.86 if baby else 1)), "arm", 0.035, sym=True, turn=(0, 0, 0.5))
    S.limb(sh, el, ua * 0.98, ua * 0.8, "arm", 0.03, sym=True)
    if not baby:
        S.ball(lerp(sh, el, 0.52), (ua * 0.72, 0.066, ua * 0.8), "arm", 0.018, sym=True, turn=(0.15, 0, 0.54))
        S.ball(add(lerp(sh, el, 0.5), (0.002, 0.004, -0.02 * m)), (ua * 0.62, 0.07, ua * 0.7), "arm", 0.018, sym=True, turn=(0, 0, 0.54))
    S.ball(lerp(el, wr, 0.3), (0.047 * m, 0.082 * (0.72 if baby else 1), 0.05 * m), "fore", 0.028, sym=True, turn=(-0.2, 0, 0.42))
    S.limb(el, wr, 0.038 * m, 0.029 * m, "fore", 0.025, sym=True)
    # hands
    r = 0.0148 * (0.95 if baby else 1.06 if not grand else 1.2)
    S.ball(lerp(wr, ha, 0.62), (0.021 * m, 0.038 * (0.85 if baby else 1), 0.036 * m), "hand", 0.022, sym=True, turn=(-0.2, 0.1, 0.3))
    fingers(S, wr, ha, tip, r, 4, r * 1.72, (-0.012, -0.046, 0.034) if not baby else (-0.01, -0.034, 0.026))
    # legs: a big thigh, a bent knee, a calf
    S.ball(add(hp, (0.012, -0.02, -0.018)), (0.072 * m, 0.082 * m, 0.082 * m), "thigh", 0.045, sym=True)
    S.limb(add(hp, (0.01, -0.01, 0.005)), kn, 0.066 * m, 0.046 * m, "thigh", 0.035, sym=True)
    S.limb(kn, an, 0.043 * m, 0.03 * m, "shin", 0.025, sym=True)
    S.ball(add(lerp(kn, an, 0.3), (0.004, 0, -0.016)), (0.036 * m, 0.058 * (0.72 if baby else 1), 0.036 * m), "shin", 0.025, sym=True)
    # feet, with a grasping big toe
    S.ball((an[0] + 0.004, 0.026, 0.018), (0.036 * m, 0.028, 0.062), "foot", 0.022, sym=True, turn=(0, 0.1, 0))
    S.ball((an[0], 0.027, -0.03), (0.027 * m, 0.026, 0.028), "foot", 0.02, sym=True)
    for i in range(4):
        x = to[0] - 0.013 + i * 0.0165 * m
        z = to[2] + 0.018 - abs(i - 0.7) * 0.007
        S.limb((x, 0.022, to[2] - 0.02), (x + 0.003, 0.0155, z), 0.0135 * m, 0.0112 * m, "toes", 0.008, sym=True)
    S.limb((an[0] - 0.024 * m, 0.022, 0.03), (an[0] - 0.05 * m, 0.0165, 0.066), 0.0165 * m, 0.0135 * m, "foot", 0.014, sym=True)
    # tail
    rr = [0.026, 0.023, 0.0205, 0.0185, 0.017, 0.0165]
    end = add(tail[-1], (0, 0.055 * tl, 0.055 * tl))
    pts = [(0, ty, tz + 0.04)] + tail[1:] + [end]
    whip(S, pts, rr, [f"tail{min(i, 4)}" for i in range(5)])

    # ---- the head: a domed skull, a heavy brow, a deep muzzle ----
    S.ball(H(0, 0.062, -0.012), R(0.092, 0.088, 0.098), "head", 0.03)
    S.ball(H(0, 0.02, 0.0), R(0.086, 0.07, 0.086), "head", 0.03)
    # muzzle: a wide upper lip over a strong chin
    S.ball(H(0, -0.004, 0.092) if not baby else H(0, -0.008, 0.084), R(0.06, 0.044, 0.06) if not baby else R(0.044, 0.03, 0.04), "head", 0.032)
    S.ball(H(0, -0.036, 0.074), R(0.05, 0.03, 0.05) if not baby else R(0.042, 0.025, 0.042), "jaw", 0.012)
    S.ball(H(0, -0.026, 0.03), R(0.07, 0.036, 0.06), "jaw", 0.03)
    S.ball(H(0.052, 0.008, 0.052), R(0.034, 0.03, 0.034), "head", 0.03, sym=True)   # cheekbones
    # brow ridge
    by, bz2, br = (0.068, 0.076, 0.0115) if baby else (0.058, 0.096, 0.0215) if not grand else (0.058, 0.1, 0.0245)
    S.path([H(0.004, by - 0.004, bz2 + 0.004), H(0.036, by + 0.007, bz2 - 0.006), H(0.068, by - 0.004, bz2 - 0.036)] if not baby else [H(0.012, by + 0.004, bz2 + 0.004), H(0.034, by + 0.003, bz2 + 0.0), H(0.062, by - 0.012, bz2 - 0.024)], [br * hs, br * hs, br * 0.7 * hs], "head", 0.026, sym=True)
    S.limb(H(0, 0.052, 0.09) if not baby else H(0, 0.04, 0.078), H(0, 0.02, 0.118) if not baby else H(0, 0.014, 0.1), 0.0145 * hs if not baby else 0.017 * hs, 0.0135 * hs, "head", 0.022 if not baby else 0.035)  # bridge of the nose
    # eye sockets
    ex, ey, ez, er = (0.0365, 0.033, 0.0775, 0.0205) if baby else (0.0315, 0.035, 0.0855, 0.0152)
    S.ball(H(ex, ey, ez + 0.012), R(er * 1.18, er * 1.02, er * 1.0), "head", 0.012, "-", sym=True)
    S.ball(H(ex + 0.002, ey - er * 1.22, ez - 0.004), R(er * 1.05, er * 0.42, er * 0.62), "head", 0.009, sym=True, turn=(0.25, 0.45, 0))  # lower lids
    # nose: broad wings, nostrils opening forwards
    nn_, nz_ = (1.0, 0.139) if not baby else (0.78, 0.117)
    S.ball(H(0, 0.012 * nn_, nz_), R(0.0135 * nn_, 0.0105 * nn_, 0.0125), "head", 0.012)
    S.ball(H(0.0145 * nn_, 0.0085 * nn_, nz_ - 0.005), R(0.0118 * nn_, 0.0092 * nn_, 0.0105), "head", 0.009, sym=True)
    S.ball(H(0.0112 * nn_, 0.0062 * nn_, nz_ + 0.0065), R(0.0056 * nn_, 0.0042 * nn_, 0.0075), "head", 0.004, "-", sym=True, turn=(0, 0, -0.35))
    # lips, and the line between them
    S.path([H(0, -0.0225, 0.138 if not baby else 0.114), H(0.026 if not baby else 0.02, -0.0215, 0.13 if not baby else 0.108), H(0.05 if not baby else 0.036, -0.013, 0.1 if not baby else 0.09)], [(0.0088 if not baby else 0.0066) * hs, (0.0086 if not baby else 0.006) * hs, 0.005 * hs], "head", 0.012, sym=True)
    S.path([H(0, -0.0395, 0.128 if not baby else 0.106), H(0.024 if not baby else 0.018, -0.0385, 0.12 if not baby else 0.1), H(0.047 if not baby else 0.034, -0.021 if not baby else -0.027, 0.094 if not baby else 0.084)], [(0.0088 if not baby else 0.0068) * hs, (0.0082 if not baby else 0.006) * hs, 0.004 * hs], "jaw", 0.012, sym=True)
    mouth = [H(0, -0.0318, 0.15), H(0.03, -0.0302, 0.137), H(0.056, -0.0165, 0.1), H(0.064, -0.008, 0.08)] if not baby else [H(0, -0.0315, 0.13), H(0.018, -0.0305, 0.12), H(0.034, -0.0235, 0.098), H(0.043, -0.0125, 0.08)]
    S.path(mouth, [0.0034 * hs, 0.0034 * hs, 0.0032 * hs, 0.001 * hs], "head", 0.004, "-", sym=True)
    # ears: a cupped shell
    ea = H(0.094 if not baby else 0.1, 0.03, -0.012)
    esz = 1.28 if baby else 1.0
    S.ball(ea, R(0.014 * esz, 0.034 * esz, 0.026 * esz), "ear", 0.012, sym=True, turn=(0.15, -0.35, 0.12))
    S.ball(add(ea, R(0.011, 0.0, 0.007)), R(0.009 * esz, 0.023 * esz, 0.0165 * esz), "ear", 0.007, "-", sym=True, turn=(0.15, -0.35, 0.12))
    if grand:  # the high crown and cheek pads of an old silverback
        S.ball(H(0, 0.142, -0.03), R(0.05, 0.046, 0.07), "head", 0.05, turn=(-0.35, 0, 0))
        S.path([H(0, -0.05, 0.075), H(0, -0.085, 0.07), H(0, -0.118, 0.05)], [0.03 * hs, 0.022 * hs, 0.007 * hs], "jaw", 0.022)  # the beard's own shape, for the hair to lie on
        S.path([H(0.05, -0.02, 0.055), H(0.045, -0.062, 0.055), H(0.025, -0.09, 0.055)], [0.018 * hs, 0.018 * hs, 0.01 * hs], "jaw", 0.02, sym=True)

    eyes = dict(at=H(ex, ey, ez), r=er * hs, turn=0.16, tilt=0.0, iris="#8a4f1c" if not grand else "#9a6a24", iris2="#d79a48", scale=0.94 if baby else 0.7, white="#efe2cc")

    def paint(P: Paint, p, n):
        F, F2, SK, SK2 = (("#b9713a", "#8a4c26", "#f0c09a", "#dc9c7c"), ("#9c5a2c", "#673618", "#dca888", "#bd8268"), ("#75584a", "#523a30", "#b98a76", "#93695a"))[stage]
        SK3 = ("#c07a68", "#8a5148", "#4c322c")[stage]
        P.colour(1, F)
        P.hair(1, [0.5, 0.42, 0.5][stage])
        P.gloss[:] = 0.16
        P.colour(P.noise(9, 1) * 0.55, F2)
        P.lie(1, (0, -0.85, -0.18))
        limbs = np.abs(p[:, 0]) > J["shoulder"][0] * 1.05
        P.lie(limbs * 1.0, np.stack([np.sign(p[:, 0]) * 0.4, np.full(len(p), -0.75), np.full(len(p), -0.35)], 1))
        # a darker back, crown and forearms
        P.colour(P.mask(p[:, 2] + 0.03, 0.05) * 0.55, F2)
        P.colour(P.limb(el, wr, 0.075, 0.05, 0.03, sym=True) * 0.45, F2)
        P.hair(P.limb(lerp(el, wr, 0.1), wr, 0.08, 0.05, 0.03, sym=True), [0.6, 0.72, 0.95][stage])
        P.hair(P.ball((0, sh[1] + 0.02, -0.05), (0.21 * w, 0.075, 0.075), 0.03), [0.6, 0.85, 1.25][stage])
        if grand:  # the silver saddle
            silver = P.ball((0, sp[1] + 0.03, -0.1), (0.15, 0.13, 0.085), 0.045)
            P.colour(silver, "#b9b2a6")
            P.colour(P.limb((0, ch[1], -0.12), (0, nk[1], -0.1), 0.1, 0.06, 0.05) * 0.5, "#a39a8d")
        # bare skin: the chest, belly line, face, ears, hands and feet
        front = P.mask(-n[:, 2] + 0.25, 0.25)
        cs = np.maximum(P.ball((0, ch[1] + 0.03, 0.11), (0.115 * m, 0.075, 0.07), 0.022), P.ball((0, sp[1] + 0.01, 0.13), (0.07 * m, 0.1, 0.06), 0.03)) * front if not baby else P.ball((0, sp[1] + 0.02, 0.11), (0.09, 0.13, 0.06), 0.03) * front
        P.colour(cs * 0.95, SK)
        P.hair(cs, 0.0)
        z = (p - A3(hd)) / hs
        face = P.mask(d_ball(z, np.array([0, 0.012, 0.115]), np.array([0.068, 0.068, 0.075])), 0.01)
        face = np.maximum(face, P.ball(H(0.03, 0.044, 0.09), R(0.036, 0.03, 0.04), 0.01 * hs, sym=True))
        P.colour(face, SK)
        P.hair(face, 0.0)
        P.lie(P.ball(H(0, 0.05, 0), R(0.16, 0.16, 0.13), 0.02) * (1 - face), np.stack([np.sign(z[:, 0]) * np.minimum(1, np.abs(z[:, 0]) * 14) * 0.6, 0.35 - np.clip(-z[:, 1] * 12, 0, 1), np.full(len(p), -0.75)], 1))
        P.hair(P.ball(H(0, 0.13, -0.03), R(0.07, 0.06, 0.09), 0.02), [1.3, 0.75, 1.0][stage])
        P.hair(P.ball(H(0.08, -0.025, 0.015), R(0.03, 0.045, 0.04), 0.015, sym=True) * (1 - face), [0.6, 0.95, 1.4][stage])
        P.colour(P.ball(H(0, -0.002, 0.13), R(0.055, 0.034, 0.04), 0.014) * 0.45, SK2)
        P.colour(P.ball(H(ex, ey, ez + 0.004), R(er * 1.9, er * 1.5, 0.03), 0.008, sym=True) * 0.75, SK2)
        P.colour(P.ball(H(0, 0.01, 0.14), R(0.026, 0.017, 0.022) if not baby else R(0.018, 0.012, 0.03), 0.01) * (0.8 if not baby else 0.6), SK3)  # nose
        P.colour(P.path(mouth[:3], 0.0125 * hs, 0.006) * 0.5, SK3)  # lips
        P.colour(P.noise(26, 5) * 0.28 * face, SK2)
        P.colour(P.path(mouth[:3], 0.0045 * hs, 0.003) * 0.85, "#3a1c18")
        P.colour(P.ball(H(0.0112 * nn_, 0.0062 * nn_, nz_ + 0.0065), R(0.006 * nn_, 0.0048 * nn_, 0.009), 0.002, sym=True) * 0.9, "#24110d")
        P.sheen(face, 0.42)
        er_ = P.ball(ea, R(0.02 * esz, 0.036 * esz, 0.028 * esz), 0.006, sym=True)
        P.colour(er_, SK2)
        P.hair(er_, 0.06)
        for a, b, r1, r2 in ((lerp(wr, ha, 0.45), tip, 0.034 * m, 0.06),):
            hm = P.limb(a, b, r1, r2, 0.012, sym=True)
            P.colour(hm, SK2)
            P.hair(hm, 0.0)
            P.sheen(hm, 0.35)
        ft = P.mask(p[:, 1] - 0.038, 0.012)
        P.colour(ft, SK2)
        P.hair(ft, 0.0)
        if grand:
            beard = np.maximum.reduce([P.path([H(0, -0.052, 0.08), H(0, -0.085, 0.07), H(0, -0.125, 0.05)], 0.036 * hs, 0.012), P.path([H(0.056, -0.012, 0.052), H(0.05, -0.062, 0.055), H(0.025, -0.095, 0.055)], 0.026 * hs, 0.012)]) * P.mask(p[:, 1] - H(0, -0.047, 0)[1] - np.abs(z[:, 0]) * 0.55 * hs, 0.007)
            P.colour(beard, "#d8d0c2")
            P.colour(beard * P.noise(18, 6) * 0.5, "#a59b8d")
            P.hair(beard, 0.85)
            P.lie(beard, (0, -1, 0.05))
            brow = P.path([H(0.02, 0.071, 0.104), H(0.044, 0.078, 0.09), H(0.07, 0.068, 0.058)], 0.0085 * hs, 0.006)
            P.colour(brow * 0.8, "#b9b0a2")
            P.hair(brow, 0.4)
        P.made(P.fur < 0.05, "skin")
    return S, paint, dict(eyes=eyes, lid=("#c98c6c", "#a87058", "#6e4a3e")[stage], coat=[0.062, 0.068, 0.076][stage], strand=1.0)


def A3(t):
    return np.array(t, float)


# a stroke along a line, both sides of the face
def _path(self, pts, r, soft):
    w = 0
    for i in range(len(pts) - 1):
        w = np.maximum(w, self.limb(pts[i], pts[i + 1], r, r, soft, sym=True))
    return w


Paint.path = _path

# ------------------------------------------------------------------ the ram

def sheep(stage):
    S = Sculpt()
    baby, grand = stage == 0, stage == 2
    hs = [1.32, 1.0, 1.0][stage]
    m = [0.86, 1.0, 1.15][stage]
    w = [0.86, 1.0, 1.13][stage]
    if baby:
        J = dict(hip=(0.064, 0.3, 0), knee=(0.082, 0.2, 0.038), ankle=(0.082, 0.108, -0.034), toe=(0.085, 0.034, 0.002),
                 spine=(0, 0.38, -0.004), chest=(0, 0.465, -0.006), neck=(0, 0.565, 0.0), head=(0, 0.635, 0.025),
                 shoulder=(0.105, 0.52, -0.005), elbow=(0.178, 0.408, -0.015), wrist=(0.228, 0.305, 0.014), hand=(0.24, 0.265, 0.024))
        tip = (0.246, 0.215, 0.036)
    else:
        sx = 0.146 * w
        J = dict(hip=(0.08, 0.4, 0), knee=(0.108, 0.268, 0.058), ankle=(0.108, 0.14, -0.05), toe=(0.112, 0.042, 0.0),
                 spine=(0, 0.495, -0.004), chest=(0, 0.605, -0.012), neck=(0, 0.735, 0.004), head=(0, 0.805, 0.04),
                 shoulder=(sx, 0.685, -0.012), elbow=(sx + 0.1, 0.525, -0.03), wrist=(sx + 0.165, 0.38, 0.008), hand=(sx + 0.18, 0.325, 0.022))
        tip = (sx + 0.188, 0.253, 0.04)
    hp, sp, ch, nk, hd = J["hip"], J["spine"], J["chest"], J["neck"], J["head"]
    sh, el, wr, ha = J["shoulder"], J["elbow"], J["wrist"], J["hand"]
    kn, an, to = J["knee"], J["ankle"], J["toe"]
    tz, tl = -0.085 * m, [0.7, 0.8, 0.9][stage]
    tail = [(0, hp[1] + 0.02, tz), (0, hp[1], tz - 0.035 * tl), (0, hp[1] - 0.035 * tl, tz - 0.06 * tl), (0, hp[1] - 0.075 * tl, tz - 0.07 * tl), (0, hp[1] - 0.11 * tl, tz - 0.065 * tl)]
    Body(S, tail=tail, jaw=(0, -0.01 * hs, 0.03 * hs), **J)
    H = lambda x, y, z: (hd[0] + x * hs, hd[1] + y * hs, hd[2] + z * hs)
    R = lambda *r: tuple(x * hs for x in r)

    # trunk: a stout barrel under the fleece
    S.ball((0, hp[1] + 0.02, -0.005), (0.112 * m, 0.082 * m, 0.095 * m), "hips", 0.05)
    S.ball((0, sp[1] - 0.005, 0.018), (0.12 * m, 0.105, 0.112 * m), "spine", 0.06)
    S.ball((0, ch[1] + 0.01, 0.0), (0.138 * m, 0.118 * (0.82 if baby else 1), 0.115 * m), "chest", 0.06)
    S.ball((0, ch[1] + 0.05, -0.04), (0.122 * w, 0.085 * (0.8 if baby else 1), 0.075 * m), "chest", 0.05)
    S.limb((0, ch[1] + 0.07, -0.012), (0, hd[1] + 0.005, hd[2] - 0.02 * hs), 0.082 * m * (0.8 if baby else 1), 0.062 * hs * (0.88 if baby else 1), "neck", 0.045)
    S.limb((0.025, nk[1] + 0.01, -0.03), (sh[0] * 0.92, sh[1] + 0.02, -0.02), 0.045 * m, 0.038 * m, "clav", 0.05, sym=True)
    # arms
    ua = 0.046 * m * (0.92 if baby else 1)
    S.ball(add(sh, (0.01, -0.012, 0)), tuple(q * m * (0.86 if baby else 1) for q in (0.06, 0.066, 0.06)), "arm", 0.035, sym=True, turn=(0, 0, 0.5))
    S.limb(sh, el, ua, ua * 0.8, "arm", 0.03, sym=True)
    if not baby:
        S.ball(lerp(sh, el, 0.52), (ua * 0.72, 0.062, ua * 0.82), "arm", 0.018, sym=True, turn=(0.15, 0, 0.54))
    S.ball(lerp(el, wr, 0.3), (0.043 * m, 0.072 * (0.72 if baby else 1), 0.046 * m), "fore", 0.026, sym=True, turn=(-0.2, 0, 0.42))
    S.limb(el, wr, 0.036 * m, 0.0275 * m, "fore", 0.025, sym=True)
    # hands: two broad hoofed fingers and a thumb
    r = 0.0185 * [0.86, 1.0, 1.18][stage]
    S.ball(lerp(wr, ha, 0.62), (0.023 * m, 0.036 * (0.85 if baby else 1), 0.035 * m), "hand", 0.022, sym=True, turn=(-0.2, 0.1, 0.3))
    fingers(S, wr, ha, tip, r, 3, r * 1.5, (-0.012, -0.042, 0.032) if not baby else (-0.01, -0.03, 0.024))
    # legs that stand on their toes
    S.ball(add(hp, (0.012, -0.02, -0.014)), (0.078 * m, 0.09 * m * (0.85 if baby else 1), 0.09 * m), "thigh", 0.045, sym=True)
    S.limb(add(hp, (0.01, -0.01, 0.005)), kn, 0.07 * m, 0.045 * m, "thigh", 0.035, sym=True)
    S.limb(kn, an, 0.042 * m, 0.024 * m, "shin", 0.024, sym=True)
    S.ball(add(lerp(kn, an, 0.28), (0, 0, -0.012)), (0.034 * m, 0.05 * (0.72 if baby else 1), 0.036 * m), "shin", 0.024, sym=True, turn=(0.7, 0, 0))
    S.ball(add(an, (0, 0, -0.006)), (0.024 * m, 0.026 * m, 0.026 * m), "foot", 0.014, sym=True)
    S.limb(an, to, 0.023 * m, 0.024 * m, "foot", 0.012, sym=True)
    S.ball(add(to, (0, 0.006, -0.002)), (0.03 * m, 0.02, 0.03 * m), "foot", 0.012, sym=True)  # fetlock
    hx, hz = to[0], to[2] + 0.02
    for s in (-1, 1):  # cloven hoof
        S.limb((hx + s * 0.013 * m, 0.036, hz - 0.012), (hx + s * 0.017 * m, 0.0165, hz + 0.024 * m), 0.0175 * m, 0.0165 * m, "toes", 0.004, sym=True)
        S.ball((hx + s * 0.016 * m, 0.013, hz + 0.004), (0.0175 * m, 0.013, 0.03 * m), "toes", 0.006, sym=True)
    whip(S, [(0, hp[1] + 0.025, tz + 0.04)] + tail[1:], [0.03, 0.03, 0.034, 0.036, 0.028], [f"tail{i}" for i in range(4)])

    # ---- the head: a wedge with a proud curved nose ----
    ml = 0.42 if baby else 1.0
    S.ball(H(0, 0.05, -0.012), R(0.082, 0.08, 0.086) if baby else R(0.078, 0.076, 0.086), "head", 0.03)
    S.limb(H(0, 0.052, 0.035), H(0, 0.012, 0.035 + 0.085 * ml), 0.054 * hs, 0.041 * hs, "head", 0.03)
    S.limb(H(0, 0.012, 0.035 + 0.085 * ml), H(0, -0.024, 0.045 + 0.118 * ml), 0.041 * hs, 0.0335 * hs, "head", 0.02)
    S.limb(H(0, -0.002, 0.02), H(0, -0.05, 0.04 + 0.098 * ml), 0.046 * hs, 0.0265 * hs, "jaw", 0.018)
    S.ball(H(0.034, 0.012, 0.045), R(0.034, 0.034, 0.042), "head", 0.025, sym=True)  # cheeks
    ex, ey, ez, er = (0.0515, 0.042, 0.0565, 0.0262) if baby else (0.0505, 0.05, 0.068, 0.0182)
    S.path([H(ex - 0.024, ey + er * 1.75, ez + 0.016), H(ex + 0.006, ey + er * 1.4, ez + 0.012), H(ex + 0.024, ey + er * 0.45, ez - 0.02)] if baby else [H(ex - 0.028, ey + er * 1.45, ez + 0.022), H(ex + 0.004, ey + er * 1.42, ez + 0.012), H(ex + 0.022, ey + er * 0.7, ez - 0.02)], [0.011 * hs, 0.0125 * hs, 0.009 * hs], "head", 0.018, sym=True)
    S.ball(H(ex + 0.007, ey, ez + 0.009), R(er * 1.1, er * 1.0, er * 1.1), "head", 0.01, "-", sym=True, turn=(0, 0.6, 0))
    S.ball(H(ex + 0.001, ey - er * 1.2, ez + 0.002), R(er * 1.1, er * 0.4, er * 0.7), "head", 0.009, sym=True, turn=(0.2, 0.75, 0))
    # nose pad, nostrils and lips
    nz = 0.075 + 0.118 * ml
    S.ball(H(0, -0.014, nz - 0.006), R(0.026, 0.017, 0.014), "head", 0.012)
    S.ball(H(0.017, -0.013, nz - 0.001), R(0.0105, 0.0095, 0.0095), "head", 0.007, sym=True)
    S.path([H(0.0085, -0.018, nz + 0.012), H(0.0165, -0.0105, nz + 0.009), H(0.0245, -0.0125, nz - 0.003)], [0.0028 * hs, 0.0042 * hs, 0.0022 * hs], "head", 0.003, "-", sym=True)
    S.limb(H(0, -0.024, nz + 0.012), H(0, -0.04, nz + 0.006), 0.0018 * hs, 0.0018 * hs, "head", 0.004, "-")
    S.path([H(0, -0.0415, nz + 0.004), H(0.02, -0.042, nz - 0.008), H(0.036, -0.034, nz - 0.045), H(0.046, -0.02, nz - 0.075)], [0.0034 * hs, 0.0034 * hs, 0.0032 * hs, 0.001], "head", 0.005, "-", sym=True)
    # ears, held out to the sides
    e0, e1 = H(0.066, 0.045, -0.02), H(0.15 if not baby else 0.158, 0.022 if not baby else 0.004, -0.03)
    ec = lerp(e0, e1, 0.55)
    S.limb(e0, lerp(e0, e1, 0.4), 0.014 * hs, 0.016 * hs, "ear", 0.014, sym=True)
    S.ball(ec, R(0.052, 0.0235, 0.011), "ear", 0.012, sym=True, turn=(0.35, 0.1, -0.24 if not baby else -0.42))
    S.ball(add(ec, R(0.006, 0.001, 0.0105)), R(0.038, 0.0145, 0.008), "ear", 0.006, "-", sym=True, turn=(0.35, 0.1, -0.24 if not baby else -0.42))
    # horns
    soft = len(S.shapes)
    horn = []
    if baby:
        horn = [(H(0.036, 0.105, 0.0), 0.0135 * hs), (H(0.042, 0.13, -0.006), 0.0105 * hs), (H(0.047, 0.146, -0.016), 0.005 * hs)]
    else:
        turns, n = (0.86, 60) if not grand else (1.42, 104)
        R0, r0 = (0.083, 0.031) if not grand else (0.098, 0.0385)
        for i in range(n + 1):
            t = i / n
            a = math.radians(62) + t * turns * 2 * math.pi
            rr = R0 * (1 - 0.42 * t)
            x = 0.05 + 0.02 * math.sin(min(1, t * 3) * math.pi / 2) + (0.085 if not grand else 0.12) * t ** 1.15
            ridge = 1 + 0.075 * math.sin(i * 2 * math.pi / 5) * (1 - t * 0.6)
            horn.append((H(x, 0.052 + rr * math.sin(a), -0.052 + rr * math.cos(a)), (r0 * (1 - t) ** 0.8 + 0.004) * ridge * hs))
    for i in range(len(horn) - 1):
        S.limb(horn[i][0], horn[i + 1][0], horn[i][1], horn[i + 1][1], "head", 0.008 if i == 0 else 0.004, sym=True)
    # a collar with a bell
    cy, cr = (nk[1] + 0.005, 0.088 * m) if not baby else (nk[1] - 0.004, 0.082)
    if not baby:
        ring = [(math.sin(a) * cr * 1.06, cy - 0.022 * math.cos(a) - 0.004, 0.012 + math.cos(a) * cr * 1.02) for a in np.linspace(0, 2 * math.pi, 25)]
        S.path(ring, [0.0125] * 25, "neck", 0.004)
        bell = (0, cy - 0.066, 0.02 + cr * 1.13)
        S.ball(bell, (0.027, 0.026, 0.027), "neck", 0.004)
        S.limb(add(bell, (0, -0.006, 0)), add(bell, (0, -0.026, 0)), 0.026, 0.033, "neck", 0.008)
        S.ball(add(bell, (0, 0.03, -0.004)), (0.008, 0.012, 0.008), "neck", 0.004)
        S.ball(add(bell, (0, -0.052, 0)), (0.05, 0.012, 0.05), "neck", 0.002, "-")
        S.ball(add(bell, (0, -0.045, 0)), 0.0105, "neck", 0.002)

    S.bare = S.shapes[soft:]  # wool grows on the sheep, not on its horns and bell
    eyes = dict(at=H(ex, ey, ez), r=er * hs, turn=0.62, tilt=-0.16 if baby else 0.0, iris="#b9842e" if not baby else "#4a2c18", iris2="#e8c169" if not baby else "#9a6436", scale=0.96 if baby else 0.7, white="#eadfcb", **({} if baby else dict(bar=1)))

    def paint(P: Paint, p, n):
        WO, WO2, FA, FA2, NO = (("#fbf0dc", "#ecd7b8", "#f0cfb4", "#dcae92", "#d98f86"), ("#f3e6cc", "#d9c19a", "#6b5245", "#4b3830", "#3a2b2d"), ("#ece3d2", "#c3b397", "#574538", "#3a2d27", "#2a2220"))[stage]
        HO, HO2 = (("#d8c09a", "#b89a70"), ("#cfae7c", "#8d6a43"), ("#b99a6c", "#6d5238"))[stage]
        P.colour(1, WO)
        P.colour(P.noise(7, 2) * 0.45, WO2)
        P.hair(1, [1.0, 1.1, 1.3][stage])
        P.lie(1, (0, -0.55, 0.0))
        P.made(1, "hide")
        z = (p - A3(hd)) / hs
        # the dark parts: short sleek hair on face, forearms and lower legs
        short = np.maximum.reduce([
            P.limb(lerp(el, wr, -0.02), wr, 0.066 * m, 0.045 * m, 0.012, sym=True), P.limb(wr, tip, 0.05 * m, 0.07, 0.01, sym=True),
            P.mask(p[:, 1] - lerp(kn, an, 0.3)[1], 0.018),
            P.mask(d_ball(z, np.array([0, 0.0, 0.1]), np.array([0.09, 0.094, 0.112])), 0.012),
            P.limb(e0, e1, 0.034 * hs, 0.04 * hs, 0.01, sym=True)])
        P.colour(short, FA)
        P.colour(short * P.noise(12, 4) * 0.6, FA2)
        P.hair(short, 0.17 if not baby else 0.2)
        P.lie(short, (0, -0.8, 0))
        muzzle = P.ball(H(0, 0, 0.1), R(0.1, 0.09, 0.12), 0.02)
        P.lie(muzzle, np.stack([np.sign(z[:, 0]) * 0.35, np.full(len(p), 0.25), np.full(len(p), -0.75)], 1))
        # a pale blaze and eye rings
        if not baby:
            P.colour(P.limb(H(0, 0.1, 0.07), H(0, 0.02, 0.16), 0.013 * hs, 0.02 * hs, 0.012) * 0.75, WO)
            P.colour(P.ball(H(0, -0.035, nz - 0.02), R(0.04, 0.026, 0.04), 0.012) * 0.55, WO2)
        P.colour(P.ball(H(ex, ey, ez), R(er * 1.7, er * 1.5, er * 1.7), 0.006, sym=True) * 0.6, FA2)
        P.hair(P.ball(H(ex, ey, ez + 0.004), R(er * 1.45, er * 1.25, er * 1.5), 0.004, sym=True), 0.0)
        # the fleece crown between the horns, trimmed so they show
        P.hair(P.ball(H(0, 0.05, -0.03), R(0.1, 0.095, 0.1), 0.02) * (1 - short), [0.8, 0.55, 0.55][stage])
        top = P.ball(H(0, 0.128, 0.0), R(0.06, 0.036, 0.062), 0.012)
        P.colour(top, WO)
        P.hair(top, [0.9, 0.72, 0.8][stage])
        P.lie(top, (0, 0.1, 0.4))
        if grand:  # a mane down the chest
            mane = P.ball((0, ch[1] - 0.01, 0.09), (0.13, 0.085, 0.09), 0.025) * (1 - short)
            P.hair(mane, 1.75)
            P.colour(mane * 0.4, "#fffaf0")
        # nose, lips, insides of ears
        nose = P.ball(H(0, -0.015, nz), R(0.033, 0.0155, 0.017), 0.004)
        P.colour(nose, NO)
        P.hair(nose, 0)
        P.made(nose, "wet")
        P.colour(P.path([H(0, -0.0415, nz + 0.002), H(0.02, -0.042, nz - 0.01), H(0.036, -0.034, nz - 0.047)], 0.005 * hs, 0.003) * 0.8, "#2a1a1a" if not baby else "#8a4f4a")
        inn = P.ball(add(ec, R(0.006, 0.001, 0.0105)), R(0.04, 0.0155, 0.01), 0.004, sym=True, turn=(0.35, 0.1, -0.24 if not baby else -0.42))
        P.colour(inn, "#d79c8b" if baby else "#a8736a")
        P.hair(inn, 0.0)
        P.made(inn, "skin")
        # horn: hooves, finger tips and the great curls
        hv = np.maximum(P.mask(p[:, 1] - 0.036, 0.004), P.limb(lerp(ha, tip, 0.66), lerp(ha, tip, 1.2), 0.05, 0.06, 0.004, sym=True))
        P.colour(hv, "#3a2c26" if not baby else "#7a5f50")
        P.hair(hv, 0)
        P.made(hv, "horn")
        hw = 0
        for i in range(0, len(horn) - 1, 1 if baby else 3):
            j = min(i + (1 if baby else 3), len(horn) - 1)
            seg = P.limb(horn[i][0], horn[j][0], horn[i][1] * 1.12 + 0.002, horn[j][1] * 1.12 + 0.002, 0.003, sym=True)
            if i < 4:
                seg = seg * P.mask(-(p[:, 1] - H(0, 0.098, 0)[1]), 0.006)
            hw = np.maximum(hw, seg)
        if P.coat:  # the fleece only parts round the horns and lies flat under the collar
            P.hair(np.clip(hw * 1.5, 0, 1), 0.45 if not baby else 0.7)
            if not baby:
                P.hair(np.maximum(P.limb((0, cy, -0.04), (0, cy - 0.01, 0.06), cr * 1.15, cr * 1.25, 0.012), P.ball(bell, (0.05, 0.055, 0.07), 0.012)) * (1 - short), 0.4)
            return
        P.colour(hw, HO)
        if not baby:  # growth rings, dark in the grooves, and worn pale tips
            pts = np.array([h[0] for h in horn])
            q = np.abs(p) * [1, 0, 0] + p * [0, 1, 1]
            near = ((q[:, None] - pts[None]) ** 2).sum(2).argmin(1)
            P.colour(hw * (0.5 - 0.5 * np.sin(near * 2 * math.pi / 5)) * 0.6, HO2)
            P.colour(hw * np.clip(near / len(horn) * 1.6 - 0.9, 0, 1), "#4a382a")
        P.hair(hw, 0)
        P.made(hw, "horn")
        if not baby:
            P.hair(np.maximum(P.limb((0, cy, -0.04), (0, cy - 0.01, 0.06), cr * 1.15, cr * 1.25, 0.012), P.ball(bell, (0.05, 0.055, 0.07), 0.012)) * (1 - hw) * (1 - short), 0.42)
            c = 0
            for i in range(24):
                c = np.maximum(c, P.limb(ring[i], ring[i + 1], 0.0155, 0.0155, 0.002))
            P.colour(c, "#2f5fae")
            P.hair(c, 0)
            P.made(c, "cloth")
            b = np.maximum(P.ball(add(bell, (0, -0.012, 0)), (0.04, 0.04, 0.04), 0.002), P.ball(add(bell, (0, 0.03, -0.002)), (0.011, 0.014, 0.011), 0.002))
            P.colour(b, "#e0ab3c")
            P.hair(b, 0)
            P.made(b, "metal")
    return S, paint, dict(eyes=eyes, lid=("#dcae92", "#4a3831", "#453629")[stage], coat=[0.058, 0.062, 0.07][stage], strand=0.95, curl=1)


# ------------------------------------------------------------------ the rooster

def chicken(stage):
    S = Sculpt()
    baby, grand = stage == 0, stage == 2
    hs = [1.38, 1.0, 1.0][stage]
    m = [0.84, 1.0, 1.14][stage]
    if baby:
        J = dict(hip=(0.066, 0.29, -0.005), knee=(0.082, 0.205, 0.035), ankle=(0.08, 0.115, -0.03), toe=(0.082, 0.022, 0.012),
                 spine=(0, 0.375, 0), chest=(0, 0.45, 0.002), neck=(0, 0.55, 0.008), head=(0, 0.63, 0.028),
                 shoulder=(0.112, 0.505, -0.008), elbow=(0.178, 0.415, -0.03), wrist=(0.228, 0.325, -0.008), hand=(0.242, 0.285, 0.004))
        tip = (0.25, 0.235, 0.014)
    else:
        sx = 0.14 * m
        J = dict(hip=(0.084, 0.41, -0.012), knee=(0.108, 0.295, 0.05), ankle=(0.104, 0.165, -0.042), toe=(0.107, 0.026, 0.012),
                 spine=(0, 0.505, -0.002), chest=(0, 0.605, 0.004), neck=(0, 0.72, 0.006), head=(0, 0.835, 0.042),
                 shoulder=(sx, 0.67, -0.018), elbow=(sx + 0.095, 0.525, -0.05), wrist=(sx + 0.165, 0.385, -0.012), hand=(sx + 0.182, 0.33, 0.006))
        tip = (sx + 0.192, 0.262, 0.022)
    hp, sp, ch, nk, hd = J["hip"], J["spine"], J["chest"], J["neck"], J["head"]
    sh, el, wr, ha = J["shoulder"], J["elbow"], J["wrist"], J["hand"]
    kn, an, to = J["knee"], J["ankle"], J["toe"]
    tz, tl = -0.1 * m, [0.55, 0.9, 1.2][stage]
    tail = [(0, hp[1] + 0.05, tz), (0, hp[1] + 0.085, tz - 0.035 * tl), (0, hp[1] + 0.13, tz - 0.06 * tl), (0, hp[1] + 0.18, tz - 0.08 * tl), (0, hp[1] + 0.23, tz - 0.09 * tl)]
    Body(S, tail=tail, jaw=(0, -0.012 * hs, 0.03 * hs), **J)
    H = lambda x, y, z: (hd[0] + x * hs, hd[1] + y * hs, hd[2] + z * hs)
    R = lambda *r: tuple(x * hs for x in r)

    # a proud pear of a body
    S.ball((0, hp[1] + 0.035, -0.02), (0.112 * m, 0.09 * m, 0.112 * m), "hips", 0.05)
    S.ball((0, sp[1], 0.012), (0.126 * m, 0.11, 0.124 * m), "spine", 0.06)
    S.ball((0, ch[1] + 0.012, 0.028), (0.132 * m, 0.112 * (0.82 if baby else 1), 0.118 * m), "chest", 0.06)
    S.ball((0, ch[1] + 0.045, -0.04), (0.12 * m, 0.08 * (0.8 if baby else 1), 0.072 * m), "chest", 0.05)
    S.limb((0, hp[1] + 0.05, -0.06), tail[1], 0.075 * m, 0.032 * m, "tail0", 0.05)
    S.limb((0, ch[1] + 0.07, 0.0), (0, hd[1] - 0.004, hd[2] - 0.012 * hs), 0.086 * m * (0.82 if baby else 1), 0.054 * hs, "neck", 0.05)
    S.limb((0.025, nk[1] - 0.01, -0.03), (sh[0] * 0.92, sh[1] + 0.015, -0.022), 0.042 * m, 0.036 * m, "clav", 0.05, sym=True)
    # wings that work as arms
    ua = 0.044 * m * (0.92 if baby else 1)
    S.ball(add(sh, (0.008, -0.012, 0)), tuple(q * m * (0.86 if baby else 1) for q in (0.054, 0.062, 0.06)), "arm", 0.035, sym=True, turn=(0, 0, 0.5))
    S.limb(sh, el, ua, ua * 0.8, "arm", 0.03, sym=True)
    S.ball(lerp(el, wr, 0.35), (0.036 * m, 0.074 * (0.72 if baby else 1), 0.046 * m), "fore", 0.026, sym=True, turn=(-0.2, 0, 0.42))
    S.limb(el, wr, 0.034 * m, 0.028 * m, "fore", 0.025, sym=True)
    r = 0.0165 * [0.86, 1.0, 1.15][stage]
    S.ball(lerp(wr, ha, 0.62), (0.02 * m, 0.036 * (0.85 if baby else 1), 0.036 * m), "hand", 0.022, sym=True, turn=(-0.2, 0.1, 0.3))
    fingers(S, wr, ha, tip, r, 3, r * 1.75, (-0.01, -0.042, 0.034) if not baby else (-0.008, -0.03, 0.026))
    # drumsticks, scaly shanks, three toes before and one behind, all clawed
    S.ball(add(hp, (0.012, -0.012, 0.0)), (0.08 * m, 0.085 * m * (0.85 if baby else 1), 0.088 * m), "thigh", 0.045, sym=True)
    S.limb(hp, kn, 0.074 * m, 0.052 * m, "thigh", 0.035, sym=True)
    S.limb(kn, lerp(kn, an, 0.86), 0.05 * m, 0.024 * m, "shin", 0.026, sym=True)
    sk = 0.0155 * m
    S.ball(an, (sk * 1.35, sk * 1.45, sk * 1.4), "foot", 0.012, sym=True)
    S.limb(an, add(to, (0, 0.01, -0.004)), sk, sk * 1.02, "foot", 0.01, sym=True)
    S.ball(add(to, (0, -0.002, 0)), (sk * 1.35, sk * 0.95, sk * 1.45), "foot", 0.01, sym=True)
    fl = 0.082 * m * (0.8 if baby else 1)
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

    # ---- the head ----
    S.ball(H(0, 0.03, 0.0), R(0.068, 0.066, 0.07) if baby else R(0.06, 0.06, 0.066), "head", 0.03)
    S.ball(H(0.026, 0.012, 0.018), R(0.036, 0.034, 0.04), "head", 0.025, sym=True)
    # beak: strong, hooked, with a gape
    bl = 0.6 if baby else 1.0
    S.path([H(0, 0.018, 0.045), H(0, 0.013, 0.078), H(0, 0.004, 0.104)], [0.021 * hs, 0.0135 * hs, 0.0028 * hs], "head", 0.008) if baby else S.path([H(0, 0.026, 0.045), H(0, 0.02, 0.045 + 0.05 * bl), H(0, 0.0, 0.045 + 0.082 * bl), H(0, -0.0145, 0.045 + 0.092 * bl)], [0.026 * hs, 0.0185 * hs, 0.0095 * hs, 0.003 * hs], "head", 0.012)
    S.ball(H(0, 0.002, 0.05), R(0.0245, 0.011, 0.038 * bl), "head", 0.01)
    S.limb(H(0, -0.01, 0.036), H(0, -0.0125 if not baby else -0.007, 0.045 + (0.064 * bl if not baby else 0.048)), 0.0195 * hs if not baby else 0.016 * hs, 0.0075 * hs if not baby else 0.003 * hs, "jaw", 0.006)
    S.path([H(0, -0.0025, 0.14), H(0.016, -0.0015, 0.105 * (0.8 if baby else 1)), H(0.03, 0.0015, 0.052)], [0.0024 * hs, 0.0024 * hs, 0.001], "head", 0.002, "-", sym=True)
    S.ball(H(0.012, 0.024, 0.045 + 0.036 * bl), R(0.0026, 0.0032, 0.0075), "head", 0.003, "-", sym=True)
    ex, ey, ez, er = (0.0375, 0.035, 0.0395, 0.0218) if baby else (0.0385, 0.042, 0.0475, 0.0172)
    if not baby:
        S.path([H(ex - 0.014, ey + er * 1.32, ez + 0.014), H(ex + 0.008, ey + er * 1.38, ez + 0.002), H(ex + 0.018, ey + er * 0.75, ez - 0.022)], [0.0065 * hs, 0.0082 * hs, 0.006 * hs], "head", 0.014, sym=True)
    S.ball(H(ex + 0.008, ey, ez + 0.009), R(er * 1.12, er * 1.02, er * 1.1), "head", 0.008, "-", sym=True, turn=(0, 0.7, 0))
    S.ball(H(ex + 0.002, ey - er * 1.18, ez + 0.0), R(er * 1.05, er * 0.36, er * 0.7), "head", 0.008, sym=True, turn=(0.1, 0.85, 0))
    # comb and wattles
    combs = []
    if not baby:
        big = 1.0 if not grand else 1.62
        for i, (a, ln) in enumerate(((-0.62, 0.62), (-0.2, 0.9), (0.24, 1.0), (0.68, 0.92), (1.12, 0.72))):
            c = H(0, 0.03 + 0.05 * math.cos(a), 0.004 - 0.056 * math.sin(a))
            d = (0, math.cos(a * 0.85) * 0.052 * big * ln, -math.sin(a * 0.85) * 0.052 * big * ln)
            combs.append((c, add(c, d)))
            S.limb(c, add(c, d), 0.0185 * (0.7 + 0.3 * big), 0.0085 * (0.6 + 0.4 * big), "head", 0.02 * big)
        wl = 0.036 * big
        for s in (0.0155,):
            S.limb(H(s, -0.014, 0.048), H(s * 1.12, -0.022 - wl, 0.052), 0.0085, 0.0155 * (0.75 + 0.25 * big), "jaw", 0.01, sym=True)
    eyes = dict(at=H(ex, ey, ez), r=er * hs, turn=0.72, tilt=0.0, iris="#c0511a" if not baby else "#5a3414", iris2="#f0a93a" if not baby else "#9c6a34", scale=0.98 if baby else 0.74, white="#efe2c8")

    def paint(P: Paint, p, n):
        A1, A2, BR, HK, SH = (("#ffd75e", "#f2b233", "#ffe48c", "#ffd75e", "#eda03a"), ("#c9722c", "#8f4319", "#e9b878", "#e8a23c", "#e2a83e"), ("#8e2f18", "#4f1a14", "#22343a", "#e98a1f", "#d9a339"))[stage]
        P.colour(1, A1)
        P.colour(P.noise(8, 1) * 0.5, A2)
        breast = P.mask(-p[:, 2] + 0.05, 0.04) * P.mask(p[:, 1] - nk[1], 0.05)
        P.colour(breast * (0.9 if not baby else 0.6), BR)
        P.lie(1, (0, -0.85, -0.3) if not baby else (0, -0.45, -0.15))
        out = np.abs(p[:, 0]) > sh[0] * 1.08
        P.lie(out * 1.0, np.stack([np.sign(p[:, 0]) * 0.45, np.full(len(p), -0.75), np.full(len(p), -0.4)], 1))
        rump = P.mask(p[:, 2] + 0.09, 0.03) * P.mask(-(p[:, 1] - hp[1] - 0.02), 0.03)
        P.lie(rump, (0, 0.25, -0.9))
        P.made(1, "hide")
        hack = P.limb((0, nk[1] - 0.02, 0.0), hd, 0.125 * m, 0.09 * hs, 0.02)
        P.colour(hack, HK)
        wing = P.limb(el, wr, 0.07, 0.05, 0.02, sym=True)
        P.colour(wing * 0.6, A2)
        thigh = P.limb(hp, kn, 0.1, 0.075, 0.02, sym=True) * P.mask(p[:, 1] - hp[1], 0.03)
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
        beak = np.maximum(P.path([H(0, 0.026, 0.05), H(0, 0.02, 0.045 + 0.05 * bl), H(0, -0.01, 0.045 + 0.092 * bl)], 0.031 * hs, 0.004), P.limb(H(0, -0.012, 0.052), H(0, -0.012, 0.12), 0.021 * hs, 0.012 * hs, 0.003)) * P.mask(-(z[:, 2] - 0.05), 0.004)
        P.colour(beak, "#e9a93f" if stage == 1 else "#ef8a2c" if baby else "#d8b26a")
        P.colour(beak * P.mask(-(z[:, 2] - 0.11), 0.02) * 0.6, "#8a5a2a")
        P.colour(P.path([H(0, -0.003, 0.14), H(0.016, -0.002, 0.105 * (0.8 if baby else 1)), H(0.03, 0.001, 0.055)], 0.0035 * hs, 0.002) * 0.8, "#4a2515")
        # a red mask, comb and wattles
        RED = "#c9302a"
        red = P.ball(H(ex, ey - 0.012, ez + 0.004), R(0.027, 0.03, 0.03), 0.005, sym=True) if not baby else np.zeros(len(p))
        for a, b in combs:
            red = np.maximum(red, P.limb(lerp(a, b, 0.32), b, 0.024, 0.014, 0.003))
        if not baby:
            red = np.maximum(red, P.limb(H(0.0155, -0.012, 0.048), H(0.0175, -0.022 - wl, 0.052), 0.0125, 0.021, 0.003, sym=True))
        red = red * (1 - beak)
        P.colour(red, RED)
        P.colour(red * P.noise(24, 7) * 0.4, "#8e1a1c")
        P.colour(P.ball(H(ex, ey, ez), R(er * 1.35, er * 1.2, er * 1.4), 0.004, sym=True) * 0.6, "#5e1a14" if not baby else "#c98c30")
        bare = np.maximum.reduce([shank, beak, red])
        P.made(shank, "scale")
        P.made(beak, "horn")
        P.made(red, "skin")
        for a, b in claws:
            P.made(P.limb(a, b, sk * 0.62, sk * 0.5, 0.003, sym=True), "horn")
        if baby:  # down
            P.hair(1, 0.95)
            P.hair(P.ball(H(0, 0.02, 0.04), R(0.08, 0.075, 0.07), 0.03), 0.4)
            P.hair(P.ball(H(0, 0.105, -0.01), R(0.026, 0.03, 0.04), 0.015), 1.6)
            P.lie(P.ball(H(0, 0.105, -0.01), R(0.03, 0.035, 0.045), 0.015), (0, 0.6, -0.3))
            P.hair(np.maximum(bare, P.ball(H(ex, ey, ez), R(er * 1.4, er * 1.25, er * 1.4), 0.004, sym=True)), 0)
            return
        # feathers: small and tight on head and breast, long pointed hackles round the neck
        q = np.full(len(p), 0.068 * (1 + 0.1 * grand))
        q = q + (0.03 - q) * P.ball(H(0, 0.03, 0), R(0.075, 0.07, 0.08), 0.02)
        q = q + ((0.1 if not grand else 0.13) - q) * hack * P.mask(p[:, 1] - hd[1] + 0.005, 0.025)
        q = q + (0.05 - q) * P.limb(sh, wr, 0.075, 0.06, 0.02, sym=True)
        q = q + (0.036 - q) * P.limb(wr, tip, 0.05, 0.05, 0.01, sym=True)
        q = q * (bare < 0.4) * (P.ball(H(ex, ey, ez), R(er * 2.0, er * 1.8, er * 2.0), 0.002, sym=True) < 0.4)
        P.quill = q
        P.slim = hack
        P.tip = P.rgb.copy()
        T = Paint(p, n)
        T.rgb = P.rgb * 0.62
        T.colour(hack, "#ffc765" if not grand else "#ffb02e")
        T.colour(breast * (1 - hack) * 0.8, "#f6dcae" if not grand else "#2f6b66")
        T.colour(wing * 0.7, "#5a2a14" if not grand else "#1f5a52")
        P.tip = T.rgb

    def quills(S, W):
        """The long feathers: flight feathers along each arm, sickles in the tail."""
        out = []
        c = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
        us = np.array([0, 0.14, 0.3, 0.46, 0.62, 0.78, 0.9, 1.0])
        wd = np.array([0.5, 0.85, 1.0, 1.0, 1.0, 1.0, 1.0, 0.9])
        if baby:
            return out
        names = list(S.joints)
        for s in (1, -1):
            M = np.array([s, 1, 1.0])
            for row, (n, ln, col, tip_) in enumerate(((9, 0.2 if not grand else 0.27, "#5a2c16" if not grand else "#16302f", "#2f170f" if not grand else "#0d1c22"), (8, 0.12 if not grand else 0.155, "#a9571f" if not grand else "#7a2414", "#e0a35a" if not grand else "#e08a2a"))):
                for i in range(n):
                    t = i / (n - 1)
                    base = np.array(lerp(el, wr, t * 1.5) if t < 0.667 else lerp(wr, ha, (t - 0.667) * 2.6))
                    base = base + np.array([0.008 + row * 0.012, -0.004, -0.026 * m])
                    d = unit3(np.array([0.10 + 0.22 * t, -1.0, -0.85 + 0.62 * t]))
                    nn = unit3(np.array([1.0, 0.15, -0.12]))
                    b = ("fore" if t < 0.667 else "hand") + ("L" if s > 0 else "R")
                    bi, bw = np.array([[names.index(b), 0, 0, 0]]), np.array([[1.0, 0, 0, 0]])
                    L = ln * (0.72 + 0.4 * math.sin(math.pi * (0.25 + 0.6 * t)))
                    out.append(PL.blades((base * M)[None], (d * M)[None], (nn * M)[None], np.array([L]), np.array([0.042 * m]), c(col)[None], c(tip_)[None], bi, bw, np.array([0.9]), None, 0.0, us, wd, 0.02, 0.25))
        n = 11 if not grand else 23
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
    return S, paint, dict(eyes=eyes, lid=("#e8b84a", "#b8463a", "#a8342c")[stage], coat=0.046, strand=1.15 if baby else 1.05, curl=0, **({} if baby else dict(plume=1))), quills


def unit3(a):
    return np.asarray(a, float) / max(1e-9, np.linalg.norm(a))


KINDS = {"sheep": sheep, "monkey": monkey, "chicken": chicken}


def make(kind, stage, skin=24000, coat=9000):
    S, paint, info, *more = KINDS[kind](stage)
    plume = "plume" in info
    meshes = []
    body = S.shapes
    for i, tris in enumerate((13000 if plume else skin, coat)):
        S.shapes = body if i == 0 else [s for s in body if not any(s is b for b in S.bare)]
        p, f, n = S.surface(tris)[0]
        bi, bw = S.weights(p)
        P = Paint(p, n)
        P.coat = i == 1
        paint(P, p, n)
        P.comb /= np.maximum(1, np.linalg.norm(P.comb, axis=1, keepdims=True))
        fur = np.clip(P.fur / 2, 0, 1)
        m = dict(p=p, n=n, f=f, bi=bi, bw=bw, rgb=np.clip(P.rgb, 0, 1), ao=S.occlusion(p, n), fur=fur, comb=P.comb, kind=P.kind)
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
        meshes.append(m)
    S.shapes = body
    mesh = meshes[0]
    p = mesh["p"]
    names = list(S.joints)
    rig = dict(bones=[[b, names.index(par) if par else -1, *[round(float(x), 4) for x in at]] for b, (at, par) in S.joints.items()],
               top=round(float(p[:, 1].max() if not plume else S.joints['head'][0][1] + 0.12), 3), **{k: v for k, v in info.items()})
    rig["eyes"]["at"] = [round(float(x), 4) for x in rig["eyes"]["at"]]
    return meshes, rig


def main():
    os.makedirs(OUT, exist_ok=True)
    args = [a for a in sys.argv[1:] if not a.startswith("--")] or [f"{k}{s}" for k in KINDS for s in range(3)]
    path = os.path.join(OUT, "rig.json")
    rigs = json.load(open(path)) if os.path.exists(path) else {}
    for name in args:
        (mesh, coat), rig = make(name[:-1], int(name[-1]))
        data = pack(mesh, coat)
        open(os.path.join(OUT, name + ".bin"), "wb").write(data)
        rigs[name] = rig
        print(f"{name}: {len(mesh['p'])} points, {len(mesh['f'])} triangles, {len(data) // 1024} KB")
        if "--preview" in sys.argv:
            from preview import preview
            preview(mesh, rig, os.path.join(ROOT, "shots", f"creature-{name}.png"))
    json.dump(dict(sorted(rigs.items())), open(path, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main()
