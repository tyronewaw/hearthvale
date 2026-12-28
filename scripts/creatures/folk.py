"""The villagers, sculpted in the same clay as the god pets: a man, a woman, an elder and a child,
each with two looks (hair and dress), and the hats and tools of the five trades.

usage: python scripts/creatures/folk.py [--preview]
Writes src/assets/folk/<name>.bin (three levels of detail in one file) and rig.json;
previews go to shots/folk.png.

Everyone is about one unit tall here (the game draws them at 0.6). Skin, dyed cloth, hair and sash
are left pale: each villager brings their own colours. src/render/folk.ts reads the files,
src/render/folk-anim.ts moves the bones.
"""
from __future__ import annotations

import json
import math
import multiprocessing
import os
import struct
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Paint, Sculpt, rot, smin  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
OUT = os.path.join(ROOT, "src", "assets", "folk")

# whose colour a piece takes: its own, or the villager's skin, cloth, hair or sash
OWN, SKIN, CLOTH, HAIR, SASH = range(5)


def add(a, b):
    return tuple(x + y for x, y in zip(a, b))


class Folk:
    """Joints for one body. `s` scales the limbs about, `head` the head."""

    def __init__(self, *, hip, knee, ankle, waist, chest, neck, head, shoulder, elbow, wrist, broad=1.0, depth=1.0):
        self.hip, self.knee, self.ankle, self.waist, self.chest, self.neck, self.head = hip, knee, ankle, waist, chest, neck, head
        self.shoulder, self.elbow, self.wrist, self.b, self.d = shoulder, elbow, wrist, broad, depth

    def bones(self, S: Sculpt):
        S.joint("hips", (0, self.hip[1] + 0.03, 0))
        S.joint("chest", self.chest, "hips")
        S.joint("head", self.neck, "chest")
        S.joint("arm", self.shoulder, "chest", sym=True)
        S.joint("fore", self.elbow, "arm", sym=True)
        S.joint("hand", self.wrist, "fore", sym=True)
        S.joint("thigh", self.hip, "hips", sym=True)
        S.joint("shin", self.knee, "thigh", sym=True)
        S.joint("foot", self.ankle, "shin", sym=True)
        return S


def shell(S, fn, lo, hi, bone, k=0.012, op="+"):
    S._add(fn, lo, hi, bone, k, op)


def drape(y0, y1, r0, r1, thick, folds=0, amp=0.0, z=0.0, belly=0.0):
    """A hanging tube of cloth from y0 (top) down to y1, with elliptical ends r = (rx, rz) and soft folds that deepen to the hem."""
    def fn(p):
        t = np.clip((y0 - p[..., 1]) / (y0 - y1), 0, 1)
        rx, rz = r0[0] + (r1[0] - r0[0]) * t + belly * np.sin(t * math.pi), r0[1] + (r1[1] - r0[1]) * t + belly * np.sin(t * math.pi)
        a = np.arctan2(p[..., 0] / rx, (p[..., 2] - z) / rz)
        q = np.sqrt((p[..., 0] / rx) ** 2 + ((p[..., 2] - z) / rz) ** 2)
        rad = q * np.sqrt((rx * np.sin(a)) ** 2 + (rz * np.cos(a)) ** 2)
        base = np.sqrt((rx * np.sin(a)) ** 2 + (rz * np.cos(a)) ** 2) + amp * t * np.cos(a * folds + np.sin(a * 2.0) * 0.8)
        d = np.abs(rad - base) - thick / 2
        dy = np.maximum(p[..., 1] - y0, y1 + 0.006 * np.cos(a * folds + 1.0) * (amp > 0) - p[..., 1])
        return np.maximum(d, dy) * 0.85
    m = max(r0[0], r1[0], r0[1], r1[1]) + amp + thick + abs(belly)
    return fn, (-m, y1 - 0.01, z - m), (m, y0, z + m)


def ring(c, rx, rz, r, turn=0.0, wave=0.0, n=0):
    """A cord or band round a middle: an elliptical hoop, tipped by `turn` about x."""
    R = rot(turn, 0, 0)

    def fn(p):
        q = (p - np.array(c)) @ R
        a = np.arctan2(q[..., 0] / rx, q[..., 2] / rz)
        s = np.stack([rx * np.sin(a), wave * np.cos(a * n), rz * np.cos(a)], -1)
        return np.linalg.norm((q - s) / np.array([1, 1, 1]), axis=-1) - r
    m = max(rx, rz) + r + abs(wave)
    return fn, add(c, (-m, -m * abs(math.sin(turn)) - r - abs(wave) - 0.002, -m)), add(c, (m, m * abs(math.sin(turn)) + r + abs(wave) + 0.002, m))


HEAD = {"man": 1.2, "woman": 1.18, "elder": 1.19, "child": 1.2}

# ------------------------------------------------------------------ bodies

