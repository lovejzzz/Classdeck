// Lines in and around The Zone, end to end in a real browser (Google Chrome, headless) against a running Questhand:
//   node tests/e2e-zone-lines.mjs [baseUrl]
// Pulled from a copy's diamond: to itself and into a loop (refused); to another copy, from a card inside a bundle, to a
// card of the course, to a lesson; from a card of the course into The Zone (it waits), and a loop that way (refused).
// Cut with the scissors. Placing: a card that would deal one in an earlier lesson is refused until that line is cut;
// lines between copies are written as both ends are placed, not before. Checks the server's copy at each step.
// Uses throwaway @example.test users; remove them afterwards with the server stopped: node tests/cleanup.mjs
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
await T.post("/api/auth", { action: "signup", email: `t-zl-${run}@example.test`, name: "Ms Lines", password: randomBytes(12).toString("hex") });
const { id: cid } = await T.post("/api/courses", { title: `Zone lines ${run}`, start: "blank" });
let s = await T.get(`/api/course/${cid}`);
await T.post(`/api/course/${cid}`, { op: "addLesson", weekId: s.course.weeks[0].id });
await T.post(`/api/course/${cid}`, { op: "addLesson", weekId: s.course.weeks[0].id });
s = await T.get(`/api/course/${cid}`);
const [L1, L2, L3] = s.course.weeks[0].lessons;
const card = (id, type, title, extra = {}) => ({ id, type, suit: type === "read" ? "learn" : "do", title, body: title, audience: { kind: "all" }, tools: [], attachments: [], ...extra });
const ask = (id, text, opts, next) => ({ id, text, options: opts, answer: 0, next });
// Later lessons first (earlier ones' lines point into them).
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L3, modules: [card("c-l3", "read", "Lesson 3 reading")] } });
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L2, modules: [card("c-l2", "practice", "Lesson 2 check", { questions: [ask("q4", "Ready?", ["Yes", "No"], [null, null])] }), card("c-dark", "practice", "Try again: darkness?", { questions: [ask("q2", "Did it grow?", ["No", "Yes"], ["c-grp", null])] }), card("c-grp", "group", "Light experiments", { members: ["c-g1", "c-g2"] }), card("c-g1", "practice", "Experiment A", { questions: [ask("q3", "Which grew?", ["Window", "Cupboard"], [null, null])] }), card("c-g2", "read", "Experiment B")] } });
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L1, modules: [card("c-intro", "read", "Welcome to plants"), card("c-quiz", "practice", "What do plants need?", { questions: [ask("q1", "What does a plant need?", ["Sunlight", "Darkness", "Salt"], ["c-sun", "c-dark", null])] }), card("c-sun", "read", "Right: sunlight"), card("c-test", "practice", "Plant check", { questions: [ask("t1", "Roots drink?", ["Water", "Sand"], [null, null]), ask("t2", "Leaves eat?", ["Light", "Rocks"], [null, null])], bands: [{ min: 0, next: null }, { min: 50, next: null }] })] } });
const server = async () => (await T.get(`/api/course/${cid}`));
const settle = (ms = 900) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1250 } });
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
const zoneCards = () => page.$$eval("[data-tray-card]", (els) => els.map((e) => ({ id: e.dataset.trayCard, text: e.innerText })));
const zoneId = async (title) => (await zoneCards()).find((c) => c.text.includes(title))?.id;
const lines = () => page.$$eval("[data-zone-line]", (els) => els.map((e) => e.dataset.zoneLine));
const portOf = (cardSel, key) => `${cardSel} [data-tray-port="${key}"] button`;
const inLesson = async (i) => {
  await page.locator("[data-lesson-band]").nth(i).evaluate((el) => el.scrollIntoView({ block: "nearest" }));
  await page.evaluate(() => window.scrollTo(0, 0)); await settle(200);
  const b = await page.locator("[data-lesson-band]").nth(i).boundingBox(), m = await page.locator('[aria-label="Course map"]').boundingBox();
  const left = Math.max(b.x, m.x) + 60, right = Math.min(b.x + b.width, m.x + m.width) - 80;
  return { x: (left + right) / 2, y: Math.max(b.y, m.y) + Math.min(b.height, m.y + m.height - Math.max(b.y, m.y)) / 2 };
};
// Cut a line where the scissors are (halfway along it).
const cut = async (key) => {
  const hit = page.locator(`[data-zone-line="${key}"]`).first();
  // (Where it can be pointed at: a part shown, not clipped behind The Zone's header or under a card.)
  const p = await hit.evaluate((el) => {
    const L = el.getTotalLength(), m = el.getScreenCTM();
    for (const f of [0.5, 0.4, 0.6, 0.3, 0.7, 0.25, 0.75, 0.2, 0.8]) { const q = el.getPointAtLength(L * f), x = q.x * m.a + m.e, y = q.y * m.d + m.f; if (document.elementFromPoint(x, y) === el) return { x, y }; }
    const q = el.getPointAtLength(L / 2); return { x: q.x * m.a + m.e, y: q.y * m.d + m.f };
  });
  await page.mouse.move(p.x - 4, p.y - 4); await page.mouse.move(p.x, p.y, { steps: 4 }); await settle(200);
  await page.mouse.click(p.x, p.y); await settle(1300);
};
const toasts = () => page.evaluate(() => document.body.innerText.match(/Can’t put it there[^\n]*/)?.[0] ?? null);
const lessonOf = async (id) => (await server()).course.weeks[0].lessons.findIndex((l) => l.modules.some((m) => m.id === id));
const heldNext = async (id) => { const h = ((await server()).held ?? []).flatMap((u) => Object.entries(u.cards)).find(([x]) => x === id); return JSON.stringify(h?.[1]?.now?.questions?.[0]?.next ?? null); };

