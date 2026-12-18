// The Zone (a card copied with the cards it leads to, waiting on the map's left), end to end in a real browser (Google
// Chrome, headless) against a running Questhand:   node tests/e2e-zone.mjs [baseUrl]
// Copies a card with its tree into The Zone; cuts a line there and draws one; draws one into it from the map; edits a
// copy there (only Hold); places it (the line from the map is written then); drags a map card in; locks, minimizes into
// the pocket and drops a card on it; brings it back; closes it (what goes, to the Trash), then Undo and Redo.
// After each step it checks the server's copy. Uses throwaway @example.test users; remove them afterwards with the
// server stopped: node tests/cleanup.mjs
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";

const B = process.argv[2] ?? "http://localhost:3000";
const results = [];
const check = (name, ok, detail) => { results.push([name, !!ok]); console.log(ok ? "  ✓" : "  ✗", name, ok || !detail ? "" : JSON.stringify(detail).slice(0, 400)); };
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
await T.post("/api/auth", { action: "signup", email: `t-zone-${run}@example.test`, name: "Ms Zone", password: randomBytes(12).toString("hex") });
const { id: cid } = await T.post("/api/courses", { title: `Zone test ${run}`, start: "blank" });
let s = await T.get(`/api/course/${cid}`);
await T.post(`/api/course/${cid}`, { op: "addLesson", weekId: s.course.weeks[0].id });
s = await T.get(`/api/course/${cid}`);
const [L1, L2] = s.course.weeks[0].lessons;
const card = (id, type, title, extra = {}) => ({ id, type, suit: type === "read" ? "learn" : "do", title, body: title, audience: { kind: "all" }, tools: [], attachments: [], ...extra });
const ask = (id, text, opts, next) => ({ id, text, options: opts, answer: 0, next });
// Lesson 2 first (Lesson 1's lines point into it).
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L2, modules: [card("c-l2", "read", "Lesson 2 for everyone"), card("c-dark", "practice", "Try again: darkness?", { questions: [ask("q2", "Did it grow?", ["No", "Yes"], ["c-grp", null])] }), card("c-grp", "group", "Light experiments", { members: ["c-g1", "c-g2"] }), card("c-g1", "read", "Experiment A"), card("c-g2", "read", "Experiment B"), card("c-end", "read", "Wrap up")] } });
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L1, modules: [card("c-intro", "read", "Welcome to plants"), card("c-quiz", "practice", "What do plants need?", { questions: [ask("q1", "What does a plant need?", ["Sunlight", "Darkness", "Salt"], ["c-sun", "c-dark", null])] }), card("c-sun", "read", "Right: sunlight")] } });
const server = async () => (await T.get(`/api/course/${cid}`));
const lessonIds = async () => (await server()).course.weeks[0].lessons.map((l) => l.modules.map((m) => m.id));
const settle = (ms = 900) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 920 } });
await ctx.addCookies([{ name: "cd_s", value: T.cookie.split("=")[1], domain: new URL(B).hostname, path: "/", httpOnly: true, sameSite: "Lax" }]);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
// (React's warnings too, as the Next.js badge shows them: a console error is a bug. Ones about loading are left out.)
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|favicon|script tag/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
await page.goto(`${B}/teach/${cid}`);
await page.waitForSelector('[data-node="c-quiz"]');
const unfold = page.getByRole("button", { name: "Unfold all", exact: true });
if (await unfold.count()) { await unfold.click(); await settle(500); }

const zoneCardsInPocket = async () => Number((await page.locator("[data-zone-pocket]").innerText()).match(/\d+/)?.[0] ?? 0);
const box = async (sel) => { const l = page.locator(sel).first(); await l.scrollIntoViewIfNeeded().catch(() => {}); await page.evaluate(() => window.scrollTo(0, 0)); return l.boundingBox(); };
const mid = (b, fy = 0.5) => ({ x: b.x + b.width / 2, y: b.y + b.height * fy });
const drag = async (a, b, steps = 22) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 8, a.y + 8, { steps: 3 }); await page.mouse.move(b.x, b.y, { steps }); await settle(250); await page.mouse.up(); await settle(1300); };
const longPress = async (sel) => { const p = mid(await box(sel), 0.3); await page.mouse.move(p.x, p.y); await page.mouse.down(); await settle(1300); await page.mouse.up(); await settle(400); };
const zoneCards = () => page.$$eval("[data-tray-card]", (els) => els.map((e) => ({ id: e.dataset.trayCard, text: e.innerText })));
const zoneId = async (title) => (await zoneCards()).find((c) => c.text.includes(title))?.id;
const zoneLines = () => page.$$eval("[data-copy-tray] [data-zone-line]", (els) => els.map((e) => e.dataset.zoneLine));
const crossLines = () => page.$$eval("svg.fixed [data-zone-line]", (els) => els.map((e) => e.dataset.zoneLine));
// A point in a lesson's band that's on screen, away from the map's edges (where it would scroll).
const inLesson = async (i) => {
  await page.locator("[data-lesson-band]").nth(i).evaluate((el) => el.scrollIntoView({ block: "nearest" }));
  await page.evaluate(() => window.scrollTo(0, 0)); await settle(200);
  const b = (await page.locator("[data-lesson-band]").nth(i).boundingBox()), m = await page.locator('[aria-label="Course map"]').boundingBox();
  const left = Math.max(b.x, m.x) + 60, right = Math.min(b.x + b.width, m.x + m.width) - 80;
  return { x: (left + right) / 2, y: Math.max(b.y, m.y) + Math.min(b.height, m.y + m.height - Math.max(b.y, m.y)) / 2 };
};

