#!/bin/sh
# Rebuild assets/og.png and assets/apple-touch-icon.png with headless Chrome (macOS).
set -e
cd "$(dirname "$0")/.."
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
shot() {
  "$CHROME" --headless=new --hide-scrollbars --force-device-scale-factor=1 --virtual-time-budget=8000 \
    --window-size="$1" --screen-info="{1200x900}" --screenshot="$PWD/$2" "file://$PWD/$3"
}
shot 1200,630 assets/og.png assets/og/og.html
shot 180,180 assets/apple-touch-icon.png assets/og/icon.html
