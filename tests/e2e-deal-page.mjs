// Deal: a Choices card with nothing asked but a file in it goes out as a Page (toast with Undo back to Hold as Choices);
// a written question stays Choices. Invite students closes with its ×.   node tests/e2e-deal-page.mjs [baseUrl]
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";
const B = process.argv[2] ?? "http://localhost:3000", run = randomBytes(3).toString("hex");
let passed = 0, failed = 0; const ok = (n, c, d) => { c ? passed++ : failed++; console.log(`${c ? "  ✓" : "  ✗"} ${n}${c ? "" : " " + JSON.stringify(d ?? "").slice(0, 300)}`); };
const r = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `t-dp-${run}@example.test`, firstName: "Tess", lastName: "X", password: "test-pass-" + run, role: "teacher" }) });
if (!r.ok) { console.log(r.status, await r.text()); process.exit(1); }
const T = r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0].slice(5);
const api = async (p, b) => (await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie: `cd_s=${T}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined })).json();
const made = await api("/api/courses", { title: `Deal page ${run}`, start: "blank" }), C = `/api/course/${made.id}`;
const l = (await api(C)).course.weeks[0].lessons[0];
const q = (id, x) => ({ id, title: "New Question card", body: "", audience: { kind: "all" }, tools: [], attachments: [], type: "quiz", kind: "choice", suit: "question", questions: [{ id: "q-" + id, text: "", options: ["", ""] }], ...x });
const cards = {
  "m-sheet": { lesson: l.id, after: null, now: q("m-sheet", { attachments: [{ id: "a1", kind: "link", url: "https://docs.google.com/spreadsheets/d/1H6zOSUcLozvzyWA_BzGqT72pWhAbHngILtosRRukyTg/edit", name: "Lab table" }] }) },
};
await api(C, { op: "hold", put: [{ id: "h-1", at: Date.now(), kept: true, cards }], drop: [] });
await api(C, { op: "hold", put: [{ id: "h-2", at: Date.now(), kept: true, cards: { "m-asked": { lesson: l.id, after: "m-sheet", now: q("m-asked", { title: "Pick one", questions: [{ id: "qa", text: "Which?", options: ["A", "B"], answer: 0 }] }) } } }], drop: [] });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
await ctx.addCookies([{ name: "cd_s", value: T, domain: "localhost", path: "/" }]);
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto(`${B}/teach/${made.id}?card=m-sheet`); await p.waitForTimeout(5000);
await p.getByRole("button", { name: "Deal", exact: true }).last().click(); await p.waitForTimeout(2500);
const toastText = await p.locator("body").innerText();
ok("toast says it went out as a Page", toastText.includes("No choices were set, so it went out as a Page"), toastText.slice(0, 200));
const mod = async (id) => (await api(C)).course.weeks[0].lessons[0].modules.find((m) => m.id === id);
const m1 = await mod("m-sheet");
ok("dealt as a Page (kind answer)", m1?.kind === "answer", m1?.kind);
ok("its sheet stays", m1?.attachments?.length === 1);
ok("toast has Undo", await p.getByRole("button", { name: "Undo" }).first().isVisible().catch(() => false));
console.log("undo buttons:", await p.getByRole("button", { name: "Undo" }).evaluateAll((bs) => bs.map((b) => (b.parentElement?.parentElement?.innerText ?? "").slice(0, 120)))); await p.locator("button", { hasText: "Undo" }).filter({ has: p.locator("xpath=self::*") }).last().click(); await p.waitForTimeout(6000); console.log("held:", JSON.stringify((await api(C)).held).slice(0,400)); await p.screenshot({path:"/tmp/after-undo.png"});
const held = (await api(C)).held ?? [];
ok("Undo: off students again", !(await mod("m-sheet")));
ok("Undo: held again as Choices", JSON.stringify(held).includes('"m-sheet"') && JSON.stringify(held).includes('"choice"'));
// The asked card stays Choices
await p.goto(`${B}/teach/${made.id}?card=m-asked`); await p.waitForTimeout(4000);
await p.getByRole("button", { name: "Deal", exact: true }).last().click(); await p.waitForTimeout(2500);
ok("a written question is dealt as Choices", (await mod("m-asked"))?.kind === "choice");
// Invite students ×
await p.goto(`${B}/teach/${made.id}`); await p.waitForTimeout(4000);
await p.getByRole("button", { name: /Invite students/ }).first().click(); await p.waitForTimeout(800);
const dlg = p.getByRole("dialog", { name: /Invite students/ });
ok("invite box open", await dlg.isVisible());
await dlg.screenshot({ path: "/tmp/invite-x.png" });
await dlg.getByRole("button", { name: "Close" }).click(); await p.waitForTimeout(500);
ok("× closes it", !(await dlg.isVisible()));
ok("no page errors", !errs.length, errs);
await browser.close();
console.log(`${passed} passed, ${failed} failed`);