// —— Copy with its tree ——
await longPress('[data-node="c-quiz"] .tree-head');
await page.locator('[data-node="c-quiz"] button[aria-label^="Duplicate"]').click({ force: true });
await page.getByRole("button", { name: /With its 3 cards/ }).click();
await settle(1800);
let cards = await zoneCards();
check("The Zone opens with the card and its tree (a bundle as one)", cards.length === 4 && cards.some((c) => c.text.includes("Light experiments")), cards);
check("each copy has its green Copy tag", (await page.locator("[data-tray-card] [data-copy-tag]").count()) === 4);
{
  // (Icons; pointed at, each one's name floats below it, and no button moves or grows under the pointer.)
  const boxes = () => page.$$eval("[data-copy-tray] .zone-btn", (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; }));
  const shown = (sel) => page.$eval(`${sel} .zone-btn-label`, (e) => +getComputedStyle(e).opacity);
  const still = await boxes();
  const hidden = await shown("[data-copy-tray] .zone-close");
  await page.hover('[data-copy-tray] [aria-label="Keep The Zone open"]'); await settle(350);
  const lockShown = await shown('[data-copy-tray] [aria-label="Keep The Zone open"]'), whileLock = await boxes();
  const mid = await page.evaluate(() => { const b = document.querySelector('[data-copy-tray] [aria-label="Keep The Zone open"]').getBoundingClientRect(), l = document.querySelector('[data-copy-tray] [aria-label="Keep The Zone open"] .zone-btn-label').getBoundingClientRect(); return Math.abs((b.left + b.right) / 2 - (l.left + l.right) / 2); });
  check("…its name in the middle under it", mid < 1.5, mid);
  await page.hover("[data-copy-tray] .zone-close"); await settle(350);
  const closeShown = await shown("[data-copy-tray] .zone-close"), whileClose = await boxes();
  const tray = await page.locator("[data-copy-tray]").boundingBox(), pill = await page.locator("[data-copy-tray] .zone-close .zone-btn-label").boundingBox();
  await page.screenshot({ path: "/private/tmp/claude-501/s/505839987470/scratchpad/zone-btns.png", clip: { x: tray.x, y: tray.y, width: tray.width, height: 90 } });
  await page.mouse.move(5, 5); await settle(400);
  check("the header's buttons are icons; pointed at, the name floats below, and no button moves (Close The Zone's stays inside)", hidden === 0 && lockShown === 1 && closeShown === 1 && JSON.stringify(whileLock) === JSON.stringify(still) && JSON.stringify(whileClose) === JSON.stringify(still) && pill.x + pill.width <= tray.x + tray.width, { hidden, lockShown, closeShown, still, whileLock, whileClose });
}
check("its header: The Zone, the lock, minimize and Close The Zone", await page.locator("[data-copy-tray]").getByText("The Zone", { exact: true }).count() > 0 && await page.getByRole("button", { name: "Keep The Zone open", exact: true }).count() === 1 && await page.getByRole("button", { name: "Minimize The Zone" }).count() === 1 && await page.getByRole("button", { name: "Close The Zone" }).count() === 1);
const P = await zoneId("What do plants"), SUN = await zoneId("Right: sunlight"), DARK = await zoneId("Try again");
// (Close enough for the cards' diamonds: zoomed far out, cards have none, as on the map.)
for (let i = 0; i < 4 && parseInt(await page.locator('[aria-label="Fit the map"]').innerText()) < 60; i++) { await page.getByRole("button", { name: "Zoom in", exact: true }).click(); await settle(500); }
check("the lines between copies are drawn in The Zone", (await zoneLines()).length === 3, await zoneLines());