// —— Into The Zone, close enough to see the diamonds ——
const press = async (sel) => { const p = mid(await box(sel), 0.3); await page.mouse.move(p.x, p.y); await page.mouse.down(); await settle(1300); await page.mouse.up(); await settle(400); };
await press('[data-node="c-quiz"] .tree-head');
await page.locator('[data-node="c-quiz"] button[aria-label^="Duplicate"]').click({ force: true });
await page.getByRole("button", { name: /With its 3 cards/ }).click();
await settle(1800);
for (let i = 0; i < 4 && parseInt(await page.locator('[aria-label="Fit the map"]').innerText()) < 60; i++) { await page.getByRole("button", { name: "Zoom in", exact: true }).click(); await settle(500); }
const P = await zoneId("What do plants"), SUN = await zoneId("Right: sunlight"), DARK = await zoneId("Try again"), GRP = await zoneId("Light experiments");
const G1 = (await page.locator(`[data-tray-card="${GRP}"] [data-tray-port$="|0"]`).first().getAttribute("data-tray-port"))?.split("|")[0];
check("set up: The Zone has the card, its two follow-ups and the bundle (with its question card)", P && SUN && DARK && GRP && G1, { P, SUN, DARK, GRP, G1 });
const card$ = (id) => `[data-tray-card="${id}"]`;
const base = await lines();

// —— Refused ——
await drag(mid(await box(portOf(card$(P), `${P}|q1|2`))), mid(await box(card$(P)), 0.8));
check("to its own card: no line", JSON.stringify(await lines()) === JSON.stringify(base), await lines());
await drag(mid(await box(portOf(card$(DARK), `${DARK}|q2|1`))), mid(await box(card$(P)), 0.7));
check("into a loop (the card that deals it): no line", !(await lines()).some((l) => l.startsWith(`${DARK}|q2|1>`)), await lines());

// —— Drawn ——
await drag(mid(await box(portOf(card$(DARK), `${DARK}|q2|1`))), mid(await box(card$(SUN)), 0.6));
check("copy to copy", (await lines()).includes(`${DARK}|q2|1>${SUN}`), await lines());
await drag(mid(await box(portOf(card$(GRP), `${G1}|q3|0`))), mid(await box(card$(SUN)), 0.6));
check("from a card inside a bundle", (await lines()).includes(`${G1}|q3|0>${SUN}`), await lines());
await drag(mid(await box(portOf(card$(P), `${P}|q1|2`))), mid(await box('[data-node="c-intro"] .tree-head')));
check("to a card of the course (drawn across)", (await lines()).includes(`${P}|q1|2>c-intro`), await lines());
await drag(mid(await box(portOf(card$(GRP), `${G1}|q3|1`))), mid(await box(`[data-sign="${L3.id}"] [data-in]`)));
check("to a lesson (its sign's left point)", (await lines()).includes(`${G1}|q3|1>${L3.id}`), await lines());

