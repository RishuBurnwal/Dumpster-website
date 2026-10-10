"""Generate the site's static background tile.

A repeating, very low-contrast industrial pattern (diamond plate / container ribs) that sits behind the
page. It is drawn here rather than checked in as a photo so it tiles seamlessly at any zoom and the
contrast can be tuned in one place.

Run:  python -X utf8 tools/site/make_background.py
Output: public/site-background.png
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[2] / "public" / "site-background.png"

# Brand palette (matches src/styles.css):
#   primary  = oklch(0.64 0.19 43)  -> warm orange  ~ (222, 110, 44)
#   background = oklch(0.985 0.003 85) -> warm off-white ~ (252, 250, 246)
TILE = 72
INK = (222, 110, 44)
BASE = (252, 250, 246)


def main() -> int:
    img = Image.new("RGB", (TILE, TILE), BASE)
    draw = ImageDraw.Draw(img)

    # Faint diagonal ribbing, like the pressed pattern on a steel container wall.
    for x in range(-TILE, TILE * 2, 18):
        draw.line([(x, 0), (x + TILE, TILE)], fill=(247, 243, 236), width=6)

    # A single accent hairline per tile keeps it from reading as a flat grey wash.
    draw.line([(0, TILE - 1), (TILE, TILE - 1)], fill=(240, 232, 221), width=1)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    img.save(OUT, "PNG", optimize=True)
    print(f"wrote {OUT.relative_to(OUT.parents[2])}  {TILE}x{TILE}  {OUT.stat().st_size} bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
