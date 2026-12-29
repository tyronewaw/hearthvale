"""The chick, from its drawing (design/sheets/chicken0.webp): a great round head on a round belly, all yellow down, with a tan
cap that comes to a point between huge dark eyes, one curl of down on top, stub wings and big orange feet."""
from __future__ import annotations

import math

import numpy as np

from ape import Hand, ball_in, unit
from body import A3, Body, add, lerp
from hen import Beak, feet, paint_feet, paint_mouth
from sculpt import Paint, Sculpt

HS = 1.80
J = dict(hip=(0.064, 0.168, -0.004), knee=(0.069, 0.128, 0.014), ankle=(0.066, 0.082, -0.012), toe=(0.072, 0.022, 0.012),
         spine=(0, 0.262, 0.000), chest=(0, 0.348, 0.004), neck=(0, 0.432, 0.004), head=(0, 0.515, 0.006),
         shoulder=(0.120, 0.374, 0.000), elbow=(0.176, 0.322, -0.006), wrist=(0.214, 0.276, 0.010))


def chick():
    S = Sculpt()
    hs = HS
    hp, nk, hd = J["hip"], J["neck"], J["head"]
    sh, el, wr, kn, an, to = J["shoulder"], J["elbow"], J["wrist"], J["knee"], J["ankle"], J["toe"]
    down = unit(np.array(wr) - np.array(el) + np.array([-0.004, -0.010, 0.0]))
    H = Hand(wr, down, 0.55, 0.050)
    ty, tz = 0.205, -0.150
    tail = [(0, ty, tz + 0.03), (0, ty + 0.010, tz), (0, ty + 0.022, tz - 0.012), (0, ty + 0.034, tz - 0.022), (0, ty + 0.046, tz - 0.030)]
    Body(S, pelvis=(0, hp[1] + 0.02, hp[2]), tail=tail, jaw=(0, -0.006 * hs, 0.030 * hs), hand=H(0.55, 0, 0.0), **J)
    S.joint("tips", H(1.0, 0, 0.0), "fing", sym=True)
    S.joint("thumb", H(0.10, 0.28, 0), "hand", sym=True)
    P_ = lambda x, y, z: (hd[0] + x * hs, hd[1] + y * hs, hd[2] + z * hs)
    R = lambda *r: tuple(x * hs for x in r)
    ex, ey, ez, er, turn = 0.0500, 0.0230, 0.0600, 0.0186, 0.46
    S.joint("brow", P_(ex, ey + er * 1.3, ez), "head", sym=True)
    S.joint("comb", P_(0, 0.092, 0.004), "head")

    # ---- the body: a ball with a belly
    S.ball((0, 0.262, 0.010), (0.166, 0.136, 0.158), "spine", 0.05)
    S.ball((0, 0.215, 0.000), (0.158, 0.092, 0.148), "hips", 0.05)
    S.ball((0, 0.352, 0.002), (0.130, 0.074, 0.114), "chest", 0.05)
    S.limb((0, 0.38, 0.002), (0, hd[1] - 0.03, 0.004), 0.108, 0.104, "neck", 0.04)
    S.limb((0, ty, tz + 0.05), tail[2], 0.046, 0.024, "tail0", 0.045)
    S.limb(tail[2], tail[4], 0.024, 0.008, "tail2", 0.020)
    # wings: thick stubs, flat at the end, with three soft fingers
    S.ball(add(sh, (-0.004, -0.006, 0)), (0.050, 0.044, 0.044), "arm", 0.040, sym=True, turn=(0, 0, 0.6))
    S.limb(sh, el, 0.040, 0.036, "arm", 0.035, sym=True)
    S.limb(el, wr, 0.035, 0.027, "fore", 0.024, sym=True)
    ball_in(S, H, (0.18, 0, 0), (0.50, 0.58, 0.36), "hand", 0.018)
    for i, (v, a, L) in enumerate(((0.40, 0.34, 0.95), (-0.04, -0.02, 1.15), (-0.46, -0.40, 0.95))):
        q0, q1 = np.array([0.30, v * 0.8, 0]), np.array([0.30 + math.cos(a) * L * 0.55, v + math.sin(a) * L * 0.5, -0.05])
        S.limb(H(*q0), H(*q1), 0.225 * H.k, 0.200 * H.k, "fing", 0.010, sym=True)
        ball_in(S, H, tuple(q1), (0.23, 0.21, 0.19), "tips", 0.006)
    ball_in(S, H, (0.20, 0.52, 0.02), (0.26, 0.20, 0.20), "thumb", 0.010)
    # thighs lost in fluff, then bare orange shanks
    S.ball(add(hp, (0.004, -0.012, 0.004)), (0.066, 0.052, 0.070), "thigh", 0.045, sym=True)
    sk, fl = 0.0165, 0.082
    S.limb(add(kn, (0, 0.010, -0.010)), (an[0], 0.108, an[2] + 0.006), 0.034, 0.024, "shin", 0.026, sym=True)
    S.limb((an[0], 0.110, an[2] + 0.004), an, sk, sk, "shin", 0.010, sym=True)
    hem = 0.106
    toes = feet(S, an, to, sk, fl, spur=0)

    # ---- the head: broader than it is high, full in the cheek
    S.ball(P_(0, 0.024, 0.000), R(0.0880, 0.0720, 0.0800), "head", 0.03)
    S.ball(P_(0, 0.000, 0.004), R(0.0890, 0.0500, 0.0770), "head", 0.03)
    S.ball(P_(0.046, -0.008, 0.032), R(0.0400, 0.0360, 0.0380), "head", 0.03, sym=True)
    K = Beak(hd, hs, 0.0750, 0.1140, 0.0680, 0.0030, 1.10, deep=0.74, hook=0.25, cheek=0.0365, smile=0.0125)
    K.shape(S)
    zr, bl, by, ly = K.zr, K.bl, K.by, K.ly
    # brows are only a swell in the down; the eyes sit in shallow cups
    S.path([P_(ex - 0.016, ey + er * 1.70, ez + 0.002), P_(ex + 0.002, ey + er * 1.80, ez - 0.006), P_(ex + 0.018, ey + er * 1.45, ez - 0.018)], R(0.0030, 0.0040, 0.0030), "brow", 0.030, sym=True)
    S.ball(P_(ex + 0.004, ey, ez + 0.008), R(er * 1.08, er * 1.08, er * 1.00), "head", 0.006, "-", sym=True, turn=(0, turn, 0))
    # the curl on its crown
    curl_ = []
    for i in range(15):
        t = i / 14
        a = -0.5 + t * 5.2
        rr = 0.0165 * (1 - 0.62 * t)
        up = min(1, t * 2.2)
        curl_.append(P_(0.0010 + 0.0125 * up * 0.5 + rr * math.cos(math.pi - a) * up, 0.090 + 0.026 * up + rr * math.sin(math.pi - a) * up, 0.002))
    with S.tagged("curl"):
        S.path(curl_, [0.0082 * hs * (1 - 0.60 * i / 14) for i in range(15)], "comb", 0.0035)

    S.focus = [(A3(P_(0, 0.018, 0.068)), 0.092 * hs, 2.3)] + [(A3((to[0] * s, 0.02, to[2] + fl * 0.3)), fl * 0.75, 1.5) for s in (1, -1)]
    eyes = dict(at=P_(ex, ey, ez), r=er * hs, turn=turn, tilt=0.0, iris="#2e1a0e", iris2="#6a4022", scale=1.06, white="#f3e6cc")
    see = P_(ex + 0.010, ey, ez + 0.018)

    def paint(P: Paint, p, n):
        z = (p - A3(hd)) / hs
        x = np.abs(p[:, 0])
        q = np.abs(p) * [1, 0, 0] + p * [0, 1, 1]
        sx = np.sign(p[:, 0])
        full = lambda v: np.full(len(p), float(v))
        rag = (P.noise(26, 8) - 0.5) * 0.05
        shank = np.clip((hem + 0.004 + rag * 0.2 - p[:, 1]) / 0.006, 0, 1) * (P.of("shin", "foot", "toes") > 0.4)
        beak, claw = P.on(S, "beak", soft=0.0012, off=0.0004), P.on(S, "claw", soft=0.0012, off=0.0006)
        GOLD, DEEP, CREAM, TAN = "#ffd668", "#ffbf4a", "#ffefc2", "#c98f52"
        P.made(1, "hide")
        P.colour(1, GOLD)
        P.colour(P.noise(8, 1) * 0.40, DEEP)
        # a cream belly, a tan cap that comes to a point between the eyes, and tan down its back
        belly = P.ball((0, 0.236, 0.120), (0.112, 0.104, 0.090), 0.030) * (p[:, 2] > 0.02) * (1 - np.clip(P.of("arm", "fore", "hand") * 3, 0, 1))
        P.colour(belly, CREAM)
        face = P.ball(P_(0.040, -0.002, 0.050), R(0.052, 0.050, 0.050), 0.020, sym=True)
        P.colour(face * 0.65, "#ffe58c")
        crown = P.mask(-(z[:, 1] - np.interp(np.abs(z[:, 0]), (0, 0.010, 0.030, 0.060, 0.10), (0.030, 0.046, 0.066, 0.062, 0.030)) + rag * 0.10), 0.0045) * P.mask(z[:, 2] - 0.085, 0.01)
        nape = P.mask(z[:, 2] + 0.018 + np.abs(z[:, 0]) * 0.5 + rag * 0.2, 0.012) * P.mask(-(z[:, 1] + 0.030), 0.03)
        spine = P.mask(x - 0.050 + rag * 0.5, 0.030) * P.mask(p[:, 2] + 0.03, 0.03) * P.mask(p[:, 1] - nk[1] - 0.03, 0.03)
        P.colour(np.maximum.reduce([crown, nape, spine * 0.75]) * 0.88, TAN)
        P.colour(P.mask(np.abs(p[:, 1] - nk[1] + 0.012) - 0.010, 0.016) * 0.45, "#dba04a")  # the fold under the cheeks
        blush = P.ball(P_(0.0600, -0.0130, 0.050), R(0.0200, 0.0170, 0.028), 0.012, sym=True)
        P.colour(blush * 0.72, "#f29a86")
        # down: thick on the body, close and smooth on the face
        P.hair(1, 0.50)
        head = P.ball(P_(0, 0.016, 0.0), R(0.100, 0.090, 0.094), 0.02)
        P.hair(head, 0.30)
        front = P.ball(P_(0, 0.000, 0.066), R(0.074, 0.050, 0.040), 0.050)
        P.hair(front, 0.20)
        P.soft = P.soft * 0.42
        P.lie(1, np.stack([sx * 0.25, full(-0.70), full(-0.25)], 1))
        P.lie(head, np.stack([sx * 0.55, np.clip(z[:, 1] * 9, -0.6, 0.55), full(-0.55)], 1))
        arm = np.clip((P.of("arm", "fore", "hand", "fing", "tips", "thumb") - 0.45) * 5, 0, 1)
        P.lie(arm, np.stack([sx * 0.62, full(-0.72), full(-0.10)], 1))
        P.hair(np.clip(P.of("fing", "tips", "thumb") * 3, 0, 1), 0.20)
        P.locks(1, 0.036, "#ffe486", 0.34)
        P.locks(belly, 0.034, "#fff3cc", 0.34)
        P.locks(np.maximum(crown, nape), 0.030, "#dba768", 0.34)
        P.locks(P.ball(P_(0, 0.000, 0.060), R(0.082, 0.056, 0.046), 0.040), 0)
        P.locks(np.clip(P.of("fing", "tips") * 3, 0, 1) > 0.5, 0.014, "#ffe88e", 0.2)
        cu = P.on(S, "curl", soft=0.003, off=0.002)
        P.colour(cu, "#ffd95c")
        P.hair(cu, 0.30)
        P.locks(cu > 0.2, 0)
        # bare parts
        rim = P.ball(P_(ex + 0.002, ey, ez + 0.002), R(er * 1.24, er * 1.22, er * 1.3), 0.003, sym=True)
        P.colour(rim * 0.75, "#8a5a28")
        P.hair(rim, 0)
        P.locks(P.ball(P_(ex + 0.002, ey, ez + 0.002), R(er * 1.5, er * 1.5, er * 1.5), 0.004, sym=True) > 0.2, 0)
        paint_feet(P, S, p, n, shank, claw, toes, an, to, sk, ("#f08a2c", "#d06a1c", "#ffc07a", "#a85c24", "#a85c24"))
        P.colour(beak, "#f58c28")
        P.colour(beak * np.clip(P.noise(18, 9) * 0.3, 0, 1), "#ffb052")
        P.colour(beak * P.mask(np.abs(z[:, 1] - ly(z[:, 2])) - 0.0022, 0.0018) * 0.6, "#a8501a")
        paint_mouth(P, S, K, beak, P.ball(P_(0, by - 0.002, zr), R(0.033, 0.021, 0.016), 0.005), P.ball(P_(0, 0, zr), R(0.040, 0.034, 0.030), 0.008), "#7a3a14", "#9a3f38", "#e48a80")

    v = H.v * (1 if H.v[2] > 0 else -1)
    tress = dict(gap=0.20, wide=0.46, least=0.0062, most=0.0125, short=0.010, wild=0.36, weight=0.35, curl=0.25, off=[(see, er * 1.1 * hs), ((-see[0], see[1], see[2]), er * 1.1 * hs)])
    return S, paint, dict(eyes=eyes, lid="#ffeca6", coat=0.040, strand=1.6, gape=0.36, crane=(0, 0.02, 0.012), head=round(hs, 3), grip=[round(float(a), 3) for a in v], skin=42000, shell=9000, grain=0.3, warm=1.0, tress=tress, spread=0.7, ease=0.03, clump=0.5, root=0.95)
