"""The old cockerel, from his drawing (design/sheets/chicken2.webp): a barrel of dark green feathers edged with copper on black
bloomers, a flame of a hackle, copper shoulders over long green wings that end in hands of feathers, a red face with a heavy
brow, and a fountain of a tail."""
from __future__ import annotations

import math

import numpy as np
from scipy.spatial import cKDTree

from ape import Hand, ball_in, unit
from body import A3, Body, add, lerp
from hen import Beak, Plumes, feet, paint_feet, paint_mouth, tinge, vary
from sculpt import Paint, Sculpt, d_limb

HS = 1.60
J = dict(hip=(0.106, 0.368, -0.012), knee=(0.116, 0.268, 0.034), ankle=(0.112, 0.138, -0.034), toe=(0.120, 0.033, 0.006),
         spine=(0, 0.460, 0.004), chest=(0, 0.606, 0.016), neck=(0, 0.728, 0.010), head=(0, 0.872, 0.036),
         shoulder=(0.182, 0.680, -0.006), elbow=(0.268, 0.528, -0.034), wrist=(0.296, 0.404, 0.010))
GREEN, TEAL, NIGHT, COPPER, GOLD, FLAME, RED = "#11322f", "#174e44", "#0f2230", "#9c3f24", "#f0a02c", "#f8c04a", "#c9281f"


