#!/usr/bin/env bash
# =============================================================================
# Crestline Properties — browser verification runner
# -----------------------------------------------------------------------------
# Runs tests/check.html in a real headless Chromium at a named viewport, keeps
# the raw document as evidence, and turns the printed verdict lines into an exit
# code. Nothing here interprets the page: the assertions live in check.html and
# this script only fails if a row is missing, unfinished, or not PASS.
#
#   tools/verify.sh                 # 1440 behaviour pass + 390 layout pass
#   tools/verify.sh 768             # one width, full suite
#   tools/verify.sh 1440 A02,A07    # one width, a named subset
#
# --hide-scrollbars is load-bearing, not cosmetic: a classic scrollbar steals
# about 15px of viewport width, so the measured overflow and the screenshot
# taken at the same size would otherwise describe two different pages.
# The profile directory is fresh per run so the enquiry store starts empty and
# B18's first reference is always the one the store contract documents.
# =============================================================================
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
EVIDENCE="$ROOT/evidence"
WIDTHS=("${@:-1440}")
SUBSET=""
if [ "${#WIDTHS[@]}" -ge 2 ] && [[ "${WIDTHS[1]}" == *,* || "${WIDTHS[1]}" == A* || "${WIDTHS[1]}" == B* ]]; then
  SUBSET="${WIDTHS[1]}"
  WIDTHS=("${WIDTHS[0]}")
fi

mkdir -p "$EVIDENCE"
STAMP="$(date -u +%Y-%m-%dT%H%M%SZ)"
LOG="$EVIDENCE/verify-$STAMP.md"
PROFILE="$(mktemp -d "${TMPDIR:-/tmp}/crestline-profile.XXXXXX")"
trap 'rm -rf "$PROFILE"' EXIT

CHROME=""
for candidate in \
  "/c/Program Files/Google/Chrome/Application/chrome.exe" \
  "/c/Program Files (x86)/Google/Chrome/Application/chrome.exe" \
  "$HOME/AppData/Local/Programs/Google/Chrome/Application/chrome.exe" \
  "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"; do
  if [ -x "$candidate" ]; then CHROME="$candidate"; break; fi
done
if [ -z "$CHROME" ]; then
  echo "no Chrome or Edge found — this harness needs a real layout engine" >&2
  exit 127
fi

win_to_url() {
  local w
  w="$(cygpath -w "$1" 2>/dev/null || echo "$1")"
  w="${w//\\//}"
  echo "file:///$w"
}

# --- byte pins: the run is only evidence about these bytes -------------------
PINFILES=(index.html properties.html property.html services.html about.html contact.html
  assets/site.js assets/pages.js assets/catalogue.js assets/validate.js assets/store.js
  assets/site.css assets/crestline.css data/properties.js data/manifest.js)
{
  echo "# Pinning $(basename "$CHROME") — $(date -u '+%Y-%m-%d %H:%M UTC')"
  echo "# root: $ROOT"
  for f in "${PINFILES[@]}"; do
    if [ -f "$ROOT/$f" ]; then
      printf '%s  %s\n' "$(sha256sum "$ROOT/$f" | cut -c1-16)" "$f"
    else
      printf 'MISSING       %s\n' "$f"
    fi
  done
} > "$LOG"
echo "pinned ${#PINFILES[@]} files (first 16 hex of sha256)"

TOTAL_FAIL=0
declare -a SUMMARY=()

