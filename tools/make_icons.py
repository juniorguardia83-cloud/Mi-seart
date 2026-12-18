"""Genera el icono de Mi Seart (burbuja de chat con destello) en todos los tamaños de Android."""
import os, math
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), '..', 'android-res')
S = 1024  # lienzo maestro

def gradient(size, c1, c2):
    img = Image.new('RGB', (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * size - 2)
            px[x, y] = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))
    return img

def sparkle(d, cx, cy, r, fill, pinch=0.18):
    pts = []
    for i in range(8):
        a = math.pi / 4 * i - math.pi / 2
        rad = r if i % 2 == 0 else r * pinch
        pts.append((cx + rad * math.cos(a), cy + rad * math.sin(a)))
    d.polygon(pts, fill=fill)

def art(full_bleed):
    """Dibujo completo a 1024px. full_bleed=True rellena todo el cuadrado (para capa adaptable)."""
    bg = gradient(S, (46, 16, 112), (20, 184, 176))
    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    k = 4  # supermuestreo
    big = Image.new('RGBA', (S * k // 2, S * k // 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(big)
    u = S * k // 2 / 1024.0
    # burbuja (dentro de la zona segura central ~ 62%)
    x0, y0, x1, y1 = 262, 290, 762, 668
    sh = Image.new('RGBA', big.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.rounded_rectangle([x0 * u, (y0 + 18) * u, x1 * u, (y1 + 18) * u], radius=120 * u, fill=(10, 5, 40, 120))
    sd.polygon([(400 * u, (y1 - 20 + 18) * u), (330 * u, (y1 + 110 + 18) * u), (520 * u, (y1 - 20 + 18) * u)], fill=(10, 5, 40, 120))
    sh = sh.filter(ImageFilter.GaussianBlur(14 * u))
    big = Image.alpha_composite(big, sh)
    d = ImageDraw.Draw(big)
    d.rounded_rectangle([x0 * u, y0 * u, x1 * u, y1 * u], radius=120 * u, fill=(255, 255, 255, 255))
    d.polygon([(400 * u, (y1 - 30) * u), (322 * u, (y1 + 110) * u), (540 * u, (y1 - 30) * u)], fill=(255, 255, 255, 255))
    # destello grande + pequeño en degradado violeta
    sparkle(d, 512 * u, 478 * u, 130 * u, (124, 58, 237, 255))
    sparkle(d, 640 * u, 380 * u, 48 * u, (20, 184, 176, 255))
    sparkle(d, 395 * u, 560 * u, 34 * u, (20, 184, 176, 255))
    big = big.resize((S, S), Image.LANCZOS)
    layer = Image.alpha_composite(layer, big)
    base = bg.convert('RGBA')
    if full_bleed:
        return Image.alpha_composite(base, layer)
    # icono clásico: cuadrado redondeado
    mask = Image.new('L', (S * 2, S * 2), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S * 2 - 1, S * 2 - 1], radius=int(S * 2 * 0.22), fill=255)
    mask = mask.resize((S, S), Image.LANCZOS)
    out = Image.alpha_composite(base, layer)
    out.putalpha(mask)
    return out

def circle(img):
    m = Image.new('L', (S * 2, S * 2), 0)
    ImageDraw.Draw(m).ellipse([0, 0, S * 2 - 1, S * 2 - 1], fill=255)
    m = m.resize((S, S), Image.LANCZOS)
    o = img.copy(); o.putalpha(m); return o

legacy = art(False)
fg = art(True)
legacy_round = circle(art(True))

densities = {'mdpi': (48, 108), 'hdpi': (72, 162), 'xhdpi': (96, 216), 'xxhdpi': (144, 324), 'xxxhdpi': (192, 432)}
for name, (ic, fgs) in densities.items():
    d = os.path.join(OUT, f'mipmap-{name}')
    os.makedirs(d, exist_ok=True)
    legacy.resize((ic, ic), Image.LANCZOS).save(os.path.join(d, 'ic_launcher.png'))
    legacy_round.resize((ic, ic), Image.LANCZOS).save(os.path.join(d, 'ic_launcher_round.png'))
    fg.resize((fgs, fgs), Image.LANCZOS).save(os.path.join(d, 'ic_launcher_foreground.png'))

os.makedirs(os.path.join(OUT, 'values'), exist_ok=True)
open(os.path.join(OUT, 'values', 'ic_launcher_background.xml'), 'w').write(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#2E1070</color>\n</resources>\n')
legacy.save(os.path.join(OUT, 'icon-preview.png'))
print('iconos listos')
