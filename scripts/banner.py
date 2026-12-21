"""生成 Marketplace 横幅图（不打包进 VSIX，仅用于市场页手动上传）。"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

W, H = 1280, 800
BG = (17, 24, 43)
img = Image.new('RGB', (W, H), BG)
d = ImageDraw.Draw(img)

d.ellipse([900, -260, 1500, 340], fill=(24, 34, 60))
d.ellipse([-300, 420, 380, 1100], fill=(19, 42, 40))

BARS = [(96, 336, 66, 148, (94, 152, 226)),
        (176, 264, 66, 220, (86, 190, 116)),
        (256, 304, 66, 180, (226, 141, 74))]
for x, y, w, h, color in BARS:
    d.rounded_rectangle([x, y, x + w, y + h], radius=16, fill=color)

REG = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
BOLD = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'


def font(size, bold=False):
    path = BOLD if bold else REG
    if Path(path).exists():
        try:
            return ImageFont.truetype(path, size)
        except Exception:
            pass
    return ImageFont.load_default()


f_title = font(76, bold=True)
f_sub = font(29)
f_label = font(26)
f_value = font(30, bold=True)

d.text((330, 190), 'AI Quota Panel', font=f_title, fill=(245, 247, 250))
d.text((336, 298), '火山引擎 · MiniMax · Kimi · DeepSeek · 硅基流动 · OpenRouter',
       font=f_sub, fill=(150, 166, 190))

TRACK = (44, 54, 74)
BAR_W = 250

# 第一行：近 5 小时 99.9%
y0 = 352
d.rounded_rectangle([336, y0, 336 + BAR_W, y0 + 10], radius=5, fill=(226, 141, 74))
d.rounded_rectangle([336 + BAR_W, y0, 336 + 2 * BAR_W, y0 + 10], radius=5, fill=TRACK)
d.text((336, y0 + 20), '近 5 小时', font=f_label, fill=(178, 190, 208))
d.text((336 + 2 * BAR_W - 96, y0 + 16), '99.9%', font=f_value, fill=(240, 148, 84))

# 第二行：本周 28.5%
y1 = 428
d.rounded_rectangle([336, y1, 336 + 70, y1 + 10], radius=5, fill=(86, 190, 116))
d.rounded_rectangle([336 + 70, y1, 336 + BAR_W, y1 + 10], radius=5, fill=TRACK)
d.text((336, y1 + 20), '本周', font=f_label, fill=(178, 190, 208))
d.text((336 + BAR_W - 96, y1 + 16), '28.5%', font=f_value, fill=(86, 190, 116))

out = Path(__file__).resolve().parents[1] / 'media' / 'banner.png'
img.save(out)
print(out, out.stat().st_size)
