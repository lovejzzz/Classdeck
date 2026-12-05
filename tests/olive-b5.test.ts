// Olive v0.1 (B5, the plan's acceptance): "draft feedback for 24 students" is more than 5 times faster than one model
// writing them one after another, costs less (the drafts on the lowest-cost model), and her check catches a draft
// that's wrong about the work. A stand-in AI that takes 150 ms an answer; nothing real is sent.
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olive-b5.test.ts)
import { db } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { sealKey } from "../lib/aifeedback";
import { cleanCard } from "../lib/cleancard";
import { assistantsOf } from "../lib/assistants";
import { startFeedback } from "../lib/laptop";
import type { Module, Progress } from "../lib/types";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }
let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 700)}`); };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ASK = 150;

const seen: { model: string; system: string; text: string }[] = [];
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
  const u = String(url);
  if (u.endsWith("/v1/models")) return new Response(JSON.stringify({ data: [{ id: "gpt-new", created: 1790000000 }, { id: "gpt-new-mini", created: 1790000000 }] }), { status: 200 });
  const body = JSON.parse(String(init?.body ?? "{}"));
  const system = String(body.messages?.[0]?.content ?? ""), text = String(body.messages?.[1]?.content ?? "");
  seen.push({ model: body.model, system, text });
  await wait(ASK);
  let out: object = {};
  // One assistant gets it wrong: praises three rules that aren't there.
  if (/draft a teacher's feedback/.test(system)) out = /Only one rule/.test(text) ? { verdict: "good", text: "Great work: all three of your rules are clear and each one has a reason." } : { verdict: "good", text: "Good work: your three rules are clear. Next, add a reason for rule 2." };
  else if (/Check a teacher's drafted feedback on each piece of work/.test(system)) {
    // Her check, three to an ask, each draft beside its work: the one that praises what isn't there is rewritten.
    const works = text.split("\n").filter((l) => /^\d+\. Work:/.test(l));
    out = { results: works.map((l) => (/only what's true|true to that work/.test(system) && /Only one rule/.test(l) ? { verdict: "revise", text: "You have one rule so far, and it's a good one. Next, add two more, each with a reason." } : { ok: true })) };
  }
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }], usage: { prompt_tokens: 800, completion_tokens: 120 } }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

async function main() {
  const d = db();
  d.users["u-b"] = { id: "u-b", email: "b@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now(), labs: ["olive01"] } as never;
  const user = d.users["u-b"];
  user.ai = { provider: "openai", model: "gpt-new", key: sealKey("sk-teacher"), tail: "cher" };
  const a = assistantsOf(user)[0];
  const c = makeCourse("u-b", "Camp", [{ id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "Rules", branches: {}, modules: [cleanCard({ id: "m-r", type: "submit", kind: "answer", title: "Three fire rules", body: "Write three rules, each with a reason.", audience: { kind: "all" }, tools: [] } as unknown as Module)] }] }] as never);
  c.students = Array.from({ length: 24 }, (_, i) => ({ id: `s${i}`, name: `Student ${i}` }) as never);
  const p = (d.progress[c.id] ??= {});
  for (let i = 0; i < 24; i++) (p[`s${i}`] ??= {})["m-r"] = { status: "done", output: i === 17 ? "Only one rule: keep water near, because fire spreads." : "1. Water near, it spreads. 2. Small fire. 3. Never alone, wind.", handedAt: Date.now(), updatedAt: Date.now() } as Progress;

  const t0 = Date.now();
  const f = await startFeedback(user, a.name, c.id);
  for (let i = 0; i < 400 && f.state !== "waiting"; i++) await wait(25);
  const took = Date.now() - t0;
  const serial = 24 * ASK + ASK; // one model, one after another, then the check
  check(`24 drafts, more than 5 times faster than one after another (${took} ms against ${serial} ms)`, f.drafts!.filter((x) => x.text).length === 24 && took * 5 < serial, { took, serial, state: f.state });
  check("the drafts on the lowest-cost model, her check on the teacher's: lower cost", seen.filter((x) => /draft a teacher's feedback/.test(x.system)).every((x) => x.model === "gpt-new-mini") && seen.filter((x) => /check a teacher's drafted/.test(x.system)).every((x) => x.model === "gpt-new"));
  const bad = f.drafts!.find((x) => x.student === "s17")!;
  check("her check caught the draft that praised what wasn't there", /one rule so far/.test(bad.text) && !/all three/.test(bad.text), bad.text);
  check("and left the right ones alone", f.drafts!.filter((x) => x.student !== "s17").every((x) => /add a reason for rule 2/.test(x.text)));

  console.log(`\n${passed} passed${failures.length ? `, ${failures.length} failed:\n${failures.map((x) => `  ✗ ${x}`).join("\n")}` : ""}`);
  process.exit(failures.length ? 1 : 0);
}
main();
