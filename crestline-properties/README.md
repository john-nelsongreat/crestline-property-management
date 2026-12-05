# Crestline Properties

A Nigerian real-estate website: register, search, filtering, listing detail,
services, practice, contact, and enquiry capture. Six pages, no build step, no
dependencies, no network.

Open `index.html` in a browser. That is the whole installation.

## Live demo

<https://john-nelsongreat.github.io/crestline-property-management/> — these six pages,
served as they are. GitHub Pages performs no build, and `tools/stage-pages.sh` copies
this folder without rewriting a byte of it, so a visitor receives the tracked file.
Checked over the network on 2026-12-05, identical on all three sides (repository,
staged copy, served response): `index.html` `70b2b24bb0af860d`, `properties.html`
`12fe1f8b083816ce`, `property.html` `03318b1cdb2a9aec`, `services.html`
`dab29490eaa6bd7e`, `about.html` `54c7b43825478082`, `contact.html` `d1f3af1b42fd62f4`.
Every local reference in all six pages was requested from the hosted origin: 104 of
them (19 on the homepage, 17 on each of the other five), 0 non-200. The desk the site links into lives at
<https://john-nelsongreat.github.io/crestline-property-management/operations/>.

```
node tests/unit.js             # 38 static/behavioural assertions over the shipped tree
tools/verify.sh                # 37 browser assertions at 1440px and again at 390px
tools/verify.sh 768            # one width, full suite
tools/verify.sh 1440 A02,B07   # one width, a named subset
tools/negative-control.sh preflight  # prove every mutation arm can still be applied
tools/shots.sh                 # the screenshot manifest, each frame captured twice
python tools/make-assets.py    # regenerate every SVG, the manifest and data/properties.js
python tools/build-pages.py    # reassemble the six pages from tools/chrome/ and prove the output
```

`tools/verify.sh` needs a real Chromium (Chrome or Edge) and drives it headless;
it pins the sha256 of the fifteen files a pass is evidence about before it runs,
so a green line can only ever describe those bytes.

---


## The site, page by page

Every image is a real capture at the stated viewport, produced by `tools/shots.sh`
inside the sized iframe rig in `tools/frame.html` - `--window-size` is not a viewport
on this machine, and each run prints what the window actually became. A spec is
published only when two independent captures are byte-identical, the crop holds a
plausible number of distinct colours, and no two specs share a digest.

### Homepage

![Homepage at desktop width: register summary, featured row, quick search](docs/images/properties-home-desktop.png)

The homepage figures are counted from `data/properties.json` through
`assets/catalogue.js` at render time, so the register summary cannot drift from the
register.

### The register, with live filters

![The register scrolled to its results bar: two live filters shown as removable chips beside the count they produce](docs/images/properties-register-desktop.png)

Reached through `properties.html?city=Lagos&purpose=To+rent`. The chips are the
state, each one removable, and the count beside them is the count the filter set
actually produces.

![The empty state: no cards, a stated reason, a way back](docs/images/properties-empty-search.png)

Filtered to `type=Land` inside a sale band that contains no land. The site reports
the truth instead of quietly relaxing the buyer's filters to show something.

### A listing

![A listing header: status badges, the headline figures, the drawing gallery](docs/images/property-detail-desktop.png)

![The rent schedule a listing computes from its own record, each figure carrying its basis](docs/images/property-viewing-scheduler.png)

The rent schedule, the comparables and the service-charge figures are derived from
that listing's record and each states the basis it was computed on. The gallery is
generated SVG elevations - original, reproducible from `tools/make-assets.py`, and
labelled as drawings rather than photographs of a real building.

### Services and practice

![Services with the fee basis each one is quoted on](docs/images/properties-services.png)

Every service carries the basis its fee is quoted on, which is the part a template
site leaves out.

### At phone width

![Homepage at phone width](docs/images/properties-home-mobile.png)

![A listing at phone width](docs/images/property-detail-mobile.png)

The 390px pass is graded, not eyeballed: no horizontal overflow, 44px tap targets,
`clamp()` bands holding at 320/768/1440 - rows A02, A07 and A10 in the harness.

---

