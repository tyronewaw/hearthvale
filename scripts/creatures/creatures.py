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
    elif not grand:  # short legs, long arms, the head slung forward
        J = dict(hip=(0.08, 0.35, -0.016), knee=(0.12, 0.202, 0.046), ankle=(0.114, 0.055, -0.014), toe=(0.126, 0.022, 0.083),
                 spine=(0, 0.455, -0.002), chest=(0, 0.565, 0.002), neck=(0, 0.688, 0.038), head=(0, 0.752, 0.08),
                 shoulder=(0.146, 0.645, 0.014), elbow=(0.254, 0.468, -0.016), wrist=(0.326, 0.302, 0.032), hand=(0.344, 0.243, 0.05))
        tip = (0.354, 0.164, 0.076)
    else:
        J = dict(hip=(0.094, 0.34, -0.03), knee=(0.142, 0.196, 0.044), ankle=(0.134, 0.055, -0.016), toe=(0.148, 0.022, 0.084),
                 spine=(0, 0.45, -0.008), chest=(0, 0.572, 0.006), neck=(0, 0.69, 0.066), head=(0, 0.748, 0.122),
                 shoulder=(0.186, 0.664, 0.024), elbow=(0.308, 0.476, -0.004), wrist=(0.382, 0.294, 0.056), hand=(0.4, 0.23, 0.076))
        tip = (0.409, 0.142, 0.104)
    tl = [0.8, 1.0, 1.1][stage]
    ty, tz = J["hip"][1], J["hip"][2] - 0.085 * m
    tail = [(0, ty, tz), (0, ty + 0.02 * tl, tz - 0.09 * tl), (0, ty + 0.09 * tl, tz - 0.16 * tl), (0, ty + 0.19 * tl, tz - 0.18 * tl), (0, ty + 0.28 * tl, tz - 0.14 * tl)]
    Body(S, tail=tail, jaw=(0, -0.012 * hs, 0.03 * hs), pelvis=(0, J["hip"][1] + 0.02, J["hip"][2]), **J)
    hp, sp, ch, nk, hd = J["hip"], J["spine"], J["chest"], J["neck"], J["head"]
    sh, el, wr, ha = J["shoulder"], J["elbow"], J["wrist"], J["hand"]
    kn, an, to = J["knee"], J["ankle"], J["toe"]
    H = lambda x, y, z: (hd[0] + x * hs, hd[1] + y * hs, hd[2] + z * hs)
    R = lambda *r: tuple(x * hs for x in r)

    # trunk: pelvis, a round belly, a deep barrel chest with the back sloping up to the shoulders
    S.ball((0, hp[1] + 0.02, hp[2] - 0.002), (0.108 * m, 0.08 * m, 0.092 * m), "hips", 0.05)
    S.ball((0, sp[1] - 0.012, sp[2] + (0.024 if baby else 0.034)), ((0.118 if baby else 0.122) * m, 0.105, (0.105 if baby else 0.118) * m), "spine", 0.06)
    S.ball((0, ch[1] + 0.005, ch[2] + 0.006), (0.138 * m * (0.93 if baby else 1), 0.125 * (0.8 if baby else 1), 0.114 * m), "chest", 0.06)
    S.ball((0, ch[1] + 0.05, ch[2] - 0.038), (0.12 * w, 0.085, 0.072 * m), "chest", 0.05)  # the hump of the shoulders
    if not baby:
        S.ball((0.062 * m, ch[1] + 0.036, ch[2] + 0.088 * m), tuple(q * m for q in (0.076, 0.056, 0.03)), "chest", 0.045, sym=True, turn=(0.1, 0.32, -0.25))  # chest slabs
        S.ball((0.1 * m, ch[1] - 0.03, ch[2] - 0.016), (0.05 * m, 0.1, 0.058 * m), "chest", 0.035, sym=True, turn=(0, 0, 0.22))  # flanks
    # hardly any neck: the shoulders slope straight up to the skull
    S.limb((0, ch[1] + 0.07, ch[2] - 0.006), (0, hd[1] - 0.004, hd[2] - 0.02 * hs), 0.075 * m * (0.8 if baby else 1.1), 0.062 * hs * (0.85 if baby else 1.05), "neck", 0.045)
    S.limb((0.025, nk[1] + 0.012, nk[2] - 0.045), (sh[0] * 0.92, sh[1] + 0.022, sh[2] - 0.008), (0.045 if baby else 0.052) * m, 0.036 * m, "clav", 0.05, sym=True)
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

    # ---- the head: a domed skull, a heavy brow, a flat nose high on a long upper lip ----
    if baby:
        S.ball(H(0, 0.062, -0.012), R(0.092, 0.088, 0.098), "head", 0.03)
        S.ball(H(0, 0.02, 0.0), R(0.086, 0.07, 0.086), "head", 0.03)
        S.ball(H(0, -0.012, 0.08), R(0.046, 0.034, 0.042), "head", 0.032)
        S.ball(H(0, -0.036, 0.072), R(0.041, 0.025, 0.041), "jaw", 0.012)
        S.ball(H(0, -0.026, 0.03), R(0.07, 0.036, 0.06), "jaw", 0.03)
        S.ball(H(0.05, 0.004, 0.052), R(0.034, 0.03, 0.034), "head", 0.03, sym=True)  # cheeks
        S.path([H(0.012, 0.074, 0.08), H(0.036, 0.074, 0.076), H(0.064, 0.058, 0.05)], [0.009 * hs, 0.0095 * hs, 0.007 * hs], "head", 0.028, sym=True)
        ex, ey, ez, er = 0.0355, 0.034, 0.0775, 0.021
        nose, mz = (0.0125, 0.114, 0.78), (0.0445, 0.034, 0.042, -0.012, 0.08)
        mouth = [H(0, -0.0315, 0.13), H(0.018, -0.031, 0.121), H(0.034, -0.024, 0.099), H(0.043, -0.0125, 0.08)]
    else:
        S.ball(H(0, 0.064, -0.014), R(0.086, 0.078, 0.096), "head", 0.03)
        S.ball(H(0, 0.024, 0.0), R(0.082, 0.066, 0.084), "head", 0.03)
        S.ball(H(0, 0.03, 0.05), R(0.064, 0.05, 0.044), "head", 0.03)  # the plate of the face
        S.ball(H(0, -0.016, 0.086), R(0.0585, 0.042, 0.054), "head", 0.03)  # muzzle
        S.ball(H(0, -0.044, 0.074), R(0.051, 0.029, 0.05), "jaw", 0.012)
        S.ball(H(0, -0.034, 0.028), R(0.072, 0.04, 0.062), "jaw", 0.03)
        S.ball(H(0.054, 0.012, 0.046), R(0.03, 0.03, 0.034), "head", 0.03, sym=True)  # cheekbones
        br = 0.0165 if not grand else 0.0215
        S.path([H(0.0, 0.074, 0.088), H(0.034, 0.08, 0.082), H(0.066, 0.066, 0.05)], [br * 0.86 * hs, br * hs, br * 0.7 * hs], "head", 0.022, sym=True)
        S.limb(H(0, 0.062, 0.08), H(0, 0.024, 0.104), 0.0115 * hs, 0.011 * hs, "head", 0.022)  # a low bridge
        ex, ey, ez, er = (0.0335, 0.0425, 0.0785, 0.0195) if not grand else (0.034, 0.0405, 0.0795, 0.0188)
        nose, mz = (0.0125, 0.1255, 1.0 if not grand else 1.3), (0.0585, 0.042, 0.054, -0.016, 0.086)
        mouth = [H(0, -0.0345, 0.152), H(0.028, -0.0355, 0.138), H(0.051, -0.027, 0.104), H(0.064, -0.014, 0.078)]
    # eye sockets and lower lids
    S.ball(H(ex + 0.001, ey, ez + 0.012), R(er * 1.12, er * (1.0 if baby else 0.94), er * 1.0), "head", 0.009, "-", sym=True)
    S.ball(H(ex + 0.002, ey - er * 1.16, ez - 0.002), R(er * 1.02, er * 0.34, er * 0.6), "head", 0.008, sym=True, turn=(0.25, 0.42, 0))
    if grand:  # bags under old eyes
        S.ball(H(ex + 0.004, ey - er * 1.75, ez + 0.004), R(er * 0.95, er * 0.3, er * 0.5), "head", 0.007, sym=True, turn=(0.25, 0.42, 0))
    # nose: flat, with spreading wings, the nostrils commas
    ny, nz_, nn_ = nose
    S.ball(H(0, ny + 0.002, nz_), R(0.0095 * nn_, 0.0085 * nn_, 0.0085), "head", 0.009)
    S.ball(H(0.0132 * nn_, ny - 0.0005, nz_ - 0.0045), R(0.0112 * nn_, 0.0082 * nn_, 0.0092), "head", 0.007, sym=True)
    nostril = [H(0.0052 * nn_, ny - 0.0052 * nn_, nz_ + 0.007), H(0.0105 * nn_, ny - 0.002, nz_ + 0.0062), H(0.0158 * nn_, ny - 0.0034 * nn_, nz_ + 0.0015)]
    S.path(nostril, [0.0028 * nn_ * hs, 0.0036 * nn_ * hs, 0.0018 * nn_ * hs], "head", 0.003, "-", sym=True)
    S.limb(H(0, ny - 0.013, nz_ + 0.017), H(0, -0.024, mz[4] + mz[2] + 0.009), 0.0036 * hs, 0.0036 * hs, "head", 0.007, "-")  # the furrow down the lip
    # lips either side of the line of the mouth, which turns up a little at the corners
    on = lambda x, y: mz[4] + mz[2] * math.sqrt(max(0.02, 1 - (x / mz[0]) ** 2 - ((y - mz[3]) / mz[1]) ** 2))
    q = 1 if not baby else 0.74
    for i in range(3):  # the line of the mouth lies in the valley between the lips
        x, y = mouth[i][0] / hs, (mouth[i][1] - hd[1]) / hs
        mouth[i] = H(x, y, on(x, y) + 0.0025 - i * 0.0008)
    up = [(0, mouth[0][1]), (0.026 * q, mouth[1][1]), (0.049 * q, mouth[2][1])]
    yy = [(y - hd[1]) / hs for _, y in up]
    S.path([H(x, y + 0.0078 * q, on(x, y + 0.008) - 0.003) for (x, _), y in zip(up, yy)], [0.0072 * q * hs, 0.007 * q * hs, 0.0042 * q * hs], "head", 0.009, sym=True)
    S.path([H(x * 0.94, y - 0.0082 * q, on(x, y + 0.006) - 0.006) for (x, _), y in zip(up, yy)], [0.0088 * q * hs, 0.008 * q * hs, 0.004 * q * hs], "jaw", 0.012, sym=True)
    S.path(mouth, [0.0042 * hs, 0.0042 * hs, 0.0036 * hs, 0.001 * hs], "head", 0.004, "-", sym=True)
    # ears: a cupped shell
    ea = H(0.1, 0.03, -0.012) if baby else H(0.093, 0.04, -0.014)
    esz = [1.28, 1.16, 0.95][stage]
    S.ball(ea, R(0.014 * esz, 0.034 * esz, 0.026 * esz), "ear", 0.012, sym=True, turn=(0.15, -0.35, 0.12))
    S.ball(add(ea, R(0.011, 0.0, 0.007)), R(0.009 * esz, 0.023 * esz, 0.0165 * esz), "ear", 0.007, "-", sym=True, turn=(0.15, -0.35, 0.12))
    if grand:  # the crested crown and cheek pads of an old silverback
        S.ball(H(0, 0.112, -0.034), R(0.05, 0.05, 0.08), "head", 0.05, turn=(-0.2, 0, 0))
        S.path([H(0, -0.06, 0.078), H(0, -0.09, 0.072), H(0, -0.122, 0.052)], [0.028 * hs, 0.022 * hs, 0.007 * hs], "jaw", 0.022)  # the beard's own shape, for the hair to lie on
        S.path([H(0.055, -0.026, 0.05), H(0.049, -0.068, 0.054), H(0.026, -0.096, 0.055)], [0.018 * hs, 0.018 * hs, 0.01 * hs], "jaw", 0.02, sym=True)
    S.focus = [(A3(H(0, 0.012, 0.09)), 0.085 * hs, 2.2)]

    eyes = dict(at=H(ex, ey, ez), r=er * hs, turn=0.2, tilt=[0.0, 0.0, 0.08][stage], iris="#8a4f1c" if not grand else "#9a6a24", iris2="#d79a48", scale=[0.94, 0.88, 0.82][stage], white="#e8d8be")

    def paint(P: Paint, p, n):
        F, F2, SK, SK2 = (("#b9713a", "#8a4c26", "#f0c09a", "#dc9c7c"), ("#9c5a2c", "#673618", "#dca888", "#bd8268"), ("#75584a", "#523a30", "#b98a76", "#93695a"))[stage]
        SK3, SK4 = (("#c07a68", "#f6cfb4"), ("#94594c", "#ecc4a4"), ("#4c322c", "#cba48e"))[stage]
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
            silver = P.ball((0, sp[1] + 0.03, sp[2] - 0.11), (0.17, 0.15, 0.09), 0.05)
            P.colour(silver, "#b9b2a6")
            P.colour(P.limb((0, ch[1], ch[2] - 0.12), (0, nk[1], nk[2] - 0.11), 0.1, 0.06, 0.05) * 0.5, "#a39a8d")
        # bare skin: the chest, belly line, face, ears, hands and feet
        front = P.mask(-n[:, 2] + 0.25, 0.25)
        cs = np.maximum(P.ball((0, ch[1] + 0.03, ch[2] + 0.125 * m), (0.112 * m, 0.07, 0.075), 0.022), P.ball((0, sp[1] + 0.01, sp[2] + 0.145 * m), (0.075 * m, 0.1, 0.066), 0.03)) * front if not baby else P.ball((0, sp[1] + 0.02, 0.11), (0.09, 0.13, 0.06), 0.03) * front
        P.colour(cs * 0.95, SK)
        P.hair(cs, 0.0)
        z = (p - A3(hd)) / hs
        fz = np.array([0, 0.004, 0.112]) if not baby else np.array([0, 0.012, 0.115])
        ragged = (P.noise(70 / hs, 8) - 0.5) * 0.012 + (P.noise(150 / hs, 9) - 0.5) * 0.006  # the hairline is uneven
        face = P.mask(d_ball(z, fz, np.array([0.072, 0.066, 0.08]) if not baby else np.array([0.068, 0.068, 0.075])) + ragged, 0.007)
        face = np.maximum(face, P.mask(d_ball(np.abs(z) * [1, 0, 0] + z * [0, 1, 1], np.array([0.034, 0.05, 0.085]), np.array([0.041, 0.031, 0.045])) + ragged, 0.007))
        P.colour(face, SK)
        P.hair(face, 0.0)
        P.lie(P.ball(H(0, 0.05, 0), R(0.16, 0.16, 0.13), 0.02) * (1 - face), np.stack([np.sign(z[:, 0]) * np.minimum(1, np.abs(z[:, 0]) * 14) * 0.6, 0.35 - np.clip(-z[:, 1] * 12, 0, 1), np.full(len(p), -0.75)], 1))
        P.hair(P.ball(H(0, 0.13, -0.03), R(0.07, 0.06, 0.09), 0.02), [1.3, 0.75, 1.0][stage])
        P.hair(P.ball(H(0.08, -0.025, 0.015), R(0.03, 0.045, 0.04), 0.015, sym=True) * (1 - face), [0.6, 0.95, 1.4][stage])
        P.colour(P.ball(H(0, mz[3] + 0.002, mz[4] + 0.03), R(0.056, 0.036, 0.05), 0.016) * 0.35, SK4)  # a paler muzzle
        P.colour(P.ball(H(ex, ey, ez + 0.004), R(er * 1.7, er * 1.35, 0.03), 0.008, sym=True) * 0.7, SK2)
        P.colour(P.noise(26, 5) * 0.28 * face, SK2)
        P.colour(P.noise(90, 6) ** 3 * 0.5 * face, SK2)
        P.colour(P.ball(H(0, ny + 0.0005, nz_ + 0.001), R(0.026 * nn_, 0.0115 * nn_, 0.016), 0.006) * 0.7, SK3)  # nose
        P.colour(P.path(mouth[:3], 0.0115 * hs * (1 if not baby else 0.8), 0.006) * 0.42, SK3)  # lips
        P.colour(P.path(mouth, 0.0036 * hs, 0.0032) * 0.8, "#3a1c18")
        P.colour(P.path(nostril, 0.0034 * nn_ * hs, 0.0014) * 0.95, "#24110d")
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
            brow = P.path([H(0.012, 0.082, 0.104), H(0.036, 0.089, 0.096), H(0.066, 0.074, 0.062)], 0.01 * hs, 0.006)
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
    S.shapes = at_rest
    for i, b in zip(taken, bi[:, 0]):
        rr = r * rng.uniform(0.78, 1.22)
        c, bone = v[i] - n[i] * rr * sink, names[b]
        mid = c[0] < rr * 0.5
        for s in ((1,) if mid else (1, -1)):
            at = (0 if mid else c[0] * s, c[1], c[2])
            bb = bone if s > 0 or not bone.endswith("L") else bone[:-1] + "R"
            S.ball(at, (rr, rr * 0.92, rr), bb, k)


