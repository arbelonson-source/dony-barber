"""Seamless, low-contrast blue camo SVG (nod to the barber's cape). Original blob shapes."""
import math, random, sys
random.seed(23)
W = H = 900
cols = ["#2a52f0", "#1533b8", "#3f6bff", "#0f2797"]

def blob(cx, cy, r):
    n = 9
    pts = []
    for i in range(n):
        a = i / n * math.tau
        rr = r * random.uniform(0.55, 1.25)
        pts.append((cx + math.cos(a) * rr * random.uniform(1.0, 1.7), cy + math.sin(a) * rr))
    d = ""
    for i in range(n):  # closed catmull-rom -> cubic bezier
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        if i == 0:
            d += f"M{p1[0]:.1f},{p1[1]:.1f}"
        d += f"C{c1[0]:.1f},{c1[1]:.1f} {c2[0]:.1f},{c2[1]:.1f} {p2[0]:.1f},{p2[1]:.1f}"
    return d + "Z"

paths = []
for _ in range(38):
    cx, cy, r = random.uniform(0, W), random.uniform(0, H), random.uniform(40, 95)
    d = blob(cx, cy, r)
    col = random.choice(cols)
    for dx in (-W, 0, W):
        for dy in (-H, 0, H):
            paths.append(f'<path transform="translate({dx} {dy})" fill="{col}" d="{d}"/>')
svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}"><rect width="{W}" height="{H}" fill="#1d40d8"/>{"".join(paths)}</svg>'
open(sys.argv[1], "w").write(svg)
print(len(svg), "bytes")
