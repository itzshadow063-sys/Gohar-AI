"""Makes PLACEHOLDER app icons and logo (a "G" mark in the accent colour).
Replace app/assets/logo.png and the icons with Gohar's real logo when available,
then run this script with --from-logo path/to/logo.png to rebuild every size."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ACCENT = (14, 107, 79)
ASSETS = Path(__file__).resolve().parent.parent / "app" / "assets"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"

def mark(size, bg=True, pad=0.0):
    img = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    d = ImageDraw.Draw(img)
    inset = int(size * pad)
    if bg:
        d.rounded_rectangle([inset, inset, size - inset, size - inset], radius=int(size * 0.22), fill=ACCENT + (255,))
    try:
        f = ImageFont.truetype(FONT, int(size * (0.62 - pad)))
    except OSError:
        f = ImageFont.load_default()
    color = (255, 255, 255, 255) if bg else ACCENT + (255,)
    d.text((size / 2, size / 2), "G", font=f, fill=color, anchor="mm")
    return img

def from_logo(path, size, pad=0.12):
    logo = Image.open(path).convert("RGBA")
    canvas = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    inner = int(size * (1 - 2 * pad))
    logo.thumbnail((inner, inner))
    canvas.paste(logo, ((size - logo.width) // 2, (size - logo.height) // 2), logo)
    return canvas

def save(img, name, white_bg=False):
    if white_bg:
        bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
        bg.alpha_composite(img)
        img = bg.convert("RGB")
    img.save(ASSETS / name)

src = sys.argv[2] if len(sys.argv) > 2 and sys.argv[1] == "--from-logo" else None
make = (lambda s, pad=0.0: from_logo(src, s, pad + 0.08)) if src else (lambda s, pad=0.0: mark(s, True, pad))
save(make(1024), "icon.png", white_bg=True)
save(make(1024, 0.2), "android-icon-foreground.png")
save(make(512), "logo.png")
save(make(400, 0.05), "splash-icon.png")
save(make(48), "favicon.png", white_bg=True)
for n in ["android-icon-background.png", "android-icon-monochrome.png"]:
    p = ASSETS / n
    if p.exists():
        p.unlink()
print("icons written to", ASSETS)
