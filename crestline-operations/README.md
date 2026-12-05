# Crestline Operations

The desk behind Crestline Properties: one operator's queue of enquiries, the
working copy of the property register, and the reports drawn from both. Four
screens, eight routes, no build step, no dependencies, no network.

Open `index.html` in a browser. That is the whole installation. The desk seeds
itself on first read — fourteen authored enquiries and the register's sixteen
listings — and from then on it shows only what is in that browser.

## Live demo

<https://john-nelsongreat.github.io/crestline-property-management/operations/> — the
desk, served. Its public site is one level up at
<https://john-nelsongreat.github.io/crestline-property-management/>. GitHub Pages
performs no build: `tools/stage-pages.sh` assembles the copy in the parent repository
and commits it to the `gh-pages` branch, and `tools/page-census.py` refuses the copy if
a reference points at a file that is not there.

Two hosted files are not the bytes in this folder, by one documented difference. The desk
links back to the public site by the path that site has inside the repository, and in the
hosted copy it sits one level up, so every HTML, CSS and JS file in the desk has
`../crestline-properties/` rewritten to `../`. Only two files contain that string, and
both were checked in the served response rather than locally: `index.html` is
`45450976381b77a2` hosted against `4be40fccadc8449f` here, and `assets/views.js` is
`ac7c291df1641ed2` against `9d2e204883f9b81e` — the served script carries one
`../property.html?ref=` and no repository path. The other thirteen hosted files under
`operations/` are byte-identical to this tree, including every module the desk boots.

Checked on 2026-12-05 from the hosted origin: the landing page resolves and all 15 local
references in it return 200. Nothing in `tests/`, `tools/`, `docs/` or `shots/` is served
— `/tests/check.html` and `/operations/tests/check.html` each answer 404 — so the hosted
demo is the product without the workshop, and the browser rows counted below were graded
against the repository tree, not against it.

```
node tests/unit.js                    # 49 rows: rules, store, figures, dispatch, export hygiene
tools/verify.sh                       # the Node layer plus a 1440px pass (34 rows) and 768 / 390 (7 each)
tools/verify.sh 390                   # one width, the rows that are about geometry at that width
tools/verify.sh 1440 C03,C04,C05      # one width, a named subset
tools/verify.sh --unit                # the Node layer only, no browser
tools/negative-control.sh preflight   # census all 16 mutation arms, run nothing
tools/negative-control.sh             # break one thing at a time, require the named row to go red
tools/shots.sh                        # 13 screenshot specs, each frame captured twice
tools/persist-probe.sh                # write an enquiry, exit Chrome, read it back in a new process
tools/brand-check.sh                  # prove the shared brand layer is byte-identical to the site's
python ../crestline-properties/tools/make-assets.py   # regenerate the SVGs both products read
```

`tools/verify.sh` needs a real Chromium (Chrome or Edge) and drives it headless.
It pins the sha256 of the seventeen files a pass is evidence about *before* it
runs, so a green line can only ever describe those bytes; it grades the harness's
printed tally against the rows it extracted, because a runner that silently
dropped a population of rows reports success on an incomplete suite; and it reads
Chrome's own console channel, which is the only thing in this project that can
see a script that throws while the page is still parsing.

---


## The desk, screen by screen

Every image is a real capture of `index.html` at the stated viewport, taken by
`tools/shots.sh` through the iframe rig in `tools/frame.html` and `tools/drive.html`,
so the picture and the harness's verdict describe the same viewport. A frame is
published only when two independent captures are byte-identical, and driven states
are reached by clicking the shipped controls: the rig reports the steps it completed
and `tools/shotframe.sh` refuses the shot before rendering if any step failed.

### Overview

![The dashboard: four figures counted from the queue, the four-week movement chart, and the activity feed beside the records it names](docs/images/operations-dashboard.png)

The KPI tiles are computed by `assets/metrics.js` from the records in storage at the
moment of the draw, and the activity feed names the references it is talking about,
so a figure can be traced back to the rows behind it.

### The enquiry queue

![The queue: every stored record, its status, its age, and the facet counts the records themselves produce](docs/images/operations-queue.png)

![The same queue narrowed twice: the Open scope chip pressed and one office selected, with the panel note counting what is left and Clear as the way back out](docs/images/operations-queue-filtered.png)

