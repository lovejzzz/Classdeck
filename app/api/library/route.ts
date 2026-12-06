import { withKind } from "@/lib/kinds";
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { uid } from "@/lib/profile";
import { save, type SavedCard } from "@/lib/store";
import { TYPE_ORDER } from "@/lib/ui";
import { fold } from "@/lib/cardmodel";
import type { Module } from "@/lib/types";
import { mapSlot } from "@/lib/branching";

/** A teacher's own saved cards: the "custom" choices under each suit in New card, usable in any of their courses. */

const MAX_CARDS = 60;
const MAX_BYTES = 40_000;
const UNSAFE_KEY = /^(__proto__|constructor|prototype)$/;

export async function GET(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  return Response.json({ cards: t.cards ?? [] });
}

/** Keep a card's content; drop what only makes sense in the course it came from. */
function clean(m: Partial<Module>, inSet?: Set<string>): Module | null {
  if (!m || typeof m !== "object" || !TYPE_ORDER.includes(m.type as Module["type"])) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { audience, due, choice, picked, personal, dealtFor, collected, peersBy, ...rest } = m as Module;
  const keep = (id: string | null) => (id && inSet?.has(id) ? id : null);
  // A card tree's wiring is kept only between cards saved together.
  if (Array.isArray(rest.questions)) rest.questions = rest.questions.map((q) => (inSet && q.next ? { ...q, next: q.next.map((x) => mapSlot(x, keep)) } : (({ next: _n, ...o }) => o)(q))); // eslint-disable-line @typescript-eslint/no-unused-vars
  rest.bands = inSet && Array.isArray(rest.bands) ? rest.bands.map((b) => ({ ...b, next: keep(b.next) })) : undefined;
  rest.members = inSet && Array.isArray(rest.members) ? rest.members.filter((id) => inSet.has(id)) : undefined;
  return withKind(fold({ ...rest, id: inSet ? String(rest.id ?? "") : "", audience: { kind: "all" }, tools: Array.isArray(rest.tools) ? rest.tools : [], attachments: Array.isArray(rest.attachments) ? rest.attachments : [], title: String(rest.title ?? "").slice(0, 120), body: String(rest.body ?? "").slice(0, 8000) } as Module));
}

/** A set's cards, cleaned; or what's wrong with them. */
function cleanSet(given: Partial<Module>[]): Module[] | string {
  const ids = new Set(given.map((m) => String(m?.id ?? "")).filter(Boolean));
  // (Not cut short without a word: a set kept with some of its cards gone would have wires to nothing.)
  if (given.length > 60) return `That's ${given.length} cards: Saved cards keep up to 60 together. Save a lesson or a bundle at a time.`;
  const modules = given.map((m) => clean(m, ids));
  if (!modules.length || modules.some((m) => !m)) return "That didn’t look like a set of cards";
  if (JSON.stringify(modules).length > MAX_BYTES * 8) return "This is too big to save";
  return modules as Module[];
}

export async function POST(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  let body: { name?: unknown; module?: Partial<Module>; modules?: Partial<Module>[]; kind?: unknown; from?: { course?: unknown; title?: unknown } };
  try {
    body = JSON.parse(await request.text(), (k, v) => (UNSAFE_KEY.test(k) ? undefined : v));
  } catch {
    return Response.json({ ok: false, error: "That didn’t look like a card" }, { status: 400 });
  }
  const cards = (t.cards ??= []);
  if (cards.length >= MAX_CARDS) return Response.json({ ok: false, error: `You can keep up to ${MAX_CARDS} saved cards. Remove one first.` }, { status: 400 });
  let card: SavedCard;
  if (Array.isArray(body.modules)) {
    // A set: a whole lesson, or a card group with its cards.
    const modules = cleanSet(body.modules);
    if (typeof modules === "string") return Response.json({ ok: false, error: modules }, { status: 400 });
    const name = String(body.name ?? "").trim().slice(0, 60) || "Saved cards";
    const { id: _id, ...first } = modules[0]; // eslint-disable-line @typescript-eslint/no-unused-vars
    card = { id: uid("my-"), name, module: first, set: { kind: body.kind === "group" ? "group" : "lesson", modules }, at: Date.now() };
  } else {
    const m = clean(body.module ?? {});
    if (!m) return Response.json({ ok: false, error: "That didn’t look like a card" }, { status: 400 });
    const { id: _id, ...card0 } = m; // eslint-disable-line @typescript-eslint/no-unused-vars
    if (JSON.stringify(card0).length > MAX_BYTES) return Response.json({ ok: false, error: "This card is too big to save" }, { status: 400 });
    const name = String(body.name ?? card0.title ?? "").trim().slice(0, 60) || "My card";
    card = { id: uid("my-"), name, module: card0, at: Date.now() };
  }
  if (body.from && typeof body.from.course === "string" && typeof body.from.title === "string") card.from = { course: body.from.course.slice(0, 80), title: body.from.title.slice(0, 120) };
  cards.push(card);
  save();
  return Response.json({ ok: true, card });
}

