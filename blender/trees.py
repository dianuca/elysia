"""Six tree species plus the Heart Tree.

Wood _DATA:  r occlusion, g flex, b glow, a order of growth along the limb
Leaf _DATA:  r occlusion, g flex, b random, a height inside the canopy
Vine _DATA:  same as wood, but `a` runs 0..1 from root to tip so the Growth
             magic can make it climb.
"""
import math
import random

from common import TAU, Vector, Mesh, ambient_occlusion, export, get_data, lerp, noise, put_data, reset, smooth

ROUND, STRAND, NEEDLE, BLOSSOM = (0, 0), (1, 0), (0, 1), (1, 1)


def curve(a, b, c, n):
    a, b, c = Vector(a), Vector(b), Vector(c)
    return [a.lerp(b, i / (n - 1)).lerp(b.lerp(c, i / (n - 1)), i / (n - 1)) for i in range(n)]


def trunk(m, height, r0, r1, lean, twist, rnd, sides=10, segs=12, flare=1.9, roots=5):
    pts, radii = [], []
    ph = rnd.random() * TAU
    for i in range(segs):
        t = i / (segs - 1)
        s = math.sin(t * math.pi * twist + ph) - math.sin(ph)
        pts.append(Vector((lean[0] * t * t + s * 0.09 * height * 0.35, lean[1] * t * t + math.cos(t * twist * 2.4 + ph) * 0.028 * height * t, height * t - 0.25)))
        radii.append(lerp(r0, r1, t ** 0.8) * (1 + (flare - 1) * math.exp(-t * 9)))
    m.tube(pts, radii, sides, lambda t, a: (1, t * t * 0.35, 0, t * 0.6), vscale=0.22, uwrap=2, bumps=0.22, seed=ph, ridge=0.20)
    for k in range(roots):
        a = TAU * (k + rnd.random() * 0.6) / roots
        d = Vector((math.cos(a), math.sin(a), 0))
        L = r0 * rnd.uniform(3.2, 5.0)
        root = curve(d * r0 * 0.5 + Vector((0, 0, r0 * 1.5)), d * L * 0.5 + Vector((0, 0, r0 * 0.55)), d * L + Vector((-d.y, d.x, 0)) * L * rnd.uniform(-.4, .4) + Vector((0, 0, -0.35)), 6)
        m.tube(root, lambda t: r0 * 0.55 * (1 - t * 0.8), 9, lambda t, a: (1, 0, 0, 0), vscale=0.22, uwrap=1, bumps=0.2, seed=k)
    return pts, radii


def puff(m, c, rad, count, cellxy, size, canopy_c, zr, rnd, flat=0.78, flex=0.7):
    """A cloud of leaf cards on an ellipsoid shell with rounded normals."""
    c = Vector(c)
    for i in range(count):
        z = 1 - (i + 0.5) / count * 1.72
        a = i * 2.39996 + rnd.random() * 0.5
        r = math.sqrt(max(0, 1 - z * z))
        d = Vector((r * math.cos(a), r * math.sin(a), z))
        shell = rnd.uniform(0.62, 1.0)
        p = c + Vector((d.x * rad, d.y * rad, d.z * rad * flat)) * shell
        out = (d * 0.7 + (p - canopy_c).normalized() * 0.5 + Vector((0, 0, 0.25))).normalized()
        face = (d + Vector((rnd.gauss(0, .35), rnd.gauss(0, .35), rnd.gauss(0.1, .3)))).normalized()
        up = Vector((rnd.gauss(0, .5), rnd.gauss(0, .5), 1))
        s = size * rnd.uniform(0.78, 1.25)
        ht = smooth(zr[0], zr[1], p.z)
        ao = lerp(0.42, 1.0, 0.45 * shell ** 3 + 0.3 * (z * 0.5 + 0.5) + 0.35 * ht)
        m.card(p, face, up, s, s, cellxy, data=(min(1, ao), flex * (0.6 + 0.4 * shell), rnd.random(), ht), n=out)


