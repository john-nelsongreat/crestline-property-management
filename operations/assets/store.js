/* ============================================================================
   Crestline Operations — desk persistence
   ----------------------------------------------------------------------------
   Three keys, one of which is not this application's:

     crestline.enquiries.v1   shared with the website (assets/store.js there).
                              The desk is a reader and an editor of records the
                              site created, so the envelope, the reference rule
                              and the failure vocabulary are the site's, stated
                              in docs/data-contract.md and graded from here
                              against the site's own module (tests/unit.js row
                              O08) rather than re-invented.
     crestline.props.v1       the desk's working copy of the register. It starts
                              as the authored catalogue and then belongs to the
                              desk: status changes, edits, additions, deletions.
     crestline.activity.v1    what happened, derived from records that exist.

   Every function takes the storage object. tests/unit.js passes a fake, the
   browser passes localStorage, and the desk can be run against a storage that
   refuses everything without a try/catch appearing in a view.

   Nothing here computes a figure for display. That is assets/metrics.js.
   ========================================================================== */

var CRESTLINE_OPS_STORE = (function () {
  "use strict";

  var KEY_ENQUIRIES = "crestline.enquiries.v1";
  var KEY_PROPS = "crestline.props.v1";
  var KEY_ACTIVITY = "crestline.activity.v1";
  var VERSION = 1;

  /* Same floor as the website's store.js: a reference is one above the highest
     number already stored, never the length of the list, because the desk
     deletes enquiries and a count-derived id would hand a deleted reference to
     a new record. */
  var ID_FLOOR = 1041;

  var STATUS_ORDER = ["New", "Contacted", "Viewing booked", "Resolved", "Withdrawn"];
  /* The queue a manager has to act on. "Withdrawn" is closed but not resolved,
     and counting it as pending would flatter the desk's own figures. */
  var OPEN = ["New", "Contacted", "Viewing booked"];

  var PROPERTY_STATUSES = ["Available", "Letted", "Reserved"];

  function resolve(explicit) {
    if (explicit) { return explicit; }
    try {
      if (typeof localStorage !== "undefined" && localStorage) {
        /* Probe the desk's own key family — writing a probe into the shared
           enquiries key would be a mutation of website data. */
        var probe = KEY_PROPS + ".probe";
        localStorage.setItem(probe, "1");
        localStorage.removeItem(probe);
        return localStorage;
      }
    } catch (e) { /* fall through */ }
    return null;
  }

  function memoryStorage() {
    var map = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
      setItem: function (k, v) { map[k] = String(v); },
      removeItem: function (k) { delete map[k]; },
      key: function (i) { return Object.keys(map)[i] === undefined ? null : Object.keys(map)[i]; },
      get length() { return Object.keys(map).length; }
    };
  }

  function envelope(records) {
    return { version: VERSION, savedAt: new Date().toISOString(), records: records };
  }

  /* One read path for all three keys, with the site's failure vocabulary
     preserved: unavailable, blocked, corrupt. A view that gets a bare []
     cannot tell "nothing yet" from "the file is unreadable", and those are
     different sentences on screen. A record without a string ref is dropped
     here, exactly as the website's load() drops it, so a hand-edited key
     cannot crash a table row. */
  function readKey(storage, key) {
    var out = { records: [], problem: null, stored: false };
    if (!storage) { out.problem = "unavailable"; return out; }
    var raw;
    try { raw = storage.getItem(key); } catch (e) { out.problem = "blocked"; return out; }
    if (raw === null || raw === "") { return out; }
    out.stored = true;
    var parsed;
    try { parsed = JSON.parse(raw); } catch (e) { out.problem = "corrupt"; return out; }
    if (!parsed || !Array.isArray(parsed.records)) { out.problem = "corrupt"; return out; }
    out.records = parsed.records.filter(function (r) { return r && typeof r.ref === "string"; });
    out.version = parsed.version;
    out.savedAt = parsed.savedAt;
    return out;
  }

  function writeKey(storage, key, records) {
    if (!storage) { return false; }
    try { storage.setItem(key, JSON.stringify(envelope(records))); return true; }
    catch (e) { return false; }
  }

  /* --- enquiries ---------------------------------------------------------- */

  function enquiries(storage) {
    return readKey(storage, KEY_ENQUIRIES);
  }

  function saveEnquiries(storage, records) {
    return writeKey(storage, KEY_ENQUIRIES, records);
  }

  /* One finder for both record kinds; a table row and a mutation both
     start by locating a reference. */
  function indexOfRef(records, ref) {
    for (var i = 0; i < records.length; i++) { if (records[i].ref === ref) { return i; } }
    return -1;
  }

  function nextEnquiryRef(records) {
    var max = ID_FLOOR;
    records.forEach(function (r) {
      var m = /^CRS-E-(\d+)$/.exec(r.ref || "");
      if (m && Number(m[1]) > max) { max = Number(m[1]); }
    });
    return "CRS-E-" + String(max + 1).padStart(4, "0");
  }

  /* A mutation returns the record it changed, or null when the reference is not
     in the store. Views must not guess whether a save worked; the desk shows a
     different sentence for "that enquiry is gone" than for "storage refused". */
  function setStatus(storage, ref, status, actor, at) {
    if (STATUS_ORDER.indexOf(status) === -1) {
      return { problem: "invalid-status", record: null };
    }
    var state = enquiries(storage);
    var i = indexOfRef(state.records, ref);
    if (i === -1) { return { problem: state.problem || "missing", record: null }; }
    var records = state.records.slice();
    var before = records[i].status;
    records[i] = Object.assign({}, records[i], {
      status: status, statusAt: at || new Date().toISOString()
    });
    if (!saveEnquiries(storage, records)) { return { problem: "write-failed", record: null }; }
    logActivity(storage, {
      at: at || new Date().toISOString(), kind: "status", ref: ref, actor: actor || "desk",
      detail: ref + " moved from " + before + " to " + status
    });
    return { problem: null, record: records[i], before: before };
  }

  function addNote(storage, ref, text, actor, at) {
    var state = enquiries(storage);
    var i = indexOfRef(state.records, ref);
    if (i === -1) { return { problem: state.problem || "missing", record: null }; }
    var records = state.records.slice();
    var notes = (records[i].notes || []).concat([{
      by: actor || "desk", at: at || new Date().toISOString(), text: String(text)
    }]);
    records[i] = Object.assign({}, records[i], { notes: notes });
    if (!saveEnquiries(storage, records)) { return { problem: "write-failed", record: null }; }
    logActivity(storage, {
      at: at || new Date().toISOString(), kind: "note", ref: ref, actor: actor || "desk",
      detail: "Internal note added on " + ref
    });
    return { problem: null, record: records[i] };
  }

  /* A telephone call that never reached the website form still has to be in the
     queue, so the desk can raise a record too. It is written with the same field
     names the public site writes — the two products share one key, and the site's
     own reader has to accept what the desk saved (tests/unit.js row O08). Fields
     the desk does not collect are null rather than invented, and `source` says
     desk so the queue can still tell the two origins apart. Validation is the
     caller's job (assets/forms.js); this only refuses a record too incomplete to
     show anybody. */
  function addEnquiry(storage, draft, actor, at) {
    var when = at || new Date().toISOString();
    var name = String(draft.name || "").trim();
    var phone = String(draft.phone || "").trim();
    var message = String(draft.message || "").trim();
    if (!name || !phone || !message) { return { problem: "incomplete", record: null }; }
    var state = enquiries(storage);
    var ref = nextEnquiryRef(state.records);
    var record = {
      ref: ref,
      propertyRef: draft.propertyRef ? String(draft.propertyRef).trim().toUpperCase() : null,
      name: name,
      email: draft.email ? String(draft.email).trim() : null,
      phone: phone,
      city: draft.city,
      service: draft.service,
      intent: draft.intent,
      budget: draft.budget === "" || draft.budget === undefined || draft.budget === null ? null : Number(draft.budget),
      message: message,
      viewingSlot: draft.viewingSlot ? String(draft.viewingSlot).trim() : null,
      source: "desk",
      demo: false,
      page: null,
      status: "New",
      createdAt: when,
      statusAt: null,
      notes: []
    };
    if (!saveEnquiries(storage, state.records.concat([record]))) {
      return { problem: "write-failed", record: null };
    }
    logActivity(storage, {
      at: when, kind: "logged", ref: ref, actor: actor || "desk",
      detail: describe(record) + " — logged at the desk"
    });
    return { problem: null, record: record };
  }

  function removeEnquiry(storage, ref) {
    var state = enquiries(storage);
    if (indexOfRef(state.records, ref) === -1) {
      return { problem: state.problem || "missing" };
    }
    var records = state.records.filter(function (r) { return r.ref !== ref; });
    if (!saveEnquiries(storage, records)) { return { problem: "write-failed" }; }
    /* The queue is what the feed is read back out of, so a removed record's own
       events leave with it. Left behind, they would surface again under whatever
       enquiry is later given the same reference, because the allocator counts from
       the records that exist rather than from one that never goes backwards. */
    writeKey(storage, KEY_ACTIVITY, activity(storage).records.filter(function (a) { return a.ref !== ref; }));
    logActivity(storage, {
      at: new Date().toISOString(), kind: "deleted", ref: ref, actor: "desk",
      detail: ref + " removed from the queue"
    });
    return { problem: null, remaining: records.length };
  }

  /* --- activity ----------------------------------------------------------- */

  function sortActivity(list) {
    list.sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
    return list;
  }

  function describe(e) {
    if (e.propertyRef) { return e.name + " asked about " + e.propertyRef; }
    if (e.service) { return e.name + " enquired about " + e.service.toLowerCase(); }
    return e.name + " sent an enquiry";
  }

  /* Everything the activity panel says about an enquiry is read out of that
     enquiry: it arrived (createdAt), it moved (statusAt, only when it is not
     still New), somebody wrote a note (notes[].at). Deriving it here rather than
     storing a parallel history is what stops the panel naming something the
     queue does not have — and it means a reset rebuilds the log instead of
     replaying a remembered one. The one event a record cannot carry is its own
     deletion, which is why the log is stored at all. */
  function historyOf(e) {
    var out = [{
      at: e.createdAt, kind: "logged", ref: e.ref, actor: e.source || "website",
      detail: describe(e) + (e.intent ? " (" + e.intent.toLowerCase() + ")" : "")
    }];
    if (e.status !== "New" && e.statusAt) {
      out.push({
        at: e.statusAt, kind: "status", ref: e.ref, actor: "desk",
        detail: e.ref + " moved to " + e.status
      });
    }
    (e.notes || []).forEach(function (n) {
      out.push({
        at: n.at, kind: "note", ref: e.ref, actor: n.by || "desk",
        detail: "Internal note added on " + e.ref
      });
    });
    return out;
  }

  function activityFromQueue(records) {
    var out = [];
    records.forEach(function (e) { out = out.concat(historyOf(e)); });
    return sortActivity(out);
  }

  function sameEvent(a, b) {
    return a.kind === b.kind && a.ref === b.ref && a.at === b.at;
  }

  function activity(storage) {
    var out = readKey(storage, KEY_ACTIVITY);
    sortActivity(out.records);
    return out;
  }

  function logActivity(storage, entry) {
    var current = activity(storage).records.slice();
    current.push(entry);
    sortActivity(current);
    return writeKey(storage, KEY_ACTIVITY, current);
  }

  /* The website writes a record and cannot write activity. On the desk's next
     read, any event in that record's history that is not already in the log is
     added — so an enquiry raised on the site appears in the panel with the
     timestamp the site gave it, and a note the desk wrote before the record
     ever reached the log is not duplicated. */
  function syncActivity(storage) {
    var state = enquiries(storage);
    if (state.problem) { return { problem: state.problem, added: 0 }; }
    var log = activity(storage).records;
    var missing = [];
    state.records.forEach(function (e) {
      historyOf(e).forEach(function (ev) {
        if (!log.some(function (a) { return sameEvent(a, ev); })) { missing.push(ev); }
      });
    });
    if (missing.length) {
      writeKey(storage, KEY_ACTIVITY, sortActivity(log.concat(missing)));
    }
    return { problem: null, added: missing.length };
  }

  /* --- properties --------------------------------------------------------- */

  /* The desk's copy is seeded from the register the website publishes, so the
     two products cannot show different figures for the same listing while the
     desk has not touched anything. `source` records which side a row came from
     and is what reset uses: a desk-created listing is removed by a reset, a
     register listing is restored from the catalogue rather than deleted. */
  function fromRegister(prop) {
    var copy = Object.assign({}, prop);
    copy.source = "register";
    if (copy.features) { copy.features = copy.features.slice(); }
    return copy;
  }

  function seedProperties() {
    var REC = (typeof CRESTLINE !== "undefined") ? CRESTLINE : null;
    if (!REC || !REC.properties) { return []; }
    return REC.properties.map(fromRegister);
  }

  /* With no desk key yet, the working copy is the register itself and nothing
     is written — reading the desk must not be a mutation. The first edit, or an
     explicit reset, is what materialises the copy. */
  function properties(storage) {
    var out = readKey(storage, KEY_PROPS);
    if (out.problem) { return out; }
    if (!out.stored) {
      out.records = seedProperties();
      out.seeded = true;
    }
    return out;
  }

  function saveProperties(storage, records) {
    return writeKey(storage, KEY_PROPS, records);
  }

  /* Prefix by office, floor by the authored register so a deleted reference is
     never handed out twice — the same rule the enquiry queue follows. */
  var CITY_PREFIX = { Lagos: "CRS-L", Abuja: "CRS-A", "Port Harcourt": "CRS-P" };

  function nextPropertyRef(records, city) {
    var prefix = CITY_PREFIX[city] || "CRS-L";
    var max = 0;
    var REC = (typeof CRESTLINE !== "undefined") ? CRESTLINE : null;
    (REC ? REC.properties : []).concat(records).forEach(function (p) {
      var m = new RegExp("^" + prefix + "-(\\d+)$").exec(p.ref || "");
      if (m && Number(m[1]) > max) { max = Number(m[1]); }
    });
    return prefix + "-" + String(max + 1).padStart(3, "0");
  }

  function upsertProperty(storage, draft, actor, at) {
    var state = properties(storage);
    if (state.problem) { return { problem: state.problem, record: null }; }
    var records = state.records.slice();
    var i = indexOfRef(records, draft.ref);
    var record;
    if (i === -1) {
      record = Object.assign({}, draft, {
        ref: draft.ref || nextPropertyRef(records, draft.city),
        source: "desk",
        elevation: draft.elevation || null,
        status: PROPERTY_STATUSES.indexOf(draft.status) === -1 ? "Available" : draft.status
      });
      records.push(record);
    } else {
      record = Object.assign({}, records[i], draft, { editedAt: at || new Date().toISOString() });
      records[i] = record;
    }
    if (!saveProperties(storage, records)) { return { problem: "write-failed", record: null }; }
    logActivity(storage, {
      at: at || new Date().toISOString(), kind: "property", ref: record.ref,
      actor: actor || "desk",
      detail: "Listing " + record.ref + (i === -1 ? " added by the desk" : " updated")
    });
    return { problem: null, record: record, created: i === -1 };
  }

  function removeProperty(storage, ref, actor) {
    var state = properties(storage);
    if (indexOfRef(state.records, ref) === -1) { return { problem: state.problem || "missing" }; }
    var records = state.records.filter(function (p) { return p.ref !== ref; });
    if (!saveProperties(storage, records)) { return { problem: "write-failed" }; }
    logActivity(storage, {
      at: new Date().toISOString(), kind: "property", ref: ref, actor: actor || "desk",
      detail: "Listing " + ref + " withdrawn from the register"
    });
    return { problem: null, remaining: records.length };
  }

  function setPropertyStatus(storage, ref, status, actor, at) {
    if (PROPERTY_STATUSES.indexOf(status) === -1) { return { problem: "invalid-status" }; }
    return upsertProperty(storage, { ref: ref, status: status }, actor, at);
  }

  /* --- the demo queue ----------------------------------------------------- */

  function seedModule() {
    return (typeof CRESTLINE_OPS_SEED !== "undefined") ? CRESTLINE_OPS_SEED : null;
  }

  /* The demo records live in the same key as enquiries the website really
     received, and one reference identifies one enquiry — so a demo record may
     not take a reference that is already occupied. Where one is, that record is
     re-issued above the highest number in the store, which is the allocation
     rule the website itself follows, and the queue still arrives complete.
     Overwriting an occupied reference would put two different enquiries under
     one answer, and that is the failure docs/data-contract.md exists to
     prevent. */
  function withDemoQueue(existing, now) {
    var demo = seedModule().enquiries(now);
    var records = existing.slice();
    var taken = {};
    records.forEach(function (r) { taken[r.ref] = true; });
    var reissued = 0;
    demo.forEach(function (d) {
      var record = d;
      if (taken[d.ref]) {
        record = Object.assign({}, d, { ref: nextEnquiryRef(records) });
        reissued++;
      }
      taken[record.ref] = true;
      records.push(record);
    });
    return { records: records, added: demo.length, reissued: reissued };
  }

  /* An empty shared key is the only moment the demo queue is written unprompted.
     A browser that already holds enquiries raised on the website is shown
     those, and the desk offers the demo queue as a control rather than
     assuming it. */
  function ensureSeeded(storage, now) {
    if (!seedModule()) { return { problem: "no-seed" }; }
    var state = enquiries(storage);
    if (state.problem) { return { problem: state.problem }; }
    if (state.stored) {
      return { problem: null, seeded: false, records: state.records.length };
    }
    var out = withDemoQueue([], typeof now === "number" ? now : Date.now());
    if (!saveEnquiries(storage, out.records)) { return { problem: "write-failed" }; }
    writeKey(storage, KEY_ACTIVITY, activityFromQueue(out.records));
    return { problem: null, seeded: true, records: out.records.length, reissued: out.reissued };
  }

  /* --- reset -------------------------------------------------------------- */

  /* "Reset to demo data" means the state this build ships with, and it is the
     only destructive thing the desk does, so it is stated exactly: the register
     copy is rebuilt from the catalogue, the demo enquiries are restored to their
     authored form, every enquiry not marked demo is kept (whether the website
     raised it or somebody typed it at the desk), and the activity log is rebuilt
     from the records that now exist. A demo record whose reference is already
     taken by a kept one is re-issued rather than written over. A reset that
     quietly deleted a user's own submitted enquiry would be a data-loss bug
     wearing a convenience label — and a reset that overwrote a queue it could
     not read would be worse, so an unreadable shared key refuses the reset
     instead. */
  function reset(storage, now) {
    if (!storage) { return { problem: "unavailable" }; }
    if (!seedModule()) { return { problem: "no-seed" }; }
    var base = typeof now === "number" ? now : Date.now();
    var live = enquiries(storage);
    if (live.problem) { return { problem: live.problem }; }

    var props = seedProperties();
    if (!saveProperties(storage, props)) { return { problem: "write-failed" }; }

    var kept = live.records.filter(function (r) { return !r.demo; });
    var out = withDemoQueue(kept, base);
    if (!saveEnquiries(storage, out.records)) { return { problem: "write-failed" }; }
    var log = activityFromQueue(out.records);
    if (!writeKey(storage, KEY_ACTIVITY, log)) { return { problem: "write-failed" }; }
    return {
      problem: null, properties: props.length, demo: out.added, kept: kept.length,
      reissued: out.reissued, records: out.records.length, activity: log.length
    };
  }

  /* Which keys this application owns, and which one it only shares. tools and
     tests use this instead of re-typing the strings. */
  function keys() {
    return { enquiries: KEY_ENQUIRIES, props: KEY_PROPS, activity: KEY_ACTIVITY };
  }

  return {
    KEY_ENQUIRIES: KEY_ENQUIRIES,
    KEY_PROPS: KEY_PROPS,
    KEY_ACTIVITY: KEY_ACTIVITY,
    VERSION: VERSION,
    ID_FLOOR: ID_FLOOR,
    STATUS_ORDER: STATUS_ORDER,
    OPEN: OPEN,
    PROPERTY_STATUSES: PROPERTY_STATUSES,
    CITY_PREFIX: CITY_PREFIX,
    resolve: resolve,
    memoryStorage: memoryStorage,
    envelope: envelope,
    enquiries: enquiries,
    saveEnquiries: saveEnquiries,
    nextEnquiryRef: nextEnquiryRef,
    addEnquiry: addEnquiry,
    ensureSeeded: ensureSeeded,
    setStatus: setStatus,
    addNote: addNote,
    removeEnquiry: removeEnquiry,
    syncActivity: syncActivity,
    activity: activity,
    activityFromQueue: activityFromQueue,
    historyOf: historyOf,
    logActivity: logActivity,
    properties: properties,
    saveProperties: saveProperties,
    seedProperties: seedProperties,
    nextPropertyRef: nextPropertyRef,
    upsertProperty: upsertProperty,
    removeProperty: removeProperty,
    setPropertyStatus: setPropertyStatus,
    reset: reset,
    keys: keys,
    isOpen: function (status) { return OPEN.indexOf(status) !== -1; }
  };
})();

if (typeof window !== "undefined") { window.CRESTLINE_OPS_STORE = CRESTLINE_OPS_STORE; }
if (typeof module !== "undefined" && module.exports) { module.exports = CRESTLINE_OPS_STORE; }
