import { visibleModules } from "../lib/profile";
import { keepBack, portsInto } from "../lib/branching";
import { lessonDates } from "../lib/dates";
import { lessonNumbers, marked } from "../lib/numbers";
// Card-tree rules, checked without a server: npx tsx tests/branching.test.ts
import { bandRight, bandsOf, cleanGroups, groupScore, leavesOf, snapBands, scoreCount, cleanCourseWiring, dealtTo, deleteCardIn, orphansOf, treeView, unwire, wiresOf, SCORE } from "../lib/branching";
import { cloneWeek } from "../lib/clone";
import type { Lesson, Module, Progress, Week } from "../lib/types";

const card = (id: string, extra: Partial<Module> = {}): Module => ({ id, type: "read", title: id, body: "", audience: { kind: "all" }, tools: [], attachments: [], ...extra });
const ask = (id: string, next: (string | string[] | null)[]) => ({ id, text: id, options: next.map((_, i) => `o${i}`), answer: 0, next });
const lesson = (id: string, modules: Module[]): Lesson => ({ id, title: id, modules, branches: {} });
const prog = (dealt: Record<string, Record<string, number | number[]>>): Record<string, Progress> =>
  Object.fromEntries(Object.entries(dealt).map(([m, d]) => [m, { status: "done", dealt: d, updatedAt: 0 } as Progress]));

const rows: [string, boolean][] = [];
const check = (name: string, ok: boolean) => rows.push([name, ok]);
const ids = (ls: Lesson[]) => ls.flatMap((l) => l.modules.map((m) => m.id));

// A course: Lesson 1 has a question (src) dealing X here and Y in Lesson 2; Y deals Z (Lesson 2).
// S (Lesson 2) is dealt by src AND by other, so it isn't src's alone. A card everyone gets (all) sits in each lesson.
const course = () => [
  lesson("L1", [card("all1"), card("src", { type: "practice", questions: [ask("q", ["X", "Y", "S"])] }), card("X"), card("other", { type: "practice", questions: [ask("q2", ["S", null])] })]),
  lesson("L2", [card("all2"), card("Y", { type: "practice", questions: [ask("qy", ["Z", null])] }), card("Z"), card("S")]),
];

{
  const ls = course();
  const { before, after, gone } = deleteCardIn(ls, "src");
  const left = ids(after.map((a) => a).concat(ls.filter((l) => !after.some((a) => a.id === l.id))));
  check("deleting a source takes its follow-up in the same lesson", !left.includes("X"));
  check("…and its follow-up in a later lesson", !left.includes("Y"));
  check("…and that follow-up's own follow-up (a chain)", !left.includes("Z"));
  check("a follow-up another card also deals stays", left.includes("S"));
  check("cards everyone gets stay", left.includes("all1") && left.includes("all2") && left.includes("other"));
  check("gone lists exactly what was removed", [...gone].sort().join() === ["X", "Y", "Z", "src"].join());
  check("both lessons change, and Undo has both as they were", before.length === 2 && after.length === 2 && ids(before).includes("Y") && ids(before).includes("src"));
  const rest = after.flatMap((l) => l.modules);
  check("no wire is left pointing at a deleted card", wiresOf(rest).every((w) => !gone.has(w.to)));
  // The point of all this: nothing that was hidden becomes visible to everyone.
  const nextCourse = ls.map((l) => after.find((a) => a.id === l.id) ?? l);
  const view = treeView([{ lessons: nextCourse }], {});
  check("S is still hidden after the delete (other still deals it)", view.hidden.has("S"));
}

{
  const ls = course();
  const { after, gone } = deleteCardIn(ls, "X");
  check("deleting a follow-up removes only it", [...gone].join() === "X");
  const src = after.flatMap((l) => l.modules).find((m) => m.id === "src")!;
  check("…and unhooks the answer that dealt it", src.questions![0].next![0] === null && src.questions![0].next![1] === "Y");
}

{
  const ls = course();
  const { before, after } = deleteCardIn(ls, "all2");
  check("deleting a card nobody wires touches one lesson", before.length === 1 && after.length === 1 && after[0].id === "L2");
}

