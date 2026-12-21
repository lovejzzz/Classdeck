// A vote made anonymous from the card's Answers tab (beside Can skip): on a dealt card it's saved at once (no Update),
// it can be turned back until someone votes, then it stays. Real browser (Google Chrome, headless):
//   node tests/e2e-anon-answers.mjs [baseUrl]
// Uses throwaway @example.test users; remove them afterwards with the server stopped: node tests/cleanup.mjs
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";

const B = process.argv[2] ?? "http://localhost:3000";
const results = [];
const check = (name, ok, detail) => { results.push([name, !!ok]); console.log(ok ? "  ✓" : "  ✗", name, ok || !detail ? "" : JSON.stringify(detail).slice(0, 400)); };
function jar() {
  let cookie = "";
  return {
    get cookie() { return cookie; },
    async post(p, b) { const r = await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(b) }); for (const c of r.headers.getSetCookie()) if (c.startsWith("cd_s=")) cookie = c.split(";")[0]; return r.json(); },
    async get(p) { return (await fetch(B + p, { headers: cookie ? { cookie } : {} })).json(); },
  };
}
const run = randomBytes(3).toString("hex");
const T = jar();
await T.post("/api/auth", { action: "signup", email: `t-an-${run}@example.test`, name: "Ms Anon", password: randomBytes(12).toString("hex") });
const { id: cid } = await T.post("/api/courses", { title: `Anon answers ${run}`, start: "blank" });
let s = await T.get(`/api/course/${cid}`);
const L1 = s.course.weeks[0].lessons[0];
const card = (id, title, extra = {}) => ({ id, type: "practice", kind: "choice", suit: "do", title, body: "", audience: { kind: "all" }, tools: [], attachments: [], ...extra });
await T.post(`/api/course/${cid}`, { op: "saveLesson", lesson: { ...L1, modules: [
  card("c-poll", "Which test next?", { poll: true, questions: [{ id: "q1", text: "Which test next?", options: ["Red light", "Shade"] }] }),
  card("c-quiz", "A quiz", { questions: [{ id: "q2", text: "2+2?", options: ["4", "5"], answer: 0 }] }),
] } });
const anonNow = async () => { const x = await T.get(`/api/course/${cid}`); return !!x.course.weeks[0].lessons[0].modules.find((m) => m.id === "c-poll").anonymous; };
const settle = (ms = 700) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addCookies([{ name: "cd_s", value: T.cookie.split("=")[1], domain: new URL(B).hostname, path: "/", httpOnly: true, sameSite: "Lax" }]);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const openAnswers = async (id) => {
  await page.goto(`${B}/teach/${cid}?card=${id}`);
  await page.getByRole("tab", { name: "Answers", exact: true }).first().click(); await settle();
};
await openAnswers("c-quiz");
check("a quiz question has no Anonymous box", (await page.locator("[data-anon]").count()) === 0);
await openAnswers("c-poll");
const box = page.locator("[data-anon] input");
check("a vote has the Anonymous box, beside Can skip", (await box.count()) === 1 && (await page.locator("[data-anon] + [data-can-skip]").count()) === 1);
await box.click(); await settle(400);
check("ticking it asks first", await page.getByRole("button", { name: "Make it anonymous" }).isVisible());
await page.getByRole("button", { name: "Make it anonymous" }).click(); await settle(1500);
check("…and it's saved at once, no Update needed", await anonNow());
check("…the box is ticked", await box.isChecked());
check("…and nothing waits for Update (the button still says Dealt)", (await page.locator("[data-card-update]").count()) === 0 && await page.getByRole("button", { name: "Dealt", exact: true }).isVisible());
await page.screenshot({ path: process.env.SHOT ?? "/dev/null" }).catch(() => {});
await box.click(); await settle(1500);
// With another change waiting on Hold: the held copy gets it too, and Update deals the rest without undoing it.
await page.locator("[data-question]").first().fill("Which test should we do next?"); await settle(1200);
await box.click(); await settle(400); await page.getByRole("button", { name: "Make it anonymous" }).click(); await settle(1500);
check("with a held change: ticked, saved at once", (await anonNow()) && (await box.isChecked()));
await page.locator('[data-card-update="update"]').click(); await settle(1500);
{ const x = await T.get(`/api/course/${cid}`); const pm = x.course.weeks[0].lessons[0].modules.find((m) => m.id === "c-poll");
  check("…Update deals the held change and it stays anonymous", pm.anonymous && pm.questions[0].text === "Which test should we do next?", { a: pm.anonymous, t: pm.questions[0].text }); }
await openAnswers("c-poll");
const groups = page.locator("[data-make-groups] input");
check("anonymous: Make groups from the answers is greyed out", await groups.isDisabled());
await box.click(); await settle(1500);
check("unticked: Make groups can be ticked again", await groups.isEnabled());
await groups.click(); await settle(800);
check("Make groups ticked: Anonymous is greyed out", await box.isDisabled());
check("…and the server says no to it too", await (async () => { await page.locator('[data-card-update="update"]').click(); await settle(1500); return (await T.post(`/api/course/${cid}`, { op: "pollSettings", moduleId: "c-poll", anonymous: true })).ok === false; })());
await openAnswers("c-poll"); await groups.click(); await settle(800); await page.locator('[data-card-update="update"]').click(); await settle(1500);
await openAnswers("c-poll");
check("unticked before anyone voted: not anonymous again", !(await anonNow()) && !(await box.isChecked()));
await box.click(); await settle(400); await page.getByRole("button", { name: "Make it anonymous" }).click(); await settle(1500);
// A vote comes in, from a student who joined with the class code.
const S = jar();
await S.post("/api/auth", { action: "signup", email: `t-an-s-${run}@example.test`, name: "Sam Vote", password: randomBytes(12).toString("hex"), as: "student" });
const j = await S.post("/api/auth", { action: "joinCode", code: (await T.get(`/api/course/${cid}`)).course.joinCode });
await T.post(`/api/course/${cid}`, { op: "letIn", studentIds: [j.studentId], allow: true });
const v = await S.post(`/api/course/${cid}`, { op: "answer", studentId: j.studentId, moduleId: "c-poll", qid: "q1", choice: 1 });
check("a vote comes in", v.ok !== false, v);
await openAnswers("c-poll");
check("once someone voted: it stays (box ticked, greyed)", (await box.isChecked()) && (await box.isDisabled()));
check("…and the server keeps it too", (await T.post(`/api/course/${cid}`, { op: "pollSettings", moduleId: "c-poll", anonymous: null })).ok === false && (await anonNow()));
await page.getByRole("tab", { name: /^Work/ }).first().click(); await settle(1200);
check("Work: no Show who / Anonymous switch any more", (await page.getByRole("button", { name: "Show who", exact: true }).count()) === 0);
check("Work: an Anonymous tag next to how many voted", await page.locator("[data-anon-tag]").isVisible());
await page.locator("[data-anon-tag]").screenshot({ path: process.env.SHOT2 ?? "/dev/null" }).catch(() => {});
await page.locator("section[aria-label=Votes]").screenshot({ path: (process.env.SHOT2 ?? "/dev/null").replace(".png", "-all.png") }).catch(() => {});
await page.locator("[data-anon-tag]").click(); await settle(800);
check("…pressing it opens Answers", (await page.getByRole("tab", { name: "Answers", exact: true }).getAttribute("aria-selected")) === "true" && await page.locator("[data-anon] input").isVisible());
check("no page errors", errors.length === 0, errors);
await browser.close();
const bad = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
