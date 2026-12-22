// Anonymous polls (lib/anonpoll markAnon): only the work an anonymous vote dealt is hidden, judged by when the vote
// dealt the card and when the student worked on it.
//   npx tsx tests/anonpoll.test.ts
import { anonWork, hideVotes, markAnon } from "../lib/anonpoll";
import type { Course, Module, Progress, ProgressMap } from "../lib/types";

const rows: [string, boolean, unknown?][] = [];
const card = (id: string, extra: Partial<Module> = {}) => ({ id, type: "submit", kind: "answer", title: id, body: "", audience: { kind: "all" }, tools: [], ...extra }) as Module;
const poll = (next?: (string | null)[], extra: Partial<Module> = {}) => card("poll", { type: "practice", kind: "choice", poll: true, anonymous: true, questions: [{ id: "v", text: "?", options: ["Red", "Blue"], ...(next ? { next } : {}) }] as Module["questions"], ...extra });
const course = (p: Module) => ({ id: "c", students: [{ id: "s", name: "S" }], weeks: [{ id: "w", title: "", lessons: [{ id: "l", title: "", modules: [p, card("a"), card("b")] }] }] }) as unknown as Course;
const vote = (at: number): Progress => ({ status: "done", answers: { v: 0 }, dealt: { v: 0 }, updatedAt: at });
const work = (at: number): Progress => ({ status: "done", output: "work", handedAt: at, updatedAt: at });
const sees = (c: Course, all: ProgressMap, id: string) => hideVotes(c, all).s?.[id]?.output === "work";
const T = 1_800_000_000_000, wired = course(poll(["a", null])), cut = course(poll([null, null]));

{ const all: ProgressMap = { s: { a: work(T - 9000), poll: vote(T) } };
  markAnon(wired, all, T); rows.push(["while the vote deals it, the card is hidden", !sees(wired, all, "a")]);
  markAnon(cut, all, T + 9000); rows.push(["handed in before the vote: seen once the line is cut", sees(cut, all, "a"), all]); }
{ const all: ProgressMap = { s: { a: work(T - 9000), poll: vote(T) } };
  markAnon(wired, all, T); all.s.a = work(T + 5000); markAnon(wired, all, T + 5000); markAnon(cut, all, T + 9000);
  rows.push(["handed in again while the vote dealt it: stays hidden", !sees(cut, all, "a"), all]);
  rows.push(["…from the assistant's tools too", anonWork(cut, "a", all.s.a) && !anonWork(cut, "b", all.s.b)]); }
{ const all: ProgressMap = { s: { poll: vote(T) } };
  markAnon(wired, all, T); all.s.a = work(T + 5000); markAnon(cut, all, T + 9000);
  rows.push(["work saved in between that nothing marked yet is caught as the line is cut", !sees(cut, all, "a"), all]); }
{ const all: ProgressMap = { s: { poll: vote(T) } };
  markAnon(cut, all, T); markAnon(wired, all, T + 60_000); all.s.a = work(T + 70_000); markAnon(wired, all, T + 70_000); markAnon(cut, all, T + 80_000);
  rows.push(["a line drawn after the vote: the work it dealt stays hidden", !sees(cut, all, "a"), all]); }
{ const all: ProgressMap = { s: { poll: vote(T) } };
  markAnon(wired, all, T); markAnon(cut, all, T + 5000); all.s.a = work(T + 9000); markAnon(cut, all, T + 9000);
  rows.push(["first worked on once the line is cut: seen", sees(cut, all, "a"), all]); }
{ const all: ProgressMap = { s: { poll: vote(T) } }, plain = course(poll(["a", null], { poll: undefined, anonymous: undefined }));
  markAnon(wired, all, T); markAnon(plain, all, T + 5000); all.s.a = work(T + 9000); markAnon(plain, all, T + 9000);
  rows.push(["the poll made a plain question, still dealing: the work is hidden", !sees(plain, all, "a"), all]); }
{ const all: ProgressMap = { s: { poll: vote(T - 9e6), a: work(T - 8e6) } };
  markAnon(wired, all, T); markAnon(cut, all, T + 9000);
  rows.push(["a vote from before this was kept: its card stays hidden", !sees(cut, all, "a"), all]); }
{ const all: ProgressMap = { s: { poll: { ...vote(T - 9e6), anonQ: ["v"], anonTo: ["a"] }, a: { ...work(T - 8e6), anonCard: "poll" }, b: { ...work(T - 8e6), anonCard: true } } };
  markAnon(wired, all, T); markAnon(cut, all, T + 9000);
  rows.push(["marks as 0.6.99.97 kept them: the vote's card stays hidden, a card marked by mistake is seen", !sees(cut, all, "a") && sees(cut, all, "b"), all]); }
{ const all: ProgressMap = { s: { poll: vote(T) } };
  markAnon(wired, all, T); const p = hideVotes(wired, all).s.poll;
  rows.push(["the teacher's copy of a vote says neither the answer nor the cards it dealt", p.status === "done" && !p.anonTo && p.answers?.v === undefined && p.dealt?.v === undefined && !!all.s.poll.anonTo, p]); }
{ const all: ProgressMap = { s: { a: work(T - 9000), poll: vote(T) } };
  markAnon(wired, all, T); rows.push(["nothing new: nothing to save", !markAnon(wired, all, T + 100) && !markAnon(wired, all, T + 1e7), all]); }

let failed = 0;
for (const [name, ok, detail] of rows) { console.log(ok ? "  ✓" : "  ✗", name, ok || detail === undefined ? "" : JSON.stringify(detail)); if (!ok) failed++; }
console.log(`${rows.length - failed} passed, ${failed} failed`);
if (failed) process.exit(1);
