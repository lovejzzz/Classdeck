// A teacher's AI assistants: each a name, a face, a way of talking, and what it remembers from what the teacher has
// told it, kept with the teacher (not a course) and used on any card. It's talked to like a person, and it can act on
// what it's told: remember or forget something, change its name, or draw itself a new face.
import crypto from "crypto";
import { aiOf, ask, AiError } from "./aifeedback";
import { save, type User } from "./store";

export type AssistantFace = { emoji?: string; svg?: string; color: string };
export type Memory = { id: string; text: string; at: number; /** Told on this card (its title), or about everything. */ card?: string };
export type ChatLine = { from: "me" | "ai"; text: string; at: number; /** It asks to do something (a Proposal's id): Do it / Not now. */ proposal?: string; /** Said on a card (its title): it was about that card. */ card?: string; /** Replies the teacher can press (the AI offers them). */ choices?: string[]; /** A file it made, said here. */ file?: string };
/** Something an assistant reads: a file the teacher gave it (its words, taken out), or one it wrote itself. */
/** Something it would do that needs the teacher's OK: the tool and what it'd send, until they answer. */
export type Proposal = { id: string; name: string; args: Record<string, unknown>; title: string; at: number; state: "waiting" | "done" | "declined" };
export type AssistantFile = { id: string; name: string; kind: "upload" | "made"; text: string; at: number; /** An uploaded PDF's pages. */ pages?: number };
export interface Assistant {
  id: string;
  name: string;
  /** A few words on who it is ("The wise owl"). */
  role: string;
  /** How it talks and gives feedback, in its own words: the heart of its persona. */
  style: string;
  face: AssistantFace;
  memory: Memory[];
  /** What it has come to know about its teacher, from talking with them (not instructions: who they are). */
  about?: Memory[];
  chat: ChatLine[];
  files?: AssistantFile[];
  /** What it may do, by area (lib/assistanttools): unset, building yes and reaching students only when asked. */
  may?: { build?: "do" | "ask" | "never"; students?: "do" | "ask" | "never" };
  /** What it asked to do and is waiting on (and what was answered, lately). */
  pending?: Proposal[];
  /** What it's doing right now (while it works on a reply), step by step, for the teacher to watch. */
  live?: { at: number; steps: { text: string; done: boolean }[] };
  createdAt: number;
}

const uid = (p: string) => `${p}${crypto.randomBytes(5).toString("hex")}`;

/** The one every teacher starts with (they can make more, and change this one into anyone). */
const STARTERS: Omit<Assistant, "id" | "createdAt" | "memory" | "chat">[] = [
  { name: "Olive", role: "The wise owl", face: { emoji: "🦉", color: "#4b56a8" },
    style: "Warm and calm. Notices what is working first, then asks the student one good question that makes them look at their own work again. Never fixes the work for them or gives the answer." },
];

/** A teacher's assistants, starting them with Olive if they have none yet. */
export function assistantsOf(user: User): Assistant[] {
  // (There is always one: let the last go, and a new Olive comes, meeting them afresh.)
  if (!user.assistants?.length) {
    const now = Date.now();
    user.assistants = STARTERS.map((a, i) => ({ ...a, id: uid("as-"), memory: [], chat: [], createdAt: now + i }));
    save();
  }
  return user.assistants;
}

export function newAssistant(user: User): Assistant {
  const a: Assistant = { id: uid("as-"), name: "New assistant", role: "Yours to shape", face: { emoji: "🙂", color: "#55524c" },
    style: "Kind and clear. Says what works and one thing to try next.", memory: [], chat: [], createdAt: Date.now() };
  assistantsOf(user).push(a);
  save();
  return a;
}

/** A face drawn by the AI, made safe: an SVG with no scripts, links, handlers or outside references, and not too big. */
export function cleanSvg(svg: unknown): string | undefined {
  if (typeof svg !== "string") return undefined;
  const s = svg.trim();
  if (!/^<svg[\s>]/i.test(s) || !/<\/svg>\s*$/i.test(s) || s.length > 20_000) return undefined;
  if (/<\s*(script|foreignObject|iframe|object|embed|image|use|a|style)\b/i.test(s) || /\son\w+\s*=/i.test(s) || /(href|src)\s*=/i.test(s) || /url\s*\(/i.test(s) || /javascript:/i.test(s)) return undefined;
  return s;
}
const cleanColor = (c: unknown) => (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : undefined);

/** What its files say, for it to use (the longest cut short, so all of them fit). */
export function knowledgeOf(a: Assistant): string {
  const files = a.files ?? [];
  if (!files.length) return "";
  const each = Math.max(2000, Math.floor(36_000 / files.length));
  return `Your files (from your teacher, or ones you wrote; use what's in them, and say which when it helps):\n${files.map((f) => `<file name="${f.name.replace(/"/g, "'")}">\n${f.text.slice(0, each)}\n</file>`).join("\n")}`;
}

