"""The god hand, sculpted in Blender: capsules for the bones and flesh, melted together into one
smooth skin, with nails and a gold bracelet. It lies open and flat, palm down, fingers fanned.
src/render/hand.ts gives it a skeleton at the joints below (keep the two in step), works out
the skin weights itself, and poses it.

usage: python scripts/blender/hand.py [--preview shots/blender-hand.png]
Writes src/assets/models/hand.json: "skin", "nails" and "band".
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import bpy  # noqa: E402,F401  (loads Blender, which provides mathutils and bmesh)
from mathutils import Matrix, Vector  # noqa: E402

import bmesh  # noqa: E402
from hvblend import export, lathe, part, preview, reset, sphere, triangles  # noqa: E402

# In game axes (x right, y up, -z toward the fingertips). As in hand.ts: joint, fan angle,
# segment lengths; and here the thickness at the knuckle and the tip.
FINGERS = [((-0.15, 0.012, -0.2), 0.15, (0.2, 0.13, 0.1), 0.053, 0.038),
           ((-0.05, 0.022, -0.232), 0.045, (0.22, 0.15, 0.105), 0.055, 0.039),
           ((0.05, 0.016, -0.218), -0.065, (0.205, 0.138, 0.1), 0.052, 0.037),
           ((0.142, 0.0, -0.17), -0.2, (0.155, 0.105, 0.085), 0.045, 0.032)]
THUMB = ((-0.135, -0.03, 0.095), 0.78, (0.2, 0.155), 0.068, 0.047)


def B(p) -> Vector:
    return Vector((p[0], -p[2], p[1]))


def along(joint, yaw, d) -> Vector:
    return Vector((joint[0] - math.sin(yaw) * d, joint[1], joint[2] - math.cos(yaw) * d))


def ball(bm, p, r, scale=(1, 1, 1)):
    me = bpy.data.meshes.new("t")
    s = sphere(r, 20, 14)
    bmesh.ops.scale(s, vec=scale, verts=s.verts)
    bmesh.ops.translate(s, vec=B(p), verts=s.verts)
    s.to_mesh(me)
    s.free()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)


def limb(bm, pts, step=0.012, scale=(1, 1, 1)):
    """A fleshy limb: balls strung closely along (point, radius) stations."""
    for (p, r), (q, s) in zip(pts, pts[1:]):
        p, q = Vector(p), Vector(q)
        n = max(1, int((q - p).length / step))
        for i in range(n + 1):
            t = i / n
            u = t * t * (3 - 2 * t)
            ball(bm, p.lerp(q, t), r + (s - r) * u, scale)


def skin():
    bm = bmesh.new()
    for joint, yaw, lens, r0, r1 in FINGERS:
        L = sum(lens)
        st = [(along(joint, yaw, 0), r0)]
        # a little waist between the joints, and fuller at each knuckle and pad
        a = 0.0
        for i, ln in enumerate(lens):
            w = lambda t: r0 + (r1 - r0) * t
            st.append((along(joint, yaw, a + ln * 0.5), w((a + ln * 0.5) / L) * 0.95))
            a += ln
            st.append((along(joint, yaw, a - (r1 * 0.55 if i == 2 else 0)), w(a / L) * (0.94 if i == 2 else 1.03)))
        limb(bm, st, 0.016)
        # the metacarpal under the back of the hand, and the knuckle
        limb(bm, [((joint[0] * 0.5, 0.012, 0.19), 0.074), ((joint[0] * 0.82, joint[1] + 0.002, joint[2] * 0.4), 0.072), (joint, r0 * 1.12)], 0.02)
        ball(bm, (joint[0], joint[1] + 0.012, joint[2] + 0.01), r0 * 1.02)
        ball(bm, (joint[0] * 0.98, joint[1] - 0.03, joint[2] + 0.03), 0.052)  # pads under the fingers
    j, yaw, lens, r0, r1 = THUMB
    L = sum(lens)
    limb(bm, [((-0.07, -0.02, 0.2), 0.082), ((-0.115, -0.034, 0.13), 0.086), (j, 0.08), (along(j, yaw, lens[0] * 0.55), 0.058), (along(j, yaw, lens[0]), 0.06),
              (along(j, yaw, lens[0] + lens[1] * 0.55), 0.056), (along(j, yaw, L - 0.03), 0.044)], 0.018)
    ball(bm, (0.1, -0.028, 0.1), 0.085, (0.85, 1.5, 0.8))  # the heel of the hand
    # wrist and forearm, rising back toward the viewer
    limb(bm, [((0.0, 0.01, 0.18), 0.1), ((0.0, 0.02, 0.28), 0.084), ((0, 0.04, 0.42), 0.09), ((0, 0.08, 0.66), 0.106), ((0, 0.115, 0.86), 0.112)], 0.02, (1.22, 1, 0.86))
    me = bpy.data.meshes.new("skin")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("skin", me)
    bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new("melt", "REMESH")
    m.mode, m.voxel_size, m.use_smooth_shade = "VOXEL", 0.0095, True
    m = ob.modifiers.new("soften", "SMOOTH")
    m.factor, m.iterations = 0.5, 9
    m = ob.modifiers.new("fewer", "DECIMATE")
    m.ratio = 0.3
    ob["tint"], ob["smooth"] = False, True
    from hvblend import _colours
    _colours[ob.name] = "#e9b48c"
    return [ob]


def nails():
    out = []
    for joint, yaw, lens, r0, r1 in FINGERS + [THUMB]:
        p = along(joint, yaw, sum(lens) - r1 * 1.0)
        out.append(part(sphere(r1 * 0.72, 14, 9), "#f8dcca", loc=B((p.x, p.y + r1 * 0.66, p.z)), rot=(-0.16, 0, yaw), scale=(1, 1.28, 0.36), name="nail"))
    return out


def band():
    # a bracelet: a broad gold ring between two beaded edges, following the forearm's tilt
    at = dict(loc=B((0, 0.044, 0.42)), rot=(math.pi / 2 - 0.165, 0, 0), scale=(1.02, 0.74, 1))
    out = [part(lathe([(0.1, -0.034), (0.112, -0.034), (0.117, -0.02), (0.1165, 0.02), (0.1125, 0.034), (0.1, 0.034)], 40), "#e9ad35", name="band", **at)]
    m = Matrix.Translation(at["loc"]) @ Matrix.Rotation(at["rot"][0], 4, "X") @ Matrix.Diagonal((*at["scale"], 1))
    for z in (-0.034, 0.034):
        for i in range(30):
            a = i / 30 * math.tau
            out.append(part(sphere(0.0105, 7, 5), "#c98a1c", loc=m @ Vector((math.cos(a) * 0.115, math.sin(a) * 0.115, z)), name="bead"))
    for i in range(5):  # blue stones across the top
        a = math.pi / 2 + (i - 2) * 0.42
        out.append(part(sphere(0.019 if i == 2 else 0.014, 10, 7), "#2f6fd0", loc=m @ Vector((math.cos(a) * 0.116, math.sin(a) * 0.116, 0)), name="stone"))
    return out


def main() -> None:
    reset()
    models = {k: triangles(fn()) for k, fn in (("skin", skin), ("nails", nails), ("band", band))}
    export(models, "src/assets/models/hand.json")
    if "--preview" in sys.argv:
        preview([(m, (0, 0.35, 0), None) for m in models.values()], sys.argv[sys.argv.index("--preview") + 1],
                cam=(0.5, -1.7, 1.75), look=(0, -0.02, 0.35), lens=48, size=(900, 900), samples=32)


if __name__ == "__main__":
    main()
