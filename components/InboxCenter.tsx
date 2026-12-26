"use client";
// zoom-safe: the dock is drawn into <body> (not zoomed); its width comes from the window and the pointer. (See lib/zoom.ts.)

import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { DOCK_MS, glide } from "@/lib/glide";
import { reducedMotion } from "@/lib/spring";
import { ago } from "@/lib/time";
import { toast } from "@/lib/toast";
import { Avatar, Icon } from "./Icon";
import { ConversationBody, PeoplePicker, emptyTrash, refOf, type ConversationRef, type InboxData, type Thread } from "./MessageThread";
import { AllDone, Empty } from "./EmptyDone";
import { AssistantRail, AssistantRoom, assistantsNow, refreshAssistants, useAssistants } from "./teacher/AiAssistant";
import type { Note, Section } from "./NotificationCenter";
import { AssistantFace } from "./AssistantFace";
import { labsNow } from "./teacher/OliveHand";
import "./inbox-dock.css";

/** The end of the page's slide beside the Inbox (one page, one slide at a time). */
let slid: ReturnType<typeof setTimeout> | undefined;

/** The sections someone chose not to be told about, kept in this browser. */
function readMuted(key: string, fallback: string[]): Set<string> {
  try {
    const saved = localStorage.getItem(key);
    return new Set(saved === null ? fallback : (JSON.parse(saved) as string[]));
  } catch { return new Set(fallback); }
}