def body(F: Folk, kind: str) -> Sculpt:
    """Bare skin: head with a face, neck, arms with hands, legs with feet, and a plain trunk under the clothes."""
    S = F.bones(Sculpt())
    kid, old, fem = kind == "child", kind == "elder", kind == "woman"
    hx, hy, hz = F.head
    hs = HEAD[kind]
    H = lambda x, y, z: (hx + x * hs, hy + y * hs, hz + z * hs)
    R = lambda *r: tuple(v * hs for v in r)
    b, d = F.b, F.d
    # trunk
    S.ball((0, F.hip[1] + 0.03, 0), (0.092 * b, 0.07, 0.07 * d), "hips", 0.04)
    S.ball((0, F.waist, 0.004), (0.086 * b, 0.08, 0.066 * d), "hips", 0.04)
    S.ball((0, F.chest[1] + 0.07, 0.0), (0.108 * b, 0.1, 0.072 * d), "chest", 0.05)
    S.limb((0, F.neck[1] - 0.06, -0.008), H(0, -0.05, -0.012), 0.044 if not fem else 0.037, 0.04 if not fem else 0.034, "head", 0.03)
    # shoulders and arms
    sh, el, wr = F.shoulder, F.elbow, F.wrist
    m = {"man": 1.0, "woman": 0.84, "elder": 0.82, "child": 0.78}[kind]
    S.limb((sh[0] * 0.45, sh[1] + 0.012, -0.005), (sh[0], sh[1], sh[2]), 0.036 * m, 0.041 * m, "arm", 0.045, sym=True)
    S.limb(sh, el, 0.039 * m, 0.029 * m, "arm", 0.03, sym=True)
    S.limb(el, wr, 0.031 * m, 0.0225 * m, "fore", 0.015, sym=True)
    a, w = np.array(el), np.array(wr)
    u = (w - a) / np.linalg.norm(w - a)
    # a big mitten hand with a thumb and a crease of fingers: hands that read from far away
    g = {"man": 1.0, "woman": 0.88, "elder": 0.95, "child": 0.8}[kind]
    c = w + u * 0.034 * g
    S.ball(tuple(c), (0.019 * g, 0.032 * g, 0.028 * g), "hand", 0.014, sym=True, turn=(-0.12, 0, 0.12))
    for i, off in enumerate((0.0195, 0.0065, -0.0065, -0.0185)):
        k = w + u * 0.055 * g + np.array([0, 0, off * g])
        e = k + u * (0.034 - 0.004 * abs(i - 1.3)) * g + np.array([-0.006, 0, 0.002]) * g
        S.limb(tuple(k), tuple(e), 0.0092 * g, 0.0078 * g, "hand", 0.006, sym=True)
    t0 = w + u * 0.018 * g + np.array([-0.004, 0, 0.022]) * g
    S.limb(tuple(t0), tuple(t0 + (u * 0.03 + np.array([-0.006, 0, 0.018])) * g), 0.0105 * g, 0.0085 * g, "hand", 0.01, sym=True)
    # legs, calves, and good solid feet
    hp, kn, an = F.hip, F.knee, F.ankle
    S.limb((hp[0], hp[1] - 0.01, hp[2]), kn, 0.053 * m, 0.036 * m, "thigh", 0.03, sym=True)
    S.limb(kn, an, 0.034 * m, 0.0235 * m, "shin", 0.018, sym=True)
    S.ball(add(kn, (0.004, -0.06 * (kn[1] / 0.27), -0.013)), (0.028 * m, 0.05 * (kn[1] / 0.27), 0.026 * m), "shin", 0.02, sym=True)
    S.ball(add(kn, (0, 0.002, 0.018)), 0.022 * m, "shin", 0.02, sym=True)
    f = {"man": 1.0, "woman": 0.88, "elder": 0.95, "child": 0.82}[kind]
    S.limb((an[0], 0.024 * f, an[2] - 0.012), (an[0] + 0.012, 0.018 * f, an[2] + 0.07 * f), 0.024 * f, 0.0225 * f, "foot", 0.016, sym=True)
    S.ball((an[0] + 0.004, 0.018 * f, an[2] + 0.082 * f), (0.011 * f, 0.012 * f, 0.016 * f), "foot", 0.008, sym=True)
    S.ball((an[0] + 0.019, 0.016 * f, an[2] + 0.076 * f), (0.015 * f, 0.011 * f, 0.016 * f), "foot", 0.008, sym=True)
    shell(S, lambda p: p[..., 1] - 0.0015, (-1, -0.1, -1), (1, 0.0015, 1), "footL", 0.004, "-")

    # head: a round skull and a face with something to say for itself, broad and simple enough to read from afar
    S.ball(H(0, 0.024, -0.01), R(*((0.095, 0.089, 0.097) if kid else (0.088, 0.09, 0.095))), "head", 0.03)
    S.ball(H(0, -0.02, 0.02), R(0.07, 0.06, 0.064), "head", 0.04)
    jaw = {"man": ((0, -0.052, 0.018), (0.062, 0.044, 0.06)), "woman": ((0, -0.05, 0.022), (0.046, 0.041, 0.053)),
           "elder": ((0, -0.052, 0.02), (0.05, 0.043, 0.056)), "child": ((0, -0.043, 0.02), (0.054, 0.034, 0.05))}[kind]
    S.ball(H(*jaw[0]), R(*jaw[1]), "head", 0.04)
    cheek = {"man": ((0.046, -0.012, 0.05), (0.026, 0.02, 0.022)), "woman": ((0.043, -0.015, 0.052), (0.027, 0.023, 0.022)),
             "elder": ((0.046, -0.006, 0.052), (0.024, 0.015, 0.02)), "child": ((0.044, -0.03, 0.043), (0.035, 0.03, 0.03))}[kind]
    S.ball(H(*cheek[0]), R(*cheek[1]), "head", 0.03, sym=True)
    if kind == "man":
        S.ball(H(0.044, -0.052, -0.002), R(0.022, 0.024, 0.03), "head", 0.03, sym=True)  # the corners of the jaw
        S.ball(H(0, -0.084, 0.052), R(0.026, 0.016, 0.019), "head", 0.025)
    else:
        S.ball(H(0, -0.077, 0.052) if not kid else H(0, -0.068, 0.052), R(0.017, 0.012, 0.015), "head", 0.025)
    # eyes: round under the lids, in shallow sockets below the brow
    ex, ey = (0.0375, 0.002) if kid else (0.0345, 0.0085)
    S.ball(H(ex, ey + 0.002, 0.092), R(0.024, 0.017, 0.013), "head", 0.018, "-", sym=True)
    S.ball(H(ex, ey, 0.0625), 0.0215 * hs, "head", 0.005, sym=True)
    if not kid:
        S.limb(H(0.012, 0.035, 0.083), H(0.056, 0.034, 0.064), (0.0125 if kind in ("man", "elder") else 0.0085) * hs, 0.0085 * hs, "head", 0.018, sym=True)
    if kid:
        S.ball(H(0, -0.0165, 0.09), R(0.0115, 0.0095, 0.011), "head", 0.012)
    else:
        nose = {"man": 1.12, "woman": 0.84, "elder": 1.3}[kind]
        S.limb(H(0, 0.024, 0.082), H(0, -0.015, 0.096 + 0.009 * nose), 0.0085 * hs * nose, 0.014 * hs * nose, "head", 0.014)
        S.ball(H(0.0125 * nose, -0.0175, 0.092), R(0.0085 * nose, 0.0075 * nose, 0.01), "head", 0.007, sym=True)
    # lips, over a dent below the nose
    w = 0.015 if kid else 0.02
    S.ball(H(0, -0.042, 0.083), R(w, 0.0052, 0.008), "head", 0.008)
    S.ball(H(0, -0.0535, 0.08), R(w * 0.8, 0.006, 0.0085), "head", 0.008)
    # ears
    S.ball(H(0.089, -0.002, -0.006), R(0.012, 0.025, 0.017), "head", 0.01, sym=True, turn=(0.15, 0.5, 0))
    S.ball(H(0.097, -0.001, -0.001), R(0.007, 0.014, 0.0085), "head", 0.006, "-", sym=True)
    S.focus.append((np.array(H(0, -0.01, 0.06)), 0.085 * hs, 2.0))
    return S


MAN = Folk(hip=(0.052, 0.45, 0), knee=(0.066, 0.258, 0.012), ankle=(0.07, 0.058, -0.012), waist=0.53, chest=(0, 0.59, -0.004), neck=(0, 0.765, -0.004), head=(0, 0.9, 0.012),
           shoulder=(0.128, 0.722, -0.006), elbow=(0.18, 0.588, -0.014), wrist=(0.214, 0.468, 0.014), broad=1.1, depth=1.08)
WOMAN = Folk(hip=(0.05, 0.445, 0), knee=(0.058, 0.255, 0.01), ankle=(0.058, 0.055, -0.012), waist=0.53, chest=(0, 0.583, -0.004), neck=(0, 0.742, -0.004), head=(0, 0.876, 0.012),
             shoulder=(0.103, 0.702, -0.006), elbow=(0.15, 0.578, -0.014), wrist=(0.187, 0.462, 0.012), broad=0.94, depth=0.96)
ELDER = Folk(hip=(0.05, 0.42, -0.012), knee=(0.066, 0.24, 0.02), ankle=(0.07, 0.056, -0.012), waist=0.495, chest=(0, 0.555, -0.016), neck=(0, 0.712, 0.022), head=(0, 0.836, 0.054),
             shoulder=(0.112, 0.67, 0.0), elbow=(0.168, 0.55, -0.02), wrist=(0.198, 0.44, 0.022), broad=1.0, depth=1.12)
CHILD = Folk(hip=(0.04, 0.27, 0), knee=(0.048, 0.155, 0.01), ankle=(0.05, 0.042, -0.01), waist=0.325, chest=(0, 0.365, -0.002), neck=(0, 0.468, -0.002), head=(0, 0.602, 0.01),
             shoulder=(0.08, 0.442, -0.004), elbow=(0.118, 0.36, -0.008), wrist=(0.143, 0.29, 0.01), broad=0.82, depth=0.95)


# ------------------------------------------------------------------ pieces laid over the body

class Piece:
    """One thing worn: clay, whose colour it takes, its paint, how many triangles it gets, and which of the two looks has it (0 = both)."""

    def __init__(self, S, tint, col, tris, look=0, res=0.0055, weigh=None, paint=None, hem=None):
        self.S, self.tint, self.col, self.tris, self.look, self.res, self.weigh, self.paint, self.hem = S, tint, col, tris, look, res, weigh, paint, hem


def skirted(F, top, hem):
    """Weights for a skirt: the waist stays with the hips and the hem swings with the legs."""
    def w(names, p):
        u = np.clip((top - p[:, 1]) / (top - hem), 0, 1)
        front = np.clip(0.5 + p[:, 2] * 9, 0, 1)  # the lap goes with the thighs, or knees would come through it
        t = (1 - np.clip(1 - u * 2.6, 0, 1) ** 2) * front + u ** 0.8 * 0.86 * (1 - front)
        s = np.clip(0.5 + p[:, 0] / (F.hip[0] * 2.6), 0, 1)
        s = s * s * (3 - 2 * s)
        W = np.stack([1 - t, t * s, t * (1 - s)], 1)
        ids = np.array([names.index(n) for n in ("hips", "thighL", "thighR")])
        order = np.argsort(-W, axis=1)
        return ids[order], np.take_along_axis(W, order, 1)
    return w


def only(bone):
    def w(names, p):
        i = np.zeros((len(p), 2), int) + names.index(bone)
        return i, np.tile([1.0, 0.0], (len(p), 1))
    return w


def like(F, kind):
    """Move just as the body underneath does, or it would show through when the arms go up."""
    S = body(F, kind)
    return lambda names, p: S.weights(p, soft=0.02)


