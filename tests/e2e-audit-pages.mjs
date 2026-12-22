// The page-side fixes from the 2026-12-21 audit, in a real browser (Google Chrome, headless):
//   8  a file still uploading holds the hand-in      10 two devices: the older copy isn't saved over the newer
//   11 signed out: Sign in opens a new tab           14 a drawing isn't lost to Esc or a press outside
//   19 an invite link survives a dropped connection  20 the home page says when it can't load
//   7  a bundle handed in offline stays open, the last page's writing kept
//   node tests/e2e-audit-pages.mjs [baseUrl]
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const B = process.argv[2] ?? "http://localhost:3000", run = randomBytes(3).toString("hex");
const rows = [];
const check = (n, c, d) => { rows.push([n, !!c]); console.log(c ? "  ✓" : "  ✗", n, c || d === undefined ? "" : JSON.stringify(d).slice(0, 300)); };
async function up(t, role) {
  const r = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `${t}-ap-${run}@example.test`, firstName: t === "t" ? "Tess" : "Sam", lastName: "Audit", password: randomBytes(12).toString("hex"), as: role }) });
  if (!r.ok) throw new Error(`signup ${r.status} ${await r.text()}`);
  return r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0].slice(5);
}
const api = async (c, p, b) => (await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie: `cd_s=${c}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined })).json();
const settle = (ms = 600) => new Promise((r) => setTimeout(r, ms));

const T = await up("t", "teacher"), S = await up("s", "student");
const made = await api(T, "/api/courses", { title: `Audit pages ${run}`, start: "blank" }), C = `/api/course/${made.id}`;
let c = (await api(T, C)).course;
const l = c.weeks[0].lessons[0];
const base = { audience: { kind: "all" }, tools: [], attachments: [] };
const page = (id, title) => ({ ...base, id, title, body: "Write here.", type: "submit", kind: "answer" });
await api(T, C, { op: "saveLesson", lesson: { ...l, modules: [
  page("m-p", "Your plan"), page("m-two", "Two devices"),
  { ...base, id: "m-wall", title: "Talk", body: "Say something.", type: "wall", kind: "discussion", wall: { posting: "students", comments: true, reactions: "likes", anonymous: false, approval: false } },
  { ...base, id: "g-b", title: "A bundle", body: "", type: "group", kind: "group", members: ["g-1", "g-2"] }, page("g-1", "Bundle page one"), page("g-2", "Bundle page two"),
] } });
await api(T, C, { op: "setAccess", access: { joinOpen: true, selfJoin: "open" } });
const sid = (await api(S, "/api/auth", { action: "joinCode", code: (await api(T, C)).course.joinCode })).studentId;
const mine = async (id) => (await api(T, C)).progress?.[sid]?.[id];

const browser = await chromium.launch({ channel: "chrome" });
const host = new URL(B).hostname;
async function as(cookie) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 } });
  if (cookie) await ctx.addCookies([{ name: "cd_s", value: cookie, domain: host, path: "/" }]);
  await watchToasts(ctx);
  const pg = await ctx.newPage();
  pg.errors = [];
  pg.on("pageerror", (e) => pg.errors.push(String(e)));
  return { ctx, pg };
}
// Every toast shown on the page since it loaded (they come and go).
const toastText = (pg) => pg.evaluate(() => (window.__toasts ?? []).join(" | "));
const watchToasts = (ctx) => ctx.addInitScript(() => {
  window.__toasts = [];
  new MutationObserver(() => { const t = document.querySelector(".toaster")?.innerText?.trim(); if (t && !window.__toasts.includes(t)) window.__toasts.push(t); }).observe(document, { subtree: true, childList: true, characterData: true });
});

// —— 20. The home page, the server not reached: said, with Try again; not the sign-in page, nor no courses ——
{
  const { ctx, pg } = await as(T);
  await pg.route("**/api/courses", (r) => r.abort());
  await pg.route("**/api/auth", (r) => (r.request().method() === "GET" ? r.abort() : r.continue()));
  await pg.goto(B); await settle(2500);
  const text = await pg.evaluate(() => document.body.innerText);
  check("20: can't reach the server: the home page says so, with Try again", /Couldn’t reach Questhand/.test(text) && (await pg.getByRole("button", { name: "Try again" }).count()) === 1, text.slice(0, 200));
  check("20: …not the sign-in page", !/Sign in to your courses/.test(text));
  await pg.unroute("**/api/courses"); await pg.unroute("**/api/auth");
  await pg.getByRole("button", { name: "Try again" }).click(); await settle(2500);
  check("20: Try again, reached: the courses show", (await pg.evaluate(() => document.body.innerText)).includes(`Audit pages ${run}`));
  await ctx.close();
}

// —— Recheck C. The course list not reached, but who's signed in is: still said, not two grey boxes for good ——
{
  const { ctx, pg } = await as(T);
  await pg.route("**/api/courses", (r) => r.abort());
  await pg.goto(B); await settle(3000);
  check("C: the course list not reached (signed in all right): still says so, with Try again", /Couldn’t reach Questhand/.test(await pg.evaluate(() => document.body.innerText)) && (await pg.getByRole("button", { name: "Try again" }).count()) === 1);
  await ctx.close();
}

// —— 19. An invite link, the connection dropping as it's used: the link stays, so reloading tries it again ——
{
  const { ctx, pg } = await as(S);
  await pg.route("**/api/auth", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  await pg.goto(`${B}/learn/${made.id}/welcome#tok-${run}`); await settle(2500);
  check("19: no connection: the invite link stays in the address", (await pg.evaluate(() => location.hash)) === `#tok-${run}`, await pg.evaluate(() => location.href));
  check("19: …and it says to check the connection", /Couldn’t reach Questhand/.test(await pg.evaluate(() => document.body.innerText)));
  await ctx.close();
}

