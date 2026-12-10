// Google files in cards, in a real browser against a running Questhand and real Google files (Questhand test - … in the
// owner's Drive). The teacher pastes links (the card takes the file's name; forms.gle becomes the form), turns on "each
// student their own copy", and sees Google's icon on the map only for a card that is nothing but the link. Students type
// in a shared sheet (it lands in Google), fill in and send a form, read a document and slides, get Make my copy, and
// see whose each file is: Shared with your class / Your own copy / Their own copy (teacher, classmates, the board).
// Full screen (Google's whole editor, Done over its corner) needs a visible window: E2E_HEADED=1.
//   node tests/e2e-google-embed.mjs [baseUrl]
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";

const B = process.argv[2] ?? "http://localhost:3000";
const run = randomBytes(3).toString("hex");
let passed = 0; const failed = [];
const ok = (n, c, d) => { if (c) passed++; else failed.push(`${n}${d !== undefined ? ` — ${JSON.stringify(d).slice(0, 300)}` : ""}`); console.log(`${c ? "  ✓" : "  ✗"} ${n}`); };

const SHEET = "https://docs.google.com/spreadsheets/d/1H6zOSUcLozvzyWA_BzGqT72pWhAbHngILtosRRukyTg/edit?gid=0#gid=0";
const SHEET_VIEW = "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit";
const SHEET_CSV = "https://docs.google.com/spreadsheets/d/1H6zOSUcLozvzyWA_BzGqT72pWhAbHngILtosRRukyTg/export?format=csv&gid=0";
const FORM_SHORT = "https://forms.gle/zzr7fsDVbJ8YvmrK6";
const DOC = "https://docs.google.com/document/d/1gxRLDOEOXWa3uPYwMlUzFq8Mg5qMy3-VsYbaY-ssObE/edit?tab=t.0";
const SLIDES = "https://docs.google.com/presentation/d/1tXAiJQledk2SNVlc-agxpXXYYHhyz2ncj8OGTqSz7wg/edit?slide=id.p#slide=id.p";
const PRIVATE = "https://docs.google.com/spreadsheets/d/15mbkkG1T1GNgbb1gnI43AowCgAkr2QAU7leq9CZmDK0/edit";

