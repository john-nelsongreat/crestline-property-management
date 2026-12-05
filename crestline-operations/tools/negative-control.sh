#!/usr/bin/env bash
# =============================================================================
# Crestline Operations — negative control
# -----------------------------------------------------------------------------
# A green suite is worth only what the failing case would have cost it. This
# script breaks one thing at a time in the tree and requires the named assertion
# to turn FAIL. An assertion that stays green under its own defect is not
# testing anything, and that is the finding.
#
#   tools/negative-control.sh preflight      # census every needle, run nothing
#   tools/negative-control.sh selftest       # grade the completion guard itself
#   tools/negative-control.sh                # run every arm
#   tools/negative-control.sh x01-escape s01-floor
#
# Two kinds of arm:
#
#   browser — a defect goes into shipped code, tools/verify.sh runs the rows that
#             are supposed to notice, and the row must come back FAIL.
#   unit    — the same, graded by `node tests/unit.js`, which needs no browser and
#             so is the cheap half of the table. Most unit arms still mutate
#             product code; one inverts a predicate inside tests/unit.js itself,
#             because a row that reports PASS either way is a caption, not a check.
#
# One browser arm carries `hang=True`, and it is a different claim rather than a
# softer one. Its defect makes the page unreturnable: with the escaper off, the
# markup the harness stores becomes a live element, and the dialog it runs keeps
# headless Chrome from ever printing the document. The arm counts as killed only
# when the unmutated baseline for the same bytes finished green and the mutated
# pass printed both of verify.sh's timeout lines, and the log says in words that
# no row verdict was involved. An arm without the flag still aborts on the same
# output, which is what the guard was built for.
#
# Each browser arm carries its own width, and that is not decoration. The desk has
# two opposite contracts here: below 760px the rail is off-canvas and opening it
# must move focus, and above 760px it is a permanent sidebar and opening it must
# paint nothing. l04-scrim is therefore graded at 768, where a drawer that ignores
# the breakpoint is visible, while l01-boot and l02-overflow are graded at 390.
# The CRUD and figure rows only run in the full-width pass, so their arms ask for
# 1440; tests/check.html limits the narrow passes to the geometry rows by itself.
#
# Subsets name the whole chain a row depends on, not just the row. C04 reads the
# record C03 wrote and C08 nulls it when it finishes, so asking for C13 on its own
# would grade an unloaded desk. The chains are listed in the harness header.
#
# Every needle must occur EXACTLY ONCE in its file or the arm aborts before it
# runs: a mutation that silently does not apply manufactures a false green, which
# is the failure mode this script exists to prevent. `preflight` performs that
# census for all arms without starting a browser.
#
# Each browser arm's subset also runs against the UNMUTATED tree first, before any
# file is written, so a red is attributed to the mutation rather than assumed.
# Baselines are cached per (kind, width, subset).
#
# Nothing is left behind: every mutated file is restored, and the script refuses
# to report PASS unless each one came back with the digest it started with.
# =============================================================================
set -uo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
cd "$HERE"

python -u - "$HERE" "$@" <<'PY'
import hashlib
import os
import re
import subprocess
import sys
import time

HERE = sys.argv[1]
argv = sys.argv[2:]
MODE = ("preflight" if argv and argv[0] == "preflight"
        else "selftest" if argv and argv[0] == "selftest" else "arms")
ONLY = [a for a in argv if a not in ("preflight", "selftest")]

HEIGHTS = {"390": "844", "768": "1024", "1440": "1000"}

