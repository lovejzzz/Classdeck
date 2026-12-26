// The Inbox closes in one smooth move (lib/glide, InboxCenter): it slides out by the right edge without coming back,
// fading or changing what it shows, while the page glides back to its full width; the same beside a course's map, over
// the page on a narrow screen, for a student, turned round midway, and with reduced motion.
//   node tests/e2e-inbox-slide.mjs [baseUrl]        (alone: it watches every frame)
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";
const B = process.argv[2] ?? "http://localhost:3000", run = randomBytes(3).toString("hex"), SHOTS = process.env.SHOTS;
let passed = 0; const failed = [];
const ok = (n, c, d) => { if (c) passed++; else failed.push(`${n} ${JSON.stringify(d ?? "")}`); console.log(`${c ? "  ✓" : "  ✗"} ${n}${c ? "" : ` ${JSON.stringify(d ?? "")}`}`); };
async function up(t, role) {
  const r = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `${t}-in-${run}@example.test`, firstName: "Tess", lastName: "X", password: `pw-${run}-long`, role }) });
  if (!r.ok) throw new Error(`signup ${r.status} ${await r.text()}`);
  return r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0].slice(5);
}
const api = async (c, p, b) => (await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie: `cd_s=${c}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined })).json();
const T = await up("t", "teacher"), S = await up("s", "student");
let first; for (let i = 0; i < 7; i++) { const m = await api(T, "/api/courses", { title: `Inbox ${i}`, start: "blank" }); first ??= m.id; }
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu"] });
const errs = [];
async function open(cookie, w, path, extra = {}, lab = true) {
  const x = await b.newContext({ viewport: { width: w, height: 900 }, ...extra });
  await x.addCookies([{ name: "cd_s", value: cookie, url: B }]);
  // (The New Year's welcome isn't what's looked at here.)
  await x.addInitScript(() => { const s = document.createElement("style"); s.textContent = ".ny-stage,.ny-door,[class^=ny-]{display:none!important}"; document.addEventListener("DOMContentLoaded", () => document.head.append(s)); });
  // (Olive v0.1, the Inbox beside the page, is switched on by the site's owner only: here the browser is told it's on.)
  if (lab) await x.route("**/api/assistants*", async (r) => { const a = await r.fetch(), j = await a.json().catch(() => null); if (j && r.request().method() === "GET") j.labs = ["olive01"]; await r.fulfill({ response: a, json: j }); });
  const p = await x.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(B + path); await p.waitForSelector('[aria-label^="Inbox,"]', { timeout: 40000 }); await p.waitForTimeout(1500);
  return p;
}
/** Press, and write down every frame for a while: the panel's left edge and opacity, and where the page's pieces are. */
const watch = (p, press, ms = 800) => p.evaluate(async ([press, ms]) => {
  const box = () => document.querySelector(".inbox-in, .inbox-out");
  const out = []; const t0 = performance.now(); const at = [...press];
  await new Promise((done) => { const f = () => {
    const t = performance.now() - t0;
    if (at.length && t >= at[0][0]) document.querySelector(at.shift()[1]).click();
    const s = box(), r = s?.getBoundingClientRect();
    out.push({ t: Math.round(t), x: r ? Math.round(r.left) : null, o: s ? +getComputedStyle(s).opacity : null, n: document.querySelectorAll(".inbox-in, .inbox-out, .misting").length,
      p: [...document.querySelectorAll("h1, main [data-course]")].slice(0, 6).map((e) => { const q = e.getBoundingClientRect(); return [Math.round(q.left), Math.round(q.top)]; }) });
    if (t < ms) requestAnimationFrame(f); else done();
  }; requestAnimationFrame(f); });
  return out;
}, [press, ms]);
const X = '[aria-label="Close inbox"]', I = '[aria-label^="Inbox,"]';
function judge(name, L, dir = 1) {
  const s = L.filter((f) => f.x !== null), xs = s.map((f) => f.x);
  const back = Math.max(0, ...xs.slice(1).map((x, i) => (xs[i] - x) * dir));
  ok(`${name}: one way only`, back <= 1, xs);
  ok(`${name}: never see-through, never drawn twice`, s.every((f) => f.o === 1) && L.every((f) => f.n <= 1), L.map((f) => [f.o, f.n]));
  ok(`${name}: ${dir > 0 ? "gone at the end" : "there at the end"}`, dir > 0 ? L.at(-1).x === null : L.at(-1).x !== null, L.at(-1));
  console.log(`    (longest frame ${Math.max(...L.slice(1).map((f, i) => f.t - L[i].t))} ms)`);
  // (A map's bar is centred only on a very wide page, so it has its whole way in the first moments of the slide.)
  // Each piece of the page goes straight to its place: never further from it than the frame before.
  const end = L.at(-1).p; let worst = 0, step = 0;
  for (let k = 0; k < end.length; k++) for (let i = 1; i < L.length; i++) { const d = (f) => Math.hypot((f.p[k]?.[0] ?? 0) - end[k][0], (f.p[k]?.[1] ?? 0) - end[k][1]); worst = Math.max(worst, d(L[i]) - d(L[i - 1])); step = Math.max(step, (d(L[i - 1]) - d(L[i])) / Math.max(16.7, L[i].t - L[i - 1].t) * 16.7); }
  const way = Math.max(...end.map((e, k) => Math.hypot(L[0].p[k][0] - e[0], L[0].p[k][1] - e[1])));
  ok(`${name}: the page goes straight back, no jump (way ${Math.round(way)} px, most in 1/60 s ${Math.round(step)})`, worst <= 2 && (way < 20 || name.startsWith("map") || step < way * 0.4), { worst, step, way });
}
{
  const p = await open(T, 1728, "/");
  ok("lab on: docked", await (async () => { judge("home, opening", await watch(p, [[60, I]]), -1); return p.evaluate(() => document.documentElement.classList.contains("inbox-docked")); })());
  if (SHOTS) { await p.screenshot({ path: `${SHOTS}/home-open.png` }); }
  judge("home, closing", await watch(p, [[60, X]]));
  // Turned round midway: opened again while it's leaving, it stays.
  await p.click(I); await p.waitForTimeout(700);
  await watch(p, [[40, X], [180, I]], 900);
  ok("opened again midway, it's open and can be used", await p.evaluate(() => !!document.querySelector("[role=dialog][aria-label=Inbox]") && !document.querySelector("[inert] .inbox-in") && document.documentElement.classList.contains("inbox-docked")));
  await watch(p, [[40, X]], 700);
  ok("nothing left behind", await p.evaluate(() => !document.documentElement.classList.contains("inbox-docked") && !document.documentElement.classList.contains("inbox-sliding") && !document.documentElement.style.getPropertyValue("--inbox-w") && getComputedStyle(document.body).paddingRight === "0px"));
  if (SHOTS) { await p.click(I); await p.waitForTimeout(700); await p.evaluate((s) => { document.querySelector(s).click(); }, X); await p.waitForTimeout(60); await p.evaluate(() => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 130; })); await p.screenshot({ path: `${SHOTS}/home-mid.png` }); }
}
{
  const p = await open(T, 1728, `/teach/${first}`);
  judge("map, opening", await watch(p, [[60, I]]), -1); judge("map, closing", await watch(p, [[60, X]]));
  ok("map: full width again", await p.evaluate(() => getComputedStyle(document.body).paddingRight === "0px"));
}
{ const p = await open(T, 900, "/"); await p.click(I); await p.waitForTimeout(700); judge("narrow, closing", await watch(p, [[60, X]])); }
{ const p = await open(S, 1440, "/", {}, false); await p.click(I); await p.waitForTimeout(700); judge("over the page (no lab), closing", await watch(p, [[60, X]])); }
{ const p = await open(T, 1728, "/", { reducedMotion: "reduce" }); await p.click(I); await p.waitForTimeout(400); const L = await watch(p, [[60, X]], 500); ok("reduced motion: it fades where it is, and goes", new Set(L.filter((f) => f.x !== null).map((f) => f.x)).size === 1 && L.at(-1).x === null, L.map((f) => f.x)); }
ok("no page errors", !errs.length, errs);
console.log(`\n${passed} passed, ${failed.length} failed`); failed.forEach((f) => console.log("✗", f.slice(0, 900)));
process.exit(failed.length ? 1 : 0);
