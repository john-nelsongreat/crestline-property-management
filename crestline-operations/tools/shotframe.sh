#!/usr/bin/env bash
# =============================================================================
# Crestline Operations — viewport-accurate, paint-complete screenshot
# -----------------------------------------------------------------------------
# Same three traps the public site's runner works around, plus one the desk adds:
#
# 1. --window-size is not the viewport. Chrome clamps the window to a 500px minimum
#    and shaves 16px off larger ones (tools/vp.html measures it on this machine), so
#    --window-size=390,844 renders a 500px layout and hands back a 390px crop of it.
#    The page is therefore rendered inside an iframe whose width/height attributes
#    are honoured as its viewport — the same container tests/check.html measures in,
#    which is what makes a picture and a verdict describe one viewport.
#
# 2. A screenshot can be taken while something is still painting: a band of bare
#    background, Chrome exiting 0. So each frame is captured twice and only
#    published when the two are byte-identical.
#
# 3. A page that never loaded also exits 0 and hands back a clean rectangle of the
#    rig's background, so the crop is refused unless it holds a plausible number of
#    distinct colours.
#
# 4. Desk states are reached by interaction, not by URL. When a spec drives the app
#    (tools/drive.html), the rig reports every step it completed and the count it
#    missed, and this script reads that back BEFORE spending two renders. A frame of
#    the queue with an unapplied filter is a caption the picture cannot support.
#
#   tools/shotframe.sh <page-spec> <width> <height> <out.png> [subject] [steps]
#
# <page-spec> is relative to the project root and may carry a route:
#   tools/shotframe.sh "index.html#/reports" 1440 1000 shots/x.png
# A spec beginning with @ is driven through tools/drive.html with the steps given:
#   tools/shotframe.sh "@queue" 1440 1000 shots/y.png "" "click:.bar__menu"
# =============================================================================
set -euo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
cd "$HERE"

PAGE="${1:?page spec, e.g. index.html#/reports}"
WIDTH="${2:?css width}"
HEIGHT="${3:?css height}"
OUT="${4:?output png}"
INTO="${5:-}"
STEPS="${6:-}"

enc() {
  python - "$1" <<'PY'
import sys, urllib.parse
sys.stdout.write(urllib.parse.quote(sys.argv[1], safe=""))
PY
}

case "$PAGE" in
  @*)
    # Named route presets, so a spec in shots.sh reads as a state rather than as a
    # selector soup, and the same route cannot be typed two different ways. The
    # interaction that reaches the state stays in the spec, where it is visible.
    case "$PAGE" in
      @dash)     TARGET="index.html#/dashboard" ;;
      @queue)    TARGET="index.html#/enquiries" ;;
      @record)   TARGET="index.html#/enquiry/CRS-E-1042" ;;
      @register) TARGET="index.html#/properties" ;;
      @listing)  TARGET="index.html#/property/CRS-L-102" ;;
      *)         TARGET="index.html" ;;
    esac
    RIG="tools/drive.html"
    ;;
  *)
    TARGET="$PAGE"
    RIG="tools/frame.html"
    ;;
esac

# The desk's header shows a live clock and the queue shows record ages, both read
# from the same wall clock. Two captures of the same route taken seconds apart
# would then differ by a minute of clock text and be refused as "not
# reproducible" even though both painted perfectly. Pin the clock for the shot by
# handing the page ?now=<epoch-ms>; the app freezes its header and never starts
# the redraw timer when that parameter is present, so the two frames are
# byte-identical. A reader opening the page without it still sees the live clock.
NOW="${NOW:-$(( $(date +%s) * 1000 ))}"
case "$TARGET" in
  index.html#*) TARGET="index.html?now=${NOW}${TARGET#index.html}" ;;
  index.html)   TARGET="index.html?now=${NOW}" ;;
esac

# The rig lives in tools/, so a page path has to climb back to the root or the
# iframe asks for tools/index.html and Chrome answers with a blank frame.
ENC="$(enc "../$TARGET")"
Q="?target=${ENC}&w=${WIDTH}&h=${HEIGHT}"
[ -n "$INTO" ] && Q="${Q}&into=$(enc "$INTO")"
[ -n "$STEPS" ] && Q="${Q}&steps=$(enc "$STEPS")"

# The window has to be bigger than the frame: the rig paints a 10px mat around the
# iframe (that is what the crop cuts away) and Chrome reserves room of its own.
PAD=10
WINW="$((WIDTH + 2 * PAD + 220))"
WINH="$((HEIGHT + 2 * PAD))"

