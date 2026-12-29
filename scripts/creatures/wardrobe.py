"""What the villagers wear: tunics, dresses, robes, mantles and shawls, each cut round its wearer's body (people.py) and
dropped onto it by a cloth simulation (cloth.py). Draped clothes are kept in a cache, because each takes about a minute.

  python wardrobe.py [man.tunic woman.dress …]     drape these (all of them without names), four at a time
"""
from __future__ import annotations

import functools
import hashlib
import inspect
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

import cloth as C
import human as H
import people as P

CACHE = Path(os.environ.get("HEARTHVALE_CACHE", Path.home() / ".cache/hearthvale/cloth"))


class Fit:
    """A body to cut clothes for."""

    def __init__(self, kind):
        self.p = p = P.person(kind)
        self.kind, self.v, self.at = kind, p.v, p.at
        self.k = p.at["armL"][1] / 0.772  # the man's sizes, scaled to this body
        W, f = P.shares(), H.faces("body")
        on = lambda *b: W[:, [P.BONES.index(x) for x in b]].sum(1)
        trunk = on("hips", "spine", "chest", "clavL", "clavR", "neck", "armL", "armR")
        self.near = C.Around(self.v, f[(trunk > 0.3)[f].any(1)])
        solid = trunk + on("foreL", "foreR", "thighL", "thighR", "shinL", "shinR") > 0.4
        self.waist = p.at["hips"][1] + 0.07 * self.k
        s, e = p.at["armL"], p.at["foreL"]
        d = (e - s) / np.linalg.norm(e - s)
        # no forearms beyond the longest cuff: a skirt would catch on them and dry in lumps
        free = (np.stack([np.abs(self.v[:, 0]), self.v[:, 1], self.v[:, 2]], 1) - s) @ d > 0.19 * self.k
        solid &= ~(free & (on("foreL", "foreR") > 0.3))
        self.solid = C.tidy(self.v, f[solid[f].all(1)])

        used = np.unique(f)
        arm, skin = on("armL", "armR", "foreL", "foreR", "handL", "handR", *P.FINE)[used], cKDTree(p.v[used])

        def sleeve(q, length):
            """Beyond the cuff of a sleeve `length` long (positive); only what lies over the arm, never the flank beside it."""
            r = np.stack([np.abs(q[:, 0]), q[:, 1], q[:, 2]], 1) - s
            return np.minimum(r @ d - length, 0.15 * (arm[skin.query(q, k=6, workers=-1)[1]].mean(1) - 0.45))
        self.sleeve = sleeve
        reach = [s, e, p.at["handL"], p.at["mid1L"], 2 * p.at["mid1L"] - p.at["handL"]]

        def armhole(q, length, deep):
            """Where a cloak is open at the side (positive): round the arm beyond the cuff, and a long smooth slit below the shoulder."""
            r = np.stack([np.abs(q[:, 0]), q[:, 1], q[:, 2]], 1)
            near = np.full(len(q), np.inf)
            for a, b in zip(reach, reach[1:]):
                t = np.clip((r - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
                near = np.minimum(near, np.linalg.norm(r - a - t[:, None] * (b - a), axis=1))
            slit = 0.05 * self.k * (1 - np.hypot((r[:, 2] - s[2]) / (0.05 * self.k), (r[:, 1] - s[1] + deep * self.k / 2) / (deep * self.k / 2)))
            hole = -C.smin(near - 0.085 * self.k, np.maximum(-slit, 0.06 * self.k - r[:, 0]), 0.03 * self.k)
            return np.minimum((r - s) @ d - length, hole)
        self.armhole = armhole

    def gown(self, hem, sleeve, flare, ease=0.012, res=0.0068):
        """A shell from the shoulders down to `hem`, belling out below the waist by `flare`."""
        k, y0, y1, a = self.k, self.waist, hem, self.at
        # the trunk's own width and depth at the waist
        t = self.near.v[np.abs(self.near.v[:, 1] - a["hips"][1]) < 0.02 * k]
        t = t[np.abs(t[:, 0]) < 0.2 * k]
        rx, rz, cz = np.abs(t[:, 0]).max() + 0.016 * k, np.ptp(t[:, 2]) / 2 + 0.014 * k, (t[:, 2].max() + t[:, 2].min()) / 2

        def fn(q):
            d = self.near(q)
            d = np.where(np.abs(d) > 0.13 * k, np.abs(d), d) - ease * k  # nothing is that deep inside: it is the far side of a cut leg
            y = q[:, 1]
            w = np.clip((y0 - y) / (y0 - y1), 0, 1.2)
            x, z = rx + flare * w, rz + flare * w
            e = (np.hypot(q[:, 0] / x, (q[:, 2] - cz) / z) - 1) * np.minimum(x, z)
            e = np.maximum(e, np.maximum(y - (y0 + 0.02 * k), (y1 - 0.03) - y))
            return C.smin(d, e, 0.04 * k)
        r = (rx + flare * 1.2 + 0.04, rz + flare * 1.2 + 0.05)
        lo = np.array([-max(r[0], 0.34 * k), y1 - 0.05, cz - max(r[1], 0.17 * k)])
        hi = np.array([max(r[0], 0.34 * k), a["neck"][1] + 0.08 * k, cz + max(r[1], 0.19 * k)])
        g, f = C.shell(fn, lo, hi, res)
        g, f = C.clip(g, f, lambda q: y1 - q[:, 1])
        if sleeve is not None:
            g, f = C.clip(g, f, lambda q: self.sleeve(q, sleeve * k))
        return g, f

    def neckline(self, g, f, wide=0.062, drop=0.7, back=0.0):
        """Open the neck: a ring round it, dipping by `drop` at the front."""
        n, k = self.at["neck"], self.k
        def fn(q):
            front = np.maximum(0, q[:, 2] - n[2] - 0.012 * k)
            return wide * k - np.sqrt((q[:, 0] / 1.08) ** 2 + (q[:, 1] - n[1] - 0.012 * k + drop * front) ** 2 + 0.9 * (q[:, 2] - n[2]) ** 2)
        return C.clip(g, f, fn)

    def belted(self, g, tight=0.32, y=None, width=0.012):
        return np.exp(-(((g[:, 1] - (self.waist if y is None else y)) / (width * self.k)) ** 2)) * tight

    def over(self, *worn):
        """The body with clothes already on it, to drape the next thing over."""
        v, f = [self.solid[0]], [self.solid[1]]
        for name in worn:
            a, b, _ = draped(f"{self.kind}.{name}")
            f.append(b + sum(map(len, v)))
            v.append(a)
        return np.concatenate(v), np.concatenate(f)


    def wrap(self, *worn, low, back=None, sleeve=0.05, ease=0.014, gape=0.03, wide=0.075, drop=0.6, deep=0.25, res=0.0068):
        """A cloak or mantle over the shoulders, down to `low` in front and `back` behind, open by `gape` down the front."""
        k, a = self.k, self.at
        v, f = self.over(*worn)
        d = C.Around(v, f, 1)
        back = low if back is None else back
        lo, hi = v.min(0) - 0.04, v.max(0) + 0.04
        lo[1], hi[1] = min(low, back) - 0.04, a["neck"][1] + 0.08 * k
        hang = lambda q: np.minimum(d(q), d(np.stack([q[:, 0], np.maximum(q[:, 1], a["chest"][1] + 0.09 * k), q[:, 2]], 1)) + 0.25 * np.maximum(0, a["chest"][1] - q[:, 1]))
        g, t = C.shell(lambda q: C.smin(hang(q), d(q), 0.03) - ease * k, lo, hi, res)
        g, t = C.clip(g, t, lambda q: np.interp(q[:, 2], [-0.06 * k, 0.05 * k], [back, low]) - q[:, 1])
        g, t = C.clip(g, t, lambda q: self.armhole(q, sleeve * k, deep))
        g, t = self.neckline(g, t, wide, drop)
        if gape is not None:
            g, t = C.clip(g, t, lambda q: np.where(q[:, 2] > a["neck"][2], (gape + 0.12 * np.maximum(0, a["neck"][1] - q[:, 1])) * k - np.abs(q[:, 0]), -1))
        return C.even(g, t), t, (v, f)


# ---------------------------------------------------------------- the clothes: fit -> points draped, triangles, points as cut

def tunic(t: Fit, hem=0.335, sleeve=0.085, flare=0.045, wide=0.062, drop=0.7, grow=0.08, tight=0.32, bend=0.5, belt=0.0, frames=60, **kw):
    g, f = t.neckline(*t.gown(hem * t.k, sleeve, flare * t.k, **kw), wide, drop)
    g = C.even(g, f)
    return C.drape((g, f), t.solid, grow=grow, cinch=t.belted(g, tight, t.waist + belt * t.k), bend=bend, frames=frames), f, g


def cloak(t: Fit, *worn, grow=0.02, bend=3.0, frames=45, **kw):
    """Hide, wool or fur worn over the rest."""
    g, f, body = t.wrap(*worn, **kw)
    return C.drape((g, f), body, grow=grow, bend=bend, mass=0.4, frames=frames, friction=60), f, g


CUTS = {
    "man.tunic": lambda t: tunic(t),
    "man.singlet": lambda t: tunic(t, hem=0.35, sleeve=0.012, flare=0.05, wide=0.07, drop=1.0, grow=0.06, bend=1.0),
    "woman.dress": lambda t: tunic(t, hem=0.25, sleeve=0.03, flare=0.075, wide=0.074, drop=0.8, grow=0.035, tight=0.42, bend=5.0, belt=0.03),
    "woman.gown": lambda t: tunic(t, hem=0.32, sleeve=0.075, flare=0.06, wide=0.07, drop=0.45, grow=0.04, tight=0.42, bend=3.0),
    "elder.robe": lambda t: tunic(t, hem=0.17, sleeve=0.15, flare=0.055, wide=0.064, drop=0.5, grow=0.07, tight=0.32, bend=1.5),
    "granny.dress": lambda t: tunic(t, hem=0.18, sleeve=0.13, flare=0.075, wide=0.068, drop=0.4, grow=0.06, tight=0.32, bend=1.5),
    "man.mantle": lambda t: cloak(t, "tunic", low=0.69, back=0.6, sleeve=0.03, gape=0.02),
    "elder.cloak": lambda t: cloak(t, "robe", low=0.36, back=0.24, sleeve=0.05, gape=0.045),
    "granny.shawl": lambda t: cloak(t, "dress", low=0.57, back=0.44, sleeve=0.1, gape=0.0, bend=1.5),
    "child.smock": lambda t: tunic(t, hem=0.36, sleeve=0.08, flare=0.05, wide=0.084, drop=0.3, grow=0.05, tight=0.3, bend=1.0),
}


def _key(name):
    src = "".join(inspect.getsource(m) for m in (C, P)) + inspect.getsource(Fit) + inspect.getsource(CUTS[name])
    for fn in (tunic, cloak):
        if fn.__name__ in inspect.getsource(CUTS[name]):
            src += inspect.getsource(fn)
    return hashlib.sha1(src.encode()).hexdigest()[:12]


@functools.cache
def draped(name):
    """One garment, from the cache or freshly draped: its points, triangles, and the points as it was cut."""
    p = CACHE / f"{name}-{_key(name)}.npz"
    if not p.exists():
        v, f, g = CUTS[name](Fit(name.split(".")[0]))
        CACHE.mkdir(parents=True, exist_ok=True)
        np.savez(p, v=v, f=f, g=g)
    d = np.load(p)
    v, k = d["v"], P.person(name.split(".")[0]).at["armL"][1] / 0.772
    if "tunic" in inspect.getsource(CUTS[name]):
        v = pressed(v, d["f"], P.person(name.split(".")[0]).at["hips"][1] + 0.03 * k, k)
    return v, d["f"], d["g"]


def pressed(v, f, top, k):
    """Iron out the odd lump where a skirt's folds met and stuck out, and leave the folds themselves alone."""
    from scipy.spatial import cKDTree
    e = C.edges(f)
    low = np.clip((top - v[:, 1]) / (0.05 * k), 0, 1)
    for _ in range(14):
        n, near = C.normals(v, f), cKDTree(v).query(v, k=70, workers=-1)[1]
        out = ((v - v[near].mean(1)) * n).sum(1) / k
        move = np.clip((out - 0.0045) / 0.004, 0, 1) * low
        for _ in range(5):  # taken in softly, together with what is round it
            s, c = np.zeros(len(v)), np.zeros(len(v))
            for a, b in (e.T, e.T[::-1]):
                np.add.at(s, a, move[b])
                np.add.at(c, a, 1)
            move = np.maximum(move * 0.9, s / np.maximum(c, 1))
        v = v + (v[near].mean(1) - v) * (0.35 * move)[:, None]
    return v


if __name__ == "__main__":
    names = sys.argv[1:] or list(CUTS)
    over = ("man.mantle", "elder.cloak", "granny.shawl")  # these lie on other clothes, so they come last
    if len(names) == 1:
        v, f, _ = draped(names[0])
        print(names[0], len(v), len(f))
    else:
        run, env = [], {**os.environ, "OPENBLAS_NUM_THREADS": "1"}
        for n in sorted(names, key=lambda n: n in over):
            if n in over and run and not any(r.args[-1] in over for r in run):
                [r.wait() for r in run]
            while sum(r.poll() is None for r in run) >= 4:
                next(r for r in run if r.poll() is None).wait()
            run.append(subprocess.Popen([sys.executable, __file__, n], env=env))
        sys.exit(max(r.wait() for r in run))
