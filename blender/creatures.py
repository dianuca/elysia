"""ELYSIA's animals: modelled from blended volumes, painted per vertex, rigged
and animated here so the web build only plays clips.

  fenlop    a leaf-eared, sprig-antlered forest fawn
  puffkin   a hopping mushroom creature
  glimmoth  a moth the size of a bird
  veilray   a sky ray that drifts between the floating islands

COLOR_0 holds the painted colour, _DATA.b the bioluminescent mask.
Every creature faces -Y in Blender, which is +Z in three.js.
"""
import math
import random

import bpy
import numpy as np

from common import TAU, Mesh, Vector, ambient_occlusion, export, fbm, get_data, lerp, modify, noise, put_center, put_data, reset, shade, smooth

FPS = 24


def mixc(a, b, t):
    return tuple(lerp(x, y, max(0, min(1, t))) for x, y in zip(a, b))


def hexc(h):
    """sRGB hex to linear."""
    v = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in v)


def capsule(m, a, b, ra, rb, sides=14, rings=7):
    a, b = Vector(a), Vector(b)
    L = (b - a).length
    prof = [(ra * math.sin(t * math.pi / 2), -ra * math.cos(t * math.pi / 2)) for t in [i / rings for i in range(rings + 1)]]
    prof += [(rb * math.cos(t * math.pi / 2), L + rb * math.sin(t * math.pi / 2)) for t in [i / rings for i in range(rings + 1)]]
    prof[0] = (.0005, -ra)
    prof[-1] = (.0005, L + rb)
    m.lathe(prof, sides, a, (b - a) if L > 1e-5 else (0, 0, 1))


def ellipsoid(m, c, r, axis=(0, 0, 1), n=18):
    c = Vector(c)
    base = len(m.v)
    capsule(m, (0, 0, 0), (0, 0, 1e-6), 1, 1, n, 8)
    q = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized())
    for i in range(base, len(m.v)):
        v = Vector(m.v[i])
        m.v[i] = tuple(c + q @ Vector((v.x * r[0], v.y * r[1], v.z * r[2])))


def fuse(m, name, voxel, smooth_it=6, ratio=.35):
    """Union by voxel remesh, melt the seams, then simplify."""
    ob = m.build(name)
    for n in ("_DATA", "_CENTER"):
        ob.data.attributes.remove(ob.data.attributes[n])
    modify(ob, "REMESH", mode="VOXEL", voxel_size=voxel)
    modify(ob, "SMOOTH", factor=.5, iterations=smooth_it)
    modify(ob, "DECIMATE", ratio=ratio)
    shade(ob)
    return ob


def stamp(ob, color, glow=lambda p, n: 0, ao=None):
    """Paints COLOR_0 and the glow mask from functions of position."""
    me = ob.data
    a = me.color_attributes.get("Color") or me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    occ = ambient_occlusion(ob, 32, ao or .4, ground=False) if ao != 0 else np.ones(len(me.vertices))
    data = np.zeros((len(me.vertices), 4))
    cols = np.ones((len(me.vertices), 4))
    for i, v in enumerate(me.vertices):
        c = color(v.co, v.normal)
        cols[i, :3] = c
        data[i] = (occ[i], 0, glow(v.co, v.normal), 0)
    a.data.foreach_set("color", cols.ravel())
    put_data(me, data)
    k = me.color_attributes.find("Color")
    me.color_attributes.active_color_index = k
    me.color_attributes.render_color_index = k
    put_center(me, np.zeros((len(me.vertices), 3)))


def solid(m, name, color, glow=0.0):
    ob = m.build(name)
    stamp(ob, color if callable(color) else (lambda p, n: color), (lambda p, n: glow) if not callable(glow) else glow, 0)
    return ob


def join(obs, name):
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    obs[0].select_set(False)
    obs[0].name = obs[0].data.name = name
    return obs[0]


# ---------------------------------------------------------------- rigging

def rig(name, bones):
    """bones: {name: (head, tail, parent)}"""
    arm = bpy.data.armatures.new(name)
    ob = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    for n, (h, t, p) in bones.items():
        b = arm.edit_bones.new(n)
        b.head, b.tail = h, t
        b.roll = 0
        if p:
            b.parent = arm.edit_bones[p]
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in ob.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return ob


