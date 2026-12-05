/* ============================================================================
   Crestline Operations — derived figures
   ----------------------------------------------------------------------------
   Every number the desk prints is computed here from the records that exist.
   There is no constant in this file that becomes a headline figure, and no
   series that a chart could draw from anything but a queue row.

   Where a figure cannot be derived, it is not shown. Two examples worth
   naming, because a dashboard usually invents both:

   * A funnel (logged -> contacted -> viewing -> won) is not derivable. A
     record stores the status it is in now and when it got there, not the
     statuses it passed through, so "everyone who was contacted went on to
     view" would be a story told around missing data. The reports page shows
     the status mix as it is and a closed rate that follows from it.
   * A conversion rate against footfall has no footfall figure to divide by.

   CAT (assets/catalogue.js) is the shared computation layer with the public
   site, so money formatting, band arithmetic and the property aggregates are
   the same code the website runs and cannot disagree with.
   ========================================================================== */

var CRESTLINE_OPS_METRICS = (function () {
  "use strict";

  var DAY = 86400000;

  /* Reached through functions, not captured at load: tests/unit.js requires
     these modules after assigning the globals, and a browser loads them in
     script order. Either way the object looked up is the one the other product
     ships. */
  function catalogue() {
    return (typeof CRESTLINE_CATALOGUE !== "undefined") ? CRESTLINE_CATALOGUE : null;
  }

  function store() {
    return (typeof CRESTLINE_OPS_STORE !== "undefined") ? CRESTLINE_OPS_STORE : null;
  }

  function days(isoA, isoB) {
    return (new Date(isoB).getTime() - new Date(isoA).getTime()) / DAY;
  }

  function countBy(records, keyFn) {
    var out = {};
    records.forEach(function (r) {
      var k = keyFn(r);
      if (k === null || k === undefined || k === "") { return; }
      out[k] = (out[k] || 0) + 1;
    });
    return out;
  }

  /* Ordered by the vocabulary in the store rather than by count, so the bar
     chart and the table read in workflow order and a refresh cannot reorder
     the page. */
  function byVocabulary(counts, order) {
    return order.filter(function (k) { return counts[k]; })
      .map(function (k) { return { k: k, v: counts[k] }; });
  }

  function sortedCounts(counts) {
    return Object.keys(counts).map(function (k) { return { k: k, v: counts[k] }; })
      .sort(function (a, b) { return b.v - a.v || (a.k < b.k ? -1 : 1); });
  }

  /* --- the queue ---------------------------------------------------------- */

  function enquirySummary(records, now) {
    var base = typeof now === "number" ? now : Date.now();
    var st = store();
    var statuses = st ? st.STATUS_ORDER : [];
    var open = records.filter(function (r) { return st && st.isOpen(r.status); });
    var closed = records.filter(function (r) { return r.status === "Resolved" || r.status === "Withdrawn"; });
    var oldest = open.reduce(function (acc, r) {
      return !acc || r.createdAt < acc.createdAt ? r : acc;
    }, null);
    return {
      total: records.length,
      byStatus: byVocabulary(countBy(records, function (r) { return r.status; }), statuses),
      open: open.length,
      resolved: records.filter(function (r) { return r.status === "Resolved"; }).length,
      withdrawn: records.filter(function (r) { return r.status === "Withdrawn"; }).length,
      closedRate: records.length ? closed.length / records.length : null,
      byCity: sortedCounts(countBy(records, function (r) { return r.city; })),
      byService: sortedCounts(countBy(records, function (r) { return r.service; })),
      byIntent: sortedCounts(countBy(records, function (r) { return r.intent; })),
      fromSite: records.filter(function (r) { return !r.demo; }).length,
      demo: records.filter(function (r) { return r.demo === true; }).length,
      oldestOpenRef: oldest ? oldest.ref : null,
      oldestOpenDays: oldest ? Math.floor(days(oldest.createdAt, new Date(base).toISOString())) : null
    };
  }

  /* Median, not mean: one enquiry left sitting for three weeks would drag an
     average into a figure that describes nobody. null is returned when there
     is nothing to measure, and the panel says so instead of showing zero. */
  function responseDays(records) {
    var spans = records.filter(function (r) { return r.statusAt && r.status !== "New"; })
      .map(function (r) { return days(r.createdAt, r.statusAt); })
      .filter(function (d) { return d >= 0; })
      .sort(function (a, b) { return a - b; });
    if (!spans.length) { return { n: 0, median: null, worst: null }; }
    var mid = Math.floor(spans.length / 2);
    var median = spans.length % 2 ? spans[mid] : (spans[mid - 1] + spans[mid]) / 2;
    return { n: spans.length, median: median, worst: spans[spans.length - 1] };
  }

  /* Seven-day windows counting back from the day the desk is opened. Buckets
     are relative to `now` because the demo queue is authored in offsets, and a
     fixed calendar grid would empty out as soon as the build is opened later. */
  function weekly(records, now, weeks, dateFn) {
    var base = typeof now === "number" ? now : Date.now();
    var pick = dateFn || function (r) { return r.createdAt; };
    var out = [];
    for (var i = weeks - 1; i >= 0; i--) {
      var hi = base - i * 7 * DAY;
      var lo = hi - 7 * DAY;
      out.push({
        label: i === 0 ? "this week" : i + "w back",
        lo: lo, hi: hi,
        v: records.filter(function (r) {
          var t = new Date(pick(r)).getTime();
          return t > lo && t <= hi;
        }).length
      });
    }
    return out;
  }

  /* Notes are the only desk-side work this build can count honestly: each one
     names the consultant who wrote it and the record it belongs to. */
  function workload(records) {
    var by = {};
    records.forEach(function (r) {
      (r.notes || []).forEach(function (n) {
        if (!n.by) { return; }
        by[n.by] = by[n.by] || { notes: 0, touched: {} };
        by[n.by].notes++;
        by[n.by].touched[r.ref] = true;
      });
    });
    return Object.keys(by).map(function (code) {
      return { code: code, notes: by[code].notes, enquiries: Object.keys(by[code].touched).length };
    }).sort(function (a, b) { return b.notes - a.notes || (a.code < b.code ? -1 : 1); });
  }

  /* --- the register ------------------------------------------------------- */

  /* Property aggregates come from the shared catalogue layer so the desk and
     the public site cannot print different figures for the same stock. The
     desk-only additions are what the desk itself changed. */
  function propertySummary(records) {
    var cat = catalogue();
    var st = store();
    var d = cat ? cat.derived(records) : null;
    return {
      derived: d,
      total: records.length,
      byStatus: byVocabulary(countBy(records, function (r) { return r.status; }),
        st ? st.PROPERTY_STATUSES : []),
      fromDesk: records.filter(function (r) { return r.source === "desk"; }).length,
      edited: records.filter(function (r) { return r.editedAt; }).length,
      withoutDrawing: records.filter(function (r) { return !r.elevation; }).length,
      byCity: sortedCounts(countBy(records, function (r) { return r.city; })),
      byType: sortedCounts(countBy(records, function (r) { return r.type; })),
      byPurpose: sortedCounts(countBy(records, function (r) { return r.purpose; }))
    };
  }

  /* A listing's age is a fact the register carries (dayListed), so the desk can
     say which stock is going stale without inventing a traffic figure. */
  function staleListings(records, now, overDays) {
    var base = typeof now === "number" ? now : Date.now();
    var limit = overDays || 45;
    return records.map(function (r) {
      if (!r.dayListed) { return null; }
      var age = Math.floor(days(r.dayListed + "T00:00:00.000Z", new Date(base).toISOString()));
      return age >= limit ? { ref: r.ref, title: r.title, city: r.city, days: age } : null;
    }).filter(Boolean).sort(function (a, b) { return b.days - a.days; });
  }

  /* The rent roll the desk actually holds: the yearly asking rents in the
     lettings stock, at the prices in the records. Shortlets are quoted per
     night and are left out rather than multiplied into an annual figure they
     never claim; the page says which of the two bases it is adding up. */
  function rentRoll(records) {
    var lettings = records.filter(function (r) { return r.purpose === "To rent"; });
    var rows = lettings.filter(function (r) { return r.priceUnit === "₦ per year"; });
    return {
      count: rows.length,
      total: rows.reduce(function (s, r) { return s + Number(r.price || 0); }, 0),
      nightly: lettings.length - rows.length
    };
  }

  /* --- the queue as a table ---------------------------------------------- */

  var QUEUE_SORTS = ["newest", "oldest", "status", "city", "name"];

  function filterEnquiries(records, f) {
    var q = (f.q || "").trim().toLowerCase();
    var terms = q ? q.split(/\s+/) : [];
    var st = store();
    return records.filter(function (r) {
      if (f.status && r.status !== f.status) { return false; }
      if (f.city && r.city !== f.city) { return false; }
      if (f.service && r.service !== f.service) { return false; }
      if (f.propertyRef && r.propertyRef !== f.propertyRef) { return false; }
      if (f.scope === "open" && !(st && st.isOpen(r.status))) { return false; }
      if (f.scope === "closed" && !(r.status === "Resolved" || r.status === "Withdrawn")) { return false; }
      if (f.scope === "unassigned" && (r.notes || []).length) { return false; }
      if (terms.length) {
        var hay = [r.ref, r.name, r.phone, r.email, r.propertyRef, r.city, r.service, r.intent, r.message,
          (r.notes || []).map(function (n) { return n.text; }).join(" ")].join(" ").toLowerCase();
        for (var i = 0; i < terms.length; i++) {
          if (hay.indexOf(terms[i]) === -1) { return false; }
        }
      }
      return true;
    });
  }

  /* Workflow order comes from the store's own vocabulary, so a status added
     there is ordered here without a second list being remembered. */
  function statusRank(status) {
    var st = store();
    var i = st ? st.STATUS_ORDER.indexOf(status) : -1;
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  }

  function sortEnquiries(records, sort) {
    var list = records.slice();
    if (sort === "oldest") { return list.sort(function (a, b) { return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0; }); }
    if (sort === "status") {
      return list.sort(function (a, b) {
        return (statusRank(a.status) - statusRank(b.status)) || (a.createdAt < b.createdAt ? 1 : -1);
      });
    }
    if (sort === "city") { return list.sort(function (a, b) { return String(a.city).localeCompare(String(b.city)); }); }
    if (sort === "name") { return list.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); }); }
    return list.sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0; });
  }

  /* One function for the two things a desk does to a queue: cut it down, then
     order what is left. Views call this so a filter and a sort cannot be
     applied in different orders in different places. */
  function queue(records, f) {
    return sortEnquiries(filterEnquiries(records, f || {}), (f && f.sort) || "newest");
  }

  /* --- charts ------------------------------------------------------------- */

  /* A chart is drawn from a series, and a series is only built from rows that
     exist. If the sum of a chart's values is not the population it claims,
     tests/unit.js fails the row rather than the arithmetic. */
  /* The website's own price bands applied to the desk's stock, so a bar on the
     reports page and a filter chip on the listings page count the same bracket
     — one definition in the shared catalogue layer, used by two products.
     Bands within a group are half-open and contiguous, and a group is chosen by
     purpose, so a record with a price falls in exactly one bar. Anything that
     does not is counted in `excluded` and shown, rather than left out quietly
     while the bars claim to describe the stock. */
  function bandCounts(records) {
    var cat = catalogue();
    if (!cat) { return { groups: [], counted: 0, excluded: records.length }; }
    var excluded = 0;
    var countedTotal = 0;
    var groups = cat.PRICE_BANDS.map(function (g) {
      var rows = records.filter(function (r) { return r.purpose === g.purpose; });
      var counted = 0;
      var bands = g.bands.map(function (b) {
        var v = rows.filter(function (r) {
          var p = Number(r.price || 0);
          return p >= b.min && (b.max === null || p < b.max);
        }).length;
        counted += v;
        return { label: b.label, value: b.value, v: v };
      });
      excluded += rows.length - counted;
      countedTotal += counted;
      return { purpose: g.purpose, label: g.label, bands: bands, counted: counted };
    }).filter(function (g) { return g.counted; });
    return { groups: groups, counted: countedTotal, excluded: excluded };
  }

  function reports(records, props, now) {
    var sum = enquirySummary(records, now);
    var stock = propertySummary(props);
    return {
      statusMix: sum.byStatus,
      citySplit: sum.byCity,
      intentSplit: sum.byIntent.slice(0, 6),
      weeklyLogged: weekly(records, now, 4),
      weeklyMoved: weekly(records.filter(function (r) { return r.statusAt; }), now, 4, function (r) { return r.statusAt; }),
      stockMix: stock.byStatus,
      stockByCity: stock.byCity,
      priceBands: bandCounts(props),
      response: responseDays(records),
      totals: {
        enquiries: sum.total,
        open: sum.open,
        listings: stock.total,
        available: stock.derived ? stock.derived.available : 0,
        rentRoll: rentRoll(props).total
      }
    };
  }

  return {
    DAY: DAY,
    days: days,
    countBy: countBy,
    sortedCounts: sortedCounts,
    enquirySummary: enquirySummary,
    responseDays: responseDays,
    weekly: weekly,
    workload: workload,
    propertySummary: propertySummary,
    staleListings: staleListings,
    rentRoll: rentRoll,
    bandCounts: bandCounts,
    QUEUE_SORTS: QUEUE_SORTS,
    filterEnquiries: filterEnquiries,
    sortEnquiries: sortEnquiries,
    queue: queue,
    reports: reports
  };
})();

if (typeof window !== "undefined") { window.CRESTLINE_OPS_METRICS = CRESTLINE_OPS_METRICS; }
if (typeof module !== "undefined" && module.exports) { module.exports = CRESTLINE_OPS_METRICS; }
