# usage: python3 -I montage.py <prefix> <tag> <cols> <rows> <scale>
# assemble <prefix>-<tag>-fNN.png en planches <prefix>-<tag>-sb-K.png
import sys, glob
from PIL import Image
pre, tag, cols, rows, sc = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), float(sys.argv[5])
fs = sorted(glob.glob(f"{pre}-{tag}-f[0-9][0-9].png"))
per = cols * rows; gap = 12
for k in range(0, len(fs), per):
    ims = [Image.open(f).convert("RGB") for f in fs[k:k + per]]
    w, h = int(ims[0].width * sc), int(ims[0].height * sc)
    n = len(ims); r = (n + cols - 1) // cols
    sheet = Image.new("RGB", (cols * w + (cols - 1) * gap, r * h + (r - 1) * gap), (120, 120, 120))
    for i, im in enumerate(ims):
        sheet.paste(im.resize((w, h), Image.LANCZOS), ((i % cols) * (w + gap), (i // cols) * (h + gap)))
    out = f"{pre}-{tag}-sb-{k // per}.png"; sheet.save(out); print(out, sheet.size)
