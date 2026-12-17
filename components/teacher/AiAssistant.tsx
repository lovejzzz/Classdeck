"use client";

import { csvOf } from "@/lib/csv";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Module } from "@/lib/types";
import type { Assistant, AssistantFile, ChatLine, JobRule, Live, PlanStep, Proposal, Step } from "@/lib/assistants";
import { toast } from "@/lib/toast";
import { Icon } from "../Icon";
import { AssistantFace, isOwl } from "../AssistantFace";
import { ask as confirm } from "../Confirm";
import { RichText } from "../RichText";
import { showSpot } from "./AssistantShow";
import { DraftCards } from "./CardDraft";
import { LivePiece } from "../LivePiece";
import { describe, startCall, useCall, useVoiceReady, VoiceBar } from "./VoiceTalk";
import { CourseCardById, coursesChanged } from "../CourseCard";
import { applyLook, goOn, labsNow, namedOn, noteAssistants, oliveDoes, oliveStarts, pressedOf, sendPage, startOn, typeInto, typedWhere, v01, whereNow } from "./OliveHand";
import { useRouter } from "next/navigation";
import { readA11y } from "@/lib/prefs";
import { ChangeReview } from "./ChangeReview";
import { Laptop } from "./Laptop";
import { goUrl } from "@/lib/spots";
import { KilnModel } from "@/components/KilnModel";
import { uploadFile } from "@/lib/client";
import { PartsEditor, Seg } from "./PeerFeedback";
import { AI_USUAL_PARTS, aiPartsFrom, peerPartsToWrite, peersGuided } from "@/lib/peerparts";
import { BriefCard } from "../research/Brief";
import { NotebookPanels, OliveVersion, shortLine } from "./NotebookPanels";

// The teacher's assistants, loaded once and shared by every card's panel, the row that says who's on a card, and the
// Inbox, so a conversation shows the same wherever it's had.
let cache: Assistant[] | null = null;
const listeners = new Set<(a: Assistant[]) => void>();
/** A question that wants to be taken somewhere: how to do something, where it is, show me. */
const ASKS_WHERE = /\b(how|where|show|find|take me|go to|open|which (?:tab|button|menu))\b/i;

