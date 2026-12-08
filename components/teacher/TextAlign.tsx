"use client";
// zoom-safe: its menu is drawn into <body> (not zoomed), placed from a screen rect. (See lib/zoom.ts.)

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Extension, type JSONContent, type MarkdownRendererHelpers, type RenderContext } from "@tiptap/core";
import Paragraph from "@tiptap/extension-paragraph";
import Heading from "@tiptap/extension-heading";
import { useEditorState, type Editor } from "@tiptap/react";
import { ALIGN_LINE, type Align } from "@/lib/fonts";
import { Icon } from "../Icon";

// A paragraph (or heading) set left, centred, right or justified. In the Markdown it's a line of its own right above
// it, {center}, as a table's {table …} is (lib/fonts). Only a paragraph of the text itself, not one in a list or a table.

type Md = (node: JSONContent, h: MarkdownRendererHelpers, ctx: RenderContext) => string;
const aligned = (render: Md): Md => (node, h, ctx) => {
  const md = render(node, h, ctx), a = node.attrs?.align as Align | null | undefined;
  return a && md.trim() && (!ctx?.parentType || ctx.parentType === "doc") ? `{${a}}\n${md}` : md;
};

const alignAttr = {
  align: {
    default: null as Align | null,
    parseHTML: (el: HTMLElement) => (["center", "right", "justify"].includes(el.style.textAlign) ? el.style.textAlign : null),
    renderHTML: (a: { align?: Align | null }) => (a.align ? { style: `text-align:${a.align}` } : {}),
  },
};

export const AlignedParagraph = Paragraph.extend({
  addAttributes() { return { ...this.parent?.(), ...alignAttr }; },
  renderMarkdown: aligned(Paragraph.config.renderMarkdown as Md),
});
export const AlignedHeading = Heading.extend({
  addAttributes() { return { ...this.parent?.(), ...alignAttr }; },
  renderMarkdown: aligned(Heading.config.renderMarkdown as Md),
});

/** {center} and the paragraph or heading under it. */
export const AlignLine = Extension.create({
  name: "alignLine",
  priority: 1200,
  markdownTokenName: "alignLine",
  markdownTokenizer: {
    name: "alignLine",
    level: "block",
    start: (src: string) => src.search(/^\{(?:center|right|justify)\}[ \t]*$/m),
    tokenize: (src, _t, lexer) => {
      const line = src.match(/^(\{[a-z]+\})[ \t]*\n/);
      const a = line?.[1].match(ALIGN_LINE)?.[1];
      if (!line || !a) return undefined;
      const rest = src.slice(line[0].length), blank = rest.search(/\n[ \t]*\n/), only = blank < 0 ? rest : rest.slice(0, blank + 1);
      const block = lexer.blockTokens(only)[0];
      if (!block?.raw || (block.type !== "paragraph" && block.type !== "heading")) return undefined;
      return { type: "alignLine", raw: line[0] + rest.slice(0, block.raw.length), align: a, tokens: [block] };
    },
  },
  parseMarkdown: (token, h) => {
    const [n] = h.parseChildren(token.tokens ?? []) as JSONContent[];
    if (n) n.attrs = { ...n.attrs, align: token.align };
    return n;
  },
});

const WAYS: { id: Align | null; name: string; icon: string }[] = [
  { id: null, name: "Left", icon: "alignleft" }, { id: "center", name: "Centre", icon: "aligncenter" },
  { id: "right", name: "Right", icon: "alignright" }, { id: "justify", name: "Justify", icon: "alignjustify" },
];

/** What the chosen paragraphs are aligned to; "off" where they can't be (a list, a table, code). */
function alignOf(e: Editor): Align | null | "off" | "many" {
  const { from, to } = e.state.selection, seen = new Set<string>();
  let off = false;
  e.state.doc.nodesBetween(from, to, (n, _p, parent) => {
    if (!n.isTextblock) return true;
    if (parent?.type.name !== "doc" || (n.type.name !== "paragraph" && n.type.name !== "heading")) off = true;
    else seen.add(n.attrs.align ?? "");
    return false;
  });
  if (off && !seen.size) return "off";
  return seen.size > 1 ? "many" : ([...seen][0] || null) as Align | null;
}

/** Sets the chosen paragraphs (and headings) of the text itself to it. */
function setAlign(editor: Editor, align: Align | null) {
  editor.chain().focus().command(({ state, tr, dispatch }) => {
    const { from, to } = state.selection;
    if (dispatch) state.doc.nodesBetween(from, to, (n, pos, parent) => {
      if (!n.isTextblock) return true;
      if (parent?.type.name === "doc" && (n.type.name === "paragraph" || n.type.name === "heading")) tr.setNodeMarkup(pos, undefined, { ...n.attrs, align });
      return false;
    });
    return true;
  }).run();
}

