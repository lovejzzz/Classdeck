// The map's wires between cards as elastic bands (lib/elastic.ts, components/teacher/ElasticWire.tsx), in a real browser:
// straight bands; pointed at, the mini scissors sit on the band; a click cuts it (a card that loses its last wire goes on
// Hold, with Undo), its halves spring home and fade with their diamonds, and the server's copy loses the wire; a new wire
// twangs; with less movement the cut is immediate.
//   node tests/e2e-elastic-wires.mjs [baseUrl]      (needs playwright-core and Google Chrome; throwaway @example.test users)
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";

const B = process.argv[2] ?? "http://localhost:3000";
const results = [];
const check = (name, ok, detail) => { results.push([name, !!ok]); console.log(ok ? "  ✓" : "  ✗", name, ok || !detail ? "" : JSON.stringify(detail).slice(0, 400)); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function jar() { let cookie = ""; return { get cookie() { return cookie; },
  async post(p, b) { const r = await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(b) }); for (const c of r.headers.getSetCookie?.() ?? []) if (c.startsWith("cd_s=")) cookie = c.split(";")[0]; return r.json(); },
  async get(p) { return (await fetch(B + p, { headers: cookie ? { cookie } : {} })).json(); } }; }
const T = jar(), run = randomBytes(3).toString("hex");
await T.post("/api/auth", { action: "signup", email: `t-band-${run}@example.test`, name: "Ms Band", password: randomBytes(12).toString("hex") });
const { id: cid } = await T.post("/api/courses", { title: `Bands ${run}`, start: "blank" });
const L1 = (await T.get(`/api/course/${cid}`)).course.weeks[0].lessons[0];
const card = (id, type, title, extra = {}) => ({ id, type, suit: type === "read" ? "learn" : "do", title, body: "", audience: { kind: "all" }, tools: [], attachments: [], ...extra });
// A and B both deal "b1" (cutting one keeps its card's diamond lit, no question); C deals "c1" alone (cutting it asks).
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L1, modules: [card("q", "practice", "Quick check", { questions: [{ id: "q1", text: "Which?", options: ["Got it", "Not yet", "More"], answer: 0, next: ["b1", "b1", "c1"] }] }), card("b1", "read", "Shadows outside"), card("c1", "read", "Try again"), card("d1", "read", "Spare card")] } });
const server = async () => (await T.get(`/api/course/${cid}`)).course.weeks[0].lessons[0].modules.find((m) => m.id === "q").questions[0].next;

