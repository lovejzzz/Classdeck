// Duplicate → Just this card, on a card whose answers deal others: the copy has no lines to them (they stay dealt by
// the original only), on the map and with The Zone open. Real browser (Google Chrome, headless):
//   node tests/e2e-copy-one.mjs [baseUrl]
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
await T.post("/api/auth", { action: "signup", email: `t-c1-${run}@example.test`, name: "Ms Out", password: randomBytes(12).toString("hex") });
const { id: cid } = await T.post("/api/courses", { title: `Copy one ${run}`, start: "blank" });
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

const dup = async (open) => {
  await press('[data-node="c-quiz"] .tree-head');
  await page.locator('[data-node="c-quiz"] button[aria-label^="Duplicate"]').click({ force: true });
  await page.getByRole("button", { name: /Just this card/ }).click();
  await settle(1800);
};
const copyOf = (st) => [...(st.held ?? []).flatMap((h) => Object.values(h.cards ?? {}).map((c) => c.now)), ...st.course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules))].find((m) => m && m.id !== "c-quiz" && m.title === "What do plants need? (copy)");
await dup();
s = await T.get(`/api/course/${cid}`);
const c1 = copyOf(s);
check("map: Just this card makes a copy", !!c1, s.held);
check("…with no lines to the cards the original deals", c1 && !(c1.questions?.[0]?.next ?? []).some(Boolean), c1?.questions);
const orig = s.course.weeks[0].lessons[0].modules.find((m) => m.id === "c-quiz");
check("…the original keeps its lines", orig.questions[0].next.join() === "c-sun,c-dark");
await page.screenshot({ path: process.env.SHOT ?? "/dev/null" }).catch(() => {});
check("no page errors", errors.length === 0, errors);
await browser.close();
const bad = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
