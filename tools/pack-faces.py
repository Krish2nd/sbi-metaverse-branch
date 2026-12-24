"""Packs the portraits from bake-faces.cjs into public/models/people/faces.webp, one row. Needs Pillow."""
import os, sys
from PIL import Image
W, H, N = 144, 176, 11
sheet = Image.new("RGBA", (W * N, H))
for i in range(N):
    sheet.paste(Image.open(f"{sys.argv[1]}/{i}.png").convert("RGBA").resize((W, H), Image.LANCZOS), (i * W, 0))
out = os.path.join(os.path.dirname(__file__), "../public/models/people/faces.webp")
sheet.save(out, quality=82, method=6)
print(os.path.getsize(out))
