// Lines from The Zone onto the map, end to end in a real browser (Google Chrome, headless) against a running Questhand:
//   node tests/e2e-zone-trunk.mjs [baseUrl]
// They run as the map's own lines between lessons do: out of the copy's diamond to one trunk just inside the map's
// left edge, down it (each line in its own lane), across the strip just above the card's row and straight down into it
// (or level with a lesson's point, into it): square turns only, never through a card of the map. Their ends stay on
// their diamonds, frame by frame, while the map scrolls, the page scrolls, and the zoom changes. And no line in The
// Zone or on the map takes a little step just above the card it goes into.
// Uses throwaway @example.test users; remove them afterwards with the server stopped: node tests/cleanup.mjs
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";

const B = process.argv[2] ?? "http://localhost:3000";
const results = [];
const check = (name, ok, detail) => { results.push([name, !!ok]); console.log(ok ? "  ✓" : "  ✗", name, ok || !detail ? "" : JSON.stringify(detail).slice(0, 500)); };
function jar() {
  let cookie = "";
  return {
    get cookie() { return cookie; },
    async post(p, b) { const r = await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(b) }); for (const c of r.headers.getSetCookie()) if (c.startsWith("cd_s=")) cookie = c.split(";")[0]; return r.json(); },
    async get(p) { return (await fetch(B + p, { headers: cookie ? { cookie } : {} })).json(); },
  };
}
const run = randomBytes(3).toString("hex");
const T = jar();
await T.post("/api/auth", { action: "signup", email: `t-zt-${run}@example.test`, name: "Ms Trunk", password: randomBytes(12).toString("hex") });
const { id: cid } = await T.post("/api/courses", { title: `Zone trunk ${run}`, start: "blank" });
let s = await T.get(`/api/course/${cid}`);
await T.post(`/api/course/${cid}`, { op: "addLesson", weekId: s.course.weeks[0].id });
await T.post(`/api/course/${cid}`, { op: "addLesson", weekId: s.course.weeks[0].id });
s = await T.get(`/api/course/${cid}`);
const [L1, L2, L3] = s.course.weeks[0].lessons;
const card = (id, type, title, extra = {}) => ({ id, type, suit: type === "read" ? "learn" : "do", title, body: title, audience: { kind: "all" }, tools: [], attachments: [], ...extra });
const ask = (id, text, opts, next) => ({ id, text, options: opts, answer: 0, next });
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L3, modules: [card("c-l3a", "read", "Lesson 3 first"), card("c-l3", "read", "Lesson 3 reading"), card("c-l3c", "read", "Lesson 3 last")] } });
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L2, modules: [card("c-l2", "read", "Lesson 2 reading"), card("c-l2b", "read", "Lesson 2 more"), card("c-sun", "read", "Right: sunlight"), card("c-dark", "practice", "Try again: darkness?", { questions: [ask("q2", "Did it grow?", ["No", "Yes"], [null, null])] })] } });
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L1, modules: [card("c-intro", "read", "Welcome to plants"), card("c-quiz", "practice", "What do plants need?", { questions: [ask("q1", "What does a plant need?", ["Sunlight", "Darkness", "Salt"], ["c-sun", "c-dark", null])] }), card("c-more", "read", "More about light")] } });
const settle = (ms = 900) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addCookies([{ name: "cd_s", value: T.cookie.split("=")[1], domain: new URL(B).hostname, path: "/", httpOnly: true, sameSite: "Lax" }]);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${B}/teach/${cid}`);
await page.waitForSelector('[data-node="c-quiz"]');
const unfold = page.getByRole("button", { name: "Unfold all", exact: true });
if (await unfold.count()) { await unfold.click(); await settle(500); }

const box = async (sel) => { const l = page.locator(sel).first(); await l.scrollIntoViewIfNeeded().catch(() => {}); await page.evaluate(() => window.scrollTo(0, 0)); return l.boundingBox(); };
const mid = (b, fy = 0.5) => ({ x: b.x + b.width / 2, y: b.y + b.height * fy });
const drag = async (a, b, steps = 22) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 8, a.y + 8, { steps: 3 }); await page.mouse.move(b.x, b.y, { steps }); await settle(250); await page.mouse.up(); await settle(1200); };
const zoneId = async (title) => (await page.$$eval("[data-tray-card]", (els) => els.map((e) => ({ id: e.dataset.trayCard, text: e.innerText })))).find((c) => c.text.includes(title))?.id;
const lines = () => page.$$eval("[data-zone-line]", (els) => els.map((e) => e.dataset.zoneLine));
const press = async (sel) => { const p = mid(await box(sel), 0.3); await page.mouse.move(p.x, p.y); await page.mouse.down(); await settle(1300); await page.mouse.up(); await settle(400); };

// —— The Zone: the quiz with its tree; lines from its copies to cards and a lesson of the map ——
await press('[data-node="c-quiz"] .tree-head');
await page.locator('[data-node="c-quiz"] button[aria-label^="Duplicate"]').click({ force: true });
await page.getByRole("button", { name: /With its 2 cards/ }).click();
await settle(1800);
const P = await zoneId("What do plants"), DARK = await zoneId("Try again");
check("set up: the quiz and its follow-ups are in The Zone", P && DARK, { P, DARK });
const port = (id, key) => `[data-tray-card="${id}"] [data-tray-port="${key}"] button`;
await drag(mid(await box(port(P, `${P}|q1|2`))), mid(await box('[data-node="c-l3"] .tree-head')));
await drag(mid(await box(port(DARK, `${DARK}|q2|1`))), mid(await box('[data-node="c-l2b"] .tree-head')));
const inPt = mid(await box(`[data-sign="${L3.id}"] [data-in]`));
const underIn = await page.evaluate(({ x, y }) => { const el = document.elementFromPoint(x, y); return `${el?.tagName}.${String(el?.className?.baseVal ?? el?.className).slice(0, 40)} ${el?.closest("[data-unit]")?.dataset.unit ?? ""} ${el?.getAttribute("data-zone-line") ?? ""}`; }, inPt);
await drag(mid(await box(port(DARK, `${DARK}|q2|0`))), inPt);
const ZM = [`${P}|q1|2>c-l3`, `${DARK}|q2|1>c-l2b`, `${DARK}|q2|0>${L3.id}`];
check("three lines from The Zone onto the map", (await lines()).filter((k) => ZM.includes(k)).length === 3, { lines: await lines(), underIn, inPt });

// —— How they run ——
/** A line as drawn (screen points), the map's box, its cards, and where each line should end and start. */
const shape = () => page.evaluate((keys) => {
  const pts = (k) => { const d = document.querySelector(`[data-zone-line="${CSS.escape(k)}"]`)?.getAttribute("d") ?? ""; return [...d.matchAll(/[ML]\s*([-\d.]+)\s+([-\d.]+)/g)].map((m) => ({ x: +m[1], y: +m[2] })); };
  const map = document.querySelector('[aria-label="Course map"]').getBoundingClientRect();
  const cards = [...document.querySelectorAll("[aria-label='Course map'] [data-node]")].map((n) => { const r = n.getBoundingClientRect(); return { id: n.dataset.node, l: r.left, t: r.top, r: r.right, b: r.bottom }; });
  return { map: { l: map.left, t: map.top, r: map.right, b: map.bottom }, cards, lines: Object.fromEntries(keys.map((k) => [k, pts(k)])) };
}, ZM);
let sh = await shape();
const sh0 = sh, zoom0 = parseInt(await page.locator('[aria-label="Fit the map"]').innerText()) / 100 || 1;
// (A picture of it, to look at: SHOT=path node tests/e2e-zone-trunk.mjs)
if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
for (const k of ZM) {
  const p = sh.lines[k], toUnit = k.endsWith(L3.id), to = k.split(">")[1];
  const square = p.length >= 3 && p.slice(1).every((q, i) => Math.abs(q.x - p[i].x) < 0.6 || Math.abs(q.y - p[i].y) < 0.6);
  check(`${toUnit ? "to a lesson" : `to “${to}”`}: square turns only`, square, p);
  if (toUnit) check("to a lesson: down the gap at the map's left edge", p.length >= 3 && p[1].x < sh.map.l && p[1].x > sh.map.l - 30, { down: p[1]?.x, map: sh.map.l });
  // (The trunk: the stretch down before the last turn across; a line that steps aside first has one stretch more.)
  else check(`to “${to}”: down a trunk just inside the map's left edge`, p.length >= 4 && p.at(-3).x > sh.map.l && p.at(-3).x < sh.map.l + 60, { trunk: p.at(-3)?.x, map: sh.map.l });
  // (Through a card: any stretch that runs inside a map card other than the one it ends in.)
  const through = sh.cards.filter((c) => c.id !== to).find((c) => p.slice(1).some((q, i) => { const a = p[i]; for (let f = 0.05; f < 1; f += 0.05) { const x = a.x + (q.x - a.x) * f, y = a.y + (q.y - a.y) * f; if (x > c.l + 3 && x < c.r - 3 && y > c.t + 3 && y < c.b - 3) return true; } return false; }));
  check(`${toUnit ? "to a lesson" : `to “${to}”`}: through no card of the map`, !through, through);
  if (!toUnit) { const e = p.at(-1), f = p.at(-2), c = sh.cards.find((x) => x.id === to); check(`to “${to}”: straight down into its top, in the middle`, Math.abs(e.x - f.x) < 0.6 && f.y < e.y && Math.abs(e.x - (c.l + c.r) / 2) < 2 && Math.abs(e.y - c.t) < 8, { e, f, c }); }
}
const trunks = ZM.map((k) => (k.endsWith(L3.id) ? sh.lines[k][1] : sh.lines[k].at(-3))?.x);
check("each line has its own lane on the trunk", new Set(trunks.map((x) => Math.round(x))).size === 3, trunks);

