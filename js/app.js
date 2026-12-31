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
        mineToo = S.filter((s) => s.set == "own");
    menu.innerHTML = S.filter((s) => s.set != "own")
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
const KEY = "flow-rings-hands-xy",
    on = (i) => $(i).getAttribute("aria-pressed") == "true",
    press = (e, v) => e.setAttribute("aria-pressed", !!v),
    cv = $("stage"),
    g = cv.getContext("2d");

/* natural pivots: openings (rings, loops, eyes) and outer tips, in shape millimeters with y up */
function opening(q) {
    let area = 0,
        x = 0,
        y = 0,
        edge = 0;
    for (let i = 0; i < q.length - 1; i++) {
        const [x0, y0] = q[i],
            [x1, y1] = q[i + 1],
            c = x0 * y1 - x1 * y0;
        area += c;
        x += (x0 + x1) * c;
        y += (y0 + y1) * c;
        edge += Math.hypot(x1 - x0, y1 - y0);
    }
    x /= 3 * area;
    y /= 3 * area;
    area = Math.abs(area / 2);
    return {area, at: [x, y], far: Math.hypot(x, y), round: (4 * Math.PI * area) / edge ** 2};
}

function openings(s) {
    // Openings the same distance out are repeats of one another. Offer the roundest first, then the largest.
    const holes = s.rings
        .slice(1)
        .map(opening)
        .filter((h) => h.area > 600 && h.far > 5);
    const kinds = [];
    for (const h of holes) if (!kinds.some((k) => Math.abs(k.far - h.far) < 4)) kinds.push(h);
    kinds.sort((a, b) => b.area - a.area);
    if (!kinds.length) return [];
    // Skip openings hugging the pinch point: turning around those barely differs from a plain spin.
    const away = kinds.filter((k) => k.far > 60);
    const best = (away.length ? away : kinds).reduce((a, b) => (b.round > a.round + 0.01 ? b : a));
    return [best, ...kinds.filter((k) => k != best)].slice(0, 3).flatMap((k) =>
        holes
            .filter((h) => Math.abs(h.far - k.far) < 4)
            .map((h) => h.at)
            .sort((a, b) => a[1] - b[1]),
    );
}

function pivots(s) {
    s.op = s.pivots || openings(s);
    let m = [0, 0],
        lo = 999;
    for (const q of s.rings[0]) {
        const d = Math.hypot(...q);
        lo = Math.min(lo, d);
        if (d > Math.hypot(...m) + 0.05) m = q;
    }
    if (lo > 244) m = [0, 250];
    const d = Math.hypot(...m),
        k = (d - 8) / d;
    s.tip = [...Array(s.n)].map((_, i) => {
        const a = (2 * Math.PI * i) / s.n;
        return [
            k * (m[0] * Math.cos(a) - m[1] * Math.sin(a)),
            k * (m[0] * Math.sin(a) + m[1] * Math.cos(a)),
        ];
    });
    // Nothing enclosed to turn around: use a point halfway out instead.
    if (!s.op.length) s.op = s.tip.map((q) => q.map((v) => v / 2));
}

S.forEach(pivots);

const pr = (h) => Math.hypot(h.px, h.py),
    setP = (h, q) => {
        h.px = q[0];
        h.py = q[1];
    },
    setS = (h, id) => {
        if (h.id == id) return;
        h.id = id;
        setP(h, pr(h) > 1 ? by[id].op[0] : [0, 0]);
    };

/* where a hand is, and how far its shape has turned, at time u (degrees of spin) */
function at(i, u) {
    const h = H[i],
        q = ((h.path * u * h.rate + (i ? +$("opp").value : 0)) * Math.PI) / 180,
        r = h.path ? h.rad : 0;
    return {x: h.x + r * Math.sin(q), y: -(h.y + r * Math.cos(q)), a: h.dir * u};
}

