// Olive v0.1 (B1, B2, B3) against a stand-in AI: her changes in a course with real students wait on Hold, marked as
// hers, until the teacher accepts; in a demo-only course they're live; each request is one round that can be taken
// back whole (keeping what someone changed since); she's held to what she claims; and she goes on after a press.
// With Olive v0.1 off, nothing of this happens. No real keys, nothing sent anywhere. Runs in a throwaway folder:
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olive-changes.test.ts)
import { db } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { sealKey } from "../lib/aifeedback";
import { cleanCard } from "../lib/cleancard";
import { assistantsOf, talk } from "../lib/assistants";
import { changesOf, diffOf, undoRound } from "../lib/changes";
import { runTool } from "../lib/assistanttools";
import { overlay } from "../lib/held";
import type { Course, Module } from "../lib/types";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }
let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 500)}`); };

let script: (object | string | (() => object))[] = [];
let asked: string[] = [];
globalThis.fetch = (async (_u: string | URL, init?: RequestInit) => {
  asked.push(String(JSON.parse(String(init?.body ?? "{}")).messages?.[1]?.content ?? ""));
  const raw = script.shift();
  const next = typeof raw === "function" ? raw() : raw;
  const content = typeof next === "string" ? next : JSON.stringify(next ?? { reply: "(out of script)" });
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

const card = (id: string, title: string) => cleanCard({ id, type: "submit", kind: "answer", title, body: "Write.", audience: { kind: "all" }, tools: [] } as Module);
const mod = (c: Course, id: string) => c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).find((m) => m.id === id);
const shown = (c: Course, id: string) => overlay(c.weeks.flatMap((w) => w.lessons), db().held[c.id] ?? []).flatMap((l) => l.modules).find((m) => m.id === id);

async function main() {
  const d = db();
  d.users["u-v"] = { id: "u-v", email: "v@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now(), labs: ["olive01"] } as never;
  const user = d.users["u-v"];
  user.ai = { provider: "openai", model: "gpt-new", key: sealKey("sk-teacher"), tail: "cher" };
  const real = makeCourse("u-v", "Real class", [{ id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "Lesson one", branches: {}, modules: [card("m-a", "Alpha"), card("m-b", "Beta")] }] }] as never);
  real.students = [{ id: "s1", name: "Omar Haddad" } as never, { id: "s-d", name: "Demo", demo: true } as never];
  const demo = makeCourse("u-v", "Demo class", [{ id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "Lesson one", branches: {}, modules: [card("m-c", "Gamma")] }] }] as never);
  demo.students = [{ id: "s-d", name: "Demo", demo: true } as never];
  const a = assistantsOf(user)[0];
  a.chat.push({ from: "ai", text: "Hello.", at: Date.now() - 1000 });

  // —— Real students: her change waits on Hold, hers, and students keep the old card ——
  script = [
    { tools: [{ name: "update_card", args: { course_id: real.id, card_id: "m-a", changes: { title: "Alpha, better" } } }] },
    { reply: "I renamed it to “Alpha, better”. It waits for your OK." },
  ];
  asked = [];
  await talk(user, a, "Rename Alpha to Alpha, better", undefined, false, "http://x");
  if (process.env.DEBUG_V01) console.log("DEBUG", JSON.stringify({ chat: a.chat.slice(-1), held: d.held[real.id], changes: d.changes[real.id]?.length, pending: a.pending?.slice(-2), lastAsk: asked.at(-1)?.slice(-1500) }, null, 1));
  check("students still have the old card", mod(real, "m-a")?.title === "Alpha", mod(real, "m-a"));
  check("the map shows her change (on Hold)", shown(real, "m-a")?.title === "Alpha, better", shown(real, "m-a"));
  const unit = (d.held[real.id] ?? []).find((h) => (h as { olive?: string }).olive);
  check("the held unit is marked as hers and this round's", !!unit && (unit as { olive?: string }).olive === changesOf(real.id)[0]?.id, d.held[real.id]);
  check("she was told it waits for the teacher's Accept", asked.some((x) => /waits on Hold, marked as yours/.test(x)), asked.at(-1)?.slice(-800));
  check("she reads back what it is now", asked.some((x) => /Read back, as it is now: card “Alpha, better”/.test(x)));
  const r1 = changesOf(real.id)[0];
  check("one round, with what was asked and done", !!r1 && /Rename Alpha/.test(r1.asked) && r1.did.length === 1 && r1.state === "open", r1);
  const df = diffOf(r1, real);
  check("the round's diff: Alpha's title, before → after, held", df.cards.length === 1 && df.cards[0].fields.some((f) => f.name === "Title" && f.before === "Alpha" && f.after === "Alpha, better") && df.cards[0].held, df);

  // —— A change the teacher has waiting on Hold stays theirs, untouched, when she changes another card ——
  d.held[real.id] = [...(d.held[real.id] ?? []), { id: "h-teacher", at: Date.now(), by: "v@example.test", cards: { "m-b": { lesson: "l1", after: "m-a", now: { ...mod(real, "m-b")!, title: "Beta, the teacher's" } } } }];
  script = [{ tools: [{ name: "update_card", args: { course_id: real.id, card_id: "m-a", changes: { body: "Write two lines." } } }] }, { reply: "I changed the text; it waits for your OK." }];
  await talk(user, a, "Change Alpha's text", undefined, false, "http://x");
  const teacherUnit = (d.held[real.id] ?? []).find((h) => h.id === "h-teacher");
  check("the teacher's own change on Hold is kept, as theirs", teacherUnit?.cards["m-b"]?.now?.title === "Beta, the teacher's" && !(teacherUnit as { olive?: string }).olive, d.held[real.id]);
  const lastRound = changesOf(real.id).at(-1)!;
  check("…and isn't counted as hers", diffOf(lastRound, real).cards.every((c) => c.id === "m-a"), diffOf(lastRound, real).cards.map((c) => c.id));
  check("both her rounds on that card name the same waiting unit", !!changesOf(real.id)[0].held?.length && changesOf(real.id)[0].held![0] === lastRound.held?.[0], changesOf(real.id).map((x) => x.held));
  check("her second change to a card waiting on Hold keeps her first", shown(real, "m-a")?.title === "Alpha, better" && shown(real, "m-a")?.body === "Write two lines.", shown(real, "m-a"));
  d.held[real.id] = (d.held[real.id] ?? []).filter((h) => h.id !== "h-teacher");

  // —— A help card she adds, and the quiz's wrong answer dealing it: both wait together, wired ——
  const quizCard = cleanCard({ id: "m-q", type: "practice", kind: "choice", title: "Which wood?", body: "", audience: { kind: "all" }, tools: [], questions: [{ id: "q1", text: "Which lights best?", options: ["Wet logs", "Dry twigs"], answer: 1 }] } as unknown as Module);
  real.weeks[0].lessons[0].modules.push(quizCard);
  const helpId = () => Object.values(d.held[real.id] ?? {}).flatMap((h) => Object.entries(h.cards)).find(([, x]) => x.now?.title === "Stuck? Dry wood burns")?.[0];
  script = [
    { tools: [{ name: "add_cards", args: { course_id: real.id, lesson_id: "l1", after_card_id: "m-q", cards: [{ kind: "content", title: "Stuck? Dry wood burns", body: "Wet logs smoke. Try again." }] } }] },
    () => ({ tools: [{ name: "update_card", args: { course_id: real.id, card_id: "m-q", changes: { questions: [{ text: "Which lights best?", options: ["Wet logs", "Dry twigs"], answer: 1, deals: [helpId(), null] }] } } }] }),
    { reply: "I added a help card and the wrong answer deals it; both wait for your OK." },
  ];
  asked = [];
  await talk(user, a, "Add a help card for a wrong answer on Which wood?", undefined, false, "http://x");
  if (process.env.DEBUG_V01) console.log("ADDDBG", asked.map((x) => (x.split("What you've done so far this turn:")[1] ?? "").slice(0, 1600)).join("\n=====\n"));
  const hid = helpId();
  check("the help card waits on Hold", !!hid && !mod(real, hid), { hid, held: d.held[real.id] });
  check("the quiz's wrong answer deals it (on Hold too, together)", !!hid && JSON.stringify(shown(real, "m-q")?.questions?.[0]?.next ?? []).includes(hid!) && !asked.some((x) => /isn’t a ref in this call/.test(x)), { next: shown(real, "m-q")?.questions, last: asked.at(-1)?.slice(-400) });
  const together = (d.held[real.id] ?? []).find((h) => h.cards["m-q"]);
  check("…in one unit, so they're dealt together", !!together && !!hid && !!together.cards[hid], d.held[real.id]?.map((h) => Object.keys(h.cards)));

  // —— Accept: the teacher deals her unit, and students get it ——
  const herUnits = (d.held[real.id] ?? []).filter((h) => (h as { olive?: string }).olive).map((h) => h.id);
  const dealt = await runTool(user, "http://x", "deal_cards", { course_id: real.id, unit_ids: herUnits, confirmed: true });
  check("accepted, students have the new card (both her changes)", mod(real, "m-a")?.title === "Alpha, better" && mod(real, "m-a")?.body === "Write two lines." && !(d.held[real.id] ?? []).length, { dealt, held: d.held[real.id] });
  check("accepted: the help card is live and the wrong answer deals it", !!hid && !!mod(real, hid) && JSON.stringify(mod(real, "m-q")?.questions?.[0]?.next ?? []).includes(hid!), mod(real, "m-q")?.questions);

  // —— Undo a round, whole ——
  script = [
    { tools: [{ name: "update_card", args: { course_id: demo.id, card_id: "m-c", changes: { title: "Gamma two" } } }, { name: "update_lesson", args: { course_id: demo.id, lesson_id: "l1", title: "Lesson renamed" } }] },
    { reply: "Done: I renamed the card and the lesson." },
  ];
  await talk(user, a, "Rename Gamma and the lesson", undefined, false, "http://x");
  check("demo-only course: live at once, nothing on Hold", mod(demo, "m-c")?.title === "Gamma two" && !(d.held[demo.id] ?? []).length);
  const r2 = changesOf(demo.id).at(-1)!;
  check("the round has both changes", r2.did.length === 2 && diffOf(r2, demo).other.some((o) => o.name === "Lesson title"), diffOf(r2, demo));
  const u2 = undoRound(demo, r2);
  check("taken back whole: card and lesson as they were", mod(demo, "m-c")?.title === "Gamma" && demo.weeks[0].lessons[0].title === "Lesson one" && r2.state === "undone", u2);

  // —— Undo keeps what someone changed since ——
  script = [{ tools: [{ name: "update_card", args: { course_id: demo.id, card_id: "m-c", changes: { title: "Gamma three" } } }] }, { reply: "I renamed it." }];
  await talk(user, a, "Rename Gamma again", undefined, false, "http://x");
  const r3 = changesOf(demo.id).at(-1)!;
  mod(demo, "m-c")!.title = "Teacher's own title";
  const u3 = undoRound(demo, r3);
  check("the teacher's later change is kept, and named", mod(demo, "m-c")?.title === "Teacher's own title" && u3.kept.includes("Teacher's own title"), u3);

  // —— Her own undo tool, through a turn ——
  script = [{ tools: [{ name: "update_card", args: { course_id: demo.id, card_id: "m-c", changes: { title: "Gamma four" } } }] }, { reply: "Renamed." }];
  await talk(user, a, "Call it Gamma four", undefined, false, "http://x");
  script = [{ tools: [{ name: "undo_my_changes", args: { course_id: demo.id } }] }, { reply: "I put it back." }];
  await talk(user, a, "Undo that", undefined, false, "http://x");
  check("“undo that”: her last round taken back", mod(demo, "m-c")?.title === "Teacher's own title", mod(demo, "m-c"));

  // —— B1: she says it's done and nothing was done: she's told, once, and goes on ——
  script = [{ reply: "Done: I renamed Beta to Bravo." }, { tools: [{ name: "update_card", args: { course_id: demo.id, card_id: "m-c", changes: { title: "Bravo" } } }] }, { reply: "Now it's renamed." }];
  asked = [];
  await talk(user, a, "Rename it to Bravo", undefined, false, "http://x");
  check("a claim with nothing done is checked", asked.some((x) => /Check before you answer: your answer says you did something/.test(x)), asked.map((x) => x.slice(-300)));
  check("…and she did it", mod(demo, "m-c")?.title === "Bravo");

  // —— B2: going on after a press: no new line from the teacher, her request carried on ——
  const lines = a.chat.length;
  script = [{ reply: "The Access tab is open; I'm closing the card now.", press: "Close editor" }];
  asked = [];
  await talk(user, a, "", undefined, false, "http://x", { cont: { pressed: "Access" }, where: { path: "/teach/x", screen: "Card window open: “Bravo”; tabs Details, Access (open)", pressable: ["Close editor", "Details", "Access"] } });
  check("going on adds no line of the teacher's", a.chat.length === lines + 1 && a.chat.at(-1)!.from === "ai", a.chat.slice(-2));
  check("…and carries their last request, with what she pressed", /You just pressed “Access”/.test(asked[0] ?? "") && /Rename it to Bravo/.test(asked[0] ?? ""), asked[0]?.slice(-500));
  check("she can press anything named on the page", a.chat.at(-1)!.press === "Close editor", a.chat.at(-1));

  // —— Off: none of it ——
  user.labs = [];
  script = [{ tools: [{ name: "update_card", args: { course_id: real.id, card_id: "m-b", changes: { title: "Beta, live" } } }] }, { reply: "Renamed it." }];
  asked = [];
  const before = changesOf(real.id).length;
  await talk(user, a, "Rename Beta", undefined, false, "http://x");
  check("off: as before, a change with real students waits for a Do it (no Hold)", mod(real, "m-b")?.title === "Beta" && !(d.held[real.id] ?? []).some((h) => h.cards["m-b"]) && !!a.pending?.some((p) => p.state === "waiting" && p.name === "update_card"), { m: mod(real, "m-b"), p: a.pending?.slice(-1) });
  check("off: no round kept, no read-back, no v0.1 words", changesOf(real.id).length === before && !asked.some((x) => /\(Read back|waits on Hold, marked as yours|Check before you answer/.test(x.split("What you've done so far this turn:")[1] ?? "")), { n: changesOf(real.id).length, before });
  script = [{ reply: "I closed it.", press: "Close editor" }];
  await talk(user, a, "", undefined, false, "http://x", { cont: { pressed: "Access" }, where: { path: "/teach/x", pressable: ["Close editor"] } });
  check("off: going on is ignored (a normal turn)", !(a.chat.at(-1)!.press));

  console.log(`\n${passed} passed${failures.length ? `, ${failures.length} failed:\n${failures.map((f) => `  ✗ ${f}`).join("\n")}` : ""}`);
  process.exit(failures.length ? 1 : 0);
}
main();
