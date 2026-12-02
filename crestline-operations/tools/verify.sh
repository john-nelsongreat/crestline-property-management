#!/usr/bin/env bash
# =============================================================================
# Crestline Operations — verification runner
# -----------------------------------------------------------------------------
# Three layers, one exit code:
#
#   1. tests/unit.js     the rules, the store, the dispatch surface and every
#                        figure, graded in Node against the shipped tree.
#   2. a 1440 browser    routing, CRUD, persistence, the shared store, exports,
#                        hostile input and console noise, in a real engine.
#   3. 768 and 390       the layout rows again at tablet and phone widths. The
#                        harness itself limits those passes to the rows that are
#                        about geometry, so nothing here has to remember which
#                        rows belong where.
#
# Usage:
#   tools/verify.sh                 # all three layers
#   tools/verify.sh 390             # one browser width, full row set for that width
#   tools/verify.sh 1440 C01,C09    # one width, a named subset
#   tools/verify.sh --unit          # the Node layer only
#
# Why a real browser at all: the desk's contract is that a figure on screen is
# the record in storage. Node can prove the arithmetic; only an engine proves
# that the click reached the handler, the write reached localStorage, and the
# reload read it back.
#
# --hide-scrollbars is load-bearing, not cosmetic: a classic scrollbar steals
# about 15px, so the measured overflow and a screenshot at the same size would
# describe two different pages.
#
# The profile directory is fresh per run. The desk seeds itself on first read,
# so a stale profile would silently change every count the rows assert.
# =============================================================================
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
EVIDENCE="$ROOT/evidence"
WIDTHS=("${@:-1440}")
SUBSET=""
UNIT_ONLY=0
if [ "${WIDTHS[0]}" = "--unit" ]; then
  UNIT_ONLY=1
  WIDTHS=()
fi
if [ "${#WIDTHS[@]}" -ge 2 ] && [[ "${WIDTHS[1]}" == *,* || "${WIDTHS[1]}" == [LCRXN]* ]]; then
  SUBSET="${WIDTHS[1]}"
  WIDTHS=("${WIDTHS[0]}")
fi

mkdir -p "$EVIDENCE"
STAMP="$(date -u +%Y-%m-%dT%H%M%SZ)"
LOG="$EVIDENCE/verify-$STAMP.md"
PROFILE="$(mktemp -d "${TMPDIR:-/tmp}/crestline-ops-profile.XXXXXX")"
trap 'rm -rf "$PROFILE"' EXIT

CHROME=""
if [ "$UNIT_ONLY" -eq 0 ]; then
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
fi

win_to_url() {
  local w
  w="$(cygpath -w "$1" 2>/dev/null || echo "$1")"
  echo "file:///${w//\\//}"
}

# --- byte pins: the run is only evidence about these bytes -------------------
PINFILES=(index.html assets/app.js assets/views.js assets/forms.js assets/store.js
  assets/metrics.js assets/ui.js assets/app.css assets/crestline.css
  assets/crestline/icons.js data/seed.js data/properties.js tests/check.html tests/unit.js
  ../crestline-properties/assets/store.js ../crestline-properties/data/properties.js
  ../crestline-properties/assets/catalogue.js)
{
  echo "# Crestline Operations — verification, $(date -u '+%Y-%m-%d %H:%M UTC')"
  echo "# root: $ROOT"
  echo "# chrome: ${CHROME:-not used (--unit)}"
  for f in "${PINFILES[@]}"; do
    if [ -f "$ROOT/$f" ]; then
      printf '%s  %s\n' "$(sha256sum "$ROOT/$f" | cut -c1-16)" "$f"
    else
      printf 'MISSING       %s\n' "$f"
    fi
  done
} > "$LOG"
echo "pinned ${#PINFILES[@]} files (first 16 hex of sha256), including the shared site files the desk reads"

TOTAL_FAIL=0
declare -a SUMMARY=()

# The verdict block is the only evidence. A dumped DOM also carries the harness
# source, which literally contains "SCORE 0/" and "FINISHED 0" in its error path;
# grepping the whole file would report rows that were never run. HARNESS ERROR is
# pulled out on purpose — an aborted run printing only "SCORE 0/0" otherwise reads
# like an empty subset, and the exception actually thrown stays hidden.
extract() {
  awk '!inblock && index($0, "<pre id=\"results\">") { sub(/^.*<pre id="results">/, ""); inblock = 1 }
       inblock { if (index($0, "</pre>")) { sub(/<\/pre>.*$/, ""); print; inblock = 0; next } print }' "$1" \
    | grep -oE '(HARNESS ERROR[^<]*|SCORE [0-9]+/[0-9]+|FINISHED [0-9]+|VIEWPORT [0-9]+x[0-9]+|[FSLCRXNVM][0-9]{2} (PASS|FAIL|SKIP)[^<]*)' \
    | sed 's/&amp;/\&/g; s/&quot;/"/g; s/&#39;/'"'"'/g; s/&lt;/</g; s/&gt;/>/g'
}

