import pathlib
import subprocess
import sys
import urllib.parse

from PIL import Image, ImageDraw

OUT = pathlib.Path(r"C:\Users\rishu\AppData\Local\Temp\yr-cand")
OUT.mkdir(exist_ok=True)

titles = [t for t in sys.argv[1:]]
cells = []
for title in titles:
    name = title.replace("File:", "")
    url = "https://commons.wikimedia.org/wiki/Special:FilePath/" + urllib.parse.quote(name) + "?width=700"
    safe = "".join(c if c.isalnum() else "_" for c in name)[-90:] + ".jpg"
    dest = OUT / safe
    if not dest.exists() or dest.stat().st_size < 1000:
        subprocess.run(["curl.exe", "-sSL", "-m", "60", "-A", "YardRelayResearch/1.0", "-o", str(dest), url])
    try:
        im = Image.open(dest).convert("RGB")
    except Exception as exc:
        print("skip", name, exc)
        continue
    im.thumbnail((480, 360))
    cells.append((len(cells) + 1, name, im))
    print(len(cells), name, dest)

cols = 3
rows = (len(cells) + cols - 1) // cols
sheet = Image.new("RGB", (cols * 490, rows * 392), "white")
d = ImageDraw.Draw(sheet)
for i, (n, name, im) in enumerate(cells):
    x, y = (i % cols) * 490 + 5, (i // cols) * 392 + 5
    sheet.paste(im, (x, y))
    d.rectangle([x, y, x + 34, y + 26], fill="black")
    d.text((x + 8, y + 6), str(n), fill="white")
sheet.save(OUT / "sheet.jpg", quality=85)
print("sheet", OUT / "sheet.jpg")
