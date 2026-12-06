"use client";
// Olive v0.1: her laptop, "Nest", in the Inbox. Closed, a small screen at the top of her conversation: what she's doing
// now, the test students, how far along. Opened, it fills the space left of the Inbox as Nest Stage: one app on the
// bench at a time (Walk-through, Plans, Drafts, Notes, Settings), the others as small cards on the left to swap in, her
// step and progress in a bar at the bottom. Talking to her stays in the Inbox; on the laptop there are only buttons.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icon";
import { toast } from "@/lib/toast";
import type { Draft, LapEvent, LapJob, Snag } from "@/lib/laptop";
import type { Assistant } from "@/lib/assistants";
import "./laptop.css";
import { labsNow, v01 } from "./OliveHand";
import { BriefCard, askedOf } from "../research/Brief";

type App = "research" | "walk" | "plans" | "assistants" | "drafts" | "notes" | "settings";
const APPS: { id: App; name: string; icon: string; tint: string; kind: string }[] = [
  { id: "research", name: "Research", icon: "search", tint: "#2f7d6d", kind: "Job" },
  { id: "walk", name: "Walk-through", icon: "users", tint: "#6f9a4a", kind: "Job" },
  { id: "plans", name: "Plans", icon: "calendar", tint: "#b5603f", kind: "Tool" },
  { id: "assistants", name: "Assistants", icon: "groups", tint: "#4b56a8", kind: "Tool" },
  { id: "drafts", name: "Drafts", icon: "pencil", tint: "#8a6bb8", kind: "Ready" },
  { id: "notes", name: "Notes", icon: "library", tint: "#c98f34", kind: "Tool" },
  { id: "settings", name: "Settings", icon: "settings", tint: "#5f5f5c", kind: "Tool" },
];
/** A thing to fix (lib/laptop's toFix: not an idea, not a skipped card, not set aside). */
const toFix = (s: Snag) => s.state !== "dismissed" && !s.idea && s.kind !== "skipped";
const COLOR: Record<string, string> = { ava: "#c97b4a", ben: "#4b8bbe", kai: "#6f9a4a" };
const short = (n: string) => n.replace(/^Test · | \(Olive\)$/g, "");

