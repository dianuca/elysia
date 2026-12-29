"""Stone, crystal and the bones of the places: rocks, floating islands, the
cavern shell, and the sanctuary's ruins.

  _DATA  r occlusion, g moss / grass on top, b carved glow, a random per block
"""
import math
import random

import bpy
import numpy as np

from common import (TAU, Mesh, Vector, ambient_occlusion, box_uv, export, fbm, get_data, lerp, modify, noise,
                    put_center, put_data, reset, shade, smooth, verts_of)


def finalize(ob, reach=2.0, moss=.5, glow=None, tint=None, rays=36, uv=.22, ground=True, moss_from=.45):
    """Common finish: UVs, occlusion, moss on ledges, optional glow mask."""
    me = ob.data
    me.validate()
    box_uv(ob, uv)
    ao = ambient_occlusion(ob, rays, reach, ground)
    co = verts_of(me)
    d = np.zeros((len(me.vertices), 4))
    d[:, 0] = ao
    for i, v in enumerate(me.vertices):
        patch = .5 + noise.noise(v.co * 1.3) * .9
        d[i, 1] = moss * smooth(moss_from, .95, v.normal.z) * smooth(.2, .7, patch + .25 * (1 - ao[i]))
        d[i, 2] = glow(v.co, v.normal) if glow else 0
        d[i, 3] = tint(v.co) if tint else .5
    put_data(me, d)
    put_center(me, np.zeros((len(me.vertices), 3)))
    return ob


def ico(name, sub, r=1.0):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r)
    ob = bpy.context.object
    ob.name = ob.data.name = name
    ob.select_set(False)
    return ob


def rock(name, seed, scale):
    rnd = random.Random(seed)
    ob = ico(name, 4)
    planes = []
    for _ in range(15):
        n = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(.15, 1))).normalized()
        planes.append((n, rnd.uniform(.62, .9)))
    for v in ob.data.vertices:
        p = v.co.copy()
        for n, d in planes:
            k = p.dot(n) - d
            if k > 0:
                p -= n * k * .88
        p *= 1 + .10 * fbm(p * 2.4, 3, seed)
        v.co = Vector((p.x * scale[0], p.y * scale[1], p.z * scale[2] + scale[2] * .28))
    ob.data.update()
    shade(ob)
    return finalize(ob, 1.0, 1.0)


def crystal(name, seed, count, spread, h):
    """Six-sided prisms with chiselled tips. b holds height for the inner glow."""
    rnd = random.Random(seed)
    m = Mesh()
    for k in range(count):
        a = k * 2.4 + rnd.random()
        r = spread * (k / count) ** .7
        H = h * rnd.uniform(.45, 1) * (1.1 - .6 * k / count)
        R = H * rnd.uniform(.12, .17)
        ax = Vector((math.cos(a) * r * .55 / h * 1.7, math.sin(a) * r * .55 / h * 1.7, 1)).normalized()
        o = Vector((math.cos(a) * r, math.sin(a) * r, -.12 * h))
        x = ax.orthogonal().normalized()
        y = ax.cross(x)
        tint = rnd.random()
        tw = rnd.random()
        off = (x * rnd.gauss(0, .3) + y * rnd.gauss(0, .3)) * R
        prof = [(.8, 0), (1, .25), (.93, .78)]
        rings = [[o + ax * H * z + (x * math.cos(TAU * j / 6 + tw) + y * math.sin(TAU * j / 6 + tw)) * R * rr * (1 + .22 * math.sin(j * 2.3 + k)) for j in range(6)] for rr, z in prof]
        tip = o + ax * H + off
        for i in range(2):
            for j in range(6):
                q = [rings[i][j], rings[i][(j + 1) % 6], rings[i + 1][(j + 1) % 6], rings[i + 1][j]]
                zs = [prof[i][1], prof[i][1], prof[i + 1][1], prof[i + 1][1]]
                m.face(*[m.vert(p, (j / 6, z), (lerp(.5, 1, z), 0, z, tint)) for p, z in zip(q, zs)])
        for j in range(6):
            m.face(*[m.vert(p, (j / 6, z), (1, 0, z, tint)) for p, z in ((rings[2][j], .78), (rings[2][(j + 1) % 6], .78), (tip, 1))])
    return m.build(name, smooth_shade=False)


