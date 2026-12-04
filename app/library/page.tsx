"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CardFace } from "@/components/cards/CardFace";
import { CourseCover } from "@/components/CourseCover";
import { Icon } from "@/components/Icon";
import { ask } from "@/components/Confirm";
import { TemplatePreview } from "@/components/TemplatePreview";
import { ShareTemplate } from "@/components/teacher/ShareTemplate";
import { loadLibrary } from "@/components/teacher/NewCardFan";
import { CardEditor } from "@/components/teacher/CardEditor";
import { AccountMenu } from "@/components/AccountMenu";
import { SendPack } from "@/components/CardPack";
import { History, UndoIcon } from "@/components/teacher/Deck";
import { mapSlot } from "@/lib/branching";
import { uid } from "@/lib/profile";
import { lastPage } from "@/components/LastPage";
import { CARD_SIZE } from "@/lib/cards";
import { faceMeta } from "@/lib/kinds";
import { toast } from "@/lib/toast";
import { size } from "@/lib/templatesize";
import type { TemplateInfo } from "@/lib/mytemplates";
import type { SavedCard } from "@/lib/store";
import type { Lesson, Module } from "@/lib/types";

/** One thing in the Library: a course template, or a saved card, card group or lesson. */
type Item = { key: string; kind: "course"; t: TemplateInfo } | { key: string; kind: "lesson" | "group" | "card"; sc: SavedCard };
const nameOf = (x: Item) => (x.kind === "course" ? x.t.name : x.sc.name);
const atOf = (x: Item) => (x.kind === "course" ? x.t.at : x.sc.at);
/** When a change is kept (only ever called from a press, never while drawing). */
const stamp = () => Date.now();
const day = (at: number) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const post = (url: string, method: string, body: object) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Can’t reach the server" }));

/** Picked, as on the map: the card's own edge turns blue, with a soft halo. */
const PICKED = "0 0 0 2.5px #4b56a8, 0 0 0 7px rgba(75, 86, 168, 0.16), 0 14px 32px -18px rgba(20, 20, 18, 0.38)";
/** What the Library's undo goes back to: the saved cards as they were. */
type Step = { label: string; when: number; cards: SavedCard[] };
const said = (t: string) => `“${(t || "Untitled card").trim().slice(0, 40)}”`;
/** A saved item's cards with new ids (so cards from different saves can sit in one group), their wiring kept. */
function freshIds(mods: Module[]): Module[] {
  const ids = new Map(mods.map((m) => [m.id, `m-${Math.random().toString(36).slice(2, 9)}`]));
  const to = (x: string) => ids.get(x) ?? x;
  return mods.map((m) => ({
    ...m, id: to(m.id),
    ...(m.members ? { members: m.members.map(to) } : {}),
    ...(m.questions ? { questions: m.questions.map((q) => (q.next ? { ...q, next: q.next.map((slot) => mapSlot(slot, to)) } : q)) } : {}),
    ...(m.bands ? { bands: m.bands.map((b) => ({ ...b, next: b.next ? to(b.next) : b.next })) } : {}),
  }));
}
/** Several saved cards and groups as one new saved card group, in the order picked. */
function groupOf(items: SavedCard[], n: number): SavedCard {
  const members: string[] = [], all: Module[] = [];
  for (const sc of items) {
    const mods = freshIds(sc.set ? sc.set.modules : [{ ...(sc.module as Module), id: "x" }]);
    members.push(mods[0].id);
    all.push(...mods);
  }
  const g = { id: `m-${Math.random().toString(36).slice(2, 9)}`, type: "group", kind: "group", suit: "question", title: `Group ${n}`, body: "", audience: { kind: "all" }, tools: [], attachments: [], members } as unknown as Module;
  const { id: _id, ...face } = g; // eslint-disable-line @typescript-eslint/no-unused-vars
  return { id: uid("my-"), name: g.title, module: face as Module, set: { kind: "group", modules: [g, ...all] }, at: Date.now() };
}

/** A card as itself, at any width. */
function Face({ m, w }: { m: Module; w: number }) {
  const { w: W, h: H } = CARD_SIZE.deck, k = w / W;
  return (
    <span className="relative block overflow-hidden rounded-[12px] shadow-[0_8px_18px_-10px_rgba(20,20,18,0.5)]" style={{ width: w, height: Math.round(H * k) }}>
      <span className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ width: W, height: H, transform: `scale(${k})` }}><CardFace m={m} /></span>
    </span>
  );
}