def tunic(F, kind):
    """The dyed cloth: a sleeveless top that hugs the trunk, open at the neck."""
    S = F.bones(Sculpt())
    b, d = F.b, F.d
    t = 0.0145
    S.ball((0, F.waist, 0.004), (0.086 * b + t, 0.085, 0.066 * d + t), "hips", 0.04)
    S.ball((0, F.chest[1] + 0.07, 0.0), (0.108 * b + t, 0.1 + t, 0.072 * d + t), "chest", 0.05)
    m = {"man": 1.0, "woman": 0.84, "elder": 0.82, "child": 0.78}[kind]
    sh, el = F.shoulder, F.elbow
    S.limb((sh[0] * 0.45, sh[1] + 0.012, -0.005), sh, 0.036 * m + t, 0.041 * m + t, "arm", 0.04, sym=True)
    if kind != "man":
        e = tuple(np.array(sh) * 0.45 + np.array(el) * 0.55)
        S.limb(sh, e, 0.039 * m + t, 0.042 * m + t, "arm", 0.02, sym=True)
        q = tuple(np.array(el) * 1.05 + (np.array(el) - np.array(sh)) * 0.1)
        S.ball(tuple(np.array(e) + (np.array(el) - np.array(sh)) * 0.23), (0.06 * m,) * 3, "arm", 0.006, "-", sym=True)
    else:
        S.ball(add(sh, (0.058, -0.03, 0)), (0.044, 0.05, 0.08), "arm", 0.008, "-", sym=True)
    # neckline
    n = F.neck
    S.ball((0, n[1] + 0.012, 0.018), (0.056 * (1 if kind == "man" else 0.95), 0.055, 0.06), "chest", 0.012, "-")
    if kind in ("man", "woman"):
        S.ball((0, n[1] - 0.05, 0.085 * d), (0.022, 0.05, 0.04), "chest", 0.015, "-")
    shell(S, lambda p: p[..., 1] - (F.waist - 0.03), (-1, -1, -1), (1, F.waist - 0.03, 1), "hips", 0.004, "-")
    return S


def cloth_paint(P, p, n, hem, top):
    """Pale for the dye, with the distance up from the hem carried in green for the woven border."""
    P.rgb[:] = 1
    P.rgb[:, 1] = np.clip((p[:, 1] - hem) / 0.25, 0, 1)


def skirt(F, y0, y1, r0, r1, folds, amp, thick=0.014):
    S = F.bones(Sculpt())
    shell(S, *drape(y0, y1, r0, r1, thick, folds, amp), "hips")
    return S


def cord(F, y, rx, rz, r, turn=0.0, wave=0.0, n=0, bone="hips", z=0.0):
    S = F.bones(Sculpt())
    shell(S, *ring((0, y, z), rx, rz, r, turn, wave, n), bone)
    return S


def wraps(F, kind):
    """Leather bound round the wrists and ankles, and foot straps."""
    S = F.bones(Sculpt())
    el, wr, an, kn = map(np.array, (F.elbow, F.wrist, F.ankle, F.knee))
    m = {"man": 1.0, "woman": 0.84, "elder": 0.82, "child": 0.78}[kind]
    S.limb(tuple(wr + (el - wr) * 0.12), tuple(wr + (el - wr) * 0.42), 0.0275 * m, 0.031 * m, "fore", 0.004, sym=True)
    S.limb(tuple(an + (kn - an) * 0.03), tuple(an + (kn - an) * (0.38 if kind == "man" else 0.2)), 0.029 * m, 0.034 * m, "shin", 0.004, sym=True)
    f = {"man": 1.0, "woman": 0.88, "elder": 0.95, "child": 0.82}[kind]
    S.limb((an[0], 0.012 * f, an[2] - 0.014), (an[0] + 0.012, 0.007 * f, an[2] + 0.074 * f), 0.0275 * f, 0.026 * f, "foot", 0.01, sym=True)
    S.limb((an[0], 0.02 * f, an[2] - 0.012), (an[0] + 0.004, 0.02 * f, an[2] + 0.035 * f), 0.0275 * f, 0.026 * f, "foot", 0.01, sym=True)
    shell(S, lambda p: np.maximum(p[..., 1] - 0.0, -9.0), (-1, -0.1, -1), (1, 0, 1), "footL", 0.002, "-")
    return S


def mantle(F, kind):
    """A hide thrown over the shoulders, ragged along its edge, tied at the throat."""
    S = F.bones(Sculpt())
    sx, sy = F.shoulder[0], F.shoulder[1]
    b, d = F.b, F.d
    S.ball((0, sy - 0.02, -0.01), (sx + 0.078, 0.102, 0.118 * d), "chest", 0.02)
    S.ball((0, sy - 0.075, -0.055), (sx * 1.05, 0.13, 0.062 * d), "chest", 0.03)
    # hollow, open down the front, cut ragged below
    S.ball((0, sy - 0.05, -0.002), (sx + 0.062, 0.094, 0.1 * d), "chest", 0.006, "-")
    S.ball((0, sy + 0.05, 0.02), (0.062, 0.06, 0.066), "chest", 0.01, "-")
    S.ball((0, sy - 0.09, 0.115 * d), (0.046, 0.13, 0.07), "chest", 0.012, "-")

    def ragged(p):
        a = np.arctan2(p[..., 0], -p[..., 2])
        y = sy - 0.062 - 0.075 * np.clip(np.cos(a), 0, 1) - 0.012 * np.abs(np.sin(a * 7.0)) - 0.006 * np.sin(a * 17.0)
        return (p[..., 1] - y) * 0.8
    shell(S, ragged, (-1, -1, -1), (1, sy - 0.03, 1), "chest", 0.004, "-")
    return S


def strands(S, H, R, pts, r, k=0.012, sym=False, bone="head"):
    for a, b in zip(pts[:-1], pts[1:]):
        S.limb(H(*a), H(*b), r * R, r * R * 0.96, bone, k, sym=sym)


