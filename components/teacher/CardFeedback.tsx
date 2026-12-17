"use client";

import { useState } from "react";
import type { Course, Module, ProgressMap } from "@/lib/types";
import { Avatar } from "../Icon";
import { groupFor } from "@/lib/shared";
import { DraftMark, useOliveDrafts } from "./OliveDrafts";
import { sharedDoc, waitsOn, workState } from "@/lib/kinds";
import { WorkReview } from "./WorkReview";

/** Does this teacher give feedback on this card? (No teachers picked: all of them do.) */
export const reviewsCard = (m: Module, email?: string) => m.teacherFeedback !== false && (!m.reviewers?.length || (!!email && m.reviewers.includes(email.toLowerCase())));

/** A worksheet a group writes together is one piece of work: its first member stands for the group. */
const sharedGroup = (course: Course, m: Module, sid: string) => {
  const g = sharedDoc(m) && m.writers === "group" ? groupFor(course, m, sid) : undefined;
  return g && g.id !== "all" && g.studentIds.length > 1 ? g : undefined;
};
/** For feedback to a group: who it reaches, and whether they wrote one worksheet. */
const oneEach = (course: Course, m: Module) => {
  const seen = new Set<string>();
  return course.students.filter((s) => { const g = sharedGroup(course, m, s.id); return !g || (!seen.has(g.id) && (seen.add(g.id), true)); });
};

/** How many students' work on this card waits for the teacher's feedback. */
export function waitingCount(course: Course, m: Module, progress: ProgressMap): number {
  return oneEach(course, m).filter((s) => waitsOn(m, progress[s.id]?.[m.id])).length;
}

/**
 * The card's Feedback tab: who has handed it in (what waits for you first, with a dot), and for the one picked, their
 * work, any feedback already given (and the AI's), and the box to answer (Submit, with or without a revision asked).
 */
export function CardFeedback({ course, m, progress, readOnly }: { course: Course; m: Module; progress: ProgressMap; readOnly?: boolean }) {
  const everyone = oneEach(course, m);
  const handed = everyone.filter((s) => { const x = progress[s.id]?.[m.id]; return x && (x.status === "done" || x.handedAt || x.reopened || x.review?.verdict === "revise"); })
    .sort((a, b) => Number(waitsOn(m, progress[b.id]?.[m.id])) - Number(waitsOn(m, progress[a.id]?.[m.id])) || (progress[a.id]?.[m.id]?.handedAt ?? 0) - (progress[b.id]?.[m.id]?.handedAt ?? 0));
  const [pick, setPick] = useState<string | null>(null);
  const olive = useOliveDrafts(course.id, m.id);
  const sel = handed.find((s) => s.id === pick) ?? handed[0];
  const [now] = useState(() => Date.now());
  const notYet = everyone.length - handed.length;
  const nameOf = (id: string, own: string) => sharedGroup(course, m, id)?.name ?? own;
  if (!course.students.length) return <p className="rounded-xl border border-line bg-white px-4 py-6 text-center text-[13px] text-ink-3">No students yet. When they hand this card in, their work comes here for your feedback.</p>;
  if (!handed.length) return <p className="rounded-xl border border-line bg-white px-4 py-6 text-center text-[13px] text-ink-3">No one has handed this card in yet. Their work comes here, with a red dot on Feedback, as it arrives.</p>;
  const next = () => { const i = handed.findIndex((s) => s.id === sel?.id); const n = [...handed.slice(i + 1), ...handed.slice(0, Math.max(0, i))].find((s) => waitsOn(m, progress[s.id]?.[m.id])); if (n) setPick(n.id); };
  return (
    <div className="grid gap-3 md:grid-cols-[13rem_1fr]">
      <ul className="space-y-0.5 rounded-xl border border-line bg-white p-1.5 md:self-start" aria-label="Handed in">
        {handed.map((s) => {
          const w = waitsOn(m, progress[s.id]?.[m.id]);
          return (
            <li key={s.id}>
              <button onClick={() => setPick(s.id)} aria-current={sel?.id === s.id ? "true" : undefined}
                className={`press flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] ${sel?.id === s.id ? "bg-lane font-medium" : "hover:bg-lane/60"}`}>
                <Avatar name={s.name} size={22} />
                <span className="min-w-0 flex-1"><span className="block truncate leading-tight">{nameOf(s.id, s.name)}</span><span className={`block text-[11.5px] font-normal leading-tight ${w ? "text-[#b3262c]" : workState(progress[s.id]?.[m.id], m).key === "revising" ? "text-warn" : "text-ok"}`}>{workState(progress[s.id]?.[m.id], m).label}</span></span>
                {w ? <span className="h-2 w-2 flex-none rounded-full bg-[#e5484d]" aria-label="Waiting for your feedback" /> : null}
              </button>
              {olive.by.has(s.id) && <div className="pl-9 pr-2"><DraftMark entry={olive.by.get(s.id)} working={olive.working} /></div>}
            </li>
          );
        })}
        {notYet > 0 && <li className="px-2 pb-1 pt-2 text-[11.5px] text-ink-3">{notYet} not handed in yet</li>}
      </ul>
      {sel && (
        // The same view of the work, and the same feedback box, as in the Students tab (WorkReview).
        <section className="min-w-0" aria-label={`${sel.name}’s work`}>
          <div className="mb-2 flex items-center gap-2"><Avatar name={sel.name} size={26} /><span className="text-[14px] font-medium">{nameOf(sel.id, sel.name)}</span></div>
          <WorkReview key={`${sel.id}-${m.id}`} courseId={course.id} course={course} progress={progress} m={m} sid={sel.id} name={sel.name} readOnly={readOnly} now={now}
            peopleCount={everyone.length} more={handed.some((x) => x.id !== sel.id && waitsOn(m, progress[x.id]?.[m.id]))} onNext={next} olive={olive} />
        </section>
      )}
    </div>
  );
}
