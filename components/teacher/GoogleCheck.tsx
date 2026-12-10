"use client";
// Under a Google file on a card, in its editor. Two quiet things: one line when the file isn't shared as Anyone with the link
// (only people with access can open it: the teacher, signed in, sees it fine; we can't tell whether their students have
// access), with Share it to open it in Google; and for a sheet or a document, whether each student fills in their own copy.
// Back on this page (from Google, say), it's read again by itself, and what it finds is kept on the link (shown to students
// as Shared, or not, for a view-only sheet). Shared as Anyone with the link: no line at all.
import { useEffect, useState } from "react";
import { googleEmbed } from "@/lib/media";
import type { Attachment } from "@/lib/types";

type Access = NonNullable<Attachment["access"]> | "open" | "unknown";

/** Calls `run` when the person comes back to this page (from another tab, or another app), while `on`. */
export function useOnReturn(on: boolean, run: () => void) {
  useEffect(() => {
    if (!on) return;
    let last = 0;
    const back = () => { if (document.visibilityState === "visible" && Date.now() - last > 2000) { last = Date.now(); run(); } };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => { window.removeEventListener("focus", back); document.removeEventListener("visibilitychange", back); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
}

export function GoogleCheck({ x, onEach, onAccess }: { x: Attachment; onEach: (on: boolean) => void; onAccess: (a: Attachment["access"]) => void }) {
  const g = googleEmbed(x.url);
  const [access, setAccess] = useState<Access | null>(null);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true;
    fetch(`/api/google-check?url=${encodeURIComponent(x.url)}${again ? "&again=1" : ""}`).then((r) => r.json()).catch(() => null)
      .then((j) => {
        if (!live) return;
        const a: Access = j?.ok ? j.access : "unknown";
        setAccess(a);
        // Asked to check again: what it found goes on the link (only then: opening a card changes nothing on it).
        if (again && (a === "edit" || a === "view" || a === "signin") && a !== x.access) onAccess(a);
      });
    return () => { live = false; };
    // (onAccess and x.access are read when the answer comes; checking again is what starts it.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [x.url, again]);
  // While it's shut: coming back to this page (from Google's sharing settings) reads it again.
  useOnReturn(access === "signin", () => setAgain((n) => n + 1));
  if (!g) return null;
  const copy = !!g.copy && (g.kind === "doc" || (g.kind === "sheet" && g.editable));
  // Their own copies are theirs to share: the template only needs to open for "Make my copy".
  const shut = access === "signin";
  if (!shut && !copy) return null;
  return (
    <div className="mt-1.5 space-y-1 pl-[66px] text-[12.5px]">
      {shut && (
        <p className="flex items-center gap-1.5 text-warn">
          <span className="h-1.5 w-1.5 flex-none rounded-full bg-warn" />
          <span className="min-w-0 flex-1 truncate">Only people with access can open it</span>
          <a href={x.url} target="_blank" rel="noreferrer" title="Opens it in Google: Share → General access → Anyone with the link" className="flex-none text-ink-2 underline-offset-2 hover:text-ink hover:underline">Share it</a>
        </p>
      )}
      {copy && (
        <label className="flex cursor-pointer items-center gap-2 text-ink-2" title="Students get Make my copy, fill in their copy and hand in its link">
          <input type="checkbox" checked={!!x.each} onChange={(e) => onEach(e.target.checked)} className="accent-ink" />
          Each student fills in their own copy
        </label>
      )}
    </div>
  );
}
