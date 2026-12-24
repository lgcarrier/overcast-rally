#!/usr/bin/env python3
"""OVERCAST texture baker: procedural, seamless, original PBR maps (numpy + PIL)."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import os, math
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets')
rng = np.random.default_rng(20261224)

def fnoise(h, w, beta=2.0, aniso=(1.0, 1.0), seed=None):
    r = np.random.default_rng(seed) if seed is not None else rng
    fy = np.fft.fftfreq(h)[:, None] * aniso[1]
    fx = np.fft.fftfreq(w)[None, :] * aniso[0]
    f = np.sqrt(fx * fx + fy * fy); f[0, 0] = 1
    spec = (r.normal(size=(h, w)) + 1j * r.normal(size=(h, w))) / f ** (beta / 2)
    spec[0, 0] = 0
    n = np.real(np.fft.ifft2(spec))
    n -= n.min(); n /= n.max()
    return n

def cells(h, w, G, seed=0, sy=1.0):
    """Tileable grid-jittered Worley: returns F1, F2, id-random per pixel."""
    r = np.random.default_rng(seed)
    gx, gy = G, max(1, int(G * sy))
    pts = r.random((gy, gx, 2)); val = r.random((gy, gx))
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w * gx; v = yy / h * gy
    cx = np.floor(u).astype(int); cy = np.floor(v).astype(int)
    F1 = np.full((h, w), 9.0); F2 = np.full((h, w), 9.0); ID = np.zeros((h, w))
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            nx = cx + ox; ny = cy + oy
            px = pts[ny % gy, nx % gx]
            dx = nx + px[..., 0] - u; dy = ny + px[..., 1] - v
            d = np.sqrt(dx * dx + dy * dy)
            vv = val[ny % gy, nx % gx]
            m1 = d < F1
            F2 = np.where(m1, F1, np.minimum(F2, d)); ID = np.where(m1, vv, ID); F1 = np.where(m1, d, F1)
    return F1, F2, ID

def normal_from_height(hm, strength):
    gx = (np.roll(hm, -1, 1) - np.roll(hm, 1, 1)) * strength
    gy = (np.roll(hm, -1, 0) - np.roll(hm, 1, 0)) * strength
    n = np.stack([-gx, gy, np.ones_like(hm)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return ((n * 0.5 + 0.5) * 255).clip(0, 255).astype(np.uint8)

def save(arr, name, q=86):
    a = np.asarray(arr)
    if a.dtype != np.uint8: a = (a.clip(0, 1) * 255).astype(np.uint8)
    p = os.path.join(OUT, name)
    Image.fromarray(a).save(p, quality=q, optimize=True, progressive=True)
    print(name, os.path.getsize(p) // 1024, 'KB')

# ---------------- asphalt (wet rally tarmac) ----------------
S = 1024
F1a, F2a, IDa = cells(S, S, 150, 1)
F1b, F2b, IDb = cells(S, S, 64, 2)
stone_a = np.clip((F2a - F1a) * 5.0, 0, 1) ** 0.6            # small aggregate chips
stone_b = np.clip((F2b - F1b) * 3.2 - 0.15, 0, 1) ** 0.8     # larger chips
binder = 1 - np.maximum(stone_a, stone_b * (IDb > 0.45))
low = fnoise(S, S, 2.6, seed=3); mid = fnoise(S, S, 1.6, seed=4)
fine = fnoise(S, S, 0.6, seed=5)
# meandering cracks + sealed tar seams
C1, C2, _ = cells(S, S, 5, 7)
warp = fnoise(S, S, 2.2, seed=8)
crackd = np.abs(C2 - C1 + (warp - 0.5) * 0.12)
crack = np.exp(-(crackd / 0.012) ** 2) * (fnoise(S, S, 2.8, seed=9) > 0.52)
yy, xx = np.mgrid[0:S, 0:S]
seam_path = 0.5 * S + 60 * np.sin(yy / S * 2 * np.pi * 2) + 25 * np.sin(yy / S * 2 * np.pi * 5 + 1)
seam = np.exp(-((xx - seam_path) / 10.0) ** 2)
seam = np.maximum(seam, np.exp(-((yy - (0.3 * S + 30 * np.sin(xx / S * 4 * np.pi))) / 7.0) ** 2) * (xx < 0.62 * S) * (xx > 0.08 * S))
tone_a = 0.32 + 0.38 * IDa; tone_b = 0.28 + 0.42 * IDb
alb = 0.13 + 0.05 * low
alb = np.where(stone_a > 0.25, alb * 0.4 + tone_a * 0.42 * (0.85 + 0.3 * fine), alb)
alb = np.where((stone_b > 0.3) & (IDb > 0.45), alb * 0.3 + tone_b * 0.45, alb)
alb = alb * (0.82 + 0.3 * mid)
alb = alb * (1 - 0.65 * crack) * (1 - 0.55 * seam)
col = np.stack([alb * 1.0, alb * 0.98, alb * 0.95], -1)
col[..., 0] += 0.015 * (low - 0.5); col[..., 2] += 0.01 * (mid - 0.5)
save(col, 'asphalt_albedo.jpg', 84)
height = 0.55 * np.maximum(stone_a * 0.8, stone_b * (IDb > 0.45)) + 0.15 * low + 0.1 * fine - 0.6 * crack - 0.15 * seam
save(normal_from_height(height, 7.0), 'asphalt_normal.jpg', 82)
rough = 0.62 + 0.2 * stone_a - 0.25 * seam - 0.1 * crack + 0.1 * (fine - 0.5)
small = Image.fromarray((rough.clip(0, 1) * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS)
save(np.asarray(small), 'asphalt_rough.jpg', 85)

# ---------------- bark (mossy spruce / pine) ----------------
BW, BH = 512, 1024
B1, B2, BID = cells(BH // 4, BW, 9, 11, sy=0.5)
vert = fnoise(BH, BW, 2.2, aniso=(1.0, 0.12), seed=12)
fiss_n = fnoise(BH, BW, 1.8, aniso=(1.0, 0.2), seed=13)
plates = np.clip((B2 - B1) * 3.0, 0, 1)
# stretch plates vertically by sampling rows sparsely
pl = np.asarray(Image.fromarray((plates * 255).astype(np.uint8)).resize((BW, BH), Image.BICUBIC)) / 255.0
BID = np.asarray(Image.fromarray((BID * 255).astype(np.uint8)).resize((BW, BH), Image.NEAREST)) / 255.0
fiss = np.clip(1 - pl * 1.6 - (fiss_n - 0.5) * 0.6, 0, 1) ** 2
bh = pl * 0.6 + vert * 0.3 - fiss * 0.6 + fnoise(BH, BW, 0.8, seed=14) * 0.12
base = 0.2 + 0.14 * vert + 0.06 * BID
bark = np.stack([base * 1.0, base * 0.8, base * 0.66], -1)
bark *= (1 - 0.7 * fiss)[..., None]
moss_m = np.clip((fnoise(BH, BW, 2.4, seed=15) - 0.55) * 4 + fiss * 0.3, 0, 1) * (fnoise(BH, BW, 0.9, seed=16) * 0.5 + 0.5)
moss = np.stack([0.16 + 0.1 * vert, 0.24 + 0.12 * vert, 0.07 + 0.04 * vert], -1)
bark = bark * (1 - moss_m[..., None] * 0.8) + moss * moss_m[..., None] * 0.8
lichen = np.clip((fnoise(BH, BW, 1.4, seed=17) - 0.8) * 6, 0, 1)
bark = bark * (1 - lichen[..., None] * 0.5) + np.array([0.45, 0.48, 0.4]) * lichen[..., None] * 0.5
save(bark, 'bark_albedo.jpg', 84)
save(normal_from_height(bh + moss_m * 0.15, 6.0), 'bark_normal.jpg', 82)

# ---------------- alcantara (flocked dash / suede wheel) ----------------
A = 512
fib = fnoise(A, A, 0.2, seed=21); fib2 = fnoise(A, A, 0.9, aniso=(1.0, 0.35), seed=22)
blot = fnoise(A, A, 2.5, seed=23)
al = 0.055 + 0.03 * fib + 0.02 * fib2 + 0.012 * blot
save(np.stack([al, al * 0.98, al * 1.04], -1), 'alcantara_albedo.jpg', 88)
save(normal_from_height(fib * 0.6 + fib2 * 0.6 + blot * 0.2, 2.2), 'alcantara_normal.jpg', 84)

# ---------------- foliage atlas: 2 conifer boughs (left) + fern + grass (right) ----------------
W2, H2 = 2048, 1024  # drawn at 2x, downsampled to 1024x512
img = Image.new('RGBA', (W2, H2), (0, 0, 0, 0))
dr = ImageDraw.Draw(img)
pr = np.random.default_rng(31)
def needle_col(t, k=1.0):
    g = 0.17 + 0.17 * t + pr.normal() * 0.03
    return (int(255 * (g * 0.55) * k), int(255 * g * k), int(255 * (g * 0.62) * k), 255)
def bough(ox, oy, w, h, seed):
    r = np.random.default_rng(seed)
    # main twig from left (trunk end) to right tip, drooping then lifting
    n = 60
    pts = []
    for i in range(n + 1):
        t = i / n
        x = ox + 10 + t * (w - 30)
        y = oy + h * 0.5 + math.sin(t * math.pi) * h * 0.08 - t * t * h * 0.05
        pts.append((x, y))
    side = []
    for i in range(3, n - 1, 1):
        t = i / n
        x, y = pts[i]
        for sgn in (-1, 1):
            L = (h * 0.42) * (1 - t * 0.75) * (0.75 + 0.4 * r.random())
            ang = sgn * (0.95 + 0.25 * r.random()) - 0.25 * t * sgn * 0
            dx, dy = math.cos(ang * 0.9) * L * 0.85, math.sin(ang) * L
            side.append(((x, y), (x + dx, y + dy), t))
    # needles on side twigs
    for (x0, y0), (x1, y1), t in side:
        segs = 16
        for j in range(segs):
            u = j / segs
            px = x0 + (x1 - x0) * u; py = y0 + (y1 - y0) * u
            for k in range(7):
                a = r.random() * math.tau
                l = 20 + r.random() * 18
                c = needle_col(0.4 + 0.6 * u * r.random(), 0.75 + 0.45 * (u + t) / 2)
                dr.line([(px, py), (px + math.cos(a) * l, py + math.sin(a) * l * 0.85)], fill=c, width=4)
        dr.line([(x0, y0), (x1, y1)], fill=(52, 38, 26, 255), width=4)
    for i in range(n):
        u = i / n
        px, py = pts[i]
        for k in range(6):
            a = r.random() * math.tau; l = 16 + r.random() * 14
            dr.line([(px, py), (px + math.cos(a) * l, py + math.sin(a) * l)], fill=needle_col(0.3 + 0.7 * u, 0.7 + 0.5 * u), width=3)
    dr.line(pts, fill=(60, 42, 28, 255), width=9)
bough(0, 0, 1024, 512, 41)
bough(0, 512, 1024, 512, 42)
# fern frond, rachis bottom->up arc in cell (1024..2048, 0..512) rotated: tip to the right
def fern(ox, oy, w, h, seed):
    r = np.random.default_rng(seed)
    n = 40
    pts = [(ox + 20 + (w - 60) * i / n, oy + h * 0.55 - math.sin(i / n * math.pi * 0.8) * h * 0.18) for i in range(n + 1)]
    for i in range(1, n):
        t = i / n; x, y = pts[i]
        L = h * 0.42 * math.sin(math.pi * min(1, t * 1.15)) ** 0.7 + 8
        for sgn in (-1, 1):
            ex, ey = x + L * 0.35, y + sgn * L
            # pinna as a chain of leaflets
            m = 9
            for j in range(m):
                u = j / m
                cx = x + (ex - x) * u; cy = y + (ey - y) * u
                rad = (1 - u) * 13 + 4
                g = 0.2 + 0.18 * r.random() + 0.1 * t
                dr.ellipse([cx - rad, cy - rad * 0.6, cx + rad, cy + rad * 0.6], fill=(int(255 * g * 0.6), int(255 * g * 1.15), int(255 * g * 0.35), 255))
    dr.line(pts, fill=(70, 80, 30, 255), width=6)
fern(1024, 0, 1024, 512, 51)
# grass / sedge tuft cell (1024..2048, 512..1024)
for k in range(260):
    x0 = 1024 + 200 + pr.random() * 624; y0 = 1020
    h = 200 + pr.random() * 300; lean = (pr.random() - 0.5) * 300
    g = 0.22 + 0.25 * pr.random()
    c = (int(255 * g * 0.8), int(255 * g * 1.05), int(255 * g * 0.4), 255)
    pts = [(x0 + lean * (t / 8) ** 2, y0 - h * t / 8) for t in range(9)]
    dr.line(pts, fill=c, width=5)
img = img.resize((1024, 512), Image.LANCZOS)
a = np.asarray(img).astype(np.float32)
alpha = a[..., 3:4] / 255.0
rgb = a[..., :3]
# bleed colour under transparent texels to avoid dark halos with mipmaps
blur = np.asarray(Image.fromarray(a.astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))).astype(np.float32)
bw = blur[..., 3:4] / 255.0
fill = np.where(bw > 0.01, blur[..., :3] / np.maximum(bw, 1e-3), np.array([30, 48, 28]))
rgb = np.where(alpha > 0.02, rgb / np.maximum(alpha, 1e-3), fill)
out = np.concatenate([rgb.clip(0, 255), (alpha * 255)], -1).astype(np.uint8)
pim = Image.fromarray(out, 'RGBA').quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
pim.save(os.path.join(OUT, 'foliage_pine.png'), optimize=True)
print('foliage_pine.png', os.path.getsize(os.path.join(OUT, 'foliage_pine.png')) // 1024, 'KB')
