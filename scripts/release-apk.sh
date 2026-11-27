#!/usr/bin/env bash
# Publishes a signed APK: uploads it to the R2 bucket, points the download page and the
# in-app "New version" message at it. Usage: scripts/release-apk.sh path/to/app.apk 1.0.1
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APK="$1"; VERSION="$2"
[[ -f "$APK" ]] || { echo "APK not found: $APK"; exit 1; }
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Version must look like 1.0.1"; exit 1; }
cd "$ROOT/api"
NAME="gohar-ai-$VERSION.apk"
npx wrangler r2 object put "gohar-ai-files/apk/$NAME" --file "$APK" --content-type application/vnd.android.package-archive --remote
API_URL=$(grep -oE "https://[a-z0-9.-]+\.workers\.dev" "$ROOT/secrets/deploy.log" | head -1)
URL="$API_URL/download/$NAME"
SIZE="$(( $(stat -c %s "$APK") / 1024 / 1024 )) MB"
printf '{"version":"%s","url":"%s","size":"%s"}\n' "$VERSION" "$URL" "$SIZE" > "$ROOT/secrets/apk.json"
# The app compares its own version with this and shows "New version, tap to update".
GOHAR_API="$API_URL" node "$ROOT/scripts/owner.mjs" config app_version \
  "{\"android\":{\"latest\":\"$VERSION\",\"minimum\":\"1.0.0\",\"url\":\"$URL\"},\"web\":{\"latest\":\"$VERSION\"}}"
echo "APK published: $URL"
echo "Now run scripts/deploy.sh once more so the download page shows this version."
