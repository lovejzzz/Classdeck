"use client";

import { Edited, Stamp } from "../Stamp";
import { useEffect, useState } from "react";
import { op } from "@/lib/client";
import { PageView } from "../student/PeerWork";
import type { Course, Module, ProgressMap } from "@/lib/types";
import { Avatar, Icon } from "../Icon";
import { MediaView } from "../cards/Media";
import { GoogleWhoseContext } from "../cards/GoogleFrame";
import { RichText } from "../RichText";
import { WorkText } from "../CodeBlock";
import { EarlierFeedback } from "../FeedbackHistory";
import { AiNote } from "../AiNote";
import { groupFor, version } from "@/lib/shared";
import { ReviewBox } from "./Classroom";
import { FeedThread } from "../student/PeerWork";
import { AnswersList } from "./AnswersList";
import { DraftMark, DraftPanel, useOliveDrafts } from "./OliveDrafts";
import { awaitingFeedback, isNote, keepsVersions, openAnswers, openPage, sharedDoc, submittedOf, waitsOn, workState, writesOwn } from "@/lib/kinds";
import { AsWas } from "../AsWas";

/** Does this teacher give feedback on this card? (No teachers picked: all of them do.) */
export const reviewsCard = (m: Module, email?: string) => m.teacherFeedback !== false && (!m.reviewers?.length || (!!email && m.reviewers.includes(email.toLowerCase())));

/** A worksheet a group writes together is one piece of work: its first member stands for the group. */
const sharedGroup = (course: Course, m: Module, sid: string) => {
  const g = sharedDoc(m) && m.writers === "group" ? groupFor(course, m, sid) : undefined;
  return g && g.id !== "all" && g.studentIds.length > 1 ? g : undefined;
};
/** For feedback to a group: who it reaches, and whether they wrote one worksheet. */
const groupOn = (course: Course, m: Module, sid: string) => {
  if (!(m.grouping || course.groups?.length || course.groupings?.length)) return undefined;
  const g = groupFor(course, m, sid);
  if (!g || g.id === "all" || g.studentIds.length < 2) return undefined;
  return { name: g.name, members: g.studentIds.map((id) => course.students.find((x) => x.id === id)?.name).filter((x): x is string => !!x), shared: !!sharedGroup(course, m, sid) };
};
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
  const p = sel ? progress[sel.id]?.[m.id] : undefined;
  // What's read here: the last version submitted (what the student wrote since is theirs until they submit it).
  const sub = submittedOf(m, p);
  const versions = keepsVersions(m) ? p?.submissions ?? [] : [];
  // Opened here: every version so far is seen (the student can no longer delete one).
  const unseen = versions.some((v) => !v.seenAt);
  useEffect(() => {
    if (!readOnly && sel && unseen) void op(course.id, { op: "seeSubmissions", studentId: sel.id, moduleId: m.id });
  }, [readOnly, sel?.id, m.id, unseen, course.id]); // eslint-disable-line react-hooks/exhaustive-deps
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
        <section className="min-w-0 rounded-xl border border-line bg-white px-4 py-3.5" aria-label={`${sel.name}’s work`}>
          <div className="flex items-center gap-2"><Avatar name={sel.name} size={26} /><span className="text-[14px] font-medium">{nameOf(sel.id, sel.name)}</span>
            {p?.handedAt && <span className="ml-auto text-right text-[12px] text-ink-3">{openPage(m) ? "Posted" : versions.length ? (versions.length > 1 ? `Version ${versions.length}, submitted` : "Submitted") : "Handed in"} <Stamp at={sub.at ?? p.handedAt} /></span>}</div>
          {openAnswers(m) ? <AnswersList courseId={course.id} studentId={sel.id} m={m} p={p} readOnly={readOnly} onChanged={() => {}} /> : sub.output ? (writesOwn(m) || sharedDoc(m) ? <div className="mt-3 rounded-lg bg-lane px-3.5 py-3"><RichText text={sub.output} className="text-[13.5px] leading-relaxed" /></div>
            : <WorkText text={sub.output} className="mt-3 rounded-lg bg-lane px-3.5 py-3 text-[13.5px] leading-relaxed" />) : !sub.work?.length && <p className="mt-3 text-[13px] text-ink-3">Handed in with nothing written.</p>}
          {!!sub.work?.length && <div className="mt-3 grid gap-2"><GoogleWhoseContext.Provider value="theirs">{sub.work.map((a) => <MediaView key={a.id} a={a} />)}</GoogleWhoseContext.Provider></div>}
          <Edited at={p?.editedAt} />
          {versions.length > 1 && <EarlierVersions key={sel.id} list={versions.slice(0, -1)} rich={writesOwn(m)} />}
          {m.peers === "comment" && m.writers !== "class" && (
            <FeedThread courseId={course.id} m={m} to={sel.id} name={nameOf(sel.id, sel.name)} me="teacher" readOnly={readOnly} canStart={openPage(m)} onChanged={() => {}}
              notes={(p?.peerNotes ?? []).map((n) => ({ ...n, name: course.students.find((x) => x.id === n.by)?.name, stale: (m.writers !== "group" && !!n.on && n.on !== version(p?.output ?? "")) || undefined }))} />
          )}
          <DraftPanel job={olive.job} entry={olive.by.get(sel.id)} name={sel.name} />
          <AsWas list={p?.asWas} teacher />
          <EarlierFeedback earlier={p?.earlier} teacher edit={readOnly ? undefined : { courseId: course.id, studentId: sel.id, moduleId: m.id }} />
          {p?.ai && <AiNote ai={p.ai} teacher work={p.work} />}
          {!readOnly && (
            <ReviewBox key={`${sel.id}-${m.id}-${p?.review?.at ?? 0}-${awaitingFeedback(p)}`} fresh={awaitingFeedback(p)} note={isNote(p)} more={handed.some((x) => x.id !== sel.id && waitsOn(m, progress[x.id]?.[m.id]))} group={groupOn(course, m, sel.id)}
              courseId={course.id} studentId={sel.id} moduleId={m.id} name={sel.name} review={p?.review} done={p?.status === "done"}
              skills={m.skills?.length ? (course.skills ?? []).filter((sk) => m.skills!.includes(sk.id)) : course.skills ?? []} rateOpen={!!m.skills?.length} levels={course.levels ?? []} onNext={next}  grading={m.grade} />
          )}
        </section>
      )}
    </div>
  );
}


/** The versions a student submitted before the latest, newest first, each opening to show what was sent then. */
function EarlierVersions({ list, rich }: { list: import("@/lib/types").Submission[]; rich?: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <div className="mt-3 rounded-lg border border-line">
      <p className="px-3 pt-2 text-[12px] font-medium text-ink-2">Earlier versions</p>
      <ul className="pb-1">
        {[...list].reverse().map((v, i) => (
          <li key={v.id} className="border-t border-line first:border-t-0">
            <button onClick={() => setOpenId((o) => (o === v.id ? null : v.id))} aria-expanded={openId === v.id} className="press flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-lane/60">
              <Icon name="chevron" size={11} className={`flex-none text-ink-3 transition-transform ${openId === v.id ? "" : "-rotate-90"}`} />
              <span className="font-medium">Version {list.length - i}</span><Stamp at={v.at} className="text-ink-3" />
            </button>
            {openId === v.id && <div className="px-3 pb-3"><PageView output={v.output} work={v.work} rich={rich} /></div>}
          </li>
        ))}
      </ul>
    </div>
  );
}