def vine(pts, radii, turns, leaves, rnd, top=0.85, off=1.05, leaf=0.3):
    """Ivy that spirals up a limb. Leaves are cards from the bits atlas."""
    stem, foliage = Mesh(), Mesh()
    path = []
    n = 46
    ph = rnd.random() * TAU
    for i in range(n):
        t = i / (n - 1) * top
        k = t * (len(pts) - 1)
        j = min(int(k), len(pts) - 2)
        c = pts[j].lerp(pts[j + 1], k - j)
        r = lerp(radii[j], radii[j + 1], k - j) * off
        a = ph + turns * TAU * t + math.sin(t * 17) * 0.3
        path.append((c + Vector((math.cos(a) * r, math.sin(a) * r, 0)), a))
    stem.tube([p for p, _ in path], lambda t: 0.045 * (1 - t * 0.75), 5, lambda t, a: (0.85, 0.05, 0, t), vscale=0.6, uwrap=1)
    for i in range(leaves):
        t = (i + rnd.random()) / leaves
        p, a = path[int(t * (n - 1))]
        a += rnd.gauss(0, 0.6)
        d = Vector((math.cos(a), math.sin(a), rnd.uniform(-.1, .5))).normalized()
        s = leaf * rnd.uniform(.7, 1.3) * (1.1 - 0.5 * t)
        foliage.card(p + d * 0.05, d, Vector((rnd.gauss(0, .6), rnd.gauss(0, .6), -1)), s, s, (1, 0), data=(rnd.uniform(.7, 1), 0.25, rnd.random(), t), n=d)
    return stem, foliage


def elder(rnd):
    w, f = Mesh(), Mesh()
    H = 5.4
    pts, radii = trunk(w, H, 0.62, 0.34, (0.5, 0.2), 1.3, rnd, 22, 20)
    cc = Vector((pts[-1].x, pts[-1].y, H + 1.7))
    tips = []
    for k in range(6):
        a = TAU * k / 6 + rnd.gauss(0, .25)
        base = pts[-3 if k % 2 else -1]
        R = rnd.uniform(2.2, 3.3)
        tip = base + Vector((math.cos(a) * R, math.sin(a) * R, rnd.uniform(0.9, 2.2)))
        w.tube(curve(base, base + (tip - base) * 0.5 + Vector((0, 0, -0.25)), tip, 7), lambda t: 0.27 * (1 - t * 0.78), 10, lambda t, a: (1, 0.35 + t * 0.4, 0, 0.6 + t * 0.4), vscale=.3, uwrap=1, bumps=.15, seed=k)
        tips.append(tip)
    zr = (H - 0.4, H + 4.2)
    for t in tips:
        puff(f, t + Vector((0, 0, .3)), rnd.uniform(1.65, 2.15), 66, ROUND, 1.6, cc, zr, rnd)
    puff(f, cc + Vector((0, 0, .9)), 2.5, 100, ROUND, 1.7, cc, zr, rnd)
    return w, f, vine(pts, radii, 2.6, 60, rnd)


def whisper(rnd):
    w, f = Mesh(), Mesh()
    H = 9.4
    pts, radii = trunk(w, H, 0.3, 0.09, (0.6, -0.3), 1.7, rnd, 14, 18, 1.6, 4)
    cc = Vector((pts[-3].x, pts[-3].y, H * 0.8))
    zr = (4.2, 11)
    for k in range(9):
        t = 0.42 + 0.56 * k / 8
        i = t * (len(pts) - 1)
        b = pts[int(i)]
        a = k * 2.4 + rnd.random() * .4
        R = lerp(2.0, 0.7, (t - .42) / .56)
        tip = b + Vector((math.cos(a) * R, math.sin(a) * R, 0.9))
        w.tube(curve(b, b + (tip - b) * .5 + Vector((0, 0, .25)), tip, 5), lambda t: 0.075 * (1 - t * .75), 5, lambda t, a: (1, 0.5 + t * .4, 0, .6 + t * .4), vscale=.4, uwrap=1)
        puff(f, tip, lerp(1.35, .85, k / 8), 32, ROUND, 1.2, cc, zr, rnd, 1.0, 1.0)
    return w, f, vine(pts, radii, 4, 46, rnd, .55, 1.1, .24)


