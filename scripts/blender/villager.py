"""The villagers' body parts, rounded and hand-made, for close-up views (far villagers stay
simple boxes). Each part keeps the pivot of the box it replaces in src/render/villagers.ts,
so the procedural walk, work and wave animations carry over: legs, arms and sleeves hang from
their top, the rest are centred. Parts marked `tint` take the villager's own colour in the
game (skin, tribe cloth, hair, job sash); everything else (eyes, hide boots, cream trim, hats
and tools) keeps the colour it has here.

usage: python scripts/blender/villager.py [--preview shots/blender-villagers.png]
Writes src/assets/models/villager.json.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import bpy  # noqa: E402,F401  (loads Blender, which provides mathutils and bmesh)
from mathutils import Vector  # noqa: E402

import bmesh  # noqa: E402
from hvblend import cone, cube, export, lathe, lumpy, part, preview, reset, sphere, triangles, tube  # noqa: E402

W = "#ffffff"
CREAM, HIDE, HIDE_D, WOOD, STEEL = "#f0e2c0", "#8a5e3c", "#5e3d28", "#7a4b2a", "#aab4be"
STRAW, STRAW_D = "#ecc868", "#c99a3e"


def legs():
    # a bare knee above a soft hide boot, toe pointing forward (-y in Blender)
    thigh = part(lathe([(0, 0.005), (0.036, 0.0), (0.034, -0.05), (0.029, -0.09), (0, -0.095)], 8), W, tint=True, name="leg")
    boot = part(lathe([(0, -0.07), (0.036, -0.072), (0.038, -0.084), (0.032, -0.095), (0.03, -0.14), (0.033, -0.158), (0, -0.166)], 8),
                lambda c, n: CREAM if c.z > -0.088 else HIDE, name="boot")
    toe = part(sphere(0.034, 8, 5), HIDE_D, loc=(0, -0.02, -0.153), scale=(0.98, 1.5, 0.55), name="foot")
    return [thigh, boot, toe]


def arms():
    a = part(lathe([(0, 0.0), (0.026, -0.02), (0.027, -0.07), (0.023, -0.1), (0.021, -0.132), (0, -0.14)], 8), W, tint=True, name="arm")
    wrap = part(lathe([(0.0225, -0.1), (0.0265, -0.104), (0.0255, -0.126), (0.021, -0.13)], 8), HIDE, name="wrap")
    hand = part(sphere(0.029, 8, 5), W, loc=(0, -0.004, -0.152), scale=(0.9, 1, 1.15), tint=True, name="hand")
    thumb = part(sphere(0.012, 5, 3), W, loc=(0, -0.028, -0.142), tint=True, name="thumb")
    return [a, wrap, hand, thumb]


def sleeves():
    # bare arms: a scrap of shaggy hide over the shoulder, and a woven band in the tribe's colour
    cap = lathe([(0, 0.024), (0.026, 0.02), (0.038, 0.002), (0.041, -0.022), (0.03, -0.024)], 10)
    for v in cap.verts:  # a torn lower edge
        if v.co.z < -0.02 and math.hypot(v.co.x, v.co.y) > 0.035:
            v.co.z -= 0.016 * (0.5 + 0.5 * math.sin(math.atan2(v.co.y, v.co.x) * 5))
    return [part(cap, lambda c, n: "#a87c4e" if c.z > -0.012 else "#8a6038", name="hide"),
            part(lathe([(0.026, -0.052), (0.0305, -0.055), (0.0305, -0.068), (0.026, -0.071)], 9), W, tint=True, name="band")]


def tabs(rad, z, drop, n, sy, turn=0.0):
    """Pointed tabs of cloth or hide hanging from a ring, for skirts and mantles."""
    bm = bmesh.new()
    for i in range(n):
        m, w = (i + 0.5) / n * math.tau + turn, math.pi / n * 0.96
        long = drop * (0.8 + 0.4 * ((i * 7 + 3) % 5) / 4)
        at = lambda ang, r, h: bm.verts.new((math.cos(ang) * r, math.sin(ang) * r * sy, h))
        l, r, t = at(m - w, rad, z), at(m + w, rad, z), at(m, rad * 1.05, z - long)
        bm.faces.new((l, t, r))
        bm.faces.new([bm.verts.new(v.co) for v in (r, t, l)])  # seen from inside as well
    return bm


def torso():
    # homespun wrapped round the chest and hanging in folds to a ragged skirt, under a hide mantle
    prof = [(0, 0.108), (0.05, 0.104), (0.083, 0.088), (0.096, 0.056), (0.095, 0.0), (0.096, -0.05), (0.108, -0.09), (0.119, -0.124), (0.0, -0.116)]
    bm = lathe(prof, 22)
    for v in bm.verts:
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.02 and v.co.z < 0.02:
            k = 1 + 0.055 * min(1, (0.02 - v.co.z) / 0.12) * math.sin(math.atan2(v.co.y, v.co.x) * 9)
            v.co.x *= k
            v.co.y *= k
    # sun-bleached on the shoulders, grubby at the hem
    cloth = lambda c, n: "#fff6e6" if c.z > 0.03 else "#efe4d0" if c.z > -0.07 else "#d2c3ab"
    out = [part(bm, cloth, scale=(1, 0.82, 1), tint=True, name="wrap")]
    out.append(part(tabs(0.116, -0.112, 0.036, 12, 0.82), lambda c, n: "#c9b99f", tint=True, smooth=False, name="skirt"))
    out.append(part(tabs(0.111, -0.106, 0.03, 12, 0.82, math.pi / 12), CREAM, smooth=False, name="lining"))
    # a painted stripe above the ragged edge
    out.append(part(lathe([(0.105, -0.077), (0.1105, -0.08), (0.1135, -0.09), (0.11, -0.094)], 22), lambda c, n: CREAM if int(math.atan2(c.y, c.x) * 22 / math.tau + 44) % 2 else "#b8452f", scale=(1, 0.83, 1), name="stripe"))
    out.append(part(cone(0.036, 0.034, 0.045, 8), "#b98560", loc=(0, 0, 0.092), name="neck"))
    # the mantle: a hide thrown over the shoulders with a shaggy collar
    out.append(part(lathe([(0.04, 0.118), (0.062, 0.112), (0.092, 0.094), (0.106, 0.066), (0.1, 0.062)], 16), "#a87c4e", scale=(1, 0.86, 1), name="mantle"))
    out.append(part(tabs(0.104, 0.07, 0.026, 13, 0.86), lambda c, n: "#8a6038", smooth=False, name="fringe"))
    out.append(part(lumpy(lathe([(0.036, 0.112), (0.052, 0.126), (0.064, 0.116), (0.052, 0.103)], 14), 0.005, 60, 4), "#dcc39a", scale=(1, 0.92, 1), name="fur"))
    # a string of teeth
    for i in range(5):
        t = (i - 2) * 0.3
        out.append(part(cone(0.0065, 0.0, 0.022, 5), "#f6efdc", loc=(math.sin(t) * 0.075, -math.cos(t) * 0.09, 0.07 + abs(i - 2) * 0.009), rot=(math.pi, 0, 0), smooth=False, name="tooth"))
    return out


def belt():
    # a woven sash knotted at the hip, its ends hanging
    a = part(lathe([(0.099, 0.02), (0.108, 0.012), (0.109, -0.012), (0.1, -0.02)], 16), W, scale=(1, 0.83, 1), tint=True, name="belt")
    b = part(sphere(0.02, 7, 5), W, loc=(0.052, -0.083, 0), scale=(1.1, 0.7, 1), tint=True, name="knot")
    c = part(cube(0.022, 0.008, 0.075), W, loc=(0.045, -0.094, -0.042), rot=(-0.14, 0.12, 0), tint=True, name="end")
    d = part(cube(0.02, 0.008, 0.06), W, loc=(0.064, -0.088, -0.036), rot=(-0.14, -0.18, 0), tint=True, name="end")
    pouch = part(sphere(0.024, 7, 5), HIDE, loc=(-0.066, -0.076, -0.014), scale=(1, 0.65, 1.15), name="pouch")
    return [a, b, c, d, pouch]


def head():
    # a round, open face: big eyes under soft brows, a button nose, a smile
    bm = sphere(0.086, 14, 10)
    for v in bm.verts:
        if v.co.z < 0:  # a fuller jaw
            v.co.x *= 1.03
            v.co.z *= 0.92
    out = [part(bm, W, scale=(1, 0.95, 1.0), tint=True, name="head")]
    for s in (-1, 1):
        out.append(part(sphere(0.019, 8, 5), "#fdf8ee", loc=(s * 0.031, -0.071, 0.008), scale=(0.95, 0.5, 1.2), name="eye"))
        out.append(part(sphere(0.0115, 7, 4), "#2a1a14", loc=(s * 0.029, -0.0785, 0.006), scale=(1, 0.45, 1.25), name="pupil"))
        out.append(part(sphere(0.0036, 4, 3), "#ffffff", loc=(s * 0.029 + 0.004, -0.0835, 0.012), name="glint"))
        out.append(part(cube(0.03, 0.008, 0.0075), "#4a2e20", loc=(s * 0.032, -0.0765, 0.0375), rot=(0.35, s * 0.16, s * 0.3), name="brow"))
        out.append(part(sphere(0.021, 6, 4), W, loc=(s * 0.087, 0.006, -0.004), scale=(0.45, 0.9, 1.1), tint=True, name="ear"))
        out.append(part(sphere(0.014, 6, 4), "#e0836a", loc=(s * 0.05, -0.0655, -0.022), scale=(1.1, 0.35, 0.8), rot=(0, 0, s * 0.6), name="cheek"))
    out.append(part(sphere(0.0165, 7, 5), W, loc=(0, -0.086, -0.012), scale=(1, 0.9, 0.95), tint=True, name="nose"))
    out.append(tube([(-0.026, -0.072, -0.028), (-0.012, -0.0785, -0.05), (0.012, -0.0785, -0.05), (0.026, -0.072, -0.028)], 0.0036, "#7a3328", sides=6, name="smile"))
    return out


def scalp(cut, normal, r=0.0965, seed=0.0):
    """Hair over the crown and the back of the head, cut by a plane so the face stays clear.
    The origin is the game's hair pivot, 0.07 above the head's centre and 0.005 behind it."""
    bm = lumpy(sphere(r, 14, 10), 0.006, 30, seed)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, cut), plane_no=Vector(normal).normalized(), clear_inner=True)
    return part(bm, W, loc=(0, 0.004, -0.068), scale=(1.03, 1.0, 1.02), tint=True, name="hair")


def fringe(n, y=-0.083, z=-0.016, w=0.06):
    """A few locks falling over the brow."""
    out = []
    for i in range(n):
        t = (i / (n - 1)) * 2 - 1 if n > 1 else 0
        out.append(part(sphere(0.021, 6, 4), W, loc=(t * w, y + abs(t) * 0.024, z + (0.006 if i % 2 else 0)), rot=(0.3, 0, t * 0.8), scale=(1.1, 0.55, 0.95), tint=True, name="lock"))
    return out


def hair0():
    # short and tousled
    return [scalp(0.022, (0, 0.85, 1))] + fringe(4)


def hair1():
    # a parting with two braids over the shoulders
    out = [scalp(0.012, (0, 1.05, 1), seed=2)] + fringe(3, w=0.05)
    for s in (-1, 1):
        for i in range(5):
            out.append(part(sphere(0.0205 - i * 0.0014, 6, 4), W, loc=(s * (0.084 + 0.004 * i), 0.002 - i * 0.006, -0.085 - i * 0.027), scale=(1, 0.95, 0.9), tint=True, name="braid"))
        out.append(part(sphere(0.013, 5, 3), "#e8a93a", loc=(s * 0.103, -0.026, -0.216), scale=(1.1, 1.1, 0.6), name="tie"))
    return out


def hair2():
    # swept up into a topknot tied with a cord
    return [scalp(0.022, (0, 0.8, 1), seed=5), part(sphere(0.032, 8, 6), W, loc=(0, 0.022, 0.044), scale=(1, 1, 1.1), tint=True, name="knot"),
            part(lathe([(0.02, -0.005), (0.026, 0), (0.02, 0.005)], 8), "#e8a93a", loc=(0, 0.018, 0.02), rot=(-0.3, 0, 0), name="cord")]


def hair3():
    # an older villager: a bald crown ringed with hair, and a full beard
    side = scalp(0.03, (0, 0.95, 1), seed=8)
    beard = [part(lumpy(sphere(0.056, 9, 6), 0.006, 40, 3), W, loc=(0, -0.05, -0.133), scale=(1.12, 0.62, 0.95), tint=True, name="beard")]
    beard += [part(sphere(0.017, 6, 4), W, loc=(s * 0.018, -0.0845, -0.0965), rot=(0, s * 0.5, 0), scale=(1.45, 0.6, 0.6), tint=True, name="tache") for s in (-1, 1)]
    return [side] + beard


def hat_farmer():
    # a wide straw hat with a rolled brim and a cord (origin: 0.55 above the ground)
    prof = [(0, 0.07), (0.05, 0.066), (0.082, 0.04), (0.092, 0.004), (0.13, -0.012), (0.165, -0.02), (0.168, -0.026), (0.12, -0.022), (0.08, -0.008)]
    rings = lambda c, n: STRAW_D if int((c.x ** 2 + c.y ** 2) ** 0.5 * 85) % 3 == 0 else STRAW
    return [part(lumpy(lathe(prof, 18), 0.006, 14, 1), rings, loc=(0, 0, 0.006), name="straw"),
            part(lathe([(0.09, 0.006), (0.0955, 0.012), (0.092, 0.024), (0.086, 0.026)], 14), "#a8452f", loc=(0, 0, 0.006), name="cord")]


def hat_forester():
    # a soft green cap folded over to one side, with a feather
    cap = lathe([(0.093, -0.018), (0.1, -0.008), (0.094, 0.012), (0.07, 0.045), (0.03, 0.066), (0, 0.07)], 14)
    for v in cap.verts:
        if v.co.z > 0.02:
            v.co.x += (v.co.z - 0.02) * 0.8
            v.co.y += (v.co.z - 0.02) * 0.5
    return [part(cap, lambda c, n: "#2f5a2c" if c.z < 0.004 else "#4d8a3f", name="cap"),
            tube([(-0.09, -0.02, 0.0), (-0.115, 0.02, 0.05), (-0.11, 0.06, 0.09)], 0.009, "#e8a93a", taper=0.25, name="feather")]


def hat_fisher():
    # a broad woven cone against sun and spray
    prof = [(0, 0.09), (0.02, 0.082), (0.08, 0.035), (0.15, -0.018), (0.148, -0.026), (0.07, 0.022), (0, 0.03)]
    return [part(lathe(prof, 16), lambda c, n: "#2f7f80" if int(math.hypot(c.x, c.y) * 60) % 3 == 0 else "#49a3a0", name="cone")]


def hat_builder():
    # an orange headband tied at the back
    out = [part(lathe([(0.089, -0.03), (0.096, -0.024), (0.0965, -0.006), (0.09, 0.0)], 14), "#e07f33", loc=(0, 0.004, -0.03), scale=(1.06, 1.04, 1), rot=(-0.12, 0, 0), name="band")]
    for s in (-1, 1):
        out.append(part(cube(0.02, 0.008, 0.06), "#c96a24", loc=(s * 0.014, 0.11, -0.085), rot=(0.3, s * 0.25, 0), name="tail"))
    return out


def hat_priest():
    # a painted band with a fan of dyed feathers
    out = [part(lathe([(0.09, -0.03), (0.098, -0.024), (0.0985, -0.004), (0.091, 0.002)], 14), lambda c, n: "#c4543a" if int(math.atan2(c.y, c.x) * 4 + 20) % 2 else "#e8a93a", loc=(0, 0.004, -0.028), scale=(1.06, 1.04, 1), rot=(-0.12, 0, 0), name="band")]
    for i, col in enumerate(("#c4543a", "#e8a93a", "#f4ead2", "#3f8fc0", "#f4ead2", "#e8a93a", "#c4543a")):
        a = (i - 3) * 0.36
        ln = 0.135 - abs(i - 3) * 0.014
        out.append(part(sphere(0.5, 7, 5), col, loc=(math.sin(a) * (0.075 + ln / 2), 0.06, -0.035 + math.cos(a) * (0.05 + ln / 2)), rot=(-0.12, a, 0), scale=(0.034, 0.012, ln), name="feather"))
    return out


def handle(z0, z1, r=0.0095):
    return part(lathe([(0, z0), (r, z0 + 0.004), (r * 0.9, (z0 + z1) / 2), (r, z1 - 0.004), (0, z1)], 6), WOOD, name="handle")


def tool_farmer():
    # a hoe
    return [handle(-0.24, 0.13), part(cube(0.075, 0.05, 0.012), STEEL, loc=(0, -0.03, -0.228), rot=(0.35, 0, 0), smooth=False, name="blade")]


def tool_forester():
    # a stone-headed axe with a rope binding
    bm = cube(0.018, 0.085, 0.06)
    for v in bm.verts:
        if v.co.y < 0:
            v.co.z *= 1.6
            v.co.x *= 0.25
    return [handle(-0.22, 0.09), part(bm, STEEL, loc=(0, -0.035, -0.185), smooth=False, name="axe"), part(sphere(0.017, 6, 4), CREAM, loc=(0, 0, -0.18), name="binding")]


def tool_builder():
    # a mallet
    return [handle(-0.2, 0.09), part(lathe([(0, -0.05), (0.03, -0.048), (0.033, 0), (0.03, 0.048), (0, 0.05)], 9), "#b98a55", loc=(0, 0, -0.19), rot=(math.pi / 2, 0, 0), name="mallet")]


def tool_fisher():
    # a springy rod with its line and float
    return [tube([(0, 0.06, -0.1), (0, -0.12, 0.08), (0, -0.3, 0.2), (0, -0.44, 0.24)], 0.009, "#a87a45", taper=0.35, name="rod"),
            tube([(0, -0.44, 0.24), (0, -0.45, 0.05), (0, -0.45, -0.1)], 0.0022, CREAM, name="line"), part(sphere(0.014, 6, 4), "#d8452f", loc=(0, -0.45, -0.11), name="float")]


def tool_priest():
    # a staff crowned with a small sun
    out = [part(lathe([(0, -0.24), (0.011, -0.236), (0.01, 0.0), (0.012, 0.25), (0, 0.255)], 7), "#c9a35a", name="staff")]
    out.append(part(lathe([(0.03, -0.007), (0.044, 0), (0.03, 0.007)], 14), "#f2c84a", loc=(0, 0, 0.29), rot=(math.pi / 2, 0, 0), name="ring"))
    out.append(part(sphere(0.02, 8, 5), "#9fe0f2", loc=(0, 0, 0.29), name="gem"))
    return out


PARTS = {k: globals()[k] for k in ("legs", "arms", "sleeves", "torso", "belt", "head", "hair0", "hair1", "hair2", "hair3",
         *(f"{a}_{b}" for a in ("hat", "tool") for b in ("farmer", "forester", "fisher", "builder", "priest")))}


def main() -> None:
    reset()
    models = {k: triangles(fn()) for k, fn in PARTS.items()}
    export(models, "src/assets/models/villager.json")
    if "--preview" in sys.argv:
        out = sys.argv[sys.argv.index("--preview") + 1]
        # a few villagers side by side, coloured as the game does
        jobs = [None, "farmer", "forester", None, "fisher", "builder", "priest"]
        skins, hairs = ["#d9a172", "#b57c52", "#ecc09a", "#96623f"], ["#3a241a", "#7a4526", "#2a2430", "#96602f"]
        cloths, belts = ["#3f6fc4", "#4a7fd6", "#3566b0", "#c4573f"], ["#6b4426", "#c9a35a", "#4f8a3c", "#6b4426", "#3a9a9a", "#d9783a", "#f2eee2"]
        items = []
        for i, job in enumerate(jobs):
            x, skin, cloth = (i - 3) * 0.4, skins[i % 4], cloths[i % 4]
            sw = (i % 2) * 0.5
            for side in (-1, 1):
                items.append((rot_x(models["legs"], sw * side), (x + side * 0.048, 0.17, 0), skin))
                for k, c in (("arms", skin), ("sleeves", cloth)):
                    items.append((rot_x(models[k], -sw * side * 0.8), (x + side * 0.118, 0.36, 0), c))
            items += [(models["torso"], (x, 0.27, 0), cloth), (models["belt"], (x, 0.2, 0), belts[i]),
                      (models["head"], (x, 0.455, 0), skin), (models[f"hair{i % 4}"], (x, 0.525, -0.005), hairs[(i + 1) % 4])]
            if job:
                items += [(models[f"hat_{job}"], (x, 0.545, 0), None), (rot_x(models[f"tool_{job}"], -sw * 0.8), (x + 0.118, 0.21, 0.02), None)]
        preview(items, out, cam=(0.35, -3.0, 0.95), look=(0, 0, 0.32), lens=48, size=(1500, 640))


def rot_x(m, a):
    """A copy of a hanging limb swung by angle a about its pivot (game x axis)."""
    if not a:
        return m
    c, s = math.cos(a), math.sin(a)
    P, N = m["p"], m["n"]
    p2, n2 = [], []
    for i in range(0, len(P), 3):
        x, y, z = P[i:i + 3]
        p2 += [x, y * c - z * s, y * s + z * c]
        x, y, z = N[i:i + 3]
        n2 += [x, y * c - z * s, y * s + z * c]
    return dict(m, p=p2, n=n2)


if __name__ == "__main__":
    main()
