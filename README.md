# Crestline — a property business, and the desk that runs it

Two applications for one fictional Nigerian estate company, kept in one repository
because they are one product: **Crestline Properties** is what a buyer sees, and
**Crestline Operations** is where a consultant works the enquiries that site (and
the phone) produces.

They are *not* merged into a single codebase. Each keeps its own architecture, its
own assets, its own test harness and its own documentation; they sit side by side
and share the handful of files that make them the same business.

| Folder | What it is | Stack | Verification |
| --- | --- | --- | --- |
| [`crestline-properties/`](crestline-properties/) | Six-page public site: register, search and filtering, listing detail with derived figures, services with fee bases, practice, enquiry capture | Static HTML + vanilla JS + generated SVG | 38 Node assertions, 37 browser rows at 1440 and 390, 23 mutation arms |
| [`crestline-operations/`](crestline-operations/) | The desk: dashboard, enquiry queue with facets, one-enquiry record with notes and status, register and listing edit, reports | One `index.html`, hash routes, vanilla JS, `localStorage` | 49 Node rows, 34 desktop rows plus 7 tablet and 7 mobile, 16 mutation arms, a cross-process persistence probe |

Neither has a build step, a package manager, or a network call.

---

## Live demo

<https://john-nelsongreat.github.io/crestline-property-management/> is the public
site, and
<https://john-nelsongreat.github.io/crestline-property-management/operations/> is the
desk. GitHub Pages performs no build: the copy is assembled from `main` by
`tools/stage-pages.sh`, refused or accepted by `tools/page-census.py`, and committed to
the `gh-pages` branch as static files, so what a visitor receives is a tracked file
rather than a transformation of it.

The hosted copy is the shipped surface only. `tests/`, `tools/`, `docs/`, `shots/`,
`evidence/` and these READMEs stay out of it, because a demo has no business serving a
mutation harness. Checked over the network on 2026-12-05: `/tests/check.html`,
`/operations/tests/check.html`, `/tools/page-census.py`, `/README.md` and
`/evidence/live.log` each answer 404.

One thing is rewritten on the way in. The desk links back to the public site by the
path that file has inside this repository (`../crestline-properties/property.html`), and
in the hosted copy the public site sits one level up rather than alongside, so
`tools/stage-pages.sh` rewrites every HTML, CSS and JS file in the desk and refuses the
copy if any repository path survives. That was verified against the served file rather
than the local one: the live `/operations/assets/views.js` is `ac7c291df1641ed2`,
carries one `../property.html?ref=` and no `crestline-properties/`.

Also checked on 2026-12-05, identical on both sides: the landing page
`70b2b24bb0af860d`, `/operations/` `45450976381b77a2`, `/property.html`
`03318b1cdb2a9aec`. Then every local reference in all seven hosted pages was requested
over HTTPS — 119 of them, 0 non-200.

What that does and does not prove, stated plainly: it proves the hosted bytes are the
censused bytes and that nothing the hosted pages point at is missing. The browser
assertions counted in each folder's README were graded against the repository tree, not
against this copy, and one of them cannot be graded any other way: `check.html` reaches
the public site through its own `SITE` base, which defaults to
`../../crestline-properties/` because that is where the site sits relative to the desk
in this repository. Against the hosted copy the same row needs `?site=../`. The hosted
copy serves no tests at all, so nothing here depends on that distinction; it is written
down because "the same suite passes there" would be a claim this machine has not made.

Two things about the hosting are stated rather than left implied. First, the published
content lives on a second branch, `gh-pages`: GitHub Pages is configured to publish from a
branch for this repository (`gh api repos/john-nelsongreat/crestline-property-management/pages`
answers `build_type: legacy`, `source.branch: gh-pages`, `status: built`), so `main` is the
source of truth and `gh-pages` is a build product of `tools/stage-pages.sh`, rebuilt by
plumbing (`hash-object`, `update-index`, `write-tree`, `commit-tree`) without ever
checking a different tree out over a working copy. Second, the response headers belong
to Pages, not to this repository: what a visitor gets is `Strict-Transport-Security`
and `Cache-Control: max-age=600` and nothing else - no content-security policy, no
`X-Frame-Options`, no `X-Content-Type-Options` - measured on the served page 2026-12-05.
A branch publish cannot add them, so the gap is recorded here rather than claimed away.