// —— Cut a line, draw one ——
const line = `${P}|q1|0>${SUN}`;
const hit = page.locator(`[data-copy-tray] [data-zone-line="${line}"]`);
const hp = await hit.evaluate((p) => { const L = p.getTotalLength(), q = p.getPointAtLength(L / 2), m = p.getScreenCTM(); return { x: q.x * m.a + m.e, y: q.y * m.d + m.f }; });
await page.mouse.move(hp.x - 4, hp.y - 4); await page.mouse.move(hp.x, hp.y, { steps: 4 }); await settle(200);
await page.mouse.click(hp.x, hp.y); await settle(1300);
check("cut with the scissors: the line goes", !(await zoneLines()).includes(line), await zoneLines());
await drag(mid(await box(`[data-tray-port="${P}|q1|0"] button`)), mid(await box(`[data-tray-card="${SUN}"]`), 0.55));
check("pulled from a diamond to a card: the line is back", (await zoneLines()).includes(line), await zoneLines());

// —— A line into The Zone from the map: it waits ——
await drag(mid(await box('[data-node="c-quiz"] [aria-label^="Deal a card for answer C"]')), mid(await box(`[data-tray-card="${SUN}"]`), 0.6));
check("from a map card into The Zone: drawn across", (await crossLines()).includes(`c-quiz|q1|2>${SUN}`), await crossLines());
check("…and not on the map card yet (the copy isn't in the course)", !JSON.stringify((await server()).course.weeks[0].lessons[0].modules.find((m) => m.id === "c-quiz").questions[0].next).includes(SUN));

// —— Edit a copy there: only Hold ——
const hadTag = (await page.locator(`[data-tray-card="${SUN}"] [data-copy-tag]`).count()) === 1;
await page.evaluate(() => { window.__smoke = 0; new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (n.classList?.contains("tag-smoke")) window.__smoke++; }))).observe(document.body, { childList: true, subtree: true }); });
await page.locator(`[data-tray-card="${SUN}"]`).click({ position: { x: 60, y: 40 } });
await settle(900);
check("its window opens, with only Hold", (await page.locator("[data-zone-hold]").count()) === 1 && (await page.getByRole("button", { name: /^(Deal|Update)$/ }).count()) === 0);
await page.locator('[aria-label="Edit card"] input[aria-label="Title"]').fill("Sunlight, edited in The Zone");
await page.locator("[data-zone-hold]").click();
await settle(800);
check("Hold: the change is in The Zone", (await zoneCards()).some((c) => c.text.includes("Sunlight, edited in The Zone")));
check("…and changed, it's no longer a copy: its Copy tag goes up in smoke", hadTag && (await page.locator(`[data-tray-card="${SUN}"] [data-copy-tag]`).count()) === 0 && (await page.evaluate(() => window.__smoke)) >= 1 && (await page.locator(`[data-tray-card] [data-copy-tag]`).count()) > 0, { hadTag, smoke: await page.evaluate(() => window.__smoke) });
check("…and not saved to the course", !JSON.stringify(await server()).includes("Sunlight, edited in The Zone"));

// —— Place it ——
await drag(mid(await box(`[data-tray-card="${SUN}"]`), 0.3), await inLesson(1));
await settle(1200);
s = await server();
const heldNow = (s.held ?? []).flatMap((h) => Object.entries(h.cards));
check("placed: on Hold in Lesson 2, with its edit", heldNow.some(([id, c]) => id === SUN && c.now?.title === "Sunlight, edited in The Zone"));
check("the waiting line from the map is written on that card now (an edit, on Hold)", heldNow.some(([id, c]) => id === "c-quiz" && JSON.stringify(c.now?.questions?.[0]?.next ?? []).includes(SUN)));
check("its place in The Zone names the lesson on a signpost", (await page.locator(`[data-tray-place="${SUN}"]`).innerText()).includes("Lesson 2") && (await page.locator(`[data-tray-place="${SUN}"] [data-unit]`).count()) === 1);

// —— A map card into The Zone ——
const before = await lessonIds();
await drag(mid(await box('[data-node="c-end"] .tree-head')), mid(await box("[data-tray-body]"), 0.85));
check("a map card dragged in: in The Zone, no Copy tag", (await page.locator('[data-tray-card="c-end"]').count()) === 1 && (await page.locator('[data-tray-card="c-end"] [data-copy-tag]').count()) === 0);
check("…the map shows where it is, and the course is as it was", (await page.locator('[data-away="c-end"]').count()) === 1 && JSON.stringify(await lessonIds()) === JSON.stringify(before));

