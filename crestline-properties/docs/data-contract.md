# Crestline data contract

Written for two readers: the website (`../crestline-properties`) and the
operations desk (`../crestline-operations`). Both are static builds over
`file://`; there is no server, and this document is the only place the
cross-product rules are stated in full. `assets/store.js` points here at line 9.

If a rule below is not true of the code, the code is wrong — not this file.
`tests/unit.js` row **U22** grades the storage half of it, **U17–U21** the form
half, **U09** the query half.

---

## 1. Storage

| | |
|---|---|
| Key | `crestline.enquiries.v1` |
| Version field | `1` (integer, inside the envelope) |
| Writer | the website, on a validated submit |
| Reader | the website (count of open enquiries on the receipt) and the operations desk |
| Lifetime | until the browser's storage is cleared, or the desk resets itself |
| Format | `JSON.stringify(envelope)` |

The key carries its version so that a future record shape cannot be read as the
old one by accident. The operations desk keeps two keys of its own —
`crestline.props.v1` (its working copy of the register) and
`crestline.activity.v1` (what happened) — and only `crestline.enquiries.v1` is
shared. The desk's own keys are stated in `../crestline-operations/docs/`.

### Envelope

```json
{
  "version": 1,
  "savedAt": "2026-12-01T09:14:22.517Z",
  "records": [ { "ref": "CRS-E-1042", "...": "..." } ]
}
```

`savedAt` is rewritten on every save and describes the write, not the records.
`records` is the only field a reader may trust; `version` and `savedAt` are
informational and are surfaced on the desk's data panel when present.

### Record

One enquiry. Fields always present:

| Field | Type | Notes |
|---|---|---|
| `ref` | string | `CRS-E-####`, unique among the records held in the key — see *Reference allocation* |
| `name` | string | 2–80 characters, validator-enforced |
| `phone` | string | Nigerian form, digits and separators only |
| `message` | string | `""` when the form has no free-text field; ≤600 characters |
| `status` | string | always `"New"` on creation; only the desk changes it |
| `createdAt` | string | ISO-8601 UTC, `new Date().toISOString()` |
| `notes` | array | always `[]` from the website; internal desk notes live here |
| `source` | string | always `"website"` for records this build writes |
| `propertyRef` | string or `null` | listing reference, e.g. `CRS-L-104` |
| `email` | string or `null` | `null` when the form did not ask |
| `city` | string or `null` | office city: `Lagos`, `Abuja`, `Port Harcourt` |
| `service` | string or `null` | service title, as shown on `services.html` |
| `intent` | string or `null` | reason code, from the form's own choice list |
| `budget` | number or `null` | NGN, no separators; `null` when not supplied |
| `viewingSlot` | string or `null` | free text ≤60 characters |
| `page` | string or `null` | the URL the enquiry was raised from, for desk context |

Two more fields exist only once the desk has touched a record, and the website
never writes them:

| Field | Type | Notes |
|---|---|---|
| `statusAt` | string or `null` | when the current status was set; the desk's own audit line |
| `demo` | `true` or absent | marks a record that shipped in the demo queue, so *reset to demo data* can restore those without discarding an enquiry a person actually raised |

`source` is how the key says who wrote a record: `"website"` from this build,
`"desk"` from one raised at the desk, and `true` on the `demo` flag for the
fourteen seeded ones. The desk's own reader counts them apart; nothing here
depends on that.

They are additive, which is the whole requirement the desk may place on this
key: a record carrying them must still load through the website's `load()` with
`problem === null` and every field above unchanged. The desk's unit row **S01**
has the site's own module, unmodified, read back what the desk wrote, so this is
checked from both sides rather than assumed.

`budget` is coerced with `Number()` at build time, so a stored record never holds
a numeric string. Absent values are `null`, never `undefined` — `JSON.stringify`
drops `undefined` keys and a reader must not have to guess which happened.

### Reference allocation

