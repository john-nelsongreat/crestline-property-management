#!/usr/bin/env bash
# =============================================================================
# Crestline Operations — persistence across a browser restart
# -----------------------------------------------------------------------------
# Three Chrome launches, one exit code:
#
#   write     a FRESH profile; the desk's own store API writes one enquiry.
#   read      the SAME profile, a NEW Chrome process; the named reference must
#             still be in localStorage and the stored envelope must be the same
#             bytes the write left behind.
#   control   a DIFFERENT fresh profile; the same reference must NOT be there.
#             Without this arm a "records exist" reading would pass on the seed
#             the desk writes on first read, which proves nothing about
#             persistence.
#
# The probe page is tests/persist-probe.html. It calls
# window.CRESTLINE_OPS_STORE.addEnquiry, so what is being graded is the shipped
# write path, not a hand-rolled localStorage.setItem.
#
# Usage: tools/persist-probe.sh
# =============================================================================
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
EVIDENCE="$ROOT/evidence"
mkdir -p "$EVIDENCE"
STAMP="$(date -u +%Y-%m-%dT%H%M%SZ)"
LOG="$EVIDENCE/persist-probe-$STAMP.md"

CHROME=""
for candidate in \
  "/c/Program Files/Google/Chrome/Application/chrome.exe" \
  "/c/Program Files (x86)/Google/Chrome/Application/chrome.exe" \
  "$HOME/AppData/Local/Programs/Google/Chrome/Application/chrome.exe" \
  "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"; do
  if [ -x "$candidate" ]; then CHROME="$candidate"; break; fi
done
if [ -z "$CHROME" ]; then echo "no Chrome or Edge found" >&2; exit 127; fi

win_to_url() { local w; w="$(cygpath -w "$1" 2>/dev/null || echo "$1")"; echo "file:///${w//\\//}"; }

# The scripts the probe page loads must exist or Chrome reports a failed load and
# the store is simply absent, which would read as a persistence failure.
MISSING=0
for f in data/properties.js assets/catalogue.js data/seed.js assets/store.js tests/persist-probe.html; do
  [ -f "$ROOT/$f" ] || { echo "MISSING $f" >&2; MISSING=1; }
done
[ "$MISSING" -eq 1 ] && exit 2

PERSIST="$(mktemp -d "${TMPDIR:-/tmp}/crestline-persist.XXXXXX")"
CONTROL="$(mktemp -d "${TMPDIR:-/tmp}/crestline-control.XXXXXX")"
trap 'rm -rf "$PERSIST" "$CONTROL"' EXIT

launch() { # launch <profile> <out-label> <query>
  local dom="$EVIDENCE/persist-$2.dom.html"
  timeout "${RENDER_TIMEOUT:-240}" "$CHROME" --headless=new --disable-gpu --no-sandbox \
    --allow-file-access-from-files --enable-logging=stderr \
    --user-data-dir="$1" --virtual-time-budget=20000 --timeout=60000 \
    --window-size=1000,700 --dump-dom \
    "$(win_to_url "$ROOT/tests/persist-probe.html")?$3" > "$dom" 2>"$EVIDENCE/persist-$2.stderr"
  local rc=$?
  [ "$rc" -eq 124 ] && echo "  RENDER TIMEOUT on $2" >&2
  local hard
  hard="$(grep -cE 'INFO:CONSOLE.*(Uncaught|Failed to load resource)' "$EVIDENCE/persist-$2.stderr" 2>/dev/null || true)"
  [ "${hard:-0}" -ne 0 ] && { echo "  !! $2: browser reported an uncaught error or failed load" >&2; grep -E 'INFO:CONSOLE' "$EVIDENCE/persist-$2.stderr" | head -5 >&2; }
  awk 'index($0,"<pre id=\"results\">"){sub(/^.*<pre id="results">/,"");p=1} p{if(index($0,"</pre>")){sub(/<\/pre>.*$/,"");print;p=0;next}print}' "$dom"
}

# Take the LAST match, not the first. The probe page documents its own output
# format in a header comment, so a comment line beginning with a field name
# would otherwise be graded as a measurement. Measured 2026-12-02 on the first
# run: HASREF came back 'true|false' and BEFORE came back 34, both lifted from
# the comment, while the real readings were HASREF false (the runner had passed
# the comment's placeholder ref into the read launch) and BEFORE 0.
field() { printf '%s\n' "$1" | awk -v k="$2" '$1==k{v=$2} END{print v}'; }

echo "## write (fresh profile)"
W="$(launch "$PERSIST" write "phase=write")"
printf '%s\n' "$W" | sed 's/^/  /'
REF="$(field "$W" REF)"
WDIG="$(field "$W" DIGEST)"
WBEFORE="$(field "$W" BEFORE)"
WAFTER="$(field "$W" AFTER)"

echo "## read (same profile, new process)"
R="$(launch "$PERSIST" read "phase=read&ref=${REF}")"
printf '%s\n' "$R" | sed 's/^/  /'

echo "## control (different fresh profile)"
C="$(launch "$CONTROL" control "phase=read&ref=${REF}")"
printf '%s\n' "$C" | sed 's/^/  /'

BAD=0
check() { # check <label> <actual> <expected>
  if [ "$2" = "$3" ]; then echo "  OK   $1: $2"; else echo "  BAD  $1: got '$2' want '$3'"; BAD=$((BAD+1)); fi
}
echo "## grading"
check "write accepted by the store" "$(field "$W" PROBLEM)" "null"
check "write produced a reference"  "$([ -n "$REF" ] && [ "$REF" != none ] && echo yes || echo no)" "yes"
check "write added one record"      "$WAFTER" "$((WBEFORE + 1))"
check "read sees the reference"     "$(field "$R" HASREF)" "true"
check "read starts from write bytes" "$(field "$R" RAWBEFORE)" "$WDIG"
check "read digest stable"          "$(field "$R" DIGEST)" "$WDIG"
check "read keys unchanged"         "$(field "$R" KEYS)" "$(field "$W" KEYS)"
check "control does not see it"     "$(field "$C" HASREF)" "false"
check "control profile was empty"   "$(field "$C" RAWBEFORE)" "absent"

{
  echo "# Crestline Operations — persistence probe, $(date -u '+%Y-%m-%d %H:%M UTC')"
  echo "# chrome: $CHROME"
  echo "# probe page digest: $(sha256sum "$ROOT/tests/persist-probe.html" | cut -c1-16)"
  echo "# store digest: $(sha256sum "$ROOT/assets/store.js" | cut -c1-16)"
  echo
  echo '```'
  echo "--- write"; printf '%s\n' "$W"
  echo "--- read";  printf '%s\n' "$R"
  echo "--- control"; printf '%s\n' "$C"
  echo '```'
} > "$LOG"

echo "log: $LOG"
if [ "$BAD" -ne 0 ]; then echo "RESULT: FAIL ($BAD check(s))"; exit 1; fi
echo "RESULT: PASS"