// —— From the course into The Zone ——
await drag(mid(await box('[data-node="c-l2"] [aria-label^="Deal a card for answer A"]')), mid(await box(card$(SUN)), 0.6));
check("from a card of the course: drawn, waiting", (await lines()).includes(`c-l2|q4|0>${SUN}`), await lines());
check("…not on that card yet", JSON.stringify((await server()).course.weeks[0].lessons[1].modules.find((m) => m.id === "c-l2").questions[0].next ?? null).indexOf(SUN) < 0);
// A loop through the course: the bundle's card deals “Lesson 2 check”, which would deal the bundle.
await drag(mid(await box(portOf(card$(GRP), `${G1}|q3|0`))), mid(await box('[data-node="c-l2"] .tree-head')));
check("(the bundle's card now also deals “Lesson 2 check”)", (await lines()).includes(`${G1}|q3|0>c-l2`), await lines());
await drag(mid(await box('[data-node="c-l2"] [aria-label^="Deal a card for answer B"]')), mid(await box(card$(GRP)), 0.6));
check("from the course into a loop: no line", !(await lines()).includes(`c-l2|q4|1>${GRP}`), await lines());

// —— Cut ——
await cut(`c-l2|q4|0>${SUN}`);
check("cut a line from the course: it goes", !(await lines()).includes(`c-l2|q4|0>${SUN}`), await lines());
await cut(`${G1}|q3|1>${L3.id}`);
check("cut a line to a lesson: it goes", !(await lines()).includes(`${G1}|q3|1>${L3.id}`), await lines());

// —— Placing ——
await drag(mid(await box(card$(P)), 0.3), await inLesson(1));
check("a copy that deals a card in an earlier lesson: can't go after it", (await lessonOf(P)) < 0 && /can’t come after/.test((await toasts()) ?? ""), await toasts());
await cut(`${P}|q1|2>c-intro`);
await drag(mid(await box(card$(P)), 0.3), await inLesson(1));
check("cut that line: then it can", (await lessonOf(P)) === -1 && ((await server()).held ?? []).some((h) => h.cards[P]?.lesson === L2.id));
check("its lines to copies still in The Zone aren't saved yet", !/m-/.test(await heldNext(P)) || !(await heldNext(P)).includes(SUN), await heldNext(P));
await drag(mid(await box(card$(DARK)), 0.3), await inLesson(1));
check("place the copy it deals: the line is saved now", (await heldNext(P)).includes(DARK), await heldNext(P));
check("…and drawn on the map, not across", !(await page.$$eval("svg.fixed [data-zone-line]", (els) => els.map((e) => e.dataset.zoneLine))).some((l) => l.startsWith(`${P}|`) && l.endsWith(DARK)));

// —— The placed copy's place: its signpost's right point is that lesson's (what finishing it opens) ——
await drag(mid(await box(`[data-tray-place="${P}"] button[aria-label^="Choose what finishing"]`)), mid(await box(`[data-sign="${L3.id}"] [data-in]`)));
check("from a placed copy's signpost, its right point: finishing Lesson 2 opens Lesson 3", JSON.stringify((await server()).course.weeks[0].lessons[1]).includes(L3.id), (await server()).course.weeks[0].lessons[1].next);

