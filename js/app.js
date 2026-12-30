"use strict";

const S = window.FLOW_SHAPES;
const $ = (i) => document.getElementById(i),
    by = Object.fromEntries(S.map((s) => [s.id, s]));
const outline = (s) => {
    s.d = s.rings.map((r) => "M" + r.map((p) => p[0] + " " + -p[1]).join("L") + "Z").join("");
    s.p = new Path2D(s.d);
};
S.forEach(outline);