/* ============================================================================
   Crestline Properties — static auditor and unit suite (U01 … U36)
   ----------------------------------------------------------------------------
   This is the gate that runs without a browser. It grades three things that a
   screenshot cannot:

     1. the record itself — is it coherent, and does every figure on the site
        come from it rather than from a constant typed into a template;
     2. the pure modules — catalogue.js, validate.js and store.js are the same
        files the page loads, so a green rule here is the shipped rule;
     3. the shipped HTML, CSS and assets — links, anchors, image paths, option
        values, labels, tokens, contrast, and the absence of invented numbers.

   Assertion ids are U-prefixed on purpose. The browser harness owns the A- ids
   (A02 no horizontal overflow at 390px, A07 tap targets, A10 fluid type, as
   cited in the stylesheets), and two ledgers sharing one prefix would make
   every citation ambiguous.

   Usage:
     node tests/unit.js                  # grade the tree this file lives in
     node tests/unit.js --root <dir>     # grade a copy (used by the controls)
     node tests/unit.js --only U19,U25   # print those rows plus the score

   Every check must be capable of going red. tools/negative-control.sh mutates a
   copy of the tree and proves the named assertion actually fails.
   ========================================================================== */

"use strict";

var fs = require("fs");
var path = require("path");

var argv = process.argv.slice(2);

function flag(name) {
  var i = argv.indexOf(name);
  return i === -1 ? null : argv[i + 1];
}

var ROOT = path.resolve(flag("--root") || path.join(__dirname, ".."));
var ONLY = (flag("--only") || "").split(",").filter(Boolean);

function rel() {
  return path.join.apply(path, [ROOT].concat(Array.prototype.slice.call(arguments)));
}

function read() {
  return fs.readFileSync(rel.apply(null, arguments), "utf8");
}

function exists() {
  return fs.existsSync(rel.apply(null, arguments));
}

var REC = require(rel("data", "properties.js"));
var MAN = require(rel("data", "manifest.js"));
var CAT = require(rel("assets", "catalogue.js"));
var V = require(rel("assets", "validate.js"));
var S = require(rel("assets", "store.js"));
var ICONS = require(rel("assets", "crestline", "icons.js"));

var CSS_MAIN = read("assets", "crestline.css");
var CSS_SITE = read("assets", "site.css");

var PAGES = ["index.html", "properties.html", "property.html", "services.html", "about.html", "contact.html"];
var SHIPPED_JS = ["assets/catalogue.js", "assets/validate.js", "assets/store.js",
  "assets/pages.js", "assets/site.js", "assets/crestline/icons.js"];
var SHIPPED_DATA = ["data/properties.js", "data/manifest.js"];

var HTML = {};
PAGES.forEach(function (p) { HTML[p] = exists(p) ? read(p) : null; });

var JSRC = {};
SHIPPED_JS.concat(SHIPPED_DATA).forEach(function (f) { JSRC[f] = exists(f) ? read(f) : null; });

var ROWS = [];
function ok(id, desc, fn) {
  var detail = null;
  try {
    detail = fn();
  } catch (e) {
    detail = "threw: " + e.message;
  }
  ROWS.push({ id: id, desc: desc, pass: !detail, detail: detail || "" });
}

function listProblems(items) {
  return items.slice(0, 6).join("; ") + (items.length > 6 ? " (+" + (items.length - 6) + " more)" : "");
}

/* --- tiny DOM-ish parsers --------------------------------------------------
   No parser is installed and none is needed: the checks below ask about
   attributes, ids and option values, which are stable in authored HTML. */

function attrs(tag) {
  var out = {};
  var re = /([a-zA-Z_:][a-zA-Z0-9_:.-]*)\s*=\s*"([^"]*)"/g;
  var m;
  while ((m = re.exec(tag))) { out[m[1].toLowerCase()] = m[2]; }
  return out;
}

function tagsOf(html, name) {
  var out = [];
  var re = new RegExp("<" + name + "\\b[^>]*>", "gi");
  var m;
  while ((m = re.exec(html))) { out.push(m[0]); }
  return out;
}

function idsIn(html) {
  var out = {};
  tagsOf(html, "[a-z]+").forEach(function (t) {
    var a = attrs(t);
    if (a.id) { out[a.id] = 1; }
  });
  return out;
}

function formBlocks(html) {
  var out = [];
  var re = /<form\b[\s\S]*?<\/form>/gi;
  var m;
  while ((m = re.exec(html))) { out.push({ tag: m[0].match(/<form\b[^>]*>/i)[0], html: m[0] }); }
  return out;
}

function optionsOf(block) {
  return tagsOf(block, "option").map(function (t) { return attrs(t).value || ""; })
    .filter(function (v) { return v !== ""; });
}

function controlsOf(block) {
  var names = [];
  tagsOf(block, "input").concat(tagsOf(block, "select"), tagsOf(block, "textarea")).forEach(function (t) {
    var a = attrs(t);
    if (a.name && a.type !== "hidden") { names.push(a.name); }
  });
  return names;
}

function visibleText(html) {
  return html.replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ");
}

/* --- WCAG arithmetic ------------------------------------------------------- */

function hexToRgb(hex) {
  var h = hex.replace("#", "");
  if (h.length === 3) { h = h.split("").map(function (c) { return c + c; }).join(""); }
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function luminance(hex) {
  return hexToRgb(hex).map(function (v) {
    var s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }).reduce(function (a, c, i) { return a + c * [0.2126, 0.7152, 0.0722][i]; }, 0);
}

function contrast(fg, bg) {
  var l1 = luminance(fg), l2 = luminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function token(name) {
  var m = new RegExp("--" + name + "\\s*:\\s*(#[0-9a-fA-F]{3,6})", "").exec(CSS_MAIN);
  return m ? m[1] : null;
}

/* ============================================================================
   1. the record
   ========================================================================== */

var PURPOSES = ["For sale", "To rent", "Shortlet"];
var STATUSES = ["Available", "Letted", "Reserved"];
var CITY_LETTER = { Lagos: "L", Abuja: "A", "Port Harcourt": "P" };
/* A plot, an office plate and a self-contained studio legitimately carry
   beds = 0; for a duplex or an apartment it would be a missing figure. */
var RESIDENTIAL = ["Duplex", "Apartment"];
var ROOMLESS = ["Land", "Commercial", "Studio"];
var REQUIRED_KEYS = ["ref", "title", "type", "purpose", "city", "area", "price", "priceUnit", "priceNote",
  "beds", "baths", "sqm", "status", "yearBuilt", "title_doc", "description", "features", "elevation",
  "dayListed", "consultant"];

ok("U01", "the record loads and every listing carries the fields the pages read", function () {
  if (!REC || !Array.isArray(REC.properties) || !REC.properties.length) { return "no properties in the record"; }
  var bad = [];
  REC.properties.forEach(function (p) {
    REQUIRED_KEYS.forEach(function (k) {
      if (!(k in p)) { bad.push(p.ref + " missing " + k); return; }
      if (typeof p[k] === "string" && !p[k].trim()) { bad.push(p.ref + " empty " + k); }
      if (k === "features" && (!Array.isArray(p[k]) || !p[k].length)) { bad.push(p.ref + " no features"); }
    });
  });
  ["brand", "offices", "consultants", "services", "policies"].forEach(function (k) {
    if (!REC[k]) { bad.push("record has no " + k); }
  });
  return bad.length ? listProblems(bad) : null;
});

ok("U02", "references are unique, well-formed, and agree with the city they claim", function () {
  var seen = {}, bad = [];
  REC.properties.forEach(function (p) {
    if (!/^CRS-[LAP]-\d{3}$/.test(p.ref)) { bad.push("shape: " + p.ref); }
    if (seen[p.ref]) { bad.push("duplicate: " + p.ref); }
    seen[p.ref] = 1;
    var want = CITY_LETTER[p.city];
    if (!want) { bad.push(p.ref + " unknown city " + p.city); }
    else if (p.ref.charAt(4) !== want) { bad.push(p.ref + " letter disagrees with " + p.city); }
  });
  return bad.length ? listProblems(bad) : null;
});

ok("U03", "every categorical value is in its domain and every number is possible", function () {
  var types = {}, bad = [];
  REC.properties.forEach(function (p) {
    types[p.type] = 1;
    if (PURPOSES.indexOf(p.purpose) === -1) { bad.push(p.ref + " purpose " + p.purpose); }
    if (STATUSES.indexOf(p.status) === -1) { bad.push(p.ref + " status " + p.status); }
    if (!(p.price > 0)) { bad.push(p.ref + " price " + p.price); }
    if (!(p.sqm > 0)) { bad.push(p.ref + " sqm " + p.sqm); }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.dayListed) || isNaN(Date.parse(p.dayListed))) {
      bad.push(p.ref + " dayListed " + p.dayListed);
    }
    if (p.yearBuilt && (p.yearBuilt < 1970 || p.yearBuilt > 2035)) { bad.push(p.ref + " yearBuilt " + p.yearBuilt); }
    if (p.type === "Land" && p.baths) { bad.push(p.ref + " bare plot with a bathroom count"); }
    if (RESIDENTIAL.indexOf(p.type) !== -1 && !(p.beds > 0)) {
      bad.push(p.ref + " is a " + p.type + " with no bedrooms");
    }
    if (ROOMLESS.indexOf(p.type) !== -1 && p.beds !== 0) {
      bad.push(p.ref + " is a " + p.type + " but claims beds=" + p.beds);
    }
    if (p.type !== "Land" && !(p.baths > 0)) { bad.push(p.ref + " has no bathroom"); }
    if (p.serviceCharge !== undefined && p.serviceCharge < 0) { bad.push(p.ref + " negative service charge"); }
  });
  var declared = Object.keys(types);
  if (declared.length < 4) { bad.push("only " + declared.length + " property types in the register"); }
  return bad.length ? listProblems(bad) : null;
});

ok("U04", "every listing names a consultant that exists in the practice list", function () {
  var codes = {};
  REC.consultants.forEach(function (c) { codes[c.code] = 1; });
  var bad = [];
  REC.properties.forEach(function (p) { if (!codes[p.consultant]) { bad.push(p.ref + " -> " + p.consultant); } });
  REC.consultants.forEach(function (c) {
    ["name", "role", "city", "phone", "ext"].forEach(function (k) {
      if (!c[k]) { bad.push("consultant " + c.code + " missing " + k); }
    });
  });
  return bad.length ? listProblems(bad) : null;
});

