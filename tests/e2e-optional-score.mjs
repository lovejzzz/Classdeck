// Questions a student can skip (Can skip) and a card's score: an optional question answered wrong counts against the
// score, and only the cards that score deals arrive (handed in all at once or one at a time); a card whose questions
// can all be skipped hands in empty; editing one question's right answer leaves the teacher's mark on an open answer.
//   node tests/e2e-optional-score.mjs [baseUrl]
import { randomBytes } from "node:crypto";
const B = process.argv[2] ?? "http://localhost:3000", run = randomBytes(3).toString("hex");
let passed = 0; const failed = [];
const ok = (n, c, d) => { if (c) passed++; else failed.push(`${n} ${JSON.stringify(d ?? "")}`); console.log(`${c ? "  ✓" : "  ✗"} ${n}`); };
async function up(t, role) {
  const r = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `${t}-os-${run}@example.test`, firstName: t === "t" ? "Tess" : "Sam", lastName: "X", password: `pw-${run}-long`, role }) });
  return r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0].slice(5);
}
const api = async (c, p, b) => (await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie: `cd_s=${c}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined })).json();
const T = await up("t", "teacher"), S = await up("s", "student");
const made = await api(T, "/api/courses", { title: `Optional ${run}`, start: "blank" }), C = `/api/course/${made.id}`;
let c = (await api(T, C)).course;
const l = c.weeks[0].lessons[0];
const base = { audience: { kind: "all" }, tools: [], attachments: [] };
const q1 = { id: "q1", text: "2 + 2?", options: ["4", "6"], answer: 0 };
const q2 = { id: "q2", text: "3 + 3?", options: ["6", "7"], answer: 0, optional: true };
const bands = (adv, rev) => [{ min: 0, next: rev }, { min: 100, next: adv }];
const mods = [
  // Handed in all at once.
  { ...base, id: "m-e", title: "End card", body: "Two sums.", type: "practice", kind: "choice", showAt: "end", questions: [q1, q2], bands: bands("m-ea", "m-er") },
  { ...base, id: "m-ea", title: "End advance", body: "On.", type: "read", kind: "content" },
  { ...base, id: "m-er", title: "End review", body: "Again.", type: "read", kind: "content" },
  // Answered one at a time.
  { ...base, id: "m-n", title: "Now card", body: "Two sums.", type: "practice", kind: "choice", questions: [{ ...q1, id: "n1" }, { ...q2, id: "n2" }], bands: bands("m-na", "m-nr") },
  { ...base, id: "m-na", title: "Now advance", body: "On.", type: "read", kind: "content" },
  { ...base, id: "m-nr", title: "Now review", body: "Again.", type: "read", kind: "content" },
  // Every question can be skipped.
  { ...base, id: "m-s", title: "All skippable", body: "If you like.", type: "practice", kind: "choice", showAt: "end", questions: [{ ...q1, id: "s1", optional: true }, { ...q2, id: "s2" }] },
  // A choice question and an open one the teacher marks.
  // Answered one at a time, every question can be skipped.
  { ...base, id: "m-a", title: "Skip as you go", body: "If you like.", type: "practice", kind: "choice", questions: [{ ...q1, id: "a1", optional: true }] },
  // Handed in all at once, every question can be skipped, three tries.
  { ...base, id: "m-t", title: "Skippable with tries", body: "Two sums.", type: "practice", kind: "choice", showAt: "end", attempts: 3, questions: [{ ...q1, id: "t1", optional: true }, { ...q2, id: "t2" }] },
  // A pick taken back before handing in.
  { ...base, id: "m-c", title: "Take it back", body: "Two sums.", type: "practice", kind: "choice", showAt: "end", questions: [{ ...q1, id: "c1" }, { ...q2, id: "c2" }] },
  // A number answer that isn't one.
  { ...base, id: "m-x", title: "Numbers", body: "Two answers.", type: "practice", kind: "choice", showAt: "end", questions: [{ ...q1, id: "x1" }, { id: "x2", text: "How many?", kind: "open", input: "number", options: [] }] },
  // Writing.
  { ...base, id: "m-w", title: "Long page", body: "Write a lot.", type: "submit", kind: "answer" },
  { ...base, id: "m-o", title: "Open card", body: "One sum, one why.", type: "practice", kind: "choice", showAt: "end", questions: [{ id: "o1", text: "5 + 1?", options: ["6", "7"], answer: 0 }, { id: "o2", text: "Why?", kind: "open", options: [] }] },
];
await api(T, C, { op: "saveLesson", lesson: { ...l, modules: mods } });
await api(T, C, { op: "setAccess", access: { joinOpen: true, selfJoin: "open" } });
await api(S, "/api/auth", { action: "joinCode", code: (await api(T, C)).course.joinCode });
c = (await api(T, C)).course;
const sid = c.students.find((s) => !s.demo).id;
const prog = async () => (await api(T, C)).progress?.[sid] ?? {};
const seen = async () => { const k = (await api(S, `${C}?as=${sid}`)).course; return new Set(k.weeks.flatMap((w) => w.lessons.flatMap((x) => x.modules.map((m) => m.id)))); };

// —— Handed in all at once: Q1 right, the optional Q2 answered wrong ——
let r = await api(S, C, { op: "handInAnswers", studentId: sid, moduleId: "m-e", answers: { q1: 0, q2: 1 } });
const told = [...(r.dealt ?? []), ...(r.groupDealt ?? [])].map((x) => x.id);
ok("hand in: only the review card is said", told.includes("m-er") && !told.includes("m-ea"), told);
let p = await prog();
ok("hand in: the score is 50%", p["m-e"]?.dealt?.["#score"] === 50, p["m-e"]?.dealt);
let s = await seen();
ok("hand in: review dealt, advance not", s.has("m-er") && !s.has("m-ea"), [...s]);

// —— One at a time: Q1 right (score 100 for now), then the optional Q2 wrong ——
r = await api(S, C, { op: "answer", studentId: sid, moduleId: "m-n", qid: "n1", choice: 0 });
r = await api(S, C, { op: "answer", studentId: sid, moduleId: "m-n", qid: "n2", choice: 1 });
p = await prog();
ok("one at a time: the score follows the optional answer (50%)", p["m-n"]?.dealt?.["#score"] === 50, p["m-n"]?.dealt);
s = await seen();
ok("one at a time: review dealt, advance not", s.has("m-nr") && !s.has("m-na"), [...s]);

// —— Every question skipped ——
r = await api(S, C, { op: "handInAnswers", studentId: sid, moduleId: "m-s", answers: {} });
ok("all skipped: handed in", r.ok !== false && (await prog())["m-s"]?.status === "done", r);
r = await api(S, C, { op: "handInAnswers", studentId: sid, moduleId: "m-s", answers: { s1: 0 } });
ok("all skipped: can't be handed in twice", r.ok === false, r);

// —— A teacher's mark on an open answer survives an edit to another question ——
r = await api(S, C, { op: "handInAnswers", studentId: sid, moduleId: "m-o", answers: { o1: 0, o2: "Because five and one make six." } });
await api(T, C, { op: "checkAnswer", studentId: sid, moduleId: "m-o", qid: "o2", right: true });
c = (await api(T, C)).course;
const les = c.weeks[0].lessons[0];
await api(T, C, { op: "saveLesson", lesson: { ...les, modules: les.modules.map((m) => (m.id === "m-o" ? { ...m, questions: m.questions.map((q) => (q.id === "o1" ? { ...q, options: ["6", "8"] } : q)) } : m)) } });
p = await prog();
ok("edit: the open answer is still marked right", p["m-o"]?.results?.o2 === true && p["m-o"]?.first?.o2 === true, p["m-o"]?.results);
ok("edit: the choice answer is still right", p["m-o"]?.results?.o1 === true, p["m-o"]?.results);

// —— One at a time, all skippable: finished without answering, and no score ——
r = await api(S, C, { op: "setProgress", studentId: sid, moduleId: "m-a", status: "done" });
p = await prog();
ok("skip as you go: finished with nothing answered", r.ok !== false && p["m-a"]?.status === "done" && !p["m-a"]?.answers?.a1, r);

// —— Handed in empty with tries left: it can be tried again ——
r = await api(S, C, { op: "handInAnswers", studentId: sid, moduleId: "m-t", answers: {} });
r = await api(S, C, { op: "retakeGroup", studentId: sid, moduleId: "m-t" });
p = await prog();
ok("empty hand-in: Try again works", r.ok !== false && p["m-t"]?.attempt === 2 && p["m-t"]?.status !== "done", r);

// —— A pick on a skippable question taken back: not kept, not scored ——
await api(S, C, { op: "draftAnswer", studentId: sid, moduleId: "m-c", qid: "c2", value: 1 });
r = await api(S, C, { op: "draftAnswer", studentId: sid, moduleId: "m-c", qid: "c2", value: null });
p = await prog();
ok("take it back: the draft is gone", r.ok !== false && p["m-c"]?.drafts?.c2 === undefined, p["m-c"]?.drafts);
// The pick arriving after it was taken back (the network reordered them): the older one is left out.
await api(S, C, { op: "draftAnswer", studentId: sid, moduleId: "m-c", qid: "c2", value: null, tab: "tabA", seq: 6 });
await api(S, C, { op: "draftAnswer", studentId: sid, moduleId: "m-c", qid: "c2", value: 1, tab: "tabA", seq: 5 });
p = await prog();
ok("late pick after taking it back: stays taken back", p["m-c"]?.drafts?.c2 === undefined, p["m-c"]?.drafts);
await api(S, C, { op: "draftAnswer", studentId: sid, moduleId: "m-c", qid: "c1", value: 1, tab: "tabA", seq: 4 });
p = await prog();
ok("an older change to another question still counts", p["m-c"]?.drafts?.c1 === 1, p["m-c"]?.drafts);
await api(S, C, { op: "draftAnswer", studentId: sid, moduleId: "m-c", qid: "c2", value: 0, tab: "tabB", seq: 1 });
p = await prog();
ok("another page's change counts", p["m-c"]?.drafts?.c2 === 0, p["m-c"]?.drafts);
await api(S, C, { op: "draftAnswer", studentId: sid, moduleId: "m-c", qid: "c2", value: null, tab: "tabB", seq: 2 });
r = await api(S, C, { op: "handInAnswers", studentId: sid, moduleId: "m-c", answers: { c1: 0 } });
p = await prog();
ok("take it back: handed in without it", r.ok !== false && p["m-c"]?.answers?.c2 === undefined && p["m-c"]?.status === "done", p["m-c"]);

// —— A hand-in with a bad answer keeps nothing ——
r = await api(S, C, { op: "handInAnswers", studentId: sid, moduleId: "m-x", answers: { x1: 0, x2: "lots" } });
p = await prog();
ok("bad number: turned away", r.ok === false, r);
ok("bad number: the first answer wasn't kept either", p["m-x"]?.answers?.x1 === undefined && p["m-x"]?.first?.x1 === undefined, p["m-x"]);

// —— Long writing: kept whole, or turned away, never cut ——
const long = "word ".repeat(1692) + "FINAL WORDS";
r = await api(S, C, { op: "setProgress", studentId: sid, moduleId: "m-w", output: long, status: "done" });
p = await prog();
ok(`long page (${long.length} characters): the teacher gets all of it`, r.ok !== false && p["m-w"]?.output === long, p["m-w"]?.output?.length);
r = await api(S, C, { op: "setProgress", studentId: sid, moduleId: "m-w", output: "x".repeat(100_001) });
p = await prog();
ok("over the limit: turned away, the kept page unchanged", r.ok === false && p["m-w"]?.output === long, r);

// —— Saves arriving out of order: the older one doesn't win ——
await api(S, C, { op: "setProgress", studentId: sid, moduleId: "m-w", output: "First line.\n\nSecond paragraph.", tab: "tabA", seq: 2 });
r = await api(S, C, { op: "setProgress", studentId: sid, moduleId: "m-w", output: "First line.", tab: "tabA", seq: 1 });
p = await prog();
ok("late older save: ignored", r.ok !== false && p["m-w"]?.output === "First line.\n\nSecond paragraph.", p["m-w"]?.output);
await api(S, C, { op: "setProgress", studentId: sid, moduleId: "m-w", output: "From the other tab.", tab: "tabB", seq: 1 });
p = await prog();
ok("another tab's save still counts", p["m-w"]?.output === "From the other tab.", p["m-w"]?.output);

await api(T, `/api/course/${made.id}`, { op: "deleteCourse" }).catch(() => {});
console.log(`\n${passed} passed${failed.length ? `, ${failed.length} failed:\n  ${failed.join("\n  ")}` : ""}`);
process.exit(failed.length ? 1 : 0);
