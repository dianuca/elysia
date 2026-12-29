"""Undergrowth. Solid plants share one material:

  _DATA  r occlusion / petal gradient, g flex, b part, a glow
         part: 0 stem and leaf, 0.5 second petal colour, 1 petal

`fern`, `bush` and `ivy` style plants use atlas cards instead.
"""
import math
import random

from common import TAU, Mesh, Vector, export, get_data, lerp, put_data, reset, smooth


def stem(m, pts, r=.012, sides=5, flex=1.0):
    m.tube(pts, lambda t: r * (1.2 - t * .5), sides, lambda t, a: (lerp(.45, .95, t), flex * t, 0, 0), vscale=1, uwrap=1, cap=False)


def leaf(m, base, a, L, w, lift=.5, droop=.35, glow=0):
    d = Vector((math.cos(a), math.sin(a), 0))
    b = Vector(base)
    pts = [b + d * L * t + Vector((0, 0, L * (lift * t - (lift + droop) * t * t))) for t in [i / 5 for i in range(6)]]
    m.ribbon(pts, lambda t: w * math.sin(math.pi * min(1, t * .92 + .08)) ** .7, (-d.y, d.x, 0), data=lambda t, s: (lerp(.5, 1, t) * (1 - .14 * (s == 0)), .15 + .6 * t, 0, glow * t), cup=.35)


def petal(m, base, out, up, L, w, open_, curl, part=1.0, glow=.3, flex=1.0, tip=.75, segs=5):
    """out/up: unit vectors; open_ 0 closed .. 1 flat."""
    out, up, b = Vector(out).normalized(), Vector(up).normalized(), Vector(base)
    pts, p, ang = [], b.copy(), math.pi / 2 * (1 - open_)
    for i in range(segs + 1):
        pts.append(p.copy())
        p += (out * math.cos(ang) + up * math.sin(ang)) * (L / segs)
        ang += curl / segs
    side = out.cross(up)
    m.ribbon(pts, lambda t: w * math.sin(math.pi * min(1, t * tip + (1 - tip) * .55)) ** .8 * (1 if t < .999 else .12), side,
             data=lambda t, s: (lerp(.45, 1, t) * (1 - .12 * (s == 0)), flex, part, glow * lerp(1, .35, t)), cup=.25)


def moonbell(rnd):
    m = Mesh()
    H = .95
    arc = [Vector((.32 * t ** 2.2, 0, H * math.sin(t * 1.9) / math.sin(1.57) * (1 - .1 * t))) for t in [i / 11 for i in range(12)]]
    stem(m, arc, .014)
    for k in range(6):
        i = 5 + k
        b = arc[i]
        s = lerp(1.15, .7, k / 5)
        q = b + Vector((.02, .055 * (1 if k % 2 else -1), -.05 * s))
        stem(m, [b, (b + q) / 2 + Vector((0, 0, .012)), q], .006, 3)
        prof = [(.004, 0), (.03, -.006), (.045, -.03), (.047, -.06), (.056, -.085), (.078, -.105)]
        rows = m.lathe([(r * s, z * s) for r, z in prof], 10, q, None, lambda t, a: (lerp(.6, 1, t) * (1 + .1 * math.cos(a * 5)), 1.1, 1, .35 + .65 * t), uvs=1)
        for row in rows[-1:]:
            for j, vi in enumerate(row):
                v = Vector(m.v[vi])
                m.v[vi] = tuple(v + (v - q) * (.16 if j % 2 else -.05))
        petal(m, q + Vector((0, 0, -.05 * s)), (1, 0, -.2), (0, 0, -1), .05 * s, .006, .1, 0, .5, 1, segs=2)
    for k in range(4):
        leaf(m, (0, 0, 0), k * 1.7 + .4, .42, .045, .9, .25)
    return m


def sunwhorl(rnd):
    m = Mesh()
    H = .7
    pts = [Vector((math.sin(t * 2) * .03, 0, H * t)) for t in [i / 6 for i in range(7)]]
    stem(m, pts, .016)
    c = pts[-1]
    for ring, (n, L, w, op) in enumerate(((9, .24, .055, .92), (8, .19, .05, .66), (7, .13, .04, .36))):
        for k in range(n):
            a = TAU * k / n + ring * .35
            petal(m, c + Vector((0, 0, ring * .012)), (math.cos(a), math.sin(a), 0), (0, 0, 1), L, w, op, .35, 1 if ring < 2 else .5, .1 + ring * .25)
    m.lathe([(.035, 0), (.045, .03), (.03, .06), (.004, .07)], 8, c, None, lambda t, a: (1, 1, .5, 1))
    for k in range(5):
        leaf(m, (0, 0, .02 + .08 * k), k * 2.4, .34 - .03 * k, .06, .7, .35)
    return m


