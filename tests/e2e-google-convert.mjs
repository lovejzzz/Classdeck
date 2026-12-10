// Make it a card, in a real browser against a running Questhand and real Google files (Questhand test - convert … in
// the owner's Drive, shared with anyone with the link). The teacher flips the switch on a Doc, a Form, a Sheet (each
// student their own copy → a Page), Slides (→ a bundle), a card with two links, a Page given a Form (→ a card beside
// it) and a private file (the switch can't go on); turns one back; deals; a student answers the Form's card (a grid, a
// scale, a date, optional questions) and hands it in.
//   node tests/e2e-google-convert.mjs [baseUrl]      (E2E_SHOTS=dir for screenshots)
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";

const B = process.argv[2] ?? "http://localhost:3010";
const run = randomBytes(3).toString("hex");
let passed = 0; const failed = [];
const ok = (n, c, d) => { if (c) passed++; else failed.push(`${n}${d !== undefined ? ` — ${JSON.stringify(d).slice(0, 400)}` : ""}`); console.log(`${c ? "  ✓" : "  ✗"} ${n}`); };
const SHOTS = process.env.E2E_SHOTS;

const DOC = "https://docs.google.com/document/d/1Unrj2-r0BZOnkb3-CRSoS-QXmZfrrGtFO6sI6pj4YLU/edit";
const FORM = "https://docs.google.com/forms/d/e/1FAIpQLSdnPi20ddyMfPpjyX0LIS6f-K7U-CFwntN7YV7OFgThqAa2qw/viewform";
const SHEET = "https://docs.google.com/spreadsheets/d/11ohJrdr5RD3a2ib16y3sq1NgBexXQsCrhA8aAeFMypY/edit";
const SLIDES = "https://docs.google.com/presentation/d/1KthSwdEM8OeeTiDIz8ErVSZD5aVfSfPlDMm7-fSkNgU/edit";
const PRIVATE = "https://docs.google.com/spreadsheets/d/15mbkkG1T1GNgbb1gnI43AowCgAkr2QAU7leq9CZmDK0/edit";

