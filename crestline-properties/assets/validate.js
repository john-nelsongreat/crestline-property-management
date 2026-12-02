/* ============================================================================
   Crestline Properties — form validation
   ----------------------------------------------------------------------------
   The rules live here, not in the DOM layer, for two reasons: a reviewer can
   read one file and see exactly what is accepted and why, and tests/unit.js
   can enumerate every rule without a browser. The page wiring in site.js asks
   this module a question about a value and paints the answer; it holds no
   judgement of its own.

   Phone and email rules are written for the Nigerian market the record
   describes: mobile numbers in the 0701-09xx range in ten digits, or a
   fixed line with its area code. Anything else is rejected with the reason,
   never with "invalid input".
   ========================================================================== */

var CRESTLINE_VALIDATE = (function () {
  "use strict";

  var MOBILE = /^(?:\+?234|00234|0)([7-9]\d{9})$/;
  var FIXED = /^(?:\+?234|00234|0)([1-9]\d{6,7})$/;
  var EMAIL = /^[A-Za-z0-9._%'+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  var HAS_LETTER = /[A-Za-z]/;

  function digits(v) {
    return String(v || "").replace(/[\s()\-.]/g, "");
  }

  function formatPhone(v) {
    var m = digits(v).match(MOBILE);
    if (m) { return "+234 " + m[1].slice(0, 3) + " " + m[1].slice(3, 6) + " " + m[1].slice(6); }
    return String(v || "").trim();
  }

  /* Each rule is a function returning either null or the sentence a reader
     needs. Order matters: the first failure wins, so "required" always
     speaks before "too short". */
  var RAW_RULES = {
    required: function (label) {
      return function (v) {
        return (v === null || v === undefined || String(v).trim() === "")
          ? "We need " + label.toLowerCase() + " to route your enquiry." : null;
      };
    },
    requiredChoice: function (label) {
      return function (v) {
        return (v === null || v === undefined || String(v).trim() === "")
          ? "Choose " + label.toLowerCase() + "." : null;
      };
    },
    checked: function (label) {
      return function (v) {
        return v ? null : label;
      };
    },
    minLen: function (n, label) {
      return function (v) {
        var s = String(v || "").trim();
        return s.length > 0 && s.length < n
          ? label + " needs at least " + n + " characters — yours is " + s.length + "." : null;
      };
    },
    maxLen: function (n, label) {
      return function (v) {
        var s = String(v || "").trim();
        return s.length > n
          ? label + " is longer than " + n + " characters — trim it to " + n + "." : null;
      };
    },
    nameShape: function () {
      return function (v) {
        var s = String(v || "").trim();
        if (!s) { return null; }
        if (!HAS_LETTER.test(s)) { return "A name should contain letters, not only numbers."; }
        return null;
      };
    },
    email: function () {
      return function (v) {
        var s = String(v || "").trim();
        if (!s) { return null; }
        if (!EMAIL.test(s)) { return "That address is missing an @ or a domain — check for a typo."; }
        return null;
      };
    },
    phone: function () {
      return function (v) {
        var s = digits(v);
        if (!s) { return null; }
        if (MOBILE.test(s)) { return null; }
        if (FIXED.test(s)) { return null; }
        return "Use a Nigerian number: 08034002190, +234 803 400 2190, or 01 2345678.";
      };
    },
    number: function (label) {
      return function (v) {
        var s = String(v || "").trim();
        if (!s) { return null; }
        var n = Number(s.replace(/[,₦\s]/g, ""));
        if (!isFinite(n)) { return label + " must be a number, for example 12000000."; }
        return null;
      };
    },
    range: function (lo, hi, label) {
      return function (v) {
        var s = String(v || "").trim();
        if (!s) { return null; }
        var n = Number(s.replace(/[,₦\s]/g, ""));
        if (!isFinite(n)) { return null; }
        if (n < lo || n > hi) { return label + " should be between " + lo + " and " + hi + "."; }
        return null;
      };
    },
    oneOf: function (allowed, label) {
      return function (v) {
        var s = String(v || "").trim();
        if (!s) { return null; }
        return allowed.indexOf(s) === -1 ? "Choose a " + label.toLowerCase() + " from the list." : null;
      };
    }
  };

  /* A produced rule carries the kind it was built from and the parameter it was
     built with, so the page layer can render the same limit it enforces. Without
     that, a character counter has to repeat the number and drifts the day a
     ceiling moves. */
  var BOUND_ARG = { minLen: 0, maxLen: 0, oneOf: 0, range: "pair" };
  var rules = {};
  Object.keys(RAW_RULES).forEach(function (kind) {
    rules[kind] = function () {
      var args = Array.prototype.slice.call(arguments);
      var fn = RAW_RULES[kind].apply(null, args);
      fn.kind = kind;
      var b = BOUND_ARG[kind];
      if (b === undefined) { fn.n = null; }
      else if (b === "pair") { fn.n = [args[0], args[1]]; }
      else { fn.n = args[b]; }
      return fn;
    };
  });

  /* The parameter a field was declared with, or null if it has no such rule. */
  function bound(field, kind) {
    var found = null;
    (field.rules || []).forEach(function (r) {
      if (r.kind === kind) { found = r.n; }
    });
    return found;
  }

  function kinds(field) {
    return (field.rules || []).map(function (r) { return r.kind; });
  }

  /* The three forms the public site actually ships. A field that is not
     declared here is not validated and not stored, which keeps the receipt
     honest about what was asked. */
  var FORMS = {
    propertyEnquiry: {
      title: "Property enquiry",
      fields: [
        { name: "name", label: "Full name", rules: [rules.required("Full name"), rules.minLen(2, "Full name"), rules.maxLen(80, "Full name"), rules.nameShape()] },
        { name: "email", label: "Email", rules: [rules.required("Email"), rules.email()] },
        { name: "phone", label: "Phone", rules: [rules.required("Phone"), rules.phone()] },
        { name: "ref", label: "Property reference", rules: [rules.required("Property reference")] },
        { name: "intent", label: "Reason for contacting", rules: [rules.requiredChoice("Reason for contacting"),
          rules.oneOf(["Book a viewing", "Ask about the price", "Ask about title and documents", "Ask about the service charge", "Something else"], "Reason for contacting")] },
        { name: "when", label: "Preferred viewing slot", rules: [rules.maxLen(60, "Preferred viewing slot")] },
        { name: "message", label: "Message", rules: [rules.minLen(15, "Message"), rules.maxLen(600, "Message")] },
        { name: "consent", label: "Contact consent", type: "checkbox",
          rules: [rules.checked("Tick the box so we can reply to you about this property.")] }
      ]
    },
    generalEnquiry: {
      title: "Contact",
      fields: [
        { name: "name", label: "Full name", rules: [rules.required("Full name"), rules.minLen(2, "Full name"), rules.maxLen(80, "Full name"), rules.nameShape()] },
        { name: "email", label: "Email", rules: [rules.required("Email"), rules.email()] },
        { name: "phone", label: "Phone", rules: [rules.required("Phone"), rules.phone()] },
        { name: "city", label: "Which office", rules: [rules.requiredChoice("Which office"),
          rules.oneOf(["Lagos", "Abuja", "Port Harcourt"], "Which office")] },
        { name: "service", label: "Service needed", rules: [rules.requiredChoice("Service needed")] },
        { name: "budget", label: "Budget in Naira", rules: [rules.number("Budget in Naira"), rules.range(0, 5000000000, "Budget in Naira")] },
        { name: "message", label: "How can we help", rules: [rules.required("How can we help"), rules.minLen(15, "How can we help"), rules.maxLen(600, "How can we help")] },
        { name: "consent", label: "Contact consent", type: "checkbox",
          rules: [rules.checked("Tick the box so we can reply to you.")] }
      ]
    },
    valuation: {
      title: "Instruction request",
      fields: [
        { name: "name", label: "Full name", rules: [rules.required("Full name"), rules.minLen(2, "Full name"), rules.maxLen(80, "Full name"), rules.nameShape()] },
        { name: "phone", label: "Phone", rules: [rules.required("Phone"), rules.phone()] },
        { name: "email", label: "Email", rules: [rules.email()] },
        { name: "area", label: "Where is the property", rules: [rules.required("Where is the property"), rules.minLen(3, "Where is the property"), rules.maxLen(80, "Where is the property")] },
        { name: "type", label: "Property type", rules: [rules.requiredChoice("Property type"),
          rules.oneOf(["Duplex", "Apartment", "Studio", "Commercial", "Land"], "Property type")] },
        { name: "purpose", label: "Selling or letting", rules: [rules.requiredChoice("Selling or letting"),
          rules.oneOf(["For sale", "To rent", "Shortlet"], "Selling or letting")] },
        { name: "notes", label: "Anything we should know", rules: [rules.maxLen(600, "Anything we should know")] },
        { name: "consent", label: "Contact consent", type: "checkbox",
          rules: [rules.checked("Tick the box so we can call you back.")] }
      ]
    }
  };

  /* One pass, every field, so a reader sees the whole list of what is wrong
     instead of discovering them one submit at a time. The returned order is
     the order the fields appear on the page. */
  function validate(formKey, values) {
    var form = FORMS[formKey];
    if (!form) { throw new Error("unknown form: " + formKey); }
    var errors = [];
    var clean = {};
    values = values || {};
    form.fields.forEach(function (f) {
      var raw = values[f.name];
      var v = f.type === "checkbox" ? !!raw : (raw === undefined || raw === null ? "" : String(raw));
      clean[f.name] = v;
      for (var i = 0; i < f.rules.length; i++) {
        var msg = f.rules[i](v);
        if (msg) {
          errors.push({ field: f.name, label: f.label, message: msg });
          return;
        }
      }
    });
    return { ok: errors.length === 0, errors: errors, byField: index(errors), clean: clean };
  }

  function index(errors) {
    var out = {};
    errors.forEach(function (e) { out[e.field] = e.message; });
    return out;
  }

  /* Live character budget for the message boxes: the limit is stated on the
     field, so nobody writes 900 characters and then has to cut. */
  function counter(text, max) {
    var n = String(text || "").trim().length;
    return { count: n, max: max, remaining: max - n, over: n > max };
  }

  return {
    MOBILE: MOBILE,
    FIXED: FIXED,
    EMAIL: EMAIL,
    digits: digits,
    formatPhone: formatPhone,
    rules: rules,
    bound: bound,
    kinds: kinds,
    FORMS: FORMS,
    validate: validate,
    counter: counter
  };
})();

if (typeof window !== "undefined") { window.CRESTLINE_VALIDATE = CRESTLINE_VALIDATE; }
if (typeof module !== "undefined" && module.exports) { module.exports = CRESTLINE_VALIDATE; }