def willow(rnd):
    w, f = Mesh(), Mesh()
    H = 4.6
    pts, radii = trunk(w, H, 0.72, 0.42, (-0.7, 0.3), 1.1, rnd, 22, 18, 2.0, 6)
    cc = Vector((pts[-1].x, pts[-1].y, H + 1.4))
    zr = (2.0, H + 3.6)
    for k in range(9):
        a = TAU * k / 9 + rnd.gauss(0, .15)
        R = rnd.uniform(2.6, 3.7)
        b = pts[-1]
        tip = b + Vector((math.cos(a) * R, math.sin(a) * R, rnd.uniform(.5, 1.2)))
        limb = curve(b, b + (tip - b) * .5 + Vector((0, 0, 1.7)), tip, 9)
        w.tube(limb, lambda t: .25 * (1 - t * .82), 6, lambda t, a: (1, .35 + t * .5, 0, .6 + t * .4), vscale=.3, uwrap=1, bumps=.15, seed=k)
        for j in range(15):
            t = rnd.uniform(.35, 1.0)
            p = limb[int(t * 8)] + Vector((rnd.gauss(0, .55), rnd.gauss(0, .55), rnd.uniform(0, .4)))
            out = Vector((p.x - cc.x, p.y - cc.y, .6)).normalized()
            face = Vector((math.cos(a + rnd.gauss(0, .9)), math.sin(a + rnd.gauss(0, .9)), .12))
            L = rnd.uniform(2.6, 4.3) * (0.7 + .3 * t)
            v = rnd.random()
            f.card(p, face, (0, 0, 1), L * .62, L, STRAND, data=lambda q, v=v: (lerp(1, .66, q) * lerp(.8, 1, v), .35 + 1.1 * q, v, 1 - q * .8), n=out, pivot_top=True, bend=.5, segs=3)
    puff(f, cc + Vector((0, 0, .7)), 2.3, 54, ROUND, 1.6, cc, zr, rnd, .6)
    return w, f, vine(pts, radii, 2, 44, rnd)


def spire(rnd):
    w, f = Mesh(), Mesh()
    H = 12.5
    trunk(w, H, .42, .04, (.2, .25), .8, rnd, 14, 16, 1.7, 5)
    tiers = 11
    for k in range(tiers):
        t = k / (tiers - 1)
        z = lerp(1.7, H - .5, t ** .9)
        R = lerp(3.3, .55, t ** .85)
        n = int(lerp(12, 5, t))
        for j in range(n):
            a = TAU * j / n + k * .7 + rnd.gauss(0, .12)
            d = Vector((math.cos(a), math.sin(a), 0))
            r = R * rnd.uniform(.85, 1.12)
            path = curve(Vector((0, 0, z)) + d * .05, d * r * .55 + Vector((0, 0, z + .1)), d * r + Vector((0, 0, z - r * .30)), 5)
            v = rnd.random()
            nn = (d * .6 + Vector((0, 0, .85))).normalized()
            f.ribbon(path, lambda q: r * .40 * (0.55 + .45 * math.sin(math.pi * min(1, q + .2))), (-d.y, d.x, 0), NEEDLE, data=lambda q, s, v=v, t=t: (lerp(.42, 1, q) * lerp(.85, 1, t), .25 + .5 * q, v, t), cup=-.35, n=nn)
    # Needle art hangs from the top of its cell, so flip V along the ribbon.
    f.uv = [(u, 0.5 - v) for u, v in f.uv]
    return w, f, None