/* the pinch point (balance center) on stage, given where the pivot is */
function ctr(h, o) {
    const a = (o.a * Math.PI) / 180,
        x = h.flip ? h.px : -h.px,
        y = h.py;
    return [o.x + x * Math.cos(a) - y * Math.sin(a), o.y + x * Math.sin(a) + y * Math.cos(a)];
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
    if (cv.width != Math.round(w * px)) cv.width = cv.height = Math.round(w * px);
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
    // Step 11: dashed circle when a hand is traveling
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
        const o = at(i, t),
            h = H[i];
        base();
        // Step 13: the path your hand has to follow
        if (pr(h) > 1) {
            const c = ctr(h, o);
            g.strokeStyle = cs.color;
            g.lineWidth = (1.5 * px) / k;
            g.globalAlpha = 0.55;
            g.setLineDash([3, 7]);
            g.beginPath();
            g.arc(o.x, o.y, pr(h), 0, 7);
            g.stroke();
            g.setLineDash([]);
            g.globalAlpha = 1;
            g.fillStyle = cs.color;
            g.beginPath();
            g.arc(c[0], c[1], (5 * px) / k, 0, 7);
            g.fill();
        }
        g.beginPath();
        g.arc(o.x, o.y, ((i == cur ? 8 : 6) * px) / k, 0, 7);
        g.fillStyle = cs.backgroundColor;
        g.fill();
        g.lineWidth = (3 * px) / k;
        g.strokeStyle = col[i];
        g.stroke();
    }
}

function pick() {
    const h = H[cur],
        s = by[h.id],
        d = pr(h),
        c = cur ? "var(--b)" : "var(--a)",
        near = (q) => Math.hypot(q[0] - h.px, q[1] - h.py) < 1;
    $("pick").innerHTML =
        `<g transform="scale(${h.flip ? -1 : 1} 1)"><path d="${s.d}" fill="${c}" fill-rule="evenodd"/>${[
            [0, 0],
            ...s.op,
            ...s.tip,
        ]
            .filter((q) => !near(q))
            .map((q) => `<circle class="s" cx="${q[0]}" cy="${-q[1]}" r="9"/>`)
            .join("")}<circle class="on" cx="${h.px}" cy="${-h.py}" r="16"/></g>`;
    $("po").textContent = s.pivots ? "Next bend" : "Next opening";
    $("pathl").textContent = d > 1 ? "Carry the pivot in a circle too" : "Hand travels in a circle";
    $("pivsay").textContent =
        d > 1
            ? `${Math.round(d)} mm from center. To do it for real, keep pinching the center (small dot) and carry your hand around the dotted circle once per spin.`
            : s.off
                ? `Spinning around the pinch point. The weight sits ${s.off} mm away from it, so it will pull to one side as it turns.`
                : "Spinning around the pinch point. Your hand stays put.";
}

const mm = (v, p, n) => (v ? Math.abs(v) + " mm " + (v > 0 ? p : n) : "center");

function sync() {
    const h = H[cur];
    press($("h0"), cur == 0);
    press($("h1"), cur == 1);
    $("hand").className = cur ? "blue" : "";
    $("shape").value = h.id;
    press($("flip"), h.flip);
    $("flip").textContent = h.flip ? "Flipped over" : "Not flipped";
    for (const i of ["x", "y", "rad", "rate"]) $(i).value = h[i];
    $("xo").textContent = mm(h.x, "forward", "back");
    $("yo").textContent = mm(h.y, "up", "down");
    $("rado").textContent = h.rad + " mm";
    document
        .querySelectorAll(".seg")
        .forEach((s) => [...s.children].forEach((b) => press(b, +b.dataset.v == h[s.dataset.k])));
    $("pathbox").className = "two" + (h.path ? "" : " off");
    $("rad").disabled = $("rate").disabled = !h.path;
    $("opp").disabled = !(H[0].path && H[1].path);
    pick();
    $("spdv").textContent = $("spd").value + " spins a minute";
    draw();
}

let mode = "";
const chg = (f) => {
    mode = "";
    f();
    sync();
};

const M = {
    center: () =>
        H.forEach((h, i) => Object.assign(h, {x: 0, y: 0, path: 0, dir: i ? -1 : 1, px: 0, py: 0})),
    side: () =>
        H.forEach((h, i) =>
            Object.assign(h, {x: i ? 170 : -170, y: 0, path: 0, dir: i ? -1 : 1, px: 0, py: 0}),
        ),
    orbit: () => {
        $("opp").value = 180;
        H.forEach((h, i) =>
            Object.assign(h, {x: 0, y: 0, path: 1, rad: 150, rate: 1, dir: -1, px: 0, py: 0}),
        );
    },
    iso: () =>
        H.forEach((h, i) => {
            Object.assign(h, {x: 0, y: 0, path: 0, dir: i ? -1 : 1});
            setP(h, by[h.id].op[0]);
        }),
};
$("moves").onclick = (e) => {
    const m = e.target.dataset.m;
    if (m) {
        M[m]();
        mode = m;
        sync();
    }
};