`CRS-E-` + zero-padded number, starting above `ID_FLOOR` = **1041**. The next
reference is `max(existing numbers, 1041) + 1`, **not** the record count. A
count-derived id repeats the moment the desk deletes an enquiry, and two records
with one reference cannot be answered separately. Both writers use this same
formula — `nextRef()` in the website's `assets/store.js`, `nextEnquiryRef()` in
the desk's — so neither can allocate below the other.

What that formula does *not* promise is that a number is retired forever. Measured
on the shipped seed (14 records, `CRS-E-1042`…`CRS-E-1055`): delete the highest and
the next enquiry is `CRS-E-1055` again. Deleting from the middle leaves a permanent
gap and the allocation continues above the top. So the guarantee is **one reference,
one record held in the key** — not one reference per enquiry this browser has ever
had. Making it the stronger promise would need a high-water mark stored outside the
records, and a mark only one of the two writers maintains is worse than no mark.

The consequence that has to be handled is the audit trail. `crestline.activity.v1`
events point at a reference, not at a record identity, so a reissued number would
inherit a stranger's history: the panel would show *viewing held for Saturday* above
an enquiry from a different person. The desk therefore deletes a record's own events
with it (`removeEnquiry` prunes the log before writing the deletion notice), which
row **S02** grades in both directions — the freed number does come back, and the
record that takes it carries none of the old one's events.

---

## 2. Failure states

`load()` never throws and never returns a bare array. It returns
`{ records, problem, stored, version?, savedAt? }`, and `append()` reports
`{ record, records, persisted, problem }`. The `problem` values are distinct on
purpose — each one needs a different sentence on screen:

| `problem` | When | What the site says |
|---|---|---|
| `null` | read and write both succeeded | enquiry logged, held on this machine, passed to the desk queue |
| `"unavailable"` | no storage object at all (no `window.localStorage`) | the enquiry was not recorded; two other routes are offered |
| `"blocked"` | `getItem` threw (private mode, blocked `file://` origin) | same sentence, and `append` reports it before attempting the write |
| `"corrupt"` | the stored value is not JSON, or `records` is not an array, or no entry has a `ref` | the stored data could not be read |
| `"write-failed"` | the read was fine, `setItem` threw (quota, disabled writes) | the enquiry was not recorded |

Order matters: `append()` reports `state.problem || "write-failed"`, so a storage
that refuses reads is diagnosed as `"blocked"` rather than the misleading
`"write-failed"`.

A record without a string `ref` is dropped by `load()` instead of being passed to
the UI, so a hand-edited key cannot crash the desk. Dropping is silent by design:
the surviving `problem === null` means "what is readable is readable".

---

## 3. Forms → records

Three forms write enquiries. `name` here is the `CRESTLINE_VALIDATE.FORMS` key.

| Form | Page | Draft fields → record |
|---|---|---|
| `propertyEnquiry` | `property.html` | `name, email, phone, when → viewingSlot, message`; `propertyRef` and `page` come from the resolved `?ref=`; `intent` from the choice field |
| `generalEnquiry` | `contact.html` | `name, email, phone, city, service, budget → Number, message, intent = "General enquiry"`, `page = "contact.html"` |
| `valuation` | `services.html#valuation` | `name, phone, email, area, type, purpose, notes → message`; `intent = "Instruction request"`, `service = serviceTitle("valuation")` — the register's own title, never a literal, because the desk filters on it (row **B22** checks the stored value against `CRESTLINE.services`), `page = "services.html#valuation"` |

Validation ceilings are declared once, in `RAW_RULES`, and each produced rule
carries its own `kind` and `n`. The DOM layer reads them through
`V.bound(field, "maxLen")` rather than holding a second copy, so the counter
beside a textarea and the rule that rejects the submission cannot drift apart.
Row **U21** proves that; rows **U17–U20** prove the rules reject what they claim.