// The student's page, one card open.
const { ctx: sctx, pg } = await as(S);
const open = async (id) => { await pg.goto(`${B}/learn/${made.id}/${sid}?card=${id}`); await settle(3500); };
const box = () => pg.locator("[contenteditable=true]").first();
const boxText = () => box().evaluate((e) => e.innerText.trim()).catch(() => "");

// —— 14. Drawing: Esc (or a press outside) asks before the drawing goes ——
{
  await open("m-p");
  await pg.getByRole("button", { name: "Draw", exact: true }).first().click(); await settle(800);
  const canvas = pg.locator("[role=dialog] canvas").first();
  const b = await canvas.boundingBox();
  await pg.mouse.move(b.x + 60, b.y + 60); await pg.mouse.down();
  for (let i = 1; i <= 10; i++) await pg.mouse.move(b.x + 60 + i * 15, b.y + 60 + i * 8);
  await pg.mouse.up(); await settle(300);
  await pg.keyboard.press("Escape"); await settle(500);
  check("14: drawn, then Esc: it asks first", (await pg.getByRole("button", { name: "Keep editing" }).count()) === 1);
  await pg.getByRole("button", { name: "Keep editing" }).click(); await settle(500);
  check("14: …Keep editing: the drawing is still open", (await pg.locator("[role=dialog] canvas").count()) >= 1);
  const d = await pg.locator("[role=dialog][aria-label=Draw]").boundingBox();
  await pg.mouse.click(d.x - 6 > 0 ? d.x - 6 : 2, 8); await settle(500);
  check("14: a press outside asks too", (await pg.getByRole("button", { name: "Keep editing" }).count()) === 1);
  await pg.getByRole("button", { name: "Discard" }).click(); await settle(600);
  check("14: …Discard closes it", (await pg.locator("[role=dialog][aria-label=Draw]").count()) === 0);
  await pg.getByRole("button", { name: "Draw", exact: true }).first().click(); await settle(800);
  await pg.keyboard.press("Escape"); await settle(500);
  check("14: nothing drawn: Esc just closes", (await pg.locator("[role=dialog][aria-label=Draw]").count()) === 0 && (await pg.getByRole("button", { name: "Keep editing" }).count()) === 0);
  check("14: …and only the drawing: the card stays open", (await box().count()) === 1);
  await pg.screenshot({ path: "/tmp/audit-after14.png" });
}