/** A note's text as words: an @mention ("@[Name](id)") reads as @Name, and markdown (headings, tables, bold) drops away. */
const plain = (s: string) => s.replace(/@\[([^\]]+)\]\([^)]*\)/g, "@$1").replace(/\|?\s*:?-{3,}:?\s*/g, " ").replace(/[#*_`>|]+/g, " ").replace(/\s+/g, " ").trim();

type View = { kind: "all" } | { kind: "messages" } | { kind: "section"; id: string } | { kind: "course"; id: string } | { kind: "settings" } | { kind: "trash" } | { kind: "assistant"; id: string };

/**
 * The Inbox: one button in a course's top bar (in place of the bell), with everything that's new in one count. It
 * opens a drawer on the right: a rail of what to look at (All, Messages, each kind of notification, each course you
 * have conversations in, and what to be told about), and the list, or one conversation, beside it. Messages are the
 * account's conversations across all its courses; the notifications are this course's.
 */
export function InboxCenter({ notes: allNotes, sections, muteKey, courseId, courseTitle, onClear, onPick, emptyText = "You’re all caught up", noMessages = false, defaultOn, assistants = false, aiConnected = false, bare = false }: {
  /** No button of its own: only the drawer, opened at an assistant from elsewhere (Olive's Text, on a page without an Inbox). */
  bare?: boolean;
  /** A teacher's Inbox: their AI assistants are here too, to talk with. */
  assistants?: boolean;
  /** Their AI is connected (Settings → AI), so the assistants can answer. */
  aiConnected?: boolean;
  /** The kinds of notification that are on until someone chooses (the rest start off). Unset: all on. */
  defaultOn?: string[];
  /** Student View: the account's messages aren't this student's, so only the notifications show. */
  noMessages?: boolean;
  notes: Note[];
  sections: Section[];
  muteKey: string;
  /** This course: its notifications belong to it. */
  courseId: string;
  courseTitle: string;
  onClear: () => void;
  onPick?: (n: Note) => void;
  emptyText?: string;
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>({ kind: "all" });
  const [talking, setTalking] = useState<ConversationRef | null>(null);
  const [picking, setPicking] = useState(false);
  const [data, setData] = useState<InboxData | null>(null);
  const [muted, setMuted] = useState<Set<string>>(() => new Set());
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read from this browser's storage after hydration
  useEffect(() => setMuted(readMuted(muteKey, defaultOn ? sections.map((x) => x.id).filter((id) => !defaultOn.includes(id)) : [])), [muteKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // The notifications already opened (kept in this browser): they stay listed, quieter, until cleared, but aren't new.
  const readKey = `inbox-read:${muteKey}:${courseId}`;
  const [read, setRead] = useState<Set<string>>(() => new Set());
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read from this browser's storage after hydration
  useEffect(() => setRead(readMuted(readKey, [])), [readKey]);
  const markRead = (id: string) => {
    if (read.has(id)) return;
    // Only the ids still listed are kept, so the list doesn't grow for ever.
    const next = new Set([...read].filter((x) => allNotes.some((n) => n.id === x)).concat(id));
    setRead(next);
    try { localStorage.setItem(readKey, JSON.stringify([...next])); } catch {}
  };

  const load = useCallback(() => { fetch("/api/inbox").then((r) => (r.ok ? r.json() : null)).then((d) => d && setData(d)).catch(() => {}); }, []);
  useEffect(() => {
    if (noMessages) return;
    const first = setTimeout(load, 0);
    const t = setInterval(() => { if (document.visibilityState === "visible") { load(); if (assistants) void refreshAssistants(); } }, 30_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load, noMessages, assistants]);

  const notes = allNotes.filter((n) => !n.cat || !muted.has(n.cat)).sort((a, b) => b.at - a.at);
  const threads = data?.threads ?? [];
  const unreadMsgs = threads.reduce((s, t) => s + t.unread, 0);
  // (A note about a card that's been removed, or one that was once, isn't new: it's there, grayed, not counted.)
  const isNew = (n: Note) => !read.has(n.id) && !n.gone && !n.quiet;
  const fresh = notes.filter(isNew);
  // What assistants said on their own (a scheduled task's report, something they noticed) counts as new too.
  const helpers = useAssistants(!!assistants);
  // An assistant that answered while they were elsewhere (or reported back from a task of its own): its face, waving,
  // where the count is. Everything else that's new is still counted beside it.
  const hello = (helpers ?? []).find((x) => (x.unread ?? 0) > 0);
  const others = fresh.length + unreadMsgs;
  const count = others + (helpers ?? []).reduce((n, x) => n + (x.unread ?? 0), 0);
  // While one is at work and its conversation isn't the one on screen (which watches for itself), it's asked after
  // often: on whatever page they've gone to, its hello shows soon after it's done.
  const atWork = (helpers ?? []).some((x) => x.live || x.jobs?.some((j) => j.live));
  const watching = open && view.kind === "assistant";
  useEffect(() => {
    if (!assistants || !atWork || watching) return;
    // (Just "still at it?" for each one at work — a few bytes — and the whole list only once one has said something new.)
    const t = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      for (const x of (assistantsNow() ?? []).filter((y) => y.live || y.jobs?.some((j) => j.live))) {
        const r = await fetch(`/api/assistants?live=${encodeURIComponent(x.id)}`).then((v) => v.json()).catch(() => null);
        if (r?.ok && (r.lines !== x.chat.length || (!r.live && !!x.live) || (r.jobs?.length ?? 0) !== (x.jobs ?? []).filter((j) => j.live).length)) { void refreshAssistants(); return; }
      }
    }, 3000);
    return () => clearInterval(t);
  }, [assistants, atWork, watching]);
  const live = sections.filter((x) => !muted.has(x.id));
  // Every course they're in (the server says as whom), and any other a conversation is from.
  const roleOf = new Map((data?.courses ?? []).map((c) => [c.id, c.as]));
  const courses = [...new Map([...(data?.courses ?? []).map((c) => [c.id, c.title] as const), ...threads.flatMap((t) => t.courses.map((c) => [c.id, c.title] as const))]).entries()];
  if (courseId && !courses.some(([id]) => id === courseId)) courses.unshift([courseId, courseTitle]);
  // Teacher in some and student in others: the courses come in two groups.
  const both = courses.some(([id]) => roleOf.get(id) === "student") && courses.some(([id]) => roleOf.get(id) !== "student");
  const groups: [string, [string, string][]][] = both
    ? [["As teacher", courses.filter(([id]) => roleOf.get(id) !== "student")], ["As student", courses.filter(([id]) => roleOf.get(id) === "student")]]
    : [["Courses", courses]];
  const inCourse = (t: Thread, id: string) => t.courses.some((c) => c.id === id);

  // What the list shows: messages, notifications, or both (newest first).
  type Row = { at: number; thread?: Thread; note?: Note };
  const rows: Row[] = (() => {
    const t = (list: Thread[]) => list.map((x) => ({ at: x.last?.at ?? 0, thread: x }));
    const n = (list: Note[]) => list.map((x) => ({ at: x.at, note: x }));
    if (view.kind === "messages") return t(threads);
    if (view.kind === "trash") return t(data?.trash ?? []);
    if (view.kind === "section") return n(notes.filter((x) => x.cat === view.id));
    if (view.kind === "course") return [...t(threads.filter((x) => inCourse(x, view.id))), ...(view.id === courseId ? n(notes) : [])].sort((a, b) => b.at - a.at);
    return [...t(threads.filter((x) => x.unread > 0 || !courseId || inCourse(x, courseId) || !x.courses.length)), ...n(notes)].sort((a, b) => b.at - a.at);
  })();

  function toggleMute(id: string) {
    const next = new Set(muted);
    if (next.has(id)) next.delete(id); else next.add(id);
    setMuted(next);
    try { localStorage.setItem(muteKey, JSON.stringify([...next])); } catch {}
  }
  // Closing: drawn a moment longer as it slides out, showing what it showed (a conversation doesn't turn into the list on
  // its way out); it can't be pressed or read out meanwhile. Opened again midway, it's simply open. ("aside": it comes back, so
  // it keeps its place.)
  const [leaving, setLeaving] = useState<"" | "closed" | "aside">("");
  const close = () => { setOpen(false); setLeaving("closed"); load(); };
  useEffect(() => {
    if (!leaving) return;
    const gone = () => { setLeaving(""); if (!open && leaving === "closed") { setTalking(null); setPicking(false); } };
    const t = setTimeout(gone, open ? 0 : reducedMotion() ? 120 : DOCK_MS);
    return () => clearTimeout(t);
  }, [leaving, open]);
  // Olive v0.1 (lib/labs): a teacher's Inbox opens beside the site, not over it. The site moves left and stays in use
  // (clicking it never closes the Inbox): two screens side by side. On a narrow screen it still opens over the site,
  // but clicking the site doesn't close it either.
  const [v01On, setV01On] = useState(false);
  useEffect(() => { if (assistants) void labsNow().then((l) => setV01On(l.includes("olive01"))); }, [assistants]);
  const [roomy, setRoomy] = useState(false);
  useEffect(() => { const f = () => setRoomy(window.innerWidth >= 1100); f(); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const docked = open && v01On && roomy;
  const beside = v01On && roomy; // (How it's drawn, on its way out too.)
  // The Inbox's width, if the teacher dragged its left edge (kept on this computer); double-click the edge to go back.
  // (Read when first drawn: the Inbox itself is only drawn once opened, so the page as served doesn't depend on it.)
  const [wide, setWide] = useState<number | null>(() => { try { const w = Number(localStorage.getItem("questhand:inbox-width")); return w > 0 ? w : null; } catch { return null; } });
  const [dragging, setDragging] = useState(false);
  const fit = (w: number) => Math.round(Math.max(v01On && window.innerWidth >= 1100 ? 420 : 560, Math.min(w, window.innerWidth - (v01On ? 560 : 48))));
  // (Docked: about two fifths of the screen, unless they dragged it.)
  const dockW = wide ?? (typeof window === "undefined" ? 520 : Math.round(Math.min(640, Math.max(460, window.innerWidth * 0.38))));
  // (Drawn before the next frame, so the Inbox and the page set off together.)
  useLayoutEffect(() => {
    if (docked) document.documentElement.style.setProperty("--inbox-w", `${dockW}px`);
    if (docked) window.dispatchEvent(new Event("resize"));
  }, [docked, dockW]);
  useLayoutEffect(() => {
    if (!docked) return;
    const html = document.documentElement;
    const turn = (on: boolean) => {
      clearTimeout(slid);
      // The page's pieces glide to their new places (lib/glide); a page without any (a course's map) eases its width.
      if (!document.querySelector("[data-glide-each]")) html.classList.add("inbox-sliding");
      glide(() => { html.classList.toggle("inbox-docked", on); });
      window.dispatchEvent(new Event("resize"));
      slid = setTimeout(() => { html.classList.remove("inbox-sliding"); if (!html.classList.contains("inbox-docked")) html.style.removeProperty("--inbox-w"); window.dispatchEvent(new Event("resize")); }, DOCK_MS + 40);
    };
    turn(true);
    return () => turn(false);
  }, [docked]);
  function drag(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    setDragging(true);
    let w = wide ?? 0;
    const move = (m: PointerEvent) => { w = fit(window.innerWidth - m.clientX); setWide(w); };
    const up = () => {
      el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
      setDragging(false);
      try { if (w) localStorage.setItem("questhand:inbox-width", String(w)); } catch {}
    };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  }
  const unwiden = () => { setWide(null); try { localStorage.removeItem("questhand:inbox-width"); } catch {} };
  // An assistant showing something on the page: the Inbox steps aside, and comes back after.
  const [, setAside] = useState(false);
  useEffect(() => {
    if (!assistants) return;
    // (Docked beside the site, it never needs to step aside: the site is in view.)
    const go = (e: Event) => { if (docked) return; const on = (e as CustomEvent<boolean>).detail; if (on) { setAside((was) => was || open); if (open) setLeaving("aside"); setOpen(false); } else setAside((was) => { if (was) setOpen(true); return false; }); };
    window.addEventListener("questhand:inbox-aside", go);
    return () => window.removeEventListener("questhand:inbox-aside", go);
  }, [assistants, open, docked]);
  // Asked from elsewhere (a card's "Talk with Olive in the Inbox"): open at that assistant.
  useEffect(() => {
    if (!assistants) return;
    const go = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (!id) return; e.preventDefault(); setView({ kind: "assistant", id }); setTalking(null); setPicking(false); setOpen(true); };
    window.addEventListener("questhand:assistant", go);
    // Sent here from a page without an Inbox (Olive's Text, at the top of Settings say): open at her.
    const talk = new URLSearchParams(location.search).get("talk");
    if (talk) { history.replaceState(null, "", location.pathname); window.dispatchEvent(new CustomEvent("questhand:assistant", { detail: talk })); }
    return () => window.removeEventListener("questhand:assistant", go);
  }, [assistants]);
  useEffect(() => {
    if (!open) return;
    // (Something open over the Inbox, like a card being looked at or slides, takes Esc first.)
    // (Docked beside the site, Esc out on the site, a card's title, her laptop, is theirs: the Inbox stays.)
    const k = (e: KeyboardEvent) => { if (docked && !(e.target instanceof Node && document.querySelector("[role=dialog][aria-label=Inbox]")?.contains(e.target))) return; if (e.key === "Escape" && !document.querySelector("[data-over-inbox]")) { e.stopImmediatePropagation(); if (talking || picking) { setTalking(null); setPicking(false); load(); } else close(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, talking, picking, docked]);

  const railItem = (v: View, label: string, n: number, icon?: string) => {
    const on = JSON.stringify(v) === JSON.stringify(view) && !talking && !picking;
    return (
      <button key={JSON.stringify(v)} onClick={() => { setView(v); setTalking(null); setPicking(false); }} aria-current={on ? "page" : undefined}
        className={`press flex w-full flex-none items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-[13px] max-sm:w-auto ${on ? "bg-white font-medium text-ink shadow-[0_0_0_1px_var(--color-line,#e6e6e3)]" : "text-ink-2 hover:bg-black/[0.04] hover:text-ink"}`}>
        {icon && <Icon name={icon} size={13} className="flex-none text-ink-3" />}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {n > 0 && <span className="mono flex-none text-[11px] text-ink-3">{n}</span>}
      </button>
    );
  };
  const title = view.kind === "trash" ? "Trash" : view.kind === "messages" ? "Messages" : view.kind === "section" ? sections.find((x) => x.id === view.id)?.label ?? "" : view.kind === "course" ? courses.find(([id]) => id === view.id)?.[1] ?? "" : view.kind === "settings" ? "Notify me about" : "All";

  return (
    <>
      {!bare && <button data-olive="Inbox: messages, notifications, and teaching assistants. It opens on All; your own conversation with the teacher (with any Do it waiting) is under Teaching assistants, by your name, or the place inbox-talk opens it straight" onClick={() => { setOpen(true); if (!noMessages) load(); }} aria-label={hello ? `Inbox: ${hello.name} has answered${others ? `, and ${others} more new` : ""}` : `Inbox, ${count} new`} aria-expanded={open}
        className={`btn press relative h-8 gap-1.5 px-2.5 text-[13px] ${open ? "bg-black/[0.06] text-ink" : "btn-quiet"}`}>
        <InboxGlyph state={hello ? "olive" : count > 0 ? "mail" : "empty"} />
        <span className="max-sm:hidden">Inbox</span>
      </button>}
      {(open || leaving) && createPortal(
        <div inert={!open} aria-hidden={!open || undefined} className={beside ? "fixed inset-y-0 right-0 z-[70] flex justify-end" : `fixed inset-0 z-[70] flex justify-end ${v01On ? "pointer-events-none" : `inbox-shade bg-black/20 ${open ? "" : "is-out"}`}`} style={beside ? { width: dockW } : undefined} data-inbox-docked={docked ? "" : undefined} onPointerDown={(e) => { if (!v01On && e.target === e.currentTarget) close(); }}>
          <section role={open ? "dialog" : undefined} aria-label={open ? "Inbox" : undefined} className={`${open ? "inbox-in" : "inbox-out"} pointer-events-auto relative flex h-full w-full bg-white shadow-[-20px_0_60px_-30px_rgba(20,20,18,0.5)] max-sm:flex-col ${beside ? "border-l border-line" : ""} ${dragging ? "select-none" : "transition-[max-width] duration-200"} ${beside || wide ? "" : view.kind === "assistant" && !talking && !picking ? "max-w-[52rem]" : "max-w-[44rem]"}`} style={!beside && wide ? { maxWidth: wide } : undefined}>
            {/* Its left edge: drag to make the Inbox wider or narrower. */}
            <div role="separator" aria-orientation="vertical" aria-label="Drag to resize the Inbox" title="Drag to resize · double-click to reset" onPointerDown={drag} onDoubleClick={unwiden}
              className={`group absolute inset-y-0 -left-1.5 z-10 w-3 cursor-col-resize max-sm:hidden`}>
              <span className={`absolute inset-y-0 left-[5px] w-[2px] transition-colors ${dragging ? "bg-[#4b56a8]" : "group-hover:bg-[#c9cdee]"}`} />
            </div>
            {/* The rail: what to look at. On a phone, a row across the top. */}
            <nav aria-label="Inbox sections" className="flex w-48 flex-none flex-col gap-0.5 overflow-y-auto border-r border-line bg-[#fafaf9] p-2 max-sm:w-full max-sm:flex-row max-sm:overflow-x-auto max-sm:border-b max-sm:border-r-0">
              {railItem({ kind: "all" }, "All", count, "submit")}
              {!noMessages && railItem({ kind: "messages" }, "Messages", unreadMsgs, "message")}
              {live.map((x) => railItem({ kind: "section", id: x.id }, x.label, fresh.filter((n) => n.cat === x.id).length))}
              {assistants && <AssistantRail current={view.kind === "assistant" && !talking && !picking ? view.id : undefined} onPick={(id) => { setView({ kind: "assistant", id }); setTalking(null); setPicking(false); }} />}
              {(courses.length > 1 || both) && groups.map(([label, list]) => (
                <Fragment key={label}>
                  <div className="px-2.5 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-3 max-sm:hidden">{label}</div>
                  {list.map(([id, name]) => railItem({ kind: "course", id }, name, threads.filter((t) => inCourse(t, id)).reduce((s, t) => s + (t.unreadIn ? t.unreadIn[id] ?? 0 : t.unread), 0) + (id === courseId ? fresh.length : 0)))}
                </Fragment>
              ))}
              <span className="flex-1 max-sm:hidden" />
              {!noMessages && railItem({ kind: "trash" }, "Trash", 0, "trash")}
              {railItem({ kind: "settings" }, "Notify me about…", 0, "settings")}
            </nav>

            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              {view.kind === "assistant" && !talking && !picking ? (
                <AssistantRoom id={view.id} connected={aiConnected} onClose={close} onGone={() => setView({ kind: "all" })} />
              ) : talking ? (
                <ConversationBody c={talking} onBack={() => { setTalking(null); load(); }} onChanged={load} />
              ) : (
                <>
                  <header className="flex items-center gap-2 border-b border-line px-4 py-3">
                    {picking && <button onClick={() => setPicking(false)} aria-label="Back" className="btn btn-quiet press -ml-1 h-8 w-8 justify-center px-0"><Icon name="back" size={15} /></button>}
                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{picking ? "New message" : title}</span>
                    {!picking && view.kind !== "settings" && !noMessages && data && <button onClick={() => setPicking(true)} className="btn btn-dark press h-8 px-3 text-[12.5px]"><Icon name="plus" size={12} /> New message</button>}
                    <button onClick={close} aria-label="Close inbox" className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="x" size={16} /></button>
                  </header>
                  {picking ? (
                    <PeoplePicker contacts={data?.contacts ?? []} onPick={(x) => { setPicking(false); setTalking(refOf(x)); }} />
                  ) : view.kind === "settings" ? (
                    // Which kinds of notification to be told about: one turned off isn't counted or listed.
                    <div className="overflow-y-auto p-3">
                      <ul className="space-y-1">
                        {sections.map((x) => (
                          <li key={x.id}>
                            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl px-2 py-2 hover:bg-lane">
                              <input type="checkbox" checked={!muted.has(x.id)} onChange={() => toggleMute(x.id)} className="mt-0.5 h-4 w-4 flex-none accent-[#1b1b1a]" />
                              <span className="min-w-0 flex-1">
                                <span className="block text-[13px] font-medium">{x.label}</span>
                                {x.hint && <span className="block text-[12px] text-ink-3">{x.hint}</span>}
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 px-2 text-[11.5px] text-ink-3">Kept on this device. Messages are always counted. What you turn off still happens; it just isn’t counted or listed here.</p>
                    </div>
                  ) : (
                    <>
                      <div className="min-h-0 flex-1 overflow-y-auto py-1">
                        {/* (What an assistant said that's new is counted in All: it's listed there too, to open.) */}
                        {view.kind === "all" && (helpers ?? []).filter((x) => (x.unread ?? 0) > 0).map((x) => (
                          <button key={`as:${x.id}`} onClick={() => setView({ kind: "assistant", id: x.id })} className="press flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-[#fafaf9]">
                            <AssistantFace face={x.face} size={30} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13.5px] font-semibold">{x.name}</span>
                              <span className="mt-0.5 block truncate text-[12.5px] text-ink">{x.unread === 1 ? "A new answer" : `${x.unread} new answers`}</span>
                            </span>
                            <span className="mt-1.5 h-2 w-2 flex-none rounded-full bg-[#4f7cf2]" aria-label={`${x.unread} unread`} />
                          </button>
                        ))}
                        {rows.length === 0 && !(view.kind === "all" && (helpers ?? []).some((x) => (x.unread ?? 0) > 0)) && (view.kind === "trash" || view.kind === "messages"
                          ? <Empty className="mt-14 px-6" title={view.kind === "trash" ? "The trash is empty." : "No messages yet."} sub={view.kind === "trash" ? "Deleted conversations wait here for 30 days." : "Press New message to write to someone."} />
                          : <AllDone className="mt-14 px-6" size={30} title={emptyText} />)}
                        {rows.map((r) => r.thread ? (
                          <button key={`t:${r.thread.key}`} onClick={() => setTalking(refOf(r.thread!, view.kind === "trash"))} className="press flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-[#fafaf9]">
                            <Avatar name={r.thread.name} size={30} />
                            <span className="min-w-0 flex-1">
                              <span className="flex items-baseline gap-2">
                                <span className={`truncate text-[13.5px] ${r.thread.unread ? "font-semibold" : "font-medium"}`}>{r.thread.name}</span>
                                <span className="truncate text-[11.5px] text-ink-3">{r.thread.context || r.thread.email}</span>
                                <span className="mono ml-auto flex-none text-[11px]">{r.thread.last ? ago(r.thread.last.at) : ""}</span>
                              </span>
                              <span className={`mt-0.5 block truncate text-[12.5px] ${r.thread.unread ? "text-ink" : "text-ink-3"}`}>{r.thread.last?.mine ? "You: " : ""}{r.thread.last?.text || (r.thread.last?.share ? `Template: ${r.thread.last.share.name}` : "No messages yet")}</span>
                            </span>
                            {r.thread.unread > 0 && <span className="mt-1.5 h-2 w-2 flex-none rounded-full bg-[#4f7cf2]" aria-label={`${r.thread.unread} unread`} />}
                          </button>
                        ) : (
                          r.note!.gone ? (
                            // The card it was about was removed: its name crossed out, and what happened. Nothing to open.
                            <button key={`n:${r.note!.id}`} onClick={() => { markRead(r.note!.id); toast("This card was removed by your teacher", { icon: "x", tone: "plain" }); }} className="press flex w-full items-start gap-3 bg-[#fafaf9] px-4 py-2.5 text-left">
                              <span className="mt-0.5 flex h-[30px] w-[30px] flex-none items-center justify-center rounded-lg bg-[#f3f3f1] opacity-45" style={{ color: r.note!.tint }}><Icon name={r.note!.icon} size={14} /></span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-baseline gap-2">
                                  <span className="truncate text-[13.5px] font-medium text-ink-3 line-through decoration-[#b8b6b0]">{plain(r.note!.text)}</span>
                                  <span className="truncate text-[11.5px] text-ink-3">{r.note!.source}</span>
                                  <span className="mono ml-auto flex-none text-[11px]">{ago(r.note!.at)}</span>
                                </span>
                                <span className="mt-0.5 flex items-center gap-1 truncate text-[12.5px] text-ink-2"><Icon name="reset" size={11} className="flex-none" /> {r.note!.gone}</span>
                              </span>
                            </button>
                          ) : (
                          <button key={`n:${r.note!.id}`} onClick={() => { markRead(r.note!.id); onPick?.(r.note!); close(); }} className="press flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-[#fafaf9]">
                            <span className="mt-0.5 flex h-[30px] w-[30px] flex-none items-center justify-center rounded-lg bg-[#f3f3f1]" style={{ color: r.note!.tint }}><Icon name={r.note!.icon} size={14} /></span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-baseline gap-2">
                                <span className={`truncate text-[13.5px] ${isNew(r.note!) ? "font-semibold" : "font-medium text-ink-2"}`}>{r.note!.title}</span>
                                <span className="truncate text-[11.5px] text-ink-3">{r.note!.source}</span>
                                <span className="mono ml-auto flex-none text-[11px]">{ago(r.note!.at)}</span>
                              </span>
                              <span className={`mt-0.5 block truncate text-[12.5px] ${isNew(r.note!) ? "text-ink" : "text-ink-3"}`}>{plain(r.note!.text)}</span>
                            </span>
                            {isNew(r.note!) && <span className="mt-1.5 h-2 w-2 flex-none rounded-full bg-[#4f7cf2]" aria-label="New" />}
                          </button>
                          )
                        ))}
                      </div>
                      {view.kind === "trash" && !!data?.trash?.length && (
                        <footer className="flex items-center border-t border-line px-4 py-2.5 text-[12.5px] text-ink-3">
                          <span className="flex-1">Deleted conversations wait here for 30 days. Only your inbox: the other person keeps theirs.</span>
                          <button onClick={() => void emptyTrash(load)} className="btn press h-7 rounded-full bg-lane px-3 text-[12px] text-ink-2 hover:bg-[#e8e8e5] hover:!text-bad">Empty trash</button>
                        </footer>
                      )}
                      {notes.length > 0 && view.kind !== "messages" && view.kind !== "trash" && (
                        <footer className="flex items-center border-t border-line px-4 py-2.5 text-[12.5px] text-ink-3">
                          <span className="flex-1"><span className="font-medium text-ink">{fresh.length}</span> new notification{fresh.length === 1 ? "" : "s"}{unreadMsgs ? <> · <span className="font-medium text-ink">{unreadMsgs}</span> unread message{unreadMsgs === 1 ? "" : "s"}</> : null}</span>
                          <button onClick={() => { onClear(); setRead(new Set()); try { localStorage.removeItem(readKey); } catch {} }} className="btn press h-7 rounded-full bg-lane px-3 text-[12px] text-ink-2 hover:bg-[#e8e8e5] hover:text-ink">Clear notifications</button>
                        </footer>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}

/** The Inbox's own icon says what's waiting, with no number beside it: a speech bubble, empty when nothing is new;
 *  a blue dot lit in its corner (and two lines of words inside) when something is; and when an assistant has answered,
 *  that corner is her small face in her flowing colours, looking out of the bubble. */
function InboxGlyph({ state }: { state: "empty" | "mail" | "olive" }) {
  const id = useId().replace(/:/g, "");
  if (state === "empty") return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 5h12a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-6.2L7 20.6V17H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z" />
    </svg>
  );
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="inbox-glyph overflow-visible">
      {state === "olive" && <defs>
        <linearGradient id={`g${id}`} gradientUnits="userSpaceOnUse" x1="15" y1="2" x2="23" y2="10">
          <stop offset="0" stopColor="#4b56a8" /><stop offset=".35" stopColor="#8f84f0" /><stop offset=".65" stopColor="#f3c98f" /><stop offset="1" stopColor="#b9b4ff" />
          <animateTransform attributeName="gradientTransform" type="rotate" values="0 19 6;360 19 6" dur="3s" repeatCount="indefinite" />
        </linearGradient>
        <filter id={`b${id}`} x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="1.2" /></filter>
      </defs>}
      <path d="M6 5h9M21 10.5V14a3 3 0 0 1-3 3h-6.2L7 20.6V17H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3" stroke="currentColor" strokeWidth="1.6" />
      <path d="M7 9.6h6M7 12.6h4" stroke="currentColor" strokeWidth="1.5" opacity=".55" />
      {state === "mail" ? (
        <circle key="mail" className="inbox-glyph-pop" cx="19" cy="6" r="3.2" fill="#4f7cf2" />
      ) : (
        <>
          <circle className="inbox-glyph-glow" cx="19" cy="6" r="4" fill={`url(#g${id})`} filter={`url(#b${id})`} />
          <g key="olive" className="inbox-glyph-pop">
            <circle cx="19" cy="6" r="3.8" fill={`url(#g${id})`} />
            <g className="inbox-glyph-blink">
              <circle cx="17.7" cy="5.9" r="1" fill="#fff" /><circle cx="20.3" cy="5.9" r="1" fill="#fff" />
              <circle cx="17.85" cy="6.05" r=".45" fill="#1b1b1a" /><circle cx="20.45" cy="6.05" r=".45" fill="#1b1b1a" />
            </g>
          </g>
        </>
      )}
    </svg>
  );
}
