"use client";

import { useLayoutEffect, useRef } from "react";
import { runsFor, segments, type CardType } from "@/lib/cardtype";
import { runStyle, wordsHtml } from "./typeStyle";
import "./facewords.css";

/** The words on a card's face with the letters set in a type of their own (lib/cardtype runs). */
export function FaceWords({ text, t }: { text: string; t?: CardType }) {
  const runs = runsFor(text, t);
  if (!runs.length) return <>{text}</>;
  return <>{segments(text, runs).map((s, i) => (s.run ? <span key={i} style={runStyle(s.run)}>{s.text}</span> : s.text))}</>;
}

/** Where the selection is in an element's words, as letter offsets (null: not in it). */
export function selectionIn(el: HTMLElement): { from: number; to: number } | null {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return null;
  const r = sel.getRangeAt(0);
  if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return null;
  const off = (node: Node, o: number) => { const pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(node, o); return pre.toString().length; };
  return { from: off(r.startContainer, r.startOffset), to: off(r.endContainer, r.endOffset) };
}

/** Select letters from…to in an element's words. */
export function selectIn(el: HTMLElement, from: number, to: number) {
  const find = (n: number): [Node, number] => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let left = n, node: Node | null = walk.nextNode(), last: Node | null = null;
    while (node) { const len = node.textContent?.length ?? 0; if (left <= len) return [node, left]; left -= len; last = node; node = walk.nextNode(); }
    return last ? [last, last.textContent?.length ?? 0] : [el, 0];
  };
  const [a, ao] = find(from), [b, bo] = find(to);
  const r = document.createRange();
  r.setStart(a, ao); r.setEnd(b, bo);
  const sel = window.getSelection();
  sel?.removeAllRanges(); sel?.addRange(r);
}

// The last press anywhere on the page: what it landed on, and when.
let lastDown: { target: EventTarget | null; at: number } = { target: null, at: 0 };
if (typeof document !== "undefined") document.addEventListener("pointerdown", (e) => { lastDown = { target: e.target, at: performance.now() }; }, true);

/**
 * The card's words, typed straight on the card (in its editor), showing the letters set in a type of their own. One
 * line of words (Enter doesn't break it); pasting keeps only the words. `onSelect` says which letters are picked out.
 */
export function FaceEdit({ text, t, onText, onSelect, onFocus, label, placeholder, part, max, className, style }: {
  text: string; t?: CardType; onText: (text: string) => void; onSelect: (sel: { from: number; to: number } | null) => void; onFocus: () => void;
  label: string; placeholder: string; part: "title" | "kind"; max: number; className: string; style: React.CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const runs = runsFor(text, t);
  const html = wordsHtml(text, runs);
  // (Drawn again only when the words or their runs aren't what's showing: the caret, or the letters picked, stay.)
  const composing = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || composing.current || el.dataset.drawn === html) return;
    const had = document.activeElement === el ? selectionIn(el) : null;
    el.innerHTML = html;
    el.dataset.drawn = html;
    if (had) selectIn(el, Math.min(had.from, text.length), Math.min(had.to, text.length));
  }, [html, text.length]);
  const pointer = useRef(false);
  return (
    <div ref={ref} role="textbox" aria-label={label} aria-multiline="false" contentEditable suppressContentEditableWarning spellCheck={false} tabIndex={0}
      data-face={part} data-placeholder={placeholder} className={`${className} face-words`} style={style}
      onPointerDown={() => { pointer.current = true; }}
      onFocus={(e) => {
        // (Given back by the type box, with the letters it picked: they stay picked.)
        if (e.currentTarget.dataset.keep) { delete e.currentTarget.dataset.keep; pointer.current = false; onFocus(); return; }
        // A press beside the words, on blank space, that Chrome turned into a caret in them (the nearest words it can
        // type in): they let go of it, so only a press on them opens them.
        if (performance.now() - lastDown.at < 600 && !(lastDown.target instanceof Node && e.currentTarget.contains(lastDown.target))) { e.currentTarget.blur(); pointer.current = false; return; }
        onFocus();
        // From the keyboard, the caret goes to the end (as in a field); a click puts it where it lands.
        if (!pointer.current) { const el = e.currentTarget; requestAnimationFrame(() => selectIn(el, el.textContent?.length ?? 0, el.textContent?.length ?? 0)); }
        pointer.current = false;
      }}
      onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.preventDefault(); }}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={(e) => { composing.current = false; onText((e.currentTarget.textContent ?? "").replace(/\n/g, " ").slice(0, max)); }}
      onPaste={(e) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain").replace(/\s*\n\s*/g, " ")); }}
      onInput={(e) => { if (composing.current) return; const v = (e.currentTarget.textContent ?? "").replace(/\n/g, " ").slice(0, max); onText(v); }}
      onKeyUp={(e) => onSelect(selectionIn(e.currentTarget))}
      onMouseUp={(e) => onSelect(selectionIn(e.currentTarget))}
      onSelect={(e) => onSelect(selectionIn(e.currentTarget))}
    />
  );
}