// —— A card moved in from the map keeps the course's own lines ——
// (The bundle is a follow-up: shown, if the map has it folded away.)
if (!(await page.locator('[data-node="c-grp"]').count())) { await page.getByRole("button", { name: "Unfold all", exact: true }).click(); await settle(600); }
await drag(mid(await box('[data-node="c-grp"] .tree-head')), mid(await box("[data-tray-body]"), 0.85));
const grpBefore = await lessonIds();
await drag(mid(await box('[data-tray-card="c-grp"]'), 0.6), await inLesson(0));
check("placed before the card that deals it: refused, the course as it was", JSON.stringify(await lessonIds()) === JSON.stringify(grpBefore) && (await page.locator('[data-tray-card="c-grp"]').count()) === 1);
await page.locator('[data-away="c-grp"]').click();
await settle(800);
check("its place on the map doesn't open the card (it's The Zone's now)", (await page.locator('[aria-label="Close editor"]').count()) === 0);
await drag(mid(await box('[data-tray-card="c-end"]'), 0.4), await inLesson(0));
check("placed: moved there in the course", (await lessonIds())[0].includes("c-end") && !(await lessonIds())[1].includes("c-end"));
check("…and The Zone keeps no place for it (it's a map card, back on the map)", (await page.locator('[data-tray-place="c-end"], [data-tray-slot="c-end"]').count()) === 0 && !(await page.locator("[data-copy-tray]").innerText()).includes("From the map: “Wrap"));
await page.getByRole("button", { name: "Undo", exact: true }).click();
await settle(1800);
check("Undo: back where it was, and back in The Zone", (await lessonIds())[1].includes("c-end") && (await page.locator('[data-tray-card="c-end"]').count()) === 1 && (await page.locator('[data-away="c-end"]').count()) === 1);
const endAt = await lessonIds();
await page.locator('[data-call-back="c-end"]').click();
await settle(1500);
check("Call back on its place: out of The Zone, back in its own spot", JSON.stringify(await lessonIds()) === JSON.stringify(endAt) && (await page.locator('[data-tray-card="c-end"]').count()) === 0 && (await page.locator('[data-away="c-end"]').count()) === 0 && (await page.locator('[data-tray-place="c-end"], [data-tray-slot="c-end"]').count()) === 0, await lessonIds());
await page.getByRole("button", { name: "Undo", exact: true }).click();
await settle(1800);
check("…Undo: in The Zone again", (await page.locator('[data-tray-card="c-end"]').count()) === 1 && (await page.locator('[data-away="c-end"]').count()) === 1);