# grade <verdicts-file> <label> — shared by the Node layer and the browser passes
grade() {
  local verdicts="$1" LABEL="$2" rc="${3:-0}"
  local score finished rows bad n_pass m_total
  score="$(grep -oE 'SCORE [0-9]+/[0-9]+' "$verdicts" | head -1)"
  finished="$(grep -oE 'FINISHED [0-9]+' "$verdicts" | head -1)"
  rows="$(grep -cE '^[FSLCRXNVM][0-9]{2} (PASS|FAIL|SKIP)' "$verdicts")"
  bad="$(grep -cE '^[FSLCRXNVM][0-9]{2} (FAIL|SKIP)' "$verdicts")"
  n_pass="$(grep -cE '^[FSLCRXNVM][0-9]{2} PASS' "$verdicts")"
  m_total="$(grep -oE 'SCORE [0-9]+/[0-9]+' "$verdicts" | head -1 | cut -d/ -f2)"

  if [ ! -s "$verdicts" ] || [ -z "$score" ]; then
    echo "  NO VERDICT LINES (exit $rc)"
    TOTAL_FAIL=$((TOTAL_FAIL + 1))
    SUMMARY+=("$LABEL: NO OUTPUT")
    return
  fi
  sed 's/^/  /' "$verdicts"
  echo "  -> $score, $finished, $rows rows, $bad not passing"

  # The instrument prints its own tally. If it disagrees with the rows on disk,
  # the extraction is wrong rather than the product being green — which is the
  # one failure mode a runner can have that looks like success.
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

# --- layer 1: the rules, the store, the figures, in Node --------------------
echo
echo "## node — tests/unit.js"
NODE_LOG="$EVIDENCE/unit-node.txt"
node "$ROOT/tests/unit.js" > "$NODE_LOG" 2>&1
NODE_RC=$?
grep -vE '^VIEWPORT node$' "$NODE_LOG" > "$EVIDENCE/unit-verdicts.txt"
# The exit code is not consulted: tests/unit.js exits 0 only when every row
# passed, so a red row is already counted by grade(), and counting the code too
# would report two failures for one row. A crash is caught by the empty verdicts.
grade "$EVIDENCE/unit-verdicts.txt" "node rules, store and figures" "$NODE_RC"

run_pass() {
  local W="$1" H="$2" LABEL="$3"
  local url dom verdicts
  url="$(win_to_url "$ROOT/tests/check.html")?w=${W}&h=${H}"
  [ -n "$SUBSET" ] && url="${url}&only=${SUBSET}"
  dom="$EVIDENCE/harness-${LABEL}.dom.html"
  verdicts="$EVIDENCE/harness-${LABEL}.txt"

  echo
  echo "## browser $W x $H ($LABEL)"
  # A wall-clock guard around the render, because Chrome's own --timeout does not
  # bound a pass the OS has starved. Measured 2026-12-01: an x01-escape render sat
  # 36 minutes with 0.6 s of CPU across nine processes, --dump-dom wrote zero
  # bytes, and stderr filled with page_discarding_helper "Discarding multiple
  # pages with target (kb): 0" at 689 MB free. Without this the whole
  # negative-control run stalls behind one starved render instead of failing it.
  timeout "${RENDER_TIMEOUT:-300}" "$CHROME" --headless=new --disable-gpu --no-sandbox --hide-scrollbars \
    --allow-file-access-from-files \
    --enable-logging=stderr \
    --user-data-dir="$PROFILE" \
    --virtual-time-budget=120000 --timeout=240000 \
    --window-size=$((W + 120)),$((H + 200)) \
    --dump-dom "$url" > "$dom" 2>"$EVIDENCE/harness-${LABEL}.stderr"
  local rc=$?
  if [ "$rc" -eq 124 ]; then
    echo "  RENDER TIMEOUT: chrome passed ${RENDER_TIMEOUT:-300}s wall clock without settling; this pass produced no verdicts" >&2
  fi
  if [ -s "$EVIDENCE/harness-${LABEL}.stderr" ]; then
    sed -n '1,8p' "$EVIDENCE/harness-${LABEL}.stderr" | sed 's/^/  stderr: /'
  fi
  # Chrome's own console channel sees what the in-page listener cannot. Row N01
  # attaches to the frame window after it has loaded, so a script that throws
  # while the page is still parsing is invisible to it: the desk shipped a
  # ReferenceError in its boot call, every view was empty, and N01 still said
  # "errors: none". An uncaught exception or a missing asset fails the pass here,
  # in the one place that watches from outside the document.
  local console_lines hard
  console_lines="$(grep -E 'INFO:CONSOLE' "$EVIDENCE/harness-${LABEL}.stderr" 2>/dev/null || true)"
  hard="$(printf '%s' "$console_lines" | grep -cE 'Uncaught|Failed to load resource' || true)"
  if [ -n "$console_lines" ]; then
    printf '%s\n' "$console_lines" | sed 's/^/  console: /'
  fi
  if [ "$hard" -ne 0 ]; then
    echo "  !! $hard uncaught error(s) or failed load(s) reported by the browser itself"
    TOTAL_FAIL=$((TOTAL_FAIL + 1))
    {
      echo
      echo "### $LABEL ($W x $H) — browser console"
      echo '```'
      printf '%s\n' "$console_lines"
      echo '```'
    } >> "$LOG"
  fi
  extract "$dom" > "$verdicts"
  grade "$verdicts" "$LABEL ($W x $H)" "$rc"
}

if [ "$UNIT_ONLY" -eq 0 ]; then
  if [ "${WIDTHS[0]}" = "1440" ] && [ -z "$SUBSET" ]; then
    run_pass 1440 1000 desktop
    run_pass 768 1024 tablet
    run_pass 390 844 mobile
  else
    for W in "${WIDTHS[@]}"; do
      case "$W" in
        390|360|320) H=844 ;;
        768|834) H=1024 ;;
        *) H=1000 ;;
      esac
      run_pass "$W" "$H" "w$W"
    done
  fi
fi

echo
echo "## summary"
for s in "${SUMMARY[@]}"; do echo "  $s"; done
echo "log: $LOG"
if [ "$TOTAL_FAIL" -ne 0 ]; then
  echo "RESULT: FAIL ($TOTAL_FAIL layer(s) or pass(es) not green)"
  exit 1
fi
echo "RESULT: PASS"
