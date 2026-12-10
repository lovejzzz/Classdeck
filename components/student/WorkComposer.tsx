"use client";

import { useState } from "react";
import { op } from "@/lib/client";
import { toast } from "@/lib/toast";
import type { Attachment } from "@/lib/types";
import { MarkedMedia } from "../Marks";
import { GoogleWhoseContext } from "../cards/GoogleFrame";
import { Icon } from "../Icon";
import { AttachMenu } from "../AttachMenu";

/**
 * A student's takes on a card: record audio or video, upload a file, or add a link.
 * Each take keeps its own label, so two comparable attempts sit side by side.
 */
export function WorkComposer({
  courseId, studentId, moduleId, work, onChanged, hint, aiWatches, mine = [], zone,
}: {
  /** Files dropped anywhere on this element (the card) are added too. */
  zone?: HTMLElement | null;
  /** The student's recordings and files on other cards, newest first, to use again here. */
  mine?: { from: string; work: Attachment }[];
  courseId: string; studentId: string; moduleId: string; work: Attachment[]; onChanged: () => void; hint?: string;
  /** The card's AI watches videos: a video can ask it to look closely at gestures. */
  aiWatches?: boolean;
}) {
  const [picking, setPicking] = useState(false);
  async function add(a: Omit<Attachment, "id">) {
    const r = await op<{ ok: boolean; error?: string }>(courseId, { op: "addWork", studentId, moduleId, attachment: a });
    if (!r.ok) toast(r.error ?? "Couldn’t add that", { icon: "x", tone: "bad" });
    else toast(`Added ${a.name ?? "your work"}`, { icon: "upload" });
    onChanged();
  }

  return (
    <div>
      {work.length > 0 && (
        <div className="space-y-3">
          {work.map((w, i) => (
            <div key={w.id} className="pop" style={{ "--i": i } as React.CSSProperties}>
              <div className="mb-1.5 flex items-center gap-2">
                <input
                  defaultValue={w.name ?? ""}
                  onBlur={(e) => e.target.value !== (w.name ?? "") && op(courseId, { op: "renameWork", studentId, moduleId, workId: w.id, name: e.target.value }).then(onChanged)}
                  aria-label="Label for this take"
                  className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1 py-0.5 text-[12.5px] font-medium text-ink-2 hover:border-line focus:border-line-strong focus:bg-white focus:outline-none"
                />
                <button
                  onClick={async () => {
                    await op(courseId, { op: "removeWork", studentId, moduleId, workId: w.id });
                    onChanged();
                  }}
                  aria-label={`Remove ${w.name ?? "take"}`}
                  className="btn btn-quiet press h-7 w-7 justify-center px-0"
                >
                  <Icon name="trash" size={13} />
                </button>
              </div>
              <GoogleWhoseContext.Provider value="mine"><MarkedMedia a={w} /></GoogleWhoseContext.Provider>
            </div>
          ))}
        </div>
      )}

      <div className={work.length ? "mt-3" : ""}>
        <AttachMenu label={hint} onAdd={add} zone={zone} aiWatches={aiWatches} />
        {mine.length > 0 && (
          <div className="mt-2">
            <button onClick={() => setPicking((v) => !v)} aria-expanded={picking} className="btn btn-quiet press h-8 px-2 text-[12.5px]"><Icon name="layers" size={12} /> Use one from another card</button>
            {picking && (
              <ul className="pop mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-line bg-white p-1.5" aria-label="Your recordings and files">
                {mine.map(({ from, work: w }) => (
                  <li key={w.id}>
                    <button onClick={async () => { setPicking(false); await add({ kind: w.kind, url: w.url, name: w.name, size: w.size, transcript: w.transcript, duration: w.duration, fps: w.fps }); }}
                      className="press flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-lane">
                      <Icon name={w.kind === "audio" ? "mic" : w.kind} size={13} className="flex-none text-ink-3" />
                      <span className="min-w-0 flex-1 truncate">{w.name ?? "A file"}</span>
                      <span className="min-w-0 max-w-[45%] truncate text-[12px] text-ink-3">{from}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
