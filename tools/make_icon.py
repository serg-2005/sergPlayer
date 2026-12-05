"""Generates the sergPlayer launcher icons from the owner's artwork.

    python tools/make_icon.py
    # writes app/public/{app-icon-film,app-icon-film-large,app-icon-film-xl}.png

The source is `tools/icon-source.png`: the bottom-left icon of the supplied
sheet (film reel + play + timeline), already cropped with transparent corners.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "tools" / "icon-source.png"
TARGET = ROOT / "app" / "public"
SIZES = {"app-icon-film": 117, "app-icon-film-large": 130, "app-icon-film-xl": 192}


def main() -> None:
    source = Image.open(SOURCE).convert("RGBA")
    # A little transparent padding keeps the rounded edge off the launcher crop.
    side = round(max(source.size) * 1.04)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(source, ((side - source.width) // 2, (side - source.height) // 2))
    TARGET.mkdir(parents=True, exist_ok=True)
    for name, size in SIZES.items():
        canvas.resize((size, size), Image.LANCZOS).save(TARGET / f"{name}.png", optimize=True)
        print(f"{name}.png  {size}x{size}")


if __name__ == "__main__":
    main()