// —— A score's ranges ——
await press('[data-node="c-test"] .tree-head');
await page.locator('[data-node="c-test"] button[aria-label^="Duplicate"]').click({ force: true });
await settle(2000);
const TEST = await zoneId("Plant check");
check("a scored card duplicated while The Zone is open: it joins it", !!TEST, await zoneCards());
await drag(mid(await box(portOf(card$(TEST), `${TEST}|#score|1`))), mid(await box(card$(SUN)), 0.6));
check("a score range to a copy: drawn", (await lines()).includes(`${TEST}|#score|1>${SUN}`), await lines());
await drag(mid(await box(portOf(card$(TEST), `${TEST}|#score|1`))), mid(await box(card$(GRP)), 0.6));
check("a score range deals one card: the new one takes its place", (await lines()).includes(`${TEST}|#score|1>${GRP}`) && !(await lines()).includes(`${TEST}|#score|1>${SUN}`), await lines());
await cut(`${TEST}|#score|1>${GRP}`);
check("cut it: gone", !(await lines()).some((l) => l.startsWith(`${TEST}|#score|1>`)), await lines());

// —— Deleted in The Zone, and brought back: its lines go and come back ——
const sunLines = (await lines()).filter((l) => l.endsWith(`>${SUN}`));
await press(`${card$(SUN)}`);
await page.locator(`${card$(SUN)} button[aria-label^="Delete"]`).click({ force: true });
await settle(700);
check("delete a copy with lines into it: its lines go", !(await lines()).some((l) => l.endsWith(`>${SUN}`)), await lines());
await page.getByRole("button", { name: "Done", exact: true }).click().catch(() => {});
await settle(400);
await page.locator(`[data-tray-slot="${SUN}"] button[aria-label="Bring back"]`).click();
await settle(900);
const sunNow = (await lines()).filter((l) => l.endsWith(`>${SUN}`));
check("bring it back: the same lines come back", sunLines.length > 0 && JSON.stringify([...sunNow].sort()) === JSON.stringify([...sunLines].sort()), { sunLines, sunNow });

// —— Dashed or solid: a line across is solid once the card it deals is on the map and dealt ——
const dashOf = (key) => page.$eval(`[data-zone-band="${key}"]`, (g) => g.dataset.dashed).catch(() => null);
check("to a card still in The Zone: dashed", (await dashOf(`${P}|q1|0>${SUN}`)) === "1", await dashOf(`${P}|q1|0>${SUN}`));
check("to a dealt card of the course: solid", (await dashOf(`${G1}|q3|0>c-l2`)) === "0", await dashOf(`${G1}|q3|0>c-l2`));
await drag(mid(await box(portOf(card$(TEST), `${TEST}|#score|0`))), mid(await box(`[data-node="${DARK}"]`), 0.3));
check("to a placed copy on Hold: dashed", (await dashOf(`${TEST}|#score|0>${DARK}`)) === "1", { d: await dashOf(`${TEST}|#score|0>${DARK}`), lines: await lines() });
await page.locator(`[data-node="${DARK}"] .tree-head`).first().click();
await page.locator("[data-editor-window]").getByRole("button", { name: /^(Deal|Update)$/ }).click();
await settle(600);
await page.locator("[data-confirm]").getByRole("button", { name: /^Deal/ }).click({ timeout: 1500 }).catch(() => {});
await settle(1500);
check("…dealt: solid", (await dashOf(`${TEST}|#score|0>${DARK}`)) === "0", { d: await dashOf(`${TEST}|#score|0>${DARK}`), held: (await server()).held?.some((h) => h.cards[DARK]) });

// —— Bundling in The Zone, as on the map: the bundle button opens an empty place beside the copy; drag copies into it ——
const spots = () => page.$$eval("[data-tray-card]", (els) => Object.fromEntries(els.map((e) => [e.dataset.trayCard, [e.style.left, e.style.top]])));
const before0 = await spots();
await press(card$(TEST));
await page.locator(`${card$(TEST)} button[aria-label^="Bundle"]`).click({ force: true });
await settle(600);
{ const after = await spots(), row = before0[TEST]?.[1];
  const moved = Object.keys(before0).filter((id) => after[id] && before0[id][1] !== row && JSON.stringify(after[id]) !== JSON.stringify(before0[id]));
  check("the bundle button in the tidy tree: no card outside its row moves (only the row makes room)", moved.length === 0, { moved, before0, after }); }
