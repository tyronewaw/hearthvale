"""The god pets, made in Blender: a sheep, a monkey and a hen, each different at each growth
stage (0 baby, 1 young, 2 grand), as in src/render/pets.ts, which still poses and scales them.
Every piece keeps its pivot: the body stands on the ground at the origin, the head is centred
on its pivot, legs hang down from the hip and the tail grows from its root.

  sheep:   a fluffy lamb, a woolly sheep, a great ram with curled horns, a red collar and a bell
  monkey:  a big-eyed baby, a monkey, a grand old monkey with a crest, a white beard and a silver chest
  chicken: a round chick, a white hen, a russet rooster with a golden ruff and a sweep of tail

Parts marked `tint` grow fur, wool or down in the game (pets.ts draws them in shells); skin,
horn, beaks and eyes stay bare.

usage: python scripts/blender/pets.py [--preview shots/blender-pets.png]
Writes src/assets/models/pets.json: "<kind><stage>_<body|head|leg|tail>".
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import bpy  # noqa: E402,F401  (loads Blender, which provides mathutils and bmesh)
from mathutils import Vector, noise  # noqa: E402

import bmesh  # noqa: E402
from hvblend import cone, cube, export, lathe, lumpy, part, preview, reset, sphere, triangles, tube  # noqa: E402


def G(x, y, z):
    """Game coordinates (y up, front +z) to Blender's (z up, front -y)."""
    return (x, -z, y)


def ico(r, sub=2):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    return bm


def blob(r, colour, at, scale=(1, 1, 1), rot=(0, 0, 0), sub=3, fur=False, name="blob"):
    """A smooth ellipsoid: at in game axes, scale as (across, along, up)."""
    return part(ico(r, sub), colour, loc=G(*at), scale=scale, rot=rot, tint=fur, name=name)


def fleece(size, at, colour, dark, sub=4, freq=9.0, depth=0.05, seed=0.0, name="wool"):
    """A cloud of woolly curls: an ellipsoid of `size` (across, along, up) with rounded bumps."""
    bm = ico(1.0, sub)
    off = Vector((seed * 3.1, seed * 1.7, seed * 2.3))
    for v in bm.verts:
        n = v.co.normalized()
        p = Vector((n.x * size[0], n.y * size[1], n.z * size[2]))
        d = noise.voronoi((p + off) * freq)[0][0]
        v.co = p + n * depth * (math.sqrt(max(0.0, 1 - min(1.0, d / 0.78) ** 2)) - 0.3)
    o = Vector(G(*at))

    def shade(c, n):
        p = c - o
        d = noise.voronoi((p + off) * freq)[0][0]
        return dark if d > 0.6 or n.z < -0.55 else colour
    return part(bm, shade, loc=G(*at), tint=True, name=name)


def eyes(y, z, gap, r, iris, lid, turn=0.35, sleepy=0.0, white="#fdf9f0"):
    """A pair of living eyes: a white ball turned a little outward, a dark iris and pupil with a
    glint, under an eyelid the colour of the face."""
    out = []
    for s in (-1, 1):
        c = Vector(G(s * gap, y, z))
        d = Vector((s * math.sin(turn), -math.cos(turn), 0.0))  # which way this eye looks
        side = Vector((-d.y, d.x, 0.0))
        out.append(part(sphere(r, 16, 11), white, loc=c, name="eye"))
        # the iris and pupil are caps cut from slightly larger balls, so they lie on the eye
        for rr, cut, col in ((1.012, 0.66, iris), (1.03, 0.84, "#140d0a")):
            bm = ico(r * rr, 4)
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=d * r * rr * cut, plane_no=d, clear_inner=True)
            out.append(part(bm, col, loc=c, name="iris"))
        out.append(part(sphere(r * 0.15, 7, 5), "#ffffff", loc=c + (d * 0.93 + side * 0.24 + Vector((0, 0, 0.3))) * r, name="glint"))
        bm = sphere(r * 1.16, 16, 11)
        n = (d * -0.55 + Vector((0, 0, 1))).normalized()
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * r * (0.42 - sleepy), plane_no=n, clear_inner=True)
        out.append(part(bm, lid, loc=c, name="lid"))
    return out