ok("U05", "service lines are priced on a stated basis with a glyph that exists", function () {
  var slugs = {}, titles = {}, bad = [];
  REC.services.forEach(function (s) {
    if (slugs[s.slug]) { bad.push("duplicate slug " + s.slug); }
    if (titles[s.title]) { bad.push("duplicate title " + s.title); }
    slugs[s.slug] = titles[s.title] = 1;
    if (!/^[a-z]+(-[a-z]+)*$/.test(s.slug)) { bad.push(s.slug + " is not kebab-case"); }
    if (!ICONS[s.icon]) { bad.push(s.slug + " icon '" + s.icon + "' not in the set"); }
    if (["naira", "percent", "included"].indexOf(s.fromBasis) === -1) { bad.push(s.slug + " fromBasis " + s.fromBasis); }
    if (s.fromBasis === "included" && s.from) { bad.push(s.slug + " included but priced " + s.from); }
    if (s.fromBasis === "percent" && !(s.from > 0 && s.from <= 100)) { bad.push(s.slug + " percent " + s.from); }
    if (s.fromBasis === "percent" && !/\b(of|on)\b/i.test(s.unit)) {
      bad.push(s.slug + " is a percentage with no stated base: " + s.unit);
    }
    if (s.fromBasis === "naira" && /\bpercent(age)?\b/i.test(s.unit)) {
      bad.push(s.slug + " is a naira floor but the caption reads like a rate");
    }
    if (s.fromBasis === "naira" && !(s.from > 0)) { bad.push(s.slug + " naira price " + s.from); }
    if (!s.summary || s.bullets.length < 3) { bad.push(s.slug + " thin copy"); }
    ["slug", "icon", "title", "summary", "bullets", "unit", "from", "fromBasis", "cadence"].forEach(function (k) {
      if (!(k in s)) { bad.push(s.slug + " missing " + k); }
    });
  });
  /* A basis is only honest if the rendered line carries its marker: a 5% agency
     fee printed as "from 5" is the same lie as a naira floor printed without
     the naira sign. The captions above say what the number is; this says the
     page still shows which number it is. */
  var renderer = JSRC["assets/pages.js"] || "";
  var pctLine = (renderer.split("\n").filter(function (l) {
    return l.indexOf('fromBasis === "percent"') !== -1;
  })[0] || "").trim();
  var hasPercent = REC.services.some(function (s) { return s.fromBasis === "percent"; });
  if (hasPercent && !pctLine) { bad.push("a service is priced as a rate but pages.js has no percent-basis branch"); }
  if (hasPercent && !/s\.from\s*\+\s*["']%/.test(pctLine)) {
    bad.push("pages.js prints a percent-basis line with no percent sign");
  }
  if (!/esc\(CAT\.money\(s\.from\)\)/.test(renderer)) {
    bad.push("pages.js prints a naira-basis line with no money formatting");
  }
  return bad.length ? listProblems(bad) : null;
});

ok("U06", "offices, policies and brand facts are complete and internally consistent", function () {
  var bad = [];
  var cities = {};
  REC.offices.forEach(function (o) {
    if (cities[o.city]) { bad.push("duplicate office " + o.city); }
    cities[o.city] = 1;
    ["role", "address", "phone", "areaCount", "x", "y"].forEach(function (k) {
      if (o[k] === undefined || o[k] === null || o[k] === "") { bad.push(o.city + " missing " + k); }
    });
    if (!(o.x >= 0 && o.x <= 200 && o.y >= 0 && o.y <= 200)) { bad.push(o.city + " map node out of frame"); }
    if (!CITY_LETTER[o.city]) { bad.push("office city " + o.city + " has no listings domain"); }
    if (!/\+234\s?\d/.test(o.phone)) { bad.push(o.city + " phone not in +234 form: " + o.phone); }
  });
  var listedCities = {};
  REC.properties.forEach(function (p) { listedCities[p.city] = 1; });
  Object.keys(listedCities).forEach(function (c) { if (!cities[c]) { bad.push("listings in " + c + " with no office"); } });
  if (!REC.policies.length) { return "no policies"; }
  REC.policies.forEach(function (q, i) {
    if (!q.q || !q.a) { bad.push("policy " + i + " is empty"); }
    if (q.a.length < 80) { bad.push("policy " + i + " answer is one line"); }
  });
  ["name", "legalName", "tagline", "founded", "hq", "phone", "phone2", "email", "hours"].forEach(function (k) {
    if (!REC.brand[k]) { bad.push("brand missing " + k); }
  });
  return bad.length ? listProblems(bad) : null;
});

/* ============================================================================
   2. the pure modules
   ========================================================================== */

ok("U07", "money is grouped, abbreviated and labelled exactly as documented", function () {
  var bad = [];
  var groups = [[0, "0"], [999, "999"], [1000, "1,000"], [28000, "28,000"], [1234567, "1,234,567"],
    [385000000, "385,000,000"], [-4500000, "-4,500,000"]];
  groups.forEach(function (g) {
    if (CAT.group(g[0]) !== g[1]) { bad.push("group(" + g[0] + ") = " + CAT.group(g[0]) + ", want " + g[1]); }
    if (CAT.money(g[0]).indexOf("₦") !== 0) { bad.push("money() lost the naira sign: " + CAT.money(g[0])); }
  });
  var shorts = [[999, "₦999"], [1500, "₦1.5k"], [28000, "₦28k"], [999999, "₦1m"],
    [35000000, "₦35m"], [1200000000, "₦1.2bn"]];
  shorts.forEach(function (g) {
    if (CAT.shortPrice(g[0]) !== g[1]) { bad.push("shortPrice(" + g[0] + ") = " + CAT.shortPrice(g[0]) + ", want " + g[1]); }
  });
  if (CAT.trim(1.005) !== "1.01" && CAT.trim(1.005) !== "1") { bad.push("trim(1.005) = " + CAT.trim(1.005)); }
  return bad.length ? listProblems(bad) : null;
});

ok("U08", "each price carries the basis it belongs to, on card and on page", function () {
  var bad = [];
  var expect = { "For sale": ["", "asking price"], "To rent": ["per year", "annual rent"], "Shortlet": ["per night", "nightly rate"] };
  PURPOSES.forEach(function (purpose) {
    var p = REC.properties.filter(function (x) { return x.purpose === purpose; })[0];
    if (!p) { bad.push("no listing of purpose " + purpose + " to grade"); return; }
    var lab = CAT.priceLabel(p);
    if (lab.unit !== expect[purpose][0]) { bad.push(purpose + " unit " + lab.unit); }
    if (lab.phrase !== expect[purpose][1]) { bad.push(purpose + " phrase " + lab.phrase); }
    if (lab.full.indexOf(CAT.money(p.price)) !== 0) { bad.push(purpose + " full does not lead with the amount"); }
    if (purpose !== "For sale" && lab.full.indexOf(expect[purpose][0]) === -1) { bad.push(purpose + " full lost the unit"); }
    var card = CAT.cardPrice(p);
    if (card.amount.indexOf("₦") !== 0) { bad.push(purpose + " card amount " + card.amount); }
    if (card.unit !== CAT.basis(purpose).short) { bad.push(purpose + " card unit mismatch"); }
  });
  return bad.length ? listProblems(bad) : null;
});

ok("U09", "a filter set survives a trip through the address bar and junk is dropped", function () {
  var bad = [];
  var empty = CAT.parseQuery("");
  Object.keys(CAT.EMPTY_FILTERS).forEach(function (k) {
    if (empty[k] !== CAT.EMPTY_FILTERS[k]) { bad.push("empty parse left " + k + " = " + empty[k]); }
  });
  if (CAT.parseQuery("?evil=1&q=x").evil !== undefined) { bad.push("unknown key survived the parse"); }
  if (CAT.parseQuery("?band=nonsense").band !== "") { bad.push("a band naming nothing survived"); }
  var real = CAT.PRICE_BANDS[0].bands[1].value;
  if (CAT.parseQuery("?band=" + encodeURIComponent(real)).band !== real) { bad.push("a real band was dropped"); }
  if (CAT.parseQuery("?q=ikoyi+gate").q !== "ikoyi gate") { bad.push("plus was not decoded: " + CAT.parseQuery("?q=ikoyi+gate").q); }
  var f = { q: "two bed", city: "Lagos", purpose: "To rent", type: "", status: "", band: real, sort: "newest" };
  var back = CAT.parseQuery(CAT.serialiseQuery(f));
  Object.keys(f).forEach(function (k) {
    if (back[k] !== f[k]) { bad.push("round-trip changed " + k + ": " + f[k] + " -> " + back[k]); }
  });
  if (CAT.serialiseQuery(CAT.EMPTY_FILTERS) !== "") { bad.push("defaults serialised into a query string"); }
  if (CAT.serialiseQuery({ q: "a b", city: "Port Harcourt" }).indexOf("Port%20Harcourt") === -1) {
    bad.push("a space in a value was not encoded: " + CAT.serialiseQuery({ q: "a b", city: "Port Harcourt" }));
  }
  return bad.length ? listProblems(bad) : null;
});

ok("U10", "every price band is satisfiable and its members match arithmetic on the record", function () {
  var bad = [];
  CAT.PRICE_BANDS.forEach(function (group) {
    group.bands.forEach(function (band) {
      var want = REC.properties.filter(function (p) {
        if (p.purpose !== group.purpose) { return false; }
        if (band.min !== null && p.price < band.min) { return false; }
        if (band.max !== null && p.price >= band.max) { return false; }
        return true;
      });
      var got = CAT.applyFilters(REC.properties, { band: band.value });
      if (got.length !== want.length) {
        bad.push(band.value + " returned " + got.length + ", arithmetic says " + want.length);
      }
      if (!want.length) { bad.push("band " + band.label + " has no listing — a control nobody can use"); }
      if (!CAT.findBand(band.value)) { bad.push("band " + band.value + " is not findable"); }
    });
  });
  return bad.length ? listProblems(bad) : null;
});

ok("U11", "every sort is a total order, deterministic, and tie-broken by reference", function () {
  var bad = [];
  Object.keys(CAT.SORTS).forEach(function (key) {
    var once = CAT.sortList(REC.properties, key);
    var twice = CAT.sortList(REC.properties, key);
    if (once.map(function (p) { return p.ref; }).join() !== twice.map(function (p) { return p.ref; }).join()) {
      bad.push(key + " is not deterministic");
    }
    if (once.length !== REC.properties.length) { bad.push(key + " lost or invented listings"); }
    for (var i = 1; i < once.length; i++) {
      var a = once[i - 1], b = once[i];
      if (a.ref === b.ref) { bad.push(key + " duplicated " + a.ref); }
      var cmp = CAT.SORTS[key](a, b);
      if (cmp > 0) { bad.push(key + " out of order at " + a.ref + "/" + b.ref); }
      if (cmp === 0 && a.ref >= b.ref) { bad.push(key + " left an unordered tie: " + a.ref + ", " + b.ref); }
    }
  });
  if (CAT.SORTS.notasort) { bad.push("an unknown sort key resolved to a function"); }
  if (CAT.sortList(REC.properties, "not-a-key").length !== REC.properties.length) {
    bad.push("an unknown sort key destroyed the list");
  }
  return bad.length ? listProblems(bad) : null;
});

ok("U12", "single-field filters equal the facet counts, mixed bases are declared, and a two-term query needs both words", function () {
  var bad = [];
  ["city", "purpose", "type", "status"].forEach(function (field) {
    CAT.facets(REC.properties, field).forEach(function (facet) {
      var f = CAT.parseQuery("");
      f[field] = facet.value;
      var got = CAT.applyFilters(REC.properties, f).length;
      if (got !== facet.count) { bad.push(field + "=" + facet.value + " -> " + got + ", facet said " + facet.count); }
      if (!got) { bad.push("facet " + field + "=" + facet.value + " is empty"); }
      CAT.applyFilters(REC.properties, f).forEach(function (p) {
        if (p[field] !== facet.value) { bad.push("filter leaked " + p.ref + " (" + p[field] + ")"); }
      });
    });
  });
  if (!CAT.mixedBasis(REC.properties)) { bad.push("the whole register reports a single basis, so the caveat would never print"); }
  PURPOSES.forEach(function (purpose) {
    if (CAT.mixedBasis(REC.properties.filter(function (p) { return p.purpose === purpose; }))) {
      bad.push(purpose + " subset reported as mixed basis");
    }
  });
  var q = CAT.applyFilters(REC.properties, { q: "generator" });
  if (!q.length) { bad.push("a plain word search found nothing"); }
  q.forEach(function (p) { if (CAT.find(REC.properties, p.ref) !== p) { bad.push("search returned a phantom listing"); } });
  if (CAT.applyFilters(REC.properties, { q: "zzzqqqxxx" }).length) { bad.push("a nonsense query matched"); }
  /* A query is a conjunction, and one term cannot show the difference between
     AND and OR. The pair below is graded against the record text rebuilt here,
     not against applyFilters' own arithmetic: the row has to be able to
     disagree with the function it is checking. */
  var pair = CAT.applyFilters(REC.properties, { q: "lagos generator" });
  var single = CAT.applyFilters(REC.properties, { q: "generator" });
  if (!pair.length) { bad.push('"lagos generator" matched nothing, so the conjunction could not be observed'); }
  if (pair.length >= single.length) { bad.push("a second term did not narrow the search"); }
  pair.forEach(function (p) {
    var hay = [p.ref, p.title, p.area, p.city, p.type, p.purpose, p.description,
               (p.features || []).join(" ")].join(" ").toLowerCase();
    if (hay.indexOf("lagos") === -1 || hay.indexOf("generator") === -1) {
      bad.push(p.ref + " matched the pair while carrying only one of the terms");
    }
  });
  if (!CAT.find(REC.properties, REC.properties[0].ref)) { bad.push("find() could not locate the first listing"); }
  if (CAT.find(REC.properties, "CRS-Z-999")) { bad.push("find() invented a listing"); }
  return bad.length ? listProblems(bad) : null;
});

ok("U13", "comparables are three, distinct, never the listing itself, and prefer the same market", function () {
  var bad = [];
  REC.properties.forEach(function (p) {
    var sim = CAT.similar(REC.properties, p, 3);
    if (sim.length > 3) { bad.push(p.ref + " returned " + sim.length + " comparables"); }
    if (sim.indexOf(p) !== -1) { bad.push(p.ref + " was compared with itself"); }
    var refs = {};
    sim.forEach(function (s) {
      if (refs[s.ref]) { bad.push(p.ref + " had " + s.ref + " twice"); }
      refs[s.ref] = 1;
    });
    var same = sim.filter(function (s) { return s.purpose === p.purpose && s.city === p.city; });
    var otherCity = sim.filter(function (s) { return s.city !== p.city; });
    if (same.length > 1 && otherCity.length) {
      /* Only a claim we can make honestly: if two same-market comparables
         exist, a wider one should not have crowded them out. */
      bad.push(p.ref + " skipped a same-market comparable for a wider one");
    }
  });
  return bad.length ? listProblems(bad) : null;
});

ok("U14", "every headline figure on the site is recomputed here and agrees", function () {
  var d = CAT.derived(REC.properties);
  var bad = [];
  function eq(label, got, want) { if (got !== want) { bad.push(label + " = " + got + ", brute force says " + want); } }
  eq("total", d.total, REC.properties.length);
  eq("available", d.available, REC.properties.filter(function (p) { return p.status === "Available"; }).length);
  eq("letted", d.letted, REC.properties.filter(function (p) { return p.status === "Letted"; }).length);
  eq("reserved", d.reserved, REC.properties.filter(function (p) { return p.status === "Reserved"; }).length);
  eq("featured", d.featured, REC.properties.filter(function (p) { return p.featured; }).length);
  eq("areaCount", d.areaCount, Object.keys(d.areas).length);
  eq("status sum", d.available + d.letted + d.reserved, REC.properties.length);
  var citySum = Object.keys(d.byCity).reduce(function (a, c) { return a + d.byCity[c]; }, 0);
  eq("city sum", citySum, REC.properties.length);
  var years = REC.properties.filter(function (p) { return p.yearBuilt; }).map(function (p) { return p.yearBuilt; });
  eq("yearBuiltFrom", d.yearBuiltFrom, Math.min.apply(null, years));
  eq("yearBuiltTo", d.yearBuiltTo, Math.max.apply(null, years));
  var big = REC.properties.reduce(function (a, p) { return p.sqm > a.sqm ? p : a; });
  var small = REC.properties.reduce(function (a, p) { return p.sqm < a.sqm ? p : a; });
  eq("largest sqm", d.largest.sqm, big.sqm);
  eq("smallest sqm", d.smallest.sqm, small.sqm);
  Object.keys(d.areas).forEach(function (k) {
    var parts = k.split(" — ");
    var n = REC.properties.filter(function (p) { return p.area === parts[0] && p.city === parts[1]; }).length;
    if (n !== d.areas[k]) { bad.push("area " + k + " counted " + d.areas[k] + ", is " + n); }
  });
  return bad.length ? listProblems(bad) : null;
});

ok("U15", "the rent schedule totals what the record says it totals", function () {
  var bad = [];
  REC.properties.forEach(function (p) {
    var fp = CAT.firstPayment(p);
    if (p.purpose === "For sale") {
      if (fp !== null) { bad.push(p.ref + " is a sale but produced a payment schedule"); }
      return;
    }
    if (!fp) { bad.push(p.ref + " produced no schedule"); return; }
    var want = p.price;
    if (p.serviceCharge) { want += p.serviceCharge; }
    if (p.purpose === "To rent") { want += Math.round(p.price * 0.1) * 2; }
    if (fp.total !== want) { bad.push(p.ref + " total " + fp.total + ", arithmetic says " + want); }
    var rowSum = fp.rows.reduce(function (a, r) { return a + (r.total ? 0 : r.v); }, 0);
    if (rowSum !== fp.total) { bad.push(p.ref + " rows sum to " + rowSum + " but the total reads " + fp.total); }
    if (!fp.rows[fp.rows.length - 1].total) { bad.push(p.ref + " schedule does not end on a total row"); }
    if (p.purpose === "To rent" && fp.refundable !== Math.round(p.price * 0.1)) {
      bad.push(p.ref + " refundable " + fp.refundable + " is not 10% of the rent");
    }
    if (p.purpose === "Shortlet" && fp.refundable) { bad.push(p.ref + " short stay carries a caution fee"); }
  });
  return bad.length ? listProblems(bad) : null;
});

ok("U16", "the badge classes the catalogue names are actually styled", function () {
  var bad = [];
  STATUSES.concat(["Bogus"]).forEach(function (st) {
    var b = CAT.statusBadge(st);
    if (!b.text) { bad.push("no text for " + st); }
    if (st !== "Bogus" && b.cls.indexOf("badge") !== 0) { bad.push(st + " class " + b.cls); }
    b.cls.split(/\s+/).forEach(function (c) {
      if (CSS_MAIN.indexOf("." + c) === -1 && CSS_SITE.indexOf("." + c) === -1) {
        bad.push("no stylesheet rule for ." + c);
      }
    });
  });
  return bad.length ? listProblems(bad) : null;
});

/* ============================================================================
   3. validation, as the browser will run it
   ========================================================================== */

var SAMPLE = {
  propertyEnquiry: { name: "Chidinma Okafor", email: "c.okafor@example.com", phone: "08000000010",
    ref: "CRS-L-101", intent: "Book a viewing", when: "Saturday morning", message: "I would like to view this in December.", consent: "yes" },
  generalEnquiry: { name: "Ngozi Eze", email: "n@example.com", phone: "+234 800 000 0010", city: "Lagos",
    service: "Property management", budget: "35000000", message: "I own a four-unit block in Ikoyi.", consent: "yes" },
  valuation: { name: "Emeka Obiora", phone: "08000000010", email: "e@example.com", area: "Ikeja GRA, Lagos",
    type: "Duplex", purpose: "For sale", notes: "Tenant in situ until September.", consent: "yes" }
};

function clone(o) { return JSON.parse(JSON.stringify(o)); }

function repeat(ch, n) { var out = ""; for (var i = 0; i < n; i++) { out += ch; } return out; }

/* Comments blanked, line count preserved, string literals left whole. A scan
   that reads prose inside a comment as code reports a defect that cannot ship. */
function stripComments(src) {
  var out = "", i = 0, n = src.length;
  while (i < n) {
    var c = src.charAt(i), d = src.charAt(i + 1);
    if (c === "/" && d === "*") {
      var end = src.indexOf("*/", i + 2);
      if (end === -1) { end = n - 1; }
      out += src.slice(i, end + 2).replace(/[^\n]/g, " ");
      i = end + 2;
      continue;
    }
    if (c === "/" && d === "/") {
      var nl = src.indexOf("\n", i);
      if (nl === -1) { nl = n; }
      i = nl;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      var j = i + 1;
      while (j < n) {
        if (src.charAt(j) === "\\") { j += 2; continue; }
        if (src.charAt(j) === c) { break; }
        if (src.charAt(j) === "\n" && c !== "`") { break; }
        j++;
      }
      out += src.slice(i, Math.min(n, j + 1));
      i = j + 1;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/* The block a control sits in, identified by the field wrapper the pages use.
   Used to compare what the page advertises against what the schema enforces. */
function fieldRegion(html, name) {
  var at = html.indexOf('name="' + name + '"');
  if (at === -1) { return ""; }
  var start = html.lastIndexOf('class="field', at);
  if (start === -1) { return ""; }
  var next = html.indexOf('class="field', at);
  return html.slice(start, next === -1 ? Math.min(html.length, at + 500) : next);
}

function formHtmlFor(kind) {
  var hit = null;
  PAGES.forEach(function (page) {
    if (!HTML[page]) { return; }
    formBlocks(HTML[page]).forEach(function (f) {
      if (attrs(f.tag)["data-form"] === kind) { hit = f.html; }
    });
  });
  return hit;
}

ok("U17", "a correct submission of each form passes, and every mandatory field is both enforced and marked", function () {
  var bad = [];
  Object.keys(SAMPLE).forEach(function (kind) {
    var res = V.validate(kind, SAMPLE[kind]);
    if (res.errors.length) { bad.push(kind + " rejected a valid submission: " + res.errors[0].message); }
    if (res.ok !== true) { bad.push(kind + " set ok = " + res.ok); }
    var html = formHtmlFor(kind);
    if (!html) { bad.push("no page carries a " + kind + " form to compare against"); }
    V.FORMS[kind].fields.forEach(function (f) {
      var ks = V.kinds(f);
      var mandatory = ks.indexOf("required") !== -1 || ks.indexOf("requiredChoice") !== -1 ||
        ks.indexOf("checked") !== -1;
      var values = clone(SAMPLE[kind]);
      values[f.name] = "";
      var flagged = V.validate(kind, values).errors.some(function (e) { return e.field === f.name; });
      if (mandatory && !flagged) { bad.push(kind + "." + f.name + " is declared mandatory yet an empty value passes"); }
      if (!mandatory && flagged) { bad.push(kind + "." + f.name + " rejects empty although no rule calls it mandatory"); }
      if (html) {
        var marked = fieldRegion(html, f.name).indexOf('class="req"') !== -1;
        if (mandatory && !marked) { bad.push(kind + "." + f.name + " is enforced but the page does not mark it required"); }
        if (!mandatory && marked) { bad.push(kind + "." + f.name + " wears a required mark the validator does not enforce"); }
      }
    });
  });
  var tooShort = clone(SAMPLE.propertyEnquiry);
  tooShort.message = "view?";
  if (!V.validate("propertyEnquiry", tooShort).errors.length) { bad.push("a 5-character message was accepted"); }
  var tooLong = clone(SAMPLE.generalEnquiry);
  tooLong.message = new Array(700).join("a");
  if (!V.validate("generalEnquiry", tooLong).errors.length) { bad.push("a 699-character message was accepted"); }
  var noConsent = clone(SAMPLE.valuation);
  delete noConsent.consent;
  if (!V.validate("valuation", noConsent).errors.length) { bad.push("valuation accepted a submission without consent"); }
  return bad.length ? listProblems(bad) : null;
});

ok("U18", "the field rules reject the shapes they claim to reject", function () {
  var R = V.rules, bad = [];
  function expect(msg, want) { if (!msg) { bad.push("expected a rejection: " + want); } }
  function accept(msg, want) { if (msg) { bad.push(want + " rejected: " + msg); } }
  accept(R.required("X")(" a "), "a padded value");
  expect(R.required("X")("   "), "whitespace only");
  expect(R.requiredChoice("X")(""), "an unchosen select");
  expect(R.nameShape()("1234"), "a name that is digits");
  /* A single letter is a length problem, and length is minLen's rule. Grading
     nameShape for it would let the two rules blur, so the boundary is asserted
     in both directions. */
  accept(R.nameShape()("A"), "a one-character name (length is minLen's job, not the shape rule's)");
  expect(R.minLen(2, "Full name")("A"), "a one-character name against the length rule");
  accept(R.nameShape()("Abubakar Sani-Yusuf"), "a hyphenated Nigerian name");
  expect(R.email()("no-at-sign"), "an address with no @");
  expect(R.email()("a@b"), "an address with no TLD");
  expect(R.email()("a b@example.com"), "an address with a space");
  accept(R.email()("ade.o'sullivan@example.co.uk"), "an apostrophe in the local part");
  expect(R.phone()("0803"), "four digits");
  expect(R.phone()("+44 1234 567890"), "a non-Nigerian number");
  accept(R.phone()("08000000010"), "11 digits");
  accept(R.phone()("0800 000 0010"), "spaced");
  accept(R.phone()("+234 800 000 0010"), "country code");
  accept(R.phone()("0700 123 4567"), "a 0700 tariff");
  expect(R.number("B")("free"), "a word in a numeric field");
  accept(R.number("B")("₦12,000,000"), "a punctuated naira figure");
  expect(R.range(0, 100, "B")("101"), "a value above the range");
  expect(R.range(0, 100, "B")("-1"), "a value below the range");
  accept(R.range(0, 100, "B")("not a number"), "a non-number against a range rule (number() owns that)");
  /* The currency punctuation is stripped before the comparison, so a punctuated
     figure is judged on its magnitude and not on its formatting. */
  accept(R.range(0, 5000000000, "B")("₦50,000"), "currency punctuation inside the range");
  expect(R.range(0, 100, "B")("₦50,000"), "a punctuated figure above the range");
  expect(R.oneOf(["a", "b"], "Choice")("c"), "a value outside the list");
  accept(R.oneOf(["a", "b"], "Choice")(""), "an empty value against a list rule");
  expect(R.checked("C")(""), "an unticked consent box");
  expect(R.maxLen(5, "M")("abcdef"), "one character over the limit");
  accept(R.maxLen(5, "M")("abcde"), "exactly at the limit");
  expect(R.minLen(5, "M")("abcd"), "one character under the limit");
  if (V.digits("0803 400") !== "0803400") { bad.push("digits() left: " + V.digits("0803 400")); }
  if (!/^\+234/.test(V.formatPhone("08000000010"))) { bad.push("formatPhone() = " + V.formatPhone("08000000010")); }
  var unknown = null;
  try { V.validate("no-such-form", {}); } catch (e) { unknown = e.message; }
  if (!unknown) { bad.push("an unknown form key was not refused"); }
  return bad.length ? listProblems(bad) : null;
});

ok("U19", "every form on the site has exactly the controls the validator knows about", function () {
  var bad = [];
  Object.keys(V.FORMS).forEach(function (kind) {
    var found = null, where = null;
    PAGES.forEach(function (page) {
      if (!HTML[page]) { return; }
      formBlocks(HTML[page]).forEach(function (f) {
        if (attrs(f.tag)["data-form"] === kind) { found = f.html; where = page; }
      });
    });
    if (!found) { bad.push("no page carries a form with data-form=" + kind); return; }
    var names = controlsOf(found);
    var declared = V.FORMS[kind].fields.map(function (f) { return f.name; });
    declared.forEach(function (n) { if (names.indexOf(n) === -1) { bad.push(kind + " on " + where + " has no control named " + n); } });
    names.forEach(function (n) { if (declared.indexOf(n) === -1) { bad.push(kind + " on " + where + " collects " + n + ", which is not validated or stored"); } });
    if (names.length !== declared.length) { bad.push(kind + " has " + names.length + " controls for " + declared.length + " fields"); }
  });
  return bad.length ? listProblems(bad) : null;
});

ok("U20", "every option the page offers is accepted, and choice fields reject anything else", function () {
  var bad = [];
  var byKind = {};
  PAGES.forEach(function (page) {
    if (!HTML[page]) { return; }
    formBlocks(HTML[page]).forEach(function (f) {
      var kind = attrs(f.tag)["data-form"];
      if (kind) { byKind[kind] = f.html; }
    });
  });
  ["propertyEnquiry", "generalEnquiry", "valuation"].forEach(function (kind) {
    var html = byKind[kind];
    if (!html) { bad.push(kind + " has no form to grade"); return; }
    tagsOf(html, "select").forEach(function (tag) {
      var name = attrs(tag).name;
      var block = html.slice(html.indexOf(tag));
      var opts = optionsOf(block.slice(0, block.indexOf("</select>")));
      opts.forEach(function (value) {
        var values = JSON.parse(JSON.stringify(SAMPLE[kind]));
        values[name] = value;
        var errs = V.validate(kind, values).errors.filter(function (e) { return e.field === name; });
        if (errs.length) { bad.push(kind + "." + name + " offered '" + value + "' which its own rules reject: " + errs[0].message); }
      });
      var probe = JSON.parse(JSON.stringify(SAMPLE[kind]));
      probe[name] = "Zz Not A Choice Zz";
      var rejected = V.validate(kind, probe).errors.some(function (e) { return e.field === name; });
      var declared = V.FORMS[kind].fields.filter(function (f) { return f.name === name; })[0];
      var hasEnum = declared && V.kinds(declared).indexOf("oneOf") !== -1;
      if (hasEnum && !rejected) { bad.push(kind + "." + name + " claims a list rule but accepted a free string"); }
      if (!opts.length) { bad.push(kind + "." + name + " has no usable options"); }
    });
  });
  /* Filter selects are graded against the catalogue, not the validator. */
  var propsHtml = HTML["properties.html"] || "";
  ["city", "purpose", "type", "status"].forEach(function (field) {
    var sel = new RegExp('id="f-' + field + '"[\\s\\S]*?</select>').exec(propsHtml);
    if (!sel) { bad.push("properties.html has no #f-" + field); return; }
    var values = optionsOf(sel[0]);
    var facets = CAT.facets(REC.properties, field).map(function (f) { return f.value; });
    values.forEach(function (v) {
      if (facets.indexOf(v) === -1) { bad.push("filter #" + field + " offers " + v + ", which no listing has"); }
    });
    facets.forEach(function (v) {
      if (values.indexOf(v) === -1) { bad.push("filter #" + field + " is missing " + v + ", which " +
        CAT.facets(REC.properties, field).filter(function (f) { return f.value === v; })[0].count + " listings have"); }
    });
  });
  var bandSel = new RegExp('id="f-band"[\\s\\S]*?</select>').exec(propsHtml);
  if (!bandSel) { bad.push("properties.html has no #f-band"); }
  else {
    var offered = optionsOf(bandSel[0]);
    var declaredBands = [];
    CAT.PRICE_BANDS.forEach(function (g) { g.bands.forEach(function (b) { declaredBands.push(b.value); }); });
    declaredBands.forEach(function (v) { if (offered.indexOf(v) === -1) { bad.push("band " + v + " is not offered on the page"); } });
    offered.forEach(function (v) { if (declaredBands.indexOf(v) === -1) { bad.push("page offers band " + v + ", which the catalogue does not define"); } });
  }
  var qsBand = new RegExp('id="qs-band"[\\s\\S]*?</select>').exec(HTML["index.html"] || "");
  if (!qsBand) { bad.push("index.html has no #qs-band"); }
  else {
    optionsOf(qsBand[0]).forEach(function (v) {
      if (!CAT.findBand(v)) { bad.push("the hero search offers band " + v + " which findBand rejects"); }
    });
  }
  return bad.length ? listProblems(bad) : null;
});

ok("U21", "the character budget shown beside a textarea is the one the schema sets", function () {
  var bad = [];
  var siteJs = JSRC["assets/site.js"] || "";
  /* The DOM layer must ask the schema for the ceiling. A literal in site.js
     would keep displaying a number the rules no longer enforce. */
  if (siteJs.indexOf('V.bound(f, "maxLen")') === -1) { bad.push("site.js does not read the budget from the schema"); }
  if (/var max = \d+/.test(siteJs)) { bad.push("site.js hard-codes a character budget"); }
  PAGES.forEach(function (page) {
    if (!HTML[page]) { return; }
    var html = HTML[page];
    formBlocks(html).forEach(function (f) {
      var kind = attrs(f.tag)["data-form"];
      if (!kind) { return; }
      var textareas = {};
      tagsOf(f.html, "textarea").forEach(function (t) { textareas[attrs(t).name] = true; });
      Object.keys(textareas).forEach(function (name) {
        var field = V.FORMS[kind].fields.filter(function (x) { return x.name === name; })[0];
        if (!field) { bad.push(page + ": textarea " + name + " is not a field of " + kind); return; }
        if (!V.bound(field, "maxLen")) { bad.push(page + ": textarea " + name + " has no maxLen rule to display"); }
        if (f.html.indexOf('data-counter-for="' + name + '"') === -1) {
          bad.push(page + ": " + kind + "." + name + " is capped but shows no budget to the writer");
        }
      });
      var shown = (f.html.match(/data-counter-for="([^"]+)"/g) || []).map(function (s) {
        return /data-counter-for="([^"]+)"/.exec(s)[1];
      });
      shown.forEach(function (name) {
        if (!textareas[name]) { bad.push(page + ": a budget is shown for " + name + ", which is not a textarea"); }
        var field = V.FORMS[kind].fields.filter(function (x) { return x.name === name; })[0];
        if (!field || !V.bound(field, "maxLen")) { bad.push(page + ": budget for " + name + " has no rule behind it"); }
      });
    });
  });
  /* counter() arithmetic, taken at the ceiling the schema actually declares. */
  var field = V.FORMS.generalEnquiry.fields.filter(function (f) { return f.name === "message"; })[0];
  var max = V.bound(field, "maxLen");
  if (!max) { bad.push("generalEnquiry.message declares no ceiling, so the budget cannot be checked"); }
  else {
    var empty = V.counter("", max);
    if (empty.count !== 0 || empty.remaining !== max || empty.over) { bad.push("an empty box should show the whole budget remaining: " + JSON.stringify(empty)); }
    var at = V.counter(repeat("a", max), max);
    if (at.over || at.remaining !== 0 || at.count !== max) { bad.push("exactly at the ceiling reads " + JSON.stringify(at)); }
    var over = V.counter(repeat("a", max + 1), max);
    if (!over.over || over.remaining !== -1) { bad.push("one over the ceiling reads " + JSON.stringify(over)); }
    var padded = V.counter(repeat(" ", max + 5), max);
    if (padded.count !== 0 || padded.over) { bad.push("counter() should trim before counting, read " + JSON.stringify(padded)); }
  }
  return bad.length ? listProblems(bad) : null;
});