for (const i of [0, 1])
    $("h" + i).onclick = () => {
        cur = i;
        sync();
    };
$("shape").onchange = () => {
    const m = mode == "iso" ? mode : "";
    setS(H[cur], $("shape").value);
    mode = m;
    sync();
};
$("flip").onclick = () => chg(() => (H[cur].flip = !H[cur].flip));
document.querySelectorAll(".seg").forEach(
    (s) =>
        (s.onclick = (e) => {
            const v = e.target.dataset.v;
            if (v !== undefined) chg(() => (H[cur][s.dataset.k] = +v));
        }),
);
for (const i of ["x", "y", "rad", "rate"])
    $(i).oninput = () => chg(() => (H[cur][i] = +$(i).value));
$("mir").onclick = () =>
    chg(() => {
        const h = H[cur],
            o = H[1 - cur];
        Object.assign(o, {
            x: -h.x,
            y: h.y,
            ...(o.id == h.id ? {px: o.flip == h.flip ? -h.px : h.px, py: h.py} : {}),
            rad: h.rad,
            rate: h.rate,
            dir: -h.dir || 0,
            path: -h.path || 0,
        });
        $("opp").value = 0;
    });
$("opp").onchange = $("spd").oninput = sync;
$("trail").onclick = () => {
    press($("trail"), !on("trail"));
    sync();
};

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

/* pivot picker */
const cyc = (k) => () =>
    chg(() => {
        const h = H[cur],
            L = by[h.id][k],
            i = L.findIndex((q) => Math.hypot(q[0] - h.px, q[1] - h.py) < 1);
        setP(h, L[(i + 1) % L.length]);
    });
$("pc").onclick = () => chg(() => setP(H[cur], [0, 0]));
$("po").onclick = cyc("op");
$("pt").onclick = cyc("tip");
const place = (e) => {
    const b = $("pick").getBoundingClientRect(),
        k = 530 / b.width,
        h = H[cur],
        s = by[h.id];
    let q = [((e.clientX - b.left) * k - 265) * (h.flip ? -1 : 1), 265 - (e.clientY - b.top) * k];
    const n = [[0, 0], ...s.op, ...s.tip]
        .map((c) => [Math.hypot(c[0] - q[0], c[1] - q[1]), c])
        .sort((a, b) => a[0] - b[0])[0];
    if (n[0] < 12 * k) q = n[1];
    chg(() => setP(h, q));
};
$("pick").onclick = place;
$("pick").onpointermove = (e) => {
    if (e.pointerType == "mouse" && e.buttons & 1) place(e);
};

/* drag a hand */
let grab = null;
const loc = (e) => {
    const r = cv.getBoundingClientRect(),
        k = (2 * fit) / r.width;
    return [(e.clientX - r.left) * k - fit, (e.clientY - r.top) * k - fit, k];
};
const hit = (e) => {
    const [x, y, k] = loc(e);
    const d = [0, 1].map((i) => {
            const o = at(i, t);
            return Math.hypot(o.x - x, o.y - y) / k - (i == cur ? 4 : 0);
        }),
        i = d[0] < d[1] ? 0 : 1;
    return d[i] < 34 ? i : -1;
};
cv.addEventListener(
    "touchstart",
    (e) => {
        if (hit(e.touches[0]) >= 0) e.preventDefault();
    },
    {passive: false},
);
cv.onpointerdown = (e) => {
    const i = hit(e);
    if (i < 0) return;
    cur = i;
    const [x, y] = loc(e),
        h = H[i];
    grab = {x, y, hx: h.x, hy: h.y};
    cv.setPointerCapture(e.pointerId);
    cv.style.cursor = "grabbing";
    sync();
};
cv.onpointermove = (e) => {
    if (!grab) return;
    const [x, y] = loc(e),
        h = H[cur],
        c = (v) => Math.max(-300, Math.min(300, Math.round(v / 10) * 10));
    chg(() => {
        h.x = c(grab.hx + x - grab.x);
        h.y = c(grab.hy - (y - grab.y));
    });
};
cv.onpointerup = cv.onpointercancel = () => {
    grab = null;
    cv.style.cursor = "";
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
sync();
new ResizeObserver(draw).observe(cv);
requestAnimationFrame(tick);