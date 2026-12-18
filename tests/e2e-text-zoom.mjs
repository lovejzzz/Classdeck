// A bigger text size zooms the whole page (app/a11y.css, lib/zoom.ts). At text sizes 2 and 3, in a real browser:
// opening a card glides the map without it jumping bigger and back, a card dragged on the map lands under the pointer,
// and a menu on the map opens beside what opened it.
//   node tests/e2e-text-zoom.mjs [baseUrl]      (needs playwright-core and Google Chrome; throwaway @example.test users)
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";

const B = process.argv[2] ?? "http://localhost:3000";
const results = [];
const check = (name, ok, detail) => { results.push([name, !!ok]); if (!ok) console.log("  ✗", name, detail ? JSON.stringify(detail).slice(0, 400) : ""); };
function jar() { let cookie = ""; return { get cookie() { return cookie; },
  async post(p, b) { const r = await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(b) }); for (const c of r.headers.getSetCookie()) if (c.startsWith("cd_s=")) cookie = c.split(";")[0]; return r.json(); },
  async get(p) { return (await fetch(B + p, { headers: cookie ? { cookie } : {} })).json(); } }; }
const run = randomBytes(3).toString("hex");
const T = jar();
await T.post("/api/auth", { action: "signup", email: `t-zoom-${run}@example.test`, name: "Ms Zoom", password: randomBytes(12).toString("hex") });
const { id: cid } = await T.post("/api/courses", { title: `Text zoom ${run}`, start: "blank" });
const L1 = (await T.get(`/api/course/${cid}`)).course.weeks[0].lessons[0];
const card = (id, title, extra = {}) => ({ id, type: "read", suit: "learn", title, body: "Words on " + title, audience: { kind: "all" }, tools: [], attachments: [], ...extra });
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L1, modules: [{ ...card("g1", "Bundle 1"), type: "group", kind: "group", members: ["a1", "a2"] }, card("a1", "Welcome"), card("a2", "Welcome again"), card("c3", "Third"), card("c4", "Fourth"), card("c5", "Fifth")] } });