def hair(F, kind, look):
    """Hair in locks, each a tapering tress laid over the skull, so it falls, curls and ends in points."""
    S = F.bones(Sculpt())
    hx, hy, hz = F.head
    hs = HEAD[kind]
    H = lambda x, y, z: (hx + x * hs, hy + y * hs, hz + z * hs)
    R = lambda *r: tuple(v * hs for v in r)
    rnd = np.random.default_rng(7 + look + 10 * len(kind))
    wide = 0.006 if kind == "child" else 0.0

    def at(az, pol, out=1.0):
        """A place on the head: `az` round from the front, `pol` down from the crown (degrees)."""
        a, q = math.radians(az), math.radians(pol)
        return ((0.095 + wide) * out * math.sin(q) * math.sin(a), 0.026 + 0.093 * out * math.cos(q), -0.012 + 0.1 * out * math.sin(q) * math.cos(a))

    def cap(gx=0.0, gy=0.0, gz=0.0):
        S.ball(H(0, 0.028, -0.014), R(0.09 + wide + gx, 0.088 + gy, 0.094 + gz), "head", 0.01)

    def face(y=0.03, w=0.07, z=0.1, h=0.088):  # open the front so the face shows
        S.ball(H(0, y - 0.05, z), R(w, h, 0.06), "head", 0.008, "-")

    def nape(y):
        shell(S, lambda p: p[..., 1] - (hy + y * hs), (-1, 0, -1), (1, hy + y * hs, 1), "head", 0.01, "-")

    def ears():
        S.ball(H(0.097, -0.018, 0.002), R(0.022, 0.034, 0.024), "head", 0.008, "-", sym=True)

    def tress(pts, r, k=0.0035, tip=0.2):
        """A lock through points in head space, thickest in the middle."""
        n = len(pts)
        prof = [0.55 + 0.45 * math.sin(math.pi * min(1, (i / (n - 1)) * 1.35 + 0.15)) if i < n - 1 else tip for i in range(n)]
        for i in range(n - 1):
            S.limb(H(*pts[i]), H(*pts[i + 1]), r * hs * prof[i], r * hs * prof[i + 1], "head", k)

    def lock(az, p0, p1, r=0.017, swing=0.0, out=1.0, flick=0.0, k=0.0035, tip=0.2, n=5):
        q = [at(az + swing * (i / (n - 1)) ** 1.5, p0 + (p1 - p0) * i / (n - 1), out + flick * (i / (n - 1)) ** 3) for i in range(n)]
        tress(q, r, k, tip)

    def beard(long=0.0, r=0.017):
        """From in front of the ears round the jaw, in tresses that point down."""
        for x, y, z, l in ((0.081, -0.018, 0.018, 0.03), (0.075, -0.04, 0.03, 0.036), (0.06, -0.058, 0.05, 0.042), (0.038, -0.068, 0.066, 0.05), (0.013, -0.07, 0.074, 0.056)):
            for m in (1, -1):
                w = rnd.uniform(-0.004, 0.004)
                l2 = l + long * (1.15 - x / 0.075) * (1 + 0.1 * m)
                tress([(m * x, y + 0.014, z - 0.004), (m * x * 0.98, y - l2 * 0.45, z + 0.006), (m * (x * 0.8 + w), y - l2, z - 0.004 - long * 0.03)], r)

    def moustache(r=0.0088, droop=0.02):
        for m in (1, -1):
            tress([(m * 0.003, -0.0315, 0.1), (m * 0.021, -0.034, 0.096), (m * 0.036, -0.034 - droop, 0.083)], r, 0.004, 0.3)

    def brows(r, y=0.042):
        for m in (1, -1):
            tress([(m * 0.014, y - 0.004, 0.092), (m * 0.034, y + 0.002, 0.087), (m * 0.057, y - 0.004, 0.066)], r, 0.004, 0.4)

    if kind == "man" and look == 1:  # combed back into a topknot, shaved low at the sides
        cap(0.0, 0.001)
        nape(0.012)
        face(0.034)
        ears()
        for az in range(-165, 181, 30):
            lock(az, 8, 58 if abs(az) < 40 else 70 if abs(az) < 100 else 78, 0.0215, tip=0.5)
        S.limb(H(0, 0.105, -0.026), H(0, 0.122, -0.028), 0.017 * hs, 0.0155 * hs, "head", 0.006)
        S.ball(H(0, 0.143, -0.032), R(0.03, 0.025, 0.03), "head", 0.004)
        for a in range(0, 360, 72):
            t = math.radians(a)
            tress([(0.012 * math.cos(t), 0.158, -0.032 + 0.012 * math.sin(t)), (0.03 * math.cos(t + 0.5), 0.15, -0.032 + 0.03 * math.sin(t + 0.5)), (0.024 * math.cos(t + 1), 0.13, -0.031 + 0.024 * math.sin(t + 1))], 0.011)
        tress([(0, 0.155, -0.045), (0.004, 0.158, -0.07), (0.014, 0.142, -0.092)], 0.012)
    elif kind == "man":  # a wind-blown thatch and a full beard
        cap(0.002, 0.002, 0.002)
        nape(-0.03)
        face(0.034, 0.072)
        ears()
        for az, p1 in ((-52, 66), (-26, 58), (2, 56), (30, 62), (56, 70)):
            lock(az - 14, 4, p1, 0.021, swing=22, out=1.02, flick=0.12)
        for az in (-100, -78, 80, 102):
            lock(az, 16, 86, 0.02, out=1.0, flick=0.08)
        for az in range(125, 236, 22):
            lock(az, 14, 118, 0.021, swing=8, out=1.0, flick=0.12)
        for az, l in ((-20, 1.25), (60, 1.22), (150, 1.25), (-110, 1.2)):
            lock(az, 6, 34, 0.018, swing=40, out=1.04, flick=l - 1, n=4)
        beard(0.006)
        moustache()
    elif kind == "woman" and look == 1:  # swept up into a coiled bun, with a soft fringe
        cap(0.001, 0.001, 0.001)
        nape(-0.026)
        face(0.03, 0.068)
        ears()
        for az in range(-160, 181, 20):
            if abs(az) > 34:
                lock(az, 22, 84 if abs(az) < 100 else 112, 0.017, tip=0.45)
        for q in ([(0.012, 0.115, 0.03), (0.034, 0.1, 0.068), (0.062, 0.062, 0.071), (0.082, 0.022, 0.052)], [(0.008, 0.115, 0.03), (0.004, 0.106, 0.072), (0.03, 0.08, 0.086), (0.058, 0.05, 0.08)],
                  [(-0.004, 0.115, 0.03), (-0.024, 0.104, 0.07), (-0.05, 0.078, 0.078), (-0.074, 0.036, 0.062)], [(-0.02, 0.112, 0.02), (-0.048, 0.092, 0.056), (-0.075, 0.056, 0.05), (-0.088, 0.018, 0.036)]):
            tress(q, 0.0185)
        S.ball(H(0, 0.118, -0.05), R(0.03, 0.026, 0.03), "head", 0.006)
        for ring_, (rr, y, th) in enumerate(((0.034, 0.108, 0.0155), (0.024, 0.13, 0.0145), (0.009, 0.143, 0.012))):
            S.path([H(rr * math.cos(t), y + 0.006 * math.sin(t * 2), -0.05 + rr * math.sin(t)) for t in np.linspace(ring_, ring_ + 6.0, 10)], [th * hs * (0.8 + 0.2 * math.sin(i)) for i in range(10)], "head", 0.003)
        for m in (1, -1):
            tress([(m * 0.082, 0.03, 0.036), (m * 0.09, -0.01, 0.04), (m * 0.082, -0.05, 0.044), (m * 0.09, -0.078, 0.04)], 0.0075, tip=0.3)
    elif kind == "woman":  # long, from a parting, over the shoulders
        cap(0.003, 0.002, 0.002)
        face(0.03, 0.068)
        S.ball(H(0, -0.055, -0.05), R(0.078, 0.1, 0.045), "head", 0.03)
        S.ball(H(0, -0.14, -0.066), R(0.056, 0.07, 0.026), "head", 0.03)
        for m in (1, -1):
            for j, (a, x, z, y1, zz) in enumerate(((10, 0.084, 0.05, -0.15, 0.07), (24, 0.095, 0.03, -0.185, 0.052), (48, 0.099, 0.004, -0.17, 0.018))):
                c = at(m * a, 34)
                tress([(m * 0.004, 0.121, -0.006 - j * 0.018), (c[0] * 1.02, c[1] * 1.02, c[2]), (m * x * 0.96, 0.03, z), (m * (x + 0.004), -0.045, z - 0.002), (m * (x - 0.008), -0.11, (z + zz) / 2 + 0.006), (m * (x - 0.026), y1, zz)], 0.021 - j * 0.0015, tip=0.25)
        for i, x in enumerate(np.linspace(-0.082, 0.082, 7)):
            tress([(x * 0.2, 0.112, -0.05), (x * 0.85, 0.05, -0.104 + 4.5 * x * x), (x, -0.05, -0.1 + 6 * x * x), (x * 0.95 + 0.004 * (-1) ** i, -0.14, -0.092 + 5 * x * x), (x * 0.72, -0.205 - 0.012 * (i % 2), -0.076 + 4 * x * x)], 0.02, tip=0.2)
    elif kind == "elder" and look == 1:  # bald on top, a long beard
        S.ball(H(0, -0.0, -0.032), R(0.094, 0.054, 0.084), "head", 0.02)
        S.ball(H(0, 0.075, 0.03), R(0.1, 0.07, 0.115), "head", 0.02, "-")
        S.ball(H(0, -0.02, 0.09), R(0.072, 0.09, 0.075), "head", 0.012, "-")
        nape(-0.045)
        ears()
        for az in (*range(110, 251, 20),):
            lock(az, 72, 128, 0.0175, swing=(180 - az) * 0.06, out=1.0, flick=0.13)
        beard(0.13, 0.019)
        tress([(0, -0.08, 0.076), (0.004, -0.14, 0.086), (-0.006, -0.21, 0.08), (0.004, -0.268, 0.066)], 0.026)
        moustache(0.0105, 0.05)
        brows(0.0095)
    elif kind == "elder":  # a low grey bun and a middle parting
        cap(0.002, 0.0, 0.002)
        nape(-0.03)
        face(0.026, 0.068)
        ears()
        for m in (1, -1):
            for j, (a, p) in enumerate(((16, 40), (30, 34), (56, 30))):
                c, e = at(m * a, p), at(m * (88 + j * 14), 84 + j * 8)
                tress([(m * 0.004, 0.12, 0.012 - j * 0.02), c, ((c[0] + e[0]) * 0.56, (c[1] + e[1]) * 0.52, (c[2] + e[2]) * 0.54), e], 0.0195, tip=0.5)
        for az in range(130, 231, 20):
            lock(az, 24, 104, 0.0185, swing=(180 - az) * 0.4, tip=0.5)
        S.ball(H(0, -0.01, -0.118), R(0.034, 0.03, 0.026), "head", 0.008)
        for t0 in (0, 2.1, 4.2):
            tress([(0.03 * math.cos(t0 + t) * (1 - t * 0.16), -0.01 + 0.027 * math.sin(t0 + t) * (1 - t * 0.16), -0.128 - 0.008 * t) for t in (0, 0.8, 1.6, 2.4)], 0.013)
        brows(0.0068)
    elif look == 1:  # a mop that won't lie down
        cap(0.002, 0.004, 0.002)
        nape(-0.024)
        face(0.028, 0.074, 0.104, 0.09)
        ears()
        for az, p1, sw in ((-58, 72, -8), (-32, 62, 14), (-6, 66, 16), (20, 60, 14), (46, 70, 12)):
            lock(az, 6, p1, 0.0225, swing=sw, out=1.02, flick=0.1)
        for az in (-104, -80, 80, 104):
            lock(az, 16, 84, 0.021, out=1.0, flick=0.1)
        for az in range(128, 236, 26):
            lock(az, 14, 116, 0.0225, swing=10, out=1.0, flick=0.15)
        for x, z, tx, ty, tz in ((0.018, 0.0, 0.05, 0.158, 0.012), (-0.016, -0.01, -0.03, 0.164, -0.03), (0.002, 0.02, 0.008, 0.15, 0.05)):
            tress([(x, 0.105, z), ((x + tx) * 0.5, 0.137, (z + tz) * 0.4), (tx, ty, tz)], 0.02)
    else:  # two bunches and a short fringe
        cap(0.002, 0.002, 0.002)
        nape(-0.028)
        face(0.028, 0.072, 0.104, 0.09)
        ears()
        for az, p1 in ((-44, 66), (-22, 63), (0, 65), (22, 62), (44, 67)):
            lock(az * 0.8, 10, p1, 0.0205, swing=az * 0.15, out=1.02, flick=0.05, tip=0.45)
        for m in (1, -1):
            for j, (a, p) in enumerate(((66, 40), (96, 26), (130, 34), (160, 50), (172, 84), (150, 100))):
                c = at(m * a, p)
                tress([at(m * a * 0.94, max(8, p - 24)), c, ((c[0] + m * 0.098) * 0.53, (c[1] + 0.045) * 0.53, (c[2] - 0.03) * 0.55), (m * 0.1, 0.045, -0.03)], 0.019, tip=0.6)
            S.ball(H(m * 0.107, 0.045, -0.03), 0.016 * hs, "head", 0.004)
            for t in range(5):
                q = t * 1.257
                tress([(m * 0.112, 0.045, -0.03), (m * (0.134 + 0.01 * math.cos(q)), 0.038 + 0.016 * math.sin(q), -0.03 + 0.02 * math.cos(q)), (m * (0.142 + 0.01 * math.cos(q)), 0.002 + 0.012 * math.sin(q), -0.032 + 0.022 * math.cos(q)), (m * (0.128 + 0.004 * math.cos(q)), -0.034 - 0.012 * (t % 2), -0.03 + 0.01 * math.cos(q))], 0.0165)
    return S


