"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Mark, mergeAttributes } from "@tiptap/core";
import { useEditorState, type Editor } from "@tiptap/react";
import { BASE_SIZE, FONTS, MAX_SIZE, MIN_SIZE, readStyle, STYLE_OPEN, writeStyle, type Style } from "@/lib/fonts";
import { FAMILY } from "../fonts";
import { Icon } from "../Icon";

const AT_START = new RegExp(`^${STYLE_OPEN.source}`);
const css = (s: Style) => [s.font ? `font-family:${FAMILY[s.font]}` : "", s.size ? `font-size:${s.size / BASE_SIZE}em` : ""].filter(Boolean).join(";");

/** Words in a font or a size, written to Markdown as {:georgia 18}…{:} (lib/fonts). */
export const TextStyle = Mark.create({
  name: "cardFont",
  // Outside bold, italic and links.
  priority: 2000,
  addAttributes() { return { font: { default: null }, size: { default: null } }; },
  parseHTML() { return [{ tag: "span[data-style]", getAttrs: (el) => { const s = readStyle((el as HTMLElement).dataset.style ?? ""); return s ? { font: s.font ?? null, size: s.size ?? null } : false; } }]; },
  renderHTML({ mark, HTMLAttributes }) {
    const { font, size, ...rest } = HTMLAttributes as Record<string, unknown>;
    void font; void size;
    const s = { font: mark.attrs.font ?? undefined, size: mark.attrs.size ?? undefined };
    return ["span", mergeAttributes(rest, { "data-style": writeStyle(s).slice(2, -1), style: css(s) }), 0];
  },
  markdownTokenName: "cardFont",
  markdownTokenizer: {
    name: "cardFont",
    level: "inline",
    start: (src: string) => src.indexOf("{:"),
    tokenize: (src, _tokens, lexer) => {
      const m = src.match(AT_START), end = m ? src.indexOf("{:}", m[0].length) : -1;
      if (!m || end < 0) return undefined;
      const inside = src.slice(m[0].length, end);
      return { type: "cardFont", raw: src.slice(0, end + 3), text: inside, style: m[1], tokens: lexer.inlineTokens(inside) };
    },
  },
  parseMarkdown: (token, h) => { const s = readStyle(String(token.style ?? "")) ?? {}; return h.applyMark("cardFont", h.parseInline(token.tokens ?? []), { font: s.font ?? null, size: s.size ?? null }); },
  renderMarkdown: (node, h) => `${writeStyle({ font: node.attrs?.font ?? undefined, size: node.attrs?.size ?? undefined })}${h.renderChildren(node)}{:}`,
});

/** The heading the cursor's in is this big, out of 16. */
const HEAD: Record<number, number> = { 1: 22, 2: 19, 3: 17 };

/** What's chosen (or about to be typed): its font and size; null where there are several. */
function styleOf(e: Editor): { font: string | null; size: number | null; many: { font: boolean; size: boolean } } {
  const { state } = e, { from, to, empty, $from } = state.selection;
  const fonts = new Set<string>(), sizes = new Set<number>();
  const see = (marks: readonly { type: { name: string }; attrs: Record<string, unknown> }[], parent: { type: { name: string }; attrs: Record<string, unknown> } | null) => {
    const m = marks.find((x) => x.type.name === "cardFont");
    fonts.add((m?.attrs.font as string | null) ?? "");
    sizes.add((m?.attrs.size as number | null) ?? (parent?.type.name === "heading" ? HEAD[parent.attrs.level as number] ?? BASE_SIZE : BASE_SIZE));
  };
  if (empty) see(state.storedMarks ?? $from.marks(), $from.parent);
  else state.doc.nodesBetween(from, to, (n, _p, parent) => { if (n.isInline) see(n.marks, parent); });
  if (!sizes.size) see(state.storedMarks ?? $from.marks(), $from.parent);
  return { font: fonts.size === 1 ? [...fonts][0] || null : null, size: sizes.size === 1 ? [...sizes][0] : null, many: { font: fonts.size > 1, size: sizes.size > 1 } };
}

