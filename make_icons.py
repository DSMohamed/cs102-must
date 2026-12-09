"""Build the app icons from icon-src.b64 (base64 of the source artwork)."""
import base64
import io

from PIL import Image

raw = base64.b64decode(open("icon-src.b64", "rb").read())
im = Image.open(io.BytesIO(raw)).convert("RGB")
w, h = im.size
side = min(w, h)
left = (w - side) // 2
top = (h - side) // 2
im = im.crop((left, top, left + side, top + side))

for size, name in ((512, "icon-512.png"), (192, "icon-192.png"), (180, "icon-180.png")):
    im.resize((size, size), Image.LANCZOS).save(name, optimize=True)
    print("wrote", name)