def frostlily(rnd):
    m = Mesh()
    c = Vector((0, 0, .34))
    stem(m, [Vector((0, 0, 0)), Vector((.015, 0, .18)), c], .016)
    for ring in range(2):
        for k in range(6):
            a = TAU * (k + ring * .5) / 6
            petal(m, c, (math.cos(a), math.sin(a), 0), (0, 0, 1), .27 - ring * .05, .045, .42 - .2 * ring, -.95 + ring * .4, 1 if ring == 0 else .5, .55, segs=6, tip=.85)
    for k in range(5):
        a = k * TAU / 5
        petal(m, c, (math.cos(a), math.sin(a), 0), (0, 0, 1), .16, .005, .12, -.2, .5, 1, segs=3)
    for k in range(6):
        leaf(m, (0, 0, 0), k * 1.05, .33, .028, 1.1, .1)
    return m


def glasscap(rnd):
    m = Mesh()
    for k in range(6):
        a, r = k * 2.4, .05 + .055 * k ** .8
        b = Vector((math.cos(a) * r, math.sin(a) * r, -.02))
        H = rnd.uniform(.16, .46) * (1.1 - k * .08)
        lean = Vector((math.cos(a), math.sin(a), 0)) * .09
        pts = [b + lean * t * t + Vector((0, 0, H * t)) for t in [i / 4 for i in range(5)]]
        m.tube(pts, lambda t: .015 + .01 * (1 - t), 6, lambda t, a: (lerp(.55, 1, t), .35 * t, .5, .15 + .4 * t), vscale=1, uwrap=1, cap=False)
        R = rnd.uniform(.075, .13) * (1.2 - k * .07)
        prof = [(.1, .02), (.6, .0), (1, -.18), (1.04, -.08), (.9, .3), (.6, .62), (.25, .8), (.02, .84)]
        m.lathe([(r * R, z * R) for r, z in prof], 14, pts[-1], lean * 3 + Vector((0, 0, 1)), lambda t, a: ((.75, .4, .5, 1) if t < .22 else (lerp(.6, 1, t), .4, 1, .35 * (1 - t) + .55 * (abs(t - .43) < .08))))
    return m


def starmoss(rnd):
    """Cheap little star flowers for carpets."""
    m = Mesh()
    for k in range(5):
        a, r = k * 2.4, .04 + .07 * k ** .7
        b = Vector((math.cos(a) * r, math.sin(a) * r, 0))
        H = rnd.uniform(.12, .27)
        c = b + Vector((rnd.gauss(0, .02), rnd.gauss(0, .02), H))
        m.ribbon([b, (b + c) / 2, c], lambda t: .006, (1, .3, 0), data=lambda t, s: (.5 + .4 * t, t, 0, 0))
        R = rnd.uniform(.042, .065)
        mid = m.vert(c + Vector((0, 0, .006)), (0, 0), (.8, 1, .5, .9))
        for p in range(5):
            a0 = TAU * p / 5 + k
            q = [m.vert(c + Vector((math.cos(a0 + d) * R * s, math.sin(a0 + d) * R * s, z)), (0, 0), (g, 1, 1, .3)) for d, s, z, g in ((-.42, .62, .006, .85), (0, 1.05, .016, 1), (.42, .62, .006, .92))]
            m.face(mid, q[0], q[1], q[2])
    return m


def reed(rnd):
    m = Mesh()
    for k in range(9):
        a = rnd.random() * TAU
        r = rnd.random() * .22
        H = rnd.uniform(.9, 1.75)
        b = Vector((math.cos(a) * r, math.sin(a) * r, -.25))
        d = Vector((math.cos(a), math.sin(a), 0)) * rnd.uniform(.1, .42)
        pts = [b + d * t * t + Vector((0, 0, H * t)) for t in [i / 5 for i in range(6)]]
        m.ribbon(pts, lambda t: .022 * (1 - t) ** .5 + .002, (-d.y, d.x, 0), data=lambda t, s: (lerp(.4, 1, t), t * 1.1, 0, 0), cup=.3)
        if k % 3 == 0:
            top = pts[-1]
            m.tube([top + Vector((0, 0, z)) for z in (-.02, .02, .13, .19)], [.006, .024, .024, .008], 6, lambda t, a: (.8, 1.1, 1, .5), uwrap=1)
    return m


def lilypad(rnd):
    m = Mesh()
    for k, (x, y, R) in enumerate(((0, 0, .42), (.62, .3, .3), (-.3, .6, .26))):
        c = m.vert((x, y, .01), (.5, .5), (.7, 0, 0, 0))
        rim = []
        for j in range(17):
            a = .25 + (TAU - .5) * j / 16 + k * 2
            rim.append(m.vert((x + math.cos(a) * R, y + math.sin(a) * R, .02 + .012 * math.sin(j * 1.8)), (.5, .5), (1, 0, 0, .12)))
        for a, b in zip(rim, rim[1:]):
            m.face(c, a, b)
    for ring in range(3):
        for k in range(7):
            a = TAU * (k + ring * .5) / 7
            petal(m, (0.05, 0, .03), (math.cos(a), math.sin(a), 0), (0, 0, 1), .22 - ring * .035, .042, .62 - ring * .22, .5, 1 if ring else .5, .4 + ring * .3, flex=0)
    return m


