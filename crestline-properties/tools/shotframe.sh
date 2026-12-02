#!/usr/bin/env bash
# =============================================================================
# Crestline Properties — viewport-accurate, paint-complete screenshot
# -----------------------------------------------------------------------------
# Three traps this works around, all measured on this machine with tools/vp.html
# and tools/negative-control.sh:
#
# 1. --window-size is not the viewport. Chrome clamps the window to a 500px
#    minimum width and shaves 16px off larger ones, so --window-size=390,844
#    renders a 500px layout viewport and hands back a 390px crop of it. The
#    iframe in the capture rig has its width/height attributes honoured as the
#    inner page's viewport, so 390 means 390 — the same container
#    tests/check.html measures in, which is what makes a picture and a verdict
#    describe one viewport.
#
# 2. A screenshot can be taken while an <img> is still painting. That comes out
#    as a band of bare background through the picture, with Chrome exiting 0 and
#    no warning. So this script captures twice and refuses to publish a pair that
#    does not match byte for byte, instead of trusting one frame.
#
# 3. A page that never loaded also exits 0 and hands back a clean rectangle of
#    the rig's own background. So the finished crop is rejected unless it holds a
#    plausible number of distinct colours. Without this, every spec in a run
#    produces the same digest and nothing says why.
#
#   tools/shotframe.sh <page-spec> <width> <height> <out.png> [subject-selector]
#
# <page-spec> is relative to the project root and may carry its own query:
#   tools/shotframe.sh "properties.html?city=Lagos&purpose=To+rent" 1440 1000 shots/x.png
# A spec beginning with @ names a rig instead of a page:
#   tools/shotframe.sh "@openmenu" 390 844 shots/menu.png
# The selector, when given, is scrolled to the top of the frame before capture.
# =============================================================================
set -euo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
cd "$HERE"

PAGE="${1:?page spec, e.g. index.html or property.html?ref=CRS-L-102}"
WIDTH="${2:?css width}"
HEIGHT="${3:?css height}"
OUT="${4:?output png}"
INTO="${5:-}"
PAD=10
ATTEMPTS="${ATTEMPTS:-3}"

case "$PAGE" in
  @openmenu) RIG="tools/openmenu.html"; TARGET="index.html" ;;
  *)         RIG="tools/frame.html";   TARGET="$PAGE" ;;
esac

# The rig lives in tools/, so a page path has to climb back to the root or the
# iframe asks for tools/index.html and Chrome answers with a blank frame.
ENC="$(python - "../$TARGET" <<'PY'
import sys, urllib.parse
sys.stdout.write(urllib.parse.quote(sys.argv[1], safe=""))
PY
)"
Q="?target=${ENC}&w=${WIDTH}&h=${HEIGHT}"
WINW="$((WIDTH + 2 * PAD + 220))"
WINH="$((HEIGHT + 2 * PAD))"
if [ -n "$INTO" ]; then
  ENC_INTO="$(python - "$INTO" <<'PY'
import sys, urllib.parse
sys.stdout.write(urllib.parse.quote(sys.argv[1], safe=""))
PY
)"
  Q="${Q}&into=${ENC_INTO}"
fi

# A caption that names something below the fold is a caption the picture cannot
# support. When a spec asks for a subject, the rig is asked what it found before
# any render is spent: the offset it scrolled to is read out of the serialised
# document, and a selector that is not there refuses the spec.
if [ -n "$INTO" ]; then
  DOM="$(bash tools/shoot.sh "$RIG" "$WINW" "$WINH" - "$Q" 2>/dev/null || true)"
  FOUND="$(printf '%s' "$DOM" | grep -o 'data-into-found="[0-9a-z]*"' | head -1)"
  SCROLL="$(printf '%s' "$DOM" | grep -o 'data-scroll="[0-9]*"' | head -1)"
  case "$FOUND" in
    'data-into-found="1"')
      echo "   subject ${INTO}: ${SCROLL:-offset unreadable}"
      ;;
    *)
      echo "REFUSED: '$INTO' is not in $PAGE at ${WIDTH}x${HEIGHT} (rig reported ${FOUND:-nothing})" >&2
      exit 7
      ;;
  esac
fi

SLUG="$(printf '%s' "$PAGE" | tr -c 'A-Za-z0-9_.-' '-')"
if [ -n "$INTO" ]; then
  SLUG="${SLUG}-into-$(printf '%s' "$INTO" | tr -c 'A-Za-z0-9_.-' '-')"
fi
TMPDIR="shots/_capture"
mkdir -p "$TMPDIR"
# One pair of names per spec. A shared a.png/b.png let the next render in a loop
# overwrite, then delete, the frames that proved the previous refusal — leaving a
# log line as the only evidence an unstable capture ever happened. The subject is
# part of the name because two specs can shoot one page at one size: detail-1440
# and detail-sched-1440 both land on property.html?ref=CRS-L-102 at 1440x1000,
# and the pair that proved the second one unstable is not evidence about the first.
A="$TMPDIR/${SLUG}-${WIDTH}x${HEIGHT}-a.png"
B="$TMPDIR/${SLUG}-${WIDTH}x${HEIGHT}-b.png"
# Remove the destination first. If this spec refuses, last run's PNG must not be
# sitting there looking freshly made.
rm -f "$OUT"

for n in $(seq 1 "$ATTEMPTS"); do
  bash tools/shoot.sh "$RIG" "$WINW" "$WINH" "$A" "$Q" >/dev/null
  bash tools/shoot.sh "$RIG" "$WINW" "$WINH" "$B" "$Q" >/dev/null
  HA="$(sha256sum "$A" | cut -c1-16)"
  HB="$(sha256sum "$B" | cut -c1-16)"
  if [ "$HA" = "$HB" ]; then
    break
  fi
  echo "attempt $n: two captures of $PAGE at ${WIDTH}x${HEIGHT} differ ($HA vs $HB) - retrying" >&2
  if [ "$n" = "$ATTEMPTS" ]; then
    echo "REFUSED: $PAGE ${WIDTH}x${HEIGHT} is not reproducible. Both frames kept:" >&2
    echo "  $A  $B" >&2
    exit 5
  fi
  cp "$B" "$A"
done

python - "$A" "$OUT" "$WIDTH" "$HEIGHT" "$PAD" <<'PY'
import sys
from PIL import Image
src, out, w, h, pad = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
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
