#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Crestline — census the hosted copy for references that point nowhere.

tools/stage-pages.sh assembles the two applications into one directory tree, and a
demo that loads a white page because one path moved is worse than no demo. This
walks every HTML, CSS and JS file in the copy and resolves each local reference it
can see against the files that are actually there.

Two limits, stated rather than hidden. A URL assembled wholly at runtime -- the
listing drawings, whose file name is built from a record reference and never
appears as a string -- cannot be seen here, and tools/verify.sh grades those in a
real browser. What this census does catch is a literal prefix such as
"../crestline-properties/property.html?ref=" that a script concatenates a value
onto, because the path half of that URL is text in the file and a directory that
moved on the way into the copy makes it 404. And the census follows references, not
redirects, so a URL that works only after a hop is reported as missing.

A reference inside HTML or CSS must resolve against that file's own directory,
because that is what a browser does. A reference inside a script is resolved
against whichever page runs it, so a script's URLs are checked against the
script's directory and every directory above it up to the copy root. The
difference is not pedantry: 25 of the references in the shipped scripts are
page-relative strings such as "properties.html?ref=CRS-L-101", and grading those
as though they sat next to the script reports a broken site that loads fine.
Inside a script only a literal that carries a slash is treated as a URL; a bare
"properties.js" is a module name or a file joined to a directory variable, and a
browser never resolves it.

    python tools/page-census.py <dist-directory>

Exit 0 with no missing reference, 1 with at least one, 2 on a usage error.
"""

import hashlib
import io
import os
import re
import sys

REF = re.compile(
    r"""(?:href|src)\s*=\s*["']([^"'#?\s]+\.(?:html?|css|js|json|svg|png|jpg|jpeg|gif|webp|ico|woff2?))(?:[?#][^"']*)?["']"""
    r"""|url\(\s*["']?([^"')]+\.(?:svg|png|jpg|jpeg|gif|webp|css|woff2?))["']?\s*\)"""
    r"""|fetch\(\s*["']([^"']+\.(?:js|json|css))["']""",
    re.I,
)
REMOTE = re.compile(r"""^(https?:)?//|^data:|^mailto:|^tel:|^javascript:|^#""", re.I)
# A quoted literal that ends in a file extension, whether or not a query follows it
# inside the same quotes. This is the concatenated-URL case: the prefix a script
# hands to the browser is text, so it can be resolved even though the full URL is
# assembled at run time.
DYN = re.compile(
    r"""(["'])([^"'\n]*\.(?:html?|css|js|json|svg|png|jpg|jpeg|gif|webp|ico|woff2?))(?:[?#][^"']*)?\1""",
    re.I,
)
PHONE = re.compile(r"""(?<!\d)(?:\+234 ?|0)[789]\d{2}[ -]?\d{3}[ -]?\d{3,4}(?!\d)""")
PLACEHOLDER = re.compile(r"""^(?:\+234 ?|0)800 ?000 ?00\d{2}$""")


def h16(path):
    with io.open(path, "rb") as fh:
        return hashlib.sha256(fh.read()).hexdigest()[:16]


def main():
    if len(sys.argv) != 2:
        sys.stderr.write(__doc__.strip().splitlines()[-1] + "\n")
        return 2
    root = os.path.abspath(sys.argv[1])
    if not os.path.isdir(root):
        sys.stderr.write("not a directory: %s\n" % root)
        return 2

    files, checked, missing, cr, old = [], 0, [], 0, 0
    dyn, dyn_missing = 0, []
    for dirpath, _dirs, names in os.walk(root):
        for n in sorted(names):
            files.append(os.path.join(dirpath, n))

    html = [p for p in files if p.endswith(".html")]
    for p in sorted(files):
        if not p.endswith((".html", ".css", ".js", ".json", ".svg")):
            continue
        with io.open(p, encoding="utf-8", errors="replace", newline="") as fh:
            text = fh.read()
        cr += text.count("\r")
        rel = os.path.relpath(p, root).replace("\\", "/")
        for m in REF.finditer(text):
            ref = next(g for g in m.groups() if g)
            if REMOTE.match(ref):
                continue
            if p.endswith((".html", ".css")):
                # A browser resolves these against the document or stylesheet that
                # carries them, which is the file being read.
                bases = [os.path.dirname(p)]
            else:
                # A URL written inside a script is resolved by the browser against
                # the page that runs it, not the script's own directory, so every
                # directory from the script up to the copy root is a legal base.
                bases, d = [os.path.dirname(p)], os.path.dirname(p)
                while os.path.abspath(d) != root:
                    d = os.path.dirname(d)
                    bases.append(d)
            checked += 1
            if not any(os.path.exists(os.path.normpath(os.path.join(b, ref.lstrip("/")))) for b in bases):
                missing.append("%s -> %s" % (rel, ref))

        if p.endswith(".js"):
            # The concatenated case: a script that builds an anchor from a literal
            # prefix and a value. The prefix is a URL as far as the browser is
            # concerned, so it is resolved the same way -- against the page that
            # runs the script, which means this file's directory and its ancestors.
            bases, d = [os.path.dirname(p)], os.path.dirname(p)
            while os.path.abspath(d) != root:
                d = os.path.dirname(d)
                bases.append(d)
            for lineno, line in enumerate(text.split("\n"), 1):
                for m in DYN.finditer(line):
                    ref = m.group(2)
                    if "/" not in ref or REMOTE.match(ref):
                        continue
                    dyn += 1
                    if not any(os.path.exists(os.path.normpath(os.path.join(b, ref.lstrip("/")))) for b in bases):
                        dyn_missing.append("%s:%d -> %s" % (rel, lineno, ref))

    # The number the site must not carry. Not a list of the two values that were
    # already removed, because a value list only ever catches the values the author
    # thought of: the rule is that every telephone-shaped token in a shipped file
    # must be in the 0800-000-00xx placeholder family this project writes for its
    # fictional lines, and anything else is a number a visitor could dial.
    for p in files:
        if not p.endswith((".html", ".js", ".json")):
            continue
        with io.open(p, encoding="utf-8", errors="replace") as fh:
            body = fh.read()
        hits = []
        for m in PHONE.finditer(body):
            token = m.group(0)
            digits = re.sub(r"\D", "", token)
            if not 10 <= len(digits) <= 13:
                continue
            if not digits.startswith(("234", "0")):
                continue
            if PLACEHOLDER.match(token):
                continue
            hits.append(token)
        if hits:
            rel = os.path.relpath(p, root).replace("\\", "/")
            old += len(hits)
            for t in hits:
                print("  OLD NUMBER %s | %s" % (rel, t))

    print("files in the copy: %d" % len(files))
    print("local references resolved: %d" % checked)
    print("missing references: %d" % len(missing))
    for m in missing:
        print("  MISSING " + m)
    print("path literals assembled inside scripts: %d" % dyn)
    print("unresolvable dynamic references: %d" % len(dyn_missing))
    for m in dyn_missing:
        print("  MISSING-DYNAMIC " + m)
    print("CR bytes in text files: %d" % cr)
    print("telephone-shaped tokens outside the placeholder family: %d" % old)
    print("pages:")
    for p in sorted(html):
        print("  %-26s %7d B  sha256=%s" % (os.path.relpath(p, root).replace("\\", "/"),
                                            os.path.getsize(p), h16(p)))
    ok = not missing and not dyn_missing and cr == 0 and old == 0
    print("RESULT: %s" % ("PASS" if ok else "FAIL"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
