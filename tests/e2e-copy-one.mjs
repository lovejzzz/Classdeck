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
// (FRAMES=dir: the duplicate filmed frame by frame there, to look at.)
let film = null;
if (process.env.FRAMES) { const fs = await import("node:fs"); film = await ctx.newCDPSession(page); let n = 0;
  film.on("Page.screencastFrame", async (f) => { fs.writeFileSync(`${process.env.FRAMES}/f${String(n++).padStart(4, "0")}.jpg`, Buffer.from(f.data, "base64")); await film.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
  await film.send("Page.startScreencast", { format: "jpeg", quality: 85 }); }
await dup();
if (film) await film.send("Page.stopScreencast");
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
check("its tags appear as bubbles with a ring", (await page.$eval(`[data-map-copy="${c1.id}"]`, (e) => getComputedStyle(e).animationName + "|" + getComputedStyle(e, "::after").animationName)) === "tag-bubble|tag-ring" && (await page.$eval(`[data-hold="${c1.id}"]`, (e) => getComputedStyle(e).animationName)) === "tag-bubble");
check("a green Copy tag on it, after its Hold tag", await (async () => {
  const t = await tag().boundingBox(), h = await page.locator(`[data-hold="${c1.id}"]`).boundingBox();
  return !!t && !!h && t.x >= h.x + h.width - 1 && Math.abs(t.y - h.y) < 3;
})());
check("the original has no Copy tag", (await page.locator('[data-map-copy="c-quiz"]').count()) === 0);
await page.reload(); await page.waitForSelector('[data-node="c-quiz"]'); await settle(800);
check("…kept over a reload", await tag().isVisible());
// A long press (the cards wiggle, with buttons at their corners): its tags stay, moved up to the middle of its top
// edge, clear of the buttons.
await press(`[data-node="${c1.id}"] .tree-head`); await settle(700);
{ const box = (sel) => page.locator(sel).first().boundingBox();
  const h = await box(`[data-hold="${c1.id}"]`), c = await box(`[data-map-copy="${c1.id}"]`), n = await box(`[data-node="${c1.id}"]`);
  const btns = await page.locator(`[data-node="${c1.id}"] button`).evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect()).filter((r) => r.width && r.top < r.bottom).map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height })));
  const over = (a, b) => a.x < b.x + b.w && b.x < a.x + a.width && a.y < b.y + b.h && b.y < a.y + a.height;
  const mid = h && c ? (h.x + c.x + c.width) / 2 : NaN;
  check("wiggling: its Hold and Copy tags stay", !!h && !!c, { h, c });
  check("…centred together on its top edge", Math.abs(mid - (n.x + n.width / 2)) < 12 && c.x > h.x + h.width - 1, { mid, centre: n.x + n.width / 2 });
  check("…clear of its buttons", btns.length > 0 && !btns.some((b) => over(h, b) || over(c, b)), btns);
  await page.screenshot({ path: (process.env.SHOT ?? "/dev/null").replace(".png", "-wiggle.png") }).catch(() => {});
  // Stuck on it: frame by frame its tags turn as the card does, and stay at the same place on it.
  const frames = await page.evaluate(async (id) => { const out = []; for (let k = 0; k < 12; k++) { await new Promise((r) => requestAnimationFrame(r));
    const n = document.querySelector(`[data-node="${id}"]`), h = document.querySelector(`[data-hold="${id}"]`);
    const a = n.getBoundingClientRect(), b = h.getBoundingClientRect();
    out.push({ card: getComputedStyle(n).rotate, tag: getComputedStyle(h).rotate, dx: Math.round((b.left - a.left) * 10) / 10, dy: Math.round((b.top - a.top) * 10) / 10 }); } return out; }, c1.id);
  check("…they wiggle with the card, in step (as if stuck on it)", frames.every((f) => f.card === f.tag) && new Set(frames.map((f) => f.card)).size > 3, frames.slice(0, 4));
  const ys = frames.map((f) => f.dy);
  check("…keeping their place on it while it turns", Math.max(...ys) - Math.min(...ys) < 2.5, ys); }
