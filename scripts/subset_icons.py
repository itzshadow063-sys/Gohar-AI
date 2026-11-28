"""After `expo export --platform web`: shrink the Ionicons font in app/dist to only the
icons the app uses (about 390 KB -> a few KB). Run: python scripts/subset_icons.py"""
import glob
import json
import os
import re
import sys

from fontTools import subset

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, "app")
glyphs = json.load(open(os.path.join(APP, "node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json")))

names = set()
for path in glob.glob(os.path.join(APP, "src", "**", "*.ts*"), recursive=True):
    src = open(path, encoding="utf-8").read()
    for m in re.finditer(r"['\"]([a-z0-9]+(?:-[a-z0-9]+)*)['\"]", src):
        if m.group(1) in glyphs:
            names.add(m.group(1))
codes = sorted({glyphs[n] for n in names})
dist = sys.argv[1] if len(sys.argv) > 1 else os.path.join(APP, "dist")
fonts = glob.glob(os.path.join(dist, "**", "Ionicons*.ttf"), recursive=True)
if not fonts:
    sys.exit("No Ionicons font in app/dist. Run the web export first.")
for f in fonts:
    before = os.path.getsize(f)
    opts = subset.Options()
    opts.layout_features = []
    opts.notdef_outline = True
    font = subset.load_font(f, opts)
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=codes)
    sub.subset(font)
    subset.save_font(font, f, opts)
    print(f"{os.path.basename(f)}: {before // 1024} KB -> {os.path.getsize(f) // 1024} KB ({len(codes)} icons)")