/** How an item looks in the grid: a card; a lesson or group as a small stack of its cards; a course as its cover on a stack. */
function Thumb({ x, w = 116 }: { x: Item; w?: number }) {
  const h = Math.round((CARD_SIZE.deck.h * w) / CARD_SIZE.deck.w);
  if (x.kind === "card") return <Face m={x.sc.module as Module} w={w} />;
  const under = x.kind === "course" ? [] : (x.sc.set?.modules ?? []).filter((m) => m.type !== "group").slice(1, 3);
  const badge = x.kind === "course" ? `${x.t.outline.weeks} week${x.t.outline.weeks === 1 ? "" : "s"}` : `${x.kind === "lesson" ? "Lesson" : "Group"} · ${(x.sc.set?.modules ?? []).filter((m) => m.type !== "group").length}`;
  return (
    <span className="relative block" style={{ width: w, height: h }}>
      {x.kind === "course"
        ? [0, 1].map((i) => <span key={i} className="absolute inset-0 rounded-[12px] border border-line bg-white shadow-sm" style={{ transform: `rotate(${i ? 5 : -5}deg) translate(${i ? 5 : -5}px, 2px)` }} />)
        : under.map((m, i) => <span key={i} className="absolute left-0 top-0" style={{ transform: `rotate(${i ? 5 : -5}deg) translate(${i ? 5 : -5}px, 2px)` }}><Face m={m} w={w} /></span>)}
      <span className="absolute left-0 top-0">
        {x.kind === "course" ? (
          <span className="flex flex-col overflow-hidden rounded-[12px] border border-line bg-white shadow-[0_8px_18px_-10px_rgba(20,20,18,0.5)]" style={{ width: w, height: h }}>
            <span className="block h-[46%] flex-none overflow-hidden"><CourseCover c={{ id: x.t.id, title: x.t.name, subtitle: x.t.subtitle, cover: x.t.cover }} /></span>
            <span className="mt-2.5 block text-center text-[8px] font-semibold uppercase tracking-[0.1em] text-ink-3">Course</span>
            <span className="line-clamp-2 block px-2 text-center text-[11.5px] font-semibold leading-tight">{x.t.name}</span>
          </span>
        ) : <Face m={x.sc.module as Module} w={w} />}
      </span>
      <span className="absolute left-1.5 top-1.5 z-10 rounded-full bg-ink/75 px-1.5 py-px text-[9.5px] font-medium text-white">{badge}</span>
    </span>
  );
}

/**
 * The Library: what a teacher keeps to use again, in two parts. Templates (whole courses, from a course's Settings →
 * Save as template) start new courses; Saved cards (cards, and card groups and lessons, starred) go into a lesson.
 * The one picked shows on the right, big enough to read, with what can be done with it.
 */
