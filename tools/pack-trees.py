"""Packs the photographs from bake-trees.cjs into one picture. Needs Pillow and numpy."""
import os, sys
import numpy as np
from PIL import Image, ImageFilter

TILE, SIDES, HEIGHTS, KINDS = 192, 8, 3, 4
src = sys.argv[1]
sheet = Image.new("RGBA", (TILE * SIDES, TILE * HEIGHTS * KINDS))
for k in range(KINDS):
    for h in range(HEIGHTS):
        for a in range(SIDES):
            im = np.asarray(Image.open(f"{src}/{k}-{h}-{a}.png").convert("RGBA")).astype(float) / 255
            n = im.shape[0] // TILE
            al = im[..., 3:]
            small = lambda x: x.reshape(TILE, n, TILE, n, -1).mean((1, 3))
            alpha = small(al)[..., 0]
            rgb = small(im[..., :3] * al) / np.maximum(alpha[..., None], 1e-3)
            # Colour runs on under the clear parts, so that edges do not turn dark when it is scaled down
            fill, w = rgb * (alpha[..., None] > 0.3), (alpha > 0.3).astype(float)
            for r in (1, 2, 4, 8, 20, 60):
                blur = lambda x: np.asarray(Image.fromarray((x * 255).clip(0, 255).astype("uint8")).filter(ImageFilter.GaussianBlur(r))) / 255
                W = blur(w)
                put = (W > 0.03) & (w < 0.5)
                for c in range(3):
                    fill[..., c] = np.where(put, blur(fill[..., c]) / np.maximum(W, 0.03), fill[..., c])
                w = np.where(put, 1, w)
            tile = np.dstack([np.where(alpha[..., None] > 0.3, rgb, fill).clip(0, 1), np.clip(alpha * 1.25, 0, 1)])
            sheet.paste(Image.fromarray((tile * 255).astype("uint8"), "RGBA"), (a * TILE, (k * HEIGHTS + h) * TILE))
out = os.path.join(os.path.dirname(__file__), "../public/models/street/far-trees.webp")
sheet.save(out, quality=78, alpha_quality=80, method=6, exact=True)
print(os.path.getsize(out), sheet.size)