# The caption's claim is checked against the document before any render is spent:
# the offset the rig scrolled to, and — for a driven spec — the step log.
if [ -n "$INTO" ] || [ -n "$STEPS" ]; then
  DOM="$(bash tools/shoot.sh "$RIG" "$WINW" "$WINH" - "$Q" 2>/dev/null || true)"
  if [ -n "$STEPS" ]; then
    STEPFAIL="$(printf '%s' "$DOM" | grep -o 'data-steps-fail="[0-9]*"' | head -1)"
    STEPLOG="$(printf '%s' "$DOM" | grep -o 'data-steps="[^"]*"' | head -1)"
    case "$STEPFAIL" in
      'data-steps-fail="0"') echo "   steps ok: ${STEPLOG:-unreported}" ;;
      *)
        echo "REFUSED: the drive did not complete for $PAGE (${STEPFAIL:-rig reported nothing}; ${STEPLOG:-no step log})" >&2
        exit 7
        ;;
    esac
  fi
  if [ -n "$INTO" ]; then
    FOUND="$(printf '%s' "$DOM" | grep -o 'data-into-found="[0-9a-z]*"' | head -1)"
    SCROLL="$(printf '%s' "$DOM" | grep -o 'data-scroll="[0-9]*"' | head -1)"
    case "$FOUND" in
      'data-into-found="1"') echo "   subject ${INTO}: ${SCROLL:-offset unreadable}" ;;
      *)
        echo "REFUSED: '$INTO' is not in $PAGE at ${WIDTH}x${HEIGHT} (rig reported ${FOUND:-nothing})" >&2
        exit 7
        ;;
    esac
  fi
fi

SLUG="$(printf '%s' "$PAGE$STEPS" | tr -c 'A-Za-z0-9_.-' '-')"
TMPDIR="shots/_capture"
mkdir -p "$TMPDIR"
# One pair of names per spec: a shared a.png/b.png lets the next render in a loop
# overwrite, then delete, the frames that proved the previous refusal. The route and
# the steps are part of the name because two specs can shoot one page at one size.
A="$TMPDIR/${SLUG}-${WIDTH}x${HEIGHT}-a.png"
B="$TMPDIR/${SLUG}-${WIDTH}x${HEIGHT}-b.png"
# Remove the destination first: if this spec refuses, last run's PNG must not be
# sitting there looking freshly made.
rm -f "$OUT"

for n in $(seq 1 "${ATTEMPTS:-3}"); do
  bash tools/shoot.sh "$RIG" "$WINW" "$WINH" "$A" "$Q" >/dev/null
  bash tools/shoot.sh "$RIG" "$WINW" "$WINH" "$B" "$Q" >/dev/null
  HA="$(sha256sum "$A" | cut -c1-16)"
  HB="$(sha256sum "$B" | cut -c1-16)"
  if [ "$HA" = "$HB" ]; then break; fi
  echo "attempt $n: two captures of $PAGE at ${WIDTH}x${HEIGHT} differ ($HA vs $HB) - retrying" >&2
  if [ "$n" = "${ATTEMPTS:-3}" ]; then
    echo "REFUSED: $PAGE ${WIDTH}x${HEIGHT} is not reproducible. Both frames kept:" >&2
    echo "  $A  $B" >&2
    exit 5
  fi
  cp "$B" "$A"
done

python - "$A" "$OUT" "$WIDTH" "$HEIGHT" <<'PY'
import sys
from PIL import Image
src, out, w, h = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
pad = 10
im = Image.open(src).convert("RGB")
box = (pad, pad, pad + w, pad + h)
if im.width < box[2] or im.height < box[3]:
    raise SystemExit("raw capture %dx%d is smaller than the frame box %s" % (im.width, im.height, box))
crop = im.crop(box)
if crop.size != (w, h):
    raise SystemExit("crop is %s, expected (%d, %d)" % (crop.size, w, h))
colours = len(crop.getcolors(maxcolors=200000) or [])
if colours < 40:
    raise SystemExit("crop holds only %d distinct colours - the page did not paint (empty or blocked frame)" % colours)
crop.save(out, "PNG")
print("wrote %s %dx%d, %d colours (two identical raw frames, %dx%d, cropped at +%d,+%d)"
      % (out, w, h, colours, im.width, im.height, pad, pad))
PY

# Only this spec's pair; refused frames from another spec are evidence and stay.
rm -f "$A" "$B"