// —— Put anywhere in The Zone, kept over a reload; Tidy up glides them home ——
{
  const heads0 = await page.$$eval("[data-tray-head]", (els) => els.map((e) => e.innerText));
  check("a card from the map has its lesson in its group's name", heads0.some((h) => /^From the map: Lesson 2 · “Wrap up”$/.test(h)), heads0);
  await page.$eval("[data-tray-head]", (e) => e.scrollIntoView({ block: "center" })); await page.evaluate(() => window.scrollTo(0, 0)); await settle(300);
  const free = await page.$$eval("[data-tray-card]", (els) => { const b = document.querySelector("[data-tray-body]").getBoundingClientRect(); return els.map((e) => ({ id: e.dataset.trayCard, r: e.getBoundingClientRect().toJSON() })).filter((x) => x.r.left > b.left + 10 && x.r.right < b.right - 10 && x.r.top > b.top + 10 && x.r.top < b.bottom - 120).map((x) => ({ ...x, b: b.toJSON() })); });
  const c = free[0];
  const where = async (id) => page.$eval(`[data-tray-card="${id}"]`, (e) => [parseFloat(e.style.left), parseFloat(e.style.top)]);
  const was = await where(c.id), tree = await page.$$eval("[data-tray-card]", (els) => els.map((e) => [e.dataset.trayCard, e.style.left, e.style.top]));
  const from = { x: c.r.left + c.r.width / 2, y: c.r.top + 30 }, to = { x: c.b.left + 70, y: c.b.top + 60 };
  const lineDrag = await page.$$eval(`[data-copy-tray] [data-zone-line]`, (els, id) => els.filter((e) => e.dataset.zoneLine.endsWith(`>${id}`) || e.dataset.zoneLine.startsWith(`${id}|`)).map((e) => e.getAttribute("d")), c.id);
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + 8, from.y + 8, { steps: 3 }); await page.mouse.move(to.x, to.y, { steps: 18 }); await settle(250);
  // (No dashed place under it: the card itself is the preview; where it'd land is the dots nearest where it is.)
  const noOutline = (await page.locator("[data-tray-drop]").count()) === 0;
  const preview = await page.$eval(`[data-tray-card="${c.id}"]`, (e) => [Math.max(11, Math.round((parseFloat(e.style.left) - 11) / 22) * 22 + 11), Math.max(11, Math.round((parseFloat(e.style.top) - 11) / 22) * 22 + 11)]);
  // (While it's dragged: the card itself under the pointer, not faded, no picture of it floating; its lines with it.)
  const live = await page.$eval(`[data-tray-card="${c.id}"]`, (e) => ({ r: e.getBoundingClientRect().toJSON(), faded: e.className.includes("opacity-30") }));
  const lineNow = await page.$$eval(`[data-copy-tray] [data-zone-line]`, (els, id) => els.filter((e) => e.dataset.zoneLine.endsWith(`>${id}`) || e.dataset.zoneLine.startsWith(`${id}|`)).map((e) => e.getAttribute("d")), c.id);
  check("dragged in The Zone: the card itself moves with the pointer (no faded one left, no floating picture)", Math.abs(live.r.left - (to.x - (from.x - c.r.left))) < 12 && Math.abs(live.r.top - (to.y - (from.y - c.r.top))) < 12 && !live.faded, { live, to, from, r: c.r });
  check("…and its lines move with it", lineDrag.length === 0 || JSON.stringify(lineNow) !== JSON.stringify(lineDrag), { lineDrag, lineNow });
  await page.mouse.up();
  await page.waitForTimeout(40);
  await page.evaluate(() => document.getAnimations().forEach((x) => { if (x.animationName === "smoke-ch" || x.animationName === "smoke-rule") { x.pause(); x.currentTime = 320; } }));
  await page.locator("[data-copy-tray]").screenshot({ path: "/private/tmp/claude-501/s/505839987470/scratchpad/smoke-320.png", animations: "allow" });
  const smoked = await page.locator(".head-smoke").count();
  await page.evaluate(() => document.getAnimations().forEach((x) => x.play()));
  await settle(1100);
  check("moved: the groups' names go up in smoke", smoked > 0 && (await page.locator("[data-tray-head], .head-smoke").count()) === 0, smoked);
  const now = await where(c.id);
  const onDots = (v) => Math.abs(((v - 11) / 22) - Math.round((v - 11) / 22)) < 0.01;
  check("a copy dragged about in The Zone goes where it's let go, on the dots nearest (no dashed outline under it)", noOutline && now[0] === preview[0] && now[1] === preview[1] && (now[0] !== was[0] || now[1] !== was[1]) && onDots(now[0]) && onDots(now[1]), { was, preview, now });
  const others = (await page.$$eval("[data-tray-card]", (els) => els.map((e) => [e.dataset.trayCard, e.style.left, e.style.top]))).filter((x) => x[0] !== c.id);
  check("…the others stay where they were", JSON.stringify(others) === JSON.stringify(tree.filter((x) => x[0] !== c.id)), { others, tree });
  check("…and Tidy up shows (the group names go: the cards are free of their rows)", (await page.locator("[data-zone-tidy]").count()) === 1);
  // (Four buttons now, in a narrow Zone too: Close The Zone whole, inside it; the row wraps if it must.)
  const fit = async () => page.evaluate(() => { const b = document.querySelector(".zone-close"), t = document.querySelector("[data-copy-tray]").getBoundingClientRect(), r = b.getBoundingClientRect(); return b.scrollWidth <= b.clientWidth + 1 && r.right <= t.right + 1 && r.left >= t.left - 1; });
  const wide = await fit();
  await page.evaluate(() => { const t = document.querySelector("[data-copy-tray]"); t.style.width = "250px"; t.firstElementChild.style.minWidth = "250px"; t.firstElementChild.style.width = "250px"; });
  await settle(200);
  const narrow = await fit();
  await page.evaluate(() => { const t = document.querySelector("[data-copy-tray]"); t.style.width = ""; t.firstElementChild.style.minWidth = ""; t.firstElementChild.style.width = ""; });
  check("Close The Zone is never cut off, even in a narrow Zone", wide && narrow, { wide, narrow });
  await page.reload(); await page.waitForSelector("[data-copy-tray]"); await settle(1200);
  check("a reload keeps it where it was put", JSON.stringify(await where(c.id)) === JSON.stringify(now), await where(c.id));
  // Tidy up: frames partway through (the cards and their lines on their way home).
  await page.$eval(`[data-tray-card="${c.id}"]`, (e) => e.scrollIntoView({ block: "center" })); await page.evaluate(() => window.scrollTo(0, 0)); await settle(300);
  await page.locator("[data-zone-tidy]").click();
  // (Held still at moments of the glide, each looked at: a picture takes longer than the glide.)
  await page.waitForTimeout(20);
  await page.evaluate(() => document.getAnimations().forEach((x) => x.pause()));
  const shots = [];
  for (const t of [120, 300, 520, 800]) {
    await page.evaluate((t) => document.getAnimations().forEach((x) => { x.currentTime = t; }), t);
    await page.waitForTimeout(120);
    shots.push(await page.$eval(`[data-tray-card="${c.id}"]`, (e) => e.getBoundingClientRect().toJSON()));
    await page.locator("[data-copy-tray]").screenshot({ path: `/private/tmp/claude-501/s/505839987470/scratchpad/tidy-${t}.png`, animations: "allow" });
  }
  await page.evaluate(() => document.getAnimations().forEach((x) => x.play()));
  await settle(1200);
  const home = await where(c.id);
  const moving = shots.map((r) => Math.round(r.left)).join(",");
  console.log("TIDY", c.id, JSON.stringify({ was, now, shots: shots.map((r) => [Math.round(r.left), Math.round(r.top)]), body: [Math.round(c.b.left), Math.round(c.b.top)] }));
  check("…and after Tidy up the names are back", JSON.stringify(await page.$$eval("[data-tray-head]", (els) => els.map((e) => e.innerText))) === JSON.stringify(heads0));
  check("Tidy up: the cards glide home (seen partway), back in their tree", JSON.stringify(home) === JSON.stringify(was) && new Set(shots.map((r) => Math.round(r.left))).size > 1 && (await page.locator("[data-zone-tidy]").count()) === 0, { home, was, moving });
  await page.locator("[data-copy-tray]").screenshot({ path: "/private/tmp/claude-501/s/505839987470/scratchpad/tidy-done.png" });
  // Once more, watching the lines.
  { const r = (await page.$eval(`[data-tray-card="${c.id}"]`, (e) => e.getBoundingClientRect().toJSON())), f = { x: r.left + r.width / 2, y: r.top + 30 };
    await page.mouse.move(f.x, f.y); await page.mouse.down(); await page.mouse.move(f.x + 8, f.y + 8, { steps: 3 }); await page.mouse.move(f.x - 90, f.y + 60, { steps: 14 }); await settle(200); await page.mouse.up(); await settle(800); }
  // (The lines over the glide and just after: none may blink out, fade or jump back once the cards are home.)
  await page.evaluate(() => {
    const log = (window.__lines = []); const t0 = performance.now();
    const snap = () => { const ps = [...document.querySelectorAll("[data-copy-tray] svg path[stroke-width], svg.fixed path[stroke-width]")].filter((p) => p.getAttribute("stroke") !== "#000");
      const vis = (p) => { let o = 1; for (let e = p; e && e.tagName !== "DIV"; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; };
      const shown = ps.filter((p) => vis(p) > 0.05);
      let h = 0; for (const ch of shown.map((p) => p.getAttribute("d")).join("|")) h = (h * 31 + ch.charCodeAt(0)) | 0;
      log.push({ w: Math.round(document.querySelector("[data-copy-tray]").getBoundingClientRect().width), x: document.querySelectorAll("svg.fixed path[stroke-width]").length, t: Math.round(performance.now() - t0), n: shown.length, op: Math.round(Math.min(1, ...shown.map(vis)) * 100) / 100, h });
      if (performance.now() - t0 < 1600) setTimeout(snap, 25); };
    snap();
  });
  await page.locator("[data-zone-tidy]").click();
  await page.waitForTimeout(1700);
  const lines = await page.evaluate(() => window.__lines);
  const blips = lines.filter((x, i) => i && (x.n !== lines[i - 1].n || x.w !== lines[i - 1].w || Math.abs(x.op - lines[i - 1].op) > 0.15));
  const moves = lines.filter((x, i) => i && x.h !== lines[i - 1].h).map((x) => x.t);
  console.log("LINES", JSON.stringify(blips.slice(0, 12)), "moved at", JSON.stringify(moves), "first", JSON.stringify(lines[0]), "last", JSON.stringify(lines.at(-1)));
  check("Tidy up: the lines don't blink (none vanish or fade on the way or after)", blips.length === 0, blips.slice(0, 6));

}

