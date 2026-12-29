"""The villagers' bodies and bones: our own men, women, elders and children, shaped out of the human base (human.py).

They are about one unit tall, stockier than life, with big heads, hands and feet that read from afar. Everyone stands
with their arms held out from their sides, so sleeves, flanks and arms are each their own. Used by folk.py.
"""
from __future__ import annotations

import functools

import numpy as np

import human as H

# the bones the crowd in the distance is moved by come first
CORE = ("hips", "spine", "chest", "neck", "head", "clavL", "clavR", "armL", "armR", "foreL", "foreR", "handL", "handR", "thighL", "thighR", "shinL", "shinR",
        "footL", "footR", "toeL", "toeR", "skirtFL", "skirtFR", "skirtBL", "skirtBR", "hemFL", "hemFR", "hemBL", "hemBR", "tail")
# a hand: three bones to every finger, the middle finger first since the hand points along it
DIGITS = ("mid", "ind", "rin", "lit", "thu")
FINE = tuple(f"{d}{j}{s}" for d in DIGITS for j in "123" for s in "LR")
BONES = CORE + FINE
PARENT = dict(spine="hips", chest="spine", neck="chest", head="neck", clav="chest", arm="clav", fore="arm", hand="fore", thigh="hips", shin="thigh", foot="shin", toe="foot",
              skirtF="hips", skirtB="hips", hemF="skirtF", hemB="skirtB", tail="head", **{f"{d}{j}": "hand" if j == 1 else f"{d}{j - 1}" for d in DIGITS for j in (1, 2, 3)})

# which of the base rig's bones each of ours takes over
TAKES = dict(hips=("root", "spine05", "pelvis"), spine=("spine04", "spine03"), chest=("spine02", "spine01", "breast"), neck=("neck",), clav=("clavicle", "shoulder01"), arm=("upperarm",), fore=("lowerarm",),
             hand=("wrist", "metacarpal"), thigh=("upperleg",), shin=("lowerleg",), foot=("foot",), toe=("toe",),
             **{f"{d}{j}": (f"finger{n}-{j}",) for d, n in zip(DIGITS, (3, 2, 4, 5, 1)) for j in (1, 2, 3)})
JOINT = dict(spine="spine-4", chest="spine-2", neck="neck", head="head", clav="clavicle", arm="shoulder", fore="elbow", hand="hand", thigh="upper-leg", shin="knee", foot="ankle", toe="foot-1",
             **{f"{d}{j}": f"finger-{n}-{j}" for d, n in zip(DIGITS, (3, 2, 4, 5, 1)) for j in (1, 2, 3)})


def parent(b):
    up = PARENT.get(b) or PARENT.get(b[:-1])
    return up if up is None or up in BONES else up + b[-1]


@functools.cache
def shares() -> np.ndarray:
    """How much of every base vertex each of our bones moves: (vertices, bones)."""
    W = np.zeros((len(H.base()["v"]), len(BONES)))
    for name, w in H.weights().items():
        stem, side = (name[:-2], name[-1]) if name[-2:] in (".L", ".R") else (name, "")
        own = next((b for b, l in TAKES.items() if any(stem.startswith(p) for p in l)), "head")
        W[:, BONES.index(own if own in BONES else own + side)] += w
    return W / np.maximum(W.sum(1, keepdims=True), 1e-6)


def eased(v, share, wide=0.045):
    """The body with the front of it that `share` marks evened out into one plain, soft swell, for cloth to hang over."""
    f = H.faces("body")
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    c, area = v[f].mean(1), np.linalg.norm(n, axis=1)
    i = np.nonzero(share > 0.01)[0]
    lo, hi = v[i].min(0) - 0.12, v[i].max(0) + 0.12
    front = (n[:, 2] > 0.25 * area) & (c > lo).all(1) & (c < hi).all(1) & (np.abs(c[:, 0]) < 0.17)
    c, area = c[front], area[front]
    d = ((v[i][:, None, :2] - c[None, :, :2]) ** 2).sum(-1)
    w = np.exp(-d / (2 * wide * wide)) * area
    out, k = v.copy(), np.clip(share[i] * 2.5, 0, 1)
    out[i, 2] += ((w * c[None, :, 2]).sum(1) / w.sum(1) - v[i, 2]) * k * k * (3 - 2 * k)
    return out