def seg_dist(p, a, b):
    ab = b - a
    t = max(0, min(1, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
    return (p - a - ab * t).length


def bind(mesh, arm, power=5.0, allow=None, fixed=None, bones=None):
    """Smooth distance weights with rules that stop left/right bleeding."""
    bones = bones or [b for b in arm.data.bones if b.name != "root"]
    groups = {b.name: mesh.vertex_groups.new(name=b.name) for b in arm.data.bones}
    for v in mesh.data.vertices:
        if fixed and (f := fixed(v)):
            groups[f].add([v.index], 1, "REPLACE")
            continue
        ws = []
        for b in bones:
            if allow and not allow(b.name, v.co):
                continue
            d = seg_dist(v.co, b.head_local, b.tail_local)
            ws.append((1 / max(d, .004) ** power, b.name))
        ws = sorted(ws, reverse=True)[:4]
        tot = sum(w for w, _ in ws)
        for w, n in ws:
            if w / tot > .02:
                groups[n].add([v.index], w / tot, "REPLACE")
    mesh.parent = arm
    mesh.modifiers.new("Armature", "ARMATURE").object = arm


def clip(arm, name, seconds, pose, step=3):
    """pose(u, turn, move): u loops 0..1. turn(bone, x, y, z) sets degrees in
    model space (x pitch, y roll, z yaw); move(bone, dx, dy, dz) in metres."""
    from mathutils import Euler
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data_create()
    arm.animation_data.action = act
    frames = int(round(seconds * FPS / step)) * step
    for f in range(0, frames + 1, step):
        for pb in arm.pose.bones:
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.location = (0, 0, 0)

        def turn(b, x=0, y=0, z=0):
            pb = arm.pose.bones[b]
            m = pb.bone.matrix_local.to_quaternion()
            q = Euler((math.radians(x), math.radians(y), math.radians(z))).to_quaternion()
            pb.rotation_quaternion = (m.inverted() @ q @ m) @ pb.rotation_quaternion

        def move(b, x=0, y=0, z=0):
            pb = arm.pose.bones[b]
            pb.location = pb.bone.matrix_local.to_quaternion().inverted() @ Vector((x, y, z))
        pose((f / frames) % 1.0, turn, move)
        for pb in arm.pose.bones:
            pb.keyframe_insert("rotation_quaternion", frame=f)
            pb.keyframe_insert("location", frame=f)
    return act


S = lambda u, k=1, p=0.0: math.sin(TAU * (u * k + p))


# ---------------------------------------------------------------- fenlop

def fenlop():
    m = Mesh()
    ellipsoid(m, (0, .10, .66), (.155, .30, .165))
    ellipsoid(m, (0, -.13, .685), (.15, .17, .175))
    ellipsoid(m, (0, .30, .675), (.15, .16, .165))
    capsule(m, (0, -.20, .74), (0, -.36, 1.0), .115, .075)
    ellipsoid(m, (0, -.42, 1.075), (.10, .125, .105))
    capsule(m, (0, -.48, 1.05), (0, -.585, 1.01), .062, .040)
    for s in (-1, 1):
        capsule(m, (s * .085, -.17, .62), (s * .085, -.155, .36), .062, .034)
        capsule(m, (s * .085, -.155, .36), (s * .085, -.175, .08), .034, .025)
        capsule(m, (s * .085, -.175, .08), (s * .085, -.20, .03), .030, .032)
        capsule(m, (s * .09, .32, .64), (s * .09, .27, .40), .088, .042)
        capsule(m, (s * .09, .27, .40), (s * .09, .36, .30), .042, .030)
        capsule(m, (s * .09, .36, .30), (s * .09, .33, .08), .030, .025)
        capsule(m, (s * .09, .33, .08), (s * .09, .305, .03), .030, .032)
    body = fuse(m, "body", .013, 5, .27)
    back, flank, belly, sock, mark = hexc("#3f6b57"), hexc("#7fae8b"), hexc("#f1ead2"), hexc("#3b3a4d"), hexc("#a8f0d8")
    rnd = random.Random(4)
    spots = []
    for s in (-1, 1):
        for i in range(11):
            y = -.12 + .055 * i + rnd.gauss(0, .012)
            spots.append((Vector((s * .11, y, .775 + rnd.gauss(0, .02) - .05 * (i % 2))), rnd.uniform(.014, .024)))

    def spot(p):
        return max([smooth(r, r * .6, (p - c).length) for c, r in spots] + [0])

    def col(p, n):
        t = .5 + .5 * n.z + .25 * fbm(p * 9, 2)
        c = mixc(flank, back, smooth(.35, .95, t))
        c = mixc(c, belly, smooth(.1, -.55, n.z) * smooth(.4, .55, p.z))
        c = mixc(c, belly, smooth(.05, .02, abs(p.x)) * smooth(-.24, -.32, p.y) * smooth(-.2, -.7, n.y) * smooth(.98, .8, p.z))
        c = mixc(c, sock, smooth(.30, .10, p.z))
        c = mixc(c, belly, smooth(-.50, -.56, p.y) * .85)
        if p.y < -.60 and p.z > 1.0:
            c = sock
        return mixc(c, mark, spot(p))
    stamp(body, col, lambda p, n: spot(p), .35)
    parts = [body]
    tags = {}
    eyes = Mesh()
    for s in (-1, 1):
        ellipsoid(eyes, (s * .076, -.475, 1.095), (.021, .029, .032), n=12)
    parts.append(solid(eyes, "eyes", lambda p, n: hexc("#ffffff") if (n.z > .55 and n.y < -.25) else hexc("#141226"), lambda p, n: .7 if (n.z > .55 and n.y < -.25) else 0))
    # Leaf ears, grown like foxglove leaves.
    ears = Mesh()
    for s in (-1, 1):
        b = Vector((s * .07, -.375, 1.14))
        d = Vector((s * .82, .38, .42)).normalized()
        pts = [b + d * .27 * t + Vector((0, 0, -.10 * t * t)) for t in [i / 7 for i in range(8)]]
        for z in (0, -.006):
            ears.ribbon([p + Vector((0, 0, z)) for p in (pts if z == 0 else pts)], lambda t: .062 * math.sin(math.pi * min(1, .12 + t * .86)) ** .8, (0, 1, .35 * s) if z == 0 else (0, -1, -.35 * s), cup=.28 if z == 0 else -.28)
    parts.append(solid(ears, "ears", lambda p, n: mixc(hexc("#5d9a72"), hexc("#f3b9c4"), smooth(.2, .7, n.dot(Vector((0, -.5, .6))))), 0))
    # Sprig antlers with glowing buds.
    ant, buds = Mesh(), Mesh()
    for s in (-1, 1):
        main = [Vector((s * .038, -.385, 1.165)), Vector((s * .075, -.345, 1.26)), Vector((s * .13, -.32, 1.34)), Vector((s * .15, -.345, 1.44))]
        ant.tube(main, lambda t: .013 * (1 - t * .6), 6, uwrap=1)
        for i, d in ((1, (.055, -.04, .055)), (2, (.07, .03, .035)), (2, (-.045, .01, .075))):
            q = main[i] + Vector((s * d[0], d[1], d[2]))
            ant.tube([main[i], (main[i] + q) / 2 + Vector((0, 0, .008)), q], [.008, .006, .004], 5, uwrap=1)
            ellipsoid(buds, q, (.013, .013, .018), n=8)
        ellipsoid(buds, main[-1], (.016, .016, .023), n=8)
    parts.append(solid(ant, "antlers", hexc("#6a5145")))
    parts.append(solid(buds, "buds", hexc("#ffd9a0"), 1.0))
    # Tail: a tuft of three leaves.
    tail = Mesh()
    for k in (-1, 0, 1):
        pts = [Vector((k * .05 * t, .44 + .17 * t, .72 + .10 * t - .16 * t * t)) for t in [i / 5 for i in range(6)]]
        for sg in (1, -1):
            tail.ribbon(pts, lambda t: .036 * math.sin(math.pi * min(1, .15 + t * .84)), (sg, 0, 0), cup=.2 * sg)
    parts.append(solid(tail, "tail", lambda p, n: mixc(hexc("#3f6b57"), hexc("#d8e8a8"), smooth(.44, .62, p.y))))
    counts = [len(p.data.vertices) for p in parts]
    ob = join(parts, "fenlop")
    bones = {"root": ((0, 0, 0), (0, 0, .2), None),
             "hips": ((0, .10, .68), (0, .36, .68), "root"), "chest": ((0, .10, .68), (0, -.18, .72), "root"),
             "neck": ((0, -.20, .76), (0, -.36, 1.02), "chest"), "head": ((0, -.36, 1.03), (0, -.58, 1.03), "neck"),
             "tail": ((0, .43, .72), (0, .60, .70), "hips")}
    for s, n in ((-1, "R"), (1, "L")):
        bones["ear" + n] = ((s * .07, -.375, 1.14), (s * .29, -.27, 1.2), "head")
        bones["f1" + n] = ((s * .085, -.17, .64), (s * .085, -.155, .36), "chest")
        bones["f2" + n] = ((s * .085, -.155, .36), (s * .085, -.175, .08), "f1" + n)
        bones["f3" + n] = ((s * .085, -.175, .08), (s * .085, -.21, .02), "f2" + n)
        bones["b1" + n] = ((s * .09, .32, .66), (s * .09, .27, .40), "hips")
        bones["b2" + n] = ((s * .09, .27, .40), (s * .09, .36, .30), "b1" + n)
        bones["b3" + n] = ((s * .09, .36, .30), (s * .09, .33, .08), "b2" + n)
        bones["b4" + n] = ((s * .09, .33, .08), (s * .09, .295, .02), "b3" + n)
    arm = rig("fenlop_rig", bones)
    c1 = np.cumsum(counts)

    def fixed(v):
        i = v.index
        if i < c1[0]:
            return "head" if v.co.z > 1.02 and v.co.y < -.38 else None
        if i < c1[1] or c1[2] <= i < c1[4]:
            return "head"
        if i < c1[2]:
            return "earL" if v.co.x > 0 else "earR"
        return "tail"

    def allow(n, p):
        if n.startswith("ear") or n == "tail":
            return False
        if n[-1] in "LR":
            if (p.x > 0) != (n[-1] == "L") or p.z > .66:
                return False
            return n[0] == ("f" if p.y < .08 else "b")
        return p.z > .5 or n in ("hips", "chest") and p.z > .55
    bind(ob, arm, 5, allow, fixed)

    def fold(turn, a):
        """a 0 stands, 1 lies curled."""
        for n in "LR":
            turn("f1" + n, -62 * a); turn("f2" + n, 138 * a); turn("f3" + n, -60 * a)
            turn("b1" + n, -58 * a); turn("b2" + n, 78 * a); turn("b3" + n, -88 * a); turn("b4" + n, 40 * a)

    def idle(u, turn, move):
        move("root", 0, 0, .006 * S(u, 2))
        turn("chest", .8 * S(u, 2)); turn("neck", 3 * S(u) - 2); turn("head", 3 * S(u, 1, .2), 0, 9 * S(u, 1, .1) * abs(S(u, .5)))
        fl = math.exp(-((u - .32) * 28) ** 2) + math.exp(-((u - .38) * 28) ** 2)
        turn("earL", 0, -26 * fl, 14 * S(u, 1)); turn("earR", 0, 18 * math.exp(-((u - .7) * 24) ** 2), 10 * S(u, 1, .3))
        turn("tail", 4 * S(u, 2), 0, 12 * S(u, 4) * smooth(.45, .6, u) * smooth(.95, .8, u))

    def graze(u, turn, move):
        d = smooth(0, .18, u) * smooth(1, .82, u)
        turn("chest", 9 * d); turn("neck", 62 * d); turn("head", -8 * d + 5 * d * S(u, 7))
        turn("f1L", -16 * d); turn("f1R", 8 * d)
        turn("earL", 0, -8 * d + 10 * S(u, 3) * d); turn("earR", 0, 8 * d); turn("tail", 0, 0, 14 * S(u, 5) * d)

    def walk(u, turn, move):
        move("root", 0, 0, .012 * S(u, 2, .1))
        turn("chest", 1.6 * S(u, 2), 2 * S(u)); turn("hips", 0, -2.5 * S(u))
        turn("neck", -3 + 4 * S(u, 2, .15)); turn("head", 2 - 3 * S(u, 2, .25))
        turn("tail", 6 * S(u, 2)); turn("earL", 0, -8 + 5 * S(u, 2)); turn("earR", 0, 8 - 5 * S(u, 2))
        for n, ph in (("L", 0), ("R", .5)):
            f = S(u, 1, ph); l = max(0, S(u, 1, ph + .25))
            turn("f1" + n, 24 * f); turn("f2" + n, 46 * l); turn("f3" + n, 22 * l - 10 * f)
            f = S(u, 1, ph + .72); l = max(0, S(u, 1, ph + .97))
            turn("b1" + n, 22 * f); turn("b2" + n, 26 * l); turn("b3" + n, -30 * l); turn("b4" + n, 34 * l)

    def sleep(u, turn, move):
        fold(turn, 1)
        move("root", 0, 0, -.42 + .005 * S(u))
        turn("chest", 1.2 * S(u)); turn("neck", 40, 0, 64); turn("head", 24, 26, 42)
        turn("earL", 0, 14, 0); turn("earR", 0, -10, 0); turn("tail", -10, 0, 36)

    def curious(u, turn, move):
        t = S(u) * .5 + .5
        move("root", 0, -.03 * t, 0)
        turn("chest", -3); turn("neck", -10 + 16 * t); turn("head", 6 - 6 * t, 19 * S(u, 1, .15), 5 * S(u))
        turn("earL", 0, -24 + 5 * S(u, 3), 24); turn("earR", 0, 24, -24 + 5 * S(u, 3)); turn("f1R", -20 * t); turn("f2R", 44 * t)
        turn("tail", 14, 0, 22 * S(u, 5))
    clip(arm, "idle", 5, idle); clip(arm, "graze", 6, graze); clip(arm, "walk", 1.25, walk, 2)
    clip(arm, "sleep", 4, sleep, 6); clip(arm, "curious", 4, curious)
    return arm


# ---------------------------------------------------------------- puffkin

def puffkin():
    m = Mesh()
    ellipsoid(m, (0, 0, .20), (.135, .125, .15))
    ellipsoid(m, (0, .01, .30), (.105, .10, .10))
    for s in (-1, 1):
        ellipsoid(m, (s * .065, -.02, .035), (.042, .062, .034))
        capsule(m, (s * .12, -.02, .215), (s * .165, -.05, .165), .026, .022)
    body = fuse(m, "body", .009, 5, .22)
    cream, blush = hexc("#f4e6cd"), hexc("#f0a3a0")
    stamp(body, lambda p, n: mixc(mixc(cream, hexc("#b79c8e"), smooth(.10, .0, p.z)), blush, .75 * max(smooth(.030, .012, (p - Vector((s * .075, -.108, .222))).length) for s in (-1, 1))), ao=.2)
    parts = [body]
    eyes = Mesh()
    for s in (-1, 1):
        ellipsoid(eyes, (s * .043, -.112, .262), (.014, .010, .019), n=10)
    parts.append(solid(eyes, "eyes", lambda p, n: hexc("#ffffff") if (n.z > .5 and n.y < -.2) else hexc("#1b1428"), 0))
    cap = Mesh()
    prof = [(.05, .325), (.11, .318), (.175, .302), (.205, .306), (.212, .328), (.198, .372), (.165, .418), (.115, .452), (.06, .470), (.002, .476)]
    fine = []
    for (r0, h0), (r1, h1) in zip(prof, prof[1:]):
        fine += [(lerp(r0, r1, j / 3), lerp(h0, h1, j / 3)) for j in range(3)]
    fine.append(prof[-1])
    cap.lathe(fine, 60, wobble=.10, seed=3)
    hood, dot = hexc("#c4576a"), hexc("#ffe7b8")
    pts = [Vector((math.cos(k * 2.4) * .19 * ((k + .4) / 13) ** .5, math.sin(k * 2.4) * .19 * ((k + .4) / 13) ** .5, 0)) for k in range(13)]

    def dots(p):
        if p.z < .325:
            return 0
        return max(smooth(1.0, .75, (Vector((p.x, p.y, 0)) - q).length / (.030 - .008 * (i % 3))) for i, q in enumerate(pts))
    parts.append(solid(cap, "cap", lambda p, n: mixc(hexc("#e9c9b4"), mixc(mixc(hood, hexc("#8a3f6b"), smooth(.42, .31, p.z)), dot, dots(p)), smooth(.300, .312, p.z) if math.hypot(p.x, p.y) > .19 or n.z > 0 else 0), lambda p, n: .85 * dots(p) if n.z > 0 else .35))
    sprout = Mesh()
    sprout.tube([Vector((0, 0, .47)), Vector((.008, 0, .515)), Vector((.028, 0, .55))], .006, 5, uwrap=1)
    for a in (-.5, 2.4):
        d = Vector((math.cos(a), math.sin(a), 0))
        p = [Vector((.028, 0, .548)) + d * .085 * t + Vector((0, 0, .05 * t - .055 * t * t)) for t in [i / 4 for i in range(5)]]
        for sg in (1, -1):
            sprout.ribbon(p, lambda t: .026 * math.sin(math.pi * min(1, .1 + .88 * t)), (-d.y * sg, d.x * sg, 0), cup=.3 * sg)
    parts.append(solid(sprout, "sprout", hexc("#8cc46f")))
    counts = np.cumsum([len(p.data.vertices) for p in parts])
    ob = join(parts, "puffkin")
    arm = rig("puffkin_rig", {
        "root": ((0, 0, 0), (0, 0, .08), None), "body": ((0, 0, .08), (0, 0, .28), "root"), "cap": ((0, 0, .30), (0, 0, .46), "body"),
        "sprout": ((0, 0, .47), (.02, 0, .55), "cap"),
        "armL": ((.115, -.02, .22), (.17, -.05, .165), "body"), "armR": ((-.115, -.02, .22), (-.17, -.05, .165), "body"),
        "legL": ((.065, 0, .08), (.065, -.03, .02), "root"), "legR": ((-.065, 0, .08), (-.065, -.03, .02), "root")})

    def fixed(v):
        if v.index < counts[0]:
            return None
        return "body" if v.index < counts[1] else "cap" if v.index < counts[2] else "sprout"

    def allow(n, p):
        if n in ("cap", "sprout"):
            return False
        if n.startswith("arm"):
            return abs(p.x) > .12 and .12 < p.z < .25 and (p.x > 0) == (n[-1] == "L")
        if n.startswith("leg"):
            return p.z < .085 and (p.x > 0) == (n[-1] == "L")
        return True
    bind(ob, arm, 4, allow, fixed)

    def idle(u, turn, move):
        turn("body", 1.5 * S(u, 1, .2), 5 * S(u)); turn("cap", 2 * S(u, 2), 5 * S(u, 1, -.12)); turn("sprout", 14 * S(u, 2, .1), 12 * S(u, 1, -.2))
        move("body", 0, 0, .004 * S(u, 2)); turn("armL", 0, 12 * S(u, 2)); turn("armR", 0, -12 * S(u, 2))

    def walk(u, turn, move):
        air = max(0, S(u, 1, -.12)) ** .8
        land = math.exp(-((u - .72) * 11) ** 2) + math.exp(-((u - .06) * 11) ** 2)
        move("root", 0, 0, .15 * air); move("body", 0, 0, -.035 * land + .012 * air); move("cap", 0, 0, .022 * air - .024 * land)
        turn("body", 10 * air - 7 * land); turn("cap", -8 * air + 9 * land); turn("sprout", -30 * air + 34 * land)
        turn("legL", 42 * air); turn("legR", 34 * air); turn("armL", 0, -62 * air); turn("armR", 0, 62 * air)

    def sleep(u, turn, move):
        b = S(u)
        move("root", 0, 0, -.012); move("body", 0, 0, -.045 + .006 * b); move("cap", 0, -.022, -.050 + .008 * b)
        turn("body", 7); turn("cap", 15 + 1.5 * b, 5); turn("sprout", 34 + 4 * b); turn("armL", 0, 22); turn("armR", 0, -22)

    def curious(u, turn, move):
        t = S(u, 1, -.25) * .5 + .5
        move("root", 0, 0, .025 * abs(S(u, 3)) * (1 - t)); turn("body", -7 * t, 9 * S(u, 1, .1)); turn("cap", -13 * t, 15 * S(u, 1, .1)); move("cap", 0, .008 * t, .024 * t)
        turn("sprout", 12 * S(u, 4)); turn("armL", 0, -50 * t + 12 * S(u, 6) * t); turn("armR", 0, 24 * t)
    clip(arm, "idle", 3, idle); clip(arm, "walk", .8, walk, 1); clip(arm, "sleep", 4, sleep, 6); clip(arm, "curious", 3, curious)
    return arm


# ---------------------------------------------------------------- wings

def wing(m, outline, sides, nx, ny, z=0.0, dome=.02):
    """A fine grid clipped to a polar outline, so patterns can be painted."""
    root, reach = Vector((*outline["root"], z)), outline["r"]
    a0, a1 = outline["a"]
    rows = []
    for i in range(nx + 1):
        t = i / nx
        row = []
        for j in range(ny + 1):
            a = lerp(a0, a1, j / ny)
            r = reach(j / ny) * t
            row.append(m.vert((sides * (root.x + math.cos(a) * r), root.y - math.sin(a) * r, root.z + dome * math.sin(t * math.pi)), (t, j / ny)))
        rows.append(row)
    m.grid(rows if sides > 0 else [r[::-1] for r in rows])
    return rows


def glimmoth():
    m = Mesh()
    ellipsoid(m, (0, -.02, 0), (.034, .052, .036))
    ellipsoid(m, (0, .07, -.005), (.027, .085, .027))
    ellipsoid(m, (0, -.085, .008), (.027, .027, .026))
    body = fuse(m, "body", .0055, 3, .3)
    stamp(body, lambda p, n: mixc(mixc(hexc("#efe3cf"), hexc("#7d6a9c"), .5 + .5 * math.sin(p.y * 150)) if p.y > .02 else hexc("#f5ecdc"), hexc("#4a3d6b"), smooth(.3, 1, -n.z) * .5), lambda p, n: .35 * smooth(.02, .1, p.y), .06)
    parts = [body]
    e = Mesh()
    for s in (-1, 1):
        ellipsoid(e, (s * .019, -.099, .013), (.0095, .0095, .011), n=8)
    parts.append(solid(e, "eyes", hexc("#17132b")))
    ant = Mesh()
    for s in (-1, 1):
        pts = [Vector((s * (.010 + .055 * t), -.105 - .075 * t + .02 * t * t, .026 + .05 * t - .022 * t * t)) for t in [i / 7 for i in range(8)]]
        for sg in (1, -1):
            ant.ribbon(pts, lambda t: .013 * math.sin(math.pi * min(1, .08 + t * .9)), (.6 * sg, .1 * sg, .6 * s * sg), cup=.1 * sg)
    parts.append(solid(ant, "antennae", hexc("#e7c98c"), .3))
    fr = dict(root=(.022, -.035), a=(math.radians(-8), math.radians(62)), r=lambda q: .30 * (.80 + .22 * math.sin(q * math.pi) + .06 * math.sin(q * 15) * (1 - q)))
    hr = dict(root=(.018, .02), a=(math.radians(-78), math.radians(2)), r=lambda q: .235 * (.70 + .30 * math.sin((q * .9 + .12) * math.pi) + .05 * math.sin(q * 20)))
    kinds = []
    for s in (1, -1):
        for o, z, k in ((fr, .012, "f"), (hr, .004, "h")):
            w = Mesh()
            wing(w, o, s, 20, 20, z)
            uvs = list(w.uv)

            def eyes(t, q, k=k):
                c = (.70, .50) if k == "f" else (.66, .48)
                return math.hypot((t - c[0]) * 1.0, (q - c[1]) * .9)

            ob = w.build("w")
            me = ob.data

            def paint(i, k=k):
                t, q = uvs[i]
                base = mixc(hexc("#5b4a9e"), hexc("#ef9ab0") if k == "f" else hexc("#6fc7c3"), smooth(.15, .85, t))
                vein = abs(math.sin(q * math.pi * 6)) ** 9
                base = mixc(base, hexc("#f7e6c4"), .55 * vein * smooth(.05, .3, t))
                base = mixc(base, hexc("#2b2356"), smooth(.86, .95, t))
                base = mixc(base, hexc("#ffe9b0"), smooth(.03, .0, abs(t - .93)) * (.5 + .5 * math.cos(q * 60)))
                d = eyes(t, q)
                base = mixc(base, hexc("#241c4a"), smooth(.17, .145, d))
                base = mixc(base, hexc("#a9fff0"), smooth(.115, .085, d))
                base = mixc(base, hexc("#fff3c4"), smooth(.05, .03, d))
                return base, max(smooth(.115, .085, d), .8 * smooth(.03, .0, abs(t - .93)) * (.5 + .5 * math.cos(q * 60)))
            cols, data = [], []
            for i in range(len(me.vertices)):
                c, g = paint(i)
                cols.append((*c, 1)); data.append((lerp(.75, 1, uvs[i][0]), 0, g, 0))
            a = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
            a.data.foreach_set("color", np.array(cols, float).ravel())
            put_data(me, data)
            kinds.append((k + ("L" if s > 0 else "R"), len(me.vertices)))
            parts.append(ob)
    n0 = sum(len(p.data.vertices) for p in parts[:3])
    cuts = []
    acc = n0
    for k, n in kinds:
        cuts.append((acc, acc + n, k)); acc += n
    ob = join(parts, "glimmoth")
    bones = {"root": ((0, 0, 0), (0, 0, .03), None), "body": ((0, -.02, 0), (0, .14, 0), "root"), "head": ((0, -.06, .005), (0, -.11, .01), "root")}
    for s, n in ((1, "L"), (-1, "R")):
        bones["f1" + n] = ((s * .022, -.035, .012), (s * .15, -.10, .012), "root")
        bones["f2" + n] = ((s * .15, -.10, .012), (s * .29, -.16, .012), "f1" + n)
        bones["h1" + n] = ((s * .018, .02, .004), (s * .10, .10, .004), "root")
        bones["h2" + n] = ((s * .10, .10, .004), (s * .19, .19, .004), "h1" + n)
    arm = rig("glimmoth_rig", bones)
    groups = {b.name: ob.vertex_groups.new(name=b.name) for b in arm.data.bones}
    for v in ob.data.vertices:
        i = v.index
        if i < n0:
            groups["head" if v.co.y < -.062 else "body"].add([i], 1, "REPLACE")
            continue
        k = next(k for a, b, k in cuts if a <= i < b)
        t = smooth(.10, .20, (v.co - Vector((0, 0, v.co.z))).length)
        groups[k[0] + "1" + k[1]].add([i], 1 - t, "REPLACE")
        groups[k[0] + "2" + k[1]].add([i], t, "REPLACE")
    ob.parent = arm
    ob.modifiers.new("Armature", "ARMATURE").object = arm

    def wings(turn, up, fold=0.0, lag=0.0, sweep=0.0):
        for n, s in (("L", 1), ("R", -1)):
            turn("f1" + n, 0, -s * up, s * sweep); turn("f2" + n, 0, -s * (up * .35 + lag))
            turn("h1" + n, 0, -s * up * .92, s * fold * -18); turn("h2" + n, 0, -s * (up * .3 + lag))

    def fly(u, turn, move):
        wings(turn, 14 + 50 * S(u), lag=22 * S(u, 1, -.2)); move("root", 0, 0, -.022 * S(u)); turn("body", 9 + 6 * S(u, 1, .3)); turn("head", -4)

    def glide(u, turn, move):
        wings(turn, 11 + 6 * S(u), lag=4 * S(u, 2)); turn("body", 5 + 3 * S(u)); move("root", 0, 0, .008 * S(u))

    def idle(u, turn, move):
        wings(turn, 34 + 24 * S(u), lag=4 * S(u, 1, -.1)); turn("body", 3 * S(u, 2)); turn("head", 5 * S(u, 2, .2), 0, 6 * S(u))

    def sleep(u, turn, move):
        wings(turn, 74 + 2.5 * S(u), .6, 3); turn("head", 14); turn("body", 5 + S(u))

    def curious(u, turn, move):
        wings(turn, 26 + 42 * S(u, 3), lag=15 * S(u, 3, -.2)); turn("body", 26 + 5 * S(u)); turn("head", -20, 16 * S(u), 10 * S(u, 1, .25)); move("root", .02 * S(u), 0, .012 * S(u, 3, .5))
    clip(arm, "fly", .5, fly, 1); clip(arm, "glide", 2, glide); clip(arm, "idle", 3, idle); clip(arm, "sleep", 4, sleep, 6); clip(arm, "curious", 2, curious, 1)
    return arm


# ---------------------------------------------------------------- veilray

def veilray():
    span, segs, ny = 3.4, 34, 22
    m = Mesh()
    top, bot = [], []
    for side in (0, 1):
        rows = []
        for i in range(-segs, segs + 1):
            u = i / segs
            au = abs(u)
            lead = -1.25 + 1.05 * au ** 1.5 + .5 * au ** 6
            trail = 1.15 - .95 * au ** .75 + .55 * au ** 5
            row = []
            for j in range(ny + 1):
                q = j / ny
                y = lerp(lead, trail, q)
                th = .34 * (1 - au) ** 1.7 * math.sin(math.pi * q ** .62) ** .9 + .012 * math.sin(math.pi * q)
                z = th * (1 if side == 0 else -.55)
                row.append(m.vert((u * span, y, z), (u * .5 + .5, q)))
            rows.append(row if side == 0 else row[::-1])
        m.grid([r[::-1] for r in rows])
    n_wing = len(m.v)
    tailpts = [Vector((0, 1.0 + 4.2 * t, .03 * math.sin(t * 5))) for t in [i / 24 for i in range(25)]]
    m.tube(tailpts, lambda t: .10 * (1 - t) ** 1.3 + .008, 8, uwrap=1)
    n_tail = len(m.v)
    for s in (-1, 1):  # trailing veils
        for k, (x, L) in enumerate(((.55, 2.1), (1.25, 1.6))):
            y0 = 1.15 - .95 * (x / span) ** .75
            pts = [Vector((s * (x + .10 * t), y0 - .15 + L * t, 0)) for t in [i / 10 for i in range(11)]]
            for sg in (1, -1):
                m.ribbon(pts, lambda t: .13 * (1 - t) ** .8 + .004, (sg, 0, 0), cup=.15 * sg)
    for s in (-1, 1):  # cephalic fins
        pts = [Vector((s * (.30 - .06 * t), -1.10 - .52 * t, -.10 * t * t + .02)) for t in [i / 6 for i in range(7)]]
        for sg in (1, -1):
            m.ribbon(pts, lambda t: .11 * (1 - t * .7), (sg, 0, .4 * s * sg), cup=.3 * sg)
    uvs = list(m.uv)
    ob = m.build("veilray")
    deep, mid, rim, pale = hexc("#1f3a63"), hexc("#3f7f9c"), hexc("#f0b7a4"), hexc("#f3efe0")

    def rings(p):
        x, y = abs(p.x), p.y
        g = 0
        for k in range(6):
            c = (.45 + .42 * k, -.35 + .13 * k + .045 * k * k)
            d = math.hypot(x - c[0], y - c[1])
            R = .17 - .018 * k
            g = max(g, smooth(.030, .012, abs(d - R)), smooth(.045, .02, d))
        spine = smooth(.025, .0, x) * (.5 + .5 * math.cos(y * 26)) * smooth(-1.0, -.6, y)
        return max(g, spine)

    def col(p, n):
        au = abs(p.x) / span
        c = mixc(deep, mid, smooth(.0, .55, au + .25 * fbm(p * 1.6, 3)))
        c = mixc(c, rim, smooth(.60, 1.0, au))
        if p.y > 1.2:
            c = mixc(c, rim, smooth(1.2, 3.4, p.y))
        if n.z < -.1:
            c = mixc(pale, c, smooth(.25, 1.0, au))
            return c
        return mixc(c, hexc("#b9fff0"), rings(p))
    stamp(ob, col, lambda p, n: (rings(p) if n.z > 0 else 0) + .7 * smooth(2.5, 5, p.y), 0)
    bones = {"root": ((0, 0, 0), (0, 0, .3), None), "core": ((0, -.9, 0), (0, .7, 0), "root")}
    prev = "core"
    for k in range(5):
        y = .9 + .86 * k
        bones[f"t{k}"] = ((0, y, 0), (0, y + .86, 0), prev); prev = f"t{k}"
    xs = [.35, 1.15, 1.95, 2.7, 3.4]
    for s, n in ((1, "L"), (-1, "R")):
        prev = "core"
        for k in range(4):
            f = lambda x: -.1 + .28 * (x / span) ** 2
            bones[f"w{k}{n}"] = ((s * xs[k], f(xs[k]), 0), (s * xs[k + 1], f(xs[k + 1]), 0), prev); prev = f"w{k}{n}"
    arm = rig("veilray_rig", bones)
    groups = {b.name: ob.vertex_groups.new(name=b.name) for b in arm.data.bones}
    for v in ob.data.vertices:
        p, i = v.co, v.index
        if n_wing <= i < n_tail or (p.y > 1.15 and abs(p.x) < .2):
            k = max(0, min(4.0, (p.y - .9) / .86 - .5))
            a = int(k); fr = k - a
            groups[f"t{a}"].add([i], 1 - fr, "REPLACE")
            if a < 4:
                groups[f"t{a + 1}"].add([i], fr, "REPLACE")
            continue
        x, n = abs(p.x), "L" if p.x > 0 else "R"
        if x < .35:
            groups["core"].add([i], 1, "REPLACE")
            continue
        k = (x - .35) / .78
        a = int(min(k, 3.999))
        fr = k - a
        lo = "core" if a == 0 else f"w{a - 1}{n}"
        w = smooth(0, 1, min(1, fr * 1.0 + .5)) if a == 0 else smooth(0, 1, fr)
        groups[lo].add([i], 1 - w, "REPLACE")
        groups[f"w{a}{n}"].add([i], w, "REPLACE")
    ob.parent = arm
    ob.modifiers.new("Armature", "ARMATURE").object = arm

    def beat(amp, base):
        def pose(u, turn, move):
            move("root", 0, 0, -.22 * amp * S(u, 1, .05)); turn("core", 4 * S(u, 1, .25) * amp)
            for n, s in (("L", 1), ("R", -1)):
                for k in range(4):
                    turn(f"w{k}{n}", 0, -s * (base + amp * (13 + 3.5 * k) * S(u, 1, -.10 * k)))
            for k in range(5):
                turn(f"t{k}", 6 * S(u, 1, -.14 * k - .2) * amp, 0, 4 * S(u, 1, -.12 * k))
        return pose

    def curious(u, turn, move):
        beat(.6, 5)(u, turn, move)
        turn("core", 0, 12 * S(u), 0)
    clip(arm, "fly", 3.2, beat(1, 1)); clip(arm, "glide", 5, beat(.28, 3)); clip(arm, "curious", 4, curious)
    clip(arm, "sleep", 7, beat(.13, -5), 6)
    return arm


def build():
    for f in (fenlop, puffkin, glimmoth, veilray):
        reset()
        bpy.context.scene.render.fps = FPS
        arm = f()
        for pb in arm.pose.bones:
            pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
        export(f"{f.__name__}.glb", [arm], animations=True)


if __name__ == "__main__":
    build()
