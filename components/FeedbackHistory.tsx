"use client";
import { InlineText } from "@/components/RichText";

import { stamp } from "@/lib/time";
import { useState } from "react";
import { op } from "@/lib/client";
import { toast } from "@/lib/toast";
import { ask } from "./Confirm";
import { Icon } from "./Icon";
import { MediaView } from "./cards/Media";
import { wordDiff } from "@/lib/diff";
import { plainText } from "@/lib/markdown";
import type { Review } from "@/lib/types";

const day = (at: number) => stamp(at);

/**
 * Unchanged writing between changes, cut down to a few words on each side of a change (the rest is “…”), so a small
 * change in a long piece is easy to find. Blank lines between paragraphs are kept to one line break.
 */
function around(t: string, before: boolean, after: boolean): string {
  const s = t.replace(/\n\s*\n+/g, "\n");
  const words = s.split(/(?<=\s)/);
  const keep = 8;
  if (words.length <= keep * 2 + 2) return s;
  const head = before ? words.slice(0, keep).join("") : "";
  const tail = after ? words.slice(-keep).join("") : "";
  return `${head}${head || tail ? " … " : "…"}${tail}`;
}

/** The work now, against the version the last feedback was about: words added and taken out. */
export function ChangedSince({ review, now }: { review: Review; now: string }) {
  if (review.on === undefined || review.on === now) return null;
  // (As words, the way they read: not the formatting's * and _.)
  const parts = wordDiff(plainText(review.on), plainText(now));
  return (
    <div className="mt-3 rounded-lg border border-line px-3.5 py-3" aria-label="Changed since your feedback">
      <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink-2">
        <Icon name="reset" size={12} /> Changed since your feedback on {day(review.at)}
      </div>
      {review.text && <p className="mt-1 text-[12.5px] text-ink-3">You said: “{review.text}”</p>}
      {parts ? (
        <p className="mt-2 whitespace-pre-wrap text-[13.5px] leading-relaxed">
          {parts.map((p, i) => (p.k === "same" ? <span key={i}>{around(p.t, i > 0, i < parts.length - 1)}</span>
            : p.k === "add" ? <ins key={i} className="rounded-[3px] bg-ok/15 text-ink no-underline">{p.t}</ins>
            : <del key={i} className="rounded-[3px] bg-bad/10 text-ink-3">{p.t}</del>))}
        </p>
      ) : <p className="mt-2 text-[12.5px] text-ink-3">It’s too long to show word by word.</p>}
    </div>
  );
}

/** Feedback from earlier rounds, folded: what was asked, and when. With `edit` (the teacher), press one to change or delete it. */
export function EarlierFeedback({ earlier, teacher = false, edit }: { earlier?: Review[]; teacher?: boolean; edit?: { courseId: string; studentId: string; moduleId: string } }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!earlier?.length) return null;
  return (
    <details className="mt-3 rounded-lg border border-line bg-white px-3.5 py-2 text-[13px]">
      <summary className="cursor-pointer text-[12.5px] font-medium text-ink-2">Earlier feedback ({earlier.length})</summary>
      <ol className="mt-2 space-y-2.5">
        {earlier.map((r) => {
          const body = (
            <>
              <span className="block text-[11.5px] text-ink-3">{r.verdict === "revise" ? (teacher ? "You asked for a revision" : "Asked for a revision") : "Feedback"} · {day(r.at)}</span>
              {r.text && <span className="block whitespace-pre-wrap leading-snug"><InlineText text={r.text} /></span>}
            </>
          );
          return (
            <li key={r.at} className="border-l-2 pl-2.5" style={{ borderColor: r.verdict === "revise" ? "var(--color-warn)" : "var(--color-ok)" }}>
              {edit && open === r.at ? <EditEarlier r={r} edit={edit} onClose={() => setOpen(null)} />
                : edit ? <button type="button" onClick={() => setOpen(r.at)} title="Edit or delete" className="group -mx-1.5 flex w-[calc(100%+0.75rem)] items-start gap-2 rounded-md px-1.5 py-0.5 text-left hover:bg-lane">
                  <span className="min-w-0 flex-1">{body}</span><Icon name="pencil" size={12} className="mt-1 flex-none text-ink-3 group-hover:text-ink" />
                </button>
                : body}
              {r.attachments?.map((a) => <div key={a.id} className="mt-1.5"><MediaView a={a} /></div>)}
            </li>
          );
        })}
      </ol>
    </details>
  );
}

function EditEarlier({ r, edit, onClose }: { r: Review; edit: { courseId: string; studentId: string; moduleId: string }; onClose: () => void }) {
  const [text, setText] = useState(r.text);
  const [busy, setBusy] = useState(false);
  async function save(remove: boolean) {
    if (remove && !(await ask({ title: "Delete this feedback?", body: "The student won’t see it any more.", confirm: "Delete", danger: true }))) return;
    setBusy(true);
    const res = await op<{ ok?: boolean; error?: string }>(edit.courseId, { op: "editEarlier", studentId: edit.studentId, moduleId: edit.moduleId, at: r.at, ...(remove ? { remove: true } : { text }) });
    setBusy(false);
    if (res.ok === false) return toast(res.error ?? "That didn’t save", { icon: "x", tone: "bad" });
    toast(remove ? "Feedback deleted" : "Feedback changed", { icon: remove ? "trash" : "check" });
    onClose();
  }
  return (
    <div className="py-0.5">
      <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={5000} aria-label="Earlier feedback" className="field !min-h-[6rem] w-full text-[13px] leading-snug"
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); onClose(); } }} />
      <div className="mt-1.5 flex items-center gap-1.5">
        <button type="button" onClick={() => save(true)} disabled={busy} className="btn btn-quiet press h-7 px-2 text-[12px] hover:!text-bad"><Icon name="trash" size={12} /> Delete</button>
        <span className="flex-1" />
        <button type="button" onClick={onClose} className="btn btn-quiet press h-7 px-2 text-[12px]">Cancel</button>
        <button type="button" onClick={() => save(false)} disabled={busy || (!text.trim() && !r.attachments?.length) || text === r.text} className="btn btn-dark press h-7 px-2.5 text-[12px]">Save</button>
      </div>
    </div>
  );
}
