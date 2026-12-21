"""生成市场图标：深蓝圆角底 + 三色柱状图，四角透明。"""
from pathlib import Path
from PIL import Image, ImageDraw

MEDIA = Path(__file__).resolve().parents[1] / 'media'

BG = (30, 35, 51)
BARS = [(94, 152, 226), (86, 190, 116), (226, 141, 74)]

SCALE = 4
PAD = 12
CORNER = 24

# 128 基准坐标：(x, 底边, 宽, 高)
BAR_LAYOUT = [
    (32, 100, 17, 30),
    (57, 100, 17, 56),
    (82, 100, 15, 22),
]


def draw(size):
    s = size * SCALE
    pad = PAD * SCALE
    corner = CORNER * SCALE

    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([pad, pad, s - pad - 1, s - pad - 1],
                        radius=corner, fill=BG + (255,))

    k = s / 128
    for (x, base, w, h), color in zip(BAR_LAYOUT, BARS):
        sx, sy = x * k, (base - h) * k
        sw, sh = w * k, h * k
        d.rounded_rectangle([sx, sy, sx + sw, sy + sh],
                            radius=4 * k, fill=color + (255,))

    return img.resize((size, size), Image.LANCZOS)


for name, size in [('icon.png', 128), ('icon@2x.png', 256)]:
    out = MEDIA / name
    img = draw(size)
    img.save(out)
    print(out, out.stat().st_size)