/* ============================================================================
   4. persistence
   ========================================================================== */

ok("U22", "enquiries persist under one versioned key, and the states a browser can produce are distinct", function () {
  var bad = [];
  var st = S.memoryStorage();
  var absent = S.load(st);
  if (absent.records.length || absent.problem || absent.stored) { bad.push("an empty store is not reported as empty-but-fine"); }
  if (S.resolve({ getItem: function () { return null; } }) === null) { bad.push("resolve() discarded an injected storage"); }
  var r1 = S.append(st, { name: "A B", phone: "08000000010", message: "hello", propertyRef: "CRS-L-101" });
  var r2 = S.append(st, { name: "C D", phone: "08000000011", message: "hello" });
  if (!r1.persisted || !r2.persisted) { bad.push("append() reported a write that did not persist"); }
  if (r1.record.ref !== "CRS-E-1042" || r2.record.ref !== "CRS-E-1043") {
    bad.push("references: " + r1.record.ref + ", " + r2.record.ref);
  }
  if (r1.record.status !== "New") { bad.push("a new enquiry is not New: " + r1.record.status); }
  var again = S.load(st);
  if (again.records.length !== 2 || again.problem || !again.stored) { bad.push("a written envelope does not read back"); }
  if (again.version !== S.VERSION) { bad.push("version was lost: " + again.version); }
  /* Deleting the newest record must not re-issue its reference. */
  st.setItem(S.KEY, JSON.stringify({ version: 1, savedAt: "x", records: [r2.record] }));
  var gap = S.nextRef([r2.record]);
  if (gap !== "CRS-E-1044") { bad.push("after a deletion the reference went backwards: " + gap); }
  var corrupt = S.memoryStorage();
  corrupt.setItem(S.KEY, "{not json");
  if (S.load(corrupt).problem !== "corrupt") { bad.push("malformed JSON is not reported as corrupt"); }
  corrupt.setItem(S.KEY, JSON.stringify({ version: 1, records: "nope" }));
  if (S.load(corrupt).problem !== "corrupt") { bad.push("a non-array payload is not reported as corrupt"); }
  if (S.load(null).problem !== "unavailable") { bad.push("no storage at all is not reported"); }
  var blocked = { getItem: function () { throw new Error("blocked"); }, setItem: function () { throw new Error("blocked"); } };
  if (S.load(blocked).problem !== "blocked") { bad.push("a throwing getItem is not reported as blocked"); }
  /* A private-mode browser refuses both reads and writes. The read fails first,
     so append() reports the earlier diagnosis rather than claiming a write was
     attempted; a storage that only refuses writes is the distinct case. */
  var boom = S.append(blocked, { name: "A B", phone: "08000000010" });
  if (boom.persisted) { bad.push("a throwing setItem reported success"); }
  if (boom.problem !== "blocked") { bad.push("a storage that refuses reads says " + boom.problem); }
  if (boom.record.ref.indexOf("CRS-E-") !== 0) { bad.push("a refused append still issued a malformed reference: " + boom.record.ref); }
  var readOnly = S.memoryStorage();
  readOnly.setItem = function () { throw new Error("quota"); };
  var failed = S.append(readOnly, { name: "A B", phone: "08000000010" });
  if (failed.persisted || failed.problem !== "write-failed") {
    bad.push("a storage that reads but refuses writes should say write-failed, said " + failed.problem);
  }
  if (S.load(readOnly).problem) { bad.push("a readable storage was reported as a problem: " + S.load(readOnly).problem); }
  var text = S.asText(r1.record);
  if (text.indexOf(r1.record.ref) === -1 || text.indexOf("08000000010") === -1) { bad.push("the receipt text lost the reference or the phone"); }
  if (!S.clear(st) || S.load(st).records.length) { bad.push("clear() left records behind"); }
  if (S.KEY !== "crestline.enquiries.v1") { bad.push("the key changed: " + S.KEY + " — the operations app reads crestline.enquiries.v1"); }
  if (S.pad4(42) !== "0042") { bad.push("pad4(42) = " + S.pad4(42)); }
  return bad.length ? listProblems(bad) : null;
});

