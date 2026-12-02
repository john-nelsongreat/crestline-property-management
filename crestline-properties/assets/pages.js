/* ============================================================================
   Crestline Properties — page controllers
   ----------------------------------------------------------------------------
   One function per page, registered on window.CRESTLINE_PAGES. site.js boots,
   paints the shared chrome, and calls the function matching <body data-page>.
   The page functions themselves never run at load time: the record, the icon
   set and the manifest are separate scripts, and this file has to be readable
   by the harness before any of them has executed.

   Three rules this file keeps to:

   1. Nothing is hand-counted. Every number a reader can check ("14 listings",
      "15 areas", "available now") is computed from data/properties.js through
      CRESTLINE_CATALOGUE.derived / .facets, so the copy cannot rot when the
      catalogue changes.
   2. No control is inert. Every button and select in markup produced here has
      a listener attached in the same function that wrote it. Where a filter
      would match nothing, the option is disabled and labelled, not offered
      silently.
   3. No image without a manifest entry. Assets are only referenced through
      figure(), which checks the generated manifest, so a drawing that stopped
      being produced shows a stated gap instead of a broken-image icon.

   Escaping follows site.js: values from the record are business copy and are
   still passed through esc(), and the only person-supplied string that reaches
   a template here is the ?ref= read out of the URL.
   ========================================================================== */
