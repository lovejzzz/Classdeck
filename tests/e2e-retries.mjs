// Retries (Access → Due: No retries / Allow retries × [n] times). A Choices card: answered again, the cards its first
// answers dealt stay; a Page: handed in once unless retries are allowed (a revision the teacher asks for still goes
// in). The editor's wheel, and the Due step's lines (Required / n tries / No due date).
//   node tests/e2e-retries.mjs [baseUrl]
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";
const B = process.argv[2] ?? "http://localhost:3000", run = randomBytes(3).toString("hex");
const SHOTS = process.env.SHOTS ?? "/tmp";
let passed = 0; const failed = [];
const ok = (n, c, d) => { if (c) passed++; else failed.push(`${n} ${JSON.stringify(d ?? "")}`); console.log(`${c ? "  ✓" : "  ✗"} ${n}`); };
async function up(t, role) {
  const r = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `${t}-rt-${run}@example.test`, firstName: t === "t" ? "Tess" : "Sam", lastName: "X", password: `pw-${run}-long`, role }) });
  return r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0].slice(5);
}
const api = async (c, p, b) => (await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie: `cd_s=${c}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined })).json();
const T = await up("t", "teacher"), S = await up("s", "student");
const made = await api(T, "/api/courses", { title: `Retries ${run}`, start: "blank" }), C = `/api/course/${made.id}`;
let c = (await api(T, C)).course;
const l = c.weeks[0].lessons[0];
const base = { audience: { kind: "all" }, tools: [], attachments: [] };
await api(T, C, { op: "saveLesson", lesson: { ...l, modules: [
  { ...base, id: "m-c", title: "Pick a spot", body: "Where would you set up camp?", type: "practice", kind: "choice", showAt: "end", questions: [{ id: "q1", text: "Where?", options: ["By the river", "On the hill"], next: [["m-r"], null] }] },
  { ...base, id: "m-r", title: "River safety", body: "Water rises at night.", type: "read", kind: "content" },
  { ...base, id: "m-p", title: "Your plan", body: "Write your camp plan.", type: "submit", kind: "answer" },
] } });
await api(T, C, { op: "setAccess", access: { joinOpen: true, selfJoin: "open" } });
await api(S, "/api/auth", { action: "joinCode", code: (await api(T, C)).course.joinCode });
c = (await api(T, C)).course;
const sid = c.students.find((s) => !s.demo).id;
const mine = async () => (await api(T, C)).progress?.[sid] ?? {};
const answerC = (choice) => api(S, C, { op: "handInAnswers", studentId: sid, moduleId: "m-c", answers: { q1: choice } });
const submitP = (text) => api(S, C, { op: "setProgress", studentId: sid, moduleId: "m-p", output: text, status: "done" });

// —— No retries (the default) ——
let r = await answerC(0);
ok("answered: the river card is dealt", r.ok !== false && (await mine())["m-c"]?.status === "done", r);
r = await api(S, C, { op: "retakeGroup", studentId: sid, moduleId: "m-c" });
ok("no retries: can't try again", r.ok === false, r);
r = await submitP("Tent by the trees.");
ok("page handed in", r.ok !== false);
r = await submitP("Tent by the river.");
ok("no retries: the page can't be handed in again", r.ok === false && /handed this in/.test(r.error ?? ""), r);
await api(T, C, { op: "review", studentId: sid, moduleId: "m-p", verdict: "revise", text: "Say where the water is." });
r = await submitP("Tent by the river, 20 m from the water.");
ok("a revision the teacher asked for still goes in", r.ok !== false, r);

// —— Allow retries × 2 ——
c = (await api(T, C)).course;
await api(T, C, { op: "saveLesson", lesson: { ...c.weeks[0].lessons[0], modules: c.weeks[0].lessons[0].modules.map((m) => (m.id === "m-c" || m.id === "m-p" ? { ...m, attempts: m.id === "m-c" ? 2 : 3 } : m)) } });
r = await api(S, C, { op: "retakeGroup", studentId: sid, moduleId: "m-c" });
ok("allowed: try again", r.ok !== false, r);
let p = await mine();
ok("its answer is cleared", p["m-c"]?.answers?.q1 === undefined && p["m-c"]?.status !== "done", p["m-c"]);
const seen = (await api(S, `${C}?as=${sid}`)).course;
const has = (id) => seen.weeks.some((w) => w.lessons.some((x) => x.modules.some((m) => m.id === id)));
ok("the river card it dealt stays", has("m-r"));
r = await answerC(1);
ok("answered again", r.ok !== false && (await mine())["m-c"]?.answers?.q1 === 1);
r = await api(S, C, { op: "retakeGroup", studentId: sid, moduleId: "m-c" });
ok("2 tries used: no more", r.ok === false && /used all/.test(r.error ?? ""), r);
r = await submitP("Another plan.");
ok("page with retries: handed in again", r.ok !== false, r);
r = await submitP("A third plan.");
ok("3 tries used: no more", r.ok === false && /used all/.test(r.error ?? ""), r);

// —— What the student sees ——
c = (await api(T, C)).course;
await api(T, C, { op: "saveLesson", lesson: { ...c.weeks[0].lessons[0], modules: c.weeks[0].lessons[0].modules.map((m) => (m.id === "m-c" ? { ...m, attempts: 3 } : m)) } });
const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: 2 });
const host = new URL(B).hostname;
await ctx.addCookies([{ name: "cd_s", value: S, domain: host, path: "/" }]);
let pg = await ctx.newPage();
await pg.goto(`${B}/learn/${made.id}/${sid}?card=m-c`); await pg.waitForTimeout(5000);
ok("student: Try again (1 left) on the Choices card", await pg.getByRole("button", { name: /Try again \(1 left\)/ }).count() === 1);
await pg.screenshot({ path: `${SHOTS}/retries-student-choice.png` });
await pg.goto(`${B}/learn/${made.id}/${sid}?card=m-p`); await pg.waitForTimeout(5000);
ok("student: the page reads as handed in, no Re-submit", await pg.getByRole("button", { name: /Re-submit|Submit/ }).count() === 0 && await pg.getByText("Your teacher can ask you to revise it").count() === 1);
await pg.screenshot({ path: `${SHOTS}/retries-student-page-spent.png` });
// A page with tries left.
c = (await api(T, C)).course;
await api(T, C, { op: "saveLesson", lesson: { ...c.weeks[0].lessons[0], modules: c.weeks[0].lessons[0].modules.map((m) => (m.id === "m-p" ? { ...m, attempts: 5 } : m)) } });
await pg.goto(`${B}/learn/${made.id}/${sid}?card=m-p`); await pg.waitForTimeout(5000);
ok("student: Re-submit (n left)", await pg.getByRole("button", { name: /Re-submit \(\d left\)/ }).count() === 1, await pg.getByRole("button", { name: /submit/i }).allInnerTexts());
await pg.screenshot({ path: `${SHOTS}/retries-student-page-left.png` });
await pg.close();

// —— The teacher's editor ——
await ctx.clearCookies();
await ctx.addCookies([{ name: "cd_s", value: T, domain: host, path: "/" }]);
pg = await ctx.newPage();
await pg.goto(`${B}/teach/${made.id}?card=m-p`); await pg.waitForTimeout(4500);
const win = pg.locator("[data-editor-window]");
await win.getByRole("tab", { name: "Access", exact: true }).first().click(); await pg.waitForTimeout(600);
await win.getByRole("button", { name: /^Due/ }).click(); await pg.waitForTimeout(600);
ok("Due panel: No retries / Allow retries", await win.getByRole("radio", { name: "Allow retries" }).count() === 1);
await win.getByRole("radio", { name: "No retries" }).click(); await pg.waitForTimeout(700);
await pg.screenshot({ path: `${SHOTS}/retries-teacher-none.png` });
await win.getByRole("radio", { name: "Allow retries" }).click(); await pg.waitForTimeout(800);
const wheel = win.getByRole("spinbutton", { name: "How many times" });
ok("the wheel appears at 2", await wheel.getAttribute("aria-valuenow") === "2");
const box = await wheel.boundingBox();
await pg.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await pg.mouse.wheel(0, 40); await pg.waitForTimeout(400);
ok("scrolling turns it to 3", await wheel.getAttribute("aria-valuenow") === "3");
await pg.waitForTimeout(800);
const due = await win.getByRole("button", { name: /^Due/ }).innerText();
ok("Due step: Required / 3 tries / No due date", /Required\s+3 tries\s+No due date/.test(due), due);
await pg.screenshot({ path: `${SHOTS}/retries-teacher-wheel.png` });
await pg.keyboard.press("Escape"); await pg.waitForTimeout(1200);
const upd = pg.getByRole("button", { name: /^Update/ }); if (await upd.count()) { await pg.locator("[data-confirm] button", { hasText: "Update" }).first().click(); await pg.waitForTimeout(1500); }
const saved = (await api(T, C)).course.weeks[0].lessons[0].modules.find((m) => m.id === "m-p");
ok("saved: 3 tries", saved?.attempts === 3, saved?.attempts);
console.log(`${passed} passed, ${failed.length} failed`); for (const f of failed) console.log("✗", f);
await b.close(); process.exit(failed.length ? 1 : 0);
