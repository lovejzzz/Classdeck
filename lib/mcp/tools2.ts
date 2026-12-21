// More of what a teacher's AI can do in Questhand: move and copy weeks, lessons and cards; make narration (with the
// teacher's own AI key); find and make videos; set up and test the tools on cards; and test a course with demo
// students (acting as them, seeing what they see, a check of the whole course). Nothing here deletes, touches the
// class list or groups, messages students, or sets keys.
import { markCopy } from "../copymark";
import { unstyled } from "@/lib/fonts";
import { asked as askedOf } from "../grading";
import { aiOf, openKey } from "../aifeedback";
import { actAs } from "../auth";
import { allConnectors, describe, getConnector } from "../connectors/registry";
import { safeGet } from "../connectors/safety";
import { ConnectorError } from "../connectors/types";
import { kindOf, newCard, reviewableCard } from "../kinds";
import { cleanGroups, mapSlot } from "../branching";
import { meetingOf } from "../media";
import { COVER_COLORS, MOTIFS, isCoverColor, isMotif } from "../coverlib";
import { CoverError, drawCover, drawPicture } from "../covers";
import { baseOf } from "../merge";
import { db } from "../store";
import type { Course, Module, Progress } from "../types";
import { keepBytes } from "./files";

/** Open photos for some words (fewer words until some are found: very specific words find few). */
async function photosFor(q: string) {
  const ov = getConnector("openverse")!;
  let words = q.trim().split(/\s+/).slice(0, 8), items: { image?: string; credit?: string; title?: string }[] = [];
  for (;;) {
    try { items = (((await ov.invoke("search", { q: words.join(" ") }, {})) as { items?: typeof items }).items ?? []).filter((x) => x.image); } catch { items = []; }
    if (items.length || words.length < 2) break;
    words = words.slice(0, -1);
  }
  return { words, items };
}
import {
  add, cap, cardFor, cardOut, change, clip, COURSE_ID, courseFor, lessonsOf, link, obj, op, ro, saveLesson, str, studentName, ToolError,
  type Ctx, type Tool,
} from "./tools";
import { GET as courseGET } from "@/app/api/course/[courseId]/route";
import { POST as convertPOST } from "@/app/api/google-convert/route";
import { applyConverted, placeAround, undoConverted, type Reply } from "../gapply";
import { googleEmbed } from "../media";
import { POST as invokePOST } from "@/app/api/connectors/invoke/route";

const lessonOf = (c: Course, id: unknown) => {
  const x = lessonsOf(c).find((y) => y.l.id === id);
  if (!x) throw new ToolError("No lesson with that id. Use get_course.");
  return x;
};
const weekOf = (c: Course, id: unknown) => {
  const w = c.weeks.find((x) => x.id === id);
  if (!w) throw new ToolError("No week with that id. Use get_course.");
  return w;
};
/** A demo student of this course (a test student the teacher made): never a real one. */
function demoOf(c: Course, id: unknown) {
  const st = c.students.find((s) => s.id === id);
  if (!st) throw new ToolError("No student with that id. demo_students lists the demo students.");
  if (!st.demo) throw new ToolError("Only demo students can be acted as. demo_students makes them.");
  return st;
}
const plain = (s: string) => unstyled(s).replace(/<[^>]+>/g, " ").replace(/[#*_>|`]+/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim();
// ——— Voice ———

/** 16-bit PCM (what Gemini's speech models return) as a WAV file. */
function wav(pcm: Buffer, rate = 24000): Buffer {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
async function speak(ctx: Ctx, text: string, voice?: string): Promise<{ bytes: Buffer; mime: string; by: string }> {
  const ai = aiOf(ctx.user);
  if (!ai) throw new ToolError("Narration uses your own AI key, and none is connected. Connect Gemini or ChatGPT in Questhand → Settings → AI.");
  if (ai.provider === "anthropic") {
    const other = (["gemini", "openai"] as const).find((p) => ctx.user.ai?.saved?.[p]);
    if (!other) throw new ToolError("Claude can't make speech. Add a Gemini or ChatGPT key in Settings → AI (you can keep Claude for feedback).");
  }
  const saved = ctx.user.ai?.saved ?? {};
  const pick = ai.provider !== "anthropic" ? ai : (() => { const p = saved.gemini ? "gemini" : "openai"; return { provider: p, key: openKey(saved[p]!.key)!, model: "" }; })();
  if (pick.provider === "openai") {
    const r = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST", headers: { Authorization: `Bearer ${pick.key}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(90_000),
      body: JSON.stringify({ model: "gpt-4o-mini-tts", voice: voice || "nova", input: text, response_format: "mp3" }),
    }).catch(() => null);
    if (!r?.ok) throw new ToolError(`OpenAI couldn't make the narration${r ? ` (${r.status})` : ""}.`);
    return { bytes: Buffer.from(await r.arrayBuffer()), mime: "audio/mpeg", by: "OpenAI" };
  }
  // Gemini: the newest speech model this key has.
  for (const model of ["gemini-3.8-flash-tts", "gemini-2.5-flash-preview-tts"]) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", headers: { "x-goog-api-key": pick.key, "Content-Type": "application/json" }, signal: AbortSignal.timeout(120_000),
      body: JSON.stringify({ contents: [{ parts: [{ text }] }], generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice || "Kore" } } } } }),
    }).catch(() => null);
    if (r?.status === 404) continue;
    if (!r?.ok) throw new ToolError(`Google couldn't make the narration${r ? ` (${r.status}: ${(await r.text().catch(() => "")).slice(0, 160)})` : ""}.`);
    const j = (await r.json()) as { candidates?: { content?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] } }[] };
    const part = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!part?.data) throw new ToolError("Google sent no audio back.");
    const rate = Number(part.mimeType?.match(/rate=(\d+)/)?.[1] ?? 24000);
    return { bytes: wav(Buffer.from(part.data, "base64"), rate), mime: "audio/wav", by: `Google (${model})` };
  }
  throw new ToolError("Your Google key has no speech model.");
}

// ——— Video (Veo, with the teacher's Google key): started, then checked, since it takes a minute or two ———

const jobs = new Map<string, { user: string; course: string; card: string; op: string; key: string; at: number; title: string }>();
async function veoModel(key: string): Promise<string | null> {
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key } }).catch(() => null);
  const j = r?.ok ? ((await r.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }) : {};
  const veo = (j.models ?? []).filter((m) => /veo/.test(m.name) && m.supportedGenerationMethods?.some((x) => /predictLongRunning/i.test(x)));
  return veo.sort((a, b) => b.name.localeCompare(a.name))[0]?.name ?? null;
}

// ——— Seeing a course as a student ———

type StudentState = { course: Course; progress: Record<string, Record<string, Progress>> };
export async function asStudent(ctx: Ctx, c: Course, sid: string): Promise<StudentState> {
  const req = actAs(new Request(`${ctx.origin}/api/course/${c.id}?as=${sid}`), ctx.user.id);
  const res = await courseGET(req, { params: Promise.resolve({ courseId: c.id }) });
  if (!res.ok) throw new ToolError(`Couldn't open the course as that student (${res.status})`);
  return (await res.json()) as StudentState;
}
const studentOp = (ctx: Ctx, c: Course, sid: string, body: Record<string, unknown>) => op(ctx, c.id, { ...body, studentId: sid });

/** What a demo student does on one card, as a real student would (through the same routes). */
export async function doCard(ctx: Ctx, c: Course, sid: string, shown: Module, how: { pick?: number; text?: string; ai?: boolean; wrong?: boolean; shared?: boolean }): Promise<string> {
  // The student's copy of a card has its right answers taken out: answer from the teacher's copy (same ids).
  const m = lessonsOf(db().courses[c.id] ?? c).flatMap((x) => x.l.modules).find((x) => x.id === shown.id) ?? shown;
  const k = kindOf(m);
  const text = how.text ?? "(Course check: a test answer from a demo student.)";
  if (k === "group") return "a group (its cards are done one by one)";
  if (k === "choice") {
    const together: Record<string, unknown> = {};
    for (const q of askedOf(m)) {
      const body: Record<string, unknown> = { op: "answer", moduleId: m.id, qid: q.id };
      if (m.poll || q.poll) { const i = Math.min(q.options.length - 1, how.pick ?? 0); if (q.kind === "multi") body.multi = [i]; else body.choice = i; }
      // Right answers, or (to try a low score's path) wrong ones.
      else if (q.kind === "open") body.text = text;
      else if (q.kind === "short") body.text = how.wrong ? "not the answer" : q.accept?.[0] ?? "answer";
      else if (q.kind === "multi") body.multi = how.wrong ? q.options.map((_, i) => i).filter((i) => !(q.answerSet ?? []).includes(i)).slice(0, 1) : q.answerSet ?? [];
      else if (q.kind === "order") body.order = how.wrong ? [...q.options].reverse() : q.options;
      else body.choice = how.wrong ? q.options.findIndex((_, i) => i !== q.answer) : q.answer ?? 0;
      if (m.showAt === "end") together[q.id] = body.text ?? body.multi ?? body.order ?? body.choice; else await studentOp(ctx, c, sid, body);
    }
    if (m.showAt === "end") await studentOp(ctx, c, sid, { op: "handInAnswers", moduleId: m.id, answers: together });
    return m.poll ? `voted “${m.questions?.[0]?.options[Math.min((m.questions?.[0]?.options.length ?? 1) - 1, how.pick ?? 0)]}”` : how.wrong ? "answered every question wrong (on purpose)" : "answered every question right";
  }
  if (k === "discussion") { await studentOp(ctx, c, sid, { op: "addPost", moduleId: m.id, text }); return "posted"; }
  if (m.aiFeedback && !how.ai && reviewableCard(m)) return "skipped (AI feedback is on: handing in would use your AI key; pass include_ai_cards to include it)";
  if (m.writers === "group" || m.writers === "class") {
    // (Only in a walk-through's own copy: a shared document of a real course is never written in by a test student.)
    if (!how.shared || !c.sandbox) return "skipped (a shared document)";
    const { docKey, entryOf, setText } = await import("../collab");
    const key = docKey(db().courses[c.id] ?? c, m, sid);
    if (!key) return "skipped (a shared document with no one to write it with)";
    const who = c.students.find((x) => x.id === sid)?.name.replace(/^Test · | \(Olive\)$/g, "") ?? "A student";
    const was = entryOf(c.id, key)?.md || m.start || "";
    setText(c.id, key, `${was}\n\n${who}: ${text}`.trim(), true);
    await studentOp(ctx, c, sid, { op: "setProgress", moduleId: m.id, status: "done" });
    return "wrote in the shared document";
  }
  await studentOp(ctx, c, sid, {
    op: "setProgress", moduleId: m.id, status: "done",
    ...(m.checklist?.length ? { checks: m.checklist.map((_, i) => i) } : {}),
    ...(m.playlist?.length ? { watched: m.playlist.map((v) => v.id) } : {}),
    ...(m.prompts?.length ? { responses: m.prompts.map(() => text) } : k === "answer" ? { output: text } : {}),
  });
  return k === "answer" ? "handed in" : "done";
}

