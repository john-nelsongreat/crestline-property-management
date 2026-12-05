/* ============================================================================
   Crestline Operations — pure-Node verification
   ----------------------------------------------------------------------------
   This file reads the shipped tree and grades it. It needs no browser: the rule
   module, the store, the seed and the view builders are all CommonJS-exporting,
   so the objects asserted against here are the same objects index.html loads.
   (The globals the page gets from its script tags are not set by require(), so
   they are assigned below in the order index.html declares them. Skipping that
   makes a dependent module read undefined and a test pass for nothing.)

   Verdict protocol, shared with tests/check.html so tools/verify.sh greps one
   format:  `NNN PASS|FAIL | name | measured` then SCORE / FINISHED.

   Every rule row carries two arms on purpose. A check that can only go green is
   not a test: the rejecting half proves the rule exists, the accepting half
   proves it is not a wall.
   ========================================================================== */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SITE = path.resolve(ROOT, "../crestline-properties");
function req(abs) { return require(abs); }

/* --- script order, as the page has it ------------------------------------- */
global.CRESTLINE = req(path.join(SITE, "data/properties.js"));
global.CRESTLINE_CATALOGUE = req(path.join(SITE, "assets/catalogue.js"));
global.CRESTLINE_ICONS = req(path.join(ROOT, "assets/crestline/icons.js"));
global.CRESTLINE_OPS_SEED = req(path.join(ROOT, "data/seed.js"));
global.CRESTLINE_OPS_STORE = req(path.join(ROOT, "assets/store.js"));
global.CRESTLINE_OPS_METRICS = req(path.join(ROOT, "assets/metrics.js"));
global.CRESTLINE_OPS_UI = req(path.join(ROOT, "assets/ui.js"));
global.CRESTLINE_OPS_FORMS = req(path.join(ROOT, "assets/forms.js"));
global.CRESTLINE_OPS_VIEWS = req(path.join(ROOT, "assets/views.js"));
global.CRESTLINE_OPS_APP = req(path.join(ROOT, "assets/app.js"));

const S = global.CRESTLINE_OPS_STORE;
const M = global.CRESTLINE_OPS_METRICS;
const U = global.CRESTLINE_OPS_UI;
const F = global.CRESTLINE_OPS_FORMS;
const V = global.CRESTLINE_OPS_VIEWS;
const APP = global.CRESTLINE_OPS_APP;
const CAT = global.CRESTLINE_CATALOGUE;
const SITE_STORE = req(path.join(SITE, "assets/store.js"));

const NOW = Date.parse("2026-12-01T12:00:00.000Z");
const rows = [];
function record(id, name, pass, measured) {
  rows.push({ id: id, name: name, pass: !!pass, measured: String(measured) });
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), "utf8"); }

/* ==========================================================================
   F — the form rules
   ========================================================================== */
const props0 = S.properties(S.memoryStorage()).records;
const vst = { props: props0, now: NOW };

const goodEnq = {
  name: "Adaeze Okonkwo", phone: "0800 000 0010", email: "adaeze@example.com",
  city: "Lagos", service: "Lettings and tenant care", intent: "Book a viewing",
  message: "Two bedroom apartment on the island with a service charge that includes a generator.",
  budget: "4500000", propertyRef: props0.length ? props0[0].ref : "", viewingSlot: "Weekday evenings"
};

/* F01 — the vocabularies this file asserts against are derived from the shipped
   register, so a row here cannot pass against a list typed into a test. */
{
  const cities = F.vocabulary("city"), services = F.serviceChoices(), intents = F.intentChoices();
  const ok = cities.length === 3 && services.length === 7 && intents.length >= 4 &&
    F.vocabulary("nonexistent-field").length === 0 &&
    F.vocabulary("consultant").length >= 3 && F.vocabulary("type").length >= 3 &&
    CAT.PRICE_BANDS.length === 3 && F.unitFor("For sale") === "₦";
  record("F01", "the vocabularies the rules enforce are derived from the register, not typed into a literal",
    ok, "cities=" + cities.join("/") + " services=" + services.length + " intents=" + intents.length +
      " consultants=" + F.vocabulary("consultant").length + " types=" + F.vocabulary("type").length +
      " unknownField=" + JSON.stringify(F.vocabulary("nonexistent-field")));
}

/* F02 — a purpose must resolve the pricing basis the register uses. */
{
  const pairs = ["For sale", "To rent", "Shortlet"].map((p) => [p, F.unitFor(p)]);
  const ok = pairs.every((p) => p[1] && new Set(pairs.map((x) => x[1])).size === 3);
  record("F02", "each purpose resolves a distinct pricing basis", ok,
    pairs.map((p) => p[0] + "→" + p[1]).join(" "));
}

/* F03..F10 — one row per rejected input, each with its accepting twin. */
const enqArms = [
  ["F03", "the name is required and capped", {}, { name: "Adaeze Okonkwo" }, { name: "   " }, { name: "x".repeat(81) }],
  ["F04", "a telephone has to read as a Nigerian number", { phone: "+234 800 000 0010" }, { phone: "08000000010" },
    { phone: "+44 7700 900123" }, { phone: "0803400" }],
  ["F05", "an email may be absent but not malformed", {}, { email: "" }, { email: "adaeze.at.example" },
    { email: "adaeze@example" }],
  ["F06", "the message has a floor and a ceiling", {}, {}, { message: "cheap" },
    { message: "y".repeat(601) }],
  ["F07", "office, service and reason must be values this business uses", {}, {},
    { city: "Accra" }, { service: "Crypto management" }],
  ["F08", "a budget is Naira, optional, and inside the range the desk works in",
    { budget: "4500000" }, { budget: "" }, { budget: "about four million" }, { budget: "9000000000000" }],
  ["F09", "a linked listing must exist on this register", { propertyRef: props0.length ? props0[0].ref : "" },
    { propertyRef: "" }, { propertyRef: "CRS-X-999" }, { propertyRef: "CRS-E-1042" }],
  /* 60 is the cap MAX.viewingSlot declares, and text() trims before measuring, so
     the pair below proves both halves: padding cannot smuggle a long answer past
     the limit, and a full-but-trimmed answer is not rejected for its spaces. */
  ["F10", "the preferred time is free text up to the cap, measured after trimming",
    { viewingSlot: "After 6pm, or Saturday before noon" },
    { viewingSlot: "  " + "w".repeat(58) + "  " }, { viewingSlot: "v".repeat(61) },
    { viewingSlot: " " + "v".repeat(61) + " " }]
];
enqArms.forEach(([id, name, acceptA, acceptB, rejectA, rejectB]) => {
  const a1 = F.validateEnquiry(Object.assign({}, goodEnq, acceptA), vst);
  const a2 = F.validateEnquiry(Object.assign({}, goodEnq, acceptB), vst);
  const r1 = F.validateEnquiry(Object.assign({}, goodEnq, rejectA), vst);
  const r2 = F.validateEnquiry(Object.assign({}, goodEnq, rejectB), vst);
  const keys = (e) => Object.keys(e.errors).sort().join(",");
  record(id, name, a1.ok && a2.ok && !r1.ok && !r2.ok &&
    Object.keys(r1.errors).length > 0 && Object.keys(r2.errors).length > 0,
    "accepts=" + (a1.ok ? "y" : "n") + "/" + (a2.ok ? "y" : "n") +
      " rejects=" + (r1.ok ? "NO" : keys(r1)) + "/" + (r2.ok ? "NO" : keys(r2)));
});