![The empty state of a search: the term is repeated back, the way out is stated, and nothing is invented to fill the table](docs/images/operations-queue-empty.png)

Facet counts come from the records on disk, never from a fixed list. A filter that
would remove everything is offered honestly, and an empty table explains itself
instead of rendering a fabricated row.

### One enquiry

![An enquiry record: the message as submitted, the status control, and internal notes credited to the consultant who wrote them](docs/images/operations-enquiry-record.png)

![Destruction asks first: the confirmation dialog names the reference it is about to remove](docs/images/operations-delete-confirmation.png)

Notes are credited to an author because an uncredited internal note is a record a
real desk cannot audit. Cancel on that dialog is a refusal, not a synonym for
Delete, and the `c08-cancel` arm proves the suite would notice if it ever became
one.

### The register

![The desk's working copy of the register: the same 16 listings the public site publishes, plus the availability each one is in](docs/images/operations-property-register.png)

![A listing as the desk sees it: the record, the figures derived from it, and the availability control](docs/images/operations-listing-record.png)

The register the desk edits is the register the website publishes: the same
`data/properties.js`, generated by the site's own asset tool, with the reseeding
refused if the two drift.

### Reports

![Reports: availability split, enquiry status mix and weekly counts, each drawn from stored records rather than authored](docs/images/operations-reports.png)

No chart here carries authored data. Every bar is a count over the stored queue, and
each figure is also given as a table so it survives greyscale and a screen reader.

### At phone width

![The overview at 390px: the rail collapses and the drawer opens from the header toggle](docs/images/operations-dashboard-mobile.png)

---

## Technology stack

| Layer | Choice | Why |
| --- | --- | --- |
| Structure | Hash routes over one `index.html` | A desk a reviewer has to build is a desk most reviewers will not open |
| Logic | Vanilla JavaScript in ten deferred classic scripts | No framework, no bundler, no transpiler, no network |
| State | `localStorage` behind an envelope with versioned keys | The store is the product's only memory, so it is tested directly |
| Style | `crestline.css` (shared brand layer) then `app.css` (desk chrome) | The desk and the website are one business, so they read as one |
| Imagery | SVG generated by `python ../crestline-properties/tools/make-assets.py` | No binary asset a reader cannot reproduce from a script |
| Verification | `node tests/unit.js` plus headless Chrome or Edge driven by `tools/verify.sh` | Rules are auditable without a browser; layout claims are not |

---

## Installation and local setup

```
git clone https://github.com/john-nelsongreat/crestline-property-management.git
cd crestline-property-management/crestline-operations
```

Open `index.html` in Chrome or Edge. There is nothing to install and nothing to
build. The desk seeds itself on first read, fourteen authored enquiries and the
register's sixteen listings, and keeps whatever you change in that browser.

To run the harnesses instead, a real Chromium (Chrome or Edge) and Node are needed:

```
node tests/unit.js          # no browser required
bash tools/verify.sh        # the Node layer plus three browser passes
```

`index.html` links to the public site as a sibling (`../crestline-properties/...`),
so keep the two folders side by side as this repository has them or the cross-links
will not resolve. Serving the repository root with any static server - for example
`python -m http.server` from `crestline-property-management/` - is the arrangement
that also makes the shared enquiry queue genuinely shared, because `file://` paths
can put the two apps on different origins.

## Usage

```
#/dashboard              figures, weekly movement, the activity feed
#/enquiries              the queue: search, scope chips, per-office facets, sort
#/enquiry/CRS-E-1042     one record: status, notes, contact, the delete path
#/new-enquiry            log a call that never reached the website
#/properties             the register with its availability counts
#/property/CRS-L-101     one listing, and #/property/CRS-L-101/edit to amend it
#/reports                availability split, status mix, weekly counts
```

Every control is keyboard-reachable, the drawer closes on `Escape`, export downloads
the rows on screen and says which it wrote, and *Reset* rebuilds the demo queue while
refusing to run at all if the stored queue cannot be parsed. The rail says *this
browser* because that is the true scope of the data.

---

## Testing and verified results

At the committed bytes (5 December 2026):

```
node tests/unit.js         49 rows       49 PASS, 0 FAIL
tools/verify.sh            desktop 1440  34 rows, 34 PASS
                           tablet   768   7 rows,  7 PASS
                           mobile   390   7 rows,  7 PASS
                           RESULT: PASS
tools/negative-control.sh  17 arms       16 named rows turn FAIL, 1 graded by the wedge
                           selftest      7 cases       the completion guard itself goes red
tools/persist-probe.sh     9 checks      RESULT: PASS
tools/brand-check.sh       the shared brand layer is byte-identical to the site's
tools/shots.sh             13 specs      every frame from two byte-identical captures
```

`tools/verify.sh` pins the sha256 of the seventeen files a pass is evidence about
*before* it runs, grades the harness's own printed tally against the rows it
extracted, and reads Chrome's console channel, which is the only thing here that can
see a script that throws while the page is still parsing. `tools/persist-probe.sh`
is the reload proof: it writes an enquiry in one Chrome process against a named
profile, exits that process, then reads in a second process against the same profile
and a third against a fresh one, requiring the record to reappear for the first and
be absent for the second.

Those runs write their logs to `evidence/`, which is not committed because every log
records the absolute path of the machine that produced it. Filenames quoted further
down this README are therefore pointers to local artefacts rather than links; run the
tools above to produce the equivalent files.

---
## What is real here

Nothing on the desk is a picture of a feature. The KPIs, the facet counts in every
select, the status and availability bars, the weekly series, the waiting ages, the
closed rate and the reconciliation panel are computed by `assets/metrics.js` from
the records in `localStorage` at the moment of the draw. There is no authored
number in this application — `data/seed.js` supplies records, not statistics.

Property and enquiry CRUD are the real store: creating, amending, moving a status,
adding an internal note and deleting each write the key and return a result the
caller has to handle. Both destructive paths open a dialog with two outcomes, and
Cancel is a refusal rather than a synonym for Delete. Export writes the rows that
are on screen, not the whole store, and says which it did. *Reset* is the one place
where a promise had to be narrowed: it keeps every enquiry that is not demo data,
which means it refuses to run while the stored queue cannot be parsed.

Persistence is proven rather than assumed. Row C13 reloads the page and reads the
record back out of storage; the shared-store rows require the *website's* own
loader to see what the desk wrote, against the same key. A browser that refuses
storage is told so, with the reason (`unavailable`, `blocked`, `corrupt`,
`write-failed`), and the desk keeps drawing from what it could read instead of
painting zeros.

There is no server here, and the application does not pretend otherwise. It does
not claim authentication, roles, cloud sync or a multi-user session; the rail says
*this browser*, and every figure states the population it was computed from. The
business is fictional and the desk says so in its own footer, under the work area:
*the company it models, its listings and its contact numbers are fictional, and this
desk is not a deployed service*. Every telephone number in its seed records is in the
`0800 000 00xx` placeholder family, so a visitor reading a demo contact cannot dial a
stranger; the repository's `tools/page-census.py` refuses a published copy where a
telephone-shaped token falls outside that family. It invents no client, registration
number, testimonial, revenue or deployment.

---

## Layout

```
index.html                  the shell: header, rail, five placeholder slots, one dialog, a toast region
assets/      app.js (routing, state, dispatch, boot) · views.js (every screen, as strings)
             store.js (keys, envelope, seed, mutations, reset) · metrics.js (the only arithmetic)
             forms.js (rules, validation, CSV) · ui.js (escapers, panels, tables, bars, toasts)
             catalogue.js + data/properties.js (the website's, reseeding is refused if they drift)
             app.css (desk chrome) · crestline.css (the shared brand layer) · crestline/ (SVG, icons)
data/        seed.js (the opening queue, authored once, built relative to first open)
             properties.js → the register, generated by the site's asset tool
docs/        desk-contract.md — keys, mutations, the activity log, reset, figures, export, non-provisions
tests/       unit.js (Node auditor, 49 rows) · check.html (browser harness, 34 rows)
tools/       verify.sh · negative-control.sh · shots.sh · shotframe.sh · shoot.sh · brand-check.sh
             drive.html · frame.html · vp.html
docs/      case-study.md — the project as a case study
           images/    the screenshots embedded in this README
shots/ evidence/      written locally by the tools above, not committed
```

Ten deferred `<script>` tags in a fixed order, each file a classic script:
`crestline.css` and `app.css` are the only stylesheets, and the last script is
`app.js`, which boots the desk.

---

## Decisions worth reading before the code

**Zero build, zero dependencies.** The brief asked for clean, maintainable code
and warned against unnecessary frameworks. A management app a reviewer has to
`npm install` before opening is an app most reviewers will not open, so this is
vanilla ES5-compatible JavaScript over `file://`: no bundler, no modules in the
browser, no webfont, no CDN, no chart library. The bars are `<div>` widths with an
accessible table beside them.

**One source, two consumers.** Each shared file ends with a guarded tail —
`if (typeof window …) window.X = X; if (typeof module …) module.exports = X;` — so
`tests/unit.js` `require()`s the identical objects the browser runs. That is what
makes a Node row meaningful instead of tautological. It has one sharp edge, which
this project hit: the tail is *outside* the module's IIFE, so it cannot see inner
names. A boot call written as `start()` there throws `ReferenceError` at parse
time.

**The page boots itself.** `index.html` ships the shell and five skeleton slots;
`app.js` ends by calling `window.CRESTLINE_OPS_APP.start()`, and that call is the
only caller. Two defects came out of this area and both are in the tree as comments.
The desk first shipped with no boot call at all, so nothing ever replaced the
skeletons — the browser pass ended `SCORE 0/8, FINISHED 0` on
`HARNESS ERROR TypeError: Cannot read properties of null (reading 'records')`
(`evidence/verify-2026-12-01T184921Z.md`). And the first fix called the inner
`start`, threw, and left the same empty desk while `N01` reported "errors: none" —
because the harness attaches its error listener on the frame's `load` event, after the
deferred scripts have already run. The listener is not the authority on a parse-time
throw, so `verify.sh` now reads Chrome's console channel and fails the pass on an
uncaught exception or a refused asset (`tools/verify.sh:192`).

**Every figure has an oracle.** `tests/check.html` does not ask `metrics.js` to
confirm its own arithmetic. C16 scrapes the painted bars — label, count, fill
width — and the accessible table beside them, recounts the stored records in the
harness itself, and requires all three to agree; it also reads the widths back out
of the inline styles and re-derives the proportion. That row is what caught a real
defect in the harness rather than the product: `num()` strips non-digits, so a bar
labelled `3 21%` read as 321, and the panel total came out at 1511 against a store
of 15.

**The queue table shows status.** It did not. The status filter narrowed the list
and nothing on screen said which value a row had survived on, which is the kind of
control that is functional but unreadable; the desk already had `U().statusBadge`
for the record view and the register, so the queue now uses it. `c05-status-col` in
`tools/negative-control.sh` removes the cell and requires row C05 to go red, so the
column cannot quietly disappear again.

**The drawer asks the stylesheet what the breakpoint is.** Below 760px the rail is
off-canvas and must take focus, show a scrim and close on Escape; above it the rail
is a permanent sidebar and opening it must paint nothing. Neither half was honest
at first: `app.css` claimed a 768px drawer it did not define, the harness tested
`innerWidth < 1024`, and `openRail()` toggled the scrim at *every* width, so a call
above the breakpoint dropped a fixed full-page overlay on a desk the reader could
already see. `openRail` now derives drawer mode from the computed display of the
menu button — the number stays in one file — and L04 asserts both directions.

**Activity is derived, then defended.** Every log entry is written by the mutation
that caused it, and `activityFromQueue` rebuilds the log from the records that exist
when a store is seeded or repaired, including events the website left behind that
the desk has never logged. The consequence, stated in `docs/desk-contract.md` §5,
is that the panel can only ever name a record the store holds.

**Limits live in the rules, not the DOM.** `assets/forms.js` owns the vocabulary and
the bounds; the selects on the desk's own forms are built from it, and a note author
has to be somebody the register already employs. Validation runs on submit, errors
are placed against the field, and a character ceiling is read from `MAX` rather than
typed a second time beside the textarea.

**CSV is quoted, counted and proven to round-trip.** A seeded message contains a
comma, a quote and a newline, so a physical line is not a record; the exporter
prepends a BOM, quotes every cell and doubles the quotes inside them, and unit X02
parses the file back and requires one row per record with the message intact. X01
puts `=HYPERLINK("…")` in a field and requires the leading `=` to be neutralised.

**Escaping is at the sink, and the harness proves it can be caught.** Every record
field reaches `innerHTML` through `ui.js esc()`. Row X01 stores a record containing
markup and requires the desk to print it as text, run nothing, and still print it as
text after a reload. Unit X06 is the row that grades the instrument: it reads
`tests/check.html` and fails if any string in the harness closes its own script
element early — a defect that shipped silently, because a truncated `<script>` still
dumps as untouched markup and Chrome still exits 0.

**One brand layer, two products.** `assets/crestline.css`,
`assets/crestline/icons.js`, `assets/crestline/mark.svg`,
`assets/crestline/mark-light.svg`, `assets/catalogue.js` and `data/properties.js` are
carried across from the website as bytes, and `tools/brand-check.sh` fails if any of
the six drifts. `--reseed` is the only mode that writes, and it refuses
when a source file is missing rather than inventing a copy. The shared stylesheet
also carries the reserve discipline the site documents: primitives the desk uses and
the site never draws are *named*, not anonymous dead weight.

**Original vector imagery, still.** The desk's drawings come from the same
generator as the site's, and a desk-created listing with no elevation says so on the
availability panel rather than showing a placeholder photograph.

---

## Accessibility and responsiveness

Skip link, one `<h1>`, landmarks, labelled controls, `aria-live` on the toast
region, a real `<button>` for the scrim (it closes the drawer, so it has to be
reachable and say what it does), `aria-pressed` on every scope chip, `aria-expanded`
on the toggle, a `<caption>` on every table, an accessible table beside every chart so
the figure survives greyscale and a screen reader alike, and a focus identity that
survives a repaint: `#view` is rebuilt on every render, so the desk restores focus by
the pair of data attributes that identifies the control rather than by holding a
reference to a node that no longer exists.

Three assertions need a layout engine rather than a text scan and are graded at all
three widths: **L01** the placeholders are gone, **L02** nothing overhangs the
handed viewport, **L06** every image the desk points at decodes and carries alt text.
L02 is the row that had to be re-authored after it failed on an intact page:
`getBoundingClientRect()` ignores an ancestor's clipping, so the wide register table
inside `.table-wrap { overflow-x: auto }` was reported as an overhang when it is the
documented phone behaviour. The row now clamps each box to its nearest non-visible
scroll container and prints how many boxes it clamped, and `l02-overflow` proves the
measurement still sees a real one.

---

## Proving the tests can fail

A suite that has never been seen red is a list of claims.
`tools/negative-control.sh` breaks one thing at a time and requires the named
assertion to turn FAIL:

```
tools/negative-control.sh preflight   # 17 arms: every needle must match exactly once
tools/negative-control.sh             # run them, restore every file, verify the digests
tools/negative-control.sh x01-escape  # one arm
tools/negative-control.sh selftest    # grade the completion guard on recorded output
```

Thirteen arms insert a defect into shipped code and re-run the rows that are
supposed to notice — the boot call, the table scroller, the drawer guard, the queue
note, one filter predicate, the status cell, the activity write, the Cancel branch,
the store write, the export's input set, the reset refusal, one invented chart count,
the escaper. Four are graded by Node and need no browser. Two of those four do
something different from the rest: `f12-invert` inverts a predicate *inside
`tests/unit.js`* and requires the row to disagree, which is the only way to tell a
check from a caption, and `x01u-escape` breaks the same escaper as `x01-escape` from
the unit layer.

`x01u-escape` exists because of what `x01-escape` turned out to be unable to do. With
the escaper off, the stored markup becomes a live element, its `onload` fires an
`alert()`, and a blocking dialog stops `--dump-dom` from ever printing: the mutated
pass returns no verdict lines at all, on either side of the comparison. That is not a
row turning red, and pretending otherwise would let an arm that cannot be graded sit
in a green column. So the arm declares `hang=True`, and the grader accepts the wedge
only when *both* Chrome timeout markers are in the output — `RENDER TIMEOUT` and `NO
VERDICT LINES (exit 124)` — and only for an arm whose unmutated baseline came back
green first, which every browser arm runs by construction. `selftest` feeds the
grader recorded output instead of Chrome and checks the shapes it can meet: a
complete pass stays gradeable and an unfinished Node layer does not indict the
browser pass, while a stream cut at `FINISHED 0`, a stream with no completion marker,
an undeclared wedge, and an empty stream that claims to be one are each refused.

Each arm also runs its subset against the unmutated tree first, so a red is
attributed to the mutation instead of assumed, and the mutated file has to come back
with the digest it started with or the run does not report PASS.

This discipline is the reason the desk's first red wave is worth reading about
rather than hiding. The first run in which the whole browser suite completed
(`evidence/verify-2026-12-01T190444Z.md`) scored 23 of 34 desktop rows, 5 of 7 tablet
and 6 of 7 mobile, with the Node half already green. Root-causing those fourteen reds
against artefacts — a Chrome console line, the live DOM dump `verify.sh` keeps in
`evidence/harness-*.dom.html`, a direct read of the store — turned up two product
defects: a scrim that opened at widths where the rail is a permanent sidebar, and a
queue that filtered on status without ever displaying it. The rest were faults in the
instrument: a `one('.panel__note')` that matched the wrong panel, a chip node left
detached after a re-render, a `num()` that read the bar label `3 21%` as 321, and a
breakpoint the harness invented as `innerWidth < 1024` because nothing wanted to ask
the stylesheet. Repairing the instrument was the majority of the work. Every row that
went red for an instrument reason and can be broken from the outside — L02, L04, C04,
C05, C15, C16, X01, X04 — is paired with a named arm, so a regression in the checker
is as catchable as one in the product.

---

## Known limitations

- Records live in one browser on one machine. There is no inbox, no server, and no
  synchronisation between the website and the desk beyond the fact that they read
  and write the same `localStorage` key on the same origin. Opening the two from
  different paths can put them on different origins, and then they hold different
  queues; the desk reports what it found rather than pretending it is shared.
- `file://` origins differ in how they treat storage, which is why the failure
  states exist and why Safari private mode will show the warning path.
- Reset is the desk's own rule, not a backup: it rebuilds the demo queue, keeps
  records it can see that are not demo data, and refuses outright when the stored
  queue cannot be parsed.
- No availability locking. `Reserved`, `Letted` and the enquiry statuses are record
  states an operator sets, so two operators on two machines can both mark the same
  listing. That is what a single-browser store cannot promise.
- The export is a client-side blob download. It is verified by intercepting the blob
  the app hands to its own anchor (C15), which proves the bytes and the row count; it
  is not evidence about a specific browser's download folder.
- Both **X** prefixes in this project are overloaded on purpose — unit X01–X06 is
  export hygiene and harness integrity, browser X01–X04 is injection and unreadable
  storage. `docs/desk-contract.md` and every arm name the suite it belongs to.
- The browser harness takes its subject out of the seeded store before it asks
  whether the store is worth reading: `hostilePass` resolves `st.records[0].ref` at
  `tests/check.html:1010`, ahead of any `wanted()` guard. Break the write path
  *wholesale* and that line throws before either row's own assertion has run; the
  driver's fatal catch then prints `C03 FAIL` and `C13 FAIL` under `SCORE 0/2,
  FINISHED 0` (`evidence/verify-2026-12-05T195659Z.md`). Those reds look like verdicts
  and are not — they are the crash talking, and they convict C03 as well. The
  `c13-persist` arm therefore drops only the new record and leaves the seed intact, so
  the row goes red from its own comparison. A future edit that empties the store will
  show up in that shape: a harness error line, not a clean pair of reds.

---

## Documentation

- [`docs/case-study.md`](docs/case-study.md) — the brief, the decisions, the three verification layers, the limits.
- [`docs/desk-contract.md`](docs/desk-contract.md) — storage keys, mutations, the activity log, reset rules, figures, export, and what the desk explicitly does not provide.
- [`docs/images/`](docs/images/) — the captures embedded above, produced by `tools/shots.sh`.
  Re-shot 5 December 2026 from the tree they describe; the *Desk clock* printed in each
  frame is the instant of capture, not the date of the code.
- [Crestline Properties, the public site of the same ecosystem](../crestline-properties/README.md).