// The server's guard against orphans.
{
  const before = course().flatMap((l) => l.modules);
  const gone = orphansOf(before, before.filter((m) => m.id !== "src"));
  check("orphans: a deleted source's own follow-ups (and chain) are found", ["X", "Y", "Z"].every((x) => gone.has(x)) && !gone.has("S"));
  const unhooked = before.map((m) => (m.id === "src" ? { ...m, questions: [ask("q", [null, null, null])] } : m));
  check("orphans: unhooking alone (source kept) finds none", orphansOf(before, unhooked).size === 0);
  check("orphans: nothing removed, nothing found", orphansOf(before, before).size === 0);
}

// Dealing across lessons and by score.
{
  const ls = course();
  const all = ls.flatMap((l) => l.modules);
  check("nothing is dealt before any answer", dealtTo(all, {}).size === 0);
  const d = dealtTo(all, prog({ src: { q: 1 } }));
  check("answer B deals the Lesson 2 card", d.has("Y") && !d.has("X"));
  check("a chain waits for the next answer", !d.has("Z"));
  check("…and continues once given", dealtTo(all, prog({ src: { q: 1 }, Y: { qy: 0 } })).has("Z"));
  check("a card can't be dealt from a card the student doesn't have", !dealtTo(all, prog({ Y: { qy: 0 } })).has("Z"));
  // Answered before the question was wired (nothing kept as dealt): the answer itself counts.
  const answeredOnly = { src: { status: "done", answers: { q: 1 } } } as unknown as Parameters<typeof dealtTo>[1];
  check("a card wired after the student answered still reaches them", dealtTo(all, answeredOnly).has("Y") && !dealtTo(all, answeredOnly).has("X"));
  const quiz = card("qz", { type: "group", members: [], bands: [{ min: 0, next: "lo" }, { min: 60, next: "mid" }, { min: 90, next: "hi" }] });
  const pool = [quiz, card("lo"), card("mid"), card("hi")];
  const at = (pct: number) => [...dealtTo(pool, prog({ qz: { [SCORE]: pct } }))].join();
  check("59% is the low band", at(59) === "lo");
  check("60% (on the line) is the middle band", at(60) === "mid");
  check("89% is the middle band", at(89) === "mid");
  check("90% and 100% are the top band", at(90) === "hi" && at(100) === "hi");
  const withTries = prog({ qz: { [SCORE]: 95 } });
  withTries.qz.tries = [40];
  const tries = [...dealtTo(pool, withTries)].sort().join();
  check("a group with tries: the score that counts deals its card; one not begun from another try goes", tries === "hi");
  const begun = prog({ qz: { [SCORE]: 95 } }); begun.qz.tries = [40]; begun.lo = { ...begun.qz, status: "doing" };
  check("…and one the student has begun stays", [...dealtTo(pool, begun)].sort().join() === "hi,lo");
  const worse = prog({ qz: { [SCORE]: 40 } }); worse.qz.tries = [95];
  check("a worse try changes nothing: the best counts", [...dealtTo(pool, worse)].join() === "hi");
  const avg = pool.map((m) => (m.id === "qz" ? { ...m, attempts: 2, scoring: "average" as const } : m));
  check("where the average counts, the average deals", [...dealtTo(avg, withTries)].join() === "mid");
  const onTry2 = prog({ qz: {} });
  onTry2.qz.tries = [40];
  check("while the next try is under way, the earlier try's card stays", [...dealtTo(pool, onTry2)].join() === "lo");
}

// Cleaning: forward only, no loops, no class-wide targets, bands tidied.
{
  const weeks: Week[] = [{ id: "w", title: "w", lessons: [
    lesson("L1", [card("a", { type: "practice", questions: [ask("q", ["b", "wall", "a"])] }), card("wall", { type: "wall" })]),
    lesson("L2", [card("b", { type: "practice", questions: [ask("q", ["a", "c"])] }), card("c", { type: "group", members: ["c1", "c2"], bands: [{ min: 50, next: "c" }, { min: 50, next: null }, { min: 120, next: "b" }] }), card("c1", { type: "practice", questions: [ask("x", [null, null])] }), card("c2", { type: "practice", questions: [ask("y", [null, null])] })]),
  ] }];
  cleanCourseWiring(weeks);
  const [a, , b, c] = weeks[0].lessons.flatMap((l) => l.modules);
  check("a forward wire stays", a.questions![0].next![0] === "b");
  check("a class-wide target and a self-wire are dropped", a.questions![0].next![1] === null && a.questions![0].next![2] === null);
  check("a wire back to an earlier lesson is dropped", b.questions![0].next![0] === null && b.questions![0].next![1] === "c");
  check("bands: start at 0, no duplicates, capped at 100, no self or backward targets", JSON.stringify(c.bands) === JSON.stringify([{ min: 0, next: null }, { min: 100, next: null }]));
}

