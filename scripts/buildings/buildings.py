"""Makes every building in Hearthvale, at three levels of detail, and holds the odds and ends: the totem, a site's
pegs and scaffold, the store's logs and baskets. The buildings themselves are in homes.py (seven sizes of home),
workplaces.py (the Hearth, the work buildings, the Shrine, the creature's pen) and clay.py (the Red tribe's).
All original designs, each held to its drawing in design/sheets/.

usage: python scripts/buildings/buildings.py [name …]     writes src/assets/buildings/<name><lod>.bin and models.json
One run at a time: every run rewrites models.json. Look at them in the game with `npm run buildshots`.
"""
from __future__ import annotations

import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from carpentry import *  # noqa: E402,F403
from carpentry import A, TAU, K_WOOD, Model  # noqa: E402
import banner  # noqa: E402
import comforts  # noqa: E402
import homes  # noqa: E402
import thatching  # noqa: E402
import workplaces  # noqa: E402
from clay import CLAY_BUILD  # noqa: E402
from parts import *  # noqa: E402,F403


def totem(lod):
    """The totem wanderers gather round: the ape, the ram and the cock, one on another, spreading painted wings."""
    m = Model(lod)
    if lod < 2:
        for i in range(9):
            a = i / 9 * TAU
            m.rock((math.sin(a) * 0.22, 0.03, math.cos(a) * 0.22), (0.085, 0.07, 0.07), 600 + i, GREYS[i % 5], ry=a, sub=1)
    m.tube([(0, -0.03, 0), (0, 0.14, 0)], 0.17, OAK, seg(m, 14, 8, 5), caps="flat", lump=0.1)
    s = 0.44
    for i, k in enumerate(("ape", "ram", "cock")):
        q = s * (1 - i * 0.08)
        y = 0.12 + i * 0.425
        head(m, k, (0, y, 0), q)
        if lod < 2 and i < 2:
            m.tube([(0, y + q * 0.93, 0), (0, y + q * 1.03, 0)], q * 0.44, WHITE if i else CREAM, seg(m, 18, 9, 5), K_WOOD, 1 if i else 0, caps="flat")
    # wings behind the top head
    for sd in (-1, 1):
        for i in range(seg(m, 6, 6, 3)):
            a = 0.35 + i * 0.26
            L = 0.46 - abs(i - 1.5) * 0.045
            d, up = A([math.sin(a + 0.35) * sd, math.cos(a + 0.35), 0]), A([0, 0, -1.0])
            side = np.cross(d, up)
            c = A([sd * 0.09, 1.16 - i * 0.032, -0.10 - i * 0.004])
            t = np.linspace(0, 1, seg(m, 7, 4, 3))
            w = 0.052 * np.sin(np.clip(0.18 + t * 0.92, 0, 1) * math.pi) ** 0.6 + 0.004
            mid = c + d * (t * L)[:, None] + A([0, -0.05, 0]) * (t**2)[:, None]
            col, k = ((WHITE, 1), (CREAM, 0), (WHITE, 1), ("#e0a83a", 0), (WHITE, 1), (CREAM, 0))[i]
            P = A([mid - side * w[:, None], mid + A([0, 0, 0.012]), mid + side * w[:, None]])
            for fl in (False, True):
                m.grid(P, np.stack(np.broadcast_arrays(t * L * 2, A([[0], [0.1], [0.2]])), -1), col, K_WOOD, k, 80, flip=fl)
    m.meta = dict(smoke=None, fire=None, r=0.35, h=1.6)
    return m


def described(m, **size):
    m.meta = dict(smoke=None, fire=None, **size)
    return m


