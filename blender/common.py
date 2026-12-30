"""Shared helpers: a small mesh builder on top of bpy, ray-cast ambient
occlusion, and glTF export.

Custom vertex attributes shared by every static model:
  _DATA   (r, g, b, a)  meaning depends on the material, see each file
  _CENTER (x, y, z)     pivot of a leaf card, already in glTF's Y-up space
"""
import math
import pathlib
import random

import bpy
import numpy as np
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

OUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "models"
TAU = math.tau


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def fbm(p, octaves=4, seed=0.0):
    p = Vector(p) + Vector((seed * 13.1, seed * 7.7, seed * 3.3))
    s, a = 0.0, 0.5
    for _ in range(octaves):
        s += a * noise.noise(p)
        p = p * 2.03
        a *= 0.5
    return s


class Mesh:
    """Collects vertices with all their attributes, then becomes an object."""

    def __init__(self):
        self.v, self.n, self.uv, self.data, self.center, self.f = [], [], [], [], [], []

    def vert(self, p, uv=(0, 0), data=(1, 0, 0, 0), n=None, center=None):
        self.v.append(tuple(p))
        self.n.append(tuple(n) if n is not None else None)
        self.uv.append(uv)
        self.data.append(tuple(data))
        self.center.append(tuple(center if center is not None else p))
        return len(self.v) - 1

    def face(self, *idx):
        self.f.append(idx)

    def grid(self, rows, close=False):
        """Skins a list of equally long index rows."""
        for a, b in zip(rows, rows[1:]):
            m = len(a)
            for i in range(m if close else m - 1):
                j = (i + 1) % m
                self.face(a[i], a[j], b[j], b[i])

    def tube(self, pts, radii, sides=8, data=None, vscale=0.25, uwrap=2, bumps=0.0, seed=0, cap=True, ridge=0.0):
        """Sweeps a ring along a path. `data(t, angle)` returns vertex data."""
        pts = [Vector(p) for p in pts]
        n = len(pts)
        rows, length = [], 0.0
        up = Vector((0.13, 0.97, 0.2)).normalized()
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
            side = d.cross(up)
            if side.length < 1e-3:
                side = d.cross(Vector((1, 0, 0)))
            side.normalize()
            up = side.cross(d).normalized()
            if i:
                length += (p - pts[i - 1]).length
            t = i / (n - 1)
            row = []
            for k in range(sides + 1):
                a = -TAU * k / sides
                ang = TAU * (k % sides) / sides
                r = radii[i] if isinstance(radii, (list, tuple)) else radii(t) if callable(radii) else radii
                if bumps:
                    r *= 1 + bumps * noise.noise(Vector((math.cos(ang) * 1.7, math.sin(ang) * 1.7, length * 0.6 + seed)))
                if ridge:  # buttressed, fluted trunks read better in low light
                    r *= 1 + ridge * (abs(math.sin(ang * 3.5 + seed + math.sin(length * 0.7 + seed) * 0.8)) - 0.55) * (1 - 0.6 * t)
                q = p + (side * math.cos(a) + up * math.sin(a)) * r
                dd = data(t, ang) if data else (1, 0, 0, 0)
                row.append(self.vert(q, (uwrap * k / sides, length * vscale), dd))
            rows.append(row)
        self.grid(rows)
        if cap:
            tip = self.vert(pts[-1] + (pts[-1] - pts[-2]) * 0.3, (0, length * vscale), data(1, 0) if data else (1, 0, 0, 0))
            for a, b in zip(rows[-1], rows[-1][1:]):
                self.face(a, b, tip)
        return rows

    def lathe(self, profile, sides, origin=(0, 0, 0), axis=None, data=None, wobble=0.0, seed=0, uvs=1.0):
        """Revolves (radius, height) pairs; optional axis tilt."""
        o = Vector(origin)
        z = Vector(axis).normalized() if axis is not None else Vector((0, 0, 1))
        x = z.orthogonal().normalized()
        y = z.cross(x)
        rows = []
        m = len(profile)
        for i, (r, h) in enumerate(profile):
            row = []
            for k in range(sides + 1):
                a = TAU * (k % sides) / sides
                rr = r * (1 + wobble * noise.noise(Vector((math.cos(a) * 1.3 + seed, math.sin(a) * 1.3, h * 0.7))))
                p = o + x * math.cos(a) * rr + y * math.sin(a) * rr + z * h
                t = i / (m - 1)
                row.append(self.vert(p, (uvs * k / sides, t * uvs), data(t, a) if data else (1, 0, 0, 0)))
            rows.append(row)
        self.grid(rows)
        return rows

    def card(self, c, normal, up, w, h, cellxy=(0, 0), cells=2, data=(1, 0, 0, 0), n=None, pivot_top=False, bend=0.0, segs=1):
        """A leaf card. cellxy picks an atlas cell, counted from top left."""
        c = Vector(c)
        normal = Vector(normal).normalized()
        up = Vector(up)
        side = up.cross(normal)
        if side.length < 1e-4:
            side = normal.orthogonal()
        side.normalize()
        up = normal.cross(side).normalized()
        cx, cy = cellxy
        e = 0.004
        rows = []
        for j in range(segs + 1):
            t = j / segs
            row = []
            for s in (0, 1):
                yy = (-t if pivot_top else 0.5 - t) * h
                p = c + side * (s - 0.5) * w + up * yy + normal * (bend * t * t)
                u = (cx + (e if s == 0 else 1 - e)) / cells
                v = 1 - (cy + lerp(e, 1 - e, t)) / cells
                d = data(t) if callable(data) else data
                row.append(self.vert(p, (u, v), d, n if n is not None else normal, c))
            rows.append(row)
        self.grid(rows)

    def ribbon(self, pts, widths, across, uvcell=None, cells=2, data=None, cup=0.0, n=None):
        """A 3-vertex-wide strip following a path (petals, fronds, blades)."""
        pts = [Vector(p) for p in pts]
        rows, m = [], len(pts)
        for i, p in enumerate(pts):
            t = i / (m - 1)
            d = (pts[min(i + 1, m - 1)] - pts[max(i - 1, 0)]).normalized()
            sd = Vector(across)
            sd = (sd - d * sd.dot(d)).normalized()
            nn = sd.cross(d).normalized()
            w = widths(t) if callable(widths) else widths[i]
            row = []
            for k, s in enumerate((-1, 0, 1)):
                q = p + sd * s * w + nn * (cup * w * (abs(s)))
                if uvcell:
                    u = (uvcell[0] + 0.5 + s * 0.495) / cells
                    v = 1 - (uvcell[1] + 1 - t * 0.99 - 0.005) / cells
                else:
                    u, v = 0.5 + 0.5 * s, t
                row.append(self.vert(q, (u, v), data(t, s) if data else (1, t, 0, 0), n, pts[0]))
            rows.append(row)
        self.grid(rows)

    def add(self, other, offset=(0, 0, 0), rot=0.0, scale=1.0):
        base = len(self.v)
        c, s = math.cos(rot), math.sin(rot)

        def xf(p):
            return ((p[0] * c - p[1] * s) * scale + offset[0], (p[0] * s + p[1] * c) * scale + offset[1], p[2] * scale + offset[2])

        self.v += [xf(p) for p in other.v]
        self.center += [xf(p) for p in other.center]
        self.n += [(n[0] * c - n[1] * s, n[0] * s + n[1] * c, n[2]) if n else None for n in other.n]
        self.uv += other.uv
        self.data += other.data
        self.f += [tuple(i + base for i in f) for f in other.f]

    def build(self, name, smooth_shade=True):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        me.update()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        uv = me.uv_layers.new(name="UVMap")
        loops = np.zeros(len(me.loops), int)
        me.loops.foreach_get("vertex_index", loops)
        uv.data.foreach_set("uv", np.array(self.uv, float)[loops].ravel())
        put_data(me, self.data)
        c = np.array(self.center, float)
        put_center(me, np.stack([c[:, 0], c[:, 2], -c[:, 1]], 1))
        me.polygons.foreach_set("use_smooth", [smooth_shade] * len(me.polygons))
        if any(n is not None for n in self.n):
            auto = [tuple(v.normal) for v in me.vertices]
            me.normals_split_custom_set_from_vertices([Vector(n).normalized() if n is not None else a for n, a in zip(self.n, auto)])
        return ob