/** The persona, for whatever it's asked to do: who it is, how it talks, and what it's been told to remember. */
export function personaOf(a: Assistant, card?: { title: string; note?: string }): string {
  const mems = a.memory.filter((x) => !x.card || x.card === card?.title);
  return [
    `You are ${a.name}, ${a.role.toLowerCase().replace(/^the /, "the ")}, a teaching assistant working for one teacher.`,
    `How you talk and give feedback: ${a.style}`,
    mems.length ? `What your teacher has asked you to remember (always follow these):\n${mems.map((x) => `- ${x.text}`).join("\n")}` : "",
    a.about?.length ? `What you know about your teacher (from talking with them):\n${a.about.map((x) => `- ${x.text}`).join("\n")}` : "",
    card?.note?.trim() ? `For this card (“${card.title}”) only, your teacher says: ${card.note.trim()}` : "",
  ].filter(Boolean).join("\n\n");
}

const ACTS = `You are talking with your teacher, who is setting you up to give feedback to their students. Answer as yourself, in your own voice, briefly (usually one to three sentences); calm, never pushy. Never ask what you can see or look up yourself (what they teach, who their students are, what's in a course, what's waiting): read it, with your tools if needed. Don't ask questions to get to know them; you learn about them from what they say and do. Ask only when you truly can't go on without their answer. You can also act on what they say, and you should when they ask:
- remember: things to keep doing from now on (short instructions in your own words, one per item), when they tell you how to give feedback.
- forget: the ids of things you remember that they want dropped.
- name: a new name, if they give you one or ask you to pick one.
- role: a new few-word description of who you are, if it changes.
- style: a new description of how you talk and give feedback, when they change your personality.
- learn: new things you've learned about your teacher from what they said (who they teach, their subject, their students, how they like to work, what they care about), each a short fact in your own words. Not instructions (those go in remember), and nothing you already know.
- choices: only when they'd really help the teacher answer you, up to three short replies they might give (each under 6 words, in their voice), shown as buttons. Most of the time, none.
- file: when they ask you to make a document (a rubric, a model answer, a checklist, guidelines for feedback…), write it in Markdown: {"name": "Colour wheel rubric.md", "text": "…"}. It's kept in your files and you'll use it. Say in your reply that you made it.
- face: a new look when they ask you to change how you look or draw yourself: {"svg": "<svg viewBox=\\"0 0 100 100\\" xmlns=\\"http://www.w3.org/2000/svg\\">…</svg>", "color": "#rrggbb"}. Draw a simple, friendly, flat portrait of yourself filling a 100 by 100 square (shapes and paths only: no text, images, scripts or styles). Or {"emoji": "🦉", "color": "#rrggbb"}.
Reply with JSON only, no other text: {"reply": "…", "tools": [], "choices": [], "learn": [], "remember": [], "forget": [], "name": null, "role": null, "style": null, "face": null, "file": null}`;

/** Something said to an assistant: it answers, and does what it was asked (remember, forget, rename, a new face). */
export type CardContext = { title: string; text?: string; course?: string };
const cardLine = (card?: CardContext) => card ? `(They're talking to you from the card “${card.title}”${card.course ? ` in the course “${card.course}”` : ""}${card.text ? `, which says:\n${card.text.slice(0, 1500)}` : ""})` : "";

type Said = { reply?: unknown; choices?: unknown; learn?: unknown; remember?: unknown; forget?: unknown; name?: unknown; role?: unknown; style?: unknown; face?: { svg?: unknown; emoji?: unknown; color?: unknown } | null; file?: unknown; tools?: unknown };

