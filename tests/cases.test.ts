// Cases nobody handled before 0.5.83 (olive-v02/card-cases.md), checked without a server: work kept when a card
// changes kind, due dates in the course's time zone and for late joiners, a bundle's frame going into the trash with
// its last-but-one card, copies leaving out undecided changes, removed students' places, new students' groups.
//   npx tsx tests/cases.test.ts
import type { Course, Lesson, Module } from "../lib/types";

const rows: [string, boolean, unknown?][] = [];
const check = (name: string, ok: boolean, extra?: unknown) => rows.push([name, ok, extra]);

async function main() {
  const { moveAnswers } = await import("../lib/merge");
  const { dueAt, isLate, setDueZone } = await import("../lib/grading");
  const { deleteCardIn } = await import("../lib/branching");
  const { forCopy } = await import("../lib/held");
  const { takeBackSeat, noteRemoved, placeInGroups } = await import("../lib/seats");

  // 1. A card made another kind: what they'd done is kept to read, and the card is theirs to do again.
  const quiz = { id: "m", title: "Q", type: "practice", kind: "choice", body: "", audience: { kind: "all" }, tools: [], attachments: [], questions: [{ id: "q", text: "Pick", options: ["A", "B"], answer: 0 }] } as unknown as Module;
  const page = { ...quiz, kind: "answer", questions: undefined } as unknown as Module;
  const prog = { s1: { m: { status: "done", answers: { q: 1 }, results: { q: false }, score: 0, updatedAt: 0 } } } as never as Record<string, Record<string, { status: string; answers?: unknown; asWas?: { text: string }[] }>>;
  moveAnswers([quiz], [page], prog as never);
  check("kind changed: work kept as it was, answers cleared, card open again", prog.s1.m.status === "doing" && !prog.s1.m.answers && /Pick\n→ B/.test(prog.s1.m.asWas?.[0]?.text ?? ""), prog.s1.m);

  // 2. Due dates end at midnight in the course's time zone.
  setDueZone("America/New_York");
  check("due in New York: 23:59:59 there", dueAt("2026-12-10") === Date.UTC(2026, 11, 11, 4, 59, 59), new Date(dueAt("2026-12-10")).toISOString());
  setDueZone("Asia/Shanghai");
  check("due in Shanghai: 23:59:59 there", dueAt("2026-12-10") === Date.UTC(2026, 11, 10, 15, 59, 59), new Date(dueAt("2026-12-10")).toISOString());
  setDueZone("Not/AZone");
  check("an unknown zone is ignored", dueAt("2026-12-10") === new Date(2026, 11, 10, 23, 59, 59).getTime());
  setDueZone(undefined);
  const due = { ...page, due: "2026-01-05" } as Module;
  check("late for someone in the class then", isLate(due, undefined, Date.UTC(2026, 1, 1)));
  check("not late for someone who joined after it was due", !isLate(due, undefined, Date.UTC(2026, 1, 1), Date.UTC(2026, 0, 20)));

  // 3. Deleting one card of a two-card bundle: the bundle's frame goes into the trash with it.
  const card = (id: string): Module => ({ id, title: id, type: "read", kind: "content", body: "", audience: { kind: "all" }, tools: [], attachments: [] }) as unknown as Module;
  const bundle = { ...card("g"), type: "group", kind: "group", title: "Quiz", members: ["a", "b"] } as Module;
  const lesson = { id: "l", title: "L", branches: {}, modules: [bundle, card("a"), card("b")] } as unknown as Lesson;
  const r = deleteCardIn([lesson], "a");
  check("its frame goes with it; the other card stays, on its own", r.gone.has("g") && !r.gone.has("b") && r.after[0].modules.map((m) => m.id).join() === "b", [...r.gone]);

  // 4. A file or a copy: the teacher's own new cards on Hold, not Olive's or changes still waiting.
  const course = { id: "c", title: "C", weeks: [{ id: "w", title: "W", lessons: [{ id: "l", title: "L", branches: {}, modules: [card("live")] }] }], students: [] } as unknown as Course;
  const held = [
    { id: "h1", at: 0, cards: { mine: { lesson: "l", after: "live", now: card("mine") } } },
    { id: "h2", at: 0, olive: "r1", cards: { hers: { lesson: "l", after: "live", now: card("hers") } } },
    { id: "h3", at: 0, cards: { live: { lesson: "l", after: null, now: { ...card("live"), title: "edited" }, from: "l" } } },
  ];
  const copy = forCopy(course, held as never);
  const ids = copy.weeks[0].lessons[0].modules.map((m) => `${m.id}:${m.title}`).join();
  check("copy: live cards as students have them, plus the teacher's new ones", ids === "live:live,mine:mine", ids);

  // 5. A removed student comes back to their own place; a new one joins the smallest groups, not a sign-up poll's.
  const c2 = { id: "c2", students: [{ id: "s-1", name: "Ann", email: "ann@x.test" }], groups: [{ id: "g1", name: "G1", studentIds: ["x", "y"] }, { id: "g2", name: "G2", studentIds: ["z"] }], groupings: [{ id: "gs-poll", groups: [{ id: "p1", studentIds: [] }] }, { id: "mine", groups: [{ id: "m1", studentIds: ["x"] }, { id: "m2", studentIds: [] }] }] } as unknown as Course;
  noteRemoved(c2, c2.students[0]);
  c2.students = [];
  const back = takeBackSeat(c2, { email: "ANN@x.test" });
  check("removed, added back by email: the old place", back?.id === "s-1" && !c2.removed, back);
  placeInGroups(c2, "s-9");
  check("a new student joins the smallest groups", c2.groups![1].studentIds.includes("s-9") && c2.groupings![1].groups[1].studentIds.includes("s-9"));
  check("…but not a sign-up poll's", !c2.groupings![0].groups[0].studentIds.includes("s-9"));

  let failed = 0;
  for (const [name, ok, extra] of rows) { if (!ok) failed++; console.log(`${ok ? "  ✓" : "  ✗"} ${name}${!ok && extra !== undefined ? ` — ${JSON.stringify(extra)}` : ""}`); }
  console.log(`\n${rows.length - failed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}
main();
