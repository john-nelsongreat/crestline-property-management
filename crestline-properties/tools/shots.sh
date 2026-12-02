#!/usr/bin/env bash
# =============================================================================
# Crestline Properties — screenshot manifest
# -----------------------------------------------------------------------------
# Every image that goes into the case study, the showcase card, or a README, made
# by one reproducible command. Each spec is captured twice and only published when
# the two frames are identical (tools/shotframe.sh), because a headless shot taken
# mid-decode shows a band of bare background with a clean exit code.
#
#   tools/shots.sh              # all specs
#   tools/shots.sh home-1440    # one spec by name
#
# The log records the viewport measurement, the raw frame size, the crop, the PNG
# dimensions and the digest of every file, so a picture can be tied back to the
# tree that produced it.
# =============================================================================
set -uo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
cd "$HERE"
mkdir -p shots evidence

STAMP="$(date -u +%Y-%m-%dT%H%M%SZ)"
LOG="evidence/shots-$STAMP.md"
ONLY="${1:-}"

CHROME=""
for c in \
  "/c/Program Files/Google/Chrome/Application/chrome.exe" \
  "/c/Program Files (x86)/Google/Chrome/Application/chrome.exe" \
  "$HOME/AppData/Local/Programs/Google/Chrome/Application/chrome.exe" \
  "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"; do
  if [ -x "$c" ]; then CHROME="$c"; break; fi
done
[ -n "$CHROME" ] || { echo "no Chrome or Edge found" >&2; exit 2; }

win_to_url() {
  local w
  w="$(cygpath -w "$1" 2>/dev/null || echo "$1")"
  echo "file:///${w//\\//}"
}

# What the window actually became, read out of the page rather than assumed from
# the flag. This is the row that makes a "390px" caption honest or worthless.
probe_viewport() {
  local W="$1" PROF OUT
  PROF="$(mktemp -d)"
  "$CHROME" --headless=new --disable-gpu --no-sandbox --hide-scrollbars \
    --allow-file-access-from-files --user-data-dir="$PROF" \
    --virtual-time-budget=4000 --timeout=60000 \
    --window-size="$W",844 --dump-dom "$(win_to_url "$HERE/tools/vp.html")" \
    >"$PROF/dom.txt" 2>/dev/null
  OUT="$(grep -o 'innerWidth=[0-9]*' "$PROF/dom.txt" | head -1)"
  rm -rf "$PROF"
  printf '%s' "${OUT:-unreadable}"
}

# spec name | page | width | height | subject selector | caption
# The selector is optional. When a caption names something a 1000px frame would
# leave below the fold, the spec gives the selector the shot is scrolled to, so
# the picture can actually carry the claim.
SPECS=(
  "home-1440|index.html|1440|1000||Homepage at desktop width: register summary, featured row, quick search"
  "register-1440|properties.html?city=Lagos&purpose=To+rent|1440|1000|#results-bar|The register scrolled to its results bar: two live filters shown as removable chips beside the count they produce"
  "detail-1440|property.html?ref=CRS-L-102|1440|1000||A listing header: status badges, the headline figures, the drawing gallery"
  "detail-sched-1440|property.html?ref=CRS-L-102|1440|1000|.price-summary|The rent schedule a listing computes from its own record, each figure carrying its basis"
  "services-1440|services.html|1440|1000||Services with the fee basis each one is quoted on"
  "about-1440|about.html|1440|1000||Practice page: offices, consultants, timeline"
  "contact-1440|contact.html?service=Lettings%20and%20tenant%20care&city=Port%20Harcourt|1440|1000|#write|The enquiry form arrived at through a deep link, prefilled and labelled as such"
  "empty-1440|properties.html?type=Land&band=sale:400000000:|1440|1000|#results|The empty state: no cards, a stated reason, a way back"
  "menu-390|@openmenu|390|844||Mobile navigation open, captured through a real click on the shipped toggle"
  "home-390|index.html|390|844||Homepage at phone width"
  "register-390|properties.html|390|844||The register at phone width, the filter set stacked in one column"
  "detail-390|property.html?ref=CRS-L-102|390|844||A listing at phone width"
  "home-768|index.html|768|1024||Homepage at tablet width"
)