def put_data(me, values):
    a = me.attributes.get("_DATA") or me.attributes.new("_DATA", "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.array(values, float).ravel())


def get_data(me):
    out = np.zeros(len(me.vertices) * 4)
    me.attributes["_DATA"].data.foreach_get("color", out)
    return out.reshape(-1, 4)


def put_center(me, values):
    a = me.attributes.get("_CENTER") or me.attributes.new("_CENTER", "FLOAT_VECTOR", "POINT")
    a.data.foreach_set("vector", np.array(values, float).ravel())


def verts_of(me):
    out = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get("co", out)
    return out.reshape(-1, 3)


def ambient_occlusion(ob, rays=40, reach=3.0, ground=True, strength=1.0):
    """Ray-cast AO per vertex, 1 = open sky. Optionally counts the ground."""
    dg = bpy.context.evaluated_depsgraph_get()
    tree = BVHTree.FromObject(ob, dg)
    rnd = random.Random(3)
    dirs = []
    for i in range(rays):
        z = 1 - (i + 0.5) / rays * 2
        a = i * 2.39996 + rnd.random() * 0.2
        r = math.sqrt(1 - z * z)
        dirs.append(Vector((r * math.cos(a), r * math.sin(a), z)))
    out = []
    for v in ob.data.vertices:
        n = v.normal
        o = v.co + n * 0.02 * max(reach, 0.2)
        hit = tot = 0.0
        for d in dirs:
            w = d.dot(n)
            if w <= 0.05:
                continue
            tot += w
            loc, _, _, dist = tree.ray_cast(o, d, reach)
            if loc is not None:
                hit += w * (1 - dist / reach) ** 0.6
            elif ground and d.z < 0 and o.z + d.z * reach < 0:
                hit += w * 0.7
        out.append(1 - strength * hit / max(tot, 1e-5))
    return np.array(out)


def modify(ob, kind, **props):
    m = ob.modifiers.new(kind, kind)
    for k, v in props.items():
        setattr(m, k, v)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier=m.name)
    ob.select_set(False)
    return ob