// A card with a change on Hold, in week 1: cleaning (which runs on every save, of any lesson) keeps its live wires.
{
  const q = card("q", { type: "practice", questions: [ask("qq", ["f", ["f", "g"]])] });
  const weeks: Week[] = [
    { id: "w1", title: "w1", lessons: [lesson("L1", [q, card("f"), card("g")])] },
    { id: "w2", title: "w2", lessons: [lesson("L2", [card("x")])] },
  ];
  cleanCourseWiring(weeks, [{ id: "h", at: 0, cards: { q: { lesson: "L1", after: null, from: "L1", now: { ...q, body: "changed" } } } }]);
  check("a held change in another week doesn't cut a card's live wires", JSON.stringify(weeks[0].lessons[0].modules[0].questions![0].next) === JSON.stringify(["f", ["f", "g"]]));
}

// Copying a week keeps wires between its lessons on the copies.
{
  const w: Week = { id: "w", title: "Week", lessons: course() };
  const copy = cloneWeek(w);
  const cm = copy.lessons.flatMap((l) => l.modules);
  const src = cm.find((m) => m.title === "src")!;
  const y = cm.find((m) => m.title === "Y")!;
  check("a copied week's Lesson 1 answer deals the copied Lesson 2 card", src.questions![0].next![1] === y.id && y.id !== "Y");
}


// Score ranges follow the number of questions.
{
  const three = [{ min: 0, next: "lo" }, { min: 67, next: null }, { min: 100, next: "hi" }];
  check("3 questions: 67% and 100% stay", JSON.stringify(snapBands(three, 3).map((b) => b.min)) === "[0,67,100]");
  check("4 questions: 67% becomes 75% (3 of 4)", JSON.stringify(snapBands(three, 4).map((b) => b.min)) === "[0,75,100]");
  check("2 questions: 60% and 90% become 100%, merged, keeping a dealt card", (() => { const b = snapBands([{ min: 0, next: null }, { min: 60, next: null }, { min: 90, next: "x" }], 2); return JSON.stringify(b) === JSON.stringify([{ min: 0, next: null }, { min: 100, next: "x" }]); })());
  const g = card("g", { type: "group", members: ["a", "b", "c", "d"], bands: three });
  const mc = (id: string) => card(id, { type: "practice", kind: "choice", questions: [ask(`${id}q`, [null, null])] });
  const ls = [lesson("L", [g, mc("a"), mc("b"), mc("c"), mc("d")])];
  check("a group counts its questions", scoreCount(g, ls[0].modules) === 4);
  cleanGroups([{ lessons: ls }]);
  const bs = bandsOf(ls[0].modules[0]);
  check("cleaning a group snaps its ranges", JSON.stringify(bs.map((b) => b.min)) === "[0,75,100]");
  check("ranges read as questions right", bandRight(bs[0], 4) === "0–2 of 4 right" && bandRight(bs[1], 4) === "3 of 4 right" && bandRight(bs[2], 4) === "4 of 4 right");
  check("a range no score lands in says so", bandRight({ min: 80, max: 90 }, 3) === null);
}

