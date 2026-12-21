"use client";
// Files on their way into someone's work (uploading, then being added): while any is, handing the card in waits, so
// what's handed in never leaves out a file still uploading (it would be missing from what the teacher gets).
import { useEffect, useState } from "react";

let n = 0;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());

/** How many files are on their way in now. */
export const attaching = () => n;

/** A file starts on its way in; call what's returned once it's added (or failed). */
export function beginAttach(): () => void {
  n++;
  tell();
  let done = false;
  return () => { if (done) return; done = true; n--; tell(); };
}

/** The same, kept up to date in a component. */
export function useAttaching(): number {
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump((x) => x + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return n;
}
