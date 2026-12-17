"use client";

import { useState } from "react";
import { op } from "@/lib/client";
import { answerText, isFree, isOpen, isVote } from "@/lib/grading";
import { toast } from "@/lib/toast";
import type { Module, Progress } from "@/lib/types";
import { Icon } from "../Icon";
import { MathText } from "../MathText";
import { FileLink } from "../student/FileAnswer";

/** A student's answers on a Choices card. An open one waits for the teacher: right, or not. */
export function AnswersList({ courseId, studentId, m, p, readOnly, onChanged }: { courseId: string; studentId: string; m: Module; p?: Progress; readOnly?: boolean; onChanged: () => unknown }) {
  // What was just pressed shows at once.
  const [now, setNow] = useState<Record<string, boolean | null>>({});
  async function check(qid: string, right: boolean | null) {
    setNow((x) => ({ ...x, [qid]: right }));
    // (With the answer as read here: if they've changed it since, the server says so instead of marking the new one.)
    const r = await op<{ ok?: boolean; error?: string }>(courseId, { op: "checkAnswer", studentId, moduleId: m.id, qid, right, seen: JSON.stringify(p?.answers?.[qid] ?? null) });
    if (r.ok === false) toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" });
    await onChanged();
    setNow((x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== qid)));
  }
  return (
    <ul className="mt-3 space-y-2 text-[13px]">
      {(m.questions ?? []).map((q, i) => {
        const a = p?.answers?.[q.id], saved = p?.results?.[q.id], ok = q.id in now ? now[q.id] ?? undefined : saved;
        if (isOpen(q) && !q.collect) return (
          <li key={q.id} data-open={q.id} className="rounded-xl border border-line bg-white p-3">
            <div className="flex items-start gap-2">
              <span className="mono w-5 pt-px">{String(i + 1).padStart(2, "0")}</span>
              <span className="min-w-0 flex-1 font-medium"><MathText text={q.text.trim() || m.title} /></span>
              {a !== undefined && (readOnly ? ok !== undefined && <span className={ok ? "text-ok" : "text-bad"}><Icon name={ok ? "check" : "x"} size={14} strokeWidth={2.2} /></span> : (
                <span role="group" aria-label={`Question ${i + 1}: right or not`} className="flex flex-none gap-1">
                  {([[true, "check", "Right"], [false, "x", "Not right"]] as const).map(([v, icon, label]) => (
                    <button key={label} onClick={() => void check(q.id, ok === v ? null : v)} aria-pressed={ok === v} aria-label={label} title={label}
                      className={`press grid h-8 w-9 place-items-center rounded-lg border transition-colors ${ok === v ? (v ? "border-ok bg-ok text-white" : "border-bad bg-bad text-white") : "border-line bg-white text-ink-3 hover:border-line-strong hover:text-ink"}`}><Icon name={icon} size={14} strokeWidth={2.2} /></button>
                  ))}
                </span>
              ))}
            </div>
            <div className="mt-2 pl-7">
              {a === undefined ? <span className="text-ink-3">{String(p?.drafts?.[q.id] ?? "").trim() ? "Writing, not handed in yet" : "No answer"}</span>
                : <p className="whitespace-pre-wrap break-words rounded-lg bg-lane px-3 py-2 leading-relaxed">{String(a)}</p>}
            </div>
          </li>
        );
        return (
          <li key={q.id} className="flex items-center gap-2">
            <span className="mono w-5">{String(i + 1).padStart(2, "0")}</span>
            <span className="flex-1"><MathText text={(q.grid ? `${q.grid}: ` : "") + (q.text.trim() || m.title)} /></span>
            {a === undefined ? <span className="text-ink-3">{q.optional ? "Left out" : "No answer"}</span> : q.input === "file" ? <span className="text-ink-2"><FileLink value={String(a)} /></span> : isVote(m, q) || isFree(m, q) ? <span className="text-ink-2">{answerText(q, a)}</span> : (
              <span className={`flex items-center gap-1 ${saved ? "text-ok" : "text-bad"}`}><Icon name={saved ? "check" : "x"} size={13} strokeWidth={2.2} />{answerText(q, a)}{saved && p?.first?.[q.id] === false && <span className="text-[11.5px] text-ink-3" title="The score counts the first answer, which wasn’t right">&nbsp;· not on the first try</span>}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
