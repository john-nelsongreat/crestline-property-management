# Crestline Operations — case study

## The brief

The desk behind the website: a commercial-SaaS back office for one operator.
Dashboard totals derived from the actual records, property CRUD with
confirmation, enquiry management with notes and delete, reports whose charts
reflect the underlying records, persistence across reloads, and a reset-to-demo.
Explicitly *not* pretending that production authentication, cloud storage or
multi-user synchronisation exists.

## What was built

One page, four screens, eight routes — dashboard, enquiry queue, property
register, listing record and reports — over `file://` with no build step and no
dependencies. The desk seeds itself on first read: fourteen authored enquiries
and the register's sixteen listings. From then on it shows only what is in that
browser.

The brand layer (`assets/crestline.css`, `assets/crestline/icons.js`) is
byte-identical to the website's; `tools/brand-check.sh` proves that rather than
asserting it. `assets/store.js` and `data/properties.js` are shared with
Crestline Properties, so an enquiry captured on the website lands in this queue.

## Decisions worth recording

- **Every figure on screen is computed from the records in storage.** No total,
  chart or report line is a constant. `assets/metrics.js` is the only place
  aggregation happens, and the Node layer grades its output against the same
  arithmetic recomputed independently.
- **Destructive actions go through one confirmation dialog.** Cancel is a real
  refusal, not a second path to the same write. That single decision is what
  mutation arm `c08-cancel` exists to defend.
- **Nothing is claimed that is not there.** No login screen, no sync indicator,
  no "saved to cloud". Persistence is `localStorage` and the desk says so.
- **A state snapshot is not a database.** `CRESTLINE_OPS_APP.state()` returns an
  in-memory snapshot refreshed on render, so a test that reads it the instant a
  toast appears can catch the pre-write snapshot. The harness now waits for two
  consecutive agreeing reads before asserting. That was found by a control arm
  reporting two different verdicts for identical mutated bytes — the reason a
  suite that can fail is worth more than a suite that passes.

## Verification

Three layers, one exit code, all recorded under `evidence/` with the sha256 of
the seventeen files each pass is evidence about pinned before it runs.

`evidence/` is not committed to the repository, because every log records the
absolute path of the machine that wrote it. The filenames quoted below are
pointers to local artefacts: run the tools named to produce the equivalent files
and the same verdicts on your own machine.

1. `node tests/unit.js` — 49 rows: rules, store, figures, dispatch, export
   hygiene. Certified **49/49**.
2. `tools/verify.sh` — 34 browser rows at 1440px plus the geometry rows again at
   768px and 390px, in a real Chromium. Certified **34/34** on the shipped bytes
   (`evidence/verify-2026-12-02T021754Z.md`).
3. `tools/negative-control.sh` — 16 mutation arms, each breaking one thing and
   requiring the named row to go red. The `c08-cancel` arm is certified: with
   Cancel turned into a second delete, desktop scored **33/34** and the row read
   `C08 FAIL … afterCancel=false toast=""`
   (`evidence/verify-2026-12-02T022010Z.md`), against **34/34** and
   `afterCancel=true` unmutated.

Persistence across a *browser restart* — which an in-page reload cannot test —
is graded by a separate probe: `tools/persist-probe.sh` writes one enquiry
through the shipped store API in a fresh Chrome profile, then reads it back in a
new Chrome process against the same profile, with a third launch against a
different profile as the control. Its result is recorded in
`evidence/persist-probe-*.md`.

## Known limitations

- Single-operator by design. There is no authentication, no multi-user
  synchronisation and no server; two browsers on one machine hold two
  independent desks.
- Storage is `localStorage`, so it is per-browser and per-origin and is cleared
  by the browser, not by the app. Reset-to-demo is provided for exactly that
  reason.
- The 16-arm negative-control run and the persistence probe are executed by
  `tools/negative-control.sh` and `tools/persist-probe.sh`; the current results
  are in `evidence/`, and a run whose digest header does not match the shipped
  bytes describes older bytes.
- Records, figures and enquiries are authored fiction for a fictional firm.