// —— Their ends on their diamonds, frame by frame ——
/** For ~1.2 s: each frame, how far each line's ends are from the diamonds they belong to (the worst seen, in px). */
const follow = (during) => page.evaluate(async ([keys, P, DARK, during]) => {
  const ends = (k) => { const d = document.querySelector(`[data-zone-line="${CSS.escape(k)}"]`)?.getAttribute("d") ?? ""; const m = [...d.matchAll(/[ML]\s*([-\d.]+)\s+([-\d.]+)/g)]; return m.length ? { a: { x: +m[0][1], y: +m[0][2] }, b: { x: +m.at(-1)[1], y: +m.at(-1)[2] } } : null; };
  const want = (k) => {
    const [from, to] = k.split(">"), [card, q, o] = from.split("|"), zoneCard = card === "x" ? null : from.startsWith(P) ? P : DARK;
    const dot = document.querySelector(`[data-tray-card="${zoneCard}"] [data-tray-port="${from}"] button`)?.getBoundingClientRect();
    const node = document.querySelector(`[aria-label='Course map'] [data-node="${to}"]`)?.getBoundingClientRect();
    const unit = document.querySelector(`[data-unit="${to}"]`)?.getBoundingClientRect();
    return { a: dot ? { x: dot.left + dot.width / 2, y: dot.top + dot.height / 2 } : null, b: node ? { x: node.left + node.width / 2, y: node.top } : unit ? { x: unit.left, y: unit.top + unit.height / 2 } : null };
  };
  let worst = 0, frames = 0, lagged = 0, at = null;
  const t0 = performance.now();
  const go = (window).__during; go?.();
  await new Promise((done) => {
    const f = () => {
      frames++;
      for (const k of keys) {
        const e = ends(k), w = want(k);
        if (!e || !w.a || !w.b) continue;
        // (The start sits 9px (at this zoom) right of the diamond's middle, on its line; the end on the card's top.)
        const da = Math.abs(e.a.y - w.a.y), db = Math.hypot(e.b.x - w.b.x, Math.max(0, Math.abs(e.b.y - w.b.y) - 8));
        const d = Math.max(da, db);
        if (d > 3) lagged++;
        if (d > worst) at = { k: k.slice(-14), da: Math.round(da), db: Math.round(db), e: e.b, w: w.b, f: frames, zoom: document.querySelector('[aria-label="Fit the map"]')?.innerText };
        worst = Math.max(worst, d);
      }
      if (performance.now() - t0 < during) requestAnimationFrame(f); else done();
    };
    requestAnimationFrame(f);
  });
  return { worst: Math.round(worst * 10) / 10, frames, lagged, at };
}, [ZM, P, DARK, during]);
const mapBox = await page.locator('[aria-label="Course map"]').boundingBox();
const inMap = { x: mapBox.x + mapBox.width * 0.6, y: mapBox.y + mapBox.height * 0.5 };
// Scrolling the map down and up, in steps, measured as it goes.
await page.mouse.move(inMap.x, inMap.y);
const wheel = async (dx, dy, n) => { for (let i = 0; i < n; i++) { await page.mouse.wheel(dx, dy); await settle(30); } };
let r = await Promise.all([follow(1400), wheel(0, 60, 12)]);
check(`scrolling the map down: the lines' ends stay on their diamonds (worst ${r[0].worst}px over ${r[0].frames} frames)`, r[0].worst <= 3, r[0]);
r = await Promise.all([follow(1400), wheel(0, -60, 12)]);
check(`scrolling it back up: still on them (worst ${r[0].worst}px)`, r[0].worst <= 3, r[0]);
r = await Promise.all([follow(1400), wheel(60, 0, 8)]);
check(`scrolling the map sideways: still on them (worst ${r[0].worst}px)`, r[0].worst <= 3, r[0]);
r = await Promise.all([follow(1000), wheel(-60, 0, 8)]);
// Scrolling the whole page.
r = await Promise.all([follow(1200), (async () => { for (let i = 0; i < 8; i++) { await page.evaluate(() => window.scrollBy(0, 40)); await settle(40); } })()]);
check(`scrolling the page: still on them (worst ${r[0].worst}px)`, r[0].worst <= 3, r[0]);
await page.evaluate(() => window.scrollTo(0, 0)); await settle(400);
// Zooming in and out (the buttons, and the trackpad's pinch: ctrl + wheel).
for (const name of ["Zoom out", "Zoom in", "Zoom in"]) {
  r = await Promise.all([follow(1200), page.getByRole("button", { name, exact: true }).click()]);
  check(`${name}: still on them as it zooms (worst ${r[0].worst}px)`, r[0].worst <= 3, r[0]);
}
await page.mouse.move(inMap.x, inMap.y);
r = await Promise.all([follow(1400), (async () => { await page.keyboard.down("Control"); await wheel(0, 40, 8); await page.keyboard.up("Control"); })()]);
check(`pinch-zooming the map: still on them (worst ${r[0].worst}px)`, r[0].worst <= 3, r[0]);
// After all that, still square, down the trunk.
await settle(600);
sh = await shape();
check("afterwards: all still square turns", ZM.every((k) => { const p = sh.lines[k]; return p.length >= 3 && p.slice(1).every((q, i) => Math.abs(q.x - p[i].x) < 0.6 || Math.abs(q.y - p[i].y) < 0.6); }), sh.lines);