// ——— A check of the whole course ———

const PLACEHOLDER = /\((?:add|insert|paste)\b[^)]*\)|\badd the (?:zoom|meet|teams|meeting) link\b|\badd the time here\b|\blorem ipsum\b/i;
/** TODO and TBD only in capitals: “todo” is a Spanish word (todo recto), and a course may well teach it. */
const PLACEHOLDER_CAPS = /\b(?:TODO|TBD)\b/;
const placeholderIn = (s: string) => s.match(PLACEHOLDER)?.[0] ?? s.match(PLACEHOLDER_CAPS)?.[0];
async function linkOk(u: string): Promise<string | null> {
  try {
    if (/youtu\.?be/.test(u)) {
      const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(u)}`, { signal: AbortSignal.timeout(8000) });
      return r.ok ? null : "the YouTube video isn't available (removed, private, or a wrong link)";
    }
    if (meetingOf(u)) return null;
    // (Through safeGet: a card's link can't make the server reach inside the network. Only https can be checked.)
    if (!/^https:\/\//i.test(u)) return null;
    const r = await safeGet(u, { maxBytes: 64_000, cut: true, timeoutMs: 8000, userAgent: "Mozilla/5.0 (Questhand course check)" });
    return r.status >= 400 && r.status !== 403 && r.status !== 405 ? `answers ${r.status}` : null;
  } catch (e) { return e instanceof ConnectorError && e.code === "forbidden" ? "isn't a public web address" : "couldn't be reached"; }
}

// ——— Quality: what makes a course weaker even when nothing is broken ———

const STOP = new Set("a an the of to in on for and or is are be it its this that what which who how why do does should would your you we our with as at by from into than then when where".split(" "));
const words = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));
/** Two questions asking the same thing (most of their words shared). */
function sameQuestion(a: string, b: string): boolean {
  // Two “What does this print?” questions about different code aren't the same question.
  const code = (t: string) => (t.match(/```[\s\S]*?```|`[^`]+`/g) ?? []).join("\n").replace(/\s+/g, " ").trim();
  if (code(a) !== code(b)) return false;
  // Nor are two “Balance this equation” or “Work out the mass” questions with different formulas or numbers: the
  // particulars (anything with a digit, a formula like NaCl or H₂O, an arrow) are what's asked.
  const sub = (t: string) => t.replace(/[₀-₉]/g, (d) => String(d.charCodeAt(0) - 0x2080));
  const parts = (t: string) => new Set((sub(t).match(/(?<![A-Za-z\d])(?:(?:[A-Z][a-z]?\d*(?:\([A-Za-z\d]+\)\d*)?){2,}|[A-Z][a-z]?\d+)(?![a-z\d])|\d+(?:[.,]\d+)?|[→⇌=+×÷^]/g) ?? []).map((s) => s.trim()));
  const pa = parts(a), pb = parts(b);
  if ((pa.size || pb.size) && [...pa].sort().join(" ") !== [...pb].sort().join(" ")) return false;
  const x = words(a), y = words(b);
  if (x.size < 3 || y.size < 3) return false;
  const both = [...x].filter((w) => y.has(w)).length;
  return both / Math.min(x.size, y.size) >= 0.7;
}
/** Titles that say nothing about the card (students see them on every week). */
const GENERIC = /^(pick the answer|short answer|answer|quiz|question|questions|reading|read|video|watch|discussion|practice|activity|task|exercise|card|check|review)( \d+)?$/i;
/** The last stretch of a course: a project, a wrap-up, a celebration. It belongs at the end. */
const CAPSTONE = /\b(final project|capstone|wrap-?up|final presentation|course review|celebrat\w*|next steps)\b/i;
/** Accepted answers so short or so common that wrong answers would count as right. */
const LOOSE = new Set(["point", "thing", "things", "stuff", "yes", "no", "it", "answer", "good", "bad", "data", "story", "the", "a"]);
/** A question that only asks for a term (“What do we call…”, “the big ___”). */
const TERM_ONLY = /(what do (we|you) call|what is the (word|term|name)|which (word|term)|_{3,}|\(one word\)|\(two words)/i;
/** A YouTube video's length in seconds, from its page (null when it can't be read). */
async function youtubeSeconds(u: string): Promise<number | null> {
  const id = u.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/)?.[1];
  if (!id) return null;
  const r = await fetch(`https://www.youtube.com/watch?v=${id}`, { headers: { "user-agent": "Mozilla/5.0", "accept-language": "en" }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  const html = r?.ok ? await r.text() : "";
  const n = Number(html.match(/"lengthSeconds":"(\d+)"/)?.[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export const MORE_TOOLS: Tool[] = [
  // ——— Moving and copying ———
  {
    name: "move_card", title: "Move a card", annotations: { ...change, title: "Move a card" },
    description: "Move a card to another place in its lesson, or to another lesson (after a given card, or at the end). A bundle (card group) moves with its cards. Cards wired in a card tree stay in their lesson.",
    inputSchema: obj({ ...COURSE_ID, card_id: { type: "string" }, to_lesson_id: { type: "string" }, after_card_id: { type: "string", description: "Leave out to put it at the start; or the id of the card to put it after" }, at_end: { type: "boolean" } }, ["course_id", "card_id", "to_lesson_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const { l: from, m } = cardFor(c, a.card_id);
      const to = lessonOf(c, a.to_lesson_id).l;
      const moving = new Set([m.id, ...(m.members ?? [])]);
      const inGroup = from.modules.find((g) => g.members?.includes(m.id));
      const wired = (x: Module) => (x.questions ?? []).some((q) => q.next?.some(Boolean)) || x.bands?.some((b) => b.next) || from.modules.some((o) => o.questions?.some((q) => q.next?.flat().includes(x.id)) || o.bands?.some((b) => b.next === x.id));
      if (from.id !== to.id && (inGroup || [...moving].some((id) => wired(from.modules.find((x) => x.id === id)!)))) throw new ToolError("That card is in a bundle or a card tree, which stay in their lesson. Move it within the lesson, or rebuild the tree in the other lesson.");
      const cards = from.modules.filter((x) => moving.has(x.id));
      const place = (list: Module[]) => {
        const rest = list.filter((x) => !moving.has(x.id));
        const at = a.at_end ? rest.length : a.after_card_id ? rest.findIndex((x) => x.id === a.after_card_id) + 1 : 0;
        if (a.after_card_id && at === 0) throw new ToolError("after_card_id isn't a card in the lesson it's moving to");
        rest.splice(at, 0, ...cards);
        return rest;
      };
      if (from.id === to.id) await saveLesson(ctx, c, { ...from, modules: place(from.modules) }, from);
      else {
        // Both lessons in one save, so the card is never in two places.
        await op(ctx, c.id, { op: "saveLessons", lessons: [{ ...to, modules: place(to.modules) }, { ...from, modules: from.modules.filter((x) => !moving.has(x.id)) }], bases: { [to.id]: baseOf(to), [from.id]: baseOf(from) } });
      }
      return `Moved “${m.title}”${cards.length > 1 ? ` (with its ${cards.length - 1} cards)` : ""} to “${to.title}”. ${link(ctx, c, to.id)}`;
    },
  },
  {
    name: "make_it_a_card", title: "Make a Google file into the card itself", annotations: { ...change, title: "Make it a card" },
    description: "A card with a Google Doc, Form, Sheet or Slides link on it, as the switch “Make it a card” on that link does: the file's words, pictures, tables (with their formulas), questions (a Form's, with right answers, scales, grids, dates and files) or slides become the card's own, so students stay in Questhand. A Form's questions go on the card's Answers; slides beyond the first, or a Form's sections, become cards next to it in a bundle. What can't be brought across is listed back. on: false turns it back into the link (the cards it made go). link: the attachment's id or its URL (left out: the card's only Google link). A file only some people can open needs the teacher: they turn the switch on themselves (Google asks them once), or share the file as Anyone with the link.",
    inputSchema: obj({ ...COURSE_ID, card_id: { type: "string" }, link: { type: "string" }, on: { type: "boolean", description: "Default true" } }, ["course_id", "card_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const { l, m } = cardFor(c, a.card_id);
      const links = (m.attachments ?? []).filter((x) => x.kind === "link" && googleEmbed(x.url));
      const att = typeof a.link === "string" && a.link ? links.find((x) => x.id === a.link || x.url === a.link) : links.length === 1 ? links[0] : undefined;
      if (!att) throw new ToolError(links.length ? `Which Google link? This card has ${links.length}: ${links.map((x) => `${x.name || x.url} (link ${x.id})`).join("; ")}` : "This card has no Google Doc, Form, Sheet or Slides link on it");
      const made = m.madeFrom?.some((x) => x.att === att.id);
      if (a.on === false) {
        if (!made) throw new ToolError("That link isn't made into a card");
        const u = undoConverted(m, att.id);
        await saveLesson(ctx, c, placeAround(l, m.id, [], u.remove, undefined, u.card), l);
        return `Turned “${m.title}” back into the Google link${u.remove.length ? ` (the ${u.remove.length} card${u.remove.length === 1 ? "" : "s"} it made are gone)` : ""}.${u.kept ? " What was changed in its text stays." : ""} ${link(ctx, c, l.id)}`;
      }
      if (made) throw new ToolError("That link is made into a card already");
      const req = actAs(new Request(`${ctx.origin}/api/google-convert`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: att.url, name: att.name, each: att.each }) }), ctx.user.id);
      const r = (await (await convertPOST(req)).json().catch(() => ({}))) as Reply & { ok?: boolean; error?: string };
      if (!r.ok) throw new ToolError(/Only people with access|signin/i.test(r.error ?? "") ? "Only people with access can open this file, so it can't be read from here. The teacher can turn on Make it a card on the link themselves (Google asks them once to let Questhand open it), or share the file as Anyone with the link." : r.error ?? "Couldn't make it a card");
      const x = applyConverted(m, att, r);
      await saveLesson(ctx, c, placeAround(l, m.id, x.add, [], x.name, x.card), l);
      const own = x.card.questions?.length ?? 0;
      const parts = [r.questions?.length ? `${r.questions.length} question${r.questions.length === 1 ? "" : "s"} ${own ? "on its Answers" : "on a Choices card next to it (this card's kind doesn't take questions)"}` : "", r.start ? "a page students fill in" : "", x.add.length ? `${x.add.length} more card${x.add.length === 1 ? "" : "s"} next to it, in the bundle “${x.name}”` : ""].filter(Boolean);
      return `Made “${att.name || "the Google file"}” into the card “${x.card.title}”${parts.length ? `: ${parts.join(", ")}` : ""}.${r.lost.length ? ` Not brought across: ${r.lost.join(", ")}.` : ""} ${link(ctx, c, l.id)}`;
    },
  },
  {
    name: "shelf_card", title: "Put a card on the Shelf, or take it off", annotations: { ...change, title: "Shelf" },
    description: "The Shelf: cards students keep all term (a journal they add to every week, a rubric, a word bank), shown under the course's last lesson and on every student's Today. It exists only while it has cards: putting the first card on makes it. on: true puts the card on the Shelf (a bundle goes with its cards); on: false takes it off, back to the lesson it came from, or into to_lesson_id. The Shelf has no number or days and is never today's lesson. A card whose answers deal cards in later lessons can't go on it (the Shelf is last).",
    inputSchema: obj({ ...COURSE_ID, card_id: { type: "string" }, on: { type: "boolean" }, to_lesson_id: { type: "string", description: "Taking it off: the lesson to put it in (optional)" } }, ["course_id", "card_id", "on"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const { m } = cardFor(c, a.card_id);
      const r = await op(ctx, c.id, { op: a.on === false ? "offShelf" : "toShelf", moduleId: m.id, ...(a.on === false && typeof a.to_lesson_id === "string" ? { lessonId: a.to_lesson_id } : {}) });
      const to = db().courses[c.id]!.weeks.flatMap((w) => w.lessons).find((l) => l.id === r.lessonId);
      return a.on === false ? `Took “${m.title}” off the Shelf, into “${to?.title ?? "its lesson"}”. ${link(ctx, c, String(r.lessonId))}` : `Put “${m.title}” on the Shelf (lesson_id ${String(r.lessonId)}): every student keeps it all term. ${link(ctx, c, String(r.lessonId))}`;
    },
  },
  {
    name: "copy_card", title: "Duplicate a card", annotations: { ...add, title: "Duplicate a card" },
    description: "Duplicate a card, as the map's Duplicate does: an exact copy (its text, questions, pictures, files, settings) right after it, or right after another card of its lesson (after_card_id: a review copy after the quiz that deals it), or at the end of another lesson (to_lesson_id), named “… (copy)” unless a title is given. A bundle is copied with copies of its cards. Students' work isn't copied.",
    inputSchema: obj({ ...COURSE_ID, card_id: { type: "string" }, to_lesson_id: { type: "string", description: "Optional: another lesson, to put the copy at its end" }, after_card_id: { type: "string", description: "Optional: a card of the same lesson to put the copy right after" }, title: { type: "string" } }, ["course_id", "card_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const { l: from, m } = cardFor(c, a.card_id);
      const to = a.to_lesson_id ? lessonOf(c, a.to_lesson_id).l : from;
      const fresh = () => `m-${Math.random().toString(36).slice(2, 9)}`;
      // (Its own name, if one is given; else it keeps the card's, with the Copy tag until it's changed: lib/copymark.ts.)
      const named = typeof a.title === "string" && a.title.trim() ? clip(a.title.trim(), 120) : "";
      const top: Module = { ...structuredClone(m), id: fresh(), title: named || m.title, copied: undefined };
      // (Answers that deal cards point at cards of their own lesson: a copy elsewhere deals nothing until it's wired.)
      if (to.id !== from.id) { top.questions = top.questions?.map((q) => ({ ...q, next: undefined })); top.bands = undefined; }
      delete (top as Partial<Module>).fromBundle;
      const inner = m.type === "group" ? (m.members ?? []).map((id) => from.modules.find((x) => x.id === id)).filter((x): x is Module => !!x).map((x) => ({ ...structuredClone(x), id: fresh(), ...(to.id !== from.id ? { questions: x.questions?.map((q) => ({ ...q, next: undefined })) } : {}) })) : [];
      if (inner.length) top.members = inner.map((x) => x.id);
      const next = structuredClone(to);
      const last = m.type === "group" ? Math.max(next.modules.findIndex((x) => x.id === m.id), ...(m.members ?? []).map((id) => next.modules.findIndex((x) => x.id === id))) : next.modules.findIndex((x) => x.id === m.id);
      // (Right after a card of its lesson, one not inside a bundle's run: after a bundle, after its last card.)
      let at = to.id === from.id ? last + 1 : next.modules.length;
      if (typeof a.after_card_id === "string" && a.after_card_id) {
        const i = next.modules.findIndex((x) => x.id === a.after_card_id);
        if (i < 0) throw new ToolError(`${a.after_card_id} isn't a card in “${to.title}”. Nothing was copied.`);
        const g = next.modules[i];
        const inBundle = next.modules.find((x) => x.type === "group" && x.members?.includes(g.id));
        const end = (x: Module) => Math.max(next.modules.indexOf(x), ...(x.members ?? []).map((id) => next.modules.findIndex((y) => y.id === id)));
        at = end(inBundle ?? g) + 1;
      }
      next.modules.splice(at, 0, ...(named ? [top, ...inner] : [markCopy(top), ...inner.map(markCopy)]));
      cleanGroups([{ lessons: [next] }]);
      await saveLesson(ctx, c, next, to);
      return `Duplicated “${m.title}”${named ? ` as “${top.title}”` : " (same name, with a Copy tag until it’s changed)"} (card_id ${top.id})${inner.length ? ` with copies of its ${inner.length} cards` : ""}, in “${to.title}”${typeof a.after_card_id === "string" && a.after_card_id ? `, right after “${to.modules.find((x) => x.id === a.after_card_id)?.title ?? a.after_card_id}”` : ""}. ${link(ctx, c, to.id)}`;
    },
  },
  {
    name: "bundle_cards", title: "Bundle cards", annotations: { ...change, title: "Bundle cards" },
    description: "Put cards of one lesson together in a bundle (students go through them as slides, one Done at the end; who gets it and when it's due are the bundle's), as a teacher does by drawing a box around them on the map. The cards stay as they are, in the order given; the bundle takes the first card's place, and an answer that dealt the first card deals the bundle. A card already in another bundle leaves it. With bundle_id, the cards join that bundle instead (at its end); give all of a bundle's cards with its bundle_id to put them in a new order. A new bundle needs two cards at least. Undo with unbundle.",
    inputSchema: obj({ ...COURSE_ID, card_ids: { type: "array", items: { type: "string" }, description: "The cards, in the order students should meet them" }, title: { type: "string", description: "The bundle's name (optional; otherwise Bundle 1, Bundle 2…)" }, bundle_id: { type: "string", description: "Optional: an existing bundle to add the cards to" } }, ["course_id", "card_ids"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const ids = [...new Set((Array.isArray(a.card_ids) ? a.card_ids : []).map(String))];
      if (!ids.length) throw new ToolError("Which cards? Give their ids in card_ids.");
      const { l } = cardFor(c, ids[0]);
      for (const id of ids) if (!l.modules.some((m) => m.id === id)) throw new ToolError(`${id} isn't a card in “${l.title}”: a bundle's cards are all in one lesson (move_card first).`);
      const into = a.bundle_id ? l.modules.find((m) => m.id === a.bundle_id && m.type === "group") : undefined;
      if (a.bundle_id && !into) throw new ToolError(`${a.bundle_id} isn't a bundle in “${l.title}”.`);
      if (!into && ids.length < 2) throw new ToolError("A bundle needs two cards at least.");
      if (into && ids.includes(into.id)) throw new ToolError("A bundle can't go into itself.");
      const next = structuredClone(l);
      const moving = new Set(ids);
      // Out of any other bundle first.
      for (const g of next.modules) if (g.type === "group" && g.id !== into?.id && g.members?.some((x) => moving.has(x))) g.members = g.members.filter((x) => !moving.has(x));
      let g: Module;
      if (into) {
        g = next.modules.find((m) => m.id === into.id)!;
        g.members = [...(g.members ?? []).filter((x) => !moving.has(x)), ...ids];
        if (typeof a.title === "string" && a.title.trim()) g.title = clip(a.title.trim(), 120);
      } else {
        const used = new Set(next.modules.filter((m) => m.type === "group").map((m) => m.title));
        let k = 1;
        while (used.has(`Bundle ${k}`)) k++;
        g = { ...newCard("content", "Bundle"), type: "group", kind: "group", suit: "question", members: ids, title: typeof a.title === "string" && a.title.trim() ? clip(a.title.trim(), 120) : `Bundle ${k}` };
        const first = ids[0];
        const to = (x: string) => (x === first ? g.id : x);
        next.modules = next.modules.map((m) => ({
          ...m,
          ...(m.questions?.some((q) => q.next) ? { questions: m.questions.map((q) => (q.next ? { ...q, next: q.next.map((slot) => mapSlot(slot, to)) } : q)) } : {}),
          ...(m.bands?.some((b) => b.next === first) ? { bands: m.bands.map((b) => (b.next === first ? { ...b, next: g.id } : b)) } : {}),
        }));
        const at = next.modules.findIndex((m) => m.id === first);
        next.modules.splice(at, 0, g);
      }
      cleanGroups([{ lessons: [next] }]);
      const kept = next.modules.find((m) => m.id === g.id);
      if (!kept) throw new ToolError("That bundle wouldn't hold: check the cards (a bundle inside another can hold only cards).");
      await saveLesson(ctx, c, next, l);
      const names = (kept.members ?? []).map((id) => `“${next.modules.find((m) => m.id === id)?.title ?? id}”`).join(", ");
      return `${into ? "Added to" : "Bundled as"} “${kept.title}” (bundle_id ${kept.id}): ${names}. ${link(ctx, c, l.id)}`;
    },
  },
  {
    name: "unbundle", title: "Unbundle", annotations: { ...change, title: "Unbundle" },
    description: "Take cards out of their bundle (the cards stay in the lesson, where the bundle was), or with only bundle_id, undo the whole bundle and keep all its cards, as Unbundle (keep the cards) does.",
    inputSchema: obj({ ...COURSE_ID, bundle_id: { type: "string" }, card_ids: { type: "array", items: { type: "string" }, description: "Optional: only these cards come out" } }, ["course_id", "bundle_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const { l, m } = cardFor(c, a.bundle_id);
      if (m.type !== "group") throw new ToolError(`“${m.title}” isn't a bundle.`);
      const out = Array.isArray(a.card_ids) && a.card_ids.length ? new Set(a.card_ids.map(String)) : null;
      const next = structuredClone(l);
      if (!out) next.modules = next.modules.filter((x) => x.id !== m.id).map((x) => (x.type === "group" && x.members?.includes(m.id) ? { ...x, members: x.members.flatMap((id) => (id === m.id ? m.members ?? [] : [id])) } : x));
      else { const g = next.modules.find((x) => x.id === m.id)!; g.members = (g.members ?? []).filter((id) => !out.has(id)); }
      cleanGroups([{ lessons: [next] }]);
      await saveLesson(ctx, c, next, l);
      const still = next.modules.find((x) => x.id === m.id);
      return still ? `Took ${out!.size} card${out!.size === 1 ? "" : "s"} out of “${m.title}”; it still holds ${still.members?.length ?? 0}. ${link(ctx, c, l.id)}` : `“${m.title}” is undone; its cards stay in the lesson. ${link(ctx, c, l.id)}`;
    },
  },
  {
    name: "move_lesson", title: "Move a lesson", annotations: { ...change, title: "Move a lesson" },
    description: "Move a lesson to another week, or to another place in its week (before a given lesson, or at the end).",
    inputSchema: obj({ ...COURSE_ID, lesson_id: { type: "string" }, to_week_id: { type: "string" }, before_lesson_id: { type: "string" } }, ["course_id", "lesson_id", "to_week_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const { l } = lessonOf(c, a.lesson_id);
      const w = weekOf(c, a.to_week_id);
      await op(ctx, c.id, { op: "moveLesson", lessonId: l.id, weekId: w.id, beforeLessonId: a.before_lesson_id });
      return `Moved “${l.title}” to ${w.title}. ${link(ctx, c, l.id)}`;
    },
  },
  {
    name: "move_week", title: "Move a week", annotations: { ...change, title: "Move a week" },
    description: "Move a week before another week, or to the end. Rename weeks after (update_week) if their numbers no longer follow.",
    inputSchema: obj({ ...COURSE_ID, week_id: { type: "string" }, before_week_id: { type: "string", description: "Leave out to move it to the end" } }, ["course_id", "week_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const w = weekOf(c, a.week_id);
      if (a.before_week_id) weekOf(c, a.before_week_id);
      await op(ctx, c.id, { op: "moveWeek", weekId: w.id, beforeWeekId: a.before_week_id });
      const order = db().courses[c.id]!.weeks.map((x) => x.title).join(" → ");
      return `Moved “${w.title}”. The weeks now: ${order}`;
    },
  },
  {
    name: "copy_lesson", title: "Copy a lesson", annotations: { ...add, title: "Copy a lesson" },
    description: "Copy a lesson (all its cards, card trees wired): right after itself, or into another week (to_week_id; before_lesson_id for its place there, else at the end). Then change the copy with update_lesson and update_card.",
    inputSchema: obj({ ...COURSE_ID, lesson_id: { type: "string" }, to_week_id: { type: "string", description: "Optional: the week the copy goes in" }, before_lesson_id: { type: "string" } }, ["course_id", "lesson_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const { l } = lessonOf(c, a.lesson_id);
      const w = a.to_week_id ? weekOf(c, a.to_week_id) : undefined;
      const r = await op(ctx, c.id, { op: "duplicateLesson", lessonId: l.id });
      // (Into another week, in one go: copying and then forgetting to move it is how a copy ends up in the wrong week.)
      if (w) await op(ctx, c.id, { op: "moveLesson", lessonId: String(r.lessonId), weekId: w.id, beforeLessonId: a.before_lesson_id });
      const held = Number(r.heldCopies) || 0;
      return `Copied “${l.title}”${w ? ` into ${w.title}` : ", right after itself"} (the copy is lesson ${r.lessonId}).${held ? ` ${held} of its cards are only dealt by answers outside it, so their copies wait on Hold: connect them, then deal them.` : ""} ${link(ctx, c, String(r.lessonId))}`;
    },
  },
  {
    name: "copy_week", title: "Copy a week", annotations: { ...add, title: "Copy a week" },
    description: "Copy a week (all its lessons and cards, card trees wired) right after itself. Then rename it and change the copy.",
    inputSchema: obj({ ...COURSE_ID, week_id: { type: "string" } }, ["course_id", "week_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const w = weekOf(c, a.week_id);
      const before = new Set(c.weeks.map((x) => x.id));
      const r = await op(ctx, c.id, { op: "duplicateWeek", weekId: w.id });
      const copy = db().courses[c.id]!.weeks.find((x) => !before.has(x.id));
      const held = Number(r.heldCopies) || 0;
      return `Copied “${w.title}”${copy ? ` (the copy is “${copy.title}”, week id ${copy.id})` : ""}.${held ? ` ${held} of its cards are only dealt by answers outside it, so their copies wait on Hold: connect them, then deal them.` : ""}`;
    },
  },
  {
    name: "update_course", title: "Rename a course", annotations: { ...change, title: "Rename a course" },
    description: "Change a course's title or subtitle.",
    inputSchema: obj({ ...COURSE_ID, title: { type: "string" }, subtitle: { type: "string" } }, ["course_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      await op(ctx, c.id, { op: "setCourseInfo", title: typeof a.title === "string" ? a.title : "", subtitle: typeof a.subtitle === "string" ? a.subtitle : c.subtitle ?? "" });
      const n = db().courses[c.id]!;
      return `Now “${n.title}”${n.subtitle ? ` — ${n.subtitle}` : ""}.`;
    },
  },

  {
    name: "set_cover", title: "Change a course's cover", annotations: { ...change, title: "Change a course's cover" },
    description: `Change the cover a course shows on Your courses: an open photo found with a few search words (photo: "old film camera"; pick: which of the photos found, from 0), or a paper scene (motif: ${MOTIFS.map((m) => m.id).join(", ")}; color: one of ${COVER_COLORS.join(", ")}), or one drawn with the teacher's Google key (draw: the scene, in detail, for a style or look photos won't have), or reset: true for the automatic one. To change the picture already on the cover ("make it warmer", "add snow"), give change: what to change; the same picture is drawn again with only that different.`,
    inputSchema: obj({ ...COURSE_ID, photo: { type: "string", description: "A few words to find a photo with" }, pick: { type: "number" }, motif: { type: "string" }, color: { type: "string" }, draw: { type: "string", description: "A scene to draw, in detail" }, change: { type: "string", description: "What to change about the cover picture there now" }, reset: { type: "boolean" } }, ["course_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      if (a.reset === true) { await op(ctx, c.id, { op: "setCover", cover: null }); return `“${c.title}” has its automatic cover again.`; }
      if (typeof a.photo === "string" && a.photo.trim()) {
        const { words, items } = await photosFor(a.photo);
        if (!items.length) throw new ToolError("No open photos found for those words: try other words, or a paper scene (motif).");
        const i = Math.max(0, Math.min(items.length - 1, Math.round(Number(a.pick) || 0)));
        const it = items[i];
        await op(ctx, c.id, { op: "setCover", cover: { image: it.image, credit: it.credit } });
        return `The cover of “${c.title}” is now a photo: “${it.title ?? words.join(" ")}” (${it.credit ?? "open licence"}), photo ${i} of ${items.length} found for “${words.join(" ")}” (pick another by number to change it).`;
      }
      const change = typeof a.change === "string" ? a.change.trim().slice(0, 600) : "";
      if (change || (typeof a.draw === "string" && a.draw.trim())) {
        if (change && !c.cover?.image) throw new ToolError("This cover isn't a picture to change: give draw (the whole scene), photo, or motif and color.");
        const made = await (change ? drawPicture(ctx.user, change, { wide: true, from: c.cover!.image }) : drawCover(c, ctx.user, String(a.draw).trim().slice(0, 600)))
          .catch((e) => { throw new ToolError(e instanceof CoverError ? e.message : "The cover couldn't be drawn. Try again."); });
        await op(ctx, c.id, { op: "setCover", cover: { image: made.url, credit: made.by } });
        return change ? `The cover of “${c.title}” was drawn again with this changed: ${change} (${made.by}).` : `The cover of “${c.title}” is now a drawn picture (${made.by}).`;
      }
      if (!isMotif(a.motif) && !isCoverColor(a.color)) throw new ToolError("Give photo (search words), draw, change, or motif and color, or reset: true");
      const now = c.cover?.image ? {} : c.cover ?? {};
      await op(ctx, c.id, { op: "setCover", cover: { motif: isMotif(a.motif) ? a.motif : now.motif, color: isCoverColor(a.color) ? a.color : now.color, seed: Math.floor(Math.random() * 1000) } });
      return `The cover of “${c.title}” is now a paper scene${isMotif(a.motif) ? ` (${a.motif})` : ""}${isCoverColor(a.color) ? ` in ${a.color}` : ""}.`;
    },
  },

  {
    name: "set_card_picture", title: "Change a card's picture", annotations: { ...change, title: "Change a card's picture" },
    description: "Put a picture on a card (its tile on the map, and the top of the card): an open photo found with a few search words (photo: \"camera on a windowsill\"; pick: which of the photos found, from 0), the address of a picture on the web (url, https), or one drawn with the teacher's Google key (draw: what to draw, in detail, for a style or a look photos won't have). To change the picture already there (\"make it blue\", \"add a moon\"), give change: what to change; the same picture is drawn again with only that different. reset: true takes it off (the card's usual tile).",
    inputSchema: obj({ ...COURSE_ID, card_id: { type: "string" }, photo: { type: "string", description: "A few words to find a photo with" }, pick: { type: "number" }, url: { type: "string" }, draw: { type: "string", description: "A picture to draw, in detail" }, change: { type: "string", description: "What to change about the picture already on the card" }, reset: { type: "boolean" } }, ["course_id", "card_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const { l, m } = cardFor(c, a.card_id);
      let image: string | undefined, said: string;
      if (a.reset === true) { image = undefined; said = `“${m.title}” has its usual tile again.`; }
      else if (typeof a.url === "string" && /^https:\/\/[^\s"'<>]+$/i.test(a.url.trim())) { image = a.url.trim().slice(0, 2000); said = `“${m.title}” now has that picture.`; }
      else if (typeof a.photo === "string" && a.photo.trim()) {
        const { words, items } = await photosFor(a.photo);
        if (!items.length) throw new ToolError("No open photos found for those words: try other words, or give a picture's url.");
        const i = Math.max(0, Math.min(items.length - 1, Math.round(Number(a.pick) || 0)));
        image = items[i].image;
        said = `“${m.title}” now has a photo: “${items[i].title ?? words.join(" ")}” (${items[i].credit ?? "open licence"}), ${i} of ${items.length} found for “${words.join(" ")}” (pick another by number).`;
      } else if ((typeof a.change === "string" && a.change.trim()) || (typeof a.draw === "string" && a.draw.trim())) {
        const change = typeof a.change === "string" ? a.change.trim().slice(0, 600) : "";
        if (change && !m.look?.image) throw new ToolError("This card has no picture of its own to change: give draw (the whole picture) or photo instead.");
        const made = await drawPicture(ctx.user, change || `${String(a.draw).trim().slice(0, 800)}. A picture for a card called “${m.title}”. No words, letters or numbers anywhere in the picture.`, change ? { from: m.look!.image } : {})
          .catch((e) => { throw new ToolError(e instanceof CoverError ? e.message : "The picture couldn't be drawn. Try again."); });
        image = made.url;
        said = change ? `The picture on “${m.title}” was drawn again with this changed: ${change} (${made.by}).` : `“${m.title}” now has a drawn picture (${made.by}).`;
      } else throw new ToolError("Give photo (search words), url, draw, change, or reset: true.");
      const look = { ...(m.look ?? {}), image };
      if (!image) delete look.pos;
      const next: Module = { ...m, look: Object.values(look).some((v) => v !== undefined) ? look : undefined };
      await saveLesson(ctx, c, { ...l, modules: l.modules.map((x) => (x.id === m.id ? next : x)) }, l);
      return said;
    },
  },

  // ——— Voice and video ———
  {
    name: "make_narration", title: "Make narration", annotations: { ...add, openWorldHint: true, title: "Make narration" },
    description: "Read text aloud with a natural voice and put the recording on a card (students play it there). Uses the teacher's own AI key: Gemini or ChatGPT (Claude can't make speech). Leave text out to read the card's own text. Costs a little on the teacher's key.",
    inputSchema: obj({ ...COURSE_ID, card_id: { type: "string" }, text: { type: "string", description: "What to say (up to about 4,000 characters)" }, voice: { type: "string", description: "Gemini: Kore, Puck, Charon, Aoede, Fenrir… ChatGPT: nova, alloy, shimmer, echo, onyx…" }, name: { type: "string", description: "The recording's name on the card" } }, ["course_id", "card_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const { l, m } = cardFor(c, a.card_id);
      const text = (typeof a.text === "string" && a.text.trim() ? a.text : plain(`${m.title}. ${m.body ?? ""}`)).slice(0, 4000);
      if (text.length < 3) throw new ToolError("Nothing to read: give text, or put text on the card first");
      const sound = await speak(ctx, text, typeof a.voice === "string" ? a.voice : undefined);
      const att = await keepBytes(sound.bytes, sound.mime, typeof a.name === "string" && a.name.trim() ? a.name.trim() : "Narration", ctx);
      const now = lessonOf(db().courses[c.id]!, l.id).l;
      await saveLesson(ctx, c, { ...now, modules: now.modules.map((x) => (x.id === m.id ? { ...x, attachments: [...(x.attachments ?? []), { ...att, transcript: text }] } : x)) }, now);
      return `Put “${att.name}” (${Math.round(sound.bytes.length / 1024)} KB, by ${sound.by}) on “${m.title}”. ${link(ctx, c, l.id)}`;
    },
  },
  {
    name: "find_videos", title: "Find videos", annotations: { ...ro, openWorldHint: true, title: "Find videos" },
    description: "Search YouTube for videos (Safe Search on): title, channel, link, and its length when known (\"3:41\"). Then put one on a card with update_card (link, and clip for just a part) or a list with videos.",
    inputSchema: obj({ query: { type: "string" } }, ["query"]),
    async run(a) {
      const yt = getConnector("youtube");
      if (!yt) throw new ToolError("Video search isn't set up on this Questhand. You can still put any video link on a card with update_card or add_cards.");
      const r = await yt.invoke("search", { q: str(a.query, "query", 200) }, {});
      return cap(JSON.stringify(r).slice(0, 6000));
    },
  },
  {
    name: "make_video", title: "Make a video", annotations: { ...add, openWorldHint: true, title: "Make a video" },
    description: "Generate a short video clip from a description (Google Veo, with the teacher's own Gemini key) and put it on a card. It costs real money on the teacher's key (Google charges per second of video), so first call without confirm to see what will happen, tell the teacher, and only call with confirmed: true once they agree. It takes a minute or two: check with check_video.",
    inputSchema: obj({ ...COURSE_ID, card_id: { type: "string" }, prompt: { type: "string", description: "What the clip shows, in detail" }, confirmed: { type: "boolean", description: "after the teacher's yes" } }, ["course_id", "card_id", "prompt"]),
    // It spends the teacher's money: always their yes first (a Do it), whatever an assistant may do on its own.
    asks: (a) => ({ about: `make a short video (Google Veo) for a card`, text: `About 8 seconds of video, showing: ${String(a.prompt ?? "").slice(0, 300)}. Google charges your key per second of video, often a few dollars a clip.` }),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const { m } = cardFor(c, a.card_id);
      const ai = aiOf(ctx.user);
      const g = ctx.user.ai?.saved?.gemini;
      const key = ai?.provider === "gemini" ? ai.key : g ? openKey(g.key) : null;
      if (!key) throw new ToolError("Making video needs a Gemini key (Google Veo). Connect one in Settings → AI.");
      const model = await veoModel(key);
      if (!model) throw new ToolError("Your Google key doesn't offer a video model (Veo). Check your Google AI Studio plan; until then, put an existing video on the card with a link.");
      const prompt = str(a.prompt, "prompt", 2000);
      if (a.confirmed !== true) return `Ready to make an ~8-second clip with ${model.replace("models/", "")} for “${m.title}”. Google charges your key per second of video (often a few dollars a clip). Ask the teacher; call again with confirmed: true to start.`;
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/${model}:predictLongRunning`, {
        method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" }, signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({ instances: [{ prompt }], parameters: { aspectRatio: "16:9" } }),
      }).catch(() => null);
      const j = r?.ok ? ((await r.json()) as { name?: string }) : null;
      if (!j?.name) throw new ToolError(`Google didn't start the video${r ? ` (${r.status}: ${(await r.text().catch(() => "")).slice(0, 160)})` : ""}.`);
      const id = `v${Date.now().toString(36)}`;
      jobs.set(id, { user: ctx.user.id, course: c.id, card: m.id, op: j.name, key, at: Date.now(), title: m.title });
      return `Started (job ${id}). It takes a minute or two: call check_video with job_id ${id}.`;
    },
  },
  {
    name: "check_video", title: "Check a video", annotations: { ...add, openWorldHint: true, title: "Check a video" },
    description: "See whether a video from make_video is ready; when it is, it's saved and put on its card.",
    inputSchema: obj({ job_id: { type: "string" } }, ["job_id"]),
    async run(a, ctx) {
      const job = jobs.get(String(a.job_id));
      if (!job || job.user !== ctx.user.id) throw new ToolError("No video job with that id (they're kept until the server restarts).");
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/${job.op}`, { headers: { "x-goog-api-key": job.key }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
      const j = r?.ok ? ((await r.json()) as { done?: boolean; error?: { message?: string }; response?: { generateVideoResponse?: { generatedSamples?: { video?: { uri?: string } }[] } } }) : null;
      if (!j) throw new ToolError("Couldn't ask Google about the video. Try again in a moment.");
      if (j.error) { jobs.delete(String(a.job_id)); throw new ToolError(`Google couldn't make it: ${j.error.message ?? "unknown error"}`); }
      if (!j.done) return `Still being made (${Math.round((Date.now() - job.at) / 1000)}s so far). Check again in half a minute.`;
      const uri = j.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri;
      if (!uri) throw new ToolError("Google finished but sent no video (it may have been blocked by its safety rules).");
      const v = await fetch(uri, { headers: { "x-goog-api-key": job.key }, redirect: "follow", signal: AbortSignal.timeout(120_000) }).catch(() => null);
      if (!v?.ok) throw new ToolError("The video couldn't be downloaded from Google.");
      const att = await keepBytes(Buffer.from(await v.arrayBuffer()), "video/mp4", "Video", ctx);
      const c = courseFor(ctx, job.course, true);
      const { l } = cardFor(c, job.card);
      await saveLesson(ctx, c, { ...l, modules: l.modules.map((x) => (x.id === job.card ? { ...x, attachments: [...(x.attachments ?? []), att] } : x)) }, l);
      jobs.delete(String(a.job_id));
      return `The video is on “${job.title}”. ${link(ctx, c, l.id)}`;
    },
  },

  // ——— Tools on cards ———
  {
    name: "list_tools", title: "List card tools", annotations: { ...ro, title: "List card tools" },
    description: "The tools that can go on cards (the AI tutor, dictionary, Wikipedia, image search…): each one's id, actions, whether it's ready or needs setting up, and who uses it. Put them on cards with add_cards or update_card (tools: [{tool, action}]).",
    inputSchema: obj({}),
    async run(_a, ctx) {
      const aiReady = !!aiOf(ctx.user);
      return allConnectors().map((c) => {
        const d = describe(c, aiReady);
        return `- ${d.name} (tool ${c.id})${d.configured ? "" : " · needs setting up"}: ${clip(d.description, 120)}\n  actions: ${c.actions.map((x) => `${x.id} (“${x.title}”${x.teacherOnly ? ", teacher only" : ""})`).join(", ")}`;
      }).join("\n");
    },
  },
  {
    name: "test_tool", title: "Try a card tool", annotations: { ...ro, openWorldHint: true, title: "Try a card tool" },
    description: "Run a tool on a card the way it will run for students (or as a demo student, to see exactly what they get), and show the result or the error. The AI tutor's actions use the teacher's AI key.",
    inputSchema: obj({ ...COURSE_ID, card_id: { type: "string" }, tool: { type: "string" }, action: { type: "string" }, input: { type: "object", description: "The action's inputs, e.g. {\"question\": \"…\"}" }, as_demo_student: { type: "string", description: "A demo student's id" } }, ["course_id", "card_id", "tool", "action"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id);
      const { l, m } = cardFor(c, a.card_id);
      if (a.as_demo_student) demoOf(c, a.as_demo_student);
      const req = actAs(new Request(`${ctx.origin}/api/connectors/invoke`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ courseId: c.id, lessonId: l.id, moduleId: m.id, connector: a.tool, action: a.action, input: a.input ?? {}, ...(a.as_demo_student ? { studentId: a.as_demo_student } : {}) }) }), ctx.user.id);
      const res = await invokePOST(req);
      const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok || j.ok === false) return `It didn’t work${a.as_demo_student ? " for the demo student" : ""} (${res.status}): ${String(j.error ?? JSON.stringify(j)).slice(0, 400)}`;
      return cap(`It works. The result:\n${JSON.stringify(j.result ?? j, null, 1).slice(0, 6000)}`);
    },
  },
  {
    name: "ai_status", title: "AI status", annotations: { ...ro, title: "AI status" },
    description: "The teacher's own AI setup (Settings → AI; for AI feedback, the AI tutor, narration, looking at work): which service and model writes (or Auto), the models picked for voice, videos, recordings and pictures, each saved service's status (ready, no credit, a bad key), and their assistants (which gives AI feedback unless a card names one). Never a key.",
    inputSchema: obj({}),
    async run(_a, ctx) {
      const ai = ctx.user.ai;
      // (Only names and states: a key, or any part of one, never leaves here.)
      const helpers = (ctx.user.assistants ?? []).map((x, i) => `${x.name}${i === 0 ? " (gives AI feedback unless a card names another)" : ""}`);
      const who = helpers.length ? `\nAssistants: ${helpers.join(", ")}.` : "";
      if (!ai) return `No AI key connected. AI feedback, the AI tutor and narration need one: the teacher adds it in Settings → AI.${who}`;
      const saved = Object.entries(ai.saved ?? {}).map(([p, v]) => `${p}${v?.model ? ` (${v.model})` : ""}: ${v?.status?.state ?? "saved"}${v?.status?.message ? ` — ${v.status.message}` : ""}`);
      const picks = Object.entries(ai.picks ?? {}).map(([job, v]) => `${job}: ${v?.provider} ${v?.model}`);
      return `Writing (AI feedback, the tutor): ${ai.auto ? `Auto (now ${ai.provider}, ${ai.model})` : `${ai.provider}, ${ai.model}`}${ai.thinking ? `, thinking ${ai.thinking}` : ""}.\nPicked by hand: ${picks.join("; ") || "nothing (Auto for voice, videos, recordings and pictures)"}${ai.videoThinking ? `; video thinking ${ai.videoThinking}` : ""}.\nSaved services: ${saved.join("; ") || "—"}.${who}`;
    },
  },

  // ——— Testing with demo students ———
  {
    name: "demo_students", title: "Demo students", annotations: { ...add, title: "Demo students" },
    description: "The course's demo students (test students, never real ones): turn them on (Demo Student A and B) or add one with a name. Then act_as_demo, student_view and demo_walkthrough use them.",
    inputSchema: obj({ ...COURSE_ID, add: { type: "string", description: "Add a demo student with this name" } }, ["course_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      if (typeof a.add === "string" && a.add.trim()) await op(ctx, c.id, { op: "addDemoStudent", name: a.add.trim() });
      else if (!c.students.some((s) => s.demo)) await op(ctx, c.id, { op: "setDemoStudents", on: true });
      const demos = db().courses[c.id]!.students.filter((s) => s.demo);
      return demos.map((s) => `- ${s.name} (student ${s.id})`).join("\n");
    },
  },
  {
    name: "act_as_demo", title: "Act as a demo student", annotations: { ...add, title: "Act as a demo student" },
    description: "Do a card as a demo student, the way a student would: answer a quiz or poll (pick: the option's index), hand in (text), post to a discussion (text), or finish a card. Shows what happened, including cards their answer dealt.",
    inputSchema: obj({ ...COURSE_ID, student_id: { type: "string" }, card_id: { type: "string" }, pick: { type: "integer", description: "Poll: which option (from 0)" }, wrong: { type: "boolean", description: "Quiz: answer wrong on purpose (to try a low score's path)" }, text: { type: "string", description: "What to hand in or post" }, include_ai: { type: "boolean", description: "Allow handing in a card with AI feedback (uses the teacher's AI key)" } }, ["course_id", "student_id", "card_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const st = demoOf(c, a.student_id);
      const { m } = cardFor(c, a.card_id);
      const before = await asStudent(ctx, c, st.id);
      const seen = new Set(before.course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((x) => x.id))));
      if (!seen.has(m.id)) return `${st.name} doesn't have “${m.title}” on their board (it's dealt by an answer they haven't given, or it's only for some students).`;
      const did = await doCard(ctx, c, st.id, m, { pick: Number.isInteger(a.pick) ? Number(a.pick) : undefined, text: typeof a.text === "string" ? a.text : undefined, ai: a.include_ai === true, wrong: a.wrong === true });
      const after = await asStudent(ctx, c, st.id);
      const fresh = after.course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).filter((x) => !seen.has(x.id));
      const p = after.progress?.[st.id]?.[m.id];
      return `${st.name} on “${m.title}”: ${did}. Now: ${p?.status ?? "todo"}${p?.score !== undefined ? `, score ${p.score}` : ""}.${fresh.length ? `\nNew cards dealt to them: ${fresh.map((x) => x.title).join(", ")}` : ""}`;
    },
  },
  {
    name: "student_view", title: "See what a student sees", annotations: { ...ro, title: "See what a student sees" },
    description: "A student's board as they see it: the lessons and cards they have now (dealt cards included only once dealt), and where they are on each.",
    inputSchema: obj({ ...COURSE_ID, student_id: { type: "string" } }, ["course_id", "student_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id);
      if (!c.students.some((s) => s.id === a.student_id)) throw new ToolError("No student with that id.");
      const s = await asStudent(ctx, c, String(a.student_id));
      const prog = s.progress?.[String(a.student_id)] ?? {};
      const out = [`What ${studentName(c, String(a.student_id))} sees:`];
      for (const w of s.course.weeks) {
        out.push(`## ${w.title}`);
        for (const l of w.lessons) {
          out.push(`### ${l.title}${l.date ? ` · ${l.date}` : ""}`);
          for (const m of l.modules) out.push(`- [${cardOut(m).kind}] ${m.title} · ${prog[m.id]?.status ?? "todo"}${m.optional ? " · optional" : ""}${(m as Module & { dealtFor?: boolean }).dealtFor ? " · dealt to them" : ""}`);
        }
      }
      return cap(out.join("\n"));
    },
  },
  {
    name: "check_course", title: "Check a course", annotations: { ...ro, openWorldHint: true, title: "Check a course" },
    description: "Look over a whole course for problems before students meet them. Broken: placeholders left in (“add the link”), video cards with no video, quiz questions without right answers, card trees that point nowhere, meetings without a time or link, AI feedback with no AI key, tools not set up, empty lessons, dates out of order, and (check_links) links and videos that don't open. Weaker: a final project or wrap-up that isn't last, the same question asked twice, titles that say nothing (“Short answer”) or repeat, short answers that accept too much, quizzes that only check terms, and (check_links) videos over 12 minutes with no clip. Run it after every round of changes, and again after moving weeks or lessons.",
    inputSchema: obj({ ...COURSE_ID, check_links: { type: "boolean", description: "Also open every link (slower)" } }, ["course_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id);
      const owner = c.ownerId ? db().users[c.ownerId] : undefined;
      const all = lessonsOf(c);
      const ids = new Set(all.flatMap((x) => x.l.modules.map((m) => m.id)));
      const enabled = new Set(c.enabledConnectors ?? []);
      const found: string[] = [];
      const at = (w: { title: string }, l: { title: string }, m?: Module) => `${w.title} › ${l.title}${m ? ` › “${m.title}” (${m.id})` : ""}`;
      let lastDate = "", lastTitle = "";
      const links: { where: string; url: string }[] = [];
      for (const { w, l } of all) {
        if (!l.modules.length) found.push(`${at(w, l)}: the lesson has no cards`);
        if (l.date) { if (lastDate && l.date < lastDate) found.push(`${at(w, l)}: its date (${l.date}) comes before the lesson before it (${lastDate})`); else if (l.date === lastDate) found.push(`${at(w, l)}: on the same day (${l.date}) as the lesson before it, “${lastTitle}”: two lessons that day (set_dates, or move its cards into that lesson)`); lastDate = l.date; lastTitle = l.title; }
        for (const m of l.modules) {
          const where = at(w, l, m);
          const k = kindOf(m);
          { const ph = placeholderIn(m.body ?? ""); if (ph) found.push(`${where}: placeholder text left in (“${ph}”)`); }
          const hasVideo = (m.attachments ?? []).some((x) => x.kind === "video" || (x.kind === "link" && /youtu|vimeo|loom|\.mp4/.test(x.url))) || !!m.playlist?.length;
          if (/^video\b/i.test(m.title) && !hasVideo) found.push(`${where}: a video card with no video on it`);
          for (const q of m.questions ?? []) {
            if (k === "choice" && !m.poll && !q.poll && q.kind !== "order" && q.kind !== "open" && (q.kind === "short" ? !q.accept?.length : q.kind === "multi" ? !q.answerSet?.length : q.answer === undefined)) found.push(`${where}: the question “${clip(q.text, 60)}” has no right answer marked, so it isn’t graded`);
            for (const n of (q.next ?? []).flat()) if (n && !ids.has(n)) found.push(`${where}: an option deals a card that no longer exists`);
          }
          for (const b of m.bands ?? []) if (b.next && !ids.has(b.next)) found.push(`${where}: a score band deals a card that no longer exists`);
          const meet = (m.attachments ?? []).find((x) => x.kind === "link" && meetingOf(x.url));
          if (meet && !m.dueTime) found.push(`${where}: a meeting link with no time set`);
          if (/session|meeting|zoom/i.test(m.title) && !meet && !(m.attachments ?? []).length) found.push(`${where}: looks like a meeting, but has no meeting link`);
          if (m.aiFeedback && !owner?.ai) found.push(`${where}: AI feedback is on, but no AI key is connected (students won't get it)`);
          for (const t of m.tools ?? []) {
            const con = getConnector(t.connector);
            if (!con) found.push(`${where}: a tool that no longer exists (${t.connector})`);
            else if (!describe(con, !!owner?.ai).configured) found.push(`${where}: the ${con.name} tool needs setting up before it works`);
            else if (!enabled.has(t.connector)) found.push(`${where}: the ${con.name} tool isn't turned on for the course (adding it with add_cards or update_card turns it on)`);
          }
          // The text promises a link or a time on the card (as the CaPS templates do), and it isn't there yet.
          const hasLink = (m.attachments ?? []).some((x) => x.kind === "link" || x.kind === "video");
          // (Video cards and meetings already have their own line for a missing link.)
          const ownLine = /^video\b/i.test(m.title) || /session|meeting|zoom/i.test(m.title);
          if (!ownLine && /(link is on this card|linked on this card|video on this card|Join button on this card)/i.test(m.body ?? "") && !hasLink) found.push(`${where}: its text says the link is on the card, but there's no link yet`);
          if (/at the time on this card/i.test(m.body ?? "") && !m.dueTime) found.push(`${where}: its text points to a time on the card, but no time is set (Access → meeting time, or update_card due_time)`);
          if (k === "content" && !m.body?.trim() && !(m.attachments ?? []).length && !m.playlist?.length) found.push(`${where}: an empty card (no text, link or file)`);
          if (m.wall?.replies && c.students.filter((s) => !s.demo).length && m.wall.replies > c.students.filter((s) => !s.demo).length - 1) found.push(`${where}: asks for ${m.wall.replies} replies, but the class is too small for that`);
          for (const x of m.attachments ?? []) if (x.kind === "link") links.push({ where, url: x.url });
          for (const v of m.playlist ?? []) links.push({ where: `${where} (video “${v.title}”)`, url: v.url });
        }
      }
      // ——— Quality, not just breakage ———
      const lastWeek = c.weeks[c.weeks.length - 1];
      for (const { w, l } of all) {
        if (w === lastWeek) continue;
        const later = c.weeks.slice(c.weeks.indexOf(w) + 1).filter((x) => x.lessons.some((y) => y.modules.length));
        if (!later.length || later.some((x) => CAPSTONE.test(x.title) || x.lessons.some((y) => CAPSTONE.test(y.title) || y.modules.some((z) => CAPSTONE.test(z.title))))) continue;
        const after = `${later.map((x) => x.title).join(", ")} still come${later.length === 1 ? "s" : ""} after it (move it, or the weeks, so it's last)`;
        // A whole wrap-up lesson is one finding; otherwise each final card.
        if (CAPSTONE.test(l.title) || CAPSTONE.test(w.title)) found.push(`${at(w, l)}: the course's last stretch, but ${after}`);
        else for (const m of l.modules) if (CAPSTONE.test(m.title)) found.push(`${at(w, l, m)}: a final piece of the course, but ${after}`);
      }
      const titles = new Map<string, string[]>();
      for (const { w, l } of all) {
        const seenHere = new Map<string, number>();
        for (const m of l.modules) {
          if (GENERIC.test(m.title.trim())) (titles.get(m.title.trim()) ?? titles.set(m.title.trim(), []).get(m.title.trim())!).push(`${w.title}`);
          seenHere.set(m.title.trim().toLowerCase(), (seenHere.get(m.title.trim().toLowerCase()) ?? 0) + 1);
        }
        for (const [t, n] of seenHere) if (n > 1) found.push(`${at(w, l)}: ${n} cards are called “${t}” in this one lesson`);
        // The same question asked twice in a lesson (often after adding one later).
        const qs = l.modules.flatMap((m) => (m.poll ? [] : (m.questions ?? []).filter((q) => !q.poll).map((q) => ({ m, q }))));
        for (let i = 0; i < qs.length; i++) for (let j = i + 1; j < qs.length; j++) if (sameQuestion(qs[i].q.text, qs[j].q.text)) found.push(`${at(w, l)}: “${clip(qs[i].q.text, 60)}” (in “${qs[i].m.title}”) and “${clip(qs[j].q.text, 60)}” (in “${qs[j].m.title}”) ask the same thing`);
        for (const { m, q } of qs) if (q.kind === "short") {
          const loose = (q.accept ?? []).filter((x) => LOOSE.has(x.trim().toLowerCase()) || (x.trim().length <= 2 && !/^\d+$/.test(x.trim())));
          if (loose.length) found.push(`${at(w, l, m)}: the short answer accepts “${loose.join("”, “")}”, which would count many wrong answers as right`);
        }
        // A quiz (or card group of quiz cards) whose questions all ask for a term: it checks words, not understanding.
        for (const g of l.modules.filter((m) => m.type === "group" || (m.type === "practice" && !m.poll && (m.questions?.length ?? 0) > 1))) {
          const inner = g.type === "group" ? l.modules.filter((x) => g.members?.includes(x.id)) : [g];
          const asked = inner.flatMap((x) => (x.poll ? [] : (x.questions ?? []).filter((q) => !q.poll)));
          if (asked.length >= 2 && asked.filter((q) => TERM_ONLY.test(q.text) || q.kind === "short").length === asked.length) found.push(`${at(w, l, g)}: every question asks for a term or a fact; add one that has students apply the idea (judge an example, spot the problem, choose what to do)`);
        }
      }
      // Near-identical questions in different lessons (meaning-level repeats: list_questions, for the AI to compare).
      const everyQ = all.flatMap(({ w, l }) => l.modules.flatMap((m) => (m.poll ? [] : (m.questions ?? []).filter((q) => !q.poll).map((q) => ({ w, l, m, q })))));
      for (let i = 0; i < everyQ.length; i++) for (let j = i + 1; j < everyQ.length; j++) {
        const x = everyQ[i], y = everyQ[j];
        if (x.l !== y.l && sameQuestion(x.q.text, y.q.text)) found.push(`“${clip(x.q.text, 60)}” (${x.w.title}) and “${clip(y.q.text, 60)}” (${y.w.title}) ask nearly the same thing: fine as planned review, otherwise change one`);
      }
      if (everyQ.length > 4) found.push(`(Questions that ask the same idea in other words can't be spotted by matching words: read them side by side with list_questions.)`);
      for (const [t, where] of titles) if (where.length > 1) found.push(`Several cards are called “${t}” (${where.join(", ")}): give each a title that says what it checks or asks`);
      else found.push(`${where[0]}: a card called just “${t}”: a title that says what it's about helps students`);
      if (a.check_links) {
        const results = await Promise.all(links.slice(0, 60).map(async (x) => ({ ...x, bad: await linkOk(x.url) })));
        for (const r of results) if (r.bad) found.push(`${r.where}: the link ${r.url} ${r.bad}`);
        // A long video with no clip: most of a self-paced lesson spent watching.
        const vids = all.flatMap(({ w, l }) => l.modules.flatMap((m) => (m.attachments ?? []).filter((x) => x.kind === "link" && /youtu/.test(x.url) && x.start === undefined && x.end === undefined).map((x) => ({ where: at(w, l, m), url: x.url }))));
        const lens = await Promise.all(vids.slice(0, 30).map(async (v) => ({ ...v, secs: await youtubeSeconds(v.url) })));
        for (const v of lens) if (v.secs && v.secs > 12 * 60) found.push(`${v.where}: the video is ${Math.round(v.secs / 60)} minutes long; clip the part that matters (update_card clip: {start, end}) or say which minutes to watch`);
        if (links.length > 60) found.push(`(Only the first 60 of ${links.length} links were opened.)`);
      }
      if (!found.length) return `No problems found in ${all.length} lessons${a.check_links ? ` (${links.length} links opened)` : ""}.`;
      // The same problem on many cards (a template's placeholders, say) reads as one line with examples.
      const byWhat = new Map<string, string[]>();
      const loose: string[] = [];
      for (const f of found) {
        const m = f.match(/^(.+?\(m-[\w]+\)): (.+)$/);
        if (m) (byWhat.get(m[2]) ?? byWhat.set(m[2], []).get(m[2])!).push(m[1]); else loose.push(f);
      }
      const lines = [...loose];
      for (const [what, where] of byWhat) {
        if (where.length <= 3) lines.push(...where.map((x) => `${x}: ${what}`));
        else lines.push(`${where.length} cards: ${what}. For example ${where.slice(0, 4).map((x) => x.replace(/^.* › /, "")).join("; ")}${where.length > 4 ? "; …" : ""}`);
      }
      return cap(`${found.length} thing${found.length === 1 ? "" : "s"} to look at:\n${lines.map((x) => `- ${x}`).join("\n")}`);
    },
  },
  {
    name: "list_questions", title: "List every question", annotations: { ...ro, title: "List every question" },
    description: "Every quiz question in the course, week by week (with its card and kind), on one page: read them side by side to spot two that ask the same idea in different words, a week that only checks terms, or a gap in what's checked.",
    inputSchema: obj(COURSE_ID, ["course_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id);
      const out: string[] = [];
      for (const w of c.weeks) {
        const qs = w.lessons.flatMap((l) => l.modules.flatMap((m) => (m.poll ? [] : (m.questions ?? []).map((q) => `- [${q.kind ?? "choice"}] ${clip(q.text, 160)} (“${m.title}”, card ${m.id})`))));
        if (qs.length) out.push(`## ${w.title}`, ...qs);
      }
      return out.length ? cap(out.join("\n")) : "This course has no quiz questions.";
    },
  },
  {
    name: "demo_walkthrough", title: "Walk through as a demo student", annotations: { ...add, title: "Walk through as a demo student" },
    description: "A demo student goes through the course (or some lessons) card by card, as a student would: reads, answers quizzes right, votes in polls (option pick), hands in, posts. It reports what worked, what failed, and which cards their answers dealt. Cards with AI feedback are skipped unless include_ai_cards (they'd use the teacher's AI key). Run it with different picks to try each path of a card tree, and with quiz_answers wrong (another demo student) to try what a low score deals.",
    inputSchema: obj({ ...COURSE_ID, student_id: { type: "string", description: "A demo student (demo_students makes them)" }, lesson_ids: { type: "array", items: { type: "string" } }, pick: { type: "integer", description: "Which option to vote for in polls (from 0; default 0)" }, quiz_answers: { type: "string", enum: ["right", "wrong"], description: "Answer quizzes right (default) or wrong, to try what a low score deals" }, include_ai_cards: { type: "boolean" } }, ["course_id", "student_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const st = demoOf(c, a.student_id);
      const want = Array.isArray(a.lesson_ids) && a.lesson_ids.length ? new Set(a.lesson_ids.map(String)) : null;
      const out: string[] = [];
      let fails = 0, done = 0, already = 0;
      const tried = new Set<string>();
      // A few passes: answers deal new cards, which the next pass picks up.
      for (let pass = 0; pass < 4; pass++) {
        const view = await asStudent(ctx, c, st.id);
        const prog = view.progress?.[st.id] ?? {};
        let any = false;
        for (const w of view.course.weeks) for (const l of w.lessons) {
          if (want && !want.has(l.id)) continue;
          for (const m of l.modules) {
            if (tried.has(m.id)) continue;
            // Done before this walk: on their board, nothing to do.
            if (prog[m.id]?.status === "done") { tried.add(m.id); already++; continue; }
            tried.add(m.id);
            any = true;
            try {
              const did = await doCard(ctx, c, st.id, m, { pick: Number(a.pick) || 0, ai: a.include_ai_cards === true, wrong: a.quiz_answers === "wrong" });
              if (!did.startsWith("skipped") && !did.startsWith("a group")) done++;
              out.push(`✓ ${w.title} › ${m.title}: ${did}${pass ? " (dealt by an earlier answer)" : ""}`);
            } catch (e) {
              fails++;
              out.push(`✗ ${w.title} › ${m.title}: ${e instanceof ToolError ? e.message : "failed"}`);
            }
          }
        }
        if (!any) break;
      }
      const seen = new Set(tried);
      const never = lessonsOf(c).filter((x) => !want || want.has(x.l.id)).flatMap((x) => x.l.modules.filter((m) => !seen.has(m.id) && m.type !== "group").map((m) => m.title));
      return cap(`${st.name} went through ${done} cards${fails ? `, ${fails} failed` : ", none failed"}${already ? ` (${already} they’d already done; use a new demo student for a fresh run)` : ""}.\n${out.join("\n")}${never.length ? `\n\nNot on their board (dealt by other answers, or only for some students): ${never.slice(0, 40).join(", ")}${never.length > 40 ? "…" : ""}` : ""}`);
    },
  },
];