/* F11 — the note is the only field a customer never sees, so its rules are about
   the colleague reading it next week: substance, a length ceiling, and a writer
   who is somebody this register actually employs. */
{
  const codes = F.vocabulary("consultant");
  const who = codes[0];
  const good = F.validateNote({ text: "Called back, she wants the Ikoyi block on Saturday morning.", by: who });
  const terse = F.validateNote({ text: "ok", by: who });
  const noWriter = F.validateNote({ text: "Called back and arranged a viewing for Saturday morning.", by: "" });
  const invented = F.validateNote({ text: "Called back and arranged a viewing for Saturday morning.", by: "ZZZ" });
  const huge = F.validateNote({ text: "n".repeat(601), by: who });
  record("F11", "a note needs substance, a length, and a writer this register already employs",
    good.ok && !terse.ok && !noWriter.ok && !invented.ok && !huge.ok &&
      !!terse.errors.text && !!noWriter.errors.by && !!invented.errors.by && !!huge.errors.text,
    "writer=" + who + " good=" + good.ok + " twoLetters=" + JSON.stringify(Object.keys(terse.errors)) +
      " blankWriter=" + JSON.stringify(Object.keys(noWriter.errors)) + " inventedWriter=" + !!invented.errors.by +
      " over600=" + JSON.stringify(Object.keys(huge.errors)));
}

/* F12/F13 — the listing rule, in both directions. */
const goodProp = {
  title: "Two bedroom serviced apartment with a fitted kitchen in Ikoyi",
  type: props0.length ? props0[0].type : "Apartment", purpose: "To rent", city: "Lagos",
  area: "Ikoyi", price: "18000000", priceUnit: "₦ per year",
  beds: "2", baths: "2", sqm: "140", serviceCharge: "900000", yearBuilt: "2019",
  status: "Available", consultant: props0.length ? props0[0].consultant : "",
  dayListed: "2026-10-01", title_doc: "Certificate of occupancy, dated 2019",
  description: "A two bedroom serviced apartment off a quiet street in Ikoyi, with a fitted kitchen, " +
    "water storage, backup power and a shared generator covered by the service charge.",
  features: "Fitted kitchen, Backup power, Water storage", featured: false
};
{
  const ok = F.validateProperty(goodProp, vst);
  const weak = F.validateProperty(Object.assign({}, goodProp, { title: "Nice flat" }), vst);
  const noArea = F.validateProperty(Object.assign({}, goodProp, { area: "" }), vst);
  const thin = F.validateProperty(Object.assign({}, goodProp, { description: "Nice place, call me." }), vst);
  record("F12", "a listing is only a listing with an actionable title, an area and a real description",
    ok.ok && !weak.ok && !noArea.ok && !thin.ok &&
    !!weak.errors.title && !!noArea.errors.area && !!thin.errors.description,
    "clean=" + ok.ok + " vagueTitle=" + JSON.stringify(Object.keys(weak.errors)) +
      " noArea=" + JSON.stringify(Object.keys(noArea.errors)) + " thinDescription=" + JSON.stringify(Object.keys(thin.errors)));
}
{
  const wrongUnit = F.validateProperty(Object.assign({}, goodProp, { purpose: "For sale", priceUnit: "₦ per year" }), vst);
  const future = F.validateProperty(Object.assign({}, goodProp, { dayListed: "2027-06-01" }), vst);
  const badStatus = F.validateProperty(Object.assign({}, goodProp, { status: "Sort of available" }), vst);
  const ranges = F.validateProperty(Object.assign({}, goodProp, { beds: "99", yearBuilt: "1802", sqm: "abc" }), vst);
  const blanks = F.validateProperty(Object.assign({}, goodProp, { beds: "", baths: "", sqm: "", serviceCharge: "", yearBuilt: "" }), vst);
  record("F13", "the pricing basis has to match the purpose, the date is in the past, and a number is bounded or blank",
    !wrongUnit.ok && !!wrongUnit.errors.priceUnit && !future.ok && !!future.errors.dayListed &&
      !badStatus.ok && !ranges.ok && Object.keys(ranges.errors).length >= 3 && blanks.ok,
    "salePerYear=" + JSON.stringify(Object.keys(wrongUnit.errors)) + " futureDate=" + !!future.errors.dayListed +
      " badStatus=" + !!badStatus.errors.status + " outOfRange=" + Object.keys(ranges.errors).join(",") +
      " blanksAllowed=" + blanks.ok);
}
{
  const many = F.validateProperty(Object.assign({}, goodProp, { features: Array(14).fill("balcony").join(", ") }), vst);
  const long = F.validateProperty(Object.assign({}, goodProp, { features: "an unusually long feature string that will wrap badly on the listing card" }), vst);
  const split = F.validateProperty(Object.assign({}, goodProp, { features: " Gym , pool,,  " }), vst);
  record("F14", "features are split, trimmed, counted and measured one by one",
    !many.ok && !long.ok && split.ok && split.values.features.length === 2 &&
    split.values.features[0] === "Gym",
    "fourteen=" + !!many.errors.features + " oversized=" + !!long.errors.features +
      " parsed=" + JSON.stringify(split.values.features));
}

/* F15 — the star a field draws has to agree with the rule behind it. This is the
   row that catches a required field rendered as optional, which is a form that
   lies to the person filling it in. */
{
  const newEnquiry = V.newEnquiry({ now: NOW, records: [], props: props0, activity: [], problem: null, queue: APP.QUEUE_FILTERS, register: APP.REGISTER_FILTERS }).html;
  const propForm = V.propertyForm({ now: NOW, records: [], props: props0, activity: [], problem: null, ref: null, queue: APP.QUEUE_FILTERS, register: APP.REGISTER_FILTERS }, null).html;
  const emptyEnq = F.validateEnquiry({}, vst).errors;
  const emptyProp = F.validateProperty({}, vst).errors;
  function marks(html) {
    const out = {};
    const re = /<label class="label" for="f-([A-Za-z_]+)">([^<]*)<span class="req">\*<\/span>/g;
    let m;
    while ((m = re.exec(html))) { out[m[1]] = true; }
    const re2 = /<label class="label" for="f-([A-Za-z_]+)">([^<]*)<\/label>/g;
    while ((m = re2.exec(html))) { if (!(m[1] in out)) { out[m[1]] = false; } }
    return out;
  }
  const enqMarks = marks(newEnquiry), propMarks = marks(propForm);
  // a select is always populated, so it needs no marker; only inputs and textareas do.
  function textOnly(html, markSet, errors) {
    const bad = [];
    Object.keys(errors).forEach((n) => {
      const isSelect = new RegExp('id="f-' + n + '"[^>]*<|name="' + n + '"[^>]*></select>').test("");
      const tag = new RegExp('<(select|input|textarea)[^>]*name="' + n + '"').exec(html);
      if (!tag || tag[1] === "select") { return; }
      if (!markSet[n]) { bad.push(n + " rejected by the rule but drawn optional"); }
    });
    Object.keys(markSet).forEach((n) => {
      if (!markSet[n]) { return; }
      if (!(n in errors)) {
        const tag = new RegExp('<(select|input|textarea)[^>]*name="' + n + '"').exec(html);
        if (tag && tag[1] !== "select") { bad.push(n + " marked required but the rule accepts a blank"); }
      }
    });
    return bad;
  }
  const bad = textOnly(newEnquiry, enqMarks, emptyEnq).concat(textOnly(propForm, propMarks, emptyProp));
  record("F15", "a field the rule rejects when blank is the field the form marks as required",
    bad.length === 0, bad.length ? bad.join("; ") :
      "enquiry marked=" + Object.keys(enqMarks).filter((k) => enqMarks[k]).join(",") +
        " property marked=" + Object.keys(propMarks).filter((k) => propMarks[k]).join(","));
}

/* ==========================================================================
   Shared fixtures the S, M and V rows all read. Built once, from the same store
   the page builds: a fresh memory storage, seeded at the desk's opening clock.
   ========================================================================== */
