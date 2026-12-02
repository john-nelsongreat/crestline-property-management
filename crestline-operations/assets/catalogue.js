/* ============================================================================
   Crestline Properties — catalogue logic
   ----------------------------------------------------------------------------
   Pure functions over the record in data/properties.js. No DOM, no
   localStorage, no Intl, no Date.now(): the browser and tests/unit.js
   require this same file, so the filter that passes a unit test is literally
   the filter that ships rather than a re-implementation of it.

   Money is grouped by hand because Intl's grouping rules differ between the
   V8 in Chrome and the ICU build in Node, and a reconciliation test that
   disagrees with itself by one comma is worthless.
   ========================================================================== */

var CRESTLINE_CATALOGUE = (function () {
  "use strict";

  var NGN = "₦";

  /* --- money ------------------------------------------------------------- */

  function group(n) {
    var s = String(Math.round(n));
    var sign = s.charAt(0) === "-" ? "-" : "";
    if (sign) { s = s.slice(1); }
    return sign + s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  /* The basis of a figure is not decoration: ₦28,000,000 is a year's rent and
     ₦385,000,000 is a sale price, and a page that shows both as bare numbers
     invites a reader to compare them. Every money string therefore carries the
     basis it belongs to. */
  var BASIS = {
    "For sale": { unit: "", short: "", phrase: "asking price" },
    "To rent": { unit: "per year", short: "/yr", phrase: "annual rent" },
    "Shortlet": { unit: "per night", short: "/night", phrase: "nightly rate" }
  };

  function basis(purpose) {
    return BASIS[purpose] || { unit: "", short: "", phrase: "price" };
  }

  function money(n) {
    return NGN + group(n);
  }

  function priceLabel(prop) {
    var b = basis(prop.purpose);
    return {
      amount: money(prop.price),
      unit: b.unit,
      phrase: b.phrase,
      full: b.unit ? money(prop.price) + " " + b.unit : money(prop.price)
    };
  }

  /* Compact form for card corners and chart axes. Thresholds are the ones a
     Nigerian reader expects: k for thousands, m for millions, bn for billions. */
  function shortPrice(n) {
    if (n >= 1e9) { return NGN + trim(n / 1e9) + "bn"; }
    if (n >= 1e6) { return NGN + promote(n / 1e6, "m"); }
    if (n >= 1e3) { return NGN + promote(n / 1e3, "k"); }
    return NGN + group(n);
  }

  /* trim() keeps two decimals, so a value sitting just under a tier boundary
     rounds to exactly 1000 of the tier below it: ₦999,999 would print "1000k".
     A rounded price moves up a tier instead, which is the reading a shopper
     expects and the only one that stays four characters wide. */
  function promote(x, unit) {
    var t = trim(x);
    if (Number(t) < 1000) { return t + unit; }
    return unit === "k" ? promote(x / 1e3, "m") : trim(x / 1e3) + "bn";
  }

  function trim(x) {
    return String(Math.round(x * 100) / 100);
  }

  function cardPrice(prop) {
    var b = basis(prop.purpose);
    return { amount: shortPrice(prop.price), unit: b.short };
  }

  /* --- the filter model --------------------------------------------------- */

  /* Price bands are UI metadata, not business data, so they live here rather
     than in the record — the same reason the map's label geometry lives in the
     generator. They are written as absolute Naira bounds so a band means the
     same thing today and after the catalogue grows. */
  var PRICE_BANDS = [
    { id: "sale", purpose: "For sale", label: "When buying", bands: [
      { value: "sale:0:100000000", label: "Under ₦100m", min: 0, max: 100000000 },
      { value: "sale:100000000:250000000", label: "₦100m to ₦250m", min: 100000000, max: 250000000 },
      { value: "sale:250000000:400000000", label: "₦250m to ₦400m", min: 250000000, max: 400000000 },
      { value: "sale:400000000:", label: "Over ₦400m", min: 400000000, max: null }
    ] },
    { id: "rent", purpose: "To rent", label: "When renting, yearly", bands: [
      { value: "rent:0:7000000", label: "Under ₦7m a year", min: 0, max: 7000000 },
      { value: "rent:7000000:20000000", label: "₦7m to ₦20m a year", min: 7000000, max: 20000000 },
      { value: "rent:20000000:40000000", label: "₦20m to ₦40m a year", min: 20000000, max: 40000000 },
      { value: "rent:40000000:", label: "Over ₦40m a year", min: 40000000, max: null }
    ] },
    { id: "short", purpose: "Shortlet", label: "Short stay, nightly", bands: [
      { value: "short:0:150000", label: "Under ₦150k a night", min: 0, max: 150000 },
      { value: "short:150000:300000", label: "₦150k to ₦300k a night", min: 150000, max: 300000 },
      { value: "short:300000:", label: "Over ₦300k a night", min: 300000, max: null }
    ] }
  ];

  function findBand(value) {
    for (var i = 0; i < PRICE_BANDS.length; i++) {
      var groups = PRICE_BANDS[i].bands;
      for (var j = 0; j < groups.length; j++) {
        if (groups[j].value === value) {
          return { purpose: PRICE_BANDS[i].purpose, purposeLabel: PRICE_BANDS[i].label, band: groups[j] };
        }
      }
    }
    return null;
  }

  var EMPTY_FILTERS = { q: "", city: "", purpose: "", type: "", status: "", band: "", sort: "featured" };

  /* A URL is the only way one page can hand another a filter set, so the query
     string is parsed into the same shape the on-page controls produce. Unknown
     keys are dropped rather than trusted, and a hand-edited ?band= that names
     nothing is ignored instead of throwing. */
  function parseQuery(search) {
    var out = {};
    for (var k in EMPTY_FILTERS) { out[k] = EMPTY_FILTERS[k]; }
    if (!search) { return out; }
    var pairs = String(search).replace(/^\?/, "").split("&");
    for (var i = 0; i < pairs.length; i++) {
      if (!pairs[i]) { continue; }
      var kv = pairs[i].split("=");
      var key = decodeURIComponent(kv[0].replace(/\+/g, " "));
      if (!Object.prototype.hasOwnProperty.call(EMPTY_FILTERS, key)) { continue; }
      var val = kv.length > 1 ? decodeURIComponent(kv.slice(1).join("=").replace(/\+/g, " ")) : "";
      out[key] = val.trim();
    }
    if (out.band && !findBand(out.band)) { out.band = ""; }
    return out;
  }

  function serialiseQuery(f) {
    var parts = [];
    for (var k in EMPTY_FILTERS) {
      if (f[k] && f[k] !== EMPTY_FILTERS[k]) {
        parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(f[k]));
      }
    }
    return parts.length ? "?" + parts.join("&") : "";
  }

  function haystack(prop) {
    return [prop.ref, prop.title, prop.area, prop.city, prop.type, prop.purpose,
            prop.description, (prop.features || []).join(" ")].join(" ").toLowerCase();
  }

  function matchesBand(prop, bandValue) {
    var hit = findBand(bandValue);
    if (!hit) { return true; }
    if (prop.purpose !== hit.purpose) { return false; }
    var b = hit.band;
    if (b.min !== null && prop.price < b.min) { return false; }
    if (b.max !== null && prop.price >= b.max) { return false; }
    return true;
  }

  function applyFilters(list, f) {
    var q = (f.q || "").trim().toLowerCase();
    var terms = q ? q.split(/\s+/) : [];
    return list.filter(function (p) {
      if (f.city && p.city !== f.city) { return false; }
      if (f.purpose && p.purpose !== f.purpose) { return false; }
      if (f.type && p.type !== f.type) { return false; }
      if (f.status && p.status !== f.status) { return false; }
      if (!matchesBand(p, f.band)) { return false; }
      if (terms.length) {
        var hay = haystack(p);
        for (var i = 0; i < terms.length; i++) {
          if (hay.indexOf(terms[i]) === -1) { return false; }
        }
      }
      return true;
    });
  }

  /* Newest first uses dayListed, which is a real field on the record. Price
     sorts compare the advertised figure in its own unit, which is why the
     listings page prints a one-line caveat whenever they are used across
     purposes — the alternative is a silent, misleading ordering. */
  var SORTS = {
    featured: function (a, b) {
      if (!!b.featured !== !!a.featured) { return b.featured ? 1 : -1; }
      return a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0;
    },
    newest: function (a, b) {
      if (a.dayListed !== b.dayListed) { return a.dayListed < b.dayListed ? 1 : -1; }
      return a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0;
    },
    "price-asc": function (a, b) {
      if (a.price !== b.price) { return a.price - b.price; }
      return a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0;
    },
    "price-desc": function (a, b) {
      if (a.price !== b.price) { return b.price - a.price; }
      return a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0;
    },
    area: function (a, b) {
      if (a.sqm !== b.sqm) { return b.sqm - a.sqm; }
      return a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0;
    },
    location: function (a, b) {
      if (a.city !== b.city) { return a.city < b.city ? -1 : 1; }
      if (a.area !== b.area) { return a.area < b.area ? -1 : 1; }
      return a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0;
    }
  };

  function sortList(list, key) {
    var cmp = SORTS[key] || SORTS.featured;
    return list.slice().sort(cmp);
  }

  function mixedBasis(list) {
    var seen = {};
    list.forEach(function (p) { seen[p.purpose] = 1; });
    return Object.keys(seen).length > 1;
  }

  /* Facets are counted from the catalogue, never typed by hand, so a filter
     control can offer an option that no listing satisfies. */
  function facets(list, field) {
    var counts = {};
    list.forEach(function (p) {
      var v = p[field];
      counts[v] = (counts[v] || 0) + 1;
    });
    return Object.keys(counts).sort().map(function (k) {
      return { value: k, count: counts[k] };
    });
  }

  function find(list, ref) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].ref === ref) { return list[i]; }
    }
    return null;
  }

  /* Similar means the same decision, not the same picture: same purpose and
     city first, then widen to the city alone, then to the type. Never more
     than three, never including the property being read. */
  function similar(list, prop, limit) {
    var want = limit || 3;
    var pool = list.filter(function (p) { return p.ref !== prop.ref; });
    var tiers = [
      function (p) { return p.purpose === prop.purpose && p.city === prop.city; },
      function (p) { return p.city === prop.city; },
      function (p) { return p.purpose === prop.purpose; },
      function () { return true; }
    ];
    var out = [];
    for (var t = 0; t < tiers.length && out.length < want; t++) {
      pool.filter(tiers[t])
        .sort(function (a, b) { return Math.abs(a.price - prop.price) - Math.abs(b.price - prop.price); })
        .forEach(function (p) {
          if (out.length < want && out.indexOf(p) === -1) { out.push(p); }
        });
    }
    return out;
  }

  /* Every headline figure on the marketing site is computed here from the
     record. There is no constant in the codebase that says "40 properties" or
     "₦1.2bn under management", so none of them can quietly become untrue. */
  function derived(list) {
    var d = {
      total: list.length,
      byStatus: {}, byCity: {}, byPurpose: {}, byType: {},
      available: 0, letted: 0, reserved: 0,
      areas: {}, featured: 0,
      yearBuiltFrom: null, yearBuiltTo: null,
      largest: null, smallest: null
    };
    list.forEach(function (p) {
      d.byStatus[p.status] = (d.byStatus[p.status] || 0) + 1;
      d.byCity[p.city] = (d.byCity[p.city] || 0) + 1;
      d.byPurpose[p.purpose] = (d.byPurpose[p.purpose] || 0) + 1;
      d.byType[p.type] = (d.byType[p.type] || 0) + 1;
      d.areas[p.area + " — " + p.city] = (d.areas[p.area + " — " + p.city] || 0) + 1;
      if (p.featured) { d.featured += 1; }
      if (p.status === "Available") { d.available += 1; }
      if (p.status === "Letted") { d.letted += 1; }
      if (p.status === "Reserved") { d.reserved += 1; }
      if (p.yearBuilt) {
        if (d.yearBuiltFrom === null || p.yearBuilt < d.yearBuiltFrom) { d.yearBuiltFrom = p.yearBuilt; }
        if (d.yearBuiltTo === null || p.yearBuilt > d.yearBuiltTo) { d.yearBuiltTo = p.yearBuilt; }
      }
      if (!d.largest || p.sqm > d.largest.sqm) { d.largest = p; }
      if (!d.smallest || p.sqm < d.smallest.sqm) { d.smallest = p; }
    });
    d.areaCount = Object.keys(d.areas).length;
    return d;
  }

  function statusBadge(status) {
    if (status === "Available") { return { cls: "badge--ok", text: "Available" }; }
    if (status === "Letted") { return { cls: "badge--info", text: "Letted" }; }
    if (status === "Reserved") { return { cls: "badge--warn", text: "Reserved" }; }
    return { cls: "badge", text: status };
  }

  /* The rent schedule is the part of a Nigerian tenancy most often left vague.
     Rent, service charge and the agency fee are added here from the record so
     the figure a reader is asked to budget for is stated once, in arithmetic. */
  function firstPayment(prop) {
    if (prop.purpose === "For sale") { return null; }
    var rows = [{ k: prop.purpose === "Shortlet" ? "Nightly rate" : "Annual rent", v: prop.price }];
    if (prop.serviceCharge) {
      rows.push({ k: prop.purpose === "Shortlet" ? "Service charge" : "Service charge, yearly", v: prop.serviceCharge });
    }
    var agency = prop.purpose === "To rent" ? Math.round(prop.price * 0.1) : 0;
    if (agency) { rows.push({ k: "Agency fee, 10% of rent", v: agency }); }
    var caution = prop.purpose === "To rent" ? Math.round(prop.price * 0.1) : 0;
    if (caution) { rows.push({ k: "Refundable caution fee, 10%", v: caution }); }
    var total = rows.reduce(function (s, r) { return s + r.v; }, 0);
    return { rows: rows.concat([{ k: "Total on grant", v: total, total: true }]), total: total, refundable: caution };
  }

  return {
    NGN: NGN,
    group: group,
    money: money,
    trim: trim,
    shortPrice: shortPrice,
    basis: basis,
    priceLabel: priceLabel,
    cardPrice: cardPrice,
    PRICE_BANDS: PRICE_BANDS,
    findBand: findBand,
    EMPTY_FILTERS: EMPTY_FILTERS,
    parseQuery: parseQuery,
    serialiseQuery: serialiseQuery,
    applyFilters: applyFilters,
    SORTS: SORTS,
    sortList: sortList,
    mixedBasis: mixedBasis,
    facets: facets,
    find: find,
    similar: similar,
    derived: derived,
    statusBadge: statusBadge,
    firstPayment: firstPayment
  };
})();

if (typeof window !== "undefined") { window.CRESTLINE_CATALOGUE = CRESTLINE_CATALOGUE; }
if (typeof module !== "undefined" && module.exports) { module.exports = CRESTLINE_CATALOGUE; }
