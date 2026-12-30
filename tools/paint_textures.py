"""Paints ELYSIA's tiling "hand-painted" textures, one brush stroke at a time.

Every texture is a pack of greyscale layers that shaders tint per season, so
one painting serves spring, summer, autumn and winter.

  paint.webp    R broad gouache strokes   G short dabs        B slow hue drift
  matter.webp   R bark (runs along V)     G rock              B veins / cracks
  foliage.webp  2x2 atlas, RGB value, A cutout:
               round leaves | hanging strands
               needles      | blossom
  detail.webp   height fields for relief: R soil, G bark plates, B stone
  bits.webp     2x2 atlas: fern frond | ivy leaf | fallen leaf | broad petal
"""
import math
import pathlib

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, map_coordinates

OUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "textures"
rng = np.random.default_rng(7)


def tile_noise(n, sigma, seed):
    r = np.random.default_rng(seed)
    a = gaussian_filter(r.standard_normal((n, n)), sigma, mode="wrap")
    a -= a.min()
    return a / a.max()


def brush(length, width):
    """A loaded brush mark: soft at the edges, streaked by bristles."""
    h, w = int(width * 2) | 1, int(length * 2) | 1
    y, x = np.mgrid[-1:1:h * 1j, -1:1:w * 1j]
    body = np.clip(1.15 - (np.abs(x) ** 3 + np.abs(y) ** 2.4), 0, 1)
    bristle = gaussian_filter(rng.standard_normal((h, 1)), (0.8, 0))
    bristle = 0.75 + 0.35 * bristle / (np.abs(bristle).max() + 1e-6)
    dry = np.clip(1.25 - (x + 1) * 0.35 * rng.random(), 0.3, 1)
    return np.clip(body * bristle * dry, 0, 1)


def paint(n, target, angle, strokes, length, width, jitter, opacity=0.85):
    """Repaints `target` with strokes that follow the `angle` field; wraps."""
    canvas = target.mean() * np.ones((n, n))
    kit = [brush(length * s, width * s) for s in (0.7, 1.0, 1.3) for _ in range(3)]
    for _ in range(strokes):
        cx, cy = rng.integers(0, n, 2)
        b = kit[rng.integers(len(kit))]
        a = angle[cy, cx] + rng.normal(0, 0.18)
        r = int(math.hypot(*b.shape) / 2) + 1
        yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
        u = xx * math.cos(a) + yy * math.sin(a) + b.shape[1] / 2
        v = -xx * math.sin(a) + yy * math.cos(a) + b.shape[0] / 2
        m = map_coordinates(b, [v, u], order=1, cval=0) * opacity
        val = target[cy, cx] + rng.normal(0, jitter)
        iy = (yy + cy) % n
        ix = (xx + cx) % n
        canvas[iy, ix] = canvas[iy, ix] * (1 - m) + val * m
    return np.clip(canvas, 0, 1)


def u8(a):
    return (np.clip(a, 0, 1) * 255).astype(np.uint8)


def stretch(a):
    lo, hi = np.percentile(a, [1, 99])
    return np.clip((a - lo) / (hi - lo), 0, 1)


def paint_pack(n=1024):
    flow = tile_noise(n, 90, 1) * math.pi * 2
    broad = paint(n, tile_noise(n, 34, 2), flow, 5200, 46, 13, 0.10)
    broad = paint(n, broad, flow + 0.5, 5200, 24, 7, 0.06, 0.6)
    dabs = paint(n, tile_noise(n, 12, 3), flow * 1.7, 15000, 11, 6, 0.16)
    hue = tile_noise(n, 70, 4) * 0.6 + tile_noise(n, 18, 5) * 0.4
    Image.fromarray(np.dstack([u8(stretch(broad)), u8(stretch(dabs)), u8(stretch(hue))])).save(OUT / "paint.webp", quality=90, method=6, exact=True)


