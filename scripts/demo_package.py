"""Packs the demo web build (one bundle) into a single page for a private preview link.
Usage: python scripts/demo_package.py <expo dist folder> <output folder>"""
import os
import re
import shutil
import sys

dist, out = sys.argv[1], sys.argv[2]
html = open(os.path.join(dist, "index.html"), encoding="utf-8").read()
srcs = re.findall(r'<script src="([^"]+)"', html)
style = re.search(r'<style id="expo-reset">(.*?)</style>', html, re.S).group(1)
# The first loading screen (public/index.html), shown until the app's own one is ready.
loader_css = re.search(r'<style id="gohar-loader-css">(.*?)</style>', html, re.S)
loader_html = re.search(r'<!--loader-->(.*?)<!--/loader-->', html, re.S)
loader_css = loader_css.group(1) if loader_css else ""
loader_html = loader_html.group(1) if loader_html else ""

js = []
for s in srcs:
    code = open(os.path.join(dist, s.lstrip("/")), encoding="utf-8").read()
    # Fonts and images: load them from next to this page, wherever it is served.
    code = code.replace('"/assets/', 'window.__GB__+"assets/')
    code = code.replace("</script", "<\\/script")
    js.append(code)

shutil.rmtree(out, ignore_errors=True)
os.makedirs(out)
needed = set(re.findall(r'"assets/([^"]+)"', "".join(js)))
for rel in needed:
    for cand in [rel] + [rel.replace(".", f"@{n}x.", 1) for n in (2, 3)]:
        src = os.path.join(dist, "assets", cand)
        if os.path.exists(src):
            dst = os.path.join(out, "assets", cand)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy(src, dst)

page = f"""<meta charset="utf-8">
<title>Gohar AI Demo</title>
<meta name="description" content="Try the Gohar AI app with sample books.">
<style>{style}
html, body {{ height: 100%; margin: 0; background: #fff; }}
#demo-bar {{ position: fixed; top: env(safe-area-inset-top, 0px); left: 0; right: 0; height: 26px; z-index: 50; background: #FFF6E5; color: #7A4B00;
  font: 600 12px/26px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 8px; }}
#root {{ position: fixed; top: calc(26px + env(safe-area-inset-top, 0px)); left: 0; right: 0; bottom: 0; height: auto; }}
{loader_css}
</style>
<div id="demo-bar">Demo with sample books · answers come from the sample book, not the AI</div>
<div id="root"></div>
{loader_html}
<script>
// Where this page lives, so fonts and pictures load from next to it; then show the app's start screen.
window.__GB__ = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');
try {{ history.replaceState(null, '', '/'); }} catch (e) {{}}
</script>
""" + "\n".join(f"<script>\n{c}\n</script>" for c in js)
open(os.path.join(out, "index.html"), "w", encoding="utf-8").write(page)
size = os.path.getsize(os.path.join(out, "index.html"))
print(f"page {size // 1024} KB, {len(needed)} asset files")
for rel in sorted(needed):
    print("asset", rel)
