"""Rebuild a Jian Yi Meng face from the editable outlines and the shipped metric tables."""
from argparse import ArgumentParser
from array import array
from pathlib import Path
import json

from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("face", choices=("erjian-jian-yi-meng-source-characters.ttf", "erjian-jian-yi-meng-original-slots.ttf"))
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    docs = Path(__file__).resolve().parents[1] / "docs"
    source = json.loads((docs / "font-licenses/jian-yi-meng-ipa-outlines.json").read_text(encoding="utf8"))["files"][args.face]
    with TTFont(docs / "fonts" / args.face, recalcTimestamp=False) as font:
        assert font["head"].unitsPerEm == source["unitsPerEm"]
        for item in source["glyphs"]:
            name = font.getBestCmap()[item["codepoint"]]
            assert name == item["name"]
            glyph = font["glyf"][name]
            glyph.coordinates = GlyphCoordinates(item["coordinates"])
            glyph.endPtsOfContours = item["endOfContours"]
            glyph.flags = array("B", item["flags"])
            glyph.numberOfContours = len(glyph.endPtsOfContours)
            font["hmtx"][name] = item["advance"], item["leftSideBearing"]
        font.save(args.output)


if __name__ == "__main__":
    main()