def box_uv(ob, scale=0.25):
    """Tri-planar-style UVs for rocks: project along the dominant axis."""
    me = ob.data
    uv = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        n = p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            a = [(c.y, c.z), (c.x, c.z), (c.x, c.y)][ax]
            uv.data[li].uv = (a[0] * scale, a[1] * scale)


def shade(ob, on=True):
    ob.data.polygons.foreach_set("use_smooth", [on] * len(ob.data.polygons))


def export(filename, objects, animations=False):
    OUT.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
        for ch in o.children_recursive:
            ch.select_set(True)
    kw = dict(
        filepath=str(OUT / filename), export_format="GLB", use_selection=True, export_yup=True,
        export_attributes=True, export_materials="NONE", export_normals=True, export_texcoords=True,
        export_animations=animations, export_apply=False,
        export_vertex_color="ACTIVE" if animations else "NONE", export_all_vertex_colors=False,
        export_active_vertex_color_when_no_material=animations,
    )
    if animations:
        kw.update(export_animation_mode="ACTIONS", export_skins=True, export_force_sampling=True,
                  export_optimize_animation_size=True, export_def_bones=False, export_frame_step=2)
    bpy.ops.export_scene.gltf(**kw)
    tris = sum(len(p.vertices) - 2 for o in objects for x in [o, *o.children_recursive] if x.type == "MESH" for p in x.data.polygons)
    print(f"{filename}: {len(objects)} objects, {tris} triangles, {(OUT / filename).stat().st_size // 1024} KB")
