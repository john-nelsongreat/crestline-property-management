/* ============================================================================
   Crestline Operations — authored demo queue
   ----------------------------------------------------------------------------
   The desk cannot start empty and still be worth looking at, and it must not be
   padded with invented numbers either. So the opening state is a hand-written
   queue of fourteen enquiries — real names in Nigerian form, real listings from
   the register, real reasons a person writes to a letting desk — and everything
   the application shows about it is computed from these records.

   build(now) turns the table below into stored records. Timestamps are offsets
   from the moment the desk is first opened rather than fixed calendar dates, so
   the queue reads as a working week no matter when it is opened, and the reports
   have something to aggregate. That also means the same input always produces
   the same output: tests/unit.js builds it twice and requires the two to match.

   Activity entries are not authored separately. Each one is derived here from an
   enquiry that exists, so the activity panel cannot name a record the desk has
   never had, and a reset rebuilds it from the queue rather than replaying a
   remembered history.
   ========================================================================== */

var CRESTLINE_OPS_SEED = (function () {
  "use strict";

  var DAY = 86400000;
  var START_REF = 1042;
  /* The status strings below are the desk's workflow, which assets/store.js
     owns as STATUS_ORDER and OPEN. They are not repeated here as a second
     definition — this file is data, and a row that disagrees with the
     vocabulary is a defect the unit suite catches. */

  /* by = consultant code (data/properties.js owns the roster); days = days ago,
     the same basis as the enquiry's own days, for the enquiry and for each note.
     A note is therefore authored oldest-first and its days is always smaller
     than the record's, which is what makes the panel's timeline read the way
     the text does: "called and verified" before "viewing held for Saturday". */
  var AUTHORED = [
    {
      ref: "CRS-L-102", name: "Amaka Nwosu", phone: "0802 331 9087",
      email: "amaka.nwosu@example.com", city: "Lagos",
      service: "Lettings and tenant care", intent: "Book a viewing",
      budget: 28000000, days: 6, status: "Viewing booked",
      when: "Weekday evening after 6pm",
      message: "We are a family of four relocating from Port Harcourt in January and need a serviced three-bedroom in Ikoyi. Schools on the Island side matter more to us than the last bedroom.",
      notes: [
        { by: "TBI", text: "Called, verified the January date. Family is already shortlisted on two other Ikoyi towers, so speed matters more than price.", days: 5 },
        { by: "TBI", text: "Viewing held for Saturday 11:00. Asked them to bring proof of identification for the building register.", days: 3 }
      ]
    },
    {
      ref: "CRS-L-103", name: "Chidi Eze", phone: "0813 220 7741",
      email: "chidi.eze@example.com", city: "Lagos",
      service: "Lettings and tenant care", intent: "Ask about the price",
      budget: 4500000, days: 2, status: "Contacted",
      when: null,
      message: "Is the 4.5m yearly rent inclusive of the service charge, or is that billed separately? I have two comparable listings in Yaba and the difference changes which one I can defend to my partner.",
      notes: [
        { by: "TBI", text: "Replied with the split: charge is separate and last billed at 480,000. He is weighing it against a Yaba tower.", days: 1 }
      ]
    },
    {
      ref: "CRS-L-105", name: "Folake Adeyemi", phone: "0703 662 1180",
      email: "folake.adeyemi@example.com", city: "Lagos",
      service: "Lettings and tenant care", intent: "Book a viewing",
      budget: 30000000, days: 11, status: "Contacted",
      when: "Saturday morning",
      message: "The VGC duplex is exactly what we described to our agent last month. Is it still available, or has it gone under offer?",
      notes: [
        { by: "TBI", text: "Reservation is confirmed but not yet signed. Held her on the waitlist and promised a call the moment it falls back.", days: 10 }
      ]
    },
    {
      ref: "CRS-L-108", name: "Tunde Oyelaran", phone: "0902 448 3016",
      email: null, city: "Lagos",
      service: "Property management", intent: "Something else",
      budget: 6800000, days: 19, status: "Withdrawn",
      when: null,
      message: "Looking for a three-bedroom in Ajah for my daughter and her husband, starting as soon as possible.",
      notes: [
        { by: "TBI", text: "They took a different Ajah unit through another agent. Closed rather than left open on the register.", days: 15 }
      ]
    },
    {
      ref: "CRS-L-109", name: "Zainab Yusuf", phone: "0806 771 2245",
      email: "zainab.yusuf@example.com", city: "Lagos",
      service: "Shortlet and stay", intent: "Ask about the price",
      budget: 185000, days: 0, status: "New",
      when: null,
      message: "We need two nights in Victoria Island for a conference, arriving late on Thursday. Does the nightly rate cover a car space and is check-in possible after midnight?",
      notes: []
    },
    {
      ref: "CRS-L-110", name: "Emeka Obi", phone: "0803 990 4412",
      email: "emeka.obi@example.com", city: "Lagos",
      service: "Shortlet and stay", intent: "Book a viewing",
      budget: 400000, days: 3, status: "Resolved",
      when: "Any afternoon this week",
      message: "A week on Banana Island for a client visit, three people. I need a working desk and a second bathroom, not a holiday apartment.",
      notes: [
        { by: "FKN", text: "Confirmed for seven nights, invoice issued at the weekly rate. Guest asked for early check-in, housekeeping agreed.", days: 2 },
        { by: "FKN", text: "Stay completed and the property passed its turnover check. Deposit released.", days: 1 }
      ]
    },
    {
      ref: "CRS-L-101", name: "Ibrahim Sule", phone: "0705 118 6620",
      email: "ibrahim.sule@example.com", city: "Lagos",
      service: "Sales and acquisitions", intent: "Ask about title and documents",
      budget: 360000000, days: 8, status: "Contacted",
      when: null,
      message: "Before I move on the Lekki duplex I want to see the certificate of occupancy, the approved building plan and the last survey. My lawyer will do the search himself.",
      notes: [
        { by: "AFE", text: "Sent the document index and a name of his counsel to coordinate with. Search is running at the Lands Registry.", days: 6 }
      ]
    },
    {
      ref: "CRS-L-104", name: "Ngozi Eze", phone: "0815 220 4477",
      email: "ngozi.eze@example.com", city: "Lagos",
      service: "Sales and acquisitions", intent: "Ask about the price",
      budget: 25000000, days: 4, status: "New",
      when: null,
      message: "Is the Epe plot price firm at 27.5m for 600 sqm? I am buying in two tranches and would rather pay the whole amount at once if there is room in the number.",
      notes: []
    },
    {
      ref: "CRS-L-107", name: "Kelechi Umeh", phone: "0706 330 8814",
      email: "kelechi.umeh@example.com", city: "Lagos",
      service: "Valuation and advisory", intent: "Ask about the price",
      budget: 95000000, days: 13, status: "Resolved",
      when: null,
      message: "Your Ikeja GRA listing is priced above what I have seen close on that street in the last year. I would like a valuation before I decide whether to make an offer.",
      notes: [
        { by: "AFE", text: "Instructed and paid for a desktop valuation; report issued with three comparables on the same street.", days: 9 },
        { by: "AFE", text: "Client accepted the valuation range and withdrew his offer. File closed with the report retained.", days: 7 }
      ]
    },
    {
      ref: "CRS-A-202", name: "Aisha Bello", phone: "0903 774 2260",
      email: "aisha.bello@example.com", city: "Abuja",
      service: "Lettings and tenant care", intent: "Book a viewing",
      budget: 18000000, days: 1, status: "New",
      when: "Weekend, either day",
      message: "Returning from Abuja airport assignments and need a three-bedroom in Wuse II with reliable power. Two cars, so the parking arrangement matters.",
      notes: []
    },
    {
      ref: "CRS-A-204", name: "Segun Adeleke", phone: "0802 660 1129",
      email: "segun.adeleke@example.com", city: "Abuja",
      service: "Lettings and tenant care", intent: "Ask about the price",
      budget: 50000000, days: 9, status: "Viewing booked",
      when: "Tuesday or Thursday, mid-morning",
      message: "We are a twelve-person consultancy looking for floor space in the Central Business District. The 54m annual figure needs to be confirmed against service charge and generator hours.",
      notes: [
        { by: "UOM", text: "Walked the floor with their office manager on a call. Service charge and diesel are the two open questions.", days: 7 },
        { by: "UOM", text: "Formal viewing booked for Thursday 10:30 with the facilities sheet printed.", days: 4 }
      ]
    },
    {
      ref: "CRS-A-201", name: "Grace Okonkwo", phone: "0816 447 2208",
      email: "grace.okonkwo@example.com", city: "Abuja",
      service: "Sales and acquisitions", intent: "Ask about title and documents",
      budget: 400000000, days: 16, status: "Contacted",
      when: null,
      message: "The Maitama duplex is within our range but I want the survey and the approved plan sighted before I travel from Enugu to look at it.",
      notes: [
        { by: "UOM", text: "Documents emailed with the water and power position for the street. She is travelling the week after next.", days: 14 }
      ]
    },
    {
      ref: "CRS-P-302", name: "Musa Danjuma", phone: "0703 889 4410",
      email: "musa.danjuma@example.com", city: "Port Harcourt",
      service: "Lettings and tenant care", intent: "Book a viewing",
      budget: 6500000, days: 5, status: "Viewing booked",
      when: "Weekday after 5pm",
      message: "Two-bedroom on Peter Odili for my wife and me while our own flat is being renovated. We need it furnished, and we would like to see it the same evening we drive in from Obioakwa.",
      notes: [
        { by: "ISI", text: "Agreed to hold the viewing open until 19:30. Furnishing list sent ahead of the visit.", days: 3 }
      ]
    },
    {
      ref: "CRS-P-301", name: "Halima Arabi", phone: "0809 226 7734",
      email: "halima.arabi@example.com", city: "Port Harcourt",
      service: "Sales and acquisitions", intent: "Something else",
      budget: 200000000, days: 21, status: "Resolved",
      when: null,
      message: "We are looking for ground-floor commercial space in GRA Phase 2 for a diagnostic centre, with a separate service entrance and enough bays for staff.",
      notes: [
        { by: "ISI", text: "Site visit done with their project engineer; the 640 sqm floor and eight bays meet the brief.", days: 18 },
        { by: "ISI", text: "Heads of terms agreed subject to board approval in January. Instruction moved to the sales file.", days: 12 }
      ]
    }
  ];

  var SERVICE_BY_LINE = {
    "Lettings and tenant care": "Lettings and tenant care",
    "Shortlet and stay": "Property management",
    "Sales and acquisitions": "Sales and acquisitions",
    "Valuation and advisory": "Valuation and advisory",
    "Property management": "Property management"
  };

  function pad4(n) { return String(n).padStart(4, "0"); }

  /* A business-hours timestamp in Lagos (UTC+1) written out as UTC, so the desk
     never shows a call logged at three in the morning.

     The exception is a stamp authored as "today" (days ago 0): a fixed clock
     hour is a future time whenever the desk is opened earlier in the day than
     it, and a record logged in the future reads as a negative age everywhere
     the desk computes one, and falls out of the weekly buckets while the
     reports page still claims to count the queue. Same-day work is therefore
     placed backwards from the opening moment instead — the enquiry first, then
     its status move, then its notes, in that order — because a time a person
     can compare against their own clock is more honest than a business hour
     that has not happened yet. `rank` orders the stamps inside one record and
     `i` keeps two records logged today from sharing an instant. */
  function isoAt(now, daysAgo, hour, minute, rank, i) {
    if (daysAgo > 0) {
      var d = new Date(now - daysAgo * DAY);
      d.setUTCHours(hour, minute, 0, 0);
      if (d.getTime() <= now) { return d.toISOString(); }
    }
    return new Date(now - ((rank + 1) * 45 - i) * 60000).toISOString();
  }

  function hourOf(entry, i) { return 9 + (i % 8); }

  /* Ranks for the same-day fallback in isoAt, oldest first: the enquiry, the
     move that set the current status, then the notes in the order they were
     authored. A rank is spent only on a stamp that exists and no two stamps in
     a record share one, so a record worked entirely today still has a readable
     timeline instead of four entries at the same minute. */
  function stampRanks(a) {
    var notes = a.notes.length;
    var moved = a.status === "New" ? 0 : 1;
    return {
      created: notes + moved,
      moved: notes,
      note: function (j) { return notes - 1 - j; }
    };
  }

  function enquiries(now) {
    var base = typeof now === "number" ? now : Date.now();
    return AUTHORED.map(function (a, i) {
      var rank = stampRanks(a);
      var created = isoAt(base, a.days, hourOf(a, i), (i * 7) % 60, rank.created, i);
      var moved = a.status === "New" ? null : isoAt(base, Math.max(0, a.days - 1), hourOf(a, i) + 1, (i * 13) % 60, rank.moved, i);
      return {
        ref: "CRS-E-" + pad4(START_REF + i),
        propertyRef: a.ref,
        name: a.name,
        email: a.email,
        phone: a.phone,
        city: a.city,
        service: SERVICE_BY_LINE[a.service] || a.service,
        intent: a.intent,
        budget: a.budget,
        message: a.message,
        viewingSlot: a.when,
        source: "website",
        demo: true,
        page: null,
        status: a.status,
        createdAt: created,
        statusAt: moved,
        notes: a.notes.map(function (n, j) {
          return {
            by: n.by,
            at: isoAt(base, n.days, 12, (i * 11) % 60, rank.note(j), i),
            text: n.text
          };
        })
      };
    });
  }

  /* History is not authored alongside the queue. assets/store.js derives it
     from these records (createdAt, statusAt, notes[].at), so the panel cannot
     name an event the queue does not support and a reset rebuilds the log
     rather than replaying a remembered one. */

  return {
    DAY: DAY,
    START_REF: START_REF,
    AUTHORED: AUTHORED,
    enquiries: enquiries
  };
})();

if (typeof window !== "undefined") { window.CRESTLINE_OPS_SEED = CRESTLINE_OPS_SEED; }
if (typeof module !== "undefined" && module.exports) { module.exports = CRESTLINE_OPS_SEED; }
