"""Build the per-size dumpster photos from CC0 Wikimedia Commons files.

Boxes are (x0, y0, x1, y1) pixels on the 1280-wide download, covering a company label
so the phone number cannot be read.
"""
import pathlib
import subprocess
import urllib.parse

from PIL import Image

OUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "assets" / "images"
TMP = pathlib.Path(r"C:\Users\rishu\AppData\Local\Temp\yr-cand")

JOBS = [
    (
        "dumpster-size-3.jpg",
        "Blue dumpster in the alley behind Capitol Hill Presbyterian Church 1.jpg",
        [],
    ),
    (
        "dumpster-size-12.jpg",
        "Dumpster for building repairs outside of Washington National Cathedral 2.jpg",
        [(400, 270, 610, 450), (620, 275, 790, 460)],
    ),
    (
        "dumpster-size-40.jpg",
        "Dumpster for building repairs outside of Washington National Cathedral 1.jpg",
        [(330, 445, 420, 545), (860, 445, 970, 560)],
    ),
    (
        "dumpster-size-lowboy.jpg",
        "Dumpster for building repairs outside of Washington National Cathedral 3.jpg",
        [(320, 355, 450, 470), (475, 370, 600, 500)],
    ),
]


def fetch(name):
    url = "https://commons.wikimedia.org/wiki/Special:FilePath/" + urllib.parse.quote(name) + "?width=1280"
    dest = TMP / ("full_" + "".join(c if c.isalnum() else "_" for c in name)[-80:] + ".jpg")
    subprocess.run(["curl.exe", "-sSL", "-m", "90", "-A", "YardRelayResearch/1.0", "-o", str(dest), url], check=True)
    return dest


def pixelate(im, box):
    x0, y0, x1, y1 = (int(box[0]), int(box[1]), int(box[2]), int(box[3]))
    crop = im.crop((x0, y0, x1, y1))
    small = crop.resize((max(1, (x1 - x0) // 14), max(1, (y1 - y0) // 14)), Image.BILINEAR)
    im.paste(small.resize(crop.size, Image.NEAREST), (x0, y0))


for out_name, source, boxes in JOBS:
    path = fetch(source)
    im = Image.open(path).convert("RGB")
    for box in boxes:
        pixelate(im, box)
    im.thumbnail((1200, 900))
    dest = OUT / out_name
    im.save(dest, "JPEG", quality=82, optimize=True)
    print(out_name, im.size, dest.stat().st_size)