def cock():
    S = Sculpt()
    hs, rng = HS, np.random.default_rng(47)
    hp, sp, ch, nk, hd = J["hip"], J["spine"], J["chest"], J["neck"], J["head"]
    sh, el, wr, kn, an, to = J["shoulder"], J["elbow"], J["wrist"], J["knee"], J["ankle"], J["toe"]
    down = unit(np.array(wr) - np.array(el) + np.array([0.0, -0.08, -0.01]))
    H = Hand(wr, down, 0.70, 0.098)
    root = (0, 0.530, -0.160)
    tail = [root, (0, 0.585, -0.186), (0, 0.660, -0.212), (0, 0.750, -0.232), (0, 0.850, -0.248)]
    Body(S, pelvis=(0, hp[1] + 0.02, hp[2]), tail=tail, jaw=(0, -0.012 * hs, 0.018 * hs), hand=H(0.62, 0, 0.0), **J)
    S.joint("tips", H(1.25, 0, 0.0), "fing", sym=True)
    S.joint("thumb", H(0.14, 0.30, -0.02), "hand", sym=True)
    P_ = lambda x, y, z: (hd[0] + x * hs, hd[1] + y * hs, hd[2] + z * hs)
    R = lambda *r: tuple(x * hs for x in r)
    ex, ey, ez, er, turn = 0.0345, 0.0330, 0.0440, 0.0182, 0.40
    S.joint("brow", P_(ex, ey + er * 1.2, ez + 0.01), "head", sym=True)
    S.joint("comb", P_(0, 0.076, 0.010), "head")
    S.joint("watt", P_(0.0190, -0.024, 0.062), "jaw", sym=True)

    # ---- a barrel, deepest at the breast
    S.ball((0, 0.482, 0.022), (0.200, 0.158, 0.186), "spine", 0.06)
    S.ball((0, 0.404, 0.020), (0.172, 0.108, 0.162), "hips", 0.06)
    S.ball((0, 0.600, 0.030), (0.182, 0.128, 0.160), "chest", 0.06)
    S.ball((0.066, 0.590, 0.128), (0.094, 0.082, 0.066), "chest", 0.035, sym=True, turn=(0.10, 0.34, 0))
    S.ball((0, 0.690, -0.004), (0.176, 0.066, 0.108), "chest", 0.05)
    S.limb((0, root[1] - 0.02, root[2] + 0.06), tail[1], 0.086, 0.046, "tail0", 0.05)
    S.limb((0, 0.690, 0.008), nk, 0.132, 0.112, "chest", 0.05)
    S.limb(nk, P_(0, -0.006, -0.014), 0.110, 0.064 * hs, "neck", 0.05)
    S.ball((0, 0.742, 0.062), (0.106, 0.074, 0.082), "neck", 0.04)
    S.limb((0.05, sh[1] + 0.008, sh[2] - 0.004), (sh[0] * 0.92, sh[1] + 0.006, sh[2] - 0.004), 0.072, 0.064, "clav", 0.05, sym=True)
    # wings with a fighter's shoulders, thick to the wrist
    S.ball(add(sh, (0.012, -0.012, 0)), (0.072, 0.092, 0.080), "arm", 0.035, sym=True, turn=(0, 0, 0.44))
    S.limb(sh, el, 0.064, 0.053, "arm", 0.03, sym=True)
    S.limb(el, wr, 0.050, 0.036, "fore", 0.024, sym=True)
    S.ball(add(lerp(el, wr, 0.35), (0.004, 0, -0.012)), (0.044, 0.074, 0.056), "fore", 0.024, sym=True, turn=(-0.2, 0, 0.2))
    pal = lambda *a, **k: ball_in(S, H, *a, **k)
    pal((0.34, 0.0, 0.0), (0.42, 0.52, 0.27), "hand", 0.020)
    pal((0.72, -0.02, 0.0), (0.44, 0.34, 0.20), "fing", 0.018)
    for a, b, ra, rb in (((0.08, 0.26, -0.02), (0.42, 0.62, -0.05), 0.25, 0.21), ((0.42, 0.62, -0.05), (0.86, 0.74, -0.09), 0.21, 0.160)):
        S.limb(H(*a), H(*b), ra * H.k, rb * H.k, "thumb", 0.012, sym=True)
    # black bloomers
    S.ball(add(hp, (0.008, -0.022, 0.004)), (0.096, 0.100, 0.112), "thigh", 0.045, sym=True)
    S.limb(add(hp, (0.006, -0.03, 0.006)), add(kn, (0, 0.006, -0.016)), 0.088, 0.080, "thigh", 0.035, sym=True)
    hem = 0.180
    S.limb(add(kn, (0, 0.004, -0.018)), (an[0], hem + 0.050, an[2] + 0.024), 0.076, 0.064, "shin", 0.028, sym=True)
    sk, fl = 0.0285, 0.128
    S.limb((an[0], hem + 0.04, an[2] + 0.020), an, sk * 1.04, sk, "shin", 0.010, sym=True)
    toes = feet(S, an, to, sk, fl, spur=1.45)
    lo, hi = np.array([-0.24, hem - 0.004, -0.16]), np.array([0.24, 0.330, 0.18])
    q = rng.uniform(lo, hi, (34000, 3))
    q = q[np.abs(S.field(q, 0.05)) < 0.02]
    for _ in range(3):
        q = q - S.grad(q) * S.field(q, 0.05)[:, None]
    a = np.abs(q) * [1, 0, 0] + q * [0, 1, 1]
    q = q[(d_limb(a, A3(add(hp, (0.006, -0.02, 0))), A3((an[0], hem + 0.045, an[2] + 0.022)), 0.132, 0.080) < 0) & (q[:, 1] > hem + 0.010) & (q[:, 1] < 0.318 - 0.05 * np.clip(q[:, 2] / 0.1, 0, 1))]
    tree, gone, keep = cKDTree(q), np.zeros(len(q), bool), []
    for i in range(len(q)):
        if not gone[i]:
            keep.append(i)
            gone[tree.query_ball_point(q[i], 0.0245)] = True
    q = q[keep]
    solid = [s for s in S.shapes if s.op == "+" and not s.tag]
    near = np.stack([s.d(q) for s in solid], 1).argmin(1)
    for c, o, i in zip(q, S.grad(q), near):
        r = 0.0185 * rng.uniform(0.80, 1.2)
        S.ball(tuple(c - o * r * 0.30 - np.array([0, r * 0.15, 0])), (r, r * 1.1, r), solid[i].bone, 0.006)

    # ---- the head: square in the cheek, a heavy brow
    S.ball(P_(0, 0.032, -0.004), R(0.064, 0.058, 0.066), "head", 0.025)
    S.ball(P_(0.032, 0.000, 0.018), R(0.038, 0.038, 0.040), "head", 0.025, sym=True)
    S.ball(P_(0, -0.014, 0.010), R(0.060, 0.044, 0.056), "head", 0.03)
    K = Beak(hd, hs, 0.0530, 0.1160, 0.0400, 0.0060, 1.18, deep=1.16, hook=0.85, cheek=0.0385, smile=0.0060)
    K.shape(S)
    zr, bl, by, ly = K.zr, K.bl, K.by, K.ly
    S.path([P_(ex - 0.022, ey + er * 0.98, ez + 0.022), P_(ex - 0.004, ey + er * 1.42, ez + 0.016), P_(ex + 0.020, ey + er * 1.36, ez - 0.006)], [0.0058 * hs, 0.0072 * hs, 0.0040 * hs], "brow", 0.010, sym=True)
    S.ball(P_(ex + 0.004, ey, ez + 0.009), R(er * 1.09, er * 1.06, er * 1.02), "head", 0.007, "-", sym=True, turn=(0, turn, 0))
    S.path([P_(ex - 0.014, ey - er * 1.24, ez + 0.012), P_(ex + 0.004, ey - er * 1.42, ez + 0.010), P_(ex + 0.022, ey - er * 1.05, ez - 0.006)], R(0.0044, 0.0052, 0.0040), "cheek", 0.007, sym=True)
    # a tall comb of one thick blade, five flames along it, leaning a little by turns
    with S.tagged("comb"):
        S.path([P_(0, 0.066, 0.058), P_(0, 0.086, 0.036), P_(0, 0.094, 0.004), P_(0, 0.086, -0.030), P_(0, 0.066, -0.054)], [q_ * hs for q_ in (0.0130, 0.0180, 0.0200, 0.0175, 0.0120)], "comb", 0.010)
        for z0, y0, ln, tip, fat, lean in ((0.054, 0.070, 0.034, 0.62, 0.0112, 0.10), (0.034, 0.082, 0.062, 0.30, 0.0136, -0.12), (0.008, 0.090, 0.084, 0.04, 0.0154, 0.05), (-0.020, 0.086, 0.070, -0.34, 0.0140, -0.10), (-0.044, 0.072, 0.050, -0.74, 0.0118, 0.10)):
            dr = np.array([math.sin(lean), math.cos(tip), math.sin(tip)])
            a = np.array([0, y0, z0])
            b = a + dr * ln
            mid = a + (b - a) * 0.55 + np.array([0, 0.002, 0.003])
            S.path([P_(*a), P_(*mid), P_(*b)], [fat * 1.20 * hs, fat * 1.02 * hs, fat * 0.34 * hs], "comb", 0.0045)
    # two long red drops, and a white one by each ear
    with S.tagged("wattle"):
        w0, w1 = P_(0.0185, by - 0.026, 0.060), P_(0.0250, by - 0.080, 0.078)
        S.limb(w0, lerp(w0, w1, 0.6), 0.0064 * hs, 0.0130 * hs, "watt", 0.006, sym=True)
        S.ball(lerp(w0, w1, 0.80), R(0.0178, 0.0240, 0.0135), "watt", 0.006, sym=True)
    with S.tagged("lobe"):
        S.ball(P_(0.0640, 0.000, 0.012), R(0.0085, 0.0230, 0.0150), "head", 0.004, sym=True, turn=(0.15, 0.1, 0.10))

    S.focus = [(A3(P_(0, 0.034, 0.046)), 0.100 * hs, 2.3)] + [(A3((to[0] * s, 0.02, to[2] + fl * 0.3)), fl * 0.75, 1.5) for s in (1, -1)]
    eyes = dict(at=P_(ex, ey, ez), r=er * hs, turn=turn, tilt=0.10, iris="#d9920e", iris2="#ffd94a", scale=0.80, white="#f7e9c4")
    see = P_(ex + 0.006, ey, ez + 0.020)

    def paint(P: Paint, p, n):
        z = (p - A3(hd)) / hs
        x = np.abs(p[:, 0])
        sx = np.sign(p[:, 0])
        full = lambda v: np.full(len(p), float(v))
        rag = (P.noise(26, 8) - 0.5) * 0.05
        shank = np.clip((hem + 0.012 - p[:, 1]) / 0.008, 0, 1) * (P.of("shin", "foot", "toes") > 0.5)
        beak = P.on(S, "beak", soft=0.0012, off=0.0016)
        beak = np.maximum(beak, P.ball(P_(0, by - 0.020, K.zt - 0.004), R(0.010, 0.010, 0.012), 0.003))
        claw = P.on(S, "claw", soft=0.0012, off=0.0006)
        arm = np.clip((P.of("arm", "fore", "hand", "fing", "tips", "thumb") - 0.45) * 5, 0, 1)
        with P.arms():
            qa = np.abs(P.p) * [1, 0, 0] + P.p * [0, 1, 1]
        A, B = A3(el), A3(wr)
        along = ((qa - A) @ (B - A)) / ((B - A) @ (B - A))
        # ---- dark green scales edged with copper, bluer low down
        P.made(1, "hide")
        P.colour(1, GREEN)
        P.colour(P.noise(9, 1) * 0.6, TEAL)
        P.colour(P.mask(p[:, 1] - 0.470 + rag, 0.06) * 0.8, NIGHT)
        P.hair(1, 0)
        P.locks(1, 0.062, "#ad6532", 0.03)
        P.slim = full(0.08)
        P.lie(1, np.stack([sx * 0.18, full(-0.92), full(-0.30)], 1))
        front = P.mask(-p[:, 2] + 0.050 + x * 0.30, 0.03) * (1 - arm)
        P.lie(front, np.stack([sx * 0.22, full(-0.95), full(0.02)], 1))
        low = P.mask(p[:, 1] - 0.430 + rag, 0.04)
        P.locks(low * (1 - arm), 0.054, "#7a5232", 0.03)
        # where his wings lie against him the feathers grow close, and light finds its way in: when he ducks or reaches, it all shows
        flank = P.ball((0.130, 0.560, -0.030), (0.090, 0.150, 0.130), 0.04, sym=True) * (1 - arm)
        P.soft = P.soft * (1 - 0.45 * (1 - arm)) * (1 - 0.35 * flank)
        P.fine = P.fine * (1 - 0.22 * flank)
        P.colour(flank * 0.5, TEAL)
        # black down on the thighs
        bloom = np.maximum(P.limb(add(hp, (0.006, -0.03, 0)), (an[0], hem + 0.02, an[2] + 0.02), 0.130, 0.105, 0.004, sym=True) * P.mask(p[:, 1] - 0.318 + 0.05 * np.clip(p[:, 2] / 0.1, 0, 1) + rag * 0.4, 0.008), P.of("shin") > 0.4) * (1 - arm)
        P.colour(bloom, "#2b2f36")
        P.soft = P.soft * (1 - bloom * 0.45)
        P.colour(bloom * P.noise(20, 6) * 0.5, "#434a56")
        P.locks(bloom, 0)
        P.hair(bloom, 0.44)
        P.lie(bloom, np.stack([sx * 0.10, full(-0.75), full(0.0)], 1))
        # copper shoulders, then a dark band before the long feathers
        P.colour(arm, COPPER)
        P.colour(arm * P.noise(12, 7) * 0.5, "#7a2a18")
        P.locks(arm, 0.058, "#e07c40", 0.03)
        P.lie(arm, np.stack([sx * 0.25, full(-0.90), full(-0.28)], 1))
        far = arm * np.clip((along - 0.12 + rag * 3) * 6, 0, 1)
        P.colour(far, GREEN)
        P.locks(far, 0.044, "#235e50")
        paw = np.clip((P.of("hand", "fing", "tips", "thumb") - 0.5) * 5, 0, 1)
        P.colour(paw, "#143834")
        P.locks(paw, 0.038, "#265e53", 0.02)
        P.lie(paw, np.stack([sx * H.u[0], full(H.u[1]), full(H.u[2])], 1))
        th = P.of("thumb") > 0.6
        P.locks(th, 0.024, "#265e53", 0.02)
        thumb = unit(A3(H(0.86, 0.74, -0.09)) - A3(H(0.42, 0.62, -0.05)))
        P.lie(th, np.stack([sx * thumb[0], full(thumb[1]), full(thumb[2])], 1))
        # the saddle: gold again over the rump, falling either side of the tail
        rump = P.mask(np.linalg.norm((p - A3((0, 0.545, -0.140))) * [0.85, 1, 1], axis=1) - 0.105, 0.02)
        P.colour(rump, "#d9822a")
        P.locks(rump, 0.120, "#a8441c", 0.08)
        P.slim = P.slim * (1 - rump) + rump * 0.85
        P.lie(rump, np.stack([sx * np.minimum(1, x * 14) * 0.7, full(-0.75), full(-0.5)], 1))
        # ---- the hackle: a flame from the back of the head down over breast and shoulders
        cape = P.limb((0, 0.728, 0.004), P_(0, -0.01, -0.006), 0.186, 0.084 * hs, 0.018) * P.mask(np.where(p[:, 2] > 0.03, 0.692 + x * 0.16, 0.700) - p[:, 1] + rag * 0.9, 0.012) * (1 - np.clip((P.of("arm", "fore") - 0.6) * 6, 0, 1))
        P.colour(cape, GOLD)
        P.colour(cape * P.mask(p[:, 1] - 0.745 + rag, 0.03) * 0.75, "#dd6a22")
        P.colour(cape * P.noise(13, 5) * 0.35, "#c8541c")
        P.locks(cape, 0.118, FLAME, 0.06)
        P.fine = P.fine * (1 - cape * 0.25)
        P.slim = P.slim * (1 - cape) + cape * 0.82
        P.lie(cape, np.stack([sx * np.minimum(1, x * 10) * 0.45, full(-0.85), np.where(p[:, 2] > nk[2], 0.12, -0.40)], 1))
        head = P.ball(P_(0, 0.024, -0.004), R(0.088, 0.080, 0.086), 0.010)
        P.colour(head, "#d8651f")
        P.colour(head * P.noise(24, 5) * 0.4, "#b8431a")
        P.locks(head, 0.034 * hs, "#f29a34", 0.02)
        P.fine = P.fine * (1 - head * 0.20)
        P.slim = P.slim * (1 - head) + head * 0.6
        P.lie(head, np.stack([sx * np.interp(z[:, 2], (-0.03, 0.05), (0.12, 0.45)) * np.minimum(1, x * 20), full(-0.60), full(-0.60)], 1))
        throat = P.limb(P_(0, -0.034, 0.020), (0, 0.735, 0.090), 0.056, 0.070, 0.010) * (p[:, 2] > 0.02)
        P.locks(throat, 0.066, FLAME, 0.03)
        P.colour(throat, "#ffb03a")
        P.lie(throat, np.stack([sx * 0.2, full(-0.95), full(0.1)], 1))
        # a bare red face
        face = np.maximum.reduce([P.ball(P_(0.028, 0.022, 0.050), R(0.046, 0.052, 0.046), 0.008, sym=True), P.ball(P_(0, 0.050, 0.052), R(0.044, 0.036, 0.040), 0.008), P.ball(P_(0, -0.024, 0.052), R(0.038, 0.022, 0.032), 0.006)])
        red = np.maximum(face, P.on(S, "comb", "wattle", soft=0.0016, off=0.0008))
        P.colour(red, RED)
        P.colour(red * P.noise(26, 7) * 0.45, "#96150f")
        P.colour(face * P.noise(70, 3) * 0.35, "#e4583c")
        P.locks(np.maximum.reduce([red, P.on(S, "comb", soft=0.003, off=0.010), P.ball(P_(ex + 0.004, ey + er * 1.7, ez - 0.004), R(0.032, 0.016, 0.034), 0.006, sym=True)]) > 0.25, 0)
        P.hair(red, 0)
        P.made(red > 0.5, "skin")
        P.sheen(red, 0.40)
        P.lie(red, np.zeros(3))
        brow = np.clip(P.of("brow") * 2.2 - 0.5, 0, 1)
        P.colour(brow * 0.55, "#8e130e")
        lobe = P.on(S, "lobe", soft=0.0030, off=0.0022)
        P.colour(lobe, "#fbf3e2")
        P.made(lobe > 0.5, "hide")
        P.hair(lobe, 0.20)
        P.locks(P.on(S, "lobe", soft=0.003, off=0.006) > 0.3, 0.012, "#ffffff", 0.05)
        P.lie(lobe, np.stack([sx * 0.4, full(-0.9), full(-0.3)], 1))
        rim = P.ball(P_(ex + 0.002, ey, ez + 0.002), R(er * 1.24, er * 1.20, er * 1.3), 0.003, sym=True)
        P.colour(rim * 0.6, "#5e0f0b")
        P.hair(rim, 0)
        P.locks(rim, 0)
        paint_feet(P, S, p, n, shank, claw, toes, an, to, sk, ("#e6b83c", "#b8862a", "#f0d07e", "#3a3230", "#1c1614"))
        # a beak of old horn, dark at the root
        P.colour(beak, "#e9dcae")
        t = np.clip((z[:, 2] - zr) / bl, 0, 1.1)
        P.colour(beak * np.clip(0.5 - t, 0, 1), "#a68a58")
        P.colour(beak * np.clip(t * 1.6 - 1.0, 0, 1) * 0.5, "#b89a5e")
        P.soft = P.soft * (1 - beak * 0.5)
        P.colour(beak * P.mask(np.abs(z[:, 1] - ly(z[:, 2])) - 0.0025, 0.002) * 0.6, "#7a5a34")
        P.colour(beak * P.noise(26, 9) * 0.25, "#c9b27c")
        P.locks((z[:, 2] > zr) & (np.abs(z[:, 1]) < 0.06), 0)
        paint_mouth(P, S, K, beak, P.ball(P_(0, 0, zr), R(0.044, 0.028, 0.022), 0.006), P.ball(P_(0, 0, zr), R(0.046, 0.036, 0.030), 0.008), "#4a3420", "#9a3f38", "#df8078")

    def plumes(S, W):
        """The long feathers: fingers, the sleeve of the wing, and the fountain of the tail."""
        F = Plumes(S)
        E, Wr = A3(el), A3(wr)
        for s in (1, -1):
            for i in range(6):  # five fingers and a little one
                t = i / 5
                v = 0.46 - 0.98 * t
                a = 0.22 - 0.60 * t
                L = (0.180, 0.224, 0.248, 0.244, 0.216, 0.176)[i]
                for back in (0, 1):
                    base = H(0.30 - 0.12 * t, v * 0.80, (0.18 if back == 0 else -0.16) + 0.03 * vary(i, back))
                    F.add(s, base, H.u * math.cos(a) + H.v * math.sin(a), H.w * (1 if back == 0 else -1), L * (1 if back == 0 else 0.94), 0.052, tinge("#15433b", i + back * 7), "#123440", [(0, "hand"), (0.18, "hand"), (0.38, "fing"), (0.72, "tips"), (1, "tips")], 0.15, 0.05, 0.0, edge="#235a4d")
            for row, (num, L, col, tip, out_, up) in enumerate(((8, 0.270, "#113734", "#10303a", 0.034, 0.0), (8, 0.180, "#17463d", "#153c40", 0.047, 0.012), (7, 0.105, "#1b5146", "#1a4a48", 0.058, 0.034))):
                for i in range(num):
                    t = i / (num - 1)
                    base = E + (Wr - E) * (0.02 + 0.92 * t) + np.array([out_ * (0.55 + 0.45 * t), up, 0.034 - 0.085 * (1 - t) - 0.004 * row])
                    d = [0.02, -1.0, -0.42 + 0.34 * t]
                    F.add(s, base, d, [1.0, 0.10, 0.62 - 0.80 * (1 - t)], L * (1 + 0.06 * vary(i, row)), 0.058 - 0.004 * row, tinge(col, i + row * 11), tip, [(0, "fore"), (1, "fore")], 0.1, 0.14, 0.10, rows=8, edge="#235a4d")
            # the tail, one half of it: great sickles that rise, part and fall in an arch, with shorter ones beneath
            tb = [(0, "tail0"), (0.2, "tail1"), (0.4, "tail2"), (0.7, "tail3"), (1, "tail4")]
            r0 = A3(tail[0]) + [0, 0.010, -0.010]
            for row, (num, a0, a1, L0, L1, turn_, wide) in enumerate(((6, 0.02, 0.52, 0.92, 0.72, 2.45, 0.092), (6, 0.10, 0.95, 0.62, 0.48, 2.0, 0.080), (5, 0.35, 1.50, 0.34, 0.26, 1.10, 0.062))):
                for i in range(num):
                    t = i / (num - 1)
                    a = a0 + (a1 - a0) * t
                    face = unit([0.62 - 0.25 * t, 0.12, 0.80])  # broad side to the front and to the flank alike
                    d = np.array([math.sin(a), math.cos(a), -0.40 + 0.10 * t - 0.16 * row])
                    col, tip = (("#15463b", "#0f3340"), ("#134035", "#123a40"), ("#1b362c", "#16282c"))[row]
                    F.add(s, r0 + [0.012 + 0.020 * t, -0.010 * row - 0.014 * t, 0.010 * row], d, face, (L0 + (L1 - L0) * t) * (1 + 0.04 * vary(i, row)), wide * (1 - 0.12 * t), tinge(col, i + row * 5), tip, tb, 0.35 if row < 2 else 0.1, 0.0, 0.0, rows=15, edge="#215c4d", arc=turn_ * (1 + 0.10 * vary(i, row + 3)))
        return F.out

    v = H.v * (1 if H.v[2] > 0 else -1)
    tress = dict(gap=0.29, wide=0.74, least=0.008, most=0.05, wild=0.06, weight=1.0, feather=True)
    tress["off"] = [(see, er * 1.15 * hs), ((-see[0], see[1], see[2]), er * 1.15 * hs)]
    return S, paint, dict(eyes=eyes, lid="#b0241a", coat=0.042, strand=1.65, curl=1.0, gape=0.40, crane=(0, 0.045, 0.030), head=round(hs, 3), grip=[round(float(a), 3) for a in v], skin=46000, shell=9000, grain=0.9, tress=tress, spread=0.9, ease=0.03, plume=1, iris=0.8, trim=1), plumes