// A lesson the student hasn't opened is a sealed pack (components/student/LessonPack.tsx): press each, Escape skips
// the opening, and the lesson's cards are on the table.
async function openPacks(page) {
  for (let i = 0; i < 40; i++) {
    const pack = page.locator("[data-lesson-pack]").first();
    if (!(await pack.count())) return;
    await pack.click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
  }
}
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
for (const text of ["2", "3"]) {
  const ctx = await browser.newContext({ viewport: { width: 1707, height: 821 } });
  await ctx.addCookies([{ name: "cd_s", value: T.cookie.split("=")[1], domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" }]);
  // The text size as the site keeps it (lib/prefs.ts reads it before the page draws).
  await ctx.addInitScript((t) => { try { localStorage.setItem("qh-a11y", JSON.stringify({ theme: "light", text: Number(t), motion: "auto", readable: false, underline: false, contrast: false })); } catch {} document.documentElement?.setAttribute("data-text", t); }, text);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${B}/teach/${cid}`);
  await page.waitForSelector('[data-node="g1"]');
  await page.evaluate((t) => document.documentElement.setAttribute("data-text", t), text);
  await new Promise((r) => setTimeout(r, 2000));
  const zoom = await page.evaluate(() => document.querySelector(".qh-page").currentCSSZoom ?? 1);
  check(`text ${text}: the page is zoomed`, zoom > 1.05, zoom);

  // Opening a card: the bundle keeps its size on screen every frame (the map moves, it doesn't grow and snap back).
  const widths = await page.evaluate(async () => {
    const w = [];
    document.querySelector('[data-node="g1"] button[aria-label^="Edit"]').click();
    const t0 = performance.now();
    while (performance.now() - t0 < 1100) { await new Promise((r) => requestAnimationFrame(r)); w.push(Math.round(document.querySelector('[data-node="g1"]').getBoundingClientRect().width)); }
    return w;
  });
  check(`text ${text}: opening a card doesn't make the map jump bigger`, Math.max(...widths) - Math.min(...widths) <= 2, widths);
  await page.keyboard.press("Escape");
  await new Promise((r) => setTimeout(r, 1200));

  // A card dragged by its head: the card that follows the pointer is the card itself, held where it was grabbed (not off
  // by the zoom): the pointer stays at that spot on it.
  const hb = await page.locator('[data-node="c5"] button[aria-label^="Edit"]').first().boundingBox();
  const nb = await page.locator('[data-node="c5"]').first().boundingBox();
  const p0 = { x: hb.x + hb.width / 2, y: hb.y + 10 }, p1 = { x: p0.x - 260, y: p0.y + 60 };
  await page.mouse.move(p0.x, p0.y);
  await page.mouse.down();
  for (let i = 1; i <= 15; i++) { await page.mouse.move(p0.x + ((p1.x - p0.x) * i) / 15, p0.y + ((p1.y - p0.y) * i) / 15); await new Promise((r) => setTimeout(r, 20)); }
  await new Promise((r) => setTimeout(r, 200));
  const ghost = await page.evaluate(() => { const g = [...document.querySelectorAll("[data-map-inner] .pointer-events-none.absolute.z-30")].find((x) => x.textContent?.includes("Fifth")); if (!g) return null; const r = g.getBoundingClientRect(); return { cx: r.left + r.width / 2, top: r.top, w: r.width }; });
  await page.mouse.up();
  // (Grabbed in the middle of its head: the same distance down from its top, and centred, give or take its tilt.)
  const grab = p0.y - nb.y;
  check(`text ${text}: a dragged card follows right under the pointer`, ghost && Math.abs(ghost.cx - p1.x) < 14 && Math.abs((p1.y - ghost.top) - grab) < 16, { ghost, p1, grab });
  await new Promise((r) => setTimeout(r, 1500));

  // As a student (Student View's demo student): a card opens from where it is, not off by the zoom.
  await page.goto(`${B}/learn/${cid}/s-demo?preview=1`);
  await page.locator("[data-lesson-pack]").or(page.getByText("Third", { exact: true })).first().waitFor({ timeout: 20000 });
  await openPacks(page);
  await page.waitForSelector("text=Third", { timeout: 20000 });
  await page.evaluate((t) => document.documentElement.setAttribute("data-text", t), text);
  await new Promise((r) => setTimeout(r, 1500));
  const at = await page.evaluate(() => {
    const card = [...document.querySelectorAll("*")].find((e) => e.children.length === 0 && e.textContent?.trim() === "Third")?.closest("[role=button]");
    if (!card) return null;
    card.scrollIntoView({ block: "center" });
    const c = card.getBoundingClientRect();
    return [c.left + c.width / 2, c.top + c.height / 2];
  });
  await new Promise((r) => setTimeout(r, 400));
  // Its first frame: the copy of the card that rides along, where the card was pressed (where it starts from, before
  // the frame's own step towards the open card).
  const watch = page.evaluate(async () => {
    for (let i = 0; i < 90; i++) { await new Promise((r) => requestAnimationFrame(r)); const x = document.querySelector(".pointer-events-none.fixed.z-10.origin-center"); if (x?.childElementCount) { const tf = x.style.transform; x.style.transform = "none"; const g = x.getBoundingClientRect(); x.style.transform = tf; return [Math.round(g.left + g.width / 2), Math.round(g.top + g.height / 2)]; } }
    return null;
  });
  if (at) await page.mouse.click(at[0], at[1]);
  const lift = { card: at?.map(Math.round), ghost: await watch };
  check(`text ${text}: a student's card opens from where it is`, lift?.ghost && Math.abs(lift.ghost[0] - lift.card[0]) < 30 && Math.abs(lift.ghost[1] - lift.card[1]) < 30, lift);
  await new Promise((r) => setTimeout(r, 1200));

  // Selecting words to highlight: the Highlight button is over the selection.
  const hl = await page.evaluate(async () => {
    const p = [...document.querySelectorAll("[data-prompt] *")].find((e) => e.childNodes[0]?.nodeType === 3 && e.textContent.includes("Words on Third"));
    if (!p) return null;
    const t = p.childNodes[0], range = document.createRange();
    range.setStart(t, 9); range.setEnd(t, 14);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
    p.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 300));
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === "Highlight");
    const r = range.getBoundingClientRect(), q = b?.getBoundingClientRect();
    return q ? { sel: Math.round(r.left + r.width / 2), button: Math.round(q.left + q.width / 2), below: Math.round(r.top - q.bottom) } : { sel: Math.round(r.left), button: null };
  });
  check(`text ${text}: the Highlight button sits over the words picked`, hl?.button != null && Math.abs(hl.button - hl.sel) < 6 && hl.below >= 0 && hl.below < 20, hl);
  await ctx.close();
}
check("no errors in the page", errors.length === 0, errors);
await browser.close();
const failed = results.filter(([, ok]) => !ok).length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
