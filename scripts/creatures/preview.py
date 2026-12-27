"""Quick Cycles pictures of a sculpted creature (three angles), without its fur, for judging the form."""
import math

import bpy
import numpy as np
from mathutils import Vector


def preview(mesh, rig, path, size=(1500, 760), samples=20, views=((0.55, 0), (1.5, 0), (3.6, 0)), face=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    G = lambda p: np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)
    top = rig["top"]
    mat = bpy.data.materials.new("m")
    mat.use_nodes = True
    nt = mat.node_tree
    bs = nt.nodes["Principled BSDF"]
    bs.inputs["Roughness"].default_value = 0.6
    at = nt.nodes.new("ShaderNodeVertexColor")
    at.layer_name = "Col"
    nt.links.new(at.outputs["Color"], bs.inputs["Base Color"])
    P, N = G(mesh["p"]), G(mesh["n"])

    def obj(P, F, col, N=None):
        me = bpy.data.meshes.new("c")
        me.from_pydata(P.tolist(), [], F.tolist())
        a = me.color_attributes.new("Col", "BYTE_COLOR", "POINT")
        a.data.foreach_set("color_srgb", np.c_[col, np.ones(len(col))].ravel())
        me.shade_smooth()
        if N is not None:
            me.normals_split_custom_set_from_vertices(N.tolist())
        me.materials.append(mat)
        o = bpy.data.objects.new("c", me)
        sc.collection.objects.link(o)
        return o
    eyes = rig["eyes"]
    objs = []
    n = len(views) + (1 if face else 0)
    for i in range(n):
        yaw = views[i][0] if i < len(views) else 0.35
        s = 1.0 if i < len(views) else 2.7
        o = [obj(P, mesh["f"], mesh["rgb"] * mesh["ao"][:, None] ** 0.7, N)]
        for sx in (1, -1):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, radius=eyes["r"])
            e = bpy.context.object
            c = eyes["at"]
            e.location = (c[0] * sx, -c[2], c[1])
            me = e.data
            a = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
            d = Vector((sx * math.sin(eyes["turn"]), -math.cos(eyes["turn"]), 0))
            k = eyes["scale"]
            for v in me.vertices:
                r = math.acos(max(-1, min(1, v.co.normalized().dot(d))))
                a.data[v.index].color = (0.01, 0.008, 0.006, 1) if r < k * 0.55 else (0.25, 0.1, 0.02, 1) if r < k * 1.15 else (0.85, 0.78, 0.66, 1)
            me.shade_smooth()
            me.materials.append(mat)
            o.append(e)
        root = bpy.data.objects.new("r", None)
        sc.collection.objects.link(root)
        for x in o:
            x.parent = root
        root.rotation_euler = (0, 0, yaw)
        root.scale = (s,) * 3
        hy = rig["bones"][4][3]
        root.location = ((i - (n - 1) / 2) * 0.95 * top + (0.1 if i == n - 1 and face else 0), 0, 0 if i < len(views) else top * 0.45 - (hy + 0.02) * s)
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, -0.001 if not face else -1.6))
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.angle = 3.4, 0.1
    so = bpy.data.objects.new("sun", sun)
    so.rotation_euler = (0.85, 0.25, 0.6)
    sc.collection.objects.link(so)
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.56, 0.75, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.7
    sc.world = w
    cam = bpy.data.cameras.new("cam")
    cam.type = "ORTHO"
    cam.ortho_scale = n * 0.98 * top
    co = bpy.data.objects.new("cam", cam)
    co.location = (0, -6, top * 0.62)
    co.rotation_euler = (Vector((0, 0, top * 0.48)) - co.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.view_settings.view_transform = "Standard"
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