def beads(F, y, rx, rz, z, turn, r, n):
    """A string of beads round the neck."""
    S = F.bones(Sculpt())
    R = rot(turn, 0, 0)
    for i in range(n):
        a = i / n * 2 * math.pi
        c = R @ np.array([rx * math.sin(a), 0, rz * math.cos(a)]) + np.array([0, y, z])
        S.ball(tuple(c), r * (1.35 if i == 0 else 1), "chest", 0.001)
    return S


def pieces(name):
    if name == "man":
        F = MAN
        top, hem = F.waist + 0.01, 0.315
        rx, rz = 0.086 * F.b, 0.066 * F.d
        return F, [
            Piece(tunic(F, name), CLOTH, "#ffffff", 775, hem=-1, weigh=like(F, name)),
            Piece(skirt(F, top, hem, (rx + 0.014, rz + 0.014), (0.122, 0.104), 9, 0.007), CLOTH, "#ffffff", 760, weigh=skirted(F, top, hem), hem=hem),
            Piece(cord(F, F.waist + 0.002, rx + 0.02, rz + 0.02, 0.0165, 0.05), SASH, "#ffffff", 260, weigh=only("hips")),
            Piece(sash_end(F, rz), SASH, "#ffffff", 130, weigh=skirted(F, top, hem)),
            Piece(mantle(F, name), OWN, "#7d5a38", 560, look=1, paint=hide_paint, weigh=like(F, name)),
            Piece(strap(F), OWN, "#6d452a", 260, look=2, paint=hide_paint, weigh=like(F, name)),
            Piece(wraps(F, name), OWN, "#6d4a30", 420, paint=hide_paint),
            Piece(beads(F, F.neck[1] - 0.028, 0.066, 0.064, 0.016, 0.55, 0.0095, 11), OWN, "#e8dcc0", 420, look=2),
            Piece(hair(F, name, 1), HAIR, "#ffffff", 702, look=1, paint=hair_paint, res=0.0046),
            Piece(hair(F, name, 2), HAIR, "#ffffff", 1026, look=2, paint=hair_paint, res=0.0046),
        ]
    if name == "woman":
        F = WOMAN
        top, hem = F.waist + 0.012, 0.2
        rx, rz = 0.086 * F.b, 0.066 * F.d
        return F, [
            Piece(tunic(F, name), CLOTH, "#ffffff", 875, hem=-1, weigh=like(F, name)),
            Piece(skirt(F, top, hem, (rx + 0.013, rz + 0.013), (0.132, 0.12), 10, 0.0085), CLOTH, "#ffffff", 860, weigh=skirted(F, top, hem), hem=hem),
            Piece(cord(F, F.waist + 0.012, rx + 0.019, rz + 0.019, 0.0185, 0.0), SASH, "#ffffff", 260, weigh=only("hips")),
            Piece(apron(F, rz, top), OWN, "#e6d6b4", 190, look=1, weigh=skirted(F, top, hem), paint=linen_paint),
            Piece(mantle(F, name), OWN, "#a98a62", 520, look=2, paint=hide_paint, weigh=like(F, name)),
            Piece(wraps(F, name), OWN, "#7a5638", 420, paint=hide_paint),
            Piece(beads(F, F.neck[1] - 0.02, 0.058, 0.057, 0.014, 0.5, 0.0092, 11), OWN, "#d9803c", 420),
            Piece(hair(F, name, 1), HAIR, "#ffffff", 972, look=1, paint=hair_paint, res=0.0046),
            Piece(hair(F, name, 2), HAIR, "#ffffff", 1026, look=2, paint=hair_paint, res=0.0046),
        ]
    if name == "elder":
        F = ELDER
        top, hem = F.waist + 0.012, 0.13
        rx, rz = 0.086 * F.b, 0.066 * F.d
        return F, [
            Piece(tunic(F, name), CLOTH, "#ffffff", 825, hem=-1, weigh=like(F, name)),
            Piece(skirt(F, top, hem, (rx + 0.013, rz + 0.013), (0.132, 0.118), 8, 0.0075), CLOTH, "#ffffff", 820, weigh=skirted(F, top, hem), hem=hem),
            Piece(cord(F, F.waist + 0.012, rx + 0.019, rz + 0.019, 0.0155, 0.06), SASH, "#ffffff", 240, weigh=only("hips")),
            Piece(mantle(F, name), OWN, "#8f7a60", 560, paint=hide_paint, weigh=like(F, name)),
            Piece(wraps(F, name), OWN, "#6d4a30", 380, paint=hide_paint),
            Piece(hair(F, name, 1), HAIR, "#ffffff", 1026, look=1, paint=hair_paint, res=0.0046),
            Piece(hair(F, name, 2), HAIR, "#ffffff", 945, look=2, paint=hair_paint, res=0.0046),
        ]
    F = CHILD
    top, hem = F.waist + 0.012, 0.165
    rx, rz = 0.086 * F.b, 0.066 * F.d
    return F, [
        Piece(tunic(F, name), CLOTH, "#ffffff", 700, hem=-1, weigh=like(F, name)),
        Piece(skirt(F, top, hem, (rx + 0.013, rz + 0.013), (0.1, 0.09), 7, 0.0055, 0.013), CLOTH, "#ffffff", 620, weigh=skirted(F, top, hem), hem=hem),
        Piece(cord(F, F.waist + 0.012, rx + 0.017, rz + 0.017, 0.0125, 0.0), SASH, "#ffffff", 220, weigh=only("hips")),
        Piece(wraps(F, name), OWN, "#7a5638", 320, paint=hide_paint),
        Piece(hair(F, name, 1), HAIR, "#ffffff", 972, look=1, paint=hair_paint, res=0.0046),
        Piece(hair(F, name, 2), HAIR, "#ffffff", 918, look=2, paint=hair_paint, res=0.0046),
    ]


