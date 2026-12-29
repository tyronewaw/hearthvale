"""The human body the villagers are shaped from: MakeHuman's base mesh and its shape targets (CC0, see ASSETS.md),
as packed in the `anny` wheel (`pip install --no-deps anny==0.6.2`; only its data files are read, no PyTorch needed).

`Human(sex=, age=, muscle=, weight=, **targets)` mixes the targets into one mesh; everything keeps the base mesh's
vertex numbers, so weights, seams, face shapes and joints carry over from one person to the next. Units are metres,
y up, facing +z, their left at +x.
"""
from __future__ import annotations

import functools
import gzip
import importlib.util
import json
import os
from pathlib import Path

import numpy as np


@functools.cache
def data() -> Path:
    root = os.environ.get("ANNY_DATA") or Path(importlib.util.find_spec("anny").origin).parent / "data"
    return Path(root)


@functools.cache
def base():
    """The base mesh: positions, faces (quads), texture coordinates per corner, and the group each face is in."""
    v, vt, f, ft, g, names = [], [], [], [], [], []
    for line in open(data() / "mpfb2/3dobjs/base.obj"):
        p = line.split()
        if not p:
            continue
        if p[0] == "v":
            v.append([float(x) for x in p[1:4]])
        elif p[0] == "vt":
            vt.append([float(x) for x in p[1:3]])
        elif p[0] == "g":
            names.append(p[1])
        elif p[0] == "f":
            c = [q.split("/") for q in p[1:]]
            f.append([int(q[0]) - 1 for q in c])
            ft.append([int(q[1]) - 1 for q in c])
            g.append(len(names) - 1)
    return dict(v=np.array(v) * 0.1, vt=np.array(vt), f=np.array(f), ft=np.array(ft), g=np.array(g), names=names)


@functools.cache
def target(name: str) -> np.ndarray:
    """One shape target as offsets for every vertex (metres)."""
    p = data() / (f"faceunits01/targets/faceunits/{name}.target" if "/" not in name else f"mpfb2/targets/{name}.target.gz")
    out = np.zeros_like(base()["v"])
    with (gzip.open(p, "rt") if p.suffix == ".gz" else open(p)) as h:
        for line in h:
            q = line.split()
            if len(q) == 4 and not q[0].startswith("#"):
                out[int(q[0])] = [float(x) for x in q[1:]]
    return out * 0.1


def _between(x, stops):
    """Shares of the two stops round x: [(value, name)…] → {name: share}."""
    x = min(max(x, stops[0][0]), stops[-1][0])
    for (a, m), (b, n) in zip(stops, stops[1:]):
        if x <= b:
            t = (x - a) / (b - a)
            return {m: 1 - t, n: t} if m != n else {m: 1.0}
    raise ValueError(x)


def human(sex=1.0, age=25.0, muscle=0.5, weight=0.5, race=(0.4, 0.3, 0.3), ideal=0.5, height=0.5, **more) -> np.ndarray:
    """Vertex positions of one person. `sex` 0 woman … 1 man, `age` in years, the rest 0..1. `more` are further targets by
    path (`nose/nose-hump-incr`; with @ for both sides), added at that strength."""
    v = base()["v"].copy()
    S = {"female": 1 - sex, "male": sex}
    A = _between(age, [(0, "baby"), (11, "child"), (25, "young"), (90, "old")])
    M = _between(muscle, [(0, "minmuscle"), (0.5, "averagemuscle"), (1, "maxmuscle")])
    W = _between(weight, [(0, "minweight"), (0.5, "averageweight"), (1, "maxweight")])
    R = dict(zip(("caucasian", "african", "asian"), race))
    H = _between(height, [(0, "minheight"), (0.5, ""), (1, "maxheight")])
    P = _between(ideal, [(0, "uncommonproportions"), (0.5, ""), (1, "idealproportions")])
    for s, a in S.items():
        for g, b in A.items():
            for r, c in R.items():
                if a * b * c > 1e-3:
                    v += a * b * c * target(f"macrodetails/{r}-{s}-{g}")
            for m, c in M.items():
                for w, d in W.items():
                    k = a * b * c * d
                    if k < 1e-3:
                        continue
                    v += k * target(f"macrodetails/universal-{s}-{g}-{m}-{w}")
                    for kind, X in (("height", H), ("proportions", P)):
                        for n, e in X.items():
                            f = f"macrodetails/{kind}/{s}-{g}-{m}-{w}-{n}"
                            if n and e > 1e-3 and (data() / f"mpfb2/targets/{f}.target.gz").exists():
                                v += k * e * target(f)
    for n, k in more.items():
        for side in (("l-", "r-") if "/@" in n else ("",)):
            v += k * target(n.replace("@", side))
    return v


@functools.cache
def groups() -> dict[str, np.ndarray]:
    """Vertex numbers of every part: body, helper-tights, helper-skirt, helper-hair, helper-l-eye, joint-…"""
    B = base()
    return {n: np.unique(B["f"][B["g"] == i]) for i, n in enumerate(B["names"])}


def joint(v, name) -> np.ndarray:
    return v[groups()["joint-" + name]].mean(0)


@functools.cache
def weights(rig="default") -> dict[str, np.ndarray]:
    w = json.load(open(data() / f"mpfb2/rigs/standard/weights.{rig}.json"))["weights"]
    out = {}
    for bone, l in w.items():
        a = np.zeros(len(base()["v"]))
        for i, x in l:
            a[int(i)] = x
        out[bone] = a
    return out


def faces(*parts) -> np.ndarray:
    """The faces of named parts, as triangles."""
    B = base()
    f = B["f"][np.isin(B["g"], [B["names"].index(p) for p in parts])]
    return np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