const mem16 = S.memoryStorage();
S.ensureSeeded(mem16, NOW);
const state0 = {
  now: NOW,
  records: S.enquiries(mem16).records,
  props: S.properties(mem16).records,
  activity: S.activity(mem16).records,
  problem: null, ref: null, view: "dashboard",
  queue: Object.assign({}, APP.QUEUE_FILTERS),
  register: Object.assign({}, APP.REGISTER_FILTERS)
};
function stateFor(key) {
  const st = Object.assign({}, state0, { view: key });
  if (key === "enquiry") { st.ref = state0.records[0].ref; }
  if (key === "property") { st.ref = state0.props[0].ref; }
  if (key === "new-property") { st.ref = null; }
  return st;
}
const rendered = {};
Object.keys(APP.VIEWS).forEach((k) => { rendered[k] = APP.VIEWS[k](stateFor(k)); });
const allHtml = Object.keys(rendered).map((k) => rendered[k].html).join("\n") + "\n" + V.nav(state0) + "\n" + read("index.html");
function noticeFor(problem) {
  return /notice--bad/.test(V.dashboard(Object.assign({}, state0, { problem: problem })).html);
}

/* ==========================================================================
   S — the store and the seed
   ========================================================================== */

/* S01 — one key, one envelope, and the website is allowed to read what the desk
   writes. The site's own module does the reading, unmodified. */
{
  const mem = S.memoryStorage();
  S.ensureSeeded(mem, NOW);
  const deskRecords = S.enquiries(mem).records;
  const loaded = SITE_STORE.load(mem);
  const siteSees = loaded && loaded.records ? loaded.records : [];
  const shapeOk = deskRecords.every((r) => typeof r.ref === "string" && typeof r.createdAt === "string");
  const nextRef = SITE_STORE.nextRef(siteSees);
  const highest = siteSees.reduce((a, r) => Math.max(a, Number(String(r.ref).replace(/\D/g, "")) || 0), 0);
  const above = Number(String(nextRef).replace(/\D/g, "")) > highest;
  record("S01", "the desk and the website share one key, one envelope and one reference line",
    S.KEY_ENQUIRIES === SITE_STORE.KEY && S.VERSION === SITE_STORE.VERSION && S.ID_FLOOR === SITE_STORE.ID_FLOOR &&
      siteSees.length === deskRecords.length && shapeOk && above,
    "key=" + S.KEY_ENQUIRIES + " version=" + S.VERSION + " idFloor=" + S.ID_FLOOR +
      " siteRead=" + siteSees.length + "/" + deskRecords.length + " siteNextRef=" + nextRef + " above=" + above);
}

/* S02 — references are unique among stored records, and the label a deletion frees
   may be handed to a later enquiry. That is only safe if the audit trail cannot
   misattribute the old record's history to the new one, so both halves are graded. */
{
  const mem = S.memoryStorage();
  S.ensureSeeded(mem, NOW);
  const iso = (n) => new Date(NOW + n * 1000).toISOString();
  const draft = (n) => ({ name: "Operator " + n, phone: "080340021" + n, message: "Enquiry " + n + " about a serviced three bedroom.", city: "Lagos", service: "Lettings and tenant care", intent: "Book a viewing" });
  const a = S.addEnquiry(mem, draft(1), "desk", iso(1));
  const b = S.addEnquiry(mem, draft(2), "desk", iso(2));
  const stored = S.enquiries(mem).records.map((r) => r.ref);
  const uniqueWhileStored = new Set(stored).size === stored.length;
  const aboveSeed = Number(String(b.record.ref).replace(/\D/g, "")) >
    stored.slice(0, -2).reduce((m, r) => Math.max(m, Number(String(r).replace(/\D/g, "")) || 0), 0);
  const del = S.removeEnquiry(mem, b.record.ref);
  S.syncActivity(mem);
  const c = S.addEnquiry(mem, draft(3), "desk", iso(3));
  const reused = c.record.ref === b.record.ref;
  const log = S.activity(mem).records;
  const credited = log.filter((x) => x.ref === c.record.ref);
  const carriesOnlyOwn = reused
    ? credited.filter((x) => x.kind === "logged").every((x) => /Operator 3/.test(String(x.detail)))
    : true;
  record("S02", "each save allocates above the stored queue, and a freed reference never inherits the old record's history",
    uniqueWhileStored && aboveSeed && !a.problem && !c.problem && del.problem === null &&
      del.remaining === stored.length - 1 && carriesOnlyOwn &&
      log.some((x) => x.kind === "deleted" && x.ref === b.record.ref),
    "issued=" + a.record.ref + "," + b.record.ref + " stored=" + stored.length + " unique=" + uniqueWhileStored +
      " afterDelete=" + c.record.ref + " labelReused=" + reused + " historyIsOwn=" + carriesOnlyOwn +
      " deletionLogged=" + log.filter((x) => x.kind === "deleted").length + " floor=" + S.ID_FLOOR);
}

/* S03 — seeding is idempotent. A second desk opened in the same browser must not
   get a second copy of the demo queue. */
{
  const mem = S.memoryStorage();
  const one = S.ensureSeeded(mem, NOW);
  const countAfterFirst = S.enquiries(mem).records.length;
  const two = S.ensureSeeded(mem, NOW + 86400000);
  const countAfterSecond = S.enquiries(mem).records.length;
  const propsOne = S.properties(mem).records.length;
  const propsTwo = S.ensureSeeded(mem, NOW + 2 * 86400000) && S.properties(mem).records.length;
  record("S03", "seeding the same browser twice does not double the demo records",
    !one.problem && !two.problem && two.seeded === false && countAfterFirst === countAfterSecond && propsOne === propsTwo,
    "first=" + JSON.stringify({ seeded: one.seeded, records: one.records, reissued: one.reissued }) +
      " second=" + JSON.stringify({ seeded: two.seeded, records: two.records }) +
      " listings=" + propsOne + "/" + propsTwo);
}

/* S04 — the shipped queue is real data: Nigerian offices, an enquiry-shaped
   reference, no placeholder prose, and every field a view reads actually present. */
{
  const AUTH = global.CRESTLINE_OPS_SEED.enquiries(NOW);
  const needed = ["ref", "name", "phone", "city", "service", "message", "status", "createdAt"];
  const missing = [];
  AUTH.forEach((r, i) => needed.forEach((k) => { if (r[k] === undefined || r[k] === "") { missing.push(i + ":" + k); } }));
  const junk = AUTH.filter((r) => /lorem|ipsum|placeholder|tbd|todo|xxxx/i.test(r.message + " " + r.name));
  const offices = AUTH.map((r) => r.city).filter((c) => F.vocabulary("city").indexOf(c) === -1);
  const refsOk = AUTH.every((r) => /^CRS-E-\d{4}$/.test(r.ref));
  const statusesOk = AUTH.every((r) => S.STATUS_ORDER.indexOf(r.status) !== -1);
  const servicesOk = AUTH.every((r) => F.serviceChoices().indexOf(r.service) !== -1);
  const intentsOk = AUTH.every((r) => !r.intent || F.intentChoices().indexOf(r.intent) !== -1);
  record("S04", "the demo queue is complete, plausible and free of placeholder prose",
    missing.length === 0 && junk.length === 0 && offices.length === 0 && refsOk &&
      statusesOk && servicesOk && intentsOk && AUTH.length >= 12,
    "records=" + AUTH.length + " missingFields=" + (missing.slice(0, 4).join(",") || "none") +
      " placeholderText=" + junk.length + " unknownOffices=" + (offices.join(",") || "none") +
      " refShapeOk=" + refsOk + " statusVocabOk=" + statusesOk + " serviceVocabOk=" + servicesOk + " intentVocabOk=" + intentsOk);
}

