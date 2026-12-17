"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { Placeholder } from "@tiptap/extensions";
import { mergeAttributes, Node, nodeInputRule } from "@tiptap/core";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import type { Doc } from "yjs";
import { Icon } from "../Icon";
import { RichText } from "../RichText";
import { clearFormatting, ColorTool, StyleTools, TextStyle } from "./TextStyle";
import { AlignedHeading, AlignedParagraph, AlignLine, AlignTools, ListTools } from "./TextAlign";
import { unlinkJustTyped } from "./PlainUrl";
import { RichTable } from "./RichTable";
import { TableTools } from "./TableTools";
import { CodeTry } from "./CodeTry";

// $…$ and $$…$$ (as MathText reads them; "$5 and $10" stays money).
const MATH_AT_START = /^(?:\$\$[\s\S]+?\$\$|\$(?=[^\s$])(?:\\\$|[^$\n])*?[^\s\\$]\$(?!\d))/;

/**
 * Math as one piece in the editor: a chip showing its $…$ source, written back to Markdown exactly as it was (the
 * Markdown writer would otherwise escape its _ and \). Typing $…$ makes one; clicking one edits it.
 */
const MathInline = Node.create({
  name: "mathInline",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes() { return { src: { default: "" } }; },
  parseHTML() { return [{ tag: "span[data-math]", getAttrs: (el) => ({ src: (el as HTMLElement).getAttribute("data-math") ?? "" }) }]; },
  renderHTML({ HTMLAttributes, node }) { return ["span", mergeAttributes(HTMLAttributes, { "data-math": node.attrs.src, class: "math-chip", title: "Math: click to change it" }), node.attrs.src]; },
  markdownTokenName: "mathInline",
  markdownTokenizer: {
    name: "mathInline",
    level: "inline",
    start: (src: string) => src.indexOf("$"),
    tokenize: (src: string) => {
      const m = src.match(MATH_AT_START);
      return m ? { type: "mathInline", raw: m[0], text: m[0] } : undefined;
    },
  },
  parseMarkdown: (token: { raw?: string }) => ({ type: "mathInline", attrs: { src: token.raw ?? "" } }),
  renderMarkdown: (node: { attrs?: { src?: string } }) => node.attrs?.src ?? "",
  addInputRules() {
    // No capture group: with one, the rule puts the typed closing $ back after the chip ($x^2$ became $x^2$$).
    return [
      nodeInputRule({ find: /(?<![\\$\w])\$(?:[^\s$]|[^\s$][^$\n]*?[^\s\\$])\$$/, type: this.type, getAttributes: (m) => ({ src: m[0] }) }),
      // $$…$$ (math on its own line) is one piece too, so its \frac isn't written back as \\frac.
      nodeInputRule({ find: /(?<![\\$\w])\$\$[^$\n]+?\$\$$/, type: this.type, getAttributes: (m) => ({ src: m[0] }) }),
    ];
  },
});

/** The people who can be @mentioned here (classmates and the teacher). Empty: no mentions. */
export type MentionPerson = { id: string; name: string };
export const MentionPeople = createContext<MentionPerson[]>([]);

const MENTION_AT_START = /^@\[([^\]\n]{1,60})\]\(@([\w-]{1,40})\)/;

/** A mention: "@Name" as one piece, written to Markdown as @[Name](@id) so it still says who it is. */
const Mention = Node.create({
  name: "mention",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes() { return { id: { default: "" }, label: { default: "" } }; },
  parseHTML() { return [{ tag: "span[data-mention]", getAttrs: (el) => ({ id: (el as HTMLElement).getAttribute("data-mention") ?? "", label: ((el as HTMLElement).textContent ?? "").replace(/^@/, "") }) }]; },
  renderHTML({ HTMLAttributes, node }) { return ["span", mergeAttributes(HTMLAttributes, { "data-mention": node.attrs.id, class: "mention" }), `@${node.attrs.label}`]; },
  markdownTokenName: "mention",
  markdownTokenizer: {
    name: "mention",
    level: "inline",
    start: (src: string) => src.indexOf("@["),
    tokenize: (src: string) => {
      const m = src.match(MENTION_AT_START);
      return m ? { type: "mention", raw: m[0], text: m[1] } : undefined;
    },
  },
  parseMarkdown: (token: { raw?: string }) => {
    const m = (token.raw ?? "").match(MENTION_AT_START);
    return { type: "mention", attrs: { label: m?.[1] ?? "", id: m?.[2] ?? "" } };
  },
  renderMarkdown: (node: { attrs?: { id?: string; label?: string } }) => `@[${(node.attrs?.label ?? "").replace(/[\[\]\n]/g, "")}](@${node.attrs?.id ?? ""})`,
});