## Technology stack

| Layer | Choice | Why |
| --- | --- | --- |
| Pages | Six static HTML files | Viewable by double-click; no server to stand up before a review |
| Logic | Vanilla JavaScript, classic scripts, no framework | The brief asked for maintainable code without unnecessary dependencies |
| Design system | `assets/crestline.css` custom properties, then `assets/site.css` | The same brand layer is shared byte-for-byte with the desk app |
| Data | `data/properties.json` -> generated `properties.js` + `manifest.js` | One authored source; the browser reads a generated file it cannot diverge from |
| Imagery | Original SVG generated by `tools/make-assets.py` | Reproducible from a script, licence-clean, and honest about being drawings |
| State | `localStorage` behind `assets/store.js` | Enquiries persist across reloads, and the failure states are real |
| Verification | `node tests/unit.js` + headless Chrome or Edge via `tools/verify.sh` | Rules are auditable without a browser; geometry claims are not |

---

## Installation and local setup

```
git clone https://github.com/john-nelsongreat/crestline-property-management.git
cd crestline-property-management/crestline-properties
```

Open `index.html`. Nothing to install, nothing to build, no network calls - the site
runs from `file://`.

The generators and the harnesses are optional and need only Python 3 and Node:

```
python tools/make-assets.py     # every SVG, the manifest, data/properties.js
python tools/build-pages.py     # reassemble the six pages from tools/chrome/ and prove the output
node tests/unit.js              # 38 assertions, no browser
bash tools/verify.sh            # the Node layer plus the browser passes
```

Keep `crestline-properties/` and `crestline-operations/` as siblings, which is how
this repository has them: the desk links here as `../crestline-properties/...` and
both apps read the same enquiry key. Serving the repository root with any static
server (`python -m http.server` from `crestline-property-management/`) puts them on
one origin, and that is the arrangement in which an enquiry raised on the site
actually appears in the desk's queue.

## Usage

```
index.html                                            homepage
properties.html                                       the register
properties.html?city=Lagos&purpose=To+rent            filtered, filters shown as chips
properties.html?type=Land&band=sale:400000000:        a combination with no results
property.html?ref=CRS-L-102                           one listing
services.html                                         services and fee bases
about.html                                            practice, offices, consultants
contact.html?service=Lettings%20and%20tenant%20care&city=Port%20Harcourt   prefilled enquiry
```

Query parameters are read on load and are the same controls the page exposes, so a
link can be handed to someone and lands on the same result set. Enquiry forms
validate against `assets/validate.js`, persist to `localStorage`, show a receipt
panel with the reference, and state plainly that no inbox receives them.

---

## Testing and verified results

At the committed bytes, measured 5 December 2026 for the Node layer and the
captures. The browser harness and the 23 mutation arms were last run on 2 December
against code bytes that have not moved since: the 5 December commit replaces
`docs/images/*.png` only, and no assertion reads those files — the frames are
evidence *about* the pages, not an input to them.

```
node tests/unit.js         38 assertions   38 PASS, 0 FAIL
tools/verify.sh            desktop 1440    37 rows, 37 PASS
                           mobile   390     37 rows, 37 PASS
                           RESULT: PASS
tools/negative-control.sh  23 arms         each named row turns FAIL, file restored
tools/shots.sh             13 specs        every frame from two byte-identical captures
```

`tools/verify.sh` pins the sha256 of the fifteen files a pass is evidence about
*before* it runs, so a green line can only ever describe those bytes, and it reads
Chrome's own console channel so a script that throws mid-parse cannot pass
invisibly. Twenty-three mutation arms prove the assertions can fail; the runs
themselves write their logs to `evidence/`, which is not committed because each log
records the absolute path of the machine that produced it.

---
## What is real here

Nothing on the pages is a picture of a feature. Search, the filter set, the price
bands, the sorts, the comparables, the rent schedule, the enquiry forms, their
validation, their persistence and their receipt panel are the code paths the site
actually runs. `tests/unit.js` requires the same `data/`, `assets/catalogue.js`,
`assets/validate.js` and `assets/store.js` files the browser runs, so a filter
that passes a test is the filter that ships rather than a re-implementation of it.