# label, kind, file, needle, new, width, subset, expected-red rows, what it proves
ARMS = [
    # --- the layout engine ---------------------------------------------------
    dict(
        label="l01-boot", kind="browser", width="390", file="assets/app.js",
        needle='if (typeof document !== "undefined" && typeof window !== "undefined") {',
        new='if (false) { /* arm: nothing ever calls start() */',
        expect=["L01"], subset="L01",
        proof="The desk is never booted, which is the defect this project actually "
              "shipped with: index.html loads ten deferred scripts and nothing called "
              "start(), so every region stayed a skeleton and L01 was the row that "
              "counted them.",
    ),
    dict(
        label="l02-overflow", kind="browser", width="390", file="assets/crestline.css",
        needle=".table-wrap {\n  overflow-x: auto;",
        new=".table-wrap {\n  overflow-x: visible;",
        expect=["L02"], subset="L02",
        proof="The queue table is wider than a phone by design, and the scroller is "
              "what keeps it legal. Without it the painted box passes innerWidth, which "
              "is the only thing L02 measures — so this arm also proves the row clamps "
              "to scrolling ancestors rather than trusting any rect it is handed.",
    ),
    dict(
        label="l04-scrim", kind="browser", width="768", file="assets/app.js",
        needle="    var want = open && drawerMode();",
        new="    var want = open; /* arm: the drawer ignores the breakpoint */",
        expect=["L04"], subset="L04",
        proof="At 768px the rail is a permanent sidebar and its close button is "
              "display:none. Opening it there un-hid a fixed, full-page scrim over a "
              "desk the reader could already see — the real defect behind a row that "
              "used to grade a 1024px assumption instead of the stylesheet's 760px one.",
    ),

    # --- the queue -----------------------------------------------------------
    dict(
        label="c04-note", kind="browser", width="1440", file="assets/views.js",
        needle='      note: rowsList.length + " of " + sum.total + " records shown",',
        new='      note: "The queue for this browser",',
        expect=["C04"], subset="C03,C04",
        proof="A panel that says how many records exist but never how many are shown. "
              "C04 requires the Queue panel's own note to read 1 of N once the search has "
              "narrowed the table to the record C03 logged.",
    ),
    dict(
        label="c05-scope", kind="browser", width="1440", file="assets/metrics.js",
        needle='      if (f.scope === "open" && !(st && st.isOpen(r.status))) { return false; }',
        new="      /* arm: the Open chip stops narrowing anything */",
        expect=["C05"], subset="C01,C02,C03,C04,C05",
        proof="The chip still repaints with aria-pressed=true and the desk still re-renders, "
              "so the control looks alive; only the row count says it is dead. That is the "
              "class of defect the brief calls a dead button.",
    ),
    dict(
        label="c05-status-col", kind="browser", width="1440", file="assets/views.js",
        needle='        esc(r.intent || "not recorded") + "</td><td>" + U().statusBadge(r.status) + "</td><td>" + esc(r.service) + "</td><td>" + esc(r.city) +',
        new='        esc(r.intent || "not recorded") + "</td><td>" + esc(r.service) + "</td><td>" + esc(r.city) +',
        expect=["C05"], subset="C04,C05",
        proof="The status filter still works and no column shows status, so a reader cannot "
              "see why a row survived the filter. This is the arm that keeps the Status cell "
              "load-bearing: without it the desk could quietly drop the column again.",
    ),
    dict(
        label="c06-activity", kind="browser", width="1440", file="assets/store.js",
        needle="    current.push(entry);",
        new="    /* arm: the event is built and then thrown away */",
        expect=["C06"], subset="C05,C06",
        proof="Moving a status updates the record, the badge and the toast, and leaves no "
              "trail. C06 counts the activity log around the write, because an audit trail "
              "that only grows in the UI is not one.",
    ),
    dict(
        label="c08-cancel", kind="browser", width="1440", file="assets/app.js",
        needle='      if (!yes) { U().toast(els.toast, "ok", ref + " was left alone."); return; }',
        new="      if (!yes && false) { return; } /* arm: Cancel deletes too */",
        # No subset: the whole browser layer. Measured 2026-12-02 with subset
        # "C03,C08" the arm reported PASS -> PASS twice while the mutated bytes
        # were provably on disk (verify.sh pinned 029a0b96e1cc29f0 in the mutated
        # pass) and every C08 measurement was byte-identical to the unmutated pass.
        # Hand-applying the same mutation and running the full browser layer turned
        # C08 red (afterCancel=false, toast=""), so the row and the defect are both
        # sound and the two-row subset is what fails to exercise the cancel branch.
        # check.html's own header requires a limited run to carry its dependencies;
        # for this row the dependency is not another C row but the whole journey.
        expect=["C08"], subset="",
        proof="A confirmation dialog whose second button is not a refusal. C08 walks both "
              "branches and requires the record to survive Cancel, which a row that only "
              "tests the confirm path would never see.",
    ),
    dict(
        label="c13-persist", kind="browser", width="1440", file="assets/store.js",
        needle="    if (!saveEnquiries(storage, state.records.concat([record]))) {",
        new="    if (!saveEnquiries(storage, state.records)) { /* arm: the new record is never written */",
        expect=["C13"], subset="C03,C13",
        proof="The desk answers with a reference it did not store, so the receipt, the "
              "redirect and the reload all disagree. Narrow on purpose: the previous arm "
              "here broke writeKey itself, which is also how the demo queue is first saved, "
              "so every boot came back empty, C03 reddened for the wrong reason, and "
              "hostilePass threw on records[0] at tests/check.html:1010 instead of finishing. "
              "C03 still goes red beside C13 because the receipt and the store cannot both be true.",
    ),
    dict(
        label="c15-export", kind="browser", width="1440", file="assets/app.js",
        needle="      var shown = M().queue(state.records, state.queue);",
        new="      var shown = state.records; /* arm: export ignores the filters */",
        expect=["C15"], subset="C01,C15",
        proof="The file downloads, opens, and carries every record while the toast quotes the "
              "filtered count. C15 counts records in the CSV against rows on screen, and a "
              "message in the seed contains a newline, so physical lines are not records.",
    ),
    dict(
        label="x04-refuse", kind="browser", width="1440", file="assets/store.js",
        needle="    if (live.problem) { return { problem: live.problem }; }",
        new="    /* arm: reset proceeds over a queue it cannot read */",
        expect=["X04"], subset="X03,X04",
        proof="Reset promises to keep every enquiry that is not demo data. It cannot make "
              "that promise about records it cannot parse, so it refuses — and this arm "
              "proves the refusal is real rather than copy: the stored string must not move.",
    ),

    # --- figures and the sink -------------------------------------------------
    dict(
        label="c16-chart", kind="browser", width="1440", file="assets/metrics.js",
        needle="      out[k] = (out[k] || 0) + 1;",
        new='      out[k] = (out[k] || 0) + 1; if (k === "New") { out[k] += 1; }',
        expect=["C16"], subset="C16",
        proof="One invented count in a chart. The bars, the accessible table beside them and "
              "the widths all derive from this tally, and C16 compares them with a recount of "
              "the stored records done in the harness itself, so metrics.js cannot mark its own "
              "work.",
    ),
    dict(
        label="x01-escape", kind="browser", width="1440", file="assets/ui.js",
        needle='    return String(value).replace(/[&<>"\']/g, function (c) { return ESC_MAP[c]; });',
        new="    return String(value); /* arm: the escaper stops escaping */",
        expect=["X01"], subset="X01", hang=True,
        proof="The single sink every record passes through on its way to innerHTML. X01 stores "
              "a record containing markup and requires the desk to print it as text, run nothing, "
              "and still print it as text after a reload. With the escaper off, the stored "
              "<svg onload=alert(1)> becomes a live element and its dialog stops headless Chrome "
              "from ever printing the document, so this arm is graded by the wedge and x01u-escape "
              "is the row-level kill of the same sink, at the node layer where nothing executes.",
    ),

    # --- graded by node, no browser ------------------------------------------
    dict(
        label="f06-floor", kind="unit", file="assets/forms.js",
        needle="    else if (message.length < 10) {",
        new="    else if (false) { /* arm: the floor is gone, the ceiling is not */",
        expect=["F06"], subset=None,
        proof="A four-character message becomes a valid enquiry, so the queue fills with records "
              "nobody can action. F06 submits the floor, one under it, the ceiling and one over, "
              "because a rule tested only in the middle is not a boundary.",
    ),
    dict(
        label="s01-floor", kind="unit", file="assets/store.js",
        needle="  var ID_FLOOR = 1041;",
        new="  var ID_FLOOR = 1042;",
        expect=["S01"], subset=None,
        proof="The two products share one key and one reference line. Move the desk's floor by "
              "one and the website's own nextRef no longer agrees with it, which is a collision "
              "waiting on the first record either side writes.",
    ),
    dict(
        label="f12-invert", kind="unit", file="tests/unit.js",
        needle="    ok.ok && !weak.ok && !noArea.ok && !thin.ok &&",
        new="    ok.ok && weak.ok && !noArea.ok && !thin.ok &&",
        expect=["F12"], subset=None,
        proof="Not a product defect: the row's own predicate, inverted. A vague title is a real "
              "validation failure, so the row must go red when told to accept it. If it stayed "
              "green, F12 would be a caption about validation rather than a check of it.",
    ),
    dict(
        label="x01u-escape", kind="unit", file="assets/ui.js",
        needle='    return String(value).replace(/[&<>"\']/g, function (c) { return ESC_MAP[c]; });',
        new="    return String(value); /* arm: the escaper stops escaping */",
        expect=["V10"], subset=None,
        proof="The same sink x01-escape breaks, graded where nothing can execute: unit.js renders "
              "all seven views over a record whose every field is the markup payload, and V10 "
              "requires the injected text to come back escaped in all of them. Added 2026-12-05 "
              "because the browser arm can only ever wedge on the dialog it injects, and a run "
              "that never returns must not be the only thing standing behind a security row.",
    ),
]