def sheep(stage):
    S = Sculpt()
    baby, grand = stage == 0, stage == 2
    hs = [1.3, 1.1, 1.14][stage]
    m = [0.74, 1.0, 1.16][stage]
    if baby:  # all legs and ears
        J = dict(hip=(0.056, 0.338, -0.016), knee=(0.07, 0.24, 0.04), ankle=(0.066, 0.128, -0.048), toe=(0.07, 0.034, -0.004),
                 spine=(0, 0.405, -0.004), chest=(0, 0.478, 0.004), neck=(0, 0.555, 0.028), head=(0, 0.632, 0.062),
                 shoulder=(0.082, 0.518, 0.012), elbow=(0.132, 0.42, -0.012), wrist=(0.166, 0.322, 0.03), hand=(0.174, 0.286, 0.042))
        tip = (0.178, 0.24, 0.054)
    elif not grand:
        J = dict(hip=(0.084, 0.43, -0.024), knee=(0.12, 0.306, 0.062), ankle=(0.112, 0.17, -0.072), toe=(0.116, 0.042, -0.008),
                 spine=(0, 0.53, -0.004), chest=(0, 0.635, 0.012), neck=(0, 0.745, 0.055), head=(0, 0.826, 0.118),
                 shoulder=(0.138, 0.684, 0.03), elbow=(0.222, 0.545, -0.008), wrist=(0.268, 0.41, 0.05), hand=(0.279, 0.358, 0.068))
        tip = (0.285, 0.286, 0.088)
    else:  # low in the head, high in the shoulder
        J = dict(hip=(0.096, 0.42, -0.034), knee=(0.142, 0.3, 0.062), ankle=(0.132, 0.17, -0.078), toe=(0.138, 0.044, -0.01),
                 spine=(0, 0.53, -0.012), chest=(0, 0.65, 0.016), neck=(0, 0.755, 0.082), head=(0, 0.812, 0.158),
                 shoulder=(0.17, 0.7, 0.034), elbow=(0.278, 0.55, 0.0), wrist=(0.322, 0.4, 0.07), hand=(0.334, 0.344, 0.09))
        tip = (0.34, 0.266, 0.112)
    hp, sp, ch, nk, hd = J["hip"], J["spine"], J["chest"], J["neck"], J["head"]
    sh, el, wr, ha = J["shoulder"], J["elbow"], J["wrist"], J["hand"]
    kn, an, to = J["knee"], J["ankle"], J["toe"]
    tz, tl = hp[2] - 0.095 * m, [0.8, 0.85, 0.95][stage]
    tail = [(0, hp[1] + 0.05, tz), (0, hp[1] + 0.04, tz - 0.024 * tl), (0, hp[1] + 0.018 * tl, tz - 0.042 * tl), (0, hp[1] - 0.01 * tl, tz - 0.05 * tl), (0, hp[1] - 0.038 * tl, tz - 0.05 * tl)]
    Body(S, pelvis=(0, hp[1] + 0.02, hp[2]), tail=tail, jaw=(0, -0.01 * hs, 0.03 * hs), **J)
    H = lambda x, y, z: (hd[0] + x * hs, hd[1] + y * hs, hd[2] + z * hs)
    R = lambda *r: tuple(x * hs for x in r)

    # trunk: a deep keel of a chest carried forward over narrower hips, one mass from withers to rump
    S.ball((0, hp[1] + 0.02, hp[2] + 0.008), (0.122 * m, 0.094 * m, 0.112 * m), "hips", 0.07)
    S.ball((0, sp[1] - 0.01, sp[2] + 0.018), (0.136 * m, 0.112 * m, 0.138 * m), "spine", 0.08)
    S.ball((0, ch[1] + 0.002, ch[2] + 0.012), (0.142 * m, 0.122 * m, 0.148 * m), "chest", 0.08)
    S.ball((0, ch[1] + 0.056 * m, ch[2] - 0.045 * m), (0.118 * m, 0.078 * m, 0.09 * m), "chest", 0.06)  # withers
    S.ball((0, sp[1] + 0.01, sp[2] - 0.05 * m), (0.118 * m, 0.11 * m, 0.085 * m), "spine", 0.08)
    S.ball((0, hp[1] - 0.006, hp[2] - 0.036 * m), (0.112 * m, 0.1 * m, 0.09 * m), "hips", 0.07)  # rump
    # a short thick neck reaching forward to the back of the skull
    n0, n1 = (0, ch[1] + 0.055 * m, ch[2] + 0.018), H(0, 0.018, -0.034)
    S.limb(n0, n1, 0.098 * m, 0.064 * hs, "neck", 0.06)
    S.limb((0.03, nk[1] - 0.02, nk[2] - 0.05), (sh[0] * 0.9, sh[1] + 0.012, sh[2] - 0.02), 0.05 * m, 0.044 * m, "clav", 0.06, sym=True)
    # arms like a sheep's forelegs: heavy shoulder, lean cannon, a knobbly knee for a wrist
    ua = 0.047 * m
    S.ball(add(sh, (-0.01, -0.03 * m, 0)), (0.05 * m, 0.08 * m, 0.064 * m), "arm", 0.07, sym=True, turn=(0, 0, 0.4))
    S.limb(sh, el, ua, ua * 0.76, "arm", 0.035, sym=True)
    S.ball(lerp(el, wr, 0.22), (0.029 * m, 0.058 * m, 0.036 * m), "fore", 0.03, sym=True, turn=(-0.3, 0, 0.36))
    S.limb(el, wr, 0.03 * m, 0.0195 * m, "fore", 0.025, sym=True)
    S.ball(wr, (0.0275 * m, 0.03 * m, 0.03 * m), "fore", 0.014, sym=True)
    # a cloven hand: two broad hoofed toes and a dewclaw for a thumb
    W, HA, T = A3(wr), A3(ha), A3(tip)
    S.limb(wr, ha, 0.0235 * m, 0.0265 * m, "hand", 0.016, sym=True)
    fwd = np.array([0.1, 0.12, 1.0]) / np.linalg.norm([0.1, 0.12, 1.0])
    for u in (-1, 1):
        a = HA + fwd * u * 0.0165 * m
        b = HA + (T - HA) * 0.42 + fwd * u * 0.021 * m
        c = HA + (T - HA) * 0.86 + fwd * u * 0.0185 * m
        S.limb(a, b, 0.0195 * m, 0.0205 * m, "fing", 0.012, sym=True)
        S.limb(b, c, 0.0215 * m, 0.0165 * m, "fing", 0.004, sym=True)
    ta = W * 0.42 + HA * 0.58 + fwd * 0.026 * m
    tb = ta + np.array([-0.018, -0.03, 0.02]) * m
    tc = tb + np.array([-0.006, -0.026, 0.006]) * m
    S.limb(ta, tb, 0.0145 * m, 0.0145 * m, "hand", 0.01, sym=True)
    S.limb(tb, tc, 0.0152 * m, 0.011 * m, "hand", 0.004, sym=True)
    # hind legs: woolly haunches, a clear hock, slim shanks
    S.ball(add(hp, (0.01 * m, -0.022 * m, 0.0)), (0.068 * m, 0.088 * m, 0.09 * m), "thigh", 0.07, sym=True)
    S.limb(add(hp, (0.008, -0.01, 0.005)), kn, 0.066 * m, 0.042 * m, "thigh", 0.04, sym=True)
    S.limb(kn, an, 0.04 * m, 0.0205 * m, "shin", 0.026, sym=True)
    S.ball(lerp(kn, an, 0.24), (0.032 * m, 0.048 * m, 0.036 * m), "shin", 0.026, sym=True, turn=(0.75, 0, 0))
    S.ball(add(an, (0, 0.006 * m, -0.008 * m)), (0.0215 * m, 0.027 * m, 0.024 * m), "foot", 0.014, sym=True)  # the point of the hock
    S.limb(an, to, 0.0195 * m, 0.0215 * m, "foot", 0.012, sym=True)
    S.ball(add(to, (0, 0.008, -0.004)), (0.028 * m, 0.021 * m, 0.029 * m), "foot", 0.012, sym=True)  # fetlock
    hx, hz = to[0], to[2] + 0.02 * m
    for s in (-1, 1):  # cloven hoof
        S.limb((hx + s * 0.0135 * m, 0.036, hz - 0.012), (hx + s * 0.018 * m, 0.0165, hz + 0.026 * m), 0.0185 * m, 0.0165 * m, "toes", 0.004, sym=True)
        S.ball((hx + s * 0.017 * m, 0.013, hz + 0.004), (0.0185 * m, 0.013, 0.031 * m), "toes", 0.006, sym=True)
    whip(S, [(0, hp[1] + 0.05, tz + 0.04)] + tail[1:], [q * m for q in (0.024, 0.024, 0.025, 0.024, 0.017)], [f"tail{i}" for i in range(4)])

    # the fleece's own shape: soft heaps over back, chest and haunches, none on the limbs or head
    arm_free = lambda p: d_limb(np.abs(p) * [1, 0, 0] + p * [0, 1, 1], A3(lerp(sh, el, 0.45)), A3(wr), 0.06 * m, 0.09 * m)
    woolly = lambda p, arm: (p[:, 1] > lerp(kn, an, -0.1)[1]) & (arm_free(arm) > 0.0) & (np.linalg.norm((p - A3(H(0, 0.0, 0.06))) / hs, axis=1) > 0.118)
    billows(S, woolly, 0.03 * m, 0.05 * m, 0.024, seed=stage + 3, sink=0.62, spread=SPREAD)

    # ---- the head: a wedge with a proud curved nose ----
    ml = [0.34, 1.0, 1.06][stage]
    S.ball(H(0, 0.046, -0.014), R(0.08, 0.078, 0.084) if baby else R(0.074, 0.07, 0.082), "head", 0.03)
    S.limb(H(0, 0.05, 0.03), H(0, 0.014, 0.035 + 0.085 * ml), 0.054 * hs, (0.043 if baby else 0.04) * hs, "head", 0.03)
    S.limb(H(0, 0.014, 0.035 + 0.085 * ml), H(0, -0.022, 0.045 + 0.118 * ml), (0.043 if baby else 0.04) * hs, (0.036 if baby else 0.034) * hs, "head", 0.02)
    if not baby:  # the bridge of the nose
        S.limb(H(0, 0.082, 0.052), H(0, 0.03, 0.128 * ml), 0.021 * hs, 0.02 * hs, "head", 0.03)
    S.limb(H(0, -0.002, 0.02), H(0, -0.048, 0.04 + 0.098 * ml), 0.046 * hs, (0.03 if baby else 0.0275) * hs, "jaw", 0.018)
    S.ball(H(0.036, 0.006, 0.04), R(0.034, 0.036, 0.044), "head", 0.025, sym=True)  # cheeks
    ex, ey, ez, er = (0.0525, 0.046, 0.0535, 0.029) if baby else (0.0505, 0.055, 0.062, 0.0245)
    if baby:
        S.path([H(ex - 0.026, ey + er * 1.6, ez + 0.018), H(ex + 0.006, ey + er * 1.32, ez + 0.012), H(ex + 0.026, ey + er * 0.4, ez - 0.022)], [0.011 * hs, 0.0125 * hs, 0.009 * hs], "head", 0.018, sym=True)
    else:  # a strong brow shelving out over the eye
        gb = 0.0035 if grand else 0.0
        S.path([H(ex - 0.03, ey + er * 1.0, ez + 0.03), H(ex + 0.002, ey + er * 1.16, ez + 0.019), H(ex + 0.026, ey + er * 0.75, ez - 0.012)], [(0.012 + gb) * hs, (0.0125 + gb) * hs, 0.009 * hs], "head", 0.016, sym=True)
    S.ball(H(ex + 0.008, ey, ez + 0.01), R(er * 1.08, er * 0.98, er * 1.08), "head", 0.009, "-", sym=True, turn=(0, 0.6, 0))
    S.ball(H(ex + 0.002, ey - er * 1.12, ez + 0.003), R(er * 1.05, er * 0.34, er * 0.7), "head", 0.008, sym=True, turn=(0.2, 0.75, 0))
    # nose pad, nostrils and lips
    nz = 0.075 + 0.118 * ml
    S.ball(H(0, -0.012, nz - 0.006), R(0.028, 0.018, 0.014), "head", 0.012)
    S.ball(H(0.0185, -0.011, nz - 0.001), R(0.0115, 0.0105, 0.0095), "head", 0.007, sym=True)
    S.path([H(0.0085, -0.017, nz + 0.012), H(0.0175, -0.0085, nz + 0.009), H(0.026, -0.0105, nz - 0.003)], [0.003 * hs, 0.0046 * hs, 0.0024 * hs], "head", 0.003, "-", sym=True)
    S.limb(H(0, -0.022, nz + 0.012), H(0, -0.04, nz + 0.006), 0.0018 * hs, 0.0018 * hs, "head", 0.004, "-")
    S.ball(H(0.014, -0.033, nz - 0.004), R(0.017, 0.0085, 0.0125), "head", 0.008, sym=True)  # upper lip
    S.path([H(0, -0.0425, nz + 0.005), H(0.02, -0.0435, nz - 0.007), H(0.036, -0.035, nz - 0.042), H(0.047, -0.019, nz - 0.07)], [0.0034 * hs, 0.0036 * hs, 0.0032 * hs, 0.001], "head", 0.005, "-", sym=True)
    # ears: long and leaf-shaped, out to the sides under the horns
    e0, e1 = (H(0.066, 0.036, -0.02), H(0.17, -0.012, -0.022)) if baby else (H(0.066, 0.036, -0.016), H(0.152, 0.0, 0.0))
    ec, drop = lerp(e0, e1, 0.56), -0.44 if baby else -0.36
    S.limb(e0, lerp(e0, e1, 0.4), 0.014 * hs, 0.016 * hs, "ear", 0.014, sym=True)
    S.ball(ec, R(0.054, 0.0245, 0.011), "ear", 0.012, sym=True, turn=(0.35, 0.1, drop))
    S.ball(add(ec, R(0.006, 0.001, 0.0105)), R(0.04, 0.0155, 0.008), "ear", 0.006, "-", sym=True, turn=(0.35, 0.1, drop))
    # horns: thick at the brow, back over the ears and round
    soft = len(S.shapes)
    horn = []
    if baby:
        horn = [(H(0.034, 0.108, 0.006), 0.0125 * hs), (H(0.041, 0.13, 0.0), 0.0098 * hs), (H(0.046, 0.145, -0.01), 0.005 * hs)]
    else:
        turns, n = (0.8, 60) if not grand else (1.34, 104)
        R0, r0 = (0.078, 0.0315) if not grand else (0.094, 0.0405)
        for i in range(n + 1):
            t = i / n
            a = math.radians(48) + t * turns * 2 * math.pi
            rr = R0 * (1 - 0.40 * t)
            x = 0.036 + 0.044 * math.sin(min(1, t * 3.2) * math.pi / 2) + (0.1 if not grand else 0.12) * t ** 1.1
            ridge = 1 + 0.1 * math.sin(i * 2 * math.pi / 5) * (1 - t * 0.6)
            horn.append((H(x, 0.05 + rr * math.sin(a), -0.046 + rr * math.cos(a)), (r0 * (1 - t) ** 0.8 + 0.004) * ridge * hs))
    for i in range(len(horn) - 1):
        S.limb(horn[i][0], horn[i + 1][0], horn[i][1], horn[i + 1][1], "head", 0.008 if i == 0 else 0.004, sym=True)
    # a broad woven collar, square to the neck, with a bell
    N0, N1 = A3(n0), A3(n1)
    ax = (N1 - N0) / np.linalg.norm(N1 - N0)
    side, up = np.array([1.0, 0, 0]), np.cross(ax, [1.0, 0, 0])  # `up` points to the throat or nape
    if up[2] < 0:
        up = -up
    cc = N0 + (N1 - N0) * 0.6
    cr = (0.098 * m) * 0.4 + 0.064 * hs * 0.6 + [0.02, 0.02, 0.036][stage] * m
    if not baby:
        ring = [cc + side * math.sin(a) * cr * 1.03 + up * (math.cos(a) * cr) for a in np.linspace(0, 2 * math.pi, 33)]
        for o in (-0.0105, 0.0, 0.0105):
            S.path([tuple(q + ax * o * m) for q in ring], [0.0088 * m] * 33, "neck", 0.006)
        bell = tuple(cc + up * (cr + 0.022 * m) - np.array([0, 0.03, -0.004]) * m)
        S.ball(bell, (0.0255, 0.026, 0.0255), "neck", 0.004)
        S.limb(add(bell, (0, -0.004, 0)), add(bell, (0, -0.03, 0)), 0.0255, 0.031, "neck", 0.006)
        rim = [add(bell, (math.sin(a) * 0.034, -0.04, math.cos(a) * 0.034)) for a in np.linspace(0, 2 * math.pi, 17)]
        S.path(rim, [0.0052] * 17, "neck", 0.005)
        S.limb(add(bell, (0, 0.022, 0)), tuple(cc + up * (cr + 0.004)), 0.0065, 0.0065, "neck", 0.004)
        S.ball(add(bell, (0, -0.052, 0)), (0.05, 0.012, 0.05), "neck", 0.002, "-")
        S.ball(add(bell, (0, -0.045, 0)), 0.0105, "neck", 0.002)

    S.bare = S.shapes[soft:]  # wool grows on the sheep, not on its horns and bell
    S.focus = [(A3(H(0, 0.01, 0.09)), 0.1 * hs, 2.0)]
    eyes = dict(at=H(ex, ey, ez), r=er * hs, turn=0.62, tilt=-0.16 if baby else [0, -0.02, 0.1][stage], iris="#b9842e" if not baby else "#4a2c18", iris2="#e8c169" if not baby else "#9a6436", scale=0.96 if baby else 0.78, white="#eadfcb", **({} if baby else dict(bar=1)))

    def paint(P: Paint, p, n):
        # wool, its shadows, the dark parts, their shadows, the nose
        WO, WO2, FA, FA2, NO = (("#fbf1de", "#ead3b2", "#8a6650", "#6b4b3b", "#5a3a36"), ("#f3e6cc", "#d6bd92", "#6b5245", "#4b3830", "#3a2b2d"), ("#ebe2d1", "#bba987", "#5a483c", "#3c2f29", "#2a2220"))[stage]
        HO, HO2 = (("#d8c09a", "#b89a70"), ("#cfae7c", "#8d6a43"), ("#b99a6c", "#6d5238"))[stage]
        ragged = (P.noise(26, 8) - 0.5) * 0.045 * m + (P.noise(60, 9) - 0.5) * 0.02 * m  # hems follow the locks, not a line
        P.colour(1, WO)
        P.colour(P.noise(9, 2) * 0.55, WO2)
        P.hair(1, [0.95, 1.0, 1.15][stage])
        P.lie(1, (0, -0.6, 0.0))
        P.made(1, "hide")
        z = (p - A3(hd)) / hs
        q = np.abs(P.arm) * [1, 0, 0] + P.arm * [0, 1, 1]
        # how far a point is past the end of the wool, along an arm or a leg (0 on the body, 1 on the bare limb)
        ease = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
        A, B = A3(sh), A3(el)
        along = ((q - A) @ (B - A)) / ((B - A) @ (B - A))
        with P.arms():
            on_arm = P.limb(lerp(sh, el, 0.15), wr, 0.085 * m, 0.07 * m, 0.012, sym=True)
            arm = on_arm * ease((along + ragged * 5 - 0.42) / 0.5)
            arm = np.maximum(arm, P.limb(lerp(el, wr, 0.12), tip, 0.07 * m, 0.08 * m, 0.012, sym=True))
        leg = ease((lerp(kn, an, 0.1)[1] + 0.02 * m - (p[:, 1] + ragged * 1.2)) / (0.075 * m))
        df = np.minimum(d_ball(z, np.array([0, 0.03, 0.078]), np.array([0.1, 0.1, 0.112])), d_limb(z, np.array([0, 0.01, 0.03]), np.array([0, -0.025, nz + 0.01]), 0.082, 0.07)) + ragged * 0.25
        face = P.mask(df, 0.012)
        bare = np.maximum.reduce([arm, leg, face, P.limb(e0, e1, 0.036 * hs, 0.042 * hs, 0.01, sym=True)])
        # the wool shortens towards its hems and is longest on the chest and shoulders
        P.hair(P.ball((0, ch[1] - 0.02, ch[2] + 0.13 * m), (0.12 * m, 0.13 * m, 0.09 * m), 0.04), [1.0, 1.25, 1.4][stage])
        P.hair(P.ball((0, sp[1] - 0.03, 0.06), (0.1 * m, 0.09 * m, 0.1 * m), 0.04), 0.8)
        P.hair(np.maximum(on_arm * ease((along - 0.1) / 0.5), ease((kn[1] + 0.05 * m - p[:, 1]) / (0.08 * m))) * 0.55, 0.5)
        near_face = P.mask(df - 0.03, 0.035)
        P.hair(near_face, np.maximum(0.3, 1 - near_face) * [0.8, 0.8, 1.0][stage])
        dark = np.clip(bare * 1.6 - 0.35, 0, 1)
        if baby:  # a cream face, brown ears, muzzle and socks
            P.colour(face, "#f6e6cf")
            with P.arms():
                mitts = P.limb(lerp(el, wr, 0.75), tip, 0.06, 0.07, 0.014, sym=True)
            socks = np.maximum(P.mask(p[:, 1] - 0.125 + ragged, 0.02), mitts)
            muzzle0 = P.mask(d_ball(z, np.array([0, -0.022, nz + 0.012]), np.array([0.062, 0.046, 0.052])) + ragged * 0.2, 0.014)
            patch = np.maximum(P.limb(e0, e1, 0.034 * hs, 0.042 * hs, 0.01, sym=True), muzzle0 * 0.92)
            P.colour(np.maximum(socks, patch), FA)
            P.colour(np.maximum(socks, patch) * P.noise(12, 4) * 0.6, FA2)
        else:
            P.colour(dark, FA)
            P.colour(dark * P.noise(12, 4) * 0.6, FA2)
        P.hair(np.clip(bare * 1.15, 0, 1), 0.17 if not baby else 0.2)
        P.lie(dark, (0, -0.8, 0))
        muzzle = P.ball(H(0, 0, 0.1), R(0.1, 0.09, 0.12), 0.02)
        P.lie(muzzle, np.stack([np.sign(z[:, 0]) * 0.35, np.full(len(p), 0.25), np.full(len(p), -0.75)], 1))
        # a pale blaze and eye rings
        if not baby:
            P.colour(P.limb(H(0, 0.1, 0.07), H(0, 0.03, 0.15 * ml), 0.013 * hs, 0.02 * hs, 0.012) * 0.75, WO)
            P.colour(P.ball(H(0, -0.035, nz - 0.02), R(0.04, 0.026, 0.04), 0.012) * (0.55 if not grand else 0.85), WO2 if not grand else "#cfc4b2")
        P.colour(P.ball(H(ex, ey, ez), R(er * 1.55, er * 1.35, er * 1.5), 0.006, sym=True) * (0.75 if baby else 0.6), FA2)
        P.hair(P.ball(H(ex, ey, ez + 0.004), R(er * 1.45, er * 1.25, er * 1.5), 0.004, sym=True), 0.0)
        # a small tuft on the poll, between the horns
        top = P.ball(H(0, 0.126, 0.004), R(0.042, 0.04, 0.05), 0.03)
        P.colour(top, WO)
        P.hair(top, [0.6, 0.5, 0.55][stage])
        P.lie(top, (0, 0.2, 0.7))
        P.hair(P.ball(H(0, 0.05, -0.05), R(0.094, 0.09, 0.07), 0.02) * (1 - face), [0.55, 0.55, 0.6][stage])
        # nose, lips, insides of ears
        nose = P.ball(H(0, -0.013, nz), R(0.035, 0.0165, 0.017), 0.004)
        P.colour(nose, NO)
        P.hair(nose, 0)
        P.made(nose, "wet")
        P.colour(P.path([H(0, -0.0425, nz + 0.003), H(0.02, -0.0435, nz - 0.009), H(0.036, -0.035, nz - 0.044)], 0.005 * hs, 0.003) * 0.85, "#2a1a1a")
        inn = P.ball(add(ec, R(0.006, 0.001, 0.0105)), R(0.042, 0.0165, 0.01), 0.004, sym=True, turn=(0.35, 0.1, drop))
        P.colour(inn, "#d79c8b" if baby else "#a8736a")
        P.hair(inn, 0.0)
        P.made(inn, "skin")
        # horn: hooves on all fours and the great curls
        with P.arms():
            hf = P.limb(tb, tc, 0.0185 * m, 0.0165 * m, 0.003, sym=True)
            for u in (-1, 1):
                hf = np.maximum(hf, P.limb(HA + (T - HA) * 0.5 + fwd * u * 0.021 * m, HA + (T - HA) * 1.0 + fwd * u * 0.019 * m, 0.0255 * m, 0.024 * m, 0.003, sym=True) * P.mask(((q - (HA + (T - HA) * 0.42)) @ (HA - T)) / np.linalg.norm(T - HA), 0.004))
        hv = np.maximum(P.mask(p[:, 1] - 0.036, 0.004), hf)
        P.colour(hv, "#3a2c26" if not baby else "#4a372e")
        P.hair(hv, 0)
        P.made(hv, "horn")
        hw = 0
        for i in range(0, len(horn) - 1, 1 if baby else 3):
            j = min(i + (1 if baby else 3), len(horn) - 1)
            seg = P.limb(horn[i][0], horn[j][0], horn[i][1] * 1.12 + 0.002, horn[j][1] * 1.12 + 0.002, 0.003, sym=True)
            if i < 4:
                seg = seg * P.mask(-(p[:, 1] - H(0, 0.09, 0)[1]), 0.006)
            hw = np.maximum(hw, seg)
        under = 0  # the wool lies flat under the collar and the bell
        if not baby:
            d = (p - cc) @ ax
            under = P.mask(np.abs(d) - 0.02 * m, 0.01) * P.mask(np.linalg.norm(p - cc, axis=1) - cr * 1.6, 0.01)
            under = np.maximum(under, P.ball(add(bell, (0, -0.01, -0.02)), (0.045, 0.05, 0.06), 0.012)) * (1 - bare)
        if P.coat:  # the fleece only parts round the horns
            P.hair(np.clip(hw * 1.5, 0, 1), 0.2)
            P.hair(under, 0.22)
            return
        P.colour(hw, HO)
        if not baby:  # growth rings, dark in the grooves, and worn pale tips
            pts = np.array([h[0] for h in horn])
            near = (((np.abs(p) * [1, 0, 0] + p * [0, 1, 1])[:, None] - pts[None]) ** 2).sum(2).argmin(1)
            P.colour(hw * (0.5 - 0.5 * np.sin(near * 2 * math.pi / 5)) ** 2 * 0.9, HO2)
            P.colour(hw * np.clip(near / len(horn) * 1.6 - 0.9, 0, 1), "#4a382a")
        P.hair(hw, 0)
        P.made(hw, "horn")
        P.hair(under, 0.22)
        if not baby:
            band = P.mask(np.abs((p - cc) @ ax) - 0.0215 * m, 0.0015)
            c = 0
            for i in range(32):
                c = np.maximum(c, P.limb(ring[i], ring[i + 1], 0.022 * m, 0.022 * m, 0.002))
            c = c * band * (np.linalg.norm((p - cc) - np.outer((p - cc) @ ax, ax), axis=1) > cr * 0.985)
            P.colour(c, "#2f5fae")
            # where on the band each point lies: across it, and round the neck (the shader weaves the pattern)
            d, turn = (p - cc) @ ax / (0.0225 * m), np.arctan2(p[:, 0], (p - cc) @ up)
            P.lie(P.mask(np.linalg.norm(p - cc, axis=1) - cr * 1.8, 0.001), np.stack([np.clip(d, -1, 1) * 0.5, np.cos(turn) * 0.6, np.sin(turn) * 0.6], 1))
            P.hair(c, 0)
            P.made(c, "cloth")
            b = np.maximum(P.limb(add(bell, (0, 0.0, 0)), add(bell, (0, -0.05, 0)), 0.036, 0.046, 0.002), P.limb(add(bell, (0, 0.02, 0)), tuple(cc + up * (cr + 0.012)), 0.0085, 0.0085, 0.002))
            b = b * (1 - c)
            P.colour(b, "#e0ab3c")
            P.hair(b, 0)
            P.made(b, "metal")
    return S, paint, dict(eyes=eyes, lid=("#ecd9c0", "#4a3831", "#453629")[stage], coat=[0.042, 0.05, 0.056][stage], strand=1.15, curl=1, spread=SPREAD, ease=0.04 * m, lock=[0.25, 0.75, 1.0][stage])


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
    if "spread" in info:
        S.lift(info["spread"])
    plume = "plume" in info
    meshes = []
    body = S.shapes
    for i, tris in enumerate((22000 if plume else skin, coat)):
        S.shapes = body if i == 0 else [s for s in body if not any(s is b for b in S.bare)]
        p, f, n = S.surface(tris)[0]
        bi, bw = S.weights(p, f=f if ease else None, ease=ease)
        ao = S.occlusion(p, n)
        arm = p
        if S.angle:
            arm = S.as_arm(p)
            p, n = S.rest(p, n, bi, bw)
        P = Paint(p, n)
        P.arm = arm
        P.coat = i == 1
        paint(P, p, n)
        P.comb /= np.maximum(1, np.linalg.norm(P.comb, axis=1, keepdims=True))
        fur = np.clip(P.fur / 2, 0, 1)
        m = dict(p=p, n=n, f=f, bi=bi, bw=bw, rgb=np.clip(P.rgb, 0, 1), ao=ao, fur=fur, comb=P.comb, kind=P.kind)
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


def build(name):
    (mesh, coat), rig = make(name[:-1], int(name[-1]))
    data = pack(mesh, coat)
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
