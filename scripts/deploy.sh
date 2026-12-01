#!/usr/bin/env bash
# Deploys Gohar AI to Cloudflare: database, secrets, API, web app and download page.
# Safe to run again: it only creates what is missing.
#
# Needs: a Cloudflare API token in CLOUDFLARE_API_TOKEN (or one provided by the environment).
#        Works on the FREE Workers plan: no card, no subscription.
# Optional: AI_GATEWAY_ID=gohar-ai  sends AI calls through that AI Gateway, so they are paid
#        from the prepaid AI credits once the free daily amount is used. Create the gateway and
#        load the credits in the Cloudflare dashboard first. Without it, AI uses only the free
#        daily amount, and students see the "daily limit" message when that runs out.
# Never prints secrets. The admin token is written to secrets/admin-token.txt (not in git).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
API="$ROOT/api"
APP="$ROOT/app"
SECRETS="$ROOT/secrets"
PAGES_PROJECT="${PAGES_PROJECT:-gohar-ai}"
mkdir -p "$SECRETS"
chmod 700 "$SECRETS"
cd "$API"
W="npx wrangler"

step() { printf '\n== %s\n' "$*"; }

step "Checking the Cloudflare login"
$W whoami >/dev/null || { echo "Cloudflare login failed. Add the API token first."; exit 1; }

step "Database (D1)"
DB_ID=$($W d1 list --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const l=JSON.parse(s);const d=l.find(x=>x.name==="gohar-ai");process.stdout.write(d?(d.uuid||d.database_id||""):"")})')
if [[ -z "$DB_ID" ]]; then
  $W d1 create gohar-ai --location apac >/dev/null
  DB_ID=$($W d1 list --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const d=JSON.parse(s).find(x=>x.name==="gohar-ai");process.stdout.write(d.uuid||d.database_id)})')
  echo "created gohar-ai"
fi
node -e '
const fs=require("fs");const p="wrangler.jsonc";let s=fs.readFileSync(p,"utf8");
s=s.replace(/"database_id": "[^"]*"/, `"database_id": "${process.argv[1]}"`);fs.writeFileSync(p,s);' "$DB_ID"
$W d1 migrations apply gohar-ai --remote

step "AI credits (AI Gateway)"
if [[ -n "${AI_GATEWAY_ID:-}" ]]; then
  [[ "$AI_GATEWAY_ID" =~ ^[a-z0-9][a-z0-9-]{0,63}$ ]] || { echo "AI_GATEWAY_ID must be the gateway name: lowercase letters, digits and dashes."; exit 1; }
  $W d1 execute gohar-ai --remote --command "INSERT OR REPLACE INTO config (key, value) VALUES ('ai_gateway_id', '\"$AI_GATEWAY_ID\"')" >/dev/null
  echo "AI calls go through the AI Gateway \"$AI_GATEWAY_ID\" (prepaid credits)."
else
  echo "No AI Gateway set: AI uses Cloudflare's free daily amount only."
fi

step "Deploying the API (first time it starts without secrets for a few seconds)"
$W deploy | tee "$SECRETS/deploy.log" | grep -E "https://|Uploaded|Deployed" || true
API_URL=$(grep -oE "https://[a-z0-9.-]+\.workers\.dev" "$SECRETS/deploy.log" | head -1)
[[ -n "$API_URL" ]] || { echo "Could not read the API address from the deploy output."; exit 1; }
step "Secrets"
EXISTING=$($W secret list 2>/dev/null || echo "[]")
put_secret() { # name value  (value is passed on stdin, never on the command line)
  if ! grep -q "\"$1\"" <<<"$EXISTING"; then
    printf '%s' "$2" | $W secret put "$1" >/dev/null
    echo "set $1"
  else
    echo "$1 already set"
  fi
}
rand() { node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("base64url"))'; }
put_secret DEVICE_SALT "$(rand)"
if [[ ! -s "$SECRETS/admin-token.txt" ]]; then
  rand >"$SECRETS/admin-token.txt"
  chmod 600 "$SECRETS/admin-token.txt"
  EXISTING="[]" # force setting the new admin token
fi
put_secret ADMIN_TOKEN "$(cat "$SECRETS/admin-token.txt")"
if [[ -n "${ARL_KEY:-}" ]]; then put_secret ARL_KEY "$ARL_KEY"; fi

curl -sf "$API_URL/health" >/dev/null && echo "API is up: $API_URL"

step "Building the web app"
cd "$APP"
EXPO_PUBLIC_API_URL="$API_URL" npx expo export --platform web --output-dir dist --clear >/dev/null
PY="${PYTHON:-$( [[ -x "$ROOT/pipeline/.venv/bin/python" ]] && echo "$ROOT/pipeline/.venv/bin/python" || echo python3 )}"
"$PY" "$ROOT/scripts/subset_icons.py" || echo "(icon font not trimmed; the app still works)"
rm -rf dist/download dist/privacy && cp -r "$ROOT/site/download" dist/download && cp -r "$ROOT/site/privacy" dist/privacy
# Both app stores need a working contact on the privacy page.
if [[ -n "${SUPPORT_EMAIL:-}" ]]; then
  sed -i "s|__SUPPORT_EMAIL__|$SUPPORT_EMAIL|g" dist/privacy/index.html
else
  sed -i "s|__SUPPORT_EMAIL__|contact Gohar Publishers|g" dist/privacy/index.html
  echo "NOTE: set SUPPORT_EMAIL (Gohar's support email) before submitting to the app stores."
fi
# Point the download page at the newest APK in the bucket, if one was uploaded (see scripts/release-apk.sh).
if [[ -s "$SECRETS/apk.json" ]]; then cp "$SECRETS/apk.json" dist/download/apk.json; fi
# Pages: send every unknown path to the app (it has its own screens).
printf '/download  /download/index.html  200\n/privacy  /privacy/index.html  200\n/*  /index.html  200\n' > dist/_redirects
cat > dist/_headers <<'EOF'
/_expo/static/*
  Cache-Control: public, max-age=31536000, immutable
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
EOF

step "Publishing the web app (Pages)"
cd "$API"
$W pages project list 2>/dev/null | grep -q "$PAGES_PROJECT" || $W pages project create "$PAGES_PROJECT" --production-branch main
$W pages deploy "$APP/dist" --project-name "$PAGES_PROJECT" --branch main --commit-dirty=true | tee "$SECRETS/pages.log" | grep -E "https://" || true
WEB_URL="https://$PAGES_PROJECT.pages.dev"

echo
echo "Done."
echo "  Web app (give this link to Gohar for the popup): $WEB_URL"
echo "  Download page:                                  $WEB_URL/download"
echo "  Privacy policy (for the app stores):            $WEB_URL/privacy"
echo "  API:                                            $API_URL"
echo "  Owner page:                                     $API_URL/admin   (admin token: secrets/admin-token.txt)"
