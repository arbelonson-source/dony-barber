"""Crop the haircut photos out of the Instagram screenshots (no UI, no stickers, no client handles)."""
import sys, os
from PIL import Image, ImageFilter, ImageEnhance

SRC = sys.argv[1]
OUT = sys.argv[2]
S = 1080 / 903  # crops were measured on a 903px-wide preview

# name: (file, (x0, y0, x1, y1) in preview coords)
CROPS = {
    "mod-cut":          ("fa4569ee-image.png", (15, 400, 887, 1490)),
    "burst-mullet":     ("6e8d33ad-image.png", (0, 318, 903, 1447)),
    "curly-mullet":     ("9c7e28ab-image.png", (0, 390, 880, 1490)),
    "drop-fade":        ("bbf1a69f-image.png", (0, 380, 903, 1509)),
    "burst-design":     ("d8d68770-image.png", (0, 410, 903, 1539)),
    "low-taper-wavy":   ("4ad790bc-image.png", (20, 400, 883, 1479)),
    "curly-burst-back": ("79d73b68-image.png", (0, 390, 903, 1519)),
    "burst-wavy":       ("cb009a2f-image.png", (0, 450, 795, 1444)),
    "curly-burst":      ("878751d1-image.png", (0, 240, 795, 1234)),
    "mid-fade-back":    ("431473b6-image.png", (0, 380, 795, 1374)),
    "taper-straight":   ("40b3b508-image.png", (0, 400, 780, 1375)),
    "taper-fringe":     ("ca82b8cf-image.png", (0, 380, 800, 1380)),
    "low-taper-curly":  ("9accd95b-image.png", (0, 380, 795, 1374)),
    "clipper":          ("936d41d1-image.png", (0, 560, 800, 1060)),
}

os.makedirs(OUT, exist_ok=True)
for name, (fname, box) in CROPS.items():
    im = Image.open(os.path.join(SRC, fname)).convert("RGB")
    box = tuple(round(v * S) for v in box)
    c = im.crop(box)
    w = 840 if name != "clipper" else 960
    c = c.resize((w, round(c.height * w / c.width)), Image.LANCZOS)
    c = c.filter(ImageFilter.UnsharpMask(radius=1.4, percent=70, threshold=2))
    c = ImageEnhance.Contrast(c).enhance(1.06)
    c.save(os.path.join(OUT, f"{name}.webp"), "WEBP", quality=84, method=6)
    print(name, c.size)