/** Typing @: who it could be, from the word after the @ up to the cursor. */
type MentionQuery = { query: string; from: number; to: number; x: number; y: number };
function mentionAt(e: Editor): MentionQuery | null {
  const { $from, empty } = e.state.selection;
  if (!empty || !$from.parent.isTextblock) return null;
  const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 32), $from.parentOffset, undefined, "\ufffc");
  const m = before.match(/(?:^|[\s(])@([^\s@\ufffc][^@\ufffc\n]{0,23}|)$/);
  if (!m) return null;
  const c = e.view.coordsAtPos($from.pos);
  return { query: m[1], from: $from.pos - m[1].length - 1, to: $from.pos, x: c.left, y: c.bottom };
}
const matchPeople = (people: MentionPerson[], q: string) => {
  const t = q.trim().toLowerCase();
  const hits = people.filter((p) => p.name.toLowerCase().includes(t));
  return [...hits.filter((p) => p.name.toLowerCase().startsWith(t)), ...hits.filter((p) => !p.name.toLowerCase().startsWith(t))].slice(0, 6);
};

/** A button on the editor's toolbar. */
function Tool({ on, label, title, onClick, children }: { on?: boolean; label: string; title?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={title ?? label} aria-pressed={on} onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      className={`press flex h-7 min-w-[1.6rem] items-center justify-center rounded-md px-1 text-[12.5px] transition-colors ${on ? "bg-ink text-white" : "text-ink-2 hover:bg-lane hover:text-ink"}`}>
      {children}
    </button>
  );
}

function Toolbar({ editor, end }: { editor: Editor; end?: React.ReactNode }) {
  const st = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      b: e.isActive("bold"), i: e.isActive("italic"), s: e.isActive("strike"),
      table: e.isActive("table"), code: e.isActive("codeBlock"),
    }),
  });
  const c = () => editor.chain().focus();
  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b border-line px-1.5 py-1">
      <ColorTool editor={editor} />
      <span className="mx-0.5 h-4 w-px bg-line" />
      <StyleTools editor={editor} />
      <AlignTools editor={editor} />
      <span className="mx-0.5 h-4 w-px bg-line" />
      <Tool label="Bold" title="Bold (⌘B)" on={st.b} onClick={() => c().toggleBold().run()}><span className="font-bold">B</span></Tool>
      <Tool label="Italic" title="Italic (⌘I)" on={st.i} onClick={() => c().toggleItalic().run()}><span className="font-serif italic">I</span></Tool>
      <Tool label="Strikethrough" on={st.s} onClick={() => c().toggleStrike().run()}><s>S</s></Tool>
      <span className="mx-0.5 h-4 w-px bg-line" />
      <ListTools editor={editor} />
      <Tool label="Divider" onClick={() => c().setHorizontalRule().run()}><span className="font-mono">—</span></Tool>
      <Tool label="Code" title="Code: Python gets a Run button; a web page (HTML, starting with <) runs right in the card, as a calculator, an animation… Tab indents" on={st.code} onClick={() => c().toggleCodeBlock({ language: "python" }).run()}><span className="font-mono text-[11px]">{"</>"}</span></Tool>
      <Tool label="Table" title="Add a table" on={st.table} onClick={() => (st.table ? undefined : c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}><Icon name="addtable" size={15} /></Tool>
      {end}
    </div>
  );
}

/**
 * The card's text, written like a document: headings, bold and italic, lists, callouts, dividers, links and tables
 * (paste one from Google Sheets, Excel or Docs and it stays a table). It's stored as Markdown, so plain text from
 * before needs no change, and $math$ still works.
 */
/** Writing together: the shared Yjs doc, its provider (with everyone's cursors), and who this writer is. */
export type CollabSetup = {
  doc: Doc;
  provider: { awareness: unknown };
  user: { name: string; color: string };
  /** The editor is ready (to put the starting text in, or to restore a version). */
  onReady?: (editor: Editor) => void;
  /** This writer changed the text. */
  onLocalChange?: (editor: Editor) => void;
  /** Read only (a viewer). */
  readOnly?: boolean;
};