// —— The map's own lines into another lesson's cards: square too, past cards, not over them ——
const bands = await page.evaluate(() => {
  const cards = [...document.querySelectorAll("[aria-label='Course map'] [data-node]")].map((n) => ({ id: n.dataset.node, l: n.offsetLeft, t: n.offsetTop, r: n.offsetLeft + n.offsetWidth, b: n.offsetTop + n.offsetHeight }));
  return { cards, bands: [...document.querySelectorAll("[data-map-band]")].map((g) => ({ key: g.dataset.mapBand, pts: JSON.parse(g.dataset.pts ?? "[]").map(([x, y]) => ({ x, y })) })) };
});
for (const to of ["c-sun", "c-dark"]) {
  const band = bands.bands.find((x) => x.key.startsWith("c-quiz-") && x.key.endsWith(`-${to}`)), p = band?.pts ?? [];
  check(`the map's line from Lesson 1 into “${to}” (Lesson 2): square turns only`, p.length >= 3 && p.slice(1).every((q, i) => Math.abs(q.x - p[i].x) <= 1 || Math.abs(q.y - p[i].y) <= 1), p);
  const through = bands.cards.filter((c) => c.id !== to && c.id !== "c-quiz").find((c) => p.slice(1).some((q, i) => { const a = p[i]; for (let f = 0.05; f < 1; f += 0.05) { const x = a.x + (q.x - a.x) * f, y = a.y + (q.y - a.y) * f; if (x > c.l + 3 && x < c.r - 3 && y > c.t + 3 && y < c.b - 3) return true; } return false; }));
  check(`…through no other card`, !through, through);
  const c = bands.cards.find((x) => x.id === to), e = p.at(-1), f = p.at(-2);
  check(`…and straight down into the middle of its top`, c && e && f && Math.abs(e.x - f.x) <= 1 && f.y < e.y && Math.abs(e.x - (c.l + c.r) / 2) < 3, { e, f, c });
}

