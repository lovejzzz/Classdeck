"use client";

import { marked } from "@/lib/numbers";
import Link from "next/link";
import { stamp } from "@/lib/time";
import { previewOf } from "@/lib/code";
import { useEffect, useMemo, useRef, useState } from "react";
import { exportGrades, gradeRows, type GradeRow } from "@/lib/gradebook";
import { isFinished, isLate } from "@/lib/grading";
import { visibleModules } from "@/lib/profile";
import { treeView } from "@/lib/branching";
import { certificates } from "@/lib/certificate";
import { op } from "@/lib/client";
import { ask } from "../Confirm";
import { toast } from "@/lib/toast";
import { groupingsOf, joined } from "@/lib/shared";
import type { ConnectorInfo } from "@/lib/connectors/types";
import type { CourseState, Lesson } from "@/lib/types";
import { Avatar, Icon } from "../Icon";
import { SkillRadar } from "../SkillRadar";
import { FeedbackInbox } from "../student/Progress";
import { Classroom } from "./Classroom";
import { AllDone } from "../EmptyDone";
import { Settings } from "./Settings";

type Sel = { sid: string; mid: string } | null;

/**
 * The Students tab: the class list on the left, and on the right whoever is picked there. "Whole class" is the lesson
 * view (where everyone is, who needs you, its discussions); a student is their whole course (work waiting for you,
 * scores, your feedback, week by week); "Class list and groups" is the list itself, demo students and groups. Work opens
 * in a panel at the right from anywhere.
 */
