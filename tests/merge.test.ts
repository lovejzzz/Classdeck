// Two tabs saving the same lesson (lib/merge.ts), checked without a server: npx tsx tests/merge.test.ts
export {};
async function main() {
  const { baseOf, mergeLesson, optionMap, moveAnswers } = await import("../lib/merge");
  const rows: [string, boolean, unknown?][] = [];
  const check = (name: string, ok: boolean, extra?: unknown) => rows.push([name, ok, extra]);
  type L = Parameters<typeof mergeLesson>[0];
  const card = (id: string, title: string) => ({ id, title, type: "read", body: "" }) as unknown as L["modules"][number];
  const lesson = (mods: L["modules"], title = "Lesson") => ({ id: "l1", title, modules: mods }) as L;
  const titles = (l: L) => l.modules.map((m) => m.title).join(",");

  const start = lesson([card("a", "A"), card("b", "B"), card("c", "C")]);
  const base = baseOf(start);
  // Tab 1 changed A and saved; tab 2 (still showing the start) changes C.
  const now = lesson([card("a", "A1"), card("b", "B"), card("c", "C")]);
  const mine = lesson([card("a", "A"), card("b", "B"), card("c", "C2")]);
  check("both changes kept", titles(mergeLesson(now, mine, base)) === "A1,B,C2", titles(mergeLesson(now, mine, base)));
  check("without a base, the page's copy is taken (as before)", titles(mergeLesson(now, mine, undefined)) === "A,B,C2");
  check("a card both changed: this save's wins", titles(mergeLesson(now, lesson([card("a", "A2"), card("b", "B"), card("c", "C")]), base)) === "A2,B,C");
  // Added elsewhere: stays, after the card it followed.
  const added = lesson([card("a", "A"), card("n", "New"), card("b", "B"), card("c", "C")]);
  check("a card added elsewhere stays in its place", titles(mergeLesson(added, mine, base)) === "A,New,B,C2", titles(mergeLesson(added, mine, base)));
  // Deleted here: goes, even if changed elsewhere.
  check("a card deleted here goes", titles(mergeLesson(now, lesson([card("b", "B"), card("c", "C")]), base)) === "B,C");
  // Deleted elsewhere, untouched here: stays deleted.
  check("a card deleted elsewhere stays deleted", titles(mergeLesson(lesson([card("b", "B"), card("c", "C")]), mine, base)) === "B,C2");
  // Lesson settings: renamed elsewhere, cards changed here.
  check("a lesson renamed elsewhere keeps its name", mergeLesson(lesson(now.modules, "Renamed"), mine, base).title === "Renamed");
  check("a lesson renamed here takes the new name", mergeLesson(now, lesson(mine.modules, "Mine"), base).title === "Mine");
  check("a malformed base is ignored", titles(mergeLesson(now, mine, { cards: null } as never)) === "A,B,C2");

  // Options changed after students answered.
  check("same options: nothing moves", optionMap(["a", "b", "c"], ["a", "b", "c"]) === null);
  check("first option removed: the rest move up", JSON.stringify(optionMap(["a", "b", "c"], ["b", "c"])) === "[-1,0,1]");
  check("an option reworded in place keeps its place", optionMap(["a", "b", "c"], ["a", "B!", "c"]) === null);
  check("an option added at the end: nothing moves", JSON.stringify(optionMap(["a", "b"], ["a", "b", "c"])) === "[0,1]");
  const q = (options: string[], answer: number) => ({ id: "q", text: "?", options, answer });
  const mod = (options: string[], answer: number) => ({ id: "m", title: "Q", type: "practice", kind: "choice", body: "", questions: [q(options, answer)] }) as unknown as L["modules"][number];
  const prog = () => ({ s1: { m: { status: "done", answers: { q: 1 }, dealt: { q: 1 }, first: { q: false } } }, s2: { m: { status: "done", answers: { q: 0 }, dealt: { q: 0 }, first: { q: true } } } }) as never;
  let p = prog() as Record<string, Record<string, { answers: Record<string, unknown>; dealt: Record<string, unknown>; first: Record<string, boolean> }>>;
  moveAnswers([mod(["A", "B", "C"], 0)], [mod(["B", "C"], 0)], p as never);
  check("a chosen option that moved: the answer follows it", p.s1.m.answers.q === 0 && p.s1.m.dealt.q === 0, p.s1.m);
  check("a chosen option that was removed: the answer is dropped", !("q" in p.s2.m.answers) && !("q" in p.s2.m.dealt), p.s2.m);
  p = prog() as typeof p;
  moveAnswers([mod(["A", "B", "C"], 0)], [mod(["A", "B", "C"], 1)], p as never);
  check("the right answer fixed: first answers are marked again", p.s1.m.first.q === true && p.s2.m.first.q === false, [p.s1.m.first, p.s2.m.first]);
  // The card's own marks and score follow too (what the student sees), not only the first answers.
  type P2 = { status?: string; answers: Record<string, unknown>; results?: Record<string, boolean>; first?: Record<string, boolean>; dealt?: Record<string, unknown>; score?: number; attempt?: number };
  const graded = () => ({ s1: { m: { status: "done", answers: { q: 1 }, dealt: { q: 1 }, first: { q: false }, results: { q: false }, score: 0 } } }) as never;
  let g = graded() as Record<string, Record<string, P2>>;
  moveAnswers([mod(["A", "B", "C"], 0)], [mod(["A", "B", "C"], 1)], g as never);
  check("the right answer fixed: the ✓ they see and the card's score follow", g.s1.m.results?.q === true && g.s1.m.score === 1, g.s1.m);
  // Tried again and got it right; then a typo fixed in another option: still right.
  g = { s1: { m: { status: "done", answers: { q: 0 }, dealt: { q: 1 }, first: { q: true }, results: { q: true }, score: 1, attempt: 2 } } } as never;
  moveAnswers([mod(["A", "B", "C"], 0)], [mod(["A", "B", "C!"], 0)], g as never);
  check("after another try, rewording an option keeps this try's mark", g.s1.m.first?.q === true && g.s1.m.results?.q === true, g.s1.m);
  // Their option deleted: not marked, no score for it, theirs to answer again.
  g = { s1: { m: { status: "done", answers: { q: 0 }, dealt: { q: 0 }, first: { q: true }, results: { q: true }, score: 1 } } } as never;
  moveAnswers([mod(["A", "B", "C"], 1)], [mod(["B", "C"], 0)], g as never);
  check("their option deleted: unmarked, unscored, and open again", !("q" in (g.s1.m.results ?? {})) && g.s1.m.score === 0 && g.s1.m.status === "doing", g.s1.m);
  // A question added to a finished card: open again.
  const two = { ...mod(["A", "B"], 0), questions: [q(["A", "B"], 0), { id: "q2", text: "??", options: ["x", "y"], answer: 0 }] } as unknown as L["modules"][number];
  g = { s1: { m: { status: "done", answers: { q: 0 }, results: { q: true }, score: 1 } } } as never;
  moveAnswers([mod(["A", "B"], 0)], [two], g as never);
  check("a question added: the finished card is open again", g.s1.m.status === "doing", g.s1.m);

  // What changed between two versions of a student's work.
  const { wordDiff } = await import("../lib/diff");
  const dd = wordDiff("¿Dónde está hotel? Gracias.", "¿Dónde está el hotel? Muchas gracias.")!;
  const show = dd.map((x) => (x.k === "same" ? x.t : x.k === "add" ? `[+${x.t.trim()}]` : `[-${x.t.trim()}]`)).join("");
  check("word diff: added and removed words", show.includes("[+el]") && show.includes("[-Gracias.]") && show.includes("[+Muchas"), show);
  check("word diff: unchanged text is one piece", wordDiff("a b c", "a b c")!.length === 1);
  check("word diff: too long to compare says so", wordDiff("x ".repeat(3000), "y") === null);

  // No right answer marked: not graded. Marked after they'd answered (or unmarked), the scores follow.
  const { gradedOf, isFree, needsKey } = await import("../lib/grading");
  const { cleanCourseWiring, scored } = await import("../lib/branching");
  const quiz = (a?: number, b?: number[]) => ({ id: "q", type: "practice", kind: "choice", title: "Q", body: "", questions: [{ id: "q1", text: "One", options: ["x", "y"], answer: a }, { id: "q2", kind: "multi", text: "Two", options: ["x", "y"], answerSet: b }] }) as unknown as L["modules"][number];
  check("none marked: not graded, and can be dealt", gradedOf(quiz()).length === 0 && isFree(quiz(), quiz().questions![1]) && !needsKey(quiz()) && !scored(quiz()));
  check("an empty list of right answers is none", gradedOf(quiz(0, [])).length === 1);
  check("students' copies go by what the server says", isFree({}, { id: "q1", text: "", options: ["x"], free: true }) && !isFree({}, { id: "q1", text: "", options: ["x"], free: false }));
  const progs = () => ({ ann: { q: { status: "done", answers: { q1: 0, q2: [1] }, first: { q1: true, q2: true }, dealt: { q1: 0, q2: [1] }, results: {}, updatedAt: 1 } } }) as unknown as Parameters<typeof moveAnswers>[2] & Record<string, Record<string, { score?: number; results: Record<string, boolean>; first: Record<string, boolean>; dealt: Record<string, unknown> }>>;
  const pr = progs();
  moveAnswers([quiz()], [quiz(0, [0])], pr);
  check("marked later: right, not right, and a score", pr.ann.q.results.q1 === true && pr.ann.q.results.q2 === false && pr.ann.q.score === 1 && pr.ann.q.dealt["#score"] === 50, pr.ann.q);
  moveAnswers([quiz(0, [0])], [quiz(0, [])], pr);
  check("unmarked: neither, and no score", pr.ann.q.results.q2 === undefined && pr.ann.q.dealt["#score"] === undefined && pr.ann.q.score === 1, pr.ann.q);
  const wired = { ...quiz(0, []), bands: [{ min: 0, next: "to" }, { min: 50 }] } as L["modules"][number];
  cleanCourseWiring([{ id: "w", title: "Week 1", lessons: [lesson([wired, card("to", "To")])] }]);
  check("its score's paths stay while the right answer is changed", wired.bands?.[0].next === "to", wired.bands);

  let failed = 0;
  for (const [name, ok, extra] of rows) { if (!ok) failed++; console.log(`${ok ? "  ✓" : "  ✗"} ${name}${!ok && extra !== undefined ? ` — ${JSON.stringify(extra)}` : ""}`); }
  console.log(`\n${rows.length - failed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}
main();