BROWSER_RE = re.compile(r"^([CLRXN]\d{2})\s+(PASS|FAIL|SKIP)")
UNIT_RE = re.compile(r"^([FSVMX]\d{2})\s+(PASS|FAIL|SKIP)")
# The harness prints its own completion flag, and verify.sh counts a pass without
# it as not green. This tool has to read the same thing: see harness_verdicts.
FIN_RE = re.compile(r"^FINISHED (\S+)$")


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


HANG = "the pass never returned"


def harness_verdicts(width, subset, allow_hang=False):
    out = run(["bash", "tools/verify.sh", width, subset])
    # verify.sh prints the node layer first and each browser layer after a
    # "## browser" header, and the two layers reuse row ids (both define X01-X04).
    # Reading the whole output therefore grades the node row whenever the browser
    # row did not run, and it grades it green. Measured 2026-12-01 on x04-refuse:
    # the browser X04 sits inside `if (wanted('X03'))`, the arm's subset omitted
    # X03, so the only X04 in the output was unit.js's storage-key row, which the
    # mutation cannot touch - the arm reported PASS -> PASS and looked effective
    # while measuring nothing. Parse the browser layer only, and fail loudly when
    # it produced no rows at all.
    # Merge every browser section, not just the last one. verify.sh runs a single
    # width when it is given a row subset and all three widths when it is not, so
    # reading only the section after the final "## browser" header grades the phone
    # pass, where the C and X rows never run. Measured 2026-12-02 on c08-cancel
    # with the subset removed: both passes reported "C08 absent" while the desktop
    # sections held PASS (34/34) and then FAIL (33/34, afterCancel=false).
    lines = out.splitlines()
    rows = {}
    in_browser = False
    label = ""
    sections = []
    finished = {}
    for line in lines:
        if line.startswith("## browser"):
            in_browser = True
            label = line.strip()
            sections.append(label)
            continue
        if line.startswith("## ") and in_browser:
            in_browser = False
        if not in_browser:
            continue
        s = line.strip()
        m = FIN_RE.match(s)
        if m:
            finished.setdefault(label, []).append(m.group(1))
            continue
        m = BROWSER_RE.match(s)
        if m:
            rows[m.group(1)] = m.group(2)
    if not rows:
        # An arm may declare `hang`: its defect does not only fail a row, it makes the
        # page unreturnable, and for the escaper that is the observation. Measured
        # 2026-12-05 with four arms under the same flags headless Chrome runs under:
        # `<svg onload=alert(1)>` dumped 0 bytes at the wall, the same element with
        # `onload="window.__pwned=4"` dumped in 31s with the handler having run. Only
        # an arm that asks for it may be graded this way, so `allow_hang` is off by
        # default, and it still requires both lines below rather than any empty output.
        if allow_hang and "RENDER TIMEOUT" in out and "NO VERDICT LINES (exit 124)" in out:
            return HANG
        raise RuntimeError("no browser verdict lines parsed from verify.sh output"
                           " (node-layer rows are not accepted for a browser arm):\n"
                           + out[-1500:])
    # Every browser pass must declare itself finished. A pass that ran out of
    # Chrome's virtual-time budget hands verify.sh a DOM captured mid-flight: the
    # rows recorded before the cut are real verdicts, the rows after it simply do
    # not exist, and the whole pass is graded from a render of a half-driven desk.
    # Measured 2026-12-05 on c08-cancel, where the mutated full pass printed 27 of
    # the 34 desktop rows with FINISHED 0 and reported the arm PASS -> PASS. The
    # same bytes graded C08 FAIL in a two-row pass, so the inert-looking arm was
    # an ungraded pass wearing a green row. Grade the completion flag, never the
    # rows alone.
    incomplete = [sec for sec in sections if finished.get(sec) != ["1"]]
    if incomplete:
        raise RuntimeError("a browser pass did not finish, so this arm is NOT GRADED (not "
                           "passed, not failed): " + "; ".join(
                               "%s -> FINISHED %s" % (sec, ",".join(finished.get(sec) or ["absent"]))
                               for sec in incomplete)
                           + ". Rows parsed before the cut: %d. A pass that does not finish is "
                             "a truncation: re-run it alone, do not raise the ceiling." % len(rows))
    return rows


