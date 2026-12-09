"""Rebuild the small IVS web font with fontTools installed."""
from pathlib import Path
from hashlib import sha256
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen

docs = Path(__file__).resolve().parents[1] / "docs"
source = docs / "fonts/ipa.ttf"
assert sha256(source.read_bytes()).hexdigest() == "a3e84f495f3c388db7a1473bf1985c1c076d0c814100f10a027ca6853eb1e8cb"
original = TTFont(source, recalcTimestamp=False)
font = TTFont(source, recalcTimestamp=False)
options = subset.Options()
options.name_IDs = ["*"]
options.name_languages = ["*"]
options.recalc_timestamp = False
collector = subset.Subsetter(options)
collector.populate(unicodes={0x51F6, 0xE0102})
collector.subset(font)
for record in font["name"].names:
    if record.nameID in (1, 3, 4, 6, 16, 18, 21):
        name = "ErjianVariation" if record.nameID == 6 else "Erjian Variation"
        record.string = name.encode(record.getEncoding())
font["name"].setName(
    "2026-12-05 subset for U+51F6 and U+E0102. Original font retained in ipa.ttf for replacement. License and instructions in ../font-licenses/variation-notice.txt.",
    10, 3, 1, 1033,
)
font.flavor = "woff"
target = docs / "fonts/you-ivs.woff"
font.save(target)
restored = TTFont(target)

def variants(face):
    return [(cp, name) for table in face["cmap"].tables
            for cp, name in getattr(table, "uvsDict", {}).get(0xE0102, [])
            if cp == 0x51F6]

def drawing(face, name):
    glyphs = face.getGlyphSet()
    pen = DecomposingRecordingPen(glyphs)
    glyphs[name].draw(pen)
    return pen.value

assert len(variants(original)) == len(variants(restored)) == 1
names = [
    (original.getBestCmap()[0x51F6], restored.getBestCmap()[0x51F6]),
    (variants(original)[0][1], variants(restored)[0][1]),
]
for before, after in names:
    assert drawing(original, before) == drawing(restored, after)
    assert original["hmtx"][before] == restored["hmtx"][after]
print(target.name, target.stat().st_size, sha256(target.read_bytes()).hexdigest())