def starflower(rnd):
    """Tree-tall blooms for the Celestial Garden."""
    m = Mesh()
    H = 3.6
    pts = [Vector((.45 * math.sin(t * 2.6), .15 * math.sin(t * 4), H * t - .1)) for t in [i / 11 for i in range(12)]]
    m.tube(pts, lambda t: .095 * (1 - t * .5), 8, lambda t, a: (lerp(.4, .95, t), .4 * t, 0, .12 * t), vscale=.4, uwrap=1, cap=False)
    c = pts[-1]
    ax = Vector((.35, -.2, 1)).normalized()
    ex = ax.orthogonal().normalized()
    ey = ax.cross(ex)
    for ring, (n, L, w, op, cu, part) in enumerate(((8, 1.15, .22, .88, .4, 1), (8, .85, .18, .6, -.2, 1), (6, .5, .12, .3, -.3, .5))):
        for k in range(n):
            a = TAU * (k + ring * .5) / n
            petal(m, c, ex * math.cos(a) + ey * math.sin(a), ax, L, w, op, cu, part, .3 + .3 * ring, .45, segs=8, tip=.86)
    for k in range(10):
        a = TAU * k / 10
        d = ex * math.cos(a) + ey * math.sin(a)
        tip = c + d * .28 + ax * .62
        m.tube([c, c + d * .1 + ax * .35, tip], [.008, .008, .008], 4, lambda t, a: (1, .45, .5, .9), uwrap=1, cap=False)
        m.lathe([(.002, -.035), (.035, 0), (.002, .035)], 6, tip, ax, lambda t, a: (1, .45, .5, 1))
    for k in range(5):
        leaf(m, pts[k], k * 2.3, 1.3 - .12 * k, .17, .8, .3)
    return m


def bramble(rnd):
    """Dead thorns that knot a wounded place."""
    m = Mesh()
    for k in range(7):
        a = TAU * k / 7 + rnd.gauss(0, .3)
        d, q = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        R, H = rnd.uniform(.6, 1.3), rnd.uniform(.5, 1.25)
        ph = rnd.random() * 6
        pts = []
        for i in range(15):
            t = i / 14
            th = t * math.pi * rnd.uniform(1.15, 1.2)
            pts.append(d * (R * (t * 1.5 - .5)) + q * (.25 * math.sin(t * 6 + ph)) + Vector((0, 0, H * math.sin(th) - .08)))
        m.tube(pts, lambda t: .055 * (1 - t * .8), 6, lambda t, a: (lerp(.5, 1, math.sin(t * 3.1)), .1, 0, t), vscale=.8, uwrap=1, bumps=.3, seed=k)
        for i in range(1, 14):
            t = i / 14
            o = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(.4, 1))).normalized()
            m.tube([pts[i], pts[i] + o * .06, pts[i] + o * .14], [.022, .011, .001], 4, lambda t, a: (1, .1, .6 * t, .5), uwrap=1, cap=False)
    return m


def fern(rnd):
    m = Mesh()
    for k in range(9):
        a = TAU * k / 9 + rnd.gauss(0, .2)
        d = Vector((math.cos(a), math.sin(a), 0))
        L = rnd.uniform(.65, 1.0)
        pts = [d * L * t + Vector((0, 0, L * (1.65 * t - 1.5 * t * t))) for t in [i / 6 for i in range(7)]]
        v = rnd.random()
        m.ribbon(pts, lambda t: L * .21, (-d.y, d.x, 0), (0, 0), data=lambda t, s, v=v: (lerp(.4, 1, t), t, v, t), cup=.3, n=(d * .5 + Vector((0, 0, 1))).normalized())
    return m


def bush(rnd):
    m = Mesh()
    for i in range(46):
        z = 1 - (i + .5) / 46 * 1.15
        a = i * 2.39996
        r = math.sqrt(1 - z * z)
        d = Vector((r * math.cos(a), r * math.sin(a), z))
        s = rnd.uniform(.6, 1)
        p = Vector((d.x * .85 * s, d.y * .85 * s, .12 + d.z * .75 * s))
        sz = rnd.uniform(.6, .95)
        m.card(p, d + Vector((rnd.gauss(0, .3), rnd.gauss(0, .3), .1)), (rnd.gauss(0, .5), rnd.gauss(0, .5), 1), sz, sz, (0, 0), data=(lerp(.4, 1, .5 * s + .5 * max(0, z)), .5, rnd.random(), max(0, z)), n=(d + Vector((0, 0, .35))).normalized())
    return m


PLANTS = dict(moonbell=moonbell, sunwhorl=sunwhorl, frostlily=frostlily, glasscap=glasscap, starmoss=starmoss, reed=reed, lilypad=lilypad, starflower=starflower, bramble=bramble, fern=fern, bush=bush)


def build():
    reset()
    export("plants.glb", [f(random.Random(i + 3)).build(n) for i, (n, f) in enumerate(PLANTS.items())])


if __name__ == "__main__":
    build()
