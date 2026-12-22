import zlib from "zlib";
import { uid } from "./profile";
import type { Module, ModuleType, Week } from "./types";

// Turning a course plan document into weeks of cards.
// 1. Read the document into an outline: headings (with levels) and paragraphs.
// 2. Find the weeks (headings like "Week 3 …", "Unit 2", "Module 4"), and inside each week,
//    the sections. A section of "Short title. Description." paragraphs becomes one card per
//    paragraph; any other section becomes one card.
// The AI path (when a key is set) does the same job with more judgment; this one needs nothing.

export interface Line { level: number; text: string; bullet?: boolean; /** A bullet's nesting: 0 at the left, 1 one step in… */ depth?: number }

// —— reading files ——

/** What a zip may unpack to, in all: a small file that unpacks to gigabytes (a "zip bomb") stops here, with this said. */
export const UNZIP_MAX = 64 * 1024 * 1024;
const TOO_BIG = "That file unpacks to far more than a course plan would. Save it again (or as .txt) and try once more.";

/**
 * The files inside a .zip (a .docx is one), by name. Handles stored and deflated entries. Only the files `only` wants
 * are unpacked (all of them when it's not given), and never more than `max` bytes in all.
 */
export function unzip(buf: Buffer, { only, max = UNZIP_MAX }: { only?: (name: string) => boolean; max?: number } = {}): Map<string, Buffer> {
  let left = max;
  const out = new Map<string, Buffer>();
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Not a zip file");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && buf.readUInt32LE(p) === 0x02014b50; n++) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    if (only && !only(name)) { p += 46 + nameLen + extraLen + commentLen; continue; }
    let file: Buffer | undefined;
    if (method === 0) file = raw;
    else if (method === 8) {
      try { file = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, left) }); }
      catch (e) { if (e instanceof RangeError || (e as { code?: string }).code === "ERR_BUFFER_TOO_LARGE") throw new Error(TOO_BIG); throw e; }
    }
    if (file) {
      left -= file.length;
      if (left < 0) throw new Error(TOO_BIG);
      out.set(name, file);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

const xmlText = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/**
 * A document's paragraphs (<w:p …>…</w:p>), found by a plain scan from start to end: never a pattern that can go back
 * over the document again and again (a small file made of unclosed paragraphs held the whole server up for seconds).
 */
function paragraphs(xml: string): string[] {
  const out: string[] = [];
  let i = 0;
  while ((i = xml.indexOf("<w:p", i)) !== -1) {
    const c = xml[i + 4];
    if (c !== " " && c !== ">") { i += 4; continue; } // <w:pPr>, <w:pStyle …>: not a paragraph
    const end = xml.indexOf("</w:p>", i);
    if (end === -1) break;
    out.push(xml.slice(i, end + 6));
    i = end + 6;
  }
  return out;
}

/** Text without the tags in it (a "<" that no ">" follows is text), in one pass, however many "<" there are. */
function untagged(s: string): string {
  let out = "", i = 0;
  for (let lt = s.indexOf("<"); lt !== -1; lt = s.indexOf("<", i)) {
    const gt = s.indexOf(">", lt);
    if (gt === -1) break;
    out += s.slice(i, lt);
    i = gt + 1;
  }
  return out + s.slice(i);
}

/** A paragraph's words: what's in its <w:t> runs, in order (a plain scan too). */
function runsText(p: string): string {
  let out = "", i = 0;
  while ((i = p.indexOf("<w:t", i)) !== -1) {
    const c = p[i + 4];
    const open = p.indexOf(">", i);
    if (open === -1) break;
    if (c !== " " && c !== ">" && c !== "/") { i = open + 1; continue; } // <w:tab/>, <w:tbl>…: not a run of text
    if (p[open - 1] === "/") { i = open + 1; continue; } // <w:t/>: empty
    const close = p.indexOf("</w:t>", open);
    if (close === -1) break;
    out += untagged(p.slice(open + 1, close));
    i = close + 6;
  }
  return out;
}

function docxOutline(buf: Buffer): Line[] {
  // (Only its body is unpacked, and no more than a plan could be.)
  const doc = unzip(buf, { only: (n) => n === "word/document.xml", max: 24 * 1024 * 1024 }).get("word/document.xml");
  if (!doc) throw new Error("This .docx has no document body");
  const xml = doc.toString("utf8");
  const lines: Line[] = [];
  for (const p of paragraphs(xml)) {
    const text = xmlText(runsText(p)).replace(/\s+/g, " ").trim();
    if (!text) continue;
    const style = p.match(/<w:pStyle w:val="([^"]+)"/)?.[1] ?? "";
    const h = style.match(/^Heading(\d)$/i);
    const level = h ? Number(h[1]) : /^Title$/i.test(style) ? 0.5 : 0;
    const ilvl = Number(p.match(/<w:ilvl w:val="(\d+)"/)?.[1] ?? 0);
    lines.push({ level, text, bullet: p.includes("<w:numPr>") || undefined, ...(ilvl ? { depth: ilvl } : {}) });
  }
  return lines;
}