// (Layered, as the map's lines are: two lines that run side by side are at least 10px apart, never on each other.)
const near = (p, q) => { let worst = Infinity; for (let i = 1; i < p.length; i++) for (let j = 1; j < q.length; j++) {
  const [a, b, c, d] = [p[i - 1], p[i], q[j - 1], q[j]];
  const va = Math.abs(a.x - b.x) <= 1, vc = Math.abs(c.x - d.x) <= 1, ha = Math.abs(a.y - b.y) <= 1, hc = Math.abs(c.y - d.y) <= 1;
  const overlap = (lo1, hi1, lo2, hi2) => Math.min(hi1, hi2) - Math.max(lo1, lo2) > 8;
  if (va && vc && overlap(Math.min(a.y, b.y), Math.max(a.y, b.y), Math.min(c.y, d.y), Math.max(c.y, d.y))) worst = Math.min(worst, Math.abs(a.x - c.x));
  if (ha && hc && overlap(Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(c.x, d.x), Math.max(c.x, d.x))) worst = Math.min(worst, Math.abs(a.y - c.y));
} return worst; };
const quiz = ["c-sun", "c-dark"].map((to) => bands.bands.find((x) => x.key.startsWith("c-quiz-") && x.key.endsWith(`-${to}`))?.pts ?? []);
const gap = near(quiz[0], quiz[1]);
check(`the two lines out of one card run side by side at least 10px apart (${gap === Infinity ? "never side by side" : `${gap}px`})`, gap >= 10, gap);
const zm = sh0;
const gaps = []; for (let i = 0; i < ZM.length; i++) for (let j = i + 1; j < ZM.length; j++) gaps.push(near(zm.lines[ZM[i]], zm.lines[ZM[j]]));
const zoomNow = zoom0;
check(`lines from The Zone side by side on the trunk at least 10px apart at this zoom (closest ${Math.round(Math.min(...gaps) / zoomNow)}px)`, Math.min(...gaps) / zoomNow >= 10, gaps);

// —— No little step above a card ——
/** Every line drawn in The Zone and between The Zone and the map: none has a short stretch across just before it ends. */
const steps = await page.evaluate(() => [...document.querySelectorAll("[data-zone-line]")].flatMap((el) => {
  const p = [...(el.getAttribute("d") ?? "").matchAll(/[ML]\s*([-\d.]+)\s+([-\d.]+)/g)].map((m) => ({ x: +m[1], y: +m[2] }));
  if (p.length < 4) return [];
  const u = p.at(-3), v = p.at(-2);
  return Math.abs(u.y - v.y) < 0.6 && Math.abs(u.x - v.x) > 0.6 && Math.abs(u.x - v.x) < 12 ? [{ line: el.dataset.zoneLine, step: Math.abs(u.x - v.x) }] : [];
}));
check("no line takes a little step just above the card it goes into", steps.length === 0, steps);
check("no page errors", errors.length === 0, errors);

await browser.close();
const bad = results.filter(([, ok]) => !ok);
console.log(`\n${results.length - bad.length} of ${results.length} passed`);
process.exit(bad.length ? 1 : 0);