run_pass() {
  local W="$1" H="$2" LABEL="$3"
  local url
  url="$(win_to_url "$ROOT/tests/check.html")?root=../&w=${W}&h=${H}"
  [ -n "$SUBSET" ] && url="${url}&only=${SUBSET}"
  local dom="$EVIDENCE/harness-${LABEL}.dom.html"
  local verdicts="$EVIDENCE/harness-${LABEL}.txt"

  echo
  echo "## viewport $W x $H ($LABEL)"
  "$CHROME" --headless=new --disable-gpu --no-sandbox --hide-scrollbars \
    --allow-file-access-from-files \
    --user-data-dir="$PROFILE" \
    --virtual-time-budget=90000 --timeout=180000 \
    --window-size=$((W + 120)),$((H + 200)) \
    --dump-dom "$url" > "$dom" 2>"$EVIDENCE/harness-${LABEL}.stderr"
  local rc=$?

  # Only the results <pre> is evidence. The dumped DOM also contains the harness
  # source, which literally includes the strings "SCORE 0/" and "FINISHED 0" in
  # the error path — grepping the whole file would report a second, invented row.
  # HARNESS ERROR is carried out of the block on purpose: an aborted run that
  # prints only "SCORE 0/0" reads like an empty subset, and the first version of
  # this filter hid the exception that was actually being thrown.
  awk '!inblock && index($0, "<pre id=\"results\">") { sub(/^.*<pre id="results">/, ""); inblock = 1 }
       inblock { if (index($0, "</pre>")) { sub(/<\/pre>.*$/, ""); print; inblock = 0; next } print }' \
    "$dom" \
    | grep -oE '(HARNESS ERROR[^<]*|SCORE [0-9]+/[0-9]+|FINISHED [0-9]+|VIEWPORT [0-9]+x[0-9]+|(A|B)[0-9]{2} (PASS|FAIL|SKIP)[^<]*)' \
    | sed 's/&amp;/\&/g; s/&quot;/"/g; s/&#39;/'"'"'/g; s/&lt;/</g; s/&gt;/>/g' \
    > "$verdicts"

  if [ ! -s "$verdicts" ]; then
    echo "  NO VERDICT LINES (chrome exit $rc) — see $dom"
    sed -n '1,12p' "$EVIDENCE/harness-${LABEL}.stderr" | sed 's/^/  stderr: /'
    TOTAL_FAIL=$((TOTAL_FAIL + 1))
    SUMMARY+=("$LABEL: NO OUTPUT")
    return
  fi
  cat "$verdicts" | sed 's/^/  /'

  local score finished
  score="$(grep -oE 'SCORE [0-9]+/[0-9]+' "$verdicts" | head -1)"
  finished="$(grep -oE 'FINISHED [0-9]+' "$verdicts" | head -1)"
  local bad
  bad="$(grep -cE '^(A|B)[0-9]{2} (FAIL|SKIP)' "$verdicts")"
  local rows
  rows="$(grep -cE '^(A|B)[0-9]{2} (PASS|FAIL|SKIP)' "$verdicts")"

  echo "  -> $score, $finished, $rows rows, $bad not passing"
  # The harness prints its own tally; if it disagrees with the rows on disk, the
  # extraction is wrong rather than the page being green.
  local n_pass m_total
  n_pass="$(grep -cE '^(A|B)[0-9]{2} PASS' "$verdicts")"
  m_total="$(grep -oE 'SCORE [0-9]+/([0-9]+)' "$verdicts" | head -1 | cut -d/ -f2)"
  if [ "$m_total" != "$rows" ] || [ "$(echo "$score" | cut -d' ' -f2 | cut -d/ -f1)" != "$n_pass" ]; then
    echo "  !! tally mismatch: printed $score but $n_pass/$rows rows extracted"
    TOTAL_FAIL=$((TOTAL_FAIL + 1))
  fi
  {
    echo
    echo "### $LABEL ($score, $finished)"
    echo '```'
    cat "$verdicts"
    echo '```'
  } >> "$LOG"

  if [ "$finished" != "FINISHED 1" ] || [ "$bad" -ne 0 ]; then
    TOTAL_FAIL=$((TOTAL_FAIL + 1))
  fi
  SUMMARY+=("$LABEL: $score rows=$rows not-passing=$bad")
}

if [ "${WIDTHS[0]}" = "1440" ] && [ -z "$SUBSET" ]; then
  run_pass 1440 1000 desktop
  run_pass 390 844 mobile
else
  for W in "${WIDTHS[@]}"; do
    case "$W" in
      390|360|320) H=844 ;;
      768) H=1024 ;;
      *) H=1000 ;;
    esac
    run_pass "$W" "$H" "w$W"
  done
fi

echo
echo "## summary"
for s in "${SUMMARY[@]}"; do echo "  $s"; done
echo "log: $LOG"
if [ "$TOTAL_FAIL" -ne 0 ]; then
  echo "RESULT: FAIL ($TOTAL_FAIL pass(es) not green)"
  exit 1
fi
echo "RESULT: PASS"