/** Update a saved card with a newer version of it (the teacher changed a card they had collected and said to keep it). */
export async function PUT(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  let body: { id?: unknown; name?: unknown; module?: Partial<Module>; modules?: Partial<Module>[]; cards?: unknown; known?: unknown[] };
  try {
    body = JSON.parse(await request.text(), (k, v) => (UNSAFE_KEY.test(k) ? undefined : v));
  } catch {
    return Response.json({ ok: false, error: "That didn’t look like a card" }, { status: 400 });
  }
  // The whole list at once, as the Library has it: its undo, redo and history, deleting, grouping and editing there.
  if (Array.isArray(body.cards)) {
    const list = whole(body.cards);
    if (typeof list === "string") return Response.json({ ok: false, error: list }, { status: 400 });
    // Cards saved meanwhile somewhere the page didn't see (another tab, Olive): kept, after the page's own.
    const known = Array.isArray(body.known) ? new Set(body.known.map(String)) : null;
    if (known) for (const c of t.cards ?? []) if (!known.has(c.id) && !list.some((x) => x.id === c.id)) list.push(c);
    t.cards = list;
    save();
    return Response.json({ ok: true, cards: list });
  }
  const card = (t.cards ?? []).find((c) => c.id === String(body.id ?? ""));
  // A saved group is updated with a group, a card with a card.
  if (!card || (card.set ? card.set.kind !== "group" || !Array.isArray(body.modules) : Array.isArray(body.modules))) return Response.json({ ok: false, error: "That card isn’t in Saved cards any more" }, { status: 404 });
  if (card.set) {
    const modules = cleanSet(body.modules!);
    if (typeof modules === "string") return Response.json({ ok: false, error: modules }, { status: 400 });
    const { id: _id, ...first } = modules[0]; // eslint-disable-line @typescript-eslint/no-unused-vars
    card.module = first;
    card.set.modules = modules;
    card.name = String(body.name ?? "").trim().slice(0, 60) || card.name;
    card.at = Date.now();
    save();
    return Response.json({ ok: true, card });
  }
  const m = clean(body.module ?? {});
  if (!m) return Response.json({ ok: false, error: "That didn’t look like a card" }, { status: 400 });
  const { id: _id, ...next } = m; // eslint-disable-line @typescript-eslint/no-unused-vars
  if (JSON.stringify(next).length > MAX_BYTES) return Response.json({ ok: false, error: "This card is too big to save" }, { status: 400 });
  card.module = next;
  card.name = String(next.title ?? "").trim().slice(0, 60) || card.name;
  card.at = Date.now();
  save();
  return Response.json({ ok: true, card });
}

/** A whole list of saved cards, cleaned the same way one is; or what's wrong with it. */
function whole(given: unknown[]): SavedCard[] | string {
  if (given.length > MAX_CARDS) return `You can keep up to ${MAX_CARDS} saved cards. Remove one first.`;
  const out: SavedCard[] = [], seen = new Set<string>();
  for (const g of given as Partial<SavedCard>[]) {
    const id = String(g?.id ?? "").slice(0, 40);
    if (!/^my-[\w-]+$/.test(id) || seen.has(id)) return "That didn’t look like your saved cards";
    seen.add(id);
    const name = String(g.name ?? "").trim().slice(0, 60) || "My card";
    const at = typeof g.at === "number" && Number.isFinite(g.at) ? g.at : Date.now();
    let card: SavedCard;
    if (g.set && Array.isArray(g.set.modules)) {
      const modules = cleanSet(g.set.modules);
      if (typeof modules === "string") return modules;
      const { id: _id, ...first } = modules[0]; // eslint-disable-line @typescript-eslint/no-unused-vars
      card = { id, name, module: first, set: { kind: g.set.kind === "group" ? "group" : "lesson", modules }, at };
    } else {
      const m = clean(g.module ?? {});
      if (!m) return "That didn’t look like a card";
      const { id: _id, ...m0 } = m; // eslint-disable-line @typescript-eslint/no-unused-vars
      if (JSON.stringify(m0).length > MAX_BYTES) return "This card is too big to save";
      card = { id, name, module: m0, at };
    }
    if (g.from && typeof g.from.course === "string" && typeof g.from.title === "string") card.from = { course: g.from.course.slice(0, 80), title: g.from.title.slice(0, 120) };
    out.push(card);
  }
  return out;
}

export async function DELETE(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const body = await request.json().catch(() => ({}));
  const before = t.cards?.length ?? 0;
  t.cards = (t.cards ?? []).filter((c) => c.id !== String(body.id ?? ""));
  if (t.cards.length === before) return Response.json({ ok: false, error: "That card isn’t saved" }, { status: 404 });
  save();
  return Response.json({ ok: true });
}

/** Rename a saved card (or set). */
export async function PATCH(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const body = await request.json().catch(() => ({}));
  const card = (t.cards ?? []).find((c) => c.id === String(body.id ?? ""));
  if (!card) return Response.json({ ok: false, error: "That card isn’t in your Library any more" }, { status: 404 });
  const name = String(body.name ?? "").trim().slice(0, 60);
  if (!name) return Response.json({ ok: false, error: "Give it a name" }, { status: 400 });
  card.name = name;
  save();
  return Response.json({ ok: true, card });
}