---

## The same business, two surfaces

<table>
  <tr>
    <td width="50%">
      <img src="crestline-properties/docs/images/properties-home-desktop.png" alt="The public homepage at 1440px: register summary, featured row, quick search"><br>
      <em>The public site — the register summary is counted from the same data file the desk edits.</em>
    </td>
    <td width="50%">
      <img src="crestline-operations/docs/images/operations-dashboard.png" alt="The operations dashboard at 1440px: four figures counted from the queue, weekly movement, activity feed"><br>
      <em>The desk — the figures on this screen are computed from stored records, never authored.</em>
    </td>
  </tr>
</table>

Three things are shared, and each is enforced by a script rather than by a promise:

**1. The brand layer, as bytes.** `crestline.css`, the icon module, the two mark
files, the catalogue logic and the generated register are carried across both
products byte-for-byte. `crestline-operations/tools/brand-check.sh` compares all six
and refuses when they differ; Operations never edits a shared file in place - the
change is made on the site, the checker is run, and both products then carry the same
bytes. A token that moved in one product and not the other is invisible to any test
that looks at only one of them.

**2. One register, generated once.** `data/properties.json` is authored in the site;
`crestline-properties/tools/make-assets.py` generates `data/properties.js`, which the
desk reseeds from. The desk refuses to seed when that file has drifted from the
catalogue it ships with, so a listing cannot be public in one product and different in
the other.

**3. One enquiry store.** Both apps read and write the same versioned keys -
`crestline.enquiries.v1`, `crestline.props.v1`, `crestline.activity.v1` - through
their own `store.js` envelopes. A buyer who submits the contact form writes a record;
the desk's queue is a view over that record, with the status, notes and ageing the
buyer's page has no business knowing about. The browser harness proves this from both
sides: the shared-store rows require *the website's own loader* to see what the desk
wrote, against the same key.

<table>
  <tr>
    <td width="50%">
      <img src="crestline-properties/docs/images/property-detail-desktop.png" alt="A public listing page: status badges, headline figures, drawing gallery"><br>
      <em>A listing as the buyer sees it.</em>
    </td>
    <td width="50%">
      <img src="crestline-operations/docs/images/operations-listing-record.png" alt="The same listing in the desk: the record, derived figures, availability control"><br>
      <em>The same record as the desk edits it.</em>
    </td>
  </tr>
</table>