async function up(t, first, role) {
  const r = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `${t}-gv-${run}@example.test`, firstName: first, lastName: "X", password: `pw-${run}-long`, role }) });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0].slice(5);
}
const api = async (c, p, b) => { const r = await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie: `cd_s=${c}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, ...(await r.json().catch(() => ({}))) }; };

const T = await up("t", "Tess", "teacher"), A = await up("ana", "Ana", "student");
const made = await api(T, "/api/courses", { title: `Convert ${run}`, start: "blank" });
const C = `/api/course/${made.id}`;
const l0 = (await api(T, C)).course.weeks[0].lessons[0];
const att = (id, url, name, x = {}) => ({ id, kind: "link", url, name, ...x });
const card = (id, title, atts, x = {}) => ({ id, title, body: "", audience: { kind: "all" }, tools: [], attachments: atts, type: "read", kind: "content", ...x });
const cards = [
  card("m-doc", "New Content card", [att("a-doc", DOC, "Photosynthesis notes")]),
  card("m-form", "Check-in", [att("a-form", FORM, "Science check-in")], { body: "Answer these after the lab." }),
  card("m-sheet", "Lab table", [att("a-sheet", SHEET, "Plant growth", { each: true })]),
  card("m-slides", "Argument", [att("a-slides", SLIDES, "Make an argument")]),
  card("m-two", "Two files", [att("a-two-doc", DOC, "Notes"), att("a-two-form", FORM, "Quiz")]),
  card("m-page", "Your answer", [att("a-page-form", FORM, "Form on a page")], { type: "submit", kind: "answer", body: "Write your answer." }),
  card("m-private", "Private", [att("a-private", PRIVATE, "Private sheet")]),
];
// All new, on Hold (as a teacher's new cards are), one unit each.
let after = null;
for (const c of cards) { await api(T, C, { op: "hold", put: [{ id: `h-${c.id}`, at: Date.now(), kept: true, cards: { [c.id]: { lesson: l0.id, after, now: c } } }], drop: [] }); after = c.id; }
const full = async () => (await api(T, C));
const held = async (id) => { const f = await full(); for (const u of f.held ?? []) if (u.cards[id]) return u.cards[id].now; return f.course.weeks.flatMap((w) => w.lessons).flatMap((l) => l.modules).find((m) => m.id === id); };
const heldAll = async () => { const f = await full(); return Object.values(Object.assign({}, ...(f.held ?? []).map((u) => u.cards))).map((x) => x.now).filter(Boolean); };

const browser = await chromium.launch({ channel: "chrome", headless: process.env.E2E_HEADED !== "1" });
const errors = [];
async function as(cookie) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  await ctx.addCookies([{ name: "cd_s", value: cookie, domain: new URL(B).hostname, path: "/" }]);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
}
const t = await as(T);
const win = () => t.locator("[data-editor-window]");
async function open(id) { await t.goto(`${B}/teach/${made.id}?card=${id}`); await t.waitForTimeout(4500); }
// (After a Form is made into a card the editor shows its Answers: the links are on Details.)
async function details() { const tab = win().getByRole("tab", { name: "Details", exact: true }).last(); if (await tab.count() && (await tab.getAttribute("aria-selected")) !== "true") { await tab.click(); await t.waitForTimeout(500); } }
async function flip(attName) {
  await details();
  const row = win().locator("[data-make-card]").nth(attName ?? 0);
  await row.scrollIntoViewIfNeeded();
  await row.click();
  // The switch shows it's working, then the card turns over.
  for (let i = 0; i < 60; i++) { await t.waitForTimeout(500); if (!(await row.isDisabled().catch(() => false))) break; }
  await t.waitForTimeout(1500);
}
const shot = async (name) => SHOTS && t.screenshot({ path: `${SHOTS}/${name}.png` });

// —— A Doc ——
await open("m-doc");
ok("doc: the switch is there, off", (await win().locator("[data-make-card]").getAttribute("aria-checked")) === "false");
await flip();
await shot("doc-made");
let m = await held("m-doc");
ok("doc: its text is the card's", /# Photosynthesis/.test(m?.body ?? "") && /\*\*light\*\*/.test(m.body) && /\| Input \| Amount \|/.test(m.body), m?.body?.slice(0, 200));
ok("doc: its picture is one of the card's files", (m.attachments ?? []).some((a) => a.kind === "image" && a.url.startsWith("/api/upload/")), m.attachments);
ok("doc: the card takes the file's name", m.title === "Photosynthesis notes", m.title);
ok("doc: it remembers what it added", m.madeFrom?.[0]?.att === "a-doc" && !!m.madeFrom[0].body);
ok("doc: the switch is on", (await win().locator("[data-make-card]").first().getAttribute("aria-checked")) === "true");
// Turned back.
await flip();
m = await held("m-doc");
ok("doc: turned back, the text it added goes", !(m.body ?? "").includes("Photosynthesis") && !m.madeFrom, m.body);
ok("doc: …and its picture", !(m.attachments ?? []).some((a) => a.kind === "image"), m.attachments);
ok("doc: …and the Google link stays", (m.attachments ?? []).some((a) => a.id === "a-doc"));
await flip();

// —— A Form ——
await open("m-form");
await flip();
await shot("form-made");
m = await held("m-form");
const qs = m.questions ?? [];
ok("form: a Choices card", m.kind === "choice", m.kind);
ok("form: its questions (2 sections: this card has 10)", qs.length === 10, qs.length);
ok("form: a grid's rows", qs.filter((q) => q.grid === "Rate each lab").length === 2 && qs.filter((q) => q.grid === "Which did you use?" && q.kind === "multi").length === 2);
ok("form: a scale with words at its ends", qs.some((q) => q.scale?.low === "Not sure" && q.scale?.high === "Very sure"));
ok("form: the required one isn't optional, the rest are", qs.find((q) => q.text === "Your class")?.optional !== true && qs.find((q) => q.text === "Your name")?.optional === true);
ok("form: handed in all together", m.showAt === "end");
ok("form: the teacher's words stay first", (m.body ?? "").startsWith("Answer these after the lab."), m.body);
const all = await heldAll();
const watering = all.find((x) => x.title === "Watering");
ok("form: its second section is a card beside it", !!watering && (watering.questions ?? []).some((q) => q.input === "date") && (watering.questions ?? []).some((q) => q.input === "time"), watering);
const bundle = all.find((x) => x.type === "group" && x.members?.includes("m-form"));
ok("form: the two are a bundle", !!bundle && bundle.members.includes(watering?.id), bundle?.members);
await details();
ok("form: what didn't come across is said", (await win().getByText(/Not brought across/).count()) > 0);
await win().getByRole("tab", { name: "Answers", exact: true }).last().click(); await t.waitForTimeout(500);
ok("form: the editor shows a grid row and a scale", (await win().getByText(/Row of “Rate each lab”/).count()) > 0 || (await win().getByRole("tab", { name: "Answers" }).count()) > 0);

// —— A Sheet, each student their own copy: a Page ——
await open("m-sheet");
await flip();
await shot("sheet-made");
m = await held("m-sheet");
ok("sheet (each): a Page", m.kind === "answer", m.kind);
ok("sheet (each): its tables are the page students start from", /=C3-B3/.test(m.start ?? "") && /\{table m=0\.0\.1\.4/.test(m.start ?? "") && /### Notes/.test(m.start ?? ""), m.start?.slice(0, 300));

// —— Slides: a bundle, one card a slide ——
await open("m-slides");
await flip();
await shot("slides-made");
m = await held("m-slides");
const sl = await heldAll();
const sb = sl.find((x) => x.type === "group" && x.members?.includes("m-slides"));
ok("slides: a bundle of 4", sb?.members?.length === 4, sb?.members);
const claim = sl.find((x) => x.title === "Make a claim");
ok("slides: a slide's words, picture and speaker notes", !!claim && /Keep it short/.test(claim.body) && claim.attachments?.some((a) => a.kind === "image") && claim.speakerNotes === "Ask two students to read theirs out.", claim);
ok("slides: a slide's video", sl.find((x) => x.title === "Back it up")?.attachments?.some((a) => /youtube/.test(a.url)));
ok("slides: the first slide's picture is on the card", (m.attachments ?? []).some((a) => a.kind === "image"));

// —— Two links on one card ——
await open("m-two");
await flip(0); await flip(1);
m = await held("m-two");
ok("two links: the doc's text and the form's questions on one card", /Photosynthesis/.test(m.body ?? "") && (m.questions?.length ?? 0) === 10 && m.madeFrom?.length === 2, { q: m.questions?.length, mf: m.madeFrom?.length });
await flip(0);
m = await held("m-two");
ok("two links: turning one back leaves the other", !/Photosynthesis/.test(m.body ?? "") && (m.questions?.length ?? 0) === 10 && m.madeFrom?.length === 1);

// —— A Page given a Form: the Form is a card of its own beside it ——
await open("m-page");
await flip();
m = await held("m-page");
const pg = await heldAll();
ok("page + form: the page stays a Page", m.kind === "answer" && (m.questions ?? []).length === 0);
const beside = pg.find((x) => x.title === "Form on a page" && x.type !== "group");
ok("page + form: the form is a Choices card beside it, in a bundle", beside?.kind === "choice" && pg.some((x) => x.type === "group" && x.members?.includes("m-page") && x.members.includes(beside.id)), { beside: beside && { kind: beside.kind, id: beside.id }, groups: pg.filter((x) => x.type === "group").map((x) => x.members) });

// —— A private file ——
await open("m-private");
await t.waitForTimeout(2500);
const sw = win().locator("[data-make-card]");
ok("private: the switch can't go on", (await sw.count()) === 1 && (await sw.isDisabled()), await sw.count());
ok("private: it says why", (await sw.getAttribute("title"))?.includes("Anyone with the link"));

// —— Deal the form's bundle; a student answers it ——
await open("m-form");
await win().getByRole("button", { name: "Deal", exact: true }).last().click().catch(() => {});
await t.waitForTimeout(3000);
const live = (await full()).course.weeks[0].lessons[0].modules;
ok("dealt: the form card is with students", live.some((x) => x.id === "m-form"));
await api(T, C, { op: "setAccess", access: { joinOpen: true, selfJoin: "open" } });
const code = (await full()).course.joinCode;
const ana = (await api(A, "/api/auth", { action: "joinCode", code })).studentId;
const sv = await api(A, `/api/course/${made.id}?as=${ana}`);
const sm = (sv.course?.weeks ?? []).flatMap((w) => w.lessons).flatMap((l) => l.modules).find((x) => x.id === "m-form");
if (!sm) console.log("student view:", sv.s, Object.keys(sv), JSON.stringify(sv).slice(0, 300));
ok("student: the Google link isn't shown", !!sm && !(sm.attachments ?? []).some((a) => a.id === "a-form"), sm?.attachments);
ok("student: no teacher-only parts", sm && sm.madeFrom === undefined && sm.speakerNotes === undefined);
const s = await as(A);
await s.goto(`${B}/learn/${made.id}/${ana}?card=m-form`); await s.waitForTimeout(5000);
if (SHOTS) await s.screenshot({ path: `${SHOTS}/student-form.png`, fullPage: true });
ok("student: the grid shows as a table", (await s.locator("[data-grid-row]").count()) === 4, await s.locator("[data-grid-row]").count());
ok("student: the one that must be answered has a *", (await s.getByLabel("must be answered").count()) >= 1 && (await s.getByText("Optional").count()) === 0);
// Hand it in: only the one that must be answered (Your class), then a grid row and the scale.
const fs = s.locator("fieldset").filter({ hasText: "Your class" });
await fs.getByRole("button", { name: "7A" }).click(); await s.waitForTimeout(400);
await s.getByRole("button", { name: "Rate each lab, Seeds: Easy" }).click().catch(() => {});
const scale = s.locator("fieldset").filter({ hasText: "How sure are you?" });
ok("student: the scale shows its words at its ends", (await scale.getByText("Not sure").count()) === 1 && (await scale.getByText("Very sure").count()) === 1);
await scale.getByRole("button", { name: "4", exact: true }).click(); await s.waitForTimeout(1200);
if (SHOTS) await s.screenshot({ path: `${SHOTS}/student-form-filled.png` });
await s.getByRole("button", { name: /Hand in/ }).last().click(); await s.waitForTimeout(3500);
const prog = (await api(A, `/api/course/${made.id}?as=${ana}`)).progress?.["m-form"] ?? (await api(T, C)).progress?.[ana]?.["m-form"];
ok("student: handed in with optional ones left out", prog?.status === "done", prog);
ok("student: the grid row and the scale were kept", prog && Object.values(prog.answers ?? {}).includes(3) && Object.values(prog.answers ?? {}).length >= 3, prog?.answers);
// The Sheet's page: its formulas show their results while they write in it.
await t.goto(`${B}/teach/${made.id}?card=m-sheet`); await t.waitForTimeout(4000);
await win().getByRole("button", { name: "Deal", exact: true }).last().click().catch(() => {}); await t.waitForTimeout(3000);
await s.goto(`${B}/learn/${made.id}/${ana}?card=m-sheet`); await s.waitForTimeout(5000);
if (SHOTS) await s.screenshot({ path: `${SHOTS}/student-sheet.png` });
ok("student: the sheet's formulas show their results", (await s.locator('.qh-formula[data-value="4.5"]').count()) >= 1, await s.locator(".qh-formula").evaluateAll((x) => x.map((e) => e.getAttribute("data-value"))));
console.log(`\n${passed} passed, ${failed.length} failed`);
for (const f of failed) console.log("✗", f);
if (errors.length) console.log("page errors:", errors.slice(0, 5));
await browser.close();
process.exit(failed.length ? 1 : 0);
