"""A Cycles line-up of the villagers and their gear, in example colours, for judging the form."""
import math

import bpy
import numpy as np
from mathutils import Vector

TINT = {1: (0.80, 0.55, 0.37), 2: (0.16, 0.32, 0.68), 3: (0.2, 0.11, 0.07), 4: (0.86, 0.62, 0.25)}


def view(shown, path, level=0, turn=0.45, size=(2000, 1000), focus=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    mat = bpy.data.materials.new("m")
    mat.use_nodes = True
    nt = mat.node_tree
    bs = nt.nodes["Principled BSDF"]
    bs.inputs["Roughness"].default_value = 0.75
    at = nt.nodes.new("ShaderNodeVertexColor")
    at.layer_name = "Col"
    nt.links.new(at.outputs["Color"], bs.inputs["Base Color"])
    x = 0
    for name, levels in shown:
        m = levels[level]
        for look in ((1, 2) if (m["look"] > 0).any() else (0,)):
            keep = (m["look"][m["f"][:, 0]] == 0) | (m["look"][m["f"][:, 0]] == look)
            f = m["f"][keep]
            col = np.where(m["tint"][:, None] == 2, np.repeat(m["rgb"][:, :1], 3, 1), m["rgb"])
            for t, c in TINT.items():
                k = m["tint"] == t
                col[k] = col[k] * np.array(c)
            col = col * m["ao"][:, None] ** 0.8
            me = bpy.data.meshes.new("c")
            P = np.stack([m["p"][:, 0], -m["p"][:, 2], m["p"][:, 1]], 1)
            N = np.stack([m["n"][:, 0], -m["n"][:, 2], m["n"][:, 1]], 1)
            me.from_pydata(P.tolist(), [], f.tolist())
            a = me.color_attributes.new("Col", "BYTE_COLOR", "POINT")
            a.data.foreach_set("color_srgb", np.c_[np.clip(col, 0, 1), np.ones(len(col))].ravel())
            me.shade_smooth()
            me.normals_split_custom_set_from_vertices(N.tolist())
            me.materials.append(mat)
            o = bpy.data.objects.new("c", me)
            o.location = (x * 0.52, 0, 0)
            o.rotation_euler = (0, 0, turn if x % 2 == 0 else -turn)
            sc.collection.objects.link(o)
            x += 1
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.angle = 3.4, 0.1
    so = bpy.data.objects.new("sun", sun)
    so.rotation_euler = (0.85, 0.25, 0.6)
    sc.collection.objects.link(so)
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.56, 0.75, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.8
    sc.world = w
    cam = bpy.data.cameras.new("cam")
    cam.type = "ORTHO"
    mid = (x - 1) * 0.26
    cam.ortho_scale = x * 0.52 + 0.1 if focus is None else focus[1]
    tz = 0.52 if focus is None else focus[2]
    if focus:
        mid = focus[0] * 0.52
    co = bpy.data.objects.new("cam", cam)
    co.location = (mid, -8, tz + 2.2)
    co.rotation_euler = (Vector((mid, 0, tz)) - co.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 16
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.view_settings.view_transform = "Standard"
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