/** The toolbar's alignment: a button with how it's aligned now, and the four ways. */
export function AlignTools({ editor }: { editor: Editor }) {
  const now = useEditorState({ editor, selector: ({ editor: e }) => alignOf(e) });
  const [open, setOpen] = useState<{ x: number; y: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { const t = e.target as Node; if (!list.current?.contains(t) && !button.current?.contains(t)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); setOpen(null); editor.commands.focus(); } };
    document.addEventListener("pointerdown", away, true); window.addEventListener("scroll", away, true); window.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", away, true); window.removeEventListener("scroll", away, true); window.removeEventListener("keydown", esc, true); };
  }, [open, editor]);
  const off = now === "off", way = WAYS.find((w) => w.id === (now === "many" || off ? null : now)) ?? WAYS[0];
  const show = () => {
    if (open) return setOpen(null);
    const r = button.current!.getBoundingClientRect();
    setOpen({ x: Math.max(8, Math.min(r.left, innerWidth - 160)), y: r.bottom + 4 });
  };
  return (
    <>
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={!!open} aria-label={`Align: ${way.name}`} title={off ? "Alignment (for paragraphs, not lists or tables)" : "Alignment"} disabled={off}
        onMouseDown={(e) => e.preventDefault()} onClick={show}
        className={`press flex h-7 items-center gap-0.5 rounded-md px-1 disabled:opacity-30 ${open ? "bg-lane text-ink" : "text-ink-2 hover:bg-lane hover:text-ink"}`}>
        <Icon name={way.icon} size={14} /><Icon name="chevron" size={9} />
      </button>
      {open && createPortal(
        <div ref={list} data-mist role="menu" aria-label="Alignment" className="pop fixed z-[80] flex gap-0.5 rounded-xl border border-line bg-white p-1 shadow-[0_16px_40px_-16px_rgba(20,20,18,0.4)]" style={{ left: open.x, top: open.y }}>
          {WAYS.map((w) => (
            <button key={w.name} type="button" role="menuitemradio" aria-checked={now === w.id} aria-label={w.name} title={w.name} onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(null); setAlign(editor, w.id); }}
              className={`press grid h-8 w-8 place-items-center rounded-lg ${now === w.id ? "bg-ink text-white" : "text-ink-2 hover:bg-lane hover:text-ink"}`}><Icon name={w.icon} size={15} /></button>
          ))}
        </div>, document.body)}
    </>
  );
}

/** Lists on the toolbar: one button, its menu the two kinds (dots or numbers); the one the text is in shows, and
 *  picking it again takes the list away. */
export function ListTools({ editor }: { editor: Editor }) {
  const now = useEditorState({ editor, selector: ({ editor: e }) => (e.isActive("bulletList") ? "ul" : e.isActive("orderedList") ? "ol" : null) });
  const [open, setOpen] = useState<{ x: number; y: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { const t = e.target as Node; if (!list.current?.contains(t) && !button.current?.contains(t)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); setOpen(null); editor.commands.focus(); } };
    document.addEventListener("pointerdown", away, true); window.addEventListener("scroll", away, true); window.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", away, true); window.removeEventListener("scroll", away, true); window.removeEventListener("keydown", esc, true); };
  }, [open, editor]);
  const kinds = [
    { id: "ul" as const, name: "Bulleted list", icon: "list-bullets", run: () => editor.chain().focus().toggleBulletList().run() },
    { id: "ol" as const, name: "Numbered list", icon: "list-numbers", run: () => editor.chain().focus().toggleOrderedList().run() },
  ];
  const shown = kinds.find((k) => k.id === now) ?? kinds[0];
  const show = () => {
    if (open) return setOpen(null);
    const r = button.current!.getBoundingClientRect();
    setOpen({ x: Math.max(8, Math.min(r.left, innerWidth - 120)), y: r.bottom + 4 });
  };
  return (
    <>
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={!!open} aria-label={now ? `List: ${shown.name}` : "List"} title="List" aria-pressed={!!now}
        onMouseDown={(e) => e.preventDefault()} onClick={show}
        className={`press flex h-7 items-center gap-0.5 rounded-md px-1 ${now ? "bg-ink text-white" : open ? "bg-lane text-ink" : "text-ink-2 hover:bg-lane hover:text-ink"}`}>
        <Icon name={shown.icon} size={14} /><Icon name="chevron" size={9} />
      </button>
      {open && createPortal(
        <div ref={list} data-mist role="menu" aria-label="Lists" className="pop fixed z-[80] flex gap-0.5 rounded-xl border border-line bg-white p-1 shadow-[0_16px_40px_-16px_rgba(20,20,18,0.4)]" style={{ left: open.x, top: open.y }}>
          {kinds.map((k) => (
            <button key={k.id} type="button" role="menuitemcheckbox" aria-checked={now === k.id} aria-label={k.name} title={now === k.id ? `${k.name} (again: no list)` : k.name} onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(null); k.run(); }}
              className={`press grid h-8 w-8 place-items-center rounded-lg ${now === k.id ? "bg-ink text-white" : "text-ink-2 hover:bg-lane hover:text-ink"}`}><Icon name={k.icon} size={15} /></button>
          ))}
        </div>, document.body)}
    </>
  );
}