async function up(t, first, as) {
  const r = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `${t}-ge-${run}@example.test`, firstName: first, lastName: "X", as, password: randomBytes(10).toString("hex") }) });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0].slice(5);
}
const api = async (c, p, b) => { const r = await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie: `cd_s=${c}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, ...(await r.json().catch(() => ({}))) }; };

// A course: a blank card to paste into, a card with words and the sheet, the others made with their links.
const T = await up("t", "Tess", "teacher"), A = await up("ana", "Ana", "student"), Bn = await up("ben", "Ben", "student");
const made = await api(T, "/api/courses", { title: `Google ${run}`, start: "blank" });
const C = `/api/course/${made.id}`;
let course = (await api(T, C)).course;
const card = (id, title, att, x = {}) => ({ id, title, body: "", audience: { kind: "all" }, tools: [], attachments: att ? [{ id: `a-${id}`, kind: "link", ...att }] : [], type: "read", kind: "content", ...x });
const mods = [
  card("m-paste", "Paste here"),
  card("m-paste2", "View only here"),
  card("m-form", "Exit ticket"),
  card("m-sheet", "Our class in numbers", { url: SHEET, name: "Questhand test - class survey" }),
  card("m-words", "With words", { url: SHEET, name: "Class survey" }, { body: "Add your row." }),
  card("m-doc", "Reading", { url: DOC, name: "The water cycle" }),
  card("m-slides", "Slides", { url: SLIDES, name: "Persuasive writing" }),
  card("m-private", "Private", { url: PRIVATE }),
  card("m-copy", "Hand in your table", { url: SHEET, name: "Lab results template", each: true }, { type: "submit", kind: "answer", body: "Make your copy, then add its link." }),
  card("m-share", "Share your table", { url: SHEET, name: "Lab results template", each: true }, { type: "submit", kind: "answer", body: "Post your copy for the class.", peers: "comment", peersNow: true }),
];
const l0 = course.weeks[0].lessons[0];
await api(T, C, { op: "saveLesson", lesson: { ...l0, modules: mods } });
for (const m of mods) await api(T, C, { op: "deal", moduleId: m.id });
await api(T, C, { op: "setAccess", access: { joinOpen: true, selfJoin: "open" } });
const code = (await api(T, C)).course.joinCode;
const ana = (await api(A, "/api/auth", { action: "joinCode", code })).studentId;
const ben = (await api(Bn, "/api/auth", { action: "joinCode", code })).studentId;
if (process.env.E2E_KEEP) (await import("node:fs")).writeFileSync(process.env.E2E_KEEP, JSON.stringify({ T, A, Bn, course: made.id, ana, ben }));
const att = async (id) => (await api(T, C)).course.weeks[0].lessons[0].modules.find((m) => m.id === id)?.attachments ?? [];

const headed = process.env.E2E_HEADED === "1";
const browser = await chromium.launch({ channel: "chrome", headless: !headed });
const errors = [];
async function as(cookie) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  await ctx.addCookies([{ name: "cd_s", value: cookie, domain: new URL(B).hostname, path: "/" }]);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
}
const settle = (p, ms = 1200) => p.waitForTimeout(ms);

// —— Teacher ——
const t = await as(T);
await t.goto(`${B}/teach/${made.id}`); await settle(t, 5000);
// The map: Google's icon only on a card that is nothing but the link.
const icon = async (title) => t.locator("[data-node]").filter({ hasText: title }).first().evaluate((el) => !!el.querySelector('svg path[fill="#188038"]'));
ok("map: a card that is only a sheet shows Google Sheets' icon", await icon("Our class in numbers"));
ok("map: a card with words keeps its own icon", !(await icon("With words")));
ok("map: the card says Google Sheets, not Link", (await t.locator("[data-node]").filter({ hasText: "Our class in numbers" }).first().innerText()).toLowerCase().includes("google sheets"));
// Paste a forms.gle link into a blank card: it becomes the form, named after it.
const openCard = async (title) => { const c = t.locator(`[aria-label="Edit ${title}"]`).first(); await c.scrollIntoViewIfNeeded(); await c.click({ force: true }); await settle(t, 3000); };
await openCard("Paste here");
await t.locator("[data-editor-window]").getByRole("button", { name: "Link", exact: true }).first().click();
await t.getByLabel("Link", { exact: true }).fill(FORM_SHORT);
await t.getByRole("button", { name: "Add", exact: true }).click(); await settle(t, 5000);
// A dealt card's change waits for Update.
const update = async () => { await t.locator("[data-editor-window]").getByRole("button", { name: "Update", exact: true }).click(); await settle(t, 2500); };
await update();
await t.keyboard.press("Escape"); await settle(t, 1500);
let a = await att("m-paste");
ok("pasted forms.gle: saved as the form's own link", /^https:\/\/docs\.google\.com\/forms\/d\//.test(a[0]?.url ?? ""), a);
ok("…named after the form", a[0]?.name === "Questhand test - exit ticket", a);
// A view-only sheet pasted: its access is kept on the link.
await openCard("View only here");
await t.locator("[data-editor-window]").getByRole("button", { name: "Link", exact: true }).first().click();
await t.getByLabel("Link", { exact: true }).fill(SHEET_VIEW);
await t.getByRole("button", { name: "Add", exact: true }).click(); await settle(t, 5000);
await update();
if (await t.locator("[data-editor-window]").count()) { await t.keyboard.press("Escape"); await settle(t, 1500); }
a = await att("m-paste2");
ok("pasted a view-only sheet: access view kept", a[0]?.access === "view", a);
// A private sheet: one line says students may not open it; a shared one says nothing.
await openCard("Private");
if (process.env.E2E_SHOTS) await t.screenshot({ path: `${process.env.E2E_SHOTS}/editor-private.png` });
ok("editor: a private sheet says only people with access can open it", await t.locator("[data-editor-window]").getByText(/Only people with access can open it/).count() > 0);
ok("editor: Share it opens the file in Google", (await t.locator("[data-editor-window]").getByRole("link", { name: "Share it" }).first().getAttribute("href"))?.includes("docs.google.com"));
ok("editor: no Check again", (await t.locator("[data-editor-window]").getByRole("button", { name: "Check again" }).count()) === 0);
await t.evaluate(() => window.dispatchEvent(new Event("focus"))); await settle(t, 5000);
ok("editor: back on the page it's read again and still says so", await t.locator("[data-editor-window]").getByText(/Only people with access can open it/).count() > 0);
// Read again on return keeps what it found on the link: a change, so Update.
await update();
if (await t.locator("[data-editor-window]").count()) { await t.keyboard.press("Escape"); await settle(t, 1200); }
ok("read again on return: a private sheet keeps signin", (await att("m-private"))[0]?.access === "signin", await att("m-private"));
// The editor's row: the kind, and "Each student fills in their own copy" only for a sheet or document.
await openCard("Our class in numbers");
const row = t.locator("[data-editor-window]");
ok("editor: the row says Google Sheets", await row.getByText(/Google Sheets · cover/).first().isVisible());
await row.getByTitle("See it as students do").first().click(); await settle(t, 4000);
ok("editor: the file's thumbnail shows it as students do", (await t.locator("[data-google-full] iframe").getAttribute("src"))?.includes("rm=minimal"));
await t.locator("[data-google-full]").getByRole("button", { name: "Close" }).click(); await settle(t, 1500);
ok("…Close goes back to the editor", !(await t.locator("[data-google-full]").count()) && (await t.locator("[data-editor-window]").count()) > 0);
ok("editor: no message about access", !(await row.getByText(/can type in it|can only look|signed in to Google/).count()));
await row.getByText("Each student fills in their own copy").click(); await settle(t, 800); await update();
ok("editor: ticking it saves each", (await att("m-sheet"))[0]?.each === true, await att("m-sheet"));
if (!(await row.getByText("Each student fills in their own copy").count())) await openCard("Our class in numbers");
await row.getByText("Each student fills in their own copy").click(); await settle(t, 800); await update();
ok("editor: unticking it takes it off", !(await att("m-sheet"))[0]?.each, await att("m-sheet"));
if (await t.locator("[data-editor-window]").count()) { await t.keyboard.press("Escape"); await settle(t); }
await openCard("Paste here");
ok("editor: a form has no own-copy choice", !(await t.locator("[data-editor-window]").getByText("Each student fills in their own copy").count()));
await t.keyboard.press("Escape"); await settle(t);

// —— Ana, a student ——
const s = await as(A);
await s.goto(`${B}/learn/${made.id}/${ana}`); await settle(s, 4000);
for (let i = 0; i < 6; i++) { const p = s.locator("[data-lesson-pack]").first(); if (!(await p.count())) break; await p.click(); await s.keyboard.press("Escape"); await settle(s, 400); }
const open = async (p, title) => { const c = p.locator(`[aria-label^="${title},"]`).first(); await c.scrollIntoViewIfNeeded(); await c.click({ force: true }); await settle(p, 6000); };
const shut = async (p) => { await p.mouse.click(5, 5); await settle(p, 300); await p.keyboard.press("Escape"); await settle(p, 1500); };
const frame = (p, kind) => p.locator(`[data-google="${kind}"] iframe`).first();

await open(s, "View only here");
if (process.env.E2E_SHOTS) await s.screenshot({ path: `${process.env.E2E_SHOTS}/student-viewonly.png` });
ok("view-only sheet: no Shared label", !(await s.locator('[data-google="sheet"]').getByText("Shared with your class").count()));
ok("view-only sheet: no write-together note", !(await s.getByText(/Everyone in the class writes in this one sheet/).count()));
await shut(s);
await open(s, "Our class in numbers");
ok("sheet: in the card, cells only (rm=minimal)", (await frame(s, "sheet").getAttribute("src"))?.includes("rm=minimal"));
ok("sheet: Shared with your class", await s.getByText("Shared with your class").first().isVisible());
ok("sheet: says everyone writes in this one sheet", await s.getByText(/Everyone in the class writes in this one sheet/).first().isVisible());
ok("sheet: Full editor and Open in Google", (await s.getByRole("button", { name: "Full editor" }).count()) > 0 && (await s.getByRole("link", { name: /Open in Google/ }).count()) > 0);
// Type a row in the sheet, in the card: it lands in Google.
const token = `qh-${run}`;
const box = await frame(s, "sheet").boundingBox();
await s.mouse.click(box.x + 90, box.y + 196); await settle(s, 800);
await s.keyboard.type(token); await s.keyboard.press("Enter"); await settle(s, 4000);
const csv = await (await fetch(SHEET_CSV)).text();
ok("sheet: what Ana typed in the card is in the Google sheet", csv.includes(token), csv.slice(0, 200));
// Full editor: a layer over the whole page with Google's whole editor (and full screen where the browser allows).
{
  await s.bringToFront();
  await s.getByRole("button", { name: "Full editor" }).first().click(); await settle(s, 6000);
  const layer = s.locator("[data-google-full] iframe");
  ok("full editor: over the whole page, Google's whole editor (no rm=minimal)", (await layer.count()) > 0 && !(await layer.getAttribute("src"))?.includes("rm=minimal"));
  if (headed) ok("full editor: full screen too (a visible window)", await s.evaluate(() => !!document.fullscreenElement));
  if (process.env.E2E_SHOTS) await s.screenshot({ path: `${process.env.E2E_SHOTS}/full-editor.png` });
  ok("full editor: Done and whose it is, over Google's corner", await s.locator("[data-google-full]").getByRole("button", { name: "Done" }).isVisible() && await s.locator("[data-google-full]").getByText("Shared with your class").isVisible());
  await s.locator("[data-google-full]").getByRole("button", { name: "Done" }).click(); await settle(s, 3000);
  ok("Done: back to the card", !(await s.locator("[data-google-full]").count()) && !(await s.evaluate(() => !!document.fullscreenElement)) && (await frame(s, "sheet").getAttribute("src"))?.includes("rm=minimal"));
  ok("…and the card is still open", await frame(s, "sheet").count() > 0);
}
if (!headed) console.log("  · full screen itself not checked (E2E_HEADED=1 for a visible window)");
await shut(s);

await open(s, "Paste here");
const form = s.frameLocator('[data-google="form"] iframe');
ok("form: Your answers go to Google Forms", await s.getByText(/Your answers go to Google Forms/).first().isVisible());
await form.getByText("Getting there", { exact: true }).click({ timeout: 15000 }).catch(() => {});
await form.getByRole("button", { name: "Submit" }).click({ timeout: 15000 }).catch(() => {});
await settle(s, 4000);
ok("form: filled in and sent in the card", await form.getByText(/response has been recorded/i).count().catch(() => 0) > 0);
await shut(s);

await open(s, "Reading");
ok("document: preview to read", (await frame(s, "doc").getAttribute("src"))?.endsWith("/preview"));
ok("document: no label (nothing to write in)", !(await s.locator('[data-google="doc"]').getByText(/Shared with your class|own copy/).count()));
await shut(s);
await open(s, "Slides");
ok("slides: the embed player", (await frame(s, "slides").getAttribute("src"))?.includes("/embed?"));
await shut(s);
await open(s, "Private");
ok("a private sheet: still in a frame (Google asks to sign in there)", await frame(s, "sheet").count() > 0);
await shut(s);

await open(s, "Hand in your table");
const copyLink = s.getByRole("link", { name: /Make my copy/ });
ok("own copy: Make my copy, to Google's /copy", (await copyLink.getAttribute("href"))?.endsWith("/copy"));
ok("own copy: no shared sheet in the card", !(await s.locator('[data-google="sheet"]').count()));
// The two steps: Make my copy, then paste the copy's link right here.
const steps = s.locator('[data-copy-box="steps"]');
ok("own copy: two steps, with a place to paste the copy's link", (await steps.count()) > 0 && (await steps.getByLabel("Your copy’s link").count()) > 0);
const paste = async (url) => { await steps.getByLabel("Your copy’s link").fill(url); await steps.getByRole("button", { name: "Add" }).click(); await settle(s, 4000); };
await paste(FORM_SHORT);
ok("pasting a link that isn't a sheet: says so", (await steps.getByText(/isn’t a Google Sheets link/).count()) > 0);
await paste(SHEET);
ok("pasting the template itself: says it's the template", (await steps.getByText(/That’s the template/).count()) > 0);
ok("…and adds nothing", !((await api(A, `${C}?as=${ana}`)).progress?.[ana]?.["m-copy"]?.work?.length));
await paste(PRIVATE);
await s.locator('[data-copy-box="done"]').waitFor({ timeout: 15000 }).catch(() => {});
if (process.env.E2E_SHOTS) await s.screenshot({ path: `${process.env.E2E_SHOTS}/copy-added.png` });
ok("pasting her copy: it's in her work", ((await api(A, `${C}?as=${ana}`)).progress?.[ana]?.["m-copy"]?.work ?? []).some((w) => w.url === PRIVATE));
ok("…the steps becomes one line: in your work below", (await s.locator('[data-copy-box="done"]').getByText(/Your copy, added to your work/).count()) > 0);
ok("…and says her teacher can't open it yet (it's private)", (await s.locator('[data-copy-box="done"]').getByText(/So your teacher can, in Google/).count()) > 0);
ok("…her copy shows in her work as Your own copy", (await s.getByText("Your own copy").count()) > 0);
ok("…in the box, filled in right there (one frame, not repeated in her files)", (await s.locator('[data-copy-box="done"] [data-google="sheet"]').count()) === 1 && (await s.locator('[data-google="sheet"]').count()) === 1);
await s.locator('[data-copy-box="done"]').getByRole("button", { name: "Take your copy out of your work" }).click(); await settle(s, 3000);
ok("taking it out: back to the two steps", (await s.locator('[data-copy-box="steps"]').count()) > 0 && !((await api(A, `${C}?as=${ana}`)).progress?.[ana]?.["m-copy"]?.work ?? []).length);
await paste(PRIVATE);
await shut(s);
await api(A, C, { op: "setProgress", studentId: ana, moduleId: "m-copy", status: "done" });
// On the discussion card, her copy goes in through the API (the test sheet stands in for it).
for (const id of ["m-share"]) {
  await api(A, C, { op: "addWork", studentId: ana, moduleId: id, attachment: { kind: "link", url: SHEET, name: "Copy of Lab results template" } });
  await api(A, C, { op: "setProgress", studentId: ana, moduleId: id, status: "done" });
}
await s.goto(`${B}/learn/${made.id}/${ana}?card=m-copy`); await settle(s, 7000);
await s.getByText("Your own copy").first().waitFor({ timeout: 10000 }).catch(() => {});
if (process.env.E2E_SHOTS) await s.screenshot({ path: `${process.env.E2E_SHOTS}/student-handed-in.png` });
ok("her work: Your own copy", (await s.getByText("Your own copy").count()) > 0);
ok("her work: tells her how her teacher can open it", (await s.getByText(/So your teacher can, in Google|So your teacher can open it/).count()) > 0);
await shut(s);
await s.goto(`${B}/learn/${made.id}/${ana}/board`); await settle(s, 5000);
ok("her board: Your own copy", (await s.getByText("Your own copy").count()) > 0);

// —— Ben, a classmate (the card lets classmates see each other's pages) ——
await api(Bn, C, { op: "setProgress", studentId: ben, moduleId: "m-share", status: "done", output: "Mine is done too." });
const b = await as(Bn);
await b.goto(`${B}/learn/${made.id}/${ben}`); await settle(b, 4000);
for (let i = 0; i < 6; i++) { const p = b.locator("[data-lesson-pack]").first(); if (!(await p.count())) break; await p.click(); await b.keyboard.press("Escape"); await settle(b, 400); }
await open(b, "Share your table");
await b.getByText("Their own copy").first().waitFor({ timeout: 10000 }).catch(() => {});
ok("a classmate sees it as Their own copy", (await b.getByText("Their own copy").count()) > 0);
ok("…never as Shared", !(await b.locator('[data-google="sheet"]').getByText("Shared with your class").count()));

// —— The teacher reads Ana's work ——
await t.goto(`${B}/teach/${made.id}?tab=students`); await settle(t, 5000);
await t.getByRole("button", { name: /Ana X/ }).first().click().catch(() => {}); await settle(t, 3000);
await t.getByTitle(/^Hand in your table/).first().click().catch(() => {}); await settle(t, 6000);
if (process.env.E2E_SHOTS) await t.screenshot({ path: `${process.env.E2E_SHOTS}/teacher-homework.png` });
ok("teacher: Their own copy", (await t.getByText("Their own copy").count()) > 0);
ok("teacher: never Shared on a student's copy", !(await t.getByText("Shared with your class").count()));

// A browser that can't put a page in full screen (an iPhone): Full editor opens Google's editor in a new tab.
{
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx.addInitScript(() => { Object.defineProperty(Document.prototype, "fullscreenEnabled", { get: () => false }); });
  await ctx.addCookies([{ name: "cd_s", value: A, domain: new URL(B).hostname, path: "/" }]);
  const p = await ctx.newPage();
  await p.goto(`${B}/learn/${made.id}/${ana}?card=m-sheet`); await settle(p, 7000);
  await p.getByRole("button", { name: "Full editor" }).first().click(); await settle(p, 4000);
  if (process.env.E2E_SHOTS) await p.screenshot({ path: `${process.env.E2E_SHOTS}/no-fullscreen.png` });
  ok("no full screen: Full editor still opens, over the window", (await p.locator("[data-google-full] iframe").count()) > 0);
  // (Esc reaches the page when it has the keys, not Google's frame.)
  await p.locator("[data-google-full]").getByRole("button", { name: "Done" }).focus();
  await p.keyboard.press("Escape"); await settle(p, 1500);
  ok("…and Esc closes it", !(await p.locator("[data-google-full]").count()));
  await ctx.close();
}

ok("no page errors", errors.length === 0, errors);
await browser.close();
console.log(`\n${passed} passed, ${failed.length} failed${failed.length ? `\n${failed.map((f) => `  ✗ ${f}`).join("\n")}` : ""}`);
process.exit(failed.length ? 1 : 0);
