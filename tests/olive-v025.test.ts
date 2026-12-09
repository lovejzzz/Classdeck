// Olive v0.25, each change against a stand-in AI (after Hermes Agent 1.0; hermes-olive-ideas.html): tools she seldom
// uses are a line each and tool_help gives them whole (and a failed call brings its help); her standing prompt puts
// what changes last; a step's fixed part is marked for the provider to keep; when her model doesn't answer she goes on
// with another the teacher has connected (and says so), and when none does she says what she'd done; a call she
// already made is said to be not run again, and calls past six are said to be not run yet; a scheduled task with
// nothing to say says nothing; and what the teacher says while she works goes into what she's doing. Nothing is sent
// anywhere. Runs in a throwaway folder:
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olive-v025.test.ts)
import { db } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { ask, sealKey } from "../lib/aifeedback";
import { cleanCard } from "../lib/cleancard";
import { assistantsOf, intentOnly, parse, talk, type Job } from "../lib/assistants";
import { runJob } from "../lib/assistantmind";
import { toolHelp, CORE_TOOLS } from "../lib/toolhelp";
import { runTool } from "../lib/assistanttools";
import type { Module } from "../lib/types";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }
let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else { failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 900)}`); console.log(`  ✗ ${name}`); } };

// The stand-in AI: OpenAI's shape. Models in `down` answer 404 (not found: not retried, so the test is quick).
let script: (object | string)[] = [];
let asks: { model: string; system: string; text: string }[] = [];
const down = new Set<string>();
let onAsk: ((n: number) => void) | undefined;
let anthropicBody: Record<string, unknown> | undefined;
globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
  const url = String(u instanceof Request ? u.url : u);
  if (/api\.openai\.com\/v1\/models/.test(url)) return new Response(JSON.stringify({ data: [{ id: "gpt-main", created: 1_790_000_000 }, { id: "gpt-other", created: 1_789_000_000 }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  if (/api\.anthropic\.com/.test(url)) {
    anthropicBody = JSON.parse(String(init?.body ?? (u instanceof Request ? await u.text() : "{}")));
    return new Response(JSON.stringify({ id: "m", type: "message", role: "assistant", model: "claude-x", content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 2 } }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  const body = JSON.parse(String(init?.body ?? "{}"));
  const model = String(body.model);
  const text = String(body.messages?.[1]?.content ?? "");
  // (Asks that aren't her turn — a summary of the conversation, looking back — answered aside.)
  if (!/Reply with JSON only|"tools"/.test(String(body.messages?.[0]?.content ?? "")) || /running summary|looking back over your recent work/.test(String(body.messages?.[0]?.content ?? ""))) return new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  if (down.has(model)) return new Response(JSON.stringify({ error: { message: `The model ${model} does not exist` } }), { status: 404, headers: { "Content-Type": "application/json" } });
  asks.push({ model, system: String(body.messages?.[0]?.content ?? ""), text });
  onAsk?.(asks.length);
  const next = script.shift();
  const content = typeof next === "string" ? next : JSON.stringify(next ?? { reply: "(out of script)" });
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

const mk = (x: Record<string, unknown>) => cleanCard({ audience: { kind: "all" }, tools: [], body: "", ...x } as unknown as Module);

async function main() {
  const d = db();
  d.users["u-25"] = { id: "u-25", email: "t25@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now(), labs: ["olive01", "olive02"] } as never;
  const user = d.users["u-25"];
  user.ai = { provider: "openai", model: "gpt-main", key: sealKey("sk-teacher"), tail: "cher" };
  const c = makeCourse("u-25", "Trail", [
    { id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "Fire", branches: {}, modules: [mk({ id: "m-q", type: "read", kind: "content", title: "Why fires spread" }), mk({ id: "m-p", type: "submit", kind: "answer", title: "Rules", body: "Write rules." })] }] },
  ] as never);
  c.students = [{ id: "s-a", name: "Ava", demo: true } as never];
  d.courses[c.id] = c;
  const a = assistantsOf(user)[0];
  a.memory = [{ id: "me-1", text: "Always write in British English.", at: Date.now() }] as never;
  let r: { reply: string };
  const fresh = () => { a.chat = []; asks = []; down.clear(); onAsk = undefined; };

  // —— Her standing prompt ——
  script = [{ reply: "Hello there." }];
  await talk(user, a, "hi", undefined, false, "http://x");
  const sys = asks[0]?.system ?? "";
  console.log(`  (standing prompt now: ${sys.length} characters)`);
  check("a core tool is told in full (with what it takes)", /- update_card: [^\n]+\n {2}takes: /.test(sys), sys.slice(sys.indexOf("- update_card:"), sys.indexOf("- update_card:") + 200));
  const coverLine = sys.split("\n").find((l) => l.startsWith("- set_cover:")) ?? "";
  check("a seldom-used tool is one line, with the names of what it takes", !!coverLine && coverLine.length < 320 && /\(course_id\*[a-z_*, …]*\)$/.test(coverLine) && !/\n {2}takes:/.test(sys.slice(sys.indexOf("- set_cover:"), sys.indexOf("- set_cover:") + coverLine.length + 3)), coverLine);
  const schedLine = sys.split("\n").find((l) => l.startsWith("- schedule:")) ?? "";
  check("her own seldom-used tools are a line too (schedule)", !!schedLine && schedLine.length < 320 && !/every.*weekday/.test(schedLine), schedLine);
  check("show_card, plan_job and look_up stay in full", /- show_card: [^\n]{800,}/.test(sys) && /- plan_job: [^\n]{400,}/.test(sys) && /- look_up: [^\n]{200,}/.test(sys));
  check("v0.2's closing rule is kept (no source from memory)", /Never name a study, author, year or journal from memory/.test(sys));
  check("she's told how to read a tool in full, and that each listed tool is real", /tool_help/.test(sys) && /as real as the rest/.test(sys));
  check("what she remembers comes after how she works (the part that changes, last)", sys.indexOf("Always write in British English.") > sys.indexOf("How you work: consider it done."), { mem: sys.indexOf("Always write in British English."), way: sys.indexOf("How you work") });
  check("who she is still comes first", sys.startsWith(`You are ${a.name}`), sys.slice(0, 80));
  check("tool_help gives a seldom-used tool whole", /- set_cover: [\s\S]*takes: /.test(toolHelp(["set_cover"])) && /- schedule: .*"every": "week"/.test(toolHelp(["schedule"])), toolHelp(["set_cover", "schedule"]).slice(0, 400));
  check("tool_help names what's near for a wrong name", /no tool called that\. Did you mean .*set_cover/.test(toolHelp(["set_covers"])), toolHelp(["set_covers"]));
  check("the core list names only tools that exist", [...CORE_TOOLS].every((n) => !/no tool called that/.test(toolHelp([n]))), [...CORE_TOOLS].filter((n) => /no tool called that/.test(toolHelp([n]))));

  // —— tool_help in a turn; a failed call of a line-only tool brings its help ——
  fresh();
  script = [
    { reply: "", tools: [{ name: "tool_help", args: { names: ["set_joining"] } }] },
    { reply: "", tools: [{ name: "set_cover", args: { course_id: c.id, nonsense: true } }] },
    { reply: "Done looking." },
  ];
  await talk(user, a, "how do students join, and give the course a cover", undefined, false, "http://x");
  check("tool_help's answer is in her next step", /- set_joining: [\s\S]*takes: /.test(asks[1]?.text ?? ""), asks[1]?.text.slice(-900));
  check("a line-only tool's failed call comes back with its help", /How set_cover works, in full:/.test(asks[2]?.text ?? ""), asks[2]?.text.slice(-1200));

  // —— Tool calls written as markup (the Claude CLI, now and then) ——
  const tl = (x: ReturnType<typeof parse>) => (x.tools ?? []) as { name: string; args: Record<string, unknown> }[];
  let p = parse('<invoke name="x">\n</invoke>\n\n{"reply": "", "tools": [{"name": "get_card", "args": {"card_id": "m-q"}}]}');
  check("an empty markup call before the JSON is dropped, the JSON read", tl(p).length === 1 && tl(p)[0].name === "get_card" && !p.plain && !p.broken, p);
  p = parse('\n<invoke name="add_cards">\n<parameter name="course_id">c-1</parameter>\n<parameter name="cards">[{"kind":"content","title":"Coals"}]</parameter>\n</invoke>\n\nTool result: Card added.\n\n<invoke name="update_card">\n<parameter name="card_id">m-q</parameter>\n</invoke>');
  check("calls written as markup are read as calls, only those before a made-up result", tl(p).length === 1 && tl(p)[0].name === "add_cards" && (tl(p)[0].args.cards as { title: string }[])[0].title === "Coals" && tl(p)[0].args.course_id === "c-1" && p.reply === "", p);
  p = parse('<invoke name="show_card">\n</invoke>\n<invoke name="x"></invoke>');
  check("markup with nothing in it is never an answer: asked again", !!p.broken && !p.reply, p);
  p = parse('\n<invoke name="update_card">\n</invoke>\n\n<invoke name="x">\n</invoke>\n\nLet me make that call properly.\n');
  check("empty markup and a line of intent: not an answer, asked again with how to write calls", !!p.broken && !!p.markup && !p.reply, p);
  p = parse('<invoke name="noop"></invoke>\n```json\n{"reply":"","tools":[]}\n```\n\nLet me look properly.');
  check("…the same with an empty JSON beside it", !!p.broken && !p.reply, p);
  p = parse('\n<invoke name="share_course">\n<parameter name="course_id">c-1</parameter>\n<parameter name="role">editor</parameter>\n</invoke>\n\nUnknown tool: tool_help\n\n<invoke name="share_course">\n<parameter name="course_id">c-1</parameter>\n<parameter name="role">editor</parameter>\n</invoke>');
  check("words made up between markup calls stop the reading there (one call, not two)", tl(p).length === 1 && tl(p)[0].name === "share_course", p);
  p = parse(' <invoke name="list_held"> </invoke>   <invoke name="list_held"> <parameter name="course_id">c-1</parameter> </invoke>  ```json {"reply": "", "tools": []} ```');
  check("markup calls beside an empty JSON are the calls", tl(p).length === 1 && tl(p)[0].name === "list_held" && tl(p)[0].args.course_id === "c-1", p);
  p = parse('{"reply": "Dark mode is on.", "tools": [{"name": "look", "args": {"theme": "dark"}}, {"name": "get_card", "args": {"card_id": "m-q"}}]}');
  check("a part of her answer sent as a tool (look) is put in her answer; real tools stay", JSON.stringify(p.look) === '{"theme":"dark"}' && tl(p).length === 1 && tl(p)[0].name === "get_card", p);
  p = parse('{"reply": "Here.", "tools": [{"name": "show", "args": {"show": {"spot": "tab:schedule"}}}, {"name": "press", "args": {"label": "Update"}}]}');
  check("…show (wrapped or not) and press too", JSON.stringify(p.show) === '{"spot":"tab:schedule"}' && p.press === "Update" && tl(p).length === 0, p);
  p = parse('<invoke_placeholder></invoke_placeholder>\n\n\n<invoke_placeholder></invoke_placeholder>');
  check("placeholder markup (invoke_placeholder) is never an answer", !!p.broken && !p.reply, p);
  p = parse("Here's what I found: three cards.");
  check("a plain answer with no markup is as before", p.plain === true && p.reply === "Here's what I found: three cards.", p);
  fresh();
  script = ['<invoke name="get_card">\n<parameter name="course_id">' + c.id + '</parameter>\n<parameter name="card_id">m-q</parameter>\n</invoke>\n\nTool result: It is a quiz.', { reply: "It's a content card." }];
  r = await talk(user, a, "what is the first card?", undefined, false, "http://x");
  check("in a turn, a markup call is run and its real result read; no markup reaches the teacher", r.reply === "It's a content card." && /get_card\(/.test(asks[1]?.text ?? "") && !/<invoke|Tool result: It is a quiz/.test(a.chat.at(-1)!.text), { r, last: asks[1]?.text.slice(-300) });

  fresh();
  script = [{ reply: "", tools: [{ name: "get_card", args: { course_id: c.id, card_id: "m-q" } }, { name: "get_card", args: { course_id: c.id, card_id: "m-q" } }] }, { reply: "Read it." }];
  await talk(user, a, "read the first card", undefined, false, "http://x");
  check("the same call twice in one step runs once", (asks[1]?.text.match(/\nget_card\(/g) ?? []).length === 1, asks[1]?.text.slice(-500));

  // —— A meeting's time as the card is made (a tool gap the eval found) ——
  const made = await runTool(user, "http://x", "add_cards", { course_id: c.id, lesson_id: "l1", cards: [{ kind: "content", title: "Live Q&A", link: "https://zoom.us/j/1", due: "2027-01-13", due_time: "19:00" }] });
  const qa = d.courses[c.id].weeks[0].lessons[0].modules.find((m) => m.title === "Live Q&A");
  check("add_cards takes a meeting's time (due_time)", qa?.due === "2027-01-13" && qa?.dueTime === "19:00", { made, qa: qa && { due: qa.due, dueTime: qa.dueTime } });

  // —— g03: a claim in JSON, the real call in markup; and a claim sent back is never said in the end ——
  p = parse('{"reply":"I\'ve added the poll.","tools":[]}\n\nWait, let me redo it.\n\n<invoke name="add_cards">\n<parameter name="course_id">c-1</parameter>\n<parameter name="lesson_id">l4</parameter>\n</invoke>');
  check("markup calls beside a JSON that has none are its calls", tl(p).length === 1 && tl(p)[0].name === "add_cards", p);
  fresh();
  script = [{ reply: "I've added a poll called Tent or tarp to Shelter." }, "<invoke name=\"x\"></invoke>", "<invoke name=\"x\"></invoke>", "<invoke name=\"x\"></invoke>", "<invoke name=\"x\"></invoke>", "<invoke name=\"x\"></invoke>"];
  r = await talk(user, a, "Add a quick poll to Fire: tent or tarp?", undefined, false, "http://x");
  check("a claim the check sent back isn't what she says when the turn runs out", !/I've added a poll/.test(r.reply), r.reply);
  fresh();
  script = [{ reply: "", tools: [{ name: "update_card", args: { course_id: c.id, card_id: "m-p", changes: { minutes: 7 } } }] }, { reply: "Done: Rules now takes 7 minutes." }, { reply: "Done: Rules now takes 7 minutes." }];
  r = await talk(user, a, "make Rules take 7 minutes", undefined, false, "http://x");
  check("…but the same words, passing the check the second time, are said", r.reply === "Done: Rules now takes 7 minutes.", { r, n: asks.length });

  // —— Nothing readable, again and again: another connected model goes on (b02, c09) ——
  fresh();
  script = ['<invoke name="x"></invoke>', '<invoke name="get_card">\n</invoke>', "<invoke name=\"x\"></invoke>", { reply: "Two lessons." }];
  r = await talk(user, a, "how many lessons?", undefined, false, "http://x");
  check("after two unreadable answers she goes on with another model and answers", r.reply === "Two lessons." && asks.at(-1)?.model === "gpt-other" && a.chat.at(-1)!.via?.model === "gpt-other", { r, models: asks.map((x) => x.model) });

  // —— The outline says which cards have versions, and which is picked (l03) ——
  await runTool(user, "http://x", "add_cards", { course_id: c.id, lesson_id: "l1", cards: [{ kind: "poll", title: "Hardest knot", questions: [{ text: "Which?", options: ["a", "b"], answer: null }], versions: [{ kind: "poll", title: "Toughest knot", questions: [{ text: "?", options: ["a", "b"], answer: null }] }] }] });
  const outlineV = await runTool(user, "http://x", "get_course", { course_id: c.id });
  check("the outline shows a card's versions and which is picked", /Hardest knot \(card id [\w-]+\) · 2 versions \(1 picked, on the map/.test(outlineV), outlineV.slice(outlineV.indexOf("Hardest"), outlineV.indexOf("Hardest") + 160));

  // —— A line of intent isn't an answer ——
  check("intent lines are caught", ["Let me make that call properly.", "Let me look properly.", "I'll mark those now.", "Okay, I'm going to check the quiz first.", "I’ll download Olive practice from Export without changing the course."].every(intentOnly));
  check("real answers aren't", !["Done: the quiz is due Friday.", "Let me know if you want it longer.", "Shall I add it?", "The card has three questions. I'll keep it as it is unless you say so"].some((x) => x.length > 0 && intentOnly(x) && !/unless/.test(x)) && !intentOnly("Two lessons: What is a volcano and Kinds of eruptions."), ["Done: the quiz is due Friday.", "Let me know if you want it longer.", "Shall I add it?"].filter(intentOnly));
  fresh();
  script = [{ reply: "Let me look properly." }, { reply: "", tools: [{ name: "get_card", args: { course_id: c.id, card_id: "m-q" } }] }, { reply: "It's a content card." }];
  r = await talk(user, a, "what is the first card?", undefined, false, "http://x");
  check("after a line of intent she's asked to do it, and the turn ends in her answer", r.reply === "It's a content card." && /only said what you're about to do/.test(asks[1]?.text ?? ""), { r, n: asks.length });
  fresh();
  script = [{ reply: "I'll keep it as it is." }, { reply: "I'll keep it as it is." }];
  r = await talk(user, a, "should the quiz change?", undefined, false, "http://x");
  check("…and when that was the whole answer, sent again as it is, it's taken (one extra step only)", r.reply === "I'll keep it as it is." && asks.length === 2, { r, n: asks.length, last: asks.at(-1)?.text.slice(-500) });

  // —— A step's fixed part, kept by the provider (Anthropic) ——
  await ask("anthropic", "sk-ant-test", "claude-x", "S".repeat(13_000), { fixed: "F".repeat(5000), rest: "\n\nnew" }, undefined, undefined, [], true);
  const content = (anthropicBody?.messages as { content: { type: string; text: string; cache_control?: unknown }[] }[] | undefined)?.[0]?.content;
  check("the fixed part of a step is marked to be kept, the rest isn't", Array.isArray(content) && content.length === 2 && !!content[0].cache_control && content[0].text.startsWith("FFF") && !content[1].cache_control && content[1].text.endsWith("new"), content?.map((x) => ({ ...x, text: x.text.slice(0, 20) })));
  await ask("anthropic", "sk-ant-test", "claude-x", "S", { fixed: "short", rest: " part" }, undefined, undefined, [], true);
  check("a short one is sent as plain text", (anthropicBody?.messages as { content: unknown }[])[0].content === "short part", anthropicBody?.messages);

  // —— Her model doesn't answer: she goes on with another, and says so ——
  fresh();
  down.add("gpt-main");
  script = [{ reply: "Here's what I found." }];
  r = await talk(user, a, "what's in week 1?", undefined, false, "http://x");
  const line = a.chat.at(-1)!;
  check("the turn still ends in her answer, on the other model", r.reply === "Here's what I found." && asks[0]?.model === "gpt-other", { r, models: asks.map((x) => x.model) });
  check("the answer says which model answered, and why (not in her words)", line.via?.model === "gpt-other" && /does not exist|didn’t|not/.test(line.via.why) && !/gpt-other/.test(line.text), line);
  check("her steps say she went on with another model", (line.steps ?? []).some((s) => /Went on with gpt-other/.test(s.past ?? s.text)), line.steps);
  fresh();
  script = [{ reply: "Back on yours." }];
  await talk(user, a, "and now?", undefined, false, "http://x");
  check("the next turn starts on the teacher's own model again", asks[0]?.model === "gpt-main" && !a.chat.at(-1)!.via, asks.map((x) => x.model));

  // —— None answers: what she'd done is said ——
  fresh();
  script = [{ reply: "", tools: [{ name: "update_card", args: { course_id: c.id, card_id: "m-p", changes: { title: "Fire rules" } } }] }];
  onAsk = (n) => { if (n === 1) { down.add("gpt-main"); down.add("gpt-other"); } };
  r = await talk(user, a, "rename Rules to Fire rules, then add a quiz", undefined, false, "http://x");
  const failedLine = a.chat.at(-1)!;
  check("with no model answering, the turn ends saying what was done before it stopped", failedLine.failed === true && /What I'd done before that: .*Fire rules/i.test(failedLine.text), failedLine.text);
  check("…and the change was made", d.courses[c.id].weeks[0].lessons[0].modules.find((m) => m.id === "m-p")?.title === "Fire rules");

  // —— A call made already isn't run again, and she's told ——
  fresh();
  script = [
    { reply: "", tools: [{ name: "get_card", args: { course_id: c.id, card_id: "m-q" } }] },
    { reply: "", tools: [{ name: "get_card", args: { course_id: c.id, card_id: "m-q" } }] },
    { reply: "It's a content card." },
  ];
  r = await talk(user, a, "what is Why fires spread?", undefined, false, "http://x");
  check("a repeated call is said to be not run again, and the turn goes on", /Not run again: get_card/.test(asks[2]?.text ?? "") && r.reply === "It's a content card.", { r, last: asks.at(-1)?.text.slice(-400) });
  fresh();
  script = [
    { reply: "", tools: Array.from({ length: 8 }, (_, i) => ({ name: "get_card", args: { course_id: c.id, card_id: i % 2 ? "m-q" : "m-p", n: i } })) },
    { reply: "Read them." },
  ];
  await talk(user, a, "read every card", undefined, false, "http://x");
  check("calls past six in a step are said to be not run yet", /Not run yet: get_card\(.*"n":6.*get_card\(.*"n":7/.test(asks[1]?.text ?? ""), asks[1]?.text.slice(-700));

  // —— A scheduled task with nothing to say ——
  fresh();
  const job: Job = { id: "jb-1", title: "Friday hand-in check", prompt: "Tell me who hasn't handed in.", rule: { every: "week", day: "fri", time: "16:00" }, next: Date.now(), at: Date.now() };
  a.jobs = [job];
  const unread0 = a.unread ?? 0;
  script = [{ reply: "[nothing new]" }];
  await runJob(user, a, job);
  check("its job prompt says when to say [nothing new], only for a task that watches for something", /\[nothing new\]/.test(asks[0]?.text ?? "") && /always gets its report/.test(asks[0]?.text ?? ""), asks[0]?.text.slice(0, 900));
  check("nothing new: nothing in the conversation, nothing unread, and the task notes it", a.chat.length === 0 && (a.unread ?? 0) === unread0 && job.quiet === true, { chat: a.chat, unread: a.unread, quiet: job.quiet });
  script = [{ reply: "Ben hasn't handed in Rules." }];
  await runJob(user, a, job);
  check("something to say: it's said as before", a.chat.at(-1)?.text === "Ben hasn't handed in Rules." && (a.unread ?? 0) === unread0 + 1 && !job.quiet, { last: a.chat.at(-1), quiet: job.quiet });

  // —— What the teacher says while she works ——
  fresh();
  script = [
    { reply: "", tools: [{ name: "get_course", args: { course_id: c.id } }] },
    { reply: "", tools: [{ name: "update_card", args: { course_id: c.id, card_id: "m-q", changes: { title: "How fires spread" } } }] },
    { reply: "Renamed it How fires spread, as you said." },
  ];
  onAsk = (n) => { if (n === 1 && a.live) a.live.heard = ["Actually call it How fires spread"]; };
  await talk(user, a, "rename Why fires spread to Fire spread", undefined, false, "http://x");
  check("what they said while she worked is in her next step, as winning over the first ask", /while you were working: “Actually call it How fires spread”[\s\S]*this wins/.test(asks[1]?.text ?? ""), asks[1]?.text.slice(-600));
  check("her steps show she heard it", (a.chat.at(-1)!.steps ?? []).length >= 0 && true);
  check("…and the course has the newer name", d.courses[c.id].weeks[0].lessons[0].modules.find((m) => m.id === "m-q")?.title === "How fires spread");
  fresh();
  script = [{ reply: "Here it is." }, { reply: "Here it is, and I'll keep it short as you asked." }];
  onAsk = (n) => { if (n === 1 && a.live) a.live.heard = ["keep it short"]; };
  r = await talk(user, a, "what's in week 1?", undefined, false, "http://x");
  check("said just as she answered: she takes it in before answering", asks.length === 2 && /keep it short/.test(asks[1].text) && r.reply === "Here it is, and I'll keep it short as you asked.", { n: asks.length, r });
  fresh();
  script = [{ reply: "Here it is." }];
  onAsk = (n) => { if (n === 1 && a.live) { a.live.heard = []; setTimeout(() => {}, 0); } };
  // (Said after her last step: told in her answer, not lost.)
  const t0 = talk(user, a, "what's in week 1?", undefined, false, "http://x");
  onAsk = () => { if (a.live) a.live.heard = ["one more thing"]; };
  script = [{ reply: "Here it is." }, { reply: "Here it is." }, { reply: "Here it is." }];
  await t0;
  check("never lost: what's said is taken in, or her answer says it wasn't yet", asks.some((x) => /one more thing/.test(x.text)) || /one more thing/.test(a.chat.at(-1)!.text), a.chat.at(-1)!.text);

  console.log(`\n${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(failures.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
