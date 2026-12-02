# Crestline Operations — desk contract

The rules this application runs on, written down because four of them are the
kind that read as over-engineering until they break: which storage keys it owns,
what a mutation is allowed to report, where the activity log comes from, and what
*reset* is permitted to delete.

`../crestline-properties/docs/data-contract.md` owns the one key this desk shares
with the website. This file owns the two it does not. Where the two documents
touch, the shared one wins.

If a rule below is not true of the code, the code is wrong — not this file.
`tests/unit.js` grades the storage half as rows **S01–S12**, the form half as
**F01–F15**, the figure half as **M01–M06**, the dispatch and escaping half as
**V01–V10**, and export hygiene plus the harness's own integrity as **X01–X06**
(49 rows); `tests/check.html` grades what
only a real layout and a real click can prove — **L** layout, **R** routing,
**C** CRUD round-trips including a full reload and the hand-off to the website,
**X** injection and unreadable storage, **N** console silence (34 rows).
Note that both suites use an **X** prefix for different things: unit X04 is about
storage keys, browser X04 about a refused reset. `tools/negative-control.sh` names
the suite an arm is graded by so an id alone never picks the wrong table.

---

## 1. Keys

| Key | Owner | Written by | Read by |
|---|---|---|---|
| `crestline.enquiries.v1` | the website | the website, and the desk (it edits records it did not create) | both products |
| `crestline.props.v1` | this desk | only this desk | this desk |
| `crestline.activity.v1` | this desk | only this desk | this desk |

All three hold the same envelope the website uses — `{version: 1, savedAt,
records: []}` — because one reader (`readKey`) handles all three and a reader that
has to know which shape a key holds is a reader that will eventually guess.

`resolve()` probes writability by writing a throwaway key of its **own** family
(`crestline.props.v1.probe`) rather than the shared one. A capability probe that
mutates website data is not a probe.

`memoryStorage()` is a second implementation of the same interface, and every
function in `assets/store.js` takes the storage object as its first argument.
That is what lets the unit suite run the real store against a fake, and lets the
desk be pointed at a storage that refuses everything without a `try/catch`
appearing in a view.

---

## 2. What the desk adds to a shared record

The enquiry record is the website's shape; `addEnquiry` writes every field the
site writes, with the same names, so the site's own reader accepts desk output.
Row **S01** makes the *site's* module — unmodified, required from
`../crestline-properties/assets/store.js` — read back what the desk saved.

Fields the desk alone produces:

| Field | On | Meaning |
|---|---|---|
| `source` | enquiry | `"website"`, `"desk"`, or the demo records alongside `demo: true` |
| `demo` | enquiry | shipped queue record; this is what `reset` is allowed to overwrite |
| `statusAt` | enquiry | when the current status was set; `null` until the desk moves it |
| `notes[]` | enquiry | internal desk notes `{by, at, text}` — never shown to a customer |
| `editedAt` | property | last desk edit; absent on a register row nobody has touched |

`source` on a property row says `"register"` or `"desk"`, and it is the reset rule,
not a display label: a desk-authored listing is *removed* by a reset, a register
listing is *restored* from the catalogue.

---

## 3. Reading never writes

`properties()` with no `crestline.props.v1` present returns the authored register
copy without saving it. The desk can therefore be opened, looked around, and
closed leaving zero bytes behind, and `ensureSeeded` — the one unprompted write —
fires only when the shared enquiries key is **absent entirely**, never when it is
merely empty-of-demo. A browser that already holds enquiries raised on the
website is shown those, and the demo queue stays a control the operator chooses.

---

## 4. Mutations report, they do not assume

Every mutation returns a `problem`, and each value needs its own sentence on
screen because the user's next action differs:

| `problem` | When |
|---|---|
| `null` | written and read back |
| `"unavailable"` | no storage object at all |
| `"blocked"` | `getItem` threw — private mode, blocked `file://` origin |
| `"corrupt"` | not JSON, `records` not an array, or no entry has a string `ref` |
| `"write-failed"` | the read was fine and `setItem` threw — quota, disabled writes |
| `"missing"` | the reference is not in the queue — somebody deleted it in another tab |
| `"invalid-status"` | a status outside `STATUS_ORDER` / `PROPERTY_STATUSES` |
| `"incomplete"` | a desk-raised enquiry with no name, phone, or message |
| `"no-seed"` | the demo module did not load |

