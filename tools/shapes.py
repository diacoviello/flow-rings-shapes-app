"""Generate every flow ring shape.

Units are mm, the pinch point is (0, 0), and y points up.
Writes data/shapes.json (full precision, used by export.py) and
js/shapes-data.js (rounded, used by the web page).

Adding a shape: write a function that returns a shapely geometry made of
stroked lines, then add a Shape(...) entry to SHAPES.
"""
import json
import math
from collections import namedtuple
from pathlib import Path

import numpy as np
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent

REACH = 250          # center to the furthest edge
BAR = 16             # default bar width
R = REACH - BAR / 2  # centerline radius for default bars
SHEET = 6.35         # sheet thickness used for the weight estimate (1/4 in)
DENSITY = 1.19       # acrylic, g/cm3
ORIGIN = (0, 0)
rad = math.radians


# --- drawing helpers ------------------------------------------------------- #

def polar(r, a):
    """Point at the radius 'r', angle 'a' (radians), measured clockwise from up."""
    return r * math.sin(a), r * math.cos(a)


def stroke(points, width=BAR):
    return LineString(points).buffer(width / 2, quad_segs=48)


def ring(x, y, r, width=BAR):
    c = Point(x, y)
    return c.buffer(r + width / 2, quad_segs=128).difference(
        c.buffer(r - width / 2, quad_segs=128))


def repeat(geom, n):
    """n copies turned evenly around the center. This balances a shape."""
    return unary_union([affinity.rotate(geom, 360 * i / n, origin=ORIGIN) for i in range(n)])


def spoke(r, a, width=BAR):
    return stroke([ORIGIN, polar(r, a)], width)


def arc(p, q, sagitta, n=200):
    """Circular arc from p to q that bulges sideways by sagitta."""
    p, q = np.array(p, float), np.array(q, float)
    chord = np.linalg.norm(q - p)
    r = (chord ** 2 / 4 + sagitta ** 2) / (2 * abs(sagitta))
    half = 2 * math.asin(min(1, chord / (2 * r)))
    if abs(sagitta) > chord / 2:
        half = 2 * math.pi - half
    u = (q - p) / chord
    v = np.array([-u[1], u[0]]) * np.sign(sagitta)
    return [tuple((p + q) / 2 + u * r * math.sin(t) + v * (r * math.cos(t) - (r - abs(sagitta))))
            for t in np.linspace(-half / 2, half / 2, n)]


def walk(segments, heading=0):
    """Trace a curl from the center.

    'segments' is a list of (radius, degrees); positive radius turns right.
    Use (r0, r1) as the radius for a curl that tightens. Finish with
    (r, 360) to close the end into an eye so nothing can snag.
    """
    x = y = 0.0
    h = rad(heading)
    pts = [(x, y)]
    for radius, degrees in segments:
        r0, r1 = radius if isinstance(radius, tuple) else (radius, radius)
        sign = 1 if r0 > 0 else -1
        n = max(60, int(degrees))
        step = rad(degrees) / n
        for i in range(n):
            ds = (abs(r0) + (abs(r1) - abs(r0)) * (i + .5) / n) * step
            h += sign * step / 2
            x += ds * math.sin(h)
            y += ds * math.cos(h)
            h += sign * step / 2
            pts.append((x, y))
    return np.array(pts)


def curls(path, n, mirror=False, width=BAR):
    """Scale a walk() to full reach then stroke its path, optionally mirror it, repeat n times."""
    path = path * (R / np.hypot(path[:, 0], path[:, 1]).max())
    g = stroke(path, width)
    if mirror:
        g = g.union(affinity.scale(g, -1, 1, origin=ORIGIN))
    return repeat(g, n)


def tapered(points, width, extra=6):
    """Stroke that is `extra` mm wider at its first point; where fingers and load are."""
    last = len(points) - 1
    dots = [Point(p).buffer((width + extra * (1 - i / last) ** 4) / 2, quad_segs=24)
            for i, p in enumerate(points)]
    return unary_union([a.union(b).convex_hull for a, b in zip(dots, dots[1:])])

# --- shapes ---------------------------------------------------------------- #

def twin_ring():
    return unary_union([ring(0, R / 2, R / 2), ring(0, -R / 2, R / 2)])


def star(n, skip, width=BAR):
    r = R + BAR / 2 - width / 2
    return unary_union([stroke([polar(r, 2 * math.pi * i / n),
                                polar(r, 2 * math.pi * (i + skip) / n)], width) for i in range(n)])


def twin_almond():
    return repeat(unary_union([stroke(arc(ORIGIN, (0, R), s * 62)) for s in (1, -1)]), 2)


