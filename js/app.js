"use strict";

const S = window.FLOW_SHAPES;
const $ = (i) => document.getElementById(i),
    by = Object.fromEntries(S.map((s) => [s.id, s]));
const outline = (s) => {
    s.d = s.rings.map((r) => "M" + r.map((p) => p[0] + " " + -p[1]).join("L") + "Z").join("");
    s.p = new Path2D(s.d);
};
S.forEach(outline);

function shapeMenu() {
    const menu = $("shape"),
        mineToo = S.filter((s) => s.set === "own");
    menu.innerHTML = S.filter((s) => s.set !== "own")
        .map((s) => `<option value="${s.id}">${s.name}</option>`)
        .join("");
    if (!mineToo.length) return;
    const g = document.createElement("optgroup");
    g.label = "Your shapes";
    for (const s of mineToo) g.append(new Option(s.name, s.id));
    menu.prepend(g);
}

shapeMenu();

const base = () => [
    {id: "fiddlehead", flip: false, dir: 1, x: 0, y: 0, path: 0, rad: 120, rate: 1, px: 0, py: 0},
    {id: "vortex-ring", flip: true, dir: -1, x: 0, y: 0, path: 0, rad: 120, rate: 1, px: 0, py: 0},
];

let H = base(),
    cur = 0,
    t = 22,
    last = 0,
    run = !matchMedia("(prefers-reduced-motion:reduce)").matches,
    fit = 0;
const on = (i) => $(i).getAttribute("aria-pressed") === "true",
    cv = $("stage"),
    play = $("play"),
    g = cv.getContext("2d");

const pr = (h) => Math.hypot(h.px, h.py);

/* where a hand is, and how far its shape has turned, at time u (degrees of spin) */
function at(i, u) {
    const h = H[i],
        q = ((h.path * u * h.rate + (i ? +$("opp").value : 0)) * Math.PI) / 180,
        r = h.path ? h.rad : 0;
    return {x: h.x + r * Math.sin(q), y: -(h.y + r * Math.cos(q)), a: h.dir * u};
}

function need() {
    return Math.max(
        256,
        ...H.map((h) => Math.max(Math.abs(h.x), Math.abs(h.y)) + (h.path ? h.rad : 0) + pr(h) + 254),
    );
}

const scale = () => cv.width / 2 / fit;

function draw() {
    const w = cv.clientWidth,
        px = Math.min(devicePixelRatio || 1, 2);
    if (!w) return;
    if (cv.width !== Math.round(w * px)) cv.width = cv.height = Math.round(w * px);
    const n = need();
    fit = fit && run ? fit + (n - fit) * 0.15 : n;
    const k = scale(),
        cs = getComputedStyle(document.body),
        dark = (cs.backgroundColor.match(/\d+/g) || [255])[0] < 128,
        root = getComputedStyle($("h0")).borderTopColor,
        col = [root, getComputedStyle($("h1")).borderTopColor],
        ln = getComputedStyle($("shape")).borderTopColor;
    const base = () => g.setTransform(k, 0, 0, k, cv.width / 2, cv.width / 2);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, cv.width, cv.height);
    base();
    g.strokeStyle = ln;
    g.lineWidth = (1.2 * px) / k;
    g.globalAlpha = 0.55;
    g.beginPath();
    g.moveTo(-fit, 0);
    g.lineTo(fit, 0);
    g.moveTo(0, -fit);
    g.lineTo(0, fit);
    g.stroke();
    H.forEach((h, i) => {
        if (h.path) {
            g.strokeStyle = col[i];
            g.globalAlpha = 0.6;
            g.setLineDash([9, 7]);
            g.beginPath();
            g.arc(h.x, -h.y, h.rad, 0, 7);
            g.stroke();
            g.setLineDash([]);
        }
    });
    g.globalCompositeOperation = dark ? "lighter" : "multiply";
    const tr = on("trail") ? 7 : 0;
    for (const i of [1, 0])
        for (let j = tr; j >= 0; j--) {
            const h = H[i];
            if (j && !h.dir && !h.path) continue;
            const o = at(i, t - j * 5);
            base();
            g.translate(o.x, o.y);
            g.rotate((o.a * Math.PI) / 180);
            if (h.flip) g.scale(-1, 1);
            g.translate(-h.px, h.py);
            g.globalAlpha = j ? 0.2 * (1 - j / (tr + 1)) : 1;
            g.fillStyle = col[i];
            g.fill(by[h.id].p, "evenodd");
        }
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    for (const i of [1 - cur, cur]) {
        const o = at(i, t);
        base();
        g.beginPath();
        g.arc(o.x, o.y, ((i === cur ? 8 : 6) * px) / k, 0, 7);
        g.fillStyle = cs.backgroundColor;
        g.fill();
        g.lineWidth = (3 * px) / k;
        g.strokeStyle = col[i];
        g.stroke();
    }
}

function pl(r) {
    run = r;
    $("play").textContent = r ? "Pause" : "Spin";
}

$("play").onclick = () => pl(!run);
$("ang").oninput = () => {
    pl(false);
    t = +$("ang").value;
    draw();
};


function tick(x) {
    if (run) {
        t = (t + Math.min(x - last, 60) * $("spd").value * 0.006) % 720;
        $("ang").value = t;
        if ($("view").getBoundingClientRect().bottom > 0) draw();
    }
    last = x;
    requestAnimationFrame(tick);
}

pl(run);
new ResizeObserver(draw).observe(cv);
requestAnimationFrame(tick);