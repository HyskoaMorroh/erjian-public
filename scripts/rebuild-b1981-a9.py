"""Rebuild an Erjian B1981 or A9 font from its editable outlines."""
from argparse import ArgumentParser
from array import array
from pathlib import Path
import json
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates


def main():
    docs = Path(__file__).resolve().parents[1] / "docs"
    sources = json.loads((docs / "font-licenses/b1981-a9-outlines.json").read_text(encoding="utf8"))["files"]
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("face", choices=tuple(sources))
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    with TTFont(docs / "fonts" / args.face, recalcTimestamp=False) as font:
        for item in sources[args.face]["glyphs"]:
            name = font.getBestCmap()[item["codepoint"]]
            glyph = font["glyf"][name]
            glyph.coordinates = GlyphCoordinates(item["coordinates"])
            glyph.endPtsOfContours = item["endOfContours"]
            glyph.flags = array("B", item["flags"])
            glyph.numberOfContours = len(glyph.endPtsOfContours)
            font["hmtx"][name] = item["advance"], item["leftSideBearing"]
        font.save(args.output)


if __name__ == "__main__":
    main()