def island(name, seed, R, depth):
    """A drifting island: grassy crown, root-torn rock below."""
    m = Mesh()
    sides, rows = 40, []
    top = m.vert((0, 0, R * .10), (0, 0))
    for i in range(1, 10):
        t = i / 9
        rows.append([m.vert(((R * t) * (1 + .20 * fbm((math.cos(a) * 1.4, math.sin(a) * 1.4, seed), 3) * 2 * t) * math.cos(a),
                             (R * t) * (1 + .20 * fbm((math.cos(a) * 1.4, math.sin(a) * 1.4, seed), 3) * 2 * t) * math.sin(a),
                             R * .10 * (1 - t ** 3) + .12 * fbm((math.cos(a) * t * 3, math.sin(a) * t * 3, seed + 4), 3) * R * .4)) for a in [TAU * k / sides for k in range(sides)]])
    rim = [Vector(m.v[i]) for i in rows[-1]]
    for i in range(1, 17):
        t = i / 16
        row = []
        for k in range(sides):
            a = TAU * k / sides
            fang = max(0, noise.noise(Vector((math.cos(a) * 1.9, math.sin(a) * 1.9, seed * 2.0)))) * 1.3
            s = (1 - t) ** (.55 + .95 * fang) * (1 + .34 * fbm((math.cos(a) * 2.2, math.sin(a) * 2.2, t * 3.4 + seed), 4) * 2)
            if t == 1:
                s = .015
            row.append(m.vert((rim[k].x * s * (1.05 if t < .1 else 1), rim[k].y * s * (1.05 if t < .1 else 1), rim[k].z - depth * (t ** 1.15) * (1 + .3 * fang * (1 - t)))))
        rows.append(row)
    for k in range(sides):
        m.face(top, rows[0][k], rows[0][(k + 1) % sides])
    m.grid([r[::-1] for r in rows], close=True)
    ob = m.build(name)
    ob.data.update()
    finalize(ob, R * .5, 0, ground=False, uv=.12)
    d = get_data(ob.data)
    for i, v in enumerate(ob.data.vertices):
        d[i, 1] = smooth(.45, .8, v.normal.z) if v.co.z > -R * .12 else 0
    put_data(ob.data, d)
    return ob


def block(m, c, size, rot=0.0, rnd=None, tilt=(0, 0), glow=0.0, bevel=.035, tint=None):
    """A worn ashlar: bevelled box with jittered corners."""
    rnd = rnd or random.Random(1)
    cz, sz = math.cos(rot), math.sin(rot)
    t = tint if tint is not None else rnd.random()
    hx, hy, hz = [s / 2 for s in size]
    c = Vector(c)
    jit = {}

    def pt(ix, iy, iz, ax):
        b = [bevel] * 3
        b[ax] = 0
        key = (ix, iy, iz)
        if key not in jit:
            jit[key] = Vector((rnd.gauss(0, .012), rnd.gauss(0, .012), rnd.gauss(0, .012)))
        p = Vector((ix * (hx - b[0]), iy * (hy - b[1]), iz * (hz - b[2]))) + jit[key]
        p = Vector((p.x, p.y + p.z * tilt[0], p.z + p.x * tilt[1]))
        return Vector((p.x * cz - p.y * sz, p.x * sz + p.y * cz, p.z)) + c

    vid = {}
    for ax in range(3):
        for s in (-1, 1):
            for u in (-1, 1):
                for w in (-1, 1):
                    k = [0, 0, 0]
                    k[ax], k[(ax + 1) % 3], k[(ax + 2) % 3] = s, u, w
                    vid[(tuple(k), ax)] = m.vert(pt(*k, ax), (0, 0), (1, 0, glow, t))
    for ax in range(3):
        for s in (-1, 1):
            q = []
            for u, w in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                k = [0, 0, 0]
                k[ax], k[(ax + 1) % 3], k[(ax + 2) % 3] = s, u, w
                q.append(vid[(tuple(k), ax)])
            m.face(*(q if s > 0 else q[::-1]))
    # bevel strips and corner caps
    for ax in range(3):
        b1, b2 = (ax + 1) % 3, (ax + 2) % 3
        for u in (-1, 1):
            for w in (-1, 1):
                ks = []
                for s in (-1, 1):
                    k = [0, 0, 0]
                    k[ax], k[b1], k[b2] = s, u, w
                    ks.append(tuple(k))
                q = [vid[(ks[0], b1)], vid[(ks[1], b1)], vid[(ks[1], b2)], vid[(ks[0], b2)]]
                m.face(*(q if u * w < 0 else q[::-1]))
    for x in (-1, 1):
        for y in (-1, 1):
            for z in (-1, 1):
                q = [vid[((x, y, z), a)] for a in range(3)]
                m.face(*(q if x * y * z > 0 else q[::-1]))


