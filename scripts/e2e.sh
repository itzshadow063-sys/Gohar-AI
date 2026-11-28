#!/usr/bin/env bash
# Runs the end-to-end test: fresh local database with the demo books, local API
# (built-in fake model, no cost), web app build, then the browser test.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="${TMPDIR:-/tmp}/gohar-e2e"
mkdir -p "$TMP"
# Servers run in their own process group so everything they start is stopped at the end.
cleanup() {
  [[ -n "${API_PID:-}" ]] && kill -- -"$API_PID" 2>/dev/null || true
  [[ -n "${WEB_PID:-}" ]] && kill -- -"$WEB_PID" 2>/dev/null || true
  pkill -f "wrangler dev --config wrangler.local.jsonc --port ${API_PORT:-8788}" 2>/dev/null || true
}
trap cleanup EXIT
API_PORT=8788
WEB_PORT=8082
if curl -s -o /dev/null "http://127.0.0.1:$API_PORT/health" || curl -s -o /dev/null "http://127.0.0.1:$WEB_PORT/"; then
  echo "Port $API_PORT or $WEB_PORT is busy: stop the old test servers first." >&2
  exit 1
fi

cd "$ROOT/pipeline"
PY="${PYTHON:-$( [[ -x .venv/bin/python ]] && echo .venv/bin/python || echo python3 )}"
"$PY" gohar_books.py --out "$ROOT/api/.wrangler-seed" sql --input "$ROOT/api/fixtures" >/dev/null

cd "$ROOT/api"
rm -rf .wrangler/state
npx wrangler d1 migrations apply gohar-ai --local --config wrangler.local.jsonc >/dev/null 2>&1
npx wrangler d1 execute gohar-ai --local --config wrangler.local.jsonc --file .wrangler-seed/sql/all-books.sql >/dev/null 2>&1
# The test model's similarity scores are lower than the real one's. The one-time budget (default $0)
# pays for making the demo books searchable; with the test model it costs nothing real.
npx wrangler d1 execute gohar-ai --local --config wrangler.local.jsonc --command "INSERT OR REPLACE INTO config (key, value) VALUES ('search_low','0.1'), ('one_time_budget_usd','1')" >/dev/null 2>&1
setsid npx wrangler dev --config wrangler.local.jsonc --port $API_PORT --ip 127.0.0.1 >"$TMP/api.log" 2>&1 &
API_PID=$!
for i in $(seq 1 60); do curl -sf "http://127.0.0.1:$API_PORT/health" >/dev/null && break; sleep 1; done
for b in demo-c5-science demo-c5-urdu demo-c6-science-punjab demo-c6-science-federal; do
  curl -sf -X POST "http://127.0.0.1:$API_PORT/admin/embed" -H "authorization: Bearer dev-admin" -d "{\"bookId\":\"$b\"}" >/dev/null
done

cd "$ROOT/app"
if [[ "${SKIP_BUILD:-}" != "1" ]]; then
  EXPO_PUBLIC_API_URL=http://127.0.0.1:$API_PORT npx expo export --platform web --output-dir dist --clear >"$TMP/build.log" 2>&1
fi
setsid node "$ROOT/scripts/serve-web.mjs" $WEB_PORT >"$TMP/web.log" 2>&1 &
WEB_PID=$!
sleep 1

cd "$ROOT"
WEB_URL=http://127.0.0.1:$WEB_PORT node --test e2e/*.test.cjs
