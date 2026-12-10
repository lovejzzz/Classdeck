// Make it a card, on the card: what a Google file turned into (from /api/google-convert) put into the card being
// edited, and taken out again when the switch goes off. Pure: the editor applies the patch, and Deck puts the cards
// next to it (in a bundle) or takes them away.
import { GOOGLE_NAME, googleEmbed } from "./media";
import { asKind, kindOf, newCard } from "./kinds";
import { isAsked } from "./grading";
import { cleanGroups, mapSlot } from "./branching";
import type { Attachment, Lesson, MadeFrom, Module, Question } from "./types";

export type Reply = {
  kind: string; title: string; body: string; images: Pick<Attachment, "kind" | "url" | "name">[]; questions?: Question[]; start?: string;
  cards?: { title: string; body: string; images: Pick<Attachment, "kind" | "url" | "name">[]; videos: string[]; notes?: string; questions?: Question[] }[];
  notes?: string; videos?: string[]; lost: string[];
};

const rid = (p: string) => `${p}${Math.random().toString(36).slice(2, 9)}`;
const join = (a: string | undefined, b: string) => (a?.trim() ? `${a.replace(/\s+$/, "")}\n\n${b}` : b);
const blankTitle = (t: string) => !t.trim() || /^New .* card$/.test(t.trim());
const asAtt = (x: Pick<Attachment, "kind" | "url" | "name">): Attachment => ({ id: rid("a-"), kind: x.kind, url: x.url, ...(x.name ? { name: x.name } : {}) });
const videoAtt = (url: string): Attachment => ({ id: rid("a-"), kind: "link", url, name: "Video" });

/** A card of what a Form's section or a slide holds. */
function cardOf(c: NonNullable<Reply["cards"]>[number]): Module {
  const qs = c.questions ?? [];
  const base = newCard(qs.length ? "choice" : "content", c.title);
  return {
    ...base, title: c.title, body: c.body, attachments: [...c.images.map(asAtt), ...c.videos.map(videoAtt)],
    ...(qs.length ? { questions: qs, showAt: "end" as const } : {}),
    ...(c.notes ? { speakerNotes: c.notes } : {}),
  };
}

/**
 * The card with a Google file's parts put in, and the cards to put next to it. A part the card's kind can't take (a
 * Form's questions on a Page, a sheet to fill in on a Choices card) becomes a card of its own beside it.
 */
export function applyConverted(m: Module, att: Attachment, r: Reply): { card: Module; add: Module[]; name: string } {
  const name = att.name?.trim() || r.title || GOOGLE_NAME[googleEmbed(att.url)?.kind ?? "doc"];
  const k = kindOf(m);
  const entry: MadeFrom = { att: att.id, at: Date.now(), ...(r.lost.length ? { lost: r.lost } : {}) };
  const add: Module[] = [];
  let card: Module = { ...m };
  const wants: "choice" | "answer" | null = r.questions?.length ? "choice" : r.start ? "answer" : null;
  const fits = !wants || k === wants || k === "content" || (wants === "answer" && k === "worksheet");
  if (!fits) {
    // Its own card, beside this one.
    add.push(cardOf({ title: name, body: r.body, images: r.images, videos: r.videos ?? [], notes: r.notes, questions: r.questions }));
    if (r.start) add[0] = { ...asKind(add[0], "answer"), start: r.start };
  } else {
    if (wants && k !== wants && !(wants === "answer" && k === "worksheet")) {
      entry.kindWas = k;
      card = asKind(card, wants);
      // (A Choices card starts with one blank question: the Form's take its place.)
      if (wants === "choice") card.questions = (card.questions ?? []).filter(isAsked);
    }
    if (r.body.trim()) { card.body = join(card.body, r.body); entry.body = r.body; }
    if (r.questions?.length) {
      card.questions = [...(card.questions ?? []).filter(isAsked), ...r.questions];
      entry.questions = r.questions.map((q) => q.id);
      // As a Form is: answered, then handed in all together.
      card.showAt = "end";
    }
    if (r.start) { card.start = join(card.start, r.start); entry.start = r.start; }
    if (r.notes) { card.speakerNotes = join(card.speakerNotes, r.notes); entry.notes = r.notes; }
    const files = [...r.images.map(asAtt), ...(r.videos ?? []).map(videoAtt)];
    if (files.length) {
      const list = card.attachments ?? [], at = list.findIndex((a) => a.id === att.id);
      card.attachments = [...list.slice(0, at + 1), ...files, ...list.slice(at + 1)];
      entry.files = files.map((f) => f.id);
    }
    if (blankTitle(card.title)) card.title = name;
  }
  for (const c of r.cards ?? []) add.push(cardOf(c));
  if (add.length) entry.cards = add.map((c) => c.id);
  card.madeFrom = [...(card.madeFrom ?? []).filter((x) => x.att !== att.id), entry];
  return { card, add, name };
}

