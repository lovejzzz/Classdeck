"use client";
// Olive v0.1 (V3, option 1 "Roster lights up"): while her laptop drafts feedback on a card, the card's list of who
// handed it in is the progress: a row she's drafting for pulses, a row whose draft is ready lights up once and shows
// its first sentence, and the student picked shows the whole draft, to send from here. Only with v0.1 on.
import { useEffect, useRef, useState } from "react";
import { toast } from "@/lib/toast";

type Draft = { student: string; card: string; text: string; state: string; grade?: number; gradeOf?: string; to?: string };
type Job = { id: string; kind: string; state: string; course: string; drafts?: Draft[] };

/** Her drafts for this card, by student, while a feedback job on it is open (polled only with v0.1 on). */
export function useOliveDrafts(courseId: string, cardId: string): { job?: string; working: boolean; by: Map<string, { d: Draft; i: number }> } {
  const [jobs, setJobs] = useState<Job[]>([]);
  useEffect(() => {
    if (typeof document === "undefined" || !document.documentElement.classList.contains("olive-v01")) return;
    let off = false;
    const load = () => fetch("/api/laptop").then((r) => (r.ok ? r.json() : null)).then((j) => { if (!off && j?.ok) setJobs(j.jobs as Job[]); }).catch(() => {});
    void load();
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 1500);
    return () => { off = true; clearInterval(t); };
  }, [courseId, cardId]);
  // (The one at work first, then the newest waiting.)
  const open = jobs.filter((j) => j.kind === "feedback" && j.course === courseId && (j.state === "running" || j.state === "waiting") && j.drafts?.some((d) => d.card === cardId));
  const job = open.find((j) => j.state === "running") ?? open.at(-1);
  const by = new Map<string, { d: Draft; i: number }>();
  job?.drafts?.forEach((d, i) => { if (d.card === cardId && d.state !== "dropped") by.set(d.student, { d, i }); });
  return { job: job?.id, working: job?.state === "running", by };
}

/** A row's mark: pulsing while she drafts it, the first sentence (lit once) when it's ready. */
export function DraftMark({ entry, working }: { entry?: { d: Draft }; working: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const ready = !!entry?.d.text && entry.d.state === "draft";
  const was = useRef(ready);
  useEffect(() => {
    if (ready && !was.current) ref.current?.closest("li")?.animate([{ background: "rgba(124,134,214,.28)" }, { background: "transparent" }], { duration: 900, easing: "ease-out" });
    was.current = ready;
  }, [ready]);
  if (!entry || entry.d.state === "sent") return null;
  if (!ready) return working ? <span ref={ref} className="mt-0.5 flex items-center gap-1 text-[11px] text-[#4b56a8]"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#4b56a8]" />Olive is drafting…</span> : null;
  return <span ref={ref} className="mt-0.5 block truncate text-[11px] text-[#4b56a8]">Draft: {entry.d.text.split(/(?<=[.!?])\s/)[0]}</span>;
}

/** The picked student's whole draft, to send as it is (or to read before writing your own below). */
export function DraftPanel({ job, entry, name }: { job?: string; entry?: { d: Draft; i: number }; name: string }) {
  const [busy, setBusy] = useState(false);
  if (!job || !entry?.d.text || entry.d.state !== "draft") return null;
  const send = async () => {
    setBusy(true);
    const r = await fetch("/api/laptop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ job, op: "send", i: entry.i }) }).then((x) => x.json()).catch(() => null);
    setBusy(false);
    toast(r?.ok ? `Sent to ${name}` : "Couldn’t send it just now", r?.ok ? { icon: "check" } : { icon: "x", tone: "bad" });
  };
  return (
    <div className="mt-3 rounded-lg border border-dashed border-[#c9cdee] bg-[#f6f7fd] px-3.5 py-2.5 text-[13px] leading-relaxed">
      <div className="mb-1 flex items-center gap-2 text-[11.5px] font-medium text-[#4b56a8]">Olive’s draft{entry.d.grade !== undefined ? ` · grade ${entry.d.grade}${entry.d.gradeOf ?? ""}` : ""}<span className="font-normal text-ink-3">· not sent</span></div>
      <p className="text-ink">{entry.d.text}</p>
      <button type="button" disabled={busy} onClick={() => void send()} className="btn btn-dark press mt-2 h-8 px-3.5 text-[12.5px]">{busy ? "…" : "Send this"}</button>
    </div>
  );
}
