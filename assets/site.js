/* ============================================================================
   Crestline Properties — site chrome
   ----------------------------------------------------------------------------
   Owns everything that repeats on every page: the masthead and its mobile
   panel, icon mounting, the reveal-on-scroll transition, toasts, the
   data-availability guard, and the form controller that both enquiry forms
   and the contact form run through.

   The form controller deliberately holds no business rules. It reads values,
   asks CRESTLINE_VALIDATE whether they are acceptable, paints the answer, and
   hands an accepted draft to CRESTLINE_STORE. That split is what lets
   tests/unit.js cover the rules without a browser and tests/check.html cover
   the painting without a network.

   Markup rule: every string built with innerHTML below is assembled by
   esc(), which is applied to every value that came from a person — name,
   phone, email, message, viewing slot, and the property reference read out of
   the URL. Nothing user-typed reaches the DOM unescaped, so an enquiry
   message containing a tag is displayed as the tag and nothing else.
   ========================================================================== */

var CS = (function () {
  "use strict";

  /* --- small helpers ------------------------------------------------------ */

  var ESC_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
      return ESC_MAP[c];
    });
  }

  function icon(name) {
    var set = window.CRESTLINE_ICONS || {};
    if (!set[name]) {
      /* A missing glyph is a build error, not a content decision: say so in
         the console and draw a visible box rather than silently shipping a
         blank space where an icon should be. */
      if (typeof console !== "undefined") { console.error("CS.icon: no glyph named " + name); }
      return '<span class="ico" aria-hidden="true" style="border:1px dashed currentColor"></span>';
    }
    return set[name];
  }

  function mountIcons(root) {
    var nodes = (root || document).querySelectorAll("[data-icon]");
    Array.prototype.forEach.call(nodes, function (n) {
      if (n.getAttribute("data-icon-done") === n.getAttribute("data-icon")) { return; }
      n.innerHTML = icon(n.getAttribute("data-icon"));
      n.setAttribute("data-icon-done", n.getAttribute("data-icon"));
    });
  }

  function record() { return window.CRESTLINE || null; }

  function cat() { return window.CRESTLINE_CATALOGUE; }

  /* --- toasts -------------------------------------------------------------- */

  function region() {
    var r = document.querySelector(".toast-region");
    if (!r) {
      r = document.createElement("div");
      r.className = "toast-region";
      r.setAttribute("role", "status");
      r.setAttribute("aria-live", "polite");
      document.body.appendChild(r);
    }
    return r;
  }

  function toast(text, kind) {
    var el = document.createElement("div");
    el.className = "toast" + (kind ? " toast--" + kind : "");
    var dot = document.createElement("span");
    dot.className = "toast__dot";
    var p = document.createElement("p");
    p.style.margin = "0";
    p.textContent = text;
    el.appendChild(dot);
    el.appendChild(p);
    region().appendChild(el);
    window.setTimeout(function () {
      el.style.transition = "opacity 200ms linear";
      el.style.opacity = "0";
      window.setTimeout(function () { if (el.parentNode) { el.parentNode.removeChild(el); } }, 220);
    }, 4200);
  }

  /* --- catalogue rendering ------------------------------------------------- */

  function altText(p) {
    return "Original elevation drawing of " + p.title.toLowerCase() + " in " + p.area + ", " + p.city + ".";
  }

  function specItems(p) {
    var out = [];
    if (p.type === "Duplex" || p.type === "Apartment" || p.type === "Studio") {
      out.push({ icon: "bed", text: p.beds + (p.beds === 1 ? " bed" : " beds") });
      out.push({ icon: "bath", text: p.baths + (p.baths === 1 ? " bath" : " baths") });
    }
    out.push({ icon: "area", text: (p.type === "Land" ? "Plot " : "Area ") + cat().group(p.sqm) + " m²" });
    if (p.yearBuilt && p.type !== "Land") { out.push({ icon: "calendar", text: "Built " + p.yearBuilt }); }
    return out;
  }

  /* One badge pair, used by the register card and the listing header, so the
     way availability reads cannot drift between the two. */
  function badgePair(p) {
    var badge = cat().statusBadge(p.status);
    return '<span class="badge ' + badge.cls + '">' + esc(p.status) + "</span>" +
      '<span class="badge badge--brass badge--plain">' + esc(p.purpose) + "</span>";
  }

  function cardHTML(p) {
    var price = cat().cardPrice(p);
    var specs = specItems(p).map(function (s) {
      return "<span>" + icon(s.icon) + esc(s.text) + "</span>";
    }).join("");
    return '' +
      '<article class="card pcard" data-ref="' + esc(p.ref) + '">' +
        '<div class="pcard__media">' +
          '<img src="assets/properties/' + esc(p.ref) + '.svg" width="1200" height="900" ' +
            'loading="lazy" alt="' + esc(altText(p)) + '">' +
          '<div class="pcard__badges">' + badgePair(p) + '</div>' +
        '</div>' +
        '<div class="pcard__body">' +
          '<p class="pcard__ref">' + esc(p.ref) + '</p>' +
          '<h3 class="pcard__title"><a href="property.html?ref=' + esc(p.ref) + '">' + esc(p.title) + '</a></h3>' +
          '<p class="pcard__loc">' + icon("pin") + esc(p.area + ", " + p.city) + '</p>' +
          '<p class="pcard__specs">' + specs + '</p>' +
          '<div class="pcard__foot">' +
            '<p class="pcard__price">' + esc(price.amount) +
              '<span class="pcard__unit">' + esc(price.unit || p.type) + '</span></p>' +
            '<a class="btn btn--sm btn--ghost" href="property.html?ref=' + esc(p.ref) + '">Open details</a>' +
          '</div>' +
        '</div>' +
      '</article>';
  }

  function renderCards(list, target) {
    target.innerHTML = list.map(cardHTML).join("");
    mountIcons(target);
  }

  function skeletonCards(n, target) {
    var one = '<div class="card pcard" aria-hidden="true">' +
        '<div class="skeleton" style="aspect-ratio:4/3"></div>' +
        '<div class="pcard__body">' +
          '<div class="skeleton skeleton--line" style="width:30%"></div>' +
          '<div class="skeleton skeleton--line" style="width:88%;height:18px"></div>' +
          '<div class="skeleton skeleton--line" style="width:55%"></div>' +
          '<div class="skeleton skeleton--line" style="width:40%;height:22px;margin-top:auto"></div>' +
        '</div></div>';
    target.innerHTML = new Array(n + 1).join(one);
  }

  function emptyState(title, body, actions) {
    return '<div class="empty">' +
      '<span class="empty__mark">' + icon("search") + '</span>' +
      '<h3>' + esc(title) + '</h3>' +
      '<p style="max-width:46ch">' + esc(body) + '</p>' +
      (actions || "") +
      '</div>';
  }

  /* --- the data guard ------------------------------------------------------ */

  /* The record arrives as a generated script, not a fetch, so the failure
     mode worth designing for is that script missing or half-written. Rather
     than throwing inside a template and leaving a blank page, every page
     asks first and offers a retry that really re-inserts the tag. */
  function withRecord(fn) {
    var r = record();
    if (r && r.properties && r.properties.length) { fn(r); return true; }
    showDataFailure();
    return false;
  }

  /* The retry button lives inside a slot that this function overwrites on
     every call, so a per-button listener would be lost; one delegated
     listener is installed the first time a failure is rendered. */
  var retryWired = false;

  function showDataFailure() {
    var slots = document.querySelectorAll("[data-requires-record]");
    if (!slots.length) { return; }
    Array.prototype.forEach.call(slots, function (slot) {
      slot.innerHTML = '<div class="notice notice--bad" role="alert">' +
        icon("alert") +
        '<div><h4>The catalogue did not load</h4>' +
        '<p style="margin:0">data/properties.js is missing or unreadable, so no listing can be shown. ' +
        'Regenerate it with <code>python tools/make-assets.py</code>, or retry the request below.</p>' +
        '<p style="margin:12px 0 0"><button class="btn btn--sm" type="button" data-retry-record>Retry loading the catalogue</button></p>' +
        '</div></div>';
      mountIcons(slot);
    });
    /* One delegated listener for every slot on the page. Wiring only the first
       retry button would leave the others inert, and a page with three record
       slots fails in all three places at once. */
    if (!retryWired) {
      retryWired = true;
      document.addEventListener("click", function (e) {
        var btn = e.target.closest ? e.target.closest("[data-retry-record]") : null;
        if (!btn) { return; }
        var s = document.createElement("script");
        s.src = "data/properties.js?retry=" + Date.now();
        s.addEventListener("load", function () {
          window.dispatchEvent(new CustomEvent("crestline:record-ready"));
        });
        s.addEventListener("error", function () {
          toast("The catalogue still could not be loaded.", "bad");
        });
        document.head.appendChild(s);
        toast("Retrying…");
      });
    }
  }

  /* --- masthead ------------------------------------------------------------ */

  function initNav() {
    var header = document.querySelector(".site-header");
    var nav = document.getElementById("nav-panel");
    var toggle = document.getElementById("nav-toggle");
    if (!header || !nav || !toggle) { return; }

    function close() {
      nav.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
    }
    function open() {
      nav.classList.add("is-open");
      toggle.setAttribute("aria-expanded", "true");
    }

    toggle.addEventListener("click", function () {
      if (nav.classList.contains("is-open")) { close(); } else { open(); }
    });

    /* A panel left open on a phone is a panel that covers the page, so any
       route into closing it counts: a link, Escape, or growing past the
       breakpoint where the inline menu takes over. */
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) { close(); }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("is-open")) {
        close();
        toggle.focus();
      }
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 940 && nav.classList.contains("is-open")) { close(); }
    });

    var here = location.pathname.split("/").pop() || "index.html";
    Array.prototype.forEach.call(nav.querySelectorAll("a"), function (a) {
      var target = a.getAttribute("href").split("?")[0].split("#")[0];
      if (target === here) { a.setAttribute("aria-current", "page"); }
    });
  }

  /* --- reveal -------------------------------------------------------------- */

  function initReveal() {
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var items = document.querySelectorAll("[data-reveal]");
    if (reduce || !("IntersectionObserver" in window)) {
      Array.prototype.forEach.call(items, function (n) { n.classList.add("is-in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add("is-in");
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.02 });
    Array.prototype.forEach.call(items, function (n) { io.observe(n); });
  }

  /* --- form controller ------------------------------------------------------ */

  function fieldOf(form, name) {
    return form.querySelector('[name="' + name + '"]');
  }

  function readValues(form, fields) {
    var out = {};
    fields.forEach(function (f) {
      var input = fieldOf(form, f.name);
      if (!input) { return; }
      out[f.name] = f.type === "checkbox" ? input.checked : input.value;
    });
    return out;
  }

  function paintError(form, name, message) {
    var input = fieldOf(form, name);
    if (!input) { return; }
    var field = input.closest(".field");
    if (!field) { return; }
    var err = field.querySelector(".error-text");
    if (message) {
      field.classList.add("field--invalid");
      input.setAttribute("aria-invalid", "true");
      if (err) { err.textContent = message; }
    } else {
      field.classList.remove("field--invalid");
      input.removeAttribute("aria-invalid");
      if (err) { err.textContent = ""; }
    }
  }

  function clearErrors(form) {
    Array.prototype.forEach.call(form.querySelectorAll(".field"), function (f) {
      f.classList.remove("field--invalid");
      var i = f.querySelector(".input, .select, .textarea");
      if (i) { i.removeAttribute("aria-invalid"); }
      var e = f.querySelector(".error-text");
      if (e) { e.textContent = ""; }
    });
  }

  /* A field is re-checked the moment it stops being interesting, but only
     after the first submit: nobody should be told their name is too short
     while they are still typing it. */
  function wireLiveChecks(form, formKey, state) {
    var V = window.CRESTLINE_VALIDATE;
    V.FORMS[formKey].fields.forEach(function (f) {
      var input = fieldOf(form, f.name);
      if (!input) { return; }
      var handler = function () {
        if (!state.submitted) { return; }
        var values = readValues(form, V.FORMS[formKey].fields);
        var res = V.validate(formKey, values);
        paintError(form, f.name, res.byField[f.name] || null);
      };
      input.addEventListener("blur", handler);
      input.addEventListener("change", handler);
      if (f.type === "checkbox") { input.addEventListener("change", handler); }
    });
  }

  function wireCounters(form, formKey) {
    var V = window.CRESTLINE_VALIDATE;
    form.__counters = [];
    V.FORMS[formKey].fields.forEach(function (f) {
      var input = fieldOf(form, f.name);
      var out = form.querySelector('[data-counter-for="' + f.name + '"]');
      if (!input || !out) { return; }
      var max = V.bound(f, "maxLen");
      if (!max) { return; }
      var paint = function () {
        var c = V.counter(input.value, max);
        out.textContent = c.count + " / " + c.max + (c.over ? " — over by " + (c.count - c.max) : "");
        out.style.color = c.over ? "var(--bad)" : "var(--stone)";
      };
      input.addEventListener("input", paint);
      form.__counters.push(paint);
      paint();
    });
  }

  function repaintCounters(form) {
    (form.__counters || []).forEach(function (p) { p(); });
  }

  function receiptHTML(result, opts) {
    var r = result.record;
    var stored = result.persisted;
    var lines = [];
    lines.push('<div class="card card--edge"><div class="card__body card__body--loose">');
    lines.push('<p class="kicker">Enquiry logged</p>');
    lines.push('<h3 style="margin-top:0">Reference ' + esc(r.ref) + '</h3>');
    if (stored) {
      lines.push('<p class="notice notice--ok" style="margin-bottom:16px">' + icon("check") +
        '<span>Held on this machine and passed to the ' + esc(opts.desk) + ' queue. ' +
        'A named consultant answers within one working day of receipt.</span></p>');
    } else {
      lines.push('<p class="notice notice--warn" style="margin-bottom:16px">' + icon("alert") +
        '<span>This browser refused to store anything, so the enquiry was not recorded. ' +
        'Use the two options below and it will reach us without this form.</span></p>');
    }
    lines.push('<dl class="price-summary">');
    lines.push('<div class="price-summary__row"><dt>From</dt><dd>' + esc(r.name) + '</dd></div>');
    lines.push('<div class="price-summary__row"><dt>Contact</dt><dd>' + esc(r.phone) + (r.email ? " · " + esc(r.email) : "") + '</dd></div>');
    if (r.propertyRef) {
      lines.push('<div class="price-summary__row"><dt>Property</dt><dd>' + esc(r.propertyRef) + '</dd></div>');
    }
    if (r.intent) { lines.push('<div class="price-summary__row"><dt>Reason</dt><dd>' + esc(r.intent) + '</dd></div>'); }
    if (r.viewingSlot) { lines.push('<div class="price-summary__row"><dt>Slot</dt><dd>' + esc(r.viewingSlot) + '</dd></div>'); }
    if (r.service) { lines.push('<div class="price-summary__row"><dt>Service</dt><dd>' + esc(r.service) + '</dd></div>'); }
    lines.push('</dl>');
    if (r.message) {
      lines.push('<p class="small muted" style="margin-top:16px;border-left:2px solid var(--brass);padding-left:12px">' +
        esc(r.message) + '</p>');
    }
    lines.push('<h4 style="margin-top:20px">What happens next</h4>');
    lines.push('<ul class="taglist">' + opts.next.map(function (t) {
      return "<li>" + icon("check") + "<span>" + esc(t) + "</span></li>";
    }).join("") + "</ul>");
    lines.push('<div class="link-row" style="margin-top:20px">' +
      '<button class="btn btn--sm" type="button" data-copy-enquiry>Copy enquiry text</button>' +
      '<a class="btn btn--sm btn--ghost" href="' + esc(opts.mailto) + '">Send it by email instead</a>' +
      '<button class="btn btn--sm btn--quiet" type="button" data-another-enquiry>Log another enquiry</button>' +
      '</div>');
    lines.push('<p class="hint">Crestline Properties Limited. ' + esc(opts.finePrint) + '</p>');
    lines.push('</div></div></div>');
    return lines.join("");
  }

  function buildMailto(subject, text) {
    return "mailto:" + "hello@crestlineng.example" +
      "?subject=" + encodeURIComponent(subject) +
      "&body=" + encodeURIComponent(text);
  }

  /* The controller. `draftFrom` turns validated values into the store's
     draft; `opts` carries the desk name, the next-steps copy and the receipt
     target, so one implementation serves three forms. */
  function wireForm(formEl, formKey, opts) {
    var V = window.CRESTLINE_VALIDATE;
    var S = window.CRESTLINE_STORE;
    var fields = V.FORMS[formKey].fields;
    var state = { submitted: false };
    var status = formEl.querySelector("[data-form-status]");

    clearErrors(formEl);
    wireLiveChecks(formEl, formKey, state);
    wireCounters(formEl, formKey);

    formEl.addEventListener("submit", function (e) {
      e.preventDefault();
      state.submitted = true;
      var values = readValues(formEl, fields);
      var res = V.validate(formKey, values);
      clearErrors(formEl);
      res.errors.forEach(function (err) { paintError(formEl, err.field, err.message); });

      if (status) { status.innerHTML = ""; }

      if (!res.ok) {
        var first = formEl.querySelector(".field--invalid .input, .field--invalid .select, .field--invalid .textarea");
        if (first) { first.focus(); }
        if (status) {
          status.innerHTML = '<p class="notice notice--bad" role="alert">' + icon("alert") +
            "<span>" + esc(res.errors.length) + (res.errors.length === 1 ? " field needs" : " fields need") +
            " your attention before this can be logged. The first one is selected.</span></p>";
          mountIcons(status);
        }
        return;
      }

      var draft = opts.draftFrom(res.clean, values);
      var storage = S.resolve(opts.storage);
      var result = S.append(storage, draft);
      var mailto = buildMailto(
        "Enquiry " + result.record.ref + (result.record.propertyRef ? " — " + result.record.propertyRef : ""),
        S.asText(result.record));

      var out = document.querySelector(opts.receipt);
      out.innerHTML = receiptHTML(result, {
        desk: opts.desk(result.record),
        next: opts.next,
        mailto: mailto,
        finePrint: opts.finePrint
      });
      mountIcons(out);
      out.setAttribute("data-receipt", result.record.ref);
      out.setAttribute("data-persisted", result.persisted ? "yes" : "no");

      out.querySelector("[data-copy-enquiry]").addEventListener("click", function () {
        var btn = this;
        var text = S.asText(result.record);
        function done(ok) {
          btn.textContent = ok ? "Copied" : "Copy blocked — select and copy manually";
          toast(ok ? "Enquiry text copied." : "This browser would not let the page write to the clipboard.", ok ? "ok" : "warn");
          window.setTimeout(function () { btn.textContent = "Copy enquiry text"; }, 2400);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
        } else {
          done(false);
        }
      });
      out.querySelector("[data-another-enquiry]").addEventListener("click", function () {
        formEl.reset();
        clearErrors(formEl);
        state.submitted = false;
        if (opts.prefillAfterReset) { opts.prefillAfterReset(formEl); }
        repaintCounters(formEl);
        out.innerHTML = "";
        out.removeAttribute("data-receipt");
        formEl.hidden = false;
        var first = fieldOf(formEl, "name");
        if (first) { first.focus(); }
      });

      formEl.hidden = true;
      if (status) { status.innerHTML = ""; }
      var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      out.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      toast("Enquiry " + result.record.ref + " logged.", result.persisted ? "ok" : "warn");
    });
  }

  /* --- boot ---------------------------------------------------------------- */

  function initFooterYear() {
    var y = document.querySelector("[data-year]");
    if (y) { y.textContent = String(new Date().getFullYear()); }
  }

  /* Contact details and the founding year are authored once, in the record.
     Six pages repeat them, and a phone number typed into six files is six
     chances to be wrong about one number — so the page carries its own
     fallback text and this pass overwrites it from the catalogue when the
     catalogue is there. Only the listed keys are ever written. */
  var BRAND_KEYS = ["name", "legalName", "tagline", "founded", "hq", "phone", "phone2", "email", "hours"];

  function initBrandFacts() {
    var r = record();
    if (!r || !r.brand) { return; }
    var nodes = document.querySelectorAll("[data-brand]");
    Array.prototype.forEach.call(nodes, function (n) {
      var key = n.getAttribute("data-brand");
      if (BRAND_KEYS.indexOf(key) === -1) { return; }
      var v = r.brand[key];
      if (v === undefined || v === null) { return; }
      n.textContent = String(v);
    });
  }

  function init() {
    initNav();
    initFooterYear();
    initBrandFacts();
    mountIcons(document);
    var page = document.body.getAttribute("data-page");
    if (window.CRESTLINE_PAGES && window.CRESTLINE_PAGES[page]) {
      window.CRESTLINE_PAGES[page]();
    }
    initReveal();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  return {
    esc: esc,
    icon: icon,
    mountIcons: mountIcons,
    record: record,
    cat: cat,
    toast: toast,
    altText: altText,
    specItems: specItems,
    badgePair: badgePair,
    cardHTML: cardHTML,
    renderCards: renderCards,
    skeletonCards: skeletonCards,
    emptyState: emptyState,
    withRecord: withRecord,
    showDataFailure: showDataFailure,
    wireForm: wireForm,
    buildMailto: buildMailto,
    fieldOf: fieldOf,
    readValues: readValues,
    paintError: paintError
  };
})();

if (typeof window !== "undefined") { window.CS = CS; }
