// Olive v0.2 against a stand-in AI (no real keys, nothing sent anywhere): what each step of olive-v02/plan.html adds,
// checked as it lands. Runs in a throwaway folder:
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olive-v02.test.ts)
import { db } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { sealKey } from "../lib/aifeedback";
import { assistantsOf, talk } from "../lib/assistants";
import { citesIn, unbacked, withoutCites } from "../lib/cites";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import crypto from "node:crypto";
import { answer as research } from "./research/standin";
import { jobsOf } from "../lib/laptop";
import type { Brief } from "../lib/research/engine";

// The scholarly services and papers, played back from one real run (tests/research/recorded): nothing is fetched.
process.env.QH_RESEARCH_REPLAY = path.join(path.dirname(new URL(import.meta.url).pathname), "research", "recorded");

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/") && !process.cwd().includes("scratchpad")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }
let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 600)}`); };

let script: (object | string | (() => object))[] = [];
let asked: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
  if (!String(u).includes("api.openai.com")) return realFetch(u, init);
  const body = JSON.parse(String(init?.body ?? "{}"));
  const system = String(body.messages?.[0]?.content ?? "");
  // The research engine's own asks (planner, readers, writer, checker) go to the research stand-in; Olive's to the script.
  if (/^You (plan a literature search|screen search results|read one source|write a research brief|check one claim)/.test(system)) return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(research(system, String(body.messages?.[1]?.content ?? ""))) } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  if (/draft a teacher's feedback/.test(system)) return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ verdict: "good", text: "A clear essay with sources: well done. Next, say in your own words what each study found." }) } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  if (/Check a teacher's drafted feedback/.test(system)) return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ results: [{ ok: true }] }) } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  if (system.startsWith("You compare an assistant's quick answer")) return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(/always/.test(String(body.messages?.[1]?.content)) ? { differs: true, correction: "Correction: the studies I found show quizzing helps, but not always for everyone." } : { differs: false }) } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  // Anything else asked in the background (a title, a memory) isn't hers to script.
  if (!system.startsWith("You are Olive")) return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ reply: "ok" }) } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  asked.push(String(body.messages?.[1]?.content ?? ""));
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

  // —— Step 4: a quick look-up in the conversation ——
  const Q = "Does retrieval practice (quizzing) help 7th graders remember science?";
  const briefs = () => (a as unknown as { briefs?: Brief[] }).briefs ?? [];
  const named = () => { const s = briefs().at(-1)!.sources.find((x) => x.authors.length && x.year)!; const last = s.authors[0].trim().split(/\s+/).pop(); return `(${last}${s.authors.length > 2 ? " et al." : ""}, ${s.year})`; };
  script = [
    { reply: "Let me look.", tools: [{ name: "look_up", args: { question: Q, students: "7th grade science" } }] },
    { tools: [{ name: "update_lesson", args: { course_id: "x", lesson_id: "l1", title: "Retrieval practice" } }] },
    () => ({ reply: `Yes, with moderate evidence: quizzing helps students remember ${named()}.` }),
  ];
  asked = [];
  r = await talk(user, a, Q, undefined, false, "http://x");
  const line = a.chat.at(-1) as unknown as { brief?: string; text: string };
  const mine = () => briefs().find((b) => b.id === line.brief);
  check("look_up: a brief is kept on her, every finding checked", (mine()?.findings.length ?? 0) >= 1, briefs().map((b) => b.findings.length));
  check("look_up: what she read comes back numbered, with how sure", asked.some((x) => /\[brief rb-/.test(x) && /Confidence|confidence/.test(x)), asked.find((x) => /brief rb-/.test(x))?.slice(0, 400));
  check("her answer carries the brief (shown under it)", !!line.brief && !!mine(), line);
  check("…and the [brief id] tag isn't in her words", !/\[brief/.test(r.reply), r.reply);
  check("after looking things up, no changes that turn", asked.some((x) => /this turn you looked things up/.test(x)), asked.at(-1)?.slice(-400));
  check("a source from the brief, named as it's written: kept", citesIn(r.reply).length === 1 && !asked.some((x) => /names sources you haven't read/.test(x)), r.reply);

  // —— Deep research: asked first (the cost), then on the laptop ——
  // A deep search asks for 12 a page where the recording asked for 8: the same answers stand in (a copy, aliased).
  const rec = process.env.QH_RESEARCH_REPLAY!, deepRec = fs.mkdtempSync(path.join(os.tmpdir(), "qh-deep-"));
  for (const f of fs.readdirSync(rec)) fs.copyFileSync(path.join(rec, f), path.join(deepRec, f));
  for (const f of fs.readdirSync(rec).filter((x) => x.endsWith(".json"))) {
    const asked = String(JSON.parse(fs.readFileSync(path.join(rec, f), "utf8")).asked ?? "");
    if (!/(per-page|rows)=8(&|$)/.test(asked)) continue;
    const k = crypto.createHash("sha256").update(asked.replace(/(per-page|rows)=8(&|$)/, "$1=12$2")).digest("hex").slice(0, 32);
    fs.copyFileSync(path.join(rec, f), path.join(deepRec, `${k}.json`)); for (const ext of [".bin", ".bin.gz"]) { const b0 = path.join(rec, f.replace(/\.json$/, ext)); if (fs.existsSync(b0)) fs.copyFileSync(b0, path.join(deepRec, `${k}${ext}`)); }
  }
  process.env.QH_RESEARCH_REPLAY = deepRec;
  script = [{ tools: [{ name: "research", args: { question: Q } }] }, { reply: "It'd take about 6 minutes and around $0.60 on your key. Shall I?" }];
  asked = [];
  r = await talk(user, a, "Do a proper literature review on it.", undefined, false, "http://x");
  check("deep research: the cost is asked about first", asked.some((x) => /Not started yet/.test(x) && /\$0\.\d\d/.test(x)) && !jobsOf("u-r").some((j) => j.kind === "research"), asked.at(-1)?.slice(-300));
  const costLine = a.chat.at(-1) as unknown as { steps?: { past?: string; text: string }[] };
  check("…and her step doesn't say it started", !!costLine.steps?.some((x) => /would cost/.test(x.past ?? "")) && !costLine.steps?.some((x) => /Started/.test(x.past ?? "")), costLine.steps);
  script = [{ tools: [{ name: "research", args: { question: Q, confirmed: true } }] }, { reply: "Started: about six minutes." }];
  r = await talk(user, a, "Yes, go ahead.", undefined, false, "http://x");
  const job = () => jobsOf("u-r").find((j) => j.kind === "research");
  check("…said yes: it starts on her laptop", !!job(), jobsOf("u-r").map((j) => j.kind));
  check("…and her answer points to it on the laptop (to open there, or be offered on a call)", (a.chat.at(-1) as unknown as { laptop?: string }).laptop === job()?.id, a.chat.at(-1));
  for (let i = 0; i < 300 && job()?.state === "running"; i++) await new Promise((x) => setTimeout(x, 200));
  const j = job()!;
  check("the laptop job finishes, every step done, the sources it read on its desk", j.state === "done" && j.steps.every((s) => s.state === "done") && (j.research?.notes.length ?? 0) > 0 && (j.research?.found ?? 0) > 0, { state: j.state, steps: j.steps, notes: j.research?.notes.length, err: j.result });
  const done = a.chat.at(-1) as unknown as { brief?: string; laptop?: string };
  check("its brief comes to the Inbox", done.laptop === j.id && !!done.brief && done.brief === j.research?.brief && briefs().some((b) => b.id === done.brief && b.depth === "deep"), done);
  check("briefs on her are kept small (no abstracts)", briefs().every((b) => b.sources.every((s) => !s.abstract)));
  fs.rmSync(deepRec, { recursive: true, force: true });
  process.env.QH_RESEARCH_REPLAY = rec;

  // —— T1: the design guide, and a page that breaks it goes back once ——
  const { designFlags } = await import("../lib/designguide");
  const slop = `<style>.hero{background:linear-gradient(90deg,#7c3aed,#db2777);color:#fff}.eyebrow{text-transform:uppercase;letter-spacing:.12em;color:#22c55e}</style><div class="hero"><p class="eyebrow">Key insight</p><h1>Unlock the power of 🚀 quizzing</h1></div>`;
  const clean = `<style>body{background:#fffdf8;color:#1f1f1c}.n{font-size:64px;font-weight:300;color:#2f7d6d}</style><h1>Quizzing helps students remember</h1><p class="n">+10%</p><p>on a later test, in two 7th-grade classrooms</p>`;
  const flags = designFlags(slop).map((f) => f.rule);
  check("the checker sees gradients, all-caps labels, emoji, filler, too many colours", ["no gradients", "no small all-caps labels above headings", "no emoji as icons", "no filler words", "greys and one accent colour"].every((r) => flags.includes(r)), flags);
  check("…and nothing on a plain, considered page", designFlags(clean).length === 0, designFlags(clean));
  script = [
    { tools: [{ name: "design_guide", args: {} }] },
    { reply: "Here's a page for it.", piece: { title: "Quizzing", html: slop } },
    { reply: "Here's a page for it.", piece: { title: "Quizzing", html: clean } },
  ];
  asked = [];
  r = await talk(user, a, "Make me a one-page summary of that for the staff room.", undefined, false, "http://x");
  check("she reads the design guide when asked", asked.some((x) => /machine-made/.test(x)), asked.map((x) => x.slice(-120)));
  check("a page that breaks it goes back once, with what", asked.some((x) => /does what the design guide says not to/.test(x) && /no gradients/.test(x)));
  check("the page shown is the fixed one", (r as unknown as { piece?: { html: string } }).piece?.html === clean || JSON.stringify(a.chat.at(-1)).includes("+10%"), JSON.stringify(a.chat.at(-1)).slice(0, 300));

  // —— S6: a question of fact, answered at once, then looked up in the background ——
  const before = briefs().length;
  script = [{ reply: "Yes: quizzing always works, for every student." }];
  let t0 = Date.now();
  r = await talk(user, a, "Does quizzing help students remember?", undefined, false, "http://x");
  const quick = Date.now() - t0;
  const factLine = a.chat.at(-1) as unknown as { text: string; brief?: string; checking?: boolean };
  check("the answer comes first, not held for the look-up", /always works/.test(r.reply) && !factLine.brief && quick < 3000, { quick, brief: factLine.brief });
  for (let i = 0; i < 100 && !factLine.brief && (factLine.checking || i < 5); i++) await new Promise((x) => setTimeout(x, 100));
  check("…the brief joins that same answer when it's done", !!factLine.brief && briefs().length === before + 1, factLine);
  check("…and what the sources contradict is corrected, out loud", /Correction:/.test(factLine.text), factLine.text);
  script = [{ reply: "Sure, done." }];
  r = await talk(user, a, "Can you make a quiz for week 2?", undefined, false, "http://x");
  await new Promise((x) => setTimeout(x, 300));
  check("a request isn't looked up", !(a.chat.at(-1) as unknown as { checking?: boolean; brief?: string }).checking && !(a.chat.at(-1) as unknown as { brief?: string }).brief && briefs().length === before + 1);
  t0 = 0;

  // —— S4: a student's references, checked in the feedback draft (for the teacher only) ——
  {
    const { startFeedback, sendDrafts } = await import("../lib/laptop");
    process.env.QH_RESEARCH_REPLAY = path.join(path.dirname(new URL(import.meta.url).pathname), "research", "refs");
    const c2 = makeCourse("u-r", "Memory essays", [{ id: "w9", title: "Week 9", lessons: [{ id: "l9", title: "Essays", branches: {}, modules: [{ id: "m-e", type: "submit", kind: "answer", title: "Essay on memory", body: "Write an essay with references.", audience: { kind: "all" }, tools: [] }] }] }] as never);
    c2.students = [{ id: "s9", name: "Maya Lindqvist" } as never];
    const essay = "Quizzing helps people remember things better than reading again.\n\nReferences\nRoediger, H. L., & Karpicke, J. D. (2006). Test-enhanced learning: Taking memory tests improves long-term retention. Psychological Science, 17(3), 249–255.\nHartwell, M. & Okonkwo, B. (2019). Quantum spelling: How magnetic fields in classrooms boost vocabulary retention. Journal of Advanced Pedagogical Physics, 12(4), 88–104.";
    ((db().progress[c2.id] ??= {})["s9"] ??= {})["m-e"] = { status: "done", output: essay, handedAt: Date.now(), updatedAt: Date.now() } as never;
    const fj = await startFeedback(user, a.name, c2.id);
    for (let i = 0; i < 200 && fj.state === "running"; i++) await new Promise((x) => setTimeout(x, 100));
    const dr = fj.drafts?.[0];
    check("the draft carries the references, checked: one found, one not found", dr?.refs?.length === 2 && dr.refs.some((x) => x.outcome === "found" && /Roediger/.test(x.line)) && dr.refs.some((x) => x.outcome === "not_found" && /Hartwell/.test(x.line)), dr?.refs);
    check("…said without blame, and not in the words sent", !/fabricat|fake|cheat/i.test(JSON.stringify(dr?.refs)) && !/Hartwell|not found/i.test(dr?.text ?? ""), dr);
    await sendDrafts(user.id, fj.id);
    const { output: _work, ...rest } = db().progress[c2.id]["s9"]["m-e"] as unknown as Record<string, unknown>;
    const sent = JSON.stringify(rest);
    const rv = (rest as { review?: { text?: string } }).review;
    check("what the student gets (the feedback sent) has none of the check", !!rv && !/Not found|Crossref|Hartwell/.test(rv.text ?? "") && !/"refs"/.test(sent), sent.slice(0, 300));
    process.env.QH_RESEARCH_REPLAY = rec;
  }

  // —— R7: a day's research has a cap; past it, nothing is spent and she says so ——
  (user as unknown as { researchDay: object }).researchDay = { day: new Date().toISOString().slice(0, 10), quick: 60, deep: 0 };
  script = [{ tools: [{ name: "look_up", args: { question: Q } }] }, { reply: "That's used up for today." }];
  asked = [];
  const nb = briefs().length;
  r = await talk(user, a, "Look up whether spacing helps.", undefined, false, "http://x");
  check("past the day's cap: no look-up, and it's said", asked.some((x) => /used up \(60 a day\)/.test(x)) && briefs().length === nb, asked.at(-1)?.slice(-300));
  (user as unknown as { researchDay?: object }).researchDay = undefined;

  // —— T5: the taste test's picks, kept on the account ——
  {
    const { actAs } = await import("../lib/auth");
    const route = await import("../app/api/assistants/route");
    const post = (body: object) => route.POST(actAs(new Request("http://x/api/assistants", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), user.id)).then((x) => x!.json());
    const first = await post({ op: "taste", pair: "rb-1:0", designed: "left", pick: "left" });
    const again = await post({ op: "taste", pair: "rb-1:0", designed: "right", pick: "left", repeat: true });
    check("a pick is kept as which way won (designed or plain), a repeat marked", first.ok && again.ok && again.taste.at(-2).chose === "designed" && again.taste.at(-1).chose === "plain" && again.taste.at(-1).repeat === true, again);
    const bad = await post({ op: "taste", pair: "rb-1:0", designed: "up", pick: "left" });
    check("a pick that isn't left or right isn't kept", !bad.ok);
    const got = await route.GET(actAs(new Request("http://x/api/assistants?taste=1"), user.id)).then((x) => x!.json());
    check("the test gets her briefs (those with findings) and the picks so far", got.ok && Array.isArray(got.briefs) && got.briefs.every((b: { findings: unknown[] }) => b.findings.length) && got.taste.length === 2, { n: got.briefs?.length, t: got.taste?.length });
  }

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
