"use client";
// One student's work on one card, and the teacher's feedback on it: the same view wherever the teacher reads work (the
// Students tab, a card's Grade tab). What's shown is what was handed in (the last version, with the earlier ones under
// it); opening it marks those versions seen, so the student can no longer delete them.
import { useEffect, useState } from "react";
import { op } from "@/lib/client";
import { dueAt, fmtSec, isLate } from "@/lib/grading";
import { awaitingFeedback, isNote, faceOf, kindOf, reviewableCard, sharedDoc, openPage, submittedOf, keepsVersions, writesOwn } from "@/lib/kinds";
import { docKey, groupFor, version } from "@/lib/shared";
import type { Course, Module, ProgressMap } from "@/lib/types";
import { averaged, countedOf, triedGroup, triesFor } from "@/lib/branching";
import { ChangedSince, EarlierFeedback } from "../FeedbackHistory";
import { FeedThread } from "../student/PeerWork";
import { SharedDoc } from "../SharedDoc";
import { DocReview } from "./DocReview";
import { MarkedMedia } from "../Marks";
import { GoogleWhoseContext } from "../cards/GoogleFrame";
import { AiNote } from "../AiNote";
import { WorkText } from "../CodeBlock";
import { RichText } from "../RichText";
import { Edited, Stamp } from "../Stamp";
import { Icon } from "../Icon";
import { FormAnswers, FormFill } from "./ActivityForm";
import { DiscussionThread } from "./DiscussionThread";
import { AnswersList } from "./AnswersList";
import { AsWas } from "../AsWas";
import { DraftPanel, type useOliveDrafts } from "./OliveDrafts";
import { HandedIn, LiveCopy, ReviewBox, answersUnder } from "./Classroom";
import { PageView } from "../student/PeerWork";

/** A group a card's work belongs to, for feedback to the group: its name and who it reaches. A page the group wrote
 *  together reaches all of them; work each did on their own reaches only those who handed it in (as the server sends it). */
export function feedbackGroup(course: Course, m: Module, sid: string, progress: ProgressMap) {
  if (!(m.grouping || course.groups?.length || course.groupings?.length)) return undefined;
  const g = groupFor(course, m, sid);
  if (!g || g.id === "all" || g.studentIds.length < 2) return undefined;
  const shared = sharedDoc(m) && m.writers === "group";
  const ids = shared ? g.studentIds : g.studentIds.filter((id) => id === sid || progress[id]?.[m.id]?.status === "done");
  if (!shared && ids.length < 2) return undefined;
  return { name: g.name, members: ids.map((id) => course.students.find((x) => x.id === id)?.name).filter((x): x is string => !!x), shared };
}