check("the bundle button: an empty place beside the copy", (await page.locator("[data-gather-slot]").count()) === 1 && /Drag a copy here/.test(await page.locator("[data-gather-slot]").innerText()));
const before = (await zoneCards()).length;
await drag(mid(await box(card$(SUN)), 0.3), mid(await box("[data-gather-slot]")));
const bundle = (await zoneCards()).find((c) => /Bundle/i.test(c.text) && !c.text.includes("Light experiments"));
check("a copy dragged into it: the two are a bundle", !!bundle && (await page.locator(card$(SUN)).count()) === 0, { cards: await zoneCards(), before });
check("…and the empty place stays, for more", (await page.locator("[data-gather-slot]").count()) === 1);
await page.getByRole("button", { name: "Done", exact: true }).click();
await settle(500);
check("Done: the empty place goes", (await page.locator("[data-gather-slot]").count()) === 0);

// —— A bundle's fan in The Zone works as on the map: tap opens a card, holding shows delete / take out ——
{
  const fanCard = `${card$(GRP)} ~ * [data-fan-card], [data-copy-tray] [data-fan-card]`;
  const fc = page.locator("[data-copy-tray] [data-fan-card]").first();
  await fc.scrollIntoViewIfNeeded().catch(() => {}); await page.evaluate(() => window.scrollTo(0, 0)); await settle(300);
  check("a bundle in The Zone has the map's fan (its cards can be pressed)", (await page.locator("[data-copy-tray] [data-fan-card]").count()) >= 2);
  let b = await fc.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + 24);
  await settle(900);
  check("tap a card in the fan: its window opens (with only Hold)", (await page.locator("[data-zone-hold]").count()) === 1);
  await page.locator("[data-zone-hold]").click();
  await settle(700);
  b = await fc.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + 24); await page.mouse.down(); await settle(800); await page.mouse.up(); await settle(400);
  check("hold a card in the fan: its delete and take-out buttons show", (await page.locator("[data-copy-tray] [data-fan-delete]").count()) >= 2);
  const n0 = (await zoneCards()).length;
  await page.locator('[data-copy-tray] [data-fan-delete][aria-label^="Take"]').last().click();
  await settle(900);
  check("take one out: it's a copy of its own in The Zone", (await zoneCards()).length === n0 + 1, { n0, now: (await zoneCards()).length });
}

// —— Put freely, then bundling: the empty place pushes aside the card in its way, and Done puts it back ——
{
  const ids = (await zoneCards()).map((c) => c.id);
  const A = ids[0], B = ids.find((x) => x !== A);
  const pos = async (id) => page.$eval(`[data-tray-card="${id}"]`, (e) => [parseFloat(e.style.left), parseFloat(e.style.top)]);
  const ra = await (await page.$(`[data-tray-card="${A}"]`)).boundingBox(), rb = await (await page.$(`[data-tray-card="${B}"]`)).boundingBox();
  // B dragged to just right of A, where A's empty place will go.
  const from = { x: rb.x + rb.width / 2, y: rb.y + 20 }, to = { x: from.x + (ra.x + ra.width * 1.15 - rb.x), y: from.y + (ra.y - rb.y) };
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + 8, from.y + 8, { steps: 3 }); await page.mouse.move(to.x, to.y, { steps: 16 }); await settle(200); await page.mouse.up(); await settle(800);
  const put = await pos(B);
  await press(card$(A));
  await page.locator(`${card$(A)} button[aria-label^="Bundle"], ${card$(A)} button[aria-label^="Add to"]`).first().click({ force: true });
  await settle(900);
  const slot = await page.$eval("[data-gather-slot]", (e) => e.getBoundingClientRect().toJSON()), bNow = await page.$eval(`[data-tray-card="${B}"]`, (e) => e.getBoundingClientRect().toJSON());
  const overlap = slot.left < bNow.right && bNow.left < slot.right && slot.top < bNow.bottom && bNow.top < slot.bottom;
  check("bundling: the empty place pushes aside the card in its way", !overlap && (await pos(B))[0] > put[0], { put, now: await pos(B), slot, bNow });
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await settle(900);
  check("…Done: it's back where it was put", JSON.stringify(await pos(B)) === JSON.stringify(put), { put, now: await pos(B) });
}

check("no errors in the page", errors.length === 0, errors);
await browser.close();
const failed = results.filter(([, ok]) => !ok).length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