function textOutline(text: string, markdown: boolean): Line[] {
  const lines: Line[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) lines.push({ level: 0, text: para.join(" ").trim() });
    para = [];
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const indent = (raw.match(/^[ \t]*/)?.[0] ?? "").replace(/\t/g, "    ").length;
    if (!line) { flush(); continue; }
    const md = markdown && line.match(/^(#{1,4})\s+(.*)$/);
    const bullet = line.match(/^([-*•]|\d+[.)])\s+(.*)$/);
    if (md) { flush(); lines.push({ level: md[1].length, text: md[2].replace(/[*_`]/g, "").trim() }); }
    else if (!markdown && WEEK.test(line) && line.length < 90) { flush(); lines.push({ level: 1, text: line }); }
    else if (bullet) { flush(); lines.push({ level: 0, text: bullet[2].replace(/[*_`]/g, ""), bullet: true, ...(indent >= 2 ? { depth: Math.min(3, Math.floor(indent / 2)) } : {}) }); }
    else {
      para.push(line.replace(/[*_`]/g, ""));
      // A line that ends a sentence ends its paragraph: many plans put one activity per line.
      if (/[.!?]["”’)]?$/.test(line)) flush();
    }
  }
  flush();
  return lines;
}

export function readOutline(buf: Buffer, filename: string): Line[] {
  const ext = filename.toLowerCase().split(".").pop();
  if (ext === "docx") return docxOutline(buf);
  if (ext === "md" || ext === "markdown") return textOutline(buf.toString("utf8"), true);
  if (ext === "txt") return textOutline(buf.toString("utf8"), false);
  throw new Error("Use a .docx, .md, or .txt file");
}

// —— outline → weeks ——

const WEEK = /^(week|unit|module|session|lesson|topic|day)\s*(\d+)\b[\s:.\-–—]*(.*)$/i;
// Sections that are notes for teachers, not something students do.
const SKIP = /\b(personali[sz]ed|teacher notes?|facilitator|implementation|sources?|references?|based on|rationale|for teachers?)\b/i;

/** The card a part of a lesson plan becomes. "rating": a poll on how confident the student feels; "peer": peer review in groups. */
function guessType(title: string, body: string): ModuleType | "rating" | "peer" {
  const t = `${title} ${body.slice(0, 160)}`.toLowerCase();
  if (/self[- ]?(assess|check|rat)|starting point|rate yourself/.test(t)) return "rating";
  if (/collab studio|studio session|group session|peer review session|round[- ]robin/.test(t)) return "peer";
  if (/reflect|commitment|journal|look back|revis/.test(title.toLowerCase())) return "submit";
  if (/\b(share|post|discuss)/.test(title.toLowerCase()) || /\bwall\b|discussion|share (your|with)|post (your|on|it)|giving good feedback|brainstorm/.test(t)) return "wall";
  if (/\bquiz\b|knowledge check|\btest\b/.test(t)) return "practice";
  if (/assignment|submit|hand in|final (presentation|project|paper)/.test(t)) return "submit";
  if (/practi[cs]e|record|rehears|try (again|it)|draft|write|outline|build/.test(t)) return "practice";
  if (/welcome|overview|introduction|read\b|course plan/.test(t)) return "read";
  return "read";
}

function card(title: string, body: string, forceType?: ModuleType): Module {
  const minutes = Number(body.match(/(\d{1,3})\s*(?:min|minutes)\b/i)?.[1]) || undefined;
  const type = forceType ?? guessType(title, body);
  // A peer-review session (what Collab Studio was) is a Page discussed in groups: each student posts their work and gives
  // structured feedback to two groupmates.
  if (type === "peer") return {
    id: uid("m-"), type: "submit", kind: "answer", title: title.replace(/[.:]\s*$/, "").slice(0, 90), body: body.trim().slice(0, 4000),
    audience: { kind: "all" }, tools: [],
    minutes: minutes && minutes <= 180 ? minutes : undefined,
    peers: "comment", peersNow: true, peersIn: "group", peerReplies: 2, peerPrompts: true,
  };
  // A self-check is a poll: how confident do they feel?
  if (type === "rating") return {
    id: uid("m-"), type: "practice", kind: "choice", poll: true, title: title.replace(/[.:]\s*$/, "").slice(0, 90), body: body.trim().slice(0, 4000),
    audience: { kind: "all" }, tools: [],
    minutes: minutes && minutes <= 180 ? minutes : undefined,
    questions: [{ id: uid("q-"), text: "How confident do you feel about this?", options: ["Not yet", "Getting there", "Confident", "Could teach it"] }],
  };
  return {
    id: uid("m-"), type, title: title.replace(/[.:]\s*$/, "").slice(0, 90), body: body.trim().slice(0, 4000),
    audience: { kind: "all" }, tools: [],
    minutes: minutes && minutes <= 180 ? minutes : undefined,
    submitTo: type === "practice" || type === "submit" ? "personal" : undefined,
  };
}

/** "Short title. The rest…" → [title, rest]. */
function titled(text: string): [string, string] | null {
  const m = text.match(/^([^.!?]{3,70}?)[.!?:]\s+(.+)$/);
  if (!m || m[1].split(/\s+/).length > 9) return null;
  return [m[1], m[2]];
}

// "Read: …", "Video: …", "Quiz: …": a plan's activity lines, each one card. The word before the colon says which kind.
const LABEL = /^([A-Za-z][A-Za-z /&-]{1,24}?)\s*[:–—]\s+(.+)$/;
const ASK = /^(quiz|quick check|knowledge check|check|question|questions|test|poll|vote|exit ticket)$/i;
const WATCH = /^(video|watch|clip|film|listen|podcast|audio)$/i;
const READ = /^(read|reading|notes|intro|introduction|overview|explain|explanation|key idea|learn|background|demo|demonstration)$/i;
const TALK = /^(discussion|discuss|forum|debate|share|class board|think[- ]pair[- ]share|reply)$/i;
const MAKE = /^(lab report|report|essay|write|writing|assignment|project|homework|practical|lab|experiment|worksheet|task|activity|exercise|practice|draft|presentation|reflection|reflect|journal|investigation|research|make|build|design|create)$/i;
const URL_IN = /https?:\/\/[^\s)>\]]+/;
const RIGHT = /\s*(\((?:correct|right|answer)\)|\[(?:x|correct)\]|✓|✔|\*)\s*$/i;
const short = (t: string) => t.replace(/[.:]\s*$/, "").trim();

/** One activity line (and the lines indented under it) as a card, or null when it isn't one. */
function activity(text: string, kids: string[]): Module | null {
  const m = text.match(LABEL);
  if (!m) return null;
  const label = m[1].trim(), rest = m[2].trim();
  const url = rest.match(URL_IN)?.[0];
  const words = rest.replace(URL_IN, "").replace(/\s+/g, " ").trim();
  const t = titled(words);
  const name = (fallback: string) => short(t ? t[0] : words.length && words.length <= 70 ? words : fallback).slice(0, 90);
  const base = { id: uid("m-"), audience: { kind: "all" as const }, tools: [] as Module["tools"] };
  if (ASK.test(label)) {
    const opts = kids.map((k) => k.replace(RIGHT, "").trim()).filter(Boolean).slice(0, 8);
    const answer = kids.findIndex((k) => RIGHT.test(k));
    const poll = /^(poll|vote)$/i.test(label) || (opts.length > 0 && answer < 0);
    if (opts.length >= 2) return {
      ...base, type: "practice", kind: "choice", ...(poll ? { poll: true } : {}), title: label[0].toUpperCase() + label.slice(1).toLowerCase(), body: "",
      questions: [{ id: uid("q-"), text: words.slice(0, 400), options: opts, ...(answer >= 0 && !poll ? { answer } : {}) }],
    } as Module;
    // A question without options: students write the answer.
    return { ...base, type: "submit", kind: "answer", title: name(label), body: words.slice(0, 4000), submitTo: "personal" } as Module;
  }
  const body = [t ? t[1] : words, ...kids.map((k) => `• ${k}`)].filter(Boolean).join("\n\n").slice(0, 4000);
  const atts = url ? [{ id: uid("a-"), kind: "link" as const, url }] : undefined;
  if (WATCH.test(label)) return { ...base, type: "read", title: name(label[0].toUpperCase() + label.slice(1).toLowerCase()), body: t ? body : kids.map((k) => `• ${k}`).join("\n\n"), ...(atts ? { attachments: atts } : {}) } as Module;
  if (READ.test(label)) return { ...base, type: "read", title: name(label), body, ...(atts ? { attachments: atts } : {}) } as Module;
  if (TALK.test(label)) return { ...base, type: "wall", title: name(label), body, ...(atts ? { attachments: atts } : {}) } as Module;
  if (MAKE.test(label)) return { ...base, type: "submit", kind: "answer", title: t ? short(t[0]).slice(0, 90) : label[0].toUpperCase() + label.slice(1), body: t ? body : [words, ...kids.map((k) => `• ${k}`)].join("\n\n").slice(0, 4000), submitTo: "personal", ...(atts ? { attachments: atts } : {}) } as Module;
  return null;
}

/** The cards in one lesson's lines (paragraphs, bullets and sub-headings), and its goal. */
function lessonCards(body: Line[], fallbackTitle: string): { goal?: string; modules: Module[] } {
  const firstHead = body.findIndex((l) => l.level > 0);
  const intro = body.slice(0, firstHead < 0 ? body.length : firstHead);
  // The goal is the opening sentence, never an activity line.
  const goal = intro.find((l) => !l.bullet && !LABEL.test(l.text))?.text.slice(0, 240);
  const modules: Module[] = [];
  const sections: { title: string; paras: Line[] }[] = [{ title: fallbackTitle, paras: intro.filter((l) => l.text.slice(0, 240) !== goal) }];
  for (const l of body.slice(firstHead < 0 ? body.length : firstHead)) {
    if (l.level > 0) sections.push({ title: l.text, paras: [] });
    else sections[sections.length - 1].paras.push(l);
  }
  for (const [si, s] of sections.entries()) {
    if (SKIP.test(s.title) || !s.paras.length) continue;
    // Activity lines first: each top line with the lines indented under it.
    const groups: { text: string; kids: string[] }[] = [];
    for (const p of s.paras) {
      if (p.bullet && (p.depth ?? 0) > 0 && groups.length) groups[groups.length - 1].kids.push(p.text);
      else groups.push({ text: p.text, kids: [] });
    }
    const acts = groups.map((g) => activity(g.text, g.kids));
    if (acts.some(Boolean) && acts.filter(Boolean).length >= Math.ceil(groups.length * 0.5)) {
      // The lines that aren't activities go with the card before them (or the first one).
      groups.forEach((g, i) => {
        const a = acts[i];
        if (a) modules.push(a);
        else { const to = modules[modules.length - 1] ?? acts.find(Boolean); if (to) to.body = [to.body, g.text, ...g.kids.map((k) => `• ${k}`)].filter(Boolean).join("\n\n").slice(0, 4000); }
      });
      continue;
    }
    // Words before the first sub-heading describe the lesson; with no sub-headings they are its card.
    if (si === 0 && sections.length > 1 && !s.paras.some((p) => p.bullet)) continue;
    const split = s.paras.map((p) => titled(p.text));
    // A list of "Title. Description." items: one card each.
    if (s.paras.length >= 2 && split.filter(Boolean).length >= Math.ceil(s.paras.length * 0.6)) {
      s.paras.forEach((p, i) => {
        const t = split[i];
        modules.push(t ? card(t[0], t[1]) : card(p.text.slice(0, 60), p.text));
      });
    } else if (/criteria|completion|done when|assessment/i.test(s.title)) {
      // Completion criteria belong on the cards, not as a card of their own.
      const text = s.paras.map((p) => p.text).join(" ");
      modules.forEach((mod) => { mod.criteria ??= text.slice(0, 300); });
    } else {
      const text = s.paras.map((p) => (p.bullet ? `${"  ".repeat(p.depth ?? 0)}• ${p.text}` : p.text)).join("\n\n");
      modules.push(card(s.title, text));
    }
  }
  return { goal, modules };
}

export function outlineToWeeks(lines: Line[]): Week[] {
  const named = (l: Line) => l.level > 0 && l.level < 5 && WEEK.test(l.text);
  // Weeks are the shallowest "Week 1 / Unit 2 / Lesson 3…" headings; the same kind of heading deeper in is a lesson.
  const weekLevel = Math.min(...lines.filter(named).map((l) => l.level), 9);
  const starts = lines.map((l, i) => (named(l) && l.level === weekLevel ? i : -1)).filter((i) => i >= 0);
  // No "Week N" headings: treat each top-level heading as a week.
  const top = Math.min(...lines.filter((l) => l.level >= 1).map((l) => l.level), 9);
  const weekIdx = starts.length ? starts : lines.map((l, i) => (l.level === top ? i : -1)).filter((i) => i >= 0);
  if (!weekIdx.length) weekIdx.push(-1);

  return weekIdx.map((at0, w) => {
    let at = at0;
    // No headings at all: a short opening line (the document's own title) names its lesson and card.
    const named0 = at < 0 && lines[0] && !lines[0].bullet && lines[0].text.length <= 80 && lines.length > 1 && !LABEL.test(lines[0].text);
    if (named0) at = 0;
    const head = at >= 0 ? lines[at] : { level: 0, text: "Week 1" };
    const level = head.level || 1;
    let end = weekIdx[w + 1] ?? lines.length;
    for (let i = at + 1; i < end; i++) if (lines[i].level > 0 && lines[i].level <= level) { end = i; break; }
    const body = lines.slice(at + 1, end);
    const m = head.text.match(WEEK);
    const weekTitle = m ? `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}` : `Week ${w + 1}`;
    const weekName = (m ? m[3] : head.text).trim() || weekTitle;

    // Lessons: the "Lesson 2 / Session 3 / Day 1" headings inside the week, when it has them.
    const lessonLevel = Math.min(...body.filter(named).map((l) => l.level), 9);
    const lessonAt = body.map((l, i) => (named(l) && l.level === lessonLevel ? i : -1)).filter((i) => i >= 0);
    const parts = lessonAt.length
      ? [
          ...(lessonAt[0] > 0 && body.slice(0, lessonAt[0]).some((l) => l.bullet || l.level > 0) ? [{ title: weekName, lines: body.slice(0, lessonAt[0]) }] : []),
          ...lessonAt.map((li, k) => {
            const lm = body[li].text.match(WEEK);
            return { title: (lm?.[3] || body[li].text).trim(), lines: body.slice(li + 1, lessonAt[k + 1] ?? body.length) };
          }),
        ]
      : [{ title: weekName, lines: body }];
    const lessons = parts.map((part) => {
      const { goal, modules } = lessonCards(part.lines, part.title);
      return { id: uid("l-"), title: part.title.slice(0, 90), ...(goal ? { goal } : {}), modules, branches: {} };
    }).filter((l) => l.modules.length || l.goal);
    return { id: uid("w-"), title: lessonAt.length && weekName !== weekTitle ? `${weekTitle} · ${weekName}`.slice(0, 60) : weekTitle, lessons };
  }).filter((w) => w.lessons.some((l) => l.modules.length));
}

// —— the AI path ——

export const IMPORT_PROMPT = `You turn a teacher's course plan into weeks of lessons of activity cards for a learning platform.
Return only JSON, no prose, in this shape:
{"weeks":[{"title":"Week 1 · topic","lessons":[{"title":"…","goal":"one sentence","cards":[{"type":"read|practice|submit|quiz|reflect|wall|selfcheck|studio","title":"short title","body":"what students read or do, in second person","link":"https://… (a video or page the plan names, else leave out)","questions":[{"text":"…","options":["…","…"],"answer":0}],"minutes":10,"criteria":"what counts as done"}]}]}]}
Rules:
- One entry per week or unit in the plan, in order; inside it, one lesson per lesson, session or day the plan names (a week with none is one lesson). Keep the plan's own wording where it's student-facing.
- Cards are what students do, one card per activity, in the plan's order. Leave out notes meant only for teachers (rationale, implementation, sources).
- "wall" is a class discussion, "studio" a small-group feedback session (each student posts their work and gives structured feedback to two groupmates), "selfcheck" a skills self-rating, "reflect" a private reflection, "submit" work students make and hand in.
- "quiz" only when the plan has actual questions: put them in "questions" with their options, and "answer" as the index of the right option when the plan marks one (leave it out for a poll). A question with no options is a "submit" card.
- Keep each body under 120 words. link, questions, minutes and criteria are optional.`;

type AiCard = { type?: string; title?: string; body?: string; link?: string; questions?: { text?: string; options?: unknown[]; answer?: number }[]; minutes?: number; criteria?: string };
type AiLesson = { title?: string; goal?: string; cards?: AiCard[] };

/** Validate what the AI returned and turn it into weeks. Anything malformed is dropped. */
export function weeksFromAI(raw: string): Week[] {
  const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  const data = JSON.parse(json) as { weeks?: ({ title?: string; lessonTitle?: string; goal?: string; cards?: AiCard[]; lessons?: AiLesson[] })[] };
  const types = new Set(["read", "explore", "practice", "submit", "quiz", "reflect", "wall", "selfcheck", "studio"]);
  const cardOf = (c: AiCard): Module => {
    const qs = (c.questions ?? []).map((q) => ({ text: String(q.text ?? "").slice(0, 400), options: (q.options ?? []).map((o) => String(o).slice(0, 200)).filter(Boolean).slice(0, 8), answer: q.answer })).filter((q) => q.text && q.options.length >= 2).slice(0, 10);
    const link = typeof c.link === "string" && /^https?:\/\/\S+$/.test(c.link) ? c.link : undefined;
    let m: Module;
    if (qs.length) {
      const poll = qs.every((q) => !Number.isInteger(q.answer) || q.answer! < 0 || q.answer! >= q.options.length);
      m = { id: uid("m-"), type: "practice", kind: "choice", ...(poll ? { poll: true } : {}), title: String(c.title).slice(0, 90), body: String(c.body ?? "").slice(0, 4000), audience: { kind: "all" }, tools: [],
        questions: qs.map((q) => ({ id: uid("q-"), text: q.text, options: q.options, ...(!poll && Number.isInteger(q.answer) && q.answer! >= 0 && q.answer! < q.options.length ? { answer: q.answer } : {}) })) } as Module;
    } else {
      // A "quiz" without questions would be empty; make it practice instead.
      const type = (types.has(String(c.type)) && c.type !== "quiz" ? c.type : "practice") as ModuleType;
      m = card(String(c.title), String(c.body ?? ""), type);
    }
    if (link) m.attachments = [{ id: uid("a-"), kind: "link", url: link }];
    if (Number(c.minutes) > 0 && Number(c.minutes) <= 180) m.minutes = Math.round(Number(c.minutes));
    if (c.criteria) m.criteria = String(c.criteria).slice(0, 300);
    return m;
  };
  return (data.weeks ?? []).slice(0, 30).map((w, i) => {
    const lessons: AiLesson[] = w.lessons?.length ? w.lessons : [{ title: w.lessonTitle ?? w.title, goal: w.goal, cards: w.cards }];
    return {
      id: uid("w-"),
      title: String(w.title ?? `Week ${i + 1}`).slice(0, 60),
      lessons: lessons.slice(0, 12).map((l, k) => ({
        id: uid("l-"),
        title: String(l.title ?? `Lesson ${k + 1}`).slice(0, 90),
        goal: l.goal ? String(l.goal).slice(0, 240) : undefined,
        branches: {},
        modules: (l.cards ?? []).slice(0, 20).filter((c) => c.title).map(cardOf),
      })).filter((l) => l.modules.length),
    };
  }).filter((w) => w.lessons.length);
}
