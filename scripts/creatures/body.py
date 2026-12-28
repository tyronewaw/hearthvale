"""What every pet's body shares: a skeleton to hang the clay on, and hands, tails and lines."""
from __future__ import annotations

import numpy as np

from sculpt import Paint, Sculpt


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


def face(S: Sculpt, cheek, corner=None):
    """The joints a smile is made of: the round of each cheek, and the corners of the mouth, which go half as far as the jaw."""
    S.joint("cheek", cheek, "head", sym=True)
    if corner:
        S.joint("grin", corner, "head", sym=True)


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


def A3(t):
    return np.array(t, float)


# a stroke along a line, both sides of the face
def _path(self, pts, r, soft):
    w = 0
    for i in range(len(pts) - 1):
        w = np.maximum(w, self.limb(pts[i], pts[i + 1], r, r, soft, sym=True))
    return w


Paint.path = _path
