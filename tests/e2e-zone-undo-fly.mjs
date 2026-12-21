// Undo of putting a copy down from The Zone: the card flies back from where it was on the map into its place in The
// Zone (The Zone open, and opening again after it closed with the last one), its diamonds whole on the way (not cut
// off at its edge), and its Hold tag goes with it (no smoke left behind on the map). Real browser (Chrome, headless):
//   node tests/e2e-zone-undo-fly.mjs [baseUrl]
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
await T.post("/api/auth", { action: "signup", email: `t-zu-${run}@example.test`, name: "Ms Undo", password: randomBytes(12).toString("hex") });
const { id: cid } = await T.post("/api/courses", { title: `Zone undo fly ${run}`, start: "blank" });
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


const band = async (i) => {
  await page.locator("[data-lesson-band]").nth(i).evaluate((el) => el.scrollIntoView({ block: "nearest" }));
  await page.evaluate(() => window.scrollTo(0, 0)); await settle(200);
  const lb = await page.locator("[data-lesson-band]").nth(i).boundingBox(), mb = await page.locator('[aria-label="Course map"]').boundingBox();
  const l = Math.max(lb.x, mb.x) + 60, r = Math.min(lb.x + lb.width, mb.x + mb.width) - 80;
  return { x: (l + r) / 2, y: Math.max(lb.y, mb.y) + Math.min(lb.height, mb.y + mb.height - Math.max(lb.y, mb.y)) / 2 };
};
const place = async (id) => {
  const a = mid(await box(`[data-tray-card="${id}"]`), 0.3), b = await band(1);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 8, a.y + 8, { steps: 3 }); await page.mouse.move(b.x, b.y, { steps: 25 }); await settle(250); await page.mouse.up(); await settle(1500);
};
/** Press Undo and watch, frame by frame, what flies back: which cards, whether clipped, its diamonds' reach. */
async function undoWatch(shot) {
  await page.evaluate(() => {
    window.__fly = { ids: new Set(), clipped: false, out: 0, smoke: 0 };
    const look = () => {
      for (const el of document.querySelectorAll("[data-fly]")) {
        window.__fly.ids.add(el.dataset.fly);
        if (getComputedStyle(el).overflow !== "visible") window.__fly.clipped = true;
        // (How far its diamonds reach past its right edge, on screen.)
        const r = el.getBoundingClientRect();
        for (const d of el.querySelectorAll("[data-tray-port] button, [data-tray-port]")) window.__fly.out = Math.max(window.__fly.out, d.getBoundingClientRect().right - r.right);
      }
      window.__fly.smoke = Math.max(window.__fly.smoke, document.querySelectorAll('[aria-label="Course map"] .tag-smoke').length);
      if (window.__fly.on) requestAnimationFrame(look);
    };
    window.__fly.on = true; requestAnimationFrame(look);
  });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  if (shot) { await page.waitForSelector("[data-fly]", { timeout: 3000 }).catch(() => {}); await settle(320); await page.screenshot({ path: shot }); }
  await settle(1800);
  return page.evaluate(() => { window.__fly.on = false; return { ids: [...window.__fly.ids], clipped: window.__fly.clipped, out: window.__fly.out, smoke: window.__fly.smoke }; });
}
const onMap = (id) => page.locator(`[aria-label="Course map"] [data-node="${id}"]`).count();
const SHOT = process.env.SHOT;

// —— The Zone open: one copy put down (the quiz, with its diamonds), then Undo ——
const QUIZ = await zoneId("What do plants");
await place(QUIZ);
check("put down: on the map", (await onMap(QUIZ)) === 1);
let w = await undoWatch(SHOT && `${SHOT}-open.png`);
check("Undo (Zone open): it flies back into The Zone", w.ids.includes(QUIZ), w);
check("…not clipped: its diamonds fly whole", !w.clipped && w.out > 2, w);
check("…its Hold tag goes with it (no smoke left on the map)", w.smoke === 0, w);
check("…and it's in The Zone, off the map", (await onMap(QUIZ)) === 0 && (await page.locator(`[data-tray-card="${QUIZ}"]`).isVisible()));

// —— All put down (The Zone closes with the last), then Undo: it opens again, the last one flying back ——
for (const id of [SUN, DARK, QUIZ]) if (await page.locator(`[data-tray-card="${id}"]`).count()) await place(id);
const closed = (await page.locator("[data-copy-tray]").count()) === 0;
w = await undoWatch(SHOT && `${SHOT}-reopen.png`);
check("Undo after The Zone closed with the last: it opens, that copy flying back", closed && (await page.locator("[data-copy-tray]").count()) === 1 && w.ids.length >= 1, { closed, w });
check("…not clipped, no smoke left", !w.clipped && w.smoke === 0, w);
check("no page errors", errors.length === 0, errors);

await browser.close();
const bad = results.filter(([, ok]) => !ok);
console.log(`\n${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