def site(lod):
    """A plot pegged out with rope, and some of what's needed laid out round it (one unit across). The timber is
    drawn log by log as it is carried there (goods.ts), on the clear corner at (0.6, 0.56)."""
    m = Model(lod)
    q = 0.86
    pegs = [(-q, -q), (q, -q), (q, q), (-q, q)]
    for i, (x, z) in enumerate(pegs):
        m.tube([(x, -0.04, z), (x + 0.012 * (-1) ** i, 0.19, z)], [0.026, 0.020], OAK, seg(m, 7, 5, 3), caps=seg(m, "round", "flat", None), lump=0.14, seed=i)
        if lod == 0:
            m.tube([(x, 0.12, z), (x, 0.145, z)], 0.030, ROPE, 7, caps=None)
        a, b = A([x, 0.132, z]), A([pegs[(i + 1) % 4][0], 0.132, pegs[(i + 1) % 4][1]])
        if i != 2 and lod < 2:
            m.tube([a, (a + b) / 2 - [0, 0.028, 0], b], 0.0075, "#dcc9a0", seg(m, 4, 3, 3), caps=None)
        for k in range(1, 3) if i != 2 else ():  # rags on the line
            c = a + (b - a) * k / 3 - [0, 0.028, 0]
            e = (b - a) / np.linalg.norm(b - a)
            for fl in (False, True):
                m.grid(A([[c - e * 0.022, c + e * 0.022], [c - e * 0.014 - [0, 0.07, 0], c + e * 0.018 - [0, 0.062, 0]]]), A([(0, 0), (0.1, 0), (0, 0.2), (0.1, 0.2)]), WHITE, K_CLOTH, 1, flip=fl)
    for i in range(9) if lod < 2 else (0, 4, 7):
        r = np.random.default_rng(i + 40)
        m.rock((-0.62 + r.uniform(-0.15, 0.15), 0.035 + 0.06 * (i > 5), 0.54 + r.uniform(-0.13, 0.13)), (0.085, 0.055, 0.07), 700 + i, GREYS[i % 5], ry=i, sub=1)
    for i in range(5) if lod < 2 else (4, 3):
        m.box((0.60, 0.024, 0.085), ASH if i % 2 else PALE, (-0.52 + 0.012 * i, 0.016 + (i // 2) * 0.027, -0.60 + (i % 2) * 0.10), (0, 0.12 + 0.02 * i, 0), seed=i, wob=0.004)
    for i in range(6):  # bundled thatch
        sheaf(m, (0.50 + (i % 3) * 0.10, 0.045 + (i // 3) * 0.08, -0.72), (0.52 + (i % 3) * 0.10, 0.05 + (i // 3) * 0.08, -0.36), 0.052, i)
    if lod == 2:
        return described(m, r=1, h=0.3)
    basket(m, 0.12, 0.74, 0.085, 0.085, "grain", seed=4)
    # a mallet left on a peg stump
    m.tube([(-0.18, -0.02, 0.76), (-0.18, 0.13, 0.76)], 0.065, BARK, seg(m, 11, 6, 4), caps="rings", lump=0.1, seed=6)
    m.tube([(-0.20, 0.145, 0.72), (-0.13, 0.155, 0.90)], 0.011, ASH, seg(m, 6, 4, 3), caps=None)
    m.tube([(-0.255, 0.165, 0.735), (-0.145, 0.165, 0.705)], 0.032, OAK, seg(m, 9, 5, 4), caps="rings", seed=2)
    return described(m, r=1, h=0.3)


def log(lod):
    """One log from the store's pile, lying along x."""
    m = Model(0)
    m.tube([(-0.33, 0, 0), (-0.1, 0.004, 0.002), (0.12, -0.002, 0), (0.33, 0, 0)], [0.067, 0.063, 0.064, 0.060], BARK, 11, caps="rings", lump=0.12, seed=3)
    m.tube([(0.12, 0.05, 0.01), (0.135, 0.085, 0.02)], [0.018, 0.013], BARK, 6, caps="rings", seed=1)
    m.meta = dict(smoke=None, fire=None, r=0.33, h=0.12)
    return m


def pannier(lod):
    """A basket heaped with the harvest."""
    m = Model(0)
    basket(m, 0, 0, 0.15, 0.16, "fruit", seed=6)
    m.meta = dict(smoke=None, fire=None, r=0.15, h=0.25)
    return m


def scaffold(lod):
    """Lashed poles, two lifts of planks and a ladder: one unit in radius and one high, stretched to fit."""
    m = Model(lod)
    n = 6
    P = [A([math.sin((i + 0.5) / n * TAU) * 1.03, 0, math.cos((i + 0.5) / n * TAU) * 1.03]) for i in range(n)]
    up = lambda y: A([0, y, 0])
    for i, p in enumerate(P):
        m.tube([p * 1.02 - up(0.03), p + up(0.5), p * 0.985 + up(1.05 + 0.05 * (i % 2))], [0.026, 0.023, 0.018], BARK if i % 2 else OAK, seg(m, 7, 5, 3), caps=seg(m, "round", "flat", None), lump=0.12, seed=i)
        o = P[(i + 1) % n]
        d = (o - p) / np.linalg.norm(o - p)
        for y in (0.38, 0.74):
            if (i, y) == (5, 0.38):
                continue  # the way in
            m.tube([p - d * 0.09 + up(y), o + d * 0.09 + up(y + 0.012 * (-1) ** i)], 0.017, ASH, seg(m, 6, 4, 3), caps=seg(m, "rings", None, None), seed=i)
            if lod == 0:
                c = p + up(y)
                m.tube([c - up(0.016), c + up(0.016)], 0.032, ROPE, 7, caps=None)
        if i % 2 == 0:
            m.tube([p + up(0.04), o + up(0.36)], 0.014, ASH, seg(m, 5, 4, 3), caps=seg(m, "rings", None, None), seed=i + 9)
        if i in (1, 3, 4):
            y = 0.38 if i != 3 else 0.74
            inn = -(p + o) / 2 / np.linalg.norm((p + o) / 2)
            for k in range(2):
                c = (p + o) / 2 + inn * (0.02 + k * 0.085) + up(y + 0.026)
                m.box((1.10, 0.016, 0.078), PALE if k else "#c89d66", c, (0, math.atan2(-d[2], d[0]), 0), seed=i * 3 + k, wob=0.003)
    a, b = P[1] * 0.6 + P[2] * 0.4, P[1] * 0.55 + P[2] * 0.45
    ladder(m, a * 1.22, b * 1.0 + up(0.46), 0.15, 6)
    return described(m, r=1, h=1)


WORK = {f.__name__: f for f in (comforts.well, comforts.spike, comforts.baths, comforts.pit, workplaces.hearth, workplaces.farm, workplaces.lumber, workplaces.fish, workplaces.shrine, workplaces.nursery, workplaces.pen, totem, site, scaffold, log, pannier)}
# the frames under the thatch, seen while a roof goes on or comes off: which way the ridge runs, if there is one
RAFTERS = dict(home1=None, home2=None, home3=None, home4="z", home5="x", home6=None, hearth=None, farm=None, lumber=None, fish=None, shrine=None, nursery=None, pen="z", well=None, baths=None)
BUILD = {**homes.BUILD, **WORK, **CLAY_BUILD, "prayerpole": banner.pole, "prayercloth": banner.cloth}
BUILD.update({k: lambda lod, f=BUILD[k]: thatching.closed(f(lod)) for k in RAFTERS})
BUILD.update({"raft" + k: lambda lod, k=k, way=way: thatching.rafters(BUILD[k](1), lod, way) for k, way in RAFTERS.items()})


def main():
    out = "src/assets/buildings"
    os.makedirs(out, exist_ok=True)
    meta_path = f"{out}/models.json"
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    for name in [a for a in sys.argv[1:] if not a.startswith("-")] or list(BUILD):
        tris, sizes = [], []
        for lod in range(1 if name in ("log", "pannier") else 3):
            m = BUILD[name](lod)
            tris.append(m.tris)
            data = m.bake(rays=(48, 32, 24)[lod]).pack()
            with open(f"{out}/{name}{lod}.bin", "wb") as f:
                f.write(data)
            sizes.append(len(data) // 1024)
            if lod == 0:
                meta[name] = m.meta
        print(name, tris, sizes, "KB", flush=True)
    with open(meta_path, "w") as f:
        json.dump(meta, f, separators=(",", ":"))


if __name__ == "__main__":
    import bpy  # noqa: F401  (provides mathutils)
    main()