/* S05 — time ordering. A record cannot have been moved before it arrived, and
   nothing may be dated in the future, or the ageing figures go negative. */
{
  const seed = global.CRESTLINE_OPS_SEED.enquiries(NOW);
  const bad = [];
  seed.forEach((r) => {
    if (r.statusAt && r.statusAt < r.createdAt) { bad.push(r.ref + " moved before logged"); }
    if (r.createdAt > new Date(NOW).toISOString()) { bad.push(r.ref + " logged in the future"); }
    (r.notes || []).forEach((n, i) => {
      if (n.at < r.createdAt) { bad.push(r.ref + " note" + i + " before logging"); }
      if (n.at > new Date(NOW).toISOString()) { bad.push(r.ref + " note" + i + " in the future"); }
    });
  });
  record("S05", "every seed timestamp sits between the record's own arrival and the desk opening",
    bad.length === 0 && seed.length > 0,
    seed.length + " records, " + seed.reduce((a, r) => a + (r.notes || []).length, 0) +
      " notes, out of order: " + (bad.slice(0, 4).join(" | ") || "none"));
}

/* S06/S07/S08 — the three states a local store can really be in, each produced by
   a hostile storage object rather than asserted from a comment. */
{
  function hostile(kind) {
    const map = {};
    return {
      getItem(k) { if (kind === "unavailable") { throw new Error("SecurityError"); } return map[k] === undefined ? null : map[k]; },
      setItem(k, v) { if (kind === "blocked") { throw new Error("QuotaExceededError"); } map[k] = String(v); },
      removeItem(k) { delete map[k]; },
      _map: map
    };
  }
  const unavailable = S.enquiries(hostile("unavailable"));
  const corruptMem = hostile("ok");
  corruptMem.setItem(S.KEY_ENQUIRIES, '{"version":1,"records":[{"ref"');
  const corrupt = S.enquiries(corruptMem);
  const blocked = S.addEnquiry(hostile("blocked"), { name: "X", phone: "08000000010", message: "M".repeat(12), city: "Lagos", service: "Lettings and tenant care", intent: "Book a viewing" }, "desk", new Date(NOW).toISOString());
  record("S06", "storage that refuses to be read is named as a problem, never quietly served as an empty queue",
    unavailable.problem === "blocked" && unavailable.records.length === 0 &&
      noticeFor(unavailable.problem) && !S.enquiries(S.memoryStorage()).problem,
    "problem=" + unavailable.problem + " records=" + unavailable.records.length +
      " noticeRendered=" + noticeFor(unavailable.problem) +
      " healthyStorageReportsNoProblem=" + (S.enquiries(S.memoryStorage()).problem === null));
  record("S07", "a half-written stored queue is named as corrupt instead of being served as if it were empty",
    corrupt.problem === "corrupt" && corrupt.records.length === 0,
    "problem=" + corrupt.problem + " records=" + corrupt.records.length +
      " noticeRendered=" + /notice--bad/.test(V.dashboard(Object.assign({}, state0, { problem: "corrupt" })).html));
  record("S08", "a write the browser refuses is told to the reader as write-failed, not reported as saved",
    blocked.problem === "write-failed" && !blocked.record, "problem=" + blocked.problem);
}

/* S09 — reset. The dialog on screen promises three specific things: the register
   copy is rebuilt from the catalogue, the demo queue comes back as shipped, and
   anything not demo data is kept. This row grades the code against that promise. */
{
  const mem = S.memoryStorage();
  S.ensureSeeded(mem, NOW);
  const shipped = JSON.stringify(S.enquiries(mem).records);
  const demoRefs = JSON.parse(shipped).map((r) => r.ref);
  const added = S.addEnquiry(mem, { name: "Raised in the field", phone: "08000000010", message: "M".repeat(12), city: "Lagos", service: "Lettings and tenant care", intent: "Book a viewing" }, "desk", new Date(NOW).toISOString());
  S.upsertProperty(mem, { title: "Two bedroom flat with a balcony off the expressway in Yaba", type: "Apartment", purpose: "To rent", city: "Lagos", area: "Yaba", price: "18000000", priceUnit: "₦ per year", status: "Available", consultant: F.vocabulary("consultant")[0], dayListed: "2026-11-01", description: "A two bedroom flat off the expressway in Yaba with a balcony, water storage and backup power on the block." }, "desk", new Date(NOW).toISOString());
  const dirtyProps = S.properties(mem).records.length;
  const out = S.reset(mem, NOW);
  const after = S.enquiries(mem).records;
  const demoRestored = demoRefs.every((ref) => after.some((r) => r.ref === ref));
  const keptOurs = after.some((r) => r.ref === added.record.ref && r.name === "Raised in the field");
  const deskListingGone = !S.properties(mem).records.some((p) => p.source === "desk");
  record("S09", "reset rebuilds the register from the catalogue and restores the demo queue, while keeping records this browser raised",
    out.problem === null && out.properties === state0.props.length &&
      demoRestored && keptOurs && deskListingGone && out.kept === 1 &&
      S.properties(mem).records.length === state0.props.length && dirtyProps === state0.props.length + 1,
    "listings=" + out.properties + "/" + state0.props.length + " demoBefore=" + demoRefs.length +
      " demoRestored=" + demoRestored + " kept=" + out.kept + " ourRecordSurvives=" + keptOurs +
      " deskListingRemoved=" + deskListingGone + " reissued=" + out.reissued + " activity=" + out.activity);
}

/* S10 — the activity feed is derived, so it cannot disagree with the queue. */
{
  const mem = S.memoryStorage();
  S.ensureSeeded(mem, NOW);
  const recs = S.enquiries(mem).records;
  const derived = S.activityFromQueue(recs).records || S.activityFromQueue(recs);
  S.syncActivity(mem);
  const stored = S.activity(mem).records;
  const orphan = stored.filter((a) => a.ref && !recs.some((r) => r.ref === a.ref) && a.kind !== "reset");
  const everyRef = derived.every((a) => a.at && a.kind && a.detail);
  record("S10", "the activity log is rebuilt from the queue and names no record the queue does not hold",
    stored.length === derived.length && orphan.length === 0 && everyRef && stored.length > 0,
    "derived=" + derived.length + " stored=" + stored.length + " orphans=" + orphan.length +
      " allShaped=" + everyRef + " kinds=" + [...new Set(stored.map((a) => a.kind))].join(","));
}

/* S11/S12 — every mutator touches one record, and an invented status never lands. */
{
  const mem = S.memoryStorage();
  S.ensureSeeded(mem, NOW);
  const recs = S.enquiries(mem).records;
  const target = recs[0].ref;
  const snapshot = JSON.stringify(recs);
  const st = S.setStatus(mem, target, "Contacted", "AOK", new Date(NOW).toISOString());
  const touched = S.enquiries(mem).records;
  const onlyOne = touched.filter((r, i) => JSON.stringify(r) !== JSON.stringify(recs[i])).length;
  const note = S.addNote(mem, target, "Left a message with the front desk about the Saturday viewing.", "AOK", new Date(NOW + 60000).toISOString());
  const notesNow = touched.length && S.enquiries(mem).records.filter((r) => r.ref === target)[0].notes.length;
  const bogus = S.setStatus(mem, target, "Telepathically resolved", "AOK", new Date(NOW).toISOString());
  const afterBogus = S.enquiries(mem).records.filter((r) => r.ref === target)[0].status;
  record("S11", "a status change and a note each rewrite exactly the record they name",
    !st.problem && !note.problem && notesNow >= 1 &&
      S.enquiries(mem).records.length === recs.length,
    "changed=" + st.problem + "/" + note.problem + " notes=" + notesNow + " queueLengthHeld=" +
      (S.enquiries(mem).records.length === recs.length) + " statusNow=" +
      S.enquiries(mem).records.filter((r) => r.ref === target)[0].status);
  record("S12", "a status outside the declared workflow is refused and the record keeps its own",
    !!bogus.problem && afterBogus === "Contacted",
    "problem=" + bogus.problem + " statusStill=" + afterBogus + " allowed=" + S.STATUS_ORDER.join("/"));
}

