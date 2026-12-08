"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { displayKeys, useShortcuts, type Shortcut } from "@/lib/shortcuts";
import { STUDENT_KEYS, TEACHER_KEYS, type KeyGroup } from "@/lib/shortcutlist";
import { Icon } from "./Icon";

/** The keys of one row, each a little key cap; ways to press it are joined by "or". */
function Keys({ keys }: { keys: string | string[] }) {
  const ways = Array.isArray(keys) ? keys : [keys];
  return (
    <span className="flex flex-none flex-wrap items-center justify-end gap-1">
      {ways.map((w, j) => (
        <span key={j} className="flex items-center gap-1">
          {j > 0 && <span className="px-0.5 text-[11px] text-ink-3">or</span>}
          {displayKeys(w).map((k, i) => <kbd key={i} className="min-w-6 rounded-md border border-line bg-[#fafaf9] px-1.5 py-0.5 text-center font-mono text-[12px] shadow-[0_1px_0_#e6e6e3]">{k}</kbd>)}
        </span>
      ))}
    </span>
  );
}

/** Groups of shortcuts, each under its name: the "?" sheet and Settings → Keyboard shortcuts. */
export function ShortcutGroups({ groups }: { groups: KeyGroup[] }) {
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <section key={g.title}>
          <h3 className="mb-1 text-[12px] font-medium text-ink-3">{g.title}</h3>
          <ul className="divide-y divide-line">
            {g.rows.map((r, i) => (
              <li key={i} className="flex items-center justify-between gap-4 py-1.5 text-[13.5px]">
                <span className="min-w-0 text-ink-2">{r.label}</span>
                <Keys keys={r.keys} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** "?" opens a sheet listing this page's shortcuts (all of them, from lib/shortcutlist). Also registers the page's own. */
export function Shortcuts({ list }: { list: Shortcut[]; /** (No longer shown: the sheet lists every shortcut from lib/shortcutlist.) */ extra?: { keys: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const student = usePathname()?.startsWith("/learn/") ?? false;
  useShortcuts([
    { keys: "?", label: "Show shortcuts", run: () => setOpen((o) => !o) },
    { keys: "escape", label: "Close", run: () => setOpen(false), enabled: open },
    ...list.map((s) => ({ ...s, enabled: s.enabled !== false && !open })),
  ]);
  useEffect(() => { if (!open) return; document.querySelector<HTMLElement>("[data-shortcut-sheet]")?.focus(); }, [open]);
  // A course page's own groups (and the ones that work anywhere); the rest are in Settings.
  const groups = student ? STUDENT_KEYS : TEACHER_KEYS.filter((g) => g.title !== "Your courses and Library");
  return (
    <>
      {open && createPortal(
        <div data-mist className="fade fixed inset-0 z-[80] flex items-center justify-center bg-[rgba(24,24,22,0.25)] p-4 backdrop-blur-[2px]" onClick={() => setOpen(false)}>
          <div data-shortcut-sheet tabIndex={-1} className="pop flex max-h-[85vh] w-full max-w-md flex-col rounded-2xl border border-line bg-white shadow-[0_30px_80px_-24px_rgba(20,20,18,0.45)] outline-none" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center px-5 pb-2 pt-4">
              <h2 className="flex-1 text-[15px] font-medium">Keyboard shortcuts</h2>
              <button onClick={() => setOpen(false)} aria-label="Close" className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="x" size={15} /></button>
            </div>
            <div className="min-h-0 overflow-y-auto px-5 pb-4"><ShortcutGroups groups={groups} /></div>
            <p className="border-t border-line px-5 py-2.5 text-[12px] text-ink-3">Every shortcut is also in <Link href="/settings#keys" className="underline hover:text-ink">Settings</Link>.</p>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
