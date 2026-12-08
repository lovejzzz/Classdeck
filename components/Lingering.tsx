"use client";

import { useEffect, useState, type ReactNode } from "react";
import "./lingering.css";

/**
 * Something that, put away, doesn't vanish at once: it stays as it last was for a moment, clearing like breath on a
 * cold window (it blurs and grows a little as it fades), then goes. Nothing in it can be pressed while it clears.
 * `value`: what it shows (null or false: put away); `children` draws it from that.
 */
export function Lingering<T>({ value, children, ms = 145 }: { value: T | null | false | undefined; children: (v: T) => ReactNode; ms?: number }) {
  const on = value !== null && value !== false && value !== undefined;
  const [kept, setKept] = useState<T | null>(on ? (value as T) : null);
  const [leaving, setLeaving] = useState(false);
  // (What it last showed is kept, to clear away as it was.)
  if (on && value !== kept) setKept(value as T);
  if (on && leaving) setLeaving(false);
  if (!on && kept !== null && !leaving) setLeaving(true);
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => { setLeaving(false); setKept(null); }, ms);
    return () => clearTimeout(t);
  }, [leaving, ms]);
  if (on) return <>{children(value as T)}</>;
  if (!leaving || kept === null) return null;
  return <div className="lingering" style={{ display: "contents", ["--linger" as string]: `${ms}ms` }} aria-hidden="true" inert>{children(kept)}</div>;
}