export function RichBodyEditor({ value = "", onChange, placeholder, collab, compact = false, tall = false, label = "Body", onSubmit, column, fit, note }: {
  value?: string; onChange?: (md: string) => void; placeholder?: string; collab?: CollabSetup;
  /** A smaller box (a post or a reply). */
  compact?: boolean;
  /** A tall box (a card's text in its editor window): room to write without the box growing line by line. */
  tall?: boolean | "short" | "full";
  label?: string;
  /** ⌘/Ctrl + Enter. */
  onSubmit?: () => void;
  /** The text keeps to a column in the middle, with Wider/Narrower on the toolbar (a full-screen window). Full screen has it. */
  column?: boolean;
  /** In a window (a student's card): the box takes the room the window leaves, so the window never needs scrolling and
   *  only the box scrolls. Up to a size (true), or as much as there is (full screen). */
  fit?: boolean | "full";
  /** A line inside the box, between the toolbar and the text (a student's page their teacher started). */
  note?: React.ReactNode;
}) {
  const col = column ?? tall === "full";
  // Full screen's text width, remembered in this browser: a column in the middle unless they chose the full width.
  const [narrow, setNarrowState] = useState(() => { try { return typeof window === "undefined" || localStorage.getItem("page-text-wide") !== "1"; } catch { return true; } });
  const setNarrow = (v: boolean) => { setNarrowState(v); try { localStorage.setItem("page-text-wide", v ? "" : "1"); } catch { /* only for now */ } };
  // What this editor last sent, so a change from outside (undo in the card panel, another card) is told apart.
  const sent = useRef(value);
  // The key pressed last (an address made a link by a space can be undone by the Backspace right after).
  const lastKey = useRef("");
  const [focused, setFocused] = useState(false);
  const [preview, setPreview] = useState("");
  // The latest ⌘↵ handler (the editor is made once).
  const submit = useRef(onSubmit);
  useEffect(() => { submit.current = onSubmit; });
  const previewTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // @mentions: who can be mentioned, what's being typed after an @, and which suggestion is picked.
  const people = useContext(MentionPeople);
  const [mq, setMq] = useState<(MentionQuery & { pick: number }) | null>(null);
  const mention = useRef({ people, mq, dismissed: -1 });
  useEffect(() => { mention.current.people = people; mention.current.mq = mq; });
  const hits = mq ? matchPeople(people, mq.query) : [];
  const lookForMention = (e: Editor) => {
    if (!mention.current.people.length) return;
    const q = mentionAt(e);
    const open = q && q.from !== mention.current.dismissed && matchPeople(mention.current.people, q.query).length > 0;
    setMq(open ? { ...q, pick: mention.current.mq?.from === q.from ? Math.min(mention.current.mq.pick, 5) : 0 } : null);
  };
  const putMention = (e: Editor, who: MentionPerson, at: MentionQuery) => {
    e.chain().focus().insertContentAt({ from: at.from, to: at.to }, [{ type: "mention", attrs: { id: who.id, label: who.name } }, { type: "text", text: " " }]).run();
    setMq(null);
  };
  const showPreview = (e: Editor) => { clearTimeout(previewTimer.current); previewTimer.current = setTimeout(() => setPreview(e.getMarkdown()), 400); };
  const editor = useEditor({
    extensions: [
      // Writing together, undo is the shared doc's own (each writer undoes only their own changes).
      // Code blocks (```python): a Python card or a student's program keeps its code, and Run works on it.
      StarterKit.configure({ heading: false, paragraph: false, codeBlock: false, underline: false, link: { openOnClick: false, autolink: true, protocols: ["mailto"] }, ...(collab ? { undoRedo: false } : {}) }),
      // (Code ⇄ Try it: a web page or Python runs right in its box.)
      CodeTry,
      AlignedParagraph, AlignedHeading.configure({ levels: [1, 2, 3] }), AlignLine,
      ...RichTable,
      TextStyle,
      MathInline,
      Mention,
      Markdown,
      Placeholder.configure({ placeholder: placeholder ?? "" }),
      ...(collab ? [Collaboration.configure({ document: collab.doc }), CollaborationCaret.configure({ provider: collab.provider, user: collab.user })] : []),
    ],
    editable: !collab?.readOnly,
    ...(collab ? {} : { content: value }),
    contentType: "markdown",
    immediatelyRender: false,
    editorProps: {
      attributes: { "aria-label": label, class: `rich-editor-content ${compact ? "min-h-[3.25rem]" : tall === "short" ? "min-h-[14rem]" : tall === "full" ? "min-h-[max(16rem,calc(100dvh-31rem))]" : tall ? "min-h-[max(12rem,calc(min(90vh,900px)-26rem))]" : "min-h-[7.5rem]"} px-3 py-2.5 outline-none` },
      handleKeyDown: (view, e) => {
        // Backspace right after the space that made an address a link: it stays an address, not a link.
        const afterSpace = lastKey.current === " ";
        lastKey.current = e.key;
        if (e.key === "Backspace" && afterSpace && !e.metaKey && !e.altKey && !e.ctrlKey && unlinkJustTyped(view)) return true;
        // ⌘\\ (Ctrl+\\): clear formatting, as in Google Docs.
        if (e.key === "\\" && (e.metaKey || e.ctrlKey) && editorRef.current) { e.preventDefault(); clearFormatting(editorRef.current); return true; }
        // Choosing whom to @mention: arrows move, Enter or Tab picks, Escape closes.
        const { mq: q, people: list } = mention.current;
        if (q) {
          const found = matchPeople(list, q.query);
          if (e.key === "ArrowDown" || e.key === "ArrowUp") { setMq({ ...q, pick: (q.pick + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length }); return true; }
          if ((e.key === "Enter" || e.key === "Tab") && found[q.pick] && editorRef.current) { putMention(editorRef.current, found[q.pick], q); return true; }
          if (e.key === "Escape") { mention.current.dismissed = q.from; setMq(null); return true; }
        }
        if (submit.current && e.key === "Enter" && (e.metaKey || e.ctrlKey)) { submit.current(); return true; }
        return false;
      },
      // Click a math chip to change its source.
      handleClickOn: (view, pos, node) => {
        if (node.type.name !== "mathInline") return false;
        const next = window.prompt("Math (between $ signs)", node.attrs.src);
        if (next === null) return true;
        const t = next.trim();
        const tr = view.state.tr;
        if (!t) tr.delete(pos, pos + node.nodeSize);
        else tr.setNodeMarkup(pos, undefined, { src: /^\$[\s\S]*\$$/.test(t) ? t : `$${t}$` });
        view.dispatch(tr);
        return true;
      },
    },
    onCreate: ({ editor: e }) => { collab?.onReady?.(e); showPreview(e); },
    onSelectionUpdate: ({ editor: e }) => lookForMention(e),
    onUpdate: ({ editor: e, transaction }) => {
      showPreview(e);
      if (!transaction.getMeta("y-sync$")) lookForMention(e);
      if (collab) {
        // Only this writer's own changes (not ones arriving from the others).
        if (!transaction.getMeta("y-sync$")) collab.onLocalChange?.(e);
        return;
      }
      const md = e.getMarkdown();
      sent.current = md;
      onChange?.(md);
    },
    onFocus: () => setFocused(true),
    onBlur: () => { setFocused(false); setTimeout(() => setMq(null), 150); },
  });
  const page = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [fitH, setFitH] = useState<number>();
  useEffect(() => {
    const box = scroller.current, win = box?.closest<HTMLElement>("[role=dialog]"), room = win?.parentElement;
    // (The window's own height eases after its contents change, so it's what's in it that's measured.)
    const inner = win?.firstElementChild as HTMLElement | null | undefined;
    if (!fit || !box || !win || !room || !inner) { setFitH(undefined); return; }
    // The window's height over what its room holds comes off the box (or what's spare goes to it): measured again
    // whenever the window, the room or anything in the window changes size.
    const measure = () => {
      const cs = getComputedStyle(room);
      const avail = room.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const tall = inner.offsetHeight + (win.offsetHeight - win.clientHeight);
      const next = Math.round(Math.max(120, Math.min(fit === "full" ? Infinity : 520, box.offsetHeight - (tall - avail))));
      setFitH((h) => (h !== undefined && Math.abs(h - next) <= 1 ? h : next));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(inner); ro.observe(room);
    measure();
    return () => ro.disconnect();
  }, [fit]);
  const editorRef = useRef<Editor | null>(null);
  useEffect(() => { editorRef.current = editor; }, [editor]);
  useEffect(() => {
    if (!editor || collab || value === sent.current) return;
    sent.current = value;
    editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
    // `collab` is set once, when the editor is made.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, value]);
  return (
    <div className={`rich-editor ${tall === "full" ? "overflow-clip" : "overflow-hidden"} rounded-xl border bg-white transition-colors ${focused ? "border-[#4b56a8]/50 ring-2 ring-[#4b56a8]/15" : "border-line"}`}>
      {/* Until the editor is ready (a moment after the panel opens), its toolbar's and text's room is kept, so
          nothing under it jumps down when it arrives. */}
      {/* Full screen: if the card is taller than the window, the toolbar stays at the top of it while the page scrolls. */}
      <div className={tall === "full" ? "sticky top-[-2rem] z-[3] rounded-t-xl bg-white" : undefined}>
        {editor ? <Toolbar editor={editor} end={col && (
          // Full screen: the text keeps to a column in the middle (easier to read and write), or runs the full width.
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setNarrow(!narrow)} aria-pressed={!narrow}
            aria-label={narrow ? "Wider text" : "Narrower text"} title={narrow ? "Wider text: lines run across the page" : "Narrower text: a column in the middle"}
            className="press ml-auto flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-ink-3 hover:bg-lane hover:text-ink">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 4v16M20 4v16" />
              {narrow ? <path d="M8 12h8M10.5 9.5 8 12l2.5 2.5M13.5 9.5 16 12l-2.5 2.5" /> : <path d="M7 12h4M8.5 9.5 11 12l-2.5 2.5M17 12h-4M15.5 9.5 13 12l2.5 2.5" />}
            </svg>
            {narrow ? "Wider" : "Narrower"}
          </button>
        )} /> : <div className="h-[37px] border-b border-line" aria-hidden="true" />}
      </div>
      {note}
      <div ref={scroller} style={fitH ? { height: fitH, maxHeight: fitH, ["--fit" as string]: `${fitH}px` } : undefined} className={`${fitH ? "text-[15px] [&_.rich-editor-content]:min-h-[var(--fit)]!" : tall === "full" ? "max-h-[max(16rem,calc(100dvh-31rem))] text-[15px]" : tall ? "max-h-[max(12rem,calc(min(90vh,900px)-26rem))] text-[15px]" : "max-h-[28rem] text-[13.5px]"} overflow-y-auto leading-relaxed`}>
        <div ref={page} onMouseDown={col && narrow ? (e) => { if (editor && !(e.target as Element).closest(".rich-editor-content, button, [role=toolbar], table")) { e.preventDefault(); editor.commands.focus("end"); } } : undefined} className={`relative ${col && narrow ? "[&_.rich-editor-content]:mx-auto [&_.rich-editor-content]:max-w-[44rem] [&_.rich-editor-content]:outline-none!" : ""}`}><EditorContent editor={editor} />{editor && <TableTools editor={editor} box={page} />}</div>
        {!editor && <div className={compact ? "min-h-[3.25rem]" : tall === "short" ? "min-h-[14rem]" : tall === "full" ? "min-h-[max(16rem,calc(100dvh-31rem))]" : tall ? "min-h-[max(12rem,calc(min(90vh,900px)-26rem))]" : "min-h-[7.5rem]"} aria-hidden="true" />}
      </div>
      {mq && hits.length > 0 && editor && createPortal(
        // On the page itself: a dialog's transform would move a fixed box inside it.
        <div role="listbox" aria-label="Mention someone" className="fixed z-[80] w-56 overflow-hidden rounded-xl border border-line bg-white py-1 shadow-lg"
          style={{ left: Math.min(mq.x, (typeof window === "undefined" ? 9999 : window.innerWidth) - 232), top: mq.y + 6 }}>
          {hits.map((who, i) => (
            <button key={who.id} type="button" role="option" aria-selected={i === mq.pick} onMouseDown={(e) => { e.preventDefault(); putMention(editor, who, mq); }}
              className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] ${i === mq.pick ? "bg-lane text-ink" : "text-ink-2 hover:bg-lane/60"}`}>
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#eef0fb] text-[10.5px] font-semibold text-[#4b56a8]">{who.name.slice(0, 1).toUpperCase()}</span>
              <span className="truncate">{who.name}</span>
            </button>
          ))}
        </div>,
        document.body,
      )}
      {/(^|\|)\s*=(SUM|AVERAGE|AVG|COUNT|MIN|MAX)\s*(\||$)|\\?\[chart/im.test(preview) && (
        <div className="border-t border-line bg-lane/40 px-3 py-2.5">
          <div className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">How it looks</div>
          <RichText text={preview} className="text-[13px] leading-relaxed" />
        </div>
      )}
    </div>
  );
}
