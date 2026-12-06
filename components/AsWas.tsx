"use client";
// What a student had on a card before the teacher changed its kind or a question's form (lib/merge keeps it, Progress
// asWas): folded, to read. The student sees it on the card; the teacher, beside their work.
import type { Progress } from "@/lib/types";

export function AsWas({ list, teacher = false }: { list?: Progress["asWas"]; teacher?: boolean }) {
  if (!list?.length) return null;
  return (
    <>
      {list.map((x, i) => (
        <details key={i} className="mt-4 rounded-xl border border-line px-4 py-3">
          <summary className="cursor-pointer text-[13px] text-ink-2">
            {teacher ? "What they had before you changed this card" : "What you had before your teacher changed this card"} · {new Date(x.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
          </summary>
          <p className="mt-3 whitespace-pre-wrap text-[14px] leading-[1.7] text-ink-2">{x.text}</p>
        </details>
      ))}
    </>
  );
}
