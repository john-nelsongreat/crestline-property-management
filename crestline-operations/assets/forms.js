/* ============================================================================
   Crestline Operations — form reading, validation and export
   ----------------------------------------------------------------------------
   The desk's own rules, in one place, so a record cannot reach the store that the
   public website would refuse to render. They are not copied from the website's
   validator (that file is not in the shared brand layer, and the two forms ask
   for different things — the desk records a call somebody made, the website
   collects one somebody is making); what is shared is the vocabulary, which is
   read out of the register rather than written out again here.

   Three kinds of rule, and each is stated in the message:
   * presence and length (a name, a telephone, a message nobody has to guess at)
   * vocabulary (office, service, reason, availability, pricing basis) — checked
     against data/properties.js, so a value the site has never offered is refused
     instead of silently becoming a new filter option nobody can clear
   * arithmetic (price, budget, floor area, year built, listing date) — a figure
     has to be a figure, and a listing cannot have been published tomorrow

   Every function here is pure: it takes an object and returns { ok, errors,
   values }, so tests/unit.js can drive the whole file without a browser.
   ========================================================================== */

var CRESTLINE_OPS_FORMS = (function () {
  "use strict";

  var MAX = {
    name: 80, phone: 24, email: 120, message: 600, viewingSlot: 60,
    title: 120, description: 1200, area: 60, titleDoc: 200, feature: 40
  };

  /* The pricing basis a purpose is quoted on, read off the shipped register
     instead of being typed in again: whichever unit the listings of that purpose
     actually use. A desk form that let a rental be entered as a bare ₦ would put
     two bases in one column, which is the mistake the shared catalogue exists to
     prevent. */
  function unitFor(purpose) {
    var REC = (typeof CRESTLINE !== "undefined") ? CRESTLINE : null;
    var counts = {};
    (REC ? REC.properties : []).forEach(function (p) {
      if (p.purpose === purpose && p.priceUnit) { counts[p.priceUnit] = (counts[p.priceUnit] || 0) + 1; }
    });
    var best = null, bestN = 0;
    Object.keys(counts).forEach(function (u) { if (counts[u] > bestN) { best = u; bestN = counts[u]; } });
    return best;
  }

  /* The newest year the register can be built in, taken from the register: the
     most recent build already listed, plus five years of room for an off-plan
     development. Derived rather than hard-coded so the ceiling moves with the
     data, and so it does not need a clock — the shape of this file is that the
     same record validates the same way whenever it is checked. */
  function yearCeiling() {
    var REC = (typeof CRESTLINE !== "undefined") ? CRESTLINE : null;
    var max = (REC ? REC.properties : []).reduce(function (m, p) {
      var y = Number(p.yearBuilt || 0);
      return y > m ? y : m;
    }, 0);
    return max ? max + 5 : 2030;
  }

  function vocabulary(field) {
    var REC = (typeof CRESTLINE !== "undefined") ? CRESTLINE : null;
    if (!REC) { return []; }
    if (field === "city") { return REC.offices.map(function (o) { return o.city; }); }
    if (field === "service") { return REC.services.map(function (s) { return s.title; }); }
    if (field === "type") {
      return Object.keys(REC.properties.reduce(function (m, p) { m[p.type] = 1; return m; }, {}));
    }
    if (field === "purpose") {
      return Object.keys(REC.properties.reduce(function (m, p) { m[p.purpose] = 1; return m; }, {}));
    }
    if (field === "consultant") { return REC.consultants.map(function (c) { return c.code; }); }
    return [];
  }

  /* Two vocabularies belong to the enquiry form rather than to the stock: a
     caller who cannot say which service they need, and the reason they rang. The
     public website's contact form offers exactly these, and because both products
     write one store the desk has to accept what the website can produce — so the
     lists live here once, and views.js renders its selects from them. */
  var SERVICE_EXTRA = ["Not sure yet"];

  var INTENTS = ["Book a viewing", "Ask about the price", "Ask about title and documents",
    "Ask about the service charge", "Something else"];

  function serviceChoices() { return vocabulary("service").concat(SERVICE_EXTRA); }

  function intentChoices() { return INTENTS.slice(); }

  /* --- value coercion ---------------------------------------------------- */

  function text(v) { return String(v === null || v === undefined ? "" : v).trim(); }

  function naira(v) {
    var raw = text(v).replace(/[₦\s,]/g, "");
    if (!raw) { return null; }
    if (!/^\d+(\.\d+)?$/.test(raw)) { return NaN; }
    return Number(raw);
  }

  function whole(v) {
    var raw = text(v);
    if (!raw) { return null; }
    if (!/^\d+$/.test(raw)) { return NaN; }
    return Number(raw);
  }

  /* A Nigerian number, however the caller typed it: national form, +234 form,
     with or without separators. Digits are counted rather than pattern-matched
     against one layout, because a desk transcribes what a caller said. */
  function phoneOk(v) {
    var digits = text(v).replace(/[^\d+]/g, "");
    if (/^\+?234\d{9,10}$/.test(digits)) { return true; }
    if (/^0[789]\d{9}$/.test(digits)) { return true; }
    return false;
  }

  function emailOk(v) { return /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(v); }

  var DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

  /* A calendar date, not just a shape: the pattern would otherwise let 2026-02-30
     through, and the day does not exist in any month. The comparison is done by
     reading the parsed parts back, which is what turns an overflow like
     "30 February" into 2 March and therefore into a mismatch.

     The future bound carries one day of slack on purpose: the desk stores a plain
     date with no zone, while `now` is a UTC instant, and a listing published this
     afternoon in Lagos is already dated a day ahead of a UTC clock that has not
     rolled over yet. Without the slack the form would refuse today's own date. */
  function dayOk(v, now) {
    var m = DATE.exec(v);
    if (!m) { return false; }
    var month = Number(m[2]), day = Number(m[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) { return false; }
    var d = new Date(v + "T00:00:00.000Z");
    if (isNaN(d.getTime())) { return false; }
    if (d.getUTCMonth() + 1 !== month || d.getUTCDate() !== day) { return false; }
    if (!now) { return true; }
    return d.getTime() <= now + 86400000;
  }

  /* --- shared field checks ----------------------------------------------- */

  function need(errors, key, label) {
    errors[key] = label + " is needed before this can be saved.";
  }

  function too(errors, key, label, max) {
    errors[key] = label + " is over " + max + " characters. Shorten it rather than letting it break the layout it appears in.";
  }

  function badVocab(errors, key, label, list) {
    errors[key] = label + " has to be one this register already uses: " + list.join(", ") + ".";
  }

  /* --- 1. an enquiry logged at the desk ---------------------------------- */

  function validateEnquiry(values, state) {
    var errors = {};
    var out = {};

    var name = text(values.name);
    if (!name) { need(errors, "name", "A name"); }
    else if (name.length > MAX.name) { too(errors, "name", "The name", MAX.name); }
    out.name = name;

    var phone = text(values.phone);
    if (!phone) { need(errors, "phone", "A telephone number"); }
    else if (!phoneOk(phone)) {
      errors.phone = "That does not read as a Nigerian number. Use 0803 400 2190 or +234 803 400 2190.";
    } else if (phone.length > MAX.phone) { too(errors, "phone", "The telephone number", MAX.phone); }
    out.phone = phone;

    var email = text(values.email);
    if (email && !emailOk(email)) { errors.email = "That address is missing an @ or a domain. Leave it blank if the caller only gave a number."; }
    if (email.length > MAX.email) { too(errors, "email", "The email address", MAX.email); }
    out.email = email;

    var message = text(values.message);
    if (!message) { need(errors, "message", "The message"); }
    else if (message.length < 10) {
      errors.message = "Write what they actually asked for. Ten characters is not enough for a colleague to pick this up.";
    } else if (message.length > MAX.message) { too(errors, "message", "The message", MAX.message); }
    out.message = message;

    var cities = vocabulary("city");
    var city = text(values.city);
    if (!city) { need(errors, "city", "An office"); }
    else if (cities.length && cities.indexOf(city) === -1) { badVocab(errors, "city", "The office", cities); }
    out.city = city;

    var services = serviceChoices();
    var service = text(values.service);
    if (!service) { need(errors, "service", "A service"); }
    else if (services.length && services.indexOf(service) === -1) { badVocab(errors, "service", "The service", services); }
    out.service = service;

    var intents = intentChoices();
    var intent = text(values.intent);
    if (!intent) { need(errors, "intent", "A reason"); }
    else if (intents.indexOf(intent) === -1) { badVocab(errors, "intent", "The reason", intents); }
    out.intent = intent;

    var slot = text(values.viewingSlot);
    if (slot.length > MAX.viewingSlot) { too(errors, "viewingSlot", "The preferred time", MAX.viewingSlot); }
    out.viewingSlot = slot;

    var budget = naira(values.budget);
    if (values.budget && text(values.budget) && isNaN(budget)) {
      errors.budget = "A budget has to be a figure in Naira, like 4500000. Words and other currencies belong in the message.";
      budget = null;
    } else if (budget !== null && (budget < 0 || budget > 5000000000)) {
      errors.budget = "That budget is outside the range this business works in. Leave it blank rather than guessing.";
      budget = null;
    }
    out.budget = budget;

    var ref = text(values.propertyRef).toUpperCase();
    if (ref) {
      if (!/^CRS-[LAP]-\d{3}$/.test(ref)) {
        errors.propertyRef = "A listing reference looks like CRS-L-101. Leave it blank if the enquiry is not about a specific listing.";
      } else {
        var held = (state && state.props ? state.props : []).filter(function (p) { return p.ref === ref; }).length > 0;
        if (!held) { errors.propertyRef = ref + " is not on this desk's register, so there is nothing to link it to."; }
      }
    }
    out.propertyRef = ref || null;

    return { ok: !Object.keys(errors).length, errors: errors, values: out };
  }

  /* --- 2. an internal note ----------------------------------------------- */

  /* The note is the only field in this build that is written and never shown to a
     customer, so the rule is about the colleague reading it next week rather than
     about length for its own sake. */
  function validateNote(values) {
    var errors = {};
    var out = {};
    var text_ = text(values.text);
    if (!text_) { need(errors, "text", "A note"); }
    else if (text_.length < 4) {
      errors.text = "Add something a colleague can act on — “ok” is not a record of a call.";
    } else if (text_.length > MAX.message) { too(errors, "text", "The note", MAX.message); }
    out.text = text_;

    var by = text(values.by);
    var codes = vocabulary("consultant");
    if (!by) { need(errors, "by", "A writer"); }
    else if (codes.length && codes.indexOf(by) === -1) { badVocab(errors, "by", "The writer", codes); }
    out.by = by;
    return { ok: !Object.keys(errors).length, errors: errors, values: out };
  }

  /* --- 3. a listing added or amended at the desk ------------------------- */

  function validateProperty(values, state) {
    var errors = {};
    var out = {};
    var S = (typeof CRESTLINE_OPS_STORE !== "undefined") ? CRESTLINE_OPS_STORE : null;
    /* A caller without a clock gets the shape rules only. Falling back to
       Date.now() would make the same record validate one way today and another
       way next month, which is a test that cannot be reproduced. */
    var now = state && state.now ? state.now : 0;

    var title = text(values.title);
    if (!title) { need(errors, "title", "A title"); }
    else if (title.length < 12) {
      errors.title = "A title a reader can act on needs the bedrooms, the type and the area — “Nice flat” is not a listing.";
    } else if (title.length > MAX.title) { too(errors, "title", "The title", MAX.title); }
    out.title = title;

    var purpose = text(values.purpose);
    var purposes = vocabulary("purpose");
    if (!purpose) { need(errors, "purpose", "A purpose"); }
    else if (purposes.length && purposes.indexOf(purpose) === -1) { badVocab(errors, "purpose", "The purpose", purposes); }
    out.purpose = purpose;

    var type = text(values.type);
    var types = vocabulary("type");
    if (!type) { need(errors, "type", "A property type"); }
    else if (types.length && types.indexOf(type) === -1) { badVocab(errors, "type", "The type", types); }
    out.type = type;

    var city = text(values.city);
    var cities = vocabulary("city");
    if (!city) { need(errors, "city", "An office"); }
    else if (cities.length && cities.indexOf(city) === -1) { badVocab(errors, "city", "The office", cities); }
    out.city = city;

    var area = text(values.area);
    if (!area) { need(errors, "area", "An area"); }
    else if (area.length > MAX.area) { too(errors, "area", "The area", MAX.area); }
    out.area = area;

    var price = naira(values.price);
    if (values.price === undefined || text(values.price) === "") {
      need(errors, "price", "A price");
      price = null;
    } else if (isNaN(price)) {
      errors.price = "A price has to be a figure in Naira, like 4500000 or 385,000,000.";
      price = null;
    } else if (price <= 0) {
      errors.price = "A price above zero, or the listing should not be published.";
      price = null;
    } else if (price > 50000000000) {
      errors.price = "That is above any figure this business has listed. Check the number of zeros.";
      price = null;
    }
    out.price = price;

    var unit = text(values.priceUnit);
    var expected = unitFor(purpose);
    if (!unit) { need(errors, "priceUnit", "A pricing basis"); }
    else if (expected && unit !== expected) {
      errors.priceUnit = "A listing " + purpose.toLowerCase() + " is quoted " + expected + " on this register. " +
        "Mixing two bases in one column is how a rent gets read as a sale price.";
    }
    out.priceUnit = unit;

    var desc = text(values.description);
    if (!desc) { need(errors, "description", "A description"); }
    else if (desc.length < 60) {
      errors.description = "The website prints this text unchanged, so it needs to say what the place is and how it is held — not one sentence.";
    } else if (desc.length > MAX.description) { too(errors, "description", "The description", MAX.description); }
    out.description = desc;

    var status = text(values.status);
    var statuses = S ? S.PROPERTY_STATUSES : [];
    if (!status) { need(errors, "status", "An availability status"); }
    else if (statuses.length && statuses.indexOf(status) === -1) { badVocab(errors, "status", "The availability", statuses); }
    out.status = status;

    var dayListed = text(values.dayListed);
    if (!dayListed) { need(errors, "dayListed", "A listing date"); }
    else if (!dayOk(dayListed, now)) {
      errors.dayListed = "Use YYYY-MM-DD, and a date that has already happened. A future listing date would make the age on the reports page negative.";
    }
    out.dayListed = dayListed;

    var numbers = [
      ["beds", "Bedrooms", 0, 30], ["baths", "Bathrooms", 0, 30],
      ["sqm", "Floor area", 0, 20000], ["serviceCharge", "Service charge", 0, 500000000],
      ["yearBuilt", "Year built", 1900, yearCeiling()]
    ];
    numbers.forEach(function (n) {
      var v = whole(values[n[0]]);
      if (v === null) { out[n[0]] = n[0] === "serviceCharge" ? 0 : null; return; }
      if (isNaN(v)) { errors[n[0]] = n[1] + " has to be a whole number, or blank if it is not known."; out[n[0]] = null; return; }
      if (v < n[2] || v > n[3]) {
        errors[n[0]] = n[1] + " has to sit between " + n[2] + " and " + n[3] + ".";
        out[n[0]] = null;
        return;
      }
      out[n[0]] = v;
    });

    var consultant = text(values.consultant);
    var codes = vocabulary("consultant");
    if (consultant && codes.indexOf(consultant) === -1) {
      errors.consultant = "That consultant code is not on the register's roster, so the desk could not attribute the listing to anyone.";
    }
    out.consultant = consultant || null;

    var doc = text(values.title_doc);
    if (doc.length > MAX.titleDoc) { too(errors, "title_doc", "The title and documents line", MAX.titleDoc); }
    out.title_doc = doc;

    var features = text(values.features)
      .split(",").map(function (f) { return f.trim(); }).filter(Boolean);
    if (features.length > 12) { errors.features = "Twelve features is the most the listing card will carry. Cut the weakest."; }
    var long = features.filter(function (f) { return f.length > MAX.feature; });
    if (long.length) { errors.features = "A feature longer than " + MAX.feature + " characters will wrap awkwardly on the listing card: " + long[0]; }
    out.features = features;

    out.featured = values.featured === true || values.featured === "on";

    return { ok: !Object.keys(errors).length, errors: errors, values: out };
  }

  /* --- 4. reading a form element ----------------------------------------- */

  function readForm(form) {
    var out = {};
    if (!form || !form.elements) { return out; }
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || el.disabled) { return; }
      if (el.type === "checkbox") { out[el.name] = el.checked; return; }
      if (el.type === "radio" && !el.checked) { return; }
      out[el.name] = el.value;
    });
    return out;
  }

  /* --- 5. CSV ------------------------------------------------------------ */

  /* Quoted so a message containing a comma survives as one cell, and doubled
     inner quotes so the quote survives at all. A tab or a leading =/+/-/@ is
     escaped with a quote because a spreadsheet will otherwise execute whatever a
     customer typed into an enquiry field. */
  function cell(value) {
    var s = value === null || value === undefined ? "" : String(value);
    if (/^[=+\-@\t]/.test(s)) { s = "'" + s; }
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function line(cells) { return cells.map(cell).join(","); }

  var ENQUIRY_COLS = ["ref", "createdAt", "name", "phone", "email", "city", "service", "intent",
    "propertyRef", "budget", "viewingSlot", "status", "statusAt", "source", "notes", "message"];

  function enquiryCsv(records) {
    var head = line(ENQUIRY_COLS);
    var rows = records.map(function (r) {
      return line(ENQUIRY_COLS.map(function (c) {
        if (c === "notes") {
          return (r.notes || []).map(function (n) {
            return n.by + ": " + n.text;
          }).join(" | ");
        }
        return r[c];
      }));
    });
    return [head].concat(rows).join("\r\n") + "\r\n";
  }

  var PROPERTY_COLS = ["ref", "title", "type", "purpose", "city", "area", "price", "priceUnit",
    "status", "beds", "baths", "sqm", "serviceCharge", "yearBuilt", "dayListed", "consultant", "featured", "description"];

  function propertyCsv(records) {
    var head = line(PROPERTY_COLS);
    var rows = records.map(function (p) {
      return line(PROPERTY_COLS.map(function (c) { return p[c]; }));
    });
    return [head].concat(rows).join("\r\n") + "\r\n";
  }

  function stamp(now) {
    var d = new Date(now);
    function p(n) { return n < 10 ? "0" + n : String(n); }
    return d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + "-" + p(d.getUTCHours()) + p(d.getUTCMinutes());
  }

  return {
    MAX: MAX,
    ENQUIRY_COLS: ENQUIRY_COLS,
    PROPERTY_COLS: PROPERTY_COLS,
    unitFor: unitFor,
    yearCeiling: yearCeiling,
    vocabulary: vocabulary,
    INTENTS: INTENTS,
    SERVICE_EXTRA: SERVICE_EXTRA,
    serviceChoices: serviceChoices,
    intentChoices: intentChoices,
    naira: naira,
    whole: whole,
    phoneOk: phoneOk,
    emailOk: emailOk,
    dayOk: dayOk,
    readForm: readForm,
    validateEnquiry: validateEnquiry,
    validateNote: validateNote,
    validateProperty: validateProperty,
    enquiryCsv: enquiryCsv,
    propertyCsv: propertyCsv,
    cell: cell,
    stamp: stamp
  };
})();

if (typeof window !== "undefined") { window.CRESTLINE_OPS_FORMS = CRESTLINE_OPS_FORMS; }
if (typeof module !== "undefined" && module.exports) { module.exports = CRESTLINE_OPS_FORMS; }
