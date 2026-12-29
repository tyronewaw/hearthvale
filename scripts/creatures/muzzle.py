"""A round muzzle with a mouth that really shuts: the ape's way of building one, made to fit any head.
All sizes are in the head's own measure (`hs` turns them into model units)."""
from __future__ import annotations

import math

import numpy as np

from body import A3
from sculpt import d_ball


class Muzzle:
    def __init__(self, hd, hs, *, mz, lip, up, turn, end, inner=1.0, mild=1.0):
        self.hd, self.hs = hd, hs
        self.mx, self.my, self.mzr, self.mc, self.mz0 = mz
        self.lip, self.up, self.end, self.span, self.iq, self.q = lip, up, turn, end, inner, mild
        self.cor = [(q - o) / hs for q, o in zip(self.line(turn), hd)]
        self.zf = self.mz0 + self.mzr  # the front of the lips

    def at(self, x, y, z):
        return (self.hd[0] + x * self.hs, self.hd[1] + y * self.hs, self.hd[2] + z * self.hs)

    def ly(self, x):
        """The line of the mouth: it turns up at the corners."""
        return self.lip + self.up * x * x

    def above(self, p):
        return self.hd[1] + self.ly(np.clip(np.abs(p[..., 0]) / self.hs, 0, self.span * 1.15)) * self.hs - p[..., 1]

    def below(self, p):
        return -self.above(p)

    def line(self, a, dy=0.0, deep=0.0):
        """A point on the line of the mouth, `a` round the muzzle from its front, moved up by `dy` and in by `deep`."""
        x = 0.0
        for _ in range(4):
            r = math.sqrt(max(0.05, 1 - ((self.ly(x) - self.mc) / self.my) ** 2))
            x = (self.mx * r - deep) * math.sin(a)
        return self.at(x, self.ly(x) + dy, self.mz0 + (self.mzr * r - deep) * math.cos(a))

    def shape(self, S, jaw=0.80, k=0.026, chin=0.42):
        hs, P_, R = self.hs, self.at, lambda *r: tuple(x * self.hs for x in r)
        mx, my, mzr, mc, mz0, iq = self.mx, self.my, self.mzr, self.mc, self.mz0, self.iq
        S.ball(P_(0, mc, mz0), R(mx, my, mzr), "head", k, cut=self.above)
        S.ball(P_(0, mc - my * 0.62, mz0 - 0.006 * iq), R(mx * 0.93, my * jaw, mzr * 0.94), "jaw", 0.010, cut=self.below)
        S.ball(P_(0, mc - my * 1.02, mz0 + mzr * 0.28), R(mx * chin, 0.015 * iq, 0.018 * iq), "jaw", 0.02)

    def inside(self, S):
        """The roof and floor of the mouth, gums, a smooth wall of teeth on each (the shader parts them) and a tongue."""
        hs, P_, R = self.hs, self.at, lambda *r: tuple(x * self.hs for x in r)
        mx, my, mzr, mz0, iq, lip = self.mx, self.my, self.mzr, self.mz0, self.iq, self.lip
        with S.tagged("mouth"):
            S.ball(P_(0, lip + 0.002, mz0 - 0.004), R(mx * 0.64, my * 0.40, mzr * 0.78), "head", 0.005, "-")
            S.ball(P_(0, lip - 0.004, mz0 - 0.006), R(mx * 0.60, my * 0.38, mzr * 0.76), "jaw", 0.005, "-")
        arch = lambda a, back, wide: ((mx * wide) * math.sin(a), mz0 - 0.006 * iq + (mzr - back * iq) * math.cos(a))
        for bone, sgn, back, wide, y0 in (("head", -1, 0.0165, 0.575, 0.0098), ("jaw", 1, 0.0215, 0.515, -0.0165)):
            with S.tagged("gum"):
                S.path([P_(x, lip + y0 * iq + self.up * x * x * 0.6, z) for x, z in (arch(a, back, wide) for a in np.linspace(-1.35, 1.35, 9))], [0.0062 * iq * hs] * 9, bone, 0.006)
            with S.tagged("tooth"):
                at = lambda a, down: (lambda x, z: P_(x, lip + y0 * iq + self.up * x * x * 0.6 + sgn * down * iq, z))(*arch(a, back, wide))
                for down in (0.003, 0.008, 0.0125)[:3 if sgn < 0 else 3]:
                    S.path([at(a, down * (1 - 0.35 * max(0, abs(a) - 0.6))) for a in np.linspace(-1.1, 1.1, 13)], [0.0036 * hs * iq] * 13, bone, 0.0045)
        with S.tagged("tongue"):
            S.ball(P_(0, lip - 0.0135 * iq, mz0), R(mx * 0.46, 0.0085 * iq, mzr * 0.66), "jaw", 0.004, turn=(0.06, 0, 0))
            S.limb(P_(0, lip - 0.0035 * iq, mz0 - 0.02 * iq), P_(0, lip - 0.0045 * iq, mz0 + mzr * 0.45), 0.0016 * hs * iq, 0.0012 * hs * iq, "jaw", 0.006, "-")

    def lips(self, S, inn=0.0, shut=0.0068, zip_=0.022):
        """A soft roll along each edge of the mouth."""
        q, hs, end = self.q, self.hs, self.end
        us = self.us = np.linspace(0, 1, 9)
        part = np.clip((us - 0.55) / 0.45, 0, 1) ** 1.5 * 0.5  # how far each point has left its own jaw for the corner's half way
        S.seam([self.line(u * end, shut * q * (1 - 0.86 * u ** 2.5), 0.0036 * q + inn) for u in us], [q * hs * (0.0078 - 0.0040 * u ** 1.6) for u in us], part, ["head"] * 6 + ["grin"] * 2, 0.010)
        S.seam([self.line(u * end, -shut * q * (1 - 0.86 * u ** 2.5), (0.0062 - 0.0026 * u) * q + inn) for u in us], [q * hs * (0.0072 - 0.0034 * u ** 1.6) for u in us], 1 - part, ["jaw"] * 6 + ["grin"] * 2, 0.014)
        S.zip = zip_ * hs  # each lip goes wholly with its own jaw, or the mouth would never quite shut

    def smile(self, P):
        """Where the mouth folds up at its corners."""
        R, iq, cor = (lambda *r: tuple(x * self.hs for x in r)), self.iq, self.cor
        return np.maximum(P.ball(self.at(*cor), R(0.026, 0.024, 0.032), 0.016, sym=True), P.ball(self.at(cor[0], cor[1] + 0.02 * iq, cor[2]), R(0.026 * iq, 0.024 * iq, 0.034 * iq), 0.016, sym=True))

    def paint(self, S, P, z, p):
        hs, iq = self.hs, self.iq
        with P.lay():
            inner = P.on(S, "mouth", soft=0.003, off=0.0012)
            gum, tooth, tong = P.on(S, "gum", soft=0.002, off=0.001), P.on(S, "tooth", soft=0.0009, off=0.0016), P.on(S, "tongue", soft=0.002, off=0.001)
        # the shelf behind each lip, where the two jaws meet when the mouth is shut
        shelf = P.mask(np.abs(self.above(p)) - 0.0050 * hs, 0.0016 * hs) * P.mask((np.hypot(z[:, 0] / self.mx, np.maximum(z[:, 2] - self.mz0, 0) / self.mzr) - 0.90) * self.mx * hs, 0.002) * (P.of("head", "jaw", "grin") > 0.5)
        inner = np.maximum(inner, shelf)
        wet = np.maximum.reduce([inner, gum, tong])
        P.hair(np.maximum(wet, tooth), 0)
        P.locks(np.maximum(wet, tooth), 0)
        hollow = P.within(S, "mouth", 0.0045 * hs * iq)  # nothing grows in there
        P.hair(hollow, 0)
        P.locks(hollow > 0.05, 0)
        P.colour(hollow * 0.75 * (1 - self.smile(P)), "#8a4a44")
        P.colour(inner, "#6d2c2c")
        P.colour(gum, "#b05a58")
        P.colour(tong, "#d0716c")
        P.colour(tooth, "#fbf0d8")
        upper = P.of("jaw") < 0.5
        ty = (z[:, 1] - self.lip - self.up * z[:, 0] ** 2 * 0.6) * np.where(upper, -1, 1) + np.where(upper, 0.0098, 0.0165) * iq
        P.lie(tooth > 0.5, np.stack([np.zeros(len(p)), np.clip(ty / 0.006 - 1, -1, 1) * 0.5, np.zeros(len(p))], 1))
        P.made(wet > 0.5, "wet")
        P.made(tooth > 0.5, "tooth")

    def teeth(self, across=0.205):
        """For the shader that parts the teeth: how far round and how far forward they stand, and how broad each is."""
        return [round(float(q), 4) for q in (self.mx * 0.59 * self.hs, (self.mzr - 0.015 * self.iq) * self.hs, self.hd[2] + (self.mz0 - 0.006 * self.iq) * self.hs, across)]
