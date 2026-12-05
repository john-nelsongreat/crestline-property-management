/* ============================================================================
   Crestline Operations — view primitives
   ----------------------------------------------------------------------------
   Everything here returns a string or drives one DOM node. Two rules hold the
   file together:

   1. Text that came from a record is escaped before it reaches markup. An
      enquiry's name, message and note text are typed by whoever filled the
      website form, so the desk is the first place that untrusted string is
      rendered. tests/unit.js plants a markup payload in every free-text field
      and fails if any of it becomes an element or breaks out of an attribute.
   2. Nothing here computes a figure. Counts, medians, rates and band totals
      come from assets/metrics.js, which derives them from stored records; this
      file only decides how a number that already exists is written down.

   Times are rendered in West Africa Time (UTC+1, no daylight saving) from the
   ISO instants the store keeps. Naming the zone in the label is not decoration:
   a reviewer opening this build in another zone sees the same clock the tests
   assert, because the conversion is arithmetic rather than the host's setting.
   ========================================================================== */

var CRESTLINE_OPS_UI = (function () {
  "use strict";

  var WAT_OFFSET = 1;
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var DAY = 86400000;

  var ESC_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

  function esc(value) {
    if (value === null || value === undefined) { return ""; }
    return String(value).replace(/[&<>"']/g, function (c) { return ESC_MAP[c]; });
  }

  function catalogue() {
    return (typeof CRESTLINE_CATALOGUE !== "undefined") ? CRESTLINE_CATALOGUE : null;
  }

  function icons() {
    return (typeof CRESTLINE_ICONS !== "undefined") ? CRESTLINE_ICONS : {};
  }

  /* The generated glyph already carries class="ico"; a second class is merged
     into that attribute rather than wrapped, so a sized icon stays one node and
     the CSS in crestline.css remains the only place size is decided. */
  function icon(name, extra) {
    var svg = icons()[name];
    if (!svg) { return ""; }
    return extra ? svg.replace('class="ico"', 'class="ico ' + extra + '"') : svg;
  }

  /* Money and price formatting go through the shared catalogue layer, so the
     desk cannot print a figure the website would not print for the same record.
     cardPrice() is the site's own compact cell form, including the basis the
     purpose carries (per year, per night). */
  function money(value) {
    var cat = catalogue();
    if (!cat) { return esc(String(value === null || value === undefined ? "" : value)); }
    return esc(cat.money(value));
  }

  function price(prop) {
    var cat = catalogue();
    if (!cat || !prop) { return ""; }
    var compact = cat.cardPrice(prop);
    return esc(compact.amount + (compact.unit ? " " + compact.unit : ""));
  }

  function priceFull(prop) {
    var cat = catalogue();
    if (!cat || !prop) { return ""; }
    return esc(cat.priceLabel(prop).full);
  }

  function initials(name) {
    if (!name) { return "–"; }
    var parts = String(name).trim().split(/\s+/).filter(function (p) { return p; });
    if (!parts.length) { return "–"; }
    var first = parts[0].charAt(0);
    var last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : "";
    return esc((first + last).toUpperCase());
  }

  function pad(n) { return n < 10 ? "0" + n : String(n); }

  function watParts(iso) {
    var d = new Date(new Date(iso).getTime() + WAT_OFFSET * 3600000);
    return {
      day: d.getUTCDate(), month: MONTHS[d.getUTCMonth()], year: d.getUTCFullYear(),
      hh: pad(d.getUTCHours()), mm: pad(d.getUTCMinutes())
    };
  }

  /* "16:42, 24 Nov 2026" — zone named once per table in the column header, not
     repeated on every row. */
  function dateTime(iso) {
    if (!iso) { return ""; }
    var p = watParts(iso);
    return p.hh + ":" + p.mm + ", " + p.day + " " + p.month + " " + p.year;
  }

  function dateOnly(iso) {
    if (!iso) { return ""; }
    if (iso.length === 10) {
      var bits = iso.split("-");
      return Number(bits[2]) + " " + MONTHS[Number(bits[1]) - 1] + " " + bits[0];
    }
    var p = watParts(iso);
    return p.day + " " + p.month + " " + p.year;
  }

  /* Age in whole days, floor so "4 hours ago" reads 0 rather than 1. A negative
     age would mean a record stamped in the future, which the seed cannot produce
     (row O-seed) and a hand-written record could: the label says so out loud
     instead of hiding it behind a zero. */
  function ageDays(iso, now) {
    if (!iso) { return null; }
    var base = typeof now === "number" ? now : Date.now();
    return Math.floor((base - new Date(iso).getTime()) / DAY);
  }

  function ago(iso, now) {
    var n = ageDays(iso, now);
    if (n === null) { return "no date"; }
    if (n < 0) { return "dated ahead"; }
    if (n === 0) {
      var base = typeof now === "number" ? now : Date.now();
      var mins = Math.floor((base - new Date(iso).getTime()) / 60000);
      return mins < 1 ? "moments ago" : mins + " min ago";
    }
    if (n === 1) { return "yesterday" ; }
    return n + " days ago";
  }

  function plural(n, one, many) { return n === 1 ? one : many; }

  /* Days written as a figure plus a word, because a table column of bare
     numbers is read as money. */
  function dayCount(n) {
    if (n === null || n === undefined) { return "not measurable"; }
    return n + " " + plural(n, "day", "days");
  }

  /* Queue statuses only — the five the desk owns. Property availability is
     badged by the shared catalogue, because a listing that reads green on the
     website and amber on the desk makes the shared brand layer decorative. */
  var BADGE = {
    New: "info",
    Contacted: "plain",
    "Viewing booked": "warn",
    Resolved: "ok",
    Withdrawn: "bad"
  };

  function statusBadge(status) {
    var kind = BADGE[status] || "plain";
    return '<span class="badge badge--' + kind + '">' + esc(status) + "</span>";
  }

  function propBadge(status) {
    var cat = catalogue();
    var b = cat ? cat.statusBadge(status) : { cls: "badge--plain", text: status };
    /* The catalogue returns either a modifier ("badge--ok") or the bare stem for
       a status it does not know, so the stem is only written once. */
    var cls = b.cls === "badge" ? "badge" : "badge " + b.cls;
    return '<span class="' + esc(cls) + '">' + esc(b.text) + "</span>";
  }

  function badge(kind, text) {
    return '<span class="badge badge--' + kind + '">' + esc(text) + "</span>";
  }

  function button(action, label, cls, attrs) {
    return '<button type="button" class="btn ' + (cls || "") + '" data-action="' + esc(action) + '"' +
      (attrs ? " " + attrs : "") + ">" + label + "</button>";
  }

  /* A save control is type=submit, not type=button with a click handler: the form
     below it carries the rules, and Enter in its last field has to do exactly what
     pressing the button does. assets/app.js answers the submit event once. */
  function submitButton(action, label, cls, attrs) {
    return '<button type="submit" class="btn ' + (cls || "") + '" data-action="' + esc(action) + '"' +
      (attrs ? " " + attrs : "") + ">" + label + "</button>";
  }

  function link(href, label, cls) {
    return '<a class="' + (cls || "") + '" href="' + esc(href) + '">' + label + "</a>";
  }

  /* A row affordance is a link, not a click handler on a <tr>: it can be opened
     in another tab, it survives without the router, and keyboard users get the
     focus ring for free. */
  function hashLink(route, label, cls) {
    return '<a class="' + esc(cls || "") + '" href="#/' + esc(route) + '">' + label + "</a>";
  }

  function empty(title, body, actionHtml) {
    return '<div class="empty">' +
      '<span class="empty__mark">' + icon("search", "ico--lg") + "</span>" +
      "<h3>" + esc(title) + "</h3>" +
      "<p>" + esc(body) + "</p>" +
      (actionHtml || "") +
      "</div>";
  }

  function skeleton(kind) {
    return '<div class="skeleton skeleton--' + kind + '" role="status" aria-label="loading"></div>';
  }

  /* --- charts ------------------------------------------------------------ */

  /* The accessible twin of every chart: a visually-hidden table with the same
     numbers. A chart that only exists as colour and geometry is not a report. */
  function srTable(caption, headers, rows) {
    return '<table class="sr-only"><caption>' + esc(caption) + "</caption><thead><tr>" +
      headers.map(function (h) { return "<th scope=\"col\">" + esc(h) + "</th>"; }).join("") +
      "</tr></thead><tbody>" +
      rows.map(function (r) {
        return "<tr>" + r.map(function (cell, i) {
          return i === 0 ? "<th scope=\"row\">" + esc(cell) + "</th>" : "<td>" + esc(cell) + "</td>";
        }).join("") + "</tr>";
      }).join("") + "</tbody></table>";
  }

  /* Horizontal rows for a categorical split. Width is a share of the largest
     value, never of an assumed total, and the label carries the count and the
     share so the figure survives greyscale and screen readers alike. */
  function barRows(list, total, opts) {
    var o = opts || {};
    var max = list.reduce(function (m, d) { return Math.max(m, d.v); }, 0);
    var shown = o.limit ? list.slice(0, o.limit) : list;
    return '<ul class="bars">' + shown.map(function (d) {
      var pct = max ? Math.max(2, Math.round((d.v / max) * 100)) : 0;
      var share = total ? Math.round((d.v / total) * 100) : 0;
      return '<li class="bars__row"><span class="bars__k">' + esc(d.k) + "</span>" +
        '<span class="bars__track"><span class="bars__fill" style="width:' + pct + '%"></span></span>' +
        '<span class="bars__v">' + d.v + (o.shares === false ? "" : " <small>" + share + "%</small>") + "</span></li>";
    }).join("") + "</ul>";
  }

  /* Grouped columns for the two weekly series (logged, and status actually
     changed). The y ceiling is the tallest bar rounded up to a tick, so the axis
     describes these data rather than a preset range. */
  function columns(groups, opts) {
    var o = opts || {};
    var W = 320, H = 150, padL = 26, padB = 26, padT = 12;
    var series = o.series || [{ key: "a", label: "a", cls: "chart__bar" }, { key: "b", label: "b", cls: "chart__bar--alt" }];
    var peak = 0;
    groups.forEach(function (g) {
      series.forEach(function (s) { if (g[s.key] > peak) { peak = g[s.key]; } });
    });
    var step = peak <= 4 ? 1 : Math.ceil(peak / 4);
    var top = Math.max(step, step * 4);
    var plotH = H - padB - padT;
    var bandW = (W - padL) / groups.length;
    var barW = Math.min(18, (bandW - 10) / series.length);
    var out = [];
    out.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(o.aria || "bar chart") + '">');
    out.push("<title>" + esc(o.title || "Weekly activity") + "</title>");
    for (var t = 0; t <= top; t += step) {
      var y = padT + plotH - (t / top) * plotH;
      out.push('<line class="chart__axis" x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + W + '" y2="' + y.toFixed(1) + '" stroke-dasharray="' + (t === 0 ? "0" : "2 4") + '"/>');
      out.push('<text class="chart__tick" x="' + (padL - 6) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end">' + t + "</text>");
    }
    groups.forEach(function (g, gi) {
      var x0 = padL + gi * bandW + (bandW - barW * series.length - 2 * (series.length - 1)) / 2;
      series.forEach(function (s, si) {
        var v = g[s.key] || 0;
        var h = top ? (v / top) * plotH : 0;
        var x = x0 + si * (barW + 2);
        var y = padT + plotH - h;
        out.push('<rect class="' + s.cls + (v === 0 ? " chart__bar--empty" : "") + '" x="' + x.toFixed(1) +
          '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(v === 0 ? 0 : 1, h).toFixed(1) + '" rx="2"><title>' +
          esc(g.label + " — " + s.label + ": " + v) + "</title></rect>");
        if (v > 0) {
          out.push('<text class="chart__value" x="' + (x + barW / 2).toFixed(1) + '" y="' + (y - 4).toFixed(1) + '" text-anchor="middle">' + v + "</text>");
        }
      });
      out.push('<text class="chart__tick" x="' + (padL + gi * bandW + bandW / 2).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(g.label) + "</text>");
    });
    out.push("</svg>");
    return '<div class="chart">' + out.join("") + "</div>";
  }

  function legend(items) {
    return '<ul class="chart__legend">' + items.map(function (it) {
      return "<li><span class=\"chart__key chart__key--" + it.k + "\"></span>" + esc(it.label) + "</li>";
    }).join("") + "</ul>";
  }

  /* --- dialogs and toasts ------------------------------------------------ */

  /* Confirmation is required by the brief for anything destructive, and a
     window.confirm() string cannot carry the record being destroyed. One
     <dialog> node is reused; the promise resolves from the action the person
     took, so the caller can refuse to write when it resolves false. `body` is
     markup, and every caller builds it from esc()'d record fields — row O-xss
     plants markup in each free-text field and fails if any of it survives as an
     element inside a dialog opened on that record. */
  function confirmDialog(node, opts) {
    if (!node || typeof node.showModal !== "function") { return Promise.resolve(false); }
    var o = opts || {};
    node.innerHTML =
      '<div class="crest-dialog__head"><h2 id="desk-dialog-title">' + esc(o.title || "Confirm") + "</h2></div>" +
      '<div class="crest-dialog__body" id="desk-dialog-body">' + (o.body || "") + "</div>" +
      '<form method="dialog" class="crest-dialog__foot">' +
      '<button type="button" class="btn btn--quiet" data-action="dialog-cancel">Cancel</button>' +
      '<button type="submit" class="btn ' + (o.danger ? "btn--danger" : "btn--brass") + '" data-action="dialog-confirm">' +
      esc(o.confirm || "Confirm") + "</button></form>";
    node.setAttribute("aria-labelledby", "desk-dialog-title");
    node.showModal();
    return new Promise(function (resolve) {
      var settled = false;
      function finish(value, keep) {
        if (settled) { return; }
        settled = true;
        node.removeEventListener("close", onClose);
        if (keep !== true && node.open) { node.close(); }
        resolve(value);
      }
      function onClose() { finish(false); }
      node.addEventListener("close", onClose);
      node.querySelector('[data-action="dialog-confirm"]').addEventListener("click", function () {
        /* close() fires the close event, so the resolve has to be claimed first
           or the cancelling path would answer the question instead. */
        settled = true;
        node.removeEventListener("close", onClose);
        if (node.open) { node.close(); }
        resolve(true);
      });
      node.querySelector('[data-action="dialog-cancel"]').addEventListener("click", function () {
        if (node.open) { node.close(); }
      });
    });
  }

  var toastTimer = null;

  function toast(region, kind, text) {
    if (!region) { return; }
    region.innerHTML = '<div class="toast toast--' + (kind === "bad" ? "bad" : "ok") + '" role="status">' +
      '<span class="toast__dot"></span>' + esc(text) + "</div>";
    if (toastTimer) { clearTimeout(toastTimer); }
    toastTimer = setTimeout(function () { region.innerHTML = ""; }, 5200);
  }

  function clearToast(region) {
    if (region) { region.innerHTML = ""; }
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
  }

  return {
    WAT_OFFSET: WAT_OFFSET,
    DAY: DAY,
    BADGE: BADGE,
    esc: esc,
    icon: icon,
    money: money,
    price: price,
    priceFull: priceFull,
    initials: initials,
    dateTime: dateTime,
    dateOnly: dateOnly,
    ageDays: ageDays,
    ago: ago,
    plural: plural,
    dayCount: dayCount,
    statusBadge: statusBadge,
    propBadge: propBadge,
    badge: badge,
    button: button,
    submitButton: submitButton,
    link: link,
    hashLink: hashLink,
    empty: empty,
    skeleton: skeleton,
    srTable: srTable,
    barRows: barRows,
    columns: columns,
    legend: legend,
    confirmDialog: confirmDialog,
    toast: toast,
    clearToast: clearToast
  };
})();

if (typeof window !== "undefined") { window.CRESTLINE_OPS_UI = CRESTLINE_OPS_UI; }
if (typeof module !== "undefined" && module.exports) { module.exports = CRESTLINE_OPS_UI; }
