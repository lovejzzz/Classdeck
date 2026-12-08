// Jelly motion (lib/jelly.ts, components/jelly.css), in a real browser: a press squashes a button and lets go; the
// Settings switch squashes, slides with no overshoot and can be dragged across; the colour ring slides between swatches;
// a card dragged on the map leans and lands with a sway (and a toast is set down); Olive squashes and hops; and with less
// movement none of it moves.
//   node tests/e2e-jelly.mjs [baseUrl]      (needs playwright-core and Google Chrome; throwaway @example.test users)
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";

const B = process.argv[2] ?? "http://localhost:3000";
const results = [];
const check = (name, ok, detail) => { results.push([name, !!ok]); console.log(ok ? "  ✓" : "  ✗", name, ok || !detail ? "" : JSON.stringify(detail).slice(0, 500)); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function jar() { let cookie = ""; return { get cookie() { return cookie; },
  async post(p, b) { const r = await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(b) }); for (const c of r.headers.getSetCookie?.() ?? []) if (c.startsWith("cd_s=")) cookie = c.split(";")[0]; return r.json(); },
  async get(p) { return (await fetch(B + p, { headers: cookie ? { cookie } : {} })).json(); } }; }
const run = randomBytes(3).toString("hex");
const T = jar();
await T.post("/api/auth", { action: "signup", email: `t-jelly-${run}@example.test`, name: "Ms Jelly", password: randomBytes(12).toString("hex") });
const { id: cid } = await T.post("/api/courses", { title: `Jelly ${run}`, start: "blank" });
let course = (await T.get(`/api/course/${cid}`)).course;
await T.post(`/api/course/${cid}`, { op: "addLesson", weekId: course.weeks[0].id, title: "Lesson two" });
course = (await T.get(`/api/course/${cid}`)).course;
const [L1, L2] = course.weeks[0].lessons;
const card = (id, title) => ({ id, type: "read", suit: "learn", title, body: "Words on " + title, audience: { kind: "all" }, tools: [], attachments: [] });
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L1, modules: [card("j1", "Light and shadow"), card("j2", "Plants")] } });
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L2, modules: [card("j3", "Rivers")] } });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
async function open(reduce) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1500 }, reducedMotion: reduce ? "reduce" : "no-preference" });
  await ctx.addCookies([{ name: "cd_s", value: T.cookie.split("=")[1], domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${B}/teach/${cid}`);
  await page.waitForSelector('[data-node="j1"]');
  await wait(1200);
  return { ctx, page };
}
/** Frames of something while `act` runs: what `read` gives each animation frame for `ms`. */
const frames = (page, read, ms) => page.evaluate(async ({ read, ms }) => {
  const f = new Function("return (" + read + ")()");
  const out = [];
  const t0 = performance.now();
  while (performance.now() - t0 < ms) { await new Promise((r) => requestAnimationFrame(r)); out.push(f()); }
  return out;
}, { read: read.toString(), ms });

{
  const { ctx, page } = await open(false);

  // A press squashes a button from its bottom edge and lets go; nothing is left on it after.
  const btn = page.locator("button.press:visible").first();
  const bb = await btn.boundingBox();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.mouse.down();
  await wait(120);
  const pressed = await btn.evaluate((el) => ({ scale: el.style.scale, jelly: el.hasAttribute("data-jelly") }));
  await page.mouse.up();
  const sy = Number((pressed.scale || "1 1").split(" ")[1]);
  check("a press squashes the button (shorter, from its bottom)", pressed.jelly && sy < 0.99 && sy > 0.9, pressed);
  await wait(900);
  check("let go, the button is left as it was", await btn.evaluate((el) => !el.style.scale && !el.hasAttribute("data-jelly")), null);

  // A card dragged to the other lesson: the ghost leans as the hand moves; the card lands there, settling with a sway.
  // (By its head, as a teacher picks a card up; to the right of the card in the next lesson, so the hand moves sideways too.)
  const from = await page.locator('[data-node="j1"] button[aria-label^="Edit"]').first().boundingBox();
  const to = await page.locator('[data-node="j3"]').boundingBox();
  const p0 = { x: from.x + from.width / 2, y: from.y + 10 }, p1 = { x: to.x + to.width + 120, y: to.y + 60 };
  await page.mouse.move(p0.x, p0.y);
  await page.mouse.down();
  const tilts = [];
  for (let i = 1; i <= 24; i++) {
    await page.mouse.move(p0.x + ((p1.x - p0.x) * i) / 24, p0.y + ((p1.y - p0.y) * i) / 24);
    await wait(16);
    tilts.push(await page.evaluate(() => { const g = document.querySelector("[data-map-inner] .pointer-events-none.absolute.z-30"); const m = g?.style.transform.match(/rotate\(([-\d.]+)deg\)/); return m ? +m[1] : null; }));
  }
  await wait(250);
  const t = tilts.filter((x) => x !== null);
  check("the dragged card leans with the hand (not a fixed 2°)", t.length > 5 && Math.max(...t) - Math.min(...t) > 0.25, tilts);
  await page.mouse.up();
  await page.waitForSelector('[data-node="j1"].tree-land', { timeout: 3000 }).catch(() => {});
  await page.waitForSelector(".toast-set", { timeout: 3000 }).catch(() => {});
  const land = await page.evaluate(() => { const n = document.querySelector('[data-node="j1"]'); return n && { cls: n.className.includes("tree-land"), anim: getComputedStyle(n).animationName }; });
  check("the card put down settles with a sway (tree-land)", land?.cls && /tree-land/.test(land.anim), land);
  const toast = await page.evaluate(() => { const t = document.querySelector(".toast-set"); return t && { set: getComputedStyle(t).animationName, rise: getComputedStyle(t.parentElement).animationName }; });
  check("the toast rises on a spring and is set down", toast && toast.set === "toast-set" && toast.rise === "toast-in", toast);
  await wait(1500);
  const saved = (await T.get(`/api/course/${cid}`)).course.weeks[0].lessons[1].modules.some((m) => m.id === "j1");
  check("the card was moved to the other lesson", saved, null);

  // The colour ring slides from one swatch to the next (in between on the way), and ends round the one picked.
  await page.locator('[data-node="j2"] button[aria-label^="Edit"]').first().click();
  await page.waitForSelector("[data-look-trigger]");
  await page.locator("[data-look-trigger]").first().click();
  await page.waitForSelector('[role="menuitemradio"]');
  await wait(400);
  const sw = page.locator('[role="menuitemradio"]');
  const target = sw.nth(4);
  const ringPath = page.evaluate(async () => {
    const r = document.querySelector('[role="group"][aria-label="Card colour"] > span[aria-hidden]');
    const xs = [];
    const t0 = performance.now();
    while (performance.now() - t0 < 700) { await new Promise((q) => requestAnimationFrame(q)); const m = r?.style.transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/); xs.push(m ? [+m[1], +m[2]] : null); }
    return xs;
  });
  await target.click();
  const path = (await ringPath).filter(Boolean);
  const end = await target.evaluate((b) => [b.offsetLeft - 4, b.offsetTop - 4]);
  const last = path.at(-1);
  const between = path.filter(([x, y]) => Math.hypot(x - end[0], y - end[1]) > 3 && Math.hypot(x - path[0][0], y - path[0][1]) > 3).length;
  check("the colour ring slides to the picked colour (seen in between)", between >= 3 && last && Math.hypot(last[0] - end[0], last[1] - end[1]) < 1.5, { between, last, end });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await wait(800);

  const asked = await page.evaluate(() => document.querySelector("[data-confirm]")?.textContent?.trim() || "");
  if (asked) console.log("  · (closing the card asked:", JSON.stringify(asked.slice(0, 160)), ")");
  await page.goto(`${B}/teach/${cid}`);
  await page.waitForSelector('[data-node="j1"]');
  // Olive, in her room (Inbox → Olive): pressed she squashes; let go she hops, and her head moves after.
  await page.getByRole("button", { name: /Inbox/ }).first().click();
  await page.getByText("Olive", { exact: true }).first().click();
  await wait(1500);
  const big = await page.evaluate(() => [...document.querySelectorAll(".owl-lens[data-mood]")].findIndex((o) => o.offsetWidth >= 40));
  const owl = page.locator(".owl-lens[data-mood]").nth(Math.max(big, 0));
  if (big >= 0) {
    const ob = await owl.boundingBox();
    if (ob && ob.width > 20) {
      await page.mouse.move(ob.x + ob.width / 2, ob.y + ob.height / 2);
      await page.mouse.down();
      await wait(140);
      const squashed = await owl.evaluate((o) => o.querySelector("svg > g g[transform]")?.getAttribute("transform") ?? "");
      await page.mouse.up();
      const hop = await frames(page, () => { const g = document.querySelector(".owl-lens svg g[transform*='translate(50 84)']"); const m = g?.getAttribute("transform").match(/translate\(0 ([-\d.]+)\)/); return m ? +m[1] : 0; }, 700);
      const sxy = (squashed.match(/scale\(([\d.]+) ([\d.]+)\)/) || []).slice(1).map(Number);
      check("Olive squashes when pressed (wider and shorter)", sxy[0] > 1.02 && sxy[1] < 0.98, squashed);
      check("let go, she hops (goes up and comes down)", Math.min(...hop) < -4 && Math.abs(hop.at(-1)) < 0.5, { min: Math.min(...hop), last: hop.at(-1) });
    } else console.log("  · (no owl on screen big enough to press; skipped)");
  } else check("Olive's room shows her big enough to press", false, await page.evaluate(() => [...document.querySelectorAll(".owl-lens")].map((o) => o.offsetWidth)));

  await page.goto(`${B}/teach/${cid}`);
  await page.waitForSelector('[data-node="j1"]');
  // The course's Settings: the switch squashes, slides with no overshoot, and can be dragged across.
  await page.getByRole("tab", { name: "Settings", exact: true }).first().click();
  await page.getByRole("button", { name: "Class", exact: true }).click();
  const sw1 = page.getByRole("switch", { name: "Students can message each other" });
  await sw1.waitFor();
  const was = await sw1.getAttribute("aria-checked");
  const knobX = () => { const k = document.querySelector('[role="switch"][aria-label="Students can message each other"] span'); const m = k?.style.transform.match(/translateX\(([-\d.]+)px\) scale\(([-\d.]+), ([-\d.]+)\)/); return m ? [+m[1], +m[2], +m[3]] : null; };
  const slide = frames(page, knobX, 700);
  await sw1.click();
  const xs = (await slide).filter(Boolean);
  const now = await sw1.getAttribute("aria-checked");
  const goal = now === "true" ? 16 : 0;
  check("a click flips the switch", now !== was, { was, now });
  check("its knob slides there with no overshoot", xs.length > 5 && Math.abs(xs.at(-1)[0] - goal) < 0.3 && xs.every(([x]) => x >= -0.6 && x <= 16.6), xs.map((x) => x[0]).slice(0, 30));
  check("and squashes on the way (its scale moves)", xs.some(([, a, b]) => Math.abs(a - 1) > 0.03 || Math.abs(b - 1) > 0.03), xs.slice(0, 12));
  await wait(400);
  const kb = await sw1.boundingBox();
  const startX = now === "true" ? kb.x + kb.width - 10 : kb.x + 10;
  await page.mouse.move(startX, kb.y + kb.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) { await page.mouse.move(startX + (now === "true" ? -4 : 4) * i, kb.y + kb.height / 2); await wait(16); }
  await page.mouse.up();
  await wait(500);
  check("dragging the knob across flips it back (just once)", (await sw1.getAttribute("aria-checked")) === was, null);
  await ctx.close();
}

{
  // Less movement: no squash on a press, and the switch's knob is simply at its end.
  const { ctx, page } = await open(true);
  const btn = page.locator("button.press:visible").first();
  const bb = await btn.boundingBox();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.mouse.down();
  await wait(120);
  const sc = await btn.evaluate((el) => el.style.scale);
  await page.mouse.up();
  check("less movement: a press doesn't squash", !sc, sc);
  await page.getByRole("tab", { name: "Settings", exact: true }).first().click();
  await page.getByRole("button", { name: "Class", exact: true }).click();
  const sw1 = page.getByRole("switch", { name: "Students can message each other" });
  await sw1.waitFor();
  const xs = frames(page, () => { const k = document.querySelector('[role="switch"][aria-label="Students can message each other"] span'); const m = k?.style.transform.match(/translateX\(([-\d.]+)px\)/); return m ? +m[1] : null; }, 300);
  await sw1.click();
  const seen = (await xs).filter((x) => x !== null);
  check("less movement: the knob is simply at its end (no frames in between)", seen.every((x) => x === 0 || x === 16), seen.slice(0, 20));
  await ctx.close();
}

await browser.close();
check("no errors in the page", errors.length === 0, errors);
const bad = results.filter(([, ok]) => !ok);
console.log(`\n${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
