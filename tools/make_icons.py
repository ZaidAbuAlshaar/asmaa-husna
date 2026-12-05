"""Draws the app icon: a 33-bead prayer-bead ring on a night-green ground (no text)."""
import math
import os
from PIL import Image, ImageDraw

BG = (15, 26, 23)
GOLD = (201, 169, 97)
DIM = (120, 104, 66)
OUT = os.path.join(os.path.dirname(__file__), '..', 'icons')


def draw(size, pad_ratio=0.0):
    s = size * 4  # supersample for smooth edges
    im = Image.new('RGB', (s, s), BG)
    d = ImageDraw.Draw(im)
    cx, cy = s / 2, s * 0.47
    r = s * (0.30 - pad_ratio * 0.5)
    bead = s * (0.022 - pad_ratio * 0.03)
    n = 33
    for i in range(n):
        a = math.pi / 2 + (i + 0.5) * 2 * math.pi / n  # gap at the bottom
        if abs(math.sin(a) - 1) < 1e-9:
            continue
        x, y = cx + r * math.cos(a), cy + r * math.sin(a)
        col = GOLD if i % 11 else DIM
        d.ellipse([x - bead, y - bead, x + bead, y + bead], fill=col)
    # imam bead + tassel line at the bottom gap
    bx, by = cx, cy + r + bead * 0.6
    d.ellipse([bx - bead * 1.35, by - bead * 1.35, bx + bead * 1.35, by + bead * 1.35], fill=GOLD)
    d.line([bx, by + bead * 1.3, bx, by + s * 0.12], fill=GOLD, width=max(2, int(s * 0.008)))
    return im.resize((size, size), Image.LANCZOS)


os.makedirs(OUT, exist_ok=True)
draw(180).save(os.path.join(OUT, 'apple-touch-icon.png'))
draw(192).save(os.path.join(OUT, 'icon-192.png'))
draw(512).save(os.path.join(OUT, 'icon-512.png'))
draw(512, pad_ratio=0.12).save(os.path.join(OUT, 'icon-maskable-512.png'))
print('icons written to', os.path.abspath(OUT))
