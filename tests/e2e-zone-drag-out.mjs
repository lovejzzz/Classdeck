// A card dragged about in The Zone never moves The Zone's own edge: only what's inside grows (to scroll to), so the
// card can be dragged straight out of it onto the map, slowly or fast. Real browser (Google Chrome, headless):
//   node tests/e2e-zone-drag-out.mjs [baseUrl]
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
await T.post("/api/auth", { action: "signup", email: `t-zo-${run}@example.test`, name: "Ms Out", password: randomBytes(12).toString("hex") });
const { id: cid } = await T.post("/api/courses", { title: `Zone drag out ${run}`, start: "blank" });
let s = await T.get(`/api/course/${cid}`);
await T.post(`/api/course/${cid}`, { op: "addLesson", weekId: s.course.weeks[0].id });
s = await T.get(`/api/course/${cid}`);
const [L1, L2] = s.course.weeks[0].lessons;
const card = (id, type, title, extra = {}) => ({ id, type, suit: type === "read" ? "learn" : "do", title, body: title, audience: { kind: "all" }, tools: [], attachments: [], ...extra });
const ask = (id, text, opts, next) => ({ id, text, options: opts, answer: 0, next });
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L2, modules: [card("c-l2", "read", "Lesson 2 reading"), card("c-sun", "read", "Right: sunlight"), card("c-dark", "read", "Try again")] } });
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L1, modules: [card("c-intro", "read", "Welcome to plants"), card("c-quiz", "practice", "What do plants need?", { questions: [ask("q1", "What does a plant need?", ["Sunlight", "Darkness"], ["c-sun", "c-dark"])] }), card("c-more", "read", "More about light")] } });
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
const press = async (sel) => { const p = mid(await box(sel), 0.3); await page.mouse.move(p.x, p.y); await page.mouse.down(); await settle(1300); await page.mouse.up(); await settle(400); };
const zoneId = async (title) => (await page.$$eval("[data-tray-card]", (els) => els.map((e) => ({ id: e.dataset.trayCard, text: e.innerText })))).find((c) => c.text.includes(title))?.id;
const frame = () => page.$eval("[data-copy-tray]", (el) => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom) }; });

await press('[data-node="c-quiz"] .tree-head');
await page.locator('[data-node="c-quiz"] button[aria-label^="Duplicate"]').click({ force: true });
await page.getByRole("button", { name: /With its 2 cards/ }).click();
await settle(1800);
const SUN = await zoneId("Right: sunlight"), DARK = await zoneId("Try again");
check("set up: the quiz and its follow-ups are in The Zone", SUN && DARK, { SUN, DARK });

/** Drag slowly from a to b, noting The Zone's edge at each step. */
async function slow(a, b, steps = 60) {
  const seen = [];
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 8, a.y + 8, { steps: 3 });
  for (let i = 1; i <= steps; i++) { await page.mouse.move(a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps); if (i % 4 === 0) { await settle(30); seen.push(await frame()); } }
  await settle(250);
  return seen;
}
const same = (seen, f0) => seen.every((f) => f.l === f0.l && f.r === f.r && f.r === f0.r && f.t === f0.t && f.b === f0.b);

// —— Right, out of The Zone onto the map: its edge stays where it was, and the card goes in ——
const f0 = await frame();
// (Somewhere in Lesson 2's band, as e2e-zone drops one.)
await page.locator("[data-lesson-band]").nth(1).evaluate((el) => el.scrollIntoView({ block: "nearest" }));
await page.evaluate(() => window.scrollTo(0, 0)); await settle(200);
const lb = await page.locator("[data-lesson-band]").nth(1).boundingBox(), mb = await page.locator('[aria-label="Course map"]').boundingBox();
const tl = Math.max(lb.x, mb.x) + 60, tr = Math.min(lb.x + lb.width, mb.x + mb.width) - 80;
const target = { x: (tl + tr) / 2, y: Math.max(lb.y, mb.y) + Math.min(lb.height, mb.y + mb.height - Math.max(lb.y, mb.y)) / 2 };
const seen = await slow(mid(await box(`[data-tray-card="${SUN}"]`), 0.3), target);
check("dragged right: The Zone's edge doesn't move", same(seen, f0), { f0, seen: seen.filter((f) => f.r !== f0.r).slice(0, 4) });
const over = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest("[data-copy-tray]"), target);
check("…and over the map, the pointer is out of The Zone", !over);
await page.mouse.up(); await settle(1500);
s = await T.get(`/api/course/${cid}`);
check("let go on the map: placed (on Hold in Lesson 2)", (s.held ?? []).some((h) => h.cards[SUN]), s.held);

// —— Down, and past the right edge, inside The Zone: its edge stays, only its inside grows to scroll to ——
const f1 = await frame();
const d0 = mid(await box(`[data-tray-card="${DARK}"]`), 0.3);
const down = await slow(d0, { x: f1.r - 20, y: f1.b - 30 }, 40);
const inner = await page.$eval("[data-tray-body]", (el) => ({ sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight }));
check("dragged down to its corner: The Zone's edge doesn't move", same(down, f1), { f1, down: down.slice(-3) });
check("…its inside grows past the edge (room to land there)", inner.sw > inner.cw || inner.sh > inner.ch, inner);
await page.mouse.up(); await settle(1200);
check("let go there: still in The Zone", (await page.locator(`[data-tray-card="${DARK}"]`).count()) === 1);
check("no page errors", errors.length === 0, errors);

await browser.close();
const bad = results.filter(([, ok]) => !ok);
console.log(`\n${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