def stonework(m, name, reach=1.2, moss=.9, glow=None, smooth_shade=False):
    data = [d for d in m.data]
    ob = m.build(name, smooth_shade)
    finalize(ob, reach, moss, uv=.3)
    d = get_data(ob.data)
    src = np.array(data)
    d[:, 2] = src[:, 2]
    d[:, 3] = src[:, 3]
    put_data(ob.data, d)
    return ob


def arch(name, broken=False):
    rnd = random.Random(8 if broken else 4)
    m = Mesh()
    W, H = 1.75, 3.3
    for s in (-1, 1):
        z = -.3
        i = 0
        while z < H - .05:
            h = rnd.uniform(.42, .62)
            if broken and s > 0 and z > 1.7:
                break
            block(m, (s * W + rnd.gauss(0, .02), 0, z + h / 2), (.78 + (.24 if i == 0 else 0), .84 + (.24 if i == 0 else 0), h - .02), rnd.gauss(0, .035), rnd)
            z += h
            i += 1
        if not (broken and s > 0):
            block(m, (s * W, 0, z + .1), (1.02, 1.02, .22), rnd.gauss(0, .02), rnd)
    top = z + .2 if not broken else 3.6
    n = 11
    for k in range(n):
        if broken and k > 4:
            break
        a = math.pi - math.pi * (k + .5) / n if broken else math.pi * (k + .5) / n
        R = W
        c = Vector((math.cos(a) * R, 0, top + math.sin(a) * R * 1.25))
        b = Mesh()
        key = k == n // 2
        block(b, (0, 0, 0), (.78 + (.18 if key else 0), .82 + (.1 if key else 0), math.pi * R * 1.32 / n - .015), 0, rnd, glow=.0)
        t = math.atan2(math.cos(a) * 1.25, -math.sin(a))
        ca, sa = math.cos(math.pi / 2 - t), math.sin(math.pi / 2 - t)
        base = len(m.v)
        for p in b.v:
            m.v.append((c.x + p[0] * ca + p[2] * sa, p[1], c.z - p[0] * sa + p[2] * ca))
        m.n += b.n; m.uv += b.uv; m.data += b.data; m.center += b.center
        m.f += [tuple(i + base for i in f) for f in b.f]
    # Carved glyph bands that wake with the Light magic.
    for s in ((-1,) if broken else (-1, 1)):
        for j in range(5):
            block(m, (s * W, -.435, .75 + j * .42), (.05 + .16 * (j % 2), .02, .20), 0, rnd, glow=1, bevel=.004)
    return stonework(m, name)


