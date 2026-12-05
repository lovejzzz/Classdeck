// Olive v0.1 (N1, the plan's acceptance): a week with the plan's 8 kinds of problem planted in it — a dead end after a
// wrong answer, a "right" answer that's wrong, an unclear question, a broken video link, a card that takes much longer
// than it says, peer feedback that reaches nobody, a discussion with no opening question, a due date before its
// lesson — walked by her test students; she must find at least 7, each with its fix, and leave no trace in the real
// course. Her reading of the questions is a real model (the local Claude CLI: nothing sent anywhere); only the
// broken link is faked (its address answers 404). Runs in a throwaway folder:
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olive-walk8.test.ts)
import { db } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { cleanCard } from "../lib/cleancard";
import { sealKey } from "../lib/aifeedback";
import { assistantsOf } from "../lib/assistants";
import { startWalk, steer } from "../lib/laptop";
import type { Module } from "../lib/types";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }
const model = process.argv[2] ?? "claude-sonnet-5-5";
let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 900)}`); };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const real = globalThis.fetch;
globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => (/deadbeef/.test(String(url)) ? new Response("gone", { status: 404 }) : real(url as never, init))) as typeof fetch;

const card = (x: Record<string, unknown>) => cleanCard({ audience: { kind: "all" }, tools: [], body: "", ...x } as unknown as Module);
const long = Array.from({ length: 1400 }, (_, i) => `word${i}`).join(" ");

async function main() {
  const d = db();
  d.users["u-w"] = { id: "u-w", email: "w@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now(), labs: ["olive01"], ai: { provider: "anthropic", key: sealKey("claude-cli"), model } } as never;
  const user = d.users["u-w"];
  const a = assistantsOf(user)[0];
  const c = makeCourse("u-w", "Outdoor skills", [
    { id: "w1", title: "Week 1", date: "2027-01-04", lessons: [
      { id: "l1", title: "Maps", date: "2027-01-05", branches: {}, modules: [
        card({ id: "m-dead", type: "practice", kind: "quiz", title: "North on a map", questions: [{ id: "q1", text: "On most maps, which edge is north?", options: ["The top", "The bottom"], answer: 0 }] }),
        card({ id: "m-wrong", type: "practice", kind: "quiz", title: "Pace counting", questions: [{ id: "q1", text: "You walk 8 rows of 7 paces. How many paces is that?", options: ["54", "56"], answer: 0 }] }),
        card({ id: "m-vague", type: "practice", kind: "quiz", title: "Pick one", questions: [{ id: "q1", text: "Which one is better?", options: ["A compass", "A map"], answer: 0 }] }),
        card({ id: "m-video", type: "read", kind: "content", title: "Video: using a compass", body: "Watch how to hold a compass.", attachments: [{ kind: "link", url: "https://www.youtube.com/watch?v=deadbeef00", name: "Using a compass" }], minutes: 5 }),
        card({ id: "m-long", type: "read", kind: "content", title: "Reading contour lines", body: long, minutes: 2 }),
      ] },
      { id: "l2", title: "Out and about", date: "2027-01-07", branches: {}, modules: [
        card({ id: "m-peer", type: "submit", kind: "answer", title: "Plan a route", body: "Plan a 3 km route and say why.", peers: "comment", peersIn: "some" }),
        card({ id: "m-talk", type: "wall", kind: "discussion", title: "Trail stories", body: "Share your trail stories here." }),
        card({ id: "m-due", type: "submit", kind: "answer", title: "Pack list", body: "List what you'd pack for a day hike.", due: "2027-01-03" }),
      ] },
    ] },
  ] as never);
  c.students = [{ id: "s1", name: "Omar Haddad" } as never, { id: "s2", name: "Sam Okafor" } as never, { id: "s3", name: "Lena Fischer" } as never];
  const before = JSON.stringify(c);

  const j = startWalk(user, a.name, c.id, ["w1"]);
  for (let i = 0; i < 3; i++) steer(user.id, j.id, "faster");
  for (let i = 0; i < 2400 && j.state === "running"; i++) await wait(100);
  check("the walk ran to the end, with three or more test students", j.state === "done" && j.students.length >= 3, { state: j.state, error: j.error });

  const on = (id: string, kinds: string[], re?: RegExp) => j.snags.some((s) => s.card === id && kinds.includes(s.kind) && (!re || re.test(s.text)));
  const found: Record<string, boolean> = {
    "dead end after a wrong answer": on("m-dead", ["stuck", "no-help"]) || j.snags.some((s) => /North on a map/.test(s.text) && /nowhere|dead|nothing/i.test(s.text)),
    "a “right” answer that's wrong": on("m-wrong", ["check"], /marked right isn't/),
    "an unclear question": on("m-vague", ["check"], /unclear/),
    "a broken video link": j.snags.some((s) => /deadbeef|Using a compass|Video: using a compass/.test(s.text) && /(broken|404|doesn't open|didn't open|not found|gone|isn't available|couldn't be reached)/i.test(s.text)),
    "a card that takes much longer than it says": on("m-long", ["time"]),
    "peer feedback that reaches nobody": on("m-peer", ["peer"]),
    "a discussion with no opening question": on("m-talk", ["talk"], /opening question/),
    "a due date before its lesson": on("m-due", ["due"]),
  };
  const n = Object.values(found).filter(Boolean).length;
  for (const [k, v] of Object.entries(found)) console.log(`    ${v ? "found" : "MISSED"}: ${k}`);
  check(`found at least 7 of the 8 planted problems (${n})`, n >= 7, { found, snags: j.snags.map((s) => [s.kind, s.text]) });
  check("each problem comes with its fix (one press: Fix)", j.snags.filter((s) => !s.idea).every((s) => s.fix.length > 10));
  check("no false alarm on the fine question (“North on a map” isn't marked wrong or unclear)", !j.snags.some((s) => s.card === "m-dead" && s.kind === "check"), j.snags.filter((s) => s.card === "m-dead"));
  check("the real course is untouched, and no test student is in it", JSON.stringify(d.courses[c.id]) === before && !Object.values(d.courses).some((x) => x.sandbox));

  console.log(`\n${passed} passed${failures.length ? `, ${failures.length} failed:\n${failures.map((x) => `  ✗ ${x}`).join("\n")}` : ""}`);
  process.exit(failures.length ? 1 : 0);
}
main();