def sash_end(F, rz):
    S = F.bones(Sculpt())
    z = rz + 0.034
    y = F.waist
    S.ball((-0.035, y, z - 0.002), (0.018, 0.017, 0.014), "hips", 0.004)
    S.path([(-0.036, y - 0.005, z), (-0.043, y - 0.07, z + 0.014), (-0.046, y - 0.15, z + 0.028)], [0.012, 0.014, 0.017], "hips", 0.004)
    S.path([(-0.03, y - 0.005, z), (-0.022, y - 0.06, z + 0.016), (-0.02, y - 0.11, z + 0.024)], [0.01, 0.012, 0.014], "hips", 0.004)
    return S


def apron(F, rz, top):
    """A panel of undyed linen over the skirt."""
    S = F.bones(Sculpt())

    def fn(p):
        t = np.clip((top - 0.01 - p[..., 1]) / 0.24, 0, 1)
        z = rz + 0.024 + t * 0.058 - (p[..., 0] / 0.1) ** 2 * 0.03
        w = 0.046 + 0.022 * t
        return np.maximum(np.maximum(np.abs(p[..., 2] - z) - 0.0065, np.abs(p[..., 0]) - w), np.maximum(p[..., 1] - top + 0.01, top - 0.25 - p[..., 1])) * 0.85
    shell(S, fn, (-0.08, top - 0.255, 0), (0.08, top, 0.2), "hips")
    return S


def strap(F):
    """A leather strap across the chest, with a pouch at the hip."""
    S = F.bones(Sculpt())
    b, d = F.b, F.d
    c = np.array([0, F.chest[1] + 0.055, 0.0])
    n = np.array([0.74, 0.67, 0.0])
    n /= np.linalg.norm(n)

    def fn(p):
        q = p - c
        k = np.stack([q[..., 0] / (0.108 * b + 0.022), q[..., 1] / 0.132, q[..., 2] / (0.072 * d + 0.0225)], -1)
        r = np.linalg.norm(k, axis=-1)
        return np.maximum(np.abs((r - 1) * 0.085) - 0.0055, np.abs(q @ n) - 0.0145) * 0.8
    shell(S, fn, (-0.16, F.waist - 0.04, -0.12), (0.16, F.neck[1] + 0.03, 0.12), "chest")
    S.ball((0.108, F.waist - 0.035, 0.045), (0.024, 0.032, 0.03), "hips", 0.01)
    return S


def hide_paint(P, p, n, piece):
    """Tanned hide: worn pale at the edges and folds."""
    P.colour(1, piece.col)
    k = P.noise(38, 3)
    P.colour(np.clip((k - 0.5) * 2, 0, 1), "#a98458", 0.45)
    P.colour(np.clip((0.42 - k) * 3, 0, 1), "#4a3020", 0.4)


def linen_paint(P, p, n, piece):
    P.colour(1, piece.col)
    y = p[:, 1]
    lo = y.min()
    for h in (0.018, 0.034):
        P.colour(P.mask(np.abs(y - lo - h) - 0.0035, 0.002), "#b0472e")


def hair_paint(P, p, n, piece):
    """Locks: long streaks that follow the hang of the hair."""
    k = P.noise(np.array([90.0, 9.0, 90.0]), 5) * 0.6 + P.noise(np.array([40.0, 6.0, 40.0]), 8) * 0.4
    P.rgb[:] = (0.66 + 0.5 * k)[:, None]


def skin_paint(P, p, n, F, kind):
    P.rgb[:] = 1


# ------------------------------------------------------------------ hats and tools

GRIP = 0.052  # along the forearm from the wrist to the middle of the fist


def held(S, F):
    """A frame at the right fist: returns f(x, y, z) with y up the handle, z ahead of the knuckles."""
    w, e = np.array(F.wrist) * [-1, 1, 1], np.array(F.elbow) * [-1, 1, 1]
    u = (w - e) / np.linalg.norm(w - e)
    c = w + u * GRIP
    return lambda x, y, z: tuple(c + np.array([x, y, z]))


