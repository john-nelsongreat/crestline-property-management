#!/usr/bin/env bash
# =============================================================================
# Crestline Operations — shared brand gate
# -----------------------------------------------------------------------------
# Projects 2 and 3 are one company, so the brand layer is carried across both as
# bytes rather than as a copy someone re-types. This refuses the moment the two
# trees disagree: a token that moved in one product and not the other is exactly
# the incoherence the brief asks not to ship, and it is invisible to any test
# that only ever looks at one of them.
#
#   tools/brand-check.sh          # compare every shared file, change nothing
#   tools/brand-check.sh --reseed # copy from the site and re-verify
#
# --reseed is the only mode that writes, and it refuses when a source file is
# missing, so a renamed asset can never quietly leave the gate. Operations never
# edits a shared file in place: a change is made on the site, this script is run,
# and both products then carry the same bytes. Product-specific rules belong in
# assets/app.css, which is deliberately not listed here.
#
# assets/catalogue.js is in the set because it is pure computation over the
# record — money(), derived(), sortList(), firstPayment() — with no DOM reads.
# Carrying it means the desk and the public site cannot print different figures
# for the same listing, which is the only version of "coherent identity" a
# reviewer can actually check.
# =============================================================================
set -uo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
SITE="${CRESTLINE_SITE:-$HERE/../crestline-properties}"
MODE="${1:-check}"

SHARED=(
  "assets/crestline.css"
  "assets/crestline/icons.js"
  "assets/crestline/mark.svg"
  "assets/crestline/mark-light.svg"
  "assets/catalogue.js"
  "data/properties.js"
)

if [ ! -d "$SITE" ]; then
  echo "REFUSED: the site tree is not at $SITE (set CRESTLINE_SITE)" >&2
  exit 2
fi
SITE="$(cd "$SITE" && pwd)"

sha() { sha256sum "$1" | cut -c1-16; }

drift=0
missing=0
copied=0

printf '%-34s %-17s %-17s %s\n' "file" "operations" "site" "verdict"
for f in "${SHARED[@]}"; do
  src="$SITE/$f"
  dst="$HERE/$f"
  if [ ! -f "$src" ]; then
    printf '%-34s %-17s %-17s %s\n' "$f" "-" "-" "MISSING-IN-SITE"
    missing=$((missing + 1))
    continue
  fi
  if [ "$MODE" = "--reseed" ]; then
    mkdir -p "$(dirname "$dst")"
    cp "$src" "$dst"
    copied=$((copied + 1))
  fi
  if [ ! -f "$dst" ]; then
    printf '%-34s %-17s %-17s %s\n' "$f" "-" "$(sha "$src")" "MISSING-HERE"
    missing=$((missing + 1))
    continue
  fi
  a="$(sha "$dst")"
  b="$(sha "$src")"
  if [ "$a" = "$b" ]; then
    printf '%-34s %-17s %-17s %s\n' "$f" "$a" "$b" "identical"
  else
    printf '%-34s %-17s %-17s %s\n' "$f" "$a" "$b" "DRIFT"
    drift=$((drift + 1))
  fi
done

echo
echo "site tree: $SITE"
if [ "$MODE" = "--reseed" ]; then
  echo "$copied file(s) reseeded, $drift still drifting, $missing missing."
else
  echo "${#SHARED[@]} shared files, $drift drifting, $missing missing."
fi
if [ "$missing" -ne 0 ]; then
  echo "RESULT: FAIL - the gate lost a file, which is a worse defect than drift"
  exit 1
fi
if [ "$drift" -ne 0 ]; then
  echo "RESULT: FAIL - $drift shared file(s) are no longer one brand"
  exit 1
fi
echo "RESULT: PASS - the brand layer is byte-identical across both products"