The business is fictional and all six pages say so in the footer: *the company, its
listings, its consultants, its addresses and its contact numbers are fictional*. Every
telephone number in a shipped file is in the `+234 800 000 00xx` / `0800 000 00xx`
placeholder family rather than a line somebody might actually be dialling; the mail domain
uses the `.example` TLD that RFC 6761 reserves for documents; and the repository's
`tools/page-census.py`, which `tools/stage-pages.sh` runs over the copy before anything is
published, refuses a copy where a telephone-shaped token falls outside that family. It does
not invent a client relationship, a registration number, testimonials, revenue or a
deployment.

---

## Layout

```
index.html properties.html property.html services.html about.html contact.html
assets/      crestline.css (design system) · site.css (page chrome) · site.js (chrome,
             forms, toasts) · pages.js (the six controllers) · catalogue.js (pure logic)
             validate.js (rules) · store.js (persistence) · crestline/ (SVG + icons.js)
data/        properties.json (authored) → properties.js + manifest.js (generated)
docs/        data-contract.md — the storage, form, query and asset contract
tests/       unit.js (Node auditor) · check.html (browser harness) · _control/ (red arms)
tools/       make-assets.py · build-pages.py · verify.sh · negative-control.sh
             shots.sh · shotframe.sh · shoot.sh · frame.html · vp.html · openmenu.html
             chrome/ (shared regions)
docs/      data-contract.md · case-study.md · images/ (the captures used here)
shots/ evidence/      written locally by the tools above, not committed
```

---

## Decisions worth reading before the code

**Zero build, zero dependencies.** The brief asked for clean, maintainable code
and warned against unnecessary frameworks. A portfolio site that needs `npm
install` before a reviewer can see it is a site most reviewers will not see, so
everything is authored as the browser consumes it: classic `<script>` tags in a
fixed order (`tools/chrome/chrome_scripts.html`), no modules, no bundler, no
webfont, no CDN. It works over `file://`.

**Data and logic as guarded globals.** Each shared file ends with
`if (typeof window …) window.X = X; if (typeof module …) module.exports = X;`.
One source, two consumers. That is what makes the Node auditor meaningful — and
it is why `assets/site.js` alone has no tail: it is DOM-bound, so its escaping is
graded textually in Node and behaviourally in the browser harness.

**Original vector imagery.** Every elevation, plan view, location diagram, map and
icon is generated SVG from `tools/make-assets.py` — deterministic, authored from
the record (a 4-bedroom duplex does not get the same silhouette as a studio), and
reproducible byte for byte. No photography was used or licensed, and no raster
image was generated by a model. The consequence is honest and worth stating: the
site shows *diagrams* of properties, not pictures of them, and the pages describe
them that way rather than captioning a vector block-up as a photograph.

**Chrome is assembled, not copy-pasted.** The masthead, utility bar, footer and
script tail are shared regions in `tools/chrome/`. `tools/build-pages.py` splices
them into six pages and then re-reads what it shipped, comparing region digests,
so the build proves its own output. Rows U24 and U35 keep the six copies identical.

**Money carries its basis.** `₦28,000,000` is a year's rent; `₦385,000,000` is a
sale price; `₦180,000` is a night in a shortlet. Grouping is done by hand rather
than with `Intl` because the ICU build in Node and the V8 in Chrome disagree, and
a reconciliation test that differs by one comma is worthless. Every money string
is labelled, and a mixed-basis result set says so on screen instead of letting a
reader rank a nightly rate against an asking price.

**Limits live in the rules, not the DOM.** Each validation rule knows its own kind
and bound (`fn.kind`, `fn.n`). The character counter beside a textarea asks the
schema for the ceiling instead of duplicating it, so the number a reader sees and
the number that rejects their submission cannot drift.

**Persistence with visible failure.** Enquiries are written to `localStorage`
under one versioned key that the operations desk reads. There is no server, and
the site does not pretend otherwise: a browser that refuses storage gets the
reason (`unavailable`, `blocked`, `corrupt`, `write-failed`), a warning instead of
a success message, and two working alternative routes to a human. See
`docs/data-contract.md`.

