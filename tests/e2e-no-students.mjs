// With no real students yet, Questhand doesn't ask questions about students: closing a dealt card you changed just
// updates it (no "Update …?"). With a real student in the class, it asks as before.
//   node tests/e2e-no-students.mjs [baseUrl]
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";
const B = process.argv[2] ?? "http://localhost:3010", run = randomBytes(3).toString("hex");
let passed = 0; const failed = [];
const ok = (n, c, d) => { if (c) passed++; else failed.push(`${n} ${JSON.stringify(d ?? "")}`); console.log(`${c ? "  ✓" : "  ✗"} ${n}`); };
async function up(t, role) {
  const r = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `${t}-ns-${run}@example.test`, firstName: "Tess", lastName: "X", password: `pw-${run}-long`, role }) });
  return r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0].slice(5);
}
const api = async (c, p, b) => (await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie: `cd_s=${c}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined })).json();
const T = await up("t", "teacher"), S = await up("s", "student");
const made = await api(T, "/api/courses", { title: `NS ${run}`, start: "blank" }), C = `/api/course/${made.id}`;
const l = (await api(T, C)).course.weeks[0].lessons[0];
await api(T, C, { op: "saveLesson", lesson: { ...l, modules: [{ id: "m-a", title: "Card A", body: "Hi", audience: { kind: "all" }, tools: [], attachments: [], type: "read", kind: "content" }] } });
await api(T, C, { op: "deal", moduleId: "m-a" });
const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
await ctx.addCookies([{ name: "cd_s", value: T, domain: new URL(B).hostname, path: "/" }]);
const p = await ctx.newPage();
async function editAndClose(title) {
  await p.goto(`${B}/teach/${made.id}?card=m-a`); await p.waitForTimeout(4500);
  const t = p.locator("[data-editor-window] input").first();
  await t.fill(title); await t.press("Tab"); await p.waitForTimeout(800);
  await p.keyboard.press("Escape"); await p.waitForTimeout(1500);
}
await editAndClose("Card A, changed");
ok("no students: closing asks nothing", (await p.getByText(/^Update “/).count()) === 0);
const live = (await api(T, C)).course.weeks[0].lessons[0].modules.find((m) => m.id === "m-a");
ok("no students: the change is in", live?.title === "Card A, changed", live?.title);
// A real student joins.
await api(T, C, { op: "setAccess", access: { joinOpen: true, selfJoin: "open" } });
const code = (await api(T, C)).course.joinCode;
await api(S, "/api/auth", { action: "joinCode", code });
await editAndClose("Card A, again");
ok("with a student: closing asks Update or Discard", (await p.getByText(/^Update “/).count()) === 1);
console.log(`${passed} passed, ${failed.length} failed`); for (const f of failed) console.log("✗", f);
await b.close(); process.exit(failed.length ? 1 : 0);
