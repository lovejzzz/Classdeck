// The Shelf (lib/shelf.ts): a card put on it from its ⋯ makes the Shelf, last on the map with a square sign; it has no
// number or days and is never today's; + Week goes above it; students see it under this week; the weeks down the left
// edge show each lesson's count; taking the last card off makes it go.
//   node tests/e2e-shelf.mjs [baseUrl]
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";
const B = process.argv[2] ?? "http://localhost:3000", run = randomBytes(3).toString("hex");
const SHOTS = process.env.SHOTS ?? "/tmp";
let passed = 0; const failed = [];
const ok = (n, c, d) => { if (c) passed++; else failed.push(`${n} ${JSON.stringify(d ?? "")}`); console.log(`${c ? "  ✓" : "  ✗"} ${n}`); };
async function up(t, role) {
  const r = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `${t}-sh-${run}@example.test`, firstName: t === "t" ? "Tess" : "Sam", lastName: "X", password: `pw-${run}-long`, role }) });
  return r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0].slice(5);
}
const api = async (c, p, b) => (await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie: `cd_s=${c}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined })).json();
const card = (id, title, extra = {}) => ({ id, title, body: "Hi", audience: { kind: "all" }, tools: [], attachments: [], type: "read", kind: "content", ...extra });
const T = await up("t", "teacher"), S = await up("s", "student");
const made = await api(T, "/api/courses", { title: `Shelf ${run}`, start: "blank" }), C = `/api/course/${made.id}`;
const get = async () => (await api(T, C)).course;
// Two weeks, two lessons each; the first week's lessons done-able.
let c = await get();
const w1 = c.weeks[0];
await api(T, C, { op: "addLesson", weekId: w1.id });
await api(T, C, { op: "addWeek", follow: w1.id });
c = await get();
const [l1, l2] = c.weeks[0].lessons, l3 = c.weeks[1].lessons[0];
await api(T, C, { op: "addLesson", weekId: c.weeks[1].id });
c = await get();
const l4 = c.weeks[1].lessons[1];
await api(T, C, { op: "saveLessons", lessons: [
  { ...l1, modules: [card("m-1", "Read it"), card("m-j", "My journal")] },
  { ...l2, modules: [card("m-2", "Watch")] },
  { ...l3, modules: [card("m-3", "Spot the glare"), card("m-4", "Try two spots")] },
  { ...l4, modules: [card("m-5", "Draw it")] },
] });
for (const id of ["m-1", "m-j", "m-2", "m-3", "m-4", "m-5"]) await api(T, C, { op: "deal", moduleId: id });
await api(T, C, { op: "setCurrentLesson", lessonId: l3.id });
const before = (await get()).weeks.flatMap((w) => w.lessons.map((l) => l.title));

// —— Onto the Shelf ——
let r = await api(T, C, { op: "toShelf", moduleId: "m-j" });
ok("toShelf works", r.ok === true, r);
c = await get();
const last = c.weeks[c.weeks.length - 1];
ok("the Shelf is the last week", last.shelf === true && last.lessons.length === 1 && last.lessons[0].shelf === true, last);
ok("the journal is on it, remembering where it came from", last.lessons[0].modules.map((m) => m.id).join() === "m-j" && last.lessons[0].modules[0].shelfFrom === l1.id);
ok("the other lessons keep their names", JSON.stringify(c.weeks.filter((w) => !w.shelf).flatMap((w) => w.lessons.map((l) => l.title))) === JSON.stringify(before), c.weeks.map((w) => w.lessons.map((l) => l.title)));
ok("today isn't the Shelf", c.currentLessonId === l3.id);
r = await api(T, C, { op: "setCurrentLesson", lessonId: last.lessons[0].id });
ok("the Shelf can't be made today's", (await get()).currentLessonId === l3.id);
// + Week after the last week: above the Shelf.
r = await api(T, C, { op: "addWeek", follow: c.weeks[1].id });
c = await get();
ok("+ Week goes above the Shelf", c.weeks.length === 4 && c.weeks[3].shelf === true && !c.weeks[2].shelf, c.weeks.map((w) => w.title));
// The new week's lesson is "Lesson 5": the Shelf takes no number.
ok("the new week's lesson is numbered past the Shelf", c.weeks[2].lessons[0].title === "Lesson 5", c.weeks[2].lessons[0].title);
// Deleting the Shelf's week is refused (it goes by itself).
r = await api(T, C, { op: "deleteWeek", weekId: c.weeks[3].id });
ok("the Shelf's week can't be deleted", r.ok === false, r);
// A card that deals a card in a later lesson can't go on the Shelf (its path would run backwards).
c = await get();
const L1 = c.weeks[0].lessons[0];
await api(T, C, { op: "saveLesson", lesson: { ...L1, modules: L1.modules.map((m) => (m.id === "m-1" ? { ...m, type: "practice", kind: "question", questions: [{ id: "q1", text: "Ready?", options: ["Yes", "No"], next: [["m-5"], null] }] } : m)) } });
r = await api(T, C, { op: "toShelf", moduleId: "m-1" });
ok("a card whose answer deals a later card can't go on the Shelf", r.ok === false, r);
// (That path off again.)
c = await get();
await api(T, C, { op: "saveLesson", lesson: { ...c.weeks[0].lessons[0], modules: c.weeks[0].lessons[0].modules.map((m) => (m.id === "m-1" ? card("m-1", "Read it") : m)) } });
// The empty new week goes (so the map is as before).
c = await get();
await api(T, C, { op: "deleteWeek", weekId: c.weeks[2].id });

// —— Students ——
await api(T, C, { op: "setAccess", access: { joinOpen: true, selfJoin: "open" } });
await api(S, "/api/auth", { action: "joinCode", code: (await get()).joinCode });
c = await get();
const sid = c.students.find((s) => !s.demo).id;
await api(S, C, { op: "setProgress", studentId: sid, moduleId: "m-2", status: "done" });
const seen = (await api(S, `${C}?as=${sid}`)).course;
ok("the student gets the Shelf", seen?.weeks?.some((w) => w.shelf && w.lessons[0].modules.some((m) => m.id === "m-j")), seen?.weeks?.map((w) => w.title));
ok("the student's today isn't the Shelf", seen?.currentLessonId === l3.id, seen?.currentLessonId);
ok("the student isn't told where it came from", !JSON.stringify(seen).includes("shelfFrom"));

const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
const host = new URL(B).hostname;
// The student's Today: this week, then the Shelf.
await ctx.addCookies([{ name: "cd_s", value: S, domain: host, path: "/" }]);
let p = await ctx.newPage();
await p.goto(`${B}/learn/${made.id}/${sid}`); await p.waitForTimeout(5000);
// (Lesson packs: open any sealed ones.)
for (let i = 0; i < 4; i++) { const pack = p.locator("[data-lesson-pack]").first(); if (!(await pack.count())) break; await pack.click().catch(() => {}); await p.waitForTimeout(1200); await p.keyboard.press("Enter"); await p.waitForTimeout(4000); }
await p.mouse.move(700, 300); await p.waitForTimeout(500);
ok("Today shows the Shelf", await p.locator("#shelf").count() === 1);
ok("Today shows this week's two lessons", await p.locator(`[data-row="${l3.id}"]`).count() === 1 && await p.locator(`[data-row="${l4.id}"]`).count() === 1);
await p.screenshot({ path: `${SHOTS}/shelf-student-today.png`, fullPage: true });
// The weeks down the left edge.
console.log("    (at the edge:", await p.evaluate(() => { const e = document.elementFromPoint(5, 450); return e ? e.outerHTML.slice(0, 160) : null; }), ")");
await p.mouse.move(5, 450); await p.waitForTimeout(900);
const nav = p.locator('nav[aria-label="Weeks"]');
ok("the weeks slide out at the left edge", await nav.isVisible() && (await nav.evaluate((n) => getComputedStyle(n).opacity)) === "1");
const l2Count = nav.locator("button", { hasText: "Lesson 2" }).locator(".text-ok");
ok("a finished lesson's count is green", await l2Count.count() === 1);
const l1Count = nav.locator("button", { hasText: "Lesson 1" }).locator(".text-\\[\\#b7791f\\]");
ok("an earlier lesson with cards left is amber", await l1Count.count() === 1);
ok("no “to do” words in the list", !(await nav.innerText()).includes("to do"));
ok("only today's lesson is lit", await nav.locator("button.bg-\\[\\#eef0fb\\]").count() === 1);
await p.screenshot({ path: `${SHOTS}/shelf-student-weeks.png` });
console.log("    (before the click: opacity", await nav.evaluate((n) => getComputedStyle(n).opacity), (await nav.locator("button", { hasText: "Lesson 1" }).boundingBox()), ")");
await p.mouse.move(5, 450); await p.waitForTimeout(700);
await nav.locator("button", { hasText: "Lesson 1" }).click({ timeout: 8000 }); await p.waitForTimeout(1500);
ok("picking Lesson 1 shows Week 1", await p.locator(`[data-row="${l1.id}"]`).count() === 1 && await p.getByText("Back to this week").count() === 1);
ok("the Shelf is still there", await p.locator("#shelf").count() === 1);
await p.mouse.move(700, 300); await p.waitForTimeout(800);
await p.screenshot({ path: `${SHOTS}/shelf-student-week1.png`, fullPage: true });
await p.getByText("Back to this week").click(); await p.waitForTimeout(1000);
ok("Back to this week", await p.locator(`[data-row="${l3.id}"]`).count() === 1);
// Phone: chips.
await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(800);
ok("on a phone the weeks are chips", await p.locator('[role="tablist"][aria-label="Weeks"]').isVisible());
await p.screenshot({ path: `${SHOTS}/shelf-student-phone.png` });
await p.close();

// The teacher's map: the square Shelf sign, last.
await ctx.clearCookies();
await ctx.addCookies([{ name: "cd_s", value: T, domain: host, path: "/" }]);
p = await ctx.newPage();
await p.goto(`${B}/teach/${made.id}`); await p.waitForTimeout(5000);
c = await get();
const shelfId = c.weeks[c.weeks.length - 1].lessons[0].id;
ok("the map shows the Shelf's sign", await p.locator(`[data-sign="${shelfId}"]`).count() === 1);
ok("no week sign for the Shelf", await p.locator(`[data-sign="${c.weeks[c.weeks.length - 1].id}"]`).count() === 0);
ok("the Shelf's sign has no right point", await p.locator(`[data-out="${shelfId}"]`).count() === 0);
await p.locator(`[data-lesson-band="${shelfId}"]`).scrollIntoViewIfNeeded(); await p.waitForTimeout(600);
await p.screenshot({ path: `${SHOTS}/shelf-teacher-map.png` });
// A card's ⋯: Put on the Shelf.
await p.goto(`${B}/teach/${made.id}?card=m-4`); await p.waitForTimeout(4500);
await p.getByLabel("More actions").click(); await p.waitForTimeout(400);
ok("⋯ offers Put on the Shelf", await p.getByRole("menuitem", { name: "Put on the Shelf" }).count() === 1);
await p.screenshot({ path: `${SHOTS}/shelf-teacher-menu.png` });
await p.getByRole("menuitem", { name: "Put on the Shelf" }).click(); await p.waitForTimeout(2500);
c = await get();
ok("it's on the Shelf now", c.weeks[c.weeks.length - 1].lessons[0].modules.some((m) => m.id === "m-4"));
await p.keyboard.press("Escape"); await p.waitForTimeout(1500);
await p.locator(`[data-lesson-band="${shelfId}"]`).scrollIntoViewIfNeeded(); await p.waitForTimeout(600);
await p.screenshot({ path: `${SHOTS}/shelf-teacher-map2.png` });
await p.close();

// —— Off the Shelf: back where they came from; the last one off takes the Shelf away ——
r = await api(T, C, { op: "offShelf", moduleId: "m-4" });
c = await get();
ok("off the Shelf: back to its lesson", r.ok === true && c.weeks.flatMap((w) => w.lessons).find((l) => l.id === l3.id).modules.some((m) => m.id === "m-4"));
r = await api(T, C, { op: "offShelf", moduleId: "m-j" });
c = await get();
ok("the last card off: the Shelf is gone", r.ok === true && !c.weeks.some((w) => w.shelf), c.weeks.map((w) => w.title));
ok("the journal is back in Lesson 1", c.weeks[0].lessons[0].modules.some((m) => m.id === "m-j" && !m.shelfFrom));
console.log(`${passed} passed, ${failed.length} failed`); for (const f of failed) console.log("✗", f);
await b.close(); process.exit(failed.length ? 1 : 0);