{
  echo "# Screenshot run $STAMP"
  echo
  echo "Root: $HERE"
  echo
  echo "## What a window actually is on this machine"
  echo
  echo 'Measured through tools/vp.html at three --window-size values. This is why'
  echo 'every shot below goes through an iframe rather than a window size:'
  echo
  for W in 390 768 1440; do
    echo "- --window-size=$W,844 -> $(probe_viewport "$W")"
  done
  echo
  echo '## Captures'
  echo
} > "$LOG"

FAILURES=0
# Every published digest, and which spec produced it. Two specs of different pages
# coming out byte-identical can only mean neither page painted, so the run is
# failed rather than logged: the first version of this script printed seven
# "ok" lines that were all the same 6.7 KB empty frame.
SEEN=""
DUPES=0
RAN=0
for spec in "${SPECS[@]}"; do
  IFS='|' read -r NAME PAGE W H INTO CAPTION <<< "$spec"
  if [ -n "$ONLY" ] && [ "$ONLY" != "$NAME" ]; then continue; fi
  RAN=$((RAN + 1))
  OUT="shots/$NAME.png"
  echo "-> $NAME  $PAGE  ${W}x${H}${INTO:+  into $INTO}"
  MSG="$(bash tools/shotframe.sh "$PAGE" "$W" "$H" "$OUT" "$INTO" 2>&1)"
  RC=$?
  printf '%s\n' "$MSG" >> "$LOG"
  if [ "$RC" -eq 0 ]; then
    DIGEST="$(sha256sum "$OUT" | cut -c1-16)"
    case " $SEEN " in
      *" $DIGEST "*)
        echo "   !! $DIGEST is byte-identical to an earlier spec - one of them did not paint" >&2
        {
          echo
          echo "- DUPLICATE: \`$NAME\` has the same sha256 as a spec captured earlier in this run."
          echo "  Two different pages cannot render to identical bytes, so this is a capture failure."
        } >> "$LOG"
        DUPES=$((DUPES + 1))
        ;;
    esac
    SEEN="$SEEN $DIGEST"
    SIZE="$(python - "$OUT" <<'PY'
import sys
from PIL import Image
im = Image.open(sys.argv[1])
print("%dx%d" % im.size)
PY
)"
    {
      echo
      echo "### $NAME"
      echo
      echo "- page: \`$PAGE\`"
      [ -n "$INTO" ] && echo "- scrolled so that \`$INTO\` heads the frame (offset measured by the rig, printed above)"
      echo "- viewport: ${W}x${H}, file: \`$OUT\`, measured ${SIZE}, sha256 ${DIGEST}"
      echo "- showing: $CAPTION"
    } >> "$LOG"
    echo "   ok ${SIZE} $DIGEST"
  else
    REASON="$(printf '%s\n' "$MSG" | grep -E '^(REFUSED|FAILED|attempt)' | tail -2)"
    {
      echo
      echo "### $NAME"
      echo
      echo "- FAILED: \`$PAGE\` at ${W}x${H}"
      printf '%s\n' "$REASON" | sed 's/^/  - /'
    } >> "$LOG"
    printf '%s\n' "$REASON" >&2
    echo "   FAILED" >&2
    FAILURES=$((FAILURES + 1))
  fi
done

echo
echo "log: $LOG"
if [ "$FAILURES" -ne 0 ] || [ "$DUPES" -ne 0 ]; then
  [ "$FAILURES" -ne 0 ] && echo "RESULT: FAIL ($FAILURES spec(s) refused, $DUPES duplicate digest(s))"
  [ "$FAILURES" -eq 0 ] && echo "RESULT: FAIL ($DUPES duplicate digest(s) - a capture did not paint)"
  exit 1
fi
echo "RESULT: PASS ($RAN of ${#SPECS[@]} specs run, $(echo $SEEN | wc -w) distinct digests)"
