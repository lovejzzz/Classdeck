// Several questions on one card: right answers and votes, what each answer deals, the score, tries, and in a group.
//   node tests/questions.test.mjs [baseUrl]     (needs a running server; makes @example.test accounts)
import { randomBytes } from "node:crypto";
const B = process.argv[2] ?? "http://localhost:3000";
let passed = 0; const failed = [];
const ok = (n, c, d) => { if (c) passed++; else failed.push(`${n}${d !== undefined ? ` — ${JSON.stringify(d).slice(0, 300)}` : ""}`); };
const r0 = await fetch(`${B}/api/auth`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `t-qs-${randomBytes(3).toString("hex")}@example.test`, firstName: "Quinn", lastName: "T", as: "teacher", password: randomBytes(12).toString("hex") }) });
if (!r0.ok) throw new Error(`${r0.status} ${await r0.text()}`);
const cookie = r0.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0];
const api = async (p, b) => { const r = await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, ...(await r.json()) }; };
const cid = (await api("/api/courses", { title: "Questions", start: "blank" })).id, C = `/api/course/${cid}`;
const c = (id, x = {}) => ({ id, type: "read", kind: "content", title: id, body: "b", audience: { kind: "all" }, tools: [], attachments: [], ...x });
const q = (id, x = {}) => ({ id, text: id, options: ["A", "B", "C"], answer: 0, ...x });
const card = (id, questions, x = {}) => c(id, { type: "practice", kind: "choice", questions, ...x });
const L = async () => (await api(C)).course.weeks[0].lessons[0];
const M = async (id) => (await L()).modules.find((m) => m.id === id);
const save = async (modules) => api(C, { op: "saveLesson", lesson: { ...(await L()), modules } });
await api(C, { op: "addStudents", names: "Ana\nBen\nCy\nDi\nEd" });
const S = Object.fromEntries((await api(C)).course.students.map((s) => [s.name, s.id]));
await save([
  card("m", [q("q1", { next: ["d1", null, null] }), q("v", { answer: undefined, poll: true, next: [null, "dv", null] }), q("q2", { next: [null, "d2", null] })], { bands: [{ min: 0, next: "low" }, { min: 100, next: "top" }] }),
  c("d1"), c("d2"), c("dv"), c("low"), c("top"),
  card("t", [q("t1"), q("t2"), q("tv", { answer: undefined, poll: true })], { attempts: 2, bands: [{ min: 0, next: "tlow" }, { min: 100, next: "ttop" }] }), c("tlow"), c("ttop"),
  card("one", [q("o1")], { bands: [{ min: 0, next: "x" }, { min: 50, next: null }], attempts: 3 }), c("x"),
  c("g", { type: "group", kind: "group", members: ["ga", "gb"] }), card("ga", [q("a1"), q("a2")], { bands: [{ min: 0, next: "ga-low" }, { min: 100, next: null }], attempts: 3 }), card("gb", [q("b1")]), c("ga-low"),
  card("p2", [q("p1", { answer: undefined }), q("p2q", { answer: undefined })], { poll: true }),
]);
const see = async (n) => { const j = await api(`${C}?as=${S[n]}`); const ms = j.course.weeks[0].lessons[0].modules; return { p: j.progress[S[n]] ?? {}, ids: ms.map((m) => m.id), m: (id) => ms.find((m) => m.id === id), decks: j.course.weeks[0].lessons[0].decks }; };
const ans = (n, m, qid, v) => api(C, { op: "answer", studentId: S[n], moduleId: m, qid, ...(Array.isArray(v) ? { multi: v } : { choice: v }) });
ok("score ranges on a card with several right answers are kept", (await M("m")).bands?.length === 2 && (await M("t")).attempts === 2);
ok("not on one with a single question", !(await M("one")).bands);
let a = await see("Ana");
ok("students get the questions without their answers, and which are votes", a.m("m").questions.length === 3 && a.m("m").questions.every((x) => x.answer === undefined && !x.next) && a.m("m").questions[1].poll && !a.m("m").bands);
ok("nothing dealt yet", !a.ids.some((x) => ["d1", "d2", "dv", "low", "top"].includes(x)));
let r = await ans("Ana", "m", "q1", 0);
ok("each answer deals at once", r.correct && r.dealt.map((x) => x.id).join() === "d1");
a = await see("Ana");
ok("the card isn't done until all are answered", a.p.m.status === "doing" && a.m("m").scoreView.score === undefined && !a.ids.includes("top"));
r = await ans("Ana", "m", "q2", 0);
ok("the score waits for the vote", !r.groupDealt.length && (await see("Ana")).p.m.status === "doing");
r = await ans("Ana", "m", "v", 1);
a = await see("Ana");
ok("a vote deals its card, and the score its own", r.dealt.map((x) => x.id).join() === "dv" && r.groupDealt.map((x) => x.id).join() === "top", r);
ok("done, 100%: the vote doesn't count", a.p.m.status === "done" && a.m("m").scoreView.score === 100 && a.p.m.score === 2, [a.p.m, a.m("m").scoreView]);
ok("a vote can't change", (await ans("Ana", "m", "v", 0)).s >= 400);
ok("the class's votes are by question", a.m("m").tallies.v.join() === "0,1,0" && !a.m("m").tallies.q1);
await ans("Ben", "m", "q1", 1); await ans("Ben", "m", "q1", 0); await ans("Ben", "m", "v", 0); await ans("Ben", "m", "q2", 1);
let b = await see("Ben");
ok("first answers make the score; wrong ones deal their cards", b.m("m").scoreView.score === 0 && b.ids.includes("low") && !b.ids.includes("top") && b.ids.includes("d2") && !b.ids.includes("d1"), [b.m("m").scoreView, b.ids]);
// Tries
for (const [x, v] of [["t1", 0], ["t2", 1], ["tv", 2]]) await ans("Cy", "t", x, v);
let cy = await see("Cy");
ok("tries: first try 50%", cy.m("t").scoreView.score === 50 && cy.m("t").scoreView.attempts === 2 && cy.ids.includes("tlow") && cy.p.t.status === "done", cy.m("t").scoreView);
ok("no second go at a question within a try", (await ans("Cy", "t", "t2", 0)).s >= 400);
ok("the right answer isn't shown while tries are left", cy.p.t.reveal?.t2?.answer === undefined);
r = await api(C, { op: "retakeGroup", studentId: S.Cy, moduleId: "t" });
cy = await see("Cy");
ok("another try: answers cleared, the vote kept, not done", r.attempt === 2 && r.first === "t" && cy.p.t.answers.t1 === undefined && cy.p.t.answers.tv === 2 && cy.p.t.status === "doing", cy.p.t);
ok("…what it dealt stays", cy.ids.includes("tlow"));
await ans("Cy", "t", "t1", 0); await ans("Cy", "t", "t2", 0);
cy = await see("Cy");
ok("second try 100%: best counts, deals its card; the other, not begun, goes", cy.m("t").scoreView.score === 100 && cy.m("t").scoreView.counted === 100 && cy.ids.includes("ttop") && !cy.ids.includes("tlow") && cy.p.t.status === "done", cy.m("t").scoreView);
ok("no third", (await api(C, { op: "retakeGroup", studentId: S.Cy, moduleId: "t" })).s >= 400);
ok("a card with one try can't be tried again", (await api(C, { op: "retakeGroup", studentId: S.Ana, moduleId: "m" })).s >= 400);
// In a group
for (const [m, x, v] of [["ga", "a1", 0], ["ga", "a2", 1], ["gb", "b1", 0]]) await ans("Di", m, x, v);
let d = await see("Di");
ok("in a group: the card's own score deals, and the group counts every question", d.ids.includes("ga-low") && d.p.ga.dealt["#score"] === 50 && d.decks[0].score === 67, [d.p.ga, d.decks[0]]);
ok("…its tries are the group's", d.m("ga").scoreView.attempts === 1 && (await api(C, { op: "retakeGroup", studentId: S.Di, moduleId: "ga" })).s >= 400);
// Votes only
const p2 = await M("p2");
ok("a poll with two questions keeps both, as votes", !p2.poll && p2.questions.length === 2 && p2.questions.every((x) => x.poll && x.answer === undefined), p2);
await ans("Ed", "p2", "p1", 0); await ans("Ed", "p2", "p2q", 2);
let e = await see("Ed");
ok("votes only: done, with no score", e.p.p2.status === "done" && !e.m("p2").scoreView && e.m("p2").tallies.p2q.join() === "0,0,1");
// The teacher changes things after
let ms = (await L()).modules;
await save(ms.map((m) => (m.id === "m" ? { ...m, questions: m.questions.map((x) => (x.id === "q1" ? { ...x, answer: 1 } : x)) } : m)));
b = await see("Ben");
ok("a right answer changed: the score follows, and what it deals", b.m("m").scoreView.score === 50, b.m("m").scoreView);
ms = (await L()).modules;
await save(ms.map((m) => (m.id === "m" ? { ...m, questions: m.questions.slice(0, 1) } : m)));
ok("down to one question: no score ranges, what they dealt isn't for everyone", !(await M("m")).bands);
const csv = await api(C);
ok("the teacher sees the answers", csv.progress[S.Ben].m.answers.q1 === 0);
// Can skip: a skipped question doesn't hold the card back or count against the score; the first answer counts.
ms = (await L()).modules;
await save([...ms, card("sk", [q("s1"), q("s2"), q("s3", { optional: true })], { grade: { by: "percent" } })]);
await ans("Di", "sk", "s1", 1); await ans("Di", "sk", "s1", 0); await ans("Di", "sk", "s2", 0);
let di = await see("Di");
ok("can skip: done without the skipped question, scored over the two answered, first answers counting", di.p.sk.status === "done" && di.m("sk").scoreView?.score === 50 && di.p.sk.score === 1, [di.p.sk, di.m("sk").scoreView]);
ms = (await L()).modules;
await save(ms.map((m) => (m.id === "sk" ? { ...m, questions: [...m.questions, q("s4", { optional: true })] } : m)));
ok("…a question added that they can skip leaves the card done", (await see("Di")).p.sk.status === "done");
for (const f of failed) console.log("✗", f);
console.log(`${passed} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