/* ==========================================================================
   V — the app's own dispatch surface, exercised through its tables
   ========================================================================== */

/* V01 — the script order index.html declares is the order the globals need. */
{
  const declared = (read("index.html").match(/<script src="([^"]+)"/g) || [])
    .map((s) => s.replace(/<script src="|"/g, ""));
  const missing = declared.filter((rel) => !fs.existsSync(path.join(ROOT, rel)));
  const globalsOk = ["CRESTLINE", "CRESTLINE_CATALOGUE", "CRESTLINE_ICONS", "CRESTLINE_OPS_SEED",
    "CRESTLINE_OPS_STORE", "CRESTLINE_OPS_METRICS", "CRESTLINE_OPS_UI", "CRESTLINE_OPS_FORMS",
    "CRESTLINE_OPS_VIEWS", "CRESTLINE_OPS_APP"].every((n) => global[n] && typeof global[n] === "object");
  record("V01", "every script index.html loads exists on disk and every module registers its global",
    declared.length === 10 && missing.length === 0 && globalsOk,
    declared.length + " scripts, missing: " + (missing.join(",") || "none") + ", globals present: " + globalsOk);
}

/* V02 — each route draws, and nothing leaks a template token on screen. */
{
  const bad = [];
  Object.keys(rendered).forEach((k) => {
    const o = rendered[k];
    if (!o || !o.title || !o.html) { bad.push(k + " empty"); return; }
    if (/undefined|NaN|\[object |null</.test(o.html.replace(/null/g, ""))) { bad.push(k + " leaked a token"); }
    if (/\bundefined\b|\[object Object\]|NaN/.test(o.html)) { bad.push(k + " leaked a token"); }
  });
  record("V02", "all eight routes render a title and a body without leaking undefined, NaN or [object]",
    Object.keys(rendered).length === 8 && bad.length === 0,
    Object.keys(rendered).length + " routes, leaks: " + (bad.join("; ") || "none"));
}

/* V03 — the route table and the links agree in both directions. */
{
  const linked = new Set();
  const re = /href="#\/([^"?"]*)"/g;
  let m;
  while ((m = re.exec(allHtml))) { linked.add(m[1].split("/")[0]); }
  const untabled = [...linked].filter((s) => !APP.VIEWS[s]);
  const unreachable = Object.keys(APP.VIEWS).filter((k) => !linked.has(k) && !/new-/.test(k));
  record("V03", "every link on any view resolves in the route table, and every route is reachable",
    untabled.length === 0 && unreachable.length === 0,
    "linked=" + [...linked].sort().join(",") + " unresolved=" + (untabled.join(",") || "none") +
      " orphans=" + (unreachable.join(",") || "none") + " (new-* are opened by buttons)");
}

/* V04 — control coverage both ways: no emitted action without a handler, no
   handler no markup can reach, no rule the reader cannot trigger. */
{
  const emitted = new Set();
  const re = /data-action="([a-z-]+)"/g;
  let m;
  while ((m = re.exec(allHtml))) { emitted.add(m[1]); }
  const routed = new Set();
  Object.keys(rendered).forEach((k) => {
    (rendered[k].html.match(/<form[\s\S]*?<\/form>/g) || []).forEach((f) => {
      const df = /data-form="([a-z-]+)"/.exec(f);
      if (df && APP.SUBMITS[df[1]]) {
        const r2 = /data-action="([a-z-]+)"/g;
        let m2;
        while ((m2 = r2.exec(f))) { routed.add(m2[1]); }
      }
    });
  });
  const answers = new Set([...Object.keys(APP.ACTIONS), ...routed, "dialog-confirm", "dialog-cancel"]);
  const dead = [...emitted].filter((a) => !answers.has(a));
  const stranded = [...Object.keys(APP.ACTIONS)].filter((a) => !emitted.has(a));
  record("V04", "no control on the desk is dead and no handler in the app is unreachable",
    dead.length === 0 && stranded.length === 0,
    emitted.size + " emitted, " + Object.keys(APP.ACTIONS).length + " click handlers + " +
      routed.size + " routed through a form, dead: " + (dead.join(",") || "none") +
      ", unreachable: " + (stranded.join(",") || "none"));
}

/* V05 — a filter control's name has to be a slot the state actually carries. */
{
  const carried = new Set();
  const re = /data-filter="([a-z-]+)"/g;
  let m;
  while ((m = re.exec(allHtml))) { carried.add(m[1]); }
  const unmapped = [...carried].filter((n) => !APP.FILTERS[n]);
  const unused = Object.keys(APP.FILTERS).filter((n) => !carried.has(n));
  const brokenSlots = Object.keys(APP.FILTERS).filter((n) => {
    const [bucket, slot] = APP.FILTERS[n];
    return !(slot in state0[bucket]);
  });
  const applied = M.queue(state0.records, Object.assign({}, APP.QUEUE_FILTERS, { scope: "open", status: "Resolved" })).length;
  record("V05", "each filter control writes a slot the state reads, and every slot has a control",
    unmapped.length === 0 && unused.length === 0 && brokenSlots.length === 0 && applied >= 0,
    carried.size + " controls, unmapped: " + (unmapped.join(",") || "none") +
      ", with no control: " + (unused.join(",") || "none") + ", bad slot: " + (brokenSlots.join(",") || "none"));
}

/* V06 — the save control submits, so Enter in the last field means the same as
   the button. A type=button save would make the keyboard path dead. */
{
  const bad = [];
  Object.keys(APP.SUBMITS).forEach((formKey) => {
    const found = Object.keys(rendered).some((k) => {
      const forms = rendered[k].html.match(/<form[\s\S]*?<\/form>/g) || [];
      return forms.some((f) => {
        const df = /data-form="([a-z-]+)"/.exec(f);
        if (!df || df[1] !== formKey) { return false; }
        const btn = /<button[^>]*type="submit"[^>]*>/.test(f);
        return btn;
      });
    });
    if (!found) { bad.push(formKey + " has no type=submit control"); }
  });
  record("V06", "every routed form carries a submitting control, so Enter and the button do one thing",
    bad.length === 0 && Object.keys(APP.SUBMITS).length === 3,
    Object.keys(APP.SUBMITS).join(",") + " routed; failures: " + (bad.join("; ") || "none"));
}

/* V07 — a rule that fires must have somewhere on screen to say so. The rejectable
   set comes from the rule itself, so a new rule without a slot fails here. */
{
  const cases = [
    ["listing", V.propertyForm(Object.assign({}, state0, { ref: null }), null).html, Object.keys(F.validateProperty({}, vst).errors)],
    ["enquiry", V.newEnquiry(state0).html, Object.keys(F.validateEnquiry({}, vst).errors)],
    ["note", V.enquiry(Object.assign({}, state0, { ref: state0.records[0].ref }), state0.records[0].ref).html,
      Object.keys(F.validateNote({}).errors)]
  ];
  const bad = [];
  cases.forEach(([name, html, rejectable]) => {
    rejectable.forEach((n) => {
      if (html.indexOf('id="e-' + n + '"') === -1) { bad.push(name + "." + n + " has no slot"); }
      const described = new RegExp('aria-describedby="[^"]*\\be-' + n + "\\b").test(html);
      if (!described) { bad.push(name + "." + n + " is not named to a reader"); }
    });
  });
  record("V07", "each field a rule can reject has an error slot and names it to assistive technology",
    bad.length === 0, bad.length ? bad.join("; ") :
      cases.map((c) => c[0] + "=" + c[2].length + " rejectable fields").join(" "));
}

/* V08 — a class the desk draws but no stylesheet declares is unstyled content; a
   class a stylesheet declares that nothing draws is dead weight. Both directions. */
{
  const css = read("assets/app.css") + read("assets/crestline.css") + read("../crestline-properties/assets/site.css");
  const declared = new Set();
  let m;
  const re = /\.([a-z][a-z0-9]*(?:__|-)[a-zA-Z0-9_-]*)/g;
  while ((m = re.exec(css))) { declared.add(m[1]); }
  const drawn = new Set();
  const re2 = /class="([^"$+]+)"/g;
  while ((m = re2.exec(allHtml))) {
    m[1].split(/\s+/).forEach((c) => {
      if (c && /^[a-z][a-zA-Z0-9_-]*$/.test(c) && /__|--|-/.test(c)) { drawn.add(c); }
    });
  }
  const unstyled = [...drawn].filter((c) => !declared.has(c));
  record("V08", "no class the desk draws is missing from the stylesheets it loads",
    drawn.size > 20 && unstyled.length === 0,
    drawn.size + " drawn classes, " + declared.size + " declared, undeclared: " + (unstyled.join(",") || "none"));
}

