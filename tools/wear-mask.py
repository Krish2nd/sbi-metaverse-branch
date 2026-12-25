"""Finds the cloth on the body texture of each person, so that clothes can take another colour while
skin, shirts, ties and shoes keep their own. Writes public/models/people/wear.webp (red: top,
green: trousers) and prints the brightness of each cloth for src/sbi/look.ts. Needs Pillow and numpy."""
import io, json, os, struct
import numpy as np
from PIL import Image, ImageFilter

here = os.path.dirname(__file__)
people = os.path.join(here, "../public/models/people")
SIZE = 256
# name, part of the texture for the top, for the trousers (left, top, right, bottom), and how far colours may differ
L, R = (0, .31), (.69, 1)
suit = dict(top=[(.3, 0, .7, .853), (0, .43, .31, .82), (.69, .43, 1, .82)], low=[(0, 0, .31, .43), (.69, 0, 1, .43)])
CAST = [
    ("Female_Adult_05.mid", [(.3, 0, .7, .83), (0, .25, 1, .55)], [(0, .55, .31, 1), (.69, .55, 1, 1)], .3),
    ("Female_Adult_09.mid", [(.31, 0, .69, .93), (0, .27, 1, .53)], [(0, .53, .31, 1), (.69, .53, 1, 1)], .17),
    ("Male_Adult_02.mid", [(.3, .05, .7, .86), (0, .43, .31, .84), (.69, .43, 1, .84)], suit["low"], .22),
    ("Male_Adult_04.mid", suit["top"], suit["low"], .13),
    ("Business_Female_02.mid", [(.3, 0, .7, .83), (0, .26, 1, .56)], [(0, .56, .31, 1), (.69, .56, 1, 1)], .2),
    ("Business_Female_04.mid", [(.3, 0, .7, .83), (0, .26, 1, .5)], [(0, .56, .31, 1), (.69, .56, 1, 1)], .2),
    ("Male_Adult_08.mid", [(.3, 0, .7, .9), (0, .43, .31, .74), (.69, .43, 1, .74)], suit["low"], .2),
    ("Business_Male_02.high", suit["top"], suit["low"], .16),
    ("Business_Male_03.mid", suit["top"], suit["low"], .14),
    ("Business_Male_05.mid", suit["top"], suit["low"], .14),
    ("Business_Male_06.mid", [(.3, 0, .7, .86), (0, .43, .31, .84), (.69, .43, 1, .84)], suit["low"], .2),
    ("Business_Female_01.high", [(.3, 0, .7, .83), (0, .26, 1, .56)], [(0, .56, .31, 1), (.69, .56, 1, 1)], .2),
    ("Security_Female_01.mid", suit["top"], suit["low"], .18),
    ("Security_Male_01.mid", suit["top"], suit["low"], .18),
]
sheet = Image.new("RGB", (SIZE * 4, SIZE * 4))
for i, (name, top, low, far) in enumerate(CAST):
    d = open(f"{people}/{name}.glb", "rb").read()
    n = struct.unpack("<I", d[12:16])[0]
    j, b = json.loads(d[20:20 + n]), d[28 + n:]
    v = j["bufferViews"][next(x for x in j["images"] if x["name"].endswith("body_color"))["bufferView"]]
    o = v.get("byteOffset", 0)
    im = Image.open(io.BytesIO(b[o:o + v["byteLength"]])).convert("RGB").resize((1024, 1024))
    a = np.asarray(im).astype(float) / 255
    soft = np.asarray(im.filter(ImageFilter.GaussianBlur(3))).astype(float) / 255
    out, refs = [], []
    for boxes in (top, low):
        inside = np.zeros((1024, 1024), bool)
        for x0, y0, x1, y1 in boxes:
            inside[int(y0 * 1024):int(y1 * 1024), int(x0 * 1024):int(x1 * 1024)] = True
        lit = inside & (soft.max(-1) > .035)
        ref = np.median(soft[lit], 0)
        diff = soft - ref
        # A fold changes the brightness. A different colour changes the hue as well, and counts more.
        light = diff.mean(-1)
        hue = np.abs(diff - light[..., None]).max(-1)
        dist = np.maximum(np.abs(light) * np.where(light < 0, .55, 1), hue * 2.2)
        w = np.clip((far * 1.25 - dist) / (far * .4), 0, 1) * inside
        lin = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
        refs.append(round(float((lin @ [.2126, .7152, .0722])[w > .9].mean()), 4))
        out.append(np.asarray(Image.fromarray((w * 255).astype("uint8")).filter(ImageFilter.MedianFilter(9)).filter(ImageFilter.GaussianBlur(1.5)).resize((SIZE, SIZE), Image.BOX)))
    sheet.paste(Image.fromarray(np.dstack([*out, np.zeros((SIZE, SIZE), "uint8")])), (i % 4 * SIZE, i // 4 * SIZE))
    print(i, name, refs)
f = f"{people}/wear.webp"
sheet.save(f, quality=70, method=6)
print(os.path.getsize(f))
