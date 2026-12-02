"use client";

import type { Module, Progress, Question } from "@/lib/types";
import { Avatar, Icon } from "../Icon";
import { MathText } from "../MathText";

type Who = { id: string; name: string };

/** Which options a student picked on a question (none if they haven't answered). */
function picked(a: unknown): number[] {
  return Array.isArray(a) ? (a.filter((x) => typeof x === "number") as number[]) : typeof a === "number" ? [a] : [];
}
const rightOf = (q: Question) => (q.kind === "multi" ? q.answerSet ?? [] : typeof q.answer === "number" ? [q.answer] : []);

/**
 * The class on one card, as faces: who chose which answer on each question (the right one ticked), who got an
 * answer right or not, or (a card with no questions) who has done it, is on it, or hasn't started. Click a face
 * to open that student's work.
 */
export function ClassPicture({ m, who, progress, sel, onPick }: {
  m: Module;
  /** Everyone who has this card. */
  who: Who[];
  progress: Record<string, Record<string, Progress | undefined> | undefined>;
  sel?: string;
  onPick: (sid: string) => void;
}) {
  const p = (sid: string) => progress[sid]?.[m.id];
  const faces = (list: Who[], dim = false) => (
    <div className="flex flex-wrap gap-1">
      {list.map((s) => (
        <button key={s.id} onClick={() => onPick(s.id)} title={s.name} aria-label={s.name} aria-pressed={sel === s.id}
          className={`press rounded-full ${sel === s.id ? "ring-2 ring-ink ring-offset-1" : ""} ${dim ? "opacity-45 hover:opacity-100" : ""}`}>
          <Avatar name={s.name} size={24} />
        </button>
      ))}
      {!list.length && <span className="text-[12px] text-ink-3">No one</span>}
    </div>
  );
  const row = (label: React.ReactNode, list: Who[], opts: { right?: boolean; dim?: boolean; k?: string | number } = {}) => (
    <div key={opts.k} className="grid gap-x-3 gap-y-1 py-1.5 sm:grid-cols-[minmax(8rem,14rem)_1fr] sm:items-center">
      <span className={`flex min-w-0 items-center gap-1.5 text-[13px] ${opts.right ? "font-medium text-ink" : opts.dim ? "text-ink-3" : "text-ink-2"}`}>
        <span className="w-3.5 flex-none text-ok">{opts.right && <Icon name="check" size={13} />}</span>
        <span className="min-w-0 truncate">{label}</span>
        <span className="mono flex-none text-[11.5px] text-ink-3">{list.length}</span>
      </span>
      {faces(list, opts.dim)}
    </div>
  );

  if (m.questions?.length) {
    return (
      <div className="space-y-4">
        {m.questions.map((q, i) => {
          const answered = who.filter((s) => p(s.id)?.answers?.[q.id] !== undefined);
          const none = who.filter((s) => p(s.id)?.answers?.[q.id] === undefined);
          const title = m.questions!.length > 1 && <p className="mb-1 text-[13px] font-medium"><span className="mono mr-2 text-ink-3">{String(i + 1).padStart(2, "0")}</span><MathText text={q.text.trim()} /></p>;
          // Choices: who picked each option.
          if ((!q.kind || q.kind === "choice" || q.kind === "multi") && q.options.length) {
            const right = rightOf(q);
            return (
              <div key={q.id}>
                {title}
                {q.options.map((o, oi) => row(<MathText text={o} />, answered.filter((s) => picked(p(s.id)?.answers?.[q.id]).includes(oi)), { right: right.includes(oi), k: oi }))}
                {none.length > 0 && row("Not answered yet", none, { dim: true })}
              </div>
            );
          }
          // Written or ordered answers: right, not right, and (open answers) still to check.
          const res = (s: Who) => p(s.id)?.results?.[q.id];
          return (
            <div key={q.id}>
              {title}
              {row("Right", answered.filter((s) => res(s) === true), { right: true })}
              {row("Not right", answered.filter((s) => res(s) === false))}
              {answered.some((s) => res(s) === undefined) && row("To check", answered.filter((s) => res(s) === undefined))}
              {none.length > 0 && row("Not answered yet", none, { dim: true })}
            </div>
          );
        })}
      </div>
    );
  }
  const status = (s: Who) => p(s.id)?.status ?? "todo";
  return (
    <div>
      {row("Done", who.filter((s) => status(s) === "done"), { right: true })}
      {row("On it", who.filter((s) => status(s) === "doing"))}
      {row("Not started", who.filter((s) => status(s) === "todo"), { dim: true })}
    </div>
  );
}