def gear(name):
    """A trade's hat and tool on the man's bones (the game moves them to fit the others)."""
    F = MAN
    hx, hy, hz = F.head
    big = HEAD["man"] * 1.03
    H = lambda x, y, z: (hx + x * big, hy + y * big, hz + z * big)
    hat, tool = F.bones(Sculpt()), F.bones(Sculpt())
    G = held(tool, F)
    out = []
    if name == "farmer":  # a broad straw hat and a hoe
        def brim(p):
            q = p - np.array(H(0, 0.062, -0.012))
            r = np.hypot(q[..., 0], q[..., 2])
            y = 0.012 - 0.36 * np.maximum(r - 0.085, 0) ** 1.15 + 0.006 * np.sin(np.arctan2(q[..., 0], q[..., 2]) * 3 + 0.6) * r / 0.17
            disc = np.maximum(np.abs(q[..., 1] - y) - 0.0085, r - 0.182)
            k = np.linalg.norm(q / np.array([0.106, 0.088, 0.108]), axis=-1)
            dome = np.maximum((k - 1) * 0.088, -q[..., 1])
            return smin(disc, dome, 0.02) * 0.75
        shell(hat, brim, H(-0.19, -0.03, -0.2), H(0.19, 0.18, 0.18), "head")
        hat.ball(H(0, 0.0, 0.0), (0.095, 0.1, 0.1), "head", 0.004, "-")

        def straw(P, p, n, _):
            P.colour(1, "#dcb662")
            q = p - np.array(H(0, 0, -0.012))
            r = np.hypot(q[:, 0], q[:, 2]) + np.maximum(q[:, 1] - 0.08, 0) * -0.6
            P.colour(0.5 + 0.5 * np.sin(r * 420), "#b98a3c", 0.45)
            P.colour(P.mask(np.abs(np.hypot(q[:, 0], q[:, 2]) - 0.098) - 0.007, 0.004), "#8c5a2c")
        out.append(Piece(hat, OWN, "#dcb662", 900, weigh=only("head"), paint=straw))
        tool.limb(G(0, 0.3, 0), G(0, -0.32, 0), 0.0085, 0.0095, "handR", 0.004)
        tool.limb(G(0, -0.32, 0), G(0, -0.325, 0.03), 0.009, 0.007, "handR", 0.004)
        tool.ball(G(0, -0.335, 0.066), (0.036, 0.008, 0.042), "handR", 0.01, turn=(0.35, 0, 0))
        head = -0.315
    elif name == "forester":  # a green cap with a feather, and an axe
        hat.ball(H(0, 0.05, -0.014), (0.102, 0.082, 0.106), "head", 0.01)
        hat.ball(H(0, -0.055, 0.01), (0.13, 0.1, 0.14), "head", 0.006, "-")
        hat.limb(H(0, 0.115, -0.03), H(0.02, 0.112, -0.115), 0.036, 0.012, "head", 0.04)
        shell(hat, *ring(H(0, 0.05, -0.012), 0.099, 0.103, 0.013, -0.12), "head", 0.006)
        hat.limb(H(0.092, 0.055, -0.01), H(0.118, 0.17, -0.07), 0.011, 0.002, "head", 0.004)

        def cap(P, p, n, _):
            P.colour(1, "#4c7a36")
            P.colour(P.noise(45, 2) ** 2, "#6d9a48", 0.5)
            y = p[:, 1] - hy
            P.colour(P.mask(np.abs(y - 0.05 + (p[:, 2] - hz) * 0.12) - 0.014, 0.003), "#35562a")
            P.colour(P.limb(H(0.092, 0.06, -0.012), H(0.12, 0.175, -0.072), 0.014, 0.008, 0.003), "#e2ddcd")
            P.colour(P.ball(H(0.118, 0.165, -0.066), 0.024, 0.006), "#b8432c")
        out.append(Piece(hat, OWN, "#4c7a36", 760, weigh=only("head"), paint=cap))
        tool.limb(G(0, 0.12, 0), G(0, -0.27, 0.004), 0.0095, 0.0105, "handR", 0.004)

        def bit(p):
            q = p - np.array(G(0, -0.25, 0.0))
            y, z = q[..., 1], q[..., 2]
            w = 0.022 + 0.034 * np.clip(z / 0.085, 0, 1) ** 1.4
            t = 0.0145 * (1 - 0.86 * np.clip(z / 0.09, 0, 1))
            return np.maximum(np.maximum(np.abs(y) - w, np.abs(q[..., 0]) - t), np.maximum(z - 0.09 + (y / 0.056) ** 2 * 0.016, -0.03 - z)) * 0.7
        shell(tool, bit, G(-0.02, -0.32, -0.04), G(0.02, -0.18, 0.1), "handR", 0.004)
        head = -0.2
    elif name == "fisher":  # a sea-green hat of plaited reed, rod and line
        def cone(p):
            q = p - np.array(H(0, 0.05, -0.012))
            r = np.hypot(q[..., 0], q[..., 2])
            y = 0.092 - 0.72 * r + 1.1 * np.maximum(0, r - 0.09) ** 1.4
            return np.maximum(np.abs(q[..., 1] - y) - 0.009, r - 0.15) * 0.68
        shell(hat, cone, H(-0.16, -0.02, -0.18), H(0.16, 0.17, 0.16), "head")
        hat.ball(H(0, 0.145, -0.012), 0.016, "head", 0.01)

        def reed(P, p, n, _):
            q = p - np.array(H(0, 0, -0.012))
            r, a = np.hypot(q[:, 0], q[:, 2]), np.arctan2(q[:, 0], q[:, 2])
            P.colour(1, "#3f9490")
            P.colour((np.sin(a * 22) * np.sin(r * 260) > 0) * 1.0, "#5cb0a4", 0.6)
            P.colour(P.mask(np.abs(r - 0.142) - 0.007, 0.003), "#e4d2a0")
        out.append(Piece(hat, OWN, "#3f9490", 760, weigh=only("head"), paint=reed))
        tool.path([G(0, -0.12, -0.05), G(0, 0.12, 0.05), G(0, 0.42, 0.21), G(0, 0.62, 0.36), G(0, 0.7, 0.47)], [0.0105, 0.0095, 0.0075, 0.0055, 0.004], "handR", 0.004)
        head = 9
    elif name == "builder":  # an orange headband with tails, and a mallet
        shell(hat, *ring(H(0, 0.05, -0.012), 0.107, 0.112, 0.015, -0.2), "head")
        hat.limb(H(0.0, 0.03, -0.124), H(0.03, -0.045, -0.155), 0.0135, 0.0165, "head", 0.006)
        hat.limb(H(0.0, 0.03, -0.124), H(-0.022, -0.06, -0.148), 0.0125, 0.0155, "head", 0.006)

        def band(P, p, n, _):
            a = np.arctan2(p[:, 0], p[:, 2] - hz)
            P.colour(1, "#dd7a34")
            P.colour((np.sin(a * 16) > 0.55) * 1.0, "#f3dfb4", 0.85)
        out.append(Piece(hat, OWN, "#dd7a34", 420, weigh=only("head"), paint=band))
        tool.limb(G(0, 0.09, 0), G(0, -0.2, 0), 0.0095, 0.0105, "handR", 0.004)
        tool.limb(G(0, -0.205, -0.05), G(0, -0.205, 0.05), 0.035, 0.035, "handR", 0.004)
        shell(tool, lambda p: 0.05 - np.abs(p[..., 2] - G(0, 0, 0)[2]), G(-1, -1, -1), G(1, 1, 1), "handR", 0.004, "-")
        head = -0.165
    elif name == "planks":  # an armful of cut timber on the shoulder
        sh = F.shoulder
        for i, (x, y, a) in enumerate(((0.0, 0.0, 0.0), (0.036, 0.008, 0.03), (0.014, 0.034, -0.025))):
            c = np.array([-sh[0] * 0.78 - x, sh[1] + 0.078 + y, 0.02])
            tool.limb(tuple(c + [a * 0.4, 0.05, -0.3]), tuple(c + [-a * 0.4, -0.05, 0.3]), 0.0185, 0.0185, "chest", 0.002)
        head = 9
    else:  # priest: a crown of feathers, and a staff with a sun of gold
        shell(hat, *ring(H(0, 0.045, -0.012), 0.098, 0.101, 0.0125, -0.16), "head")
        cols = ["#c9452f", "#f0b43a", "#3f7fd0", "#f4ead2", "#3f7fd0", "#f0b43a", "#c9452f"]
        tips = []
        for i in range(7):
            a = (i - 3) * 0.36
            L = 0.17 - abs(i - 3) * 0.02
            r0 = np.array(H(math.sin(a) * 0.088, 0.055, -0.012 - math.cos(a) * 0.03 - 0.05))
            dirn = np.array([math.sin(a) * 0.75, 1.0, -0.3])
            dirn /= np.linalg.norm(dirn)
            t = r0 + dirn * L
            tips.append((r0, t))
            m_ = r0 + dirn * L * 0.55
            fl = rot(0, 0, 0)
            hat.limb(tuple(r0), tuple(m_), 0.008, 0.017, "head", 0.002)
            hat.limb(tuple(m_), tuple(t), 0.017, 0.007, "head", 0.002)

        def plume(P, p, n, _):
            P.colour(1, "#c99a45")
            for (r0, t), col in zip(tips, cols):
                u = (t - r0)
                P.colour(P.limb(tuple(r0 + u * 0.12), tuple(t), 0.013, 0.02, 0.002), col)
                P.colour(P.ball(tuple(t), 0.03, 0.01), "#2a2024", 0.75)
            y = p[:, 1] - hy + (p[:, 2] - hz) * 0.16
            P.colour(P.mask(np.abs(y - 0.047) - 0.0125, 0.003), "#f2eee2")
        out.append(Piece(hat, OWN, "#f2eee2", 1100, weigh=only("head"), paint=plume))
        tool.limb(G(0, 0.38, 0), G(0, -0.42, 0), 0.0095, 0.0105, "handR", 0.004)
        c = G(0, 0.44, 0)
        shell(tool, *[f if callable(f) else f for f in hoop(c, 0.052, 0.0095)], "handR", 0.006)
        tool.ball(c, 0.024, "handR", 0.004)
        for i in range(8):
            a = i / 8 * 2 * math.pi
            tool.limb((c[0] + 0.058 * math.cos(a), c[1] + 0.058 * math.sin(a), c[2]), (c[0] + 0.088 * math.cos(a), c[1] + 0.088 * math.sin(a), c[2]), 0.0085, 0.003, "handR", 0.004)
        head = 0.375

    def metal(P, p, n, _):
        y = p[:, 1] - G(0, 0, 0)[1]
        P.colour(1, "#8a5c36")
        P.colour(P.noise(np.array([120.0, 14.0, 120.0]), 4), "#6a4226", 0.6)
        if name == "priest":
            P.colour((y > head) * 1.0, "#f2c04a")
            P.colour(P.ball(G(0, 0.44, 0), 0.027, 0.004), "#fff0b0")
        elif name == "fisher":
            P.colour(P.mask(np.abs((y * 9) % 1 - 0.5) - 0.06, 0.02), "#d9c08a")
        elif name == "builder":
            P.colour((y < head) * 1.0, "#b58a58")
            P.colour(((y < head) & (np.abs(p[:, 2] - G(0, 0, 0)[2]) > 0.044)) * 1.0, "#e0bf8c")
        else:
            P.colour(((y < head) & (p[:, 2] > G(0, 0, 0)[2] - (0.035 if name == "forester" else -0.012))) * 1.0, "#8e98a2")
            P.colour(((y < head) & (p[:, 2] > G(0, 0, 0)[2] + (0.066 if name == "forester" else 0.085))) * 1.0, "#d6dde2")
            P.colour(P.mask(np.abs(y - 0.0) - 0.03, 0.004), "#4e3020")
    if name == "planks":
        def metal(P, p, n, _):  # noqa: F811
            P.colour(1, "#b98a55")
            P.colour(P.noise(np.array([160.0, 160.0, 12.0]), 4), "#8a5e36", 0.6)
            P.colour((np.abs(p[:, 2] - 0.02) > 0.292) * 1.0, "#e2c08c")
    out.append(Piece(tool, OWN, "#8a5c36", 620, weigh=only("chest" if name == "planks" else "handR"), paint=metal))
    return F, out