def pillar(name, h, broken):
    rnd = random.Random(int(h * 10))
    m = Mesh()
    block(m, (0, 0, .05), (1.25, 1.25, .5), .05, rnd)
    z = .3
    k = 0
    while z < h:
        dh = rnd.uniform(.6, .95)
        r = .42 * (1 - .05 * k)
        off = (rnd.gauss(0, .02), rnd.gauss(0, .02), z)
        flutes = 11
        rows = m.lathe([(r * .93, 0), (r, .04), (r, dh - .04), (r * .93, dh)], flutes * 4, off, (rnd.gauss(0, .01), rnd.gauss(0, .01), 1), lambda t, a, q=rnd.random(): (1, 0, 0, q))
        for row in rows:
            for vi in row:
                v = Vector(m.v[vi])
                a = math.atan2(v.y - off[1], v.x - off[0])
                f = 1 - .07 * max(0, math.cos(a * flutes))
                m.v[vi] = (off[0] + (v.x - off[0]) * f, off[1] + (v.y - off[1]) * f, v.z)
        z += dh
        k += 1
    if broken:
        c = m.vert((0, 0, z + .12), (0, 0), (1, 0, 0, .5))
        ring = rows[-1]
        for i, vi in enumerate(ring):
            v = m.v[vi]
            m.v[vi] = (v[0], v[1], v[2] + .28 * noise.noise(Vector((v[0] * 3, v[1] * 3, h))))
        for a, b in zip(ring, ring[1:]):
            m.face(a, b, c)
    else:
        block(m, (0, 0, z + .13), (1.05, 1.05, .26), .02, rnd)
        block(m, (0, 0, z + .37), (1.3, 1.3, .22), .02, rnd)
    return stonework(m, name, smooth_shade=False)


def altar():
    rnd = random.Random(2)
    m = Mesh()
    for ring, (R, n, z, h, d) in enumerate(((4.6, 22, -.12, .42, 1.3), (3.2, 16, .16, .42, 1.25), (1.9, 10, .46, .46, 1.3))):
        for k in range(n):
            a = TAU * (k + ring * .4) / n
            block(m, (math.cos(a) * R, math.sin(a) * R, z), (d, TAU * R / n - .04, h), a, rnd)
    m.lathe([(0.02, .5), (1.2, .52), (1.25, .7), (.55, .78), (.42, 1.2), (.62, 1.46), (1.0, 1.62), (1.02, 1.74), (.86, 1.72), (.6, 1.56), (.02, 1.5)], 28, data=lambda t, a: (1, 0, 1 if t > .92 else 0, .4))
    for ring, R in enumerate((3.85, 2.55)):
        for k in range(28 - ring * 10):
            a = TAU * k / (28 - ring * 10)
            z = .1 if ring == 0 else .385
            block(m, (math.cos(a) * R, math.sin(a) * R, z), (.045 + .10 * (k % 3 == 0), .22, .02), a, rnd, glow=1, bevel=.004)
    return stonework(m, "altar", 1.6)


