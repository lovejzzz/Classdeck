// Olive v0.2 against a stand-in AI (no real keys, nothing sent anywhere): what each step of olive-v02/plan.html adds,
// checked as it lands. Runs in a throwaway folder:
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olive-v02.test.ts)
import { db } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { sealKey } from "../lib/aifeedback";
import { assistantsOf, talk } from "../lib/assistants";
import { citesIn, unbacked, withoutCites } from "../lib/cites";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/") && !process.cwd().includes("scratchpad")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }
let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 600)}`); };

let script: (object | string | (() => object))[] = [];
let asked: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
  if (!String(u).includes("api.openai.com")) return realFetch(u, init);
  asked.push(String(JSON.parse(String(init?.body ?? "{}")).messages?.[1]?.content ?? ""));
  const raw = script.shift();
  const next = typeof raw === "function" ? raw() : raw;
  const content = typeof next === "string" ? next : JSON.stringify(next ?? { reply: "(out of script)" });
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

async function main() {
  // —— Step 0: citations, told apart ——
  const found = citesIn("Quizzing helps (Roediger & Karpicke, 2006). Agarwal et al. (2021) agree; see doi:10.1007/s10648-021-09595-9 and the Journal of Applied Psychology. In 2019 it rained.");
  check("citations found: bracketed, author (year), DOI, journal", found.some((c) => c.author === "Roediger" && c.year === "2006") && found.some((c) => c.author === "Agarwal" && c.year === "2021") && found.some((c) => c.doi?.startsWith("10.1007/")) && found.some((c) => /Journal of Applied/.test(c.raw)), found);
  check("“In 2019” isn't a citation", !citesIn("In 2019 the class grew. Since (2020) it's been bigger.").length, citesIn("In 2019 the class grew."));
  check("backed by what was read: kept", unbacked("As Roediger (2006) found…", "Roediger, H. L. & Karpicke 2006 Test-enhanced learning").length === 0);
  check("not read anywhere: unbacked", unbacked("As Smith (2015) found…", "nothing about it").length === 1);
  check("taken out cleanly", withoutCites("Quizzing helps (Smith, 2015). It works.", unbacked("Quizzing helps (Smith, 2015). It works.", "")) === "Quizzing helps. It works.", withoutCites("Quizzing helps (Smith, 2015). It works.", unbacked("Quizzing helps (Smith, 2015). It works.", "")));

  const d = db();
  d.users["u-r"] = { id: "u-r", email: "r@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now(), labs: ["olive01", "olive02"] } as never;
  const user = d.users["u-r"];
  user.ai = { provider: "openai", model: "gpt-new", key: sealKey("sk-teacher"), tail: "cher" };
  makeCourse("u-r", "Science 7", [{ id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "Lesson one", branches: {}, modules: [] }] }] as never);
  const a = assistantsOf(user)[0];
  a.chat.push({ from: "ai", text: "Hello.", at: Date.now() - 1000 });

  // —— Step 0: from memory, she's asked to say it without the source; still there, it's taken out ——
  script = [
    { reply: "Yes: quizzing beats re-reading (Roediger & Karpicke, 2006), by a lot." },
    { reply: "Yes: quizzing generally beats re-reading for remembering. I haven't checked a source for this; I can look it up properly if you'd like." },
  ];
  asked = [];
  let r = await talk(user, a, "Does quizzing help memory?", undefined, false, "http://x");
  check("a source from memory: she's asked to say it without", asked.some((x) => /names sources you haven't read this turn/.test(x) && /Roediger & Karpicke, 2006/.test(x)), asked.at(-1)?.slice(-600));
  check("…and her answer has no made-up source", !citesIn(r.reply).length && /haven't checked/.test(r.reply), r.reply);

  script = [
    { reply: "Yes (Smith, 2015)." },
    { reply: "Yes, as Smith (2015) showed." },
  ];
  r = await talk(user, a, "And spacing?", undefined, false, "http://x");
  check("said twice anyway: the source is taken out", !citesIn(r.reply).length, r.reply);

  // A source the teacher named themselves is theirs to talk about.
  script = [{ reply: "Roediger & Karpicke (2006) is the classic one, yes." }];
  asked = [];
  r = await talk(user, a, "Is Roediger & Karpicke 2006 the classic study?", undefined, false, "http://x");
  check("a source the teacher named isn't questioned", /Roediger/.test(r.reply) && !asked.some((x) => /names sources you haven't read/.test(x)), r.reply);

  // Off: nothing of this.
  user.labs = ["olive01"];
  script = [{ reply: "Yes (Smith, 2015)." }];
  r = await talk(user, a, "Spacing?", undefined, false, "http://x");
  check("v0.2 off: as before", r.reply.includes("Smith, 2015"), r.reply);
  user.labs = ["olive01", "olive02"];

  console.log(`\n${passed} passed${failures.length ? `, ${failures.length} failed:\n  ✗ ${failures.join("\n  ✗ ")}` : ""}`);
  process.exit(failures.length ? 1 : 0);
}
main();
