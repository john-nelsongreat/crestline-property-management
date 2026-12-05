#!/usr/bin/env bash
# =============================================================================
# Crestline — assemble the hosted demo from the two applications in this repo.
# -----------------------------------------------------------------------------
# One site, two applications: the public property site at / and the desk at
# /operations/. Only shipped files go in. tests/, tools/, docs/, shots/, evidence/
# and the READMEs stay out of the copy, because a hosted demo has no business
# serving a mutation harness, and because the pages the visitor reads are the
# product -- everything else is workshop equipment.
#
#   tools/stage-pages.sh                # stage into tmp/pages-dist and census it
#   tools/stage-pages.sh /some/where    # stage into an explicit directory
#
# Then the census (tools/page-census.py) runs over the copy and refuses it if a
# reference points at a file that is not there, if a text file carries a CR, or if
# any telephone-shaped token in a shipped file falls outside the 0800-000-00xx
# placeholder family this project writes for its fictional lines. Exit 0 means the
# copy is publishable and prints the digest of every page in it; a non-zero exit
# says which of the three reasons it is not.
# =============================================================================
set -uo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
PROPS="$HERE/crestline-properties"
OPS="$HERE/crestline-operations"
OUT="${1:-$HERE/tmp/pages-dist}"
STAMP="$(date -u +%Y-%m-%dT%H%M%SZ)"

[ -r "$PROPS/index.html" ] || { echo "FAIL | $PROPS/index.html is not readable"; exit 3; }
[ -r "$OPS/index.html" ] || { echo "FAIL | $OPS/index.html is not readable"; exit 3; }

mkdir -p "$(dirname "$OUT")"
rm -rf "$OUT"
mkdir -p "$OUT/operations"

cp "$PROPS"/*.html "$OUT"/
cp -r "$PROPS/assets" "$OUT"/
cp -r "$PROPS/data" "$OUT"/
cp "$OPS/index.html" "$OUT/operations/"
cp -r "$OPS/assets" "$OUT/operations/"
cp -r "$OPS/data" "$OUT/operations/"

# The desk links back to the public site by its path in this repository, in the
# page and inside the script that builds a listing link at runtime. In the hosted
# copy the public site is one level up rather than a sibling directory, so every
# text file in the desk gets the same rewrite; the one in views.js is a string
# prefix, not an href, and a copy that keeps it publishes a link to nowhere.
find "$OUT/operations" -type f \( -name '*.html' -o -name '*.js' -o -name '*.css' \) \
  -exec sed -i 's|\.\./crestline-properties/|../|g' {} +
if grep -rq 'crestline-properties/' "$OUT/operations"; then
  echo "FAIL | the cross-link rewrite left an unrewritten repository path behind"
  grep -rn 'crestline-properties/' "$OUT/operations" | sed 's|^|  |'
  exit 4
fi

echo "staged: $OUT"
echo "commit: $(git -C "$HERE" rev-parse --short HEAD 2>/dev/null || echo unknown)  branch: $(git -C "$HERE" rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)"

PYTHON="${PYTHON:-python}"
command -v "$PYTHON" >/dev/null 2>&1 || PYTHON=python3
"$PYTHON" "$HERE/tools/page-census.py" "$OUT"
rc=$?

mkdir -p "$HERE/tmp"
echo "log: tmp/stage-pages-$STAMP.md"
{
  echo "# stage-pages $STAMP"
  echo "commit: $(git -C "$HERE" rev-parse HEAD 2>/dev/null || echo unknown)"
  echo "out: $OUT"
} > "$HERE/tmp/stage-pages-$STAMP.md"
"$PYTHON" "$HERE/tools/page-census.py" "$OUT" >> "$HERE/tmp/stage-pages-$STAMP.md" 2>&1
echo "  (the census rerun into that log; exit $rc)"
exit "$rc"