/* ============================================================================
   5. the shipped pages
   ========================================================================== */

ok("U23", "all six pages exist and each declares itself once", function () {
  var bad = [];
  var pagesJs = JSRC["assets/pages.js"] || "";
  /* property.html has no static headline: its <h1> is the listing title the
     controller writes once the record lands. So the heading is counted across
     both sources, and the runtime one is attributed to the renderer the page
     actually registers. */
  function rendererBody(fnName) {
    var at = pagesJs.indexOf("function " + fnName + "(");
    if (at === -1) { return null; }
    var next = pagesJs.indexOf("\n  function ", at + 1);
    return pagesJs.slice(at, next === -1 ? pagesJs.length : next);
  }
  var runtimeH1 = (pagesJs.match(/<h1\b/g) || []).length;
  if (runtimeH1 > 1) { bad.push("pages.js writes " + runtimeH1 + " h1 elements; a page may add at most one"); }
  PAGES.forEach(function (page) {
    var html = HTML[page];
    if (!html) { bad.push(page + " is missing"); return; }
    if ((html.match(/<main\b/gi) || []).length !== 1) { bad.push(page + " does not have exactly one <main>"); }
    var dp = (/data-page="([a-z]+)"/i.exec(html) || [])[1];
    var staticH1 = (html.match(/<h1\b/gi) || []).length;
    var own = dp ? rendererBody((dp === "home" ? "home" : dp) + "Page") : null;
    var fromJs = own === null ? 0 : (own.match(/<h1\b/g) || []).length;
    if (staticH1 + fromJs !== 1) {
      bad.push(page + " presents " + (staticH1 + fromJs) + " h1 elements (" + staticH1 + " static, " +
        fromJs + " written by " + dp + "Page)");
    }
    if (!/<html lang="en-NG"/.test(html)) { bad.push(page + " does not declare lang=\"en-NG\""); }
    if (!/name="viewport" content="width=device-width, initial-scale=1"/.test(html)) { bad.push(page + " has no usable viewport"); }
    var title = (/<title>([^<]*)<\/title>/i.exec(html) || [])[1] || "";
    if (!title.trim()) { bad.push(page + " has an empty title"); }
    var desc = (/name="description" content="([^"]*)"/i.exec(html) || [])[1] || "";
    if (!desc) { bad.push(page + " has no description"); }
    if (desc.length > 168) { bad.push(page + " description is " + desc.length + " characters"); }
    if (!dp) { bad.push(page + " has no data-page"); }
    else if (!fs.existsSync(rel("tools", "chrome", "body_" + (dp === "home" ? "home" : dp) + ".html"))) {
      bad.push(page + " names body_" + dp + ".html, which does not exist");
    }
    else if (own === null) { bad.push(page + " is data-page=" + dp + " but pages.js has no " + dp + "Page renderer"); }
  });
  var titles = PAGES.map(function (p) { return (/<title>([^<]*)<\/title>/i.exec(HTML[p] || "") || [])[1]; });
  if (new Set(titles).size !== titles.length) { bad.push("two pages share a title"); }
  return bad.length ? listProblems(bad) : null;
});

