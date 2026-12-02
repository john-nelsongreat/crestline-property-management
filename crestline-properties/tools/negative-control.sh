#!/usr/bin/env bash
# =============================================================================
# Crestline Properties — negative control
# -----------------------------------------------------------------------------
# A green suite is only worth what the failing case would have cost it. This
# script breaks one thing at a time in the tree and requires the named assertion
# to go red. An assertion that stays green under its own defect is not testing
# anything, and that is the finding.
#
#   tools/negative-control.sh preflight      # check every needle, run nothing
#   tools/negative-control.sh                # run every arm
#   tools/negative-control.sh b06-and u15-rent
#
# Two kinds of arm:
#
#   browser — a defect is inserted into shipped code, tools/verify.sh runs the
#             rows that are supposed to notice, and the row must come back FAIL.
#   unit    — the predicate inside tests/unit.js is inverted and the row must
#             still be able to disagree. A row that reports PASS either way is a
#             caption, not a check.
#
# A subset must also name the row that loads the page the graded row works on.
# The harness reuses the frame the way a reader reuses a session, so B04 needs
# B02 and B15 needs the listing B13 opens; ask for B15 alone and it throws on an
# unloaded document rather than grading anything. tests/check.html lists the chain
# in its header, and each arm's subset below was cut against that list.
#
# Every needle must occur EXACTLY ONCE in its file or the arm aborts before it
# runs: a mutation that silently does not apply manufactures a false green, which
# is the failure mode this whole script exists to prevent. `preflight` performs
# that census for all arms without starting a browser, so the table can be
# repaired against the tree before any time is spent.
#
# Each browser arm's subset also runs against the UNMUTATED tree first, so a red
# is attributed to the mutation instead of assumed. Baselines are cached per
# subset because the tree between arms is byte-identical.
#
# Nothing is left behind: every mutated file is restored and the script refuses
# to report PASS unless each one came back with the digest it started with.
# =============================================================================
set -uo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
cd "$HERE"

NEG_WIDTH="${NEG_WIDTH:-390}" NEG_HEIGHT="${NEG_HEIGHT:-844}" \
  python -u - "$HERE" "$@" <<'PY'
import hashlib
import os
import re
import subprocess
import sys
import time

HERE = sys.argv[1]
argv = sys.argv[2:]
MODE = "preflight" if argv and argv[0] == "preflight" else "arms"
ONLY = [a for a in argv if a != "preflight"]
WIDTH = os.environ.get("NEG_WIDTH", "390")
HEIGHT = os.environ.get("NEG_HEIGHT", "844")