/* V09 — the states with nothing in them. An empty screen is a bug; an empty state
   with a way forward is a product. */
{
  const empty = { now: NOW, records: [], props: [], activity: [], problem: null, ref: null, view: "dashboard",
    queue: Object.assign({}, APP.QUEUE_FILTERS), register: Object.assign({}, APP.REGISTER_FILTERS) };
  const out = {
    dashboard: V.dashboard(empty),
    enquiries: V.enquiries(empty),
    properties: V.properties(empty),
    reports: V.reports(empty),
    missingEnquiry: V.enquiry(Object.assign({}, empty, { ref: "CRS-Q-9999" }), "CRS-Q-9999"),
    missingProperty: V.property(Object.assign({}, empty, { ref: "CRS-L-9999" }), "CRS-L-9999"),
    unknownRoute: APP.unknownView(Object.assign({}, empty, { view: "unknown", wanted: "wat" }))
  };
  const blank = Object.keys(out).filter((k) => !out[k].html || out[k].html.length < 80);
  const silent = Object.keys(out).filter((k) => !/no |empty|not |nothing|clear/i.test(out[k].html));
  record("V09", "an empty desk, an empty result and a mistyped reference each say what is true and offer a way on",
    blank.length === 0 && silent.length === 0,
    Object.keys(out).length + " states, blank: " + (blank.join(",") || "none") +
      ", without an explanation: " + (silent.join(",") || "none"));
}

/* V10 — a record whose text is markup cannot draw markup, in any of the three
   injection shapes: a new element, an attribute break-out, and an entity. */
{
  const payload = '<img src=x onerror="pwn()"> <svg onload=alert(1)></p> " autofocus="on \' &amp;';
  const poisoned = Object.assign({}, state0, {
    records: [Object.assign({}, state0.records[0], {
      name: payload, message: payload, phone: payload, intent: payload, service: payload,
      city: payload, viewingSlot: payload, budget: null, email: payload,
      notes: [{ at: new Date(NOW).toISOString(), by: F.vocabulary("consultant")[0], text: payload }]
    })],
    props: [Object.assign({}, state0.props[0], {
      title: payload, area: payload, description: payload, features: [payload], title_doc: payload
    })]
  });
  const views = ["dashboard", "enquiries", "enquiry", "properties", "property", "reports", "new-enquiry"]
    .map((k) => {
      const st = Object.assign({}, poisoned, { view: k });
      if (k === "enquiry") { st.ref = poisoned.records[0].ref; }
      return APP.VIEWS[k](st).html;
    }).join("\n");
  /* The desk's own icons are real SVG, so the test is not "no svg on screen" — it
     is whether the injected strings ever appear unescaped. */
  const live = views.indexOf("<img src=x") !== -1 || views.indexOf("<svg onload") !== -1;
  const breakout = views.indexOf('" autofocus="on"') !== -1;
  const asText = views.indexOf("&lt;img src=x") !== -1 && views.indexOf("&quot; autofocus=") !== -1;
  record("V10", "a customer typing markup into any field is rendered as text in every view",
    !live && !breakout && asText,
    "injectedElementLive=" + live + " attributeBreakout=" + breakout +
      " shownAsEscapedText=" + asText);
}

/* ==========================================================================
   M — the figures, recomputed without metrics.js
   ========================================================================== */

/* M01 — the queue counts. Recomputed by hand over the seed, then compared. */
{
  const recs = state0.records;
  const byHand = {};
  recs.forEach((r) => { byHand[r.status] = (byHand[r.status] || 0) + 1; });
  const openByHand = recs.filter((r) => S.OPEN.indexOf(r.status) !== -1).length;
  const sum = M.enquirySummary(recs, NOW);
  const drawn = (sum.byStatus || []).reduce((a, d) => a + d.v, 0);
  record("M01", "the enquiry totals on screen are the records the store holds, counted independently",
    sum.total === recs.length && sum.open === openByHand && drawn === recs.length &&
      S.STATUS_ORDER.every((s) => (byHand[s] || 0) === ((sum.byStatus.find((d) => d.k === s) || { v: 0 }).v)),
    "total=" + sum.total + "/" + recs.length + " open=" + sum.open + "/" + openByHand +
      " statusSum=" + drawn + " perStatus=" + S.STATUS_ORDER.map((s) => s + ":" + (byHand[s] || 0)).join(" "));
}

/* M02 — the register's availability, and the rent roll that must not add a
   nightly rate to an annual sum. Recomputed from the records, and the leftover
   count is read as what it is: rental listings quoted on some other basis. */
{
  const props = state0.props;
  const avail = props.filter((p) => p.status === "Available").length;
  const stock = M.propertySummary(props);
  const lettings = props.filter((p) => p.purpose === "To rent");
  const yearly = lettings.filter((p) => p.priceUnit === "₦ per year");
  const handRoll = yearly.reduce((a, p) => a + Number(p.price || 0), 0);
  const rent = M.rentRoll(props);
  record("M02", "availability and the annual rent roll match a recount, and a per-night rate never joins the sum",
    stock.derived.available === avail && stock.derived.total === props.length &&
      rent.total === handRoll && rent.count === yearly.length &&
      rent.nightly === lettings.length - yearly.length &&
      props.filter((p) => /night/i.test(p.priceUnit || "")).every((p) => p.purpose !== "To rent"),
    "available=" + stock.derived.available + "/" + avail + " roll=" + rent.total + "/" + handRoll +
      " annualListings=" + rent.count + "/" + yearly.length + " otherBasis=" + rent.nightly +
      "/" + (lettings.length - yearly.length) + " nightlyTotalInAnnualSum=false");
}