def double_diamond():
    return repeat(stroke([ORIGIN, (82, R / 2), (0, R), (-82, R / 2), ORIGIN]), 2)


def vesica():
    return unary_union([ring(0, R - 146, 146), ring(0, 146 - R, 146), stroke([(0, -50), (0, 50)])])


def s_ring():
    return unary_union([ring(0, 0, R), stroke(arc(ORIGIN, (0, R), R / 2)),
                        stroke(arc(ORIGIN, (0, -R), R / 2))])


def trefoil():
    return repeat(ring(0, R / 2, R / 2), 3)


def pinwheel():
    t = np.linspace(0, 1, 300)
    edges = [stroke([polar(R * u, rad(75) * u - side * rad(58) * math.sin(math.pi * u) ** .9) for u in t])
             for side in (0, 1)]
    return repeat(unary_union(edges), 3)


def swirl_shield():
    v = [polar(R, 2 * math.pi * i / 3) for i in range(3)]
    bulge = R * math.sqrt(3) * (1 - math.sqrt(3) / 2)
    sides = [stroke(arc(v[i], v[(i + 1) % 3], bulge)) for i in range(3)]
    return unary_union(sides + [repeat(stroke(arc(ORIGIN, v[0], 52)), 3)])


def clover():
    a = np.linspace(-math.pi / 4, math.pi / 4, 600)
    return repeat(stroke([polar(R * max(0, math.cos(2 * x)) ** .62, x) for x in a]), 4)


def astroid():
    def power(x, p):
        return math.copysign(abs(x) ** p, x)
    t = np.linspace(0, 2 * math.pi, 1601)
    edge = stroke([(R * power(math.cos(a), 2.9), R * power(math.sin(a), 2.9)) for a in t])
    return unary_union([edge, repeat(spoke(R * math.sqrt(2) * .5 ** 1.45, rad(45)), 4)])


def five_star():
    return unary_union([star(5, 2), repeat(spoke(R * math.cos(rad(72)) / math.cos(rad(36)), rad(36)), 5)])


def seven_star():
    inner = R * math.cos(3 * math.pi / 7) / math.cos(math.pi / 7)
    return star(7, 3, 12).union(repeat(spoke(inner, math.pi / 7, 10), 7))


def rimmed_spiral(arms, twist, width=12):
    c = Point(ORIGIN)
    rim = c.buffer(REACH, quad_segs=128).difference(c.buffer(REACH - width, quad_segs=128))
    path = [polar((REACH - width / 2) * t, rad(twist) * t) for t in np.linspace(0, 1, 300)]
    return unary_union([rim, repeat(tapered(path, width), arms)])


def looped_knot(n=3, depth=.72, width=13):
    a = np.linspace(0, 2 * math.pi, 3000)
    p = np.array([(math.sin(t) + depth * math.sin((n + 1) * t),
                   math.cos(t) + depth * math.cos((n + 1) * t)) for t in a])
    reach = REACH - width / 2
    p *= reach / np.hypot(p[:, 0], p[:, 1]).max()
    arm = spoke(reach * (1 - depth) / (1 + depth) - 3, math.pi / n, 14)
    return stroke(p, width).union(repeat(arm, n))


def fiddlehead():
    return curls(walk([(-150, 50), (95, 150), ((95, 42), 150), (42, 360)], 20), 3)


def heart_scroll():
    return curls(walk([(-260, 32), (64, 185), ((64, 27), 75), (27, 360)], 36), 3, True, 13)


def s_scroll():
    return curls(walk([(130, 110), ((130, 48), 200), (48, 360)], -50), 2)


def rams_horn():
    return curls(walk([(-300, 24), (72, 200), ((72, 34), 130), (34, 360)], 24), 2, True, 14)


def curl_cross():
    return curls(walk([(-120, 55), (60, 200), ((60, 34), 110), (34, 360)], 45), 4, False, 14)