# label, kind, file, needle, replacement, expected-red rows, subset, what it proves
ARMS = [
    dict(
        label="a02-overflow", kind="browser", file="assets/site.css",
        needle="@media (max-width: 860px) { .quicksearch__row { grid-template-columns: minmax(0, 1fr); } }",
        new="@media (max-width: 860px) { .quicksearch__row { grid-template-columns: 620px; } }",
        expect=["A02"], subset="A02,A07,A10",
        proof="The phone track stops being viewport-relative, which is exactly the "
              "regression site.css names A02 for: a fixed column wider than the window "
              "pushes painted boxes past innerWidth.",
    ),
    dict(
        label="a07-tap", kind="browser", file="assets/crestline.css",
        needle="  --tap: 44px;", new="  --tap: 22px;",
        expect=["A07"], subset="A02,A07,A10",
        proof="The token the A07 citation points at, halved. Every primary target drops "
              "under the floor the harness measures off the layout engine.",
    ),
    dict(
        label="a10-band", kind="browser", file="assets/crestline.css",
        needle="  --fs-h1: clamp(1.75rem, 1.2rem + 2.2vw, 2.625rem);",
        new="  --fs-h1: 4.5rem;",
        expect=["A10"], subset="A02,A07,A10",
        proof="A fixed display size replaces the clamp() band, so the computed h1 leaves "
              "the range A10 grades at this width.",
    ),
    dict(
        label="a11-escape", kind="browser", file="assets/site.js",
        needle='    return String(s === null || s === undefined ? "" : s).replace(/[&<>"\']/g, function (c) {',
        new='    return String(s === null || s === undefined ? "" : s).replace(/^$/, function (c) {',
        expect=["A11"], subset="A11",
        proof="The escaper stops escaping. A11 is the row that puts markup in a query "
              "string and requires the page to paint it as text; nothing else in the "
              "suite addresses it, and the id this arm first used (A04) is not a row.",
    ),
    dict(
        label="b01-nav", kind="browser", file="assets/site.js",
        needle='      if (nav.classList.contains("is-open")) { close(); } else { open(); }',
        new='      if (nav.classList.contains("is-open")) { close(); }',
        expect=["B01"], subset="B01",
        proof="The shipped toggle only ever closes, so a phone visitor cannot reach the "
              "menu. B01 opens it with a real click on the real button.",
    ),
    dict(
        label="b03-search", kind="browser", file="assets/catalogue.js",
        needle="      if (terms.length) {", new="      if (false && terms.length) {",
        expect=["B03"], subset="B02,B03,B04,B05,B06",
        proof="The typed terms never reach the haystack, so the grid keeps every listing "
              "while the count claims it filtered.",
    ),
    dict(
        label="b04-city", kind="browser", file="assets/catalogue.js",
        needle="      if (f.city && p.city !== f.city) { return false; }",
        new="      if (f.city && p.city === f.city) { return false; }",
        expect=["B04"], subset="B02,B03,B04,B05,B06",
        proof="The city predicate inverted: the filter removes exactly what it should keep.",
    ),
    dict(
        label="b04-chip", kind="browser", file="assets/pages.js",
        needle='        \'<button type="button" data-clear="\' + esc(key) + \'" \' +',
        new='        \'<span class="filter-tag__static" data-none="\' + esc(key) + \'" \' +',
        expect=["B04"], subset="B02,B03,B04",
        proof="The chip still prints its label but carries no clear control, which is the "
              "dead-interaction class B04 counts: it requires two removable chips on screen.",
    ),
    dict(
        label="b05-clear", kind="browser", file="assets/pages.js",
        needle='          var key = btn.getAttribute("data-clear");',
        new='          var key = "q"; /* arm: every chip clears the search, not itself */',
        expect=["B05"], subset="B02,B03,B04,B05",
        proof="The chip renders and is clickable, so B04 stays green; only the removal test "
              "sees that the filter dropped is not the one the chip named. This is what the "
              "previous arm got wrong: it appended a comment and changed nothing testable.",
    ),
    dict(
        label="b06-type", kind="browser", file="assets/catalogue.js",
        needle="      if (f.type && p.type !== f.type) { return false; }",
        new="      if (false && f.type && p.type !== f.type) { return false; }",
        expect=["B06"], subset="B06",
        proof="One half of a two-filter query stops applying. The card count still agrees "
              "with applyFilters because both sides call it, so the row is convicted by its "
              "own oracle instead: every card on screen must really be a rental duplex.",
    ),
    dict(
        label="u12-and", kind="unit", file="assets/catalogue.js",
        needle="          if (hay.indexOf(terms[i]) === -1) { return false; }",
        new="          if (hay.indexOf(terms[i]) !== -1) { return false; }",
        expect=["U12"], subset=None,
        proof="AND across the terms of one query becomes OR. B06's name promised this and "
              "never exercised it, because it filters two selects rather than two words, so "
              "the conjunction is now asserted in U12 against the record text itself.",
    ),
    dict(
        label="b07-sort", kind="browser", file="assets/catalogue.js",
        needle="    return list.slice().sort(cmp);", new="    return list.slice();",
        expect=["B07", "B27"], subset="B07,B27,B08",
        proof="The comparator is never applied, so the grid stays in record order under a "
              "price sort. B27 re-reads the order after a second filter is added.",
    ),
    dict(
        label="b17-counter", kind="browser", file="assets/validate.js",
        needle="    return { count: n, max: max, remaining: max - n, over: n > max };",
        new="    return { count: n, max: max, remaining: max - n, over: n > max + 1 };",
        expect=["B17"], subset="B13,B15,B16,B17",
        proof="The counter accepts one character past the ceiling the validator refuses. "
              "B17 submits the ceiling, the ceiling plus one, and twelve past it, so the two "
              "cannot disagree quietly at the boundary. B13 is in the subset because the form "
              "it fills lives on the listing it opens.",
    ),
    dict(
        label="b18-store", kind="browser", file="assets/store.js",
        needle="      storage.setItem(KEY, JSON.stringify(envelope(records)));",
        new="      void KEY; /* arm: the write never happens, save() still returns true */",
        expect=["B21"], subset="B18,B21",
        proof="Nothing is persisted while the function still reports success. B18 cannot see "
              "it - the receipt looks correct - so only the reload read-back can.",
    ),
    dict(
        label="b22-service", kind="browser", file="assets/pages.js",
        needle='          intent: "Instruction request", service: serviceTitle("valuation"),',
        new='          intent: "Instruction request", service: "Valuation & Advisory",',
        expect=["B22"], subset="B22",
        proof="The instruction is filed under a service the register does not offer, which is "
              "how a title-only-on-one-page string reaches a desk that filters on it. B22 reads "
              "the value back out of the receipt's mailto body - store.asText built that from "
              "the stored record - and requires it to be one of CRESTLINE.services[].title.",
    ),
    dict(
        label="b24-note", kind="browser", file="assets/pages.js",
        needle="        note.hidden = false;", new="        /* arm: the note stays hidden */",
        expect=["B24"], subset="B24,B30",
        proof="A form a deep link genuinely filled, with nothing on screen saying so. B24 "
              "requires the note visible and naming the service it applied.",
    ),
    dict(
        label="b30-note", kind="browser", file="assets/pages.js",
        needle="    if (gotService || gotCity) {", new="    if (true) {",
        expect=["B30"], subset="B24,B30",
        proof="The note is shown whether or not anything was filled - the promise this "
              "project's own defect log was written about. B30 sends a service nobody sells.",
    ),
    dict(
        label="u15-rent", kind="unit", file="tests/unit.js",
        needle='    if (fp.total !== want) { bad.push(p.ref + " total " + fp.total + ", arithmetic says " + want); }',
        new='    if (fp.total === want) { bad.push(p.ref + " total " + fp.total + ", arithmetic says " + want); }',
        expect=["U15"], subset=None,
        proof="The total comparison inverted. If the row still passed, it never compared the "
              "schedule against the arithmetic it claims to check.",
    ),
    dict(
        label="u24-chrome", kind="unit", file="tests/unit.js",
        needle='    if (tops[p] !== tops["index.html"]) { bad.push(p + " has a private fork of the masthead"); }',
        new='    if (tops[p] === tops["index.html"]) { bad.push(p + " has a private fork of the masthead"); }',
        expect=["U24"], subset=None,
        proof="The masthead byte-equality inverted, which is the entire content of the row.",
    ),
    dict(
        label="u27-icons", kind="unit", file="tests/unit.js",
        needle='    if (!ICONS[name]) { bad.push(name + " requested by " + wanted[name][0] + " is not in the set"); }',
        new='    if (ICONS[name]) { bad.push(name + " requested by " + wanted[name][0] + " is not in the set"); }',
        expect=["U27"], subset=None,
        proof="The glyph lookup inverted. A row that cannot see a glyph that is present "
              "cannot see one that is missing either.",
    ),
    dict(
        label="u31-prose", kind="unit", file="tests/unit.js",
        needle="      if (text.toLowerCase().indexOf(n.toLowerCase()) !== -1) { bad.push(f + \" contains '\" + n + \"'\"); }",
        new="      if (text.toLowerCase().indexOf(n.toLowerCase()) === -1) { bad.push(f + \" contains '\" + n + \"'\"); }",
        expect=["U31"], subset=None,
        proof="The placeholder-copy census inverted: every shipped file becomes a finding.",
    ),
    dict(
        label="u33-noscript", kind="unit", file="tests/unit.js",
        needle='    if (html.indexOf("<noscript>") === -1) { bad.push(page + " has " + slots + " script-only slots and says nothing about it"); }',
        new='    if (html.indexOf("<noscript>") !== -1) { bad.push(page + " has " + slots + " script-only slots and says nothing about it"); }',
        expect=["U33"], subset=None,
        proof="The noscript presence test inverted, so six compliant pages all read as failures.",
    ),
    dict(
        label="u36-esc", kind="unit", file="tests/unit.js",
        needle="""    ["&", "<", ">", '"', "'"].forEach(function (ch) {""",
        new="""    ["&", "<", ">", '"', "'", "~"].forEach(function (ch) {""",
        expect=["U36"], subset=None,
        proof="A character the escaper does not cover, added to its census. The row must "
              "notice - which is what proves the census drives the verdict.",
    ),
]