def matter_pack(n=512):
    # Bark: strokes run with the grain, broken by deep fissures.
    warp = tile_noise(n, 40, 11) * 46
    y, x = np.mgrid[0:n, 0:n]
    grain = np.sin((x + warp) / n * math.tau * 9) * 0.5 + 0.5
    grain = grain ** 0.6 * 0.7 + tile_noise(n, 9, 12) * 0.3
    bark = paint(n, grain, np.full((n, n), math.pi / 2) + (tile_noise(n, 40, 13) - 0.5) * 0.7, 4200, 30, 5, 0.09)
    # Rock: broad planes laid at a few angles, like palette-knife work.
    seeds = rng.random((46, 2)) * n
    d = np.full((n, n), 1e9)
    d2 = d.copy()
    idx = np.zeros((n, n), int)
    for i, (sx, sy) in enumerate(seeds):
        dx = np.abs(x - sx); dx = np.minimum(dx, n - dx)
        dy = np.abs(y - sy); dy = np.minimum(dy, n - dy)
        q = np.hypot(dx, dy * 1.4)
        near = q < d
        d2 = np.where(near, d, np.minimum(d2, q))
        idx = np.where(near, i, idx)
        d = np.where(near, q, d)
    plane = rng.random(46)[idx] * 0.6 + tile_noise(n, 22, 14) * 0.4
    rock = paint(n, plane, (rng.random(46) * math.pi)[idx], 4600, 26, 9, 0.07)
    edge = np.exp(-((d2 - d) / 5.0) ** 2)
    veins = gaussian_filter(np.clip(edge * (tile_noise(n, 16, 15) * 1.6 - 0.2), 0, 1), 0.8, mode="wrap")
    Image.fromarray(np.dstack([u8(stretch(bark)), u8(stretch(rock)), u8(stretch(veins))])).save(OUT / "matter.webp", quality=90, method=6, exact=True)


SS = 2


def leaf_poly(cx, cy, length, width, a, tip=1.6, n=30):
    pts = []
    for side in (1, -1):
        rng_t = np.linspace(0, 1, n) if side == 1 else np.linspace(1, 0, n)
        for t in rng_t:
            w = width * (math.sin(math.pi * t ** 0.75) ** tip if 0 < t < 1 else 0) * side
            px, py = t * length, w
            pts.append((cx + px * math.cos(a) - py * math.sin(a), cy + px * math.sin(a) + py * math.cos(a)))
    return pts


