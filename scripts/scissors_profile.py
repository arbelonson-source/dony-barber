"""Generate 2D outlines for the two scissor halves using smooth-union signed distance fields.
Writes JSON consumed by blender_scene.py, plus a preview PNG."""
import json, sys
import numpy as np
from skimage import measure, draw
from scipy import ndimage
from PIL import Image

OUT_JSON, OUT_PNG = sys.argv[1], sys.argv[2]
PPU = 1100                     # pixels per unit
X0, X1, Y0, Y1 = -1.85, 1.85, -0.85, 0.85
W, H = int((X1 - X0) * PPU), int((Y1 - Y0) * PPU)
xs = X0 + (np.arange(W) + 0.5) / PPU
ys = Y1 - (np.arange(H) + 0.5) / PPU
XX, YY = np.meshgrid(xs, ys)

def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)

def circle(cx, cy, r):
    return np.hypot(XX - cx, YY - cy) - r

def ellipse(cx, cy, rx, ry, ang=0.0):
    c, s = np.cos(ang), np.sin(ang)
    dx, dy = XX - cx, YY - cy
    u, v = c * dx + s * dy, -s * dx + c * dy
    k = np.hypot(u / rx, v / ry)
    return (k - 1) * min(rx, ry)

def bezier_chain(p0, p1, p2, r0, r1, n=90):
    d = None
    for i in range(n):
        t = i / (n - 1)
        x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0]
        y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]
        c = circle(x, y, r0 + (r1 - r0) * t)
        d = c if d is None else np.minimum(d, c)
    return d

def polygon_sdf(pts):
    pts = np.asarray(pts)
    rr, cc = draw.polygon((Y1 - pts[:, 1]) * PPU, (pts[:, 0] - X0) * PPU, (H, W))
    m = np.zeros((H, W), bool); m[rr, cc] = True
    return (ndimage.distance_transform_edt(~m) - ndimage.distance_transform_edt(m)) / PPU

def blade(sign):
    t = np.linspace(0, 1, 400)
    x = -0.06 + t * 1.76
    edge = -0.036 + 0.036 * t ** 1.4
    w = 0.15 * (1 - t ** 2.3) ** 0.62 * (1 - 0.32 * t)
    spine = edge + w
    pts = np.concatenate([np.stack([x, edge], 1), np.stack([x[::-1], spine[::-1]], 1)])
    pts[:, 1] *= sign
    return polygon_sdf(pts)

def piece(sign, finger):
    s = sign
    d = blade(s)
    d = smin(d, circle(0, 0, 0.13), 0.05)
    end = (-0.64, -0.21 * s)
    d = smin(d, bezier_chain((0.02, 0), (-0.33, -0.035 * s), end, 0.078, 0.056), 0.06)
    if finger:
        ring = dict(cx=-0.93, cy=-0.30 * s, rx=0.285, ry=0.24, ang=0.22 * s)
        inner = dict(rx=0.205, ry=0.162)
    else:
        ring = dict(cx=-0.9, cy=-0.27 * s, rx=0.25, ry=0.215, ang=0.26 * s)
        inner = dict(rx=0.176, ry=0.142)
    outer = ellipse(ring["cx"], ring["cy"], ring["rx"], ring["ry"], ring["ang"])
    hole = ellipse(ring["cx"], ring["cy"], inner["rx"], inner["ry"], ring["ang"])
    d = smin(d, outer, 0.07)
    if finger:  # finger rest tang curling off the ring
        tang = bezier_chain((-1.08, -0.47 * s), (-1.42, -0.70 * s), (-1.58, -0.50 * s), 0.05, 0.026)
        d = smin(d, tang, 0.05)
        d = smin(d, circle(-1.585, -0.49 * s, 0.038), 0.02)
    d = np.maximum(d, -hole)
    return d

out, preview = {}, np.zeros((H, W, 3), np.uint8) + 20
for name, sign, finger in (("A", 1, False), ("B", -1, True)):
    d = ndimage.gaussian_filter(piece(sign, finger), sigma=4.0)   # kill raster stair-steps on shallow edges
    loops = []
    for c in measure.find_contours(d, 0.0):
        c = measure.approximate_polygon(c, tolerance=0.5)
        xy = np.stack([X0 + (c[:, 1] + 0.5) / PPU, Y1 - (c[:, 0] + 0.5) / PPU], 1)
        if len(xy) < 8:
            continue
        if np.allclose(xy[0], xy[-1]):
            xy = xy[:-1]
        loops.append(np.round(xy, 5).tolist())
    loops.sort(key=lambda l: -len(l))
    out[name] = loops
    col = (230, 230, 235) if name == "A" else (120, 160, 255)
    preview[d < 0] = np.array(col) // (1 if name == "A" else 2) + (preview[d < 0] // 2)
    print(name, [len(l) for l in loops])

json.dump(out, open(OUT_JSON, "w"))
Image.fromarray(preview).resize((W // 2, H // 2)).save(OUT_PNG)