ok("U24", "the masthead, footer and script tail are one byte sequence in all six pages", function () {
  var bad = [];
  var tops = {}, posts = {}, skips = {};
  PAGES.forEach(function (page) {
    var html = HTML[page];
    if (!html) { bad.push(page + " missing"); return; }
    var skip = html.indexOf('<a class="skip-link"');
    var main = html.indexOf('<main id="main">');
    var close = html.indexOf("</main>\n");
    if (skip === -1 || main === -1 || close === -1) { bad.push(page + " is missing the skip link or the main element"); return; }
    tops[page] = html.slice(skip, main);
    posts[page] = html.slice(close + "</main>\n".length);
    skips[page] = skip;
  });
  Object.keys(tops).forEach(function (p) {
    if (tops[p] !== tops["index.html"]) { bad.push(p + " has a private fork of the masthead"); }
    if (posts[p] !== posts["index.html"]) { bad.push(p + " has a private fork of the footer or script tail"); }
  });
  if (!/chrome_footer\.html|<\/footer>/.test(posts["index.html"] || "")) { bad.push("the shared tail contains no footer"); }
  return bad.length ? listProblems(bad) : null;
});

ok("U25", "no link on the site goes nowhere, and no anchor points at something that is not there", function () {
  var bad = [];
  var serviceIds = REC.services.map(function (s) { return s.slug; });
  PAGES.forEach(function (page) {
    var html = HTML[page];
    if (!html) { return; }
    var localIds = idsIn(html);
    serviceIds.concat(["main"]).forEach(function (id) { localIds[id] = 1; });
    tagsOf(html, "a").forEach(function (tag) {
      var a = attrs(tag);
      var href = a.href;
      if (!href) { bad.push(page + ": an <a> with no href"); return; }
      if (/^https?:/i.test(href)) { bad.push(page + ": a remote link " + href); return; }
      if (href === "#") { bad.push(page + ": a dead href=\"#\""); return; }
      if (/^tel:|^mailto:/i.test(href)) {
        var val = href.replace(/^tel:/i, "").replace(/^mailto:/i, "");
        if (!val.trim()) { bad.push(page + ": " + href + " has no address"); }
        return;
      }
      if (href.charAt(0) === "#") {
        var id = href.slice(1);
        if (!localIds[id]) { bad.push(page + ": #" + id + " is not on the page"); }
        return;
      }
      var bits = href.split("#");
      var file = bits[0].split("?")[0];
      if (!file) { return; }
      if (!/^[a-z-]+\.html$/.test(file)) { bad.push(page + ": link target is not a page file: " + file); return; }
      if (!exists(file)) { bad.push(page + ": " + file + " does not exist"); return; }
      if (bits[1] && bits[0].indexOf("services.html") === -1 && !idsIn(HTML[bits[0]])[bits[1]] && !localIds[bits[1]]) {
        bad.push(page + ": " + href + " names an id that " + bits[0] + " does not render");
      }
      var query = bits[0].indexOf("?") === -1 ? "" : bits[0].split("?")[1];
      if (query) {
        query.split("&").forEach(function (pair) {
          var kv = pair.split("=");
          var key = decodeURIComponent(kv[0]);
          var value = decodeURIComponent((kv[1] || "").replace(/\+/g, " "));
          if (key === "purpose" && PURPOSES.indexOf(value) === -1) { bad.push(page + ": " + href + " has a purpose the register does not use"); }
          if (key === "city" && !REC.offices.some(function (o) { return o.city === value; })) { bad.push(page + ": " + href + " names no office city"); }
          if (key === "service" && !REC.services.some(function (s) { return s.title === value; })) {
            bad.push(page + ": " + href + " will not prefill — no service is titled '" + value + "'");
          }
          if (key === "sort" && !CAT.SORTS[value]) { bad.push(page + ": " + href + " asks for a sort that does not exist"); }
          if (key === "ref" && !CAT.find(REC.properties, value)) { bad.push(page + ": " + href + " points at an unknown listing"); }
        });
      }
    });
  });
  return bad.length ? listProblems(bad) : null;
});

ok("U26", "every image the site can reference is on disk, in the manifest, and the right size", function () {
  var bad = [];
  var byPath = {};
  MAN.files.forEach(function (f) {
    byPath[f.path] = f;
    if (!exists(f.path)) { bad.push("manifest lists " + f.path + ", which is not on disk"); return; }
    var size = fs.statSync(rel(f.path)).size;
    if (size !== f.bytes) { bad.push(f.path + " is " + size + " bytes, manifest says " + f.bytes); }
    if (f.kind === "elevation" || f.kind === "summary" || f.kind === "position") {
      if (!f.ref || !/svg$/.test(f.path)) { bad.push(f.path + " has no ref or is not svg"); }
    }
  });
  var owned = /^CRS-[LAP]-\d{3}(-summary|-position)?\.svg$/;
  var dir = rel("assets", "properties");
  if (fs.existsSync(dir)) {
    fs.readdirSync(dir).forEach(function (name) {
      var path = "assets/properties/" + name;
      if (!owned.test(name)) { return; }
      if (!byPath[path]) { bad.push(path + " is on disk but in no manifest"); return; }
      var ref = name.replace(/\.svg$/, "").replace(/-(summary|position)$/, "");
      if (!CAT.find(REC.properties, ref)) { bad.push(path + " draws " + ref + ", which is no longer listed"); }
    });
  } else {
    bad.push("assets/properties/ does not exist");
  }
  PAGES.forEach(function (f) {
    var text = HTML[f];
    if (!text) { return; }
    tagsOf(text, "img").forEach(function (t) {
      var src = attrs(t).src;
      if (!src) { bad.push(f + ": an <img> with no src"); return; }
      if (/^data:|^https?:/.test(src)) { bad.push(f + ": an <img> is not local: " + src.slice(0, 40)); return; }
      if (!exists(src)) { bad.push(f + ": img src " + src + " is not on disk"); }
      else if (!byPath[src]) { bad.push(f + ": img src " + src + " is served but not carried by the manifest"); }
    });
  });
  /* The controllers build every image path from a listing reference, so the
     population that can be graded is the whole reference x view cross-product,
     not a literal in their source. U36 grades the guard that keeps the built
     path inside the manifest. */
  var refViews = {};
  REC.properties.forEach(function (p) {
    var views = MAN.propertyViews[p.ref];
    if (!views) { bad.push(p.ref + " is listed but the manifest has no views for it"); return; }
    refViews[p.ref] = views;
    views.forEach(function (v) {
      var path = "assets/properties/" + p.ref + (v === "elevation" ? "" : "-" + v) + ".svg";
      if (!byPath[path]) { bad.push(p.ref + " view " + v + " names " + path + ", which files[] does not carry"); }
      if (!exists(path)) { bad.push(p.ref + " view " + v + " is not on disk: " + path); }
    });
    if (!exists("assets/properties/" + p.ref + ".svg")) {
      bad.push(p.ref + " elevation is absent; site.js builds that path for the card grid");
    }
  });
  Object.keys(MAN.propertyViews).forEach(function (ref) {
    if (!refViews[ref]) { return; }
    if (MAN.propertyViews[ref].indexOf("elevation") === -1) { bad.push(ref + " has no elevation view, so a card would render nothing"); }
  });
  Object.keys(MAN.propertyViews).forEach(function (ref) {
    if (!CAT.find(REC.properties, ref)) { bad.push("manifest carries views for " + ref + ", which is not listed"); }
    MAN.propertyViews[ref].forEach(function (v) {
      var p = "assets/properties/" + ref + (v === "elevation" ? "" : "-" + v) + ".svg";
      if (!byPath[p]) { bad.push("propertyViews names " + p + ", which files[] does not"); }
    });
  });
  if (MAN.files.length !== Object.keys(byPath).length) { bad.push("two manifest entries share one path"); }
  if (MAN.source !== "data/properties.json") { bad.push("the manifest does not say which record it was built from"); }
  return bad.length ? listProblems(bad) : null;
});