def blossom(rnd):
    w, f = Mesh(), Mesh()
    H = 3.0
    pts, radii = trunk(w, H, .36, .22, (.5, .5), 1.5, rnd, 18, 16, 1.8, 5)
    cc = Vector((pts[-1].x, pts[-1].y, H + .7))
    zr = (H, H + 2.6)
    for k in range(8):
        a = TAU * k / 8 + rnd.gauss(0, .2)
        R = rnd.uniform(1.6, 2.9)
        b = pts[-1 - (k % 2)]
        tip = b + Vector((math.cos(a) * R, math.sin(a) * R, rnd.uniform(.7, 1.7)))
        w.tube(curve(b, b + (tip - b) * .55 + Vector((0, 0, -.1)), tip, 7), lambda t: .15 * (1 - t * .8), 5, lambda t, a: (1, .3 + t * .5, 0, .6 + t * .4), vscale=.4, uwrap=1, bumps=.2, seed=k)
        puff(f, tip + Vector((0, 0, .15)), rnd.uniform(1.05, 1.5), 46, BLOSSOM, 1.3, cc, zr, rnd, .55, .8)
    puff(f, cc + Vector((0, 0, 1.0)), 1.7, 56, BLOSSOM, 1.35, cc, zr, rnd, .55, .8)
    return w, f, None


def mooncap(rnd):
    """A tree-sized mushroom whose gills and freckles glow."""
    w = Mesh()
    H = 5.6
    pts = [Vector((math.sin(t * 2.2) * .5, math.sin(t * 3.1) * .22, t * H - .3)) for t in [i / 11 for i in range(12)]]
    w.tube(pts, lambda t: .34 + .34 * math.exp(-t * 6) + .1 * smooth(.8, 1, t), 12, lambda t, a: (lerp(.7, 1, t), t * .25, .16 * t ** 3, .2), vscale=.2, uwrap=2, bumps=.15)
    top = pts[-1]

    def cap(center, R, tilt, seed):
        prof = [(.12, -.12), (.45, -.02), (.8, .02), (.985, -.10), (1.03, -.02), (.97, .16), (.8, .36), (.55, .52), (.28, .60), (.02, .63)]
        fine = []
        for (r0, h0), (r1, h1) in zip(prof, prof[1:]):
            for j in range(2):
                fine.append((lerp(r0, r1, j / 2) * R, lerp(h0, h1, j / 2) * R))
        fine.append((prof[-1][0] * R, prof[-1][1] * R))

        def dat(t, a):
            if t < .33:
                gill = .55 + .45 * math.cos(a * 16)
                return (.75 + .25 * gill, .3, .5 + .5 * gill, .5)
            spot = noise.noise(Vector((math.cos(a) * 6 * (1.15 - t), math.sin(a) * 6 * (1.15 - t), seed * 3.1)))
            return (lerp(.72, 1, t), .3, .8 * smooth(.10, .2, spot), .9)
        w.lathe(fine, 32, center, tilt, dat, .10, seed)
    cap(top, 2.5, (.12, .05, 1), 1)
    for k, (h, R, a) in enumerate(((.42, .72, 1.1), (.62, .95, 3.9), (.27, .5, 5.2))):
        b = pts[int(h * 11)]
        d = Vector((math.cos(a), math.sin(a), 0))
        tip = b + d * (R + .35) + Vector((0, 0, .45))
        w.tube(curve(b, b + d * (R * .7), tip, 5), lambda t: .12, 7, lambda t, a: (.9, .2, .05, .2), uwrap=1)
        cap(tip, R, d * .25 + Vector((0, 0, 1)), k + 3)
    return w, None, vine(pts, [.6] + [.4] * 11, 3, 40, rnd, .8)


