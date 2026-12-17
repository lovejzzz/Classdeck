"use client";
// A Choices card's Work tab (not a sign-up): the class's answers, question by question. A quiz (several questions) says
// how each question went (right, and the most common wrong answer: for the teacher only); one question opens to
// everyone's answer to it, where open answers are marked and a short answer's spelling can be counted as right. A poll
// shows its votes, and who voted what unless it's anonymous (then not even the teacher sees that: only the counts).
import { callName } from "@/lib/callname";
import { useEffect, useState } from "react";
import type { AnswerValue, Course, Module, Progress, ProgressMap, Question } from "@/lib/types";
import { asked, isOpen, isVote, nearWord, norm, unchecked } from "@/lib/grading";
import { op } from "@/lib/client";
import { toast } from "@/lib/toast";
import { ask } from "../../Confirm";
import { download, toCsv } from "@/lib/download";
import { Avatar, Icon } from "../../Icon";
import { MathText } from "../../MathText";
import type { WorkProps } from "./types";

const peopleOf = (course: Course) => course.students.filter((s) => !s.demo || course.students.every((x) => x.demo));

/** An answer as words. */
function said(q: Question, v: AnswerValue | undefined): string {
  if (v === undefined || v === null) return "";
  if (typeof v === "number") return q.options[v] ?? String(v);
  if (Array.isArray(v)) return q.kind === "order" ? v.map(String).join(" → ") : v.map((x) => (typeof x === "number" ? q.options[x] ?? String(x) : String(x))).join(", ");
  return String(v);
}

/** A short answer that's wrong but only a spelling slip from an accepted one, not yet counted either way by the teacher. */
const closeSpelling = (q: Question, v: AnswerValue | undefined, right?: boolean) => q.kind === "short" && right === false && typeof v === "string" && !!nearWord(q, v);

/** An answer as its score goes: a short answer's first words and whether they're right (later ones aside: `later`). */
const scoredAnswer = (q: Question, x: Progress | undefined): { v: AnswerValue | undefined; r: boolean | undefined; later?: string } => {
  if (q.kind !== "short") return { v: x?.answers?.[q.id], r: x?.results?.[q.id] };
  const now = x?.answers?.[q.id], first = x?.firstSaid?.[q.id] ?? now;
  return { v: first, r: x?.first?.[q.id] ?? x?.results?.[q.id], later: typeof now === "string" && typeof first === "string" && norm(now) !== norm(first) ? now : undefined };
};

/** What waits for the teacher on a Choices card besides open answers: short answers a spelling slip away. */
export function choicesWaiting(course: Course, m: Module, progress: ProgressMap): number {
  if (m.signup) return 0;
  let n = 0;
  for (const s of peopleOf(course)) {
    const p = progress[s.id]?.[m.id];
    for (const q of asked(m)) { const a = scoredAnswer(q, p); if (!p?.counted?.[q.id] && closeSpelling(q, a.v, a.r)) n++; }
  }
  return n;
}

export function ChoicesWork(p: WorkProps) {
  const { m } = p;
  const qs = asked(m);
  const poll = !!m.poll || (qs.length > 0 && qs.every((q) => isVote(m, q)));
  if (!qs.length) return <p className="rounded-xl border border-line bg-white px-4 py-6 text-center text-[13px] text-ink-3">This card has no question yet.</p>;
  return poll ? <PollWork {...p} /> : <QuizWork {...p} />;
}

/** Changes to the card's own settings: through the editor when it's given, else saved on its lesson. */
async function saveCard(p: WorkProps, patch: Partial<Module>) {
  // A poll's privacy and when its results show: at once (not held for Deal).
  if (p.m.poll && Object.keys(patch).every((k) => k === "anonymous" || k === "showResults")) {
    const r = await op<{ ok?: boolean; error?: string }>(p.course.id, { op: "pollSettings", moduleId: p.m.id, ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v ?? null])) });
    if (r.ok === false) toast(r.error ?? "Couldn’t save that", { icon: "x", tone: "plain" });
    return p.onChanged();
  }
  if (p.onCard) return p.onCard(patch);
  const lesson = p.course.weeks.flatMap((w) => w.lessons).find((l) => l.modules.some((x) => x.id === p.m.id));
  if (!lesson) return;
  const r = await op<{ ok?: boolean; error?: string }>(p.course.id, { op: "saveLesson", lesson: { ...lesson, modules: lesson.modules.map((x) => (x.id === p.m.id ? { ...x, ...patch } : x)) } });
  if (r.ok === false) toast(r.error ?? "Couldn’t save that", { icon: "x", tone: "plain" });
  p.onChanged();
}

