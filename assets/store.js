/* ============================================================================
   Crestline Properties — enquiry persistence
   ----------------------------------------------------------------------------
   There is no server in this build and it does not pretend there is one. An
   enquiry is written to localStorage under one versioned key, and the
   operations application (../crestline-operations) reads that same key and
   folds new records into its own store, so an enquiry raised on the website
   really does arrive in the desk it was addressed to. That is the whole
   integration; docs/data-contract.md states it in full.

   Every function takes the storage object as an argument. tests/unit.js
   passes a fake, the browser passes localStorage, and neither has to stub
   anything about the other.
   ========================================================================== */

var CRESTLINE_STORE = (function () {
  "use strict";

  var KEY = "crestline.enquiries.v1";
  var VERSION = 1;
  var ID_FLOOR = 1041;

  /* A storage that throws is a real browser condition — private mode in Safari
     and a blocked file:// origin in some Chrome policies both do it — so the
     envelope carries the reason instead of swallowing it. */
  function resolve(explicit) {
    if (explicit) { return explicit; }
    try {
      if (typeof localStorage !== "undefined" && localStorage) {
        var probe = KEY + ".probe";
        localStorage.setItem(probe, "1");
        localStorage.removeItem(probe);
        return localStorage;
      }
    } catch (e) { /* fall through to null */ }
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

  /* load() never throws and never returns a bare array, because a caller that
     gets a list cannot tell "no enquiries yet" apart from "the saved file is
     not readable". The site shows different sentences for those two states. */
  function load(storage) {
    var out = { records: [], problem: null, stored: false };
    if (!storage) {
      out.problem = "unavailable";
      return out;
    }
    var raw;
    try { raw = storage.getItem(KEY); } catch (e) {
      out.problem = "blocked";
      return out;
    }
    if (raw === null || raw === "") { return out; }
    out.stored = true;
    var parsed;
    try { parsed = JSON.parse(raw); } catch (e) {
      out.problem = "corrupt";
      return out;
    }
    if (!parsed || !Array.isArray(parsed.records)) {
      out.problem = "corrupt";
      return out;
    }
    out.records = parsed.records.filter(function (r) { return r && typeof r.ref === "string"; });
    out.version = parsed.version;
    out.savedAt = parsed.savedAt;
    return out;
  }

  function save(storage, records) {
    if (!storage) { return false; }
    try {
      storage.setItem(KEY, JSON.stringify(envelope(records)));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* The reference is derived from the highest number already in the list, not
     from the count, because the operations application can delete an enquiry:
     a count-based id would hand the same reference to two different records. */
  function nextRef(records) {
    var max = ID_FLOOR;
    records.forEach(function (r) {
      var m = /^CRS-E-(\d+)$/.exec(r.ref || "");
      if (m && Number(m[1]) > max) { max = Number(m[1]); }
    });
    return "CRS-E-" + String(max + 1).padStart(4, "0");
  }

  function pad4(n) { return String(n).padStart(4, "0"); }

  function stamp(now) {
    var d = now ? new Date(now) : new Date();
    return d.toISOString();
  }

  /* The draft is what the form collected; the record is what the desk sees.
     Source and channel are recorded because a letting manager answering a
     phone enquiry and a website enquiry need different context, and because
     it is the only proof the site has of where a record came from. */
  function build(draft, records, now) {
    var ref = nextRef(records);
    return {
      ref: ref,
      propertyRef: draft.propertyRef || null,
      name: draft.name,
      email: draft.email || null,
      phone: draft.phone,
      city: draft.city || null,
      service: draft.service || null,
      intent: draft.intent || null,
      budget: draft.budget === undefined || draft.budget === null || draft.budget === "" ? null : Number(draft.budget),
      message: draft.message || "",
      viewingSlot: draft.viewingSlot || null,
      source: draft.source || "website",
      page: draft.page || null,
      status: "New",
      createdAt: stamp(now),
      notes: []
    };
  }

  function append(storage, draft, now) {
    var state = load(storage);
    var records = state.records.slice();
    var record = build(draft, records, now);
    records.push(record);
    var ok = save(storage, records);
    return {
      record: record,
      records: records,
      persisted: ok,
      problem: ok ? null : (state.problem || "write-failed")
    };
  }

  /* Only used by the receipt panel, so a reader can put the enquiry into an
     email client or a note without re-typing it. */
  function asText(r) {
    var lines = [
      "Crestline Properties — enquiry " + r.ref,
      "Logged: " + r.createdAt,
      "From: " + r.name + " / " + r.phone + (r.email ? " / " + r.email : ""),
      r.propertyRef ? "Property: " + r.propertyRef : null,
      r.city ? "Office: " + r.city : null,
      r.service ? "Service: " + r.service : null,
      r.intent ? "Reason: " + r.intent : null,
      r.budget ? "Budget: ₦" + String(r.budget).replace(/\B(?=(\d{3})+(?!\d))/g, ",") : null,
      r.viewingSlot ? "Preferred slot: " + r.viewingSlot : null,
      "",
      r.message
    ].filter(function (l) { return l !== null; });
    return lines.join("\n");
  }

  function clear(storage) {
    if (!storage) { return false; }
    try { storage.removeItem(KEY); return true; } catch (e) { return false; }
  }

  return {
    KEY: KEY,
    VERSION: VERSION,
    ID_FLOOR: ID_FLOOR,
    resolve: resolve,
    memoryStorage: memoryStorage,
    load: load,
    save: save,
    build: build,
    append: append,
    nextRef: nextRef,
    pad4: pad4,
    asText: asText,
    clear: clear
  };
})();

if (typeof window !== "undefined") { window.CRESTLINE_STORE = CRESTLINE_STORE; }
if (typeof module !== "undefined" && module.exports) { module.exports = CRESTLINE_STORE; }