# ---------------- sheep ----------------

def sheep(stage):
    W, D = ("#fff6e6", "#ead9bd") if stage == 0 else ("#fbf5e9", "#d9ccb4")
    K, K2, INNER = ("#6b5348", "#8a6d5e", "#e8a99c") if stage == 0 else ("#4c3a33", "#6b5348", "#c98f80")
    size = [(0.245, 0.29, 0.215), (0.285, 0.36, 0.25), (0.32, 0.39, 0.29)][stage]
    mid = [0.46, 0.46, 0.49][stage]
    body = [fleece(size, (0, mid, -0.02), W, D, sub=5, seed=stage, freq=[11, 9.5, 8.5][stage], depth=[0.036, 0.05, 0.062][stage])]
    # a woolly neck running up into the head
    body.append(fleece((0.14, 0.15, 0.15), (0, mid + 0.07, 0.24), W, D, sub=4, freq=11, depth=0.03, seed=7, name="neck"))
    if stage == 2:
        body.append(part(lathe([(0.15, -0.024), (0.178, -0.012), (0.178, 0.012), (0.15, 0.024)], 22), "#b8402f", loc=G(0, 0.575, 0.3), rot=(math.pi / 2 - 0.75, 0, 0), name="collar"))
        body.append(part(lathe([(0, -0.045), (0.056, -0.042), (0.052, -0.02), (0.04, 0.02), (0.018, 0.04), (0, 0.043)], 14), "#eab33a", loc=G(0, 0.4, 0.44), name="bell"))
        body.append(part(sphere(0.016, 8, 5), "#8a5a1a", loc=G(0, 0.35, 0.44), name="clapper"))
    # head: a soft long face, a paler muzzle, leaf-shaped ears held out sideways
    head = [blob(0.115, K, (0, 0.01, 0.0), (0.92, 1.02, 1.0), name="skull"), blob(0.084, K, (0, -0.032, 0.095), (0.88, 1.2, 0.86), name="snout"),
            blob(0.062, K2, (0, -0.05, 0.158), (1.02, 0.82, 0.8), name="muzzle")]
    head.append(part(sphere(0.022, 10, 6), "#2a1c18", loc=G(0, -0.022, 0.2), scale=(1.35, 0.6, 0.75), name="nose"))
    head.append(tube([G(-0.032, -0.066, 0.187), G(-0.014, -0.083, 0.2), G(0.014, -0.083, 0.2), G(0.032, -0.066, 0.187)], 0.0045, "#2a1c18", name="smile"))
    for s in (-1, 1):
        rot = (0, s * 0.42, s * -0.25)
        head.append(part(sphere(0.07, 12, 7), K, loc=G(s * 0.148, 0.028, -0.02), rot=rot, scale=(1.15, 0.36, 0.56), name="ear"))
        head.append(part(sphere(0.052, 10, 6), INNER, loc=G(s * 0.152, 0.026, 0.0), rot=rot, scale=(1.12, 0.22, 0.5), name="inner"))
    head += eyes(0.042, 0.075, 0.068, 0.042 if stage == 0 else 0.037, "#7a4a1e", K, sleepy=0.0 if stage < 2 else 0.12)
    head.append(fleece((0.095, 0.1, 0.06) if stage == 0 else (0.115, 0.125, 0.075), (0, 0.105, -0.025), W, D, sub=4, freq=14, depth=0.022, seed=3, name="topknot"))
    if stage == 2:
        for s in (-1, 1):  # great horns, curling back, down and forward, ridged
            pts = []
            for i in range(13):
                a = 0.5 + i * 0.44
                r = 0.105 - i * 0.0042
                pts.append((s * (0.085 + i * 0.0085), 0.055 - math.cos(a) * r * -1.0, 0.045 + math.sin(a) * r))
            ridge = lambda c, n: "#cdb888" if int((math.atan2(c.z - 0.045, c.y - 0.055) + 4) * 7) % 2 else "#a88f62"
            head.append(tube(pts, 0.04, ridge, taper=0.3, sides=12, name="horn"))
    ln = [0.32, 0.28, 0.28][stage]
    w = [0.9, 1.0, 1.25][stage]
    leg = [part(lathe([(0, 0.02), (0.05 * w, 0.0), (0.041 * w, -ln * 0.35), (0.034 * w, -ln * 0.62), (0.034 * w, -ln + 0.06), (0, -ln + 0.05)], 12), K, name="leg"),
           part(lathe([(0, -ln + 0.066), (0.036 * w, -ln + 0.064), (0.042 * w, -ln + 0.03), (0.046 * w, -ln), (0, -ln)], 12), "#2a201c", name="hoof")]
    leg.append(fleece((0.062 * w, 0.066 * w, 0.055), (0, -0.015, 0), W, D, sub=2, freq=14, depth=0.02, seed=9, name="cuff"))
    tail = [fleece((0.062, 0.085, 0.07), (0, -0.01, -0.02), W, D, sub=3, freq=13, depth=0.022, seed=5, name="tail")]
    return body, head, leg, tail


