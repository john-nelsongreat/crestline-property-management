#!/usr/bin/env python3
"""Generate every Crestline vector asset from data/properties.json.

Everything the two products display as an image is produced here, from the
record, so no asset can drift from the listing it illustrates and so a
reviewer can delete assets/ and rebuild it with one command:

    python tools/make-assets.py

Outputs (all under assets/):
    crestline/mark.svg          brand glyph, dark, for light backgrounds
    crestline/mark-light.svg    the same glyph in bone, for dark backgrounds
    crestline/icons.js          the 40-glyph stroke set, as a JS module
    properties/<ref>.svg        one duotone elevation per listing (1200x900)
    properties/<ref>-summary.svg   the listing fact sheet, set from the record
    properties/<ref>-position.svg  price position, only where 3+ comparables
    pages/hero.svg              homepage composition (1600x900)
    pages/map.svg               coverage map, nodes from offices[]

data/manifest.js lists every file written, with its byte size, and which
views each listing has. The pages read their image tags from that manifest,
and tools/build-check.sh proves every listed path exists at the listed size
and that nothing on disk is absent from it — which is how a stale output from
an earlier revision of this generator gets caught rather than shipped.

Files this generator owns are pruned before writing: a listing removed from
the JSON loses its drawings instead of leaving an orphan an image tag could
still point at. Only names matching the patterns above are ever removed.

Original vector work, not photography: nothing here depicts a real building,
so the portfolio makes no claim about a property it has not inspected and
leaves no licence question for a reviewer who wants to reuse it.

Determinism: same JSON in, byte-identical SVG out. tools/build-check.sh proves
it by regenerating into a temp tree and diffing.

Composition is driven by elevation.form, one of seven archetypes (detached,
semi, terrace, low_block, apartment_block, commercial, land), so a duplex and
an office plate do not come out as the same rectangle with a different number
of windows.
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(ROOT, "data", "properties.json")

W, H = 1200, 900
GY = 688  # ground line: leaves a 212px paved forecourt

PALETTES = {
    "dawn": {
        "sky": ["#dfd6c6", "#f8ecd9"], "sun": ("#f0cfa0", 0.9), "haze": "#c9bfae",
        "ground": "#d3c8b1", "ground_dark": "#bcae93", "road": "#c2b49a",
        "wall_a": "#1d544a", "wall_b": "#143c34", "wall_c": "#0e2b25", "wall_d": "#256558",
        "win": "#f7e8c8", "win_off": "#3d6d62", "trim": "#c89a54",
        "foliage": "#4d6f52", "trunk": "#3a4a3a",
    },
    "noon": {
        "sky": ["#d6e4e1", "#f9f6ee"], "sun": None, "haze": "#bccbc7",
        "ground": "#d8ceba", "ground_dark": "#c3b9a3", "road": "#c9bfa9",
        "wall_a": "#226255", "wall_b": "#17453b", "wall_c": "#102f28", "wall_d": "#2d7566",
        "win": "#eaf2ee", "win_off": "#4f7d71", "trim": "#c89a54",
        "foliage": "#3f7050", "trunk": "#33463a",
    },
    "dusk": {
        "sky": ["#39485a", "#e7c096"], "sun": ("#f0bd82", 0.85), "haze": "#667279",
        "ground": "#847c6c", "ground_dark": "#6f6859", "road": "#7d7566",
        "wall_a": "#18403a", "wall_b": "#102c27", "wall_c": "#0a1d1a", "wall_d": "#215047",
        "win": "#ffd48c", "win_off": "#2a4740", "trim": "#e3b071",
        "foliage": "#2b4a3d", "trunk": "#1d2a25",
    },
    "overcast": {
        "sky": ["#d4d6d2", "#ecebe4"], "sun": None, "haze": "#c3c5c0",
        "ground": "#cbc9be", "ground_dark": "#b6b4a9", "road": "#bdbbb0",
        "wall_a": "#456b63", "wall_b": "#315049", "wall_c": "#243b35", "wall_d": "#527a71",
        "win": "#dfe7e3", "win_off": "#67847d", "trim": "#b3945f",
        "foliage": "#547359", "trunk": "#465248",
    },
}


def esc(s):
    return (str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            .replace('"', "&quot;"))


def r(n):
    return round(n + 1e-9, 1)


def svg_doc(w, h, shapes, title, desc):
    body = "\n".join("  " + s for s in shapes)
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" '
        'viewBox="0 0 %d %d" role="img" aria-labelledby="t d">\n'
        '  <title id="t">%s</title>\n  <desc id="d">%s</desc>\n%s\n</svg>\n'
        % (w, h, w, h, esc(title), esc(desc), body)
    )


# --------------------------------------------------------------------------
# primitives
# --------------------------------------------------------------------------

def rect(x, y, w2, h2, fill, opacity=1, stroke=None, sw=1, dash=None, rx=None):
    a = '<rect x="%s" y="%s" width="%s" height="%s" fill="%s"' % (r(x), r(y), r(w2), r(h2), fill)
    if rx is not None:
        a += ' rx="%s"' % r(rx)
    if opacity != 1:
        a += ' opacity="%s"' % opacity
    if stroke:
        a += ' stroke="%s" stroke-width="%s"' % (stroke, sw)
        if dash:
            a += ' stroke-dasharray="%s"' % dash
    return a + "/>"


def win(x, y, w2, h2, fill, frame, sill=False):
    out = [rect(x, y, w2, h2, fill), rect(x, y, w2, h2, "none", stroke=frame, sw=1.2)]
    if sill:
        out.append(rect(x - 3, y + h2, w2 + 6, 4, frame, 0.75))
    return out


def grid_windows(x, y, w2, h2, rows, cols, p, lit_every=3, sill=False, seed=0):
    """A window grid inset into a facade panel."""
    out = []
    pad_x, pad_y = w2 * 0.08, h2 * 0.09
    cw = (w2 - 2 * pad_x) / cols
    chh = (h2 - 2 * pad_y) / rows
    ww, wh = cw * 0.62, min(chh * 0.56, 46)
    for row in range(rows):
        for col in range(cols):
            wx = x + pad_x + col * cw + (cw - ww) / 2
            wy = y + pad_y + row * chh + (chh - wh) / 2
            lit = ((row * cols + col + seed) % lit_every) != 0
            out += win(wx, wy, ww, wh, p["win"] if lit else p["win_off"], p["wall_c"], sill)
    return out


def glazing_bands(x, y, w2, h2, floors, p):
    """Continuous horizontal ribbon glazing: the commercial facade."""
    out = []
    fh = h2 / floors
    for i in range(floors):
        by = y + i * fh + fh * 0.24
        out.append(rect(x + 8, by, w2 - 16, fh * 0.44, p["win"], 0.92))
        out.append(rect(x + 8, by + fh * 0.44, w2 - 16, 3, p["wall_c"], 0.8))
        for m in range(1, 6):
            out.append(rect(x + 8 + (w2 - 16) * m / 6, by, 3, fh * 0.44, p["wall_c"], 0.55))
    return out


def parapet(x, y, w2, p, hgt=16):
    return [rect(x - 8, y - hgt, w2 + 16, hgt, p["wall_c"]),
            rect(x - 8, y - hgt - 4, w2 + 16, 5, p["trim"], 0.85)]


def gable(x, y, w2, p, rise=72):
    """Two-tone hip/gable roof so the mass reads as a volume, not a sticker."""
    mid = x + w2 / 2
    return ['<path d="M%s %s L%s %s L%s %s Z" fill="%s"/>' % (r(x - 14), r(y), r(mid), r(y - rise), r(x + w2 + 14), r(y), p["wall_c"]),
            '<path d="M%s %s L%s %s L%s %s Z" fill="%s" opacity="0.75"/>' % (r(mid), r(y - rise), r(x + w2 + 14), r(y), r(mid), r(y), p["wall_b"]),
            rect(x - 16, y - 2, w2 + 32, 6, p["trim"], 0.6)]


def mansard(x, y, w2, p, rise=54):
    out = ['<path d="M%s %s L%s %s L%s %s L%s %s Z" fill="%s"/>'
           % (r(x - 16), r(y), r(x + w2 * 0.16), r(y - rise), r(x + w2 * 0.84), r(y - rise), r(x + w2 + 16), r(y), p["wall_c"])]
    out.append(rect(x + w2 * 0.16, y - rise - 12, w2 * 0.68, 13, p["wall_b"]))
    for i in range(2):
        ox = x + w2 * (0.32 + i * 0.3)
        out += win(ox, y - rise + 4, 30, 22, p["win"], p["wall_c"])
    return out


def palm(x, base_y, scale, p):
    # clamped, because a form that places a tree off the left edge used to
    # leave a bare trunk fragment painted against the frame
    x = max(78, min(x, W - 78))
    th = 96 * scale
    out = ['<path d="M%s %s q %s %s %s %s" stroke="%s" stroke-width="%s" fill="none" stroke-linecap="round"/>'
           % (r(x), r(base_y), r(11 * scale), r(-th * 0.55), r(-4 * scale), r(-th), p["trunk"], r(6 * scale))]
    tip_x, tip_y = x - 4 * scale, base_y - th
    for dx, dy in [(-34, -14), (-20, -32), (4, -36), (26, -28), (38, -8), (20, 8), (-16, 10), (-36, 2)]:
        out.append('<path d="M%s %s q %s %s %s %s" stroke="%s" stroke-width="%s" fill="none" stroke-linecap="round"/>'
                   % (r(tip_x), r(tip_y), r(dx * 0.55), r(dy * 0.45 - 9 * scale), r(dx * scale), r(dy * scale),
                      p["foliage"], r(3.6 * scale)))
    return out


def canopy(x, base_y, rad, p):
    x = max(60 + rad, min(x, W - 60 - rad))
    return [rect(x - 3, base_y - rad * 1.05, 6, rad * 1.1, p["trunk"]),
            '<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (r(x), r(base_y - rad * 1.25), r(rad * 0.78), p["foliage"]),
            '<circle cx="%s" cy="%s" r="%s" fill="%s" opacity="0.85"/>' % (r(x - rad * 0.62), r(base_y - rad * 0.95), r(rad * 0.55), p["foliage"]),
            '<circle cx="%s" cy="%s" r="%s" fill="%s" opacity="0.9"/>' % (r(x + rad * 0.6), r(base_y - rad * 0.98), r(rad * 0.52), p["foliage"])]


def door(x, y_bottom, w2, h2, p, fanlight=True):
    out = [rect(x, y_bottom - h2, w2, h2, p["wall_c"])]
    out.append(rect(x + 5, y_bottom - h2 + (12 if fanlight else 0), w2 - 10, h2 - (12 if fanlight else 0), p["trim"], 0.88))
    if fanlight:
        out.append(rect(x + 5, y_bottom - h2 + 4, w2 - 10, 7, p["win"], 0.9))
    out.append(rect(x + w2 / 2 - 1, y_bottom - h2 + 14, 2, h2 - 16, p["wall_c"], 0.6))
    return out


def balcony(x, y, w2, p, bars=9):
    out = [rect(x, y - 34, w2, 5, p["trim"]),
           rect(x, y, w2, 6, p["trim"])]
    for i in range(bars):
        out.append(rect(x + 4 + i * ((w2 - 8) / (bars - 1)), y - 30, 3, 30, p["trim"], 0.85))
    return out


def wall_run(x, y_top, w2, p, hgt=52, cap=True):
    out = [rect(x, y_top, w2, hgt, p["wall_c"], 0.92)]
    if cap:
        out.append(rect(x, y_top - 5, w2, 6, p["trim"], 0.7))
    return out


def gate(x, y_bottom, w2, h2, p, bars=6):
    out = [rect(x, y_bottom - h2, w2, h2, "none", stroke=p["wall_a"], sw=3)]
    for i in range(bars):
        out.append(rect(x + 7 + i * ((w2 - 14) / (bars - 1)), y_bottom - h2 + 6, 4, h2 - 6, p["wall_a"], 0.85))
    return out


def driveway(cx, p, spread=150):
    return ['<path d="M%s %s L%s %s L%s %s L%s %s Z" fill="%s" opacity="0.6"/>'
            % (r(cx - 46), r(GY + 2), r(cx + 46), r(GY + 2), r(cx + spread), r(H), r(cx - spread), r(H), p["road"])]


def haze_skyline(p, xs):
    out = []
    for hx, hw, hh in xs:
        out.append(rect(hx, GY - hh, hw, hh, p["haze"], 0.4))
    return out


def ground_dressing(p, cx, spread=520):
    """Kerb, paved forecourt with visible joints, a planting row, and a shadow.

    Without this the bottom quarter of every elevation is flat colour and the
    building looks like it is floating above the frame.
    """
    out = ['<ellipse cx="%s" cy="%s" rx="%s" ry="16" fill="%s" opacity="0.32"/>'
           % (r(cx), r(GY + 10), r(spread), p["ground_dark"]),
           rect(0, GY + 2, W, 9, p["ground_dark"], 0.9),
           rect(0, GY + 11, W, H - GY - 11, p["road"])]
    for i in range(13):
        out.append(rect(i * 96 + 46, GY + 11, 4, H - GY - 11, p["ground_dark"], 0.5))
    for j in range(3):
        out.append(rect(0, GY + 52 + j * 62, W, 3, p["ground_dark"], 0.32))
    # a continuous planted edge across the front, so the foreground has a stop
    out.append(rect(0, H - 44, W, 44, p["foliage"], 0.92))
    for i in range(15):
        hx = 26 + i * 84
        out.append('<ellipse cx="%s" cy="%s" rx="58" ry="26" fill="%s"/>' % (r(hx), r(H - 42), p["foliage"]))
        out.append('<ellipse cx="%s" cy="%s" rx="30" ry="12" fill="%s" opacity="0.45"/>'
                   % (r(hx - 12), r(H - 52), p["wall_d"]))
    return out


def sky(p, sun_x=None):
    out = ['<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">'
           '<stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient></defs>'
           % (p["sky"][0], p["sky"][1]),
           rect(0, 0, W, H, "url(#sky)")]
    if p["sun"]:
        c, o = p["sun"]
        out.append('<circle cx="%s" cy="188" r="58" fill="%s" opacity="%s"/>' % (sun_x or 964, c, o))
    out.append(rect(0, GY, W, H - GY, p["ground"]))
    out.append(rect(0, GY, W, 4, p["ground_dark"], 0.85))
    return out


# --------------------------------------------------------------------------
# the seven forms
# --------------------------------------------------------------------------

def form_detached(ev, p):
    """Set-back family house: main mass, lower wing, garage block, compound wall."""
    out = []
    storeys = max(2, min(int(ev["storeys"] or 3), 4))
    bays = max(3, min(int(ev["bays"] or 4), 5))
    bw, bh = 130 + bays * 88, 120 + storeys * 90
    bx, by = 296 + ev.get("offset", 0), GY - bh
    out.append(rect(bx, by, bw, bh, p["wall_a"]))
    out.append(rect(bx, by, 16, bh, p["wall_d"], 0.5))
    out += grid_windows(bx + 22, by + 12, bw - 44, bh - 104, storeys, bays, p, seed=1)
    out += parapet(bx, by, bw, p) if ev["roof"] in ("parapet", "flat") else (
        gable(bx, by, bw, p, 84) if ev["roof"] == "hip" else mansard(bx, by, bw, p))
    if ev.get("balcony"):
        out += balcony(bx + 28, by + bh / storeys + 18, bw * 0.42, p)

    wx, ww = bx + bw + 6, 164
    wh = bh * 0.58
    out.append(rect(wx, GY - wh, ww, wh, p["wall_b"]))
    out += grid_windows(wx + 14, GY - wh + 14, ww - 28, wh - 46, max(1, storeys - 1), 1, p, seed=2)
    out += parapet(wx, GY - wh, ww, p, 12)

    # garage on the side the plot allows, so two detached houses are not mirrors
    gw, gh = 176, 124
    gx = bx - 196 if ev.get("garage_side", "left") == "left" else wx + ww + 26
    out.append(rect(gx, GY - gh, gw, gh, p["wall_b"]))
    out += gable(gx, GY - gh, gw, p, 52)
    for i in range(2):
        cx = gx + 18 + i * ((gw - 38) / 2)
        out.append(rect(cx, GY - gh + 34, (gw - 44) / 2, gh - 34, p["wall_c"]))
        for ln in range(4):
            out.append(rect(cx, GY - gh + 42 + ln * 19, (gw - 44) / 2, 2.5, p["trim"], 0.55))

    out += door(bx + bw / 2 - 34, GY, 68, 100, p)
    out.append(rect(bx + bw / 2 - 56, GY - 118, 112, 15, p["wall_b"]))

    left = min(gx, bx - 210)
    right = max(gx + gw, wx + ww) + 130
    out += wall_run(left, GY - 56, right - left, p)
    out += gate(right - 100, GY - 4, 96, 104, p)
    out += driveway(bx + bw / 2, p)
    out += palm(right + 40, GY + 8, 1.35, p)
    out += canopy(left - 46, GY + 6, 58, p)
    return out


def form_semi(ev, p):
    """Two mirrored halves on one party wall — the government-layout house."""
    out = []
    total_w, half = 640, 320
    x0 = (W - total_w) / 2 + ev.get("offset", 0)
    hh = 252
    for k in range(2):
        hx = x0 + k * half
        out.append(rect(hx, GY - hh, half - 6, hh, p["wall_a"] if k == 0 else p["wall_d"]))
        out += gable(hx, GY - hh, half - 6, p, 92)
        out += grid_windows(hx + 20, GY - hh + 26, half - 52, 118, 2, 3, p, seed=k, sill=True)
        out += door(hx + half / 2 - 66, GY, 62, 96, p)
        out.append(rect(hx + half / 2 - 86, GY - 108, 102, 13, p["wall_b"]))
    out.append(rect(x0 + half - 9, GY - 288, 11, 288, p["wall_c"], 0.9))
    # quarters and carport behind the garden
    out.append(rect(x0 + total_w + 44, GY - 116, 168, 116, p["wall_b"]))
    out += gable(x0 + total_w + 44, GY - 116, 168, p, 46)
    out += grid_windows(x0 + total_w + 60, GY - 94, 138, 52, 1, 2, p, seed=1)
    out += canopy(x0 - 96, GY + 8, 84, p)
    out += canopy(x0 - 208, GY + 8, 58, p)
    out += wall_run(x0 - 262, GY - 44, total_w + 520, p, 44)
    out += gate(x0 + total_w + 232, GY - 2, 90, 82, p, 5)
    out += driveway(x0 + half, p, 210)
    return out


def form_terrace(ev, p):
    """A row of linked units under repeating roof segments."""
    out = []
    n = int(ev.get("units", 4))
    uw = 228
    x0 = (W - n * uw) / 2 + ev.get("offset", 0)
    hh = 302
    for k in range(n):
        hx = x0 + k * uw
        shade = p["wall_a"] if k % 2 == 0 else p["wall_d"]
        out.append(rect(hx, GY - hh, uw - 4, hh, shade))
        out += gable(hx, GY - hh, uw - 4, p, 66)
        out += grid_windows(hx + 18, GY - hh + 24, uw - 40, 116, 2, 2, p, seed=k, lit_every=3)
        out += door(hx + uw / 2 - 70, GY, 58, 92, p, fanlight=False)
        out.append(rect(hx + 16, GY - hh + 156, uw - 38, 5, p["trim"], 0.5))
        if ev.get("balcony"):
            out += balcony(hx + 24, GY - hh + 142, uw - 58, p, 6)
    if ev.get("end"):
        ex = x0 + n * uw - 4
        out.append(rect(ex, GY - hh - 26, 138, hh + 26, p["wall_b"]))
        out += grid_windows(ex + 16, GY - hh, 106, hh - 70, 3, 1, p, seed=3)
        out += parapet(ex, GY - hh - 26, 138, p, 12)
    out += wall_run(x0 - 104, GY - 38, n * uw + 300, p, 38, cap=False)
    out += palm(x0 - 148, GY + 6, 1.15, p)
    out += canopy(x0 + n * uw + 176, GY + 6, 50, p)
    return out


def form_low_block(ev, p):
    """Two or three storeys of flats over an open compound: the lettings stock."""
    out = []
    storeys = max(2, min(int(ev["storeys"] or 2), 3))
    cols = max(4, min(int(ev["bays"] or 5), 6))
    bw, bh = 180 + cols * 92, storeys * 100 + 48
    bx, by = (W - bw) / 2 + ev.get("offset", 0), GY - bh
    out.append(rect(bx, by, bw, bh, p["wall_a"]))
    if ev["roof"] in ("flat", "parapet"):
        out += parapet(bx, by, bw, p, 14)
    else:
        out += gable(bx, by, bw, p, 52)
    for row in range(storeys):
        ry = by + 30 + row * 100
        out += grid_windows(bx + 20, ry, bw - 40, 78, 1, cols, p, seed=row, sill=True)
        out.append(rect(bx, ry + 84, bw, 4, p["wall_c"], 0.5))
    for k in range(2):
        out += door(bx + bw * (0.3 + 0.4 * k) - 28, GY, 56, 84, p, fanlight=False)
    # external stair to the upper floor, on the side the record does not use
    sx = bx + bw + 14 if ev.get("stair_side", "right") == "right" else bx - 108
    out.append(rect(sx, GY - bh * 0.68, 94, bh * 0.68, p["wall_b"], 0.95))
    for i in range(6):
        out.append(rect(sx + 7, GY - 16 - i * 26, 80, 5, p["wall_c"]))
        out.append(rect(sx + 7, GY - 16 - i * 26, 4, 26, p["wall_c"], 0.7))
    out.append(rect(sx, GY - bh * 0.68 - 9, 94, 10, p["trim"], 0.7))
    # boys' quarters block at the rear
    qx = bx - 214 if ev.get("stair_side", "right") == "right" else bx + bw + 128
    out.append(rect(qx, GY - 124, 190, 124, p["wall_b"]))
    out += gable(qx, GY - 124, 190, p, 44)
    out += grid_windows(qx + 16, GY - 98, 158, 52, 1, 3, p, seed=2)
    out += wall_run(min(bx, qx) - 46, GY - 34, abs(qx - bx) + bw + 190 + 92, p, 34, cap=False)
    out += palm(min(bx, qx) - 96, GY + 6, 1.2, p)
    out += canopy(max(bx + bw, qx + 190) + 76, GY + 6, 52, p)
    return out


def form_apartment_block(ev, p):
    """A mid-rise slab with a service core, podium parking and stacked balconies."""
    out = []
    storeys = max(4, min(int(ev["storeys"] or 5), 7))
    cols = max(3, min(int(ev["bays"] or 4), 5))
    bw = 240 + cols * 76
    bh = storeys * 86
    bx = 316 + ev.get("offset", 0)
    by = GY - bh
    out.append(rect(bx, by, bw, bh, p["wall_a"]))
    out += parapet(bx, by, bw, p, 20)
    out += grid_windows(bx + 18, by + 16, bw - 232, bh - 108, storeys, cols, p, seed=1, lit_every=4)
    # service core, taller than the slab
    cx = bx + bw - 196
    out.append(rect(cx, by - 54, 196, bh + 54, p["wall_c"]))
    for i in range(storeys + 1):
        out.append(rect(cx + 30, by - 36 + i * 86, 140, 34, p["win_off"], 0.9))
    out += parapet(cx, by - 54, 196, p, 13)
    # stacked balconies down the left edge
    for i in range(storeys):
        out += balcony(bx + 22, by + 68 + i * 86, 142, p, 7)
    # podium: ground-floor colonnade
    pod_h = 86
    out.append(rect(bx - 24, GY - pod_h, bw + 24, pod_h, p["wall_b"]))
    for i in range(5):
        out.append(rect(bx - 6 + i * (bw / 5), GY - pod_h + 14, bw / 5 - 38, pod_h - 14, p["wall_c"], 0.85))
    out.append(rect(bx - 24, GY - pod_h - 9, bw + 24, 10, p["trim"], 0.75))
    out.append(rect(bx + bw / 2 - 100, GY - pod_h - 44, 200, 13, p["wall_c"]))
    out += door(bx + bw / 2 - 38, GY - 2, 76, 80, p)
    out += haze_skyline(p, [(56, 96, 340), (168, 74, 470), (256, 64, 286)])
    out += palm(1132, GY + 8, 1.45, p)
    out += canopy(bx - 132, GY + 6, 54, p)
    return out


def form_commercial(ev, p):
    """Office plate building: ribbon glazing, fins, podium and a plaza."""
    out = []
    storeys = max(5, min(int(ev["storeys"] or 8), 9))
    bw, bh = 700, storeys * 72
    bx, by = (W - bw) / 2 - 70 + ev.get("offset", 0), GY - bh - 46
    out.append(rect(bx, by, bw, bh, p["wall_b"]))
    out += glazing_bands(bx, by, bw, bh, storeys, p)
    out += parapet(bx, by, bw, p, 22)
    for i in range(7):
        out.append(rect(bx + 14 + i * (bw - 28) / 6, by + 22, 7, bh - 44, p["wall_c"], 0.5))
    out.append(rect(bx + bw - 168, by - 62, 134, 64, p["wall_c"]))
    out += parapet(bx + bw - 168, by - 62, 134, p, 9)
    pod_y = GY - 146
    out.append(rect(bx - 84, pod_y, bw + 168, 146, p["wall_a"]))
    out += glazing_bands(bx - 84, pod_y, bw + 168, 146, 2, p)
    out.append(rect(bx - 84, pod_y - 11, bw + 168, 13, p["trim"], 0.7))
    out += door(bx + bw / 2 - 50, GY, 100, 106, p)
    out.append(rect(bx + bw / 2 - 132, GY - 132, 264, 11, p["wall_c"]))
    out.append(rect(bx - 300, GY + 12, 214, 28, p["ground_dark"], 0.5))
    out.append(rect(bx + bw + 90, GY + 12, 214, 28, p["ground_dark"], 0.5))
    out += haze_skyline(p, [(70, 118, 420), (1130, 96, 470)])
    out += palm(bx - 250, GY + 8, 1.3, p)
    out += palm(bx + bw + 230, GY + 8, 1.15, p)
    return out


def form_land(ev, p):
    """An open surveyed plot: pegs, dashed boundary, footprint outline, gate."""
    out = []
    px, pw = 190 + ev.get("offset", 0), 800
    py, ph = GY - 320, 320
    out.append(rect(px, py, pw, ph, p["ground_dark"], 0.26))
    out.append(rect(px, py, pw, ph, "none", stroke=p["wall_a"], sw=3, dash="18 12"))
    for cx in (px, px + pw / 2, px + pw):
        for cy in (py, py + ph):
            out.append('<circle cx="%s" cy="%s" r="8" fill="%s"/>' % (r(cx), r(cy), p["trim"]))
            out.append('<circle cx="%s" cy="%s" r="3" fill="%s"/>' % (r(cx), r(cy), p["wall_c"]))
    # footprint outline only — nothing is claimed to be built here
    fx, fy, fw, fh = px + 176, py + 74, pw - 352, ph - 168
    out.append(rect(fx, fy, fw, fh, p["wall_b"], 0.1))
    out.append(rect(fx, fy, fw, fh, "none", stroke=p["wall_b"], sw=2.5, dash="12 9"))
    out.append(rect(fx + fw * 0.64, fy, 2.5, fh, p["wall_b"], 0.5))
    out.append(rect(fx, fy + fh * 0.52, fw, 2.5, p["wall_b"], 0.5))
    for corner in [(fx, fy), (fx + fw, fy), (fx, fy + fh), (fx + fw, fy + fh)]:
        out.append(rect(corner[0] - 5, corner[1] - 5, 10, 10, p["wall_a"], 0.85))
    # graded laterite access road along the front
    out.append(rect(0, GY + 34, W, 130, p["road"]))
    out.append(rect(0, GY + 34, W, 5, p["ground_dark"], 0.75))
    out.append(rect(0, GY + 158, W, 6, p["ground_dark"], 0.6))
    for i in range(14):
        out.append(rect(i * 88 + 18, GY + 92, 42, 5, p["ground_dark"], 0.4))
    # estate neighbours beyond the boundary, so it reads as a laid-out estate
    for (nx, ny, nw, nh) in [(px - 168, GY - 136, 148, 136), (px + pw + 26, GY - 168, 152, 168)]:
        out.append(rect(nx, ny, nw, nh, p["wall_b"], 0.5))
        out += grid_windows(nx + 14, ny + 16, nw - 28, nh - 46, 2, 2, p, seed=1)
        out += gable(nx, ny, nw, p, 34)
    # gate opening onto the road
    out.append(rect(px + pw - 142, GY - 6, 142, 6, p["wall_a"], 0.9))
    out.append(rect(px + pw - 148, GY - 104, 9, 104, p["wall_a"]))
    out.append(rect(px + pw + 6, GY - 104, 9, 104, p["wall_a"]))
    out.append(rect(px + pw - 148, GY - 114, 163, 11, p["trim"], 0.85))
    out += palm(px + 74, GY + 16, 1.4, p)
    out += palm(px + 186, GY + 16, 1.05, p)
    out += canopy(px + pw + 130, GY + 18, 62, p)
    return out


FORMS = {
    "detached": ("Set-back family house", "a detached house with a lower wing, garage block and gated compound"),
    "semi": ("Semi-detached house", "two mirrored houses sharing one party wall, each with its own porch and garden"),
    "terrace": ("Terraced units", "a row of linked houses under repeating roof segments"),
    "low_block": ("Low-rise block of flats", "a two or three storey residential block with external stair and quarters"),
    "apartment_block": ("Mid-rise apartment block", "an apartment slab with a service core, podium parking and stacked balconies"),
    "commercial": ("Commercial building", "an office building with ribbon glazing, a podium and a paved plaza"),
    "land": ("Surveyed open plot", "an open surveyed plot with boundary pegs, a footprint outline and a gate onto the road"),
}


def elevation_svg(prop):
    ev = prop["elevation"]
    form = ev.get("form", "detached")
    if form not in FORMS:
        sys.exit("unknown elevation.form: " + form)
    p = PALETTES[ev.get("palette", "noon")]
    shapes = sky(p, ev.get("sun_x"))
    if form == "land":
        shapes += form_land(ev, p)
        return shapes
    shapes += haze_skyline(p, [(40, 96, 150), (158, 62, 214), (240, 118, 104),
                               (940, 104, 168), (1064, 66, 232), (1140, 60, 118)])
    # dressing goes under the mass: its contact shadow must sit behind the walls
    shapes += ground_dressing(p, W / 2 + ev.get("offset", 0))
    shapes += globals()["form_" + form](ev, p)
    return shapes


def elevation_title(prop):
    ev = prop["elevation"]
    label, _ = FORMS[ev.get("form", "detached")]
    return "%s — %s, %s" % (prop["ref"], label, prop["area"])


def elevation_desc(prop):
    ev = prop["elevation"]
    _, phrase = FORMS[ev.get("form", "detached")]
    return ("Original duotone vector elevation prepared for %s: %s of %s in %s. "
            "An illustration of the property type, not a photograph of the building."
            % (prop["ref"], phrase, prop["type"].lower(), prop["area"]))


# --------------------------------------------------------------------------
# brand glyph, hero, map
# --------------------------------------------------------------------------

def mark_svg(variant="dark"):
    """Three nested rooflines over a baseline: the crest in Crestline."""
    ink = "#14453c" if variant == "dark" else "#f5f1e8"
    brass = "#c89a54" if variant == "dark" else "#e0b070"
    shapes = [
        '<path d="M24 6 L42 17 L42 22.5 L24 11.5 L6 22.5 L6 17 Z" fill="%s"/>' % ink,
        '<path d="M24 18 L38 26.5 L38 32 L24 23.5 L10 32 L10 26.5 Z" fill="%s" opacity="0.7"/>' % ink,
        '<path d="M24 29.5 L35 36.5 L35 42 L24 35 L13 42 L13 36.5 Z" fill="%s"/>' % brass,
        '<rect x="9" y="44.5" width="30" height="3.5" fill="%s"/>' % ink,
    ]
    return svg_doc(48, 48, shapes, "Crestline Properties mark",
                   "Three nested rooflines above a baseline, the Crestline Properties glyph.")


def hero_svg():
    p = PALETTES["dusk"]
    w, h = 1600, 900
    base = h - 210
    shapes = [
        '<defs>'
        '<linearGradient id="hsky" x1="0" y1="0" x2="0" y2="1">'
        '<stop offset="0" stop-color="#0a2621"/><stop offset="0.5" stop-color="#123f37"/>'
        '<stop offset="1" stop-color="#2a6353"/></linearGradient>'
        '<linearGradient id="hglow" x1="0" y1="1" x2="0" y2="0">'
        '<stop offset="0" stop-color="#c89a54" stop-opacity="0.5"/>'
        '<stop offset="1" stop-color="#c89a54" stop-opacity="0"/></linearGradient></defs>',
        rect(0, 0, w, h, "url(#hsky)"),
        '<circle cx="1210" cy="238" r="132" fill="#e8c188" opacity="0.13"/>',
        '<circle cx="1210" cy="238" r="66" fill="#f0cf9a" opacity="0.34"/>',
        rect(0, h - 420, w, 420, "url(#hglow)"),
    ]
    # far skyline, low contrast
    for x, bw2, bh2 in [(60, 118, 250), (200, 78, 340), (300, 150, 196), (470, 96, 300),
                        (600, 168, 224), (806, 88, 366), (920, 150, 262),
                        (1120, 108, 300), (1350, 140, 236), (1500, 90, 300)]:
        shapes.append(rect(x, base - bh2, bw2, bh2, "#0b2a24", 0.6))

    # three foreground towers with lit grids
    for x, bw2, bh2, cols, rows in [(330, 232, 470, 4, 7), (880, 268, 540, 5, 8), (1268, 200, 400, 4, 6)]:
        y = base - bh2
        shapes.append(rect(x, y, bw2, bh2, "#0d3029"))
        cw, chh = bw2 / cols, bh2 / rows
        for rr in range(rows):
            for cc in range(cols):
                lit = (rr * cols + cc + x) % 4 != 0
                shapes.append(rect(x + cc * cw + cw * 0.24, y + rr * chh + chh * 0.22,
                                   cw * 0.5, chh * 0.42,
                                   "#f0cf9a" if lit else "#16453b", 0.92 if lit else 1))
        shapes.append(rect(x - 10, y - 18, bw2 + 20, 20, "#0a2621"))
        shapes.append(rect(x - 10, y - 22, bw2 + 20, 5, "#c89a54", 0.5))

    shapes.append(rect(0, base, w, h - base, "#08201c"))
    shapes.append(rect(0, base, w, 3, "#c89a54", 0.65))

    # the crest motif: nested rooflines running the full width
    for k, (lift, op, sw) in enumerate([(0, 0.9, 3.5), (46, 0.6, 2.5), (98, 0.34, 2)]):
        d, x, step, peak = "M0 %s " % r(base + 52 + lift), 0, 220, 74
        while x < w:
            d += "L%s %s L%s %s " % (r(x + step / 2), r(base + 52 + lift - peak), r(x + step), r(base + 52 + lift))
            x += step
        shapes.append('<path d="%s" fill="none" stroke="#c89a54" stroke-width="%s" opacity="%s"/>' % (d, sw, op))

    shapes += palm(120, h - 150, 2.1, p)
    shapes += palm(1520, h - 130, 1.8, p)
    return svg_doc(w, h, shapes, "Crestline Properties",
                   "Duotone illustration of a city skyline at dusk: three towers with lit windows "
                   "behind nested brass rooflines, the Crestline mark drawn as a horizon.")


# Presentation geometry for the coverage map. Kept here rather than in the
# record because it is a drawing decision, not a fact about the business.
MAP_NODES = {
    "Lagos": {"x": 158, "y": 236, "dx": -18, "dy": -26, "anchor": "end"},
    "Abuja": {"x": 268, "y": 126, "dx": 22, "dy": -6, "anchor": "start"},
    "Port Harcourt": {"x": 356, "y": 226, "dx": 20, "dy": 6, "anchor": "start"},
}


def map_svg(data):
    w, h = 520, 300
    outline = ("M120 44 L176 30 L238 40 L300 30 L352 52 L396 92 L404 138 L378 172 "
               "L346 196 L318 232 L276 262 L232 258 L196 232 L168 210 L138 176 L112 130 L104 84 Z")
    shapes = [rect(0, 0, w, h, "#f5f1e8"),
              '<path d="%s" fill="#e6dfd0" stroke="#b9b2a2" stroke-width="2"/>' % outline,
              '<path d="M196 232 L232 258 L276 262 L318 232 L346 196" fill="none" '
              'stroke="#8fb0a6" stroke-width="3" opacity="0.75"/>']
    for i, (gx, gy) in enumerate([(210, 120), (250, 150), (300, 130)]):
        shapes.append('<circle cx="%d" cy="%d" r="2.5" fill="#b9b2a2" opacity="0.8"/>' % (gx, gy))
    shapes.append('<text x="452" y="278" font-family="Segoe UI, Verdana, sans-serif" font-size="10" '
                  'fill="#5b5850" text-anchor="end">original drawing, not survey cartography</text>')
    for o in data["offices"]:
        node = MAP_NODES.get(o["city"])
        if not node:
            sys.exit("no map node for city: " + o["city"])
        cx, cy = node["x"], node["y"]
        shapes.append('<circle cx="%d" cy="%d" r="17" fill="#c89a54" opacity="0.24"/>' % (cx, cy))
        shapes.append('<circle cx="%d" cy="%d" r="8" fill="#14453c"/>' % (cx, cy))
        shapes.append('<circle cx="%d" cy="%d" r="3" fill="#f5f1e8"/>' % (cx, cy))
        tx, ty = cx + node["dx"], cy + node["dy"]
        shapes.append('<text x="%d" y="%d" font-family="Segoe UI, Verdana, sans-serif" font-size="17" '
                      'font-weight="600" fill="#0f1d1a" text-anchor="%s">%s</text>'
                      % (tx, ty, node["anchor"], esc(o["city"])))
        shapes.append('<text x="%d" y="%d" font-family="Segoe UI, Verdana, sans-serif" font-size="12" '
                      'fill="#5b5850" text-anchor="%s">%s</text>'
                      % (tx, ty + 17, node["anchor"], esc(o["role"])))
        shapes.append('<line x1="%d" y1="%d" x2="%d" y2="%d" stroke="#b9b2a2" stroke-width="1"/>'
                      % (cx, cy, tx + (-6 if node["anchor"] == "end" else 6), ty - 5))
    return svg_doc(w, h, shapes, "Crestline Properties branch coverage",
                   "Simplified original outline of Nigeria with markers for the Lagos, Abuja and "
                   "Port Harcourt branches. An original drawing, not survey-accurate cartography.")


# --------------------------------------------------------------------------
# price position chart
# --------------------------------------------------------------------------
# The second view on a property page. It is not a recolour of the elevation
# and not a decorative sparkline: every bar is a real record in this
# catalogue, the median is computed from those records, and the group label
# states which comparison was actually made. A chart that could be drawn from
# nothing is the kind of chart the brief rules out, so this one cannot be.

PURPOSE_PHRASE = {
    "For sale": "asking prices",
    "To rent": "yearly rents",
    "Shortlet": "nightly rates",
}


def comparables(data, prop):
    props = data["properties"]
    city = [p for p in props if p["purpose"] == prop["purpose"] and p["city"] == prop["city"]]
    if len(city) >= 3:
        label = "%s in %s, %d %s" % (PURPOSE_PHRASE[prop["purpose"]], prop["city"],
                                     len(city), plural("listing", len(city)))
        return city, label
    wide = [p for p in props if p["purpose"] == prop["purpose"]]
    label = "%s across %s, %d %s" % (
        PURPOSE_PHRASE[prop["purpose"]],
        " and ".join(sorted({p["city"] for p in wide})),
        len(wide), plural("listing", len(wide)))
    return wide, label


def plural(word, count):
    return word if count == 1 else word + "s"


def median(values):
    s = sorted(values)
    n = len(s)
    if n == 0:
        return 0
    mid = n // 2
    if n % 2:
        return s[mid]
    return (s[mid - 1] + s[mid]) / 2.0


def short_ngn(n):
    # A figure that rounds to 1000 of its unit is stated in the tier above, so
    # no printed sheet reads "1000 k" where the page reads "1m". Same rule as
    # shortPrice() in assets/catalogue.js.
    if n >= 1e9 or round(n / 1e6, 2) >= 1000:
        return "₦%g bn" % (round(n / 1e9, 2),)
    if n >= 1e6:
        return "₦%g m" % (round(n / 1e6, 2),)
    if n >= 1e3:
        return "₦%g k" % (round(n / 1e3, 1),)
    return "₦%d" % n


# --------------------------------------------------------------------------
# listing summary sheet
# --------------------------------------------------------------------------
# The second view on every property page, and the only view that is always
# available. It is set from the record and nothing else: a reader can print
# it, and every line on it is true of the listing it names.

def group_comma(n):
    return "{:,}".format(int(round(n)))


def summary_svg(prop):
    shapes = [
        rect(0, 0, W, H, "#f7f4ec"),
        rect(0, 0, W, 196, "#14453c"),
        '<text x="48" y="62" font-family="Consolas, Lucida Console, monospace" font-size="17" '
        'fill="#c89a54">%s</text>' % esc(prop["ref"]),
        '<text x="48" y="112" font-family="Sitka Display, Cambria, Georgia, serif" font-size="33" '
        'fill="#fbf8f1">%s</text>' % esc("Listing summary"),
    ]
    # The title runs to two lines because some of them are long, and a sheet
    # that truncates a property description is not worth printing.
    words = prop["title"].split()
    lines, cur = [], ""
    for w in words:
        if len(cur) + len(w) + 1 > 58:
            lines.append(cur)
            cur = w
        else:
            cur = (cur + " " + w).strip()
    if cur:
        lines.append(cur)
    for i, line in enumerate(lines[:3]):
        shapes.append('<text x="48" y="%d" font-family="Segoe UI, Verdana, sans-serif" '
                      'font-size="20" fill="#a8bdb4">%s</text>' % (150 + i * 26, esc(line)))

    price = short_ngn(prop["price"])
    basis = {"For sale": "asking price", "To rent": "per year", "Shortlet": "per night"}[prop["purpose"]]
    shapes.append('<text x="48" y="268" font-family="Sitka Display, Cambria, Georgia, serif" '
                  'font-size="58" fill="#0f1d1a">%s</text>' % esc(price))
    shapes.append('<text x="%d" y="268" font-family="Segoe UI, Verdana, sans-serif" font-size="21" '
                  'fill="#7c5314">%s</text>'
                  % (48 + 30 + 26 * len(price), esc(basis)))
    shapes.append(rect(48, 292, 150, 3, "#c89a54"))

    rows = [
        ("Type", prop["type"]),
        ("Availability", prop["purpose"]),
        ("Status", prop["status"]),
        ("Location", "%s, %s" % (prop["area"], prop["city"])),
    ]
    if prop["type"] in ("Duplex", "Apartment", "Studio"):
        rows.append(("Bedrooms", str(prop["beds"]) if prop["beds"] else "Self-contained"))
        rows.append(("Bathrooms", str(prop["baths"])))
    rows.append(("Plot size" if prop["type"] == "Land" else "Floor area",
                 "%s m²" % group_comma(prop["sqm"])))
    if prop["yearBuilt"] and prop["type"] != "Land":
        rows.append(("Year built", str(prop["yearBuilt"])))
    if prop["serviceCharge"]:
        rows.append(("Service charge", "%s a year" % short_ngn(prop["serviceCharge"])))
    rows.append(("Title", prop["title_doc"]))
    rows.append(("Listed", prop["dayListed"]))

    top, row_h = 340, 46
    for i, (k, v) in enumerate(rows):
        y = top + i * row_h
        if i:
            shapes.append(rect(48, y - 12, W - 96, 1, "#e2dccc"))
        shapes.append('<text x="48" y="%d" font-family="Segoe UI, Verdana, sans-serif" font-size="16" '
                      'letter-spacing="1.2" fill="#5b5850">%s</text>'
                      % (y + 10, esc(k.upper())))
        anchor_end = len(str(v)) <= 34
        shapes.append('<text x="%s" y="%d" font-family="Segoe UI, Verdana, sans-serif" font-size="19" '
                      'font-weight="600" fill="#0f1d1a" text-anchor="%s">%s</text>'
                      % (W - 48 if anchor_end else 300, y + 12,
                         "end" if anchor_end else "start", esc(v)))

    shapes.append('<text x="48" y="%d" font-family="Segoe UI, Verdana, sans-serif" font-size="14" '
                  'fill="#5b5850">Set from the Crestline catalogue at build time. '
                  'Crestline Properties Limited — managed, measured, maintained.</text>' % (H - 26))
    return shapes


def summary_title(prop):
    return "Listing summary for %s" % prop["ref"]


def summary_desc(prop):
    return ("A printed summary of %s: %s at %s in %s, %s, %d square metres. "
            "Every line is taken from the catalogue record for this reference."
            % (prop["ref"], prop["type"].lower(), prop["area"], prop["city"],
               short_ngn(prop["price"]), prop["sqm"]))


def property_views(data, prop):
    """Which generated views exist for a record. The page reads this out of
       the manifest instead of guessing, so an image tag is never written for
       a file that was never drawn."""
    views = ["elevation", "summary"]
    if len(comparables(data, prop)[0]) >= 3:
        views.append("position")
    return views


def position_svg(data, prop):
    peers, group_label = comparables(data, prop)
    rows = sorted(peers, key=lambda p: (-p["price"], p["ref"]))
    n = len(rows)
    maxp = max(p["price"] for p in rows)
    med = median([p["price"] for p in rows])

    x0, x1 = 352, 1040
    top0, bottom = 232, 800
    # A three-record group and a fourteen-record group should not both be
    # pinned to the top of the plot band, so the block is centred in it and
    # the row pitch is capped rather than fixed.
    row_h = min(76.0, (bottom - top0) / max(n, 1))
    top = top0 + ((bottom - top0) - n * row_h) / 2.0
    bar_h = min(38.0, row_h - 14)
    scale = (x1 - x0) / float(maxp)

    shapes = [
        rect(0, 0, W, H, "#f7f4ec"),
        rect(0, 0, W, 150, "#14453c"),
        '<text x="48" y="66" font-family="Sitka Display, Cambria, Georgia, serif" font-size="34" '
        'fill="#fbf8f1">Price position</text>',
        '<text x="48" y="104" font-family="Segoe UI, Verdana, sans-serif" font-size="19" '
        'fill="#a8bdb4">%s</text>' % esc("Comparing %s — %s" % (prop["ref"], group_label)),
        '<rect x="48" y="122" width="60" height="3" fill="#c89a54"/>',
    ]

    # Legend, so the three bar colours mean something without a caption.
    legend = [("#c89a54", "this listing"), ("#14453c", "available here"),
              ("#93a8a0", "reserved or already let")]
    lx = 48
    for colour, label in legend:
        shapes.append(rect(lx, 186, 16, 12, colour))
        shapes.append('<text x="%d" y="197" font-family="Segoe UI, Verdana, sans-serif" '
                      'font-size="15" fill="#5b5850">%s</text>' % (lx + 22, esc(label)))
        lx += 22 + 9 * len(label) + 34

    if n >= 3:
        mx = x0 + med * scale
        shapes.append('<line x1="%s" y1="%d" x2="%s" y2="%d" stroke="#7c5314" stroke-width="1.5" '
                      'stroke-dasharray="6 5"/>' % (r(mx), top - 14, r(mx), bottom + 8))
        shapes.append('<text x="%s" y="%d" font-family="Segoe UI, Verdana, sans-serif" font-size="15" '
                      'font-weight="600" fill="#7c5314" text-anchor="%s">median %s</text>'
                      % (r(mx + (-10 if mx > (x0 + x1) / 2 else 10)), top - 22,
                         "end" if mx > (x0 + x1) / 2 else "start", esc(short_ngn(med))))

    for i, p in enumerate(rows):
        y = top + i * row_h
        w2 = max(4.0, p["price"] * scale)
        is_subject = p["ref"] == prop["ref"]
        fill = "#c89a54" if is_subject else ("#14453c" if p["status"] == "Available" else "#93a8a0")
        if is_subject:
            shapes.append(rect(24, y, 4, bar_h, "#c89a54"))
        shapes.append('<text x="44" y="%s" font-family="Consolas, Lucida Console, monospace" '
                      'font-size="16" font-weight="%s" fill="%s">%s</text>'
                      % (r(y + bar_h / 2 + 6), "700" if is_subject else "400",
                         "#0f1d1a" if is_subject else "#5b5850", esc(p["ref"])))
        shapes.append('<text x="164" y="%s" font-family="Segoe UI, Verdana, sans-serif" font-size="15" '
                      'fill="%s">%s</text>'
                      % (r(y + bar_h / 2 + 6), "#24382f" if is_subject else "#5b5850",
                         esc(p["area"])))
        shapes.append(rect(x0, y, w2, bar_h, fill, 1 if is_subject else 0.85, rx=2))
        shapes.append('<text x="%s" y="%s" font-family="Segoe UI, Verdana, sans-serif" font-size="16" '
                      'font-weight="%s" fill="#0f1d1a">%s</text>'
                      % (r(x0 + w2 + 12), r(y + bar_h / 2 + 6),
                         "700" if is_subject else "400", esc(short_ngn(p["price"]))))

    shapes.append(rect(x0, bottom + 8, x1 - x0, 1, "#b9b2a2"))
    shapes.append('<text x="%d" y="%d" font-family="Segoe UI, Verdana, sans-serif" font-size="14" '
                  'fill="#5b5850">0</text>' % (x0 - 4, bottom + 34))
    shapes.append('<text x="%d" y="%d" font-family="Segoe UI, Verdana, sans-serif" font-size="14" '
                  'fill="#5b5850" text-anchor="end">%s</text>'
                  % (x1, bottom + 34, esc(short_ngn(maxp))))

    if n >= 3:
        note = ("Bars are the advertised figure in each listing's own unit — sale price, annual "
                "rent or nightly rate. Computed from the Crestline catalogue at build time.")
    else:
        note = ("Only %d listing%s of this kind is in the catalogue, so the chart shows the single "
                "advertised figure and draws no median." % (n, "" if n == 1 else "s"))
    shapes.append('<text x="44" y="%d" font-family="Segoe UI, Verdana, sans-serif" font-size="14" '
                  'fill="#5b5850">%s</text>' % (H - 26, esc(note)))
    return shapes


def position_title(prop):
    return "Price position for %s" % prop["ref"]


def position_desc(prop, data):
    peers, label = comparables(data, prop)
    return ("%s advertised at %s, shown against %d listing%s by %s. Every bar is a record in the "
            "Crestline catalogue; the median, where one is drawn, is computed from those same records."
            % (prop["ref"], short_ngn(prop["price"]), len(peers),
               "" if len(peers) == 1 else "s", label))


# --------------------------------------------------------------------------
# icon set
# --------------------------------------------------------------------------
# One stroke grid, one weight, one corner radius family, so an icon never has
# to be redrawn to sit next to another. Everything is currentColor: the brand
# green on paper, bone on the dark masthead, brass where a glyph is the only
# accent. Names are referenced by data/properties.json (services[].icon), by
# the marketing pages and by the operations application, so build-check.sh can
# prove no page asks for an icon that was never drawn.

ICON_PATHS = {
    # interface
    "search": '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4 20 20"/>',
    "close": '<path d="M6 6l12 12M18 6 6 18"/>',
    "menu": '<path d="M4 7h16M4 12h16M4 17h16"/>',
    "chevron-down": '<path d="M6 9.5 12 15.5 18 9.5"/>',
    "chevron-right": '<path d="M9.5 6 15.5 12 9.5 18"/>',
    "arrow-right": '<path d="M4 12h15M13.5 6.5 19 12l-5.5 5.5"/>',
    "check": '<path d="M4.5 12.5 9.5 17.5 19.5 6.5"/>',
    "alert": '<path d="M12 3.6 1.8 21h20.4z"/><path d="M12 9.2v4.8M12 17.2v.6"/>',
    "info": '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.5"/>',
    "filter": '<path d="M3.5 5.5h17l-6.6 7.6v5.6l-3.8 2v-7.6z"/>',
    "sort": '<path d="M7 4.5v15M7 4.5 4 8M7 4.5 10 8M17 19.5v-15M17 19.5 14 16M17 19.5 20 16"/>',
    "plus": '<path d="M12 5v14M5 12h14"/>',
    "edit": '<path d="M4.5 19.5h4L19 9a2.1 2.1 0 0 0-3-3L5.5 16.5z"/><path d="M14.5 7.5 17.5 10.5"/>',
    "trash": '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 10.5v6M13.5 10.5v6"/>',
    "copy": '<rect x="4.5" y="4.5" width="11" height="11" rx="2"/>'
            '<path d="M8.5 19.5h9a2 2 0 0 0 2-2v-9"/>',
    "download": '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4.5 19.5h15"/>',
    "refresh": '<path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v4h-4"/>',
    "eye": '<path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12z"/>'
            '<circle cx="12" cy="12" r="3"/>',
    "external": '<path d="M14 4.5h5.5V10M19.5 4.5 11 13M18 13.5v5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 18.5v-10A1.5 1.5 0 0 1 6.5 7h5"/>',
    "grid": '<rect x="3.5" y="3.5" width="7" height="7" rx="1"/>'
            '<rect x="13.5" y="3.5" width="7" height="7" rx="1"/>'
            '<rect x="3.5" y="13.5" width="7" height="7" rx="1"/>'
            '<rect x="13.5" y="13.5" width="7" height="7" rx="1"/>',
    "list": '<path d="M4 6.5h16M4 12h16M4 17.5h10"/>',
    "bell": '<path d="M12 3.5a5 5 0 0 0-5 5c0 4-1.5 5.5-1.5 5.5h13S17 12.5 17 8.5a5 5 0 0 0-5-5z"/>'
            '<path d="M10 17.5a2 2 0 0 0 4 0"/>',
    "logout": '<path d="M15 4.5H6A1.5 1.5 0 0 0 4.5 6v12A1.5 1.5 0 0 0 6 19.5h9"/>'
              '<path d="M15.5 12H21M18 9l3 3-3 3"/>',
    # contact and place
    "phone": '<path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 5 5l1.5-2 4 1.5v3c0 1.1-.9 2-2 2'
             'A15.5 15.5 0 0 1 4.5 5.5c0-1.1.9-2 2-2z"/>',
    "mail": '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.6 6.8 12 13l8.4-6.2"/>',
    "pin": '<path d="M12 21s6.5-6.2 6.5-11A6.5 6.5 0 0 0 5.5 10c0 4.8 6.5 11 6.5 11z"/>'
           '<circle cx="12" cy="10" r="2.4"/>',
    "clock": '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.2l3.4 2"/>',
    "calendar": '<rect x="3.5" y="5.5" width="17" height="15" rx="2"/>'
                '<path d="M3.5 10h17M8 3.5v4M16 3.5v4"/>',
    # property facts
    "bed": '<path d="M2.5 19v-8.5M2.5 15.5h19V19M6.5 15.5V12a1.5 1.5 0 0 1 1.5-1.5h6A1.5 1.5 0 0 1 15.5 12v3.5"/>',
    "bath": '<path d="M4 12.5h16v1.5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/>'
            '<path d="M7 12.5V6.8A2.3 2.3 0 0 1 9.3 4.5M9.5 7h3"/>',
    "area": '<rect x="3.5" y="3.5" width="17" height="17" rx="1"/><path d="M7.5 16.5 16.5 7.5"/>',
    "star": '<path d="M12 3.6l2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6L3.3 10l6-.9z"/>',
    # service set, named by data/properties.json
    "building": '<path d="M4.5 20.5V3.5h10v17M14.5 20.5V9h5v11.5M3 20.5h18"/>'
                '<path d="M7.5 7.5h4M7.5 11.5h4M7.5 15.5h4M16.5 12.5h1.5M16.5 16h1.5"/>',
    "key": '<circle cx="8" cy="8" r="4.5"/>'
           '<path d="M11.2 11.2 20 20M17 17l2-2M14 14l2-2"/>',
    "transfer": '<path d="M4 8h13M14 5l3 3-3 3M20 16H7M10 13l-3 3 3 3"/>',
    "wrench": '<path d="M14.5 4.2a4.8 4.8 0 0 0-5.6 6.3L4 15.4a2.1 2.1 0 0 0 3 3l4.9-4.9'
              'a4.8 4.8 0 0 0 6.3-5.6l-2.9 2.9-2.8-2.8z"/>',
    "chart": '<path d="M4 4v16h16M8 16.5V11M12.5 16.5V7.5M17 16.5v-3.5"/>',
    "report": '<path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4M9 12h6M9 15.5h6M9 8.5h2"/>',
    "shield": '<path d="M12 3.5 5 6.2v5.3c0 4.2 2.9 7.5 7 9.1 4.1-1.6 7-4.9 7-9.1V6.2z"/>'
              '<path d="M9 12l2.2 2.2L15.5 10"/>',
    "users": '<circle cx="9" cy="8" r="3.6"/><path d="M2.8 20a6.2 6.2 0 0 1 12.4 0"/>'
             '<path d="M16.2 5.2a3.6 3.6 0 0 1 0 6.8M17.6 14.4A6.2 6.2 0 0 1 21.2 20"/>',
}

# Glyphs the public site does not draw, authored for the Crestline Operations
# desk so both products ship one icon set instead of two that drift. A glyph
# belongs here only while nothing on either side references it; tests/unit.js
# fails if an unclaimed glyph appears or a reserved one starts being used.
ICON_RESERVE = {
    "area": "operations: floor area on the property record",
    "arrow-right": "operations: row affordance in the register table",
    "bath": "operations: bathroom count on the property record",
    "bed": "operations: bedroom count on the property record",
    "bell": "operations: pending-enquiry count in the desk header",
    "calendar": "operations: availability and viewing dates",
    "chevron-down": "operations: disclosure and sort direction",
    "download": "operations: report export",
    "edit": "operations: amend a property or enquiry",
    "external": "operations: link out to the public listing",
    "eye": "operations: open a record without editing it",
    "grid": "operations: card view of the register",
    "list": "operations: table view of the register",
    "logout": "operations: end the desk session",
    "plus": "operations: add a property or log an enquiry",
    "shield": "operations: title and compliance position",
    "sort": "operations: column sorting in the register table",
    "star": "operations: feature a listing",
    "trash": "operations: delete with confirmation",
    "users": "operations: consultant assignment",
}


def icon_svg(name):
    inner = ICON_PATHS[name]
    return ('<svg class="ico" xmlns="http://www.w3.org/2000/svg" width="24" height="24" '
            'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" '
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" '
            'focusable="false">%s</svg>' % inner)


def icons_js():
    missing = [k for k in ICON_RESERVE if k not in ICON_PATHS]
    if missing:
        sys.exit("ICON_RESERVE names glyphs that were never drawn: " + ", ".join(missing))
    body = ",\n".join('  "%s": %s' % (k, json.dumps(icon_svg(k))) for k in sorted(ICON_PATHS))
    reserve = ",\n".join('  "%s": %s' % (k, json.dumps(ICON_RESERVE[k])) for k in sorted(ICON_RESERVE))
    return (
        "/* Generated by tools/make-assets.py. Do not edit by hand: add or change a glyph in\n"
        "   ICON_PATHS there and re-run the generator, so the site, the operations app and the\n"
        "   case-study screenshots all draw from one set. */\n"
        "var CRESTLINE_ICONS = {\n%s\n};\n"
        "/* Authored for the Crestline Operations desk; the public site does not draw these. */\n"
        "var CRESTLINE_ICON_RESERVE = {\n%s\n};\n"
        "if (typeof window !== 'undefined') {\n"
        "  window.CRESTLINE_ICONS = CRESTLINE_ICONS;\n"
        "  window.CRESTLINE_ICON_RESERVE = CRESTLINE_ICON_RESERVE;\n"
        "}\n"
        "if (typeof module !== 'undefined' && module.exports) {\n"
        "  module.exports = CRESTLINE_ICONS;\n"
        "  /* Non-enumerable so Object.keys() stays the glyph population in Node, as it is\n"
        "     in the browser, and only the reserve lookup reads through the property. */\n"
        "  Object.defineProperty(module.exports, \"reserve\", {\n"
        "    value: CRESTLINE_ICON_RESERVE, enumerable: false, configurable: true\n"
        "  });\n"
        "}\n"
        % (body, reserve))


# --------------------------------------------------------------------------

def main():
    if not os.path.exists(DATA):
        sys.exit("missing data file: " + DATA)
    with open(DATA, "r", encoding="utf-8") as fh:
        data = json.load(fh)

    refs = [pr["ref"] for pr in data["properties"]]
    if len(set(refs)) != len(refs):
        sys.exit("duplicate property ref in data file")

    # A service naming an icon that was never drawn would render an empty
    # square, so the record is checked against the glyph set here, at build
    # time, rather than by a person squinting at a screenshot.
    wanted = sorted({s["icon"] for s in data["services"]})
    missing = [name for name in wanted if name not in ICON_PATHS]
    if missing:
        sys.exit("services reference icons that do not exist: " + ", ".join(missing))

    # "from": 10 means ten per cent on one service and ten naira on another, so
    # every price floor has to say which. A service that skips fromBasis would
    # print "from ₦10" as an agency fee.
    for svc in data["services"]:
        if svc.get("fromBasis") not in ("naira", "percent", "included"):
            sys.exit("service %s needs a fromBasis of naira, percent or included" % svc["slug"])
        if svc["fromBasis"] == "included" and svc["from"]:
            sys.exit("service %s is included but carries a price floor" % svc["slug"])

    for sub in ("crestline", "properties", "pages"):
        os.makedirs(os.path.join(ROOT, "assets", sub), exist_ok=True)

    # Prune first. A view that stopped being generated (a listing deleted, or
    # a comparison group that dropped below three) must not leave its drawing
    # on disk, or the site keeps serving an image the manifest no longer
    # accounts for. keep is the set this run intends to write, not every name
    # the patterns above could spell: a listing with fewer than three
    # comparables has no position view, and its drawing has to go the same way
    # a deleted listing's does. Only matching names are ever touched.
    props_dir = os.path.join(ROOT, "assets", "properties")
    owned = re.compile(r"^CRS-[A-Z]-\d{3}(-summary|-position)?\.svg$")
    views_by_ref = {}
    keep = set()
    for pr in data["properties"]:
        views_by_ref[pr["ref"]] = property_views(data, pr)
        for view in views_by_ref[pr["ref"]]:
            keep.add(pr["ref"] + ("-" + view if view != "elevation" else "") + ".svg")
    removed = []
    for name in sorted(os.listdir(props_dir)) if os.path.isdir(props_dir) else []:
        if owned.match(name) and name not in keep:
            os.remove(os.path.join(props_dir, name))
            removed.append(name)

    def write(rel, text):
        path = os.path.join(ROOT, rel)
        with open(path, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)
        return path

    # The manifest is written after the files it lists, and never lists
    # itself: an entry whose own byte count is inside it cannot be true.
    index = []

    def emit(rel, text, kind, ref=None, width=None, height=None):
        path = write(rel, text)
        index.append({
            "path": rel.replace(os.sep, "/"),
            "kind": kind,
            "ref": ref,
            "bytes": os.path.getsize(path),
            "width": width,
            "height": height,
        })
        return path

    written = [
        emit("assets/crestline/mark.svg", mark_svg("dark"), "mark", None, 48, 48),
        emit("assets/crestline/mark-light.svg", mark_svg("light"), "mark-light", None, 48, 48),
        emit("assets/pages/hero.svg", hero_svg(), "hero", None, 1600, 900),
        emit("assets/pages/map.svg", map_svg(data), "map", None, 520, 300),
        emit("assets/crestline/icons.js", icons_js(), "icon-script"),
    ]

    for pr in data["properties"]:
        views = views_by_ref[pr["ref"]]
        written.append(emit(
            "assets/properties/%s.svg" % pr["ref"],
            svg_doc(W, H, elevation_svg(pr), elevation_title(pr), elevation_desc(pr)),
            "elevation", pr["ref"], W, H))
        written.append(emit(
            "assets/properties/%s-summary.svg" % pr["ref"],
            svg_doc(W, H, summary_svg(pr), summary_title(pr), summary_desc(pr)),
            "summary", pr["ref"], W, H))
        if "position" in views:
            written.append(emit(
                "assets/properties/%s-position.svg" % pr["ref"],
                svg_doc(W, H, position_svg(data, pr), position_title(pr), position_desc(pr, data)),
                "position", pr["ref"], W, H))

    manifest = {
        "generator": "tools/make-assets.py",
        "source": "data/properties.json",
        "canvasRatio": "4:3",
        "files": index,
        "propertyViews": views_by_ref,
    }
    written.append(write(os.path.join("data", "manifest.js"),
        "/* Generated by tools/make-assets.py. Every image this site and the operations\n"
        "   application may reference is listed here with its byte size, so a missing or\n"
        "   stale asset is a build failure rather than a broken image tag. Do not edit. */\n"
        "var CRESTLINE_MANIFEST = " + json.dumps(manifest, ensure_ascii=False, indent=2) + ";\n"
        "if (typeof window !== 'undefined') { window.CRESTLINE_MANIFEST = CRESTLINE_MANIFEST; }\n"
        "if (typeof module !== 'undefined' && module.exports) { module.exports = CRESTLINE_MANIFEST; }\n"))

    # A browser cannot fetch() a sibling file:// document reliably, so the
    # record ships as a script defining one global. This is a transcription of
    # the JSON and build-check.sh proves it. The CommonJS tail lets the Node
    # unit tests require the same object without a parser.
    js = ("/* Generated by tools/make-assets.py from data/properties.json. Do not edit by hand: "
          "edit the JSON and re-run the generator. */\n"
          "var RECORD = " + json.dumps(data, ensure_ascii=False, indent=2) + ";\n"
          "if (typeof window !== 'undefined') { window.CRESTLINE = RECORD; }\n"
          "if (typeof module !== 'undefined' && module.exports) { module.exports = RECORD; }\n")
    written.append(write(os.path.join("data", "properties.js"), js))

    print("assets written: %d" % len(written))
    if removed:
        print("stale drawings pruned: %d" % len(removed))
        for name in removed:
            print("  - assets/properties/%s" % name)
    for path in written:
        print("  %8d  %s" % (os.path.getsize(path), os.path.relpath(path, ROOT).replace("\\", "/")))


if __name__ == "__main__":
    main()