ok("U27", "every glyph the pages or scripts ask for exists, none is a blank, and every spare is declared", function () {
  var bad = [];
  var wanted = {};
  PAGES.concat(["tools/chrome/chrome_top.html", "tools/chrome/chrome_footer.html"]).forEach(function (f) {
    var text = HTML[f] || (exists(f) ? read(f) : "");
    tagsOf(text, "span").concat(tagsOf(text, "i")).concat(tagsOf(text, "div")).forEach(function (t) {
      var a = attrs(t);
      if (a["data-icon"]) { wanted[a["data-icon"]] = (wanted[a["data-icon"]] || []).concat(f); }
    });
  });
  Object.keys(JSRC).forEach(function (f) {
    if (!JSRC[f] || /icons\.js|properties\.js|manifest\.js/.test(f)) { return; }
    var re = /icon\("([a-z0-9-]+)"\)/g, m;
    while ((m = re.exec(JSRC[f]))) { wanted[m[1]] = (wanted[m[1]] || []).concat(f); }
    var re2 = /data-icon="([a-z0-9-]+)"/g;
    while ((m = re2.exec(JSRC[f]))) { wanted[m[1]] = (wanted[m[1]] || []).concat(f); }
  });
  /* Glyphs named by the record (service icons) are requested at runtime, so
     they count as referenced even though no literal in the source names them. */
  var dataRefs = {};
  (REC.services || []).forEach(function (s) {
    if (!s.icon) { bad.push("service " + s.slug + " names no icon"); return; }
    wanted[s.icon] = (wanted[s.icon] || []).concat("data/properties.json:" + s.slug);
    dataRefs[s.icon] = 1;
  });
  Object.keys(wanted).forEach(function (name) {
    if (!ICONS[name]) { bad.push(name + " requested by " + wanted[name][0] + " is not in the set"); }
  });
  var iconNames = Object.keys(ICONS);
  if (iconNames.length < 30) { bad.push("only " + iconNames.length + " glyphs in the set"); }
  iconNames.forEach(function (name) {
    var svg = ICONS[name];
    if (typeof svg !== "string") { bad.push(name + " is not a glyph string"); return; }
    if (svg.indexOf("<svg") !== 0) { bad.push(name + " is not an svg"); }
    if (svg.indexOf('aria-hidden="true"') === -1) { bad.push(name + " is not hidden from assistive tech"); }
    if (svg.indexOf("currentColor") === -1) { bad.push(name + " does not inherit its colour"); }
    if (!/<(path|circle|rect)/.test(svg)) { bad.push(name + " draws nothing"); }
    if (/<(image|foreignObject|script)/i.test(svg)) { bad.push(name + " embeds raster, HTML or script"); }
  });
  /* The set is shared with the Operations desk, so an unreferenced glyph is
     only a defect when the generator has not declared what it is held for. */
  var reserve = ICONS.reserve || {};
  var unused = iconNames.filter(function (n) { return !wanted[n]; });
  var undeclared = unused.filter(function (n) { return !reserve[n]; });
  if (undeclared.length) {
    bad.push(undeclared.length + " glyphs are referenced nowhere and declared for nothing: " + undeclared.slice(0, 8).join(", "));
  }
  Object.keys(reserve).forEach(function (name) {
    if (!ICONS[name]) { bad.push("the reserve holds " + name + ", which was never drawn"); }
    else if (wanted[name]) {
      bad.push(name + " is still marked for the operations desk but " + wanted[name][0] + " now draws it — retire the reserve entry");
    }
    if (typeof reserve[name] !== "string" || !reserve[name].length) { bad.push("the reserve entry for " + name + " gives no reason"); }
  });
  if (unused.length && unused.length !== Object.keys(reserve).length) {
    bad.push(unused.length + " glyphs are unused but " + Object.keys(reserve).length + " are declared reserved");
  }
  return bad.length ? listProblems(bad) : null;
});