export function StudentsPage({ courseId, state, connectors, lesson, setLesson, who, setWho, sel, setSel, classFirst, readOnly, onMessage, onInvite, onChanged }: {
  courseId: string; state: CourseState; connectors: ConnectorInfo[];
  lesson: Lesson; setLesson: (id: string) => void;
  /** "class", "manage", or a student's id. */
  who: string; setWho: (w: string) => void;
  sel: Sel; setSel: (s: Sel) => void;
  /** Open on the class page even when work is waiting (came here from a discussion note). */
  classFirst?: boolean;
  readOnly: boolean;
  onMessage?: (studentId: string) => void;
  onInvite: () => void;
  onChanged: () => void;
}) {
  const { course } = state;
  const [now] = useState(() => Date.now());
  const [find, setFind] = useState("");
  /** Feedback given on the last piece waiting: counts up so the caught-up card plays again. */
  const [cleared, setCleared] = useState(0);
  const rows = useMemo(() => gradeRows(state, now), [state, now]);
  const unread = (sid: string) => (state.nudges ?? []).filter((n) => n.studentId === sid && n.from === "student" && !n.read).length;
  const started = (sid: string) => Object.values(state.progress[sid] ?? {}).some((p) => p.status !== "todo");
  const shown = rows.filter((r) => !find.trim() || r.st.name.toLowerCase().includes(find.trim().toLowerCase()));
  const picked = rows.find((r) => r.st.id === who);
  const view = picked ? "student" : who === "manage" || !course.students.length ? "manage" : who === "work" ? "work" : "class";
  const openWork = (sid: string, lessonId: string, mid: string) => { setLesson(lessonId); setSel({ sid, mid }); };
  // Where each card is, to open work from anywhere (the list, the overview, the Inbox).
  const lessonOf = useMemo(() => {
    const at = new Map<string, string>();
    for (const w of course.weeks) for (const l of w.lessons) for (const m of l.modules) at.set(m.id, l.id);
    return at;
  }, [course.weeks]);
  // When a piece of work was handed in (for "Handed in first", and to say how long ago).
  const handed = (sid: string, mid: string) => { const p = state.progress[sid]?.[mid]; return p?.handedAt ?? p?.updatedAt ?? 0; };
  const [order, setOrder] = useState<"handed" | "name">("handed");
  // The class list: students who handed in work waiting for you first (newest first), then everyone else; or A to Z.
  const listed = useMemo(() => {
    const latest = (r: GradeRow) => Math.max(0, ...r.toReview.map(({ m }) => handed(r.st.id, m.id)));
    const byName = (a: GradeRow, b: GradeRow) => a.st.name.localeCompare(b.st.name);
    return [...shown].sort(order === "name" ? byName : (a, b) => (b.waiting > 0 ? 1 : 0) - (a.waiting > 0 ? 1 : 0) || latest(b) - latest(a) || byName(a, b));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, order, state.progress]);
  /** Every piece of work waiting for you, in the order the list shows it. */
  const queue = listed.flatMap((r) => r.toReview.map(({ m, lessonId }) => ({ sid: r.st.id, mid: m.id, lessonId })));
  /** Open a piece of work in the page. */
  const openHere = (sid: string, mid: string) => {
    const l = lessonOf.get(mid);
    if (l) setLesson(l);
    setSel({ sid, mid });
    setWho("work");
  };
  /** After feedback: the next piece in the list (the one just done drops out), or nothing left. */
  const next = (done: { sid: string; mid: string }) => {
    const i = queue.findIndex((q) => q.sid === done.sid && q.mid === done.mid);
    const rest = [...queue.slice(i + 1), ...queue.slice(0, Math.max(0, i))].filter((q) => !(q.sid === done.sid && q.mid === done.mid));
    if (rest.length) openHere(rest[0].sid, rest[0].mid);
    // The last one: it's gathered into a card that turns over into the tick (no toast: the page says it).
    else { setSel(null); setCleared((n) => n + 1); }
  };
  // The tab opens on the newest work waiting for you; with none, on the whole class.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (who === "class" && !sel && queue.length && !classFirst) openHere(queue[0].sid, queue[0].mid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // On a phone the list sits above: picking someone brings their page into view.
  const detail = useRef<HTMLDivElement>(null);
  const pick = (w: string) => {
    setWho(w);
    setSel(null);
    if (typeof window !== "undefined" && window.innerWidth < 1024) requestAnimationFrame(() => detail.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const classroom = (drawerOnly: boolean, workOnly = false) => (
    <Classroom courseId={courseId} state={state} lesson={lesson} connectors={connectors} sel={sel} setSel={setSel} onMessage={onMessage} readOnly={readOnly}
      drawerOnly={drawerOnly} workOnly={workOnly} onOpen={(x) => openHere(x.sid, x.mid)} onNext={next} extraExports={[["Grades, whole course (CSV)", () => exportGrades(state, rows)]]} />
  );

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
      {/* The class list: whole class, then everyone, each with what needs you. */}
      <nav aria-label="Students" className="card p-2 lg:sticky lg:top-20">
        {course.students.length > 6 && (
          <div className="relative mb-1.5">
            <Icon name="search" size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
            <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a student" aria-label="Find a student" className="field h-8 py-0 pl-8 text-[13px]" />
          </div>
        )}
        <div className="max-h-[17rem] overflow-y-auto lg:max-h-[calc(100dvh-14rem)]">
          {course.students.length > 0 && (
            <Row on={view === "class"} onClick={() => pick("class")}>
              <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-ink text-white"><Icon name="users" size={12} /></span>
              <span className="min-w-0 flex-1 truncate font-medium">Whole class</span>
              <span className="mono">{course.students.some((s) => !s.demo) ? course.students.filter((s) => !s.demo).length : course.students.length}</span>
            </Row>
          )}
          {course.students.length > 1 && (
            <div className="flex items-center gap-1.5 px-2.5 pb-1 pt-2 text-[11.5px] text-ink-3">
              <span>Sort</span>
              <span className="relative">
                <select value={order} onChange={(e) => setOrder(e.target.value as "handed" | "name")} aria-label="Sort the class list" className="cursor-pointer appearance-none rounded-md bg-transparent py-0.5 pl-1 pr-5 text-[11.5px] text-ink-2 hover:bg-lane">
                  <option value="handed">Handed in first</option>
                  <option value="name">A to Z</option>
                </select>
                <Icon name="chevron" size={10} className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2" />
              </span>
            </div>
          )}
          {listed.map((r) => {
            const msgs = unread(r.st.id);
            return (
              <div key={r.st.id}>
              <Row on={who === r.st.id} onClick={() => pick(r.st.id)}>
                {/* A demo student's photo has a dashed yellow ring (the list stays narrow; their page says Demo). */}
                <span className={`flex-none rounded-full ${r.st.demo ? "outline outline-[1.5px] outline-offset-1 outline-dashed outline-[#d9a92a]" : ""}`} title={r.st.demo ? "Demo student" : undefined}><Avatar name={r.st.name} size={24} /></span>
                <span className="min-w-0 flex-1 truncate">{r.st.name}{r.st.demo && <span className="sr-only"> (demo student)</span>}</span>
                {msgs > 0 && <span title={`${msgs} new message${msgs === 1 ? "" : "s"}`} className="flex h-[18px] flex-none items-center gap-0.5 rounded-full bg-[#eef0fb] px-1.5 text-[10.5px] text-[#4b56a8]"><Icon name="message" size={10} />{msgs}</span>}
                {/* Invited but not in the class yet: that's all there is to say about them. */}
                {!joined(r.st) ? <span title="Invited, hasn’t joined yet" className="h-[18px] flex-none rounded-full bg-lane px-1.5 text-[10.5px] leading-[18px] text-ink-3">invited</span>
                  : !started(r.st.id) && <span title="Hasn’t started" className="h-[18px] flex-none rounded-full bg-lane px-1.5 text-[10.5px] leading-[18px] text-ink-3">new</span>}
              </Row>
              {/* The work they've handed in that's waiting for you: click to read it and give feedback. */}
              {r.toReview.length > 0 && (
                <div className="mb-1 ml-[2.1rem] space-y-px">
                  {[...r.toReview].sort((a, b) => handed(r.st.id, b.m.id) - handed(r.st.id, a.m.id)).map(({ m }) => {
                    const on = view === "work" && sel?.sid === r.st.id && sel?.mid === m.id;
                    return (
                      <button key={m.id} onClick={() => openHere(r.st.id, m.id)} aria-current={on || undefined} title={`${m.title} · handed in ${stamp(handed(r.st.id, m.id))}`}
                        className={`press flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] ${on ? "bg-[#eef0fb] text-ink shadow-[inset_0_0_0_1px_rgba(75,86,168,0.25)]" : "text-ink-2 hover:bg-lane hover:text-ink"}`}>
                        <span className="h-1.5 w-1.5 flex-none rounded-full bg-[#e5484d]" />
                        <span className="min-w-0 flex-1 truncate">{m.title || "Untitled card"}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              </div>
            );
          })}
          {find && !shown.length && <p className="px-2.5 py-2 text-[12.5px] text-ink-3">No one called that.</p>}
        </div>
        <div className="mt-1.5 border-t border-line pt-1.5">
          <Row on={view === "manage"} onClick={() => pick("manage")}>
            <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-lane text-ink-2"><Icon name="settings" size={12} /></span>
            <span className="min-w-0 flex-1 truncate" title="The class list, demo students and groups">Class list and groups</span>
          </Row>
          {!readOnly && (
            <button onClick={onInvite} className="press flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink-2 hover:bg-lane hover:text-ink">
              <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full border border-dashed border-line-strong"><Icon name="plus" size={11} /></span>Invite students
            </button>
          )}
        </div>
      </nav>

      <div ref={detail} key={view === "student" ? picked!.st.id : view} className="rise min-w-0 scroll-mt-20">
        {view === "work" && (sel ? classroom(false, true) : (
          <div key={cleared} className={`card px-6 py-16 ${cleared ? "gather-in" : ""}`}>
            <AllDone title="All caught up" sub="Nothing handed in is waiting for your feedback." />
          </div>
        ))}
        {view === "class" && (
          <div className="space-y-4">
            <LessonPicker state={state} lesson={lesson} onPick={(id) => { setLesson(id); setSel(null); }} />
            {classroom(false)}
          </div>
        )}
        {view === "student" && (
          <>
            <StudentCourse state={state} row={picked!} courseId={courseId} onOpen={openWork} onMessage={onMessage} now={now} readOnly={readOnly} onChanged={onChanged} />
            {classroom(true)}
          </>
        )}
        {view === "manage" && (
          <Settings part="students" course={course} readOnly={readOnly} onInvite={onInvite} onChanged={onChanged} nudges={state.nudges} onMessage={onMessage} />
        )}
      </div>
    </div>
  );
}

function Row({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-current={on || undefined}
      className={`press flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors ${on ? "bg-[#eef0fb] text-ink shadow-[inset_0_0_0_1px_rgba(75,86,168,0.25)]" : "text-ink hover:bg-lane"}`}>
      {children}
    </button>
  );
}

function LessonPicker({ state, lesson, onPick }: { state: CourseState; lesson: Lesson; onPick: (id: string) => void }) {
  const { course } = state;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[13px] text-ink-3">Lesson</span>
      <div className="relative">
        <select value={lesson.id} onChange={(e) => onPick(e.target.value)} aria-label="Choose a lesson" className="field h-8 appearance-none py-0 pr-8">
          {marked(course.weeks).map((w) => (
            <optgroup key={w.id} label={w.title}>
              {w.lessons.map((l) => <option key={l.id} value={l.id}>{l.title}{l.id === course.currentLessonId ? " (today)" : ""}</option>)}
            </optgroup>
          ))}
        </select>
        <Icon name="chevron" size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
      </div>
    </div>
  );
}

/** One student over the whole course: what's waiting for you, week by week, scores and your feedback. */
function StudentCourse({ state, row: r, courseId, onOpen, onMessage, now, readOnly, onChanged }: {
  state: CourseState; row: GradeRow; courseId: string; now: number; readOnly?: boolean; onChanged?: () => void;
  onOpen: (sid: string, lessonId: string, mid: string) => void;
  onMessage?: (studentId: string) => void;
}) {
  const { course } = state;
  const skills = course.skills ?? [];
  const levels = course.levels ?? [];
  const sid = r.st.id;
  const mine = state.progress[sid] ?? {};
  const tree = treeView(course.weeks, mine);
  const groups = groupingsOf(course).flatMap((gs) => gs.groups.filter((g) => g.studentIds.includes(sid)).map((g) => g.name));
  const cell = (n?: number) => (n ? levels.find((l) => l.n === n)?.name ?? String(n) : "");
  const sec = "mb-2 text-[11.5px] font-medium uppercase tracking-[0.07em] text-ink-3";

  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar name={r.st.name} size={40} />
        <div className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] sm:basis-0">
          <h2 className="flex items-center gap-2 text-[17px] font-semibold">{r.st.name}{r.st.demo && <span className="chip h-5 bg-[#fff2c7] text-[10.5px] font-medium text-[#7a5a00]">Demo</span>}</h2>
          <p className="text-[12.5px] text-ink-3">
            {(r.st.grade || r.gradePct !== undefined) && <span className="font-medium text-ink">Grade {r.st.grade || `${Math.round(r.gradePct! * 100)}%`}{!r.st.grade && r.weightTotal > 0 && r.weightIn < r.weightTotal ? <span className="font-normal text-ink-3"> (so far: {r.weightIn}% of the grade in)</span> : null} · </span>}{r.done} of {r.total} cards done{r.quizPct !== undefined ? ` · quizzes ${Math.round(r.quizPct * 100)}%` : ""}{r.quizWaiting ? ` · ${r.quizWaiting} quiz${r.quizWaiting === 1 ? "" : "zes"} waiting for you` : ""}{r.late ? ` · ${r.late} overdue` : ""}
            {groups.length ? ` · in ${groups.join(", ")}` : ""}
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <Link href={`/learn/${courseId}/${sid}?preview=1`} className="btn btn-ghost press h-8"><Icon name="eye" size={13} /> {r.st.demo ? "Try as them" : "Their view"}</Link>
          {/* A demo student starts the whole course over here (Student View's Start over is for this week only). */}
          {r.st.demo && !readOnly && (
            <button onClick={async () => {
              if (!(await ask({ title: `Start ${r.st.name} all over?`, body: "All their work in every week, their choices, and the feedback on it are cleared, as if they had just joined. This can’t be undone.", confirm: "Start all over", danger: true }))) return;
              const res = await op(courseId, { op: "endPreview", as: sid });
              if (!res.ok) return toast(String(res.error ?? "Couldn’t start over"), { icon: "x", tone: "bad" });
              onChanged?.();
              toast(`${r.st.name} starts the course all over`, { icon: "reset", tone: "plain" });
            }} className="btn btn-ghost press h-8"><Icon name="reset" size={13} /> Start all over</button>
          )}
          {onMessage && <button onClick={() => onMessage(sid)} className="btn btn-ghost press h-8"><Icon name="message" size={13} /> Message</button>}
        </div>
      </div>
      {course.certificate && (() => {
        const c = certificates(state, now).get(sid);
        if (!c) return null;
        const byWork = c.total > 0 && (c.done * 100) / c.total >= course.certificate.percent;
        return (
          <div className={`mt-4 flex flex-wrap items-center gap-2 rounded-xl px-3.5 py-2.5 text-[13px] ${c.earned ? "bg-ok/10 text-ok" : "bg-lane text-ink-2"}`}>
            <Icon name="graduation" size={15} />
            <span className="flex-1">{c.earned ? (c.given && !byWork ? "Certificate given by you" : "Certificate earned") : `Certificate at ${course.certificate.percent}% of their cards: ${c.total ? Math.round((c.done * 100) / c.total) : 0}% so far`}</span>
            {!readOnly && !byWork && (
              <button onClick={async () => { await op(courseId, { op: "giveCertificate", studentId: sid, on: !c.given }); onChanged?.(); toast(c.given ? `Took back ${r.st.name}’s certificate` : `Gave ${r.st.name} the certificate`, { icon: "graduation" }); }}
                className="btn btn-ghost press h-7 px-2.5 text-[12px]">{c.given ? "Take it back" : "Give it now"}</button>
            )}
          </div>
        );
      })()}

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-6">
          <OverallGrade courseId={courseId} sid={sid} name={r.st.name} set={r.st.grade} pct={r.gradePct} readOnly={readOnly} onChanged={onChanged} />
          {r.grades.length > 0 && (
            <section aria-label="Grades">
              <h3 className={sec}>Grades · {Math.round((r.gradePct ?? 0) * 100)}% overall{r.weightTotal > 0 && r.weightIn < r.weightTotal ? `, ${r.weightIn}% of ${r.weightTotal}% in so far` : ""}</h3>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {r.grades.map((g) => (
                  <li key={g.m.id}>
                    <button onClick={() => onOpen(sid, g.lessonId, g.m.id)} className="press flex w-full items-center gap-3 px-3 py-2 text-left text-[13px] hover:bg-lane">
                      <span className="min-w-0 flex-1 truncate">{g.m.title}<span className="ml-2 text-[11.5px] text-ink-3">{g.week}{g.m.grade?.weight ? ` · counts ${g.m.grade.weight}%` : ""}</span></span>
                      <span className="font-mono text-[13px] font-semibold">{g.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section>
            <h3 className={sec}>Waiting for your feedback{r.toReview.length ? ` · ${r.toReview.length}` : ""}</h3>
            {r.toReview.length ? (
              <ul className="space-y-1.5">
                {r.toReview.map(({ m, week, lessonId }) => {
                  // Code keeps its first lines in monospace; anything else is squeezed onto the line.
                  const out = mine[m.id]?.output ? previewOf(mine[m.id]!.output!) : null;
                  return (
                    <li key={m.id}>
                      <button onClick={() => onOpen(sid, lessonId, m.id)} className="press flex w-full items-start gap-3 rounded-xl border border-line bg-white px-3.5 py-2.5 text-left hover:border-line-strong">
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13.5px] font-medium">{m.title} <span className="font-normal text-ink-3">· {week.split(" · ")[0]}</span></span>
                          {out?.code ? <span className="mt-0.5 block truncate font-mono text-[12px] text-ink-2">{out.code}</span>
                            : out?.text ? <span className="mt-0.5 block truncate text-[12.5px] text-ink-2">{out.text}</span> : null}
                        </span>
                        <span className="mt-0.5 flex-none text-[12.5px] text-[#287670]">Review →</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="text-[13px] text-ink-3">Nothing waiting.</p>}
          </section>

          <section>
            <h3 className={sec}>Your feedback</h3>
            {r.reviews.length === 0 ? <p className="text-[13px] text-ink-3">No reviewed work yet.</p> : (
              <ul className="space-y-2.5">
                {r.reviews.map(({ m, week, r: rv }) => (
                  <li key={m.id} className="flex gap-3 text-[13px]">
                    <span className={`mt-0.5 flex-none ${rv.verdict === "revise" ? "text-warn" : "text-ok"}`}><Icon name={rv.verdict === "revise" ? "reset" : "check"} size={14} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{m.title}</span> <span className="text-ink-3">· {week.split(" · ")[0]} · {stamp(rv.at)}</span>
                      {rv.text && <span className="block text-ink-2">{rv.text}</span>}
                      {rv.levels && <span className="mt-1 flex flex-wrap gap-1">{Object.entries(rv.levels).map(([k, v]) => <span key={k} className="chip h-5 bg-lane text-[11px]">{skills.find((s) => s.id === k)?.name} · {cell(v)}</span>)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <details className="group">
            <summary className="cursor-pointer text-[13px] font-medium text-ink-2 hover:text-ink">Feedback received, and what they tried</summary>
            <div className="mt-3"><FeedbackInbox state={state} studentId={sid} readOnly /></div>
          </details>
        </div>

        <div className="space-y-6">
          <section>
            <h3 className={sec}>Week by week</h3>
            <div className="space-y-3">
              {marked(course.weeks).map((w) => {
                const lessons = w.lessons;
                if (!lessons.length) return null;
                return (
                  <div key={w.id}>
                    <div className="mb-1 text-[12px] text-ink-3">{w.title.split(" · ")[0]}</div>
                    <div className="flex flex-wrap gap-[3px]">
                      {lessons.flatMap((l, li) => [
                        ...(li ? [<span key={`gap-${l.id}`} className="w-1.5" />] : []),
                        ...visibleModules(l, sid, state.choices[sid], tree, course).map((m) => {
                          const p = mine[m.id];
                          const late = isLate(m, p, now, course.students.find((x) => x.id === sid)?.joinedAt);
                          const done = isFinished(m, p);
                          const doing = p && p.status !== "todo" && !done;
                          const waiting = r.toReview.some((x) => x.m.id === m.id);
                          return (
                            <button key={m.id} onClick={() => onOpen(sid, l.id, m.id)} title={`${l.title} · ${m.title}: ${waiting ? "waiting for your feedback" : late ? "overdue" : done ? "done" : doing ? "started" : "not started"}`}
                              aria-label={`${m.title}, ${waiting ? "waiting for your feedback" : late ? "overdue" : done ? "done" : doing ? "started" : "not started"}`}
                              className={`press h-5 w-5 rounded-[5px] transition-transform hover:scale-110 ${waiting ? "bg-[#287670]/70" : late ? "bg-bad/60" : done ? "bg-ok/30" : doing ? "bg-warn/35" : "bg-lane"}`} />
                          );
                        }),
                      ])}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-ink-3">
              <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[3px] bg-ok/30" />done</span>
              <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[3px] bg-warn/35" />started</span>
              <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[3px] bg-[#287670]/70" />for you</span>
              <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[3px] bg-bad/60" />overdue</span>
            </p>
          </section>

          {r.scored.length > 0 && (
            <section>
              <h3 className={sec}>Scores</h3>
              <ul className="space-y-1">
                {r.scored.map((x) => (
                  <li key={x.id} className={`flex items-center gap-2 text-[13px] ${"inside" in x && x.inside ? "pl-4 text-ink-3" : ""}`} title={"inside" in x && x.inside ? `Part of ${x.inside}: not counted again in the average` : undefined}>
                    <span className="min-w-0 flex-1 truncate">{"inside" in x && x.inside ? <>↳ {x.title} <span className="text-[11.5px]">· in {x.inside}</span></> : x.title}</span>
                    {x.tries && x.tries > 1 && <span className="text-[11.5px] text-ink-3">best of {x.tries}</span>}
                    <span className={`font-mono text-[12px] ${x.right / x.total < 0.6 ? "text-bad" : "text-ink-2"}`}>{x.right}/{x.total}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {skills.length > 0 && (
            <section>
              <h3 className={sec}>Skills · you and them</h3>
              <SkillRadar skills={skills} size={240} series={[
                { label: "Self", values: r.self, style: "fill", color: "#1b1b1a" },
                { label: "You", values: r.teacher, style: "dash", color: "#ae502f" },
              ]} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

/** The student's overall grade: worked out from their graded cards, or the one you set over it (such as "A-"). */
function OverallGrade({ courseId, sid, name, set, pct, readOnly, onChanged }: { courseId: string; sid: string; name: string; set?: string; pct?: number; readOnly?: boolean; onChanged?: () => void }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(set ?? "");
  const [busy, setBusy] = useState(false);
  const worked = pct === undefined ? undefined : `${Math.round(pct * 100)}%`;
  async function save(next: string) {
    setBusy(true);
    const r = await op<{ ok: boolean; error?: string }>(courseId, { op: "setGrade", studentId: sid, grade: next });
    setBusy(false);
    if (r.ok === false) return toast(r.error ?? "Couldn’t save the grade", { icon: "x", tone: "bad" });
    setEditing(false);
    onChanged?.();
    toast(next ? `${name}’s grade is ${next}` : `${name}’s grade is worked out from their cards again`, { icon: "check" });
  }
  return (
    <section aria-label="Overall grade" className="flex flex-wrap items-center gap-3 rounded-xl border border-line px-4 py-3">
      <span className="text-[11.5px] font-medium uppercase tracking-[0.07em] text-ink-3">Overall grade</span>
      {editing ? (
        <form className="flex flex-1 flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void save(v.trim()); }}>
          <input autoFocus value={v} onChange={(e) => setV(e.target.value)} maxLength={16} placeholder={worked ?? "A-, 92%…"} aria-label={`${name}’s overall grade`} className="field h-8 w-28 py-0 text-center font-mono" />
          <button type="submit" disabled={busy} className="btn btn-dark press h-8">Save</button>
          {set && <button type="button" disabled={busy} onClick={() => void save("")} className="btn btn-quiet press h-8 text-[12.5px]">Use the worked-out one{worked ? ` (${worked})` : ""}</button>}
          <button type="button" onClick={() => { setV(set ?? ""); setEditing(false); }} className="btn btn-quiet press h-8 text-[12.5px]">Cancel</button>
        </form>
      ) : (
        <>
          <span className="font-mono text-[20px] font-semibold">{set || worked || "–"}</span>
          <span className="flex-1 text-[12px] text-ink-3">{set ? `Set by you${worked ? ` · worked out: ${worked}` : ""}` : worked ? "Worked out from their graded cards" : "No graded cards yet"}</span>
          {!readOnly && <button onClick={() => { setV(set ?? ""); setEditing(true); }} className="btn btn-ghost press h-8 text-[12.5px]">{set ? "Change" : "Set a grade"}</button>}
        </>
      )}
    </section>
  );
}