def unit_verdicts():
    out = run(["node", "tests/unit.js"])
    rows = {}
    for line in out.splitlines():
        m = UNIT_RE.match(line.strip())
        if m:
            rows[m.group(1)] = m.group(2)
    if not rows:
        raise RuntimeError("no verdict lines parsed from tests/unit.js output:\n" + out[-1500:])
    return rows


BASE = {}


def baseline(a):
    key = (a["kind"], a.get("width", "-"), a.get("subset") or "-")
    if key not in BASE:
        BASE[key] = (harness_verdicts(a["width"], a["subset"])
                     if a["kind"] == "browser" else unit_verdicts())
    return BASE[key]


# --- selftest ----------------------------------------------------------------
# The completion guard in harness_verdicts is the only thing standing between a
# truncated Chrome render and a green-looking arm, so it is tested the same way as
# the rows it protects: the guard has to stay quiet on a pass that finished and it
# has to fire on a pass that did not. Written as a mode because a check that can
# only be run by hand after a failure is a check that will not be run.
if MODE == "selftest":
    print("# Crestline Operations — negative-control selftest")
    print()
    print("Feeds harness_verdicts recorded verify.sh output instead of Chrome, so this")
    print("costs nothing and can run while a real pass is in flight.")
    print()
    real_run = run
    COMPLETE = """
## node — tests/unit.js
  SCORE 49/49
  FINISHED 1
  F01 PASS | a node row | measured=1
  -> SCORE 49/49, FINISHED 1, 49 rows, 0 not passing

## browser 1440 x 1000 (desktop)
  SCORE 2/2
  FINISHED 1
  C03 PASS | stored | ref=CRS-E-1056
  C08 PASS | kept on cancel | afterCancel=true
  -> SCORE 2/2, FINISHED 1, 2 rows, 0 not passing

## summary
  desktop (1440 x 1000): SCORE 2/2 rows=2 not-passing=0
RESULT: PASS
"""
    CUT_SHORT = COMPLETE.replace("  FINISHED 1\n  C03", "  FINISHED 0\n  C03")
    NO_MARKER = COMPLETE.replace("  FINISHED 1\n  C03", "  C03")
    NODE_ONLY_BAD = COMPLETE.replace("## node — tests/unit.js\n  SCORE 49/49\n  FINISHED 1",
                                     "## node — tests/unit.js\n  SCORE 49/49\n  FINISHED 0")
    # What verify.sh prints when Chrome never returned: the browser section exists,
    # carries no rows, and both of its timeout lines are on the stream.
    WEDGE = """
## node — tests/unit.js
  SCORE 49/49
  FINISHED 1
  F01 PASS | a node row | measured=1

## browser 1440 x 1000 (desktop)
  RENDER TIMEOUT: chrome passed 300s wall clock without settling; this pass produced no verdicts
  NO VERDICT LINES (exit 124)

## summary
  desktop (1440 x 1000): NO VERDICT LINES (exit 124)
RESULT: FAIL
"""
    # Chrome died before printing anything at all, which is not a wedge: no timeout
    # line, no rows. An arm that counted this as a hang would count a broken install
    # as a killed defect.
    SILENT = COMPLETE.split("## browser")[0] + "RESULT: FAIL\n"
    CASES = [
        ("complete pass stays gradeable", COMPLETE, False, "rows"),
        ("pass cut short at FINISHED 0 is refused", CUT_SHORT, False, "raise"),
        ("pass with no completion marker is refused", NO_MARKER, False, "raise"),
        ("an unfinished node layer does not indict the browser pass", NODE_ONLY_BAD, False, "rows"),
        ("a wedged pass is refused unless the arm declares it", WEDGE, False, "raise"),
        ("a wedged pass declared by the arm is a hang, not a verdict", WEDGE, True, "hang"),
        ("an empty stream is not a hang even when the arm declares one", SILENT, True, "raise"),
    ]
    bad = 0
    for name, text, allow_hang, want in CASES:
        run = lambda cmd, _t=text: _t
        try:
            got = harness_verdicts("1440", "C03,C08", allow_hang)
            outcome = "hang" if got is HANG else "rows"
            detail = ("declared HANG" if outcome == "hang" else "%d rows" % len(got))
        except RuntimeError as e:
            outcome, detail = "raise", str(e).splitlines()[0][:96]
        verdict = "OK" if outcome == want else "WRONG"
        if outcome != want:
            bad += 1
        print("- %-58s %s (wanted=%s, got=%s) %s" % (name, verdict, want, outcome, detail))
    run = real_run
    print()
    print("RESULT: %s" % ("PASS" if bad == 0 else "FAIL (%d case(s) misgraded)" % bad))
    sys.exit(0 if bad == 0 else 1)