// ——— A poll ———

function PollWork(p: WorkProps) {
  const { course, m, state, readOnly } = p;
  const progress = state.progress;
  const people = peopleOf(course);
  const votes = asked(m).filter((q) => isVote(m, q));
  const anon = !!m.anonymous;
  // An anonymous poll's counts come from the server (who voted what never does): from the course as given, or asked for.
  const [fetched, setFetched] = useState<Record<string, number[]> | undefined>();
  const given = state.pollTallies?.[m.id];
  useEffect(() => {
    if (!anon || given) return;
    let live = true;
    void fetch(`/api/course/${course.id}`).then((r) => r.json()).then((x: { pollTallies?: Record<string, Record<string, number[]>> }) => { if (live) setFetched(x.pollTallies?.[m.id]); }).catch(() => {});
    return () => { live = false; };
  }, [anon, given, course.id, m.id, progress]);
  const tallies = given ?? fetched;
  const voted = people.filter((s) => progress[s.id]?.[m.id]?.status === "done" || votes.some((q) => progress[s.id]?.[m.id]?.answers?.[q.id] !== undefined));
  const not = people.filter((s) => !voted.includes(s));
  const seg = (on: boolean) => `press rounded-[7px] px-2.5 py-1 text-[12.5px] ${on ? "bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,.08)]" : "text-ink-2"}`;
  const setAnon = async (v: boolean) => {
    if (v === anon) return;
    // (Its choices deal cards: they still go out, and the teacher sees only how many got each.)
    const deals = votes.some((q) => (q.next ?? []).some((x) => (Array.isArray(x) ? x.length : !!x)));
    if (v && !(await ask({ title: "Make this poll anonymous?", body: `No one sees who voted what, you included: only how many picked each choice. Votes already in are hidden too.${deals ? " The cards its choices open still go out; you’ll see how many students got each, not who." : ""} Once someone votes, it can’t be turned back.`, confirm: "Make it anonymous" }))) return;
    void saveCard(p, { anonymous: v || undefined });
  };
  const csv = () => download(`${m.title}.csv`, toCsv(anon
    ? [["Question", "Choice", "Votes"], ...votes.flatMap((q) => q.options.map((o, i) => [q.text, o, (tallies?.[q.id] ?? [])[i] ?? 0]))]
    : [["Student", ...votes.map((q) => q.text)], ...people.map((s) => [s.name, ...votes.map((q) => said(q, progress[s.id]?.[m.id]?.answers?.[q.id]))])]), "text/csv");
  return (
    <section className="rounded-2xl border border-line bg-white" aria-label="Votes">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2.5">
        <span className="flex-1 whitespace-nowrap text-[12.5px] text-ink-3">{voted.length} of {people.length} voted</span>
        {!readOnly && (
          <>
            <span className="text-[12px] text-ink-3">Names</span>
            <span className="inline-flex rounded-[9px] bg-lane p-0.5" role="group" aria-label="Names">
              {/* (Once anyone has voted anonymously, it stays anonymous: they were told no one would see.) */}
              <button onClick={() => void setAnon(false)} aria-pressed={!anon} disabled={anon && voted.length > 0} title={anon && voted.length > 0 ? "Students have voted anonymously, so it stays anonymous" : undefined} className={`${seg(!anon)} disabled:cursor-not-allowed disabled:opacity-40`}>Show who</button>
              <button onClick={() => void setAnon(true)} aria-pressed={anon} className={seg(anon)}>Anonymous</button>
            </span>
            <span className="text-[12px] text-ink-3">Students see results</span>
            <span className="inline-flex rounded-[9px] bg-lane p-0.5" role="group" aria-label="When students see the results">
              {([[undefined, "After voting"], ["due", "After the due date"], ["never", "Never"]] as const).map(([k, t]) => (
                <button key={t} onClick={() => { if (k === "due" && !m.due) toast("This card has no due date yet: set one in Access first", { icon: "calendar", tone: "plain" }); else void saveCard(p, { showResults: k }); }} aria-pressed={m.showResults === k} className={seg(m.showResults === k)}>{t}</button>
              ))}
            </span>
          </>
        )}
        <button onClick={csv} className="btn btn-ghost press h-8 px-3 text-[12.5px]"><Icon name="download" size={13} /> Export CSV</button>
      </div>
      <div className="space-y-4 px-4 py-3.5">
        {votes.map((q) => {
          const counts = anon ? tallies?.[q.id] ?? q.options.map(() => 0) : q.options.map((_, i) => people.filter((s) => { const v = progress[s.id]?.[m.id]?.answers?.[q.id]; return Array.isArray(v) ? (v as number[]).includes(i) : v === i; }).length);
          const all = Math.max(1, counts.reduce((a, b) => a + b, 0));
          return (
            <div key={q.id}>
              <p className="mb-2 text-[13.5px] font-medium"><MathText text={q.text || m.title} /></p>
              {q.options.map((o, i) => {
                const who = anon ? [] : people.filter((s) => { const v = progress[s.id]?.[m.id]?.answers?.[q.id]; return Array.isArray(v) ? (v as number[]).includes(i) : v === i; });
                return (
                  <div key={i} className="mb-2">
                    <div className="flex items-center gap-3 text-[13px]">
                      <span className="w-36 flex-none truncate"><MathText text={o} /></span>
                      <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-lane"><span className="block h-full rounded-full bg-[#4b56a8] transition-[width] duration-500" style={{ width: `${(100 * (counts[i] ?? 0)) / all}%` }} /></span>
                      <span className="mono w-6 text-right">{counts[i] ?? 0}</span>
                    </div>
                    {who.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1 pl-[9.75rem]">
                        {who.map((s) => <button key={s.id} onClick={() => p.onPick(s.id)} className="press inline-flex items-center gap-1 rounded-full bg-lane py-0.5 pl-0.5 pr-2 text-[11.5px] text-ink-2 hover:bg-line"><Avatar name={s.name} size={16} />{callName(s.name, people)}</button>)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
        <p className="text-[12.5px] text-ink-3">
          {not.length ? <>Not voted: {not.map((s) => callName(s.name, people)).join(", ")}</> : "Everyone has voted."}
          {anon && <> · Anonymous: only the counts, for you too.</>}
          {m.showResults === "due" ? ` · Students see the results after ${m.due ?? "the due date"}.` : m.showResults === "never" ? " · Students don’t see the results." : " · Students see the counts (never names) once they’ve voted."}
        </p>
      </div>
    </section>
  );
}

// ——— A quiz, or a single question with right answers ———

function QuizWork(p: WorkProps) {
  const { course, m, state, readOnly } = p;
  const progress = state.progress;
  const people = peopleOf(course);
  const qs = asked(m);
  const [open, setOpen] = useState<string | null>(qs.length === 1 ? qs[0].id : null);
  const [busy, setBusy] = useState<string | null>(null);
  const handed = people.filter((s) => { const x = progress[s.id]?.[m.id]; return x?.status === "done" || qs.some((q) => x?.answers?.[q.id] !== undefined); });
  const toCheck = people.reduce((n, s) => n + (progress[s.id]?.[m.id] ? unchecked(m, progress[s.id]![m.id]).length : 0), 0);
  // Each student's share right, of what's been marked (an open answer not checked yet counts neither way).
  // (As the score goes: a short answer by its first words, so a counted one is right here too.)
  const shares = handed.map((s) => { const x = progress[s.id]?.[m.id]; const marked = qs.filter((q) => scoredAnswer(q, x).r !== undefined && !isVote(m, q)); return marked.length ? marked.filter((q) => scoredAnswer(q, x).r).length / marked.length : undefined; }).filter((x): x is number => x !== undefined);
  const avg = shares.length ? Math.round((100 * shares.reduce((a, b) => a + b, 0)) / shares.length) : undefined;

  async function mark(sid: string, q: Question, right: boolean | null) {
    setBusy(`${sid}:${q.id}`);
    const r = await op<{ ok?: boolean; error?: string }>(course.id, { op: "checkAnswer", studentId: sid, moduleId: m.id, qid: q.id, right, ...(isOpen(q) ? { seen: JSON.stringify(progress[sid]?.[m.id]?.answers?.[q.id]) } : {}) });
    if (r.ok === false) toast(r.error ?? "Couldn’t mark that", { icon: "x", tone: "plain" });
    await p.onChanged();
    setBusy(null);
  }
  /** Count a short answer as right: this student; the second time on this question, the teacher is asked about everyone. */
  async function count(sid: string, q: Question) {
    // (The words the score goes by: the first.)
    const text = String(scoredAnswer(q, progress[sid]?.[m.id]).v ?? "");
    const before = people.some((s) => s.id !== sid && progress[s.id]?.[m.id]?.counted?.[q.id]);
    const who = course.students.find((s) => s.id === sid), name = who ? callName(who.name, course.students) : "this student";
    if (before && (await ask({ title: `Count “${text}” as right for everyone?`, body: "It joins the accepted answers: everyone who wrote it is marked right now (and told), and so is anyone who writes it later.", confirm: "Count it for everyone", cancel: `Only ${name}` }))) {
      setBusy(`${sid}:${q.id}`);
      const r = await op<{ ok?: boolean; error?: string; marked?: number }>(course.id, { op: "acceptAnswer", moduleId: m.id, qid: q.id, text });
      if (r.ok === false) toast(r.error ?? "Couldn’t accept it", { icon: "x", tone: "plain" });
      else toast(`“${text}” is accepted now${r.marked ? `: ${r.marked} marked right` : ""}`, { icon: "check" });
      await p.onChanged();
      setBusy(null);
      return;
    }
    await mark(sid, q, true);
    toast(`Counted as right for ${name}. They’ll see it.`, { icon: "check" });
  }

  const csv = () => download(`${m.title}.csv`, toCsv([["Student", ...qs.flatMap((q, i) => [`Q${i + 1} ${q.text}`, `Q${i + 1} right`])], ...people.map((s) => {
    const x = progress[s.id]?.[m.id];
    return [s.name, ...qs.flatMap((q) => { const a = scoredAnswer(q, x); return [said(q, a.v), a.r === undefined ? "" : a.r ? "yes" : "no"]; })];
  })]), "text/csv");

  return (
    <section className="rounded-2xl border border-line bg-white" aria-label="Answers">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <span className="flex-1 text-[12.5px] text-ink-3">{handed.length} of {people.length} answered{avg !== undefined ? ` · average ${avg}%` : ""}{toCheck ? ` · ${toCheck} open answer${toCheck === 1 ? "" : "s"} to check` : ""}</span>
        <button onClick={csv} className="btn btn-ghost press h-8 px-3 text-[12.5px]"><Icon name="download" size={13} /> Export CSV</button>
      </div>
      {qs.length > 1 && (
        <div className="grid grid-cols-[1.5rem_minmax(0,1fr)_9rem_11rem] gap-3 px-4 pt-2.5 text-[11px] font-medium tracking-[0.05em] text-ink-3">
          <span /><span>QUESTION</span><span>RIGHT</span><span>MOST COMMON WRONG</span>
        </div>
      )}
      <ul>
        {qs.map((q, i) => {
          const rows = people.map((s) => ({ s, ...scoredAnswer(q, progress[s.id]?.[m.id]), counted: !!progress[s.id]?.[m.id]?.counted?.[q.id] })).filter((x) => x.v !== undefined);
          const right = rows.filter((x) => x.r === true).length, waiting = rows.filter((x) => x.r === undefined && isOpen(q)).length;
          const wrongs = new Map<string, number>();
          for (const x of rows) if (x.r === false) { const k = q.kind === "short" ? norm(String(x.v)) : said(q, x.v); if (k) wrongs.set(k, (wrongs.get(k) ?? 0) + 1); }
          const top = [...wrongs.entries()].sort((a, b) => b[1] - a[1])[0];
          // (Of the answers marked: an open one waiting for you isn't counted yet.)
          const marked = rows.filter((x) => x.r !== undefined).length;
          const pct = marked ? (100 * right) / marked : 0;
          const isOpenQ = open === q.id;
          return (
            <li key={q.id} className="border-t border-line first:border-t-0">
              <button onClick={() => setOpen(isOpenQ ? null : q.id)} aria-expanded={isOpenQ}
                className="press grid w-full grid-cols-[1.5rem_minmax(0,1fr)_9rem_11rem] items-center gap-3 px-4 py-2.5 text-left text-[13px] hover:bg-lane/50">
                <span className="mono text-ink-3">{String(i + 1).padStart(2, "0")}</span>
                <span className="min-w-0 truncate"><MathText text={q.text || m.title} />{waiting > 0 && <span className="ml-2 rounded-md bg-[#eef0fb] px-1.5 text-[11px] text-[#4b56a8]">{waiting} to check</span>}</span>
                <span className="flex items-center gap-2">
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-lane"><span className={`block h-full rounded-full ${pct >= 50 ? "bg-ok" : "bg-bad"}`} style={{ width: `${pct}%` }} /></span>
                  <span className="mono text-[12px]">{right}/{marked}</span>
                </span>
                <span className="truncate text-[12px] text-ink-2">{top ? `${top[0]} (${top[1]})` : waiting ? `${waiting} still to check` : "—"}</span>
              </button>
              {isOpenQ && (
                <div className="rise border-t border-line bg-[#fcfcfa] px-4 py-2">
                  <p className="pb-1 text-[11px] font-medium tracking-[0.05em] text-ink-3">EVERYONE’S ANSWER{q.kind === "short" && q.accept?.length ? <span className="ml-2 font-normal normal-case tracking-normal">Accepted: {q.accept.join(", ")}</span> : null}</p>
                  {people.map((s) => {
                    const x = progress[s.id]?.[m.id], { v, r, later } = scoredAnswer(q, x);
                    const close = closeSpelling(q, v, r) && !x?.counted?.[q.id];
                    const key = `${s.id}:${q.id}`;
                    return (
                      <div key={s.id} className={`flex gap-2.5 border-b border-line/70 py-1.5 text-[13px] last:border-0 ${isOpen(q) ? "items-start" : "items-center"}`}>
                        <button onClick={() => p.onPick(s.id)} className="press flex w-36 flex-none items-center gap-2 truncate text-left hover:underline"><Avatar name={s.name} size={20} />{s.name}</button>
                        {/* (An open answer is read whole before it's marked; a short one fits a line.) */}
                        <span className={`min-w-0 flex-1 text-ink-2 ${isOpen(q) ? "whitespace-pre-wrap break-words" : "truncate"}`}>{v === undefined ? <span className="text-ink-3">{x?.status === "done" ? "skipped" : "not answered"}</span> : <>“{said(q, v)}”{later !== undefined && <span className="ml-2 text-[12px] text-ink-3">later: {later}</span>}</>}</span>
                        {v !== undefined && (isOpen(q) ? (
                          <span className="flex gap-1">
                            {([[true, "check", "Right"], [false, "x", "Not right"]] as const).map(([val, icon, label]) => (
                              <button key={label} disabled={readOnly || busy === key} onClick={() => void mark(s.id, q, r === val ? null : val)} aria-pressed={r === val} aria-label={`${label}: ${s.name}`}
                                className={`press flex h-7 w-8 items-center justify-center rounded-lg border ${r === val ? (val ? "border-ok bg-ok/10 text-ok" : "border-bad bg-bad/10 text-bad") : "border-line-strong text-ink-3 hover:text-ink"}`}><Icon name={icon} size={13} /></button>
                            ))}
                          </span>
                        ) : (
                          <span className="flex items-center gap-2">
                            {r === true ? <span className="text-[12px] text-ok">✓ Right{x?.counted?.[q.id] ? " (counted)" : ""}</span> : close ? <span className="text-[12px] text-warn">≈ Close spelling</span> : <span className="text-[12px] text-bad">✗ Wrong</span>}
                            {q.kind === "short" && !readOnly && (r !== true
                              ? <button disabled={busy === key} onClick={() => void count(s.id, q)} className="btn btn-ghost press h-7 px-2.5 text-[12px]">Count as right</button>
                              : x?.counted?.[q.id] && <button disabled={busy === key} onClick={() => void mark(s.id, q, null)} className="btn btn-quiet press h-7 px-2 text-[12px]">Undo</button>)}
                          </span>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
