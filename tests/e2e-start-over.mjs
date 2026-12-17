// Student View's "Start over <week>" clears only the cards of the week on screen (the one picked on the left, else this
// week; other weeks' work and choices stay, as they would for the student); "Start all over", beside a demo student in
// Students, clears everything. Both ask first.
//   node tests/e2e-start-over.mjs [baseUrl]
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";
const B = process.argv[2] ?? "http://localhost:3000", run = randomBytes(3).toString("hex");
const SHOTS = process.env.SHOTS ?? "/tmp";
let passed = 0; const failed = [];
const ok = (n, c, d) => { if (c) passed++; else failed.push(`${n} ${JSON.stringify(d ?? "")}`); console.log(`${c ? "  ✓" : "  ✗"} ${n}`); };
const r0 = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `t-so-${run}@example.test`, firstName: "Tess", lastName: "X", password: `pw-${run}-long`, role: "teacher" }) });
const T = r0.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0].slice(5);
const api = async (p, b) => (await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie: `cd_s=${T}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined })).json();
const card = (id, title) => ({ id, title, body: "Hi", audience: { kind: "all" }, tools: [], attachments: [], type: "read", kind: "content" });
const made = await api("/api/courses", { title: `Start over ${run}`, start: "blank" }), C = `/api/course/${made.id}`;
let c = (await api(C)).course;
await api(C, { op: "addWeek", follow: c.weeks[0].id });
c = (await api(C)).course;
const [w1, w2] = c.weeks;
await api(C, { op: "saveLessons", lessons: [{ ...w1.lessons[0], modules: [card("m-1", "Week 1 card")] }, { ...w2.lessons[0], modules: [card("m-2", "Week 2 card")] }] });
await api(C, { op: "setCurrentLesson", lessonId: w2.lessons[0].id });
// A third week whose day hasn't come: students wait for it; the teacher, in Student View, doesn't.
await api(C, { op: "addWeek", follow: w2.id });
c = (await api(C)).course;
const w3 = c.weeks[2];
const later = (() => { const d = new Date(Date.now() + 20 * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
// (Local days: the page counts today where the browser is.)
const day = (n) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
await api(C, { op: "saveLessons", lessons: [{ ...c.weeks[0].lessons[0], date: day(-7) }, { ...c.weeks[1].lessons[0], date: day(0) }, { ...w3.lessons[0], date: later, modules: [card("m-3", "Week 3 card")] }] });
const add = await api(C, { op: "addDemoStudent", name: "Demo Dana" });
const sid = add.studentId;
ok("a demo student", !!sid, add);
for (const id of ["m-1", "m-2", "m-3"]) await api(C, { preview: true, op: "setProgress", studentId: sid, moduleId: id, status: "done" });
const prog = async () => (await api(C)).progress?.[sid] ?? {};
let p0 = await prog();
ok("work in all three weeks", ["m-1", "m-2", "m-3"].every((id) => p0[id]?.status === "done"), p0);
const name = (w) => w.title.split(" · ")[0];

const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
await ctx.addCookies([{ name: "cd_s", value: T, domain: new URL(B).hostname, path: "/" }]);
const p = await ctx.newPage();
await p.goto(`${B}/learn/${made.id}/${sid}?preview=1`); await p.waitForTimeout(5000);
await p.mouse.move(5, 450); await p.waitForTimeout(900);
const w3btn = p.locator('nav[aria-label="Weeks"] button', { hasText: "Lesson 3" });
ok("in Student View a later week is open to the teacher", await w3btn.count() === 1 && await w3btn.isEnabled());
await p.screenshot({ path: `${SHOTS}/preview-later-week.png` });
await w3btn.click(); await p.waitForTimeout(1500);
ok("and shows that week", await p.locator(`[data-row="${w3.lessons[0].id}"]`).count() === 1);
await p.mouse.move(700, 400); await p.waitForTimeout(800);
// Looking at Week 3: Start over is for Week 3, and clears only its cards.
let btn = p.getByRole("button", { name: `Start over ${name(w3)}` });
ok("the button names the week on screen", await btn.count() === 1, name(w3));
await btn.click(); await p.waitForTimeout(700);
ok("it asks first, naming the week", await p.getByText(`Start ${name(w3)} over?`).count() === 1);
await p.screenshot({ path: `${SHOTS}/startover-ask.png` });
await p.getByRole("button", { name: `Start over ${name(w3)}` }).last().click(); await p.waitForTimeout(2500);
p0 = await prog();
ok("the week on screen starts over", !p0["m-3"] || p0["m-3"].status !== "done", p0["m-3"]);
ok("this week's and last week's work stay", p0["m-2"]?.status === "done" && p0["m-1"]?.status === "done", p0);

// Back on this week: the button follows, and clears this week only.
await p.getByText("Back to this week").first().click(); await p.waitForTimeout(1500);
await p.mouse.move(700, 400); await p.waitForTimeout(600);
btn = p.getByRole("button", { name: `Start over ${name(w2)}` });
ok("back on this week, it names this week", await btn.count() === 1, name(w2));
await btn.click(); await p.waitForTimeout(700);
await p.getByRole("button", { name: `Start over ${name(w2)}` }).last().click(); await p.waitForTimeout(2500);
p0 = await prog();
ok("this week's card starts over", !p0["m-2"] || p0["m-2"].status !== "done", p0["m-2"]);
ok("last week's work stays", p0["m-1"]?.status === "done", p0["m-1"]);

// The map on Week 3: Student View opens on Week 3.
await p.goto(`${B}/teach/${made.id}?lesson=${w3.lessons[0].id}`); await p.waitForTimeout(5000);
await p.evaluate(() => { const m = document.querySelector("[data-map-inner]")?.closest("[class*='overflow']") ?? [...document.querySelectorAll("div")].find((d) => d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY !== "visible"); if (m) m.scrollTop = m.scrollHeight; });
await p.waitForTimeout(800);
await p.getByRole("button", { name: "Student View" }).click(); await p.waitForTimeout(600);
const hrefs = await p.locator('[role="menuitem"][href]').evaluateAll((as) => as.map((a) => a.getAttribute("href")));
ok("Student View's links carry the map's lesson", hrefs.length > 0 && hrefs.every((h) => h.includes(`lesson=${w3.lessons[0].id}`)), hrefs);
await p.goto(`${B}${hrefs.find((h) => h.includes(sid))}`); await p.waitForTimeout(5000);
ok("and it opens on Week 3", await p.locator(`[data-row="${w3.lessons[0].id}"]`).count() === 1 && await p.getByText("Back to this week").count() === 1);
await p.screenshot({ path: `${SHOTS}/preview-from-map.png` });

// Students: Start all over, beside the demo student.
await p.goto(`${B}/teach/${made.id}?tab=students&who=${sid}`); await p.waitForTimeout(4500);
let all = p.getByRole("button", { name: "Start all over" });
if (!(await all.count())) { await p.getByText("Demo Dana").first().click().catch(() => {}); await p.waitForTimeout(1500); all = p.getByRole("button", { name: "Start all over" }); }
ok("Students has Start all over beside the demo student", await all.count() === 1);
await all.click(); await p.waitForTimeout(700);
ok("it asks first", await p.getByText("Start Demo Dana all over?").count() === 1);
await p.screenshot({ path: `${SHOTS}/startover-all-ask.png` });
await p.getByRole("button", { name: "Start all over" }).last().click(); await p.waitForTimeout(2500);
p0 = await prog();
ok("everything starts over", !p0["m-1"] && !p0["m-2"], p0);
console.log(`${passed} passed, ${failed.length} failed`); for (const f of failed) console.log("✗", f);
await b.close(); process.exit(failed.length ? 1 : 0);
