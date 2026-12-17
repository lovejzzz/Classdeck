"use client";
// A card's Work tab: the class first (what each kind of card asks shows its own way), then, for the student picked,
// the same work-and-feedback view as the Students tab (WorkReview).
import { useEffect, useMemo, useState } from "react";
import { anonFollowUps } from "@/lib/anonpoll";
import type { Course, CourseState, Module, ProgressMap } from "@/lib/types";
import { Avatar, Icon } from "../../Icon";
import { faceOf, kindOf, openPage, submittedOf, waitsOn, workState } from "@/lib/kinds";
import { plainText } from "@/lib/markdown";
import { download, toCsv } from "@/lib/download";
import { groupFor } from "@/lib/shared";
import { groupScore, leavesOf } from "@/lib/branching";
import { useOliveDrafts } from "../OliveDrafts";
import { WorkReview } from "../WorkReview";
import { ChoicesWork } from "./ChoicesWork";
import { SignupWork } from "./SignupWork";
import type { WorkProps } from "./types";

/** What kind of class view a card gets on its Work tab. */
export function workKind(m: Module): "page" | "discussion" | "choices" | "signup" | "bundle" | null {
  const k = kindOf(m);
  if (k === "content") return null;
  if (k === "group") return "bundle";
  if (k === "choice") return m.signup ? "signup" : "choices";
  if (k === "discussion" || faceOf(m) === "discussion" || openPage(m)) return "discussion";
  return "page";
}

export function CardWork({ course, m, progress, choices, readOnly, onChanged, onCard }: { course: Course; m: Module; progress: ProgressMap; choices?: Record<string, Record<string, string>>; readOnly?: boolean; onChanged: () => void; onCard?: (patch: Partial<Module>) => void }) {
  // (What the views read of the course as the teacher has it: with the paths students chose, so who has a card on a
  // path is counted right.)
  const state = useMemo(() => ({ course, progress, posts: [], toolUse: {}, events: [], choices: choices ?? {}, marks: [], uptake: {} }) as unknown as CourseState, [course, progress, choices]);
  const [pick, setPick] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const olive = useOliveDrafts(course.id, m.id);
  const kind = workKind(m);
  // (A card an anonymous poll deals, text cards too: only how many got it, never who.)
  if (anonFollowUps(course).has(m.id) && course.students.length) return <AnonWork courseId={course.id} m={m} progress={progress} />;
  if (!kind) return null;
  if (!course.students.length) return <p className="rounded-xl border border-line bg-white px-4 py-6 text-center text-[13px] text-ink-3">No students yet. When they answer or hand this card in, it shows here.</p>;
  const props: WorkProps = { course, m, state, readOnly, onChanged, onCard, onPick: (sid) => { setPick(sid); setTimeout(() => document.getElementById("work-review")?.scrollIntoView({ behavior: "smooth", block: "start" }), 30); } };
  const people = course.students.filter((s) => !s.demo || course.students.every((x) => x.demo));
  const st = pick ? course.students.find((s) => s.id === pick) : undefined;
  const waiting = people.filter((s) => s.id !== pick && waitsOn(m, progress[s.id]?.[m.id]));
  return (
    <div className="space-y-4">
      {kind === "page" && <PageWork {...props} />}
      {kind === "discussion" && <DiscussionWork {...props} />}
      {kind === "choices" && <ChoicesWork {...props} />}
      {kind === "signup" && <SignupWork {...props} />}
      {kind === "bundle" && <BundleWork {...props} />}
      {st && kind !== "bundle" && kind !== "signup" && (
        <section id="work-review" className="min-w-0 scroll-mt-4 rounded-2xl border border-line bg-white p-4" aria-label={`${st.name}’s work`}>
          <div className="mb-2 flex items-center gap-2">
            <Avatar name={st.name} size={26} /><span className="flex-1 text-[14px] font-medium">{st.name}</span>
            <button onClick={() => setPick(null)} aria-label="Close" className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="x" size={14} /></button>
          </div>
          <WorkReview key={`${st.id}-${m.id}`} courseId={course.id} course={course} progress={progress} m={m} sid={st.id} name={st.name} readOnly={readOnly} now={now}
            peopleCount={people.length} more={waiting.length > 0} onNext={() => { if (waiting[0]) setPick(waiting[0].id); }} olive={olive} />
        </section>
      )}
    </div>
  );
}