def heart(rnd):
    """The Heart Tree: braided trunks, cathedral crown, light in the bark."""
    w, f = Mesh(), Mesh()
    H = 13.5
    strands = 7
    for s in range(strands):
        ph = TAU * s / strands
        pts = []
        for i in range(26):
            t = i / 25
            a = ph + t * 3.4
            r = 1.75 * math.exp(-t * 5.5) + .82 + .55 * smooth(.72, 1, t) + .16 * math.sin(t * 9 + s)
            pts.append(Vector((math.cos(a) * r + math.sin(t * 2.6) * .8, math.sin(a) * r, t * H - .4)))
        glow = .9 if s % 3 == 0 else .0
        w.tube(pts, lambda t: .74 * (1 - t * .5) + .3 * math.exp(-t * 14), 18, lambda t, a, g=glow: (1, t * t * .15, g * (.35 + .65 * max(0, math.cos(a))), t * .5), vscale=.13, uwrap=2, bumps=.28, seed=s * 3.7, ridge=.16)
        d = Vector((math.cos(ph), math.sin(ph), 0))
        for b in range(2):
            q = Vector((-d.y, d.x, 0)) * rnd.uniform(-2.2, 2.2)
            L = rnd.uniform(5.5, 9.5)
            w.tube(curve(d * 1.6 + Vector((0, 0, 1.7)), d * L * .5 + q * .4 + Vector((0, 0, .9)), d * L + q + Vector((0, 0, -.6)), 12), lambda t: .62 * (1 - t * .85), 8, lambda t, a, g=glow: (1, 0, g * .7 * (1 - t), 0), vscale=.16, uwrap=1, bumps=.3, seed=s + b)
    cc = Vector((.5, 0, H + 3.4))
    zr = (H - 3, H + 9)
    for k in range(13):
        a = TAU * k / 13 * 2 + rnd.gauss(0, .1)
        R = rnd.uniform(4.6, 8.4)
        b = Vector((math.cos(a) * .9 + .4, math.sin(a) * .9, H - 1.8 + rnd.random() * 1.6))
        tip = b + Vector((math.cos(a) * R, math.sin(a) * R, rnd.uniform(1.6, 5.2)))
        limb = curve(b, b + (tip - b) * .5 + Vector((0, 0, -.6)), tip, 12)
        w.tube(limb, lambda t: .52 * (1 - t * .8), 8, lambda t, a: (1, .15 + t * .3, 0, .5 + t * .5), vscale=.16, uwrap=1, bumps=.25, seed=k)
        puff(f, tip + Vector((0, 0, .7)), rnd.uniform(2.5, 3.3), 130, ROUND, 1.85, cc, zr, rnd, .72, .5)
        for j in range(3):
            p = limb[7 + j * 2]
            f.card(p + Vector((rnd.gauss(0, .5), rnd.gauss(0, .5), -.1)), (math.cos(a + 1 + j), math.sin(a + 1 + j), 0), (0, 0, 1), 1.9, 3.6, STRAND, data=lambda q: (lerp(.9, .6, q), .3 + q, .5, .3), n=(math.cos(a), math.sin(a), .4), pivot_top=True, segs=3)
    for k in range(5):
        a = TAU * k / 5 + .4
        puff(f, cc + Vector((math.cos(a) * 3.3, math.sin(a) * 3.3, 2.0 + rnd.random())), 3.2, 130, ROUND, 1.9, cc, zr, rnd, .75, .5)
    puff(f, cc + Vector((0, 0, 4.2)), 3.3, 140, ROUND, 1.9, cc, zr, rnd, .75, .5)
    pts = [Vector((math.sin(t * 2.6) * .8, 0, t * H - .2)) for t in [i / 11 for i in range(12)]]
    return w, f, vine(pts, [3.0, 2.3, 1.95, 1.8, 1.75, 1.75, 1.7, 1.7, 1.7, 1.8, 1.9, 2], 2.2, 150, rnd, .9, 1.02, .5)


SPECIES = dict(elder=(elder, 5), whisper=(whisper, 8), willow=(willow, 3), spire=(spire, 4), blossom=(blossom, 9), mooncap=(mooncap, 2), heart=(heart, 6))


def build():
    reset()
    obs = []
    for name, (make, seed) in SPECIES.items():
        w, f, v = make(random.Random(seed))
        ob = w.build(f"{name}_wood")
        ao = ambient_occlusion(ob, 28, 2.6 if name != "heart" else 4.5)
        d = get_data(ob.data)
        d[:, 0] *= ao
        put_data(ob.data, d)
        obs.append(ob)
        if f:
            obs.append(f.build(f"{name}_leaf"))
        if v:
            obs += [v[0].build(f"{name}_vine"), v[1].build(f"{name}_ivy")]
    export("trees.glb", obs)


if __name__ == "__main__":
    build()