/** A step that made a course: the course's id (it's shown as the course's card). */
const madeCourse = (x: Step) => (x.done && x.kind === "did" && /^Made the course\b/.test(x.past ?? x.text) ? x.href?.match(/^\/teach\/([\w-]+)$/)?.[1] : undefined);
// The courses made so far, as this page knows them: one more (an assistant just made it) and Your courses looks again.
let made: Set<string> | null = null;
export const publish = (a: Assistant[]) => {
  const now = new Set(a.flatMap((x) => x.chat.slice(-20).flatMap((l) => (l.steps ?? []).map(madeCourse).filter((id): id is string => !!id))));
  const fresh = made && [...now].some((id) => !made!.has(id));
  made = now;
  // Something changed by an assistant (a step done, in its work now or its last answer): the courses are read again.
  // (Its work now: how many things it's done; and when it last said something, the answer that ends the work.)
  const doneNow = a.map((x) => `${x.id}:${(x.live?.steps ?? []).filter((s) => s.kind === "did").length}:${x.chat.at(-1)?.at ?? 0}`).join(",");
  const changed = didCount !== null && doneNow !== didCount;
  didCount = doneNow;
  cache = a; listeners.forEach((f) => f(a));
  noteAssistants(a);
  if (fresh || changed) coursesChanged();
};
let didCount: string | null = null;
/** Ask again (the Inbox does, now and then: a scheduled task may have reported back). */
export const refreshAssistants = () => load();
/** The assistants as the page has them now. */
export const assistantsNow = () => cache;
async function load() {
  const r = await fetch("/api/assistants").then((x) => x.json()).catch(() => null);
  if (r?.ok) publish(r.assistants);
}
export function useAssistants(enabled = true): Assistant[] | null {
  const [list, setList] = useState(cache);
  useEffect(() => {
    if (!enabled) return;
    listeners.add(setList);
    void load();
    const again = () => void load();
    window.addEventListener("questhand:assistants-refresh", again);
    return () => { listeners.delete(setList); window.removeEventListener("questhand:assistants-refresh", again); };
  }, [enabled]);
  return enabled ? list : null;
}
export const post = (body: object) => fetch("/api/assistants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Couldn’t reach Questhand." }));
const replace = (a: Assistant) => publish((cache ?? []).map((x) => (x.id === a.id ? a : x)));
/** Change one assistant as the page has it now (not as it was when something began). */
const patch = (id: string, f: (a: Assistant) => Assistant) => publish((cache ?? []).map((x) => (x.id === id ? f(x) : x)));
/** Still at work (the server says: it drops a turn that was lost, so the page's own clock is never asked). */
const atWork = (l?: Live) => !!l;
/** How long something took: 38s, 2m 10s. */
const tookText = (ms: number) => { const s = Math.max(1, Math.round(ms / 1000)); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${s % 60 ? ` ${s % 60}s` : ""}`; };

// What each assistant is up to on this page: working (its face moves, and says what it's doing), listening (the
// teacher is typing to it), or just done (a little bounce). Shared, so every face of it shows the same.
/** The time now (for what was just said, and how long it's been working). */
function clock() { return Date.now(); }
type Mood = "working" | "listening" | "done";
const moods = new Map<string, Mood>();
const watchers = new Set<() => void>();
const doneTimers = new Map<string, ReturnType<typeof setTimeout>>();
const tell = () => watchers.forEach((f) => f());
const setWorking = (id: string, on: boolean) => {
  const was = moods.get(id);
  if (on) moods.set(id, "working");
  else if (was === "working") {
    moods.set(id, "done");
    clearTimeout(doneTimers.get(id));
    doneTimers.set(id, setTimeout(() => { if (moods.get(id) === "done") { moods.delete(id); tell(); } }, 1700));
  } else return;
  tell();
};
const setListening = (id: string, on: boolean) => {
  const was = moods.get(id);
  if (on && !was) moods.set(id, "listening");
  else if (!on && was === "listening") moods.delete(id);
  else return;
  tell();
};
const useMood = (id?: string) => useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => (id ? moods.get(id) : undefined), () => undefined);
const useWorking = (id?: string) => useMood(id) === "working";

/**
 * An assistant's face, alive: while it works it bobs and tilts inside a turning halo of its colour, with sparks
 * going round; while the teacher types to it, it leans in and nods, with a little thought bubble; when it's done, a
 * small bounce.
 */
export function LiveFace({ a, size }: { a: Assistant; size: number }) {
  const mood = useMood(a.id);
  const big = size >= 40;
  return (
    <span className={`relative inline-grid flex-none place-items-center ${mood ? `assistant-${mood}` : ""}`} style={{ width: size, height: size, ["--as-c" as string]: a.face.color || "#4b56a8" }}>
      {mood === "working" && <>
        <span aria-hidden="true" className="assistant-halo absolute rounded-full" />
        {big && <span aria-hidden="true" className="assistant-orbit absolute inset-[-7px]"><i /><i /><i /></span>}
      </>}
      {mood === "listening" && <span aria-hidden="true" className="assistant-glow absolute inset-0 rounded-full" />}
      {/* The owl acts it out itself, in its room; another face (a picture, an emoji) moves as a whole. */}
      <span className={`relative ${isOwl(a.face) ? "" : "assistant-bob"}`}><AssistantFace face={a.face} size={size} mood={isOwl(a.face) ? mood ?? "idle" : undefined} /></span>
      {mood === "listening" && big && <span aria-hidden="true" className="assistant-think absolute"><i /><i /><i /></span>}
    </span>
  );
}
/** What it's doing now (while it works), or who it is. */
export function LiveStatus({ a, className = "" }: { a: Assistant; className?: string }) {
  const on = useWorking(a.id);
  const step = a.live?.steps.filter((x) => !x.done).at(-1)?.text;
  return on
    ? <span className={`inline-flex items-center gap-1 text-[#4b56a8] ${className}`} aria-live="polite">{step ?? "Thinking"}<span className="assistant-dots" aria-hidden="true"><i /><i /><i /></span></span>
    : <span className={`text-ink-3 ${className}`}>{a.role}</span>;
}

/** The assistant on a card: the one picked, or the teacher's first. */
export const assistantOn = (list: Assistant[] | null, m: Pick<Module, "aiAssistant">) => list?.find((x) => x.id === m.aiAssistant) ?? list?.[0];

/** Assistants that have said hello this session (so it's asked once). */
const greeted = new Set<string>();

/** A card it's talked about from: its title, a little of what it says, and the course. */
export type TalkCard = { title: string; text?: string; course?: string };

/** Make an assistant, or let one go (asking first). */
export async function makeAssistant(): Promise<Assistant | null> {
  const r = await post({ op: "new" });
  if (!r.ok) { toast(r.error ?? "Couldn’t make one", { icon: "x", tone: "bad" }); return null; }
  publish(r.assistants);
  return r.assistant;
}
export async function letGo(x: Assistant): Promise<boolean> {
  if (!(await confirm({ title: `Let ${x.name} go?`, body: `${x.name} forgets everything you’ve told them, and what they know about you. Cards with ${x.name} on them get your first assistant instead.`, confirm: `Let ${x.name} go`, danger: true }))) return false;
  const r = await post({ op: "delete", id: x.id });
  if (!r.ok) { toast(r.error ?? "Couldn’t do that", { icon: "x", tone: "bad" }); return false; }
  publish(r.assistants);
  return true;
}

/** One step, as a row: ticked (or spinning, or crossed), what it was, what came of it, and where to see it. */
function StepRow({ x, now = false }: { x: Step; now?: boolean }) {
  const text = x.done ? x.past ?? x.text : x.text;
  // A course it made: the course itself, as its card (the same as on Your courses), to open.
  const course = madeCourse(x);
  if (course) return <li className="py-1"><CourseCardById id={course} /></li>;
  return (
    <li className={`flex items-start gap-2 ${x.kind === "fail" ? "text-warn" : x.done && x.kind !== "did" ? "text-ink-3" : "text-ink"}`}>
      <span className="mt-[3px] grid h-3 w-3 flex-none place-items-center">
        {now ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-[#c9cdee] border-t-[#4b56a8]" />
          : x.kind === "fail" ? <Icon name="x" size={11} /> : x.kind === "ask" ? <Icon name="clock" size={11} /> : <Icon name="check" size={12} className={x.kind === "did" ? "text-ok" : ""} />}
      </span>
      <span className="min-w-0 flex-1 leading-snug">
        {text}{now ? "…" : ""}
        {x.href && x.done && <a href={x.href} className="ml-1.5 whitespace-nowrap text-[#4b56a8] hover:underline">Open →</a>}
        {x.note && x.kind === "fail" && <span className="block text-[11.5px] opacity-80">{x.note}</span>}
      </span>
    </li>
  );
}

/** How much it has read and written, said short ("850 tokens", "44.7K tokens"). */
const tokensText = (n: number) => `${n < 1000 ? n : n < 100_000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K` : `${Math.round(n / 1000)}K`} tokens`;

/** Its plan for a longer job: what's done ticked, what it's on turning, what's to come waiting. */
function PlanList({ plan, still = false }: { plan: PlanStep[]; /** Under an answer: nothing turns any more. */ still?: boolean }) {
  return (
    <ol className="space-y-1.5" aria-label="The plan">
      {plan.map((x, i) => (
        <li key={i} className={`flex items-start gap-2 leading-snug ${x.state === "done" ? "text-ink-3" : x.state === "doing" ? "font-medium text-ink" : "text-ink-2"}`}>
          <span className="mt-[2px] grid h-3.5 w-3.5 flex-none place-items-center" aria-hidden="true">
            {x.state === "done" ? <span className="grid h-3.5 w-3.5 place-items-center rounded-full bg-[#4b56a8] text-white"><Icon name="check" size={9} /></span>
              : x.state === "doing" && !still ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#c9cdee] border-t-[#4b56a8]" />
              : <span className={`h-3.5 w-3.5 rounded-full border-[1.5px] ${x.state === "doing" ? "border-[#4b56a8]" : "border-dashed border-line-strong"}`} />}
          </span>
          <span className="min-w-0 flex-1">{x.text}<span className="sr-only"> ({x.state === "done" ? "done" : x.state === "doing" ? "in progress" : "to do"})</span></span>
        </li>
      ))}
    </ol>
  );
}

/**
 * While it works: its plan when it has one (ticked off as it goes), every step it takes as it takes it (the newest
 * spinning), and one line that's always there: how long it's been, what it's cost so far, and what it's doing now.
 */
function Working({ live, title, name, onStop }: { live: Live; title?: string; name: string; onStop: () => void }) {
  const [stopping, setStopping] = useState(false);
  // With a plan, the steps fold behind it (the plan says where it is); without one, they're the list.
  const [open, setOpen] = useState(false);
  const now = live.steps.findLast((x) => !x.done) ?? { text: "Thinking", done: false };
  const past = live.steps.filter((x) => x.done && !x.heard);
  return (
    <div className="rounded-[4px_14px_14px_14px] border border-[#dfe2f6] bg-[#f7f8fe] px-3 py-2.5 text-[12.5px]" aria-label={`${name} is working`}>
      <div className="mb-2 flex items-center gap-2 text-[11.5px] text-ink-3">
        <span className="min-w-0 flex-1 truncate">{title ? <><Icon name="clock" size={11} className="mr-1 inline" />{title}</> : `${name} is working`}</span>
        <button type="button" disabled={stopping} onClick={() => { setStopping(true); onStop(); }} className="press inline-flex h-6 items-center gap-1 rounded-md border border-line bg-white px-2 text-[11.5px] text-ink-2 hover:border-line-strong hover:text-ink disabled:opacity-60">
          <span className="h-2 w-2 rounded-[2px] bg-current" aria-hidden="true" /> {stopping ? "Stopping…" : "Stop"}
        </button>
      </div>
      {live.plan ? (
        <>
          <PlanList plan={live.plan} />
          {past.length > 0 && (
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="press mt-2 inline-flex items-center gap-1 rounded-md py-0.5 text-[11.5px] text-ink-3 hover:text-ink">
              <Icon name="chevron" size={10} className={`transition-transform ${open ? "rotate-180" : ""}`} /> {past.length} step{past.length === 1 ? "" : "s"} so far
            </button>
          )}
          {open && <ul className="mt-1 space-y-1">{past.map((x, i) => <StepRow key={i} x={x} />)}</ul>}
        </>
      ) : past.length > 0 && <ul className="space-y-1">{past.map((x, i) => <StepRow key={i} x={x} />)}</ul>}
      {/* Always there: how long, how much, and what now. */}
      <p className={`flex items-center gap-2 text-ink-2 ${live.plan || past.length ? "mt-2 border-t border-[#e4e7f8] pt-2" : ""}`} role="status">
        <span className="flex flex-none gap-[3px]" aria-hidden="true">{[0, 1, 2].map((k) => <span key={k} className="h-1 w-1 animate-pulse rounded-full bg-[#4b56a8]" style={{ animationDelay: `${k * 160}ms` }} />)}</span>
        <span className="flex-none tabular-nums text-ink-3">{tookText(live.ms ?? 0)}{live.tokens ? ` · ${tokensText(live.tokens)}` : ""} ·</span>
        <span className="min-w-0 flex-1 truncate">{now.text}…</span>
      </p>
    </div>
  );
}

/**
 * Under an answer: what it did to get there. What it made or changed shows at once (each with a way to open it);
 * what it only looked at folds into one quiet line ("6 steps · 38s") that opens the whole list in order.
 */
function Trail({ steps, took, tokens, plan }: { steps: Step[]; took?: number; tokens?: number; plan?: PlanStep[] }) {
  const [open, setOpen] = useState(false);
  const loud = steps.filter((x) => x.kind === "did" || x.kind === "fail");
  const shown = open ? steps : loud;
  return (
    <div className="mt-1.5 max-w-[92%] pl-1 text-[12.5px]">
      {/* The plan it worked through, when it left something undone (or the list is opened). */}
      {plan && (open || plan.some((x) => x.state !== "done")) && <div className="mb-2"><PlanList plan={plan} still /></div>}
      {shown.length > 0 && <ul className="space-y-1">{shown.map((x, i) => <StepRow key={i} x={x} />)}</ul>}
      {(steps.length > loud.length || open) && (
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="press mt-1 inline-flex items-center gap-1 rounded-md py-0.5 text-[11.5px] text-ink-3 hover:text-ink">
          <Icon name="chevron" size={10} className={`transition-transform ${open ? "rotate-180" : ""}`} />
          {open ? "Fewer" : `${steps.length} step${steps.length === 1 ? "" : "s"}${took ? ` · ${tookText(took)}` : ""}${tokens ? ` · ${tokensText(tokens)}` : ""}`}
        </button>
      )}
    </div>
  );
}

/**
 * What it asks to do, each waiting for an OK: who it reaches and what about, the words themselves (so nothing is sent
 * unread), and Do it or Not now. Several at once can be done together.
 */
function Asks({ a, ids, connected }: { a: Assistant; ids: string[]; connected: boolean }) {
  const [going, setGoing] = useState<string[]>([]);
  const list = ids.map((id) => a.pending?.find((x) => x.id === id)).filter((x): x is Proposal => !!x);
  const waiting = list.filter((x) => x.state === "waiting");
  if (!list.length) return null;
  async function answer(pr: Proposal, yes: boolean) {
    setGoing((g) => [...g, pr.id]);
    const r = await post({ op: "answer", id: a.id, proposal: pr.id, yes });
    setGoing((g) => g.filter((x) => x !== pr.id));
    if (r.ok) replace(r.assistant); else toast(r.error ?? "Couldn’t do that", { icon: "x", tone: "bad" });
  }
  // Cards it drew to be looked at first aren't part of "Do all": each is opened, and placed (or one is picked) by hand.
  const plain = list.filter((x) => !x.cards?.length), plainWaiting = waiting.filter((x) => !x.cards?.length);
  const drawn = list.filter((x) => x.cards?.length);
  // (Versions of the same card sit together.)
  const sets = drawn.reduce<Proposal[][]>((out, pr) => { const at = pr.pick ? out.find((g) => g[0].pick === pr.pick) : undefined; if (at) at.push(pr); else out.push([pr]); return out; }, []);
  async function all() { for (const pr of plainWaiting) await answer(pr, true); }
  return (
    <div className="mt-2 max-w-[92%] space-y-2">
      {sets.map((prs) => <DraftCards key={prs[0].id} prs={prs} by={a.name} connected={connected} going={going} onAnswer={(pr, yes) => void answer(pr, yes)} />)}
      {plainWaiting.length > 1 && (
        <div className="flex items-center gap-2 text-[12px] text-ink-3">
          <span className="flex-1">{plainWaiting.length} things wait for your OK</span>
          <button type="button" disabled={!connected || going.length > 0} onClick={() => void all()} className="btn btn-dark press h-7 px-3 text-[12px]">Do all {plainWaiting.length}</button>
        </div>
      )}
      {plain.map((pr) => (
        <div key={pr.id} className={`rounded-xl border bg-white px-3 py-2.5 ${pr.state === "waiting" ? "border-line-strong" : "border-line"}`} role="group" aria-label={`${a.name} asks to: ${pr.title}`}>
          <p className="font-medium leading-snug">{pr.title}</p>
          {(pr.to || pr.about) && <p className="mt-0.5 text-[12px] text-ink-3">{[pr.to ? `To ${pr.to}` : "", pr.about ?? ""].filter(Boolean).join(" · ")}</p>}
          {pr.text && <div className="mt-2 max-h-52 overflow-y-auto rounded-lg bg-lane px-2.5 py-2 text-[13px] leading-relaxed [&_p+p]:mt-1.5"><RichText text={pr.text} /></div>}
          {pr.state === "waiting" ? (
            <div className="mt-2.5 flex items-center gap-1.5">
              <button type="button" disabled={!connected || going.includes(pr.id)} onClick={() => void answer(pr, true)} className="btn btn-dark press h-8 px-3.5 text-[12.5px]">{going.includes(pr.id) ? "Doing it…" : "Do it"}</button>
              <button type="button" disabled={going.includes(pr.id)} onClick={() => void answer(pr, false)} className="btn btn-ghost press h-8 px-3 text-[12.5px]">Not now</button>
            </div>
          ) : pr.state === "done"
            ? <p className="mt-2 flex items-start gap-1.5 text-[12px] text-ink-3"><Icon name="check" size={12} className="mt-[2px] flex-none text-ok" />{pr.result || "Done"}</p>
            : <p className={`mt-2 text-[12px] ${pr.result ? "text-warn" : "text-ink-3"}`}>{pr.result ? `Didn’t work: ${pr.result}` : "Not done"}</p>}
        </div>
      ))}
    </div>
  );
}

/**
 * Talking with an assistant: the one conversation it has with its teacher (the same on every card and in the Inbox),
 * its replies' choices as buttons, files it made, and a box to say something. From a card, it knows which card; what
 * was said on other cards is marked with theirs. While it works, every step shows as it's taken (and can be stopped);
 * after, what it did stays under its answer, with a way to open each thing it made or changed.
 */
export function AssistantTalk({ a, card, connected, tall = false, onFile }: { a: Assistant; card?: TalkCard; connected: boolean; tall?: boolean; onFile: (f: AssistantFile) => void }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [reading, setReading] = useState(false);
  const [more, setMore] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const pickFile = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  /** What was just asked (to show a place once the answer comes, when they asked where). */
  const asked = useRef<{ words: string; lines: number } | null>(null);
  /** How many times in a row she's gone on by herself after a press (Olive v0.1). */
  const chain = useRef(0);
  // At work: on an answer (wherever it was asked, even before this page was opened), or on a task of its own.
  const working = atWork(a.live);
  const jobs = (a.jobs ?? []).filter((j) => atWork(j.live));
  const busy = sending || working;
  const watching = working || jobs.length > 0;
  // While it works, what it's doing (asked for every second: just that, not every conversation), step by step.
  useEffect(() => {
    if (!watching) return;
    let off = false;
    const t = setInterval(async () => {
      const r = await fetch(`/api/assistants?live=${encodeURIComponent(a.id)}`).then((x) => x.json()).catch(() => null);
      if (off || !r?.ok) return;
      const mine = cache?.find((x) => x.id === a.id);
      // It said something new (its answer, a task's report): the whole conversation is read again.
      if (mine && (r.lines !== mine.chat.length || (!r.live && mine.live))) { await load(); return; }
      patch(a.id, (x) => ({ ...x, live: r.live ?? undefined, jobs: x.jobs?.map((j) => ({ ...j, live: (r.jobs as { id: string; live: Live }[]).find((y) => y.id === j.id)?.live })) }));
    }, 1000);
    return () => { off = true; clearInterval(t); };
  }, [watching, a.id]);
  // The box grows with what's typed (up to a few lines), and back when it's sent.
  useEffect(() => { const el = box.current; if (!el) return; el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 160)}px`; }, [text]);
  // The newest thing stays in view: a new line, and each new step while it works.
  const stepCount = (a.live?.steps.length ?? 0) + jobs.reduce((n, j) => n + (j.live?.steps.length ?? 0), 0);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [a.chat.length, busy, a.id, stepCount]);
  // What loads after (a list of changes, a picture) doesn't pull the conversation away from its end, if they were there.
  const [listEl, list] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = listEl;
    if (!el || typeof ResizeObserver === "undefined") return;
    let atEnd = true;
    const onScroll = () => { atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 40; };
    const ro = new ResizeObserver(() => { if (atEnd) el.scrollTop = el.scrollHeight; });
    el.addEventListener("scroll", onScroll, { passive: true });
    Array.from(el.children).forEach((c) => ro.observe(c));
    const mo = new MutationObserver(() => { Array.from(el.children).forEach((c) => ro.observe(c)); if (atEnd) el.scrollTop = el.scrollHeight; });
    mo.observe(el, { childList: true });
    el.scrollTop = el.scrollHeight;
    return () => { ro.disconnect(); mo.disconnect(); el.removeEventListener("scroll", onScroll); };
  }, [listEl, a.id]);
  // The first time they meet: it says hello itself (for this card, if it's met on one), once.
  const fresh = !a.chat.length;
  useEffect(() => {
    if (!fresh || !connected || greeted.has(a.id)) return;
    greeted.add(a.id);
    // (Its answer goes to the shared list, so it shows wherever they are by then.)
    void (async () => {
      setSending(true);
      const r = await post({ op: "hello", id: a.id, card });
      setSending(false);
      if (r.ok) replace(r.assistant); else greeted.delete(a.id);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.id, fresh, connected]);

  useEffect(() => { setWorking(a.id, busy); }, [busy, a.id]);
  /** What was just sent, until it lands (v0.25: something said meanwhile waits for it). */
  const landing = useRef<Promise<unknown> | null>(null);
  async function say(words: string): Promise<boolean> {
    if (!words.trim()) return false;
    // Olive v0.25: said while she works, it goes into what she's doing (at her next step), not after it. (Just sent and
    // not yet under way: once what was sent has landed, so the two can't start apart.)
    if (sending || working) {
      setText("");
      setListening(a.id, false);
      // (Shown at once, as anything said is; the conversation from the server takes its place.)
      replace({ ...a, chat: [...a.chat, { from: "me", text: words.trim(), at: clock(), steer: true, ...(card ? { card: card.title } : {}) }] });
      if (sending) await landing.current;
      const r = await post({ op: "talk", id: a.id, text: words, card, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, where: typedWhereNow() });
      // (She'd already finished: it's a new request, watched like any other.)
      if (r.ok && r.started) { asked.current = { words, lines: (r.assistant as Assistant).chat.length }; replace(r.assistant as Assistant); return true; }
      if (!r.ok) { replace(a); setText(words); toast(r.error ?? `${a.name} couldn’t take that in just now.`, { icon: "x", tone: "bad" }); return false; }
      if (r.assistant) replace(r.assistant as Assistant);
      return true;
    }
    setListening(a.id, false);
    setSending(true); setText("");
    // What was said shows at once; the answer comes when it's ready.
    replace({ ...a, chat: [...a.chat, { from: "me", text: words.trim(), at: clock(), ...(card ? { card: card.title } : {}) }] });
    // Where they are on the site, so it can show them things there.
    await labsNow();
    chain.current = 0;
    const where = typedWhereNow();
    // She's at the open card at once.
    oliveStarts(startOn() ?? namedOn(words));
    const sent = post({ op: "talk", id: a.id, text: words, card, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, where });
    landing.current = sent;
    const r = await sent;
    // (What they're looking at, for her to see if she needs to.)
    if (r.ok) void sendPage();
    setSending(false);
    if (!r.ok) { replace(a); setText(words); toast(r.error ?? "Your assistant couldn’t answer just now.", { icon: "x", tone: "bad" }); return false; }
    // It's working now, on its own: the page watches (above) until its answer is in the conversation.
    asked.current = { words, lines: (r.assistant as Assistant).chat.length };
    replace(r.assistant);
    return true;
  }
  // Talking out loud (one call for the whole page, so it goes on after the Inbox is closed): what's said goes to it as
  // if typed, and its answer is spoken back.
  const call = useCall();
  const voiceReady = useVoiceReady();
  const onCall = call.state !== "off" && call.id === a.id;
  // Its answer came. It wants to show them something: when they asked how or where, it does, now; otherwise the answer
  // stays on screen to be read, with Show me under it.
  const lastLine = a.chat.at(-1);
  useEffect(() => {
    const q = asked.current;
    if (!q || working || !lastLine || lastLine.from !== "ai" || a.chat.length <= q.lines) return;
    asked.current = null;
    // (How the site looks, changed from her face; and a door to a page for what she can't do from here, unless she's
    // taking them there now.)
    if (lastLine.show && ASKS_WHERE.test(q.words)) { show(a, lastLine); if (lastLine.look) applyLook(lastLine.look); }
    else oliveDoes(lastLine, { who: a });
    // Words for the box they were last writing in: typed in now, as they watch.
    if (lastLine.write) void typeInto(lastLine.write.field, lastLine.write.text, { name: a.name, color: a.face?.color ?? "#4b56a8" });
    // (Olive v0.1: a press of hers isn't the end. Once the page settles she sees what came up and goes on, a few
    // times at most, so a request that takes several presses is done in one go.)
    const pressed = pressedOf(lastLine);
    if (v01() && pressed && !lastLine.stopped && !lastLine.failed && chain.current < 6) {
      chain.current++;
      void (async () => {
        setSending(true);
        const r = await goOn(a.id, pressed, readA11y());
        setSending(false);
        if (!r.ok) { toast(r.error ?? `${a.name} couldn’t go on.`, { icon: "x", tone: "bad" }); return; }
        if (r.settled) return;
        asked.current = { words: q.words, lines: (r.assistant as Assistant).chat.length };
        replace(r.assistant as Assistant);
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.chat.length, working]);
  const stop = (job?: string) => void post({ op: "stop", id: a.id, ...(job ? { job } : {}) });
  /** Show the place a line points to (and keep the picture, if it took one). */
  function show(x: Assistant, l: Assistant["chat"][number]) {
    if (!l.show) return;
    showSpot(x, l.show, async (blob) => {
      const up = await uploadFile(new File([blob], "olive-shows.png", { type: "image/png" })).catch(() => null);
      if (!up || !("url" in up) || !up.url) return;
      const k = await post({ op: "shot", id: x.id, at: l.at, url: up.url });
      if (k.ok) replace(k.assistant);
    });
  }
  const shown = a.chat.slice(-((tall ? 40 : 12) + more));
  async function suggest(id: string, answer: "always" | "card" | "no") {
    const r = await post({ op: "suggest", id: a.id, suggest: id, answer });
    if (r.ok) replace(r.assistant); else toast(r.error ?? "Couldn’t do that", { icon: "x", tone: "bad" });
  }
  // What it said on its own is seen once it's on screen.
  const unread = a.unread ?? 0;
  useEffect(() => { if (unread > 0) void post({ op: "seen", id: a.id }).then((r) => { if (r.ok) patch(a.id, (x) => ({ ...x, unread: 0 })); }); }, [unread, a.id]);
  async function read(f: File) {
    setReading(true);
    if (await giveFile(a, f)) toast(`${a.name} has read “${f.name}”`, { icon: "check" });
    setReading(false);
  }
  return (
    <div className={`flex min-h-0 flex-col ${tall ? "flex-1" : ""}`}>
      <div ref={list} className={`min-h-0 space-y-2.5 overflow-y-auto pr-1 ${tall ? "flex-1" : "max-h-72"}`} aria-label={`Talking with ${a.name}`} aria-live="polite">
        {!a.chat.length && !busy && !connected && (
          <p className="w-fit max-w-[92%] rounded-[4px_14px_14px_14px] bg-[#eef0fb] px-3 py-2 leading-relaxed">I’m {a.name}, {a.role.toLowerCase()}. Once your AI is connected in Settings, we can talk.</p>
        )}
        {a.chat.length > shown.length && <button type="button" onClick={() => setMore((n) => n + 40)} className="press mx-auto block rounded-full px-3 py-1 text-[12px] text-ink-3 hover:bg-lane hover:text-ink">Earlier</button>}
        {shown.map((l, i) => (
          <div key={`${l.at}-${i}`}>
            {/* Said on another card (or, here in the Inbox, on any card): which. */}
            {l.card && l.card !== card?.title && (shown[i - 1]?.card !== l.card) && <p className={`mb-1 text-[11px] text-ink-3 ${l.from === "me" ? "text-right" : ""}`}>on “{l.card}”</p>}
            {/* Said out loud on a call: marked where a run of it begins. */}
            {l.voice && !l.call && !shown[i - 1]?.voice && <p className="mb-1 flex items-center justify-center gap-1 text-[11px] text-ink-3"><Icon name="mic" size={11} /> On a call · {new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>}
            {l.job && <p className="mb-1 flex items-center gap-1 text-[11px] text-ink-3"><Icon name="clock" size={11} /> {l.job} · {new Date(l.at).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}</p>}
            {l.call ? <CallLine l={l} name={a.name} />
              : l.from === "me"
              ? <p className="ml-auto w-fit max-w-[92%] whitespace-pre-wrap rounded-[14px_4px_14px_14px] bg-ink px-3 py-2 leading-relaxed text-white">{l.text}</p>
              : l.failed
                // It couldn't answer: said plainly, with a way to try again (what was asked is still above).
                ? <div className="w-fit max-w-[92%] rounded-[4px_14px_14px_14px] border border-[#ecd9b8] bg-[#fdf7ea] px-3 py-2 leading-relaxed">
                    <p>{l.text}</p>
                    {i === shown.length - 1 && !busy && (() => { const before = shown.slice(0, i).reverse().find((x) => x.from === "me"); return before ? <button type="button" disabled={!connected} onClick={() => void say(before.text)} className="btn btn-ghost press mt-1.5 h-7 px-2.5 text-[12px]"><Icon name="reset" size={11} /> Try again</button> : null; })()}
                  </div>
                : <div className="w-fit max-w-[92%] rounded-[4px_14px_14px_14px] bg-[#eef0fb] px-3 py-2 leading-relaxed [&_p+p]:mt-1.5"><RichText text={l.text} /></div>}
            {/* Something live it sent with its words: to use, right here. One that doesn't run can be sent back with a press;
                words it hands over (a choice made in it) go in the reply box, to send. */}
            {l.piece && <LivePiece html={l.piece.html} title={l.piece.title} className="mt-2"
              onFix={connected && !busy ? (err) => void say(`Your piece “${l.piece!.title ?? "the last one"}” didn’t run: ${err}. Put it right and send it again.`) : undefined}
              onSay={(words) => { setText(words); requestAnimationFrame(() => box.current?.focus()); }} />}
              {l.model && <KilnModel kiln={l.model.kiln} title={l.model.title} className="mt-2"
                onFix={connected && !busy ? (err) => void say(`Your 3D model “${l.model!.title ?? "the last one"}” didn’t build here: ${err}. Put it right and send it again.`) : undefined} />}
            {/* What it did to get there: what it made or changed (each to open), and the rest folded away. */}
            {!!l.steps?.length && <Trail steps={l.steps} took={l.took} tokens={l.tokens} plan={l.plan} />}
            {l.via && <p className="mt-1 text-[11.5px] text-ink-3" title={l.via.why}>Answered with {l.via.model}{l.via.lighter ? ", a lighter model than yours, so check it" : ""}: your model didn’t answer just then.</p>}
            {/* A place it showed: shown again on a press, and the picture it kept. */}
            {l.portal && <button type="button" onClick={() => router.push(goUrl(l.portal!.go))} className="press mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] text-[#4b56a8] hover:bg-[#eef0fb]"><Icon name="arrow" size={12} /> {l.portal.say}</button>}
            {l.show && <button type="button" onClick={() => show(a, l)} className="press mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] text-[#4b56a8] hover:bg-[#eef0fb]"><Icon name="eye" size={12} /> Show me{l.shot ? " again" : ""}</button>}
            {l.shot && <a href={l.shot} target="_blank" rel="noreferrer" className="mt-1.5 block w-fit"><img src={l.shot} alt="Where it is, on the page" className="max-h-60 max-w-full rounded-xl border border-line" /></a>}
            {l.brief && <BriefCard id={l.brief} accent={a.face.color} />}
                {l.checking && !l.brief && <p className="mt-1.5 flex items-center gap-1.5 text-[11.5px] text-ink-3" data-checking><span className="block h-1.5 w-1.5 animate-pulse rounded-full" style={{ background: a.face.color }} />Checking the sources for this…</p>}
            {l.file && (() => { const f = a.files?.find((x) => x.name === l.file); return f ? (
              <button type="button" onClick={() => onFile(f)} className="press mt-1.5 flex items-center gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5 text-left hover:border-line-strong">
                <Icon name="file" size={14} className="text-[#4b56a8]" /><span className="font-medium">{f.name}</span><span className="text-[11.5px] text-ink-3">Open</span>
              </button>) : null; })()}
            {/* A rule it noticed in the teacher's own feedback: keep it for everything, just on that card, or not. */}
            {l.suggest && (l.suggest.state === "waiting" ? (
              <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label={`${a.name} asks: keep doing this?`}>
                <button type="button" onClick={() => void suggest(l.suggest!.id, "always")} className="btn btn-dark press h-8 px-3.5 text-[12.5px]">Always</button>
                {l.suggest.card && <button type="button" onClick={() => void suggest(l.suggest!.id, "card")} className="btn btn-ghost press h-8 px-3 text-[12.5px]">Just on “{l.suggest.card}”</button>}
                <button type="button" onClick={() => void suggest(l.suggest!.id, "no")} className="btn btn-ghost press h-8 px-3 text-[12.5px]">No</button>
              </div>
            ) : <p className="mt-1 text-[11.5px] text-ink-3">{l.suggest.state === "no" ? "Not kept" : l.suggest.state === "card" ? `✓ Kept for “${l.suggest.card}”` : "✓ Kept"}</p>)}
            {/* What it asks to do: each with who it reaches and its words, and Do it or Not now. */}
            {(l.proposals?.length || l.proposal) && <Asks a={a} ids={l.proposals ?? [l.proposal!]} connected={connected} />}
            {l.laptop && v01() && <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("questhand:laptop-open", { detail: l.laptop }))} className="press mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] text-[#4b56a8] hover:bg-[#eef0fb]"><Icon name="arrow" size={12} /> See it on the laptop</button>}
            {/* Olive v0.1 (V1): what this answer changed, to accept or undo (each round under its latest line). */}
            {l.rounds?.filter((x) => !a.chat.slice(a.chat.indexOf(l) + 1).some((y) => y.rounds?.some((z) => z.round === x.round))).map((x) => <ChangeReview key={x.round} course={x.course} round={x.round} mode={x.mode} name={a.name} />)}
            {/* The replies it offers, under its latest message only: a short numbered list (press one, or its
                number), and "Something else" to write your own. */}
            {l.from === "ai" && i === shown.length - 1 && !busy && !!l.choices?.length && (
              <div className="assistant-choices mt-2 overflow-hidden rounded-[14px] border border-line bg-white" role="group" aria-label={`${a.name} suggests`}>
                {l.choices.slice(0, 3).map((c, k) => (
                  <button key={c} type="button" disabled={!connected} onClick={() => void say(c)}
                    className="group flex w-full items-center gap-2.5 border-b border-line px-2.5 py-2 text-left text-[13px] transition-colors last:border-b-0 hover:bg-lane disabled:opacity-50">
                    <kbd className="grid h-5 w-5 flex-none place-items-center rounded-md bg-lane font-sans text-[11px] text-ink-3 transition-colors group-hover:bg-ink group-hover:text-white">{k + 1}</kbd>
                    <span className="flex-1">{c}</span>
                    <Icon name="arrow" size={13} className="text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />
                  </button>
                ))}
                <button type="button" onClick={() => box.current?.focus()} className="group flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-[13px] text-ink-3 transition-colors hover:bg-lane hover:text-ink">
                  <span className="grid h-5 w-5 flex-none place-items-center rounded-md bg-lane"><Icon name="pencil" size={11} /></span>
                  <span className="flex-1">Something else…</span>
                </button>
              </div>
            )}
          </div>
        ))}
        {/* At work on an answer: each step as it's taken. (Just sent, or saying hello: three dots.) */}
        {working && a.live ? <Working live={a.live} name={a.name} onStop={() => stop()} />
          : sending && <p className="flex w-fit gap-1 rounded-[4px_14px_14px_14px] bg-[#eef0fb] px-3 py-3" aria-label={`${a.name} is writing`}>{[0, 1, 2].map((k) => <span key={k} className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#4b56a8]" style={{ animationDelay: `${k * 150}ms` }} />)}</p>}
        {/* At work on a task of its own (scheduled, or in the background): the same, under the task's name. */}
        {jobs.map((j) => <Working key={j.id} live={j.live!} title={j.title} name={a.name} onStop={() => stop(j.id)} />)}
        <div ref={end} />
      </div>
      {/* One quiet box at the bottom: + gives it a file to read; Enter sends (Shift+Enter, a new line). While talking out
          loud, what's being said and End, in its place. */}
      {onCall ? <VoiceBar /> : <form className="mt-3 flex flex-none items-end gap-1 rounded-[18px] border border-line bg-white p-1.5 shadow-[0_4px_14px_-10px_rgba(20,20,18,0.35)] transition-colors focus-within:border-line-strong" onSubmit={(e) => { e.preventDefault(); void say(text); }}>
        <input ref={pickFile} type="file" accept=".pdf,.docx,.md,.markdown,.txt,.csv,.png,.jpg,.jpeg,.webp,.gif" className="hidden" aria-label="A file to read" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void read(f); }} />
        <button type="button" onClick={() => pickFile.current?.click()} disabled={reading || !connected} aria-label={`Give ${a.name} a file to read`} title={reading ? "Reading…" : "Give a file to read"}
          className="press grid h-8 w-8 flex-none place-items-center rounded-full text-ink-3 hover:bg-lane hover:text-ink disabled:opacity-50">{reading ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-line-strong border-t-ink" /> : <Icon name="plus" size={16} />}</button>
        <textarea ref={box} rows={1} value={text} onChange={(e) => { setText(e.target.value); setListening(a.id, !!e.target.value.trim()); }} onBlur={() => setListening(a.id, false)} disabled={!connected}
          onKeyDown={(e) => { const pick = !text && /^[1-3]$/.test(e.key) ? shown.at(-1)?.choices?.[Number(e.key) - 1] : undefined; if (pick && shown.at(-1)?.from === "ai" && !busy) { e.preventDefault(); void say(pick); return; } if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void say(text); } }}
          placeholder={connected ? (working ? `Tell ${a.name} more while she works…` : `Reply to ${a.name}…`) : "Connect your AI in Settings to talk"} aria-label={`Tell ${a.name} something`}
          className="max-h-40 min-h-8 flex-1 resize-none bg-transparent px-1 py-1.5 text-[13.5px] leading-snug outline-none placeholder:text-ink-3" />
        {/* While it works, the send button is Stop — until something's typed: then it's Send, and what's sent goes into
            what she's doing (Olive v0.25). */}
        {working && !text.trim() ? (
          <button type="button" onClick={() => stop()} aria-label={`Stop ${a.name}`} title="Stop" className="press grid h-8 w-8 flex-none place-items-center rounded-full bg-ink text-white">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-white" aria-hidden="true" />
          </button>
        ) : !text.trim() && connected && voiceReady ? (
          // Nothing typed: talk out loud instead (with an OpenAI key; without one there's no calling).
          <button type="button" onClick={() => void startCall(a)} disabled={call.state !== "off"} aria-label={`Talk with ${a.name} out loud`} title="Talk out loud"
            className="press grid h-8 w-8 flex-none place-items-center rounded-full bg-ink text-white">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M4 10v4" /><path d="M8.5 6v12" /><path d="M13 9v6" /><path d="M17.5 4v16" /><path d="M22 10v4" /></svg>
          </button>
        ) : (
          <button type="submit" disabled={sending || !text.trim() || !connected} aria-label={working ? `Tell ${a.name} while she works` : "Send"} title={working ? "Send: she takes it in as she works" : "Send"}
            className="press grid h-8 w-8 flex-none place-items-center rounded-full bg-ink text-white transition-colors disabled:bg-line-strong">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5" /><path d="m5 12 7-7 7 7" /></svg>
          </button>
        )}
      </form>}
    </div>
  );
}

/** Give an assistant a file to read: its words are taken out and kept with it. */
async function giveFile(a: Assistant, f: File, card?: { id: string; title: string }): Promise<boolean> {
  const fd = new FormData();
  fd.set("id", a.id); fd.set("file", f);
  if (card) { fd.set("card", card.id); fd.set("cardTitle", card.title); }
  const r = await fetch("/api/assistants/file", { method: "POST", body: fd }).then((x) => x.json()).catch(() => ({ ok: false }));
  if (!r.ok) { toast(r.error ?? "Couldn’t add that file", { icon: "x", tone: "bad" }); return false; }
  replace(r.assistant);
  return true;
}

/** What an assistant keeps: what it was told to remember, what it knows about its teacher, and its files. */
/** When a scheduled task runs, in words. */
const DAY_NAMES: Record<string, string> = { sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday" };
const ruleText = (r: JobRule) => r.every === "once" ? "Once" : r.every === "day" ? `Every day at ${r.time}` : r.every === "weekday" ? `Weekdays at ${r.time}` : r.every === "week" ? `Every ${DAY_NAMES[r.day ?? "mon"]} at ${r.time}` : `Every ${r.hours} hours`;
export function AssistantKnows({ a, onFile }: { a: Assistant; onFile: (f: AssistantFile) => void }) {
  const [all, setAll] = useState<"mem" | "about" | null>(null);
  const [knowOpen, setKnowOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const pickFile = useRef<HTMLInputElement>(null);
  async function addFile(f: File) {
    setAdding(true);
    if (await giveFile(a, f)) toast(`${a.name} has read “${f.name}”`, { icon: "check" });
    setAdding(false);
  }
  const drop = async (body: object) => { const r = await post({ id: a.id, ...body }); if (r.ok) replace(r.assistant); };
  // Written in the Notebook by the teacher: kept, or why not.
  const write = async (body: object) => { const r = await post({ id: a.id, ...body }); if (r.ok) { replace(r.assistant); return true; } toast(r.error ?? "Couldn’t keep that", { icon: "x", tone: "bad" }); return false; };
  const list = (items: { id: string; text: string; card?: string }[], which: "mem" | "about", empty: string, gone: (id: string) => void, label: string) => !items.length
    ? <p className="pt-1.5 text-[12.5px] text-ink-3">{empty}</p>
    : (
      <>
        <ul className="space-y-1">
          {(all === which ? items : items.slice(-4)).map((x) => (
            <li key={x.id} className="group/mem flex items-start gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5">
              <span className="min-w-0 flex-1 leading-snug">{x.text}{x.card && <span className="text-ink-3"> · on “{x.card}”</span>}</span>
              <button type="button" onClick={() => gone(x.id)} aria-label={`${label}: ${x.text}`} title={label} className="press grid h-5 w-5 flex-none place-items-center rounded text-ink-3 opacity-0 hover:text-ink focus-visible:opacity-100 group-hover/mem:opacity-100 pointer-coarse:opacity-100"><Icon name="x" size={11} /></button>
            </li>
          ))}
        </ul>
        {items.length > 4 && <button type="button" onClick={() => setAll((v) => (v === which ? null : which))} className="mt-1 text-[12px] text-ink-3 underline">{all === which ? "Fewer" : `All ${items.length}`}</button>}
      </>
    );
  return (
    <>
      {/* What it was told to keep doing ("from now on…", or Always to a rule it noticed): rules, not all it knows. */}
      <span className="pt-1.5 text-ink-2">Your rules<span className="block text-[11.5px] text-ink-3">what you told {a.name} to always do</span></span>
      <div>{list(a.memory, "mem", `None yet. Tell ${a.name} “from now on, …” and it’s kept here. What ${a.name} knows about you and how you like things done are below.`, (id) => void drop({ op: "forget", memory: id }), "Forget this")}</div>
      <span className="pt-1.5 text-ink-2">Knows about you</span>
      <NotebookPanels kind="about" name={a.name} items={(a.about ?? []).map((x) => ({ id: x.id, short: shortLine(x.text), full: x.text }))}
        empty={`${a.name} gets to know you as you talk: who you teach, and how. Or write it here yourself.`}
        onSave={(id, text) => write({ op: "notebook", kind: "about", item: id, text })} onRemove={(id) => void drop({ op: "unlearn", about: id })} />
      <span className="pt-1.5 text-ink-2">Know-how<span className="block text-[11.5px] text-ink-3">how you like things done</span></span>
      <NotebookPanels kind="know" name={a.name} items={(a.know ?? []).map((k) => ({ id: k.id, short: k.title, title: k.title, full: k.text, tag: k.forFeedback ? "feedback" : undefined }))}
        empty={`${a.name} writes down how you like things done (feedback, rubrics, a unit…) as you work together, and fixes it when you correct ${a.name}.`}
        onSave={(id, text, title) => write({ op: "notebook", kind: "know", item: id, text, title })} onRemove={(id) => void drop({ op: "forgetKnow", know: id })} />
      {/* Tools it wrote for itself (for a job it had no tool for), kept to use again: listed once there are some. */}
      {!!a.tools?.length && <>
        <span className="pt-1.5 text-ink-2">Own tools<span className="block text-[11.5px] text-ink-3">made for jobs it had no tool for</span></span>
        <ul className="space-y-1">
          {a.tools.map((t) => (
            <li key={t.id} className="group/kh rounded-lg border border-line bg-white">
              <div className="flex items-start gap-2 px-2.5 py-1.5">
                <button type="button" onClick={() => setKnowOpen((v) => (v === t.id ? null : t.id))} aria-expanded={knowOpen === t.id} className="min-w-0 flex-1 text-left">
                  <span className="mono block text-[12.5px] font-medium">{t.name}{!!t.used && <span className="ml-1.5 font-sans text-[11px] font-normal text-ink-3">used {t.used}×</span>}</span>
                  <span className="block text-[11.5px] text-ink-3">{t.what}</span>
                </button>
                <button type="button" onClick={() => void drop({ op: "dropTool", tool: t.id })} aria-label={`Remove “${t.name}”`} title="Remove this tool" className="press grid h-5 w-5 flex-none place-items-center rounded text-ink-3 opacity-0 hover:text-ink focus-visible:opacity-100 group-hover/kh:opacity-100 pointer-coarse:opacity-100"><Icon name="x" size={11} /></button>
              </div>
              {knowOpen === t.id && <pre className="mono max-h-56 overflow-auto border-t border-line px-2.5 py-2 text-[11.5px] leading-relaxed whitespace-pre-wrap">{t.code}</pre>}
            </li>
          ))}
        </ul>
      </>}
      <span className="pt-1.5 text-ink-2">On a schedule</span>
      <div>
        {!a.jobs?.length ? <p className="pt-1.5 text-[12.5px] text-ink-3">Ask {a.name} for something regular (“every Friday, tell me who hasn’t handed in”) and it shows here.</p> : (
          <ul className="space-y-1">
            {a.jobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-line bg-white px-2.5 py-1.5">
                <Icon name="clock" size={13} className="text-ink-3" />
                <span className="min-w-0 flex-1"><span className="block font-medium">{j.title}</span>
                  <span className="block text-[11.5px] text-ink-3">{ruleText(j.rule)}{!j.running && j.quiet ? " · last time: nothing new" : ""}{j.running ? " · working on it now" : j.paused ? " · paused" : ` · next ${new Date(j.next).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`}</span></span>
                <button type="button" onClick={() => void drop({ op: "job", job: j.id, do: "run" })} disabled={j.running} className="press rounded-md px-1.5 py-0.5 text-[11.5px] text-ink-2 hover:bg-lane hover:text-ink disabled:opacity-40">Run now</button>
                <button type="button" onClick={() => void drop({ op: "job", job: j.id, do: j.paused ? "resume" : "pause" })} className="press rounded-md px-1.5 py-0.5 text-[11.5px] text-ink-2 hover:bg-lane hover:text-ink">{j.paused ? "Resume" : "Pause"}</button>
                <button type="button" onClick={() => void drop({ op: "job", job: j.id, do: "remove" })} aria-label={`Stop “${j.title}”`} title="Stop" className="press grid h-5 w-5 place-items-center rounded text-ink-3 hover:text-ink"><Icon name="x" size={11} /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <span className="pt-1.5 text-ink-2">{a.name} may</span>
      <div className="grid gap-2">
        {([["build", "Build", "Make and change courses, lessons and cards (where no student is yet)", "do"], ["students", "Reach students", "Deal and change cards students have, give feedback, send reminders, make videos", "ask"]] as const).map(([area, name, what, start]) => {
          const level = a.may?.[area] ?? start;
          return (
            <div key={area} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-white px-2.5 py-2">
              <span className="min-w-0 flex-1"><span className="block font-medium">{name}</span><span className="block text-[11.5px] text-ink-3">{what}</span></span>
              <span className="inline-flex rounded-[8px] bg-lane p-[2px]" role="radiogroup" aria-label={`${a.name} may: ${name}`}>
                {([["all", "Do all", "Does everything here without asking, big things too"], ["do", "Auto", "Does small things, asks you before big ones"], ["ask", "Ask me", "Asks you before everything here"], ["never", "Never", "Won’t do anything here"]] as const).map(([v, label, tip]) => (
                  <button key={v} type="button" role="radio" aria-checked={level === v} title={tip} onClick={() => void drop({ op: "may", area, level: v })}
                    className={`press h-6 rounded-[6px] px-2 text-[11.5px] ${level === v ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>{label}</button>
                ))}
              </span>
            </div>
          );
        })}
        <p className="text-[11.5px] text-ink-3">Big things are deleting, dealing, and changing who’s in a class or who it’s shared with: Auto asks you first. Reading is always fine. Only you can delete a whole course or change your account.</p>
      </div>
      <span className="pt-1.5 text-ink-2">{a.name}’s files</span>
      <div>
        {!!a.files?.length && (
          <ul className="mb-1.5 space-y-1">
            {a.files.map((f) => (
              <li key={f.id} className="group/file flex items-center gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5">
                <Icon name={f.kind === "made" ? "sparkles" : "file"} size={13} className={f.kind === "made" ? "text-[#4b56a8]" : "text-ink-3"} />
                <button type="button" onClick={() => onFile(f)} className="min-w-0 flex-1 truncate text-left hover:underline">{f.name}{f.card && <span className="text-ink-3"> · on “{f.card.title}”</span>}</button>
                <span className="flex-none text-[11px] text-ink-3">{f.kind === "made" ? `by ${a.name}` : f.pages ? `${f.pages} page${f.pages === 1 ? "" : "s"}` : `${Math.max(1, Math.round(f.text.length / 1000))}k characters`}</span>
                <button type="button" onClick={() => void drop({ op: "removeFile", file: f.id })} aria-label={`Remove “${f.name}”`} title="Remove" className="press grid h-5 w-5 flex-none place-items-center rounded text-ink-3 opacity-0 hover:text-ink focus-visible:opacity-100 group-hover/file:opacity-100 pointer-coarse:opacity-100"><Icon name="x" size={11} /></button>
              </li>
            ))}
          </ul>
        )}
        <input ref={pickFile} type="file" accept=".pdf,.docx,.md,.markdown,.txt,.csv,.png,.jpg,.jpeg,.webp,.gif" className="hidden" aria-label="A file to read" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addFile(f); }} />
        <button type="button" disabled={adding} onClick={() => pickFile.current?.click()} className="press flex h-9 items-center gap-1.5 rounded-lg border-[1.5px] border-dashed border-line-strong bg-white/60 px-3 text-[12.5px] text-ink-2 hover:border-ink-3 hover:text-ink disabled:opacity-60">
          <Icon name="upload" size={13} /> {adding ? `${a.name} is reading it…` : "Give a file to read (a rubric, a model answer, notes)"}
        </button>
      </div>
      {/* Her version, at the foot of the Notebook: pressed, what changed in each. */}
      <OliveVersion name={a.name} />
    </>
  );
}

/** A file, to read and save: what it says, as the assistant reads it. */
/** Its slides: the text between lines of just "---". */
const slidesOf = (text: string) => text.split(/\n\s*---\s*\n/).map((x) => x.trim()).filter(Boolean);
const baseName = (f: AssistantFile) => f.name.replace(/\.(md|markdown|txt|csv|pdf|docx)$/i, "");

/** Save a file to the teacher's computer. */
function saveAs(data: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const l = document.createElement("a"); l.href = url; l.download = name; l.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * A file an assistant has: to read, download as a Word document (or the Markdown it is), print or save as a PDF, and,
 * when it's slides, present full screen.
 */
export function FileView({ f, by, onClose }: { f: AssistantFile; by?: string; onClose: () => void }) {
  const printable = useRef<HTMLDivElement>(null);
  const [presenting, setPresenting] = useState(false);
  const slides = f.slides ? slidesOf(f.text) : null;
  async function word() {
    const { markdownToDocx } = await import("@/lib/docx");
    saveAs(markdownToDocx(f.text, !!slides) as BlobPart, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", `${baseName(f)}.docx`);
  }
  // Print (or save as PDF): the file as it shows here, in a page of its own; slides one to a landscape page.
  function print() {
    const w = window.open("", "_blank");
    if (!w || !printable.current) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${baseName(f).replace(/</g, "&lt;")}</title><style>
      body{font:15px/1.6 -apple-system,"Segoe UI",sans-serif;color:#1b1b1a;margin:40px auto;max-width:720px;padding:0 24px}
      h1{font-size:26px;margin:0 0 12px}h2{font-size:20px;margin:22px 0 8px}h3{font-size:16px}table{border-collapse:collapse;width:100%;margin:12px 0}td,th{border:1px solid #ccc;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f4f4f1}
      .slide{min-height:80vh;display:flex;flex-direction:column;justify-content:center;page-break-after:always;font-size:22px}.slide h1{font-size:40px}
      @page{margin:18mm}${slides ? "@page{size:A4 landscape}body{max-width:none}" : ""}
    </style></head><body>${printable.current.innerHTML}</body></html>`);
    w.document.close();
    setTimeout(() => { w.focus(); w.print(); }, 300);
  }
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-ink/30 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} role="dialog" aria-label={f.name}>
      <div className="flex max-h-[84vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-4 py-3">
          <Icon name={f.kind === "made" ? "sparkles" : f.looked ? "image" : "file"} size={14} />
          <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
          {f.kind === "made" && by && <span className="mr-1 text-[11.5px] text-ink-3">written by {by}</span>}
          {f.looked && <span className="mr-1 text-[11.5px] text-ink-3">what’s in it, as the AI read it</span>}
          {slides && <button type="button" onClick={() => setPresenting(true)} className="btn btn-dark press h-8 px-3 text-[12.5px]"><Icon name="play" size={11} /> Present</button>}
          <button type="button" onClick={() => void word()} className="btn btn-ghost press h-8 px-3 text-[12.5px]" title="Download as a Word document"><Icon name="download" size={12} /> Word</button>
          <button type="button" onClick={print} className="btn btn-ghost press h-8 px-3 text-[12.5px]" title="Print, or save as a PDF">PDF</button>
          <button type="button" onClick={() => saveAs(f.text, "text/markdown", `${baseName(f)}.md`)} className="btn btn-ghost press h-8 px-2.5 text-[12.5px]" title="Download the Markdown">.md</button>
          {csvOf(f.text) && <button type="button" onClick={() => saveAs(csvOf(f.text)!, "text/csv", `${baseName(f)}.csv`)} className="btn btn-ghost press h-8 px-2.5 text-[12.5px]" title="Download its table as a spreadsheet (CSV)">CSV</button>}
          <button type="button" onClick={onClose} aria-label="Close" className="press grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-lane"><Icon name="x" size={14} /></button>
        </div>
        <div ref={printable} className="overflow-y-auto px-5 py-4">
          {slides
            ? slides.map((x, i) => <section key={i} className="slide mb-3 rounded-xl border border-line p-4"><RichText text={x} className="text-[13.5px] leading-relaxed" /></section>)
            : <RichText text={f.text} className="text-[13.5px] leading-relaxed" />}
        </div>
      </div>
      {presenting && slides && <Present slides={slides} onClose={() => setPresenting(false)} />}
    </div>
  );
}

/** Slides, full screen: arrows (or a click) for the next, Esc to stop. */
function Present({ slides, onClose }: { slides: string[]; onClose: () => void }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
      else if (["ArrowRight", "ArrowDown", " ", "PageDown"].includes(e.key)) setI((x) => Math.min(slides.length - 1, x + 1));
      else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [slides.length, onClose]);
  return (
    <div data-over-inbox className="fixed inset-0 z-[100] flex flex-col bg-white" role="dialog" aria-label="Slides" onClick={() => setI((x) => Math.min(slides.length - 1, x + 1))}>
      <div className="flex flex-1 items-center justify-center overflow-hidden p-[6vw]">
        <div className="w-full max-w-5xl text-[clamp(18px,2.4vw,30px)] leading-snug [&_h1]:mb-[0.6em] [&_h1]:text-[clamp(30px,4.4vw,58px)] [&_h1]:leading-tight"><RichText text={slides[i]} /></div>
      </div>
      <div className="flex items-center justify-between px-6 pb-4 text-[13px] text-ink-3" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} className="press rounded-md px-2 py-1 hover:bg-lane">Esc to stop</button>
        <span className="flex items-center gap-2">
          <button type="button" onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0} aria-label="Previous slide" className="press grid h-8 w-8 place-items-center rounded-full hover:bg-lane disabled:opacity-30"><Icon name="back" size={14} /></button>
          {i + 1} / {slides.length}
          <button type="button" onClick={() => setI((x) => Math.min(slides.length - 1, x + 1))} disabled={i === slides.length - 1} aria-label="Next slide" className="press grid h-8 w-8 rotate-180 place-items-center rounded-full hover:bg-lane disabled:opacity-30"><Icon name="back" size={14} /></button>
        </span>
      </div>
    </div>
  );
}

/**
 * A card's AI feedback, as a person: its assistant's face (pressed, to pick another, make one, or let one go), and the
 * conversation with it, which it knows is about this card. What it keeps is listed under, and a note says what it
 * should know for this card only.
 */
/** Open the Inbox at an assistant (wherever the Inbox is on this page). */
/** A call, hung up: how long, her few words summing it up, and everything said folded away under them. */
function CallLine({ l, name }: { l: ChatLine; name: string }) {
  const [open, setOpen] = useState(false);
  const c = l.call!;
  const mins = Math.max(1, Math.round(c.ms / 60_000));
  return (
    <div className="w-full max-w-[92%] rounded-[4px_14px_14px_14px] border border-[#dfe2f5] bg-[#f6f7fd] px-3 py-2 leading-relaxed">
      <p className="mb-1 flex items-center gap-1.5 text-[11.5px] font-medium text-[#4b56a8]"><Icon name="mic" size={12} /> Call · {mins} min · {new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
      {c.summing && !l.text ? <p className="text-ink-3">Summing it up…</p> : <div className="[&_p+p]:mt-1.5"><RichText text={l.text} /></div>}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="press mt-1 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[12px] text-ink-3 hover:bg-white hover:text-ink">
        <Icon name="chevron" size={11} className={`transition-transform ${open ? "rotate-180" : ""}`} /> {open ? "Hide what was said" : "Show what was said"}
      </button>
      {open && (
        <div className="mt-1.5 space-y-1 border-t border-[#dfe2f5] pt-2 text-[12.5px]">
          {c.lines.map((x, k) => <p key={k}><span className="font-medium text-ink-2">{x.from === "me" ? "You" : name}:</span> <span className="text-ink-2">{x.text}</span></p>)}
        </div>
      )}
    </div>
  );
}

/** Where they are, for typed words: the page as always, and (as a call has it) the last thing they pressed, words they'd
 *  selected and the box they were last writing in, outside the Inbox: so "write this here" works typed too. */
function typedWhereNow() {
  const w = whereNow(readA11y()), t = typedWhere(describe);
  const open = w.open && !w.open.waiting && t.boxes ? { ...w.open, boxes: "update" as const } : w.open;
  return { ...w, ...(t.pointing ? { pointing: t.pointing } : {}), ...(t.field ? { field: t.field } : {}), ...(open ? { open } : {}) };
}
export const openAssistant = (id: string) => window.dispatchEvent(new CustomEvent("questhand:assistant", { detail: id }));

/**
 * AI feedback on one card: on or off, who gives it, anything to tell them for this card only, and files for this card
 * (a rubric, a model answer). The feedback's shape (Free, or the card's guided parts) is set once for the card, under
 * Who gives feedback, and the AI writes in it like classmates do. Who the assistant is, what they remember and may do,
 * and their own files are in the Inbox.
 */
/** The AI panel before any AI is connected: the assistant asleep (z's drifting up), why, and the way to Settings → AI. */
function SleepingHelper({ a }: { a?: Pick<Assistant, "name" | "face"> }) {
  const [peek, setPeek] = useState(false);
  const name = a?.name ?? "Olive";
  return (
    <div className="flex flex-wrap items-center gap-4 text-[13px]">
      <span className="helper-sleep relative flex-none" aria-hidden="true">
        {a?.face ? <AssistantFace face={a.face} size={52} mood={peek ? "wake" : "sleep"} /> : <span className="block h-[52px] w-[52px] rounded-full bg-lane" />}
        {!peek && <span className="helper-zs"><i>z</i><i>z</i><i>z</i></span>}
      </span>
      <span className="min-w-0 flex-1 basis-56">
        <span className="block text-[14px] font-semibold">{peek ? `${name} is waking up…` : `${name} is asleep`}</span>
        <span className="block text-[12.5px] leading-snug text-ink-3">She wakes up once you connect an AI (ChatGPT, Claude or Gemini). It takes about a minute.</span>
      </span>
      <a href="/settings#ai" target="_blank" rel="noreferrer" onPointerEnter={() => setPeek(true)} onPointerLeave={() => setPeek(false)} onFocus={() => setPeek(true)} onBlur={() => setPeek(false)}
        className="btn btn-dark press h-9 flex-none px-4 text-[13px]">Connect your AI <Icon name="arrow" size={12} /></a>
    </div>
  );
}

export function AiAssistant({ m, set, connected }: { m: Module; set: (patch: Partial<Module>) => void; connected: boolean; course?: string }) {
  const list = useAssistants();
  const a = assistantOn(list, m);
  const [pick, setPick] = useState(false);
  const [open, setOpen] = useState<AssistantFile | null>(null);
  const [adding, setAdding] = useState(false);
  const pickFile = useRef<HTMLInputElement>(null);
  if (!list) return <p className="text-[12.5px] text-ink-3">Loading your assistants…</p>;
  const files = a?.files?.filter((f) => f.card?.id === m.id) ?? [];
  async function addFile(f: File) {
    if (!a) return;
    setAdding(true);
    if (await giveFile(a, f, { id: m.id, title: m.title || "Untitled card" })) toast(`${a.name} has read “${f.name}”`, { icon: "check" });
    setAdding(false);
  }
  const drop = async (id: string) => { if (!a) return; const r = await post({ op: "removeFile", id: a.id, file: id }); if (r.ok) replace(r.assistant); };
  // No AI connected yet: nothing here would work, so only this. She's asleep (as she isn't at the top of the page
  // either), and wakes up once an AI is connected.
  if (!connected) return <SleepingHelper a={a} />;
  return (
    <div className="grid gap-3 text-[13px]">
      <div className="flex items-center gap-2">
        <span className="inline-flex rounded-[9px] bg-lane p-[3px]" role="radiogroup" aria-label="AI feedback">
          {([[false, "Off"], [true, "On"]] as const).map(([v, name]) => (
            <button key={name} type="button" role="radio" aria-checked={!!m.aiFeedback === v} onClick={() => set({ aiFeedback: v || undefined })}
              className={`press h-7 rounded-[7px] px-3 text-[12.5px] ${!!m.aiFeedback === v ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>{name}</button>
          ))}
        </span>
        {!connected && <a href="/settings#ai" target="_blank" rel="noreferrer" className="text-[12px] text-warn underline">Connect your AI in Settings first</a>}
      </div>
      {!a ? (
        <button type="button" onClick={async () => { const x = await makeAssistant(); if (x) set({ aiAssistant: x.id }); }} className="press w-fit rounded-xl border-[1.5px] border-dashed border-line-strong px-4 py-3 text-ink-2 hover:text-ink">+ Make an assistant</button>
      ) : (
        <div className="grid items-start gap-x-3 gap-y-2.5 sm:grid-cols-[8.5rem_1fr]">
          <span className="pt-1.5 text-ink-2">Who gives it</span>
          <div className="relative">
            <button type="button" onClick={() => setPick((v) => !v)} aria-expanded={pick} aria-label={`${a.name}. Change assistant`}
              className="press inline-flex items-center gap-2 rounded-full border border-line bg-white py-[3px] pl-[3px] pr-3 hover:border-line-strong">
              <LiveFace a={a} size={26} /><span className="font-medium">{a.name}</span><LiveStatus a={a} className="text-[11.5px]" />
              {list.length > 1 && <Icon name="chevron" size={11} className="text-ink-3" />}
            </button>
            {pick && (
              <div role="listbox" aria-label="Your assistants" className="absolute left-0 top-[40px] z-20 w-60 rounded-xl bg-white p-1.5 text-left shadow-[0_16px_34px_-14px_rgba(20,20,18,0.35),inset_0_0_0_1px_#e6e5e0]">
                {list.map((x) => (
                  <button key={x.id} type="button" role="option" aria-selected={x.id === a.id} onClick={() => { set({ aiAssistant: x.id }); setPick(false); }}
                    className={`flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left ${x.id === a.id ? "bg-lane" : "hover:bg-lane"}`}>
                    <AssistantFace face={x.face} size={28} />
                    <span className="min-w-0"><span className="block truncate font-medium">{x.name}</span><span className="block truncate text-[11.5px] text-ink-3">{x.role}</span></span>
                  </button>
                ))}
                <button type="button" onClick={async () => { setPick(false); const x = await makeAssistant(); if (x) set({ aiAssistant: x.id }); }} className="mt-1 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-ink-2 hover:bg-lane hover:text-ink"><Icon name="plus" size={13} /> New assistant</button>
              </div>
            )}
          </div>
          <span className="pt-1.5 text-ink-2">Parts<span className="block text-[11.5px] text-ink-3">as students see them</span></span>
          <div className="space-y-2">
            {(() => {
              // Classmates' guided parts by default; or its own (starting from what it had).
              const from = aiPartsFrom(m);
              const other = peersGuided(m) ? "classmates" : "usual";
              const shown = from === "classmates" ? peerPartsToWrite(m) : AI_USUAL_PARTS;
              return <>
                <Seg label={`${a.name}'s parts`} value={from === "own" ? "own" : other} options={[[other, other === "classmates" ? "Same as classmates" : "Usual"], ["own", `${a.name}'s own`]]}
                  onPick={(v) => set({ aiParts: v === "own" ? (m.aiParts?.length ? m.aiParts : shown.map((p) => ({ ...p }))) : undefined })} />
                {from === "own"
                  ? <PartsEditor parts={m.aiParts!} onChange={(next) => set({ aiParts: next.length ? next : undefined })} label={`${a.name}'s parts`} />
                  : <div className="flex flex-wrap gap-1.5" aria-label={`${a.name} writes in`}>{shown.map((p) => <span key={p.label} title={p.hint} className="rounded-[8px] border border-line bg-white px-2.5 py-1 text-[12.5px] font-medium">{p.label}</span>)}</div>}
                {/* A recording or a video handed in: it listens (or watches). In the usual parts, what it hears goes into
                    Keep and Change, each line with its time; in a card's own parts, it's a Delivery part at the end. */}
                {m.type !== "practice" && (from === "usual" ? (
                  <p className="flex items-center gap-1.5 text-[11.5px] text-ink-3" title="Pace, pauses, filler words, pronunciation and what can be seen. Recordings need a ChatGPT key, videos a ChatGPT or Gemini key.">
                    <Icon name="ear" size={12} className="flex-none" />With a recording or video, How you said it is added: pace, pauses, filler words, voice and more, each to keep or change, with ▶ times.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span title="Pace, pauses, filler words, pronunciation and what can be seen, each with a time. Recordings need a ChatGPT key, videos a ChatGPT or Gemini key."
                      className="inline-flex items-center gap-1 rounded-[8px] border border-dashed border-line-strong bg-white/60 px-2.5 py-1 text-[12.5px] font-medium text-ink-2">
                      <Icon name="ear" size={12} className="text-ink-3" />Delivery
                    </span>
                    <span className="text-[11.5px] text-ink-3">added when they hand in a recording or video</span>
                  </div>
                ))}
              </>;
            })()}
          </div>
          <span className="pt-1.5 text-ink-2">Also tell {a.name}<span className="block text-[11.5px] text-ink-3">for this card only</span></span>
          <textarea value={m.aiNote ?? ""} onChange={(e) => set({ aiNote: e.target.value || undefined })} rows={2}
            placeholder="For example: Don't mark rhythm on this one. Two sentences a part." aria-label={`Also tell ${a.name}, for this card only`} className="field resize-y text-[13px]" />
          <span className="pt-1.5 text-ink-2">{a.name} reads<span className="block text-[11.5px] text-ink-3">for this card only</span></span>
          <div className="flex flex-wrap items-center gap-1.5">
            {files.map((f) => (
              <span key={f.id} className="group/file inline-flex items-center gap-1.5 rounded-lg border border-line bg-white py-1 pl-2 pr-1 text-[12.5px]">
                <Icon name="file" size={13} className="text-ink-3" />
                <button type="button" onClick={() => setOpen(f)} className="max-w-[14rem] truncate hover:underline">{f.name}</button>
                {f.pages ? <span className="text-[11px] text-ink-3">{f.pages} p.</span> : null}
                <button type="button" onClick={() => void drop(f.id)} aria-label={`Remove “${f.name}”`} title="Remove" className="press grid h-5 w-5 place-items-center rounded text-ink-3 hover:bg-lane hover:text-ink"><Icon name="x" size={11} /></button>
              </span>
            ))}
            <input ref={pickFile} type="file" accept=".pdf,.docx,.md,.markdown,.txt,.csv,.png,.jpg,.jpeg,.webp,.gif" className="hidden" aria-label="A file for this card" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addFile(f); }} />
            <button type="button" disabled={adding || files.length >= 5} onClick={() => pickFile.current?.click()}
              className="press inline-flex h-8 items-center gap-1.5 rounded-lg border-[1.5px] border-dashed border-line-strong bg-white/60 px-2.5 text-[12.5px] text-ink-2 hover:border-ink-3 hover:text-ink disabled:opacity-60">
              <Icon name="plus" size={12} /> {adding ? `${a.name} is reading it…` : files.length ? "Give another" : "Give a file (a rubric, a model answer)"}
            </button>
          </div>
        </div>
      )}
      {a && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2.5 text-[12px] text-ink-3">
          <AssistantFace face={a.face} size={18} />
          <span className="flex-1">{a.name}’s memory, own files and what {a.name} may do are in the Inbox.</span>
          <button type="button" onClick={() => openAssistant(a.id)} className="press text-[#4b56a8] hover:underline">Talk with {a.name} in the Inbox →</button>
        </div>
      )}
      {open && <FileView f={open} by={a?.name} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** The Inbox's list of assistants: each by its face and name, and a way to make another. */
export function AssistantRail({ current, onPick }: { current?: string; onPick: (id: string) => void }) {
  const list = useAssistants();
  return (
    <>
      <div className="px-2.5 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-3 max-sm:hidden">Teaching assistants</div>
      {(list ?? []).map((x) => (
        <button key={x.id} type="button" onClick={() => onPick(x.id)} aria-current={current === x.id ? "page" : undefined}
          className={`press flex w-full flex-none items-center gap-2 whitespace-nowrap rounded-lg px-2 py-1.5 text-left text-[13px] max-sm:w-auto ${current === x.id ? "bg-white font-medium text-ink shadow-[0_0_0_1px_var(--color-line,#e6e6e3)]" : "text-ink-2 hover:bg-black/[0.04]"}`}>
          <AssistantFace face={x.face} size={20} />
          <span className="min-w-0 flex-1 truncate">{x.name}</span>
          {(atWork(x.live) || x.jobs?.some((j) => atWork(j.live))) && <span className="h-3 w-3 flex-none animate-spin rounded-full border-2 border-[#c9cdee] border-t-[#4b56a8]" aria-label="Working" />}
          {!!x.unread && current !== x.id && <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#4b56a8] px-1 text-[10.5px] font-semibold text-white" aria-label={`${x.unread} new`}>{x.unread}</span>}
        </button>
      ))}
      <button type="button" onClick={async () => { const x = await makeAssistant(); if (x) onPick(x.id); }} className="press flex w-full flex-none items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-ink-3 hover:bg-black/[0.04] hover:text-ink max-sm:w-auto">
        <Icon name="plus" size={12} /> New assistant
      </button>
    </>
  );
}

/**
 * An assistant in the Inbox: the same conversation as on every card (what was said on a card shows which), and what
 * it keeps: what it was told to remember, what it knows about you, and its files.
 */
export function AssistantRoom({ id, connected, onClose, onGone }: { id: string; connected: boolean; onClose: () => void; onGone: () => void }) {
  const list = useAssistants();
  const a = list?.find((x) => x.id === id);
  const [tab, setTab] = useState<"talk" | "keeps">("talk");
  const [open, setOpen] = useState<AssistantFile | null>(null);
  if (!a) return <p className="p-4 text-[13px] text-ink-3">{list ? "That assistant isn’t here any more." : "Loading…"}</p>;
  return (
    <div className="flex min-h-0 flex-1 flex-col text-[13px]">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <LiveFace a={a} size={52} />
        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{a.name}</span><LiveStatus a={a} className="block truncate text-[12px]" /></span>
        <span className="inline-flex rounded-[9px] bg-lane p-[3px]" role="tablist">
          {([["talk", "Talk"], ["keeps", "Notebook"]] as const).map(([v, name]) => (
            <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={`press h-7 rounded-[7px] px-3 text-[12.5px] ${tab === v ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>{name}</button>
          ))}
        </span>
        <button type="button" onClick={async () => { if (await letGo(a)) onGone(); }} aria-label={`Let ${a.name} go`} title={`Let ${a.name} go`} className="btn btn-quiet press h-8 w-8 justify-center px-0 text-ink-3 hover:text-bad"><Icon name="trash" size={14} /></button>
        <button type="button" onClick={onClose} aria-label="Close inbox" className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="x" size={16} /></button>
      </header>
      <Laptop a={a} />
      {tab === "talk"
        ? <div className="flex min-h-0 flex-1 flex-col p-4"><AssistantTalk key={a.id} a={a} connected={connected} tall onFile={setOpen} /></div>
        : <div className="grid content-start gap-x-3 gap-y-2 overflow-y-auto p-4 sm:grid-cols-[8rem_1fr]"><AssistantKnows a={a} onFile={setOpen} /></div>}
      {open && <FileView f={open} by={a.name} onClose={() => setOpen(null)} />}
    </div>
  );
}
