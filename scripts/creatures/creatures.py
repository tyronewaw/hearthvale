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
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hair  # noqa: E402
from ape import monkey  # noqa: E402
from cock import cock  # noqa: E402
from chick import chick  # noqa: E402
from hen import hen  # noqa: E402
from ram import sheep  # noqa: E402
from sculpt import Paint, join, pack  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
OUT = os.path.join(ROOT, "src", "assets", "creatures")


KINDS = {"sheep": sheep, "monkey": monkey, "chicken": lambda stage: (chick, lambda: hen(1), cock)[stage]()}


def relief(p, n, laid, r=0.042):
    """Where the body swells (up to 1) and where it is hollow (down to -1), at the size of a muscle."""
    pick = np.random.default_rng(3).permutation(len(p))[:9000]  # evenly enough spread to stand for the whole skin
    tree = cKDTree(laid[pick])
    out = np.zeros(len(p))
    near = tree.query(laid, k=48, distance_upper_bound=r * 1.6)
    d, i = near
    ok = np.isfinite(d)
    w = np.where(ok, np.exp(-((np.where(ok, d, 9) / r) ** 2) * 1.5), 0)
    at = p[pick[np.where(ok, i, 0)]]
    side = np.einsum("ijk,ik->ij", n[pick[np.where(ok, i, 0)]], n) > -0.2  # not the far side of a thin limb
    w = w * side
    mid = (at * w[..., None]).sum(1) / np.maximum(w.sum(1), 1e-9)[:, None]
    out = np.einsum("ij,ij->i", p - mid, n) / r
    return np.clip((out - np.median(out)) * 4.5, -1, 1)


def lids(P, info):
    """The colours of the lids (left upper and lower, then right): what the skin round the eye is painted, so they belong to the face."""
    E, out = info["eyes"], []
    for side, up in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        q = P.p * [side, 1, 1] - np.array(E["at"])
        d = np.linalg.norm(q, axis=1) / E["r"]
        near = (d > 1.0) & (d < 1.75) & (q[:, 1] * up > 0.55 * E["r"]) & (q[:, 2] > -0.3 * E["r"]) & (P.kind != P.KIND["horn"])
        c = np.median(P.rgb[near], axis=0) if near.sum() > 12 else np.array([int(info["lid"][k:k + 2], 16) / 255 for k in (1, 3, 5)])
        out.append("#" + "".join(f"{int(round(255 * min(1, max(0, x)))):02x}" for x in c))
    return out


def nod(S, p, bi, bw, far=0.75):
    """The skin with the head thrown back, which shows how much throat there really is to cover."""
    names = list(S.joints)
    w = (bw * np.isin(bi, [names.index(b) for b in S.on_head()])).sum(1)[:, None]
    c, r = S.at("head"), p - S.at("head")
    q = np.stack([r[:, 0], math.cos(far) * r[:, 1] + math.sin(far) * r[:, 2], -math.sin(far) * r[:, 1] + math.cos(far) * r[:, 2]], 1) + c
    return p * (1 - w) + q * w


def settle(S, p, f, n, bi, bw):
    """At the corners of the mouth the skin was laid open and has folded shut, so its light is worked out again from how it lies now."""
    c = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    m = np.zeros_like(p)
    for i in range(3):
        np.add.at(m, f[:, i], c)
    for _ in range(3):
        s = np.zeros_like(p)
        for i in range(3):
            np.add.at(s, f[:, i], m[f].sum(1))
        m = s / np.maximum(1e-12, np.linalg.norm(s, axis=1, keepdims=True))
    names = list(S.joints)
    k = np.clip((bw * np.isin(bi, [names.index(b) for b in ("grinL", "grinR")])).sum(1) * 3, 0, 1)[:, None]
    n = n * (1 - k) + m * k
    return n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))


def make(kind, stage, skin=28000, coat=9000):
    S, paint, info, *more = KINDS[kind](stage)
    ease = info.pop("ease", 0)
    for s in S.bare:
        s.tag = s.tag or "bare"
    if "spread" in info:
        S.lift(info["spread"])
    if "gape" in info:
        S.drop_jaw(info.pop("gape"))
    if "crane" in info:
        S.crane(info.pop("crane"))
    tress, skin, coat = info.pop("tress", None), info.pop("skin", skin), info.pop("shell", coat)
    plume = "plume" in info
    meshes, locks = [], None
    body = S.whole = S.shapes
    for i, tris in enumerate((skin, coat)):
        S.shapes = body if i == 0 else [s for s in body if not s.tag]
        p, f, n = S.surface(tris)[0]
        bi, bw = S.weights(p, f=f if ease else None, ease=ease)
        ao = S.occlusion(p, n)
        arm = p
        laid = p
        if S.angle:
            arm = S.as_arm(p)
        if S.angle or S.gape or S.up is not None:
            p, n = S.rest(p, n, bi, bw)
            if S.zip:
                n = settle(S, p, f, n, bi, bw)
        P = Paint(p, n)
        P.arm, P.laid, P.bones, P.bi, P.bw = arm, laid, list(S.joints), bi, bw
        P.coat = i == 1
        paint(P, p, n)
        # the body reads through its coat: hair is sun-bleached over a muscle and darker in the hollow beside it
        turn = relief(p, n, laid)[:, None]
        tone = np.where(turn < 0, 1 + turn * np.array([0.40, 0.46, 0.48]), 1 + turn * np.array([0.30, 0.26, 0.20]))
        tone = 1 + (tone - 1) * np.clip(P.fur * 3, 0.25, 1)[:, None]
        P.rgb, P.tip = hair.within(P.rgb * tone), hair.within(P.tip * tone)
        P.comb /= np.maximum(1, np.linalg.norm(P.comb, axis=1, keepdims=True))
        fur = np.clip(P.fur / 2, 0, 1)
        shade = 1 - (1 - ao) * P.soft
        shade = np.where(P.kind == Paint.KIND["tooth"], np.maximum(shade, 0.85), np.where(P.kind == Paint.KIND["wet"], np.maximum(shade, 0.35), shade))  # an open mouth is lit, not a black hole
        if i == 0:
            info["lid"] = lids(P, info)
        m = dict(p=p, n=n, f=f, bi=bi, bw=bw, rgb=np.clip(P.rgb, 0, 1), ao=shade, fur=fur, comb=P.comb, kind=P.kind)
        if meshes:  # the shell only covers what grows hair
            f = f[(fur[f] > 0.02).any(1)]
            idx, inv = np.unique(f, return_inverse=True)
            m = {k: (inv.reshape(f.shape) if k == "f" else a[idx]) for k, a in m.items()}
        if i == 0 and tress is not None:
            S.shapes = S.still or body
            m["open"] = nod(S, p, bi, bw)
            locks = hair.grow(S, m, P, **tress)
            del m["open"]
            print(f"  {len(locks['curve'])} {'feathers' if tress.get('feather') else 'locks'}")
            top = float(p[:, 1].max())
            if plume:  # dark down under the feathers, and the long quills of wings and tail
                m["rgb"] = np.where((P.long > 0.012)[:, None], m["rgb"] * 0.52, m["rgb"])
                m = join(m, *more[0](S, None))
        meshes.append(m)
    S.shapes = body
    mesh = meshes[0]
    p = mesh["p"]
    names = list(S.joints)
    rig = dict(bones=[[b, names.index(par) if par else -1, *[round(float(x), 4) for x in at]] for b, (at, par) in S.joints.items()],
               top=round(top, 3), **{k: v for k, v in info.items()})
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
