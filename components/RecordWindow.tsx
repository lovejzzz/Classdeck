"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

/**
 * The window every recording happens in: audio, video, the screen and photos each open their own,
 * over the page, with a title and a close button. While something is being recorded it can't be
 * closed by accident (Esc or a click outside do nothing).
 */
export function RecordWindow({ icon, title, onClose, locked = false, wide = false, children }: {
  icon: string; title: string; onClose: () => void;
  /** Recording or holding a take: only the window's own buttons close it. */
  locked?: boolean;
  wide?: boolean;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (!locked) onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [locked, onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[96] flex items-center justify-center bg-ink/40 p-3 backdrop-blur-[2px] sm:p-6"
      onPointerDown={(e) => { if (e.target === e.currentTarget && !locked) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={title}
        className={`pop flex max-h-full w-full flex-col overflow-hidden rounded-2xl bg-white shadow-[0_40px_100px_-30px_rgba(0,0,0,0.5)] ${wide ? "max-w-[48rem]" : "max-w-[30rem]"}`}>
        <div className="flex flex-none items-center gap-2.5 border-b border-line px-4 py-2.5">
          <Icon name={icon} size={15} className="text-ink-2" />
          <span className="flex-1 text-[14px] font-semibold">{title}</span>
          <button onClick={onClose} aria-label="Close" className="btn btn-quiet press h-9 w-9 justify-center px-0"><Icon name="x" size={17} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** The big round button in the middle of a recording window: record (red dot), stop (red square) or the shutter. */
export function BigButton({ kind, onClick, disabled, label }: { kind: "record" | "stop" | "shutter"; onClick: () => void; disabled?: boolean; label: string }) {
  return (
    <button onClick={onClick} disabled={disabled} aria-label={label} title={label}
      className="press group flex h-16 w-16 flex-none items-center justify-center rounded-full border-[3px] border-ink/15 bg-white transition-[border-color,opacity] hover:border-ink/30 disabled:opacity-50">
      <span className={`block bg-bad transition-all duration-300 group-hover:scale-95 ${kind === "stop" ? "h-6 w-6 rounded-[6px]" : kind === "shutter" ? "h-12 w-12 rounded-full !bg-ink" : "h-12 w-12 rounded-full"}`} />
    </button>
  );
}
