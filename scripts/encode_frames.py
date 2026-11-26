"""Raw Blender RGBA PNGs -> web frames (alpha WebP) at 1080 and 640 px. Skips frames already encoded."""
import glob, os, sys
from PIL import Image, ImageOps
import numpy as np

_mask = {}
def edge_mask(n, f=0.075):
    if n not in _mask:
        t = np.linspace(0, 1, n)
        s = lambda a: np.clip(a / f, 0, 1) ** 2 * (3 - 2 * np.clip(a / f, 0, 1))
        m = s(t) * s(1 - t)
        _mask[n] = np.outer(m, m)
    return _mask[n]

RAW, OUT = sys.argv[1], sys.argv[2]
for size in (1080, 640):
    os.makedirs(f"{OUT}/{size}", exist_ok=True)
n = 0
for f in sorted(glob.glob(f"{RAW}/f*.png")):
    name = os.path.basename(f).replace(".png", ".webp")
    if all(os.path.exists(f"{OUT}/{s}/{name}") for s in (1080, 640)):
        continue
    try:
        im = Image.open(f).convert("RGBA")
        im.load()
        im = ImageOps.mirror(im)  # blade runs to the left -> the RTL text side stays clear
        a = np.asarray(im).astype(np.float32)
        a[..., 3] *= edge_mask(im.width)
        im = Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA")
    except Exception:
        continue  # still being written
    for size in (1080, 640):
        out = im if im.width == size else im.resize((size, size), Image.LANCZOS)
        out.save(f"{OUT}/{size}/{name}", "WEBP", quality=80 if size == 1080 else 74, alpha_quality=85, method=5)
    n += 1
print("encoded", n)