// One answer can deal several cards.
{
  const many = () => [lesson("L1", [card("src", { type: "practice", questions: [ask("q", [["B", "A"], "C"])] }), card("A"), card("B"), card("C")])];
  const w = wiresOf(many()[0]);
  check("an answer with two cards makes two wires", w.filter((x) => x.option === 0).length === 2);
  check("…in the cards' order in the lesson, not the order they were added", w.filter((x) => x.option === 0).map((x) => x.to).join() === "A,B");
  const all = many()[0].modules;
  const d = dealtTo(all, prog({ src: { q: 0 } }));
  check("picking it deals both cards", d.has("A") && d.has("B") && !d.has("C"));
  const weeks: Week[] = [{ id: "w", title: "w", lessons: many() }];
  cleanCourseWiring(weeks);
  check("cleaning keeps both cards on the answer", JSON.stringify(weeks[0].lessons[0].modules[0].questions![0].next![0]) === JSON.stringify(["B", "A"]));
  const one = unwire(many()[0], "A").modules[0].questions![0].next!;
  check("deleting one of them keeps the other (as a single card again)", one[0] === "B" && one[1] === "C");
  const ls = many();
  const { after } = deleteCardIn(ls, "B");
  const src = after.flatMap((l) => l.modules).find((m) => m.id === "src");
  check("deleting a card from an answer of two keeps the other wired", src?.questions![0].next![0] === "A");
}

// Card groups inside card groups (two levels at most).
{
  const mc = (id: string) => card(id, { type: "practice", kind: "choice", questions: [ask(`${id}q`, [null, null])] });
  const nested = () => [lesson("L", [
    card("U", { type: "group", members: ["G1", "G2", "x"] }),
    mc("a"), card("G1", { type: "group", members: ["a", "b"] }), mc("b"),
    card("G2", { type: "group", members: ["c", "d"], bands: [{ min: 0, next: null }, { min: 100, next: "after" }] }), mc("c"), mc("d"),
    mc("x"), card("after"),
  ])];
  const ls = nested();
  cleanGroups([{ lessons: ls }]);
  const byId = (id: string) => ls[0].modules.find((m) => m.id === id)!;
  check("a group of groups survives tidying", byId("U").members?.join() === "G1,G2,x");
  check("…its members sit right after it, each group's cards right after that group", ids(ls).join() === "U,G1,a,b,G2,c,d,x,after");
  check("an outer group's cards are its groups' cards and its own", leavesOf(byId("U"), ls[0].modules).map((m) => m.id).join() === "a,b,c,d,x");
  check("an outer group counts every question in it", scoreCount(byId("U"), ls[0].modules) === 5);
  const done = prog({ aq: {}, bq: {}, cq: {}, dq: {}, xq: {} });
  for (const [k, v] of Object.entries({ a: 1, b: 1, c: 1, d: 0, x: 1 })) done[k] = { status: "done", first: { [`${k}q`]: !!v }, updatedAt: 0 } as Progress;
  const sc = groupScore(byId("U"), ls[0].modules, done);
  check("…and scores once they're all answered (4 of 5)", sc.done && sc.right === 4 && sc.total === 5);
  check("an inner group still scores on its own (1 of 2)", groupScore(byId("G2"), ls[0].modules, done).right === 1);

  // Two levels at most: a group of groups put inside another loses it; an inner group can't hold a group.
  const deep = [lesson("L", [card("V", { type: "group", members: ["U", "y"] }), ...nested()[0].modules, mc("y")])];
  cleanGroups([{ lessons: deep }]);
  const V = deep[0].modules.find((m) => m.id === "V");
  check("a group with groups in it can't go inside another", !V || !V.members?.includes("U"));

  // An outer group dealt by an answer: none of its cards are on the board until it's dealt.
  const dealtL = [lesson("L", [card("src", { type: "practice", questions: [ask("q", ["U", null])] }), ...nested()[0].modules])];
  cleanGroups([{ lessons: dealtL }]);
  const onAtStart = treeView([{ lessons: dealtL }], {});
  check("cards in an inner group of a dealt outer group are hidden at first", onAtStart.hidden.has("U") && !dealtTo(dealtL[0].modules, {}).has("U"));
  const dealt = dealtTo(dealtL[0].modules, prog({ src: { q: 0 } }));
  check("dealing the outer group deals it", dealt.has("U"));

  // An inner group left with one card hands it to the outer group, in its place (the outer stays whole).
  const thin = nested();
  cleanGroups([{ lessons: thin }]);
  thin[0].modules = thin[0].modules.filter((m) => m.id !== "b");
  cleanGroups([{ lessons: thin }]);
  check("an inner group of one card dissolves into the outer group", thin[0].modules.find((m) => m.id === "U")?.members?.join() === "a,G2,x" && !thin[0].modules.some((m) => m.id === "G1"));

  // Deleting an outer group takes its groups and all their cards.
  const del = nested();
  cleanGroups([{ lessons: del }]);
  const { gone } = deleteCardIn(del, "U");
  check("deleting an outer group takes every card in it", ["G1", "G2", "a", "b", "c", "d", "x"].every((id) => gone.has(id)));
  check("…and the card only its inner group dealt", gone.has("after"));
}

