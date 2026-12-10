// Cleaning a card that comes from outside the server (a save from the page, an imported file): only known kinds of
// attachment at safe addresses, a look from the list, a form with known parts, and the card's kind put right.
import { cleanTypes } from "./cardtype";
import { fold } from "./cardmodel";
import { withKind } from "./kinds";
import { uid } from "./profile";
import { ALL_CARD_COLORS } from "./ui";
import { CARD_ICONS } from "./cards";
import { cleanPeerParts } from "./peerparts";
import { safeUrl } from "./uploads";
import { cardModel, cardPiece } from "./cardshow";
import type { ActivityForm, Attachment, FormPart, Module } from "./types";

export function cleanAttachment(a: Attachment): Attachment | null {
  if (!a || typeof a.url !== "string" || !safeUrl(a.url)) return null;
  const kinds = ["image", "video", "audio", "file", "link"];
  if (!kinds.includes(a.kind)) return null;
  const sec = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.round(Number(v)) : undefined);
  return {
    id: a.id || uid("w-"), kind: a.kind, url: a.url, name: String(a.name ?? "").slice(0, 120) || undefined, size: Number(a.size) || undefined,
    start: sec(a.start), end: sec(a.end), credit: a.credit ? String(a.credit).slice(0, 200) : undefined,
    transcript: a.transcript && (a.kind === "audio" || a.kind === "video") ? String(a.transcript).slice(0, 20000) : undefined,
    duration: Number(a.duration) > 0 && Number(a.duration) < 36000 ? Math.round(Number(a.duration)) : undefined,
    fps: a.kind === "video" && Number(a.fps) > 1 ? Math.min(10, Math.round(Number(a.fps))) : undefined,
    each: a.kind === "link" && a.each === true ? true : undefined,
    access: a.kind === "link" && (a.access === "edit" || a.access === "view" || a.access === "signin") ? a.access : undefined,
  };
}

export const FORM_PARTS: FormPart[] = ["feedback", "next", "levels", "score", "links", "status"];

export function cleanForm(f: ActivityForm | undefined): ActivityForm | undefined {
  if (!f || typeof f !== "object") return undefined;
  // Blank questions are kept while the teacher is still typing; filling in skips them.
  const questions = (Array.isArray(f.questions) ? f.questions : []).slice(0, 12).map((q) => {
    const options = Array.isArray(q?.options) ? q.options.map((o) => String(o).slice(0, 80)).slice(0, 8) : [];
    return { id: String(q?.id || uid("fq-")).slice(0, 40), text: String(q?.text ?? "").slice(0, 200), ...(options.length ? { options } : {}) };
  });
  const student = f.by === "student";
  // A student form can ask them to rate themselves and add links; the rest are the teacher's to give.
  const parts = FORM_PARTS.filter((x) => Array.isArray(f.parts) && f.parts.includes(x) && (!student || x === "levels" || x === "links"));
  const max = Number(f.max);
  return {
    title: String(f.title ?? "").slice(0, 80), ...(student ? { by: "student" as const, finish: !!f.finish || undefined } : {}),
    parts, max: !student && max > 0 ? Math.min(1000, max) : undefined, questions: questions.length ? questions : undefined,
  };
}

