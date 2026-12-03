// A teacher's AI assistants: each a name, a face, a way of talking, and what it remembers from what the teacher has
// told it, kept with the teacher (not a course) and used on any card. It's talked to like a person, and it can act on
// what it's told: remember or forget something, change its name, or draw itself a new face.
import crypto from "crypto";
import { aiOf, ask, AiError } from "./aifeedback";
import { save, type User } from "./store";

export type AssistantFace = { emoji?: string; svg?: string; color: string };
export type Memory = { id: string; text: string; at: number; /** Told on this card (its title), or about everything. */ card?: string };
export type ChatLine = { from: "me" | "ai"; text: string; at: number };
export interface Assistant {
  id: string;
  name: string;
  /** A few words on who it is ("The wise owl"). */
  role: string;
  /** How it talks and gives feedback, in its own words: the heart of its persona. */
  style: string;
  face: AssistantFace;
  memory: Memory[];
  chat: ChatLine[];
  createdAt: number;
}

const uid = (p: string) => `${p}${crypto.randomBytes(5).toString("hex")}`;

/** The three every teacher starts with: three different ways of giving feedback. */
const STARTERS: Omit<Assistant, "id" | "createdAt" | "memory" | "chat">[] = [
  { name: "Olive", role: "The wise owl", face: { emoji: "🦉", color: "#4b56a8" },
    style: "Warm and calm. Notices what is working first, then asks one good question that makes the student look at their own work again. Never fixes the work for them or gives the answer." },
  { name: "Rex", role: "The sharp editor", face: { emoji: "🦊", color: "#c0632a" },
    style: "Direct and specific, like a good editor. Quotes the student's own words, says exactly what to keep and what to cut or change, and why. No empty praise; respectful and brief." },
  { name: "Bea", role: "The cheerleader", face: { emoji: "🐝", color: "#b48a14" },
    style: "Upbeat and encouraging. Celebrates effort and what works, in plain friendly words, then gives one small, doable next step. Short and full of energy." },
];

/** A teacher's assistants, starting them with the three if they have none yet. */
export function assistantsOf(user: User): Assistant[] {
  if (!user.assistants) {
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

/** The persona, for whatever it's asked to do: who it is, how it talks, and what it's been told to remember. */
export function personaOf(a: Assistant, card?: { title: string; note?: string }): string {
  const mems = a.memory.filter((x) => !x.card || x.card === card?.title);
  return [
    `You are ${a.name}, ${a.role.toLowerCase().replace(/^the /, "the ")}, a teaching assistant working for one teacher.`,
    `How you talk and give feedback: ${a.style}`,
    mems.length ? `What your teacher has asked you to remember (always follow these):\n${mems.map((x) => `- ${x.text}`).join("\n")}` : "",
    card?.note?.trim() ? `For this card (“${card.title}”) only, your teacher says: ${card.note.trim()}` : "",
  ].filter(Boolean).join("\n\n");
}

const ACTS = `You are talking with your teacher, who is setting you up to give feedback to their students. Answer as yourself, in your own voice, briefly (one to four sentences). You can also act on what they say, and you should when they ask:
- remember: things to keep doing from now on (short instructions in your own words, one per item), when they tell you how to give feedback.
- forget: the ids of things you remember that they want dropped.
- name: a new name, if they give you one or ask you to pick one.
- role: a new few-word description of who you are, if it changes.
- style: a new description of how you talk and give feedback, when they change your personality.
- face: a new look when they ask you to change how you look or draw yourself: {"svg": "<svg viewBox=\\"0 0 100 100\\" xmlns=\\"http://www.w3.org/2000/svg\\">…</svg>", "color": "#rrggbb"}. Draw a simple, friendly, flat portrait of yourself filling a 100 by 100 square (shapes and paths only: no text, images, scripts or styles). Or {"emoji": "🦉", "color": "#rrggbb"}.
Reply with JSON only, no other text: {"reply": "…", "remember": [], "forget": [], "name": null, "role": null, "style": null, "face": null}`;

/** Something said to an assistant: it answers, and does what it was asked (remember, forget, rename, a new face). */
export async function talk(user: User, a: Assistant, text: string, card?: { title: string }): Promise<{ reply: string; did: string[] }> {
  const setup = aiOf(user);
  if (!setup) throw new AiError("Connect your AI in Settings first: your assistants use it.");
  const said = text.trim().slice(0, 2000);
  const recent = a.chat.slice(-12).map((l) => `${l.from === "me" ? "Teacher" : a.name}: ${l.text}`).join("\n");
  const system = [personaOf(a), `What you remember now (id: text):\n${a.memory.map((x) => `${x.id}: ${x.text}${x.card ? ` (on “${x.card}”)` : ""}`).join("\n") || "(nothing yet)"}`, ACTS].join("\n\n");
  const prompt = [recent ? `Your conversation so far:\n${recent}` : "", card ? `(They're talking to you from the card “${card.title}”.)` : "", `Teacher: ${said}`].filter(Boolean).join("\n\n");
  const raw = await ask(setup.provider, setup.key, setup.model, system, prompt);
  const json = raw.match(/\{[\s\S]*\}/)?.[0];
  let out: { reply?: unknown; remember?: unknown; forget?: unknown; name?: unknown; role?: unknown; style?: unknown; face?: { svg?: unknown; emoji?: unknown; color?: unknown } | null } = {};
  try { out = json ? JSON.parse(json) : { reply: raw }; } catch { out = { reply: raw.replace(/```[\s\S]*?```/g, "").trim() }; }
  const did: string[] = [];
  const now = Date.now();
  if (Array.isArray(out.remember)) for (const r of out.remember.slice(0, 6)) {
    const t = typeof r === "string" ? r.trim().slice(0, 300) : "";
    if (t && !a.memory.some((x) => x.text === t)) { a.memory.push({ id: uid("mem-"), text: t, at: now }); did.push(`Remembered: ${t}`); }
  }
  if (Array.isArray(out.forget)) for (const id of out.forget) {
    const i = a.memory.findIndex((x) => x.id === id);
    if (i >= 0) { did.push(`Forgot: ${a.memory[i].text}`); a.memory.splice(i, 1); }
  }
  if (typeof out.name === "string" && out.name.trim()) { a.name = out.name.trim().slice(0, 30); did.push(`Now called ${a.name}`); }
  if (typeof out.role === "string" && out.role.trim()) a.role = out.role.trim().slice(0, 60);
  if (typeof out.style === "string" && out.style.trim()) { a.style = out.style.trim().slice(0, 600); did.push("New way of talking"); }
  if (out.face && typeof out.face === "object") {
    const svg = cleanSvg(out.face.svg), color = cleanColor(out.face.color) ?? a.face.color;
    const emoji = typeof out.face.emoji === "string" && [...out.face.emoji].length <= 4 ? out.face.emoji : undefined;
    if (svg) { a.face = { svg, color }; did.push("New look"); }
    else if (emoji) { a.face = { emoji, color }; did.push("New look"); }
  }
  const reply = (typeof out.reply === "string" && out.reply.trim() ? out.reply.trim() : "Done.").slice(0, 1500);
  a.chat.push({ from: "me", text: said, at: now }, { from: "ai", text: reply, at: now + 1 });
  a.chat = a.chat.slice(-60);
  save();
  return { reply, did };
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
