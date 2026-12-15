"""Book cover pictures for the book selection cards.

Usage: python scripts/covers.py <mapping.json>
  mapping.json: {"c1-english": "/path/to/photo.jpg", ...}  (book id -> picture)

Each picture is shrunk to 360 px wide (JPEG, quality 82) into app/assets/covers/<id>.jpg,
and app/src/lib/covers.ts is rewritten to list every cover in that folder.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "app" / "assets" / "covers"
TS = ROOT / "app" / "src" / "lib" / "covers.ts"
WIDTH = 360


def shrink(src: Path, dst: Path) -> None:
    im = ImageOps.exif_transpose(Image.open(src)).convert("RGB")
    if im.width > WIDTH:
        im = im.resize((WIDTH, round(im.height * WIDTH / im.width)), Image.LANCZOS)
    im.save(dst, "JPEG", quality=82, optimize=True, progressive=True)


def write_ts() -> None:
    ids = sorted(p.stem for p in OUT.glob("*.jpg"))
    lines = "".join(f"  '{i}': require('../../assets/covers/{i}.jpg'),\n" for i in ids)
    TS.write_text(
        "import type { ImageSourcePropType } from 'react-native';\n\n"
        "/**\n * Book cover pictures, by book id (assets/covers/<id>.jpg).\n"
        " * Written by scripts/covers.py from the owner's cover photos: do not edit by hand.\n */\n"
        f"const COVERS: Record<string, ImageSourcePropType> = {{\n{lines}}};\n\n"
        "export function bookCover(bookId: string | undefined): ImageSourcePropType | undefined {\n"
        "  return bookId ? COVERS[bookId] : undefined;\n}\n",
        encoding="utf-8",
    )


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    mapping = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    for book_id, src in mapping.items():
        shrink(Path(src), OUT / f"{book_id}.jpg")
        print(book_id, (OUT / f"{book_id}.jpg").stat().st_size // 1024, "KB")
    write_ts()


if __name__ == "__main__":
    main()