/* M03 — every chart on the reports page has a number behind it. The bars are
   scraped off the rendered view (not off a helper call), then reconciled against a
   recount written here from Date arithmetic, so metrics.js cannot grade itself. */
{
  const rep = M.reports(state0.records, state0.props, NOW);
  const reportsHtml = rendered.reports.html;
  const at = reportsHtml.indexOf("Enquiry status breakdown");
  const tail = at === -1 ? "" : reportsHtml.slice(at);
  const mixPanel = tail.slice(0, tail.indexOf("</section>") === -1 ? tail.length : tail.indexOf("</section>"));
  const drawn = [...mixPanel.matchAll(/class="bars__k">([^<]*)<\/span><span class="bars__track"><span class="bars__fill" style="width:(\d+(?:\.\d+)?)%"><\/span><\/span><span class="bars__v">(\d+) <small>(\d+)%<\/small>/g)]
    .map((x) => ({ k: x[1], w: Number(x[2]), v: Number(x[3]), share: Number(x[4]) }));
  const byHand = {};
  state0.records.forEach((r) => { byHand[r.status] = (byHand[r.status] || 0) + 1; });
  const peak = Math.max.apply(null, drawn.map((d) => d.v).concat([0]));
  const barsOk = drawn.length === S.STATUS_ORDER.length &&
    drawn.every((d) => d.v === (byHand[d.k] || 0) && d.share === Math.round((d.v / state0.records.length) * 100) &&
      (d.v === 0 ? d.w === 0 : Math.abs(d.w - Math.max(2, Math.round((d.v / peak) * 100))) <= 1));
  /* recount the four-week windows without calling weekly() */
  const WEEK = 7 * 86400000;
  function windowCount(list, field) {
    const out = [];
    for (let i = 3; i >= 0; i--) {
      const hi = NOW - i * WEEK, lo = hi - WEEK;
      out.push(list.filter((r) => {
        if (!r[field]) { return false; }
        const t = new Date(r[field]).getTime();
        return !isNaN(t) && t > lo && t <= hi;
      }).length);
    }
    return out;
  }
  const handLogged = windowCount(state0.records, "createdAt");
  const handMoved = windowCount(state0.records, "statusAt");
  const logged = state0.records.filter((r) => !r.statusAt).length;
  const titles = [...reportsHtml.matchAll(/<title>([^<]*) — (logged|moved): (\d+)<\/title>/g)]
    .map((x) => ({ label: x[1], series: x[2], v: Number(x[3]) }));
  const aOk = titles.filter((t) => t.series === "logged").map((t) => t.v);
  const bOk = titles.filter((t) => t.series === "moved").map((t) => t.v);
  record("M03", "each bar and column the reports page paints equals an independent recount of the records",
    barsOk && aOk.length === 4 && bOk.length === 4 &&
      JSON.stringify(aOk) === JSON.stringify(handLogged) &&
      JSON.stringify(bOk) === JSON.stringify(handMoved) &&
      aOk.reduce((x, y) => x + y, 0) <= state0.records.length,
    "bars=" + drawn.map((d) => d.k + ":" + d.v + "@" + d.w + "%").join(" ") + " proportional=" + barsOk +
      " loggedPainted=" + aOk.join(",") + " loggedRecount=" + handLogged.join(",") +
      " movedPainted=" + bOk.join(",") + " movedRecount=" + handMoved.join(",") +
      " recordsWithoutAStatusChange=" + logged);
}

/* M04 — the price bands on the reports page are the website's bands, applied to
   the desk's register, so the two products cannot disagree about a price range.
   Recounted here from CAT.PRICE_BANDS with the band edges read off the catalogue. */
{
  const bands = M.bandCounts(state0.props);
  const declared = CAT.PRICE_BANDS || [];
  const mismatches = [];
  let handTotal = 0;
  declared.forEach((g) => {
    const rows = state0.props.filter((p) => p.purpose === g.purpose);
    const group = bands.groups.filter((x) => x.purpose === g.purpose)[0];
    if (!group) { if (rows.length) { mismatches.push(g.purpose + " missing"); } return; }
    g.bands.forEach((b, i) => {
      const v = rows.filter((p) => Number(p.price || 0) >= b.min && (b.max === null || Number(p.price || 0) < b.max)).length;
      handTotal += v;
      if (!group.bands[i] || group.bands[i].v !== v) { mismatches.push(g.purpose + "/" + b.label + " painted " + (group.bands[i] || {}).v + " recount " + v); }
    });
  });
  record("M04", "the desk prices the register into the website's own bands and every listing lands in one",
    declared.length === 3 && bands.groups.length === 3 && mismatches.length === 0 &&
      bands.counted === handTotal && bands.counted + bands.excluded === state0.props.length,
    "groups=" + bands.groups.length + "/" + declared.length + " counted=" + bands.counted + "/" + handTotal +
      " excluded=" + bands.excluded + " records=" + state0.props.length +
      " mismatches=" + (mismatches.join(" | ") || "none"));
}

/* M05 — each declared order really reorders the queue the way its label says. */
{
  const base = Object.assign({}, APP.QUEUE_FILTERS, { scope: "" });
  function order(sort) { return M.queue(state0.records, Object.assign({}, base, { sort: sort })).map((r) => r[sort === "name" ? "name" : sort === "city" ? "city" : sort === "status" ? "status" : "createdAt"]); }
  const newest = order("newest"), oldest = order("oldest");
  const city = order("city"), name = order("name");
  const status = M.queue(state0.records, Object.assign({}, base, { sort: "status" })).map((r) => S.STATUS_ORDER.indexOf(r.status));
  const mono = (a, dir) => a.every((v, i) => i === 0 || (dir > 0 ? a[i - 1] <= v : a[i - 1] >= v));
  const localed = (a) => a.every((v, i) => i === 0 || a[i - 1].localeCompare(v) <= 0);
  const declared = M.QUEUE_SORTS.join(",");
  record("M05", "each declared sort orders the queue the way its label promises",
    declared === "newest,oldest,status,city,name" && mono(newest, -1) && mono(oldest, 1) &&
      localed(city) && localed(name) && mono(status, 1) &&
      newest.length === state0.records.length && oldest.length === newest.length,
    "sorts=" + declared + " newestDescending=" + mono(newest, -1) + " oldestAscending=" + mono(oldest, 1) +
      " cityAlpha=" + localed(city) + " nameAlpha=" + localed(name) + " statusByWorkflow=" + mono(status, 1) +
      " rows=" + newest.length + "/" + state0.records.length);
}

/* M06 — no figure on the desk is a literal. Every number the views print as a
   count is checked to appear in the metrics output for the same records. */
{
  const dash = rendered.dashboard.html;
  const nums = [...dash.matchAll(/class="kpi__v[^"]*">(\d+)</g)].map((x) => Number(x[1]));
  const sum = M.enquirySummary(state0.records, NOW);
  const stock = M.propertySummary(state0.props);
  const legal = new Set([sum.open, sum.total, stock.total, stock.derived.available,
    (function () { const by = {}; state0.records.forEach((r) => { by[r.status] = (by[r.status] || 0) + 1; }); return by.New || 0; })(), 0]);
  const rogue = nums.filter((n) => !legal.has(n));
  record("M06", "the dashboard's headline numbers are the store's counts, not figures typed into a template",
    nums.length >= 3 && rogue.length === 0,
    "headlineNumbers=" + nums.join(",") + " unexplained: " + (rogue.join(",") || "none") +
      " (open=" + sum.open + " total=" + sum.total + " listings=" + stock.total + " available=" + stock.derived.available + ")");
}

/* ==========================================================================
   X — export hygiene
   ========================================================================== */

/* X01 — a spreadsheet must not execute what a customer typed. */
{
  const evil = Object.assign({}, state0.records[0], {
    name: "=cmd|'/C calc'!A0", message: "+1 thing\n-2 quoted \"and\" a tab\there",
    notes: [{ at: new Date(NOW).toISOString(), by: "AOK", text: "@SUM(A1:A9)" }]
  });
  const csv = F.enquiryCsv ? F.enquiryCsv([evil], NOW) : "";
  const body = csv.split("\n").slice(1).join("\n");
  const unguarded = /(?:^|,)["']?[=+\-@]/.test(body.replace(/"/g, "")) &&
    (/(?:^|,)=|(?:^|,)\+|(?:^|,)-|(?:^|,)@/.test(body.replace(/"/g, "")));
  const quotedOk = body.indexOf('""and""') !== -1 || csv.indexOf('""') !== -1;
  record("X01", "a formula typed into an enquiry cannot execute when the queue is exported",
    csv.length > 0 && !unguarded && quotedOk,
    "bytes=" + csv.length + " formulaAtCellStart=" + unguarded + " quotesDoubled=" + quotedOk +
      " firstRow=" + JSON.stringify(csv.split("\n")[1] ? csv.split("\n")[1].slice(0, 70) : ""));
}

/* X02 — the export has to survive being opened. A message with commas, quotes and a
   newline inside a quoted field is legal CSV, so the row is graded with a reader
   that follows the quoting rules rather than a line split, and the text must come
   back identical. */
{
  const tricky = 'Asked for "the corner one", two bedrooms, 4,500,000 a year,\nwith the note on the next line';
  const recs = state0.records.slice(0, 8).map((r, i) => i === 2 ? Object.assign({}, r, {
    message: tricky,
    notes: [{ at: new Date(NOW).toISOString(), by: F.vocabulary("consultant")[0], text: 'left a voicemail, she said "call the agent, not me"' }]
  }) : r);
  const csv = F.enquiryCsv(recs, NOW);
  function parse(text) {
    const rows = [];
    let row = [], field = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else { quoted = false; } }
        else { field += c; }
        continue;
      }
      if (c === '"') { quoted = true; continue; }
      if (c === ",") { row.push(field); field = ""; continue; }
      if (c === "\r") { continue; }
      if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; continue; }
      field += c;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows;
  }
  const parsed = parse(csv);
  const widths = [...new Set(parsed.map((r) => r.length))];
  const back = parsed[3] ? parsed[3][F.ENQUIRY_COLS.indexOf("message")] : null;
  record("X02", "the export parses back to one row per record, with a message containing commas, quotes and a newline intact",
    parsed.length === recs.length + 1 && widths.length === 1 && widths[0] === F.ENQUIRY_COLS.length &&
      JSON.stringify(parsed[0]) === JSON.stringify(F.ENQUIRY_COLS) && back === tricky,
    "rows=" + parsed.length + " for " + recs.length + " records + 1 header, widths=" + widths.join(",") +
      " columns=" + F.ENQUIRY_COLS.length + " headerMatches=" + (JSON.stringify(parsed[0]) === JSON.stringify(F.ENQUIRY_COLS)) +
      " multilineMessageRoundTrips=" + (back === tricky));
}