class Person:
    """One body: `v` every vertex of the base mesh in our proportions (one unit tall for a man), `at` where the bones are."""

    def __init__(self, kind, scale, who, stretch, eyes, face):
        self.kind = kind
        self.kid, self.old, self.fem = kind == "child", kind in ("elder", "granny"), kind in ("woman", "granny")
        # a face at rest is already in a good mood: some of the face's own shapes (no "/" in their names) are part of who they are
        v = H.human(**who, **face)
        if self.fem:
            v = eased(v, sum(w for n, w in H.weights().items() if n.startswith("breast")))
        v = v - [0, H.groups()["joint-ground"].size and v[H.groups()["joint-ground"]].mean(0)[1], 0]
        at = {b: self._joint(v, b) for b in BONES if b[:-1] in JOINT or b in JOINT}
        at["hips"] = H.joint(v, "pelvis")
        # our proportions: every bone stretched along and across, children of a bone carried with it
        W = shares()
        new, move = {}, {}
        for b in BONES:
            if b not in at:
                continue
            s = np.array(stretch.get(b) or stretch.get(b[:-1]) or (stretch["thumb" if b[:3] == "thu" else "fing"] if b in FINE else (1, 1)), float)
            up = parent(b)
            new[b] = at[b] if up is None else move[up](at[b])
            # along the bone (down or out to its child) and across it
            kid = next((c for c in BONES if parent(c) == b and c in at and c[:-1] not in ("thu1", "clav")), None)
            d = at[kid] - at[b] if kid else (at[b] - at[up] if up else np.array([0, 1.0, 0]))
            d = d / np.linalg.norm(d)
            # the trunk may be given its breadth and its depth apart: (along, wide, deep)
            M = np.diag([s[1], s[0], s[2]]) if len(s) == 3 else s[1] * np.eye(3) + (s[0] - s[1]) * np.outer(d, d)
            move[b] = lambda p, a=at[b], n=new[b], M=M: (p - a) @ M.T + n
        out = sum(W[:, BONES.index(b), None] * f(v) for b, f in move.items())
        k = scale / (out[H.groups()["body"]][:, 1].max() - out[H.groups()["body"]][:, 1].min())
        low = out[H.groups()["body"]][:, 1].min()
        self.v = (out - [0, low, 0]) * k
        self.at = {b: (p - [0, low, 0]) * k for b, p in new.items()}
        self._stand()
        # eyes a good deal larger than life, lids and all
        self.warp = np.ones(len(v))
        for e in "lr":
            c, r = self.eye(e)
            d = np.linalg.norm(self.v - c, axis=1) / r
            t = np.clip((d - 1.1) / 1.6, 0, 1)
            g = eyes * (1 - t * t * (3 - 2 * t))
            self.v = c + (self.v - c) * np.stack([1 + g, 1 + g, 1 + g * 0.3], 1)
            ball = H.groups()[f"helper-{e}-eye"]
            self.v[ball] = c + (self.v[ball] - c) * [1, 1, (1 + eyes) / (1 + eyes * 0.3)] - [0, 0, r * eyes * 0.62]
            self.warp += g
        for s in "LR":
            for q, z in (("F", 0.045), ("B", -0.055)):
                self.at["skirt" + q + s] = self.at["thigh" + s] * [0.6, 1, 1] + [0, 0.03 * scale, z * scale]
                self.at["hem" + q + s] = self.at["shin" + s] * [0.9, 1, 1] + [0, 0, z * scale]
        self.size, self.big = k, (stretch.get("head") or (1, 1))[0]
        head = H.groups()["body"]
        w = W[head, BONES.index("head")] > 0.9
        self.skull = np.array([0, (self.v[head[w]][:, 1].max() + self.v[head[w]][:, 1].min()) / 2, self.at["head"][2]])
        self.at["tail"] = self.skull + np.array([0, 0.0, -0.09]) * scale

    def _stand(self, deg=4.6):
        """Bring the feet in under the hips (the base stands astride)."""
        W = shares()
        for s, m in (("L", 1), ("R", -1)):
            a, hip, foot = np.radians(deg) * m, self.at["thigh" + s], self.at["foot" + s].copy()
            R = np.array([[np.cos(a), np.sin(a), 0], [-np.sin(a), np.cos(a), 0], [0, 0, 1]])
            swing = lambda p: (p - hip) @ R.T + hip
            to = swing(foot) - foot
            leg = sum(W[:, BONES.index(b + s), None] for b in ("thigh", "shin"))
            low = sum(W[:, BONES.index(b + s), None] for b in ("foot", "toe"))
            self.v = self.v * (1 - leg - low) + swing(self.v) * leg + (self.v + to) * low
            self.at["shin" + s] = swing(self.at["shin" + s])
            for b in ("foot", "toe"):
                self.at[b + s] = self.at[b + s] + to
        low = self.v[H.groups()["body"]][:, 1].min()
        self.v -= [0, low, 0]
        for b in self.at:
            self.at[b] = self.at[b] - [0, low, 0]

    @staticmethod
    def _joint(v, b):
        n = JOINT.get(b) or JOINT[b[:-1]]
        if b in JOINT:
            return H.joint(v, n) * [0, 1, 1]
        # the base's left is +x, as is ours
        return H.joint(v, b[-1].lower() + "-" + n)

    def expression(self, name):
        """How a face shape (`jawOpen`, `mouthSmileLeft`…) moves every vertex of this person."""
        return H.target(name) * (self.size * self.big * self.warp)[:, None]

    def eye(self, side="l"):
        """Middle and radius of an eyeball."""
        p = self.v[H.groups()[f"helper-{side}-eye"]]
        c = (p.max(0) + p.min(0)) / 2
        return c, (p[:, 1].max() - p[:, 1].min()) / 2