# ---------------- monkey ----------------

def monkey(stage):
    B = ["#a8703f", "#8f5c34", "#7a5236"][stage]
    B2, T, T2 = ["#c08a54", "#a87446", "#cfc6b8"][stage], "#edc9a0", "#d8a67c"
    back = lambda c, n: B2 if n.y < -0.25 and abs(c.x) < 0.11 and c.z < 0.52 else B
    k = [0.94, 1.0, 1.1][stage]
    body = [part(lathe([(0, 0.24), (0.07, 0.235), (0.115, 0.2), (0.155, 0.12), (0.18 * k, 0.0), (0.185 * k, -0.08), (0.15 * k, -0.17), (0.08, -0.215), (0, -0.22)], 22), back, loc=G(0, 0.44, 0), scale=(1, 0.86, 1.05), tint=True, name="body")]
    for s in (-1, 1):  # long arms resting on the belly's sides, with mitten hands and thumbs
        body.append(tube([G(s * 0.12, 0.585, 0.0), G(s * 0.215, 0.53, 0.015), G(s * 0.255, 0.41, 0.045), G(s * 0.235, 0.29, 0.11), G(s * 0.215, 0.255, 0.135)], 0.05 * k, B, taper=0.72, sides=14, tint=True, name="arm"))
        body.append(blob(0.043 * k, T2, (s * 0.21, 0.232, 0.148), (0.95, 0.85, 1.12), sub=2, name="hand"))
        for i in range(3):
            body.append(blob(0.0165 * k, T2, (s * (0.192 + i * 0.019), 0.196, 0.165), (0.95, 1, 1.5), sub=1, name="finger"))
        body.append(blob(0.0155 * k, T2, (s * 0.176, 0.24, 0.165), (1.4, 1, 0.95), sub=1, name="thumb"))
    head = [part(lumpy(ico(0.172, 3), 0.008, 8, stage), B, scale=(1.02, 0.95, 0.98), tint=True, name="head")]
    # a pale heart-shaped mask: round the eyes, and a full muzzle
    for s in (-1, 1):
        head.append(blob(0.086, T, (s * 0.054, 0.03, 0.12), (0.98, 0.86, 1.06), name="mask"))
        head.append(blob(0.062 if stage else 0.056, B, (s * 0.178, 0.022, -0.012), (0.42, 0.95, 1.12), sub=2, name="ear"))
        head.append(blob(0.045 if stage else 0.041, T2, (s * 0.187, 0.02, 0.004), (0.42, 0.8, 1.05), sub=2, name="inner"))
    head.append(blob(0.092, T, (0, -0.066, 0.133), (1.2, 0.86, 0.82), name="muzzle"))
    head.append(part(sphere(0.022, 10, 6), T2, loc=G(0, -0.026, 0.196), scale=(1.25, 0.7, 0.72), name="nose"))
    for s in (-1, 1):
        head.append(part(sphere(0.0055, 6, 4), "#4a2a1e", loc=G(s * 0.012, -0.03, 0.21), name="nostril"))
        head.append(tube([G(s * 0.026, 0.102, 0.182), G(s * 0.058, 0.115, 0.172), G(s * 0.092, 0.095, 0.148)], 0.0085 if stage < 2 else 0.014, "#5a3620" if stage < 2 else "#efe8da", taper=0.6, sides=8, name="brow"))
    head.append(tube([G(-0.062, -0.074, 0.178), G(-0.03, -0.103, 0.199), G(0.03, -0.103, 0.199), G(0.062, -0.074, 0.178)], 0.0055, "#6e3a28", sides=8, name="smile"))
    head += eyes(0.036, 0.152, 0.052, [0.049, 0.043, 0.041][stage], "#6e4018", T, turn=0.12, sleepy=0.0 if stage < 2 else 0.16)
    if stage == 0:
        head.append(tube([G(0, 0.15, 0.0), G(0.006, 0.2, 0.01), G(0.03, 0.225, 0.035)], 0.016, B, taper=0.2, sides=8, tint=True, name="curl"))
    if stage >= 1:  # a tuft, growing into a tall crest
        for i, x in enumerate((-0.05, -0.022, 0.008, 0.036, 0.06)):
            h = (0.05 if stage == 1 else 0.115) * (1 - abs(i - 2) * 0.2)
            head.append(tube([G(x * 0.8, 0.14, 0.02), G(x, 0.155 + h * 0.6, 0.015), G(x * 1.5, 0.155 + h, -0.03)], 0.024, "#6e4526" if stage == 2 else B, taper=0.2, sides=8, tint=True, name="crest"))
    if stage == 2:  # a long white beard and side whiskers
        Gr = "#f1eadc"
        head.append(part(lumpy(ico(0.09, 3), 0.012, 14, 2), Gr, loc=G(0, -0.165, 0.115), scale=(1.0, 0.6, 1.0), tint=True, name="beard"))
        for s in (-1, 1):
            head.append(part(lumpy(ico(0.06, 2), 0.01, 16, s), Gr, loc=G(s * 0.128, -0.085, 0.07), scale=(0.6, 0.75, 1.25), rot=(0, s * 0.3, 0), tint=True, name="whisker"))
    leg = [part(lathe([(0, 0.03), (0.06 * k, 0.01), (0.056 * k, -0.06), (0.044 * k, -0.14), (0.036 * k, -0.18), (0, -0.19)], 14), B, tint=True, name="leg"),
           blob(0.046 * k, T2, (0, -0.196, 0.03), (0.92, 1.5, 0.52), sub=2, name="foot")]
    for i in range(3):
        leg.append(blob(0.015 * k, T2, ((i - 1) * 0.025 * k, -0.203, 0.098), (1, 1.2, 0.85), sub=1, name="toe"))
    if stage == 0:
        tpts = [(0, 0, 0), (0, 0.1, 0.02), (0, 0.17, 0.09), (0, 0.17, 0.18), (0, 0.12, 0.2)]
    elif stage == 1:
        tpts = [(0, 0, 0), (0, 0.14, 0.02), (0, 0.24, 0.12), (0, 0.24, 0.27), (0, 0.15, 0.34), (0, 0.08, 0.29), (0, 0.11, 0.24)]
    else:
        tpts = [(0, 0, 0), (0, 0.16, 0.02), (0, 0.27, 0.14), (0, 0.28, 0.34), (0, 0.18, 0.46), (0, 0.06, 0.43), (0, 0.05, 0.33), (0, 0.13, 0.31), (0, 0.15, 0.37)]
    tail = [tube(tpts, 0.036, B, taper=0.62, sides=12, tint=True, name="tail")]
    return body, head, leg, tail