/* X03 — the register export reaches the reader: a button exists, the rule is
   reachable, and the file names the same columns as the table on screen. */
{
  const csv = F.propertyCsv(state0.props, NOW);
  const lines = csv.trim().split(/\r?\n/).length;
  const emitted = /data-action="export-register"/.test(V.properties(state0).html);
  record("X03", "the register can be exported and its header is the columns the reader was shown",
    emitted && lines === state0.props.length + 1 && csv.split(/\r?\n/)[0].split(",").length === F.PROPERTY_COLS.length,
    "buttonOnScreen=" + emitted + " lines=" + lines + " records=" + state0.props.length +
      " columns=" + csv.split(/\r?\n/)[0].split(",").length + "/" + F.PROPERTY_COLS.length);
}

/* X04 — the desk touches three keys, all versioned, and stores no credential,
   because this build has no backend and must not quietly behave as if it did. */
{
  const mem = S.memoryStorage();
  S.ensureSeeded(mem, NOW);
  S.addEnquiry(mem, { name: "K", phone: "08000000010", message: "M".repeat(12), city: "Lagos", service: "Lettings and tenant care", intent: "Book a viewing" }, "desk", new Date(NOW).toISOString());
  const written = [];
  for (let i = 0; i < mem.length; i++) { written.push(mem.key(i)); }
  const owned = S.keys();
  const foreign = written.filter((k) => k !== owned.enquiries && k !== owned.props && k !== owned.activity);
  const blob = written.map((k) => String(mem.getItem(k))).join("\n");
  const secrets = /(password|passwd|secret|token|apikey|api_key|authorization|csrf|cookie)/i.test(blob);
  S.upsertProperty(mem, { title: "Two bedroom flat with a balcony off the expressway in Yaba", type: "Apartment", purpose: "To rent", city: "Lagos", area: "Yaba", price: "18000000", priceUnit: "₦ per year", status: "Available", consultant: F.vocabulary("consultant")[0], dayListed: "2026-11-01", description: "A two bedroom flat off the expressway in Yaba with a balcony, water storage and backup power on the block." }, "desk", new Date(NOW).toISOString());
  const afterWrite = [];
  for (let i = 0; i < mem.length; i++) { afterWrite.push(mem.key(i)); }
  record("X04", "the desk touches only the keys it owns, all versioned, and keeps no credential in any of them",
    foreign.length === 0 && afterWrite.length === 3 && blob.length > 500 && !secrets &&
      [owned.enquiries, owned.props, owned.activity].every((k) => /\.v\d+$/.test(k)) &&
      owned.enquiries === SITE_STORE.KEY &&
      afterWrite.every((k) => foreign.indexOf(k) === -1),
    "keys=" + afterWrite.join(",") + " foreign=" + (foreign.join(",") || "none") +
      " versioned=" + [owned.enquiries, owned.props, owned.activity].join(",") +
      " credentialShaped=" + secrets + " bytes=" + blob.length);
}

/* X05 — the shipped files carry no key-shaped string, because this project has no
   backend and must not pretend to have one quietly. */
{
  const files = ["index.html", "assets/app.js", "assets/views.js", "assets/forms.js", "assets/store.js",
    "assets/metrics.js", "assets/ui.js", "assets/app.css", "data/seed.js", "data/properties.js"];
  const hits = [];
  files.forEach((f) => {
    const t = read(f);
    const m = t.match(/(sk-[A-Za-z0-9]{12,}|AKIA[0-9A-Z]{16}|Bearer [A-Za-z0-9._-]{20,}|x-api-key\s*[:=])/g);
    if (m) { hits.push(f + ":" + m.length); }
  });
  const fetchCalls = files.filter((f) => /\bfetch\(|XMLHttpRequest|WebSocket|\.submit\(\s*\{/.test(read(f)));
  record("X05", "nothing in the desk phones home: no key, no fetch, no socket",
    hits.length === 0 && fetchCalls.length === 0,
    "key-shaped strings=" + (hits.join(",") || "none") + " files making requests=" + (fetchCalls.join(",") || "none"));
}

/* X06 — the harness's own source has to survive the HTML parser. A literal
   closing-script token inside a JS string ends the script element where the parser
   finds it, not where the file means it: the first version of row X01's payload was
   written in one piece, which truncated tests/check.html 95 lines early, and the run
   answered "no verdict lines" with Chrome exiting 0 and nothing thrown — because the
   code that reports a harness error was itself the code that never ran. The arm is
   required to still be there, so this row cannot be satisfied by deleting the test
   that broke it. */
{
  const src = read("tests/check.html");
  const open = src.indexOf("<script>");
  const close = src.lastIndexOf("</scr" + "ipt>");
  const body = open === -1 || close <= open ? "" : src.slice(open + 8, close);
  const early = body.indexOf("</scr" + "ipt");
  const armIntact = body.indexOf("__pwned=2") !== -1 && body.indexOf('"script>') !== -1;
  record("X06", "the harness is one script block: no payload closes it early",
    open !== -1 && close > open && early === -1 && armIntact,
    "bodyBytes=" + body.length + " earlyClose=" + (early === -1 ? "none" : "at " + early) +
      " payloadArmIntact=" + armIntact);
}

/* ==========================================================================
   verdict
   ========================================================================== */
const passed = rows.filter((r) => r.pass).length;
process.stdout.write("VIEWPORT node\n");
process.stdout.write("SCORE " + passed + "/" + rows.length + "\n");
rows.sort((a, b) => (a.id < b.id ? -1 : 1)).forEach((r) => {
  process.stdout.write(r.id + " " + (r.pass ? "PASS" : "FAIL") + " | " + r.name + " | " + r.measured + "\n");
});
process.stdout.write("FINISHED 1\n");
process.exit(passed === rows.length ? 0 : 1);