# after the drawings (design/sheets): a broad, sturdy people with big heads, strong arms and big hands and feet
STOCKY = dict(head=(1.52, 1.54), neck=(0.8, 1.25), clav=(1.12, 1.16), arm=(0.94, 1.4), fore=(0.93, 1.34), hand=(1.26, 1.3), fing=(1.12, 1.26), thumb=(1.15, 1.26),
              thigh=(0.84, 1.16), shin=(0.82, 1.2), foot=(1.22, 1.24), toe=(1.18, 1.22), hips=(1, 1.16, 1.12), spine=(0.95, 1.2, 1.14), chest=(0.97, 1.16, 1.1))
# wide-open eyes and an easy mouth for everyone, then each their own face
GLAD = dict(mouthSmileLeft=0.6, mouthSmileRight=0.6, browOuterUpLeft=0.4, browOuterUpRight=0.4, eyeWideLeft=0.9, eyeWideRight=0.9)
OPEN = {"eyes/@eye-scale-incr": 0.75, "eyes/@eye-height2-incr": 0.6, "mouth/mouth-angles-up": 0.5, "mouth/mouth-scale-horiz-incr": 0.35, "eyebrows/eyebrows-trans-up": 0.4, **GLAD}
PEOPLE = dict(
    man=(1.0, dict(sex=1, age=31, muscle=0.78, weight=0.68, race=(0.5, 0.25, 0.25)), STOCKY,
         0.42, {**OPEN, "mouthSmileLeft": 1.0, "mouthSmileRight": 1.0, "mouth/mouth-angles-up": 1.0, "torso/torso-vshape-incr": 0.15, "torso/measure-shoulder-dist-incr": 0.3, "mouth/mouth-scale-horiz-incr": 0.6, "nose/nose-volume-incr": 0.6, "nose/nose-hump-incr": 0.2, "chin/chin-width-incr": 0.6, "chin/chin-prominent-incr": 0.3, "head/head-rectangular": 0.4, "cheek/@cheek-bones-incr": 0.4, "cheek/@cheek-volume-incr": 0.3}),
    woman=(0.96, dict(sex=0, age=25, muscle=0.55, weight=0.62, race=(0.35, 0.35, 0.3)), {**STOCKY, "hand": (1.16, 1.18), "foot": (1.14, 1.14), "arm": (0.94, 1.26), "fore": (0.93, 1.2), "chest": (0.97, 1.13, 1.06)},
           0.46, {**OPEN, "breast/breast-point-decr": 1.0, "mouthSmileLeft": 0.8, "mouthSmileRight": 0.8, "eyes/@eye-scale-incr": 1.0, "head/head-round": 0.6, "nose/nose-point-up": 0.3, "nose/nose-volume-incr": 0.35, "nose/nose-width2-incr": 0.4, "cheek/@cheek-volume-incr": 0.8, "chin/chin-width-decr": 0.15}),
    elder=(0.95, dict(sex=1, age=74, muscle=0.5, weight=0.64, race=(0.5, 0.25, 0.25)), STOCKY,
           0.24, {**OPEN, "nose/nose-volume-incr": 0.6, "nose/nose-hump-incr": 0.5, "nose/nose-scale-vert-incr": 0.3, "ears/@ear-scale-incr": 0.6, "cheek/@cheek-bones-incr": 0.6, "mouth/mouth-angles-up": 1.0, "mouthSmileLeft": 0.95, "mouthSmileRight": 0.95}),
    granny=(0.91, dict(sex=0, age=74, muscle=0.45, weight=0.74, race=(0.45, 0.2, 0.35)), {**STOCKY, "hand": (1.12, 1.1), "foot": (1.08, 1.06)},
            0.28, {**OPEN, "breast/breast-point-decr": 1.0, "head/head-round": 0.7, "nose/nose-volume-incr": 0.5, "cheek/@cheek-volume-incr": 0.9, "mouth/mouth-angles-up": 1.0, "mouth/mouth-scale-horiz-incr": 0.6, "mouthSmileLeft": 0.95, "mouthSmileRight": 0.95}),
    child=(0.7, dict(sex=0.5, age=7.5, muscle=0.5, weight=0.52, race=(0.4, 0.3, 0.3)), {**STOCKY, "head": (1.3, 1.3), "hand": (1.12, 1.12), "foot": (1.1, 1.1)},
           0.42, {**OPEN, "eyes/@eye-scale-incr": 1.0, "head/head-round": 0.5, "cheek/@cheek-volume-incr": 0.8, "nose/nose-point-up": 0.4, "mouth/mouth-scale-horiz-incr": 0.6, "mouthSmileLeft": 0.95, "mouthSmileRight": 0.95}),
)


@functools.cache
def person(kind) -> Person:
    return Person(kind, *PEOPLE[kind])
