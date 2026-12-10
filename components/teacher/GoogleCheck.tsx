"use client";
// Under a Google file on a card, in its editor. Two quiet things: one line when the file isn't shared as Anyone with the link
// (only people with access can open it: the teacher, signed in, sees it fine; we can't tell whether their students have
// access), with Share it to open it in Google; and for a sheet or a document, whether each student fills in their own copy.
// Back on this page (from Google, say), it's read again by itself, and what it finds is kept on the link (shown to students
// as Shared, or not, for a view-only sheet). Shared as Anyone with the link: no line at all.
import { useEffect, useState } from "react";
import { googleEmbed } from "@/lib/media";
import { pickerSetup } from "@/lib/gpicker";
import type { Attachment, MadeFrom } from "@/lib/types";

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

/** The switch: off, the Google file shows as itself; on, it's made into the card (Make it a card). */
function MakeSwitch({ on, busy, disabled, title, onFlip }: { on: boolean; busy?: boolean; disabled?: boolean; title?: string; onFlip: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled || busy} onClick={onFlip} title={title} data-make-card
      className="press group flex items-center gap-2 text-ink-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:text-ink-2">
      <span className={`relative h-[18px] w-[30px] flex-none rounded-full transition-colors duration-200 ${on ? "bg-ink" : "bg-line-strong"}`}>
        <span className={`absolute left-[2px] top-[2px] grid h-[14px] w-[14px] place-items-center rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.25)] transition-transform duration-[250ms] ease-[var(--ease-spring)] ${on ? "translate-x-[12px]" : ""}`}>
          {busy && <span className="h-2 w-2 animate-spin rounded-full border border-ink-3 border-t-transparent" />}
        </span>
      </span>
      {on ? "Made into a card" : "Make it a card"}
    </button>
  );
}

export function GoogleCheck({ x, onEach, onAccess, made, busy, onMake }: { x: Attachment; onEach: (on: boolean) => void; onAccess: (a: Attachment["access"]) => void; made?: MadeFrom; busy?: boolean; onMake?: (on: boolean) => void }) {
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
  // A private one can be made into a card when the site has Google's file picker (the teacher lets it open the file).
  const [picker, setPicker] = useState<boolean | null>(null);
  useEffect(() => { if (shut && picker === null) void pickerSetup().then((x) => setPicker(!!x)); }, [shut, picker]);
  // (A file in Drive is only shown, never made into a card.)
  const canMake = !!onMake && g.kind !== "drive";
  if (!shut && !copy && !canMake) return null;
  return (
    <div className="mt-1.5 space-y-1 pl-[66px] text-[12.5px]">
      {canMake && <MakeSwitch on={!!made} busy={busy} disabled={!made && shut && !picker} title={!made && shut ? (picker ? "Google asks you once to let Questhand open this file" : "Share it as Anyone with the link first") : made ? "Turn it back into the Google file" : "Make it Questhand’s own: students don’t need Google"} onFlip={() => onMake!(!made)} />}
      {made?.lost?.length ? <p className="text-ink-3" data-made-lost>Not brought across: {made.lost.join("; ")}.</p> : null}
      {shut && !made && (
        <p className="flex items-center gap-1.5 text-warn">
          <span className="h-1.5 w-1.5 flex-none rounded-full bg-warn" />
          <span className="min-w-0 flex-1 truncate">Only people with access can open it</span>
          <a href={x.url} target="_blank" rel="noreferrer" title="Opens it in Google: Share → General access → Anyone with the link" className="flex-none text-ink-2 underline-offset-2 hover:text-ink hover:underline">Share it</a>
        </p>
      )}
      {copy && !made && (
        <label className="flex cursor-pointer items-center gap-2 text-ink-2" title="Students get Make my copy, fill in their copy and hand in its link">
          <input type="checkbox" checked={!!x.each} onChange={(e) => onEach(e.target.checked)} className="accent-ink" />
          Each student fills in their own copy
        </label>
      )}
    </div>
  );
}