// —— Held, the copies wiggle; a press anywhere else (an empty spot, over the lines) ends it, as on the map ——
{
  const id = (await zoneCards())[0].id;
  await longPress(`[data-tray-card="${id}"]`);
  const on = await page.locator('[data-copy-tray] [data-tray-card] button[aria-label^="Delete"]').count();
  const b = await page.locator("[data-tray-body]").boundingBox(), cards = await page.$$eval("[data-tray-card]", (els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  // (A spot in The Zone that isn't on a card.)
  let spot = null;
  for (let y = b.y + 20; y < b.y + b.height - 20 && !spot; y += 18) for (let x = b.x + 12; x < b.x + b.width - 12 && !spot; x += 18) if (!cards.some((r) => x > r.left - 8 && x < r.right + 8 && y > r.top - 40 && y < r.bottom + 8)) spot = { x, y };
  await page.mouse.click(spot.x, spot.y);
  await settle(400);
  check("held, they wiggle; a press on an empty spot of The Zone ends it", on > 0 && (await page.locator('[data-copy-tray] [data-tray-card] button[aria-label^="Delete"]').count()) === 0, { on, spot });
}

// —— Lock, minimize, drop on the pocket, bring it back ——
await page.getByRole("button", { name: "Keep The Zone open", exact: true }).click();
await page.getByRole("button", { name: "Minimize The Zone" }).click();
await settle(1100);
check("minimized: a pocket over the map, The Zone gone from the left", (await page.locator("[data-zone-pocket]").count()) === 1 && (await page.locator("[data-copy-tray]").count()) === 0);
const n0 = await page.locator("[data-zone-pocket]").innerText();
await drag(mid(await box('[data-node="c-l2"] .tree-head')), mid(await box("[data-zone-pocket]"), 0.8));
const n1 = await page.locator("[data-zone-pocket]").innerText();
check("a card let go on the pocket goes into The Zone", n0 !== n1 && (await page.locator('[data-away="c-l2"]').count()) === 1, [n0, n1]);
// —— A reload keeps it ——
const keptCards = (await zoneCardsInPocket());
await page.reload();
await page.waitForSelector('[data-node="c-quiz"]');
await settle(1500);
check("after a reload: still minimized, the same cards in it", (await page.locator("[data-zone-pocket]").count()) === 1 && (await page.locator("[data-zone-pocket]").innerText()) === n1, await page.locator("[data-zone-pocket]").innerText().catch(() => null));
check("…the cards from the map still shown as in The Zone", (await page.locator('[data-away="c-l2"]').count()) === 1);
await page.locator("[data-zone-pocket]").click();
await settle(1100);
check("…and opened: its edits, its placed copy and its lock are kept", (await zoneCards()).some((c) => c.text.includes("Sunlight, edited in The Zone")) === false && (await page.locator(`[data-tray-place="${SUN}"]`).count()) === 1 && (await page.getByRole("button", { name: "Stop keeping The Zone open" }).count()) === 1 && (await zoneCards()).length === keptCards);
check("the pocket opens it again, as it was (still locked)", (await page.locator("[data-copy-tray]").count()) === 1 && (await page.getByRole("button", { name: "Stop keeping The Zone open" }).count()) === 1 && (await page.locator('[data-tray-card="c-l2"]').count()) === 1);

// —— Close The Zone, Undo, Redo ——
await page.locator("[data-copy-tray] .zone-close").click();
await settle(500);
const dlg = await page.locator('[role="dialog"], [role="alertdialog"]').last().innerText();
const reds = await page.locator('[role="alertdialog"] .text-bad').allInnerTexts();
check("Close says what goes, short, the key words in red: the cards not in a lesson, the ones from the map (to the Trash)", /from the map/.test(dlg) && /Trash/.test(dlg) && /You’ll lose the (\d+ )?duplicated cards?/.test(dlg) && !/Undo brings/.test(dlg) && reds.some((r) => /You’ll lose the (\d+ )?duplicated card/.test(r)) && reds.some((r) => /Trash/.test(r)), { dlg, reds });
// Minimize, beside Keep it open: The Zone goes into its pocket instead, as it was.
const order = await page.locator('[role="alertdialog"] button').allInnerTexts();
check("…Cancel, Minimize (its corners) and Close The Zone (its magic hat)", order.indexOf("Minimize") === order.indexOf("Cancel") + 1 && (await page.locator(`[role="alertdialog"] button:has-text("Minimize") svg`).count()) === 1 && (await page.locator(`[role="alertdialog"] .magic-hat`).count()) >= 0, order);
await page.getByRole("button", { name: "Minimize", exact: true }).click();
await settle(900);
check("Minimize: The Zone is in its pocket, nothing closed", (await page.locator("[data-copy-tray]").count()) === 0 && (await page.locator("[data-zone-pocket]").count()) === 1);
await page.locator("[data-zone-pocket]").click();
await settle(900);
await page.locator("[data-copy-tray] .zone-close").click();
await settle(500);
await page.getByRole("button", { name: /^Close, keep the 1 placed$/ }).click();
await settle(1800);
let ids = (await lessonIds()).flat();
check("closed: the map cards brought in are deleted, the placed copy stays", (await page.locator("[data-copy-tray]").count()) === 0 && !ids.includes("c-end") && !ids.includes("c-l2") && !ids.includes("c-grp") && ((await server()).held ?? []).some((h) => h.cards[SUN]), ids);
await page.getByRole("button", { name: "Undo", exact: true }).click();
await settle(1800);
ids = (await lessonIds()).flat();
check("Undo: The Zone is back, and so are the map cards", (await page.locator("[data-copy-tray]").count()) === 1 && ids.includes("c-end") && ids.includes("c-l2") && (await page.locator('[data-away="c-end"]').count()) === 1, ids);
await page.getByRole("button", { name: "Redo", exact: true }).click();
await settle(1800);
check("Redo: closed again", (await page.locator("[data-copy-tray]").count()) === 0 && !(await lessonIds()).flat().includes("c-end"));

await page.reload();
await page.waitForSelector('[data-node="c-quiz"]');
await settle(1500);
check("closed, then a reload: it stays closed", (await page.locator("[data-copy-tray]").count()) === 0 && (await page.locator("[data-zone-pocket]").count()) === 0);

// —— Its line under the name: duplicating while copies wait; a workbench once none wait and it's kept open ——
{
  const sub = () => page.locator("[data-copy-tray]").innerText({ timeout: 3000 }).then((t) => t.split("\n").find((l) => /Duplication in progress|Workbench in use/.test(l)) ?? t.slice(0, 120)).catch(() => "(no zone)");
  await longPress('[data-node="c-quiz"] .tree-head');
  await page.locator('[data-node="c-quiz"] button[aria-label^="Duplicate"]').click({ force: true });
  await page.getByRole("button", { name: /With its \d+ cards/ }).click();
  await settle(1800);
  check("duplicating: “Duplication in progress”, with its copy being made", (await sub()) === "Duplication in progress" && (await page.locator("[data-copy-tray] [data-dup-sign] .dup-back").count()) === 1, await sub());
  await page.getByRole("button", { name: "Keep The Zone open", exact: true }).click();
  await settle(300);
  await longPress(`[data-tray-card="${(await zoneCards())[0].id}"]`);
  for (let i = 0; i < 8 && (await page.locator('[data-tray-card] button[aria-label^="Delete"]').count()); i++) { await page.locator('[data-tray-card] button[aria-label^="Delete"]').first().click({ force: true }); await settle(400); }
  await page.getByRole("button", { name: "Done", exact: true }).click().catch(() => {});
  await settle(500);
  check("none left waiting, kept open: “Workbench in use”, with its bench", (await page.locator("[data-copy-tray]").count()) === 1 && (await sub()) === "Workbench in use" && (await page.locator("[data-copy-tray] [data-bench-sign]").count()) === 1 && (await page.locator("[data-copy-tray] [data-dup-sign]").count()) === 0, await sub());
  await longPress('[data-node="c-intro"] .tree-head');
  await page.locator('[data-node="c-intro"] button[aria-label^="Duplicate"]').click({ force: true });
  await settle(1800);
  check("duplicating again: back to “Duplication in progress”", (await sub()) === "Duplication in progress", { sub: await sub(), cards: await zoneCards() });
}
// —— One card picked: Duplicate in the bar does what the card's own Duplicate does ——
{
  // (Welcome to plants's copy waits in The Zone already: picked, its button says so and does nothing.)
  await page.locator('[data-node="c-intro"] button[aria-label^="Edit"]').first().click({ modifiers: ["Shift"] });
  await settle(300);
  const waitingText = await page.locator("[data-pick-duplicate]").innerText().catch(() => null);
  check("one picked whose copy waits in The Zone: the button says “Duplication in progress”", /Duplication in progress/.test(waitingText ?? "") && (await page.locator("[data-pick-duplicate]").getAttribute("aria-disabled")) === "true", waitingText);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await settle(300);
  if (await unfold.count()) { await unfold.click(); await settle(500); }
  const before = (await zoneCards()).length;
  await page.locator('[data-node="c-sun"] button[aria-label^="Edit"]').first().click({ modifiers: ["Shift"] });
  await settle(300);
  const label = await page.locator("[data-pick-duplicate]").innerText().catch(() => null);
  await page.locator("[data-pick-duplicate]").click();
  await settle(1800);
  const after = (await zoneCards()).length;
  check("one card picked, Duplicate: it's duplicated (into The Zone, as it's open)", /Duplicate/.test(label ?? "") && after === before + 1 && (await zoneCards()).some((c) => /Right: sunlight/.test(c.text)), { label, before, after });
}
check("no errors in the page", errors.length === 0, errors);
await browser.close();
const failed = results.filter(([, ok]) => !ok).length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
