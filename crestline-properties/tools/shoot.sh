#!/usr/bin/env bash
# =============================================================================
# Crestline Properties — raw headless capture
# -----------------------------------------------------------------------------
# One Chrome invocation, one PNG. Deliberately dumb: no Playwright, no Puppeteer,
# no npm install, and no assertion the page can be talked into passing. Prefer
# tools/shotframe.sh, which wraps this so the picture is measured at a real CSS
# viewport instead of at a window Chrome is free to clamp.
#
#   tools/shoot.sh <page> <width> <height> <out.png|-> [extra-url-query]
#
# <page> is a path under the project (index.html, tools/frame.html, …). <out.png>
# may be relative to the project root; it is made absolute because Chrome answers
# a relative --screenshot target with "Access is denied. (0x5)" on Windows. Pass
# - instead of a file to get the serialised document on stdout (--dump-dom), which
# is how a rig reports back what it did before anything is captured.
# =============================================================================
set -euo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
PAGE="${1:?page path under the project}"
WIDTH="${2:?window width}"
HEIGHT="${3:?window height}"
OUT="${4:?output png}"
EXTRA="${5:-}"

CHROME=""
for c in \
  "/c/Program Files/Google/Chrome/Application/chrome.exe" \
  "/c/Program Files (x86)/Google/Chrome/Application/chrome.exe" \
  "$HOME/AppData/Local/Programs/Google/Chrome/Application/chrome.exe" \
  "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"; do
  if [ -x "$c" ]; then CHROME="$c"; break; fi
done
[ -n "$CHROME" ] || { echo "no Chrome or Edge found" >&2; exit 2; }

to_win() { printf '%s' "$1" | sed 's#^/\([a-zA-Z]\)/#\U\1:/#'; }

URL="file:///$(to_win "$HERE")/${PAGE}${EXTRA}"

# A dash means "no picture, give me the document", so the output path — and the
# Windows drive-letter trap that only applies to a file Chrome writes — is skipped.
if [ "$OUT" != "-" ]; then
case "$OUT" in
  /*) ABSOUT="$OUT" ;;
  *)  ABSOUT="$HERE/$OUT" ;;
esac
WINOUT="$(to_win "$ABSOUT")"
# to_win turns a Git-Bash mount (/c/…) into C:/…. A path that is not a mount
# (/tmp/…) becomes a fake drive letter, Chrome cannot resolve it, and all it says
# is "net::ERR_FILE_NOT_FOUND" — which reads like a missing page and is really a
# missing output path. Refuse before Chrome gets the chance to be misleading.
DRV="$(printf '%s' "$ABSOUT" | sed -n 's#^/\([a-zA-Z]\)/.*#\1#p')"
if [ -z "$DRV" ] || [ ! -d "/$DRV" ]; then
  echo "REFUSED: '$OUT' resolves to '$ABSOUT', which is not under a drive mount." >&2
  exit 6
fi
mkdir -p "$(dirname "$ABSOUT")"
fi

PROF="$(mktemp -d)"
trap 'rm -rf "$PROF"' EXIT

# Virtual time, not wall clock. A big <img> can still be decoding when the budget
# runs out, which yields a band of bare background painted through the picture
# with Chrome exiting 0 and no warning. Raise with BUDGET=… when needed.
BUDGET="${BUDGET:-12000}"

# --run-all-compositor-stages-before-draw exists for the other half of the same
# problem: virtual time advances the script, not the raster. A spec that scrolls
# before it is shot exposes tiles that were never on screen, and the screenshot
# can catch a band of them unpainted — measured here on property.html with
# subject .price-summary, where every pair of frames differed by a blank stripe
# through the description until this flag was added.

# A dash as the output asks for the serialised document instead of a picture.
# tools/shotframe.sh uses this to read back what the rig did before it spends two
# renders proving the frame is reproducible.
if [ "$OUT" = "-" ]; then
  timeout 180 "$CHROME" \
    --headless=new --disable-gpu --no-sandbox --hide-scrollbars \
    --disable-extensions --force-device-scale-factor=1 \
    --allow-file-access-from-files \
    --user-data-dir="$PROF" \
    --virtual-time-budget="$BUDGET" \
    --window-size="$WIDTH","$HEIGHT" \
    --dump-dom "$URL"
  exit $?
fi

timeout 180 "$CHROME" \
  --headless=new --disable-gpu --no-sandbox --hide-scrollbars \
  --disable-extensions --force-device-scale-factor=1 \
  --run-all-compositor-stages-before-draw \
  --allow-file-access-from-files \
  --user-data-dir="$PROF" \
  --virtual-time-budget="$BUDGET" \
  --window-size="$WIDTH","$HEIGHT" \
  --screenshot="$WINOUT" \
  "$URL" >/dev/null 2>"$PROF/err.log" || {
    echo "FAILED: chrome exited non-zero for $URL" >&2
    grep -v 'external_registry_loader_win' "$PROF/err.log" | tail -4 >&2
    exit 3
  }

if [ ! -s "$WINOUT" ]; then
  echo "FAILED: no bytes written to $WINOUT" >&2
  grep -v 'external_registry_loader_win' "$PROF/err.log" | tail -4 >&2
  exit 4
fi

echo "wrote $OUT ($(wc -c <"$ABSOUT") bytes)"