def draw_leaf(img, cx, cy, length, width, a, val, tip=1.0, veins=True):
    """One leaf in three touches: body, lit half, midrib."""
    d = ImageDraw.Draw(img)
    body = leaf_poly(cx, cy, length, width, a, tip)
    d.polygon(body, fill=(val, val, val, 255))
    half = body[:len(body) // 2] + [(cx + length * math.cos(a), cy + length * math.sin(a)), (cx, cy)]
    lit = min(255, int(val * 1.16 + 8))
    d.polygon(half, fill=(lit, lit, lit, 255))
    if veins and width > 24:  # large enough to show side veins
        vein = min(255, int(val * 1.2 + 6))
        shade = max(0, int(val * 0.86))
        for j in range(1, 6):
            t = 0.12 + j * 0.135
            w = width * math.sin(math.pi * t ** 0.75) ** tip * 0.62
            for sg in (-1, 1):
                x0, y0 = cx + t * length * math.cos(a), cy + t * length * math.sin(a)
                px, py = (t + 0.09) * length, w * sg
                x1, y1 = cx + px * math.cos(a) - py * math.sin(a), cy + px * math.sin(a) + py * math.cos(a)
                d.line([(x0 + 2, y0 + 2), (x1 + 2, y1 + 2)], fill=(shade, shade, shade, 255), width=max(1, int(width * 0.05)))
                d.line([(x0, y0), (x1, y1)], fill=(vein, vein, vein, 255), width=max(1, int(width * 0.05)))
    rib = min(255, int(val * 1.34 + 10))
    d.line([(cx, cy), (cx + length * 0.86 * math.cos(a), cy + length * 0.86 * math.sin(a))], fill=(rib, rib, rib, 255), width=max(1, int(width * 0.075)))


def finish(img, n):
    """Downsample, bleed colour past the cutout, brush the surface."""
    img = img.resize((n, n), Image.LANCZOS)
    a = np.asarray(img).astype(float) / 255
    alpha = a[..., 3]
    rgb = a[..., 0]
    acc, w = rgb * alpha, alpha.copy()
    for s in (2, 6, 16, 40):
        g, gw = gaussian_filter(acc, s), gaussian_filter(alpha, s)
        rgb = np.where(w > 0.02, rgb, g / (gw + 1e-5))
        w = np.maximum(w, gw)
    stroke = tile_noise(n, 5, 77) * 0.16 - 0.08
    rgb = np.clip(rgb + stroke, 0, 1)
    return np.dstack([u8(rgb)] * 3 + [u8(alpha)])


def worley(n, count, seed, aspect=1.0):
    """Tiling cell noise: distance to nearest and second nearest seed."""
    r = np.random.default_rng(seed)
    pts = r.random((count, 2)) * n
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    d1 = np.full((n, n), 1e9, np.float32); d2 = d1.copy(); idx = np.zeros((n, n), int)
    for i, (sx, sy) in enumerate(pts):
        dx = np.abs(x - sx); dx = np.minimum(dx, n - dx)
        dy = np.abs(y - sy); dy = np.minimum(dy, n - dy)
        q = np.hypot(dx, dy * aspect)
        near = q < d1
        d2 = np.where(near, d1, np.minimum(d2, q)); idx = np.where(near, i, idx); d1 = np.where(near, q, d1)
    return d1, d2, r.random(count)[idx]


def warp(a, amount, seed, sigma=22):
    n = a.shape[0]
    y, x = np.mgrid[0:n, 0:n].astype(float)
    return map_coordinates(a, [y + (tile_noise(n, sigma, seed) - .5) * amount, x + (tile_noise(n, sigma, seed + 1) - .5) * amount], order=1, mode="grid-wrap")


def detail_pack(n=1024):
    """Relief that stays crisp when the camera comes close."""
    # Soil: crumbs, half-buried pebbles, twig scratches.
    crumbs = tile_noise(n, 1.6, 31) * .5 + tile_noise(n, 4, 32) * .5
    d1, _, k = worley(n, 420, 33)
    size = 7 + 15 * k ** 3
    pebble = np.clip(1 - (warp(d1, 7, 34, 8) / size) ** 2, 0, 1) ** .55 * (k > .45)
    soil = tile_noise(n, 26, 35) * .32 + crumbs * .36 + pebble * .3
    scratch = paint(n, np.full((n, n), .5), tile_noise(n, 60, 36) * 12, 2600, 15, 1.6, .28, .6)
    soil += (scratch - .5) * .4
    # Bark: long plates split by fissures, each plate with its own grain.
    d1, d2, k = worley(n, 210, 41, .26)
    gap = warp(np.clip((d2 - d1) / 15, 0, 1), 20, 42, 14)
    grain = paint(n, tile_noise(n, 6, 43), np.full((n, n), math.pi / 2) + (tile_noise(n, 30, 44) - .5) * .8, 6500, 20, 2.2, .2)
    bark = gap ** .6 * .68 + grain * .30 * gap + (warp(k, 20, 42, 14) - .5) * .16
    # Stone: chipped planes, hairline cracks, pitting.
    d1, d2, k = worley(n, 60, 51, 1.3)
    chip = warp(k, 34, 52, 18)
    crack = warp(np.clip((d2 - d1) / 3.4, 0, 1), 46, 53, 12)
    pits = np.clip((tile_noise(n, 2.2, 54) - .36) * 4, 0, 1)
    stone = gaussian_filter(chip, 1.2, mode="wrap") * .42 + crack * .26 + pits * .05 + tile_noise(n, 9, 55) * .3
    Image.fromarray(np.dstack([u8(stretch(soil)), u8(stretch(bark)), u8(stretch(stone))])).save(OUT / "detail.webp", quality=90, method=6, exact=True)


def cell(n=512):
    return Image.new("RGBA", (n * SS, n * SS), (0, 0, 0, 0)), n * SS


def foliage_atlas(n=1024):
    # Round leaves, back to front, darkest first.
    c1, s = cell(n)
    for i in range(300):
        k = i / 300
        r = (1 - k * 0.35) * 0.39 * s * math.sqrt(rng.random())
        t = rng.random() * math.tau
        x, y = s / 2 + r * math.cos(t), s / 2 + r * math.sin(t)
        draw_leaf(c1, x, y, s * rng.uniform(.075, .125), s * rng.uniform(.026, .041), t + rng.normal(0, 0.7), int(95 + 125 * k + rng.normal(0, 12)), 0.8)
    # Hanging strands: stems with paired slim leaves.
    c2, s = cell(n)
    d = ImageDraw.Draw(c2)
    for i in range(13):
        k = i / 13
        x0 = s * (0.12 + 0.76 * ((i * 5) % 13) / 12)
        L = s * rng.uniform(0.62, 0.95)
        ph, amp = rng.random() * 6, s * 0.018
        v = int(100 + 110 * k)
        prev = (x0, s * 0.02)
        steps = 24
        for j in range(1, steps + 1):
            q = (x0 + amp * math.sin(ph + j * 0.3) * j / 10, s * 0.02 + L * j / steps)
            d.line([prev, q], fill=(v - 30, v - 30, v - 30, 255), width=int(s * 0.004) + 1)
            size = s * 0.052 * (1.15 - 0.6 * j / steps)
            for side in (0.55, math.pi - 0.55):
                draw_leaf(c2, *q, size, size * 0.24, side + rng.normal(0, 0.12) + 0.35 * (1 if side < 1 else -1), v + int(rng.normal(0, 10)), 0.9)
            prev = q
    # Needles: a fan of fine strokes around a drooping spine.
    c3, s = cell(n)
    d = ImageDraw.Draw(c3)
    for b in range(9):
        k = b / 9
        a0 = math.pi / 2 + (b % 3 - 1) * 0.55 + rng.normal(0, 0.1)
        ox, oy = s * (0.5 + (b % 3 - 1) * 0.10), s * (0.06 + 0.05 * (b // 3))
        L = s * rng.uniform(0.55, 0.8)
        for j in range(64):
            t = j / 64
            x, y = ox + math.cos(a0) * L * t, oy + math.sin(a0) * L * t
            nl = s * 0.13 * (1 - t * 0.55)
            for sg in (-1, 1):
                a = a0 + sg * (0.75 - 0.25 * t) + rng.normal(0, 0.08)
                v = int(np.clip(85 + 120 * k + rng.normal(0, 16), 0, 255))
                d.line([(x, y), (x + math.cos(a) * nl, y + math.sin(a) * nl)], fill=(v, v, v, 255), width=int(s * 0.0065) + 1)
    # Blossom: five-petal flowers over a few leaves.
    c4, s = cell(n)
    for i in range(190):
        k = i / 190
        r = (1 - k * 0.25) * 0.42 * s * math.sqrt(rng.random())
        t = rng.random() * math.tau
        x, y = s / 2 + r * math.cos(t), s / 2 + r * math.sin(t)
        R = s * rng.uniform(0.036, 0.056)
        a0 = rng.random() * math.tau
        v = int(130 + 95 * k + rng.normal(0, 8))
        for p in range(5):
            a = a0 + p * math.tau / 5
            draw_leaf(c4, x, y, R, R * 0.42, a, min(235, v + int(rng.normal(0, 8))), 0.6, False)
        ImageDraw.Draw(c4).ellipse([x - R * .17, y - R * .17, x + R * .17, y + R * .17], fill=(110, 110, 110, 255))
    cells = [finish(c, n) for c in (c1, c2, c3, c4)]
    Image.fromarray(np.vstack([np.hstack(cells[:2]), np.hstack(cells[2:])])).save(OUT / "foliage.webp", quality=90, method=6, exact=True)


def bits_atlas(n=512):
    fern, s = cell(n)
    d = ImageDraw.Draw(fern)
    d.line([(s / 2, s * .99), (s / 2, s * .04)], fill=(120, 120, 120, 255), width=int(s * .012))
    for j in range(26):
        t = j / 26
        y = s * (0.93 - 0.88 * t)
        L = s * 0.47 * math.sin(math.pi * min(1, (t * 0.86 + 0.16))) ** 0.8 * (1 - t * 0.35)
        for sg in (-1, 1):
            a = -math.pi / 2 + sg * (1.15 - 0.45 * t)
            draw_leaf(fern, s / 2, y, L, s * 0.021, a, int(140 + 80 * t + rng.normal(0, 8)), 0.55)
    ivy, s = cell(n)
    for a, L in ((-math.pi / 2, .62), (-math.pi / 2 - .95, .46), (-math.pi / 2 + .95, .46), (-math.pi / 2 - 1.9, .3), (-math.pi / 2 + 1.9, .3)):
        draw_leaf(ivy, s / 2, s * .68, s * L, s * L * .34, a, 175, 0.75)
    fall, s = cell(n)
    draw_leaf(fall, s * .5, s * .93, s * .84, s * .27, -math.pi / 2, 175, 0.9)
    for j in range(5):
        for sg in (-1, 1):
            y = s * (.78 - .13 * j)
            ImageDraw.Draw(fall).line([(s / 2, y), (s / 2 + sg * s * .17 * (1 - j * .12), y - s * .11)], fill=(215, 215, 215, 255), width=int(s * .008) + 1)
    petal, s = cell(n)
    draw_leaf(petal, s * .5, s * .97, s * .93, s * .36, -math.pi / 2, 200, 0.6, False)
    cells = [finish(c, n) for c in (fern, ivy, fall, petal)]
    Image.fromarray(np.vstack([np.hstack(cells[:2]), np.hstack(cells[2:])])).save(OUT / "bits.webp", quality=90, method=6, exact=True)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    paint_pack()
    matter_pack()
    detail_pack()
    foliage_atlas()
    bits_atlas()
    for f in sorted(OUT.glob("*.webp")):
        print(f.name, f.stat().st_size // 1024, "KB")
