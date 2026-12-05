/* ============================================================================
   Crestline Operations — the application
   ----------------------------------------------------------------------------
   This file owns three things and nothing else: the records read out of the
   browser, the route in the address bar, and the wiring between a control and the
   store function that answers it. Figures come from assets/metrics.js, markup from
   assets/views.js, rules from assets/forms.js — so a number cannot be invented
   here, and a control cannot be drawn here without something handling it. The
   audit in tests/unit.js compares ACTIONS against every data-action the markup
   emits in both directions, which is how "no dead buttons" is checked rather than
   claimed.

   Five decisions worth stating:

   * One read per render. Every paint re-reads all three keys, which is why a
     change written by the public website in this same browser shows up on the next
     redraw instead of being cached into staleness. The cost is three small JSON
     parses; the benefit is that the screen and the disk agree.
   * state.now is taken at render time, not once at boot. A status set seconds ago
     must not read as "dated ahead" five minutes later because the shell froze its
     clock when the page opened.
   * A redraw keeps the caret. Filters are live, so without capture and restore the
     search box would lose focus on the first keystroke and the desk would be
     unusable by keyboard.
   * Data entry goes through the form's submit event, not through a click on its
     button, so Enter in the last field does the same thing as pressing Save.
   * Nothing is fetched, polled or synchronised with a server. The rail names the
     keys this application owns, and the reset button says exactly what it destroys.
   ========================================================================== */