// A card group's score cards follow its score as it is now (a fixed answer key, a question added and answered).
{
  const q1 = card("g1", { type: "practice", questions: [ask("a", [null, null])] });
  const q2 = card("g2", { type: "practice", questions: [ask("b", [null, null])] });
  const g = card("G", { type: "group", members: ["g1", "g2"], bands: [{ min: 0, next: "lo" }, { min: 60, next: null }, { min: 100, next: "hi" }] });
  const mods = [g, q1, q2, card("lo"), card("hi")];
  const p = (first: Record<string, boolean>, stored: number): Record<string, Progress> => ({
    G: { status: "done", dealt: { [SCORE]: stored }, updatedAt: 0 } as Progress,
    g1: { status: "done", first: { a: first.a }, dealt: { a: 0 }, updatedAt: 0 } as Progress,
    g2: { status: "done", first: { b: first.b }, dealt: { b: 0 }, updatedAt: 0 } as Progress,
  });
  const got = (pr: Record<string, Progress>, ms = mods) => [...dealtTo(ms, pr)].sort().join();
  check("score cards: the score as it is now decides (both right now, stored 50%)", got(p({ a: true, b: true }, 50)) === "hi");
  check("score cards: a key fixed against them takes the card away", got(p({ a: false, b: false }, 100)) === "lo");
  const q3 = card("g3", { type: "practice", questions: [ask("c", [null, null])] });
  const more = [{ ...g, members: ["g1", "g2", "g3"] }, q1, q2, q3, card("lo"), card("hi")];
  check("score cards: a question added and not yet answered keeps the score they finished with", got(p({ a: true, b: true }, 100), more) === "hi");
  const answered = { ...p({ a: true, b: true }, 100), g3: { status: "done", first: { c: false }, dealt: { c: 1 }, updatedAt: 0 } as Progress };
  check("score cards: once it's answered, the new score decides (2 of 3)", got(answered, more) === "");
}

// —— Lessons and weeks that lead to others ——
{
  const m = (id: string) => ({ id, type: "read", kind: "content", title: id, body: "b", audience: { kind: "all" }, tools: [] }) as unknown as Module;
  const wk = (id: string, title: string, next?: string[], x: object = {}) => ({ id, title, next, ...x, lessons: [{ id: `l-${id}`, title: "Lesson 0", modules: [m(`c-${id}`)], branches: {} }] }) as Week;
  const make = () => [wk("1", "Week 1", ["2", "0", "l-2"]), wk("2", "Week 2", ["3"]), wk("3", "Week 3"), wk("4", "Week 4")];
  const see = (w: Week[], pr: Record<string, Partial<Progress>>) => w.flatMap((x) => x.lessons.flatMap((y) => visibleModules(y, "s", {}, treeView(w, pr as Record<string, Progress>)).map((z) => z.id))).join();
  const w = make(); cleanCourseWiring(w);
  check("a week leads only to later weeks", w[0].next!.join() === "2");
  check("what a week leads to waits until it's finished", see(w, {}) === "c-1,c-4" && see(w, { "1": { status: "done" } }) === "c-1,c-2,c-4" && see(w, { "1": { status: "done" }, "2": { status: "done" } }) === "c-1,c-2,c-3,c-4");
  const gone = make(); cleanCourseWiring(gone); const was = portsInto(gone); gone.splice(1, 1); cleanCourseWiring(gone); keepBack(gone, was);
  check("the week before it deleted: kept back", gone[1].off === true && see(gone, {}) === "c-1,c-4");
}