ok("U28", "no stylesheet or script uses a custom property that nothing declares", function () {
  var declared = {};
  (CSS_MAIN.match(/--[a-z0-9-]+(?=\s*:)/g) || []).forEach(function (t) { declared[t] = 1; });
  var used = {};
  [CSS_MAIN, CSS_SITE].concat(Object.keys(JSRC).map(function (f) { return JSRC[f] || ""; }))
    .concat(PAGES.map(function (p) { return HTML[p] || ""; })).forEach(function (text) {
      (text.match(/var\((--[a-z0-9-]+)/g) || []).forEach(function (m) {
        used[m.slice(4)] = (used[m.slice(4)] || []).concat("x");
      });
    });
  var missing = Object.keys(used).filter(function (t) { return !declared[t]; });
  if (!Object.keys(declared).length) { return "no custom properties are declared anywhere"; }
  return missing.length ? "undefined: " + listProblems(missing) : null;
});

ok("U29", "the colour pairs the site actually ships clear WCAG AA", function () {
  var pairs = [
    ["ink", "paper", 4.5], ["ink-soft", "paper", 4.5], ["stone", "paper", 4.5],
    ["sage", "paper", 4.5], ["brass-ink", "paper", 4.5], ["brass-ink", "brass-pale", 4.5],
    ["ok", "paper", 4.5], ["warn", "paper", 4.5], ["bad", "paper", 4.5], ["info", "paper", 4.5],
    ["ink", "bone", 4.5], ["stone", "bone", 4.5], ["ink", "paper-sunk", 4.5],
    ["sage-hi", "forest-deep", 4.5], ["brass-hi", "forest-deep", 3], ["brass-hi", "forest", 3]
  ];
  var bad = [];
  pairs.forEach(function (p) {
    var fg = token(p[0]), bg = token(p[1]);
    if (!fg || !bg) { bad.push("token missing: " + p[0] + " or " + p[1]); return; }
    var ratio = contrast(fg, bg);
    if (ratio < p[2]) { bad.push(p[0] + "/"+ p[1] + " is " + ratio.toFixed(2) + ":1, needs " + p[2]); }
  });
  /* Body text on the dark surfaces is stated in the stylesheets as literals. */
  if (contrast("#fbf8f1", token("forest")) < 4.5) { bad.push("hero heading on forest fails AA"); }
  if (contrast("#cfdcd5", token("forest")) < 4.5) { bad.push("hero lead on forest fails AA"); }
  if (CSS_MAIN.indexOf("var(--brass)") === -1) { bad.push("the brass token is unused"); }
  return bad.length ? listProblems(bad) : null;
});

ok("U30", "no form is decorative: each is wired, statused, and reports errors where the field is", function () {
  var bad = [];
  PAGES.forEach(function (page) {
    var html = HTML[page];
    if (!html) { return; }
    formBlocks(html).forEach(function (f) {
      var a = attrs(f.tag);
      var kind = a["data-form"];
      if (!kind && a.method !== "get") { bad.push(page + ": a form with no data-form and no GET fallback"); }
      if (kind && !V.FORMS[kind]) { bad.push(page + ": data-form=" + kind + " is not a known schema"); }
      if (!kind) { return; }
      if (f.html.indexOf("data-form-status") === -1) { bad.push(page + ": the " + kind + " form has no status region"); }
      if (!/<button[^>]*type="submit"/i.test(f.html)) { bad.push(page + ": the " + kind + " form cannot be submitted"); }
      controlsOf(f.html).forEach(function (name) {
        var region = fieldRegion(f.html, name);
        if (!region) { bad.push(page + ": " + kind + "." + name + " is not wrapped in a .field block"); return; }
        if (region.indexOf('class="error-text"') === -1) {
          bad.push(page + ": " + kind + "." + name + " has nowhere to put its message");
        }
        var tag = new RegExp('<[a-z]+[^>]*name="' + name + '"[^>]*>').exec(f.html);
        var id = tag ? attrs(tag[0]).id : null;
        if (!id) { bad.push(page + ": " + kind + "." + name + " has no id, so it cannot be labelled"); return; }
        var at = f.html.indexOf(tag[0]);
        /* A control either carries an explicit <label for> or sits inside one;
           both are real labelling, and a checkbox with no id target relies on the
           second form. */
        var explicit = f.html.indexOf('for="' + id + '"') !== -1;
        var wrapped = f.html.lastIndexOf("<label", at) > f.html.lastIndexOf("</label>", at);
        if (!explicit && !wrapped) { bad.push(page + ": nothing labels " + kind + "." + name); }
        if (!explicit) {
          var lab = region.indexOf("<label");
          if (lab === -1 || region.indexOf("</label>", lab) === -1) { bad.push(page + ": the implicit label for " + name + " is not closed"); }
        }
        if (region.indexOf('class="req"') !== -1 && !wrapped && !explicit) { bad.push(page + ": " + name + " is marked required outside any label"); }
      });
    });
    tagsOf(html, "button").forEach(function (t) {
      var ta = attrs(t);
      if (!ta.type) { bad.push(page + ": a <button> with no type (it would submit its enclosing form)"); }
    });
  });
  ["site.js", "pages.js"].forEach(function (f) {
    var text = JSRC["assets/" + f] || "";
    ["alert(", "confirm(", "prompt("].forEach(function (call) {
      if (text.indexOf(call) !== -1) { bad.push(f + " still uses window " + call); }
    });
  });
  return bad.length ? listProblems(bad) : null;
});

ok("U31", "the shipped files carry no placeholder copy, no debug output and no mixed line endings", function () {
  var bad = [];
  var needles = ["lorem", "ipsum", "dolor sit", "TODO", "FIXME", "XXX", "Coming soon", "Your text here",
    "example.com/placeholder", "click here", "Lorem Ipsum"];
  PAGES.concat(SHIPPED_JS).concat(SHIPPED_DATA).forEach(function (f) {
    var text = HTML[f] || JSRC[f];
    if (text === null) { bad.push(f + " is missing"); return; }
    needles.forEach(function (n) {
      if (text.toLowerCase().indexOf(n.toLowerCase()) !== -1) { bad.push(f + " contains '" + n + "'"); }
    });
    if (/\bconsole\.log\(/.test(text)) { bad.push(f + " logs to the console"); }
    if (/\bdebugger\b/.test(text)) { bad.push(f + " contains a debugger statement"); }
    if (text.indexOf("\r") !== -1) { bad.push(f + " has CRLF line endings"); }
  });
  var prose = PAGES.map(function (p) { return visibleText(HTML[p] || ""); }).join(" ");
  ["demo", "dummy", "fake", "sample data", "test data", "tbd"].forEach(function (n) {
    if (new RegExp("\\b" + n + "\\b", "i").test(prose)) { bad.push("visible page copy contains '" + n + "'"); }
  });
  return bad.length ? listProblems(bad) : null;
});

ok("U32", "the layout is written to survive 390px: guarded tracks, no fixed-width shells", function () {
  var bad = [];
  var grids = (CSS_SITE.match(/grid-template-columns:[^;]+;/g) || []).concat(CSS_MAIN.match(/grid-template-columns:[^;]+;/g) || []);
  if (grids.length < 20) { bad.push("only " + grids.length + " grid declarations found — the parser missed the stylesheets"); }
  /* An fr track is only safe if its minimum is capped: minmax(0, …) lets it
     shrink, and minmax(min(100%, Npx), 1fr) lets a repeating track fold to the
     container instead of pushing 390px wide. Anything else overflows. */
  grids.forEach(function (decl) {
    if (decl.indexOf("fr") === -1) { return; }
    var capped = decl.indexOf("minmax(0") !== -1 || decl.indexOf("minmax(var") !== -1 ||
      /minmax\(\s*min\(\s*100%\s*,/.test(decl);
    if (!capped) { bad.push("an unguarded track can be pushed wider than its column: " + decl.trim()); }
    if (/repeat\(auto-/.test(decl) && !/minmax\(\s*min\(\s*100%\s*,/.test(decl)) {
      bad.push("a repeating track has no 100% cap, so it cannot fold on a phone: " + decl.trim());
    }
  });
  if ((CSS_SITE.match(/@media/g) || []).length < 6) { bad.push("the marketing stylesheet has almost no breakpoints"); }
  /* A wide element survives 390px only if something scrolls it. The guard lives
     with the shared primitives, not the marketing layer, so both are read. */
  if (CSS_SITE.indexOf("overflow-x") === -1 && CSS_MAIN.indexOf("overflow-x") === -1) {
    bad.push("nothing clips or scrolls a wide table or panel");
  }
  if (!/overflow-x:\s*auto/.test(CSS_MAIN)) { bad.push("the scroll guard is not overflow-x: auto"); }
  if (CSS_MAIN.indexOf("--tap: 44px") === -1) { bad.push("the touch target token is not 44px"); }
  if (CSS_MAIN.indexOf("prefers-reduced-motion") === -1 && CSS_SITE.indexOf("prefers-reduced-motion") === -1) {
    bad.push("motion is not reduced for people who ask for it");
  }
  if (!/max-width:\s*390|390px/.test(CSS_SITE + CSS_MAIN) && CSS_SITE.indexOf("620px") === -1) {
    bad.push("no breakpoint below 620px");
  }
  return bad.length ? listProblems(bad) : null;
});

ok("U33", "a reader with scripting off is told what is missing instead of seeing a blank", function () {
  var bad = [];
  PAGES.forEach(function (page) {
    var html = HTML[page];
    if (!html) { return; }
    var slots = (html.match(/data-requires-record/g) || []).length;
    if (!slots) { bad.push(page + " has no record slot at all — did the page lose its content?"); return; }
    if (html.indexOf("<noscript>") === -1) { bad.push(page + " has " + slots + " script-only slots and says nothing about it"); }
    var forms = (html.match(/data-form="/g) || []).length;
    if (forms && html.indexOf("<noscript>") === -1) { bad.push(page + " ships a form with no non-script route"); }
    if (page === "properties.html" && !/name="method"|method="get"/.test(html)) {
      bad.push("the filter form has no GET fallback, so it is inert without scripting");
    }
    /* A live region is graded where the feedback actually lands. Validation
       messages and receipts are static markup; the toast layer and the results
       count are written by the scripts, so those are read from their sources. */
    (html.match(/data-form-status(?![^>]*aria-live)/g) || []).forEach(function () {
      bad.push(page + ": a form status region is not announced");
    });
    (html.match(/id="[a-z-]*receipt"(?![^>]*aria-live)/g) || []).forEach(function (m) {
      bad.push(page + ": " + m + " changes without a live region");
    });
  });
  var siteJs = JSRC["assets/site.js"] || "";
  if (siteJs.indexOf('setAttribute("aria-live", "polite")') === -1 || siteJs.indexOf('setAttribute("role", "status")') === -1) {
    bad.push("site.js builds its toast region without announcing itself");
  }
  if ((JSRC["assets/pages.js"] || "").indexOf('role="status"') === -1) {
    bad.push("the results bar repaints without a status role, so a screen reader never hears the count");
  }
  if (!PAGES.some(function (p) { return (HTML[p] || "").indexOf('aria-live="polite"') !== -1; })) {
    bad.push("no page ships a live region");
  }
  return bad.length ? listProblems(bad) : null;
});

ok("U34", "nothing on the pages states a count that belongs to the catalogue", function () {
  var bad = [];
  var re = /\b(\d{1,4})\s+(listings?|properties|areas|cities|offices|consultants|enquiries|years of)\b/gi;
  PAGES.forEach(function (page) {
    /* A section index is a design ornament, not a claim about the register, and
       it is always marked up as .num inside a kicker — so it is cut before the
       prose is searched. */
    var text = visibleText((HTML[page] || "").replace(/<span class="num">[^<]*<\/span>/g, ""));
    var m;
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      if (/\b20\d\d\b/.test(m[1])) { continue; }
      bad.push(page + ": '" + m[0] + "' is hand-counted; compute it from the record");
    }
  });
  var pagesCode = stripComments(JSRC["assets/pages.js"] || "");
  /* Positive control: if the stripper ate the code instead of the comments, the
     scan below would be silently vacuous. */
  if (pagesCode.indexOf("function figure(") === -1 || pagesCode.length < 4000) {
    bad.push("the comment pass removed real code from pages.js (" + pagesCode.length + " characters left) — the count scan cannot be trusted");
  }
  pagesCode.split("\n").forEach(function (line, i) {
    if (/\b\d+\s+(listings|properties)\b/.test(line) && line.indexOf("REC.properties.length") === -1) {
      bad.push("pages.js:" + (i + 1) + " hard-codes a count: " + line.trim().slice(0, 70));
    }
  });
  if (new RegExp(CAT.derived(REC.properties).total + "\\s+listings", "i").test(PAGES.map(function (p) { return HTML[p] || ""; }).join(" "))) {
    bad.push("the live listing total appears as literal copy somewhere");
  }
  return bad.length ? listProblems(bad) : null;
});

ok("U35", "the script tail is identical, complete and ordered everywhere", function () {
  var expected = ["data/properties.js", "data/manifest.js", "assets/crestline/icons.js", "assets/catalogue.js",
    "assets/validate.js", "assets/store.js", "assets/pages.js", "assets/site.js"];
  var bad = [];
  PAGES.forEach(function (page) {
    var html = HTML[page];
    if (!html) { return; }
    var srcs = tagsOf(html, "script").map(function (t) { return attrs(t).src; }).filter(Boolean);
    if (srcs.join() !== expected.join()) { bad.push(page + " loads " + srcs.join(", ")); }
    srcs.forEach(function (s) { if (!exists(s)) { bad.push(page + " loads " + s + ", which is not on disk"); } });
    var links = tagsOf(html, "link").map(function (t) { return attrs(t).href; }).filter(Boolean);
    links.forEach(function (l) { if (!/^assets\//.test(l)) { return; } if (!exists(l)) { bad.push(page + " links " + l + ", which is missing"); } });
    if (html.indexOf('rel="stylesheet"') === -1) { bad.push(page + " loads no stylesheet"); }
  });
  /* pages.js is loaded before site.js because site.js boots the page by asking
     CRESTLINE_PAGES for a controller; reversing the order yields a silent no-op. */
  if (expected.indexOf("assets/site.js") < expected.indexOf("assets/pages.js")) { bad.push("the documented order is wrong"); }
  return bad.length ? listProblems(bad) : null;
});

ok("U36", "the page controllers only ever build paths and markup the manifest and the escaper cover", function () {
  var bad = [];
  var pages = JSRC["assets/pages.js"] || "";
  var siteJs = JSRC["assets/site.js"] || "";
  if (pages.indexOf("function figure(") === -1) { bad.push("pages.js has no figure() gate"); }
  var gate = /function figure\([\s\S]*?\n  \}/.exec(pages);
  if (!gate) { bad.push("figure() could not be located to be read"); }
  else if (gate[0].indexOf("FILES[path]") === -1 || gate[0].indexOf(": null") === -1) {
    bad.push("figure() hands back a path without checking it against the manifest");
  }
  var views = /function viewsFor\([\s\S]*?\n  \}/.exec(pages);
  if (!views) { bad.push("viewsFor() is gone"); }
  else if (views[0].indexOf("figure(") === -1) { bad.push("viewsFor() trusts the manifest's declared views without checking the file"); }
  /* The escaper is what makes every interpolated record field safe to write,
     so its own coverage is graded before the sinks that rely on it. */
  var escDecl = /function esc\(s\)[\s\S]*?\n  \}/.exec(siteJs);
  if (!escDecl) { bad.push("site.js has no esc() to grade"); }
  else {
    ["&", "<", ">", '"', "'"].forEach(function (ch) {
      var cls = /replace\(\/\[([^\]]*)\]\/g/.exec(escDecl[0]);
      if (!cls || cls[1].indexOf(ch) === -1) { bad.push("esc() does not neutralise " + JSON.stringify(ch)); }
    });
    var map = /var ESC_MAP = \{([\s\S]*?)\};/.exec(siteJs);
    if (!map) { bad.push("esc() has no entity table to read"); }
    else {
      ["&amp;", "&lt;", "&gt;", "&quot;", "&#39;"].forEach(function (ent) {
        if (map[1].indexOf(ent) === -1) { bad.push("ESC_MAP never emits " + ent); }
      });
    }
  }
  /* Which locals hold URL text, read from the assignments rather than a written
     list, so a new query parameter joins the population on its own. */
  var tainted = {};
  pages.split("\n").forEach(function (line) {
    var m = /var\s+([A-Za-z0-9_]+)\s*=.*(?:parseQuery\(|URLSearchParams\()/.exec(line);
    if (m) { tainted[m[1]] = 1; }
    var g = /var\s+([A-Za-z0-9_]+)\s*=\s*[A-Za-z0-9_.]+\.get\(/.exec(line);
    if (g) { tainted[g[1]] = 1; }
  });
  var names = Object.keys(tainted);
  if (!names.length) { bad.push("no URL-derived local was found — the taint scan has nothing to grade"); }
  if (names.indexOf("state") === -1) { bad.push("the parsed query object is not detected as URL-derived"); }
  function jsFnBody(src, name) {
    var at = src.indexOf("function " + name + "(");
    if (at === -1) { return null; }
    var next = src.indexOf("\n  function ", at + 1);
    return src.slice(at, next === -1 ? src.length : next);
  }
  /* Identifiers that live only inside quotes are markup, not data: the `city` in
     an href's "?city=" is not a read of the `city` local, and counting it turns
     every clean page red. */
  function blankStrings(text) {
    return text.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');
  }
  /* esc(), percent-encoding, the escaping helper and a predicate position are safe
     places for the value to sit. Blanking an assignment is only correct while
     grading a helper body: at a sink the assignment is the write itself, and
     swallowing it would hide slot.innerHTML = "<b>" + ref. */
  function neutralised(text, assign) {
    var out = blankStrings(text)
      .replace(/(?:CS\.)?esc\([^)]*\)/g, "E")
      .replace(/encodeURIComponent\([^)]*\)/g, "E")
      .replace(/(?:CS\.)?emptyState\([\s\S]*/g, "E")
      .replace(/[A-Za-z0-9_$.\[\]]+(?=\s*\?)/g, "P")
      .replace(/[A-Za-z0-9_$.\[\]]+(?=\s*(?:===|!==|==|&&|\|\|))/g, "P")
      .replace(/!\s*[A-Za-z0-9_$.\[\]]+/g, "P")
      .replace(/\bif\s*\(\s*[A-Za-z0-9_$.\[\]]+\s*\)/g, "P")
      .replace(/function\s*[A-Za-z0-9_]*\s*\([^)]*\)/g, "S");
    if (assign) {
      out = out.replace(/\bvar\s+[A-Za-z0-9_]+(\s*,\s*[A-Za-z0-9_]+)*\s*;/g, "D")
        .replace(/\bvar\s+[A-Za-z0-9_]+\s*=[^;\n]*/g, "A")
        .replace(/^[ \t]*[A-Za-z][A-Za-z0-9_$.\[\]]*\s*=[^=>\n][^\n]*/gm, "A");
    }
    return out.replace(/\.(?!innerHTML|outerHTML)[A-Za-z]+\s*=[^;\n]*/g, "T");
  }
  function bareRefs(text, name) {
    var re = new RegExp("(^|[^A-Za-z0-9_$.])" + name + "\\b", "g"), m, n = 0;
    while ((m = re.exec(text))) { n++; }
    return n;
  }
  function receivers(text, name) {
    var out = [], re = /([A-Za-z][A-Za-z0-9_]*)\(([^()]*)\)/g, m;
    while ((m = re.exec(text))) {
      if (new RegExp("(^|[^A-Za-z0-9_$.])" + name + "\\b").test(m[2])) { out.push(m[1]); }
    }
    return out;
  }
  /* A value does not stay in the variable it was read into. `var text = f[key]`
     moves it, and a helper receives it under its own parameter name, so the scan
     follows a direct copy or property read of something already dirty. It does not
     follow a value re-emitted by a call: that is graded inside the callee. */
  function closure(src, base) {
    var dirty = base.slice();
    var re = /(?:\bvar\s+|^|[;\n]\s*)([A-Za-z][A-Za-z0-9_]*)\s*=\s*([^;\n]*)/g;
    var guard = 0;
    while (guard++ < 8) {
      var grew = false;
      var hit;
      re.lastIndex = 0;
      while ((hit = re.exec(src))) {
        if (dirty.indexOf(hit[1]) !== -1) { continue; }
        var root = /^\s*([A-Za-z][A-Za-z0-9_$.]*)/.exec(neutralised(hit[2]));
        if (root && dirty.indexOf(root[1].split(".")[0]) !== -1) { dirty.push(hit[1]); grew = true; }
      }
      if (!grew) { break; }
    }
    return dirty;
  }
  function paramsOf(fnName, body) {
    var sig = new RegExp("^function\\s+" + fnName + "\\s*\\(([^)]*)\\)").exec(body);
    if (!sig) { return null; }
    return sig[1].split(",").map(function (s) { return s.trim(); }).filter(Boolean);
  }
  /* The sinks are whole assignment statements, not lines: a template written
     across fifteen lines is where the query value would leak. Each receiver the
     statement hands the value to is read too, to a depth of one. */
  function leaks(src) {
    var out = [];
    var stmts = src.match(/[\w.$]+\.innerHTML\s*=[\s\S]*?;\n/g) || [];
    if (stmts.length < 8) { out.push("only " + stmts.length + " HTML writes found — the sink scan is not reading the controllers"); }
    stmts.forEach(function (stmt) {
      var rhs = stmt.slice(stmt.indexOf("=") + 1);
      names.forEach(function (name) {
        var stripped = rhs;
        receivers(rhs, name).forEach(function (fn) {
          stripped = stripped.replace(new RegExp("\\b" + fn + "\\([^()]*\\)", "g"), "FLOW");
        });
        if (bareRefs(neutralised(stripped), name)) {
          out.push("an HTML write takes URL-derived " + name + " without escaping: " +
            stmt.split("\n")[0].trim().slice(0, 48));
        }
        receivers(rhs, name).forEach(function (fn) {
          var body = jsFnBody(src, fn);
          if (body === null) { out.push(fn + "() receives URL text but is not defined in pages.js"); return; }
          var params = paramsOf(fn, body);
          if (!params || !params.length) { out.push(fn + "() has no readable parameter list, so the hand-off cannot be graded"); return; }
          var carried = closure(body, params);
          var inner = body;
          carried.forEach(function (d) {
            receivers(body, d).forEach(function (g2) { inner = inner.replace(new RegExp("\\b" + g2 + "\\([^()]*\\)"), "FLOW"); });
          });
          carried.forEach(function (d) {
            if (bareRefs(neutralised(inner, true), d)) {
              out.push(fn + "() writes URL-derived " + d + " into markup without escaping it");
            }
          });
        });
      });
    });
    return out;
  }
  var found = leaks(pages);
  if (found.length) { bad.push.apply(bad, found); }
  /* An escape-scanner that cannot see a removed esc() is not a scanner. Plant the
     defect in a copy and require this same analysis to name it. */
  var mutant = pages.replace("+ esc(state.q) +", "+ state.q +");
  if (mutant === pages) { bad.push("the escape control could not be planted: esc(state.q) is no longer concatenated in paint()"); }
  else if (!leaks(mutant).length) { bad.push("deleting esc(state.q) left the sink scan green, so it cannot detect an unescaped query value"); }
  var mutant2 = pages.replace('": " + esc(text)', '": " + text');
  if (mutant2 === pages) { bad.push("the helper control could not be planted inside chipHTML()"); }
  else if (!leaks(mutant2).length) { bad.push("chipHTML() returns a query value unescaped and the sink scan does not notice"); }
  var empty = /function emptyState\([\s\S]*?\n  \}/.exec(siteJs);
  if (!empty) { bad.push("emptyState() could not be read, so its escaping is unproven"); }
  else if (empty[0].indexOf("esc(title)") === -1 || empty[0].indexOf("esc(body)") === -1) {
    bad.push("emptyState() writes its title or body without escaping");
  }
  if (pages.indexOf("history.replaceState") !== -1 && pages.indexOf("try") === -1) {
    bad.push("a URL write is not guarded, which throws on some file:// browsers");
  }
  if (siteJs.indexOf("showDataFailure") === -1) { bad.push("the data failure path is not reachable"); }
  return bad.length ? listProblems(bad) : null;
});

/* ============================================================================
   7. stylesheet reachability
   ========================================================================== */

ok("U37", "every declared class is drawn, built by concatenation, or named in the reserve", function () {
  var bad = [];
  var declared = [];
  var seen = {};
  [[CSS_MAIN, "crestline.css"], [CSS_SITE, "site.css"]].forEach(function (pair) {
    (pair[0].match(/\.[A-Za-z][A-Za-z0-9_-]*/g) || []).forEach(function (c) {
      var name = c.slice(1);
      if (!seen[name]) { seen[name] = 1; declared.push({ name: name, file: pair[1] }); }
    });
  });
  if (declared.length < 120) { bad.push("only " + declared.length + " classes parsed — the selector reader is broken"); }
  var chromeSrc = ["chrome_top.html", "chrome_scripts.html", "chrome_footer.html"]
    .concat(PAGES.map(function (p) { return "body_" + (p === "index.html" ? "home" : p.replace(".html", "")) + ".html"; }))
    .map(function (f) { return exists("tools", "chrome", f) ? read("tools", "chrome", f) : ""; })
    .join("|");
  var corpus = PAGES.map(function (p) { return HTML[p] || ""; }).join("\n") + "\n" +
    SHIPPED_JS.concat(SHIPPED_DATA).map(function (f) { return JSRC[f] || ""; }).join("\n") + "\n" +
    chromeSrc + "\n" +
    (exists("data/properties.json") ? read("data/properties.json") : "");
  /* A modifier assembled as stem + "--" + kind is drawn even though no literal
     carries its full name, so the scan cannot call live CSS dead. */
  var stems = {};
  SHIPPED_JS.forEach(function (f) {
    var src = JSRC[f] || "";
    var stemRe = /["'][^"']*?([A-Za-z][A-Za-z0-9-]*)--["']/g;
    var hit;
    while ((hit = stemRe.exec(src))) { stems[hit[1]] = 1; }
  });
  var reserve = {};
  (CSS_MAIN.match(/RESERVE-OPS:[^\n]*/g) || []).forEach(function (line) {
    line.slice("RESERVE-OPS:".length).trim().split(/\s+/).forEach(function (n) { if (n) { reserve[n] = 1; } });
  });
  if (Object.keys(reserve).length < 5) {
    bad.push("the reserve holds " + Object.keys(reserve).length + " entries — an emptied reserve would make this row meaningless");
  }
  var dead = declared.filter(function (d) {
    if (corpus.indexOf(d.name) !== -1) { return false; }
    if (reserve[d.name]) { return false; }
    var mod = /^([A-Za-z][A-Za-z0-9-]*)--([A-Za-z0-9-]+)$/.exec(d.name);
    return !(mod && stems[mod[1]] && corpus.indexOf('"' + mod[2] + '"') !== -1);
  });
  if (dead.length) {
    bad.push(dead.length + " classes are declared and unreachable: " +
      dead.map(function (d) { return d.name + " (" + d.file + ")"; }).slice(0, 6).join(", "));
  }
  /* The dead test above reads the whole corpus as free text, which is generous on
     purpose. The reserve conflict below may not be generous: the word "acceptable"
     in a listing paragraph is not the .table class being drawn. */
  var tokens = {};
  var tokRe = /(?:class|className)\s*=?\s*"([^"]*)"|classList\.(?:add|remove|toggle)\(\s*"([^"]*)"/g;
  var tok;
  var tokSrc = corpus;
  while ((tok = tokRe.exec(tokSrc))) {
    (tok[1] || tok[2] || "").split(/\s+/).forEach(function (t) { if (t) { tokens[t] = 1; } });
  }
  if (!tokens.pcard || !tokens.masthead__row) {
    bad.push("the token reader found neither .pcard nor .masthead__row — it is not reading the class attributes");
  }
  if (tokens.table) { bad.push("the token reader took the word table in prose for the .table class"); }
  Object.keys(reserve).forEach(function (name) {
    if (!seen[name]) { bad.push("the reserve names " + name + ", which no stylesheet declares any more"); }
    if (tokens[name]) { bad.push(name + " is reserved for the operations desk but this site draws it — retire the entry"); }
  });
  return bad.length ? listProblems(bad) : null;
});

ok("U38", "no page writes a class name no stylesheet declares", function () {
  var bad = [];
  var declared = {};
  [CSS_MAIN, CSS_SITE].forEach(function (css) {
    (css.match(/\.[A-Za-z][A-Za-z0-9_-]*/g) || []).forEach(function (c) { declared[c.slice(1)] = 1; });
  });
  var built = 0;
  PAGES.forEach(function (page) {
    var html = HTML[page];
    if (!html) { return; }
    var ghost = {};
    (html.match(/class="([^"'{}]+)"/g) || []).forEach(function (m) {
      built++;
      m.slice(7, -1).split(/\s+/).forEach(function (name) {
        if (name && !declared[name]) { ghost[name] = 1; }
      });
    });
    Object.keys(ghost).forEach(function (name) { bad.push(page + " uses ." + name + ", which no stylesheet declares"); });
  });
  if (built < 200) { bad.push("only " + built + " class attributes read — the page scan is not looking at the shipped markup"); }
  return bad.length ? listProblems(bad) : null;
});

/* ============================================================================
   report
   ========================================================================== */

var rows = ONLY.length ? ROWS.filter(function (r) { return ONLY.indexOf(r.id) !== -1; }) : ROWS;
var passed = ROWS.filter(function (r) { return r.pass; }).length;

console.log("root=" + ROOT.replace(/\\/g, "/"));
console.log("record=" + REC.properties.length + " properties, " + REC.services.length + " services, " +
  MAN.files.length + " manifest files, " + Object.keys(ICONS).length + " glyphs");
rows.forEach(function (r) {
  console.log((r.pass ? "PASS " : "FAIL ") + r.id + " " + r.desc + (r.detail ? "\n       -> " + r.detail : ""));
});
if (ONLY.length) {
  console.log("FILTERED " + rows.length + "/" + ROWS.length + " selected");
}
console.log("SCORE " + passed + "/" + ROWS.length);
process.exit(passed === ROWS.length ? 0 : 1);