await page.getByRole("button", { name: "Done", exact: true }).click(); await settle(900);
{ const h = await page.locator(`[data-hold="${c1.id}"]`).boundingBox(), n = await page.locator(`[data-node="${c1.id}"]`).boundingBox();
  check("done: back at its top-left corner", Math.abs(h.x - n.x) < 16, { h: h.x, n: n.x }); }
// Dragged: the card under the pointer has its tags on it (Hold, then Copy), not left behind or gone.
{ const n = await page.locator(`[data-node="${c1.id}"] .tree-head`).boundingBox(), a = { x: n.x + n.width / 2, y: n.y + n.height / 2 };
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  for (let k = 1; k <= 12; k++) { await page.mouse.move(a.x + k * 6, a.y + k * 9); await settle(16); }
  await settle(300);
  const tags = await page.$$eval("[data-ghost-tag]", (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { k: e.dataset.ghostTag, x: r.x, y: r.y, w: r.width, text: e.textContent }; }));
  check("dragged: its Hold and Copy tags are on the card under the pointer", tags.map((t) => t.text).join() === "Hold,Copy" && tags[1].x > tags[0].x + tags[0].w - 2, tags);
  await page.screenshot({ path: (process.env.SHOT ?? "/dev/null").replace(".png", "-drag.png") }).catch(() => {});
  for (let k = 11; k >= 0; k--) { await page.mouse.move(a.x + k * 6, a.y + k * 9); await settle(16); }
  await page.mouse.up(); await settle(900); }
// Duplicated on Hold, as it says: opened, its window doesn't count it a card still being made; the map shows its Hold
// tag beside it, with the Copy tag after it.
const sample = () => page.evaluate((id) => { const xs = (window.__copyXs = []); const t0 = performance.now(); const f = () => { const el = document.querySelector(`[data-map-copy="${id}"]`); if (el) xs.push(Math.round(parseFloat(getComputedStyle(el).marginLeft))); if (performance.now() - t0 < 3400) requestAnimationFrame(f); }; requestAnimationFrame(f); }, c1.id);
await page.locator(`[data-node="${c1.id}"] .tree-head`).click(); await settle(1200);
check("window open: its Hold tag shows, the Copy tag after it", (await page.locator(`[data-hold="${c1.id}"]`).isVisible()) && parseFloat(await page.evaluate((id) => getComputedStyle(document.querySelector(`[data-map-copy="${id}"]`)).marginLeft, c1.id)) > 20);
await page.screenshot({ path: process.env.SHOT ?? "/dev/null" }).catch(() => {});
// Dealt: the Hold tag goes, and the Copy tag slides into its place (eased, several steps, not a jump).
await page.evaluate((id) => { const os = (window.__ops = []); const t0 = performance.now(); const f = () => { const n = document.querySelector(`[data-node="${id}"]`); if (n) os.push(Math.round(parseFloat(getComputedStyle(n).opacity) * 100) / 100); if (performance.now() - t0 < 2400) requestAnimationFrame(f); }; requestAnimationFrame(f); }, c1.id);
// (And its Hold tag, frame by frame: struck out, flipped over to Dealt, then stars twinkle up out of it as it fades.)
await page.evaluate((id) => { const hs = (window.__hold = []); const t0 = performance.now(); const f = () => { const h = document.querySelector(`[data-hold="${id}"]`);
  const w = h?.querySelector(".tr-word"), fl = h?.querySelector(".tr-flip");
  hs.push({ t: Math.round(performance.now() - t0), on: !!h, to: h?.dataset.retiring ?? "", strike: w ? new DOMMatrix(getComputedStyle(w, "::after").transform).a : 0, flip: fl ? new DOMMatrix(getComputedStyle(fl).transform).d : 1, op: fl ? parseFloat(getComputedStyle(h.querySelector(".tr-back")).opacity) : 0, stars: h ? Math.max(0, ...[...h.querySelectorAll(".tr-star")].map((x) => parseFloat(getComputedStyle(x).opacity))) : 0 });
  if (performance.now() - t0 < 3400) requestAnimationFrame(f); }; requestAnimationFrame(f); }, c1.id);
