#!/usr/bin/env bash
# Builds a DEMO of the real app that runs fully inside one page with the sample books
# (no server, no AI, no cost). Output: app/dist-demo/ (index.html + assets/).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap '[[ -n "${KEEP_TMP:-}" ]] || rm -rf "$TMP"' EXIT
echo "build folder: $TMP"
PY="${PYTHON:-$( [[ -x "$ROOT/pipeline/.venv/bin/python" ]] && echo "$ROOT/pipeline/.venv/bin/python" || echo python3 )}"

tar -C "$ROOT/app" --exclude=./node_modules --exclude=./dist --exclude=./dist-demo --exclude=./.expo -cf - . | tar -C "$TMP" -xf -
ln -s "$ROOT/app/node_modules" "$TMP/node_modules"

# The server's own rules, used by the demo engine.
mkdir -p "$TMP/src/demo/server"
cp "$ROOT"/api/src/text/{normalize,pageq,safety,smalltalk,followup}.ts "$TMP/src/demo/server/"
cp "$ROOT/api/src/chat/replies.ts" "$TMP/src/demo/server/replies.ts"
cp "$ROOT/app/demo/engine.ts" "$TMP/src/demo/engine.ts"
cp "$ROOT/api/fixtures/demo-books.json" "$TMP/src/demo/demo-books.json"
cp "$ROOT/app/demo/api.demo.ts" "$TMP/src/lib/api.ts"
# Small-talk list from the database seed, so the demo uses the same phrases.
"$PY" - "$ROOT/api/migrations/0002_seed.sql" "$TMP/src/demo/smalltalk.json" <<'PYEOF'
import json, re, sys
sql = open(sys.argv[1], encoding="utf-8").read()
pat_block = sql[sql.index("INSERT INTO smalltalk_patterns"):sql.index("INSERT INTO smalltalk_replies")]
rep_block = sql[sql.index("INSERT INTO smalltalk_replies"):]
unq = lambda s: s.replace("''", "'")
patterns = {unq(a): b for a, b in re.findall(r"\('((?:[^']|'')*)','(\w+)'\)", pat_block)}
replies = [{"intent": a, "lang": b, "reply": unq(c)} for a, b, c in re.findall(r"\('(\w+)','(\w+)','((?:[^']|'')*)'\)", rep_block)]
json.dump({"patterns": patterns, "replies": replies}, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False)
print(len(patterns), "patterns,", len(replies), "replies")
PYEOF

# One bundle (no separate route files) so it fits in a single page.
node -e '
const fs=require("fs"); const p=process.argv[1]; const j=JSON.parse(fs.readFileSync(p,"utf8"));
j.expo.plugins=j.expo.plugins.map(x=>Array.isArray(x)&&x[0]==="expo-router"?["expo-router",{...x[1],asyncRoutes:false}]:x);
fs.writeFileSync(p,JSON.stringify(j,null,2));' "$TMP/app.json"

cd "$TMP"
EXPO_PUBLIC_API_URL=demo npx expo export --platform web --output-dir dist --clear >"$TMP/export.log" 2>&1 || { tail -30 "$TMP/export.log"; exit 1; }
"$PY" "$ROOT/scripts/subset_icons.py" "$TMP/dist"
"$PY" "$ROOT/scripts/demo_package.py" "$TMP/dist" "$ROOT/app/dist-demo"
