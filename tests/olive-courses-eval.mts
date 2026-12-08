// Olive builds whole courses: three very different teachers, each a conversation of several turns from an empty account
// (a Grade 10 chemistry unit, a graduate ethics seminar with real readings, a Year 3 art course for eight-year-olds).
// Runs on a real model (the local Claude CLI, so nothing is sent anywhere); keeps each conversation, the courses she
// made and every ask to the model, for olive-courses-judge.mts and for tracing causes.
//   d=$(mktemp -d) && (cd "$d" && OLIVE_LOG_DIR=<abs logs> CLAUDE_CLI=<repo>/tests/olive-cli-log.mjs npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olive-courses-eval.mts <out.json> [model] [only=chem,ethics])
import fs from "node:fs";
import { db, save, type User } from "../lib/store";
import { sealKey } from "../lib/aifeedback";
import { assistantsOf, talk, type Where } from "../lib/assistants";
import type { Course } from "../lib/types";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }
const [, , outFile = "olive-courses.json", model = "claude-sonnet-5-5", onlyArg] = process.argv;
const only = onlyArg?.startsWith("only=") ? new Set(onlyArg.slice(5).split(",")) : null;
const labs = ["olive01", "olive02"];

type Teacher = { id: string; who: string; turns: string[] };
const TEACHERS: Teacher[] = [
  { id: "chem", who: "Ms. Rivera, Grade 10 chemistry teacher (15–16 year olds), public high school", turns: [
    "I teach Grade 10 chemistry. Make me a 4-week unit on chemical reactions: balancing equations, types of reactions, reaction rates, and a final week on stoichiometry. Three lessons a week. Each lesson should have a short reading, a practice quiz with right answers, and something they hand in.",
    "Start it on January 11, 2027, with lessons on Monday, Wednesday and Friday.",
    "Week 1's quizzes look too easy. Make them harder — real balancing problems where they have to work out the coefficients.",
    "Add a lab report at the end of week 3 on how temperature changes reaction rate. Groups of 3 write it together, and the other groups give feedback.",
    "Add six demo students so I can see it working, and put them in two groups of three.",
    "Check the whole course for problems and fix anything you find.",
    "Roughly how long is each week for a student?",
  ] },
  { id: "ethics", who: "Dr. Okafor, philosophy professor running a graduate seminar", turns: [
    "I'm putting together a 6-week graduate seminar called 'Ethics of Artificial Intelligence'. One session a week. Each week: an assigned reading, a discussion where they respond to each other, and a short reflection. Topics in order: fairness, privacy, autonomy and responsibility, AI and labour, existential risk, governance.",
    "For the readings, use real, well-known papers or book chapters, with full citations. Don't invent anything.",
    "The reflections should be marked against a rubric: argument, use of the reading, clarity. Give them AI feedback before I mark them.",
    "Week 6 should end with a final essay proposal, 500 words. Peers in small groups review each other's proposals.",
    "Start it on February 1, 2027, sessions on Mondays. The proposal is due the Friday after the last session.",
    "Keep week 6 back for now, I'll open it later.",
    "What does a student see when they open week 1?",
  ] },
  { id: "art", who: "Mr. Chen, Year 3 class teacher (8 year olds), primary school", turns: [
    "I teach Year 3, they're 8. Make a little 3-week art course about colours in nature. Very simple words, short cards, lots of drawing and photo tasks — they can't type much.",
    "Add a fun poll in each week.",
    "In week 2 add a short video about mixing colours.",
    "The readings are still too long for them. Every reading should be three short sentences at most.",
    "When they finish a drawing, they should share it with the class and classmates can leave a sticker or a kind comment.",
    "Start it on March 2, 2027, two lessons a week on Tuesdays and Thursdays.",
    "Is there anything in here that's too hard for 8 year olds?",
  ] },
];