// (DEAL_FRAMES=dir: the deal filmed frame by frame there, with each frame's time.)
let dealFilm = null; const dealTimes = [];
if (process.env.DEAL_FRAMES) { const fs = await import("node:fs"); dealFilm = await ctx.newCDPSession(page); let n = 0;
  dealFilm.on("Page.screencastFrame", async (f) => { fs.writeFileSync(`${process.env.DEAL_FRAMES}/f${String(n++).padStart(5, "0")}.jpg`, Buffer.from(f.data, "base64")); dealTimes.push(f.metadata.timestamp); await dealFilm.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
  await dealFilm.send("Page.startScreencast", { format: "jpeg", quality: 90 }); await settle(500); }
await page.evaluate(() => { window.__ghosts = 0; new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.classList?.contains("tag-smoke")) window.__ghosts++; }).observe(document.body, { childList: true, subtree: true }); });
await sample(); await page.locator("[data-card-update]").click(); await settle(3600);
check("…its tags are never taken off and put back on the way (no smoke copy of one left behind)", (await page.evaluate(() => window.__ghosts)) === 0, await page.evaluate(() => window.__ghosts));
if (dealFilm) { await dealFilm.send("Page.stopScreencast"); (await import("node:fs")).writeFileSync(`${process.env.DEAL_FRAMES}/ts.json`, JSON.stringify(dealTimes)); }
{ const hs = await page.evaluate(() => window.__hold);
  const struck = hs.find((x) => x.to === "Dealt" && x.strike > 0.95), flipped = hs.find((x) => x.to === "Dealt" && x.flip < -0.95), sparkle = hs.find((x) => x.to === "Dealt" && x.stars > 0.6), faded = hs.find((x) => x.to === "Dealt" && x.op < 0.2);
  check("dealt: its Hold tag is struck out, flips over to Dealt, then stars twinkle out of it as it fades", !!struck && !!flipped && !!sparkle && !!faded && struck.t <= flipped.t && flipped.t < sparkle.t && !hs.at(-1).on, { struck: struck?.t, flipped: flipped?.t, sparkle: sparkle?.t, faded: faded?.t, last: hs.at(-1) });
  check("…nothing left behind on the map after it (no smoke, no stars)", (await page.locator(".tag-smoke, .tr-star").count()) === 0); }
{ const os = await page.evaluate(() => window.__ops), mid = new Set(os.filter((o) => o > 0.52 && o < 0.98));
  const half = os[Math.round(os.length * 1.05 / 2.4)] ?? 1; // about 1.05 s in (it's sampled for 2.4 s)
  check("dealt: the card fills in softly from see-through, together with its tag going (still filling in at 1 s)", os[0] <= 0.55 && os.at(-1) === 1 && mid.size >= 12 && half > 0.55 && half < 0.95, { n: os.length, mid: mid.size, half }); }
check("dealt: the Hold tag is gone", (await page.locator(`[data-hold="${c1.id}"]`).count()) === 0);
{ const xs = await page.evaluate(() => window.__copyXs);
  check("…the Copy tag slides into its place (eased, several steps)", xs[0] > 20 && xs.at(-1) === 0 && new Set(xs.filter((x) => x > 0 && x < xs[0])).size >= 3, { xs: [...new Set(xs)] }); }
await page.goto(`${B}/teach/${cid}?card=${c1.id}`); await settle(1200);
await page.getByRole("tab", { name: "Answers", exact: true }).first().click(); await settle(600);
await page.locator("[data-question]").first().fill("What does a plant need most?"); await settle(400);
await page.keyboard.press("Escape"); await settle(900);
check("changed: its Copy tag flips over to Edited", (await page.locator(`[data-map-copy="${c1.id}"][data-retiring="Edited"]`).count()) === 1);
await settle(2600);
check("…then it's gone", (await tag().count()) === 0);
s = await T.get(`/api/course/${cid}`);
check("…for good (the server dropped its mark)", !copyOf(s)?.copied && copyOf(s)?.questions?.[0]?.text === "What does a plant need most?", copyOf(s));
check("no page errors", errors.length === 0, errors);
await browser.close();
const bad = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