/** The card back as it was before this file was made into it (what's been changed since stays), and the cards to take away. */
export function undoConverted(m: Module, attId: string): { card: Module; remove: string[]; kept: boolean } {
  const e = m.madeFrom?.find((x) => x.att === attId);
  if (!e) return { card: m, remove: [], kept: false };
  let card: Module = { ...m, madeFrom: m.madeFrom!.filter((x) => x !== e) };
  if (!card.madeFrom!.length) card.madeFrom = undefined;
  let kept = false;
  const cut = (text: string | undefined, part: string | undefined) => {
    if (!part || !text) return text;
    const i = text.lastIndexOf(part);
    if (i < 0) { kept = true; return text; }
    return (text.slice(0, i).replace(/\s+$/, "") + text.slice(i + part.length)).trim() || "";
  };
  card.body = cut(card.body, e.body) ?? "";
  if (e.start !== undefined) card.start = cut(card.start, e.start) || undefined;
  if (e.notes) card.speakerNotes = cut(card.speakerNotes, e.notes) || undefined;
  if (e.questions) card.questions = (card.questions ?? []).filter((q) => !e.questions!.includes(q.id));
  if (e.files) card.attachments = (card.attachments ?? []).filter((a) => !e.files!.includes(a.id));
  // Back to the kind it was, when nothing of the new kind's is left.
  if (e.kindWas && e.kindWas !== kindOf(card)) {
    const empty = kindOf(card) === "choice" ? !(card.questions ?? []).some(isAsked) : !card.start?.trim();
    if (empty) { card = asKind(card, e.kindWas as Parameters<typeof asKind>[1]); if (e.questions) card.showAt = undefined; }
  }
  return { card, remove: e.cards ?? [], kept };
}

/**
 * The lesson with a converted card put in (`card`), the cards it made next to it (in a bundle with it, or in the bundle
 * it's in already: an answer that dealt the card then deals the bundle), and the cards it had made taken away (`remove`).
 * Used by the editor (components/teacher/Deck.tsx) and Olive's make_it_a_card alike.
 */
export function placeAround(l: Lesson, cardId: string, add: Module[], remove: string[] = [], name = "Bundle", card?: Module): Lesson {
  let mods = l.modules.map((m) => (card && m.id === cardId ? card : m)).filter((m) => !remove.includes(m.id)).map((m) => (m.type === "group" && m.members?.some((x) => remove.includes(x)) ? { ...m, members: m.members.filter((x) => !remove.includes(x)) } : m));
  if (add.length) {
    const at = mods.findIndex((m) => m.id === cardId);
    mods = [...mods.slice(0, at + 1), ...add, ...mods.slice(at + 1)];
    const ids = add.map((m) => m.id);
    const parent = mods.find((g) => g.type === "group" && g.members?.includes(cardId));
    if (parent) mods = mods.map((g) => (g === parent ? { ...g, members: g.members!.flatMap((x) => (x === cardId ? [x, ...ids] : [x])) } : g));
    else {
      const g: Module = { ...newCard("content", name), type: "group", kind: "group", suit: "question", members: [cardId, ...ids], title: name };
      const to = (x: string) => (x === cardId ? g.id : x);
      mods = mods.map((m) => ({ ...m, ...(m.questions?.some((q) => q.next) ? { questions: m.questions.map((q) => (q.next ? { ...q, next: q.next.map((slot) => mapSlot(slot, to)) } : q)) } : {}) }));
      const i = mods.findIndex((m) => m.id === cardId);
      mods = [...mods.slice(0, i), g, ...mods.slice(i)];
    }
  }
  const next = structuredClone({ ...l, modules: mods });
  cleanGroups([{ lessons: [next] }]);
  return next;
}