const firstWords = (s?: string) => plainText(s ?? "").replace(/\s+/g, " ").trim();
const csvButton = (onClick: () => void) => (
  <button onClick={onClick} className="btn btn-ghost press h-8 px-3 text-[12.5px]"><Icon name="download" size={13} /> Export CSV</button>
);
const TONE: Record<string, string> = { needs: "bg-[#f8e3df] text-[#b3262c]", revising: "bg-[#fbeedd] text-warn", done: "bg-ok/10 text-ok", started: "bg-lane text-ink-2", none: "bg-lane text-ink-3" };

/** A Page (or worksheet, or a page a group writes): each student, where their work stands, and how it starts. */
function PageWork({ course, m, state, onPick }: WorkProps) {
  const progress = state.progress;
  // A page a group writes together is one piece of work: its first member stands for the group.
  const shared = m.writers === "group";
  const seen = new Set<string>();
  const rows = course.students.filter((s) => !s.demo || course.students.every((x) => x.demo)).filter((s) => {
    if (!shared) return true;
    const g = groupFor(course, m, s.id);
    if (!g || g.id === "all") return true;
    if (seen.has(g.id)) return false;
    seen.add(g.id); return true;
  }).map((s) => {
    const p = progress[s.id]?.[m.id];
    const ws = workState(p, m);
    const sub = submittedOf(m, p);
    const g = shared ? groupFor(course, m, s.id) : undefined;
    // (Only what's handed in: a draft is still theirs.)
    const inYet = ws.key !== "none" && ws.key !== "started";
    return { s, name: g && g.id !== "all" ? g.name : s.name, ws, inYet, text: inYet ? firstWords(sub.output) : "", files: inYet ? sub.work?.length ?? 0 : 0, waits: waitsOn(m, p), at: inYet ? sub.at : undefined };
  }).sort((a, b) => Number(b.waits) - Number(a.waits) || (a.at ?? Infinity) - (b.at ?? Infinity));
  const handed = rows.filter((r) => r.inYet).length;
  const csv = () => download(`${m.title}.csv`, toCsv([["Student", "State", "Handed in", "What they handed in", "Files"], ...rows.map((r) => [r.name, r.ws.label, r.at ? new Date(r.at).toISOString() : "", r.text, r.files])]), "text/csv");
  return (
    <section className="rounded-2xl border border-line bg-white" aria-label="The class on this card">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <span className="flex-1 text-[12.5px] text-ink-3">{handed} of {rows.length} handed in{rows.some((r) => r.waits) ? ` · ${rows.filter((r) => r.waits).length} waiting for you` : ""}</span>
        {csvButton(csv)}
      </div>
      <ul>
        {rows.map((r) => (
          <li key={r.s.id} className="border-b border-line last:border-0">
            <button onClick={() => onPick(r.s.id)} disabled={!r.inYet} className="press flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-lane/50 disabled:cursor-default disabled:hover:bg-transparent">
              <Avatar name={r.name} size={24} />
              <span className="w-36 flex-none truncate text-[13px] font-medium">{r.name}</span>
              <span className={`flex-none rounded-full px-2 py-0.5 text-[11.5px] ${TONE[r.ws.key] ?? TONE.none}`}>{r.ws.key === "none" ? "Not handed in" : r.ws.label}</span>
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-3">{r.text || (r.files ? `${r.files} file${r.files === 1 ? "" : "s"}` : "")}</span>
              {r.waits && <span className="h-2 w-2 flex-none rounded-full bg-[#e5484d]" aria-label="Waiting for your feedback" />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A discussion: the posts, each with how many replies it has; open one to reply under it. */
function DiscussionWork({ course, m, state, onPick }: WorkProps) {
  const progress = state.progress;
  const people = course.students.filter((s) => !s.demo || course.students.every((x) => x.demo));
  const posts = people.map((s) => ({ s, p: progress[s.id]?.[m.id] })).filter((x) => x.p?.status === "done" || x.p?.handedAt)
    .sort((a, b) => (b.p!.handedAt ?? 0) - (a.p!.handedAt ?? 0));
  const replies = (sid: string) => (progress[sid]?.[m.id]?.peerNotes ?? []).length;
  const csv = () => download(`${m.title}.csv`, toCsv([["Student", "Posted", "Post", "Replies"], ...posts.map(({ s, p }) => [s.name, p!.handedAt ? new Date(p!.handedAt).toISOString() : "", firstWords(p!.output), replies(s.id)])]), "text/csv");
  return (
    <section className="rounded-2xl border border-line bg-white" aria-label="Posts">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <span className="flex-1 text-[12.5px] text-ink-3">{posts.length} of {people.length} posted</span>
        {csvButton(csv)}
      </div>
      {posts.length ? (
        <ul>
          {posts.map(({ s, p }) => (
            <li key={s.id} className="border-b border-line last:border-0">
              <button onClick={() => onPick(s.id)} className="press flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-lane/50">
                <Avatar name={s.name} size={24} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium">{s.name} <span className="font-normal text-ink-3">· {replies(s.id)} {replies(s.id) === 1 ? "reply" : "replies"}</span></span>
                  <span className="mt-0.5 line-clamp-2 block text-[13px] text-ink-2">{firstWords(p!.output) || (p!.work?.length ? "Sent a file" : "")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="px-4 py-6 text-center text-[13px] text-ink-3">No one has posted yet. Their posts come here.</p>}
    </section>
  );
}

/** A bundle: each student, how far through its cards, and its score once it has one. */
function BundleWork({ course, m, state }: WorkProps) {
  const progress = state.progress;
  const lesson = course.weeks.flatMap((w) => w.lessons).find((l) => l.modules.some((x) => x.id === m.id));
  const cards = lesson ? leavesOf(m, lesson.modules) : [];
  const people = course.students.filter((s) => !s.demo || course.students.every((x) => x.demo));
  const rows = people.map((s) => {
    const mine = progress[s.id] ?? {};
    const done = cards.filter((c) => mine[c.id]?.status === "done").length;
    const sc = lesson ? groupScore(m, lesson.modules, mine) : undefined;
    return { s, done, score: sc?.done ? `${sc.right}/${sc.total}` : "" };
  });
  const csv = () => download(`${m.title}.csv`, toCsv([["Student", "Cards done", "Of", "Score"], ...rows.map((r) => [r.s.name, r.done, cards.length, r.score])]), "text/csv");
  return (
    <section className="rounded-2xl border border-line bg-white" aria-label="The class on this bundle">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <span className="flex-1 text-[12.5px] text-ink-3">{rows.filter((r) => r.done === cards.length && cards.length).length} of {rows.length} through all {cards.length} cards · open a card in the bundle to see its work</span>
        {csvButton(csv)}
      </div>
      <ul>
        {rows.map((r) => (
          <li key={r.s.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0">
            <Avatar name={r.s.name} size={24} />
            <span className="w-36 flex-none truncate text-[13px] font-medium">{r.s.name}</span>
            <span className="flex-1 text-[12.5px] text-ink-3">{r.done} of {cards.length} cards</span>
            {r.score && <span className="font-mono text-[12.5px]">{r.score}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A card an anonymous poll dealt: how many have it and finished it, not who (who has it would show how they voted). */
function AnonWork({ courseId, m, progress }: { courseId: string; m: Module; progress: ProgressMap }) {
  const [n, setN] = useState<{ has: number; done: number } | null>(null);
  useEffect(() => {
    let live = true;
    void fetch(`/api/course/${courseId}`).then((r) => r.json()).then((x: { anonDealt?: Record<string, { has: number; done: number }> }) => { if (live) setN(x.anonDealt?.[m.id] ?? { has: 0, done: 0 }); }).catch(() => {});
    return () => { live = false; };
  }, [courseId, m.id, progress]);
  return (
    <section className="rounded-2xl border border-line bg-white px-5 py-6 text-center" aria-label="Who has this card">
      <Icon name="lock" size={18} className="mx-auto mb-2 text-ink-3" />
      <p className="text-[15px] font-medium">{n ? `${n.has} anonymous student${n.has === 1 ? "" : "s"} got this card` : "…"}</p>
      {n && n.has > 0 && kindOf(m) !== "content" && <p className="mt-1 text-[13px] text-ink-2">{n.done} of {n.has} finished it.</p>}
      <p className="mx-auto mt-3 max-w-sm text-[12.5px] text-ink-3">An anonymous poll deals it, so who has it, and their work on it, isn’t shown: that would show how they voted.</p>
    </section>
  );
}