export function WorkReview({ courseId, course, progress, m, sid, name, readOnly = false, fill = false, top, peopleCount, more = false, onNext, onStep, onMessage, olive, now }: {
  courseId: string; course: Course; progress: ProgressMap; m: Module; sid: string; name: string; readOnly?: boolean;
  /** In a window of its own height (the Students tab): the work and the feedback scroll apart. Otherwise it sits in the page. */
  fill?: boolean;
  /** Something above the work (the Students tab's faces of the class, on a card with nothing to give feedback on). */
  top?: React.ReactNode;
  /** How many have the card (a discussion's thread says "3 of 3 posted"). */
  peopleCount: number;
  /** Others' work on this card waits too (the feedback box offers Next student). */
  more?: boolean;
  /** After feedback is sent: the next piece of work waiting. */
  onNext?: () => void;
  /** Another student (a form filled in for each). */
  onStep?: (d: number) => void;
  onMessage?: (studentId: string) => void;
  /** Olive's drafts of feedback on this card, if any. */
  olive?: ReturnType<typeof useOliveDrafts>;
  now: number;
}) {
  const p = progress[sid]?.[m.id];
  const lessonModules = course.weeks.flatMap((w) => w.lessons).find((l) => l.modules.some((x) => x.id === m.id))?.modules ?? [m];
  const hasReview = !readOnly && reviewableCard(m);
  // A discussion is answered under the student's post, in the thread, rather than in a panel beside it.
  const talk = faceOf(m) === "discussion";
  const sharedGroup = (mm: Module, id: string) => { const g = sharedDoc(mm) && mm.writers === "group" ? groupFor(course, mm, id) : undefined; return g && g.id !== "all" && g.studentIds.length > 1 ? g : undefined; };
  const handedIn = (mm: Module, id: string) => { const x = progress[id]?.[mm.id]; return !!x && (x.status === "done" || !!x.handedAt || !!x.reopened || x.review?.verdict === "revise"); };
  // What's read: the last version handed in (what the student wrote since is theirs until they hand it in again).
  const sub = submittedOf(m, p);
  const versions = keepsVersions(m) ? p?.submissions ?? [] : [];
  const unseen = versions.some((v) => !v.seenAt);
  useEffect(() => {
    if (!readOnly && unseen) void op(courseId, { op: "seeSubmissions", studentId: sid, moduleId: m.id });
  }, [readOnly, sid, m.id, unseen, courseId]);
  // Who pressed Hand in on a page written together, and the version handed in.
  const by = p?.handedBy ? course.students.find((x) => x.id === p.handedBy)?.name : undefined;
  const handedLine = p?.handedAt && (versions.length > 1 || (sharedDoc(m) && m.writers === "group")) ? (
    <p className="mb-2 text-[12.5px] text-ink-3">{versions.length > 1 ? `Version ${versions.length}, handed in` : "Handed in"}{by ? ` by ${by}` : ""} <Stamp at={sub.at ?? p.handedAt} /></p>
  ) : null;
  const reviewParts = (inl: boolean) => (
    <>
              {p?.review && p.output && <ChangedSince review={p.review} now={p.output} />}
              <AsWas list={p?.asWas} teacher />
              <EarlierFeedback earlier={p?.earlier} teacher edit={{ courseId, studentId: sid, moduleId: m.id }} />
              {p?.ai && <AiNote ai={p.ai} teacher work={p.work} />}
              <ReviewBox key={`${sid}-${m.id}-${p?.review?.at ?? 0}-${awaitingFeedback(p)}`}
                fresh={awaitingFeedback(p)} note={isNote(p)} more={more} group={feedbackGroup(course, m, sid, progress)} courseId={courseId} studentId={sid} moduleId={m.id} name={name} inline={inl} thread={inl && m.peers === "comment"} threadAnswers={(id) => answersUnder(p?.peerNotes ?? [], id)} review={p?.review} done={p?.status === "done"}
                skills={m.skills?.length ? (course.skills ?? []).filter((sk) => m.skills!.includes(sk.id)) : course.skills ?? []} rateOpen={!!m.skills?.length} levels={course.levels ?? []} grading={m.grade} onNext={onNext} />
    </>
  );
  return (
            <div key={`${sid}-${m.id}`} className={fill ? `min-h-0 flex-1 overflow-y-auto overscroll-contain ${hasReview && !talk ? "lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:overflow-hidden lg:grid-rows-[minmax(0,1fr)]" : ""}` : "overflow-hidden rounded-xl border border-line bg-white"}>
            <div className={fill ? "p-5 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain" : "p-5"} data-work>
            {top}
            {/* Who this is and where they are: the strip above (or the class list beside it) already says. */}
            {p?.ratings && Object.keys(p.ratings).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">{course.skills?.map((sk) => p.ratings![sk.id] && <span key={sk.id} className="chip">{sk.name} · {p.ratings![sk.id]}</span>)}</div>
            )}
            {handedLine}
            {faceOf(m) !== "discussion" && sub.work?.length ? <div className="mt-3 space-y-4">{sub.work.map((a) => <div key={a.id}><div className="mb-1 text-[12px] text-ink-3">{a.name}</div><GoogleWhoseContext.Provider value="theirs"><MarkedMedia a={a} /></GoogleWhoseContext.Provider></div>)}</div> : null}
            {m.due && (
              <p className={`mt-2 text-[12.5px] ${isLate(m, p, now) ? "text-bad" : "text-ink-3"}`}>
                Due {new Date(dueAt(m.due)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}{isLate(m, p, now) ? " · late" : ""}
                {p?.status === "done" && p.handedAt ? <HandedIn at={p.handedAt} due={dueAt(m.due)} /> : null}
              </p>
            )}
            {m.checklist?.length ? (
              <ul className="mt-3 space-y-1 text-[13px]">
                {m.checklist.filter((x) => x.trim()).map((t, i) => {
                  const on = p?.checks?.includes(i);
                  return <li key={i} className={`flex items-start gap-2 ${on ? "" : "text-ink-3"}`}><span className={`mt-[3px] flex h-3.5 w-3.5 flex-none items-center justify-center rounded border ${on ? "border-ok bg-ok text-white" : "border-line-strong"}`}>{on && <Icon name="check" size={9} strokeWidth={3} />}</span>{t}</li>;
                })}
              </ul>
            ) : null}
            {p?.rehearsals?.length ? (
              <div className="mt-3 flex flex-wrap items-center gap-1 text-[12px] text-ink-3">
                <Icon name="timer" size={12} /> Timed runs{m.timer ? ` (target ${fmtSec(m.timer)})` : ""}:
                {p.rehearsals.map((x, i) => <span key={i} className={`rounded-full px-1.5 font-mono text-[11px] ${m.timer && Math.abs(x - m.timer) <= m.timer * 0.1 ? "bg-ok/10 text-ok" : "bg-lane text-ink-2"}`}>{fmtSec(x)}</span>)}
              </div>
            ) : null}
            {p?.highlights?.length ? (
              <div className="mt-3 space-y-1.5">
                <div className="text-[12px] text-ink-3">Highlighted</div>
                {p.highlights.map((h, i) => (
                  <p key={i} className="border-l-2 border-[#f0cf62] pl-2.5 text-[13px] leading-snug">
                    “{m.body.slice(h.start, h.end).trim()}”{h.note && <span className="block text-[12.5px] text-ink-3">{h.note}</span>}
                  </p>
                ))}
              </div>
            ) : null}
            {sharedDoc(m) && (() => {
              // A shared copy: the live document (the teacher can watch it being written, and write in it too).
              const key = docKey(course, m, sid);
              return key ? (
                <LiveCopy key={key} startOpen={!p?.output} label={m.writers === "class" ? "The class’s page, live" : p?.output ? "The page as it is now (live): any changes since it was handed in" : "This group’s page, live"}>
                  <SharedDoc courseId={courseId} docKey={key} template={m.start ?? ""} name="Teacher" readOnly={readOnly} />
                </LiveCopy>
              ) : null;
            })()}
            {faceOf(m) === "discussion" ? (
              // A discussion: the whole thread, as on the card, at this student's post.
              <div className="mt-4 first:mt-0"><DiscussionThread m={m} courseId={courseId} students={course.students} progress={progress} focus={sid} of={peopleCount} showOpening readOnly={readOnly} onChanged={() => {}} under={hasReview ? reviewParts(true) : undefined} /></div>
            ) : sub.output && (writesOwn(m) || sharedDoc(m)) ? (
              // Their own copy of a Text card: formatted, and open to comments on any passage.
              readOnly ? <div className="mt-3 rounded-lg bg-lane px-3.5 py-3"><RichText text={sub.output} className="text-[13.5px] leading-relaxed" /></div> : <DocReview doc={sub.output} notes={p.notes ?? []} courseId={courseId} studentId={sid} moduleId={m.id} onChanged={() => {}} names={Object.fromEntries(course.students.map((x) => [x.id, x.name]))} />
            ) : sub.output ? (
              <WorkText text={sub.output} className="mt-3 rounded-lg bg-lane px-3.5 py-3 text-[13.5px] leading-relaxed" />
            ) : (
              // A shared doc is written in its live copy above; what's said here is about the copy handed in.
              !m.questions && kindOf(m) !== "content" && !sub.work?.length && <p className="mt-3 text-[13px] text-ink-3">{sharedDoc(m) ? "Not handed in yet. Once it is, you can comment on any passage of the copy they hand in." : "Nothing written yet."}</p>
            )}
            <Edited at={p?.editedAt} />
            {versions.length > 1 && <EarlierVersions key={sid} list={versions.slice(0, -1)} rich={writesOwn(m)} />}
            {olive && <DraftPanel job={olive.job} entry={olive.by.get(sid)} name={name} />}
            {/* Classmates' feedback on this page, and the teacher's among it: any of it can be answered or deleted. */}
            {faceOf(m) !== "discussion" && m.peers === "comment" && m.writers !== "class" && (!!p?.peerNotes?.length || handedIn(m, sid)) && (
              <FeedThread courseId={courseId} m={m} to={sid} name={sharedGroup(m, sid)?.name ?? name} me="teacher" readOnly={readOnly} canStart={openPage(m)} onChanged={() => {}}
                notes={(p?.peerNotes ?? []).map((n) => ({ ...n, name: course.students.find((x) => x.id === n.by)?.name, stale: (m.writers !== "group" && !!n.on && n.on !== version(p?.output ?? "")) || undefined }))} />
            )}
            {(() => {
              // A card in a group with tries: which try the student is on, and the score that counts (best or average).
              const tg = triedGroup(m.id, lessonModules);
              const tp = tg ? progress[sid]?.[tg.id] : undefined;
              if (!tg || !tp) return null;
              const counted = countedOf(tp, tg);
              return <p className="mt-3 text-[12.5px] text-ink-3">“{tg.title}”: try {Math.min(tp.attempt ?? 1, triesFor(tg))} of {triesFor(tg)}{counted !== undefined ? ` · ${averaged(tg) ? "average" : "best"} ${counted}%` : ""}. These are the answers of the try they’re on.</p>;
            })()}
            {m.questions && (
              <AnswersList key={`${sid}-${m.id}`} courseId={courseId} studentId={sid} m={m} p={p} readOnly={readOnly} onChanged={() => {}} />
            )}
            {m.form?.by === "student" && <FormAnswers m={m} progress={p} skills={course.skills ?? []} levels={course.levels ?? []} />}
            {!readOnly && m.form && m.form.by !== "student" && (
              <FormFill key={`${sid}-${m.id}-form`} courseId={courseId} studentId={sid} name={name} m={m} skills={course.skills ?? []} levels={course.levels ?? []}
                prev={p?.updates?.find((u) => u.id === `form:${m.id}`)} onNext={() => onStep?.(1)} />
            )}
            {/* Feedback is for work handed in (an open answer, a worksheet). Reading, choices and discussions have none to
                review; a message says anything else. */}
            {!reviewableCard(m) && onMessage && (
              <div className="mt-6 flex items-center gap-3 border-t border-line pt-5 text-[12.5px] text-ink-3">
                <span className="flex-1">{kindOf(m) === "discussion" ? "Reply in the discussion, or write to them yourself." : kindOf(m) === "content" ? "Nothing to hand in on this card." : m.writers === "class" ? "The whole class writes one copy together, so there’s no copy of their own to give feedback on." : "Checked by the card itself."}</span>
                <button onClick={() => onMessage(sid)} className="btn btn-ghost press h-8 px-3 text-[12.5px]"><Icon name="message" size={12} /> <span className="max-w-[10rem] truncate">Message {name}</span></button>
              </div>
            )}
            {readOnly && reviewableCard(m) && p?.review && (
              <p className="mt-6 border-t border-line pt-5 text-[13px] text-ink-2"><span className="font-medium">{p.review.verdict === "revise" ? "Asked for a revision" : "Feedback given"}</span>{p.review.text ? `: ${p.review.text}` : ""}</p>
            )}
            </div>
            {hasReview && !talk && (
              <div className={`border-t border-line bg-[#fafaf9] p-5 [--fb:#fafaf9] flex flex-col ${fill ? "lg:min-h-0 lg:[&_textarea]:min-h-[10rem] lg:overflow-y-auto lg:overscroll-contain lg:border-l lg:border-t-0" : ""} [&>section:last-child]:flex-1 [&>section:first-child]:mt-0 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0`} data-feedback>
              {reviewParts(false)}
              </div>
            )}
            </div>
  );
}

/** The versions a student handed in before the latest, newest first, each opening to show what was sent then. */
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