const failed = rows.filter(([, ok]) => !ok);
for (const [n] of failed) console.log("  ✗", n);
// —— Whole lessons and weeks, dealt by an answer ——
{
  const m = (id: string, x: Partial<Module> = {}) => ({ id, type: "read", kind: "content", title: id, body: "b", audience: { kind: "all" }, tools: [], ...x }) as Module;
  const l = (id: string, modules: Module[], x: object = {}) => ({ id, title: "Lesson 0", modules, branches: {}, ...x });
  const make = () => [
    { id: "w1", title: "Week 1", lessons: [l("l1", [m("p", { type: "practice", kind: "choice", poll: true, questions: [{ id: "q", text: "?", options: ["a", "b", "c"], next: ["wA", "wB", "l4"] }] as Module["questions"] })], { date: "2026-12-01" })] },
    { id: "wA", title: "Week 2 · A", lessons: [l("la", [m("a1"), m("a2", { type: "practice", kind: "choice", poll: true, questions: [{ id: "q2", text: "?", options: ["x", "y"], next: ["a3", null] }] as Module["questions"] }), m("a3")]), l("la2", [m("a4")])] },
    { id: "wB", title: "Week 2 · B", lessons: [l("lb", [m("b1", { type: "wall", kind: "discussion" })])] },
    { id: "w3", title: "Week 3", lessons: [l("l3", [m("c1")]), l("l4", [m("c2")], { n: 4 })] },
  ] as Week[];
  const see = (w: Week[], pr: Record<string, Partial<Progress>>) => w.flatMap((x) => x.lessons.flatMap((y) => visibleModules(y, "s", {}, treeView(w, pr as Record<string, Progress>)).map((z) => z.id))).join();
  const w = make();
  cleanCourseWiring(w);
  check("a week or lesson an answer deals is nobody's until then", see(w, {}) === "p,c1");
  check("one answer opens its week, the other week stays closed", see(w, { p: { status: "done", dealt: { q: 0 } } }) === "p,a1,a2,a4,c1" && see(w, { p: { status: "done", dealt: { q: 1 } } }) === "p,b1,c1");
  check("a lesson can be dealt by itself", see(w, { p: { status: "done", dealt: { q: 2 } } }) === "p,c1,c2");
  check("a follow-up in a dealt week needs both", see(w, { p: { status: "done", dealt: { q: 0 } }, a2: { status: "done", dealt: { q2: 0 } } }) === "p,a1,a2,a3,a4,c1" && see(w, { p: { status: "done", dealt: { q: 1 } }, a2: { status: "todo", dealt: { q2: 0 } } }) === "p,b1,c1");
  check("a card already begun stays", see(w, { p: { status: "done", dealt: { q: 1 } }, a1: { status: "doing" } }) === "p,a1,b1,c1");
  check("a score or answer can't deal its own lesson or week, or an earlier one", (() => { const x = make(); x[0].lessons[0].modules[0].questions![0].next = ["l1", "w1", null]; x.unshift(x.pop()!); cleanCourseWiring(x); return !x[1].lessons[0].modules[0].questions![0].next; })());
  check("the second week with a number is circled", marked(w).map((x) => x.title).join() === "Week 1,Week 2 · A,Week 2 ② · B,Week 3");
  check("its lessons start from the first one's numbers, and the next week goes on", [...lessonNumbers(w).values()].map((x) => `${x.n}.${x.k}`).join() === "1.1,2.1,3.1,2.2,4.1,4.2");
  check("versions of a week share its dates", (() => { const d = lessonDates({ weeks: w }); return d.get("la")!.date === "2026-12-08" && d.get("lb")!.date === "2026-12-08" && d.get("l3")!.date === "2026-12-15"; })());
  const gone = make(), was = portsInto(gone);
  gone[0].lessons[0].modules = [m("z")]; cleanCourseWiring(gone); keepBack(gone, was);
  check("what dealt it deleted: kept back, not given to everyone", see(gone, {}) === "z,c1" && gone[1].off === true);
  const cut = make(), were = portsInto(cut);
  cut[0].lessons[0].modules[0].questions![0].next = [null, "wB", "l4"]; cleanCourseWiring(cut); keepBack(cut, were);
  check("disconnected by the teacher: everyone's", see(cut, {}) === "p,a1,a2,a4,c1");
  const back = make(); back[1].off = true; back[3].lessons[1].off = true; cleanCourseWiring(back);
  check("dealt again: no longer kept back", !back[1].off && !back[3].lessons[1].off);
}

console.log(`${rows.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
