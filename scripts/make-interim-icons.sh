#!/usr/bin/env bash
# Regenerate the interim app icon set from the in-app "Inn" badge
# (amber #C8831F, text #2A1B05 — the chip AuthScreen and FeedScreen draw).
#
# Interim until the final logo is chosen. To swap in the real logo later, put
# its PNGs in mobile/assets/ under the same names and run
#   node scripts/check-app-icons.js         # alpha channel, safe zone, corners
#   node scripts/check-app-icons.js --apply # sync tile colour into app.json
#
# Writes mobile/assets/{icon,adaptive-icon,splash-icon,notification-icon,favicon}.png
# using headless Google Chrome (installed on this Mac). Requirements it meets:
#   icon.png              1024 full-bleed, NO alpha channel (Apple ITMS-90717)
#   adaptive-icon.png     1024 mark only on transparent, inside the 66% safe zone
#   splash-icon.png       square tile on transparent (light and dark splash)
#   notification-icon.png 96 white silhouette on transparent (Android status bar)
#   favicon.png           48 opaque
set -euo pipefail
cd "$(dirname "$0")/.."
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
OUT=mobile/assets
TMP=$(mktemp -d)
FONT='-apple-system,"SF Pro Display","Helvetica Neue",Arial,sans-serif'

render() { # name width height transparent(0|1) html-body
  local name=$1 w=$2 h=$3 transp=$4 body=$5 bg=()
  [ "$transp" = 1 ] && bg=(--default-background-color=00000000)
  cat > "$TMP/$name.html" <<EOF
<!doctype html><html><head><style>
html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:transparent}
.w{width:100%;height:100%;display:flex;align-items:center;justify-content:center}
.t{font-family:$FONT;font-weight:800;line-height:1}
</style></head><body>$body</body></html>
EOF
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --window-size="$w,$h" ${bg[@]+"${bg[@]}"} --screenshot="$OUT/$name.png" "file://$TMP/$name.html" 2>/dev/null
}

render icon 1024 1024 0 '<div class="w" style="background:#C8831F"><div class="t" style="color:#2A1B05;font-size:430px;letter-spacing:-22px;transform:translateY(-14px)">Inn</div></div>'
render adaptive-icon 1024 1024 1 '<div class="w"><div class="t" style="color:#2A1B05;font-size:300px;letter-spacing:-15px;transform:translateY(-10px)">Inn</div></div>'
render splash-icon 1024 1024 1 '<div class="w"><div style="width:760px;height:760px;border-radius:190px;background:#C8831F;display:flex;align-items:center;justify-content:center"><div class="t" style="color:#2A1B05;font-size:330px;letter-spacing:-17px;transform:translateY(-10px)">Inn</div></div></div>'
render notification-icon 96 96 1 '<div class="w"><div class="t" style="color:#fff;font-size:44px;letter-spacing:-2px">Inn</div></div>'
render favicon 48 48 0 '<div class="w" style="background:#C8831F"><div class="t" style="color:#2A1B05;font-size:22px;letter-spacing:-1px">Inn</div></div>'

rm -rf "$TMP"
node scripts/check-app-icons.js
