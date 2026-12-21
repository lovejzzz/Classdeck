"use client";
// zoom-safe: its menus are drawn into <body> (not zoomed), placed from screen rects. (See lib/zoom.ts.)
/* eslint-disable react-hooks/immutability, react-hooks/refs, react-hooks/purity -- the latest copies live in refs, read and
   written only by event handlers and timers; the handlers call each other, whichever is written first */

import { createPortal } from "react-dom";
import { dayRange, lessonDates, localDay, shortDate, weekEnd, weekStarts } from "@/lib/dates";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { baseOf, type LessonBase } from "@/lib/merge";
import { op } from "@/lib/client";
import { backToPicked, settle } from "@/lib/versions";
import type { ConnectorInfo } from "@/lib/connectors/types";
import { uid } from "@/lib/profile";
import { toast } from "@/lib/toast";
import { ask, choose } from "../Confirm";
import { needsKey, withoutBlanks } from "@/lib/grading";
import { overlay, split, unitOf, without, type Held } from "@/lib/held";
import type { Course, CourseState, Lesson, Module, ProgressMap, TrashEntry } from "@/lib/types";
import { Icon } from "../Icon";
import { useShortcuts } from "@/lib/shortcuts";
import { useUrlState } from "@/lib/urlState";
import { CardEditor, type EditorView } from "./CardEditor";
import { CourseMap, applyMove } from "./CourseMap";
import { asDealt, kindOf, newCard, pageInstead, type CardKind } from "@/lib/kinds";
import { placeAround } from "@/lib/gapply";
import { setMapLesson } from "@/lib/mapview";

/** Said when cards with no question went out as Pages. */
const pageWords = (n: number) => `${n === 1 ? "No choices were set, so it went out as a Page" : `${n} cards had no choices set, so they went out as Pages`}: students hand in what they make`;
import { lessonNumbers, marked, numberIn, nextNumber } from "@/lib/numbers";
import { copiedUnits } from "@/lib/copied";
import { DONE, flowsOf, unitsIn, branchBelow, deleteCardIn, hasBegun, keptWire, leavesOf, wiresOf } from "@/lib/branching";
import { loadLibrary } from "./NewCardFan";
import { addGroup, movedIn, bundleItems, cloneCards, copyOne, zoneCut, zoneWire, duplicateItem, copyLinks, copyTree, groupsOf, liveItems, placeIn, removeItem, reorderItem, restoreItem, rewireAll, sayOf, treeOf, fanEdit, whyNotBundle, type CopyItem, type CopyTree } from "@/lib/copytree";
import { MagicHat, trayLayout } from "./CopyTray";
import { Corners } from "./CardLookMenu";
import { CopyChoice } from "./CopyChoice";

/** The time, for grouping quick edits into one undo step (only ever called from event handlers). */
const clock = () => Date.now();

const NONE: Held[] = [];
const mark = (h: Held) => JSON.stringify([h.kept ?? false, h.cards]);

/** Changes made on the map before 0.3.79 to cards students have, still waiting: updated from the card's window. */
const isMapUnit = (h: Held) => h.id.startsWith("w-");
/** An undo step: lessons as they were, which of their cards were held then, and the window it was made in. */
type Step = { lessons: Lesson[]; at: number; label: string; when: number; held: Record<string, string>; unit?: string; /** Cards moved in from the map that this step placed (Undo puts them back in The Zone). */ away?: string[]; /** A deal of several: these go back on Hold. */ back?: Held[]; /** A change to the weeks and lessons themselves: the course before and after it. */ shape?: { from: Shape; to: Shape };
  /** Follow-ups this deal put on Hold (it cut their last wire): Undo takes them off Hold as it puts them back. */ loose?: Held[] };
type Shape = { weeks: Course["weeks"]; current: string; held: Held[] };

/** The teacher's whole course, on the course map: its cards, branches, lessons and weeks, and the card editor. */
/** What a saved card keeps (not where it is, who it's for, its due date or its tie to My cards), to tell if it changed. */
const lookOfContent = (m: Module) => JSON.stringify({ ...m, id: "", audience: undefined, due: undefined, collected: undefined });

/**
 * The live follow-ups that a deal leaves with no wire into them (it cut their last one), and what only they deal:
 * left live they'd go to everyone, so they wait on Hold.
 */
function looseAfter(live: Lesson[], after: Lesson[], u: Held): Set<string> {
  const was = live.flatMap((l) => l.modules), now = after.flatMap((l) => l.modules);
  const into = new Set(wiresOf(now).map((w) => w.to));
  const there = new Set(was.map((m) => m.id));
  const out = new Set<string>();
  for (const w of wiresOf(was)) {
    if (into.has(w.to) || !there.has(w.to) || u.cards[w.to]?.now === null || out.has(w.to)) continue;
    out.add(w.to);
    for (const x of branchBelow(now, w.to)) out.add(x);
  }
  return out;
}

/** A follow-up put on Hold, as students keep it: the card as they have it, for no one new (those who began it keep it). */
function keptFor(live: Lesson[], m: Module): Module {
  const was = live.flatMap((l) => l.modules).find((x) => x.id === m.id) ?? m;
  return { ...was, audience: { kind: "student", studentId: "", studentIds: [] } };
}