// —— 8. A file still uploading: handing in waits for it ——
{
  await box().fill("My plan, with a photo."); await settle(2000);
  let release;
  const held = new Promise((r) => { release = r; });
  await pg.route("**/api/upload**", async (r) => { await held; await r.continue(); });
  const png = "/tmp/audit-photo.png";
  writeFileSync(png, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
  await pg.locator("input[type=file]").first().setInputFiles(png); await settle(500);
  await pg.getByRole("button", { name: /^Hand in/ }).first().click(); await settle(800);
  check("8: uploading: Hand in waits, and says why", /still uploading/.test(await toastText(pg)) && (await mine("m-p"))?.status !== "done", await toastText(pg));
  release(); await settle(2500); await pg.unroute("**/api/upload**");
  for (let i = 0; i < 20 && !((await mine("m-p"))?.work ?? []).length; i++) await settle(500);
  check("8: …the file is added", ((await mine("m-p"))?.work ?? []).length === 1, await mine("m-p"));
  await pg.getByRole("button", { name: /^Hand in/ }).first().click(); await settle(2500);
  const p = await mine("m-p");
  check("8: …then handed in, with the file in it", p?.status === "done" && (p?.submissions?.at(-1)?.work ?? p?.work ?? []).length === 1, p);
}

// —— 10. Two devices: the laptop on an old copy types a letter; the phone's newer writing isn't lost ——
{
  await open("m-two");
  await box().fill("Laptop draft"); await settle(2500);
  const r = await api(S, C, { op: "setProgress", studentId: sid, moduleId: "m-two", output: "Laptop draft, then a long new paragraph written on the phone.", was: "Laptop draft", tab: "phone", seq: 1 });
  check("10: set up: the phone saved newer writing", r.ok !== false, r);
  // (The laptop's page hasn't heard yet: still focused in its box, as one is mid-writing.)
  await box().focus(); await pg.keyboard.type("!"); await settle(3500);
  const kept = (await mine("m-two"))?.output;
  check("10: the laptop's older copy isn't saved over the phone's writing", kept === "Laptop draft, then a long new paragraph written on the phone.", kept);
  check("10: …the laptop shows the newer writing, and says why", (await boxText()) === kept && /another device/.test(await toastText(pg)), { now: await boxText(), toast: await toastText(pg) });
  // Recheck E. Typing on while the save that clashes is on its way: Use mine brings back all of it, and waits for a press.
  await api(S, C, { op: "setProgress", studentId: sid, moduleId: "m-two", output: "Newest from the phone.", was: kept, tab: "phone", seq: 2 });
  let release;
  const held = new Promise((r) => { release = r; });
  await pg.route("**/api/course/**", async (r) => { if (r.request().method() === "POST" && /"setProgress"/.test(r.request().postData() ?? "")) await held; await r.continue(); });
  await box().focus(); await pg.keyboard.press("End"); await pg.keyboard.type(" ONE"); await settle(1900);
  await pg.keyboard.type(" TWO"); await settle(200);
  release(); await settle(1500); await pg.unroute("**/api/course/**");
  await settle(8000);
  const use = pg.getByRole("button", { name: "Use mine" });
  check("E: the clash's Use mine is still there after 8 seconds", (await use.count()) >= 1);
  await use.first().click(); await settle(500);
  check("E: …Use mine brings back everything typed, the words typed while it was saving too", /ONE TWO$/.test(await boxText()), await boxText());
  // Pressed after the card was closed: saved straight onto it. Closed and opened again: put into the open card.
  await settle(2500);
  for (const reopened of [false, true]) {
    const had = (await mine("m-two"))?.output, word = reopened ? "REOPENED" : "CLOSED";
    await api(S, C, { op: "setProgress", studentId: sid, moduleId: "m-two", output: `The phone again (${word}).`, was: had, tab: "phone", seq: reopened ? 4 : 3 });
    await box().focus(); await pg.keyboard.press("End"); await pg.keyboard.type(` ${word}`); await settle(3500);
    check(`E: set up (${word}): the clash is said`, (await boxText()) === `The phone again (${word}).` && (await use.count()) >= 1, await boxText());
    await pg.keyboard.press("Escape"); await settle(1200);
    if (await box().count()) { await pg.keyboard.press("Escape"); await settle(1200); }
    check(`E: (${word}) the card is closed`, (await box().count()) === 0);
    // (Opened from the board, as a student would: a reload would let the message go.)
    if (reopened) { await pg.getByText("Two devices").first().click(); await settle(2500); check("E: opened again from the board", (await box().count()) === 1); }
    await use.first().click(); await settle(3000);
    if (reopened) check("E: Use mine after closing and opening it again: its own writing is in the box", (await boxText()).endsWith(` ${word}`), await boxText());
    check(`E: Use mine (${word}): its own writing is saved`, ((await mine("m-two"))?.output ?? "").endsWith(` ${word}`), (await mine("m-two"))?.output);
    if (!reopened) { await open("m-two"); check("E: …and it's there when the card is opened again", (await boxText()).endsWith(` ${word}`), await boxText()); }
  }
}

// —— 7. A bundle handed in with no connection: it stays open, the last page's writing kept ——
{
  await open("g-2");
  await box().fill("Last page, written just before the train went into a tunnel."); await settle(2500);
  await sctx.setOffline(true);
  await box().fill("Last page, written just before the train went into a tunnel. And one more line."); await settle(200);
  const hand = pg.getByRole("button", { name: /^Hand in|^Done$/ }).last();
  await pg.screenshot({ path: "/tmp/audit-7a.png" });
  await hand.click(); await settle(800);
  await pg.screenshot({ path: "/tmp/audit-7b.png" });
  const confirm = pg.getByRole("button", { name: /^Hand in$/ }).last();
  if (await pg.locator("[data-confirm]").count()) { await confirm.click(); await settle(1500); }
  await pg.screenshot({ path: "/tmp/audit-7c.png" });
  check("7: offline, the bundle stays open, and says it isn't saved", (await pg.getByRole("heading", { name: "Bundle page two" }).count()) === 1 && /isn’t saved yet/.test(await toastText(pg)), await toastText(pg));
  check("7: …the last page not shown as handed in, its last line still there to write on", (await box().count()) === 1 && /And one more line\./.test(await boxText()), await boxText());
  await sctx.setOffline(false); await settle(16000);
  check("7: back online: the last line is saved", /And one more line\./.test((await mine("g-2"))?.output ?? ""), (await mine("g-2"))?.output);
}

// —— Recheck G. A post not sent yet: reloading the page asks first ——
{
  await open("m-wall");
  const writing = pg.locator("[contenteditable=true], textarea").last();
  await writing.click(); await pg.keyboard.type("Half a post, not sent"); await settle(300);
  let asked = false;
  pg.once("dialog", async (dlg) => { asked = dlg.type() === "beforeunload"; await dlg.dismiss(); });
  await pg.reload({ timeout: 4000 }).catch(() => {}); await settle(800);
  check("G: a post not sent yet: reloading asks first", asked);
}

// —— 11. Signed out: Sign in opens a new tab, and the page (with what's on it) stays ——
{
  await open("m-p");
  await sctx.clearCookies(); await pg.evaluate(() => window.dispatchEvent(new Event("focus"))); await settle(2500);
  const link = pg.getByRole("link", { name: "Sign in" });
  check("11: signed out: Sign in opens a new tab (this page stays)", (await link.count()) === 1 && (await link.getAttribute("target")) === "_blank", await link.count());
}
check("no page errors", pg.errors.length === 0, pg.errors);
await browser.close();
const bad = rows.filter(([, ok]) => !ok).length;
console.log(`\n${rows.length - bad}/${rows.length} passed`);
process.exit(bad ? 1 : 0);