/** A card as it may be stored: its kind settled, and every part it carries cleaned. */
export function cleanCard(raw: Module): Module {
  const m = withKind(fold(raw));
  if (m.playlist) m.playlist = m.playlist.filter((x) => typeof x.url === "string" && /^https:\/\//.test(x.url)).slice(0, 60);
  m.attachments = (m.attachments ?? []).map(cleanAttachment).filter((a): a is Attachment => !!a).slice(0, 12);
  // Something to try, live: only what can be drawn safely (a bad one is left off, quietly: this runs on imports too).
  if (m.piece !== undefined) m.piece = cardPiece(m.piece);
  if (m.model !== undefined) m.model = cardModel(m.model);
  if (m.piece) m.model = undefined;
  // The card's own look: a colour from the list, and a picture at a safe address.
  if (m.look) {
    const color = ALL_CARD_COLORS.some((c) => c.id === m.look!.color) ? m.look.color : undefined;
    const image = typeof m.look.image === "string" && safeUrl(m.look.image) ? m.look.image.slice(0, 2000) : undefined;
    const p = m.look.pos, num = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? Math.round(Math.max(0, Math.min(100, v)) * 10) / 10 : undefined;
    const pos = p && typeof p === "object" && num(p.x) !== undefined && num(p.y) !== undefined && !(num(p.x) === 50 && num(p.y) === 50) ? { x: num(p.x)!, y: num(p.y)! } : undefined;
    const label = typeof m.look.label === "string" && m.look.label.trim() ? m.look.label.replace(/\s+/g, " ").trim().slice(0, 40) : undefined;
    const icon = CARD_ICONS.some(([id]) => id === m.look!.icon) ? m.look.icon : undefined;
    const type = cleanTypes(m.look.type);
    m.look = color || image || pos || label || icon || type ? { color, image, ...(pos ? { pos } : {}), ...(label ? { label } : {}), ...(icon ? { icon } : {}), ...(type ? { type } : {}) } : undefined;
  }
  // Who gets it: every card has one (a card saved without it made every student's page fail to open).
  if (!m.audience || typeof m.audience !== "object" || !["all", "branch", "student"].includes(m.audience.kind)) m.audience = { kind: "all" };
  if (!Array.isArray(m.tools)) m.tools = [];
  // Olive v0.2 (S5): its statements' sources: words, and links only to https pages.
  if (m.sources !== undefined) {
    const t = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined);
    m.sources = Array.isArray(m.sources) ? m.sources.filter((x) => x && typeof x === "object" && t(x.claim, 400) && ["sourced", "looks_wrong", "unsourced"].includes(x.outcome)).slice(0, 20).map((x) => ({ claim: t(x.claim, 400)!, outcome: x.outcome, ...(t(x.title, 300) ? { title: t(x.title, 300) } : {}), ...(typeof x.link === "string" && /^https:\/\//.test(x.link) ? { link: x.link.slice(0, 600) } : {}), ...(t(x.quote, 600) ? { quote: t(x.quote, 600) } : {}), ...(t(x.instead, 400) ? { instead: t(x.instead, 400) } : {}) })) : undefined;
    if (!m.sources?.length) m.sources = undefined;
  }
  m.form = cleanForm(m.form);
  if (m.dueTime !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(m.dueTime))) m.dueTime = undefined;
  if (!m.due) m.dueTime = undefined;
  m.aiFeedback = m.aiFeedback === true || undefined;
  m.aiAssistant = typeof m.aiAssistant === "string" && /^as-[0-9a-f]{10}$/.test(m.aiAssistant) ? m.aiAssistant : undefined;
  m.aiNote = typeof m.aiNote === "string" && m.aiNote.trim() ? m.aiNote.slice(0, 1000) : undefined;
  m.speakerNotes = typeof m.speakerNotes === "string" && m.speakerNotes.trim() ? m.speakerNotes.slice(0, 4000) : undefined;
  m.shelfFrom = typeof m.shelfFrom === "string" && m.shelfFrom.length < 60 ? m.shelfFrom : undefined;
  m.madeFrom = Array.isArray(m.madeFrom) ? m.madeFrom.filter((x) => x && typeof x.att === "string").slice(0, 10).map((x) => ({
    att: String(x.att).slice(0, 60), at: Number(x.at) || 0,
    ...(typeof x.body === "string" ? { body: x.body.slice(0, 60000) } : {}),
    ...(Array.isArray(x.questions) ? { questions: x.questions.map(String).slice(0, 200) } : {}),
    ...(Array.isArray(x.files) ? { files: x.files.map(String).slice(0, 60) } : {}),
    ...(typeof x.start === "string" ? { start: x.start.slice(0, 12000) } : {}),
    ...(typeof x.notes === "string" ? { notes: x.notes.slice(0, 4000) } : {}),
    ...(typeof x.kindWas === "string" ? { kindWas: x.kindWas.slice(0, 20) } : {}),
    ...(Array.isArray(x.cards) ? { cards: x.cards.map(String).slice(0, 60) } : {}),
    ...(Array.isArray(x.lost) ? { lost: x.lost.map((l) => String(l).slice(0, 120)).slice(0, 10) } : {}),
  })) : undefined;
  if (!m.madeFrom?.length) m.madeFrom = undefined;
  m.reviewers = Array.isArray(m.reviewers) ? [...new Set(m.reviewers.map((x) => String(x).trim().toLowerCase()).filter((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)))].slice(0, 20) : undefined;
  if (!m.reviewers?.length) m.reviewers = undefined;
  m.teacherFeedback = m.teacherFeedback === false ? false : undefined;
  // Grading: points out of a whole number from 1 to 1000, or a percentage; anything else is no grade.
  const gr = m.grade as { by?: unknown; out?: unknown } | undefined;
  m.grade = gr?.by === "percent" ? { by: "percent" } : gr?.by === "points" && Number.isFinite(Number(gr.out)) && Number(gr.out) >= 1 ? { by: "points", out: Math.min(1000, Math.round(Number(gr.out))) } : undefined;
  // How much of the course grade it counts for: a whole percentage from 1 to 100, or nothing.
  const wt = Math.round(Number((gr as { weight?: unknown } | undefined)?.weight));
  if (m.grade && wt >= 1 && wt <= 100) m.grade.weight = wt;
  m.peers = m.peers === "see" || m.peers === "comment" ? m.peers : undefined;
  m.peerReplies = m.peers === "comment" && Number(m.peerReplies) > 0 ? Math.min(10, Math.round(Number(m.peerReplies))) : undefined;
  m.peersNow = (m.peers === "comment" && m.peersNow === true) || undefined;
  m.peersIn = m.peers && (m.peersIn === "group" || m.peersIn === "some") ? m.peersIn : undefined;
  m.peersAll = (m.peers === "comment" && !m.peersIn && m.peersAll === true) || undefined;
  m.reviewOnly = undefined;
  m.peersBy = m.peersIn === "some" ? [...new Set((Array.isArray(m.peersBy) ? m.peersBy : []).map(String).filter((x) => x.length <= 80))].slice(0, 500) : undefined;
  m.peerPrompts = (m.peers === "comment" && m.peerPrompts === true) || undefined;
  m.peerParts = m.peers === "comment" ? cleanPeerParts(m.peerParts) : undefined;
  m.aiParts = cleanPeerParts(m.aiParts);
  if (m.writers !== "group" && m.writers !== "class") m.writers = undefined;
  if (m.start !== undefined) m.start = typeof m.start === "string" ? m.start.slice(0, 12000) : undefined;
  m.showAt = m.showAt === "end" && m.type === "practice" && !m.poll ? "end" : undefined;
  // An open question has no options, right answer or paths.
  // (An open question may say what sort of answer it takes; any question may be optional; a scale and a grid's rows
  // come from a Google Form. Only what's well formed stays.)
  const line = (x: unknown, n: number) => (typeof x === "string" && x.trim() ? x.slice(0, n) : undefined);
  m.questions = m.questions?.map((q) => {
    const optional = q.optional === true || undefined;
    if (q.kind === "open") return { id: q.id, kind: "open" as const, text: String(q.text ?? ""), options: [], input: ["date", "time", "number", "file"].includes(q.input as string) ? q.input : undefined, collect: q.collect === true || undefined, optional };
    const { scale, grid, input: _i, collect: _c, ...rest } = q;
    const sc = scale && typeof scale === "object" && (!q.kind || q.kind === "choice") ? { low: line(scale.low, 60), high: line(scale.high, 60) } : undefined;
    return { ...rest, optional, ...(sc ? { scale: sc } : {}), ...(line(grid, 200) && (!q.kind || q.kind === "choice" || q.kind === "multi") ? { grid: line(grid, 200) } : {}) };
  });
  m.optional = m.optional === true || undefined;
  if (m.suit !== undefined && !["learn", "do", "share"].includes(m.suit)) m.suit = undefined;
  // Its other versions (lib/versions.ts): each cleaned as a card, numbered apart from the one it holds.
  if (m.versions !== undefined) {
    const v = m.versions, int = (x: unknown) => (Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 9 ? (x as number) : 0);
    const at = int(v?.at);
    const seen = new Set([at]);
    const others = at && Array.isArray(v?.others) ? v.others.filter((o) => o && typeof o === "object" && int(o.n) && !seen.has(o.n) && seen.add(o.n)).slice(0, 4).map((o) => {
      const c: Record<string, unknown> = { ...cleanCard({ ...o, id: m.id, audience: m.audience, tools: Array.isArray(o.tools) ? o.tools : [], versions: undefined } as Module) };
      for (const k of ["id", "versions", "members", "fromBundle", "due", "dueTime", "audience", "collected", "personal"]) delete c[k];
      return { ...(c as Partial<Module>), n: o.n };
    }) : [];
    m.versions = others.length ? { at, picked: seen.has(int(v.picked)) ? int(v.picked) : at, others } : undefined;
  }
  return m;
}