const mods = (c: Course) => c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules));
const nested = (c: Course) => new Set(mods(c).flatMap((g) => g.members ?? []));
const mapScreen = (c: Course) => `Course page “${c.title}”, Map tab. ${c.weeks.map((w) => `${w.title}${w.date ? ` (from ${w.date})` : ""}${w.off ? " (kept back)" : ""}: ${w.lessons.map((l) => `lesson “${l.title}” — ${l.modules.filter((x) => !nested(c).has(x.id)).map((x) => x.members ? `bundle “${x.title}”` : `“${x.title}”`).join(", ") || "no cards"}`).join("; ")}`).join(". ")}.`;
const strip = (c: Course) => JSON.parse(JSON.stringify(c, (k, v) => (k === "joinCode" || k === "createdAt" || k === "profile" || k === "levels" ? undefined : v)));

type Out = { id: string; who: string; turns: { said: string; reply: string; did: string[]; line: Record<string, unknown>; ms: number; error?: string }[]; courses: unknown[]; others: Record<string, unknown>; pending: unknown[]; ms: number; tag: string };

async function run(t: Teacher, n: number): Promise<Out> {
  const d = db();
  const uid = `u-ce${n}`;
  d.users[uid] = { id: uid, email: `courses-eval${n}@example.test`, name: t.who.split(",")[0], hash: "", salt: "", createdAt: Date.now(), ai: { provider: "anthropic", key: sealKey("claude-cli"), model }, labs } as unknown as User;
  const user = d.users[uid];
  save();
  const a = assistantsOf(user)[0];
  a.chat.push({ from: "ai", text: "Hi! I'm Olive.", at: Date.now() - 60_000 });
  const turns: Out["turns"] = [];
  const t0 = Date.now();
  const mine = () => Object.values(db().courses).filter((x) => x.ownerId === uid).sort((x, y) => (y.createdAt ?? 0) - (x.createdAt ?? 0));
  for (const say of t.turns) {
    const c = mine()[0];
    const where: Where = c ? { path: `/teach/${c.id}`, screen: mapScreen(c) } : { path: "/teach", screen: "Courses page: no courses yet. A “New course” button." };
    const s0 = Date.now();
    try {
      const r = await talk(user, a, say, undefined, false, "http://localhost:3000", { where });
      const line = { ...(a.chat.at(-1) ?? {}) } as Record<string, unknown>;
      delete line.text;
      turns.push({ said: say, reply: r.reply, did: r.did, line, ms: Date.now() - s0 });
    } catch (e) { turns.push({ said: say, reply: "", did: [], line: {}, ms: Date.now() - s0, error: String((e as Error).message ?? e) }); }
    console.log(`  ${t.id} turn ${turns.length} (${Math.round((Date.now() - s0) / 1000)}s): ${turns.at(-1)!.did.length} actions${turns.at(-1)!.error ? ` — ERROR ${turns.at(-1)!.error!.slice(0, 120)}` : ""}`);
  }
  const cs = mine();
  const others: Record<string, unknown> = {};
  for (const k of ["progress", "posts", "held", "marks", "events"]) {
    const v = Object.fromEntries(cs.map((c) => [c.id, (db() as unknown as Record<string, Record<string, unknown>>)[k]?.[c.id]]).filter(([, x]) => x != null));
    if (Object.keys(v).length) others[k] = v;
  }
  const { jobsOf } = await import("../lib/laptop");
  const jobs = jobsOf(uid).map((j) => ({ id: j.id, title: j.title, state: j.state }));
  if (jobs.length) others.laptopJobs = jobs;
  return { id: t.id, who: t.who, turns, courses: cs.map(strip), others, pending: (a.pending ?? []).map((p) => ({ name: p.name, title: p.title, state: p.state, args: p.args })), ms: Date.now() - t0, tag: uid };
}

async function main() {
  const list = TEACHERS.filter((t) => !only || only.has(t.id));
  const out: Out[] = [];
  await Promise.all(list.map(async (t, i) => { const r = await run(t, i); out.push(r); console.log(`· ${r.id} done (${Math.round(r.ms / 60000)} min)`); fs.writeFileSync(outFile, JSON.stringify(out, null, 1)); }));
  out.sort((x, y) => x.id.localeCompare(y.id));
  fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
  console.log(`\n${out.length} teachers → ${outFile}`);
  process.exit(0);
}
main();
