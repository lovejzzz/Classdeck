// AI feedback that listens to a student's recording (GPT-6.3 Astra), end to end on a local server: the teacher's ChatGPT
// key is "codex-cli" (the Codex CLI on this computer, with its own sign-in: no API key or cost), the student records a
// short talk and hands it in, and the feedback that comes back is about how it sounds (with times), from Astra.
//   node tests/e2e-astra-audio.mjs [baseUrl]
import fs from "node:fs";
import { randomBytes } from "node:crypto";
const B = process.argv[2] ?? "http://localhost:3000", run = randomBytes(3).toString("hex");
let passed = 0; const failed = [];
const ok = (n, c, d) => { if (c) passed++; else failed.push(`${n} ${JSON.stringify(d ?? "")}`); console.log(`${c ? "  ✓" : "  ✗"} ${n}`); };
async function up(t, role) {
  const r = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `${t}-as-${run}@example.test`, firstName: t === "t" ? "Tess" : "Sam", lastName: "X", password: `pw-${run}-long`, role }) });
  return r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0].slice(5);
}
const api = async (c, p, b) => (await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie: `cd_s=${c}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined })).json();
const T = await up("t", "teacher"), S = await up("s", "student");
let r = await api(T, "/api/ai", { provider: "openai", key: "codex-cli" });
ok("codex-cli taken as the ChatGPT key (local only)", r.ok !== false, r);
const made = await api(T, "/api/courses", { title: `Astra ${run}`, start: "blank" }), C = `/api/course/${made.id}`;
let c = (await api(T, C)).course;
const l = c.weeks[0].lessons[0];
await api(T, C, { op: "saveLesson", lesson: { ...l, modules: [{ id: "m-talk", title: "Explain photosynthesis out loud", body: process.env.CARD ?? "Record a one-minute talk explaining photosynthesis to a younger student.", type: "submit", kind: "answer", aiFeedback: true, audience: { kind: "all" }, tools: [], attachments: [] }] } });
await api(T, C, { op: "setAccess", access: { joinOpen: true, selfJoin: "open" } });
await api(S, "/api/auth", { action: "joinCode", code: (await api(T, C)).course.joinCode });
c = (await api(T, C)).course;
const sid = c.students.find((s) => !s.demo).id;
// The recording, as the browser uploads one (.weba).
const form = new FormData();
// (REC=another recording, CARD=its card's words: to try other talks.)
form.append("file", new Blob([fs.readFileSync(process.env.REC ?? new URL("./fixtures/talk.weba", import.meta.url))], { type: "audio/webm" }), "recording.weba");
const upl = await (await fetch(B + "/api/upload", { method: "POST", headers: { cookie: `cd_s=${S}` }, body: form })).json();
ok("recording uploaded as audio", upl.ok && upl.kind === "audio", upl);
r = await api(S, C, { op: "addWork", studentId: sid, moduleId: "m-talk", attachment: { kind: "audio", url: upl.url, name: "Recording", duration: 10 } });
ok("recording added to the card", r.ok !== false, r);
r = await api(S, C, { op: "setProgress", studentId: sid, moduleId: "m-talk", status: "done" });
ok("handed in", r.ok !== false, r);
let ai;
for (let i = 0; i < 150; i++) { ai = (await api(T, C)).progress?.[sid]?.["m-talk"]?.ai; if (ai && ai.state !== "working") break; await new Promise((x) => setTimeout(x, 2000)); }
ok("feedback came back", ai?.state === "done", ai);
ok("from GPT-6.3 Astra", ai?.model === "gpt-6.3-astra", ai?.model);
ok("the recording it listened to is kept (its times play from it)", ai?.heard === upl.url, ai?.heard);
ok("it listened: What you said, and How you said it with a first impression and Keep / Change lines (Expression first) with times", /^What you said:/m.test(ai?.text ?? "") && /^How you said it:/m.test(ai?.text ?? "") && /^-\s*Overall:/m.test(ai?.text ?? "") && /^-\s*(Keep|Change)\s*·\s*Expression:/m.test(ai?.text ?? "") && /\d:\d\d/.test(ai?.text ?? ""), ai?.text);
if (process.env.SHOTS) {
  // The student's card, with the feedback: its times play the recording.
  const { chromium } = await import("playwright-core");
  const br = await chromium.launch({ channel: "chrome" });
  const ctx = await br.newContext({ viewport: { width: 1200, height: 1000 }, deviceScaleFactor: 2 });
  await ctx.addCookies([{ name: "cd_s", value: S, domain: new URL(B).hostname, path: "/" }]);
  const pg = await ctx.newPage();
  await pg.goto(`${B}/learn/${made.id}/${sid}?card=m-talk`); await pg.waitForTimeout(5000);
  const note = pg.locator('[aria-label="AI feedback"]');
  await note.scrollIntoViewIfNeeded(); await pg.waitForTimeout(500);
  await note.screenshot({ path: `${process.env.SHOTS}/astra-feedback.png` });
  const play = note.getByRole("button", { name: /Play your recording from/ });
  ok("its times show as play buttons", (await play.count()) > 0, await play.count());
  await play.last().click(); await pg.waitForTimeout(2500);
  const t = await note.locator("audio").evaluate((a) => ({ t: a.currentTime, paused: a.paused })).catch(() => null);
  ok("a time plays the recording from there", !!t && t.t > 0.5, t);
  await note.screenshot({ path: `${process.env.SHOTS}/astra-feedback-playing.png` });
  await br.close();
}
console.log(`\n--- feedback ---\n${ai?.text ?? ""}\n---`);
console.log(`\n${passed} passed${failed.length ? `, ${failed.length} failed:\n  ${failed.join("\n  ")}` : ""}`);
process.exit(failed.length ? 1 : 0);