# ---------------- chicken ----------------

def plume(at, yaw, pitch, length, width, colour, thick=0.012, fur=False):
    """One feather: a flat, pointed leaf growing from `at` (game axes) backwards, tilted by pitch
    and turned by yaw."""
    bm = sphere(0.5, 8, 6)
    for v in bm.verts:
        t = v.co.y + 0.5  # 0 at the root's far side
        v.co.x *= 0.55 + 0.75 * (1 - abs(t - 0.6))
    bmesh.ops.scale(bm, vec=(width, length, thick), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0, length * 0.42, 0), verts=bm.verts)
    return part(bm, colour, loc=G(*at), rot=(pitch, 0, yaw), tint=fur, name="plume")


def chicken(stage):
    chick, rooster = stage == 0, stage == 2
    W, W2 = [("#ffdc62", "#f7bf45"), ("#fdf4e2", "#e6d3ae"), ("#b4502a", "#8a3a20")][stage]
    BREAST = "#2c4a45" if rooster else W
    HACKLE = "#e8a838" if rooster else W
    R, Y, Y2 = "#d63f2e", "#f0a134", "#d4822a"
    if chick:
        body = [part(ico(0.235, 4), W, loc=G(0, 0.345, 0), scale=(0.95, 1.02, 0.94), tint=True, name="body")]
        for s in (-1, 1):
            body.append(part(sphere(0.095, 12, 8), W2, loc=G(s * 0.205, 0.35, -0.02), rot=(0.35, 0, s * -0.12), scale=(0.35, 1.15, 0.72), tint=True, name="wing"))
        body.append(blob(0.05, W2, (0, 0.4, -0.225), (0.9, 1, 0.8), sub=2, fur=True, name="tail"))
    else:
        # a boat-shaped body: a deep breast, rising to the neck in front and the tail behind
        bm = ico(0.26, 4)
        for v in bm.verts:
            f, z = -v.co.y / 0.26, v.co.z
            v.co.z += 0.07 * f * f if f < 0 else 0.035 * f * f
            v.co.x *= 0.9 - 0.18 * max(0, -f) ** 2
            if f < 0:
                v.co.x *= 1 - 0.35 * f * f
        tone = (lambda c, n: BREAST if -c.y > 0.02 and c.z < -0.03 else W) if rooster else (lambda c, n: W2 if n.z < -0.6 else W)
        body = [part(bm, tone, loc=G(0, 0.375, 0), scale=(0.92, 1.12, 0.92), tint=True, name="body")]
        body.append(tube([G(0, 0.44, 0.13), G(0, 0.53, 0.175), G(0, 0.63, 0.17)], 0.118, HACKLE, taper=0.72, sides=18, tint=True, name="neck"))
        # the hackle: rings of pointed feathers lying down the neck and over the shoulders
        for ring, (y, z, r, ln, n) in enumerate(((0.6, 0.168, 0.075, 0.13, 11), (0.545, 0.15, 0.098, 0.15, 13), (0.485, 0.12, 0.13, 0.16, 15))):
            for i in range(n):
                a = (i + ring * 0.5) / n * math.tau
                col = (("#f2bd4c", "#e09a2e", "#c97a24")[(i + ring) % 3]) if rooster else (W if (i + ring) % 2 else "#f3e6cb")
                body.append(plume((math.sin(a) * r, y, z - math.cos(a) * r * 0.9), -a + 0.0, -1.0, ln, 0.078, col))
        for s in (-1, 1):  # folded wings: a shoulder and three overlapping rows of feathers
            body.append(part(sphere(0.105, 14, 8), W, loc=G(s * 0.222, 0.425, 0.045), rot=(0.2, 0, s * -0.08), scale=(0.36, 1.1, 0.85), tint=True, name="shoulder"))
            for row in range(3):
                for i in range(4):
                    y, z = 0.475 - i * 0.046 - row * 0.008, 0.045 - row * 0.085
                    col = (["#c8642f", "#2f5a6a", "#1f4a44"][row]) if rooster else [W, "#f0e2c6", "#e0cba4"][row]
                    f = plume((s * (0.246 - row * 0.016 - abs(i - 1.2) * 0.008), y, z), s * 0.12, -0.12 - i * 0.05, 0.17, 0.062, col, thick=0.016)
                    f.rotation_euler = (-0.1 - i * 0.05, s * 1.35, s * -0.1)
                    body.append(f)
        if rooster:  # a sweep of glossy sickles
            cols = ["#1f4f48", "#28405f", "#163a35", "#2f6a5a", "#28405f", "#1f4f48", "#b4502a"]
            for i, col in enumerate(cols):
                a = (i - 3) * 0.17
                h = 0.4 - abs(i - 3) * 0.045
                body.append(tube([G(a * 0.12, 0.44, -0.2), G(a * 0.3, 0.44 + h * 0.75, -0.3), G(a * 0.55, 0.44 + h, -0.46), G(a * 0.75, 0.44 + h * 0.72, -0.62), G(a * 0.85, 0.44 + h * 0.3, -0.68)], 0.034, col, taper=0.25, sides=10, name="sickle"))
        else:
            for i in range(7):
                a = (i - 3) * 0.2
                f = plume((a * 0.1, 0.44, -0.2), a * 0.9, 0.95 - abs(a) * 0.35, 0.24, 0.085, W if i % 2 else "#f0e2c6", thick=0.02)
                body.append(f)
    HEAD = "#ffdc62" if chick else HACKLE
    head = [part(ico(0.13 if chick else 0.112, 3), HEAD, scale=(0.96, 1.0, 1.0), tint=True, name="head")]
    # a comb: one scalloped fin of rounded points
    pts = [] if chick else [(0.075, 0.05), (0.04, 0.065), (0.0, 0.07), (-0.04, 0.055)] if stage == 1 else [(0.095, 0.075), (0.06, 0.1), (0.015, 0.12), (-0.035, 0.115), (-0.08, 0.085)]
    for z, h in pts:
        head.append(part(sphere(0.5, 10, 7), R, loc=G(0, 0.085 + h * 0.42 - abs(z) * 0.2, z), rot=(0.25 - z * 3, 0, 0), scale=(0.034, 0.052, h * 1.15), name="comb"))
    if pts:
        head.append(part(sphere(0.5, 12, 7), R, loc=G(0, 0.105, 0.01), scale=(0.04, 0.2 if stage == 2 else 0.16, 0.075), name="comb"))
    # a beak in two halves, and red cheeks round the eyes
    for dz, r, ln, up in ((0.004, 0.036, 0.095, 1), (-0.016, 0.028, 0.066, -1)):
        bm = cone(r, 0.004, ln, 12)
        head.append(part(bm, Y if up > 0 else Y2, loc=G(0, dz - 0.006, 0.095), rot=(math.pi / 2 + (0.16 if up > 0 else -0.08), 0, 0), scale=(0.95, 0.8, 1), name="beak"))
    if not chick:
        for s in (-1, 1):
            head.append(part(sphere(0.5, 10, 6), R, loc=G(s * 0.022, -0.085 if stage == 1 else -0.105, 0.105), scale=(0.03, 0.036, 0.075 if stage == 1 else 0.115), name="wattle"))
            head.append(part(sphere(0.044, 10, 6), "#e05a44", loc=G(s * 0.082, 0.006, 0.062), rot=(0, 0, s * 0.95), scale=(1.15, 0.5, 1.15), name="cheek"))
    head += eyes(0.024, 0.09 if chick else 0.077, 0.086 if chick else 0.078, 0.042 if chick else 0.036, "#8a4a18" if stage else "#3a2014", HEAD if chick else "#d64a36", turn=0.75, white="#fdf9f0")
    if chick:
        head.append(tube([G(0, 0.11, 0), G(0.004, 0.17, -0.01), G(0.02, 0.195, -0.035)], 0.012, W, taper=0.2, sides=8, tint=True, name="tuft"))
    leg = [part(lathe([(0, 0.05), (0.05, 0.035), (0.042, 0.0), (0.022, -0.035), (0, -0.04)], 12), BREAST if rooster else W, tint=True, name="thigh"),
           part(lathe([(0, -0.02), (0.0175, -0.03), (0.0145, -0.08), (0.0165, -0.15), (0, -0.16)], 10), Y, name="shank")]
    for a, ln in ((-0.55, 0.075), (0, 0.09), (0.55, 0.075), (math.pi, 0.045)):  # three toes forward, one back
        tip = G(math.sin(a) * ln, -0.162, math.cos(a) * ln)
        mid = G(math.sin(a) * ln * 0.55, -0.148, math.cos(a) * ln * 0.55)
        leg.append(tube([G(0, -0.142, 0), mid, tip], 0.0135, Y, taper=0.55, sides=8, name="toe"))
    if rooster:
        leg.append(tube([G(0, -0.1, -0.01), G(0, -0.095, -0.05)], 0.009, "#e9dcc0", taper=0.2, sides=8, name="spur"))
    return body, head, leg, []