export function Deck({ onSchedule, course, onRefresh, progress = {}, choices = {}, readOnly = false, view = "map", onView, me, held: serverHeld = NONE }: {
  /** Open the Schedule on a week or a lesson. */
  onSchedule?: (id: string) => void;
  /** Cards held back (lib/held.ts): the map shows them over the course; students don't have them. */
  held?: Held[];
  /** Who's looking (their email) and the course's owner: who gives feedback on a card. */
  me?: CourseState["me"];
  course: Course; connectors?: ConnectorInfo[]; readOnly?: boolean; onRefresh: () => unknown; progress?: ProgressMap; choices?: Record<string, Record<string, string>>;
  /** Only the course map now (the list of weeks became part of it). */
  view?: "map";
  onView?: (v: "map") => void;
}) {
  const [drafts, setDraftState] = useState<Record<string, Lesson>>({});
  // Lessons as students will have them once saved (what's held is apart, in `units`). The ref is for callbacks.
  const draftsNow = useRef(drafts);
  const setDrafts = (f: (d: Record<string, Lesson>) => Record<string, Lesson>) => { draftsNow.current = f(draftsNow.current); setDraftState(draftsNow.current); };
  const [units, setUnitState] = useState<Held[]>(serverHeld);
  const unitsNow = useRef(units);
  // The unit a card's open window adds to (or one being added on the map): every change made meanwhile is held in it.
  // The unit of a card just added, until it's held, dealt or gone.
  const [adding, setAdding] = useState<string | null>(null);
  // A card that couldn't be dealt for want of its right answer: its Answers show.
  const [unkeyed, setUnkeyed] = useState<{ id: string; at: number } | null>(null);
  const undecidedNow = useRef<() => boolean>(() => false);
  const win = useRef<{ unit: string } | null>(null);
  // What the open window's unit held when it opened.
  const openedWith = useRef<string | null>(null);
  const [editing, setEditing] = useState<{ lessonId: string; moduleId: string } | null>(null);
  // Opened from an answer on another card (the card it deals): where to go back to.
  // The cards opened from the editor (Edit this card, an answer's card), to go back and forward between, like a browser.
  const [navBack, setNavBack] = useState<string[]>([]);
  const [navFwd, setNavFwd] = useState<string[]>([]);
  // How each card's window was left while it's open (tab, what was open), so Back and Forward return to it as it was.
  const views = useRef(new Map<string, EditorView>());
  const restoring = useRef<string | null>(null);
  // A card or lesson the map should bring into view (set when moving there from the list or the editor).
  const [mapFocus, setMapFocus] = useState<{ id: string; at: number } | null>(null);
  /** Show a card or lesson on the course map. */
  const showOnMap = (id: string) => { setMapFocus({ id, at: clock() }); if (view !== "map") onView?.("map"); };
  const [editorOpen, setEditorOpen] = useState(false);
  // The card editor is a window over the map now, so the map's controls don't move aside for it.
  const [saving, setSaving] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Lessons whose last save didn't go through: tried again by themselves (sooner at first, then less often).
  const failed = useRef(new Set<string>());
  const retry = useRef<{ timer?: ReturnType<typeof setTimeout>; tries: number }>({ tries: 0 });
  const [retries, setRetries] = useState(0);
  function saveFailed(ids: string[], error?: string) {
    ids.forEach((id) => failed.current.add(id));
    setSaveError(error ?? "Couldn’t save");
    if (retry.current.timer) return;
    const wait = Math.min(30_000, 3000 * 2 ** retry.current.tries);
    retry.current.timer = setTimeout(retryNow, wait);
  }
  async function retryNow() {
    if (retry.current.timer) { clearTimeout(retry.current.timer); retry.current.timer = undefined; }
    const ids = [...failed.current];
    if (!ids.length) return;
    retry.current.tries++;
    setRetries(retry.current.tries);
    const r = await inTurn(ids, async () => {
      const sent = ids.map((id) => latest.current[id]).filter(Boolean);
      const b = sending(sent);
      const r = await op<{ ok?: boolean; error?: string }>(course.id, { op: "saveLessons", lessons: sent, bases: b.sent });
      if (r.ok === false) b.failed();
      return r;
    });
    if (r.ok === false) return saveFailed(ids, r.error);
    ids.forEach((id) => failed.current.delete(id));
    retry.current.tries = 0;
    setRetries(0);
    setSaveError(null);
    await onRefresh();
    await letGo();
  }
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const latest = useRef<Record<string, Lesson>>({});
  // What each lesson looked like on the server when this page started changing it. Sent with each save, so the server
  // keeps changes made meanwhile in another tab (or by a co-teacher) to cards this page didn't touch.
  const bases = useRef<Record<string, LessonBase>>({});
  // The latest copy from the server, also for a callback made earlier (the Undo in a message after deleting).
  const courseNow = useRef(course);
  useEffect(() => { courseNow.current = course; }, [course]);
  const serverLesson = (id: string) => courseNow.current.weeks.flatMap((w) => w.lessons).find((l) => l.id === id);
  const startFrom = (id: string) => { if (!bases.current[id]) { const l = serverLesson(id); if (l) bases.current[id] = baseOf(l); } };
  // Sending a lesson: the next save starts from what this one sent (an Undo right after a delete must count as a
  // change). If the save fails, the base it was sent with comes back.
  // One save at a time for each lesson: a later save waits for the one before it, so it starts from what really
  // reached the server (if the earlier one failed, the later one carries its changes too).
  const queue = useRef(new Map<string, Promise<unknown>>());
  const inTurn = <T,>(ids: string[], run: () => Promise<T>): Promise<T> => {
    const before = Promise.all(ids.map((id) => queue.current.get(id)));
    const p = before.then(run);
    const done = p.catch(() => undefined);
    ids.forEach((id) => queue.current.set(id, done));
    void done.then(() => ids.forEach((id) => { if (queue.current.get(id) === done) queue.current.delete(id); }));
    return p;
  };
  const sending = (list: Lesson[]) => {
    const sent = Object.fromEntries(list.filter((l) => bases.current[l.id]).map((l) => [l.id, bases.current[l.id]]));
    for (const l of list) bases.current[l.id] = baseOf(l);
    return { sent, failed: () => { for (const [id, b] of Object.entries(sent)) bases.current[id] = b; } };
  };
  // Edits wait a moment before they're saved. Leaving the page (closing the tab, reloading, typing another address)
  // sends whatever is still waiting at once, in a request that outlives the page; if that can't be done (a very big
  // lesson) or a save is still on its way, the browser asks before leaving.
  useEffect(() => {
    const flush = () => {
      for (const [id, t] of timers.current) {
        // keepalive requests are limited to 64 KB: a bigger lesson stays waiting, and leaving asks first.
        if (JSON.stringify(latest.current[id]).length > 60_000) continue;
        clearTimeout(t);
        void sendNow(id, true);
      }
      if (heldTimer.current && JSON.stringify(unitsNow.current).length < 60_000) void sendHeld(true);
    };
    const hidden = () => { if (document.visibilityState === "hidden") flush(); };
    const leaving = (e: BeforeUnloadEvent) => {
      flush();
      if (timers.current.size || heldTimer.current || undecidedNow.current()) { e.preventDefault(); e.returnValue = ""; }
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", leaving);
    return () => { document.removeEventListener("visibilitychange", hidden); window.removeEventListener("pagehide", flush); window.removeEventListener("beforeunload", leaving); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course.id]);
  const openRef = useRef(false);
  const pushedRef = useRef(false);

  useEffect(() => {
    const map = timers.current;
    const pending = latest.current;
    return () => {
      // Flush anything still waiting so no edit is lost when leaving the tab.
      map.forEach((t, id) => {
        clearTimeout(t);
        op(course.id, { op: "saveLesson", lesson: pending[id], base: bases.current[id] });
      });
    };
  }, [course.id]);

  const nextWeek = nextNumber(course.weeks.map((w) => w.title), "Week");
  const liveNow = () => courseNow.current.weeks.flatMap((w) => w.lessons.map((l) => draftsNow.current[l.id] ?? l));
  const shown = overlay(course.weeks.flatMap((w) => w.lessons.map((l) => drafts[l.id] ?? l)), units);
  const lessonOf = (id: string) => shown.find((l) => l.id === id)!;

  // —— Held cards: kept on the server as they change, apart from the course ——
  const sentHeld = useRef(new Map(serverHeld.map((h) => [h.id, mark(h)])));
  const heldTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const heldBusy = useRef(0);
  // Units dealt here: the server lets go of them once the cards themselves are saved.
  const dealt = useRef(new Set<string>());
  const setUnits = (next: Held[]) => {
    unitsNow.current = next;
    setUnitState(next);
    clearTimeout(heldTimer.current);
    heldTimer.current = setTimeout(() => void sendHeld(), 400);
  };
  async function sendHeld(keepalive = false) {
    clearTimeout(heldTimer.current);
    heldTimer.current = undefined;
    const put = unitsNow.current.filter((h) => sentHeld.current.get(h.id) !== mark(h));
    const drop = [...sentHeld.current.keys()].filter((id) => !unitsNow.current.some((h) => h.id === id) && !dealt.current.has(id));
    if (!put.length && !drop.length) return;
    const was = new Map(sentHeld.current);
    for (const h of put) sentHeld.current.set(h.id, mark(h));
    for (const id of drop) sentHeld.current.delete(id);
    setSaving((n) => n + 1);
    heldBusy.current++;
    const r = await op<{ ok?: boolean; error?: string }>(course.id, { op: "hold", put, drop }, { keepalive });
    heldBusy.current--;
    setSaving((n) => n - 1);
    if (r.ok === false) {
      sentHeld.current = was;
      setSaveError(r.error ?? "Couldn’t save");
      heldTimer.current ??= setTimeout(() => void sendHeld(), 4000);
      return;
    }
    if (!failed.current.size) setSaveError(null);
    if (!heldTimer.current) await onRefresh();
  }
  /** The server lets go of units whose cards are saved now. */
  async function letGo() {
    const ids = [...dealt.current];
    if (!ids.length || failed.current.size) return;
    const r = await op<{ ok?: boolean }>(course.id, { op: "hold", put: [], drop: ids });
    if (r.ok === false) return;
    ids.forEach((id) => sentHeld.current.delete(id));
    await onRefresh();
    ids.forEach((id) => dealt.current.delete(id));
  }
  // What another tab (or a co-teacher) holds, when nothing here is on its way.
  useEffect(() => {
    if (heldTimer.current || heldBusy.current) return;
    const next = serverHeld.filter((h) => !dealt.current.has(h.id));
    if (JSON.stringify(next) === JSON.stringify(unitsNow.current)) return;
    sentHeld.current = new Map(serverHeld.map((h) => [h.id, mark(h)]));
    unitsNow.current = next;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- taking the server's copy
    setUnitState(next);
  }, [serverHeld]);
  useEffect(() => () => { if (heldTimer.current) void sendHeld(); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []);
  /** Which cards are held now, for a version kept for later (undo): putting it back can't deal them. */
  const heldCards = () => Object.fromEntries(unitsNow.current.flatMap((h) => Object.keys(h.cards).map((id) => [id, h.id])));
  /** Take in changed lessons: what's held goes to its unit, and what comes back is for students. */
  function takeIn(list: Lesson[], into: string | null, keep: Record<string, string> = {}): Lesson[] {
    const live = liveNow();
    const r = split(list, live, unitsNow.current, into, keep);
    if (Object.keys(r.merged).length) for (const u of undoStack.current) if (u.unit && r.merged[u.unit]) u.unit = r.merged[u.unit];
    if (win.current && r.merged[win.current.unit]) win.current.unit = r.merged[win.current.unit];
    if (JSON.stringify(r.held) !== JSON.stringify(unitsNow.current)) setUnits(r.held);
    return r.lessons.filter((l) => JSON.stringify(l) !== JSON.stringify(live.find((x) => x.id === l.id)));
  }
  /** A card is about to be added, or a window to open: what changes from here on is held. */
  const takeHand = () => { if (readOnly) return; win.current ??= { unit: uid("h-") }; setAdding(win.current.unit); };
  const windowUnit = () => (curModule ? unitOf(unitsNow.current, curModule.id) : undefined);
  /** Deal: what this card's unit holds goes to students. */
  /** Changes on Hold to cards deleted since (by someone else, or another tab). */
  const goneSince = (us: Held[]) => { const live = new Set(liveNow().flatMap((l) => l.modules.map((m) => m.id))); return us.flatMap((u) => Object.entries(u.cards).filter(([id, c]) => c.from && c.now && !live.has(id)).map(([id, c]) => ({ u, id, title: c.now!.title }))); };
  /** Before dealing them: bring those back (students' work on them with them), or leave them out. */
  function askGone(us: Held[], then: (fixed: Held[]) => void): boolean {
    const g = goneSince(us);
    if (!g.length) return false;
    void choose({ title: g.length === 1 ? `“${g[0].title || "A card"}” was deleted` : `${g.length} cards were deleted`, body: "They were deleted since your change to them went on Hold. Bring them back with your change (students' work on them comes back too), or deal without them?", options: [{ id: "back", label: "Bring back", main: true }, { id: "out", label: "Deal without them" }] }).then((pick) => {
      if (!pick) return; // (Closed: nothing dealt, nothing changed.)
      const yes = pick === "back";
      const fixed = us.map((u) => { const cards = { ...u.cards }; for (const x of g.filter((y) => y.u === u)) { if (yes) { const { from: _f, ...c } = cards[x.id]; cards[x.id] = c; } else delete cards[x.id]; } return { ...u, cards }; }); // eslint-disable-line @typescript-eslint/no-unused-vars
      setUnits(unitsNow.current.map((h) => fixed.find((f) => f.id === h.id) ?? h));
      then(fixed.filter((u) => Object.keys(u.cards).length));
    });
    return true;
  }
  function deal(u = windowUnit(), title = curModule?.title || "the card", stay = false): boolean {
    if (u && askGone([u], ([f]) => { if (f) deal(f, title, stay); })) return false;
    // A question whose right answer isn't marked would grade everyone wrong: it's marked first.
    const bare = u && Object.values(u.cards).find((c) => c.now && needsKey(c.now));
    if (bare?.now) {
      toast(`Mark the right answer${curModule?.id === bare.now.id ? "" : ` on “${bare.now.title || "the card"}”`} first`, { icon: "quiz", tone: "plain" });
      setUnkeyed({ id: bare.now.id, at: clock() });
      if (!openRef.current || curModule?.id !== bare.now.id) edit(bare.lesson, bare.now.id);
      return false;
    }
    if (u) {
      const word = isNew() ? "Dealt" : "Updated";
      const live = liveNow(), full = overlay(live, unitsNow.current);
      const ids = new Set([...full, ...live].filter((l) => l.modules.some((m) => u.cards[m.id]) || Object.values(u.cards).some((c) => c.lesson === l.id)).map((l) => l.id));
      // Options left blank go now (while they're being written, they stay in the window).
      const ready = (m: Module) => (u.cards[m.id] ? asDealt(settle(withoutBlanks(m))) : m);
      // A follow-up whose last wire this cuts would go to everyone: it goes on Hold instead (with what only it deals).
      const loose = looseAfter(live, full.map((l) => ({ ...l, modules: l.modules.map(ready) })), u);
      for (const l of full) if (l.modules.some((m) => loose.has(m.id))) ids.add(l.id);
      const list = full.filter((l) => ids.has(l.id)).map((l) => ({ ...l, modules: l.modules.map((m) => (loose.has(m.id) ? keptFor(live, m) : ready(m))) }));
      const paged = paging(list, u.cards);
      dealt.current.add(u.id);
      setAdding(null);
      win.current = null;
      setUnits(unitsNow.current.filter((h) => h.id !== u.id));
      // Undo takes a deal back in one step; steps made in this window are part of it.
      const others = overlay(live, unitsNow.current).filter((l) => ids.has(l.id));
      undoStack.current = undoStack.current.filter((x) => x.unit !== u.id).map((x) => ({ ...x, lessons: overlay(x.lessons, [u], true), held: less(x.held, u) }));
      const step: Step = { lessons: others, at: 0, label: `${word} “${title}”`, when: Date.now(), held: heldCards() };
      undoStack.current.push(step);
      redoStack.current = [];
      syncCounts();
      void changeMany(list, false).then(() => { if (loose.size) holdLoose(full, loose, step); return letGo(); });
      toast(paged ? `${word} “${title}”. ${pageWords(paged)}` : `${word} “${title}”`, { icon: "layers", action: paged ? { label: "Undo", run: () => backOnHold(step, u) } : undefined });
    }
    if (!stay) closeEditor();
    return true;
  }
  /**
   * Follow-ups that lost their last wire, on Hold: left as they were they'd go to everyone. Students who have begun one
   * keep it (it stays in the course for no one new: keptFor); the card as it was waits on Hold, to deal to everyone.
   * (After the save.) Undo of `step` takes them off Hold again.
   */
  function holdLoose(full: Lesson[], loose: Set<string>, step: Step) {
    const cards: Held["cards"] = {};
    for (const l of full) l.modules.forEach((m, i) => { if (loose.has(m.id)) cards[m.id] = { lesson: l.id, after: l.modules[i - 1]?.id ?? null, now: m, from: l.id }; });
    // (One already waiting with changes of its own stays in its unit.)
    const fresh = Object.fromEntries(Object.entries(cards).filter(([id]) => !unitOf(unitsNow.current, id)));
    const made: Held[] = Object.keys(fresh).length ? [{ id: uid("h-"), at: Date.now(), kept: true, ...(me?.email ? { by: me.email } : {}), cards: fresh }] : [];
    setUnits([...unitsNow.current.map((h) => (Object.keys(h.cards).some((id) => loose.has(id)) ? { ...h, kept: true } : h)), ...made]);
    if (made.length) step.loose = made;
    void sendHeld();
  }
  /**
   * A change made on the map. One that cuts a live follow-up's last wire puts that card on Hold (with what only it
   * deals), as Update does from the card's window; Undo brings it back.
   */
  function mapChange(l: Lesson) {
    if (win.current || readOnly) return change(l);
    const live = liveNow(), full = overlay(live, unitsNow.current).map((x) => (x.id === l.id ? l : x));
    const loose = looseAfter(live, full, { id: "", at: 0, cards: {} });
    if (!loose.size) return change(l);
    const list = full.filter((x) => x.id === l.id || x.modules.some((m) => loose.has(m.id))).map((x) => ({ ...x, modules: x.modules.map((m) => (loose.has(m.id) ? keptFor(live, m) : m)) }));
    rememberAll(list);
    const step = undoStack.current[undoStack.current.length - 1];
    const names = full.flatMap((x) => x.modules).filter((m) => loose.has(m.id)).map((m) => m.title || "A card");
    void changeMany(list, false).then(() => holdLoose(full, loose, step));
    toast(names.length === 1 ? `“${names[0]}” went on Hold: nothing deals it now` : `${names.length} cards went on Hold: nothing deals them now`, { icon: "layers", action: { label: "Undo", run: undo } });
  }
  /** Deal several things on Hold at once. What has a question with no right answer marked stays. */
  function dealMany(us: Held[], record = true) {
    if (askGone(us, (fixed) => dealMany(fixed, record))) return;
    const bare = us.filter((u) => Object.values(u.cards).some((c) => c.now && needsKey(c.now))), go = us.filter((u) => !bare.includes(u));
    const cards = (list: Held[]) => list.reduce((n, u) => n + newIn(u), 0);
    const first = bare.length ? Object.values(bare[0].cards).find((c) => c.now && needsKey(c.now)) : undefined;
    const marking = first ? { label: "Open it", run: () => { setUnkeyed({ id: first.now!.id, at: clock() }); edit(first.lesson, first.now!.id); } } : undefined;
    const waits = bare.length ? `Mark the right answer on “${first!.now!.title || "the card"}”${bare.length > 1 ? ` and ${bare.length - 1} more` : ""} first` : "";
    if (!go.length) { if (waits) toast(waits, { icon: "quiz", tone: "plain", action: marking }); return; }
    const n = cards(go), what = `${n} card${n === 1 ? "" : "s"}`, live = liveNow(), full = overlay(live, unitsNow.current);
    const dealing: Held = { id: uid("h-"), at: 0, cards: Object.assign({}, ...go.map((u) => u.cards)) };
    const ids = new Set([...full, ...live].filter((l) => l.modules.some((m) => dealing.cards[m.id])).map((l) => l.id));
    const list = full.filter((l) => ids.has(l.id)).map((l) => ({ ...l, modules: l.modules.map((m) => (dealing.cards[m.id] ? asDealt(settle(withoutBlanks(m))) : m)) }));
    const paged = paging(list, dealing.cards);
    // Undo puts them back on Hold: the lessons as students had them, and what was held.
    if (record) redoStack.current = [];
    undoStack.current = undoStack.current.map((x) => ({ ...x, held: less(x.held, dealing), lessons: overlay(x.lessons, [dealing], true) }));
    undoStack.current.push({ lessons: live.filter((l) => ids.has(l.id)), at: 0, label: `Dealt ${what}`, when: Date.now(), held: {}, back: go });
    syncCounts();
    for (const u of go) dealt.current.add(u.id);
    setUnits(unitsNow.current.filter((h) => !go.includes(h)));
    void changeMany(list, false).then(letGo);
    toast([`Dealt ${what}`, paged && pageWords(paged), waits].filter(Boolean).join(". "), { icon: "layers", action: marking ?? (paged ? { label: "Undo", run: undo } : undefined) });
  }
  /** The toast's Undo for a card that went out as a Page: back on Hold as it was (Choices), off students. */
  function backOnHold(step: Step, u: Held) {
    const i = undoStack.current.lastIndexOf(step);
    if (i >= 0) undoStack.current.splice(i, 1);
    void undeal({ ...step, back: [{ ...u, kept: true }] });
  }
  /** How many of the cards being dealt went out as a Page (a Choices card with nothing asked but something in it). */
  function paging(list: Lesson[], cards: Held["cards"]) {
    return list.reduce((n, l) => n + l.modules.filter((m) => cards[m.id]?.now && pageInstead(cards[m.id].now!) && kindOf(m) === "answer").length, 0);
  }
  /** Undo a deal of several: held again first (so nothing is ever in neither place), then taken from students. */
  async function undeal(step: Step) {
    const back = step.back!.map((u) => ({ ...u, id: uid("h-") }));
    redoStack.current.push({ lessons: [], held: {}, deal: back.map((u) => u.id) });
    syncCounts();
    const gone = new Set(back.flatMap((u) => Object.keys(u.cards))), was = new Map(step.lessons.map((l) => [l.id, l]));
    const held: Held = { id: "", at: 0, cards: Object.assign({}, ...back.map((u) => u.cards)) };
    const list = liveNow().filter((l) => was.has(l.id)).map((l) => without({ ...l, modules: l.modules.filter((m) => !gone.has(m.id) || was.get(l.id)!.modules.some((x) => x.id === m.id)) }, held, step.lessons));
    setUnits([...unitsNow.current, ...back]);
    await sendHeld();
    await changeMany(list, false, {}, true);
  }
  const less = (held: Record<string, string>, u: Held) => Object.fromEntries(Object.entries(held).filter(([id]) => !u.cards[id]));
  /** What was done in this window goes: the unit as it was when the window opened, or nothing held. */
  function letDrop(u: Held | undefined) {
    const now = u && unitsNow.current.find((h) => h.id === u.id);
    if (!now) return;
    const was = openedWith.current ? { ...now, cards: JSON.parse(openedWith.current) as Held["cards"] } : null;
    const live = liveNow();
    undoStack.current = undoStack.current.filter((x) => x.unit !== now.id || was).map((x) => (was ? x : { ...x, lessons: x.lessons.map((l) => without(l, now, live)), held: less(x.held, now) }));
    redoStack.current = [];
    syncCounts();
    setUnits(unitsNow.current.flatMap((h) => (h.id !== now.id ? [h] : was ? [was] : [])));
  }
  function discard(then?: () => void, u = windowUnit()) {
    closeEditor();
    // The window closes with its card as it is, then the card goes back.
    setTimeout(() => { letDrop(u); then?.(); }, 320);
  }
  const isNew = () => !!curModule && !liveNow().some((l) => l.modules.some((m) => m.id === curModule.id));
  /** Hold: this card waits, for whenever it's opened again. */
  function keep() {
    setAdding(null);
    const u = windowUnit();
    if (u && !u.kept) setUnits(unitsNow.current.map((h) => (h === u ? { ...h, kept: true } : h)));
    return u;
  }
  /** Back to the map with the card held: students don't get it, and it's here to go on with. */
  function hold(fromHistory = false) {
    const was = windowUnit()?.kept, u = keep(), title = curModule?.title || "the card";
    closeEditor(fromHistory);
    if (u && !was && isNew()) toast(`Holding “${title}”. Students don’t have it yet.`, { icon: "layers", tone: "plain" });
  }
  /** The window has changes to a card students have, not updated: they're updated or discarded, never left half done. */
  const undecided = () => { const u = windowUnit(); return !!u && !isNew() && openedWith.current !== JSON.stringify(u.cards); };
  // (With no real students yet, nobody has the card: what's changed simply goes in, with nothing to ask.)
  const noStudents = !course.students.some((s) => !s.demo);
  const updateOrDiscard = (title = curModule?.title): Promise<string | null> => noStudents ? Promise.resolve("update") : choose({ title: `Update “${title || "this card"}”?`, options: [
    { id: "discard", label: "Discard changes", danger: true },
    { id: "update", label: "Update", main: true },
  ] });
  useEffect(() => { undecidedNow.current = () => openRef.current && undecided(); });
  /** Leaving the window (the ✕, a press outside, Esc, Back). A card students don't have yet is held. */
  /** A card with other versions (lib/versions.ts), looked through in the window: the picked one goes back on the map. */
  function backToPickedVersion(): Module | undefined {
    const v = curModule?.versions;
    if (!cur || !curModule || !v || v.at === v.picked) return curModule;
    const l = lessonNow(cur.id) ?? cur, back = backToPicked(l.modules.find((x) => x.id === curModule.id) ?? curModule);
    change({ ...l, modules: l.modules.map((x) => (x.id === curModule.id ? back : x)) });
    return back;
  }
  async function leave(then?: () => void) {
    const shown = backToPickedVersion();
    if (!undecided()) { hold(); return then?.(); }
    const what = await updateOrDiscard(shown?.title);
    if (!what) return;
    if (what === "update") { if (!deal()) return; } else discard();
    then?.();
  }
  /** Going to another card in the open window. */
  async function leaveFor(go: () => void) {
    const shown = backToPickedVersion();
    if (!undecided()) { keep(); return go(); }
    const what = await updateOrDiscard(shown?.title);
    if (!what) return;
    if (what === "update") { if (!deal(windowUnit(), undefined, true)) return; } else letDrop(windowUnit());
    requestAnimationFrame(() => go());
  }

  // Card trees reach across lessons, so labels and the editor look at every card in the course.
  const courseCards = shown.flatMap((l) => l.modules);

  // Undo and redo cover changes to lessons and their cards (not adding weeks or lessons). Quick edits to the same
  // lesson, like typing, count as one step.
  // Each step holds every lesson it changed: an edit that spans lessons (a card and its follow-ups) undoes as one.
  // Each step also says what it was and when, for the history list beside Undo.
  const undoStack = useRef<Step[]>([]);
  const redoStack = useRef<{ lessons: Lesson[]; held: Record<string, string>; unit?: string; deal?: string[]; shape?: Step; loose?: Held[]; away?: string[] }[]>([]);
  const [counts, setCounts] = useState({ undo: 0, redo: 0 });
  // The steps as state (for the history list), mirrored from the stack whenever it changes.
  const [steps, setSteps] = useState<{ label: string; when: number }[]>([]);
  const [historyOpen, setHistoryOpen] = useState<"bar" | "editor" | null>(null);
  const syncCounts = () => { setCounts({ undo: undoStack.current.length, redo: redoStack.current.length }); setSteps(undoStack.current.map(({ label, when }) => ({ label, when }))); };
  /** Remember a lesson as it was, for Undo. Quick edits to the same lesson count as one step. */
  function remember(next: Lesson, unit = win.current?.unit) {
    const prev = lessonOf(next.id);
    const last = undoStack.current[undoStack.current.length - 1];
    if (!(last && last.unit === unit && last.lessons.length === 1 && last.lessons[0].id === next.id && clock() - last.at < 1000)) undoStack.current = [...undoStack.current, { lessons: [prev], at: clock(), label: describeChange([prev], [next]), when: Date.now(), held: heldCards(), unit }].slice(-100);
    else { last.at = clock(); last.when = Date.now(); last.label = describeChange(last.lessons, [next]); }
    redoStack.current = [];
    syncCounts();
  }
  function rememberAll(list: Lesson[], unit = win.current?.unit) {
    const before = list.map((l) => lessonOf(l.id));
    undoStack.current = [...undoStack.current, { lessons: before, at: 0, label: describeChange(before, list), when: Date.now(), held: heldCards(), unit }].slice(-100);
    redoStack.current = [];
    syncCounts();
  }
  /** Put lessons back to a saved state without recording it (Undo and Redo). */
  const restore = (list: Lesson[], held: Record<string, string>) => (list.length === 1 ? change(list[0], false, held) : void changeMany(list, false, held));
  function change(shownNext: Lesson, record = true, keep: Record<string, string> = {}, into = win.current?.unit ?? null) {
    startFrom(shownNext.id);
    if (record) remember(shownNext, into ?? undefined);
    const [next] = takeIn([shownNext], into, keep);
    if (!next) return;
    latest.current[next.id] = next;
    setDrafts((d) => ({ ...d, [next.id]: next }));
    const t = timers.current.get(next.id);
    if (t) clearTimeout(t);
    else setSaving((n) => n + 1);
    timers.current.set(next.id, setTimeout(() => sendNow(next.id), 600));
  }
  /**
   * Change several lessons at once and save them in one go (deleting a card with its follow-ups in a later lesson,
   * undoing that, or a new card in one lesson wired from another). Saved separately, the server could see a wire to
   * a card that isn't there yet and drop it.
   */
  async function changeMany(all: Lesson[], record = true, keep: Record<string, string> = {}, raw = false, into = win.current?.unit ?? null) {
    if (!all.length) return;
    all.forEach((l) => startFrom(l.id));
    if (record) rememberAll(all, into ?? undefined);
    // (`raw`: the lessons as students have them, not as the map shows them. `into`: the unit new cards are held in.)
    const list = raw ? all : takeIn(all, into, keep);
    if (!list.length) return;
    for (const l of list) latest.current[l.id] = l;
    setDrafts((d) => ({ ...d, ...Object.fromEntries(list.map((l) => [l.id, l])) }));
    let waiting = 0;
    for (const l of list) {
      const t = timers.current.get(l.id);
      if (t) { clearTimeout(t); timers.current.delete(l.id); waiting++; }
    }
    setSaving((n) => n - waiting + 1);
    let sent: Lesson[] = [];
    const r = await inTurn(list.map((l) => l.id), async () => {
      sent = list.map((l) => latest.current[l.id]);
      const b = sending(sent);
      const r = await op<{ ok?: boolean; error?: string }>(course.id, { op: "saveLessons", lessons: sent, bases: b.sent });
      if (r.ok === false) b.failed();
      return r;
    });
    setSaving((n) => n - 1);
    if (r.ok === false) return saveFailed(sent.map((l) => l.id), r.error);
    sent.forEach((l) => failed.current.delete(l.id));
    if (!failed.current.size) setSaveError(null);
    await onRefresh();
    for (const l of sent) if (latest.current[l.id] === l) delete bases.current[l.id];
    setDrafts((d) => {
      const n = { ...d };
      for (const l of sent) if (n[l.id] === l && latest.current[l.id] === l) delete n[l.id];
      return n;
    });
  }
  async function sendNow(id: string, keepalive = false) {
    timers.current.delete(id);
    let sent = latest.current[id];
    // Leaving the page can't wait in line: it goes at once.
    const r = await (keepalive ? (f: () => Promise<{ ok?: boolean; error?: string }>) => f() : (f: () => Promise<{ ok?: boolean; error?: string }>) => inTurn([id], f))(async () => {
      sent = latest.current[id];
      const b = sending([sent]);
      const r = await op<{ ok?: boolean; error?: string }>(course.id, { op: "saveLesson", lesson: sent, base: b.sent[id] }, { keepalive });
      if (r.ok === false) b.failed();
      return r;
    });
    setSaving((n) => n - 1);
    if (r.ok === false) {
      // Keep the edit on screen, say so, and try again by itself.
      return saveFailed([id], r.error);
    }
    failed.current.delete(id);
    if (!failed.current.size) setSaveError(null);
    await onRefresh();
    if (latest.current[id] === sent) delete bases.current[id];
    // Once the server has this version, show the server's copy again (so edits made elsewhere appear).
    setDrafts((d) => (d[id] === sent && latest.current[id] === sent ? Object.fromEntries(Object.entries(d).filter(([k]) => k !== id)) : d));
  }

  /** Go back to how the course was before step `i` of the history (undoing it and everything after it). */
  function undoTo(i: number) {
    for (let k = undoStack.current.length; k > i; k--) undo();
  }
  // Undos and redos go one after another: some of them wait for the server.
  const turns = useRef<Promise<unknown>>(Promise.resolve());
  const pause = () => new Promise((r) => setTimeout(r, 30));
  function inOrder(f: () => Promise<void> | void) { turns.current = turns.current.then(f).then(pause).catch((e) => console.error(e)); }
  /** A lesson as the map shows it this moment (undoing several steps at once, the page hasn't redrawn in between). */
  const lessonNow = (id: string) => overlay(liveNow(), unitsNow.current).find((l) => l.id === id);
  const shapeNow = (): Shape => ({ weeks: courseNow.current.weeks.map((w) => ({ ...w, lessons: w.lessons.map((l) => draftsNow.current[l.id] ?? l) })), current: courseNow.current.currentLessonId, held: unitsNow.current });
  /** What's typed and not saved yet, saved. */
  async function flushAll() {
    for (const [id, t] of [...timers.current]) { clearTimeout(t); await sendNow(id); }
    if (heldTimer.current) await sendHeld();
  }
  /** Do something to the weeks and lessons themselves, as a step that can be undone. */
  async function structural<T extends { ok?: boolean; error?: string }>(label: string, f: () => Promise<T>): Promise<T> {
    await turns.current;
    await flushAll();
    const from = shapeNow(), r = await f();
    if (r.ok === false) return r;
    await onRefresh();
    await pause();
    undoStack.current = [...undoStack.current, { lessons: [], at: 0, label, when: Date.now(), held: {}, shape: { from, to: shapeNow() } }].slice(-100);
    redoStack.current = [];
    syncCounts();
    return r;
  }
  async function reshape(to: Shape, from: Shape): Promise<boolean> {
    await flushAll();
    const days = (x: Shape) => new Map(x.weeks.flatMap((w) => [[w.id, w.date] as const, ...w.lessons.map((l) => [l.id, l.date] as const)])), was = days(from);
    const dates = Object.fromEntries([...days(to)].filter(([id, d]) => was.has(id) && was.get(id) !== d).map(([id, d]) => [id, d ?? null]));
    const ids = (x: Shape) => x.weeks.flatMap((w) => [w.id, ...w.lessons.map((l) => l.id)]), has = new Set(ids(to)), had = new Set(ids(from));
    const add = ids(to).filter((id) => !had.has(id)), gone = ids(from).filter((id) => !has.has(id));
    const r = await op<{ ok?: boolean; error?: string }>(course.id, { op: "structure", weeks: to.weeks, current: to.current, add, gone, dates });
    if (r.ok === false) { toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" }); return false; }
    for (const id of [...add, ...gone]) { delete latest.current[id]; delete bases.current[id]; }
    await onRefresh();
    await pause();
    // What was on Hold in the lessons that are back.
    const back = to.held.filter((h) => Object.values(h.cards).some((c) => add.includes(c.lesson)) && !unitsNow.current.some((u) => Object.keys(u.cards).some((id) => h.cards[id])));
    if (back.length) { back.forEach((h) => sentHeld.current.delete(h.id)); setUnits([...unitsNow.current, ...back]); await sendHeld(); }
    return true;
  }
  // Undo of putting copies down: every copy it takes off the map flies back into its place in The Zone, from where it
  // was. Right after the last copy was put down (the holding area closed with it), the holding area comes back with
  // them. Redo puts them down again (and the holding area goes again).
  const undo = () => inOrder(async () => {
    const c = closedTray.current, depth = undoStack.current.length, reopen = !!c && depth === c.depth;
    const t = reopen ? c!.t : copyingNow.current;
    const was = new Map<string, DOMRect>();
    for (const x of t?.items ?? []) { const r = document.querySelector(`[data-node="${CSS.escape(x.id)}"]`)?.getBoundingClientRect(); if (r?.width) was.set(x.id, r); }
    await undoOne();
    const cards = [...was].filter(([id]) => !document.querySelector(`[data-node="${CSS.escape(id)}"]`)).map(([id, r]) => ({ id, x: r.left, y: r.top, w: r.width }));
    const returning = cards.length ? { cards, at: Date.now() } : undefined;
    if (reopen) {
      closedTray.current = null;
      reopened.current = c!.closed ? undoStack.current.length : null;
      setCopying({ ...c!.t, min: false, returning });
    } else if (returning) setCopying((z) => (z ? { ...z, returning } : z));
  });
  const redo = () => inOrder(async () => {
    await redoOne();
    // (Once the page has the redone lessons.)
    await new Promise((r) => setTimeout(r, 60));
    const t = copyingNow.current;
    // Redo of Close The Zone: it closes again.
    if (t && reopened.current != null && undoStack.current.length === reopened.current + 1) {
      reopened.current = null;
      closedTray.current = { t, depth: undoStack.current.length, closed: true };
      setCopying(null);
      return;
    }
    if (t && !t.locked) {
      const here = new Set(lessonsNow.current().flatMap((l) => l.modules.map((m) => m.id)));
      if (liveItems(t).every((x) => here.has(x.id))) { closedTray.current = { t, depth: undoStack.current.length, last: t.items.find((x) => x.id === lastPlaced.current)?.id ?? t.root }; setCopying(null); }
    }
  });
  async function undoOne() {
    const u = undoStack.current.pop();
    if (!u) return;
    if (u.back) return undeal(u);
    if (u.shape) {
      if (await reshape(u.shape.from, u.shape.to)) redoStack.current.push({ lessons: [], held: {}, shape: u }); else undoStack.current.push(u);
      return syncCounts();
    }
    // (Follow-ups it put on Hold come off it first: they go back where they were, not into what's held.)
    if (u.loose) setUnits(unitsNow.current.filter((h) => !u.loose!.some((x) => x.id === h.id)));
    redoStack.current.push({ lessons: u.lessons.map((l) => lessonNow(l.id) ?? l), held: heldCards(), unit: u.unit, loose: u.loose, away: u.away });
    restore(u.lessons, u.held);
    if (u.away?.length) setCopying((t) => (t ? { ...t, away: [...new Set([...(t.away ?? []), ...u.away!])], items: t.items.map((x) => (x.gone?.why === "home" && u.away!.includes(x.id) ? { ...x, gone: undefined } : x)) } : t));
    syncCounts();
  }
  async function redoOne() {
    const r = redoStack.current.pop();
    if (!r) return;
    if (r.deal) { dealMany(unitsNow.current.filter((h) => r.deal!.includes(h.id)), false); return syncCounts(); }
    if (r.shape) {
      if (await reshape(r.shape.shape!.to, r.shape.shape!.from)) undoStack.current.push(r.shape); else redoStack.current.push(r);
      return syncCounts();
    }
    const now = r.lessons.map((l) => lessonNow(l.id) ?? l);
    undoStack.current.push({ lessons: now, at: 0, label: describeChange(now, r.lessons), when: Date.now(), held: heldCards(), unit: r.unit, loose: r.loose, away: r.away });
    restore(r.lessons, r.held);
    if (r.away?.length) setCopying((t) => (t ? { ...t, away: (t.away ?? []).filter((x) => !r.away!.includes(x)), items: t.items.map((x) => (x.moved && r.away!.includes(x.id) ? { ...x, gone: { why: "home" as const } } : x)) } : t));
    if (r.loose) { r.loose.forEach((h) => sentHeld.current.delete(h.id)); setUnits([...unitsNow.current, ...r.loose]); }
    syncCounts();
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      // One undo for everything, the card editor's changes included.
      // Text fields keep their own undo.
      const t = e.target;
      if (t instanceof Element && t.closest("input, textarea, select, [contenteditable=true]")) return;
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });
  // The undo, redo and save status sit in the row with the tabs, which the page leaves room for.
  const [statusSlot, setStatusSlot] = useState<HTMLElement | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the slot is part of the page around the deck
  useEffect(() => setStatusSlot(document.getElementById("deck-status")), []);

  // Long-press a card: that week's cards show a delete button until the teacher is done.
  const [trashWeek, setTrashWeek] = useState<string | null>(null);
  useEffect(() => {
    if (!trashWeek) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setTrashWeek(null);
    // A click anywhere that isn't a card (or the delete box) ends delete mode.
    const away = (e: PointerEvent) => {
      const t = e.target;
      if (t instanceof Element && (t.closest('[role="button"][aria-label^="Edit "]') || t.closest("[data-confirm]"))) return;
      setTrashWeek(null);
    };
    window.addEventListener("keydown", k);
    window.addEventListener("pointerdown", away);
    return () => {
      window.removeEventListener("keydown", k);
      window.removeEventListener("pointerdown", away);
    };
  }, [trashWeek]);
  /** Every lesson in the course, in order, with unsaved edits. */
  const mapWeeks = course.weeks.map((w) => ({ ...w, lessons: w.lessons.map((l) => lessonOf(l.id)) }));
  const mapUnits = unitsIn(mapWeeks), mapNumbers = lessonNumbers(mapWeeks), weekShown = new Map(marked(mapWeeks).map((w) => [w.id, w.title]));
  const mapCopied = new Map(copiedUnits(mapWeeks));
  /**
   * A new lesson or week for one answer (or score range) to deal. It takes the number of what the other answers deal, so
   * they're versions of the same week; else the number after the card's own, beside whatever has it.
   */
  async function addUnit(kind: "lesson" | "week", port: { from: string; q: string; option: number }): Promise<string | null> {
    const unit = port.q === DONE ? mapUnits.get(port.from) : undefined;
    const weeks = mapWeeks, wi = weeks.findIndex((w) => (unit ? w.id === unit.week : w.lessons.some((l) => l.modules.some((m) => m.id === port.from))));
    if (wi < 0) return null;
    const here = weeks[wi], src = here.lessons.find((l) => (unit ? unit.lessons.includes(l.id) : l.modules.some((m) => m.id === port.from)))!;
    const twin = unit ? undefined : wiresOf(src).filter((w) => w.from === port.from && w.q === port.q && w.option !== port.option).map((w) => mapUnits.get(w.to)).find((u) => u?.kind === kind);
    let r: { ok?: boolean; error?: string; weekId?: string; lessonId?: string };
    if (kind === "week") {
      const own = numberIn(here.title), like = twin ? weeks.find((w) => w.id === twin.id)! : undefined;
      const name = (like && numberIn(like.title)) ?? (own ? own.replace(/\d+$/, (d) => String(Number(d) + 1)) : `Week ${nextWeek}`);
      const last = weeks.filter((w) => numberIn(w.title)?.toLowerCase() === name.toLowerCase()).pop() ?? like ?? here;
      r = await structural(`Added ${name}`, () => op(course.id, { op: "addWeek", title: name, after: (weeks.indexOf(last) < wi ? here : last).id, off: true }));
    } else {
      const w = (twin && weeks.find((x) => x.lessons.some((l) => l.id === twin.id))) || here;
      const n = twin ? mapNumbers.get(twin.id)!.n : mapNumbers.get(src.id)!.n + 1;
      const last = w.lessons.filter((l) => mapNumbers.get(l.id)!.n === n && (w !== here || w.lessons.indexOf(l) > w.lessons.indexOf(src))).pop();
      r = await structural("Added a lesson", () => op(course.id, { op: "addLesson", weekId: w.id, after: (last ?? src).id, off: true, ...(last ? { n } : {}) }));
    }
    if (r.ok === false) { toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" }); return null; }
    await onRefresh();
    return (kind === "week" ? r.weekId : r.lessonId) ?? null;
  }
  /** Lessons and weeks that would be left on no path without these cards. */
  const losesPath = (ids: string[]) => { const gone = new Set(ids), ws = [...wiresOf(allLessons().flatMap((l) => l.modules)), ...flowsOf(mapWeeks)]; return [...mapUnits.values()].filter((u) => !gone.has(u.id) && ws.some((w) => w.to === u.id) && ws.every((w) => w.to !== u.id || gone.has(w.from))).map((u) => u.title); };
  const pathNote = (ids: string[]) => { const t = losesPath(ids); return t.length ? ` ${t.map((x) => `“${x}”`).join(" and ")} will be on no path: nobody gets ${t.length === 1 ? "it" : "them"} until an answer deals ${t.length === 1 ? "it" : "them"} again.` : ""; };
  const allLessons = () => course.weeks.flatMap((w) => w.lessons.map((l) => lessonOf(l.id)));
  /**
   * Delete a card and the follow-ups only it deals (they'd otherwise go to everyone), in whichever lessons they are,
   * and unhook any wires to them. Returns those lessons as they were, to restore.
   */
  // The last deletion's trash entry, so Undo can take it back out of the trash.
  const lastTrash = useRef<string | null>(null);
  const lastHeld = useRef<Record<string, string>>({});
  function deleteCard(id: string): Lesson[] {
    const lessons = allLessons();
    const { before, after, gone } = deleteCardIn(lessons, id);
    // Keep what went in the map's trash bin: each card, where it sat, and the answers that dealt it.
    const all = lessons.flatMap((l) => l.modules);
    const entry: TrashEntry = {
      id: uid("t-"), at: Date.now(), title: all.find((m) => m.id === id)?.title || "Untitled card",
      lessons: before.map((l) => ({ lessonId: l.id, lessonTitle: l.title, cards: l.modules.map((m, index) => ({ m, index })).filter((x) => gone.has(x.m.id)) })).filter((x) => x.cards.length),
      inbound: wiresOf(all).filter((w) => gone.has(w.to) && !gone.has(w.from)).map((w) => keptWire(all, w)),
    };
    lastTrash.current = entry.id;
    lastHeld.current = heldCards();
    if (entry.lessons.some((x) => x.cards.some((c) => lastHeld.current[c.m.id]))) entry.held = true;
    keepOrPutBack(entry, before);
    if (after.length === 1) change(after[0]);
    else changeMany(after);
    return before;
  }
  /** Delete several cards at once (picked on the map): one step to undo, one entry in the trash. */
  function deleteCards(ids: string[]): Lesson[] {
    const original = allLessons();
    let lessons = original;
    const gone = new Set<string>();
    for (const id of ids) {
      if (gone.has(id)) continue;
      const res = deleteCardIn(lessons, id);
      res.gone.forEach((x) => gone.add(x));
      const by = new Map(res.after.map((l) => [l.id, l]));
      lessons = lessons.map((l) => by.get(l.id) ?? l);
    }
    const changed = lessons.filter((l, i) => l !== original[i]);
    const before = original.filter((l, i) => l !== lessons[i]);
    const all = original.flatMap((l) => l.modules);
    const entry: TrashEntry = {
      id: uid("t-"), at: Date.now(), title: `${gone.size} cards`,
      lessons: before.map((l) => ({ lessonId: l.id, lessonTitle: l.title, cards: l.modules.map((m, index) => ({ m, index })).filter((x) => gone.has(x.m.id)) })).filter((x) => x.cards.length),
      inbound: wiresOf(all).filter((w) => gone.has(w.to) && !gone.has(w.from)).map((w) => keptWire(all, w)),
    };
    lastTrash.current = entry.id;
    lastHeld.current = heldCards();
    if (entry.lessons.some((x) => x.cards.some((c) => lastHeld.current[c.m.id]))) entry.held = true;
    keepOrPutBack(entry, before);
    if (changed.length === 1) change(changed[0]); else if (changed.length) changeMany(changed);
    return before;
  }
  /** Into the trash; if the trash won't take it (too big, say), the cards weren't really deleted: they're put back. */
  function keepOrPutBack(entry: TrashEntry, before: Lesson[]) {
    const held = lastHeld.current;
    void op<{ ok?: boolean; error?: string; trashFull?: string[] }>(course.id, { op: "trashPut", entry }).then((r) => {
      // The trash is full: older things had to go to make room. Said, not done quietly.
      if (r.ok !== false && r.trashFull?.length) toast(`The trash was full, so ${r.trashFull.length === 1 ? `“${r.trashFull[0]}” is` : `${r.trashFull.length} older things are`} gone for good to make room.`, { icon: "trash", tone: "plain" });
      if (r.ok !== false) return;
      if (before.length === 1) change(before[0], true, held); else void changeMany(before, true, held);
      toast(`Not deleted: ${r.error ?? "it couldn’t be kept in the trash"}. Delete fewer cards at a time.`, { icon: "x", tone: "bad" });
    });
  }
  const deletedToast = (title: string, before: Lesson[]) => {
    const tid = lastTrash.current, held = lastHeld.current;
    toast(`Deleted “${title}”`, { icon: "trash", tone: "plain", action: { label: "Undo", run: () => { if (before.length === 1) change(before[0], true, held); else void changeMany(before, true, held); if (tid) void op(course.id, { op: "trashDrop", id: tid }); toast(`Restored “${title}”`); } } });
  };
  /** Put cards from the trash back where they were (or at the end of the first lesson, if theirs is gone). */
  async function restoreTrash(e: TrashEntry) {
    // Put back on the server, where it was: Undealt, waiting for Deal.
    await flushAll();
    const r = await op<{ ok?: boolean; error?: string; notes?: string[] }>(course.id, { op: "trashRestore", id: e.id });
    if (r.ok === false) return toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" });
    await onRefresh();
    // (What came back differently: another lesson, a wire that couldn't be made, a date that had passed.)
    toast([`“${e.title}” is back, Undealt. Deal it when it’s ready.`, ...(r.notes ?? [])].join(" "), { icon: "reset" });
  }
  /**
   * A copy of a card (a bundle with copies of its cards), held, right after it; opened in its place unless `open` is
   * false (Duplicate on a card held on the map). A card that leads to others asks first: just it, or it with them.
   */
  function duplicateCard(id: string, alone = false, open = true) {
    const l = allLessons().find((x) => x.modules.some((m) => m.id === id)), m = l?.modules.find((x) => x.id === id);
    if (!l || !m) return;
    // One copy of a card at a time: while its copies wait in the holding area, it isn't copied again.
    if (copying && groupsOf(copying).some((g) => g.from === id)) return void toast("Its copies are waiting in The Zone. Place them, or close The Zone, first.", { icon: "copy", tone: "plain" });
    if (!alone) { const tree = treeOf(allLessons(), id); if (tree.length > 1) { setCopyAsk({ id, tree, open }); return; } }
    // While the holding area is open, a copy goes there too (under what's there), flying in off the card on the map.
    if (copying) {
      const r = document.querySelector(`[data-node="${CSS.escape(id)}"]`)?.getBoundingClientRect();
      return addCopies(id, true, r ? [{ x: r.left, y: r.top, w: r.width }] : undefined, false);
    }
    const block = withCards(m), ids = new Set(block.map((x) => x.id));
    // (Just this card: its lines to the cards it deals aren't copied.)
    const { copies } = cloneCards(l.modules.filter((x) => ids.has(x.id)), true);
    const next = [...l.modules], last = Math.max(...next.map((x, k) => (ids.has(x.id) ? k : -1)));
    next.splice(last + 1, 0, ...copies);
    // On the map, the copy is pulled out of the card it's copied from (CourseMap).
    setPulled({ from: m.id, to: copies[0].id, at: Date.now() });
    if (!open) {
      // (On Hold, as it says: kept at once, not a card still being made, so its Hold tag shows when its window opens.)
      const unit = uid("h-");
      change({ ...l, modules: next }, true, {}, unit);
      setUnits(unitsNow.current.map((h) => (h.id === unit && !h.kept ? { ...h, kept: true } : h)));
      toast(`Duplicated “${m.title || "the card"}”, on Hold`, { icon: "copy", action: { label: "Undo", run: undo } });
      return;
    }
    win.current = { unit: uid("h-") };
    openedWith.current = null;
    setAdding(win.current.unit);
    change({ ...l, modules: next });
    setEditing({ lessonId: l.id, moduleId: copies[0].id });
    toast("Duplicated. You’re now editing the copy.", { icon: "layers" });
  }
  // Duplicating a card with the cards it leads to (lib/copytree.ts): asked first, then the copies wait in the map's
  // holding area until each is dragged into a lesson, on Hold there (one unit for the lot).
  const [pulled, setPulled] = useState<{ from: string; to: string; at: number } | null>(null);
  const [copyAsk, setCopyAsk] = useState<{ id: string; tree: CopyItem[]; open?: boolean } | null>(null);
  const [copying, setCopying] = useState<(CopyTree & { unit: string; /** Locked: it stays open when every card in it is placed (or it's empty). */ locked?: boolean; /** Folded away into its small self over the map. */ min?: boolean; returning?: { cards: { id: string; x: number; y: number; w: number }[]; at: number }; entering?: { at: number; from: { id: string; x: number; y: number; w: number }[]; add?: boolean; mini?: boolean; slots?: boolean; source?: string } }) | null>(null);
  const copyingNow = useRef(copying);
  useEffect(() => { copyingNow.current = copying; });
  // The Zone outlives a reload: kept in this browser, for this course, as it is (not its animations). Read back once
  // the page is up (the server's page has none), against the course as it is then: a card brought in from the map
  // that's gone since, and a waiting line from a card that's gone, are let go.
  const zoneKey = `qh-zone:${course.id}`;
  const zoneRead = useRef(false);
  useEffect(() => {
    let kept: typeof copying = null;
    try { kept = JSON.parse(localStorage.getItem(zoneKey) ?? "null"); } catch {}
    if (!kept?.items || !kept.cards) return;
    const here = new Set(allLessons().flatMap((l) => l.modules.map((m) => m.id)));
    const gone = new Set(kept.items.filter((x) => x.moved && !here.has(x.id)).flatMap((x) => [x.id, ...x.members]));
    const z = { ...kept, entering: undefined, returning: undefined,
      items: kept.items.filter((x) => !gone.has(x.id)), cards: kept.cards.filter((c) => !gone.has(c.id)),
      away: kept.away?.filter((x) => here.has(x)), pending: kept.pending?.filter((p) => here.has(p.from)) };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read from the browser once the page is up
    if (z.items.length || z.locked) setCopying(z);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    // (Not on the first run, as the page comes up: The Zone kept from before hasn't been read back into it yet.)
    if (!zoneRead.current) { zoneRead.current = true; return; }
    try {
      if (copying) localStorage.setItem(zoneKey, JSON.stringify({ ...copying, entering: undefined, returning: undefined }));
      else localStorage.removeItem(zoneKey);
    } catch {}
  }, [copying, zoneKey]);
  /** The holding area as it was when its last copy was put down (and it closed), to come back on Undo. */
  const closedTray = useRef<{ t: CopyTree & { unit: string; locked?: boolean; min?: boolean }; depth: number; last?: string; closed?: boolean } | null>(null);
  /** A card in The Zone being edited (its window open): its changes stay in The Zone, kept until it's placed. */
  const [zoneEdit, setZoneEdit] = useState<{ id: string; open: boolean } | null>(null);
  const openZoneCard = (id: string) => {
    if (editorOpen) closeEditor();
    setZoneEdit({ id, open: false });
    requestAnimationFrame(() => requestAnimationFrame(() => setZoneEdit((z) => (z?.id === id ? { id, open: true } : z))));
  };
  const closeZoneEdit = () => { setZoneEdit((z) => (z ? { ...z, open: false } : z)); setTimeout(() => setZoneEdit((z) => (z && !z.open ? null : z)), 320); };
  /** The Zone brought back by Undo after Close The Zone: Redo of that step closes it again. */
  const reopened = useRef<number | null>(null);
  const lastPlaced = useRef<string | null>(null);
  /** `from`: where the Duplicate box's picture showed each card (in the tree's order), for them to fly from. */
  function startCopying(id: string, from?: { x: number; y: number; w: number }[]) {
    // (The box fades out as its cards fly off.)
    setTimeout(() => setCopyAsk(null), 230);
    if (copying) return addCopies(id, false, from, true);
    const t = copyTree(allLessons(), id);
    if (!t) return;
    if (editorOpen) closeEditor();
    const entering = from ? { at: Date.now(), from: t.items.map((it, i) => ({ id: it.id, ...(from[i] ?? { x: 0, y: 0, w: 0 }) })).filter((f) => f.w > 0) } : undefined;
    setCopying({ ...t, unit: uid("h-"), entering });
  }
  /**
   * A card (`one`: just it; else with the cards it leads to) copied into the holding area while it's open: a group of
   * its own under what's there, which it scrolls to. One copy flies in off the card (`mini`: from the Duplicate box's
   * picture); several get their places first, then fly into them.
   */
  function addCopies(id: string, one: boolean, from?: { x: number; y: number; w: number }[], mini = true) {
    const more = one ? copyOne(allLessons(), id) : copyTree(allLessons(), id);
    if (!more) return;
    setTimeout(() => setCopyAsk(null), 230);
    if (editorOpen) closeEditor();
    const many = more.items.length > 1;
    const entering = { at: Date.now(), add: true, mini, slots: many, source: mini ? undefined : id, from: more.items.map((it, i) => ({ id: it.id, ...(from?.[i] ?? { x: 0, y: 0, w: 0 }) })).filter((f) => f.w > 0) };
    setCopying((t) => (t ? { ...addGroup(t, more), entering, min: false } : t));
  }
  /** Where the copies are now (in a lesson, or still waiting): read from the lessons, so Undo and Redo keep it right. */
  const placedCopies = () => new Set(allLessons().flatMap((l) => l.modules.map((m) => m.id)).filter((id) => copying?.cards.some((c) => c.id === id) && !copying?.away?.includes(id)));
  /**
   * A card of the course dragged into The Zone: it stays where it is on the server (students keep it) until it's placed
   * from there (an ordinary move) or The Zone is closed (then it's deleted, to the Trash). A card in a bundle goes with
   * its bundle.
   */
  function moveToZone(id: string) {
    const t = copying;
    if (!t) return;
    const ls = allLessons(), all = ls.flatMap((l) => l.modules);
    const bundle = all.find((g) => g.type === "group" && g.members?.includes(id));
    const top = bundle?.id ?? id;
    if (t.cards.some((c) => c.id === top) && t.away?.includes(top)) return;
    if (ls.find((l) => l.modules.some((m) => m.id === top))?.shelf) return void toast("Cards on the Shelf stay there. Move it into a lesson first.", { icon: "layers", tone: "plain" });
    const more = movedIn(ls, top);
    if (!more) return;
    const ids = [top, ...more.items[0].members];
    // (Placed from The Zone before and dragged in again: its place there comes back.)
    if (t.cards.some((c) => c.id === top)) { setCopying({ ...t, away: [...(t.away ?? []), ...ids], items: t.items.map((x) => (x.id === top && x.gone?.why === "home" ? { ...x, gone: undefined } : x)) }); return; }
    setCopying({ ...addGroup(t, more, true), away: [...(t.away ?? []), ...ids], entering: { at: Date.now(), add: true, from: [] } });
    toast(`“${all.find((m) => m.id === top)?.title || "The card"}” is in The Zone. Students keep it where it was until you place it.`, { icon: "layers", tone: "plain" });
  }
  /** Why a copy can't go to that lesson: answers deal forward only, as for a card dragged on the map. */
  function whyNotPlace(t: CopyTree, item: CopyItem, to: string): string | null {
    const ls = allLessons(), at = (lid?: string) => ls.findIndex((l) => l.id === lid), ti = at(to);
    if (ls[ti]?.shelf) return "Copies go into a lesson, not the Shelf.";
    const block = new Set([item.id, ...item.members]);
    const home = (cid: string) => ls.find((l) => l.modules.some((x) => x.id === cid));
    const name = (lid: string) => mapUnits.get(lid)?.title ?? ls.find((l) => l.id === lid)?.title ?? "that lesson";
    const titleOf = (cid: string) => (t.cards.find((c) => c.id === cid) ?? ls.flatMap((l) => l.modules).find((x) => x.id === cid))?.title || "a card";
    for (const w of wiresOf(t.cards)) {
      if (block.has(w.from) && !block.has(w.to)) {
        const u = mapUnits.get(w.to);
        if (u) { const first = at(u.lessons[0]); if (first >= 0 && first <= ti) return `It deals “${u.title}”, so it has to come before that ${u.kind}.`; continue; }
        const h = home(w.to);
        if (h && at(h.id) < ti) return `It deals “${titleOf(w.to)}” in ${name(h.id)}, so it can’t come after that lesson.`;
      }
      if (block.has(w.to) && !block.has(w.from)) {
        const h = home(w.from);
        if (h && at(h.id) > ti) return `It’s dealt by “${titleOf(w.from)}” in ${name(h.id)}, so it can’t come before that lesson.`;
      }
    }
    // (A card moved in from the map: the lines into it and out of it that are on the course's cards, as a move on the map.)
    if (item.moved) {
      const zone = new Set(t.cards.map((c) => c.id));
      for (const w of wiresOf(ls.flatMap((l) => l.modules))) {
        if (block.has(w.to) && !block.has(w.from) && !zone.has(w.from)) {
          const h = home(w.from);
          if (h && at(h.id) > ti) return `It’s dealt by “${titleOf(w.from)}” in ${name(h.id)}, so it can’t come before that lesson.`;
        }
        if (block.has(w.from) && !block.has(w.to) && !zone.has(w.to) && !mapUnits.get(w.to)) {
          const h = home(w.to);
          if (h && at(h.id) < ti) return `It deals “${titleOf(w.to)}” in ${name(h.id)}, so it can’t come after that lesson.`;
        }
      }
    }
    // (A line drawn into it from a card of the course.)
    for (const p of t.pending ?? []) {
      if (!block.has(p.to)) continue;
      const h = home(p.from);
      if (h && at(h.id) > ti) return `It’s dealt by “${titleOf(p.from)}” in ${name(h.id)}, so it can’t come before that lesson.`;
    }
    return null;
  }
  /** Only the lessons that changed. */
  const changedOnly = (list: Lesson[], before: Lesson[]) => list.filter((l, i) => l !== before[i]);
  /** A copy dragged from the holding area into a lesson (before that card; null: at the end), on Hold there. */
  function placeCopy(id: string, to: string, before: string | null) {
    const t = copying, item = t?.items.find((x) => x.id === id);
    if (!t || !item) return;
    const why = whyNotPlace(t, item, to);
    if (why) return void toast(`Can’t put it there. ${why}`, { icon: "split", tone: "plain" });
    const ls = allLessons();
    // (A card moved in from the map is moved back into the course as any card is: students keep it as it was. A copy
    // goes on Hold, with The Zone's other copies.)
    const lastStep = undoStack.current[undoStack.current.length - 1];
    void changeMany(changedOnly(placeIn(ls, t, id, to, before), ls), true, {}, false, item.moved ? null : t.unit);
    // (The step just recorded, if there is one: undone, a card moved in from the map goes back into The Zone.)
    const newStep = undoStack.current[undoStack.current.length - 1];
    if (item.moved && newStep && newStep !== lastStep) newStep.away = [item.id, ...item.members];
    lastPlaced.current = id;
    const placed = placedCopies();
    [item.id, ...item.members].forEach((x) => placed.add(x));
    // Lines into it from the course are on those cards now: no longer waiting. A card moved in from the map is back in a
    // lesson (where it was put).
    // (A card from the map, back on the map: The Zone keeps no place for it; Undo puts it back in The Zone.)
    if (t.pending?.some((p) => placed.has(p.to)) || t.away?.some((x) => placed.has(x)) || item.moved) setCopying((c) => (c ? { ...c, pending: (c.pending ?? []).filter((p) => !placed.has(p.to)), away: c.away?.filter((x) => !placed.has(x)), items: item.moved ? c.items.map((x) => (x.id === item.id ? { ...x, gone: { why: "home" as const } } : x)) : c.items } : c));
    // All of them in lessons (but what was deleted there): the holding area goes (unless it's locked).
    if (!t.locked && liveItems(t).every((x) => placed.has(x.id))) {
      closedTray.current = { t: { ...t }, depth: undoStack.current.length, last: id };
      setCopying(null);
      const n = liveItems(t).length;
      toast(`Copied ${n} card${n === 1 ? "" : "s"}, on Hold. Deal them when they’re ready.`, { icon: "layers" });
    }
  }
  /** A placed copy back into the holding area. */
  function callBack(id: string) {
    const t = copying, item = t?.items.find((x) => x.id === id);
    if (!t || !item) return;
    if (item.moved) { setCopying({ ...t, away: [...(t.away ?? []), item.id, ...item.members] }); return; }
    const ls = allLessons(), placed = placedCopies(), ids = new Set([item.id, ...item.members]);
    ids.forEach((x) => placed.delete(x));
    // Lines into it from cards of the course wait again (taken off those cards meanwhile, put back if it's placed again).
    const mine = new Set(t.cards.map((c) => c.id));
    const back = wiresOf(ls.flatMap((l) => l.modules)).filter((w) => ids.has(w.to) && !mine.has(w.from)).map((w) => ({ from: w.from, q: w.q, option: w.option, to: w.to }));
    const t2 = back.length ? { ...t, pending: [...(t.pending ?? []), ...back] } : t;
    if (back.length) setCopying(t2);
    const next = ls.map((l) => (l.modules.some((m) => ids.has(m.id)) ? { ...l, modules: l.modules.filter((m) => !ids.has(m.id)) } : l));
    void changeMany(changedOnly(rewireAll(next, t2, placed), ls), true, {}, false, t.unit);
  }
  /** In the holding area: one moved along its row, deleted, bundled with another, or brought back. */
  const reorderCopy = (id: string, before: string | null) => setCopying((t) => (t ? reorderItem(t, id, before) : t));
  /** A copy put somewhere in The Zone. The first time, every card's place is kept as it is (so only this one moves). */
  const moveCopy = (id: string, p: { x: number; y: number }) => setCopying((t) => {
    if (!t) return t;
    const shown = t.items.filter((x) => x.gone?.why !== "home");
    const was = t.pos && Object.keys(t.pos).length ? t.pos : Object.fromEntries(trayLayout(shown, t.cards).at);
    return { ...t, pos: { ...was, [id]: p } };
  });
  // Each copy as it was made, kept the first time it's seen, so a change made in The Zone shows (its Copy tag goes).
  useEffect(() => {
    if (!copying || copying.cards.every((c) => copying.orig?.[c.id])) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the copies as made: kept once, beside them
    setCopying((t) => (t ? { ...t, orig: { ...Object.fromEntries(t.cards.map((c) => [c.id, sayOf(c)])), ...t.orig } } : t));
  }, [copying]);
  /** A bundle in The Zone changed from its fan: reordered, a card deleted, or one taken out to be a copy of its own. */
  const zoneFan = (bundle: string, members: string[], drop?: string, out?: string) => setCopying((t) => (t ? fanEdit(t, bundle, members, drop, out) : t));
  /** Tidy up: the cards back in their tree. */
  const tidyZone = () => setCopying((t) => (t ? { ...t, pos: undefined } : t));
  const removeCopy = (id: string) => setCopying((t) => (t ? removeItem(t, id) : t));
  const duplicateCopy = (id: string) => setCopying((t) => (t ? duplicateItem(t, id) : t));
  const restoreCopy = (id: string) => setCopying((t) => (t ? restoreItem(t, id) : t));
  /** `add` into a bundle with `into` (a new bundle in its place, if it isn't one). Returns the bundle's id. */
  function bundleCopy(into: string, add: string): string | null {
    const t = copying;
    if (!t) return null;
    const placed = placedCopies();
    const why = placed.has(into) || placed.has(add) ? "Only cards still here can be bundled here." : whyNotBundle(t, into, add);
    if (why) { toast(why, { icon: "layers", tone: "plain" }); return null; }
    const group: Module = { ...newCard("content", "Bundle"), type: "group", kind: "group", suit: "question" } as Module;
    const next = bundleItems(t, into, add, group);
    setCopying(next);
    return next.items.find((x) => x.gone?.why !== "bundled" && x.members.includes(add))?.id ?? null;
  }
  /** Lock The Zone open, or unlock it: unlocked with nothing left to place, it closes as it would have (Undo brings it back). */
  function toggleLock() {
    const t = copying;
    if (!t) return;
    if (!t.locked) return setCopying({ ...t, locked: true });
    const placed = placedCopies();
    if (liveItems(t).every((x) => placed.has(x.id))) {
      undoStack.current = [...undoStack.current, { lessons: [], at: 0, label: "Closed The Zone", when: Date.now(), held: heldCards() }].slice(-100);
      redoStack.current = []; syncCounts();
      closedTray.current = { t: { ...t, locked: false, min: false }, depth: undoStack.current.length, closed: true };
      setCopying(null);
      return;
    }
    setCopying({ ...t, locked: false });
  }
  /**
   * Close The Zone: what's still in it goes, and any changes made to it there with it; the cards already placed stay
   * where they were put (or go too, if the teacher says so). Undo brings The Zone back as it was.
   */
  async function closeZone() {
    const t = copying;
    if (!t) return;
    const placed = placedCopies(), n = liveItems(t).filter((x) => placed.has(x.id) && !x.moved).length;
    const awayItems = liveItems(t).filter((x) => x.moved && t.away?.includes(x.id)), rest = liveItems(t).filter((x) => !placed.has(x.id) && !x.moved).length;
    const cards = (k: number) => `${k} card${k === 1 ? "" : "s"}`;
    // Short, with what's lost in red: the cards that go, and those from the map, which go to the Trash.
    const red = (s: string) => <b className="font-semibold text-bad">{s}</b>;
    // ("Duplicated": they're copies, the cards they're copies of stay as they are.)
    const goes = rest ? <>{red(rest === 1 ? "You’ll lose the duplicated card" : `You’ll lose the ${rest} duplicated cards`)} that {rest === 1 ? "isn’t" : "aren’t"} in a lesson yet. </> : null;
    const away = awayItems.length ? <>{awayItems.length === 1 ? `“${t.cards.find((c) => c.id === awayItems[0].id)?.title || "The card"}”, from the map, ` : `The ${awayItems.length} cards from the map `}{red(awayItems.length === 1 ? "goes to the Trash" : "go to the Trash")} (students’ work on {awayItems.length === 1 ? "it" : "them"} is kept).</> : null;
    const done = (label: string, record: boolean) => {
      // (Cards moved in from the map go to the Trash, as a delete: Undo brings them, and The Zone, back.)
      if (awayItems.length) { const ids = awayItems.map((x) => x.id); deleteCards(ids); record = false; }
      // (An empty step when no lesson changed, so Undo has one to bring The Zone back with.)
      if (record) { undoStack.current = [...undoStack.current, { lessons: [], at: 0, label, when: Date.now(), held: heldCards() }].slice(-100); redoStack.current = []; syncCounts(); }
      closedTray.current = { t: { ...t, min: false }, depth: undoStack.current.length, closed: true };
      reopened.current = null;
      setCopying(null);
    };
    // (Or put it away for now: Minimize, beside Keep it open.)
    // (With the icons their buttons have in The Zone's header.)
    const later = [{ id: "keep", label: "Cancel" }, { id: "min", label: "Minimize", icon: <Corners in size={13} weight={2.2} /> }];
    if (!n) {
      if (rest || awayItems.length) {
        const p = await choose({ title: "Close The Zone?", body: <>{goes}{away}</>, options: [...later, { id: "close", label: "Close The Zone", main: true, danger: awayItems.length > 0, icon: <MagicHat /> }] });
        if (p === "min") return "min" as const;
        if (p !== "close") return;
      }
      done("Closed The Zone", true);
      return;
    }
    const pick = await choose({ title: "Close The Zone?", body: <>The {cards(n)} you placed stay{n === 1 ? "s" : ""}, on Hold. {goes}{away}</>,
      options: [...later, { id: "all", label: `Close, remove the ${n} placed too`, danger: true }, { id: "rest", label: `Close, keep the ${n} placed`, main: true }] });
    if (pick === "min") return "min" as const;
    if (pick === "rest") { done("Closed The Zone", true); toast(`Kept the ${cards(n)} you placed, on Hold`, { icon: "layers" }); }
    if (pick === "all") {
      // (Copies only: a card moved in from the map and placed again is the course's own.)
      const ls = allLessons(), gone = new Set(t.cards.filter((c) => !t.items.some((x) => x.moved && (x.id === c.id || x.members.includes(c.id)))).map((c) => c.id));
      const list = ls.filter((l) => l.modules.some((m) => gone.has(m.id))).map((l) => ({ ...l, modules: l.modules.filter((m) => !gone.has(m.id)) }));
      void changeMany(list, true, {}, false, t.unit);
      done("", false);
      toast("Closed The Zone, and took out the cards placed from it", { icon: "trash", tone: "plain", action: { label: "Undo", run: undo } });
    }
  }
  /**
   * Cards a Google file brought (Make it a card: Slides, a Form's sections) put right after the card being edited, in
   * one bundle with it (in its bundle, if it's in one); or taken away again (`remove`). Part of this window's changes.
   */
  function around(cardId: string, add: Module[], remove: string[] = [], name = "Bundle", card?: Module) {
    const l = allLessons().find((x) => x.modules.some((m) => m.id === cardId));
    if (l) change(placeAround(l, cardId, add, remove, name, card));
  }
  const aroundRef = useRef(around);
  useEffect(() => { aroundRef.current = around; });
  const dup = useRef(duplicateCard);
  useEffect(() => { dup.current = duplicateCard; });
  const del = useRef(deleteCard);
  useEffect(() => { del.current = deleteCard; });
  /** How many students have work on a card, or on the cards that go with it. */
  const workOn = (id: string) => { const ids = [...deleteCardIn(allLessons(), id).gone]; return course.students.filter((s) => ids.some((x) => hasBegun(progress[s.id]?.[x]))).length; };
  async function removeCard(_l: Lesson, m: Module) {
    const extra = branchBelow(allLessons().flatMap((l) => l.modules), m.id).length;
    if (!(await ask({ title: `Delete “${m.title}”?`, body: extra ? `The ${extra} follow-up card${extra === 1 ? "" : "s"} it deals go with it. Students’ work stays saved, and you can undo this.${pathNote([m.id])}` : `Students’ work on it stays saved, and you can undo this.${pathNote([m.id])}`, confirm: "Delete", danger: true }))) return;
    deletedToast(m.title, deleteCard(m.id));
  }


  function edit(lessonId: string, moduleId: string) {
    win.current = { unit: unitOf(unitsNow.current, moduleId)?.id ?? (openRef.current ? undefined : win.current?.unit) ?? uid("h-") };
    { const u = unitOf(unitsNow.current, moduleId); // (Changes left from a window that never closed, a crash say, count as made in this one.)
      openedWith.current = u && (isMapUnit(u) || Object.keys(u.cards).some((id) => !liveNow().some((l) => l.modules.some((m) => m.id === id)))) ? JSON.stringify(u.cards) : null; }
    const already = openRef.current;
    openRef.current = true;
    // Only step back on close if opening added the entry (not when the card came in with the address on load).
    if (!already) pushedRef.current = !new URLSearchParams(window.location.search).has("card");
    setEditing({ lessonId, moduleId });
    // The window is made first and only then opened, so building it doesn’t eat the start of its animation.
    if (already) setEditorOpen(true);
    else requestAnimationFrame(() => requestAnimationFrame(() => openRef.current && setEditorOpen(true)));
    // The open card is in the address, so the browser's Back button closes the editor.
    setCardParam(moduleId, { replace: already });
  }
  function closeEditor(fromHistory = false) {
    setUnkeyed(null);
    openRef.current = false;
    win.current = null;
    setNavBack([]); setNavFwd([]); views.current.clear();
    setEditorOpen(false);
    setTimeout(() => !openRef.current && setEditing(null), 500);
    if (!fromHistory) setCardParam(null, { back: pushedRef.current });
    pushedRef.current = false;
  }
  const [cardParam, setCardParam] = useUrlState("card");
  // Back pressed while the editor is open: the card leaves the address, so close the editor to match.
  useEffect(() => {
    if (cardParam !== null || !openRef.current) return;
    // It asks first: the window stays, and so does its address.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address changed under the window
    if (undecided() && editing) { setCardParam(editing.moduleId); pushedRef.current = true; void leave(); }
    else hold(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardParam]);
  // A card in the address when the course opens (a reload with the editor open, or a link to the card): open it again.
  const linkUsed = useRef(false);
  useEffect(() => {
    if (linkUsed.current) return;
    linkUsed.current = true;
    const id = cardParam;
    if (!id || readOnly) return;
    const l = allLessons().find((x) => x.modules.some((m) => m.id === id));
    setTimeout(() => (l ? edit(l.id, id) : setCardParam(null, { replace: true })), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addCard(l: Lesson, kind: CardKind) {
    const m = newCard(kind);
    takeHand();
    change({ ...l, modules: [...l.modules, m] });
    // It lands on the map first, then opens.
    setMapFocus({ id: m.id, at: clock() });
    setTimeout(() => edit(l.id, m.id), 600);
  }

  /** A card group with the cards in it (and in its groups); any other card by itself. */
  function withCards(m: Module): Module[] {
    const all = m.type === "group" ? allLessons().find((x) => x.modules.some((y) => y.id === m.id))?.modules ?? [] : [];
    const ids = new Set([m.id]);
    for (const id of ids) all.find((x) => x.id === id)?.members?.forEach((c) => ids.add(c));
    return [m, ...all.filter((x) => x.id !== m.id && ids.has(x.id))];
  }
  /** What a saved copy would hold, to tell whether it has changed. */
  const contentOf = (m: Module) => withCards(m).map(lookOfContent).join();

  /** Save to my cards: one card, or a card group with its cards, or (from a lesson's menu) a whole lesson. */
  async function saveToLibrary(m: Module | null, lesson?: Lesson) {
    const l = lesson ?? (m ? allLessons().find((x) => x.modules.some((y) => y.id === m.id)) : undefined);
    const body = lesson
      ? { name: lesson.title, kind: "lesson", modules: lesson.modules }
      : m && m.type === "group" && l
        ? { name: m.title, kind: "group", modules: withCards(m) }
        : { module: m, name: m?.title };
    Object.assign(body, { from: { course: course.id, title: course.title } });
    // A card (or group) already in Saved cards: pressed again, it's taken out.
    if (m && !lesson && m.collected) {
      const gone = await fetch("/api/library", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: m.collected }) }).then((x) => ({ ok: x.ok, missing: x.status === 404 })).catch(() => ({ ok: false, missing: false }));
      if (!gone.ok && !gone.missing) return toast("Couldn’t take it out of Saved cards", { icon: "x", tone: "bad" });
      if (gone.ok) {
        await loadLibrary(true);
        if (l) { const now = lessonOf(l.id); change({ ...now, modules: now.modules.map((x) => (x.id === m.id ? { ...x, collected: undefined } : x)) }, false, {}, unitOf(unitsNow.current, m.id)?.id ?? null); }
        toast(`“${m.title || "The card"}” is out of Saved cards`, { icon: "star", tone: "plain", action: { label: "Undo", run: () => { const now = allLessons().flatMap((x) => x.modules).find((x) => x.id === m.id); if (now) void saveToLibrary({ ...now, collected: undefined }); } } });
        return;
      }
    }
    const r = await fetch("/api/library", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ ok: false }));
    if (!r.ok) return toast(r.error ?? "Couldn’t save it", { icon: "x", tone: "bad" });
    await loadLibrary(true);
    // One card or group: it remembers it's in My cards, so changing it later asks whether to update that copy too.
    if (m && !lesson && l && r.card?.id) {
      const now = lessonOf(l.id);
      // Only where its copy is, not a change for students.
      change({ ...now, modules: now.modules.map((x) => (x.id === m.id ? { ...x, collected: r.card.id } : x)) }, false, {}, unitOf(unitsNow.current, m.id)?.id ?? null);
      if (openedAs.current?.id === m.id) openedAs.current = { id: m.id, was: contentOf(m) };
    }
    toast(`Saved${lesson ? ` “${lesson.title}” and its ${lesson.modules.length} cards` : ""}. To use it in any of your courses, press + Card on a lesson, then Saved cards.`, { icon: "star" });
  }

  /** Put a collected card's newest version in My cards. False when it isn't there any more (then it's collected anew). */
  async function updateCollected(m: Module, quiet = false): Promise<boolean> {
    const r = await fetch("/api/library", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(m.type === "group" ? { id: m.collected, name: m.title, modules: withCards(m) } : { id: m.collected, module: m }) }).then((x) => x.json()).catch(() => ({ ok: false }));
    if (!r.ok) {
      if (!quiet) toast(r.error ?? "Couldn’t save it to Saved cards", { icon: "x", tone: "bad" });
      return false;
    }
    await loadLibrary(true);
    if (openedAs.current?.id === m.id) openedAs.current = { id: m.id, was: contentOf(m) };
    toast(`Saved the changes to “${m.title || "the card"}” in Saved cards`, { icon: "star" });
    return true;
  }

  // The card open in the panel as it was when it opened. Once it's let go (closed, or another card opened), a card that
  // came from My cards (or was collected) and has changed asks whether My cards should have the changes too.
  const openedAs = useRef<{ id: string; was: string } | null>(null);
  useEffect(() => {
    const id = editorOpen ? editing?.moduleId : undefined;
    const prev = openedAs.current;
    const find = (x: string) => allLessons().flatMap((l) => l.modules).find((m) => m.id === x);
    if (prev && prev.id !== id) {
      const m = find(prev.id);
      // (Not for changes that are only held.)
      if (m?.collected && contentOf(m) !== prev.was && !readOnly && !unitOf(unitsNow.current, m.id)) {
        // (Not when the saved copy has them already: Olive updated it.)
        void loadLibrary(true).then((saved) => {
          const s = saved.find((x) => x.id === m.collected);
          if (s && !s.set && m.type !== "group" && lookOfContent({ ...m, ...s.module, id: m.id } as Module) === lookOfContent(m) && lookOfContent(s.module as Module) === lookOfContent({ ...(s.module as Module), ...m })) return;
          return ask({ title: `Update the saved copy?`, body: `“${m.title || "This card"}” is in Saved cards. Save these changes there too, so the next copy you put down has them? Copies already in your courses stay as they are.`, confirm: "Save to Saved cards", cancel: "Not now" })
            .then((yes) => { if (yes) updateCollected(m); });
        });
      }
    }
    if (id && prev?.id !== id) { const m = find(id); openedAs.current = m ? { id, was: contentOf(m) } : null; }
    else if (!id) openedAs.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorOpen, editing?.moduleId]);

  /** A copy of a week or a lesson, on Hold; the map goes to it. */
  async function duplicate(op_: "duplicateWeek" | "duplicateLesson", id: string, what: string) {
    const r = await structural<{ ok?: boolean; error?: string; weekId?: string; lessonId?: string }>(`Duplicated ${what}`, () => op(course.id, op_ === "duplicateWeek" ? { op: op_, weekId: id, hold: true } : { op: op_, lessonId: id, hold: true }));
    const made = r.weekId ?? r.lessonId;
    if (!made) return toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" });
    showOnMap(made);
    toast(`Duplicated ${what}, on Hold`, { icon: "layers" });
  }

  /** Delete a lesson or a whole week, after asking: into the trash for 30 days (and Undo). Students' work on the cards stays saved. */
  async function remove(what: "lesson" | "week", id: string, title: string, cards: number) {
    const lessons = what === "week" ? course.weeks.find((x) => x.id === id)?.lessons.length ?? 0 : 1;
    const n = (k: number, word: string) => `${k} ${word}${k === 1 ? "" : "s"}`;
    const items = what === "week" ? [n(lessons, "lesson"), cards ? n(cards, "card") : ""].filter(Boolean) : cards ? [n(cards, "card")] : [];
    const one = items.length === 1 && /^1 /.test(items[0]);
    const ok = await ask({
      title: `Delete “${title}”?`,
      body: `${pathNote((what === "week" ? course.weeks.find((x) => x.id === id)?.lessons ?? [] : [lessonOf(id)]).flatMap((l) => [l.id, id, ...lessonOf(l.id).modules.map((m) => m.id)])).trimStart()}${items.length ? `Its ${items.join(" and ")} ${one ? "goes" : "go"} with it. ` : ""}Students’ work on its cards stays saved. It waits in the trash for 30 days.`,
      confirm: "Delete", danger: true,
    });
    if (!ok) return;
    const r = await structural(`Deleted “${title}”`, () => op<{ ok?: boolean; error?: string }>(course.id, what === "week" ? { op: "deleteWeek", weekId: id } : { op: "deleteLesson", lessonId: id }));
    if (r.ok === false) return toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" });
    await onRefresh();
    toast(`Deleted “${title}”`, { icon: "trash", tone: "plain" });
  }

  /** A card onto the Shelf (made for it, if there's none yet), or off it: back to the lesson it came from. (lib/shelf.ts) */
  async function shelve(m: Module, to?: string) {
    const off = !!allLessons().find((l) => l.modules.some((x) => x.id === m.id))?.shelf;
    await flushAll();
    const r = await op<{ ok?: boolean; error?: string; lessonId?: string }>(course.id, { op: off ? "offShelf" : "toShelf", moduleId: m.id, ...(to ? { lessonId: to } : {}) });
    if (r.ok === false) return void toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" });
    await onRefresh();
    showOnMap(m.id);
    const into = off ? lessonOf(r.lessonId ?? "")?.title ?? "its lesson" : "the Shelf";
    toast(off ? `Took “${m.title || "the card"}” off the Shelf, into ${into}` : `Put “${m.title || "the card"}” on the Shelf: students keep it all term`, { icon: "shelf", tone: "plain", action: { label: "Undo", run: async () => {
      const back = await op<{ ok?: boolean; error?: string }>(course.id, { op: off ? "toShelf" : "offShelf", moduleId: m.id });
      if (back.ok === false) return void toast(back.error ?? "That didn’t work", { icon: "x", tone: "bad" });
      await onRefresh();
    } } });
  }
  /** The card Move to is moving right now (the editor follows it; it isn't gone). */
  const movingCard = useRef<string | null>(null);
  // (The lessons as they are now, for an Undo pressed later: the toast keeps the function it was made with.)
  const lessonsNow = useRef(allLessons);
  useEffect(() => { lessonsNow.current = allLessons; });
  /** Why a card can't go to that lesson: answers deal cards forward only (as on the map, where it's dragged). */
  function whyNotMove(id: string, toId: string): string | null {
    const ls = allLessons(), at = (lid?: string) => ls.findIndex((l) => l.id === lid), ti = at(toId);
    const home = (cid: string) => ls.find((l) => l.modules.some((x) => x.id === cid));
    const titleOf = (cid: string) => ls.flatMap((l) => l.modules).find((x) => x.id === cid)?.title || "a card";
    for (const w of wiresOf(ls.flatMap((l) => l.modules))) {
      if (w.to === id) { const f = home(w.from); if (f && at(f.id) > ti) return `It’s dealt by “${titleOf(w.from)}” in ${f.title}, so it can’t come before that lesson.`; }
      if (w.from !== id) continue;
      const u = mapUnits.get(w.to);
      if (u) { const first = at(u.lessons[0]); if (first >= 0 && first <= ti) return `It deals “${u.title}”, so it has to come before that ${u.kind}.`; continue; }
      const t = home(w.to);
      if (t && at(t.id) < ti) return `It deals “${titleOf(w.to)}” in ${t.title}, so it can’t come after that lesson.`;
    }
    return null;
  }
  /** Move to (the card's ⋯ menu): the card to the end of another lesson, without dragging; Undo puts it back where it was. */
  async function moveTo(m: Module, toId: string) {
    await flushAll();
    const ls = allLessons(), from = ls.find((l) => l.modules.some((x) => x.id === m.id));
    if (!from || from.id === toId) return;
    const why = whyNotMove(m.id, toId);
    if (why) return void toast(`Can’t move it there. ${why}`, { icon: "split", tone: "plain" });
    // (Where it was: before the card after it, for Undo.)
    const i = from.modules.findIndex((x) => x.id === m.id);
    const after = from.modules.slice(i + 1).find((x) => !branchBelow(from.modules, m.id).includes(x.id))?.id ?? null;
    const changed = applyMove(ls, m.id, toId, null);
    if (!changed.length) return;
    movingCard.current = m.id;
    edit(toId, m.id);
    await changeMany(changed);
    showOnMap(m.id);
    setTimeout(() => { if (movingCard.current === m.id) movingCard.current = null; }, 1500);
    toast(`Moved “${m.title || "the card"}” to ${lessonOf(toId)?.title ?? "another lesson"}`, { icon: "layers", action: { label: "Undo", run: async () => {
      const back = applyMove(lessonsNow.current(), m.id, from.id, after);
      if (!back.length) return;
      movingCard.current = m.id;
      if (editing?.moduleId === m.id) edit(from.id, m.id);
      await changeMany(back);
      showOnMap(m.id);
      setTimeout(() => { if (movingCard.current === m.id) movingCard.current = null; }, 1500);
    } } });
  }
  async function addLesson(weekId: string) {
    // The server names it by its place in the course and renumbers the "Lesson N"s after it.
    const r = await structural<{ ok?: boolean; error?: string; lessonId?: string }>("Added a lesson", () => op(course.id, { op: "addLesson", weekId }));
    if (r.lessonId) showOnMap(r.lessonId);
    toast("Added a lesson");
  }

  /** First in a lesson's or a week's menu, while cards in it wait on Hold: deals them all. */
  const dealItem = (mine: { units: Held[]; n: number }): [string, () => void][] => {
    // (Cards back from the trash are Undealt; others on Hold are hold cards.)
    const what = mine.units.every((h) => h.back) ? "undealt" : mine.units.some((h) => h.back) ? "waiting" : "hold";
    return mine.n ? [[mine.n === 1 ? `Deal 1 ${what} card` : `Deal all ${mine.n} ${what} cards`, () => dealMany(mine.units)]] : [];
  };
  /** Beside a lesson's name on the map: Today, when it is, and its actions. */
  const lessonBar = (lid: string) => {
    const l = lessonOf(lid);
    const w = course.weeks.find((x) => x.lessons.some((y) => y.id === lid));
    if (!w) return null;
    const isToday = l.id === course.currentLessonId;
    const mine = heldAmong(l.modules.map((m) => m.id));
    const items: [string, () => void][] = [
      ...dealItem(mine),
      ["Duplicate lesson", () => duplicate("duplicateLesson", l.id, `“${l.title}”`)],
      ...(course.weeks.reduce((n, x) => n + x.lessons.length, 0) > 1 ? [["Delete lesson…", () => void remove("lesson", l.id, l.title, l.modules.filter((m) => m.type !== "group").length)] as [string, () => void]] : []),
    ];
    return (
      <span className="flex flex-none items-center gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
        {onSchedule && dates.get(l.id) && !(isToday && dates.get(l.id)!.date === localDay()) && (
          <button data-lesson-date={l.id} onClick={() => onSchedule(l.id)} title="Open the Schedule" className="press inline-flex h-6 flex-none items-center rounded-full px-2 text-[11.5px] text-ink-2 hover:bg-white hover:text-ink">{shortDate(dates.get(l.id)!.date)}</button>
        )}
        {isToday && !((dates.get(l.id)?.date ?? "") > localDay()) && <span className="chip h-6 gap-1.5 bg-ok/10 px-2 text-[11.5px] text-ok"><span className="h-1.5 w-1.5 rounded-full bg-ok" />Today</span>}
        {!readOnly && <More label={`${l.title} actions`} items={items} />}
      </span>
    );
  };

  /** Beside a week's name on the map: its actions. */
  const weekBar = (wid: string) => {
    const w = course.weeks.find((x) => x.id === wid);
    if (!w) return null;
    const start = starts.get(wid);
    const days = start ? dayRange(start.date, weekEnd(start.date, starts.values())) : !readOnly && w === course.weeks[0] ? "Set dates" : "";
    const when = days && onSchedule && (
      <button data-week-dates={wid} onPointerDown={(e) => e.stopPropagation()} onClick={() => onSchedule(wid)} title="Open the Schedule" aria-label={`${start ? `Dates of ${w.title}: ${days}` : "Set dates"}, open the Schedule`}
        className={`press inline-flex h-6 flex-none items-center gap-1 rounded-full px-2 text-[11.5px] hover:bg-white hover:text-ink ${start ? "text-ink-2" : "text-ink-3"}`}><Icon name="calendar" size={11} />{days}</button>
    );
    if (readOnly) return when;
    const name = (weekShown.get(wid) ?? w.title).split(" · ")[0];
    const mine = heldAmong(w.lessons.flatMap((x) => lessonOf(x.id).modules.map((m) => m.id)));
    return (
      <span className="flex flex-none items-center gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
        {when}
        <More label={`${name} actions`} items={[
          ...dealItem(mine),
          [`Duplicate ${name}`, () => duplicate("duplicateWeek", wid, `“${w.title}”`)],
          ...(course.weeks.length > 1 ? [[`Delete ${name}…`, () => void remove("week", wid, weekShown.get(wid) ?? w.title, w.lessons.reduce((n, x) => n + x.modules.filter((m) => m.type !== "group").length, 0))] as [string, () => void]] : []),
        ]} />
      </span>
    );
  };

  // For the map: which cards are held, and whether students have an earlier version of them.
  const liveIds = new Set(course.weeks.flatMap((w) => w.lessons.flatMap((l) => (drafts[l.id] ?? l).modules.map((m) => m.id))));
  /** The new cards a unit holds. (A group isn't counted beside its own new cards.) */
  const newIn = (u: Held) => Object.entries(u.cards).filter(([id, c]) => c.now && !liveIds.has(id) && !(c.now.type === "group" && c.now.members?.some((m) => u.cards[m]?.now && !liveIds.has(m)))).length;
  /** What's on Hold among these cards (new ones; the ones they need come along), and how many cards that deals. */
  const heldAmong = (ids: string[]) => {
    const set = new Set(ids), us = units.filter((h) => Object.entries(h.cards).some(([id, c]) => c.now && set.has(id) && !liveIds.has(id)));
    return { units: us, n: us.reduce((n, h) => n + newIn(h), 0) };
  };
  const openUnit = editing ? unitOf(units, editing.moduleId)?.id : undefined;
  const heldLook = new Map(units.flatMap((h) => Object.keys(h.cards).filter((id) => !liveIds.has(id) || !Object.keys(h.cards).some((x) => !liveIds.has(x))).map((id) => [id, liveIds.has(id)] as const)));
  // No label yet on a card being added, or whose window hasn't been left (a press on Hold, or leaving, decides it).
  const undecidedCards = new Set(units.filter((h) => !h.kept && (h.id === adding || (editorOpen && h.id === openUnit))).flatMap((h) => Object.keys(h.cards)));
  const today = course.weeks.flatMap((w) => w.lessons).find((l) => l.id === course.currentLessonId);
  const starts = weekStarts(course);
  const dates = lessonDates({ weeks: course.weeks.map((w) => ({ ...w, lessons: w.lessons.map((l) => lessonOf(l.id)) })) });
  useShortcuts([
    { keys: "n", label: "New card", run: () => today && addCard(lessonOf(today.id), "content"), enabled: !!today && !editorOpen },
  ]);

  // Every card in course order, for stepping through them in the editor.
  const order = course.weeks.flatMap((w) => w.lessons.flatMap((ls) => lessonOf(ls.id).modules.map((m) => ({ lessonId: ls.id, id: m.id }))));
  const at = editing ? order.findIndex((x) => x.id === editing.moduleId) : -1;
  const step = (d: number) => {
    const next = order[at + d];
    if (!next) return;
    edit(next.lessonId, next.id);
  };

  const cur = editing && lessonOf(editing.lessonId);
  const curModule = cur?.modules.find((m) => m.id === editing?.moduleId);
  // The card being edited is gone (a card group came apart when its second-to-last card was deleted): close the panel.
  const gone = editorOpen && !!editing && !curModule;
  useEffect(() => {
    // (Not gone, only moving: Move to takes it out of this lesson a moment before the editor follows it to the new one.)
    if (!gone || movingCard.current === editing?.moduleId) return;
    const u = editing && unitOf(unitsNow.current, editing.moduleId);
    queueMicrotask(async () => {
      closeEditor();
      // A group students have came apart: there's no card left to hold, so it's one or the other.
      if (u) (noStudents ? "update" : await choose({ title: "Unbundle for students too?", options: [{ id: "discard", label: "Discard changes", danger: true }, { id: "update", label: "Update", main: true }] })) === "update" ? deal(u, "the cards") : discard(undefined, u);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone]);

  // Undo, redo and the history of changes: one set for the whole course, shown above the map and in the card editor.
  const undoBar = (where: "bar" | "editor") => (
    <>
              <button data-olive="Undo: takes back the teacher's own last change on the map (not Olive's: she undoes hers herself)" onClick={undo} disabled={!counts.undo} aria-label="Undo" title="Undo (⌘Z)" className="btn btn-quiet press h-8 w-8 justify-center px-0 disabled:opacity-30"><UndoIcon /></button>
              <button onClick={redo} disabled={!counts.redo} aria-label="Redo" title="Redo (⇧⌘Z)" className="btn btn-quiet press h-8 w-8 justify-center px-0 disabled:opacity-30"><UndoIcon flip /></button>
              {/* History: every change since the page opened; pick one to go back to before it. */}
              <span className="relative">
                <button data-olive="History of changes: the list of changes to the map, to go back to an earlier version" onClick={() => setHistoryOpen((o) => (o === where ? null : where))} disabled={!steps.length} aria-expanded={historyOpen === where} aria-label="History of changes" title="History of changes"
                  className="btn btn-quiet press h-8 w-8 justify-center px-0 disabled:opacity-30"><Icon name="clock" size={15} /></button>
                {historyOpen === where && steps.length > 0 && (
                  <History steps={steps} onPick={(i) => { undoTo(i); setHistoryOpen(null); }} onClose={() => setHistoryOpen(null)} />
                )}
              </span>
    </>
  );

  return (
    <div>
      {statusSlot && createPortal(
        <span className="flex items-center gap-1 text-[12.5px] text-ink-3">
          {/* While the card panel is open, its own undo, redo and history are the ones to use: not shown twice. */}
          {!readOnly && !editorOpen && undoBar("bar")}
          {/* Someone who can only look has nothing of theirs being saved. */}
          {!readOnly && <span className="ml-1 flex items-center gap-1.5" aria-live="polite">
            <span className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${saveError ? "bg-bad" : saving ? "bg-warn" : "bg-ok"}`} />
            {saveError && !saving ? (
              // Changes stay on screen; saving is tried again by itself. The server's reason is in the tooltip.
              <span className="flex items-center gap-1.5 text-bad" title={saveError}>
                {retries < 3 ? "Saving didn’t work. Trying again…" : "Your latest changes aren’t saved yet."}
                <button onClick={() => void retryNow()} className="underline underline-offset-2 hover:text-ink">Try now</button>
              </span>
            ) : saving ? "Saving" : "Saved"}
          </span>}
        </span>,
        statusSlot,
      )}

      {view === "map" ? (
        // The map starts where the tabs do (the page's column), not at the window's edge.
        <div>
          <CourseMap
            lessons={allLessons()}
            weekOf={Object.fromEntries(course.weeks.flatMap((w) => w.lessons.map((l) => [l.id, weekShown.get(w.id)!.split(" · ")[0]])))}
            weekNames={Object.fromEntries(course.weeks.flatMap((w) => w.lessons.map((l) => [l.id, weekShown.get(w.id)!])))}
            weekIds={Object.fromEntries(course.weeks.flatMap((w) => w.lessons.map((l) => [l.id, w.id])))}
            weekTitles={Object.fromEntries(course.weeks.map((w) => [w.id, w.title]))}
            units={mapUnits}
            weekBar={weekBar}
            onRenameWeek={async (weekId, title) => { await structural(`Renamed a week “${title}”`, () => op(course.id, { op: "renameWeek", weekId, title })); }}
            onAddUnit={addUnit}
            onLink={async (from, to, on) => {
              const a = mapUnits.get(from), b = mapUnits.get(to);
              const r = await structural(`${on ? "Joined" : "Deleted the line from"} “${a?.title ?? "a lesson"}” to “${b?.title ?? "a new one"}”`, () => op<{ ok?: boolean; error?: string }>(course.id, { op: "linkUnits", from, to, on }));
              if (r.ok === false) return void toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" });
              // A new one isn't in this list yet: it needs no Undo.
              if (a && b) toast(on ? `“${b.title}” opens after “${a.title}”` : `“${b.title}” no longer waits for “${a.title}”`, { icon: "split", tone: "plain", action: { label: "Undo", run: undo } });
            }}
            onGive={async (id) => {
              const u = mapUnits.get(id);
              if (!u || (!noStudents && !(await ask({ title: `Give “${u.title}” to everyone?`, body: "Every student gets its cards.", confirm: "Give to everyone" })))) return;
              await structural(`Gave “${u.title}” to everyone`, () => op(course.id, { op: "giveToEveryone", id }));
            }}
            todayId={course.currentLessonId}
            students={course.students}
            live={course.mapLive !== false}
            progress={progress}
            readOnly={readOnly}
            busy={editorOpen}
            selected={editorOpen ? editing?.moduleId : null}
            onDeselect={editorOpen ? () => void leave() : undefined}
            focus={mapFocus ?? (course.currentLessonId ? { id: course.currentLessonId, at: 0 } : null)}
            onAdding={takeHand}
            held={heldLook}
            undealt={new Set(units.filter((h) => h.back).flatMap((h) => Object.keys(h.cards)))}
            undecided={undecidedCards}
            onChange={change}
            onChangeCard={(l) => mapChange(l)}
            onChangeMany={changeMany}
            onEdit={(lid, id) => { if (!readOnly) edit(lid, id); }}
            onAddLesson={(id) => void addLesson(id)}
            onInView={(id) => setMapLesson(course.id, id)}
            lessonBar={(lid) => lessonBar(lid)}
            copied={mapCopied}
            onReorderCopy={reorderCopy} onMoveCopy={moveCopy} onTidyZone={tidyZone} onZoneFan={zoneFan}
            onRemoveCopy={removeCopy}
            onRestoreCopy={restoreCopy}
            onDuplicateCopy={duplicateCopy}
            pulled={pulled}
            onDuplicate={readOnly ? undefined : (m) => duplicateCard(m.id, false, false)}
            onBundleCopy={bundleCopy}
            copying={copying ? (() => {
              const titleOf = (id: string) => allLessons().flatMap((l) => l.modules).find((m) => m.id === id)?.title ?? "", gs = groupsOf(copying);
              return { from: copying.from, froms: gs.map((g) => g.from), roots: gs.map((g) => g.root), names: gs.map((g) => {
                const t = `“${titleOf(g.from) || "Untitled card"}”`;
                if (!g.moved) return `Copy of ${t}`;
                // (A card brought in from the map: the lesson it's from, then its name.)
                const l = allLessons().find((x) => x.modules.some((m) => m.id === g.from || m.members?.includes(g.from)));
                return l ? `From the map: ${l.title} · ${t}` : `From the map: ${t}`;
              }), away: copying.away, pos: copying.pos, edited: copying.cards.filter((c) => copying.orig?.[c.id] && copying.orig[c.id] !== sayOf(c)).map((c) => c.id), locked: copying.locked, min: copying.min, returning: copying.returning, entering: copying.entering, items: copying.items.filter((x) => x.gone?.why !== "home"), cards: copying.cards, links: copyLinks(copying), root: copying.root, title: titleOf(copying.from) };
            })() : null}
            onPlaceCopy={placeCopy}
            onCallBack={callBack}
            onStopCopying={() => closeZone()} onLockZone={toggleLock} onMinZone={(min) => setCopying((t) => (t ? { ...t, min } : t))} onOpenZoneCard={openZoneCard} onMoveToZone={moveToZone} onZoneWire={(port, to) => setCopying((t) => (t ? zoneWire(t, port, to) : t))} onZoneCut={(port, to) => setCopying((t) => (t ? zoneCut(t, port, to) : t))}
            onMoveLesson={readOnly ? undefined : async (id, weekId, before) => {
              const name = mapUnits.get(id)?.title ?? "the lesson";
              const r = await structural<{ ok?: boolean; error?: string }>(`Moved “${name}”`, () => op(course.id, { op: "moveLesson", lessonId: id, weekId, ...(before ? { beforeLessonId: before } : {}) }));
              if (r.ok === false) return void toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" });
              showOnMap(id);
              toast(`Moved “${name}”`, { icon: "layers", tone: "plain", action: { label: "Undo", run: undo } });
            }}
            onAddWeek={async (after) => {
              const r = await structural<{ ok?: boolean; error?: string; weekId?: string }>("Added a week", () => op(course.id, { op: "addWeek", follow: after }));
              if (r.weekId) showOnMap(r.weekId);
              toast("Added a week");
            }}
            trash={course.trash ?? []}
            onRestore={readOnly ? undefined : (e) => void restoreTrash(e)}
            onForget={readOnly ? undefined : async (id) => { await op(course.id, { op: "trashDrop", id }); onRefresh(); }}
            heldAmong={(ids) => heldAmong(ids).n}
            onDealMany={readOnly ? undefined : (ids) => dealMany(heldAmong(ids).units)}
            onDeleteMany={readOnly ? undefined : async (ms) => {
              if (!ms.length) return;
              if (ms.length === 1) { const m = ms[0]; removeCard(allLessons().find((l) => l.modules.some((x) => x.id === m.id))!, m); return; }
              if (!(await ask({ title: `Delete these ${ms.length} cards?`, body: "Cards their answers deal (and a group's cards) go with them. You can undo this, or put them back from the Trash." + pathNote(ms.map((m) => m.id)), confirm: "Delete", danger: true }))) return;
              deletedToast(`${ms.length} cards`, deleteCards(ms.map((m) => m.id)));
            }}
            onDelete={readOnly ? undefined : async (m) => {
              if (m.type === "group") {
                if (!(await ask({ title: `Delete “${m.title}” and its ${leavesOf(m, allLessons().flatMap((l) => l.modules)).length} cards?`, body: "To keep the cards, open the bundle and use Unbundle instead. You can undo this.", confirm: "Delete all", danger: true }))) return;
                deletedToast(m.title, deleteCard(m.id));
              } else removeCard(allLessons().find((l) => l.modules.some((x) => x.id === m.id))!, m);
            }}
          />
        </div>
      ) : null}
      {copyAsk && (() => {
          const cards = allLessons().flatMap((l) => l.modules), card = (id: string) => cards.find((m) => m.id === id);
          const tree = copyAsk.tree.map((x) => ({ m: card(x.id)!, depth: x.depth, parent: x.parent, members: x.members.map(card).filter((c): c is Module => !!c) })).filter((x) => !!x.m);
          return tree.length ? <CopyChoice tree={tree} onOne={() => { setCopyAsk(null); duplicateCard(copyAsk.id, true, copyAsk.open !== false); }} onTree={(from) => startCopying(copyAsk.id, from)} onClose={() => setCopyAsk(null)} /> : null;
        })()}
      {zoneEdit && copying && (() => {
        const m = copying.cards.find((c) => c.id === zoneEdit.id);
        if (!m) return null;
        // (The Zone's cards as a lesson of their own, for the window: what's changed in it goes back into The Zone.)
        const zl = { id: "the-zone", title: "The Zone", modules: copying.cards } as Lesson;
        return (
          <CardEditor key={`zone-${m.id}`} inZone lesson={zl} module={m} students={course.students} skills={course.skills} course={course} onCourseChanged={onRefresh}
            progress={progress} choices={choices} me={me} started={0} open={zoneEdit.open}
            onChange={(l) => setCopying((t) => (t ? { ...t, cards: l.modules } : t))}
            onClose={closeZoneEdit} onDeal={() => {}} onKeep={closeZoneEdit} heldNow fresh={false} holding={false}
            position={{ index: 0, total: 1, lesson: "The Zone" }} onDuplicate={() => { closeZoneEdit(); duplicateCopy(m.id); }} onDelete={() => { closeZoneEdit(); removeCopy(m.id); }}
            onSaveToLibrary={() => saveToLibrary(m)} />
        );
      })()}
      {cur && curModule && (
        <CardEditor
          key={curModule.id}
          initialView={restoring.current === curModule.id ? views.current.get(curModule.id) : undefined}
          onView={(v) => { views.current.set(curModule.id, v); restoring.current = null; }}
          lesson={cur}
          module={curModule}
          live={liveNow().flatMap((l) => l.modules).find((x) => x.id === curModule.id)}
          students={course.students}
          skills={course.skills}
          course={course}
          onCourseChanged={onRefresh}
          progress={progress}
          choices={choices}
          me={me}
          started={course.students.filter((st) => { const p = progress[st.id]?.[curModule.id]; return !!p && (p.status !== "todo" || !!p.output || !!p.work?.length); }).length}
          open={editorOpen}
          onChange={change}
          onClose={() => void leave()}
          onDeal={() => void deal()}
          unkeyed={unkeyed?.id === curModule.id ? unkeyed.at : undefined}
          onKeep={() => hold()}
          heldNow={!!unitOf(units, curModule.id)}
          fresh={!liveIds.has(curModule.id)}
          holding={!!unitOf(units, curModule.id)?.kept}
          undoBar={readOnly ? undefined : undoBar("editor")}
          position={{ index: cur.modules.findIndex((x) => x.id === curModule.id), total: cur.modules.length, lesson: cur.title }}
          onPrev={at > 0 ? () => void leaveFor(() => step(-1)) : undefined}
          onNext={at >= 0 && at < order.length - 1 ? () => void leaveFor(() => step(1)) : undefined}
          onSaveToLibrary={() => saveToLibrary(curModule)}
          onDeleteCard={readOnly ? undefined : (id) => { const l = allLessons().find((x) => x.modules.some((y) => y.id === id)); const c = l?.modules.find((y) => y.id === id); if (l && c) void removeCard(l, c); }}
          onTree={readOnly ? undefined : () => { const id = curModule.id; void leave(() => showOnMap(id)); }}
          onOpen={readOnly ? undefined : (id, v) => { if (v) { views.current.set(id, v); restoring.current = id; } setEditing({ lessonId: cur.id, moduleId: id }); }}
          onGo={(id) => {
            if (mapUnits.has(id)) return void leave(() => showOnMap(id));
            const lid = allLessons().find((l) => l.modules.some((x) => x.id === id))?.id;
            if (!lid || id === curModule.id) return;
            void leaveFor(() => {
              setNavBack((b) => [...b, curModule.id]);
              setNavFwd([]);
              edit(lid, id);
              if (view === "map") setMapFocus({ id, at: clock() });
            });
          }}
          {...(() => {
            const all = allLessons();
            const go = (id: string) => { const lid = all.find((l) => l.modules.some((x) => x.id === id))?.id; if (lid) { edit(lid, id); if (view === "map") setMapFocus({ id, at: clock() }); } };
            const titleOf = (id?: string) => (id ? all.flatMap((l) => l.modules).find((x) => x.id === id)?.title || "Untitled card" : undefined);
            const prev = navBack[navBack.length - 1], next = navFwd[navFwd.length - 1];
            return {
              onBackCard: prev ? () => void leaveFor(() => { restoring.current = prev; setNavBack((b) => b.slice(0, -1)); setNavFwd((f) => [...f, curModule.id]); go(prev); }) : undefined,
              onForwardCard: next ? () => void leaveFor(() => { restoring.current = next; setNavFwd((f) => f.slice(0, -1)); setNavBack((b) => [...b, curModule.id]); go(next); }) : undefined,
              backTitle: titleOf(prev), forwardTitle: titleOf(next),
            };
          })()}
          allCards={courseCards}
          onDuplicate={() => void leaveFor(() => dup.current(curModule.id))}
          dupOff={!!copying && groupsOf(copying).some((g) => g.from === curModule.id)}
          onShelf={readOnly || !liveIds.has(curModule.id) || cur.modules.some((g) => g.type === "group" && (g.members ?? []).includes(curModule.id)) ? undefined : () => void shelve(curModule)}
          onMoveTo={readOnly || !liveIds.has(curModule.id) || cur.shelf || cur.modules.some((g) => g.type === "group" && (g.members ?? []).includes(curModule.id)) ? undefined : (to) => void moveTo(curModule, to)}
          onAround={(add, remove, name, card) => aroundRef.current(curModule.id, add, remove, name, card)}
          onDelete={async () => {
            const removed = curModule;
            if (removed.type === "group" && !(await ask({ title: `Delete “${removed.title}” and its ${leavesOf(removed, allLessons().flatMap((l) => l.modules)).length} cards?`, body: "To keep the cards, use Unbundle instead. You can undo this.", confirm: "Delete all", danger: true }))) return;
            if (removed.type !== "group" && !isNew()) {
              const n = workOn(removed.id);
              if (n && !(await ask({ title: `Delete “${removed.title || "this card"}”?`, body: `${n} student${n === 1 ? " has" : "s have"} work on it. Their work stays saved, and you can undo this.`, confirm: "Delete", danger: true }))) return;
            }
            // What's held of it goes; a card students have is then deleted (either can be put back).
            const gone = () => requestAnimationFrame(() => requestAnimationFrame(() => deletedToast(removed.title, del.current(removed.id))));
            if (isNew()) { closeEditor(); setTimeout(gone, 320); }
            else discard(gone);
          }}
        />
      )}
    </div>
  );
}

/** A small "⋯" menu for the actions that don't need to be on screen all the time. */
function More({ items, label }: { items: [string, () => void][]; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ x: number; y: number; above: number } | null>(null);
  // Near the bottom of the screen the menu opens upward (and scrolls if it's taller than the room there), so its
  // last items (the week's) can always be reached.
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !at || !el) return;
    const h = el.offsetHeight, room = window.innerHeight - 8;
    const top = at.y + h <= room ? at.y : at.above - h >= 8 ? at.above - h : 8;
    el.style.top = `${top}px`;
    el.style.maxHeight = `${room - top}px`;
  }, [open, at]);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && !list.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", off);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", off);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); setAt({ x: Math.min(b.left, window.innerWidth - 248), y: b.bottom + 4, above: b.top - 4 }); setOpen((o) => !o); }} onPointerDown={(e) => e.stopPropagation()}
        aria-label={label} aria-expanded={open} aria-haspopup="menu" className={`btn press h-6 w-7 justify-center px-0 ${open ? "bg-black/[0.06]" : "btn-quiet"}`}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
      </button>
      {/* On the page itself, so it floats above the map's cards whatever the zoom. */}
      {open && at && createPortal(
        <div ref={list} data-mist role="menu" className="pop fixed z-[60] w-60 overflow-y-auto rounded-xl border border-line bg-white p-1 shadow-[0_16px_40px_-16px_rgba(20,20,18,0.35)]" style={{ left: at.x, top: at.y }}>
          {items.map(([text, fn]) => (
            text.startsWith("—") ? <div key={text} className="mx-2 my-1 border-t border-line" /> :
            <button key={text} role="menuitem" onClick={() => { setOpen(false); fn(); }} className="press block w-full rounded-lg px-3 py-2 text-left text-[13px] hover:bg-lane">{text}</button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}

/** Curved arrows for undo (and, flipped, redo). */
export function UndoIcon({ flip = false }: { flip?: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}

const q = (t?: string) => `“${(t || "Untitled card").trim().slice(0, 40)}”`;
/** What an edit did, in a few words, from the lessons before and after it (for the history list). */
function describeChange(before: Lesson[], after: Lesson[]): string {
  const changed = after.filter((a) => JSON.stringify(a) !== JSON.stringify(before.find((b) => b.id === a.id)));
  const was = new Map(before.flatMap((l) => l.modules.map((m) => [m.id, { m, l }] as const)));
  const now = new Map(after.flatMap((l) => l.modules.map((m) => [m.id, { m, l }] as const)));
  const added = [...now.values()].filter((x) => !was.has(x.m.id) && x.m.type !== "group");
  const removed = [...was.values()].filter((x) => !now.has(x.m.id) && x.m.type !== "group");
  const more = (n: number) => (n > 1 ? ` and ${n - 1} more` : "");
  const moved = [...now.values()].find((x) => was.has(x.m.id) && was.get(x.m.id)!.l.id !== x.l.id);
  if (moved) return `Moved ${q(moved.m.title)} to ${q(moved.l.title)}`;
  if (added.length && removed.length) return `Changed cards in ${q(changed[0]?.title)}`;
  if (added.length) return added[0].m.type === "group" || added.some((x) => x.m.type === "group") ? "Made a bundle" : `Added ${q(added[0].m.title)}${more(added.length)}`;
  if (removed.length) return `Deleted ${q(removed[0].m.title)}${more(removed.length)}`;
  if ([...now.values()].some((x) => x.m.type === "group" && !was.has(x.m.id))) return "Made a bundle";
  for (const a of changed) {
    const b = before.find((x) => x.id === a.id);
    if (!b) continue;
    if (a.title !== b.title) return `Renamed the lesson to ${q(a.title)}`;
    const order = (l: Lesson) => l.modules.map((m) => m.id).join();
    if (order(a) !== order(b)) { const i = a.modules.findIndex((m, k) => m.id !== b.modules[k]?.id); return `Moved ${q(a.modules[i]?.title)}`; }
    for (const m of a.modules) {
      const o = b.modules.find((x) => x.id === m.id);
      if (!o || JSON.stringify(o) === JSON.stringify(m)) continue;
      if (o.title !== m.title) return `Renamed ${q(o.title)} to ${q(m.title)}`;
      if (JSON.stringify(o.questions?.map((x) => x.next)) !== JSON.stringify(m.questions?.map((x) => x.next)) || JSON.stringify(o.bands) !== JSON.stringify(m.bands)) return `Changed what ${q(m.title)} deals`;
      return `Edited ${q(m.title)}`;
    }
    return `Changed the lesson ${q(a.title)}`;
  }
  return changed.length > 1 ? `Changed ${changed.length} lessons` : "Changed a lesson";
}

/** The list of changes since the page opened, newest first. Picking one puts the course back to before it (Redo brings the steps back). */
export function History({ steps, onPick, onClose }: { steps: { label: string; when: number }[]; onPick: (i: number) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    const away = (e: PointerEvent) => { if (!box.current?.parentElement?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    return () => { clearInterval(t); window.removeEventListener("pointerdown", away); window.removeEventListener("keydown", esc); };
  }, [onClose]);
  const ago = (t: number) => { const m = Math.round((now - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
  return (
    <div ref={box} data-mist role="menu" className="pop absolute right-0 top-10 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-white p-1.5 shadow-[0_20px_50px_-18px_rgba(20,20,18,0.3)]">
      <div className="px-2.5 pb-1.5 pt-1 text-[12px] text-ink-3">Go back to before a change. Redo brings it back.</div>
      <div className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-ink"><span className="h-1.5 w-1.5 rounded-full bg-ok" />Now</div>
      <ul className="max-h-80 overflow-y-auto">
        {steps.map((st, i) => ({ st, i })).reverse().map(({ st, i }) => (
          <li key={i}>
            <button role="menuitem" onClick={() => onPick(i)} className="press group flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-lane">
              <span className="min-w-0 flex-1 truncate text-ink-2 group-hover:text-ink">{st.label}</span>
              <span className="flex-none text-[11.5px] text-ink-3 group-hover:hidden">{ago(st.when)}</span>
              <span className="hidden flex-none text-[11.5px] text-[#4b56a8] group-hover:inline">Go back</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