ROW_RE = re.compile(r"^(A\d{2}|B\d{2})\s+(PASS|FAIL|SKIP)")
UNIT_RE = re.compile(r"^(PASS|FAIL|ERROR)\s+(U\d{2})")


def read(path):
    with open(path, encoding="utf-8", newline="") as fh:
        return fh.read()


def write(path, text):
    with open(path, "w", encoding="utf-8", newline="") as fh:
        fh.write(text)


def digest(rel):
    return hashlib.sha256(open(os.path.join(HERE, rel), "rb").read()).hexdigest()[:16]


def run(cmd):
    p = subprocess.run(cmd, cwd=HERE, capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    return (p.stdout or "") + (p.stderr or "")


def harness_verdicts(subset):
    out = run(["bash", "tools/verify.sh", WIDTH, subset])
    rows = {}
    for line in out.splitlines():
        m = ROW_RE.match(line.strip())
        if m:
            rows[m.group(1)] = m.group(2)
    if not rows:
        # An empty table is not a clean suite. verify.sh may have refused to start,
        # or the results block may have moved; either way no arm may be graded on it.
        raise RuntimeError("no verdict lines parsed from verify.sh output:\n" + out[-1500:])
    return rows


def unit_verdicts():
    out = run(["node", "tests/unit.js"])
    rows = {}
    for line in out.splitlines():
        m = UNIT_RE.match(line.strip())
        if m:
            rows[m.group(2)] = "PASS" if m.group(1) == "PASS" else "FAIL"
    if not rows:
        raise RuntimeError("no verdict lines parsed from tests/unit.js output:\n" + out[-1500:])
    return rows


BASE = {}


def baseline(kind, subset):
    key = (kind, subset or "-")
    if key not in BASE:
        BASE[key] = harness_verdicts(subset) if kind == "browser" else unit_verdicts()
    return BASE[key]


# --- preflight ---------------------------------------------------------------
if MODE == "preflight":
    print("# Negative-control preflight")
    print()
    print("Needle census: each arm's needle must occur exactly once in its file.")
    print()
    bad = 0
    for a in ARMS:
        path = os.path.join(HERE, a["file"])
        if not os.path.exists(path):
            print("%-14s MISSING %s" % (a["label"], a["file"]))
            bad += 1
            continue
        src = read(path)
        n = src.count(a["needle"])
        same = a["needle"] == a["new"]
        ok = n == 1 and not same
        note = "OK" if ok else ("needle occurs %d times" % n if n != 1 else "replacement identical to needle")
        print("%-14s %-20s count=%d  %s" % (a["label"], a["file"], n, note))
        if not ok:
            bad += 1
            print("      needle: %r" % a["needle"])
    print()
    print("%d arms, %d with a problem" % (len(ARMS), bad))
    print("RESULT: " + ("PASS" if bad == 0 else "FIX THE NEEDLES ABOVE"))
    sys.exit(0 if bad == 0 else 1)

# --- arms --------------------------------------------------------------------
STAMP = time.strftime("%Y-%m-%dT%H%M%SZ", time.gmtime())
LOG = os.path.join(HERE, "evidence", "negative-control-%s.md" % STAMP)
os.makedirs(os.path.join(HERE, "evidence"), exist_ok=True)

lines = []
LOGFH = open(LOG, "w", encoding="utf-8", newline="\n")


def say(s=""):
    print(s, flush=True)
    lines.append(s)
    # Written as it is produced: a run that is interrupted still leaves the arms
    # it actually completed, and the file shows where it stopped.
    LOGFH.write(s + "\n")
    LOGFH.flush()


say("# Negative control %s" % STAMP)
say()
say("Tree: `%s`, measured at %sx%s." % (HERE, WIDTH, HEIGHT))
say()
say("Each browser arm runs its subset twice: once on the unmutated tree, so the row is")
say("known green before it is broken, and once with the defect inserted. The arm passes")
say("only if the named row turns FAIL.")
say()

selected = [a for a in ARMS if not ONLY or a["label"] in ONLY]
if not selected:
    say("No arm matched %s. Labels: %s" % (ONLY, ", ".join(a["label"] for a in ARMS)))
    sys.exit(2)

# Census before anything runs. A needle that is not there means the tree is not
# the tree the arms were written against - most often an interrupted earlier run
# that left its defect in place, which would otherwise be measured as the
# baseline and reported as a passing suite.
say("## Startup census")
say()
dirty = []
for a in selected:
    src = read(os.path.join(HERE, a["file"]))
    n, m = src.count(a["needle"]), src.count(a["new"])
    if n != 1:
        why = ("needle occurs %d times" % n) + ("; the arm's replacement text occurs %d time(s)" % m if m else "")
        dirty.append("%s (%s): %s" % (a["label"], a["file"], why))
if dirty:
    for d in dirty:
        say("- **%s**" % d)
    say()
    say("RESULT: NOT RUN - the tree does not match the arms. If a previous run was")
    say("interrupted, restore the named file before trying again.")
    LOGFH.close()
    sys.exit(1)
say("- %d arms, every needle present exactly once." % len(selected))
say()

touched = {}
for a in selected:
    touched.setdefault(a["file"], digest(a["file"]))
failed = 0
for a in selected:
    path = os.path.join(HERE, a["file"])
    if a["file"] not in touched:
        touched[a["file"]] = digest(a["file"])
    src = read(path)
    n = src.count(a["needle"])
    say("## %s" % a["label"])
    say()
    if n != 1:
        say("- **ABORTED**: needle occurs %d times in `%s`, not exactly once." % (n, a["file"]))
        say("- needle: `%s`" % a["needle"])
        say()
        failed += 1
        continue
    if a["needle"] == a["new"]:
        say("- **ABORTED**: the replacement is identical to the needle.")
        say()
        failed += 1
        continue
    # The unmutated reading is taken BEFORE anything is written. It was taken
    # after, in the first version of this script, so the "unmutated" column for
    # the first arm of each kind described the defect it was supposed to compare
    # against - and a leftover mutation from an interrupted run would have been
    # quietly blessed as the baseline.
    try:
        before = baseline(a["kind"], a["subset"])
    except RuntimeError as e:
        say("- **ABORTED**: the unmutated run produced no verdicts.\n")
        say("```")
        say(str(e))
        say("```")
        say()
        failed += 1
        continue
    write(path, src.replace(a["needle"], a["new"], 1))
    try:
        after = harness_verdicts(a["subset"]) if a["kind"] == "browser" else unit_verdicts()
    except RuntimeError as e:
        say("- **ABORTED**: the mutated run produced no verdicts.\n")
        say("```")
        say(str(e))
        say("```")
        write(path, src)
        say()
        failed += 1
        continue
    reds = []
    for row in a["expect"]:
        was, now = before.get(row, "absent"), after.get(row, "absent")
        reds.append("%s: unmutated %s -> mutated %s" % (row, was, now))
        if now != "FAIL":
            failed += 1
    collateral = sorted(k for k, v in after.items()
                        if v in ("FAIL", "SKIP") and k not in a["expect"])
    say("- `%s`: %s" % (a["file"], a["needle"][:78] + ("..." if len(a["needle"]) > 78 else "")))
    say("- replaced with: `%s`" % (a["new"][:78] + ("..." if len(a["new"]) > 78 else "")))
    for r in reds:
        say("- %s" % r)
    say("- other rows red: %s" % (", ".join(collateral) or "none"))
    say("- what it proves: %s" % a["proof"])
    write(path, src)
    say()

say("## Restoration")
say()
for f, d in touched.items():
    now = digest(f)
    say("- `%s`: %s (%s)" % (f, "identical bytes" if now == d else "**CHANGED**", now))
    if now != d:
        failed += 1

say()
say("%d arms run, %d problems." % (len(selected), failed))
say("RESULT: " + ("PASS - every assertion turned red under the defect it names"
                  if failed == 0 else "FAIL - an assertion, a needle, or a restore is wrong"))
LOGFH.close()
print("\nlog: %s" % LOG, file=sys.stderr)
sys.exit(0 if failed == 0 else 1)
PY
