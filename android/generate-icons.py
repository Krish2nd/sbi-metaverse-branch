#!/usr/bin/env python3
"""Generate Android launcher icons from public/icons/icon-512.png.

Outputs legacy mipmap-* PNGs (every density) plus the padded foregrounds used
by the Android 8+ adaptive icons in res/mipmap-anydpi-v26/.

Requires Pillow:  pip install pillow
Run:              python3 android/generate-icons.py
"""
import os

from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "..", "public", "icons", "icon-512.png")
RES = os.path.join(ROOT, "app", "src", "main", "res")

# density -> legacy launcher size (px)
LEGACY = {
    "mdpi": 48,
    "hdpi": 72,
    "xhdpi": 96,
    "xxhdpi": 144,
    "xxxhdpi": 192,
}
# density -> adaptive foreground canvas (108dp)
ADAPTIVE = {
    "mdpi": 108,
    "hdpi": 162,
    "xhdpi": 216,
    "xxhdpi": 324,
    "xxxhdpi": 432,
}
FOREGROUND_FRACTION = 0.72  # subject centred inside the adaptive safe zone


def main() -> None:
    icon = Image.open(SRC).convert("RGB")

    for density, size in LEGACY.items():
        out_dir = os.path.join(RES, f"mipmap-{density}")
        os.makedirs(out_dir, exist_ok=True)
        icon.resize((size, size), Image.LANCZOS).save(os.path.join(out_dir, "ic_launcher.png"))
        icon.resize((size, size), Image.LANCZOS).save(os.path.join(out_dir, "ic_launcher_round.png"))

    for density, canvas_size in ADAPTIVE.items():
        out_dir = os.path.join(RES, f"mipmap-{density}")
        os.makedirs(out_dir, exist_ok=True)
        inner = int(canvas_size * FOREGROUND_FRACTION)
        scaled = icon.resize((inner, inner), Image.LANCZOS)
        foreground = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
        offset = (canvas_size - inner) // 2
        foreground.paste(scaled, (offset, offset))
        foreground.save(os.path.join(out_dir, "ic_launcher_foreground.png"))

    print("icons written under", RES)


if __name__ == "__main__":
    main()