let poll: { jobs: LapJob[]; at: number } | null = null;
const subs = new Set<(j: LapJob[]) => void>();
async function load() {
  const r = await fetch("/api/laptop").then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (!r?.ok) return;
  // (A job that moved on says so in the Inbox: the conversation is read again, so its line is there at once.)
  const was = new Map((poll?.jobs ?? []).map((j) => [j.id, `${j.state}:${j.noted ?? 0}`]));
  if (poll && (r.jobs as LapJob[]).some((j) => was.has(j.id) && was.get(j.id) !== `${j.state}:${j.noted ?? 0}`)) window.dispatchEvent(new Event("questhand:assistants-refresh"));
  poll = { jobs: r.jobs as LapJob[], at: Date.now() };
  subs.forEach((f) => f(poll!.jobs));
}
function useJobs(fast: boolean): LapJob[] {
  const [jobs, setJobs] = useState<LapJob[]>(poll?.jobs ?? []);
  useEffect(() => { subs.add(setJobs); if (!poll || Date.now() - poll.at > 1500) void load(); return () => { subs.delete(setJobs); }; }, []);
  const busy = jobs.some((j) => j.state === "running");
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, busy || fast ? 1200 : 8000); return () => clearInterval(t); }, [busy, fast]);
  return jobs;
}
const act = async (job: string, body: Record<string, unknown>) => {
  const r = await fetch("/api/laptop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ job, ...body }) }).then((x) => x.json()).catch(() => null);
  if (!r?.ok) toast(r?.error ?? "Couldn’t do that just now", { icon: "x", tone: "bad" });
  void load();
};
/** A fix, asked of her in the Inbox (it goes through her changes: you Accept it there). */
async function askFix(a: Assistant, j: LapJob, s: Snag) {
  await act(j.id, { op: "snag", snag: s.id, state: "fixing" });
  const r = await fetch("/api/assistants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "talk", id: a.id, text: `Fix this, from the walk-through of course ${j.course}: ${s.fix}`, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }) }).then((x) => x.json()).catch(() => null);
  if (!r?.ok) toast(r?.error ?? `${a.name} couldn’t take it just now`, { icon: "x", tone: "bad" });
  else { const m = await import("./AiAssistant"); void m.refreshAssistants(); toast(`${a.name} is on it: you’ll see the change in the Inbox to accept`); }
}

/** Where each test student is: the card of their last step. */
function whereNow(j: LapJob) {
  const at: Record<string, string | undefined> = {};
  for (const e of j.events) if (e.who && COLOR[e.who] && e.card) at[e.who] = e.card;
  return at;
}
const stepNow = (j: LapJob) => j.steps.find((s) => s.state === "doing")?.text ?? (j.state === "done" ? "Done" : j.state === "paused" ? "Paused" : j.steps.at(-1)?.text ?? "");
const doneShare = (j: LapJob) => j.state === "done" ? 1 : Math.min(0.98, (j.steps.filter((s) => s.state === "done").length + (j.path.length ? j.at / j.path.length : 0)) / Math.max(1, j.steps.length));

export function Laptop({ a }: { a: Assistant }) {
  // (Only with Olive v0.1 on for the account: known once the page has asked.)
  const [on, setOn] = useState(v01());
  useEffect(() => { void labsNow().then((l) => setOn(l.includes("olive01"))); }, []);
  return on ? <LaptopOn a={a} /> : null;
}
function LaptopOn({ a }: { a: Assistant }) {
  const [open, setOpen] = useState(false);
  const jobs = useJobs(open);
  const fresh = jobs.filter((j) => j.state === "running" || j.state === "paused" || Date.now() - j.updated < 3 * 3600_000);
  const [pick, setPick] = useState<string | null>(null);
  const j = fresh.find((x) => x.id === pick) ?? fresh[0];
  // (Opening a job's line in the Inbox opens it here.)
  useEffect(() => { const f = (e: Event) => { setPick((e as CustomEvent<string>).detail); setOpen(true); }; window.addEventListener("questhand:laptop-open", f); return () => window.removeEventListener("questhand:laptop-open", f); }, []);
  if (!j) return null;
  return (
    <>
      <Mini j={j} open={open} onToggle={() => setOpen((v) => !v)} />
      {open && typeof document !== "undefined" && createPortal(<Stage a={a} jobs={fresh} j={j} onPick={setPick} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

/** The small screen, at the top of her conversation. */
function Mini({ j, open, onToggle }: { j: LapJob; open: boolean; onToggle: () => void }) {
  const at = whereNow(j);
  const open_ = j.snags.filter((s) => s.state === "open" && toFix(s)).length;
  return (
    <div className="border-b border-line px-4 py-3">
      <button type="button" onClick={onToggle} data-laptop-mini aria-label={open ? "Close Olive's laptop" : "Open Olive's laptop on the left"} className="press group relative block w-full overflow-hidden rounded-[14px] bg-[#2a2723] p-[6px] text-left shadow-[0_10px_24px_-14px_rgba(20,20,18,.6)]">
        <div className={`relative overflow-hidden rounded-[9px] bg-[#f6f6f5] px-3 py-2.5 transition-opacity ${open ? "opacity-35" : ""}`}>
          <div className="flex items-center gap-1.5 text-[10.5px] text-ink-3">
            <span className="lap-owl" aria-hidden /> <b className="font-semibold text-ink">Nest</b> · {j.title}
            <span className="ml-auto tabular-nums">{Math.round(doneShare(j) * 100)}%</span>
          </div>
          <p className="mt-1.5 truncate text-[13px] font-semibold text-ink">{j.state === "waiting" ? (j.kind === "plan" ? "The plan is ready: say go" : `${(j.drafts ?? []).filter((d) => d.state === "draft").length} ${(j.drafts ?? []).some((d) => d.to === "report") ? "reports to pass on" : "drafts to send"}`) : j.state === "done" ? (j.kind === "walk" ? (open_ ? `${open_} thing${open_ === 1 ? "" : "s"} to fix` : "Nothing got in their way") : "Done") : stepNow(j)}</p>
          <div className="mt-1.5 h-[5px] overflow-hidden rounded-full bg-line"><i className="block h-full rounded-full bg-[#6f9a4a] transition-[width] duration-700" style={{ width: `${doneShare(j) * 100}%` }} /></div>
          <div className="mt-2 flex items-center gap-1.5">
            {j.kind === "research" && j.research && <span className="text-[10.5px] text-ink-3">{j.research.found} found · {j.research.read} read · {(j.research.notes ?? []).filter((n) => n.relevant).length} useful</span>}
            {j.kind !== "walk" && j.kind !== "research" && <span className="text-[10.5px] text-ink-3">{(j.assistants ?? []).filter((x) => x.state === "working").length} assistant{(j.assistants ?? []).filter((x) => x.state === "working").length === 1 ? "" : "s"} at work · {(j.assistants ?? []).filter((x) => x.state === "done" || x.state === "redone").length}/{(j.assistants ?? []).length} done</span>}
            {j.students.map((s) => <span key={s.key} className="inline-flex items-center gap-1 rounded-full bg-white px-1.5 py-[1px] text-[10.5px] text-ink-2 shadow-[0_0_0_1px_var(--color-line,#e6e6e3)]"><i className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{short(s.name)}{at[s.key] && <span className="text-ink-3">· {j.path.findIndex((p) => p.id === at[s.key]) + 1}/{j.path.length}</span>}</span>)}
            <span className="ml-auto text-[10.5px] text-ink-3">{j.state === "paused" ? "Paused" : j.state === "done" ? "In your Inbox" : "Working"}</span>
          </div>
        </div>
        {open && <span className="absolute inset-[6px] grid place-items-center rounded-[9px] bg-[#2a2723]/85 text-[12.5px] font-semibold text-white">Open on the left ← · press to close</span>}
      </button>
    </div>
  );
}

/** Nest Stage: the laptop, open, left of the Inbox. */
function Stage({ a, jobs, j, onPick, onClose }: { a: Assistant; jobs: LapJob[]; j: LapJob; onPick: (id: string) => void; onClose: () => void }) {
  const home: App = j.kind === "research" ? "research" : j.kind === "plan" ? "plans" : j.kind === "feedback" || j.kind === "outreach" ? "drafts" : "walk";
  const [app, setApp] = useState<App>(home);
  const [recent, setRecent] = useState<App[]>([home, "assistants"]);
  useEffect(() => { setApp(home); setRecent((r) => [home, ...r.filter((x) => x !== home)].slice(0, 4)); }, [j.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = useCallback((x: App) => { setApp(x); setRecent((r) => [x, ...r.filter((y) => y !== x)].slice(0, 4)); }, []);
  // (Escape closes the laptop only: the Inbox beside it stays open.)
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("[role=alertdialog]")) { e.stopImmediatePropagation(); e.preventDefault(); onClose(); } }; window.addEventListener("keydown", k, true); return () => window.removeEventListener("keydown", k, true); }, [onClose]);
  // (f-nest-3, step 4) A second app beside the first: dragged from the left onto the bench, or ⇆.
  const [side, setSide] = useState<App | null>(null);
  useEffect(() => { if (side === app) setSide(null); }, [app, side]);
  // (Step 5) Something she just found lands as a card at the top right; pressing it opens the list.
  const found = j.snags.filter((x) => !x.idea && x.state === "open");
  const seenSnags = useRef(found.length);
  const [landed, setLanded] = useState<string | null>(null);
  useEffect(() => {
    if (found.length > seenSnags.current) { setLanded(found[found.length - 1].text); const t = setTimeout(() => setLanded(null), 8000); seenSnags.current = found.length; return () => clearTimeout(t); }
    seenSnags.current = found.length;
  }, [found.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const body = (x: App) => x === "research" ? (j.kind === "research" ? <Research a={a} j={j} narrow={!!side} /> : <p className="text-[12.5px] text-ink-3">This job isn’t research. Ask {a.name} in the Inbox what the research says about something, and she’ll look into it here.</p>) : x === "walk" ? (j.kind === "walk" ? <Walk a={a} j={j} narrow={!!side} /> : <p className="text-[12.5px] text-ink-3">This job isn’t a walk-through. Ask {a.name} in the Inbox to walk a week as students.</p>) : x === "plans" ? <Plans a={a} j={j} jobs={jobs} onPick={onPick} /> : x === "assistants" ? <Helpers j={j} /> : x === "drafts" ? <Drafts j={j} jobs={jobs} onPick={onPick} /> : x === "notes" ? <Notes a={a} /> : <Settings j={j} />;
  const bench = (x: App, second?: boolean) => { const m = APPS.find((y) => y.id === x)!; return (
    <section key={x} className="lap-bench flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[18px] bg-white shadow-[0_30px_80px_-34px_rgba(20,20,18,.45)]"
      onDragOver={(e) => { if (!second && e.dataTransfer.types.includes("text/lap-app")) e.preventDefault(); }}
      onDrop={(e) => { const y = e.dataTransfer.getData("text/lap-app") as App; if (!second && y && y !== app) { e.preventDefault(); setSide(y); } }}>
      <div className="flex h-10 flex-none items-center gap-2 px-4" style={{ background: m.tint }}>
        <span className="grid h-6 w-6 place-items-center rounded-[6px] bg-white" style={{ color: m.tint }}><Icon name={m.icon} size={13} /></span>
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-white/90">{m.kind}</span>
        <span className="text-[13px] font-semibold text-white">{m.name}</span>
        {second && <button type="button" onClick={() => setSide(null)} aria-label={`Take ${m.name} off the bench`} className="press ml-auto grid h-6 w-6 place-items-center rounded-md text-white/90 hover:bg-white/20"><Icon name="x" size={12} /></button>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">{body(x)}</div>
    </section>); };
  const meta = APPS.find((x) => x.id === app)!;
  void meta;
  return (
    <div className="lap-stage fixed inset-y-0 left-0 z-[65] flex flex-col" style={{ right: "var(--inbox-w, 0px)" }} role="dialog" aria-label="Olive's laptop">
      <div className="flex h-11 flex-none items-center gap-2 border-b border-line bg-white px-4 text-[12.5px]">
        <span className="lap-owl" aria-hidden /><b className="font-semibold">Nest</b><span className="text-ink-3">· {j.title}</span>
        <span className="ml-auto inline-flex rounded-[9px] bg-lane p-[3px]">
          {APPS.map((x) => <button key={x.id} type="button" onClick={() => go(x.id)} className={`press h-7 rounded-[7px] px-2.5 text-[12px] ${app === x.id ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>{x.name}</button>)}
        </span>
        <button type="button" onClick={onClose} className="btn btn-quiet press ml-2 h-8 px-2.5 text-[12.5px]"><Icon name="x" size={13} /> Close</button>
      </div>
      <div className="flex min-h-0 flex-1 gap-3 p-3">
        {/* The other apps, small, to swap onto the bench. */}
        <div className="flex w-[7.5rem] flex-none flex-col gap-2" aria-label="Open on the laptop">
          <span className="px-1 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-3">Open</span>
          {recent.filter((x) => x !== app).map((x) => { const m = APPS.find((y) => y.id === x)!; return (
            <span key={x} className="group relative block"><button type="button" draggable onDragStart={(e) => { e.dataTransfer.setData("text/lap-app", x); e.dataTransfer.effectAllowed = "copy"; }} onClick={() => go(x)} title="Press to put it on the bench; drag it onto the bench to see both" className="press w-full overflow-hidden rounded-[12px] bg-white text-left shadow-[0_1px_2px_rgba(20,20,18,.06),0_8px_18px_-12px_rgba(20,20,18,.3)] hover:-translate-y-[1px]">
              <span className="block h-2" style={{ background: m.tint }} /><span className="block px-2 py-1.5 text-[11.5px] font-medium">{m.name}</span>
            </button><button type="button" onClick={() => setSide(x)} aria-label={`${m.name} beside ${APPS.find((y) => y.id === app)!.name}`} title="Side by side" className="press absolute right-1 top-3 hidden h-5 w-5 place-items-center rounded-md bg-lane text-[11px] text-ink-2 group-hover:grid">⇆</button></span>); })}
          {jobs.length > 1 && <><span className="mt-2 px-1 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-3">Jobs</span>{jobs.map((x) => <button key={x.id} type="button" onClick={() => onPick(x.id)} className={`press truncate rounded-lg px-2 py-1 text-left text-[11.5px] ${x.id === j.id ? "bg-white font-medium" : "text-ink-2 hover:bg-white/60"}`}>{x.title}</button>)}</>}
        </div>
        {/* The bench: one app as a card window (two side by side, when one's been put beside it). */}
        <div className="relative flex min-h-0 min-w-0 flex-1 gap-3">
          {bench(app)}
          {side && bench(side, true)}
          {landed && (
            <button type="button" onClick={() => { go("walk"); setLanded(null); }} className="lap-landed absolute right-3 top-12 z-10 w-64 overflow-hidden rounded-[14px] bg-white text-left shadow-[0_18px_40px_-18px_rgba(20,20,18,.5)]">
              <span className="block h-1.5 bg-[#d5574b]" /><span className="block px-3 py-2 text-[12px]"><b className="block font-medium text-ink">Found something</b><span className="line-clamp-2 text-ink-2">{landed}</span><span className="mt-1 block text-[11.5px] text-[#4b56a8]">Open the list →</span></span>
            </button>
          )}
        </div>
      </div>
      {/* Her bar: who, what now, how far, and where to talk to her. */}
      <div className="mx-3 mb-3 flex h-12 flex-none items-center gap-3 rounded-[14px] bg-white px-3 shadow-[0_1px_2px_rgba(20,20,18,.06),0_10px_24px_-16px_rgba(20,20,18,.35)]">
        <span className="lap-owl lap-owl-big" aria-hidden />
        <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{j.state === "done" ? "Done: the result is in your Inbox" : j.state === "waiting" ? (j.kind === "plan" ? "The plan is ready: Go, or tell her changes in the Inbox" : (j.drafts ?? []).some((d) => d.to === "report") ? "Reports ready: copy them to pass on" : "Drafts ready: look them over and send") : stepNow(j)}</span>
          <span className="mt-1 block h-[4px] overflow-hidden rounded-full bg-line"><i className="block h-full rounded-full bg-[#4b56a8] transition-[width] duration-700" style={{ width: `${doneShare(j) * 100}%` }} /></span></span>
        {j.state === "waiting" && j.kind === "plan" && <button type="button" onClick={() => void act(j.id, { op: "go" })} className="btn btn-dark press h-8 px-3.5 text-[12px]">Go</button>}
        {(j.state === "running" || j.state === "paused") && <>
          <button type="button" onClick={() => void act(j.id, { op: j.state === "running" ? "pause" : "resume" })} className="btn btn-ghost press h-8 px-3 text-[12px]">{j.state === "running" ? "Pause" : "Go on"}</button>
          {j.state === "running" && j.kind !== "research" && <button type="button" onClick={() => void act(j.id, { op: "faster" })} className="btn btn-ghost press h-8 px-3 text-[12px]">Faster</button>}
          <button type="button" onClick={() => void act(j.id, { op: "cancel" })} className="btn btn-quiet press h-8 px-2.5 text-[12px] text-ink-3">Stop</button>
        </>}
        {j.kind !== "research" && (j.result || j.snags.length > 0 || (j.drafts ?? []).some((d) => d.text)) && <button type="button" onClick={() => void act(j.id, { op: "inbox" }).then(() => toast("Sent to your Inbox"))} className="btn btn-ghost press h-8 px-3 text-[12px]">Send to Inbox</button>}
        <span className="hidden text-[11.5px] text-ink-3 lg:inline">Talk to her in the Inbox →</span>
      </div>
    </div>
  );
}

/** Walk-through: where the test students are (the ghost run), what each did when (the lanes), and what to fix. */
function Walk({ a, j, narrow }: { a: Assistant; j: LapJob; narrow?: boolean }) {
  // (Side by side, half as wide: the narrow ghost run, small tiles with their titles on hover.)
  const RH = narrow ? 46 : 92;
  const at = whereNow(j);
  const [hover, setHover] = useState<LapEvent | null>(null);
  const max = Math.max(5, ...j.events.map((e) => e.at));
  const cols = Math.min(6, Math.max(3, j.path.length));
  const pos = (id?: string) => { const i = j.path.findIndex((p) => p.id === id); return i < 0 ? null : { x: (i % cols) * 100 / cols + 50 / cols, y: Math.floor(i / cols) }; };
  const rows = Math.ceil(j.path.length / cols);
  const trails = useMemo(() => Object.fromEntries(j.students.map((s) => [s.key, j.events.filter((e) => e.who === s.key && e.card && e.kind === "open").map((e) => pos(e.card)).filter(Boolean) as { x: number; y: number }[]])), [j.events, j.path]); // eslint-disable-line react-hooks/exhaustive-deps
  const snags = j.snags.filter(toFix), ideas = j.snags.filter((s) => s.idea && s.state !== "dismissed");
  return (
    <div className="space-y-4 text-[12.5px]">
      <div>
        <div className="mb-1.5 flex items-center gap-2"><span className="lap-sign">Ghost run</span><span className="text-ink-3">{j.students.map((s) => short(s.name)).join(", ")}: test students, marked as mine</span></div>
        <div className="lap-lane relative rounded-[18px] p-3" style={{ height: rows * RH + 24 }}>
          <svg className="pointer-events-none absolute inset-3" viewBox={`0 0 100 ${rows * RH}`} preserveAspectRatio="none" aria-hidden>
            {j.students.map((s) => <polyline key={s.key} points={trails[s.key].map((p) => `${p.x},${p.y * RH + RH * 0.43}`).join(" ")} fill="none" stroke={s.color} strokeOpacity=".35" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />)}
          </svg>
          <div className="relative grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
            {j.path.map((p) => {
              const bad = j.snags.some((s) => s.card === p.id && s.state === "open" && s.kind !== "skipped");
              return (
                <div key={p.id} title={narrow ? `${p.kind}: ${p.title}` : undefined} className={`relative ${narrow ? "h-[38px]" : "h-[84px]"} overflow-hidden rounded-[12px] bg-white shadow-[0_1px_2px_rgba(20,20,18,.08),0_8px_16px_-12px_rgba(20,20,18,.35)] ${j.skip.includes(p.id) ? "opacity-40" : ""} ${bad ? "ring-2 ring-[#d5574b]/60" : ""}`}>
                  <span className="block h-1.5 bg-[#9b5a2a]/70" />
                  <span className="block truncate px-1 pt-1 text-center text-[9px] font-semibold uppercase tracking-[0.05em] text-ink-3">{narrow ? p.kind.slice(0, 4) : p.kind}</span>
                  {!narrow && <span className="line-clamp-2 block px-2 text-center text-[11.5px] font-semibold leading-tight">{p.title}</span>}
                  {j.skip.includes(p.id) && <span className="absolute inset-x-0 bottom-1 text-center text-[9.5px] font-bold text-ink-3">SKIPPED</span>}
                </div>);
            })}
          </div>
          {j.students.map((s, k) => { const p = pos(at[s.key]); return p && (
            <span key={s.key} className="lap-token absolute grid h-5 w-5 place-items-center rounded-full text-[9.5px] font-bold text-white" title={s.name}
              style={{ background: s.color, left: `calc(12px + (100% - 24px) * ${p.x / 100} - 10px + ${(k - 1) * 14}px)`, top: `${12 + p.y * RH - 6}px` }}>{short(s.name)[0]}</span>); })}
        </div>
      </div>
      <div>
        <div className="mb-1.5 flex items-center gap-2"><span className="lap-sign">Time lanes</span><span className="text-ink-3">one clock for all three · {Math.round(max)} min</span></div>
        <div className="space-y-1.5 rounded-[14px] bg-[#fafaf9] p-3">
          {j.students.map((s) => (
            <div key={s.key} className="flex items-center gap-2">
              <span className="w-12 flex-none truncate text-[11px] text-ink-2">{short(s.name)}</span>
              <div className="relative h-5 flex-1 rounded-full bg-lane">
                {j.events.filter((e) => e.who === s.key && e.kind !== "open").map((e, i) => (
                  <button key={i} type="button" onMouseEnter={() => setHover(e)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(e)} aria-label={e.text}
                    className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ${e.kind === "wrong" ? "bg-[#cf8a1c]" : "bg-[var(--c)]"}`} style={{ left: `${(e.at / max) * 100}%`, ["--c" as string]: s.color }} />
                ))}
                {j.snags.filter((x) => x.state === "open" && j.events.some((e) => e.who === s.key && e.card === x.card)).map((x) => { const e = j.events.findLast((y) => y.who === s.key && y.card === x.card)!; return <span key={x.id} className="absolute -top-1 h-3 w-1 rounded bg-[#d5574b]" style={{ left: `${(e.at / max) * 100}%` }} />; })}
              </div>
            </div>
          ))}
          <p className="min-h-[1.2em] pt-1 text-[11.5px] text-ink-2">{hover ? hover.text : "Point at a mark to see what happened."}</p>
        </div>
      </div>
      <div>
        <div className="mb-1.5 flex items-center gap-2"><span className="lap-sign">Snags</span><span className="text-ink-3">{snags.length ? `${snags.length} to look at` : j.state === "done" ? "none: nothing got in their way" : "none yet"}</span></div>
        <ul className="space-y-2">
          {snags.map((s) => (
            <li key={s.id} className="rounded-[12px] border border-line bg-white px-3 py-2">
              <p className="leading-relaxed">{s.text}</p>
              <p className="mt-0.5 text-[11.5px] text-ink-3">Fix: {s.fix}</p>
              <div className="mt-1.5 flex gap-2">
                {s.state === "open" ? <>
                  <button type="button" onClick={() => void askFix(a, j, s)} className="btn btn-dark press h-7 px-3 text-[12px]">Fix</button>
                  <button type="button" onClick={() => void act(j.id, { op: "snag", snag: s.id, state: "dismissed" })} className="btn btn-quiet press h-7 px-2.5 text-[12px] text-ink-3">Not needed</button>
                </> : <span className="text-[11.5px] text-[#4b56a8]">{s.state === "fixing" ? `${a.name} is fixing it: accept it in the Inbox` : "Fixed"}</span>}
              </div>
            </li>
          ))}
        </ul>
        {ideas.length > 0 && <>
          <div className="mb-1.5 mt-4 flex items-center gap-2"><span className="lap-sign">Ideas</span><span className="text-ink-3">nothing broken: things that could help</span></div>
          <ul className="space-y-1.5">{ideas.map((s) => (
            <li key={s.id} className="flex items-start gap-2 rounded-[12px] bg-[#fafaf9] px-3 py-2">
              <span className="min-w-0 flex-1 leading-relaxed">{s.text}<span className="block text-[11.5px] text-ink-3">{s.fix}</span></span>
              {s.state === "open" ? <><button type="button" onClick={() => void askFix(a, j, s)} className="btn btn-ghost press h-7 flex-none px-2.5 text-[12px]">Do it</button><button type="button" onClick={() => void act(j.id, { op: "snag", snag: s.id, state: "dismissed" })} className="btn btn-quiet press h-7 flex-none px-2 text-[12px] text-ink-3">No</button></> : <span className="text-[11.5px] text-[#4b56a8]">{s.state === "fixing" ? "On it" : "Done"}</span>}
            </li>))}</ul>
        </>}
        {snags.filter((s) => s.state === "open").length > 1 && <button type="button" onClick={() => void (async () => { for (const s of snags.filter((x) => x.state === "open")) await act(j.id, { op: "snag", snag: s.id, state: "fixing" }); await askFixAll(a, j, snags.filter((x) => x.state === "open")); })()} className="btn btn-ghost press mt-2 h-8 px-3 text-[12px]">Fix all</button>}
      </div>
    </div>
  );
}
async function askFixAll(a: Assistant, j: LapJob, list: Snag[]) {
  const r = await fetch("/api/assistants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "talk", id: a.id, text: `Fix these, from the walk-through of course ${j.course}:\n${list.map((s) => `- ${s.fix}`).join("\n")}`, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }) }).then((x) => x.json()).catch(() => null);
  if (!r?.ok) toast(r?.error ?? `${a.name} couldn’t take it just now`, { icon: "x", tone: "bad" });
  else { const m = await import("./AiAssistant"); void m.refreshAssistants(); toast(`${a.name} is on it: you’ll see the changes in the Inbox to accept`); }
}

function Plans({ a, j, jobs, onPick }: { a: Assistant; j: LapJob; jobs: LapJob[]; onPick: (id: string) => void }) {
  const tints = ["#c97b4a", "#4b8bbe", "#6f9a4a", "#8a6bb8", "#c98f34", "#3f9a8c", "#b8577a", "#5a7bd0"];
  return (
    <div className="space-y-4 text-[12.5px]">
      {j.kind === "plan" && j.plan ? <>
        <div className="flex items-center gap-2"><span className="lap-sign">The plan</span><span className="text-ink-3">{j.state === "waiting" ? "waiting for your go: tell her changes in the Inbox" : j.state === "done" ? "built" : "being built"}</span>
          {j.state === "waiting" && <button type="button" onClick={() => void act(j.id, { op: "go" })} className="btn btn-dark press ml-auto h-8 px-3.5 text-[12px]">Go</button>}</div>
        {j.sections?.length ? (
          // The material's outline, with a bracket for each week drawn beside the parts it takes.
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-4">
            <ol className="relative space-y-1 rounded-[14px] bg-[#fafaf9] p-3">
              {j.sections.map((x, i) => { const w = j.plan!.findIndex((y) => y.from?.includes(i)); return (
                <li key={i} className="relative flex items-center gap-2 pr-4"><span className="w-5 flex-none text-right text-[11px] tabular-nums text-ink-3">{i + 1}</span><span className="min-w-0 flex-1 truncate">{x}</span>
                  {w >= 0 && <span className="absolute -right-1 top-0 h-full w-[5px] rounded-full" style={{ background: tints[w % tints.length] }} title={j.plan![w].title} />}</li>); })}
            </ol>
            <PlanWeeks j={j} tints={tints} />
          </div>
        ) : <PlanWeeks j={j} tints={tints} />}
        {j.notes.length > 0 && <p className="text-[11.5px] text-ink-3">Taken into the plan: {j.notes.map((n) => `“${n}”`).join(", ")}</p>}
      </> : <p className="text-ink-3">No plan on this job. Ask {a.name} for something big in the Inbox (“turn chapter 4 into three weeks”): the plan comes here first.</p>}
      {jobs.length > 1 && <div>
        <div className="mb-1.5"><span className="lap-sign">On the laptop</span></div>
        <ul className="space-y-1.5">{jobs.map((x) => (
          <li key={x.id}><button type="button" onClick={() => onPick(x.id)} className={`press w-full rounded-[12px] border bg-white px-3 py-2 text-left ${x.id === j.id ? "border-[#4b56a8]" : "border-line hover:border-line-strong"}`}>
            <span className="flex items-center gap-2"><b className="font-semibold">{x.title}</b><span className="ml-auto text-[11px] text-ink-3">{x.state} · {new Date(x.started).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></span>
          </button></li>))}</ul>
      </div>}
    </div>
  );
}
function PlanWeeks({ j, tints }: { j: LapJob; tints: string[] }) {
  return (
    <ol className="space-y-2">
      {j.plan!.map((w, i) => (
        <li key={i} className={`overflow-hidden rounded-[12px] bg-white shadow-[0_1px_2px_rgba(20,20,18,.08),0_8px_16px_-12px_rgba(20,20,18,.3)] ${w.built ? "" : "outline-dashed outline-1 outline-line-strong"}`}>
          <span className="block h-1.5" style={{ background: tints[i % tints.length], opacity: w.built ? 1 : 0.45 }} />
          <div className="px-3 py-2"><b className="font-semibold">{w.title}</b>{w.built && <span className="ml-2 text-[11px] text-[#1d6b3a]">made</span>}
            {w.lessons.map((l, k) => <p key={k} className="mt-0.5 text-ink-2">{l.title} <span className="text-ink-3">· {l.cards.length} cards</span></p>)}</div>
        </li>))}
    </ol>
  );
}
function Helpers({ j }: { j: LapJob }) {
  const list = j.assistants ?? [];
  return (
    <div className="space-y-3 text-[12.5px]">
      <div className="flex items-center gap-2"><span className="lap-sign">Her assistants</span><span className="text-ink-3">{list.length ? `${list.filter((x) => x.state === "working").length} at work, ${list.filter((x) => x.state === "done" || x.state === "redone").length} done` : j.kind === "walk" ? "a walk-through runs on Questhand itself, no AI" : "none yet"}</span></div>
      {/* (V3, option 5) Her assistants as hands at work, each on its piece; the pill counts what's ready. */}
      {list.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 rounded-[14px] bg-[#f6f7fd] px-3 py-2.5">
          {list.filter((x) => x.state === "working").slice(0, 3).map((x, i) => (
            <span key={x.key} className="lap-hand flex max-w-[12rem] items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11.5px] shadow-[0_6px_16px_-10px_rgba(40,48,120,.6)]" style={{ animationDelay: `${i * 0.35}s` }}>
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1.5 10 6 6.2 6.8 4.6 10.5Z" fill="#4b56a8" /></svg>
              <span className="truncate">{x.piece}</span>
            </span>))}
          {!list.some((x) => x.state === "working") && <span className="text-[11.5px] text-ink-3">No one at work right now.</span>}
          <span className="ml-auto rounded-full bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#4b56a8]">{list.filter((x) => x.state === "done" || x.state === "redone").length} of {list.length} ready</span>
        </div>
      )}
      <ul className="space-y-1.5">{list.map((x) => (
        <li key={x.key} className="flex items-center gap-2 rounded-[12px] bg-white px-3 py-2 shadow-[0_0_0_1px_var(--color-line,#e6e6e3)]">
          <span className={`h-2 w-2 flex-none rounded-full ${x.state === "working" ? "animate-pulse bg-[#4b56a8]" : x.state === "failed" ? "bg-[#d5574b]" : x.state === "waiting" ? "bg-line-strong" : "bg-[#2f9e6a]"}`} />
          <span className="min-w-0 flex-1 truncate">{x.piece}</span>
          {x.model && <span className="rounded-md bg-lane px-1.5 py-[1px] text-[10.5px] text-ink-2">{x.model}</span>}
          <span className="w-16 flex-none text-right text-[11px] text-ink-3">{x.state === "redone" ? "redone ✓" : x.state}</span>
        </li>))}</ul>
      {j.spent && j.spent.asks > 0 && <p className="text-[11.5px] text-ink-3">So far: {j.spent.asks} asks, about {Math.round(j.spent.tokens / 1000)}k tokens{j.spent.usd ? `, ≈$${j.spent.usd.toFixed(2)}` : ""}. {Object.entries(j.spent.byModel).map(([m, t]) => `${m}: ${Math.round(t / 1000)}k`).join(" · ")}</p>}
      <p className="text-[11.5px] text-ink-3">She gives quick, plain pieces to the lowest-cost model you allow and keeps planning and checking on your own; a piece that doesn’t pass her check is done again on yours (“redone”).</p>
    </div>
  );
}
function Drafts({ j, jobs, onPick }: { j: LapJob; jobs: LapJob[]; onPick: (id: string) => void }) {
  // (Drafts of another job waiting: a way there, whichever job is open.)
  const others = jobs.filter((x) => x.id !== j.id && (x.kind === "feedback" || x.kind === "outreach") && x.state === "waiting");
  const elsewhere = others.length > 0 && (
    <div className="mb-2 space-y-1.5">{others.map((x) => (
      <button key={x.id} type="button" onClick={() => onPick(x.id)} className="press flex w-full items-center gap-2 rounded-[12px] border border-line bg-white px-3 py-2 text-left text-[12.5px] hover:border-line-strong">
        <span className="font-medium text-ink">{x.title}</span><span className="text-ink-3">· {(x.drafts ?? []).filter((d) => d.state === "draft" && d.text).length} drafts wait for you</span><span className="ml-auto text-[#4b56a8]">Open</span>
      </button>))}</div>
  );
  if (j.kind === "feedback" || j.kind === "outreach") {
    const list = (j.drafts ?? []).map((d, i) => ({ d, i })).filter((x) => x.d.state !== "dropped");
    const reports = list.some((x) => x.d.to === "report");
    const left = list.filter((x) => x.d.state === "draft" && x.d.text).length;
    return (
      <div className="space-y-2 text-[12.5px]">
        <div className="flex items-center gap-2"><span className="lap-sign">{reports ? "Progress reports" : j.kind === "outreach" ? "Messages" : "Feedback drafts"}</span><span className="text-ink-3">{reports ? "to copy and pass on · Questhand doesn't send these" : left ? `${left} to send · nothing is sent until you do` : "all sent"}</span>
          {reports && left > 0 && <button type="button" onClick={() => void navigator.clipboard?.writeText(list.filter((x) => x.d.text).map((x) => `${x.d.name}\n${x.d.text}`).join("\n\n")).then(() => toast("Copied all"))} className="btn btn-dark press ml-auto h-8 px-3.5 text-[12px]">Copy all</button>}
          {!reports && left > 0 && j.state === "waiting" && <button type="button" onClick={() => void act(j.id, { op: "send" })} className="btn btn-dark press ml-auto h-8 px-3.5 text-[12px]">Send all {left}</button>}</div>
        {list.map(({ d, i }) => <DraftRow key={i} j={j} d={d} i={i} />)}
      </div>
    );
  }
  const fixing = j.snags.filter((s) => s.state === "fixing" || s.state === "fixed");
  if (j.kind === "plan") return <div>{elsewhere}<p className="text-[12.5px] text-ink-3">The weeks this job makes wait in the Inbox, as a list of changes to Accept or Undo.</p></div>;
  return <div>{elsewhere}{fixing.length
    ? <ul className="space-y-2 text-[12.5px]">{fixing.map((s) => <li key={s.id} className="rounded-[12px] border border-dashed border-line-strong bg-white px-3 py-2"><b className="font-medium">“{s.cardTitle ?? "A card"}”</b><p className="text-ink-2">{s.fix}</p><p className="mt-1 text-[11.5px] text-[#4b56a8]">Her change waits in the Inbox for your Accept.</p></li>)}</ul>
    : <p className="text-[12.5px] text-ink-3">Nothing here yet. When you press Fix on a snag, her change waits here and in the Inbox until you accept it: it never reaches students before.</p>}</div>;
}
function DraftRow({ j, d, i }: { j: LapJob; d: Draft; i: number }) {
  const [text, setText] = useState(d.text);
  useEffect(() => { setText(d.text); }, [d.text]);
  return (
    <div className="rounded-[12px] border border-line bg-white px-3 py-2">
      <div className="flex items-center gap-2"><b className="font-medium">{d.name}</b><span className="text-ink-3">· {d.to ? d.cardTitle : `“${d.cardTitle}”`}</span>{!d.to && <span className={`ml-auto rounded-md px-1.5 py-[1px] text-[10.5px] ${d.verdict === "revise" ? "bg-[#fdf3e4] text-[#906313]" : "bg-[#e6f4ea] text-[#1d6b3a]"}`}>{d.verdict === "revise" ? "asks to revise" : "approves"}</span>}</div>
      {d.facts && <p className="mt-0.5 text-[11.5px] text-ink-3">{d.facts}</p>}
      {d.refs && d.refs.length > 0 && <details className="mt-1.5 rounded-lg bg-[#f6f5f1] px-2.5 py-1.5 text-[11.5px]" data-refs>
        <summary className="cursor-pointer text-ink-2">Their references, checked: {d.refs.filter((r) => r.outcome === "found").length} found{d.refs.some((r) => r.outcome === "differs") ? `, ${d.refs.filter((r) => r.outcome === "differs").length} with differences` : ""}{d.refs.some((r) => r.outcome === "not_found") ? `, ${d.refs.filter((r) => r.outcome === "not_found").length} not found` : ""} <span className="text-ink-3">· for you only</span></summary>
        <ul className="mt-1.5 space-y-1.5">{d.refs.map((r, k) => <li key={k}><span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${r.outcome === "found" ? "bg-[#2f7d6d]" : r.outcome === "differs" ? "bg-[#c08a2b]" : "bg-[#b9b5aa]"}`} /><span className="text-ink">{r.line.slice(0, 160)}</span><br /><span className="text-ink-3">{r.note}</span>{r.link && <> <a href={r.link} target="_blank" rel="noreferrer" className="underline">Open</a></>}</li>)}</ul>
      </details>}
      {d.grade !== undefined && <label className="mt-1 flex items-center gap-1.5 text-[12px] text-ink-2">Grade <input type="number" min={0} max={d.gradeOf === "%" ? 100 : Number(d.gradeOf?.slice(1)) || 100} step="0.5" defaultValue={d.grade} disabled={d.state !== "draft"} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v !== d.grade) void act(j.id, { op: "draft", i, grade: v }); }} className="w-16 rounded-md border border-line px-1.5 py-0.5 text-[12px] outline-none focus:border-[#4b56a8]" /><span className="text-ink-3">{d.gradeOf}</span></label>}
      {d.state === "draft" ? <>
        <textarea value={text} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== d.text) void act(j.id, { op: "draft", i, text }); }} rows={3} className="mt-1.5 w-full resize-y rounded-lg border border-line px-2 py-1.5 text-[12.5px] leading-relaxed outline-none focus:border-[#4b56a8]" />
        <div className="mt-1 flex gap-2">{d.to === "report" ? <button type="button" onClick={() => void navigator.clipboard?.writeText(text).then(() => toast("Copied"))} className="btn btn-ghost press h-7 px-3 text-[12px]">Copy</button> : <button type="button" onClick={() => void act(j.id, { op: "send", i })} className="btn btn-ghost press h-7 px-3 text-[12px]">Send</button>}<button type="button" onClick={() => void act(j.id, { op: "draft", i, drop: true })} className="btn btn-quiet press h-7 px-2.5 text-[12px] text-ink-3">Leave out</button></div>
      </> : <p className="mt-1 text-ink-2">{d.text} <span className="text-[11px] text-[#1d6b3a]">· sent</span></p>}
    </div>
  );
}
function Notes({ a }: { a: Assistant }) {
  const list = [...(a.about ?? []), ...a.memory].slice(-20).reverse();
  return list.length ? <ul className="space-y-1.5 text-[12.5px]">{list.map((m) => <li key={m.id} className="rounded-lg bg-[#fafaf9] px-3 py-1.5">{m.text}</li>)}</ul> : <p className="text-[12.5px] text-ink-3">What {a.name} remembers about you and your courses shows here (and in her Notebook in the Inbox).</p>;
}
function Settings({ j }: { j: LapJob }) {
  const [m, setM] = useState<{ models: { provider: string; id: string; name: string; role?: string; price?: { in: number; out: number }; allowed: boolean; main?: boolean }[]; budget: number | null } | null>(null);
  useEffect(() => { fetch("/api/laptop?models=1").then((r) => r.json()).then((x) => x?.ok && setM({ models: x.models, budget: x.budget })).catch(() => {}); }, []);
  const save = async (off: string[], budget: number | null) => { const r = await fetch("/api/laptop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "models", off, budget }) }).then((x) => x.json()).catch(() => null); if (r?.ok) setM({ models: r.models, budget: r.budget }); };
  const off = (m?.models ?? []).filter((x) => !x.allowed).map((x) => x.id);
  return (
    <div className="space-y-4 text-[12.5px] text-ink-2">
      <div>
        <div className="mb-1.5"><span className="lap-sign">Models her assistants may use</span></div>
        {!m ? <p className="text-ink-3">Loading…</p> : <ul className="space-y-1">{m.models.map((x) => (
          <li key={`${x.provider}:${x.id}`}><label className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-[#fafaf9]">
            <input type="checkbox" checked={x.allowed} disabled={x.main} title={x.main ? "Your own model is always allowed" : undefined} onChange={(e) => void save(e.target.checked ? off.filter((y) => y !== x.id) : [...off, x.id], m.budget)} className="accent-[#4b56a8]" />
            <span className="min-w-0 flex-1 truncate text-ink">{x.name}</span><span className="text-[11px] text-ink-3">{x.main ? "your model" : x.role ?? x.provider}{x.price ? ` · $${+x.price.in.toPrecision(3)}/M in` : ""}</span>
          </label></li>))}</ul>}
      </div>
      <div>
        <div className="mb-1.5"><span className="lap-sign">Most a job may cost</span></div>
        <div className="flex items-center gap-2">{[null, 0.5, 2, 5].map((b) => <button key={String(b)} type="button" onClick={() => void save(off, b)} className={`press h-7 rounded-lg border px-2.5 text-[12px] ${m?.budget === b ? "border-[#4b56a8] bg-[#eef0fb] text-[#4b56a8]" : "border-line bg-white"}`}>{b === null ? "By its size" : `$${b}`}</button>)}</div>
        <p className="mt-1 text-[11.5px] text-ink-3">{m?.budget ? "A job that gets close stops and asks you in the Inbox." : "About $0.50 a week planned or walked, a few cents a draft; a job that gets close stops and asks you in the Inbox."}</p>
      </div>
      <p><b className="text-ink">This job.</b> Runs at ×{j.speed}{j.spent?.asks ? `; so far about ${Math.round(j.spent.tokens / 1000)}k tokens${j.spent.usd ? ` (≈$${j.spent.usd.toFixed(2)})` : ""}` : ""}.</p>
      <p><b className="text-ink">Safe by design.</b> A walk-through happens in a hidden copy with test students marked as hers; her changes wait for your Accept; feedback is never sent until you send it.</p>
    </div>
  );
}

/**
 * Olive v0.2: research, as it goes (U1). Her questions down the side; the desk, where each source lands as she reads it
 * (read in full or only its abstract, what it found, the sentence that says so); how many each round of searching
 * found that was new (it stops when a round finds little). Done: the brief.
 */
function Research({ a, j, narrow }: { a: Assistant; j: LapJob; narrow?: boolean }) {
  const r = j.research;
  if (!r) return null;
  const notes = r.notes ?? [];
  const useful = notes.filter((n) => n.relevant);
  return (
    <div className="space-y-4 text-[12.5px]">
      <div>
        <p className="text-[15px] font-semibold leading-snug text-ink">{askedOf(r.question)}</p>
        <p className="mt-1 text-ink-3">{j.state === "done" ? "Done." : r.now ?? "Starting"}{r.estimate && j.state !== "done" ? ` · about ${r.estimate.minutes} minutes in all` : ""}</p>
      </div>
      <div className={`grid gap-3 ${narrow ? "" : "sm:grid-cols-[13rem_minmax(0,1fr)]"}`}>
        <div className="space-y-3">
          <ol className="space-y-1">
            {j.steps.map((s, i) => (
              <li key={i} className={`flex items-start gap-2 rounded-lg px-2 py-1.5 ${s.state === "doing" ? "bg-[#eef6f3] text-ink" : "text-ink-2"}`}>
                <span className="mt-[3px] block h-3 w-3 flex-none rounded-full" style={{ background: s.state === "done" ? "#2f7d6d" : "transparent", boxShadow: s.state === "done" ? "none" : `inset 0 0 0 1.5px ${s.state === "doing" ? "#2f7d6d" : "#d6d3ca"}` }} />
                {s.text}
              </li>
            ))}
          </ol>
          <div className="rounded-xl bg-[#fafaf9] p-3">
            <p className="text-[28px] font-light leading-none tabular-nums text-ink">{r.found}</p>
            <p className="mt-1 text-ink-3">found · {r.read} read · {useful.length} useful</p>
          </div>
        </div>
        <div className="min-w-0 rounded-[14px] bg-[#f4f3ef] p-3">
          {notes.length === 0 ? <p className="py-6 text-center text-ink-3">Sources land here as she reads them.</p> : (
            <ul className={`grid gap-2 ${narrow ? "" : "md:grid-cols-2"}`}>
              {[...notes].reverse().map((n, i) => (
                <li key={i} className={`lap-landed rounded-[12px] bg-white p-2.5 ${n.relevant ? "" : "opacity-55"}`}>
                  <p className="flex items-center gap-1.5 text-[10.5px] text-ink-3"><span>{n.kind}{n.year ? ` · ${n.year}` : ""}</span><span className="ml-auto">{n.read === "full" ? "read in full" : "abstract only"}</span></p>
                  <p className="mt-0.5 line-clamp-2 text-[12px] font-medium leading-snug text-ink">{n.title}</p>
                  {n.relevant && n.finding && <p className="mt-1 line-clamp-3 text-[11.5px] leading-snug text-ink-2">{n.finding}</p>}
                  {n.relevant && n.quote && <p className="mt-1.5 line-clamp-2 rounded-md bg-[#fbf3d4] px-1.5 py-1 text-[11px] leading-snug text-[#3a3a36]">“{n.quote}”</p>}
                  {!n.relevant && <p className="mt-1 text-[11px] text-ink-3">Not about the question: left out.</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {r.brief && <BriefCard id={r.brief} accent={a.face.color} />}
    </div>
  );
}
