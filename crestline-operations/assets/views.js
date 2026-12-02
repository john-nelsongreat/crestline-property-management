/* ============================================================================
   Crestline Operations — the views
   ----------------------------------------------------------------------------
   One function per route, each returning { kicker, title, html }. Three rules:

   * A figure is read from assets/metrics.js, and metrics reads it from stored
     records. No literal in this file becomes a headline number. Where a figure
     cannot be derived, the panel says what is missing instead of showing a zero.
   * Anything that came from a record passes through esc(). An enquiry's name,
     message and notes were typed into the public form by whoever filled it in,
     so this file is where that input is first rendered.
   * No inline styles. Every class drawn here is declared in assets/app.css or in
     the shared assets/crestline.css, which tests/unit.js row O06 enforces in
     both directions: an undeclared class is broken styling, and a declared class
     nothing draws is a design system drifting from the product.

   The route table below is also what the side rail is built from, so a view
   cannot be reachable in the URL and invisible in the interface.
   ========================================================================== */

var CRESTLINE_OPS_VIEWS = (function () {
  "use strict";

  function U() { return CRESTLINE_OPS_UI; }
  function M() { return CRESTLINE_OPS_METRICS; }
  function S() { return CRESTLINE_OPS_STORE; }
  function CAT() { return CRESTLINE_CATALOGUE; }
  function REC() { return CRESTLINE; }
  /* The form vocabularies are validated by assets/forms.js, so they are rendered
     from the same module: a select that offers a value the validator would refuse
     is a form that cannot be submitted, and a value the validator allows but the
     select never offers is a rule nothing can reach. */
  function F() { return CRESTLINE_OPS_FORMS; }

  var ROUTES = [
    { route: "dashboard", label: "Desk", icon: "grid" },
    { route: "enquiries", label: "Enquiry queue", icon: "mail", pending: true },
    { route: "properties", label: "Property register", icon: "building" },
    { route: "reports", label: "Reports", icon: "chart" }
  ];

  var QUEUE_SCOPES = [
    { v: "", k: "Everything" },
    { v: "open", k: "Open" },
    { v: "closed", k: "Closed" },
    { v: "unassigned", k: "No notes yet" }
  ];

  var QUEUE_SORT_LABELS = {
    newest: "Newest first", oldest: "Oldest first", status: "Workflow order",
    city: "Office", name: "Name"
  };

  var REGISTER_SORTS = [
    { v: "newest", k: "Recently listed first" }, { v: "oldest", k: "Longest listed first" },
    { v: "price", k: "Price, high to low" }, { v: "title", k: "Title" }, { v: "status", k: "Availability" }
  ];

  /* --- builders ---------------------------------------------------------- */

  function esc(s) { return U().esc(s); }

  function panel(o) {
    return '<section class="panel"><div class="panel__head"><h2>' + esc(o.title) + "</h2>" +
      (o.note ? '<p class="panel__note">' + o.note + "</p>" : "") +
      (o.tools ? '<div class="panel__tools">' + o.tools + "</div>" : "") +
      "</div>" +
      '<div class="panel__body' + (o.flush ? " panel__body--flush" : "") + '">' + o.body + "</div>" +
      (o.foot ? '<div class="panel__foot">' + o.foot + "</div>" : "") +
      "</section>";
  }

  /* One table builder for every list on the desk, with a required caption: a
     data table without one is announced as an unlabelled grid. */
  function table(caption, head, rows) {
    return '<div class="table-wrap"><table class="table"><caption class="sr-only">' + esc(caption) +
      "</caption><thead><tr>" +
      head.map(function (h) { return "<th scope=\"col\">" + esc(h) + "</th>"; }).join("") +
      "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div>";
  }

  function attr(name, value) { return ' data-' + name + '="' + esc(value) + '"'; }

  /* The last-touched instant, which is the only age a desk acts on: an enquiry
     logged twenty days ago that somebody answered yesterday is not twenty days
     stale. Returns a day count, or null with nothing to measure, or a negative
     number for a record stamped ahead of this clock.

     The branches are written per type rather than as one `x.at || x` because a
     bare `x.at` on an ISO string is not undefined — it is the String.prototype.at
     method, which is truthy and turns every timestamp into NaN. Unparseable
     stamps are dropped instead of poisoning the maximum, so a damaged record
     reads "no date" rather than a number nobody can reproduce. */
  function waitedDays(record, now) {
    var stamps = [record.createdAt, record.statusAt].filter(iso);
    (record.notes || []).forEach(function (n) { if (n && iso(n.at)) { stamps.push(n.at); } });
    var times = stamps.map(function (t) { return new Date(t).getTime(); }).filter(function (t) { return !isNaN(t); });
    if (!times.length) { return null; }
    return Math.floor((now - Math.max.apply(null, times)) / 86400000);
  }

  function iso(v) { return typeof v === "string" && v; }

  function ageCell(record, now) {
    var days = waitedDays(record, now);
    if (days === null) { return '<span class="age">no date</span>'; }
    if (days < 0) { return '<span class="age">dated ahead</span>'; }
    var cls = days >= 5 ? "age age--hot" : days <= 1 ? "age age--cold" : "age";
    return '<span class="' + cls + '">' + (days === 0 ? "today" : U().dayCount(days)) + "</span>";
  }

  function waitedPhrase(record, now) {
    var days = waitedDays(record, now);
    if (days === null) { return "no date on the record"; }
    if (days < 0) { return "dated ahead of this clock"; }
    return U().dayCount(days) + " since anything was recorded";
  }

  function selectField(name, label, value, options) {
    return '<div class="field"><label class="label" for="f-' + esc(name) + '">' + esc(label) + "</label>" +
      '<select class="select" id="f-' + esc(name) + '"' + attr("filter", name) + ">" +
      options.map(function (o) {
        return '<option value="' + esc(o.v) + '"' + (o.v === value ? " selected" : "") + ">" + esc(o.k) + "</option>";
      }).join("") + "</select></div>";
  }

  /* Facet options are built from the values the records actually hold, so a
     service nobody has asked about never appears in the filter list, and the
     count next to each label is the queue's own. */
  function facetOptions(counts, allLabel) {
    var out = [{ v: "", k: allLabel }];
    counts.forEach(function (d) { out.push({ v: d.k, k: d.k + " (" + d.v + ")" }); });
    return out;
  }

  function chipSet(label, name, value, items) {
    return '<div class="field"><span class="label">' + esc(label) + '</span><div class="link-row">' +
      items.map(function (it) {
        return '<button type="button" class="chip"' + attr("filter", name) + attr("value", it.v) +
          ' aria-pressed="' + (it.v === value ? "true" : "false") + '">' + esc(it.k) + "</button>";
      }).join("") + "</div></div>";
  }

  function statusSet(statuses, current, action, ref) {
    return '<div class="status-set">' + statuses.map(function (s) {
      return '<button type="button" class="chip"' + attr("action", action) + attr("value", s) + attr("ref", ref) +
        ' aria-pressed="' + (s === current ? "true" : "false") + '">' + esc(s) + "</button>";
    }).join("") + "</div>";
  }

  /* --- the rail ---------------------------------------------------------- */

  function nav(state) {
    var sum = M().enquirySummary(state.records, state.now);
    return ROUTES.map(function (r) {
      var current = state.view === r.route ||
        (r.route === "enquiries" && (state.view === "enquiry" || state.view === "new-enquiry")) ||
        (r.route === "properties" && (state.view === "property" || state.view === "new-property"));
      return '<a class="rail__link" href="#/' + r.route + '"' + (current ? ' aria-current="page"' : "") + ">" +
        '<span class="ico-slot">' + U().icon(r.icon) + "</span>" + esc(r.label) +
        (r.pending && sum.open ? '<span class="rail__count">' + sum.open + "</span>" : "") + "</a>";
    }).join("");
  }

  /* Three states a local store can really be in, said plainly. The third is the
     one an application normally hides behind an empty screen. */
  var STORAGE_COPY = {
    unavailable: "This browser is not giving the desk anywhere to store records, so anything changed here is lost when the page closes.",
    blocked: "Storage is switched off in this browser, so the desk is showing this session only and nothing written here survives a reload.",
    corrupt: "The queue saved in this browser cannot be read, so the desk is working from what it could parse. " +
      "Resetting is refused while that is true: a reset keeps every enquiry that is not demo data, and it can " +
      "only make that promise about records it can actually see. Nothing has been overwritten.",
    "write-failed": "The desk could not write its last change to this browser. It is on screen and not on disk — try again, or reset if it keeps happening."
  };

  function storageNotice(state) {
    if (!state.problem) { return ""; }
    return '<p class="notice notice--bad"><span>' + U().icon("alert", "ico--sm") + "</span><span>" +
      esc(STORAGE_COPY[state.problem] || "The desk could not read its stored records.") + "</span></p>";
  }

  function kpi(k, v, s, pending) {
    return '<article class="kpi"><p class="kpi__k">' + esc(k) + '</p><p class="kpi__v' +
      (pending ? " kpi__v--pending" : "") + '">' + v + '</p><p class="kpi__s">' + s + "</p></article>";
  }

  function figure(list, key) {
    var hit = list.filter(function (d) { return d.k === key; })[0];
    return hit ? hit.v : 0;
  }

  function consultant(code) {
    var rec = REC();
    return rec ? rec.consultants.filter(function (c) { return c.code === code; })[0] || null : null;
  }

  function personCell(code) {
    var who = consultant(code);
    if (!who) { return '<span class="cell-ref">' + esc(code || "unassigned") + "</span>"; }
    return '<span class="person"><span class="avatar avatar--sm" aria-hidden="true">' + U().initials(who.name) +
      '</span><span class="person__body"><span>' + esc(who.name) + "</span>" +
      '<span class="person__role">' + esc(who.role) + "</span></span></span>";
  }

  function findProp(state, ref) {
    if (!ref) { return null; }
    return state.props.filter(function (p) { return p.ref === ref; })[0] || null;
  }

  function publicLink(ref) {
    return '<a href="' + esc("../crestline-properties/property.html?ref=" + ref) + '" target="_blank" rel="noopener">' +
      U().icon("external", "ico--sm") + "See the public listing</a>";
  }

  /* --- 1. dashboard ------------------------------------------------------ */

  function dashboard(state) {
    var sum = M().enquirySummary(state.records, state.now);
    var stock = M().propertySummary(state.props);
    var rent = M().rentRoll(state.props);
    var resp = M().responseDays(state.records);
    var logged = M().weekly(state.records, state.now, 4);
    var moved = M().weekly(state.records.filter(function (r) { return r.statusAt; }), state.now, 4,
      function (r) { return r.statusAt; });
    var work = M().workload(state.records);
    var stale = M().staleListings(state.props, state.now, 45);
    var soonest = M().queue(state.records, { scope: "open", sort: "oldest" }).slice(0, 6);
    var fresh = state.activity.slice(0, 8);
    var newCount = figure(sum.byStatus, "New");
    var noted = work.reduce(function (a, b) { return a + b.notes; }, 0);

    var kpis = '<div class="grid grid--4">' +
      kpi("Open enquiries", sum.open, countPhrase(sum.byStatus) + ", of <b>" + sum.total + "</b> in the queue", true) +
      kpi("Awaiting a first reply", newCount,
        sum.oldestOpenRef ? "Longest untouched open record <b>" + esc(sum.oldestOpenRef) + "</b> at " +
          esc(U().dayCount(sum.oldestOpenDays)) : "Nothing sitting at New") +
      kpi("Listings available", stock.derived ? stock.derived.available : 0,
        sumPhrase(stock.byStatus) + " across " + stock.total + " records") +
      kpi("Yearly rent in hand", rent.total ? U().money(rent.total) : "—",
        rent.count + " " + U().plural(rent.count, "letting", "lettings") + " priced per year" +
        (rent.nightly ? ", " + rent.nightly + " quoted per night and left out" : "")) +
      "</div>";

    var queueRows = soonest.map(function (r) {
      return '<tr><td class="cell-ref">' + esc(r.ref) + "</td><td>" +
        U().hashLink("enquiry/" + r.ref, esc(r.name), "cell-title") +
        '<span class="cell-sub">' + esc(r.service) + "</span></td><td>" + U().statusBadge(r.status) +
        "</td><td>" + esc(r.city) + "</td><td>" + ageCell(r, state.now) + "</td></tr>";
    });

    var needResponse = panel({
      title: "Openest records",
      note: "Ordered by how long since anything was recorded against them",
      tools: U().hashLink("enquiries", "Open the queue " + U().icon("arrow-right", "ico--sm"), "btn btn--quiet btn--sm"),
      flush: true,
      body: queueRows.length ? table("The six open enquiries that have waited longest for a response",
        ["Ref", "Who", "Status", "Office", "Waiting"], queueRows)
        : U().empty("The queue is clear", "Every enquiry in this browser is resolved or withdrawn.")
    });

    var feed = fresh.length ? '<ol class="feed">' + fresh.map(function (a) {
      return '<li class="feed__i"><span class="feed__dot feed__dot--' + esc(a.kind) + '"></span><div>' +
        '<p class="feed__t">' + esc(a.detail) + "</p>" +
        '<p class="feed__m">' + esc(U().dateTime(a.at)) + " WAT · " + esc(a.kind) +
        (a.actor ? " · " + esc(a.actor) : "") + "</p></div></li>";
    }).join("") + "</ol>"
      : U().empty("No activity yet", "Events appear here as records are logged, moved or annotated.");

    var activityPanel = panel({
      title: "Activity in this browser",
      note: "Read back out of the queue, not kept as a separate history",
      body: feed,
      foot: state.activity.length + " events from " + sum.total + " records and " + stock.total + " listings"
    });

    var chart = panel({
      title: "Logged and moved, last four weeks",
      note: "Weeks count back from when the desk was opened",
      body: U().columns(logged.map(function (w, i) {
        return { label: w.label, a: w.v, b: moved[i] ? moved[i].v : 0 };
      }), {
        series: [{ key: "a", label: "logged", cls: "chart__bar" }, { key: "b", label: "status changed", cls: "chart__bar--alt" }],
        title: "Enquiries logged and status changes per week",
        aria: "Column chart: enquiries logged per week against status changes per week"
      }) + U().legend([{ k: "a", label: "logged" }, { k: "b", label: "status changed" }]) +
        U().srTable("Enquiries logged and moved per week", ["Week", "Logged", "Status changed"],
          logged.map(function (w, i) { return [w.label, w.v, moved[i] ? moved[i].v : 0]; })),
      foot: "A move is counted at the instant the record's status was set, so a record logged this week and moved last week sits in one column only."
    });

    var workloadPanel = panel({
      title: "Who is carrying the notes",
      note: "Consultant codes resolved against the register's roster",
      body: work.length ? table("Internal notes written per consultant",
        ["Consultant", "Notes", "Enquiries touched"],
        work.map(function (w) {
          return "<tr><td>" + personCell(w.code) + '</td><td class="num">' + w.notes + '</td><td class="num">' + w.enquiries + "</td></tr>";
        })) + U().barRows(work.map(function (w) {
          var who = consultant(w.code);
          return { k: who ? who.name : w.code, v: w.notes };
        }), noted, { shares: false })
        : '<p class="muted small">No internal notes have been written on this queue yet, so there is no workload to report.</p>',
      foot: work.length ? noted + " notes across " + sum.total + " records" : undefined
    });

    var stalePanel = panel({
      title: "Longest on the market",
      note: "Age measured from each listing's own published date",
      flush: true,
      body: stale.length ? table("The oldest listings still on the register",
        ["Ref", "Listing", "Office", "Availability", "On the market"],
        stale.slice(0, 5).map(function (s) {
          var p = findProp(state, s.ref);
          return '<tr><td class="cell-ref">' + esc(s.ref) + "</td><td>" +
            U().hashLink("property/" + s.ref, esc(s.title), "cell-title") + "</td><td>" + esc(s.city) + "</td><td>" +
            U().propBadge(p ? p.status : "") + "</td><td>" + esc(U().dayCount(s.days)) + "</td></tr>";
        }))
        : '<p class="muted small">Nothing on the register has been listed for 45 days or more.</p>',
      foot: stale.length ? "Threshold is 45 days, held in this build rather than configured anywhere." : undefined
    });

    var response = panel({
      title: "Time to first action",
      note: "Median of the spans the queue actually contains",
      body: resp.n ? '<p class="kpi__v">' + Math.round(resp.median * 24) + " hours</p>" +
        '<p class="kpi__s">' + resp.n + " of " + sum.total + " records have a status change recorded against them. " +
        "Longest span " + Math.round(resp.worst * 24) + " hours. Every one of those spans was authored by the demo " +
        "queue at a fixed one day, so the figure describes this data set and is not a measured service level.</p>"
        : '<p class="kpi__s">Nothing to measure: no record in this queue has a status change recorded against it.</p>'
    });

    return {
      kicker: "Crestline desk",
      title: "Overview",
      html: storageNotice(state) + kpis +
        '<div class="grid grid--2">' + needResponse + activityPanel + "</div>" +
        '<div class="grid grid--2">' + chart + workloadPanel + "</div>" +
        '<div class="grid grid--2">' + stalePanel + response + "</div>"
    };
  }

  function countPhrase(list) {
    return ["New", "Contacted", "Viewing booked"].map(function (k) {
      return figure(list, k) + " " + k.toLowerCase();
    }).join(" · ");
  }

  function sumPhrase(list) {
    return list.map(function (d) { return esc(d.k) + " <b>" + d.v + "</b>"; }).join(" · ");
  }

  /* --- 2. the queue ------------------------------------------------------ */

  function enquiriesView(state) {
    var f = state.queue;
    var rowsList = M().queue(state.records, f);
    var sum = M().enquirySummary(state.records, state.now);
    var counts = {
      status: M().sortedCounts(M().countBy(state.records, function (r) { return r.status; })),
      city: M().sortedCounts(M().countBy(state.records, function (r) { return r.city; })),
      service: M().sortedCounts(M().countBy(state.records, function (r) { return r.service; }))
    };

    var bar = panel({
      title: "Filters",
      note: "Every control narrows the same list; none of them is decorative",
      tools: U().button("clear-queue", U().icon("close", "ico--sm") + "Clear", "btn--quiet btn--sm") +
        U().button("new-enquiry", U().icon("plus", "ico--sm") + "Log an enquiry", "btn--brass btn--sm") +
        U().button("export-queue", U().icon("download", "ico--sm") + "Export CSV", "btn--quiet btn--sm"),
      body: '<form class="inline-form"' + attr("form", "queue") + ' novalidate>' +
        '<div class="field"><label class="label" for="f-q">Search</label>' +
        '<input class="input" id="f-q" type="search"' + attr("filter", "q") + ' value="' + esc(f.q) + '" ' +
        'placeholder="Name, phone, reference, message or note text"></div>' +
        chipSet("Show", "scope", f.scope, QUEUE_SCOPES) +
        selectField("status", "Status", f.status, facetOptions(counts.status, "Any status")) +
        selectField("city", "Office", f.city, facetOptions(counts.city, "Any office")) +
        selectField("service", "Service", f.service, facetOptions(counts.service, "Any service")) +
        selectField("sort", "Order", f.sort, M().QUEUE_SORTS.map(function (s) {
          return { v: s, k: QUEUE_SORT_LABELS[s] };
        })) +
        "</form>"
    });

    var rows = rowsList.map(function (r) {
      return '<tr><td class="cell-ref">' + esc(r.ref) + "</td><td>" +
        U().hashLink("enquiry/" + r.ref, esc(r.name), "cell-title") +
        '<span class="cell-sub">' + esc(r.phone || "no telephone given") + "</span></td><td>" +
        esc(r.intent || "not recorded") + "</td><td>" + U().statusBadge(r.status) + "</td><td>" + esc(r.service) + "</td><td>" + esc(r.city) +
        "</td><td>" + esc(U().dateTime(r.createdAt)) + "</td><td>" + ageCell(r, state.now) +
        '</td><td><div class="row-act">' +
        U().hashLink("enquiry/" + r.ref, U().icon("eye", "ico--sm") +
          '<span class="sr-only">Open ' + esc(r.ref) + "</span>", "icon-btn") + "</div></td></tr>";
    });

    var list = panel({
      title: "Queue",
      note: rowsList.length + " of " + sum.total + " records shown",
      flush: !!rows.length,
      body: rows.length ? table("Enquiries matching the filters",
        ["Ref", "Who", "Reason", "Status", "Service", "Office", "Logged (WAT)", "Waiting", "Open"], rows)
        : U().empty(
          sum.total ? "No enquiry matches those filters" : "The queue is empty",
          sum.total ? "Nothing in this browser's queue has that combination of status, office and search terms."
            : "Enquiries raised on the website arrive here. Demo records can be loaded from the side rail.")
    });

    var byStatus = panel({
      title: "Where the queue sits",
      note: "Ordered by the workflow the store declares",
      body: U().barRows(sum.byStatus, sum.total, {}) +
        U().srTable("Enquiries by status", ["Status", "Enquiries"],
          sum.byStatus.map(function (d) { return [d.k, d.v]; })) +
        '<p class="kpi__s">Closed rate ' +
        (sum.closedRate === null ? "not measurable" : Math.round(sum.closedRate * 100) + "%") +
        " — resolved and withdrawn records against " + sum.total + " in the queue.</p>"
    });

    var sources = panel({
      title: "Raised from",
      note: "Which side of the brand the record came in through",
      body: '<dl class="dl"><div><dt>Website form</dt><dd>' + sum.fromSite + "</dd></div>" +
        "<div><dt>Demo queue</dt><dd>" + sum.demo + "</dd></div>" +
        '<div><dt>Logged at the desk</dt><dd>' + (sum.fromSite - sum.demo) + "</dd></div></dl>" +
        '<p class="kpi__s">A record keeps the page it was raised from when the website wrote it, and a ' +
        "demo flag when this build shipped it, so a general enquiry is never counted as one attached to a listing.</p>"
    });

    return { kicker: "Enquiry management", title: "Enquiry queue",
      html: storageNotice(state) + bar + '<div class="grid grid--2">' + byStatus + sources + "</div>" + list };
  }

  /* --- 3. one enquiry ---------------------------------------------------- */

  function enquiryView(state, ref) {
    var r = state.records.filter(function (x) { return x.ref === ref; })[0];
    if (!r) {
      return {
        kicker: "Enquiry",
        title: "Not in this queue",
        html: panel({
          title: "No record under " + esc(ref),
          body: '<p class="kpi__s">This desk holds ' + state.records.length + " enquiries in this browser and this " +
            "reference is not one of them — it may have been deleted, or the address may have been typed by hand.</p>" +
            U().hashLink("enquiries", "Back to the queue", "btn btn--quiet")
        })
      };
    }

    var prop = findProp(state, r.propertyRef);
    var hist = S().historyOf(r).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    var notes = (r.notes || []).slice().reverse();

    var headline = panel({
      title: "Status",
      body: U().statusBadge(r.status) + '<p class="kpi__s">' + esc(waitedPhrase(r, state.now)) + "</p>"
    });

    var message = panel({
      title: "In their words",
      note: "Verbatim from the form, nothing added",
      body: "<blockquote>" + esc(r.message || "No message was left with this enquiry.") + "</blockquote>"
    });

    var noteList = panel({
      title: "Internal notes",
      note: notes.length ? notes.length + (notes.length === 1 ? " entry" : " entries") : "nothing written yet",
      body: notes.length ? '<ul class="composer__list">' + notes.map(function (n) {
        return '<li class="composer__item"><p>' + esc(n.text) + '</p><p class="composer__meta">' +
          esc(U().dateTime(n.at)) + " WAT · " + esc((consultant(n.by) || { name: n.by || "the desk" }).name) + "</p></li>";
      }).join("") + "</ul>"
        : '<p class="muted small">Nothing written on this record yet. Notes are how the desk records what it did.</p>'
    });

    var timeline = panel({
      title: "History",
      note: "Derived from the record: logged, moved, annotated",
      body: '<ol class="feed">' + hist.map(function (h) {
        return '<li class="feed__i"><span class="feed__dot feed__dot--' + esc(h.kind) + '"></span><div>' +
          '<p class="feed__t">' + esc(h.detail) + '</p><p class="feed__m">' + esc(U().dateTime(h.at)) +
          " WAT · " + esc(h.actor || "desk") + "</p></div></li>";
      }).join("") + "</ol>"
    });

    var actions = panel({
      title: "Desk actions",
      body: '<div class="stack">' +
        "<div><p class=\"label\">Move this enquiry</p>" +
        statusSet(S().STATUS_ORDER, r.status, "set-status", r.ref) + "</div>" +
        '<hr class="rule-card">' +
        "<form" + attr("form", "note") + attr("ref", r.ref) + ' class="composer">' +
        '<div class="field"><label class="label" for="f-actor">Written by</label>' +
        '<select class="select" id="f-actor" name="by" aria-describedby="e-by">' + REC().consultants.map(function (c) {
          return '<option value="' + esc(c.code) + '">' + esc(c.name) + " — " + esc(c.role) + "</option>";
        }).join("") + "</select>" +
        '<p class="error-text" id="e-by"></p></div>' +
        '<div class="field"><label class="label" for="f-note">Internal note</label>' +
        '<textarea class="textarea" id="f-note" name="text" maxlength="600" aria-describedby="e-text" ' +
        'placeholder="What was said, and what happens next"></textarea>' +
        '<p class="hint">Kept in the desk. Only the enquiry itself is ever handed back to the website.</p>' +
        '<p class="error-text" id="e-text"></p></div>' +
        '<p class="error-text"' + attr("role", "form-error") + ' role="alert"></p>' +
        U().submitButton("save-note", U().icon("edit", "ico--sm") + "Add note", "btn--brass", attr("ref", r.ref)) +
        "</form>" +
        '<hr class="rule-card">' +
        U().button("ask-delete-enquiry", U().icon("trash", "ico--sm") + "Delete this enquiry", "btn--danger",
          attr("ref", r.ref)) +
        "</div>",
      foot: "Deleting removes the record from this browser for good. The desk asks first."
    });

    var contact = panel({
      title: "Contact",
      body: '<dl class="dl">' +
        row("Telephone", r.phone ? '<a href="' + esc("tel:" + r.phone.replace(/\s+/g, "")) + '">' + esc(r.phone) + "</a>" : "not given") +
        row("Email", r.email ? '<a href="' + esc("mailto:" + r.email) + '">' + esc(r.email) + "</a>" : "not given") +
        row("Office", esc(r.city)) +
        row("Service", esc(r.service)) +
        row("Reason", esc(r.intent || "not recorded")) +
        row("Budget stated", r.budget ? U().money(r.budget) : "not stated") +
        row("Preferred time", esc(r.viewingSlot || "not given")) +
        row("Logged", esc(U().dateTime(r.createdAt)) + " WAT") +
        row("Status set", r.statusAt ? esc(U().dateTime(r.statusAt)) + " WAT" : "not moved from " + esc(r.status)) +
        row("Source", esc(r.source || "desk") + (r.demo ? " · demo queue" : "")) +
        "</dl>" +
        (prop ? '<p class="kpi__s">Asks about ' + U().hashLink("property/" + prop.ref, esc(prop.title)) +
          " " + U().propBadge(prop.status) + "</p>" : "")
    });

    var handlers = uniq((r.notes || []).map(function (n) { return n.by; }));

    var trail = panel({
      title: "Handled by",
      note: handlers.length ? "Whoever wrote a note on this record" : "Names appear as notes are written",
      body: handlers.length ? '<div class="stack">' + handlers.map(personCell).join("") + "</div>"
        : '<p class="muted small">No consultant has written on this enquiry yet.</p>' +
          '<p class="kpi__s">' + (prop ? publicLink(prop.ref) : "") + "</p>"
    });

    return {
      kicker: "Enquiry " + esc(r.ref),
      title: r.name,
      html: '<div class="detail__grid"><div class="stack">' + message + noteList + timeline + "</div>" +
        '<div class="stack">' + headline + actions + contact + trail + "</div></div>" +
        '<p class="kpi__s">' + U().hashLink("enquiries", "Back to the queue") + "</p>"
    };
  }

  function row(k, v) { return "<div><dt>" + esc(k) + "</dt><dd>" + v + "</dd></div>"; }

  /* --- 4. the register --------------------------------------------------- */

  function filterProps(list, f) {
    var q = (f.q || "").trim().toLowerCase();
    var terms = q ? q.split(/\s+/) : [];
    var out = list.filter(function (p) {
      if (f.city && p.city !== f.city) { return false; }
      if (f.purpose && p.purpose !== f.purpose) { return false; }
      if (f.status && p.status !== f.status) { return false; }
      if (terms.length) {
        var hay = [p.ref, p.title, p.area, p.city, p.type, p.description, (p.features || []).join(" ")]
          .join(" ").toLowerCase();
        for (var i = 0; i < terms.length; i++) { if (hay.indexOf(terms[i]) === -1) { return false; } }
      }
      return true;
    });
    var sort = f.sort || "newest";
    return out.sort(function (a, b) {
      if (sort === "price") { return Number(b.price) - Number(a.price); }
      if (sort === "title") { return String(a.title).localeCompare(String(b.title)); }
      if (sort === "status") { return String(a.status).localeCompare(String(b.status)); }
      if (sort === "oldest") { return String(a.dayListed) < String(b.dayListed) ? -1 : 1; }
      return String(a.dayListed) < String(b.dayListed) ? 1 : -1;
    });
  }

  function propertiesView(state) {
    var f = state.register;
    var rows = filterProps(state.props, f);
    var stock = M().propertySummary(state.props);
    var rent = M().rentRoll(state.props);
    var cards = f.view === "cards";

    var bar = panel({
      title: "Find a listing",
      tools: U().button("toggle-register-view",
        U().icon(cards ? "list" : "grid", "ico--sm") + (cards ? "Table" : "Cards"), "btn--quiet btn--sm",
        'aria-pressed="' + cards + '"') +
        U().button("clear-register", U().icon("close", "ico--sm") + "Clear", "btn--quiet btn--sm") +
        U().button("export-register", U().icon("download", "ico--sm") + "Export CSV", "btn--quiet btn--sm") +
        U().button("new-property", U().icon("plus", "ico--sm") + "Add listing", "btn--brass btn--sm"),
      body: '<form class="inline-form"' + attr("form", "register") + ' novalidate>' +
        '<div class="field"><label class="label" for="f-rq">Search</label>' +
        '<input class="input" id="f-rq" type="search"' + attr("filter", "rq") + ' value="' + esc(f.q) + '" ' +
        'placeholder="Title, reference, area or features"></div>' +
        selectField("rcity", "Office", f.city, facetOptions(stock.byCity, "All offices")) +
        selectField("rpurpose", "Purpose", f.purpose, facetOptions(stock.byPurpose, "Any purpose")) +
        selectField("rstatus", "Availability", f.status, facetOptions(stock.byStatus, "Any availability")) +
        selectField("rsort", "Order", f.sort, REGISTER_SORTS) +
        "</form>" +
        '<p class="toolbar__meta">' + rows.length + " of " + stock.total + " records" +
        (stock.fromDesk ? " · " + stock.fromDesk + " added at the desk" : "") +
        (stock.edited ? " · " + stock.edited + " amended" : "") +
        (stock.withoutDrawing ? " · " + stock.withoutDrawing + " with no elevation drawn" : "") + "</p>"
    });

    var body;
    if (!rows.length) {
      body = '<p class="muted small">Nothing in the register has that combination of office, purpose and ' +
        "search terms. Clear the filters to see all " + stock.total + " records.</p>";
    } else if (cards) {
      body = '<div class="grid grid--4">' + rows.map(function (p) {
        return '<article class="card card--edge"><div class="card__body">' +
          '<p class="kicker">' + esc(p.ref) + "</p>" +
          "<h3>" + U().hashLink("property/" + p.ref, esc(p.title), "cell-title") + "</h3>" +
          '<p class="small muted">' + esc(p.area) + " · " + esc(p.city) + "</p>" +
          '<p class="tnum">' + U().price(p) + "</p>" +
          "<p>" + U().propBadge(p.status) + "</p>" +
          '<p class="small muted">' + (p.beds ? p.beds + " bedrooms · " : "") +
          (p.sqm ? esc(String(p.sqm)) + " sqm" : "floor area not recorded") + "</p>" +
          "</div></article>";
      }).join("") + "</div>";
    } else {
      body = table("The property register as this desk holds it",
        ["Ref", "Listing", "Office", "Purpose", "Guide", "Availability", "Listed", "Open"],
        rows.map(function (p) {
          return '<tr><td class="cell-ref">' + esc(p.ref) + "</td><td>" +
            U().hashLink("property/" + p.ref, esc(p.title), "cell-title") +
            '<span class="cell-sub">' + esc(p.area) + "</span></td><td>" + esc(p.city) + "</td><td>" +
            esc(p.purpose) + '</td><td class="num">' + U().price(p) + "</td><td>" + U().propBadge(p.status) +
            "</td><td><span class=\"age\">" + esc(U().dateOnly(p.dayListed)) + "</span></td>" +
            '<td><div class="row-act">' +
            U().hashLink("property/" + p.ref, U().icon("chevron-right", "ico--sm") +
              '<span class="sr-only">Open ' + esc(p.ref) + "</span>", "icon-btn") + "</div></td></tr>";
        }));
    }

    var availability = panel({
      title: "Availability",
      note: "The register's own status field, counted",
      body: U().barRows(stock.byStatus, stock.total, {}) +
        U().srTable("Listings by availability", ["Status", "Listings"],
          stock.byStatus.map(function (d) { return [d.k, d.v]; })) +
        (stock.withoutDrawing ? '<p class="kpi__s">' + stock.withoutDrawing + " desk-created record(s) carry no " +
          "elevation drawing, so they would need an image before appearing on the website.</p>" : "")
    });

    var mix = panel({
      title: "The book by purpose",
      note: "Two pricing bases are never added together",
      body: U().barRows(stock.byPurpose, stock.total, {}) +
        '<p class="kpi__s">' + rent.count + " yearly lettings total <b>" + U().money(rent.total) +
        "</b> of asking rent. " + rent.nightly + " shortlet" + (rent.nightly === 1 ? "" : "s") +
        " priced per night are excluded rather than multiplied into an annual figure they never claim.</p>"
    });

    return {
      kicker: "Property register",
      title: "Listings",
      html: storageNotice(state) + bar + '<div class="grid grid--2">' + availability + mix + "</div>" +
        panel({ title: "Register", note: cards ? "Card view" : "Table view", body: body, flush: !cards })
    };
  }

  /* --- 5. one listing ---------------------------------------------------- */

  function propertyView(state, ref) {
    var p = findProp(state, ref);
    if (!p) {
      return {
        kicker: "Listing",
        title: "Not on the register",
        html: panel({
          title: "No listing under " + esc(ref),
          body: '<p class="kpi__s">This desk holds ' + state.props.length + " listings and this reference is not one " +
            "of them.</p>" + U().hashLink("properties", "Back to the register", "btn btn--quiet")
        })
      };
    }

    var linked = state.records.filter(function (r) { return r.propertyRef === ref; });
    var open = linked.filter(function (r) { return S().isOpen(r.status); });
    var rent = p.purpose === "To rent" ? CAT().firstPayment(p) : null;
    var logs = state.activity.filter(function (a) { return a.ref === ref; });
    var listedDays = p.dayListed ? U().ageDays(p.dayListed + "T00:00:00.000Z", state.now) : null;

    var facts = '<div class="facts">' + [
      ["Guide", U().priceFull(p)],
      ["Purpose", esc(p.purpose)],
      ["Type", esc(p.type)],
      ["Floor area", p.sqm ? esc(String(p.sqm)) + " sqm" : "not recorded"],
      ["Bedrooms", p.beds ? String(p.beds) : "n/a"],
      ["Bathrooms", p.baths ? String(p.baths) : "n/a"],
      ["Service charge", p.serviceCharge ? U().money(p.serviceCharge) : p.purpose === "For sale" ? "n/a" : "included"],
      ["Built", p.yearBuilt ? String(p.yearBuilt) : "not recorded"]
    ].map(function (f) {
      return '<div class="fact"><p class="fact__k">' + f[0] + '</p><p class="fact__v">' + f[1] + "</p></div>";
    }).join("") + "</div>";

    var head = panel({
      title: esc(p.title),
      note: '<span class="cell-ref">' + esc(p.ref) + "</span> · " + esc(p.area) + ", " + esc(p.city) + " · " +
        U().propBadge(p.status),
      body: facts +
        (p.description ? '<p>' + esc(p.description) + "</p>" : "") +
        (p.features && p.features.length ? '<p class="kpi__s">' + U().icon("check", "ico--sm") + " " +
          p.features.map(esc).join(" · ") + "</p>" : "") +
        (p.featured ? '<p class="kpi__s">' + U().icon("star", "ico--sm") + " Featured on the public homepage</p>" : ""),
      foot: (listedDays === null ? "Listing date not recorded"
        : "On the register for " + esc(U().dayCount(listedDays)) + " (published " + esc(U().dateOnly(p.dayListed)) + ")") +
        (p.source === "desk" ? " · created at the desk" : "") +
        (p.editedAt ? " · last amended " + esc(U().dateTime(p.editedAt)) + " WAT" : "")
    });

    var docs = panel({
      title: "Title and documents",
      body: '<p class="kpi__s">' + U().icon("shield", "ico--sm") + " " +
        esc(p.title_doc || "No title position is recorded for this listing.") + "</p>" +
        (p.priceNote ? '<p class="kpi__s">' + esc(p.priceNote) + "</p>" : "") +
        (rent ? '<dl class="dl">' + rent.rows.map(function (r) {
          return row(r.k, esc(CAT().money(r.v)));
        }).join("") + "</dl><p class=\"kpi__s\">First payment on grant, computed by the shared catalogue layer from " +
          "this record's own price and service charge — the same arithmetic the public listing runs.</p>" : "")
    });

    var enqPanel = panel({
      title: "Enquiries on this listing",
      note: open.length + " open of " + linked.length,
      flush: !!linked.length,
      body: linked.length ? table("Enquiries that reference " + p.ref,
        ["Ref", "Who", "Status", "Reason", "Waiting", "Open"],
        linked.map(function (r) {
          return '<tr><td class="cell-ref">' + esc(r.ref) + "</td><td>" +
            U().hashLink("enquiry/" + r.ref, esc(r.name), "cell-title") + "</td><td>" + U().statusBadge(r.status) +
            "</td><td>" + esc(r.intent || "not recorded") + "</td><td>" + ageCell(r, state.now) +
            '</td><td><div class="row-act">' + U().hashLink("enquiry/" + r.ref,
              U().icon("chevron-right", "ico--sm") + '<span class="sr-only">Open ' + esc(r.ref) + "</span>", "icon-btn") +
              "</div></td></tr>";
        }))
        : '<p class="muted small">Nobody has written about this listing in the queue this desk holds.</p>'
    });

    var actions = panel({
      title: "Desk actions",
      body: '<div class="stack">' +
        "<div><p class=\"label\">Availability</p>" +
        statusSet(S().PROPERTY_STATUSES, p.status, "set-prop-status", p.ref) + "</div>" +
        '<hr class="rule-card">' +
        U().hashLink("property/" + p.ref + "/edit", U().icon("edit", "ico--sm") + "Amend this listing", "btn btn--quiet") +
        "<p>" + publicLink(p.ref) + "</p>" +
        '<hr class="rule-card">' +
        U().button("ask-delete-property", U().icon("trash", "ico--sm") + "Delete this listing", "btn--danger",
          attr("ref", p.ref)) +
        "</div>"
    });

    var trail = panel({
      title: "Lead consultant",
      body: personCell(p.consultant) +
        '<p class="kpi__s">' + (p.code ? "Code " + esc(p.consultant) + " · " : "") + esc(p.city) + " office</p>"
    });

    var logPanel = panel({
      title: "Register history",
      note: "Events this desk recorded against the reference",
      body: logs.length ? '<ol class="feed">' + logs.map(function (a) {
        return '<li class="feed__i"><span class="feed__dot feed__dot--' + esc(a.kind) + '"></span><div>' +
          '<p class="feed__t">' + esc(a.detail) + '</p><p class="feed__m">' + esc(U().dateTime(a.at)) +
          " WAT · " + esc(a.actor || "desk") + "</p></div></li>";
      }).join("") + "</ol>"
        : '<p class="muted small">The desk has not changed this listing, so there is nothing logged against it.</p>'
    });

    return {
      kicker: "Listing " + esc(p.ref),
      title: p.title,
      html: '<div class="detail__grid"><div class="stack">' + head + enqPanel + docs + "</div>" +
        '<div class="stack">' + actions + trail + logPanel + "</div></div>" +
        '<p class="kpi__s">' + U().hashLink("properties", "Back to the register") +
        " · This desk keeps its own copy of the register in this browser. The website reads the shipped file, so an " +
        "amendment here is a working record rather than a republished listing.</p>"
    };
  }

  /* --- 6. reports -------------------------------------------------------- */

  function reportsView(state) {
    var rep = M().reports(state.records, state.props, state.now);
    var stock = M().propertySummary(state.props);
    var sum = M().enquirySummary(state.records, state.now);
    var rent = M().rentRoll(state.props);
    var bands = rep.priceBands;

    var strip = '<div class="grid grid--4">' +
      kpi("Enquiries held", sum.total, "of which <b>" + sum.open + "</b> are open and " + sum.demo + " shipped as demo data") +
      kpi("Listings held", stock.total, "available <b>" + (stock.derived ? stock.derived.available : 0) + "</b> · letted " +
        (stock.derived ? stock.derived.letted : 0) + " · reserved " + (stock.derived ? stock.derived.reserved : 0)) +
      kpi("Asking rent, yearly", U().money(rent.total),
        rent.count + " lettings priced per year, " + rent.nightly + " per-night records excluded") +
      kpi("Median first action", rep.response.n ? Math.round(rep.response.median * 24) + " h" : "—",
        rep.response.n + " measurable records out of " + sum.total) +
      "</div>";

    var statusPanel = panel({
      title: "Enquiry status breakdown",
      note: "Every record sits in exactly one status",
      body: U().barRows(rep.statusMix, sum.total, {}) +
        U().srTable("Enquiries by status", ["Status", "Enquiries", "Share"],
          rep.statusMix.map(function (d) { return [d.k, d.v, Math.round((d.v / sum.total) * 100) + "%"]; }))
    });

    var availPanel = panel({
      title: "Availability breakdown",
      note: "The register's status field, then the same records by office",
      body: U().barRows(rep.stockMix, stock.total, {}) +
        U().srTable("Listings by availability", ["Status", "Listings"],
          rep.stockMix.map(function (d) { return [d.k, d.v]; })) +
        '<h3 class="small">By office</h3>' +
        U().barRows(rep.stockByCity, stock.total, {}) +
        U().srTable("Listings by office", ["Office", "Listings"],
          rep.stockByCity.map(function (d) { return [d.k, d.v]; }))
    });

    var weeklyPanel = panel({
      title: "Queue movement, four weeks",
      note: "Logged against status actually changed",
      body: U().columns(rep.weeklyLogged.map(function (w, i) {
        return { label: w.label, a: w.v, b: rep.weeklyMoved[i] ? rep.weeklyMoved[i].v : 0 };
      }), {
        series: [{ key: "a", label: "logged", cls: "chart__bar" }, { key: "b", label: "moved", cls: "chart__bar--alt" }],
        title: "Enquiries logged and moved per week",
        aria: "Column chart of weekly enquiry volume against weekly status changes"
      }) + U().legend([{ k: "a", label: "logged" }, { k: "b", label: "moved" }]) +
        U().srTable("Weekly enquiry volume and movement", ["Week", "Logged", "Moved"],
          rep.weeklyLogged.map(function (w, i) { return [w.label, w.v, rep.weeklyMoved[i] ? rep.weeklyMoved[i].v : 0]; })),
      foot: "The window is four weeks, so a record older than that is counted in the totals above and not in the chart."
    });

    var bandPanel = panel({
      title: "Where the stock is priced",
      note: "The website's own bands, applied to the desk's register",
      body: bands.groups.map(function (g) {
        return '<h3 class="small">' + esc(g.label) + "</h3>" +
          U().barRows(g.bands.map(function (b) { return { k: b.label, v: b.v }; }), g.counted, { shares: false }) +
          U().srTable("Listings by price band — " + g.label, ["Band", "Listings"],
            g.bands.map(function (b) { return [b.label, b.v]; }));
      }).join("") +
        '<p class="kpi__s">' + bands.counted + " of " + stock.total + " records fall in a band" +
        (bands.excluded ? "; " + bands.excluded + " fall outside and are counted here rather than dropped from the bars."
          : " — no record was left out.") + "</p>"
    });

    var demandPanel = panel({
      title: "What people ask for",
      note: "Reason as written on the form, six most frequent",
      body: U().barRows(rep.intentSplit, sum.total, {}) +
        U().srTable("Enquiries by stated intent", ["Intent", "Enquiries"],
          rep.intentSplit.map(function (d) { return [d.k, d.v]; })) +
        '<h3 class="small">By office</h3>' +
        U().barRows(rep.citySplit, sum.total, {}) +
        U().srTable("Enquiries by office", ["Office", "Enquiries"],
          rep.citySplit.map(function (d) { return [d.k, d.v]; }))
    });

    var refused = panel({
      title: "Two figures this desk does not show",
      body: '<dl class="dl">' + row("Enquiry funnel", "not derivable") +
        row("Conversion against footfall", "no denominator") + "</dl>" +
        '<p class="kpi__s">A record stores the status it is in and when it got there, not the statuses it passed ' +
        "through, so a logged → contacted → viewing → won funnel would be a story told around missing data. And with " +
        "nothing measuring visits, a conversion rate has no denominator to divide by. Both belong in a product that " +
        "collects them, not in this one.</p>"
    });

    var recon = panel({
      title: "Reconciliation",
      note: "So a reader can check the arithmetic without opening a console",
      flush: true,
      body: table("Every figure on this page against the records it was computed from",
        ["Figure", "Value", "Computed from"], [
          ["Enquiries in the queue", sum.total, "records under " + S().KEY_ENQUIRIES],
          ["Open enquiries", sum.open, "statuses " + S().OPEN.join(", ")],
          ["Resolved", sum.resolved, "status Resolved"],
          ["Withdrawn", sum.withdrawn, "status Withdrawn"],
          ["Listings in the register", stock.total, "records under " + S().KEY_PROPS],
          ["Available", stock.derived ? stock.derived.available : 0, "shared catalogue derived()"],
          ["Yearly asking rent", CAT().money(rent.total), rent.count + " records priced per year"],
          ["Banded listings", bands.counted, "shared catalogue PRICE_BANDS"]
        ].map(function (r) {
          return '<tr><td>' + esc(r[0]) + '</td><td class="num">' + esc(r[1]) + "</td><td>" + esc(r[2]) + "</td></tr>";
        })),
      foot: "A closed record is resolved or withdrawn; counting a withdrawal as pending would flatter the desk's own figures."
    });

    return {
      kicker: "Reports",
      title: "Operational reporting",
      html: storageNotice(state) + strip +
        '<div class="grid grid--2">' + statusPanel + availPanel + "</div>" +
        '<div class="grid grid--2">' + weeklyPanel + bandPanel + "</div>" +
        '<div class="grid grid--2">' + demandPanel + refused + "</div>" + recon
    };
  }

  /* --- 7. log an enquiry ------------------------------------------------- */

  function newEnquiryView(state) {
    var next = S().nextEnquiryRef(state.records);
    var cities = M().sortedCounts(M().countBy(state.records, function (r) { return r.city; }));
    var services = M().sortedCounts(M().countBy(state.records, function (r) { return r.service; }));

    return {
      kicker: "Enquiry management",
      title: "Log an enquiry",
      html: '<div class="detail__grid"><div>' + panel({
        title: "What came in",
        note: "Written to the same store the public website reads",
        body: '<form' + attr("form", "new-enquiry") + " novalidate>" +
          '<div class="form-grid">' +
          input("name", "Name", "text", false) +
          input("phone", "Telephone", "tel", false) +
          input("email", "Email", "email", true) +
          "</div>" +
          '<div class="form-grid">' +
          picker("city", "Office", pairs(cities, F().vocabulary("city"))) +
          picker("service", "Service", pairs(services, F().serviceChoices())) +
          picker("intent", "Reason", pairs(F().intentChoices(), [])) +
          "</div>" +
          input("propertyRef", "Listing reference", "text", true, "Optional — CRS-L-101 or similar") +
          input("budget", "Budget in Naira", "text", true, "Optional, e.g. 4500000") +
          input("viewingSlot", "Preferred time", "text", true, "Optional") +
          '<div class="field"><label class="label" for="f-message">Message<span class="req">*</span></label>' +
          '<textarea class="textarea" id="f-message" name="message" maxlength="600" aria-describedby="e-message" ' +
          'placeholder="What they asked for, in their words"></textarea>' +
          '<p class="error-text" id="e-message"></p></div>' +
          '<p class="hint">Reference ' + esc(next) + " will be given when it is saved; the desk allocates above every " +
          "record already stored.</p>" +
          '<p class="error-text"' + attr("role", "form-error") + ' role="alert"></p>' +
          '<div class="link-row">' +
          U().submitButton("save-new-enquiry", U().icon("check", "ico--sm") + "Log the enquiry", "btn--brass") +
          U().hashLink("enquiries", "Cancel", "btn btn--quiet") + "</div></form>"
      }) + "</div>" + panel({
        title: "Where it goes",
        body: '<p class="kpi__s">A saved record joins the queue immediately and is visible to the website in the same ' +
          "browser, because both products read one key: <span class=\"cell-ref\">" + esc(S().KEY_ENQUIRIES) +
          "</span>. Nothing is sent anywhere, and no second person can see this desk.</p>"
      }) + "</div>"
    };
  }

  /* Each field carries a hidden error slot the shared stylesheet reveals when the
     wrapper gains .field--invalid, and the input names that slot through
     aria-describedby, so a screen reader reads the reason with the field instead
     of leaving the reader at the summary at the top of the form. */
  function input(name, label, type, optional, hint) {
    return '<div class="field"><label class="label" for="f-' + esc(name) + '">' + esc(label) +
      (optional ? "" : '<span class="req">*</span>') + '</label><input class="input" id="f-' + esc(name) +
      '" name="' + esc(name) + '" type="' + esc(type) + '" aria-describedby="e-' + esc(name) + '">' +
      (hint ? '<p class="hint">' + esc(hint) + "</p>" : "") +
      '<p class="error-text" id="e-' + esc(name) + '"></p></div>';
  }

  function picker(name, label, options) {
    return '<div class="field"><label class="label" for="f-' + esc(name) + '">' + esc(label) +
      '</label><select class="select" id="f-' + esc(name) + '" name="' + esc(name) +
      '" aria-describedby="e-' + esc(name) + '">' +
      options.map(function (o) { return '<option value="' + esc(o.v) + '">' + esc(o.k) + "</option>"; }).join("") +
      "</select><p class=\"error-text\" id=\"e-" + esc(name) + "\"></p></div>";
  }

  /* A select is built from what the queue already holds, then topped up with the
     vocabulary, so a reset desk still offers every office and a busy one still
     offers the value only one record uses. Counts arrive as {k, v} and plain
     vocabulary as strings; both are accepted because the two sources are different
     shapes of the same fact. */
  function pairs(counts, vocab) {
    var seen = {}, out = [];
    function add(k) {
      if (!k || seen[k]) { return; }
      seen[k] = 1;
      out.push({ v: k, k: k });
    }
    (counts || []).forEach(function (d) { add(typeof d === "string" ? d : d.k); });
    (vocab || []).forEach(add);
    return out;
  }

  /* --- 8. add or amend a listing ----------------------------------------- */

  function propertyForm(state, ref) {
    var p = ref ? findProp(state, ref) : null;
    if (ref && !p) {
      return {
        kicker: "Property register",
        title: "Nothing to amend",
        html: panel({
          title: "No listing under " + esc(ref),
          body: '<p class="kpi__s">The desk holds ' + state.props.length + " listings and this reference is not one " +
            "of them.</p>" + U().hashLink("properties", "Back to the register", "btn btn--quiet")
        })
      };
    }

    var types = uniq(REC().properties.map(function (x) { return x.type; }));
    var cities = REC().offices.map(function (o) { return o.city; });
    var units = uniq(REC().properties.map(function (x) { return x.priceUnit; }).concat(["₦", "₦ per year", "₦ per night"]));
    var purposes = ["For sale", "To rent", "Shortlet"];
    var today = isoDay(state.now);

    function pre(key, dflt) {
      var v = p && p[key] !== undefined && p[key] !== null ? p[key] : dflt;
      return String(v);
    }

    var html = '<div class="detail__grid"><div>' + panel({
      title: p ? "Amend " + esc(p.ref) : "New listing",
      note: p ? "Changes are written to the desk's own copy of the register" : "The reference is allocated from the office prefix",
      body: "<form" + attr("form", "property") + (p ? attr("ref", p.ref) : "") + " novalidate>" +
        textField("title", "Title", false, pre("title", "")) +
        '<div class="form-grid">' +
        picked("type", "Type", types, pre("type", "")) +
        picked("purpose", "Purpose", purposes, pre("purpose", "To rent")) +
        picked("city", "Office", cities, pre("city", "Lagos")) +
        "</div>" +
        '<div class="form-grid">' +
        textField("area", "Area", false, pre("area", "")) +
        textField("price", "Price in Naira", false, pre("price", "")) +
        picked("priceUnit", "Pricing basis", units, pre("priceUnit", "₦ per year")) +
        "</div>" +
        '<div class="form-grid">' +
        textField("beds", "Bedrooms", true, pre("beds", "")) +
        textField("baths", "Bathrooms", true, pre("baths", "")) +
        textField("sqm", "Floor area (sqm)", true, pre("sqm", "")) +
        textField("serviceCharge", "Service charge", true, pre("serviceCharge", "")) +
        textField("yearBuilt", "Year built", true, pre("yearBuilt", "")) +
        "</div>" +
        '<div class="form-grid">' +
        picked("status", "Availability", S().PROPERTY_STATUSES, pre("status", "Available")) +
        picked("consultant", "Lead consultant", REC().consultants.map(function (c) { return c.code; }), pre("consultant", "")) +
        textField("dayListed", "Listing date", false, pre("dayListed", today)) +
        "</div>" +
        textField("title_doc", "Title and documents", true, pre("title_doc", "")) +
        '<div class="field"><label class="label" for="f-description">Description<span class="req">*</span></label>' +
        '<textarea class="textarea" id="f-description" name="description" maxlength="1200" ' +
        'aria-describedby="e-description">' +
        esc(pre("description", "")) + "</textarea>" +
        '<p class="hint">Written for a reader: the website shows this text unchanged.</p>' +
        '<p class="error-text" id="e-description"></p></div>' +
        textField("features", "Features", true, (p && p.features ? p.features.join(", ") : "")) +
        '<label class="check"><input type="checkbox" name="featured"' + (pre("featured", "") === "true" ? " checked" : "") +
        "> Featured on the public homepage</label>" +
        '<p class="error-text"' + attr("role", "form-error") + ' role="alert"></p>' +
        '<div class="link-row">' +
        U().submitButton("save-property", U().icon("check", "ico--sm") + (p ? "Save changes" : "Add listing"),
          "btn--brass") +
        U().hashLink(p ? "property/" + p.ref : "properties", "Cancel", "btn btn--quiet") +
        "</div></form>"
    }) + "</div>" + panel({
      title: "What this changes",
      body: '<p class="kpi__s">The desk keeps its own copy of the register under <span class="cell-ref">' +
        esc(S().KEY_PROPS) + "</span>, which is why a reset restores the shipped catalogue without deleting anything " +
        "the desk added. The website reads the shipped file, so an amendment here is a working record rather than a " +
        "republished listing.</p>" +
        (p ? '<p class="kpi__s">' + publicLink(p.ref) + "</p>" : "")
    }) + "</div>";

    return { kicker: p ? "Amending " + esc(p.ref) : "Property register", title: p ? p.title : "Add a listing", html: html };
  }

  function textField(name, label, optional, value) {
    return '<div class="field"><label class="label" for="f-' + esc(name) + '">' + esc(label) +
      (optional ? "" : '<span class="req">*</span>') + '</label><input class="input" id="f-' + esc(name) +
      '" name="' + esc(name) + '" type="text" value="' + esc(value) +
      '" aria-describedby="e-' + esc(name) + '"><p class="error-text" id="e-' + esc(name) + '"></p></div>';
  }

  function picked(name, label, options, value) {
    var list = options.slice();
    if (value && list.indexOf(value) === -1) { list = [value].concat(list); }
    return '<div class="field"><label class="label" for="f-' + esc(name) + '">' + esc(label) +
      '</label><select class="select" id="f-' + esc(name) + '" name="' + esc(name) +
      '" aria-describedby="e-' + esc(name) + '">' +
      list.map(function (o) { return '<option value="' + esc(o) + '"' + (o === value ? " selected" : "") + ">" +
        esc(o) + "</option>"; }).join("") +
      "</select><p class=\"error-text\" id=\"e-" + esc(name) + "\"></p></div>";
  }

  function uniq(list) {
    var seen = {}, out = [];
    list.forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } });
    return out;
  }

  function isoDay(now) {
    var d = new Date(now + 3600000);
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
  }

  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  return {
    ROUTES: ROUTES,
    QUEUE_SCOPES: QUEUE_SCOPES,
    QUEUE_SORT_LABELS: QUEUE_SORT_LABELS,
    REGISTER_SORTS: REGISTER_SORTS,
    pairs: pairs,
    nav: nav,
    panel: panel,
    table: table,
    waitedDays: waitedDays,
    ageCell: ageCell,
    filterProps: filterProps,
    storageNotice: storageNotice,
    dashboard: dashboard,
    enquiries: enquiriesView,
    enquiry: enquiryView,
    properties: propertiesView,
    property: propertyView,
    reports: reportsView,
    newEnquiry: newEnquiryView,
    propertyForm: propertyForm
  };
})();

if (typeof window !== "undefined") { window.CRESTLINE_OPS_VIEWS = CRESTLINE_OPS_VIEWS; }
if (typeof module !== "undefined" && module.exports) { module.exports = CRESTLINE_OPS_VIEWS; }