/** Gives what's chosen (or what's typed next) a font or a size; the other one stays as it is, word by word. */
export function setStyle(editor: Editor, change: { font?: string | null; size?: number | ((was: number) => number) }) {
  editor.chain().focus().command(({ state, tr, dispatch }) => {
    const type = state.schema.marks.cardFont, { from, to, empty, $from } = state.selection;
    const sized = (was: number) => Math.max(MIN_SIZE, Math.min(MAX_SIZE, typeof change.size === "function" ? change.size(was) : change.size ?? was));
    const next = (old: { attrs: Record<string, unknown> } | undefined, own: number) => {
      const font = change.font === undefined ? (old?.attrs.font ?? null) : change.font;
      let size = (old?.attrs.size as number | null) ?? null;
      if (change.size !== undefined) { const n = sized(size ?? own); size = n === BASE_SIZE ? null : n; }
      return font || size ? type.create({ font, size }) : null;
    };
    if (!dispatch) return true;
    // A heading whose size is set is a line of bold words of that size (its own size would be counted twice).
    const heads: { pos: number; end: number; level: number }[] = [];
    if (change.size !== undefined) state.doc.nodesBetween(from, to, (n, pos) => { if (n.type.name === "heading") heads.push({ pos, end: pos + n.nodeSize, level: n.attrs.level }); });
    const own = (pos: number) => { const h = heads.find((x) => pos > x.pos && pos < x.end); return h ? HEAD[h.level] ?? BASE_SIZE : BASE_SIZE; };
    if (empty) {
      const old = (state.storedMarks ?? $from.marks()).find((m) => m.type === type), mark = next(old, own(from));
      const kept = (state.storedMarks ?? $from.marks()).filter((m) => m.type !== type);
      for (const h of heads) tr.setNodeMarkup(h.pos, state.schema.nodes.paragraph).addMark(h.pos + 1, h.end - 1, state.schema.marks.bold.create());
      tr.setStoredMarks(mark ? mark.addToSet(kept) : kept);
      return true;
    }
    const parts: { a: number; b: number; mark: ReturnType<typeof next> }[] = [];
    state.doc.nodesBetween(from, to, (n, pos) => {
      if (n.isInline) parts.push({ a: Math.max(from, pos), b: Math.min(to, pos + n.nodeSize), mark: next(n.marks.find((m) => m.type === type), own(pos)) });
    });
    for (const h of heads) {
      tr.setNodeMarkup(h.pos, state.schema.nodes.paragraph).addMark(h.pos + 1, h.end - 1, state.schema.marks.bold.create());
      // The words of it that weren't chosen keep their size.
      tr.addMark(h.pos + 1, h.end - 1, type.create({ font: null, size: HEAD[h.level] ?? null }));
    }
    for (const p of parts) { tr.removeMark(p.a, p.b, type); if (p.mark) tr.addMark(p.a, p.b, p.mark); }
    return true;
  }).run();
}

