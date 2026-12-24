#!/usr/bin/env python3
"""OVERCAST v2 texture bake: turns generated photographic source plates in tools/src_tex/ into
seamless, game-ready PBR maps in assets/ (albedo / normal / roughness + RGBA foliage atlas)."""
import os, numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.join(HERE, 'src_tex'); OUT = os.path.join(HERE, '..', 'assets')

def load(n): return np.asarray(Image.open(os.path.join(SRC, n)).convert('RGB')).astype(np.float32) / 255.0
def seamless(a, feather=0.22):
    h, w = a.shape[:2]; b = np.roll(a, (h // 2, w // 2), (0, 1))
    y = np.minimum(np.arange(h), h - 1 - np.arange(h)) / (h * feather); x = np.minimum(np.arange(w), w - 1 - np.arange(w)) / (w * feather)
    m = np.clip(np.minimum(y[:, None], x[None, :]), 0, 1); m = m * m * (3 - 2 * m)
    return a * m[..., None] + b * (1 - m[..., None])
def lum(a): return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722
def highpass(h, s): return h - ndimage.gaussian_filter(h, s, mode='wrap')
def normal_from_height(hm, strength):
    gx = ndimage.sobel(hm, 1, mode='wrap'); gy = ndimage.sobel(hm, 0, mode='wrap')
    n = np.stack([-gx * strength, gy * strength, np.ones_like(hm)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5
def resize(a, s):
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)); return np.asarray(im.resize(s, Image.LANCZOS)).astype(np.float32) / 255.0
def save(a, name, q=86):
    a = (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(a).save(os.path.join(OUT, name), quality=q, optimize=True, progressive=True)
    print(name, os.path.getsize(os.path.join(OUT, name)) // 1024, 'KB')
def level(a, lo, hi, g=1.0): return np.clip((a - lo) / (hi - lo), 0, 1) ** g

def surface(src, prefix, size, albedo_fn, h_sigma, n_str, rough_fn=None, q=86):
    a = seamless(load(src)); a = resize(a, (size, size))
    L = lum(a); hgt = highpass(L, size / 64) + 0.5 * highpass(L, size / 12)
    save(albedo_fn(a), prefix + '_albedo.jpg', q)
    save(normal_from_height(ndimage.gaussian_filter(hgt, h_sigma, mode='wrap'), n_str), prefix + '_normal.jpg', q - 8)
    if rough_fn is not None: save(resize(rough_fn(a, L, hgt), (size // 2, size // 2)), prefix + '_rough.jpg', q - 6)

# wet rally asphalt: deep charcoal, aggregate grain kept, tar seams darker + smoother
surface('gen_asphalt.jpg', 'asphalt', 1024, lambda a: level(a, 0.05, 0.75, 1.15) * 0.85, 0.6, 9.0,
        lambda a, L, h: np.repeat((0.35 + 0.55 * level(L, 0.12, 0.55) - 0.25 * level(-highpass(L, 6), 0.02, 0.1))[..., None], 3, -1), 84)
surface('gen_bark.jpg', 'bark', 512, lambda a: level(a, 0.02, 0.9) * 0.95, 0.5, 7.0)
surface('gen_needles.jpg', 'needles', 512, lambda a: level(a, 0.03, 0.85), 0.5, 6.0)
surface('gen_alcantara.jpg', 'alcantara', 512, lambda a: np.repeat(level(lum(a), 0.0, 0.5, 0.9)[..., None], 3, -1) * 0.5, 0.4, 3.0)
surface('gen_nomex.jpg', 'nomex', 512, lambda a: level(a, 0.0, 0.6), 1.2, 5.0)
surface('gen_carbon.jpg', 'carbon', 512, lambda a: np.repeat(level(lum(a), 0.0, 0.55)[..., None], 3, -1), 0.6, 4.0)

# ---------------- foliage atlas (RGBA 1024): 2 boughs left, fern top-right, sedge bottom-right ----------------
def cutout(src, rot=0):
    a = load(src)
    if rot: a = np.rot90(a, rot)
    d = 1.0 - a.min(-1); sat = a.max(-1) - a.min(-1)
    al = level(np.maximum(d * 1.6, sat * 3.0), 0.12, 0.45)
    al = ndimage.gaussian_filter(al, 0.6)
    ys, xs = np.where(al > 0.2); return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1], al[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
def fit(rgb, al, W, H, pad=6):
    im = Image.fromarray((np.concatenate([rgb, al[..., None]], -1) * 255).astype(np.uint8), 'RGBA')
    im = im.resize((W - pad * 2, H - pad * 2), Image.LANCZOS); c = Image.new('RGBA', (W, H), (0, 0, 0, 0)); c.paste(im, (pad, pad)); return c
atlas = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
brgb, bal = cutout('gen_bough.jpg')
brgb = level(brgb, 0.0, 0.8) * np.array([0.82, 0.95, 0.9])
b1 = fit(brgb, bal, 512, 512); b2 = fit(brgb[::-1, :], bal[::-1, :], 512, 512)
b2 = Image.fromarray(np.clip(np.asarray(b2).astype(np.float32) * [0.88, 0.95, 0.85, 1.0], 0, 255).astype(np.uint8), 'RGBA')
atlas.paste(b1, (0, 0)); atlas.paste(b2, (0, 512))
frgb, fal = cutout('gen_fern.jpg', rot=-1)  # base on the left
atlas.paste(fit(level(frgb, 0, 0.85), fal, 512, 512), (512, 0))
old = Image.open(os.path.join(HERE, 'src_tex', 'foliage_v1.png')).convert('RGBA').resize((1024, 1024))
atlas.paste(old.crop((512, 512, 1024, 1024)), (512, 512))
# colour bleed into transparent texels so mip levels don't fringe white
A = np.asarray(atlas).astype(np.float32) / 255.0; rgb, al = A[..., :3], A[..., 3]
mask = al > 0.35; idx = ndimage.distance_transform_edt(~mask, return_distances=False, return_indices=True)
rgb = rgb[idx[0], idx[1]]
Image.fromarray((np.concatenate([rgb, al[..., None]], -1) * 255 + 0.5).astype(np.uint8), 'RGBA').quantize(256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(os.path.join(OUT, 'foliage_pine.png'), optimize=True)
print('foliage_pine.png', os.path.getsize(os.path.join(OUT, 'foliage_pine.png')) // 1024, 'KB')