def hoop(c, r, t):
    def fn(p):
        q = p - np.array(c)
        return np.hypot(np.hypot(q[..., 0], q[..., 1]) - r, q[..., 2]) - t
    return fn, add(c, (-r - t, -r - t, -t)), add(c, (r + t, r + t, t))


# ------------------------------------------------------------------ putting them together

def join(parts):
    o, F = 0, []
    for m in parts:
        F.append(m["f"] + o)
        o += len(m["p"])
    r = {k: np.concatenate([m[k] for m in parts]) for k in parts[0] if k != "f"}
    r["f"] = np.concatenate(F)
    return r


def two(names, bi, bw):
    """The two strongest bones of each point."""
    w = bw[:, :2].copy()
    w[:, 1] = np.maximum(w[:, 1], 0)
    w /= w.sum(1, keepdims=True)
    return bi[:, :2], w


def trim(m, keep):
    f = m["f"][keep[m["f"]].any(1)]
    idx, inv = np.unique(f, return_inverse=True)
    return {k: (inv.reshape(f.shape) if k == "f" else a[idx]) for k, a in m.items()}


def shade(pc, ps, p, n):
    """Soft shadow from the piece itself and from everything else worn."""
    ao = pc.S.occlusion(p, n)
    for q in ps:
        if q is pc or q.look:
            continue
        o = np.zeros(len(p))
        for h, w in ((0.012, 0.8), (0.03, 0.6), (0.06, 0.4)):
            o += w * np.clip((h - q.S.field(p + n * h, 0.16)) / h, 0, 1)
        ao = ao * np.clip(1 - o * 0.4, 0.25, 1)
    return np.clip(ao, 0, 1)


def dress(pc, ps, names, p, n, f):
    """Paint, bones and shadow for points on one piece."""
    bi, bw = two(names, *(pc.weigh(names, p) if pc.weigh else pc.S.weights(p, soft=0.02)))
    P = Paint(p, n)
    P.rgb[:] = 1
    if pc.hem is not None:
        cloth_paint(P, p, n, pc.hem, 0)
    elif pc.paint:
        pc.paint(P, p, n, pc)
    else:
        P.colour(1, pc.col)
    return dict(p=p, n=n, f=f, rgb=np.clip(P.rgb, 0, 1), ao=shade(pc, ps, p, n), tint=np.full(len(p), pc.tint), look=np.full(len(p), pc.look), bi=bi, bw=bw)


TRADES = ("farmer", "forester", "fisher", "builder", "priest", "planks")


class Whole:
    """Several pieces as one solid, for the distance: no insides, no hidden skin."""

    def __init__(self, ps):
        self.ps = ps
        self.S = Sculpt()
        for q in ps:
            add_ = [s for s in q.S.shapes if s.op == "+"]
            lo, hi = np.min([s.lo for s in add_], axis=0), np.max([s.hi for s in add_], axis=0)
            self.S._add(lambda x, q=q: q.S.field(x), lo, hi, "hips", 1e-4, "+")

    def level(self, names, tris, res):
        (p, f, n), = self.S.surface(tris, res=res)
        D = np.stack([q.S.field(p) for q in self.ps], 1)
        who = D.argmin(1)
        m = None
        for i, q in enumerate(self.ps):
            k = who == i
            if not k.any():
                continue
            part = dress(q, self.ps, names, p[k], n[k], None)
            if m is None:
                m = {a: np.zeros((len(p), *v.shape[1:]), v.dtype) for a, v in part.items() if a != "f"}
            for a, v in part.items():
                if a != "f":
                    m[a][k] = v
        m["f"] = f
        return m


def make(name):
    trade = name in TRADES
    F, ps = gear(name) if trade else pieces(name)
    bare = None
    if not trade:
        bare = Piece(body(F, name), SKIN, "#ffffff", 2700, res=0.005)
        ps = [bare, *ps]
    names = list(F.bones(Sculpt()).joints)
    near = []
    for pc in ps:
        (p, f, n), = pc.S.surface(pc.tris, res=pc.res)
        m = dress(pc, ps, names, p, n, f)
        if pc is bare:  # leave out what the clothes always hide
            hid = np.zeros(len(p), bool)
            for q in ps[1:]:
                if q.look == 0 and q.tint == CLOTH:
                    hid |= q.S.field(p, 0.16) < 0.001
                    if q.hem > 0:  # and the legs up inside the skirt
                        hid |= (p[:, 1] > q.hem + 0.02) & (p[:, 1] < F.waist + 0.02) & (np.abs(p[:, 0]) < 0.13)
            m = trim(m, ~hid)
        near.append(m)
    levels = [join(near)]
    for tris, res, small in ((820, 0.009, 0.2), (190, 0.0165, 0.07)) if not trade else ((300, 0.008, 1), (90, 0.013, 1)):
        parts = []
        for look in (0, 1, 2):
            g = [q for q in ps if q.look == look and not (small < 0.2 and q.tint == OWN and look == 0 and not trade)]
            if g:
                k = tris if look == 0 else int(sum(q.tris for q in g) * small)
                parts.append(Whole(g).level(names, k, res))
        levels.append(join(parts))
    return F, names, levels


def pack(levels) -> bytes:
    """Per level: counts, then for each point position + weight of its first bone, normal + tint, colour + shade, bones + look, then the triangles."""
    i8 = lambda a: np.clip(np.round(a * 127), -127, 127).astype(np.int8)
    u8 = lambda a: np.clip(np.round(a * 255), 0, 255).astype(np.uint8)
    out = [struct.pack("<I", len(levels))]
    for m in levels:
        out.append(struct.pack("<II", len(m["p"]), m["f"].size))
        out.append(np.concatenate([np.clip(np.round(m["p"] * 16384), -32767, 32767).astype("<i2"), np.round(m["bw"][:, :1] * 16384).astype("<i2")], 1).tobytes())
        out.append(np.concatenate([i8(m["n"]), m["tint"][:, None].astype(np.int8)], 1).tobytes())
        out.append(np.concatenate([u8(m["rgb"]), u8(m["ao"])[:, None]], 1).tobytes())
        out.append(np.concatenate([m["bi"].astype(np.uint8), m["look"][:, None].astype(np.uint8), np.zeros((len(m["p"]), 1), np.uint8)], 1).tobytes())
        out.append(m["f"].astype("<u2").tobytes())
        if m["f"].size % 2:
            out.append(b"\0\0")
    return b"".join(out)


NAMES = ("man", "woman", "elder", "child", *TRADES)


def make_all(name):
    F, names, levels = make(name)
    return F.bones(Sculpt()).joints, F.head, names, levels


def main():
    os.makedirs(OUT, exist_ok=True)
    args = [a for a in sys.argv[1:] if not a.startswith("--")] or list(NAMES)
    path = os.path.join(OUT, "rig.json")
    rigs = json.load(open(path)) if os.path.exists(path) else {}
    shown = []
    with multiprocessing.Pool(min(4, len(args))) as pool:
        made = pool.map(make_all, args)
    for name, (joints, head, names, levels) in zip(args, made):
        data = pack(levels)
        open(os.path.join(OUT, name + ".bin"), "wb").write(data)
        J = joints
        rigs[name] = dict(bones=[[b, names.index(par) if par else -1, *[round(float(x), 4) for x in at]] for b, (at, par) in J.items()], head=[round(float(x), 4) for x in head])
        print(f"{name}: " + ", ".join(f"{len(m['f'])}" for m in levels) + f" triangles, {len(data) // 1024} KB")
        shown.append((name, levels))
    json.dump(dict(sorted(rigs.items())), open(path, "w"), separators=(",", ":"))
    if "--preview" in sys.argv:
        from folkview import view
        view(shown, os.path.join(ROOT, "shots", "folk.png"), level=next((int(a[7:]) for a in sys.argv if a.startswith("--level")), 0))


if __name__ == "__main__":
    main()