const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
async function open(reduce) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1200 }, reducedMotion: reduce ? "reduce" : "no-preference" });
  await ctx.addCookies([{ name: "cd_s", value: T.cookie.split("=")[1], domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" }]);
  const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${B}/teach/${cid}`); await page.waitForSelector('[data-node="q"]');
  const more = page.getByRole("button", { name: /Show \d+ follow-ups?/ }); if (await more.count()) await more.first().click();
  await page.waitForSelector('[data-node="c1"]'); await wait(1200);
  return { ctx, page };
}
/** A band's hit line, and a point on it (screen pixels). */
const lineAt = (page, from, to, f = 0.5) => page.evaluate(({ from, to, f }) => {
  const l = [...document.querySelectorAll(`[data-line="${from}>${to}"]`)];
  if (!l.length) return null;
  const p = l[0], n = p.getTotalLength(), pt = p.getPointAtLength(n * f), m = p.getScreenCTM();
  return { x: pt.x * m.a + m.e, y: pt.y * m.d + m.f, count: l.length };
}, { from, to, f });
const scissorsShown = (page) => page.evaluate(() => [...document.querySelectorAll("svg g")].some((g) => /translate\(0 8\)/.test(g.getAttribute("transform") || "")));

{
  const { ctx, page } = await open(false);
  // (a band: straight, or round its card with rounded turns: "M … (L … Q … …)* Q …"; its halo is drawn the same way, so
  // two paths a band)
  const bands = await page.evaluate(() => [...document.querySelectorAll("svg path")].filter((p) => /^M [\d.-]+ [\d.-]+ (L [\d.-]+ [\d.-]+ Q [\d.-]+ [\d.-]+ [\d.-]+ [\d.-]+ )*Q /.test(p.getAttribute("d") || "")).length);
  check("wires between cards are drawn as straight bands", bands >= 3, bands);
  // point at A's band (q → b1): the scissors come
  const pa = await lineAt(page, "q", "b1", 0.5);
  await page.mouse.move(pa.x - 30, pa.y - 30); await wait(100); await page.mouse.move(pa.x, pa.y); await wait(250);
  check("pointing at a band brings the mini scissors", await scissorsShown(page), pa);
  const pills = await page.evaluate(() => [...document.querySelectorAll("span")].filter((s) => /^A · /.test(s.textContent || "")).length);
  check("…and no words appear on it", pills === 0, pills);
  // click: cut, no question (b1 is still dealt by B)
  await page.mouse.click(pa.x, pa.y);
  await wait(200);
  const halves = await page.evaluate(() => [...document.querySelectorAll("svg path")].filter((p) => (p.getAttribute("d") || "").endsWith("Z") && p.getAttribute("stroke") === "#fff").length);
  check("the cut halves spring home", halves === 2, halves);
  await wait(1300);
  const after = await page.evaluate(() => [...document.querySelectorAll("svg path")].filter((p) => (p.getAttribute("d") || "").endsWith("Z") && p.getAttribute("stroke") === "#fff").length);
  check("…and are gone after about a second", after === 0, after);
  await wait(800);
  const s1 = await server();
  check("the server lost that wire (A or B, which lie on each other), the other stays", s1[2] === "c1" && s1.filter((x) => x === "b1").length === 1, s1);
  // C's band is the only way c1 is dealt: cutting it puts "Try again" on Hold (left live it would go to everyone), with Undo
  const pc = await lineAt(page, "q", "c1", 0.4);
  await page.mouse.move(pc.x, pc.y); await wait(200); await page.mouse.click(pc.x, pc.y);
  await wait(1800);
  const liveIds = async () => (await T.get(`/api/course/${cid}`)).course.weeks[0].lessons[0].modules.map((m) => m.id);
  const heldIds = async () => ((await T.get(`/api/course/${cid}`)).held ?? []).flatMap((h) => Object.keys(h.cards));
  check("cutting the only line to a card asks nothing", !(await page.locator("[data-confirm]").count()));
  const forNoOne = async () => { const m = (await T.get(`/api/course/${cid}`)).course.weeks[0].lessons[0].modules.find((x) => x.id === "c1"); return m?.audience?.kind === "student" && !m.audience.studentIds?.length; };
  check("…the wire is cut and its card went on Hold (students who began it keep it; no one new gets it)", (await server())[2] === null && (await forNoOne()) && (await heldIds()).includes("c1"), { next: await server(), held: await heldIds() });
  const toastText = await page.evaluate(() => document.body.innerText.match(/“Try again” went on Hold[^\n]*/)?.[0] ?? "");
  check("…a toast says so, with Undo", /went on Hold/.test(toastText), toastText);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+z" : "Control+z"); await wait(1800);
  check("Undo puts the wire and the card back, off Hold", (await server())[2] === "c1" && !(await forNoOne()) && !(await heldIds()).includes("c1"), { next: await server(), held: await heldIds() });
  // (cut it again for what follows)
  await page.mouse.move(pc.x, pc.y); await wait(200); await page.mouse.click(pc.x, pc.y); await wait(1500);
  // a new wire: C to d1, by dragging from C's diamond onto the card
  const port = await page.getByRole("button", { name: /Deal a card for answer C/ }).boundingBox();
  const dst = await page.locator('[data-node="d1"]').boundingBox();
  await page.mouse.move(port.x + port.width / 2, port.y + port.height / 2); await page.mouse.down();
  for (let i = 1; i <= 20; i++) { await page.mouse.move(port.x + (dst.x + dst.width / 2 - port.x) * i / 20, port.y + (dst.y + 40 - port.y) * i / 20); await wait(16); }
  const pulled = await page.evaluate(() => [...document.querySelectorAll("svg path")].some((p) => /^M [\d.-]+ [\d.-]+ Q /.test(p.getAttribute("d") || "") && p.getAttribute("stroke-opacity") !== null && !p.getAttribute("stroke-dasharray")));
  check("pulling from an answer stretches a band after the pointer", pulled, null);
  await page.mouse.up();
  // (the card is for everyone now: the map asks before an answer deals it)
  if (await page.getByRole("button", { name: "Deal it by this answer" }).count()) await page.getByRole("button", { name: "Deal it by this answer" }).click();
  const ds = [];
  for (let i = 0; i < 14; i++) { await wait(25); ds.push(await page.evaluate(() => { const g = [...document.querySelectorAll("svg g")].find((x) => x.getAttribute("style")?.includes("opacity") && x.innerHTML.includes("stroke=\"#c27a1e\"")); return g?.querySelector("path")?.getAttribute("d") ?? null; })); }
  check("the new band twangs as it catches (its line shivers, then rests)", new Set(ds.filter(Boolean)).size >= 3, ds.slice(0, 6));
  await wait(1200);
  check("the new wire is saved", (await server())[2] === "d1", await server());
  await ctx.close();
}
{
  const { ctx, page } = await open(true);
  const pb = await lineAt(page, "q", "b1", 0.5);
  await page.mouse.move(pb.x, pb.y); await wait(200); await page.mouse.click(pb.x, pb.y);
  await page.waitForSelector("[data-confirm]", { timeout: 3000 }).catch(() => {});
  if (await page.locator("[data-confirm]").count()) await page.getByRole("button", { name: "Delete the line" }).click();
  await wait(150);
  const halves = await page.evaluate(() => [...document.querySelectorAll("svg path")].filter((p) => (p.getAttribute("d") || "").endsWith("Z") && p.getAttribute("stroke") === "#fff").length);
  check("less movement: the cut is immediate, no halves", halves === 0, halves);
  await wait(1000);
  check("…and the wire is gone", JSON.stringify(await server()) === JSON.stringify([null, null, "d1"]), await server());
  await ctx.close();
}
await browser.close();
check("no errors in the page", errors.length === 0, errors);
const bad = results.filter(([, ok]) => !ok);
console.log(`\n${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