# --- preflight ---------------------------------------------------------------
if MODE == "preflight":
    print("# Crestline Operations — negative-control preflight")
    print()
    print("Needle census: each arm's needle must occur exactly once in its file, and")
    print("must not be identical to its replacement. Nothing is run and no file is touched.")
    print()
    bad = 0
    for a in ARMS:
        path = os.path.join(HERE, a["file"])
        if not os.path.exists(path):
            print("%-16s MISSING %s" % (a["label"], a["file"]))
            bad += 1
            continue
        src = read(path)
        n = src.count(a["needle"])
        same = a["needle"] == a["new"]
        ok = n == 1 and not same
        note = "OK" if ok else ("needle occurs %d times" % n if n != 1
                                else "replacement identical to needle")
        graded = ",".join(a["expect"])
        where = ("%sx%s %s" % (a["width"], HEIGHTS[a["width"]], a["subset"])
                 if a["kind"] == "browser" else "node")
        print("%-16s %-18s count=%d  rows=%-8s %-28s %s"
              % (a["label"], a["file"], n, graded, where, note))
        if not ok:
            bad += 1
            print("      needle: %r" % a["needle"])
    print()
    n_browser = len([a for a in ARMS if a["kind"] == "browser"])
    print("%d arms (%d browser, %d unit), %d with a problem." % (len(ARMS), n_browser,
                                                                 len(ARMS) - n_browser, bad))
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
    # Written as it is produced: an interrupted run still leaves the arms it
    # actually completed, and the file shows where it stopped.
    LOGFH.write(s + "\n")
    LOGFH.flush()