/** The toolbar's font, and its size: − 16 +. */
export function StyleTools({ editor }: { editor: Editor }) {
  const st = useEditorState({ editor, selector: ({ editor: e }) => styleOf(e) });
  const [open, setOpen] = useState<{ x: number; y: number; up: boolean } | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { const t = e.target as Node; if (!list.current?.contains(t) && !button.current?.contains(t)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); setOpen(null); editor.commands.focus(); } };
    document.addEventListener("pointerdown", away, true); window.addEventListener("scroll", away, true); window.addEventListener("keydown", esc, true);
    list.current?.querySelector<HTMLElement>("[aria-selected=true]")?.scrollIntoView({ block: "center" });
    return () => { document.removeEventListener("pointerdown", away, true); window.removeEventListener("scroll", away, true); window.removeEventListener("keydown", esc, true); };
  }, [open, editor]);
  const pick = (id: string | null) => { setOpen(null); setStyle(editor, { font: id }); };
  const show = () => {
    if (open) return setOpen(null);
    const r = button.current!.getBoundingClientRect(), up = innerHeight - r.bottom < 320 && r.top > innerHeight - r.bottom;
    setOpen({ x: Math.max(8, Math.min(r.left, innerWidth - 232)), y: up ? innerHeight - r.top + 4 : r.bottom + 4, up });
  };
  const keys = (e: React.KeyboardEvent) => {
    const all = [...(list.current?.querySelectorAll<HTMLElement>("[role=option]") ?? [])], i = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); all[Math.max(0, Math.min(all.length - 1, i < 0 ? 0 : i + (e.key === "ArrowDown" ? 1 : -1)))]?.focus(); }
  };
  const name = st.many.font ? "Several" : FONTS.find((f) => f.id === st.font)?.name ?? "Default";
  const step = (by: number) => setStyle(editor, { size: (was) => was + by });
  const commit = () => { const n = Number(typed); setTyped(null); if (typed && Number.isFinite(n) && n > 0) setStyle(editor, { size: Math.round(n) }); };
  const small = "press grid h-7 w-6 place-items-center rounded-md text-[14px] leading-none text-ink-2 hover:bg-lane hover:text-ink disabled:opacity-30";
  return (
    <>
      <button ref={button} type="button" aria-haspopup="listbox" aria-expanded={!!open} aria-label={`Font: ${name}`} title="Font" onMouseDown={(e) => e.preventDefault()} onClick={show}
        onKeyDown={(e) => { if (open && e.key === "ArrowDown") { e.preventDefault(); list.current?.querySelector<HTMLElement>("[aria-selected=true], [role=option]")?.focus(); } }}
        className={`press flex h-7 w-[5.75rem] items-center gap-1 rounded-md px-1.5 text-left text-[12.5px] ${open ? "bg-lane text-ink" : "text-ink-2 hover:bg-lane hover:text-ink"}`}>
        <span className="min-w-0 flex-1 truncate" style={{ fontFamily: st.font ? FAMILY[st.font] : undefined }}>{name}</span><Icon name="chevron" size={10} className="flex-none" />
      </button>
      <span className="mx-0.5 h-4 w-px bg-line" />
      <span role="group" aria-label="Size" className="flex items-center">
        <button type="button" aria-label="Smaller" title="Smaller" disabled={st.size !== null && st.size <= MIN_SIZE} onMouseDown={(e) => e.preventDefault()} onClick={() => step(-1)} className={small}>−</button>
        <input aria-label="Size" inputMode="numeric" value={typed ?? (st.size ?? "–")} size={2} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setTyped(e.target.value.replace(/\D/g, "").slice(0, 2))} onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } else if (e.key === "Escape") { e.stopPropagation(); setTyped(null); editor.commands.focus(); } else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); setTyped(String(Math.max(MIN_SIZE, Math.min(MAX_SIZE, Number(typed ?? st.size ?? BASE_SIZE) + (e.key === "ArrowUp" ? 1 : -1))))); } }}
          className="h-7 w-7 rounded-md bg-transparent text-center text-[12.5px] tabular-nums text-ink outline-none hover:bg-lane focus:bg-lane" />
        <button type="button" aria-label="Bigger" title="Bigger" disabled={st.size !== null && st.size >= MAX_SIZE} onMouseDown={(e) => e.preventDefault()} onClick={() => step(1)} className={small}>+</button>
      </span>
      {open && createPortal(
        <div ref={list} role="listbox" aria-label="Fonts" data-font-list onKeyDown={keys} className="pop fixed z-[80] max-h-[19rem] w-56 overflow-y-auto rounded-xl border border-line bg-white p-1 shadow-[0_16px_40px_-16px_rgba(20,20,18,0.4)]" style={{ left: open.x, ...(open.up ? { bottom: open.y } : { top: open.y }) }}>
          {[{ id: "", name: "Default" }, ...FONTS].map((f) => (
            <button key={f.id} type="button" role="option" aria-selected={!st.many.font && (st.font ?? "") === f.id} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(f.id || null)}
              className="press flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-[14px] hover:bg-lane focus:bg-lane aria-selected:bg-lane"><span className="flex-1 truncate" style={{ fontFamily: FAMILY[f.id] }}>{f.name}</span>{!st.many.font && (st.font ?? "") === f.id && <Icon name="check" size={12} />}</button>
          ))}
        </div>, document.body)}
    </>
  );
}
