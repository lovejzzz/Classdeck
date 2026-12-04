// A Page only some get, with feedback from the whole class (peersAll): the others find it on their board once someone
// has handed in, only to give feedback.
//   node tests/peers-all.test.mjs [baseUrl]     (needs a running server; makes @example.test accounts)
import { randomBytes } from "node:crypto";
const B = process.argv[2] ?? "http://localhost:3000", run = randomBytes(3).toString("hex");
let passed = 0; const failed = [];
const ok = (n, c, d) => { if (c) passed++; else failed.push(`${n}${d !== undefined ? ` — ${JSON.stringify(d).slice(0, 300)}` : ""}`); };
async function up(t, first, as) {
  const r = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `${t}-pa-${run}@example.test`, firstName: first, lastName: "X", as, password: randomBytes(10).toString("hex") }) });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0].slice(5);
}
const api = async (c, p, b) => { const r = await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie: `cd_s=${c}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, ...(await r.json().catch(() => ({}))) }; };
const T = await up("t", "Tess", "teacher"), S = {};
for (const n of ["Ana", "Ben", "Chloe"]) S[n] = { c: await up(n.toLowerCase(), n, "student") };
const { Ana, Ben, Chloe } = S;
const cid = (await api(T, "/api/courses")).courses.find((c) => /Questhand 101/.test(c.title)).id, C = `/api/course/${cid}`;
await api(T, C, { op: "setAccess", access: { joinOpen: true, selfJoin: "open" } });
const code = (await api(T, C)).course.joinCode;
for (const n in S) S[n].id = (await api(S[n].c, "/api/auth", { action: "joinCode", code })).studentId;
const lessonNow = async () => (await api(T, C)).course.weeks[0].lessons[0];
const few = { id: "few", title: "few", body: "Only some write this", audience: { kind: "student", studentId: Ana.id, studentIds: [Ana.id, Ben.id] }, tools: [], attachments: [], type: "submit", kind: "answer", peers: "comment", peerReplies: 1, peersAll: true };
const l0 = await lessonNow();
ok("saved", (await api(T, C, { op: "saveLesson", lesson: { ...l0, modules: [...l0.modules, few] } })).ok);
const M = async () => (await lessonNow()).modules.find((m) => m.id === "few");
ok("the card keeps Everyone", (await M()).peersAll === true, await M());
const see = async (n) => { const j = await api(S[n].c, `${C}?as=${S[n].id}`); return { ...j, p: j.progress[S[n].id] ?? {}, m: j.course.weeks.flatMap((w) => w.lessons).flatMap((x) => x.modules).find((m) => m.id === "few"), peers: j.peerWork?.few }; };
const act = (n, b) => api(S[n].c, C, { studentId: S[n].id, ...b });

let c = await see("Chloe");
ok("nobody has handed in: not on the others' boards", !c.m, c.m);
ok("…and they can't give feedback", (await act("Chloe", { op: "peerNote", moduleId: "few", to: Ana.id, text: "x" })).s === 400);
let a = await see("Ana");
ok("those who got it have it as their own", !!a.m && !a.m.reviewOnly);
ok("Ana hands in", (await act("Ana", { op: "setProgress", moduleId: "few", status: "done", output: "Ana's page" })).ok);
c = await see("Chloe");
ok("now it's on Chloe's board, only to give feedback", c.m?.reviewOnly === true, c.m);
ok("…with Ana's page to read", c.peers?.length === 1 && c.peers[0].output === "Ana's page", c.peers);
ok("…not done yet, one to give", c.p.few?.status === "todo" && c.p.few?.peerLeft === 1, c.p.few);
ok("…and in its place in the lesson", (() => { const l = c.course.weeks[0].lessons.find((x) => x.modules.some((m) => m.id === "few")); return l && l.id === l0.id; })());
ok("she can't hand anything in on it", (await act("Chloe", { op: "setProgress", moduleId: "few", status: "done", output: "mine" })).s === 400);
ok("she gives feedback", (await act("Chloe", { op: "peerNote", moduleId: "few", to: Ana.id, text: "Clear and short" })).ok);
c = await see("Chloe");
ok("…and the card is done", c.p.few?.status === "done", c.p.few);
a = await see("Ana");
ok("Ana sees Chloe's feedback", a.p.few?.peerNotes?.some((n) => n.text === "Clear and short"), a.p.few);
const b = await see("Ben");
ok("Ben (who got it) has it as usual: pages once he's handed in his own", !!b.m && !b.m.reviewOnly && !b.peers, b.peers);
ok("the teacher's view has no progress made up for Chloe", !(await api(T, C)).progress[Chloe.id]?.few);
// Back to only those who got it
{ const l = await lessonNow(); await api(T, C, { op: "saveLesson", lesson: { ...l, modules: l.modules.map((m) => (m.id === "few" ? { ...m, peersAll: undefined } : m)) } }); }
c = await see("Chloe");
ok("Everyone who got this card: gone from Chloe's board", !c.m && !c.peers, c.m);
ok("…and she can't give feedback any more", (await act("Chloe", { op: "peerNote", moduleId: "few", to: Ana.id, text: "y" })).s === 400);
// Only with feedback from everyone (not a group, not some students)
{ const l = await lessonNow(); await api(T, C, { op: "saveLesson", lesson: { ...l, modules: l.modules.map((m) => (m.id === "few" ? { ...m, peersAll: true, peersIn: "some", peersBy: [Ana.id] } : m)) } }); }
ok("with Some students it's dropped", !(await M()).peersAll, await M());

console.log(`${passed} passed${failed.length ? `, ${failed.length} failed:\n  ` + failed.join("\n  ") : ""}`);
process.exit(failed.length ? 1 : 0);