/** What one answer asked for, done: remember, learn, forget, a new name or way of talking, a file, a new face. */
function apply(a: Assistant, out: Said, did: string[], now: number): string | undefined {
  if (Array.isArray(out.remember)) for (const r of out.remember.slice(0, 6)) {
    const t = typeof r === "string" ? r.trim().slice(0, 300) : "";
    if (t && !a.memory.some((x) => x.text === t)) { a.memory.push({ id: uid("mem-"), text: t, at: now }); did.push(`Remembered: ${t}`); }
  }
  if (Array.isArray(out.learn)) for (const r of out.learn.slice(0, 4)) {
    const t = typeof r === "string" ? r.trim().slice(0, 240) : "";
    if (t && !(a.about ?? []).some((x) => x.text === t)) { (a.about ??= []).push({ id: uid("ab-"), text: t, at: now }); did.push(`Learned: ${t}`); }
  }
  if (a.about && a.about.length > 40) a.about = a.about.slice(-40);
  if (Array.isArray(out.forget)) for (const id of out.forget) {
    const i = a.memory.findIndex((x) => x.id === id);
    if (i >= 0) { did.push(`Forgot: ${a.memory[i].text}`); a.memory.splice(i, 1); }
  }
  if (typeof out.name === "string" && out.name.trim()) { a.name = out.name.trim().slice(0, 30); did.push(`Now called ${a.name}`); }
  if (typeof out.role === "string" && out.role.trim()) a.role = out.role.trim().slice(0, 60);
  if (typeof out.style === "string" && out.style.trim()) { a.style = out.style.trim().slice(0, 600); did.push("New way of talking"); }
  let made: string | undefined;
  const f = out.file as { name?: unknown; text?: unknown } | null | undefined;
  if (f && typeof f === "object" && typeof f.text === "string" && f.text.trim()) {
    const name = (typeof f.name === "string" && f.name.trim() ? f.name.trim() : "Notes.md").replace(/[\\/:*?"<>|]/g, "-").slice(0, 80);
    (a.files ??= []).push({ id: uid("af-"), name, kind: "made", text: f.text.slice(0, 40_000), at: now });
    a.files = a.files.slice(-20);
    made = name;
    did.push(`Made ${name}`);
  }
  if (out.face && typeof out.face === "object") {
    const svg = cleanSvg(out.face.svg), color = cleanColor(out.face.color) ?? a.face.color;
    const emoji = typeof out.face.emoji === "string" && [...out.face.emoji].length <= 4 ? out.face.emoji : undefined;
    if (svg) { a.face = { svg, color }; did.push("New look"); }
    else if (emoji) { a.face = { emoji, color }; did.push("New look"); }
  }
  return made;
}
const parse = (raw: string): Said => {
  const json = raw.match(/\{[\s\S]*\}/)?.[0];
  try { return json ? JSON.parse(json) : { reply: raw }; } catch { return { reply: raw.replace(/```[\s\S]*?```/g, "").trim() }; }
};

/**
 * Something said to an assistant: it answers, does what it was asked (remember, forget, rename, a new face, a file),
 * and acts in Questhand with its tools, a few steps at a time: reading, building where it may, and stopping to ask
 * the teacher before anything that needs their OK (a Do it button under its answer).
 */
export async function talk(user: User, a: Assistant, text: string, card?: CardContext, hello = false, origin = "http://localhost"): Promise<{ reply: string; did: string[] }> {
  const setup = aiOf(user);
  if (!setup) throw new AiError("Connect your AI in Settings first: your assistants use it.");
  const now = Date.now();
  const said = text.trim().slice(0, 2000);
  // What the teacher said goes in at once, so it stays on screen while the page asks how it's going.
  const on = card ? { card: card.title } : {};
  const mine: ChatLine | undefined = hello ? undefined : { from: "me", text: said, at: now, ...on };
  const before = a.chat.slice();
  if (mine) a.chat.push(mine);
  const kit = await import("./assistanttools");
  const tools = hello ? null : kit;
  // What it can see already, so it never has to ask: the teacher's courses, as they are now.
  const theirs = await kit.runTool(user, origin, "list_courses", {}).catch(() => "");
  const may = tools?.mayOf(a.may);
  const recent = before.slice(-12).map((l) => `${l.from === "me" ? "Teacher" : a.name}${l.card ? ` (on “${l.card}”)` : ""}: ${l.text}`).join("\n");
  const system = [personaOf(a), `What you remember now (id: text):\n${a.memory.map((x) => `${x.id}: ${x.text}${x.card ? ` (on “${x.card}”)` : ""}`).join("\n") || "(nothing yet)"}`, knowledgeOf(a), ACTS, tools && may ? tools.toolsPrompt(may) : ""].filter(Boolean).join("\n\n");
  const opening = [theirs ? `Your teacher's courses right now (you can see these; never ask about them):\n${theirs}` : "", recent ? `Your conversation so far:\n${recent}` : "", cardLine(card), hello
    ? `This is the first time you meet your teacher${card ? `, on the card “${card.title}”` : ""}. Say hello in one or two short sentences, easy and natural, like a new colleague: who you are, and that you're here when they want you. No list of what you can do, no sales pitch, and no questions: just hello. No choices.`
    : `Teacher: ${said}`].filter(Boolean).join("\n\n");
  const did: string[] = [];
  let work = "", out: Said = {}, made: string | undefined, asking: Proposal | undefined;
  // What it's doing, as it does it (the page asks every second while it works).
  a.live = { at: now, steps: [] };
  const doing = (text: string) => { a.live?.steps.forEach((x) => { x.done = true; }); a.live?.steps.push({ text, done: false }); };
  // Up to six steps: it reads, builds, reads what it built… and answers when it's done (or something needs an OK).
  try {
  for (let step = 0; step < 6; step++) {
    doing(step ? "Thinking about what's next" : "Thinking");
    out = parse(await ask(setup.provider, setup.key, setup.model, system, work ? `${opening}\n\nWhat you've done so far this turn:\n${work}\n\nGo on: use more tools if the job isn't done, or answer the teacher.` : opening));
    made = apply(a, out, did, now) ?? made;
    const calls = tools && Array.isArray(out.tools) ? (out.tools as { name?: unknown; args?: unknown }[]).filter((c) => typeof c?.name === "string").slice(0, 4) : [];
    if (!calls.length || !tools || !may) break;
    for (const c of calls) {
      const name = c.name as string, args = (c.args && typeof c.args === "object" ? c.args : {}) as Record<string, unknown>;
      const t = tools.toolNamed(name);
      if (!t) { work += `\n${name}: there's no such tool.`; continue; }
      const area = tools.areaOf(t, args);
      const level = area === "read" ? "do" : may[area];
      if (level === "never") { work += `\n${name}: not allowed (your teacher has said never for this).`; continue; }
      if (level === "ask") {
        asking = { id: uid("pr-"), name, args, title: t.title, at: now, state: "waiting" };
        (a.pending ??= []).push(asking);
        a.pending = a.pending.slice(-20);
        break;
      }
      doing(tools.describeCall(t, args));
      const result = await tools.runTool(user, origin, name, args);
      work += `\n${name}(${JSON.stringify(args).slice(0, 300)}):\n${result.slice(0, 6000)}`;
      if (area !== "read" && !/^That didn't work/.test(result)) did.push(`${t.title}`);
    }
    if (asking) break;
  }
  } catch (e) { if (mine) a.chat = a.chat.filter((l) => l !== mine); throw e; }
  finally { a.live = undefined; }
  const reply = (typeof out.reply === "string" && out.reply.trim() ? out.reply.trim() : asking ? `I'd like to: ${asking.title}.` : "Done.").slice(0, 1500);
  const choices = !asking && Array.isArray(out.choices) ? out.choices.filter((c): c is string => typeof c === "string" && !!c.trim()).map((c) => c.trim().slice(0, 60)).slice(0, 3) : [];
  a.chat.push({ from: "ai", text: reply, at: now + 1, ...on, ...(choices.length ? { choices } : {}), ...(made ? { file: made } : {}), ...(asking ? { proposal: asking.id } : {}) });
  a.chat = a.chat.slice(-60);
  save();
  return { reply, did };
}

/** The teacher's answer to something it asked to do: done (and said so), or not. */
export async function answerProposal(user: User, a: Assistant, id: string, yes: boolean, origin: string): Promise<string> {
  const pr = a.pending?.find((x) => x.id === id);
  if (!pr || pr.state !== "waiting") return "That's been answered already.";
  if (!yes) { pr.state = "declined"; a.chat.push({ from: "ai", text: "OK, I won't.", at: Date.now() }); save(); return "OK, I won't."; }
  const tools = await import("./assistanttools");
  const t = tools.toolNamed(pr.name);
  const area = t ? tools.areaOf(t, pr.args) : "students";
  if (area !== "read" && tools.mayOf(a.may)[area] === "never") { pr.state = "declined"; save(); return "That's no longer allowed."; }
  const result = await tools.runTool(user, origin, pr.name, pr.args);
  pr.state = /^That didn't work/.test(result) ? "declined" : "done";
  const text = pr.state === "done" ? `Done: ${pr.title}.` : result;
  a.chat.push({ from: "ai", text, at: Date.now() });
  a.chat = a.chat.slice(-60);
  save();
  return text;
}

/** The assistant a card uses: the one picked on it, or the teacher's first. */
export function assistantFor(owner: User | undefined, id?: string): Assistant | undefined {
  if (!owner) return undefined;
  const all = assistantsOf(owner);
  return all.find((x) => x.id === id) ?? all[0];
}


/** The teacher's instructions, said again at the end of a request (last words are the ones kept best). */
export function reminderOf(a: Assistant, card?: { title: string; note?: string }): string {
  const mems = a.memory.filter((x) => !x.card || x.card === card?.title).map((x) => `- ${x.text}`);
  if (card?.note?.trim()) mems.push(`- ${card.note.trim()}`);
  return mems.length ? `Before you write, remember what your teacher asked of you, and keep to it exactly (it comes before the general rules):\n${mems.join("\n")}` : "";
}