Order is load-bearing twice:

- A read failure is reported as itself (`state.problem || "missing"`), not
  flattened into `"write-failed"`. A storage that refuses reads and a write that
  refused are different faults with different fixes.
- `records` without a string `ref` are dropped **in the reader**, so a
  hand-edited key cannot crash a table row. Nothing downstream null-checks.

---

## 5. The activity log is derived, then defended

Events are not authored separately. `historyOf(enquiry)` reads out what the record
itself carries — it arrived (`createdAt`), it moved (`statusAt`, only when it is
not still `New`), somebody wrote a note (`notes[].at`). `syncActivity` merges a
record's derived events into the stored log, keyed on `(kind, ref, at)`, so an
enquiry raised on the website appears in the panel with the timestamp the site
gave it and a note written before the record reached the log is not duplicated.

Two consequences, both graded:

**A reset rebuilds the log from the records that exist** rather than replaying a
remembered one, so the panel cannot name something the queue does not have.

**Deleting a record deletes its events.** References are *not* retired forever:
`nextEnquiryRef` is `max(existing) + 1`, so deleting the highest record frees its
number and the next enquiry gets it back (measured on the shipped seed — delete
`CRS-E-1055`, the next allocation is `CRS-E-1055`). Without the prune, the audit
trail would attribute the old enquiry's *viewing held for Saturday* to a different
person's enquiry under the same label. Row **S02** asserts both halves: the number
does come back, and the record taking it carries none of the old one's events.
The one event that survives is the deletion notice itself, which is the event a
record cannot carry about itself.

---

## 6. Reset

`reset()` is the only destructive thing the desk does, so its definition is exact:

1. the register copy is rebuilt from the catalogue;
2. kept = every stored enquiry with `demo` falsy — whether the website raised it or
   somebody typed it at the desk;
3. demo records are restored, and any whose reference a kept record already holds
   is **re-issued above the highest number in the store** rather than written over
   it — two different enquiries under one reference is the failure the shared
   contract exists to prevent;
4. the activity log is rebuilt from the records that now exist.

If the shared key cannot be read, the reset refuses. A reset that overwrote a queue
it could not see would be data loss with a convenience label, and the dialog says
all four steps before it acts.

---

## 7. Figures

`assets/metrics.js` is the only place a number is computed, and every figure on
screen is one of its return values. Aggregates are recounted row **M01–M06**
against the same records, and row **M03** reads the *painted* reports markup and
recounts the weeks locally instead of calling the function it is grading — a chart
compared against the function that drew it proves nothing.

Two figures a dashboard would normally invent are deliberately absent, because
this data cannot support them:

- **No funnel.** A record stores the status it is in now and when it got there, not
  the statuses it passed through. "Everyone contacted went on to view" would be a
  story told around missing data. The reports page shows the status mix and a
  closed rate that follows from it.
- **No conversion rate.** There is no footfall figure to divide by.

`rentRoll` counts only lettings priced `₦ per year` and reports the remainder as
`nightly` rather than converting shortlet rates into an annual figure nobody
quoted them on.

---

## 8. Export

`enquiryCsv` and `PROPERTY_COLS` write RFC-style quoted CSV: every cell quoted,
inner quotes doubled, CRLF line endings, and a leading `=`, `+`, `-`, `@` or tab
escaped with a quote prefix. That last rule is not cosmetic — a spreadsheet
executes whatever a customer typed into an enquiry field, so `=HYPERLINK(...)` in
a message becomes a clickable formula on somebody's desktop otherwise. Row
**X02** round-trips a message containing commas, quotes and a newline through a
quoting-aware parser and requires the text back unchanged.

---

## 9. What this application does not provide

Stated plainly, because the brief asks for an honest local product rather than a
simulated one:

- No server, no authentication, no roles. `actor` on a mutation is a label the desk
  writes for the audit line, not an identity anyone proved.
- No multi-user synchronisation. Two browsers hold two independent stores; the
  `"missing"` problem is the only place a second writer becomes visible.
- No cloud persistence. Clearing browser storage clears the queue.
- Records live in `localStorage`, which is per-origin. Under `file://` this Chrome
  treats pages in different directories as one origin, which is exactly what makes
  the website→desk hand-off demonstrable locally — and it is a property of this
  browser, not a contract other browsers honour.
- The demo queue is authored data with a `demo` marker, not anonymised real
  customer records.