The cross-links are relative (`../crestline-properties/property.html?ref=CRS-L-102`
from the desk, and a back-link in the desk's rail), which is the whole reason these
two applications live in one repository: **keep the folders side by side as they are
here** and the ecosystem works as designed.

---

## What the desk does that the site cannot

<table>
  <tr>
    <td width="50%">
      <img src="crestline-operations/docs/images/operations-queue-filtered.png" alt="The enquiry queue narrowed twice: an Open scope chip pressed and one office selected"><br>
      <em>Faceted queue - the facet counts come from the stored records, and the panel note counts what is left.</em>
    </td>
    <td width="50%">
      <img src="crestline-operations/docs/images/operations-reports.png" alt="Reports: availability split, enquiry status mix and weekly counts"><br>
      <em>Reports - every bar is a count over the queue, each with a table beside it.</em>
    </td>
  </tr>
</table>

Destructive paths ask first and mean it: the confirmation dialog names the reference
it is about to remove, and Cancel is a refusal rather than a synonym for Delete - the
`c08-cancel` mutation arm breaks that branch and the suite turns red. Reset is
likewise the desk's own rule, not a backup: it rebuilds the demo queue, keeps every
record that is not demo data, and refuses outright when the stored queue cannot be
parsed.

---

## Setup

```
git clone https://github.com/john-nelsongreat/crestline-property-management.git
cd crestline-property-management
```

**To browse either product**, open the `index.html` inside the folder you want. Both
run from `file://` with nothing installed.

**To see the shared queue work**, serve this folder so both apps are on one origin:

```
python -m http.server 8000
```

then open <http://localhost:8000/crestline-properties/index.html> and
<http://localhost:8000/crestline-operations/index.html> in the same browser. Submit an
enquiry on the site, reload the desk, and the record is in the queue with its
reference. On `file://` the two paths can land on different origins, in which case
they legitimately hold different queues - both products report what they found instead
of pretending otherwise.

**To run the verification**, Node and a real Chromium (Chrome or Edge) are enough:

```
cd crestline-properties  && node tests/unit.js && bash tools/verify.sh   # 38 rows, then 37 at each width
cd ../crestline-operations && node tests/unit.js && bash tools/verify.sh # 49 rows, then 34 / 7 / 7
cd ../crestline-operations && bash tools/brand-check.sh                  # the shared files must be identical
```

Each harness pins the sha256 of the files a pass is evidence about *before* running,
and each project's `tools/negative-control.sh` breaks one thing at a time to prove the
named row can actually fail. See the component READMEs for the full command list:
[Properties](crestline-properties/README.md),
[Operations](crestline-operations/README.md).

---

## Repository layout

```
crestline-properties/     six pages · assets/ (crestline.css, site.css, catalogue, validate,
                          store, pages) · data/ (properties.json → generated properties.js)
                          docs/ (data-contract.md, case-study.md, images/) · tests/ · tools/
crestline-operations/     index.html · assets/ (crestline.css, app.css, store, metrics, forms,
                          ui, views, app) · data/ (properties.js, seed.js)
                          docs/ (desk-contract.md, case-study.md, images/) · tests/ · tools/
tools/                    stage-pages.sh (assembles the hosted copy: the site at /, the desk at
                          operations/) · page-census.py (refuses a copy with an unresolvable
                          reference, a CR in a text file, or a telephone-shaped token outside
                          the placeholder family)
```

The hosted copy is built, not hand-copied, and it is censused before it is published:

```
bash tools/stage-pages.sh            # tmp/pages-dist, then the census over it, exit 0 to publish
python tools/page-census.py <copy>   # the same check against any other directory
```

Regenerating the shared assets is a site-side command, run from
`crestline-operations/` so the reseeding path is the one the gate checks:

```
python crestline-properties/tools/make-assets.py
cd crestline-operations && bash tools/brand-check.sh
```

---

## Known limitations, stated plainly

- **No backend exists, and neither product claims one.** No authentication, no
  roles, no cloud storage, no multi-user synchronisation, no inbox. The desk's rail
  says *this browser*; the site's receipt says no inbox receives the enquiry.
- **Storage is per browser and per origin.** That is why both apps have real
  unavailable / blocked / corrupt / write-failed states rather than a happy path.
- **No availability locking.** `Reserved` and `Letted` are record states an operator
  sets, which is honest for one browser and insufficient for two people.
- **Vector diagrams, not photography.** The imagery is generated SVG, labelled as
  drawings - the business, its consultants and its addresses are fictional.
- **Evidence logs are not committed.** Both projects write run logs to `evidence/`
  and captures to `shots/`; those carry the absolute path of the machine that produced
  them, so they are generated locally on demand. The curated screenshots this
  repository displays live in each component's `docs/images/`.

---

## Documentation

- [Crestline Properties README](crestline-properties/README.md) · [case study](crestline-properties/docs/case-study.md) · [data contract](crestline-properties/docs/data-contract.md)
- [Crestline Operations README](crestline-operations/README.md) · [case study](crestline-operations/docs/case-study.md) · [desk contract](crestline-operations/docs/desk-contract.md)

Portfolio work, built December 2026. The company is fictional; the code, the tests and
the measurements are not.