(function () {
  "use strict";

  var CS, CAT, REC, MAN, FILES;

  var VIEW_NAME = {
    elevation: "Elevation drawing",
    summary: "Listing summary",
    position: "Price position in the market"
  };

  var SORT_LABELS = {
    featured: "Featured first",
    newest: "Newest listed",
    "price-asc": "Price, low to high",
    "price-desc": "Price, high to low",
    area: "Largest floor or plot area",
    location: "City, then area"
  };

  function bind() {
    CS = window.CS;
    CAT = window.CRESTLINE_CATALOGUE;
    REC = window.CRESTLINE;
    MAN = window.CRESTLINE_MANIFEST || { files: [], propertyViews: {} };
    FILES = {};
    (MAN.files || []).forEach(function (f) { FILES[f.path] = f; });
  }

  /* --- small DOM helpers --------------------------------------------------- */

  function el(sel, root) { return (root || document).querySelector(sel); }
  function all(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }
  function esc(s) { return CS.esc(s); }

  function plural(n, one, many) { return n === 1 ? one : many; }

  /* A "from" figure means something different on each service: a naira floor, a
     percentage of the rent, or nothing at all because it is carried by the
     management fee. The basis is a record field, asserted at build time, so the
     copy never has to guess — printing "from ₦10" for an agency fee would be a
     worse lie than printing nothing. */
  function servicePrice(s) {
    var fig;
    if (s.fromBasis === "included") { fig = esc(s.cadence); }
    else if (s.fromBasis === "percent") { fig = "from <strong>" + s.from + "%</strong>, " + esc(s.cadence); }
    else { fig = "from <strong>" + esc(CAT.money(s.from)) + "</strong>, " + esc(s.cadence); }
    return esc(s.unit) + " · " + fig;
  }

  /* Deep links into the contact form have to name a service exactly as the
     record spells it, or the prefill silently does nothing. */
  function serviceTitle(slug) {
    for (var i = 0; i < REC.services.length; i++) {
      if (REC.services[i].slug === slug) { return REC.services[i].title; }
    }
    return null;
  }

  /* Only return a path the manifest actually lists. */
  function figure(ref, kind) {
    var path = "assets/properties/" + ref + (kind === "elevation" ? "" : "-" + kind) + ".svg";
    return FILES[path] ? path : null;
  }

  function viewsFor(ref) {
    var declared = (MAN.propertyViews && MAN.propertyViews[ref]) || [];
    return declared.filter(function (v) { return !!figure(ref, v); });
  }

  function altFor(prop, kind) {
    if (kind === "summary") {
      return "Listing summary sheet for " + prop.ref + ": price, type, location, area, title and status.";
    }
    if (kind === "position") {
      return "Bar chart comparing the advertised price of " + prop.ref +
        " with comparable listings of the same kind in the catalogue.";
    }
    return CS.altText(prop);
  }

  function captionFor(prop, kind) {
    if (kind === "summary") {
      return "Every figure on this sheet is read from the listing record for " + prop.ref + ".";
    }
    if (kind === "position") {
      return "Computed from the live catalogue: same kind of listing, nearest comparable group, median marked.";
    }
    return "Authored from the record's storey, bay, roof and setting values, not photographed.";
  }

  /* --- the filter bar ------------------------------------------------------ */

  /* Labels come from data-label so a re-render never rebuilds a string out of
     whatever the last render wrote into textContent. */
  function rememberLabels(sel) {
    if (sel.__labels) { return; }
    sel.__labels = {};
    all("option", sel).forEach(function (o) {
      sel.__labels[o.value] = o.getAttribute("data-label") || o.textContent;
    });
  }

  /* Disable-and-count: a reader can see the option exists and that it is empty
     today, which is truer than deleting it from under them. */
  function reconcile(sel, field) {
    rememberLabels(sel);
    var counts = {};
    CAT.facets(REC.properties, field).forEach(function (row) { counts[row.value] = row.count; });
    all("option", sel).forEach(function (o) {
      var base = sel.__labels[o.value];
      if (!o.value) { o.textContent = base; return; }
      var n = counts[o.value] || 0;
      o.textContent = base + " (" + n + ")";
      o.disabled = n === 0;
    });
  }

  function bandCounts() {
    var out = {};
    CAT.PRICE_BANDS.forEach(function (g) {
      g.bands.forEach(function (b) {
        out[b.value] = REC.properties.filter(function (p) {
          if (p.purpose !== g.purpose) { return false; }
          if (b.min !== null && p.price < b.min) { return false; }
          if (b.max !== null && p.price >= b.max) { return false; }
          return true;
        }).length;
      });
    });
    return out;
  }

  function reconcileBands(sel) {
    rememberLabels(sel);
    var counts = bandCounts();
    all("option", sel).forEach(function (o) {
      var base = sel.__labels[o.value];
      if (!o.value) { o.textContent = base; return; }
      var n = counts[o.value] || 0;
      o.textContent = base + " (" + n + ")";
      o.disabled = n === 0;
    });
    all("optgroup", sel).forEach(function (g) {
      g.disabled = all("option", g).every(function (o) { return o.disabled; });
    });
  }

  function readFilters(form) {
    var f = {};
    for (var k in CAT.EMPTY_FILTERS) { f[k] = CAT.EMPTY_FILTERS[k]; }
    all("[data-filter]", form).forEach(function (input) {
      var key = input.getAttribute("data-filter");
      f[key] = (input.value || "").trim();
    });
    if (f.band && !CAT.findBand(f.band)) { f.band = ""; }
    if (!CAT.SORTS[f.sort]) { f.sort = "featured"; }
    return f;
  }

  function writeFilters(form, f) {
    all("[data-filter]", form).forEach(function (input) {
      input.value = f[input.getAttribute("data-filter")] || "";
    });
  }

  var CHIP_LABELS = {
    q: "Search", city: "City", purpose: "Purpose", type: "Type",
    status: "Status", band: "Price", sort: "Sort"
  };

  function chipHTML(f) {
    var chips = [];
    ["q", "city", "purpose", "type", "status", "band", "sort"].forEach(function (key) {
      if (!f[key] || f[key] === CAT.EMPTY_FILTERS[key]) { return; }
      var text;
      if (key === "band") {
        var hit = CAT.findBand(f.band);
        if (!hit) { return; }
        text = hit.band.label;
      } else if (key === "sort") {
        text = SORT_LABELS[f.sort] || f.sort;
      } else {
        text = f[key];
      }
      chips.push('<span class="filter-tag">' +
        "<span>" + esc(CHIP_LABELS[key]) + ": " + esc(text) + "</span>" +
        '<button type="button" data-clear="' + esc(key) + '" ' +
        'aria-label="Remove the ' + esc(CHIP_LABELS[key].toLowerCase()) + ' filter">' +
        CS.icon("close") + "</button></span>");
    });
    return chips.join("");
  }

  /* --- listings ------------------------------------------------------------ */

  function resultsHTML(list, f) {
    if (!list.length) {
      return CS.emptyState(
        "No listing matches all of those filters",
        "The catalogue holds " + REC.properties.length + " published listings. Loosen one filter — " +
        "the price band and the purpose are the pair most often set against each other.",
        '<p class="link-row">' +
        '<button class="btn btn--sm" type="button" data-clear="all">Clear every filter</button>' +
        '<a class="btn btn--sm btn--ghost" href="properties.html?purpose=' +
          encodeURIComponent("For sale") + '">See what is for sale</a>' +
        '<a class="btn btn--sm btn--quiet" href="contact.html?service=' +
          encodeURIComponent(serviceTitle("sales")) + '">Tell us what you are looking for</a>' +
        "</p>");
    }
    return list.map(CS.cardHTML).join("");
  }

  function propertiesPage() {
    var form = el("#filter-form");
    var grid = el("#results-grid");
    var bar = el("#results-bar");
    if (!form || !grid || !bar) { return; }
    var state = CAT.parseQuery(location.search);

    function paint() {
      all("[data-filter]", form).forEach(function (input) {
        var key = input.getAttribute("data-filter");
        if (key === "band") { reconcileBands(input); }
        else if (key !== "q" && key !== "sort") { reconcile(input, key); }
        else if (key === "sort") { rememberLabels(input); }
      });
      writeFilters(form, state);

      var list = CAT.sortList(CAT.applyFilters(REC.properties, state), state.sort);
      var mixed = CAT.mixedBasis(list);
      var priced = state.sort === "price-asc" || state.sort === "price-desc";

      bar.innerHTML =
        '<p class="results-bar__count" role="status">' + list.length + " " +
          plural(list.length, "listing", "listings") + " shown" +
          (state.q ? ' for "' + esc(state.q) + '"' : "") + "</p>" +
        '<div class="active-filters">' +
          (chipHTML(state)
            ? '<span class="active-filters__label">Filtered by</span>' + chipHTML(state) +
              '<button class="btn btn--sm btn--quiet" type="button" data-clear="all">Clear</button>'
            : '<span class="active-filters__label">All published listings</span>') +
        "</div>" +
        (priced && mixed
          ? '<p class="notice notice--info" style="width:100%">' + CS.icon("info") +
            "<span>These results mix sale, rental and short-stay listings, so the price order compares an " +
            "asking price with an annual rent and a nightly rate. Pick a purpose, or a price band, to sort " +
            "within one basis.</span></p>"
          : "");
      CS.mountIcons(bar);

      grid.innerHTML = resultsHTML(list, state);
      CS.mountIcons(grid);
      wireGridActions(grid);

      /* bar is rewritten every paint, so its chip handlers have to be attached
         every paint too — attaching once at setup would leave every remove
         button on screen inert. */
      wireGridActions(bar);
      var link = el("[data-copy-link]");
      if (link) { link.disabled = CAT.serialiseQuery(state) === ""; }
    }

    function wireGridActions(root) {
      all("[data-clear]", root).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var key = btn.getAttribute("data-clear");
          if (key === "all") { state = CAT.parseQuery(""); }
          else { state[key] = CAT.EMPTY_FILTERS[key]; }
          sync();
        });
      });
    }

    function sync(push) {
      var qs = CAT.serialiseQuery(state);
      /* Firefox refuses history writes on file:// URLs. The page state is
         already correct, so a failed write only costs the address bar. */
      if (push !== false) {
        try { history.replaceState(null, "", location.pathname + qs); } catch (e) { /* address bar only */ }
      }
      paint();
    }

    all("[data-filter]", form).forEach(function (input) {
      var evt = input.tagName === "INPUT" ? "input" : "change";
      input.addEventListener(evt, function () {
        state = readFilters(form);
        sync();
      });
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      state = readFilters(form);
      sync();
      var target = el("#results");
      if (target) { target.scrollIntoView({ block: "start" }); }
    });
    var reset = el("[data-reset-form]");
    on(reset, "click", function () {
      state = CAT.parseQuery("");
      sync();
      var first = el("[data-filter]", form);
      if (first) { first.focus(); }
    });

    on(window, "popstate", function () {
      state = CAT.parseQuery(location.search);
      paint();
    });

    var copy = el("[data-copy-link]");
    if (copy) {
      copy.addEventListener("click", function () {
        var url = location.href.split("?")[0] + CAT.serialiseQuery(state);
        if (!navigator.clipboard || !navigator.clipboard.writeText) {
          CS.toast("This browser exposes no clipboard write from a local file.", "warn");
          return;
        }
        navigator.clipboard.writeText(url).then(function () {
          CS.toast("Link to these results copied.");
        }, function () {
          CS.toast("This browser would not write to the clipboard.", "warn");
        });
      });
    }

    paint();
  }

  function on(node, evt, fn) { if (node) { node.addEventListener(evt, fn); } }

  /* --- home ---------------------------------------------------------------- */

  function quicksearch() {
    var form = el("#quicksearch");
    if (!form) { return; }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var f = CAT.parseQuery("");
      f.q = (el("#qs-q").value || "").trim();
      f.purpose = el("#qs-purpose").value || "";
      f.band = el("#qs-band").value || "";
      if (f.band && !CAT.findBand(f.band)) { f.band = ""; }
      /* A band already implies its purpose; asking for both is redundant and
         can contradict itself, so the band wins. */
      if (f.band) { f.purpose = CAT.findBand(f.band).purpose; }
      location.href = "properties.html" + CAT.serialiseQuery(f);
    });
    var bandSel = el("#qs-band");
    var purposeSel = el("#qs-purpose");
    on(bandSel, "change", function () {
      var hit = CAT.findBand(bandSel.value);
      if (hit) { purposeSel.value = hit.purpose; }
    });
  }

  function statsHTML(d) {
    var cities = Object.keys(d.byCity).sort();
    return [
      { v: String(d.total), k: "listings published in the register" },
      { v: String(d.areaCount), k: "distinct areas covered" },
      { v: String(cities.length), k: plural(cities.length, "city", "cities") + ": " + cities.join(", ") },
      { v: String(d.available), k: "available for viewing or immediate offer" }
    ].map(function (s) {
      return '<div class="stat"><p class="stat__v">' + esc(s.v) + "</p>" +
        '<p class="stat__k">' + esc(s.k) + "</p></div>";
    }).join("");
  }

  function serviceCard(s) {
    return '<article class="card"><div class="card__body">' +
      '<div class="svc"><span class="svc__icon">' + CS.icon(s.icon) + "</span>" +
      "<div><h3>" + esc(s.title) + "</h3>" +
      '<p style="margin-bottom:var(--s-3)">' + esc(s.summary) + "</p>" +
      '<p class="svc__price">' + servicePrice(s) + "</p>" +
      '<p class="link-row" style="margin-top:var(--s-4)">' +
        '<a class="btn btn--sm btn--ghost" href="services.html#' + esc(s.slug) + '">What it covers</a>' +
        '<a class="btn btn--sm btn--quiet" href="contact.html?service=' + esc(encodeURIComponent(s.title)) +
          '">Request it</a>' +
      "</div></div></div></div></article>";
  }

  function homePage() {
    quicksearch();

    var d = CAT.derived(REC.properties);
    var featured = REC.properties.filter(function (p) { return p.featured; });
    var grid = el("#featured-grid");
    if (grid) {
      if (featured.length) { CS.renderCards(featured, grid); }
      else {
        grid.innerHTML = CS.emptyState("Nothing is featured this week",
          "Every listing is still on the register.",
          '<a class="btn btn--sm" href="properties.html">Open the register</a>');
        CS.mountIcons(grid);
      }
    }

    var stats = el("#home-stats");
    if (stats) { stats.innerHTML = statsHTML(d); }

    var svc = el("#home-services");
    if (svc) { svc.innerHTML = REC.services.map(serviceCard).join(""); CS.mountIcons(svc); }

    var areas = el("#home-areas");
    if (areas) {
      var rows = Object.keys(d.areas).map(function (k) { return { name: k, n: d.areas[k] }; })
        .sort(function (a, b) { return b.n - a.n || (a.name < b.name ? -1 : 1); })
        .slice(0, 12);
      areas.innerHTML = rows.map(function (r) {
        var area = r.name.split(" — ")[0];
        var city = r.name.split(" — ")[1];
        return '<a class="chip" href="properties.html?' +
          "q=" + encodeURIComponent(area) + "&city=" + encodeURIComponent(city) + '">' +
          esc(area) + " <span class=\"muted\">· " + esc(city) + " · " + r.n + "</span></a>";
      }).join("");
    }

    var offices = el("#home-offices");
    if (offices) {
      offices.innerHTML = REC.offices.map(function (o) {
        var n = d.byCity[o.city] || 0;
        return '<article class="card card--flat rule-card"><div class="card__body" style="padding-left:0">' +
          '<p class="kicker">' + esc(o.role) + "</p>" +
          "<h3>" + esc(o.city) + "</h3>" +
          '<div class="office__meta"><p>' + esc(o.address) + "</p>" +
          '<p><a href="tel:' + esc(o.phone.replace(/\s/g, "")) + '">' + esc(o.phone) + "</a></p>" +
          "<p>" + n + " " + plural(n, "listing", "listings") + " in this city</p></div>" +
          "</div></article>";
      }).join("");
    }
  }

  /* --- property detail ----------------------------------------------------- */

  function factsHTML(p) {
    var rows = [
      { k: "Purpose", v: p.purpose },
      { k: "Type", v: p.type },
      { k: "Location", v: p.area + ", " + p.city },
      { k: p.type === "Land" ? "Plot size" : "Floor area", v: CAT.group(p.sqm) + " m²" }
    ];
    if (p.type === "Duplex" || p.type === "Apartment" || p.type === "Studio") {
      /* beds is 0 here because a studio is one self-contained room, not because
         the figure is missing — so the row says which. */
      rows.push({ k: "Bedrooms", v: p.beds ? String(p.beds) : "Self-contained" });
      rows.push({ k: "Bathrooms", v: String(p.baths) });
    }
    if (p.type !== "Land" && p.yearBuilt) { rows.push({ k: "Built", v: String(p.yearBuilt) }); }
    rows.push({ k: "Status", v: p.status });
    rows.push({ k: "Listed", v: p.dayListed });
    return rows.map(function (r) {
      return '<div class="fact"><p class="fact__k">' + esc(r.k) + "</p>" +
        '<p class="fact__v">' + esc(r.v) + "</p></div>";
    }).join("");
  }

  function scheduleHTML(p) {
    var fp = CAT.firstPayment(p);
    if (!fp) {
      return '<p class="small muted">' + esc(p.priceNote) + "</p>";
    }
    return '<dl class="price-summary">' + fp.rows.map(function (r) {
      return '<div class="price-summary__row' + (r.total ? " price-summary__total" : "") + '">' +
        "<dt>" + esc(r.k) + "</dt><dd>" + esc(CAT.money(r.v)) + "</dd></div>";
    }).join("") + "</dl>" +
      '<p class="hint">Rent ' + esc(CAT.basis(p.purpose).unit || "as advertised") +
      ". Refundable caution fee of " + esc(CAT.money(fp.refundable)) + " is held against damage.</p>" +
      '<p class="small muted" style="margin-top:var(--s-3)">' + esc(p.priceNote) + "</p>";
  }

  function galleryHTML(p) {
    var views = viewsFor(p.ref);
    if (!views.length) {
      return CS.emptyState("No drawing for this listing",
        "The asset manifest has no image recorded for " + p.ref + ". Regenerate with python tools/make-assets.py.",
        '<a class="btn btn--sm" href="properties.html">Back to the register</a>');
    }
    var main = figure(p.ref, views[0]);
    var thumbs = views.map(function (v, i) {
      return '<button class="thumb" type="button" aria-pressed="' + (i === 0 ? "true" : "false") + '" ' +
        'data-view="' + esc(v) + '" data-src="' + esc(figure(p.ref, v)) + '" ' +
        'aria-label="Show ' + esc(VIEW_NAME[v].toLowerCase()) + '">' +
        '<img src="' + esc(figure(p.ref, v)) + '" width="1200" height="900" alt="" ' +
        (i === 0 ? "" : 'loading="lazy" ') + "></button>";
    }).join("");
    return '<div class="gallery">' +
      '<figure class="gallery__main"><img id="gallery-main" src="' + esc(main) + '" width="1200" height="900" ' +
        'alt="' + esc(altFor(p, views[0])) + '"></figure>' +
      '<p class="hint" id="gallery-status" hidden>Loading this drawing…</p>' +
      '<p class="small muted" id="gallery-caption">' + esc(VIEW_NAME[views[0]]) + " — " +
        esc(captionFor(p, views[0])) + "</p>" +
      (views.length > 1 ? '<div class="gallery__thumbs">' + thumbs + "</div>" : "") +
      "</div>";
  }

  function wireGallery(p) {
    var status = el("#gallery-status");
    var caption = el("#gallery-caption");
    var main = el("#gallery-main");
    var kind = viewsFor(p.ref)[0];

    function loaded() {
      status.hidden = true;
    }
    /* A cached figure fires no load event, so completion is checked directly
       after the source is swapped as well. */
    on(main, "load", loaded);
    on(main, "error", function () {
      status.hidden = false;
      status.textContent = "That drawing did not load. The file is listed in the manifest, so this is a read failure, not a missing asset.";
      CS.toast("The image for this view could not be loaded.", "bad");
    });

    all(".thumb").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var next = btn.getAttribute("data-view");
        if (next === kind) { return; }
        kind = next;
        all(".thumb").forEach(function (b) {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        caption.textContent = VIEW_NAME[kind] + " — " + captionFor(p, kind);
        main.setAttribute("alt", altFor(p, kind));
        status.hidden = false;
        status.textContent = "Loading this drawing…";
        main.src = btn.getAttribute("data-src");
        if (main.complete && main.naturalWidth > 0) { loaded(); }
      });
    });
  }

  function consultantHTML(p) {
    var c = REC.consultants.filter(function (x) { return x.code === p.consultant; })[0];
    if (!c) {
      return '<p class="small muted">The listing record for ' + esc(p.ref) +
        " names a consultant code that is not in the register, so no contact can be shown.</p>";
    }
    var initials = c.name.split(" ").map(function (w) { return w.charAt(0); }).join("");
    return '<div class="consultant">' +
      '<span class="avatar" aria-hidden="true">' + esc(initials) + "</span>" +
      '<div class="consultant__who">' +
        '<p style="margin:0"><strong>' + esc(c.name) + "</strong></p>" +
        '<p class="small muted" style="margin:0">' + esc(c.role) + " · " + esc(c.city) + "</p>" +
        '<p class="person__line">' + CS.icon("phone") +
          '<a href="tel:' + esc(c.phone.replace(/\s/g, "")) + '">' + esc(c.phone) + "</a>" +
          '<span class="ref-chip">ext ' + esc(c.ext) + "</span></p>" +
      "</div></div>";
  }

  /* Both trailing sections need a resolved record. They start hidden in the
     markup and are revealed together, so a bad reference never leaves an empty
     enquiry form on screen. */
  function revealDownstream(show) {
    ["#enquiry", "#similar"].forEach(function (sel) {
      var node = el(sel);
      if (node) { node.hidden = !show; }
    });
  }

  function propertyPage() {
    var ref = (new URLSearchParams(location.search).get("ref") || "").trim();
    var slot = el("#property");
    if (!slot) { return; }
    revealDownstream(false);

    if (!ref) {
      slot.innerHTML = CS.emptyState("No listing was asked for",
        "This page shows one listing at a time and needs a reference such as CRS-L-101.",
        '<a class="btn btn--sm" href="properties.html">Open the register</a>');
      CS.mountIcons(slot);
      return;
    }
    var p = CAT.find(REC.properties, ref);
    if (!p) {
      slot.innerHTML = CS.emptyState("Nothing is registered under " + ref,
        "The reference may have been mistyped, or the listing may have been withdrawn from the register.",
        '<p class="link-row"><a class="btn btn--sm" href="properties.html">Search the register</a>' +
        '<a class="btn btn--sm btn--ghost" href="contact.html?service=' +
          encodeURIComponent(serviceTitle("sales")) + '">Ask us to source it</a></p>');
      CS.mountIcons(slot);
      return;
    }

    document.title = p.title + " | " + REC.brand.name;
    var label = CAT.priceLabel(p);

    slot.innerHTML =
      '<div class="detail__grid">' +
        "<div>" +
          '<nav class="crumbs" aria-label="Breadcrumb">' +
            '<a href="index.html">Home</a>' + CS.icon("chevron-right") +
            '<a href="properties.html">Register</a>' + CS.icon("chevron-right") +
            '<a href="properties.html?city=' + encodeURIComponent(p.city) + '">' + esc(p.city) + "</a>" +
            CS.icon("chevron-right") + "<span>" + esc(p.ref) + "</span>" +
          "</nav>" +
          '<div style="margin-top:var(--s-5)">' + galleryHTML(p) + "</div>" +
          '<h1 style="margin-top:var(--s-6)">' + esc(p.title) + "</h1>" +
          '<p class="detail__badges">' + CS.badgePair(p) + "</p>" +
          '<p class="lead">' + esc(p.description) + "</p>" +
          '<div class="facts" style="margin-top:var(--s-6)">' + factsHTML(p) + "</div>" +
          '<h2 style="margin-top:var(--s-7)">The property</h2>' +
          '<ul class="taglist">' + p.features.map(function (feat) {
            return "<li>" + CS.icon("check") + "<span>" + esc(feat) + "</span></li>";
          }).join("") + "</ul>" +
          '<h2 style="margin-top:var(--s-7)">Title and documents</h2>' +
          "<p>" + esc(p.title_doc) + ". " + esc(p.priceNote) + "</p>" +
          (p.serviceCharge
            ? "<p>Service charge: " + esc(CAT.money(p.serviceCharge)) + " a year, billed with the rent and " +
              "reconciled annually against the agreed budget.</p>"
            : "<p>No separate service charge is carried by this listing.</p>") +
        "</div>" +
        "<aside class='aside'>" +
          '<div class="card card--edge"><div class="card__body">' +
            '<p class="kicker">' + esc(label.phrase) + "</p>" +
            '<p style="font-family:var(--font-display);font-size:var(--fs-h2);color:var(--ink);margin:0">' +
              esc(label.full) + "</p>" +
            '<div style="margin-top:var(--s-5)">' + scheduleHTML(p) + "</div>" +
          "</div></div>" +
          '<div class="card"><div class="card__body">' +
            '<p class="kicker">Handling this listing</p>' + consultantHTML(p) +
          "</div></div>" +
          '<div class="card"><div class="card__body">' +
            '<p class="kicker">Ask about ' + esc(p.ref) + "</p>" +
            '<p class="small">The form below logs an enquiry against this reference. It is validated as you ' +
            "submit it and held so the desk can pick it up.</p>" +
            '<p style="margin:0"><a class="btn btn--brass btn--block" href="#enquiry">Open the enquiry form</a></p>' +
          "</div></div>" +
        "</aside>" +
      "</div>";

    /* The enquiry form and the comparables grid are static markup in the page.
       They start hidden, because neither means anything without a resolved
       record, and this is the only place that reveals them. A mistyped ?ref=
       therefore leaves a stated gap rather than an empty form. */
    el("#enquiry-area").textContent = p.area;
    el("#aside-ref").textContent = p.ref;
    el('[name="ref"]').value = p.ref;
    revealDownstream(true);

    CS.mountIcons(slot);
    wireGallery(p);

    var sim = CAT.similar(REC.properties, p, 3);
    CS.renderCards(sim, el("#similar-grid"));

    CS.wireForm(el("#property-enquiry"), "propertyEnquiry", {
      receipt: "#enquiry-receipt",
      desk: function () {
        return p.purpose === "For sale" ? "sales desk"
          : p.purpose === "Shortlet" ? "short-stay desk" : "lettings desk";
      },
      next: [
        "A consultant from the " + (p.purpose === "For sale" ? "sales" : "lettings") +
          " desk takes the enquiry against " + p.ref + ".",
        "You get a call back within one working day of receipt, on the number given.",
        "The viewing is confirmed in writing with the gate address and the time.",
        "Price, title position and every fee are stated before any payment is requested."
      ],
      finePrint: "Enquiries are worked in the order received, Monday to Friday.",
      draftFrom: function (clean) {
        return {
          name: clean.name, email: clean.email, phone: clean.phone,
          propertyRef: clean.ref, intent: clean.intent, viewingSlot: clean.when,
          message: clean.message, city: p.city,
          source: "website", page: "property.html?ref=" + p.ref
        };
      },
      prefillAfterReset: function (form) {
        var f = el('[name="ref"]', form);
        if (f) { f.value = p.ref; }
      }
    });
  }

  /* --- services ------------------------------------------------------------ */

  function servicesPage() {
    var list = el("#service-list");
    if (!list) { return; }
    list.innerHTML = REC.services.map(function (s) {
      return '<article class="card" id="' + esc(s.slug) + '"><div class="card__body card__body--loose">' +
        '<div class="svc"><span class="svc__icon">' + CS.icon(s.icon) + "</span><div>" +
          '<p class="kicker">Service</p><h2 style="margin-top:0">' + esc(s.title) + "</h2>" +
          "<p>" + esc(s.summary) + "</p>" +
          "<ul class=\"taglist\">" + s.bullets.map(function (b) {
            return "<li>" + CS.icon("check") + "<span>" + esc(b) + "</span></li>";
          }).join("") + "</ul>" +
          '<p class="svc__price">' + servicePrice(s) + "</p>" +
          '<div class="link-row" style="margin-top:var(--s-5)">' +
            '<a class="btn btn--sm" href="contact.html?service=' + esc(encodeURIComponent(s.title)) + '">' +
              "Request a proposal</a>" +
            serviceListingLink(s) +
          "</div>" +
        "</div></div></div></article>";
    }).join("");
    CS.mountIcons(list);

    var faq = el("#policy-list");
    if (faq) {
      faq.innerHTML = REC.policies.map(function (q) {
        return "<div><h3>" + esc(q.q) + "</h3><p>" + esc(q.a) + "</p></div>";
      }).join("");
    }

    wireValuation();
  }

  function serviceListingLink(s) {
    if (/management|lettings/.test(s.slug)) {
      return '<a class="btn btn--sm btn--ghost" href="properties.html?purpose=' +
        encodeURIComponent("To rent") + '">See managed rentals</a>';
    }
    if (/sales/.test(s.slug)) {
      return '<a class="btn btn--sm btn--ghost" href="properties.html?purpose=' +
        encodeURIComponent("For sale") + '">See buy listings</a>';
    }
    if (/valuation/.test(s.slug)) {
      return '<a class="btn btn--sm btn--ghost" href="properties.html?sort=newest">Recent instructions</a>';
    }
    return '<a class="btn btn--sm btn--ghost" href="about.html">How the practice works</a>';
  }

  function wireValuation() {
    var form = el("#valuation-form");
    if (!form) { return; }
    CS.wireForm(form, "valuation", {
      receipt: "#valuation-receipt",
      desk: function () { return "valuation desk"; },
      next: [
        "The address and type are checked against recent completions in that area.",
        "A written range arrives with the comparables used, not a single invented figure.",
        "If you instruct, the mandate names one consultant and one review date.",
        "Nothing is advertised until the title position is confirmed."
      ],
      finePrint: "Ranges are stated as ranges. A figure without comparables behind it is not a valuation.",
      draftFrom: function (clean) {
        var line = clean.area + " · " + clean.type + " · " + clean.purpose;
        return {
          name: clean.name, email: clean.email || null, phone: clean.phone,
          intent: "Instruction request", service: serviceTitle("valuation"),
          message: line + (clean.notes ? " — " + clean.notes : ""),
          source: "website", page: "services.html#valuation"
        };
      }
    });
  }

  /* --- about --------------------------------------------------------------- */

  function monthKey(iso) {
    var parts = iso.split("-");
    var names = ["January", "February", "March", "April", "May", "June", "July",
      "August", "September", "October", "November", "December"];
    return { sort: iso.slice(0, 7), label: names[Number(parts[1]) - 1] + " " + parts[0] };
  }

  function aboutPage() {
    var d = CAT.derived(REC.properties);
    var stats = el("#about-stats");
    if (stats) { stats.innerHTML = statsHTML(d); }

    var offices = el("#about-offices");
    if (offices) {
      offices.innerHTML = REC.offices.map(function (o) {
        var n = d.byCity[o.city] || 0;
        return '<article class="card"><div class="card__body">' +
          '<p class="kicker">' + esc(o.role) + "</p><h3>" + esc(o.city) + "</h3>" +
          '<div class="office__meta"><p>' + esc(o.address) + "</p>" +
          '<p><a href="tel:' + esc(o.phone.replace(/\s/g, "")) + '">' + esc(o.phone) + "</a></p>" +
          "<p>" + n + " " + plural(n, "listing", "listings") + " on the register</p></div>" +
          '<p style="margin-top:var(--s-4)"><a class="btn btn--sm btn--ghost" href="contact.html?city=' +
            esc(encodeURIComponent(o.city)) + '">Write to this office</a></p>' +
          "</div></article>";
      }).join("");
    }

    var people = el("#about-people");
    if (people) {
      people.innerHTML = REC.consultants.map(function (c) {
        var owned = REC.properties.filter(function (p) { return p.consultant === c.code; });
        var initials = c.name.split(" ").map(function (w) { return w.charAt(0); }).join("");
        return '<article class="person"><span class="avatar" aria-hidden="true">' + esc(initials) + "</span>" +
          '<div class="person__body"><h3 style="margin-bottom:2px">' + esc(c.name) + "</h3>" +
          '<p class="person__role">' + esc(c.role) + " · " + esc(c.city) + "</p>" +
          '<p class="person__line">' + CS.icon("phone") +
            '<a href="tel:' + esc(c.phone.replace(/\s/g, "")) + '">' + esc(c.phone) + "</a>" +
            '<span class="ref-chip">ext ' + esc(c.ext) + "</span></p>" +
          '<p class="person__line">' + CS.icon("building") +
            (owned.length
              ? "Handling " + owned.length + " " + plural(owned.length, "listing", "listings") +
                " — " + owned.slice(0, 3).map(function (p) {
                    return '<a href="property.html?ref=' + esc(p.ref) + '">' + esc(p.ref) + "</a>";
                  }).join(", ")
              : "No listing currently attributed") + "</p>" +
          "</div></article>";
      }).join("");
      CS.mountIcons(people);
    }

    var tl = el("#about-timeline");
    if (tl) {
      var byMonth = {};
      REC.properties.forEach(function (p) {
        var m = monthKey(p.dayListed);
        byMonth[m.sort] = byMonth[m.sort] || { label: m.label, items: [] };
        byMonth[m.sort].items.push(p);
      });
      tl.innerHTML = Object.keys(byMonth).sort().reverse().map(function (k) {
        var g = byMonth[k];
        return "<li><p class=\"timeline__y\">" + esc(g.label) + "</p>" +
          "<p><strong>" + g.items.length + " " + plural(g.items.length, "listing", "listings") +
          " published</strong></p>" +
          '<p class="small muted">' + g.items.map(function (p) {
            return '<a href="property.html?ref=' + esc(p.ref) + '">' + esc(p.ref) + "</a> " +
              esc(p.area);
          }).join(" · ") + "</p></li>";
      }).join("");
    }
  }

  /* --- contact ------------------------------------------------------------- */

  function contactPage() {
    var params = new URLSearchParams(location.search);
    var form = el("#contact-form");
    var want = params.get("service");
    var city = params.get("city");

    var dirs = el("#contact-cards");
    if (dirs) {
      dirs.innerHTML = REC.offices.map(function (o) {
        return '<article class="card"><div class="card__body">' +
          '<p class="kicker">' + esc(o.role) + "</p><h3>" + esc(o.city) + "</h3>" +
          '<div class="office__meta"><p>' + esc(o.address) + "</p>" +
          '<p>' + CS.icon("phone") + '<a href="tel:' + esc(o.phone.replace(/\s/g, "")) + '">' +
            esc(o.phone) + "</a></p>" +
          "<p>" + CS.icon("clock") + esc(REC.brand.hours) + "</p></div>" +
          "</div></article>";
      }).join("");
      CS.mountIcons(dirs);
    }

    if (!form) { return; }
    /* Only name what the form really holds. A deep link can ask for a service the
       desk list does not carry, and a note claiming it was prefilled would be a
       promise the reader cannot see honoured. */
    var sel = el('[name="service"]', form);
    var gotService = "";
    if (sel && want) {
      all("option", sel).forEach(function (o) {
        if (o.value === want) { sel.value = want; gotService = want; }
      });
    }
    var citySel = el('[name="city"]', form);
    var gotCity = "";
    if (citySel && city) {
      all("option", citySel).forEach(function (o) {
        if (o.value === city) { citySel.value = city; gotCity = city; }
      });
    }
    if (gotService || gotCity) {
      /* The select is filled, not focused: stealing focus on load would move
         a keyboard reader away from the top of the page without warning. The
         note's own text node is targeted so the icon beside it survives. */
      var note = el("#prefill-note");
      var noteText = note ? el("[data-note-text]", note) : null;
      if (note && noteText) {
        noteText.textContent = "Prefilled from the page you came from" +
          (gotService ? ": " + gotService : "") + (gotCity ? ", " + gotCity + " office" : "") +
          ". Change it if that is not what you meant.";
        note.hidden = false;
      }
    }

    CS.wireForm(form, "generalEnquiry", {
      receipt: "#contact-receipt",
      desk: function (rec) { return rec.service || "general"; },
      next: [
        "The enquiry is logged with a reference you can quote if you call.",
        "It goes to the office you chose, not a shared inbox nobody owns.",
        "A named consultant replies within one working day of receipt.",
        "If it is an instruction, you get the scope and the fee in writing first."
      ],
      finePrint: "The desk works Monday to Friday 8:30 to 18:00 WAT, Saturday morning for viewings.",
      draftFrom: function (clean) {
        return {
          name: clean.name, email: clean.email, phone: clean.phone,
          city: clean.city, service: clean.service, budget: clean.budget,
          intent: "General enquiry", message: clean.message,
          source: "website", page: "contact.html"
        };
      }
    });
  }

  /* --- boot ---------------------------------------------------------------- */

  var PAGES = {
    home: homePage,
    properties: propertiesPage,
    property: propertyPage,
    services: servicesPage,
    about: aboutPage,
    contact: contactPage
  };

  function run(key) {
    bind();
    if (!CS.withRecord(function () { PAGES[key](); })) { return; }
  }

  Object.keys(PAGES).forEach(function (k) {
    window.CRESTLINE_PAGES = window.CRESTLINE_PAGES || {};
    window.CRESTLINE_PAGES[k] = function () { run(k); };
  });

  /* The retry path in site.js re-inserts data/properties.js and then fires
     this event; until it lands, the slots genuinely hold nothing, so they are
     filled with skeletons rather than left blank. A watchdog restores the
     failure notice because a <script> error is not observable from here. */
  document.addEventListener("click", function (e) {
    var btn = e.target.closest ? e.target.closest("[data-retry-record]") : null;
    if (!btn) { return; }
    bind();
    var page = document.body.getAttribute("data-page");
    var grid = el("#results-grid") || el("#featured-grid");
    if (grid) { CS.skeletonCards(6, grid); }
    var slot = el("#property");
    if (slot && page === "property") { CS.skeletonCards(1, grid || slot); }
    window.setTimeout(function () {
      if (!window.CRESTLINE) { CS.showDataFailure(); }
    }, 4000);
  });

  window.addEventListener("crestline:record-ready", function () {
    var page = document.body.getAttribute("data-page");
    if (PAGES[page]) { run(page); }
  });
})();