say("# Crestline Operations — negative control %s" % STAMP)
say()
say("Tree: `%s`." % HERE)
say()
say("Each browser arm runs its subset twice: once on the unmutated tree, so the row")
say("is known green before it is broken, and once with the defect inserted. The arm")
say("passes only if the named row turns FAIL.")
say()

selected = [a for a in ARMS if not ONLY or a["label"] in ONLY]
if not selected:
    say("No arm matched %s. Labels: %s" % (ONLY, ", ".join(a["label"] for a in ARMS)))
    sys.exit(2)

# Census before anything runs. A needle that is not there means the tree is not the
# tree the arms were written against — most often an interrupted earlier run that
# left its defect in place, which would otherwise be measured as the baseline and
# reported as a passing suite.
say("## Startup census")
say()
dirty = []
for a in selected:
    src = read(os.path.join(HERE, a["file"]))
    n, m = src.count(a["needle"]), src.count(a["new"])
    if n != 1:
        why = ("needle occurs %d times" % n) + (
            "; the arm's replacement text occurs %d time(s)" % m if m else "")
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
by_verdict = 0
by_wedge = 0
for a in selected:
    path = os.path.join(HERE, a["file"])
    if a["file"] not in touched:
        touched[a["file"]] = digest(a["file"])
    src = read(path)
    n = src.count(a["needle"])
    say("## %s" % a["label"])
    say()
    where = ("node tests/unit.js" if a["kind"] == "unit"
             else "browser %sx%s, rows %s" % (a["width"], HEIGHTS[a["width"]], a["subset"]))
    say("- graded by: %s" % where)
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
    # The unmutated reading is taken BEFORE anything is written. Taken after, the
    # "unmutated" column for the first arm of a kind would describe the defect it
    # is supposed to compare against.
    try:
        before = baseline(a)
    except RuntimeError as e:
        say("- **ABORTED**: the unmutated run was not graded.\n")
        say("```")
        say(str(e))
        say("```")
        say()
        failed += 1
        continue
    clean_digest = digest(a["file"])
    write(path, src.replace(a["needle"], a["new"], 1))
    # Prove the mutation is on disk before spending a run on it. Without this,
    # "unmutated PASS -> mutated PASS" is ambiguous between two very different
    # faults: a control that cannot fail, and a write that never landed. Measured
    # 2026-12-02 on c08-cancel: the same mutation applied by hand and verified by
    # digest turned C08 red (afterCancel=false), while this runner's mutated pass
    # reproduced the unmutated measurements byte for byte, so the runner's own
    # write was the suspect and not the row. It was neither. Measured again the
    # same day with the digest check in place: the write landed (b39ffd0f4d099cb3),
    # and the pass that graded it had printed 27 of the 34 desktop rows with
    # FINISHED 0 - Chrome's budget expired mid-driver, so C08's green was read off
    # a desk that had not been driven to the point the row cares about. The
    # identical bytes graded C08 FAIL in a two-row pass. Hence the completion
    # guard in harness_verdicts: an ungraded pass is reported as ungraded.
    landed = read(path)
    # Compare against the exact post-image, not against the needle's absence. An
    # augmenting arm -- one whose replacement keeps the line and adds to it, which is
    # what c16-chart does to the tally -- contains its own needle, so a needle-absence
    # test reports a write that landed as a write that never happened. Measured
    # 2026-12-05 on c16-chart: metrics.js was mutated on disk, and the arm aborted
    # saying "needle still present: True, replacement present: True", which is only
    # possible if the mutation is there.
    expected = src.replace(a["needle"], a["new"], 1)
    if landed == src or landed != expected:
        say("- **ABORTED**: the mutation did not land as intended. File `%s` is "
            "%s, needle still present: %s, replacement present: %s."
            % (a["file"], digest(a["file"]), a["needle"] in landed,
               a["new"] in landed))
        say()
        write(path, src)
        failed += 1
        continue
    say("- mutation on disk: `%s` -> `%s`" % (clean_digest,
                                              hashlib.sha256(landed.encode("utf-8")).hexdigest()[:16]))
    try:
        after = (harness_verdicts(a["width"], a["subset"], bool(a.get("hang")))
                 if a["kind"] == "browser" else unit_verdicts())
    except RuntimeError as e:
        say("- **ABORTED**: the mutated run was not graded.\n")
        say("```")
        say(str(e))
        say("```")
        write(path, src)
        say()
        failed += 1
        continue
    if after is HANG:
        # The named rows never reported, so this is not a row-level red and is not
        # written as one. The desk was handed a record whose text is live markup, the
        # markup ran, and the dialog it raised kept Chrome from ever printing the
        # document. The unmutated baseline for the same bytes and rows did finish, or
        # the arm would have aborted above, so the wedge is the mutation's doing.
        by_wedge += 1
        say("- **KILLED BY THE WEDGE, not by a row verdict**: the mutated pass printed "
            "no verdict lines and ran past Chrome's wall, because with the escaper off "
            "the stored markup becomes a live element and its dialog blocks the dump.")
        say("- unmutated rows for the same bytes: %s" % ", ".join(
            "%s %s" % (r, before.get(r, "absent")) for r in a["expect"]))
        say("- what it proves: %s" % a["proof"])
        write(path, src)
        say()
        continue
    reds = []
    killed = True
    for row in a["expect"]:
        was, now = before.get(row, "absent"), after.get(row, "absent")
        reds.append("%s: unmutated %s -> mutated %s" % (row, was, now))
        if now != "FAIL":
            failed += 1
            killed = False
    if killed:
        by_verdict += 1
    collateral = sorted(k for k, v in after.items()
                        if v in ("FAIL", "SKIP") and k not in a["expect"])
    say("- `%s`: `%s`" % (a["file"], a["needle"][:86] + ("..." if len(a["needle"]) > 86 else "")))
    say("- replaced with: `%s`" % (a["new"][:86] + ("..." if len(a["new"]) > 86 else "")))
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
say("%d arms run, %d problems: %d arms turned their named row(s) FAIL, %d arms were "
    "killed by the mutated pass wedging rather than by a verdict."
    % (len(selected), failed, by_verdict, by_wedge))
say("RESULT: " + ("PASS - every assertion turned red under the defect it names"
                  if failed == 0 else "FAIL - an assertion, a needle, or a restore is wrong"))
LOGFH.close()
print("\nlog: %s" % LOG, file=sys.stderr)
sys.exit(0 if failed == 0 else 1)
PY
