#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Crestline Properties — page assembler.

The six pages share a masthead, a utility bar, a footer and a script tail.
Hand-copying those regions six times guarantees they drift apart, and a site
whose nav differs between pages is a site with six navs to test. So the shared
regions are cut out of index.html once, live in tools/chrome/ as build inputs,
and every page is assembled from them here.

Nothing else is generated: each page's <main> is authored HTML (it has to be,
because the forms in it are the ones the validator and the harness read), and
the script tail stays a plain list of tags so the site works from file://
without a bundler.

The script asserts its own output: after writing, it re-reads every page,
extracts the three shared regions and compares their digests. If a page ever
gains a private fork of the footer, the build fails instead of shipping it.

    python tools/build-pages.py
"""

import hashlib
import io
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME = os.path.join(ROOT, "tools", "chrome")

HEAD = u"""<!DOCTYPE html>
<html lang="en-NG">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{description}">
<link rel="icon" href="assets/crestline/mark.svg" type="image/svg+xml">
<link rel="stylesheet" href="assets/crestline.css">
<link rel="stylesheet" href="assets/site.css">
</head>
<body data-page="{page}">
"""

PAGES = [
    ("index.html", "home",
     u"Crestline Properties \u2014 managed listings in Lagos, Abuja and Port Harcourt",
     u"The Crestline register of homes, offices and land for sale, to rent and for short stay in Lagos, "
     u"Abuja and Port Harcourt, with title and fees stated on every listing."),
    ("properties.html", "properties",
     u"The register \u2014 Crestline Properties",
     u"Search and filter every Crestline listing by city, purpose, type, status and price band, with the fee "
     u"basis stated beside each figure."),
    ("property.html", "property",
     u"Listing detail \u2014 Crestline Properties",
     u"One listing at a time: drawings, facts, title position, service charge, the rent schedule and the "
     u"consultant who holds the file."),
    ("services.html", "services",
     u"Services and fees \u2014 Crestline Properties",
     u"Property management, lettings, sales, facilities, valuation and owner reporting \u2014 what each "
     u"instruction covers and how each fee is written."),
    ("about.html", "about",
     u"The practice \u2014 Crestline Properties",
     u"How the register is kept honest: standing positions, the three offices, the consultants who hold the "
     u"files and the months each listing was published."),
    ("contact.html", "contact",
     u"Contact and offices \u2014 Crestline Properties",
     u"Write to the office that holds the property. Three desks, the enquiry form, and what each response "
     u"is committed to."),
]

FRAGMENTS = ["chrome_top.html", "chrome_footer.html", "chrome_scripts.html"]


def read(path):
    with io.open(path, encoding="utf-8", newline="") as fh:
        return fh.read()


def write(path, text):
    with io.open(path, "w", encoding="utf-8", newline="") as fh:
        fh.write(text)


def digest(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def main():
    parts = {}
    for name in FRAGMENTS:
        text = read(os.path.join(CHROME, name))
        if "\r" in text:
            sys.exit("%s contains CR; the build expects LF-only fragments" % name)
        parts[name] = text

    top, footer, scripts = (parts["chrome_top.html"], parts["chrome_footer.html"],
                            parts["chrome_scripts.html"])

    # Build inputs checked before anything is written, so a bad fragment never
    # leaves a half-assembled site behind.
    if not top.startswith(u'<a class="skip-link"') or not top.rstrip().endswith(u"</header>"):
        sys.exit("chrome_top.html must run from the skip link to the closed header")
    if not footer.startswith(u'<footer class="footer') or not footer.rstrip().endswith(u"</footer>"):
        sys.exit("chrome_footer.html must be exactly the footer element")
    if u"data/properties.js" not in scripts or not scripts.rstrip().endswith(u"</html>"):
        sys.exit("chrome_scripts.html must carry the script tail and close the document")

    for fname, page, title, desc in PAGES:
        body_name = "body_%s.html" % ("home" if page == "home" else page)
        body_path = os.path.join(CHROME, body_name)
        if not os.path.exists(body_path):
            sys.exit("missing body fragment: %s" % body_name)
        body = read(body_path)
        if "\r" in body:
            sys.exit("%s contains CR" % body_name)
        if not body.startswith(u'<main id="main">'):
            sys.exit("%s must open the main element" % body_name)
        if not body.rstrip().endswith(u"</main>"):
            sys.exit("%s must end with the closed main element" % body_name)
        doc = HEAD.format(title=title, description=desc, page=page) + top + body + u"\n" + footer + scripts
        out = os.path.join(ROOT, fname)
        write(out, doc)

    # Prove the shared regions survived assembly, by reading the shipped files
    # back rather than trusting the strings that were written. Only <head> is
    # allowed to differ between pages.
    fails = []
    seen = {"top": set(), "post": set()}
    for fname, page, title, desc in PAGES:
        doc = read(os.path.join(ROOT, fname))
        main_open = doc.index(u'<main id="main">')
        main_close = doc.index(u"</main>\n") + len(u"</main>\n")
        skip = doc.index(u'<a class="skip-link"')
        top_region = doc[skip:main_open]
        post_region = doc[main_close:]
        seen["top"].add(digest(top_region))
        seen["post"].add(digest(post_region))
        if digest(top_region) != digest(top):
            fails.append("%s: masthead region differs from chrome_top.html" % fname)
        if digest(doc[main_open:main_close].strip()) != digest(read(
                os.path.join(CHROME, "body_%s.html" % ("home" if page == "home" else page))).strip()):
            fails.append("%s: main region differs from its body fragment" % fname)
        if not doc[:skip].endswith(u'<body data-page="%s">\n' % page):
            fails.append("%s: data-page is not %s" % (fname, page))

    for region, values in seen.items():
        if len(values) != 1:
            fails.append("shared region '%s' is not byte-identical across the six pages" % region)

    print("pages assembled: %d" % len(PAGES))
    for fname, page, title, desc in PAGES:
        path = os.path.join(ROOT, fname)
        text = read(path)
        print("  %-18s %6d B  sha256=%s  data-page=%s" % (fname, len(text.encode("utf-8")), digest(text), page))
    if fails:
        for f in fails:
            print("FAIL " + f)
        return 1
    print("shared regions byte-identical: masthead, footer, script tail")
    return 0


if __name__ == "__main__":
    sys.exit(main())
