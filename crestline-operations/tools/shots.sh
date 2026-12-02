#!/usr/bin/env bash
# =============================================================================
# Crestline Operations — screenshot manifest
# -----------------------------------------------------------------------------
# Every image that goes into the case study, the showcase card, or a README, made
# by one reproducible command. Each spec is captured twice and only published when
# the two frames are identical (tools/shotframe.sh), because a headless shot taken
# mid-paint shows a band of bare background with a clean exit code.
#
#   tools/shots.sh                    # all specs
#   tools/shots.sh record-confirm     # one spec by name
#
# Desk states are reached by interaction, so a spec carries the steps that reach it
# and tools/drive.html reports back what it completed. A frame of "the queue
# narrowed to one office" whose filter never fired would be a caption the picture
# cannot support, so shotframe refuses it before spending the render.
#
# spec = name | page | width | height | subject-selector | steps | caption
# The log records the viewport measurement, the raw frame size, the crop, the PNG
# dimensions, the step log and the digest of every file, so a picture can be tied
# back to the tree that produced it.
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

SPECS=(
  "dash-1440|@dash|1440|1000|||The overview: four figures counted from the queue, the four-week movement chart, and the activity feed beside the records it names"
  "queue-1440|@queue|1440|1000|||The enquiry queue: every stored record, its status, its age, and the facet counts the records themselves produce"
  "queue-filtered-1440|@queue|1440|1000||click:[data-filter=\"scope\"][data-value=\"open\"];pick:#f-city=Lagos|The same queue narrowed twice — the Open scope chip pressed and one office selected — with the panel note counting what is left and Clear as the way back out"
  "queue-empty-1440|@queue|1440|1000||type:#f-q=qqzzx-no-such-term|The empty state of a search: the term is repeated back, the way out is stated, and nothing is invented to fill the table"
  "record-1440|@record|1440|1000|||One enquiry: the message as submitted, the status control, and internal notes credited to the consultant who wrote them"
  "record-confirm-1440|@record|1440|900||click:[data-action=\"ask-delete-enquiry\"]|Deletion asks first, and the dialog names the reference it is about to remove"
  "new-enquiry-1440|index.html#/new-enquiry|1440|1000|||A call that never reached the website, logged at the desk against the same rules the desk enforces everywhere else"
  "register-1440|@register|1440|1000|||The desk's working copy of the register: the same 16 listings the public site publishes, plus the availability each one is in"
  "listing-1440|@listing|1440|1000|||A listing as the desk sees it — the record, the figures derived from it, and the availability control"
  "reports-1440|index.html#/reports|1440|1000|||Reports: availability split, enquiry status mix and weekly counts, each drawn from stored records rather than authored"
  "dash-390|@dash|390|844|||The overview at phone width"
  "rail-390|@dash|390|844||click:.bar__menu|The navigation drawer open, reached by a real click on the shipped toggle"
  "queue-390|@queue|390|844|||The queue at phone width: the panel head stacks, the table stays a table and scrolls inside its own wrapper, and the page itself does not run sideways"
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
# Every published digest, and which spec produced it. Two specs of different states
# coming out byte-identical can only mean one of them did not paint, so the run is
# failed rather than logged.
SEEN=""
DUPES=0
RAN=0
for spec in "${SPECS[@]}"; do
  IFS='|' read -r NAME PAGE W H INTO STEPS CAPTION <<< "$spec"
  if [ -n "$ONLY" ] && [ "$ONLY" != "$NAME" ]; then continue; fi
  RAN=$((RAN + 1))
  OUT="shots/$NAME.png"
  echo "-> $NAME  $PAGE  ${W}x${H}${INTO:+  into $INTO}${STEPS:+  steps $STEPS}"
  MSG="$(bash tools/shotframe.sh "$PAGE" "$W" "$H" "$OUT" "$INTO" "$STEPS" 2>&1)"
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
          echo "  Two different states cannot render to identical bytes, so this is a capture failure."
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
    STEPLINE="$(printf '%s\n' "$MSG" | grep -E '^   (steps ok|subject)' | sed 's/^   /  - /')"
    {
      echo
      echo "### $NAME"
      echo
      echo "- page: \`$PAGE\`"
      [ -n "$STEPS" ] && echo "- driven: \`$STEPS\`"
      [ -n "$INTO" ] && echo "- scrolled so that \`$INTO\` heads the frame (offset measured by the rig)"
      [ -n "$STEPLINE" ] && printf '%s\n' "$STEPLINE"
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
      echo "- FAILED: \`$PAGE\` at ${W}x${H}${STEPS:+, driven by \`$STEPS\`}"
      printf '%s\n' "$REASON" | sed 's/^/  - /'
    } >> "$LOG"
    printf '%s\n' "$REASON" >&2
    echo "   FAILED" >&2
    FAILURES=$((FAILURES + 1))
  fi
done

echo
{
  echo
  echo "## Result"
  echo
  echo "- $RAN specs run, $FAILURES refused, $DUPES duplicate digests."
  echo "- every published frame is the crop of two byte-identical raw captures."
} >> "$LOG"
echo "log: $LOG"
if [ "$FAILURES" -ne 0 ] || [ "$DUPES" -ne 0 ]; then
  [ "$FAILURES" -ne 0 ] && echo "RESULT: FAIL ($FAILURES spec(s) refused, $DUPES duplicate digest(s))"
  [ "$FAILURES" -eq 0 ] && echo "RESULT: FAIL ($DUPES duplicate digest(s) - a capture did not paint)"
  exit 1
fi
echo "RESULT: PASS ($RAN of ${#SPECS[@]} specs run, $((RAN - FAILURES)) distinct digests)"