def drop_crumbs(ob):
    """Keeps the largest connected piece; remeshing can shed thin tips."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    left, best = set(bm.verts), []
    while left:
        stack, piece = [left.pop()], []
        while stack:
            v = stack.pop()
            piece.append(v)
            for e in v.link_edges:
                o = e.other_vert(v)
                if o in left:
                    left.discard(o)
                    stack.append(o)
        if len(piece) > len(best):
            best = piece
    keep = set(best)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep], context="VERTS")
    bm.to_mesh(ob.data)
    bm.free()


def guardian():
    """A kneeling forest guardian, antlers grown into branches."""
    from creatures import capsule, ellipsoid, fuse
    b = Mesh()
    ellipsoid(b, (0, .25, .95), (.95, .85, .85))
    ellipsoid(b, (0, .12, 1.9), (.72, .55, .95))
    ellipsoid(b, (0, 0, 2.65), (.98, .58, .62))
    capsule(b, (0, -.05, 3.0), (0, -.28, 3.55), .42, .30)
    ellipsoid(b, (0, -.36, 3.78), (.37, .42, .40))
    capsule(b, (0, -.55, 3.70), (0, -1.0, 3.50), .24, .15)
    for s in (-1, 1):
        ellipsoid(b, (s * .95, -.02, 2.85), (.38, .40, .36))
        capsule(b, (s * 1.0, -.05, 2.75), (s * 1.2, -.35, 1.95), .27, .21)
        capsule(b, (s * 1.2, -.35, 1.95), (s * .34, -1.05, 1.95), .21, .15)
        ellipsoid(b, (s * .20, -1.14, 1.98), (.24, .19, .10))
        capsule(b, (s * .5, .15, .85), (s * .78, -1.05, .62), .46, .33)
        capsule(b, (s * .78, -1.05, .5), (s * .85, .75, .18), .31, .24)
    body = fuse(b, "guardian", .06, 6, 1.0)
    m = Mesh()
    for s in (-1, 1):
        main = [Vector((s * .22, -.2, 4.05)), Vector((s * .55, -.05, 4.6)), Vector((s * 1.05, .05, 5.0)), Vector((s * 1.35, 0, 5.6)), Vector((s * 1.25, -.1, 6.2))]
        m.tube(main, lambda t: .13 * (1 - t * .75), 7, uwrap=1)
        for i, d in ((1, (.1, -.35, .7)), (2, (.65, -.1, .3)), (3, (.5, -.15, .55)), (3, (-.45, -.1, .5))):
            p = main[i]
            m.tube([p, p + Vector((s * d[0], d[1], d[2])) * .55, p + Vector((s * d[0] * .85, d[1], d[2] * 1.35))], [.075, .05, .012], 6, uwrap=1)
        m.tube([Vector((s * .4, -.15, 3.95)), Vector((s * .75, -.05, 4.05)), Vector((s * 1.0, 0, 3.92))], [.12, .14, .02], 7, uwrap=1)
    ant = m.build("ant")
    for o in (body, ant):
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    body.select_set(False)
    modify(body, "REMESH", mode="VOXEL", voxel_size=.06)
    for v in body.data.vertices:
        v.co += v.normal * .05 * fbm(v.co * 2.0, 3, 5)
    drop_crumbs(body)
    modify(body, "DECIMATE", ratio=.22)
    shade(body)
    body.name = body.data.name = "guardian"

    def runes(p, n):
        chest = Vector((0, -.6, 2.5))
        r = (Vector((p.x, 0, p.z)) - Vector((0, 0, 2.5))).length
        mark = (.32 < r < .42 or r < .13) and p.y < -.3
        eye = min((Vector((s * .27, -.62, 3.86)) - p).length for s in (-1, 1)) < .13
        return 1.0 if (mark and n.y < -.2) or eye else 0.0
    return finalize(body, 1.5, 1.0, runes, moss_from=.3)


def stepstone(name, seed):
    ob = ico(name, 3)
    for v in ob.data.vertices:
        p = v.co
        k = 1 + .22 * fbm((p.x * 1.4, p.y * 1.4, seed), 3) * 2
        v.co = Vector((p.x * .62 * k, p.y * .5 * k, max(-.35, min(.09, p.z * .3)) + .02 * fbm(p * 3, 2, seed)))
    ob.data.update()
    shade(ob)

    def rune(p, n):
        r = math.hypot(p.x, p.y)
        a = math.atan2(p.y, p.x)
        return 1.0 if n.z > .7 and (.2 < r < .28) and math.sin(a * 3 + seed) > -.55 else 0.0
    return finalize(ob, .6, .7, rune)


def cavern():
    """A hollow hill: carved with booleans, softened by a voxel remesh.
    Entrances face +Y / -Y in Blender (-Z / +Z in three.js) with an oculus."""
    R, H = 25, 15
    outer = ico("cavern", 5)
    for v in outer.data.vertices:
        p = v.co
        k = 1 + .16 * fbm(p * 1.7, 4, 2) * 2
        v.co = Vector((p.x * R * k, p.y * R * k, p.z * H * k))
    inner = ico("inner", 5)
    for v in inner.data.vertices:
        p = v.co
        k = 1 + .10 * fbm(p * 2.6, 4, 9) * 2
        v.co = Vector((p.x * (R - 5.2) * k, p.y * (R - 5.2) * k, p.z * (H - 3.6) * k))

    def tube(name, a, b, r):
        a, b = Vector(a), Vector(b)
        bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=r, depth=(b - a).length, location=(a + b) / 2, rotation=(b - a).to_track_quat("Z", "Y").to_euler())
        o = bpy.context.object
        o.name = name
        o.select_set(False)
        return o
    cuts = [inner, tube("t1", (3, -8, 1.2), (-2, -40, 1.6), 5.0), tube("t2", (-2, 8, 1.2), (3, 40, 1.6), 5.0), tube("oc", (3, 2, 4), (4, 3, 26), 4.2)]
    for c in cuts:
        modify(outer, "BOOLEAN", object=c, operation="DIFFERENCE", solver="MANIFOLD")
        bpy.data.objects.remove(c)
    rnd = random.Random(12)
    m = Mesh()
    for k in range(34):  # stalactites
        a, r = rnd.random() * TAU, rnd.uniform(8, 17.5)
        x, y = math.cos(a) * r, math.sin(a) * r
        z = (H - 3.6) * math.sqrt(max(0.05, 1 - (r / (R - 5.2)) ** 2)) * 1.06 + .6
        L = rnd.uniform(1.6, 5.0)
        pts = [Vector((x + math.sin(i) * .1, y, z - L * i / 5)) for i in range(6)]
        m.tube(pts, lambda t: (.32 + L * .13) * (1 - t) ** 1.3 + .05, 8, bumps=.35, seed=k)
    st = m.build("st")
    for o in (outer, st):
        o.select_set(True)
    bpy.context.view_layer.objects.active = outer
    bpy.ops.object.join()
    outer.select_set(False)
    modify(outer, "REMESH", mode="VOXEL", voxel_size=.5)
    for v in outer.data.vertices:
        v.co += v.normal * .55 * fbm(v.co * .33, 4, 3)
    modify(outer, "DECIMATE", ratio=.3)
    # Drop everything buried well below ground.
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(outer.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(v.co.z < -4 for v in f.verts)], context="FACES")
    bm.to_mesh(outer.data)
    bm.free()
    outer.data.update()
    shade(outer)
    outer.name = outer.data.name = "cavern"

    def veins(p, n):
        inside = math.hypot(p.x, p.y) / R < .88 and p.z < H * .84
        v = abs(noise.noise(p * .23 + Vector((3, 1, 4))))
        return (1 - smooth(.0, .035, v)) if inside else 0
    return finalize(outer, 7.0, 1.0, veins, uv=.09, moss_from=.3)


def seedpod():
    """The seed that begins everything: ribbed husk around a kernel."""
    m = Mesh()
    prof = [(.01, -.62), (.12, -.52), (.27, -.32), (.36, -.06), (.34, .16), (.24, .36), (.11, .54), (.04, .72), (.012, .95)]
    fine = []
    for (a, b), (c, d) in zip(prof, prof[1:]):
        fine += [(lerp(a, c, j / 3), lerp(b, d, j / 3)) for j in range(3)]
    fine.append(prof[-1])
    rows = m.lathe(fine, 48, data=lambda t, a: (lerp(.6, 1, t), 0, .5 + .5 * math.cos(a * 8 + t * 5), t))
    for i, row in enumerate(rows):
        t = i / (len(rows) - 1)
        for k, vi in enumerate(row):
            a = TAU * k / 48
            f = 1 + .10 * math.cos(a * 8 + t * 5) * math.sin(math.pi * t)
            v = m.v[vi]
            m.v[vi] = (v[0] * f + .05 * math.sin(t * 5) * t, v[1] * f, v[2])
    return m.build("seedpod")


def build():
    reset()
    obs = [rock("rock_a", 1, (1.2, 1, .85)), rock("rock_b", 5, (.9, 1.1, 1.3)), rock("rock_c", 9, (1.5, 1.1, .6)),
           crystal("crystal_a", 1, 9, .75, 2.2), crystal("crystal_b", 6, 5, .5, 1.3), crystal("crystal_c", 3, 13, 1.7, 4.4),
           island("island_a", 1, 7, 9), island("island_b", 4, 4.2, 6.5),
           arch("arch"), arch("arch_broken", True), pillar("pillar", 4.4, False), pillar("pillar_broken", 2.1, True),
           altar(), guardian(), stepstone("step_a", 1), stepstone("step_b", 4), cavern(), seedpod()]
    export("props.glb", obs)


if __name__ == "__main__":
    build()
