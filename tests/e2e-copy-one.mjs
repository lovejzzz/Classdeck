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
  // (Watched frame by frame from the press: when its tags first show, and whether the copy is still moving then.)
  await page.evaluate(() => { const seen = (window.__tags = []); const t0 = performance.now(); const f = () => {
    const hold = [...document.querySelectorAll("[data-hold]")].find((e) => e.dataset.hold !== "c-quiz"), copy = document.querySelector("[data-map-copy]");
    // (The copy coming out: a card on the map moving under a scripted animation, not a CSS one.)
    const moving = [...document.querySelectorAll("[data-node]")].some((n) => n.dataset.node !== "c-quiz" && n.getAnimations().some((a) => a.playState === "running" && !(a instanceof CSSAnimation) && !(a instanceof CSSTransition)));
    seen.push({ t: Math.round(performance.now() - t0), hold: !!hold, copy: !!copy, moving });
    if (performance.now() - t0 < 2200) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await page.getByRole("button", { name: /Just this card/ }).click();
  await settle(2400);
};
const copyOf = (st) => [...(st.held ?? []).flatMap((h) => Object.values(h.cards ?? {}).map((c) => c.now)), ...st.course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules))].find((m) => m && m.id !== "c-quiz" && m.title === "What do plants need?");
await dup();
s = await T.get(`/api/course/${cid}`);
const c1 = copyOf(s);
{ const seen = await page.evaluate(() => window.__tags), first = seen.find((x) => x.hold || x.copy);
  const lastMove = seen.filter((x) => x.moving).at(-1)?.t ?? -1;
  check("its tags wait for the copy to come out and land, then pop up", !!first && lastMove > 0 && first.t > lastMove, { first: first?.t, lastMove }); }
check("map: Just this card makes a copy", !!c1, s.held);
check("…with no lines to the cards the original deals", c1 && !(c1.questions?.[0]?.next ?? []).some(Boolean), c1?.questions);
const orig = s.course.weeks[0].lessons[0].modules.find((m) => m.id === "c-quiz");
check("…the original keeps its lines", orig.questions[0].next.join() === "c-sun,c-dark");
await page.screenshot({ path: process.env.SHOT ?? "/dev/null" }).catch(() => {});
// The Copy tag: its name kept (no "(copy)"), a green Copy tag after its Hold tag; kept over a reload; gone, for good,
// once it's changed.
check("its name is the card's own (no “(copy)”), marked a copy", c1?.title === "What do plants need?" && !!c1?.copied);
const tag = () => page.locator(`[data-map-copy="${c1.id}"]`);
check("a green Copy tag on it, after its Hold tag", await (async () => {
  const t = await tag().boundingBox(), h = await page.locator(`[data-hold="${c1.id}"]`).boundingBox();
  return !!t && !!h && t.x >= h.x + h.width - 1 && Math.abs(t.y - h.y) < 3;
})());
check("the original has no Copy tag", (await page.locator('[data-map-copy="c-quiz"]').count()) === 0);
await page.reload(); await page.waitForSelector('[data-node="c-quiz"]'); await settle(800);
check("…kept over a reload", await tag().isVisible());
// Duplicated on Hold, as it says: opened, its window doesn't count it a card still being made; the map shows its Hold
// tag beside it, with the Copy tag after it.
const sample = () => page.evaluate((id) => { const xs = (window.__copyXs = []); const t0 = performance.now(); const f = () => { const el = document.querySelector(`[data-map-copy="${id}"]`); if (el) xs.push(Math.round(parseFloat(getComputedStyle(el).marginLeft))); if (performance.now() - t0 < 1800) requestAnimationFrame(f); }; requestAnimationFrame(f); }, c1.id);
await page.locator(`[data-node="${c1.id}"] .tree-head`).click(); await settle(1200);
check("window open: its Hold tag shows, the Copy tag after it", (await page.locator(`[data-hold="${c1.id}"]`).isVisible()) && parseFloat(await page.evaluate((id) => getComputedStyle(document.querySelector(`[data-map-copy="${id}"]`)).marginLeft, c1.id)) > 20);
await page.screenshot({ path: process.env.SHOT ?? "/dev/null" }).catch(() => {});
// Dealt: the Hold tag goes, and the Copy tag slides into its place (eased, several steps, not a jump).
await sample(); await page.locator("[data-card-update]").click(); await settle(2500);
check("dealt: the Hold tag is gone", (await page.locator(`[data-hold="${c1.id}"]`).count()) === 0);
{ const xs = await page.evaluate(() => window.__copyXs);
  check("…the Copy tag slides into its place (eased, several steps)", xs[0] > 20 && xs.at(-1) === 0 && new Set(xs.filter((x) => x > 0 && x < xs[0])).size >= 3, { xs: [...new Set(xs)] }); }
await page.goto(`${B}/teach/${cid}?card=${c1.id}`); await settle(1200);
await page.getByRole("tab", { name: "Answers", exact: true }).first().click(); await settle(600);
await page.locator("[data-question]").first().fill("What does a plant need most?"); await settle(400);
await page.keyboard.press("Escape"); await settle(1500);
check("changed: the Copy tag is gone", (await tag().count()) === 0);
s = await T.get(`/api/course/${cid}`);
check("…for good (the server dropped its mark)", !copyOf(s)?.copied && copyOf(s)?.questions?.[0]?.text === "What does a plant need most?", copyOf(s));
check("no page errors", errors.length === 0, errors);
await browser.close();
const bad = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