# 'n' is the rotational symmetry. Shapes in the "curly" set are shown in pairs
# with the partner turned over, and so is any shape with flip=True.
# Pivot lists points to spin around when a shape has no openings.
# balanced=False allows a shape whose weight is not centered on the pinch point.
Shape = namedtuple("Shape", "id name n draw set flip balanced pivots", defaults=[None, False, True, None])
SHAPES = [
    Shape("twin-ring", "Twin ring", 2, twin_ring),
    Shape("twin-almond", "Twin almond", 2, twin_almond),
    Shape("double-diamond", "Double diamond", 2, double_diamond),
    Shape("vesica", "Vesica", 2, vesica),
    Shape("s-ring", "S ring", 2, s_ring),
    Shape("trefoil", "Trefoil", 3, trefoil),
    Shape("pinwheel", "Pinwheel", 3, pinwheel),
    Shape("swirl-shield", "Swirl shield", 3, swirl_shield),
    Shape("clover", "Clover", 4, clover),
    Shape("astroid", "Astroid", 4, astroid),
    Shape("five-star", "Five star", 5, five_star),
    Shape("seven-star", "Seven star", 7, seven_star),
    Shape("vortex-ring", "Vortex ring", 3, lambda: rimmed_spiral(3, 200), "curly"),
    Shape("fiddlehead", "Fiddlehead", 3, fiddlehead, "curly"),
    Shape("heart-scroll", "Heart scroll", 3, heart_scroll, "curly"),
    Shape("looped-knot", "Looped knot", 3, looped_knot, "curly"),
    Shape("s-scroll", "S scroll", 2, s_scroll, "curly"),
    Shape("rams-horn", "Ram's horn", 2, rams_horn, "curly"),
    Shape("curl-cross", "Curl cross", 4, curl_cross, "curly"),
    Shape("nautilus", "Nautilus", 2, lambda: rimmed_spiral(2, 330), "curly"),
]


# --- finishing and measuring -----------------------------------------------  #

def finish(g):
    """Fillet the inside corners, more so at the pinch point, and drop tiny holes."""
    core = g.buffer(7, quad_segs=24).buffer(-7, quad_segs=24).intersection(Point(ORIGIN).buffer(34))
    g = g.buffer(4, quad_segs=24).buffer(-4, quad_segs=24).union(core)
    g = g.buffer(.5).buffer(-1).buffer(.5)
    if g.geom_type != "Polygon":
        raise ValueError("shape is not one connected piece")
    g = Polygon(g.exterior, [h for h in g.interiors if Polygon(h).area > 60])
    return g.simplify(.03)


def to_reach(g):
    """Trims small differences so every shape reaches REACH without touching ones already there."""
    far = max(math.hypot(x, y) for x, y in g.exterior.coords)
    k = REACH / far
    return g if abs(k - 1) < .01 else affinity.scale(g, k, k, origin=ORIGIN)


def pair_open_percent(g, n, flipped):
    """Share of the spin circle left open by a counter-spinning pair averaged over repeat."""
    partner = affinity.scale(g, -1, 1, origin=ORIGIN) if flipped else g
    covered = [affinity.rotate(g, a, origin=ORIGIN).union(affinity.rotate(partner, -a, origin=ORIGIN)).area
               for a in np.linspace(0, 180 / n, 25)[:-1]]
    return round(100 * (1 - np.mean(covered) / (math.pi * REACH ** 2)))


def build(shape):
    g = finish(to_reach(shape.draw()))
    off = math.hypot(g.centroid.x, g.centroid.y)
    if not g.is_valid or not g.contains(Point(ORIGIN)) or (shape.balanced and off > .05):
        raise ValueError(f"{shape.id}: invalid, hollow at the pinch point, or off balance ({off:.3f} mm)")
    x0, y0, x1, y1 = g.bounds
    out = dict(id=shape.id, name=shape.name, n=shape.n)
    flipped = shape.set == "curly" or shape.flip
    if shape.set:
        out["set"] = shape.set
    if flipped:
        out["flip"] = True
    if shape.pivots:
        out["pivots"] = shape.pivots
    if not shape.balanced:
        out["off"] = round(off)
    out.update(w=round(x1 - x0), h=round(y1 - y0),
               pairopen=pair_open_percent(g, shape.n, flipped),
               g=round(g.area * SHEET / 1000 * DENSITY),
               rings=[[[round(x, 2), round(y, 2)] for x, y in r.coords] for r in (g.exterior, *g.interiors)])
    print(f"{shape.name:20} {out['w']:3} x {out['h']:3} mm  {out['g']:3} g  "
          f"{out['pairopen']}% open as a pair  balance off by {off:.3f} mm")
    return out


def main():
    shapes = [build(s) for s in SHAPES]
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data/shapes.json").write_text(json.dumps(shapes))
    for s in shapes:
        s["rings"] = [[[round(x, 1), round(y, 1)] for x, y in r] for r in s["rings"]]
    (ROOT / "js/shapes-data.js").write_text(
        "// Generated by tools/shapes.py. Do not edit by hand.\nwindow.FLOW_SHAPES = [\n"
        + ",\n".join(json.dumps(s, separators=(",", ":")) for s in shapes) + "\n];\n")


if __name__ == "__main__":
    main()