Errors are keyed by `field` (the input's `name`), never by a display label, and
`site.js` paints them into the `.error-text` element inside the same `.field`
region as the control they describe.

---

## 4. Query string

`?` parameters are the only channel between pages, so `parseQuery` owns the
contract. Accepted keys and defaults:

```
q="", city="", purpose="", type="", status="", band="", sort="featured"
```

- Keys not in that list are dropped, not stored in the state object.
- `+` decodes to a space; a value containing `=` survives (`split` limit is not used).
- A `band` that names nothing is reset to `""` rather than filtering to zero rows.
- `serialiseQuery(parseQuery(s))` reproduces `s` for every valid `s` (row **U09**).
- Any value that reaches markup is escaped at the point of use; the sink scan in
  row **U36** grades every `.innerHTML =` statement in `assets/pages.js`, follows
  the value into a helper's parameter, and carries its own planted-defect control.

---

## 5. Listing data

`data/properties.json` is the authored source. `tools/make-assets.py` emits
`data/properties.js` (a `CRESTLINE_CATALOGUE`-shaped global with a CommonJS tail)
and `data/manifest.js`, and the browser runs the same objects Node requires. The register holds
**16 properties, 6 services, 3 offices, 6 consultants, 5 policies**.

Every property carries all 22 fields — there are no optional sub-records, so a
reader does not need a null-check table:

```
ref title type purpose city area price priceUnit priceNote beds baths sqm
status featured yearBuilt serviceCharge title_doc description features
elevation dayListed consultant
```

Domains, enforced by row **U03**:

- `purpose`: `For sale` | `To rent` | `Shortlet`
- `status`: `Available` | `Letted` | `Reserved`
- `type`: `Duplex` | `Apartment` | `Land` | `Studio` | `Commercial`
- `city`: `Lagos` | `Abuja` | `Port Harcourt` — each with an office (row **U06**)
- `ref`: `CRS-L-####`, unique; `consultant` must exist in the practice list
- `featured` is a boolean, and exactly three listings carry it this quarter

### Figures are derived, never stored

No headline number on the site is a constant. `CAT.derived(properties)` computes
`total, byStatus, byCity, byPurpose, byType, available, letted, reserved, areas,
featured, yearBuiltFrom, yearBuiltTo, largest, smallest, areaCount` from the
records, and row **U14** recomputes each one and compares it with what the page
prints.

`CAT.firstPayment(prop)` is the one place money arithmetic lives: annual rent (or
nightly rate) + service charge where the record carries one + 10% agency fee and
10% refundable caution fee for rentals only, totalling "on grant". Sale listings
return `null` — there is no first payment on a purchase. The 10% pair is the
convention the market actually uses, and it is stated as arithmetic on the page
rather than as a claim about a specific tenancy.

---

## 6. Asset manifest

`data/manifest.js` lists every shipped file with `path, kind, ref, bytes, width,
height`. Current population (53 files):

| `kind` | count | `ref` |
|---|---|---|
| `mark`, `mark-light` | 1 each | `null` |
| `hero`, `map`, `icon-script` | 1 each | `null` |
| `elevation` | 16 | property ref |
| `summary` | 16 | property ref |
| `position` | 16 | property ref |

`propertyViews` maps each ref to the three views that must exist for it. Rows
**U26** and **U31** grade that a referenced file is on disk, is listed, matches
its declared size class, and that no listing is drawn without its elevation.

All imagery is authored vector SVG produced by `tools/make-assets.py` — no
photography, no raster generation. That is a deliberate constraint, recorded in
the README.

---

## 7. What this contract does not provide

Stated plainly because the brief requires honesty over simulation:

- No server, no queue, no email is sent. The receipt panel offers a copy-to-
  clipboard text (`CRESTLINE_STORE.asText`) and a `mailto:` route so the enquiry
  can actually reach a human.
- No authentication, no multi-user sync, no audit trail. Two browser profiles on
  two machines hold two independent sets of records.
- No production persistence: clearing browser storage clears the enquiries.