var CRESTLINE_OPS_APP = (function () {
  "use strict";

  function U() { return CRESTLINE_OPS_UI; }
  function M() { return CRESTLINE_OPS_METRICS; }
  function S() { return CRESTLINE_OPS_STORE; }
  function V() { return CRESTLINE_OPS_VIEWS; }
  function F() { return CRESTLINE_OPS_FORMS; }

  var QUEUE_FILTERS = { q: "", scope: "", status: "", city: "", service: "", sort: "oldest" };
  var REGISTER_FILTERS = { q: "", city: "", purpose: "", status: "", sort: "newest", view: "table" };

  /* Control name → the slot it writes. The register's search box is `rq` because
     both filter bars can be on screen at once, and two inputs named `q` in one
     document is a collision the browser would silently resolve wrong. */
  var FILTERS = {
    q: ["queue", "q"], scope: ["queue", "scope"], status: ["queue", "status"],
    city: ["queue", "city"], service: ["queue", "service"], sort: ["queue", "sort"],
    rq: ["register", "q"], rcity: ["register", "city"], rpurpose: ["register", "purpose"],
    rstatus: ["register", "status"], rsort: ["register", "sort"]
  };

  /* Route name → the function that draws it. `new-property` also draws an amend
     because propertyForm already branches on the reference it is handed, and the
     rail has to highlight Properties for both. */
  var VIEWS = {
    dashboard: function (st) { return V().dashboard(st); },
    enquiries: function (st) { return V().enquiries(st); },
    enquiry: function (st) { return V().enquiry(st, st.ref); },
    properties: function (st) { return V().properties(st); },
    property: function (st) { return V().property(st, st.ref); },
    "new-enquiry": function (st) { return V().newEnquiry(st); },
    "new-property": function (st) { return V().propertyForm(st, st.ref); },
    reports: function (st) { return V().reports(st); }
  };

  var state = null;
  var storage = null;
  var els = {};
  var booted = false;
  var clockTimer = null;

  /* A screenshot harness needs the one moving thing to stand still. When the
     page is opened with ?now=<epoch-ms>, the desk clock is pinned to that
     instant and the redraw timer is never started, so two captures of the same
     route are byte-identical. Without the parameter the clock is live, exactly
     as a reader sees it. The parameter changes nothing about the records or the
     figures — only the header time. */
  function frozenNow() {
    var m = /[?&]now=(\d+)/.exec(location.search);
    return m ? Number(m[1]) : Date.now();
  }
  var filterTimer = null;

  function id(name) { return document.getElementById(name); }

  /* --- routing ------------------------------------------------------------ */

  /* #/property/CRS-L-101/edit is the only two-segment route. It reuses the amend
     view rather than inventing a fifth name the rail would not know how to
     highlight. */
  function parseHash(raw) {
    var bits = String(raw || "").replace(/^#\/?/, "").split("/").filter(Boolean);
    var head = bits[0] || "dashboard";
    if (head === "enquiry" && bits[1]) { return { view: "enquiry", ref: decode(bits[1]) }; }
    if (head === "property" && bits[1]) {
      if (bits[2] === "edit") { return { view: "new-property", ref: decode(bits[1]) }; }
      return { view: "property", ref: decode(bits[1]) };
    }
    if (VIEWS[head]) { return { view: head, ref: null }; }
    return { view: "unknown", ref: null, wanted: "#" + location.hash };
  }

  function decode(v) {
    try { return decodeURIComponent(v); } catch (e) { return v; }
  }

  /* A mistyped fragment gets an answer rather than a blank screen or a silent
     redirect to the desk: the empty state names what was asked for. */
  function unknownView(at) {
    return {
      kicker: "Not a desk screen",
      title: "Nothing behind this address",
      html: V().panel({
        title: "No screen at " + U().esc(at.wanted || "this address"),
        body: U().empty("That address is not one this desk draws",
          "The desk has four screens: the overview, the enquiry queue, the property register and reports. " +
          "Every one of them is reachable from the side rail.",
          U().hashLink("dashboard", "Open the desk", "btn btn--brass"))
      })
    };
  }

  function go(target) {
    var next = target.indexOf("#") === 0 ? target : "#/" + target;
    if (location.hash === next) { render({ top: true, keepFocus: false }); return; }
    location.hash = next;
  }

  /* --- state -------------------------------------------------------------- */

  function read() {
    var enq = S().enquiries(storage);
    var props = S().properties(storage);
    var acts = S().activity(storage);
    var at = parseHash(location.hash);
    var was = state || {};
    return {
      now: frozenNow(),
      view: at.view,
      ref: at.ref,
      wanted: at.wanted || null,
      records: enq.records,
      props: props.records,
      activity: acts.records,
      problem: enq.problem || props.problem || acts.problem,
      registerSeeded: !!props.seeded,
      queue: was.queue || Object.assign({}, QUEUE_FILTERS),
      register: was.register || Object.assign({}, REGISTER_FILTERS)
    };
  }

  /* --- painting ----------------------------------------------------------- */

  /* A redraw replaces everything inside #view, so the node the reader was standing
     on is gone before the new markup lands. The key is the pair of attributes that
     identifies a control across renders, not a reference to a dead element. */
  function cssEscape(v) { return String(v).replace(/["\\]/g, "\\$&"); }

  function focusKey(node) {
    if (!node || node === document.body) { return null; }
    if (node.dataset && node.dataset.filter) { return ["filter", node.dataset.filter]; }
    if (node.dataset && node.dataset.action) {
      return ["action", node.dataset.action + "|" + (node.dataset.ref || "")];
    }
    if (node.id) { return ["id", node.id]; }
    return null;
  }

  function findKey(key) {
    if (key[0] === "filter") { return document.querySelector('[data-filter="' + cssEscape(key[1]) + '"]'); }
    if (key[0] === "action") {
      var pair = key[1].split("|");
      return document.querySelector('[data-action="' + cssEscape(pair[0]) + '"]' +
        (pair[1] ? '[data-ref="' + cssEscape(pair[1]) + '"]' : ""));
    }
    return id(key[1]);
  }

  function render(opts) {
    var o = opts || {};
    var active = document.activeElement;
    var key = o.keepFocus === false ? null : focusKey(active);
    var caret = key && key[0] === "filter" && active && typeof active.selectionStart === "number"
      ? active.selectionStart : null;
    /* Focus returns to the content region only when the reader had been inside it
       on a screen that no longer exists. On boot it must not be taken at all. */
    var moveToView = booted && !key && active !== document.body && els.view.contains(active);

    state = read();
    var out = (VIEWS[state.view] || unknownView)(state);

    els.kicker.textContent = out.kicker;
    els.title.textContent = out.title;
    els.view.innerHTML = out.html;
    els.links.innerHTML = V().nav(state);
    paintStore();
    paintClock();
    paintFoot();

    if (key) {
      var back = findKey(key);
      if (back) {
        back.focus();
        if (caret !== null && back.setSelectionRange) { back.setSelectionRange(caret, caret); }
      }
    } else if (moveToView) {
      els.view.focus();
    }
    if (o.top) { window.scrollTo(0, 0); }
    booted = true;
  }

  function escText(v) { return U().esc(v); }

  function paintClock() {
    els.clock.innerHTML = "Desk clock <strong>" + escText(U().dateTime(new Date(state.now).toISOString())) +
      "</strong><span class=\"cell-sub\">ages, bands and charts are measured from this instant</span>";
  }

  function paintStore() {
    var keys = S().keys();
    var lines = [
      "<strong>" + state.records.length + "</strong> " + U().plural(state.records.length, "enquiry", "enquiries") +
        " under <span class=\"cell-ref\">" + escText(keys.enquiries) + "</span>",
      "<strong>" + state.props.length + "</strong> " + U().plural(state.props.length, "listing", "listings") +
        " under <span class=\"cell-ref\">" + escText(keys.props) + "</span>",
      state.registerSeeded
        ? "The register is still the shipped catalogue: this browser holds no copy of its own."
        : "The register is this browser's own copy, so it survives a reload."
    ];
    if (state.problem) {
      lines.push("<strong>Storage:</strong> " + escText(state.problem) +
        " — the notice at the top of the page says what that means.");
    }
    els.railStore.innerHTML = lines.map(function (l) { return "<p>" + l + "</p>"; }).join("");
  }

  function paintFoot() {
    var open = state.records.filter(function (r) { return S().isOpen(r.status); }).length;
    els.foot.textContent = state.records.length + " enquiries (" + open + " open) · " +
      state.props.length + " listings · " + state.activity.length +
      " logged events · every figure read from this browser";
  }

  /* --- form feedback ------------------------------------------------------ */

  function clearErrors(form) {
    Array.prototype.forEach.call(form.querySelectorAll(".field--invalid"), function (f) {
      f.classList.remove("field--invalid");
    });
    Array.prototype.forEach.call(form.querySelectorAll(".error-text"), function (e) { e.textContent = ""; });
  }

  /* Each message goes in its field's own slot, which the shared stylesheet reveals
     through .field--invalid, and the first one is repeated at the head of the form
     for a reader who arrives there to find nothing but a border colour. */
  function paintErrors(form, errors) {
    clearErrors(form);
    var names = form.querySelectorAll("[id^='e-']");
    var first = null;
    Object.keys(errors).forEach(function (name) {
      var slot = form.querySelector('#e-' + cssEscape(name));
      if (!slot) { return; }
      var field = slot.closest(".field") || slot;
      field.classList.add("field--invalid");
      slot.textContent = errors[name];
      if (!first) { first = name; }
    });
    var summary = form.querySelector('[data-role="form-error"]');
    if (summary && first) { summary.textContent = errors[first]; }
    var input = first ? form.querySelector('[name="' + cssEscape(first) + '"]') : null;
    if (input) { input.focus(); }
    return names.length;
  }

  /* --- the queue ---------------------------------------------------------- */

  function saveEnquiry(form) {
    var res = F().validateEnquiry(F().readForm(form), state);
    if (!res.ok) {
      paintErrors(form, res.errors);
      U().toast(els.toast, "bad", "Not saved. " + Object.keys(res.errors).length +
        " field" + (Object.keys(res.errors).length === 1 ? "" : "s") + " need attention.");
      return;
    }
    clearErrors(form);
    var v = res.values;
    var out = S().addEnquiry(storage, {
      name: v.name, phone: v.phone, email: v.email, city: v.city, service: v.service,
      intent: v.intent, propertyRef: v.propertyRef, viewingSlot: v.viewingSlot,
      budget: v.budget === null || v.budget === undefined ? "" : String(v.budget),
      message: v.message
    }, "desk");
    if (out.problem) {
      U().toast(els.toast, "bad", "Nothing was written: " + out.problem + ".");
      render();
      return;
    }
    U().toast(els.toast, "ok", out.record.ref + " is in the queue, and on the website form in this browser.");
    go("enquiry/" + out.record.ref);
  }

  function saveNote(form) {
    var ref = form.getAttribute("data-ref");
    var res = F().validateNote(F().readForm(form));
    if (!res.ok) {
      paintErrors(form, res.errors);
      U().toast(els.toast, "bad", "The note was not added.");
      return;
    }
    clearErrors(form);
    var out = S().addNote(storage, ref, res.values.text, res.values.by);
    if (out.problem) {
      U().toast(els.toast, "bad", "The note could not be written: " + out.problem + ".");
      render();
      return;
    }
    U().toast(els.toast, "ok", "Note recorded on " + ref + " under " + res.values.by + ".");
    render();
  }

  function setStatus(ref, status) {
    var out = S().setStatus(storage, ref, status, "desk");
    if (out.problem) {
      U().toast(els.toast, "bad", ref + " could not be moved to " + status + " (" + out.problem + ").");
      render();
      return;
    }
    U().toast(els.toast, "ok", ref + ": " + out.before + " → " + status + ".");
    render();
  }

  function askDeleteEnquiry(ref) {
    var r = state.records.filter(function (x) { return x.ref === ref; })[0];
    confirm({
      title: "Delete " + ref + "?",
      body: "<p>The record and its internal notes are removed from this browser. The website form will not " +
        "restore it, and a reset brings back the demo queue but not this enquiry.</p>" +
        (r ? '<p class="kpi__s">About to delete <b>' + escText(r.name) + "</b> · " + escText(r.status) +
          " · " + (r.notes || []).length + " note" + ((r.notes || []).length === 1 ? "" : "s") + ".</p>" : ""),
      confirm: "Delete the enquiry",
      danger: true
    }, function (yes) {
      if (!yes) { U().toast(els.toast, "ok", ref + " was left alone."); return; }
      var out = S().removeEnquiry(storage, ref);
      if (out.problem) { U().toast(els.toast, "bad", "Nothing was deleted: " + out.problem + "."); render(); return; }
      U().toast(els.toast, "ok", ref + " deleted. " + out.remaining + " enquiries remain.");
      go("enquiries");
    });
  }

  /* --- the register ------------------------------------------------------- */

  function saveProperty(form) {
    var res = F().validateProperty(F().readForm(form), state);
    if (!res.ok) {
      paintErrors(form, res.errors);
      U().toast(els.toast, "bad", "Not saved. " + Object.keys(res.errors).length +
        " field" + (Object.keys(res.errors).length === 1 ? "" : "s") + " need attention.");
      return;
    }
    clearErrors(form);
    var draft = Object.assign({}, res.values);
    var ref = form.getAttribute("data-ref");
    if (ref) { draft.ref = ref; }
    var out = S().upsertProperty(storage, draft, "desk");
    if (out.problem) {
      U().toast(els.toast, "bad", "Nothing was written: " + out.problem + ".");
      render();
      return;
    }
    U().toast(els.toast, "ok", out.created
      ? out.record.ref + " added to this browser's register."
      : out.record.ref + " amended in this browser's register.");
    go("property/" + out.record.ref);
  }

  function setPropStatus(ref, status) {
    var out = S().setPropertyStatus(storage, ref, status, "desk");
    if (out.problem) {
      U().toast(els.toast, "bad", ref + " could not be set to " + status + " (" + out.problem + ").");
      render();
      return;
    }
    U().toast(els.toast, "ok", ref + " is now " + status + " on this desk's register.");
    render();
  }

  function askDeleteProperty(ref) {
    var p = state.props.filter(function (x) { return x.ref === ref; })[0];
    confirm({
      title: "Delete " + ref + "?",
      body: "<p>This removes the listing from the desk's own copy of the register. A reset restores the shipped " +
        "catalogue, including this reference.</p>" +
        (p ? '<p class="kpi__s">About to delete <b>' + escText(p.title) + "</b> · " + escText(p.city) + " · " +
          escText(p.source || "desk") + ".</p>" : ""),
      confirm: "Delete the listing",
      danger: true
    }, function (yes) {
      if (!yes) { U().toast(els.toast, "ok", ref + " stays on the register."); return; }
      var out = S().removeProperty(storage, ref, "desk");
      if (out.problem) { U().toast(els.toast, "bad", "Nothing was deleted: " + out.problem + "."); render(); return; }
      U().toast(els.toast, "ok", ref + " removed. " + out.remaining + " listings remain.");
      go("properties");
    });
  }

  function askReset() {
    confirm({
      title: "Reset the desk to demo data?",
      body: "<p>The register copy is rebuilt from the shipped catalogue, so listings added at the desk are " +
        "removed and amendments undone. The demo enquiry queue is restored to the form this build ships with.</p>" +
        "<p>Anything raised in this browser that is not demo data is kept rather than overwritten, whether it " +
        "came from the website or was typed in here, and a demo reference that would collide with one is " +
        "re-issued. The activity log is rebuilt from the records that " +
        "remain.</p>",
      confirm: "Reset the desk",
      danger: true
    }, function (yes) {
      if (!yes) { U().toast(els.toast, "ok", "Nothing was reset."); return; }
      var out = S().reset(storage, Date.now());
      if (out.problem) {
        U().toast(els.toast, "bad", "The desk could not be reset: " + out.problem + ".");
        render();
        return;
      }
      state = null;
      U().toast(els.toast, "ok", "Reset: " + out.properties + " listings, " + out.demo + " demo enquiries, " +
        out.kept + " website " + U().plural(out.kept, "enquiry", "enquiries") + " kept" +
        (out.reissued ? " and " + out.reissued + " reference(s) re-issued" : "") + ".");
      go("dashboard");
    });
  }

  /* --- export ------------------------------------------------------------- */

  function download(name, text) {
    var blob = new Blob(["" + text], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.textContent = name;
    document.body.appendChild(a);
    a.click();
    /* The revoke waits a tick: a blob URL revoked inside the same task as the
       click has been observed to hand the browser an empty file. */
    setTimeout(function () {
      URL.revokeObjectURL(url);
      if (a.parentNode) { a.parentNode.removeChild(a); }
    }, 0);
  }

  /* The file holds what the reader can see, which is why the toast names both
     numbers: exporting a filtered table and reporting a total from the whole queue
     is how an export starts lying. */
  function exportCsv(kind) {
    var stamp = F().stamp(state.now);
    if (kind === "queue") {
      var shown = M().queue(state.records, state.queue);
      download("crestline-enquiries-" + stamp + ".csv", F().enquiryCsv(shown));
      U().toast(els.toast, "ok", "Exported " + shown.length + " of " + state.records.length +
        " enquiries as " + stamp + ". The whole queue is what the filters are not holding back.");
      return;
    }
    var listings = V().filterProps(state.props, state.register);
    download("crestline-register-" + stamp + ".csv", F().propertyCsv(listings));
    U().toast(els.toast, "ok", "Exported " + listings.length + " of " + state.props.length + " listings as " +
      stamp + ".");
  }

  /* --- dialog ------------------------------------------------------------- */

  /* One dialog node for the whole desk. The callback runs after the dialog has
     closed, so the page behind it is interactive again before anything is written. */
  function confirm(opts, then) {
    var result = U().confirmDialog(els.dialog, opts);
    if (!result || typeof result.then !== "function") { then(false); return; }
    result.then(then);
  }

  /* --- events ------------------------------------------------------------- */

  var ACTIONS = {
    "open-rail": function () { openRail(true); },
    "close-rail": function () { openRail(false); },
    "new-enquiry": function () { go("new-enquiry"); },
    "new-property": function () { go("new-property"); },
    "ask-reset": function () { askReset(); },
    "ask-delete-enquiry": function (node) { askDeleteEnquiry(node.getAttribute("data-ref")); },
    "ask-delete-property": function (node) { askDeleteProperty(node.getAttribute("data-ref")); },
    "set-status": function (node) { setStatus(node.getAttribute("data-ref"), node.getAttribute("data-value")); },
    "set-prop-status": function (node) { setPropStatus(node.getAttribute("data-ref"), node.getAttribute("data-value")); },
    "clear-queue": function () { state.queue = Object.assign({}, QUEUE_FILTERS); render(); },
    "clear-register": function () {
      var view = state.register.view;
      state.register = Object.assign({}, REGISTER_FILTERS, { view: view });
      render();
    },
    "toggle-register-view": function () {
      state.register.view = state.register.view === "cards" ? "table" : "cards";
      render();
    },
    "export-queue": function () { exportCsv("queue"); },
    "export-register": function () { exportCsv("register"); }
  };

  /* The three save buttons are type=submit inside their form, so they are handled
     by the submit event below and deliberately absent from ACTIONS: one control,
     one path. */
  var SUBMITS = {
    "new-enquiry": saveEnquiry,
    property: saveProperty,
    note: saveNote
  };

  function applyFilter(name, value) {
    var map = FILTERS[name];
    if (!map) { return false; }
    state[map[0]][map[1]] = value;
    return true;
  }

  function onClick(ev) {
    var target = ev.target.closest ? ev.target : null;
    if (!target) { return; }
    var chip = target.closest("[data-filter][data-value]");
    if (chip && applyFilter(chip.getAttribute("data-filter"), chip.getAttribute("data-value"))) {
      ev.preventDefault();
      render();
      return;
    }
    var node = target.closest("[data-action]");
    if (!node) { return; }
    var name = node.getAttribute("data-action");
    if (!ACTIONS[name]) { return; }
    ev.preventDefault();
    ACTIONS[name](node);
  }

  function onSubmit(ev) {
    var form = ev.target;
    if (!form || !form.getAttribute) { return; }
    var kind = form.getAttribute("data-form");
    if (!kind) { return; }
    ev.preventDefault();
    var run = SUBMITS[kind];
    if (run) { run(form); return; }
    /* The two filter bars have no save step: their controls apply as they change,
       so a submit only has to stop the page reloading. */
    clearErrors(form);
  }

  function onFilterInput(ev) {
    var node = ev.target.closest ? ev.target.closest("[data-filter]") : null;
    if (!node || node.hasAttribute("data-value")) { return; }
    if (!applyFilter(node.getAttribute("data-filter"), node.value)) { return; }
    /* Selects answer with change and apply at once; a text field would rebuild the
       whole page on every keystroke, so it waits for a pause in the typing. */
    if (ev.type === "input") {
      if (filterTimer) { clearTimeout(filterTimer); }
      filterTimer = setTimeout(function () { filterTimer = null; render(); }, 140);
      return;
    }
    render();
  }

  function onKey(ev) {
    if (ev.key !== "Escape") { return; }
    if (!els.rail.classList.contains("is-open")) { return; }
    openRail(false);
    if (els.menu) { els.menu.focus(); }
  }

  /* --- the rail on a phone ------------------------------------------------ */

  /* The drawer belongs to the narrow layout, and the narrow layout is declared in
     app.css rather than here. Asking the menu button whether the stylesheet has
     laid it out is what keeps the two from disagreeing: this function used to open
     the rail at any width, so a call above the breakpoint un-hid a fixed, full-page
     scrim over a rail that was already on screen. Measuring the button instead of
     re-typing the pixel figure means there is still one breakpoint in the product. */
  function drawerMode() {
    if (!els.menu || typeof window === "undefined" || !window.getComputedStyle) { return false; }
    return window.getComputedStyle(els.menu).display !== "none";
  }

  function openRail(open) {
    var want = open && drawerMode();
    els.rail.classList.toggle("is-open", want);
    els.scrim.hidden = !want;
    if (els.menu) { els.menu.setAttribute("aria-expanded", want ? "true" : "false"); }
    if (want) {
      var close = els.rail.querySelector(".rail__close");
      if (close) { close.focus(); }
    }
  }

  function closeRail() {
    if (els.rail.classList.contains("is-open")) { openRail(false); }
  }

  /* The scrim is a real button rather than a div: it closes the drawer, so it has
     to be reachable and announce what it does. */
  function buildScrim() {
    var scrim = document.createElement("button");
    scrim.type = "button";
    scrim.className = "rail-scrim";
    scrim.setAttribute("aria-label", "Close the desk navigation");
    scrim.hidden = true;
    scrim.addEventListener("click", function () {
      openRail(false);
      if (els.menu) { els.menu.focus(); }
    });
    els.shell.appendChild(scrim);
    els.scrim = scrim;
  }

  /* --- boot --------------------------------------------------------------- */

  function start() {
    els.view = id("view");
    els.kicker = id("view-kicker");
    els.title = id("view-title");
    els.clock = id("view-clock");
    els.rail = id("rail");
    els.links = id("rail-links");
    els.railStore = id("rail-store");
    els.foot = id("foot-count");
    els.toast = id("toast-region");
    els.dialog = id("desk-dialog");
    els.shell = document.querySelector(".desk__shell");
    els.menu = document.querySelector(".bar__menu");
    if (!els.view || !els.rail || !els.shell) { return false; }

    storage = S().resolve(typeof localStorage !== "undefined" ? localStorage : null);
    var seed = S().ensureSeeded(storage, Date.now());
    S().syncActivity(storage);

    buildScrim();
    if (!location.hash) { location.hash = "#/dashboard"; }

    document.addEventListener("click", onClick);
    document.addEventListener("submit", onSubmit);
    document.addEventListener("input", onFilterInput);
    document.addEventListener("change", onFilterInput);
    document.addEventListener("keydown", onKey);
    window.addEventListener("hashchange", function () {
      closeRail();
      render({ top: true, keepFocus: false });
    });

    render({ top: true, keepFocus: false });

    if (!storage) {
      U().toast(els.toast, "bad", "This browser gives the desk nowhere to store records, so nothing written here " +
        "survives a reload.");
    } else if (seed.problem) {
      U().toast(els.toast, "bad", "Demo records could not be prepared: " + seed.problem + ".");
    } else if (seed.seeded) {
      U().toast(els.toast, "ok", "Demo queue written for this browser: " + seed.records + " enquiries" +
        (seed.reissued ? ", " + seed.reissued + " references re-issued around existing records" : "") + ".");
    }

    /* The header time is the only thing that moves by itself. Figures are
       recomputed on the next redraw, and a redraw happens on every navigation,
       mutation and filter change; re-rendering the whole desk on a timer would
       reset a reader's place in a long table for nothing. When the clock is
       pinned by ?now= there is nothing to redraw, so the timer is never
       started. */
    if (!/[?&]now=\d+/.test(location.search)) {
      clockTimer = setInterval(function () {
        state.now = frozenNow();
        paintClock();
      }, 30000);
    }
    return true;
  }

  function stop() {
    if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
    if (filterTimer) { clearTimeout(filterTimer); filterTimer = null; }
  }

  return {
    QUEUE_FILTERS: QUEUE_FILTERS,
    REGISTER_FILTERS: REGISTER_FILTERS,
    FILTERS: FILTERS,
    VIEWS: VIEWS,
    ACTIONS: ACTIONS,
    SUBMITS: SUBMITS,
    parseHash: parseHash,
    unknownView: unknownView,
    applyFilter: applyFilter,
    go: go,
    read: read,
    render: render,
    openRail: openRail,
    download: download,
    start: start,
    stop: stop,
    state: function () { return state; },
    storage: function () { return storage; }
  };
})();

if (typeof window !== "undefined") { window.CRESTLINE_OPS_APP = CRESTLINE_OPS_APP; }
if (typeof module !== "undefined" && module.exports) { module.exports = CRESTLINE_OPS_APP; }

/* The page boots itself: index.html loads this last of ten deferred scripts, and a
   deferred script runs after the markup is parsed, so the elements start() needs are
   already there. The readyState branch is for the case where a later edit drops the
   defer attribute and this file runs during parsing. Called through the export, not
   the inner name: this block is outside the closure, and the first version of it
   said start(), which threw ReferenceError and left the desk as five skeletons. */
if (typeof document !== "undefined" && typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      window.CRESTLINE_OPS_APP.start();
    }, { once: true });
  } else {
    window.CRESTLINE_OPS_APP.start();
  }
}