export default function LibraryPage() {
  const router = useRouter();
  const [templates, setTemplates] = useState<TemplateInfo[] | null>(null);
  const [cards, setCards] = useState<SavedCard[] | null>(null);
  const [out, setOut] = useState(false);
  const [from, setFrom] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [sharing, setSharing] = useState<TemplateInfo | null>(null);
  const [packing, setPacking] = useState<SavedCard | null>(null);
  const [using, setUsing] = useState(false);
  const [back, setBack] = useState<string | null>(null);
  // Undo, redo and history of the saved cards since the page opened (templates are changed inside their courses).
  const [past, setPast] = useState<Step[]>([]);
  const [future, setFuture] = useState<Step[]>([]);
  const [histOpen, setHistOpen] = useState(false);
  // Hold a saved card (as on the map): they jiggle, each with − to delete it and ⧉ to group it with others.
  const [jiggle, setJiggle] = useState(false);
  const [gather, setGather] = useState<string[] | null>(null);
  const grid = useRef<HTMLUListElement>(null);
  // The picked card as it's being changed in the panel; Update keeps it.
  // A saved card open in the card editor (as on the map): its cards as a lesson, and the one showing.
  const [ed, setEd] = useState<{ id: string; lesson: Lesson; cur: string } | null>(null);

  const load = useCallback(async () => {
    const [t, c] = await Promise.all([
      fetch("/api/templates").then((r) => (r.status === 401 || r.status === 403 ? null : r.json())).catch(() => ({})),
      fetch("/api/library").then((r) => (r.status === 401 || r.status === 403 ? null : r.json())).catch(() => ({})),
    ]);
    if (!t || !c) return setOut(true);
    setTemplates(t.templates ?? []);
    setCards(c.cards ?? []);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once, from this tab's history
    setBack(lastPage());
    void load();
    // A card kept from a pack someone sent arrives while the Library is open.
    const again = () => void load();
    window.addEventListener("library-changed", again);
    return () => window.removeEventListener("library-changed", again);
  }, [load]);

  const items: Item[] = useMemo(() => [
    ...(templates ?? []).map((t) => ({ key: `t:${t.id}`, kind: "course" as const, t })),
    ...(cards ?? []).map((sc) => ({ key: `c:${sc.id}`, kind: sc.set ? sc.set.kind : ("card" as const), sc })),
  ].sort((a, b) => atOf(b) - atOf(a)), [templates, cards]);
  const savedOnly = items.filter((x): x is Exclude<Item, { kind: "course" }> => x.kind !== "course");
  // Search, and the courses cards came from, only once there are enough to need them.
  const many = savedOnly.length > 12;
  const froms = useMemo(() => {
    const m = new Map<string, { title: string; n: number }>();
    for (const x of items) if (x.kind !== "course" && x.sc.from) { const f = m.get(x.sc.from.course); m.set(x.sc.from.course, { title: x.sc.from.title, n: (f?.n ?? 0) + 1 }); }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [items]);
  const match = (x: Item) => !q.trim() || nameOf(x).toLowerCase().includes(q.trim().toLowerCase());
  const shownT = (templates ?? []).filter((t) => !q.trim() || t.name.toLowerCase().includes(q.trim().toLowerCase()));
  const shown = savedOnly.filter((x) => match(x) && (!from || x.sc.from?.course === from));
  const sel = items.find((x) => x.key === picked) ?? null;

  /** Change the saved cards: on screen at once, kept on the server, and a step for undo. */
  async function commit(next: SavedCard[], label: string, from = cards ?? []) {
    setPast((p) => [...p, { label, when: Date.now(), cards: from }]);
    setFuture([]);
    return send(next);
  }
  async function send(next: SavedCard[]) {
    setCards(next);
    const r = await post("/api/library", "PUT", { cards: next });
    if (!r.ok) { toast(r.error ?? "That didn’t save", { icon: "x", tone: "bad" }); await load(); return false; }
    void loadLibrary(true);
    return true;
  }
  // Undo from a toast runs later than the render it was made in: it reads the history as it is then.
  const now = useRef({ past, future, cards });
  useEffect(() => { now.current = { past, future, cards }; });
  function undo() {
    const { past, cards } = now.current;
    const last = past[past.length - 1];
    if (!last || !cards) return;
    now.current = { ...now.current, past: past.slice(0, -1), future: [...now.current.future, { ...last, cards }], cards: last.cards };
    setPast(now.current.past);
    setFuture(now.current.future);
    void send(last.cards);
  }
  function redo() {
    const { future, cards } = now.current;
    const next = future[future.length - 1];
    if (!next || !cards) return;
    now.current = { ...now.current, future: future.slice(0, -1), past: [...now.current.past, { ...next, cards }], cards: next.cards };
    setFuture(now.current.future);
    setPast(now.current.past);
    void send(next.cards);
  }
  /** Back to before step i (and every step after it); Redo brings them back one by one. */
  function undoTo(i: number) {
    if (!cards || !past[i]) return;
    const later = past.slice(i);
    const redos: Step[] = later.map((st, k) => ({ ...st, cards: k + 1 < later.length ? later[k + 1].cards : cards })).reverse();
    setPast(past.slice(0, i));
    setFuture((f) => [...f, ...redos]);
    void send(past[i].cards);
  }
  // ⌘Z and ⇧⌘Z, unless typing.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable=true]")) return;
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  // The jiggle runs on each card's `rotate`, as on the map; Esc or a press away from the cards ends it.
  useEffect(() => {
    if (!jiggle) return;
    const runs = matchMedia("(prefers-reduced-motion: reduce)").matches ? [] : [...(grid.current?.querySelectorAll<HTMLElement>("[data-lib-card]") ?? [])].map((el, i) => el.animate([{ rotate: "-0.9deg" }, { rotate: "0.9deg" }], { duration: 260, iterations: Infinity, direction: "alternate", easing: "ease-in-out", delay: -(i % 5) * 70 }));
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("[data-confirm]")) { setJiggle(false); setGather(null); } };
    window.addEventListener("keydown", esc);
    return () => { runs.forEach((a) => a.cancel()); window.removeEventListener("keydown", esc); };
  }, [jiggle, cards?.length]);
  const held = useRef(false);
  function press(e: React.PointerEvent) {
    if (e.button !== 0 || jiggle) return;
    held.current = false;
    const x = e.clientX, y = e.clientY;
    const t = window.setTimeout(() => { held.current = true; setJiggle(true); navigator.vibrate?.(10); }, 520);
    const stop = (ev: PointerEvent) => { if (ev.type !== "pointermove" || Math.hypot(ev.clientX - x, ev.clientY - y) > 8) end(); };
    const end = () => { clearTimeout(t); window.removeEventListener("pointermove", stop); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end); };
    window.addEventListener("pointermove", stop);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }
  async function deleteSaved(sc: SavedCard) {
    if (!cards) return;
    if (picked === `c:${sc.id}`) setPicked(null);
    if (await commit(cards.filter((c) => c.id !== sc.id), `Deleted ${said(sc.name)}`)) toast(`Deleted “${sc.name}”`, { icon: "trash", tone: "plain", action: { label: "Undo", run: undo } });
  }
  async function makeGroup(ids: string[]) {
    if (!cards) return;
    const items = ids.map((id) => cards.find((c) => c.id === id)).filter((c): c is SavedCard => !!c && c.set?.kind !== "lesson");
    setGather(null);
    setJiggle(false);
    if (items.length < 2) return;
    const n = cards.filter((c) => c.set?.kind === "group").length + 1;
    const g = groupOf(items, n);
    const next = [g, ...cards.filter((c) => !ids.includes(c.id))];
    if (await commit(next, `Made a card group of ${items.length}`)) { setPicked(`c:${g.id}`); toast(`Made a card group of ${items.length}`, { icon: "layers", action: { label: "Undo", run: undo } }); }
  }
  /** Open a saved card (or one card of a saved lesson or group) in the card editor. */
  function openEditor(sc: SavedCard, card?: string) {
    const modules: Module[] = sc.set ? structuredClone(sc.set.modules) : [{ ...(structuredClone(sc.module) as Module), id: `lib-${sc.id}` }];
    setEd({ id: sc.id, lesson: { id: "library", title: sc.name, modules } as Lesson, cur: card && modules.some((m) => m.id === card) ? card : modules[0].id });
  }
  /** The saved card as the editor has it now. */
  function edited(sc: SavedCard, lesson: Lesson): SavedCard {
    const modules = lesson.modules;
    const { id: _id, ...face } = modules[0]; // eslint-disable-line @typescript-eslint/no-unused-vars
    const oldTitle = sc.set ? sc.set.modules[0]?.title : sc.module.title;
    const name = sc.name === oldTitle ? face.title.trim().slice(0, 60) || sc.name : sc.name;
    return sc.set ? { ...sc, name, module: face as Module, set: { ...sc.set, modules } } : { ...sc, name, module: face as Module };
  }
  /** Keep what was changed in the editor (one step for undo); the saved card as it is then. */
  async function keepEdits(): Promise<SavedCard | null> {
    const sc = ed && cards?.find((c) => c.id === ed.id);
    if (!ed || !sc || !cards) return null;
    const next = edited(sc, ed.lesson);
    if (JSON.stringify(next) === JSON.stringify(sc)) return sc;
    const at = { ...next, at: stamp() };
    if (!(await commit(cards.map((c) => (c.id === sc.id ? at : c)), `Edited ${said(sc.name)}`))) return null;
    toast(`Updated “${at.name}”`, { action: { label: "Undo", run: undo } });
    return at;
  }
  // What the editor shows: the saved card, its card open now, and (a saved lesson) the cards before and after it.
  const edSc = ed ? cards?.find((c) => c.id === ed.id) ?? null : null;
  const edM = ed ? ed.lesson.modules.find((x) => x.id === ed.cur) ?? ed.lesson.modules[0] : null;
  const edFlat = ed ? ed.lesson.modules.filter((x) => x.type !== "group") : [], edAt = edM ? edFlat.findIndex((x) => x.id === edM.id) : -1;
  const edLesson = edSc?.set?.kind === "lesson";
  const edPrev = edLesson && edAt > 0 ? () => setEd((e) => e && { ...e, cur: edFlat[edAt - 1].id }) : undefined;
  const edNext = edLesson && edAt >= 0 && edAt < edFlat.length - 1 ? () => setEd((e) => e && { ...e, cur: edFlat[edAt + 1].id }) : undefined;
  /** One card out of a saved lesson or group (kept when the editor closes). */
  function dropCard(id: string) {
    setEd((e) => e && { ...e, cur: e.cur === id ? e.lesson.modules[0].id : e.cur, lesson: { ...e.lesson, modules: e.lesson.modules.filter((x) => x.id !== id).map((x) => (x.members ? { ...x, members: x.members.filter((k) => k !== id) } : x)) } });
  }
  function deleteEdited() {
    if (!ed || !edSc || !edM) return;
    // One card of a saved lesson or group goes from it; the saved card itself is deleted (with Undo).
    if (edSc.set && edM.id !== ed.lesson.modules[0].id) return dropCard(edM.id);
    setEd(null);
    void deleteSaved(edSc);
  }
  async function duplicateEdited() {
    const kept = await keepEdits();
    if (!kept || !cards) return;
    const list = cards.map((c) => (c.id === kept.id ? kept : c));
    const copy = { ...structuredClone(kept), id: uid("my-"), name: `${kept.name} (copy)`.slice(0, 60), at: stamp() };
    if (await commit([copy, ...list], `Duplicated ${said(kept.name)}`, list)) { setEd(null); setPicked(`c:${copy.id}`); toast("Duplicated", { icon: "layers", action: { label: "Undo", run: undo } }); }
  }
  /** The star on the card, pressed: out of Saved cards, once they say so (Undo in the toast). */
  async function unsaveEdited() {
    if (!edSc || !(await ask({ title: `Take “${edSc.name}” out of Saved cards?`, body: "It goes from your Library. Courses it's already in keep their copy.", confirm: "Take it out" }))) return;
    setEd(null);
    void deleteSaved(edSc);
  }
  async function shareEdited() {
    const kept = await keepEdits();
    if (kept) setPacking(kept);
  }
  async function closeEditor() {
    const id = ed?.id;
    await keepEdits();
    setEd(null);
    if (id) setPicked(`c:${id}`);
  }
  /** Pick another: changes not yet kept are asked about first. */
  async function pick(key: string | null) {
    if (key === picked) return;
    setPicked(key);
    setRenaming(false);
  }

  async function rename(x: Item, name: string) {
    setRenaming(false);
    if (!name.trim() || name.trim() === nameOf(x)) return;
    if (x.kind !== "course") { if (cards) await commit(cards.map((c) => (c.id === x.sc.id ? { ...c, name: name.trim().slice(0, 60) } : c)), `Renamed ${said(x.sc.name)} to ${said(name)}`); return; }
    const r = await post("/api/templates", "POST", { action: "rename", id: x.t.id, name });
    if (!r.ok) return toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" });
    toast("Renamed");
    await load();
    void loadLibrary(true);
  }
  async function remove(x: Item) {
    if (x.kind !== "course") return deleteSaved(x.sc);
    if (!await ask({ title: `Delete “${x.t.name}”?`, body: "Courses already made from it stay as they are.", confirm: "Delete", danger: true })) return;
    const r = await post("/api/templates", "POST", { action: "delete", id: x.t.id });
    if (!r.ok) return toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" });
    toast(`Deleted “${nameOf(x)}”`);
    setPicked(null);
    await load();
    void loadLibrary(true);
  }
  async function newCourse(t: TemplateInfo) {
    const r = await post("/api/courses", "POST", { template: t.id, title: t.name });
    if (!r.ok || !r.id) return toast(r.error ?? "Couldn’t make the course", { icon: "x", tone: "bad" });
    router.push(`/teach/${r.id}`);
  }

  if (out) return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-16 text-center">
      <h1 className="text-[20px] font-semibold tracking-tight">Sign in to see your Library</h1>
      <Link href="/login?next=%2Flibrary" className="btn btn-dark press mx-auto mt-5 h-9 px-5">Sign in</Link>
    </main>
  );
  const loading = templates === null || cards === null;
  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl flex-1 px-4 py-8">
      <header className="flex items-center gap-3">
        <Link href={back ?? "/"} className="inline-flex items-center gap-1.5 text-[13px] text-ink-2 hover:text-ink"><Icon name="back" size={13} /> {back ? "Back" : "Your courses"}</Link>
        <span className="flex-1" />
        <AccountMenu />
      </header>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <h1 className="rise flex-1 text-[24px] font-semibold tracking-tight">Library</h1>
        <span className="flex items-center gap-1 text-ink-3">
          <button onClick={undo} disabled={!past.length} aria-label="Undo" title="Undo (⌘Z)" className="btn btn-quiet press h-8 w-8 justify-center px-0 disabled:opacity-30"><UndoIcon /></button>
          <button onClick={redo} disabled={!future.length} aria-label="Redo" title="Redo (⇧⌘Z)" className="btn btn-quiet press h-8 w-8 justify-center px-0 disabled:opacity-30"><UndoIcon flip /></button>
          <span className="relative">
            <button onClick={() => setHistOpen((o) => !o)} disabled={!past.length} aria-expanded={histOpen} aria-label="History of changes" title="History of changes" className="btn btn-quiet press h-8 w-8 justify-center px-0 disabled:opacity-30"><Icon name="clock" size={15} /></button>
            {histOpen && past.length > 0 && <History steps={past} onPick={(i) => { undoTo(i); setHistOpen(false); }} onClose={() => setHistOpen(false)} />}
          </span>
        </span>
        {many && <label className="relative">
          <span className="sr-only">Search your Library</span>
          <Icon name="search" size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="field h-9 w-56 pl-8 text-[13px]" />
        </label>}
      </div>
      <p className="mt-1 text-[13px] text-ink-2">Templates start new courses. Saved cards go into a lesson.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          {loading ? <div className="skeleton h-64 rounded-2xl" aria-busy="true" /> : <>
          {/* Templates: whole courses, a few at most, each wide with its lessons drawn small. */}
          <section aria-labelledby="lib-templates">
            <h2 id="lib-templates" className="flex items-baseline gap-2 text-[15px] font-semibold">Templates<span className="text-[12.5px] font-normal text-ink-3">{templates!.length}</span></h2>
            {!templates!.length ? (
              <p className="mt-2 rounded-xl border border-dashed border-line-strong px-4 py-3 text-[13px] text-ink-2">None yet. To keep a whole course, open its Settings → Course and press Save as template.</p>
            ) : !shownT.length ? <p className="mt-2 text-[13px] text-ink-3">No template matches.</p> : (
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {shownT.map((t) => { const key = `t:${t.id}`; return (
                  <li key={t.id}>
                    <button onClick={() => void pick(key)} aria-pressed={picked === key} aria-label={t.name}
                      className={`press block w-full rounded-xl text-left transition-[box-shadow,transform] duration-200 ${picked === key ? "-translate-y-0.5" : "hover:-translate-y-0.5 hover:shadow-[0_10px_22px_-14px_rgba(20,20,18,0.45)]"}`}
                      style={picked === key ? { boxShadow: PICKED } : undefined}>
                      <TemplatePreview t={t} rows={3} compact />
                    </button>
                  </li>
                ); })}
              </ul>
            )}
          </section>

          {/* Saved cards: cards, and card groups and lessons drawn as small stacks. */}
          <section aria-labelledby="lib-saved" className="mt-9">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 id="lib-saved" className="flex-1 text-[15px] font-semibold">Saved cards<span className="ml-2 text-[12.5px] font-normal text-ink-3">{savedOnly.length}</span></h2>
              {many && froms.length > 1 && (
                <select value={from ?? ""} onChange={(e) => setFrom(e.target.value || null)} aria-label="From which course" className="field h-8 py-0 text-[12.5px]">
                  <option value="">From any course</option>
                  {froms.map(([id, f]) => <option key={id} value={id}>From {f.title} ({f.n})</option>)}
                </select>
              )}
            </div>
            {(jiggle || gather) && (
              <div className="pop sticky top-3 z-30 mt-3 flex w-fit max-w-full flex-wrap items-center gap-3 rounded-2xl border border-line bg-white py-1.5 pl-4 pr-1.5 text-[13px] shadow-[0_16px_40px_-16px_rgba(20,20,18,0.4)]">
                {gather ? <>
                  <Icon name="layers" size={14} className="text-[#4b56a8]" />
                  <span className="text-ink-2">{gather.length < 2 ? "Tap the cards to put in the group with it" : `${gather.length} picked`}</span>
                  <button onClick={() => { setGather(null); setJiggle(false); }} className="btn btn-quiet press h-8 px-3 text-[12.5px]">Cancel</button>
                  <button onClick={() => void makeGroup(gather)} disabled={gather.length < 2} className="btn btn-dark press h-8 px-4 text-[12.5px] disabled:opacity-40">Make a group</button>
                </> : <>
                  <span className="text-ink-2">Tap <span className="inline-flex h-4 w-4 -translate-y-[1px] items-center justify-center rounded-full bg-[#6f6f6c] align-middle"><span className="block h-[2px] w-2 rounded-full bg-white" /></span> to delete a card, <span className="inline-flex h-4 w-4 -translate-y-[1px] items-center justify-center rounded-full bg-[#4b56a8] align-middle text-white"><Icon name="layers" size={9} /></span> to group it with others</span>
                  <button onClick={() => setJiggle(false)} className="btn btn-dark press h-8 px-4 text-[12.5px]">Done</button>
                </>}
              </div>
            )}
            {!savedOnly.length ? (
              <p className="mt-2 rounded-xl border border-dashed border-line-strong px-4 py-3 text-[13px] text-ink-2">None yet. Open a card and press the star in its corner to save it here.</p>
            ) : !shown.length ? <p className="py-8 text-center text-[13px] text-ink-3">Nothing matches.</p>
            : (
              <ul ref={grid} className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(128px,1fr))] gap-x-4 gap-y-6"
                onPointerDown={(e) => { if (jiggle && !gather && !(e.target as HTMLElement).closest("[data-lib-card]")) setJiggle(false); }}>
                {shown.map((x) => {
                  const on = picked === x.key, chosen = !!gather?.includes(x.sc.id), lesson = x.sc.set?.kind === "lesson";
                  return (
                    <li key={x.key} className="relative flex flex-col items-center">
                      <span data-lib-card className="relative block">
                        <button onPointerDown={press} onContextMenu={(e) => e.preventDefault()} aria-pressed={gather ? chosen : on} aria-label={nameOf(x)}
                          onClick={() => {
                            if (held.current) { held.current = false; return; }
                            if (gather) { if (!lesson) setGather((g) => (g!.includes(x.sc.id) ? g!.filter((id) => id !== x.sc.id) : [...g!, x.sc.id])); return; }
                            if (jiggle) return;
                            void pick(x.key);
                            openEditor(x.sc);
                          }}
                          className={`press group block rounded-[12px] pt-3 transition-transform duration-200 ${on || chosen ? "-translate-y-1" : "hover:-translate-y-0.5"} ${gather && lesson ? "opacity-40" : ""}`}>
                          <span className="block rounded-[12px] transition-shadow duration-200" style={on || chosen ? { boxShadow: PICKED } : undefined}><Thumb x={x} /></span>
                        </button>
                        {jiggle && !gather && (
                          <button onClick={() => void deleteSaved(x.sc)} aria-label={`Delete ${x.sc.name}`}
                            className="pop absolute -left-2.5 top-0.5 z-30 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#6f6f6c] text-white shadow-md hover:bg-bad">
                            <span className="block h-[2.5px] w-3 rounded-full bg-white" />
                          </button>
                        )}
                        {jiggle && !gather && !lesson && (
                          <button onClick={() => setGather([x.sc.id])} aria-label={`Group ${x.sc.name} with other cards`} title="Group with other cards"
                            className="pop absolute -right-2.5 top-0.5 z-30 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#4b56a8] text-white shadow-md hover:bg-[#3c4690]">
                            <Icon name="layers" size={12} />
                          </button>
                        )}
                      </span>
                      <span className="mt-2.5 block w-full truncate px-1 text-center text-[12.5px] font-medium">{nameOf(x)}</span>
                      <span className="block w-full truncate px-1 text-center text-[11px] text-ink-3">{x.kind === "card" ? faceMeta(x.sc.module as Module).name : x.kind === "lesson" ? "Lesson" : "Card group"}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          </>}
        </div>

        {/* The one picked: big enough to read, and what can be done with it. On narrower screens, a sheet over the page. */}
        {sel && (
          <aside aria-label={nameOf(sel)} className="fixed inset-x-0 bottom-0 z-40 max-h-[80vh] overflow-y-auto rounded-t-2xl border-t border-line bg-white p-5 shadow-[0_-20px_50px_-20px_rgba(20,20,18,0.35)] lg:sticky lg:top-6 lg:z-auto lg:max-h-none lg:self-start lg:rounded-2xl lg:border lg:shadow-none">
            <div className="flex items-start gap-2">
              {renaming ? (
                <form className="flex flex-1 gap-1.5" onSubmit={(e) => { e.preventDefault(); void rename(sel, String(new FormData(e.currentTarget).get("name") ?? "")); }}>
                  <input name="name" defaultValue={nameOf(sel)} autoFocus aria-label="Name" onKeyDown={(e) => e.key === "Escape" && setRenaming(false)} className="field h-8 min-w-0 flex-1 text-[13px]" />
                  <button className="btn btn-dark press h-8 px-3 text-[12.5px]">Save</button>
                </form>
              ) : <h2 className="min-w-0 flex-1 text-[15px] font-semibold leading-snug">{nameOf(sel)}</h2>}
              <button onClick={() => void pick(null)} aria-label="Close" className="btn btn-quiet press h-8 w-8 justify-center px-0 lg:hidden"><Icon name="x" size={14} /></button>
            </div>
            <p className="mt-1 text-[12px] text-ink-3">
              {sel.kind === "course" ? `Course template · ${size(sel.t.outline)}` : `${sel.kind === "card" ? faceMeta(sel.sc.module as Module).name : sel.kind === "lesson" ? "Lesson" : "Card group"}${sel.sc.from ? ` · from ${sel.sc.from.title}` : ""}`} · saved {day(atOf(sel))}
            </p>
            <div className="mt-4 flex justify-center">
              {sel.kind === "course" ? <div className="w-full"><TemplatePreview t={sel.t} rows={8} compact /></div>
                : <button onClick={() => openEditor(sel.sc)} aria-label={`Edit ${sel.sc.name}`} title="Open it to change it" className="press rounded-[12px] transition-transform hover:-translate-y-0.5"><Thumb x={sel} w={176} /></button>}
            </div>
            {sel.kind !== "course" && sel.sc.set && (
              <ol className="mt-4 space-y-1 text-[12.5px] text-ink-2">
                {sel.sc.set.modules.filter((m) => m.type !== "group").map((m, i) => <li key={i}><button onClick={() => openEditor(sel.sc, m.id)} className="press flex w-full gap-2 rounded-md px-1 py-0.5 text-left hover:bg-lane"><span className="w-4 flex-none text-right text-ink-3">{i + 1}</span><span className="min-w-0 flex-1 truncate">{m.title || "Untitled card"}</span><span className="text-ink-3">{faceMeta(m).name}</span></button></li>)}
              </ol>
            )}
            <div className="mt-5 flex flex-wrap gap-1.5">
              {sel.kind === "course"
                ? <button onClick={() => void newCourse(sel.t)} className="btn btn-dark press h-8 px-3 text-[12.5px]"><Icon name="plus" size={12} /> New course from it</button>
                : <>
                  <button onClick={() => openEditor(sel.sc)} className="btn btn-dark press h-8 px-3 text-[12.5px]"><Icon name="pencil" size={12} /> Edit</button>
                  <button onClick={() => setPacking(sel.sc)} className="btn btn-ghost press h-8 px-2.5 text-[12.5px]"><Icon name="share" size={12} /> Share</button>
                  <button onClick={() => setUsing(true)} className="btn btn-ghost press h-8 px-2.5 text-[12.5px]"><Icon name="plus" size={12} /> Use in a course…</button>
                </>}
              <button onClick={() => setRenaming(true)} className="btn btn-ghost press h-8 px-2.5 text-[12.5px]"><Icon name="pencil" size={12} /> Rename</button>
              {sel.kind === "course" && <button onClick={() => setSharing(sel.t)} className="btn btn-ghost press h-8 px-2.5 text-[12.5px]"><Icon name="send" size={12} /> Share</button>}
              <button onClick={() => void remove(sel)} className="btn btn-quiet press h-8 px-2.5 text-[12.5px] hover:!text-bad"><Icon name="trash" size={12} /> Delete</button>
            </div>
          </aside>
        )}
      </div>
      {sharing && <ShareTemplate t={sharing} onClose={() => setSharing(null)} />}
      {using && sel && sel.kind !== "course" && <UseIn sc={sel.sc} onClose={() => setUsing(false)} onGo={(course, lesson) => router.push(`/teach/${course}?use=${encodeURIComponent(sel.sc.id)}&lesson=${encodeURIComponent(lesson)}`)} />}
      {ed && edSc && edM && (
        <CardEditor library lesson={ed.lesson} module={edM} students={[]} open allCards={ed.lesson.modules}
          onChange={(lesson) => setEd((e) => e && { ...e, lesson })}
          onClose={() => void closeEditor()}
          onOpen={(id) => setEd((e) => e && { ...e, cur: id })}
          onPrev={edPrev} onNext={edNext}
          onDeal={() => {}} onKeep={() => {}} heldNow={false} fresh={false} holding={false}
          onDuplicate={() => void duplicateEdited()} onDelete={deleteEdited} onDeleteCard={dropCard}
          onShare={() => void shareEdited()} onUnsave={() => void unsaveEdited()} />
      )}
      {packing && <SendPack card={{ id: packing.id, name: packing.name, module: packing.module as Module, count: packing.set ? packing.set.modules.filter((m) => m.type !== "group").length : 1 }} onClose={() => setPacking(null)} />}
    </main>
  );
}

/** Pick a course, then a lesson in it: the course's map opens with a copy put in that lesson, on Hold. */
function UseIn({ sc, onClose, onGo }: { sc: SavedCard; onClose: () => void; onGo: (course: string, lesson: string) => void }) {
  const [courses, setCourses] = useState<{ id: string; title: string }[] | null>(null);
  const [course, setCourse] = useState<string | null>(null);
  const [weeks, setWeeks] = useState<{ title: string; lessons: Lesson[] }[] | null>(null);
  useEffect(() => {
    fetch("/api/courses").then((r) => r.json()).then((j: { courses?: { id: string; title: string; role?: string; sample?: boolean }[] }) =>
      setCourses((j.courses ?? []).filter((c) => !c.sample && c.role && c.role !== "viewer"))).catch(() => setCourses([]));
  }, []);
  useEffect(() => {
    if (!course) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new course: its lessons load
    setWeeks(null);
    fetch(`/api/course/${course}`).then((r) => r.json()).then((j) => setWeeks(((j.course ?? j).weeks ?? []) as { title: string; lessons: Lesson[] }[])).catch(() => setWeeks([]));
  }, [course]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);
  const one = sc.set?.kind === "lesson" ? "this lesson’s cards" : sc.set ? "this card group" : "this card";
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/25 p-4 pt-[10vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`Use “${sc.name}” in a course`} className="pop w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-[0_30px_80px_-24px_rgba(20,20,18,0.45)]">
        <div className="flex items-center gap-2 px-5 pb-2 pt-5">
          {course && <button onClick={() => setCourse(null)} aria-label="Back" className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="back" size={14} /></button>}
          <h2 className="flex-1 text-[17px] font-medium tracking-tight">{course ? "Which lesson?" : `Use “${sc.name}” in…`}</h2>
          <button onClick={onClose} aria-label="Close" className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="x" size={14} /></button>
        </div>
        <p className="px-5 text-[12.5px] text-ink-2">{course ? `A copy of ${one} goes at the end of the lesson, on Hold until you Deal.` : "Pick a course."}</p>
        <div className="max-h-[56vh] overflow-y-auto px-3 pb-4 pt-2">
          {!course ? (
            courses === null ? <div className="skeleton m-2 h-24 rounded-xl" />
              : !courses.length ? <p className="px-2 py-4 text-[13px] text-ink-3">You don’t teach any courses yet.</p>
              : courses.map((c) => (
                <button key={c.id} onClick={() => setCourse(c.id)} className="press flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-[13.5px] hover:bg-lane">
                  <span className="min-w-0 flex-1 truncate">{c.title}</span><Icon name="chevron" size={12} className="-rotate-90 text-ink-3" />
                </button>
              ))
          ) : weeks === null ? <div className="skeleton m-2 h-24 rounded-xl" /> : weeks.map((w, wi) => (
            <div key={wi} className="mt-1">
              <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">{w.title}</p>
              {w.lessons.map((l) => (
                <button key={l.id} onClick={() => onGo(course, l.id)} className="press flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13.5px] hover:bg-lane">
                  <span className="min-w-0 flex-1 truncate">{l.title}</span><span className="text-[11.5px] text-ink-3">{l.modules.length} card{l.modules.length === 1 ? "" : "s"}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