**One design system, two products.** `assets/crestline.css` is shared with Crestline
Operations. Some primitives — tables, dialogs, badges, skeleton blocks, twenty icon
glyphs — exist for the desk and are never drawn by this site. They are *named*: a
`RESERVE-OPS:` block in the stylesheet and a `CRESTLINE_ICON_RESERVE` table in
`icons.js`. Rows U27, U37 and U38 grade that a reserved asset is genuinely unused
here, that a used asset is retired from the reserve, and that no anonymous CSS can
accumulate. A shared stylesheet may carry a declared reserve; it may not carry dead
weight nobody will admit to.

**Sizes are computed, not typed.** Every count on the site comes from
`CAT.derived()`. Row U14 recomputes each headline figure and compares it with what
the page prints; U34 keeps static prose from stating a number that belongs to the
catalogue, because a typed count is a claim that goes stale silently.

**Escaping is graded at the sink, with its own control.** Row U36 reads every
`.innerHTML =` statement in `pages.js`, follows the URL-derived value into a
helper's parameter and its local copies, and then plants a removed `esc()` in a
copy of the source and requires the same analysis to go red. A scanner that cannot
see the defect it is supposed to catch is not a scanner.

---

## Accessibility and responsiveness

Semantic landmarks, one `<h1>` per page (static or rendered, never both — U23),
visible focus rings, skip link, labelled controls, `aria-live` regions for every
status the site changes, `alt` text that describes the drawing, 44px tap targets,
and fluid type through `clamp()` bands.

Three assertions need a layout engine rather than a text scan, and the
stylesheets cite them by ID: **A02** no horizontal overflow at 390px, **A07** 44px
tap targets, **A10** the `clamp()` bands hold at 320/768/1440. They are graded by
the browser harness at `tests/check.html`, run through `tools/verify.sh`. Because
the IDs are written into `site.css` and `crestline.css`, an assertion that stops
existing makes those citations stale on purpose.

---

## Proving the tests can fail

A suite that has never been seen red is a list of claims. `tools/negative-control.sh`
breaks one thing at a time — a token in the stylesheet, a predicate in
`catalogue.js`, the escaper, the write to `localStorage` — and requires the named
assertion to turn FAIL:

```
tools/negative-control.sh preflight   # 23 arms: every needle must match exactly once
tools/negative-control.sh             # run them, restore every file, verify the digests
```

Twenty-three arms, two kinds. Sixteen insert a defect into shipped code and re-run
the browser rows that are supposed to notice; seven invert a predicate inside
`tests/unit.js` and require the row to disagree, which is the only way to tell a
check from a caption. Each arm also runs its subset against the unmutated tree
first, so a red is attributed to the mutation instead of assumed. A needle that
does not match exactly once aborts the arm rather than reporting a quiet green.

`tools/shots.sh` holds the same discipline for the pictures. Every screenshot is
rendered twice inside a sized iframe — because `--window-size` is not a viewport
on this machine, and the probe at the head of each run prints what it actually
became — and a spec is refused unless the two frames are byte-identical, the crop
holds a plausible number of colours, and no two specs of different pages come out
with the same digest. A spec whose caption names something below the fold gives
the selector the frame is scrolled to, and the rig reports back the offset it
found; a selector that is not there fails the run instead of publishing a picture
of the wrong region.

---

## Known limitations

- Vector diagrams, not photography (see the decision above).
- Enquiries live in one browser on one machine. No inbox receives them.
- `file://` origins differ in how they treat storage; the failure states exist
  because of it, and Safari private mode will show the warning path.
- No server means no real availability locking: `Reserved` and `Letted` are record
  states maintained by the desk app, not a booking system.

---

## Documentation

- [`docs/case-study.md`](docs/case-study.md) — the brief, the decisions, the three verification layers, the limits.
- [`docs/data-contract.md`](docs/data-contract.md) — the storage, form, query and asset contract the tests are written against.
- [`docs/images/`](docs/images/) — the captures embedded above, produced by `tools/shots.sh`.
- [Crestline Operations, the desk app that reads this site's data](../crestline-operations/README.md).
