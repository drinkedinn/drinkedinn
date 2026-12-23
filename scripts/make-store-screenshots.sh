#!/usr/bin/env bash
# Build the store screenshots from raw simulator captures.
#
#   bash scripts/make-store-screenshots.sh
#
# Reads   store/screenshots/raw/NN-name.png   (iPhone 6.9", 1320x2868)
# Writes  store/screenshots/app-store-6.9/NN-name.jpg   1320x2868
#         store/screenshots/play-phone/NN-name.jpg      1080x1920 (9:16)
#
# JPEG on purpose: App Store Connect refuses screenshots with an alpha channel,
# and a simulator capture has one.
#
# Capturing the raws: iPhone 17 Pro Max simulator, status bar set with
#   xcrun simctl status_bar <udid> override --time 9:41 --batteryState charged \
#     --batteryLevel 100 --cellularBars 4 --wifiBars 3
# then `xcrun simctl io <udid> screenshot store/screenshots/raw/NN-name.png`.
# Use the seeded demo data with the stock-photo avatars removed (initials
# only) - STORE_LISTING.md: no real person's photo without their permission.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RAW="$ROOT/store/screenshots/raw"
OUT_IOS="$ROOT/store/screenshots/app-store-6.9"
OUT_PLAY="$ROOT/store/screenshots/play-phone"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# file|caption  (captions follow STORE_LISTING.md, "Screenshots")
SHOTS=(
  "01-home|The moments worth remembering"
  "02-places|Find the places around you"
  "03-events|Make plans with your people"
)

mkdir -p "$OUT_IOS" "$OUT_PLAY"

render() { # html width height out.jpg
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --window-size="$2,$3" --screenshot="$TMP/shot.png" "file://$1" >/dev/null 2>&1
  magick "$TMP/shot.png" -alpha remove -alpha off -background '#FBF6EC' -quality 92 "$4"
}

page() { # img caption W H captionPx capTop shotW shotTop radius
  cat <<HTML
<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:${3}px;height:${4}px;overflow:hidden}
  body{background:linear-gradient(180deg,#FBF6EC 0%,#F4E6CB 100%);
       font-family:-apple-system,"SF Pro Display","Helvetica Neue",Arial,sans-serif;position:relative}
  h1{position:absolute;left:8%;right:8%;top:${6}px;margin:0;text-align:center;
     color:#2A1B05;font-size:${5}px;line-height:1.12;font-weight:800;letter-spacing:-0.02em;text-wrap:balance}
  img{position:absolute;left:50%;top:${8}px;width:${7}px;transform:translateX(-50%);
      border-radius:${9}px;box-shadow:0 30px 80px rgba(74,48,10,.28),0 0 0 3px rgba(42,27,5,.08)}
</style></head><body><h1>${2}</h1><img src="${1}"></body></html>
HTML
}

for entry in "${SHOTS[@]}"; do
  name="${entry%%|*}"; caption="${entry#*|}"
  src="$RAW/$name.png"
  [[ -f "$src" ]] || { echo "missing $src" >&2; exit 1; }

  # App Store 6.9": 1320x2868
  page "$src" "$caption" 1320 2868 104 190 1060 520 92 > "$TMP/ios.html"
  render "$TMP/ios.html" 1320 2868 "$OUT_IOS/$name.jpg"

  # Google Play phone: 1080x1920 (9:16, inside Play's 2:1 limit)
  page "$src" "$caption" 1080 1920 66 92 700 300 62 > "$TMP/play.html"
  render "$TMP/play.html" 1080 1920 "$OUT_PLAY/$name.jpg"

  echo "built $name"
done

# Check every output: exact size, no alpha.
fail=0
check() { # file w h
  read -r w h a < <(magick identify -format '%w %h %A\n' "$1")
  if [[ "$w" != "$2" || "$h" != "$3" || "$a" != "Undefined" && "$a" != "False" ]]; then
    echo "BAD $1: ${w}x${h} alpha=$a (want $2x$3, no alpha)" >&2; fail=1
  fi
}
for f in "$OUT_IOS"/*.jpg; do check "$f" 1320 2868; done
for f in "$OUT_PLAY"/*.jpg; do check "$f" 1080 1920; done
[[ $fail -eq 0 ]] && echo "All screenshots: right size, no alpha."
exit $fail