KINDS = {"sheep": sheep, "monkey": monkey, "chicken": chicken}


def main() -> None:
    reset()
    models = {}
    for kind, fn in KINDS.items():
        for stage in range(3):
            body, head, leg, tail = fn(stage)
            for name, objs in (("body", body), ("head", head), ("leg", leg), ("tail", tail)):
                if objs:
                    models[f"{kind}{stage}_{name}"] = triangles(objs)
                for ob in objs:
                    bpy.data.objects.remove(ob)
    export(models, "src/assets/models/pets.json")
    if "--preview" in sys.argv:
        # the same layout as pets.ts: head at headAt (× headScale), legs at legY, tail at tailAt
        LAY = {
            "sheep": lambda s: ((0, 0.56, 0.4), 1.3 if s == 0 else 1, [(0.14, 0.2), (-0.14, 0.2), (0.14, -0.2), (-0.14, -0.2)], 0.31 if s == 0 else 0.28, (0, 0.5, -0.38)),
            "monkey": lambda s: ((0, 0.78, 0.04), 1.3 if s == 0 else 1, [(0.1, 0), (-0.1, 0)], 0.22, (0, 0.3, -0.18)),
            "chicken": lambda s: ((0, 0.58, 0.15) if s == 0 else (0, 0.64, 0.17), 1.35 if s == 0 else 1.1 if s == 2 else 1, [(0.07, 0), (-0.07, 0)], 0.17, None),
        }
        SCALE = [0.6, 1.15, 1.75]
        items = []
        for row, kind in enumerate(KINDS):
            for stage in range(3):
                headAt, hs, legs, legY, tailAt = LAY[kind](stage)
                k, sc = f"{kind}{stage}", SCALE[stage]
                ox, oz = (stage - 1) * 1.6, (row - 1) * 1.7

                def put(m, at, s=1.0):
                    P = m["p"]
                    p2 = []
                    for i in range(0, len(P), 3):
                        p2 += [(P[i] * s + at[0]) * sc + ox, (P[i + 1] * s + at[1]) * sc, (P[i + 2] * s + at[2]) * sc + oz]
                    items.append((dict(m, p=p2), (0, 0, 0), None))
                put(models[k + "_body"], (0, 0, 0))
                put(models[k + "_head"], headAt, hs)
                for x, z in legs:
                    put(models[k + "_leg"], (x, legY, z))
                if k + "_tail" in models:
                    put(models[k + "_tail"], tailAt)
        preview(items, sys.argv[sys.argv.index("--preview") + 1], cam=(3.2, -6.5, 4.2), look=(0, 0.2, 0.6), lens=38, size=(1400, 1000), samples=48)


if __name__ == "__main__":
    main()
